const dns = require('dns');
const http = require('http');

const ValidationError = require('../../error/validation.error');
const {
  BLOCKED_ADDRESS,
  isBlockedAddress,
  publicOnlyLookup,
  assertPublicUrl,
  publicOnlyAgentFor,
} = require('./public-url.guard');

describe('public URL guard', () => {
  afterEach(() => jest.restoreAllMocks());

  describe('isBlockedAddress', () => {
    it.each([
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '255.255.255.255',
      '::',
      '::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      'ff02::1',
      '64:ff9b::a9fe:a9fe',
      'not-an-ip',
    ])('blocks %s', (address) => {
      expect(isBlockedAddress(address)).toBe(true);
    });

    it.each(['93.184.215.14', '8.8.8.8', '172.32.0.1', '2606:4700::1111'])(
      'allows %s',
      (address) => {
        expect(isBlockedAddress(address)).toBe(false);
      }
    );
  });

  describe('assertPublicUrl', () => {
    it('returns the parsed URL for a public http(s) URL', () => {
      expect(assertPublicUrl('https://www.codever.dev/path').hostname).toBe(
        'www.codever.dev'
      );
      expect(assertPublicUrl('http://8.8.8.8:8080/').port).toBe('8080');
    });

    it.each([
      'not a url',
      'file:///etc/passwd',
      'ftp://example.com/',
      'gopher://example.com/',
      'javascript:alert(1)',
      'http://user:secret@example.com/',
      'http://127.0.0.1:3000/api',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]/',
      'http://[::ffff:7f00:1]/',
      'http://0x7f000001/',
      'http://2130706433/',
      'http://127.1/',
    ])('rejects %s', (location) => {
      expect(() => assertPublicUrl(location)).toThrow(ValidationError);
    });
  });

  describe('publicOnlyLookup', () => {
    function stubDns(addresses) {
      jest
        .spyOn(dns, 'lookup')
        .mockImplementation((hostname, options, callback) =>
          callback(null, addresses)
        );
    }

    it('returns the first address when all are public', (done) => {
      stubDns([{ address: '93.184.215.14', family: 4 }]);
      publicOnlyLookup('example.com', {}, (error, address, family) => {
        expect(error).toBeNull();
        expect(address).toBe('93.184.215.14');
        expect(family).toBe(4);
        done();
      });
    });

    it('returns all addresses when asked for all', (done) => {
      const addresses = [
        { address: '93.184.215.14', family: 4 },
        { address: '2606:2800::1', family: 6 },
      ];
      stubDns(addresses);
      publicOnlyLookup('example.com', { all: true }, (error, result) => {
        expect(error).toBeNull();
        expect(result).toEqual(addresses);
        done();
      });
    });

    it('refuses a host when any resolved address is not public', (done) => {
      stubDns([
        { address: '93.184.215.14', family: 4 },
        { address: '10.0.0.5', family: 4 },
      ]);
      publicOnlyLookup('rebind.example', { all: true }, (error) => {
        expect(error.code).toBe(BLOCKED_ADDRESS);
        done();
      });
    });

    it('passes DNS errors through', (done) => {
      const dnsError = Object.assign(new Error('not found'), {
        code: 'ENOTFOUND',
      });
      jest
        .spyOn(dns, 'lookup')
        .mockImplementation((hostname, options, callback) =>
          callback(dnsError)
        );
      publicOnlyLookup('missing.example', (error) => {
        expect(error).toBe(dnsError);
        done();
      });
    });
  });

  describe('publicOnlyAgentFor', () => {
    let server;
    let port;
    let requestsReceived;

    beforeAll((done) => {
      requestsReceived = 0;
      server = http.createServer((request, response) => {
        requestsReceived++;
        response.end('internal');
      });
      server.listen(0, '127.0.0.1', () => {
        port = server.address().port;
        done();
      });
    });

    afterAll((done) => {
      server.close(() => done());
    });

    it('refuses to connect to a host name that resolves to loopback', (done) => {
      const url = new URL(`http://localhost:${port}/`);
      http
        .get(url, { agent: publicOnlyAgentFor(url) }, () => {
          done(new Error('the request should not have been sent'));
        })
        .on('error', (error) => {
          expect(error.code).toBe(BLOCKED_ADDRESS);
          expect(requestsReceived).toBe(0);
          done();
        });
    });
  });
});
