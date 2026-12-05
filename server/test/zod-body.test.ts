import { z } from 'zod';

import { ZodBody } from '../src/platform/http/zod-body';

test('a request schema must refuse unknown fields, as Go did', () => {
  expect(() => ZodBody(z.object({ name: z.string() }))).toThrow(/strictObject/);
});

test('a strict request schema is accepted', () => {
  expect(() => ZodBody(z.strictObject({ name: z.string() }))).not.toThrow();
});
