/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testMatch: ['**/*.test.ts'],
  // kysely and Nest 12 ship only ES modules, which Jest's CommonJS runtime
  // can't load, so SWC compiles them too.
  transform: { '^.+\\.(ts|js)$': ['@swc/jest'] },
  transformIgnorePatterns: ['/node_modules/(?!(kysely|@nestjs)/)'],
  globalSetup: '<rootDir>/test/support/global-setup.ts',
  testTimeout: 15000,
};
