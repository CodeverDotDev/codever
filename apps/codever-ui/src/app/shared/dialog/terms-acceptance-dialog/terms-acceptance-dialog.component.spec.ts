import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
  MatDialogState,
} from '@angular/material/dialog';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom, of, throwError } from 'rxjs';
import {
  TermsAcceptanceDialogComponent,
  TermsAcceptanceDialogData,
} from './terms-acceptance-dialog.component';

const render = (overrides: Partial<TermsAcceptanceDialogData> = {}) => {
  const close = vi.fn();
  const data: TermsAcceptanceDialogData = {
    currentVersion: '2.0',
    effectiveDate: '2026-12-22',
    acceptedVersion: null,
    existingUser: false,
    accept: vi.fn(() => of({})),
    decline: vi.fn(),
    exportBookmarks: vi.fn(),
    exportNotes: vi.fn(),
    ...overrides,
  };
  TestBed.configureTestingModule({
    imports: [TermsAcceptanceDialogComponent],
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(TermsAcceptanceDialogComponent);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    Array.from(element.querySelectorAll('button')).find((b) =>
      b.textContent.includes(label)
    ) as HTMLButtonElement;
  const checkbox = element.querySelector(
    'input[type=checkbox]'
  ) as HTMLInputElement;
  const tick = () => {
    checkbox.click();
    fixture.detectChanges();
  };
  return { fixture, element, data, close, button, checkbox, tick };
};

describe('TermsAcceptanceDialogComponent', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('welcomes a new user with the version, links and an unticked checkbox', () => {
    const { element, button, checkbox } = render();
    const text = element.textContent;

    expect(element.querySelector('h2').textContent).toContain('Welcome to Codever');
    expect(text).toContain('version 2.0');
    expect(text).toContain('2026-12-22');
    expect(text).toContain('I have read and agree to the Terms of Service');
    expect(text).toContain('Our Privacy Policy explains how we handle your data.');
    expect(text).toContain('contact@codever.dev');
    expect(checkbox.checked).toBe(false);
    expect(button('Accept and continue').disabled).toBe(true);

    // the Terms are shown in the dialog; nothing opens a new tab
    expect(element.querySelector('.legal-document').textContent).toContain(
      '1. Who we are and what these terms cover'
    );
    expect(element.querySelector('.legal-document h1')).toBeNull();
    expect(element.querySelector('a[href="/terms-and-conditions"]')).toBeNull();
  });

  it('switches to the Privacy Policy tab', () => {
    const { element, fixture, button } = render();

    button('Privacy Policy').click();
    fixture.detectChanges();

    expect(button('Privacy Policy').getAttribute('aria-selected')).toBe('true');
    expect(element.querySelector('.legal-document').textContent).toContain(
      '1. Who is responsible'
    );
  });

  it('opens the Privacy Policy tab from a link in the Terms without navigating', () => {
    const { element, fixture } = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');

    (
      element.querySelector(
        '.legal-document a[href="/privacy-policy"]'
      ) as HTMLAnchorElement
    ).click();
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalled();
    expect(element.querySelector('.legal-document').textContent).toContain(
      '1. Who is responsible'
    );
  });

  it('tells an existing user that the Terms were updated', () => {
    const { element } = render({
      currentVersion: '2.1',
      acceptedVersion: '2.0',
      existingUser: true,
    });

    expect(element.querySelector('h2').textContent).toContain(
      "We've updated our Terms of Service and Privacy Policy"
    );
    expect(element.textContent).toContain('GDPR');
    expect(element.textContent).toContain('version 2.1');
  });

  it('tells a user from before acceptances that the Terms were updated', () => {
    const { element } = render({ acceptedVersion: null, existingUser: true });

    expect(element.querySelector('h2').textContent).toContain(
      "We've updated our Terms of Service and Privacy Policy"
    );
  });

  it('offers exporting bookmarks and notes before accepting, but no import', () => {
    const { element, data, close } = render();

    (element.querySelector('.export-bookmarks') as HTMLButtonElement).click();
    (element.querySelector('.export-notes') as HTMLButtonElement).click();

    expect(data.exportBookmarks).toHaveBeenCalled();
    expect(data.exportNotes).toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(element.textContent).toContain('export your data first');
    const buttons = Array.from(element.querySelectorAll('button, a.btn'));
    expect(buttons.some((b) => /import/i.test(b.textContent))).toBe(false);
  });

  it('enables Accept once ticked, records the version and closes', () => {
    const { button, tick, data, close } = render();

    tick();
    expect(button('Accept and continue').disabled).toBe(false);
    button('Accept and continue').click();

    expect(data.accept).toHaveBeenCalledWith('2.0');
    expect(close).toHaveBeenCalledWith('accepted');
  });

  it('stays open with an error when saving fails', () => {
    const { button, tick, close, fixture, element } = render({
      accept: vi.fn(() => throwError(() => new Error('offline'))),
    });

    tick();
    button('Accept and continue').click();
    fixture.detectChanges();

    expect(close).not.toHaveBeenCalled();
    expect(element.textContent).toContain('could not be saved');
    expect(button('Accept and continue').disabled).toBe(false);
  });

  it('declines without recording and signs out', () => {
    const { button, data, close } = render();

    button('Decline and sign out').click();

    expect(data.accept).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith('declined');
    expect(data.decline).toHaveBeenCalled();
  });
});

describe('TermsAcceptanceDialogComponent opened with MatDialog', () => {
  const open = async (disableClose: boolean) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TermsAcceptanceDialogComponent],
      providers: [provideRouter([])],
    });
    const ref = TestBed.inject(MatDialog).open(TermsAcceptanceDialogComponent, {
      data: {
        currentVersion: '2.0',
        effectiveDate: '2026-12-22',
        acceptedVersion: null,
        existingUser: false,
        accept: () => of({}),
        decline: () => undefined,
        exportBookmarks: () => undefined,
        exportNotes: () => undefined,
      },
      disableClose,
      closeOnNavigation: false,
    });
    await firstValueFrom(ref.afterOpened());
    return ref;
  };
  const pressEscape = () =>
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        keyCode: 27,
        bubbles: true,
      } as KeyboardEventInit)
    );
  const clickOutside = () =>
    (document.querySelector('.cdk-overlay-backdrop') as HTMLElement).click();

  it.each([
    ['Escape', pressEscape],
    ['a click outside', clickOutside],
  ])('stays open on %s', async (_, action) => {
    const ref = await open(true);

    action();

    expect(ref.getState()).toBe(MatDialogState.OPEN);
    ref.close();
  });

  // guards the test above: the same actions do close an ordinary dialog
  it.each([
    ['Escape', pressEscape],
    ['a click outside', clickOutside],
  ])('an ordinary dialog closes on %s', async (_, action) => {
    const ref = await open(false);

    action();

    expect(ref.getState()).not.toBe(MatDialogState.OPEN);
  });
});
