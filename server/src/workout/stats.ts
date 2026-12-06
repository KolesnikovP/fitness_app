// Ported from backend/internal/workout/stats.go and records.go: the
// arithmetic stats and records share.
import type { MuscleGroup, MuscleGroupCount, Stats, WeightUnit } from '@fitness/contracts';

/** The one fixed factor weights convert by (ADR 0007). */
export const KG_PER_LB = 0.45359237;

/** What stats need of a Set. */
export interface LoggedSet {
  exerciseId: string;
  weight: number;
  weightUnit: string;
  reps: number;
}

export function kgOf(weight: number, unit: string): number {
  return unit === 'lb' ? weight * KG_PER_LB : weight;
}

/** Epley's estimate of the weight one rep could be done at: weight × (1 + reps / 30), or the weight itself for a 1-rep Set. */
export function estimated1RM(weight: number, reps: number): number {
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

/** kg in unit, to one decimal. Weights are never negative, where Go's math.Round and Math.round differ. */
export function inUnit(kg: number, unit: string): number {
  const v = unit === 'lb' ? kg / KG_PER_LB : kg;
  return Math.round(v * 10) / 10;
}

/** The sum of weight × reps over sets, in unit, to one decimal. */
export function volumeOf(sets: LoggedSet[], unit: string): number {
  let kg = 0;
  for (const s of sets) kg += kgOf(s.weight, s.weightUnit) * s.reps;
  return inUnit(kg, unit);
}

/**
 * A finished Session's Stats, worked out from its working Sets each time
 * they're read, never stored (ADR 0007). Its start and finish are in
 * microseconds since the epoch; its duration is in whole seconds, rounded
 * toward zero, as Go's int64(Duration.Seconds()).
 */
export function statsOf(
  startedAtMicros: string,
  finishedAtMicros: string,
  exerciseCount: number,
  sets: LoggedSet[],
  unit: WeightUnit,
): Stats {
  return {
    durationSeconds: Number((BigInt(finishedAtMicros) - BigInt(startedAtMicros)) / 1_000_000n),
    volume: volumeOf(sets, unit),
    volumeUnit: unit,
    exerciseCount,
    setCount: sets.length,
  };
}

/**
 * Counts sets by the Muscle group of the Exercise done, most sets first, then
 * by Muscle group. Sets of an Exercise not in muscleGroups aren't counted.
 */
export function setsPerMuscleGroup(sets: LoggedSet[], muscleGroups: Map<string, MuscleGroup>): MuscleGroupCount[] {
  const counts = new Map<MuscleGroup, number>();
  for (const s of sets) {
    const group = muscleGroups.get(s.exerciseId);
    if (group !== undefined) counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return [...counts]
    .map(([muscleGroup, n]) => ({ muscleGroup, sets: n }))
    .sort((a, b) => b.sets - a.sets || compare(a.muscleGroup, b.muscleGroup));
}

/** Go's cmp.Compare for strings: by their UTF-8 bytes, where JS's < compares UTF-16 units. */
export function compare(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}
