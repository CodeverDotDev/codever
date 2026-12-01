import { Directive, ElementRef, Input } from '@angular/core';
import { Highlightable } from '@angular/cdk/a11y';
import { Search } from '../../../core/model/user-data';
import { Scope } from '../search-scope-chips';

let nextId = 0;

/** A scope suggestion (string) or a recent search (object). */
export type SearchPanelOptionValue = Scope | Search;

@Directive({
  selector: '[appSearchPanelOption]',
  host: {
    role: 'option',
    '[id]': 'id',
    '[class.active]': 'isActive',
    '[attr.aria-selected]': 'isActive',
  },
})
export class SearchPanelOptionDirective implements Highlightable {
  @Input({ alias: 'appSearchPanelOption', required: true })
  value: SearchPanelOptionValue;
  @Input() optionId?: string;

  private readonly generatedId = `search-panel-option-${nextId++}`;
  isActive = false;

  get id(): string {
    return this.optionId ?? this.generatedId;
  }

  constructor(readonly element: ElementRef<HTMLElement>) {}

  setActiveStyles(): void {
    this.isActive = true;
    this.element.nativeElement.scrollIntoView?.({ block: 'nearest' });
  }

  setInactiveStyles(): void {
    this.isActive = false;
  }
}
