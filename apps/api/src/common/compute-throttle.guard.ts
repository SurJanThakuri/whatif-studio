import { type CanActivate, type ExecutionContext, HttpException, Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { APP_ENV, type AppEnv } from '../config/env';

/**
 * Per-user fixed-window limit for the CPU-heavier calculation endpoints (simulations, sensitivity), so one
 * account cannot monopolise the engine. In memory, single instance (move to a shared store when scaling out).
 * Runs after the session guard because it is applied at route level.
 */
@Injectable()
export class ComputeThrottleGuard implements CanActivate {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(@Inject(APP_ENV) protected readonly env: AppEnv) {}

  protected limit(): number {
    return this.env.COMPUTE_RATE_LIMIT_PER_MIN;
  }

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const userId = req.auth?.userId;
    if (!userId) return true; // the session guard has already refused anonymous callers
    const now = Date.now();
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
    const entry = this.hits.get(userId);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(userId, { count: 1, resetAt: now + 60_000 });
      return true;
    }
    entry.count += 1;
    if (entry.count > this.limit()) {
      http.getResponse<Response>().setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      throw new HttpException('You’re calculating very quickly. Please wait a moment and try again.', 429);
    }
    return true;
  }
}

/** Dragging a slider fires many cheap, read-only calculations, so the playground has its own, higher limit. */
@Injectable()
export class PlaygroundThrottleGuard extends ComputeThrottleGuard {
  protected override limit(): number {
    return this.env.PLAYGROUND_RATE_LIMIT_PER_MIN;
  }
}
