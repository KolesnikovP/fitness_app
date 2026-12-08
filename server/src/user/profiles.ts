import { Injectable } from '@nestjs/common';
import { type UnitPreference, unitPreferenceSchema } from '@fitness/contracts';

import { type Database, InjectDatabase } from '../database/database.module';

/**
 * What other modules may know about Profiles, without reading the profiles
 * table (ADR 0001). UserModule exports it; the workout module uses it, as
 * Go's workout.Profiles did.
 */
export interface Profiles {
  /** The unit the account sees weights in: "kg" until they choose during Onboarding, or with no Profile. */
  unitPreference(accountId: string): Promise<UnitPreference>;
}

/** The injection token for Profiles. */
export const PROFILES = Symbol('PROFILES');

/**
 * Profiles, a provider of its own apart from UserService, which needs the
 * auth module: the workout module, which the user module needs for Profile
 * counts, injects it, and injects nothing back across that cycle.
 */
@Injectable()
export class ProfilesService implements Profiles {
  constructor(@InjectDatabase() private readonly db: Database) {}

  async unitPreference(accountId: string): Promise<UnitPreference> {
    const profile = await this.db
      .selectFrom('profiles')
      .select('unit_preference')
      .where('account_id', '=', accountId)
      .executeTakeFirst();
    // The table's CHECK constraint holds it to kg or lb.
    return unitPreferenceSchema.parse(profile?.unit_preference ?? 'kg');
  }
}
