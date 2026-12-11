import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { IncomingMessage } from 'node:http';

/** The most a JSON request body may be. */
const MAX_JSON_BODY = '1mb';

/** A Content-Type of application/json, in any case, with or without parameters. */
const JSON_TYPE = /^\s*application\/json\s*(;|$)/i;

/**
 * Whether the JSON parser reads req's body: one sent as JSON, of length other
 * than 0. The parser would read an empty body as {}; left unread, it's no body.
 */
function hasJsonBody(req: IncomingMessage): boolean {
  return JSON_TYPE.test(req.headers['content-type'] ?? '') && req.headers['content-length'] !== '0';
}

/**
 * Settings the API and the tests' app share, so tests run the same server
 * the API does. Create the app with { bodyParser: false }, so the JSON parser
 * here is its only one: a form or any other body is no body. Call it before
 * app.init() or app.listen().
 */
export function configureApp(app: INestApplication): void {
  const expressApp = app as NestExpressApplication;
  // Not strict, so any well-formed JSON value, null included, reaches the
  // schema, which refuses one that isn't an object as validation_failed.
  expressApp.useBodyParser('json', { limit: MAX_JSON_BODY, strict: false, type: hasJsonBody });
  // No X-Powered-By, which only names the framework, and no ETags, which the
  // client never sends back.
  expressApp.disable('x-powered-by');
  expressApp.set('etag', false);
}
