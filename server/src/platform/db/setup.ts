import { Kysely, PostgresDialect } from 'kysely';
import { Migrator } from 'kysely/migration';
import { Client, Pool } from 'pg';

import { migrations } from './migrations';
import type { DB } from './schema';

export type Database = Kysely<DB>;

export function connect(url: string): Database {
  return new Kysely<DB>({
    dialect: new PostgresDialect({ pool: new Pool({ connectionString: url }) }),
  });
}

/**
 * Applies every pending migration. Kysely holds a Postgres advisory lock
 * while it migrates, so two processes (test workers, say) never migrate at
 * once.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any Kysely, whatever its DB type
export async function migrate(db: Kysely<any>): Promise<void> {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => migrations } });
  const { error, results } = await migrator.migrateToLatest();
  const failed = results?.find((r) => r.status === 'Error');
  if (error || failed) {
    throw new Error(`apply migrations: ${failed ? `${failed.migrationName}: ` : ''}${String(error)}`, {
      cause: error,
    });
  }
}

/**
 * Creates the database url names if it doesn't exist yet, then migrates it.
 * For dev and test only: the API itself never creates its database.
 */
export async function createAndMigrate(url: string): Promise<void> {
  await createDatabaseIfMissing(url);
  const db = connect(url);
  try {
    await migrate(db);
  } finally {
    await db.destroy();
  }
}

/** Creates the database, connecting to the server's `postgres` database to do it. */
async function createDatabaseIfMissing(url: string): Promise<void> {
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  const admin = new URL(url);
  admin.pathname = '/postgres';

  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (rowCount === 0) {
      // CREATE DATABASE takes no parameters; quote the name as an identifier.
      await client.query(`CREATE DATABASE "${name.replaceAll('"', '""')}"`);
    }
  } catch (err) {
    // Two processes may race to create it; losing that race is fine.
    if ((err as { code?: string }).code !== '42P04') throw err;
  } finally {
    await client.end();
  }
}
