import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  Injectable,
  PayloadTooLargeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Observable } from 'rxjs';

import { ApiError } from '../exceptions/api-error';

/** The most an uploaded file may be: an avatar, an Exercise's media or a Post's Progress photo. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function missingFile(): ApiError {
  return new ApiError(400, 'missing_file', 'Send the file as the "file" field of a multipart form.');
}

export function mediaTooLarge(): ApiError {
  return new ApiError(413, 'media_too_large', 'Files must be 10 MB or smaller.');
}

/**
 * Reads the "file" field of a multipart form into memory, stopping at
 * MAX_UPLOAD_BYTES: FileInterceptor, with the errors it reports as Nest
 * exceptions in the API's codes. A file past the limit is media_too_large;
 * a form FileInterceptor refuses (a malformed one, a file in another field,
 * a second "file") is missing_file. A request that isn't a multipart form
 * passes with no file, for the file's pipes to refuse.
 */
@Injectable()
export class UploadInterceptor extends FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }) {
  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      // Only reading the form throws here: the handler's errors come through the Observable.
      return await super.intercept(context, next);
    } catch (err) {
      if (err instanceof PayloadTooLargeException) throw mediaTooLarge();
      if (err instanceof HttpException) throw missingFile();
      throw err;
    }
  }
}
