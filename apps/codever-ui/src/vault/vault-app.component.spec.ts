import { provideZoneChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VaultErrorCode } from '../../../codever-desktop/src/core/errors';
import type { VaultState } from '../../../codever-desktop/src/preload/api';
import { VaultAppComponent } from './vault-app.component';
import { VAULT_API } from './vault.service';

const RECOVERY_KEY = 'AAAA-BBBB-CCCC';
const PASSPHRASE = 'a long passphrase';

const ok = async (value?: unknown) => ({ ok: true, value });
const fail = async (code: VaultErrorCode) => ({ ok: false, code });
const open = (changes = {}): VaultState => ({
  kind: 'open',
  hasPassphrase: false,
  appLock: false,
  lockAfterMinutes: 5,
  keyNotSaved: false,
  ...changes,
});

// Stands in for the main process, which has tests of its own. Each test says
// what it answers.
const createApi = () => ({
  getState: vi.fn(),
  retry: vi.fn(),
  unlock: vi.fn(),
  lock: vi.fn(),
  beginSetup: vi.fn(),
  beginRecoveryKey: vi.fn(),
  confirmRecoveryKey: vi.fn(),
  cancelRecoveryKey: vi.fn(),
  copyRecoveryKey: vi.fn(() => ok()),
  saveRecoveryKey: vi.fn(() => ok(true)),
  changePassphrase: vi.fn(),
  turnOnAppLock: vi.fn(),
  turnOffAppLock: vi.fn(),
  setLockPeriod: vi.fn(),
});

let api: ReturnType<typeof createApi>;
let fixture: ComponentFixture<VaultAppComponent>;

const root = () => fixture.nativeElement as HTMLElement;
const text = () => root().textContent.replace(/\s+/g, ' ');

async function settle(): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

async function show(state: VaultState): Promise<void> {
  api.getState.mockReturnValue(ok(state));
  fixture = TestBed.createComponent(VaultAppComponent);
  await settle();
}

const findButton = (label: string) =>
  [...root().querySelectorAll('button')].find(
    (button) => button.textContent.trim() === label
  );

async function click(label: string): Promise<void> {
  const button = findButton(label);
  expect(button, `button "${label}"`).toBeDefined();
  button.click();
  await settle();
}

/** Finds a field by its label, as a user does. */
function type(label: string, value: string): void {
  const element = [...root().querySelectorAll('label')].find((candidate) =>
    candidate.textContent.trim().startsWith(label)
  );
  expect(element, `field "${label}"`).toBeDefined();
  const field = root().querySelector<HTMLInputElement>(
    `#${element.getAttribute('for')}`
  );
  field.value = value;
  field.dispatchEvent(new Event('input'));
}

beforeEach(() => {
  api = createApi();
  TestBed.configureTestingModule({
    providers: [
      provideZoneChangeDetection(),
      { provide: VAULT_API, useValue: api },
    ],
  });
});

describe('start', () => {
  it('shows an open vault and that there is no backup', async () => {
    await show(open());
    expect(text()).toContain('only on this computer until you make a backup');
    expect(text()).toContain('The app lock is off.');
    expect(root().querySelector('input')).toBeNull();
  });

  it('explains a problem and tries again', async () => {
    await show({ kind: 'failed', code: 'key-store-unavailable' });
    expect(text()).toContain('The Keychain of this Mac cannot be used.');
    api.retry.mockReturnValue(ok(open()));
    await click('Try again');
    expect(text()).toContain('The app lock is off.');
  });
});

