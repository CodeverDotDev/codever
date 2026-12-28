/*
 * The keys of a vault, as in design decision 3:
 *
 *   passphrase --Argon2id--> key A --+
 *                                    +--unlocks a copy of--> vault key
 *   recovery key --hash----> key B --+
 *
 * All notes are encrypted with the vault key, a random number that never
 * changes. The passphrase does not encrypt notes. It only encrypts ("wraps") a
 * copy of the vault key. Changing the passphrase therefore replaces one small
 * copy and no note, and several ways can open the same vault.
 *
 * The third way, this computer's Keychain, is in device-key.ts.
 */
import sodium from 'libsodium-wrappers-sumo';
import { decrypt, encrypt, KEY_BYTES, wipe } from './encryption';
import { VaultError } from './errors';
import {
  FORMAT_VERSION,
  isObject,
  isPositiveInteger,
  isUuid,
  parseVersioned,
} from './json';
import { PASSPHRASE_MIN_LENGTH } from './limits';
import { parseRecoveryKey } from './recovery-key';

/** How a passphrase becomes a key. Not secret, stored in vault.json. */
export interface KeyDerivation {
  algorithm: 'argon2id';
  /** How often the memory is processed. */
  passes: number;
  memoryMiB: number;
  /**
   * Random bytes that make equal passphrases give different keys. Without
   * them, one precomputed list of common passphrases would fit every vault.
   */
  salt: string;
}

/** The content of vault.json. Nothing in it opens the vault by itself. */
export interface VaultHeader {
  formatVersion: number;
  vaultId: string;
  /** Missing until the user sets up a passphrase. */
  passphrase?: { keyDerivation: KeyDerivation; vaultKey: string };
  /** Missing until the user sets up a recovery key. */
  recoveryKey?: { vaultKey: string };
}

type KdfCost = Pick<KeyDerivation, 'passes' | 'memoryMiB'>;

/** Measured with `npm run measure`; see design decision 3. */
export const KDF_DEFAULT: KdfCost = { passes: 3, memoryMiB: 256 };

/**
 * vault.json could have been altered. Without bounds, it could make the app
 * use up all memory. New passphrases always use KDF_DEFAULT, so an altered
 * file cannot weaken them either.
 */
export const KDF_BOUNDS = {
  passes: { min: 2, max: 10 },
  memoryMiB: { min: 64, max: 1024 },
};

/** Used wherever a new passphrase is set, but not when opening a vault. */
export function checkNewPassphrase(passphrase: string): void {
  // The spread splits into characters: "🔑".length would be 2.
  if ([...passphrase.normalize('NFKC')].length < PASSPHRASE_MIN_LENGTH) {
    throw new VaultError('passphrase-too-short');
  }
}

export const createVaultKey = (): Uint8Array =>
  sodium.randombytes_buf(KEY_BYTES);

