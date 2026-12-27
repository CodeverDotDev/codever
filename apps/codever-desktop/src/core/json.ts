import { VaultError } from './errors';

/** The format this version of the app reads and writes. */
export const FORMAT_VERSION = 1;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Only lowercase, because macOS treats "A.json" and "a.json" as one file. */
export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID.test(value);

/**
 * Reads the JSON of a vault file. The version is checked before anything
 * else, since a newer format may look completely different.
 */
export function parseVersioned(text: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new VaultError('damaged');
  }
  if (!isObject(value) || !isPositiveInteger(value.formatVersion)) {
    throw new VaultError('damaged');
  }
  if (value.formatVersion > FORMAT_VERSION) {
    throw new VaultError('newer-format');
  }
  return value;
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isPositiveInteger = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) > 0;
