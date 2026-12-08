import { JwtService } from '@nestjs/jwt';

import { envSchema } from '../src/config/env';
import { signUp } from './support/accounts';
import type * as AppSupport from './support/app';
import type { TestApp } from './support/app';

/** A login token's lifetime, from its claims. */
const lifetimeSeconds = (token: string) => {
  const { exp, iat } = new JwtService().decode<{ exp: number; iat: number }>(token);
  return exp - iat;
};

/**
 * Starts the app with env in place of the test environment's variables (an
 * undefined value removes one). The app reads its environment when its
 * modules are first loaded, so this loads a fresh copy of them.
 */
async function startWith(env: Record<string, string | undefined>): Promise<TestApp> {
  const saved = process.env;
  process.env = { ...saved };
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  try {
    let app: TestApp | undefined;
    await jest.isolateModulesAsync(async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { startApp } = require('./support/app') as typeof AppSupport;
      app = await startApp();
    });
    return app!;
  } finally {
    process.env = saved;
  }
}

test('the server refuses to start without JWT_SECRET', async () => {
  await expect(startWith({ JWT_SECRET: undefined })).rejects.toThrow('JWT_SECRET');
});

test('the server refuses to start with a JWT_SECRET under 32 characters', async () => {
  await expect(startWith({ JWT_SECRET: 'x'.repeat(31) })).rejects.toThrow('JWT_SECRET');
});

test.each(['0', '-60', '1.5', '720h', 'soon', ''])(
  'the server refuses to start with TOKEN_TTL_SECONDS %j',
  async (ttl) => {
    await expect(startWith({ TOKEN_TTL_SECONDS: ttl })).rejects.toThrow('TOKEN_TTL_SECONDS');
  },
);

test('TOKEN_TTL_SECONDS sets how long a login token lasts', async () => {
  const app = await startWith({ TOKEN_TTL_SECONDS: '90' });
  try {
    const { token } = await signUp(app);

    expect(lifetimeSeconds(token)).toBe(90);
  } finally {
    await app.close();
  }
});

test('a login token lasts 30 days when TOKEN_TTL_SECONDS is unset', async () => {
  const app = await startWith({ TOKEN_TTL_SECONDS: undefined });
  try {
    const { token } = await signUp(app);

    expect(lifetimeSeconds(token)).toBe(2_592_000); // 30 days
  } finally {
    await app.close();
  }
});

describe('envSchema', () => {
  const secret = 'a-secret-that-is-at-least-32-characters';

  test('defaults PORT, DATABASE_URL and TOKEN_TTL_SECONDS', () => {
    expect(envSchema.parse({ JWT_SECRET: secret })).toEqual({
      DATABASE_URL: 'postgres://fitness:fitness@localhost:5432/fitness_nest?sslmode=disable',
      JWT_SECRET: secret,
      PORT: 8080,
      TOKEN_TTL_SECONDS: 2_592_000,
    });
  });

  test('reads PORT and DATABASE_URL from the environment', () => {
    const env = envSchema.parse({ JWT_SECRET: secret, PORT: '8081', DATABASE_URL: 'postgres://x/y' });

    expect([env.PORT, env.DATABASE_URL]).toEqual([8081, 'postgres://x/y']);
  });

  test('reads an empty PORT or DATABASE_URL as unset', () => {
    const env = envSchema.parse({ JWT_SECRET: secret, PORT: '', DATABASE_URL: '' });

    expect([env.PORT, env.DATABASE_URL]).toEqual([
      8080,
      'postgres://fitness:fitness@localhost:5432/fitness_nest?sslmode=disable',
    ]);
  });
});
