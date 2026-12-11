/**
 * The first bytes of a JPEG: its start-of-image marker and a JFIF header.
 * Enough for the server to tell it is a JPEG, which is all a test of
 * uploads needs.
 */
export function jpeg(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00,
    0x00, 0xff, 0xd9,
  ]);
}

/** The header of a lossless WebP: "RIFF", the size, "WEBP" and a "VP8L" chunk. */
export function webp(): Buffer {
  const chunk = Buffer.from([0x2f, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const body = Buffer.concat([Buffer.from('WEBPVP8L', 'ascii'), Buffer.from([chunk.length, 0, 0, 0]), chunk]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from('RIFF', 'ascii'), size, body]);
}
