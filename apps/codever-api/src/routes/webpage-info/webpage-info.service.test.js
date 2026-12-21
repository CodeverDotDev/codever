jest.mock('superagent');

const request = require('superagent');

const ValidationError = require('../../error/validation.error');
const { BLOCKED_ADDRESS } = require('../../common/outbound/public-url.guard');
const WebpageInfoService = require('./webpage-info.service');

/** Stubs superagent.get with chainable requests answered in order. */
function stubResponses(...outcomes) {
  const requestedUrls = [];
  request.get.mockImplementation((url) => {
    requestedUrls.push(url);
    const outcome = outcomes.shift();
    const chain = {
      agent: () => chain,
      redirects: jest.fn(() => chain),
      ok: () => chain,
      timeout: () => chain,
      maxResponseSize: () => chain,
      then: (resolve, reject) =>
        outcome instanceof Error
          ? Promise.reject(outcome).then(resolve, reject)
          : Promise.resolve(outcome).then(resolve, reject),
    };
    return chain;
  });
  return requestedUrls;
}

function page(html) {
  return { status: 200, statusCode: 200, headers: {}, text: html };
}

function redirectTo(location) {
  return { status: 302, statusCode: 302, headers: { location } };
}

describe('WebpageInfoService.getScrapedDataForLocation', () => {
  afterEach(() => jest.resetAllMocks());

  it('returns the title and meta description of a public page', async () => {
    stubResponses(
      page(
        '<title>Codever</title><meta name="description" content="Bookmarks">'
      )
    );

    const info = await WebpageInfoService.getScrapedDataForLocation(
      'https://www.codever.dev'
    );

    expect(info).toEqual(
      expect.objectContaining({
        title: 'Codever',
        metaDescription: 'Bookmarks',
      })
    );
  });

  it.each([
    'file:///etc/passwd',
    'http://127.0.0.1:3000/api/admin',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
  ])('rejects %s without sending a request', async (location) => {
    stubResponses();

    await expect(
      WebpageInfoService.getScrapedDataForLocation(location)
    ).rejects.toThrow(ValidationError);
    expect(request.get).not.toHaveBeenCalled();
  });

  it('follows a redirect to another public page', async () => {
    const requestedUrls = stubResponses(
      redirectTo('/moved'),
      page('<title>Moved</title>')
    );

    const info = await WebpageInfoService.getScrapedDataForLocation(
      'https://example.com/start'
    );

    expect(info.title).toBe('Moved');
    expect(requestedUrls).toEqual([
      'https://example.com/start',
      'https://example.com/moved',
    ]);
  });

  it('refuses a redirect to a non-public address', async () => {
    const requestedUrls = stubResponses(
      redirectTo('http://169.254.169.254/latest/meta-data/')
    );

    await expect(
      WebpageInfoService.getScrapedDataForLocation('https://example.com/')
    ).rejects.toThrow(ValidationError);
    expect(requestedUrls).toEqual(['https://example.com/']);
  });

  it('stops after too many redirects', async () => {
    stubResponses(
      ...Array.from({ length: 10 }, (_, i) => redirectTo(`/hop-${i}`))
    );

    await expect(
      WebpageInfoService.getScrapedDataForLocation('https://example.com/')
    ).rejects.toThrow('Invalid location');
    expect(request.get).toHaveBeenCalledTimes(6);
  });

  it('reports a host that resolves to a non-public address as invalid', async () => {
    stubResponses(
      Object.assign(new Error('blocked'), { code: BLOCKED_ADDRESS })
    );

    await expect(
      WebpageInfoService.getScrapedDataForLocation('http://localhost:3000/')
    ).rejects.toThrow(ValidationError);
  });

  it('returns nothing for a response that is not text', async () => {
    stubResponses({
      status: 200,
      statusCode: 200,
      headers: {},
      body: Buffer.from([1, 2]),
    });

    await expect(
      WebpageInfoService.getScrapedDataForLocation('https://example.com/a.png')
    ).resolves.toBeUndefined();
  });
});

describe('WebpageInfoService.getStackoverflowQuestionData', () => {
  afterEach(() => jest.resetAllMocks());

  it('rejects a question id that is not a number without sending a request', async () => {
    await expect(
      WebpageInfoService.getStackoverflowQuestionData('123/answers')
    ).rejects.toThrow(ValidationError);
    expect(request.get).not.toHaveBeenCalled();
  });

  it('requests the question by its numeric id', async () => {
    const query = jest.fn(() => chain);
    const chain = {
      query,
      then: (resolve) =>
        resolve({
          body: {
            items: [{ tags: ['js'], title: 'Q', creation_date: 1700000000 }],
          },
        }),
    };
    request.get.mockReturnValue(chain);

    const info = await WebpageInfoService.getStackoverflowQuestionData(
      '11227809'
    );

    expect(request.get).toHaveBeenCalledWith(
      'https://api.stackexchange.com/2.2/questions/11227809'
    );
    expect(info).toEqual({
      title: 'Q',
      tags: ['js'],
      publishedOn: '2023-11-14',
    });
  });
});
