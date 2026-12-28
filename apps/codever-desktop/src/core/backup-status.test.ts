import { expect, it } from 'vitest';
import {
  dismissReminder,
  isBackupDue,
  parseBackupStatus,
  statusAfterBackup,
} from './backup-status';

const now = new Date('2026-12-28T10:00:00.000Z');
const daysAgo = (days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
const inDays = (days: number) => new Date(daysAgo(-days));

it('is due if there are notes and no backup', () => {
  expect(isBackupDue(undefined, [], now)).toBe(false);
  expect(isBackupDue(undefined, [daysAgo(0)], now)).toBe(true);
});

it('is due after 30 days, but only if notes changed', () => {
  const due = (backup: number, ...changes: number[]) =>
    isBackupDue(statusAfterBackup(daysAgo(backup)), changes.map(daysAgo), now);
  expect(due(29, 1)).toBe(false);
  expect(due(30, 1)).toBe(false);
  expect(due(31, 1)).toBe(true);
  expect(due(31, 40, 1)).toBe(true);
  expect(due(31, 40)).toBe(false);
  expect(due(31)).toBe(false);
});

it('can be dismissed for 7 days, and a backup ends that', () => {
  const dismissed = dismissReminder(undefined, now);
  const changes = [daysAgo(1)];
  expect(isBackupDue(dismissed, changes, inDays(6.9))).toBe(false);
  expect(isBackupDue(dismissed, changes, inDays(7.1))).toBe(true);

  const old = statusAfterBackup(daysAgo(40));
  expect(dismissReminder(old, now).lastBackupAt).toBe(old.lastBackupAt);
  expect(statusAfterBackup(daysAgo(0)).remindAfter).toBeUndefined();
});

it('is read from its file, unless that is damaged', () => {
  const status = dismissReminder(statusAfterBackup(daysAgo(3)), now);
  expect(parseBackupStatus(JSON.stringify(status))).toEqual(status);
  for (const changes of [{ lastBackupAt: 'soon' }, { remindAfter: 5 }]) {
    expect(() =>
      parseBackupStatus(JSON.stringify({ ...status, ...changes }))
    ).toThrow('damaged');
  }
});
