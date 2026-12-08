import cryptoDb from '@coinspace/crypto-db';
import db from './db.js';

const COLLECTION = 'cryptos';

const DEFAULT_CUSTOM_TOKENS = [
  {
    _id: 'tamiyanoia@binance-smart-chain',
    asset: 'tamiyanoia',
    platform: 'binance-smart-chain',
    type: 'token',
    name: 'TAMIYANOIA',
    symbol: 'TAMIYANOIA',
    address: '0x8bea530150675c1ec537bde45c0480164590c898',
    decimals: 18,
    logo: '/assets/aistudio/tamiswap_00325eac.png',
  },
];

const POPULAR_IDS = [
  'tamiyanoia@binance-smart-chain',
  'bitcoin@bitcoin',
  'binance-coin@binance-smart-chain',
  'ethereum@ethereum',
  'tether@ethereum',
  'solana@solana',
  'xrp@ripple',
  'usd-coin@ethereum',
  'dogecoin@dogecoin',
  'cardano@cardano',
  'tron@tron',
  'litecoin@litecoin',
  'monero@monero',
  'toncoin@toncoin',
  'sui@sui',
  'bitcoin-cash@bitcoin-cash',
  'stellar@stellar',
  'dash@dash',
  'polygon@polygon',
  'avalanche@avalanche-c-chain',
  'ethereum@arbitrum',
  'ethereum@optimism',
  'ethereum@base',
  'ethereum-classic@ethereum-classic',
  'sonic@sonic',
  'zcash@zcash',
  'kaspa@kaspa',
  'eos@eos',
];

const popularRankMap = new Map(POPULAR_IDS.map((id, index) => [id, index + 1]));

const customIds = new Set(DEFAULT_CUSTOM_TOKENS.map((item) => item._id));
const baseCryptos = [
  ...cryptoDb.filter((item) => !customIds.has(item._id)),
  ...DEFAULT_CUSTOM_TOKENS,
];

const enrichedCryptos = baseCryptos
  .map((item, idx) => {
    const popularRank = popularRankMap.get(item._id);
    const rank = popularRank ?? (item.type === 'coin' ? 100 + idx : 1000 + idx);
    return {
      ...item,
      deprecated: Boolean(item.deprecated),
      rank,
      meta: {
        ...(item.meta || {}),
        rank,
        ...(popularRank ? { popular: popularRank } : {}),
      },
    };
  })
  .sort((a, b) => a.rank - b.rank || a._id.localeCompare(b._id));

const cryptosById = new Map(enrichedCryptos.map((item) => [item._id, item]));

const cachedV1Cryptos = enrichedCryptos.map((item) => {
  const out = { ...item };
  delete out.rank;
  delete out.prices;
  delete out.change;
  delete out.updated_at;
  delete out.synchronized_at;
  return out;
});

const cachedV4Cryptos = [...enrichedCryptos]
  .sort((a, b) => Number(a.deprecated) - Number(b.deprecated) || a.rank - b.rank || a._id.localeCompare(b._id))
  .map((item) => {
    const out = { ...item };
    delete out.synchronized_at;
    delete out.updated_at;
    delete out.prices;
    delete out.change;
    return out;
  });

let seedPromise = null;
async function ensureSeeded() {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const existing = await db.collection(COLLECTION).find({}, { limit: 1 }).toArray();
    if (existing.length > 0) {
      const hasCustom = await db.collection(COLLECTION).findOne({ _id: 'tamiyanoia@binance-smart-chain' });
      if (hasCustom) {
        return;
      }
      const syncIds = new Set([
        ...DEFAULT_CUSTOM_TOKENS.map((item) => item._id),
        ...POPULAR_IDS,
      ]);
      const syncOps = [...syncIds]
        .map((id) => cryptosById.get(id))
        .filter(Boolean)
        .map((item) => ({
          updateOne: {
            filter: { _id: item._id },
            update: { $set: item },
            upsert: true,
          },
        }));
      if (syncOps.length > 0) {
        await db.collection(COLLECTION).bulkWrite(syncOps);
      }
      return;
    }
    const ops = enrichedCryptos.map((item) => ({
      updateOne: {
        filter: { _id: item._id },
        update: { $setOnInsert: item },
        upsert: true,
      },
    }));
    await db.collection(COLLECTION).bulkWrite(ops);
  })().catch((err) => {
    seedPromise = null;
    throw err;
  });
  return seedPromise;
}

