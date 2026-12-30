import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SystemActions } from './vault-api';
import { createVaultCalls } from './vault-api';
import type { VaultSession } from './vault-session';
import { VaultError } from '../core/errors';

const ID = 'ba1b5710-25b3-4308-88c8-6a667ba238cf';
const note = {
  title: 'Title',
  tags: ['tag'],
  content: 'Content',
  contentType: 'markdown',
};

// The session has its own tests. Here it only records what reaches it.
const names = [
  'unlock',
  'beginSetup',
  'beginRecoveryKey',
  'confirmRecoveryKey',
  'changePassphrase',
  'turnOffAppLock',
  'setLockPeriod',
  'getNote',
  'saveNote',
  'listNotes',
  'deleteNote',
  'saveDraft',
  'getDraft',
  'discardDraft',
  'createBackup',
  'readBackup',
  'checkBackup',
  'previousVaults',
  'checkExportAllowed',
  'exportNotes',
  'turnOnAppLock',
  'checkAppLock',
  'getState',
] as const;
const session = {
  ...Object.fromEntries(names.map((name) => [name, vi.fn()])),
  pendingRecoveryKey: vi.fn(() => 'KEY1'),
} as unknown as Record<(typeof names)[number], ReturnType<typeof vi.fn>> & {
  pendingRecoveryKey: ReturnType<typeof vi.fn>;
};
const system = {
  copy: vi.fn<SystemActions['copy']>(),
  chooseFile: vi.fn<SystemActions['chooseFile']>(),
  writeFile: vi.fn<SystemActions['writeFile']>(),
  chooseExistingFile: vi.fn<SystemActions['chooseExistingFile']>(),
  chooseFolder: vi.fn<SystemActions['chooseFolder']>(),
  showInFolder: vi.fn<SystemActions['showInFolder']>(),
  confirmAppLock: vi.fn<SystemActions['confirmAppLock']>(),
};
const calls = createVaultCalls(session as unknown as VaultSession, system);
const call = (name: string, ...args: unknown[]) => calls.get(name)!(...args);

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.clearAllMocks();
  logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

it.each<[(typeof names)[number], ...unknown[]]>([
  ['unlock'],
  ['unlock', 'text'],
  ['unlock', {}],
  ['unlock', { passphrase: 1 }],
  ['unlock', { passphrase: 'x', recoveryKey: 'x' }],
  ['unlock', { passphrase: 'x'.repeat(1001) }],
  ['beginSetup', undefined],
  ['beginSetup', ['x']],
  ['beginRecoveryKey', null],
  ['confirmRecoveryKey', 1234],
  ['changePassphrase', undefined, 'x'],
  ['changePassphrase', 'x', {}],
  ['turnOnAppLock'],
  ['turnOffAppLock'],
  ['setLockPeriod', 2],
  ['setLockPeriod', '5'],
  ['checkBackup', 'text'],
  ['checkBackup', { recoveryKey: 1 }],
  ['exportNotes', 1],
  ['getNote', '../vault'],
  ['getNote', ID.toUpperCase()],
  ['saveNote', undefined],
  ['saveNote', { ...note, id: '../vault' }],
  ['saveNote', { ...note, title: ' ' }],
  ['saveNote', { ...note, tags: 'tag' }],
  ['saveNote', { ...note, tags: [1] }],
  ['saveNote', { ...note, content: undefined }],
  ['saveNote', { ...note, contentType: 'html' }],
  ['saveNote', { ...note, reference: {} }],
  ['saveNote', { ...note, copyableFields: [{ label: 'x' }] }],
  ['saveNote', { ...note, content: ' ' }],
  ['saveNote', { ...note, contentType: 'notebook', notebookContent: '{}' }],
  ['listNotes', 'text'],
  ['listNotes', { text: 1 }],
  ['listNotes', { text: 'x'.repeat(1001) }],
  ['listNotes', { tag: ['x'] }],
  ['deleteNote', '../vault'],
  ['saveDraft', { ...note, title: undefined }],
  ['saveDraft', { ...note, id: '../vault' }],
  ['getDraft', '../vault'],
  ['discardDraft', undefined],
])('%s refuses invalid input %#', async (name, ...args) => {
  expect(await call(name, ...args)).toEqual({
    ok: false,
    code: 'invalid-input',
  });
  expect(session[name]).not.toHaveBeenCalled();
});

it('passes on valid input, without unknown fields', async () => {
  session.saveNote.mockResolvedValue(ID);
  const field = { label: 'User', value: 'me' };
  expect(
    await call('saveNote', {
      ...note,
      id: ID,
      copyableFields: [{ ...field, extra: 1 }],
      extra: 'x',
    })
  ).toEqual({ ok: true, value: ID });
  const [saved] = session.saveNote.mock.calls[0];
  // toEqual ignores fields that are undefined.
  expect(saved).toEqual({ ...note, id: ID, copyableFields: [field] });
});

it('returns the code of an error, and no details of unknown ones', async () => {
  session.unlock.mockRejectedValueOnce(new VaultError('wrong-passphrase'));
  expect(await call('unlock', { passphrase: 'x' })).toEqual({
    ok: false,
    code: 'wrong-passphrase',
  });
  session.unlock.mockRejectedValueOnce(
    Object.assign(new Error('no space: /Users/me/secret'), { code: 'ENOSPC' })
  );
  expect(await call('unlock', { passphrase: 'x' })).toEqual({
    ok: false,
    code: 'unexpected',
  });
  expect(logged).toHaveBeenCalledExactlyOnceWith(
    '[vault] unexpected error ENOSPC'
  );
});

