// The port of the helpers backend/internal/feed's tests share, each taking the app.
import type { TestApp } from './app';
import { type Json, objects } from './workouts';

/** PUTs data as the Progress photo of the Post postId. */
export function uploadPhoto(app: TestApp, token: string, postId: string, data: Buffer) {
  return app.http.put(`/posts/${postId}/photo`).set('Authorization', `Bearer ${token}`).attach('file', data, 'upload');
}

/** GET /posts/id's body; throws unless it's 200. */
export async function getPost(app: TestApp, token: string, id: string): Promise<Json> {
  const res = await app.http.get(`/posts/${id}`).set('Authorization', `Bearer ${token}`);
  if (res.status !== 200) throw new Error(`get post: status ${res.status}, body ${JSON.stringify(res.body)}`);
  return res.body;
}

/** GET /posts's Posts; throws unless it's 200. */
export async function listPosts(app: TestApp, token: string): Promise<Json[]> {
  const res = await app.http.get('/posts').set('Authorization', `Bearer ${token}`);
  if (res.status !== 200) throw new Error(`GET /posts: status ${res.status}, body ${JSON.stringify(res.body)}`);
  return objects(res.body, 'posts');
}
