import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { PersonalSearchService } from './personal-search.service';
import { environment } from '../../environments/environment';

describe('PersonalSearchService', () => {
  let service: PersonalSearchService;
  let http: HttpTestingController;
  const url = `${environment.API_URL}/personal/users/u1/search-results`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        PersonalSearchService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(PersonalSearchService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('omits the domain for personal searches', () => {
    service.getSearchResults('u1', 'react', 10, 1, 'all').subscribe();

    const request = http.expectOne((r) => r.url === url);
    expect(request.request.params.get('q')).toBe('react');
    expect(request.request.params.has('domain')).toBe(false);
    request.flush([]);
  });

  it('sends domain=public for scoped public searches', () => {
    service
      .getSearchResults('u1', 'in:pinned', 10, 2, 'all', 'public')
      .subscribe();

    const request = http.expectOne((r) => r.url === url);
    expect(request.request.params.get('domain')).toBe('public');
    expect(request.request.params.get('page')).toBe('2');
    request.flush([]);
  });
});
