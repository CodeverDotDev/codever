/*
 * Reads and writes the files of a vault. It sees only encrypted data and has
 * no key. What the files contain is defined in src/core.
 *
 *   vault.json          vault ID and, if set up, passphrase and recovery key
 *   device.json         this computer's copy of the vault key
 *   notes/<id>.json     one file per note
 *   drafts/<id>.json    unsaved changes of a note
 *   backup.json         date of the last backup
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import type { BackupStatus } from '../core/backup-status';
import { parseBackupStatus } from '../core/backup-status';
import type { DeviceFile } from '../core/device-key';
import { parseDeviceFile } from '../core/device-key';
import type { DraftRecord } from '../core/draft-record';
import { parseDraftRecord } from '../core/draft-record';
import type { VaultErrorCode } from '../core/errors';
import { VaultError } from '../core/errors';
import { isUuid } from '../core/json';
import type { VaultHeader } from '../core/keys';
import { parseVaultHeader } from '../core/keys';
import type { NoteRecord } from '../core/note-record';
import { parseNoteRecord } from '../core/note-record';
import {
  removeTemporaryFiles,
  syncFolder,
  writeFileAtomically,
  writeNewFile,
} from './atomic-file';

const HEADER = 'vault.json';
const DEVICE = 'device.json';
const BACKUP = 'backup.json';
const NOTES = 'notes';
const DRAFTS = 'drafts';
/** The system limits how many files an app may have open at a time. */
const FILES_AT_ONCE = 16;

export interface Records<T> {
  records: T[];
  /** Files that cannot be used. They stay as they are. */
  unreadable: { id: string; code: VaultErrorCode }[];
}

/** Returns undefined if the file does not exist. Other errors are real. */
async function readIfExists(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}

/** 0o700: only the user's own account may look into the folder. */
const createFolder = async (folder: string): Promise<void> => {
  await mkdir(folder, { recursive: true, mode: 0o700 });
};

/** Runs the task for all items, a few at a time. Changes the list. */
async function forEach<T>(
  items: T[],
  task: (item: T) => Promise<void>
): Promise<void> {
  // Several workers take the next item from the same list until it is empty.
  const work = async (): Promise<void> => {
    for (let item = items.pop(); item !== undefined; item = items.pop()) {
      await task(item);
    }
  };
  await Promise.all(Array.from({ length: FILES_AT_ONCE }, work));
}

const writeJson = (file: string, value: unknown): Promise<void> =>
  writeFileAtomically(file, `${JSON.stringify(value, null, 2)}\n`);

/**
 * An open vault folder. The constructor is private, so there is no way to
 * write into a folder that create() or open() has not checked.
 */
export class VaultStore {
  private constructor(private readonly folder: string) {}

  static async exists(folder: string): Promise<boolean> {
    return (await readIfExists(path.join(folder, HEADER))) !== undefined;
  }

  /**
   * Creates the files of a new vault. vault.json comes last, because it is
   * what makes the folder a vault. If the app stops before that, the next
   * start simply creates the vault again.
   */
  static async create(
    folder: string,
    header: VaultHeader,
    device: DeviceFile
  ): Promise<VaultStore> {
    if (await VaultStore.exists(folder)) {
      throw new VaultError('vault-exists');
    }
    await createFolder(path.join(folder, NOTES));
    await createFolder(path.join(folder, DRAFTS));
    // Notes or drafts without vault.json mean that it got lost. Going on would
    // replace device.json, perhaps the last copy of their key.
    for (const name of [NOTES, DRAFTS]) {
      const names = await readdir(path.join(folder, name));
      if (names.some((file) => file.endsWith('.json'))) {
        throw new VaultError('damaged');
      }
    }
    const store = new VaultStore(folder);
    await store.writeDevice(device);
    await store.writeHeader(header);
    return store;
  }

  /** Opens an existing folder. Changes nothing if its format is newer. */
  static async open(
    folder: string
  ): Promise<{ store: VaultStore; header: VaultHeader }> {
    const header = await VaultStore.readHeader(folder);
    for (const name of ['', NOTES, DRAFTS]) {
      await createFolder(path.join(folder, name));
      await removeTemporaryFiles(path.join(folder, name));
    }
    return { store: new VaultStore(folder), header };
  }

  /** Reads vault.json and changes nothing, unlike open(). */
  static async readHeader(folder: string): Promise<VaultHeader> {
    const text = await readIfExists(path.join(folder, HEADER));
    if (text === undefined) {
      throw new VaultError('vault-missing');
    }
    return parseVaultHeader(text);
  }

  writeHeader(header: VaultHeader): Promise<void> {
    return VaultStore.writeHeader(this.folder, header);
  }

