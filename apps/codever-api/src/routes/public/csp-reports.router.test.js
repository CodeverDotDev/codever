const express = require('express');
const request = require('supertest');

const cspReportsRouter = require('./csp-reports.router');

describe('POST /api/public/csp-reports', () => {
  const app = express();
  app.use('/api/public/csp-reports', cspReportsRouter);
  let warn;

  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('accepts a report-uri report and logs one line', async () => {
    const response = await request(app)
      .post('/api/public/csp-reports')
      .set('Content-Type', 'application/csp-report')
      .send(
        JSON.stringify({
          'csp-report': {
            'document-uri': 'https://www.codever.dev/',
            'effective-directive': 'img-src',
            'blocked-uri': 'http://insecure.example/a.png',
          },
        })
      );

    expect(response.status).toBe(204);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('"directive":"img-src"');
  });

  it('accepts Reporting API reports', async () => {
    const response = await request(app)
      .post('/api/public/csp-reports')
      .set('Content-Type', 'application/reports+json')
      .send(
        JSON.stringify([
          { type: 'csp-violation', body: { effectiveDirective: 'font-src' } },
          { type: 'csp-violation', body: { effectiveDirective: 'img-src' } },
        ])
      );

    expect(response.status).toBe(204);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('ignores bodies that are not reports', async () => {
    const response = await request(app)
      .post('/api/public/csp-reports')
      .set('Content-Type', 'application/json')
      .send({ hello: 'world' });

    expect(response.status).toBe(204);
    expect(warn).not.toHaveBeenCalled();
  });

  it('refuses oversized reports', async () => {
    const response = await request(app)
      .post('/api/public/csp-reports')
      .set('Content-Type', 'application/csp-report')
      .send(JSON.stringify({ 'csp-report': { x: 'y'.repeat(20000) } }));

    expect(response.status).toBe(413);
    expect(warn).not.toHaveBeenCalled();
  });
});
