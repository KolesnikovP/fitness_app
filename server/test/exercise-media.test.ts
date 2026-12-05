// Ported from backend/internal/exercise/media_test.go.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { createExercise, exercises, find } from './support/exercises';
import { gif } from './support/gif';
import { png } from './support/png';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const RED: [number, number, number, number] = [255, 0, 0, 255];

/** POSTs data as the "file" field of a multipart form. */
function upload(token: string, exerciseId: string, data: Buffer) {
  return app.http
    .post(`/exercises/${exerciseId}/media`)
    .set('Authorization', `Bearer ${token}`)
    .attach('file', data, 'upload');
}

/** GETs a media path and returns its status, content type, Cache-Control and bytes. */
async function fetchFile(token: string, path: string) {
  const res = await app.http
    .get(path)
    .set('Authorization', `Bearer ${token}`)
    .buffer(true)
    .parse((stream, done) => {
      const parts: Buffer[] = [];
      stream.on('data', (part: Buffer) => parts.push(part));
      stream.on('end', () => done(null, Buffer.concat(parts)));
    });
  return {
    status: res.status,
    contentType: res.headers['content-type'],
    cacheControl: res.headers['cache-control'],
    data: res.body as Buffer,
  };
}

describe('ExerciseMedia', () => {
  test('an uploaded image is served back from imageUrl', async () => {
    const { token } = await signUp(app);
    const created = await createExercise(app, token, 'Cable Y-Raise', 'shoulders', 'cable');
    const img = png(RED);

    const res = await upload(token, created.id, img);

    expect(res.status).toBe(200);
    const url = res.body.imageUrl;
    expect(typeof url).toBe('string');
    expect(url).not.toBe('');
    expect(res.body).toHaveProperty('animatedDemoUrl', null);
    const served = await fetchFile(token, url);
    expect([served.status, served.contentType]).toEqual([200, 'image/png']);
    expect(served.data.equals(img)).toBe(true);
  });

  test('a GIF becomes the animated demo and leaves the image alone', async () => {
    const { token } = await signUp(app);
    const { id } = await createExercise(app, token, 'Turkish Get-up', 'full_body', 'kettlebell');
    const withImage = await upload(token, id, png(RED));
    const anim = gif();

    const res = await upload(token, id, anim);

    const url = res.body.animatedDemoUrl;
    expect(res.status).toBe(200);
    expect(typeof url).toBe('string');
    expect(url).not.toBe('');
    expect(res.body.imageUrl).toBe(withImage.body.imageUrl);
    const served = await fetchFile(token, url);
    expect([served.status, served.contentType]).toEqual([200, 'image/gif']);
    expect(served.data.equals(anim)).toBe(true);

    const detail = await app.http.get(`/exercises/${id}`).set('Authorization', `Bearer ${token}`);
    expect(detail.body.animatedDemoUrl).toBe(url);
  });

  test('rejects files that are not PNG, JPEG, WebP or GIF', async () => {
    const { token } = await signUp(app);
    const { id } = await createExercise(app, token, 'Text Lift', 'abs', 'other');

    const res = await upload(token, id, Buffer.from('just some text, not an image'));

    expect([res.status, errorCode(res)]).toEqual([415, 'unsupported_media_type']);
  });

  test('rejects files over 10 MB', async () => {
    const { token } = await signUp(app);
    const { id } = await createExercise(app, token, 'Huge Lift', 'abs', 'other');
    const big = Buffer.concat([png(RED), Buffer.alloc(10 * 1024 * 1024)]);

    const res = await upload(token, id, big);

    expect([res.status, errorCode(res)]).toEqual([413, 'media_too_large']);
  });

  test("canonical exercises can't be changed", async () => {
    const { token } = await signUp(app);
    const list = await app.http.get('/exercises?q=plank').set('Authorization', `Bearer ${token}`);
    const plank = find(exercises(list), 'Plank')!;

    const res = await upload(token, plank.id, png(RED));

    expect([res.status, errorCode(res)]).toEqual([403, 'exercise_not_editable']);
  });

  test("another user's custom exercise stays hidden", async () => {
    const mine = await signUp(app);
    const theirs = await signUp(app);
    const { id } = await createExercise(app, mine.token, 'My Move', 'abs', 'other');
    const url = (await upload(mine.token, id, png(RED))).body.imageUrl;

    expect((await upload(theirs.token, id, png(RED))).status).toBe(404);
    expect((await fetchFile(theirs.token, url)).status).toBe(404);
  });

  test('404s for media that was never uploaded', async () => {
    const { token } = await signUp(app);
    const { id } = await createExercise(app, token, 'Bare Move', 'abs', 'other');

    expect((await fetchFile(token, `/exercises/${id}/image`)).status).toBe(404);
  });
});

// Not in media_test.go: what Go's handlers sent, read from media.go.
describe('ExerciseMedia, as Go sent it', () => {
  test('served media may be cached forever', async () => {
    const { token } = await signUp(app);
    const { id } = await createExercise(app, token, 'Cached Move', 'abs', 'other');
    const url = (await upload(token, id, gif())).body.animatedDemoUrl;

    expect((await fetchFile(token, url)).cacheControl).toBe('private, max-age=31536000, immutable');
  });

  test('media that was never uploaded is media_not_found', async () => {
    const { token } = await signUp(app);
    const { id } = await createExercise(app, token, 'Bare Demo', 'abs', 'other');

    const res = await app.http.get(`/exercises/${id}/animated_demo`).set('Authorization', `Bearer ${token}`);

    expect([res.status, res.body]).toEqual([
      404,
      { error: { code: 'media_not_found', message: 'This exercise has no such media.' } },
    ]);
  });

  test('an upload to an unknown exercise is exercise_not_found, before its file is read', async () => {
    const { token } = await signUp(app);

    const res = await app.http
      .post('/exercises/00000000-0000-0000-0000-000000000000/media')
      .set('Authorization', `Bearer ${token}`);

    expect([res.status, errorCode(res)]).toEqual([404, 'exercise_not_found']);
  });

  test('a file that is not an image names every type it may be', async () => {
    const { token } = await signUp(app);
    const { id } = await createExercise(app, token, 'Text Move', 'abs', 'other');

    const res = await upload(token, id, Buffer.from('not an image'));

    expect(res.body.error.message).toBe('Upload a PNG, JPEG, WebP or GIF image.');
  });
});
