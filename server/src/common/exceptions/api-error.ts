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

/** The reply to a body that isn't well-formed JSON. */
export function invalidJson(): ApiError {
  return new ApiError(400, 'invalid_json', 'Request body must be valid JSON.');
}

/** The reply to a well-formed body its schema refuses; message says what is wrong. */
export function validationFailed(message: string): ApiError {
  return new ApiError(400, 'validation_failed', message);
}
