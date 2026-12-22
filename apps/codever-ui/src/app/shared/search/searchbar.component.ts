import { Observable, Subject } from 'rxjs';

import { filter, takeUntil } from 'rxjs/operators';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
} from '@angular/core';
import {
  FormsModule,
  ReactiveFormsModule,
  UntypedFormControl,
} from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { Search, UserData } from '../../core/model/user-data';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { UserDataStore } from '../../core/user/userdata.store';
import { LoginRequiredDialogComponent } from '../dialog/login-required-dialog/login-required-dialog.component';
import { SearchNotificationService } from '../../core/search-notification.service';
import { SearchDomain } from '../../core/model/search-domain.enum';
import { AddTagFilterToSearchDialogComponent } from './add-tag-filter-dialog/add-tag-filter-to-search-dialog.component';
import { DialogMeasurementsHelper } from '../../core/helper/dialog-measurements.helper';
import iziToast, { IziToastSettings } from 'izitoast';
import { LatestSearchClickNotificationService } from '../../core/latest-search-click.notification.service';
import {
  SearchPanelComponent,
  SearchRemoval,
} from './search-panel/search-panel.component';
import {
  activeScopes,
  insertScopeAt,
  Scope,
  scopeSuggestionId,
  ScopeSuggestions,
  scopeSuggestionsAt,
  toggleScope,
} from './search-scope-chips';

const NO_SCOPE_SUGGESTIONS: ScopeSuggestions = {
  scopes: [],
  typed: false,
  start: 0,
  end: 0,
};
const CURSOR_KEYS = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];

export const MOBILE_SEARCH_QUERY = '(max-width: 991.98px)';

@Component({
  selector: 'app-searchbar',
  templateUrl: './searchbar.component.html',
  styleUrls: ['./searchbar.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    ReactiveFormsModule,
    CdkConnectedOverlay,
    CdkOverlayOrigin,
    SearchPanelComponent,
    NgTemplateOutlet,
  ],
})
export class SearchbarComponent implements OnInit, OnDestroy, AfterViewInit {
  @Input()
  context: string;

  @Output()
  searchTriggered = new EventEmitter<boolean>();

  @Output()
  searchTextCleared = new EventEmitter<boolean>();

  @ViewChild('publicSearchBox') searchBoxField: ElementRef;
  @ViewChild('searchOrigin', { read: ElementRef }) searchOrigin: ElementRef;
  @ViewChild(SearchPanelComponent) panel: SearchPanelComponent;

  _userData: UserData;

  searchControl = new UntypedFormControl();
  searchBoxText: string; // holds the value in the search box
  public showNotFound = false;

  userIsLoggedIn = false;
  userId: string;

  autocompleteSearches: Search[] = [];
  recentSearches: Search[] = [];

  isFocusOnSearchControl = false;

  hover = false;

  searchDomain = SearchDomain.ALL_PUBLIC.valueOf();

  currentPage: number;
  callerPaginationSearchResults = 'search-results';

  isMobile = false;
  panelOpen = false;
  sheetOpen = false;
  sheetTop = 0;
  overlayWidth: number | undefined;
  onSearchPage = false;

  readonly panelListId = 'search-panel-list';

  private suppressFocusOpen = false;
  /** The search box had the focus when the window lost it. */
  private focusRestoredOnReturn = false;

  private ngUnsubscribe = new Subject<void>();

  constructor(
    private router: Router,
    private elementRef: ElementRef<HTMLElement>,
    private changeDetectorRef: ChangeDetectorRef,
    private breakpointObserver: BreakpointObserver,
    private searchNotificationService: SearchNotificationService,
    private keycloakService: AuthenticationService,
    private userDataStore: UserDataStore,
    private latestSearchClickNotificationService: LatestSearchClickNotificationService,
    private dialogMeasurementsHelper: DialogMeasurementsHelper,
    private addTagsToSearchDialog: MatDialog,
    private loginDialog: MatDialog
  ) {}

  ngOnDestroy() {
    this.ngUnsubscribe.next();
    this.ngUnsubscribe.complete();
  }

