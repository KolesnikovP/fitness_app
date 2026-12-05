import { trimSpace } from '../src/platform/http/trim-space';

// Go's strings.TrimSpace trims what unicode.IsSpace calls space.
test.each([
  ['  a b  ', 'a b'],
  ['\t\n\v\f\r a  ', 'a'],
  ['\u0085a\u0085', 'a'],
  [' 　a     ', 'a'],
  // Not space to Go, though JS's trim() strips it.
  ['﻿a﻿', '﻿a﻿'],
  ['​a', '​a'],
  ['', ''],
])('trims %j to %j', (input, want) => {
  expect(trimSpace(input)).toBe(want);
});
