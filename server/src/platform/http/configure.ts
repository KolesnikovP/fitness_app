import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, type Request } from 'express';
import type { IncomingMessage } from 'node:http';

/** The most a JSON request body may be, as in the Go API. */
const MAX_JSON_BODY = '1mb';

/**
 * Go decoded a request body as JSON whatever its Content-Type. Uploads are
 * the exception: they are multipart forms.
 */
function isJsonBody(req: IncomingMessage): boolean {
  return !req.headers['content-type']?.toLowerCase().startsWith('multipart/');
}

/**
 * Whether req sent a body that isn't parsed as JSON: a multipart form, of
 * Content-Length other than 0. ZodBody sees no body for one, so a route that
 * takes an optional body checks this, as Go decoded whatever was sent.
 */
export function sentFormBody(req: IncomingMessage): boolean {
  return !isJsonBody(req) && req.headers['content-length'] !== '0';
}

/** Requests whose body was there but empty, which body-parser reads as {}. */
const emptyBodies = new WeakSet<IncomingMessage>();

/**
 * Settings the API and the tests' app share, so tests run the same server
 * the API does. Call it before app.init() or app.listen().
 */
export function configureApp(app: INestApplication): void {
  const expressApp = app as NestExpressApplication;
  // Express's own parser, as Nest's useBodyParser leaves out verify. Nest
  // adds no JSON parser of its own once one is installed.
  expressApp.use(
    json({
      limit: MAX_JSON_BODY,
      type: isJsonBody,
      // Go decoded any JSON value: null reads as an empty body (ZodBody), and
      // anything else that isn't an object is refused there.
      strict: false,
      verify: (req, _res, buf) => {
        if (buf.length === 0) emptyBodies.add(req);
      },
    }),
  );
  // Go refused an empty body as invalid_json. body-parser reads it as {};
  // clear it, so ZodBody sees no body. Routes that read none don't mind.
  expressApp.use((req: Request, _res: unknown, next: () => void) => {
    if (emptyBodies.has(req)) req.body = undefined;
    next();
  });
  // The Go API sent neither header; keep responses the same.
  expressApp.disable('x-powered-by');
  expressApp.set('etag', false);
}
