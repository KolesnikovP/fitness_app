import { Injectable } from '@nestjs/common';
import {
  type CreateExercise,
  type EquipmentType,
  type Exercise,
  equipmentTypeSchema,
  type MuscleGroup,
  muscleGroupSchema,
} from '@fitness/contracts';
import { sql } from 'kysely';

import { unauthorized } from '../auth/auth.guard';
import { type Database, InjectDatabase } from '../platform/db/database';
import { ApiError } from '../platform/http/api-error';
import { mediaType, type MediaType } from '../platform/http/upload';
import { trimSpace } from '../platform/http/trim-space';
import { parseUuid } from '../platform/http/uuid';
import type { Exercises } from './exercises';

const MUSCLE_GROUPS: readonly string[] = muscleGroupSchema.options;
const EQUIPMENT_TYPES: readonly string[] = equipmentTypeSchema.options;

function invalidMuscleGroup(): ApiError {
  return new ApiError(400, 'invalid_muscle_group', `muscleGroup must be one of: ${MUSCLE_GROUPS.join(', ')}.`);
}

function invalidEquipmentType(): ApiError {
  return new ApiError(400, 'invalid_equipment_type', `equipment type must be one of: ${EQUIPMENT_TYPES.join(', ')}.`);
}

const isMuscleGroup = (v: string): v is MuscleGroup => MUSCLE_GROUPS.includes(v);
const isEquipmentType = (v: string): v is EquipmentType => EQUIPMENT_TYPES.includes(v);

function invalidSecondaryMuscles(): ApiError {
  return new ApiError(
    400,
    'invalid_secondary_muscles',
    `secondaryMuscles must be distinct values from: ${MUSCLE_GROUPS.join(', ')}, not including muscleGroup.`,
  );
}

function exerciseNotFound(): ApiError {
  return new ApiError(404, 'exercise_not_found', 'Exercise not found.');
}

/** The most characters an Exercise's name has. */
const MAX_NAME_CHARS = 100;
/** The most steps its Instructions have; the instructions column allows no more. */
const MAX_STEPS = 20;
/** The most characters a step has. */
const MAX_STEP_CHARS = 500;

/** Counted in characters (code points), as Go and Postgres count them. */
const charCount = (s: string) => [...s].length;

/** Whether list holds distinct Muscle groups, none of them primary. */
function validSecondaryMuscles(list: string[], primary: string): boolean {
  return list.every((m, i) => m !== primary && isMuscleGroup(m) && list.indexOf(m) === i);
}

/** Each step trimmed, or undefined if there are too many, or any is blank or too long. */
function cleanInstructions(steps: string[]): string[] | undefined {
  if (steps.length > MAX_STEPS) return undefined;
  const out = steps.map(trimSpace);
  return out.every((step) => step !== '' && charCount(step) <= MAX_STEP_CHARS) ? out : undefined;
}

/** Postgres's foreign_key_violation. */
const isForeignKeyViolation = (err: unknown) => (err as { code?: unknown } | null)?.code === '23503';

/** The filters of GET /exercises, each as Go read it: the first value, or "" when absent. */
export interface ListFilters {
  q: string;
  muscleGroup: string;
  equipmentType: string;
}

/** Makes a search term match literally inside an ILIKE pattern. */
function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Owns exercises and exercise_media: the Canonical library every User sees,
 * plus each User's own Custom exercises and their media. Ported from
 * backend/internal/exercise.
 */
@Injectable()
export class ExerciseService implements Exercises {
  constructor(@InjectDatabase() private readonly db: Database) {}

  async exerciseNames(callerId: string, ids: string[]): Promise<Map<string, string>> {
    return new Map((await this.namesAndMuscleGroups(callerId, ids)).map((row) => [row.id, row.name]));
  }

  async exerciseMuscleGroups(callerId: string, ids: string[]): Promise<Map<string, MuscleGroup>> {
    return new Map(
      (await this.namesAndMuscleGroups(callerId, ids)).map((row) => [
        row.id,
        muscleGroupSchema.parse(row.muscle_group),
      ]),
    );
  }

  /** The names and Muscle groups of those ids the caller may see. */
  private namesAndMuscleGroups(callerId: string, ids: string[]) {
    return this.db
      .selectFrom('exercises as e')
      .select(['e.id', 'e.name', 'e.muscle_group'])
      .where((eb) => eb('e.id', '=', eb.fn.any(eb.val(ids))))
      .where(visibleTo(callerId))
      .execute();
  }

