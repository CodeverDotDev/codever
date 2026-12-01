jest.mock('../../model/bookmark', () => ({
  find: jest.fn(),
}));
jest.mock('./search-scope.helper', () => ({
  getScopedIds: jest.fn(),
}));

const Bookmark = require('../../model/bookmark');
const SearchScopeHelper = require('./search-scope.helper');
const BookmarksSearchService = require('./bookmarks-search.service');

function mockBookmarkQuery() {
  const query = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([]),
  };
  Bookmark.find.mockReturnValue(query);
  return query;
}

describe('bookmark search', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('omits text-score projection for tag-only searches', async () => {
    const query = mockBookmarkQuery();

    await BookmarksSearchService.findPublicBookmarks(
      '[git]',
      1,
      10,
      'all',
      'textScore'
    );

    expect(Bookmark.find).toHaveBeenCalledWith(
      expect.objectContaining({ tags: { $all: ['git'] } }),
      {}
    );
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1 });
  });

  it('projects and sorts by text score for full-text searches', async () => {
    const query = mockBookmarkQuery();

    await BookmarksSearchService.findPublicBookmarks(
      'git tutorial',
      1,
      10,
      'all',
      'textScore'
    );

    expect(Bookmark.find).toHaveBeenCalledWith(expect.any(Object), {
      score: { $meta: 'textScore' },
    });
    expect(query.sort).toHaveBeenCalledWith({
      score: { $meta: 'textScore' },
    });
  });

  describe('scope tokens', () => {
    it('limits personal results to the scoped ids', async () => {
      mockBookmarkQuery();
      SearchScopeHelper.getScopedIds.mockResolvedValue(['id-1', 'id-2']);

      await BookmarksSearchService.findPersonalBookmarks(
        'user-1',
        'react in:pinned',
        1,
        10,
        'all'
      );

      expect(SearchScopeHelper.getScopedIds).toHaveBeenCalledWith('user-1', [
        'pinned',
      ]);
      expect(Bookmark.find).toHaveBeenCalledWith(
        {
          userId: 'user-1',
          $text: { $search: '"react"' },
          _id: { $in: ['id-1', 'id-2'] },
        },
        { score: { $meta: 'textScore' } }
      );
    });

    it('returns no results without querying for an empty scope', async () => {
      SearchScopeHelper.getScopedIds.mockResolvedValue([]);

      const results = await BookmarksSearchService.findPersonalBookmarks(
        'user-1',
        'in:read-later',
        1,
        10,
        'all'
      );

      expect(results).toEqual([]);
      expect(Bookmark.find).not.toHaveBeenCalled();
    });

    it('uses scoped ids passed by the caller', async () => {
      mockBookmarkQuery();

      await BookmarksSearchService.findPersonalBookmarks(
        'user-1',
        'in:history',
        1,
        10,
        'all',
        { scopedIds: ['id-3'] }
      );

      expect(SearchScopeHelper.getScopedIds).not.toHaveBeenCalled();
      expect(Bookmark.find).toHaveBeenCalledWith(
        { userId: 'user-1', _id: { $in: ['id-3'] } },
        {}
      );
    });

    it('ignores scope tokens in public search', async () => {
      mockBookmarkQuery();

      await BookmarksSearchService.findPublicBookmarks(
        'react in:pinned',
        1,
        10,
        'all',
        'textScore'
      );

      expect(SearchScopeHelper.getScopedIds).not.toHaveBeenCalled();
      expect(Bookmark.find).toHaveBeenCalledWith(
        { public: true, $text: { $search: '"react"' } },
        { score: { $meta: 'textScore' } }
      );
    });

    it('returns only matching ids for the list-order path', async () => {
      const query = {
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([{ _id: 'id-2' }]),
      };
      Bookmark.find.mockReturnValue(query);

      const ids = await BookmarksSearchService.findPersonalBookmarkIds(
        'user-1',
        'in:pinned [java]',
        'all',
        { scopedIds: ['id-1', 'id-2'] }
      );

      expect(ids).toEqual(['id-2']);
      expect(Bookmark.find).toHaveBeenCalledWith(
        {
          userId: 'user-1',
          tags: { $all: ['java'] },
          _id: { $in: ['id-1', 'id-2'] },
        },
        { _id: 1 }
      );
    });

    it('filters public entries of everyone in the public domain', async () => {
      mockBookmarkQuery();
      SearchScopeHelper.getScopedIds.mockResolvedValue(['id-1']);

      await BookmarksSearchService.findPersonalBookmarks(
        'user-1',
        'react in:pinned',
        1,
        10,
        'all',
        { isPublic: true }
      );

      expect(SearchScopeHelper.getScopedIds).toHaveBeenCalledWith('user-1', [
        'pinned',
      ]);
      expect(Bookmark.find).toHaveBeenCalledWith(
        {
          public: true,
          $text: { $search: '"react"' },
          _id: { $in: ['id-1'] },
        },
        { score: { $meta: 'textScore' } }
      );
    });

    it('returns public matching ids for the public list-order path', async () => {
      const query = {
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      };
      Bookmark.find.mockReturnValue(query);

      await BookmarksSearchService.findPersonalBookmarkIds(
        'user-1',
        'in:favorites',
        'all',
        { isPublic: true, scopedIds: ['id-1'] }
      );

      expect(Bookmark.find).toHaveBeenCalledWith(
        { public: true, _id: { $in: ['id-1'] } },
        { _id: 1 }
      );
    });
  });
});

