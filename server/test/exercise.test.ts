// Ported from backend/internal/exercise/exercise_test.go.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { execSql } from './support/database';
import { createExercise as create, exercises, find, names } from './support/exercises';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const createExercise = (token: string, name: string, muscleGroup: string, equipmentType: string) =>
  create(app, token, name, muscleGroup, equipmentType);

const get = (token: string, path: string) => {
  const req = app.http.get(path);
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};
const post = (token: string, path: string, body: object) => {
  const req = app.http.post(path).send(body);
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

describe('ListExercises', () => {
  test('lists the canonical library, sorted by name', async () => {
    const { token } = await signUp(app);

    const res = await get(token, '/exercises');

    expect(res.status).toBe(200);
    const list = exercises(res);
    expect(list.length).toBeGreaterThanOrEqual(30);
    const bench = find(list, 'Bench Press');
    expect(bench).toMatchObject({ muscleGroup: 'chest', equipmentType: 'barbell', isCustom: false });
    for (let i = 1; i < list.length; i++) {
      // Go compared bytes: "<" on strings compares UTF-16 code units, the same for these names.
      expect(list[i - 1].name <= list[i].name).toBe(true);
    }
  });

  test('gives every canonical exercise Instructions and valid Secondary muscles', async () => {
    const { token } = await signUp(app);

    const list = exercises(await get(token, '/exercises'));

    for (const e of list) {
      const steps = e.instructions as unknown[];
      expect(Array.isArray(steps) && steps.every((step) => typeof step === 'string')).toBe(true);
      expect(steps.length).toBeGreaterThanOrEqual(4);
      expect(steps.length).toBeLessThanOrEqual(6);
      const secondary = e.secondaryMuscles as unknown[];
      expect(Array.isArray(secondary) && secondary.every((m) => typeof m === 'string')).toBe(true);
      expect(e.secondaryMuscles).not.toContain(e.muscleGroup);
    }
  });

  test('searches by part of the name, ignoring case', async () => {
    const { token } = await signUp(app);

    const res = await get(token, '/exercises?q=BENCH');

    expect(names(exercises(res))).toEqual(['Bench Press', 'Dumbbell Bench Press', 'Incline Bench Press']);
  });

  test('treats wildcard characters in the search as plain text', async () => {
    const { token } = await signUp(app);

    const res = await get(token, '/exercises?q=%25');

    expect(names(exercises(res))).toEqual([]);
  });

  test('filters by muscle group and equipment type together', async () => {
    const { token } = await signUp(app);

    const res = await get(token, '/exercises?muscleGroup=back&equipmentType=cable');

    expect(names(exercises(res))).toEqual(['Lat Pulldown', 'Seated Cable Row']);
  });

  test('combines the name search with a filter', async () => {
    const { token } = await signUp(app);

    const res = await get(token, '/exercises?q=press&equipmentType=dumbbell');

    expect(names(exercises(res))).toEqual([
      'Dumbbell Bench Press',
      'Dumbbell Shoulder Press',
      'Incline Dumbbell Press',
    ]);
  });

  test.each([
    ['muscleGroup=wings', 'invalid_muscle_group'],
    ['equipmentType=spaceship', 'invalid_equipment_type'],
  ])('rejects an unknown filter value: %s', async (query, code) => {
    const { token } = await signUp(app);

    const res = await get(token, `/exercises?${query}`);

    expect([res.status, errorCode(res)]).toEqual([400, code]);
  });

  test('requires a token', async () => {
    const res = await get('', '/exercises');

    expect(res.status).toBe(401);
  });
});

describe('CreateCustomExercise', () => {
  test('returns the new custom exercise', async () => {
    const { token } = await signUp(app);

    const created = await createExercise(token, '  Landmine Press  ', 'shoulders', 'barbell');

    expect(created).toMatchObject({
      name: 'Landmine Press',
      muscleGroup: 'shoulders',
      equipmentType: 'barbell',
      isCustom: true,
    });
    expect(created.id).not.toBe('');
    expect(created).toHaveProperty('imageUrl', null);
    expect(created).toHaveProperty('animatedDemoUrl', null);
  });

  test('has no Secondary muscles or Instructions unless given', async () => {
    const { token } = await signUp(app);

    const created = await createExercise(token, 'Landmine Row', 'back', 'barbell');

    expect(created.secondaryMuscles).toEqual([]);
    expect(created.instructions).toEqual([]);
  });

  test('keeps the Secondary muscles and trimmed Instructions given, in order', async () => {
    const { token } = await signUp(app);
    const res = await post(token, '/exercises', {
      name: 'Spoto Press',
      muscleGroup: 'chest',
      equipmentType: 'barbell',
      secondaryMuscles: ['triceps', 'shoulders'],
      instructions: ['  Lower the bar.  ', 'Pause above the chest.', 'Press.'],
    });
    expect(res.status).toBe(201);

    const got = await get(token, `/exercises/${res.body.id}`);

    for (const body of [res.body, got.body]) {
      expect(body.secondaryMuscles).toEqual(['triceps', 'shoulders']);
      expect(body.instructions).toEqual(['Lower the bar.', 'Pause above the chest.', 'Press.']);
    }
  });

  test("appears in the creator's library alongside canonical exercises", async () => {
    const { token } = await signUp(app);
    await createExercise(token, 'Belt Squat', 'quads', 'machine');

    const res = await get(token, '/exercises?muscleGroup=quads&equipmentType=machine');

    expect(names(exercises(res))).toEqual(['Belt Squat', 'Leg Extension', 'Leg Press']);
  });

  test('is hidden from other users', async () => {
    const mine = await signUp(app);
    const theirs = await signUp(app);
    await createExercise(mine.token, 'Secret Sled Push', 'full_body', 'other');

    const res = await get(theirs.token, '/exercises?q=sled');

    expect(names(exercises(res))).toEqual([]);
  });

  test('search matches a percent sign literally', async () => {
    const { token } = await signUp(app);
    await createExercise(token, '50% Pause Squat', 'quads', 'barbell');

    const res = await get(token, '/exercises?q=50%25');

    expect(names(exercises(res))).toEqual(['50% Pause Squat']);
  });

  const thing = { name: 'Thing', muscleGroup: 'chest', equipmentType: 'barbell' };
  test.each<[string, object, string]>([
    ['blank name', { ...thing, name: '   ' }, 'invalid_name'],
    ['name over 100 characters', { ...thing, name: 'a'.repeat(101) }, 'invalid_name'],
    ['missing muscle group', { name: 'Thing', equipmentType: 'barbell' }, 'invalid_muscle_group'],
    ['unknown equipmentType', { ...thing, equipmentType: 'rock' }, 'invalid_equipment_type'],
    [
      'its Muscle group as a Secondary muscle',
      { ...thing, secondaryMuscles: ['triceps', 'chest'] },
      'invalid_secondary_muscles',
    ],
    [
      'a repeated Secondary muscle',
      { ...thing, secondaryMuscles: ['triceps', 'triceps'] },
      'invalid_secondary_muscles',
    ],
    ['an unknown Secondary muscle', { ...thing, secondaryMuscles: ['upper_chest'] }, 'invalid_secondary_muscles'],
    ['a blank step', { ...thing, instructions: ['Lie down.', '   '] }, 'invalid_instructions'],
    ['a step over 500 characters', { ...thing, instructions: ['a'.repeat(501)] }, 'invalid_instructions'],
    ['more than 20 steps', { ...thing, instructions: Array(21).fill('Again.') }, 'invalid_instructions'],
  ])('rejects %s', async (_desc, body, code) => {
    const { token } = await signUp(app);

    const res = await post(token, '/exercises', body);

    expect([res.status, errorCode(res)]).toEqual([400, code]);
  });

  test('treats a token whose account is gone as logged out', async () => {
    const { email, token } = await signUp(app);
    await execSql('DELETE FROM accounts WHERE email = $1', [email]);

    const res = await post(token, '/exercises', { name: 'Orphan', muscleGroup: 'chest', equipmentType: 'barbell' });

    expect(res.status).toBe(401);
  });

  test('requires a token', async () => {
    const res = await post('', '/exercises', thing);

    expect(res.status).toBe(401);
  });
});

// Not in exercise_test.go: what Go answered, found by running it.
describe('CreateCustomExercise, as Go answered', () => {
  const thing = { name: 'Thing', muscleGroup: 'chest', equipmentType: 'barbell' };

  test('reads a null list as empty', async () => {
    const { token } = await signUp(app);

    const res = await post(token, '/exercises', { ...thing, secondaryMuscles: null, instructions: null });

    expect(res.status).toBe(201);
    expect([res.body.secondaryMuscles, res.body.instructions]).toEqual([[], []]);
  });

  test('trims the name as Go did, U+0085 included', async () => {
    const { token } = await signUp(app);

    const res = await post(token, '/exercises', { ...thing, name: '\u0085' });

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_name']);
  });

  test.each<[string, object, string, string]>([
    ['a null name', { ...thing, name: null }, 'invalid_name', 'Name must be 1 to 100 characters.'],
    [
      'a null step',
      { ...thing, instructions: [null] },
      'invalid_instructions',
      'instructions must be at most 20 steps, each 1 to 500 characters.',
    ],
    [
      'a null Secondary muscle',
      { ...thing, secondaryMuscles: [null] },
      'invalid_secondary_muscles',
      'secondaryMuscles must be distinct values from: chest, back, shoulders, biceps, triceps, forearms, abs, quads, hamstrings, glutes, calves, full_body, not including muscleGroup.',
    ],
    [
      'an unknown Muscle group',
      { ...thing, muscleGroup: 'wings' },
      'invalid_muscle_group',
      'muscleGroup must be one of: chest, back, shoulders, biceps, triceps, forearms, abs, quads, hamstrings, glutes, calves, full_body.',
    ],
    [
      'an unknown Equipment type',
      { ...thing, equipmentType: 'rock' },
      'invalid_equipment_type',
      'equipment type must be one of: barbell, dumbbell, machine, cable, bodyweight, kettlebell, band, other.',
    ],
  ])('refuses %s with its message', async (_desc, body, code, message) => {
    const { token } = await signUp(app);

    const res = await post(token, '/exercises', body);

    expect([res.status, res.body]).toEqual([400, { error: { code, message } }]);
  });
});

describe('GetExercise', () => {
  test('returns a canonical exercise', async () => {
    const { token } = await signUp(app);
    const deadlift = find(exercises(await get(token, '/exercises?q=deadlift')), 'Deadlift')!;

    const res = await get(token, `/exercises/${deadlift.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: 'Deadlift',
      muscleGroup: 'back',
      equipmentType: 'barbell',
      isCustom: false,
    });
  });

  test("returns a canonical exercise's Secondary muscles and Instructions", async () => {
    const { token } = await signUp(app);
    const incline = find(exercises(await get(token, '/exercises?q=incline')), 'Incline Bench Press')!;

    const res = await get(token, `/exercises/${incline.id}`);

    expect(res.body.secondaryMuscles).toEqual(['triceps', 'shoulders']);
    expect(res.body.instructions.length).toBeGreaterThan(0);
  });

  test("returns the caller's own custom exercise", async () => {
    const { token } = await signUp(app);
    const created = await createExercise(token, 'Zercher Squat', 'quads', 'barbell');

    const res = await get(token, `/exercises/${created.id}`);

    expect([res.status, res.body.name, res.body.isCustom]).toEqual([200, 'Zercher Squat', true]);
  });

  test("hides another user's custom exercise", async () => {
    const mine = await signUp(app);
    const theirs = await signUp(app);
    const created = await createExercise(mine.token, 'Private Move', 'abs', 'other');

    const res = await get(theirs.token, `/exercises/${created.id}`);

    expect([res.status, errorCode(res)]).toEqual([404, 'exercise_not_found']);
  });

  test.each(['00000000-0000-0000-0000-000000000000', 'not-a-uuid'])('404s for an unknown id: %s', async (id) => {
    const { token } = await signUp(app);

    const res = await get(token, `/exercises/${id}`);

    expect([res.status, errorCode(res)]).toEqual([404, 'exercise_not_found']);
  });

  // Not in exercise_test.go: Go's uuid.Parse read an id in any of its forms.
  test('reads an id written as 32 hex digits', async () => {
    const { token } = await signUp(app);
    const created = await createExercise(token, 'Hex Squat', 'quads', 'barbell');

    const res = await get(token, `/exercises/${created.id.replaceAll('-', '').toUpperCase()}`);

    expect([res.status, res.body.id]).toEqual([200, created.id]);
  });
});
