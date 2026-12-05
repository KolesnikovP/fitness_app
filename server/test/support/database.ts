import { Client } from 'pg';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL || 'postgres://fitness:fitness@localhost:5432/fitness_nest_test?sslmode=disable';

/**
 * Runs one SQL statement against the test database, for the few tests that
 * set up a state the API can't reach, such as an account deleted under a
 * valid token.
 */
export async function execSql(text: string, values: unknown[] = []): Promise<void> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query(text, values);
  } finally {
    await client.end();
  }
}
