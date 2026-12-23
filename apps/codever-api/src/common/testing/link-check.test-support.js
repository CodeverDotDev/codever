/*
 * Shared by the link check integration tests: a database of their own, so
 * neither local data nor the worker of a running API gets involved, and a
 * local web server that stands for the whole internet.
 *
 * keycloak-connect and the Terms service must be mocked by the test file,
 * because jest.mock() only works there.
 */
const http = require('http');
const net = require('net');
const mongoose = require('mongoose');

const { checkLink } = require('../outbound/check-link');
const { DAY_MS } = require('../link-check/link-failures');
const LinkCheckWorker = require('../link-check/link-check-worker');

const databaseName = `link_checks_test_${process.pid}_${Date.now()}`;

/** The real app with all its error handlers, but not its database. */
const loadApp = () => {
  const connect = jest.spyOn(mongoose, 'connect').mockResolvedValue();
  const app = require('../../app');
  connect.mockRestore();
  return app;
};

const connectTestDatabase = async () => {
  await mongoose.connect(
    process.env.COPYABLE_TEST_MONGO_URI ||
      'mongodb://mongoadmin:secret@127.0.0.1:27017/?authSource=admin',
    { dbName: databaseName, serverSelectionTimeoutMS: 5000 }
  );
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init())
  );
};

const clearTestDatabase = async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
};

const dropTestDatabase = async () => {
  if (mongoose.connection.name === databaseName) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
};

/**
 * `sites` maps a link to a status, or to [status, redirect target]. Links not
 * listed load. `requests` lists what was requested, and when.
 */
const createInternet = async () => {
  const internet = { sites: {}, unknownHosts: {}, requests: [] };
  const clock = { now: Date.now() };

  // one server for each scheme, so http and https links can differ
  const createSite = async (protocol) => {
    const site = http.createServer((request, response) => {
      const link = `${request.headers.host}${request.url}`;
      internet.requests.push({ link, at: clock.now });
      const [status, target] = [
        internet.sites[`${protocol}//${link}`] || 200,
      ].flat();
      response.writeHead(status, target ? { Location: target } : {}).end();
    });
    await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
    return site;
  };
  const servers = {
    'http:': await createSite('http:'),
    'https:': await createSite('https:'),
  };

  const agentFor = (url) => {
    const agent = new http.Agent();
    agent.protocol = url.protocol;
    agent.createConnection = (_options, callback) => {
      const code = internet.unknownHosts[url.hostname] && 'ENOTFOUND';
      if (code) {
        setImmediate(() => callback(Object.assign(new Error(code), { code })));
        return undefined;
      }
      return net.connect(servers[url.protocol].address().port, '127.0.0.1');
    };
    return agent;
  };

  const lookup = { isWorking: true };
  internet.lookup = lookup;
  internet.clock = clock;
  internet.passDays = (days) => (clock.now += days * DAY_MS);
  internet.createWorker = (options) =>
    new LinkCheckWorker({
      open: (location, callbacks) =>
        checkLink(location, {
          ...callbacks,
          agentFor,
          lookUp: async (host) =>
            lookup.isWorking ? internet.unknownHosts[host] : 'broken',
        }),
      isLookupOk: async () => lookup.isWorking,
      // time passes only here, so nothing really waits
      sleep: async (ms) => {
        clock.now += ms;
        await new Promise((resolve) => setImmediate(resolve));
      },
      now: () => new Date(clock.now),
      ...options,
    });
  internet.runChecks = async () => {
    const worker = internet.createWorker();
    await worker.claimRuns();
    await worker.whenIdle();
  };
  internet.close = () =>
    Promise.all(
      Object.values(servers).map(
        (server) => new Promise((resolve) => server.close(resolve))
      )
    );
  return internet;
};

module.exports = {
  loadApp,
  connectTestDatabase,
  clearTestDatabase,
  dropTestDatabase,
  createInternet,
};
