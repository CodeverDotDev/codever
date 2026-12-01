jest.mock('../../../model/note', () => ({
  find: jest.fn(),
}));
jest.mock('../../../common/searching/search-scope.helper', () => ({
  getScopedIds: jest.fn(),
}));

const Note = require('../../../model/note');
const SearchScopeHelper = require('../../../common/searching/search-scope.helper');
const NotesSearchService = require('./notes-search.service');

function mockNoteQuery() {
  const query = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([]),
  };
  Note.find.mockReturnValue(query);
  return query;
}

describe('personal notes search', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sorts tag-only searches by creation date without text-score metadata', async () => {
    const query = mockNoteQuery();

    await NotesSearchService.findPersonalNotes(
      'user-1',
      '[git]',
      1,
      10,
      'all'
    );

    expect(Note.find).toHaveBeenCalledWith(
      expect.objectContaining({ tags: { $all: ['git'] } }),
      {}
    );
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1 });
  });

  it('sorts text searches by MongoDB text score', async () => {
    const query = mockNoteQuery();

    await NotesSearchService.findPersonalNotes(
      'user-1',
      'git tutorial',
      1,
      10,
      'all'
    );

    expect(Note.find).toHaveBeenCalledWith(expect.any(Object), {
      score: { $meta: 'textScore' },
    });
    expect(query.sort).toHaveBeenCalledWith({
      score: { $meta: 'textScore' },
    });
  });

  describe('scope tokens', () => {
    it('limits results to the scoped ids', async () => {
      mockNoteQuery();
      SearchScopeHelper.getScopedIds.mockResolvedValue(['id-1']);

      await NotesSearchService.findPersonalNotes(
        'user-1',
        'hooks in:history',
        1,
        10,
        'all'
      );

      expect(SearchScopeHelper.getScopedIds).toHaveBeenCalledWith('user-1', [
        'history',
      ]);
      expect(Note.find).toHaveBeenCalledWith(
        {
          userId: 'user-1',
          $text: { $search: '"hooks"' },
          _id: { $in: ['id-1'] },
        },
        { score: { $meta: 'textScore' } }
      );
    });

    it('returns no results without querying for an empty scope', async () => {
      SearchScopeHelper.getScopedIds.mockResolvedValue([]);

      const results = await NotesSearchService.findPersonalNotes(
        'user-1',
        'in:pinned',
        1,
        10,
        'all'
      );

      expect(results).toEqual([]);
      expect(Note.find).not.toHaveBeenCalled();
    });

    it('never returns notes for read-later scopes', async () => {
      const results = await NotesSearchService.findPersonalNotes(
        'user-1',
        'react in:history in:read-later',
        1,
        10,
        'all',
        { scopedIds: ['id-1'] }
      );

      expect(results).toEqual([]);
      expect(Note.find).not.toHaveBeenCalled();
    });

    it('returns only matching ids for the list-order path', async () => {
      const query = {
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([{ _id: 'id-1' }]),
      };
      Note.find.mockReturnValue(query);

      const ids = await NotesSearchService.findPersonalNoteIds(
        'user-1',
        'in:pinned',
        'all',
        { scopedIds: ['id-1', 'id-2'] }
      );

      expect(ids).toEqual(['id-1']);
      expect(SearchScopeHelper.getScopedIds).not.toHaveBeenCalled();
      expect(Note.find).toHaveBeenCalledWith(
        { userId: 'user-1', _id: { $in: ['id-1', 'id-2'] } },
        { _id: 1 }
      );
    });

    it('filters public notes of everyone in the public domain', async () => {
      mockNoteQuery();

      await NotesSearchService.findPersonalNotes(
        'user-1',
        'hooks in:pinned',
        1,
        10,
        'all',
        { isPublic: true, scopedIds: ['id-1'] }
      );

      expect(Note.find).toHaveBeenCalledWith(
        {
          public: true,
          $text: { $search: '"hooks"' },
          _id: { $in: ['id-1'] },
        },
        { score: { $meta: 'textScore' } }
      );
    });
  });
});


