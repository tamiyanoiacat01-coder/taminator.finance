import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import express from 'express';

const router = express.Router();

const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB
const FETCH_TIMEOUT_MS = 15000;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateIp(ip) {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIPv4(normalized)) {
    return isPrivateIpv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIpv4(normalized.slice(7));
    }
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
    if (/^fe[89ab][0-9a-f]:/i.test(normalized) || /^fe[89ab][0-9a-f]$/i.test(normalized)) return true; // link-local fe80::/10
    if (normalized.startsWith('ff')) return true; // multicast
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are allowed');
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal') || hostname.endsWith('.localhost')) {
    throw new Error('Access to local or internal hosts is blocked');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Access to private IP addresses is blocked');
    }
    return parsed;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records.length) {
    throw new Error('Could not resolve hostname');
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('Access to private IP addresses is blocked');
    }
  }
  return parsed;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getMirrorAlternative(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const suffix = `${parsed.pathname || '/'}${parsed.search || ''}`;
    if (host === 'etherscan.io') {
      return { label: 'Open on Blockscout', url: `https://eth.blockscout.com${suffix}` };
    }
    if (host === 'arbiscan.io') {
      return { label: 'Open on Arbitrum Blockscout', url: `https://arbitrum.blockscout.com${suffix}` };
    }
    if (host === 'optimistic.etherscan.io') {
      return { label: 'Open on Optimism Blockscout', url: `https://optimism.blockscout.com${suffix}` };
    }
    if (host === 'basescan.org') {
      return { label: 'Open on Base Blockscout', url: `https://base.blockscout.com${suffix}` };
    }
    if (host === 'coingecko.com') {
      return { label: 'Open on CoinPaprika', url: 'https://coinpaprika.com/' };
    }
  } catch {}
  return null;
}

