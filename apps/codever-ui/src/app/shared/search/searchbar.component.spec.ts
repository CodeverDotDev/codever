import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { of } from 'rxjs';

import { SearchbarComponent } from './searchbar.component';
import { SearchNotificationService } from '../../core/search-notification.service';
import { PublicBookmarksStore } from '../../public/bookmarks/store/public-bookmarks-store.service';
import { PublicBookmarksService } from '../../public/bookmarks/public-bookmarks.service';
import { PaginationNotificationService } from '../../core/pagination-notification.service';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { KeycloakServiceWrapper } from '../../core/keycloak-service-wrapper.service';
import { UserDataStore } from '../../core/user/userdata.store';
import { UserInfoStore } from '../../core/user/user-info.store';
import { LatestSearchClickNotificationService } from '../../core/latest-search-click.notification.service';
import { DialogMeasurementsHelper } from '../../core/helper/dialog-measurements.helper';
import { LoginRequiredDialogComponent } from '../dialog/login-required-dialog/login-required-dialog.component';
import { SearchDomain } from '../../core/model/search-domain.enum';

const selectOption = (value: string) =>
  ({ option: { value } }) as unknown as MatAutocompleteSelectedEvent;

describe('SearchbarComponent scope tokens', () => {
  let dialog: { open: ReturnType<typeof vi.fn> };
  let searchNotificationService: SearchNotificationService;

  const render = (isLoggedIn: boolean) => {
    dialog = { open: vi.fn() };
    TestBed.configureTestingModule({
      imports: [SearchbarComponent],
      providers: [
        provideRouter([]),
        SearchNotificationService,
        { provide: PublicBookmarksStore, useValue: {} },
        { provide: PublicBookmarksService, useValue: {} },
        { provide: PaginationNotificationService, useValue: {} },
        { provide: AuthenticationService, useValue: { isLoggedIn: () => isLoggedIn } },
        { provide: KeycloakServiceWrapper, useValue: {} },
        { provide: UserDataStore, useValue: {} },
        { provide: UserInfoStore, useValue: {} },
        {
          provide: LatestSearchClickNotificationService,
          useValue: { latestSearchesClickSource$: of() },
        },
        { provide: DialogMeasurementsHelper, useValue: {} },
        { provide: MatDialog, useValue: dialog },
      ],
    });
    searchNotificationService = TestBed.inject(SearchNotificationService);
    const router = TestBed.inject(Router);
    const navigate = vi
      .spyOn(router, 'navigate')
      .mockResolvedValue(true);
    const fixture = TestBed.createComponent(SearchbarComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const input = component.searchBoxField.nativeElement as HTMLInputElement;
    return { fixture, component, input, navigate };
  };

  const type = (input: HTMLInputElement, value: string, cursor?: number) => {
    input.value = value;
    const position = cursor ?? value.length;
    input.setSelectionRange(position, position);
    input.dispatchEvent(new Event('input'));
  };

  beforeEach(() => TestBed.resetTestingModule());

  describe('on submit', () => {
    it('switches a signed-in user to Personal when the text has a token', () => {
      const { component, navigate } = render(true);
      component.searchDomain = SearchDomain.ALL_PUBLIC;

      component.searchBookmarksFromSearchBox('react in:pinned');

      expect(component.searchDomain).toBe(SearchDomain.ALL_MINE);
      expect(navigate).toHaveBeenCalledWith(['./search'], {
        queryParams: {
          q: 'react in:pinned',
          sd: SearchDomain.ALL_MINE,
          page: 1,
          include: 'all',
        },
      });
    });

    it('keeps the selected domain when there is no token', () => {
      const { component, navigate } = render(true);
      component.searchDomain = SearchDomain.ALL_PUBLIC;

      component.searchBookmarksFromSearchBox('react pinned');

      expect(component.searchDomain).toBe(SearchDomain.ALL_PUBLIC);
      expect(navigate).toHaveBeenCalled();
    });

    it('shows the login dialog to anonymous users without searching', () => {
      const { component, navigate } = render(false);

      component.searchBookmarksFromSearchBox('in:history');

      expect(dialog.open).toHaveBeenCalledWith(
        LoginRequiredDialogComponent,
        expect.objectContaining({
          data: {
            message: 'You need to be logged in to search in your personal lists',
          },
        })
      );
      expect(navigate).not.toHaveBeenCalled();
      expect(component.searchDomain).toBe(SearchDomain.ALL_PUBLIC);
    });

    it('applies the same check to a selected recent search', () => {
      const { component, navigate } = render(false);

      component.onAutocompleteSelectionChanged(selectOption('docker in:read-later'));

      expect(dialog.open).toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('suggestions', () => {
    it('suggests all tokens for the word "in"', () => {
      const { component, input } = render(true);

      type(input, 'react in');

      expect(component.scopeSuggestions).toEqual([
        'in:pinned',
        'in:history',
        'in:read-later',
      ]);
    });

    it('narrows the tokens to the typed prefix', () => {
      const { component, input } = render(true);

      type(input, 'react in:p');

      expect(component.scopeSuggestions).toEqual(['in:pinned']);
    });

    it('uses the word at the cursor', () => {
      const { component, input } = render(true);

      type(input, 'in:h react', 4);

      expect(component.scopeSuggestions).toEqual(['in:history']);
    });

    it('suggests nothing for other words or a complete token', () => {
      const { component, input } = render(true);

      type(input, 'index');
      expect(component.scopeSuggestions).toEqual([]);

      type(input, 'react in:pinned');
      expect(component.scopeSuggestions).toEqual([]);
    });

    it('replaces the word with the chosen token without searching', async () => {
      const { fixture, component, input, navigate } = render(true);
      type(input, 'react in:h docker', 10);
      // The autocomplete writes the option value before emitting the event.
      type(input, 'in:history');

      component.onAutocompleteSelectionChanged(selectOption('in:history'));
      await fixture.whenStable();

      expect(component.searchControl.value).toBe('react in:history docker');
      expect(document.activeElement).toBe(input);
      expect(input.selectionStart).toBe('react in:history '.length);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('adds a trailing space after a token at the end', async () => {
      const { fixture, component, input } = render(true);
      type(input, 'react in');
      type(input, 'in:pinned');

      component.onAutocompleteSelectionChanged(selectOption('in:pinned'));
      await fixture.whenStable();

      expect(component.searchControl.value).toBe('react in:pinned ');
      expect(input.selectionStart).toBe('react in:pinned '.length);
    });
  });

  describe('enter key', () => {
    const enter = (
      input: HTMLInputElement,
      type: 'keydown' | 'keyup',
      defaultPrevented = false
    ) => {
      const event = new KeyboardEvent(type, { key: 'Enter', cancelable: true });
      if (defaultPrevented) {
        event.preventDefault();
      }
      input.dispatchEvent(event);
    };

    it('keeps the focus after choosing a token with Enter', async () => {
      const { fixture, component, input, navigate } = render(true);
      type(input, 'react in:p');
      type(input, 'in:pinned');

      // The autocomplete selects the active option on keydown.
      enter(input, 'keydown', true);
      component.onAutocompleteSelectionChanged(selectOption('in:pinned'));
      enter(input, 'keyup');
      await fixture.whenStable();

      expect(component.searchControl.value).toBe('react in:pinned ');
      expect(document.activeElement).toBe(input);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('searches on the next Enter after choosing a token', async () => {
      const { fixture, component, input, navigate } = render(true);
      type(input, 'react in:p');
      type(input, 'in:pinned');
      enter(input, 'keydown', true);
      component.onAutocompleteSelectionChanged(selectOption('in:pinned'));
      enter(input, 'keyup');
      await fixture.whenStable();

      enter(input, 'keydown');
      enter(input, 'keyup');

      expect(navigate).toHaveBeenCalledWith(
        ['./search'],
        expect.objectContaining({
          queryParams: expect.objectContaining({ q: 'react in:pinned ' }),
        })
      );
    });

    it('searches on Enter after a token was chosen with the mouse', async () => {
      const { fixture, component, input, navigate } = render(true);
      type(input, 'react in:p');
      type(input, 'in:pinned');
      component.onAutocompleteSelectionChanged(selectOption('in:pinned'));
      await fixture.whenStable();

      enter(input, 'keydown');
      enter(input, 'keyup');

      expect(navigate).toHaveBeenCalled();
    });
  });

  describe('prefill', () => {
    it('sets the text, selects Personal and focuses at the end', async () => {
      const { fixture, component, input, navigate } = render(true);
      component.searchDomain = SearchDomain.ALL_PUBLIC;
      input.blur();

      searchNotificationService.prefillSearchBar('in:pinned ');
      await fixture.whenStable();

      expect(component.searchControl.value).toBe('in:pinned ');
      expect(component.searchDomain).toBe(SearchDomain.ALL_MINE);
      expect(document.activeElement).toBe(input);
      expect(input.selectionStart).toBe('in:pinned '.length);
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
