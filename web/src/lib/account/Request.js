import Axios from 'axios';
import axiosRetry from 'axios-retry';
import buildURL from 'axios/unsafe/helpers/buildURL.js';
import combineURLs from 'axios/unsafe/helpers/combineURLs.js';
import { errors } from '@coinspace/cs-common';

import { ed25519 } from './ed25519.js';
import { hex } from '@scure/base';
import { sha256 } from '@noble/hashes/sha256';

export default class Request {
  #clientStorage;
  #release;
  #axios;

  constructor({ clientStorage, release }) {
    if (!clientStorage) {
      throw new TypeError('clientStorage is required');
    }
    this.#clientStorage = clientStorage;
    this.#release = release;

    const axios = Axios.create({ timeout: 30000 });
    axios.interceptors.response.use((response) => {
      const url = response.config?.url || '';
      const contentType = String(response.headers?.['content-type'] || '');
      if (url.includes('/api/') && (
        contentType.includes('text/html')
        || (typeof response.data === 'string' && response.data.trimStart().startsWith('<'))
      )) {
        const err = new Error('Temporary HTML response from API');
        err.config = response.config;
        err.request = response.request;
        err.isWarmupHtml = true;
        return Promise.reject(err);
      }
      return response;
    });
    axiosRetry(axios, {
      retries: 3,
      retryDelay: (retryCount, error) => (error?.isWarmupHtml ? 1200 : axiosRetry.exponentialDelay(retryCount)),
      shouldResetTimeout: true,
      retryCondition: (error) => {
        if (error.isWarmupHtml) {
          return true;
        }
        if (axiosRetry.isNetworkOrIdempotentRequestError(error)) {
          return true;
        }
        const status = error.response?.status;
        if (status === 502 || status === 503 || status === 504) {
          return true;
        }
        const method = error.config?.method?.toLowerCase();
        const url = String(error.config?.url || '');
        const isSafeRetry = method === 'get'
          || method === 'head'
          || method === 'options'
          || method === 'put'
          || method === 'delete'
          || (method === 'post' && url.includes('/api/v4/token/'));
        return Boolean(isSafeRetry && (error.code === 'ECONNABORTED' || !error.response));
      },
    });
    this.#axios = axios;
  }

  async request(config = {}) {
    if (config.baseURL) {
      config.url = combineURLs(config.baseURL, config.url);
      delete config.baseURL;
    }
    if (!config.method) {
      config.method = 'get';
    } else {
      config.method = config.method.toLowerCase();
    }
    const id = this.#resolveId(config);
    if (id) config.params = { ...config.params, id };
    if (config.params) {
      config.url = buildURL(config.url, config.params);
      delete config.params;
    }

    const date = (new Date()).toUTCString();
    config.headers = config.headers || {};
    config.headers['X-Release'] = this.#release;
    config.headers['X-Date'] = date;

    if (config.seed) {
      if (!(config.seed instanceof Uint8Array)) {
        throw new TypeError('seed must be Uint8Array');
      }

      const body = config.data && JSON.stringify(config.data);
      const base = [
        config.method,
        config.url,
        date,
        this.#release,
      ];
      if (config.method !== 'get' && body) {
        base.push(hex.encode(sha256(body)));
      }

      const signature = await ed25519.sign(new TextEncoder().encode(base.join(' ')), config.seed, {
        privLengthCheck: false,
      });
      config.headers['Signature'] = hex.encode(signature);
    }

    try {
      const { data } = await this.#axios.request(config);
      return data;
    } catch (err) {
      if (err.response?.status === 500) {
        throw new errors.NodeError(err);
      } else if (err.response?.data) {
        throw new errors.RequestError(err);
      } else if (err.request) {
        throw new errors.NetworkError(err);
      }
      throw err;
    }
  }

  #resolveId(config) {
    if (config.id === false) return;
    if (config.id === true) return this.#clientStorage.getId();
    if (config.id !== undefined) return config.id;
    if (config.seed) return this.#clientStorage.getId();
  }
}
