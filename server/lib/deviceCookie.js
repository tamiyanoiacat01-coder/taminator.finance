import crypto from 'node:crypto';
import db from './db.js';

const COOKIE_NAME = 'cs_device_state';
const COLLECTION = 'wallets';

function getSecretKey() {
  const secret = process.env.SESSION_SECRET || process.env.USERNAME_SALT || 'coinspace-local-salt';
  return crypto.createHash('sha256').update(`device-cookie:${secret}`).digest();
}

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = val;
  }
  return result;
}

function encryptPayload(obj) {
  const key = getSecretKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(obj), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function decryptPayload(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 28) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getSecretKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8'));
  } catch {
    return null;
  }
}

function isHttpsRequest(req) {
  return Boolean(
    req.secure
    || req.headers['x-forwarded-proto'] === 'https'
    || process.env.VERCEL === '1'
  );
}

function appendSetCookie(res, cookieStr) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieStr);
    return;
  }
  const list = Array.isArray(existing) ? existing : [String(existing)];
  res.setHeader('Set-Cookie', [...list.filter((c) => !c.startsWith(`${COOKIE_NAME}=`)), cookieStr]);
}

function compactAuthenticator(auth) {
  if (!auth || !auth.credentialID || !auth.credentialPublicKey) return null;
  const compact = {
    id: auth.credentialID,
    pk: auth.credentialPublicKey,
    c: Number(auth.counter) || 0,
  };
  if (Array.isArray(auth.transports) && auth.transports.length > 0) {
    compact.t = auth.transports;
  }
  if (auth.rpID) {
    compact.rp = auth.rpID;
  }
  if (auth.date) {
    const ts = new Date(auth.date).getTime();
    if (Number.isFinite(ts)) compact.d = ts;
  }
  return compact;
}

function expandAuthenticator(compact) {
  if (!compact || !compact.id || !compact.pk) return null;
  const auth = {
    credentialID: compact.id,
    credentialPublicKey: compact.pk,
    counter: Number(compact.c) || 0,
    date: compact.d ? new Date(compact.d) : new Date(),
  };
  if (Array.isArray(compact.t) && compact.t.length > 0) {
    auth.transports = compact.t;
  }
  if (compact.rp) {
    auth.rpID = compact.rp;
  }
  return auth;
}

function compactChallenges(challenges) {
  if (!challenges || typeof challenges !== 'object') return undefined;
  const out = {};
  for (const [k, v] of Object.entries(challenges)) {
    if (typeof v === 'string' && v.length > 0) {
      out[k] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export async function hydrateDeviceFromCookie(req, expectedDeviceId) {
  if (!expectedDeviceId) return false;
  const cookies = parseCookies(req.headers?.cookie);
  const payload = decryptPayload(cookies[COOKIE_NAME]);
  if (!payload || payload.d !== expectedDeviceId || !payload.w || !payload.p || !payload.dt || !payload.wt) {
    return false;
  }

  const wallets = db.collection(COLLECTION);
  const existingWallet = await wallets.findOne({ _id: payload.w });
  const cookieRev = Number(payload.rev) || 0;
  const hydratedAuthenticator = expandAuthenticator(payload.auth);
  const hydratedAuthenticators = Array.isArray(payload.auths)
    ? payload.auths.map(expandAuthenticator).filter(Boolean)
    : undefined;
  const hydratedChallenges = payload.ch && typeof payload.ch === 'object' ? payload.ch : {};
  const hydratedFailedAttempts = payload.fa && typeof payload.fa === 'object' ? payload.fa : {};
  const hydratedSettings = payload.s && typeof payload.s === 'object' ? payload.s : { '1fa_wallet': true };

  const deviceRecord = {
    _id: payload.d,
    pin_hash: payload.p,
    authenticator: hydratedAuthenticator,
    device_token: payload.dt,
    wallet_token: payload.wt,
    failed_attempts: hydratedFailedAttempts,
    challenges: hydratedChallenges,
    _cookie_rev: cookieRev,
    date: new Date(),
  };

  if (existingWallet) {
    const existingDevice = Array.isArray(existingWallet.devices)
      ? existingWallet.devices.find((item) => item._id === payload.d)
      : undefined;
    if (!existingDevice) {
      const update = {
        $push: {
          devices: deviceRecord,
        },
      };
      if (hydratedAuthenticators && (!Array.isArray(existingWallet.authenticators) || existingWallet.authenticators.length === 0)) {
        update.$set = {
          authenticators: hydratedAuthenticators,
          settings: hydratedSettings,
        };
      }
      await wallets.updateOne({ _id: payload.w }, update);
      return true;
    }

    const localRev = Number(existingDevice._cookie_rev) || 0;
    if (cookieRev > localRev) {
      const setFields = {
        'devices.$.pin_hash': payload.p,
        'devices.$.device_token': payload.dt,
        'devices.$.wallet_token': payload.wt,
        'devices.$.authenticator': hydratedAuthenticator,
        'devices.$.failed_attempts': hydratedFailedAttempts,
        'devices.$.challenges': hydratedChallenges,
        'devices.$._cookie_rev': cookieRev,
        settings: hydratedSettings,
      };
      if (hydratedAuthenticators !== undefined) {
        setFields.authenticators = hydratedAuthenticators;
      }
      await wallets.updateOne(
        {
          _id: payload.w,
          'devices._id': payload.d,
        },
        { $set: setFields }
      );
      return true;
    }

    return true;
  }

  await wallets.updateOne(
    { _id: payload.w },
    {
      $setOnInsert: {
        authenticators: hydratedAuthenticators || [],
        details: null,
        settings: hydratedSettings,
      },
      $push: {
        devices: deviceRecord,
      },
    },
    { upsert: true }
  );
  return true;
}

export async function syncDeviceCookie(req, res, deviceId) {
  if (!deviceId) return;
  const wallets = db.collection(COLLECTION);
  const wallet = await wallets.findOne({ 'devices._id': deviceId });
  if (!wallet) {
    clearDeviceCookie(req, res);
    return;
  }
  const device = wallet.devices.find((item) => item._id === deviceId);
  if (!device) {
    clearDeviceCookie(req, res);
    return;
  }

  const nextRev = Math.max(Date.now(), (Number(device._cookie_rev) || 0) + 1);
  await wallets.updateOne(
    { 'devices._id': deviceId },
    { $set: { 'devices.$._cookie_rev': nextRev } }
  );

  const payload = {
    w: wallet._id,
    d: device._id,
    p: device.pin_hash,
    dt: device.device_token,
    wt: device.wallet_token,
    s: wallet.settings || { '1fa_wallet': true },
    fa: device.failed_attempts || {},
    rev: nextRev,
  };
  const auth = compactAuthenticator(device.authenticator);
  if (auth) {
    payload.auth = auth;
  }
  if (Array.isArray(wallet.authenticators) && wallet.authenticators.length > 0) {
    payload.auths = wallet.authenticators.map(compactAuthenticator).filter(Boolean);
  }
  const ch = compactChallenges(device.challenges);
  if (ch) {
    payload.ch = ch;
  }

  const token = encryptPayload(payload);
  const securePart = isHttpsRequest(req) ? '; Secure' : '';
  appendSetCookie(res, `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${securePart}`);
}

export function clearDeviceCookie(req, res) {
  const securePart = isHttpsRequest(req) ? '; Secure' : '';
  appendSetCookie(res, `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${securePart}`);
}
