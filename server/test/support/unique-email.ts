import { randomUUID } from 'node:crypto';

/** An email address no other test run will use, named after the current test. */
export function uniqueEmail(): string {
  return `${uniqueLocalPart()}@example.com`;
}

/** The part before the @ of an email address no other test run will use. */
export function uniqueLocalPart(): string {
  const testName = expect.getState().currentTestName ?? 'test';
  const name = testName
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .slice(0, 40);
  return `${name}-${randomUUID().slice(0, 8)}`;
}
