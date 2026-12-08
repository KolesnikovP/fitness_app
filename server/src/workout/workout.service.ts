import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import {
  type AddExercise,
  type ChangeExercise,
  type CreateSuperset,
  type ExerciseBestList,
  type ExerciseProgress,
  type ExerciseRecords,
  type LastTimeSet,
  type RenameSession,
  type Routine,
  type SaveAsRoutine,
  type SaveSet,
  type Session,
  type SessionExercise,
  type SessionSummary,
  type SessionSet,
  type StartSession,
  type Stats,
  type Totals,
  type WeightUnit,
  setTypeSchema,
  weightUnitSchema,
} from '@fitness/contracts';

import { unauthorized } from '../auth/auth.guard';
import { EXERCISES, type Exercises } from '../exercise/exercises';
import { type Database, InjectDatabase } from '../database/database.module';
import { ApiError } from '../common/exceptions/api-error';
import { charCount, compare, trimSpace } from '../common/utils/text';
import { goTime } from '../common/utils/time';
import { parseUuid } from '../common/utils/uuid';
import { MAX_TARGET_SETS, type RoutineInput, ROUTINES, type Routines, type SlotInput } from '../program/routines';
import { PROFILES, type Profiles } from '../user/profiles';
import { givenName, MAX_NAME_CHARS, sessionTimeZone } from './name';
import { personalRecords } from './personal-records';
import * as q from './queries';
import type { Sessions } from './sessions';
import { bestEstimated1RM, bestsOf, bySession, type RecordSet, recordsBySession, repRecordsOf } from './records';
import { estimated1RM, inUnit, kgOf, type WorkingSet, setsPerMuscleGroup, statsOf, volumeOf } from './stats';

// Limits matching the session_sets CHECK constraints.
const MAX_WEIGHT = 9999.99;
const MAX_REPS = 1000;
const MAX_NOTE_CHARS = 500;
const MIN_RPE = 1;
const MAX_RPE = 10;

const sessionNotFound = () => new ApiError(404, 'session_not_found', 'Workout not found.');
const exerciseNotFound = () => new ApiError(404, 'exercise_not_found', 'Exercise not found.');
const routineNotFound = () => new ApiError(404, 'routine_not_found', 'Routine not found.');
const sessionExerciseNotFound = () =>
  new ApiError(404, 'session_exercise_not_found', "That exercise isn't in this workout.");
const setNotFound = () => new ApiError(404, 'set_not_found', "That set isn't in this workout.");
const supersetNotFound = () => new ApiError(404, 'superset_not_found', "That superset isn't in this workout.");
const invalidSwap = () => new ApiError(400, 'invalid_swap', 'Swap or replace only with an exercise you can see.');
const invalid = (code: string, message: string) => new ApiError(400, code, message);

/** A Postgres error's SQLSTATE, if err is one. */
const sqlState = (err: unknown) => (err as { code?: unknown } | null)?.code;

/** Changes the Session sessionId inside the transaction that holds its lock. */
type Change = (trx: q.Queries, sessionId: string) => Promise<void>;

/**
 * Trims a Set or exercise note; throws invalid_note if it's too long.
 */
function validNote(note: string): string {
  const trimmed = trimSpace(note);
  if (charCount(trimmed) > MAX_NOTE_CHARS) {
    throw invalid('invalid_note', `Notes can be at most ${MAX_NOTE_CHARS} characters.`);
  }
  return trimmed;
}

/** Whether rpe is blank or from 1 to 10 in half steps. */
function validRpe(rpe: number | null): boolean {
  return rpe === null || (rpe >= MIN_RPE && rpe <= MAX_RPE && rpe * 2 === Math.trunc(rpe * 2));
}

/** A Set as the client sent it, validated in Go's order; throws the ApiError for the first rule it breaks. */
export function validSet(body: SaveSet): q.SetValues {
  const weight = body.weight ?? null;
  if (weight === null || weight < 0 || weight > MAX_WEIGHT) {
    throw invalid('invalid_weight', `Weight must be from 0 to ${MAX_WEIGHT}.`);
  }
  const weightUnit = weightUnitSchema.safeParse(body.weightUnit ?? '');
  if (!weightUnit.success) {
    throw invalid('invalid_weight_unit', 'weightUnit must be "kg" or "lb".');
  }
  const reps = body.reps ?? null;
  if (reps === null || reps < 1 || reps > MAX_REPS) {
    throw invalid('invalid_reps', `Reps must be from 1 to ${MAX_REPS}.`);
  }
  const rpe = body.rpe ?? null;
  if (!validRpe(rpe)) {
    throw invalid('invalid_rpe', `RPE must be from ${MIN_RPE} to ${MAX_RPE} in half steps, or left blank.`);
  }
  const setType = setTypeSchema.safeParse(body.type || 'normal');
  if (!setType.success) {
    throw invalid('invalid_set_type', 'type must be "normal", "warmup", "failure" or "drop", or left blank.');
  }
  return {
    weight,
    weightUnit: weightUnit.data,
    reps,
    rpe,
    note: validNote(body.note ?? ''),
    setType: setType.data,
  };
}

