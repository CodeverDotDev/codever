/*
 * The vault while the app runs. This is the only place that holds the vault
 * key, and it decides what is allowed in which state:
 *
 *                      +--> open <-----------+----------------+
 *   start --+----------+                     | passphrase     | new passphrase
 *           +--> locked, or key missing -----+                |
 *           |                                +--> recovery key: new-passphrase
 *           +--> failed
 *
 * It knows nothing about Electron. The key store and the clock are passed in,
 * so the unit tests can run it with fakes.
 */
import sodium from 'libsodium-wrappers-sumo';
import type { Backup } from '../core/backup';
import { checkBackup, createBackupLines } from '../core/backup';
import type { BackupStatus } from '../core/backup-status';
import {
  dismissReminder,
  isBackupDue,
  statusAfterBackup,
} from '../core/backup-status';
import type { DeviceFile, KeyStore } from '../core/device-key';
import {
  createDeviceFile,
  createLockedDeviceFile,
  openWithDeviceFile,
} from '../core/device-key';
import type { Draft } from '../core/draft-record';
import { decryptDraft, encryptDraft } from '../core/draft-record';
import { prepareEncryption, wipe } from '../core/encryption';
import { VaultError } from '../core/errors';
import type { VaultHeader } from '../core/keys';
import {
  checkNewPassphrase,
  createUuid,
  createVaultHeader,
  createVaultKey,
  openWithPassphrase,
  openWithRecoveryKey,
  setPassphrase,
  setRecoveryKey,
} from '../core/keys';
import type { LockPeriod } from '../core/limits';
import { DEFAULT_LOCK_PERIOD } from '../core/limits';
import type { BackupSummary, NoteInput } from '../core/note';
import type { NoteRecord, SavedNoteRecord } from '../core/note-record';
import {
  createDeletedRecord,
  decryptBody,
  decryptMeta,
  encryptNote,
} from '../core/note-record';
import {
  createRecoveryKey,
  isRecoveryKeyGroup,
  RECOVERY_KEY_GROUPS,
} from '../core/recovery-key';
import type { NoteFilter } from '../core/search';
import { SearchIndex } from '../core/search';
import type {
  BackupInfo,
  CopyResult,
  Credential,
  DraftList,
  NewRecoveryKey,
  NoteDetails,
  NoteList,
  VaultState,
} from '../preload/api';
import { writeFileAtomically } from './atomic-file';
import { readBackupFile } from './backup-file';
import type { DraftAnswer } from './draft-request';
import { writeExport } from './export-folder';
import {
  exists,
  findPreviousVaults,
  finishRestore,
  refuseNewerVault,
  replaceVaultFolder,
} from './restore-folder';
import { VaultStore } from './vault-store';

export interface SessionOptions {
  folder: string;
  keyStore: KeyStore;
  now?: () => Date;
  /** Called after every change of the state. */
  onChange?: (state: VaultState) => void;
  /**
   * Called when an open vault starts to lock. The page must forget its notes at
   * once. Without an answer from saveDrafts(), it may hang.
   */
  onLock?: (answer: DraftAnswer) => void;
  /**
   * Asks the page to save its latest changes as a draft. Called before an open
   * vault locks or closes, and must finish even if the page does not answer.
   */
  saveDrafts?: () => Promise<DraftAnswer>;
  /** Called when the vault had to lock before a draft was surely saved. */
  onDraftLost?: (answer: 'failed' | 'no-answer') => void;
  /** Called when an export was given up because the vault had to lock. */
  onExportStopped?: () => void;
}

/** A recovery key that the user has not confirmed yet. */
interface Pending extends NewRecoveryKey {
  /** What vault.json will contain once it is confirmed. */
  header: VaultHeader;
}

/** A backup that the user wants to restore. */
interface Restore {
  backup: Backup;
  /** Set once the backup was opened and checked completely. */
  checked?: {
    vaultKey: Uint8Array;
    recovering: boolean;
    summary: BackupSummary;
  };
}

interface OpenVault {
  store: VaultStore;
  header: VaultHeader;
  /** The settings of this computer. Undefined if the file is not usable. */
  device: DeviceFile | undefined;
  /** The file was not usable, so `device` is an assumption, not yet saved. */
  settingsLost?: boolean;
}

/** What is kept in memory of all notes while the vault is open. */
interface LoadedNotes {
  index: SearchIndex;
  unreadable: NoteList['unreadable'];
}

export class VaultSession {
  private vault?: OpenVault;
  private vaultKey?: Uint8Array;
  private pending?: Pending;
  private notes?: LoadedNotes;
  private restore?: Restore;
  /** The page is gone already, but the key is still needed by a task. */
  private isLocking = false;
  private state: VaultState = { kind: 'failed', code: 'vault-closed' };
  private lastTask: Promise<unknown> = Promise.resolve();
  /** Backups and exports that are still being written. */
  private readonly copies = new Set<Promise<unknown>>();
  /** How many of them are exports. */
  private exports = 0;

