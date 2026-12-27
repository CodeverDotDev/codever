import { expect, it, vi } from 'vitest';
import { systemKeyStore } from './key-store';

// Electron is not running in unit tests, so its module is replaced. The real
// safeStorage is checked by `npm run test:package`.
const { decryptStringAsync } = vi.hoisted(() => ({
  decryptStringAsync: vi.fn(),
}));
vi.mock('electron', () => ({ safeStorage: { decryptStringAsync } }));

it.each([true, false])(
  'passes on whether the text should be protected again: %s',
  async (shouldReEncrypt) => {
    decryptStringAsync.mockResolvedValue({ result: 'text', shouldReEncrypt });
    expect(await systemKeyStore.unprotect('AAEC')).toEqual({
      text: 'text',
      outdated: shouldReEncrypt,
    });
    expect(decryptStringAsync).toHaveBeenCalledWith(Buffer.from([0, 1, 2]));
  }
);
