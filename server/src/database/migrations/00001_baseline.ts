/* eslint-disable @typescript-eslint/no-explicit-any -- a migration runs against the schema as it was then, not today's DB type */
import { type Kysely, sql } from 'kysely';

import { canonicalExercises } from './canonical-exercises';

// The whole schema. Each table is owned by one module (ADR 0001), named in
// the comment above it. A CHECK constraint with no name of its own is called
// as Postgres names it (exercises_check, session_exercises_check1), so the
// schema is the one the migrations squashed into this one built.

const muscles = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'full_body',
];
const equipmentTypes = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'band', 'other'];
const units = ['kg', 'lb'];

/** The values as a list of SQL literals. */
function literals(values: string[]) {
  return sql.join(values.map((v) => sql.lit(v)));
}

/** `column IN (...values)`, for a CHECK constraint. */
function oneOf(column: string, values: string[]) {
  return sql`${sql.ref(column)} IN (${literals(values)})`;
}

/** `column BETWEEN min AND max`, for a CHECK constraint. */
function between(column: string, min: number, max: number) {
  return sql`${sql.ref(column)} BETWEEN ${sql.lit(min)} AND ${sql.lit(max)}`;
}

const uuidv4 = sql`gen_random_uuid()`;
const emptyArray = sql`'{}'`;