/**
 * Describes a Routine like session: a slot for each exercise that has Sets,
 * of the Exercise its last Set was done with, targeting as many of its
 * planned Sets as were logged at the last one's weight and reps, and the
 * Supersets that still have two or more such exercises.
 */
export function routineInputOf(name: string, session: Session): RoutineInput {
  const logged = session.exercises.filter((e) => e.sets.length > 0);
  const supersetSizes = new Map<string, number>();
  for (const e of logged) {
    if (e.supersetId !== null) supersetSizes.set(e.supersetId, (supersetSizes.get(e.supersetId) ?? 0) + 1);
  }
  const groups = new Map<string, number>();
  const slots = logged.map((e): SlotInput => {
    const planned = plannedSets(e.sets);
    const last = planned[planned.length - 1];
    let supersetGroup: number | null = null;
    if (e.supersetId !== null && (supersetSizes.get(e.supersetId) ?? 0) >= 2) {
      if (!groups.has(e.supersetId)) groups.set(e.supersetId, groups.size + 1);
      supersetGroup = groups.get(e.supersetId)!;
    }
    return {
      exerciseId: e.sets[e.sets.length - 1].exerciseId,
      targetSets: Math.min(planned.length, MAX_TARGET_SETS),
      targetReps: last.reps,
      targetWeight: last.weight,
      weightUnit: last.weightUnit,
      restSeconds: null,
      note: '',
      supersetGroup,
      substituteIds: [],
    };
  });
  return { name, slots };
}

/**
 * The Sets of sets a Target would plan: the normal and failure ones, since a
 * Target plans no warm-ups or drops. With none of those, it's all of them.
 */
function plannedSets(sets: SessionSet[]): SessionSet[] {
  const planned = sets.filter((s) => s.type === 'normal' || s.type === 'failure');
  return planned.length === 0 ? sets : planned;
}

/** A Go RFC 3339 time, as Go's time.Parse(time.RFC3339, s) read one, in nanoseconds since the epoch; undefined if it isn't one. */
export function parseRfc3339(s: string): bigint | undefined {
  // As Go 1.26 parses it: its strict checks are off, so it takes a one-digit
  // hour, a comma before the fraction, any number of fraction digits (keeping
  // nine), and an offset up to 24:60; but T and Z only in upper case.
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{1,2}):(\d{2}):(\d{2})(?:[.,](\d+))?(?:(Z)|([+-])(\d{2}):(\d{2}))$/.exec(s);
  if (!m) return undefined;
  const [, year, month, day, hour, minute, second, fraction, z, sign, offsetHour, offsetMinute] = m;
  const [y, mo, d, h, mi, sec] = [year, month, day, hour, minute, second].map(Number);
  const daysIn = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (mo < 1 || mo > 12 || d < 1 || d > daysIn || h > 23 || mi > 59 || sec > 59) return undefined;
  let offsetMinutes = 0;
  if (z === undefined) {
    if (Number(offsetHour) > 24 || Number(offsetMinute) > 60) return undefined;
    offsetMinutes = (sign === '-' ? -1 : 1) * (Number(offsetHour) * 60 + Number(offsetMinute));
  }
  const utc = new Date(0);
  utc.setUTCFullYear(y, mo - 1, d);
  utc.setUTCHours(h, mi, sec, 0);
  const nanos = BigInt((fraction ?? '').slice(0, 9).padEnd(9, '0'));
  return (BigInt(utc.getTime()) - BigInt(offsetMinutes) * 60_000n) * 1_000_000n + nanos;
}

/**
 * Owns Sessions: the workouts a User logs, the Exercises added to each, the
 * Supersets they're in, and the Sets logged for them. Exercise names and
 * Muscle groups come from the exercise module through Exercises, Routines
 * from the program module through Routines, and the Unit preference from the
 * user module through Profiles; this module never reads their tables.
 * Ported from backend/internal/workout.
 */
