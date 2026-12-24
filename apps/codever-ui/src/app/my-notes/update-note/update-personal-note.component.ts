import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { UserInfoStore } from '../../core/user/user-info.store';
import { PersonalNotesService } from '../../core/personal-notes.service';
import { Note } from '../../core/model/note';
import { EMPTY, Observable } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { NoteEditorComponent } from '../save-note-form/note-editor.component';
import { AsyncPipe } from '@angular/common';
import {
  EntryLoadError,
  EntryLoadErrorComponent,
  toEntryLoadError,
} from '../../shared/entry-load-error/entry-load-error.component';

@Component({
  selector: 'app-personal-note-update',
  templateUrl: './update-personal-note.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    NoteEditorComponent,
    EntryLoadErrorComponent,
    AsyncPipe,
    RouterLink,
  ],
})
export class UpdatePersonalNoteComponent implements OnInit {
  note$: Observable<Note>;
  loadError: EntryLoadError | null = null;
  noteId: string;
  userId: string;

  constructor(
    private route: ActivatedRoute,
    private personalNotesService: PersonalNotesService,
    private userInfoStore: UserInfoStore
  ) {}

  ngOnInit(): void {
    // Always load the latest version from the API before editing. Relying on a
    // note passed via router state (e.g. from the pinned / quick-access panel,
    // history or search) could load a stale copy and, on save, overwrite newer
    // changes made elsewhere (a lost update).
    this.note$ = this.userInfoStore.getUserInfoOidc$().pipe(
      switchMap((userInfo) => {
        this.userId = userInfo.sub;
        this.noteId = this.route.snapshot.paramMap.get('id');
        return this.personalNotesService
          .getPersonalNoteById(this.userId, this.noteId)
          .pipe(
            catchError((error: unknown) => {
              this.loadError = toEntryLoadError(error);
              return EMPTY;
            })
          );
      })
    );
  }
}
