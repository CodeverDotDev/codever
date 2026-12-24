import {
  Component,
  OnDestroy,
  OnInit,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Bookmark } from '../../core/model/bookmark';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { combineLatest, Observable, of, Subscription } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  map,
  startWith,
  tap,
} from 'rxjs/operators';
import { UserData } from '../../core/model/user-data';
import { UserInfoStore } from '../../core/user/user-info.store';
import { UserDataStore } from '../../core/user/userdata.store';
import { PersonalBookmarksService } from '../../core/personal-bookmarks.service';
import { AuthenticationService } from '../../core/auth/authentication.service';
import {
  BookmarkShortcutContext,
  MAIN_LINK_SHORTCUT_PRIORITY,
  MainLinkShortcutService,
} from '../../core/shortcut/main-link-shortcut.service';
import { BookmarkListElementComponent } from '../../shared/bookmark-list-element/bookmark-list-element.component';
import {
  EntryLoadError,
  EntryLoadErrorComponent,
  toEntryLoadError,
} from '../../shared/entry-load-error/entry-load-error.component';
import { AsyncPipe } from '@angular/common';
import { takeUndoLastSave } from '../../shared/undo-last-save/undo-last-save';

@Component({
  selector: 'app-bookmark-details',
  templateUrl: './bookmark-details.component.html',
  styleUrls: ['./bookmark-details.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    BookmarkListElementComponent,
    EntryLoadErrorComponent,
    AsyncPipe,
    RouterLink,
  ],
})
export class BookmarkDetailsComponent implements OnInit, OnDestroy {
  bookmark$: Observable<Bookmark>;
  userData$: Observable<UserData>;
  popup: string;
  loadError: EntryLoadError | null = null;
  /** The bookmark from before the save that opened this page, if any. */
  undoLastSave: Bookmark | null = null;

  /** Latest loaded bookmark, exposed to the `k+k` shortcut context. */
  private currentBookmark: Bookmark | null = null;
  private routeSubscription: Subscription;
  private userId: string;
  private bookmarkId: string;
  private readonly shortcutContext: BookmarkShortcutContext = {
    priority: MAIN_LINK_SHORTCUT_PRIORITY.DETAILS,
    getSingleVisibleBookmark: () => this.currentBookmark,
    isUserLoggedIn: () => this.authenticationService.isLoggedIn(),
  };

  constructor(
    private route: ActivatedRoute,
    private userInfoStore: UserInfoStore,
    private userDataStore: UserDataStore,
    private personalBookmarksService: PersonalBookmarksService,
    private authenticationService: AuthenticationService,
    private mainLinkShortcutService: MainLinkShortcutService
  ) {}

  onLastSaveUndone(bookmark: Bookmark): void {
    this.undoLastSave = null;
    this.currentBookmark = bookmark;
    this.bookmark$ = of(bookmark);
  }

  retry(): void {
    this.loadBookmark(this.userId, this.bookmarkId);
  }

  ngOnInit() {
    this.popup = this.route.snapshot.queryParamMap.get('popup');
    this.mainLinkShortcutService.register(this.shortcutContext);

    // The router reuses this component when only the :id changes (e.g. a
    // pinned or history link to another bookmark), so follow the route
    // parameter instead of reading it once from the snapshot.
    const bookmarkId$ = this.route.paramMap.pipe(
      map((params) => params.get('id')),
      distinctUntilChanged()
    );
    this.routeSubscription = combineLatest([
      this.userInfoStore.getUserInfoOidc$(),
      bookmarkId$,
    ]).subscribe(([userInfo, bookmarkId]) =>
      this.loadBookmark(userInfo.sub, bookmarkId)
    );
  }

  /** Loads the bookmark with the given id from the API; runs again on every id change. */
  private loadBookmark(userId: string, bookmarkId: string): void {
    if (this.bookmarkId !== bookmarkId) {
      this.undoLastSave = takeUndoLastSave<Bookmark>(bookmarkId);
      this.currentBookmark = null;
      if (this.bookmarkId !== undefined) {
        window.scrollTo(0, 0);
      }
      this.bookmarkId = bookmarkId;
    }
    this.userId = userId;
    this.loadError = null;
    this.userData$ = this.userDataStore.getUserData$();

    // Always fetch the latest version from the API so edits made elsewhere
    // (e.g. on another device) are reflected. A bookmark passed through
    // router state (e.g. from the pinned / quick-access panel, history or
    // search results) can be stale, so it is only used as an instant
    // placeholder while the fresh copy loads, and only when it is the
    // requested bookmark.
    const stateBookmark: Bookmark = window.history.state?.bookmark;
    const placeholder =
      stateBookmark?._id === bookmarkId ? stateBookmark : null;
    const freshBookmark$ = this.personalBookmarksService
      .getPersonalBookmarkById(userId, bookmarkId)
      .pipe(
        catchError((error: unknown) => {
          this.loadError = toEntryLoadError(error);
          // a deleted bookmark must not stay visible as a stale copy
          return of(this.loadError === 'not-found' ? null : placeholder);
        })
      );
    this.bookmark$ = (
      placeholder ? freshBookmark$.pipe(startWith(placeholder)) : freshBookmark$
    ).pipe(tap((bookmark) => (this.currentBookmark = bookmark)));
  }

  ngOnDestroy() {
    this.routeSubscription?.unsubscribe();
    this.mainLinkShortcutService.unregister(this.shortcutContext);
  }

  closeDialog() {
    window.close();
  }
}
