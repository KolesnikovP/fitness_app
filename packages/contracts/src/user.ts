import { z } from 'zod';

import { timeZoneSchema } from './time-zone.ts';

/** The unit a User sees weights in. */
export const unitPreferenceSchema = z.enum(['kg', 'lb']);

export type UnitPreference = z.infer<typeof unitPreferenceSchema>;

/**
 * The caller's account and Profile, from GET /users/me and every route that
 * changes it.
 */
export const meSchema = z.strictObject({
  id: z.uuid(),
  email: z.string(),
  /** The one the User chose, or else the part of their email before the @. */
  name: z.string(),
  /** The API path of their avatar, null without one. It changes whenever the avatar does. */
  avatarUrl: z.string().nullable(),
  /** Null until the User finishes Onboarding. */
  unitPreference: unitPreferenceSchema.nullable(),
});

export type Me = z.infer<typeof meSchema>;

/**
 * The body of PATCH /users/me. Each field is optional, but one must be sent:
 * a null field counts as not sent. A blank name clears it, so the User is
 * named after their email again. The rules about values (kg or lb, at most
 * 50 characters) are the server's, with their own error codes.
 */
export const updateMeSchema = z.strictObject({
  unitPreference: z.string().nullish(),
  name: z.string().nullish(),
});

export type UpdateMe = z.infer<typeof updateMeSchema>;

/**
 * The query of GET /users/me/counts: timeZone, the IANA time zone the User is
 * in, whose weeks start on Monday. Left out, weeks are UTC's.
 */
export const profileCountsQuerySchema = z.object({
  timeZone: timeZoneSchema.optional(),
});

export type ProfileCountsQuery = z.infer<typeof profileCountsQuerySchema>;

/**
 * The reply to GET /users/me/counts: the counts on the User's Profile. Their
 * finished Sessions, the Personal records those set, and their Streak, in
 * weeks.
 */
export const profileCountsSchema = z.strictObject({
  workouts: z.number().int(),
  personalRecords: z.number().int(),
  streak: z.number().int(),
});

export type ProfileCounts = z.infer<typeof profileCountsSchema>;
