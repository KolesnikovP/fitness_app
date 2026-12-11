import { NotFoundException, Param, ParseUUIDPipe, type PipeTransform } from '@nestjs/common';

/** Ids are stored in lower case; a client may send one in either. */
const lowerCase: PipeTransform<string, string> = { transform: (value) => value.toLowerCase() };

/**
 * The id in the path parameter name, in lower case: a UUID as ParseUUIDPipe
 * takes it, 8-4-4-4-12 hex digits of version 1 to 8 with the RFC variant, or
 * the nil or max UUID. Any other value is 404 not_found, as an id that
 * doesn't exist is, so ids stay opaque to the client.
 */
export const IdParam = (name: string): ParameterDecorator =>
  Param(name, new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException('Not found.') }), lowerCase);
