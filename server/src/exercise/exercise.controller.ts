import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, type StreamableFile } from '@nestjs/common';
import {
  type CreateExercise,
  createExerciseSchema,
  type Exercise,
  type ExerciseList,
  type ExerciseListQuery,
  exerciseListQuerySchema,
} from '@fitness/contracts';

import { AccountId } from '../common/decorators/account-id.decorator';
import { IdParam } from '../common/decorators/id-param.decorator';
import { Immutable } from '../common/decorators/immutable.decorator';
import { AcceptsUpload, type MediaType, type Upload, UploadedMedia } from '../common/decorators/upload.decorator';
import { storedFile } from '../common/utils/stored-file';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ExerciseService, type MediaKind } from './exercise.service';

/** Ported from backend/internal/exercise/exercise.go and media.go. */
@Controller('exercises')
export class ExerciseController {
  constructor(private readonly exercises: ExerciseService) {}

  /** The library; ?q= searches names, ?muscleGroup= and ?equipmentType= filter it. */
  @Get()
  async list(
    @AccountId() callerId: string,
    @Query(new ZodValidationPipe(exerciseListQuerySchema)) query: ExerciseListQuery,
  ): Promise<ExerciseList> {
    return { exercises: await this.exercises.list(callerId, query) };
  }

  /** A Custom exercise of the caller's own. */
  @Post()
  create(
    @AccountId() callerId: string,
    @Body(new ZodValidationPipe(createExerciseSchema)) body: CreateExercise,
  ): Promise<Exercise> {
    return this.exercises.create(callerId, body);
  }

  /** An exercise the caller may see: Canonical, or one of their own. */
  @Get(':id')
  get(@AccountId() callerId: string, @IdParam('id') id: string): Promise<Exercise> {
    return this.exercises.get(callerId, id);
  }

  /**
   * Sets the image or animated demo of the caller's own Custom exercise. The file is the "file" field of a multipart form.
   * It changes the Exercise rather than creating something, so it answers 200, not the 201 Nest gives a POST.
   */
  @Post(':id/media')
  @HttpCode(HttpStatus.OK)
  @AcceptsUpload()
  setMedia(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @UploadedMedia() media: Upload<MediaType>,
  ): Promise<Exercise> {
    return this.exercises.setMedia(callerId, id, media);
  }

  /** Media URLs change whenever the media does, so clients may cache a response forever. */
  @Get(':id/image')
  @Immutable()
  image(@AccountId() callerId: string, @IdParam('id') id: string): Promise<StreamableFile> {
    return this.media(callerId, id, 'image');
  }

  @Get(':id/animated_demo')
  @Immutable()
  animatedDemo(@AccountId() callerId: string, @IdParam('id') id: string): Promise<StreamableFile> {
    return this.media(callerId, id, 'animated_demo');
  }

  private async media(callerId: string, id: string, kind: MediaKind): Promise<StreamableFile> {
    return storedFile(await this.exercises.media(callerId, id, kind));
  }
}
