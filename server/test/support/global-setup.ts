import { createAndMigrate } from '../../src/platform/db/setup';
import { TEST_DATABASE_URL } from './database';

// Runs once before every test file: creates the test database if needed and
// migrates it, so test workers start against a ready schema.
export default async function globalSetup(): Promise<void> {
  try {
    await createAndMigrate(TEST_DATABASE_URL);
  } catch (err) {
    throw new Error(`test database: ${String(err)} (is Postgres running? try \`npm run db:up\`)`, {
      cause: err,
    });
  }
}