  @Input()
  set userData$(userData$: Observable<UserData>) {
    if (userData$) {
      userData$.pipe(takeUntil(this.ngUnsubscribe)).subscribe((userData) => {
        this.userId = userData.userId;
        this._userData = userData;
        this.autocompleteSearches = userData.searches ?? [];
        this.updateRecentSearches();
      });
    }
  }

  get panelVisible(): boolean {
    return this.isMobile ? this.sheetOpen : this.panelOpen;
  }

  get placeholder(): string {
    const domain =
      this.searchDomain === SearchDomain.ALL_MINE ? 'personal' : 'public';
    return `Search ${domain} (Ctrl/Cmd+K)`;
  }

  private updateRecentSearches() {
    const searchText: string | null = this.searchControl.value;
    this.recentSearches = searchText
      ? this._filter(searchText)
      : this.autocompleteSearches.filter(
          (item) => item.searchDomain === this.searchDomain
        );
  }

  private _filter(value: string): Search[] {
    const filterValue = value.toLowerCase();

    return this.autocompleteSearches.filter(
      (search) =>
        this.includesFilterValues(search, filterValue) &&
        search.searchDomain === this.searchDomain
    );
  }

  private includesFilterValues(search: Search, filterValue: string) {
    return filterValue
      .split(' ')
      .every((element) => search.text.toLowerCase().includes(element));
  }

  ngOnInit(): void {
    const isLoggedIn = this.keycloakService.isLoggedIn();
    if (isLoggedIn) {
      this.userIsLoggedIn = true;
      this.searchDomain = SearchDomain.ALL_MINE;
      this.updateRecentSearches();
    }

    this.breakpointObserver
      .observe(MOBILE_SEARCH_QUERY)
      .pipe(takeUntil(this.ngUnsubscribe))
      .subscribe((state) => {
        this.isMobile = state.matches;
        if (this.isMobile) {
          this.panelOpen = false;
        } else {
          this.sheetOpen = false;
        }
      });

    this.onSearchPage = this.isSearchUrl(this.router.url);
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntil(this.ngUnsubscribe)
      )
      .subscribe((event: NavigationEnd) => {
        this.onSearchPage = this.isSearchUrl(event.urlAfterRedirects);
      });

    this.searchNotificationService.searchTriggeredFromNavbar$
      .pipe(takeUntil(this.ngUnsubscribe))
      .subscribe((searchData) => {
        this.searchDomain = searchData.searchDomain;
        this.searchControl.setValue(searchData.searchText);
        this.updateRecentSearches();
      });

    this.searchNotificationService.searchBarPrefill$
      .pipe(takeUntil(this.ngUnsubscribe))
      .subscribe((searchText) => this.prefillSearchBox(searchText));

    this.latestSearchClickNotificationService.latestSearchesClickSource$
      .pipe(takeUntil(this.ngUnsubscribe))
      .subscribe((text) => {
        if (text === 'click on latest searches') {
          this.focusAndSelectSearchBox();
        }
      });

