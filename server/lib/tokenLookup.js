import axios from 'axios';

export const TOKEN_PLATFORM_META = {
  ethereum: { dexscreener: 'ethereum', geckoterminal: 'eth', family: 'evm', chainId: 1 },
  'binance-smart-chain': { dexscreener: 'bsc', geckoterminal: 'bsc', family: 'evm', chainId: 56 },
  polygon: { dexscreener: 'polygon', geckoterminal: 'polygon_pos', family: 'evm', chainId: 137 },
  arbitrum: { dexscreener: 'arbitrum', geckoterminal: 'arbitrum', family: 'evm', chainId: 42161 },
  optimism: { dexscreener: 'optimism', geckoterminal: 'optimism', family: 'evm', chainId: 10 },
  base: { dexscreener: 'base', geckoterminal: 'base', family: 'evm', chainId: 8453 },
  'avalanche-c-chain': { dexscreener: 'avalanche', geckoterminal: 'avax', family: 'evm', chainId: 43114 },
  fantom: { dexscreener: 'fantom', geckoterminal: 'ftm', family: 'evm', chainId: 250 },
  sonic: { dexscreener: 'sonic', geckoterminal: 'sonic', family: 'evm', chainId: 146 },
  'ethereum-classic': { dexscreener: null, geckoterminal: null, family: 'evm', chainId: 61 },
  solana: { dexscreener: 'solana', geckoterminal: 'solana', family: 'solana' },
  tron: { dexscreener: 'tron', geckoterminal: 'tron', family: 'tron' },
  sui: { dexscreener: 'sui', geckoterminal: 'sui-network', family: 'sui' },
  toncoin: { dexscreener: 'ton', geckoterminal: 'ton', family: 'toncoin' },
};

const DEXSCREENER_TO_PLATFORM = {
  ethereum: 'ethereum',
  bsc: 'binance-smart-chain',
  polygon: 'polygon',
  polygonpos: 'polygon',
  arbitrum: 'arbitrum',
  optimism: 'optimism',
  base: 'base',
  avalanche: 'avalanche-c-chain',
  fantom: 'fantom',
  sonic: 'sonic',
  solana: 'solana',
  tron: 'tron',
  sui: 'sui',
  ton: 'toncoin',
};

const GECKOTERMINAL_TO_PLATFORM = {
  eth: 'ethereum',
  bsc: 'binance-smart-chain',
  polygon_pos: 'polygon',
  arbitrum: 'arbitrum',
  optimism: 'optimism',
  base: 'base',
  avax: 'avalanche-c-chain',
  ftm: 'fantom',
  sonic: 'sonic',
  solana: 'solana',
  tron: 'tron',
  'sui-network': 'sui',
  ton: 'toncoin',
};

const searchCache = new Map();
const tokenMetaCache = new Map();
const dexMarketCache = new Map();
const SEARCH_TTL_MS = 30 * 1000;
const META_TTL_MS = 5 * 60 * 1000;
const MARKET_TTL_MS = 60 * 1000;

export function normalizeAddress(platform, address) {
  const trimmed = String(address || '').trim();
  const meta = TOKEN_PLATFORM_META[platform];
  if (meta?.family === 'evm') {
    return trimmed.toLowerCase();
  }
  return trimmed;
}

export function isValidPlatformAddress(platform, address) {
  const family = TOKEN_PLATFORM_META[platform]?.family;
  const trimmed = String(address || '').trim();
  if (!family || !trimmed) return false;
  switch (family) {
    case 'evm':
      return /^0x[a-fA-F0-9]{40}$/.test(trimmed);
    case 'solana':
      return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed);
    case 'tron':
      return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(trimmed);
    case 'sui':
      return /^0x[a-fA-F0-9]{1,64}::[A-Za-z_][A-Za-z0-9_]*::[A-Za-z_][A-Za-z0-9_<> ,]*$/.test(trimmed);
    case 'toncoin':
      return /^(EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}$|^0:[a-fA-F0-9]{64}$/.test(trimmed);
    default:
      return false;
  }
}

export function looksLikeAddress(query) {
  const q = String(query || '').trim();
  return (
    /^0x[a-fA-F0-9]{40}$/.test(q)
    || /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(q)
    || /^0x[a-fA-F0-9]{1,64}::/.test(q)
    || /^(EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}$/.test(q)
    || /^0:[a-fA-F0-9]{64}$/.test(q)
    || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q)
  );
}

