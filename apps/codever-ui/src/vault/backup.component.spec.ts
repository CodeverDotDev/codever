import { beforeEach, describe, expect, it } from 'vitest';
import {
  api,
  click,
  fail,
  findButton,
  ok,
  open,
  prepare,
  root,
  settle,
  show,
  text,
  type,
} from './testing';

const PASSPHRASE = 'a long passphrase';
const DATE = '2026-12-20T10:00:00.000Z';
const withPassphrase = open({ hasPassphrase: true });
const info = (changes = {}) =>
  ok({ due: false, previousVaults: 0, ...changes });

beforeEach(prepare);

describe('reminder', () => {
  it('leads to the backup', async () => {
    api.getBackupInfo.mockImplementation(() => info({ due: true }));
    await show(open());
    expect(text()).toContain('If it is lost or breaks before that');
    await click('Go to backup');
    expect(text()).toContain('There is no backup yet.');
  });

  it('can be dismissed', async () => {
    api.getBackupInfo.mockReturnValueOnce(
      info({ due: true, lastBackupAt: DATE })
    );
    await show(open());
    expect(text()).toContain('older than 30 days');
    api.getBackupInfo.mockReturnValueOnce(info());
    await click('Remind me in 7 days');
    expect(api.dismissBackupReminder).toHaveBeenCalledTimes(1);
    expect(findButton('Go to backup')).toBeUndefined();
    expect(text()).not.toContain('only on this computer');
  });

  it('is not shown after a recent backup', async () => {
    api.getBackupInfo.mockReturnValue(info({ lastBackupAt: DATE }));
    await show(open());
    expect(text()).not.toContain('backup.');
  });
});

describe('backup', () => {
  it('is made at once if there is a passphrase', async () => {
    await show(withPassphrase);
    await click('Backup');
    api.createBackup.mockReturnValueOnce(ok({ notes: 5, skipped: 1 }));
    api.getBackupInfo.mockReturnValue(info({ lastBackupAt: DATE }));
    await click('Create a backup');
    expect(text()).toContain('The backup was saved. 1 note could not be read');
    expect(text()).toContain('Keep your earlier backups.');
    expect(text()).toContain('Last backup: Dec 20, 2026');
  });

  it('sets up a passphrase first', async () => {
    await show(open());
    await click('Backup');
    await click('Create a backup');
    expect(api.createBackup).not.toHaveBeenCalled();
    api.beginSetup.mockReturnValue(
      ok({ recoveryKey: 'AAAA-BBBB', requestedGroup: 2 })
    );
    type('New passphrase', PASSPHRASE);
    type('Repeat new passphrase', PASSPHRASE);
    await click('Continue');
    await click('I have saved it');
    api.confirmRecoveryKey.mockReturnValue(ok(withPassphrase));
    api.createBackup.mockReturnValue(ok({ notes: 1, skipped: 0 }));
    type('Enter group 2', 'BBBB');
    await click('Finish');
    expect(api.createBackup).toHaveBeenCalledTimes(1);
    expect(api.turnOnAppLock).not.toHaveBeenCalled();
    expect(text()).toContain('The backup was saved.');
  });

  it('reports a failure, and nothing when cancelled', async () => {
    await show(withPassphrase);
    await click('Backup');
    api.createBackup.mockReturnValueOnce(fail('unexpected'));
    await click('Create a backup');
    expect(text()).toContain('The backup could not be saved.');
    api.createBackup.mockReturnValueOnce(ok());
    await click('Create a backup');
    expect(text()).not.toContain('could not be saved');
    api.createBackup.mockReturnValueOnce(fail('backup-incomplete'));
    await click('Create a backup');
    expect(text()).toContain('Save the backup under a new name.');
    expect(text()).not.toContain('The backup was saved');
  });
});

