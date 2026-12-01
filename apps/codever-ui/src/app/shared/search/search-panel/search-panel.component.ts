import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  QueryList,
  ViewChildren,
} from '@angular/core';
import { ActiveDescendantKeyManager } from '@angular/cdk/a11y';
import { Subscription } from 'rxjs';
import { Search } from '../../../core/model/user-data';
import { SearchDomain } from '../../../core/model/search-domain.enum';
import { activeScopes, Scope, scopeSuggestionId } from '../search-scope-chips';
import { SearchPanelOptionDirective } from './search-panel-option.directive';

interface ScopeChip {
  scope: Scope;
  label: string;
  icon: string;
}

export interface SearchRemoval {
  search: Search;
  event: MouseEvent;
}

@Component({
  selector: 'app-search-panel',
  templateUrl: './search-panel.component.html',
  styleUrls: ['./search-panel.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [SearchPanelOptionDirective],
  host: {
    'data-test': 'search-panel',
    // Keeps the focus in the search input while the panel is used.
    '(mousedown)': '$event.preventDefault()',
  },
})
export class SearchPanelComponent
  implements OnChanges, AfterViewInit, OnDestroy
{
  @Input() searchText: string | null = '';
  @Input() searchDomain: string = SearchDomain.ALL_PUBLIC;
  @Input() userIsLoggedIn = false;
  @Input() searches: Search[] = [];
  @Input() scopeSuggestions: Scope[] = [];
  @Input() highlightFirstSuggestion = false;

  @Output() domainSelected = new EventEmitter<string>();
  @Output() scopeToggled = new EventEmitter<Scope>();
  @Output() scopeSuggestionSelected = new EventEmitter<Scope>();
  @Output() addTag = new EventEmitter<void>();
  @Output() searchSelected = new EventEmitter<Search>();
  @Output() searchRemoved = new EventEmitter<SearchRemoval>();

  @ViewChildren(SearchPanelOptionDirective)
  options: QueryList<SearchPanelOptionDirective>;

  readonly listId = 'search-panel-list';
  readonly personalDomain: string = SearchDomain.ALL_MINE;
  readonly publicDomain: string = SearchDomain.ALL_PUBLIC;
  readonly scopeChips: ScopeChip[] = [
    { scope: 'pinned', label: 'Pinned', icon: 'fas fa-thumbtack' },
    { scope: 'history', label: 'History', icon: 'fas fa-history' },
    { scope: 'read-later', label: 'Read later', icon: 'fas fa-clock' },
    { scope: 'favorites', label: 'Favorites', icon: 'fas fa-star' },
  ];

  activeScopes: Scope[] = [];

  private keyManager: ActiveDescendantKeyManager<SearchPanelOptionDirective>;
  private optionsChanges: Subscription;

  ngOnChanges(): void {
    this.activeScopes = activeScopes(this.searchText);
  }

  ngAfterViewInit(): void {
    this.keyManager = new ActiveDescendantKeyManager(this.options).withWrap();
    this.optionsChanges = this.options.changes.subscribe(() =>
      this.keyManager.setActiveItem(-1)
    );
  }

  ngOnDestroy(): void {
    this.optionsChanges?.unsubscribe();
    this.keyManager?.destroy();
  }

  get activeSearch(): Search | null {
    const value = this.keyManager?.activeItem?.value;
    return value && typeof value === 'object' ? value : null;
  }

  /** The scope suggestion chosen with the arrow keys, if any. */
  get activeScope(): Scope | null {
    const value = this.keyManager?.activeItem?.value;
    return typeof value === 'string' ? value : null;
  }

  get hasActiveOption(): boolean {
    return !!this.keyManager?.activeItem;
  }

  get activeOptionId(): string | null {
    return this.keyManager?.activeItem?.id ?? null;
  }

  readonly suggestionId = scopeSuggestionId;

  chipFor(scope: Scope): ScopeChip {
    return (
      this.scopeChips.find((chip) => chip.scope === scope) ?? {
        scope,
        label: scope,
        icon: 'fas fa-filter',
      }
    );
  }

  resetActiveOption(): void {
    this.keyManager?.setActiveItem(-1);
  }

  /** Moves the active recent search on Arrow keys; returns whether handled. */
  onKeydown(event: KeyboardEvent): boolean {
    if (
      !this.keyManager ||
      (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')
    ) {
      return false;
    }
    if (event.key === 'ArrowDown') {
      this.keyManager.setNextItemActive();
    } else {
      this.keyManager.setPreviousItemActive();
    }
    event.preventDefault();
    return true;
  }

  isScopeOn(scope: Scope): boolean {
    return this.activeScopes.includes(scope);
  }
}