@Injectable()
export class WorkoutService implements Sessions {
  constructor(
    @InjectDatabase() private readonly db: Database,
    @Inject(EXERCISES) private readonly exercises: Exercises,
    @Inject(ROUTINES) private readonly routines: Routines,
    @Inject(PROFILES) private readonly profiles: Profiles,
  ) {}

  /**
   * Starts a Session: freeform, or from body.routineId, pre-populated with the
   * Routine's slots and their Targets. It's named after its Routine, or else
   * for when it started in body.timeZone.
   */
  async start(callerId: string, body: StartSession): Promise<Session> {
    let routine: Routine | undefined;
    if (body.routineId !== null && body.routineId !== undefined) {
      const id = parseUuid(body.routineId);
      if (id === undefined) throw routineNotFound();
      routine = await this.routines.getRoutine(callerId, id);
      if (!routine) throw routineNotFound();
    }
    let id: string;
    try {
      id = await this.db.transaction().execute(async (trx) => {
        // Named by the database's clock, which also times its start and finish.
        const startedAt = await q.transactionTime(trx);
        const sessionId = await q.startSession(trx, {
          accountId: callerId,
          routineId: routine?.id ?? null,
          givenName: givenName(routine?.name ?? '', startedAt, sessionTimeZone(body.timeZone)),
        });
        // Slots sharing a Superset group start in one new Superset.
        const supersets = new Map<number, string>();
        for (const slot of routine?.slots ?? []) {
          let supersetId: string | null = null;
          if (slot.supersetGroup !== null) {
            if (!supersets.has(slot.supersetGroup)) supersets.set(slot.supersetGroup, randomUUID());
            supersetId = supersets.get(slot.supersetGroup)!;
          }
          await q.addPlannedSessionExercise(trx, {
            sessionId,
            exerciseId: slot.exerciseId,
            substituteIds: slot.substitutes.map((sub) => sub.exerciseId),
            supersetId,
            targetSets: slot.targetSets,
            targetReps: slot.targetReps,
            targetWeight: slot.targetWeight,
            targetWeightUnit: slot.weightUnit,
            targetRestSeconds: slot.restSeconds,
            targetNote: slot.note,
          });
        }
        return sessionId;
      });
    } catch (err) {
      if (sqlState(err) === '23505') {
        throw new ApiError(
          409,
          'session_in_progress',
          'Finish or discard your current workout before starting another.',
        );
      }
      // The token is valid but its account is gone.
      if (sqlState(err) === '23503') throw unauthorized();
      throw err;
    }
    return this.requireSession(callerId, id);
  }

  /** The caller's finished Sessions, newest first, with their stats and Personal records as they are now (ADR 0007). */
  async finishedSessions(callerId: string): Promise<SessionSummary[]> {
    const rows = await q.listFinishedSessions(this.db, callerId);
    const sessionIds = rows.map((row) => row.id);
    const exerciseRows = await q.listExercisesOfSessions(this.db, sessionIds);
    const names = await this.exercises.exerciseNames(
      callerId,
      exerciseRows.map((e) => e.exercise_id),
    );
    // Each exercise once, in the order it was first added.
    const namesBySession = new Map<string, string[]>();
    const exerciseIdsBySession = new Map<string, string[]>();
    for (const e of exerciseRows) {
      const name = names.get(e.exercise_id) ?? '';
      const sessionNames = namesBySession.get(e.session_id) ?? [];
      if (!sessionNames.includes(name)) sessionNames.push(name);
      namesBySession.set(e.session_id, sessionNames);
      const ids = exerciseIdsBySession.get(e.session_id) ?? [];
      if (!ids.includes(e.exercise_id)) ids.push(e.exercise_id);
      exerciseIdsBySession.set(e.session_id, ids);
    }
    const setsBySession = await this.setsOfSessions(sessionIds);
    const unit = await this.profiles.unitPreference(callerId);
    const setExerciseIds = [...setsBySession.values()].flat().map((s) => s.exerciseId);
    const { records } = await personalRecords(this.db, this.exercises, callerId, setExerciseIds, unit);
    const routineNames = await this.routines.routineNames(
      callerId,
      rows.flatMap((row) => (row.routine_id === null ? [] : [row.routine_id])),
    );
    return rows.map((row) => {
      // Only finished Sessions are listed.
      const finishedAt = row.finished_at!;
      return {
        id: row.id,
        name: row.name,
        routineName: routineName(routineNames, row.routine_id),
        startedAt: goTime(row.started_at),
        finishedAt: goTime(finishedAt),
        exerciseNames: namesBySession.get(row.id) ?? [],
        stats: statsOf(
          row.started_at,
          finishedAt,
          exerciseIdsBySession.get(row.id)?.length ?? 0,
          setsBySession.get(row.id) ?? [],
          unit,
        ),
        personalRecords: records.get(row.id) ?? [],
      };
    });
  }

