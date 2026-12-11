/** The characters (code points) in s, as Postgres's length() counts them. */
export function charCount(s: string): number {
  return [...s].length;
}

const collator = new Intl.Collator('en');

/**
 * Orders a and b as a person reads them in a sorted list: alphabetically,
 * with accented and capital letters beside their plain ones ("curl",
 * "écarté", "Zercher"). Pinned to English, so the order doesn't change with
 * the server's locale.
 */
export function compareText(a: string, b: string): number {
  return collator.compare(a, b);
}
