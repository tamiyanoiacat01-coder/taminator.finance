import axios from 'axios';
import express from 'express';
import cryptos from '../cryptos.js';
import { resolveTokenMetadata } from '../nodeApi.js';
import {
  TOKEN_PLATFORM_META,
  getDexScreenerChartFallback,
  getDexTokenMarket,
  isValidPlatformAddress,
  looksLikeAddress,
  normalizeAddress,
  searchTokens,
} from '../tokenLookup.js';
import {
  createSwapTransaction,
  estimateSwap,
  getSwapTransactions,
  validateSwapAddress,
} from '../swap.js';

const router = express.Router();

const PRICE_TTL_MS = 60 * 1000;
const CHART_TTL_MS = 5 * 60 * 1000;
const priceCache = new Map();
const chartCache = new Map();

const PROVIDERS = [
  { id: 'direct', name: 'Swap', logo: 'changelly.svg' },
  { id: 'changelly', name: 'Changelly', logo: 'changelly.svg' },
  { id: 'changenow', name: 'ChangeNOW', logo: 'changenow.svg' },
  { id: 'changehero', name: 'ChangeHero', logo: 'changehero.svg' },
  { id: 'letsexchange', name: 'LetsExchange', logo: 'letsexchange.svg' },
  { id: 'whynot', name: 'WhyNot', logo: 'whynot.svg' },
];

function resolveCrypto(id, fallback = {}) {
  const found = cryptos.getById(id);
  if (found) return found;
  if (fallback?.platform) {
    return {
      _id: id,
      platform: fallback.platform,
      type: fallback.address ? 'token' : 'coin',
      address: fallback.address,
      decimals: Number(fallback.decimals ?? 18),
      symbol: fallback.symbol || '',
      custom: Boolean(fallback.custom),
    };
  }
  return undefined;
}

router.get('/cryptos', (req, res) => {
  res.json(cryptos.getV1Cryptos());
});

router.get('/tokens/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const platform = typeof req.query.platform === 'string' ? req.query.platform.trim() : '';
  if (q.length < 2) {
    return res.json([]);
  }
  try {
    let results = await searchTokens(q, platform);
    if (results.length === 0 && looksLikeAddress(q)) {
      let candidates = [];
      if (platform && TOKEN_PLATFORM_META[platform]) {
        candidates = [platform];
      } else if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(q)) {
        candidates = ['tron'];
      } else if (/^0x[a-fA-F0-9]{1,64}::/.test(q)) {
        candidates = ['sui'];
      } else if (/^(EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}$|^0:[a-fA-F0-9]{64}$/.test(q)) {
        candidates = ['toncoin'];
      } else if (/^0x[a-fA-F0-9]{40}$/.test(q)) {
        candidates = [
          'ethereum',
          'binance-smart-chain',
          'base',
          'arbitrum',
          'polygon',
          'optimism',
          'avalanche-c-chain',
          'sonic',
          'fantom',
        ];
      } else {
        candidates = ['solana'];
      }
      const resolved = await Promise.all(
        candidates.map(async (candPlatform) => {
          const meta = await resolveTokenMetadata(candPlatform, q).catch(() => null);
          if (!meta) return null;
          const normAddr = normalizeAddress(candPlatform, q);
          return {
            _id: `${normAddr}@${candPlatform}`,
            platform: candPlatform,
            type: 'token',
            name: meta.name,
            symbol: meta.symbol,
            address: normAddr,
            decimals: meta.decimals,
            ...(meta.logo ? { logo: meta.logo } : {}),
            custom: true,
          };
        })
      );
      results = resolved.filter(Boolean);
    }
    return res.json(results);
  } catch (err) {
    console.warn('tokens search error:', err.message);
    return res.json([]);
  }
});