  /** The caller's Session with this id if it's finished; undefined if they have no such finished Session. */
  async finishedSession(callerId: string, id: string): Promise<Session | undefined> {
    const session = await this.loadSession(callerId, id);
    return session?.finishedAt === null ? undefined : session;
  }

  /** The caller's Session in progress, or null, so the client can resume it after a restart. */
  async current(callerId: string): Promise<Session | null> {
    const id = await q.getSessionInProgress(this.db, callerId);
    if (id === undefined) return null;
    const session = await this.loadSession(callerId, id);
    if (!session) throw new Error(`load session: session ${id} in progress is gone`);
    return session;
  }

  /** One of the caller's Sessions, with its stats once finished; session_not_found if it isn't a UUID or theirs. */
  get(callerId: string, rawId: string): Promise<Session> {
    const id = parseUuid(rawId);
    if (id === undefined) throw sessionNotFound();
    return this.requireSession(callerId, id);
  }

  /**
   * Renames one of the caller's Sessions, in progress or finished. A blank
   * name clears it, so the Session is called the name it was given. Its
   * Routine keeps its own name.
   */
  async rename(callerId: string, rawId: string, body: RenameSession): Promise<Session> {
    if (body.name === null || body.name === undefined) {
      throw invalid('missing_name', 'Send the name as "name"; an empty one clears it.');
    }
    const name = trimSpace(body.name);
    if (charCount(name) > MAX_NAME_CHARS) {
      throw invalid('name_too_long', `Names can be at most ${MAX_NAME_CHARS} characters.`);
    }
    const id = parseUuid(rawId);
    if (id === undefined) throw sessionNotFound();
    if (!(await q.renameSession(this.db, name === '' ? null : name, id, callerId))) throw sessionNotFound();
    return this.requireSession(callerId, id);
  }

  async addExercise(callerId: string, rawId: string, body: AddExercise): Promise<Session> {
    const exerciseId = parseUuid(body.exerciseId ?? '');
    if (exerciseId === undefined) throw exerciseNotFound();
    const names = await this.exercises.exerciseNames(callerId, [exerciseId]);
    if (!names.has(exerciseId)) throw exerciseNotFound();
    return this.changeSession(callerId, rawId, (trx, sessionId) => q.addSessionExercise(trx, sessionId, exerciseId));
  }

  /**
   * Sets a session exercise's note, Swaps or Replaces its exercise, or both.
   * A Swap is to the planned exercise or one of its Substitutes, and a
   * Replace is with any other the User can see, so the only check is that
   * the User can see it. Sets logged after either record the new exercise;
   * the Routine isn't changed.
   */
  async changeExercise(
    callerId: string,
    rawId: string,
    rawSessionExerciseId: string,
    body: ChangeExercise,
  ): Promise<Session> {
    const noteSent = body.note ?? undefined;
    const exerciseIdSent = body.exerciseId ?? undefined;
    if (noteSent === undefined && exerciseIdSent === undefined) {
      throw invalid('invalid_note', 'Send a note (an empty one clears it), or an exerciseId to swap to.');
    }
    const note = noteSent === undefined ? undefined : validNote(noteSent);
    let swapTo: string | undefined;
    if (exerciseIdSent !== undefined) {
      swapTo = parseUuid(exerciseIdSent);
      if (swapTo === undefined) throw invalidSwap();
    }
    const sessionExerciseId = parseUuid(rawSessionExerciseId);
    if (sessionExerciseId === undefined) throw sessionExerciseNotFound();
    if (swapTo !== undefined) {
      const names = await this.exercises.exerciseNames(callerId, [swapTo]);
      if (!names.has(swapTo)) throw invalidSwap();
    }

    return this.changeSession(callerId, rawId, async (trx, sessionId) => {
      if (!(await q.hasSessionExercise(trx, sessionExerciseId, sessionId))) throw sessionExerciseNotFound();
      if (swapTo !== undefined) await q.swapExercise(trx, sessionExerciseId, sessionId, swapTo);
      if (note !== undefined) await q.setSessionExerciseNote(trx, sessionExerciseId, sessionId, note);
    });
  }

