import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { AuthenticatedRequest } from '../common/decorators/account-id.decorator';
import { IS_PUBLIC } from '../common/decorators/public.decorator';
import { ApiError } from '../common/exceptions/api-error';
import { Tokens } from './tokens';

/** The 401 for a request without a valid token, or whose account is gone. */
export function unauthorized(): ApiError {
  return new ApiError(401, 'unauthorized', 'Log in to continue.');
}

/**
 * Rejects a request without a valid "Authorization: Bearer" token, unless
 * its route is @Public(), and keeps the caller's account ID for
 * @AccountId(). AuthModule installs it for every route.
 *
 * It only checks the token, not that the account still exists: a handler
 * that loads the account treats a missing one as unauthorized().
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: Tokens,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
    if (token === '') throw unauthorized();

    const accountId = await this.tokens.verify(token);
    if (!accountId) throw unauthorized();
    req.accountId = accountId;
    return true;
  }
}
