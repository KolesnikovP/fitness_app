import { type CanActivate, createParamDecorator, type ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { ApiError } from '../platform/http/api-error';
import { Tokens } from './tokens';

const IS_PUBLIC = Symbol('IS_PUBLIC');

/** Lets a route be called without a token. Every other route needs one. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** The 401 for a request without a valid token, or whose account is gone. */
export function unauthorized(): ApiError {
  return new ApiError(401, 'unauthorized', 'Log in to continue.');
}

interface AuthenticatedRequest extends Request {
  accountId?: string;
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

/** The caller's account ID, on a route that isn't @Public(). */
export const AccountId = createParamDecorator((_data: unknown, context: ExecutionContext): string => {
  const accountId = context.switchToHttp().getRequest<AuthenticatedRequest>().accountId;
  if (!accountId) throw new Error('@AccountId() on a route without a verified token');
  return accountId;
});
