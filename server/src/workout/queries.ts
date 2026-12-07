// Ported from backend/internal/workout/queries.sql, a function a query. Each
// takes the Database or a transaction; weights and RPEs are read as float8,
// as Go read them, and times as microseconds since the epoch, for goTime().
import type { SetType, WeightUnit } from '@fitness/contracts';
import { type Kysely, sql, type Transaction } from 'kysely';

import type { DB } from '../platform/db/schema';
import { epochMicros } from '../platform/http/time';
import type { RecordSet } from './records';

export type Queries = Kysely<DB> | Transaction<DB>;

const float8 = (column: string) => sql<number>`${sql.ref(column)}::float8`;
const nullableFloat8 = (column: string) => sql<number | null>`${sql.ref(column)}::float8`;
/** epochMicros() of a nullable column. */
const nullableEpochMicros = (column: string) =>
  sql<string | null>`(extract(epoch from ${sql.ref(column)}) * 1000000)::bigint::text`;

/** Postgres's now(): the time the transaction started, which a Session started in it starts at, in milliseconds, cut, not rounded, so a name never comes from a later part of the day. */
export async function transactionTime(db: Queries): Promise<number> {
  const { rows } = await sql<{
    now: string;
  }>`SELECT floor(extract(epoch from now()) * 1000)::bigint::text AS now`.execute(db);
  return Number(rows[0].now);
}

