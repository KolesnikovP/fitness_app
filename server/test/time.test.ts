// goTime writes an instant as Go's time.Time marshalled one that pgx read.
// The first expected string is Go's, from a Routine's updatedAt.
import { goTime } from '../src/platform/http/time';

// 2026-12-06T04:00:34.818565Z
const MICROS = 1796529634818565n;
const fixed = (minutes: number) => () => minutes;

test("writes the zone's wall clock, its offset and the microseconds", () => {
  expect(goTime(MICROS, fixed(-360))).toBe('2026-12-05T22:00:34.818565-06:00');
});

test('writes Z for UTC', () => {
  expect(goTime(MICROS, fixed(0))).toBe('2026-12-06T04:00:34.818565Z');
});

test('drops trailing zeros of the fraction, and the dot without one', () => {
  expect(goTime(1796529634100000n, fixed(0))).toBe('2026-12-06T04:00:34.1Z');
  expect(goTime(1796529634000000n, fixed(0))).toBe('2026-12-06T04:00:34Z');
});

test('writes an offset with minutes', () => {
  expect(goTime(MICROS, fixed(330))).toBe('2026-12-06T09:30:34.818565+05:30');
});

test("uses the server's zone by default", () => {
  const offset = -new Date(1796529634000).getTimezoneOffset();

  expect(goTime(MICROS)).toBe(goTime(MICROS, fixed(offset)));
});
