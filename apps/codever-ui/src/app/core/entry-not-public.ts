import { HttpErrorResponse } from '@angular/common/http';
import iziToast from 'izitoast';

/**
 * Asks the API to save only while the entry is still public. Needed when the
 * page shows a public entry and saves it as public: a moderator, or the owner
 * in another tab, could have made it private since it was loaded. Publishing
 * an entry the page shows as private is the owner's choice and needs no check.
 */
export function ifPublicParams(
  entry: { public?: boolean },
  wasPublic: boolean
): Record<string, string> {
  return entry.public && wasPublic ? { ifPublic: 'true' } : {};
}

/** The API refused such a save. Nothing was changed. */
export function isEntryNotPublic(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 409 &&
    error.error?.type === 'EntryNotPublicError'
  );
}

/** For editors, which keep the text and now treat the entry as private. */
export function showNotSavedNowPrivate(): void {
  iziToast.warning({
    title: 'Not saved yet: this entry is now private',
    message:
      'It was made private after you opened it. Your changes are still here. ' +
      'Save again to keep it private, or select Make Public to publish it.',
    timeout: false,
  });
}
