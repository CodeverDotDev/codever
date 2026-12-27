import { beforeAll, describe, expect, it } from 'vitest';
import { prepareEncryption } from './encryption';
import type { VaultHeader } from './keys';
import {
  createUuid,
  createVaultHeader,
  createVaultKey,
  KDF_BOUNDS,
  KDF_DEFAULT,
  openWithPassphrase,
  openWithRecoveryKey,
  parseVaultHeader,
  setPassphrase,
  setRecoveryKey,
} from './keys';
import { createRecoveryKey, parseRecoveryKey } from './recovery-key';
import { isUuid } from './json';

// The cheapest setting the app accepts, to keep the tests fast.
const FAST = {
  passes: KDF_BOUNDS.passes.min,
  memoryMiB: KDF_BOUNDS.memoryMiB.min,
};
const PASSPHRASE = 'correct horse battery';

let vaultKey: Uint8Array;
let recoveryKey: string;
let header: VaultHeader;

beforeAll(async () => {
  await prepareEncryption();
  vaultKey = createVaultKey();
  recoveryKey = createRecoveryKey();
  header = setRecoveryKey(
    setPassphrase(createVaultHeader(), vaultKey, PASSPHRASE, FAST),
    vaultKey,
    recoveryKey
  );
});

describe('passphrase', () => {
  it('opens the vault', () => {
    expect(openWithPassphrase(header, PASSPHRASE)).toEqual(vaultKey);
  });

  it('is refused if it is wrong or not set up', () => {
    expect(() => openWithPassphrase(header, `${PASSPHRASE} `)).toThrow(
      'wrong-passphrase'
    );
    expect(() => openWithPassphrase(createVaultHeader(), PASSPHRASE)).toThrow(
      'wrong-passphrase'
    );
  });

  it('is the same however the system stores accents', () => {
    const changed = setPassphrase(
      header,
      vaultKey,
      'caf\u00e9 cr\u00e8me 12',
      FAST
    );
    expect(openWithPassphrase(changed, 'cafe\u0301 cre\u0300me 12')).toEqual(
      vaultKey
    );
  });

  it('can be changed without affecting the recovery key', () => {
    const changed = setPassphrase(header, vaultKey, 'another passphrase', FAST);
    expect(() => openWithPassphrase(changed, PASSPHRASE)).toThrow(
      'wrong-passphrase'
    );
    expect(openWithPassphrase(changed, 'another passphrase')).toEqual(vaultKey);
    expect(openWithRecoveryKey(changed, recoveryKey)).toEqual(vaultKey);
  });

  it('uses the default cost and a new salt every time', () => {
    const [first, second] = [1, 2].map(
      () =>
        setPassphrase(header, vaultKey, PASSPHRASE).passphrase!.keyDerivation
    );
    expect(first).toMatchObject({ algorithm: 'argon2id', ...KDF_DEFAULT });
    expect(first.salt).not.toBe(second.salt);
  });

  it.each([
    { passes: KDF_BOUNDS.passes.min - 1 },
    { passes: KDF_BOUNDS.passes.max + 1 },
    { memoryMiB: KDF_BOUNDS.memoryMiB.min - 1 },
    { memoryMiB: KDF_BOUNDS.memoryMiB.max + 1 },
    { algorithm: 'argon2i' as 'argon2id' },
  ])('is not tried with %o', (change) => {
    const { keyDerivation, vaultKey: wrapped } = header.passphrase!;
    const altered = {
      ...header,
      passphrase: {
        keyDerivation: { ...keyDerivation, ...change },
        vaultKey: wrapped,
      },
    };
    expect(() => openWithPassphrase(altered, PASSPHRASE)).toThrow(
      'unsupported-key-derivation'
    );
    // Reading the file still works, so the Keychain can open the vault.
    expect(parseVaultHeader(JSON.stringify(altered))).toEqual(altered);
  });
});

