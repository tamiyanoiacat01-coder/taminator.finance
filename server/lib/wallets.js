import createError from 'http-errors';
import crypto from 'crypto';
import db from './db.js';
import fs from 'fs/promises';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import {
  generateChallenge,
  generateUser,
  getWebAuthnConfig,
  mapAuthenticator,
} from './utils.js';
const pkg = JSON.parse(await fs.readFile(new URL('../package.json', import.meta.url)));

const COLLECTION = 'wallets';
const MAX_FAILED_ATTEMPTS = 3;
const MAX_DEVICES = 100;
const MAX_AUTHENTICATORS = 10;

const siteUrl = process.env.SITE_URL || process.env.APP_URL || 'http://localhost:3000';
const siteUrlTor = process.env.SITE_URL_TOR || siteUrl;
const RP_NAME = pkg.description;
const RP_ID = new URL(siteUrl).hostname;
const EXPECTED_ORIGINS = process.env.IS_TOR === 'true'
  ? [new URL(siteUrlTor).origin, new URL(siteUrl).origin]
  : [new URL(siteUrl).origin];

const fidoAlgorithmIDs = [
  // ES256
  -7,
  // ES384
  -35,
  // ES512
  -36,
  // PS256
  -37,
  // PS384
  -38,
  // PS512
  -39,
  // EdDSA
  -8,
  // RS256 (not recommended)
  -257,
  // RS384 (not recommended)
  -258,
  // RS512 (not recommended)
  -259,
];

async function register(walletId, deviceId, pinHash) {
  const wallets = db.collection(COLLECTION);

  const deviceToken = crypto.randomBytes(64).toString('hex');
  const walletToken = crypto.randomBytes(64).toString('hex');

  try {
    await wallets.updateOne({
      _id: walletId,
      'devices._id': { $ne: deviceId },
    }, {
      $setOnInsert: {
        authenticators: [],
        details: null,
        settings: {
          '1fa_wallet': true,
        },
      },
      $push: {
        devices: {
          $each: [{
            _id: deviceId,
            pin_hash: pinHash,
            authenticator: null,
            device_token: deviceToken,
            wallet_token: walletToken,
            failed_attempts: {},
            challenges: {},
            date: new Date(),
          }],
          $sort: { date: -1 },
          $slice: MAX_DEVICES,
        },
      },
    }, {
      upsert: true,
    });
  } catch (err) {
    if (err.name === 'MongoError' && err.code === 11000) {
      const { matchedCount } = await wallets.updateOne({
        _id: walletId,
        'devices._id': deviceId,
      }, {
        $set: {
          'devices.$.pin_hash': pinHash,
          'devices.$.device_token': deviceToken,
          'devices.$.wallet_token': walletToken,
          'devices.$.failed_attempts': {},
          'devices.$.challenges': {},
          'devices.$.date': new Date(),
        },
      });
      if (matchedCount === 1) {
        return {
          deviceToken,
          walletToken,
        };
      }
      throw createError(400, err.message, { expose: false });
    }
    throw err;
  }

  return {
    deviceToken,
    walletToken,
  };
}

// async function logoutOthers(device) {
//   const wallets = db.collection(COLLECTION);
//   await wallets.updateOne({
//     'devices._id': device._id,
//   }, {
//     $pull: { devices: { _id: { $ne: device._id } } },
//   });
// }

async function pinVerify(device, pinHash, type) {
  if (device.pin_hash !== pinHash) {
    await _unsuccessfulAuth(device, type, 'pin');
  }
  const wallets = db.collection(COLLECTION);
  const { matchedCount } = await wallets.updateOne({
    devices: {
      $elemMatch: {
        _id: device._id,
        [`failed_attempts.${type}_pin`]: { $not: { $gte: MAX_FAILED_ATTEMPTS } },
        [`failed_attempts.${type}_platform`]: { $not: { $gte: MAX_FAILED_ATTEMPTS } },
      },
    },
  }, {
    $set: {
      [`devices.$.failed_attempts.${type}_pin`]: 0,
      [`devices.$.failed_attempts.${type}_platform`]: 0,
      'devices.$.date': new Date(),
    },
  });
  if (matchedCount === 0) {
    throw createError(410, 'Removed by max failed attempts');
  }
}

async function platformOptions(device, type, req) {
  if (device.authenticator && device.authenticator.credentialID) {
    const { rpID } = getWebAuthnConfig(req, EXPECTED_ORIGINS, RP_ID);
    const options = await generateAuthenticationOptions({
      challenge: generateChallenge(),
      allowCredentials: [mapAuthenticator(device.authenticator)],
      rpID: device.authenticator.rpID || rpID,
      userVerification: 'preferred',
    });
    await _setChallenge(device, options.challenge, type, 'platform');
    return options;
  } else {
    throw createError(400, 'No authenticator');
  }
}

