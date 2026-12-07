// Ported from backend/internal/workout/workout_test.go.
import { randomUUID } from 'node:crypto';

import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { type Json, objects, parseTime, sessionExercises, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

const send: ReturnType<typeof workouts>['send'] = (...args) => w.send(...args);

describe('StartSession', () => {
  test('starts an empty freeform session', async () => {
    const { token } = await signUp(app);
    const before = Date.now() - 1000;

    const res = await send('post', '/workouts/sessions', token);

    expect(res.status).toBe(201);
    expect(res.body.id).toEqual(expect.any(String));
    expect(parseTime(res.body.startedAt)).toBeGreaterThanOrEqual(before);
    expect(res.body.finishedAt).toBeNull();
    expect(sessionExercises(res)).toHaveLength(0);
  });

  test('refuses a second session while one is in progress', async () => {
    const { token } = await signUp(app);
    await w.startSession(token);

    const res = await send('post', '/workouts/sessions', token);

    expect([res.status, errorCode(res)]).toEqual([409, 'session_in_progress']);
  });

  test('requires a login', async () => {
    const res = await send('post', '/workouts/sessions', '');

    expect(res.status).toBe(401);
  });

  // Not in workout_test.go: Go decoded any body that was sent as JSON, so a
  // form is invalid_json, and no session starts.
  test('refuses a body that is not JSON, such as a form', async () => {
    const { token } = await signUp(app);

    const res = await app.http
      .post('/workouts/sessions')
      .set('Authorization', `Bearer ${token}`)
      .field('timeZone', 'Europe/Rome');

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_json']);
    expect((await send('get', '/workouts/sessions/current', token)).body.session).toBeNull();
  });
});

describe('CurrentSession', () => {
  test('returns the session in progress, to resume it', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    const res = await send('get', '/workouts/sessions/current', token);

    expect(res.status).toBe(200);
    expect(res.body.session?.id).toBe(id);
  });

  test('returns null when no session is in progress', async () => {
    const { token } = await signUp(app);

    const res = await send('get', '/workouts/sessions/current', token);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('session', null);
  });

  test("never returns another user's session", async () => {
    const owner = (await signUp(app)).token;
    await w.startSession(owner);
    const other = (await signUp(app)).token;

    const res = await send('get', '/workouts/sessions/current', other);

    expect(res.body.session).toBeNull();
  });
});

describe('AddExercise', () => {
  test('adds exercises in the order they were added', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    await w.addExercise(token, id, 'Deadlift');
    const res = await send('post', `/workouts/sessions/${id}/exercises`, token, {
      exerciseId: await w.exerciseId(token, 'Bench Press'),
    });

    expect(res.status).toBe(201);
    const got = sessionExercises(res);
    expect(got.map((e) => e.name)).toEqual(['Deadlift', 'Bench Press']);
    expect(got[1]).toMatchObject({ exerciseId: await w.exerciseId(token, 'Bench Press'), note: '' });
    expect(objects(got[1], 'sets')).toHaveLength(0);
  });

  test("adds the caller's own custom exercise", async () => {
    const { token } = await signUp(app);
    const custom = await w.createCustomExercise(token, 'Belt Squat');
    const id = await w.startSession(token);

    const res = await send('post', `/workouts/sessions/${id}/exercises`, token, { exerciseId: custom });

    expect(sessionExercises(res).map((e) => e.name)).toEqual(['Belt Squat']);
  });

  test("refuses another user's custom exercise", async () => {
    const other = (await signUp(app)).token;
    const custom = await w.createCustomExercise(other, 'Belt Squat');
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    const res = await send('post', `/workouts/sessions/${id}/exercises`, token, { exerciseId: custom });

    expect([res.status, errorCode(res)]).toEqual([404, 'exercise_not_found']);
  });

  test("refuses another user's session", async () => {
    const owner = (await signUp(app)).token;
    const id = await w.startSession(owner);
    const { token } = await signUp(app);

    const res = await send('post', `/workouts/sessions/${id}/exercises`, token, {
      exerciseId: await w.exerciseId(token, 'Deadlift'),
    });

    expect([res.status, errorCode(res)]).toEqual([404, 'session_not_found']);
  });
});

