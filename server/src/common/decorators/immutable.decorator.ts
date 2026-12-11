import { UseInterceptors } from '@nestjs/common';

import { ImmutableInterceptor } from '../interceptors/immutable.interceptor';

/**
 * Lets clients cache a route's reply for good: for a stored file whose URL
 * changes whenever it does, as an avatar's does. An error isn't cached.
 */
export const Immutable = () => UseInterceptors(ImmutableInterceptor);
