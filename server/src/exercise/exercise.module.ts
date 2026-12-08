import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module';
import { ExerciseController } from './exercise.controller';
import { ExerciseService } from './exercise.service';
import { EXERCISES } from './exercises';

/** Owns the exercises and exercise_media tables. Exports Exercises, for the workout module. */
@Module({
  imports: [DatabaseModule],
  controllers: [ExerciseController],
  providers: [ExerciseService, { provide: EXERCISES, useExisting: ExerciseService }],
  exports: [EXERCISES],
})
export class ExerciseModule {}
