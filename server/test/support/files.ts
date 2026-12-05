import type { TestApp } from './app';

/** GETs path with token and returns its status, content type, Cache-Control and bytes. */
export async function fetchFile(app: TestApp, token: string, path: string) {
  const res = await app.http
    .get(path)
    .set('Authorization', `Bearer ${token}`)
    .buffer(true)
    .parse((stream, done) => {
      const parts: Buffer[] = [];
      stream.on('data', (part: Buffer) => parts.push(part));
      stream.on('end', () => done(null, Buffer.concat(parts)));
    });
  return {
    status: res.status,
    contentType: res.headers['content-type'],
    cacheControl: res.headers['cache-control'],
    data: res.body as Buffer,
  };
}
