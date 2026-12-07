import { z } from 'zod';

import { sessionSchema, sessionSummarySchema } from './workout.ts';

/**
 * A finished Session as the User shows it. Its id is the Session's. From
 * GET /posts/{id} and every route that changes a Post.
 */
export const postSchema = z.strictObject({
  id: z.uuid(),
  /** Empty when unset. */
  caption: z.string(),
  /** The API path of its Progress photo, null when it has none; it changes whenever the photo does. */
  photoUrl: z.string().nullable(),
  session: sessionSchema,
});

export type Post = z.infer<typeof postSchema>;

/** A Post as a list of them shows it: with its Session's summary rather than every Set. */
export const postSummarySchema = z.strictObject({
  id: z.uuid(),
  caption: z.string(),
  photoUrl: z.string().nullable(),
  session: sessionSummarySchema,
});

export type PostSummary = z.infer<typeof postSummarySchema>;

/** The reply to GET /posts: the caller's Posts, newest first. */
export const postListSchema = z.strictObject({
  posts: z.array(postSummarySchema),
});

export type PostList = z.infer<typeof postListSchema>;

/**
 * The body of PATCH /posts/{id}. caption is required (missing_caption), so a
 * body without one isn't read as clearing it; an empty one clears it.
 */
export const updatePostSchema = z.strictObject({
  caption: z.string().nullish(),
});

export type UpdatePost = z.infer<typeof updatePostSchema>;
