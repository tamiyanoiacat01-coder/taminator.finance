import { fileURLToPath } from 'url';
import fs from 'fs';
import path from 'path';
import Integrations from '@sentry/integrations';
import Sentry from '@sentry/node';
import express from 'express';
import { isHttpError } from 'http-errors';
import middleware from './middleware.js';

import apiV1 from './lib/v1/api.js';
import apiV3 from './lib/v3/api.js';
import apiV4 from './lib/v4/api.js';
import browserProxy from './lib/browserProxy.js';
import cryptos from './lib/cryptos.js';
import nodeApi from './lib/nodeApi.js';

process.env.USERNAME_SALT ||= 'coinspace-local-salt';

export const ready = cryptos.ensureSeeded().catch((err) => {
  console.error('cryptos seed error:', err);
});

const distDir = fileURLToPath(new URL('./dist', import.meta.url));
const indexHtmlPath = path.join(distDir, 'index.html');

function isAssetsPath(p) {
  return Boolean(p.match(/\/assets\//));
}

export function createApp({ onMissingIndex } = {}) {
  const app = express();

  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT,
    release: `coin.server@${process.env.npm_package_version || '6.33.0'}`,
    integrations: [
      new Integrations.CaptureConsole({
        levels: ['error'],
      }),
    ],
  });
  app.use(Sentry.Handlers.requestHandler());

  middleware.init(app);

  // Crypto logos
  app.use('/logo', express.static(fileURLToPath(new URL('./node_modules/@coinspace/crypto-db/logo', import.meta.url))));
  app.use('/logo-dark', express.static(fileURLToPath(new URL('./node_modules/@coinspace/crypto-db/logo-dark', import.meta.url))));
  app.use(['/logo', '/logo-dark'], (req, res) => {
    res.status(404).end();
  });

  // Ensure DB seed before API handling on serverless cold starts
  app.use('/api', async (req, res, next) => {
    await ready;
    next();
  });

  // API routes
  app.use('/api/v1', apiV1);
  app.use('/api/v3', apiV3);
  app.use('/api/v4', apiV4);
  app.use('/api/node/:platform', nodeApi);
  app.use('/api/browser', browserProxy);
  app.all('/api/*', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });
  app.set('views', fileURLToPath(new URL('./views', import.meta.url)));
  app.set('view engine', 'ejs');

  const siteUrl = process.env.SITE_URL || process.env.APP_URL || 'http://localhost:3000';
  const siteUrlTor = process.env.SITE_URL_TOR || siteUrl;

  if (process.env.IS_TOR !== 'true') {
    app.get('/.well-known/webauthn', (req, res) => {
      const origins = new Set([
        new URL(siteUrl).origin,
        new URL(siteUrlTor).origin,
      ]);
      const forwardedHost = req.get('X-Forwarded-Host')?.split(',')[0]?.trim();
      if (forwardedHost) {
        origins.add(`https://${forwardedHost}`);
      }
      return res.json({
        origins: [...origins],
      });
    });
  }

  app.get('*', (req, res) => {
    if (isAssetsPath(req.path)) return res.status(404).end();
    if (onMissingIndex && onMissingIndex(req, res, indexHtmlPath)) {
      return;
    }
    if (!fs.existsSync(indexHtmlPath)) {
      return res.status(404).send({ error: 'Oops! page not found.' });
    }
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.sendFile('index.html', { root: distDir });
  });

  app.use(Sentry.Handlers.errorHandler());

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || 500;
    if (status >= 500) {
      console.error(err.stack || err.message || err);
    }

    res.status(status);

    if (isHttpError(err)) {
      res.send({
        error: err.expose === true ? err.message : err.name,
        code: status,
      });
    } else {
      res.send({
        error: 'Oops! something went wrong.',
        code: status,
      });
    }
  });

  // eslint-disable-next-line no-unused-vars
  app.use((req, res, next) => {
    res.status(404).send({ error: 'Oops! page not found.' });
  });

  return app;
}

const app = createApp();
export default app;
