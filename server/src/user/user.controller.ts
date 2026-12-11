import { Body, Controller, Delete, Get, Inject, Patch, Put, Query, type StreamableFile } from '@nestjs/common';
import {
  type Me,
  type ProfileCounts,
  type ProfileCountsQuery,
  profileCountsQuerySchema,
  type UpdateMe,
  updateMeSchema,
} from '@fitness/contracts';

import { AccountId } from '../common/decorators/account-id.decorator';
import { Clock } from '../common/clock';
import { Immutable } from '../common/decorators/immutable.decorator';
import { AcceptsUpload, type ImageType, type Upload, UploadedImage } from '../common/decorators/upload.decorator';
import { storedFile } from '../common/utils/stored-file';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { UTC } from '../common/utils/time-zone';
import { WORKOUTS, type Workouts } from '../workout/workouts';
import { UserService } from './user.service';

/** Ported from backend/internal/user/user.go, avatar.go and counts.go. */
@Controller('users/me')
export class UserController {
  constructor(
    private readonly users: UserService,
    @Inject(WORKOUTS) private readonly workouts: Workouts,
    private readonly clock: Clock,
  ) {}

  @Get()
  getMe(@AccountId() accountId: string): Promise<Me> {
    return this.users.me(accountId);
  }

  @Patch()
  update(@AccountId() accountId: string, @Body(new ZodValidationPipe(updateMeSchema)) body: UpdateMe): Promise<Me> {
    return this.users.update(accountId, body);
  }

  /** Sets the caller's avatar, replacing any earlier one. The file is the "file" field of a multipart form. */
  @Put('avatar')
  @AcceptsUpload()
  setAvatar(@AccountId() accountId: string, @UploadedImage() avatar: Upload<ImageType>): Promise<Me> {
    return this.users.setAvatar(accountId, avatar);
  }

  @Delete('avatar')
  removeAvatar(@AccountId() accountId: string): Promise<Me> {
    return this.users.removeAvatar(accountId);
  }

  /** The caller's avatar. Its URL changes whenever it does, so clients may cache it forever. */
  @Get('avatar')
  @Immutable()
  async avatar(@AccountId() accountId: string): Promise<StreamableFile> {
    return storedFile(await this.users.avatar(accountId));
  }

  /** The caller's Profile counts, with weeks starting on Monday in ?timeZone, the IANA time zone the User is in, or UTC's without one. */
  @Get('counts')
  counts(
    @AccountId() accountId: string,
    @Query(new ZodValidationPipe(profileCountsQuerySchema)) { timeZone }: ProfileCountsQuery,
  ): Promise<ProfileCounts> {
    return this.workouts.profileCounts(accountId, timeZone ?? UTC, this.clock.now());
  }
}
