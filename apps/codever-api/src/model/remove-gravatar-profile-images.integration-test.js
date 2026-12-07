const mongoose = require('mongoose');
const {
  removeGravatarProfileImages,
  REMOVE_GRAVATAR_BACKUP_COLLECTION,
} = require('../../resources/db-migration/mongodb/1796598000000_remove-gravatar-profile-images-DONE');

const databaseName = `remove_gravatar_test_${process.pid}_${Date.now()}`;
const s3Url =
  'https://s3.eu-central-1.amazonaws.com/bookmarks.dev/user-profile-images/production/s3-user_1.png';
const lookAlikeUrl = 'https://notgravatar.com/avatar/abc';

let users;
let backup;

async function imageUrlOf(userId) {
  const user = await users.findOne({ userId });
  return user.profile.imageUrl;
}

beforeAll(async () => {
  await mongoose.connect(
    process.env.REMOVE_GRAVATAR_TEST_MONGO_URI ||
      'mongodb://mongoadmin:secret@127.0.0.1:27017/?authSource=admin',
    { dbName: databaseName, serverSelectionTimeoutMS: 5000 }
  );
  users = mongoose.connection.db.collection('users');
  backup = mongoose.connection.db.collection(REMOVE_GRAVATAR_BACKUP_COLLECTION);
}, 20000);

beforeEach(async () => {
  await users.deleteMany({});
  await backup.deleteMany({});
  await users.insertMany([
    { userId: 'gravatar', profile: { displayName: 'G', imageUrl: 'https://gravatar.com/avatar/abc?s=340' } },
    { userId: 'www-gravatar', profile: { displayName: 'W', imageUrl: 'https://www.gravatar.com/avatar/def' } },
    { userId: 's3-user', profile: { displayName: 'S', imageUrl: s3Url } },
    { userId: 'look-alike', profile: { displayName: 'L', imageUrl: lookAlikeUrl } },
    { userId: 'no-picture', profile: { displayName: 'N' } },
  ]);
});

afterAll(async () => {
  if (mongoose.connection.name === databaseName) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
});

describe('1796598000000_remove-gravatar-profile-images-DONE', () => {
  test('dry run counts the Gravatar URLs and changes nothing', async () => {
    const result = await removeGravatarProfileImages(mongoose.connection.db);

    expect(result).toEqual({ mode: 'dry-run', usersToChange: 2 });
    expect(await imageUrlOf('gravatar')).toBe('https://gravatar.com/avatar/abc?s=340');
    expect(await backup.countDocuments()).toBe(0);
  });

  test('apply removes only Gravatar URLs and backs them up', async () => {
    const result = await removeGravatarProfileImages(mongoose.connection.db, { mode: 'apply' });

    expect(result).toEqual({ mode: 'apply', usersChanged: 2 });
    expect(await imageUrlOf('gravatar')).toBeUndefined();
    expect(await imageUrlOf('www-gravatar')).toBeUndefined();
    expect(await imageUrlOf('s3-user')).toBe(s3Url);
    expect(await imageUrlOf('look-alike')).toBe(lookAlikeUrl);
    expect(await imageUrlOf('no-picture')).toBeUndefined();
    const backedUp = await backup.find({}).sort({ userId: 1 }).toArray();
    expect(backedUp.map(({ userId, imageUrl }) => ({ userId, imageUrl }))).toEqual([
      { userId: 'gravatar', imageUrl: 'https://gravatar.com/avatar/abc?s=340' },
      { userId: 'www-gravatar', imageUrl: 'https://www.gravatar.com/avatar/def' },
    ]);
  });

  test('running apply again changes nothing', async () => {
    await removeGravatarProfileImages(mongoose.connection.db, { mode: 'apply' });
    const second = await removeGravatarProfileImages(mongoose.connection.db, { mode: 'apply' });

    expect(second).toEqual({ mode: 'apply', usersChanged: 0 });
    expect(await backup.countDocuments()).toBe(2);
  });

  test('rollback restores the URLs but keeps a picture uploaded meanwhile', async () => {
    await removeGravatarProfileImages(mongoose.connection.db, { mode: 'apply' });
    const uploaded =
      'https://s3.eu-central-1.amazonaws.com/bookmarks.dev/user-profile-images/production/www-gravatar_2.png';
    await users.updateOne({ userId: 'www-gravatar' }, { $set: { 'profile.imageUrl': uploaded } });

    const result = await removeGravatarProfileImages(mongoose.connection.db, { mode: 'rollback' });

    expect(result).toEqual({ mode: 'rollback', usersRestored: 1 });
    expect(await imageUrlOf('gravatar')).toBe('https://gravatar.com/avatar/abc?s=340');
    expect(await imageUrlOf('www-gravatar')).toBe(uploaded);
    expect(await imageUrlOf('no-picture')).toBeUndefined();
  });

  test('rejects an unknown mode', async () => {
    await expect(
      removeGravatarProfileImages(mongoose.connection.db, { mode: 'delete' })
    ).rejects.toThrow('Unknown mode: delete');
  });
});
