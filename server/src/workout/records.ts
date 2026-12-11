// Ported from backend/internal/workout/records.go: Personal records, Record
// tiers and Bests, worked out from Sets.
//
// Personal records are worked out from the User's Sets each time they're
// read, never stored (ADR 0007), so correcting a Set adds or removes them.
// They follow the Exercise a Set records (ADR 0006), and compare weights in
// kg, converting lb by the one fixed factor, so the unit a Set was logged in
// never makes or hides one.
//
// A finished Session sets a record of a kind for an Exercise with its best
// Set of that kind, when that beats every Set before it: those of earlier
// finished Sessions, and so those earlier in the same Session too. There
// must be an earlier Session's Set to beat, so the first Session of an
// Exercise sets none, nor its first Session at a rep count a rep record.
// Sets at weight 0 set none. A Session in progress has the records its Sets
// set so far, so the User hears of one as soon as they log it.
import type { Best, Bests, BestSet, RecordTier, WeightUnit } from '@fitness/contracts';

import { compareText } from '../common/utils/text';
import { estimated1RM, inUnit, kgOf } from './stats';

/** A Set's Estimated 1RM beats every earlier one. */
export const KIND_ESTIMATED_1RM = 'estimated1RM';
/** A rep record: a Set whose weight beats every earlier Set at the same reps. */
export const KIND_REPS = 'reps';

export type RecordKind = typeof KIND_ESTIMATED_1RM | typeof KIND_REPS;

/**
 * A Record tier is how close a Set came to the User's best Estimated 1RM for
 * its Exercise before its Session: the highest among that Exercise's Sets
 * with weight in the User's finished Sessions before it (every finished
 * Session, while it is in progress). A Set holding a Personal record of
 * either kind is gold; any other Set with weight is silver at SILVER_AT of
 * that best or more, which takes in Sets above it that aren't the Session's
 * record, and bronze at BRONZE_AT. With no such best, a Set has no tier but
 * gold.
 */
const SILVER_AT = 0.975;
const BRONZE_AT = 0.95;

/** How much heavier, in kg, a Set must be to beat another, so float noise from converting units never makes a record of an equal weight. */
const BEATS_BY = 1e-6;

/**
 * A working Set of a Session, as records are worked out from: those of
 * finished Sessions in the order they were done, then any of the Session in
 * progress, a Session's together. finishedAt is null for the Session in
 * progress.
 */
export interface RecordSet {
  sessionId: string;
  finishedAt: Date | null;
  id: string;
  exerciseId: string;
  weight: number;
  weightUnit: WeightUnit;
  reps: number;
}

/** A Set that set a record of kind. */
export interface RecordHit {
  set: RecordSet;
  kind: RecordKind;
}

/** The Set with the highest value seen of some measure: in kg, or a number of reps. */
interface Top {
  set: RecordSet;
  value: number;
}

/**
 * The records each Session set, keyed by Session, given every Set of the
 * Exercises concerned in the order they were done, a Session's together.
 * Each Session's are in the order its Sets were logged. Also each Set's
 * Record tier, keyed by Set; a Set with none is left out.
 */
export function recordsBySession(sets: RecordSet[]): {
  hits: Map<string, RecordHit[]>;
  tiers: Map<string, RecordTier>;
} {
  const out = new Map<string, RecordHit[]>();
  const tiers = new Map<string, RecordTier>();
  const priorEstimated1RM = new Map<string, number>();
  const priorReps = new Map<string, number>();
  const repsKey = (s: RecordSet) => `${s.exerciseId}/${s.reps}`;
  for (const session of bySession(sets)) {
    // The Session's best Set of each kind, the first logged of equals.
    const sessionEstimated1RMs = new Map<string, Top>();
    const bestReps = new Map<string, Top>();
    for (const s of session) {
      if (s.weight <= 0) continue;
      const kg = kgOf(s.weight, s.weightUnit);
      const estimated = estimated1RM(kg, s.reps);
      const topEstimated = sessionEstimated1RMs.get(s.exerciseId);
      if (!topEstimated || estimated > topEstimated.value + BEATS_BY)
        sessionEstimated1RMs.set(s.exerciseId, { set: s, value: estimated });
      const topReps = bestReps.get(repsKey(s));
      if (!topReps || kg > topReps.value + BEATS_BY) bestReps.set(repsKey(s), { set: s, value: kg });
    }

    const hits: RecordHit[] = [];
    for (const [id, top] of sessionEstimated1RMs) {
      const prior = priorEstimated1RM.get(id);
      if (prior !== undefined && top.value > prior + BEATS_BY) hits.push({ set: top.set, kind: KIND_ESTIMATED_1RM });
    }
    for (const [key, top] of bestReps) {
      const prior = priorReps.get(key);
      if (prior !== undefined && top.value > prior + BEATS_BY) hits.push({ set: top.set, kind: KIND_REPS });
    }
    const order = new Map(session.map((s, i) => [s.id, i]));
    hits.sort((a, b) => order.get(a.set.id)! - order.get(b.set.id)! || compareText(a.kind, b.kind));
    if (hits.length > 0) out.set(session[0].sessionId, hits);

    for (const hit of hits) tiers.set(hit.set.id, 'gold');
    for (const s of session) {
      const prior = priorEstimated1RM.get(s.exerciseId) ?? 0;
      if (s.weight <= 0 || prior <= 0 || tiers.get(s.id) === 'gold') continue;
      const estimated = estimated1RM(kgOf(s.weight, s.weightUnit), s.reps);
      if (estimated >= SILVER_AT * prior - BEATS_BY) tiers.set(s.id, 'silver');
      else if (estimated >= BRONZE_AT * prior - BEATS_BY) tiers.set(s.id, 'bronze');
    }

    for (const s of session) {
      const kg = kgOf(s.weight, s.weightUnit);
      priorEstimated1RM.set(s.exerciseId, Math.max(priorEstimated1RM.get(s.exerciseId) ?? 0, estimated1RM(kg, s.reps)));
      priorReps.set(repsKey(s), Math.max(priorReps.get(repsKey(s)) ?? 0, kg));
    }
  }
  return { hits: out, tiers };
}