  /** Canonical exercises plus the caller's own Custom ones, filtered and sorted by name. */
  async list(callerId: string, filters: ListFilters): Promise<Exercise[]> {
    const q = trimSpace(filters.q);
    if (filters.muscleGroup !== '' && !isMuscleGroup(filters.muscleGroup)) throw invalidMuscleGroup();
    if (filters.equipmentType !== '' && !isEquipmentType(filters.equipmentType)) throw invalidEquipmentType();

    let query = this.selectVisible(callerId);
    if (q !== '') query = query.where('e.name', 'ilike', `%${escapeLike(q)}%`);
    if (filters.muscleGroup !== '') query = query.where('e.muscle_group', '=', filters.muscleGroup);
    if (filters.equipmentType !== '') query = query.where('e.equipment_type', '=', filters.equipmentType);
    // lower(name) under the C collation keeps the order stable across database locales.
    const rows = await query
      .orderBy(sql`lower(e.name) collate "C"`)
      .orderBy('e.id')
      .execute();
    return rows.map(toExercise);
  }

  /** The exercise id names, if the caller may see it: else exercise_not_found, as for one that doesn't exist. */
  async get(callerId: string, id: string): Promise<Exercise> {
    const uuid = parseUuid(id);
    if (uuid === undefined) throw exerciseNotFound();
    const row = await this.selectVisible(callerId).where('e.id', '=', uuid).executeTakeFirst();
    if (!row) throw exerciseNotFound();
    return toExercise(row);
  }

  /** Creates a Custom exercise owned by the caller. A null or missing field, or list item, reads as empty, as in Go. */
  async create(callerId: string, body: CreateExercise): Promise<Exercise> {
    const name = trimSpace(body.name ?? '');
    if (name === '' || charCount(name) > MAX_NAME_CHARS) {
      throw new ApiError(400, 'invalid_name', `Name must be 1 to ${MAX_NAME_CHARS} characters.`);
    }
    const muscleGroup = body.muscleGroup ?? '';
    if (!isMuscleGroup(muscleGroup)) throw invalidMuscleGroup();
    const secondaryMuscles = (body.secondaryMuscles ?? []).map((m) => m ?? '');
    if (!validSecondaryMuscles(secondaryMuscles, muscleGroup)) throw invalidSecondaryMuscles();
    const equipmentType = body.equipmentType ?? '';
    if (!isEquipmentType(equipmentType)) throw invalidEquipmentType();
    const instructions = cleanInstructions((body.instructions ?? []).map((step) => step ?? ''));
    if (!instructions) {
      throw new ApiError(
        400,
        'invalid_instructions',
        `instructions must be at most ${MAX_STEPS} steps, each 1 to ${MAX_STEP_CHARS} characters.`,
      );
    }

    let row;
    try {
      row = await this.db
        .insertInto('exercises')
        .values({
          name,
          muscle_group: muscleGroup,
          equipment_type: equipmentType,
          secondary_muscles: secondaryMuscles,
          instructions,
          is_custom: true,
          owner_id: callerId,
        })
        .returning(['id', 'name', 'muscle_group', 'equipment_type', 'secondary_muscles', 'instructions', 'is_custom'])
        .executeTakeFirstOrThrow();
    } catch (err) {
      // The token is valid but its account is gone.
      if (isForeignKeyViolation(err)) throw unauthorized();
      throw err;
    }
    // A new exercise has no media yet.
    return toExercise({ ...row, image_updated_at: null, animated_demo_updated_at: null });
  }