  constructor(private readonly options: SessionOptions) {}

  /**
   * Runs one task after the other. Each of them waits for files or the
   * Keychain in between, and without this, the vault could lock and wipe its
   * key in the middle of saving a note.
   */
  private run<T>(task: () => Promise<T> | T): Promise<T> {
    const result = this.lastTask.then(task);
    // The next task runs even if this one fails.
    this.lastTask = result.catch(() => undefined);
    return result;
  }

  /**
   * Runs the part of a backup or export that writes to a place the user chose.
   *
   * That can be a slow or disconnected network drive. Inside run(), locking
   * would wait for it, and the notes would stay readable all the time. So this
   * runs beside the other tasks, and must expect that the vault locks.
   */
  private async writeCopy<T>(write: () => Promise<T>): Promise<T> {
    const copy = write();
    this.copies.add(copy);
    try {
      return await copy;
    } finally {
      this.copies.delete(copy);
    }
  }

  private setState(state: VaultState): VaultState {
    this.state = state;
    this.options.onChange?.(state);
    return state;
  }

  // --- Opening and locking ---

  /** Creates the vault on the first start, and opens it on later ones. */
  start(): Promise<VaultState> {
    return this.run(async () => {
      if (this.vaultKey) {
        return this.state;
      }
      try {
        await prepareEncryption();
        // First of all, since even cleaning up would change a newer vault.
        await refuseNewerVault(this.options.folder);
        await finishRestore(this.options.folder);
        return (await VaultStore.exists(this.options.folder))
          ? await this.openExisting()
          : await this.createNew();
      } catch (error) {
        const code =
          error instanceof VaultError ? error.code : 'file-unreadable';
        return this.setState({ kind: 'failed', code });
      }
    });
  }

  getState(): Promise<VaultState> {
    return this.run(() => this.state);
  }

  private async createNew(): Promise<VaultState> {
    const header = createVaultHeader();
    const vaultKey = createVaultKey();
    try {
      // Comes first: without a key store, this fails and no file is written.
      const device = await createDeviceFile(
        this.options.keyStore,
        header.vaultId,
        vaultKey
      );
      const store = await VaultStore.create(
        this.options.folder,
        header,
        device
      );
      this.vault = { store, header, device };
    } catch (error) {
      wipe(vaultKey);
      throw error;
    }
    this.vaultKey = vaultKey;
    return this.showOpen();
  }

  private async openExisting(): Promise<VaultState> {
    const { store, header } = await VaultStore.open(this.options.folder);
    let device: DeviceFile | undefined;
    try {
      device = await store.readDevice();
    } catch (error) {
      if (error instanceof VaultError && error.code === 'newer-format') {
        throw error;
      }
      // Anything else only means that this computer's key is not usable.
    }
    if (!device && (header.passphrase || header.recoveryKey)) {
      // The setting of the app lock is lost with the file. Taking it as "off"
      // would save the key in the Keychain again after the next unlock, and the
      // lock would be gone without anyone having turned it off.
      this.vault = {
        store,
        header,
        device: createLockedDeviceFile(),
        settingsLost: true,
      };
      return this.setState({ kind: 'locked', settingsLost: true });
    }
    this.vault = { store, header, device };
    // Checked before the key, so that a key left in the file has no effect.
    if (device?.appLock) {
      return this.setState({ kind: 'locked' });
    }
    try {
      const { vaultKey, outdated } = await openWithDeviceFile(
        this.options.keyStore,
        header.vaultId,
        device
      );
      this.vaultKey = vaultKey;
      if (outdated) {
        // If this fails, the old copy still works, and the next start tries
        // again.
        await this.saveDeviceKey().catch(() => undefined);
      }
      return this.showOpen();
    } catch {
      return this.setState({
        kind: 'key-missing',
        canUnlock: !!(header.passphrase || header.recoveryKey),
      });
    }
  }

  unlock(credential: Credential): Promise<VaultState> {
    return this.run(async () => {
      const { kind } = this.state;
      if (!this.vault || (kind !== 'locked' && kind !== 'key-missing')) {
        return this.state;
      }
      if ('recoveryKey' in credential) {
        this.vaultKey = openWithRecoveryKey(
          this.vault.header,
          credential.recoveryKey
        );
        // Whoever uses the recovery key has lost the passphrase. The state
        // stays "not open" until there is a new one.
        return this.showNewPassphrase();
      }
      this.vaultKey = openWithPassphrase(
        this.vault.header,
        credential.passphrase
      );
      return this.finishUnlock();
    });
  }

