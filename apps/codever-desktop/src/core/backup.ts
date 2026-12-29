/*
 * A backup: the whole vault in one file that works on any computer.
 *
 * The notes are copied as they are, still encrypted. Together with the content
 * of vault.json, the passphrase or recovery key can open them anywhere. This
 * computer's own copy of the key (device.json) is left out, because only this
 * computer could use it.
 *
 * The file has one JSON object per line ("JSON Lines"):
 *
 *   {"formatVersion":1,"type":"codever-vault-backup","vault":{...}}
 *   {"formatVersion":1,"id":"...","revision":3,...}     one line per note
 *   {"formatVersion":1,"contents":"<encrypted>"}
 *
 * So it can be written and read line by line. One big JSON text could become
 * longer than the longest text JavaScript allows.
 */
import { decrypt, encrypt } from './encryption';
import { VaultError } from './errors';
import { FORMAT_VERSION, isObject, parseVersioned } from './json';
import type { VaultHeader } from './keys';
import { parseVaultHeader } from './keys';
import type { BackupSummary } from './note';
import type { NoteRecord } from './note-record';
import {
  decryptBody,
  decryptMeta,
  isDate,
  parsePart,
  toNoteRecord,
} from './note-record';

const TYPE = 'codever-vault-backup';

/** A backup that was read, but not opened. */
export interface Backup {
  header: VaultHeader;
  records: NoteRecord[];
  /** The encrypted list. */
  contents: string;
}

/**
 * What the last line contains. Each note protects only itself: if someone
 * removed one, or replaced it with an old version, the others would not show
 * it. This list does, because only someone with the vault key can create it.
 */
interface Contents {
  createdAt: string;
  notes: { id: string; revision: number; deleted: boolean }[];
  /** Damaged notes that were left out. Older backups do not have this. */
  skipped?: number;
}

// The entries of `notes` are compared with the records, which checks them.
const isContents = (value: unknown): value is Contents =>
  isObject(value) &&
  isDate(value.createdAt) &&
  Array.isArray(value.notes) &&
  (value.skipped === undefined ||
    (Number.isSafeInteger(value.skipped) && (value.skipped as number) >= 0));

const listNotes = (records: NoteRecord[]): Contents['notes'] =>
  records.map(({ id, revision, deleted }) => ({ id, revision, deleted }));

const contentsContext = ({ formatVersion, vaultId }: VaultHeader) => [
  'codever-vault/backup',
  formatVersion,
  vaultId,
];

/**
 * The lines of a backup file.
 *
 * The key is used only while this function runs. The lines it returns are all
 * encrypted, so writing them can go on after the vault has locked.
 */
export function createBackupLines(
  header: VaultHeader,
  vaultKey: Uint8Array,
  records: NoteRecord[],
  { createdAt, skipped }: { createdAt: string; skipped: number }
): Iterable<string> {
  const line = (value: object) => `${JSON.stringify(value)}\n`;
  const contents: Contents = {
    createdAt,
    notes: listNotes(records),
    skipped,
  };
  const lastLine = line({
    formatVersion: FORMAT_VERSION,
    contents: encrypt(
      vaultKey,
      JSON.stringify(contents),
      contentsContext(header)
    ),
  });
  // "function*" is a generator: it creates the next line only when the caller
  // asks for it, here after writing the one before.
  return (function* () {
    yield line({ formatVersion: FORMAT_VERSION, type: TYPE, vault: header });
    for (const record of records) {
      yield line(record);
    }
    yield lastLine;
  })();
}

/** Reads a backup file. Notices one that is incomplete or something else. */
export async function parseBackup(
  lines: AsyncIterable<string>
): Promise<Backup> {
  let header: VaultHeader | undefined;
  let contents: string | undefined;
  const records: NoteRecord[] = [];
  for await (const line of lines) {
    const value = parseVersioned(line);
    if (!header) {
      if (value.type !== TYPE || !isObject(value.vault)) {
        throw new VaultError('damaged');
      }
      header = parseVaultHeader(JSON.stringify(value.vault));
    } else if (contents !== undefined) {
      // Nothing can follow the last line.
      throw new VaultError('damaged');
    } else if (typeof value.contents === 'string') {
      contents = value.contents;
    } else {
      records.push(toNoteRecord(value));
    }
  }
  if (!header || contents === undefined) {
    throw new VaultError('damaged');
  }
  return { header, records, contents };
}

/**
 * Checks a whole backup: the list is authentic, the notes are exactly those in
 * it, and each of them can be decrypted. Fails with "damaged" otherwise.
 */
export function checkBackup(
  { header, records, contents }: Backup,
  vaultKey: Uint8Array
): BackupSummary {
  const {
    createdAt,
    notes,
    skipped = 0,
  } = parsePart(
    decrypt(vaultKey, contents, contentsContext(header)),
    isContents
  );
  if (JSON.stringify(notes) !== JSON.stringify(listNotes(records))) {
    throw new VaultError('damaged');
  }
  const saved = records.filter((record) => !record.deleted);
  for (const record of saved) {
    decryptMeta(vaultKey, header.vaultId, record);
    decryptBody(vaultKey, header.vaultId, record);
  }
  return { createdAt, notes: saved.length, skipped };
}
