const unit = require('../jest.config');

/** @type {import('jest').Config} */
// The integration tests, `*.e2e-spec.ts`: the whole app through supertest
// against the Postgres test database.
module.exports = {
  ...unit,
  rootDir: '.',
  testRegex: '.*\\.e2e-spec\\.ts$',
  passWithNoTests: false,
  globalSetup: '<rootDir>/support/global-setup.ts',
  setupFiles: ['<rootDir>/support/env.ts'],
  testTimeout: 15000,
};
