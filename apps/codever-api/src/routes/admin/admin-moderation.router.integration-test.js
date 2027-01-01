const app = require('../../app');
const request = require('supertest');
const HttpStatus = require('http-status-codes/index');
const superagent = require('superagent');

const common = require('../../common/config');
const config = common.config();
const testUtils = require('../../common/testing/test.utils');

const Bookmark = require('../../model/bookmark');
const Note = require('../../model/note');
const User = require('../../model/user');
const AdminAuditEntry = require('../../model/admin-audit-entry');
const AdminDeletedSnapshot = require('../../model/admin-deleted-snapshot');
const Case = require('../../model/moderation-case');
const Report = require('../../model/moderation-report');
const RateWindow = require('../../model/rate-window');

const ADMIN_API = '/api/admin';
const OWNER_ID = 'admin-moderation-it-owner';
const OTHER_ID = 'admin-moderation-it-other';
const LOCATION = 'https://www.codever.dev/admin-moderation-it';

const getAdminBearerToken = async () => {
  const response = await superagent
    .post(config.integration_tests.token_endpoint)
    .send('client_id=bookmarks')
    .send('username=admin-integration-tests')
    .send('password=admin-integration-tests')
    .send('grant_type=password')
    .set('Accept', 'application/json');
  return 'Bearer ' + response.body.access_token;
};

const bookmarkData = (overrides) => ({
  name: 'Admin moderation integration test',
  location: LOCATION,
  tags: ['admin-moderation-it'],
  userId: OWNER_ID,
  public: true,
  ...overrides,
});

const TEST_USERS = [OWNER_ID, OTHER_ID];

const removeTestData = async () => {
  await Bookmark.deleteMany({ userId: { $in: TEST_USERS } });
  await Note.deleteMany({ userId: { $in: TEST_USERS } });
  await User.deleteMany({ userId: { $in: TEST_USERS } });
  const auditEntries = await AdminAuditEntry.find({
    ownerId: { $in: TEST_USERS },
  });
  await AdminDeletedSnapshot.deleteMany({
    _id: { $in: auditEntries.map((entry) => entry.snapshotId).filter(Boolean) },
  });
  await AdminAuditEntry.deleteMany({ ownerId: { $in: TEST_USERS } });
};

const noteData = (overrides) => ({
  title: 'Admin moderation integration test note',
  content: 'admin moderation integration test content',
  tags: ['admin-moderation-it'],
  userId: OWNER_ID,
  public: true,
  ...overrides,
});