describe('LogSet', () => {
  test("logs sets in order, keeping the weight's unit and an optional note", async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    const path = `/workouts/sessions/${id}/exercises/${bench}/sets`;

    await send('post', path, token, { weight: 100, weightUnit: 'kg', reps: 5 });
    const res = await send('post', path, token, { weight: 102.5, weightUnit: 'kg', reps: 3, note: 'Paused reps' });

    expect(res.status).toBe(201);
    const sets = objects(sessionExercises(res)[0], 'sets');
    expect(sets).toHaveLength(2);
    expect(sets[0]).toMatchObject({ weight: 100, weightUnit: 'kg', reps: 5, note: '' });
    expect(sets[1]).toMatchObject({ weight: 102.5, reps: 3, note: 'Paused reps' });
  });

  test('logs a bodyweight set with no added weight, in pounds', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const pullUp = await w.addExercise(token, id, 'Pull-up');

    const res = await send('post', `/workouts/sessions/${id}/exercises/${pullUp}/sets`, token, {
      weight: 0,
      weightUnit: 'lb',
      reps: 12,
    });

    expect(objects(sessionExercises(res)[0], 'sets')[0]).toMatchObject({ weight: 0, weightUnit: 'lb', reps: 12 });
  });

  test('logs an optional RPE, in half steps from 1 to 10', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    const path = `/workouts/sessions/${id}/exercises/${bench}/sets`;

    await send('post', path, token, { weight: 100, weightUnit: 'kg', reps: 5 });
    await send('post', path, token, { weight: 100, weightUnit: 'kg', reps: 5, rpe: null });
    await send('post', path, token, { weight: 100, weightUnit: 'kg', reps: 5, rpe: 1 });
    const res = await send('post', path, token, { weight: 100, weightUnit: 'kg', reps: 5, rpe: 8.5 });

    expect(res.status).toBe(201);
    const sets = objects(sessionExercises(res)[0], 'sets');
    expect(sets).toHaveLength(4);
    sets.forEach((s) => expect(s).toHaveProperty('rpe'));
    expect(sets.map((s) => s.rpe)).toEqual([null, null, 1, 8.5]);
  });

  test('logs a Set type, normal unless given', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    const path = `/workouts/sessions/${id}/exercises/${bench}/sets`;

    await send('post', path, token, { weight: 60, weightUnit: 'kg', reps: 10 });
    let res;
    for (const type of ['warmup', 'normal', 'failure', 'drop']) {
      res = await send('post', path, token, { weight: 60, weightUnit: 'kg', reps: 10, type });
      expect(res.status).toBe(201);
    }

    expect(objects(sessionExercises(res!)[0], 'sets').map((s) => s.type)).toEqual([
      'normal',
      'warmup',
      'normal',
      'failure',
      'drop',
    ]);
  });

  test.each([
    ['unknown Set type', { weight: 100, weightUnit: 'kg', reps: 5, type: 'cooldown' }, 'invalid_set_type'],
    ['missing weight', { weightUnit: 'kg', reps: 5 }, 'invalid_weight'],
    ['negative weight', { weight: -1, weightUnit: 'kg', reps: 5 }, 'invalid_weight'],
    ['weight too large', { weight: 10000, weightUnit: 'kg', reps: 5 }, 'invalid_weight'],
    ['unknown unit', { weight: 100, weightUnit: 'stone', reps: 5 }, 'invalid_weight_unit'],
    ['missing reps', { weight: 100, weightUnit: 'kg' }, 'invalid_reps'],
    ['zero reps', { weight: 100, weightUnit: 'kg', reps: 0 }, 'invalid_reps'],
    ['note too long', { weight: 100, weightUnit: 'kg', reps: 5, note: 'a'.repeat(501) }, 'invalid_note'],
    ['RPE below 1', { weight: 100, weightUnit: 'kg', reps: 5, rpe: 0 }, 'invalid_rpe'],
    ['RPE above 10', { weight: 100, weightUnit: 'kg', reps: 5, rpe: 10.5 }, 'invalid_rpe'],
    ['RPE between half steps', { weight: 100, weightUnit: 'kg', reps: 5, rpe: 7.3 }, 'invalid_rpe'],
  ])('rejects %s', async (_name, body, code) => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');

    const res = await send('post', `/workouts/sessions/${id}/exercises/${bench}/sets`, token, body);

    expect([res.status, errorCode(res)]).toEqual([400, code]);
  });

  test('refuses an exercise from another session', async () => {
    const { token } = await signUp(app);
    const first = await w.startSession(token);
    const bench = await w.addExercise(token, first, 'Bench Press');
    await w.logSet(token, first, bench, 100, 5);
    await w.finishSession(token, first);
    const second = await w.startSession(token);

    const res = await send('post', `/workouts/sessions/${second}/exercises/${bench}/sets`, token, {
      weight: 100,
      weightUnit: 'kg',
      reps: 5,
    });

    expect([res.status, errorCode(res)]).toEqual([404, 'session_exercise_not_found']);
  });
});

describe('ExerciseNote', () => {
  test('sets and clears the note on a session exercise', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    const path = `/workouts/sessions/${id}/exercises/${bench}`;

    let res = await send('patch', path, token, { note: '  Elbows tucked  ' });

    expect(res.status).toBe(200);
    expect(sessionExercises(res)[0].note).toBe('Elbows tucked');

    res = await send('patch', path, token, { note: '' });
    expect(sessionExercises(res)[0].note).toBe('');
  });

  test("rejects a note that's too long", async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');

    const res = await send('patch', `/workouts/sessions/${id}/exercises/${bench}`, token, { note: 'a'.repeat(501) });

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_note']);
  });

  test('refuses an unknown session exercise', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    const res = await send('patch', `/workouts/sessions/${id}/exercises/${randomUUID()}`, token, { note: 'x' });

    expect([res.status, errorCode(res)]).toEqual([404, 'session_exercise_not_found']);
  });
});

