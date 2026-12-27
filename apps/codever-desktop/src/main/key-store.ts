import { safeStorage } from 'electron';

/**
 * safeStorage encrypts text with a key that the operating system keeps for
 * this app. On macOS this is the Keychain entry "<app name> Safe Storage". The
 * app never sees that key, it only passes data in and gets the result back.
 *
 * Checks that the system's key store can protect a key: something encrypted
 * with it can be decrypted again. macOS may ask the user for access first.
 */
export async function checkKeyStore(): Promise<boolean> {
  try {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      return false;
    }
    const message = 'protected by the system';
    const encrypted = await safeStorage.encryptStringAsync(message);
    const { result } = await safeStorage.decryptStringAsync(encrypted);
    return result === message;
  } catch {
    return false;
  }
}
