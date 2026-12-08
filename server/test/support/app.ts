import 'reflect-metadata';

import type { Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';

import { AppModule } from '../../src/app.module';
import { Clock, FixedClock } from '../../src/platform/clock';
import { CONFIG } from '../../src/platform/config.module';
import type { Config } from '../../src/platform/config';
import { configureApp } from '../../src/platform/http/configure';
import { TEST_DATABASE_URL } from './database';

export const TEST_JWT_SECRET = 'test-secret-that-is-at-least-32-chars';
export const TEST_TOKEN_TTL_MS = 60 * 60 * 1000;

export interface TestApp {
  /** Sends requests to the app: `app.http.get('/healthz')`. */
  http: supertest.Agent;
  /** A provider another module exports, as that module would inject it. */
  get<T>(token: symbol): T;
  close(): Promise<void>;
}

export interface StartAppOptions {
  /** Pins the server's Clock to this instant. Tokens still use the real time. */
  now?: Date;
  /** Extra controllers, for tests of the platform itself. */
  controllers?: Type[];
}

/**
 * Starts the full API against the test database, nothing mocked. Tests never
 * truncate tables: each creates its own accounts with uniqueEmail(), so test
 * files can run in parallel.
 */
export async function startApp(options: StartAppOptions = {}): Promise<TestApp> {
  const config: Config = {
    databaseUrl: TEST_DATABASE_URL,
    jwtSecret: TEST_JWT_SECRET,
    port: 0,
    tokenTtlMs: TEST_TOKEN_TTL_MS,
  };

  let builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  })
    .overrideProvider(CONFIG)
    .useValue(config);
  if (options.now) {
    builder = builder.overrideProvider(Clock).useValue(new FixedClock(options.now));
  }

  const moduleRef = await builder.compile();
  const nest = moduleRef.createNestApplication({ bodyParser: false });
  configureApp(nest);
  await nest.init();

  return {
    http: supertest.agent(nest.getHttpServer()),
    get: <T>(token: symbol) => nest.get<T>(token, { strict: false }),
    close: () => nest.close(),
  };
}
