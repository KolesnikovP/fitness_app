import {
  FileTypeValidator,
  MaxFileSizeValidator,
  ParseFilePipe,
  type PipeTransform,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';

import { ApiError } from '../exceptions/api-error';
import { MAX_UPLOAD_BYTES, mediaTooLarge, missingFile, UploadInterceptor } from '../interceptors/upload.interceptor';

/** The content types an uploaded image may be. */
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

/** The content types an uploaded file may be: an image, or an animated GIF. */
const MEDIA_TYPES = [...IMAGE_TYPES, 'image/gif'] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

/** An uploaded file, of the content type its bytes show. */
export interface Upload<T extends string = string> {
  contentType: T;
  data: Buffer;
}

/** Reads the request's "file" field, for @UploadedImage() or @UploadedMedia() to check. */
export const AcceptsUpload = () => UseInterceptors(UploadInterceptor);

const toUpload: PipeTransform<Express.Multer.File, Upload> = {
  transform: (file) => ({ contentType: file.mimetype, data: file.buffer }),
};

/**
 * The uploaded file as an Upload, if it is one of types, told from its
 * bytes. Each rule is its own ParseFilePipe, so each failure has its own
 * code: no file is missing_file, one over MAX_UPLOAD_BYTES media_too_large,
 * and one of another type, an empty one included, unsupported_media_type.
 */
function uploaded(types: readonly string[], typeMessage: string): ParameterDecorator {
  // Content types hold no regex metacharacters but the '/', which needs no escape.
  const fileType = new RegExp(`^(${types.join('|')})$`);
  return UploadedFile(
    new ParseFilePipe({ exceptionFactory: missingFile }),
    new ParseFilePipe({
      // The validator takes sizes under maxSize.
      validators: [new MaxFileSizeValidator({ maxSize: MAX_UPLOAD_BYTES + 1 })],
      exceptionFactory: mediaTooLarge,
    }),
    new ParseFilePipe({
      // The file's mimetype becomes the type its bytes show, not the one the client sent.
      validators: [new FileTypeValidator({ fileType, overrideMimeType: true })],
      exceptionFactory: () => new ApiError(415, 'unsupported_media_type', typeMessage),
    }),
    toUpload,
  );
}

/** The uploaded file of an @AcceptsUpload() route, as an Upload<ImageType>: a PNG, JPEG or WebP image. */
export const UploadedImage = () => uploaded(IMAGE_TYPES, 'Upload a PNG, JPEG or WebP image.');

/** The uploaded file of an @AcceptsUpload() route, as an Upload<MediaType>: an image, or a GIF. */
export const UploadedMedia = () => uploaded(MEDIA_TYPES, 'Upload a PNG, JPEG, WebP or GIF image.');
