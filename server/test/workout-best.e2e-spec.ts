// Ported from backend/internal/workout/best_test.go.
import { signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { objects, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

/** The caller's best Estimated 1RMs, each as "<exercise> <estimated><unit> <weight><unit>×<reps> <session id>". */
async function bests(token: string): Promise<string[]> {
  const res = await w.send('get', '/workouts/records', token);
  if (res.status !== 200) {
    throw new Error(`GET /workouts/records: status ${res.status}, body ${JSON.stringify(res.body)}`);
  }
  return objects(res.body, 'exercises').map(
    ({ name, best: b }) =>
      `${name} ${b.estimated1RM}${b.estimated1RMUnit} ${b.weight}${b.weightUnit}×${b.reps} ${b.sessionId}`,
  );
}

describe('BestEstimated1RMs', () => {
  test('a new User has none', async () => {
    const { token } = await signUp(app);

    expect(await bests(token)).toEqual([]);
  });

  test("each Exercise's best Estimated 1RM ever, by name, with the Session it was set in", async () => {
    const { token } = await signUp(app);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    const best = await w.logWorkout(token, 'Bench Press', [105, 'kg', 5], [110, 'kg', 1]);
    await w.logWorkout(token, 'Bench Press', [100, 'kg', 6]);
    const deadlift = await w.logWorkout(token, 'Deadlift', [140, 'kg', 3]);
    await w.logWorkout(token, 'Pull-up', [0, 'kg', 10]); // No weight, so no Estimated 1RM.

    expect(await bests(token)).toEqual([`Bench Press 122.5kg 105kg×5 ${best}`, `Deadlift 154kg 140kg×3 ${deadlift}`]);
  });

  test('sorts names alphabetically as a person reads them, whatever their case or accents', async () => {
    const { token } = await signUp(app);
    for (const name of ['Zercher Squat', 'écarté', 'curl', 'Éclair Press']) {
      await w.createCustomExercise(token, name);
      await w.logWorkout(token, name, [50, 'kg', 5]);
    }
    await w.logWorkout(token, 'Bench Press', [50, 'kg', 5]);

    expect((await bests(token)).map((line) => line.split(' 58.3kg')[0])).toEqual([
      'Bench Press',
      'curl',
      'écarté',
      'Éclair Press',
      'Zercher Squat',
    ]);
  });

  test("in the User's Unit preference", async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [105, 'kg', 5]);
    await w.setUnitPreference(token, 'lb');

    expect(await bests(token)).toEqual([`Bench Press 270.1lb 105kg×5 ${id}`]);
  });

  test("leaves out Sessions in progress and other Users'", async () => {
    const mine = (await signUp(app)).token;
    const theirs = (await signUp(app)).token;
    await w.logWorkout(theirs, 'Bench Press', [100, 'kg', 5]);
    const id = await w.startSession(mine);
    await w.logSet(mine, id, await w.addExercise(mine, id, 'Bench Press'), 100, 5);

    expect(await bests(mine)).toEqual([]);
  });
});
