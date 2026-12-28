/**
 * What can go wrong with a vault, as fixed codes. The screens will turn them
 * into messages. They never contain note data or keys.
 */
export type VaultErrorCode =
  /** The passphrase does not open this vault. */
  | 'wrong-passphrase'
  /** The recovery key is complete, but belongs to another vault. */
  | 'wrong-recovery-key'
  /** The recovery key has a typing error or is incomplete. */
  | 'invalid-recovery-key'
  /** The vault asks for a key derivation outside the allowed bounds. */
  | 'unsupported-key-derivation'
  /** The system's key store, on macOS the Keychain, cannot be used. */
  | 'key-store-unavailable'
  /** This computer has no copy of the vault key, or it was removed. */
  | 'device-key-missing'
  /** This computer's copy of the vault key cannot be read. */
  | 'device-key-unreadable'
  /** Written by a newer version of the app. */
  | 'newer-format'
  /** Changed outside the app, incomplete, or not encrypted with this key. */
  | 'damaged'
  /** The system could not read the file, for example for lack of rights. */
  | 'file-unreadable'
  | 'vault-exists'
  | 'vault-missing'
  /** The vault must be open for this, and it is not. */
  | 'vault-closed'
  | 'note-missing'
  | 'passphrase-too-short'
  /** Needs a passphrase and recovery key, which are not set up yet. */
  | 'setup-needed'
  /** There is no unfinished setup, for example because the vault locked. */
  | 'setup-missing'
  /** The re-entered part is not the requested part of the recovery key. */
  | 'wrong-recovery-key-part'
  /** No checked backup is waiting, for example because the vault locked. */
  | 'restore-missing'
  /** Notes would be missing in a backup that replaces an existing file. */
  | 'backup-incomplete'
  /** The page sent something that it never should. */
  | 'invalid-input'
  /** Anything else, such as a full disk. */
  | 'unexpected';

export class VaultError extends Error {
  constructor(readonly code: VaultErrorCode) {
    super(code);
    this.name = 'VaultError';
  }
}
