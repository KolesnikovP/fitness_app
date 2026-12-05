import { randomUUID } from 'node:crypto';

/** An email address no other test run will use, named after the current test. */
export function uniqueEmail(): string {
  const testName = expect.getState().currentTestName ?? 'test';
  const name = testName
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .slice(0, 40);
  return `${name}-${randomUUID().slice(0, 8)}@example.com`;
}
