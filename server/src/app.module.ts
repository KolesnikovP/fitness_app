import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { HealthController } from './health.controller';
import { ConfigModule } from './platform/config.module';
import { DatabaseModule } from './platform/db/database';
import { ApiErrorFilter } from './platform/http/api-error.filter';

// Each domain module (auth, user, exercise, program, workout, feed) is added
// here as it is ported from backend/ (docs/adr/0009-backend-is-nestjs.md).
@Module({
  imports: [ConfigModule, DatabaseModule],
  controllers: [HealthController],
  providers: [{ provide: APP_FILTER, useClass: ApiErrorFilter }],
})
export class AppModule {}
