import { beforeAll, expect, it } from 'vitest';
import type { KeyStore } from './device-key';
import {
  createDeviceFile,
  createLockedDeviceFile,
  openWithDeviceFile,
  parseDeviceFile,
} from './device-key';
import { prepareEncryption } from './encryption';
import { createUuid, createVaultKey } from './keys';

/** Stands in for the Keychain of one computer. It hides nothing. */
function fakeKeyStore(
  name: string,
  { available = true, outdated = false } = {}
): KeyStore {
  return {
    isAvailable: async () => available,
    protect: async (text) => `${name}:${text}`,
    unprotect: async (text) => {
      if (!text.startsWith(`${name}:`)) {
        throw new Error('Cannot decrypt');
      }
      return { text: text.slice(name.length + 1), outdated };
    },
  };
}

const keyStore = fakeKeyStore('this Mac');
let vaultId: string;
let vaultKey: Uint8Array;

beforeAll(async () => {
  await prepareEncryption();
  vaultId = createUuid();
  vaultKey = createVaultKey();
});

it('opens the vault after saving and reading the file', async () => {
  const file = await createDeviceFile(keyStore, vaultId, vaultKey);
  const read = parseDeviceFile(JSON.stringify(file));
  expect(read.appLock).toBe(false);
  expect(await openWithDeviceFile(keyStore, vaultId, read)).toEqual({
    vaultKey,
    outdated: false,
  });
});

it('still opens the vault with an outdated copy, and says so', async () => {
  const file = await createDeviceFile(keyStore, vaultId, vaultKey);
  const rotated = fakeKeyStore('this Mac', { outdated: true });
  expect(await openWithDeviceFile(rotated, vaultId, file)).toEqual({
    vaultKey,
    outdated: true,
  });
});

it('reports a missing copy', async () => {
  await expect(
    openWithDeviceFile(keyStore, vaultId, undefined)
  ).rejects.toThrow('device-key-missing');
});

it('keeps no copy while the app lock is on', async () => {
  const file = createLockedDeviceFile();
  expect(file).toEqual({ formatVersion: 1, appLock: true });
  await expect(openWithDeviceFile(keyStore, vaultId, file)).rejects.toThrow(
    'device-key-missing'
  );
});

it('reports a copy that this computer or vault cannot use', async () => {
  const file = await createDeviceFile(keyStore, vaultId, vaultKey);
  const short = await createDeviceFile(keyStore, vaultId, vaultKey.slice(1));
  for (const attempt of [
    openWithDeviceFile(fakeKeyStore('other Mac'), vaultId, file),
    openWithDeviceFile(keyStore, createUuid(), file),
    openWithDeviceFile(keyStore, vaultId, short),
    openWithDeviceFile(keyStore, vaultId, { ...file, vaultKey: 'changed' }),
    openWithDeviceFile(keyStore, vaultId, {
      ...file,
      vaultKey: await keyStore.protect('not JSON'),
    }),
  ]) {
    await expect(attempt).rejects.toThrow('device-key-unreadable');
  }
});

it('saves no key if the key store is unavailable or fails', async () => {
  const failing: KeyStore = {
    ...keyStore,
    protect: () => Promise.reject(new Error('denied')),
  };
  for (const store of [
    fakeKeyStore('this Mac', { available: false }),
    failing,
  ]) {
    await expect(createDeviceFile(store, vaultId, vaultKey)).rejects.toThrow(
      'key-store-unavailable'
    );
  }
});

it('reports a damaged file as an unreadable copy, not a damaged vault', () => {
  for (const text of ['', '{"formatVersion":1}']) {
    expect(() => parseDeviceFile(text)).toThrow('device-key-unreadable');
  }
  expect(() => parseDeviceFile('{"formatVersion":2}')).toThrow('newer-format');
});
