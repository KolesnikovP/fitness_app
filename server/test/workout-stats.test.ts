// Ported from backend/internal/workout/stats_test.go.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { type Json, objects, sessionExercises, setSessionTimes, statsOf, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

const send: ReturnType<typeof workouts>['send'] = (...args) => w.send(...args);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function wantStats(
  stats: Json,
  durationSeconds: number,
  volume: number,
  unit: string,
  exerciseCount: number,
  setCount: number,
) {
  expect(stats).toMatchObject({ durationSeconds, volumeUnit: unit, exerciseCount, setCount });
  expect(Math.abs(stats.volume - volume)).toBeLessThanOrEqual(1e-9);
}

/** t as RFC 3339, as Go's time.Format(time.RFC3339) wrote a UTC time. */
const rfc3339 = (t: Date) => t.toISOString().replace(/\.\d{3}Z$/, 'Z');

const totalsPath = (from: Date, to: Date) =>
  `/workouts/totals?from=${encodeURIComponent(rfc3339(from))}&to=${encodeURIComponent(rfc3339(to))}`;

describe('SessionStats', () => {
  /**
   * A workout of an hour and a half: 100 kg × 5 bench, 100 lb × 10 squat,
   * and two sets of pull-ups at bodyweight (0), which add no Volume but count
   * as Sets.
   */
  async function logMixedWorkout(token: string): Promise<string> {
    const id = await w.startSession(token);
    await w.logSetIn(token, id, await w.addExercise(token, id, 'Bench Press'), 100, 'kg', 5);
    await w.logSetIn(token, id, await w.addExercise(token, id, 'Back Squat'), 100, 'lb', 10);
    const pullUp = await w.addExercise(token, id, 'Pull-up');
    await w.logSetIn(token, id, pullUp, 0, 'kg', 10);
    await w.logSetIn(token, id, pullUp, 0, 'kg', 8);
    await w.finishSession(token, id);
    const started = new Date(Date.UTC(2026, 9, 28, 18));
    await setSessionTimes(id, started, new Date(started.getTime() + 90 * MINUTE));
    return id;
  }

  test('lists each finished session with its duration, Volume, exercise count and set count', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    await logMixedWorkout(token);

    const res = await send('get', '/workouts/sessions', token);

    wantStats(statsOf(objects(res.body, 'sessions')[0]), 90 * 60, 953.6, 'kg', 3, 4); // 500 kg + 1000 lb (453.59 kg)
  });

  test('leaves warm-ups out of Volume and the set count', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    await w.logTypedSet(token, id, bench, 60, 10, 'warmup');
    await w.logTypedSet(token, id, bench, 100, 5, 'normal');
    await w.logTypedSet(token, id, bench, 100, 4, 'failure');
    await w.logTypedSet(token, id, bench, 80, 5, 'drop');
    await w.finishSession(token, id);

    const list = await send('get', '/workouts/sessions', token);
    const detail = await send('get', `/workouts/sessions/${id}`, token);

    for (const [name, stats] of [
      ['list', statsOf(objects(list.body, 'sessions')[0])],
      ['detail', statsOf(detail.body)],
    ] as const) {
      // 500 + 400 + 400; not the 600 kg warm-up
      expect([name, stats.volume, stats.setCount]).toEqual([name, 1300, 3]);
    }
  });

  test("shows Volume in the user's unit preference", async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'lb');
    await logMixedWorkout(token);

    const res = await send('get', '/workouts/sessions', token);

    wantStats(statsOf(objects(res.body, 'sessions')[0]), 90 * 60, 2102.3, 'lb', 3, 4); // 500 kg (1102.31 lb) + 1000 lb
  });

  test("serves a session's detail with the same stats", async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const id = await logMixedWorkout(token);

    const res = await send('get', `/workouts/sessions/${id}`, token);

    expect(res.status).toBe(200);
    const got = sessionExercises(res);
    expect(got).toHaveLength(3);
    expect(objects(got[1], 'sets')).toHaveLength(1);
    wantStats(statsOf(res.body), 90 * 60, 953.6, 'kg', 3, 4);
  });

  test('has no stats while in progress', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    await w.logOneSet(token, id);

    const res = await send('get', `/workouts/sessions/${id}`, token);

    expect([res.status, res.body.stats]).toEqual([200, null]);
  });

  test("refuses another user's session", async () => {
    const owner = (await signUp(app)).token;
    const id = await logMixedWorkout(owner);
    const { token } = await signUp(app);

    const res = await send('get', `/workouts/sessions/${id}`, token);

    expect([res.status, errorCode(res)]).toEqual([404, 'session_not_found']);
  });

  test('follows a corrected set', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const id = await w.startSession(token);
    const setId = await w.logOneSet(token, id); // 100 kg × 5
    await send('patch', `/workouts/sessions/${id}/sets/${setId}`, token, { weight: 60, weightUnit: 'kg', reps: 5 });
    await w.finishSession(token, id);

    const res = await send('get', `/workouts/sessions/${id}`, token);

    expect(statsOf(res.body).volume).toBe(300);
  });
});

