// The exercise module's exported Exercises, which the workout module uses.
// Tested here, as its users inject it, as well as through the workout routes.
import { EXERCISES, type Exercises } from '../src/exercise/exercises';
import { accountId, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { canonicalExercise, createExercise } from './support/exercises';

let app: TestApp;
let provider: Exercises;
beforeAll(async () => {
  app = await startApp();
  provider = app.get<Exercises>(EXERCISES);
});
afterAll(() => app.close());

test('names the exercises the caller may see, leaving out the rest', async () => {
  const mine = await signUp(app);
  const theirs = await signUp(app);
  const deadlift = (await canonicalExercise(app, mine.token, 'Deadlift')).id;
  const own = await createExercise(app, mine.token, 'Own Move', 'abs', 'other');
  const hidden = await createExercise(app, theirs.token, 'Hidden Move', 'abs', 'other');
  const unknown = '00000000-0000-0000-0000-000000000000';

  const got = await provider.exerciseNames(await accountId(app, mine.token), [deadlift, own.id, hidden.id, unknown]);

  expect(got).toEqual(
    new Map([
      [deadlift, 'Deadlift'],
      [own.id, 'Own Move'],
    ]),
  );
});

test('gives the Muscle groups of the exercises the caller may see, leaving out the rest', async () => {
  const mine = await signUp(app);
  const theirs = await signUp(app);
  const deadlift = (await canonicalExercise(app, mine.token, 'Deadlift')).id;
  const hidden = await createExercise(app, theirs.token, 'Hidden Curl', 'biceps', 'other');

  const got = await provider.exerciseMuscleGroups(await accountId(app, mine.token), [deadlift, hidden.id]);

  expect(got).toEqual(new Map([[deadlift, 'back']]));
});

test('answers no ids with an empty map', async () => {
  const { token } = await signUp(app);

  expect(await provider.exerciseNames(await accountId(app, token), [])).toEqual(new Map());
});
