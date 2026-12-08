import busboy from 'busboy';
import type { Request } from 'express';

import { ApiError } from '../exceptions/api-error';

/** The most an uploaded file may be: an avatar, an Exercise's media or a Post's Progress photo. */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Room for the multipart boundaries and headers around the file. */
const MAX_UPLOAD_BODY_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;

function missingFile(): ApiError {
  return new ApiError(400, 'missing_file', 'Send the file as the "file" field of a multipart form.');
}

function tooLarge(): ApiError {
  return new ApiError(413, 'media_too_large', 'Files must be 10 MB or smaller.');
}

/**
 * Reads the bytes of the "file" field of the request's multipart form, at
 * most MAX_UPLOAD_BYTES, as the Go API's httpx.ReadUploadedFile did: a
 * request that isn't a multipart form, or has no non-empty "file" field, is
 * missing_file; a file or body too big is media_too_large. Other fields are
 * skipped, and only the first "file" field counts.
 */
export function readUploadedFile(req: Request): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let form: busboy.Busboy;
    try {
      form = busboy({
        headers: req.headers,
        // One byte over the limit, to tell a file at the limit from one past it.
        limits: { fileSize: MAX_UPLOAD_BYTES + 1, fieldSize: MAX_UPLOAD_BYTES + 1 },
        // A part without a filename is a field, which busboy decodes to a
        // string. Latin-1 maps each byte to one character, so the "file"
        // field's bytes survive the trip; see the 'field' handler.
        defCharset: 'latin1',
      });
    } catch {
      reject(missingFile());
      return;
    }

    let settled = false;
    let taken = false;
    const settle = (result: Buffer | ApiError) => {
      if (settled) return;
      settled = true;
      if (result instanceof ApiError) {
        // Stop parsing, and drain whatever the client still sends.
        req.unpipe(form);
        req.resume();
        reject(result);
      } else {
        resolve(result);
      }
    };
    const accept = (data: Buffer) => {
      if (data.length > MAX_UPLOAD_BYTES) settle(tooLarge());
      else if (data.length === 0) settle(missingFile());
      else settle(data);
    };

    let received = 0;
    req.on('data', (chunk: Buffer) => {
      received += chunk.length;
      if (received > MAX_UPLOAD_BODY_BYTES) settle(tooLarge());
    });

    form.on('file', (name, stream) => {
      if (name !== 'file' || taken) {
        stream.resume();
        return;
      }
      taken = true;
      const parts: Buffer[] = [];
      stream.on('data', (part: Buffer) => parts.push(part));
      stream.on('end', () => accept(Buffer.concat(parts)));
    });
    // Go read a "file" part whether or not it had a filename.
    form.on('field', (name, value, info) => {
      if (name !== 'file' || taken) return;
      taken = true;
      if (info.valueTruncated) settle(tooLarge());
      // Wrong only for a part that names another charset, which busboy
      // doesn't report: no client sends a file that way.
      else accept(Buffer.from(value, 'latin1'));
    });
    form.on('error', () => settle(missingFile()));
    form.on('close', () => settle(missingFile()));
    req.pipe(form);
  });
}

/** The content types an uploaded image may be. */
export type ImageType = 'image/png' | 'image/jpeg' | 'image/webp';

/** The content types an uploaded file may be: an image, or an animated GIF. */
export type MediaType = ImageType | 'image/gif';

/**
 * The content type of an uploaded file, sniffed from its bytes as Go's
 * http.DetectContentType sniffed it, if it is a PNG, JPEG, WebP or GIF image.
 */
export function mediaType(data: Buffer): MediaType | undefined {
  if (startsWith(data, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(data, 0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  // "RIFF", four bytes of length, then "WEBPVP".
  if (startsWith(data, 0, [...Buffer.from('RIFF')]) && startsWith(data, 8, [...Buffer.from('WEBPVP')])) {
    return 'image/webp';
  }
  if (startsWith(data, 0, [...Buffer.from('GIF87a')]) || startsWith(data, 0, [...Buffer.from('GIF89a')])) {
    return 'image/gif';
  }
  return undefined;
}

/**
 * The content type of an uploaded image: a PNG, JPEG or WebP image, sniffed
 * as mediaType() sniffs it. Anything else is unsupported_media_type.
 */
export function imageType(data: Buffer): ImageType {
  const type = mediaType(data);
  if (type === undefined || type === 'image/gif') {
    throw new ApiError(415, 'unsupported_media_type', 'Upload a PNG, JPEG or WebP image.');
  }
  return type;
}

function startsWith(data: Buffer, offset: number, bytes: number[]): boolean {
  return data.length >= offset + bytes.length && bytes.every((byte, i) => data[offset + i] === byte);
}
