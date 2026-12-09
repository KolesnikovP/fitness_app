// Ported from backend/internal/workout/exercise_bests_test.go.
import { signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { execSql } from './support/database';
import { describeProgress, objects, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

const send: ReturnType<typeof workouts>['send'] = (...args) => w.send(...args);

/**
 * The caller's Bests for an Exercise, from its records, each as "<measure>
 * <value><unit> <weight><unit>×<reps> <session id>", the Set left out for a
 * measure that has none, or "<measure> <nil>".
 */
async function exerciseBests(token: string, exerciseId: string): Promise<string> {
  const res = await send('get', `/workouts/exercises/${exerciseId}/records`, token);
  if (res.status !== 200) throw new Error(`GET records: status ${res.status}, body ${JSON.stringify(res.body)}`);
  const bests = res.body.bests;
  if (bests === null || typeof bests !== 'object') throw new Error(`bests = ${JSON.stringify(bests)}, want an object`);
  return ['estimated1RM', 'heaviestWeight', 'setVolume', 'exerciseVolume', 'mostReps']
    .map((measure) => {
      const b = bests[measure];
      if (b === null || typeof b !== 'object') return `${measure} <nil>`;
      expect(b.achievedAt).toEqual(expect.stringMatching(/./));
      let line = `${measure} ${b.value}${b.unit ?? ''}`;
      if (b.set !== null && typeof b.set === 'object') {
        expect(b.set.setId).toEqual(expect.any(String));
        line += ` ${b.set.weight}${b.set.weightUnit}×${b.set.reps}`;
      }
      return `${line} ${b.sessionId}`;
    })
    .join('; ');
}

describe('ExerciseBests', () => {
  test("each Best with its Set or number and date, from Sets in mixed kg and lb, in the user's unit preference", async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    // 100 × 5 is 116.7 estimated; 135 lb × 12, 734.8 kg, is the best Set
    // volume, and with 100 × 5 makes the best Exercise volume, 1234.8 kg.
    const first = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5], [135, 'lb', 12]);
    // 240 lb is 108.86 kg: the heaviest, and 119.7 estimated.
    const second = await w.logWorkout(token, 'Bench Press', [240, 'lb', 3], [225, 'lb', 1]);
    // 40 reps in all, the most in one Session.
    const third = await w.logWorkout(token, 'Bench Press', [0, 'kg', 30], [50, 'lb', 10]);
    const inProgress = await w.startSession(token);
    await w.logSetIn(token, inProgress, await w.addExercise(token, inProgress, 'Bench Press'), 200, 'kg', 50);
    const bench = await w.exerciseId(token, 'Bench Press');

    const kg = await exerciseBests(token, bench);
    await w.setUnitPreference(token, 'lb');
    const lb = await exerciseBests(token, bench);

    expect(kg).toBe(
      [
        `estimated1RM 119.7kg 240lb×3 ${second}`,
        `heaviestWeight 108.9kg 240lb×3 ${second}`,
        `setVolume 734.8kg 135lb×12 ${first}`,
        `exerciseVolume 1234.8kg ${first}`,
        `mostReps 40 ${third}`,
      ].join('; '),
    );
    expect(lb).toBe(
      [
        `estimated1RM 264lb 240lb×3 ${second}`,
        `heaviestWeight 240lb 240lb×3 ${second}`,
        `setVolume 1620lb 135lb×12 ${first}`,
        `exerciseVolume 2722.3lb ${first}`,
        `mostReps 40 ${third}`,
      ].join('; '),
    );
  });

  test("an equal later value doesn't take a Best over", async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const first = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);

    expect(await exerciseBests(token, await w.exerciseId(token, 'Bench Press'))).toBe(
      [
        `estimated1RM 116.7kg 100kg×5 ${first}`,
        `heaviestWeight 100kg 100kg×5 ${first}`,
        `setVolume 500kg 100kg×5 ${first}`,
        `exerciseVolume 500kg ${first}`,
        `mostReps 5 ${first}`,
      ].join('; '),
    );
  });

  test('follow a corrected Set', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const first = await w.startSession(token);
    const typo = await w.logOneSet(token, first); // 100 kg × 5
    await w.finishSession(token, first);
    const later = await w.logWorkout(token, 'Bench Press', [90, 'kg', 5]);
    const bench = await w.exerciseId(token, 'Bench Press');
    expect(await exerciseBests(token, bench)).toMatch(new RegExp(`^estimated1RM 116.7kg 100kg×5 ${first}`));

    await execSql('UPDATE session_sets SET weight = 80 WHERE id = $1', [typo]);

    expect(await exerciseBests(token, bench)).toBe(
      [
        `estimated1RM 105kg 90kg×5 ${later}`,
        `heaviestWeight 90kg 90kg×5 ${later}`,
        `setVolume 450kg 90kg×5 ${later}`,
        `exerciseVolume 450kg ${later}`,
        `mostReps 5 ${first}`,
      ].join('; '),
    );
  });

  test('an exercise only ever done at weight 0 has total reps and most reps, and no weight-based Bests', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const most = await w.logWorkout(token, 'Pull-up', [0, 'kg', 10], [0, 'kg', 12]);
    const fewer = await w.logWorkout(token, 'Pull-up', [0, 'kg', 8]);
    const pullUp = await w.exerciseId(token, 'Pull-up');

    expect(await exerciseBests(token, pullUp)).toBe(
      [
        'estimated1RM <nil>',
        'heaviestWeight <nil>',
        'setVolume <nil>',
        'exerciseVolume <nil>',
        `mostReps 22 ${most}`,
      ].join('; '),
    );
    expect(describeProgress(objects((await w.progress(token, pullUp)).body, 'sessions'))).toEqual([
      `${most} estimated1RM 0 heaviest 0 setVol 0 vol 0 reps 22 record false`,
      `${fewer} estimated1RM 0 heaviest 0 setVol 0 vol 0 reps 8 record false`,
    ]);
  });

  test('one finished Session has its Bests but no Personal record', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const id = await w.logWorkout(token, 'Deadlift', [140, 'kg', 3]);

    expect(await w.sessionRecords(token, id)).toEqual([]);
    expect(await exerciseBests(token, await w.exerciseId(token, 'Deadlift'))).toBe(
      [
        `estimated1RM 154kg 140kg×3 ${id}`,
        `heaviestWeight 140kg 140kg×3 ${id}`,
        `setVolume 420kg 140kg×3 ${id}`,
        `exerciseVolume 420kg ${id}`,
        `mostReps 3 ${id}`,
      ].join('; '),
    );
  });

  test('an exercise never done has none', async () => {
    const { token } = await signUp(app);

    expect(await exerciseBests(token, await w.exerciseId(token, 'Bench Press'))).toBe(
      'estimated1RM <nil>; heaviestWeight <nil>; setVolume <nil>; exerciseVolume <nil>; mostReps <nil>',
    );
  });

  test('leaves warm-ups out of every Best', async () => {
    const { token } = await signUp(app);
    await w.setUnitPreference(token, 'kg');
    const id = await w.startSession(token);
    const e = await w.addExercise(token, id, 'Bench Press');
    await w.logTypedSet(token, id, e, 150, 10, 'warmup');
    await w.logTypedSet(token, id, e, 100, 5, 'normal');
    await w.finishSession(token, id);

    const got = await exerciseBests(token, await w.exerciseId(token, 'Bench Press'));

    expect(got).toBe(
      [
        `estimated1RM 116.7kg 100kg×5 ${id}`,
        `heaviestWeight 100kg 100kg×5 ${id}`,
        `setVolume 500kg 100kg×5 ${id}`,
        `exerciseVolume 500kg ${id}`,
        `mostReps 5 ${id}`,
      ].join('; '),
    );
  });
});
