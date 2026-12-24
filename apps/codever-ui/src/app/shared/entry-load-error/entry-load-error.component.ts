import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

export type EntryLoadError = 'not-found' | 'failed';

export function toEntryLoadError(error: unknown): EntryLoadError {
  return error instanceof HttpErrorResponse && error.status === 404
    ? 'not-found'
    : 'failed';
}

/**
 * Tells why a page has no bookmark or note to show. The content is the
 * explanation for an entry that doesn't exist.
 */
@Component({
  selector: 'app-entry-load-error',
  template: `
    @if (error() === 'not-found') {
      <div class="alert alert-warning" role="alert">
        <h1 class="h5">{{ type() === 'note' ? 'Note' : 'Bookmark' }} not found</h1>
        <ng-content />
      </div>
    } @else {
      <div class="alert alert-danger" role="alert">
        <p>The {{ type() }} could not be loaded.</p>
        <button
          type="button"
          class="btn btn-outline-danger btn-sm"
          (click)="retry.emit()"
        >
          Retry
        </button>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EntryLoadErrorComponent {
  readonly type = input.required<'bookmark' | 'note'>();
  readonly error = input.required<EntryLoadError>();
  readonly retry = output<void>();
}
