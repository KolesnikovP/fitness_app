import { invalidJson } from '../exceptions/api-error';

/**
 * A body whose first JSON value was followed by more data. Go decoded the
 * value first, so a value the schema refuses is still invalid_json; only one
 * it takes is refused for the data after it (ZodBody).
 */
export class TrailingData {
  constructor(readonly value: unknown) {}
}

/**
 * Reads a request body as Go's json.Decoder read it: the first JSON value,
 * then, if more follows, a TrailingData. Data that begins with } or ] doesn't
 * count, as json.Decoder.More didn't count it. An empty body is undefined.
 * Throws invalid_json when there's no first value to read.
 */
export function readJsonBody(text: string): unknown {
  if (text.length === 0) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // Read only the first value below.
  }
  const end = endOfFirstValue(text);
  if (end === undefined) throw invalidJson();
  let value: unknown;
  try {
    value = JSON.parse(text.slice(0, end));
  } catch {
    throw invalidJson();
  }
  const next = text[skipSpace(text, end)];
  return next === undefined || next === '}' || next === ']' ? value : new TrailingData(value);
}

/**
 * Where the first value in text ends, for an object, an array or null: the
 * only values ZodBody can take. Undefined for any other, which it refuses
 * whatever follows, as Go refused to decode one into a struct.
 */
function endOfFirstValue(text: string): number | undefined {
  const start = skipSpace(text, 0);
  if (text.startsWith('null', start)) return start + 4;
  if (text[start] !== '{' && text[start] !== '[') return undefined;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
    } else if (c === '{' || c === '[') {
      depth++;
    } else if (c === '}' || c === ']') {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return undefined;
}

/** Where the first byte that isn't JSON whitespace is, from i on. */
function skipSpace(text: string, i: number): number {
  while (i < text.length && ' \t\r\n'.includes(text[i])) i++;
  return i;
}
