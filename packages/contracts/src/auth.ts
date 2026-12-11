import { z } from 'zod';

/**
 * A valid email address, as sign-up takes one. The app checks it before
 * sending, and the server checks it again, so the two always agree.
 */
export const emailSchema = z.email();

/**
 * The body of POST /auth/signup and POST /auth/login. Both fields may be
 * left out or null, which the server reads as "", as Go did: the rules
 * about them (an email emailSchema takes, 8 to 72 bytes of password) are the server's.
 */
export const emailAndPasswordSchema = z.strictObject({
  email: z.string().nullish(),
  password: z.string().nullish(),
});

export type EmailAndPassword = z.infer<typeof emailAndPasswordSchema>;

/** A login identity. Never carries the password hash. */
export const accountSchema = z.strictObject({
  id: z.uuid(),
  email: z.string(),
});

export type Account = z.infer<typeof accountSchema>;

/** The reply to a sign-up or login: a bearer token and its Account. */
export const authResponseSchema = z.strictObject({
  token: z.string(),
  account: accountSchema,
});

export type AuthResponse = z.infer<typeof authResponseSchema>;
