import { z } from 'zod';

const uuidSchema = z.uuid();

/**
 * id in lower case if it's a UUID in its canonical form, else undefined: for
 * an id sent in a body, which a service answers with its own not-found error.
 */
export function canonicalUuid(id: string): string | undefined {
  return uuidSchema.safeParse(id).success ? id.toLowerCase() : undefined;
}
