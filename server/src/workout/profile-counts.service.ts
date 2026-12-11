// The Profile counts the user module shows, worked out from Sessions.
import { Inject, Injectable } from '@nestjs/common';
import type { ProfileCounts } from '@fitness/contracts';

import { EXERCISES, type Exercises } from '../exercise/exercises';
import { type Database, InjectDatabase } from '../database/database.module';
import { personalRecords } from './personal-records';
import { listFinishedExerciseIds, listFinishedTimes } from './queries';
import { wallClock } from '../common/utils/time-zone';
import type { Workouts } from './workouts';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The counts on a User's Profile: their finished Sessions, the Personal
 * records those set, and their Streak. A provider of its own, apart from
 * WorkoutService, which needs the user module: the user module injects this,
 * and this injects nothing back across that cycle.
 */
@Injectable()
export class ProfileCountsService implements Workouts {
  constructor(
    @InjectDatabase() private readonly db: Database,
    @Inject(EXERCISES) private readonly exercises: Exercises,
  ) {}

  async profileCounts(accountId: string, timeZone: string, now: Date): Promise<ProfileCounts> {
    const finished = await listFinishedTimes(this.db, accountId);
    const exerciseIds = await listFinishedExerciseIds(this.db, accountId);
    // The unit only shows in the records' Estimated 1RMs, which aren't used.
    const { records } = await personalRecords(this.db, this.exercises, accountId, exerciseIds, 'kg');
    let recordCount = 0;
    for (const list of records.values()) recordCount += list.length;
    return {
      workouts: finished.length,
      personalRecords: recordCount,
      streak: streak(finished, timeZone, now.getTime()),
    };
  }
}

/**
 * How many weeks in a row, up to now's, have a time in finished, with weeks
 * starting on Monday in timeZone. Now's week counts once it has one; until then,
 * it's not over, so the Streak runs up to the week before. Times are in
 * milliseconds since the epoch.
 */
export function streak(finished: number[], timeZone: string, now: number): number {
  const weeks = new Set(finished.map((t) => weekOf(t, timeZone)));
  let week = weekOf(now, timeZone);
  if (!weeks.has(week)) week -= 7 * DAY_MS;
  let n = 0;
  for (; weeks.has(week); week -= 7 * DAY_MS) n++;
  return n;
}

/** The Monday of t's week in timeZone, as a UTC midnight, so weeks compare and step by days whatever the clocks did. */
function weekOf(t: number, timeZone: string): number {
  const local = wallClock(t, timeZone);
  return Date.UTC(local.year, local.month - 1, local.day - ((local.weekday + 6) % 7));
}
