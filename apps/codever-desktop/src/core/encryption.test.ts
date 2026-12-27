import { expect, it } from 'vitest';
import { checkEncryption } from './encryption';

it('derives keys, encrypts and detects changed data without Electron', async () => {
  expect(process.versions.electron).toBeUndefined();
  expect(await checkEncryption()).toBe(true);
});
