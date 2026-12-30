import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
  templateUrl: './note-view.component.html',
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
  /** Missing for the reserved type "notebook", which the app cannot change. */
  readonly editable = computed((): NoteInput | undefined => {
    const note = this.note();
    return note?.contentType === 'markdown'
      ? { ...note, contentType: note.contentType }
      : undefined;
  });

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
