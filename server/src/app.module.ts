import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { AuthModule } from './auth/auth.module';
import { ExerciseModule } from './exercise/exercise.module';
import { FeedModule } from './feed/feed.module';
import { HealthController } from './health.controller';
import { CommonModule } from './common/common.module';
import { ApiErrorFilter } from './common/filters/api-error.filter';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { ProgramModule } from './program/program.module';
import { UserModule } from './user/user.module';
import { WorkoutModule } from './workout/workout.module';

// Each domain module, ported from backend/ (docs/adr/0009-backend-is-nestjs.md).
@Module({
  imports: [
    AppConfigModule,
    CommonModule,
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
