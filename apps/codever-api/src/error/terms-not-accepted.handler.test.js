require('express-async-errors');
const express = require('express');
const request = require('supertest');
const TermsNotAcceptedError = require('./terms-not-accepted.error');
const handleTermsNotAcceptedError = require('./terms-not-accepted.handler');

const app = express();
app.post('/refused', async () => {
  throw new TermsNotAcceptedError('2.0');
});
app.post('/other', async () => {
  throw new Error('other');
});
app.use(handleTermsNotAcceptedError);
app.use((error, req, res, next) => res.status(500).json({ message: error.message }));

describe('handleTermsNotAcceptedError', () => {
  it('answers 403 with the code and the current version', async () => {
    const response = await request(app).post('/refused');

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      httpStatus: 403,
      code: 'TERMS_NOT_ACCEPTED',
      message: expect.stringContaining('Terms of Service'),
      currentVersion: '2.0',
    });
  });

  it('passes other errors on', async () => {
    const response = await request(app).post('/other');

    expect(response.status).toBe(500);
  });
});
