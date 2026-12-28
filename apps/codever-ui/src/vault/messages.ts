import type { VaultErrorCode } from '../../../codever-desktop/src/core/errors';
import { PASSPHRASE_MIN_LENGTH } from '../../../codever-desktop/src/core/limits';

const UNEXPECTED =
  'Something went wrong, and the change may not be saved. Check that there is free disk space, then try again.';

/** What the user reads for an error code of the main process. */
const MESSAGES: Partial<Record<VaultErrorCode, string>> = {
  'wrong-passphrase': 'This passphrase is wrong.',
  'wrong-recovery-key':
    'This recovery key does not belong to this vault, or was replaced by a newer one.',
  'invalid-recovery-key':
    'This recovery key has a typing error or is incomplete.',
  'unsupported-key-derivation':
    'The passphrase settings in the vault file were changed outside the app. Use the recovery key instead.',
  'key-store-unavailable':
    'The Keychain of this Mac cannot be used. Unlock it or allow access, then try again.',
  'newer-format':
    'This vault was saved by a newer version of Codever Vault. Update the app to open it. Nothing was changed.',
  damaged:
    'The vault file is damaged or missing, so the vault cannot be opened. Nothing was changed.',
  'file-unreadable':
    'The files of the vault cannot be read or created. Check that you have access to them and that there is free disk space.',
  'passphrase-too-short': `Use at least ${PASSPHRASE_MIN_LENGTH} characters.`,
  'setup-missing': 'The setup was interrupted. Start it again.',
  'wrong-recovery-key-part':
    'This is not the requested part of your recovery key.',
};

export const errorMessage = (code: VaultErrorCode | undefined): string =>
  (code && MESSAGES[code]) || UNEXPECTED;