/** Starts a Session called givenName, from a Routine unless routineId is null, at the transaction's time. */
export async function startSession(
  db: Queries,
  params: { accountId: string; routineId: string | null; givenName: string },
): Promise<string> {
  const row = await db
    .insertInto('workout_sessions')
    .values({ account_id: params.accountId, routine_id: params.routineId, given_name: params.givenName })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

const sessionColumns = [
  'id',
  'routine_id',
  sql<string>`coalesce(name, given_name)`.as('name'),
  epochMicros('started_at').as('started_at'),
  nullableEpochMicros('finished_at').as('finished_at'),
] as const;

export function getSession(db: Queries, id: string, accountId: string) {
  return db
    .selectFrom('workout_sessions')
    .select(sessionColumns)
    .where('id', '=', id)
    .where('account_id', '=', accountId)
    .executeTakeFirst();
}

/** Renames the caller's Session; a null name clears it, so it is called the name it was given. Reports whether there was one. */
export async function renameSession(db: Queries, name: string | null, id: string, accountId: string): Promise<boolean> {
  const result = await db
    .updateTable('workout_sessions')
    .set({ name })
    .where('id', '=', id)
    .where('account_id', '=', accountId)
    .executeTakeFirst();
  return result.numUpdatedRows > 0n;
}

export function listSessionExercises(db: Queries, sessionId: string) {
  return db
    .selectFrom('session_exercises')
    .select([
      'id',
      'exercise_id',
      'note',
      'superset_id',
      'target_sets',
      'target_reps',
      nullableFloat8('target_weight').as('target_weight'),
      'target_weight_unit',
      'target_rest_seconds',
      'target_note',
      'planned_exercise_id',
      'substitute_ids',
    ])
    .where('session_id', '=', sessionId)
    .orderBy('created_at')
    .orderBy('id')
    .execute();
}

export function listSessionSets(db: Queries, sessionId: string) {
  return db
    .selectFrom('session_sets as s')
    .innerJoin('session_exercises as e', 'e.id', 's.session_exercise_id')
    .select([
      's.id',
      's.session_exercise_id',
      's.exercise_id',
      float8('s.weight').as('weight'),
      's.weight_unit',
      's.reps',
      's.note',
      nullableFloat8('s.rpe').as('rpe'),
      's.superset_id',
      's.set_type',
    ])
    .where('e.session_id', '=', sessionId)
    .orderBy('s.created_at')
    .orderBy('s.id')
    .execute();
}

export async function getSessionInProgress(db: Queries, accountId: string): Promise<string | undefined> {
  const row = await db
    .selectFrom('workout_sessions')
    .select('id')
    .where('account_id', '=', accountId)
    .where('finished_at', 'is', null)
    .executeTakeFirst();
  return row?.id;
}

/** Locks the caller's Session so a write can't race finishing it. Undefined if they have no such Session. */
export function lockSession(db: Queries, id: string, accountId: string) {
  return db
    .selectFrom('workout_sessions')
    .select('finished_at')
    .where('id', '=', id)
    .where('account_id', '=', accountId)
    .forUpdate()
    .executeTakeFirst();
}

export async function addSessionExercise(db: Queries, sessionId: string, exerciseId: string): Promise<void> {
  await db.insertInto('session_exercises').values({ session_id: sessionId, exercise_id: exerciseId }).execute();
}

/** Adds an exercise from a Routine's slot, with a copy of its Target and Substitutes. */
export async function addPlannedSessionExercise(
  db: Queries,
  params: {
    sessionId: string;
    exerciseId: string;
    substituteIds: string[];
    supersetId: string | null;
    targetSets: number;
    targetReps: number;
    targetWeight: number;
    targetWeightUnit: string;
    targetRestSeconds: number | null;
    targetNote: string;
  },
): Promise<void> {
  await db
    .insertInto('session_exercises')
    .values({
      session_id: params.sessionId,
      exercise_id: params.exerciseId,
      planned_exercise_id: params.exerciseId,
      substitute_ids: sql<string[]>`${params.substituteIds}::uuid[]`,
      superset_id: params.supersetId,
      target_sets: params.targetSets,
      target_reps: params.targetReps,
      // As float8, as Go sent it: numeric(7, 2) rounds a float8 and its shortest text differently.
      target_weight: sql<string>`${params.targetWeight}::float8`,
      target_weight_unit: params.targetWeightUnit,
      target_rest_seconds: params.targetRestSeconds,
      target_note: params.targetNote,
    })
    .execute();
}

/** A Set to log or correct. */
export interface SetValues {
  weight: number;
  weightUnit: WeightUnit;
  reps: number;
  rpe: number | null;
  note: string;
  setType: SetType;
}

/**
 * Logs a Set, provided the session exercise belongs to the Session, and
 * reports whether it did. The Set records the exercise being done now (a
 * Substitute, if swapped to one) and keeps the Superset its session exercise
 * is in now.
 */
export async function logSet(
  db: Queries,
  set: SetValues,
  sessionExerciseId: string,
  sessionId: string,
): Promise<boolean> {
  const result = await db
    .insertInto('session_sets')
    .columns([
      'session_exercise_id',
      'exercise_id',
      'weight',
      'weight_unit',
      'reps',
      'note',
      'rpe',
      'superset_id',
      'set_type',
    ])
    .expression((eb) =>
      eb
        .selectFrom('session_exercises as e')
        .select([
          'e.id',
          'e.exercise_id',
          sql<string>`${set.weight}::float8`.as('weight'),
          sql<string>`${set.weightUnit}`.as('weight_unit'),
          sql<number>`${set.reps}::int`.as('reps'),
          sql<string>`${set.note}`.as('note'),
          sql<string | null>`${set.rpe}::float8`.as('rpe'),
          'e.superset_id',
          sql<string>`${set.setType}`.as('set_type'),
        ])
        .where('e.id', '=', sessionExerciseId)
        .where('e.session_id', '=', sessionId),
    )
    .executeTakeFirst();
  return (result.numInsertedOrUpdatedRows ?? 0n) > 0n;
}

export async function countSessionSets(db: Queries, sessionId: string): Promise<number> {
  const row = await db
    .selectFrom('session_sets as s')
    .innerJoin('session_exercises as e', 'e.id', 's.session_exercise_id')
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .where('e.session_id', '=', sessionId)
    .executeTakeFirstOrThrow();
  return Number(row.count);
}

export async function finishSession(db: Queries, sessionId: string): Promise<void> {
  await db
    .updateTable('workout_sessions')
    .set({ finished_at: sql`now()` })
    .where('id', '=', sessionId)
    .execute();
}

export async function setSessionExerciseNote(db: Queries, id: string, sessionId: string, note: string): Promise<void> {
  await db
    .updateTable('session_exercises')
    .set({ note })
    .where('id', '=', id)
    .where('session_id', '=', sessionId)
    .execute();
}

export async function deleteSession(db: Queries, sessionId: string): Promise<void> {
  await db.deleteFrom('workout_sessions').where('id', '=', sessionId).execute();
}

export function listFinishedSessions(db: Queries, accountId: string) {
  return db
    .selectFrom('workout_sessions')
    .select(sessionColumns)
    .where('account_id', '=', accountId)
    .where('finished_at', 'is not', null)
    .orderBy('finished_at', 'desc')
    .orderBy('id')
    .execute();
}

/**
 * The exercises done in each Session: for each session exercise in order,
 * the exercise of each of its Sets in order, or its own if it has none.
 */
export function listExercisesOfSessions(db: Queries, sessionIds: string[]) {
  return db
    .selectFrom('session_exercises as e')
    .leftJoin('session_sets as s', 's.session_exercise_id', 'e.id')
    .select(['e.session_id', sql<string>`coalesce(s.exercise_id, e.exercise_id)`.as('exercise_id')])
    .where((eb) => eb('e.session_id', '=', eb.fn.any(eb.val(sessionIds))))
    .orderBy('e.created_at')
    .orderBy('e.id')
    .orderBy('s.created_at')
    .orderBy('s.id')
    .execute();
}

/** Whether the session exercise is one of the Session's. */
export async function hasSessionExercise(db: Queries, id: string, sessionId: string): Promise<boolean> {
  const row = await db
    .selectFrom('session_exercises')
    .select('id')
    .where('id', '=', id)
    .where('session_id', '=', sessionId)
    .executeTakeFirst();
  return row !== undefined;
}

export async function swapExercise(db: Queries, id: string, sessionId: string, exerciseId: string): Promise<void> {
  await db
    .updateTable('session_exercises')
    .set({ exercise_id: exerciseId })
    .where('id', '=', id)
    .where('session_id', '=', sessionId)
    .execute();
}

/** The Superset of each of the given session exercises that is in the Session. */
export function listSupersetsOf(db: Queries, sessionId: string, ids: string[]) {
  return db
    .selectFrom('session_exercises')
    .select(['id', 'superset_id'])
    .where('session_id', '=', sessionId)
    .where((eb) => eb('id', '=', eb.fn.any(eb.val(ids))))
    .execute();
}

export async function assignSuperset(db: Queries, supersetId: string, sessionId: string, ids: string[]): Promise<void> {
  await db
    .updateTable('session_exercises')
    .set({ superset_id: supersetId })
    .where('session_id', '=', sessionId)
    .where((eb) => eb('id', '=', eb.fn.any(eb.val(ids))))
    .execute();
}

/** Deletes a session exercise, provided it belongs to the Session, and reports whether it did. Its Sets go with it. */
export async function deleteSessionExercise(db: Queries, id: string, sessionId: string): Promise<boolean> {
  const result = await db
    .deleteFrom('session_exercises')
    .where('id', '=', id)
    .where('session_id', '=', sessionId)
    .executeTakeFirst();
  return result.numDeletedRows > 0n;
}

/**
 * Takes any session exercise left alone in its Superset out of it, since a
 * Superset needs two or more. Sets already logged keep the Superset.
 */
export async function ungroupLoneSupersetMembers(db: Queries, sessionId: string): Promise<void> {
  await db
    .updateTable('session_exercises as e')
    .set({ superset_id: null })
    .where('e.session_id', '=', sessionId)
    .where('e.superset_id', 'is not', null)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('session_exercises as o')
            .select(sql.lit(1).as('one'))
            .whereRef('o.session_id', '=', 'e.session_id')
            .whereRef('o.superset_id', '=', 'e.superset_id')
            .whereRef('o.id', '<>', 'e.id'),
        ),
      ),
    )
    .execute();
}

