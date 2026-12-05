// @ts-check
const tseslint = require('typescript-eslint');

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
    files: ['*.js'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
