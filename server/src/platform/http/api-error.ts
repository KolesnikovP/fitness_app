/**
 * An error the client should see: its HTTP status and the API's error body.
 * Throw it from anywhere a request is handled; ApiErrorFilter sends it.
 * Nest's own HttpExceptions are not used, so every error keeps the API's shape.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Go's reply to a body it couldn't decode into the request type. */
export function invalidJson(): ApiError {
  return new ApiError(400, 'invalid_json', 'Request body must be valid JSON.');
}

/** Go's reply to a body with more data after the JSON value it decoded. */
export function notSingleObject(): ApiError {
  return new ApiError(400, 'invalid_json', 'Request body must contain a single JSON object.');
}
