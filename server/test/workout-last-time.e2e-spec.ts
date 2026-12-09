// Ported from backend/internal/workout/last_time_test.go.
import { signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { type Json, objects, sessionExercises, setSessionTimes, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

const send: ReturnType<typeof workouts>['send'] = (...args) => w.send(...args);

const HOUR = 60 * 60 * 1000;

/** Logs a Set of weight kg × reps at rpe. */
async function logRpeSet(
  token: string,
  id: string,
  sessionExerciseId: string,
  weight: number,
  reps: number,
  rpe: number,
) {
  const res = await send('post', `/workouts/sessions/${id}/exercises/${sessionExerciseId}/sets`, token, {
    weight,
    weightUnit: 'kg',
    reps,
    rpe,
  });
  expect(res.status).toBe(201);
}

/** A session exercise's lastTime, each Set as "<weight><unit>×<reps>", with "@<rpe>" when it has one. */
const describeLastTime = (exercise: Json) =>
  objects(exercise, 'lastTime').map(
    (s) => `${s.weight}${s.weightUnit}×${s.reps}${s.rpe !== null && s.rpe !== undefined ? `@${s.rpe}` : ''}`,
  );

/** A session exercise's lastTime as describeLastTime gives it, each Set led by its type: "warmup:60kg×10". */
const describeTypedLastTime = (exercise: Json) =>
  objects(exercise, 'lastTime').map((s) => `${s.type}:${s.weight}${s.weightUnit}×${s.reps}`);

describe('LastTime', () => {
  test("a session exercise has its exercise's sets from the most recent finished session of it, in order", async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const older = await w.logWorkout(token, 'Bench Press', [90, 'kg', 5]);
    const recent = await w.startSession(token);
    const e = await w.addExercise(token, recent, 'Bench Press');
    await logRpeSet(token, recent, e, 100, 5, 8);
    await w.logSetIn(token, recent, e, 102.5, 'kg', 4);
    await w.finishSession(token, recent);
    await setSessionTimes(older, new Date(Date.now() - 48 * HOUR), new Date(Date.now() - 47 * HOUR));
    // A later session without it doesn't count.
    await w.logWorkout(token, 'Back Squat', [140, 'kg', 5]);
    const current = await w.startSession(token);
    await w.addExercise(token, current, 'Bench Press');
    await w.addExercise(token, current, 'Deadlift');

    const exercises = await w.currentExercises(token);

    expect(describeLastTime(exercises[0])).toEqual(['100kg×5@8', '102.5kg×4']);
    expect(describeLastTime(exercises[1])).toEqual([]);
  });

  test('each set says its type, and warm-ups keep their places', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const done = await w.startSession(token);
    const e = await w.addExercise(token, done, 'Bench Press');
    await w.logTypedSet(token, done, e, 60, 10, 'warmup');
    await w.logTypedSet(token, done, e, 100, 5, 'normal');
    await w.logTypedSet(token, done, e, 70, 10, 'drop');
    await w.logTypedSet(token, done, e, 100, 3, 'failure');
    await w.finishSession(token, done);
    const current = await w.startSession(token);
    await w.addExercise(token, current, 'Bench Press');

    expect(describeTypedLastTime((await w.currentExercises(token))[0])).toEqual([
      'warmup:60kg×10',
      'normal:100kg×5',
      'drop:70kg×10',
      'failure:100kg×3',
    ]);
  });

  test("is in the user's unit preference", async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'lb');
    // 100 kg is 220.5 lb; 135 lb stays as logged.
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5], [135, 'lb', 8]);
    const current = await w.startSession(token);
    await w.addExercise(token, current, 'Bench Press');

    expect(describeLastTime((await w.currentExercises(token))[0])).toEqual(['220.5lb×5', '135lb×8']);
  });

  test('a swapped set counts for the exercise swapped to', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const routine = await w.createRoutine(token, {
      name: 'Push day',
      slots: [
        {
          exerciseId: await w.exerciseId(token, 'Bench Press'),
          targetSets: 2,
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
    await w.logSetIn(token, id, e, 80, 'kg', 10);
    await send('patch', `/workouts/sessions/${id}/exercises/${e}`, token, {
      exerciseId: await w.exerciseId(token, 'Dumbbell Bench Press'),
    });
    await w.logSetIn(token, id, e, 30, 'kg', 10);
    await w.finishSession(token, id);
    const current = await w.startSession(token);
    await w.addExercise(token, current, 'Bench Press');
    await w.addExercise(token, current, 'Dumbbell Bench Press');

    const exercises = await w.currentExercises(token);

    expect(describeLastTime(exercises[0])).toEqual(['80kg×10']);
    expect(describeLastTime(exercises[1])).toEqual(['30kg×10']);
  });

  test("a session in progress or another user's doesn't count", async () => {
    const other = (await signUp(app)).token;
    await w.logWorkout(other, 'Bench Press', [100, 'kg', 5]);
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const current = await w.startSession(token);
    const e = await w.addExercise(token, current, 'Bench Press');
    await w.logSetIn(token, current, e, 100, 'kg', 5);

    expect(describeLastTime((await w.currentExercises(token))[0])).toEqual([]);
  });
});