describe('FinishSession', () => {
  test('records the completion time and ends the session', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    await w.logSet(token, id, bench, 100, 5);

    const res = await w.finishSession(token, id);

    const started = parseTime(res.body.startedAt);
    const finished = parseTime(res.body.finishedAt);
    expect(finished).toBeGreaterThanOrEqual(started);
    expect(Date.now() - finished).toBeLessThan(60_000);
    const got = sessionExercises(res);
    expect(got).toHaveLength(1);
    expect(objects(got[0], 'sets')).toHaveLength(1);
    const current = await send('get', '/workouts/sessions/current', token);
    expect(current.body.session).toBeNull();
    await w.startSession(token); // A new one can start.
  });

  test('refuses to finish a session with no sets', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    await w.addExercise(token, id, 'Bench Press');

    const res = await send('post', `/workouts/sessions/${id}/finish`, token);

    expect([res.status, errorCode(res)]).toEqual([400, 'session_empty']);
  });

  test('refuses changes once finished', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    await w.logSet(token, id, bench, 100, 5);
    await w.finishSession(token, id);

    for (const [path, body] of [
      [`/workouts/sessions/${id}/finish`, undefined],
      [`/workouts/sessions/${id}/exercises`, { exerciseId: await w.exerciseId(token, 'Deadlift') }],
      [`/workouts/sessions/${id}/exercises/${bench}/sets`, { weight: 100, weightUnit: 'kg', reps: 5 }],
    ] as const) {
      const res = await send('post', path, token, body);
      expect([path, res.status, errorCode(res)]).toEqual([path, 409, 'session_finished']);
    }
  });

  test("refuses another user's session", async () => {
    const owner = (await signUp(app)).token;
    const id = await w.startSession(owner);
    const { token } = await signUp(app);

    const res = await send('post', `/workouts/sessions/${id}/finish`, token);

    expect([res.status, errorCode(res)]).toEqual([404, 'session_not_found']);
  });
});

describe('DiscardSession', () => {
  test('deletes the session in progress', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    await w.addExercise(token, id, 'Bench Press');

    const res = await send('delete', `/workouts/sessions/${id}`, token);

    expect(res.status).toBe(204);
    const current = await send('get', '/workouts/sessions/current', token);
    expect(current.body.session).toBeNull();
  });

  test('keeps finished sessions', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    await w.logSet(token, id, bench, 100, 5);
    await w.finishSession(token, id);

    const res = await send('delete', `/workouts/sessions/${id}`, token);

    expect([res.status, errorCode(res)]).toEqual([409, 'session_finished']);
  });

  test("refuses another user's session", async () => {
    const owner = (await signUp(app)).token;
    const id = await w.startSession(owner);
    const { token } = await signUp(app);

    const res = await send('delete', `/workouts/sessions/${id}`, token);

    expect([res.status, errorCode(res)]).toEqual([404, 'session_not_found']);
  });
});

describe('SessionHistory', () => {
  test("lists the caller's finished sessions, newest first", async () => {
    const { token } = await signUp(app);
    const older = await w.startSession(token);
    await w.logSet(token, older, await w.addExercise(token, older, 'Back Squat'), 140, 5);
    await w.finishSession(token, older);
    const newer = await w.startSession(token);
    await w.logSet(token, newer, await w.addExercise(token, newer, 'Deadlift'), 180, 3);
    await w.addExercise(token, newer, 'Pull-up');
    await w.addExercise(token, newer, 'Deadlift'); // Listed once.
    await w.finishSession(token, newer);
    await w.startSession(token); // In progress, so not history yet.
    const other = (await signUp(app)).token;
    const otherId = await w.startSession(other);
    await w.logSet(other, otherId, await w.addExercise(other, otherId, 'Plank'), 0, 1);
    await w.finishSession(other, otherId);

    const res = await send('get', '/workouts/sessions', token);

    expect(res.status).toBe(200);
    const list = objects(res.body, 'sessions');
    expect(list.map((s) => s.id)).toEqual([newer, older]);
    expect(list[0].exerciseNames).toEqual(['Deadlift', 'Pull-up']);
    expect(parseTime(list[0].finishedAt)).toBeGreaterThanOrEqual(parseTime(list[0].startedAt));
  });

  test('is empty before any session is finished', async () => {
    const { token } = await signUp(app);

    const res = await send('get', '/workouts/sessions', token);

    expect(objects(res.body, 'sessions')).toHaveLength(0);
  });
});

