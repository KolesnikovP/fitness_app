import { z } from 'zod';

/** An Exercise's Muscle group, also each of its Secondary muscles. */
export const muscleGroupSchema = z.enum([
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'full_body',
]);

export type MuscleGroup = z.infer<typeof muscleGroupSchema>;

/** What an Exercise is done with. */
export const equipmentTypeSchema = z.enum([
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'bodyweight',
  'kettlebell',
  'band',
  'other',
]);

export type EquipmentType = z.infer<typeof equipmentTypeSchema>;

/**
 * One entry in the exercise library: Canonical, or the caller's own Custom
 * exercise. From GET /exercises/{id}, POST /exercises and POST
 * /exercises/{id}/media.
 */
export const exerciseSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  muscleGroup: muscleGroupSchema,
  /** Distinct, never the Muscle group; empty, never null, when there are none. */
  secondaryMuscles: z.array(muscleGroupSchema),
  equipmentType: equipmentTypeSchema,
  /** The steps, in order; empty, never null, when there are none. */
  instructions: z.array(z.string()),
  isCustom: z.boolean(),
  /** The API path of its static image, null without one. It changes whenever the image does. */
  imageUrl: z.string().nullable(),
  /** The API path of its animated (GIF) demo, null without one. It changes whenever the demo does. */
  animatedDemoUrl: z.string().nullable(),
});

export type Exercise = z.infer<typeof exerciseSchema>;

/** The reply to GET /exercises: the library, sorted by name. */
export const exerciseListSchema = z.strictObject({
  exercises: z.array(exerciseSchema),
});

export type ExerciseList = z.infer<typeof exerciseListSchema>;

/**
 * The query of GET /exercises: q searches names, muscleGroup and
 * equipmentType filter the library. One left out reads as empty, which
 * doesn't search or filter. Other parameters are ignored.
 */
export const exerciseListQuerySchema = z.object({
  q: z.string().default(''),
  muscleGroup: z.string().default(''),
  equipmentType: z.string().default(''),
});

export type ExerciseListQuery = z.infer<typeof exerciseListQuerySchema>;

/**
 * The body of POST /exercises. Any field may be left out or null, which the
 * server reads as empty, as Go did, and so may an item of either list. The
 * rules about values (a name of 1 to 100 characters, a known Muscle group and
 * Equipment type, distinct Secondary muscles, at most 20 steps of 1 to 500
 * characters) are the server's, with their own error codes.
 */
export const createExerciseSchema = z.strictObject({
  name: z.string().nullish(),
  muscleGroup: z.string().nullish(),
  secondaryMuscles: z.array(z.string().nullable()).nullish(),
  equipmentType: z.string().nullish(),
  instructions: z.array(z.string().nullable()).nullish(),
});

export type CreateExercise = z.infer<typeof createExerciseSchema>;
