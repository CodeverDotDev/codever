import { afterEach, describe, expect, it, vi } from 'vitest';
import { waitForAsync, ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { UNDO_LAST_SAVE_STATE_KEY } from '../../shared/undo-last-save/undo-last-save';
import { HttpErrorResponse } from '@angular/common/http';
import { BehaviorSubject, EMPTY, of, throwError } from 'rxjs';
import { Bookmark } from '../../core/model/bookmark';
import { BookmarkListElementComponent } from '../../shared/bookmark-list-element/bookmark-list-element.component';

import { BookmarkDetailsComponent } from './bookmark-details.component';
import { UserInfoStore } from '../../core/user/user-info.store';
import { UserDataStore } from '../../core/user/userdata.store';
import { PersonalBookmarksService } from '../../core/personal-bookmarks.service';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { MainLinkShortcutService } from '../../core/shortcut/main-link-shortcut.service';
import { PublicBookmarkDetailsComponent } from '../../public/bookmarks/public-bookmark-details.component';
import { PublicBookmarksService } from '../../public/bookmarks/public-bookmarks.service';

describe('BookmarkDetailsComponent', () => {
  let component: BookmarkDetailsComponent;
  let fixture: ComponentFixture<BookmarkDetailsComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [BookmarkDetailsComponent],
      providers: [
        provideRouter([]),
        { provide: UserInfoStore, useValue: { getUserInfoOidc$: () => EMPTY } },
        { provide: UserDataStore, useValue: {} },
        { provide: PersonalBookmarksService, useValue: {} },
        { provide: AuthenticationService, useValue: { isLoggedIn: () => false } },
        {
          provide: MainLinkShortcutService,
          useValue: { register: vi.fn(), unregister: vi.fn() },
        },
      ],
    }).compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(BookmarkDetailsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

@Component({
  selector: 'app-bookmark-list-element',
  template: `<div class="bookmark-stub">{{ bookmark?.description }}</div>
    @if (undoLastSave) {
      <button class="undo-stub" (click)="lastSaveUndone.emit(undoLastSave)"></button>
    }
    <button class="reorder-stub" (click)="copyableFieldsReordered.emit(bookmark)"></button>`,
})
class BookmarkListElementStubComponent {
  @Input() bookmark?: Bookmark;
  @Input() isPublicView = false;
  @Output() publicEntryRemoved = new EventEmitter();
  @Input() userData$: unknown;
  @Input() isDetailsPage = false;
  @Input() showMoreText = false;
  @Input() undoLastSave: Bookmark | null = null;
  @Output() lastSaveUndone = new EventEmitter<Bookmark>();
  @Output() copyableFieldsReordered = new EventEmitter<Bookmark>();
}

const owned: Bookmark = {
  _id: 'b1',
  name: 'Bookmark',
  location: 'https://example.com',
  description: 'current description',
  tags: [],
  userId: 'owner',
  public: false,
} as Bookmark;
const beforeSave = { ...owned, description: 'description before save' } as Bookmark;

describe('Public bookmark moderation', () => {
  afterEach(() => window.history.replaceState({}, ''));

  it('discards an unavailable public bookmark, including the shortcut and navigation copy', () => {
    window.history.replaceState({ bookmark: { ...owned, public: true }, navigationId: 1 }, '');
    const register = vi.fn();
    TestBed.configureTestingModule({
      imports: [PublicBookmarkDetailsComponent],
      providers: [
        provideRouter([]),
        { provide: PublicBookmarksService, useValue: {} },
        { provide: AuthenticationService, useValue: { isLoggedIn: () => true } },
        { provide: MainLinkShortcutService, useValue: { register, unregister: vi.fn() } },
      ],
    });
    TestBed.overrideComponent(PublicBookmarkDetailsComponent, {
      remove: { imports: [BookmarkListElementComponent] },
      add: { imports: [BookmarkListElementStubComponent] },
    });
    const detail = TestBed.createComponent(PublicBookmarkDetailsComponent);
    detail.detectChanges();
    const shortcut = register.mock.calls[0][0];
    expect(shortcut.getSingleVisibleBookmark()._id).toBe('b1');
    detail.debugElement.children[0].children[0].triggerEventHandler('publicEntryRemoved', {});
    detail.detectChanges();
    expect(detail.nativeElement.querySelector('.bookmark-stub')).toBeNull();
    expect(detail.nativeElement.textContent).toContain('Bookmark not found');
    expect(shortcut.getSingleVisibleBookmark()).toBeNull();
    expect(window.history.state).toEqual({ bookmark: null, navigationId: 1 });
  });
});

describe('BookmarkDetailsComponent undo last save', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [BookmarkDetailsComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: 'b1' })),
            snapshot: { queryParamMap: convertToParamMap({}) },
          },
        },
        {
          provide: UserInfoStore,
          useValue: { getUserInfoOidc$: () => of({ sub: 'owner' }) },
        },
        { provide: UserDataStore, useValue: { getUserData$: () => of(null) } },
        {
          provide: PersonalBookmarksService,
          useValue: { getPersonalBookmarkById: () => of(owned) },
        },
        { provide: AuthenticationService, useValue: { isLoggedIn: () => true } },
        {
          provide: MainLinkShortcutService,
          useValue: { register: vi.fn(), unregister: vi.fn() },
        },
      ],
    });
    TestBed.overrideComponent(BookmarkDetailsComponent, {
      remove: { imports: [BookmarkListElementComponent] },
      add: { imports: [BookmarkListElementStubComponent] },
    });
  });
  afterEach(() => window.history.replaceState({}, ''));

  const failWith = (status: number) =>
    vi
      .spyOn(TestBed.inject(PersonalBookmarksService), 'getPersonalBookmarkById')
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status })));

  it('says that a bookmark does not exist, also with a stale copy', () => {
    window.history.replaceState({ bookmark: owned }, '');
    failWith(404);
    const fixture = TestBed.createComponent(BookmarkDetailsComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.bookmark-stub')).toBeNull();
    expect(element.querySelector('[role=alert]').textContent).toContain(
      'Bookmark not found'
    );
    expect(element.querySelector('[role=alert] a').getAttribute('href')).toBe(
      '/dashboard/bookmarks'
    );
  });

  it('keeps the copy it has when loading fails, and can retry', () => {
    window.history.replaceState({ bookmark: owned }, '');
    failWith(503);
    const fixture = TestBed.createComponent(BookmarkDetailsComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.bookmark-stub')).not.toBeNull();
    expect(element.querySelector('[role=alert]').textContent).toContain(
      'could not be loaded'
    );

    element.querySelector<HTMLElement>('[role=alert] button').click();
    fixture.detectChanges();
    expect(element.querySelector('[role=alert]')).toBeNull();
    expect(element.querySelector('.bookmark-stub')).not.toBeNull();
  });

  const undoStub = (fixture: ComponentFixture<BookmarkDetailsComponent>) =>
    fixture.nativeElement.querySelector('.undo-stub') as HTMLButtonElement | null;

  it('offers the undo handed over by the editor and shows the result', () => {
    window.history.replaceState({ [UNDO_LAST_SAVE_STATE_KEY]: beforeSave }, '');
    const fixture = TestBed.createComponent(BookmarkDetailsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('current description');

    undoStub(fixture)?.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('description before save');
    expect(undoStub(fixture)).toBeNull();
  });

  it('ends the undo offer once a new field order is saved', () => {
    window.history.replaceState({ [UNDO_LAST_SAVE_STATE_KEY]: beforeSave }, '');
    const fixture = TestBed.createComponent(BookmarkDetailsComponent);
    fixture.detectChanges();
    expect(undoStub(fixture)).not.toBeNull();

    (fixture.nativeElement.querySelector('.reorder-stub') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(undoStub(fixture)).toBeNull();
  });

  it('offers no undo when the page was not opened by a save', () => {
    window.history.replaceState({}, '');
    const fixture = TestBed.createComponent(BookmarkDetailsComponent);
    fixture.detectChanges();

    expect(undoStub(fixture)).toBeNull();
  });
});

describe('BookmarkDetailsComponent switching to another bookmark', () => {
  const second = { ...owned, _id: 'b2', description: 'second description' } as Bookmark;
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let getPersonalBookmarkById: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    paramMap$ = new BehaviorSubject(convertToParamMap({ id: 'b1' }));
    getPersonalBookmarkById = vi.fn((_userId: string, id: string) =>
      of(id === 'b2' ? second : owned)
    );
    TestBed.configureTestingModule({
      imports: [BookmarkDetailsComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$,
            snapshot: { queryParamMap: convertToParamMap({}) },
          },
        },
        {
          provide: UserInfoStore,
          useValue: { getUserInfoOidc$: () => of({ sub: 'owner' }) },
        },
        { provide: UserDataStore, useValue: { getUserData$: () => of(null) } },
        { provide: PersonalBookmarksService, useValue: { getPersonalBookmarkById } },
        { provide: AuthenticationService, useValue: { isLoggedIn: () => true } },
        {
          provide: MainLinkShortcutService,
          useValue: { register: vi.fn(), unregister: vi.fn() },
        },
      ],
    });
    TestBed.overrideComponent(BookmarkDetailsComponent, {
      remove: { imports: [BookmarkListElementComponent] },
      add: { imports: [BookmarkListElementStubComponent] },
    });
  });
  afterEach(() => window.history.replaceState({}, ''));

  it('loads and shows the new bookmark when only the id changes', () => {
    const fixture = TestBed.createComponent(BookmarkDetailsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('current description');

    paramMap$.next(convertToParamMap({ id: 'b2' }));
    fixture.detectChanges();

    expect(getPersonalBookmarkById).toHaveBeenLastCalledWith('owner', 'b2');
    expect(fixture.nativeElement.textContent).toContain('second description');
    expect(fixture.nativeElement.textContent).not.toContain('current description');
  });

  it('does not show a router-state bookmark that belongs to the previous id', () => {
    window.history.replaceState({ bookmark: owned }, '');
    getPersonalBookmarkById.mockImplementation(() => EMPTY);
    const fixture = TestBed.createComponent(BookmarkDetailsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('current description');

    paramMap$.next(convertToParamMap({ id: 'b2' }));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('current description');
  });
});
