import { EventEmitter } from 'events';
import { ed25519 } from './ed25519.js';
import { hex } from '@scure/base';
import { hmac } from '@noble/hashes/hmac';
import { randomBytes } from '@noble/hashes/utils';
import { sha256 } from '@noble/hashes/sha256';
import { CsWallet, errors } from '@coinspace/cs-common';

import Biometry from './Biometry.js';
import Cache from './Cache.js';
import Cards from './Cards.js';
import ClientStorage from '../storage/ClientStorage.js';
import CryptoDB from './CryptoDB.js';
import Details from '../storage/Details.js';
import Exchanges from '../exchanges/Exchanges.js';
import Hardware from './Hardware.js';
import Market from './Market.js';
import Mecto from './Mecto.js';
import Ramps from './Ramps.js';
import Request from './Request.js';
import Seeds from './Seeds.js';
import Settings from './Settings.js';
import WalletStorage from '../storage/WalletStorage.js';
import i18n from '../i18n/i18n.js';
import {
  EVM_FAMILY,
  getApiNode,
  getBaseURL,
  loadWalletModule,
} from '../constants.js';

export class CryptoAlreadyAddedError extends TypeError {
  name = 'CryptoAlreadyAddedError';
  constructor(id, options) {
    super(`Crypto '${id}' already added'`, options);
  }
}

export class SeedRequiredError extends Error {
  name = 'SeedRequiredError';
}

class WalletManager {
  #wallets;
  constructor() {
    this.#wallets = new Map();
  }

  set(wallet) {
    this.#wallets.set(wallet.crypto._id, wallet);
  }

  setMany(wallets = []) {
    wallets.forEach((wallet) => this.set(wallet));
  }

  get(id) {
    return this.#wallets.get(id);
  }

  has(id) {
    return this.#wallets.has(id);
  }

  delete(id) {
    this.#wallets.delete(id);
  }

  filterByPlatform(platform) {
    return [...this.#wallets.values()].filter((wallet) => {
      return wallet.crypto.platform === platform;
    });
  }

  filterByType(type) {
    return [...this.#wallets.values()].filter((wallet) => {
      return wallet.crypto.type === type;
    });
  }

  tokensByPlatform(platform) {
    return [...this.#wallets.values()].filter((wallet) => {
      return wallet.crypto.platform === platform && wallet.crypto.type === 'token';
    });
  }

  list() {
    return [...this.#wallets.values()];
  }
}

