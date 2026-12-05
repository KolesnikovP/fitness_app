// `npm run db:create`: creates and migrates the dev database.
import { DEFAULT_DATABASE_URL } from '../config';
import { createDatabaseIfMissing } from './create-database';
import { connect, migrate } from './database';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL || DEFAULT_DATABASE_URL;
  await createDatabaseIfMissing(url);
  const db = connect(url);
  try {
    await migrate(db);
  } finally {
    await db.destroy();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
