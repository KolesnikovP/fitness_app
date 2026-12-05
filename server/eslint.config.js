// @ts-check
const tseslint = require('typescript-eslint');

const ownTables = require('./eslint-rules/own-tables');

const readsTheClock = 'Read the current time from the injected Clock, so tests can pin it.';

module.exports = tseslint.config(
  { ignores: ['dist/', 'tmp/'] },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    ignores: ['src/platform/clock.ts'],
    rules: {
      // Server code reads the time only through the Clock (src/platform/clock.ts).
      'no-restricted-syntax': [
        'error',
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: readsTheClock },
        {
          selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
          message: readsTheClock,
        },
        // Date() without new returns the current time as a string.
        { selector: "CallExpression[callee.name='Date']", message: readsTheClock },
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/platform/http/api-error.filter.ts'],
    rules: {
      // Every error the client sees is an ApiError, so it keeps the API's
      // error shape. The filter alone imports HttpException, to recognise
      // the ones Nest itself throws.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^@nestjs/common$',
              importNamePattern: 'Exception$',
              message: 'Throw ApiError (src/platform/http/api-error.ts), never a Nest HttpException.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    plugins: { fitness: { rules: { 'own-tables': ownTables.rule } } },
    rules: { 'fitness/own-tables': 'error' },
  },
  {
    files: ['*.js', 'eslint-rules/*.js'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
