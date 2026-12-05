import type { Request } from 'express';

/**
 * The first value of a query parameter, or "" without one, as Go's
 * r.URL.Query().Get read it. Express would hand back an array for a
 * repeated parameter, and an object for name[key]=value.
 */
export function queryValue(req: Request, name: string): string {
  return new URL(req.originalUrl, 'http://localhost').searchParams.get(name) ?? '';
}
