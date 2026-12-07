import { type RawBuilder, sql } from 'kysely';

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** The server's offset from UTC at date, in minutes east. */
const localOffset = (date: Date) => -date.getTimezoneOffset();

/**
 * An instant, given in microseconds since the Unix epoch, as Go's time.Time
 * marshalled a timestamptz that pgx read: RFC 3339 in the server's time
 * zone, with the microseconds and no trailing zeros, and Z for UTC. Postgres
 * keeps microseconds that a JS Date would drop, so read the column with
 * epochMicros(). offset is for tests.
 */
export function goTime(epochMicros: string | bigint, offset: (date: Date) => number = localOffset): string {
  const micros = BigInt(epochMicros);
  const seconds = micros / 1_000_000n - (micros % 1_000_000n < 0n ? 1n : 0n);
  const fraction = Number(micros - seconds * 1_000_000n);
  const ms = Number(seconds) * 1000;
  const minutes = offset(new Date(ms));
  // The wall clock in that zone, read through the UTC getters.
  const wall = new Date(ms + minutes * 60_000);
  const abs = Math.abs(minutes);
  const zone = minutes === 0 ? 'Z' : `${minutes < 0 ? '-' : '+'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  const digits = pad(fraction, 6).replace(/0+$/, '');
  return (
    `${pad(wall.getUTCFullYear(), 4)}-${pad(wall.getUTCMonth() + 1)}-${pad(wall.getUTCDate())}` +
    `T${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}:${pad(wall.getUTCSeconds())}` +
    `${digits === '' ? '' : `.${digits}`}${zone}`
  );
}

/** A timestamptz column as microseconds since the Unix epoch, exactly, for goTime(): `epochMicros('r.updated_at').as('updated_at')`. */
export const epochMicros = (column: string): RawBuilder<string> =>
  sql<string>`(extract(epoch from ${sql.ref(column)}) * 1000000)::bigint::text`;

/**
 * A timestamptz column, or an expression such as sql`now()`, as whole
 * milliseconds since the Unix epoch, cut, not rounded, as Go's UnixMilli cut
 * them: `epochMillis('finished_at').as('finished_at')`.
 */
export const epochMillis = (time: string | RawBuilder<unknown>): RawBuilder<string> =>
  sql<string>`floor(extract(epoch from ${typeof time === 'string' ? sql.ref(time) : time}) * 1000)::bigint::text`;

/** epochMicros() of a nullable column: null where it is. */
export const nullableEpochMicros = (column: string): RawBuilder<string | null> =>
  epochMicros(column).$castTo<string | null>();

/** epochMillis() of a nullable column: null where it is. */
export const nullableEpochMillis = (column: string): RawBuilder<string | null> =>
  epochMillis(column).$castTo<string | null>();
