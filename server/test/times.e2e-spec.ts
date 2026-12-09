// Every time the API sends is ISO 8601 UTC to the millisecond, as
// Date.toISOString() writes it. Postgres keeps microseconds; they are cut,
// not rounded.
import {
  currentSessionSchema,
  exerciseBestListSchema,
  exerciseProgressSchema,
  exerciseRecordsSchema,
  postListSchema,
  postSchema,
  routineListSchema,
  routineSchema,
  sessionListSchema,
  sessionSchema,
} from '@fitness/contracts';

import { signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { execSql } from './support/database';
import { workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

// Microsecond instants, as Postgres holds them, and the API's millisecond strings for them.
const STARTED = '2026-12-06 04:00:34.818565+00';
const STARTED_ISO = '2026-12-06T04:00:34.818Z';
const FINISHED = '2026-12-06 05:12:09.999999+00';
const FINISHED_ISO = '2026-12-06T05:12:09.999Z';

/** Logs a finished Bench Press Session at STARTED to FINISHED and returns its id. */
async function loggedSession(token: string): Promise<string> {
  const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
  await execSql('UPDATE workout_sessions SET started_at = $2, finished_at = $3 WHERE id = $1', [id, STARTED, FINISHED]);
  return id;
}

describe('Sessions', () => {
  test("a Session's startedAt and finishedAt are ISO UTC, to the millisecond", async () => {
    const { token } = await signUp(app);
    const id = await loggedSession(token);

    const res = await w.send('get', `/workouts/sessions/${id}`, token);

    expect(res.status).toBe(200);
    expect(sessionSchema.safeParse(res.body).success).toBe(true);
    expect([res.body.startedAt, res.body.finishedAt]).toEqual([STARTED_ISO, FINISHED_ISO]);
  });

  test('a Session in progress has a null finishedAt and an ISO startedAt', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    const res = await w.send('get', `/workouts/sessions/${id}`, token);

    expect(sessionSchema.safeParse(res.body).success).toBe(true);
    expect(res.body.startedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(res.body.finishedAt).toBeNull();
    const current = await w.send('get', '/workouts/sessions/current', token);
    expect(currentSessionSchema.safeParse(current.body).success).toBe(true);
    expect(current.body.session.startedAt).toBe(res.body.startedAt);
  });

  test('the contracts refuse a time with an offset, or no time at all', async () => {
    const { token } = await signUp(app);
    const res = await w.send('get', `/workouts/sessions/${await loggedSession(token)}`, token);

    for (const startedAt of ['2026-12-05T22:00:34.818565-06:00', '2026-12-06', 'yesterday']) {
      expect(sessionSchema.safeParse({ ...res.body, startedAt }).success).toBe(false);
    }
    expect(sessionSchema.safeParse({ ...res.body, finishedAt: 'later' }).success).toBe(false);
  });

  test("the list of finished Sessions sends each one's times as ISO UTC", async () => {
    const { token } = await signUp(app);
    await loggedSession(token);

    const res = await w.send('get', '/workouts/sessions', token);

    expect(sessionListSchema.safeParse(res.body).success).toBe(true);
    expect([res.body.sessions[0].startedAt, res.body.sessions[0].finishedAt]).toEqual([STARTED_ISO, FINISHED_ISO]);
  });
});

describe('Records and progress', () => {
  test("an Exercise's Bests and rep records were achieved at their Session's finish, as ISO UTC", async () => {
    const { token } = await signUp(app);
    await loggedSession(token);
    const bench = await w.exerciseId(token, 'Bench Press');

    const res = await w.send('get', `/workouts/exercises/${bench}/records`, token);

    expect(exerciseRecordsSchema.safeParse(res.body).success).toBe(true);
    expect([res.body.bests.estimated1RM.achievedAt, res.body.repRecords[0].achievedAt]).toEqual([
      FINISHED_ISO,
      FINISHED_ISO,
    ]);
  });

  test("each Exercise's best Set was achieved at its Session's finish, as ISO UTC", async () => {
    const { token } = await signUp(app);
    await loggedSession(token);

    const res = await w.send('get', '/workouts/records', token);

    expect(exerciseBestListSchema.safeParse(res.body).success).toBe(true);
    expect(res.body.exercises[0].best.achievedAt).toBe(FINISHED_ISO);
  });

  test("an Exercise's progress gives each Session's finish as ISO UTC", async () => {
    const { token } = await signUp(app);
    await loggedSession(token);

    const res = await w.progress(token, await w.exerciseId(token, 'Bench Press'));

    expect(exerciseProgressSchema.safeParse(res.body).success).toBe(true);
    expect(res.body.sessions[0].finishedAt).toBe(FINISHED_ISO);
  });
});

describe('Posts', () => {
  test("a Post's Session sends its times as ISO UTC, alone and listed", async () => {
    const { token } = await signUp(app);
    const id = await loggedSession(token);

    const one = await w.send('get', `/posts/${id}`, token);
    const list = await w.send('get', '/posts', token);

    expect(postSchema.safeParse(one.body).success).toBe(true);
    expect(postListSchema.safeParse(list.body).success).toBe(true);
    expect([one.body.session.startedAt, list.body.posts[0].session.finishedAt]).toEqual([STARTED_ISO, FINISHED_ISO]);
  });
});

describe('Routines', () => {
  test("a Routine's updatedAt is ISO UTC, to the millisecond, alone and listed", async () => {
    const { token } = await signUp(app);
    const exerciseId = await w.exerciseId(token, 'Bench Press');
    const id = await w.createRoutine(token, {
      name: 'Push day',
      slots: [{ exerciseId, targetSets: 3, targetReps: 10, targetWeight: 50, weightUnit: 'kg', supersetGroup: null }],
    });
    await execSql('UPDATE routines SET updated_at = $2 WHERE id = $1', [id, STARTED]);

    const one = await w.send('get', `/routines/${id}`, token);
    const list = await w.send('get', '/routines', token);

    expect(routineSchema.safeParse(one.body).success).toBe(true);
    expect(routineListSchema.safeParse(list.body).success).toBe(true);
    expect([one.body.updatedAt, list.body.routines[0].updatedAt]).toEqual([STARTED_ISO, STARTED_ISO]);
  });
});
