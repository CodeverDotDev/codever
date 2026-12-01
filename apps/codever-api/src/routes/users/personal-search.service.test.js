jest.mock('../../model/bookmark', () => ({ find: jest.fn() }));
jest.mock('../../model/note', () => ({ find: jest.fn() }));
jest.mock('../../common/searching/search-scope.helper', () => ({
  getScopedIds: jest.fn(),
}));
jest.mock('../../common/searching/bookmarks-search.service', () => ({
  findPersonalBookmarks: jest.fn(),
  findPersonalBookmarkIds: jest.fn(),
}));
jest.mock('./notes/notes-search.service', () => ({
  findPersonalNotes: jest.fn(),
  findPersonalNoteIds: jest.fn(),
}));

const Bookmark = require('../../model/bookmark');
const Note = require('../../model/note');
const SearchScopeHelper = require('../../common/searching/search-scope.helper');
const BookmarksSearchService = require('../../common/searching/bookmarks-search.service');
const NotesSearchService = require('./notes/notes-search.service');
const PersonalSearchService = require('./personal-search.service');
const ValidationError = require('../../error/validation.error');

function mockFind(model, documents) {
  model.find.mockImplementation((filter) => ({
    lean: jest.fn().mockReturnThis(),
    exec: jest
      .fn()
      .mockResolvedValue(
        documents.filter((document) =>
          filter._id.$in.includes(String(document._id))
        )
      ),
  }));
}

