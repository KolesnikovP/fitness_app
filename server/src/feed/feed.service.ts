import { Inject, Injectable } from '@nestjs/common';
import type { Post, PostList, Session, UpdatePost } from '@fitness/contracts';

import { type Database, InjectDatabase } from '../platform/db/database';
import { ApiError } from '../platform/http/api-error';
import { charCount } from '../platform/http/text';
import { parseUuid } from '../platform/http/uuid';
import { SESSIONS, type Sessions } from '../workout/sessions';
import * as q from './queries';

/** Instagram's caption limit, so a caption always fits. */
const MAX_CAPTION_CHARS = 2200;

const postNotFound = () => new ApiError(404, 'post_not_found', 'Post not found.');

/** A Post's Progress photo: an image, as uploaded. */
export interface Photo {
  contentType: string;
  data: Buffer;
}

/**
 * Owns Posts: a finished Session as the User shows it, with an optional
 * caption and Progress photo. A Post shares its Session's id and exists from
 * the moment the Session is finished (ADR 0008). Its Session, with the stats
 * and Personal records as they are now (ADR 0007), comes from the workout
 * module through Sessions; this module never reads its tables. Nobody but
 * the owner sees a Post until the feed exists. Ported from
 * backend/internal/feed.
 */
@Injectable()
export class FeedService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    @Inject(SESSIONS) private readonly sessions: Sessions,
  ) {}

  /** The caller's Posts, newest first: one for each finished Session. */
  async list(callerId: string): Promise<PostList> {
    const sessions = await this.sessions.finishedSessions(callerId);
    const rows = await q.listPostsOfAccount(this.db, callerId);
    const byId = new Map(rows.map((row) => [row.session_id, row]));
    return {
      posts: sessions.map((session) => postFrom(session, byId.get(session.id))),
    };
  }

  /** One of the caller's Posts. */
  async get(callerId: string, rawId: string): Promise<Post> {
    return this.postOf(await this.loadSession(callerId, rawId));
  }

  /** Sets the caption of one of the caller's Posts; an empty caption clears it. */
  async update(callerId: string, rawId: string, body: UpdatePost): Promise<Post> {
    if (body.caption === null || body.caption === undefined) {
      throw new ApiError(400, 'missing_caption', 'Send the caption as "caption"; an empty one clears it.');
    }
    const caption = body.caption;
    if (charCount(caption) > MAX_CAPTION_CHARS) {
      throw new ApiError(400, 'caption_too_long', 'Captions must be 2,200 characters or fewer.');
    }
    const session = await this.loadSession(callerId, rawId);
    await q.upsertCaption(this.db, { sessionId: session.id, accountId: callerId, caption });
    return this.postOf(session);
  }

  /**
   * Sets the Progress photo of one of the caller's Posts, replacing any
   * earlier one. readPhoto reads it, once the Post is found.
   */
  async setPhoto(callerId: string, rawId: string, readPhoto: () => Promise<Photo>): Promise<Post> {
    const session = await this.loadSession(callerId, rawId);
    const { contentType, data } = await readPhoto();
    await this.db.transaction().execute(async (trx) => {
      await q.ensurePost(trx, { sessionId: session.id, accountId: callerId });
      await q.upsertPhoto(trx, { sessionId: session.id, contentType, data });
    });
    return this.postOf(session);
  }

  /** Removes the Progress photo of one of the caller's Posts, if it has one. */
  async removePhoto(callerId: string, rawId: string): Promise<Post> {
    const session = await this.loadSession(callerId, rawId);
    await q.deletePhoto(this.db, session.id);
    return this.postOf(session);
  }

  /** The Progress photo of one of the caller's Posts. */
  async photo(callerId: string, rawId: string): Promise<Photo> {
    const session = await this.loadSession(callerId, rawId);
    const photo = await q.getPhoto(this.db, session.id);
    if (!photo) throw new ApiError(404, 'photo_not_found', 'This post has no photo.');
    return { contentType: photo.content_type, data: photo.data };
  }

  /** The caller's finished Session rawId, the one the Post is of; post_not_found if there's no such Post. */
  private async loadSession(callerId: string, rawId: string): Promise<Session> {
    const id = parseUuid(rawId);
    if (id === undefined) throw postNotFound();
    const session = await this.sessions.finishedSession(callerId, id);
    if (!session) throw postNotFound();
    return session;
  }

  /** The Post of session. */
  private async postOf(session: Session): Promise<Post> {
    return postFrom(session, await q.getPost(this.db, session.id));
  }
}

/** The Post of session, from its row: none until the User first sets a caption or a Progress photo (ADR 0008). */
function postFrom<S extends { id: string }>(
  session: S,
  row: { caption: string; photo_updated_at: string | null } | undefined,
) {
  return {
    id: session.id,
    caption: row?.caption ?? '',
    photoUrl: photoUrl(session.id, row?.photo_updated_at ?? null),
    session,
  };
}

/**
 * The photo's URL carries its upload time, in milliseconds as Go's UnixMilli
 * gave it, so a replaced photo gets a new URL and clients don't show a
 * cached copy of the old one. updatedAtMicros is in microseconds since the
 * epoch.
 */
function photoUrl(id: string, updatedAtMicros: string | null): string | null {
  if (updatedAtMicros === null) return null;
  return `/posts/${id}/photo?v=${BigInt(updatedAtMicros) / 1000n}`;
}
