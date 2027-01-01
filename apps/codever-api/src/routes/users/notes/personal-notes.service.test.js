jest.mock('../../../common/moderation/lifecycle.service', () => ({
  visibilityChanged: jest.fn(), removed: jest.fn(),
}));
jest.mock('../../../model/note', () => {
  const Note = jest.fn();
  Note.find = jest.fn();
  Note.findOne = jest.fn();
  Note.findOneAndDelete = jest.fn();
  Note.findOneAndUpdate = jest.fn();
  return Note;
});
jest.mock('../../../model/user', () => ({ updateMany: jest.fn() }));
jest.mock('../../../common/user-favorite-cleanup.service', () => ({
  removeNoteFavoriteReferences: jest.fn(),
}));
jest.mock('../share-link.service', () => ({
  revokeResourceLinks: jest.fn(),
}));

const Note = require('../../../model/note');
const ShareLinkService = require('../share-link.service');
const ValidationError = require('../../../error/validation.error');
const service = require('./personal-notes.service');

const USER_ID = 'owner';
const NOTE_ID = 'note-id';
const tags = (count) => Array.from({ length: count }, (_, i) => `tag-${i}`);
const save = jest.fn();
const validNote = (extra = {}) => ({
  userId: USER_ID,
  title: 'Note',
  content: '```js\nconst value = 1;\n```',
  ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
  Note.mockImplementation((data) => ({ save: () => save(data) }));
  save.mockImplementation(async (data) => ({ ...data, _id: NOTE_ID }));
  Note.findOneAndUpdate.mockImplementation(async (filter, data) => ({ ...data, _id: filter._id }));
});

describe.each(['create', 'update'])('personal note %s tag policy', (operation) => {
  const write = (data) => operation === 'create'
    ? service.createNote(USER_ID, data)
    : service.updateNote(USER_ID, NOTE_ID, data);

  test('persists thirteen normalized tags and preserves content', async () => {
    const data = validNote({ tags: [...tags(13), ' TAG-0 '] });
    const result = await write(data);
    expect(result.tags).toEqual(tags(13));
    expect(result.content).toBe(data.content);
    if (operation === 'create') {
      expect(save).toHaveBeenCalledWith(expect.objectContaining({ tags: tags(13) }));
    } else {
      expect(Note.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: NOTE_ID, userId: USER_ID },
        expect.objectContaining({ tags: tags(13) }),
        { returnDocument: 'after', runValidators: true }
      );
    }
  });

  test('accepts omitted tags', async () => {
    expect((await write(validNote())).tags).toEqual([]);
  });

  test.each([tags(14), [''], ['valid', null], 'tag'].map((input) => [input]))(
    'rejects invalid tags before persistence: %j', async (input) => {
      await expect(write(validNote({ tags: input }))).rejects.toBeInstanceOf(ValidationError);
      expect(Note).not.toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
      expect(Note.findOneAndUpdate).not.toHaveBeenCalled();
    }
  );

  test('preserves existing notebook fields', async () => {
    const result = await write(validNote({
      contentType: 'notebook', notebookContent: '{"cells":[]}', tags: [' Python '],
    }));
    expect(result).toMatchObject({ contentType: 'notebook', notebookContent: '{"cells":[]}', tags: ['python']     });
  });

  test.each(['shareableId', 'shareLinkId', 'shareToken', 'token'])(
    'rejects caller-supplied %s for note writes',
    async (field) => {
      const data = validNote({ [field]: 'caller-controlled' });

      await expect(write(data)).rejects.toBeInstanceOf(ValidationError);
      expect(Note).not.toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
      expect(Note.findOneAndUpdate).not.toHaveBeenCalled();
    }
  );
});

