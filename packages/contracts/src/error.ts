import { z } from 'zod';

/** The API's one error shape: {"error": {"code": "...", "message": "..."}}. */
export const errorBodySchema = z.strictObject({
  error: z.strictObject({
    /** Stable and machine-readable, such as "session_in_progress". */
    code: z.string(),
    /** Written for the User to read. */
    message: z.string(),
  }),
});

export type ErrorBody = z.infer<typeof errorBodySchema>;
