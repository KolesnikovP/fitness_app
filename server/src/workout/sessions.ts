import type { Session, SessionSummary } from '@fitness/contracts';

/**
 * What other modules may know of an account's Sessions, without reading the
 * workout module's tables (ADR 0001). WorkoutModule exports it; the feed
 * module serves Posts through it, as Go's feed.Sessions did. Ids must be
 * UUIDs.
 */
export interface Sessions {
  /** The caller's Session with this id if it's finished; undefined if they have no such finished Session. */
  finishedSession(callerId: string, id: string): Promise<Session | undefined>;
  /** The caller's finished Sessions, newest first. */
  finishedSessions(callerId: string): Promise<SessionSummary[]>;
}

/** The injection token for Sessions. */
export const SESSIONS = Symbol('SESSIONS');
