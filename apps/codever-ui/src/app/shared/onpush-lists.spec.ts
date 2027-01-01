import {
  Component,
  provideZoneChangeDetection,
  ChangeDetectionStrategy,
} from '@angular/core';
import {
  ComponentFixture,
  fakeAsync,
  flushMicrotasks,
  TestBed,
  tick,
} from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Clipboard } from '@angular/cdk/clipboard';
import { ScrollStrategyOptions } from '@angular/cdk/overlay';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { AsyncBookmarkListComponent } from './async-bookmark-list/async-bookmark-list.component';
import { AsyncNoteListComponent } from './async-note-list/async-note-list.component';
import { BookmarkListElementComponent } from './bookmark-list-element/bookmark-list-element.component';
import { NoteDetailsComponent } from './note-details/note-details.component';
import { NoteTocComponent } from './note-details/note-toc/note-toc.component';
import { PageNavigationBarComponent } from './page-navigation-bar/page-navigation-bar.component';
import { Bookmark } from '../core/model/bookmark';
import { Note } from '../core/model/note';
import { UserData } from '../core/model/user-data';
import { AuthenticationService } from '../core/auth/authentication.service';
import { UserInfoStore } from '../core/user/user-info.store';
import { UserDataStore } from '../core/user/userdata.store';
import { UserDataHistoryStore } from '../core/user/userdata.history.store';
import { UserDataPinnedStore } from '../core/user/userdata.pinned.store';
import { UserDataReadLaterStore } from '../core/user/userdata.readlater.store';
import { UserDataWatchedTagsStore } from '../core/user/userdata.watched-tags.store';
import { PersonalBookmarksService } from '../core/personal-bookmarks.service';
import { PersonalNotesService } from '../core/personal-notes.service';
import { PersonalModerationService } from '../core/personal-moderation.service';
import { PublicBookmarksStore } from '../public/bookmarks/store/public-bookmarks-store.service';
import { AdminService } from '../core/admin/admin.service';
import { FeedStore } from '../core/user/feed-store.service';
import { MyBookmarksStore } from '../core/user/my-bookmarks.store';
import { LoginDialogHelperService } from '../core/login-dialog-helper.service';
import { AddToHistoryService } from '../core/user/add-to-history.service';
import { DeleteNotificationService } from '../core/notifications/delete-notification.service';
import { PaginationNotificationService } from '../core/pagination-notification.service';
import { environment } from '../../environments/environment';
import { AsyncSearchResultListComponent } from './async-search-result-list/async-search-result-list.component';
import { NoteContentComponent } from './note-details/note-card-body/note-content.component';
import { BookmarkTextComponent } from './bookmark-text/bookmark-text.component';
import { expect, vi } from 'vitest';

function bookmark(id: string, name = id): Bookmark {
  return {
    _id: id,
    type: 'bookmark',
    name,
    location: 'https://example.com',
    userId: 'owner',
    public: true,
    tags: [],
    likeCount: 0,
  } as Bookmark;
}

function note(id: string, title = id): Note {
  return {
    _id: id,
    type: 'note',
    title,
    userId: 'owner',
    public: false,
    tags: [],
    content: '# First\n\n# Second',
    contentType: 'markdown',
  } as Note;
}

