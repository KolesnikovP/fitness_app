import { Inject, Injectable } from '@nestjs/common';
import { type Me, type UpdateMe, unitPreferenceSchema } from '@fitness/contracts';
import { sql } from 'kysely';

import { ACCOUNTS, type Accounts } from '../auth/accounts';
import { unauthorized } from '../auth/auth.guard';
import { type Database, InjectDatabase } from '../platform/db/database';
import { ApiError } from '../platform/http/api-error';
import { trimSpace } from '../platform/http/trim-space';
import type { ImageType } from '../platform/http/upload';

/** The most characters a User's name has. */
const MAX_NAME_CHARS = 50;

/** A User's avatar: an image, as uploaded. */
export interface Avatar {
  contentType: ImageType;
  data: Buffer;
}

/**
 * Owns profiles: the User's name and avatar, and settings such as the Unit
 * preference. It reads emails through the auth module's Accounts, never the
 * accounts table. Ported from backend/internal/user.
 */
@Injectable()
export class UserService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    @Inject(ACCOUNTS) private readonly accounts: Accounts,
  ) {}

  /**
   * Changes the caller's Unit preference, name or both, and returns their
   * Profile. A blank name clears it.
   */
  async update(accountId: string, body: UpdateMe): Promise<Me> {
    const unitPreferenceSent = body.unitPreference ?? undefined;
    const nameSent = body.name ?? undefined;
    if (unitPreferenceSent === undefined && nameSent === undefined) {
      throw new ApiError(400, 'nothing_to_update', 'Send "name", "unitPreference" or both.');
    }
    const unitPreference = unitPreferenceSchema.optional().safeParse(unitPreferenceSent);
    if (!unitPreference.success) {
      throw new ApiError(400, 'invalid_unit_preference', 'unitPreference must be "kg" or "lb".');
    }
    // undefined leaves the name alone; null clears it.
    let name: string | null | undefined;
    if (nameSent !== undefined) {
      name = trimSpace(nameSent) || null;
      // Counted in characters (code points), as Go and Postgres count them.
      if (name !== null && [...name].length > MAX_NAME_CHARS) {
        throw new ApiError(400, 'name_too_long', `Names must be ${MAX_NAME_CHARS} characters or fewer.`);
      }
    }

    // updated_at is the database's now(), as in Go: it is bookkeeping, and
    // no response shows it.
    const result = await this.db
      .updateTable('profiles')
      .set({ unit_preference: unitPreference.data, name, updated_at: sql`now()` })
      .where('account_id', '=', accountId)
      .executeTakeFirst();
    // No row means the caller's account is gone.
    if (result.numUpdatedRows === 0n) throw unauthorized();
    return this.me(accountId);
  }

  /** Sets the caller's avatar, replacing any earlier one, and returns their Profile. */
  async setAvatar(accountId: string, { contentType, data }: Avatar): Promise<Me> {
    await this.db
      .insertInto('profile_avatars')
      .values({ account_id: accountId, content_type: contentType, data })
      .onConflict((oc) =>
        oc.column('account_id').doUpdateSet({
          content_type: (eb) => eb.ref('excluded.content_type'),
          data: (eb) => eb.ref('excluded.data'),
          // The database's now(), as in Go. It also makes the avatar's new URL.
          updated_at: sql`now()`,
        }),
      )
      .execute();
    return this.me(accountId);
  }

  /** Removes the caller's avatar, if they have one, and returns their Profile. */
  async removeAvatar(accountId: string): Promise<Me> {
    await this.db.deleteFrom('profile_avatars').where('account_id', '=', accountId).execute();
    return this.me(accountId);
  }

  /** The caller's avatar. */
  async avatar(accountId: string): Promise<Avatar> {
    const avatar = await this.db
      .selectFrom('profile_avatars')
      .select(['content_type', 'data'])
      .where('account_id', '=', accountId)
      .executeTakeFirst();
    if (!avatar) throw new ApiError(404, 'avatar_not_found', 'You have no avatar.');
    // Only imageType() writes content_type.
    return { contentType: avatar.content_type as ImageType, data: avatar.data };
  }

  /** The caller's account and Profile; unauthorized() if their account is gone. */
  async me(accountId: string): Promise<Me> {
    const account = await this.accounts.accountById(accountId);
    // The token is valid but its account is gone.
    if (!account) throw unauthorized();

    // The Profile, with when its avatar was last set (null without one).
    const profile = await this.db
      .selectFrom('profiles as p')
      .leftJoin('profile_avatars as a', 'a.account_id', 'p.account_id')
      .select(['p.unit_preference', 'p.name', 'a.updated_at as avatar_updated_at'])
      .where('p.account_id', '=', accountId)
      .executeTakeFirstOrThrow(() => new Error(`load profile: no profile for account ${accountId}`));

    return {
      id: account.id,
      email: account.email,
      name: profile.name ?? account.email.split('@')[0],
      avatarUrl: avatarUrl(profile.avatar_updated_at),
      unitPreference: unitPreferenceSchema.nullable().parse(profile.unit_preference),
    };
  }
}

/**
 * The avatar's URL carries its upload time, so a replaced avatar gets a new
 * URL and clients don't show a cached copy of the old one.
 */
function avatarUrl(updatedAt: Date | null): string | null {
  return updatedAt ? `/users/me/avatar?v=${updatedAt.getTime()}` : null;
}
