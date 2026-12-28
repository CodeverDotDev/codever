import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnDestroy,
  OnInit,
  output,
  signal,
} from '@angular/core';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
} from '@angular/forms';
import { NOTE_LIMITS } from '../../../codever-desktop/src/core/limits';
import type { NoteInput } from '../../../codever-desktop/src/core/note';
import { findNoteProblems } from '../../../codever-desktop/src/core/note-rules';
import { Action } from './action';
import { AutofocusDirective } from './autofocus.directive';
import { DraftSaver } from './draft-saver';
import { NOTE_MESSAGES, noteProblemMessage } from './messages';
import { unwrap, VaultService } from './vault.service';

const text = (value = '') => new FormControl(value, { nonNullable: true });
const fieldGroup = (field = { label: '', value: '' }) =>
  new FormGroup({ label: text(field.label), value: text(field.value) });

/**
 * Creates or changes a note. Unsaved changes are kept as an encrypted draft
 * while typing. They never go to localStorage as in the web app, since that is
 * a readable file on the disk.
 */
@Component({
  selector: 'app-vault-note-editor',
  imports: [ReactiveFormsModule, AutofocusDirective],
  templateUrl: './note-editor.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoteEditorComponent implements OnInit, OnDestroy {
  /** What the editor starts with: a note, a draft or an imported file. */
  readonly initial = input.required<NoteInput>();
  readonly heading = input.required<string>();
  /** The content is not saved anywhere yet, as after an import. */
  readonly unsaved = input(false);
  /** The ID of the saved note. */
  readonly saved = output<string>();
  readonly cancelled = output<void>();

  private readonly vault = inject(VaultService);
  readonly limits = NOTE_LIMITS;
  readonly action = new Action(NOTE_MESSAGES);
  readonly drafts = new DraftSaver(async () => {
    this.id = await unwrap(this.vault.api.saveDraft(this.value()));
  });
  readonly problems = signal<string[]>([]);
  readonly confirming = signal(false);
  readonly form = new FormGroup({
    title: text(),
    tags: text(),
    content: text(),
    copyableFields: new FormArray<ReturnType<typeof fieldGroup>>([]),
    reference: text(),
  });
  readonly fields = this.form.controls.copyableFields;

  /** Missing for a new note until its first draft is saved. */
  private id?: string;
  private changed = false;

  ngOnInit(): void {
    const { id, copyableFields, tags, ...note } = this.initial();
    this.id = id;
    copyableFields?.forEach((field) => this.fields.push(fieldGroup(field)));
    this.form.patchValue({ ...note, tags: tags.join(', ') });
    this.form.valueChanges.subscribe(() => this.noteChanged());
    if (this.unsaved()) {
      this.noteChanged();
    }
    // Called before the vault locks or the app quits.
    this.vault.saveChanges = () => this.drafts.flush();
  }

  ngOnDestroy(): void {
    this.vault.saveChanges = undefined;
    void this.drafts.stop();
  }

  private noteChanged(): void {
    this.changed = true;
    this.drafts.changed();
  }

  private value(): NoteInput {
    const { contentType, sourceFileName } = this.initial();
    const form = this.form.getRawValue();
    return {
      ...form,
      id: this.id,
      tags: form.tags.split(',').filter((tag) => tag.trim() !== ''),
      contentType,
      sourceFileName,
    };
  }

  addField(): void {
    this.fields.push(fieldGroup());
  }

  save(): Promise<void> {
    return this.action.run(async () => {
      // The main process checks the same rules, but returns only one code.
      this.problems.set(findNoteProblems(this.value()).map(noteProblemMessage));
      if (this.problems().length > 0) {
        return;
      }
      // What is typed from here on would not be part of the saved note, and the
      // editor closes right after saving.
      this.form.disable({ emitEvent: false });
      try {
        await this.drafts.stop();
        this.saved.emit(await unwrap(this.vault.api.saveNote(this.value())));
      } catch (error) {
        // Not saved, so the draft has to be kept again.
        this.drafts.changed();
        throw error;
      } finally {
        this.form.enable({ emitEvent: false });
      }
    });
  }

  cancel(): void {
    if (this.changed) {
      this.confirming.set(true);
    } else {
      this.cancelled.emit();
    }
  }

  discard(): Promise<void> {
    return this.action.run(async () => {
      await this.drafts.stop();
      if (this.id) {
        await unwrap(this.vault.api.discardDraft(this.id));
      }
      this.cancelled.emit();
    });
  }
}
