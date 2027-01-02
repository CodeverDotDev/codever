import { Injectable } from '@angular/core';

import { localStorageKeys } from '../model/localstorage.cache-keys';

const KEY = localStorageKeys.dismissedNotifications;

/**
 * The IDs of the notifications a visitor dismissed, kept only in this browser.
 * If storage is blocked, a notification comes back with the next page load.
 */
@Injectable({ providedIn: 'root' })
export class DismissedNotificationsService {
  /** The dismissed IDs among the published ones. Forgets all others. */
  keepOnly(published: string[]): string[] {
    const stored = this.read();
    const kept = stored.filter((id) => published.includes(id));
    if (kept.length < stored.length) {
      this.write(kept);
    }
    return kept;
  }

  add(id: string): void {
    this.write([...new Set([...this.read(), id])]);
  }

  private read(): string[] {
    try {
      const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      return Array.isArray(ids) ? ids : [];
    } catch {
      return [];
    }
  }

  private write(ids: string[]): void {
    try {
      if (ids.length) {
        localStorage.setItem(KEY, JSON.stringify(ids));
      } else {
        localStorage.removeItem(KEY);
      }
    } catch {
      // Blocked or full: nothing else to do.
    }
  }
}
