import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { type Observable, tap } from 'rxjs';

/** Sets the reply's Cache-Control once the handler has returned, so an error never carries it. */
@Injectable()
class ImmutableInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const res = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(tap(() => res.setHeader('Cache-Control', 'private, max-age=31536000, immutable')));
  }
}

/**
 * Lets clients cache a route's reply for good: for a stored file whose URL
 * changes whenever it does, as an avatar's does. Only a reply the handler
 * returns carries it, never an error: @Header would set it on both.
 */
export const Immutable = () => UseInterceptors(ImmutableInterceptor);
