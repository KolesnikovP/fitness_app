import type { TestApp } from './app';

export type Exercise = Record<string, unknown> & { id: string; name: string };

/** The "exercises" array of a list response. */
export function exercises(res: { body: unknown }): Exercise[] {
  const list = (res.body as { exercises?: unknown }).exercises;
  if (!Array.isArray(list)) throw new Error(`no exercises array in ${JSON.stringify(res.body)}`);
  return list as Exercise[];
}

export const names = (list: Exercise[]) => list.map((e) => e.name);

export const find = (list: Exercise[], name: string) => list.find((e) => e.name === name);

/** Creates a custom exercise and returns it. */
export async function createExercise(
  app: TestApp,
  token: string,
  name: string,
  muscleGroup: string,
  equipmentType: string,
): Promise<Exercise> {
  const res = await app.http
    .post('/exercises')
    .set('Authorization', `Bearer ${token}`)
    .send({ name, muscleGroup, equipmentType });
  if (res.status !== 201) throw new Error(`create ${name}: status ${res.status}, body ${JSON.stringify(res.body)}`);
  return res.body as Exercise;
}

/** The Canonical exercise named name, found through GET /exercises?q=. */
export async function canonicalExercise(app: TestApp, token: string, name: string): Promise<Exercise> {
  const res = await app.http.get(`/exercises?q=${encodeURIComponent(name)}`).set('Authorization', `Bearer ${token}`);
  const found = find(exercises(res), name);
  if (!found) throw new Error(`no canonical exercise named ${name}`);
  return found;
}
