import { z } from 'zod';

import { muscleGroupSchema } from './exercise.ts';
import { weightUnitSchema } from './program.ts';
import { timeZoneSchema } from './time-zone.ts';

/**
 * A whole number that fits Go's int (int64), as Go decoded one; anything
 * else was invalid_json.
 */
const goInt = z.number().refine((n) => Number.isInteger(n) && n >= -(2 ** 63) && n < 2 ** 63);

/** A Set's type. */
export const setTypeSchema = z.enum(['normal', 'warmup', 'failure', 'drop']);

export type SetType = z.infer<typeof setTypeSchema>;

/** A Set's Record tier. */
export const recordTierSchema = z.enum(['gold', 'silver', 'bronze']);

export type RecordTier = z.infer<typeof recordTierSchema>;

/** Names an Exercise. */
export const exerciseRefSchema = z.strictObject({
  exerciseId: z.uuid(),
  name: z.string(),
});

export type ExerciseRef = z.infer<typeof exerciseRefSchema>;

/** A copy of an Exercise slot's plan, taken when the Session started. */
export const targetSchema = z.strictObject({
  sets: z.number().int(),
  reps: z.number().int(),
  /** In weightUnit. */
  weight: z.number(),
  weightUnit: weightUnitSchema,
  /** Null when no rest was planned. */
  restSeconds: z.number().int().nullable(),
  note: z.string(),
});

export type Target = z.infer<typeof targetSchema>;

/**
 * One logged Set. exerciseId and name are the Exercise actually done, which
 * differs from its session exercise's when that's been swapped since.
 */
export const sessionSetSchema = z.strictObject({
  id: z.uuid(),
  exerciseId: z.uuid(),
  name: z.string(),
  /** In weightUnit, the unit it was logged in. */
  weight: z.number(),
  weightUnit: weightUnitSchema,
  reps: z.number().int(),
  /** Null when left blank. */
  rpe: z.number().nullable(),
  note: z.string(),
  /** The Superset its exercise was in when it was logged, if any. */
  supersetId: z.uuid().nullable(),
  /** Null for none; a warm-up never has one. */
  recordTier: recordTierSchema.nullable(),
  type: setTypeSchema,
});

export type SessionSet = z.infer<typeof sessionSetSchema>;

/**
 * One of an Exercise's Sets the last time the User did it: in their most
 * recent finished Session with a Set of it.
 */
export const lastTimeSetSchema = z.strictObject({
  /** In weightUnit, the User's Unit preference, converted when logged in the other unit. */
  weight: z.number(),
  weightUnit: weightUnitSchema,
  reps: z.number().int(),
  rpe: z.number().nullable(),
  type: setTypeSchema,
});

export type LastTimeSet = z.infer<typeof lastTimeSetSchema>;

/** An Exercise added to a Session, with its Sets in the order they were logged. */
export const sessionExerciseSchema = z.strictObject({
  id: z.uuid(),
  /** The Exercise being done now. */
  exerciseId: z.uuid(),
  name: z.string(),
  note: z.string(),
  /** Shared by the exercises of one Superset; null for one in none. */
  supersetId: z.uuid().nullable(),
  /** What its Routine's slot planned; null for an exercise added during the Session. */
  target: targetSchema.nullable(),
  /** The slot's own Exercise; null for an exercise added during the Session. */
  planned: exerciseRefSchema.nullable(),
  substitutes: z.array(exerciseRefSchema),
  sets: z.array(sessionSetSchema),
  /** Last time's Sets of the Exercise being done now, while the Session is in progress; empty once finished. */
  lastTime: z.array(lastTimeSetSchema),
});

export type SessionExercise = z.infer<typeof sessionExerciseSchema>;

/**
 * A finished Session's stats, worked out from its working Sets each time
 * they're read (ADR 0007).
 */
export const statsSchema = z.strictObject({
  durationSeconds: z.number().int(),
  /** In volumeUnit, the User's Unit preference. */
  volume: z.number(),
  volumeUnit: weightUnitSchema,
  exerciseCount: z.number().int(),
  setCount: z.number().int(),
});

export type Stats = z.infer<typeof statsSchema>;

/** A Set of a Session that set a record of kind. */
export const personalRecordSchema = z.strictObject({
  kind: z.enum(['estimated1RM', 'reps']),
  setId: z.uuid(),
  exerciseId: z.uuid(),
  name: z.string(),
  /** In weightUnit, the unit it was logged in. */
  weight: z.number(),
  weightUnit: weightUnitSchema,
  reps: z.number().int(),
  /** In estimated1RMUnit, the User's Unit preference. */
  estimated1RM: z.number(),
  estimated1RMUnit: weightUnitSchema,
});