describe('restore', () => {
  const choose = async () => {
    await click('Restore a backup');
    api.chooseBackup.mockReturnValueOnce(ok('my.codever-backup'));
    await click('Choose a file');
    expect(text()).toContain('my.codever-backup');
  };
  const check = async () => {
    api.checkBackup.mockReturnValueOnce(ok({ createdAt: DATE, notes: 12 }));
    type('Passphrase', PASSPHRASE);
    await click('Check the backup');
    expect(text()).toContain('Dec 20, 2026');
    expect(text()).toContain('12 notes');
  };

  it('replaces the vault only after it was confirmed', async () => {
    await show(withPassphrase);
    await click('Backup');
    await choose();
    api.checkBackup.mockReturnValueOnce(fail('wrong-passphrase'));
    type('Passphrase', 'wrong');
    await click('Check the backup');
    expect(text()).toContain('enter the old one');
    await check();
    expect(api.restoreBackup).not.toHaveBeenCalled();

    api.restoreBackup.mockReturnValue(ok(withPassphrase));
    api.getBackupInfo.mockReturnValue(
      info({ lastBackupAt: DATE, previousVaults: 1 })
    );
    await click('Replace the vault');
    expect(text()).toContain('The backup was restored.');
    await click('Show in Finder');
    expect(api.showPreviousVaults).toHaveBeenCalled();
  });

  it('says that notes are missing in the backup', async () => {
    await show(withPassphrase);
    await click('Backup');
    await choose();
    api.checkBackup.mockReturnValueOnce(
      ok({ createdAt: DATE, notes: 12, skipped: 2 })
    );
    type('Passphrase', PASSPHRASE);
    await click('Check the backup');
    expect(text()).toContain('2 notes could not be read when this backup was');
  });

  it('accepts the recovery key and asks for a new passphrase', async () => {
    await show(withPassphrase);
    await click('Backup');
    await choose();
    await click('Forgot your passphrase?');
    api.checkBackup.mockReturnValueOnce(ok({ createdAt: DATE, notes: 1 }));
    type('Recovery key', 'AAAA');
    await click('Check the backup');
    expect(api.checkBackup).toHaveBeenCalledWith({ recoveryKey: 'AAAA' });
    api.restoreBackup.mockReturnValue(ok({ kind: 'new-passphrase', lockAfterMinutes: 5 }));
    await click('Replace the vault');
    expect(text()).toContain('Choose a new passphrase');
  });

  it('names a file that is no backup, and can be cancelled', async () => {
    await show(withPassphrase);
    await click('Backup');
    await click('Restore a backup');
    api.chooseBackup.mockReturnValueOnce(fail('damaged'));
    await click('Choose a file');
    expect(text()).toContain('not a backup of Codever Vault');
    api.chooseBackup.mockReturnValueOnce(ok());
    await click('Choose a file');
    expect(root().querySelector('#passphrase')).toBeNull();
    await click('Cancel');
    expect(api.cancelRestore).toHaveBeenCalledTimes(1);
    expect(findButton('Create a backup')).toBeDefined();
  });

  it.each([
    { kind: 'locked' } as const,
    { kind: 'key-missing', canUnlock: false } as const,
    { kind: 'key-missing', canUnlock: true } as const,
    { kind: 'failed', code: 'damaged' } as const,
  ])('is offered when the vault is not open: %j', async (state) => {
    await show(state);
    await choose();
    await check();
    api.restoreBackup.mockReturnValue(ok(withPassphrase));
    await click('Replace the vault');
    expect(findButton('Notes')).toBeDefined();
    expect(findButton('Restore a backup')).toBeUndefined();
  });

  it('is not offered while a new passphrase is chosen', async () => {
    await show({ kind: 'new-passphrase', lockAfterMinutes: 5 });
    expect(findButton('Restore a backup')).toBeUndefined();
  });
});

describe('export', () => {
  it('warns first', async () => {
    await show(open());
    await click('Backup');
    await click('Export notes');
    expect(text()).toContain('The exported files are not encrypted.');
    expect(root().querySelector('#passphrase')).toBeNull();
    expect(api.exportNotes).not.toHaveBeenCalled();
    api.exportNotes.mockReturnValueOnce(ok());
    await click('Export without encryption');
    expect(findButton('Export without encryption')).toBeDefined();
    api.exportNotes.mockReturnValueOnce(ok({ notes: 2, skipped: 0 }));
    await click('Export without encryption');
    expect(text()).toContain('2 notes exported.');
  });

  it('asks for the passphrase with the app lock on', async () => {
    await show(open({ hasPassphrase: true, appLock: true }));
    await click('Backup');
    await click('Export notes');
    api.exportNotes.mockReturnValueOnce(fail('wrong-passphrase'));
    type('Passphrase', 'wrong');
    await click('Export without encryption');
    expect(api.exportNotes).toHaveBeenCalledWith('wrong');
    expect(text()).toContain('This passphrase is wrong.');
    await settle();
  });
});
