// Ported from backend/internal/user/counts_test.go.
import { errorCode, signUp } from './support/accounts';
import { startApp, type TestApp } from './support/app';
import { setSessionTimes, workouts } from './support/workouts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

const counts = (app: TestApp, token: string, timeZone: string) =>
  workouts(app).send('get', `/users/me/counts?timeZone=${encodeURIComponent(timeZone)}`, token);

async function wantCounts(
  res: Awaited<ReturnType<typeof counts>>,
  workoutCount: number,
  personalRecords: number,
  streak: number,
) {
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ workouts: workoutCount, personalRecords, streak });
}

/** Logs a finished Session of one Set of exercise at weight kg × reps, and returns its id. */
async function logWorkout(app: TestApp, token: string, exercise: string, weight: number, reps: number) {
  return workouts(app).logWorkout(token, exercise, [weight, 'kg', reps]);
}

/** Backdates a finished Session, which the API stamps with now, to an hour long and finished at finished. */
const finishAt = (sessionId: string, finished: number) =>
  setSessionTimes(sessionId, new Date(finished - HOUR), new Date(finished));

// Runs on a server pinned to now: once inside the Monday 00:00–06:00 UTC
// window, where Chicago is still on Sunday and in UTC's last week, and once
// mid-week, where they're in the same week.
describe.each([
  ['early Monday UTC, still Sunday in Chicago', Date.UTC(2026, 10, 9, 2, 57)],
  ['mid-week', Date.UTC(2026, 10, 4, 12)],
])('ProfileCounts %s', (_name, now) => {
  let app: TestApp;
  let w: ReturnType<typeof workouts>;
  beforeAll(async () => {
    app = await startApp({ now: new Date(now) });
    w = workouts(app);
  });
  afterAll(() => app.close());

  test('a new User has done nothing yet', async () => {
    const { token } = await signUp(app);

    const res = await counts(app, token, 'UTC');

    await wantCounts(res, 0, 0, 0);
  });

  test('counts finished workouts and the Personal records they set', async () => {
    const { token } = await signUp(app);
    // In the order logged, finished 2, 1 and 0 minutes before now. 105 sets
    // an Estimated 1RM record and a rep record at 5 reps.
    await finishAt(await logWorkout(app, token, 'Bench Press', 100, 5), now - 2 * MINUTE);
    await finishAt(await logWorkout(app, token, 'Bench Press', 105, 5), now - MINUTE);
    await finishAt(await logWorkout(app, token, 'Bench Press', 90, 5), now);
    await w.startSession(token); // In progress: not a finished workout.

    await wantCounts(await counts(app, token, 'UTC'), 3, 2, 1);
  });

  test('the Streak counts this week once it has a workout', async () => {
    const { token } = await signUp(app);
    for (const ago of [0, WEEK, 2 * WEEK]) {
      await finishAt(await logWorkout(app, token, 'Back Squat', 100, 5), now - ago);
    }

    await wantCounts(await counts(app, token, 'UTC'), 3, 0, 3);
  });

  test('a week with no workout breaks the Streak', async () => {
    const { token } = await signUp(app);
    for (const ago of [0, 2 * WEEK, 3 * WEEK]) {
      await finishAt(await logWorkout(app, token, 'Back Squat', 100, 5), now - ago);
    }

    await wantCounts(await counts(app, token, 'UTC'), 3, 0, 1);
  });

  test("this week doesn't break the Streak before it's over", async () => {
    const { token } = await signUp(app);
    for (const ago of [WEEK, 2 * WEEK]) {
      await finishAt(await logWorkout(app, token, 'Back Squat', 100, 5), now - ago);
    }

    await wantCounts(await counts(app, token, 'UTC'), 2, 0, 2);
  });

  test('weeks start on Monday where the User is', async () => {
    const { token } = await signUp(app);
    // 00:30 UTC on this week's Monday in UTC, which in Chicago is still the
    // Sunday before, and noon on the Monday two weeks before that. In UTC
    // the week between has no workout; in Chicago the first workout falls
    // in it.
    const utcNow = new Date(now);
    const monday = Date.UTC(
      utcNow.getUTCFullYear(),
      utcNow.getUTCMonth(),
      utcNow.getUTCDate() - ((utcNow.getUTCDay() + 6) % 7),
      0,
      30,
    );
    await finishAt(await logWorkout(app, token, 'Back Squat', 100, 5), monday);
    await finishAt(await logWorkout(app, token, 'Back Squat', 100, 5), monday - 14 * DAY + 11 * HOUR + 30 * MINUTE);

    await wantCounts(await counts(app, token, 'UTC'), 2, 0, 1);
    await wantCounts(await counts(app, token, 'America/Chicago'), 2, 0, 2);
  });

  // Not in counts_test.go: CODING_STANDARDS.md asks for a zone ahead of UTC
  // as well as one behind.
  test('weeks start on Monday where the User is, ahead of UTC too', async () => {
    const { token } = await signUp(app);
    // 23:30 UTC on the Sunday before this week's Monday in UTC, which in Rome
    // is already that Monday, and noon on the Monday two weeks before it. In
    // Rome this week has a workout and last week none; in UTC last week has
    // the first workout.
    const utcNow = new Date(now);
    const monday = Date.UTC(
      utcNow.getUTCFullYear(),
      utcNow.getUTCMonth(),
      utcNow.getUTCDate() - ((utcNow.getUTCDay() + 6) % 7),
    );
    await finishAt(await logWorkout(app, token, 'Back Squat', 100, 5), monday - 30 * MINUTE);
    await finishAt(await logWorkout(app, token, 'Back Squat', 100, 5), monday - 14 * DAY + 12 * HOUR);

    await wantCounts(await counts(app, token, 'UTC'), 2, 0, 2);
    await wantCounts(await counts(app, token, 'Europe/Rome'), 2, 0, 1);
  });

  test('rejects an unknown time zone', async () => {
    const { token } = await signUp(app);

    const res = await counts(app, token, 'Mars/Olympus_Mons');

    expect([res.status, errorCode(res)]).toEqual([400, 'invalid_time_zone']);
  });

  test("counts only the caller's workouts", async () => {
    const mine = (await signUp(app)).token;
    const theirs = (await signUp(app)).token;
    await finishAt(await logWorkout(app, mine, 'Bench Press', 100, 5), now);

    await wantCounts(await counts(app, theirs, 'UTC'), 0, 0, 0);
  });

  test('requires a token', async () => {
    expect((await counts(app, '', 'UTC')).status).toBe(401);
  });
});

// By default the server counts against the real time: a workout finished
// just now is this week's.
describe('ProfileCountsRealClock', () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await startApp();
  });
  afterAll(() => app.close());

  test('counts against the real time', async () => {
    const { token } = await signUp(app);
    await logWorkout(app, token, 'Back Squat', 100, 5);

    await wantCounts(await counts(app, token, 'UTC'), 1, 0, 1);
  });
});
