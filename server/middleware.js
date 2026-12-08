import bodyParser from 'body-parser';
import cors from 'cors';
import crypto from 'crypto';
import express from 'express';
import { fileURLToPath } from 'url';
import helmet from 'helmet';

function init(app) {

  app.use(requireHTTPS);
  app.set('trust proxy', true);
  app.use(helmet.xssFilter());
  app.use(helmet.noSniff());
  app.use(helmet.hidePoweredBy());
  app.use(cors());

  const dayInMs = 24 * 60 * 60 * 1000;
  app.use(bodyParser.urlencoded({
    limit: '2mb',
    extended: true,
  }));
  app.use(bodyParser.json({
    limit: '2mb',
    verify(req, res, buf) {
      req.bodyHash = req.body ? crypto.createHash('sha256').update(buf).digest('hex') : '';
    },
  }));

  const cacheControl = {
    maxAge: isProduction() ? dayInMs : 0,
    setHeaders: setCustomCacheControl,
  };
  app.use(express.static(fileURLToPath(new URL('dist', import.meta.url)), cacheControl));
  app.use('/assets/crypto/',
    express.static(fileURLToPath(new URL('node_modules/@coinspace/crypto-db/logo', import.meta.url)), cacheControl));
}

function setCustomCacheControl(res, path) {
  if (express.static.mime.lookup(path) === 'text/html') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  }
}

function requireHTTPS(req, res, next) {
  const forwardedFromHTTPS = req.headers['x-forwarded-proto'] === 'https';
  if (!forwardedFromHTTPS && isProduction() && req.hostname !== 'localhost' && req.hostname !== '127.0.0.1') {
    return res.redirect('https://' + req.get('host') + req.url);
  }
  next();
}

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

export default {
  init,
};
