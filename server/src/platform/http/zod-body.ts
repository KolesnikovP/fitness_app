import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

import { invalidJson } from './api-error';

/**
 * Validates a request body against a contracts schema:
 * `@Body(ZodBody(schema)) body`. A missing body, or one the schema rejects
 * (a wrong type, an unknown field), is invalid_json, as it was when the Go
 * API decoded JSON into a struct. Rules about values, which have their own
 * error codes, belong to the handler, not the schema.
 */
export function ZodBody<T extends z.ZodType>(schema: T): PipeTransform<unknown, z.infer<T>> {
  return {
    transform(value: unknown): z.infer<T> {
      if (value === undefined) throw invalidJson();
      const result = schema.safeParse(value);
      if (!result.success) throw invalidJson();
      return result.data;
    },
  };
}
