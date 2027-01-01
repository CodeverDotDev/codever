import { describe, expect, it, vi } from 'vitest';
import { Component, Input } from '@angular/core';
import { waitForAsync, ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER } from 'rxjs';

import { SearchResultsPageComponent } from './search-results-page.component';
import { PersonalSearchService } from '../core/personal-search.service';
import { PublicSearchService } from '../core/public-search.service';
import { AuthenticationService } from '../core/auth/authentication.service';
import { KeycloakServiceWrapper } from '../core/keycloak-service-wrapper.service';
import { UserInfoStore } from '../core/user/user-info.store';
import { UserDataStore } from '../core/user/userdata.store';
import { SearchNotificationService } from '../core/search-notification.service';
import { LoginDialogHelperService } from '../core/login-dialog-helper.service';
import { MatDialog } from '@angular/material/dialog';
import { SearchDomain } from '../core/model/search-domain.enum';
import { AsyncSearchResultListComponent } from '../shared/async-search-result-list/async-search-result-list.component';

@Component({ selector: 'app-async-search-result-list', template: '' })
class SearchResultListStubComponent {
  @Input() personalList: boolean;
  @Input() callerPagination: unknown;
  @Input() searchResults$: unknown;
  @Input() queryText: unknown;
  @Input() userData$: unknown;
  @Input() isSearchResultsPage: unknown;
  @Input() showFilterBox: unknown;
}

describe('SearchResultsComponent', () => {
  let component: SearchResultsPageComponent;
  let fixture: ComponentFixture<SearchResultsPageComponent>;
  let personalSearch: { getSearchResults: ReturnType<typeof vi.fn> };
  let publicSearch: { getSearchResults: ReturnType<typeof vi.fn> };

  beforeEach(waitForAsync(() => {
    personalSearch = { getSearchResults: vi.fn(() => NEVER) };
    publicSearch = { getSearchResults: vi.fn(() => NEVER) };
    TestBed.configureTestingModule({
      imports: [SearchResultsPageComponent],
      providers: [
        provideRouter([]),
        { provide: PersonalSearchService, useValue: personalSearch },
        { provide: PublicSearchService, useValue: publicSearch },
        { provide: AuthenticationService, useValue: { isLoggedIn: () => false } },
        { provide: KeycloakServiceWrapper, useValue: {} },
        { provide: UserInfoStore, useValue: {} },
        { provide: UserDataStore, useValue: {} },
        {
          provide: SearchNotificationService,
          useValue: { updateSearchBar: vi.fn(), searchTriggeredSource$: NEVER },
        },
        { provide: LoginDialogHelperService, useValue: {} },
        { provide: MatDialog, useValue: {} },
      ],
    })
      .overrideComponent(SearchResultsPageComponent, {
        remove: { imports: [AsyncSearchResultListComponent] },
        add: { imports: [SearchResultListStubComponent] },
      })
      .compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(SearchResultsPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('searches the public entries right away for visitors', () => {
    expect(publicSearch.getSearchResults).toHaveBeenCalledTimes(1);
    expect(personalSearch.getSearchResults).not.toHaveBeenCalled();
  });

  describe('search routing', () => {
    // Leave out the search that runs when the page opens.
    beforeEach(() => {
      personalSearch.getSearchResults.mockClear();
      publicSearch.getSearchResults.mockClear();
    });

    const search = (text: string, domain: string, loggedIn = true) => {
      component.userIsLoggedIn = loggedIn;
      component.userId = loggedIn ? 'u1' : undefined;
      (
        component as unknown as {
          searchResults: (t: string, d: string, i: string) => void;
        }
      ).searchResults(text, domain, 'all');
    };

    it('uses the personal endpoint with domain=public for scoped Public', () => {
      search('react in:pinned', SearchDomain.ALL_PUBLIC);

      expect(personalSearch.getSearchResults).toHaveBeenCalledWith(
        'u1',
        'react in:pinned',
        expect.any(Number),
        1,
        'all',
        'public'
      );
      expect(publicSearch.getSearchResults).not.toHaveBeenCalled();
    });

    it('uses the anonymous public endpoint for Public without scopes', () => {
      search('react', SearchDomain.ALL_PUBLIC);

      expect(publicSearch.getSearchResults).toHaveBeenCalled();
      expect(personalSearch.getSearchResults).not.toHaveBeenCalled();
    });

    it('uses the anonymous public endpoint for anonymous users', () => {
      search('react in:pinned', SearchDomain.ALL_PUBLIC, false);

      expect(publicSearch.getSearchResults).toHaveBeenCalled();
      expect(personalSearch.getSearchResults).not.toHaveBeenCalled();
    });

    it('keeps the personal domain for Personal searches', () => {
      search('react in:favorites', SearchDomain.ALL_MINE);

      expect(personalSearch.getSearchResults).toHaveBeenCalledWith(
        'u1',
        'react in:favorites',
        expect.any(Number),
        1,
        'all'
      );
    });
  });
});
