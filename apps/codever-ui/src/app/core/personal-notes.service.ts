import { Injectable } from '@angular/core';

import { shareReplay, tap } from 'rxjs/operators';

import { Observable } from 'rxjs';

import { CopyableField } from './model/copyable-field';
import { environment } from '../../environments/environment';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { UsedTag } from './model/used-tag';
import {
  HttpClientLocalStorageService,
  HttpOptions,
} from './cache/http-client-local-storage.service';
import { localStorageKeys } from './model/localstorage.cache-keys';
import { Note } from './model/note';
import { ifPublicParams, isEntryNotPublic } from './entry-not-public';

@Injectable()
export class PersonalNotesService {
  readonly personalNotesApiBaseUrl = environment.API_URL + '/personal/users';
  private headers = new HttpHeaders({ 'Content-Type': 'application/json' });

  constructor(
    private httpClient: HttpClient,
    private httpClientLocalStorageService: HttpClientLocalStorageService
  ) {}

  getPersonalNoteById(userId: string, noteId: string): Observable<Note> {
    return this.httpClient
      .get<Note>(`${this.personalNotesApiBaseUrl}/${userId}/notes/${noteId}`)
      .pipe(shareReplay(1));
  }

  getUserTagsForNotes(userId: string): Observable<UsedTag[]> {
    const options: HttpOptions = {
      url: `${this.personalNotesApiBaseUrl}/${userId}/notes/tags`,
      key: localStorageKeys.personalTagsNotes,
      cacheHours: 24,
      isSensitive: true,
    }; // cache it for a day

    return this.httpClientLocalStorageService
      .get<UsedTag[]>(options)
      .pipe(shareReplay());
  }

  getSuggestedNoteTags(userId: string): Observable<string[]> {
    return this.httpClient
      .get<string[]>(
        `${this.personalNotesApiBaseUrl}/${userId}/notes/suggested-tags`
      )
      .pipe(shareReplay(1));
  }

  /**
   * Saves only a new order of the note's copyable fields. The API answers 409
   * when the fields are not exactly the stored ones in another order.
   */
  updateCopyableFieldsOrder(
    userId: string,
    noteId: string,
    copyableFields: CopyableField[]
  ): Observable<Note> {
    return this.httpClient
      .put<Note>(
        `${this.personalNotesApiBaseUrl}/${userId}/notes/${noteId}/copyable-fields/order`,
        JSON.stringify({ copyableFields }),
        { headers: this.headers }
      )
      .pipe(
        tap(() =>
          this.httpClientLocalStorageService.invalidateEntryCaches('note')
        )
      );
  }

  /** @param wasPublic whether the page showed the note as public before */
  updateNote(note: Note, wasPublic = false): Observable<any> {
    return this.httpClient
      .put(
        `${this.personalNotesApiBaseUrl}/${note.userId}/notes/${note._id}`,
        JSON.stringify(note),
        { headers: this.headers, params: ifPublicParams(note, wasPublic) }
      )
      .pipe(
        tap({
          next: () =>
            this.httpClientLocalStorageService.invalidateEntryCaches('note'),
          error: (error) => {
            // the cached copy still says public
            if (isEntryNotPublic(error)) {
              this.httpClientLocalStorageService.invalidateEntryCaches('note');
            }
          },
        }),
        shareReplay(1)
      );
  }

  createNote(userId: string, note: Note): Observable<any> {
    return this.httpClient
      .post(
        `${this.personalNotesApiBaseUrl}/${userId}/notes`,
        JSON.stringify(note),
        {
          headers: this.headers,
          observe: 'response',
        }
      )
      .pipe(
        tap(() =>
          this.httpClientLocalStorageService.invalidateEntryCaches('note')
        ),
        shareReplay(1)
      );
  }

  deleteNoteById(userId: string, noteId: string): Observable<any> {
    return this.httpClient
      .delete(`${this.personalNotesApiBaseUrl}/${userId}/notes/${noteId}`, {
        headers: this.headers,
      })
      .pipe(
        tap(() =>
          this.httpClientLocalStorageService.invalidateEntryCaches('note')
        ),
        shareReplay(1)
      );
  }

  getFilteredPersonalNotes(
    searchText: string,
    limit: number,
    page: number,
    userId: string,
    include: string
  ) {
    const params = new HttpParams()
      .set('q', searchText)
      .set('page', page.toString())
      .set('limit', limit.toString())
      .set('include', include);

    return this.httpClient
      .get<Note[]>(`${this.personalNotesApiBaseUrl}/${userId}/notes`, {
        params: params,
      })
      .pipe(shareReplay(1));
  }

  getLatestNotes(userId: string, page = 1, limit = 10) {
    const params = new HttpParams()
      .set('page', page.toString())
      .set('limit', limit.toString());
    return this.httpClient
      .get<Note[]>(`${this.personalNotesApiBaseUrl}/${userId}/notes`, {
        params,
      })
      .pipe(shareReplay(1));
  }

  getAllMyNotes(userId: string): Observable<Note[]> {
    return this.httpClient
      .get<Note[]>(`${this.personalNotesApiBaseUrl}/${userId}/notes/export`)
      .pipe(shareReplay(1));
  }

}
