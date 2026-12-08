import { forwardRef, Module } from '@nestjs/common';

import { ExerciseModule } from '../exercise/exercise.module';
import { DatabaseModule } from '../database/database.module';
import { ProgramModule } from '../program/program.module';
import { UserModule } from '../user/user.module';
import { ProfileCountsService } from './profile-counts.service';
import { WorkoutController } from './workout.controller';
import { SESSIONS } from './sessions';
import { WorkoutService } from './workout.service';
import { WORKOUTS } from './workouts';

/**
 * Owns the workout_sessions, session_exercises and session_sets tables.
 * Names Exercises through the exercise module's Exercises, starts Sessions
 * from the program module's Routines, and reads the Unit preference through
 * the user module's Profiles. Exports Workouts, for the user module's
 * Profile counts: the two modules need each other, hence the forwardRef.
 */
@Module({
  imports: [DatabaseModule, ExerciseModule, ProgramModule, forwardRef(() => UserModule)],
  controllers: [WorkoutController],
  providers: [
    WorkoutService,
    ProfileCountsService,
    { provide: WORKOUTS, useExisting: ProfileCountsService },
    { provide: SESSIONS, useExisting: WorkoutService },
  ],
  exports: [WORKOUTS, SESSIONS],
})
export class WorkoutModule {}
