/*
 * This computer's own copy of the vault key, which opens the vault without a
 * passphrase. It is encrypted by the system's key store, so the file is
 * useless on another computer or for another user.
 */
import sodium from 'libsodium-wrappers-sumo';
import { KEY_BYTES } from './encryption';
import { VaultError } from './errors';
import { FORMAT_VERSION, isObject, parseVersioned } from './json';
import type { LockPeriod } from './limits';
import { LOCK_PERIODS } from './limits';

/**
 * What the vault needs from the system. The main process implements it with
 * Electron's safeStorage (src/main/key-store.ts), and tests with a fake.
 */
export interface KeyStore {
  isAvailable(): Promise<boolean>;
  /** Encrypts text so that only this app on this computer can read it. */
  protect(text: string): Promise<string>;
  unprotect(protectedText: string): Promise<Unprotected>;
}

export interface Unprotected {
  text: string;
  /**
   * The system has replaced its key or has a better one. The text could still
   * be read, but should be protected again before the old key disappears.
   */
  outdated: boolean;
}

export const isLockPeriod = (value: unknown): value is LockPeriod =>
  LOCK_PERIODS.some((period) => period === value);

/** The content of device.json. It is never part of a backup. */
export interface DeviceFile {
  formatVersion: number;
  /** The setting. What enforces it is that `vaultKey` is missing. */
  appLock: boolean;
  /** Used while the app lock is on. Missing until the user changes it. */
  lockAfterMinutes?: LockPeriod;
  /** Protected by the key store. Missing while the app lock is on. */
  vaultKey?: string;
}

/**
 * Protects a copy of the vault key. It fails if the key store cannot be used.
 * The key is never saved in another way instead.
 */
export async function createDeviceFile(
  keyStore: KeyStore,
  vaultId: string,
  vaultKey: Uint8Array
): Promise<DeviceFile> {
  try {
    if (await keyStore.isAvailable()) {
      const key = sodium.to_base64(vaultKey, sodium.base64_variants.ORIGINAL);
      return {
        formatVersion: FORMAT_VERSION,
        appLock: false,
        vaultKey: await keyStore.protect(JSON.stringify({ vaultId, key })),
      };
    }
  } catch {
    // Reported below, like a key store that says it is unavailable.
  }
  throw new VaultError('key-store-unavailable');
}

/**
 * The file while the app lock is on. Without a copy of the key, the vault
 * cannot be opened with the Keychain, not even by a changed app.
 */
export const createLockedDeviceFile = (): DeviceFile => ({
  formatVersion: FORMAT_VERSION,
  appLock: true,
});

/**
 * Returns the vault key from this computer's copy. If the copy is `outdated`,
 * the caller should save a new one from createDeviceFile().
 */
export async function openWithDeviceFile(
  keyStore: KeyStore,
  vaultId: string,
  file: DeviceFile | undefined
): Promise<{ vaultKey: Uint8Array; outdated: boolean }> {
  if (!file?.vaultKey) {
    throw new VaultError('device-key-missing');
  }
  try {
    const { text, outdated } = await keyStore.unprotect(file.vaultKey);
    const value: unknown = JSON.parse(text);
    // The copy of another vault would make every note look damaged.
    if (
      isObject(value) &&
      value.vaultId === vaultId &&
      typeof value.key === 'string'
    ) {
      const key = sodium.from_base64(
        value.key,
        sodium.base64_variants.ORIGINAL
      );
      if (key.length === KEY_BYTES) {
        return { vaultKey: key, outdated };
      }
    }
  } catch {
    // The reason does not matter to the user: this copy is not usable.
  }
  throw new VaultError('device-key-unreadable');
}

/**
 * Reads device.json. Damage here is no damage to the vault: the passphrase or
 * recovery key still opens it.
 */
export function parseDeviceFile(text: string): DeviceFile {
  let value: Record<string, unknown>;
  try {
    value = parseVersioned(text);
  } catch (error) {
    if (error instanceof VaultError && error.code === 'newer-format') {
      throw error;
    }
    throw new VaultError('device-key-unreadable');
  }
  const { formatVersion, appLock, lockAfterMinutes, vaultKey } = value;
  if (
    typeof appLock !== 'boolean' ||
    (vaultKey !== undefined && typeof vaultKey !== 'string')
  ) {
    throw new VaultError('device-key-unreadable');
  }
  return {
    formatVersion: formatVersion as number,
    appLock,
    // An unknown period is no reason to refuse the key. The default is used.
    ...(isLockPeriod(lockAfterMinutes) && { lockAfterMinutes }),
    ...(vaultKey !== undefined && { vaultKey }),
  };
}
