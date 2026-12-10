import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { type Routine, type RoutineList, type SaveRoutine, saveRoutineSchema } from '@fitness/contracts';

import { AccountId } from '../common/decorators/account-id.decorator';
import { parseUuid } from '../common/utils/uuid';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ProgramService, routineNotFound, toRoutineInput } from './program.service';

/** The id in a Routine's path; routine_not_found if it isn't a UUID. */
function routineId(id: string): string {
  const uuid = parseUuid(id);
  if (uuid === undefined) throw routineNotFound();
  return uuid;
}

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
  @HttpCode(201)
  create(
    @AccountId() callerId: string,
    @Body(new ZodValidationPipe(saveRoutineSchema)) body: SaveRoutine,
  ): Promise<Routine> {
    return this.program.createRoutine(callerId, toRoutineInput(body));
  }

  @Get(':id')
  get(@AccountId() callerId: string, @Param('id') id: string): Promise<Routine> {
    return this.program.requireRoutine(callerId, routineId(id));
  }

  /** Replaces a Routine's name and slots. */
  @Put(':id')
  replace(
    @AccountId() callerId: string,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(saveRoutineSchema)) body: SaveRoutine,
  ): Promise<Routine> {
    const uuid = routineId(id);
    return this.program.replace(callerId, uuid, toRoutineInput(body));
  }

  /** Deletes a Routine. Sessions started from it are kept. */
  @Delete(':id')
  @HttpCode(204)
  async delete(@AccountId() callerId: string, @Param('id') id: string): Promise<void> {
    if (!(await this.program.delete(callerId, routineId(id)))) throw routineNotFound();
  }
}
