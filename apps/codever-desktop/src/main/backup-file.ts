import { open } from 'node:fs/promises';
import type { Backup } from '../core/backup';
import { parseBackup } from '../core/backup';
import { VaultError } from '../core/errors';

/** Reads a backup line by line. It is only parsed here, not opened. */
export async function readBackupFile(file: string): Promise<Backup> {
  try {
    const handle = await open(file, 'r');
    try {
      return await parseBackup(handle.readLines());
    } finally {
      await handle.close();
    }
  } catch (error) {
    throw error instanceof VaultError
      ? error
      : new VaultError('file-unreadable');
  }
}
