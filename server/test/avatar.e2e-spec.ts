// Ported from backend/internal/user/avatar_test.go.
import { signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { fetchFile } from './support/files';
import { png } from './support/png';
import { authed } from './support/http';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const RED: [number, number, number, number] = [255, 0, 0, 255];
const BLUE: [number, number, number, number] = [0, 0, 255, 255];

/** PUTs data as the "file" field of a multipart form. token may be empty. */
function upload(token: string, data: Buffer) {
  return authed(app, 'put', '/users/me/avatar', token).attach('file', data, 'upload');
}

const getMe = (token: string) => authed(app, 'get', '/users/me', token);

describe('Avatar', () => {
  test('a new User has no avatar', async () => {
    const { token } = await signUp(app);

    const res = await getMe(token);

    expect(res.body).toHaveProperty('avatarUrl', null);
    expect((await fetchFile(app, token, '/users/me/avatar')).status).toBe(404);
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
    const served = await fetchFile(app, token, url);
    expect([served.status, served.contentType]).toEqual([200, 'image/png']);
    expect(served.data.equals(avatar)).toBe(true);
  });

  test('a new avatar replaces the old one under a new URL', async () => {
    const { token } = await signUp(app);
    const first = (await upload(token, png(RED))).body.avatarUrl;
    const second = png(BLUE);

    const res = await upload(token, second);

    expect(res.body.avatarUrl).not.toBe(first);
    expect((await fetchFile(app, token, res.body.avatarUrl)).data.equals(second)).toBe(true);
  });

  test('a removed avatar is gone', async () => {
    const { token } = await signUp(app);
    await upload(token, png(RED));

    const res = await authed(app, 'delete', '/users/me/avatar', token);

    expect([res.status, res.body.avatarUrl]).toEqual([200, null]);
    expect((await fetchFile(app, token, '/users/me/avatar')).status).toBe(404);
  });

  test('each User sees only their own avatar', async () => {
    const mine = await signUp(app);
    const theirs = await signUp(app);
    await upload(mine.token, png(RED));

    expect((await fetchFile(app, theirs.token, '/users/me/avatar')).status).toBe(404);
  });

  test('requires a token', async () => {
    const res = await upload('', png(RED));

    expect(res.status).toBe(401);
  });
});