const BINANCE_SYMBOL_OVERRIDES = {
  bitcoin: 'BTCUSDT',
  binancecoin: 'BNBUSDT',
  ethereum: 'ETHUSDT',
  solana: 'SOLUSDT',
  ripple: 'XRPUSDT',
  'usd-coin': 'USDCUSDT',
  dogecoin: 'DOGEUSDT',
  cardano: 'ADAUSDT',
  tron: 'TRXUSDT',
  litecoin: 'LTCUSDT',
  'the-open-network': 'TONUSDT',
  sui: 'SUIUSDT',
  'bitcoin-cash': 'BCHUSDT',
  stellar: 'XLMUSDT',
  dash: 'DASHUSDT',
  'matic-network': 'POLUSDT',
  'polygon-ecosystem-token': 'POLUSDT',
  'avalanche-2': 'AVAXUSDT',
  'ethereum-classic': 'ETCUSDT',
  'sonic-3': 'SUSDT',
  zcash: 'ZECUSDT',
  eos: 'EOSUSDT',
  chainlink: 'LINKUSDT',
  uniswap: 'UNIUSDT',
  aave: 'AAVEUSDT',
  pancakeswap: 'CAKEUSDT',
  'pancakeswap-token': 'CAKEUSDT',
  'shiba-inu': 'SHIBUSDT',
  pepe: 'PEPEUSDT',
  arbitrum: 'ARBUSDT',
  optimism: 'OPUSDT',
};

const STABLE_SYMBOLS = new Set(['USDT', 'USDC', 'BUSD', 'FDUSD', 'DAI', 'TUSD', 'USDD', 'USDP']);

const GECKOTERMINAL_NETWORKS = {
  'binance-smart-chain': 'bsc',
  ethereum: 'eth',
  polygon: 'polygon_pos',
  arbitrum: 'arbitrum',
  optimism: 'optimism',
  base: 'base',
  'avalanche-c-chain': 'avax',
  fantom: 'ftm',
  sonic: 'sonic',
  solana: 'solana',
  tron: 'tron',
  sui: 'sui-network',
  toncoin: 'ton',
};

const fxCache = new Map();
const FX_TTL_MS = 15 * 60 * 1000;
const gtPoolCache = new Map();

async function getUsdToFiatRate(fiat) {
  const code = String(fiat || 'usd').toUpperCase();
  if (code === 'USD') return 1;
  const cached = fxCache.get(code);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.rate;
  }
  try {
    const { data } = await axios.get('https://open.er-api.com/v6/latest/USD', { timeout: 5000 });
    const rate = Number(data?.rates?.[code]);
    if (Number.isFinite(rate) && rate > 0) {
      fxCache.set(code, { rate, expiresAt: Date.now() + FX_TTL_MS });
      return rate;
    }
  } catch {
    // fallback below
  }
  return cached?.rate || 1;
}

function resolveBinanceSymbol(crypto) {
  const cgId = crypto?.coingecko?.id;
  if (cgId && BINANCE_SYMBOL_OVERRIDES[cgId]) {
    return BINANCE_SYMBOL_OVERRIDES[cgId];
  }
  if (crypto?.address) {
    return null;
  }
  const sym = String(crypto?.symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!sym || STABLE_SYMBOLS.has(sym)) {
    return sym === 'USDC' ? 'USDCUSDT' : null;
  }
  return `${sym}USDT`;
}

function getBinanceKlineParams(days) {
  if (days <= 1) return { interval: '15m', limit: 96 };
  if (days <= 7) return { interval: '2h', limit: 84 };
  if (days <= 14) return { interval: '4h', limit: 84 };
  if (days <= 30) return { interval: '6h', limit: 120 };
  return { interval: '1d', limit: 365 };
}

async function fetchBinanceChart(crypto, days, fiatRate) {
  const sym = String(crypto?.symbol || '').toUpperCase();
  if (sym === 'USDT' || crypto?.coingecko?.id === 'tether') {
    const { interval, limit } = getBinanceKlineParams(days);
    const { data } = await axios.get('https://api.binance.com/api/v3/klines', {
      params: { symbol: 'USDCUSDT', interval, limit },
      timeout: 6000,
    });
    if (!Array.isArray(data) || data.length === 0) return [];
    return data
      .map((row) => {
        const usdc = Number(row[4]) || 1;
        return {
          bucket: new Date(Number(row[0])).toISOString(),
          price: (1 / usdc) * fiatRate,
        };
      })
      .reverse();
  }

  const binanceSymbol = resolveBinanceSymbol(crypto);
  if (!binanceSymbol) return [];
  const { interval, limit } = getBinanceKlineParams(days);
  const { data } = await axios.get('https://api.binance.com/api/v3/klines', {
    params: { symbol: binanceSymbol, interval, limit },
    timeout: 6000,
  });
  if (!Array.isArray(data) || data.length === 0) return [];
  return data
    .map((row) => ({
      bucket: new Date(Number(row[0])).toISOString(),
      price: Number(row[4]) * fiatRate,
    }))
    .filter((pt) => Number.isFinite(pt.price) && pt.price > 0)
    .reverse();
}

