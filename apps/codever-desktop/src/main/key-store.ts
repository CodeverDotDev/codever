import { safeStorage } from 'electron';
import type { KeyStore } from '../core/device-key';

/**
 * safeStorage encrypts text with a key that the operating system keeps for
 * this app. On macOS this is the Keychain entry "<app name> Safe Storage". The
 * app never sees that key, it only passes data in and gets the result back.
 *
 * The first use can make macOS ask the user for access.
 */
export const systemKeyStore: KeyStore = {
  isAvailable: () => safeStorage.isAsyncEncryptionAvailable(),
  // A Buffer is Node's type for bytes. The vault files are JSON, which can
  // only hold text, so the bytes are written as Base64.
  protect: async (text) =>
    (await safeStorage.encryptStringAsync(text)).toString('base64'),
  unprotect: async (protectedText) => {
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(
      Buffer.from(protectedText, 'base64')
    );
    return { text: result, outdated: shouldReEncrypt };
  },
};

/**
 * Checks that the system's key store can protect a key: something encrypted
 * with it can be decrypted again.
 */
export async function checkKeyStore(): Promise<boolean> {
  try {
    const message = 'protected by the system';
    if (!(await systemKeyStore.isAvailable())) {
      return false;
    }
    const { text } = await systemKeyStore.unprotect(
      await systemKeyStore.protect(message)
    );
    return text === message;
  } catch {
    return false;
  }
}
