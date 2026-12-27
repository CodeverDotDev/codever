import sodium from 'libsodium-wrappers-sumo';

/**
 * Checks that the encryption the vault needs works on this computer: deriving
 * a key with Argon2id, and encrypting, decrypting and detecting changed data
 * with XChaCha20-Poly1305.
 */
export async function checkEncryption(): Promise<boolean> {
  await sodium.ready;

  const key = sodium.crypto_pwhash(
    sodium.crypto_aead_xchacha20poly1305_ietf_KEYBYTES,
    'check',
    sodium.randombytes_buf(sodium.crypto_pwhash_SALTBYTES),
    sodium.crypto_pwhash_OPSLIMIT_MIN,
    sodium.crypto_pwhash_MEMLIMIT_MIN,
    sodium.crypto_pwhash_ALG_ARGON2ID13
  );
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

  const changed = encrypted.slice();
  changed[0] ^= 1;
  try {
    decrypt(changed);
    return false;
  } catch {
    return true;
  }
}