describe('setup', () => {
  beforeEach(async () => {
    await show(open());
    api.beginSetup.mockReturnValue(
      ok({ recoveryKey: RECOVERY_KEY, requestedGroup: 2 })
    );
    await click('Turn on the app lock');
  });

  const enterPassphrase = async (first = PASSPHRASE, second = first) => {
    type('New passphrase', first);
    type('Repeat new passphrase', second);
    await click('Continue');
  };

  it('ends with the app lock on', async () => {
    api.confirmRecoveryKey.mockReturnValue(ok(open({ hasPassphrase: true })));
    api.turnOnAppLock.mockReturnValue(
      ok(open({ hasPassphrase: true, appLock: true }))
    );
    await enterPassphrase();
    expect(api.beginSetup).toHaveBeenCalledWith(PASSPHRASE);
    expect(text()).toContain(RECOVERY_KEY);
    expect(text()).toContain('nobody can open your notes, not even Codever');

    await click('Copy');
    expect(api.copyRecoveryKey).toHaveBeenCalled();
    await click('Save as a text file');
    expect(api.saveRecoveryKey).toHaveBeenCalled();

    await click('I have saved it');
    expect(text()).not.toContain(RECOVERY_KEY);
    expect(text()).toContain('Enter group 2');
    type('Enter group 2', 'BBBB');
    await click('Finish');
    expect(api.confirmRecoveryKey).toHaveBeenCalledWith('BBBB');
    expect(api.turnOnAppLock).toHaveBeenCalledTimes(1);
    expect(text()).toContain('The app lock is on.');
    expect(text()).not.toContain(RECOVERY_KEY);
  });

  it('names different entries and a short passphrase', async () => {
    await enterPassphrase(PASSPHRASE, 'another passphrase');
    expect(text()).toContain('The two entries are different.');
    expect(api.beginSetup).not.toHaveBeenCalled();

    api.beginSetup.mockReturnValue(fail('passphrase-too-short'));
    await enterPassphrase('short');
    expect(text()).toContain('Use at least 12 characters.');
    expect(text()).not.toContain('The two entries are different.');
    expect(findButton('Continue')).toBeDefined();
  });

  it('does not finish with a wrong part of the recovery key', async () => {
    await enterPassphrase();
    await click('I have saved it');
    api.confirmRecoveryKey.mockReturnValue(fail('wrong-recovery-key-part'));
    type('Enter group 2', 'AAAA');
    await click('Finish');
    expect(text()).toContain('not the requested part');
    expect(api.turnOnAppLock).not.toHaveBeenCalled();
    await click('Show the key again');
    expect(text()).toContain(RECOVERY_KEY);
  });

  it.each([0, 1, 2])('can be cancelled in step %i', async (step) => {
    if (step > 0) {
      await enterPassphrase();
    }
    if (step > 1) {
      await click('I have saved it');
    }
    api.cancelRecoveryKey.mockReturnValue(ok(open()));
    await click('Cancel');
    expect(api.cancelRecoveryKey).toHaveBeenCalledTimes(1);
    expect(api.confirmRecoveryKey).not.toHaveBeenCalled();
    expect(api.turnOnAppLock).not.toHaveBeenCalled();
    expect(text()).toContain('The app lock is off.');
  });
});

describe('locked vault', () => {
  beforeEach(() => show({ kind: 'locked' }));

  it('opens with the passphrase and names a wrong one', async () => {
    expect(text()).not.toContain('note');
    api.unlock.mockReturnValueOnce(fail('wrong-passphrase'));
    type('Passphrase', 'wrong');
    await click('Unlock');
    expect(text()).toContain('This passphrase is wrong.');

    api.unlock.mockReturnValueOnce(
      ok(open({ hasPassphrase: true, appLock: true }))
    );
    type('Passphrase', PASSPHRASE);
    await click('Unlock');
    expect(api.unlock).toHaveBeenLastCalledWith({ passphrase: PASSPHRASE });
    expect(text()).toContain('The app lock is on.');
  });

  it('asks for a new passphrase after the recovery key', async () => {
    type('Passphrase', 'typed by mistake');
    await click('Forgot your passphrase?');
    expect(root().querySelector<HTMLInputElement>('#recovery-key').value).toBe(
      ''
    );
    api.unlock.mockReturnValueOnce(fail('invalid-recovery-key'));
    type('Recovery key', 'AAAA');
    await click('Unlock');
    expect(text()).toContain('typing error or is incomplete');
    expect(root().querySelector('#repeated')).toBeNull();

    api.unlock.mockReturnValueOnce(ok({ kind: 'new-passphrase' }));
    type('Recovery key', RECOVERY_KEY);
    await click('Unlock');
    expect(api.unlock).toHaveBeenLastCalledWith({ recoveryKey: RECOVERY_KEY });
    expect(text()).toContain('Choose a new passphrase');
    expect(findButton('Cancel')).toBeUndefined();

    api.changePassphrase.mockReturnValue(
      ok(open({ hasPassphrase: true, appLock: true }))
    );
    type('New passphrase', PASSPHRASE);
    type('Repeat new passphrase', PASSPHRASE);
    await click('Save and open the vault');
    expect(api.changePassphrase).toHaveBeenCalledWith(PASSPHRASE);
    expect(text()).toContain('The app lock is on.');
  });
});

