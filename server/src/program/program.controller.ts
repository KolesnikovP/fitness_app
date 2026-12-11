import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { type Routine, type RoutineList, type SaveRoutine, saveRoutineSchema } from '@fitness/contracts';

import { AccountId } from '../common/decorators/account-id.decorator';
import { IdParam } from '../common/decorators/id-param.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ProgramService, routineNotFound, toRoutineInput } from './program.service';

/** Ported from backend/internal/program/program.go. */
@Controller('routines')
export class ProgramController {
  constructor(private readonly program: ProgramService) {}

  /** The caller's Routines, sorted by name. */
  @Get()
  async list(@AccountId() callerId: string): Promise<RoutineList> {
    return { routines: await this.program.list(callerId) };
  }

  @Post()
  create(
    @AccountId() callerId: string,
    @Body(new ZodValidationPipe(saveRoutineSchema)) body: SaveRoutine,
  ): Promise<Routine> {
    return this.program.createRoutine(callerId, toRoutineInput(body));
  }

  @Get(':id')
  get(@AccountId() callerId: string, @IdParam('id') id: string): Promise<Routine> {
    return this.program.requireRoutine(callerId, id);
  }

  /** Replaces a Routine's name and slots. */
  @Put(':id')
  replace(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @Body(new ZodValidationPipe(saveRoutineSchema)) body: SaveRoutine,
  ): Promise<Routine> {
    return this.program.replace(callerId, id, toRoutineInput(body));
  }

  /** Deletes a Routine. Sessions started from it are kept. */
  // Nothing is left to send back, so it answers 204, not the 200 Nest gives an empty body.
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@AccountId() callerId: string, @IdParam('id') id: string): Promise<void> {
    if (!(await this.program.delete(callerId, id))) throw routineNotFound();
  }
}
