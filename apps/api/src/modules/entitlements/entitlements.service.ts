import { Inject, Injectable } from '@nestjs/common';
import type { EntitlementGrant } from '@prisma/client';
import type { EntitlementsDto, FeatureKey } from '@whatif/contracts';
import { DomainException } from '../../common/http-exception.filter';
import { APP_ENV, type AppEnv } from '../../config/env';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { DECISION_PLANS, GLOBAL_PLANS, merge, PLANS, type EffectiveRules } from './plans';

/** A grant counts while ACTIVE, while PAST_DUE inside its grace window, or while CANCELLED until the paid period ends. */
export function grantIsLive(g: EntitlementGrant, now: Date): boolean {
  if (g.startsAt > now) return false;
  if (g.status === 'REFUNDED') return false;
  if (g.status === 'ACTIVE') return g.endsAt === null || g.endsAt > now;
  if (g.status === 'PAST_DUE') return g.graceEndsAt !== null && g.graceEndsAt > now;
  return g.endsAt !== null && g.endsAt > now; // CANCELLED
}

const denied = (message: string) => new DomainException(403, 'ENTITLEMENT_REQUIRED', message);

/** The single place that decides what an account may do. Controllers and services call it; the UI only displays it. */
@Injectable()
export class EntitlementsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  private async liveGrants(userId: string, now = new Date()) {
    const grants = await this.prisma.entitlementGrant.findMany({ where: { userId } });
    return grants.filter((g) => grantIsLive(g, now));
  }

  /** Rules for the account, optionally including a pass that covers one decision. */
  async rules(userId: string, decisionId: string | null = null): Promise<EffectiveRules & { plan: string }> {
    const base = PLANS[this.env.DEFAULT_PLAN]!;
    const grants = await this.liveGrants(userId);
    const plans = [base];
    let plan = base.id;
    for (const g of grants) {
      const def = PLANS[g.plan];
      if (!def) continue; // a plan removed from config grants nothing
      if (
        GLOBAL_PLANS.has(g.plan) ||
        (DECISION_PLANS.has(g.plan) && g.decisionId === decisionId && decisionId)
      ) {
        plans.push(def);
        if (GLOBAL_PLANS.has(g.plan)) plan = def.id;
      }
    }
    return { ...merge(plans), plan };
  }

  private async activeDecisionCount(userId: string): Promise<number> {
    return this.prisma.decisionSpace.count({
      where: { ownerUserId: userId, deletedAt: null, status: { not: 'ARCHIVED' } },
    });
  }

  async describe(userId: string): Promise<EntitlementsDto> {
    const r = await this.rules(userId);
    const passes = (await this.liveGrants(userId)).filter((g) => DECISION_PLANS.has(g.plan) && g.decisionId);
    return {
      plan: r.plan,
      features: r.features,
      limits: r.limits,
      usage: { activeDecisions: await this.activeDecisionCount(userId) },
      decisionPasses: passes.map((g) => ({
        decisionId: g.decisionId!,
        endsAt: g.endsAt?.toISOString() ?? null,
      })),
      paymentsEnabled: this.env.BILLING_ENABLED,
    };
  }

  async requireFeature(userId: string, feature: FeatureKey, decisionId: string): Promise<void> {
    const r = await this.rules(userId, decisionId);
    if (!r.features[feature]) {
      throw denied(
        feature === 'export'
          ? 'Exporting isn’t included in your current plan.'
          : 'Sensitivity analysis isn’t included in your current plan.',
      );
    }
  }

  /** Call before creating or restoring a decision into the active set. */
  async requireDecisionRoom(userId: string): Promise<void> {
    const r = await this.rules(userId);
    const limit = r.limits.activeDecisions;
    if (limit !== null && (await this.activeDecisionCount(userId)) >= limit) {
      throw denied(
        `Your plan includes ${limit} active decision${limit === 1 ? '' : 's'}. Archive one to add another.`,
      );
    }
  }

  async requireScenarioRoom(userId: string, decisionId: string): Promise<void> {
    const r = await this.rules(userId, decisionId);
    const limit = r.limits.scenariosPerDecision;
    if (limit === null) return;
    const count = await this.prisma.scenario.count({
      where: { decisionSpaceId: decisionId, status: 'ACTIVE' },
    });
    if (count >= limit) {
      throw denied(`Your plan includes ${limit} scenario${limit === 1 ? '' : 's'} per decision.`);
    }
  }
}
