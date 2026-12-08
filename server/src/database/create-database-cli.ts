// `npm run db:create`: creates and migrates the dev database.
import { envSchema } from '../config/env';
import { createAndMigrate } from './database';

// The dev database needs only its URL, not the API's other settings.
const { DATABASE_URL } = envSchema.pick({ DATABASE_URL: true }).parse(process.env);

createAndMigrate(DATABASE_URL).catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
