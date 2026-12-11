// Ported from backend/internal/auth/auth_test.go. TestHealthz lives in health.e2e-spec.ts.
import { randomUUID } from 'node:crypto';
import { authed } from './support/http';

import { JwtService } from '@nestjs/jwt';

import { startApp, TEST_JWT_SECRET, type TestApp } from './support/app';
import { errorCode, signUp } from './support/accounts';
import { uniqueEmail, uniqueLocalPart } from './support/unique-email';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('SignUp', () => {
  test('creates an account and returns a token', async () => {
    const email = uniqueEmail();

    const res = await app.http.post('/auth/signup').send({ email, password: 'correct-horse-battery' });

    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.token).not.toBe('');
    expect(res.body.account.email).toBe(email);
    expect(res.body.account.id).toMatch(UUID);
    expect(res.body.account).not.toHaveProperty('passwordHash');
  });

  test('rejects an email that is already taken, ignoring case', async () => {
    const { email } = await signUp(app);

    const res = await app.http.post('/auth/signup').send({ email: email.toUpperCase(), password: 'another-password' });

    expect([res.status, errorCode(res)]).toEqual([409, 'email_taken']);
  });

  test.each([
    { name: 'malformed email', email: 'not-an-email', password: 'correct-horse-battery', code: 'invalid_email' },
    { name: 'empty email', email: '', password: 'correct-horse-battery', code: 'invalid_email' },
    { name: 'short password', email: '', password: 'short', code: 'invalid_password' },
    { name: "password over bcrypt's 72-byte limit", email: '', password: 'a'.repeat(73), code: 'invalid_password' },
  ])('rejects $name', async ({ email, password, code }) => {
    const res = await app.http
      .post('/auth/signup')
      .send({ email: code === 'invalid_password' ? uniqueEmail() : email, password });

    expect([res.status, errorCode(res)]).toEqual([400, code]);
  });

  test.each([
    ['a domain with no top-level part', (local: string) => `${local}@example`],
    ['a display name', (local: string) => `Name <${local}@example.com>`],
    ['two dots in a row', (local: string) => `${local}..x@example.com`],
    ['an IP address for a domain', (local: string) => `${local}@[1.2.3.4]`],
  ])('refuses an email with %s', async (_name, email) => {
    const res = await app.http
      .post('/auth/signup')
      .send({ email: email(uniqueLocalPart()), password: 'correct-horse-battery' });

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_email']);
  });

  test('takes an email with a plus tag and a subdomain, and trims the space around it', async () => {
    const email = `${uniqueLocalPart()}+tag@mail.example.co.uk`;

    const res = await app.http.post('/auth/signup').send({ email: ` ${email}\n`, password: 'correct-horse-battery' });

    expect([res.status, res.body.account?.email]).toEqual([201, email]);
  });
});

describe('LogIn', () => {
  test('returns a token for the right password', async () => {
    const { email, password } = await signUp(app);

    const res = await app.http.post('/auth/login').send({ email, password });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.token).not.toBe('');
  });

  test('matches the email regardless of case', async () => {
    const { email, password } = await signUp(app);

    const res = await app.http.post('/auth/login').send({ email: email.toUpperCase(), password });

    expect(res.status).toBe(200);
  });

  test('rejects a wrong password', async () => {
    const { email } = await signUp(app);

    const res = await app.http.post('/auth/login').send({ email, password: 'wrong-password' });

    expect([res.status, errorCode(res)]).toEqual([401, 'invalid_credentials']);
  });

  test('rejects an unknown email with the same error as a wrong password', async () => {
    const res = await app.http.post('/auth/login').send({ email: uniqueEmail(), password: 'correct-horse-battery' });

    expect([res.status, errorCode(res)]).toEqual([401, 'invalid_credentials']);
  });
});

// GET /users/me is the simplest authenticated endpoint, so it stands in for
// "any authenticated request" when testing the AuthGuard.
describe('AuthenticatedRequests', () => {
  const jwt = new JwtService();
  const someId = randomUUID();
  const now = () => Math.floor(Date.now() / 1000);
  // Signed as the Go API's token.go signs: HS256, with sub, iat and exp.
  const issue = (secret: string, ttlSeconds: number, sub = someId) =>
    jwt.sign({ sub, iat: now(), exp: now() + ttlSeconds }, { secret, algorithm: 'HS256' });

  let validToken: string;
  beforeAll(async () => {
    validToken = (await signUp(app)).token;
  });

  test('accepts a valid token', async () => {
    const res = await authed(app, 'get', '/users/me', validToken);

    expect(res.status).toBe(200);
  });

  test.each([
    { name: 'no Authorization header', header: () => '' },
    { name: 'not a Bearer token', header: () => `Basic ${validToken}` },
    { name: 'malformed token', header: () => 'Bearer not.a.jwt' },
    { name: 'expired token', header: () => `Bearer ${issue(TEST_JWT_SECRET, -60)}` },
    {
      name: 'token signed with another secret',
      header: () => `Bearer ${issue('a-different-secret-of-32-characters!', 3600)}`,
    },
    { name: 'token for an account that does not exist', header: () => `Bearer ${issue(TEST_JWT_SECRET, 3600)}` },
  ])('rejects $name', async ({ header }) => {
    const req = app.http.get('/users/me');
    const value = header();
    if (value !== '') req.set('Authorization', value);

    const res = await req;

    expect(res.status).toBe(401);
  });

  // Not in the Go tests: tokens must survive the switch from Go (ADR 0002).
  test('accepts a token signed as the Go API signs one', async () => {
    const { token } = await signUp(app);
    const accountId = (await authed(app, 'get', '/users/me', token)).body.id;

    const res = await authed(app, 'get', '/users/me', issue(TEST_JWT_SECRET, 3600, accountId));

    expect(res.status).toBe(200);
  });

  test('rejects a token without an expiry, as Go did', async () => {
    const forever = jwt.sign({ sub: someId, iat: now() }, { secret: TEST_JWT_SECRET, algorithm: 'HS256' });

    const res = await authed(app, 'get', '/users/me', forever);

    expect(res.status).toBe(401);
  });

  test('issues tokens with the claims the Go API issued', async () => {
    const { token } = await signUp(app);

    const [header, payload] = token
      .split('.')
      .slice(0, 2)
      .map((part) => JSON.parse(Buffer.from(part, 'base64url').toString()));

    expect(header).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(Object.keys(payload).sort()).toEqual(['exp', 'iat', 'sub']);
    // The test app's TOKEN_TTL_SECONDS is an hour (test/support/env.ts).
    expect(payload.exp - payload.iat).toBe(3600);
  });
});
