import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { TermsAcceptanceService } from './terms-acceptance.service';

export const TERMS_NOT_ACCEPTED = 'TERMS_NOT_ACCEPTED';

/**
 * Opens the Terms of Service acceptance dialog when the API refuses a
 * request because the current version is not accepted (for example after
 * the version changed during the session), then rethrows the error so the
 * failing action still reports it.
 */
export const termsNotAcceptedInterceptor: HttpInterceptorFn = (req, next) => {
  // resolved lazily: the service itself uses HttpClient
  const injector = inject(Injector);
  return next(req).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 403 &&
        error.error?.code === TERMS_NOT_ACCEPTED
      ) {
        injector
          .get(TermsAcceptanceService)
          .prompt()
          .catch(() => undefined);
      }
      return throwError(() => error);
    })
  );
};
