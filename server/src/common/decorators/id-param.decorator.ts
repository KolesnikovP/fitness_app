import { NotFoundException, Param, ParseUUIDPipe, type PipeTransform } from '@nestjs/common';

/** Ids are stored in lower case; a client may send one in either. */
const lowerCase: PipeTransform<string, string> = { transform: (value) => value.toLowerCase() };

/**
 * The id in the path parameter name, a UUID in its canonical form, in lower
 * case. Any other value is 404 not_found, as an id that doesn't exist is, so
 * ids stay opaque to the client.
 */
export const IdParam = (name: string): ParameterDecorator =>
  Param(name, new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException('Not found.') }), lowerCase);
