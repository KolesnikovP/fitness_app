// How the routes read a missing, null or multipart body.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { png } from './support/png';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('a request without a body, to a route that needs one, is validation_failed', () => {
  test.each([['/auth/signup'], ['/auth/login']])('POST %s', async (path) => {
    const res = await app.http.post(path);

    expect([res.status, errorCode(res)]).toEqual([400, 'validation_failed']);
  });

  test('PATCH /users/me', async () => {
    const { token } = await signUp(app);

    const res = await app.http.patch('/users/me').set('Authorization', `Bearer ${token}`);

    expect([res.status, errorCode(res)]).toEqual([400, 'validation_failed']);
  });
});

test('a JSON null body is invalid_json', async () => {
  const res = await app.http.post('/auth/login').set('Content-Type', 'application/json').send('null');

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