describe('recovery key', () => {
  it('has 14 groups and opens the vault', () => {
    expect(recoveryKey).toMatch(
      /^([0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}$/
    );
    expect(openWithRecoveryKey(header, recoveryKey)).toEqual(vaultKey);
  });

  it('keeps all bits', () => {
    const keys = Array.from({ length: 200 }, createRecoveryKey);
    expect(new Set(keys).size).toBe(200);
    for (const key of keys) {
      expect(parseRecoveryKey(key)).toHaveLength(32);
    }
  });

  it('may be typed in lowercase, without dashes and with similar letters', () => {
    const typed = recoveryKey
      .replaceAll('-', ' ')
      .replaceAll('0', 'o')
      .replaceAll('1', 'l')
      .toLowerCase();
    expect(openWithRecoveryKey(header, ` ${typed}\n`)).toEqual(vaultKey);
  });

  it('detects every single wrong character', () => {
    for (let index = 0; index < recoveryKey.length; index++) {
      if (recoveryKey[index] !== '-') {
        const wrong = recoveryKey[index] === '7' ? '8' : '7';
        const typed =
          recoveryKey.slice(0, index) + wrong + recoveryKey.slice(index + 1);
        expect(() => parseRecoveryKey(typed)).toThrow('invalid-recovery-key');
      }
    }
  });

  it.each(['', 'U', 'not a key!'])('refuses %j', (typed) => {
    expect(() => parseRecoveryKey(typed)).toThrow('invalid-recovery-key');
  });

  it('refuses missing and additional characters', () => {
    expect(() => parseRecoveryKey(recoveryKey.slice(0, -1))).toThrow(
      'invalid-recovery-key'
    );
    expect(() => parseRecoveryKey(`${recoveryKey}0`)).toThrow(
      'invalid-recovery-key'
    );
  });

  it('of another vault is refused with another error', () => {
    expect(() => openWithRecoveryKey(header, createRecoveryKey())).toThrow(
      'wrong-recovery-key'
    );
    expect(() => openWithRecoveryKey(createVaultHeader(), recoveryKey)).toThrow(
      'wrong-recovery-key'
    );
  });

  it('stops working when it is replaced', () => {
    const next = createRecoveryKey();
    const changed = setRecoveryKey(header, vaultKey, next);
    expect(() => openWithRecoveryKey(changed, recoveryKey)).toThrow(
      'wrong-recovery-key'
    );
    expect(openWithRecoveryKey(changed, next)).toEqual(vaultKey);
    expect(openWithPassphrase(changed, PASSPHRASE)).toEqual(vaultKey);
  });
});

describe('vault header', () => {
  it('survives saving and reading, with and without credentials', () => {
    const empty = createVaultHeader();
    expect(parseVaultHeader(JSON.stringify(empty))).toEqual(empty);
    expect(parseVaultHeader(JSON.stringify(header))).toEqual(header);
  });

  it('belongs to one vault', () => {
    const other = { ...header, vaultId: createUuid() };
    expect(() => openWithPassphrase(other, PASSPHRASE)).toThrow(
      'wrong-passphrase'
    );
    expect(() => openWithRecoveryKey(other, recoveryKey)).toThrow(
      'wrong-recovery-key'
    );
  });

  it('refuses a newer format before looking at anything else', () => {
    expect(() => parseVaultHeader('{"formatVersion":2}')).toThrow(
      'newer-format'
    );
  });

  it.each([
    '',
    'null',
    '[]',
    '{}',
    '{"formatVersion":"1"}',
    '{"formatVersion":1}',
    '{"formatVersion":1,"vaultId":"../x"}',
    `{"formatVersion":1,"vaultId":"0b9c7a52-3d1e-4f60-8a7b-1c2d3e4f5a6b","passphrase":{}}`,
    `{"formatVersion":1,"vaultId":"0b9c7a52-3d1e-4f60-8a7b-1c2d3e4f5a6b","recoveryKey":null}`,
  ])('reports %j as damaged', (text) => {
    expect(() => parseVaultHeader(text)).toThrow('damaged');
  });
});

it('creates valid, different IDs', () => {
  const ids = Array.from({ length: 100 }, createUuid);
  expect(ids.every(isUuid)).toBe(true);
  expect(ids.every((id) => /^.{14}4.{4}[89ab]/.test(id))).toBe(true);
  expect(new Set(ids).size).toBe(100);
});