function buildErrorHtml(targetUrl, title, message, blockedReason = '') {
  const safeUrl = escapeHtml(targetUrl);
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const alternative = targetUrl ? getMirrorAlternative(targetUrl) : null;
  const safeUrlJson = JSON.stringify(targetUrl || '').replace(/</g, '\\u003c');
  const safeReasonJson = JSON.stringify(blockedReason || title || '').replace(/</g, '\\u003c');
  const safeAltJson = JSON.stringify(alternative).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    body {
      margin: 0;
      padding: 32px 20px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #081229;
      color: #e2ecff;
      display: flex;
      justify-content: center;
      min-height: 100vh;
      box-sizing: border-box;
    }
    .card {
      max-width: 520px;
      width: 100%;
      height: fit-content;
      background: rgba(15, 29, 64, 0.92);
      border: 1px solid rgba(56, 228, 255, 0.35);
      border-radius: 14px;
      padding: 24px;
      box-sizing: border-box;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
    }
    h1 {
      margin: 0 0 10px;
      font-size: 18px;
      font-weight: 600;
      color: #ffffff;
    }
    p {
      margin: 0 0 18px;
      font-size: 14px;
      line-height: 1.55;
      color: #b4c8ec;
      word-break: break-word;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .btn {
      display: inline-block;
      padding: 10px 16px;
      border-radius: 8px;
      background: #0066ff;
      color: #ffffff;
      text-decoration: none;
      font-size: 14px;
      font-weight: 600;
      border: none;
      cursor: pointer;
    }
    .btn:hover {
      background: #1a75ff;
    }
    .btn--secondary {
      background: rgba(255, 255, 255, 0.1);
      color: #e2ecff;
    }
    .btn--secondary:hover {
      background: rgba(255, 255, 255, 0.16);
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>${safeTitle}</h1>
    <p>${safeMessage}</p>
    <div class="actions">
      ${alternative ? `<button class="btn" type="button" data-alt-url="${escapeHtml(alternative.url)}">${escapeHtml(alternative.label)}</button>` : ''}
      ${targetUrl ? `<a class="btn ${alternative ? 'btn--secondary' : ''}" href="${safeUrl}" target="_blank" rel="noopener noreferrer" data-taminator-external="1">Open in new tab</a>` : ''}
      ${targetUrl ? `<button class="btn btn--secondary" type="button" id="copyBtn">Copy link</button>` : ''}
      <button class="btn btn--secondary" type="button" onclick="try{window.parent.postMessage({type:'taminator-browser-back'},'*')}catch(e){}">Go back</button>
    </div>
  </div>
  <script>
    (function () {
      var altBtn = document.querySelector('[data-alt-url]');
      if (altBtn) {
        altBtn.addEventListener('click', function () {
          var u = altBtn.getAttribute('data-alt-url');
          if (u) {
            try { window.parent.postMessage({ type: 'taminator-browser-navigate', url: u }, '*'); } catch (e) {}
          }
        });
      }
      var copyBtn = document.getElementById('copyBtn');
      if (copyBtn) {
        copyBtn.addEventListener('click', function () {
          try {
            window.parent.postMessage({ type: 'taminator-browser-copy', url: ${safeUrlJson} }, '*');
            copyBtn.textContent = 'Copied!';
            setTimeout(function () { copyBtn.textContent = 'Copy link'; }, 2000);
          } catch (e) {}
        });
      }
      try {
        window.parent.postMessage({
          type: 'taminator-browser-blocked',
          url: ${safeUrlJson},
          reason: ${safeReasonJson},
          alternative: ${safeAltJson}
        }, '*');
      } catch (e) {}
    })();
  </script>
</body>
</html>`;
}

function parseSearchEngineRequest(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();

    if (/^(www\.)?google\.[a-z.]+$/.test(host) && ['/', '/search', '/webhp'].includes(path)) {
      const q = (parsed.searchParams.get('q') || '').trim();
      const startParam = Number(parsed.searchParams.get('start') || '0');
      const first = Number.isFinite(startParam) && startParam > 0 ? Math.floor(startParam) + 1 : 1;
      return { engine: 'google', q, first, baseUrl: 'https://www.google.com/search' };
    }

    if (/^(?:(?:html|lite|safe)\.)?duckduckgo\.com$/.test(host) && ['/', '/html', '/html/', '/lite', '/lite/'].includes(path)) {
      const q = (parsed.searchParams.get('q') || '').trim();
      const startParam = Number(parsed.searchParams.get('s') || parsed.searchParams.get('first') || '0');
      const first = Number.isFinite(startParam) && startParam > 0 ? Math.floor(startParam) : 1;
      return { engine: 'duckduckgo', q, first, baseUrl: 'https://duckduckgo.com/' };
    }
  } catch {}
  return null;
}

function decodeBingResultUrl(href) {
  try {
    const parsed = new URL(href);
    if (parsed.hostname.endsWith('bing.com') && parsed.pathname.startsWith('/ck/a')) {
      const encoded = parsed.searchParams.get('u');
      if (encoded && encoded.startsWith('a1')) {
        const b64 = encoded.slice(2).replace(/-/g, '+').replace(/_/g, '/');
        const decoded = Buffer.from(b64, 'base64').toString('utf8');
        if (/^https?:\/\//i.test(decoded)) {
          return decoded;
        }
      }
    }
  } catch {}
  return href;
}

function decodeHtmlText(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseBingSerpHtml(html) {
  const results = [];
  const blocks = html.match(/<li[^>]*class="[^"]*\bb_algo\b[^"]*"[^>]*>[\s\S]*?<\/li>/gi) || [];
  for (const block of blocks) {
    const linkMatch = block.match(/<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const rawHref = decodeHtmlText(linkMatch[1]);
    const url = decodeBingResultUrl(rawHref);
    const title = decodeHtmlText(linkMatch[2]);
    const snippetMatch =
      block.match(/<div[^>]*class="[^"]*\bb_caption\b[^"]*"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i) ||
      block.match(/<p[^>]*class="[^"]*\bb_lineclamp\d*\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i) ||
      block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const snippet = snippetMatch ? decodeHtmlText(snippetMatch[1]) : '';
    if (/^https?:\/\//i.test(url) && title) {
      results.push({ title, url, snippet });
    }
  }
  return results;
}

async function fetchLiveSearchResults(query, first = 1) {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&first=${first}&setlang=en`;
  const response = await fetch(url, {
    method: 'GET',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  const html = await response.text();
  return parseBingSerpHtml(html);
}

function formatResultBreadcrumb(url) {
  try {
    const u = new URL(url);
    const cleanPath = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '');
    const truncated = cleanPath.length > 42 ? `${cleanPath.slice(0, 42)}…` : cleanPath;
    return `${u.hostname}${truncated}`;
  } catch {
    return url;
  }
}

function buildSearchPageHtml({ engine, q, first, results, fetchError }) {
  const isDdg = engine === 'duckduckgo';
  const actionUrl = isDdg ? 'https://duckduckgo.com/' : 'https://www.google.com/search';
  const switchUrl = isDdg
    ? `https://www.google.com/${q ? `search?q=${encodeURIComponent(q)}` : ''}`
    : `https://duckduckgo.com/${q ? `?q=${encodeURIComponent(q)}` : ''}`;
  const switchLabel = isDdg ? 'Switch to Google' : 'Switch to DuckDuckGo';
  const pageTitle = q ? `${q} - ${isDdg ? 'DuckDuckGo' : 'Google'} Search` : (isDdg ? 'DuckDuckGo' : 'Google');

  const brandWordmark = isDdg
    ? `<span class="brand-ddg">DuckDuckGo</span>`
    : `<span class="brand-g"><span style="color:#4285f4">G</span><span style="color:#ea4335">o</span><span style="color:#fbbc05">o</span><span style="color:#4285f4">g</span><span style="color:#34a853">l</span><span style="color:#ea4335">e</span></span>`;

  const nextFirst = first + 10;
  const prevFirst = Math.max(1, first - 10);
  const nextHref = isDdg
    ? `https://duckduckgo.com/?q=${encodeURIComponent(q)}&s=${nextFirst}`
    : `https://www.google.com/search?q=${encodeURIComponent(q)}&start=${nextFirst - 1}`;
  const prevHref = isDdg
    ? `https://duckduckgo.com/?q=${encodeURIComponent(q)}&s=${prevFirst}`
    : `https://www.google.com/search?q=${encodeURIComponent(q)}&start=${prevFirst - 1}`;

  const resultCards = results.map((item) => `
    <article class="result">
      <div class="result-host">${escapeHtml(formatResultBreadcrumb(item.url))}</div>
      <a class="result-title" href="${escapeHtml(item.url)}">${escapeHtml(item.title)}</a>
      ${item.snippet ? `<p class="result-snippet">${escapeHtml(item.snippet)}</p>` : ''}
    </article>
  `).join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(pageTitle)}</title>
  <style>
    :root {
      color-scheme: ${isDdg ? 'dark' : 'light'};
      --bg: ${isDdg ? '#111827' : '#ffffff'};
      --surface: ${isDdg ? '#1f2937' : '#f8fafc'};
      --border: ${isDdg ? '#334155' : '#dfe1e5'};
      --text: ${isDdg ? '#f3f4f6' : '#202124'};
      --muted: ${isDdg ? '#9ca3af' : '#4d5156'};
      --link: ${isDdg ? '#7cb3ff' : '#1a0dab'};
      --host: ${isDdg ? '#34d399' : '#006621'};
      --accent: ${isDdg ? '#de5833' : '#1a73e8'};
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
    }
    .home-wrap {
      min-height: 82vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
      gap: 22px;
    }
    .brand-lg { font-size: 46px; font-weight: 700; letter-spacing: -0.02em; }
    .brand-sm { font-size: 22px; font-weight: 700; letter-spacing: -0.02em; text-decoration: none; }
    .brand-ddg { color: ${isDdg ? '#ffffff' : '#de5833'}; }
    .search-form {
      display: flex;
      width: 100%;
      max-width: 620px;
      gap: 8px;
      align-items: center;
    }
    .search-input {
      flex: 1;
      min-width: 0;
      height: 44px;
      padding: 0 16px;
      border-radius: 24px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font-size: 16px;
      outline: none;
    }
    .search-input:focus {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px ${isDdg ? 'rgba(222, 88, 51, 0.25)' : 'rgba(26, 115, 232, 0.2)'};
    }
    .search-btn {
      height: 44px;
      padding: 0 20px;
      border: none;
      border-radius: 24px;
      background: var(--accent);
      color: #ffffff;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
    }
    .switch-link {
      font-size: 13px;
      color: var(--muted);
      text-decoration: none;
    }
    .switch-link:hover { text-decoration: underline; }
    .header {
      position: sticky;
      top: 0;
      z-index: 10;
      background: var(--bg);
      border-bottom: 1px solid var(--border);
      padding: 12px 16px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px 18px;
    }
    .header .search-form { flex: 1; min-width: 220px; }
    .header .search-input { height: 40px; font-size: 15px; }
    .header .search-btn { height: 40px; padding: 0 16px; }
    .results-wrap {
      max-width: 720px;
      padding: 18px 16px 40px;
      margin: 0 auto;
    }
    .meta-bar {
      font-size: 13px;
      color: var(--muted);
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .result {
      margin-bottom: 24px;
    }
    .result-host {
      font-size: 13px;
      color: var(--host);
      margin-bottom: 3px;
      word-break: break-all;
    }
    .result-title {
      display: inline-block;
      font-size: 19px;
      font-weight: 500;
      line-height: 1.3;
      color: var(--link);
      text-decoration: none;
      margin-bottom: 4px;
    }
    .result-title:hover { text-decoration: underline; }
    .result-snippet {
      margin: 0;
      font-size: 14px;
      line-height: 1.5;
      color: var(--muted);
    }
    .empty-box {
      padding: 20px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface);
      font-size: 14px;
      line-height: 1.5;
    }
    .pager {
      display: flex;
      gap: 12px;
      margin-top: 28px;
    }
    .pager a {
      padding: 8px 16px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      text-decoration: none;
      font-size: 14px;
      font-weight: 500;
    }
    .pager a:hover { border-color: var(--accent); }
  </style>
</head>
<body>
  ${!q ? `
    <main class="home-wrap">
      <div class="brand-lg">${brandWordmark}</div>
      <form class="search-form" action="${escapeHtml(actionUrl)}" method="get">
        <input class="search-input" type="search" name="q" placeholder="Search ${isDdg ? 'DuckDuckGo' : 'Google'} or enter keywords..." autocomplete="off" autofocus required />
        <button class="search-btn" type="submit">Search</button>
      </form>
      <a class="switch-link" href="${escapeHtml(switchUrl)}">${escapeHtml(switchLabel)}</a>
    </main>
  ` : `
    <header class="header">
      <a class="brand-sm" href="${escapeHtml(actionUrl)}">${brandWordmark}</a>
      <form class="search-form" action="${escapeHtml(actionUrl)}" method="get">
        <input class="search-input" type="search" name="q" value="${escapeHtml(q)}" placeholder="Search ${isDdg ? 'DuckDuckGo' : 'Google'}..." autocomplete="off" required />
        <button class="search-btn" type="submit">Search</button>
      </form>
      <a class="switch-link" href="${escapeHtml(switchUrl)}">${escapeHtml(switchLabel)}</a>
    </header>
    <main class="results-wrap">
      <div class="meta-bar">
        <span>Results for <strong>${escapeHtml(q)}</strong>${first > 1 ? ` · Page ${Math.floor((first - 1) / 10) + 1}` : ''}</span>
      </div>
      ${fetchError ? `<div class="empty-box">Search error: ${escapeHtml(fetchError)}</div>` : ''}
      ${!fetchError && results.length === 0 ? `<div class="empty-box">No search results were returned for "${escapeHtml(q)}". Try different keywords above.</div>` : ''}
      ${resultCards}
      ${results.length > 0 ? `
        <nav class="pager">
          ${first > 1 ? `<a href="${escapeHtml(prevHref)}">Previous</a>` : ''}
          <a href="${escapeHtml(nextHref)}">Next page</a>
        </nav>
      ` : ''}
    </main>
  `}
</body>
</html>`;
}

let cachedTaminatorIconDataUri = '';
function buildTaminatorIconDataUri() {
  if (cachedTaminatorIconDataUri) return cachedTaminatorIconDataUri;
  const candidates = [
    new URL('../../web/public/assets/aistudio/taminator_logo_128.png', import.meta.url),
    new URL('../dist/assets/aistudio/taminator_logo_128.png', import.meta.url),
    new URL('../../public/assets/aistudio/taminator_logo_128.png', import.meta.url),
    new URL('../../web/public/assets/aistudio/cyber_cat_transparent_5d1d5e79.png', import.meta.url),
    new URL('../../public/assets/aistudio/cyber_cat_transparent_5d1d5e79.png', import.meta.url),
  ];
  for (const candidate of candidates) {
    try {
      const p = fileURLToPath(candidate);
      if (fs.existsSync(p)) {
        cachedTaminatorIconDataUri = `data:image/png;base64,${fs.readFileSync(p).toString('base64')}`;
        return cachedTaminatorIconDataUri;
      }
    } catch {}
  }
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#041024"/><path d="M16 20h32v8H36v20h-8V28H16z" fill="#0057ff"/></svg>';
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

function injectProxyHooks(html, finalUrl, initialChainId = '0x38') {
  const safeBase = escapeHtml(finalUrl);
  const safeUrlJson = JSON.stringify(finalUrl).replace(/</g, '\\u003c');
  const safeChainId = /^0x[0-9a-f]+$/i.test(initialChainId) ? initialChainId.toLowerCase() : '0x38';
  const safeChainIdJson = JSON.stringify(safeChainId);
  const safeNetVerJson = JSON.stringify(String(parseInt(safeChainId, 16) || 56));
  const safeIconJson = JSON.stringify(buildTaminatorIconDataUri());
  const injectedHead = `<base href="${safeBase}">
<script>
(function () {
  var CURRENT_URL = ${safeUrlJson};
  function notify(type, payload) {
    try {
      window.parent.postMessage(Object.assign({ type: type }, payload || {}), '*');
    } catch (e) {}
  }

  // Protect SPAs against SecurityError in opaque sandboxed iframes
  try {
    var origPushState = window.history.pushState.bind(window.history);
    var origReplaceState = window.history.replaceState.bind(window.history);
    window.history.pushState = function () {
      try { return origPushState.apply(window.history, arguments); } catch (e) {}
    };
    window.history.replaceState = function () {
      try { return origReplaceState.apply(window.history, arguments); } catch (e) {}
    };
  } catch (e) {}

  function ensureSafeStorage(prop) {
    try {
      var s = window[prop];
      void s.length;
    } catch (e) {
      try {
        var mem = Object.create(null);
        var fallback = {
          getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, String(k)) ? mem[String(k)] : null; },
          setItem: function (k, v) { mem[String(k)] = String(v); },
          removeItem: function (k) { delete mem[String(k)]; },
          clear: function () { mem = Object.create(null); },
          key: function (i) { return Object.keys(mem)[i] || null; },
          get length() { return Object.keys(mem).length; },
        };
        Object.defineProperty(window, prop, { configurable: true, get: function () { return fallback; } });
      } catch (err) {}
    }
  }
  ensureSafeStorage('localStorage');
  ensureSafeStorage('sessionStorage');

  // Protect SPAs that read/write document.cookie inside opaque sandboxed iframes
  try {
    void document.cookie;
  } catch (e) {
    try {
      var cookieJar = Object.create(null);
      var cookieDesc = {
        configurable: true,
        get: function () {
          return Object.keys(cookieJar).map(function (k) { return k + '=' + cookieJar[k]; }).join('; ');
        },
        set: function (val) {
          var first = String(val || '').split(';')[0] || '';
          var eq = first.indexOf('=');
          if (eq > 0) {
            cookieJar[first.slice(0, eq).trim()] = first.slice(eq + 1).trim();
          }
        },
      };
      try {
        Object.defineProperty(document, 'cookie', cookieDesc);
      } catch (err1) {
        Object.defineProperty(Document.prototype, 'cookie', cookieDesc);
      }
    } catch (err2) {}
  }

  // Taminator EIP-1193 + EIP-6963 Injected Provider
  var currentChainId = ${safeChainIdJson};
  var currentNetworkVersion = ${safeNetVerJson};
  var currentAccounts = [];
  var pendingRequests = Object.create(null);
  var listeners = Object.create(null);
  var reqSeq = 0;

  function emitEvent(eventName, data) {
    var list = listeners[eventName];
    if (!list || !list.length) return;
    list.slice().forEach(function (fn) {
      try { fn(data); } catch (e) {}
    });
  }

  function createRpcError(err) {
    var e = new Error((err && err.message) || 'Wallet request failed');
    e.code = (err && typeof err.code === 'number') ? err.code : -32603;
    if (err && err.data !== undefined) e.data = err.data;
    return e;
  }

  var provider = {
    isTaminator: true,
    isCoinWallet: true,
    isCoinSpace: true,
    isMetaMask: false,
    get chainId() { return currentChainId; },
    get networkVersion() { return currentNetworkVersion; },
    get selectedAddress() { return currentAccounts[0] || null; },
    isConnected: function () { return true; },
    on: function (eventName, fn) {
      if (typeof fn !== 'function') return provider;
      if (!listeners[eventName]) listeners[eventName] = [];
      if (listeners[eventName].indexOf(fn) === -1) listeners[eventName].push(fn);
      return provider;
    },
    addListener: function (eventName, fn) { return provider.on(eventName, fn); },
    once: function (eventName, fn) {
      if (typeof fn !== 'function') return provider;
      function wrapper(data) {
        provider.removeListener(eventName, wrapper);
        fn(data);
      }
      return provider.on(eventName, wrapper);
    },
    removeListener: function (eventName, fn) {
      var list = listeners[eventName];
      if (!list) return provider;
      listeners[eventName] = list.filter(function (item) { return item !== fn; });
      return provider;
    },
    off: function (eventName, fn) { return provider.removeListener(eventName, fn); },
    removeAllListeners: function (eventName) {
      if (eventName) delete listeners[eventName];
      else listeners = Object.create(null);
      return provider;
    },
    request: function (args) {
      var method = args && args.method;
      var params = (args && args.params) || [];
      if (typeof method !== 'string' || !method) {
        return Promise.reject(createRpcError({ code: -32600, message: 'Invalid RPC request method' }));
      }
      if (method === 'eth_chainId') return Promise.resolve(currentChainId);
      if (method === 'net_version') return Promise.resolve(currentNetworkVersion);
      if (method === 'eth_accounts') return Promise.resolve(currentAccounts.slice());

      var id = 'tam_' + (++reqSeq) + '_' + Date.now();
      return new Promise(function (resolve, reject) {
        var timeoutMs = (method === 'eth_requestAccounts' || method === 'eth_sendTransaction' || method === 'personal_sign' || method.indexOf('eth_signTypedData') === 0 || method.indexOf('wallet_') === 0)
          ? 180000
          : 25000;
        var timer = setTimeout(function () {
          if (pendingRequests[id]) {
            delete pendingRequests[id];
            reject(createRpcError({ code: 4001, message: 'Wallet request timed out' }));
          }
        }, timeoutMs);
        pendingRequests[id] = {
          resolve: function (val) { clearTimeout(timer); resolve(val); },
          reject: function (err) { clearTimeout(timer); reject(err); },
        };
        notify('taminator-eth-request', { id: id, method: method, params: params, siteUrl: CURRENT_URL });
      });
    },
    enable: function () {
      return provider.request({ method: 'eth_requestAccounts' });
    },
    sendAsync: function (payload, callback) {
      provider.request(payload).then(
        function (result) { callback && callback(null, { id: payload.id, jsonrpc: '2.0', result: result }); },
        function (err) { callback && callback(err, { id: payload.id, jsonrpc: '2.0', error: { code: err.code || -32603, message: err.message } }); }
      );
    },
    send: function (methodOrPayload, paramsOrCallback) {
      if (typeof methodOrPayload === 'string') {
        return provider.request({ method: methodOrPayload, params: Array.isArray(paramsOrCallback) ? paramsOrCallback : [] });
      }
      if (typeof paramsOrCallback === 'function') {
        return provider.sendAsync(methodOrPayload, paramsOrCallback);
      }
      return provider.request(methodOrPayload).then(function (result) {
        return { id: methodOrPayload.id, jsonrpc: '2.0', result: result };
      });
    },
  };

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    var msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'taminator-eth-response' && typeof msg.id === 'string') {
      var pending = pendingRequests[msg.id];
      if (!pending) return;
      delete pendingRequests[msg.id];
      if (msg.error) {
        pending.reject(createRpcError(msg.error));
      } else {
        if (Array.isArray(msg.accounts)) {
          currentAccounts = msg.accounts.slice();
        }
        if (typeof msg.chainId === 'string') {
          currentChainId = msg.chainId;
          currentNetworkVersion = String(parseInt(msg.chainId, 16) || 56);
        }
        pending.resolve(msg.result);
      }
    } else if (msg.type === 'taminator-eth-event') {
      if (msg.eventName === 'syncState') {
        if (typeof msg.chainId === 'string') {
          currentChainId = msg.chainId;
          currentNetworkVersion = String(parseInt(msg.chainId, 16) || 56);
        }
        if (Array.isArray(msg.accounts)) {
          currentAccounts = msg.accounts.slice();
        }
      } else if (msg.eventName === 'accountsChanged' && Array.isArray(msg.data)) {
        currentAccounts = msg.data.slice();
        emitEvent('accountsChanged', currentAccounts.slice());
      } else if (msg.eventName === 'chainChanged' && typeof msg.data === 'string') {
        currentChainId = msg.data;
        currentNetworkVersion = String(parseInt(msg.data, 16) || 56);
        emitEvent('chainChanged', currentChainId);
      } else if (msg.eventName === 'connect') {
        emitEvent('connect', msg.data);
      } else if (msg.eventName === 'disconnect') {
        currentAccounts = [];
        emitEvent('accountsChanged', []);
        emitEvent('disconnect', msg.data || { code: 4900, message: 'Disconnected' });
      }
    }
  });

  try {
    Object.defineProperty(window, 'ethereum', {
      configurable: true,
      writable: true,
      value: provider,
    });
  } catch (e) {
    window.ethereum = provider;
  }
  window.web3 = { currentProvider: provider };

  var eip6963Info = Object.freeze({
    uuid: '4c2f9e1a-7b3d-4a8e-9c12-taminator001',
    name: 'Taminator',
    icon: ${safeIconJson},
    rdns: 'finance.taminator.wallet',
  });
  function announceProvider() {
    try {
      window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
        detail: Object.freeze({ info: eip6963Info, provider: provider }),
      }));
    } catch (e) {}
  }
  window.addEventListener('eip6963:requestProvider', announceProvider);
  announceProvider();
  try { window.dispatchEvent(new Event('ethereum#initialized')); } catch (e) {}
  notify('taminator-eth-ready', { url: CURRENT_URL });

  window.addEventListener('DOMContentLoaded', function () {
    announceProvider();
    notify('taminator-browser-loaded', { url: CURRENT_URL, title: document.title || '' });
  });
  window.addEventListener('click', function (e) {
    var anchor = null;
    if (typeof e.composedPath === 'function') {
      var path = e.composedPath();
      for (var i = 0; i < path.length; i++) {
        var node = path[i];
        if (node && (node.tagName === 'A' || node.tagName === 'AREA') && typeof node.getAttribute === 'function' && node.hasAttribute('href')) {
          anchor = node;
          break;
        }
      }
    }
    if (!anchor && e.target && e.target.closest) {
      anchor = e.target.closest('a[href], area[href]');
    }
    if (!anchor) return;
    if (anchor.hasAttribute('data-taminator-external')) return;
    var rawHref = anchor.getAttribute('href');
    if (!rawHref || rawHref.charAt(0) === '#' || /^javascript:/i.test(rawHref) || /^mailto:/i.test(rawHref) || /^tel:/i.test(rawHref)) {
      return;
    }
    try {
      var resolved = new URL(rawHref, CURRENT_URL).href;
      if (/^https?:\\/\\//i.test(resolved)) {
        e.preventDefault();
        notify('taminator-browser-navigate', { url: resolved });
      }
    } catch (err) {}
  }, true);

  try {
    window.open = function (targetUrl) {
      if (typeof targetUrl === 'string' && targetUrl.trim()) {
        try {
          var resolved = new URL(targetUrl, CURRENT_URL).href;
          if (/^https?:\\/\\//i.test(resolved)) {
            notify('taminator-browser-navigate', { url: resolved });
          }
        } catch (err) {}
      }
      return null;
    };
  } catch (e) {}

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;
    var method = (form.getAttribute('method') || 'get').toLowerCase();
    if (method !== 'get') return;
    try {
      var rawAction = form.getAttribute('action') || CURRENT_URL;
      var actionUrl = new URL(rawAction, CURRENT_URL);
      var data = new FormData(form);
      if (e.submitter && e.submitter.name) {
        data.append(e.submitter.name, e.submitter.value || '');
      }
      var params = new URLSearchParams();
      data.forEach(function (val, key) {
        if (typeof val === 'string') params.append(key, val);
      });
      actionUrl.search = params.toString();
      e.preventDefault();
      notify('taminator-browser-navigate', { url: actionUrl.href });
    } catch (err) {}
  }, true);
})();
</script>`;

  let output = sanitizeUpstreamHtml(html, finalUrl);
  if (/<head(\s[^>]*)?>/i.test(output)) {
    output = output.replace(/<head(\s[^>]*)?>/i, (match) => `${match}\n${injectedHead}`);
  } else {
    output = `${injectedHead}\n${output}`;
  }
  return output;
}

function sanitizeUpstreamHtml(html, baseUrl = '') {
  let output = String(html || '');
  // Remove upstream <base> and <meta> CSP / X-Frame-Options tags so injected hooks and scripts execute inside sandboxed iframe
  output = output.replace(/<base\b[^>]*>/gi, '');
  output = output.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(?:content-security-policy|x-frame-options)["']?[^>]*>/gi, '');
  // Convert <meta http-equiv="refresh"> into proxy navigation instead of letting the iframe navigate directly
  output = output.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, (tag) => {
    const contentMatch = tag.match(/content\s*=\s*["']([^"']+)["']/i);
    if (contentMatch) {
      const urlMatch = contentMatch[1].match(/url\s*=\s*['"]?([^'";\s]+)/i);
      if (urlMatch && urlMatch[1]) {
        try {
          const target = new URL(urlMatch[1], baseUrl || undefined).href;
          if (/^https?:\/\//i.test(target)) {
            const targetJson = JSON.stringify(target).replace(/</g, '\\u003c');
            return `<script>try{window.parent.postMessage({type:'taminator-browser-navigate',url:${targetJson}},'*')}catch(e){}</script>`;
          }
        } catch {}
      }
    }
    return '';
  });
  // Neutralize inline frame-busting checks (e.g., if(top!==self){location.href="about:blank";})
  output = output.replace(/<script\b[^>]*>\s*if\s*\(\s*(?:window\.)?(?:top|parent|self)\s*!==?\s*(?:window\.)?(?:self|top|parent)\s*\)\s*\{[\s\S]*?(?:about:blank|location)[\s\S]*?\}\s*;?\s*<\/script>/gi, '');
  output = output.replace(/if\s*\(\s*(?:window\.)?(?:top|parent|self)\s*!==?\s*(?:window\.)?(?:self|top|parent)\s*\)\s*\{\s*(?:(?:window\.)?(?:top\.)?location(?:\.href)?\s*=\s*["']about:blank["'][^}]*)\}/gi, '/* embedded */');
  return output;
}

function isBotChallengeResponse(status, htmlText) {
  const titleMatch = htmlText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch ? titleMatch[1] : '').trim();
  if (/just a moment|attention required|vercel security checkpoint|challenge verification|access denied|security check/i.test(title)) {
    return true;
  }
  if (status === 403 || status === 429 || status === 503) {
    if (htmlText.length < 20000) return true;
    if (/cloudflare|cf-browser-verification|vercel security checkpoint|challenge verification|access denied|captcha|enable javascript and cookies/i.test(htmlText.slice(0, 50000))) {
      return true;
    }
  }
  return false;
}

router.get('/proxy', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const initialChainId = typeof req.query.chainId === 'string' ? req.query.chainId.trim() : '0x38';
  if (!rawUrl) {
    return res.status(400).type('html').send(buildErrorHtml('', 'Missing URL', 'Enter a website URL to open in the browser.'));
  }

  let currentUrl;
  try {
    currentUrl = (await assertSafePublicUrl(rawUrl)).href;
  } catch (err) {
    return res.status(400).type('html').send(buildErrorHtml('', 'Blocked or invalid URL', err.message));
  }

  const searchReq = parseSearchEngineRequest(currentUrl);
  if (searchReq) {
    let results = [];
    let fetchError = '';
    if (searchReq.q) {
      try {
        results = await fetchLiveSearchResults(searchReq.q, searchReq.first);
      } catch (err) {
        fetchError = err?.message || 'Unable to reach search backend';
      }
    }
    const searchHtml = buildSearchPageHtml({ ...searchReq, results, fetchError });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Proxied-URL', currentUrl);
    return res.status(200)
      .set('Content-Type', 'text/html; charset=utf-8')
      .send(injectProxyHooks(searchHtml, currentUrl, initialChainId));
  }

  try {
    let response;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Sec-Ch-Ua': '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
          'Sec-Ch-Ua-Mobile': '?0',
          'Sec-Ch-Ua-Platform': '"Windows"',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'none',
          'Sec-Fetch-User': '?1',
          'Upgrade-Insecure-Requests': '1',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) break;
        const nextUrl = new URL(location, currentUrl).href;
        currentUrl = (await assertSafePublicUrl(nextUrl)).href;
        continue;
      }
      break;
    }

    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    const contentLength = Number(response.headers.get('content-length') || '0');
    if (contentLength > MAX_BODY_BYTES) {
      return res.status(413).type('html').send(buildErrorHtml(currentUrl, 'Page too large', 'This resource exceeds the 10 MB preview limit. Open it in a new browser tab instead.'));
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_BODY_BYTES) {
      return res.status(413).type('html').send(buildErrorHtml(currentUrl, 'Page too large', 'This resource exceeds the 10 MB preview limit. Open it in a new browser tab instead.'));
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Proxied-URL', currentUrl);

    if (/text\/html|application\/xhtml\+xml/i.test(contentType)) {
      let pageHtml = buffer.toString('utf8');
      if (isBotChallengeResponse(response.status, pageHtml)) {
        let host = currentUrl;
        try {
          host = new URL(currentUrl).hostname;
        } catch {}
        return res.status(200).type('html').send(
          buildErrorHtml(
            currentUrl,
            'This site requires opening directly',
            `${host} uses strict bot/iframe protection (HTTP ${response.status}) that rejects cloud proxy requests. Click "Open in new tab" or "Copy link" to view it directly in your browser.`,
            `${host} requires opening in a direct browser tab (HTTP ${response.status})`
          )
        );
      }
      if (/duckduckgo\.com/i.test(currentUrl)) {
        pageHtml = pageHtml.replace(/href=["'](?:https?:)?\/\/duckduckgo\.com\/l\/\?uddg=([^&"']+)(?:[^"']*?)["']/gi, (match, encodedUrl) => {
          try {
            return `href="${decodeURIComponent(encodedUrl)}"`;
          } catch {
            return match;
          }
        });
        pageHtml = pageHtml.replace('</head>', `
          <style>
            body { background: #061848 !important; color: #f2f8ff !important; font-family: 'Rajdhani', sans-serif !important; }
            .text, .result__snippet, .result__title { color: #d4faff !important; }
            a.result__url { color: #00d4ff !important; }
            input.search__input, .search__input { background: #030c26 !important; color: #fff !important; border: 1px solid #00d4ff !important; border-radius: 8px !important; }
            button.search__button, .search__button { background: linear-gradient(135deg, #00c4ff, #1e6bff) !important; color: #fff !important; border-radius: 8px !important; }
            .header { background: #041030 !important; border-bottom: 1px solid rgba(0,212,255,0.3) !important; }
          </style>
        </head>`);
      }
      const html = injectProxyHooks(pageHtml, currentUrl, initialChainId);
      return res.status(response.status >= 400 && response.status < 600 ? 200 : response.status)
        .set('Content-Type', 'text/html; charset=utf-8')
        .send(html);
    }

    return res.status(response.status).set('Content-Type', contentType).send(buffer);
  } catch (err) {
    return res.status(502).type('html').send(
      buildErrorHtml(currentUrl, 'Unable to load page', err?.message || 'The destination site could not be reached.')
    );
  }
});

export default router;
