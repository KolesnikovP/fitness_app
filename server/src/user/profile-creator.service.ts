import { Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';

import type { ProfileCreator } from '../auth/profile-creator';
import type { DB } from '../platform/db/schema';

/**
 * The user module's side of sign-up: the new account's Profile, written in
 * the auth module's transaction. A provider of its own, apart from
 * UserService, as UserService needs the auth module's Accounts and the auth
 * module needs this: one provider doing both would be a cycle.
 */
@Injectable()
export class ProfileCreatorService implements ProfileCreator {
  async createProfile(trx: Transaction<DB>, accountId: string): Promise<void> {
    await trx.insertInto('profiles').values({ account_id: accountId }).execute();
  }
}
