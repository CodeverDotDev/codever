import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { AuthenticationService } from '../../core/auth/authentication.service';
import { Note } from '../../core/model/note';
import { UserInfoStore } from '../../core/user/user-info.store';
import { ModerationBadgesPipe } from './moderation-badges.pipe';

describe('Personal moderation badge lookup', () => {
  let id: BehaviorSubject<string>;
  let http: HttpTestingController;
  const url = (user: string) => `${environment.API_URL}/personal/users/${user}/moderation-notices/badges`;
  const ownNote = (index: number): Note => ({
    type: 'note', _id: `n${index}`, title: 'Private', content: 'Body',
    tags: [], userId: 'owner', public: false,
  });

  beforeEach(() => {
    id = new BehaviorSubject('owner');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), ModerationBadgesPipe,
        { provide: AuthenticationService, useValue: { isLoggedIn: () => true } },
        { provide: UserInfoStore, useValue: { getUserId$: () => id } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  it('requests at most 100 owned private targets per call and clears old badges on account change', () => {
    const next = vi.fn();
    const subscription = TestBed.inject(ModerationBadgesPipe).transform([
      ...Array.from({ length: 101 }, (_, index) => ownNote(index)),
      { ...ownNote(102), public: true },
      { ...ownNote(103), userId: 'other' },
    ]).subscribe(next);
    const requests = http.match({ method: 'POST', url: url('owner') });
    expect(requests.map(({ request }) => request.body.entries.length)).toEqual([100, 1]);
    expect(requests[1].request.body).toEqual({ entries: [{ type: 'note', id: 'n100' }] });
    expect(requests[0].request.cache).toBe('no-store');
    requests[0].flush({ entries: [] });
    requests[1].flush({ entries: [{ type: 'note', id: 'n100' }] });
    expect(next).toHaveBeenLastCalledWith({ ids: new Set(['note:n100']) });
    id.next('other');
    expect(next).toHaveBeenLastCalledWith({});
    const other = http.expectOne(url('other'));
    id.next(null);
    expect(other.cancelled).toBe(true);
    id.next('other');
    http.expectOne(url('other')).flush(null, { status: 503, statusText: 'Unavailable' });
    expect(next).toHaveBeenLastCalledWith({ unavailable: true });
    subscription.unsubscribe();
    http.verify();
  });
});
