import type { PipeTransform } from '@nestjs/common';
import { validationMessage } from '@fitness/contracts';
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
    if (!result.success) throw validationFailed(validationMessage(result.error));
    return result.data;
  }
}
