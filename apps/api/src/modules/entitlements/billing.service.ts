import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { APP_ENV, type AppEnv } from '../../config/env';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { BillingEvent } from './billing.provider';
import { PLANS } from './plans';

export type ApplyResult = 'APPLIED' | 'DUPLICATE' | 'STALE' | 'IGNORED';
const DAY_MS = 86_400_000;

/**
 * Turns verified provider events into entitlement grants, idempotently and in any order.
 *  - Duplicate delivery: `billing_events.provider_event_id` is unique, so a repeat changes nothing.
 *  - Out-of-order delivery: a grant remembers the provider time of the newest event applied; older events are
 *    recorded but ignored, and an event that arrives before the purchase creates the grant in its later state,
 *    so a late "started" can never revive a cancelled or refunded grant.
 *  - One grant per provider purchase (`external_ref` unique), so retries cannot duplicate entitlements.
 * There is deliberately no HTTP webhook route yet: nothing unauthenticated is exposed until an adapter can
 * verify signatures.
 */
@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async applyEvent(e: BillingEvent): Promise<ApplyResult> {
    if (!PLANS[e.plan] || e.plan === 'beta' || e.plan === 'free') return this.record(e, 'IGNORED');
    try {
      return await this.prisma.$transaction(async (tx) => {
        try {
          await tx.billingEvent.create({
            data: { providerEventId: e.eventId, type: e.type, occurredAt: e.occurredAt, outcome: 'APPLIED' },
          });
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return 'DUPLICATE';
          throw err;
        }
        const result = await this.apply(tx, e);
        if (result !== 'APPLIED') {
          await tx.billingEvent.update({ where: { providerEventId: e.eventId }, data: { outcome: result } });
        }
        return result;
      });
    } catch (err) {
      // two different events for a new purchase raced to create the grant: the loser is retried once
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
        return this.applyEvent(e);
      throw err;
    }
  }

  private async record(e: BillingEvent, outcome: string): Promise<ApplyResult> {
    await this.prisma.billingEvent
      .create({ data: { providerEventId: e.eventId, type: e.type, occurredAt: e.occurredAt, outcome } })
      .catch(() => undefined);
    return 'IGNORED';
  }

  private async apply(tx: Prisma.TransactionClient, e: BillingEvent): Promise<ApplyResult> {
    const existing = await tx.entitlementGrant.findUnique({ where: { externalRef: e.externalRef } });
    if (existing && existing.userId !== e.userId) return 'IGNORED'; // a ref can never move between accounts
    if (existing && e.occurredAt < existing.lastEventAt) return 'STALE';

    const grace = new Date(e.occurredAt.getTime() + this.env.BILLING_GRACE_DAYS * DAY_MS);
    const patch: Prisma.EntitlementGrantUpdateInput = { lastEventAt: e.occurredAt };
    switch (e.type) {
      case 'GRANT_STARTED':
        Object.assign(patch, { status: 'ACTIVE', graceEndsAt: null, endsAt: e.endsAt ?? null });
        break;
      case 'PAYMENT_RECOVERED':
        Object.assign(patch, { status: 'ACTIVE', graceEndsAt: null });
        break;
      case 'PAYMENT_FAILED':
        Object.assign(patch, { status: 'PAST_DUE', graceEndsAt: grace });
        break;
      case 'GRANT_CANCELLED':
        Object.assign(patch, { status: 'CANCELLED', endsAt: e.endsAt ?? e.occurredAt });
        break;
      case 'GRANT_REFUNDED':
        Object.assign(patch, { status: 'REFUNDED', endsAt: e.occurredAt, graceEndsAt: null });
        break;
    }
    if (existing) {
      await tx.entitlementGrant.update({ where: { id: existing.id }, data: patch });
    } else {
      await tx.entitlementGrant.create({
        data: {
          userId: e.userId,
          plan: e.plan,
          decisionId: e.decisionId ?? null,
          externalRef: e.externalRef,
          startsAt: e.occurredAt,
          lastEventAt: e.occurredAt,
          status: (patch.status as 'ACTIVE') ?? 'ACTIVE',
          endsAt: (patch.endsAt as Date | null | undefined) ?? null,
          graceEndsAt: (patch.graceEndsAt as Date | null | undefined) ?? null,
        },
      });
    }
    await this.audit.record(
      {
        actorUserId: e.userId,
        resourceType: 'entitlement',
        resourceId: e.externalRef,
        action: `billing.${e.type.toLowerCase()}`,
        metadata: { plan: e.plan },
      },
      tx,
    );
    return 'APPLIED';
  }
}
