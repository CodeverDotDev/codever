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
  template: `
    <h2 class="h4">{{ heading() }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()">
      <div class="mb-3">
        <label class="form-label" for="title">Title</label>
        <input
          id="title"
          class="form-control"
          autocomplete="off"
          aria-describedby="privacy"
          formControlName="title"
          appAutofocus
        />
      </div>
      <div class="mb-3">
        <label class="form-label" for="tags">Tags</label>
        <input
          id="tags"
          class="form-control"
          autocomplete="off"
          aria-describedby="tags-help privacy"
          formControlName="tags"
        />
        <div id="tags-help" class="form-text">
          Separated by commas, at most {{ limits.tags }}.
        </div>
        <div id="privacy" class="alert alert-info mt-2 mb-0 py-2">
          Title and tags are encrypted on this computer. If you sync the note in
          the future, they will be readable online. Put sensitive data into the
          content or the copyable fields.
        </div>
      </div>
      @if (isNotebook) {
        <p>
          The notebook {{ initial().sourceFileName }} is part of this note. Its
          content cannot be edited here.
        </p>
      } @else {
        <div class="mb-3">
          <label class="form-label" for="content">Content (Markdown)</label>
          <textarea
            id="content"
            class="form-control font-monospace"
            rows="14"
            aria-describedby="content-help"
            formControlName="content"
          ></textarea>
          <div id="content-help" class="form-text">
            {{ form.controls.content.value.length.toLocaleString('en-US') }} of
            {{ limits.content.toLocaleString('en-US') }} characters
          </div>
        </div>
      }
      <fieldset class="mb-3" formArrayName="copyableFields">
        <legend class="fs-6">Copyable fields</legend>
        <p class="form-text mt-0">
          For values you want to copy with one click, such as a password or an
          account number. They are removed from the clipboard after 60 seconds.
        </p>
        @for (field of fields.controls; track field; let index = $index) {
          <div class="row g-2 mb-2" [formGroupName]="index">
            <div class="col-4">
              <input
                class="form-control"
                autocomplete="off"
                placeholder="Label"
                [attr.aria-label]="'Label of field ' + (index + 1)"
                formControlName="label"
              />
            </div>
            <div class="col">
              <input
                class="form-control"
                autocomplete="off"
                placeholder="Value"
                [attr.aria-label]="'Value of field ' + (index + 1)"
                formControlName="value"
              />
            </div>
            <div class="col-auto">
              <button
                type="button"
                class="btn btn-outline-secondary"
                [attr.aria-label]="'Remove field ' + (index + 1)"
                (click)="fields.removeAt(index)"
              >
                Remove
              </button>
            </div>
          </div>
        }
        @if (fields.length < limits.copyableFields) {
          <button
            type="button"
            class="btn btn-sm btn-outline-secondary"
            (click)="addField()"
          >
            Add a field
          </button>
        }
      </fieldset>
      <div class="mb-3">
        <label class="form-label" for="reference">Reference (optional)</label>
        <input
          id="reference"
          class="form-control"
          autocomplete="off"
          placeholder="For example a web address"
          formControlName="reference"
        />
      </div>
      @if (problems().length) {
        <div class="alert alert-danger" role="alert">
          The note was not saved:
          <ul class="mb-0">
            @for (problem of problems(); track problem) {
              <li>{{ problem }}</li>
            }
          </ul>
        </div>
      }
      @if (action.error()) {
        <p class="alert alert-danger" role="alert">{{ action.error() }}</p>
      }
      @if (drafts.failed()) {
        <p class="alert alert-warning" role="alert">
          Your changes cannot be kept as a draft. Save the note before you quit
          the app or lock the vault.
        </p>
      }
      @if (confirming()) {
        <p>Discard your changes? They cannot be brought back.</p>
        <button
          type="button"
          class="btn btn-danger me-2"
          [disabled]="action.busy()"
          (click)="discard()"
        >
          Discard changes
        </button>
        <button
          type="button"
          class="btn btn-outline-secondary"
          [disabled]="action.busy()"
          (click)="confirming.set(false)"
        >
          Keep editing
        </button>
      } @else {
        <button
          type="submit"
          class="btn btn-primary"
          [disabled]="action.busy()"
        >
          Save
        </button>
        <button
          type="button"
          class="btn btn-link"
          [disabled]="action.busy()"
          (click)="cancel()"
        >
          Cancel
        </button>
      }
    </form>
  `,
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
  isNotebook = false;

  /** Missing for a new note until its first draft is saved. */
  private id?: string;
  private changed = false;

  ngOnInit(): void {
    const { id, contentType, copyableFields, tags, ...note } = this.initial();
    this.id = id;
    this.isNotebook = contentType === 'notebook';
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
    const { contentType, notebookContent, sourceFileName, content } =
      this.initial();
    const form = this.form.getRawValue();
    return {
      ...form,
      id: this.id,
      tags: form.tags.split(',').filter((tag) => tag.trim() !== ''),
      content: this.isNotebook ? content : form.content,
      contentType,
      notebookContent,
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
      await this.drafts.stop();
      try {
        this.saved.emit(await unwrap(this.vault.api.saveNote(this.value())));
      } catch (error) {
        // Not saved, so the draft has to be kept again.
        this.drafts.changed();
        throw error;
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
