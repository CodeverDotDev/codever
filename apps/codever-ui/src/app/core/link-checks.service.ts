import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { HttpClientLocalStorageService } from './cache/http-client-local-storage.service';
import { Bookmark } from './model/bookmark';
import {
  LinkCheckExclusions,
  LinkCheckGroup,
  LinkCheckResultList,
  LinkCheckState,
} from './model/link-check';

/** Checks of the user's own public links. Nothing here is cached. */
@Injectable({ providedIn: 'root' })
export class LinkChecksService {
  constructor(
    private httpClient: HttpClient,
    private localStorageHttp: HttpClientLocalStorageService
  ) {}

  getLatest(userId: string): Observable<LinkCheckState> {
    return this.httpClient.get<LinkCheckState>(
      this.url(userId, 'runs/latest')
    );
  }

  start(userId: string): Observable<LinkCheckState> {
    return this.httpClient.post<LinkCheckState>(this.url(userId, 'runs'), {});
  }

  stop(userId: string): Observable<LinkCheckState> {
    return this.httpClient.post<LinkCheckState>(
      this.url(userId, 'runs/latest/stop'),
      {}
    );
  }

  getResults(
    userId: string,
    group: LinkCheckGroup,
    page: number,
    limit: number
  ): Observable<LinkCheckResultList> {
    return this.httpClient.get<LinkCheckResultList>(
      this.url(userId, 'results'),
      { params: { group, page, limit } }
    );
  }

  replaceLink(
    userId: string,
    bookmarkId: string,
    location: string
  ): Observable<Bookmark> {
    return this.httpClient
      .patch<Bookmark>(this.resultUrl(userId, bookmarkId, 'link'), { location })
      .pipe(tap(() => this.forgetCachedBookmarks()));
  }

  dismiss(userId: string, bookmarkId: string): Observable<void> {
    return this.httpClient.post<void>(
      this.resultUrl(userId, bookmarkId, 'dismiss'),
      {}
    );
  }

  undo(userId: string, bookmarkId: string): Observable<Bookmark> {
    return this.httpClient
      .post<Bookmark>(this.resultUrl(userId, bookmarkId, 'undo'), {})
      .pipe(tap(() => this.forgetCachedBookmarks()));
  }

  getExclusions(userId: string): Observable<LinkCheckExclusions> {
    return this.httpClient.get<LinkCheckExclusions>(
      this.url(userId, 'exclusions')
    );
  }

  excludeBookmark(userId: string, bookmarkId: string): Observable<void> {
    return this.httpClient
      .put<void>(this.resultUrl(userId, bookmarkId, 'exclusion'), {})
      .pipe(tap(() => this.forgetCachedBookmarks()));
  }

  includeBookmark(userId: string, bookmarkId: string): Observable<void> {
    return this.httpClient.delete<void>(
      this.resultUrl(userId, bookmarkId, 'exclusion')
    );
  }

  excludeSite(userId: string, host: string): Observable<{ host: string }> {
    return this.httpClient
      .post<{ host: string }>(this.url(userId, 'excluded-sites'), { host })
      .pipe(tap(() => this.forgetCachedBookmarks()));
  }

  includeSite(userId: string, host: string): Observable<void> {
    return this.httpClient.delete<void>(
      this.url(userId, `excluded-sites/${encodeURIComponent(host)}`)
    );
  }

  /** The cached history contains links and badges, which a check changes. */
  forgetCachedBookmarks(): void {
    this.localStorageHttp.invalidateEntryCaches('bookmark');
  }

  private url(userId: string, path: string): string {
    return `${environment.API_URL}/personal/users/${encodeURIComponent(
      userId
    )}/link-checks/${path}`;
  }

  private resultUrl(userId: string, bookmarkId: string, path: string): string {
    return this.url(
      userId,
      `results/${encodeURIComponent(bookmarkId)}/${path}`
    );
  }
}
