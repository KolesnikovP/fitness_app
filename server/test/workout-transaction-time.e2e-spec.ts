// A Session is named from the time its transaction started, the time it is
// stamped with: the name must never be from a later part of the day than
// startedAt, so the time is cut, not rounded, to the millisecond.
import { sql } from 'kysely';

import { connect, type Database } from '../src/database/database';
import { transactionTime } from '../src/workout/queries';
import { TEST_DATABASE_URL } from './support/database';

let db: Database;
beforeAll(() => {
  db = connect(TEST_DATABASE_URL);
});
afterAll(() => db.destroy());

test("transactionTime is now()'s millisecond, never the next one", async () => {
  for (let i = 0; i < 20; i++) {
    await db.transaction().execute(async (trx) => {
      const time = await transactionTime(trx);
      const { rows } = await sql<{
        micros: string;
      }>`SELECT (extract(epoch from now()) * 1000000)::bigint::text AS micros`.execute(trx);
      expect(time.getTime()).toBe(Number(BigInt(rows[0].micros) / 1000n));
    });
  }
});
