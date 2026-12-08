/* eslint-env node */
import { ViteEjsPlugin } from 'vite-plugin-ejs';
import { ViteMinifyPlugin } from 'vite-plugin-minify';
import basicSsl from '@vitejs/plugin-basic-ssl';
import path from 'path';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import svgLoader from 'vite-svg-loader';
import vue from '@vitejs/plugin-vue';
import { defineConfig, loadEnv } from 'vite';

import { nodePolyfills } from 'vite-plugin-node-polyfills';

export default defineConfig(({ mode }) => {
  const isHttps = process.argv.includes('--https');
  const loadedEnv = loadEnv(mode, './');
  const env = {
    VITE_BUILD_TYPE: 'web',
    VITE_PLATFORM: 'web',
    VITE_DISTRIBUTION: 'web',
    VITE_NAME: 'Taminator',
    VITE_VERSION: '6.33.0',
    VITE_SITE_URL: '',
    VITE_API_CSP: '',
    ...loadedEnv,
  };
  return {
    define: {
      'import.meta.env.VITE_BUILD_TYPE': JSON.stringify(env.VITE_BUILD_TYPE),
      'import.meta.env.VITE_PLATFORM': JSON.stringify(env.VITE_PLATFORM),
      'import.meta.env.VITE_DISTRIBUTION': JSON.stringify(env.VITE_DISTRIBUTION),
      'import.meta.env.VITE_NAME': JSON.stringify(env.VITE_NAME),
      'import.meta.env.VITE_VERSION': JSON.stringify(env.VITE_VERSION),
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      strictPort: true,
      proxy: {
        '/api': { target: 'http://localhost:8080', headers: isHttps ? { 'X-Forwarded-Proto': 'https' } : {} },
      },
    },
    base: process.env.BASE_URL || '/',
    plugins: [
      nodePolyfills(),
      vue({
        template: {
          compilerOptions: {
            nodeTransforms: [bem],
          },
        },
      }),
      svgLoader({ svgo: false }),
      sfcAutoName(),
      moneroCoreStub(),
      ViteEjsPlugin({ env }),
      ViteMinifyPlugin(),
      sentryVitePlugin({
        org: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        authToken: process.env.SENTRY_AUTH_TOKEN,
        telemetry: false,
        sourcemaps: {
          filesToDeleteAfterUpload: outDir(env.VITE_BUILD_TYPE) + '/**/*.map',
        },
        disable: !process.env.SENTRY_AUTH_TOKEN,
      }),
      ...(isHttps ? [basicSsl()] : []),
    ],
    build: {
      minify: true,
      outDir: outDir(env.VITE_BUILD_TYPE),
      emptyOutDir: true,
      sourcemap: process.env.SENTRY_AUTH_TOKEN ? 'hidden' : false,
      rollupOptions: {
        external: ['apexcharts/ssr'],
        input: inputs(env.VITE_BUILD_TYPE),
        preserveEntrySignatures: env.VITE_BUILD_TYPE === 'electron' ? 'exports-only' : undefined,
        output: {
          entryFileNames(info) {
            if (info.name === 'variables') {
              return 'variables.js';
            }
            if (info.name === 'schemes') {
              return 'schemes.js';
            }
            return 'assets/js/[name]-[hash].js';
          },
          chunkFileNames(info) {
            const defaultName = 'assets/js/[name]-[hash].js';
            if (/src\/lib\/i18n\/messages\/[a-z-]+\.json/.test(info.facadeModuleId)) {
              const match = /messages\/([a-z-]+).json/.exec(info.facadeModuleId);
              return `assets/js/i18n/${match[1]}-[hash].js`;
            }
            if (info.name === 'index') {
              const id = info.facadeModuleId || info.moduleIds[0];
              const match = /node_modules\/((@[^/]*\/)?[^/]*)\//.exec(id);
              if (!match) return defaultName;
              return `assets/js/${match[1]}-[hash].js`;
            }
            return defaultName;
          },
          assetFileNames({ name }) {
            let dir = '';
            if (/\.css$/.test(name)) dir = 'css/';
            if (/\.wasm$/.test(name)) dir = 'wasm/';
            if (/\.svg$/.test(name)) dir = 'img/';
            return `assets/${dir}[name]-[hash][extname]`;
          },
        },
      },
    },
    css: {
      preprocessorOptions: {
        scss: {
          silenceDeprecations: ['legacy-js-api', 'import', 'global-builtin'],
          additionalData: (content, filename) => {
            const kebab = kebabanize(filename);
            const str = `
              @import "./src/assets/styles/mixins";
              $filename: "${kebab}";
            `;
            return str + content;
          },
        },
      },
    },
  };
});

function kebabanize(componentPath) {
  return path.basename(componentPath, '.vue').replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function bem(node, context) {
  if (!node.props) return;
  const kebab = kebabanize(context.selfName);
  node.props.forEach((prop) => {
    if (prop.name === 'class') {
      prop.value.content = prop.value.content.replace(/&/g, kebab);
    }
    if (prop.name === 'bind' && prop.arg?.content === 'class') {
      if (prop.exp.children) {
        prop.exp.children = prop.exp.children.map((child) => {
          if (typeof child === 'string') {
            child = child.replace(/&([-_])/g, `${kebab}$1`);
          }
          return child;
        });
      }
      if (prop.exp.content) {
        prop.exp.content = prop.exp.content.replace(/&/g, kebab);
      }
    }
  });
}

function sfcAutoName() {
  return {
    name: 'sfc-auto-name',
    enforce: 'pre',
    transform(code, id) {
      if (!/\.vue$/.test(id)) return;
      const name = path.basename(id, '.vue');
      return {
        code: code.replace(/(export default \{)/, `$1 name: '${name}',`),
        map: null,
      };
    },
  };
}

function outDir(buildType) {
  switch (buildType) {
    case 'electron':
      return '../electron/dist';
    case 'phonegap':
      return '../phonegap/build/www';
    default:
      return '../server/dist';
  }
}

function moneroCoreStub() {
  const virtualId = '\0monero-core-stub';
  return {
    name: 'monero-core-stub',
    resolveId(source, importer) {
      if (
        (source === './build/MoneroCoreJS.js' || source === './build/MoneroCoreJS.asm.js')
        && importer?.includes('monero-core-js')
      ) {
        return virtualId;
      }
      return null;
    },
    load(id) {
      if (id === virtualId) {
        return 'export default async function() { throw new Error("MoneroCoreJS wasm is not built in this environment"); }';
      }
      return null;
    },
  };
}

function inputs(buildType) {
  const inputs = {
    main: './index.html',
  };
  if (buildType === 'web') {
    inputs['fido'] = './fido/index.html';
  }
  if (buildType === 'electron') {
    inputs['variables'] = './src/variables.js';
    inputs['schemes'] = './src/lib/schemes.js';
  }
  return inputs;
}
