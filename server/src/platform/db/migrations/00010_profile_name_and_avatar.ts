/* eslint-disable @typescript-eslint/no-explicit-any -- a migration runs against the schema as it was then, not today's DB type */
import { type Kysely, sql } from 'kysely';

// Ported verbatim from backend/migrations/00010_profile_name_and_avatar.sql.

const UP = `
-- A User's name, owned by the user module: null until they choose one, and
-- then shown in place of the part of their email before the @.
ALTER TABLE profiles
    ADD COLUMN name text CHECK (char_length(name) BETWEEN 1 AND 50);

-- A User's optional avatar, at most 10 MB, stored like Exercise media
-- (ADR 0003). Without one, the app shows their initials.
CREATE TABLE profile_avatars (
    account_id   uuid PRIMARY KEY REFERENCES profiles (account_id) ON DELETE CASCADE,
    content_type text NOT NULL,
    data         bytea NOT NULL,
    updated_at   timestamptz NOT NULL DEFAULT now()
);
`;

const DOWN = `
DROP TABLE profile_avatars;
ALTER TABLE profiles DROP COLUMN name;
`;

export async function up(db: Kysely<any>): Promise<void> {
  await sql.raw(UP).execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql.raw(DOWN).execute(db);
}
