import {
  ChangeDetectionStrategy,
  Component,
  output,
  signal,
} from '@angular/core';
import type { NoteInput } from '../../../codever-desktop/src/core/note';
import { NoteEditorComponent } from './note-editor.component';
import type { ImportedNote } from './note-import';
import { NoteListComponent } from './note-list.component';
import { NoteViewComponent } from './note-view.component';

/** What is shown at the moment. */
type View =
  | { kind: 'list' }
  | { kind: 'note'; id: string }
  | {
      kind: 'editor';
      heading: string;
      initial: NoteInput;
      unsaved?: boolean;
      /** Where "Cancel" leads. A new note has no other place than the list. */
      back?: string;
    };

const NEW_NOTE: NoteInput = {
  title: '',
  tags: [],
  content: '',
  contentType: 'markdown',
};

/** Connects the list, a single note and the editor. */
@Component({
  selector: 'app-notes',
  imports: [NoteEditorComponent, NoteListComponent, NoteViewComponent],
  template: `
    @for (notice of notices(); track notice) {
      <p class="alert alert-info">{{ notice }}</p>
    }
    @if (view(); as view) {
      @switch (view.kind) {
        @case ('list') {
          <app-note-list
            (created)="edit('New note', newNote)"
            (opened)="showNote($event)"
            (draftContinued)="continueDraft($event)"
            (imported)="editImport($event)"
          />
        }
        @case ('note') {
          <app-note-view
            [id]="view.id"
            (closed)="showList()"
            (edited)="edit('Edit note', $event, $event.id)"
          />
        }
        @case ('editor') {
          <app-vault-note-editor
            [heading]="view.heading"
            [initial]="view.initial"
            [unsaved]="!!view.unsaved"
            (saved)="showSaved($event)"
            (cancelled)="view.back ? showNote(view.back) : showList()"
          />
        }
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotesComponent {
  /** While editing, the screens around it must not replace the editor. */
  readonly editing = output<boolean>();

  readonly newNote = NEW_NOTE;
  readonly view = signal<View>({ kind: 'list' });
  /** About an imported file. */
  readonly notices = signal<string[]>([]);

  private show(view: View, notices: string[] = []): void {
    this.view.set(view);
    this.notices.set(notices);
    this.editing.emit(view.kind === 'editor');
  }

  showList(): void {
    this.show({ kind: 'list' });
  }

  showNote(id: string): void {
    this.show({ kind: 'note', id });
  }

  /** Keeps the notices, since what they say matters after saving as well. */
  showSaved(id: string): void {
    this.show({ kind: 'note', id }, this.notices());
  }

  edit(heading: string, initial: NoteInput, back?: string): void {
    this.show({ kind: 'editor', heading, initial, back });
  }

  continueDraft(draft: NoteInput): void {
    this.edit('Unsaved changes', draft);
  }

  editImport({ note, notices }: ImportedNote): void {
    this.show(
      { kind: 'editor', heading: 'New note', initial: note, unsaved: true },
      [
        `The original file ${note.sourceFileName} is unchanged and still readable. If nobody else should read it, delete it after saving the note.`,
        ...notices,
      ]
    );
  }
}