  /** Repairs this computer's copy of the key, unless the app lock is on. */
  private async finishUnlock(): Promise<VaultState> {
    let saved = true;
    if (this.vault?.settingsLost && this.vault.device) {
      // Replaces a damaged file, which may still contain the key. If this
      // fails, the next start assumes the same again.
      await this.saveDevice(this.vault.device).catch(() => undefined);
    }
    if (!this.vault?.device?.appLock) {
      // The vault is open either way. Without the copy, the next start asks
      // for the passphrase again.
      saved = await this.saveDeviceKey().then(
        () => true,
        () => false
      );
    }
    return this.showOpen(!saved);
  }

  /**
   * Locks the vault if the app lock is on. Without it, locking would be only a
   * screen in front of a vault that opens by itself.
   */
  async lock(): Promise<VaultState> {
    const answer = this.vault?.device?.appLock
      ? await this.saveDrafts()
      : 'saved';
    // Before run(), which waits for the tasks that have started. One of them may
    // be a question of macOS about the Keychain that nobody answers, and the
    // notes must not stay on the screen until then.
    if (this.vault?.device?.appLock && this.vaultKey && !this.isLocking) {
      this.isLocking = true;
      this.options.onLock?.(answer);
    }
    return this.run(() => {
      this.isLocking = false;
      if (!this.vault?.device?.appLock) {
        return this.state;
      }
      // Also while the vault is locked: a checked backup has a key as well.
      this.forgetRestore();
      if (!this.vaultKey) {
        return this.state;
      }
      this.forgetKey();
      const state = this.setState({ kind: 'locked' });
      // Locking cannot wait for a disk that does not work: whoever walks up to
      // the computer could read the notes until then.
      if (answer !== 'saved') {
        this.options.onDraftLost?.(answer);
      }
      return state;
    });
  }

  /**
   * For quitting. Afterwards, nothing in here can read the vault. Call
   * saveDrafts() first, so that the user can still go back if it fails.
   */
  async close(): Promise<void> {
    await this.run(() => {
      this.forgetKey();
      this.vault = undefined;
      this.setState({ kind: 'failed', code: 'vault-closed' });
    });
    // Without the key, a backup can still be finished, and an export stops and
    // deletes its files. main.ts does not wait for this forever.
    await Promise.allSettled(this.copies);
  }

  /**
   * Asks the page to save its latest changes.
   *
   * Must not be called inside run(): the draft from the page is a task as well,
   * and would wait for the one that is waiting for it.
   */
  async saveDrafts(): Promise<DraftAnswer> {
    return this.state.kind === 'open' && this.options.saveDrafts
      ? this.options.saveDrafts()
      : 'saved';
  }

  private forgetKey(): void {
    if (this.vaultKey) {
      wipe(this.vaultKey);
    }
    this.vaultKey = undefined;
    this.pending = undefined;
    // The readable text of all notes. JavaScript cannot overwrite texts, but
    // without a reference to them, their memory is freed.
    this.notes = undefined;
    this.forgetRestore();
  }

  private forgetRestore(): void {
    if (this.restore?.checked) {
      wipe(this.restore.checked.vaultKey);
    }
    this.restore = undefined;
  }

  private showNewPassphrase(): VaultState {
    return this.setState({
      kind: 'new-passphrase',
      lockAfterMinutes:
        this.vault?.device?.lockAfterMinutes ?? DEFAULT_LOCK_PERIOD,
    });
  }

  private showOpen(keyNotSaved = false): VaultState {
    const { header, device } = this.vault!;
    return this.setState({
      kind: 'open',
      hasPassphrase: !!header.passphrase,
      appLock: !!device?.appLock,
      lockAfterMinutes: device?.lockAfterMinutes ?? DEFAULT_LOCK_PERIOD,
      keyNotSaved,
    });
  }

  /** Everything that works with the open vault starts with this check. */
  private requireOpen(): OpenVault & { vaultKey: Uint8Array } {
    if (this.state.kind !== 'open' || !this.vault || !this.vaultKey) {
      throw new VaultError('vault-closed');
    }
    return { ...this.vault, vaultKey: this.vaultKey };
  }

  // --- Passphrase and recovery key ---

  /** First step of the setup. Nothing is saved before the second one. */
  beginSetup(passphrase: string): Promise<NewRecoveryKey> {
    return this.run(() => {
      const { header, vaultKey } = this.requireOpen();
      if (header.passphrase) {
        // Would be a way around the current passphrase.
        throw new VaultError('invalid-input');
      }
      checkNewPassphrase(passphrase);
      return this.offerRecoveryKey(setPassphrase(header, vaultKey, passphrase));
    });
  }

  /** First step of replacing the recovery key. The old one stays valid. */
  beginRecoveryKey(currentPassphrase?: string): Promise<NewRecoveryKey> {
    return this.run(() => {
      const { header } = this.requireOpen();
      if (!header.passphrase) {
        throw new VaultError('setup-needed');
      }
      this.checkCurrentPassphrase(currentPassphrase);
      return this.offerRecoveryKey(header);
    });
  }