it('copies and saves the new recovery key', async () => {
  session.pendingRecoveryKey.mockReturnValue('KEY1');
  await call('copyRecoveryKey');
  expect(system.copy).toHaveBeenCalledWith('KEY1');

  system.chooseFile.mockResolvedValueOnce(undefined);
  expect(await call('saveRecoveryKey')).toEqual({ ok: true, value: false });
  expect(system.writeFile).not.toHaveBeenCalled();

  system.chooseFile.mockResolvedValueOnce('/chosen.txt');
  expect(await call('saveRecoveryKey')).toEqual({ ok: true, value: true });
  expect(system.writeFile).toHaveBeenCalledWith(
    '/chosen.txt',
    expect.stringContaining('KEY1')
  );
});

it('saves no recovery key if the vault locked in the meantime', async () => {
  session.pendingRecoveryKey.mockReturnValueOnce('KEY1');
  session.pendingRecoveryKey.mockImplementationOnce(() => {
    throw new VaultError('setup-missing');
  });
  system.chooseFile.mockResolvedValueOnce('/chosen.txt');
  expect(await call('saveRecoveryKey')).toEqual({
    ok: false,
    code: 'setup-missing',
  });
  expect(system.writeFile).not.toHaveBeenCalled();
});

it('accepts a draft that could not be saved as a note', async () => {
  session.saveDraft.mockResolvedValue(ID);
  const draft = { ...note, title: '', content: 'x'.repeat(100_001) };
  expect(await call('saveDraft', draft)).toEqual({ ok: true, value: ID });
  expect(session.saveDraft).toHaveBeenCalledWith(draft);
});

it('copies only text', async () => {
  expect(await call('copyText', { text: 'x' })).toMatchObject({ ok: false });
  expect(system.copy).not.toHaveBeenCalled();
  expect(await call('copyText', 'x')).toMatchObject({ ok: true });
  expect(system.copy).toHaveBeenCalledWith('x');
});

it('chooses files itself and never tells the page their folder', async () => {
  system.chooseFile.mockResolvedValueOnce('/disk/my backup');
  session.createBackup.mockResolvedValue({ notes: 1, skipped: 0 });
  expect(await call('createBackup', '/from/the/page')).toEqual({
    ok: true,
    value: { notes: 1, skipped: 0 },
  });
  expect(session.createBackup).toHaveBeenCalledWith('/disk/my backup');

  system.chooseExistingFile.mockResolvedValueOnce('/disk/my backup');
  expect(await call('chooseBackup', '/from/the/page')).toEqual({
    ok: true,
    value: 'my backup',
  });
  expect(session.readBackup).toHaveBeenCalledWith('/disk/my backup');

  session.previousVaults.mockResolvedValue(['/a/old', '/a/new']);
  expect(await call('showPreviousVaults')).toEqual({ ok: true });
  expect(system.showInFolder).toHaveBeenCalledWith('/a/new');
});

it('does nothing when the user cancels a dialog', async () => {
  for (const name of ['createBackup', 'chooseBackup', 'exportNotes']) {
    expect(await call(name)).toEqual({ ok: true, value: undefined });
  }
  expect(session.createBackup).not.toHaveBeenCalled();
  expect(session.readBackup).not.toHaveBeenCalled();
  expect(session.exportNotes).not.toHaveBeenCalled();
});

it('asks for an export folder only with the right passphrase', async () => {
  session.checkExportAllowed.mockRejectedValueOnce(
    new VaultError('wrong-passphrase')
  );
  expect(await call('exportNotes', 'wrong')).toEqual({
    ok: false,
    code: 'wrong-passphrase',
  });
  expect(system.chooseFolder).not.toHaveBeenCalled();

  system.chooseFolder.mockResolvedValueOnce('/disk');
  await call('exportNotes', 'right');
  expect(session.exportNotes).toHaveBeenCalledWith('/disk', 'right');
});

it('turns on the app lock only if the user confirms it in a dialog', async () => {
  session.checkAppLock.mockResolvedValue(1);
  session.getState.mockResolvedValue('unchanged');
  system.confirmAppLock.mockResolvedValue(false);
  expect(await call('turnOnAppLock', 'right')).toEqual({
    ok: true,
    value: 'unchanged',
  });
  expect(system.confirmAppLock).toHaveBeenCalledWith(1);
  expect(session.turnOnAppLock).not.toHaveBeenCalled();

  system.confirmAppLock.mockResolvedValue(true);
  await call('turnOnAppLock', 'right');
  expect(session.turnOnAppLock).toHaveBeenCalledWith('right');

  // A wrong passphrase is reported without a question.
  system.confirmAppLock.mockClear();
  session.checkAppLock.mockRejectedValue(new VaultError('wrong-passphrase'));
  expect(await call('turnOnAppLock', 'wrong')).toEqual({
    ok: false,
    code: 'wrong-passphrase',
  });
  expect(system.confirmAppLock).not.toHaveBeenCalled();
});
