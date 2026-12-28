/*
 * When the last backup was made and when to remind the user of the next one.
 * Saved as backup.json. It is about this computer, so no backup contains it,
 * and it is not secret: the backup file has a date anyway.
 */
import { VaultError } from './errors';
import { FORMAT_VERSION, parseVersioned } from './json';

const DAY_MS = 24 * 60 * 60 * 1000;
const REMIND_AFTER_DAYS = 30;
const DISMISS_FOR_DAYS = 7;

export interface BackupStatus {
  formatVersion: number;
  /** Dates as ISO 8601 text. Missing until the first backup. */
  lastBackupAt?: string;
  /** No reminder before this date, because the user dismissed it. */
  remindAfter?: string;
}

/** Without `remindAfter`, so a new backup also ends a dismissal. */
export const statusAfterBackup = (lastBackupAt: string): BackupStatus => ({
  formatVersion: FORMAT_VERSION,
  lastBackupAt,
});

export const dismissReminder = (
  status: BackupStatus | undefined,
  now: Date
): BackupStatus => ({
  formatVersion: FORMAT_VERSION,
  lastBackupAt: status?.lastBackupAt,
  remindAfter: new Date(
    now.getTime() + DISMISS_FOR_DAYS * DAY_MS
  ).toISOString(),
});

/**
 * Whether to show the reminder. `changes` has the date of the last change of
 * every note. Deleted notes are not in it: an old backup still has all others,
 * so nothing would be lost.
 */
export function isBackupDue(
  status: BackupStatus | undefined,
  changes: string[],
  now: Date
): boolean {
  if (
    changes.length === 0 ||
    (status?.remindAfter && Date.parse(status.remindAfter) > now.getTime())
  ) {
    return false;
  }
  if (!status?.lastBackupAt) {
    return true;
  }
  const last = Date.parse(status.lastBackupAt);
  return (
    now.getTime() - last > REMIND_AFTER_DAYS * DAY_MS &&
    changes.some((date) => Date.parse(date) > last)
  );
}

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));

export function parseBackupStatus(text: string): BackupStatus {
  const { formatVersion, lastBackupAt, remindAfter } = parseVersioned(text);
  if (
    (lastBackupAt !== undefined && !isDate(lastBackupAt)) ||
    (remindAfter !== undefined && !isDate(remindAfter))
  ) {
    throw new VaultError('damaged');
  }
  return { formatVersion: formatVersion as number, lastBackupAt, remindAfter };
}