describe('note source file name', () => {
  test('create stores a source file name', async () => {
    await service.createNote(USER_ID, validNote({ sourceFileName: 'README.md' }));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ sourceFileName: 'README.md' }));
  });

  test.each([null, ''])('create does not store a cleared source file name (%p)', async (value) => {
    await service.createNote(USER_ID, validNote({ sourceFileName: value }));
    expect(save.mock.calls[0][0]).not.toHaveProperty('sourceFileName');
  });

  test('update sets a source file name', async () => {
    await service.updateNote(USER_ID, NOTE_ID, validNote({ sourceFileName: 'README.md' }));
    const update = Note.findOneAndUpdate.mock.calls[0][1];
    expect(update.sourceFileName).toBe('README.md');
    expect(update).not.toHaveProperty('$unset');
  });

  test.each([null, ''])('update unsets a cleared source file name (%p)', async (value) => {
    await service.updateNote(USER_ID, NOTE_ID, validNote({ sourceFileName: value }));
    const update = Note.findOneAndUpdate.mock.calls[0][1];
    expect(update).not.toHaveProperty('sourceFileName');
    expect(update.$unset).toEqual({ sourceFileName: 1 });
    expect(update.content).toBe(validNote().content);
  });

  test('update without the field leaves the stored source file name alone', async () => {
    await service.updateNote(USER_ID, NOTE_ID, validNote());
    const update = Note.findOneAndUpdate.mock.calls[0][1];
    expect(update).not.toHaveProperty('sourceFileName');
    expect(update).not.toHaveProperty('$unset');
  });

  test('rejects a too long source file name before writing', async () => {
    await expect(
      service.updateNote(USER_ID, NOTE_ID, validNote({ sourceFileName: 'x'.repeat(256) }))
    ).rejects.toBeInstanceOf(ValidationError);
    expect(Note.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

test('reading an existing over-limit note neither normalizes nor rewrites it', async () => {
  const existing = validNote({ _id: NOTE_ID, tags: [...tags(14), ' UPPER '] });
  Note.findOne.mockResolvedValue(existing);
  expect(await service.getNoteById(USER_ID, NOTE_ID)).toBe(existing);
  expect(existing.tags).toEqual([...tags(14), ' UPPER ']);
  expect(Note.findOneAndUpdate).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

describe('partial note updates', () => {
  test('applies only supplied fields and normalizes a complete replacement tag list', async () => {
    const result = await service.updateNotePartially(USER_ID, NOTE_ID, {
      title: 'Updated', tags: [' One ', 'two', 'ONE'],
    });

    expect(Note.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: NOTE_ID, userId: USER_ID },
      { title: 'Updated', tags: ['one', 'two'] },
      { returnDocument: 'after' }
    );
    expect(result).toMatchObject({ title: 'Updated', tags: ['one', 'two'] });
  });

  test.each([undefined, null])('returns not-found for %s without writing', async (found) => {
    Note.findOneAndUpdate.mockResolvedValue(found);
    await expect(service.updateNotePartially(USER_ID, NOTE_ID, { title: 'Updated' }))
      .rejects.toBeInstanceOf(require('../../../error/not-found.error'));
    expect(Note.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: NOTE_ID, userId: USER_ID }, { title: 'Updated' }, { returnDocument: 'after' }
    );
  });

  test('normalizes tags before attempting the write and rejects fourteen tags', async () => {
    await expect(service.updateNotePartially(USER_ID, NOTE_ID, { tags: tags(14) }))
      .rejects.toBeInstanceOf(ValidationError);
    expect(Note.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('replaces the complete copyable-field list with normalized fields', async () => {
    await service.updateNotePartially(USER_ID, NOTE_ID, {
      copyableFields: [{ label: ' Host ', value: 'db-1' }, { label: 'Host', value: ' db-2 ' }],
    });

    expect(Note.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: NOTE_ID, userId: USER_ID },
      { copyableFields: [{ label: 'Host', value: 'db-1' }, { label: 'Host', value: 'db-2' }] },
      { returnDocument: 'after' }
    );
  });

  test('an empty copyable-field list clears all fields', async () => {
    await service.updateNotePartially(USER_ID, NOTE_ID, { copyableFields: [] });

    expect(Note.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: NOTE_ID, userId: USER_ID }, { copyableFields: [] }, { returnDocument: 'after' }
    );
  });

  test('omitting copyable fields leaves the stored fields untouched', async () => {
    await service.updateNotePartially(USER_ID, NOTE_ID, { title: 'Updated' });

    const update = Note.findOneAndUpdate.mock.calls[0][1];
    expect(update).not.toHaveProperty('copyableFields');
  });

  test.each([
    ['a multi-line value', [{ label: 'Host', value: 'a\nb' }]],
    ['eleven fields', Array.from({ length: 11 }, (_, i) => ({ label: `L${i}`, value: 'v' }))],
  ])('rejects %s before attempting the write', async (_, copyableFields) => {
    await expect(service.updateNotePartially(USER_ID, NOTE_ID, { copyableFields }))
      .rejects.toBeInstanceOf(ValidationError);
    expect(Note.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test.each(['shareableId', 'shareLinkId', 'shareToken', 'token'])(
    'rejects caller-supplied %s',
    async (field) => {
      await expect(
        service.updateNotePartially(USER_ID, NOTE_ID, {
          title: 'Updated',
          [field]: 'caller-controlled',
        })
      ).rejects.toBeInstanceOf(ValidationError);
      expect(Note.findOneAndUpdate).not.toHaveBeenCalled();
    }
  );
});

test('revokes the link when deleting a note', async () => {
  Note.findOneAndDelete.mockResolvedValue({ _id: NOTE_ID });

  await service.deleteNoteById(USER_ID, NOTE_ID);

  expect(ShareLinkService.revokeResourceLinks).toHaveBeenCalledWith(
    USER_ID,
    'note',
    [NOTE_ID]
  );
});

describe('personal notes export', () => {
  const notebookNote = () => ({
    _id: 'notebook-note',
    userId: USER_ID,
    title: 'Analysis',
    content: 'text extracted from cells',
    contentType: 'notebook',
    notebookContent: '{"cells":[]}',
  });
  const markdownNote = () => ({
    _id: 'markdown-note',
    userId: USER_ID,
    title: 'Plain note',
    content: 'markdown body',
    contentType: 'markdown',
    tags: ['one'],
  });

  /** Emulates a MongoDB exclusion projection over the fixture notes. */
  const omitFields = (notes, projection = {}) => {
    const excluded = Object.entries(projection)
      .filter(([, include]) => include === 0)
      .map(([field]) => field);
    return notes.map((note) =>
      Object.fromEntries(
        Object.entries(note).filter(([field]) => !excluded.includes(field))
      )
    );
  };

  const mockExport = (notes) => {
    const sort = jest.fn();
    Note.find.mockImplementation((filter, projection) => ({
      sort: (spec) => {
        sort(spec);
        return Promise.resolve(omitFields(notes, projection));
      },
    }));
    return sort;
  };

  test('exports every note without the raw notebook JSON', async () => {
    const sort = mockExport([notebookNote(), markdownNote()]);

    const result = await service.getAllMyNotes(USER_ID);

    expect(Note.find).toHaveBeenCalledWith(
      { userId: USER_ID },
      { notebookContent: 0 }
    );
    expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
    expect(result).toHaveLength(2);
    expect(result[0]).not.toHaveProperty('notebookContent');
    expect(result[0]).toMatchObject({
      contentType: 'notebook',
      content: 'text extracted from cells',
      title: 'Analysis',
    });
  });

  test('leaves markdown notes untouched', async () => {
    mockExport([markdownNote()]);

    const [note] = await service.getAllMyNotes(USER_ID);

    expect(note).toEqual(markdownNote());
  });
});
