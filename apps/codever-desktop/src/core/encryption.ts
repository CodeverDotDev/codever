import sodium from 'libsodium-wrappers-sumo';
import { VaultError } from './errors';

/**
 * Says what a piece of encrypted data is, for example "the body of note X in
 * vault Y". See encrypt().
 */
export type Context = readonly (string | number)[];

/** Bytes in every key of the vault. 32 bytes are 256 bits. */
export const KEY_BYTES = 32;

/**
 * libsodium is C code compiled to WebAssembly, which loads asynchronously.
 * Everything else in the core module needs this to have finished once.
 */
export async function prepareEncryption(): Promise<void> {
  await sodium.ready;
}

/**
 * Turns the context into bytes. JSON keeps the entries apart: simply joining
 * them would make ["ab", "c"] and ["a", "bc"] the same.
 */
const contextBytes = (context: Context): Uint8Array =>
  sodium.from_string(JSON.stringify(context));

/**
 * Encrypts with XChaCha20-Poly1305 and returns text for a JSON file.
 *
 * This is "authenticated encryption with associated data" (AEAD):
 *
 * - Encrypted: without the key, only the length can be seen.
 * - Authenticated: the result contains a 16-byte tag that only someone with
 *   the key can create. Changing a single bit makes decrypting fail, instead
 *   of giving wrong text.
 * - Associated data: the tag also covers `context`, which is not part of the
 *   result. Decrypting needs exactly the same context. Someone who copies the
 *   encrypted content of one note into another therefore gets an error.
 *
 * The nonce ("number used once") must never repeat for the same key, or both
 * texts could be compared. It is not secret, so it is stored in front of the
 * encrypted data. XChaCha20 has nonces of 24 bytes, long enough that random
 * ones will not repeat.
 */
export function encrypt(
  key: Uint8Array,
  data: string | Uint8Array,
  context: Context
): string {
  const nonce = sodium.randombytes_buf(
    sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES
  );
  const encrypted = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    data,
    contextBytes(context),
    null,
    nonce,
    key
  );
  const result = new Uint8Array(nonce.length + encrypted.length);
  result.set(nonce);
  result.set(encrypted, nonce.length);
  return sodium.to_base64(result, sodium.base64_variants.ORIGINAL);
}

/**
 * Reverses encrypt(). Fails with "damaged" if the key or context is another
 * one, or the data was changed. Which of them it was cannot be told.
 */
export function decrypt(
  key: Uint8Array,
  encrypted: string,
  context: Context
): Uint8Array {
  const nonceBytes = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
  try {
    const data = sodium.from_base64(encrypted, sodium.base64_variants.ORIGINAL);
    return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      data.subarray(nonceBytes),
      contextBytes(context),
      data.subarray(0, nonceBytes),
      key
    );
  } catch {
    throw new VaultError('damaged');
  }
}

/**
 * Overwrites a key that is no longer needed. This is best effort: JavaScript
 * may have made copies, which only disappear when their memory is reused.
 */
export function wipe(key: Uint8Array): void {
  sodium.memzero(key);
}

/**
 * Checks that the encryption works on this computer: encrypting, decrypting
 * and noticing changed data.
 */
export async function checkEncryption(): Promise<boolean> {
  await prepareEncryption();
  const key = sodium.randombytes_buf(KEY_BYTES);
  const message = 'encrypted on this computer';
  const encrypted = encrypt(key, message, ['check']);
  if (sodium.to_string(decrypt(key, encrypted, ['check'])) !== message) {
    return false;
  }
  try {
    decrypt(key, encrypted, ['other']);
    return false;
  } catch {
    return true;
  }
}
