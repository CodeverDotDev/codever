import { Injectable, signal } from '@angular/core';

/**
 * App-wide layout state for reading a note. While `wide` is on, the app
 * shell hides the left sidebar and widens the main container.
 */
@Injectable({ providedIn: 'root' })
export class ReadingLayoutService {
  private readonly wideState = signal(false);
  readonly wide = this.wideState.asReadonly();

  setWide(wide: boolean): void {
    this.wideState.set(wide);
  }
}
