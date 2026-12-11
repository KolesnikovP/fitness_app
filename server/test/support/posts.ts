// The port of the helpers backend/internal/feed's tests share, each taking the app.
import type { TestApp } from './app';
import { send } from './http';
import { type Json, objects } from './workouts';
import { authed } from './http';

/** PUTs data as the Progress photo of the Post postId. */
export function uploadPhoto(app: TestApp, token: string, postId: string, data: Buffer) {
  return authed(app, 'put', `/posts/${postId}/photo`, token).attach('file', data, 'upload');
}

/** PATCHes the caption of the Post postId. */
export const setCaption = (app: TestApp, token: string, postId: string, caption: string) =>
  send(app, 'patch', `/posts/${postId}`, token, { caption });

/** The body of a 200 reply to GET path; throws on any other status. */
async function ok(app: TestApp, token: string, path: string): Promise<Json> {
  const res = await send(app, 'get', path, token);
  if (res.status !== 200) throw new Error(`GET ${path}: status ${res.status}, body ${JSON.stringify(res.body)}`);
  return res.body;
}

/** The Post id, from GET /posts/{id}; throws unless it's 200. */
export const getPost = (app: TestApp, token: string, id: string) => ok(app, token, `/posts/${id}`);

/** The caller's Posts, from GET /posts; throws unless it's 200. */
export const listPosts = async (app: TestApp, token: string) => objects(await ok(app, token, '/posts'), 'posts');
