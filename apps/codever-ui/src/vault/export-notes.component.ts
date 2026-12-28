import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Action } from './action';
import { AutofocusDirective } from './autofocus.directive';
import { EXPORT_MESSAGES, noteCount, skippedMessage } from './messages';
import { PassphraseFieldComponent } from './passphrase-field.component';
import { unwrap, VaultService } from './vault.service';

/** Warns before it saves readable copies of all notes. */
@Component({
  selector: 'app-export-notes',
  imports: [ReactiveFormsModule, AutofocusDirective, PassphraseFieldComponent],
  templateUrl: './export-notes.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportNotesComponent {
  readonly askPassphrase = input.required<boolean>();
  /** With a text that says what was exported. */
  readonly finished = output<string>();
  readonly cancelled = output<void>();

  private readonly vault = inject(VaultService);
  readonly action = new Action(EXPORT_MESSAGES);
  readonly passphrase = new FormControl('', { nonNullable: true });

  export(): Promise<void> {
    const passphrase = this.askPassphrase() ? this.passphrase.value : undefined;
    return this.action.run(async () => {
      const result = await unwrap(this.vault.api.exportNotes(passphrase));
      if (result) {
        this.finished.emit(
          `${noteCount(result.notes)} exported.${skippedMessage(result)}`
        );
      }
    });
  }
}
