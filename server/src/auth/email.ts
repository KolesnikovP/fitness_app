import { isIP } from 'node:net';

// Go's sign-up accepted an email when net/mail.ParseAddress read it as a bare
// address and gave it back unchanged: "a@b.c", but not "Name <a@b.c>" or
// "a@b.c (note)". That leaves a dot-atom, @, then a dot-atom or an IP address
// in brackets. A quoted local part ("a b"@c.d) never comes back unchanged, as
// Go unquotes it, so it is refused. Like Go, atoms may hold any non-ASCII
// character.

/** atext: letters, digits, these symbols, and any non-ASCII character. */
const ATEXT = "[A-Za-z0-9!#$%&'*+\\-/=?^_`{|}~\\u0080-\\u{10FFFF}]";
const DOT_ATOM = `${ATEXT}+(?:\\.${ATEXT}+)*`;
const ADDRESS = new RegExp(`^${DOT_ATOM}@(?:${DOT_ATOM}|\\[([^\\]]*)\\])$`, 'u');

export function isEmailAddress(email: string): boolean {
  const match = ADDRESS.exec(email);
  if (!match) return false;
  const literal = match[1];
  // Node's isIP takes a zone (fe80::1%eth0), which Go's net/mail refuses.
  return literal === undefined || (!literal.includes('%') && isIP(literal) !== 0);
}