  private offerRecoveryKey(header: VaultHeader): NewRecoveryKey {
    const recoveryKey = createRecoveryKey();
    const requestedGroup = 1 + sodium.randombytes_uniform(RECOVERY_KEY_GROUPS);
    this.pending = {
      header: setRecoveryKey(header, this.vaultKey!, recoveryKey),
      recoveryKey,
      requestedGroup,
    };
    return { recoveryKey, requestedGroup };
  }

  /** The new recovery key, for copying and saving it before it is confirmed. */
  pendingRecoveryKey(): string {
    if (!this.pending) {
      throw new VaultError('setup-missing');
    }
    return this.pending.recoveryKey;
  }

  /** Second step: shows that the user has the key, and makes it valid. */
  confirmRecoveryKey(group: string): Promise<VaultState> {
    return this.run(async () => {
      this.requireOpen();
      if (!this.pending) {
        throw new VaultError('setup-missing');
      }
      const { header, recoveryKey, requestedGroup } = this.pending;
      if (!isRecoveryKeyGroup(recoveryKey, requestedGroup, group)) {
        throw new VaultError('wrong-recovery-key-part');
      }
      await this.saveHeader(header);
      return this.showOpen();
    });
  }

  cancelRecoveryKey(): Promise<VaultState> {
    return this.run(() => {
      this.pending = undefined;
      return this.state;
    });
  }

  /** Also the last step after opening the vault with the recovery key. */
  changePassphrase(
    passphrase: string,
    currentPassphrase?: string
  ): Promise<VaultState> {
    return this.run(async () => {
      const recovering = this.state.kind === 'new-passphrase';
      if (!recovering) {
        const { header } = this.requireOpen();
        if (!header.passphrase) {
          throw new VaultError('setup-needed');
        }
      }
      checkNewPassphrase(passphrase);
      if (!recovering) {
        this.checkCurrentPassphrase(currentPassphrase);
      }
      const header = setPassphrase(
        this.vault!.header,
        this.vaultKey!,
        passphrase
      );
      await this.saveHeader(header);
      return recovering ? this.finishUnlock() : this.showOpen();
    });
  }

  /**
   * With the app lock off, whoever uses the computer can read the notes
   * anyway, and a forgotten passphrase can be replaced.
   */
  private checkCurrentPassphrase(passphrase = ''): void {
    if (this.vault!.device?.appLock) {
      this.verifyPassphrase(passphrase);
    }
  }

  private verifyPassphrase(passphrase: string): void {
    wipe(openWithPassphrase(this.vault!.header, passphrase));
  }

  private async saveHeader(header: VaultHeader): Promise<void> {
    await this.vault!.store.writeHeader(header);
    this.vault!.header = header;
    // It was made from the old header, and would bring that back.
    this.pending = undefined;
  }

  // --- App lock ---

  /**
   * Asked before the user confirms the app lock, which turnOnAppLock() then
   * checks again. Returns how many replaced vaults will still open without a
   * passphrase, see findOldKeys().
   */
  checkAppLock(passphrase: string): Promise<number> {
    return this.run(async () => {
      const { header } = this.requireOpen();
      if (!header.passphrase || !header.recoveryKey) {
        throw new VaultError('setup-needed');
      }
      this.verifyPassphrase(passphrase);
      return (await this.findOldKeys(header)).others;
    });
  }

  /**
   * Deletes this computer's copy of the key, so that the Keychain alone can no
   * longer open the vault. The vault stays open for now.
   *
   * The passphrase is checked first. The user may have set it up months ago for
   * a backup, and would otherwise notice only at the next start that they
   * forgot it.
   */
  turnOnAppLock(passphrase: string): Promise<VaultState> {
    return this.run(async () => {
      const { header, device } = this.requireOpen();
      if (!header.passphrase || !header.recoveryKey) {
        throw new VaultError('setup-needed');
      }
      this.verifyPassphrase(passphrase);
      await this.removeOldDeviceKeys(header);
      await this.saveDevice({
        ...createLockedDeviceFile(),
        lockAfterMinutes: device?.lockAfterMinutes,
      });
      return this.showOpen();
    });
  }

