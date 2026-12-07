// Ported from backend/internal/feed/list_test.go.
import { signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { png } from './support/png';
import { listPosts, uploadPhoto } from './support/posts';
import { objects, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

describe('ListPosts', () => {
  test('is empty before any workout is finished', async () => {
    const { token } = await signUp(app);
    await w.startSession(token);

    expect(await listPosts(app, token)).toEqual([]);
  });

  test("lists the caller's Posts newest first, with their photos, captions and Sessions", async () => {
    const { token } = await signUp(app);
    const older = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    const newer = await w.logWorkout(token, 'Bench Press', [105, 'kg', 5], [100, 'kg', 5]);
    const photo = (await uploadPhoto(app, token, older, png([255, 0, 0, 255]))).body.photoUrl;
    await w.send('patch', `/posts/${newer}`, token, { caption: 'Heavy day' });
    await w.startSession(token); // In progress, so no Post yet.
    const other = (await signUp(app)).token;
    await w.logWorkout(other, 'Bench Press', [60, 'kg', 5]);

    const posts = await listPosts(app, token);

    expect(posts.map((p) => p.id)).toEqual([newer, older]);
    expect([posts[0].caption, posts[0].photoUrl]).toEqual(['Heavy day', null]);
    expect([posts[1].caption, posts[1].photoUrl]).toEqual(['', photo]);
    const session = posts[0].session;
    const got = `${session.id} [${session.exerciseNames.join(' ')}] ${session.stats.volume} kg, ${session.stats.setCount} sets, ${objects(session, 'personalRecords').length} records`;
    expect(got).toBe(`${newer} [Bench Press] 1025 kg, 2 sets, 2 records`);
  });
});
