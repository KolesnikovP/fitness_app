import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { IncomingMessage } from 'node:http';

/** The most a JSON request body may be, as in the Go API. */
const MAX_JSON_BODY = '1mb';

/**
 * Go decoded a request body as JSON whatever its Content-Type. Uploads are
 * the exception: they are multipart forms.
 */
function isJsonBody(req: IncomingMessage): boolean {
  return !req.headers['content-type']?.startsWith('multipart/');
}

/**
 * Settings the API and the tests' app share, so tests run the same server
 * the API does. Call it before app.init() or app.listen().
 */
export function configureApp(app: INestApplication): void {
  const expressApp = app as NestExpressApplication;
  expressApp.useBodyParser('json', { limit: MAX_JSON_BODY, type: isJsonBody });
  // The Go API sent neither header; keep responses the same.
  expressApp.disable('x-powered-by');
  expressApp.set('etag', false);
}