  /**
   * A restore keeps the replaced vault, with its copy of the key. If that is an
   * older state of the same vault, it has the same key: copying its device.json
   * back would open this vault without the passphrase.
   *
   * `others` counts replaced vaults with a key of their own. That key may be
   * the only way to open them, so the app must not delete it.
   */
  private async findOldKeys(
    header: VaultHeader
  ): Promise<{ own: string[]; others: number }> {
    const own: string[] = [];
    let others = 0;
    for (const folder of await this.previousVaults()) {
      const old = await VaultStore.readHeader(folder).catch(() => undefined);
      const device = await VaultStore.readDevice(folder).catch(() => undefined);
      // vault.json can be damaged, which may be why it was replaced. Then only
      // the key itself shows which vault it belongs to.
      const isOwn =
        old?.vaultId === header.vaultId ||
        (await openWithDeviceFile(
          this.options.keyStore,
          header.vaultId,
          device
        ).then(
          ({ vaultKey }) => {
            wipe(vaultKey);
            return true;
          },
          () => false
        ));
      if (isOwn) {
        own.push(folder);
      } else if (device?.vaultKey) {
        others += 1;
      }
    }
    return { own, others };
  }

  /** The old vaults stay usable, with the passphrase they had then. */
  private async removeOldDeviceKeys(header: VaultHeader): Promise<void> {
    for (const folder of (await this.findOldKeys(header)).own) {
      const old = await VaultStore.readHeader(folder).catch(() => undefined);
      if (old?.vaultId === header.vaultId && !old.passphrase) {
        // From before the setup. It has the same key, so the passphrase and
        // recovery key of today can open it as well. Comes first, or a crash
        // would leave a vault that nothing opens.
        await VaultStore.writeHeader(folder, header);
      }
      await VaultStore.writeDevice(folder, createLockedDeviceFile());
    }
  }

  turnOffAppLock(passphrase: string): Promise<VaultState> {
    return this.run(async () => {
      if (!this.requireOpen().device?.appLock) {
        return this.state;
      }
      this.verifyPassphrase(passphrase);
      await this.saveDeviceKey();
      return this.showOpen();
    });
  }

  setLockPeriod(minutes: LockPeriod): Promise<VaultState> {
    return this.run(async () => {
      const { device } = this.requireOpen();
      if (!device?.appLock) {
        throw new VaultError('invalid-input');
      }
      await this.saveDevice({ ...device, lockAfterMinutes: minutes });
      return this.showOpen();
    });
  }

  /** Saves a copy of the vault key that the Keychain protects. */
  private async saveDeviceKey(): Promise<void> {
    const { header, device } = this.vault!;
    await this.saveDevice({
      ...(await createDeviceFile(
        this.options.keyStore,
        header.vaultId,
        this.vaultKey!
      )),
      lockAfterMinutes: device?.lockAfterMinutes,
    });
  }

  private async saveDevice(device: DeviceFile): Promise<void> {
    await this.vault!.store.writeDevice(device);
    this.vault!.device = device;
    this.vault!.settingsLost = false;
  }

  // --- Notes ---

  /**
   * Decrypts all notes once and keeps their titles, tags and searchable text.
   * This also finds every damaged note.
   */
  private async loadNotes(): Promise<LoadedNotes> {
    const { store, header, vaultKey } = this.requireOpen();
    if (this.notes) {
      return this.notes;
    }
    const { records, unreadable } = await store.readNotes();
    const index = new SearchIndex();
    for (const record of records) {
      if (record.deleted) {
        continue;
      }
      try {
        index.set(
          record.id,
          decryptMeta(vaultKey, header.vaultId, record),
          decryptBody(vaultKey, header.vaultId, record)
        );
      } catch {
        unreadable.push({ id: record.id, code: 'damaged' });
      }
    }
    this.notes = { index, unreadable };
    return this.notes;
  }

  /** The notes that match, newest first. Without a filter, all of them. */
  listNotes(filter?: NoteFilter): Promise<NoteList> {
    return this.run(async () => {
      const { index, unreadable } = await this.loadNotes();
      return { notes: index.find(filter), tags: index.tags(), unreadable };
    });
  }

  getNote(id: string): Promise<NoteDetails> {
    return this.run(async () => {
      const record = await this.requireOpen().store.readNote(id);
      if (!record || record.deleted) {
        throw new VaultError('note-missing');
      }
      return this.decryptRecord(record);
    });
  }

  /**
   * Finds what a change is based on. An ID without a note is fine only if it
   * belongs to the draft of a new note.
   */
  private async readForChange(id: string): Promise<NoteRecord | undefined> {
    const { store } = this.requireOpen();
    const record = await store.readNote(id);
    // A draft that cannot be read is one as well. Refusing to save because of
    // it would cost the new text, too.
    const hasDraft = () =>
      store.readDraft(id).then(
        (draft) => draft !== undefined,
        () => true
      );
    if (record?.deleted || (!record && !(await hasDraft()))) {
      throw new VaultError('note-missing');
    }
    return record;
  }

