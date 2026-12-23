import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDashboardComponent } from './user-dashboard.component';
import { UserInfoStore } from '../../core/user/user-info.store';
import { DataPortabilityService } from '../../core/user/data-portability.service';
import {
  TermsAcceptanceService,
  TermsAcceptanceStatus,
} from '../../core/legal/terms-acceptance.service';
import { DeleteAccountRequestDialogComponent } from '../../shared/dialog/delete-account-request-dialog/delete-account-request-dialog.component';

const acceptedStatus: TermsAcceptanceStatus = {
  currentVersion: '2.0',
  effectiveDate: '2027-01-01',
  accepted: true,
  acceptedVersion: '2.0',
  acceptedAt: '2026-12-21T10:00:00Z',
  existingUser: true,
};

describe('UserDashboardComponent', () => {
  let fixture: ComponentFixture<UserDashboardComponent>;
  let element: HTMLElement;
  let portability: Record<string, ReturnType<typeof vi.fn>>;
  let openDialog: ReturnType<typeof vi.fn>;

  const render = (status$: Observable<TermsAcceptanceStatus>) => {
    TestBed.resetTestingModule();
    portability = {
      openBookmarksExport: vi.fn(),
      openNotesExport: vi.fn(),
      openBookmarksImport: vi.fn(),
    };
    openDialog = vi.fn();
    TestBed.configureTestingModule({
      imports: [UserDashboardComponent],
      providers: [
        provideRouter([]),
        {
          provide: UserInfoStore,
          useValue: {
            getUserInfoOidc$: () =>
              of({ sub: 'user-1', preferred_username: 'mock' }),
          },
        },
        { provide: TermsAcceptanceService, useValue: { getStatus: () => status$ } },
        { provide: DataPortabilityService, useValue: portability },
        { provide: MatDialog, useValue: { open: openDialog } },
      ],
    });
    fixture = TestBed.createComponent(UserDashboardComponent);
    fixture.detectChanges();
    element = fixture.nativeElement;
  };

  const click = (selector: string) =>
    (element.querySelector(selector) as HTMLButtonElement).click();

  beforeEach(() => render(of(acceptedStatus)));

  it('groups the destinations into content, search, community, and data & account', () => {
    const headings = Array.from(element.querySelectorAll('h2')).map(
      (heading) => (heading.textContent ?? '').trim()
    );

    expect(headings).toEqual([
      'Your content',
      'Search',
      'Community',
      'Your data & account',
    ]);
  });

  it('links to all eight dashboard sections with descriptions', () => {
    const links: HTMLAnchorElement[] = Array.from(
      element.querySelectorAll('.dashboard-section-link')
    );

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/dashboard/bookmarks',
      '/dashboard/notes',
      '/dashboard/tags',
      '/dashboard/link-check',
      '/dashboard/searches',
      '/dashboard/following',
      '/dashboard/followers',
      '/dashboard/shared',
    ]);
    expect(
      links.every((link) =>
        (link.querySelector('.text-muted')?.textContent ?? '').trim()
      )
    ).toBe(true);
    // the section links stay plain links, without buttons inside
    expect(element.querySelector('.dashboard-section-link button')).toBeNull();
  });

  it.each([
    ['.data-export-bookmarks', 'openBookmarksExport'],
    ['.data-export-notes', 'openNotesExport'],
    ['.data-import-bookmarks', 'openBookmarksImport'],
  ])('%s opens its dialog for the signed-in user', (selector, method) => {
    click(selector);

    expect(portability[method]).toHaveBeenCalledWith('user-1');
  });

  it('opens the deletion request dialog with the user ID and username', () => {
    click('.delete-account');

    expect(openDialog).toHaveBeenCalledWith(
      DeleteAccountRequestDialogComponent,
      expect.objectContaining({ data: { userId: 'user-1', username: 'mock' } })
    );
  });

  it('shows the accepted Terms version and date with links to the legal pages', () => {
    expect(element.querySelector('.terms-status').textContent).toMatch(
      /Terms of Service version\s+2\.0, accepted on\s+21 December 2026/
    );
    expect(element.querySelector('a[href="/terms-and-conditions"]')).not.toBeNull();
    expect(element.querySelector('a[href="/privacy-policy"]')).not.toBeNull();
  });

  it('shows only the links when the Terms status cannot be loaded', () => {
    render(throwError(() => new Error('offline')));

    expect(element.querySelector('.terms-status')).toBeNull();
    expect(element.querySelector('a[href="/terms-and-conditions"]')).not.toBeNull();
    expect(element.querySelector('a[href="/privacy-policy"]')).not.toBeNull();
  });
});