    this.searchControl.valueChanges
      .pipe(takeUntil(this.ngUnsubscribe))
      .subscribe((value: string | null) => {
        this.onSearchTextChanged(value);
        // Typing shows the panel, also after the silent page-load autofocus.
        if (this.isFocusOnSearchControl) {
          this.openPanel();
        }
      });
  }

  /** Side effects of a text change, shared by typing and the Escape clear. */
  private onSearchTextChanged(value: string | null) {
    this.searchBoxText = value;
    this.updateRecentSearches();
    this.panel?.resetActiveOption();
    this.updateScopeSuggestions();
  }

  scopeSuggestions: ScopeSuggestions = NO_SCOPE_SUGGESTIONS;

  /** The option Enter/Tab picks: a highlighted or preselected suggestion. */
  private get selectedScopeSuggestion(): Scope | null {
    if (!this.panelVisible) {
      return null;
    }
    if (this.panel?.hasActiveOption) {
      return this.panel.activeScope;
    }
    return this.scopeSuggestions.typed
      ? this.scopeSuggestions.scopes[0] ?? null
      : null;
  }

  get activeOptionId(): string | null {
    if (!this.panelVisible) {
      return null;
    }
    if (this.panel?.hasActiveOption) {
      return this.panel.activeOptionId;
    }
    const preselected = this.selectedScopeSuggestion;
    return preselected ? scopeSuggestionId(preselected) : null;
  }

  updateScopeSuggestions() {
    const value: string = this.searchControl.value ?? '';
    const input: HTMLInputElement | undefined =
      this.searchBoxField?.nativeElement;
    const cursor =
      input && input.value === value && input.selectionStart !== null
        ? input.selectionStart
        : value.length;
    const suggestions = scopeSuggestionsAt(value, cursor);
    this.scopeSuggestions =
      suggestions.scopes.length > 0 ? suggestions : NO_SCOPE_SUGGESTIONS;
  }

  onSearchBoxKeyup(event: KeyboardEvent) {
    if (CURSOR_KEYS.includes(event.key)) {
      this.updateScopeSuggestions();
    }
  }

  onSearchBoxClick() {
    this.updateScopeSuggestions();
    this.openPanel();
  }

  onScopeSuggestionSelected(scope: Scope) {
    if (!this.userIsLoggedIn) {
      this.showLoginRequiredDialog(
        'You need to be logged in to search in your personal lists'
      );
      return;
    }
    const { text, cursor } = insertScopeAt(
      this.searchControl.value,
      this.scopeSuggestions,
      scope
    );
    this.setSearchBoxText(text);
    this.focusSearchBoxAt(cursor);
    this.updateScopeSuggestions();
  }

  private isSearchUrl(url: string): boolean {
    return !!url && url.startsWith('/search');
  }

  onBookmarkDeleted(deleted: boolean) {
    if (deleted) {
      this.searchControl.setValue(this.searchBoxText);
    }
  }

  onDomainSelected(selectedSearchDomain: string) {
    if (
      selectedSearchDomain === SearchDomain.ALL_MINE &&
      !this.userIsLoggedIn
    ) {
      this.showLoginRequiredDialog(
        'You need to be logged in to search in your personal assets'
      );
      return;
    }
    this.searchDomain = selectedSearchDomain;
    this.updateRecentSearches();
    this.focusSearchBoxAt((this.searchControl.value ?? '').length);
  }

  onScopeToggled(scope: Scope) {
    if (!this.userIsLoggedIn) {
      this.showLoginRequiredDialog(
        'You need to be logged in to search in your personal lists'
      );
      return;
    }
    const text = toggleScope(this.searchControl.value ?? '', scope);
    this.setSearchBoxText(text);
    this.focusSearchBoxAt(text.length);
  }

  onRecentSearchSelected(search: Search) {
    this.setSearchBoxText(search.text);
    this.searchBookmarksFromSearchBox(search.text);
  }

  onRecentSearchRemoved(removal: SearchRemoval) {
    this.removeSearch(removal.search, removal.event);
  }

  private showLoginRequiredDialog(message: string) {
    const dialogConfig = new MatDialogConfig();

    dialogConfig.disableClose = true;
    dialogConfig.autoFocus = true;
    dialogConfig.data = {
      message: message,
    };

    this.loginDialog.open(LoginRequiredDialogComponent, dialogConfig);
  }

  /**
   * It saves the current search with the current timestamp - it gets pushed
   * at the "top" of saved searches so it will be displayed at the top in suggested searches
   */
  onSaveSearchClick() {
    if (!this.userIsLoggedIn) {
      this.showLoginRequiredDialog('You need to be logged in to save searches');
    } else {
      const now = new Date();
      const newSearch: Search = {
        text: this.searchBoxText,
        createdAt: now,
        lastAccessedAt: now,
        searchDomain: this.searchDomain,
        count: 1,
        saved: true,
      };
      const emptyUserData =
        Object.keys(this._userData).length === 0 &&
        this._userData.constructor === Object;
      if (emptyUserData) {
        this._userData = {
          userId: this.userId,
          searches: [newSearch],
        };
      } else {
        const existingSavedSearchIndex = this.getIndexSavedSearch(
          this.searchDomain,
          this.searchBoxText
        );
        if (existingSavedSearchIndex !== -1) {
          const existingSavedSearch: Search = this._userData.searches.splice(
            existingSavedSearchIndex,
            1
          )[0];
          existingSavedSearch.lastAccessedAt = now;
          existingSavedSearch.count++;
          existingSavedSearch.saved = true;
          this._userData.searches.unshift(existingSavedSearch);
        } else {
          this._userData.searches.unshift(newSearch);
        }
      }
      this.userDataStore.updateUserData$(this._userData).subscribe();
    }
  }

  private getIndexSavedSearch(searchDomain: string, searchText: string) {
    return this._userData.searches.findIndex(
      (element) =>
        element.searchDomain === searchDomain &&
        element.text.trim().toLowerCase() === searchText.trim().toLowerCase()
    );
  }

  private prefillSearchBox(searchText: string) {
    this.switchToPersonalSearchDomain();
    this.setSearchBoxText(searchText);
    if (this.isMobile) {
      this.openSheet();
    } else {
      this.focusSearchBoxAt(searchText.length);
    }
  }

  private setSearchBoxText(text: string) {
    this.searchControl.setValue(text);
  }

  private focusSearchBoxAt(cursor: number) {
    const input: HTMLInputElement | undefined =
      this.searchBoxField?.nativeElement;
    if (input) {
      input.focus();
      input.setSelectionRange(cursor, cursor);
    }
  }

  private focusAndSelectSearchBox() {
    if (this.isMobile) {
      this.openSheet();
    }
    const input: HTMLInputElement | undefined =
      this.searchBoxField?.nativeElement;
    if (input) {
      input.focus();
      input.select();
    }
    // The box may already have the focus (autofocus, tab return), so focusing
    // it again doesn't fire a focus event.
    this.openPanel();
  }

  private switchToPersonalSearchDomain() {
    if (this.searchDomain !== SearchDomain.ALL_MINE) {
      this.searchDomain = SearchDomain.ALL_MINE;
      this.updateRecentSearches();
    }
  }

  openPanel() {
    if (this.isMobile || this.panelOpen) {
      return;
    }
    const width =
      this.searchOrigin?.nativeElement.getBoundingClientRect().width;
    this.overlayWidth = width || undefined;
    this.updateRecentSearches();
    this.panelOpen = true;
  }

  closePanel() {
    this.panelOpen = false;
  }

  openSheet() {
    if (!this.isMobile) {
      return;
    }
    const nav = this.elementRef.nativeElement.closest('nav');
    this.sheetTop = nav ? nav.getBoundingClientRect().bottom : 0;
    this.updateRecentSearches();
    this.sheetOpen = true;
    // The input is hidden until the sheet renders, so render before focusing.
    this.changeDetectorRef.detectChanges();
    this.focusSearchBoxAt((this.searchControl.value ?? '').length);
  }

  closeSheet() {
    this.sheetOpen = false;
  }

  onSearchBoxFocus() {
    this.isFocusOnSearchControl = true;
    // Returning to the tab or window gives the focus back to the search box;
    // only opening it on purpose (click, typing, arrows, Ctrl/Cmd+K) shows the panel.
    if (this.focusRestoredOnReturn) {
      this.focusRestoredOnReturn = false;
      return;
    }
    if (!this.suppressFocusOpen) {
      this.openPanel();
    }
  }

  /**
   * Runs when the user switches to another tab or app. The search box keeps the
   * focus meanwhile, and the browser focuses it again on return; remember that,
   * so `onSearchBoxFocus` can tell that returning focus from a deliberate one.
   */
  @HostListener('window:blur')
  onWindowBlur() {
    this.focusRestoredOnReturn =
      document.activeElement === this.searchBoxField?.nativeElement;
  }

  // Panel clicks don't take the focus, so a blur means the focus left.
  onSearchBoxBlur() {
    this.isFocusOnSearchControl = false;
    this.closePanel();
  }

  onSearchBoxKeydown(event: KeyboardEvent) {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        if (!this.panelVisible) {
          this.openPanel();
          this.changeDetectorRef.detectChanges();
        }
        this.panel?.onKeydown(event);
        break;
      case 'Tab': {
        const scope = this.selectedScopeSuggestion;
        if (scope) {
          event.preventDefault();
          this.onScopeSuggestionSelected(scope);
        }
        break;
      }
      case 'Enter': {
        if (event.isComposing) {
          return;
        }
        event.preventDefault();
        const scope = this.selectedScopeSuggestion;
        const activeSearch = this.panelVisible
          ? this.panel?.activeSearch
          : null;
        if (scope) {
          this.onScopeSuggestionSelected(scope);
        } else if (activeSearch) {
          this.onRecentSearchSelected(activeSearch);
        } else {
          this.searchBookmarksFromSearchBox(
            (event.target as HTMLInputElement).value
          );
        }
        break;
      }
      case 'Escape':
        if (this.isMobile) {
          this.closeSheet();
        } else {
          this.onDesktopEscape(event);
        }
        break;
    }
  }

  /**
   * Each desktop Escape closes the panel, then clears the text, then leaves
   * the box. It is marked as handled so page-level Escape handlers (like the
   * edit forms' cancel) ignore it.
   */
  private onDesktopEscape(event: KeyboardEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (this.panelOpen) {
      this.closePanel();
    } else if (this.searchControl.value) {
      // Without emitting, so the cleared text doesn't open the panel again.
      this.searchControl.setValue('', { emitEvent: false });
      this.onSearchTextChanged('');
    } else {
      this.searchBoxField?.nativeElement.blur();
    }
  }

  searchBookmarksFromSearchBox(searchText: string) {
    this.currentPage = 1;
    this.triggerBookmarkSearch(searchText);
  }

  triggerBookmarkSearch(searchText: string) {
    const searchTextNotEmpty = searchText.trim() !== '';
    if (searchTextNotEmpty && activeScopes(searchText).length > 0) {
      if (!this.userIsLoggedIn) {
        this.showLoginRequiredDialog(
          'You need to be logged in to search in your personal lists'
        );
        return;
      }
    }
    if (searchTextNotEmpty) {
      this.closeSearchUi();
      this.router
        .navigate(['./search'], {
          queryParams: {
            q: searchText,
            sd: this.searchDomain,
            page: this.currentPage,
            include: 'all',
          },
        })
        .then(() => {
          this.searchNotificationService.triggerSearch({
            searchText: this.searchBoxText,
            searchDomain: this.searchDomain,
          });
        });
    }
  }

  private closeSearchUi() {
    this.closePanel();
    this.closeSheet();
    if (!this.isMobile) {
      this.searchBoxField?.nativeElement.blur();
    }
  }

  clearSearchBoxText() {
    this.searchControl.patchValue('');
  }

  @HostListener('window:keydown.control.k', ['$event'])
  @HostListener('window:keydown.meta.k', ['$event'])
  focusOnSearchBoxHotKey(event: Event) {
    event.preventDefault();
    this.focusAndSelectSearchBox();
  }

  addTagFilter() {
    const dialogConfig = new MatDialogConfig();
    dialogConfig.autoFocus = true;
    dialogConfig.width = this.dialogMeasurementsHelper.getRelativeWidth(60);
    dialogConfig.data = {
      userId: this.userId,
      searchDomain: this.searchDomain,
    };

    const dialogRef = this.addTagsToSearchDialog.open(
      AddTagFilterToSearchDialogComponent,
      dialogConfig
    );
    dialogRef.afterClosed().subscribe((tagsString) => {
      if (tagsString) {
        const existingQueryValue = this.searchControl.value
          ? this.searchControl.value
          : '';
        this.searchControl.patchValue(`${existingQueryValue} ${tagsString}`);
        this.focusSearchBoxAt((this.searchControl.value ?? '').length);
      }
    });
  }

  removeSearch(search: Search, e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();

    const indexSavedSearch = this.getIndexSavedSearch(
      search.searchDomain,
      search.text
    );

    const deletedSearch = this._userData.searches.splice(
      indexSavedSearch,
      1
    )[0];
    this.updateRecentSearches();
    this.userDataStore.updateUserData$(this._userData).subscribe(() => {
      const iziToastSettings: IziToastSettings = {
        title: `"${deletedSearch.text}" deleted from "${deletedSearch.searchDomain}" search history `,
        timeout: 3000,
        position: 'bottomRight',
      };
      iziToast.success(iziToastSettings);
    });
  }

  ngAfterViewInit(): void {
    if (this.isMobile) {
      return;
    }
    // Keep the initial autofocus without popping the panel open on load.
    this.suppressFocusOpen = true;
    this.searchBoxField?.nativeElement.focus();
    this.suppressFocusOpen = false;
  }
}