@Component({
  imports: [
    AsyncBookmarkListComponent,
    AsyncNoteListComponent,
    NoteDetailsComponent,
    AsyncSearchResultListComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <button class="unrelated" (click)="counter = counter + 1">
      {{ counter }}
    </button>
    <app-async-bookmark-list
      [bookmarks$]="bookmarks$"
      [userData$]="userData$"
      [queryText]="queryText"
      [showPagination]="true"
      [currentPage]="1"
    />
    <app-async-note-list
      [notes$]="notes$"
      [queryText]="queryText"
      [showPagination]="false"
    />
    @if (showDetail) {
    <app-note-details [note$]="detail$" />
    } @if (showMixed) {
    <app-async-search-result-list
      [personalList]="personalList"
      [searchResults$]="mixed$"
      [userData$]="userData$"
      [queryText]="queryText"
      [isSearchResultsPage]="searchResultsPage"
      [showPagination]="false"
    />
    }
  `,
})
class ListHostComponent {
  counter = 0;
  queryText = '';
  bookmarks$ = new BehaviorSubject<Bookmark[]>([]);
  notes$ = new BehaviorSubject<Note[]>([]);
  userData$ = new BehaviorSubject<UserData>({
    userId: 'owner',
    pinned: [],
    readLater: [],
    likes: [],
    watchedTags: [],
    ignoredTags: [],
  } as UserData);
  showDetail = false;
  detail$ = of(note('detail'));
  showMixed = false;
  personalList = false;
  searchResultsPage = false;
  mixed$ = new BehaviorSubject<(Bookmark | Note)[]>([]);
}

describe('OnPush lists (real templates beneath a parent view)', () => {
  let fixture: ComponentFixture<ListHostComponent>;
  let host: ListHostComponent;
  let userInfo$: Subject<{ sub: string }>;
  let copy: ReturnType<typeof vi.fn>;
  let noteUpdate$: Subject<Note>;
  let badges: ReturnType<typeof vi.fn>;
  let reviewResult: string | undefined;
  let admin: boolean;

  beforeEach(async () => {
    userInfo$ = new Subject();
    copy = vi.fn().mockReturnValue(true);
    noteUpdate$ = new Subject();
    admin = false;
    reviewResult = undefined;
    badges = vi.fn().mockReturnValue(of({ entries: [] }));
    await TestBed.configureTestingModule({
      imports: [ListHostComponent],
      providers: [
        provideZoneChangeDetection(),
        provideRouter([]),
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(reviewResult) }) } },
        { provide: PersonalModerationService, useValue: { badges, notice: () => of(null) } },
        { provide: FeedStore, useValue: { removeFromFeedBookmarks: vi.fn() } },
        { provide: PublicBookmarksStore, useValue: { removeBookmarkFromPublicStore: vi.fn() } },
        { provide: Clipboard, useValue: { copy } },
        { provide: ScrollStrategyOptions, useValue: { noop: () => ({}) } },
        {
          provide: AuthenticationService,
          useValue: { isLoggedIn: () => true, isUserInRole: () => admin },
        },
        {
          provide: UserInfoStore,
          useValue: {
            getUserInfoOidc$: () => userInfo$,
            getUserId$: () => of('owner'),
          },
        },
        {
          provide: UserDataStore,
          useValue: {
            getUserData$: () => host.userData$,
            likeBookmark: (value: Bookmark) => value.likeCount++,
          },
        },
        {
          provide: PersonalNotesService,
          useValue: { updateNote: () => noteUpdate$ },
        },
        {
          provide: AddToHistoryService,
          useValue: { onClickInDescription: vi.fn() },
        },
        ...[
          UserDataHistoryStore,
          UserDataPinnedStore,
          UserDataReadLaterStore,
          UserDataWatchedTagsStore,
          PersonalBookmarksService,
          AdminService,
          MyBookmarksStore,
          LoginDialogHelperService,
          DeleteNotificationService,
          PaginationNotificationService,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ListHostComponent);
    host = fixture.componentInstance;
  });

  afterEach(() => fixture.destroy());

  // Check the host, not the child's ChangeDetectorRef: forcing a child check would
  // hide precisely the missing markForCheck regressions these tests protect against.
  function render(): void {
    fixture.detectChanges();
    tick(1200);
    fixture.detectChanges();
  }

  function cards(): HTMLElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll('app-bookmark-list-element')
    );
  }

  function click(selector: string): void {
    const element = fixture.nativeElement.querySelector(
      selector
    ) as HTMLElement;
    expect(element, selector).not.toBeNull();
    element.click();
    fixture.detectChanges();
  }

  it('skips unchanged cards on unrelated parent checks and updates replacement inputs', fakeAsync(() => {
    const first = bookmark('one');
    const readName = vi.fn().mockReturnValue('one');
    Object.defineProperty(first, 'name', { get: readName });
    host.bookmarks$.next([first, bookmark('two')]);
    render();
    readName.mockClear();
    click('.unrelated');
    fixture.detectChanges();
    expect(readName).not.toHaveBeenCalled();

    host.bookmarks$.next([first, bookmark('two', 'Updated two')]);
    fixture.detectChanges();
    expect(cards()[1].textContent).toContain('Updated two');
    expect(readName).not.toHaveBeenCalled();
  }));

  it('expands sole entries, preserves user collapse and resets multi-entry defaults', fakeAsync(() => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(
      500
    );
    const first = note('one');
    first.copyableFields = [{ label: 'Command', value: 'npm test' }];
    first.origin = { file: '/private/Example.ts', project: 'project' };
    const firstBookmark = bookmark('one');
    firstBookmark.copyableFields = [{ label: 'Command', value: 'npm test' }];
    host.notes$.next([first]);
    host.bookmarks$.next([firstBookmark]);
    render();
    const content = fixture.debugElement.query(
      By.directive(NoteContentComponent)
    ).componentInstance;
    const bookmarkContent = fixture.debugElement.query(
      By.directive(BookmarkTextComponent)
    ).componentInstance;
    expect(content.showMoreText).toBe(true);
    expect(bookmarkContent.showMoreText).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'Additional fields (copyable)'
    );
    expect(fixture.nativeElement.textContent).toContain('Example.ts');
    expect(fixture.nativeElement.textContent).not.toContain('/private/');
    click('app-note-content [aria-label="Show less"]');
    click('app-bookmark-text [aria-label="Show less"]');
    click('.unrelated');
    expect(content.showMoreText).toBe(false);
    expect(bookmarkContent.showMoreText).toBe(false);
    host.notes$.next([first, note('two')]);
    host.bookmarks$.next([firstBookmark, bookmark('two')]);
    render();
    expect(
      fixture.nativeElement.querySelectorAll(
        'app-note-content [aria-label="Show more"]'
      ).length
    ).toBe(2);
    expect(
      fixture.nativeElement.querySelectorAll(
        'app-bookmark-text [aria-label="Show more"]'
      ).length
    ).toBe(1);
    for (const item of fixture.debugElement.queryAll(
      By.directive(NoteContentComponent)
    )) {
      expect(item.componentInstance.showMoreText).toBe(false);
    }
    host.notes$.next([first]);
    host.bookmarks$.next([firstBookmark]);
    render();
    expect(
      fixture.debugElement.query(By.directive(NoteContentComponent))
        .componentInstance.showMoreText
    ).toBe(true);
    expect(
      fixture.debugElement.query(By.directive(BookmarkTextComponent))
        .componentInstance.showMoreText
    ).toBe(true);
  }));

  it('expands only a sole visible result in mixed/filtered lists', fakeAsync(() => {
    host.showMixed = true;
    const value = bookmark('bookmark', 'Unique bookmark');
    value.copyableFields = [{ label: 'Command', value: 'npm test' }];
    host.mixed$.next([value, note('note', 'Unique note')]);
    render();
    const mixed = fixture.debugElement.query(
      By.directive(AsyncSearchResultListComponent)
    );
    expect(
      mixed.query(By.directive(NoteContentComponent)).componentInstance
        .showMoreText
    )    .toBe(false);
    expect(
      mixed.query(By.directive(BookmarkTextComponent)).componentInstance
        .showMoreText
    )    .toBe(false);
    const input = mixed.nativeElement.querySelector(
      'input[type="search"]'
    ) as HTMLInputElement;
    input.value = 'Unique note';
    input.dispatchEvent(new Event('input'));
    render();
    expect(
      mixed.query(By.directive(NoteContentComponent)).componentInstance
        .showMoreText
    )    .toBe(true);
    input.value = 'Unique bookmark';
    input.dispatchEvent(new Event('input'));
    render();
    expect(
      mixed.query(By.directive(BookmarkTextComponent)).componentInstance
        .showMoreText
    )    .toBe(true);
  }));

  it('keeps detail content expanded regardless of preview height', fakeAsync(() => {
    host.showDetail = true;
    render();
    const content = fixture.debugElement.query(
      By.directive(NoteContentComponent)
    );
    content.componentInstance.viewHeight = 500;
    fixture.detectChanges();
    expect(content.componentInstance.partOfList).toBe(false);
    expect(content.nativeElement.querySelector('.less_text_note')).toBeNull();
    expect(
      content.nativeElement.querySelector('.toggle-show-more-button')
    ).toBeNull();
  }));

  it('renders additions, deletions and replacement list streams', fakeAsync(() => {
    render();
    host.bookmarks$.next([bookmark('one'), bookmark('two')]);
    fixture.detectChanges();
    expect(cards().length).toBe(2);
    host.bookmarks$.next([bookmark('two')]);
    fixture.detectChanges();
    expect(cards().length).toBe(1);
    host.bookmarks$ = new BehaviorSubject([bookmark('three')]);
    fixture.detectChanges();
    expect(cards()[0].textContent).toContain('three');
  }));

  it('keeps filtering and query highlighting responsive', fakeAsync(() => {
    host.bookmarks$.next([
      bookmark('one', 'Angular'),
      bookmark('two', 'MongoDB'),
    ]);
    render();
    const filter = fixture.nativeElement.querySelector(
      'input[type="search"]'
    ) as HTMLInputElement;
    filter.value = 'Angular';
    filter.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(cards().length).toBe(1);
    expect(cards()[0].textContent).toContain('Angular');
    host.queryText = 'Angular';
    fixture.detectChanges();
    const card = fixture.debugElement.query(
      By.directive(BookmarkListElementComponent)
    ).componentInstance;
    expect(card.queryText).toBe('Angular');
  }));

  it('updates pinned, read-later and like state even for same-reference user emissions', fakeAsync(() => {
    const value = bookmark('one');
    host.bookmarks$.next([value]);
    render();
    const data = host.userData$.value;
    data.pinned.push({ type: 'bookmark', id: 'one' });
    data.readLater.push('one');
    data.likes.push('one');
    value.likeCount = 7;
    host.userData$.next(data);
    fixture.detectChanges();
    expect(cards()[0].querySelector('[title="Unpin bookmark"]')).not.toBeNull();
    expect(
      cards()[0].querySelector('[title="Remove from Read later"]')
    ).not.toBeNull();
    expect(cards()[0].querySelector('[title="UnLike"]')).not.toBeNull();
    expect(cards()[0].textContent).toContain('7');
  }));

  it('refreshes a clicked card after a synchronous in-place like mutation', fakeAsync(() => {
    host.bookmarks$.next([bookmark('one')]);
    render();
    click('[title="Like"]');
    expect(host.bookmarks$.value[0].likeCount).toBe(1);
    expect(cards()[0].textContent).toContain('1');
  }));

  it('renders delayed user identity and unsubscribes on destruction', fakeAsync(() => {
    const value = bookmark('one');
    value.tags = ['angular'];
    host.bookmarks$.next([value]);
    render();
    expect(
      cards()[0].querySelector(
        '[title="Go to public bookmarks tagged angular"]'
      )
    ).not.toBeNull();
    userInfo$.next({ sub: 'owner' });
    fixture.detectChanges();
    expect(
      cards()[0].querySelector('[title="Search my bookmarks tagged angular"]')
    ).not.toBeNull();
    fixture.destroy();
    expect(userInfo$.observed).toBe(false);
  }));

  it('clears copied feedback and restarts its timer on repeated copies', fakeAsync(() => {
    host.bookmarks$.next([bookmark('one')]);
    render();
    click('[title="Copy link to clipboard"]');
    expect(cards()[0].textContent).toContain('Copied');
    tick(1000);
    click('[title="Copy link to clipboard"]');
    tick(300);
    fixture.detectChanges();
    expect(cards()[0].textContent).toContain('Copied');
    tick(1000);
    fixture.detectChanges();
    expect(cards()[0].textContent).not.toContain('Copied');
  }));

  it('does not show feedback when copying fails and cancels timers on destruction', fakeAsync(() => {
    host.bookmarks$.next([bookmark('one')]);
    render();
    copy.mockReturnValue(false);
    click('[title="Copy link to clipboard"]');
    expect(cards()[0].textContent).not.toContain('Copied');
    copy.mockReturnValue(true);
    click('[title="Copy link to clipboard"]');
    const card = fixture.debugElement.query(
      By.directive(BookmarkListElementComponent)
    ).componentInstance;
    fixture.destroy();
    tick(1400);
    expect(card.copyLinkButtonText).toBe(' Copied');
  }));

  it('renders delayed pagination beneath an otherwise clean OnPush list', fakeAsync(() => {
    host.bookmarks$.next(
      Array.from({ length: environment.PAGINATION_PAGE_SIZE }, (_, i) =>
        bookmark(String(i))
      )
    );
    fixture.detectChanges();
    const pagination = fixture.debugElement.query(
      By.directive(PageNavigationBarComponent)
    ).componentInstance;
    expect(pagination.showPaginationDelayExpired).toBe(false);
    tick(1000);
    fixture.detectChanges();
    expect(pagination.showPaginationDelayExpired).toBe(true);
    expect(
      fixture.nativeElement
        .querySelector('app-page-navigation-bar')
        .textContent.trim().length
    ).toBeGreaterThan(0);
  }));

  it('skips the note subtree on unrelated checks and renders list emissions', fakeAsync(() => {
    const value = note('one');
    const readTitle = vi.fn().mockReturnValue('First note');
    Object.defineProperty(value, 'title', { get: readTitle });
    host.notes$.next([value]);
    render();
    readTitle.mockClear();
    click('.unrelated');
    fixture.detectChanges();
    expect(readTitle).not.toHaveBeenCalled();
    readTitle.mockReturnValue('Changed title');
    host.notes$.next([value]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Changed title');
    const replacement = note('one', 'Updated note');
    host.notes$.next([replacement]);
    render();
    expect(fixture.nativeElement.textContent).toContain('Updated note');
    host.notes$.next([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-note-details')).toBeNull();
  }));

  it('removes a deleted note from the My Notes list in place', fakeAsync(() => {
    host.notes$.next([
      note('remove-from-my-notes', 'Remove from My Notes'),
      note('keep-in-my-notes', 'Keep in My Notes'),
    ]);
    render();

    const list = fixture.debugElement.query(
      By.directive(AsyncNoteListComponent)
    ).componentInstance as AsyncNoteListComponent;
    list.onNoteDeleted(note('remove-from-my-notes'));
    fixture.detectChanges();

    const noteListText = fixture.nativeElement
      .querySelector('app-async-note-list')
      .textContent;
    expect(noteListText).not.toContain('Remove from My Notes');
    expect(noteListText).toContain('Keep in My Notes');
  }));

  it('removes a moderated feed bookmark and search note in place without hiding the same-ID bookmark', fakeAsync(() => {
    admin = true;
    host.showMixed = true;
    host.queryText = 'result';
    host.bookmarks$.next([{ ...bookmark('feed'), userId: 'another' }]);
    host.mixed$.next([
      bookmark('shared-id', 'First result'),
      { ...note('shared-id', 'Second result'), public: true, userId: 'another' },
    ]);
    render();
    userInfo$.next({ sub: 'owner' });
    fixture.detectChanges();
    const list = fixture.debugElement.query(By.directive(AsyncSearchResultListComponent)).componentInstance;
    list.filterText = 'result';
    click('[title="Moderate note"]');
    expect(fixture.nativeElement.querySelector('[title="Moderate note"]')).not.toBeNull();
    reviewResult = 'keep';
    click('[title="Moderate bookmark"]');
    expect(cards().length).toBe(2);
    reviewResult = 'unpublish';
    click('[title="Moderate bookmark"]');
    expect(cards().length).toBe(1);
    reviewResult = 'delete';
    click('[title="Moderate note"]');
    expect(fixture.nativeElement.querySelector('[title="Moderate note"]')).toBeNull();
    expect(cards()[0].textContent).toContain('First result');
    expect(list.filterText).toBe('result');
    expect(list.queryText).toBe('result');
  }));

  it('batches personal badges by type and rejects results for the previous page', fakeAsync(() => {
    host.showMixed = true;
    host.mixed$.next([{ ...bookmark('same'), public: false }, note('same')]);
    render();
    expect(badges).not.toHaveBeenCalled();
    host.personalList = true;
    const pending = new Subject();
    badges.mockReturnValueOnce(pending);
    fixture.detectChanges();
    expect(badges).toHaveBeenCalledExactlyOnceWith('owner', [
      { type: 'bookmark', id: 'same' }, { type: 'note', id: 'same' },
    ]);
    badges.mockReturnValueOnce(of({ entries: [{ type: 'note', id: 'same' }] }));
    host.mixed$.next([{ ...bookmark('same'), public: false }, note('same'), bookmark('public')]);
    fixture.detectChanges();
    userInfo$.next({ sub: 'owner' });
    pending.next({ entries: [{ type: 'bookmark', id: 'same' }] });
    fixture.detectChanges();
    expect(pending.observed).toBe(false);
    expect(badges).toHaveBeenCalledTimes(2);
    expect(cards()[0].textContent).not.toContain('Made private by moderator');
    expect(fixture.nativeElement.querySelector('app-note-details').textContent)
      .toContain('Made private by moderator');
    expect(fixture.nativeElement.querySelector('app-moderation-notice')).toBeNull();
  }));

  it('removes a deleted search note without changing the filter', fakeAsync(() => {
    const removed = note('remove-from-search', 'Remove note');
    host.showMixed = true;
    host.mixed$.next([removed, note('keep-in-search', 'Keep note')]);
    render();

    const list = fixture.debugElement.query(
      By.directive(AsyncSearchResultListComponent)
    ).componentInstance as AsyncSearchResultListComponent;
    const filterInput = fixture.nativeElement.querySelector(
      'app-async-search-result-list input[type="search"]'
    ) as HTMLInputElement;
    filterInput.value = 'note';
    filterInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(list.filterText).toBe('note');
    list.onNoteDeleted(removed);
    fixture.detectChanges();

    const searchText = fixture.nativeElement
      .querySelector('app-async-search-result-list')
      .textContent;
    expect(searchText).not.toContain('Remove note');
    expect(searchText).toContain('Keep note');
    expect(
      fixture.nativeElement.querySelector(
        'app-async-search-result-list input[type="search"]'
      ).value
    ).toBe('note');
  }));

  it('removes deleted bookmarks from shared lists without changing filters', fakeAsync(() => {
    const removed = bookmark('remove-from-list', 'Remove result');
    const remaining = bookmark('keep-in-list', 'Keep result');
    host.bookmarks$.next([removed, remaining]);
    render();

    const filterInput = fixture.nativeElement.querySelector(
      'app-async-bookmark-list input[type="search"]'
    ) as HTMLInputElement;
    filterInput.value = 'result';
    filterInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    fixture.debugElement
      .query(By.directive(BookmarkListElementComponent))
      .componentInstance.bookmarkDeleted.emit(removed);
    fixture.detectChanges();

    const listText = fixture.nativeElement
      .querySelector('app-async-bookmark-list')
      .textContent;
    expect(listText).not.toContain('Remove result');
    expect(listText).toContain('Keep result');
    expect(filterInput.value).toBe('result');
    expect(host.bookmarks$.value).toEqual([removed, remaining]);

    host.bookmarks$.next([removed, remaining]);
    fixture.detectChanges();
    expect(
      fixture.nativeElement
        .querySelector('app-async-bookmark-list')
        .textContent
    ).not.toContain('Remove result');
  }));

  it('removes deleted search bookmarks without changing the filter', fakeAsync(() => {
    const removed = bookmark('remove-from-search', 'Remove result');
    const remaining = bookmark('keep-in-search', 'Keep result');
    host.showMixed = true;
    host.mixed$.next([removed, remaining]);
    render();

    const list = fixture.debugElement.query(
      By.directive(AsyncSearchResultListComponent)
    ).componentInstance as AsyncSearchResultListComponent;
    list.filterText = 'result';
    fixture.detectChanges();
    fixture.debugElement
      .query(By.directive(BookmarkListElementComponent))
      .componentInstance.bookmarkDeleted.emit(removed);
    fixture.detectChanges();

    const searchText = fixture.nativeElement
      .querySelector('app-async-search-result-list')
      .textContent;
    expect(searchText).not.toContain('Remove result');
    expect(searchText).toContain('Keep result');
    expect(list.filterText).toBe('result');
  }));

  it('shows an empty-results message after deleting the last search bookmark', fakeAsync(() => {
    const removed = bookmark('last-search-result', 'Last result');
    host.showMixed = true;
    host.searchResultsPage = true;
    host.queryText = 'last result';
    host.mixed$.next([removed]);
    render();

    fixture.debugElement
      .query(By.directive(BookmarkListElementComponent))
      .componentInstance.bookmarkDeleted.emit(removed);
    fixture.detectChanges();

    const emptyState: HTMLElement = fixture.nativeElement.querySelector(
      'app-async-search-result-list .no-search-results'
    );
    expect(emptyState).not.toBeNull();
    expect(emptyState.textContent).toContain('last result');
  }));

  it('renders note clipboard promise and timer updates and zoom events', fakeAsync(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    host.notes$.next([note('one')]);
    render();
    click('[title="Copy markdown content"]');
    flushMicrotasks();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Copied');
    tick(1300);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Copied');
    click('[title="Zoom in"]');
    expect(
      fixture.nativeElement.querySelector('.zoom-indicator').textContent
    ).toContain('110%');
  }));

  it('preserves inline checklist updates and rollback on HTTP failure', fakeAsync(() => {
    const value = note('one');
    value.content = '- [ ] Task';
    host.notes$.next([value]);
    render();
    click('input.note-task-checkbox');
    expect(value.content).toBe('- [x] Task');
    noteUpdate$.error(new Error('Save failed'));
    fixture.detectChanges();
    expect(value.content).toBe('- [ ] Task');
    expect(
      fixture.nativeElement.querySelector('input.note-task-checkbox').checked
    ).toBe(false);
  }));

  it('preserves delayed headings and scroll-spy changes on the Default note details page', fakeAsync(() => {
    host.showDetail = true;
    fixture.detectChanges();
    const headings = fixture.nativeElement.querySelectorAll('h1');
    vi.spyOn(headings[0], 'getBoundingClientRect').mockReturnValue({
      top: 0,
    } as DOMRect);
    const secondPosition = vi.spyOn(
      headings[1],
      'getBoundingClientRect'
    ).mockReturnValue({ top: 200 } as DOMRect);
    vi.spyOn(
      document.documentElement,
      'scrollHeight',
      'get'
    ).mockReturnValue(10000);
    render();
    // Creating the TOC after the headings render may schedule one more setup.
    tick(100);
    fixture.detectChanges();
    const tocDebug = fixture.debugElement.query(By.directive(NoteTocComponent));
    const toc = tocDebug.componentInstance as NoteTocComponent;
    expect(toc.headings.map((heading) => heading.text)).toContain('Second');
    expect(tocDebug.nativeElement.textContent).toContain('Second');
    expect(toc.activeHeadingId).toBe('first');
    expect(
      tocDebug.nativeElement.querySelector('.toc-active').textContent
    ).toContain('First');
    secondPosition.mockReturnValue({ top: 0 } as DOMRect);
    window.dispatchEvent(new Event('scroll'));
    tick(20);
    fixture.detectChanges();
    expect(toc.activeHeadingId).toBe('second');
    expect(
      tocDebug.nativeElement.querySelector('.toc-active').textContent
    ).toContain('Second');
  }));
});