describe('Superset', () => {
  test('groups two exercises into a superset', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    const row = await w.addExercise(token, id, 'Barbell Row');
    await w.addExercise(token, id, 'Plank');

    const res = await send('post', `/workouts/sessions/${id}/supersets`, token, { sessionExerciseIds: [bench, row] });

    expect(res.status).toBe(201);
    const got = sessionExercises(res);
    expect(got[0].supersetId).toEqual(expect.any(String));
    expect(got[1].supersetId).toBe(got[0].supersetId);
    expect(got[2]).toHaveProperty('supersetId', null);
  });

  test('groups three or more exercises into one superset', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const ids = [
      await w.addExercise(token, id, 'Bench Press'),
      await w.addExercise(token, id, 'Barbell Row'),
      await w.addExercise(token, id, 'Pull-up'),
      await w.addExercise(token, id, 'Plank'),
    ];

    const res = await send('post', `/workouts/sessions/${id}/supersets`, token, { sessionExerciseIds: ids });

    expect(res.status).toBe(201);
    const got = sessionExercises(res);
    expect(got[0].supersetId).not.toBeNull();
    expect(got.map((e) => e.supersetId)).toEqual(Array(4).fill(got[0].supersetId));
  });

  test('keeps separate supersets apart', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const a = await w.addExercise(token, id, 'Bench Press');
    const b = await w.addExercise(token, id, 'Barbell Row');
    const c = await w.addExercise(token, id, 'Back Squat');
    const d = await w.addExercise(token, id, 'Pull-up');

    await w.createSuperset(token, id, a, b);
    const res = await w.createSuperset(token, id, c, d);

    const got = sessionExercises(res);
    expect(got[0].supersetId).not.toBe(got[2].supersetId);
    expect(got[2].supersetId).toBe(got[3].supersetId);
  });

  test.each<[string, (bench: string, row: string) => unknown]>([
    ['a single exercise', (bench) => [bench]],
    ['the same exercise twice', (bench) => [bench, bench]],
    ['no exercises', () => []],
    ['a missing list', () => null],
  ])('rejects %s', async (_name, ids) => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    const row = await w.addExercise(token, id, 'Barbell Row');

    const res = await send('post', `/workouts/sessions/${id}/supersets`, token, {
      sessionExerciseIds: ids(bench, row),
    });

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_superset']);
    expect((await w.currentExercises(token))[0].supersetId).toBeNull();
  });

  test('refuses an exercise already in a superset', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const a = await w.addExercise(token, id, 'Bench Press');
    const b = await w.addExercise(token, id, 'Barbell Row');
    const c = await w.addExercise(token, id, 'Plank');
    await w.createSuperset(token, id, a, b);

    const res = await send('post', `/workouts/sessions/${id}/supersets`, token, { sessionExerciseIds: [b, c] });

    expect([res.status, errorCode(res)]).toEqual([409, 'already_in_superset']);
    expect((await w.currentExercises(token))[2].supersetId).toBeNull();
  });

  test('refuses an exercise from another session', async () => {
    const { token } = await signUp(app);
    const first = await w.startSession(token);
    const old = await w.addExercise(token, first, 'Bench Press');
    await w.logSet(token, first, old, 100, 5);
    await w.finishSession(token, first);
    const second = await w.startSession(token);
    const row = await w.addExercise(token, second, 'Barbell Row');

    const res = await send('post', `/workouts/sessions/${second}/supersets`, token, { sessionExerciseIds: [old, row] });

    expect([res.status, errorCode(res)]).toEqual([404, 'session_exercise_not_found']);
  });

  test('records on each set the superset it was logged in', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    const row = await w.addExercise(token, id, 'Barbell Row');
    await w.logSet(token, id, bench, 100, 5); // Before grouping.
    const superset: string = sessionExercises(await w.createSuperset(token, id, bench, row))[0].supersetId;
    await w.logSet(token, id, bench, 100, 5);
    await w.logSet(token, id, row, 80, 8);

    const res = await send('delete', `/workouts/sessions/${id}/supersets/${superset}`, token);

    expect(res.status).toBe(200);
    await w.logSet(token, id, bench, 100, 5); // After ungrouping.
    const got = await w.currentExercises(token);
    expect([got[0].supersetId, got[1].supersetId]).toEqual([null, null]);
    const benchSets = objects(got[0], 'sets');
    benchSets.forEach((s) => expect(s).toHaveProperty('supersetId'));
    expect(benchSets.map((s) => s.supersetId)).toEqual([null, superset, null]);
    expect(objects(got[1], 'sets')[0].supersetId).toBe(superset);
  });

  test('refuses to ungroup an unknown superset', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    const res = await send('delete', `/workouts/sessions/${id}/supersets/${randomUUID()}`, token);

    expect([res.status, errorCode(res)]).toEqual([404, 'superset_not_found']);
  });

  test('refuses changes to a finished session', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    const row = await w.addExercise(token, id, 'Barbell Row');
    await w.logSet(token, id, bench, 100, 5);
    await w.finishSession(token, id);

    const res = await send('post', `/workouts/sessions/${id}/supersets`, token, { sessionExerciseIds: [bench, row] });

    expect([res.status, errorCode(res)]).toEqual([409, 'session_finished']);
  });
});

describe('EditSet', () => {
  test('corrects a logged set in place, keeping its order and superset', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    const row = await w.addExercise(token, id, 'Barbell Row');
    const superset = sessionExercises(await w.createSuperset(token, id, bench, row))[0].supersetId;
    await w.logSet(token, id, bench, 100, 5);
    await w.logSet(token, id, bench, 100, 5);
    const setId = objects((await w.currentExercises(token))[0], 'sets')[0].id;
    await send('delete', `/workouts/sessions/${id}/supersets/${superset}`, token);

    const res = await send('patch', `/workouts/sessions/${id}/sets/${setId}`, token, {
      weight: 105,
      weightUnit: 'lb',
      reps: 4,
      rpe: 9,
      note: '  Fixed  ',
    });

    expect(res.status).toBe(200);
    const sets = objects(sessionExercises(res)[0], 'sets');
    expect(sets[0]).toMatchObject({ id: setId, weight: 105, weightUnit: 'lb', reps: 4, rpe: 9, note: 'Fixed' });
    expect(sets[0].supersetId).toBe(superset);
    expect(sets).toHaveLength(2);
    expect(sets[1].reps).toBe(5);
  });

  test("clears the RPE when it's left blank", async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    let res = await send('post', `/workouts/sessions/${id}/exercises/${bench}/sets`, token, {
      weight: 100,
      weightUnit: 'kg',
      reps: 5,
      rpe: 8,
    });
    const setId = objects(sessionExercises(res)[0], 'sets')[0].id;

    res = await send('patch', `/workouts/sessions/${id}/sets/${setId}`, token, {
      weight: 100,
      weightUnit: 'kg',
      reps: 5,
    });

    expect(objects(sessionExercises(res)[0], 'sets')[0].rpe).toBeNull();
  });

  test("corrects a Set's type, and a blank type makes it normal", async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const setId = await w.logOneSet(token, id);
    const path = `/workouts/sessions/${id}/sets/${setId}`;

    let res = await send('patch', path, token, { weight: 100, weightUnit: 'kg', reps: 5, type: 'warmup' });
    expect(objects(sessionExercises(res)[0], 'sets')[0].type).toBe('warmup');

    res = await send('patch', path, token, { weight: 100, weightUnit: 'kg', reps: 5 });
    expect(objects(sessionExercises(res)[0], 'sets')[0].type).toBe('normal');
  });

  test('validates the set as logging does', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const setId = await w.logOneSet(token, id);

    const res = await send('patch', `/workouts/sessions/${id}/sets/${setId}`, token, {
      weight: 100,
      weightUnit: 'kg',
      reps: 0,
    });

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_reps']);
  });

  test('refuses a set from another session', async () => {
    const { token } = await signUp(app);
    const first = await w.startSession(token);
    const setId = await w.logOneSet(token, first);
    await w.finishSession(token, first);
    const second = await w.startSession(token);

    const res = await send('patch', `/workouts/sessions/${second}/sets/${setId}`, token, {
      weight: 100,
      weightUnit: 'kg',
      reps: 5,
    });

    expect([res.status, errorCode(res)]).toEqual([404, 'set_not_found']);
  });

  test('refuses changes to a finished session', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const setId = await w.logOneSet(token, id);
    await w.finishSession(token, id);

    const res = await send('patch', `/workouts/sessions/${id}/sets/${setId}`, token, {
      weight: 100,
      weightUnit: 'kg',
      reps: 5,
    });

    expect([res.status, errorCode(res)]).toEqual([409, 'session_finished']);
  });
});

