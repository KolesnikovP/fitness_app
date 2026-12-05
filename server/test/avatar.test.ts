// Ported from backend/internal/user/avatar_test.go.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { png } from './support/png';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const RED: [number, number, number, number] = [255, 0, 0, 255];
const BLUE: [number, number, number, number] = [0, 0, 255, 255];

/** PUTs data as the "file" field of a multipart form. token may be empty. */
function upload(token: string, data: Buffer) {
  const req = app.http.put('/users/me/avatar').attach('file', data, 'upload');
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
}

/** GETs path and returns its status, content type and bytes. */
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
  return { status: res.status, contentType: res.headers['content-type'], data: res.body as Buffer };
}

const getMe = (token: string) => app.http.get('/users/me').set('Authorization', `Bearer ${token}`);

describe('Avatar', () => {
  test('a new User has no avatar', async () => {
    const { token } = await signUp(app);

    const res = await getMe(token);

    expect(res.body).toHaveProperty('avatarUrl', null);
    expect((await fetchFile(token, '/users/me/avatar')).status).toBe(404);
  });

  test('an uploaded avatar is served back from avatarUrl', async () => {
    const { token } = await signUp(app);
    const avatar = png(RED);

    const res = await upload(token, avatar);

    expect(res.status).toBe(200);
    const url = res.body.avatarUrl;
    expect(typeof url).toBe('string');
    expect(url).not.toBe('');
    expect((await getMe(token)).body.avatarUrl).toBe(url);
    const served = await fetchFile(token, url);
    expect([served.status, served.contentType]).toEqual([200, 'image/png']);
    expect(served.data.equals(avatar)).toBe(true);
  });

  test('a new avatar replaces the old one under a new URL', async () => {
    const { token } = await signUp(app);
    const first = (await upload(token, png(RED))).body.avatarUrl;
    const second = png(BLUE);

    const res = await upload(token, second);

    expect(res.body.avatarUrl).not.toBe(first);
    expect((await fetchFile(token, res.body.avatarUrl)).data.equals(second)).toBe(true);
  });

  test('a removed avatar is gone', async () => {
    const { token } = await signUp(app);
    await upload(token, png(RED));

    const res = await app.http.delete('/users/me/avatar').set('Authorization', `Bearer ${token}`);

    expect([res.status, res.body.avatarUrl]).toEqual([200, null]);
    expect((await fetchFile(token, '/users/me/avatar')).status).toBe(404);
  });

  test('each User sees only their own avatar', async () => {
    const mine = await signUp(app);
    const theirs = await signUp(app);
    await upload(mine.token, png(RED));

    expect((await fetchFile(theirs.token, '/users/me/avatar')).status).toBe(404);
  });

  test('rejects files that are not PNG, JPEG or WebP', async () => {
    const { token } = await signUp(app);

    const res = await upload(token, Buffer.from('just some text, not an image'));

    expect([res.status, errorCode(res)]).toEqual([415, 'unsupported_media_type']);
  });

  test('requires a token', async () => {
    const res = await upload('', png(RED));

    expect(res.status).toBe(401);
  });
});

// Not in avatar_test.go: the upload rules every upload route shares, which Go
// tested on Exercise media and Progress photos.
describe('uploads', () => {
  const ofSize = (bytes: number) => Buffer.concat([png(RED), Buffer.alloc(bytes - png(RED).length)]);

  test('accepts a file of exactly 10 MB', async () => {
    const { token } = await signUp(app);

    const res = await upload(token, ofSize(10 * 1024 * 1024));

    expect(res.status).toBe(200);
  });

  test('rejects a file over 10 MB', async () => {
    const { token } = await signUp(app);

    const res = await upload(token, ofSize(10 * 1024 * 1024 + 1));

    expect([res.status, errorCode(res)]).toEqual([413, 'media_too_large']);
  });

  test('rejects a body that is not a multipart form', async () => {
    const { token } = await signUp(app);

    const res = await app.http.put('/users/me/avatar').set('Authorization', `Bearer ${token}`).send({ file: 'x' });

    expect([res.status, errorCode(res)]).toEqual([400, 'missing_file']);
  });

  test('rejects a form without a "file" field', async () => {
    const { token } = await signUp(app);

    const res = await app.http
      .put('/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('photo', png(RED), 'upload');

    expect([res.status, errorCode(res)]).toEqual([400, 'missing_file']);
  });

  test('reads a "file" part without a filename byte for byte, as Go did', async () => {
    const { token } = await signUp(app);
    const avatar = png(RED);
    const boundary = 'boundary-without-filename';
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"\r\n\r\n`),
      avatar,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const res = await app.http
      .put('/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', `multipart/form-data; boundary=${boundary}`)
      .send(body);

    expect(res.status).toBe(200);
    expect((await fetchFile(token, res.body.avatarUrl)).data.equals(avatar)).toBe(true);
  });

  test('rejects an empty file', async () => {
    const { token } = await signUp(app);

    const res = await upload(token, Buffer.alloc(0));

    expect([res.status, errorCode(res)]).toEqual([400, 'missing_file']);
  });
});
