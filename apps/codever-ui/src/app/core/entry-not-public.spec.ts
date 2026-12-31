import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { HttpClientLocalStorageService } from './cache/http-client-local-storage.service';
import { Bookmark } from './model/bookmark';
import { Note } from './model/note';
import { PersonalBookmarksService } from './personal-bookmarks.service';
import { PersonalNotesService } from './personal-notes.service';

describe.each(['bookmark', 'note'] as const)('Saving a %s', (type) => {
  const setUp = () => {
    const put = vi.fn().mockReturnValue(of({}));
    const invalidateEntryCaches = vi.fn();
    const http = { put } as unknown as HttpClient;
    const cache = {
      invalidateEntryCaches,
    } as unknown as HttpClientLocalStorageService;
    const save = (isPublic: boolean, wasPublic: boolean) => {
      const entry = { _id: '1', userId: 'me', public: isPublic };
      return type === 'bookmark'
        ? new PersonalBookmarksService(http, cache).updateBookmark(entry as Bookmark, wasPublic)
        : new PersonalNotesService(http, cache).updateNote(entry as Note, wasPublic);
    };
    return { put, invalidateEntryCaches, save };
  };

  it.each([
    { isPublic: true, wasPublic: true, params: { ifPublic: 'true' } },
    { isPublic: true, wasPublic: false, params: {} },
    { isPublic: false, wasPublic: true, params: {} },
  ])('public: $isPublic, shown as public: $wasPublic', ({ isPublic, wasPublic, params }) => {
    const { put, save } = setUp();
    save(isPublic, wasPublic).subscribe();
    expect(put.mock.calls[0][2].params).toEqual(params);
  });

  it('drops the cached public copy when the API refuses the save', () => {
    const { put, invalidateEntryCaches, save } = setUp();
    put.mockReturnValue(throwError(() => new HttpErrorResponse({
      status: 409,
      error: { type: 'EntryNotPublicError' },
    })));
    save(true, true).subscribe({ error: () => undefined });
    expect(invalidateEntryCaches).toHaveBeenCalledWith(type);

    invalidateEntryCaches.mockClear();
    put.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    save(true, true).subscribe({ error: () => undefined });
    expect(invalidateEntryCaches).not.toHaveBeenCalled();
  });
});
