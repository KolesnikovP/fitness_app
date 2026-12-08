import { z } from 'zod';

/**
 * The API's environment variables. ConfigModule checks process.env against
 * this schema when the app starts and refuses to start if it fails. Read the
 * settings through an injected `ConfigService<Env, true>`:
 * `config.get('PORT', { infer: true })`.
 */
/** A variable set to the empty string reads as unset, so its default applies. */
const unsetIfEmpty = (value: unknown) => (value === '' ? undefined : value);

export const envSchema = z.object({
  DATABASE_URL: z.preprocess(
    unsetIfEmpty,
    z.string().default('postgres://fitness:fitness@localhost:5432/fitness_nest?sslmode=disable'),
  ),
  JWT_SECRET: z.string({ error: 'must be set' }).min(32, 'must be at least 32 characters'),
  PORT: z.preprocess(unsetIfEmpty, z.coerce.number().int().min(1).max(65535).default(8080)),
  /** How long a login token is valid. */
  TOKEN_TTL_SECONDS: z
    .string()
    .regex(/^[1-9]\d*$/, 'must be a positive whole number of seconds')
    .transform(Number)
    .default(2_592_000), // 30 days
});

export type Env = z.infer<typeof envSchema>;
