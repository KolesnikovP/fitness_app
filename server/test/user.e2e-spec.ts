// Ported from backend/internal/user/user_test.go.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { uniqueLocalPart } from './support/unique-email';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const getMe = (token: string) => app.http.get('/users/me').set('Authorization', `Bearer ${token}`);
const patchMe = (token: string, body: object) =>
  app.http.patch('/users/me').set('Authorization', `Bearer ${token}`).send(body);
/** Signs up with an email whose part before the @ is known, the name a User has until they choose one. */
async function signUpAs(local: string) {
  return signUp(app, `${local}@example.com`);
}

describe('GetMe', () => {
  test('a new account has no unit preference yet', async () => {
    const { email, token } = await signUp(app);

    const res = await getMe(token);

    expect(res.status).toBe(200);
    expect(res.body.email).toBe(email);
    expect(res.body).toHaveProperty('unitPreference', null);
  });

  test('requires a token', async () => {
    const res = await app.http.get('/users/me');

    expect(res.status).toBe(401);
  });
});

describe('SetUnitPreference', () => {
  test('sets and then changes the preference', async () => {
    const { token } = await signUp(app);

    for (const unit of ['kg', 'lb']) {
      const res = await patchMe(token, { unitPreference: unit });
      expect([res.status, res.body.unitPreference]).toEqual([200, unit]);

      const got = await getMe(token);
      expect(got.body.unitPreference).toBe(unit);
    }
  });

  test("only changes the caller's own profile", async () => {
    const mine = await signUp(app);
    const theirs = await signUp(app);

    await patchMe(mine.token, { unitPreference: 'kg' });

    const other = await getMe(theirs.token);
    expect(other.body.unitPreference).toBeNull();
  });

  test('refuses an update with nothing in it', async () => {
    const { token } = await signUp(app);

    const res = await patchMe(token, { unitPreference: null });

    expect([res.status, errorCode(res)]).toEqual([400, 'nothing_to_update']);
  });

  test.each(['stone', '', 'KG'])('rejects an invalid value (%j)', async (bad) => {
    const { token } = await signUp(app);

    const res = await patchMe(token, { unitPreference: bad });

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_unit_preference']);
  });

  test('requires a token', async () => {
    const res = await app.http.patch('/users/me').send({ unitPreference: 'kg' });

    expect(res.status).toBe(401);
  });
});

describe('ProfileName', () => {
  test('a new User is named after their email until they choose a name', async () => {
    const local = uniqueLocalPart();
    const { token } = await signUpAs(local);

    const res = await getMe(token);

    expect(res.body.name).toBe(local);
  });

  test('sets the name, trimmed, and keeps the unit preference', async () => {
    const { token } = await signUp(app);
    await patchMe(token, { unitPreference: 'lb' });

    const res = await patchMe(token, { name: '  Petr K  ' });

    expect([res.status, res.body.name, res.body.unitPreference]).toEqual([200, 'Petr K', 'lb']);
    expect((await getMe(token)).body.name).toBe('Petr K');
  });

  test('a cleared name goes back to the one from the email', async () => {
    const local = uniqueLocalPart();
    const { token } = await signUpAs(local);
    await patchMe(token, { name: 'Petr' });

    const res = await patchMe(token, { name: '   ' });

    expect([res.status, res.body.name]).toEqual([200, local]);
  });

  test('names are at most 50 characters', async () => {
    const { token } = await signUp(app);

    const ok = await patchMe(token, { name: 'é'.repeat(50) });
    const long = await patchMe(token, { name: 'é'.repeat(51) });

    expect(ok.status).toBe(200);
    expect([long.status, errorCode(long)]).toEqual([400, 'name_too_long']);
  });

  test('only renames the caller', async () => {
    const mine = await signUp(app);
    const theirLocal = uniqueLocalPart();
    const theirs = await signUpAs(theirLocal);

    await patchMe(mine.token, { name: 'Petr' });

    expect((await getMe(theirs.token)).body.name).toBe(theirLocal);
  });
});

// Not in user_test.go: Go's strings.TrimSpace, which takes U+0085 as space.
test('a name of only U+0085 clears it, as Go trimmed it', async () => {
  const local = uniqueLocalPart();
  const { token } = await signUpAs(local);

  const res = await patchMe(token, { name: '\u0085' });

  expect([res.status, res.body.name]).toEqual([200, local]);
});
