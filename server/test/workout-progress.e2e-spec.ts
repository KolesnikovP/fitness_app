// Ported from backend/internal/workout/progress_test.go.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { describeProgress, objects, sessionExercises, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

const send: ReturnType<typeof workouts>['send'] = (...args) => w.send(...args);

describe('ExerciseProgress', () => {
  test('each finished session of the exercise has its best Estimated 1RM, heaviest weight, best Set volume, Exercise volume and total reps, oldest first', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const first = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5], [0, 'kg', 10]);
    // 225 lb is 102.06 kg: 112.3 estimated, short of 90 × 8's 114.0.
    const mixed = await w.logWorkout(token, 'Bench Press', [225, 'lb', 3], [90, 'kg', 8]);
    const beats = await w.logWorkout(token, 'Bench Press', [105, 'kg', 5]);
    await w.logWorkout(token, 'Back Squat', [140, 'kg', 5]);
    const inProgress = await w.startSession(token);
    await w.logSetIn(token, inProgress, await w.addExercise(token, inProgress, 'Bench Press'), 200, 'kg', 1);

    const res = await w.progress(token, await w.exerciseId(token, 'Bench Press'));

    expect(res.status).toBe(200);
    expect(res.body.unit).toBe('kg');
    expect(describeProgress(objects(res.body, 'sessions'))).toEqual([
      `${first} estimated1RM 116.7 heaviest 100 setVol 500 vol 500 reps 15 record false`,
      `${mixed} estimated1RM 114 heaviest 102.1 setVol 720 vol 1026.2 reps 11 record false`,
      `${beats} estimated1RM 122.5 heaviest 105 setVol 525 vol 525 reps 5 record true`,
    ]);
    for (const s of objects(res.body, 'sessions')) expect(s.finishedAt).toEqual(expect.stringMatching(/./));
  });

  test("is in the user's unit preference", async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'lb');
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);

    const res = await w.progress(token, await w.exerciseId(token, 'Bench Press'));

    expect(res.body.unit).toBe('lb');
    expect(describeProgress(objects(res.body, 'sessions'))).toEqual([
      `${id} estimated1RM 257.2 heaviest 220.5 setVol 1102.3 vol 1102.3 reps 5 record false`,
    ]);
  });

  test('a swapped set counts for the exercise swapped to', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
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
    await w.logSetIn(token, id, e, 30, 'kg', 10);
    await w.finishSession(token, id);

    const dumbbell = await w.progress(token, await w.exerciseId(token, 'Dumbbell Bench Press'));
    const barbell = await w.progress(token, await w.exerciseId(token, 'Bench Press'));

    expect(describeProgress(objects(dumbbell.body, 'sessions'))).toEqual([
      `${id} estimated1RM 40 heaviest 30 setVol 300 vol 300 reps 10 record false`,
    ]);
    expect(objects(barbell.body, 'sessions')).toHaveLength(0);
  });

  test("an exercise never logged has no sessions, and one the caller can't see is not found", async () => {
    const owner = (await signUp(app)).token;
    const custom = await w.createCustomExercise(owner, 'Belt Squat');
    const { token } = await signUp(app);

    const none = await w.progress(token, await w.exerciseId(token, 'Bench Press'));
    const hidden = await w.progress(token, custom);

    expect(none.status).toBe(200);
    expect(objects(none.body, 'sessions')).toHaveLength(0);
    expect([hidden.status, errorCode(hidden)]).toEqual([404, 'exercise_not_found']);
  });

  test('leaves warm-ups out, and a session of only warm-ups has no point', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const worked = await w.startSession(token);
    const e = await w.addExercise(token, worked, 'Bench Press');
    await w.logTypedSet(token, worked, e, 60, 10, 'warmup');
    await w.logTypedSet(token, worked, e, 100, 5, 'normal');
    await w.finishSession(token, worked);
    const warmUpOnly = await w.startSession(token);
    await w.logTypedSet(token, warmUpOnly, await w.addExercise(token, warmUpOnly, 'Bench Press'), 50, 10, 'warmup');
    await w.finishSession(token, warmUpOnly);

    const res = await w.progress(token, await w.exerciseId(token, 'Bench Press'));

    expect(describeProgress(objects(res.body, 'sessions'))).toEqual([
      `${worked} estimated1RM 116.7 heaviest 100 setVol 500 vol 500 reps 5 record false`,
    ]);
  });
});
