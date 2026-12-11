// The program module's exported Routines, which the workout module uses.
// Tested here, as its users inject it, as well as through the workout routes.
import { ROUTINES, type Routines, type SlotInput } from '../src/program/routines';
import { accountId, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { canonicalExercise } from './support/exercises';
import { authed } from './support/http';

let app: TestApp;
let provider: Routines;
beforeAll(async () => {
  app = await startApp();
  provider = app.get<Routines>(ROUTINES);
});
afterAll(() => app.close());

async function benchSlot(token: string): Promise<SlotInput> {
  return {
    exerciseId: (await canonicalExercise(app, token, 'Bench Press')).id,
    targetSets: 3,
    targetReps: 10,
    targetWeight: 50,
    weightUnit: 'kg',
    restSeconds: null,
    note: '',
    supersetGroup: null,
    substituteIds: [],
  };
}

test('creates a Routine the API then serves', async () => {
  const { token } = await signUp(app);

  const created = await provider.createRoutine(await accountId(app, token), {
    name: ' From a session ',
    slots: [await benchSlot(token)],
  });

  expect(created.name).toBe('From a session');
  const res = await authed(app, 'get', `/routines/${created.id}`, token);
  expect(res.body).toEqual(created);
});

test('refuses input it cannot save with the API error', async () => {
  const { token } = await signUp(app);

  const created = provider.createRoutine(await accountId(app, token), { name: 'R', slots: [] });

  await expect(created).rejects.toMatchObject({ status: 400, code: 'invalid_slots' });
});

test("gets the caller's Routine, and nothing for another's", async () => {
  const mine = await signUp(app);
  const theirs = await signUp(app);
  const myId = await accountId(app, mine.token);
  const routine = await provider.createRoutine(myId, { name: 'Mine', slots: [await benchSlot(mine.token)] });

  expect(await provider.getRoutine(myId, routine.id)).toEqual(routine);
  expect(await provider.getRoutine(await accountId(app, theirs.token), routine.id)).toBeUndefined();
});

test("names the caller's Routines, leaving out the rest", async () => {
  const mine = await signUp(app);
  const theirs = await signUp(app);
  const myId = await accountId(app, mine.token);
  const own = await provider.createRoutine(myId, { name: 'Legs', slots: [await benchSlot(mine.token)] });
  const other = await provider.createRoutine(await accountId(app, theirs.token), {
    name: 'Theirs',
    slots: [await benchSlot(theirs.token)],
  });

  const got = await provider.routineNames(myId, [own.id, other.id, '00000000-0000-0000-0000-000000000000']);

  expect(got).toEqual(new Map([[own.id, 'Legs']]));
});
