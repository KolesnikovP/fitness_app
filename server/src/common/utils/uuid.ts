/** Where the 16 hex pairs start in xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx. */
const HYPHENATED_PAIR_OFFSETS = [0, 2, 4, 6, 9, 11, 14, 16, 19, 21, 24, 26, 28, 30, 32, 34];

/**
 * A UUID in its lowercase hyphenated form, read as Go's uuid.Parse
 * (github.com/google/uuid v1.6.0) read the ids in the API's paths: hyphenated,
 * prefixed with urn:uuid:, wrapped in braces (which it never checked) or as
 * 32 hex digits. Undefined for anything else. Lengths count bytes, as in Go.
 */
export function parseUuid(input: string): string | undefined {
  let s = Buffer.from(input, 'utf8');
  switch (s.length) {
    case 36:
      break;
    case 36 + 9:
      if (s.subarray(0, 9).toString('latin1').toLowerCase() !== 'urn:uuid:') return undefined;
      s = s.subarray(9);
      break;
    case 36 + 2:
      s = s.subarray(1);
      break;
    case 32:
      return formatUuid(
        s,
        [...Array(16).keys()].map((i) => i * 2),
      );
    default:
      return undefined;
  }
  if ([8, 13, 18, 23].some((i) => s[i] !== 0x2d)) return undefined;
  return formatUuid(s, HYPHENATED_PAIR_OFFSETS);
}

/** The hex pairs at offsets as a hyphenated UUID, or undefined if any isn't hex. */
function formatUuid(s: Buffer, offsets: number[]): string | undefined {
  const pairs = offsets.map((i) => s.subarray(i, i + 2).toString('latin1'));
  if (!pairs.every((pair) => /^[0-9a-fA-F]{2}$/.test(pair))) return undefined;
  const digits = pairs.join('').toLowerCase();
  return [digits.slice(0, 8), digits.slice(8, 12), digits.slice(12, 16), digits.slice(16, 20), digits.slice(20)].join(
    '-',
  );
}
