import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';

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

  const res = await app.http.get(path).set('Authorization', `Bearer ${token}`);

  expect([res.status, errorCode(res)]).toEqual([400, 'validation_failed']);
});

test('ignores a parameter the route does not read', async () => {
  const { token } = await signUp(app);

  const res = await app.http.get('/exercises?q=bench%20press&page=2').set('Authorization', `Bearer ${token}`);

  expect(res.status).toBe(200);
  expect(res.body.exercises.map((e: { name: string }) => e.name)).toContain('Bench Press');
});
