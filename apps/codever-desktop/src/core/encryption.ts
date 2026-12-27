import sodium from 'libsodium-wrappers-sumo';

/**
 * Checks that the encryption the vault needs works on this computer: deriving
 * a key with Argon2id, and encrypting, decrypting and detecting changed data
 * with XChaCha20-Poly1305.
 *
 * - Argon2id turns a passphrase into a key. It is slow and uses a lot of memory
 *   on purpose, so that guessing many passphrases takes too long.
 * - XChaCha20-Poly1305 encrypts, and adds a checksum that only someone with
 *   the key can create. Changed data is therefore noticed when decrypting.
 */
export async function checkEncryption(): Promise<boolean> {
  // libsodium is C code compiled to WebAssembly, which loads asynchronously.
  await sodium.ready;

  // The random salt makes equal passphrases give different keys. MIN is the
  // weakest, fastest setting: enough for this check, not for a real vault.
  const key = sodium.crypto_pwhash(
    sodium.crypto_aead_xchacha20poly1305_ietf_KEYBYTES,
    'check',
    sodium.randombytes_buf(sodium.crypto_pwhash_SALTBYTES),
    sodium.crypto_pwhash_OPSLIMIT_MIN,
    sodium.crypto_pwhash_MEMLIMIT_MIN,
    sodium.crypto_pwhash_ALG_ARGON2ID13
  );
  // A nonce ("number used once") must differ for every message encrypted with
  // the same key. It is not secret and is stored next to the encrypted data.
  const nonce = sodium.randombytes_buf(
    sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES
  );
  const message = 'encrypted on this computer';
  const encrypted = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    message,
    null,
    null,
    nonce,
    key
  );
  const decrypt = (data: Uint8Array) =>
    sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      data,
      null,
      nonce,
      key
    );

  if (sodium.to_string(decrypt(encrypted)) !== message) {
    return false;
  }

  // Flip a single bit: decrypting must now fail.
  const changed = encrypted.slice();
  changed[0] ^= 1;
  try {
    decrypt(changed);
    return false;
  } catch {
    return true;
  }
}
