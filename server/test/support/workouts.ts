// The port of the helpers backend/internal/workout's tests share
// (workout_test.go), each taking the app.
import type { TestApp } from './app';
import { execSql } from './database';
import { canonicalExercise, createExercise } from './exercises';

export type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Sends method path with token (none if empty) and body, if given, as JSON. */
export function send(app: TestApp, method: Method, path: string, token: string, body?: unknown) {
  let req = app.http[method](path);
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  return body === undefined ? req : req.send(body as object);
}

/** body[key] as a list of JSON objects. */
export function objects(body: unknown, key: string): Json[] {
  const list = (body as Json | undefined)?.[key];
  if (!Array.isArray(list)) throw new Error(`no ${key} array in ${JSON.stringify(body)}`);
  return list as Json[];
}

/** The "exercises" array of a Session response. */
export const sessionExercises = (res: { body: unknown }) => objects(res.body, 'exercises');

/** A time the API wrote, as epoch milliseconds; throws if it isn't RFC 3339. */
export function parseTime(value: unknown): number {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(value) ||
    Number.isNaN(ms)
  ) {
    throw new Error(`not an RFC 3339 time: ${String(value)}`);
  }
  return ms;
}

function expectStatus(what: string, res: { status: number; body: unknown }, status: number) {
  if (res.status !== status) throw new Error(`${what}: status ${res.status}, body ${JSON.stringify(res.body)}`);
}

/** Workout helpers bound to app. */
export function workouts(app: TestApp) {
  const exerciseId = async (token: string, name: string) => (await canonicalExercise(app, token, name)).id;

  return {
    send: (method: Method, path: string, token: string, body?: unknown) => send(app, method, path, token, body),

    /** A library exercise's id, by its exact name. */
    exerciseId,

    /** Creates a custom quads machine exercise and returns its id. */
    createCustomExercise: async (token: string, name: string) =>
      (await createExercise(app, token, name, 'quads', 'machine')).id,

    /** Creates a routine from body and returns its id. */
    async createRoutine(token: string, body: object): Promise<string> {
      const res = await send(app, 'post', '/routines', token, body);
      expectStatus('create routine', res, 201);
      return res.body.id;
    },

    /** Starts a freeform Session and returns its id. */
    async startSession(token: string): Promise<string> {
      const res = await send(app, 'post', '/workouts/sessions', token);
      expectStatus('start session', res, 201);
      return res.body.id;
    },

    /** Adds a library exercise to a Session and returns the new session exercise's id. */
    async addExercise(token: string, sessionId: string, name: string): Promise<string> {
      const res = await send(app, 'post', `/workouts/sessions/${sessionId}/exercises`, token, {
        exerciseId: await exerciseId(token, name),
      });
      expectStatus('add exercise', res, 201);
      const list = sessionExercises(res);
      return list[list.length - 1].id;
    },

    /** Logs a Set of weight kg x reps. */
    async logSet(token: string, sessionId: string, sessionExerciseId: string, weight: number, reps: number) {
      const res = await send(
        app,
        'post',
        `/workouts/sessions/${sessionId}/exercises/${sessionExerciseId}/sets`,
        token,
        {
          weight,
          weightUnit: 'kg',
          reps,
        },
      );
      expectStatus('log set', res, 201);
    },

    /** Logs a Set of weight unit x reps. */
    async logSetIn(
      token: string,
      sessionId: string,
      sessionExerciseId: string,
      weight: number,
      weightUnit: string,
      reps: number,
    ) {
      const res = await send(
        app,
        'post',
        `/workouts/sessions/${sessionId}/exercises/${sessionExerciseId}/sets`,
        token,
        {
          weight,
          weightUnit,
          reps,
        },
      );
      expectStatus('log set', res, 201);
    },

    /** Logs a Set of weight kg x reps of the Set type type. */
    async logTypedSet(
      token: string,
      sessionId: string,
      sessionExerciseId: string,
      weight: number,
      reps: number,
      type: string,
    ) {
      const res = await send(
        app,
        'post',
        `/workouts/sessions/${sessionId}/exercises/${sessionExerciseId}/sets`,
        token,
        {
          weight,
          weightUnit: 'kg',
          reps,
          type,
        },
      );
      expectStatus(`log ${type} set`, res, 201);
    },

    /** Logs a finished Session of one exercise with the given Sets, and returns its id. */
    async logWorkout(token: string, exercise: string, ...sets: WorkingSet[]): Promise<string> {
      const id = await this.startSession(token);
      const e = await this.addExercise(token, id, exercise);
      for (const [weight, unit, reps] of sets) await this.logSetIn(token, id, e, weight, unit, reps);
      await this.finishSession(token, id);
      return id;
    },

    /** A Session's Personal records as its detail serves them, described by describeRecords. */
    async sessionRecords(token: string, sessionId: string): Promise<string[]> {
      const res = await send(app, 'get', `/workouts/sessions/${sessionId}`, token);
      return describeRecords(objects(res.body, 'personalRecords'));
    },

    /** GET the caller's progress at the Exercise. */
    progress: (token: string, exerciseId: string) =>
      send(app, 'get', `/workouts/exercises/${exerciseId}/progress`, token),

    async setUnitPreference(token: string, unit: string) {
      expectStatus('set unit preference', await send(app, 'patch', '/users/me', token, { unitPreference: unit }), 200);
    },

    /** Adds Bench Press to a Session, logs 100 kg x 5 and returns the Set's id. */
    async logOneSet(token: string, sessionId: string): Promise<string> {
      const bench = await this.addExercise(token, sessionId, 'Bench Press');
      const res = await send(app, 'post', `/workouts/sessions/${sessionId}/exercises/${bench}/sets`, token, {
        weight: 100,
        weightUnit: 'kg',
        reps: 5,
      });
      expectStatus('log set', res, 201);
      const exercises = sessionExercises(res);
      const sets = objects(exercises[exercises.length - 1], 'sets'); // Bench Press, just added.
      return sets[sets.length - 1].id;
    },

    async createSuperset(token: string, sessionId: string, ...sessionExerciseIds: string[]) {
      const res = await send(app, 'post', `/workouts/sessions/${sessionId}/supersets`, token, { sessionExerciseIds });
      expectStatus('create superset', res, 201);
      return res;
    },

    async finishSession(token: string, sessionId: string) {
      const res = await send(app, 'post', `/workouts/sessions/${sessionId}/finish`, token);
      expectStatus('finish session', res, 200);
      return res;
    },

    /** The exercises of the caller's Session in progress. */
    async currentExercises(token: string): Promise<Json[]> {
      const res = await send(app, 'get', '/workouts/sessions/current', token);
      if (res.body.session === null || typeof res.body.session !== 'object') {
        throw new Error(`no session in progress: ${JSON.stringify(res.body)}`);
      }
      return objects(res.body.session, 'exercises');
    },
  };
}

