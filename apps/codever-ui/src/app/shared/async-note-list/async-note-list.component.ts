import {
  ChangeDetectionStrategy,
  Component,
  Input,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Observable, of } from 'rxjs';
import { Note } from '../../core/model/note';
import { NoteDetailsComponent } from '../note-details/note-details.component';
import { PageNavigationBarComponent } from '../page-navigation-bar/page-navigation-bar.component';
import { AsyncPipe } from '@angular/common';
import { ModerationBadgesPipe } from '../pipe/moderation-badges.pipe';

@Component({
  selector: 'app-async-note-list',
  templateUrl: './async-note-list.component.html',
  styleUrls: ['./async-note-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NoteDetailsComponent, PageNavigationBarComponent, AsyncPipe, ModerationBadgesPipe],
})
export class AsyncNoteListComponent {
  private readonly hiddenNoteIds = signal(new Set<string>());

  @Input()
  notes$: Observable<Note[]>;

  @Input()
  personalList = false;

  @Input()
  queryText: string; // used for highlighting search terms in the bookmarks list

  @Input()
  callerPagination: string;

  @Input()
  showPagination = true;

  @Input()
  currentPage = 1;

  constructor(private route: ActivatedRoute) {}

  of(searchResult: Note) {
    return of(searchResult);
  }

  onNoteDeleted(note: Note): void {
    this.hideNote(note._id);
  }

  hideNote(id: string): void {
    if (id) {
      this.hiddenNoteIds.update((ids) => new Set(ids).add(id));
    }
  }

  visibleNotes(notes: Note[]): Note[] {
    const hidden = this.hiddenNoteIds();
    return notes.filter((note) => !note._id || !hidden.has(note._id));
  }
}
