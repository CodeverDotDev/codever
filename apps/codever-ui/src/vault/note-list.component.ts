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
  templateUrl: './note-list.component.html',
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
