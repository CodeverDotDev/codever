const {
  createNoteSchema, updateNoteSchema, creationErrorMessage, updateErrorMessage,
} = require('./mcp-note-creation');
const { normalizeCopyableFields } = require('../common/validation/copyable-fields');
const { NoteValidationRules } = require('../routes/users/notes/note-input.validator');

const MAX_CONTENT = NoteValidationRules.MAX_NUMBER_OF_CHARS_FOR_CONTENT;

describe('updateNoteSchema', () => {
  test.each([
    {},
    { id: 'n1' },
    { id: 'n1', unknown: true },
    { id: 'n1', title: '' },
    { id: 'n1', title: ' ' },
    { id: 'n1', content: '' },
    { id: 'n1', content: ' ' },
    { id: 'n1', content: 'x'.repeat(MAX_CONTENT + 1) },
    { id: 'n1', tags: 'tag' },
    { id: 'n1', tags: ['tag', 1] },
    { id: 'n1', copyableFields: 'Host: db-1' },
    { id: 'n1', copyableFields: [{ label: 'Host' }] },
    { id: 'n1', copyableFields: [{ label: 'Host', value: 'db-1', extra: true }] },
    { id: 'n1', copyableFields: [{ label: 'Host', value: 1 }] },
  ])('rejects invalid patch %#', (input) => {
    expect(() => updateNoteSchema.parse(input)).toThrow();
  });

  test('accepts a strict patch with any editable field', () => {
    expect(updateNoteSchema.parse({ id: ' n1 ', title: 'Updated', public: false })).toEqual({
      id: ' n1 ', title: 'Updated', public: false,
    });
  });

  test('accepts the maximum content length', () => {
    expect(MAX_CONTENT).toBe(100000);
    expect(updateNoteSchema.parse({ id: 'n1', content: 'x'.repeat(MAX_CONTENT) }).content).toHaveLength(MAX_CONTENT);
  });
});

describe('copyableFields in the MCP note schemas', () => {
  const fields = [{ label: 'Related note', value: 'https://example.test/n/1' }, { label: 'Host', value: 'db-1' }];

  test('create accepts a list of label/value pairs in order', () => {
    expect(createNoteSchema.parse({ title: 'T', content: 'C', copyableFields: fields }).copyableFields)
      .toEqual(fields);
  });

  test.each([
    'Host: db-1',
    [{ label: 'Host' }],
    [{ label: 'Host', value: 'db-1', extra: true }],
  ])('create rejects malformed copyableFields %#', (copyableFields) => {
    expect(() => createNoteSchema.parse({ title: 'T', content: 'C', copyableFields })).toThrow();
  });

  test('update accepts copyableFields as the only editable field, including an empty list', () => {
    expect(updateNoteSchema.parse({ id: 'n1', copyableFields: [] })).toEqual({ id: 'n1', copyableFields: [] });
    expect(updateNoteSchema.parse({ id: 'n1', copyableFields: fields }).copyableFields).toEqual(fields);
  });
});

describe('copyable-field error messages', () => {
  const validationErrorFor = (fields) => {
    try {
      normalizeCopyableFields(fields);
    } catch (error) {
      return error;
    }
    throw new Error('expected a validation error');
  };

  test.each([
    ['create', creationErrorMessage, 'The note is not valid.'],
    ['update', updateErrorMessage, 'The note update is not valid.'],
  ])('%s passes through the positional rule without the submitted value', (_, toMessage, prefix) => {
    const message = toMessage(validationErrorFor([{ label: 'Host', value: 'top\nsecret' }]));
    expect(message).toContain(prefix);
    expect(message).toContain('Copyable field 1: value must be nonempty single-line text');
    expect(message).not.toContain('secret');
  });

  test('reports the ten-field ceiling', () => {
    const eleven = Array.from({ length: 11 }, (_, i) => ({ label: `L${i}`, value: 'v' }));
    expect(creationErrorMessage(validationErrorFor(eleven))).toContain('at most 10 fields');
  });

  test.each([
    ['create', () => createNoteSchema.parse({ title: 'T', content: 'C', copyableFields: 'x' }), creationErrorMessage],
    ['update', () => updateNoteSchema.parse({ id: 'n1', copyableFields: 'x' }), updateErrorMessage],
  ])('%s schema errors mention copyableFields', (_, parse, toMessage) => {
    let error;
    try { parse(); } catch (e) { error = e; }
    expect(toMessage(error)).toContain('copyableFields');
  });
});

describe('collection ids in the MCP note schemas', () => {
  const eleven = Array.from({ length: 11 }, (_, i) => `c${i}`);
  const ten = eleven.slice(0, 10);

  test('create accepts up to ten collection ids, including an empty list', () => {
    expect(createNoteSchema.parse({ title: 'T', content: 'C', collectionIds: ten }).collectionIds).toEqual(ten);
    expect(createNoteSchema.parse({ title: 'T', content: 'C', collectionIds: [] }).collectionIds).toEqual([]);
  });

  test.each(['c1', [1], [''], [' '], null, eleven])('create rejects malformed collectionIds %#', (collectionIds) => {
    expect(() => createNoteSchema.parse({ title: 'T', content: 'C', collectionIds })).toThrow();
  });

  test('update accepts a nonempty addToCollectionIds as the only editable field', () => {
    expect(updateNoteSchema.parse({ id: 'n1', addToCollectionIds: ['c1'] })).toEqual({ id: 'n1', addToCollectionIds: ['c1'] });
  });

  test('update accepts an empty addToCollectionIds alongside another editable field', () => {
    expect(updateNoteSchema.parse({ id: 'n1', title: 'T', addToCollectionIds: [] }).title).toBe('T');
  });

  test.each([[], eleven, 'c1', [''], [2]])('update rejects addToCollectionIds %# without a valid edit', (addToCollectionIds) => {
    expect(() => updateNoteSchema.parse({ id: 'n1', addToCollectionIds })).toThrow();
  });

  test('update does not accept the create-only field name', () => {
    expect(() => updateNoteSchema.parse({ id: 'n1', collectionIds: ['c1'] })).toThrow();
  });

  test.each([
    ['create', () => createNoteSchema.parse({ title: 'T', content: 'C', collectionIds: 'x' }), creationErrorMessage, 'collectionIds'],
    ['update', () => updateNoteSchema.parse({ id: 'n1', addToCollectionIds: [] }), updateErrorMessage, 'addToCollectionIds'],
  ])('%s schema errors mention the collection field', (_, parse, toMessage, field) => {
    let error;
    try { parse(); } catch (e) { error = e; }
    expect(toMessage(error)).toContain(field);
  });
});
