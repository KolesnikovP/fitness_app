import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../config/env';
import { connect, type Database, migrate } from './database';

export type { Database } from './database';

/** The injection token for the Database. Inject it with @InjectDatabase(). */
export const DATABASE = Symbol('DATABASE');
export const InjectDatabase = () => Inject(DATABASE);

/** Opens the Database and migrates it on startup; closes it on shutdown. */
@Module({
  providers: [
    {
      provide: DATABASE,
      inject: [ConfigService],
      useFactory: async (config: ConfigService<Env, true>): Promise<Database> => {
        const db = connect(config.get('DATABASE_URL', { infer: true }));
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
