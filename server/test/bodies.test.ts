// Not ported from Go: how the routes of #118 read a missing, null or
// multipart body. Each expected answer is what the Go API gave, found by
// running it.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { png } from './support/png';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('a request without a body is invalid_json', () => {
  test.each([['/auth/signup'], ['/auth/login']])('POST %s', async (path) => {
    const res = await app.http.post(path);

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_json']);
  });

  test('PATCH /users/me', async () => {
    const { token } = await signUp(app);

    const res = await app.http.patch('/users/me').set('Authorization', `Bearer ${token}`);

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_json']);
  });
});

describe('a null body reads as an empty one, as Go decoded it', () => {
  const sendNull = (req: ReturnType<TestApp['http']['post']>) =>
    req.set('Content-Type', 'application/json').send('null');

  test('POST /auth/signup', async () => {
    const res = await sendNull(app.http.post('/auth/signup'));

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_email']);
  });

  test('POST /auth/login', async () => {
    const res = await sendNull(app.http.post('/auth/login'));

    expect([res.status, errorCode(res)]).toEqual([401, 'invalid_credentials']);
  });

  test('PATCH /users/me', async () => {
    const { token } = await signUp(app);

    const res = await sendNull(app.http.patch('/users/me').set('Authorization', `Bearer ${token}`));

    expect([res.status, errorCode(res)]).toEqual([400, 'nothing_to_update']);
  });
});

test('a body that is a JSON value other than an object or null is invalid_json', async () => {
  const res = await app.http.post('/auth/login').set('Content-Type', 'application/json').send('[1]');

  expect([res.status, errorCode(res)]).toEqual([400, 'invalid_json']);
});

test('a multipart Content-Type is recognised whatever its case', async () => {
  const { token } = await signUp(app);
  const boundary = 'upper-case-type';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\n\r\n`),
    png([255, 0, 0, 255]),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const res = await app.http
    .put('/users/me/avatar')
    .set('Authorization', `Bearer ${token}`)
    .set('Content-Type', `Multipart/Form-Data; boundary=${boundary}`)
    .send(body);

  expect(res.status).toBe(200);
});
