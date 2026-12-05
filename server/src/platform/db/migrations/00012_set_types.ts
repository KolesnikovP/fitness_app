/* eslint-disable @typescript-eslint/no-explicit-any -- a migration runs against the schema as it was then, not today's DB type */
import { type Kysely, sql } from 'kysely';

// Ported verbatim from backend/migrations/00012_set_types.sql.

export async function up(db: Kysely<any>): Promise<void> {
  await sql.raw(`
-- A Set's type: a normal working Set unless marked a warm-up, a failure Set
-- or a drop Set. Warm-ups count toward no Volume, Best, Personal record or
-- Record tier.
ALTER TABLE session_sets
    ADD COLUMN set_type text NOT NULL DEFAULT 'normal'
        CHECK (set_type IN ('normal', 'warmup', 'failure', 'drop'));
`).execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql.raw(`
ALTER TABLE session_sets DROP COLUMN set_type;
`).execute(db);
}