export function sanitizeLogoUrl(url) {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  if (trimmed.length > 512) return undefined;
  return trimmed;
}

export function decodeAbiString(hexData) {
  if (!hexData || hexData === '0x') return '';
  try {
    const clean = hexData.startsWith('0x') ? hexData.slice(2) : hexData;
    if (!clean || /^0+$/.test(clean)) return '';
    if (clean.length >= 128) {
      const offset = parseInt(clean.slice(0, 64), 16);
      if (offset === 32 || offset * 2 + 64 <= clean.length) {
        const lenStart = offset * 2;
        const len = parseInt(clean.slice(lenStart, lenStart + 64), 16);
        if (Number.isFinite(len) && len > 0 && len <= 256 && lenStart + 64 + len * 2 <= clean.length) {
          return Buffer.from(clean.slice(lenStart + 64, lenStart + 64 + len * 2), 'hex')
            .toString('utf8')
            .replace(/\0/g, '')
            .replace(/[\x00-\x1F\x7F]/g, '')
            .trim();
        }
      }
    }
    if (clean.length === 64) {
      return Buffer.from(clean, 'hex')
        .toString('utf8')
        .replace(/\0/g, '')
        .replace(/[\x00-\x1F\x7F]/g, '')
        .trim();
    }
    return '';
  } catch {
    return '';
  }
}

