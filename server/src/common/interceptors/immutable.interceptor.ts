import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';
import { type Observable, tap } from 'rxjs';

/**
 * Lets clients cache a reply for good, setting its Cache-Control once the
 * handler has returned, so an error never carries it (@Header would set it
 * on both). For a stored file whose URL changes whenever it does.
 */
@Injectable()
export class ImmutableInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const res = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(tap(() => res.setHeader('Cache-Control', 'private, max-age=31536000, immutable')));
  }
}
