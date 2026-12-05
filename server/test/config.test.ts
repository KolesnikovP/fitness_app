import { loadConfig } from '../src/platform/config';

const secret = 'a-secret-that-is-at-least-32-characters';

test('defaults match the Go API, apart from the database name', () => {
  expect(loadConfig({ JWT_SECRET: secret })).toEqual({
    databaseUrl: 'postgres://fitness:fitness@localhost:5432/fitness_nest?sslmode=disable',
    jwtSecret: secret,
    port: 8080,
    tokenTtlMs: 2_592_000_000, // 30 days
  });
});

test('JWT_SECRET is required and at least 32 characters', () => {
  expect(() => loadConfig({})).toThrow('JWT_SECRET');
  expect(() => loadConfig({ JWT_SECRET: 'short' })).toThrow('JWT_SECRET');
});

test.each([
  ['720h', 2_592_000_000],
  ['1h30m', 5_400_000],
  ['1.5h', 5_400_000],
  ['90s', 90_000],
  ['250ms', 250],
])('TOKEN_TTL %s is read as a Go duration', (raw, ms) => {
  expect(loadConfig({ JWT_SECRET: secret, TOKEN_TTL: raw }).tokenTtlMs).toBe(ms);
});

test.each(['30', '30d', 'h', '-1h', '0'])('TOKEN_TTL %s is refused', (raw) => {
  expect(() => loadConfig({ JWT_SECRET: secret, TOKEN_TTL: raw })).toThrow('TOKEN_TTL');
});

test('PORT and DATABASE_URL are read from the environment', () => {
  const config = loadConfig({ JWT_SECRET: secret, PORT: '8081', DATABASE_URL: 'postgres://x/y' });

  expect(config.port).toBe(8081);
  expect(config.databaseUrl).toBe('postgres://x/y');
});
