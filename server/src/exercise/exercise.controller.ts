import { Body, Controller, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { type CreateExercise, createExerciseSchema, type Exercise, type ExerciseList } from '@fitness/contracts';
import type { Request, Response } from 'express';

import { AccountId } from '../common/decorators/account-id.decorator';
import { sendImmutable } from '../common/utils/send-immutable';
import { readUploadedFile } from '../common/utils/upload';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { queryValue } from '../common/utils/query';
import { ExerciseService, type MediaKind } from './exercise.service';

/** Ported from backend/internal/exercise/exercise.go and media.go. */
@Controller('exercises')
export class ExerciseController {
  constructor(private readonly exercises: ExerciseService) {}

  /** The library; ?q= searches names, ?muscleGroup= and ?equipmentType= filter it. */
  @Get()
  async list(@AccountId() callerId: string, @Req() req: Request): Promise<ExerciseList> {
    const exercises = await this.exercises.list(callerId, {
      q: queryValue(req, 'q'),
      muscleGroup: queryValue(req, 'muscleGroup'),
      equipmentType: queryValue(req, 'equipmentType'),
    });
    return { exercises };
  }

  /** A Custom exercise of the caller's own. */
  @Post()
  @HttpCode(201)
  create(
    @AccountId() callerId: string,
    @Body(new ZodValidationPipe(createExerciseSchema)) body: CreateExercise,
  ): Promise<Exercise> {
    return this.exercises.create(callerId, body);
  }

  /** An exercise the caller may see: Canonical, or one of their own. */
  @Get(':id')
  get(@AccountId() callerId: string, @Param('id') id: string): Promise<Exercise> {
    return this.exercises.get(callerId, id);
  }

  /** Sets the image or animated demo of the caller's own Custom exercise. The file is the "file" field of a multipart form. */
  @Post(':id/media')
  @HttpCode(200)
  setMedia(@AccountId() callerId: string, @Param('id') id: string, @Req() req: Request): Promise<Exercise> {
    return this.exercises.setMedia(callerId, id, () => readUploadedFile(req));
  }

  @Get(':id/image')
  image(@AccountId() callerId: string, @Param('id') id: string, @Res() res: Response): Promise<void> {
    return this.sendMedia(callerId, id, 'image', res);
  }

  @Get(':id/animated_demo')
  animatedDemo(@AccountId() callerId: string, @Param('id') id: string, @Res() res: Response): Promise<void> {
    return this.sendMedia(callerId, id, 'animated_demo', res);
  }

  /** Media URLs change whenever the media does, so clients may cache a response forever. */
  private async sendMedia(callerId: string, id: string, kind: MediaKind, res: Response): Promise<void> {
    sendImmutable(res, await this.exercises.media(callerId, id, kind));
  }
}
