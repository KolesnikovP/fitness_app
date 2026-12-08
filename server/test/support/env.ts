// Jest runs this before each test file loads, so the app's ConfigModule reads
// these settings when the file first imports the app.
import { TEST_DATABASE_URL } from './database';

export const TEST_JWT_SECRET = 'test-secret-that-is-at-least-32-chars';

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = TEST_JWT_SECRET;
// An hour.
process.env.TOKEN_TTL_SECONDS = '3600';
