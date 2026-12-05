import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';

import { CONFIG } from '../config.module';
import type { Config } from '../config';
import { connect, type Database, migrate } from './setup';

export type { Database } from './setup';

/** The injection token for the Database. Inject it with @InjectDatabase(). */
export const DATABASE = Symbol('DATABASE');
export const InjectDatabase = () => Inject(DATABASE);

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