async function platformVerify(device, body, type, req) {
  if (!device.authenticator || !device.authenticator.credentialID || !device.authenticator.credentialPublicKey) {
    throw createError(400, 'No authenticator');
  }
  const expectedChallenge = device.challenges?.[`${type}_platform`];
  if (!expectedChallenge) {
    throw createError(400, 'Authentication challenge expired');
  }
  const { rpID, expectedOrigins } = getWebAuthnConfig(req, EXPECTED_ORIGINS, RP_ID);
  const expectedRPID = device.authenticator.rpID
    ? [...new Set([rpID, device.authenticator.rpID])]
    : rpID;
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: body,
      requireUserVerification: false,
      expectedChallenge,
      expectedOrigin: expectedOrigins,
      expectedRPID,
      authenticator: {
        ...device.authenticator,
        credentialPublicKey: Buffer.from(device.authenticator.credentialPublicKey, 'base64url'),
        credentialID: Buffer.from(device.authenticator.credentialID, 'base64url'),
      },
    });
  } catch (err) {
    throw createError(400, err.message || 'Authentication response not verified');
  }
  const { verified, authenticationInfo } = verification;
  if (!verified) {
    await _unsuccessfulAuth(device, type, 'platform');
  }
  const wallets = db.collection(COLLECTION);
  const { matchedCount } = await wallets.updateOne({
    devices: {
      $elemMatch: {
        _id: device._id,
        [`failed_attempts.${type}_pin`]: { $not: { $gte: MAX_FAILED_ATTEMPTS } },
        [`failed_attempts.${type}_platform`]: { $not: { $gte: MAX_FAILED_ATTEMPTS } },
      },
    },
  }, {
    $set: {
      [`devices.$.failed_attempts.${type}_pin`]: 0,
      [`devices.$.failed_attempts.${type}_platform`]: 0,
      [`devices.$.challenges.${type}_platform`]: null,
      'devices.$.authenticator.counter': authenticationInfo.newCounter,
      'devices.$.date': new Date(),
    },
  });
  if (matchedCount === 0) {
    throw createError(410, 'Removed by max failed attempts');
  }
}

// TODO: need to test
async function crossplatformOptions(device, type, req) {
  const { wallet } = device;
  if (wallet.authenticators && wallet.authenticators.length > 0) {
    const { rpID } = getWebAuthnConfig(req, EXPECTED_ORIGINS, RP_ID);
    const options = await generateAuthenticationOptions({
      challenge: generateChallenge(),
      allowCredentials: wallet.authenticators.map(mapAuthenticator),
      rpID,
      userVerification: 'preferred',
    });
    await _setChallenge(device, options.challenge, type, 'crossplatform');
    return options;
  } else {
    throw createError(400, 'No authenticator');
  }
}

// TODO: need to test
async function crossplatformVerify(device, body, type, req) {
  const { wallet } = device;

  const authenticator = wallet.authenticators.find(authenticator =>
    authenticator.credentialID === body.id
  );
  if (!authenticator) {
    throw createError(400, 'Incorrect authenticator');
  }
  const expectedChallenge = device.challenges?.[`${type}_crossplatform`];
  if (!expectedChallenge) {
    throw createError(400, 'Authentication challenge expired');
  }
  const { rpID, expectedOrigins } = getWebAuthnConfig(req, EXPECTED_ORIGINS, RP_ID);
  const expectedRPID = authenticator.rpID
    ? [...new Set([rpID, authenticator.rpID])]
    : rpID;
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: body,
      requireUserVerification: false, // ?
      expectedChallenge,
      expectedOrigin: expectedOrigins,
      expectedRPID,
      authenticator: {
        ...authenticator,
        credentialPublicKey: Buffer.from(authenticator.credentialPublicKey, 'base64url'),
        credentialID: Buffer.from(authenticator.credentialID, 'base64url'),
      },
    });
  } catch (err) {
    throw createError(400, err.message || 'Authentication response not verified');
  }
  const { verified, authenticationInfo } = verification;

  if (!verified) {
    await _unsuccessfulAuth(device, type, 'crossplatform');
  }
  const wallets = db.collection(COLLECTION);
  const { matchedCount } = await wallets.updateOne({
    devices: {
      $elemMatch: {
        _id: device._id,
        [`failed_attempts.${type}_crossplatform`]: { $not: { $gte: MAX_FAILED_ATTEMPTS } },
      },
    },
  }, {
    $set: {
      [`devices.$.failed_attempts.${type}_crossplatform`]: 0,
      [`devices.$.challenges.${type}_crossplatform`]: null,
      'devices.$.date': new Date(),
    },
  });
  if (matchedCount === 0) {
    throw createError(410, 'Removed by max failed attempts');
  }
  await wallets.updateOne({
    _id: device.wallet._id,
    'authenticators.credentialID': Buffer.from(authenticationInfo.credentialID).toString('base64url'),
  }, {
    $set: {
      'authenticators.$.counter': authenticationInfo.newCounter,
    },
  });
}

