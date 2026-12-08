// Ported from backend/internal/workout/name_test.go, and name_internal_test.go
// as a unit test of givenName.
import { givenName } from '../src/workout/name';
import { loadLocation } from '../src/common/utils/time-zone';
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { getPost } from './support/posts';
import { objects, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

const send: ReturnType<typeof workouts>['send'] = (...args) => w.send(...args);

/** The shape of a freeform Session's name. */
const freeformName = /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day's (Morning|Afternoon|Evening|Night) Workout$/;

const rename = (token: string, id: string, name: string) => send('patch', `/workouts/sessions/${id}`, token, { name });

const sessionName = async (token: string, id: string) =>
  (await send('get', `/workouts/sessions/${id}`, token)).body.name;

/** A routine called name of one Bench Press slot, to create or replace it with. */
async function benchRoutine(token: string, name: string) {
  return {
    name,
    slots: [
      {
        exerciseId: await w.exerciseId(token, 'Bench Press'),
        targetSets: 3,
        targetReps: 5,
        targetWeight: 100,
        weightUnit: 'kg',
      },
    ],
  };
}

describe('SessionName', () => {
  test('a session from a routine is named after it', async () => {
    const { token } = await signUp(app);
    const routine = await w.createRoutine(token, await benchRoutine(token, 'Push day'));

    const res = await send('post', '/workouts/sessions', token, { routineId: routine });

    expect([res.status, res.body.name]).toEqual([201, 'Push day']);
  });

  test('a session from a routine with a long name gets its first 60 characters', async () => {
    const { token } = await signUp(app);
    const routine = await w.createRoutine(token, await benchRoutine(token, 'é'.repeat(100)));

    const res = await send('post', '/workouts/sessions', token, { routineId: routine });

    expect(res.body.name).toBe('é'.repeat(60));
  });

  test('a freeform session is named for the weekday and part of the day it started, where the user is', async () => {
    const east = (await signUp(app)).token;
    const west = (await signUp(app)).token;

    // UTC+14 and UTC-11 are always a day or more apart.
    const inKiribati = (await send('post', '/workouts/sessions', east, { timeZone: 'Pacific/Kiritimati' })).body.name;
    const inSamoa = (await send('post', '/workouts/sessions', west, { timeZone: 'Pacific/Pago_Pago' })).body.name;

    expect(inKiribati).toMatch(freeformName);
    expect(inSamoa).toMatch(freeformName);
    expect(inKiribati).not.toBe(inSamoa);
  });

  test('a freeform session started without a time zone, or an unknown one, is named in UTC', async () => {
    for (const body of [undefined, { timeZone: 'Mars/Olympus_Mons' }]) {
      const { token } = await signUp(app);
      const res = await send('post', '/workouts/sessions', token, body);
      expect(res.status).toBe(201);
      expect(res.body.name).toMatch(freeformName);
    }
  });

  test('a session can be renamed, in progress or finished, and History shows the name', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    let res = await rename(token, id, '  Leg day  ');
    expect([res.status, res.body.name]).toEqual([200, 'Leg day']);
    await w.logOneSet(token, id);
    await w.finishSession(token, id);
    res = await rename(token, id, 'Heavy legs 🦵');
    expect([res.status, res.body.name]).toEqual([200, 'Heavy legs 🦵']);

    expect(await sessionName(token, id)).toBe('Heavy legs 🦵');
    const history = objects((await send('get', '/workouts/sessions', token)).body, 'sessions');
    expect(history[0].name).toBe('Heavy legs 🦵');
    expect((await getPost(app, token, id)).session.name).toBe('Heavy legs 🦵');
  });

  test('a name is at most 60 characters', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    // Counted in characters, not bytes.
    const longest = '💪'.repeat(60);
    expect((await rename(token, id, longest)).status).toBe(200);
    const res = await rename(token, id, `${longest}!`);
    expect([res.status, errorCode(res)]).toEqual([400, 'name_too_long']);
    expect(await sessionName(token, id)).toBe(longest);
  });

  test('cleared, a name goes back to the one it was given', async () => {
    const { token } = await signUp(app);
    const routine = await w.createRoutine(token, await benchRoutine(token, 'Push day'));
    const id = (await send('post', '/workouts/sessions', token, { routineId: routine })).body.id;
    await rename(token, id, 'Chest only');

    const res = await rename(token, id, '   ');

    expect([res.status, res.body.name]).toEqual([200, 'Push day']);
  });

  test('a request without a name is refused, not taken as clearing it', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    await rename(token, id, 'Kept');

    const res = await send('patch', `/workouts/sessions/${id}`, token, {});

    expect([res.status, errorCode(res)]).toEqual([400, 'missing_name']);
    expect(await sessionName(token, id)).toBe('Kept');
  });

  test("renaming a session leaves its routine's name, and renaming the routine leaves its sessions'", async () => {
    const { token } = await signUp(app);
    const body = await benchRoutine(token, 'Push day');
    const routine = await w.createRoutine(token, body);
    const renamed = (await send('post', '/workouts/sessions', token, { routineId: routine })).body.id;
    await rename(token, renamed, 'Chest only');
    await w.logOneSet(token, renamed);
    await w.finishSession(token, renamed);
    const kept = (await send('post', '/workouts/sessions', token, { routineId: routine })).body.id;

    expect((await send('get', `/routines/${routine}`, token)).body.name).toBe('Push day');
    const res = await send('put', `/routines/${routine}`, token, { ...body, name: 'Upper A' });
    expect(res.status).toBe(200);
    expect(await sessionName(token, kept)).toBe('Push day');
    expect((await rename(token, kept, '')).body.name).toBe('Push day');
    expect(await sessionName(token, renamed)).toBe('Chest only');
  });

  test("another user's session can't be renamed", async () => {
    const owner = (await signUp(app)).token;
    const id = await w.startSession(owner);
    await rename(owner, id, 'Mine');
    const other = (await signUp(app)).token;

    const res = await rename(other, id, 'Theirs');

    expect([res.status, errorCode(res)]).toEqual([404, 'session_not_found']);
    expect(await sessionName(owner, id)).toBe('Mine');
  });
});

describe('GivenName', () => {
  const chicago = loadLocation('America/Chicago')!;

  test.each([
    ['', '2026-11-05T15:30:00Z', "Thursday's Morning Workout"], // 9:30
    ['', '2026-11-05T11:00:00Z', "Thursday's Morning Workout"], // 5:00
    ['', '2026-11-05T10:59:00Z', "Thursday's Night Workout"], // 4:59
    ['', '2026-11-05T18:00:00Z', "Thursday's Afternoon Workout"], // 12:00
    ['', '2026-11-05T23:00:00Z', "Thursday's Evening Workout"], // 17:00
    ['', '2026-11-06T03:00:00Z', "Thursday's Night Workout"], // 21:00
    ['', '2026-11-06T06:30:00Z', "Friday's Night Workout"], // 0:30
    ['Push day', '2026-11-05T15:30:00Z', 'Push day'],
    ['a'.repeat(100), '2026-11-05T15:30:00Z', 'a'.repeat(60)],
  ])('givenName(%j, %s in Chicago) is %j', (routine, at, want) => {
    expect(givenName(routine, Date.parse(at), chicago)).toBe(want);
  });
});
