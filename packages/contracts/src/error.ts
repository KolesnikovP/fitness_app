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

/**
 * The message of a validation_failed error: zod's issues with a body, one per
 * issue, each led by the path of the field it's about, such as
 * `name: Invalid input: expected string, received number`.
 */
export function validationMessage(error: z.ZodError): string {
  return error.issues
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
    .join('; ');
}
