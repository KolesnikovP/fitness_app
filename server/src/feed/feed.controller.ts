import { Body, Controller, Delete, Get, Patch, Put, Req, Res } from '@nestjs/common';
import { type Post, type PostList, type UpdatePost, updatePostSchema } from '@fitness/contracts';
import type { Request, Response } from 'express';

import { AccountId } from '../common/decorators/account-id.decorator';
import { IdParam } from '../common/decorators/id-param.decorator';
import { sendImmutable } from '../common/utils/send-immutable';
import { imageType, readUploadedFile } from '../common/utils/upload';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { FeedService } from './feed.service';

/**
 * Ported from backend/internal/feed/feed.go and photo.go. A path's id that
 * isn't the caller's finished Session is post_not_found.
 */
@Controller('posts')
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get()
  list(@AccountId() callerId: string): Promise<PostList> {
    return this.feed.list(callerId);
  }

  @Get(':id')
  get(@AccountId() callerId: string, @IdParam('id') id: string): Promise<Post> {
    return this.feed.get(callerId, id);
  }

  @Patch(':id')
  update(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @Body(new ZodValidationPipe(updatePostSchema)) body: UpdatePost,
  ): Promise<Post> {
    return this.feed.update(callerId, id, body);
  }

  /** Sets a Post's Progress photo, replacing any earlier one. The file is the "file" field of a multipart form. */
  @Put(':id/photo')
  setPhoto(@AccountId() callerId: string, @IdParam('id') id: string, @Req() req: Request): Promise<Post> {
    return this.feed.setPhoto(callerId, id, async () => {
      const data = await readUploadedFile(req);
      return { contentType: imageType(data), data };
    });
  }

  @Delete(':id/photo')
  removePhoto(@AccountId() callerId: string, @IdParam('id') id: string): Promise<Post> {
    return this.feed.removePhoto(callerId, id);
  }

  /** A Post's Progress photo. Its URL changes whenever it does, so clients may cache it forever. */
  @Get(':id/photo')
  async photo(@AccountId() callerId: string, @IdParam('id') id: string, @Res() res: Response): Promise<void> {
    sendImmutable(res, await this.feed.photo(callerId, id));
  }
}
