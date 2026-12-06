// Ported from backend/internal/program/program_test.go.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { canonicalExercise, createExercise } from './support/exercises';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const send = (method: 'get' | 'post' | 'put' | 'delete', token: string, path: string, body?: object) => {
  let req = app.http[method](path);
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  return body === undefined ? req : req.send(body);
};

type Json = Record<string, unknown>;

/** body[key] as a list of JSON objects. */
function objects(body: unknown, key: string): Json[] {
  const list = (body as Json)[key];
  if (!Array.isArray(list)) throw new Error(`no ${key} array in ${JSON.stringify(body)}`);
  return list as Json[];
}

/** A library exercise's id, by its exact name. */
const exerciseId = async (token: string, name: string) => (await canonicalExercise(app, token, name)).id;

/** An Exercise slot of the named library exercise, 3 x 10 at 50 kg, in supersetGroup if given. */
async function slot(token: string, name: string, supersetGroup: number | null = null): Promise<Json> {
  return {
    exerciseId: await exerciseId(token, name),
    targetSets: 3,
    targetReps: 10,
    targetWeight: 50,
    weightUnit: 'kg',
    supersetGroup,
  };
}

/** Creates a routine of the named library exercises, each 3 x 10 at 50 kg, and returns its id. */
async function createRoutine(token: string, name: string, ...exercises: string[]): Promise<string> {
  const slots = await Promise.all(exercises.map((e) => slot(token, e)));
  const res = await send('post', token, '/routines', { name, slots });
  if (res.status !== 201) throw new Error(`create routine: status ${res.status}, body ${JSON.stringify(res.body)}`);
  return res.body.id;
}

const createCustomExercise = async (token: string, name: string) =>
  (await createExercise(app, token, name, 'quads', 'machine')).id;

describe('CreateRoutine', () => {
  test('creates a routine with its slots in order', async () => {
    const { token } = await signUp(app);

    const res = await send('post', token, '/routines', {
      name: '  Push day ',
      slots: [
        {
          exerciseId: await exerciseId(token, 'Bench Press'),
          targetSets: 3,
          targetReps: 5,
          targetWeight: 100,
          weightUnit: 'kg',
          restSeconds: 180,
          note: ' Pause on the chest ',
        },
        {
          exerciseId: await exerciseId(token, 'Overhead Press'),
          targetSets: 4,
          targetReps: 8,
          targetWeight: 95,
          weightUnit: 'lb',
        },
      ],
    });

    expect(res.status).toBe(201);
    expect(res.body.id).toEqual(expect.any(String));
    expect(res.body.name).toBe('Push day');
    const slots = objects(res.body, 'slots');
    expect(slots).toHaveLength(2);
    const [bench, press] = slots;
    expect(bench).toMatchObject({
      name: 'Bench Press',
      targetSets: 3,
      targetReps: 5,
      targetWeight: 100,
      weightUnit: 'kg',
      restSeconds: 180,
      note: 'Pause on the chest',
      supersetGroup: null,
    });
    expect(press).toMatchObject({
      name: 'Overhead Press',
      targetSets: 4,
      targetWeight: 95,
      weightUnit: 'lb',
      restSeconds: null,
      note: '',
    });
  });

  test('groups slots into supersets, numbered in routine order', async () => {
    const { token } = await signUp(app);

    const res = await send('post', token, '/routines', {
      name: 'Pull day',
      slots: [
        await slot(token, 'Deadlift'),
        await slot(token, 'Lat Pulldown', 7),
        await slot(token, 'Bench Press', 3),
        await slot(token, 'Overhead Press', 7),
        await slot(token, 'Back Squat', 3),
      ],
    });

    expect(res.status).toBe(201);
    expect(objects(res.body, 'slots').map((s) => s.supersetGroup)).toEqual([null, 1, 2, 1, 2]);
  });

  test("refuses what it can't save", async () => {
    const { token } = await signUp(app);
    const bench = async (change: Json = {}) => ({ ...(await slot(token, 'Bench Press')), ...change });
    const other = await signUp(app);
    const othersExercise = await createCustomExercise(other.token, 'Belt Squat');

    const cases: [string, object, number, string][] = [
      ['blank name', { name: '  ', slots: [await bench()] }, 400, 'invalid_name'],
      ['no slots', { name: 'Empty', slots: [] }, 400, 'invalid_slots'],
      ['no target sets', { name: 'R', slots: [await bench({ targetSets: null })] }, 400, 'invalid_target_sets'],
      ['too many sets', { name: 'R', slots: [await bench({ targetSets: 21 })] }, 400, 'invalid_target_sets'],
      ['zero reps', { name: 'R', slots: [await bench({ targetReps: 0 })] }, 400, 'invalid_target_reps'],
      ['no weight', { name: 'R', slots: [await bench({ targetWeight: null })] }, 400, 'invalid_target_weight'],
      ['bad unit', { name: 'R', slots: [await bench({ weightUnit: 'st' })] }, 400, 'invalid_weight_unit'],
      ['zero rest', { name: 'R', slots: [await bench({ restSeconds: 0 })] }, 400, 'invalid_rest'],
      [
        'superset of one',
        { name: 'R', slots: [await bench({ supersetGroup: 1 }), await bench()] },
        400,
        'invalid_superset',
      ],
      [
        "another user's exercise",
        { name: 'R', slots: [await bench({ exerciseId: othersExercise })] },
        404,
        'exercise_not_found',
      ],
    ];
    for (const [name, body, status, code] of cases) {
      const res = await send('post', token, '/routines', body);
      expect({ name, status: res.status, code: errorCode(res) }).toEqual({ name, status, code });
    }
  });

  test('requires a login', async () => {
    const res = await send('post', '', '/routines', { name: 'R' });

    expect(res.status).toBe(401);
  });
});

