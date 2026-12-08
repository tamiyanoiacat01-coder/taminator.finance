import ChangeHeroExchange from './ChangeHeroExchange.js';
import ChangeNOWExchange from './ChangeNOWExchange.js';
import ChangellyExchange from './ChangellyExchange.js';
import DirectExchange from './DirectExchange.js';
import ExchangeStorage from '../storage/ExchangeStorage.js';
import LetsExchange from './LetsExchange.js';
import WhyNot from './WhyNot.js';

import {
  Amount,
  errors,
} from '@coinspace/cs-common';

import {
  ExchangeAmountError,
  ExchangeBigAmountError,
  ExchangeDisabledError,
  ExchangeSmallAmountError,
  InternalExchangeError,
} from './BaseExchange.js';

const DEX_PLATFORMS = new Set([
  'binance-smart-chain',
  'ethereum',
  'polygon',
  'arbitrum',
  'optimism',
  'base',
  'avalanche-c-chain',
]);

function clampDecimals(valStr, decimals) {
  const s = String(valStr ?? '0');
  const dot = s.indexOf('.');
  if (dot === -1) return s;
  const dec = Number(decimals) || 0;
  if (dec <= 0) return s.slice(0, dot);
  return s.slice(0, dot + 1 + dec);
}

export default class Exchanges {
  #account;
  #exchanges = [];
  #request;

  constructor({ request, account }) {
    this.#account = account;
    this.#request = (config) => request({
      ...config,
      baseURL: this.#account.getBaseURL('swap'),
    });
    for (const Exchange of [
      DirectExchange,
      ChangellyExchange,
      ChangeNOWExchange,
      ChangeHeroExchange,
      LetsExchange,
      WhyNot,
    ]) {
      this.#exchanges.push(new Exchange({ request: this.#request, account }));
    }
  }

  isSupported(from, to) {
    if (!from || !to || from._id === to._id) return false;
    if (DEX_PLATFORMS.has(from.platform) && DEX_PLATFORMS.has(to.platform)) {
      if (from.type === 'token' && !from.address) return false;
      if (to.type === 'token' && !to.address) return false;
      return true;
    }
    return !from.custom && !to.custom;
  }

  async init() {
    const exchangeStorages = await ExchangeStorage.initMany(this.#account, this.#exchanges);
    const infos = await this.#request({
      url: 'api/v1/providers',
      method: 'get',
      seed: 'device',
    });
    for (const exchange of this.#exchanges) {
      const storage = exchangeStorages[exchange.id];
      const info = infos.find((info) => info.id === exchange.id);
      exchange.init({ storage, info });
    }
  }

  #getExchange(provider) {
    return this.#exchanges.find((item) => item.id === provider) || this.#exchanges[0];
  }

  getProviderInfo(id) {
    return this.#getExchange(id)?.info;
  }

  async loadExchanges() {
    for (const exchange of this.#exchanges) {
      await exchange.loadExchanges();
    }
  }

  async estimateExchange({ from, to, amount, fromCrypto, toCrypto, fromAddress }) {
    if (amount.value <= 0n) {
      throw new ExchangeAmountError('Invalid amount');
    }
    const resolvedFrom = fromCrypto || this.#account.cryptoDB.get(from);
    const resolvedTo = toCrypto || this.#account.cryptoDB.get(to);
    let estimations;
    try {
      estimations = (await this.#request({
        url: 'api/v1/estimate',
        method: 'get',
        params: {
          from,
          to,
          amount: amount.toString(),
          fromAddress,
          fromPlatform: resolvedFrom?.platform,
          fromAddressToken: resolvedFrom?.address,
          fromDecimals: resolvedFrom?.decimals,
          toPlatform: resolvedTo?.platform,
          toAddressToken: resolvedTo?.address,
          toDecimals: resolvedTo?.decimals,
        },
        seed: 'device',
      }));
      if (Array.isArray(estimations)) {
        estimations = estimations.filter(({ provider }) => this.#exchanges.find((item) => item.id === provider));
      }
    } catch (err) {
      if (err instanceof errors.NodeError) {
        throw new InternalExchangeError('Unable to estimate', { cause: err });
      }
      throw err;
    }
    if (estimations?.error) {
      if (estimations.error === 'AmountError') {
        throw new ExchangeAmountError('Invalid amount');
      }
      if (estimations.error === 'SmallAmountError') {
        throw new ExchangeSmallAmountError(
          Amount.fromString(clampDecimals(estimations.amount || '0', resolvedFrom.decimals), resolvedFrom.decimals));
      }
      if (estimations.error === 'BigAmountError') {
        throw new ExchangeBigAmountError(
          Amount.fromString(clampDecimals(estimations.amount || '0', resolvedFrom.decimals), resolvedFrom.decimals));
      }
      throw new InternalExchangeError(estimations.error);
    }
    if (!Array.isArray(estimations) || !estimations.length) {
      throw new ExchangeDisabledError('Exchange disabled');
    }
    return estimations.map((estimate) => {
      estimate.result = Amount.fromString(
        clampDecimals(estimate.result, resolvedTo.decimals),
        resolvedTo.decimals
      );
      return estimate;
    });
  }

  createExchange({ provider, ...opts }) {
    return this.#getExchange(provider).createExchange(opts);
  }

  saveExchange({ provider, ...opts }) {
    return this.#getExchange(provider).saveExchange(opts);
  }

  validateAddress({ provider, ...opts }) {
    return this.#getExchange(provider).validateAddress(opts);
  }

  exchangifyTransactions(transactions, crypto) {
    for (const exchange of this.#exchanges) {
      exchange.exchangifyTransactions(transactions, crypto);
    }
    return transactions;
  }

  async reexchangifyTransaction(transaction) {
    return this.#getExchange(transaction.exchange.providerInfo.id).reexchangifyTransaction(transaction);
  }

  getAllExchanges() {
    return this.#exchanges.flatMap((exchange) => exchange.getExchanges());
  }
}
