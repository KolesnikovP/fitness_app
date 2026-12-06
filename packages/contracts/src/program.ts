import { z } from 'zod';

/** The unit a Target's weight is in. */
export const weightUnitSchema = z.enum(['kg', 'lb']);

export type WeightUnit = z.infer<typeof weightUnitSchema>;

/** An Exercise planned in an Exercise slot to swap its own for in a Session. */
export const substituteSchema = z.strictObject({
  exerciseId: z.uuid(),
  name: z.string(),
});

export type Substitute = z.infer<typeof substituteSchema>;

/** One Exercise slot of a Routine: the Exercise and its Target. */
export const slotSchema = z.strictObject({
  id: z.uuid(),
  exerciseId: z.uuid(),
  name: z.string(),
  targetSets: z.number().int(),
  targetReps: z.number().int(),
  /** In weightUnit. */
  targetWeight: z.number(),
  weightUnit: weightUnitSchema,
  /** Null when no rest is planned. */
  restSeconds: z.number().int().nullable(),
  note: z.string(),
  /** Slots sharing one, numbered from 1 in Routine order, are a planned Superset; null for a slot in none. */
  supersetGroup: z.number().int().nullable(),
  /** In order; empty, never null, when there are none. */
  substitutes: z.array(substituteSchema),
});

export type Slot = z.infer<typeof slotSchema>;

/**
 * A saved Routine, its slots in order. From GET /routines/{id}, POST
 * /routines and PUT /routines/{id}.
 */
export const routineSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  /** RFC 3339, in the server's time zone, to the microsecond, as Go wrote it. */
  updatedAt: z.string(),
  slots: z.array(slotSchema),
});

export type Routine = z.infer<typeof routineSchema>;

/** A Routine as the list of them shows it: its name and the Exercises it plans, each once, in order. */
export const routineSummarySchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  updatedAt: z.string(),
  exerciseNames: z.array(z.string()),
});

export type RoutineSummary = z.infer<typeof routineSummarySchema>;

/** The reply to GET /routines: the caller's Routines, sorted by name. */
export const routineListSchema = z.strictObject({
  routines: z.array(routineSummarySchema),
});

export type RoutineList = z.infer<typeof routineListSchema>;

/**
 * An Exercise slot as the client sends it. Any field may be left out or
 * null, as in Go: a missing number is out of range, a missing string is
 * empty. The numbers that Go read as int32 must be whole and fit one; the
 * rules about values (ranges, kg or lb, a known Exercise) are the server's,
 * with their own error codes.
 */
export const saveSlotSchema = z.strictObject({
  exerciseId: z.string().nullish(),
  targetSets: z.int32().nullish(),
  targetReps: z.int32().nullish(),
  targetWeight: z.number().nullish(),
  weightUnit: z.string().nullish(),
  restSeconds: z.int32().nullish(),
  note: z.string().nullish(),
  supersetGroup: z.int32().nullish(),
  substituteIds: z.array(z.string().nullable()).nullish(),
});

export type SaveSlot = z.infer<typeof saveSlotSchema>;

/**
 * The body of POST /routines and PUT /routines/{id}: a name of 1 to 100
 * characters and 1 to 50 slots, in order. A null slot reads as an empty one,
 * as in Go.
 */
export const saveRoutineSchema = z.strictObject({
  name: z.string().nullish(),
  slots: z.array(saveSlotSchema.nullable()).nullish(),
});

export type SaveRoutine = z.infer<typeof saveRoutineSchema>;
