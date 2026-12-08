/* eslint-disable @typescript-eslint/no-explicit-any -- a migration runs against the schema as it was then, not today's DB type */
import { type Kysely, sql } from 'kysely';

// Ported verbatim from backend/migrations/00003_exercise_glossary_names.sql.

const UP = `
-- Rename to the domain glossary's terms: "equipment type" and "animated demo".
ALTER TABLE exercises RENAME COLUMN equipment TO equipment_type;

ALTER TABLE exercise_media DROP CONSTRAINT exercise_media_kind_check;
UPDATE exercise_media SET kind = 'animated_demo' WHERE kind = 'animation';
ALTER TABLE exercise_media ADD CONSTRAINT exercise_media_kind_check CHECK (kind IN ('image', 'animated_demo'));
`;

const DOWN = `
ALTER TABLE exercise_media DROP CONSTRAINT exercise_media_kind_check;
UPDATE exercise_media SET kind = 'animation' WHERE kind = 'animated_demo';
ALTER TABLE exercise_media ADD CONSTRAINT exercise_media_kind_check CHECK (kind IN ('image', 'animation'));

ALTER TABLE exercises RENAME COLUMN equipment_type TO equipment;
`;

export async function up(db: Kysely<any>): Promise<void> {
  await sql.raw(UP).execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql.raw(DOWN).execute(db);
}
