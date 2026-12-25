const UserDataService = require('./user-data.service');
const User = require('../../model/user');
const Bookmark = require('../../model/bookmark');
const Note = require('../../model/note');
const Collection = require('../../model/collection');
const NotFoundError = require('../../error/not-found.error');
const ValidationError = require('../../error/validation.error');

jest.mock('../../model/user');
jest.mock('../../model/bookmark');
jest.mock('../../model/note');
jest.mock('../../model/collection');

describe('UserDataService.getPinnedResources', () => {
  const userId = 'test-user-id';

  afterEach(() => jest.restoreAllMocks());

  it('throws NotFoundError when the user has no user data', async () => {
    User.findOne = jest.fn().mockResolvedValue(null);

    await expect(
      UserDataService.getPinnedResources(userId, 1, 10)
    ).rejects.toThrow(NotFoundError);
  });

  it('resolves typed bookmark, note, and collection entries in pinned order', async () => {
    User.findOne = jest.fn().mockResolvedValue({
      pinned: [
        { type: 'note', id: 'note-1' },
        { type: 'bookmark', id: 'bookmark-1' },
        { type: 'collection', id: 'collection-1' },
      ],
    });
    Bookmark.find = jest
      .fn()
      .mockResolvedValue([{ _id: 'bookmark-1', name: 'bookmark one' }]);
    Note.find = jest
      .fn()
      .mockResolvedValue([{ _id: 'note-1', title: 'note one' }]);
    Collection.find = jest.fn().mockResolvedValue([
      {
        _id: 'collection-1',
        name: 'collection one',
        color: '#ff0000',
        userId,
        items: [{ resourceId: 'bookmark-1', resourceType: 'bookmark' }],
      },
    ]);

    const result = await UserDataService.getPinnedResources(userId, 1, 10);

    // Order follows the user's pinned entries, not the query results.
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ _id: 'note-1', title: 'note one' });
    expect(result[1]).toEqual({ _id: 'bookmark-1', name: 'bookmark one' });
    expect(result[2]).toEqual({
      _id: 'collection-1',
      type: 'collection',
      name: 'collection one',
      color: '#ff0000',
      userId,
    });

    // Collections are returned light, without their populated items.
    expect(result[2].items).toBeUndefined();

    // Each type is resolved against its own model with only its own ids.
    expect(Bookmark.find).toHaveBeenCalledWith({
      _id: { $in: ['bookmark-1'] },
    });
    expect(Note.find).toHaveBeenCalledWith({ _id: { $in: ['note-1'] } });
    expect(Collection.find).toHaveBeenCalledWith({
      _id: { $in: ['collection-1'] },
    });
  });

  it('drops pinned entries whose resource no longer exists', async () => {
    User.findOne = jest.fn().mockResolvedValue({
      pinned: [
        { type: 'bookmark', id: 'bookmark-1' },
        { type: 'bookmark', id: 'bookmark-deleted' },
        { type: 'note', id: 'note-1' },
      ],
    });
    Bookmark.find = jest
      .fn()
      .mockResolvedValue([{ _id: 'bookmark-1', name: 'bookmark one' }]);
    Note.find = jest
      .fn()
      .mockResolvedValue([{ _id: 'note-1', title: 'note one' }]);
    Collection.find = jest.fn().mockResolvedValue([]);

    const result = await UserDataService.getPinnedResources(userId, 1, 10);

    expect(result).toEqual([
      { _id: 'bookmark-1', name: 'bookmark one' },
      { _id: 'note-1', title: 'note one' },
    ]);
  });
});

describe('UserDataService.createUserData', () => {
  const userId = 'test-user-id';

  afterEach(() => {
    jest.restoreAllMocks();
    User.mockReset();
  });

  it('preserves bookmark favorites and stores note favorites', async () => {
    const savedUserData = { userId };
    const save = jest.fn().mockResolvedValue(savedUserData);
    User.mockImplementation(() => ({ save }));
    const userData = {
      userId,
      favorites: ['bookmark-1'],
      favoriteNotes: ['note-1'],
      searches: [],
    };

    const result = await UserDataService.createUserData(userData, userId);

    expect(User).toHaveBeenCalledWith(
      expect.objectContaining({
        userId,
        favorites: ['bookmark-1'],
        favoriteNotes: ['note-1'],
      })
    );
    expect(save).toHaveBeenCalledTimes(1);
    expect(result).toBe(savedUserData);
  });
});

