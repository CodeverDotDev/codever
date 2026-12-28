import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  output,
  signal,
} from '@angular/core';
import type { NoteInput } from '../../../codever-desktop/src/core/note';
import type {
  DraftList,
  NoteList,
} from '../../../codever-desktop/src/preload/api';
import { Action } from './action';
import { NOTE_MESSAGES } from './messages';
import type { ImportedNote } from './note-import';
import { IMPORT_FILE_TYPES, importFile, ImportError } from './note-import';
import { unwrap, VaultService } from './vault.service';

/**
 * All notes, with search, drafts and import. The search itself happens in the
 * main process (src/core/search.ts in apps/codever-desktop), which has the text
 * of all notes. The page gets only titles and tags.
 */
@Component({
  selector: 'app-note-list',
  imports: [DatePipe],
  template: `
    @if (drafts(); as list) {
      @for (draft of list.drafts; track draft.id) {
        <div class="alert alert-warning" data-draft>
          Unsaved {{ draft.isNew ? 'new note' : 'changes' }}:
          <strong>{{ draft.title || 'Without a title' }}</strong>,
          {{ draft.savedAt | date: 'medium' }}
          <div class="mt-2">
            <button
              type="button"
              class="btn btn-sm btn-primary me-2"
              [disabled]="action.busy()"
              (click)="continueDraft(draft.id)"
            >
              Continue editing
            </button>
            <button
              type="button"
              class="btn btn-sm btn-outline-secondary"
              [disabled]="action.busy()"
              (click)="discardDraft(draft.id)"
            >
              Discard
            </button>
          </div>
        </div>
      }
      @if (list.unreadable) {
        <p class="alert alert-danger">
          {{ list.unreadable }}
          {{ list.unreadable === 1 ? 'draft' : 'drafts' }} cannot be read. The
          files were damaged or changed outside the app, and are kept.
        </p>
      }
    }
    @if (list()?.unreadable.length; as count) {
      <div class="alert alert-danger">
        {{ count }} {{ count === 1 ? 'note' : 'notes' }} cannot be read. The
        files were damaged or changed outside the app. They are kept as they
        are, and all other notes can be used.
        <details>
          <summary>Files in the folder "notes"</summary>
          <ul class="mb-0">
            @for (note of list()?.unreadable; track note.id) {
              <li class="font-monospace">{{ note.id }}.json</li>
            }
          </ul>
        </details>
      </div>
    }
    <div class="mb-3">
      <button
        type="button"
        class="btn btn-primary me-2"
        (click)="created.emit()"
      >
        New note
      </button>
      <button
        type="button"
        class="btn btn-outline-secondary"
        [disabled]="action.busy()"
        (click)="file.click()"
      >
        Import a file
      </button>
      <input
        #file
        type="file"
        hidden
        aria-label="File to import"
        [accept]="fileTypes"
        (change)="import(file)"
      />
    </div>
    @if (importError()) {
      <p class="alert alert-danger" role="alert">{{ importError() }}</p>
    }
    @if (action.error()) {
      <p class="alert alert-danger" role="alert">{{ action.error() }}</p>
    }
    @if (list(); as list) {
      <div class="row g-2 mb-3">
        <div class="col">
          <input
            type="search"
            class="form-control"
            placeholder="Search"
            aria-label="Search all notes"
            autocomplete="off"
            maxlength="200"
            [value]="vault.filter().text ?? ''"
            (input)="search({ text: $any($event.target).value })"
          />
        </div>
        @if (list.tags.length) {
          <div class="col-4">
            <select
              class="form-select"
              aria-label="Tag"
              (change)="search({ tag: $any($event.target).value || undefined })"
            >
              <option value="">All tags</option>
              @for (tag of list.tags; track tag) {
                <option [value]="tag" [selected]="tag === vault.filter().tag">
                  {{ tag }}
                </option>
              }
            </select>
          </div>
        }
      </div>
      <div class="list-group" data-notes>
        @for (note of list.notes; track note.id) {
          <button
            type="button"
            class="list-group-item list-group-item-action"
            (click)="opened.emit(note.id)"
          >
            <span class="fw-semibold">{{ note.title }}</span>
            <span class="d-block small text-secondary">
              @for (tag of note.tags; track tag) {
                <span class="badge text-bg-secondary me-1">{{ tag }}</span>
              }
              {{ note.updatedAt | date: 'mediumDate' }}
            </span>
          </button>
        } @empty {
          <p>
            {{
              vault.filter().text?.trim() || vault.filter().tag
                ? 'No note matches.'
                : 'There are no notes yet.'
            }}
          </p>
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoteListComponent implements OnInit {
  readonly created = output<void>();
  readonly opened = output<string>();
  readonly draftContinued = output<NoteInput>();
  readonly imported = output<ImportedNote>();

  readonly vault = inject(VaultService);
  readonly fileTypes = IMPORT_FILE_TYPES;
  readonly action = new Action(NOTE_MESSAGES);
  readonly importError = signal('');
  readonly list = signal<NoteList | undefined>(undefined);
  readonly drafts = signal<DraftList | undefined>(undefined);

  ngOnInit(): void {
    void this.action.run(async () => {
      this.drafts.set(await unwrap(this.vault.api.listDrafts()));
      const list = await this.load();
      // Its last note may have been changed or deleted in the meantime.
      const { tag } = this.vault.filter();
      if (tag !== undefined && !list.tags.includes(tag)) {
        this.vault.filter.update((filter) => ({ ...filter, tag: undefined }));
        await this.load();
      }
    });
  }

  private async load(): Promise<NoteList> {
    const filter = this.vault.filter();
    const list = await unwrap(this.vault.api.listNotes(filter));
    // While typing, only the answer to the latest search counts.
    if (filter === this.vault.filter()) {
      this.list.set(list);
    }
    return list;
  }

  /** Not with Action, which would ignore input while a search is running. */
  async search(change: { text?: string; tag?: string }): Promise<void> {
    this.vault.filter.update((filter) => ({ ...filter, ...change }));
    try {
      await this.load();
    } catch (error) {
      this.action.fail(error);
    }
  }

  continueDraft(id: string): Promise<void> {
    return this.action.run(async () =>
      this.draftContinued.emit(await unwrap(this.vault.api.getDraft(id)))
    );
  }

  discardDraft(id: string): Promise<void> {
    return this.action.run(async () => {
      await unwrap(this.vault.api.discardDraft(id));
      this.drafts.set(await unwrap(this.vault.api.listDrafts()));
    });
  }

  async import(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    // Otherwise, choosing the same file again would not be a change.
    input.value = '';
    this.importError.set('');
    if (!file) {
      return;
    }
    try {
      this.imported.emit(await importFile(file));
    } catch (error) {
      this.importError.set(
        error instanceof ImportError
          ? error.message
          : 'This file cannot be read.'
      );
    }
  }
}
