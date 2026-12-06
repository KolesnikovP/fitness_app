// Ported from backend/internal/workout/records_test.go.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { execSql } from './support/database';
import { describeRecords, objects, sessionExercises, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

const send: ReturnType<typeof workouts>['send'] = (...args) => w.send(...args);

describe('PersonalRecords', () => {
  test("a session that beats every earlier set has a record, one that doesn't has none", async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    const beats = await w.logWorkout(token, 'Bench Press', [60, 'kg', 5], [105, 'kg', 5], [102.5, 'kg', 5]);
    const short = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5], [104, 'kg', 5]);

    expect(await w.sessionRecords(token, beats)).toEqual([
      'Bench Press estimated1RM 105kg×5',
      'Bench Press reps 105kg×5',
    ]);
    expect(await w.sessionRecords(token, short)).toEqual([]);
  });

  test('the first-ever session of an exercise sets none, however its sets climb', async () => {
    const { token } = await signUp(app);
    const first = await w.logWorkout(token, 'Bench Press', [60, 'kg', 5], [80, 'kg', 5], [100, 'kg', 5]);

    expect(await w.sessionRecords(token, first)).toEqual([]);
  });

  test('a warm-up neither sets a record nor has to be beaten', async () => {
    const { token } = await signUp(app);
    const first = await w.startSession(token);
    let bench = await w.addExercise(token, first, 'Bench Press');
    await w.logTypedSet(token, first, bench, 120, 5, 'warmup');
    await w.logTypedSet(token, first, bench, 100, 5, 'normal');
    await w.finishSession(token, first);
    const second = await w.startSession(token);
    bench = await w.addExercise(token, second, 'Bench Press');
    await w.logTypedSet(token, second, bench, 130, 5, 'warmup');
    await w.logTypedSet(token, second, bench, 105, 5, 'drop');
    await w.finishSession(token, second);

    // The drop Set beats 100 kg, and no warm-up counts.
    expect(await w.sessionRecords(token, second)).toEqual([
      'Bench Press estimated1RM 105kg×5',
      'Bench Press reps 105kg×5',
    ]);
  });

  test('sets at weight 0 set none', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Pull-up', [0, 'kg', 8]);
    const again = await w.logWorkout(token, 'Pull-up', [0, 'kg', 12]);

    expect(await w.sessionRecords(token, again)).toEqual([]);
  });

  test('compares kg and lb by one fixed factor', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Back Squat', [100, 'kg', 5]);
    const lighter = await w.logWorkout(token, 'Back Squat', [220, 'lb', 5]); // 99.79 kg
    const same = await w.logWorkout(token, 'Back Squat', [100, 'kg', 5]); // Ties, still 100 kg.
    const heavier = await w.logWorkout(token, 'Back Squat', [225, 'lb', 5]); // 102.06 kg

    for (const id of [lighter, same]) expect(await w.sessionRecords(token, id)).toEqual([]);
    expect(await w.sessionRecords(token, heavier)).toEqual([
      'Back Squat estimated1RM 225lb×5',
      'Back Squat reps 225lb×5',
    ]);
  });

  test('a rep record beats the heaviest earlier set at its reps, without beating the Estimated 1RM', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Deadlift', [200, 'kg', 1], [140, 'kg', 8]);
    const later = await w.logWorkout(token, 'Deadlift', [150, 'kg', 8], [100, 'kg', 12]);

    // 150 × 8 is a 190 kg Estimated 1RM, short of 200; 12 reps is new.
    expect(await w.sessionRecords(token, later)).toEqual(['Deadlift reps 150kg×8']);
  });

  test('a swapped set counts for the exercise swapped to', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Bench Press', [30, 'kg', 10]);
    await w.logWorkout(token, 'Dumbbell Bench Press', [30, 'kg', 10]);
    const routine = await w.createRoutine(token, {
      name: 'Push day',
      slots: [
        {
          exerciseId: await w.exerciseId(token, 'Bench Press'),
          targetSets: 1,
          targetReps: 10,
          targetWeight: 0,
          weightUnit: 'kg',
          substituteIds: [await w.exerciseId(token, 'Dumbbell Bench Press')],
        },
      ],
    });
    const started = await send('post', '/workouts/sessions', token, { routineId: routine });
    const id = started.body.id;
    const e = sessionExercises(started)[0].id;
    const swapped = await send('patch', `/workouts/sessions/${id}/exercises/${e}`, token, {
      exerciseId: await w.exerciseId(token, 'Dumbbell Bench Press'),
    });
    expect(swapped.status).toBe(200);
    await w.logSetIn(token, id, e, 35, 'kg', 10); // Beats both, but is a Dumbbell Bench Press set.
    await w.finishSession(token, id);

    expect(await w.sessionRecords(token, id)).toEqual([
      'Dumbbell Bench Press estimated1RM 35kg×10',
      'Dumbbell Bench Press reps 35kg×10',
    ]);
  });

  test('correcting an earlier set adds or removes later records', async () => {
    const { token } = await signUp(app);
    const first = await w.startSession(token);
    const typo = await w.logOneSet(token, first); // 100 kg × 5
    await w.finishSession(token, first);
    const later = await w.logWorkout(token, 'Bench Press', [90, 'kg', 5]);
    expect(await w.sessionRecords(token, later)).toEqual([]);

    await execSql('UPDATE session_sets SET weight = 80 WHERE id = $1', [typo]);

    expect(await w.sessionRecords(token, later)).toEqual([
      'Bench Press estimated1RM 90kg×5',
      'Bench Press reps 90kg×5',
    ]);
  });

  test('a session in progress has the records its sets set so far, which a better set takes over', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    const id = await w.startSession(token);
    const e = await w.addExercise(token, id, 'Bench Press');
    expect(await w.sessionRecords(token, id)).toEqual([]);

    await w.logSetIn(token, id, e, 102.5, 'kg', 5);
    const first = await w.sessionRecords(token, id);
    await w.logSetIn(token, id, e, 105, 'kg', 5);
    const second = await w.sessionRecords(token, id);

    expect(first).toEqual(['Bench Press estimated1RM 102.5kg×5', 'Bench Press reps 102.5kg×5']);
    expect(second).toEqual(['Bench Press estimated1RM 105kg×5', 'Bench Press reps 105kg×5']);
  });

  test("lists each session's records in the history", async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 6]);

    const sessions = objects((await send('get', '/workouts/sessions', token)).body, 'sessions');

    expect(describeRecords(objects(sessions[0], 'personalRecords'))).toEqual(['Bench Press estimated1RM 100kg×6']);
    expect(describeRecords(objects(sessions[1], 'personalRecords'))).toEqual([]);
  });

  test("an exercise's Rep records are its heaviest set at each rep count, and its Bests hold the best Estimated 1RM", async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5], [0, 'kg', 20]);
    const best = await w.logWorkout(token, 'Bench Press', [240, 'lb', 3], [90, 'kg', 5], [110, 'kg', 1]);
    const inProgress = await w.startSession(token);
    await w.logSetIn(token, inProgress, await w.addExercise(token, inProgress, 'Bench Press'), 200, 'kg', 1);

    const res = await send('get', `/workouts/exercises/${await w.exerciseId(token, 'Bench Press')}/records`, token);

    expect(res.status).toBe(200);
    // 240 lb × 3 is 108.86 kg, so 119.7 kg estimated; 100 × 5 is 116.7.
    const top = res.body.bests?.estimated1RM;
    expect(top?.set).toMatchObject({ weight: 240, weightUnit: 'lb', reps: 3 });
    expect(top).toMatchObject({ value: 119.7, unit: 'kg', sessionId: best });
    expect(describeRecords(objects(res.body, 'repRecords'))).toEqual([
      '<nil> <nil> 110kg×1',
      '<nil> <nil> 240lb×3',
      '<nil> <nil> 100kg×5',
    ]);
  });

  test("an exercise with no sets has no records, and one the caller can't see is not found", async () => {
    const owner = (await signUp(app)).token;
    const custom = await w.createCustomExercise(owner, 'Belt Squat');
    const { token } = await signUp(app);

    const none = await send('get', `/workouts/exercises/${await w.exerciseId(token, 'Bench Press')}/records`, token);
    const hidden = await send('get', `/workouts/exercises/${custom}/records`, token);

    expect(none.status).toBe(200);
    expect(none.body.bests).toEqual(expect.any(Object));
    expect(none.body.bests.estimated1RM).toBeNull();
    expect(objects(none.body, 'repRecords')).toHaveLength(0);
    expect([hidden.status, errorCode(hidden)]).toEqual([404, 'exercise_not_found']);
  });
});
