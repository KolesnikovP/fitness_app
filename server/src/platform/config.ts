// The API's settings, read from environment variables.

export interface Config {
  databaseUrl: string;
  jwtSecret: string;
  port: number;
  /** How long a login token is valid, in milliseconds. */
  tokenTtlMs: number;
}

export const DEFAULT_DATABASE_URL =
  'postgres://fitness:fitness@localhost:5432/fitness_nest?sslmode=disable';
const DEFAULT_PORT = 8080;
const DEFAULT_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MIN_SECRET_LENGTH = 32;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const jwtSecret = env.JWT_SECRET ?? '';
  if (jwtSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET must be set and at least ${MIN_SECRET_LENGTH} characters`);
  }

  let tokenTtlMs = DEFAULT_TOKEN_TTL_MS;
  if (env.TOKEN_TTL) {
    tokenTtlMs = parseDuration(env.TOKEN_TTL, 'TOKEN_TTL');
    if (tokenTtlMs <= 0) throw new Error('TOKEN_TTL must be positive');
  }

  const port = env.PORT ? Number(env.PORT) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`PORT: ${JSON.stringify(env.PORT)} is not a port number`);
  }

  return {
    databaseUrl: env.DATABASE_URL || DEFAULT_DATABASE_URL,
    jwtSecret,
    port,
    tokenTtlMs,
  };
}

const UNIT_MS: Record<string, number> = {
  ns: 1e-6,
  us: 1e-3,
  µs: 1e-3,
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
};

/**
 * Parses a duration the way Go's time.ParseDuration does ("720h", "1h30m",
 * "1.5h", "-2m"), so TOKEN_TTL values written for the Go API still work.
 */
export function parseDuration(raw: string, name: string): number {
  const match = /^([-+]?)((?:\d+(?:\.\d*)?|\.\d+)(?:ns|us|µs|ms|s|m|h))+$/.exec(raw);
  if (!match && raw !== '0') throw new Error(`${name}: invalid duration ${JSON.stringify(raw)}`);
  if (raw === '0') return 0;

  const sign = raw.startsWith('-') ? -1 : 1;
  let total = 0;
  for (const [, value, unit] of raw.matchAll(/(\d+(?:\.\d*)?|\.\d+)(ns|us|µs|ms|s|m|h)/g)) {
    total += Number(value) * UNIT_MS[unit];
  }
  return sign * total;
}
