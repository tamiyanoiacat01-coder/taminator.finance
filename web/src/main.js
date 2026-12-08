// polyfills
import 'core-js/es/string/replace-all';
import 'core-js/es/array/at';
import 'core-js/es/array/to-sorted';

import './assets/styles/app.scss';

import { addSentryVueIntegration } from './lib/sentry.js';

import App from './App.vue';
import { createAccount } from './lib/account.js';
import { createApp } from './lib/app.js';
import router from './router/router.js';
import i18n, { setLanguage } from './lib/i18n/i18n.js';

function reloadOnStaleChunk() {
  try {
    const key = 'taminator_chunk_reload_at';
    const last = Number(sessionStorage.getItem(key) || '0');
    if (Date.now() - last > 15000) {
      sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  } catch {
    window.location.reload();
  }
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadOnStaleChunk();
});

window.addEventListener('unhandledrejection', (event) => {
  const msg = String(event?.reason?.message || event?.reason || '');
  if (/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(msg)) {
    event.preventDefault();
    reloadOnStaleChunk();
  }
});

async function main() {
  document.addEventListener('touchstart', () => {}, false); // fix safari :active css bug
  // phonegap deviceready stripped for web build

  const app = createApp({ App, router });
  addSentryVueIntegration(app);
  await createAccount({ app, router });
  try {
    await setLanguage();
  } catch (err) {
    console.error('Language load fallback:', err);
    await setLanguage('en');
  }
  app.use(i18n);
  app.use(router);
  app.mount('#app');
}

main().catch(console.error);
