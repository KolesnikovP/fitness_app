import { StreamableFile } from '@nestjs/common';

/** A stored file, to return from a handler: its bytes, with its content type and length. */
export function storedFile({ contentType, data }: { contentType: string; data: Buffer }): StreamableFile {
  return new StreamableFile(data, { type: contentType, length: data.length });
}
