jest.mock('../../model/user', () => ({
  findOne: jest.fn(),
}));

const User = require('../../model/user');
const SearchScopeHelper = require('./search-scope.helper');

const oid = (name) => Buffer.from(name.padEnd(12, '_')).toString('hex');

function mockUser(user) {
  const query = {
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(user),
  };
  User.findOne.mockReturnValue(query);
}

const user = {
  history: [oid('h1'), oid('b2'), oid('n1'), oid('b1'), oid('h1'), 'bad-id'],
  readLater: [oid('b1'), oid('b2'), oid('b3')],
  pinned: [
    { type: 'bookmark', id: { toString: () => oid('b2') } },
    { type: 'collection', id: { toString: () => oid('c1') } },
    { type: 'note', id: { toString: () => oid('n1') } },
  ],
};

describe('getScopedIds', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser(user);
  });

  it('loads only the list fields of the requested user', async () => {
    await SearchScopeHelper.getScopedIds('user-1', ['history']);

    expect(User.findOne).toHaveBeenCalledWith(
      { userId: 'user-1' },
      { history: 1, pinned: 1, readLater: 1, favorites: 1, favoriteNotes: 1 }
    );
  });

  it('returns favorites newest first, bookmarks before notes', async () => {
    mockUser({
      ...user,
      favorites: [oid('b1'), oid('b2')],
      favoriteNotes: [oid('n1'), oid('n2')],
    });

    await expect(
      SearchScopeHelper.getScopedIds('user-1', ['favorites'])
    ).resolves.toEqual([oid('b2'), oid('b1'), oid('n2'), oid('n1')]);
  });

  it('intersects favorites with another list', async () => {
    mockUser({
      ...user,
      favorites: [oid('b2'), oid('b3')],
      favoriteNotes: [oid('n1')],
    });

    await expect(
      SearchScopeHelper.getScopedIds('user-1', ['favorites', 'pinned'])
    ).resolves.toEqual([oid('b2'), oid('n1')]);
  });

  it('returns an empty list when the user has no favorites', async () => {
    await expect(
      SearchScopeHelper.getScopedIds('user-1', ['favorites'])
    ).resolves.toEqual([]);
  });

  it('returns valid history ids most recent first, deduplicated', async () => {
    await expect(
      SearchScopeHelper.getScopedIds('user-1', ['history'])
    ).resolves.toEqual([oid('h1'), oid('b2'), oid('n1'), oid('b1')]);
  });

  it('returns read-later ids in saved order', async () => {
    await expect(
      SearchScopeHelper.getScopedIds('user-1', ['read-later'])
    ).resolves.toEqual([oid('b1'), oid('b2'), oid('b3')]);
  });

  it('returns pinned bookmarks and notes and skips collections', async () => {
    await expect(
      SearchScopeHelper.getScopedIds('user-1', ['pinned'])
    ).resolves.toEqual([oid('b2'), oid('n1')]);
  });

  it('intersects several lists in the order of the first one', async () => {
    await expect(
      SearchScopeHelper.getScopedIds('user-1', ['history', 'read-later'])
    ).resolves.toEqual([oid('b2'), oid('b1')]);
    await expect(
      SearchScopeHelper.getScopedIds('user-1', ['read-later', 'history'])
    ).resolves.toEqual([oid('b1'), oid('b2')]);
    await expect(
      SearchScopeHelper.getScopedIds('user-1', [
        'pinned',
        'read-later',
        'history',
      ])
    ).resolves.toEqual([oid('b2')]);
  });

  it('returns an empty list when no entry is in every list', async () => {
    mockUser({ ...user, readLater: [oid('b3')] });

    await expect(
      SearchScopeHelper.getScopedIds('user-1', ['pinned', 'read-later'])
    ).resolves.toEqual([]);
  });

  it('returns an empty list for a missing user', async () => {
    mockUser(null);

    await expect(
      SearchScopeHelper.getScopedIds('unknown', ['pinned'])
    ).resolves.toEqual([]);
  });

  it('does not query without scopes', async () => {
    await expect(
      SearchScopeHelper.getScopedIds('user-1', [])
    ).resolves.toEqual([]);
    expect(User.findOne).not.toHaveBeenCalled();
  });
});