describe('UserDataService.updateUserFavorite', () => {
  const userId = 'test-user-id';

  beforeEach(() => {
    User.findOneAndUpdate = jest.fn();
  });

  afterEach(() => jest.restoreAllMocks());

  it('adds an accessible note to the note favorites list', async () => {
    Note.findById = jest.fn().mockResolvedValue({
      _id: '65a000000000000000000001',
      public: true,
      userId: 'other-user',
    });
    User.findOneAndUpdate = jest.fn().mockResolvedValue({});

    const result = await UserDataService.updateUserFavorite(userId, {
      resourceType: 'note',
      resourceId: '65a000000000000000000001',
      favorite: true,
    });

    expect(User.findOneAndUpdate).toHaveBeenCalledWith(
      { userId },
      { $addToSet: { favoriteNotes: '65a000000000000000000001' } },
      { returnDocument: 'after' }
    );
    expect(result).toEqual({
      resourceType: 'note',
      resourceId: '65a000000000000000000001',
      favorite: true,
    });
  });

  it('removes an owned bookmark from bookmark favorites', async () => {
    Bookmark.findById = jest.fn().mockResolvedValue({
      _id: '65a000000000000000000002',
      public: false,
      userId,
    });
    User.findOneAndUpdate = jest.fn().mockResolvedValue({});

    await UserDataService.updateUserFavorite(userId, {
      resourceType: 'bookmark',
      resourceId: '65a000000000000000000002',
      favorite: false,
    });

    expect(User.findOneAndUpdate).toHaveBeenCalledWith(
      { userId },
      { $pull: { favorites: '65a000000000000000000002' } },
      { returnDocument: 'after' }
    );
  });

  it('rejects malformed favorite mutations', async () => {
    await expect(
      UserDataService.updateUserFavorite(userId, {
        resourceType: 'collection',
        resourceId: 'not-an-object-id',
        favorite: 'yes',
      })
    ).rejects.toThrow(ValidationError);
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("hides another user's private resource", async () => {
    Note.findById = jest.fn().mockResolvedValue({
      _id: '65a000000000000000000003',
      public: false,
      userId: 'other-user',
    });

    await expect(
      UserDataService.updateUserFavorite(userId, {
        resourceType: 'note',
        resourceId: '65a000000000000000000003',
        favorite: true,
      })
    ).rejects.toThrow(NotFoundError);
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('returns NotFoundError when the resource does not exist', async () => {
    Bookmark.findById = jest.fn().mockResolvedValue(null);

    await expect(
      UserDataService.updateUserFavorite(userId, {
        resourceType: 'bookmark',
        resourceId: '65a000000000000000000004',
        favorite: true,
      })
    ).rejects.toThrow(NotFoundError);
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe('UserDataService.updateUserDataPinned', () => {
  const userId = 'test-user-id';

  afterEach(() => jest.restoreAllMocks());

  it('stores typed entries as provided', async () => {
    User.findOneAndUpdate = jest.fn().mockResolvedValue({});
    const typedEntries = [
      { type: 'bookmark', id: 'bookmark-1' },
      { type: 'note', id: 'note-1' },
      { type: 'collection', id: 'collection-1' },
    ];

    await UserDataService.updateUserDataPinned(typedEntries, userId);

    expect(User.findOneAndUpdate).toHaveBeenCalledWith(
      { userId },
      { $set: { pinned: typedEntries } }
    );
  });

  it('trims typed entries to the max store length', async () => {
    User.findOneAndUpdate = jest.fn().mockResolvedValue({});
    const typedEntries = Array.from({ length: 105 }, (_, index) => ({
      type: 'bookmark',
      id: `bookmark-${index}`,
    }));

    await UserDataService.updateUserDataPinned(typedEntries, userId);

    const update = User.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.pinned).toHaveLength(100);
    expect(update.$set.pinned[0]).toEqual({ type: 'bookmark', id: 'bookmark-0' });
    expect(update.$set.pinned[99]).toEqual({
      type: 'bookmark',
      id: 'bookmark-99',
    });
  });

  it('throws ValidationError for an invalid pinned entry type', async () => {
    User.findOneAndUpdate = jest.fn().mockResolvedValue({});

    await expect(
      UserDataService.updateUserDataPinned(
        [{ type: 'bogus', id: 'id-1' }],
        userId
      )
    ).rejects.toThrow(ValidationError);
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe('UserDataService.updateUserDataHistoryReadLaterPinned', () => {
  const userId = 'test-user-id';

  afterEach(() => jest.restoreAllMocks());

  it('stores typed pinned entries and trims them', async () => {
    User.findOneAndUpdate = jest.fn().mockResolvedValue({});
    const pinned = Array.from({ length: 105 }, (_, index) => ({
      type: 'collection',
      id: `collection-${index}`,
    }));

    await UserDataService.updateUserDataHistoryReadLaterPinned(
      { history: ['h1'], pinned },
      userId
    );

    const update = User.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.pinned).toHaveLength(100);
    expect(update.$set.pinned[0]).toEqual({
      type: 'collection',
      id: 'collection-0',
    });
  });

  it('keeps only the 50 most recent history entries', async () => {
    User.findOneAndUpdate = jest.fn().mockResolvedValue({});
    const history = Array.from({ length: 55 }, (_, index) => `h${index}`);

    await UserDataService.updateUserDataHistoryReadLaterPinned(
      { history },
      userId
    );
    await UserDataService.updateUserDataHistory(history, userId);

    for (const [, update] of User.findOneAndUpdate.mock.calls) {
      expect(update.$set.history).toEqual(history.slice(0, 50));
    }
    expect(User.findOneAndUpdate).toHaveBeenCalledTimes(2);
  });

  describe('UserDataService.updateHomeTabs', () => {
    const userId = 'test-user-id';
    const homeTabs = ['pinned', 'feed', 'history', 'read-later'];

    afterEach(() => jest.restoreAllMocks());

    it('stores and returns an exact permutation of the allowed tabs', async () => {
      User.findOneAndUpdate = jest.fn().mockResolvedValue({ homeTabs });

      await expect(
        UserDataService.updateHomeTabs(homeTabs, userId)
      ).resolves.toEqual(homeTabs);
      expect(User.findOneAndUpdate).toHaveBeenCalledWith(
        { userId },
        { $set: { homeTabs } },
        { returnDocument: 'after' }
      );
    });

    it.each([
      ['missing', undefined],
      ['unknown', ['feed', 'history', 'pinned', 'unknown']],
      ['duplicate', ['feed', 'history', 'pinned', 'pinned']],
      ['incomplete', ['feed', 'history', 'pinned']],
      ['not an array', 'feed,history,pinned,read-later'],
    ])('rejects a %s tab order without writing', async (_label, invalidOrder) => {
      User.findOneAndUpdate = jest.fn();

      await expect(
        UserDataService.updateHomeTabs(invalidOrder, userId)
      ).rejects.toThrow(ValidationError);
      expect(User.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('throws NotFoundError when user data does not exist', async () => {
      User.findOneAndUpdate = jest.fn().mockResolvedValue(null);

      await expect(
        UserDataService.updateHomeTabs(homeTabs, userId)
      ).rejects.toThrow(NotFoundError);
    });
  });

  it('leaves pinned untouched when no pinned entries are provided', async () => {
    User.findOneAndUpdate = jest.fn().mockResolvedValue({});

    await UserDataService.updateUserDataHistoryReadLaterPinned(
      { history: ['h1'] },
      userId
    );

    const update = User.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.pinned).toBeUndefined();
  });

  it('throws ValidationError for an invalid pinned entry type', async () => {
    User.findOneAndUpdate = jest.fn().mockResolvedValue({});

    await expect(
      UserDataService.updateUserDataHistoryReadLaterPinned(
        { history: ['h1'], pinned: [{ type: 'bogus', id: 'id-1' }] },
        userId
      )
    ).rejects.toThrow(ValidationError);
  });
});
