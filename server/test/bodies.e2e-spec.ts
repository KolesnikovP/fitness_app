// How the routes read a missing, empty, non-object, form or multipart body.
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

test('an empty body sent as JSON is no body, so validation_failed', async () => {
  const { token } = await signUp(app);

  const res = await app.http
    .patch('/users/me')
    .set('Authorization', `Bearer ${token}`)
    .set('Content-Type', 'application/json')
    .send('');

  expect([res.status, errorCode(res)]).toEqual([400, 'validation_failed']);
});

test.each([['null'], ['"just a string"'], ['5']])(
  'a well-formed JSON body that is %s, not an object, is validation_failed',
  async (body) => {
    const res = await app.http.post('/auth/login').set('Content-Type', 'application/json').send(body);

    expect([res.status, errorCode(res)]).toEqual([400, 'validation_failed']);
  },
);

test('a form body is no body, so validation_failed', async () => {
  const { email, password } = await signUp(app);

  const res = await app.http.post('/auth/login').type('form').send({ email, password });

  expect([res.status, errorCode(res)]).toEqual([400, 'validation_failed']);
});

test('a JSON Content-Type is recognised whatever its case', async () => {
  const { email, password } = await signUp(app);

  const res = await app.http
    .post('/auth/login')
    .set('Content-Type', 'Application/JSON; charset=utf-8')
    .send(JSON.stringify({ email, password }));

  expect(res.status).toBe(200);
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
