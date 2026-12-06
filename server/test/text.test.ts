import { charCount, trimSpace } from '../src/platform/http/text';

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

// Go's utf8.RuneCountInString: code points, so an emoji is one, not two UTF-16 units.
test.each([
  ['', 0],
  ['abc', 3],
  ['café', 4],
  ['💪💪', 2],
])('counts %j as %i characters', (input, want) => {
  expect(charCount(input)).toBe(want);
});
