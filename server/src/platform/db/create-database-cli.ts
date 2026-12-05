// `npm run db:create`: creates and migrates the dev database.
import { loadConfig } from '../config';
import { createAndMigrate } from './setup';

// The dev database needs no secret; loadConfig insists on one.
const { databaseUrl } = loadConfig({ JWT_SECRET: 'x'.repeat(32), ...process.env });

createAndMigrate(databaseUrl).catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
