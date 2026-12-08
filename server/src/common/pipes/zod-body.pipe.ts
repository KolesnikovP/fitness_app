import type { PipeTransform } from '@nestjs/common';
import { z } from 'zod';

import { invalidJson, notSingleObject } from '../exceptions/api-error';
import { TrailingData } from '../utils/json-body';

/**
 * Validates a request body against a contracts schema:
 * `@Body(ZodBody(schema)) body`. A missing or empty body, or one the schema rejects
 * (a wrong type, an unknown field), is invalid_json, as it was when the Go
 * API decoded JSON into a struct; a JSON null is an empty body, as there. Rules about values, which have their own
 * error codes, belong to the handler, not the schema.
 *
 * The schema must be a z.strictObject, so an unknown field is refused as
 * Go's DisallowUnknownFields refused it. Anything else throws when the app
 * starts.
 *
 * With optional, a missing or empty body reads as {}, for a route whose Go
 * handler decoded the body only when it had one (r.ContentLength != 0).
 *
 * A body with more data after its JSON value (TrailingData) is checked
 * against the schema first, then refused for that data, in Go's order.
 */
export function ZodBody<T extends z.ZodObject>(
  schema: T,
  { optional = false }: { optional?: boolean } = {},
): PipeTransform<unknown, z.infer<T>> {
  if (!(schema.def.catchall instanceof z.ZodNever)) {
    throw new Error('ZodBody needs a z.strictObject, so unknown fields are refused as in Go');
  }
  return {
    transform(value: unknown): z.infer<T> {
      let trailing = false;
      if (value instanceof TrailingData) {
        trailing = true;
        value = value.value;
      }
      if (value === undefined) {
        if (!optional) throw invalidJson();
        value = {};
      }
      // Go decoded a JSON null into a struct as an empty one.
      const result = schema.safeParse(value === null ? {} : value);
      if (!result.success) throw invalidJson();
      if (trailing) throw notSingleObject();
      return result.data;
    },
  };
}
