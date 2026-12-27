import sodium from 'libsodium-wrappers-sumo';
import { KEY_BYTES } from './encryption';
import { VaultError } from './errors';

// Crockford's Base32: digits and letters without I, L, O and U, which are easy
// to confuse when reading or writing by hand. Each character holds 5 bits.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CHECKSUM_BYTES = 3;
// 32 + 3 bytes are 280 bits, which is exactly 56 characters.
const LENGTH = ((KEY_BYTES + CHECKSUM_BYTES) * 8) / 5;

/** A short fingerprint of the key, only for noticing typing errors. */
const checksum = (key: Uint8Array): Uint8Array =>
  sodium
    .crypto_generichash(
      KEY_BYTES,
      key,
      sodium.from_string('codever-vault/recovery-key/checksum')
    )
    .subarray(0, CHECKSUM_BYTES);

/**
 * Creates a random recovery key, in 14 groups of 4 characters for the user to
 * keep: "7Q2M-..."
 *
 * Unlike a passphrase, it cannot be guessed: 256 random bits have more
 * possible values than anyone could ever try. So it needs no slow Argon2id.
 */
export function createRecoveryKey(): string {
  const key = sodium.randombytes_buf(KEY_BYTES);
  const bytes = [...key, ...checksum(key)];

  // Regroups the bits: 8 per byte become 5 per character.
  let text = '';
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      text += ALPHABET[(value >> bits) & 31];
    }
    value &= (1 << bits) - 1;
  }
  return text.match(/.{4}/g)!.join('-');
}

/**
 * Makes equal keys equal texts. Case, spaces and dashes do not matter, and the
 * letters missing in the alphabet are read as the digits they look like.
 */
const normalize = (input: string): string =>
  input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');

/** How many groups of 4 characters a recovery key has. */
export const RECOVERY_KEY_GROUPS = LENGTH / 4;

/** Whether `input` is one group of the key. Groups are counted from 1. */
export const isRecoveryKeyGroup = (
  recoveryKey: string,
  group: number,
  input: string
): boolean => normalize(input) === recoveryKey.split('-')[group - 1];

/**
 * Reads a recovery key as the user typed it. A typing error fails here, so the
 * app can tell it from the key of another vault.
 */
export function parseRecoveryKey(input: string): Uint8Array {
  const text = normalize(input);
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const character of text) {
    const index = ALPHABET.indexOf(character);
    if (index < 0) {
      throw new VaultError('invalid-recovery-key');
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >> bits) & 255);
      value &= (1 << bits) - 1;
    }
  }
  const key = Uint8Array.from(bytes.slice(0, KEY_BYTES));
  if (
    text.length !== LENGTH ||
    checksum(key).some((byte, index) => byte !== bytes[KEY_BYTES + index])
  ) {
    throw new VaultError('invalid-recovery-key');
  }
  return key;
}
