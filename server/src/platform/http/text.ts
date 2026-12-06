/**
 * What Go's unicode.IsSpace calls space. JS's \s differs: it takes U+FEFF,
 * and leaves out U+0085.
 */
const SPACE = '[\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
const EDGES = new RegExp(`^${SPACE}+|${SPACE}+$`, 'g');

/** s without leading and trailing space, as Go's strings.TrimSpace trimmed it. */
export function trimSpace(s: string): string {
  return s.replace(EDGES, '');
}

/** The characters (code points) in s, as Go's utf8.RuneCountInString and Postgres's length() count them. */
export function charCount(s: string): number {
  return [...s].length;
}
