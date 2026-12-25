jest.mock(
  'keycloak-connect',
  () =>
    class {
      middleware() {
        return (request, response, next) => next();
      }

      // "Bearer <user id>", and "Bearer admin" has the administrator role
      protect(role) {
        return (request, response, next) => {
          const sub = request.headers.authorization?.replace('Bearer ', '');
          if (!sub || (role && sub !== 'admin')) {
            return response.sendStatus(403);
          }
          request.kauth = {
            grant: { access_token: { content: { sub, name: `Name of ${sub}` } } },
          };
          next();
        };
      }
    }
);
jest.mock('../terms-acceptance.service', () => ({
  hasAcceptedCurrent: jest.fn().mockResolvedValue(true),
}));

const request = require('supertest');

const support = require('../../../common/testing/link-check.test-support');
const DomainLimits = require('../../../common/link-check/domain-limits.service');
const {
  recordOutcome,
} = require('../../../common/link-check/link-check-recorder.service');
const app = support.loadApp();
const {
  migrateLinkCheckIndexes,
} = require('../../../../resources/db-migration/mongodb/1798070400000_create-link-check-indexes-DONE');
const mongoose = require('mongoose');
const AdminAuditEntry = require('../../../model/admin-audit-entry');
const Bookmark = require('../../../model/bookmark');
const LinkCheckDomain = require('../../../model/link-check-domain');
const LinkCheckExcludedSites = require('../../../model/link-check-excluded-sites');
const LinkCheckResult = require('../../../model/link-check-result');
const LinkCheckRun = require('../../../model/link-check-run');
const User = require('../../../model/user');

const EDITED_AT = new Date('2026-01-01T00:00:00Z');
const PERSONAL = '/api/personal/users';
const ADMIN = '/api/admin';

let internet;
let server;

beforeAll(async () => {
  await support.connectTestDatabase();
  internet = await support.createInternet();
  // one server on a fixed address; supertest would open a random port for
  // every request, which another program can already use on 127.0.0.1
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
}, 20000);
beforeEach(async () => {
  await support.clearTestDatabase();
  Object.assign(internet, { sites: {}, unknownHosts: {}, requests: [] });
  internet.lookup.isWorking = true;
  internet.clock.now = Date.now();
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await internet.close();
  await support.dropTestDatabase();
});

const createBookmark = async (location, overrides) => {
  const bookmark = new Bookmark({
    name: `Bookmark ${location}`,
    location,
    tags: ['link-check'],
    userId: 'owner',
    public: true,
    createdAt: EDITED_AT,
    updatedAt: EDITED_AT,
    ...overrides,
  });
  return bookmark.save({ timestamps: false });
};
const reload = ({ _id }) => Bookmark.findById(_id).lean();
const resultOf = ({ _id }) => LinkCheckResult.findOne({ bookmarkId: _id }).lean();

const call = (method, path, { as = 'owner', body, query } = {}) => {
  const call = request(server)[method](path).set('Authorization', `Bearer ${as}`);
  return (query ? call.query(query) : call).send(body);
};
const personal = (method, path, options = {}) =>
  call(
    method,
    `${PERSONAL}/${options.user || 'owner'}/link-checks${path}`,
    options
  );
const admin = (method, path, options) =>
  call(method, `${ADMIN}/link-checks${path}`, { as: 'admin', ...options });

const allowNextUserRun = () =>
  LinkCheckRun.updateMany({}, { startedAt: new Date(Date.now() - 2 * 864e5) });
const checkAsUser = async () => {
  await allowNextUserRun();
  expect((await personal('post', '/runs')).status).toBe(202);
  await internet.runChecks();
};
const checkAsAdmin = async (body) => {
  expect((await admin('post', '/runs', { body })).status).toBe(202);
  await internet.runChecks();
};
const listResults = async (query) =>
  (await personal('get', '/results', { query })).body.results;
const requestedLinks = () => internet.requests.map(({ link }) => link);

/** Three failures over two weeks. */
const makeDead = async (location) => {
  const bookmark = await createBookmark(location);
  internet.sites[location] = 404;
  for (const days of [0, 7, 7]) {
    internet.passDays(days);
    await checkAsUser();
  }
  expect((await reload(bookmark)).linkMayBeDead).toBe(true);
  return bookmark;
};

describe('access', () => {
  const ROUTES = [
    ['post', '/runs'],
    ['get', '/runs/latest'],
    ['post', '/runs/latest/stop'],
    ['get', '/results'],
    ['patch', '/results/b1/link'],
    ['post', '/results/b1/dismiss'],
    ['post', '/results/b1/undo'],
    ['put', '/results/b1/exclusion'],
    ['delete', '/results/b1/exclusion'],
    ['get', '/exclusions'],
    ['post', '/excluded-sites'],
    ['delete', '/excluded-sites/example.com'],
  ];

  test.each(ROUTES)('%s %s', async (method, path) => {
    const url = `/api/personal/users/somebody/link-checks${path}`;
    // the browser's preflight request carries no token
    const preflight = await request(server)
      .options(url)
      .set('Origin', 'http://localhost:4200')
      .set('Access-Control-Request-Method', method.toUpperCase());
    expect(preflight.status).toBe(200);

    expect((await request(server)[method](url)).status).toBe(403);
    const asAnother = request(server)[method](url);
    asAnother.set('Authorization', 'Bearer another');
    expect((await asAnother).status).toBe(401);
  });
});

