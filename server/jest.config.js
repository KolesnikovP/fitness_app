/** @type {import('jest').Config} */
// Unit specs, `*.spec.ts` beside their source: `npm test`. The integration
// tests have their own config, test/jest-e2e.config.js: `npm run test:e2e`.
module.exports = {
  testEnvironment: 'node',
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  // kysely and Nest 12 ship only ES modules, which Jest's CommonJS runtime
  // can't load, so SWC compiles them too.
  transform: { '^.+\\.(ts|js)$': ['@swc/jest'] },
  transformIgnorePatterns: ['/node_modules/(?!(kysely|@nestjs)/)'],
  passWithNoTests: true,
};