/** A random ID in the usual UUID format, version 4. */
export function createUuid(): string {
  const bytes = sodium.randombytes_buf(16);
  // The format reserves six bits for its version and variant.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return sodium
    .to_hex(bytes)
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

export const createVaultHeader = (): VaultHeader => ({
  formatVersion: FORMAT_VERSION,
  vaultId: createUuid(),
});

/**
 * Key A. Argon2id is slow and needs a lot of memory on purpose. The user waits
 * a moment once, but someone with the stolen file has to pay that price for
 * every passphrase they try, and graphics cards cannot run many at a time.
 *
 * It blocks the process while it runs.
 */
function derivePassphraseKey(
  passphrase: string,
  { algorithm, passes, memoryMiB, salt }: KeyDerivation
): Uint8Array {
  const inBounds = (
    value: number,
    { min, max }: { min: number; max: number }
  ) => Number.isInteger(value) && value >= min && value <= max;
  if (
    algorithm !== 'argon2id' ||
    !inBounds(passes, KDF_BOUNDS.passes) ||
    !inBounds(memoryMiB, KDF_BOUNDS.memoryMiB)
  ) {
    throw new VaultError('unsupported-key-derivation');
  }
  let saltBytes: Uint8Array;
  try {
    saltBytes = sodium.from_base64(salt, sodium.base64_variants.ORIGINAL);
  } catch {
    throw new VaultError('damaged');
  }
  if (saltBytes.length !== sodium.crypto_pwhash_SALTBYTES) {
    throw new VaultError('damaged');
  }
  return sodium.crypto_pwhash(
    KEY_BYTES,
    // "é" can be stored as one character or as "e" plus an accent, depending
    // on the keyboard and system. Normalizing makes both the same passphrase.
    passphrase.normalize('NFKC'),
    saltBytes,
    passes,
    memoryMiB * 1024 * 1024,
    sodium.crypto_pwhash_ALG_ARGON2ID13
  );
}

/**
 * Key B. A plain, fast hash is enough here, because a recovery key cannot be
 * guessed. Hashing keeps the typed key and the encryption key apart.
 */
function deriveRecoveryKey(recoveryKey: string): Uint8Array {
  const secret = parseRecoveryKey(recoveryKey);
  try {
    return sodium.crypto_generichash(
      KEY_BYTES,
      sodium.from_string('codever-vault/recovery-key/wrap'),
      secret
    );
  } finally {
    wipe(secret);
  }
}

/** Binds a wrapped copy to its vault and its purpose. */
const wrapContext = (
  { formatVersion, vaultId }: VaultHeader,
  method: 'passphrase' | 'recovery-key'
) => ['codever-vault/vault-key', formatVersion, vaultId, method];

/**
 * Returns a header in which this passphrase opens the vault, instead of any
 * earlier one. The change counts once the header is saved.
 */
export function setPassphrase(
  header: VaultHeader,
  vaultKey: Uint8Array,
  passphrase: string,
  cost: KdfCost = KDF_DEFAULT
): VaultHeader {
  const keyDerivation: KeyDerivation = {
    algorithm: 'argon2id',
    passes: cost.passes,
    memoryMiB: cost.memoryMiB,
    salt: sodium.to_base64(
      sodium.randombytes_buf(sodium.crypto_pwhash_SALTBYTES),
      sodium.base64_variants.ORIGINAL
    ),
  };
  const key = derivePassphraseKey(passphrase, keyDerivation);
  try {
    return {
      ...header,
      passphrase: {
        keyDerivation,
        vaultKey: encrypt(key, vaultKey, wrapContext(header, 'passphrase')),
      },
    };
  } finally {
    wipe(key);
  }
}

/** Returns a header in which this recovery key opens the vault. */
export function setRecoveryKey(
  header: VaultHeader,
  vaultKey: Uint8Array,
  recoveryKey: string
): VaultHeader {
  const key = deriveRecoveryKey(recoveryKey);
  try {
    return {
      ...header,
      recoveryKey: {
        vaultKey: encrypt(key, vaultKey, wrapContext(header, 'recovery-key')),
      },
    };
  } finally {
    wipe(key);
  }
}

/**
 * Returns the vault key. No passphrase or fingerprint of it is stored for
 * comparison: a wrong one gives another key A, and decrypting with it fails.
 */
export function openWithPassphrase(
  header: VaultHeader,
  passphrase: string
): Uint8Array {
  if (!header.passphrase) {
    throw new VaultError('wrong-passphrase');
  }
  const { keyDerivation, vaultKey } = header.passphrase;
  const key = derivePassphraseKey(passphrase, keyDerivation);
  try {
    return decrypt(key, vaultKey, wrapContext(header, 'passphrase'));
  } catch {
    throw new VaultError('wrong-passphrase');
  } finally {
    wipe(key);
  }
}

/** Returns the vault key. */
export function openWithRecoveryKey(
  header: VaultHeader,
  recoveryKey: string
): Uint8Array {
  const key = deriveRecoveryKey(recoveryKey);
  try {
    if (!header.recoveryKey) {
      throw new VaultError('wrong-recovery-key');
    }
    return decrypt(
      key,
      header.recoveryKey.vaultKey,
      wrapContext(header, 'recovery-key')
    );
  } catch {
    throw new VaultError('wrong-recovery-key');
  } finally {
    wipe(key);
  }
}

/**
 * Reads vault.json. The bounds of the key derivation are only checked when a
 * passphrase is used, so that the Keychain can still open the vault.
 */
export function parseVaultHeader(text: string): VaultHeader {
  const value = parseVersioned(text);
  const { formatVersion, vaultId, passphrase, recoveryKey } = value;
  if (
    !isUuid(vaultId) ||
    (passphrase !== undefined && !isPassphraseEntry(passphrase)) ||
    (recoveryKey !== undefined && !isWrappedKey(recoveryKey))
  ) {
    throw new VaultError('damaged');
  }
  return {
    formatVersion: formatVersion as number,
    vaultId,
    ...(passphrase && { passphrase }),
    ...(recoveryKey && { recoveryKey }),
  };
}

const isWrappedKey = (value: unknown): value is { vaultKey: string } =>
  isObject(value) && typeof value.vaultKey === 'string';

const isPassphraseEntry = (
  value: unknown
): value is NonNullable<VaultHeader['passphrase']> =>
  isWrappedKey(value) &&
  'keyDerivation' in value &&
  isObject(value.keyDerivation) &&
  typeof value.keyDerivation.algorithm === 'string' &&
  isPositiveInteger(value.keyDerivation.passes) &&
  isPositiveInteger(value.keyDerivation.memoryMiB) &&
  typeof value.keyDerivation.salt === 'string';