export default class Account extends EventEmitter {
  #clientStorage;
  #seeds;
  #request;
  #settings;
  #details;
  #market;
  #mecto;
  #cryptoDB;
  #wallets = new WalletManager();
  #loadingWallets = new Map();
  #syncedWallets = new WeakSet();
  #attemptedSync = new WeakSet();
  #deviceSeed;
  #biometry;
  #hardware;
  #ramps;
  #cards;
  #exchanges;
  #needToMigrateV5Balance = false;
  #dummy = false;
  #cryptosToSelect = undefined;
  #systemThemeMediaQuery;
  #handleSystemThemeChange = () => {
    if (this.theme === 'system') {
      this.emit('update', 'theme');
    }
  };

  get siteUrl() {
    const configured = this.isOnion ? import.meta.env.VITE_SITE_URL_TOR : import.meta.env.VITE_SITE_URL;
    return configured || `${window.location.origin}/`;
  }

  get clientStorage() {
    return this.#clientStorage;
  }

  get settings() {
    return this.#settings;
  }

  get details() {
    return this.#details;
  }

  get market() {
    return this.#market;
  }

  get mecto() {
    return this.#mecto;
  }

  get cryptoDB() {
    return this.#cryptoDB;
  }

  get biometry() {
    return this.#biometry;
  }

  get hardware() {
    return this.#hardware;
  }

  get ramps() {
    return this.#ramps;
  }

  get cards() {
    return this.#cards;
  }

  get exchanges() {
    return this.#exchanges;
  }

  get isCreated() {
    return this.#clientStorage.hasId()
      && this.#clientStorage.hasSeed('device')
      && this.#clientStorage.hasSeed('wallet')
      && this.#clientStorage.hasPinKey()
      && this.#clientStorage.hasDetailsKey();
  }

  get isLocked() {
    return !this.#deviceSeed;
  }

  get isOnion() {
    return this.#clientStorage.isOnion();
  }

  get user() {
    if (this.#details) {
      const user = this.#details.get('userInfo') || { username: '', email: '' };
      let avatar;
      if (user.email) {
        const hash = hex.encode(sha256(user.email.trim().toLowerCase()));
        avatar = `gravatar:${hash}`;
      } else {
        const hash = hex.encode(hmac(sha256, 'Coin Wallet', hex.encode(this.#clientStorage.getDetailsKey())));
        avatar = `identicon:${hash}`;
      }
      return {
        ...user,
        avatar,
      };
    }
    return {};
  }

  get theme() {
    const theme = this.details?.get('systemInfo').theme || this.#clientStorage.getTheme();
    return ['system', 'light', 'dark'].includes(theme) ? theme : 'system';
  }

  get isHiddenBalance() {
    return this.#clientStorage.isHiddenBalance();
  }

  get isDummy() {
    return this.#dummy;
  }

  get cryptosToSelect() {
    return this.#cryptosToSelect;
  }

  get walletsNeedSynchronization() {
    return this.wallets('coin').filter((wallet) => {
      return wallet.state === CsWallet.STATE_NEED_INITIALIZATION;
    });
  }

  constructor({ localStorage, release }) {
    super();
    if (!localStorage) {
      throw new TypeError('localStorage is required');
    }

    this.#clientStorage = new ClientStorage({ localStorage });
    this.#seeds = new Seeds({
      clientStorage: this.#clientStorage,
    });
    this.#request = new Request({
      clientStorage: this.#clientStorage,
      release,
    });
    this.#settings = new Settings({
      request: this.request,
    });
    this.#cryptoDB = new CryptoDB({
      request: this.request,
      account: this,
    });
    this.#market = new Market({
      cryptoDB: this.#cryptoDB,
      request: this.request,
      account: this,
    });
    this.#mecto = new Mecto({
      request: this.request,
      account: this,
    });
    this.#biometry = new Biometry({
      request: this.request,
      clientStorage: this.#clientStorage,
    });
    this.#hardware = new Hardware({
      request: this.request,
      account: this,
    });
    this.#ramps = new Ramps({
      request: this.request,
      account: this,
    });
    this.#cards = new Cards({
      cryptoDB: this.#cryptoDB,
      request: this.request,
      account: this,
    });

    this.#systemThemeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    this.#systemThemeMediaQuery.addEventListener('change', this.#handleSystemThemeChange);
  }

  async create(walletSeed, pin) {
    if (!(walletSeed instanceof Uint8Array)) {
      throw new TypeError('walletSeed must be Uint8Array or Buffer');
    }
    if (walletSeed.length !== 64) {
      throw new TypeError('walletSeed must be 64 bytes');
    }
    this.#clientStorage.clear();

    const walletId = hex.encode(await ed25519.getPublicKey(walletSeed, false));
    const deviceSeed = randomBytes(32);
    const deviceId = hex.encode(await ed25519.getPublicKey(deviceSeed));
    const detailsKey = hmac(sha256, 'Coin Wallet', hex.encode(walletSeed));
    const pinKey = randomBytes(32);
    const pinHash = this.pinHash(pin, pinKey);
    this.#deviceSeed = deviceSeed;
    await this.setCardsSeed(walletSeed);

    const { deviceToken, walletToken } = await this.request({
      url: '/api/v4/register',
      method: 'post',
      data: {
        walletId,
        deviceId,
        pinHash,
      },
      seed: walletSeed,
      id: false,
    });
    this.#seeds.set('device', deviceSeed, hex.decode(deviceToken));
    this.#seeds.set('wallet', walletSeed, hex.decode(walletToken));
    this.#clientStorage.setPinKey(pinKey);
    this.#clientStorage.setId(deviceId);
    this.#clientStorage.setDetailsKey(detailsKey);

    await this.#init();
    await this.#initWalletsFromDetails(walletSeed, { emitUpdate: false });
    await this.#refreshInitializedWallets();
  }

  async open(deviceSeed) {
    this.#deviceSeed = deviceSeed;
    if (this.#clientStorage.hasSeed('cardholder')) {
      this.#cards.seed = this.getSeed('cardholder', deviceSeed);
    }
    await this.#init();
    await this.#initWalletsFromDetails(undefined, { emitUpdate: false });
    await this.#refreshInitializedWallets();
  }

  isWalletSyncing(wallet) {
    if (!wallet || wallet.state === CsWallet.STATE_NEED_INITIALIZATION) return false;
    if (wallet.state === CsWallet.STATE_LOADED || this.#syncedWallets.has(wallet)) return false;
    if (this.#loadingWallets.has(wallet) || !this.#attemptedSync.has(wallet)) return true;
    return false;
  }

  async loadWallet(wallet, { cleanup = false, silent = false, emitUpdate = true } = {}) {
    if (!wallet) return;
    if (this.#loadingWallets.has(wallet)) {
      return this.#loadingWallets.get(wallet);
    }
    const task = (async () => {
      try {
        if (cleanup) {
          await wallet.cleanup();
        }
        await wallet.load();
        this.#syncedWallets.add(wallet);
        if (emitUpdate) {
          this.emit('update');
        }
      } catch (err) {
        console.error(err);
        if (silent && wallet.state === CsWallet.STATE_ERROR) {
          wallet.state = CsWallet.STATE_INITIALIZED;
        }
      } finally {
        this.#attemptedSync.add(wallet);
        this.#loadingWallets.delete(wallet);
      }
    })();
    this.#loadingWallets.set(wallet, task);
    return task;
  }

  async #refreshInitializedWallets({ timeoutMs = 8000 } = {}) {
    const wallets = this.#wallets.list().filter((wallet) => wallet.state === CsWallet.STATE_INITIALIZED);
    if (!wallets.length) {
      this.emit('update');
      return;
    }
    let timedOut = false;
    const all = Promise.allSettled(
      wallets.map(async (wallet) => {
        await this.loadWallet(wallet, { silent: true, emitUpdate: false });
        if (timedOut) {
          this.emit('update');
        }
      })
    );
    let timer;
    await Promise.race([
      all,
      new Promise((resolve) => {
        timer = setTimeout(() => {
          timedOut = true;
          resolve();
        }, timeoutMs);
      }),
    ]);
    clearTimeout(timer);
    this.emit('update');
  }

  async #init() {
    await this.#settings.init();
    await this.#cryptoDB.init();
    this.#details = new Details({
      request: this.request,
      key: this.#clientStorage.getDetailsKey(),
      cryptoDB: this.#cryptoDB,
    });
    await this.#details.init();
    for (const crypto of this.#details.getSupportedCryptos()) {
      if (crypto.custom) {
        this.#cryptoDB.upsert(crypto);
      }
    }
    const detailsKey = this.#clientStorage.getDetailsKey();
    const serverUserInfo = this.#details.get('userInfo') || { username: '', email: '' };
    const localUserInfo = this.#clientStorage.getUserInfo(detailsKey);
    if ((!serverUserInfo.username && localUserInfo?.username) || (!serverUserInfo.email && localUserInfo?.email)) {
      const mergedUserInfo = {
        username: serverUserInfo.username || localUserInfo.username || '',
        email: serverUserInfo.email || localUserInfo.email || '',
      };
      this.#details.set('userInfo', mergedUserInfo);
      this.#details.save().catch(() => {});
      if (mergedUserInfo.username) {
        this.request({
          url: '/api/v4/username',
          method: 'put',
          data: { username: mergedUserInfo.username },
          seed: 'device',
        }).catch(() => {});
      }
    } else if (serverUserInfo.username || serverUserInfo.email) {
      this.#clientStorage.setUserInfo(serverUserInfo, detailsKey);
    }
    this.emit('update', 'user');
    this.emit('update', 'language');
    this.emit('update', 'currency');
    this.emit('update', 'theme');
    this.emit('update', 'isHiddenBalance');

    try {
      await this.#initMarket();
    } catch (err) {
      console.error(err);
    }
    this.#exchanges = new Exchanges({
      request: this.request,
      account: this,
    });
    try {
      await this.#exchanges.init();
    } catch (err) {
      console.error(err);
    }
    try {
      await this.#cards.init();
    } catch (err) {
      console.error(err);
    }
    this.#dummy = hex.encode(this.#clientStorage.getDetailsKey())
      === import.meta.env.VITE_DUMMY_ACCOUNT;

    this.#initCryptosToSelect();
  }

  #initCryptosToSelect() {
    let cryptos = [];
    let type;
    if (this.#details.get('cryptos') === undefined) {
      type = 'popular';
      cryptos = this.#cryptoDB.popular.filter((item) => item.supported && !item.deprecated);
    } else {
      type = 'new';
      cryptos = this.#details.getNewCryptos();
    }
    if (cryptos.length) {
      this.#cryptosToSelect = { type, cryptos };
    }
  }

  async #initWalletsFromDetails(walletSeed = undefined, { emitUpdate = true } = {}) {
    const cryptos = this.#details.getSupportedCryptos();
    const walletStorages = await WalletStorage.initMany(this, cryptos);
    let recoverySeedPromise;
    const getRecoveryWalletSeed = () => {
      if (this.settings.get('1faWallet') || this.settings.get('hasAuthenticators')) {
        return Promise.resolve(undefined);
      }
      if (!recoverySeedPromise) {
        recoverySeedPromise = this.getNormalSecurityWalletSeed().catch(() => undefined);
      }
      return recoverySeedPromise;
    };
    const wallets = await Promise.all(cryptos.map(async (crypto) => {
      const wallet = await this.#createWallet({
        crypto,
        walletStorage: walletStorages[crypto._id],
      }, walletSeed, { getRecoveryWalletSeed });
      // save public key only for coins
      if (crypto.type === 'coin') {
        if (wallet.state === CsWallet.STATE_INITIALIZED) {
          this.#clientStorage.setPublicKey(crypto.platform, wallet.getPublicKey(), this.#deviceSeed);
        }
        this.#details.setPlatformSettings(crypto.platform, wallet.settings);
      }
      if (this.#details.needToMigrateV5Balance) {
        await this.#migrateV5Balance(wallet);
      }
      return wallet;
    }));
    this.#wallets.setMany(wallets);

    try {
      await this.#details.save();
    } catch (err) {
      console.error(err);
    }
    if (emitUpdate) {
      this.emit('update');
    }
  }

  async #createWallet({ crypto, walletStorage, settings }, walletSeed, { getRecoveryWalletSeed } = {}) {
    const Wallet = await loadWalletModule(crypto.platform);
    const platform = this.#cryptoDB.platform(crypto.platform);
    const options = this.#getWalletOptions(crypto, platform, walletStorage, settings);
    const wallet = new Wallet(options);
    if (walletSeed) {
      await wallet.create(walletSeed);
    } else if (this.#clientStorage.hasPublicKey(crypto.platform)) {
      try {
        await wallet.open(this.#clientStorage.getPublicKey(crypto.platform, this.#deviceSeed));
      } catch (err) {
        console.warn('Resetting incompatible wallet public key:', crypto.platform, err?.message || err);
        this.#clientStorage.unsetPublicKey(crypto.platform);
        wallet.settings = { ...wallet.defaultSettings };
        const recoveredSeed = getRecoveryWalletSeed ? await getRecoveryWalletSeed() : undefined;
        if (recoveredSeed) {
          try {
            await wallet.create(recoveredSeed);
          } catch {
            wallet.state = CsWallet.STATE_NEED_INITIALIZATION;
          }
        } else {
          wallet.state = CsWallet.STATE_NEED_INITIALIZATION;
        }
      }
    } else {
      wallet.state = CsWallet.STATE_NEED_INITIALIZATION;
    }
    return wallet;
  }

  #getApiNode(platform) {
    return getApiNode(platform, this.isOnion);
  }

  getBaseURL(service) {
    return getBaseURL(service, this.isOnion);
  }

  #getWalletOptions(crypto, platform, storage, settings) {
    const cache = new Cache({
      crypto,
      clientStorage: this.#clientStorage,
      deviceSeed: this.#deviceSeed,
    });
    const options = {
      crypto,
      platform,
      request: this.request,
      apiNode: this.#getApiNode(crypto.platform),
      cache,
      storage,
      settings: settings || this.#details.getPlatformSettings(crypto.platform),
      development: import.meta.env.DEV,
    };
    if (crypto._id === 'monero@monero') {
      options.wasm = (new URL('@coinspace/monero-core-js/build/MoneroCoreJS.wasm', import.meta.url)).href;
    }
    return options;
  }

  async getCustomTokenInfo(platform, address = '') {
    address = String(address || '').trim();
    if (EVM_FAMILY.includes(platform)) {
      address = address.toLowerCase();
    }
    const token = this.#cryptoDB.getTokenByAddress(platform, address);
    if (token && token.decimals !== undefined) return token;
    const Wallet = await loadWalletModule(platform);
    const info = await this.request({
      baseURL: this.#getApiNode(platform),
      url: Wallet.tokenApiUrl(encodeURIComponent(address)),
    });
    if (info?.name && info?.symbol && info?.decimals !== undefined) {
      return this.#cryptoDB.upsert({
        _id: `${address}@${platform}`,
        platform,
        type: 'token',
        name: info.name,
        symbol: info.symbol,
        address,
        decimals: parseInt(info.decimals, 10),
        ...(info.logo ? { logo: info.logo } : {}),
        custom: true,
      });
    } else {
      throw new errors.AddressError(`Invalid contract address ${address}`);
    }
  }

  async getTokenUrl(platform, address) {
    try {
      const Wallet = await loadWalletModule(platform);
      return Wallet.tokenUrl(platform, address, import.meta.env.DEV);
    } catch {
      return undefined;
    }
  }

  wallet(id) {
    return this.#wallets.get(id);
  }

  wallets(type = '') {
    if (type) return this.#wallets.filterByType(type);
    return this.#wallets.list();
  }

  tokensByPlatform(platform) {
    return this.#wallets.tokensByPlatform(platform);
  }

  hasWallet(id) {
    return this.#wallets.has(id);
  }

  toggleOnion() {
    this.#clientStorage.toggleOnion();
    for (const wallet of this.#wallets.list()) {
      wallet.apiNode = this.#getApiNode(wallet.crypto.platform);
    }
    this.emit('update', 'isOnion');
  }

  applyTheme() {
    this.#clientStorage.setTheme(this.theme);
    window.cordova?.plugins?.Theme?.setStyle(this.theme);
    window.electron?.setTheme(this.theme);
    const resolvedTheme = this.theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : this.theme;
    document.documentElement.dataset.theme = resolvedTheme;
    if (document.documentElement.dataset.statusbarStyle !== 'locked') {
      window.systemBars?.setStyle(resolvedTheme);
    }
    return resolvedTheme;
  }

  logout() {
    this.#clientStorage.clear();
    this.#systemThemeMediaQuery.removeEventListener('change', this.#handleSystemThemeChange);
    this.emit('logout');
  }

  async remove(walletSeed) {
    await this.request({
      url: '/api/v4/wallet',
      method: 'delete',
      seed: walletSeed,
    });
    this.logout();
  }

  async addWallet(crypto, walletSeed) {
    if (crypto?.custom) {
      crypto = this.#cryptoDB.upsert(crypto);
    }
    if (this.#details.hasCrypto(crypto)) {
      throw new CryptoAlreadyAddedError(crypto._id);
    }
    await this.#addWallet(crypto, walletSeed);
    await this.#initMarket();
    await this.#details.save();
    const addedWallet = this.wallet(crypto._id);
    if (addedWallet && addedWallet.state === CsWallet.STATE_INITIALIZED) {
      await this.loadWallet(addedWallet, { silent: true, emitUpdate: false });
    }
    this.emit('update');
  }

  async addWallets(cryptos, walletSeed) {
    for (const crypto of cryptos) {
      if (this.#details.hasCrypto(crypto)) continue;
      await this.#addWallet(crypto, walletSeed);
    }
    await this.#initMarket();
    await this.#details.save();
    await this.#refreshInitializedWallets();
  }

  /**
   * Adding a new wallet to the account.
   * If there is a public key, then unlocking the private seed is not requested.
   */
  async #addWallet(crypto, walletSeed) {
    if (this.#clientStorage.hasPublicKey(crypto.platform)) {
      const walletStorage = await WalletStorage.initOne(this, crypto);
      this.#wallets.set(await this.#createWallet({ crypto, walletStorage }));
      this.#details.addCrypto(crypto);
    } else if (walletSeed) {
      if (crypto.type === 'coin') {
        const walletStorage = await WalletStorage.initOne(this, crypto);
        const wallet = await this.#createWallet({
          crypto,
          walletStorage,
        }, walletSeed);
        this.#wallets.set(wallet);
        this.#details.setPlatformSettings(crypto.platform, wallet.settings);
        this.#clientStorage.setPublicKey(wallet.crypto.platform, wallet.getPublicKey(), this.#deviceSeed);
        this.#details.addCrypto(crypto);
      }
      if (crypto.type === 'token') {
        const platform = this.#cryptoDB.platform(crypto.platform);
        const walletStorages = await WalletStorage.initMany(this, [crypto, platform]);
        const wallet = await this.#createWallet({
          crypto: platform,
          walletStorage: walletStorages[platform._id],
        }, walletSeed);
        this.#wallets.set(wallet);
        this.#details.setPlatformSettings(crypto.platform, wallet.settings);
        this.#clientStorage.setPublicKey(wallet.crypto.platform, wallet.getPublicKey(), this.#deviceSeed);
        this.#wallets.set(await this.#createWallet({
          crypto,
          walletStorage: walletStorages[crypto._id],
        }));
        this.#details.addCrypto(platform);
        this.#details.addCrypto(crypto);
      }
    } else {
      throw new SeedRequiredError();
    }
  }

  async #initMarket() {
    await this.#market.init({
      cryptos: this.#details.getSupportedCryptos(),
      currency: this.#details.get('systemInfo').preferredCurrency,
    });
  }

  async removeWallet(crypto) {
    if (crypto.type === 'coin') {
      const wallets = this.#wallets.filterByPlatform(crypto.platform);
      for (const wallet of wallets) {
        this.#wallets.delete(wallet.crypto._id);
        this.#details.removeCrypto(wallet.crypto);
      }
      this.#clientStorage.unsetPublicKey(crypto.platform);
    } else if (crypto.type === 'token') {
      this.#wallets.delete(crypto._id);
      this.#details.removeCrypto(crypto);
    }

    await this.#details.save();
    this.emit('update');
  }

  /**
   * Initialize wallet in NEED_INITIALIZATION state
   * 1. The wallet was added from another device
   * 2. Settings have been changed on another device
   */
  async initWallet(wallet, walletSeed) {
    await wallet.create(walletSeed);
    const publicKey = wallet.getPublicKey();
    const wallets = this.#wallets.filterByPlatform(wallet.crypto.platform);
    for (const item of wallets) {
      // wallet already initialized
      if (item !== wallet) {
        await item.open(publicKey);
      }
    }
    this.#clientStorage.setPublicKey(wallet.crypto.platform, publicKey, this.#deviceSeed);
  }

  async initWallets(wallets, walletSeed) {
    for (const wallet of wallets) {
      await this.initWallet(wallet, walletSeed);
    }
    await this.#refreshInitializedWallets();
  }

  async updatePlatformSettings(wallet, settings, walletSeed) {
    const { platform } = wallet.crypto;
    const platformWallets = this.#wallets.filterByPlatform(platform);
    platformWallets.forEach((item) => item.cleanup());
    wallet.settings = settings;
    await wallet.create(walletSeed);
    const publicKey = wallet.getPublicKey();
    this.#clientStorage.setPublicKey(platform, publicKey, this.#deviceSeed);
    for (const platformWallet of platformWallets) {
      if (wallet !== platformWallet) {
        platformWallet.settings = settings;
        await platformWallet.open(publicKey);
      }
    }
    this.#details.setPlatformSettings(platform, settings);
    await this.#details.save();
  }

  async updateUsername(username) {
    if (this.user.username === username) return username;
    const data = await this.request({
      url: '/api/v4/username',
      method: 'put',
      data: {
        username,
      },
      seed: 'device',
    });
    return data.username;
  }

  async updateUserInfo({ username, email = '' }) {
    const cleanUsername = String(username || '').trim().replace(/\s+/g, ' ').slice(0, 63);
    let savedUsername = cleanUsername;
    try {
      savedUsername = await this.updateUsername(cleanUsername);
    } catch (err) {
      const msg = String(err?.response?.data?.error || err?.message || '');
      if (err?.status === 400 && /taken/i.test(msg)) {
        throw err;
      }
      // Fall back to saving profile name inside encrypted Details + ClientStorage
      // if the stateless backend instance lacks an older session record.
    }
    const userInfo = {
      username: savedUsername,
      email,
    };
    this.#details.set('userInfo', userInfo);
    this.#clientStorage.setUserInfo(userInfo, this.#clientStorage.getDetailsKey());
    this.emit('update', 'user');
    await this.#details.save().catch((err) => {
      console.error('details save error:', err);
    });
    return userInfo;
  }

  // binded to this
  getSeed = (type, token) => {
    return this.#seeds.get(type, token);
  };

  // binded to this
  request = (config) => {
    if (config?.seed === 'device') {
      config.seed = this.#deviceSeed;
    }
    if (config?.seed === 'cardholder') {
      config.seed = this.#cards.seed;
      config.id = this.#clientStorage.getCardholderId();
    }
    return this.#request.request({
      baseURL: this.siteUrl,
      ...config,
    });
  };

  pinHash(pin, pinKey) {
    if (typeof pin !== 'string') {
      throw new TypeError('pin must be string');
    }
    pinKey = pinKey || this.#clientStorage.getPinKey();
    return hex.encode(hmac(sha256, pinKey, pin));
  }

  async getNormalSecurityWalletSeed() {
    let walletToken;
    if (this.settings.get('hasAuthenticators')) {
      walletToken = await this.#hardware.walletToken();
      if (!walletToken) return;
    } else {
      ({ walletToken } = await this.request({
        url: '/api/v4/token/wallet',
        method: 'get',
        seed: 'device',
      }));
    }
    return this.getSeed('wallet', hex.decode(walletToken));
  }

  setPlatformWalletsStateInitialized(platform, excludeWallet) {
    const wallets = this.#wallets.filterByPlatform(platform);
    for (const wallet of wallets) {
      if (wallet.state === CsWallet.STATE_LOADED && wallet !== excludeWallet) {
        wallet.state = CsWallet.STATE_INITIALIZED;
      }
    }
  }

  async #migrateV5Balance(wallet) {
    if (!this.#needToMigrateV5Balance) return;
    try {
      await wallet.load();
    } catch (err) {
      console.error(err);
    }
  }

  toggleHiddenBalance() {
    this.#clientStorage.toggleHiddenBalance();
    this.emit('update', 'isHiddenBalance');
  }

  async getInvitationStatus() {
    return this.request({
      url: '/api/v4/invitation',
      method: 'get',
      seed: 'device',
    });
  }

  async sendInvitation(email) {
    return this.request({
      url: '/api/v4/invitation',
      method: 'post',
      seed: 'device',
      data: { email },
    });
  }

  async setCardsSeed(walletSeed) {
    const cardholderSeed = hmac(sha256, 'Cards', hex.encode(walletSeed));
    const cardholderId = hex.encode(await ed25519.getPublicKey(cardholderSeed));
    this.#cards.seed = cardholderSeed;
    this.#seeds.set('cardholder', cardholderSeed, this.#deviceSeed);
    this.#clientStorage.setCardholderId(cardholderId);
  }

  unknownError(error) {
    if (this.isOnion && navigator.onLine) return i18n.global.t('Error! Please ensure that your Tor VPN is active.');
    if (error instanceof errors.NetworkError) {
      return i18n.global.t('Error! Please check your internet connection and try again.');
    }
    return i18n.global.t('Error! Please try again later.');
  }
}
