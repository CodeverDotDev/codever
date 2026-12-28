import { provideZoneChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { expect, vi } from 'vitest';
import type { VaultErrorCode } from '../../../codever-desktop/src/core/errors';
import type { VaultApi, VaultState } from '../../../codever-desktop/src/preload/api';
import { VaultAppComponent } from './vault-app.component';
import { VAULT_API } from './vault.service';

// Helpers for the tests of the vault screens. They start the whole page and
// use it by its visible texts, as a user does.

export const ok = async (value?: unknown) => ({ ok: true, value });
export const fail = async (code: VaultErrorCode) => ({ ok: false, code });
export const open = (changes = {}): VaultState => ({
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
  listNotes: vi.fn<(filter?: unknown) => Promise<unknown>>(() =>
    ok({ notes: [], tags: [], unreadable: [] })
  ),
  getNote: vi.fn(),
  saveNote: vi.fn<(note: unknown) => Promise<unknown>>(() => ok('id')),
  deleteNote: vi.fn(() => ok()),
  saveDraft: vi.fn<(note: unknown) => Promise<unknown>>(() => ok('id')),
  listDrafts: vi.fn((): Promise<unknown> => ok({ drafts: [], unreadable: 0 })),
  getDraft: vi.fn(),
  discardDraft: vi.fn(() => ok()),
  copyText: vi.fn<(text: string) => Promise<unknown>>(() => ok()),
  getBackupInfo: vi.fn((): Promise<unknown> =>
    ok({ due: false, previousVaults: 0 })
  ),
  dismissBackupReminder: vi.fn(() => ok()),
  createBackup: vi.fn(),
  chooseBackup: vi.fn(),
  checkBackup: vi.fn(),
  restoreBackup: vi.fn(),
  cancelRestore: vi.fn(() => ok()),
  showPreviousVaults: vi.fn(() => ok()),
  exportNotes: vi.fn(),
  onSaveDrafts: vi.fn<VaultApi['onSaveDrafts']>(),
});

export let api: ReturnType<typeof createApi>;
let fixture: ComponentFixture<VaultAppComponent>;

/** For beforeEach. */
export function prepare(): void {
  api = createApi();
  TestBed.configureTestingModule({
    providers: [
      provideZoneChangeDetection(),
      { provide: VAULT_API, useValue: api },
    ],
  });
}

/** Asks the page to save its changes, as before locking. */
export const askPage = () =>
  new Promise<boolean>((done) => api.onSaveDrafts.mock.calls[0][0](done));

export const root = () => fixture.nativeElement as HTMLElement;
export const text = () => root().textContent.replace(/\s+/g, ' ');

/**
 * Lets the answers of the fake main process arrive, and shows the result. Not
 * with whenStable(), which would also wait seconds for the timer of a draft.
 */
export async function settle(): Promise<void> {
  for (let round = 0; round < 5; round++) {
    fixture.detectChanges();
    for (let step = 0; step < 10; step++) {
      await Promise.resolve();
    }
  }
  fixture.detectChanges();
}

export async function show(state: VaultState): Promise<void> {
  api.getState.mockReturnValue(ok(state));
  fixture = TestBed.createComponent(VaultAppComponent);
  await settle();
}

export const findButton = (label: string) =>
  [...root().querySelectorAll('button')].find(
    (button) => button.textContent.trim() === label
  );

export async function click(label: string): Promise<void> {
  const button = findButton(label);
  expect(button, `button "${label}"`).toBeDefined();
  button.click();
  await settle();
}

/** Finds a field by its label. */
export function field(
  label: string
): HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  const labelled = root().querySelector<HTMLInputElement>(
    `[aria-label="${label}"]`
  );
  if (labelled) {
    return labelled;
  }
  const element = [...root().querySelectorAll('label')].find((candidate) =>
    candidate.textContent.trim().startsWith(label)
  );
  expect(element, `field "${label}"`).toBeDefined();
  return root().querySelector<HTMLInputElement>(
    `#${element.getAttribute('for')}`
  );
}

export function type(label: string, value: string): void {
  const element = field(label);
  element.value = value;
  element.dispatchEvent(new Event('input'));
}
