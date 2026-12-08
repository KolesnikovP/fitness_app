import type { Request } from 'express';

/** The most parameters a query may have before Go read none of them. */
const MAX_PARAMS = 10_000;

/**
 * The first value of a query parameter, or "" without one, as Go's
 * r.URL.Query().Get read it (net/url's parseQuery, go1.26): a pair with a
 * semicolon or a bad %-escape is dropped, and a query of more than 10,000
 * parameters reads as empty. Express would hand back an array for a
 * repeated parameter, and an object for name[key]=value.
 */
export function queryValue(req: Request, name: string): string {
  const url = req.originalUrl;
  const at = url.indexOf('?');
  if (at === -1) return '';
  const query = url.slice(at + 1);
  const pairs = query.split('&');
  if (pairs.length > MAX_PARAMS) return '';
  for (const pair of pairs) {
    if (pair === '' || pair.includes(';')) continue;
    const eq = pair.indexOf('=');
    const key = queryUnescape(eq === -1 ? pair : pair.slice(0, eq));
    const value = queryUnescape(eq === -1 ? '' : pair.slice(eq + 1));
    if (key === name && value !== undefined) return value;
  }
  return '';
}

/**
 * Go's url.QueryUnescape: "+" is a space, "%" takes two hex digits;
 * undefined for a bad escape. Unlike Go, bytes that aren't UTF-8 become
 * U+FFFD (see "Known differences from Go" in server/README.md).
 */
function queryUnescape(s: string): string | undefined {
  if (/%(?![0-9a-fA-F]{2})/.test(s)) return undefined;
  const bytes = Buffer.from(s.replaceAll('+', ' '), 'utf8');
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0x25) {
      out.push(parseInt(bytes.subarray(i + 1, i + 3).toString('latin1'), 16));
      i += 2;
    } else {
      out.push(bytes[i]);
    }
  }
  return Buffer.from(out).toString('utf8');
}