describe('BrowseRoutines', () => {
  test("lists the caller's routines by name, with their exercises", async () => {
    const { token } = await signUp(app);
    await createRoutine(token, 'Push day', 'Bench Press', 'Overhead Press');
    await createRoutine(token, 'legs', 'Back Squat');
    const other = await signUp(app);
    await createRoutine(other.token, 'Not mine', 'Deadlift');

    const res = await send('get', token, '/routines');

    expect(res.status).toBe(200);
    const routines = objects(res.body, 'routines');
    expect(routines.map((r) => r.name)).toEqual(['legs', 'Push day']);
    expect(routines[1].exerciseNames).toEqual(['Bench Press', 'Overhead Press']);
  });

  test('lists none for a new user', async () => {
    const { token } = await signUp(app);

    const res = await send('get', token, '/routines');

    expect(objects(res.body, 'routines')).toEqual([]);
  });

  test('gets one routine with its slots', async () => {
    const { token } = await signUp(app);
    const id = await createRoutine(token, 'Push day', 'Bench Press', 'Overhead Press');

    const res = await send('get', token, `/routines/${id}`);

    expect([res.status, res.body.name]).toEqual([200, 'Push day']);
    expect(objects(res.body, 'slots').map((s) => s.name)).toEqual(['Bench Press', 'Overhead Press']);
  });

  test("never shows another user's routine", async () => {
    const owner = await signUp(app);
    const id = await createRoutine(owner.token, 'Push day', 'Bench Press');
    const { token } = await signUp(app);

    const res = await send('get', token, `/routines/${id}`);

    expect([res.status, errorCode(res)]).toEqual([404, 'routine_not_found']);
  });
});