/** Takes the Session's exercises out of the Superset, and reports whether there were any. */
export async function ungroupSuperset(db: Queries, sessionId: string, supersetId: string): Promise<boolean> {
  const result = await db
    .updateTable('session_exercises')
    .set({ superset_id: null })
    .where('session_id', '=', sessionId)
    .where('superset_id', '=', supersetId)
    .executeTakeFirst();
  return result.numUpdatedRows > 0n;
}

/**
 * Corrects a Set, provided it belongs to the Session, and reports whether it
 * did. It keeps its order and the Superset it was logged in.
 */
export async function updateSet(db: Queries, set: SetValues, id: string, sessionId: string): Promise<boolean> {
  const result = await db
    .updateTable('session_sets as s')
    .from('session_exercises as e')
    .set({
      weight: sql<string>`${set.weight}::float8`,
      weight_unit: set.weightUnit,
      reps: set.reps,
      rpe: sql<string | null>`${set.rpe}::float8`,
      note: set.note,
      set_type: set.setType,
    })
    .where('s.id', '=', id)
    .whereRef('e.id', '=', 's.session_exercise_id')
    .where('e.session_id', '=', sessionId)
    .executeTakeFirst();
  return result.numUpdatedRows > 0n;
}

/** Deletes a Set, provided it belongs to the Session, and reports whether it did. */
export async function deleteSet(db: Queries, id: string, sessionId: string): Promise<boolean> {
  const result = await db
    .deleteFrom('session_sets as s')
    .using('session_exercises as e')
    .where('s.id', '=', id)
    .whereRef('e.id', '=', 's.session_exercise_id')
    .where('e.session_id', '=', sessionId)
    .executeTakeFirst();
  return result.numDeletedRows > 0n;
}