  /** Creates a note, or replaces the one with the same ID. */
  saveNote(input: NoteInput): Promise<string> {
    return this.run(async () => {
      const { store, header, vaultKey } = this.requireOpen();
      const { id = createUuid(), title, tags, ...body } = input;
      const existing = input.id ? await this.readForChange(id) : undefined;
      const updatedAt = this.now();
      let createdAt = updatedAt;
      if (existing && !existing.deleted) {
        createdAt = decryptMeta(vaultKey, header.vaultId, existing).createdAt;
        // Fails if the note is damaged. Its file must then stay as it is.
        const old = decryptBody(vaultKey, header.vaultId, existing);
        if (old.contentType !== 'markdown') {
          // Would drop the parts that this version of the app does not know.
          throw new VaultError('invalid-input');
        }
      }
      const meta = { title, tags, createdAt, updatedAt };
      await store.writeNote(
        encryptNote(
          vaultKey,
          header.vaultId,
          { id, revision: (existing?.revision ?? 0) + 1 },
          { meta, body }
        )
      );
      this.notes?.index.set(id, meta, body);
      // The note is saved either way. If this fails, listDrafts() sees that
      // the draft is older than the note, and removes it.
      await this.keepUnreadableDraft(id)
        .then(() => store.removeDraft(id))
        .catch(() => undefined);
      return id;
    });
  }

  /**
   * Replaces the file with a marker that contains neither title nor text. It
   * does not reach copies elsewhere, such as backups.
   */
  deleteNote(id: string): Promise<void> {
    return this.run(async () => {
      const { store } = this.requireOpen();
      const record = await store.readNote(id);
      if (!record || record.deleted) {
        throw new VaultError('note-missing');
      }
      await store.writeNote(createDeletedRecord(id, record.revision + 1));
      this.notes?.index.delete(id);
      // The note is deleted either way. If this fails, listDrafts() removes the
      // draft, because it is older than the marker.
      await store.removeDraft(id).catch(() => undefined);
    });
  }

  private date(): Date {
    return this.options.now?.() ?? new Date();
  }

  private now(): string {
    return this.date().toISOString();
  }

  // --- Drafts ---

  /**
   * Must run before a draft is replaced or removed. The file could be damaged,
   * or from a newer version of the app, and the only copy of its text.
   */
  private async keepUnreadableDraft(id: string): Promise<void> {
    const { store, header, vaultKey } = this.requireOpen();
    try {
      const record = await store.readDraft(id);
      if (record) {
        decryptDraft(vaultKey, header.vaultId, record);
      }
    } catch {
      await store.setDraftAside(id);
    }
  }

  /** Keeps unsaved changes. Returns the ID to use for this note from now on. */
  saveDraft(note: NoteInput): Promise<string> {
    return this.run(async () => {
      const { store, header, vaultKey } = this.requireOpen();
      const { id = createUuid() } = note;
      const existing = note.id ? await this.readForChange(id) : undefined;
      await this.keepUnreadableDraft(id);
      await store.writeDraft(
        encryptDraft(
          vaultKey,
          header.vaultId,
          { id, noteRevision: existing?.revision ?? 0 },
          { note: { ...note, id }, savedAt: this.now() }
        )
      );
      return id;
    });
  }

  /** The drafts to offer, newest first. */
  listDrafts(): Promise<DraftList> {
    return this.run(async () => {
      const { store, header, vaultKey } = this.requireOpen();
      const { records, unreadable } = await store.readDrafts();
      const list: DraftList = { drafts: [], unreadable: unreadable.length };
      for (const record of records) {
        const { id, noteRevision } = record;
        let draft: Draft;
        try {
          draft = decryptDraft(vaultKey, header.vaultId, record);
        } catch {
          list.unreadable += 1;
          continue;
        }
        // A damaged note does not make its draft worthless.
        const note = await store.readNote(id).catch(() => undefined);
        if (note && note.revision > noteRevision) {
          // If this fails, the next start tries again.
          await store.removeDraft(id).catch(() => undefined);
          continue;
        }
        list.drafts.push({
          id,
          title: draft.note.title,
          savedAt: draft.savedAt,
          isNew: noteRevision === 0,
        });
      }
      list.drafts.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
      return list;
    });
  }

  getDraft(id: string): Promise<NoteInput> {
    return this.run(async () => {
      const { store, header, vaultKey } = this.requireOpen();
      const record = await store.readDraft(id);
      if (!record) {
        throw new VaultError('note-missing');
      }
      return decryptDraft(vaultKey, header.vaultId, record).note;
    });
  }

  discardDraft(id: string): Promise<void> {
    return this.run(() => this.requireOpen().store.removeDraft(id));
  }

  // --- Backup, restore and export ---

  getBackupInfo(): Promise<BackupInfo> {
    return this.run(async () => {
      this.requireOpen();
      const status = await this.readBackupStatus();
      const { index } = await this.loadNotes();
      const changes = index.find().map((note) => note.updatedAt);
      return {
        lastBackupAt: status?.lastBackupAt,
        due: isBackupDue(status, changes, this.date()),
        previousVaults: (await this.previousVaults()).length,
      };
    });
  }

