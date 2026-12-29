import { beforeAll, expect, it } from 'vitest';
import type { Backup } from './backup';
import { checkBackup } from './backup';
import { encrypt, prepareEncryption } from './encryption';
import type { VaultHeader } from './keys';
import { createUuid, createVaultHeader, createVaultKey } from './keys';
import type { NoteBody } from './note';
import { encryptNote } from './note-record';

// Backups that someone made with a vault key of their own. The other cases use
// real files, in src/main/vault-backup.test.ts.
const DATE = '2026-12-28T10:00:00.000Z';
let header: VaultHeader;
let vaultKey: Uint8Array;

beforeAll(async () => {
  await prepareEncryption();
  header = createVaultHeader();
  vaultKey = createVaultKey();
});

const encryptContents = (text: string) =>
  encrypt(vaultKey, text, ['codever-vault/backup', 1, header.vaultId]);

function backupWith(body: object): Backup {
  const record = encryptNote(
    vaultKey,
    header.vaultId,
    { id: createUuid(), revision: 1 },
    {
      meta: { title: 'Title', tags: [], createdAt: DATE, updatedAt: DATE },
      body: { content: 'a', contentType: 'markdown', ...body } as NoteBody,
    }
  );
  const notes = [{ id: record.id, revision: 1, deleted: false }];
  const contents = encryptContents(JSON.stringify({ createdAt: DATE, notes }));
  return { header, records: [record], contents };
}

it.each([
  'not JSON',
  'null',
  '{"notes":[]}',
  '{"createdAt":"yesterday","notes":[]}',
  `{"createdAt":"${DATE}"}`,
  `{"createdAt":"${DATE}","notes":[],"skipped":"1"}`,
  `{"createdAt":"${DATE}","notes":[],"skipped":-1}`,
])('is damaged if the list contains %s', (text) => {
  const backup = { header, records: [], contents: encryptContents(text) };
  expect(() => checkBackup(backup, vaultKey)).toThrow('damaged');
});

it('is damaged if a note has an unknown type', () => {
  const backup = backupWith({ contentType: 'evil' });
  expect(() => checkBackup(backup, vaultKey)).toThrow('damaged');
});

it('accepts a note above the limits, so that it is not lost', () => {
  const backup = backupWith({ content: 'a'.repeat(150_000) });
  expect(checkBackup(backup, vaultKey)).toMatchObject({ notes: 1 });
});