function getById(id) {
  return cryptosById.get(id);
}

function getV1Cryptos() {
  return cachedV1Cryptos;
}

async function getAll(limit = 0) {
  await ensureSeeded();
  if (!limit) {
    return cachedV1Cryptos.filter((item) => !item.deprecated);
  }
  return cachedV1Cryptos.filter((item) => !item.deprecated).slice(0, limit);
}

async function getAllV4(limit = 0) {
  await ensureSeeded();
  if (!limit) {
    return cachedV4Cryptos;
  }
  return cachedV4Cryptos.slice(0, limit);
}

function getTicker(id) {
  return db.collection(COLLECTION)
    .findOne({
      _id: id,
      // 7 days ago
      'updated_at.prices': { $gte: new Date(Date.now() - (7 * 24 * 60 * 60 * 1000)) },
    }, {
      projection: {
        prices: 1,
      },
    });
}

function getTickers(ids) {
  return db.collection(COLLECTION)
    .find({
      _id: { $in: ids },
      // 7 days ago
      'updated_at.prices': { $gte: new Date(Date.now() - (7 * 24 * 60 * 60 * 1000)) },
    }, {
      sort: {
        rank: 1,
      },
      projection: {
        prices: 1,
      },
    })
    .sort()
    .toArray();
}

async function getTickersPublic(ids) {
  const tickers = await db.collection(COLLECTION)
    .find({
      $or: ids.map((id) => {
        const [asset, platform] = id.split('@');
        if (['ethereum', 'binance-smart-chain', 'avalanche-c-chain', 'polygon'].includes(platform)
          && /^0x[a-fA-F0-9]{40}$/.test(asset)) {
          // ETH, BSC, AVAX, POLYGON address
          return {
            address: asset.toLowerCase(),
            platform,
          };
        } else if (['tron'].includes(platform)
          && /^T[123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz]{33}$/.test(asset)) {
          // Tron address
          return {
            address: asset,
            platform,
          };
        } else if (['solana'].includes(platform)
          && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(asset)) {
          // Solana address
          return {
            address: asset,
            platform,
          };
        } else {
          return {
            _id: id,
          };
        }
      }),
      // 7 days ago
      'updated_at.prices': { $gte: new Date(Date.now() - (7 * 24 * 60 * 60 * 1000)) },
    }, {
      projection: {
        prices: 1,
        address: 1,
        platform: 1,
      },
    })
    .toArray();

  return ids.map((id) => {
    for (const ticker of tickers) {
      if (id === ticker._id) {
        return {
          _id: ticker._id,
          prices: ticker.prices,
        };
      } else if (id === `${ticker.address}@${ticker.platform}`) {
        return {
          _id: `${ticker.address}@${ticker.platform}`,
          prices: ticker.prices,
        };
      }
    }
  }).filter(Boolean);
}

async function getMarket(coingeckoIds, currency) {
  const data = await db.collection(COLLECTION)
    .aggregate([{
      $match: {
        'coingecko.id': { $in: coingeckoIds },
        // 7 days ago
        'updated_at.prices': { $gte: new Date(Date.now() - (7 * 24 * 60 * 60 * 1000)) },
      },
    }, {
      $sort: { 'updated_at.prices': -1 },
    }, {
      $group: {
        _id: '$coingecko.id',
        prices: { $first: '$prices' },
        change: { $first: '$change' },
      },
    }]).toArray();
  return data.map((item) => {
    return {
      id: item._id,
      current_price: item.prices[currency],
      price_change_percentage_24h_in_currency: item.change[currency],
    };
  });
}

export default {
  ensureSeeded,
  getById,
  getV1Cryptos,
  getAll,
  getAllV4,
  getTicker,
  getTickers,
  getTickersPublic,
  getMarket,
};
