import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ErrorBody } from '@fitness/contracts';
import type { Request, Response } from 'express';

import { ApiError, invalidJson } from '../exceptions/api-error';

/**
 * Sends every error in the API's one shape, `{"error": {"code", "message"}}`:
 * an ApiError with its own code; a body the parser refused, such as one over
 * 1 MB, as invalid_json; any other Nest HttpException under 500 with a code
 * named after its status (`not_found`, `conflict`, ...), so an unknown route
 * is a 404 not_found; and anything else as a logged, generic 500 internal.
 */
@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('http');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const error = asApiError(exception);
    if (error) {
      send(res, error);
      return;
    }
    this.logger.error(`internal error ${req.method} ${req.path}`, errorStack(exception));
    send(res, new ApiError(500, 'internal', 'Something went wrong.'));
  }
}

/** The error the client is told of, or null for one it must not see. */
function asApiError(exception: unknown): ApiError | null {
  if (exception instanceof ApiError) return exception;
  if (isBodyParserError(exception)) return invalidJson();
  if (exception instanceof HttpException && exception.getStatus() < 500) {
    const status = exception.getStatus();
    return new ApiError(status, statusCode(status), exception.message);
  }
  return null;
}

/** A status's code: its name in snake case, 404 not_found; http_499 for one with no name. */
function statusCode(status: number): string {
  const name = (HttpStatus as Record<number, string | undefined>)[status];
  return name ? name.toLowerCase() : `http_${status}`;
}

function send(res: Response, error: ApiError): void {
  const body: ErrorBody = { error: { code: error.code, message: error.message } };
  res.status(error.getStatus()).json(body);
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