  /**
   * Sets the static image or the animated demo of the caller's own Custom
   * exercise from the file readFile reads, replacing any earlier one of the
   * same kind, and returns the exercise. A GIF is the animated demo;
   * anything else is the static image. As in Go, the exercise is checked
   * before the file is read.
   */
  async setMedia(callerId: string, id: string, readFile: () => Promise<Buffer>): Promise<Exercise> {
    const exercise = await this.get(callerId, id);
    // A visible Custom exercise is always the caller's own.
    if (!exercise.isCustom) {
      throw new ApiError(403, 'exercise_not_editable', 'Only your own custom exercises can be changed.');
    }
    const data = await readFile();
    const contentType = mediaType(data);
    if (contentType === undefined) {
      throw new ApiError(415, 'unsupported_media_type', 'Upload a PNG, JPEG, WebP or GIF image.');
    }

    await this.db
      .insertInto('exercise_media')
      .values({ exercise_id: exercise.id, kind: mediaKind(contentType), content_type: contentType, data })
      .onConflict((oc) =>
        oc.columns(['exercise_id', 'kind']).doUpdateSet({
          content_type: (eb) => eb.ref('excluded.content_type'),
          data: (eb) => eb.ref('excluded.data'),
          // The database's now(), as in Go. It also makes the media's new URL.
          updated_at: sql`now()`,
        }),
      )
      .execute();
    return this.get(callerId, id);
  }

  /** The kind of media of an exercise the caller may see. */
  async media(callerId: string, id: string, kind: MediaKind): Promise<Media> {
    const exercise = await this.get(callerId, id);
    const media = await this.db
      .selectFrom('exercise_media')
      .select(['content_type', 'data'])
      .where('exercise_id', '=', exercise.id)
      .where('kind', '=', kind)
      .executeTakeFirst();
    if (!media) throw new ApiError(404, 'media_not_found', 'This exercise has no such media.');
    // Only mediaType() writes content_type.
    return { contentType: media.content_type as MediaType, data: media.data };
  }

  /** Exercises the caller may see, with when each kind of media was last set (null without one). */
  private selectVisible(callerId: string) {
    return (
      this.db
        .selectFrom('exercises as e')
        .leftJoin('exercise_media as img', (join) =>
          join.onRef('img.exercise_id', '=', 'e.id').on('img.kind', '=', 'image'),
        )
        .leftJoin('exercise_media as anim', (join) =>
          join.onRef('anim.exercise_id', '=', 'e.id').on('anim.kind', '=', 'animated_demo'),
        )
        .select([
          'e.id',
          'e.name',
          'e.muscle_group',
          'e.equipment_type',
          'e.is_custom',
          'e.secondary_muscles',
          'e.instructions',
          'img.updated_at as image_updated_at',
          'anim.updated_at as animated_demo_updated_at',
        ])
        // Canonical, or one of the caller's own.
        .where((eb) => eb.or([eb('e.owner_id', 'is', null), eb('e.owner_id', '=', callerId)]))
    );
  }
}

interface ExerciseRow {
  id: string;
  name: string;
  muscle_group: string;
  equipment_type: string;
  is_custom: boolean;
  secondary_muscles: string[];
  instructions: string[];
  image_updated_at: Date | null;
  animated_demo_updated_at: Date | null;
}

/**
 * Canonical, or one of the caller's own: the rule for every exercise a User
 * may see, on a query that names exercises as e.
 */
const visibleTo = (callerId: string) => sql<boolean>`(e.owner_id is null or e.owner_id = ${callerId})`;

const muscleGroupsSchema = muscleGroupSchema.array();

function toExercise(row: ExerciseRow): Exercise {
  return {
    id: row.id,
    name: row.name,
    // The table's CHECK constraints hold these to the schemas' values.
    muscleGroup: muscleGroupSchema.parse(row.muscle_group),
    secondaryMuscles: muscleGroupsSchema.parse(row.secondary_muscles),
    equipmentType: equipmentTypeSchema.parse(row.equipment_type),
    instructions: row.instructions,
    isCustom: row.is_custom,
    imageUrl: mediaUrl(row.id, 'image', row.image_updated_at),
    animatedDemoUrl: mediaUrl(row.id, 'animated_demo', row.animated_demo_updated_at),
  };
}

/** The two slots an Exercise has for media. */
export type MediaKind = 'image' | 'animated_demo';

/** An Exercise's image or animated demo, as uploaded. */
export interface Media {
  contentType: MediaType;
  data: Buffer;
}

/** A GIF is the animated demo; everything else is the static image. */
const mediaKind = (contentType: MediaType): MediaKind => (contentType === 'image/gif' ? 'animated_demo' : 'image');

/**
 * A media URL carries the upload time, so replaced media gets a new URL and
 * clients don't show a cached copy of the old one.
 */
function mediaUrl(id: string, kind: MediaKind, updatedAt: Date | null): string | null {
  return updatedAt ? `/exercises/${id}/${kind}?v=${updatedAt.getTime()}` : null;
}