export type PersonalRecord = z.infer<typeof personalRecordSchema>;

/**
 * One logged workout. From GET /workouts/sessions/{id} and every route that
 * starts or changes a Session.
 */
export const sessionSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  /** The Routine it was started from; null for a freeform Session, or once that Routine is deleted. */
  routineId: z.uuid().nullable(),
  /** That Routine's name as it is now. */
  routineName: z.string().nullable(),
  startedAt: z.iso.datetime(),
  /** Null while in progress. */
  finishedAt: z.iso.datetime().nullable(),
  exercises: z.array(sessionExerciseSchema),
  /** Null while in progress. */
  stats: statsSchema.nullable(),
  /** The records its Sets set (so far, while in progress), in the order logged. */
  personalRecords: z.array(personalRecordSchema),
});

export type Session = z.infer<typeof sessionSchema>;

/** The reply to GET /workouts/sessions/current: the Session in progress, or null. */
export const currentSessionSchema = z.strictObject({
  session: sessionSchema.nullable(),
});

export type CurrentSession = z.infer<typeof currentSessionSchema>;

/** A finished Session as a list of them shows it. */
export const sessionSummarySchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  routineName: z.string().nullable(),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime(),
  /** Each Exercise done once, in the order it was first added. */
  exerciseNames: z.array(z.string()),
  stats: statsSchema,
  personalRecords: z.array(personalRecordSchema),
});

export type SessionSummary = z.infer<typeof sessionSummarySchema>;

/** The reply to GET /workouts/sessions: the caller's finished Sessions, newest first. */
export const sessionListSchema = z.strictObject({
  sessions: z.array(sessionSummarySchema),
});

export type SessionList = z.infer<typeof sessionListSchema>;

/** How many Sets trained a Muscle group. */
export const muscleGroupCountSchema = z.strictObject({
  muscleGroup: muscleGroupSchema,
  sets: z.number().int(),
});

export type MuscleGroupCount = z.infer<typeof muscleGroupCountSchema>;

/**
 * The query of GET /workouts/totals: the Sessions finished from from up to
 * (not including) to, both RFC 3339. One left out reads as empty, which the
 * server refuses as invalid_range.
 */
export const totalsQuerySchema = z.object({
  from: z.string().default(''),
  to: z.string().default(''),
});

export type TotalsQuery = z.infer<typeof totalsQuerySchema>;

/** The reply to GET /workouts/totals: the stats of the Sessions finished in a time range. */
export const totalsSchema = z.strictObject({
  sessionCount: z.number().int(),
  volume: z.number(),
  volumeUnit: weightUnitSchema,
  /** Most Sets first. */
  setsPerMuscleGroup: z.array(muscleGroupCountSchema),
});

export type Totals = z.infer<typeof totalsSchema>;

/** The Set behind a Best, its weight in weightUnit, the unit it was logged in. */
export const setOfBestSchema = z.strictObject({
  setId: z.uuid(),
  weight: z.number(),
  weightUnit: weightUnitSchema,
  reps: z.number().int(),
});

export type SetOfBest = z.infer<typeof setOfBestSchema>;

/**
 * The highest value so far of one measure, first reached in sessionId, which
 * finished at achievedAt.
 */
export const bestSchema = z.strictObject({
  /** In unit, the User's Unit preference, or a number of reps, with no unit. */
  value: z.number(),
  unit: weightUnitSchema.optional(),
  sessionId: z.uuid(),
  achievedAt: z.iso.datetime(),
  /** The Set behind a measure of one Set; left out for one of a Session. */
  set: setOfBestSchema.optional(),
});

export type Best = z.infer<typeof bestSchema>;

/** The User's Bests for one Exercise over their finished Sessions, each null until there is one. */
export const bestsSchema = z.strictObject({
  estimated1RM: bestSchema.nullable(),
  heaviestWeight: bestSchema.nullable(),
  setVolume: bestSchema.nullable(),
  exerciseVolume: bestSchema.nullable(),
  mostReps: bestSchema.nullable(),
});

export type Bests = z.infer<typeof bestsSchema>;

/** A Set holding a current record, with the Session it was set in and when that finished. */
export const bestSetSchema = z.strictObject({
  sessionId: z.uuid(),
  setId: z.uuid(),
  achievedAt: z.iso.datetime(),
  weight: z.number(),
  weightUnit: weightUnitSchema,
  reps: z.number().int(),
  estimated1RM: z.number(),
  estimated1RMUnit: weightUnitSchema,
});

