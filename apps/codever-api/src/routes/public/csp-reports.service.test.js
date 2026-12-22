const { summarizeCspReports } = require('./csp-reports.service');

describe('summarizeCspReports', () => {
  it('summarizes a legacy report-uri report', () => {
    expect(
      summarizeCspReports({
        'csp-report': {
          'document-uri': 'https://www.codever.dev/search?q=secret#top',
          'violated-directive': 'script-src-elem',
          'effective-directive': 'script-src-elem',
          'blocked-uri': 'https://evil.example/x.js?token=abc',
          'source-file': 'https://www.codever.dev/main-ABC.js',
          'line-number': 12,
          disposition: 'report',
        },
      })
    ).toEqual([
      {
        documentUrl: 'https://www.codever.dev/search',
        directive: 'script-src-elem',
        blockedUrl: 'https://evil.example/x.js',
        sourceFile: 'https://www.codever.dev/main-ABC.js',
        lineNumber: 12,
        disposition: 'report',
      },
    ]);
  });

  it('summarizes Reporting API csp-violation reports and skips other types', () => {
    expect(
      summarizeCspReports([
        {
          type: 'csp-violation',
          body: {
            documentURL: 'https://www.codever.dev/',
            effectiveDirective: 'style-src-attr',
            blockedURL: 'inline',
            disposition: 'report',
          },
        },
        { type: 'deprecation', body: {} },
      ])
    ).toEqual([
      {
        documentUrl: 'https://www.codever.dev/',
        directive: 'style-src-attr',
        blockedUrl: 'inline',
        disposition: 'report',
      },
    ]);
  });

  it('redacts share-link tokens', () => {
    const [summary] = summarizeCspReports({
      'csp-report': {
        'document-uri':
          'https://www.codever.dev/bookmarks/shared/s3cr3t-token/details',
        'blocked-uri':
          'https://www.codever.dev/api/personal/users/u1/notes/shareable/n1/tok',
      },
    });
    expect(summary.documentUrl).toBe(
      'https://www.codever.dev/bookmarks/shared/[REDACTED]/details'
    );
    expect(summary.blockedUrl).toBe(
      'https://www.codever.dev/api/personal/users/u1/notes/shareable/[REDACTED]/tok'
    );
  });

  it('reduces non-web URLs to their scheme', () => {
    const [summary] = summarizeCspReports({
      'csp-report': { 'blocked-uri': 'data:image/png;base64,AAAA' },
    });
    expect(summary.blockedUrl).toBe('data');
  });

  it('caps the number of reports and the field length', () => {
    const reports = Array.from({ length: 50 }, () => ({
      type: 'csp-violation',
      body: { effectiveDirective: 'x'.repeat(1000) },
    }));
    const summaries = summarizeCspReports(reports);
    expect(summaries).toHaveLength(20);
    expect(summaries[0].directive.length).toBeLessThanOrEqual(301);
  });

  it.each([undefined, null, 'text', 42, {}, [], { 'csp-report': 'x' }])(
    'returns nothing for %p',
    (body) => {
      expect(summarizeCspReports(body)).toEqual([]);
    }
  );
});
