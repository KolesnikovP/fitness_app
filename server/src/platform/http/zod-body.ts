import type { PipeTransform } from '@nestjs/common';
import { z } from 'zod';

import { invalidJson } from './api-error';

/**
 * Validates a request body against a contracts schema:
 * `@Body(ZodBody(schema)) body`. A missing body, or one the schema rejects
 * (a wrong type, an unknown field), is invalid_json, as it was when the Go
 * API decoded JSON into a struct. Rules about values, which have their own
 * error codes, belong to the handler, not the schema.
 *
 * The schema must be a z.strictObject, so an unknown field is refused as
 * Go's DisallowUnknownFields refused it. Anything else throws when the app
 * starts.
 */
export function ZodBody<T extends z.ZodObject>(schema: T): PipeTransform<unknown, z.infer<T>> {
  if (!(schema.def.catchall instanceof z.ZodNever)) {
    throw new Error('ZodBody needs a z.strictObject, so unknown fields are refused as in Go');
  }
  return {
    transform(value: unknown): z.infer<T> {
      if (value === undefined) throw invalidJson();
      const result = schema.safeParse(value);
      if (!result.success) throw invalidJson();
      return result.data;
    },
  };
}
