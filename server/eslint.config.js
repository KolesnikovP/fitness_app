// @ts-check
const tseslint = require('typescript-eslint');

const epochInTime = require('./eslint-rules/epoch-in-time');
const ownTables = require('./eslint-rules/own-tables');

const readsTheClock = 'Read the current time from the injected Clock, so tests can pin it.';
const trimsAsGo =
  "Trim with trimSpace (src/common/utils/text.ts), as Go's strings.TrimSpace did: .trim() disagrees on U+0085 and U+FEFF.";

module.exports = tseslint.config(
  { ignores: ['dist/', 'tmp/'] },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    ignores: ['src/common/clock.ts'],
    rules: {
      // Server code reads the time only through the Clock (src/common/clock.ts).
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
    ignores: ['src/common/filters/api-error.filter.ts'],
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
              message: 'Throw ApiError (src/common/exceptions/api-error.ts), never a Nest HttpException.',
            },
            {
              regex: '^@nestjs/common$',
              importNames: ['Query'],
              message:
                "Read a query parameter with queryValue (src/common/utils/query.ts), as Go's r.URL.Query().Get did: Express turns a repeated one into an array.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { property: 'trim', message: trimsAsGo },
        { property: 'trimStart', message: trimsAsGo },
        { property: 'trimEnd', message: trimsAsGo },
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    plugins: { fitness: { rules: { 'own-tables': ownTables.rule, 'epoch-in-time': epochInTime.rule } } },
  },
  {
    files: ['src/**/*.ts'],
    // A migration builds the whole schema, so it belongs to no one module.
    ignores: ['src/database/migrations/**'],
    rules: { 'fitness/own-tables': 'error' },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/common/utils/time.ts'],
    rules: { 'fitness/epoch-in-time': 'error' },
  },
  {
    files: ['*.js', 'eslint-rules/*.js', 'test/*.js'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
