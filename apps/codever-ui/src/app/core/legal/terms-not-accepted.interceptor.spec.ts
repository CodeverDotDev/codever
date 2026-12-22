import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { termsNotAcceptedInterceptor } from './terms-not-accepted.interceptor';
import { TermsAcceptanceService } from './terms-acceptance.service';

describe('termsNotAcceptedInterceptor', () => {
  let http: HttpClient;
  let controller: HttpTestingController;
  let prompt: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    prompt = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([termsNotAcceptedInterceptor])),
        provideHttpClientTesting(),
        { provide: TermsAcceptanceService, useValue: { prompt } },
      ],
    });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });

  afterEach(() => controller.verify());

  const postAndFail = (body: unknown) => {
    const error = vi.fn();
    http.post('/api/personal/users/owner/bookmarks', {}).subscribe({ error });
    controller
      .expectOne('/api/personal/users/owner/bookmarks')
      .flush(body, { status: 403, statusText: 'Forbidden' });
    return error;
  };

  it('opens the dialog on 403 TERMS_NOT_ACCEPTED and rethrows', () => {
    const error = postAndFail({
      httpStatus: 403,
      code: 'TERMS_NOT_ACCEPTED',
      currentVersion: '2.1',
    });

    expect(prompt).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0].status).toBe(403);
  });

  it('ignores other 403 responses', () => {
    const error = postAndFail({ message: 'The AI refine feature is not enabled' });

    expect(prompt).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
  });
});
