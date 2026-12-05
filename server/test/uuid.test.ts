import { parseUuid } from '../src/platform/http/uuid';

const ID = '0123abcd-4567-89ef-0123-456789abcdef';

// Every form Go's uuid.Parse (github.com/google/uuid v1.6.0) took a path's id in.
test.each([
  [ID, ID],
  [ID.toUpperCase(), ID],
  [`urn:uuid:${ID}`, ID],
  [`URN:UUID:${ID}`, ID],
  [`{${ID}}`, ID],
  // Go never checked the braces, only skipped the first and last bytes.
  [`x${ID}y`, ID],
  [ID.replaceAll('-', ''), ID],
])('reads %s', (input, want) => {
  expect(parseUuid(input)).toBe(want);
});

test.each([
  ['not-a-uuid'],
  [''],
  [ID.slice(1)],
  [`urn:uuie:${ID}`],
  [ID.replace('-', '_')],
  [ID.replace('a', 'g')],
  [`${ID.replaceAll('-', '').slice(1)}g`],
  // é is two bytes: 36 bytes long, but not a UUID.
  [`é${ID.slice(2)}`],
])('refuses %s', (input) => {
  expect(parseUuid(input)).toBeUndefined();
});