/** The caller's Sessions finished at or after from and before to, each in microseconds since the epoch. */
export function listFinishedSessionsBetween(db: Queries, accountId: string, fromMicros: bigint, toMicros: bigint) {
  const at = (micros: bigint) =>
    sql<Date>`'epoch'::timestamptz + ${micros.toString()}::bigint * interval '1 microsecond'`;
  return db
    .selectFrom('workout_sessions')
    .select(['id', epochMicros('started_at').as('started_at'), epochMicros('finished_at').as('finished_at')])
    .where('account_id', '=', accountId)
    .where('finished_at', '>=', at(fromMicros))
    .where('finished_at', '<', at(toMicros))
    .orderBy('finished_at', 'desc')
    .orderBy('id')
    .execute();
}

/** The working Sets logged in each of the Sessions, for working out their stats: warm-ups count toward none. */
export function listSetsOfSessions(db: Queries, sessionIds: string[]) {
  return db
    .selectFrom('session_sets as s')
    .innerJoin('session_exercises as e', 'e.id', 's.session_exercise_id')
    .select(['e.session_id', 's.exercise_id', float8('s.weight').as('weight'), 's.weight_unit', 's.reps'])
    .where((eb) => eb('e.session_id', '=', eb.fn.any(eb.val(sessionIds))))
    .where('s.set_type', '<>', 'warmup')
    .orderBy('s.created_at')
    .orderBy('s.id')
    .$narrowType<{ weight_unit: WeightUnit }>()
    .execute();
}

/**
 * Every working Set the account logged of the exercises in its finished
 * Sessions, in the order they were done: by Session finished, then as
 * logged. Personal records, Record tiers and Bests are worked out from
 * these; warm-ups count toward none.
 */