  /** A damaged file only means that the user is reminded again. */
  private readBackupStatus(): Promise<BackupStatus | undefined> {
    return this.requireOpen()
      .store.readBackupStatus()
      .catch(() => undefined);
  }

  dismissBackupReminder(): Promise<void> {
    return this.run(async () => {
      const status = await this.readBackupStatus();
      await this.saveBackupStatus(
        this.requireOpen().store,
        dismissReminder(status, this.date())
      );
    });
  }

  /** Leaves a file from a newer version of the app as it is. */
  private async saveBackupStatus(
    store: VaultStore,
    status: BackupStatus
  ): Promise<void> {
    const isNewer = await store.readBackupStatus().then(
      () => false,
      (error) => error instanceof VaultError && error.code === 'newer-format'
    );
    if (!isNewer) {
      await store.writeBackupStatus(status);
    }
  }

  /** Where the vaults are that a restore has replaced. */
  previousVaults(): Promise<string[]> {
    return findPreviousVaults(this.options.folder);
  }

  /**
   * Saves the vault to one file. The records are copied encrypted, but each is
   * decrypted once as a check: a damaged one would make the whole backup fail
   * its check when it is needed.
   *
   * Without all notes, it must not replace an existing file. That could be the
   * last backup that still has the damaged ones.
   */
  async createBackup(file: string): Promise<CopyResult> {
    const { store, lines, createdAt, notes, skipped } = await this.run(() =>
      this.prepareBackup()
    );
    await this.writeCopy(async () => {
      if (skipped > 0 && (await exists(file))) {
        throw new VaultError('backup-incomplete');
      }
      await writeFileAtomically(file, lines);
    });
    // "Last backup" is the last one with all notes. The backup exists either
    // way. Without the date, only the reminder comes too early.
    if (skipped === 0) {
      await this.run(async () => {
        // The date is not secret, so the vault may have locked. But a restore
        // may have replaced it, and this backup is not one of the new vault.
        if (this.vault?.store === store) {
          await this.saveBackupStatus(store, statusAfterBackup(createdAt));
        }
      }).catch(() => undefined);
    }
    return { notes, skipped };
  }

  /** Everything about a backup that needs the key. */
  private async prepareBackup() {
    const { store, header, vaultKey } = this.requireOpen();
    if (!header.passphrase || !header.recoveryKey) {
      // Nobody could open it on another computer.
      throw new VaultError('setup-needed');
    }
    const { saved, deleted, skipped } = await this.readForCopy();
    const createdAt = this.now();
    const lines = createBackupLines(header, vaultKey, [...saved, ...deleted], {
      createdAt,
      skipped,
    });
    return { store, lines, createdAt, notes: saved.length, skipped };
  }

  /** Reads all notes from their files and leaves out damaged ones. */
  private async readForCopy(): Promise<{
    saved: SavedNoteRecord[];
    deleted: NoteRecord[];
    skipped: number;
  }> {
    const { store } = this.requireOpen();
    const { records, unreadable } = await store.readNotes();
    const saved: SavedNoteRecord[] = [];
    const deleted: NoteRecord[] = [];
    let skipped = unreadable.length;
    for (const record of records) {
      if (record.deleted) {
        deleted.push(record);
        continue;
      }
      try {
        this.decryptRecord(record);
        saved.push(record);
      } catch {
        skipped += 1;
      }
    }
    return { saved, deleted, skipped };
  }

  private decryptRecord(record: SavedNoteRecord): NoteDetails {
    const { header, vaultKey } = this.requireOpen();
    return {
      id: record.id,
      ...decryptMeta(vaultKey, header.vaultId, record),
      ...decryptBody(vaultKey, header.vaultId, record),
    };
  }

  /**
   * Restoring takes three steps, and only the last one changes anything:
   * reading the file, checking it completely, and replacing the vault. It also
   * works while the vault is locked or cannot be opened, which is when a backup
   * is needed most. The old vault is kept, so nobody can destroy it this way.
   */
  async readBackup(file: string): Promise<void> {
    await this.run(() => this.forgetRestore());
    // Not inside run(), like writeCopy(). It is all encrypted.
    const backup = await readBackupFile(file);
    await this.run(() => {
      this.forgetRestore();
      this.restore = { backup };
    });
  }

  checkBackup(credential: Credential): Promise<BackupSummary> {
    return this.run(() => {
      const backup = this.restore?.backup;
      if (!backup) {
        throw new VaultError('restore-missing');
      }
      const recovering = 'recoveryKey' in credential;
      const vaultKey = recovering
        ? openWithRecoveryKey(backup.header, credential.recoveryKey)
        : openWithPassphrase(backup.header, credential.passphrase);
      try {
        const summary = checkBackup(backup, vaultKey);
        this.forgetRestore();
        this.restore = {
          backup,
          checked: { vaultKey, recovering, summary },
        };
        return summary;
      } catch (error) {
        wipe(vaultKey);
        throw error;
      }
    });
  }