async function getGeckoTerminalTopPool(network, address) {
  const key = `${network}:${address.toLowerCase()}`;
  const cached = gtPoolCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.pool;
  }
  const { data } = await axios.get(
    `https://api.geckoterminal.com/api/v2/networks/${encodeURIComponent(network)}/tokens/${encodeURIComponent(address)}/pools`,
    {
      params: { page: 1 },
      timeout: 7000,
      headers: { Accept: 'application/json' },
    }
  );
  const pool = Array.isArray(data?.data) ? data.data[0] : null;
  if (pool) {
    gtPoolCache.set(key, { pool, expiresAt: Date.now() + PRICE_TTL_MS });
  }
  return pool;
}

async function fetchGeckoTerminalChart(crypto, days, fiatRate) {
  const network = GECKOTERMINAL_NETWORKS[crypto?.platform];
  const address = crypto?.address;
  if (!network || !address) return [];

  const pool = await getGeckoTerminalTopPool(network, address);
  const poolAddress = pool?.attributes?.address;
  if (!poolAddress) return [];

  let timeframe = 'hour';
  let aggregate = 1;
  let limit = 24;
  if (days <= 1) {
    timeframe = 'minute';
    aggregate = 15;
    limit = 96;
  } else if (days <= 7) {
    timeframe = 'hour';
    aggregate = 2;
    limit = 84;
  } else if (days <= 14) {
    timeframe = 'hour';
    aggregate = 4;
    limit = 84;
  } else if (days <= 30) {
    timeframe = 'day';
    aggregate = 1;
    limit = 30;
  } else {
    timeframe = 'day';
    aggregate = 1;
    limit = 365;
  }

  const { data } = await axios.get(
    `https://api.geckoterminal.com/api/v2/networks/${encodeURIComponent(network)}/pools/${encodeURIComponent(poolAddress)}/ohlcv/${timeframe}`,
    {
      params: { aggregate, limit, currency: 'usd' },
      timeout: 7000,
      headers: { Accept: 'application/json' },
    }
  );
  const list = data?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list) || list.length === 0) return [];
  return list
    .map((row) => ({
      bucket: new Date(Number(row[0]) * 1000).toISOString(),
      price: Number(row[4]) * fiatRate,
    }))
    .filter((pt) => Number.isFinite(pt.price) && pt.price > 0);
}

