import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { ErrorBody } from '@fitness/contracts';
import type { Request, Response } from 'express';

import { ApiError, invalidJson } from './api-error';

/**
 * Turns every error into the response the Go API gave for it: an ApiError
 * into its status and error body, an unknown route into Go's plain-text 404,
 * a known path asked with another method into Go's plain-text 405, a body that isn't JSON (or is over 1 MB) into invalid_json, and anything
 * else into a logged, generic 500.
 */
@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('http');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    if (exception instanceof ApiError) {
      send(res, exception);
      return;
    }
    if (isBodyParserError(exception)) {
      send(res, invalidJson());
      return;
    }
    if (exception instanceof HttpException && exception.getStatus() === 404) {
      // Only Nest's router throws its HttpExceptions: our code throws ApiError.
      const allowed = allowedMethods(req);
      // Go's http.Error, which its ServeMux answered both with, sends nosniff.
      res.set('X-Content-Type-Options', 'nosniff').type('text/plain');
      if (allowed.length > 0) {
        res.status(405).set('Allow', allowed.join(', ')).send('Method Not Allowed\n');
      } else {
        res.status(404).send('404 page not found\n');
      }
      return;
    }

    this.logger.error(`internal error ${req.method} ${req.path}`, errorStack(exception));
    send(res, new ApiError(500, 'internal', 'Something went wrong.'));
  }
}

/** The part of Express's router read here: each route's layer. */
interface RouteLayer {
  match(path: string): unknown;
  route?: { _methods(): string[] };
}

/**
 * The methods the routes at req's path take, sorted, as Go's ServeMux listed
 * them in Allow: HEAD wherever GET is. Empty when no route has the path.
 */
function allowedMethods(req: Request): string[] {
  const stack = (req.app as unknown as { router: { stack: RouteLayer[] } }).router.stack;
  const methods = new Set<string>();
  for (const layer of stack) {
    if (layer.route && layer.match(req.path)) {
      for (const method of layer.route._methods()) methods.add(method);
    }
  }
  return [...methods].sort();
}

function send(res: Response, error: ApiError): void {
  const body: ErrorBody = { error: { code: error.code, message: error.message } };
  res.status(error.status).json(body);
}

/**
 * body-parser's errors carry a type such as "entity.parse.failed" or
 * "entity.too.large". Nest wraps them in an HttpException, with the original
 * as its cause.
 */
function isBodyParserError(exception: unknown): boolean {
  const cause = exception instanceof HttpException ? exception.cause : exception;
  const type = (cause as { type?: unknown } | null)?.type;
  return typeof type === 'string' && type.startsWith('entity.');
}

function errorStack(exception: unknown): string {
  return exception instanceof Error ? (exception.stack ?? exception.message) : String(exception);
}
