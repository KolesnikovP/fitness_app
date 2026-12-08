import type { Response } from 'express';

/**
 * Sends a stored file whose URL changes whenever it does, so clients may
 * cache it forever, with the headers Go sent.
 */
export function sendImmutable(res: Response, { contentType, data }: { contentType: string; data: Buffer }): void {
  res.status(200).type(contentType).set('Cache-Control', 'private, max-age=31536000, immutable').send(data);
}
