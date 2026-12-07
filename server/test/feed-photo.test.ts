// Ported from backend/internal/feed/photo_test.go.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { fetchFile } from './support/files';
import { png } from './support/png';
import { uploadPhoto } from './support/posts';
import { workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

const RED: [number, number, number, number] = [255, 0, 0, 255];
const BLUE: [number, number, number, number] = [0, 0, 255, 255];

describe('ProgressPhoto', () => {
  test('a photo set on a post is served back from photoUrl', async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    const photo = png(RED);

    const res = await uploadPhoto(app, token, id, photo);

    const url = res.body.photoUrl;
    expect(res.status).toBe(200);
    expect(typeof url === 'string' && url !== '').toBe(true);
    expect((await w.send('get', `/posts/${id}`, token)).body.photoUrl).toBe(url);
    const served = await fetchFile(app, token, url);
    expect([served.status, served.contentType]).toEqual([200, 'image/png']);
    expect(served.data.equals(photo)).toBe(true);
  });

  test('a new photo replaces the old one under a new URL, and the caption stays', async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    await w.send('patch', `/posts/${id}`, token, { caption: 'Leg day' });
    const first = (await uploadPhoto(app, token, id, png(RED))).body.photoUrl;
    const second = png(BLUE);

    const res = await uploadPhoto(app, token, id, second);

    expect(res.body.photoUrl).not.toBe(first);
    expect(res.body.caption).toBe('Leg day');
    expect((await fetchFile(app, token, res.body.photoUrl)).data.equals(second)).toBe(true);
  });

  test('a removed photo is gone', async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    await uploadPhoto(app, token, id, png(RED));

    const res = await w.send('delete', `/posts/${id}/photo`, token);

    expect([res.status, res.body.photoUrl]).toEqual([200, null]);
    expect((await fetchFile(app, token, `/posts/${id}/photo`)).status).toBe(404);
  });

  test('rejects files that are not PNG, JPEG or WebP', async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);

    const res = await uploadPhoto(app, token, id, Buffer.from('just some text, not an image'));

    expect([res.status, errorCode(res)]).toEqual([415, 'unsupported_media_type']);
  });

  test('rejects photos over 10 MB', async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    const big = Buffer.concat([png(RED), Buffer.alloc(10 << 20)]);

    const res = await uploadPhoto(app, token, id, big);

    expect([res.status, errorCode(res)]).toEqual([413, 'media_too_large']);
  });
});
