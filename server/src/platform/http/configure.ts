import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

/** The most a JSON request body may be, as in the Go API. */
const MAX_JSON_BODY = '1mb';

/**
 * Settings the API and the tests' app share, so tests run the same server
 * the API does. Call it before app.init() or app.listen().
 */
export function configureApp(app: INestApplication): void {
  const express = app as NestExpressApplication;
  express.useBodyParser('json', { limit: MAX_JSON_BODY });
  // The Go API sent neither header; keep responses the same.
  express.disable('x-powered-by');
  express.set('etag', false);
}
