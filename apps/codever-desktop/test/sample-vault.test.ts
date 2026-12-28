import path from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { checkBackup } from '../src/core/backup';
import { prepareEncryption } from '../src/core/encryption';
import { openWithPassphrase, openWithRecoveryKey } from '../src/core/keys';
import type { NoteRecord } from '../src/core/note-record';
import { decryptBody, decryptMeta } from '../src/core/note-record';
import { readBackupFile } from '../src/main/backup-file';
import { VaultStore } from '../src/main/vault-store';

// The samples were written once and must never be created again. If a test
// fails, the app can no longer read vaults or backups that users already have.
const DOCS = path.resolve(import.meta.dirname, '../docs');
const PASSPHRASE = 'sample passphrase';
const RECOVERY_KEY =
  '5FH4-Q6P0-DEEG-5BZT-K1D5-3X10-MA4N-2V42-TC1Y-TKX0-V1F3-1C06-NQHX-07SF';

beforeAll(prepareEncryption);

it('opens the documented sample vault', async () => {
  const { store, header } = await VaultStore.open(`${DOCS}/sample-vault`);
  const vaultKey = openWithPassphrase(header, PASSPHRASE);
  expect(openWithRecoveryKey(header, RECOVERY_KEY)).toEqual(vaultKey);

  const { records, unreadable } = await store.readNotes();
  expect(unreadable).toEqual([]);
  checkNotes(vaultKey, header.vaultId, records);
});

it('opens the documented sample backup', async () => {
  const backup = await readBackupFile(`${DOCS}/sample.codever-backup`);
  const vaultKey = openWithPassphrase(backup.header, PASSPHRASE);
  expect(openWithRecoveryKey(backup.header, RECOVERY_KEY)).toEqual(vaultKey);
  expect(checkBackup(backup, vaultKey)).toEqual({
    createdAt: '2026-12-28T10:00:00.000Z',
    notes: 2,
    // The sample is older than this number.
    skipped: 0,
  });
  checkNotes(vaultKey, backup.header.vaultId, backup.records);
});

function checkNotes(
  vaultKey: Uint8Array,
  vaultId: string,
  records: NoteRecord[]
): void {
  const notes = records
    .filter((record) => !record.deleted)
    .map((record) => ({
      revision: record.revision,
      ...decryptMeta(vaultKey, vaultId, record),
      ...decryptBody(vaultKey, vaultId, record),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));

  expect(notes).toEqual([
    {
      revision: 2,
      title: 'Office router',
      tags: ['network', 'office'],
      createdAt: '2026-12-27T10:00:00.000Z',
      updatedAt: '2026-12-27T11:30:00.000Z',
      content: '# Router\n\nThe cable is in the **left** drawer. ✓',
      contentType: 'markdown',
      copyableFields: [{ label: 'PIN', value: '0000' }],
      reference: 'https://example.com/router',
    },
    {
      revision: 1,
      title: 'Sample notebook',
      tags: [],
      createdAt: '2026-12-27T10:00:00.000Z',
      updatedAt: '2026-12-27T10:00:00.000Z',
      content: 'Hello',
      contentType: 'notebook',
      notebookContent: expect.stringContaining('"nbformat":4'),
      sourceFileName: 'hello.ipynb',
    },
  ]);
  expect(records.filter((record) => record.deleted)).toEqual([
    {
      formatVersion: 1,
      id: 'ee1c84e2-57c3-4a11-b3f0-a84939b9cf02',
      revision: 3,
      deleted: true,
    },
  ]);
}
