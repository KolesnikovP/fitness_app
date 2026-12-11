import { givenName } from '../src/workout/name';
import { errorCode, signUp } from './support/accounts';
import { send } from './support/http';
import { startApp, type TestApp } from './support/app';
import { profileCounts as counts, setSessionTimes, workouts } from './support/workouts';

const HOUR = 3_600_000;

const start = (app: TestApp, token: string, body?: object) => send(app, 'post', '/workouts/sessions', token, body);

/**
 * A freeform Session's name, started at startedAt, in timeZone. The GivenName
 * table in workout-name.e2e-spec.ts checks these names against literals; the
 * tests here check which time zone the server names a Session in.
 */
const nameIn = (startedAt: string, timeZone: string) => givenName('', Date.parse(startedAt), timeZone);

describe('a time zone that is not an IANA name', () => {
  let app: TestApp;
  beforeAll(async () => {
    app = await startApp();
  });
  afterAll(() => app.close());

  // "Local" was the server's own zone, and an offset isn't a zone's name.
  const notNames = ['Local', 'local', '', 'Mars/Olympus_Mons', '+05:00'];

  test.each(notNames)('%j is refused when starting a Session', async (timeZone) => {
    const { token } = await signUp(app);

    const res = await start(app, token, { timeZone });

    expect([res.status, errorCode(res)]).toEqual([400, 'validation_failed']);
  });

  test.each(notNames)('%j is refused when reading Profile counts', async (timeZone) => {
    const { token } = await signUp(app);

    const res = await counts(app, token, timeZone);

    expect([res.status, errorCode(res)]).toEqual([400, 'validation_failed']);
  });
});

// The server runs in Los Angeles, UTC-8 in November, so its own zone and UTC
// disagree about the day and the week.
describe('wall clocks on a server in Los Angeles', () => {
  // Monday 2026-11-09 02:57 UTC, which in Los Angeles is still Sunday.
  const mondayUtc = Date.UTC(2026, 10, 9, 2, 57);

  let serverZone: string | undefined;
  beforeAll(() => {
    serverZone = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
  });
  afterAll(() => {
    if (serverZone === undefined) delete process.env.TZ;
    else process.env.TZ = serverZone;
  });

  // Sessions are stamped by the database's clock, which can't be pinned, so
  // each name is checked against when the Session says it started. Los
  // Angeles is 7 or 8 hours behind UTC: at any time of day, its weekday or
  // part of the day differs from UTC's, so a name in the server's own zone
  // can't pass for one in UTC.
  describe('workout names', () => {
    let app: TestApp;
    beforeAll(async () => {
      app = await startApp();
    });
    afterAll(() => app.close());

    test('a User with no time zone gets a name in UTC', async () => {
      for (const body of [undefined, {}, { timeZone: null }]) {
        const { token } = await signUp(app);

        const res = await start(app, token, body);

        expect([res.status, res.body.name]).toEqual([201, nameIn(res.body.startedAt, 'UTC')]);
        expect(res.body.name).not.toBe(nameIn(res.body.startedAt, 'America/Los_Angeles'));
      }
    });

    // One zone ahead of UTC and one behind it.
    test.each(['Asia/Tokyo', 'Pacific/Pago_Pago'])('a User in %s gets a name in it', async (timeZone) => {
      const { token } = await signUp(app);

      const res = await start(app, token, { timeZone });

      expect([res.status, res.body.name]).toEqual([201, nameIn(res.body.startedAt, timeZone)]);
    });
  });

  describe('Streaks', () => {
    let app: TestApp;
    beforeAll(async () => {
      app = await startApp({ now: new Date(mondayUtc) });
    });
    afterAll(() => app.close());

    /**
     * A User with two workouts: Sunday 2026-11-01 12:00 UTC and Monday
     * 2026-11-09 01:00 UTC. In UTC they fall in the weeks of 26 October and 9
     * November, a week apart, so the Streak is 1. In Los Angeles, behind
     * UTC (04:00 on the 1st, 17:00 on the 8th), and in Kiritimati, ahead of
     * it (02:00 on Monday the 2nd, 15:00 on the 9th), they fall in two weeks
     * in a row, the second of them now's, so it's 2.
     */
    async function userWithTwoWorkouts() {
      const { token } = await signUp(app);
      const w = workouts(app);
      for (const finished of [Date.UTC(2026, 10, 1, 12), Date.UTC(2026, 10, 9, 1)]) {
        const id = await w.logWorkout(token, 'Bench Press', [100, 'kg', 5]);
        await setSessionTimes(id, new Date(finished - HOUR), new Date(finished));
      }
      return token;
    }

    test('a User with no time zone gets a Streak in UTC', async () => {
      const token = await userWithTwoWorkouts();

      const res = await counts(app, token);

      expect([res.status, res.body.streak]).toEqual([200, 1]);
    });

    test('a User with a time zone gets a Streak in it', async () => {
      const token = await userWithTwoWorkouts();

      expect((await counts(app, token, 'America/Los_Angeles')).body.streak).toBe(2);
      expect((await counts(app, token, 'Pacific/Kiritimati')).body.streak).toBe(2);
      expect((await counts(app, token, 'UTC')).body.streak).toBe(1);
    });
  });
});
