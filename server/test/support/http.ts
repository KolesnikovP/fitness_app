import type { TestApp } from './app';

export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/**
 * A request for method path, with token as its bearer token (none if empty),
 * not yet sent: chain .send(), .attach() or .set() onto it, or await it.
 */
export function authed(app: TestApp, method: Method, path: string, token: string) {
  const req = app.http[method](path);
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
}

/** Sends method path with token (none if empty) and body, if given, as JSON. */
export function send(app: TestApp, method: Method, path: string, token: string, body?: unknown) {
  const req = authed(app, method, path, token);
  return body === undefined ? req : req.send(body as object);
}

/**
 * Sends method path with token (none if empty) and data as the "file" field
 * of a multipart form, named "upload" unless as gives its filename and
 * declared content type.
 */
export function uploadFile(
  app: TestApp,
  method: Method,
  path: string,
  token: string,
  data: Buffer,
  as: { filename: string; contentType: string } | string = 'upload',
) {
  return authed(app, method, path, token).attach('file', data, as);
}
