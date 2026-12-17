import { createHmac } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { APP_ENV, type AppEnv } from '../../config/env';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

export const EVENT_NAMES = [
  'account_created',
  'onboarding_completed',
  'decision_created',
  'option_added',
  'scenario_created',
  'simulation_completed',
  'comparison_viewed',
  'outcome_recorded',
  'review_completed',
  'export_created',
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/** The only properties that may ever be stored, each limited to a fixed set of values. */
const PROP_ALLOW: Partial<Record<EventName, Record<string, readonly string[]>>> = {
  decision_created: { category: ['CAREER', 'EDUCATION', 'PURCHASE', 'CUSTOM'] },
  export_created: { kind: ['ASSUMPTIONS_CSV', 'SNAPSHOTS_CSV', 'COMPARISON_CSV', 'SUMMARY_PDF'] },
};

/**
 * First-party, aggregate-oriented events. The subject is a keyed hash (so rows cannot be tied back to an
 * account without the server secret), the date has day precision, and properties are whitelisted enums.
 * Never titles, text, amounts, emails or ids. Off unless ANALYTICS_ENABLED; failures never affect a request.
 */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  subject(userId: string): string {
    return createHmac('sha256', this.env.ANALYTICS_SALT ?? '')
      .update(userId)
      .digest('hex')
      .slice(0, 32);
  }

  async track(name: EventName, userId: string, props: Record<string, unknown> = {}): Promise<void> {
    if (!this.env.ANALYTICS_ENABLED || !this.env.ANALYTICS_SALT) return;
    const allowed = PROP_ALLOW[name] ?? {};
    const clean: Record<string, string> = {};
    for (const [k, values] of Object.entries(allowed)) {
      const v = props[k];
      if (typeof v === 'string' && values.includes(v)) clean[k] = v;
    }
    try {
      await this.prisma.analyticsEvent.create({
        data: {
          subject: this.subject(userId),
          name,
          day: new Date(new Date().toISOString().slice(0, 10)),
          props: clean,
        },
      });
    } catch {
      /* analytics must never break a request */
    }
  }
}
