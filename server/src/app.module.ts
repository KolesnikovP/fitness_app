import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { AuthModule } from './auth/auth.module';
import { ExerciseModule } from './exercise/exercise.module';
import { FeedModule } from './feed/feed.module';
import { HealthController } from './health.controller';
import { ConfigModule } from './platform/config.module';
import { DatabaseModule } from './platform/db/database';
import { ApiErrorFilter } from './platform/http/api-error.filter';
import { ProgramModule } from './program/program.module';
import { UserModule } from './user/user.module';
import { WorkoutModule } from './workout/workout.module';

// Each domain module, ported from backend/ (docs/adr/0009-backend-is-nestjs.md).
@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    AuthModule,
    UserModule,
    ExerciseModule,
    ProgramModule,
    WorkoutModule,
    FeedModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_FILTER, useClass: ApiErrorFilter }],
})
export class AppModule {}
