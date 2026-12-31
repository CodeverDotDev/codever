import {
  Component,
  Injector,
  Input,
  OnDestroy,
  OnInit,
  ChangeDetectionStrategy,
  signal,
} from '@angular/core';
import { Observable, of, Subscription } from 'rxjs';
import { Bookmark } from '../../core/model/bookmark';
import { ActivatedRoute } from '@angular/router';
import { UserData } from '../../core/model/user-data';
import { MatDialog } from '@angular/material/dialog';
import { UserDataWatchedTagsStore } from '../../core/user/userdata.watched-tags.store';
import { TagFollowingBaseComponent } from '../tag-following-base-component/tag-following-base.component';
import { Note } from '../../core/model/note';
import { UserDataResource } from '../../core/model/user-data-resource.type';
import { AuthenticationService } from '../../core/auth/authentication.service';
import {
  BookmarkShortcutContext,
  MAIN_LINK_SHORTCUT_PRIORITY,
  MainLinkShortcutService,
} from '../../core/shortcut/main-link-shortcut.service';
import {
  ActivatableType,
  activationHintLabel,
  singleVisibleResource,
} from '../../core/shortcut/resource-activation.util';
import { FormsModule } from '@angular/forms';
import { BookmarkListElementComponent } from '../bookmark-list-element/bookmark-list-element.component';
import { NoteDetailsComponent } from '../note-details/note-details.component';
import { PageNavigationBarComponent } from '../page-navigation-bar/page-navigation-bar.component';
import { AsyncPipe } from '@angular/common';
// Used imperatively in code (not in the template), so it stays out of `imports`.
import { ResourceFilterPipe } from '../pipe/resource-filter.pipe';
import { ModerationBadgesPipe } from '../pipe/moderation-badges.pipe';

@Component({
  selector: 'app-async-search-result-list',
  templateUrl: './async-search-result-list.component.html',
  styleUrls: ['./async-search-result-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    BookmarkListElementComponent,
    NoteDetailsComponent,
    PageNavigationBarComponent,
    AsyncPipe,
    ModerationBadgesPipe,
  ],
})
export class AsyncSearchResultListComponent
  extends TagFollowingBaseComponent
  implements OnInit, OnDestroy
{
  declare verifyForWatchedTag: Observable<string>; // used to avoid looking in watchedTags for other tags in the html template

  @Input()
  searchResults$: Observable<UserDataResource[]>;

  @Input()
  personalList = false;

  @Input()
  queryText: string; // used for highlighting search terms in the bookmarks list

  @Input()
  userData$: Observable<UserData>;

  @Input()
  callerPagination: string;

  @Input()
  showPagination = true;

  @Input()
  isSearchResultsPage = false;

  readonly route: ActivatedRoute;

  @Input()
  currentPage = 1;

  @Input()
  showFilterBox = true;
  filterText = '';
  private readonly hiddenEntries = signal(new Set<string>());

  /**
   * Search results activate bookmarks only. A matching note already renders its
   * content inline and auto-expands when it is the sole result, so navigating
   * away would leave a page that is already showing it.
   */
  readonly activatableTypes: ActivatableType[] = ['bookmark'];

  private readonly authenticationService: AuthenticationService;
  private readonly mainLinkShortcutService: MainLinkShortcutService;
  private readonly resourceFilter = new ResourceFilterPipe();

  /** Snapshot of the current results, used to resolve shortcuts. */
  private searchResultsSnapshot: UserDataResource[] = [];
  private searchResultsSubscription: Subscription;

  private readonly shortcutContext: BookmarkShortcutContext = {
    priority: MAIN_LINK_SHORTCUT_PRIORITY.SEARCH,
    getSingleVisibleBookmark: () => this.singleVisibleBookmark(),
    isUserLoggedIn: () => this.authenticationService.isLoggedIn(),
  };

  constructor(
    private injector: Injector,
    public userDataWatchedTagsStore: UserDataWatchedTagsStore,
    public loginDialog: MatDialog
  ) {
    super(loginDialog, userDataWatchedTagsStore);
    this.route = <ActivatedRoute>this.injector.get(ActivatedRoute);
    this.authenticationService = this.injector.get(AuthenticationService);
    this.mainLinkShortcutService = this.injector.get(MainLinkShortcutService);
  }

  ngOnInit(): void {
    this.searchResultsSubscription = this.searchResults$?.subscribe(
      (results) => (this.searchResultsSnapshot = results || [])
    );
    // Only the dedicated search results page participates in the global k+k
    // sequence; other reuses (e.g. the home tabs) still support Enter.
    if (this.isSearchResultsPage) {
      this.mainLinkShortcutService.register(this.shortcutContext);
    }
  }

  ngOnDestroy(): void {
    this.searchResultsSubscription?.unsubscribe();
    this.mainLinkShortcutService.unregister(this.shortcutContext);
  }

  isBookmark(searchResult: UserDataResource): searchResult is Bookmark {
    return searchResult.type === 'bookmark';
  }

  isNote(searchResult: UserDataResource): searchResult is Note {
    return searchResult.type === 'note';
  }

  of<T>(searchResult: T): Observable<T> {
    return of(searchResult);
  }

  onNoteDeleted(note: Note): void {
    this.hideEntry('note', note._id);
  }

  onBookmarkDeleted(bookmark: Bookmark): void {
    this.hideEntry('bookmark', bookmark._id);
  }

  hideEntry(type: 'bookmark' | 'note', id: string): void {
    if (id) {
      this.hiddenEntries.update((ids) => new Set(ids).add(`${type}:${id}`));
    }
  }

  visibleSearchResults(results: UserDataResource[]): UserDataResource[] {
    const hidden = this.hiddenEntries();
    return this.resourceFilter
      .transform(results, this.filterText)
      .filter((entry) => !hidden.has(`${entry.type}:${entry._id}`));
  }

  /**
   * Enter in the focused filter activates the only visible bookmark. Notes are
   * deliberately not activated here (see {@link activatableTypes}).
   */
  onFilterEnter(): void {
    const bookmark = this.singleVisibleBookmark();
    if (bookmark) {
      this.mainLinkShortcutService.activateResource(
        bookmark,
        this.authenticationService.isLoggedIn(),
        this.activatableTypes
      );
    }
  }

  /** The single visible bookmark after filtering, or null when ambiguous. */
  private singleVisibleBookmark(): Bookmark | null {
    return singleVisibleResource(
      this.visibleSearchResults(this.searchResultsSnapshot),
      this.activatableTypes
    ) as Bookmark | null;
  }

  /** Hint label for the focused filter, or null when Enter would do nothing. */
  get filterActivationHint(): ActivatableType | null {
    return activationHintLabel(this.singleVisibleBookmark());
  }
}
