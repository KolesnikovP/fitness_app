import { Inject, Injectable } from '@nestjs/common';
import { type Routine, type RoutineSummary, type SaveRoutine, weightUnitSchema } from '@fitness/contracts';
import { type Kysely, sql, type Transaction } from 'kysely';

import { EXERCISES, type Exercises } from '../exercise/exercises';
import { type Database, InjectDatabase } from '../platform/db/database';
import type { DB } from '../platform/db/schema';
import { ApiError } from '../platform/http/api-error';
import { charCount, trimSpace } from '../platform/http/text';
import { goTime } from '../platform/http/time';
import { parseUuid } from '../platform/http/uuid';
import type { RoutineInput, Routines, SlotInput } from './routines';

// Limits matching the routines and exercise_slots CHECK constraints.
const MAX_NAME_CHARS = 100;
const MAX_SLOTS = 50;
const MAX_TARGET_SETS = 20;
const MAX_TARGET_REPS = 1000;
const MAX_WEIGHT = 9999.99;
const MAX_REST_SECONDS = 3600;
const MAX_NOTE_CHARS = 500;
const MAX_SUBSTITUTES = 10;

const invalid = (code: string, message: string) => new ApiError(400, code, message);

export const routineNotFound = () => new ApiError(404, 'routine_not_found', 'Routine not found.');

const exerciseNotFound = () => new ApiError(404, 'exercise_not_found', 'Exercise not found.');

/** A slot's Substitutes: at most MAX_SUBSTITUTES, each once and none its own Exercise. */
function checkSubstitutes(slot: SlotInput): void {
  if (slot.substituteIds.length > MAX_SUBSTITUTES) {
    throw invalid('invalid_substitutes', `An exercise can have at most ${MAX_SUBSTITUTES} substitutes.`);
  }
  slot.substituteIds.forEach((id, i) => {
    if (id === slot.exerciseId) throw invalid('invalid_substitutes', "An exercise can't be its own substitute.");
    if (slot.substituteIds.indexOf(id) < i) throw invalid('invalid_substitutes', 'Each substitute can be added once.');
  });
}

/**
 * A Routine as the client sends it, read as Go decoded it: a null or missing
 * string is empty, a null or missing number out of range (so validation
 * refuses it), a null slot an empty one. An exercise id that isn't a UUID is
 * exercise_not_found, found slot by slot before anything is validated.
 */
export function toRoutineInput(body: SaveRoutine): RoutineInput {
  const slots = (body.slots ?? []).map((slot): SlotInput => {
    const exerciseId = parseUuid(slot?.exerciseId ?? '');
    if (exerciseId === undefined) throw exerciseNotFound();
    const substituteIds = (slot?.substituteIds ?? []).map((raw) => {
      const id = parseUuid(raw ?? '');
      if (id === undefined) throw exerciseNotFound();
      return id;
    });
    return {
      exerciseId,
      targetSets: slot?.targetSets ?? 0,
      targetReps: slot?.targetReps ?? 0,
      targetWeight: slot?.targetWeight ?? -1,
      weightUnit: slot?.weightUnit ?? '',
      restSeconds: slot?.restSeconds ?? null,
      note: slot?.note ?? '',
      supersetGroup: slot?.supersetGroup ?? null,
      substituteIds,
    };
  });
  return { name: body.name ?? '', slots };
}

/** The microseconds of a timestamptz column, for goTime(). */
const epochMicros = (column: string) => sql<string>`(extract(epoch from ${sql.ref(column)}) * 1000000)::bigint::text`;

type Queries = Kysely<DB> | Transaction<DB>;

/**
 * Owns Routines: the reusable workouts a User plans, each an ordered list of
 * Exercise slots with Targets. Routines live in a week of a Program
 * (programs → program_weeks → routines → exercise_slots), though v1 gives
 * each User one default Program with a single week and shows neither.
 * Exercise names come from the exercise module through Exercises. Ported
 * from backend/internal/program.
 */
@Injectable()
export class ProgramService implements Routines {
  constructor(
    @InjectDatabase() private readonly db: Database,
    @Inject(EXERCISES) private readonly exercises: Exercises,
  ) {}

