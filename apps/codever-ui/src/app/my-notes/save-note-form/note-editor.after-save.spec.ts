import { HttpErrorResponse } from '@angular/common/http';
import iziToast from 'izitoast';
import { Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Note } from '../../core/model/note';
import { NoteEditorComponent } from './note-editor.component';

describe('NoteEditorComponent after saving an edit', () => {
  it('opens the details page in place of the editor, with the undo', () => {
    const navigate = vi.fn();
    const editor = Object.create(
      NoteEditorComponent.prototype
    ) as NoteEditorComponent;
    Object.assign(editor, {
      note: { _id: 'note-1', userId: 'owner' },
      noteBeforeEdit: { _id: 'note-1', title: 'Before edit' },
      personalNotesService: { updateNote: (note: Note) => of(note) },
      destroy$: new Subject<void>(),
      userDataStore: { updateUserDataHistory$: () => of({}) },
      protection: undefined,
      router: { navigate },
    });

    editor.updateNote({ title: 'Edited', content: 'c', tags: [] } as Note);

    expect(navigate).toHaveBeenCalledWith(
      ['./my-notes/note-1/details'],
      expect.objectContaining({
        replaceUrl: true,
        state: expect.objectContaining({
          undoLastSave: { _id: 'note-1', title: 'Before edit' },
        }),
      })
    );
  });

  it('keeps the edits when the note was made private meanwhile', () => {
    const toast = vi.spyOn(iziToast, 'warning').mockImplementation(() => undefined);
    const navigate = vi.fn();
    const patchValue = vi.fn();
    const updateNote = vi.fn().mockReturnValue(
      throwError(() => new HttpErrorResponse({
        status: 409,
        error: { type: 'EntryNotPublicError' },
      }))
    );
    const editor = Object.create(
      NoteEditorComponent.prototype
    ) as NoteEditorComponent;
    Object.assign(editor, {
      note: { _id: 'note-1', userId: 'owner', public: true },
      noteForm: { patchValue },
      personalNotesService: { updateNote },
      destroy$: new Subject<void>(),
      cd: { markForCheck: vi.fn() },
      router: { navigate },
    });

    editor.updateNote({ title: 'Edited', public: true } as Note);

    expect(updateNote).toHaveBeenCalledWith(expect.anything(), true);
    expect(navigate).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledOnce();
    // the owner's notice appears, and saving again keeps the note private
    expect(editor.note.public).toBe(false);
    expect(patchValue).toHaveBeenCalledWith({ public: false });
  });
});
