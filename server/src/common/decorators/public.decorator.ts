import { SetMetadata } from '@nestjs/common';

/** The metadata key @Public() sets, which the AuthGuard reads. */
export const IS_PUBLIC = Symbol('IS_PUBLIC');

/** Lets a route be called without a token. Every other route needs one. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