export async function up(db: Kysely<any>): Promise<void> {
  // Login identity. Owned by the auth module.
  await db.schema
    .createTable('accounts')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(uuidv4))
    .addColumn('email', 'text', (c) => c.notNull())
    .addColumn('password_hash', 'text', (c) => c.notNull())
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema
    .createIndex('accounts_email_key')
    .unique()
    .on('accounts')
    .expression(sql`lower(email)`)
    .execute();

  // User-facing settings. Owned by the user module. A null unit_preference
  // means the User has not finished onboarding; a null name means they
  // haven't chosen one, and the app shows the part of their email before
  // the @.
  await db.schema
    .createTable('profiles')
    .addColumn('account_id', 'uuid', (c) => c.primaryKey().references('accounts.id').onDelete('cascade'))
    .addColumn('unit_preference', 'text', (c) => c.check(oneOf('unit_preference', units)))
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('name', 'text', (c) => c.check(sql`char_length(name) BETWEEN 1 AND 50`))
    .execute();

  // A User's optional avatar, at most 10 MB, stored like Exercise media
  // (ADR 0003). Without one, the app shows their initials. Owned by the user
  // module.
  await db.schema
    .createTable('profile_avatars')
    .addColumn('account_id', 'uuid', (c) => c.primaryKey().references('profiles.account_id').onDelete('cascade'))
    .addColumn('content_type', 'text', (c) => c.notNull())
    .addColumn('data', 'bytea', (c) => c.notNull())
    .addColumn('updated_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();

  // The exercise library. Owned by the exercise module. Canonical exercises
  // have no owner; a custom exercise belongs to the User who created it and
  // only that User sees it. Secondary muscles come from the same list as the
  // Muscle group and never include it; Instructions are numbered steps, in
  // order. Both may be empty. The API also rejects duplicates and blank or
  // overlong steps.
  await db.schema
    .createTable('exercises')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(uuidv4))
    .addColumn('name', 'text', (c) => c.notNull().check(sql`length(name) BETWEEN 1 AND 100`))
    .addColumn('muscle_group', 'text', (c) => c.notNull().check(oneOf('muscle_group', muscles)))
    .addColumn('equipment_type', 'text', (c) => c.notNull().check(oneOf('equipment_type', equipmentTypes)))
    .addColumn('is_custom', 'boolean', (c) => c.notNull())
    .addColumn('owner_id', 'uuid', (c) => c.references('accounts.id').onDelete('cascade'))
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('secondary_muscles', sql`text[]`, (c) =>
      c
        .notNull()
        .defaultTo(emptyArray)
        .check(sql`secondary_muscles <@ ARRAY[${literals(muscles)}]::text[]`),
    )
    .addColumn('instructions', sql`text[]`, (c) =>
      c
        .notNull()
        .defaultTo(emptyArray)
        .check(sql`cardinality(instructions) <= 20`),
    )
    .addCheckConstraint('exercises_check', sql`is_custom = (owner_id IS NOT NULL)`)
    .addCheckConstraint(
      'exercises_secondary_muscles_exclude_primary',
      sql`NOT (muscle_group = ANY (secondary_muscles))`,
    )
    .execute();
  await db.schema.createIndex('exercises_owner_id_idx').on('exercises').column('owner_id').execute();
  await db.schema
    .createIndex('exercises_canonical_name_key')
    .unique()
    .on('exercises')
    .expression(sql`lower(name)`)
    .where(sql.ref('owner_id'), 'is', null)
    .execute();

  // An exercise's optional static image and animated (GIF) demo, one of
  // each. Owned by the exercise module.
  await db.schema
    .createTable('exercise_media')
    .addColumn('exercise_id', 'uuid', (c) => c.notNull().references('exercises.id').onDelete('cascade'))
    .addColumn('kind', 'text', (c) => c.notNull().check(oneOf('kind', ['image', 'animated_demo'])))
    .addColumn('content_type', 'text', (c) => c.notNull())
    .addColumn('data', 'bytea', (c) => c.notNull())
    .addColumn('updated_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('exercise_media_pkey', ['exercise_id', 'kind'])
    .execute();

  // Programs, their weeks, the Routines in each week and the Exercise slots
  // of each Routine. Owned by the program module. v1 shows no Programs or
  // weeks: each User has one default Program, made with their first Routine,
  // holding a single week that every Routine goes in.
  await db.schema
    .createTable('programs')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(uuidv4))
    .addColumn('account_id', 'uuid', (c) => c.notNull().references('accounts.id').onDelete('cascade'))
    .addColumn('name', 'text', (c) => c.notNull().check(sql`length(name) BETWEEN 1 AND 100`))
    .addColumn('is_default', 'boolean', (c) => c.notNull().defaultTo(false))
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema
    .createIndex('programs_one_default_key')
    .unique()
    .on('programs')
    .column('account_id')
    .where(sql<boolean>`is_default`)
    .execute();

  await db.schema
    .createTable('program_weeks')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(uuidv4))
    .addColumn('program_id', 'uuid', (c) => c.notNull().references('programs.id').onDelete('cascade'))
    .addColumn('position', 'integer', (c) => c.notNull().check(sql`position >= 1`))
    .addUniqueConstraint('program_weeks_program_id_position_key', ['program_id', 'position'])
    .execute();

  await db.schema
    .createTable('routines')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(uuidv4))
    .addColumn('week_id', 'uuid', (c) => c.notNull().references('program_weeks.id').onDelete('cascade'))
    .addColumn('name', 'text', (c) => c.notNull().check(sql`length(name) BETWEEN 1 AND 100`))
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema.createIndex('routines_week_id_idx').on('routines').column('week_id').execute();

  // One planned Exercise of a Routine, in position order. Slots sharing a
  // superset_group are a planned Superset. substitute_ids are its
  // Substitutes: the Exercises, in order, the User can swap its own for; the
  // program module checks each is one the User may see. Editing a Routine
  // replaces its slots.
  await db.schema
    .createTable('exercise_slots')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(uuidv4))
    .addColumn('routine_id', 'uuid', (c) => c.notNull().references('routines.id').onDelete('cascade'))
    .addColumn('position', 'integer', (c) => c.notNull().check(sql`position >= 1`))
    .addColumn('exercise_id', 'uuid', (c) => c.notNull().references('exercises.id'))
    .addColumn('target_sets', 'integer', (c) => c.notNull().check(between('target_sets', 1, 20)))
    .addColumn('target_reps', 'integer', (c) => c.notNull().check(between('target_reps', 1, 1000)))
    .addColumn('target_weight', 'numeric(7, 2)', (c) => c.notNull().check(sql`target_weight >= 0`))
    .addColumn('target_weight_unit', 'text', (c) => c.notNull().check(oneOf('target_weight_unit', units)))
    .addColumn('rest_seconds', 'integer', (c) => c.check(between('rest_seconds', 1, 3600)))
    .addColumn('note', 'text', (c) =>
      c
        .notNull()
        .defaultTo('')
        .check(sql`length(note) <= 500`),
    )
    .addColumn('superset_group', 'integer', (c) => c.check(sql`superset_group >= 1`))
    .addColumn('substitute_ids', sql`uuid[]`, (c) =>
      c
        .notNull()
        .defaultTo(emptyArray)
        .check(sql`cardinality(substitute_ids) <= 10`),
    )
    .addUniqueConstraint('exercise_slots_routine_id_position_key', ['routine_id', 'position'])
    .execute();

  // Logged workouts. Owned by the workout module. A Session is in progress
  // while finished_at is null; a User has at most one in progress.
  // routine_id is the Routine it was started from, null for a freeform
  // Session or once the Routine is deleted. given_name is set when the
  // Session starts: its Routine's name, or for a freeform Session the weekday
  // and part of the day it started where the User was ("Thursday's Morning
  // Workout"). name is what the User renamed it to, null until they do; the
  // Session is called name if set, else given_name. Neither changes when a
  // Routine is renamed.
  await db.schema
    .createTable('workout_sessions')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(uuidv4))
    .addColumn('account_id', 'uuid', (c) => c.notNull().references('accounts.id').onDelete('cascade'))
    .addColumn('routine_id', 'uuid', (c) => c.references('routines.id').onDelete('set null'))
    .addColumn('started_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('finished_at', 'timestamptz')
    .addColumn('given_name', 'text', (c) => c.notNull().check(sql`char_length(given_name) BETWEEN 1 AND 60`))
    .addColumn('name', 'text', (c) => c.check(sql`char_length(name) BETWEEN 1 AND 60`))
    .addCheckConstraint('workout_sessions_check', sql`finished_at IS NULL OR finished_at >= started_at`)
    .execute();
  await db.schema
    .createIndex('workout_sessions_one_in_progress_key')
    .unique()
    .on('workout_sessions')
    .column('account_id')
    .where(sql.ref('finished_at'), 'is', null)
    .execute();
  await db.schema
    .createIndex('workout_sessions_history_idx')
    .on('workout_sessions')
    .columns(['account_id', 'finished_at desc'])
    .where(sql.ref('finished_at'), 'is not', null)
    .execute();

  // An Exercise added to a Session, in the order it was added. Owned by the
  // workout module. A Superset is two or more Session exercises of one
  // Session sharing a superset_id, done back to back with rest only after
  // the last; it has no table of its own.
  //
  // A Session exercise started from an Exercise slot keeps a copy of the
  // slot's Target, so editing the Routine later doesn't change the Session,
  // and of what it planned: planned_exercise_id is the slot's Exercise and
  // substitute_ids its Substitutes. exercise_id is the one being done now,
  // which a swap changes to the planned one or a Substitute. The Target and
  // planned_exercise_id are null for an exercise added during the Session,
  // which can't be swapped.
  await db.schema
    .createTable('session_exercises')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(uuidv4))
    .addColumn('session_id', 'uuid', (c) => c.notNull().references('workout_sessions.id').onDelete('cascade'))
    .addColumn('exercise_id', 'uuid', (c) => c.notNull().references('exercises.id'))
    .addColumn('note', 'text', (c) =>
      c
        .notNull()
        .defaultTo('')
        .check(sql`length(note) <= 500`),
    )
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`clock_timestamp()`))
    .addColumn('superset_id', 'uuid')
    .addColumn('target_sets', 'integer', (c) => c.check(between('target_sets', 1, 20)))
    .addColumn('target_reps', 'integer', (c) => c.check(between('target_reps', 1, 1000)))
    .addColumn('target_weight', 'numeric(7, 2)', (c) => c.check(sql`target_weight >= 0`))
    .addColumn('target_weight_unit', 'text', (c) => c.check(oneOf('target_weight_unit', units)))
    .addColumn('target_rest_seconds', 'integer', (c) => c.check(between('target_rest_seconds', 1, 3600)))
    .addColumn('target_note', 'text', (c) => c.check(sql`length(target_note) <= 500`))
    .addColumn('planned_exercise_id', 'uuid', (c) => c.references('exercises.id'))
    .addColumn('substitute_ids', sql`uuid[]`, (c) => c.notNull().defaultTo(emptyArray))
    .addCheckConstraint(
      'session_exercises_check',
      sql`num_nulls(target_sets, target_reps, target_weight, target_weight_unit, target_note) IN (0, 5)`,
    )
    .addCheckConstraint('session_exercises_check1', sql`target_rest_seconds IS NULL OR target_sets IS NOT NULL`)
    .execute();
  await db.schema
    .createIndex('session_exercises_session_id_idx')
    .on('session_exercises')
    .columns(['session_id', 'created_at'])
    .execute();
  await db.schema
    .createIndex('session_exercises_superset_id_idx')
    .on('session_exercises')
    .columns(['session_id', 'superset_id'])
    .where(sql.ref('superset_id'), 'is not', null)
    .execute();

  // A Set logged for a Session exercise. Owned by the workout module. The
  // weight keeps the unit it was logged in. rpe is optional, from 1 to 10 in
  // half steps. superset_id is the Superset the Set's exercise was in when it
  // was logged, kept if it's ungrouped later. exercise_id is the Exercise
  // actually done, which a swap can make differ from its Session exercise's
  // planned one. A Set is a normal working Set unless marked a warm-up, a
  // failure Set or a drop Set; warm-ups count toward no Volume, Best,
  // Personal record or Record tier.
  await db.schema
    .createTable('session_sets')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(uuidv4))
    .addColumn('session_exercise_id', 'uuid', (c) => c.notNull().references('session_exercises.id').onDelete('cascade'))
    .addColumn('weight', 'numeric(7, 2)', (c) => c.notNull().check(sql`weight >= 0`))
    .addColumn('weight_unit', 'text', (c) => c.notNull().check(oneOf('weight_unit', units)))
    .addColumn('reps', 'integer', (c) => c.notNull().check(between('reps', 1, 1000)))
    .addColumn('note', 'text', (c) =>
      c
        .notNull()
        .defaultTo('')
        .check(sql`length(note) <= 500`),
    )
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`clock_timestamp()`))
    .addColumn('rpe', 'numeric(3, 1)', (c) => c.check(sql`rpe BETWEEN 1 AND 10 AND rpe * 2 = trunc(rpe * 2)`))
    .addColumn('superset_id', 'uuid')
    .addColumn('exercise_id', 'uuid', (c) => c.notNull().references('exercises.id'))
    .addColumn('set_type', 'text', (c) =>
      c
        .notNull()
        .defaultTo('normal')
        .check(oneOf('set_type', ['normal', 'warmup', 'failure', 'drop'])),
    )
    .execute();
  await db.schema
    .createIndex('session_sets_session_exercise_id_idx')
    .on('session_sets')
    .columns(['session_exercise_id', 'created_at'])
    .execute();

  // What a User adds to a finished Session's Post. Owned by the feed module.
  // A Post shares its Session's id and exists as soon as the Session is
  // finished; a row here appears only once the User first sets a caption or
  // a Progress photo, so a finished Session with no row is a Post with
  // neither (ADR 0008). account_id is the Post's owner, kept so the feed can
  // list a User's Posts without reading the workout module's tables.
  await db.schema
    .createTable('posts')
    .addColumn('session_id', 'uuid', (c) => c.primaryKey().references('workout_sessions.id').onDelete('cascade'))
    .addColumn('account_id', 'uuid', (c) => c.notNull().references('accounts.id').onDelete('cascade'))
    .addColumn('caption', 'text', (c) =>
      c
        .notNull()
        .defaultTo('')
        .check(sql`char_length(caption) <= 2200`),
    )
    .execute();
  await db.schema.createIndex('posts_account_id_idx').on('posts').column('account_id').execute();

  // A Post's optional Progress photo, at most 10 MB, stored like Exercise
  // media (ADR 0003). Owned by the feed module.
  await db.schema
    .createTable('post_photos')
    .addColumn('session_id', 'uuid', (c) => c.primaryKey().references('posts.session_id').onDelete('cascade'))
    .addColumn('content_type', 'text', (c) => c.notNull())
    .addColumn('data', 'bytea', (c) => c.notNull())
    .addColumn('updated_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();

  // The migration builds the whole schema, so it seeds the exercise module's table.
  await db
    // eslint-disable-next-line fitness/own-tables
    .insertInto('exercises')
    .values(
      canonicalExercises.map((e) => ({
        name: e.name,
        muscle_group: e.muscleGroup,
        equipment_type: e.equipmentType,
        is_custom: false,
        secondary_muscles: sql`${sql.val(e.secondaryMuscles)}::text[]`,
        instructions: sql`${sql.val(e.instructions)}::text[]`,
      })),
    )
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  for (const table of [
    'post_photos',
    'posts',
    'session_sets',
    'session_exercises',
    'workout_sessions',
    'exercise_slots',
    'routines',
    'program_weeks',
    'programs',
    'exercise_media',
    'exercises',
    'profile_avatars',
    'profiles',
    'accounts',
  ]) {
    await db.schema.dropTable(table).execute();
  }
}
