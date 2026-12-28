import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import type { NoteInput } from '../../../codever-desktop/src/core/note';
import type { NoteDetails } from '../../../codever-desktop/src/preload/api';
import { Action } from './action';
import { NOTE_MESSAGES } from './messages';
import { NoteContentComponent } from './note-content.component';
import { unwrap, VaultService } from './vault.service';

/** Shows one note, with everything that can be done with it. */
@Component({
  selector: 'app-note-view',
  imports: [DatePipe, NoteContentComponent],
  template: `
    <button type="button" class="btn btn-link px-0" (click)="closed.emit()">
      ← All notes
    </button>
    @if (action.error()) {
      <p class="alert alert-danger" role="alert">{{ action.error() }}</p>
    }
    @if (note(); as note) {
      <h2>{{ note.title }}</h2>
      <p class="text-secondary">
        @for (tag of note.tags; track tag) {
          <span class="badge text-bg-secondary me-1">{{ tag }}</span>
        }
        Changed {{ note.updatedAt | date: 'medium' }}
      </p>
      @if (hasDraft()) {
        <p class="alert alert-warning">
          This note has changes that were not saved.
          <button
            type="button"
            class="btn btn-sm btn-primary ms-2"
            [disabled]="action.busy()"
            (click)="continueDraft()"
          >
            Continue editing
          </button>
          <button
            type="button"
            class="btn btn-sm btn-outline-secondary ms-2"
            [disabled]="action.busy()"
            (click)="discardDraft()"
          >
            Discard changes
          </button>
        </p>
      }
      <app-vault-note-content [note]="note" />
      @if (note.reference; as reference) {
        <p>
          Reference:
          @if (isWebAddress(reference)) {
            <a [href]="reference" target="_blank" rel="noopener noreferrer">{{
              reference
            }}</a>
          } @else {
            {{ reference }}
          }
        </p>
      }
      <div class="mt-4">
        @if (confirming()) {
          <p>
            Delete this note? It cannot be brought back. Backups you made
            earlier still contain it.
          </p>
          <button
            type="button"
            class="btn btn-danger me-2"
            [disabled]="action.busy()"
            (click)="delete()"
          >
            Delete note
          </button>
          <button
            type="button"
            class="btn btn-outline-secondary"
            [disabled]="action.busy()"
            (click)="confirming.set(false)"
          >
            Keep note
          </button>
        } @else {
          @if (!hasDraft()) {
            <button
              type="button"
              class="btn btn-primary me-2"
              (click)="edited.emit(note)"
            >
              Edit
            </button>
          }
          <button
            type="button"
            class="btn btn-outline-danger"
            (click)="confirming.set(true)"
          >
            Delete…
          </button>
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoteViewComponent implements OnInit {
  readonly id = input.required<string>();
  readonly closed = output<void>();
  readonly edited = output<NoteInput>();

  private readonly vault = inject(VaultService);
  readonly action = new Action(NOTE_MESSAGES);
  readonly note = signal<NoteDetails | undefined>(undefined);
  readonly hasDraft = signal(false);
  readonly confirming = signal(false);

  ngOnInit(): void {
    void this.action.run(async () => {
      const { drafts } = await unwrap(this.vault.api.listDrafts());
      this.hasDraft.set(drafts.some(({ id }) => id === this.id()));
      this.note.set(await unwrap(this.vault.api.getNote(this.id())));
    });
  }

  continueDraft(): Promise<void> {
    return this.action.run(async () =>
      this.edited.emit(await unwrap(this.vault.api.getDraft(this.id())))
    );
  }

  discardDraft(): Promise<void> {
    return this.action.run(async () => {
      await unwrap(this.vault.api.discardDraft(this.id()));
      this.hasDraft.set(false);
    });
  }

  delete(): Promise<void> {
    return this.action.run(async () => {
      await unwrap(this.vault.api.deleteNote(this.id()));
      this.closed.emit();
    });
  }

  isWebAddress(text: string): boolean {
    return /^https?:\/\/\S+$/i.test(text);
  }
}
