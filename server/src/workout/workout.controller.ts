import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post, Query } from '@nestjs/common';
import {
  type AddExercise,
  addExerciseSchema,
  type ChangeExercise,
  changeExerciseSchema,
  type CreateSuperset,
  createSupersetSchema,
  type CurrentSession,
  type ExerciseBestList,
  type ExerciseProgress,
  type ExerciseRecords,
  type RenameSession,
  renameSessionSchema,
  type Routine,
  type SaveAsRoutine,
  saveAsRoutineSchema,
  type SaveSet,
  saveSetSchema,
  type Session,
  type SessionList,
  type StartSession,
  startSessionSchema,
  type Totals,
  type TotalsQuery,
  totalsQuerySchema,
} from '@fitness/contracts';
import { AccountId } from '../common/decorators/account-id.decorator';
import { IdParam } from '../common/decorators/id-param.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { WorkoutService } from './workout.service';

/**
 * Ported from backend/internal/workout/workout.go, stats.go, records.go,
 * progress.go and name.go. A path's ids that aren't UUIDs are not found, each
 * with its own error, found in the order Go's handlers checked them.
 */
@Controller('workouts')
export class WorkoutController {
  constructor(private readonly workouts: WorkoutService) {}

  /** Starts a Session: freeform with no body, or from {"routineId": ...}. */
  @Post('sessions')
  start(
    @AccountId() callerId: string,
    @Body(new ZodValidationPipe(startSessionSchema)) body: StartSession,
  ): Promise<Session> {
    return this.workouts.start(callerId, body);
  }

  /** The caller's finished Sessions, newest first, with their stats. */
  @Get('sessions')
  async listFinished(@AccountId() callerId: string): Promise<SessionList> {
    return { sessions: await this.workouts.finishedSessions(callerId) };
  }

  @Get('sessions/current')
  async current(@AccountId() callerId: string): Promise<CurrentSession> {
    return { session: await this.workouts.current(callerId) };
  }

  @Get('sessions/:id')
  get(@AccountId() callerId: string, @IdParam('id') id: string): Promise<Session> {
    return this.workouts.get(callerId, id);
  }

  @Patch('sessions/:id')
  rename(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @Body(new ZodValidationPipe(renameSessionSchema)) body: RenameSession,
  ): Promise<Session> {
    return this.workouts.rename(callerId, id, body);
  }

  @Get('records')
  exerciseBests(@AccountId() callerId: string): Promise<ExerciseBestList> {
    return this.workouts.exerciseBests(callerId);
  }

  @Get('exercises/:id/records')
  exerciseRecords(@AccountId() callerId: string, @IdParam('id') id: string): Promise<ExerciseRecords> {
    return this.workouts.exerciseRecords(callerId, id);
  }

  @Get('exercises/:id/progress')
  exerciseProgress(@AccountId() callerId: string, @IdParam('id') id: string): Promise<ExerciseProgress> {
    return this.workouts.exerciseProgress(callerId, id);
  }

  /** Totals the caller's Sessions finished from ?from up to (not including) ?to, both RFC 3339. */
  @Get('totals')
  totals(
    @AccountId() callerId: string,
    @Query(new ZodValidationPipe(totalsQuerySchema)) query: TotalsQuery,
  ): Promise<Totals> {
    return this.workouts.totals(callerId, query.from, query.to);
  }

  @Post('sessions/:id/exercises')
  addExercise(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @Body(new ZodValidationPipe(addExerciseSchema)) body: AddExercise,
  ): Promise<Session> {
    return this.workouts.addExercise(callerId, id, body);
  }

  @Patch('sessions/:id/exercises/:sessionExerciseId')
  changeExercise(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @IdParam('sessionExerciseId') sessionExerciseId: string,
    @Body(new ZodValidationPipe(changeExerciseSchema)) body: ChangeExercise,
  ): Promise<Session> {
    return this.workouts.changeExercise(callerId, id, sessionExerciseId, body);
  }

  @Delete('sessions/:id/exercises/:sessionExerciseId')
  removeExercise(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @IdParam('sessionExerciseId') sessionExerciseId: string,
  ): Promise<Session> {
    return this.workouts.removeExercise(callerId, id, sessionExerciseId);
  }

  @Post('sessions/:id/exercises/:sessionExerciseId/sets')
  logSet(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @IdParam('sessionExerciseId') sessionExerciseId: string,
    @Body(new ZodValidationPipe(saveSetSchema)) body: SaveSet,
  ): Promise<Session> {
    return this.workouts.logSet(callerId, id, sessionExerciseId, body);
  }

  @Patch('sessions/:id/sets/:setId')
  editSet(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @IdParam('setId') setId: string,
    @Body(new ZodValidationPipe(saveSetSchema)) body: SaveSet,
  ): Promise<Session> {
    return this.workouts.editSet(callerId, id, setId, body);
  }

  @Delete('sessions/:id/sets/:setId')
  deleteSet(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @IdParam('setId') setId: string,
  ): Promise<Session> {
    return this.workouts.deleteSet(callerId, id, setId);
  }

  @Post('sessions/:id/supersets')
  createSuperset(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @Body(new ZodValidationPipe(createSupersetSchema)) body: CreateSuperset,
  ): Promise<Session> {
    return this.workouts.createSuperset(callerId, id, body);
  }

  @Delete('sessions/:id/supersets/:supersetId')
  ungroupSuperset(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @IdParam('supersetId') supersetId: string,
  ): Promise<Session> {
    return this.workouts.ungroupSuperset(callerId, id, supersetId);
  }

  // Finishing changes the Session rather than creating something, so it answers 200, not the 201 Nest gives a POST.
  @Post('sessions/:id/finish')
  @HttpCode(HttpStatus.OK)
  finish(@AccountId() callerId: string, @IdParam('id') id: string): Promise<Session> {
    return this.workouts.finish(callerId, id);
  }

  // Nothing is left to send back, so it answers 204, not the 200 Nest gives an empty body.
  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  discard(@AccountId() callerId: string, @IdParam('id') id: string): Promise<void> {
    return this.workouts.discard(callerId, id);
  }

  @Post('sessions/:id/routine')
  saveAsRoutine(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @Body(new ZodValidationPipe(saveAsRoutineSchema)) body: SaveAsRoutine,
  ): Promise<Routine> {
    return this.workouts.saveAsRoutine(callerId, id, body);
  }
}
