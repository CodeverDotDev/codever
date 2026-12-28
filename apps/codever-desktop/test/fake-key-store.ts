import type { KeyStore } from '../src/core/device-key';

/** Stands in for the Keychain. Its settings can change during a test. */
export class FakeKeyStore implements KeyStore {
  available = true;
  readable = true;
  outdated = false;
  protectedCount = 0;

  isAvailable = async () => this.available;
  protect = async (text: string) => {
    this.protectedCount += 1;
    return Buffer.from(text).toString('base64');
  };
  unprotect = async (text: string) => {
    if (!this.readable) {
      throw new Error('Cannot decrypt');
    }
    return {
      text: Buffer.from(text, 'base64').toString(),
      outdated: this.outdated,
    };
  };
}
