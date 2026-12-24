import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { LinkChecksService } from '../../../core/link-checks.service';
import { LinkCheckResult } from '../../../core/model/link-check';
import { PersonalBookmarksService } from '../../../core/personal-bookmarks.service';
import { LinkCheckGroupComponent } from './link-check-group.component';

const item = (overrides: Partial<LinkCheckResult> = {}): LinkCheckResult => ({
  bookmarkId: 'b1',
  name: 'Bookmark',
  location: 'https://wiki.example.com/page',
  result: 'suspect',
  reason: 'page-gone',
  ...overrides,
});

describe('LinkCheckGroupComponent', () => {
  let fixture: ComponentFixture<LinkCheckGroupComponent>;
  let element: HTMLElement;
  let linkChecks: Record<string, ReturnType<typeof vi.fn>>;
  let deleteBookmark: ReturnType<typeof vi.fn>;
  let dialogAnswer: string;
  let changed: Mock<() => void>;

  const render = (results: LinkCheckResult[], total = results.length) => {
    linkChecks.getResults.mockReturnValue(of({ results, total }));
    fixture = TestBed.createComponent(LinkCheckGroupComponent);
    fixture.componentRef.setInput('userId', 'owner');
    fixture.componentRef.setInput('group', 'suspect');
    fixture.componentRef.setInput('heading', 'Suspect links');
    fixture.componentInstance.changed.subscribe(() => changed());
    fixture.detectChanges();
    element = fixture.nativeElement;
  };
  const click = (selector: string) => {
    element.querySelector<HTMLElement>(selector).click();
    fixture.detectChanges();
  };
  const submit = async (value: string) => {
    await fixture.whenStable();
    const input = element.querySelector<HTMLInputElement>('form input');
    input.value = value;
    input.dispatchEvent(new Event('input'));
    click('.submit-form');
  };

  beforeEach(() => {
    changed = vi.fn<() => void>();
    dialogAnswer = 'DELETE_CONFIRMED';
    deleteBookmark = vi.fn(() => of(undefined));
    linkChecks = {
      getResults: vi.fn(),
      replaceLink: vi.fn(() => of({})),
      dismiss: vi.fn(() => of(undefined)),
      undo: vi.fn(() => of({})),
      excludeBookmark: vi.fn(() => of(undefined)),
      excludeSite: vi.fn(() => of({ host: 'example.com' })),
      forgetCachedBookmarks: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [LinkCheckGroupComponent],
      providers: [
        provideRouter([]),
        { provide: LinkChecksService, useValue: linkChecks },
        { provide: PersonalBookmarksService, useValue: { deleteBookmark } },
        {
          provide: MatDialog,
          useValue: { open: () => ({ afterClosed: () => of(dialogAnswer) }) },
        },
      ],
    });
  });

  it('shows nothing for an empty group', () => {
    render([]);
    expect(element.querySelector('section')).toBeNull();
  });

  it('shows the link, the result and the reason in plain words', () => {
    render([item()]);
    const link = element.querySelector('.current-link');
    expect(link.getAttribute('href')).toBe('https://wiki.example.com/page');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(element.textContent).toContain('Suspect');
    expect(element.querySelector('.reason').textContent).toContain(
      'The site says that the page no longer exists.'
    );
    expect(element.querySelector('.edit').getAttribute('href')).toBe(
      '/my-bookmarks/b1/edit'
    );
    expect(element.querySelector('.accept')).toBeNull();
    expect(element.querySelector('.undo')).toBeNull();
  });

  it('opens the bookmark on Codever in a new tab from its title', () => {
    render([item()]);
    const title = element.querySelector('.bookmark-title');
    expect(title.textContent).toContain('Bookmark');
    expect(title.getAttribute('href')).toBe('/my-bookmarks/b1/details');
    expect(title.getAttribute('target')).toBe('_blank');
    expect(title.querySelector('.fa-external-link-alt')).not.toBeNull();
  });

  it('accepts and dismisses a suggested link', () => {
    render([item({ newLocation: 'https://new.org/' })]);
    expect(element.querySelector('.new-link').textContent).toContain(
      'https://new.org/'
    );
    click('.accept');
    expect(linkChecks.replaceLink).toHaveBeenCalledWith(
      'owner',
      'b1',
      'https://new.org/'
    );
    click('.dismiss');
    expect(linkChecks.dismiss).toHaveBeenCalledWith('owner', 'b1');
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('says what a suggestion clashes with, and only offers to dismiss it', () => {
    render([item({ newLocation: 'https://new.org/', clash: 'own' })]);
    expect(element.querySelector('.clash').textContent).toContain(
      'You already have a bookmark with the new link.'
    );
    expect(element.querySelector('.accept')).toBeNull();
    expect(element.querySelector('.dismiss')).not.toBeNull();
  });

  it('undoes an update', () => {
    render([item({ previousLocation: 'http://old.org/', result: undefined })]);
    expect(element.querySelector('.previous-link').textContent).toContain(
      'http://old.org/'
    );
    expect(element.querySelector('.reason').textContent).toContain(
      'Not checked yet.'
    );
    click('.undo');
    expect(linkChecks.undo).toHaveBeenCalledWith('owner', 'b1');
  });

  it('replaces the link with a typed one', async () => {
    render([item()]);
    click('.replace');
    await submit(' https://typed.org/ ');
    expect(linkChecks.replaceLink).toHaveBeenCalledWith(
      'owner',
      'b1',
      'https://typed.org/'
    );
    expect(element.querySelector('form')).toBeNull();
  });

  it('excludes a bookmark, or a site shortened by the owner', async () => {
    render([item({ result: 'cant-tell', reason: 'host-unknown' })]);
    expect(element.querySelector('.reason').textContent).toContain(
      'It may only work in your company network.'
    );
    click('.works-for-me');
    expect(linkChecks.excludeBookmark).toHaveBeenCalledWith('owner', 'b1');

    expect(element.querySelectorAll('.exclude-site')).toHaveLength(1);
    click('.exclude-site');
    await fixture.whenStable();
    expect(element.querySelector<HTMLInputElement>('form input').value).toBe(
      'wiki.example.com'
    );
    await submit('example.com');
    expect(linkChecks.excludeSite).toHaveBeenCalledWith('owner', 'example.com');
  });

  it('deletes the bookmark after confirmation', () => {
    render([item()]);
    dialogAnswer = 'DELETE_CANCELED';
    click('.delete');
    expect(deleteBookmark).not.toHaveBeenCalled();

    dialogAnswer = 'DELETE_CONFIRMED';
    click('.delete');
    expect(deleteBookmark).toHaveBeenCalledWith({ _id: 'b1', userId: 'owner' });
    expect(linkChecks.forgetCachedBookmarks).toHaveBeenCalled();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('shows why an action failed, next to its bookmark', () => {
    render([item({ newLocation: 'https://new.org/' })]);
    linkChecks.replaceLink.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Another public bookmark already has this link' },
          })
      )
    );
    click('.accept');
    expect(element.querySelector('.action-error').textContent).toContain(
      'Another public bookmark already has this link.'
    );
    expect(changed).not.toHaveBeenCalled();
  });

  it('loads other pages, and the page before when the last one got empty', () => {
    render([item()], 21);
    linkChecks.getResults.mockClear();
    click('.next-page');
    expect(linkChecks.getResults).toHaveBeenLastCalledWith(
      'owner',
      'suspect',
      2,
      20
    );
    linkChecks.getResults
      .mockReturnValueOnce(of({ results: [], total: 20 }))
      .mockReturnValueOnce(of({ results: [item()], total: 20 }));
    fixture.componentRef.setInput('version', 1);
    fixture.detectChanges();
    expect(linkChecks.getResults).toHaveBeenLastCalledWith(
      'owner',
      'suspect',
      1,
      20
    );
    expect(fixture.componentInstance.page()).toBe(1);
  });
});