  async createRoutine(callerId: string, input: RoutineInput): Promise<Routine> {
    const valid = await this.validate(callerId, input);
    const id = await this.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('programs')
        .values({ account_id: callerId, name: 'My routines', is_default: true })
        .onConflict((oc) => oc.column('account_id').where('is_default', '=', true).doNothing())
        .execute();
      await trx
        .insertInto('program_weeks')
        .columns(['program_id', 'position'])
        .expression((eb) =>
          eb
            .selectFrom('programs')
            .select(['id', sql.lit(1).as('position')])
            .where('account_id', '=', callerId)
            .where('is_default', '=', true),
        )
        .onConflict((oc) => oc.columns(['program_id', 'position']).doNothing())
        .execute();
      const week = await trx
        .selectFrom('program_weeks as w')
        .innerJoin('programs as p', 'p.id', 'w.program_id')
        .select('w.id')
        .where('p.account_id', '=', callerId)
        .where('p.is_default', '=', true)
        .where('w.position', '=', 1)
        .executeTakeFirstOrThrow();
      const routine = await trx
        .insertInto('routines')
        .values({ week_id: week.id, name: valid.name })
        .returning('id')
        .executeTakeFirstOrThrow();
      await addSlots(trx, routine.id, valid.slots);
      return routine.id;
    });
    return this.reload(callerId, id);
  }

  getRoutine(callerId: string, id: string): Promise<Routine | undefined> {
    return this.loadRoutine(callerId, id);
  }

  async routineNames(callerId: string, ids: string[]): Promise<Map<string, string>> {
    const rows = await this.ownRoutines(this.db, callerId)
      .select(['r.id', 'r.name'])
      .where((eb) => eb('r.id', '=', eb.fn.any(eb.val(ids))))
      .execute();
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  /** The caller's Routines by name, each with the Exercises it plans, each once, in order. */
  async list(callerId: string): Promise<RoutineSummary[]> {
    const rows = await this.ownRoutines(this.db, callerId)
      .select(['r.id', 'r.name', epochMicros('r.updated_at').as('updated_at')])
      .orderBy(sql`lower(r.name)`)
      .orderBy('r.id')
      .execute();
    const slots = await this.slotsOf(rows.map((row) => row.id));
    const names = await this.exercises.exerciseNames(
      callerId,
      slots.map((slot) => slot.exercise_id),
    );
    const namesByRoutine = new Map<string, string[]>();
    for (const slot of slots) {
      // As in Go, an Exercise the caller can no longer see is named "".
      const name = names.get(slot.exercise_id) ?? '';
      const list = namesByRoutine.get(slot.routine_id) ?? [];
      if (!list.includes(name)) list.push(name);
      namesByRoutine.set(slot.routine_id, list);
    }
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      updatedAt: goTime(BigInt(row.updated_at)),
      exerciseNames: namesByRoutine.get(row.id) ?? [],
    }));
  }

  /** Replaces the name and slots of the caller's Routine id. */
  async replace(callerId: string, id: string, input: RoutineInput): Promise<Routine> {
    const valid = await this.validate(callerId, input);
    await this.db.transaction().execute(async (trx) => {
      // Locks the Routine so two edits of it don't interleave.
      const locked = await this.ownRoutines(trx, callerId)
        .select('r.id')
        .where('r.id', '=', id)
        .forUpdate('r')
        .executeTakeFirst();
      if (!locked) throw routineNotFound();
      // The database's now(), as in Go.
      await trx
        .updateTable('routines')
        .set({ name: valid.name, updated_at: sql`now()` })
        .where('id', '=', id)
        .execute();
      await trx.deleteFrom('exercise_slots').where('routine_id', '=', id).execute();
      await addSlots(trx, id, valid.slots);
    });
    return this.reload(callerId, id);
  }

  /** Deletes the caller's Routine id; Sessions started from it are kept. Reports whether there was one. */
  async delete(callerId: string, id: string): Promise<boolean> {
    const result = await this.db
      .deleteFrom('routines as r')
      .using(['program_weeks as w', 'programs as p'])
      .whereRef('w.id', '=', 'r.week_id')
      .whereRef('p.id', '=', 'w.program_id')
      .where('r.id', '=', id)
      .where('p.account_id', '=', callerId)
      .executeTakeFirst();
    return result.numDeletedRows > 0n;
  }

  /** The caller's Routines, as r. */
  private ownRoutines(db: Queries, callerId: string) {
    return db
      .selectFrom('routines as r')
      .innerJoin('program_weeks as w', 'w.id', 'r.week_id')
      .innerJoin('programs as p', 'p.id', 'w.program_id')
      .where('p.account_id', '=', callerId);
  }

  /** The slots of routineIds, by Routine, in order. */
  private slotsOf(routineIds: string[]) {
    return this.db
      .selectFrom('exercise_slots')
      .select([
        'id',
        'routine_id',
        'exercise_id',
        'target_sets',
        'target_reps',
        sql<number>`target_weight::float8`.as('target_weight'),
        'target_weight_unit',
        'rest_seconds',
        'note',
        'superset_group',
        'substitute_ids',
      ])
      .where((eb) => eb('routine_id', '=', eb.fn.any(eb.val(routineIds))))
      .orderBy('routine_id')
      .orderBy('position')
      .execute();
  }

  /** The Routine just saved; routine_not_found if it was deleted since, as in Go. */
  private async reload(callerId: string, id: string): Promise<Routine> {
    const routine = await this.loadRoutine(callerId, id);
    if (!routine) throw routineNotFound();
    return routine;
  }

  /** The caller's Routine id with its slots, or undefined if they have no such Routine. */
  private async loadRoutine(callerId: string, id: string): Promise<Routine | undefined> {
    const row = await this.ownRoutines(this.db, callerId)
      .select(['r.id', 'r.name', epochMicros('r.updated_at').as('updated_at')])
      .where('r.id', '=', id)
      .executeTakeFirst();
    if (!row) return undefined;
    const slots = await this.slotsOf([id]);
    const names = await this.exercises.exerciseNames(
      callerId,
      slots.flatMap((slot) => [slot.exercise_id, ...slot.substitute_ids]),
    );
    const nameOf = (exerciseId: string) => names.get(exerciseId) ?? '';
    return {
      id: row.id,
      name: row.name,
      updatedAt: goTime(BigInt(row.updated_at)),
      slots: slots.map((slot) => ({
        id: slot.id,
        exerciseId: slot.exercise_id,
        name: nameOf(slot.exercise_id),
        targetSets: slot.target_sets,
        targetReps: slot.target_reps,
        targetWeight: slot.target_weight,
        // The table's CHECK constraint holds it to kg or lb.
        weightUnit: weightUnitSchema.parse(slot.target_weight_unit),
        restSeconds: slot.rest_seconds,
        note: slot.note,
        supersetGroup: slot.superset_group,
        substitutes: slot.substitute_ids.map((exerciseId) => ({ exerciseId, name: nameOf(exerciseId) })),
      })),
    };
  }

  /**
   * input checked and tidied: the name and notes trimmed, and Superset groups
   * numbered from 1 in the order they first appear. Throws the ApiError for
   * the first rule it breaks, in Go's order.
   */
  private async validate(callerId: string, input: RoutineInput): Promise<RoutineInput> {
    const name = trimSpace(input.name);
    if (name === '' || charCount(name) > MAX_NAME_CHARS) {
      throw invalid('invalid_name', `Name must be 1 to ${MAX_NAME_CHARS} characters.`);
    }
    if (input.slots.length === 0) throw invalid('invalid_slots', 'Add at least one exercise.');
    if (input.slots.length > MAX_SLOTS) {
      throw invalid('invalid_slots', `A routine can have at most ${MAX_SLOTS} exercises.`);
    }

    const groupSizes = new Map<number, number>();
    const exerciseIds: string[] = [];
    const slots = input.slots.map((slot): SlotInput => {
      if (slot.targetSets < 1 || slot.targetSets > MAX_TARGET_SETS) {
        throw invalid('invalid_target_sets', `Target sets must be from 1 to ${MAX_TARGET_SETS}.`);
      }
      if (slot.targetReps < 1 || slot.targetReps > MAX_TARGET_REPS) {
        throw invalid('invalid_target_reps', `Target reps must be from 1 to ${MAX_TARGET_REPS}.`);
      }
      if (slot.targetWeight < 0 || slot.targetWeight > MAX_WEIGHT) {
        throw invalid('invalid_target_weight', `Target weight must be from 0 to ${MAX_WEIGHT}.`);
      }
      if (slot.weightUnit !== 'kg' && slot.weightUnit !== 'lb') {
        throw invalid('invalid_weight_unit', 'weightUnit must be "kg" or "lb".');
      }
      if (slot.restSeconds !== null && (slot.restSeconds < 1 || slot.restSeconds > MAX_REST_SECONDS)) {
        throw invalid('invalid_rest', `Rest must be from 1 to ${MAX_REST_SECONDS} seconds, or left blank.`);
      }
      const note = trimSpace(slot.note);
      if (charCount(note) > MAX_NOTE_CHARS) {
        throw invalid('invalid_note', `Notes can be at most ${MAX_NOTE_CHARS} characters.`);
      }
      const group = slot.supersetGroup;
      if (group !== null) {
        if (group < 1) throw invalid('invalid_superset', 'supersetGroup must be a positive number, or null.');
        groupSizes.set(group, (groupSizes.get(group) ?? 0) + 1);
      }
      checkSubstitutes(slot);
      for (const id of [slot.exerciseId, ...slot.substituteIds]) {
        if (!exerciseIds.includes(id)) exerciseIds.push(id);
      }
      return { ...slot, note };
    });
    if ([...groupSizes.values()].some((size) => size < 2)) {
      throw invalid('invalid_superset', 'A superset needs at least two exercises.');
    }
    // A Map keeps the order its keys were first set: the order groups first appear.
    const groupOrder = [...groupSizes.keys()];
    const numbered = slots.map((slot) =>
      slot.supersetGroup === null ? slot : { ...slot, supersetGroup: groupOrder.indexOf(slot.supersetGroup) + 1 },
    );

    const names = await this.exercises.exerciseNames(callerId, exerciseIds);
    if (names.size !== exerciseIds.length) throw exerciseNotFound();
    return { name, slots: numbered };
  }
}

/** Saves slots as routineId's, in order from position 1. */
async function addSlots(trx: Transaction<DB>, routineId: string, slots: SlotInput[]): Promise<void> {
  for (const [i, slot] of slots.entries()) {
    await trx
      .insertInto('exercise_slots')
      .values({
        routine_id: routineId,
        position: i + 1,
        exercise_id: slot.exerciseId,
        target_sets: slot.targetSets,
        target_reps: slot.targetReps,
        target_weight: slot.targetWeight,
        target_weight_unit: slot.weightUnit,
        rest_seconds: slot.restSeconds,
        note: slot.note,
        superset_group: slot.supersetGroup,
        substitute_ids: slot.substituteIds,
      })
      .execute();
  }
}
