// The exercise module's exported Exercises, which the workout module uses.
// Go tested it only through the workout module's tests; these pin it here.
import { EXERCISES, type Exercises } from '../src/exercise/exercises';
import { signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { createExercise, exercises, find } from './support/exercises';

let app: TestApp;
let provider: Exercises;
beforeAll(async () => {
  app = await startApp();
  provider = app.get<Exercises>(EXERCISES);
});
afterAll(() => app.close());

async function deadliftId(token: string): Promise<string> {
  const list = await app.http.get('/exercises?q=deadlift').set('Authorization', `Bearer ${token}`);
  return find(exercises(list), 'Deadlift')!.id;
}

/** The id of an account, from its token's /users/me. */
async function accountId(token: string): Promise<string> {
  return (await app.http.get('/users/me').set('Authorization', `Bearer ${token}`)).body.id;
}

test('names the exercises the caller may see, leaving out the rest', async () => {
  const mine = await signUp(app);
  const theirs = await signUp(app);
  const deadlift = await deadliftId(mine.token);
  const own = await createExercise(app, mine.token, 'Own Move', 'abs', 'other');
  const hidden = await createExercise(app, theirs.token, 'Hidden Move', 'abs', 'other');
  const unknown = '00000000-0000-0000-0000-000000000000';

  const got = await provider.exerciseNames(await accountId(mine.token), [deadlift, own.id, hidden.id, unknown]);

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
  const deadlift = await deadliftId(mine.token);
  const hidden = await createExercise(app, theirs.token, 'Hidden Curl', 'biceps', 'other');

  const got = await provider.exerciseMuscleGroups(await accountId(mine.token), [deadlift, hidden.id]);

  expect(got).toEqual(new Map([[deadlift, 'back']]));
});

test('answers no ids with an empty map', async () => {
  const { token } = await signUp(app);

  expect(await provider.exerciseNames(await accountId(token), [])).toEqual(new Map());
});
