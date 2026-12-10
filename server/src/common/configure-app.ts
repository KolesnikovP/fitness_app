import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { IncomingMessage } from 'node:http';

import { trimSpace } from './utils/text';

/** The most a JSON request body may be. */
const MAX_JSON_BODY = '1mb';

/**
 * Whether the JSON parser reads req's body: one sent as JSON, of length other
 * than 0. The parser would read an empty body as {}; left unread, it's no body.
 */
function hasJsonBody(req: IncomingMessage): boolean {
  const mediaType = req.headers['content-type'] && trimSpace(req.headers['content-type'].split(';')[0]).toLowerCase();
  return mediaType === 'application/json' && req.headers['content-length'] !== '0';
}

/**
 * Settings the API and the tests' app share, so tests run the same server
 * the API does. Call it before app.init() or app.listen().
 */
export function configureApp(app: INestApplication): void {
  const expressApp = app as NestExpressApplication;
  // Not strict, so any well-formed JSON value, null included, reaches the
  // schema, which refuses one that isn't an object as validation_failed.
  expressApp.useBodyParser('json', { limit: MAX_JSON_BODY, strict: false, type: hasJsonBody });
  // The Go API sent neither header; keep responses the same.
  expressApp.disable('x-powered-by');
  expressApp.set('etag', false);
}
