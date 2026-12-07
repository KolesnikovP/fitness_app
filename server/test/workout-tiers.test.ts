// Ported from backend/internal/workout/tiers_test.go.
import { signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { execSql } from './support/database';
import { objects, sessionExercises, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

const send: ReturnType<typeof workouts>['send'] = (...args) => w.send(...args);

/**
 * The Record tier of each of a Session's Sets, in the order of its exercises
 * and then as logged, each as "<weight><unit>×<reps> <tier>", with "none"
 * for a null tier.
 */
async function sessionTiers(token: string, sessionId: string): Promise<string[]> {
  const res = await send('get', `/workouts/sessions/${sessionId}`, token);
  return sessionExercises(res).flatMap((e) =>
    objects(e, 'sets').map((s) => {
      if (!('recordTier' in s)) throw new Error(`set ${JSON.stringify(s)} has no recordTier`);
      return `${s.weight}${s.weightUnit}×${s.reps} ${s.recordTier ?? 'none'}`;
    }),
  );
}

describe('RecordTiers', () => {
  test('the worked example: gold beats the best, silver is within 2.5%, bronze within 5%', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]); // Estimated 1RM 116.7 kg.
    const today = await w.logWorkout(
      token,
      'Bench Press',
      [105, 'kg', 5],
      [100, 'kg', 5],
      [100, 'kg', 4],
      [95, 'kg', 5],
      [100, 'kg', 3],
    );

    expect(await sessionTiers(token, today)).toEqual([
      '105kg×5 gold',
      '100kg×5 silver',
      '100kg×4 bronze',
      '95kg×5 bronze',
      '100kg×3 none',
    ]);
  });

  test("a warm-up has no tier and doesn't raise the best", async () => {
    const { token } = await signUp(app);
    const before = await w.startSession(token);
    let bench = await w.addExercise(token, before, 'Bench Press');
    await w.logTypedSet(token, before, bench, 100, 5, 'normal');
    await w.logTypedSet(token, before, bench, 130, 5, 'warmup');
    await w.finishSession(token, before);
    const today = await w.startSession(token);
    bench = await w.addExercise(token, today, 'Bench Press');
    await w.logTypedSet(token, today, bench, 110, 5, 'warmup');
    await w.logTypedSet(token, today, bench, 100, 5, 'failure');

    expect(await sessionTiers(token, today)).toEqual(['110kg×5 none', '100kg×5 silver']);
    await w.finishSession(token, today);
    expect(await sessionTiers(token, today)).toEqual(['110kg×5 none', '100kg×5 silver']);
  });

  test('a session in progress has its tiers as its sets are logged', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    const id = await w.startSession(token);
    const e = await w.addExercise(token, id, 'Bench Press');

    await w.logSetIn(token, id, e, 100, 'kg', 4);
    const first = await sessionTiers(token, id);
    await w.logSetIn(token, id, e, 105, 'kg', 5);
    await w.logSetIn(token, id, e, 100, 'kg', 3);
    const later = await sessionTiers(token, id);

    expect(first).toEqual(['100kg×4 bronze']);
    expect(later).toEqual(['100kg×4 bronze', '105kg×5 gold', '100kg×3 none']);
  });

  test("a set above the old best that isn't the session's record is silver", async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    const today = await w.logWorkout(token, 'Bench Press', [102.5, 'kg', 5], [105, 'kg', 5]);

    expect(await sessionTiers(token, today)).toEqual(['102.5kg×5 silver', '105kg×5 gold']);
  });

  test('a rep record is gold, though its Estimated 1RM is short of the best', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Deadlift', [200, 'kg', 1], [140, 'kg', 8]);
    // 150 × 8 is a 190 kg Estimated 1RM: 95% of 200, but the heaviest 8 yet.
    const later = await w.logWorkout(token, 'Deadlift', [150, 'kg', 8]);

    expect(await sessionTiers(token, later)).toEqual(['150kg×8 gold']);
  });

  test("an exercise's first session has no tiers", async () => {
    const { token } = await signUp(app);
    const first = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5], [100, 'kg', 5], [97.5, 'kg', 5]);

    expect(await sessionTiers(token, first)).toEqual(['100kg×5 none', '100kg×5 none', '97.5kg×5 none']);
  });

  test('sets at weight 0 have none', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Pull-up', [0, 'kg', 10], [10, 'kg', 5]);
    const again = await w.logWorkout(token, 'Pull-up', [0, 'kg', 12], [10, 'kg', 5]);

    expect(await sessionTiers(token, again)).toEqual(['0kg×12 none', '10kg×5 silver']);
  });

  test('with only weight 0 before, a record is gold and no other set is tiered', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Pull-up', [0, 'kg', 10]);
    const later = await w.logWorkout(token, 'Pull-up', [0, 'kg', 10], [10, 'kg', 5], [5, 'kg', 5]);

    expect(await sessionTiers(token, later)).toEqual(['0kg×10 none', '10kg×5 gold', '5kg×5 none']);
  });

  test('compares kg and lb by one fixed factor', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Back Squat', [100, 'kg', 5]);
    // 220 lb is 99.79 kg, 210 lb is 95.25 kg, 205 lb is 92.99 kg.
    const today = await w.logWorkout(token, 'Back Squat', [220, 'lb', 5], [210, 'lb', 5], [205, 'lb', 5]);

    expect(await sessionTiers(token, today)).toEqual(['220lb×5 silver', '210lb×5 bronze', '205lb×5 none']);
  });

  test('a swapped set is measured against the exercise swapped to', async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Bench Press', [40, 'kg', 10]);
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
    await w.logSetIn(token, id, e, 38.5, 'kg', 10); // A Bench Press set: 96.25% of its best.
    const swapped = await send('patch', `/workouts/sessions/${id}/exercises/${e}`, token, {
      exerciseId: await w.exerciseId(token, 'Dumbbell Bench Press'),
    });
    expect(swapped.status).toBe(200);
    await w.logSetIn(token, id, e, 30, 'kg', 10); // Ties the Dumbbell Bench Press best; 75% of the Bench Press one.
    await w.finishSession(token, id);

    expect(await sessionTiers(token, id)).toEqual(['38.5kg×10 bronze', '30kg×10 silver']);
  });

  test("correcting an earlier set changes a later set's tier", async () => {
    const { token } = await signUp(app);
    const first = await w.startSession(token);
    const typo = await w.logOneSet(token, first); // 100 kg × 5
    await w.finishSession(token, first);
    const later = await w.logWorkout(token, 'Bench Press', [95, 'kg', 5]);
    expect(await sessionTiers(token, later)).toEqual(['95kg×5 bronze']);

    await execSql('UPDATE session_sets SET weight = 96 WHERE id = $1', [typo]);

    expect(await sessionTiers(token, later)).toEqual(['95kg×5 silver']);
  });

  test("a later record doesn't change an earlier session's tiers", async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    const earlier = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5], [95, 'kg', 5]);
    await w.logWorkout(token, 'Bench Press', [120, 'kg', 5]);

    expect(await sessionTiers(token, earlier)).toEqual(['100kg×5 silver', '95kg×5 bronze']);
  });
});