export async function listFinishedSetsOfExercises(
  db: Queries,
  accountId: string,
  exerciseIds: string[],
): Promise<RecordSet[]> {
  const rows = await db
    .selectFrom('session_sets as s')
    .innerJoin('session_exercises as e', 'e.id', 's.session_exercise_id')
    .innerJoin('workout_sessions as w', 'w.id', 'e.session_id')
    .select([
      'w.id as session_id',
      epochMicros('w.finished_at').as('finished_at'),
      's.id',
      's.exercise_id',
      float8('s.weight').as('weight'),
      's.weight_unit',
      's.reps',
    ])
    .where('w.account_id', '=', accountId)
    .where('w.finished_at', 'is not', null)
    .where((eb) => eb('s.exercise_id', '=', eb.fn.any(eb.val(exerciseIds))))
    .where('s.set_type', '<>', 'warmup')
    .orderBy('w.finished_at')
    .orderBy('w.id')
    .orderBy('s.created_at')
    .orderBy('s.id')
    .execute();
  return rows.map((row) => ({
    sessionId: row.session_id,
    finishedAt: row.finished_at,
    id: row.id,
    exerciseId: row.exercise_id,
    weight: row.weight,
    // The table's CHECK constraint holds it to kg or lb.
    weightUnit: row.weight_unit as RecordSet['weightUnit'],
    reps: row.reps,
  }));
}

/** When each of the account's finished Sessions finished, in milliseconds since the epoch. */
export async function listFinishedTimes(db: Queries, accountId: string): Promise<number[]> {
  const rows = await db
    .selectFrom('workout_sessions')
    .select(sql<string>`(floor(extract(epoch from finished_at) * 1000))::bigint::text`.as('finished_at'))
    .where('account_id', '=', accountId)
    .where('finished_at', 'is not', null)
    .execute();
  return rows.map((row) => Number(row.finished_at));
}

/** Every exercise the account has logged a Set of in a finished Session. */
export async function listFinishedExerciseIds(db: Queries, accountId: string): Promise<string[]> {
  const rows = await db
    .selectFrom('session_sets as s')
    .innerJoin('session_exercises as e', 'e.id', 's.session_exercise_id')
    .innerJoin('workout_sessions as w', 'w.id', 'e.session_id')
    .select('s.exercise_id')
    .distinct()
    .where('w.account_id', '=', accountId)
    .where('w.finished_at', 'is not', null)
    .execute();
  return rows.map((row) => row.exercise_id);
}

/**
 * Last time for each of the exercises: every Set of it, warm-ups too, in the
 * account's most recent finished Session with a Set of it, as logged. A Set
 * counts for the exercise it records, so a swapped one for the exercise
 * swapped to.
 */
export function listLastTimeSets(db: Queries, accountId: string, exerciseIds: string[]) {
  return db
    .with('last', (qb) =>
      qb
        .selectFrom('session_sets as s')
        .innerJoin('session_exercises as e', 'e.id', 's.session_exercise_id')
        .innerJoin('workout_sessions as w', 'w.id', 'e.session_id')
        .distinctOn('s.exercise_id')
        .select(['s.exercise_id', 'w.id as session_id'])
        .where('w.account_id', '=', accountId)
        .where('w.finished_at', 'is not', null)
        .where((eb) => eb('s.exercise_id', '=', eb.fn.any(eb.val(exerciseIds))))
        .orderBy('s.exercise_id')
        .orderBy('w.finished_at', 'desc')
        .orderBy('w.id', 'desc'),
    )
    .selectFrom('session_sets as s')
    .innerJoin('session_exercises as e', 'e.id', 's.session_exercise_id')
    .innerJoin('last', (join) =>
      join.onRef('last.exercise_id', '=', 's.exercise_id').onRef('last.session_id', '=', 'e.session_id'),
    )
    .select([
      's.exercise_id',
      float8('s.weight').as('weight'),
      's.weight_unit',
      's.reps',
      nullableFloat8('s.rpe').as('rpe'),
      's.set_type',
    ])
    .orderBy('s.created_at')
    .orderBy('s.id')
    .$narrowType<{ weight_unit: WeightUnit }>()
    .execute();
}
