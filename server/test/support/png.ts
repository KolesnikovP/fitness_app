import { crc32, deflateSync } from 'node:zlib';

/**
 * A tiny 2×2 RGBA PNG with one pixel of fill, so two fills make two
 * different files. The port of the Go tests' testutil.PNG.
 */
export function png(fill: [r: number, g: number, b: number, a: number]): Buffer {
  const width = 2;
  const height = 2;
  // Each row starts with filter type 0 (none), then 4 bytes a pixel.
  const rows = Buffer.alloc(height * (1 + width * 4));
  rows.set(fill, 1);

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8 bits a channel, RGBA, no interlace.

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
}
