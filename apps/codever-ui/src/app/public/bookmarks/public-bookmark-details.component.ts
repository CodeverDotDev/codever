import {
  Component,
  OnDestroy,
  OnInit,
  ChangeDetectionStrategy,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { Bookmark } from '../../core/model/bookmark';
import { PublicBookmarksService } from './public-bookmarks.service';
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

@Component({
  selector: 'app-public-bookmark-details',
  templateUrl: './public-bookmark-details.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    BookmarkListElementComponent,
    EntryLoadErrorComponent,
    AsyncPipe,
  ],
})
export class PublicBookmarkDetailsComponent implements OnInit, OnDestroy {
  showMoreText = false;
  bookmark$: Observable<Bookmark>;
  loadError: EntryLoadError | null = null;

  /** Latest loaded bookmark, exposed to the `k+k` shortcut context. */
  private currentBookmark: Bookmark | null = null;
  private readonly shortcutContext: BookmarkShortcutContext = {
    priority: MAIN_LINK_SHORTCUT_PRIORITY.DETAILS,
    getSingleVisibleBookmark: () => this.currentBookmark,
    isUserLoggedIn: () => this.authenticationService.isLoggedIn(),
  };

  constructor(
    private publicBookmarksService: PublicBookmarksService,
    private route: ActivatedRoute,
    private authenticationService: AuthenticationService,
    private mainLinkShortcutService: MainLinkShortcutService
  ) {}

  ngOnInit() {
    this.mainLinkShortcutService.register(this.shortcutContext);
    this.load();
  }

  load(): void {
    this.loadError = null;
    const source$ = !window.history.state?.bookmark
      ? this.publicBookmarksService.getPublicBookmarkById(
          this.route.snapshot.paramMap.get('id')
        )
      : of(window.history.state.bookmark as Bookmark);

    this.bookmark$ = source$.pipe(
      catchError((error: unknown) => {
        this.loadError = toEntryLoadError(error);
        return of(null);
      }),
      tap((bookmark) => (this.currentBookmark = bookmark))
    );
  }

  onUnavailable(): void {
    const state = window.history.state;
    if (state?.bookmark && state.bookmark._id === this.currentBookmark?._id) {
      window.history.replaceState({ ...state, bookmark: null }, '');
    }
    this.currentBookmark = null;
    this.bookmark$ = of(null);
    this.loadError = 'not-found';
  }

  ngOnDestroy() {
    this.mainLinkShortcutService.unregister(this.shortcutContext);
  }
}
