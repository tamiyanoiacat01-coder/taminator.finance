import i18n from '../i18n/i18n.js';
import os from '../detectOs.js';
import {
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';

export const TYPES = {
  BIOMETRICS: Symbol('BIOMETRICS'),
  FINGERPRINT: Symbol('FINGERPRINT'),
  TOUCH_ID: Symbol('TOUCH_ID'),
  FACE_ID: Symbol('FACE_ID'),
};

const PREFETCH_TTL_MS = 2 * 60 * 1000;
const INSTANT_REJECT_MS = 250;

export default class Biometry {
  #request;
  #clientStorage;
  #isAvailable;
  #type;
  #pendingRegistration = null;
  #pendingRegistrationPromise = null;
  #pendingAuth = null;

  get isAvailable() {
    return this.#isAvailable;
  }

  get isEnabled() {
    if (!this.#isAvailable) return false;
    return this.#clientStorage.isBiometryEnabled();
  }

  get type() {
    return this.#type;
  }

  constructor({ request, clientStorage }) {
    if (!request) {
      throw new TypeError('request is required');
    }
    if (!clientStorage) {
      throw new TypeError('clientStorage is required');
    }
    this.#clientStorage = clientStorage;
    this.#request = request;
  }

  #isFeatureBlocked(policy, feature) {
    if (typeof policy.features === 'function') {
      const supported = policy.features();
      if (Array.isArray(supported) && !supported.includes(feature)) {
        return false;
      }
      return policy.allowsFeature(feature) === false;
    }
    return false;
  }

  isPolicyBlocked() {
    if (import.meta.env.VITE_BUILD_TYPE === 'phonegap' || import.meta.env.VITE_BUILD_TYPE === 'electron') {
      return false;
    }
    const policy = typeof document !== 'undefined' && (document.permissionsPolicy || document.featurePolicy);
    if (!policy || typeof policy.allowsFeature !== 'function') {
      return false;
    }
    try {
      return (
        this.#isFeatureBlocked(policy, 'publickey-credentials-create')
        || this.#isFeatureBlocked(policy, 'publickey-credentials-get')
      );
    } catch {
      return false;
    }
  }

  isPolicyError(err) {
    if (this.isPolicyBlocked()) return true;
    const msg = String(err?.message || '');
    return /not enabled in this document|permissions policy|feature policy|ancestor/i.test(msg);
  }

  isUserCancelError(err, { elapsedMs } = {}) {
    if (!err) return false;
    if (this.isPolicyError(err)) return false;
    if (
      err?.name === 'NotSupportedError'
      || err?.name === 'SecurityError'
      || err?.name === 'ConstraintError'
      || err?.name === 'InvalidStateError'
    ) {
      return false;
    }
    if (err?.name === 'NotAllowedError') {
      if (typeof elapsedMs === 'number' && elapsedMs < INSTANT_REJECT_MS) {
        return false;
      }
      return true;
    }
    return Boolean(
      err?.name === 'AbortError'
      || err?.code === 'ERROR_CEREMONY_ABORTED'
      || err?.message === 'fingerprint_error'
    );
  }

  formatError(err) {
    if (this.isPolicyError(err)) {
      return i18n.global.t('Biometrics cannot be enabled inside an embedded window. Open the app in your browser and try again.');
    }
    if (
      err?.name === 'NotAllowedError'
      || err?.name === 'NotSupportedError'
      || err?.name === 'SecurityError'
      || err?.name === 'ConstraintError'
    ) {
      return i18n.global.t('Biometric authentication failed. Make sure your device has screen lock and biometrics enabled, then try again.');
    }
    return null;
  }

  #isNoAuthenticatorError(err) {
    if (err?.status !== 400) return false;
    const msg = String(err?.response?.data?.error || err?.message || '');
    return /no authenticator/i.test(msg);
  }

  async init() {
    let isAvailable = false;
    let type;

    try {
      if (import.meta.env.VITE_BUILD_TYPE === 'phonegap') {
        type = await new Promise((resolve) => {
          window.Fingerprint.isAvailable(
            (result) => resolve(result),
            () => resolve(false),
            { requireStrongBiometrics: true }
          );
        });
        isAvailable = !!type;
      } else if (import.meta.env.VITE_BUILD_TYPE === 'electron') {
        isAvailable = false;
      } else {
        isAvailable = await platformAuthenticatorIsAvailable();
      }
    } catch (err) {
      isAvailable = false;
    }

    if (isAvailable) {
      if (import.meta.env.VITE_BUILD_TYPE === 'phonegap') {
        if (type === 'face') {
          type = TYPES.FACE_ID;
        } else if (type === 'finger') {
          type = import.meta.env.VITE_PLATFORM === 'ios' ? TYPES.TOUCH_ID : TYPES.FINGERPRINT;
        } else if (type === 'biometric') {
          type = TYPES.BIOMETRICS;
        }
      } else {
        if (os === 'macos') {
          type = TYPES.TOUCH_ID;
        } else {
          type = TYPES.BIOMETRICS;
        }
      }
    }

    this.#isAvailable = isAvailable;
    this.#type = type;
  }

  async prefetchRegistrationOptions(seed, { force = false } = {}) {
    if (import.meta.env.VITE_BUILD_TYPE === 'phonegap') return null;
    if (!force) {
      if (this.#pendingRegistration && Date.now() - this.#pendingRegistration.fetchedAt <= PREFETCH_TTL_MS) {
        return this.#pendingRegistration.options;
      }
      if (this.#pendingRegistrationPromise) {
        return this.#pendingRegistrationPromise;
      }
    }
    const promise = this.#request({
      url: 'api/v4/platform/registration',
      method: 'get',
      seed,
    }).then((options) => {
      this.#pendingRegistration = {
        options,
        fetchedAt: Date.now(),
      };
      return options;
    }).finally(() => {
      if (this.#pendingRegistrationPromise === promise) {
        this.#pendingRegistrationPromise = null;
      }
    });
    this.#pendingRegistrationPromise = promise;
    return promise;
  }

  #consumePendingRegistration() {
    const pending = this.#pendingRegistration;
    this.#pendingRegistration = null;
    if (!pending || Date.now() - pending.fetchedAt > PREFETCH_TTL_MS) {
      return null;
    }
    return pending.options;
  }

  #consumePendingAuth(mode) {
    const pending = this.#pendingAuth;
    this.#pendingAuth = null;
    if (!pending || pending.mode !== mode || Date.now() - pending.fetchedAt > PREFETCH_TTL_MS) {
      return null;
    }
    return pending.options;
  }

  async enable(pin, seed, { throwOnError = false } = {}) {
    try {
      if (import.meta.env.VITE_BUILD_TYPE === 'phonegap') {
        await new Promise((resolve, reject) => {
          window.Fingerprint.registerBiometricSecret({
            description: import.meta.env.VITE_PLATFORM === 'ios' ? i18n.global.t('Scan your fingerprint please') : '',
            secret: pin,
            invalidateOnEnrollment: true,
            fallbackButtonTitle: i18n.global.t('Cancel'),
            disableBackup: true,
          }, resolve, () => reject(new Error('fingerprint_error')));
        });
      } else {
        let options = this.#consumePendingRegistration();
        if (!options && this.#pendingRegistrationPromise) {
          options = await this.#pendingRegistrationPromise;
          this.#pendingRegistration = null;
        }
        if (!options) {
          options = await this.#request({
            url: 'api/v4/platform/registration',
            method: 'get',
            seed,
          });
        }
        let registration;
        const startedAt = Date.now();
        try {
          registration = await startRegistration(options);
        } catch (err) {
          const elapsedMs = Date.now() - startedAt;
          if (err && typeof err === 'object') {
            err.webauthnElapsedMs = elapsedMs;
          }
          if (!this.isPolicyError(err) && (
            err?.name === 'NotAllowedError'
            || err?.name === 'AbortError'
            || err?.code === 'ERROR_CEREMONY_ABORTED'
          )) {
            this.#pendingRegistration = {
              options,
              fetchedAt: Date.now(),
            };
          }
          throw err;
        }
        await this.#request({
          url: 'api/v4/platform/registration',
          method: 'post',
          data: registration,
          seed,
        });
      }
      this.#pendingRegistration = null;
      this.#pendingAuth = null;
      this.#clientStorage.setBiometryEnabled(true);
      return true;
    } catch (err) {
      if (throwOnError) {
        throw err;
      }
      if (err?.message === 'fingerprint_error') return false;
      console.error(err);
      return false;
    }
  }

  async disable(seed) {
    try {
      this.#pendingRegistration = null;
      this.#pendingAuth = null;
      if (import.meta.env.VITE_BUILD_TYPE !== 'phonegap') {
        await this.#request({
          url: 'api/v4/platform',
          method: 'delete',
          seed,
        });
      }
      this.#clientStorage.setBiometryEnabled(false);
      return true;
    } catch (err) {
      console.error(err);
      return false;
    }
  }

  async phonegap() {
    try {
      const pin = await new Promise((resolve, reject) => {
        window.Fingerprint.loadBiometricSecret({
          description: import.meta.env.VITE_PLATFORM === 'ios' ? i18n.global.t('Scan your fingerprint please') : '',
          fallbackButtonTitle: i18n.global.t('Cancel'),
          disableBackup: true,
        }, (secret) => resolve(secret), () => reject());
      });
      return pin;
    } catch (err) { /* empty */ }
  }

  async deviceToken({ throwOnError = false } = {}) {
    let options = this.#consumePendingAuth('device');
    try {
      if (!options) {
        options = await this.#request({
          url: 'api/v4/token/device/platform',
          method: 'get',
          id: true,
        });
      }
      let authentication;
      const startedAt = Date.now();
      try {
        authentication = await startAuthentication(options);
      } catch (err) {
        const elapsedMs = Date.now() - startedAt;
        if (err && typeof err === 'object') {
          err.webauthnElapsedMs = elapsedMs;
        }
        if (!this.isPolicyError(err) && (
          err?.name === 'NotAllowedError'
          || err?.name === 'AbortError'
          || err?.code === 'ERROR_CEREMONY_ABORTED'
        )) {
          this.#pendingAuth = {
            mode: 'device',
            options,
            fetchedAt: Date.now(),
          };
        }
        if (this.isUserCancelError(err, { elapsedMs })) {
          return false;
        }
        throw err;
      }
      const res = await this.#request({
        url: 'api/v4/token/device/platform',
        method: 'post',
        data: authentication,
        id: true,
      });
      return res.deviceToken;
    } catch (err) {
      if (this.#isNoAuthenticatorError(err)) {
        this.#clientStorage.setBiometryEnabled(false);
        err.isNoAuthenticator = true;
        throw err;
      }
      if (err?.status === 404 || err?.status === 410) {
        throw err;
      }
      if (throwOnError && !this.isUserCancelError(err, { elapsedMs: err?.webauthnElapsedMs })) {
        throw err;
      }
      console.error(err);
      return false;
    }
  }

  async walletToken({ throwOnError = false } = {}) {
    let options = this.#consumePendingAuth('wallet');
    try {
      if (!options) {
        options = await this.#request({
          url: 'api/v4/token/wallet/platform',
          method: 'get',
          seed: 'device',
        });
      }
      let authentication;
      const startedAt = Date.now();
      try {
        authentication = await startAuthentication(options);
      } catch (err) {
        const elapsedMs = Date.now() - startedAt;
        if (err && typeof err === 'object') {
          err.webauthnElapsedMs = elapsedMs;
        }
        if (!this.isPolicyError(err) && (
          err?.name === 'NotAllowedError'
          || err?.name === 'AbortError'
          || err?.code === 'ERROR_CEREMONY_ABORTED'
        )) {
          this.#pendingAuth = {
            mode: 'wallet',
            options,
            fetchedAt: Date.now(),
          };
        }
        if (this.isUserCancelError(err, { elapsedMs })) {
          return false;
        }
        throw err;
      }
      const res = await this.#request({
        url: 'api/v4/token/wallet/platform',
        method: 'post',
        data: authentication,
        seed: 'device',
      });
      return res;
    } catch (err) {
      if (this.#isNoAuthenticatorError(err)) {
        this.#clientStorage.setBiometryEnabled(false);
        err.isNoAuthenticator = true;
        throw err;
      }
      if (err?.status === 404 || err?.status === 410) {
        throw err;
      }
      if (throwOnError && !this.isUserCancelError(err, { elapsedMs: err?.webauthnElapsedMs })) {
        throw err;
      }
      console.error(err);
      return false;
    }
  }
}
