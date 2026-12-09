import type { Migration } from 'kysely/migration';

import * as m00001_baseline from './00001_baseline';

// Every migration, by name. Kysely applies them in name order.
export const migrations: Record<string, Migration> = {
  '00001_baseline': m00001_baseline,
};
