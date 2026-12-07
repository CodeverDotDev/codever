/*
 * Integration tests write data as the Keycloak test users. Personal writes
 * and MCP need the current Terms of Service to be accepted, so record an
 * acceptance for every user of the local realm import before each suite
 * that uses the app's database connection (the test file required app.js).
 * Suites with their own database and a mocked Keycloak mock the acceptance
 * check instead.
 */
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const TermsAcceptance = require('../../model/terms-acceptance');
const termsVersion = require('../terms-version');

const realmUsersFile = path.resolve(
  __dirname,
  '../../../../../docker-compose-setup/keycloak-export-import/bookmarks-users-0.json'
);

beforeAll(async () => {
  if (mongoose.connection.readyState === 0) {
    return;
  }
  const { users } = JSON.parse(fs.readFileSync(realmUsersFile, 'utf8'));
  await Promise.all(
    users.map((user) =>
      TermsAcceptance.updateOne(
        { userId: user.id, version: termsVersion.version },
        {
          $setOnInsert: {
            userId: user.id,
            version: termsVersion.version,
            acceptedAt: new Date(),
            kind: 'first',
          },
        },
        { upsert: true }
      )
    )
  );
});
