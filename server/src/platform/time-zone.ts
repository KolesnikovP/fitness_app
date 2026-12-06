// Go's time.LoadLocation and wall clocks, through Intl: what workout names
// Sessions and counts Streaks by, and the user module reads timeZone with.

/** A time zone to read wall clocks in: an IANA name, or undefined for the server's own (Go's time.Local). */
export interface Location {
  readonly timeZone: string | undefined;
}

export const UTC: Location = { timeZone: 'UTC' };

/**
 * The time zone named, as Go's time.LoadLocation loaded the names a client
 * sends: "" and "UTC" are UTC, "Local" the server's own, and anything else
 * an IANA name; undefined for one it didn't know. Unlike Go, which read the
 * tz database's files, ICU knows the names: a name only in another case is
 * refused, but one of an alias's is not (see server/README.md).
 */
export function loadLocation(name: string): Location | undefined {
  if (name === '' || name === 'UTC') return UTC;
  if (name === 'Local') return { timeZone: undefined };
  // ICU also reads offsets, such as +05:00, which aren't tz database names.
  if (/^[+-]/.test(name)) return undefined;
  let resolved: string;
  try {
    resolved = new Intl.DateTimeFormat('en-US', { timeZone: name }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
  // ICU matches names in any case; the tz database's files did not.
  if (resolved !== name && resolved.toLowerCase() === name.toLowerCase()) return undefined;
  return { timeZone: name };
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The wall clock at an instant in loc. */
export interface WallClock {
  year: number;
  /** 1 to 12. */
  month: number;
  day: number;
  /** 0 for Sunday to 6 for Saturday, as Go's time.Weekday. */
  weekday: number;
  /** 0 to 23. */
  hour: number;
}

export function wallClock(epochMs: number, loc: Location): WallClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: loc.timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'long',
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(epochMs);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    year: Number(part('year')),
    month: Number(part('month')),
    day: Number(part('day')),
    weekday: WEEKDAYS.indexOf(part('weekday')),
    hour: Number(part('hour')),
  };
}

export const weekdayName = (weekday: number) => WEEKDAYS[weekday];
