const express = require('express');

const { TRUSTED_PROXIES } = require('./trusted-proxies');

describe('TRUSTED_PROXIES', () => {
  const app = express();
  app.set('trust proxy', TRUSTED_PROXIES);
  const isTrusted = (address) => app.get('trust proxy fn')(address, 0);

  it.each([
    '127.0.0.1',
    '::1',
    '172.18.0.5',
    '10.0.0.2',
    '192.168.1.10',
    'fd00::5',
  ])('trusts the forwarded header from %s', (address) => {
    expect(isTrusted(address)).toBe(true);
  });

  it.each(['8.8.8.8', '93.184.215.14', '2606:4700::1111'])(
    'does not trust the forwarded header from %s',
    (address) => {
      expect(isTrusted(address)).toBe(false);
    }
  );
});
