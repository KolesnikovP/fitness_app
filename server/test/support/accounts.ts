import type { TestApp } from './app';
import { uniqueEmail } from './unique-email';
import { authed } from './http';

export interface SignedUp {
  email: string;
  password: string;
  token: string;
}

/** Creates a fresh account, with email if given, and returns its email, password and token. */
export async function signUp(app: TestApp, email = uniqueEmail()): Promise<SignedUp> {
  const password = 'correct-horse-battery';
  const res = await app.http.post('/auth/signup').send({ email, password });
  if (res.status !== 201 || typeof res.body.token !== 'string' || res.body.token === '') {
    throw new Error(`sign up: status ${res.status}, body ${JSON.stringify(res.body)}`);
  }
  return { email, password, token: res.body.token };
}

/** error.code from an error response, or undefined. */
export function errorCode(res: { body: unknown }): string | undefined {
  return (res.body as { error?: { code?: string } } | undefined)?.error?.code;
}

/** The ID of the account token belongs to, from GET /users/me. */
export async function accountId(app: TestApp, token: string): Promise<string> {
  return (await authed(app, 'get', '/users/me', token)).body.id;
}