  cancelRestore(): Promise<void> {
    return this.run(() => this.forgetRestore());
  }

  restoreBackup(): Promise<VaultState> {
    return this.run(async () => {
      if (!this.restore?.checked) {
        throw new VaultError('restore-missing');
      }
      const { folder, keyStore } = this.options;
      const { header, records } = this.restore.backup;
      const { vaultKey, recovering, summary } = this.restore.checked;
      // The app lock is a setting of this computer, not of the backup.
      const old = await this.readOldSettings();
      const device: DeviceFile = {
        ...(old?.appLock
          ? createLockedDeviceFile()
          : await createDeviceFile(keyStore, header.vaultId, vaultKey)),
        lockAfterMinutes: old?.lockAfterMinutes,
      };
      try {
        await replaceVaultFolder(folder, this.date(), async (target) => {
          const store = await VaultStore.create(target, header, device);
          await store.writeNewNotes(records);
          // As in createBackup(), only one with all notes counts. Without a
          // date, the reminder asks for a new backup.
          if (summary.skipped === 0) {
            await store.writeBackupStatus(statusAfterBackup(summary.createdAt));
          }
        });
      } catch (error) {
        // Usually the old vault is in its place, and nothing has changed. If it
        // is gone, its key must not be used any longer. "Try again" on the next
        // screen calls start(), which finishes the restore.
        const isGone = !(await VaultStore.exists(folder).catch(() => false));
        if (this.vault && isGone) {
          this.forgetKey();
          this.vault = undefined;
          return this.setState({ kind: 'failed', code: 'file-unreadable' });
        }
        throw error;
      }

      // From here on, the old key belongs to another folder. It must be gone
      // before anything can be written with it.
      this.restore = undefined;
      this.forgetKey();
      this.vault = undefined;
      try {
        const { store } = await VaultStore.open(folder);
        this.vault = { store, header, device };
      } catch {
        wipe(vaultKey);
        return this.setState({ kind: 'failed', code: 'file-unreadable' });
      }
      this.vaultKey = vaultKey;
      // As after unlock(): whoever needs the recovery key has lost the
      // passphrase.
      return recovering ? this.showNewPassphrase() : this.showOpen();
    });
  }

  /**
   * The settings of the vault that a restore replaces. If they cannot be read,
   * the app lock counts as on, as in openExisting(). Without a vault, or if it
   * never had a passphrase, it is off.
   */
  private async readOldSettings(): Promise<DeviceFile | undefined> {
    const { folder } = this.options;
    const saved = await VaultStore.readDevice(folder).catch(() => undefined);
    if (saved) {
      return saved;
    }
    if (this.vault) {
      return this.vault.device;
    }
    return (await exists(folder).catch(() => true))
      ? createLockedDeviceFile()
      : undefined;
  }

  /** Whether a readable export is still being written, or cleaned up. */
  isExporting(): boolean {
    return this.exports > 0;
  }

  /** Asked before the user chooses a folder, and again by exportNotes(). */
  checkExportAllowed(passphrase?: string): Promise<void> {
    return this.run(() => {
      this.requireOpen();
      this.checkCurrentPassphrase(passphrase);
    });
  }

  /**
   * Writes all notes as readable files into a new folder in `parent`. Unlike a
   * backup, this needs the key until the end. If the vault locks, it stops at
   * the next note, and writeExport() deletes what it has written.
   */
  async exportNotes(parent: string, passphrase?: string): Promise<CopyResult> {
    const { saved, skipped, vaultKey } = await this.run(async () => {
      const { vaultKey } = this.requireOpen();
      this.checkCurrentPassphrase(passphrase);
      return { ...(await this.readForCopy()), vaultKey };
    });
    const decryptRecord = (record: SavedNoteRecord) => {
      // Every unlock creates a new key object. So this also notices a vault
      // that was locked and opened again in the meantime.
      if (this.vaultKey !== vaultKey) {
        throw new VaultError('vault-closed');
      }
      return this.decryptRecord(record);
    };
    this.exports += 1;
    try {
      await this.writeCopy(() =>
        writeExport(parent, this.date(), function* () {
          for (const record of saved) {
            yield decryptRecord(record);
          }
        })
      );
    } catch (error) {
      // The page that asked for the export is gone after locking. While the app
      // quits, there is no vault anymore and nobody to tell.
      const stopped =
        error instanceof VaultError && error.code === 'vault-closed';
      if (stopped && this.vault) {
        this.options.onExportStopped?.();
      }
      throw error;
    } finally {
      this.exports -= 1;
    }
    return { notes: saved.length, skipped };
  }
}
