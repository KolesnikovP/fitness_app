import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

import { validationFailed } from '../exceptions/api-error';

/**
 * Validates a value against a contracts schema and returns what the schema
 * parsed: `@Body(new ZodValidationPipe(schema)) body`. A value the schema
 * refuses is 400 validation_failed, with a message built from zod's issues.
 *
 * Request schemas are z.strictObject, so an unknown field is refused. A route
 * whose body is optional says so in its schema, with `.default({})`.
 */
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) throw validationFailed(describeIssues(result.error.issues));
    return result.data;
  }
}

/** One line per issue, each led by the path of the field it's about: `name: Invalid input`. */
function describeIssues(issues: z.core.$ZodIssue[]): string {
  return issues
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
    .join('; ');
}