describe('EditRoutine', () => {
  test('replaces the name and slots', async () => {
    const { token } = await signUp(app);
    const id = await createRoutine(token, 'Push day', 'Bench Press', 'Overhead Press');
    const press = { ...(await slot(token, 'Overhead Press')), targetSets: 5 };

    const res = await send('put', token, `/routines/${id}`, {
      name: 'Push day B',
      slots: [press, await slot(token, 'Dumbbell Bench Press')],
    });

    expect(res.status).toBe(200);
    const got = await send('get', token, `/routines/${id}`);
    expect(got.body.name).toBe('Push day B');
    const slots = objects(got.body, 'slots');
    expect(slots.map((s) => [s.name, s.targetSets])).toEqual([
      ['Overhead Press', 5],
      ['Dumbbell Bench Press', 3],
    ]);
  });

  test('refuses an invalid edit and keeps the routine as it was', async () => {
    const { token } = await signUp(app);
    const id = await createRoutine(token, 'Push day', 'Bench Press');

    const res = await send('put', token, `/routines/${id}`, { name: 'Push', slots: [] });

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_slots']);
    const got = await send('get', token, `/routines/${id}`);
    expect(got.body.name).toBe('Push day');
    expect(objects(got.body, 'slots')).toHaveLength(1);
  });

  test("refuses another user's routine", async () => {
    const owner = await signUp(app);
    const id = await createRoutine(owner.token, 'Push day', 'Bench Press');
    const { token } = await signUp(app);

    const res = await send('put', token, `/routines/${id}`, {
      name: 'Mine now',
      slots: [await slot(token, 'Deadlift')],
    });

    expect([res.status, errorCode(res)]).toEqual([404, 'routine_not_found']);
  });
});

describe('DeleteRoutine', () => {
  test('deletes the routine', async () => {
    const { token } = await signUp(app);
    const id = await createRoutine(token, 'Push day', 'Bench Press');

    const res = await send('delete', token, `/routines/${id}`);

    expect(res.status).toBe(204);
    expect((await send('get', token, `/routines/${id}`)).status).toBe(404);
  });

  test("refuses another user's routine", async () => {
    const owner = await signUp(app);
    const id = await createRoutine(owner.token, 'Push day', 'Bench Press');
    const { token } = await signUp(app);

    const res = await send('delete', token, `/routines/${id}`);

    expect([res.status, errorCode(res)]).toEqual([404, 'routine_not_found']);
    expect((await send('get', owner.token, `/routines/${id}`)).status).toBe(200);
  });
});

describe('SlotSubstitutes', () => {
  test("saves a slot's substitutes in order, with their names", async () => {
    const { token } = await signUp(app);
    const substituteIds = [await exerciseId(token, 'Dumbbell Bench Press'), await exerciseId(token, 'Push-up')];
    const bench = { ...(await slot(token, 'Bench Press')), substituteIds };

    const res = await send('post', token, '/routines', {
      name: 'Push day',
      slots: [bench, await slot(token, 'Overhead Press')],
    });

    expect(res.status).toBe(201);
    const got = await send('get', token, `/routines/${res.body.id}`);
    const slots = objects(got.body, 'slots');
    expect(objects(slots[0], 'substitutes')).toEqual([
      { exerciseId: substituteIds[0], name: 'Dumbbell Bench Press' },
      { exerciseId: substituteIds[1], name: 'Push-up' },
    ]);
    expect(objects(slots[1], 'substitutes')).toEqual([]);
  });

  test('replaces them when the routine is edited', async () => {
    const { token } = await signUp(app);
    const bench = { ...(await slot(token, 'Bench Press')), substituteIds: [await exerciseId(token, 'Push-up')] };
    const created = await send('post', token, '/routines', { name: 'Push day', slots: [bench] });
    bench.substituteIds = [await exerciseId(token, 'Cable Crossover')];

    const res = await send('put', token, `/routines/${created.body.id}`, { name: 'Push day', slots: [bench] });

    expect(res.status).toBe(200);
    expect(objects(objects(res.body, 'slots')[0], 'substitutes').map((s) => s.name)).toEqual(['Cable Crossover']);
  });

  test("refuses substitutes it can't save", async () => {
    const { token } = await signUp(app);
    const other = await signUp(app);
    const benchId = await exerciseId(token, 'Bench Press');
    const pushUp = await exerciseId(token, 'Push-up');
    const cases: [string, unknown, number, string][] = [
      ["the slot's own exercise", [benchId], 400, 'invalid_substitutes'],
      ['the same one twice', [pushUp, pushUp], 400, 'invalid_substitutes'],
      ['more than ten', Array(11).fill(pushUp), 400, 'invalid_substitutes'],
      ['not an id', ['nope'], 404, 'exercise_not_found'],
      ["another user's exercise", [await createCustomExercise(other.token, 'Hack Squat')], 404, 'exercise_not_found'],
    ];
    for (const [name, ids, status, code] of cases) {
      const bench = { ...(await slot(token, 'Bench Press')), substituteIds: ids };
      const res = await send('post', token, '/routines', { name: 'R', slots: [bench] });
      expect({ name, status: res.status, code: errorCode(res) }).toEqual({ name, status, code });
    }
  });
});

