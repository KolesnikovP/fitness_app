import { StreamableFile } from '@nestjs/common';

import type { Upload } from '../decorators/upload.decorator';

/** A stored file, to return from a handler: its bytes, with its content type and length. */
export function storedFile({ contentType, data }: Upload): StreamableFile {
  return new StreamableFile(data, { type: contentType, length: data.length });
}
