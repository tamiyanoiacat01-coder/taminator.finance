import OpenApiValidator from 'express-openapi-validator';
import { createStaticResolver } from '../esmresolver.js';
import express from 'express';
import { fileURLToPath } from 'url';
import * as handlers from './handlers.js';
import { hydrateDeviceFromCookie } from '../deviceCookie.js';
import { verifyReq } from '../utils.js';
import wallets from './wallets.js';

const API_KEY = process.env.API_KEY || 'coinspace-local-dev-key';

const api = express.Router();

api.use((req, res, next) => {
  req.getDevice = () => {
    if (!req._device) {
      req._device = wallets.getDevice(req.query.id).catch(async (err) => {
        if (err?.status === 404 && await hydrateDeviceFromCookie(req, req.query.id)) {
          return wallets.getDevice(req.query.id);
        }
        throw err;
      });
    }
    return req._device;
  };
  next();
});

api.use(OpenApiValidator.middleware({
  apiSpec: fileURLToPath(new URL('./api.yaml', import.meta.url)),
  // Validate responses only in dev environment
  validateResponses: process.env.NODE_ENV !== 'production',
  operationHandlers: {
    basePath: fileURLToPath(new URL('.', import.meta.url)),
    resolver: createStaticResolver({ handlers }),
  },
  validateSecurity: {
    handlers: {
      async walletSignature(req) {
        const device = await req.getDevice();
        return verifyReq(device.wallet._id, req);
      },
      async deviceSignature(req) {
        const device = await req.getDevice();
        return verifyReq(device._id, req);
      },
      apiKey(req) {
        return req.query.apikey === API_KEY;
      },
    },
  },
}));

export default api;
