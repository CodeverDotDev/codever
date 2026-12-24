import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LinkChecksService } from '../../../core/link-checks.service';
import {
  LinkCheckExclusions,
  LinkCheckRun,
  LinkCheckState,
} from '../../../core/model/link-check';
import { PersonalBookmarksService } from '../../../core/personal-bookmarks.service';
import { LinkCheckComponent } from './link-check.component';

const state = (
  run: Partial<LinkCheckRun> | null,
  nextStartAt: string | null = null
): LinkCheckState => ({
  run: run && {
    _id: 'run-1',
    state: 'running',
    startedAt: '2026-12-23T10:00:00Z',
    total: 10,
    done: 0,
    counts: {},
    ...run,
  },
  nextStartAt,
});

describe('LinkCheckComponent', () => {
  let fixture: ComponentFixture<LinkCheckComponent>;
  let element: HTMLElement;
  let linkChecks: Record<string, ReturnType<typeof vi.fn>>;
  let exclusions: LinkCheckExclusions;

  const render = (latest: LinkCheckState) => {
    linkChecks.getLatest.mockReturnValue(of(latest));
    fixture = TestBed.createComponent(LinkCheckComponent);
    fixture.componentRef.setInput('userId', 'owner');
    fixture.detectChanges();
    element = fixture.nativeElement;
  };
  const click = (selector: string) => {
    element.querySelector<HTMLElement>(selector).click();
    fixture.detectChanges();
  };
  const poll = (latest: LinkCheckState) => {
    linkChecks.getLatest.mockClear();
    linkChecks.getLatest.mockReturnValue(of(latest));
    vi.advanceTimersByTime(5000);
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    exclusions = { sites: [], bookmarks: [] };
    linkChecks = {
      getLatest: vi.fn(),
      start: vi.fn(() => of(state({}))),
      stop: vi.fn(() => of(state({ state: 'stopped' }))),
      getResults: vi.fn(() => of({ results: [], total: 0 })),
      getExclusions: vi.fn(() => of(exclusions)),
      includeSite: vi.fn(() => of(undefined)),
      excludeSite: vi.fn(() => of({ host: 'example.com' })),
      excludeBookmark: vi.fn(() => of(undefined)),
      includeBookmark: vi.fn(() => of(undefined)),
      forgetCachedBookmarks: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [LinkCheckComponent],
      providers: [
        provideRouter([]),
        { provide: LinkChecksService, useValue: linkChecks },
        { provide: PersonalBookmarksService, useValue: {} },
        { provide: MatDialog, useValue: {} },
      ],
    });
  });
  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('explains checks and offers to start the first one', () => {
    render(state(null));
    expect(element.querySelector('.no-check-yet')).not.toBeNull();
    expect(element.querySelector('.runs-from-internet').textContent).toContain(
      'Checks run from the internet'
    );
    click('.start-check');
    expect(linkChecks.start).toHaveBeenCalledWith('owner');
    expect(element.querySelector('.run-state').textContent).toContain(
      'Checking links'
    );
    expect(element.querySelector('.start-check')).toBeNull();
  });

  it('asks for all groups in the order of what needs attention', () => {
    render(state(null));
    expect(linkChecks.getResults.mock.calls.map(([, group]) => group)).toEqual([
      'dead',
      'suspect',
      'suggestions',
      'updated',
      'unclear',
    ]);
  });

  it('follows a running check and clears the cached history at its end', () => {
    render(state({ done: 0 }));
    linkChecks.getResults.mockClear();
    poll(state({ done: 4, counts: { works: 3, dead: 1 } }));
    expect(element.textContent).toContain('4 of 10');
    expect(element.textContent).toContain('Works: 3');
    expect(linkChecks.getResults).toHaveBeenCalledTimes(5);
    expect(linkChecks.forgetCachedBookmarks).not.toHaveBeenCalled();

    poll(state({ done: 10, state: 'finished' }));
    expect(linkChecks.forgetCachedBookmarks).toHaveBeenCalledTimes(1);

    poll(state({ done: 10, state: 'finished' }));
    expect(linkChecks.getLatest).not.toHaveBeenCalled();
  });

  it('goes on following a check after a failed request', () => {
    render(state({ done: 0 }));
    linkChecks.getLatest.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 503 }))
    );
    vi.advanceTimersByTime(5000);
    poll(state({ done: 4 }));
    expect(element.textContent).toContain('4 of 10');
  });

  it('does not ask while the browser tab is hidden', () => {
    render(state({}));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    poll(state({ done: 4 }));
    expect(linkChecks.getLatest).not.toHaveBeenCalled();
  });

  it('stops a check', () => {
    render(state({}));
    click('.stop-check');
    expect(linkChecks.stop).toHaveBeenCalledWith('owner');
    expect(element.querySelector('.run-state').textContent).toContain(
      'Stopped'
    );
  });

  it('shows when the next check is possible', () => {
    render(state({ state: 'finished' }, '2026-12-24T10:00:00Z'));
    expect(
      element.querySelector<HTMLButtonElement>('.start-check').disabled
    ).toBe(true);
    expect(element.querySelector('.next-start').textContent).toContain(
      'Dec 24, 2026'
    );
  });

  it('says when all links work, and only then', () => {
    render(state({ state: 'finished', done: 10, counts: { works: 10 } }));
    expect(element.querySelector('.all-work')).not.toBeNull();
    fixture.destroy();

    render(
      state({ state: 'finished', done: 10, counts: { works: 9, dead: 1 } })
    );
    expect(element.querySelector('.all-work')).toBeNull();
  });

  it('explains a refused start', () => {
    render(state(null));
    linkChecks.start.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409 }))
    );
    click('.start-check');
    expect(element.querySelector('[role=alert]').textContent).toContain(
      'less than 24 hours ago'
    );
  });

  it('excludes a typed site or the site of a pasted link', async () => {
    render(state(null));
    const submit = async (value: string) => {
      await fixture.whenStable();
      const input = element.querySelector<HTMLInputElement>('#siteToExclude');
      input.value = value;
      input.dispatchEvent(new Event('input'));
      click('.exclude-site-form button');
    };
    await submit('  ');
    expect(linkChecks.excludeSite).not.toHaveBeenCalled();

    linkChecks.getResults.mockClear();
    exclusions = { sites: ['example.com'], bookmarks: [] };
    await submit(' example.com ');
    expect(linkChecks.excludeSite).toHaveBeenCalledWith('owner', 'example.com');
    expect(element.querySelector('.excluded-site').textContent).toContain(
      'example.com'
    );
    // its results disappear
    expect(linkChecks.getResults).toHaveBeenCalledTimes(5);

    await submit('https://wiki.example.com/page?id=1');
    expect(linkChecks.excludeSite).toHaveBeenLastCalledWith(
      'owner',
      'wiki.example.com'
    );

    linkChecks.excludeSite.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { validationErrors: ['host must be a host name'] },
          })
      )
    );
    await submit('not a host');
    expect(element.querySelector('.site-error').textContent).toContain(
      'host must be a host name.'
    );
    expect(fixture.componentInstance.siteToExclude).toBe('not a host');
  });

  it('keeps a removed exclusion in the list and can set it again', () => {
    exclusions = {
      sites: ['example.com'],
      bookmarks: [
        { bookmarkId: 'b1', name: 'Wiki', location: 'https://wiki.org/' },
      ],
    };
    render(state(null));
    const title = element.querySelector('.excluded-bookmark .bookmark-title');
    expect(title.getAttribute('href')).toBe('/my-bookmarks/b1/details');
    expect(title.getAttribute('target')).toBe('_blank');
    for (const [entry, remove, exclude, key] of [
      ['.excluded-site', 'includeSite', 'excludeSite', 'example.com'],
      ['.excluded-bookmark', 'includeBookmark', 'excludeBookmark', 'b1'],
    ]) {
      const button = () => element.querySelector(`${entry} button`).textContent;
      expect(button()).toContain('Remove exclusion');

      linkChecks.getResults.mockClear();
      click(`${entry} button`);
      expect(linkChecks.getResults).toHaveBeenCalledTimes(5);
      expect(linkChecks[remove]).toHaveBeenCalledWith('owner', key);
      expect(element.querySelector(entry).textContent).toContain(
        'No longer excluded'
      );
      expect(button()).toContain('Exclude again');

      click(`${entry} button`);
      expect(linkChecks.getResults).toHaveBeenCalledTimes(10);
      expect(linkChecks[exclude]).toHaveBeenCalledWith('owner', key);
      expect(element.querySelector(`${entry} .exclusion-removed`)).toBeNull();
    }
  });
});
