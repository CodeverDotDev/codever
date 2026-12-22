module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/*.integration-test.js'],
  // the suites share the Keycloak test user and its data, so run them one at a time
  maxWorkers: 1,
  // the test users must have accepted the current Terms of Service
  setupFilesAfterEnv: ['./src/common/testing/accept-terms.integration-setup.js'],
};
