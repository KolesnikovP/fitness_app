import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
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
} from '@fitness/contracts';
import type { Request } from 'express';

import { AccountId } from '../common/decorators/account-id.decorator';
import { invalidJson } from '../common/exceptions/api-error';
import { sentFormBody } from '../common/configure-app';
import { queryValue } from '../common/utils/query';
import { ZodBody } from '../common/pipes/zod-body.pipe';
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
  @HttpCode(201)
  start(
    @AccountId() callerId: string,
    @Req() req: Request,
    @Body(ZodBody(startSessionSchema, { optional: true })) body: StartSession,
  ): Promise<Session> {
    // Go decoded any body sent as JSON, so a form is invalid_json too.
    if (sentFormBody(req)) throw invalidJson();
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
  get(@AccountId() callerId: string, @Param('id') id: string): Promise<Session> {
    return this.workouts.get(callerId, id);
  }

  @Patch('sessions/:id')
  rename(
    @AccountId() callerId: string,
    @Param('id') id: string,
    @Body(ZodBody(renameSessionSchema)) body: RenameSession,
  ): Promise<Session> {
    return this.workouts.rename(callerId, id, body);
  }

  @Get('records')
  exerciseBests(@AccountId() callerId: string): Promise<ExerciseBestList> {
    return this.workouts.exerciseBests(callerId);
  }

  @Get('exercises/:id/records')
  exerciseRecords(@AccountId() callerId: string, @Param('id') id: string): Promise<ExerciseRecords> {
    return this.workouts.exerciseRecords(callerId, id);
  }

  @Get('exercises/:id/progress')
  exerciseProgress(@AccountId() callerId: string, @Param('id') id: string): Promise<ExerciseProgress> {
    return this.workouts.exerciseProgress(callerId, id);
  }

  /** Totals the caller's Sessions finished from ?from up to (not including) ?to, both RFC 3339. */
  @Get('totals')
  totals(@AccountId() callerId: string, @Req() req: Request): Promise<Totals> {
    return this.workouts.totals(callerId, queryValue(req, 'from'), queryValue(req, 'to'));
  }

  @Post('sessions/:id/exercises')
  @HttpCode(201)
  addExercise(
    @AccountId() callerId: string,
    @Param('id') id: string,
    @Body(ZodBody(addExerciseSchema)) body: AddExercise,
  ): Promise<Session> {
    return this.workouts.addExercise(callerId, id, body);
  }

  @Patch('sessions/:id/exercises/:sessionExerciseId')
  changeExercise(
    @AccountId() callerId: string,
    @Param('id') id: string,
    @Param('sessionExerciseId') sessionExerciseId: string,
    @Body(ZodBody(changeExerciseSchema)) body: ChangeExercise,
  ): Promise<Session> {
    return this.workouts.changeExercise(callerId, id, sessionExerciseId, body);
  }

  @Delete('sessions/:id/exercises/:sessionExerciseId')
  removeExercise(
    @AccountId() callerId: string,
    @Param('id') id: string,
    @Param('sessionExerciseId') sessionExerciseId: string,
  ): Promise<Session> {
    return this.workouts.removeExercise(callerId, id, sessionExerciseId);
  }

  @Post('sessions/:id/exercises/:sessionExerciseId/sets')
  @HttpCode(201)
  logSet(
    @AccountId() callerId: string,
    @Param('id') id: string,
    @Param('sessionExerciseId') sessionExerciseId: string,
    @Body(ZodBody(saveSetSchema)) body: SaveSet,
  ): Promise<Session> {
    return this.workouts.logSet(callerId, id, sessionExerciseId, body);
  }

  @Patch('sessions/:id/sets/:setId')
  editSet(
    @AccountId() callerId: string,
    @Param('id') id: string,
    @Param('setId') setId: string,
    @Body(ZodBody(saveSetSchema)) body: SaveSet,
  ): Promise<Session> {
    return this.workouts.editSet(callerId, id, setId, body);
  }

  @Delete('sessions/:id/sets/:setId')
  deleteSet(@AccountId() callerId: string, @Param('id') id: string, @Param('setId') setId: string): Promise<Session> {
    return this.workouts.deleteSet(callerId, id, setId);
  }

  @Post('sessions/:id/supersets')
  @HttpCode(201)
  createSuperset(
    @AccountId() callerId: string,
    @Param('id') id: string,
    @Body(ZodBody(createSupersetSchema)) body: CreateSuperset,
  ): Promise<Session> {
    return this.workouts.createSuperset(callerId, id, body);
  }

  @Delete('sessions/:id/supersets/:supersetId')
  ungroupSuperset(
    @AccountId() callerId: string,
    @Param('id') id: string,
    @Param('supersetId') supersetId: string,
  ): Promise<Session> {
    return this.workouts.ungroupSuperset(callerId, id, supersetId);
  }

  @Post('sessions/:id/finish')
  @HttpCode(200)
  finish(@AccountId() callerId: string, @Param('id') id: string): Promise<Session> {
    return this.workouts.finish(callerId, id);
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  discard(@AccountId() callerId: string, @Param('id') id: string): Promise<void> {
    return this.workouts.discard(callerId, id);
  }

  @Post('sessions/:id/routine')
  @HttpCode(201)
  saveAsRoutine(
    @AccountId() callerId: string,
    @Param('id') id: string,
    @Body(ZodBody(saveAsRoutineSchema)) body: SaveAsRoutine,
  ): Promise<Routine> {
    return this.workouts.saveAsRoutine(callerId, id, body);
  }
}
