// The status every POST and DELETE route answers with: 201 for a request
// that creates something, 204 for a delete with no body, 200 for the rest.
import { signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { createExercise } from './support/exercises';
import { send, uploadFile } from './support/http';
import { png } from './support/png';
import { uploadPhoto } from './support/posts';
import { uniqueEmail } from './support/unique-email';
import { objects, sessionExercises, workouts } from './support/workouts';

let app: TestApp;
let w: ReturnType<typeof workouts>;
beforeAll(async () => {
  app = await startApp();
  w = workouts(app);
});
afterAll(() => app.close());

const RED: [number, number, number, number] = [255, 0, 0, 255];

/** A Routine of one Bench Press slot, as POST /routines takes it. */
async function routineBody(token: string) {
  const exerciseId = await w.exerciseId(token, 'Bench Press');
  return {
    name: 'Push day',
    slots: [{ exerciseId, targetSets: 3, targetReps: 10, targetWeight: 50, weightUnit: 'kg', supersetGroup: null }],
  };
}

describe('a request that creates something answers 201', () => {
  test('signing up', async () => {
    const res = await send(app, 'post', '/auth/signup', '', {
      email: uniqueEmail(),
      password: 'correct-horse-battery',
    });

    expect(res.status).toBe(201);
  });

  test('creating a Custom exercise', async () => {
    const { token } = await signUp(app);

    const res = await send(app, 'post', '/exercises', token, {
      name: 'Hack squat',
      muscleGroup: 'quads',
      equipmentType: 'machine',
    });

    expect(res.status).toBe(201);
  });

  test('creating a Routine', async () => {
    const { token } = await signUp(app);

    const res = await send(app, 'post', '/routines', token, await routineBody(token));

    expect(res.status).toBe(201);
  });

  test('starting a Session', async () => {
    const { token } = await signUp(app);

    const res = await send(app, 'post', '/workouts/sessions', token);

    expect(res.status).toBe(201);
  });

  test('adding an exercise to a Session', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    const res = await send(app, 'post', `/workouts/sessions/${id}/exercises`, token, {
      exerciseId: await w.exerciseId(token, 'Bench Press'),
    });

    expect(res.status).toBe(201);
  });

  test('logging a Set', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');

    const res = await send(app, 'post', `/workouts/sessions/${id}/exercises/${bench}/sets`, token, {
      weight: 100,
      weightUnit: 'kg',
      reps: 5,
    });

    expect(res.status).toBe(201);
  });

  test('grouping a Superset', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const sessionExerciseIds = [
      await w.addExercise(token, id, 'Bench Press'),
      await w.addExercise(token, id, 'Push-up'),
    ];

    const res = await send(app, 'post', `/workouts/sessions/${id}/supersets`, token, { sessionExerciseIds });

    expect(res.status).toBe(201);
  });

  test('saving a Session as a Routine', async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);

    const res = await send(app, 'post', `/workouts/sessions/${id}/routine`, token, { name: 'Push day' });

    expect(res.status).toBe(201);
  });
});

describe('a delete with no body answers 204', () => {
  test('deleting a Routine', async () => {
    const { token } = await signUp(app);
    const id = await w.createRoutine(token, await routineBody(token));

    const res = await send(app, 'delete', `/routines/${id}`, token);

    expect([res.status, res.text]).toEqual([204, '']);
  });

  test('discarding a Session', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);

    const res = await send(app, 'delete', `/workouts/sessions/${id}`, token);

    expect([res.status, res.text]).toEqual([204, '']);
  });
});

describe('a POST that creates nothing answers 200', () => {
  test('logging in', async () => {
    const { email, password } = await signUp(app);

    const res = await send(app, 'post', '/auth/login', '', { email, password });

    expect(res.status).toBe(200);
  });

  test('finishing a Session', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    await w.logOneSet(token, id);

    const res = await send(app, 'post', `/workouts/sessions/${id}/finish`, token);

    expect(res.status).toBe(200);
  });

  test("setting a Custom exercise's media", async () => {
    const { token } = await signUp(app);
    const { id } = await createExercise(app, token, 'Hack squat', 'quads', 'machine');

    const res = await uploadFile(app, 'post', `/exercises/${id}/media`, token, png(RED));

    expect(res.status).toBe(200);
  });
});

describe('a delete that answers with what is left answers 200', () => {
  test('removing the avatar', async () => {
    const { token } = await signUp(app);
    await uploadFile(app, 'put', '/users/me/avatar', token, png(RED));

    const res = await send(app, 'delete', '/users/me/avatar', token);

    expect([res.status, res.body.avatarUrl]).toEqual([200, null]);
  });

  test("removing a Post's Progress photo", async () => {
    const { token } = await signUp(app);
    const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
    await uploadPhoto(app, token, id, png(RED));

    const res = await send(app, 'delete', `/posts/${id}/photo`, token);

    expect([res.status, res.body.photoUrl]).toEqual([200, null]);
  });

  test('removing an exercise from a Session', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const bench = await w.addExercise(token, id, 'Bench Press');

    const res = await send(app, 'delete', `/workouts/sessions/${id}/exercises/${bench}`, token);

    expect([res.status, sessionExercises(res)]).toEqual([200, []]);
  });

  test('deleting a Set', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const setId = await w.logOneSet(token, id);

    const res = await send(app, 'delete', `/workouts/sessions/${id}/sets/${setId}`, token);

    expect([res.status, objects(sessionExercises(res)[0], 'sets')]).toEqual([200, []]);
  });

  test('ungrouping a Superset', async () => {
    const { token } = await signUp(app);
    const id = await w.startSession(token);
    const grouped = await w.createSuperset(
      token,
      id,
      await w.addExercise(token, id, 'Bench Press'),
      await w.addExercise(token, id, 'Push-up'),
    );
    const supersetId = sessionExercises(grouped)[0].supersetId;

    const res = await send(app, 'delete', `/workouts/sessions/${id}/supersets/${supersetId}`, token);

    expect([res.status, sessionExercises(res).map((e) => e.supersetId)]).toEqual([200, [null, null]]);
  });
});
