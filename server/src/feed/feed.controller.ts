import { Body, Controller, Delete, Get, Patch, Put, type StreamableFile } from '@nestjs/common';
import { type Post, type PostList, type UpdatePost, updatePostSchema } from '@fitness/contracts';

import { AccountId } from '../common/decorators/account-id.decorator';
import { IdParam } from '../common/decorators/id-param.decorator';
import { Immutable } from '../common/decorators/immutable.decorator';
import { AcceptsUpload, type ImageType, type Upload, UploadedImage } from '../common/decorators/upload.decorator';
import { storedFile } from '../common/utils/stored-file';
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
  @AcceptsUpload()
  setPhoto(
    @AccountId() callerId: string,
    @IdParam('id') id: string,
    @UploadedImage() photo: Upload<ImageType>,
  ): Promise<Post> {
    return this.feed.setPhoto(callerId, id, photo);
  }

  @Delete(':id/photo')
  removePhoto(@AccountId() callerId: string, @IdParam('id') id: string): Promise<Post> {
    return this.feed.removePhoto(callerId, id);
  }

  /** A Post's Progress photo. Its URL changes whenever it does, so clients may cache it forever. */
  @Get(':id/photo')
  @Immutable()
  async photo(@AccountId() callerId: string, @IdParam('id') id: string): Promise<StreamableFile> {
    return storedFile(await this.feed.photo(callerId, id));
  }
}
