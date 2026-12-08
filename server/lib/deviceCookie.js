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

export async function hydrateDeviceFromCookie(req, expectedDeviceId) {
  if (!expectedDeviceId) return false;
  const cookies = parseCookies(req.headers?.cookie);
  const payload = decryptPayload(cookies[COOKIE_NAME]);
  if (!payload || payload.d !== expectedDeviceId || !payload.w || !payload.p || !payload.dt || !payload.wt) {
    return false;
  }

  const wallets = db.collection(COLLECTION);
  const existingWallet = await wallets.findOne({ _id: payload.w });
  const deviceRecord = {
    _id: payload.d,
    pin_hash: payload.p,
    authenticator: null,
    device_token: payload.dt,
    wallet_token: payload.wt,
    failed_attempts: payload.fa && typeof payload.fa === 'object' ? payload.fa : {},
    challenges: {},
    date: new Date(),
  };

  if (existingWallet) {
    const hasDevice = Array.isArray(existingWallet.devices)
      && existingWallet.devices.some((item) => item._id === payload.d);
    if (!hasDevice) {
      await wallets.updateOne(
        { _id: payload.w },
        {
          $push: {
            devices: deviceRecord,
          },
        }
      );
    }
    return true;
  }

  await wallets.updateOne(
    { _id: payload.w },
    {
      $setOnInsert: {
        authenticators: [],
        details: null,
        settings: payload.s && typeof payload.s === 'object' ? payload.s : { '1fa_wallet': true },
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
  const token = encryptPayload({
    w: wallet._id,
    d: device._id,
    p: device.pin_hash,
    dt: device.device_token,
    wt: device.wallet_token,
    s: wallet.settings || { '1fa_wallet': true },
    fa: device.failed_attempts || {},
  });
  const securePart = isHttpsRequest(req) ? '; Secure' : '';
  appendSetCookie(res, `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${securePart}`);
}

export function clearDeviceCookie(req, res) {
  const securePart = isHttpsRequest(req) ? '; Secure' : '';
  appendSetCookie(res, `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${securePart}`);
}
