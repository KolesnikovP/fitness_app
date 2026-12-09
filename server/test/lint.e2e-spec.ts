import { readFileSync } from 'node:fs';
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
const tableErrors = (code: string, file: string) => errorsOf('fitness/own-tables', code, file);
const epochErrors = (code: string, file: string) => errorsOf('fitness/epoch-in-time', code, file);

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
  const errors = await clockErrors('const d = new Date();', 'src/common/clock.ts');

  expect(errors).toEqual([]);
});

test('tests may read the real time', async () => {
  const errors = await clockErrors('const d = new Date();', 'test/workout.e2e-spec.ts');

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
    'src/common/filters/api-error.filter.ts',
  );

  expect(errors).toEqual([]);
});

test.each([
  ['selectFrom', "db.selectFrom('profiles').selectAll();"],
  ['insertInto', "db.insertInto('profiles').values({});"],
  ['updateTable', "db.updateTable('profiles').set({});"],
  ['deleteFrom', "db.deleteFrom('profiles');"],
  ['a join, with an alias', "db.selectFrom('accounts').leftJoin('profiles as p', 'p.account_id', 'accounts.id');"],
  ['crossJoin', "db.selectFrom('accounts').crossJoin('profiles');"],
  ["an update's from", "db.updateTable('accounts').from('profiles').set({});"],
  ["a delete's using", "db.deleteFrom('accounts').using('profiles');"],
  ['a list of tables', "db.selectFrom(['accounts', 'profiles']).selectAll();"],
])("a module's queries may not name another module's table: %s", async (_, code) => {
  const errors = await tableErrors(code, 'src/auth/auth.service.ts');

  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/profiles.*user/);
});

test('a module may query its own tables, aliased or not', async () => {
  const errors = await tableErrors(
    "db.selectFrom('profiles as p').leftJoin('profile_avatars as a', 'a.account_id', 'p.account_id');",
    'src/user/user.service.ts',
  );

  expect(errors).toEqual([]);
});

test('every table has an owner', async () => {
  const errors = await tableErrors("db.selectFrom('mystery_table');", 'src/user/user.service.ts');

  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/no owner/);
});

test("a common table expression's name, from the file's with(), is not a table", async () => {
  const errors = await tableErrors(
    "db.with('last', (qb) => qb.selectFrom('session_sets')).selectFrom('session_sets').innerJoin('last', 'a', 'b');",
    'src/workout/queries.ts',
  );

  expect(errors).toEqual([]);
});

test('a common table expression covers only the query that defines it', async () => {
  const errors = await tableErrors(
    "db.with('profiles', (qb) => qb.selectFrom('session_sets')).selectFrom('profiles'); db.selectFrom('profiles');",
    'src/workout/queries.ts',
  );

  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/belongs to the user module/);
});

test('tests may query any table, to set up or check data', async () => {
  const errors = await tableErrors("db.updateTable('workout_sessions').set({});", 'test/user.e2e-spec.ts');

  expect(errors).toEqual([]);
});

test('every table in the schema has an owner', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { OWNERS } = require('../eslint-rules/own-tables.js');
  const schema = readFileSync(path.resolve(__dirname, '../src/database/schema.ts'), 'utf8');
  const db = /export interface DB \{([^}]*)\}/.exec(schema)?.[1] ?? '';
  const tables = [...db.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);

  expect(tables.length).toBeGreaterThan(0);
  expect(tables.filter((t) => !(t in OWNERS))).toEqual([]);
});

test('from and using count only on a query, not on Buffer.from or Array.from', async () => {
  const errors = await tableErrors("Buffer.from('RIFF'); Array.from('abc');", 'src/common/utils/upload.ts');

  expect(errors).toEqual([]);
});

const propertyErrors = (code: string, file: string) => errorsOf('no-restricted-properties', code, file);

test.each([['s.trim()'], ['s.trimStart()'], ['s.trimEnd()']])(
  'server code trims as Go did, with trimSpace, never %s',
  async (code) => {
    const errors = await propertyErrors(`const t = ${code};`, 'src/workout/name.ts');

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/trimSpace/);
  },
);

test('tests may trim as they like', async () => {
  expect(await propertyErrors("const t = ' a '.trim();", 'test/workout.e2e-spec.ts')).toEqual([]);
});

test('server code reads a query parameter with queryValue, never @Query()', async () => {
  const errors = await importErrors(
    "import { Controller, Query } from '@nestjs/common';",
    'src/workout/workout.controller.ts',
  );

  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/queryValue/);
});

test.each([
  ['a sql template', 'const t = sql`(extract(epoch from finished_at) * 1000)::bigint`;'],
  ['a sql template, spaced and in capitals', 'const t = sql`SELECT EXTRACT( EPOCH FROM now())`;'],
  ['sql.raw', "const t = sql.raw('extract(epoch from started_at)');"],
  ['date_part', "const t = sql`date_part('epoch', started_at)`;"],
  ['a quoted field', "const t = sql`extract('epoch' from started_at)`;"],
])('server code turns a time into a number only through time.ts, not in %s', async (_, code) => {
  const errors = await epochErrors(code, 'src/workout/queries.ts');

  expect(errors).toHaveLength(1);
  expect(errors[0]).toMatch(/time\.ts/);
});

test('time.ts itself extracts the epoch', async () => {
  const errors = await epochErrors('const t = sql`extract(epoch from ${col})`;', 'src/common/utils/time.ts');

  expect(errors).toEqual([]);
});