/** sets, each Session's together, split into each Session's, in the order they come. */
export function bySession(sets: RecordSet[]): RecordSet[][] {
  const out: RecordSet[][] = [];
  for (let start = 0; start < sets.length;) {
    let end = start;
    while (end < sets.length && sets[end].sessionId === sets[start].sessionId) end++;
    out.push(sets.slice(start, end));
    start = end;
  }
  return out;
}

/** When s's Session finished, as the API sends it: for Bests and progress, which come only from finished Sessions. */
export function finishedAtOf(s: RecordSet): string {
  if (s.finishedAt === null) throw new Error(`Set ${s.id} is of a Session in progress`);
  return s.finishedAt.toISOString();
}

/** s as a BestSet, its Estimated 1RM in unit. */
export function bestSetOf(s: RecordSet, unit: WeightUnit): BestSet {
  return {
    sessionId: s.sessionId,
    setId: s.id,
    achievedAt: finishedAtOf(s),
    weight: s.weight,
    weightUnit: s.weightUnit,
    reps: s.reps,
    estimated1RM: inUnit(estimated1RM(kgOf(s.weight, s.weightUnit), s.reps), unit),
    estimated1RMUnit: unit,
  };
}

/** The Set of sets with the best Estimated 1RM, the first done of equals, or undefined if none has weight. */
export function bestEstimated1RM(sets: RecordSet[], unit: WeightUnit): BestSet | undefined {
  let top: Top | undefined;
  for (const s of sets) {
    if (s.weight <= 0) continue;
    const estimated = estimated1RM(kgOf(s.weight, s.weightUnit), s.reps);
    if (!top || estimated > top.value + BEATS_BY) top = { set: s, value: estimated };
  }
  return top && bestSetOf(top.set, unit);
}

/** The Rep records in sets, every Set of one Exercise: the heaviest Set at each rep count, fewest reps first. */
export function repRecordsOf(sets: RecordSet[], unit: WeightUnit): BestSet[] {
  const byReps = new Map<number, Top>();
  for (const s of sets) {
    if (s.weight <= 0) continue;
    const kg = kgOf(s.weight, s.weightUnit);
    const top = byReps.get(s.reps);
    if (!top || kg > top.value + BEATS_BY) byReps.set(s.reps, { set: s, value: kg });
  }
  return [...byReps.values()].map((top) => bestSetOf(top.set, unit)).sort((a, b) => a.reps - b.reps);
}

/**
 * The Bests in sets, every Set of one Exercise in the order they were done,
 * a Session's together, with weights in unit. Those by weight come only from
 * Sets with weight, so an Exercise only ever done at weight 0 has mostReps
 * alone. An equal later value doesn't take a Best over.
 */
export function bestsOf(sets: RecordSet[], unit: WeightUnit): Bests {
  // Each top's value is in kg, but mostReps's, which is in reps. A Session's
  // measures take its first Set, for the Session and when it finished.
  let estimated: Top | undefined;
  let heaviest: Top | undefined;
  let setVolume: Top | undefined;
  let exerciseVolume: Top | undefined;
  let mostReps: Top | undefined;
  const higher = (top: Top | undefined, set: RecordSet, value: number): Top =>
    !top || value > top.value + BEATS_BY ? { set, value } : top;
  for (const session of bySession(sets)) {
    let volumeKg = 0;
    let reps = 0;
    for (const s of session) {
      reps += s.reps;
      if (s.weight <= 0) continue;
      const kg = kgOf(s.weight, s.weightUnit);
      estimated = higher(estimated, s, estimated1RM(kg, s.reps));
      heaviest = higher(heaviest, s, kg);
      setVolume = higher(setVolume, s, kg * s.reps);
      volumeKg += kg * s.reps;
    }
    if (volumeKg > 0) exerciseVolume = higher(exerciseVolume, session[0], volumeKg);
    mostReps = higher(mostReps, session[0], reps);
  }

  const ofSession = (top: Top | undefined): Best | null =>
    top
      ? {
          value: inUnit(top.value, unit),
          unit,
          sessionId: top.set.sessionId,
          achievedAt: finishedAtOf(top.set),
        }
      : null;
  const ofSet = (top: Top | undefined): Best | null => {
    const best = ofSession(top);
    if (!best || !top) return null;
    return {
      ...best,
      set: { setId: top.set.id, weight: top.set.weight, weightUnit: top.set.weightUnit, reps: top.set.reps },
    };
  };
  return {
    estimated1RM: ofSet(estimated),
    heaviestWeight: ofSet(heaviest),
    setVolume: ofSet(setVolume),
    exerciseVolume: ofSession(exerciseVolume),
    mostReps: mostReps
      ? { value: mostReps.value, sessionId: mostReps.set.sessionId, achievedAt: finishedAtOf(mostReps.set) }
      : null,
  };
}