describe('Admin moderation API', () => {
  let adminToken;
  let userToken;
  let reader;

  beforeAll(async () => {
    adminToken = await getAdminBearerToken();
    const token = await testUtils.getAccessToken();
    reader = testUtils.getTestUserId(token);
    userToken = testUtils.getBearerToken(token);
    await removeTestData();
  });

  afterAll(async () => {
    await removeTestData();
  });

  describe('community reports', () => {
    const path = () => `/api/personal/users/${reader}/content-reports`;
    const post = (body) =>
      request(app).post(path()).set('Authorization', userToken).send(body);
    let note;
    let body;
    beforeEach(async () => {
      await RateWindow.deleteMany({ scope: 'content-reports', userId: reader });
      note = await Note.create(noteData());
      body = { type: 'note', id: note.id, reason: 'spam', details: ' An ad ' };
    });
    afterEach(async () => {
      const ids = await Case.distinct('_id', { targetId: note._id });
      await Report.deleteMany({ caseId: { $in: ids } });
      await Case.deleteMany({ targetId: note._id });
      await RateWindow.deleteMany({ scope: 'content-reports', userId: reader });
      await removeTestData();
    });
    test('authenticates before accepting reports and never reveals private entries', async () => {
      await request(app)
        .post(path())
        .send(body)
        .expect('Cache-Control', 'no-store')
        .expect(403);
      await request(app)
        .post('/api/personal/users/another/content-reports')
        .set('Authorization', userToken)
        .send(body)
        .expect(401);
      await post({ ...body, subject: 'forged' }).expect(400);
      await post({ ...body, details: 'x'.repeat(501) }).expect(400);
      await post({ ...body, type: 'bookmark' }).expect(404);
      await Note.updateOne({ _id: note._id }, { public: false });
      await post(body).expect(404);
      expect(await Case.exists({ targetId: note._id })).toBeNull();
    });
    test('acknowledges duplicates and supplies retry delay beyond the quota', async () => {
      const now = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
      try {
        for (let i = 0; i < 10; i++) {
          await post(body).expect('Cache-Control', 'no-store').expect(204);
        }
        await post(body)
          .expect(
            'Retry-After',
            String(Math.ceil((60000 - (now % 60000)) / 1000))
          )
          .expect(429);
      } finally {
        clock.mockRestore();
      }
      const item = await Case.findOne({ targetId: note._id });
      expect(await Report.countDocuments({ caseId: item._id })).toBe(1);
      expect((await Note.findById(note._id)).public).toBe(true);
    });
    const adminGet = (path) =>
      request(app)
        .get(`${ADMIN_API}/moderation/${path}`)
        .set('Authorization', adminToken)
        .expect('Cache-Control', 'no-store');
    const adminPost = (path, data) =>
      request(app)
        .post(`${ADMIN_API}/moderation/${path}/decision`)
        .set('Authorization', adminToken)
        .send(data)
        .expect('Cache-Control', 'no-store');
    const personal = () => `/api/personal/users/${reader}/moderation-notices`;
    const badge = (entries) =>
      request(app)
        .post(`${personal()}/badges`)
        .set('Authorization', userToken)
        .send({ entries })
        .expect('Cache-Control', 'no-store');

    test('queue decisions validate revision and classification and fail visibly on storage errors', async () => {
      await post(body).expect(204);
      const item = await Case.findOne({ targetId: note._id });
      const path = `cases/${item.id}`;
      const { revision } = (await adminGet(path)).body;
      const data = {
        revision,
        action: 'keep',
        classification: 'legitimate',
        rationale: 'Tutorial',
      };
      await adminPost(path, { ...data, classification: 'off_topic' }).expect(
        400
      );
      await Note.updateOne({ _id: note._id }, { title: 'Edited' });
      await adminPost(path, data).expect(409);
      data.revision = (await adminGet(path)).body.revision;
      const spy = jest
        .spyOn(Case, 'findOneAndUpdate')
        .mockImplementationOnce(() => {
          throw new (require('mongodb').MongoServerError)({
            message: 'internal storage information',
          });
        });
      try {
        const error = await adminPost(path, data).expect(503);
        expect(error.text).not.toContain('internal storage information');
      } finally {
        spy.mockRestore();
      }
      const result = await adminPost(path, data).expect(200);
      expect(result.body).toMatchObject({
        caseId: item.id,
        classification: 'legitimate',
        action: 'keep',
        adminId: expect.any(String),
        decidedAt: expect.any(String),
      });
      await adminPost(path, data).expect(409);
      await adminGet(path).expect(404);
      expect(await AdminAuditEntry.countDocuments({ targetId: note.id })).toBe(
        0
      );
    });

    test('direct unpublish without reports exposes only the owner explanation and ID badge', async () => {
      await Note.updateOne({ _id: note._id }, { userId: reader });
      const entry = `entries/note/${note.id}`;
      const path = `${personal()}/note/${note.id}`;
      const ownerGet = () =>
        request(app)
          .get(path)
          .set('Authorization', userToken)
          .expect('Cache-Control', 'no-store');
      await ownerGet().expect(204);
      await request(app).get(path).expect(403);
      await request(app).get(path).set('Authorization', adminToken).expect(401);
      const { revision } = (await adminGet(entry)).body;
      const decision = {
        caseId: null,
        revision,
        action: 'unpublish',
        classification: 'off_topic',
        rationale: 'Staff only',
        ownerMessage: ' Developer resources only ',
      };
      try {
        await adminPost(entry, { ...decision, caseId: note.id }).expect(409);
        const saved = await adminPost(entry, decision).expect(200);
        expect((await Case.findById(saved.body.caseId)).source).toBe(
          'admin_initiated'
        );
        expect(await Report.countDocuments({ caseId: saved.body.caseId })).toBe(
          0
        );
        await adminPost(entry, decision).expect(404);
        await ownerGet().expect(200, {
          reason: 'off_topic',
          ownerMessage: 'Developer resources only',
        });
        // an editor opened before the decision can't publish the note again
        const stale = await request(app)
          .put(`/api/personal/users/${reader}/notes/${note.id}`)
          .query({ ifPublic: 'true' })
          .set('Authorization', userToken)
          .send(noteData({ userId: reader, public: true }))
          .expect(409);
        expect(stale.body.type).toBe('EntryNotPublicError');
        expect((await Note.findById(note._id)).public).toBe(false);
        const ref = { type: 'note', id: note.id };
        const foreign = await Bookmark.create(bookmarkData({ public: false }));
        await request(app)
          .get(`${personal()}/bookmark/${foreign.id}`)
          .set('Authorization', userToken)
          .expect(404);
        await badge([ref]).expect(200, { entries: [ref] });
        await badge([{ type: 'bookmark', id: foreign.id }, ref]).expect(200, {
          entries: [ref],
        });
        await badge(Array(100).fill(ref)).expect(200, { entries: [ref] });
        const acknowledge = (entryPath, token = userToken) =>
          request(app)
            .post(`${entryPath}/acknowledgment`)
            .set('Authorization', token)
            .expect('Cache-Control', 'no-store');
        await request(app).post(`${path}/acknowledgment`).expect(403);
        await acknowledge(path, adminToken).expect(401);
        await acknowledge(`${personal()}/note/invalid`).expect(400);
        await acknowledge(`${personal()}/bookmark/${foreign.id}`).expect(404);
        await badge([ref]).expect(200, { entries: [ref] });
        await acknowledge(path).expect(204);
        await badge([ref]).expect(200, { entries: [] });
        await ownerGet().expect(200, {
          reason: 'off_topic',
          ownerMessage: 'Developer resources only',
          acknowledged: true,
        });
        await badge([]).expect(400);
        await badge([{ ...ref, id: 'invalid' }]).expect(400);
        await badge(Array(101).fill(ref)).expect(400);
        await request(app)
          .post(`${personal()}/badges`)
          .send({ entries: [ref] })
          .expect(403);
        await request(app)
          .post(`${personal()}/badges`)
          .set('Authorization', adminToken)
          .send({ entries: [ref] })
          .expect(401);
      } finally {
        await Note.deleteOne({ _id: note._id });
        await AdminAuditEntry.deleteMany({ targetId: note.id });
      }
    });

    test('direct review is read-only, queue shows current content and anonymous reports', async () => {
      const entry = `entries/note/${note.id}`;
      const direct = await adminGet(entry).expect(200);
      expect(direct.body).toMatchObject({
        caseId: null,
        reports: [],
        entry: { title: note.title },
      });
      expect(await Case.exists({ targetId: note._id })).toBeNull();
      await post(body).expect(204);
      await Note.updateOne({ _id: note._id }, { title: 'Edited' });
      await post({ ...body, reason: 'off_topic' }).expect(204);
      const current = await adminGet(entry).expect(200);
      expect(current.body.revision).not.toBe(direct.body.revision);
      const detail = await adminGet(`cases/${current.body.caseId}`).expect(200);
      expect(detail.body).toMatchObject({
        changed: true,
        title: 'Edited',
        countsByReason: { spam: 1, off_topic: 1 },
        reports: [{ current: false, details: 'An ad' }, { current: true }],
      });
      expect(detail.text).not.toContain(reader);
      expect(detail.body.entry).not.toHaveProperty('userId');
      await Note.updateOne({ _id: note._id }, { public: false });
      await adminGet(`cases/${current.body.caseId}`).expect(404);
      await adminGet(entry).expect(404);
      await adminGet('entries/note/bad').expect(400);
    });

    test('review a bookmark with no case without creating an empty case', async () => {
      const bookmark = await Bookmark.create(bookmarkData());
      const result = await adminGet(`entries/bookmark/${bookmark.id}`).expect(
        200
      );
      expect(result.body.entry.location).toBe(LOCATION);
      expect(result.body.caseId).toBeNull();
      expect(await Case.exists({ targetId: bookmark._id })).toBeNull();
    });
  });

  describe('admin bookmark API covers public bookmarks only', () => {
    let publicBookmark;
    let privateBookmark;

    beforeEach(async () => {
      await removeTestData();
      publicBookmark = await Bookmark.create(bookmarkData());
      privateBookmark = await Bookmark.create(
        bookmarkData({ userId: OTHER_ID, public: false })
      );
    });

    it('rejects reading a bookmark by id without the admin role', async () => {
      const response = await request(app)
        .get(`${ADMIN_API}/bookmarks/${privateBookmark._id}`)
        .set('Authorization', userToken);

      expect(response.statusCode).toEqual(HttpStatus.FORBIDDEN);
      expect(response.body.name).toBeUndefined();
    });

    it('returns a public bookmark by id to an admin', async () => {
      const response = await request(app)
        .get(`${ADMIN_API}/bookmarks/${publicBookmark._id}`)
        .set('Authorization', adminToken);

      expect(response.statusCode).toEqual(HttpStatus.OK);
      expect(response.body._id).toEqual(String(publicBookmark._id));
    });

    it('answers 404 to an admin reading a private bookmark', async () => {
      const response = await request(app)
        .get(`${ADMIN_API}/bookmarks/${privateBookmark._id}`)
        .set('Authorization', adminToken);

      expect(response.statusCode).toEqual(HttpStatus.NOT_FOUND);
      expect(response.body.name).toBeUndefined();
    });

    it('lists only public bookmarks without the public parameter', async () => {
      const response = await request(app)
        .get(`${ADMIN_API}/bookmarks`)
        .query({ location: LOCATION })
        .set('Authorization', adminToken);

      expect(response.statusCode).toEqual(HttpStatus.OK);
      expect(response.body.map((bookmark) => bookmark._id)).toEqual([
        String(publicBookmark._id),
      ]);
    });

    it('answers 404 to an admin updating a private bookmark', async () => {
      const update = { ...privateBookmark.toObject(), name: 'changed' };
      const response = await request(app)
        .put(`${ADMIN_API}/bookmarks/${privateBookmark._id}`)
        .set('Authorization', adminToken)
        .send(update);

      expect(response.statusCode).toEqual(HttpStatus.NOT_FOUND);
      const stored = await Bookmark.findById(privateBookmark._id);
      expect(stored.name).toEqual(privateBookmark.name);
    });

    it('deletes by location only the public bookmarks', async () => {
      const response = await request(app)
        .delete(`${ADMIN_API}/bookmarks`)
        .query({ location: LOCATION })
        .set('Authorization', adminToken);

      expect(response.statusCode).toEqual(HttpStatus.NO_CONTENT);
      expect(await Bookmark.findById(publicBookmark._id)).toBeNull();
      expect(await Bookmark.findById(privateBookmark._id)).not.toBeNull();
    });

    it('deletes all bookmarks of a user by userId, private included', async () => {
      const response = await request(app)
        .delete(`${ADMIN_API}/bookmarks`)
        .query({ userId: OTHER_ID })
        .set('Authorization', adminToken);

      expect(response.statusCode).toEqual(HttpStatus.NO_CONTENT);
      expect(await Bookmark.findById(privateBookmark._id)).toBeNull();
    });
  });

  describe('new admin routes require the admin role', () => {
    const id = '5f1d7b3c9d3e2a0017a1b2c3';
    it.each([
      ['get', '/overview'],
      ['get', '/public-entries'],
      ['patch', `/bookmarks/${id}/unpublish`],
      ['patch', `/notes/${id}/unpublish`],
      ['delete', `/notes/${id}`],
      ['delete', `/bookmarks/${id}`],
      ['post', '/moderation/bulk'],
      ['get', '/moderation/cases'],
      ['get', `/moderation/cases/${id}`],
      ['get', `/moderation/entries/note/${id}`],
      ['post', `/moderation/cases/${id}/decision`],
      ['post', `/moderation/entries/note/${id}/decision`],
      ['get', '/audit-log'],
      ['post', `/audit-log/${id}/restore`],
    ])('%s %s answers 403 to a non-admin', async (method, path) => {
      const agent = request(app);
      const response = await agent[method](`${ADMIN_API}${path}`).set(
        'Authorization',
        userToken
      );

      expect(response.statusCode).toEqual(HttpStatus.FORBIDDEN);
    });
  });

  describe('unpublish, delete and restore', () => {
    let publicBookmark;
    let publicNote;
    let privateNote;

    beforeEach(async () => {
      await removeTestData();
      await User.create({
        userId: OWNER_ID,
        profile: { displayName: 'Owner' },
      });
      publicBookmark = await Bookmark.create(
        bookmarkData({ createdAt: new Date('2026-01-01') })
      );
      publicNote = await Note.create(noteData());
      privateNote = await Note.create(noteData({ public: false }));
      await User.create({
        userId: OTHER_ID,
        readLater: [String(publicBookmark._id)],
        history: [String(publicBookmark._id)],
        likes: [String(publicBookmark._id)],
      });
    });

    it('unpublishes a public note and logs it', async () => {
      const response = await request(app)
        .patch(`${ADMIN_API}/notes/${publicNote._id}/unpublish`)
        .set('Authorization', adminToken);

      expect(response.statusCode).toEqual(HttpStatus.OK);
      expect(response.body).toEqual({
        type: 'note',
        id: String(publicNote._id),
      });
      const stored = await Note.findById(publicNote._id);
      expect(stored.public).toBe(false);
      expect(stored.content).toEqual(publicNote.content);
      expect(stored.updatedAt).toEqual(publicNote.updatedAt);

      const log = await AdminAuditEntry.findOne({
        targetId: String(publicNote._id),
      });
      expect(log).toMatchObject({
        action: 'unpublish',
        targetType: 'note',
        ownerId: OWNER_ID,
        summary: { title: publicNote.title },
      });
    });

    it('answers 404 for unpublishing or deleting a private note', async () => {
      const unpublish = await request(app)
        .patch(`${ADMIN_API}/notes/${privateNote._id}/unpublish`)
        .set('Authorization', adminToken);
      const remove = await request(app)
        .delete(`${ADMIN_API}/notes/${privateNote._id}`)
        .set('Authorization', adminToken);

      expect(unpublish.statusCode).toEqual(HttpStatus.NOT_FOUND);
      expect(unpublish.body.title).toBeUndefined();
      expect(remove.statusCode).toEqual(HttpStatus.NOT_FOUND);
      expect(await Note.findById(privateNote._id)).not.toBeNull();
      expect(await AdminAuditEntry.countDocuments({ ownerId: OWNER_ID })).toBe(
        0
      );
    });

    it('deletes a bookmark, cleans other users and restores it with id and dates', async () => {
      const deleteResponse = await request(app)
        .delete(`${ADMIN_API}/bookmarks/${publicBookmark._id}`)
        .set('Authorization', adminToken);
      expect(deleteResponse.statusCode).toEqual(HttpStatus.NO_CONTENT);
      expect(await Bookmark.findById(publicBookmark._id)).toBeNull();

      const other = await User.findOne({ userId: OTHER_ID });
      expect(other.readLater).toEqual([]);
      expect(other.history).toEqual([]);
      expect(other.likes).toEqual([]);

      const log = await request(app)
        .get(`${ADMIN_API}/audit-log`)
        .query({ action: 'delete', type: 'bookmark' })
        .set('Authorization', adminToken);
      const deleteLog = log.body.find(
        (entry) => entry.targetId === String(publicBookmark._id)
      );
      expect(deleteLog.restorable).toBe(true);

      const restoreResponse = await request(app)
        .post(`${ADMIN_API}/audit-log/${deleteLog._id}/restore`)
        .set('Authorization', adminToken);
      expect(restoreResponse.statusCode).toEqual(HttpStatus.CREATED);
      expect(restoreResponse.body.restoredAsPrivate).toBe(false);

      const restored = await Bookmark.findById(publicBookmark._id);
      expect(restored.public).toBe(true);
      expect(restored.createdAt).toEqual(publicBookmark.createdAt);
      expect(restored.updatedAt).toEqual(publicBookmark.updatedAt);
      expect((await User.findOne({ userId: OTHER_ID })).readLater).toEqual([]);

      const again = await request(app)
        .post(`${ADMIN_API}/audit-log/${deleteLog._id}/restore`)
        .set('Authorization', adminToken);
      expect(again.statusCode).toEqual(HttpStatus.CONFLICT);
    });

    it('refuses to restore when the owner saved the URL again', async () => {
      await request(app)
        .delete(`${ADMIN_API}/bookmarks/${publicBookmark._id}`)
        .set('Authorization', adminToken);
      const newer = await Bookmark.create(bookmarkData({ public: false }));
      const deleteLog = await AdminAuditEntry.findOne({
        action: 'delete',
        targetId: String(publicBookmark._id),
      });

      const response = await request(app)
        .post(`${ADMIN_API}/audit-log/${deleteLog._id}/restore`)
        .set('Authorization', adminToken);

      expect(response.statusCode).toEqual(HttpStatus.CONFLICT);
      expect(await Bookmark.findById(publicBookmark._id)).toBeNull();
      expect(await Bookmark.findById(newer._id)).not.toBeNull();
    });

    it('restores as private when another user made the URL public', async () => {
      await Bookmark.updateOne(
        { _id: publicBookmark._id },
        { linkMayBeDead: true }
      );
      await request(app)
        .delete(`${ADMIN_API}/bookmarks/${publicBookmark._id}`)
        .set('Authorization', adminToken);
      await Bookmark.create(bookmarkData({ userId: OTHER_ID }));
      const deleteLog = await AdminAuditEntry.findOne({
        action: 'delete',
        targetId: String(publicBookmark._id),
      });

      const response = await request(app)
        .post(`${ADMIN_API}/audit-log/${deleteLog._id}/restore`)
        .set('Authorization', adminToken);

      expect(response.statusCode).toEqual(HttpStatus.CREATED);
      expect(response.body.restoredAsPrivate).toBe(true);
      const restored = await Bookmark.findById(publicBookmark._id).lean();
      expect(restored.public).toBe(false);
      // its check result is gone, so the badge has nothing to rely on
      expect(restored).not.toHaveProperty('linkMayBeDead');
    });

    it('bulk deletes and reports entries that are gone', async () => {
      const response = await request(app)
        .post(`${ADMIN_API}/moderation/bulk`)
        .set('Authorization', adminToken)
        .send({
          action: 'delete',
          entries: [
            { type: 'bookmark', id: String(publicBookmark._id) },
            { type: 'note', id: String(publicNote._id) },
            { type: 'note', id: String(privateNote._id) },
          ],
        });

      expect(response.statusCode).toEqual(HttpStatus.OK);
      expect(response.body.succeeded).toHaveLength(2);
      expect(response.body.failed).toEqual([
        { type: 'note', id: String(privateNote._id), reason: 'not found' },
      ]);
      expect(await Note.findById(privateNote._id)).not.toBeNull();
    });

    it('rejects a bulk request with more than 100 entries', async () => {
      const response = await request(app)
        .post(`${ADMIN_API}/moderation/bulk`)
        .set('Authorization', adminToken)
        .send({
          action: 'delete',
          entries: Array.from({ length: 101 }, () => ({
            type: 'note',
            id: String(publicNote._id),
          })),
        });

      expect(response.statusCode).toEqual(HttpStatus.BAD_REQUEST);
      expect(await Note.findById(publicNote._id)).not.toBeNull();
    });
  });

  describe('public entries and overview', () => {
    beforeEach(async () => {
      await removeTestData();
      await User.create({
        userId: OWNER_ID,
        profile: { displayName: 'Owner' },
      });
    });

    it('lists only public entries of a user, with the owner name', async () => {
      await Bookmark.create(bookmarkData());
      await Note.create(noteData());
      await Note.create(noteData({ public: false, title: 'secret' }));

      const response = await request(app)
        .get(`${ADMIN_API}/public-entries`)
        .query({ userId: OWNER_ID })
        .set('Authorization', adminToken);

      expect(response.statusCode).toEqual(HttpStatus.OK);
      expect(response.body.map((entry) => entry.type).sort()).toEqual([
        'bookmark',
        'note',
      ]);
      expect(
        response.body.every((entry) => entry.ownerDisplayName === 'Owner')
      ).toBe(true);
      expect(JSON.stringify(response.body)).not.toContain('secret');
    });

    it('rejects an unknown type filter', async () => {
      const response = await request(app)
        .get(`${ADMIN_API}/public-entries`)
        .query({ type: 'snippet' })
        .set('Authorization', adminToken);

      expect(response.statusCode).toEqual(HttpStatus.BAD_REQUEST);
    });

    it('counts private entries only in the private totals', async () => {
      const before = await request(app)
        .get(`${ADMIN_API}/overview`)
        .set('Authorization', adminToken);
      await Note.create(noteData({ public: false, tags: ['admin-it-secret'] }));
      const after = await request(app)
        .get(`${ADMIN_API}/overview`)
        .set('Authorization', adminToken);

      expect(after.statusCode).toEqual(HttpStatus.OK);
      const [b, a] = [before.body.counts.last24h, after.body.counts.last24h];
      expect(a.notes.private).toBe(b.notes.private + 1);
      expect(a.notes.public).toBe(b.notes.public);
      expect(JSON.stringify(after.body)).not.toContain('admin-it-secret');
      expect(
        after.body.mostActiveUsers.some((user) => user.userId === OWNER_ID)
      ).toBe(false);
    });
  });
});
