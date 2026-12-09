// GET /workouts/totals reads its bounds as Go's time.Parse(time.RFC3339, …)
// does. Each expected value is Go 1.26's own answer, in nanoseconds since the
// epoch, or undefined where Go refused the string.
import { parseRfc3339 } from '../src/workout/workout.service';

test.each([
  ['2026-11-05T15:30:00Z', 1793892600000000000n],
  ['2026-11-05t15:30:00Z', undefined],
  ['2026-11-05T15:30:00z', undefined],
  ['2026-11-05T15:30:00.123456789Z', 1793892600123456789n],
  ['2026-11-05T15:30:00.1234567891234Z', 1793892600123456789n],
  ['2026-11-05T15:30:00.5+02:00', 1793885400500000000n],
  ['2026-11-05T15:30:00,5Z', 1793892600500000000n],
  ['2026-11-05T15:30:00+24:00', 1793806200000000000n],
  ['2026-11-05T15:30:00+25:00', undefined],
  ['2026-11-05T15:30:00+05:60', 1793871000000000000n],
  ['2026-11-05T15:30:00+05:61', undefined],
  ['2026-11-05T15:30:00-23:59', 1793978940000000000n],
  ['2026-11-05T5:30:00Z', 1793856600000000000n],
  ['2026-11-05T15:3:00Z', undefined],
  ['2026-11-05T15:30:0Z', undefined],
  ['2026-11-5T15:30:00Z', undefined],
  ['2026-1-05T15:30:00Z', undefined],
  ['2026-02-29T00:00:00Z', undefined],
  ['2028-02-29T00:00:00Z', 1835395200000000000n],
  ['2026-11-05T24:00:00Z', undefined],
  ['2026-11-05T15:30:60Z', undefined],
  ['2026-11-05T15:30:00.Z', undefined],
  ['2026-11-05T15:30:00', undefined],
  ['2026-11-05 15:30:00Z', undefined],
  ['10000-01-01T00:00:00Z', undefined],
  ['2026-11-05T15:30:00+0200', undefined],
  ['2026-11-05T15:30:00+02', undefined],
  ['2026-11-05T15:30:00Z ', undefined],
  [' 2026-11-05T15:30:00Z', undefined],
  ['2026-11-05T15:30:00.000000001-00:00', 1793892600000000001n],
])('parseRfc3339(%j) is %s, as in Go', (s, want) => {
  expect(parseRfc3339(s)).toBe(want);
});
