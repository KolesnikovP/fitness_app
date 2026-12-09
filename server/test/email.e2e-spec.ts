import { isEmailAddress } from '../src/auth/email';

// Each expected answer is what the Go API's normaliseEmail (net/mail's
// ParseAddress, read back unchanged) gave for the same input.
test.each([
  ['a@b.c', true],
  ['a@b', true],
  ['first.last+tag@example.com', true],
  ['a@-b.c', true],
  ['jörg@exämple.de', true],
  ['a@[1.2.3.4]', true],
  ['a@[::1]', true],
  ['a@[2001:db8::1]', true],
  ['', false],
  ['not-an-email', false],
  ['Name <a@b.c>', false],
  ['a@b.c (note)', false],
  ['a b@c.d', false],
  ['a\t@b.c', false],
  ['.a@b.c', false],
  ['a.@b.c', false],
  ['a..b@c.d', false],
  ['a@b..c', false],
  ['a@b.c.', false],
  ['@b.c', false],
  ['a@', false],
  ['a@@b.c', false],
  ['a@b,c@d.e', false],
  ['"a b"@c.d', false],
  ['"ab"@c.d', false],
  ['"a\\"b"@c.d', false],
  ['a@[]', false],
  ['a@[x]', false],
  ['a@[1.2.3]', false],
  ['a@[1.2.3.256]', false],
  ['a@[01.2.3.4]', false],
  ['a@[ 1.2.3.4]', false],
  ['a@[IPv6:::1]', false],
  ['a@[fe80::1%eth0]', false],
  ['a@b.[c]', false],
])('%j is an email address: %s', (email, want) => {
  expect(isEmailAddress(email)).toBe(want);
});