  /**
   * Deletes a session exercise and its Sets from the Session in progress. One
   * in a Superset leaves it, and one left alone in that Superset is ungrouped
   * too, since a Superset needs two or more.
   */
  removeExercise(callerId: string, rawId: string, rawSessionExerciseId: string): Promise<Session> {
    const sessionExerciseId = parseUuid(rawSessionExerciseId);
    if (sessionExerciseId === undefined) throw sessionExerciseNotFound();
    return this.changeSession(callerId, rawId, async (trx, sessionId) => {
      if (!(await q.deleteSessionExercise(trx, sessionExerciseId, sessionId))) throw sessionExerciseNotFound();
      await q.ungroupLoneSupersetMembers(trx, sessionId);
    });
  }

  logSet(callerId: string, rawId: string, rawSessionExerciseId: string, body: SaveSet): Promise<Session> {
    const set = validSet(body);
    const sessionExerciseId = parseUuid(rawSessionExerciseId);
    if (sessionExerciseId === undefined) throw sessionExerciseNotFound();
    return this.changeSession(callerId, rawId, async (trx, sessionId) => {
      if (!(await q.logSet(trx, set, sessionExerciseId, sessionId))) throw sessionExerciseNotFound();
    });
  }

  /** Corrects a logged Set. It keeps its place and the Superset it was logged in. */
  editSet(callerId: string, rawId: string, rawSetId: string, body: SaveSet): Promise<Session> {
    const set = validSet(body);
    const setId = parseUuid(rawSetId);
    if (setId === undefined) throw setNotFound();
    return this.changeSession(callerId, rawId, async (trx, sessionId) => {
      if (!(await q.updateSet(trx, set, setId, sessionId))) throw setNotFound();
    });
  }

  /** Deletes a logged Set from a Session in progress. */
  deleteSet(callerId: string, rawId: string, rawSetId: string): Promise<Session> {
    const setId = parseUuid(rawSetId);
    if (setId === undefined) throw setNotFound();
    return this.changeSession(callerId, rawId, async (trx, sessionId) => {
      if (!(await q.deleteSet(trx, setId, sessionId))) throw setNotFound();
    });
  }

  /** Groups two or more of the Session's exercises, none already in a Superset, into a new Superset. */
  createSuperset(callerId: string, rawId: string, body: CreateSuperset): Promise<Session> {
    const ids: string[] = [];
    for (const raw of body.sessionExerciseIds ?? []) {
      const id = parseUuid(raw ?? '');
      if (id === undefined) throw sessionExerciseNotFound();
      if (!ids.includes(id)) ids.push(id);
    }
    if (ids.length < 2) throw invalid('invalid_superset', 'A superset needs at least two different exercises.');

    return this.changeSession(callerId, rawId, async (trx, sessionId) => {
      const found = await q.listSupersetsOf(trx, sessionId, ids);
      if (found.length !== ids.length) throw sessionExerciseNotFound();
      if (found.some((e) => e.superset_id !== null)) {
        throw new ApiError(
          409,
          'already_in_superset',
          'One of those exercises is already in a superset. Ungroup it first.',
        );
      }
      await q.assignSuperset(trx, randomUUID(), sessionId, ids);
    });
  }

  /** Takes the exercises of a Superset out of it. Sets already logged keep the Superset they were logged in. */
  ungroupSuperset(callerId: string, rawId: string, rawSupersetId: string): Promise<Session> {
    const supersetId = parseUuid(rawSupersetId);
    if (supersetId === undefined) throw supersetNotFound();
    return this.changeSession(callerId, rawId, async (trx, sessionId) => {
      if (!(await q.ungroupSuperset(trx, sessionId, supersetId))) throw supersetNotFound();
    });
  }

  /** Records the Session as done. One with no Sets can't be finished; the client offers to discard it instead. */
  finish(callerId: string, rawId: string): Promise<Session> {
    return this.changeSession(callerId, rawId, async (trx, sessionId) => {
      if ((await q.countSessionSets(trx, sessionId)) === 0) {
        throw invalid('session_empty', 'Log at least one set before finishing.');
      }
      await q.finishSession(trx, sessionId);
    });
  }

  /** Deletes a Session in progress. Finished Sessions are kept. */
  async discard(callerId: string, rawId: string): Promise<void> {
    await this.inSessionInProgress(callerId, rawId, (trx, sessionId) => q.deleteSession(trx, sessionId));
  }

