import { describe, expect, it, vi } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import iziToast from 'izitoast';
import { of, throwError } from 'rxjs';
import { SaveBookmarkFormComponent } from './save-bookmark-form.component';
import { Bookmark } from '../../core/model/bookmark';

/**
 * After an edited bookmark is saved, the owner lands on its details page,
 * which shows the result and offers "Undo last save" with the bookmark as it
 * was loaded; the editor is replaced in the browser history, so Back returns
 * to where the edit started.
 */
const editorFor = (options: { isAdmin: boolean; ownerId: string }) => {
  const updateBookmark = vi.fn((bookmark: Bookmark) => of(bookmark));
  const adminUpdate = vi.fn((bookmark: Bookmark) => of(bookmark));
  const navigate = vi.fn();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- private members of a large form component, set up without its 25 constructor dependencies
  const editor: any = Object.create(SaveBookmarkFormComponent.prototype);
  Object.assign(editor, {
    userId: 'me',
    bookmark: { _id: 'b1', userId: options.ownerId, userDisplayName: 'Owner' },
    bookmarkBeforeEdit: { _id: 'b1', name: 'Before edit' },
    markdownService: { toHtml: () => '<p>d</p>' },
    keycloakService: { isUserInRole: () => options.isAdmin },
    personalBookmarksService: { updateBookmark },
    adminService: { updateBookmark: adminUpdate },
    userDataStore: { updateUserDataHistory$: () => of({}) },
    router: { navigate },
  });
  return { editor, updateBookmark, adminUpdate, navigate };
};

const edited = (): Bookmark =>
  ({ name: 'Edited', location: 'https://example.com', description: 'd', tags: [] }) as Bookmark;

describe('After saving an edited bookmark', () => {
  it('opens the details page in place of the editor, with the undo', () => {
    const { editor, navigate } = editorFor({ isAdmin: false, ownerId: 'me' });

    editor.updateBookmark(edited());

    expect(navigate).toHaveBeenCalledWith(
      ['./my-bookmarks/b1/details'],
      expect.objectContaining({
        replaceUrl: true,
        state: {
          bookmark: expect.objectContaining({ _id: 'b1', name: 'Edited' }),
          undoLastSave: { _id: 'b1', name: 'Before edit' },
        },
      })
    );
  });

  it('keeps the edits when the bookmark was made private meanwhile', () => {
    const toast = vi.spyOn(iziToast, 'warning').mockImplementation(() => undefined);
    const { editor, updateBookmark, navigate } = editorFor({
      isAdmin: false,
      ownerId: 'me',
    });
    const patchValue = vi.fn();
    Object.assign(editor, { makePublic: true, bookmarkForm: { patchValue } });
    editor.bookmark.public = true;
    updateBookmark.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({
        status: 409,
        error: { type: 'EntryNotPublicError' },
      }))
    );

    editor.updateBookmark({ ...edited(), public: true });

    expect(updateBookmark.mock.lastCall).toEqual([expect.anything(), true]);
    expect(navigate).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledOnce();
    // the owner's notice appears, and saving again keeps the bookmark private
    expect(editor.bookmark.public).toBe(false);
    expect(editor.makePublic).toBe(false);
    expect(patchValue).toHaveBeenCalledWith({ public: false });

    // publishing it now is deliberate, so it is not refused again
    editor.updateBookmark({ ...edited(), public: true });
    expect(updateBookmark.mock.lastCall).toEqual([expect.anything(), false]);
    expect(navigate).toHaveBeenCalled();
  });

  it('keeps the history list for an admin edit of another user bookmark', () => {
    const { editor, adminUpdate, navigate } = editorFor({
      isAdmin: true,
      ownerId: 'someone-else',
    });

    editor.updateBookmark(edited());

    expect(adminUpdate).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/history']);
  });
});
