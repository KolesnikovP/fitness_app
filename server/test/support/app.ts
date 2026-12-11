import 'reflect-metadata';

import type { Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import supertest from 'supertest';

import { AppModule } from '../../src/app.module';
import { Clock, FixedClock } from '../../src/common/clock';
import { configureApp } from '../../src/common/configure-app';

export { TEST_JWT_SECRET } from './env';

export interface TestApp {
  /** Sends requests to the app: `app.http.get('/healthz')`. */
  http: supertest.Agent;
  /** A provider another module exports, as that module would inject it. */
  get<T>(token: symbol): T;
  close(): Promise<void>;
}

export interface StartAppOptions {
  /**
   * Pins the server's Clock to this instant. Tokens still use the real time, and
   * so do times the database stamps, such as a Session's startedAt (now() in
   * its transaction).
   */
  now?: Date;
  /** Extra controllers, for tests of src/common itself. */
  controllers?: Type[];
}

/**
 * Starts the full API against the test database, nothing mocked. Tests never
 * truncate tables: each creates its own accounts with uniqueEmail(), so test
 * files can run in parallel.
 */
export async function startApp(options: StartAppOptions = {}): Promise<TestApp> {
  // The settings come from the environment test/support/env.ts sets.
  let builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  });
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
