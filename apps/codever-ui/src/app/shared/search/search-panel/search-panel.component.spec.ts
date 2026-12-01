import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SearchPanelComponent } from './search-panel.component';
import { Search } from '../../../core/model/user-data';
import { SearchDomain } from '../../../core/model/search-domain.enum';

const searches: Search[] = [
  { text: 'docker', searchDomain: SearchDomain.ALL_MINE },
  { text: 'react hooks', searchDomain: SearchDomain.ALL_MINE },
];

describe('SearchPanelComponent', () => {
  let fixture: ComponentFixture<SearchPanelComponent>;
  let component: SearchPanelComponent;
  let element: HTMLElement;

  const render = (inputs: Partial<SearchPanelComponent> = {}) => {
    fixture = TestBed.createComponent(SearchPanelComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('searchText', inputs.searchText ?? '');
    fixture.componentRef.setInput(
      'searchDomain',
      inputs.searchDomain ?? SearchDomain.ALL_MINE
    );
    fixture.componentRef.setInput(
      'userIsLoggedIn',
      inputs.userIsLoggedIn ?? true
    );
    fixture.componentRef.setInput('searches', inputs.searches ?? searches);
    fixture.detectChanges();
    element = fixture.nativeElement;
  };

  const chip = (name: string) =>
    element.querySelector<HTMLButtonElement>(
      `[data-test="search-chip-${name}"]`
    );
  const items = () =>
    Array.from(element.querySelectorAll<HTMLElement>('.search-recent-item'));
  const arrow = (key: 'ArrowDown' | 'ArrowUp') =>
    new KeyboardEvent('keydown', {
      key,
      keyCode: key === 'ArrowDown' ? 40 : 38,
      cancelable: true,
    });

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [SearchPanelComponent] });
  });

  it('renders the chips in order', () => {
    render();

    const labels = Array.from(
      element.querySelectorAll<HTMLElement>('.search-chip')
    ).map((button) => button.textContent?.trim());
    expect(labels).toEqual([
      'Personal',
      'Public',
      'Pinned',
      'History',
      'Read later',
      'Favorites',
      '+ Tag',
    ]);
  });

  it('gives anonymous users disabled-looking scope chips', () => {
    render({ userIsLoggedIn: false, searchDomain: SearchDomain.ALL_PUBLIC });

    for (const scope of ['pinned', 'history', 'read-later', 'favorites']) {
      expect(chip(scope)?.classList).toContain('disabled-look');
      expect(chip(scope)?.getAttribute('aria-disabled')).toBe('true');
    }
    expect(chip('favorites')?.title).toBe('Login to search in favorites');
    expect(chip('tag')?.classList).not.toContain('disabled-look');
    expect(chip('public')?.getAttribute('aria-disabled')).toBeNull();
  });

  it('enables the scope chips for signed-in users', () => {
    render();

    expect(chip('favorites')?.classList).not.toContain('disabled-look');
    expect(chip('favorites')?.getAttribute('aria-disabled')).toBeNull();
  });

  it('marks the selected domain and the scopes found in the text', () => {
    render({ searchText: 'react in:history', searchDomain: SearchDomain.ALL_MINE });

    expect(chip('personal')?.getAttribute('aria-pressed')).toBe('true');
    expect(chip('public')?.getAttribute('aria-pressed')).toBe('false');
    expect(chip('history')?.classList).toContain('selected');
    expect(chip('pinned')?.classList).not.toContain('selected');
  });

  it('updates the scope chips when the text changes', () => {
    render({ searchText: 'react' });

    fixture.componentRef.setInput('searchText', 'react in:read-later');
    fixture.detectChanges();

    expect(chip('read-later')?.classList).toContain('selected');
  });

  it('emits chip events', () => {
    render();
    const domain = vi.fn();
    const scope = vi.fn();
    const tag = vi.fn();
    component.domainSelected.subscribe(domain);
    component.scopeToggled.subscribe(scope);
    component.addTag.subscribe(tag);

    chip('public')?.click();
    chip('pinned')?.click();
    chip('tag')?.click();

    expect(domain).toHaveBeenCalledWith(SearchDomain.ALL_PUBLIC);
    expect(scope).toHaveBeenCalledWith('pinned');
    expect(tag).toHaveBeenCalled();
  });

  it('prevents mousedown so the input keeps focus', () => {
    render();
    const event = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });

    chip('pinned')?.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it('shows the chips without recent searches', () => {
    render({ searches: [] });

    expect(chip('personal')).not.toBeNull();
    expect(element.querySelector('.search-recent-list')).toBeNull();
  });

  it('selects and removes recent searches', () => {
    render();
    const selected = vi.fn();
    const removed = vi.fn();
    component.searchSelected.subscribe(selected);
    component.searchRemoved.subscribe(removed);

    items()[1].click();
    items()[0].querySelector<HTMLButtonElement>('.search-recent-delete')?.click();

    expect(selected).toHaveBeenCalledTimes(1);
    expect(selected).toHaveBeenCalledWith(searches[1]);
    expect(removed).toHaveBeenCalledWith(
      expect.objectContaining({ search: searches[0] })
    );
  });

  it('moves the active search with the arrow keys', () => {
    render();

    expect(component.activeSearch).toBeNull();
    expect(component.onKeydown(arrow('ArrowDown'))).toBe(true);
    fixture.detectChanges();
    expect(component.activeSearch).toBe(searches[0]);
    expect(items()[0].classList).toContain('active');
    expect(component.activeOptionId).toBe(items()[0].id);

    component.onKeydown(arrow('ArrowDown'));
    component.onKeydown(arrow('ArrowDown'));
    expect(component.activeSearch).toBe(searches[0]);

    component.onKeydown(arrow('ArrowUp'));
    expect(component.activeSearch).toBe(searches[1]);
  });

  it('ignores other keys', () => {
    render();

    expect(
      component.onKeydown(new KeyboardEvent('keydown', { key: 'Enter' }))
    ).toBe(false);
  });

  it('resets the active search when the list changes', () => {
    render();
    component.onKeydown(arrow('ArrowDown'));

    fixture.componentRef.setInput('searches', [searches[1]]);
    fixture.detectChanges();

    expect(component.activeSearch).toBeNull();
  });

  describe('scope suggestions', () => {
    const renderSuggestions = (highlight: boolean) => {
      render();
      fixture.componentRef.setInput('scopeSuggestions', ['pinned', 'history']);
      fixture.componentRef.setInput('highlightFirstSuggestion', highlight);
      fixture.detectChanges();
    };
    const suggestion = (scope: string) =>
      element.querySelector(
        `[data-test="search-suggestion-${scope}"]`
      ) as HTMLElement;

    it('lists the suggestions before the recent searches', () => {
      renderSuggestions(false);

      expect(items().map((item) => item.textContent?.trim())).toEqual([
        expect.stringContaining('in:pinned'),
        expect.stringContaining('in:history'),
        'docker',
        'react hooks',
      ]);
      expect(suggestion('pinned').id).toBe('search-suggestion-pinned');
      expect(suggestion('pinned').classList).not.toContain('implicit-active');
    });

    it('preselects the first suggestion until an option is active', () => {
      renderSuggestions(true);
      expect(suggestion('pinned').classList).toContain('implicit-active');

      component.onKeydown(arrow('ArrowDown'));
      component.onKeydown(arrow('ArrowDown'));
      fixture.detectChanges();

      expect(component.activeScope).toBe('history');
      expect(component.activeOptionId).toBe('search-suggestion-history');
      expect(suggestion('pinned').classList).not.toContain('implicit-active');
    });

    it('emits the clicked suggestion', () => {
      renderSuggestions(false);
      const selected = vi.fn();
      component.scopeSuggestionSelected.subscribe(selected);

      suggestion('history').click();

      expect(selected).toHaveBeenCalledWith('history');
    });
  });
});
