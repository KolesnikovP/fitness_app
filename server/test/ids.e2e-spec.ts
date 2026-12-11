import { randomUUID } from 'node:crypto';

import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { createExercise } from './support/exercises';
import { authed, type Method, send as sendTo } from './support/http';
import { png } from './support/png';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

/** Sends method path with a body it takes: an image to an upload route, {} to any other. */
function send(method: Method, token: string, path: string) {
  const isUpload = (method === 'post' && path.endsWith('/media')) || (method === 'put' && path.endsWith('/photo'));
  return isUpload
    ? authed(app, method, path, token).attach('file', png([255, 0, 0, 255]), 'upload')
    : sendTo(app, method, path, token, {});
}

const ID = randomUUID();

// Every route with an id in its path, each id in turn malformed, the others well-formed.
const routes: [Method, string][] = [
  ['get', '/exercises/:x'],
  ['post', '/exercises/:x/media'],
  ['get', '/exercises/:x/image'],
  ['get', '/exercises/:x/animated_demo'],
  ['get', '/posts/:x'],
  ['patch', '/posts/:x'],
  ['put', '/posts/:x/photo'],
  ['delete', '/posts/:x/photo'],
  ['get', '/posts/:x/photo'],
  ['get', '/routines/:x'],
  ['put', '/routines/:x'],
  ['delete', '/routines/:x'],
  ['get', '/workouts/sessions/:x'],
  ['patch', '/workouts/sessions/:x'],
  ['delete', '/workouts/sessions/:x'],
  ['get', '/workouts/exercises/:x/records'],
  ['get', '/workouts/exercises/:x/progress'],
  ['post', '/workouts/sessions/:x/exercises'],
  ['patch', '/workouts/sessions/:x/exercises/:id'],
  ['patch', '/workouts/sessions/:id/exercises/:x'],
  ['delete', '/workouts/sessions/:x/exercises/:id'],
  ['delete', '/workouts/sessions/:id/exercises/:x'],
  ['post', '/workouts/sessions/:x/exercises/:id/sets'],
  ['post', '/workouts/sessions/:id/exercises/:x/sets'],
  ['patch', '/workouts/sessions/:x/sets/:id'],
  ['patch', '/workouts/sessions/:id/sets/:x'],
  ['delete', '/workouts/sessions/:x/sets/:id'],
  ['delete', '/workouts/sessions/:id/sets/:x'],
  ['post', '/workouts/sessions/:x/supersets'],
  ['delete', '/workouts/sessions/:x/supersets/:id'],
  ['delete', '/workouts/sessions/:id/supersets/:x'],
  ['post', '/workouts/sessions/:x/finish'],
  ['post', '/workouts/sessions/:x/routine'],
];

test.each(routes)('%s %s answers a malformed id with not_found', async (method, route) => {
  const { token } = await signUp(app);

  const res = await send(method, token, route.replace(':x', 'not-a-uuid').replace(':id', ID));

  expect([res.status, errorCode(res)]).toEqual([404, 'not_found']);
});

// Only the canonical form is an id; the others are malformed.
test.each([
  ['32 hex digits', (id: string) => id.replaceAll('-', '')],
  ['a urn:uuid: prefix', (id: string) => `urn:uuid:${id}`],
  ['braces', (id: string) => `{${id}}`],
])('refuses an id written with %s', async (_, write) => {
  const { token } = await signUp(app);
  const created = await createExercise(app, token, 'Form Squat', 'quads', 'barbell');

  const res = await send('get', token, `/exercises/${encodeURIComponent(write(created.id))}`);

  expect([res.status, errorCode(res)]).toEqual([404, 'not_found']);
});

test('reads a canonical id in upper case', async () => {
  const { token } = await signUp(app);
  const created = await createExercise(app, token, 'Upper Squat', 'quads', 'barbell');

  const res = await send('get', token, `/exercises/${created.id.toUpperCase()}`);

  expect([res.status, res.body.id]).toEqual([200, created.id]);
});
