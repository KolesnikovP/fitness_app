import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { raw, type Request } from 'express';
import type { IncomingMessage } from 'node:http';

import { readJsonBody } from './utils/json-body';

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

/**
 * Settings the API and the tests' app share, so tests run the same server
 * the API does. Call it before app.init() or app.listen().
 */
export function configureApp(app: INestApplication): void {
  const expressApp = app as NestExpressApplication;
  // The body's bytes, read by readJsonBody as Go's json.Decoder read them:
  // JSON.parse alone can't tell data after the value from bad JSON. The app
  // must be created with { bodyParser: false }, so Nest adds none of its own.
  expressApp.use(raw({ limit: MAX_JSON_BODY, type: isJsonBody }));
  expressApp.use((req: Request, _res: unknown, next: (err?: unknown) => void) => {
    if (!Buffer.isBuffer(req.body)) {
      next();
      return;
    }
    try {
      // An empty body reads as undefined, so ZodBody sees none, as Go
      // refused one as invalid_json. Routes that read none don't mind.
      req.body = readJsonBody(req.body.toString('utf8'));
      next();
    } catch (err) {
      next(err);
    }
  });
  // The Go API sent neither header; keep responses the same.
  expressApp.disable('x-powered-by');
  expressApp.set('etag', false);
}
