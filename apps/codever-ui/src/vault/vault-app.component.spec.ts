import { beforeEach, describe, expect, it } from 'vitest';
import {
  api,
  click,
  fail,
  field,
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

const RECOVERY_KEY = 'AAAA-BBBB-CCCC';
const PASSPHRASE = 'a long passphrase';

/** An open vault shows the notes first. The app lock is on another tab. */
async function expectAppLock(state: 'on' | 'off'): Promise<void> {
  await click('Security');
  expect(text()).toContain(`The app lock is ${state}.`);
}

beforeEach(prepare);

describe('start', () => {
  it('shows an open vault and that there is no backup', async () => {
    await show(open());
    expect(text()).toContain('only on this computer until you make a backup');
    expect(root().querySelector('[type=password]')).toBeNull();
    await expectAppLock('off');
  });

  it('explains a problem and tries again', async () => {
    await show({ kind: 'failed', code: 'key-store-unavailable' });
    expect(text()).toContain('The Keychain of this Mac cannot be used.');
    api.retry.mockReturnValue(ok(open()));
    await click('Try again');
    await expectAppLock('off');
  });
});

describe('setup', () => {
  beforeEach(async () => {
    await show(open());
    api.beginSetup.mockReturnValue(
      ok({ recoveryKey: RECOVERY_KEY, requestedGroup: 2 })
    );
    await click('Security');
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
    expect(text()).toContain('lock on, not even Codever');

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
    expect(api.turnOnAppLock).toHaveBeenCalledWith(PASSPHRASE);
    await expectAppLock('on');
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
    await expectAppLock('off');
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
    await expectAppLock('on');
  });

  it('shows the passphrase on request until it is submitted', async () => {
    const input = field('Passphrase') as HTMLInputElement;
    const clickEye = async (label: string) => {
      field(label).click();
      await settle();
    };
    expect(input.type).toBe('password');
    type('Passphrase', PASSPHRASE);
    await clickEye('Show passphrase');
    expect(input.type).toBe('text');
    expect(input.value).toBe(PASSPHRASE);
    expect(api.unlock).not.toHaveBeenCalled();
    await clickEye('Hide passphrase');
    expect(input.type).toBe('password');

    await clickEye('Show passphrase');
    window.dispatchEvent(new Event('blur'));
    await settle();
    expect(input.type).toBe('password');

    await clickEye('Show passphrase');
    api.unlock.mockReturnValueOnce(fail('wrong-passphrase'));
    await click('Unlock');
    expect(api.unlock).toHaveBeenCalledWith({ passphrase: PASSPHRASE });
    expect(input.type).toBe('password');
    expect(field('Show passphrase')).toBeDefined();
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

    api.unlock.mockReturnValueOnce(ok({ kind: 'new-passphrase', lockAfterMinutes: 5 }));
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
    await expectAppLock('on');
  });
});

it('says why the vault is locked if its settings are lost', async () => {
  await show({ kind: 'locked' });
  expect(text()).not.toContain('missing or damaged');
  await show({ kind: 'locked', settingsLost: true });
  expect(text()).toContain('To be safe, it is on now.');
  expect(findButton('Unlock')).toBeDefined();
});

describe('missing key', () => {
  it('offers the passphrase if there is one', async () => {
    await show({ kind: 'key-missing', canUnlock: true });
    expect(text()).toContain('The key is then saved again');
    api.unlock.mockReturnValue(ok(open({ hasPassphrase: true })));
    type('Passphrase', PASSPHRASE);
    await click('Open');
    await expectAppLock('off');
  });

  it('explains when nothing can open the vault, and tries again', async () => {
    await show({ kind: 'key-missing', canUnlock: false });
    expect(text()).toContain('the vault cannot be opened');
    expect(root().querySelector('input')).toBeNull();
    api.retry.mockReturnValue(ok(open()));
    await click('Try the Keychain again');
    await expectAppLock('off');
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
    await click('Security');
    await click('Change the passphrase');
    // Each field has its own eye.
    expect(root().querySelectorAll('[type=password]').length).toBe(3);
    field('Show passphrase').click();
    await settle();
    expect(root().querySelectorAll('[type=password]').length).toBe(2);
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
    await click('Security');
    await click('Change the passphrase');
    expect(text()).toContain('Backups you made earlier still open');
    expect(root().querySelector('#current')).toBeNull();
  });

  it('replace the recovery key', async () => {
    await show(locked);
    await click('Security');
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

  it('turn the app lock on only with the existing passphrase', async () => {
    await show(open({ hasPassphrase: true }));
    await click('Security');
    await click('Turn on the app lock');
    expect(text()).toContain('If you forgot it');
    expect(api.turnOnAppLock).not.toHaveBeenCalled();
    api.turnOnAppLock.mockReturnValueOnce(fail('wrong-passphrase'));
    type('Passphrase', 'wrong');
    await click('Turn on');
    expect(text()).toContain('This passphrase is wrong.');
    api.turnOnAppLock.mockReturnValueOnce(ok(locked));
    type('Passphrase', PASSPHRASE);
    await click('Turn on');
    expect(api.turnOnAppLock).toHaveBeenLastCalledWith(PASSPHRASE);
    await expectAppLock('on');
  });

  it('turn the app lock off with the passphrase', async () => {
    await show(locked);
    await click('Security');
    await click('Turn off the app lock');
    api.turnOffAppLock.mockReturnValueOnce(fail('wrong-passphrase'));
    type('Passphrase', 'wrong');
    await click('Turn off');
    expect(text()).toContain('This passphrase is wrong.');
    api.turnOffAppLock.mockReturnValueOnce(ok(open({ hasPassphrase: true })));
    await click('Turn off');
    await expectAppLock('off');
  });

  it('change the period and lock on request', async () => {
    await show(locked);
    await click('Security');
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