export function decodeAbiUint(hexData) {
  if (!hexData || hexData === '0x') return null;
  try {
    const normalized = hexData.startsWith('0x') ? hexData : `0x${hexData}`;
    const num = Number(BigInt(normalized));
    if (Number.isInteger(num) && num >= 0 && num <= 36) {
      return num;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchGeckoTerminalToken(platform, address) {
  const network = TOKEN_PLATFORM_META[platform]?.geckoterminal;
  if (!network || !address) return null;
  try {
    const { data } = await axios.get(
      `https://api.geckoterminal.com/api/v2/networks/${encodeURIComponent(network)}/tokens/${encodeURIComponent(address)}`,
      {
        timeout: 5500,
        headers: { Accept: 'application/json' },
      }
    );
    const attr = data?.data?.attributes;
    if (!attr) return null;
    const priceUsd = Number(attr.price_usd);
    const marketCap = Number(attr.market_cap_usd ?? attr.fdv_usd);
    return {
      name: attr.name ? String(attr.name).trim() : '',
      symbol: attr.symbol ? String(attr.symbol).trim() : '',
      decimals: Number.isInteger(Number(attr.decimals)) ? Number(attr.decimals) : undefined,
      logo: sanitizeLogoUrl(attr.image_url),
      priceUsd: Number.isFinite(priceUsd) && priceUsd > 0 ? priceUsd : undefined,
      marketCap: Number.isFinite(marketCap) && marketCap >= 0 ? marketCap : undefined,
    };
  } catch {
    return null;
  }
}

export async function fetchDexScreenerTokenPairs(platform, address) {
  const chainId = TOKEN_PLATFORM_META[platform]?.dexscreener;
  if (!chainId || !address) return [];
  try {
    const { data } = await axios.get(
      `https://api.dexscreener.com/tokens/v1/${encodeURIComponent(chainId)}/${encodeURIComponent(address)}`,
      {
        timeout: 5500,
        headers: { Accept: 'application/json' },
      }
    );
    return Array.isArray(data) ? data : (Array.isArray(data?.pairs) ? data.pairs : []);
  } catch {
    return [];
  }
}

export async function getDexTokenMarket(platform, address) {
  const norm = normalizeAddress(platform, address);
  const cacheKey = `${platform}:${norm}`;
  const cached = dexMarketCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const [gtToken, dsPairs] = await Promise.all([
    fetchGeckoTerminalToken(platform, norm),
    fetchDexScreenerTokenPairs(platform, norm),
  ]);

  let priceUsd = gtToken?.priceUsd;
  let change24h = 0;

  if (dsPairs.length > 0) {
    const matching = dsPairs
      .filter((p) => normalizeAddress(platform, p?.baseToken?.address) === norm && Number(p?.priceUsd) > 0)
      .sort((a, b) => Number(b?.liquidity?.usd || 0) - Number(a?.liquidity?.usd || 0));
    const best = matching[0];
    if (best) {
      if (!priceUsd) {
        priceUsd = Number(best.priceUsd);
      }
      const h24 = Number(best.priceChange?.h24);
      if (Number.isFinite(h24)) {
        change24h = h24;
      }
    }
  }

  if (Number.isFinite(priceUsd) && priceUsd > 0) {
    const result = { priceUsd, change24h };
    dexMarketCache.set(cacheKey, { data: result, expiresAt: Date.now() + MARKET_TTL_MS });
    return result;
  }
  return null;
}

export async function getDexScreenerChartFallback(platform, address, days, fiatRate) {
  // Fetch GeckoTerminal top pool or DexScreener current point so new tokens without OHLCV still render a clean baseline
  const market = await getDexTokenMarket(platform, address);
  if (!market?.priceUsd) return [];
  const now = Date.now();
  const priceNow = market.priceUsd * fiatRate;
  const pct = Number(market.change24h || 0) / 100;
  const prevPrice = pct > -0.99 ? priceNow / (1 + pct) : priceNow;
  const spanMs = Math.min(days, 1) * 24 * 60 * 60 * 1000;
  return [
    { bucket: new Date(now).toISOString(), price: priceNow },
    { bucket: new Date(now - spanMs).toISOString(), price: prevPrice },
  ];
}

function getPairLiquidityScore(pair) {
  const liq = Number(pair?.liquidity?.usd || 0);
  const mc = Number(pair?.marketCap ?? pair?.fdv ?? 0);
  const vol = Number(pair?.volume?.h24 || 0);
  return (Number.isFinite(liq) ? liq : 0) * 10 + (Number.isFinite(vol) ? vol : 0) + (Number.isFinite(mc) ? mc * 0.01 : 0);
}

export async function searchTokens(rawQuery, filterPlatform = '') {
  const q = String(rawQuery || '').trim();
  if (q.length < 2) return [];

  const cacheKey = `${filterPlatform || 'all'}:${q.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const isAddr = looksLikeAddress(q);
  const tasks = [
    axios.get('https://api.dexscreener.com/latest/dex/search', {
      params: { q },
      timeout: 5500,
      headers: { Accept: 'application/json' },
    }),
    axios.get('https://api.geckoterminal.com/api/v2/search/pools', {
      params: { query: q, include: 'base_token,quote_token' },
      timeout: 5500,
      headers: { Accept: 'application/json' },
    }),
  ];

  if (isAddr) {
    tasks.push(
      axios.get(`https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(q)}`, {
        timeout: 5500,
        headers: { Accept: 'application/json' },
      })
    );
  }

  const settled = await Promise.allSettled(tasks);
  const dsSearchPairs = settled[0].status === 'fulfilled' && Array.isArray(settled[0].value?.data?.pairs)
    ? settled[0].value.data.pairs
    : [];
  const gtSearchData = settled[1].status === 'fulfilled' ? settled[1].value?.data : null;
  const dsTokenPairs = settled[2]?.status === 'fulfilled' && Array.isArray(settled[2].value?.data?.pairs)
    ? settled[2].value.data.pairs
    : [];

  const candidates = new Map();
  const upsertCandidate = (item, score) => {
    if (!item || !item.platform || !item.address) return;
    if (filterPlatform && item.platform !== filterPlatform) return;
    if (!isValidPlatformAddress(item.platform, item.address)) return;
    const normAddress = normalizeAddress(item.platform, item.address);
    const id = `${normAddress}@${item.platform}`;
    const prev = candidates.get(id);
    if (!prev || score > prev._score) {
      candidates.set(id, {
        _id: id,
        platform: item.platform,
        type: 'token',
        name: (item.name || prev?.name || item.symbol || '').slice(0, 80),
        symbol: (item.symbol || prev?.symbol || '').slice(0, 32),
        address: normAddress,
        decimals: item.decimals ?? prev?.decimals,
        logo: item.logo || prev?.logo,
        priceUsd: item.priceUsd ?? prev?.priceUsd,
        marketCap: item.marketCap ?? prev?.marketCap,
        custom: true,
        _score: score,
      });
    } else if (prev) {
      if (!prev.logo && item.logo) prev.logo = item.logo;
      if (prev.decimals === undefined && item.decimals !== undefined) prev.decimals = item.decimals;
    }
  };

  for (const pair of [...dsTokenPairs, ...dsSearchPairs]) {
    const platform = DEXSCREENER_TO_PLATFORM[String(pair?.chainId || '').toLowerCase()];
    if (!platform) continue;
    const base = pair?.baseToken;
    if (!base?.address || (!base?.symbol && !base?.name)) continue;
    const score = getPairLiquidityScore(pair);
    const priceUsd = Number(pair.priceUsd);
    const marketCap = Number(pair.marketCap ?? pair.fdv);
    upsertCandidate({
      platform,
      address: base.address,
      name: base.name || base.symbol,
      symbol: base.symbol || base.name,
      logo: sanitizeLogoUrl(pair?.info?.imageUrl),
      priceUsd: Number.isFinite(priceUsd) && priceUsd > 0 ? priceUsd : undefined,
      marketCap: Number.isFinite(marketCap) && marketCap >= 0 ? marketCap : undefined,
    }, score);
  }

  // Merge GeckoTerminal pool search + included base tokens (captures decimals & newly deployed pools!)
  const gtTokensById = new Map();
  if (Array.isArray(gtSearchData?.included)) {
    for (const inc of gtSearchData.included) {
      if (inc?.type === 'token' && inc?.id) {
        gtTokensById.set(inc.id, inc.attributes || {});
      }
    }
  }
  if (Array.isArray(gtSearchData?.data)) {
    for (const pool of gtSearchData.data) {
      const baseRefId = pool?.relationships?.base_token?.data?.id;
      const netId = pool?.relationships?.network?.data?.id || (baseRefId ? baseRefId.split('_')[0] : '');
      const platform = GECKOTERMINAL_TO_PLATFORM[netId];
      if (!platform) continue;
      const baseAttr = (baseRefId && gtTokensById.get(baseRefId)) || {};
      const addr = baseAttr.address || (baseRefId && baseRefId.includes('_') ? baseRefId.slice(baseRefId.indexOf('_') + 1) : '');
      if (!addr) continue;
      const poolAttr = pool?.attributes || {};
      const liq = Number(poolAttr.reserve_in_usd || 0);
      const priceUsd = Number(poolAttr.base_token_price_usd);
      const marketCap = Number(poolAttr.fdv_usd ?? poolAttr.market_cap_usd);
      upsertCandidate({
        platform,
        address: addr,
        name: baseAttr.name || poolAttr.name?.split('/')[0]?.trim() || baseAttr.symbol || '',
        symbol: baseAttr.symbol || poolAttr.name?.split('/')[0]?.trim() || '',
        decimals: Number.isInteger(Number(baseAttr.decimals)) ? Number(baseAttr.decimals) : undefined,
        logo: sanitizeLogoUrl(baseAttr.image_url),
        priceUsd: Number.isFinite(priceUsd) && priceUsd > 0 ? priceUsd : undefined,
        marketCap: Number.isFinite(marketCap) && marketCap >= 0 ? marketCap : undefined,
      }, (Number.isFinite(liq) ? liq : 0) * 10);
    }
  }

  const qLower = q.toLowerCase();
  const results = [...candidates.values()]
    .filter((item) => item.name && item.symbol)
    .sort((a, b) => {
      const aExactAddr = a.address.toLowerCase() === qLower ? 1 : 0;
      const bExactAddr = b.address.toLowerCase() === qLower ? 1 : 0;
      if (aExactAddr !== bExactAddr) return bExactAddr - aExactAddr;

      const aExactSym = a.symbol.toLowerCase() === qLower ? 1 : 0;
      const bExactSym = b.symbol.toLowerCase() === qLower ? 1 : 0;
      if (aExactSym !== bExactSym) return bExactSym - aExactSym;

      return b._score - a._score;
    })
    .slice(0, 40)
    .map(({ _score, ...rest }) => rest);

  searchCache.set(cacheKey, { data: results, expiresAt: Date.now() + SEARCH_TTL_MS });
  return results;
}

export function getCachedTokenMeta(platform, address) {
  const norm = normalizeAddress(platform, address);
  const cached = tokenMetaCache.get(`${platform}:${norm}`);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  return null;
}

export function setCachedTokenMeta(platform, address, data) {
  const norm = normalizeAddress(platform, address);
  tokenMetaCache.set(`${platform}:${norm}`, { data, expiresAt: Date.now() + META_TTL_MS });
}
