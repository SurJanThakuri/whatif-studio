import { CanActivate, ExecutionContext, HttpException, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { DomainException } from '../../common/http-exception.filter';
import { IS_PUBLIC, RATE_LIMIT } from '../../common/auth.decorators';
import { APP_ENV, type AppEnv } from '../../config/env';
import { readCookie, sessionCookieName } from './cookies';
import { SessionService } from './session.service';

/** Default-deny: every route needs a valid session unless marked @Public(). A valid session is still attached on public routes. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    const token = readCookie(req, sessionCookieName(this.env.NODE_ENV === 'production'));
    const resolved = token ? await this.sessions.resolve(token) : null;
    if (resolved) req.auth = resolved;
    if (isPublic || resolved) return true;
    throw new DomainException(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence for cookie sessions: SameSite=Lax cookies plus standard-header origin verification.
 * State-changing requests must come from WEB_ORIGIN; browsers always send Origin on cross-origin
 * POST/PATCH/PUT/DELETE, and Sec-Fetch-Site: cross-site is rejected when Origin is absent.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    const origin = req.header('origin');
    const site = req.header('sec-fetch-site');
    const allowed = origin ? origin === this.env.WEB_ORIGIN : site !== 'cross-site';
    if (!allowed) throw new DomainException(403, 'CSRF_REJECTED', 'Request origin not allowed.');
    return true;
  }
}

/** Fixed-window in-memory limiter for auth endpoints (single instance; move to Redis when scaling out). */
@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.reflector.getAllAndOverride<boolean>(RATE_LIMIT, [context.getHandler(), context.getClass()]))
      return true;
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const now = Date.now();
    const windowMs = this.env.AUTH_RATE_LIMIT_WINDOW_SEC * 1000;
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
    const key = `${req.ip ?? 'unknown'}|${req.method} ${req.path}`;
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    entry.count += 1;
    if (entry.count > this.env.AUTH_RATE_LIMIT_MAX) {
      http.getResponse<Response>().setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      throw new HttpException('Too many attempts. Please wait and try again.', 429);
    }
    return true;
  }
}
