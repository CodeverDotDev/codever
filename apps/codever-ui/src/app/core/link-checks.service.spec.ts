import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../environments/environment';
import { HttpClientLocalStorageService } from './cache/http-client-local-storage.service';
import { LinkChecksService } from './link-checks.service';

describe('LinkChecksService', () => {
  const base = `${environment.API_URL}/personal/users/owner/link-checks`;
  let service: LinkChecksService;
  let http: HttpTestingController;
  let invalidateEntryCaches: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    invalidateEntryCaches = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: HttpClientLocalStorageService,
          useValue: { invalidateEntryCaches },
        },
      ],
    });
    service = TestBed.inject(LinkChecksService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  const call = (request: Observable<unknown>, method: string, path: string) => {
    request.subscribe();
    const { request: sent, flush } = (() => {
      const testRequest = http.expectOne(
        (candidate) => candidate.url === `${base}/${path}`
      );
      return {
        request: testRequest.request,
        flush: () => testRequest.flush({}),
      };
    })();
    expect(sent.method).toBe(method);
    flush();
    return sent;
  };

  it('starts, follows and stops a check', () => {
    call(service.start('owner'), 'POST', 'runs');
    call(service.getLatest('owner'), 'GET', 'runs/latest');
    call(service.stop('owner'), 'POST', 'runs/latest/stop');
  });

  it('loads one page of a group', () => {
    const sent = call(
      service.getResults('owner', 'dead', 2, 20),
      'GET',
      'results'
    );
    expect(sent.params.toString()).toBe('group=dead&page=2&limit=20');
  });

  it('clears the cached history after a link or badge changed', () => {
    const sent = call(
      service.replaceLink('owner', 'b1', 'https://new.org'),
      'PATCH',
      'results/b1/link'
    );
    expect(sent.body).toEqual({ location: 'https://new.org' });
    call(service.undo('owner', 'b1'), 'POST', 'results/b1/undo');
    call(
      service.excludeBookmark('owner', 'b1'),
      'PUT',
      'results/b1/exclusion'
    );
    call(service.excludeSite('owner', 'a.org'), 'POST', 'excluded-sites');
    expect(invalidateEntryCaches).toHaveBeenCalledTimes(4);
    expect(invalidateEntryCaches).toHaveBeenCalledWith('bookmark');
  });

  it('dismisses and reverses exclusions', () => {
    call(service.dismiss('owner', 'b1'), 'POST', 'results/b1/dismiss');
    call(
      service.includeBookmark('owner', 'b1'),
      'DELETE',
      'results/b1/exclusion'
    );
    call(service.includeSite('owner', '::1'), 'DELETE', 'excluded-sites/%3A%3A1');
    call(service.getExclusions('owner'), 'GET', 'exclusions');
    expect(invalidateEntryCaches).not.toHaveBeenCalled();
  });
});
