import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { HttpClient } from '@angular/common/http';
import {
  DELETE_ACCOUNT_EMAIL_SUBJECT,
  DeleteAccountRequestDialogComponent,
} from './delete-account-request-dialog.component';
import { DataPortabilityService } from '../../../core/user/data-portability.service';

describe('DeleteAccountRequestDialogComponent', () => {
  let close: ReturnType<typeof vi.fn>;
  let portability: {
    openBookmarksExport: ReturnType<typeof vi.fn>;
    openNotesExport: ReturnType<typeof vi.fn>;
  };
  let http: Record<string, ReturnType<typeof vi.fn>>;

  const render = () => {
    const fixture = TestBed.createComponent(DeleteAccountRequestDialogComponent);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    close = vi.fn();
    portability = { openBookmarksExport: vi.fn(), openNotesExport: vi.fn() };
    http = { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() };
    TestBed.configureTestingModule({
      imports: [DeleteAccountRequestDialogComponent],
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: { userId: 'user-1', username: 'mock' },
        },
        { provide: MatDialogRef, useValue: { close } },
        { provide: DataPortabilityService, useValue: portability },
        { provide: HttpClient, useValue: http },
      ],
    });
  });

  it('explains what is deleted and kept, and shows the contact address', () => {
    const { element } = render();
    const text = element.textContent;

    expect(element.querySelector('.contact-email').textContent).toBe(
      'contact@codever.dev'
    );
    expect(text).toContain('bookmarks, notes, collections and share links');
    expect(text).toContain('no longer be able to sign in');
    expect(text).toContain('Terms of Service acceptances, for 3 years');
    expect(text).toContain('Backups, for up to 30 days');
    expect(text).toContain('emails with us, including this request, for 2 years');
    expect(text).toContain('Access logs and login records, for up to 30 days');
    expect(text).toContain('public Codever bookmarks');
    expect(text).toContain('within 30 days');
  });

  it('builds a mailto link with the address, subject and username', () => {
    const { element } = render();
    const href = (element.querySelector('.send-request') as HTMLAnchorElement)
      .getAttribute('href');
    const url = new URL(href);

    expect(url.protocol).toBe('mailto:');
    expect(url.pathname).toBe('contact@codever.dev');
    expect(url.searchParams.get('subject')).toBe(DELETE_ACCOUNT_EMAIL_SUBJECT);
    expect(url.searchParams.get('body')).toContain('Username: mock');
  });

  it('closes after Send request and on Cancel, without any HTTP request', () => {
    const { element } = render();
    const send = element.querySelector('.send-request') as HTMLAnchorElement;
    // the browser would open the email program; not in the test document
    send.addEventListener('click', (event) => event.preventDefault());

    send.click();
    (element.querySelector('.cancel') as HTMLButtonElement).click();

    expect(close).toHaveBeenNthCalledWith(1, 'requested');
    expect(close).toHaveBeenNthCalledWith(2);
    Object.values(http).forEach((method) => expect(method).not.toHaveBeenCalled());
  });

  it('offers exporting bookmarks and notes first', () => {
    const { element } = render();

    (element.querySelector('.export-bookmarks') as HTMLButtonElement).click();
    (element.querySelector('.export-notes') as HTMLButtonElement).click();

    expect(portability.openBookmarksExport).toHaveBeenCalledWith('user-1');
    expect(portability.openNotesExport).toHaveBeenCalledWith('user-1');
  });

  it('copies the contact address', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const { fixture, element } = render();
    const copy = element.querySelector('.copy-address') as HTMLButtonElement;

    copy.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(writeText).toHaveBeenCalledWith('contact@codever.dev');
    expect(copy.textContent.trim()).toBe('Copied');
  });
});
