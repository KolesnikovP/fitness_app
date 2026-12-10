import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { ConfigService } from '@nestjs/config';

import { AppModule } from './app.module';
import { configureApp } from './common/configure-app';
import type { Env } from './config/env';

async function main(): Promise<void> {
  // configureApp adds the one body parser: JSON only.
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  configureApp(app);
  app.enableShutdownHooks();
  const port = app.get<ConfigService<Env, true>>(ConfigService).get('PORT', { infer: true });
  await app.listen(port);
  Logger.log(`api listening on :${port}`, 'main');
}

main().catch((err: unknown) => {
  Logger.error(err, 'api stopped');
  process.exit(1);
});
