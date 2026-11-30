import { Observable, Subject } from 'rxjs';

import { map, startWith, takeUntil } from 'rxjs/operators';
import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import {
  UntypedFormControl,
  FormsModule,
  ReactiveFormsModule,
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { PublicBookmarksStore } from '../../public/bookmarks/store/public-bookmarks-store.service';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { Search, UserData } from '../../core/model/user-data';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { UserDataStore } from '../../core/user/userdata.store';
import { PublicBookmarksService } from '../../public/bookmarks/public-bookmarks.service';
import { KeycloakServiceWrapper } from '../../core/keycloak-service-wrapper.service';
import { UserInfoStore } from '../../core/user/user-info.store';
import { PaginationNotificationService } from '../../core/pagination-notification.service';
import { LoginRequiredDialogComponent } from '../dialog/login-required-dialog/login-required-dialog.component';
import { SearchNotificationService } from '../../core/search-notification.service';
import { SearchDomain } from '../../core/model/search-domain.enum';
import {
  MatAutocompleteSelectedEvent,
  MatAutocompleteTrigger,
  MatAutocomplete,
  MatOption,
} from '@angular/material/autocomplete';
import { searchDomains } from '../../core/model/search-domains-map';
import { AddTagFilterToSearchDialogComponent } from './add-tag-filter-dialog/add-tag-filter-to-search-dialog.component';
import { DialogMeasurementsHelper } from '../../core/helper/dialog-measurements.helper';
import iziToast, { IziToastSettings } from 'izitoast';
import { LatestSearchClickNotificationService } from '../../core/latest-search-click.notification.service';
import { NgStyle, AsyncPipe } from '@angular/common';

export const SCOPE_TOKENS = ['in:pinned', 'in:history', 'in:read-later'];

const SCOPE_TOKEN_PATTERN = /(^|\s)in:(pinned|history|read-later)(?=\s|$)/i;

interface WordAtCursor {
  source: string;
  text: string;
  start: number;
  end: number;
}

@Component({
  selector: 'app-searchbar',
  templateUrl: './searchbar.component.html',
  styleUrls: ['./searchbar.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    MatAutocompleteTrigger,
    ReactiveFormsModule,
    MatAutocomplete,
    MatOption,
    NgStyle,
    AsyncPipe,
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
  @ViewChild(MatAutocompleteTrigger)
  autocompleteTrigger: MatAutocompleteTrigger;

  _userData: UserData;

  searchControl = new UntypedFormControl();
  searchBoxText: string; // holds the value in the search box
  public showNotFound = false;

  userIsLoggedIn = false;
  userId: string;

  autocompleteSearches: Search[] = [];
  filteredSearches: Observable<Search[]>;

  options: Search[] = [{ text: 'one' }, { text: 'two' }, { text: 'three' }];
  filteredOptions: Observable<Search[]>;

  isFocusOnSearchControl = false;

  hoveringOverSearchHistory: string | null = null;

  hover = false;

  public innerWidth: any;

  searchDomain = SearchDomain.ALL_PUBLIC.valueOf();
  searchDomains = searchDomains;

  currentPage: number;
  callerPaginationSearchResults = 'search-results';

  scopeSuggestions: string[] = [];
  private wordForScopeSuggestions: WordAtCursor | null = null;
  private skipNextEnterSearch = false;

  private ngUnsubscribe = new Subject<void>();

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private searchNotificationService: SearchNotificationService,
    private bookmarkStore: PublicBookmarksStore,
    private publicBookmarksService: PublicBookmarksService,
    private paginationNotificationService: PaginationNotificationService,
    private keycloakService: AuthenticationService,
    private keycloakServiceWrapper: KeycloakServiceWrapper,
    private userDataStore: UserDataStore,
    private userInfoStore: UserInfoStore,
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
        const emptyUserData =
          Object.keys(userData).length === 0 && userData.constructor === Object; // = {}
        if (emptyUserData) {
          this._userData = userData; // = {}
        } else {
          this._userData = userData;
          this.autocompleteSearches = this._userData.searches;
          this.setFilteredSearches$(this.searchDomain);
        }
      });
    }
  }

  private setFilteredSearches$(searchDomain: string) {
    this.filteredSearches = this.searchControl.valueChanges.pipe(
      startWith(null),
      map((searchText: string | null) => {
        return searchText
          ? this._filter(searchText)
          : this.autocompleteSearches.filter(
              (item) => item.searchDomain === searchDomain
            );
      })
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
    const isEvery = filterValue
      .split(' ')
      .every((element) => search.text.toLowerCase().includes(element));

    // return search.text.toLowerCase().includes(filterValue);
    return isEvery;
  }

  ngOnInit(): void {
    this.innerWidth = window.innerWidth;

    const isLoggedIn = this.keycloakService.isLoggedIn();
    if (isLoggedIn) {
      this.userIsLoggedIn = true;
      this.searchDomain = SearchDomain.ALL_MINE;
    }

    this.searchNotificationService.searchTriggeredFromNavbar$
      .pipe(takeUntil(this.ngUnsubscribe))
      .subscribe((searchData) => {
        this.searchDomain = searchData.searchDomain;
        this.searchControl.setValue(searchData.searchText);
      });

    this.searchNotificationService.searchBarPrefill$
      .pipe(takeUntil(this.ngUnsubscribe))
      .subscribe((searchText) => this.prefillSearchBox(searchText));

    this.searchControl.valueChanges
      .pipe(takeUntil(this.ngUnsubscribe))
      .subscribe((value: string | null) => this.updateScopeSuggestions(value));

    this.latestSearchClickNotificationService.latestSearchesClickSource$
      .pipe(takeUntil(this.ngUnsubscribe))
      .subscribe((text) => {
        if (text === 'click on latest searches') {
          this.searchBoxField.nativeElement.focus();
          this.searchBoxField.nativeElement.select();
        }
      });

    this.watchSearchBoxValueChanges();
  }

  private watchSearchBoxValueChanges() {
    this.searchControl.valueChanges.subscribe((val) => {
      this.searchBoxText = val;
    });
  }

  onBookmarkDeleted(deleted: boolean) {
    if (deleted) {
      this.searchControl.setValue(this.searchBoxText);
    }
  }

  onSearchDomainChange(selectedSearchDomain) {
    this.searchDomain = selectedSearchDomain;
    this.watchSearchBoxValueChanges();
    this.setFilteredSearches$(selectedSearchDomain);
    if (
      selectedSearchDomain === SearchDomain.ALL_MINE &&
      !this.userIsLoggedIn
    ) {
      this.searchDomain = SearchDomain.ALL_PUBLIC;
      this.showLoginRequiredDialog(
        'You need to be logged in to search in your personal assets'
      );
    } else {
      this.searchDomain = selectedSearchDomain;
      this.searchBoxField.nativeElement.focus();
      this.searchBoxField.nativeElement.select();
    }
  }

  private showLoginRequiredDialog(message: string) {
    const dialogConfig = new MatDialogConfig();

    dialogConfig.disableClose = true;
    dialogConfig.autoFocus = true;
    dialogConfig.data = {
      message: message,
    };

    const dialogRef = this.loginDialog.open(
      LoginRequiredDialogComponent,
      dialogConfig
    );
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

  onAutocompleteSelectionChanged(event: MatAutocompleteSelectedEvent) {
    const selectedValue = event.option.value;
    if (SCOPE_TOKENS.includes(selectedValue) && this.wordForScopeSuggestions) {
      this.insertScopeToken(selectedValue, this.wordForScopeSuggestions);
      return;
    }
    this.triggerBookmarkSearch(selectedValue);
  }

  private updateScopeSuggestions(value: string | null) {
    const word = this.getWordAtCursor(value ?? '');
    const lowerCaseWord = word.text.toLowerCase();
    const isScopePrefix =
      lowerCaseWord === 'in' || lowerCaseWord.startsWith('in:');
    const suggestions = isScopePrefix
      ? SCOPE_TOKENS.filter(
          (token) => token.startsWith(lowerCaseWord) && token !== lowerCaseWord
        )
      : [];

    this.scopeSuggestions = suggestions;
    // Selecting an option overwrites the control value with the token, so
    // keep the word that produced the suggestions for the replacement.
    if (suggestions.length > 0) {
      this.wordForScopeSuggestions = word;
    }
  }

  private getWordAtCursor(value: string): WordAtCursor {
    const input: HTMLInputElement | undefined =
      this.searchBoxField?.nativeElement;
    const cursor =
      input && input.value === value && input.selectionStart !== null
        ? input.selectionStart
        : value.length;
    const start = value.lastIndexOf(' ', cursor - 1) + 1;
    const nextSpace = value.indexOf(' ', cursor);
    const end = nextSpace === -1 ? value.length : nextSpace;

    return { source: value, text: value.slice(start, end), start, end };
  }

  private insertScopeToken(token: string, word: WordAtCursor) {
    const before = word.source.slice(0, word.start);
    const after = word.source.slice(word.end);
    const rest = after.startsWith(' ') ? after : ` ${after}`;
    const cursor = before.length + token.length + 1;

    this.wordForScopeSuggestions = null;
    this.skipNextEnterSearch = true;
    this.setSearchBoxText(`${before}${token}${rest}`);
    this.focusSearchBoxAt(cursor);
  }

  private prefillSearchBox(searchText: string) {
    this.switchToPersonalSearchDomain();
    this.setSearchBoxText(searchText);
    this.focusSearchBoxAt(searchText.length);
  }

  // The autocomplete trigger writes model values to the input
  // asynchronously, which would move the cursor to the end afterwards.
  private setSearchBoxText(text: string) {
    const input: HTMLInputElement | undefined =
      this.searchBoxField?.nativeElement;
    if (input) {
      input.value = text;
    }
    this.searchControl.setValue(text, { emitModelToViewChange: !input });
  }

  private focusSearchBoxAt(cursor: number) {
    const input: HTMLInputElement | undefined =
      this.searchBoxField?.nativeElement;
    if (input) {
      input.focus();
      input.setSelectionRange(cursor, cursor);
    }
  }

  private switchToPersonalSearchDomain() {
    if (this.searchDomain !== SearchDomain.ALL_MINE) {
      this.searchDomain = SearchDomain.ALL_MINE;
      this.setFilteredSearches$(SearchDomain.ALL_MINE);
    }
  }

  focusOnSearchControl() {
    this.isFocusOnSearchControl = true;
  }

  unFocusOnSearchControl() {
    this.isFocusOnSearchControl = false;
  }

  // An Enter that selects an autocomplete option is handled on keydown by
  // the trigger; only an Enter that doesn't may clear a stale skip flag.
  onSearchBoxEnterKeydown(event: KeyboardEvent) {
    const selectsOption =
      event.defaultPrevented ||
      (this.autocompleteTrigger?.panelOpen &&
        !!this.autocompleteTrigger.activeOption);
    if (!selectsOption) {
      this.skipNextEnterSearch = false;
    }
  }

  // Selecting a scope token with Enter keeps the focus in the search box so
  // more criteria can be added; the next Enter runs the search.
  onSearchBoxEnterKeyup(event: KeyboardEvent) {
    if (this.skipNextEnterSearch) {
      this.skipNextEnterSearch = false;
      return;
    }
    const input = event.target as HTMLInputElement;
    input.blur();
    this.autocompleteTrigger?.closePanel();
    this.searchBookmarksFromSearchBox(input.value);
  }

  searchBookmarksFromSearchBox(searchText: string) {
    this.currentPage = 1;
    this.triggerBookmarkSearch(searchText);
  }

  triggerBookmarkSearch(searchText: string) {
    const searchTextNotEmpty = searchText.trim() !== '';
    if (searchTextNotEmpty && SCOPE_TOKEN_PATTERN.test(searchText)) {
      if (!this.userIsLoggedIn) {
        this.showLoginRequiredDialog(
          'You need to be logged in to search in your personal lists'
        );
        return;
      }
      this.switchToPersonalSearchDomain();
    }
    if (searchTextNotEmpty) {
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

  clearSearchBoxText() {
    this.searchControl.patchValue('');
  }

  @HostListener('window:keydown.control.k', ['$event'])
  @HostListener('window:keydown.meta.k', ['$event'])
  focusOnSearchBoxHotKey(event: Event) {
    event.preventDefault();
    this.searchBoxField.nativeElement.focus();
    this.searchBoxField.nativeElement.select();
  }

  watchForTags(value: string) {
    if (value === 'qq') {
      this.filteredSearches = this.filteredOptions;
    }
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
        this.searchBoxField.nativeElement.focus();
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
    this.userDataStore.updateUserData$(this._userData).subscribe(() => {
      console.log(
        'Removed search ' + search.text + ' from domain ' + search.searchDomain
      );
      const iziToastSettings: IziToastSettings = {
        title: `"${deletedSearch.text}" deleted from "${deletedSearch.searchDomain}" search history `,
        timeout: 3000,
        position: 'bottomRight',
      };
      iziToast.success(iziToastSettings);
    });
  }

  ngAfterViewInit(): void {
    this.searchBoxField.nativeElement.focus();
    this.autocompleteTrigger.closePanel();
  }
}