router.get('/prices', async (req, res) => {
  const rawIds = typeof req.query.cryptoIds === 'string' ? req.query.cryptoIds : '';
  const fiat = (typeof req.query.fiat === 'string' && req.query.fiat ? req.query.fiat : 'USD').toLowerCase();
  const ids = rawIds.split(',').map((s) => s.trim()).filter(Boolean);
  if (ids.length === 0) {
    return res.json([]);
  }

  const cacheKey = `${fiat}:${[...ids].sort().join(',')}`;
  const cached = priceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && cached.data.length > 0) {
    return res.json(cached.data);
  }

  const resultMap = new Map();
  const cgIdToCryptoIds = new Map();
  const unresolvedCryptos = [];

  const resolvePriceCrypto = (cryptoId) => {
    const known = cryptos.getById(cryptoId);
    if (known) return known;
    const at = cryptoId.lastIndexOf('@');
    if (at > 0) {
      const address = cryptoId.slice(0, at);
      const platform = cryptoId.slice(at + 1);
      if (TOKEN_PLATFORM_META[platform] && isValidPlatformAddress(platform, address)) {
        return {
          _id: cryptoId,
          platform,
          type: 'token',
          address: normalizeAddress(platform, address),
          custom: true,
        };
      }
    }
    return undefined;
  };

  for (const cryptoId of ids) {
    const crypto = resolvePriceCrypto(cryptoId);
    if (!crypto) continue;
    if (crypto.coingecko?.id) {
      if (!cgIdToCryptoIds.has(crypto.coingecko.id)) {
        cgIdToCryptoIds.set(crypto.coingecko.id, []);
      }
      cgIdToCryptoIds.get(crypto.coingecko.id).push(cryptoId);
    } else {
      unresolvedCryptos.push(crypto);
    }
  }

  const cgIds = [...cgIdToCryptoIds.keys()].sort();
  if (cgIds.length > 0) {
    try {
      const { data } = await axios.get('https://api.coingecko.com/api/v3/coins/markets', {
        params: {
          vs_currency: fiat,
          ids: cgIds.join(','),
          price_change_percentage: '24h,7d,14d,30d,1y',
        },
        timeout: 5000,
      });

      if (Array.isArray(data)) {
        for (const coin of data) {
          const matchedIds = cgIdToCryptoIds.get(coin.id) || [];
          for (const cryptoId of matchedIds) {
            resultMap.set(cryptoId, {
              cryptoId,
              price: coin.current_price ?? 0,
              price_change_1d: coin.price_change_percentage_24h_in_currency ?? coin.price_change_percentage_24h ?? 0,
              price_change_7d: coin.price_change_percentage_7d_in_currency ?? 0,
              price_change_14d: coin.price_change_percentage_14d_in_currency ?? 0,
              price_change_1m: coin.price_change_percentage_30d_in_currency ?? 0,
              price_change_1y: coin.price_change_percentage_1y_in_currency ?? 0,
            });
          }
        }
      }
    } catch (err) {
      console.warn('coingecko prices fallback:', err.message);
    }
  }

  for (const cryptoId of ids) {
    if (!resultMap.has(cryptoId)) {
      const crypto = resolvePriceCrypto(cryptoId);
      if (crypto && !unresolvedCryptos.some((c) => c._id === crypto._id)) {
        unresolvedCryptos.push(crypto);
      }
    }
  }

  if (unresolvedCryptos.length > 0) {
    const fiatRate = await getUsdToFiatRate(fiat);
    const binanceQueue = [];
    const gtQueue = [];
    for (const crypto of unresolvedCryptos) {
      if (resultMap.has(crypto._id)) continue;
      if (String(crypto.symbol || '').toUpperCase() === 'USDT' || crypto.coingecko?.id === 'tether') {
        resultMap.set(crypto._id, {
          cryptoId: crypto._id,
          price: 1 * fiatRate,
          price_change_1d: 0,
          price_change_7d: 0,
          price_change_14d: 0,
          price_change_1m: 0,
          price_change_1y: 0,
        });
        continue;
      }
      const bSym = resolveBinanceSymbol(crypto);
      if (bSym) {
        binanceQueue.push({ crypto, bSym });
      } else if (crypto.address && TOKEN_PLATFORM_META[crypto.platform]) {
        gtQueue.push(crypto);
      }
    }

    if (binanceQueue.length > 0) {
      try {
        const symbols = [...new Set(binanceQueue.map((item) => item.bSym))];
        const { data } = await axios.get('https://api.binance.com/api/v3/ticker/24hr', {
          params: { symbols: JSON.stringify(symbols) },
          timeout: 5000,
        });
        const bySym = new Map(Array.isArray(data) ? data.map((t) => [t.symbol, t]) : []);
        for (const { crypto, bSym } of binanceQueue) {
          const ticker = bySym.get(bSym);
          if (ticker) {
            const p = Number(ticker.lastPrice) * fiatRate;
            const ch = Number(ticker.priceChangePercent) || 0;
            if (Number.isFinite(p) && p > 0) {
              resultMap.set(crypto._id, {
                cryptoId: crypto._id,
                price: p,
                price_change_1d: ch,
                price_change_7d: ch,
                price_change_14d: ch,
                price_change_1m: ch,
                price_change_1y: ch,
              });
            }
          } else if (crypto.address && TOKEN_PLATFORM_META[crypto.platform]) {
            gtQueue.push(crypto);
          }
        }
      } catch (err) {
        console.warn('binance prices fallback:', err.message);
        for (const { crypto } of binanceQueue) {
          if (crypto.address && TOKEN_PLATFORM_META[crypto.platform]) {
            gtQueue.push(crypto);
          }
        }
      }
    }

    await Promise.all(gtQueue.slice(0, 15).map(async (crypto) => {
      if (resultMap.has(crypto._id)) return;
      try {
        let usdPrice;
        let ch24 = 0;
        const net = GECKOTERMINAL_NETWORKS[crypto.platform];
        if (net) {
          const pool = await getGeckoTerminalTopPool(net, crypto.address).catch(() => null);
          usdPrice = Number(pool?.attributes?.base_token_price_usd);
          ch24 = Number(pool?.attributes?.price_change_percentage?.h24 || 0);
        }
        if (!Number.isFinite(usdPrice) || usdPrice <= 0) {
          const dexMarket = await getDexTokenMarket(crypto.platform, crypto.address).catch(() => null);
          if (dexMarket) {
            usdPrice = dexMarket.priceUsd;
            ch24 = dexMarket.change24h || 0;
          }
        }
        if (Number.isFinite(usdPrice) && usdPrice > 0) {
          resultMap.set(crypto._id, {
            cryptoId: crypto._id,
            price: usdPrice * fiatRate,
            price_change_1d: ch24,
            price_change_7d: ch24,
            price_change_14d: ch24,
            price_change_1m: ch24,
            price_change_1y: ch24,
          });
        }
      } catch {}
    }));
  }

  const result = [...resultMap.values()];
  if (result.length > 0) {
    priceCache.set(cacheKey, {
      data: result,
      expiresAt: Date.now() + PRICE_TTL_MS,
    });
    return res.json(result);
  }

  if (cached) {
    return res.json(cached.data);
  }
  return res.json([]);
});

