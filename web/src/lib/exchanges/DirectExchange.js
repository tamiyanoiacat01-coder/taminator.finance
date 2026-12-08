import BaseExchange from './BaseExchange.js';

export default class DirectExchange extends BaseExchange {
  constructor({ request, account }) {
    super({ request, account, id: 'direct' });
  }
}
