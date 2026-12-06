import type { MuscleGroup } from '@fitness/contracts';

/**
 * What other modules may know about exercises, without reading the
 * exercises table (ADR 0001). ExerciseModule exports it; the workout module
 * uses it. Ids must be UUIDs.
 */
export interface Exercises {
  /** The names of those ids the caller may see, keyed by id; the rest, and unknown ids, are left out. */
  exerciseNames(callerId: string, ids: string[]): Promise<Map<string, string>>;
  /** The Muscle groups of those ids the caller may see, keyed by id, leaving out the rest as exerciseNames does. */
  exerciseMuscleGroups(callerId: string, ids: string[]): Promise<Map<string, MuscleGroup>>;
}

/** The injection token for Exercises. */
export const EXERCISES = Symbol('EXERCISES');