describe('PersonalSearchService.getPersonalSearchResults', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('keeps the ranked search for queries without scope', async () => {
    BookmarksSearchService.findPersonalBookmarks.mockResolvedValue([
      { _id: 'b1', score: 1 },
    ]);
    NotesSearchService.findPersonalNotes.mockResolvedValue([
      { _id: 'n1', score: 2 },
    ]);

    const results = await PersonalSearchService.getPersonalSearchResults(
      'user-1',
      'react',
      1,
      10,
      'all'
    );

    expect(SearchScopeHelper.getScopedIds).not.toHaveBeenCalled();
    expect(BookmarksSearchService.findPersonalBookmarks).toHaveBeenCalledWith(
      'user-1',
      'react',
      1,
      10,
      'all',
      { isPublic: false }
    );
    expect(results.map((result) => result._id)).toEqual(['n1', 'b1']);
  });

  it('ranks scoped queries with words and passes the scoped ids', async () => {
    SearchScopeHelper.getScopedIds.mockResolvedValue(['b1', 'n1']);
    BookmarksSearchService.findPersonalBookmarks.mockResolvedValue([
      { _id: 'b1', score: 3 },
    ]);
    NotesSearchService.findPersonalNotes.mockResolvedValue([
      { _id: 'n1', score: 1 },
    ]);

    const results = await PersonalSearchService.getPersonalSearchResults(
      'user-1',
      'react in:pinned',
      1,
      10,
      'all'
    );

    expect(SearchScopeHelper.getScopedIds).toHaveBeenCalledWith('user-1', [
      'pinned',
    ]);
    expect(NotesSearchService.findPersonalNotes).toHaveBeenCalledWith(
      'user-1',
      'react in:pinned',
      1,
      10,
      'all',
      { isPublic: false, scopedIds: ['b1', 'n1'] }
    );
    expect(results.map((result) => result._id)).toEqual(['b1', 'n1']);
  });

  it('returns an empty list when the scoped lists share no entry', async () => {
    SearchScopeHelper.getScopedIds.mockResolvedValue([]);

    const results = await PersonalSearchService.getPersonalSearchResults(
      'user-1',
      'docker in:read-later in:history',
      1,
      10,
      'all'
    );

    expect(results).toEqual([]);
    expect(BookmarksSearchService.findPersonalBookmarks).not.toHaveBeenCalled();
    expect(NotesSearchService.findPersonalNotes).not.toHaveBeenCalled();
  });

  it('lists token-only history results in visit order', async () => {
    SearchScopeHelper.getScopedIds.mockResolvedValue(['n2', 'b1', 'b2', 'n1']);
    BookmarksSearchService.findPersonalBookmarkIds.mockResolvedValue([
      'b1',
      'b2',
    ]);
    NotesSearchService.findPersonalNoteIds.mockResolvedValue(['n1', 'n2']);
    mockFind(Bookmark, [{ _id: 'b1' }, { _id: 'b2' }]);
    mockFind(Note, [{ _id: 'n1' }, { _id: 'n2' }]);

    const results = await PersonalSearchService.getPersonalSearchResults(
      'user-1',
      'in:history',
      1,
      10,
      'all'
    );

    expect(results.map((result) => result._id)).toEqual([
      'n2',
      'b1',
      'b2',
      'n1',
    ]);
    expect(BookmarksSearchService.findPersonalBookmarks).not.toHaveBeenCalled();
    expect(Bookmark.find).toHaveBeenCalledWith({
      _id: { $in: ['b1', 'b2'] },
      userId: 'user-1',
    });
  });

  it('keeps pinned order when filtering by tag', async () => {
    SearchScopeHelper.getScopedIds.mockResolvedValue(['b3', 'n1', 'b1']);
    BookmarksSearchService.findPersonalBookmarkIds.mockResolvedValue([
      'b1',
      'b3',
    ]);
    NotesSearchService.findPersonalNoteIds.mockResolvedValue([]);
    mockFind(Bookmark, [{ _id: 'b1' }, { _id: 'b3' }]);

    const results = await PersonalSearchService.getPersonalSearchResults(
      'user-1',
      'in:pinned [java]',
      1,
      10,
      'all'
    );

    expect(BookmarksSearchService.findPersonalBookmarkIds).toHaveBeenCalledWith(
      'user-1',
      'in:pinned [java]',
      'all',
      { isPublic: false, scopedIds: ['b3', 'n1', 'b1'] }
    );
    expect(results.map((result) => result._id)).toEqual(['b3', 'b1']);
    expect(Note.find).not.toHaveBeenCalled();
  });

  it('slices the ordered list for later pages', async () => {
    SearchScopeHelper.getScopedIds.mockResolvedValue(['b1', 'b2', 'b3']);
    BookmarksSearchService.findPersonalBookmarkIds.mockResolvedValue([
      'b1',
      'b2',
      'b3',
    ]);
    NotesSearchService.findPersonalNoteIds.mockResolvedValue([]);
    mockFind(Bookmark, [{ _id: 'b1' }, { _id: 'b2' }, { _id: 'b3' }]);

    const results = await PersonalSearchService.getPersonalSearchResults(
      'user-1',
      'in:read-later',
      2,
      2,
      'all'
    );

    expect(results.map((result) => result._id)).toEqual(['b3']);
  });

  it('returns an empty list for a page beyond the results', async () => {
    SearchScopeHelper.getScopedIds.mockResolvedValue(['b1']);
    BookmarksSearchService.findPersonalBookmarkIds.mockResolvedValue(['b1']);
    NotesSearchService.findPersonalNoteIds.mockResolvedValue([]);

    const results = await PersonalSearchService.getPersonalSearchResults(
      'user-1',
      'in:pinned',
      3,
      10,
      'all'
    );

    expect(results).toEqual([]);
    expect(Bookmark.find).not.toHaveBeenCalled();
  });

  it('rejects an unknown scope', async () => {
    await expect(
      PersonalSearchService.getPersonalSearchResults(
        'user-1',
        'in:likes',
        1,
        10,
        'all'
      )
    ).rejects.toBeInstanceOf(ValidationError);
    expect(SearchScopeHelper.getScopedIds).not.toHaveBeenCalled();
  });

  it('rejects an unknown domain', async () => {
    await expect(
      PersonalSearchService.getPersonalSearchResults(
        'user-1',
        'react',
        1,
        10,
        'all',
        'everyone'
      )
    ).rejects.toBeInstanceOf(ValidationError);
    expect(BookmarksSearchService.findPersonalBookmarks).not.toHaveBeenCalled();
  });

  it('searches public entries with the user lists in the public domain', async () => {
    SearchScopeHelper.getScopedIds.mockResolvedValue(['b1', 'n1']);
    BookmarksSearchService.findPersonalBookmarks.mockResolvedValue([
      { _id: 'b1', score: 1 },
    ]);
    NotesSearchService.findPersonalNotes.mockResolvedValue([]);

    await PersonalSearchService.getPersonalSearchResults(
      'user-1',
      'react in:pinned',
      1,
      10,
      'all',
      'public'
    );

    expect(SearchScopeHelper.getScopedIds).toHaveBeenCalledWith('user-1', [
      'pinned',
    ]);
    expect(BookmarksSearchService.findPersonalBookmarks).toHaveBeenCalledWith(
      'user-1',
      'react in:pinned',
      1,
      10,
      'all',
      { isPublic: true, scopedIds: ['b1', 'n1'] }
    );
  });

  it('loads token-only public pages by public flag, not owner', async () => {
    SearchScopeHelper.getScopedIds.mockResolvedValue(['b2', 'n1', 'b1']);
    BookmarksSearchService.findPersonalBookmarkIds.mockResolvedValue([
      'b1',
      'b2',
    ]);
    NotesSearchService.findPersonalNoteIds.mockResolvedValue(['n1']);
    mockFind(Bookmark, [{ _id: 'b1' }, { _id: 'b2' }]);
    mockFind(Note, [{ _id: 'n1' }]);

    const results = await PersonalSearchService.getPersonalSearchResults(
      'user-1',
      'in:favorites',
      1,
      10,
      'all',
      'public'
    );

    expect(results.map((result) => result._id)).toEqual(['b2', 'n1', 'b1']);
    expect(Bookmark.find).toHaveBeenCalledWith({
      _id: { $in: ['b2', 'b1'] },
      public: true,
    });
    expect(Note.find).toHaveBeenCalledWith({
      _id: { $in: ['n1'] },
      public: true,
    });
  });
});
