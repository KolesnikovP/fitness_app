// The rules every upload route shares: avatars, Exercise media and Progress
// photos. Each route's own behaviour is in its own spec.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { createExercise } from './support/exercises';
import { fetchFile } from './support/files';
import { gif } from './support/gif';
import { authed, type Method, uploadFile } from './support/http';
import { jpeg, webp } from './support/images';
import { png } from './support/png';
import { workouts } from './support/workouts';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const RED: [number, number, number, number] = [255, 0, 0, 255];
const MB = 1024 * 1024;

interface Route {
  name: string;
  method: Method;
  /** A fresh account's upload path, and where the upload's URL is in the reply. */
  prepare(token: string): Promise<{ path: string; urlField: string }>;
  /** The message of unsupported_media_type. */
  typeMessage: string;
  /** Whether a GIF is taken: only Exercise media has an animated demo. */
  takesGif: boolean;
}

const routes: Route[] = [
  {
    name: 'an avatar',
    method: 'put',
    prepare: async () => ({ path: '/users/me/avatar', urlField: 'avatarUrl' }),
    typeMessage: 'Upload a PNG, JPEG or WebP image.',
    takesGif: false,
  },
  {
    name: 'Exercise media',
    method: 'post',
    prepare: async (token) => {
      const { id } = await createExercise(app, token, 'Upload Move', 'abs', 'other');
      return { path: `/exercises/${id}/media`, urlField: 'imageUrl' };
    },
    typeMessage: 'Upload a PNG, JPEG, WebP or GIF image.',
    takesGif: true,
  },
  {
    name: 'a Progress photo',
    method: 'put',
    prepare: async (token) => {
      const id = await workouts(app).logWorkout(token, 'Bench Press', [100, 'kg', 5]);
      return { path: `/posts/${id}/photo`, urlField: 'photoUrl' };
    },
    typeMessage: 'Upload a PNG, JPEG or WebP image.',
    takesGif: false,
  },
];

/** data, the size given, starting as a PNG does. */
const pngOfSize = (bytes: number) => Buffer.concat([png(RED), Buffer.alloc(bytes - png(RED).length)]);

describe.each(routes)('uploading $name', ({ method, prepare, typeMessage }) => {
  /** A fresh account's token and upload path. */
  async function setUp() {
    const { token } = await signUp(app);
    return { token, ...(await prepare(token)) };
  }
  const request = (token: string, path: string) => authed(app, method, path, token);
  const upload = (token: string, path: string, data: Buffer) => uploadFile(app, method, path, token, data);

  test.each([
    ['a PNG', png(RED), 'image/png'],
    ['a JPEG', jpeg(), 'image/jpeg'],
    ['a WebP', webp(), 'image/webp'],
  ])('takes %s, and serves it back with its type, cached for good', async (_, data, contentType) => {
    const { token, path, urlField } = await setUp();

    const res = await upload(token, path, data);

    expect(res.status).toBe(200);
    const served = await fetchFile(app, token, res.body[urlField]);
    expect(served).toEqual({ status: 200, contentType, cacheControl: 'private, max-age=31536000, immutable', data });
  });

  test('takes a file of exactly 10 MB', async () => {
    const { token, path } = await setUp();

    const res = await upload(token, path, pngOfSize(10 * MB));

    expect(res.status).toBe(200);
  });

  test.each([
    ['one byte over 10 MB', 10 * MB + 1],
    ['far over 10 MB', 12 * MB],
  ])('refuses a file %s as media_too_large', async (_, bytes) => {
    const { token, path } = await setUp();

    const res = await upload(token, path, pngOfSize(bytes));

    expect([res.status, res.body]).toEqual([
      413,
      { error: { code: 'media_too_large', message: 'Files must be 10 MB or smaller.' } },
    ]);
  });

  test('refuses a file that is not an image as unsupported_media_type', async () => {
    const { token, path } = await setUp();

    const res = await upload(token, path, Buffer.from('just some text, not an image'));

    expect([res.status, res.body]).toEqual([415, { error: { code: 'unsupported_media_type', message: typeMessage } }]);
  });

  test('refuses a file named and sent as a PNG whose bytes are not one', async () => {
    const { token, path } = await setUp();

    const res = await uploadFile(app, method, path, token, Buffer.from('just some text, not an image'), {
      filename: 'photo.png',
      contentType: 'image/png',
    });

    expect([res.status, errorCode(res)]).toEqual([415, 'unsupported_media_type']);
  });

  test('refuses an empty file as unsupported_media_type', async () => {
    const { token, path } = await setUp();

    const res = await upload(token, path, Buffer.alloc(0));

    expect([res.status, errorCode(res)]).toEqual([415, 'unsupported_media_type']);
  });

  type Request = ReturnType<typeof request>;
  test.each([
    ['no body', (req: Request) => req],
    ['a JSON body', (req: Request) => req.send({ file: 'x' })],
    ['a form without a "file" field', (req: Request) => req.attach('photo', png(RED), 'upload')],
    ['a "file" field that is text, not a file', (req: Request) => req.field('file', 'x')],
  ])('refuses %s as missing_file', async (_, withBody) => {
    const { token, path } = await setUp();

    const res = await withBody(request(token, path));

    expect([res.status, res.body]).toEqual([
      400,
      { error: { code: 'missing_file', message: 'Send the file as the "file" field of a multipart form.' } },
    ]);
  });
});

test.each(routes.filter((r) => !r.takesGif))(
  'uploading $name refuses a GIF as unsupported_media_type',
  async ({ method, prepare, typeMessage }) => {
    const { token } = await signUp(app);
    const { path } = await prepare(token);

    const res = await uploadFile(app, method, path, token, gif());

    expect([res.status, res.body]).toEqual([415, { error: { code: 'unsupported_media_type', message: typeMessage } }]);
  },
);

test('Exercise media takes a GIF too', async () => {
  const { token } = await signUp(app);
  const { id } = await createExercise(app, token, 'GIF Move', 'abs', 'other');

  const res = await uploadFile(app, 'post', `/exercises/${id}/media`, token, gif());

  expect(res.status).toBe(200);
  const served = await fetchFile(app, token, res.body.animatedDemoUrl);
  expect([served.contentType, served.cacheControl]).toEqual(['image/gif', 'private, max-age=31536000, immutable']);
});

test('a stored file that is not there is not cached', async () => {
  const { token } = await signUp(app);

  const res = await fetchFile(app, token, '/users/me/avatar');

  expect(res.status).toBe(404);
  expect(res.cacheControl).toBeUndefined();
});
