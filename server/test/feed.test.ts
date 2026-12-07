// Ported from backend/internal/feed/feed_test.go.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { execSql } from './support/database';
import { fetchFile } from './support/files';
import { png } from './support/png';
import { getPost as getPostOf, uploadPhoto } from './support/posts';
import { objects, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

const send: ReturnType<typeof workouts>['send'] = (...args) => w.send(...args);

const getPost = (token: string, id: string) => getPostOf(app, token, id);

describe('Post', () => {
  test("a finished session has a post, with no photo or caption yet and the session's stats", async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5], [100, 'kg', 5]);

    const res = await send('get', `/posts/${id}`, token);

    expect(res.status).toBe(200);
    expect([res.body.id, res.body.caption, res.body.photoUrl]).toEqual([id, '', null]);
    const stats = res.body.session.stats;
    expect([stats.volume, stats.setCount]).toEqual([1000, 2]);
  });

  test('a caption can be set, changed and cleared', async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);

    for (const caption of ['Felt strong 💪', 'Heavy day', '']) {
      const res = await send('patch', `/posts/${id}`, token, { caption });
      expect([res.status, res.body.caption]).toEqual([200, caption]);
      expect((await send('get', `/posts/${id}`, token)).body.caption).toBe(caption);
    }
  });

  test('a request without a caption is refused, not taken as clearing it', async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    await send('patch', `/posts/${id}`, token, { caption: 'Kept' });

    const res = await send('patch', `/posts/${id}`, token, {});

    expect([res.status, errorCode(res)]).toEqual([400, 'missing_caption']);
    expect((await getPost(token, id)).caption).toBe('Kept');
  });

  test('a caption is at most 2,200 characters', async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);

    // Counted in characters, not bytes: 2,200 emoji are allowed.
    const longest = '💪'.repeat(2200);
    expect((await send('patch', `/posts/${id}`, token, { caption: longest })).status).toBe(200);
    const res = await send('patch', `/posts/${id}`, token, { caption: `${longest}!` });
    expect([res.status, errorCode(res)]).toEqual([400, 'caption_too_long']);
    expect((await send('get', `/posts/${id}`, token)).body.caption).toBe(longest);
  });

  test("shows its session's stats and records as they are now, after a set is corrected", async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    const id = await w.logWorkout(token, 'Bench Press', [110, 'kg', 5]);
    expect(objects((await getPost(token, id)).session, 'personalRecords').length).toBeGreaterThan(0);

    // Sets in a finished Session can't be corrected through the API yet
    // (#17), so the typo is fixed in the database.
    await execSql(
      `UPDATE session_sets SET weight = 90
        WHERE session_exercise_id IN (SELECT id FROM session_exercises WHERE session_id = $1)`,
      [id],
    );

    const session = (await getPost(token, id)).session;
    expect(session.stats.volume).toBe(450);
    expect(objects(session, 'personalRecords')).toEqual([]);
  });

  test("another user's post and photo stay hidden, and can't be changed", async () => {
    const mine = (await signUp(app)).token;
    const theirs = (await signUp(app)).token;
    const id = await w.logWorkout(mine, 'Bench Press', [100, 'kg', 5]);
    await send('patch', `/posts/${id}`, mine, { caption: 'mine' });
    const url: string = (await uploadPhoto(app, mine, id, png([255, 0, 0, 255]))).body.photoUrl;

    for (const res of [
      await send('get', `/posts/${id}`, theirs),
      await send('patch', `/posts/${id}`, theirs, { caption: 'theirs' }),
      await uploadPhoto(app, theirs, id, png([0, 255, 0, 255])),
      await send('delete', `/posts/${id}/photo`, theirs),
    ]) {
      expect([res.status, errorCode(res)]).toEqual([404, 'post_not_found']);
    }
    expect((await fetchFile(app, theirs, url)).status).toBe(404);
    const post = await getPost(mine, id);
    expect([post.caption, post.photoUrl]).toEqual(['mine', url]);
  });

  test('a session in progress has no post yet', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    const res = await send('get', `/posts/${id}`, token);

    expect([res.status, errorCode(res)]).toEqual([404, 'post_not_found']);
  });
});
