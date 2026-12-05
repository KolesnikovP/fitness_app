import { Inject, Injectable } from '@nestjs/common';
import type { Me, UnitPreference, UpdateMe } from '@fitness/contracts';
import { sql } from 'kysely';

import { ACCOUNTS, type Accounts } from '../auth/accounts';
import { unauthorized } from '../auth/auth.guard';
import { type Database, InjectDatabase } from '../platform/db/database';
import { ApiError } from '../platform/http/api-error';

/** The most characters a User's name has. */
export const MAX_NAME_CHARS = 50;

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
    const unitPreference = body.unitPreference ?? undefined;
    const rawName = body.name ?? undefined;
    if (unitPreference === undefined && rawName === undefined) {
      throw new ApiError(400, 'nothing_to_update', 'Send "name", "unitPreference" or both.');
    }
    if (unitPreference !== undefined && unitPreference !== 'kg' && unitPreference !== 'lb') {
      throw new ApiError(400, 'invalid_unit_preference', 'unitPreference must be "kg" or "lb".');
    }
    // undefined leaves the name alone; null clears it.
    let name: string | null | undefined;
    if (rawName !== undefined) {
      name = rawName.trim() || null;
      // Counted in characters (code points), as Go and Postgres count them.
      if (name !== null && [...name].length > MAX_NAME_CHARS) {
        throw new ApiError(400, 'name_too_long', 'Names must be 50 characters or fewer.');
      }
    }

    const updated = await this.db.transaction().execute(async (trx) => {
      // Each update touches the caller's one profile row, or none if their
      // account is gone.
      let rows = 0n;
      if (unitPreference !== undefined) {
        const result = await trx
          .updateTable('profiles')
          .set({ unit_preference: unitPreference, updated_at: sql`now()` })
          .where('account_id', '=', accountId)
          .executeTakeFirst();
        rows = result.numUpdatedRows;
      }
      if (name !== undefined) {
        const result = await trx
          .updateTable('profiles')
          .set({ name, updated_at: sql`now()` })
          .where('account_id', '=', accountId)
          .executeTakeFirst();
        rows = result.numUpdatedRows;
      }
      return rows > 0n;
    });
    if (!updated) throw unauthorized();
    return this.me(accountId);
  }

  /** Sets the caller's avatar, replacing any earlier one, and returns their Profile. */
  async setAvatar(accountId: string, contentType: string, data: Buffer): Promise<Me> {
    await this.db
      .insertInto('profile_avatars')
      .values({ account_id: accountId, content_type: contentType, data })
      .onConflict((oc) =>
        oc.column('account_id').doUpdateSet({
          content_type: (eb) => eb.ref('excluded.content_type'),
          data: (eb) => eb.ref('excluded.data'),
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
  async avatar(accountId: string): Promise<{ contentType: string; data: Buffer }> {
    const avatar = await this.db
      .selectFrom('profile_avatars')
      .select(['content_type', 'data'])
      .where('account_id', '=', accountId)
      .executeTakeFirst();
    if (!avatar) throw new ApiError(404, 'avatar_not_found', 'You have no avatar.');
    return { contentType: avatar.content_type, data: avatar.data };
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
      unitPreference: profile.unit_preference as UnitPreference | null,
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
