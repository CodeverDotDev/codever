import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';

/**
 * Adds an eye button to a passphrase input, which shows what was typed:
 *
 *   <app-passphrase-field>
 *     <input id="passphrase" class="form-control" type="password" />
 *   </app-passphrase-field>
 *
 * The input stays in the form that uses it, so form controls and labels work
 * as usual. Only its type changes: "password" shows dots, "text" the letters.
 * The browser also protects the two differently. Text cannot be copied out of
 * a password input, and macOS stops other apps from reading the keys typed
 * into one. So the passphrase should not stay visible for longer than needed,
 * and is hidden again when the form is submitted or the window loses the
 * focus. Locking needs nothing here, because it loads a new page.
 */
@Component({
  selector: 'app-passphrase-field',
  template: `
    <ng-content />
    <!-- type="button", because a button in a form submits it otherwise.
         Without preventDefault, a click would take the cursor out of the
         input. The button can still be reached with the Tab key. -->
    <button
      type="button"
      class="btn btn-outline-secondary"
      [attr.aria-label]="label()"
      [attr.aria-controls]="input.id"
      [title]="label()"
      (mousedown)="$event.preventDefault()"
      (click)="setVisible(!visible())"
    >
      <i
        class="fas fa-fw"
        [class.fa-eye]="!visible()"
        [class.fa-eye-slash]="visible()"
        aria-hidden="true"
      ></i>
    </button>
  `,
  host: { class: 'input-group', '(window:blur)': 'setVisible(false)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PassphraseFieldComponent implements OnInit {
  readonly visible = signal(false);
  input: HTMLInputElement;

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  ngOnInit(): void {
    this.input = this.element.nativeElement.querySelector('input');
    this.element.nativeElement
      .closest('form')
      .addEventListener('submit', () => this.setVisible(false));
  }

  label(): string {
    return this.visible() ? 'Hide passphrase' : 'Show passphrase';
  }

  setVisible(visible: boolean): void {
    this.visible.set(visible);
    this.input.type = visible ? 'text' : 'password';
  }
}
