// Ported from backend/internal/feed/queries.sql, a function a query. Each
// takes the Database or a transaction; times are read as microseconds since
// the epoch, as Go's time.Time held them to the microsecond.
import { type Kysely, sql, type Transaction } from 'kysely';

import type { DB } from '../platform/db/schema';
import { nullableEpochMicros } from '../platform/http/time';

export type Queries = Kysely<DB> | Transaction<DB>;

/** When a Post's Progress photo was last set, in microseconds since the epoch, or null without one. */
const photoUpdatedAt = nullableEpochMicros('ph.updated_at');

/**
 * A Post's caption and when its Progress photo was last set, if it has one.
 * Undefined means the Post has neither yet.
 */
export function getPost(db: Queries, sessionId: string) {
  return db
    .selectFrom('posts as p')
    .leftJoin('post_photos as ph', 'ph.session_id', 'p.session_id')
    .select(['p.caption', photoUpdatedAt.as('photo_updated_at')])
    .where('p.session_id', '=', sessionId)
    .executeTakeFirst();
}

export async function upsertCaption(
  db: Queries,
  params: { sessionId: string; accountId: string; caption: string },
): Promise<void> {
  await db
    .insertInto('posts')
    .values({ session_id: params.sessionId, account_id: params.accountId, caption: params.caption })
    .onConflict((oc) => oc.column('session_id').doUpdateSet({ caption: (eb) => eb.ref('excluded.caption') }))
    .execute();
}

export async function ensurePost(db: Queries, params: { sessionId: string; accountId: string }): Promise<void> {
  await db
    .insertInto('posts')
    .values({ session_id: params.sessionId, account_id: params.accountId })
    .onConflict((oc) => oc.column('session_id').doNothing())
    .execute();
}

export async function upsertPhoto(
  db: Queries,
  params: { sessionId: string; contentType: string; data: Buffer },
): Promise<void> {
  await db
    .insertInto('post_photos')
    .values({ session_id: params.sessionId, content_type: params.contentType, data: params.data })
    .onConflict((oc) =>
      oc.column('session_id').doUpdateSet({
        content_type: (eb) => eb.ref('excluded.content_type'),
        data: (eb) => eb.ref('excluded.data'),
        updated_at: sql`now()`,
      }),
    )
    .execute();
}

export async function deletePhoto(db: Queries, sessionId: string): Promise<void> {
  await db.deleteFrom('post_photos').where('session_id', '=', sessionId).execute();
}

export function getPhoto(db: Queries, sessionId: string) {
  return db
    .selectFrom('post_photos')
    .select(['content_type', 'data'])
    .where('session_id', '=', sessionId)
    .executeTakeFirst();
}

/**
 * The captions of the account's Posts that have a row, and when each one's
 * Progress photo was last set, if it has one.
 */
export function listPostsOfAccount(db: Queries, accountId: string) {
  return db
    .selectFrom('posts as p')
    .leftJoin('post_photos as ph', 'ph.session_id', 'p.session_id')
    .select(['p.session_id', 'p.caption', photoUpdatedAt.as('photo_updated_at')])
    .where('p.account_id', '=', accountId)
    .execute();
}
