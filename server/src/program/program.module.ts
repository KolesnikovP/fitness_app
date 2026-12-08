import { Module } from '@nestjs/common';

import { ExerciseModule } from '../exercise/exercise.module';
import { DatabaseModule } from '../database/database.module';
import { ProgramController } from './program.controller';
import { ProgramService } from './program.service';
import { ROUTINES } from './routines';

/**
 * Owns the programs, program_weeks, routines and exercise_slots tables.
 * Names Exercises through the exercise module's Exercises. Exports Routines,
 * for the workout module.
 */
@Module({
  imports: [DatabaseModule, ExerciseModule],
  controllers: [ProgramController],
  providers: [ProgramService, { provide: ROUTINES, useExisting: ProgramService }],
  exports: [ROUTINES],
})
export class ProgramModule {}
