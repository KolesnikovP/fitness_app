import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** A request whose token the AuthGuard has verified. */
export interface AuthenticatedRequest extends Request {
  accountId?: string;
}

/** The caller's account ID, on a route that isn't @Public(). */
export const AccountId = createParamDecorator((_data: unknown, context: ExecutionContext): string => {
  const accountId = context.switchToHttp().getRequest<AuthenticatedRequest>().accountId;
  if (!accountId) throw new Error('@AccountId() on a route without a verified token');
  return accountId;
});
