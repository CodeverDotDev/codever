import { safeStorage } from 'electron';

/**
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
