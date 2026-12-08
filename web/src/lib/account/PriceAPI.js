import ExpiryMap from 'expiry-map';
import { chunks } from '../helpers.js';
import pMemoize from 'p-memoize';

const periodToDays = {
  '1D': 1,
  '7D': 7,
  '14D': 14,
  '1M': 30,
  '1Y': 365,
};

export default class PriceAPI {
  #request;

  constructor({ request, account }) {
    this.#request = pMemoize(async (config) => {
      return await request({
        seed: 'device',
        ...config,
        baseURL: account.getBaseURL('price'),
      });
    }, {
      cache: new ExpiryMap(1 * 60 * 1000),
      cacheKey(args) {
        return JSON.stringify(args);
      },
    });
  }

  async market(ids, currency) {
    if (ids.length === 0) return [];
    return (await Promise.all(chunks(ids, 50).map(async (chunk) => {
      const res = await this.#request({
        url: 'api/v1/prices',
        params: {
          cryptoIds: chunk.join(),
          fiat: currency,
        },
      });
      return Array.isArray(res) ? res : [];
    }))).flat();
  }

  async chart(id, period, currency, meta = {}) {
    const res = await this.#request({
      url: `api/v1/chart/${id}`,
      params: {
        fiat: currency,
        days: periodToDays[period],
        ...(meta.platform ? { platform: meta.platform } : {}),
        ...(meta.address ? { address: meta.address } : {}),
        ...(meta.symbol ? { symbol: meta.symbol } : {}),
      },
    });
    return Array.isArray(res) ? res : [];
  }
}