  /** Saves a finished Session as a new Routine, and returns the Routine as POST /routines does. */
  async saveAsRoutine(callerId: string, rawId: string, body: SaveAsRoutine): Promise<Routine> {
    const id = parseUuid(rawId);
    if (id === undefined) throw sessionNotFound();
    const session = await this.requireSession(callerId, id);
    if (session.finishedAt === null) {
      throw new ApiError(409, 'session_not_finished', 'Finish the workout before saving it as a routine.');
    }
    return this.routines.createRoutine(callerId, routineInputOf(body.name ?? '', session));
  }

  /**
   * Totals the caller's Sessions finished from from up to (not including)
   * to, both RFC 3339. The client sends the bounds of its local week, so the
   * server needs no time zone.
   */
  async totals(callerId: string, rawFrom: string, rawTo: string): Promise<Totals> {
    const from = parseRfc3339(rawFrom);
    const to = parseRfc3339(rawTo);
    if (from === undefined || to === undefined || from >= to) {
      throw invalid('invalid_range', 'Send from and to as RFC 3339 times, from before to.');
    }
    // To the microsecond, rounding toward zero, as pgx sent a time.Time.
    const rows = await q.listFinishedSessionsBetween(this.db, callerId, from / 1000n, to / 1000n);
    const setsBySession = await this.setsOfSessions(rows.map((row) => row.id));
    const sets = rows.flatMap((row) => setsBySession.get(row.id) ?? []);
    const muscleGroups = await this.exercises.exerciseMuscleGroups(
      callerId,
      sets.map((s) => s.exerciseId),
    );
    const unit = await this.profiles.unitPreference(callerId);
    return {
      sessionCount: rows.length,
      volume: volumeOf(sets, unit),
      volumeUnit: unit,
      setsPerMuscleGroup: setsPerMuscleGroup(sets, muscleGroups),
    };
  }

  /** The caller's current records for the Exercise. */
  async exerciseRecords(callerId: string, rawExerciseId: string): Promise<ExerciseRecords> {
    const { sets, unit } = await this.exerciseSets(callerId, rawExerciseId);
    return { bests: bestsOf(sets, unit), repRecords: repRecordsOf(sets, unit) };
  }

  /**
   * The caller's progress at the Exercise: a point per finished Session with
   * a Set of it, oldest first. Sets follow the Exercise they were done with
   * (ADR 0006).
   */
  async exerciseProgress(callerId: string, rawExerciseId: string): Promise<ExerciseProgress> {
    const { sets, unit } = await this.exerciseSets(callerId, rawExerciseId);
    // Only which Sessions set a record matters here, not each Set's tier.
    const { hits } = recordsBySession(sets);
    return {
      unit,
      sessions: bySession(sets).map((session) => {
        let topEstimated1RM = 0;
        let heaviestKg = 0;
        let topSetVolumeKg = 0;
        let totalReps = 0;
        for (const s of session) {
          const kg = kgOf(s.weight, s.weightUnit);
          topEstimated1RM = Math.max(topEstimated1RM, estimated1RM(kg, s.reps));
          heaviestKg = Math.max(heaviestKg, kg);
          topSetVolumeKg = Math.max(topSetVolumeKg, kg * s.reps);
          totalReps += s.reps;
        }
        return {
          sessionId: session[0].sessionId,
          finishedAt: goTime(session[0].finishedAt),
          estimated1RM: inUnit(topEstimated1RM, unit),
          heaviestWeight: inUnit(heaviestKg, unit),
          setVolume: inUnit(topSetVolumeKg, unit),
          exerciseVolume: volumeOf(session, unit),
          totalReps,
          personalRecord: (hits.get(session[0].sessionId)?.length ?? 0) > 0,
        };
      }),
    };
  }

  /** The best Estimated 1RM of every Exercise the caller has done with weight in a finished Session, by Exercise name. */
  async exerciseBests(callerId: string): Promise<ExerciseBestList> {
    const ids = await q.listFinishedExerciseIds(this.db, callerId);
    const sets = await q.listFinishedSetsOfExercises(this.db, callerId, ids);
    const names = await this.exercises.exerciseNames(callerId, ids);
    const unit = await this.profiles.unitPreference(callerId);

    const byExercise = new Map<string, RecordSet[]>();
    for (const s of sets) byExercise.set(s.exerciseId, [...(byExercise.get(s.exerciseId) ?? []), s]);
    const exercises: ExerciseBestList['exercises'] = [];
    for (const [id, exerciseSets] of byExercise) {
      const name = names.get(id);
      const top = bestEstimated1RM(exerciseSets, unit);
      if (name === undefined || top === undefined) continue;
      exercises.push({ exerciseId: id, name, best: top });
    }
    exercises.sort((a, b) => compare(a.name, b.name) || compare(a.exerciseId, b.exerciseId));
    return { exercises };
  }

