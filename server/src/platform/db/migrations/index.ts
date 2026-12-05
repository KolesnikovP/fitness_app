import type { Migration } from 'kysely/migration';

import * as m00001_accounts from './00001_accounts';
import * as m00002_exercises from './00002_exercises';
import * as m00003_exercise_glossary_names from './00003_exercise_glossary_names';
import * as m00004_workout_sessions from './00004_workout_sessions';
import * as m00005_rpe_and_supersets from './00005_rpe_and_supersets';
import * as m00006_programs from './00006_programs';
import * as m00007_substitutes from './00007_substitutes';
import * as m00008_posts from './00008_posts';
import * as m00009_session_names from './00009_session_names';
import * as m00010_profile_name_and_avatar from './00010_profile_name_and_avatar';
import * as m00011_secondary_muscles_and_instructions from './00011_secondary_muscles_and_instructions';
import * as m00012_set_types from './00012_set_types';

// Every migration, by name. Kysely applies them in name order.
export const migrations: Record<string, Migration> = {
  '00001_accounts': m00001_accounts,
  '00002_exercises': m00002_exercises,
  '00003_exercise_glossary_names': m00003_exercise_glossary_names,
  '00004_workout_sessions': m00004_workout_sessions,
  '00005_rpe_and_supersets': m00005_rpe_and_supersets,
  '00006_programs': m00006_programs,
  '00007_substitutes': m00007_substitutes,
  '00008_posts': m00008_posts,
  '00009_session_names': m00009_session_names,
  '00010_profile_name_and_avatar': m00010_profile_name_and_avatar,
  '00011_secondary_muscles_and_instructions': m00011_secondary_muscles_and_instructions,
  '00012_set_types': m00012_set_types,
};
