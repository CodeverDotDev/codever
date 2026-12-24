import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminService } from '../../core/admin/admin.service';
import { LinkChecksService } from '../../core/link-checks.service';
import { AdminLinkCheckState, LinkCheckRun } from '../../core/model/link-check';
import { AdminLinksComponent } from './admin-links.component';

const state = (
  run: Partial<LinkCheckRun> | null,
  hasFinishedRun = false
): AdminLinkCheckState => ({
  run: run && {
    _id: 'run-1',
    state: 'finished',
    startedAt: '2026-12-23T10:00:00Z',
    total: 2,
    done: 2,
    counts: {},
    ...run,
  },
  hasFinishedRun,
});

describe('AdminLinksComponent', () => {
  let fixture: ComponentFixture<AdminLinksComponent>;
  let element: HTMLElement;
  let adminService: Record<string, ReturnType<typeof vi.fn>>;
  let forgetCachedBookmarks: ReturnType<typeof vi.fn>;
  let openDialog: ReturnType<typeof vi.fn>;
  let confirmed: boolean;

  const render = async (latest: AdminLinkCheckState) => {
    adminService.getLatestLinkCheck.mockReturnValue(of(latest));
    fixture = TestBed.createComponent(AdminLinksComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    element = fixture.nativeElement;
  };
  const click = (selector: string) => {
    element.querySelector<HTMLElement>(selector).click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    confirmed = true;
    openDialog = vi.fn(() => ({ afterClosed: () => of(confirmed) }));
    forgetCachedBookmarks = vi.fn();
    adminService = {
      getLatestLinkCheck: vi.fn(),
      startLinkCheck: vi.fn(() => of(state({ _id: 'run-2', state: 'running' }))),
      stopLinkCheck: vi.fn(() => of(state({ state: 'stopped' }))),
      getLinkCheckResults: vi.fn(() =>
        of({
          results: [
            {
              bookmarkId: 'b1',
              name: 'Moved',
              ownerId: 'u1',
              ownerName: 'Owner',
              location: 'http://a.org/',
              newLocation: 'https://a.org/',
              result: 'moved-same-address',
              reason: 'permanent-redirect',
              clash: true,
            },
          ],
          total: 1,
        })
      ),
    };
    TestBed.configureTestingModule({
      imports: [AdminLinksComponent],
      providers: [
        provideRouter([]),
        { provide: AdminService, useValue: adminService },
        { provide: LinkChecksService, useValue: { forgetCachedBookmarks } },
        { provide: MatDialog, useValue: { open: openDialog } },
      ],
    });
  });
  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('preselects report-only until a check has finished once', async () => {
    await render(state(null));
    expect(element.querySelector<HTMLInputElement>('#reportOnly').checked).toBe(
      true
    );
    click('.start-check');
    expect(openDialog).not.toHaveBeenCalled();
    expect(adminService.startLinkCheck).toHaveBeenCalledWith(true);
  });

  it('asks before a check that updates links of other users', async () => {
    await render(state({}, true));
    expect(element.querySelector<HTMLInputElement>('#reportOnly').checked).toBe(
      false
    );
    confirmed = false;
    click('.start-check');
    expect(openDialog.mock.calls[0][1].data.message).toContain('other users');
    expect(adminService.startLinkCheck).not.toHaveBeenCalled();

    confirmed = true;
    click('.start-check');
    expect(adminService.startLinkCheck).toHaveBeenCalledWith(false);
    expect(element.querySelector('.run-state').textContent).toContain(
      'Checking links'
    );
  });

  it('shows results, clashes and domains that refused', async () => {
    await render(state({ reportOnly: true, refusedDomains: ['b.org'] }, true));
    const row = element.querySelector('.link-result').textContent;
    expect(row).toContain('Moved');
    expect(row).toContain('Owner');
    expect(row).toContain('https://a.org/');
    expect(row).toContain('Another bookmark already has the new link.');
    expect(element.querySelector('.refused-domains').textContent).toContain(
      'b.org'
    );
    expect(element.querySelector('.report-only-note')).not.toBeNull();
  });

  it('opens the public bookmark in a new tab from its title', async () => {
    await render(state({}, true));
    const title = element.querySelector('.bookmark-title');
    expect(title.textContent).toContain('Moved');
    expect(title.getAttribute('href')).toBe('/bookmarks/b1');
    expect(title.getAttribute('target')).toBe('_blank');
    expect(title.querySelector('.fa-external-link-alt')).not.toBeNull();
  });

  it('filters by result', async () => {
    await render(state({}, true));
    const select = element.querySelector<HTMLSelectElement>('#linkResult');
    select.value = 'dead';
    select.dispatchEvent(new Event('change'));
    expect(adminService.getLinkCheckResults).toHaveBeenLastCalledWith({
      result: 'dead',
      page: 1,
      limit: 25,
    });
  });

  it('shows the running check when another administrator was faster', async () => {
    await render(state(null));
    adminService.startLinkCheck.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409 }))
    );
    adminService.getLatestLinkCheck.mockReturnValue(
      of(state({ state: 'running' }))
    );
    click('.start-check');
    expect(element.querySelector('[role=alert]').textContent).toContain(
      'already running'
    );
    expect(element.querySelector('.stop-check')).not.toBeNull();
  });

  it('follows a check until it ends and can stop it', async () => {
    await render(state({ state: 'running', done: 0 }));
    adminService.getLatestLinkCheck.mockReturnValue(of(state({}, true)));
    vi.advanceTimersByTime(5000);
    fixture.detectChanges();
    expect(element.querySelector('.run-state').textContent).toContain(
      'Finished'
    );
    expect(forgetCachedBookmarks).toHaveBeenCalledTimes(1);
  });

  it('stops a check', async () => {
    await render(state({ state: 'running' }));
    click('.stop-check');
    expect(adminService.stopLinkCheck).toHaveBeenCalled();
  });
});