// Not in Go's tests: how bodies and paths read, as Go read them.
describe('RoutineBodies', () => {
  test.each([
    ['a fractional number', { targetSets: 3.5 }],
    ['a number too big for an int32', { targetReps: 2 ** 31 }],
    ['an unknown field', { sets: 3 }],
    ['a wrong type', { note: 5 }],
  ])('refuses %s in a slot as invalid_json', async (_, change) => {
    const { token } = await signUp(app);

    const res = await send('post', token, '/routines', {
      name: 'R',
      slots: [{ ...(await slot(token, 'Deadlift')), ...change }],
    });

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_json']);
  });

  test('rounds a target weight to the hundredth as Go did, through float8', async () => {
    const { token } = await signUp(app);

    // Rounded from its text, this double would store 2.00; Go sent it as float8, which stores 2.01.
    const res = await send('post', token, '/routines', {
      name: 'R',
      slots: [{ ...(await slot(token, 'Deadlift')), targetWeight: 2.0049999999999995 }],
    });

    expect(objects(res.body, 'slots')[0].targetWeight).toBe(2.01);
  });

  test('reads a null slot as an empty one, whose missing exercise is not found', async () => {
    const { token } = await signUp(app);

    const res = await send('post', token, '/routines', { name: 'R', slots: [null] });

    expect([res.status, errorCode(res)]).toEqual([404, 'exercise_not_found']);
  });

  test('finds an exercise id that is not a UUID before it validates anything', async () => {
    const { token } = await signUp(app);

    const res = await send('post', token, '/routines', { name: '', slots: [{ targetSets: 0 }, { exerciseId: 'x' }] });

    expect([res.status, errorCode(res)]).toEqual([404, 'exercise_not_found']);
  });

  test.each(['get', 'put', 'delete'] as const)(
    'answers %s of a path id that is not a UUID with routine_not_found',
    async (method) => {
      const { token } = await signUp(app);

      const res = await send(method, token, '/routines/nope', method === 'put' ? { name: 'R', slots: [] } : undefined);

      expect([res.status, errorCode(res)]).toEqual([404, 'routine_not_found']);
    },
  );

  test('writes updatedAt as Go did, to the microsecond, and moves it on an edit', async () => {
    const { token } = await signUp(app);
    const id = await createRoutine(token, 'Push day', 'Bench Press');
    const before = (await send('get', token, `/routines/${id}`)).body.updatedAt;

    const edited = await send('put', token, `/routines/${id}`, {
      name: 'Push day',
      slots: [await slot(token, 'Deadlift')],
    });

    expect(before).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?(Z|[+-]\d\d:\d\d)$/);
    expect(objects((await send('get', token, '/routines')).body, 'routines')[0].updatedAt).toBe(edited.body.updatedAt);
    expect(Date.parse(edited.body.updatedAt)).toBeGreaterThanOrEqual(Date.parse(before));
    expect(edited.body.updatedAt).not.toBe(before);
  });
});
