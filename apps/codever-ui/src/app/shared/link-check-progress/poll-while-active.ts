import { EMPTY, Observable, exhaustMap, timer } from 'rxjs';

export const LINK_CHECK_POLL_MS = 5000;

/**
 * Loads the state of a check every 5 seconds while it is active and the
 * browser tab is visible.
 */
export function pollWhileActive<T>(
  isActive: () => boolean,
  load: () => Observable<T>
): Observable<T> {
  return timer(LINK_CHECK_POLL_MS, LINK_CHECK_POLL_MS).pipe(
    exhaustMap(() =>
      isActive() && document.visibilityState === 'visible' ? load() : EMPTY
    )
  );
}
