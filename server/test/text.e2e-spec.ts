import { charCount } from '../src/common/utils/text';

// Code points, so an emoji is one character, not two UTF-16 units.
test.each([
  ['', 0],
  ['abc', 3],
  ['café', 4],
  ['💪💪', 2],
])('counts %j as %i characters', (input, want) => {
  expect(charCount(input)).toBe(want);
});
