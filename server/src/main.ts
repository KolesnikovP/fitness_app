import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { CONFIG } from './platform/config.module';
import type { Config } from './platform/config';
import { configureApp } from './platform/http/configure';

async function main(): Promise<void> {
  // configureApp installs the only body parser.
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  configureApp(app);
  app.enableShutdownHooks();
  const { port } = app.get<Config>(CONFIG);
  await app.listen(port);
  Logger.log(`api listening on :${port}`, 'main');
}

main().catch((err: unknown) => {
  Logger.error(err, 'api stopped');
  process.exit(1);
});