  /**
   * The caller's Sets of the Exercise in their finished Sessions, in the order
   * they were done, and the caller's Unit preference; exercise_not_found if
   * the caller can't see the Exercise.
   */
  private async exerciseSets(
    callerId: string,
    rawExerciseId: string,
  ): Promise<{ sets: RecordSet[]; unit: WeightUnit }> {
    const id = parseUuid(rawExerciseId);
    if (id === undefined) throw exerciseNotFound();
    const names = await this.exercises.exerciseNames(callerId, [id]);
    if (!names.has(id)) throw exerciseNotFound();
    const sets = await q.listFinishedSetsOfExercises(this.db, callerId, [id]);
    return { sets, unit: await this.profiles.unitPreference(callerId) };
  }

  /** The working Sets logged in each of sessionIds. */
  private async setsOfSessions(sessionIds: string[]): Promise<Map<string, WorkingSet[]>> {
    const out = new Map<string, WorkingSet[]>();
    for (const row of await q.listSetsOfSessions(this.db, sessionIds)) {
      const sets = out.get(row.session_id) ?? [];
      sets.push({ exerciseId: row.exercise_id, weight: row.weight, weightUnit: row.weight_unit, reps: row.reps });
      out.set(row.session_id, sets);
    }
    return out;
  }

  /** Runs change on the caller's Session, as inSessionInProgress does, then returns the updated Session. */
  private async changeSession(callerId: string, rawId: string, change: Change): Promise<Session> {
    const id = await this.inSessionInProgress(callerId, rawId, change);
    return this.requireSession(callerId, id);
  }

  /**
   * Runs change inside a transaction holding the lock on the caller's
   * Session rawId, and returns its id once committed. Throws
   * session_not_found if the caller has no such Session, and
   * session_finished if it's finished; an error change throws rolls it back.
   */
  private async inSessionInProgress(callerId: string, rawId: string, change: Change): Promise<string> {
    const id = parseUuid(rawId);
    if (id === undefined) throw sessionNotFound();
    await this.db.transaction().execute(async (trx) => {
      const locked = await q.lockSession(trx, id, callerId);
      if (!locked) throw sessionNotFound();
      if (locked.finished_at !== null) throw new ApiError(409, 'session_finished', 'This workout is already finished.');
      await change(trx, id);
    });
    return id;
  }

  /** The caller's Session id; session_not_found if they have no such Session. */
  private async requireSession(callerId: string, id: string): Promise<Session> {
    const session = await this.loadSession(callerId, id);
    if (!session) throw sessionNotFound();
    return session;
  }

