import type { Transaction } from 'kysely';

import type { DB } from '../platform/db/schema';

/**
 * Creates the Profile that belongs to a new account, inside the sign-up
 * transaction. The user module provides it, so auth never writes to the
 * profiles table itself (ADR 0001).
 */
export interface ProfileCreator {
  createProfile(trx: Transaction<DB>, accountId: string): Promise<void>;
}

/** The injection token for the ProfileCreator. */
export const PROFILE_CREATOR = Symbol('PROFILE_CREATOR');