export type BestSet = z.infer<typeof bestSetSchema>;

/**
 * The reply to GET /workouts/exercises/{id}/records: the User's Bests for
 * one Exercise, and its Rep records, fewest reps first.
 */
export const exerciseRecordsSchema = z.strictObject({
  bests: bestsSchema,
  repRecords: z.array(bestSetSchema),
});

export type ExerciseRecords = z.infer<typeof exerciseRecordsSchema>;

/** An Exercise's best Estimated 1RM ever, as Progress on the Profile shows it. */
export const exerciseBestSchema = z.strictObject({
  exerciseId: z.uuid(),
  name: z.string(),
  best: bestSetSchema,
});

export type ExerciseBest = z.infer<typeof exerciseBestSchema>;

/** The reply to GET /workouts/records: every Exercise done with weight, by name. */
export const exerciseBestListSchema = z.strictObject({
  exercises: z.array(exerciseBestSchema),
});

export type ExerciseBestList = z.infer<typeof exerciseBestListSchema>;

/** One finished Session's Sets of an Exercise. Weights are in the progress's unit. */
export const progressPointSchema = z.strictObject({
  sessionId: z.uuid(),
  finishedAt: z.iso.datetime(),
  estimated1RM: z.number(),
  heaviestWeight: z.number(),
  setVolume: z.number(),
  exerciseVolume: z.number(),
  totalReps: z.number().int(),
  /** Whether the Session set a Personal record of any kind for the Exercise. */
  personalRecord: z.boolean(),
});

export type ProgressPoint = z.infer<typeof progressPointSchema>;

/**
 * The reply to GET /workouts/exercises/{id}/progress: a point per finished
 * Session with a Set of the Exercise, oldest first.
 */
export const exerciseProgressSchema = z.strictObject({
  unit: weightUnitSchema,
  sessions: z.array(progressPointSchema),
});

export type ExerciseProgress = z.infer<typeof exerciseProgressSchema>;

/**
 * The body of POST /workouts/sessions, which may be left out: a freeform
 * Session, or one from routineId. timeZone is the IANA time zone a freeform
 * Session is named in; left out, it's named in UTC.
 */
export const startSessionSchema = z
  .strictObject({
    routineId: z.string().nullish(),
    timeZone: timeZoneSchema.nullish(),
  })
  .default({});

export type StartSession = z.infer<typeof startSessionSchema>;

/** The body of POST /workouts/sessions/{id}/exercises. */
export const addExerciseSchema = z.strictObject({
  exerciseId: z.string().nullish(),
});

export type AddExercise = z.infer<typeof addExerciseSchema>;

/**
 * The body of PATCH /workouts/sessions/{id}/exercises/{sessionExerciseId}:
 * a note (an empty one clears it), an exerciseId to Swap or Replace with, or
 * both. A null field counts as not sent.
 */
export const changeExerciseSchema = z.strictObject({
  note: z.string().nullish(),
  exerciseId: z.string().nullish(),
});

export type ChangeExercise = z.infer<typeof changeExerciseSchema>;

/**
 * A Set as the client logs or corrects it. A null or missing weight or reps
 * is refused with its own error code; a blank type is a normal Set. The rules
 * about values are the server's.
 */
export const saveSetSchema = z.strictObject({
  weight: z.number().nullish(),
  weightUnit: z.string().nullish(),
  reps: goInt.nullish(),
  rpe: z.number().nullish(),
  note: z.string().nullish(),
  type: z.string().nullish(),
});

export type SaveSet = z.infer<typeof saveSetSchema>;

/** The body of POST /workouts/sessions/{id}/supersets: two or more session exercises. */
export const createSupersetSchema = z.strictObject({
  sessionExerciseIds: z.array(z.string().nullable()).nullish(),
});

export type CreateSuperset = z.infer<typeof createSupersetSchema>;

/** The body of POST /workouts/sessions/{id}/routine. */
export const saveAsRoutineSchema = z.strictObject({
  name: z.string().nullish(),
});

export type SaveAsRoutine = z.infer<typeof saveAsRoutineSchema>;

/** The body of PATCH /workouts/sessions/{id}: a name is required; a blank one clears it. */
export const renameSessionSchema = z.strictObject({
  name: z.string().nullish(),
});

export type RenameSession = z.infer<typeof renameSessionSchema>;
