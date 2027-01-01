import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LocalStorageService } from '../cache/local-storage.service';
import { localStorageKeys } from '../model/localstorage.cache-keys';
import { DismissedNotificationsService } from './dismissed-notifications.service';

const KEY = localStorageKeys.dismissedNotifications;

describe('DismissedNotificationsService', () => {
  const service = new DismissedNotificationsService();
  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem(KEY);
  });

  it('remembers IDs once and forgets those no longer published', () => {
    service.add('n1');
    service.add('n2');
    service.add('n2');
    expect(JSON.parse(localStorage.getItem(KEY))).toEqual(['n1', 'n2']);

    expect(service.keepOnly(['n2', 'n3'])).toEqual(['n2']);
    expect(JSON.parse(localStorage.getItem(KEY))).toEqual(['n2']);
    expect(service.keepOnly([])).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('keeps the IDs when the cached data is cleared', () => {
    service.add('n1');
    new LocalStorageService().cleanLocalStorage();
    expect(service.keepOnly(['n1'])).toEqual(['n1']);
  });

  it.each(['no json', '{}', 'null'])('ignores the unusable content %s', (content) => {
    localStorage.setItem(KEY, content);
    expect(service.keepOnly(['n1'])).toEqual([]);
  });

  it('causes no error when storage is blocked', () => {
    const blocked = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(() => service.add('n1')).not.toThrow();
    expect(service.keepOnly(['n1'])).toEqual([]);
  });
});
