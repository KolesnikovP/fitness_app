/**
 * A tiny 1×1 two-frame animated GIF, standing in for the Go tests'
 * gif.EncodeAll of two 2×2 frames: what matters is that it is a real GIF.
 */
export function gif(): Buffer {
  // A Graphic Control Extension with a 10/100 s delay, then a frame of one black pixel.
  const frame = [
    [0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00],
    [0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00],
    [0x02, 0x02, 0x44, 0x01, 0x00],
  ].flat();
  return Buffer.concat([
    Buffer.from('GIF89a', 'ascii'),
    // 1×1 screen, a global color table of two colors: black and white.
    Buffer.from([0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff]),
    Buffer.from(frame),
    Buffer.from(frame),
    Buffer.from([0x3b]),
  ]);
}
