import { beforeAll, describe, expect, it } from 'vitest';
import { prepareEncryption } from './encryption';
import { createUuid, createVaultKey } from './keys';
import type { NoteBody, NoteMeta } from './note';
import type { SavedNoteRecord } from './note-record';
import {
  createDeletedRecord,
  decryptBody,
  decryptMeta,
  encryptNote,
  parseNoteRecord,
} from './note-record';

const meta: NoteMeta = {
  title: 'Router of the office',
  tags: ['network'],
  createdAt: '2026-12-27T10:00:00.000Z',
  updatedAt: '2026-12-27T11:00:00.000Z',
};
const body: NoteBody = {
  content: 'The password is on the back. 🔑',
  contentType: 'markdown',
  copyableFields: [{ label: 'PIN', value: '4711' }],
  reference: 'https://example.com',
};

let vaultId: string;
let vaultKey: Uint8Array;
let record: SavedNoteRecord;

const open = (changed: SavedNoteRecord, key = vaultKey, vault = vaultId) => [
  () => decryptMeta(key, vault, changed),
  () => decryptBody(key, vault, changed),
];

function expectBothToFail(attempts: (() => unknown)[]): void {
  for (const attempt of attempts) {
    expect(attempt).toThrow('damaged');
  }
}

beforeAll(async () => {
  await prepareEncryption();
  vaultId = createUuid();
  vaultKey = createVaultKey();
  record = encryptNote(
    vaultKey,
    vaultId,
    { id: createUuid(), revision: 3 },
    { meta, body }
  );
});

it('refuses content that this app would not write', () => {
  const info = { id: createUuid(), revision: 1 };
  // What someone could put into a backup, with a vault key of their own.
  const metas: object[] = [
    { ...meta, title: 1 },
    { ...meta, tags: null },
    { ...meta, tags: [{}] },
    { ...meta, updatedAt: undefined },
    { ...meta, createdAt: 'yesterday' },
  ];
  const bodies: object[] = [
    { ...body, content: undefined },
    { ...body, copyableFields: [{ label: 'PIN' }] },
    { ...body, reference: {} },
    { ...body, contentType: 'evil' },
  ];
  for (const wrong of metas) {
    const changed = encryptNote(vaultKey, vaultId, info, {
      meta: wrong as NoteMeta,
      body,
    });
    expect(() => decryptMeta(vaultKey, vaultId, changed)).toThrow('damaged');
  }
  for (const wrong of bodies) {
    const changed = encryptNote(vaultKey, vaultId, info, {
      meta,
      body: wrong as NoteBody,
    });
    expect(() => decryptBody(vaultKey, vaultId, changed)).toThrow('damaged');
  }
});

it('gives back the same note after saving and reading', () => {
  const read = parseNoteRecord(JSON.stringify(record), record.id);
  expect(read).toEqual(record);
  expect(decryptMeta(vaultKey, vaultId, record)).toEqual(meta);
  expect(decryptBody(vaultKey, vaultId, record)).toEqual(body);
});

it('shows only ID, version, revision and deleted flag', () => {
  expect(Object.keys(record).sort()).toEqual(
    ['body', 'deleted', 'formatVersion', 'id', 'meta', 'revision'].sort()
  );
  const text = JSON.stringify(record);
  for (const secret of ['Router', 'network', '4711', 'password', 'example']) {
    expect(text).not.toContain(secret);
    expect(atob(record.meta) + atob(record.body)).not.toContain(secret);
  }
});

it('encrypts the same note differently every time', () => {
  const again = encryptNote(vaultKey, vaultId, record, { meta, body });
  expect(again.meta).not.toBe(record.meta);
  expect(again.body).not.toBe(record.body);
});

describe('fails to decrypt', () => {
  it('with another key or in another vault', () => {
    expectBothToFail(open(record, createVaultKey()));
    expectBothToFail(open(record, vaultKey, createUuid()));
  });

  it('with a changed ID, revision or format version', () => {
    expectBothToFail(open({ ...record, id: createUuid() }));
    expectBothToFail(open({ ...record, revision: 4 }));
    expectBothToFail(open({ ...record, formatVersion: 2 }));
  });

  it('with swapped parts', () => {
    expectBothToFail(open({ ...record, meta: record.body, body: record.meta }));
  });

  it('with parts of another note or an older revision', () => {
    for (const info of [
      { id: createUuid(), revision: 3 },
      { id: record.id, revision: 2 },
    ]) {
      const other = encryptNote(vaultKey, vaultId, info, { meta, body });
      expectBothToFail(open({ ...record, meta: other.meta, body: other.body }));
    }
  });

  it('with any changed byte', () => {
    const bytes = Uint8Array.from(atob(record.meta), (c) => c.charCodeAt(0));
    for (let index = 0; index < bytes.length; index++) {
      const changed = bytes.slice();
      changed[index] ^= 1;
      const text = btoa(String.fromCharCode(...changed));
      expect(() =>
        decryptMeta(vaultKey, vaultId, { ...record, meta: text })
      ).toThrow('damaged');
    }
  });

  it('with empty, shortened or invalid data', () => {
    for (const text of ['', 'AAAA', record.meta.slice(0, -8), '%%%']) {
      expectBothToFail(open({ ...record, meta: text, body: text }));
    }
  });
});

describe('note file', () => {
  it('can be the marker of a deleted note', () => {
    const deleted = createDeletedRecord(record.id, 4);
    expect(parseNoteRecord(JSON.stringify(deleted), record.id)).toEqual(
      deleted
    );
    expect(Object.keys(deleted)).not.toContain('meta');
  });

  it('must have the ID of its name', () => {
    expect(() => parseNoteRecord(JSON.stringify(record), createUuid())).toThrow(
      'damaged'
    );
  });

  it('is refused if its format is newer', () => {
    const newer = JSON.stringify({ ...record, formatVersion: 2 });
    expect(() => parseNoteRecord(newer, record.id)).toThrow('newer-format');
  });

  it.each([
    { revision: 0 },
    { revision: 1.5 },
    { deleted: undefined },
    { deleted: true },
    { body: undefined },
    { meta: 7 },
  ])('is damaged with %o', (change) => {
    const text = JSON.stringify({ ...record, ...change });
    expect(() => parseNoteRecord(text, record.id)).toThrow('damaged');
  });
});