/**
 * Backdates a finished Session, which the API always stamps with now, so
 * tests can place it in time.
 */
export async function setSessionTimes(sessionId: string, started: Date, finished: Date): Promise<void> {
  await execSql('UPDATE workout_sessions SET started_at = $2, finished_at = $3 WHERE id = $1', [
    sessionId,
    started,
    finished,
  ]);
}

/** session.stats; throws if it has none. */
export function statsOf(session: Json): Json {
  if (session.stats === null || typeof session.stats !== 'object') {
    throw new Error(`no stats in ${JSON.stringify(session)}`);
  }
  return session.stats;
}

/** A Set to log: weight, unit and reps. */
export type WorkingSet = [weight: number, unit: string, reps: number];

/** Each record as "<exercise> <kind> <weight><unit>×<reps>", with <nil> for a missing field, as Go's %v printed one. */
export function describeRecords(records: Json[]): string[] {
  const v = (value: unknown) => (value === undefined || value === null ? '<nil>' : String(value));
  return records.map((r) => `${v(r.name)} ${v(r.kind)} ${v(r.weight)}${v(r.weightUnit)}×${v(r.reps)}`);
}

/** Each Session's progress point as "<id> estimated1RM <n> heaviest <n> setVol <n> vol <n> reps <n> record <bool>". */
export function describeProgress(sessions: Json[]): string[] {
  return sessions.map(
    (s) =>
      `${s.sessionId} estimated1RM ${s.estimated1RM} heaviest ${s.heaviestWeight} setVol ${s.setVolume} ` +
      `vol ${s.exerciseVolume} reps ${s.totalReps} record ${s.personalRecord}`,
  );
}
