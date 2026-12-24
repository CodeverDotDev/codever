const dns = require('dns');
const http = require('http');
const net = require('net');

const { checkLink } = require('./check-link');

let server;
let requests;
let bodyClosed;

const routes = new Map(
  Object.entries({
    '/ok': (_request, response) => response.end('fine'),
    '/missing': (_request, response) => response.writeHead(404).end(),
    '/drop': (request) => request.socket.destroy(),
    '/slow': () => {},
    '/loop': (_request, response) =>
      response.writeHead(301, { Location: '/loop#again' }).end(),
    '/bad-redirect': (_request, response) =>
      response.writeHead(301, { Location: 'http://[' }).end(),
    '/to-private': (_request, response) =>
      response.writeHead(301, { Location: 'http://10.1.2.3/' }).end(),
    '/to-port': (_request, response) =>
      response.writeHead(301, { Location: 'http://site.test:8080/' }).end(),
    '/large': (_request, response) => {
      // never ends by itself
      response.writeHead(200);
      const timer = setInterval(() => response.write('x'.repeat(65536)), 1);
      response.on('close', () => {
        clearInterval(timer);
        bodyClosed();
      });
    },
  })
);

beforeAll(async () => {
  server = http.createServer((request, response) => {
    requests.push({
      host: request.headers.host,
      url: request.url,
      method: request.method,
      headers: request.headers,
    });
    const step = /^\/step\/(\d+)$/.exec(request.url);
    if (step) {
      const left = Number(step[1]);
      return left === 0
        ? response.end()
        : response.writeHead(301, { Location: `/step/${left - 1}` }).end();
    }
    const route = routes.get(request.url);
    return typeof route === 'function'
      ? route(request, response)
      : response.writeHead(500).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
});
beforeEach(() => {
  requests = [];
  bodyClosed = () => {};
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(resolve));
});

/** Sends every connection to the test server, whatever the host name. */
const agentFor = () => {
  const agent = new http.Agent();
  agent.createConnection = () =>
    net.connect(server.address().port, '127.0.0.1');
  return agent;
};
const check = (path, options) =>
  checkLink(`http://site.test${path}`, { agentFor, ...options });

test('reports a page that loads, with one ordinary GET', async () => {
  expect(await check('/ok')).toEqual({
    hops: [{ location: 'http://site.test/ok', status: 200 }],
  });
  expect(requests).toHaveLength(1);
  expect(requests[0].method).toBe('GET');
  expect(requests[0].headers['user-agent']).toMatch(
    /^CodeverLinkCheck.*codever\.dev\/link-check/
  );
  expect(requests[0].headers).not.toHaveProperty('cookie');
  expect(requests[0].headers).not.toHaveProperty('referer');
});

test('follows up to 5 redirects', async () => {
  const chain = await check('/step/5');
  expect(chain.hops.map(({ status }) => status)).toEqual([
    301, 301, 301, 301, 301, 200,
  ]);
  expect((await check('/step/6')).stopped.reason).toBe('redirect-loop');
});

test('stops at a loop after the first repetition', async () => {
  expect((await check('/loop')).stopped).toEqual({
    result: 'cant-tell',
    reason: 'redirect-loop',
  });
  expect(requests).toHaveLength(1);
});

test('reports a missing page, a dropped connection and a bad redirect', async () => {
  expect((await check('/missing')).hops[0].status).toBe(404);
  expect((await check('/drop')).error).toBe('ECONNRESET');
  expect((await check('/bad-redirect')).stopped.reason).toBe(
    'unexpected-answer'
  );
});

test('gives up after the timeout', async () => {
  expect((await check('/slow', { timeoutMs: 50 })).error).toBe('ETIMEDOUT');
});

test('closes the connection after the headers of a large page', async () => {
  const closed = new Promise((resolve) => (bodyClosed = resolve));
  expect((await check('/large')).hops[0].status).toBe(200);
  await closed;
});

test('does not follow a redirect to a private address or another port', async () => {
  expect((await check('/to-private')).stopped.result).toBe('internal');
  expect((await check('/to-port')).stopped.reason).toBe('unusual-port');
  expect(requests).toHaveLength(2);
});

test('does not connect to a public name with a private address', async () => {
  jest
    .spyOn(dns, 'lookup')
    .mockImplementation((_host, _options, callback) =>
      callback(null, [{ address: '10.1.2.3', family: 4 }])
    );
  expect(await checkLink('http://intranet.example.com/')).toEqual({
    hops: [],
    error: 'EBLOCKEDADDRESS',
  });
});

describe('limits per domain', () => {
  test('asks before and reports after each step', async () => {
    const beforeRequest = jest.fn().mockResolvedValue(undefined);
    const afterRequest = jest.fn().mockResolvedValue();
    await check('/step/1', { beforeRequest, afterRequest });
    expect(beforeRequest.mock.calls).toEqual([
      ['site.test', 'http://site.test/step/1'],
      ['site.test', 'http://site.test/step/0'],
    ]);
    expect(afterRequest.mock.calls.map(([, { status }]) => status)).toEqual([
      301, 200,
    ]);
  });

  test('makes no request when the domain must not be requested', async () => {
    const chain = await check('/ok', {
      beforeRequest: async () => 'domain-limit',
    });
    expect(chain.stopped).toEqual({
      result: 'cant-tell',
      reason: 'domain-limit',
    });
    expect(requests).toHaveLength(0);
  });
});

describe('unknown host names', () => {
  const failLookup = (code) =>
    jest
      .spyOn(dns, 'lookup')
      .mockImplementation((_host, _options, callback) =>
        callback(Object.assign(new Error(code), { code }))
      );

  test.each(['gone', 'exists', 'unclear'])(
    'reports a domain that is %s',
    async (domain) => {
      failLookup('ENOTFOUND');
      const lookUp = jest.fn().mockResolvedValue(domain);
      expect(await checkLink('http://a.example.com/', { lookUp })).toEqual({
        hops: [],
        domain,
      });
      expect(lookUp).toHaveBeenCalledWith('a.example.com');
    }
  );

  test('a failed lookup never makes a domain gone', async () => {
    failLookup('EAI_AGAIN');
    const lookUp = async () => 'gone';
    expect((await checkLink('http://a.example.com/', { lookUp })).domain).toBe(
      'unclear'
    );
  });

  test('waits while the lookup is broken and goes on afterwards', async () => {
    failLookup('EAI_AGAIN');
    const lookUp = jest
      .fn()
      .mockResolvedValueOnce('broken')
      .mockResolvedValueOnce('exists');
    const waitForLookup = jest.fn().mockResolvedValue(true);
    expect(
      await checkLink('http://a.example.com/', { lookUp, waitForLookup })
    ).toEqual({ hops: [], domain: 'exists' });
    expect(waitForLookup).toHaveBeenCalledTimes(1);
  });

  test('reports a lookup that stays broken', async () => {
    failLookup('ENOTFOUND');
    expect(
      await checkLink('http://a.example.com/', { lookUp: async () => 'broken' })
    ).toEqual({ hops: [], lookupBroken: true });
  });
});