  /**
   * The caller's Session id with its exercises and Sets, and its stats once
   * finished; undefined when the caller has no such Session.
   */
  private async loadSession(callerId: string, id: string): Promise<Session | undefined> {
    const row = await q.getSession(this.db, id, callerId);
    if (!row) return undefined;
    const exerciseRows = await q.listSessionExercises(this.db, id);
    const setRows = await q.listSessionSets(this.db, id);

    const names = await this.exercises.exerciseNames(callerId, [
      ...exerciseRows.flatMap((e) => [
        e.exercise_id,
        ...e.substitute_ids,
        ...(e.planned_exercise_id === null ? [] : [e.planned_exercise_id]),
      ]),
      ...setRows.map((s) => s.exercise_id),
    ]);
    // As in Go, an Exercise the caller can no longer see is named "".
    const nameOf = (exerciseId: string) => names.get(exerciseId) ?? '';

    const sets = new Map<string, SessionSet[]>();
    for (const s of setRows) {
      const list = sets.get(s.session_exercise_id) ?? [];
      list.push({
        id: s.id,
        exerciseId: s.exercise_id,
        name: nameOf(s.exercise_id),
        weight: s.weight,
        // The table's CHECK constraints hold these to their values.
        weightUnit: weightUnitSchema.parse(s.weight_unit),
        reps: s.reps,
        rpe: s.rpe,
        note: s.note,
        supersetId: s.superset_id,
        recordTier: null,
        type: setTypeSchema.parse(s.set_type),
      });
      sets.set(s.session_exercise_id, list);
    }
    const exercises: SessionExercise[] = exerciseRows.map((e) => ({
      id: e.id,
      exerciseId: e.exercise_id,
      name: nameOf(e.exercise_id),
      note: e.note,
      supersetId: e.superset_id,
      // Columns set together, from a Routine's slot, or all null.
      target:
        e.target_sets === null
          ? null
          : {
              sets: e.target_sets,
              reps: e.target_reps!,
              weight: e.target_weight!,
              weightUnit: weightUnitSchema.parse(e.target_weight_unit),
              restSeconds: e.target_rest_seconds,
              note: e.target_note!,
            },
      planned:
        e.planned_exercise_id === null
          ? null
          : { exerciseId: e.planned_exercise_id, name: nameOf(e.planned_exercise_id) },
      substitutes: e.substitute_ids.map((exerciseId) => ({ exerciseId, name: nameOf(exerciseId) })),
      sets: sets.get(e.id) ?? [],
      lastTime: [],
    }));

    const unit = await this.profiles.unitPreference(callerId);
    const stats = row.finished_at === null ? null : sessionStats(row.started_at, row.finished_at, exercises, unit);
    if (row.finished_at === null) await this.addLastTime(callerId, unit, exercises);

    const inProgress: RecordSet[] =
      row.finished_at === null
        ? setRows
            .filter((s) => s.set_type !== 'warmup')
            .map((s) => ({
              sessionId: row.id,
              finishedAt: '',
              id: s.id,
              exerciseId: s.exercise_id,
              weight: s.weight,
              weightUnit: weightUnitSchema.parse(s.weight_unit),
              reps: s.reps,
            }))
        : [];
    const { records, tiers } = await personalRecords(
      this.db,
      this.exercises,
      callerId,
      setRows.map((s) => s.exercise_id),
      unit,
      inProgress,
    );
    for (const e of exercises) {
      for (const s of e.sets) s.recordTier = tiers.get(s.id) ?? null;
    }

    const routineNames =
      row.routine_id === null
        ? new Map<string, string>()
        : await this.routines.routineNames(callerId, [row.routine_id]);
    return {
      id: row.id,
      name: row.name,
      routineId: row.routine_id,
      routineName: routineName(routineNames, row.routine_id),
      startedAt: goTime(row.started_at),
      finishedAt: row.finished_at === null ? null : goTime(row.finished_at),
      exercises,
      stats,
      personalRecords: records.get(row.id) ?? [],
    };
  }

  /** Gives each exercise of a Session in progress last time's Sets of the Exercise being done now, in unit. */
  private async addLastTime(callerId: string, unit: WeightUnit, exercises: SessionExercise[]): Promise<void> {
    if (exercises.length === 0) return;
    const rows = await q.listLastTimeSets(
      this.db,
      callerId,
      exercises.map((e) => e.exerciseId),
    );
    const byExercise = new Map<string, LastTimeSet[]>();
    for (const r of rows) {
      const list = byExercise.get(r.exercise_id) ?? [];
      list.push({
        weight: r.weight_unit === unit ? r.weight : inUnit(kgOf(r.weight, r.weight_unit), unit),
        weightUnit: unit,
        reps: r.reps,
        rpe: r.rpe,
        type: setTypeSchema.parse(r.set_type),
      });
      byExercise.set(r.exercise_id, list);
    }
    for (const e of exercises) e.lastTime = [...(byExercise.get(e.exerciseId) ?? [])];
  }
}

/** routineId's name in names, or null if it's null or not there. */
function routineName(names: Map<string, string>, routineId: string | null): string | null {
  return routineId === null ? null : (names.get(routineId) ?? null);
}

/**
 * A finished Session's stats. Its exercises count each different Exercise
 * once: those of its Sets, warm-ups too, and its own for an exercise with
 * none; its warm-ups count toward nothing else.
 */
function sessionStats(
  startedAtMicros: string,
  finishedAtMicros: string,
  exercises: SessionExercise[],
  unit: WeightUnit,
): Stats {
  const sets: WorkingSet[] = [];
  const exerciseIds = new Set<string>();
  for (const e of exercises) {
    if (e.sets.length === 0) exerciseIds.add(e.exerciseId);
    for (const s of e.sets) {
      exerciseIds.add(s.exerciseId);
      if (s.type !== 'warmup') sets.push(s);
    }
  }
  return statsOf(startedAtMicros, finishedAtMicros, exerciseIds.size, sets, unit);
}
