import type { Routine, WeightUnit } from '@fitness/contracts';

/** The most Target sets a slot may plan, matching the exercise_slots CHECK constraint. */
export const MAX_TARGET_SETS = 20;

/** A Routine to save: its name and Exercise slots, in order. */
export interface RoutineInput {
  name: string;
  slots: SlotInput[];
}

/** An Exercise slot to save, without its id or names. Ids must be UUIDs in their lowercase hyphenated form. */
export interface SlotInput {
  exerciseId: string;
  targetSets: number;
  targetReps: number;
  targetWeight: number;
  /** Any string: createRoutine refuses all but kg and lb. */
  weightUnit: WeightUnit | (string & {});
  restSeconds: number | null;
  note: string;
  supersetGroup: number | null;
  substituteIds: string[];
}

/**
 * What other modules may do with Routines, without reading the program
 * module's tables (ADR 0001). ProgramModule exports it; the workout module
 * uses it, as Go's workout.Routines did. Ids must be UUIDs.
 */
export interface Routines {
  /**
   * Saves a new Routine for the caller and returns it. Throws the ApiError
   * the API answers with for input it can't save.
   */
  createRoutine(callerId: string, input: RoutineInput): Promise<Routine>;
  /** The caller's Routine id, or undefined if they have no such Routine. */
  getRoutine(callerId: string, id: string): Promise<Routine | undefined>;
  /** The names of those ids that are the caller's Routines, keyed by id; the rest are left out. */
  routineNames(callerId: string, ids: string[]): Promise<Map<string, string>>;
}

/** The injection token for Routines. */
export const ROUTINES = Symbol('ROUTINES');