describe('DeleteSet', () => {
  test('deletes a set, leaving the others in order', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    for (const reps of [5, 4, 3]) await w.logSet(token, id, bench, 100, reps);
    const middle = objects((await w.currentExercises(token))[0], 'sets')[1].id;

    const res = await send('delete', `/workouts/sessions/${id}/sets/${middle}`, token);

    expect(res.status).toBe(200);
    expect(objects(sessionExercises(res)[0], 'sets').map((s) => s.reps)).toEqual([5, 3]);
  });

  test('refuses an unknown set', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    const res = await send('delete', `/workouts/sessions/${id}/sets/${randomUUID()}`, token);

    expect([res.status, errorCode(res)]).toEqual([404, 'set_not_found']);
  });

  test("never deletes another user's set", async () => {
    const owner = (await signUp(app)).token;
    const ownerSession = await w.startSession(owner);
    const setId = await w.logOneSet(owner, ownerSession);
    const other = (await signUp(app)).token;
    const otherSession = await w.startSession(other);

    const res = await send('delete', `/workouts/sessions/${otherSession}/sets/${setId}`, other);

    expect(res.status).toBe(404);
    expect(objects((await w.currentExercises(owner))[0], 'sets')).toHaveLength(1);
  });

  test('refuses changes to a finished session', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const setId = await w.logOneSet(token, id);
    await w.finishSession(token, id);

    const res = await send('delete', `/workouts/sessions/${id}/sets/${setId}`, token);

    expect([res.status, errorCode(res)]).toEqual([409, 'session_finished']);
  });
});

