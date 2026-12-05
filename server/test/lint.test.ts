import path from 'node:path';

import { ESLint } from 'eslint';

// The server's own ESLint config, passed in directly: ESLint would load it with
// a dynamic import(), which Jest's module system doesn't support.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require('../eslint.config.js');
const eslint = new ESLint({
  cwd: path.resolve(__dirname, '..'),
  overrideConfigFile: true,
  overrideConfig: config,
});

async function errorsOf(rule: string, code: string, file: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: file });
  return result.messages.filter((m) => m.ruleId === rule).map((m) => m.message);
}

const clockErrors = (code: string, file: string) => errorsOf('no-restricted-syntax', code, file);
const importErrors = (code: string, file: string) => errorsOf('no-restricted-imports', code, file);

test.each([
  ['Date.now()', 'const t = Date.now();'],
  ['new Date()', 'const d = new Date();'],
  ['Date()', 'const s = Date();'],
])('server code may not read the clock with %s', async (_, code) => {
  const errors = await clockErrors(code, 'src/workout/name.ts');

  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/Clock/);
});

test('turning a known instant into a Date is fine', async () => {
  const errors = await clockErrors(
    'const d = new Date(row.started_at); const e = new Date(1_700_000_000_000);',
    'src/workout/name.ts',
  );

  expect(errors).toEqual([]);
});

test('the Clock itself reads the real time', async () => {
  const errors = await clockErrors('const d = new Date();', 'src/platform/clock.ts');

  expect(errors).toEqual([]);
});

test('tests may read the real time', async () => {
  const errors = await clockErrors('const d = new Date();', 'test/workout.test.ts');

  expect(errors).toEqual([]);
});

test("server code throws ApiError, never Nest's HttpExceptions", async () => {
  const errors = await importErrors(
    "import { Controller, NotFoundException } from '@nestjs/common';",
    'src/workout/workout.controller.ts',
  );

  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/ApiError/);
});

test("the error filter may import HttpException to recognise Nest's own", async () => {
  const errors = await importErrors(
    "import { HttpException } from '@nestjs/common';",
    'src/platform/http/api-error.filter.ts',
  );

  expect(errors).toEqual([]);
});
