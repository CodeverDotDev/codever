import {
  AfterViewInit,
  booleanAttribute,
  Directive,
  ElementRef,
  inject,
  input,
} from '@angular/core';

/**
 * Puts the cursor into a field when it appears. The HTML attribute "autofocus"
 * only works while a page loads, not for parts that Angular adds later.
 */
@Directive({ selector: '[appAutofocus]' })
export class AutofocusDirective implements AfterViewInit {
  readonly appAutofocus = input(true, { transform: booleanAttribute });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  ngAfterViewInit(): void {
    if (this.appAutofocus()) {
      this.element.nativeElement.focus();
    }
  }
}