async function platformRegistrationOptions(device, req) {
  const user = generateUser(device._id);
  const { rpID } = getWebAuthnConfig(req, EXPECTED_ORIGINS, RP_ID);
  const options = await generateRegistrationOptions({
    challenge: generateChallenge(),
    rpID,
    rpName: RP_NAME,
    userID: user,
    userName: user,
    attestationType: 'none',
    supportedAlgorithmIDs: fidoAlgorithmIDs,
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'preferred',
      userVerification: 'preferred',
    },
  });
  await _setChallenge(device, options.challenge, 'registration', 'platform');

  return options;
}

async function platformRegistrationVerify(device, body, req) {
  const expectedChallenge = device.challenges?.['registration_platform'];
  if (!expectedChallenge) {
    throw createError(400, 'Registration challenge expired');
  }
  const { rpID, expectedOrigins } = getWebAuthnConfig(req, EXPECTED_ORIGINS, RP_ID);
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: body,
      requireUserVerification: false,
      expectedChallenge,
      expectedOrigin: expectedOrigins,
      expectedRPID: rpID,
    });
  } catch (err) {
    throw createError(400, err.message || 'Registration response not verified');
  }
  const { verified, registrationInfo } = verification;
  if (!verified) {
    throw createError(400, 'Registration response not verified');
  }
  const wallets = db.collection(COLLECTION);
  await wallets.updateOne({
    'devices._id': device._id,
  }, {
    $set: {
      'devices.$.challenges.registration_platform': null,
      'devices.$.authenticator': {
        credentialID: Buffer.from(registrationInfo.credentialID).toString('base64url'),
        credentialPublicKey: Buffer.from(registrationInfo.credentialPublicKey).toString('base64url'),
        counter: registrationInfo.counter,
        transports: Array.isArray(body?.response?.transports) ? body.response.transports : undefined,
        rpID,
        date: new Date(),
      },
    },
  });
}

// TODO: need to test
async function crossplatformRegistrationOptions(device, req) {
  const { wallet } = device;
  const user = generateUser(wallet._id);
  if (wallet.authenticators && wallet.authenticators.length >= MAX_AUTHENTICATORS) {
    throw createError(400, 'The number of authenticators has exceeded the maximum limit');
  }
  const { rpID } = getWebAuthnConfig(req, EXPECTED_ORIGINS, RP_ID);
  const options = await generateRegistrationOptions({
    challenge: generateChallenge(),
    rpID,
    rpName: RP_NAME,
    userID: user,
    userName: user,
    attestationType: 'none',
    supportedAlgorithmIDs: fidoAlgorithmIDs,
    authenticatorSelection: {
      authenticatorAttachment: 'cross-platform',
      userVerification: 'preferred',
    },
    excludeCredentials: wallet.authenticators ? wallet.authenticators.map(mapAuthenticator) : undefined,
  });
  await _setChallenge(device, options.challenge, 'registration', 'crossplatform');
  return options;
}

// TODO: need to test
async function crossplatformRegistrationVerify(device, body, req) {
  const { wallet } = device;
  if (wallet.authenticators && wallet.authenticators.length >= MAX_AUTHENTICATORS) {
    throw createError(400, 'The number of authenticators has exceeded the maximum limit');
  }
  const expectedChallenge = device.challenges?.['registration_crossplatform'];
  if (!expectedChallenge) {
    throw createError(400, 'Registration challenge expired');
  }
  const { rpID, expectedOrigins } = getWebAuthnConfig(req, EXPECTED_ORIGINS, RP_ID);
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: body,
      requireUserVerification: false, // ?
      expectedChallenge,
      expectedOrigin: expectedOrigins,
      expectedRPID: rpID,
    });
  } catch (err) {
    throw createError(400, err.message || 'Registration response not verified');
  }
  const { verified, registrationInfo } = verification;
  if (!verified) {
    throw createError(400, 'Registration response not verified');
  }
  const wallets = db.collection(COLLECTION);
  await wallets.updateOne({
    'devices._id': device._id,
  }, {
    $set: {
      'devices.$.challenges.registration_crossplatform': null,
    },
    $push: {
      authenticators: {
        credentialID: Buffer.from(registrationInfo.credentialID).toString('base64url'),
        credentialPublicKey: Buffer.from(registrationInfo.credentialPublicKey).toString('base64url'),
        counter: registrationInfo.counter,
        transports: Array.isArray(body?.response?.transports) ? body.response.transports : undefined,
        rpID,
        date: new Date(),
      },
    },
  });
}
async function removePlatformAuthenticator(device) {
  const wallets = db.collection(COLLECTION);
  await wallets.updateOne({
    'devices._id': device._id,
  }, {
    $set: {
      'devices.$.authenticator': null,
    },
  });
}

