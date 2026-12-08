import type { ProfileCounts } from '@fitness/contracts';

import type { Location } from '../common/utils/time-zone';

/**
 * What other modules may know of an account's workouts, without reading the
 * workout module's tables (ADR 0001). WorkoutModule exports it; the user
 * module serves Profile counts through it, as Go's user.Workouts did.
 */
export interface Workouts {
  /**
   * The account's Profile counts as of now, with weeks starting on Monday in
   * loc, where the User is. Records are worked out from Sets (ADR 0007).
   */
  profileCounts(accountId: string, loc: Location, now: Date): Promise<ProfileCounts>;
}

/** The injection token for Workouts. */
export const WORKOUTS = Symbol('WORKOUTS');
