import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { send } from './support/workouts';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const FROM = encodeURIComponent('2026-01-05T00:00:00Z');
const TO = encodeURIComponent('2026-01-12T00:00:00Z');

// A parameter is one value: sent twice, it isn't one.
test.each([
  ['/exercises?q=a&q=b'],
  ['/exercises?equipmentType=cable&equipmentType=cable'],
  [`/workouts/totals?from=${FROM}&from=${FROM}&to=${TO}`],
  [`/workouts/totals?from=${FROM}&to=${TO}&to=${TO}`],
  ['/users/me/counts?timeZone=UTC&timeZone=UTC'],
])('GET %s is validation_failed', async (path) => {
  const { token } = await signUp(app);

  const res = await send(app, 'get', path, token);

  expect([res.status, errorCode(res)]).toEqual([400, 'validation_failed']);
});

test('ignores a parameter the route does not read', async () => {
  const { token } = await signUp(app);

  const res = await send(app, 'get', '/exercises?q=bench%20press&page=2', token);

  expect(res.status).toBe(200);
  expect(res.body.exercises.map((e: { name: string }) => e.name)).toContain('Bench Press');
});

test('reads an escape that is not UTF-8 as U+FFFD, which finds nothing', async () => {
  const { token } = await signUp(app);

  const res = await send(app, 'get', '/exercises?q=%FF', token);

  expect([res.status, res.body.exercises]).toEqual([200, []]);
});

test('refuses counts with no timeZone as invalid_time_zone', async () => {
  const { token } = await signUp(app);

  const res = await send(app, 'get', '/users/me/counts', token);

  expect([res.status, errorCode(res)]).toEqual([400, 'invalid_time_zone']);
});
