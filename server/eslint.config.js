// @ts-check
const tseslint = require('typescript-eslint');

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
    // Tests set a bearer token and upload a file only through
    // test/support/http.ts, so each request helper lives there once.
    files: ['test/**/*.ts'],
    ignores: ['test/support/http.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.property.name='set'][arguments.0.value='Authorization'][arguments.1.type='TemplateLiteral']",
          message: 'Send a bearer token with authed() or send() from test/support/http.ts.',
        },
        {
          selector: "CallExpression[callee.property.name='attach'][arguments.0.value='file']",
          message: 'Upload a file with uploadFile() from test/support/http.ts.',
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
    files: ['*.js', 'eslint-rules/*.js', 'test/*.js'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