describe('starting, following and stopping a check', () => {
  test('answers 202 and checks only the own public bookmarks', async () => {
    await createBookmark('https://a.org/public');
    await createBookmark('https://b.org/private', { public: false });
    await createBookmark('https://c.org/other', { userId: 'other' });

    const started = await personal('post', '/runs');
    expect(started.status).toBe(202);
    expect(started.body.run).toMatchObject({
      state: 'running',
      total: 1,
      done: 0,
    });
    expect(started.body.run).not.toHaveProperty('bookmarkIds');
    await internet.runChecks();

    expect(requestedLinks()).toEqual(['a.org/public']);
    expect(await LinkCheckResult.countDocuments()).toBe(1);
    const latest = await personal('get', '/runs/latest');
    expect(latest.status).toBe(200);
    expect(latest.body.run).toMatchObject({
      state: 'finished',
      total: 1,
      done: 1,
      counts: { works: 1 },
    });
  });

  test('answers 409 while running and within 24 hours', async () => {
    await createBookmark('https://a.org/');
    await personal('post', '/runs');
    expect((await personal('post', '/runs')).status).toBe(409);
    await internet.runChecks();
    internet.requests = [];

    expect((await personal('post', '/runs')).status).toBe(409);
    const { nextStartAt } = (await personal('get', '/runs/latest')).body;
    expect(+new Date(nextStartAt)).toBeGreaterThan(Date.now() + 23 * 36e5);
    await internet.runChecks();
    expect(internet.requests).toHaveLength(0);

    await allowNextUserRun();
    expect((await personal('get', '/runs/latest')).body.nextStartAt).toBeNull();
    expect((await personal('post', '/runs')).status).toBe(202);
  });

  test('two starts at the same time create one check', async () => {
    const answers = await Promise.all([
      personal('post', '/runs'),
      personal('post', '/runs'),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([202, 409]);
    expect(await LinkCheckRun.countDocuments()).toBe(1);
  });

  test('answers 200 without a check when there was none', async () => {
    const latest = await personal('get', '/runs/latest');
    expect(latest.status).toBe(200);
    expect(latest.body).toEqual({ run: null, nextStartAt: null });
    expect((await personal('post', '/runs/latest/stop')).status).toBe(404);
  });

  test('rejects all routes for another user with 401', async () => {
    const id = new mongoose.Types.ObjectId();
    for (const [method, path] of [
      ['post', '/runs'],
      ['get', '/runs/latest'],
      ['post', '/runs/latest/stop'],
      ['get', '/results'],
      ['patch', `/results/${id}/link`],
      ['post', `/results/${id}/dismiss`],
      ['post', `/results/${id}/undo`],
      ['put', `/results/${id}/exclusion`],
      ['delete', `/results/${id}/exclusion`],
      ['get', '/exclusions'],
      ['post', '/excluded-sites'],
      ['delete', '/excluded-sites/a.org'],
    ]) {
      expect((await personal(method, path, { as: 'other' })).status).toBe(401);
    }
    expect(await LinkCheckRun.countDocuments()).toBe(0);
  });

  test('stopping keeps the results found so far', async () => {
    const first = await createBookmark('https://a.org/1');
    const second = await createBookmark('https://a.org/2');
    await personal('post', '/runs');
    const worker = internet.createWorker({
      // the pause between the two requests
      sleep: async () => {
        await personal('post', '/runs/latest/stop');
      },
    });
    await worker.claimRuns();
    await worker.whenIdle();

    const { run } = (await personal('get', '/runs/latest')).body;
    expect(run.state).toBe('stopped');
    expect((await resultOf(first)).result).toBe('works');
    expect(await resultOf(second)).toBeNull();
    expect(requestedLinks()).toEqual(['a.org/1']);
  });
});

describe('worker', () => {
  test('goes on after a crash, without checking twice', async () => {
    const [first, second] = [
      await createBookmark('https://a.org/'),
      await createBookmark('https://b.org/'),
    ];
    await personal('post', '/runs');
    const run = await LinkCheckRun.findOne();
    // another process recorded the first result and crashed
    await LinkCheckResult.create({
      bookmarkId: first._id,
      userId: 'owner',
      location: first.location,
      result: 'works',
      runId: run._id,
    });
    await LinkCheckRun.updateOne(
      {},
      {
        leaseOwner: 'crashed',
        leaseUntil: new Date(internet.clock.now + 60000),
      }
    );

    await internet.runChecks();
    expect(internet.requests).toHaveLength(0);

    internet.clock.now += 61000;
    await internet.runChecks();
    expect(requestedLinks()).toEqual(['b.org/']);
    expect((await resultOf(second)).result).toBe('works');
    expect((await LinkCheckRun.findOne()).state).toBe('finished');
  });

  test('two workers never share a check', async () => {
    await createBookmark('https://a.org/');
    await personal('post', '/runs');
    const workers = [internet.createWorker(), internet.createWorker()];
    await Promise.all(workers.map((worker) => worker.claimRuns()));
    await Promise.all(workers.map((worker) => worker.whenIdle()));
    expect(internet.requests).toHaveLength(1);
  });

  test('checks more bookmarks than fit into one batch', async () => {
    await Bookmark.insertMany(
      Array.from({ length: 130 }, (_, i) => ({
        name: `Bookmark ${i}`,
        location: `https://site-${i}.org/`,
        userId: 'owner',
        public: true,
      }))
    );
    await checkAsUser();
    expect(internet.requests).toHaveLength(130);
    expect((await LinkCheckRun.findOne()).done).toBe(130);
  });

  test('pauses while the name lookup is broken and records nothing', async () => {
    const bookmark = await createBookmark('https://gone.org/');
    internet.unknownHosts['gone.org'] = 'gone';
    internet.lookup.isWorking = false;
    await personal('post', '/runs');
    const states = [];
    const worker = internet.createWorker({
      sleep: async (ms) => {
        internet.clock.now += ms;
        const { run } = (await personal('get', '/runs/latest')).body;
        states.push(run.state, await LinkCheckResult.countDocuments());
        internet.lookup.isWorking = states.length > 2;
      },
    });
    await worker.claimRuns();
    await worker.whenIdle();

    expect(states.slice(0, 4)).toEqual(['paused', 0, 'paused', 0]);
    expect(await resultOf(bookmark)).toMatchObject({
      result: 'suspect',
      reason: 'domain-gone',
    });
    expect((await LinkCheckRun.findOne()).state).toBe('finished');
  });

  test('a restarted pause keeps its original deadline', async () => {
    await createBookmark('https://a.org/');
    await personal('post', '/runs');
    const deadline = internet.clock.now + 60000;
    await LinkCheckRun.updateOne(
      {},
      {
        state: 'paused',
        lookupDeadline: new Date(deadline),
        leaseUntil: new Date(internet.clock.now - 1),
      }
    );
    internet.lookup.isWorking = false;
    await internet.runChecks();
    expect(requestedLinks()).toEqual([]);
    expect(internet.clock.now).toBe(deadline);
    expect((await LinkCheckRun.findOne()).state).toBe('failed');
  });

  test.each([
    [true, 'finished', ['a.org/']],
    [false, 'failed', []],
  ])(
    'tries once more when restarted after the deadline, lookup works: %s',
    async (isWorking, state, requested) => {
      await createBookmark('https://a.org/');
      await personal('post', '/runs');
      await LinkCheckRun.updateOne(
        {},
        {
          state: 'paused',
          lookupDeadline: new Date(internet.clock.now - 60000),
          leaseUntil: new Date(internet.clock.now - 1),
        }
      );
      internet.lookup.isWorking = isWorking;
      await internet.runChecks();
      expect((await LinkCheckRun.findOne()).state).toBe(state);
      expect(requestedLinks()).toEqual(requested);
    }
  );

  test('a pause during reservation holds the request until recovery', async () => {
    const bookmark = await createBookmark('https://a.org/');
    const worker = internet.createWorker();
    const run = (await LinkCheckRun.create({
      scope: 'user',
      userId: 'owner',
      leaseOwner: worker.id,
    })).toObject();
    const reserve = DomainLimits.reserveRequest;
    let recover;
    const pause = new Promise((resolve) => {
      recover = resolve;
    });
    const spy = jest
      .spyOn(DomainLimits, 'reserveRequest')
      .mockImplementationOnce(async (...args) => {
        const slot = await reserve(...args);
        run.lookupPause = pause;
        return slot;
      });
    const cancel = DomainLimits.cancelRequest;
    const cancelled = jest
      .spyOn(DomainLimits, 'cancelRequest')
      .mockImplementationOnce(async (...args) => {
        await cancel(...args);
        internet.clock.now += 300000;
        delete run.lookupPause;
        recover(true);
      });
    const started = internet.clock.now;
    try {
      await worker.checkBookmark(run, bookmark);
      expect(internet.requests[0].at).toBe(started + 300000);
      expect((await LinkCheckDomain.findById('a.org')).requests).toHaveLength(1);
    } finally {
      spy.mockRestore();
      cancelled.mockRestore();
    }
  });

  test('requests nothing at all while it is paused', async () => {
    await createBookmark('https://gone.org/');
    await createBookmark('https://b.org/1');
    await createBookmark('https://b.org/2');
    internet.unknownHosts['gone.org'] = 'gone';
    internet.lookup.isWorking = false;
    await personal('post', '/runs');
    const startedAt = internet.clock.now;
    const recoversAt = startedAt + 20 * 60000;
    const worker = internet.createWorker({
      sleep: async (ms) => {
        internet.clock.now += ms;
        internet.lookup.isWorking = internet.clock.now >= recoversAt;
        // lets the other links go ahead, if they do
        await new Promise((resolve) => setTimeout(resolve, 50));
      },
    });
    await worker.claimRuns();
    await worker.whenIdle();

    expect(requestedLinks()).toEqual(['b.org/1', 'b.org/2']);
    expect(internet.requests[1].at).toBeGreaterThanOrEqual(recoversAt);
    expect((await LinkCheckRun.findOne()).state).toBe('finished');
  });

  test('fails after an hour of broken lookups, keeping earlier results', async () => {
    const works = await createBookmark('https://a.org/');
    const gone = await createBookmark('https://gone.org/');
    internet.unknownHosts['gone.org'] = 'gone';
    internet.lookup.isWorking = false;
    await checkAsUser();
    expect((await LinkCheckRun.findOne()).state).toBe('failed');
    expect((await resultOf(works)).result).toBe('works');
    expect(await resultOf(gone)).toBeNull();
  });
});

describe('changes while links wait for their turn', () => {
  /** Runs a check of the owner and calls `change` during its first wait. */
  const checkAndChange = async (change) => {
    await personal('post', '/runs');
    let isChanged = false;
    const worker = internet.createWorker({
      sleep: async (ms) => {
        internet.clock.now += ms;
        if (!isChanged) {
          isChanged = true;
          await change();
        }
      },
    });
    await worker.claimRuns();
    await worker.whenIdle();
    expect(isChanged).toBe(true);
    expect((await LinkCheckRun.findOne()).state).toBe('finished');
  };

  test('a link made private, edited or excluded is not requested', async () => {
    await createBookmark('https://a.org/1');
    const unpublished = await createBookmark('https://a.org/2');
    const edited = await createBookmark('https://a.org/3');
    const excluded = await createBookmark('https://a.org/4');
    await createBookmark('https://a.org/5');
    await checkAndChange(async () => {
      await Bookmark.updateOne({ _id: unpublished._id }, { public: false });
      await Bookmark.updateOne({ _id: edited._id }, { location: 'https://x.org' });
      await personal('put', `/results/${excluded._id}/exclusion`);
    });
    expect(requestedLinks()).toEqual(['a.org/1', 'a.org/5']);
  });

  test('no link of a site excluded meanwhile is requested', async () => {
    await createBookmark('https://wiki.a.org/1');
    await createBookmark('https://wiki.a.org/2');
    await createBookmark('https://www.a.org/3');
    await checkAndChange(() =>
      personal('post', '/excluded-sites', { body: { host: 'wiki.a.org' } })
    );
    expect(requestedLinks()).toEqual(['wiki.a.org/1', 'www.a.org/3']);
  });
});

describe('limits per domain', () => {
  const gaps = () =>
    internet.requests
      .slice(1)
      .map(({ at }, index) => at - internet.requests[index].at);

  test('requests of one domain are at least 5 seconds apart, over all checks', async () => {
    for (const host of ['a.org', 'www.a.org', 'docs.a.org']) {
      await createBookmark(`https://${host}/1`);
      await createBookmark(`https://${host}/2`, { userId: 'other' });
    }
    await personal('post', '/runs');
    await personal('post', '/runs', { user: 'other', as: 'other' });
    await internet.runChecks();

    expect(internet.requests).toHaveLength(6);
    expect(Math.min(...gaps())).toBeGreaterThanOrEqual(5000);
  });

  test('stops after 3 refusals in a row for 30 days', async () => {
    for (const number of [1, 2, 3, 4, 5]) {
      const location = `https://host${number}.a.org/`;
      internet.sites[location] = 403;
      await createBookmark(location);
    }
    await checkAsUser();
    expect(internet.requests).toHaveLength(3);
    const reasons = (await LinkCheckResult.find()).map(
      ({ result, reason }) => `${result} ${reason}`
    );
    expect(reasons.sort()).toEqual([
      'cant-tell domain-paused',
      'cant-tell domain-paused',
      'cant-tell refused',
      'cant-tell refused',
      'cant-tell refused',
    ]);

    internet.passDays(29);
    await checkAsUser();
    expect(internet.requests).toHaveLength(3);
    internet.passDays(2);
    await checkAsUser();
    expect(internet.requests).toHaveLength(6);
  });

  test('a single HTTP 429 is enough, an answer in between starts over', async () => {
    internet.sites['https://a.org/1'] = 429;
    await createBookmark('https://a.org/1');
    await createBookmark('https://a.org/2');
    internet.sites['https://b.org/1'] = 403;
    internet.sites['https://b.org/2'] = 403;
    internet.sites['https://b.org/4'] = 403;
    for (const number of [1, 2, 3, 4, 5]) {
      await createBookmark(`https://b.org/${number}`);
    }
    await checkAsUser();
    expect(requestedLinks().filter((link) => /^a/.test(link))).toHaveLength(1);
    expect(requestedLinks().filter((link) => /^b/.test(link))).toHaveLength(5);
  });

  test('allows 300 requests within 24 hours, then the oldest go first', async () => {
    const [first, second] = [
      await createBookmark('https://a.org/1'),
      await createBookmark('https://a.org/2'),
    ];
    const now = internet.clock.now;
    await LinkCheckDomain.create({
      _id: 'a.org',
      nextRequestAt: new Date(now),
      requests: Array.from({ length: 299 }, () => new Date(now - 1000)),
    });
    await checkAsUser();
    expect(requestedLinks()).toEqual(['a.org/1']);
    expect(await resultOf(second)).toMatchObject({
      result: 'cant-tell',
      reason: 'domain-limit',
    });

    internet.passDays(1);
    internet.requests = [];
    await checkAsUser();
    expect(requestedLinks()).toEqual(['a.org/2', 'a.org/1']);
    expect((await resultOf(first)).result).toBe('works');
  });
});

describe('dead links', () => {
  test('need three failures over two weeks, and recover', async () => {
    const bookmark = await makeDead('https://a.org/x');
    expect((await resultOf(bookmark)).result).toBe('dead');
    expect((await reload(bookmark)).updatedAt).toEqual(EDITED_AT);
    const publicBookmark = await request(server).get(
      `/api/public/bookmarks/${bookmark._id}`
    );
    expect(publicBookmark.body.linkMayBeDead).toBe(true);

    internet.sites = {};
    await checkAsUser();
    expect((await resultOf(bookmark)).result).toBe('works');
    expect(await reload(bookmark)).not.toHaveProperty('linkMayBeDead');
  });

  test('a host known only in a company never becomes dead', async () => {
    const bookmark = await createBookmark('https://wiki.example.com/');
    internet.unknownHosts['wiki.example.com'] = 'exists';
    for (let week = 0; week < 4; week++) {
      await checkAsUser();
      internet.passDays(7);
    }
    expect(await resultOf(bookmark)).toMatchObject({
      result: 'cant-tell',
      reason: 'host-unknown',
    });
  });

  test('saving another link removes badge, result and exclusion', async () => {
    const bookmark = await makeDead('https://a.org/x');
    const response = await call(
      'put',
      `${PERSONAL}/owner/bookmarks/${bookmark._id}`,
      {
        body: {
          ...bookmark.toObject(),
          linkMayBeDead: true,
          location: 'https://a.org/y',
        },
      }
    );
    expect(response.status).toBe(200);
    expect(response.body).not.toHaveProperty('linkMayBeDead');
    expect(await reload(bookmark)).not.toHaveProperty('linkMayBeDead');
    expect(await resultOf(bookmark)).toBeNull();
  });

  test('saving the same link keeps the badge', async () => {
    const bookmark = await makeDead('https://a.org/x');
    await call('put', `${PERSONAL}/owner/bookmarks/${bookmark._id}`, {
      body: { ...bookmark.toObject(), name: 'New name' },
    });
    expect(await reload(bookmark)).toMatchObject({
      name: 'New name',
      linkMayBeDead: true,
    });
  });

  test('an administrator changing the link removes the badge', async () => {
    const bookmark = await makeDead('https://a.org/x');
    const response = await call('put', `${ADMIN}/bookmarks/${bookmark._id}`, {
      as: 'admin',
      body: { ...bookmark.toObject(), location: 'https://a.org/y' },
    });
    expect(response.status).toBe(200);
    expect(await reload(bookmark)).not.toHaveProperty('linkMayBeDead');
  });

  test.each(['owner', 'admin'])(
    'making the bookmark private as %s removes badge and result',
    async (who) => {
      const bookmark = await makeDead('https://a.org/x');
      if (who === 'owner') {
        await call('put', `${PERSONAL}/owner/bookmarks/${bookmark._id}`, {
          body: { ...bookmark.toObject(), public: false },
        });
      } else {
        await call('patch', `${ADMIN}/bookmarks/${bookmark._id}/unpublish`, {
          as: 'admin',
        });
      }
      const stored = await reload(bookmark);
      expect(stored.public).toBe(false);
      expect(stored).not.toHaveProperty('linkMayBeDead');
      expect(await listResults()).toEqual([]);
    }
  );
});

describe('moved links', () => {
  const OLD = 'http://a.org/page';
  const NEW = 'https://www.a.org/page/';

  beforeEach(() => {
    internet.sites['http://a.org/page'] = [301, NEW];
  });

  test('a same-address move is updated, keeps the date, and can be undone', async () => {
    const bookmark = await createBookmark(`${OLD}#top`);
    await checkAsUser();
    expect(await reload(bookmark)).toMatchObject({
      location: `${NEW}#top`,
      updatedAt: EDITED_AT,
    });
    expect(await listResults({ group: 'updated' })).toMatchObject([
      {
        location: `${NEW}#top`,
        previousLocation: `${OLD}#top`,
        result: 'moved-same-address',
      },
    ]);

    const undo = await personal('post', `/results/${bookmark._id}/undo`);
    expect(undo.status).toBe(200);
    expect(undo.body.location).toBe(`${OLD}#top`);
    expect((await reload(bookmark)).updatedAt).toEqual(EDITED_AT);

    await checkAsUser();
    expect((await reload(bookmark)).location).toBe(`${OLD}#top`);
    expect(await listResults({ group: 'suggestions' })).toEqual([]);
    expect(
      (await personal('post', `/results/${bookmark._id}/undo`)).status
    ).toBe(409);
  });

  test('is only suggested when the owner already has the new link', async () => {
    const bookmark = await createBookmark(OLD);
    await createBookmark(NEW, { public: false });
    await checkAsUser();
    expect((await reload(bookmark)).location).toBe(OLD);
    expect(await listResults({ group: 'suggestions' })).toMatchObject([
      { location: OLD, newLocation: NEW, clash: 'own' },
    ]);
    const accept = await personal('patch', `/results/${bookmark._id}/link`, {
      body: { location: NEW },
    });
    expect(accept.status).toBe(409);
  });

  test('is only suggested when a public bookmark has the new link', async () => {
    const bookmark = await createBookmark(OLD);
    await createBookmark(NEW, { userId: 'other' });
    await checkAsUser();
    expect((await reload(bookmark)).location).toBe(OLD);
    expect((await resultOf(bookmark)).clash).toBe('public');
  });

  test("another user's private bookmark is no clash", async () => {
    const bookmark = await createBookmark(OLD);
    await createBookmark(NEW, { userId: 'other', public: false });
    await checkAsUser();
    expect((await reload(bookmark)).location).toBe(NEW);
  });

  test('nothing is updated when the link was edited during the check', async () => {
    const bookmark = await createBookmark(OLD);
    await personal('post', '/runs');
    const worker = internet.createWorker();
    const { open } = worker;
    worker.open = async (...options) => {
      const chain = await open(...options);
      await Bookmark.updateOne({ _id: bookmark._id }, { location: 'https://x.org' });
      return chain;
    };
    await worker.claimRuns();
    await worker.whenIdle();
    expect((await reload(bookmark)).location).toBe('https://x.org');
    expect(await resultOf(bookmark)).toBeNull();
  });

  test('overlapping owner and admin repairs preserve the winning undo', async () => {
    const bookmark = await createBookmark(OLD);
    const ownerRun = await LinkCheckRun.create({
      scope: 'user',
      userId: 'owner',
    });
    const adminRun = await LinkCheckRun.create({
      scope: 'all',
      startedBy: { id: 'admin', name: 'Admin' },
    });
    const move = {
      result: 'moved-same-address',
      reason: 'permanent-redirect',
      newLocation: NEW,
    };
    const create = AdminAuditEntry.create.bind(AdminAuditEntry);
    const spy = jest
      .spyOn(AdminAuditEntry, 'create')
      .mockImplementationOnce(async (entry) => {
        await recordOutcome(ownerRun, bookmark, move);
        return create(entry);
      });
    try {
      await recordOutcome(adminRun, bookmark, move);
    } finally {
      spy.mockRestore();
    }
    expect((await reload(bookmark)).location).toBe(NEW);
    expect(await resultOf(bookmark)).toMatchObject({ previousLocation: OLD });
    expect(await AdminAuditEntry.countDocuments({ action: 'update-link' }))
      .toBe(1);
    const undo = await personal('post', `/results/${bookmark._id}/undo`);
    expect(undo.status).toBe(200);
    expect((await reload(bookmark)).location).toBe(OLD);
  });

  test('a link edited while its result is stored gets a new result', async () => {
    const bookmark = await createBookmark('https://old.org/');
    await personal('post', '/runs');
    const update = LinkCheckResult.updateOne.bind(LinkCheckResult);
    const spy = jest
      .spyOn(LinkCheckResult, 'updateOne')
      .mockImplementationOnce(async (...args) => {
        await Bookmark.updateOne(
          { _id: bookmark._id },
          { location: 'https://new.org/' }
        );
        return update(...args);
      });
    await internet.runChecks();
    spy.mockRestore();
    expect((await resultOf(bookmark)).location).toBe('https://old.org/');

    await checkAsUser();
    expect(await resultOf(bookmark)).toMatchObject({
      location: 'https://new.org/',
      result: 'works',
    });
  });

  test('nothing about an old link applies to the new one', async () => {
    const bookmark = await createBookmark('https://new.org/');
    internet.sites['https://new.org/'] = 404;
    await LinkCheckResult.create({
      bookmarkId: bookmark._id,
      userId: 'owner',
      location: 'https://old.org/',
      previousLocation: 'https://older.org/',
      failures: [new Date('2026-01-01'), new Date('2026-01-10')],
      excluded: true,
    });
    await checkAsUser();
    const result = await resultOf(bookmark);
    expect(result).toMatchObject({
      location: 'https://new.org/',
      result: 'suspect',
    });
    expect(result.failures).toHaveLength(1);
    expect(result).not.toHaveProperty('excluded');
    expect(result).not.toHaveProperty('previousLocation');
    expect(await listResults({ group: 'suspect' })).toHaveLength(1);
  });

  test('a repair by a running check is left alone', async () => {
    const bookmark = await createBookmark(OLD);
    const adminRun = await LinkCheckRun.create({ scope: 'all' });
    const ownerRun = await LinkCheckRun.create({
      scope: 'user',
      userId: 'owner',
    });
    await LinkCheckResult.create({
      bookmarkId: bookmark._id,
      userId: 'owner',
      location: NEW,
      previousLocation: OLD,
      repairRunId: adminRun._id,
    });
    await recordOutcome(ownerRun, bookmark, {
      result: 'works',
      reason: 'loads',
    });
    expect(await resultOf(bookmark)).toMatchObject({
      location: NEW,
      previousLocation: OLD,
      repairRunId: adminRun._id,
    });
  });

  test('a stopped repair does not block a later check', async () => {
    const bookmark = await createBookmark(OLD);
    const stopped = await LinkCheckRun.create({
      scope: 'all',
      active: false,
      state: 'stopped',
    });
    await LinkCheckResult.create({
      bookmarkId: bookmark._id,
      userId: 'owner',
      location: NEW,
      previousLocation: OLD,
      repairRunId: stopped._id,
    });
    await checkAsUser();
    expect((await reload(bookmark)).location).toBe(NEW);
    expect(await resultOf(bookmark)).toMatchObject({ previousLocation: OLD });
  });

  test('undo returns only after bookmark and site exclusions are lifted', async () => {
    const bookmark = await createBookmark(OLD);
    await checkAsAdmin();
    const path = `/results/${bookmark._id}`;
    await personal('put', `${path}/exclusion`);
    expect(await listResults()).toEqual([]);
    expect((await personal('post', `${path}/undo`)).status).toBe(409);
    await personal('post', '/excluded-sites', { body: { host: 'a.org' } });
    await personal('delete', `${path}/exclusion`);
    expect(await listResults({ group: 'updated' })).toEqual([]);
    expect((await personal('post', `${path}/undo`)).status).toBe(409);
    await personal('delete', '/excluded-sites/a.org');
    expect(await listResults({ group: 'updated' })).toMatchObject([
      { previousLocation: OLD, location: NEW },
    ]);
    expect((await personal('post', `${path}/undo`)).status).toBe(200);
    expect((await reload(bookmark)).location).toBe(OLD);
  });

  test('a crash right after the update loses neither undo nor log', async () => {
    const bookmark = await createBookmark(OLD);
    await admin('post', '/runs');
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const update = LinkCheckResult.updateOne.bind(LinkCheckResult);
    const crash = jest
      .spyOn(LinkCheckResult, 'updateOne')
      .mockImplementationOnce(update)
      .mockRejectedValueOnce(new Error('crash'));
    await internet.runChecks();
    crash.mockRestore();
    log.mockRestore();

    expect((await reload(bookmark)).location).toBe(NEW);
    expect((await LinkCheckRun.findOne()).state).toBe('running');
    const logged = await AdminAuditEntry.find({ action: 'update-link' }).lean();
    expect(logged.map(({ summary }) => summary.previousLocation)).toEqual([OLD]);

    const undone = await personal('post', `/results/${bookmark._id}/undo`);
    expect(undone.status).toBe(200);
    expect((await reload(bookmark)).location).toBe(OLD);
  });

  test('an update that fails leaves nothing in the log', async () => {
    const bookmark = await createBookmark(OLD);
    await admin('post', '/runs');
    const edit = jest
      .spyOn(AdminAuditEntry, 'create')
      .mockImplementationOnce(async (entry) => {
        await Bookmark.updateOne(
          { _id: bookmark._id },
          { location: 'https://x.org' }
        );
        return new AdminAuditEntry(entry).save();
      });
    await internet.runChecks();
    edit.mockRestore();
    expect((await reload(bookmark)).location).toBe('https://x.org');
    expect(await resultOf(bookmark)).toBeNull();
    expect(await AdminAuditEntry.countDocuments()).toBe(0);
  });

  test('a different address is suggested, accepted and undone', async () => {
    internet.sites['https://a.org/old'] = [308, 'https://b.org/new'];
    const bookmark = await createBookmark('https://a.org/old', {
      youtubeVideoId: 'abc',
    });
    await checkAsUser();
    expect((await reload(bookmark)).location).toBe('https://a.org/old');
    expect(await listResults({ result: 'moved-different-address' })).toHaveLength(1);

    const accept = await personal('patch', `/results/${bookmark._id}/link`, {
      body: { location: 'https://b.org/new' },
    });
    expect(accept.status).toBe(200);
    const accepted = await reload(bookmark);
    expect(accepted.location).toBe('https://b.org/new');
    expect(accepted.updatedAt).not.toEqual(EDITED_AT);
    expect(accepted).not.toHaveProperty('youtubeVideoId');
    expect(await listResults({ group: 'updated' })).toHaveLength(1);

    await personal('post', `/results/${bookmark._id}/undo`);
    expect((await reload(bookmark)).location).toBe('https://a.org/old');
  });

  test('a dismissed link is not suggested again', async () => {
    internet.sites['https://a.org/old'] = [301, 'https://b.org/new'];
    const bookmark = await createBookmark('https://a.org/old');
    await checkAsUser();
    const dismiss = () => personal('post', `/results/${bookmark._id}/dismiss`);
    expect((await dismiss()).status).toBe(204);
    expect((await dismiss()).status).toBe(204);
    await personal('put', `/results/${bookmark._id}/exclusion`);
    await personal('delete', `/results/${bookmark._id}/exclusion`);
    await checkAsUser();
    expect(await listResults({ group: 'suggestions' })).toEqual([]);
    // checked again, but nothing to do about it
    expect(await listResults({})).toHaveLength(1);
    expect(await listResults({ group: 'unclear' })).toEqual([]);
  });

  test('undo answers 409 when the previous link clashes or the link changed', async () => {
    const bookmark = await createBookmark(OLD);
    await checkAsUser();
    const undo = () => personal('post', `/results/${bookmark._id}/undo`);
    const other = await createBookmark(OLD);
    expect((await undo()).status).toBe(409);
    await Bookmark.deleteOne({ _id: other._id });
    await Bookmark.updateOne({ _id: bookmark._id }, { location: 'https://x.org' });
    expect((await undo()).status).toBe(409);
    expect((await reload(bookmark)).location).toBe('https://x.org');
  });
});

describe('results', () => {
  test('are paginated, filtered, and rejected for unknown filters', async () => {
    internet.sites['https://a.org/2'] = 404;
    for (const number of [1, 2, 3]) {
      await createBookmark(`https://a.org/${number}`);
    }
    await checkAsUser();
    const page = await personal('get', '/results', {
      query: { page: 2, limit: 2 },
    });
    expect(page.body.total).toBe(3);
    expect(page.body.results).toHaveLength(1);
    expect(await listResults({ result: 'suspect' })).toMatchObject([
      { location: 'https://a.org/2', reason: 'page-gone' },
    ]);
    // links that work are in no group
    expect(await listResults({ group: 'unclear' })).toHaveLength(0);
    for (const query of [{ result: 'broken' }, { group: 'broken' }]) {
      const { status } = await personal('get', '/results', { query });
      expect(status).toBe(400);
    }
  });

  test('group links that could not be judged, without those that work', async () => {
    internet.sites['https://b.org/'] = 403;
    await createBookmark('https://a.org/');
    await createBookmark('https://b.org/');
    await createBookmark('http://wiki/start');
    await checkAsUser();
    const unclear = await listResults({ group: 'unclear' });
    expect(unclear.map(({ result }) => result).sort()).toEqual([
      'cant-tell',
      'internal',
    ]);
  });

  test("answer 404 for another user's, private and unknown bookmarks", async () => {
    const other = await createBookmark('https://a.org/', { userId: 'other' });
    const hidden = await createBookmark('https://b.org/', { public: false });
    for (const id of [other._id, hidden._id, new mongoose.Types.ObjectId(), 'x']) {
      for (const [method, action, body] of [
        ['patch', 'link', { location: 'https://c.org/' }],
        ['post', 'dismiss'],
        ['post', 'undo'],
        ['put', 'exclusion'],
        ['delete', 'exclusion'],
      ]) {
        const { status } = await personal(method, `/results/${id}/${action}`, {
          body,
        });
        expect(status).toBe(404);
      }
    }
    expect((await reload(other)).location).toBe('https://a.org/');
  });

  test('replacing needs an http or https link', async () => {
    const bookmark = await createBookmark('https://a.org/');
    for (const location of ['ftp://a.org', 'javascript:alert(1)', '', 5]) {
      const { status } = await personal(
        'patch',
        `/results/${bookmark._id}/link`,
        { body: { location } }
      );
      expect(status).toBe(400);
    }
  });
});

describe('exclusions', () => {
  test('a bookmark is excluded until its link changes', async () => {
    const bookmark = await makeDead('https://a.org/x');
    const exclusion = `/results/${bookmark._id}/exclusion`;
    expect((await personal('put', exclusion)).status).toBe(204);
    expect(await reload(bookmark)).not.toHaveProperty('linkMayBeDead');
    expect(await listResults()).toEqual([]);
    expect((await personal('get', '/exclusions')).body).toMatchObject({
      sites: [],
      bookmarks: [{ bookmarkId: String(bookmark._id) }],
    });

    internet.requests = [];
    await checkAsUser();
    await checkAsAdmin();
    expect(internet.requests).toHaveLength(0);

    await call('put', `${PERSONAL}/owner/bookmarks/${bookmark._id}`, {
      body: { ...bookmark.toObject(), location: 'https://a.org/y' },
    });
    await checkAsUser();
    expect(requestedLinks()).toEqual(['a.org/y']);
  });

  test('a site is excluded with its subdomains, for its owner only', async () => {
    const dead = await makeDead('https://wiki.a.org/x');
    await createBookmark('https://a.org/');
    await createBookmark('https://nota.org/');
    await createBookmark('https://a.org/other', { userId: 'other' });
    const excluded = await personal('post', '/excluded-sites', {
      body: { host: ' A.org ' },
    });
    expect(excluded.body).toEqual({ host: 'a.org' });
    expect(await reload(dead)).not.toHaveProperty('linkMayBeDead');
    expect(await listResults()).toEqual([]);

    internet.requests = [];
    await checkAsUser();
    expect(requestedLinks()).toEqual(['nota.org/']);
    internet.requests = [];
    await checkAsAdmin();
    expect(requestedLinks().sort()).toEqual(['a.org/other', 'nota.org/']);

    // a redirect doesn't lead there either
    internet.requests = [];
    internet.sites['https://nota.org/'] = [301, 'https://wiki.a.org/y'];
    internet.passDays(1);
    await checkAsUser();
    expect(requestedLinks()).toEqual(['nota.org/']);
    expect(await listResults({ group: 'unclear' })).toMatchObject([
      { result: 'cant-tell', reason: 'excluded-site' },
    ]);

    expect(
      (await personal('delete', '/excluded-sites/a.org')).status
    ).toBe(204);
    expect((await personal('get', '/exclusions')).body.sites).toEqual([]);
  });

  test.each(['', 'https://a.org', 'a.org/x', 'a b.org', 'a..org', 'a.org:80', 7])(
    'rejects the host name "%s"',
    async (host) => {
      const { status } = await personal('post', '/excluded-sites', {
        body: { host },
      });
      expect(status).toBe(400);
      expect(await LinkCheckExcludedSites.countDocuments()).toBe(0);
    }
  );
});

describe('administrators', () => {
  test('all routes answer 403 without the role', async () => {
    for (const [method, path] of [
      ['post', '/runs'],
      ['get', '/runs/latest'],
      ['post', '/runs/latest/stop'],
      ['get', '/results'],
    ]) {
      expect((await admin(method, path, { as: 'owner' })).status).toBe(403);
      expect(
        (await request(server)[method](`${ADMIN}/link-checks${path}`)).status
      ).toBe(403);
    }
    expect(await LinkCheckRun.countDocuments()).toBe(0);
  });

  test('check public bookmarks of all users, one check at a time', async () => {
    await createBookmark('https://a.org/');
    await createBookmark('https://b.org/', { userId: 'other' });
    await createBookmark('https://c.org/', { public: false });
    expect((await admin('get', '/runs/latest')).body).toEqual({
      run: null,
      hasFinishedRun: false,
    });
    expect((await admin('post', '/runs')).status).toBe(202);
    expect((await admin('post', '/runs')).status).toBe(409);
    await internet.runChecks();
    expect(requestedLinks().sort()).toEqual(['a.org/', 'b.org/']);
    expect((await admin('get', '/runs/latest')).body).toMatchObject({
      run: { state: 'finished', total: 2 },
      hasFinishedRun: true,
    });

    const { body } = await admin('get', '/results');
    expect(body.total).toBe(2);
    await Bookmark.updateOne({ userId: 'other' }, { public: false });
    expect((await admin('get', '/results')).body.results).toMatchObject([
      { location: 'https://a.org/', ownerId: 'owner', result: 'works' },
    ]);
    expect(
      (await admin('get', '/results', { query: { result: 'x' } })).status
    ).toBe(400);
    expect(
      (await admin('post', '/runs', { body: { reportOnly: 'yes' } })).status
    ).toBe(400);
  });

  test('an update in another user\'s bookmark is logged with both links', async () => {
    internet.sites['http://a.org/'] = [301, 'https://a.org/'];
    const bookmark = await createBookmark('http://a.org/');
    await checkAsAdmin();
    expect((await reload(bookmark)).location).toBe('https://a.org/');
    const log = await call('get', `${ADMIN}/audit-log`, {
      as: 'admin',
      query: { action: 'update-link' },
    });
    expect(log.body).toMatchObject([
      {
        action: 'update-link',
        targetType: 'bookmark',
        targetId: String(bookmark._id),
        ownerId: 'owner',
        adminId: 'admin',
        adminName: 'Name of admin',
        summary: {
          title: bookmark.name,
          location: 'https://a.org/',
          previousLocation: 'http://a.org/',
        },
      },
    ]);
  });

  test("a user's own check is not logged and not in the results", async () => {
    internet.sites['http://a.org/'] = [301, 'https://a.org/'];
    await createBookmark('http://a.org/');
    await checkAsUser();
    expect(await AdminAuditEntry.countDocuments()).toBe(0);
    expect((await admin('get', '/results')).body.results).toEqual([]);

    await checkAsAdmin();
    internet.sites = { 'https://a.org/': 404 };
    await checkAsUser();
    expect((await admin('get', '/results')).body.results).toMatchObject([
      { result: 'works' },
    ]);
  });

  test('report-only changes no bookmark, and owners can accept', async () => {
    internet.sites['http://a.org/'] = [301, 'https://a.org/'];
    const moved = await createBookmark('http://a.org/');
    const dead = await makeDead('https://b.org/x');
    await Bookmark.updateMany({}, { $unset: { linkMayBeDead: 1 } }, { timestamps: false });
    await LinkCheckResult.deleteOne({ bookmarkId: moved._id });
    await Bookmark.updateOne({ _id: moved._id }, { location: 'http://a.org/' }, { timestamps: false });
    const before = await Bookmark.find().lean();

    await checkAsAdmin({ reportOnly: true });

    expect(await Bookmark.find().lean()).toEqual(before);
    expect(await AdminAuditEntry.countDocuments()).toBe(0);
    expect((await resultOf(dead)).result).toBe('dead');
    const { results } = (
      await admin('get', '/results', { query: { result: 'moved-same-address' } })
    ).body;
    expect(results).toMatchObject([
      { location: 'http://a.org/', newLocation: 'https://a.org/', clash: false },
    ]);
    const accept = await personal('patch', `/results/${moved._id}/link`, {
      body: { location: 'https://a.org/' },
    });
    expect(accept.status).toBe(200);
  });

  test('a clash with a private bookmark is not named', async () => {
    internet.sites['http://a.org/'] = [301, 'https://a.org/'];
    await createBookmark('http://a.org/');
    await createBookmark('https://a.org/', { public: false, name: 'Secret' });
    await checkAsAdmin();
    const { body } = await admin('get', '/results');
    expect(body.results).toMatchObject([{ clash: true }]);
    expect(JSON.stringify(body)).not.toMatch(/Secret|own"/);
  });

  test('see the domains that refused', async () => {
    internet.sites['https://a.org/'] = 403;
    await createBookmark('https://a.org/');
    await checkAsAdmin();
    const { run } = (await admin('get', '/runs/latest')).body;
    expect(run.refusedDomains).toEqual(['a.org']);
  });
});

describe('check data ends with the bookmark', () => {
  let bookmark;
  beforeEach(async () => {
    bookmark = await createBookmark('https://a.org/');
    await checkAsUser();
    expect(await LinkCheckResult.countDocuments()).toBe(1);
  });

  test.each([
    ['its owner', (id) => ['delete', `${PERSONAL}/owner/bookmarks/${id}`]],
    [
      'its owner, by link',
      () => ['delete', `${PERSONAL}/owner/bookmarks?location=https://a.org/`],
    ],
    [
      'an administrator',
      (id) => ['delete', `${ADMIN}/bookmarks/${id}`, { as: 'admin' }],
    ],
    [
      'an administrator, by link',
      () => [
        'delete',
        `${ADMIN}/bookmarks?location=https://a.org/`,
        { as: 'admin' },
      ],
    ],
    [
      'an administrator, by user',
      () => ['delete', `${ADMIN}/bookmarks?userId=owner`, { as: 'admin' }],
    ],
  ])('when it is deleted by %s', async (_who, toCall) => {
    const { status } = await call(...toCall(bookmark._id));
    expect(status).toBe(204);
    expect(await Bookmark.countDocuments()).toBe(0);
    expect(await LinkCheckResult.countDocuments()).toBe(0);
  });

  test('when private bookmarks are deleted by tag', async () => {
    // written directly, so the result is still there
    await Bookmark.updateOne({ _id: bookmark._id }, { public: false });
    const { status } = await call(
      'delete',
      `${PERSONAL}/owner/bookmarks?tag=link-check&type=private`
    );
    expect(status).toBe(200);
    expect(await LinkCheckResult.countDocuments()).toBe(0);
  });

  test('when the user is deleted', async () => {
    await User.create({ userId: 'owner', profile: { displayName: 'Owner' } });
    await personal('post', '/excluded-sites', { body: { host: 'b.org' } });
    await Bookmark.updateOne({}, { linkMayBeDead: true });
    const { status } = await call('delete', `${PERSONAL}/owner`);
    expect(status).toBe(204);
    for (const model of [LinkCheckResult, LinkCheckRun, LinkCheckExcludedSites]) {
      expect(await model.countDocuments()).toBe(0);
    }
    expect(await reload(bookmark)).not.toHaveProperty('linkMayBeDead');
  });
});

test('the migration creates the indexes of the models, repeatedly', async () => {
  const indexNames = async () =>
    Promise.all(
      [LinkCheckResult, LinkCheckRun, LinkCheckExcludedSites].map(async (model) =>
        (await model.collection.indexes()).map(({ name }) => name).sort()
      )
    );
  const fromModels = await indexNames();
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  await migrateLinkCheckIndexes(mongoose.connection.db);
  await migrateLinkCheckIndexes(mongoose.connection.db);
  log.mockRestore();
  expect(await indexNames()).toEqual(fromModels);
});