describe('SessionRoutineName', () => {
  test("names a session after its routine as it's named now, and leaves a freeform one unnamed", async () => {
    const { token } = await signUp(app);
    const slots = [
      {
        exerciseId: await w.exerciseId(token, 'Bench Press'),
        targetSets: 1,
        targetReps: 5,
        targetWeight: 100,
        weightUnit: 'kg',
      },
    ];
    const routine = await w.createRoutine(token, { name: 'Push day', slots });
    const fromRoutine = (await send('post', '/workouts/sessions', token, { routineId: routine })).body.id;
    const bench = sessionExercises(await send('get', `/workouts/sessions/${fromRoutine}`, token))[0];
    await w.logSetIn(token, fromRoutine, bench.id, 100, 'kg', 5);
    await w.finishSession(token, fromRoutine);
    await send('put', `/routines/${routine}`, token, { name: 'Chest day', slots });
    const freeform = await w.startSession(token);
    await w.logOneSet(token, freeform);
    await w.finishSession(token, freeform);

    const list = objects((await send('get', '/workouts/sessions', token)).body, 'sessions');
    const detail = await send('get', `/workouts/sessions/${fromRoutine}`, token);

    expect(list[1]).toMatchObject({ id: fromRoutine, routineName: 'Chest day' });
    expect(list[0]).toMatchObject({ id: freeform, routineName: null });
    expect(detail.body.routineName).toBe('Chest day');
  });
});

describe('WeeklyTotals', () => {
  const weekStart = new Date(Date.UTC(2026, 9, 26));
  const weekEnd = new Date(Date.UTC(2026, 10, 2));
  const at = (t: Date, ms: number) => new Date(t.getTime() + ms);

  /** Logs a finished session of the named exercises, each with one 50 kg × 10 set per entry, finished at finishedAt. */
  async function logFinishedAt(token: string, finishedAt: Date, ...exercises: string[]) {
    const id = await w.startSession(token);
    const added = new Map<string, string>();
    for (const name of exercises) {
      if (!added.has(name)) added.set(name, await w.addExercise(token, id, name));
      await w.logSetIn(token, id, added.get(name)!, 50, 'kg', 10);
    }
    await w.finishSession(token, id);
    await setSessionTimes(id, at(finishedAt, -HOUR), finishedAt);
  }

  test('totals the sessions finished in the range, and their sets per muscle group', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    await logFinishedAt(token, weekStart, 'Bench Press', 'Bench Press'); // First instant: in.
    await logFinishedAt(token, at(weekEnd, -1000), 'Back Squat', 'Back Squat', 'Back Squat', 'Bench Press'); // In.
    await logFinishedAt(token, weekEnd, 'Deadlift'); // Next week.
    await logFinishedAt(token, at(weekStart, -1000), 'Deadlift'); // Last week.
    await w.startSession(token); // In progress.
    const other = (await signUp(app)).token;
    await logFinishedAt(other, at(weekStart, HOUR), 'Plank');

    const res = await send('get', totalsPath(weekStart, weekEnd), token);

    expect(res.status).toBe(200);
    expect(res.body.sessionCount).toBe(2);
    expect([res.body.volume, res.body.volumeUnit]).toEqual([3000, 'kg']);
    expect(objects(res.body, 'setsPerMuscleGroup')).toEqual([
      { muscleGroup: 'chest', sets: 3 },
      { muscleGroup: 'quads', sets: 3 },
    ]);
  });

  test('leaves warm-ups out of the totals', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    await w.logTypedSet(token, id, bench, 40, 10, 'warmup');
    await w.logTypedSet(token, id, bench, 50, 10, 'normal');
    await w.finishSession(token, id);
    await setSessionTimes(id, at(weekStart, HOUR), at(weekStart, 2 * HOUR));

    const res = await send('get', totalsPath(weekStart, weekEnd), token);

    expect(res.body.volume).toBe(500);
    expect(objects(res.body, 'setsPerMuscleGroup')).toEqual([{ muscleGroup: 'chest', sets: 1 }]);
  });

  test('is empty for a week with no sessions', async () => {
    const { token } = await signUp(app);

    const res = await send('get', totalsPath(weekStart, weekEnd), token);

    expect([res.body.sessionCount, res.body.volume]).toEqual([0, 0]);
    expect(objects(res.body, 'setsPerMuscleGroup')).toHaveLength(0);
  });

  test('refuses a missing or backwards range', async () => {
    const { token } = await signUp(app);

    for (const path of [
      '/workouts/totals',
      '/workouts/totals?from=yesterday&to=today',
      totalsPath(weekEnd, weekStart),
    ]) {
      const res = await send('get', path, token);
      expect([path, res.status, errorCode(res)]).toEqual([path, 400, 'invalid_range']);
    }
  });
});