async function listCrossplatformAuthenticators(device) {
  return device.wallet.authenticators.map(item => {
    return {
      credentialID: item.credentialID,
      date: item.date.toISOString(),
    };
  });
}

async function removeCrossplatformAuthenticator(device, credentialID) {
  const wallets = db.collection(COLLECTION);
  await wallets.updateOne({
    'devices._id': device._id,
    'authenticators.credentialID': credentialID,
  }, {
    // It doesn't works with dot notation =(
    $pull: { authenticators: { credentialID } },
  });
}

async function setSettings(device, data) {
  const settings = {
    ...device.wallet.settings,
    ...data,
  };
  await db.collection(COLLECTION)
    .updateOne({ _id: device.wallet._id }, { $set: { settings } });
  return settings;
}

async function setDetails(device, details) {
  await db.collection(COLLECTION)
    .updateOne({ _id: device.wallet._id }, { $set: { details } });
  return details;
}

async function setUsername(device, username) {
  const displayName = String(username || '').trim().replace(/\s+/g, ' ').slice(0, 63);
  if (!displayName) {
    throw createError(400, 'Invalid username');
  }
  const usernameSha = crypto.createHash('sha1')
    .update(displayName.toLowerCase() + process.env.USERNAME_SALT)
    .digest('hex');

  await db.collection(COLLECTION)
    .updateOne({ _id: device.wallet._id }, { $set: { username_sha: usernameSha } })
    .catch((err) => {
      if (err.name === 'MongoError' && err.code === 11000) {
        throw createError(400, 'Username already taken');
      }
      throw err;
    });
  return displayName;
}

async function removeWallet(device) {
  const wallets = db.collection(COLLECTION);
  const res = await wallets.removeOne({
    'devices._id': device._id,
  });
  if (res.deletedCount !== 1) {
    throw createError(404, 'Unknown wallet');
  }
}

async function getDevice(deviceId) {
  if (!deviceId) {
    throw createError(400, 'Unknown wallet');
  }
  const wallets = db.collection(COLLECTION);
  const wallet = await wallets.findOne({
    'devices._id': deviceId,
  });

  if (!wallet) {
    throw createError(404, 'Unknown wallet');
  }
  // Current device
  const device = wallet.devices.find(item => item._id === deviceId);
  device.wallet = wallet;
  return device;
}

async function _unsuccessfulAuth(device, tokenType, authType) {
  const wallets = db.collection(COLLECTION);
  const { value: wallet } = await wallets.findOneAndUpdate({
    'devices._id': device._id,
  }, {
    $inc: { [`devices.$.failed_attempts.${tokenType}_${authType}`]: 1 },
  }, {
    returnDocument: 'after',
  });
  const current = wallet && wallet.devices.find(item => item._id === device._id);

  if (!current) {
    throw createError(410, 'Removed by max failed attempts');
  }
  if (current.failed_attempts[`${tokenType}_${authType}`] >= MAX_FAILED_ATTEMPTS) {
    await wallets.updateOne({
      'devices._id': device._id,
    }, {
      // It doesn't works with dot notation =(
      $pull: { devices: { _id: device._id } },
    });
    throw createError(410, 'Removed by max failed attempts');
  }
  throw createError(401, 'Unauthorized device');
}

async function _setChallenge(device, challenge, tokenType, authType) {
  const wallets = db.collection(COLLECTION);
  await wallets.updateOne({
    'devices._id': device._id,
  }, {
    $set: { [`devices.$.challenges.${tokenType}_${authType}`]: challenge },
  });
}

export default {
  register,
  // logoutOthers, // will we use this?
  // PIN
  pinVerify,
  // Platform
  platformOptions,
  platformVerify,
  // Cross-platform
  crossplatformOptions,
  crossplatformVerify,
  // Registration
  platformRegistrationOptions,
  platformRegistrationVerify,
  crossplatformRegistrationOptions,
  crossplatformRegistrationVerify,
  // API
  removePlatformAuthenticator,
  listCrossplatformAuthenticators,
  removeCrossplatformAuthenticator,
  setSettings,
  setDetails,
  setUsername,
  removeWallet,
  getDevice,
};