describe('StartSessionFromRoutine', () => {
  test("pre-populates the session with the routine's slots and their targets", async () => {
    const { token } = await signUp(app);
    const routine = await w.createRoutine(token, {
      name: 'Push day',
      slots: [
        {
          exerciseId: await w.exerciseId(token, 'Bench Press'),
          targetSets: 3,
          targetReps: 5,
          targetWeight: 100,
          weightUnit: 'kg',
          restSeconds: 180,
          note: 'Pause on the chest',
        },
        {
          exerciseId: await w.exerciseId(token, 'Lat Pulldown'),
          targetSets: 3,
          targetReps: 10,
          targetWeight: 120,
          weightUnit: 'lb',
          supersetGroup: 1,
        },
        {
          exerciseId: await w.exerciseId(token, 'Overhead Press'),
          targetSets: 3,
          targetReps: 8,
          targetWeight: 40,
          weightUnit: 'kg',
          supersetGroup: 1,
        },
      ],
    });

    const res = await send('post', '/workouts/sessions', token, { routineId: routine });

    expect(res.status).toBe(201);
    expect(res.body.routineId).toBe(routine);
    const got = sessionExercises(res);
    expect(got.map((e) => e.name)).toEqual(['Bench Press', 'Lat Pulldown', 'Overhead Press']);
    expect(got[0].target).toMatchObject({
      sets: 3,
      reps: 5,
      weight: 100,
      weightUnit: 'kg',
      restSeconds: 180,
      note: 'Pause on the chest',
    });
    expect(got[0].note).toBe('');
    expect(objects(got[0], 'sets')).toHaveLength(0);
    expect(got[1].target).toMatchObject({ weightUnit: 'lb', restSeconds: null });
    expect(got[0].supersetId).toBeNull();
    expect(got[1].supersetId).not.toBeNull();
    expect(got[2].supersetId).toBe(got[1].supersetId);
  });

  test('a freeform session has no routine or targets', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    await w.addExercise(token, id, 'Deadlift');

    const res = await send('get', '/workouts/sessions/current', token);
    const session: Json = res.body.session;
    expect(session).toHaveProperty('routineId', null);
    expect(objects(session, 'exercises')[0]).toHaveProperty('target', null);
  });

  test('logs actual sets alongside the planned target', async () => {
    const { token } = await signUp(app);
    const routine = await w.createRoutine(token, {
      name: 'Push day',
      slots: [
        {
          exerciseId: await w.exerciseId(token, 'Bench Press'),
          targetSets: 3,
          targetReps: 5,
          targetWeight: 100,
          weightUnit: 'kg',
        },
      ],
    });
    let res = await send('post', '/workouts/sessions', token, { routineId: routine });
    const id = res.body.id;
    const bench = sessionExercises(res)[0].id;

    res = await send('post', `/workouts/sessions/${id}/exercises/${bench}/sets`, token, {
      weight: 97.5,
      weightUnit: 'kg',
      reps: 6,
      rpe: 9,
    });

    expect(res.status).toBe(201);
    const exercise = sessionExercises(res)[0];
    expect(exercise.target).toMatchObject({ weight: 100, reps: 5 });
    const sets = objects(exercise, 'sets');
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ weight: 97.5, reps: 6, rpe: 9 });
  });

  test('keeps the targets it started with when the routine is edited or deleted', async () => {
    const { token } = await signUp(app);
    const bench = {
      exerciseId: await w.exerciseId(token, 'Bench Press'),
      targetSets: 3,
      targetReps: 5,
      targetWeight: 100,
      weightUnit: 'kg',
    };
    const routine = await w.createRoutine(token, { name: 'Push day', slots: [bench] });
    await send('post', '/workouts/sessions', token, { routineId: routine });

    const edit = await send('put', `/routines/${routine}`, token, {
      name: 'Push day',
      slots: [{ ...bench, targetWeight: 110 }],
    });
    expect(edit.status).toBe(200);
    expect((await w.currentExercises(token))[0].target.weight).toBe(100);

    await send('delete', `/routines/${routine}`, token);
    const res = await send('get', '/workouts/sessions/current', token);
    const session: Json = res.body.session;
    expect(session.routineId).toBeNull();
    expect(objects(session, 'exercises')[0].target.weight).toBe(100);
  });

  test("refuses another user's routine", async () => {
    const owner = (await signUp(app)).token;
    const routine = await w.createRoutine(owner, {
      name: 'Push day',
      slots: [
        {
          exerciseId: await w.exerciseId(owner, 'Bench Press'),
          targetSets: 3,
          targetReps: 5,
          targetWeight: 100,
          weightUnit: 'kg',
        },
      ],
    });
    const { token } = await signUp(app);

    const res = await send('post', '/workouts/sessions', token, { routineId: routine });

    expect([res.status, errorCode(res)]).toEqual([404, 'routine_not_found']);
  });

  test('refuses while another session is in progress', async () => {
    const { token } = await signUp(app);
    const routine = await w.createRoutine(token, {
      name: 'Push day',
      slots: [
        {
          exerciseId: await w.exerciseId(token, 'Bench Press'),
          targetSets: 3,
          targetReps: 5,
          targetWeight: 100,
          weightUnit: 'kg',
        },
      ],
    });
    await w.startSession(token);

    const res = await send('post', '/workouts/sessions', token, { routineId: routine });

    expect([res.status, errorCode(res)]).toEqual([409, 'session_in_progress']);
  });
});

describe('SaveSessionAsRoutine', () => {
  test("saves a finished session's logged exercises as a new routine", async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    await w.logSet(token, id, bench, 100, 5);
    await w.logSet(token, id, bench, 105, 3);
    await w.addExercise(token, id, 'Deadlift'); // No sets: left out.
    const pulldown = await w.addExercise(token, id, 'Lat Pulldown');
    const press = await w.addExercise(token, id, 'Overhead Press');
    await w.createSuperset(token, id, pulldown, press);
    await w.logSet(token, id, pulldown, 60, 10);
    await w.logSet(token, id, press, 40, 8);
    await w.finishSession(token, id);

    const res = await send('post', `/workouts/sessions/${id}/routine`, token, { name: ' Saturday push ' });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Saturday push');
    const slots = objects(res.body, 'slots');
    expect(slots.map((s) => s.name)).toEqual(['Bench Press', 'Lat Pulldown', 'Overhead Press']);
    // The target is as many sets as were logged, at the last set's weight and reps.
    expect(slots[0]).toMatchObject({
      targetSets: 2,
      targetReps: 3,
      targetWeight: 105,
      weightUnit: 'kg',
      supersetGroup: null,
    });
    expect([slots[1].supersetGroup, slots[2].supersetGroup]).toEqual([1, 1]);

    const list = await send('get', '/routines', token);
    expect(objects(list.body, 'routines').map((r) => r.id)).toEqual([res.body.id]);
  });

  test('plans from the normal and failure Sets, leaving out warm-ups and drops', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    await w.logTypedSet(token, id, bench, 60, 10, 'warmup');
    await w.logTypedSet(token, id, bench, 100, 5, 'normal');
    await w.logTypedSet(token, id, bench, 100, 4, 'failure');
    await w.logTypedSet(token, id, bench, 80, 8, 'drop');
    await w.finishSession(token, id);

    const res = await send('post', `/workouts/sessions/${id}/routine`, token, { name: 'Bench day' });

    expect(objects(res.body, 'slots')[0]).toMatchObject({ targetSets: 2, targetReps: 4, targetWeight: 100 });
  });

  test('refuses a session still in progress', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    await w.logOneSet(token, id);

    const res = await send('post', `/workouts/sessions/${id}/routine`, token, { name: 'Too soon' });

    expect([res.status, errorCode(res)]).toEqual([409, 'session_not_finished']);
  });

  test('refuses a blank name', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    await w.logOneSet(token, id);
    await w.finishSession(token, id);

    const res = await send('post', `/workouts/sessions/${id}/routine`, token, { name: ' ' });

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_name']);
  });

  test("refuses another user's session", async () => {
    const owner = (await signUp(app)).token;
    const id = await w.startSession(owner);
    await w.logOneSet(owner, id);
    await w.finishSession(owner, id);
    const { token } = await signUp(app);

    const res = await send('post', `/workouts/sessions/${id}/routine`, token, { name: 'Mine now' });

    expect([res.status, errorCode(res)]).toEqual([404, 'session_not_found']);
  });
});

