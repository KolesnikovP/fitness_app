import { HttpException } from '@nestjs/common';

/**
 * An error the client should see: its HTTP status, and the code and message
 * of the API's error body. Throw it from anywhere a request is handled, as
 * any Nest HttpException; ApiErrorFilter sends it. Throw this rather than a
 * Nest built-in when the client tells the case apart by its code.
 */
export class ApiError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
  ) {
    super(message, status);
  }
}

/** The reply to a body that isn't JSON the request type takes. */
export function invalidJson(): ApiError {
  return new ApiError(400, 'invalid_json', 'Request body must be valid JSON.');
}

/** The reply to a body with more data after its JSON value. */
export function notSingleObject(): ApiError {
  return new ApiError(400, 'invalid_json', 'Request body must contain a single JSON object.');
}
