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
import type { DeviceFile, KeyStore } from '../core/device-key';
import {
  createDeviceFile,
  createLockedDeviceFile,
  openWithDeviceFile,
} from '../core/device-key';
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
import type { NoteInput } from '../core/note';
import type { NoteRecord } from '../core/note-record';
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
  Credential,
  DraftList,
  NewRecoveryKey,
  NoteDetails,
  NoteList,
  VaultState,
} from '../preload/api';
import { VaultStore } from './vault-store';

export interface SessionOptions {
  folder: string;
  keyStore: KeyStore;
  now?: () => Date;
  /** Called after every change of the state. */
  onChange?: (state: VaultState) => void;
  /** Called when an open vault was locked. The page must forget its notes. */
  onLock?: () => void;
  /**
   * Asks the page to save its latest changes as a draft. Called before an open
   * vault locks or closes, and must finish even if the page does not answer.
   */
  saveDrafts?: () => Promise<void>;
}

/** A recovery key that the user has not confirmed yet. */
interface Pending extends NewRecoveryKey {
  /** What vault.json will contain once it is confirmed. */
  header: VaultHeader;
}

interface OpenVault {
  store: VaultStore;
  header: VaultHeader;
  /** The settings of this computer. Undefined if the file is not usable. */
  device: DeviceFile | undefined;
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
  private state: VaultState = { kind: 'failed', code: 'vault-closed' };
  private lastTask: Promise<unknown> = Promise.resolve();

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
        return this.setState({ kind: 'new-passphrase' });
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
    if (this.vault?.device?.appLock) {
      await this.saveDrafts();
    }
    return this.run(() => {
      if (!this.vaultKey || !this.vault?.device?.appLock) {
        return this.state;
      }
      this.forgetKey();
      const state = this.setState({ kind: 'locked' });
      this.options.onLock?.();
      return state;
    });
  }

  /** For quitting. Afterwards, nothing in here can read the vault. */
  async close(): Promise<void> {
    await this.saveDrafts();
    return this.run(() => {
      this.forgetKey();
      this.vault = undefined;
      this.setState({ kind: 'failed', code: 'vault-closed' });
    });
  }

  /**
   * Must not be called inside run(): the draft from the page is a task as well,
   * and would wait for the one that is waiting for it.
   */
  private async saveDrafts(): Promise<void> {
    if (this.state.kind === 'open') {
      await this.options.saveDrafts?.();
    }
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
   * Deletes this computer's copy of the key, so that the Keychain alone can no
   * longer open the vault. The vault stays open for now.
   */
  turnOnAppLock(): Promise<VaultState> {
    return this.run(async () => {
      const { header, device } = this.requireOpen();
      if (!header.passphrase || !header.recoveryKey) {
        throw new VaultError('setup-needed');
      }
      await this.saveDevice({
        ...createLockedDeviceFile(),
        lockAfterMinutes: device?.lockAfterMinutes,
      });
      return this.showOpen();
    });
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
  }

  // --- Notes ---

  /**
   * Decrypts all notes once and keeps their titles, tags and searchable text.
   * This also finds every damaged note. Notebooks themselves are not kept.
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
      const { store, header, vaultKey } = this.requireOpen();
      const record = await store.readNote(id);
      if (!record || record.deleted) {
        throw new VaultError('note-missing');
      }
      return {
        id,
        ...decryptMeta(vaultKey, header.vaultId, record),
        ...decryptBody(vaultKey, header.vaultId, record),
      };
    });
  }

  /**
   * Finds what a change is based on. An ID without a note is fine only if it
   * belongs to the draft of a new note.
   */
  private async readForChange(id: string): Promise<NoteRecord | undefined> {
    const { store } = this.requireOpen();
    const record = await store.readNote(id);
    if (record?.deleted || (!record && !(await store.readDraft(id)))) {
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
        decryptBody(vaultKey, header.vaultId, existing);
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
      await store.removeDraft(id).catch(() => undefined);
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
      await store.removeDraft(id);
    });
  }

  private now(): string {
    return (this.options.now?.() ?? new Date()).toISOString();
  }

  // --- Drafts ---

  /** Keeps unsaved changes. Returns the ID to use for this note from now on. */
  saveDraft(note: NoteInput): Promise<string> {
    return this.run(async () => {
      const { store, header, vaultKey } = this.requireOpen();
      const { id = createUuid() } = note;
      const existing = note.id ? await this.readForChange(id) : undefined;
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
        // A damaged note does not make its draft worthless.
        const note = await store.readNote(id).catch(() => undefined);
        if (note && note.revision > noteRevision) {
          await store.removeDraft(id);
          continue;
        }
        try {
          const draft = decryptDraft(vaultKey, header.vaultId, record);
          list.drafts.push({
            id,
            title: draft.note.title,
            savedAt: draft.savedAt,
            isNew: noteRevision === 0,
          });
        } catch {
          list.unreadable += 1;
        }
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
}