describe('missing key', () => {
  it('offers the passphrase if there is one', async () => {
    await show({ kind: 'key-missing', canUnlock: true });
    expect(text()).toContain('The key is then saved again');
    api.unlock.mockReturnValue(ok(open({ hasPassphrase: true })));
    type('Passphrase', PASSPHRASE);
    await click('Open');
    expect(text()).toContain('The app lock is off.');
  });

  it('explains when nothing can open the vault, and tries again', async () => {
    await show({ kind: 'key-missing', canUnlock: false });
    expect(text()).toContain('the vault cannot be opened');
    expect(root().querySelector('input')).toBeNull();
    api.retry.mockReturnValue(ok(open()));
    await click('Try the Keychain again');
    expect(text()).toContain('The app lock is off.');
  });

  it('says so if the key could not be saved again', async () => {
    await show(open({ hasPassphrase: true, keyNotSaved: true }));
    expect(text()).toContain('will ask for your passphrase again');
  });
});

describe('settings', () => {
  const locked = open({ hasPassphrase: true, appLock: true });

  it('ask for the current passphrase only with the app lock on', async () => {
    await show(locked);
    await click('Change the passphrase');
    api.changePassphrase.mockReturnValueOnce(fail('wrong-passphrase'));
    type('Current passphrase', 'wrong');
    type('New passphrase', PASSPHRASE);
    type('Repeat new passphrase', PASSPHRASE);
    await click('Change passphrase');
    expect(api.changePassphrase).toHaveBeenCalledWith(PASSPHRASE, 'wrong');
    expect(text()).toContain('This passphrase is wrong.');

    api.changePassphrase.mockReturnValueOnce(ok(locked));
    await click('Change passphrase');
    expect(text()).toContain('The passphrase was changed.');

    await show(open({ hasPassphrase: true }));
    await click('Change the passphrase');
    expect(text()).toContain('Backups you made earlier still open');
    expect(root().querySelector('#current')).toBeNull();
  });

  it('replace the recovery key', async () => {
    await show(locked);
    await click('Replace the recovery key');
    api.beginRecoveryKey.mockReturnValue(
      ok({ recoveryKey: RECOVERY_KEY, requestedGroup: 1 })
    );
    type('Current passphrase', PASSPHRASE);
    await click('Create a new recovery key');
    expect(api.beginRecoveryKey).toHaveBeenCalledWith(PASSPHRASE);
    await click('I have saved it');
    api.confirmRecoveryKey.mockReturnValue(ok(locked));
    type('Enter group 1', 'AAAA');
    await click('Finish');
    expect(text()).toContain('The new recovery key is valid now.');
    expect(api.turnOnAppLock).not.toHaveBeenCalled();
  });

  it('turn the app lock off with the passphrase', async () => {
    await show(locked);
    await click('Turn off the app lock');
    api.turnOffAppLock.mockReturnValueOnce(fail('wrong-passphrase'));
    type('Passphrase', 'wrong');
    await click('Turn off');
    expect(text()).toContain('This passphrase is wrong.');
    api.turnOffAppLock.mockReturnValueOnce(ok(open({ hasPassphrase: true })));
    await click('Turn off');
    expect(text()).toContain('The app lock is off.');
  });

  it('change the period and lock on request', async () => {
    await show(locked);
    const select = root().querySelector('select');
    expect(select.value).toBe('5');
    expect([...select.options].map((option) => option.value)).toEqual([
      '1',
      '5',
      '15',
      '60',
    ]);
    api.setLockPeriod.mockReturnValue(ok({ ...locked, lockAfterMinutes: 15 }));
    select.value = '15';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(api.setLockPeriod).toHaveBeenCalledWith(15);
    expect(select.value).toBe('15');

    api.lock.mockReturnValue(ok({ kind: 'locked' }));
    await click('Lock now');
    expect(text()).toContain('The vault is locked.');
  });
});
