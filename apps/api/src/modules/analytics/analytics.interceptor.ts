import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { tap, type Observable } from 'rxjs';
import { AnalyticsService, type EventName } from './analytics.service';

const P = '/api/v1';
const RULES: Array<{ method: string; path: string; event: EventName; when?: (body: unknown) => boolean }> = [
  { method: 'POST', path: `${P}/auth/register`, event: 'account_created' },
  {
    method: 'PATCH',
    path: `${P}/users/me`,
    event: 'onboarding_completed',
    when: (b) => (b as { completeOnboarding?: unknown })?.completeOnboarding === true,
  },
  { method: 'POST', path: `${P}/decisions`, event: 'decision_created' },
  { method: 'POST', path: `${P}/decisions/:id/options`, event: 'option_added' },
  { method: 'POST', path: `${P}/decisions/:id/scenarios`, event: 'scenario_created' },
  { method: 'POST', path: `${P}/decisions/:id/simulations`, event: 'simulation_completed' },
  {
    method: 'POST',
    path: `${P}/decisions/:id/scenarios/:scenarioId/simulations`,
    event: 'simulation_completed',
  },
  { method: 'GET', path: `${P}/decisions/:id/results`, event: 'comparison_viewed' },
  { method: 'GET', path: `${P}/decisions/:id/scenarios/:scenarioId/results`, event: 'comparison_viewed' },
  { method: 'PUT', path: `${P}/decisions/:id/outcome`, event: 'outcome_recorded' },
  { method: 'POST', path: `${P}/decisions/:id/reviews`, event: 'review_completed' },
  { method: 'POST', path: `${P}/decisions/:id/exports`, event: 'export_created' },
];

/** Observes successful responses only; reads route + a few enum fields, never request or response text. */
@Injectable()
export class AnalyticsInterceptor implements NestInterceptor {
  constructor(private readonly analytics: AnalyticsService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const route = (req.route as { path?: string } | undefined)?.path;
    const rule = RULES.find((r) => r.method === req.method && r.path === route);
    if (!rule || (rule.when && !rule.when(req.body))) return next.handle();
    return next.handle().pipe(
      tap((res) => {
        const body = (res ?? {}) as { user?: { id?: string }; category?: string; kind?: string };
        const userId = req.auth?.userId ?? body.user?.id;
        if (userId)
          void this.analytics.track(rule.event, userId, { category: body.category, kind: body.kind });
      }),
    );
  }
}
