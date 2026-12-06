import type { Request } from 'express';

import { queryValue } from '../src/platform/http/query';

const at = (originalUrl: string) => ({ originalUrl }) as Request;

// Go's r.URL.Query().Get, as net/url's parseQuery (go1.26) reads a query.
test.each([
  ['/x?q=a', 'a'],
  ['/x?q=a&q=b', 'a'],
  ['/x', ''],
  ['/x?q=', ''],
  ['/x?q', ''],
  ['/x?q=a+b%20c', 'a b c'],
  ['/x?q=50%25', '50%'],
  ['/x?q[]=a', ''],
  ['/x?%71=a', 'a'],
  ['/x?q=caf%C3%A9', 'café'],
  // A pair with a bad escape is dropped, as is one with a semicolon.
  ['/x?q=%zz', ''],
  ['/x?q=%zz&q=b', 'b'],
  ['/x?q=a;b', ''],
  ['/x?q=a;b&q=c', 'c'],
  ['/x?q=a%3Bb', 'a;b'],
  // Past 10,000 parameters Go read none.
  [`/x?q=a${'&'.repeat(10_000)}`, ''],
  [`/x?q=a${'&'.repeat(9_999)}`, 'a'],
])('reads %s as %j', (url, want) => {
  expect(queryValue(at(url), 'q')).toBe(want);
});

// A known difference from Go, which passed the raw byte on (server/README.md).
test('reads an escape that is not UTF-8 as U+FFFD', () => {
  expect(queryValue(at('/x?q=%FF'), 'q')).toBe('�');
});
