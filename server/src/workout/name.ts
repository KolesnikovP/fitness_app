// Ported from backend/internal/workout/name.go.
import { charCount } from '../common/utils/text';
import { wallClock, weekdayName } from '../common/utils/time-zone';

/** The most characters a Session name has. */
export const MAX_NAME_CHARS = 60;

/**
 * What a Session is called when it starts: its Routine's name (its first
 * MAX_NAME_CHARS characters), or for a freeform Session, with routineName
 * empty, the weekday and part of the day it started in timeZone, such as
 * "Thursday's Morning Workout".
 */
export function givenName(routineName: string, startedAtMs: number, timeZone: string): string {
  if (routineName !== '') return truncate(routineName, MAX_NAME_CHARS);
  const local = wallClock(startedAtMs, timeZone);
  return `${weekdayName(local.weekday)}'s ${partOfDay(local.hour)} Workout`;
}

/** "Morning" from 5:00, "Afternoon" from 12:00, "Evening" from 17:00 and "Night" from 21:00. */
export function partOfDay(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Afternoon';
  if (hour >= 17 && hour < 21) return 'Evening';
  return 'Night';
}

/** The first chars characters (code points) of s. */
export function truncate(s: string, chars: number): string {
  return charCount(s) <= chars ? s : [...s].slice(0, chars).join('');
}
