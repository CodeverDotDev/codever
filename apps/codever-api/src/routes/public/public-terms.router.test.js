const express = require('express');
const request = require('supertest');
const termsVersion = require('../../common/terms-version');

const app = express();
app.use('/api/public/terms', require('./public-terms.router'));

describe('GET /api/public/terms', () => {
  it('returns the current version and effective date without a token', async () => {
    const response = await request(app).get('/api/public/terms');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      version: termsVersion.version,
      effectiveDate: termsVersion.effectiveDate,
    });
    expect(response.body.effectiveDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
