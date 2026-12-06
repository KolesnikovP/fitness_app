import type { PersonalRecord, RecordTier, WeightUnit } from '@fitness/contracts';

import type { Exercises } from '../exercise/exercises';
import { listFinishedSetsOfExercises, type Queries } from './queries';
import { type RecordSet, recordsBySession } from './records';
import { estimated1RM, inUnit, kgOf } from './stats';

/**
 * The records each of the caller's finished Sessions set in exerciseIds,
 * keyed by Session, with Estimated 1RMs in unit, and the Record tier of each
 * of their Sets that has one, keyed by Set. inProgress, the Sets of the
 * Session in progress if any, come after them all. Ported from Go's
 * handlers.personalRecords.
 */
export async function personalRecords(
  db: Queries,
  exercises: Exercises,
  callerId: string,
  exerciseIds: string[],
  unit: WeightUnit,
  inProgress: RecordSet[] = [],
): Promise<{ records: Map<string, PersonalRecord[]>; tiers: Map<string, RecordTier> }> {
  const sets = await listFinishedSetsOfExercises(db, callerId, exerciseIds);
  const { hits, tiers } = recordsBySession([...sets, ...inProgress]);
  const names = await exercises.exerciseNames(
    callerId,
    [...hits.values()].flat().map((hit) => hit.set.exerciseId),
  );
  const records = new Map<string, PersonalRecord[]>();
  for (const [sessionId, list] of hits) {
    records.set(
      sessionId,
      list.map(({ set: s, kind }) => ({
        kind,
        setId: s.id,
        exerciseId: s.exerciseId,
        // As in Go, an Exercise the caller can no longer see is named "".
        name: names.get(s.exerciseId) ?? '',
        weight: s.weight,
        weightUnit: s.weightUnit,
        reps: s.reps,
        estimated1RM: inUnit(estimated1RM(kgOf(s.weight, s.weightUnit), s.reps), unit),
        estimated1RMUnit: unit,
      })),
    );
  }
  return { records, tiers };
}