describe('SwapExercise', () => {
  /**
   * Starts a session from a routine planning Bench Press, with Dumbbell
   * Bench Press and Push-up as its substitutes, and returns the routine's id,
   * the session's id and the Bench Press session exercise's id.
   */
  async function startWithSubstitutes(token: string): Promise<[string, string, string]> {
    const routine = await w.createRoutine(token, {
      name: 'Push day',
      slots: [
        {
          exerciseId: await w.exerciseId(token, 'Bench Press'),
          targetSets: 3,
          targetReps: 5,
          targetWeight: 100,
          weightUnit: 'kg',
          substituteIds: [await w.exerciseId(token, 'Dumbbell Bench Press'), await w.exerciseId(token, 'Push-up')],
        },
      ],
    });
    const res = await send('post', '/workouts/sessions', token, { routineId: routine });
    if (res.status !== 201) throw new Error(`start session: status ${res.status}, body ${JSON.stringify(res.body)}`);
    return [routine, res.body.id, sessionExercises(res)[0].id];
  }

  const swap = (token: string, sessionId: string, sessionExerciseId: string, exerciseId: string) =>
    send('patch', `/workouts/sessions/${sessionId}/exercises/${sessionExerciseId}`, token, { exerciseId });

  test("a session from a routine carries each slot's substitutes", async () => {
    const { token } = await signUp(app);
    await startWithSubstitutes(token);

    const bench = (await w.currentExercises(token))[0];

    expect(bench.planned).toEqual({ exerciseId: bench.exerciseId, name: 'Bench Press' });
    expect(objects(bench, 'substitutes').map((s) => s.name)).toEqual(['Dumbbell Bench Press', 'Push-up']);
  });

  test('swaps to a substitute, and later sets record it', async () => {
    const { token } = await signUp(app);
    const [, id, bench] = await startWithSubstitutes(token);
    await w.logSet(token, id, bench, 100, 5);
    const dumbbell = await w.exerciseId(token, 'Dumbbell Bench Press');

    const res = await swap(token, id, bench, dumbbell);

    expect(res.status).toBe(200);
    const got = sessionExercises(res)[0];
    expect(got).toMatchObject({ exerciseId: dumbbell, name: 'Dumbbell Bench Press' });
    expect(got.planned.name).toBe('Bench Press');
    expect(got.target.sets).toBe(3);

    await w.logSet(token, id, bench, 30, 10);
    const sets = objects((await w.currentExercises(token))[0], 'sets');
    expect(sets.map((s) => s.name)).toEqual(['Bench Press', 'Dumbbell Bench Press']);
    expect(sets[1].exerciseId).toBe(dumbbell);
  });

  test('swaps back to the planned exercise', async () => {
    const { token } = await signUp(app);
    const [, id, bench] = await startWithSubstitutes(token);
    await swap(token, id, bench, await w.exerciseId(token, 'Push-up'));

    const res = await swap(token, id, bench, await w.exerciseId(token, 'Bench Press'));

    expect(res.status).toBe(200);
    expect(sessionExercises(res)[0].name).toBe('Bench Press');
  });

  test("replaces a planned exercise with any exercise, keeping the slot's target", async () => {
    const { token } = await signUp(app);
    const [, id, bench] = await startWithSubstitutes(token);
    const deadlift = await w.exerciseId(token, 'Deadlift');

    const res = await swap(token, id, bench, deadlift);

    expect(res.status).toBe(200);
    const got = sessionExercises(res)[0];
    expect(got.name).toBe('Deadlift');
    expect(got.planned.name).toBe('Bench Press');
    expect(got.target).toMatchObject({ sets: 3, reps: 5 });
  });

  test('last time follows the exercise replaced with', async () => {
    const { token } = await signUp(app);
    const before = await w.startSession(token);
    await w.logSet(token, before, await w.addExercise(token, before, 'Deadlift'), 140, 3);
    await w.finishSession(token, before);
    const [, id, bench] = await startWithSubstitutes(token);

    const res = await swap(token, id, bench, await w.exerciseId(token, 'Deadlift'));

    const lastTime = objects(sessionExercises(res)[0], 'lastTime');
    expect(lastTime).toHaveLength(1);
    expect(lastTime[0]).toMatchObject({ weight: 140, reps: 3 });
  });

  test('replaces an added exercise with any exercise the user can see', async () => {
    const { token } = await signUp(app);
    const [, id] = await startWithSubstitutes(token);
    const freeform = await w.addExercise(token, id, 'Back Squat');
    await w.logSet(token, id, freeform, 100, 5);
    const mine = await w.createCustomExercise(token, 'Belt Squat');

    const res = await swap(token, id, freeform, mine);

    expect(res.status).toBe(200);
    const got = sessionExercises(res)[1];
    expect(got).toMatchObject({ name: 'Belt Squat', planned: null, target: null });
    expect(objects(got, 'sets').map((s) => s.name)).toEqual(['Back Squat']);
  });

  test("refuses an exercise the user can't see", async () => {
    const { token } = await signUp(app);
    const other = (await signUp(app)).token;
    const [, id, bench] = await startWithSubstitutes(token);
    const theirs = await w.createCustomExercise(other, 'Their Squat');
    const freeform = await w.addExercise(token, id, 'Back Squat');

    for (const [name, res] of [
      ["another user's", await swap(token, id, bench, theirs)],
      ['unknown', await swap(token, id, bench, '00000000-0000-0000-0000-000000000000')],
      ['not an id', await swap(token, id, bench, 'nope')],
      ['for an added one', await swap(token, id, freeform, theirs)],
    ] as const) {
      expect([name, res.status, errorCode(res)]).toEqual([name, 400, 'invalid_swap']);
    }
  });

  test('leaves the routine as it was, and history shows what was done', async () => {
    const { token } = await signUp(app);
    const [routine, id, bench] = await startWithSubstitutes(token);
    const before = await send('get', `/routines/${routine}`, token);
    await w.logSet(token, id, bench, 100, 5);
    await swap(token, id, bench, await w.exerciseId(token, 'Push-up'));
    await w.logSet(token, id, bench, 0, 20);
    await w.finishSession(token, id);

    const after = await send('get', `/routines/${routine}`, token);

    expect(after.body.slots).toEqual(before.body.slots);
    const slot = objects(after.body, 'slots')[0];
    expect(slot.name).toBe('Bench Press');
    expect(objects(slot, 'substitutes')).toHaveLength(2);
    const history = await send('get', '/workouts/sessions', token);
    expect(objects(history.body, 'sessions')[0].exerciseNames).toEqual(['Bench Press', 'Push-up']);
  });

  test('refuses a finished session', async () => {
    const { token } = await signUp(app);
    const [, id, bench] = await startWithSubstitutes(token);
    await w.logSet(token, id, bench, 100, 5);
    await w.finishSession(token, id);

    const res = await swap(token, id, bench, await w.exerciseId(token, 'Push-up'));

    expect([res.status, errorCode(res)]).toEqual([409, 'session_finished']);
  });
});

