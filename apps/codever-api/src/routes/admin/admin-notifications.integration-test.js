const app = require('../../app');
const request = require('supertest');
const superagent = require('superagent');

const common = require('../../common/config');
const config = common.config();
const testUtils = require('../../common/testing/test.utils');

const User = require('../../model/user');
const Notification = require('../../model/notification');
const AdminAuditEntry = require('../../model/admin-audit-entry');

const ADMIN_API = '/api/admin/notifications';
const TITLE = 'Notifications integration test';
const UNKNOWN_ID = '507f1f77bcf86cd799439011';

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

const HOUR = 60 * 60 * 1000;
const fromNow = (ms) => new Date(Date.now() + ms);
const input = (overrides) => ({ title: TITLE, text: 'Some **news**', ...overrides });

// The database is also the one used for local development: only touch
// notifications with the title above, and restore the data of the test user.
describe('Notifications API', () => {
  let adminToken;
  let userToken;
  let userId;
  let originalUser;

  const removeNotifications = async () => {
    await Notification.deleteMany({ title: new RegExp(`^${TITLE}`) });
    await AdminAuditEntry.deleteMany({
      targetType: 'notification',
      'summary.title': new RegExp(`^${TITLE}`),
    });
  };
  const setUser = async (data) => {
    await User.collection.deleteMany({ userId });
    if (data) {
      await User.collection.insertOne({ userId, ...data });
    }
  };
  const call = (method, path) => request(app)[method](`${ADMIN_API}${path}`);
  const admin = (method, path = '', body) =>
    call(method, path)
      .set('Authorization', adminToken)
      .send(body);
  const create = async (overrides) =>
    (await admin('post', '', input(overrides)).expect(201)).body;
  const publish = async (overrides) => {
    const { id } = await create(overrides);
    return (await admin('post', `/${id}/publish`).expect(200)).body;
  };
  const shown = async () => {
    const response = await request(app)
      .get(`/api/personal/users/${userId}/notifications`)
      .set('Authorization', userToken)
      .expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    return response.body.items.filter(({ title }) => title.startsWith(TITLE));
  };
  const shownToVisitors = async () => {
    const response = await request(app).get('/api/public/notifications').expect(200);
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    return response.body.items.filter(({ title }) => title.startsWith(TITLE));
  };
  const audited = async (id) =>
    (await AdminAuditEntry.find({ targetId: id }).sort({ createdAt: 1 }).lean()).map(
      ({ action }) => action
    );

  beforeAll(async () => {
    adminToken = await getAdminBearerToken();
    const accessToken = await testUtils.getAccessToken();
    userToken = testUtils.getBearerToken(accessToken);
    userId = testUtils.getTestUserId(accessToken);
    originalUser = await User.collection.findOne({ userId });
  });

  beforeEach(async () => {
    await removeNotifications();
    await setUser({ createdAt: fromNow(-HOUR) });
  });

  afterAll(async () => {
    await removeNotifications();
    await setUser(originalUser);
  });

  it('refuses every admin endpoint without the admin role', async () => {
    const { id } = await create();
    const calls = [
      ['get', ''],
      ['post', ''],
      ['put', `/${id}`],
      ['delete', `/${id}`],
      ['post', `/${id}/publish`],
      ['post', `/${id}/withdraw`],
    ];
    for (const [method, path] of calls) {
      await call(method, path).send(input()).expect(403);
      await call(method, path)
        .set('Authorization', userToken)
        .send(input())
        .expect(403);
    }
    expect((await Notification.findById(id).lean()).publishedAt).toBeUndefined();
    expect(await Notification.countDocuments({ title: TITLE })).toBe(1);
  });

  it('creates, changes, lists and deletes a draft without showing or recording it', async () => {
    const draft = await create();
    expect(draft).toMatchObject({
      title: TITLE,
      audience: 'existing',
      status: 'draft',
      endsAt: null,
    });
    const changed = await admin(
      'put',
      `/${draft.id}`,
      input({ title: `${TITLE} 2`, audience: 'all', endsAt: fromNow(HOUR) })
    ).expect(200);
    expect(changed.body).toMatchObject({ title: `${TITLE} 2`, audience: 'all', status: 'draft' });

    const kept = await admin('put', `/${draft.id}`, input()).expect(200);
    expect(kept.body.audience).toBe('all');

    const newer = await create();
    const { body } = await admin('get', '?limit=2').expect(200);
    expect(body).toMatchObject({ page: 1, limit: 2 });
    expect(body.total).toBeGreaterThanOrEqual(2);
    expect(body.items.map(({ id }) => id)).toEqual([newer.id, draft.id]);

    expect(await shown()).toEqual([]);
    expect(await audited(draft.id)).toEqual([]);
    await admin('delete', `/${draft.id}`).expect(204);
    await admin('delete', `/${draft.id}`).expect(404);
  });

  it('refuses invalid input and unknown or malformed ids', async () => {
    const { id } = await create();
    await admin('post', '', input({ text: ' ' })).expect(400);
    await admin('put', `/${id}`, input({ status: 'published' })).expect(400);
    for (const unknown of [UNKNOWN_ID, 'nonsense']) {
      await admin('put', `/${unknown}`, input()).expect(404);
      await admin('put', `/${unknown}`, input({ text: ' ' })).expect(404);
      await admin('delete', `/${unknown}`).expect(404);
      await admin('post', `/${unknown}/publish`).expect(404);
      await admin('post', `/${unknown}/withdraw`).expect(404);
    }
  });

  it('shows a published notification until it is withdrawn, and records both', async () => {
    const { id, status } = await publish();
    expect(status).toBe('published');
    expect(await shown()).toEqual([{ id, title: TITLE, text: 'Some **news**' }]);
    await admin('post', `/${id}/publish`).expect(409);
    await admin('delete', `/${id}`).expect(409);

    const withdrawn = await admin('post', `/${id}/withdraw`).expect(200);
    expect(withdrawn.body.status).toBe('withdrawn');
    expect(await shown()).toEqual([]);
    await admin('post', `/${id}/withdraw`).expect(409);
    await admin('post', `/${id}/publish`).expect(409);
    await admin('put', `/${id}`, input()).expect(409);
    await admin('delete', `/${id}`).expect(409);

    expect(await audited(id)).toEqual(['publish-notification', 'withdraw-notification']);
    const log = await request(app)
      .get('/api/admin/audit-log?type=notification&action=publish-notification')
      .set('Authorization', adminToken)
      .expect(200);
    const entry = log.body.find(({ targetId }) => targetId === id);
    expect(entry).toMatchObject({ summary: { title: TITLE }, restorable: false });
    expect(entry.adminName).toBeTruthy();
    expect(entry.ownerId).toBeUndefined();
  });

  it('publishes a draft only once when two administrators do it together', async () => {
    const { id } = await create();
    const responses = await Promise.all([
      admin('post', `/${id}/publish`),
      admin('post', `/${id}/publish`),
    ]);
    expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    expect(await audited(id)).toEqual(['publish-notification']);
  });

  it('corrects a published notification, but not its audience or after the end', async () => {
    const { id } = await publish();
    await admin('put', `/${id}`, input({ audience: 'all' })).expect(409);
    await admin('put', `/${id}`, input({ endsAt: fromNow(-HOUR) })).expect(400);
    await admin('put', `/${id}`, input({ text: 'Corrected' })).expect(200);
    expect((await shown())[0].text).toBe('Corrected');
    expect(await audited(id)).toEqual(['publish-notification', 'update-notification']);

    await Notification.updateOne({ _id: id }, { endsAt: fromNow(-1000) });
    expect(await shown()).toEqual([]);
    await admin('put', `/${id}`, input()).expect(409);
    await admin('post', `/${id}/withdraw`).expect(409);
  });

  it("doesn't publish a draft whose end has passed", async () => {
    const { id } = await create({ endsAt: fromNow(-HOUR) });
    await admin('post', `/${id}/publish`).expect(400);
    expect(await shown()).toEqual([]);
  });

  it('shows news for existing users only to accounts older than the publication', async () => {
    const existing = await publish();
    const all = await publish({ title: `${TITLE} for all`, audience: 'all' });
    expect((await shown()).map(({ id }) => id)).toEqual([existing.id, all.id]);

    await setUser({ createdAt: fromNow(HOUR) });
    expect((await shown()).map(({ id }) => id)).toEqual([all.id]);

    await setUser({}); // from before timestamps were added
    expect(await shown()).toHaveLength(2);

    await setUser(null); // the first sign-in hasn't created the data yet
    expect(await shown()).toEqual([]);
  });

  it('shows notifications for visitors only to visitors, until they are withdrawn', async () => {
    await publish();
    await publish({ audience: 'all' });
    await create({ audience: 'visitors' });
    const ended = await publish({ audience: 'visitors' });
    await Notification.updateOne({ _id: ended.id }, { endsAt: fromNow(-1000) });
    const first = await publish({ audience: 'visitors' });
    const second = await publish({ audience: 'visitors' });

    const content = { title: TITLE, text: 'Some **news**' };
    expect(await shownToVisitors()).toEqual([
      { id: first.id, ...content },
      { id: second.id, ...content },
    ]);
    await admin('put', `/${first.id}`, input({ audience: 'all' })).expect(409);
    await admin('post', `/${first.id}/withdraw`).expect(200);
    expect(await shownToVisitors()).toEqual([{ id: second.id, ...content }]);

    // neither older nor newer accounts get them
    for (const createdAt of [fromNow(-HOUR), fromNow(HOUR)]) {
      await setUser({ createdAt });
      expect((await shown()).map(({ id }) => id)).not.toContain(second.id);
    }
  });

  it('hides a dismissed notification, also after a correction', async () => {
    const first = await publish();
    const second = await publish();
    await request(app)
      .patch(`/api/personal/users/${userId}/acknowledge-notification/${first.id}`)
      .set('Authorization', userToken)
      .expect(200);
    await admin('put', `/${first.id}`, input({ text: 'Corrected' })).expect(200);
    expect((await shown()).map(({ id }) => id)).toEqual([second.id]);
  });

  it('answers CORS preflight requests, which carry no token', async () => {
    const paths = ['', `/${UNKNOWN_ID}`, `/${UNKNOWN_ID}/publish`, `/${UNKNOWN_ID}/withdraw`];
    for (const path of paths) {
      await call('options', path)
        .set('Origin', 'http://localhost:4200')
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'authorization')
        .expect(200);
    }
    await request(app)
      .options(`/api/personal/users/${userId}/notifications`)
      .set('Origin', 'http://localhost:4200')
      .expect(200);
    await request(app)
      .options('/api/public/notifications')
      .set('Origin', 'http://localhost:4200')
      .expect(200);
  });

  it("doesn't return notifications without a token or for another user", async () => {
    await request(app).get(`/api/personal/users/${userId}/notifications`).expect(403);
    await request(app)
      .get('/api/personal/users/somebody-else/notifications')
      .set('Authorization', userToken)
      .expect(401);
  });
});
