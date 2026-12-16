import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';

export interface AuthContext {
  userId: string;
  sessionId: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}

export const IS_PUBLIC = 'isPublic';
/** Opts a route out of the default-deny session guard. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const RATE_LIMIT = 'rateLimit';
/** Applies the strict auth rate limit to a route. */
export const AuthRateLimited = () => SetMetadata(RATE_LIMIT, true);

/**
 * The authenticated principal. Every user-owned query MUST be scoped by `userId`
 * (e.g. `where: { id, ownerUserId: auth.userId }`) — never by a client-supplied owner.
 */
export const Auth = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthContext => {
  const req = ctx.switchToHttp().getRequest<Request>();
  if (!req.auth) throw new Error('Auth() used on a route without an authenticated session');
  return req.auth;
});
