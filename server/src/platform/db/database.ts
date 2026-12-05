import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import { Migrator } from 'kysely/migration';
import { Pool } from 'pg';

import { CONFIG } from '../config.module';
import type { Config } from '../config';
import { migrations } from './migrations';
import type { DB } from './schema';

export type Database = Kysely<DB>;

/** The injection token for the Database. Inject it with @InjectDatabase(). */
export const DATABASE = Symbol('DATABASE');
export const InjectDatabase = () => Inject(DATABASE);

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

/** Opens the Database and migrates it on startup; closes it on shutdown. */
@Module({
  providers: [
    {
      provide: DATABASE,
      inject: [CONFIG],
      useFactory: async (config: Config): Promise<Database> => {
        const db = connect(config.databaseUrl);
        try {
          await migrate(db);
        } catch (err) {
          await db.destroy();
          throw err;
        }
        return db;
      },
    },
  ],
  exports: [DATABASE],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@InjectDatabase() private readonly db: Database) {}

  async onModuleDestroy(): Promise<void> {
    await this.db.destroy();
  }
}