router.get('/chart/:id', async (req, res) => {
  const cryptoId = req.params.id;
  const fiat = (typeof req.query.fiat === 'string' && req.query.fiat ? req.query.fiat : 'USD').toLowerCase();
  const daysNum = Number(req.query.days) || 1;
  const days = [1, 7, 14, 30, 365].includes(daysNum) ? daysNum : 1;

  const crypto = resolveCrypto(cryptoId, {
    platform: typeof req.query.platform === 'string' ? req.query.platform : '',
    address: typeof req.query.address === 'string' ? req.query.address : '',
    symbol: typeof req.query.symbol === 'string' ? req.query.symbol : '',
  });
  if (!crypto) {
    return res.json([]);
  }

  const cacheKey = `${crypto._id}:${fiat}:${days}`;
  const cached = chartCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && cached.data.length > 0) {
    return res.json(cached.data);
  }

  const fiatRate = await getUsdToFiatRate(fiat);

  // 1. Try Binance historical klines (fast & unthrottled for major coins/tokens)
  try {
    const binancePoints = await fetchBinanceChart(crypto, days, fiatRate);
    if (binancePoints.length > 1) {
      chartCache.set(cacheKey, {
        data: binancePoints,
        expiresAt: Date.now() + CHART_TTL_MS,
      });
      return res.json(binancePoints);
    }
  } catch {
    // Fall through to DEX / CoinGecko
  }

  // 2. Try GeckoTerminal DEX OHLCV for on-chain contract tokens (including custom & micro-cap tokens)
  if (crypto.address && TOKEN_PLATFORM_META[crypto.platform]) {
    if (GECKOTERMINAL_NETWORKS[crypto.platform]) {
      try {
        const gtPoints = await fetchGeckoTerminalChart(crypto, days, fiatRate);
        if (gtPoints.length > 1) {
          chartCache.set(cacheKey, {
            data: gtPoints,
            expiresAt: Date.now() + CHART_TTL_MS,
          });
          return res.json(gtPoints);
        }
      } catch (err) {
        console.warn('geckoterminal chart fallback:', err.message);
      }
    }
    try {
      const dsPoints = await getDexScreenerChartFallback(crypto.platform, crypto.address, days, fiatRate);
      if (dsPoints.length > 1) {
        chartCache.set(cacheKey, {
          data: dsPoints,
          expiresAt: Date.now() + CHART_TTL_MS,
        });
        return res.json(dsPoints);
      }
    } catch {
      // Fall through to CoinGecko
    }
  }

  // 3. Fall back to CoinGecko market_chart
  const cgId = crypto?.coingecko?.id;
  if (cgId) {
    try {
      const { data } = await axios.get(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(cgId)}/market_chart`, {
        params: {
          vs_currency: fiat,
          days,
        },
        timeout: 6000,
      });

      const points = Array.isArray(data?.prices)
        ? data.prices
          .filter((pair) => Array.isArray(pair) && pair.length >= 2)
          .map(([ts, price]) => ({
            bucket: new Date(ts).toISOString(),
            price,
          }))
          .reverse()
        : [];

      if (points.length > 0) {
        chartCache.set(cacheKey, {
          data: points,
          expiresAt: Date.now() + CHART_TTL_MS,
        });
        return res.json(points);
      }
    } catch (err) {
      console.warn('chart fallback:', err.message);
    }
  }

  if (cached) {
    return res.json(cached.data);
  }
  return res.json([]);
});

// Cards status & config
router.get('/public/status', (req, res) => {
  res.json({ enabled: false });
});

router.get('/config', (req, res) => {
  res.json({ products: [], deposit: {} });
});

router.get('/cards', (req, res) => {
  res.json([]);
});

// Swap/exchange endpoints
router.get('/providers', (req, res) => {
  res.json(PROVIDERS);
});

router.get('/estimate', async (req, res) => {
  try {
    const fromCrypto = resolveCrypto(req.query.from, {
      platform: req.query.fromPlatform,
      address: req.query.fromAddressToken,
      decimals: req.query.fromDecimals,
      symbol: req.query.fromSymbol,
      custom: true,
    });
    const toCrypto = resolveCrypto(req.query.to, {
      platform: req.query.toPlatform,
      address: req.query.toAddressToken,
      decimals: req.query.toDecimals,
      symbol: req.query.toSymbol,
      custom: true,
    });
    const amountStr = typeof req.query.amount === 'string' ? req.query.amount : '';
    const fromAddress = typeof req.query.fromAddress === 'string' ? req.query.fromAddress : undefined;

    const result = await estimateSwap({ fromCrypto, toCrypto, amountStr, fromAddress });
    return res.json(result);
  } catch (err) {
    console.warn('estimate fallback:', err.message);
    return res.json([]);
  }
});

router.get('/transactions/:provider', async (req, res) => {
  const raw = typeof req.query.transactions === 'string' ? req.query.transactions : '';
  const ids = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (!ids.length) return res.json([]);
  try {
    const updates = await getSwapTransactions(ids);
    return res.json(updates);
  } catch {
    return res.json([]);
  }
});

router.post('/transaction/:provider', async (req, res) => {
  try {
    const {
      from,
      to,
      amount,
      address,
      extraId,
      refundAddress,
      fromCrypto: fromBody,
      toCrypto: toBody,
      estimation,
    } = req.body || {};

    const fromCrypto = resolveCrypto(from, fromBody);
    const toCrypto = resolveCrypto(to, toBody);
    const result = await createSwapTransaction({
      fromCrypto,
      toCrypto,
      amountStr: amount,
      address,
      extraId,
      refundAddress,
      estimation,
    });
    return res.json(result);
  } catch (err) {
    console.warn('create swap error:', err.message);
    return res.status(400).json({ error: err.message || 'Unable to create swap' });
  }
});

router.get('/validate/:provider', (req, res) => {
  const cryptoObj = resolveCrypto(req.query.cryptoId, {
    platform: req.query.platform || String(req.query.cryptoId || '').split('@')[1],
  });
  const isValid = validateSwapAddress({
    cryptoObj,
    address: req.query.address,
  });
  res.json({ isValid });
});

// Ramps endpoints
router.get('/buy', (req, res) => {
  res.json([]);
});

router.get('/sell', (req, res) => {
  res.json([]);
});

export default router;
