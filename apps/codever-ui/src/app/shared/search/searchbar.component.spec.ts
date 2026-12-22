import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { BreakpointObserver } from '@angular/cdk/layout';
import { of } from 'rxjs';

import { SearchbarComponent } from './searchbar.component';
import { SearchNotificationService } from '../../core/search-notification.service';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { UserDataStore } from '../../core/user/userdata.store';
import { LatestSearchClickNotificationService } from '../../core/latest-search-click.notification.service';
import { DialogMeasurementsHelper } from '../../core/helper/dialog-measurements.helper';
import { LoginRequiredDialogComponent } from '../dialog/login-required-dialog/login-required-dialog.component';
import { SearchDomain } from '../../core/model/search-domain.enum';
import { Search, UserData } from '../../core/model/user-data';

interface RenderOptions {
  mobile?: boolean;
  searches?: Search[];
}

describe('SearchbarComponent', () => {
  let dialog: { open: ReturnType<typeof vi.fn> };
  let searchNotificationService: SearchNotificationService;

  const render = (isLoggedIn: boolean, options: RenderOptions = {}) => {
    dialog = { open: vi.fn() };
    const providers: unknown[] = [
      provideRouter([]),
      SearchNotificationService,
      {
        provide: AuthenticationService,
        useValue: { isLoggedIn: () => isLoggedIn },
      },
      { provide: UserDataStore, useValue: {} },
      {
        provide: LatestSearchClickNotificationService,
        useValue: { latestSearchesClickSource$: of() },
      },
      { provide: DialogMeasurementsHelper, useValue: {} },
      { provide: MatDialog, useValue: dialog },
    ];
    if (options.mobile) {
      providers.push({
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: true, breakpoints: {} }) },
      });
    }
    TestBed.configureTestingModule({
      imports: [SearchbarComponent],
      providers: providers as never[],
    });
    searchNotificationService = TestBed.inject(SearchNotificationService);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(SearchbarComponent);
    const component = fixture.componentInstance;
    if (options.searches) {
      component.userData$ = of({
        userId: 'user-1',
        searches: options.searches,
      } as UserData);
    }
    fixture.detectChanges();
    const input = component.searchBoxField.nativeElement as HTMLInputElement;
    return { fixture, component, input, navigate };
  };

  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  const key = (
    input: HTMLInputElement,
    keyName: string,
    keyCode?: number
  ) => {
    const event = new KeyboardEvent('keydown', {
      key: keyName,
      keyCode,
      cancelable: true,
    });
    input.dispatchEvent(event);
    return event;
  };

  const panel = () =>
    document.querySelector('[data-test="search-panel"]') as HTMLElement | null;

  const chip = (name: string) =>
    document.querySelector(
      `[data-test="search-chip-${name}"]`
    ) as HTMLButtonElement;

  const openPanel = (
    fixture: ComponentFixture<SearchbarComponent>,
    input: HTMLInputElement
  ) => {
    input.blur();
    input.focus();
    fixture.detectChanges();
  };

  beforeEach(() => TestBed.resetTestingModule());

  describe('on submit', () => {
    it('keeps Public for a signed-in user when the text has a token', () => {
      const { component, navigate } = render(true);
      component.searchDomain = SearchDomain.ALL_PUBLIC;

      component.searchBookmarksFromSearchBox('react in:pinned');

      expect(component.searchDomain).toBe(SearchDomain.ALL_PUBLIC);
      expect(navigate).toHaveBeenCalledWith(['./search'], {
        queryParams: {
          q: 'react in:pinned',
          sd: SearchDomain.ALL_PUBLIC,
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

      component.onRecentSearchSelected({ text: 'docker in:read-later' });

      expect(dialog.open).toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('placeholder', () => {
    it('shows the personal domain for signed-in users', () => {
      const { input } = render(true);

      expect(input.placeholder).toBe('Search personal (Ctrl/Cmd+K)');
    });

    it('shows the public domain for anonymous users', () => {
      const { input } = render(false);

      expect(input.placeholder).toBe('Search public (Ctrl/Cmd+K)');
    });
  });

  describe('desktop panel', () => {
    it('stays closed after the initial autofocus', () => {
      render(true);

      expect(panel()).toBeNull();
    });

    it('stays closed when the focus comes back after switching tabs', () => {
      const { fixture, input } = render(true);
      expect(document.activeElement).toBe(input);

      window.dispatchEvent(new Event('blur'));
      input.blur();
      input.focus();
      fixture.detectChanges();

      expect(panel()).toBeNull();
    });

    it('opens on click after returning to the tab', () => {
      const { fixture, input } = render(true);
      window.dispatchEvent(new Event('blur'));
      input.blur();
      input.focus();

      input.click();
      fixture.detectChanges();

      expect(panel()).not.toBeNull();
    });

    it('opens with Ctrl+K while the box already has the focus', () => {
      const { fixture, input } = render(true);
      expect(document.activeElement).toBe(input);

      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })
      );
      fixture.detectChanges();

      expect(panel()).not.toBeNull();
    });

    it('still opens on a later focus after returning to the tab', () => {
      const { fixture, input } = render(true);
      window.dispatchEvent(new Event('blur'));
      input.blur();
      input.focus();

      openPanel(fixture, input);

      expect(panel()).not.toBeNull();
    });

    it('opens on focus even without recent searches', () => {
      const { fixture, input } = render(true);

      openPanel(fixture, input);

      expect(panel()).not.toBeNull();
      expect(chip('public')).not.toBeNull();
      expect(document.querySelector('#search-panel-list')).toBeNull();
      expect(input.getAttribute('aria-expanded')).toBe('true');
    });

    it('closes on Escape', () => {
      const { fixture, input } = render(true);
      openPanel(fixture, input);

      key(input, 'Escape');
      fixture.detectChanges();

      expect(panel()).toBeNull();
    });

    it('opens when typing after the initial autofocus', () => {
      const { fixture, input } = render(true, {
        searches: [
          { text: 'react hooks', searchDomain: SearchDomain.ALL_MINE },
          { text: 'docker', searchDomain: SearchDomain.ALL_MINE },
        ],
      });
      expect(document.activeElement).toBe(input);
      expect(panel()).toBeNull();

      type(input, 'react');
      fixture.detectChanges();

      expect(panel()).not.toBeNull();
      expect(chip('public')).not.toBeNull();
      const options = document.querySelectorAll('[role="option"]');
      expect(options.length).toBe(1);
      expect(options[0].textContent).toContain('react hooks');
    });

    it('reopens when typing after Escape', () => {
      const { fixture, input } = render(true);
      openPanel(fixture, input);
      key(input, 'Escape');
      fixture.detectChanges();
      expect(panel()).toBeNull();

      type(input, 'r');
      fixture.detectChanges();

      expect(panel()).not.toBeNull();
      expect(document.activeElement).toBe(input);
    });

    describe('Escape steps', () => {
      const typeWithPanelClosed = (
        fixture: ComponentFixture<SearchbarComponent>,
        input: HTMLInputElement,
        value: string
      ) => {
        type(input, value);
        key(input, 'Escape');
        fixture.detectChanges();
        expect(panel()).toBeNull();
      };

      it('clears the text on the second Escape and keeps the panel closed', () => {
        const { fixture, component, input } = render(true);
        typeWithPanelClosed(fixture, input, 'react in:pinned');

        key(input, 'Escape');
        fixture.detectChanges();

        expect(input.value).toBe('');
        expect(component.searchControl.value).toBe('');
        expect(component.searchBoxText).toBe('');
        expect(panel()).toBeNull();
        expect(document.activeElement).toBe(input);
      });

      it('resets recent searches and scope suggestions after clearing', () => {
        const { fixture, component, input } = render(true, {
          searches: [
            { text: 'react hooks', searchDomain: SearchDomain.ALL_MINE },
            { text: 'docker', searchDomain: SearchDomain.ALL_MINE },
          ],
        });
        typeWithPanelClosed(fixture, input, 'react in:');
        expect(component.recentSearches.length).toBe(0);
        expect(component.scopeSuggestions.scopes.length).toBeGreaterThan(0);

        key(input, 'Escape');

        expect(component.recentSearches.length).toBe(2);
        expect(component.scopeSuggestions.scopes.length).toBe(0);
      });

      it('leaves an empty box on Escape', () => {
        const { fixture, input } = render(true);
        expect(document.activeElement).toBe(input);

        key(input, 'Escape');
        fixture.detectChanges();

        expect(document.activeElement).not.toBe(input);
        expect(panel()).toBeNull();
      });

      it('runs all three steps from an open panel', () => {
        const { fixture, input } = render(true);
        openPanel(fixture, input);
        type(input, 'docker');
        fixture.detectChanges();
        expect(panel()).not.toBeNull();

        key(input, 'Escape');
        fixture.detectChanges();
        expect(panel()).toBeNull();
        expect(input.value).toBe('docker');
        expect(document.activeElement).toBe(input);

        key(input, 'Escape');
        fixture.detectChanges();
        expect(input.value).toBe('');
        expect(panel()).toBeNull();
        expect(document.activeElement).toBe(input);

        key(input, 'Escape');
        fixture.detectChanges();
        expect(document.activeElement).not.toBe(input);
        expect(panel()).toBeNull();
      });

      it('opens the panel when typing after an Escape clear', () => {
        const { fixture, input } = render(true);
        typeWithPanelClosed(fixture, input, 'react');
        key(input, 'Escape');
        fixture.detectChanges();

        type(input, 'v');
        fixture.detectChanges();

        expect(panel()).not.toBeNull();
        expect(document.activeElement).toBe(input);
      });

      it('never searches', () => {
        const { fixture, input, navigate } = render(true);
        openPanel(fixture, input);
        type(input, 'react');

        key(input, 'Escape');
        key(input, 'Escape');
        key(input, 'Escape');

        expect(navigate).not.toHaveBeenCalled();
      });

      it('marks every Escape as handled', () => {
        const { fixture, input } = render(true);
        openPanel(fixture, input);
        type(input, 'react');
        const windowListener = vi.fn();
        window.addEventListener('keydown', windowListener);

        try {
          const events = [
            key(input, 'Escape'),
            key(input, 'Escape'),
            key(input, 'Escape'),
          ];

          events.forEach((event) => expect(event.defaultPrevented).toBe(true));
          expect(windowListener).not.toHaveBeenCalled();
        } finally {
          window.removeEventListener('keydown', windowListener);
        }
      });
    });

    it('stays closed on keys that do not change the text', () => {
      const { fixture, input } = render(true);

      key(input, 'Shift');
      fixture.detectChanges();

      expect(panel()).toBeNull();
    });

    it('closes and searches on Enter', () => {
      const { fixture, input, navigate } = render(true);
      openPanel(fixture, input);
      type(input, 'react');

      key(input, 'Enter');
      fixture.detectChanges();

      expect(panel()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(
        ['./search'],
        expect.objectContaining({
          queryParams: expect.objectContaining({ q: 'react' }),
        })
      );
    });

    it('runs the recent search chosen with the arrow keys', () => {
      const { fixture, input, navigate } = render(true, {
        searches: [
          { text: 'angular', searchDomain: SearchDomain.ALL_MINE },
          { text: 'docker', searchDomain: SearchDomain.ALL_MINE },
          { text: 'public one', searchDomain: SearchDomain.ALL_PUBLIC },
        ],
      });
      openPanel(fixture, input);
      expect(document.querySelectorAll('[role="option"]').length).toBe(2);

      key(input, 'ArrowDown', 40);
      key(input, 'ArrowDown', 40);
      fixture.detectChanges();
      expect(input.getAttribute('aria-activedescendant')).toBeTruthy();
      key(input, 'Enter');

      expect(navigate).toHaveBeenCalledWith(
        ['./search'],
        expect.objectContaining({
          queryParams: expect.objectContaining({ q: 'docker' }),
        })
      );
    });
  });

  describe('typed scope suggestions', () => {
    const suggestion = (scope: string) =>
      document.querySelector(
        `[data-test="search-suggestion-${scope}"]`
      ) as HTMLElement | null;

    it('suggests scopes for "in:" and inserts the first on Enter', () => {
      const { fixture, component, input, navigate } = render(true);
      component.searchDomain = SearchDomain.ALL_PUBLIC;
      openPanel(fixture, input);

      type(input, 'react in:');
      fixture.detectChanges();
      expect(suggestion('pinned')).not.toBeNull();
      expect(input.getAttribute('aria-activedescendant')).toBe(
        'search-suggestion-pinned'
      );

      key(input, 'Enter');
      fixture.detectChanges();

      expect(component.searchControl.value).toBe('react in:pinned ');
      expect(component.searchDomain).toBe(SearchDomain.ALL_PUBLIC);
      expect(input.selectionStart).toBe(16);
      expect(suggestion('history')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('completes a partial token with Tab', () => {
      const { fixture, component, input } = render(true);
      openPanel(fixture, input);
      type(input, 'in:re');
      fixture.detectChanges();

      const event = key(input, 'Tab');

      expect(event.defaultPrevented).toBe(true);
      expect(component.searchControl.value).toBe('in:read-later ');
    });

    it('does not preselect for a plain "in", so Enter still searches', () => {
      const { fixture, input, navigate } = render(true);
      openPanel(fixture, input);
      type(input, 'docker in');
      fixture.detectChanges();
      expect(suggestion('pinned')).not.toBeNull();

      key(input, 'Enter');

      expect(navigate).toHaveBeenCalledWith(
        ['./search'],
        expect.objectContaining({
          queryParams: expect.objectContaining({ q: 'docker in' }),
        })
      );
    });

    it('inserts a clicked suggestion', () => {
      const { fixture, component, input } = render(true);
      openPanel(fixture, input);
      type(input, 'in');
      fixture.detectChanges();

      suggestion('history')?.click();

      expect(component.searchControl.value).toBe('in:history ');
    });

    it('asks anonymous users to log in', () => {
      const { fixture, component, input } = render(false);
      openPanel(fixture, input);
      type(input, 'in:');
      fixture.detectChanges();

      key(input, 'Enter');

      expect(dialog.open).toHaveBeenCalledWith(
        LoginRequiredDialogComponent,
        expect.anything()
      );
      expect(component.searchControl.value).toBe('in:');
    });
  });

  describe('chips', () => {
    it('turns a scope on, keeps the domain and keeps the panel open', () => {
      const { fixture, component, input, navigate } = render(true);
      component.searchDomain = SearchDomain.ALL_PUBLIC;
      openPanel(fixture, input);
      type(input, 'react');

      chip('history').click();
      fixture.detectChanges();

      expect(component.searchControl.value).toBe('react in:history');
      expect(component.searchDomain).toBe(SearchDomain.ALL_PUBLIC);
      expect(chip('history').getAttribute('aria-pressed')).toBe('true');
      expect(panel()).not.toBeNull();
      expect(document.activeElement).toBe(input);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('turns a scope off', () => {
      const { fixture, component, input } = render(true);
      openPanel(fixture, input);
      type(input, 'react in:history');

      chip('history').click();

      expect(component.searchControl.value).toBe('react');
    });

    it('follows a token typed into the text', () => {
      const { fixture, component, input } = render(true);
      component.searchDomain = SearchDomain.ALL_PUBLIC;
      openPanel(fixture, input);

      type(input, 'react in:pinned');
      fixture.detectChanges();

      expect(component.searchDomain).toBe(SearchDomain.ALL_PUBLIC);
      expect(chip('pinned').getAttribute('aria-pressed')).toBe('true');
      expect(chip('public').getAttribute('aria-pressed')).toBe('true');
    });

    it('keeps the scopes when switching to Public', () => {
      const { fixture, component, input, navigate } = render(true);
      openPanel(fixture, input);
      type(input, 'react in:pinned in:history');

      chip('public').click();

      expect(component.searchControl.value).toBe('react in:pinned in:history');
      expect(component.searchDomain).toBe(SearchDomain.ALL_PUBLIC);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('opens the tag filter dialog from + Tag', () => {
      const { fixture, component, input } = render(true);
      const addTagFilter = vi
        .spyOn(component, 'addTagFilter')
        .mockImplementation(() => undefined);
      openPanel(fixture, input);

      chip('tag').click();

      expect(addTagFilter).toHaveBeenCalled();
    });

    it('asks anonymous users to log in for a scope', () => {
      const { fixture, component, input, navigate } = render(false);
      openPanel(fixture, input);
      type(input, 'react');

      chip('pinned').click();

      expect(dialog.open).toHaveBeenCalledWith(
        LoginRequiredDialogComponent,
        expect.objectContaining({
          data: {
            message: 'You need to be logged in to search in your personal lists',
          },
        })
      );
      expect(component.searchControl.value).toBe('react');
      expect(component.searchDomain).toBe(SearchDomain.ALL_PUBLIC);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('asks anonymous users to log in for Personal', () => {
      const { fixture, component, input } = render(false);
      openPanel(fixture, input);

      chip('personal').click();

      expect(dialog.open).toHaveBeenCalledWith(
        LoginRequiredDialogComponent,
        expect.objectContaining({
          data: {
            message:
              'You need to be logged in to search in your personal assets',
          },
        })
      );
      expect(component.searchDomain).toBe(SearchDomain.ALL_PUBLIC);
    });
  });

  describe('prefill and hot key on desktop', () => {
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

    it('focuses the input on Ctrl+K', () => {
      const { input } = render(true);
      input.blur();

      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })
      );

      expect(document.activeElement).toBe(input);
    });
  });

  describe('mobile', () => {
    const sheet = () =>
      document.querySelector('[data-test="search-sheet"]') as HTMLElement;

    it('renders the search icon and a closed sheet', () => {
      const { fixture } = render(true, { mobile: true });

      const root = fixture.nativeElement as HTMLElement;
      expect(
        root.querySelector('[data-test="search-open-mobile"]')
      ).not.toBeNull();
      expect(sheet().classList).not.toContain('open');
      expect(panel()).toBeNull();
    });

    it('opens the sheet with the panel from the icon', () => {
      const { fixture, input } = render(true, { mobile: true });

      (
        fixture.nativeElement.querySelector(
          '[data-test="search-open-mobile"]'
        ) as HTMLButtonElement
      ).click();
      fixture.detectChanges();

      expect(sheet().classList).toContain('open');
      expect(sheet().contains(panel())).toBe(true);
      expect(document.activeElement).toBe(input);
    });

    it('keeps the sheet open on blur and closes it on submit', () => {
      const { fixture, component, input } = render(true, { mobile: true });
      component.openSheet();
      type(input, 'react');

      input.blur();
      fixture.detectChanges();
      expect(sheet().classList).toContain('open');

      key(input, 'Enter');
      fixture.detectChanges();
      expect(sheet().classList).not.toContain('open');
    });

    it('closes the sheet from the close button', () => {
      const { fixture, component } = render(true, { mobile: true });
      component.openSheet();

      (
        document.querySelector(
          '[data-test="search-close-mobile"]'
        ) as HTMLButtonElement
      ).click();
      fixture.detectChanges();

      expect(sheet().classList).not.toContain('open');
    });

    it('shows the query in a compact box on the search page', () => {
      const { fixture, component, input } = render(true, { mobile: true });
      component.onSearchPage = true;
      type(input, 'react');
      fixture.detectChanges();

      const trigger = fixture.nativeElement.querySelector(
        '[data-test="search-open-mobile"]'
      ) as HTMLElement;
      expect(trigger.textContent).toContain('react');
    });

    it('opens the sheet on prefill', async () => {
      const { fixture, component, input } = render(true, { mobile: true });

      searchNotificationService.prefillSearchBar('in:history ');
      await fixture.whenStable();

      expect(component.sheetOpen).toBe(true);
      expect(component.searchControl.value).toBe('in:history ');
      expect(document.activeElement).toBe(input);
    });

    it('opens the sheet on Ctrl+K', () => {
      const { component } = render(true, { mobile: true });

      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })
      );

      expect(component.sheetOpen).toBe(true);
    });
  });
});