  /** For a vault that a restore has replaced, like writeDevice() below. */
  static writeHeader(folder: string, header: VaultHeader): Promise<void> {
    return writeJson(path.join(folder, HEADER), header);
  }

  /** Returns undefined if there is no such file. */
  readDevice(): Promise<DeviceFile | undefined> {
    return VaultStore.readDevice(this.folder);
  }

  /** Also for a folder whose vault cannot be opened. */
  static async readDevice(folder: string): Promise<DeviceFile | undefined> {
    const text = await readIfExists(path.join(folder, DEVICE));
    return text === undefined ? undefined : parseDeviceFile(text);
  }

  writeDevice(device: DeviceFile): Promise<void> {
    return VaultStore.writeDevice(this.folder, device);
  }

  static writeDevice(folder: string, device: DeviceFile): Promise<void> {
    return writeJson(path.join(folder, DEVICE), device);
  }

  /** Returns undefined if there is no such file. */
  async readBackupStatus(): Promise<BackupStatus | undefined> {
    const text = await readIfExists(path.join(this.folder, BACKUP));
    return text === undefined ? undefined : parseBackupStatus(text);
  }

  writeBackupStatus(status: BackupStatus): Promise<void> {
    return writeJson(path.join(this.folder, BACKUP), status);
  }

  readNotes(): Promise<Records<NoteRecord>> {
    return this.readAll(NOTES, parseNoteRecord);
  }

  readDrafts(): Promise<Records<DraftRecord>> {
    return this.readAll(DRAFTS, parseDraftRecord);
  }

  /** Reads a whole folder. A file that cannot be used does not stop others. */
  private async readAll<T>(
    folder: string,
    parse: (text: string, id: string) => T
  ): Promise<Records<T>> {
    const result: Records<T> = { records: [], unreadable: [] };
    const ids = (await readdir(path.join(this.folder, folder)))
      .filter((name) => name.endsWith('.json'))
      .map((name) => path.basename(name, '.json'))
      // Skips files that are not from the app.
      .filter(isUuid);
    await forEach(ids, async (id) => {
      try {
        const text = await readFile(this.filePath(folder, id), 'utf8');
        result.records.push(parse(text, id));
      } catch (error) {
        const code =
          error instanceof VaultError ? error.code : 'file-unreadable';
        result.unreadable.push({ id, code });
      }
    });
    return result;
  }

  /** Reads one note. Returns undefined if there is no such file. */
  async readNote(id: string): Promise<NoteRecord | undefined> {
    const text = await readIfExists(this.filePath(NOTES, id));
    return text === undefined ? undefined : parseNoteRecord(text, id);
  }

  /**
   * Saves a note, or replaces it with the marker of a deleted note. Nothing of
   * the old text is left in the file then.
   */
  writeNote(record: NoteRecord): Promise<void> {
    return writeJson(this.filePath(NOTES, record.id), record);
  }

  /**
   * Fills a new vault, for restoring a backup. Nobody uses the folder yet, so
   * a crash can only leave an unfinished vault that is thrown away. That is
   * why the folder is synced once here and not after every note, which makes
   * this twice as fast.
   */
  async writeNewNotes(records: NoteRecord[]): Promise<void> {
    await forEach([...records], (record) =>
      writeNewFile(
        this.filePath(NOTES, record.id),
        `${JSON.stringify(record, null, 2)}\n`,
        { sync: true }
      )
    );
    await syncFolder(path.join(this.folder, NOTES));
  }

  /** Reads one draft. Returns undefined if there is no such file. */
  async readDraft(id: string): Promise<DraftRecord | undefined> {
    const text = await readIfExists(this.filePath(DRAFTS, id));
    return text === undefined ? undefined : parseDraftRecord(text, id);
  }

  writeDraft(record: DraftRecord): Promise<void> {
    return writeJson(this.filePath(DRAFTS, record.id), record);
  }

  /** Does nothing if there is no such draft. */
  removeDraft(id: string): Promise<void> {
    return rm(this.filePath(DRAFTS, id), { force: true });
  }

  /**
   * Keeps a draft that cannot be read, but frees its name for a new one. With
   * the longer name, the app no longer reads the file. Someone could still
   * repair it, or open it with a newer version of the app.
   */
  setDraftAside(id: string): Promise<void> {
    const file = this.filePath(DRAFTS, id);
    return rename(
      file,
      file.replace(/\.json$/, `.unreadable-${randomUUID()}.json`)
    );
  }

  /** The ID becomes part of a path, so it must not contain "../". */
  private filePath(folder: string, id: string): string {
    if (!isUuid(id)) {
      throw new Error('Invalid note ID');
    }
    return path.join(this.folder, folder, `${id}.json`);
  }
}