describe('RemoveExercise', () => {
  test('removes a session exercise and its sets, leaving the others in order', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    await w.addExercise(token, id, 'Back Squat');
    const bench = await w.addExercise(token, id, 'Bench Press');
    await w.addExercise(token, id, 'Plank');
    await w.logSet(token, id, bench, 100, 5);
    await w.logSet(token, id, bench, 100, 4);

    const res = await send('delete', `/workouts/sessions/${id}/exercises/${bench}`, token);

    expect(res.status).toBe(200);
    expect(sessionExercises(res).map((e) => e.name)).toEqual(['Back Squat', 'Plank']);
  });

  test('removing the only exercise leaves the session in progress and empty', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    await w.logSet(token, id, bench, 100, 5);

    const res = await send('delete', `/workouts/sessions/${id}/exercises/${bench}`, token);

    expect(res.status).toBe(200);
    expect(await w.currentExercises(token)).toHaveLength(0);
    const finish = await send('post', `/workouts/sessions/${id}/finish`, token);
    expect([finish.status, errorCode(finish)]).toEqual([400, 'session_empty']);
  });

  test('removing one of a superset of two ungroups the other, its sets keeping the superset', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    const row = await w.addExercise(token, id, 'Barbell Row');
    await w.createSuperset(token, id, bench, row);
    await w.logSet(token, id, row, 60, 10);
    const supersetId = (await w.currentExercises(token))[1].supersetId;

    const res = await send('delete', `/workouts/sessions/${id}/exercises/${bench}`, token);

    const got = sessionExercises(res);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ name: 'Barbell Row', supersetId: null });
    const sets = objects(got[0], 'sets');
    expect(sets).toHaveLength(1);
    expect(sets[0].supersetId).toBe(supersetId);
  });

  test('removing one of a superset of three leaves the other two in it', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const a = await w.addExercise(token, id, 'Bench Press');
    const b = await w.addExercise(token, id, 'Barbell Row');
    const c = await w.addExercise(token, id, 'Pull-up');
    await w.createSuperset(token, id, a, b, c);

    const res = await send('delete', `/workouts/sessions/${id}/exercises/${b}`, token);

    const got = sessionExercises(res);
    expect(got).toHaveLength(2);
    expect(got[0].supersetId).not.toBeNull();
    expect(got[1].supersetId).toBe(got[0].supersetId);
  });

  test('refuses an unknown exercise', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    const res = await send('delete', `/workouts/sessions/${id}/exercises/${randomUUID()}`, token);

    expect([res.status, errorCode(res)]).toEqual([404, 'session_exercise_not_found']);
  });

  test("never removes from another user's session", async () => {
    const owner = (await signUp(app)).token;
    const ownerSession = await w.startSession(owner);
    const bench = await w.addExercise(owner, ownerSession, 'Bench Press');
    const other = (await signUp(app)).token;
    const otherSession = await w.startSession(other);

    for (const session of [ownerSession, otherSession]) {
      const res = await send('delete', `/workouts/sessions/${session}/exercises/${bench}`, other);
      expect([session, res.status]).toEqual([session, 404]);
    }
    expect(await w.currentExercises(owner)).toHaveLength(1);
  });

  test('refuses changes to a finished session', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');
    await w.logSet(token, id, bench, 100, 5);
    await w.finishSession(token, id);

    const res = await send('delete', `/workouts/sessions/${id}/exercises/${bench}`, token);

    expect([res.status, errorCode(res)]).toEqual([409, 'session_finished']);
  });
});
