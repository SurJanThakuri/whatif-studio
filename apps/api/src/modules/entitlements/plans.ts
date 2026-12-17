import type { EntitlementsDto, FeatureKey, LimitKey } from '@whatif/contracts';

/**
 * Plan definitions live in server config, never in the client. The numbers below are illustrative product
 * hypotheses (MONETIZATION spec), not validated prices or promises; change them here, not in UI copy.
 * null limit = unlimited.
 */
export interface PlanDef {
  id: string;
  features: Record<FeatureKey, boolean>;
  limits: Record<LimitKey, number | null>;
}

export const PLANS: Record<string, PlanDef> = {
  /** Everything on, no limits: what every account gets while the product is in private beta. */
  beta: {
    id: 'beta',
    features: { export: true, sensitivity: true },
    limits: { activeDecisions: null, scenariosPerDecision: null },
  },
  free: {
    id: 'free',
    features: { export: false, sensitivity: false },
    limits: { activeDecisions: 1, scenariosPerDecision: 2 },
  },
  /** One decision only: extended scenarios, sensitivity and export for that decision. */
  decision_pass: {
    id: 'decision_pass',
    features: { export: true, sensitivity: true },
    limits: { activeDecisions: null, scenariosPerDecision: 10 },
  },
  plus: {
    id: 'plus',
    features: { export: true, sensitivity: true },
    limits: { activeDecisions: null, scenariosPerDecision: null },
  },
};

export const GLOBAL_PLANS = new Set(['plus']);
export const DECISION_PLANS = new Set(['decision_pass']);

export type EffectiveRules = Pick<EntitlementsDto, 'features' | 'limits'>;

const maxLimit = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.max(a, b));

/** The most generous of the given plans, feature by feature. */
export function merge(plans: PlanDef[]): EffectiveRules {
  return plans.reduce<EffectiveRules>(
    (acc, p) => ({
      features: {
        export: acc.features.export || p.features.export,
        sensitivity: acc.features.sensitivity || p.features.sensitivity,
      },
      limits: {
        activeDecisions: maxLimit(acc.limits.activeDecisions, p.limits.activeDecisions),
        scenariosPerDecision: maxLimit(acc.limits.scenariosPerDecision, p.limits.scenariosPerDecision),
      },
    }),
    {
      features: { export: false, sensitivity: false },
      limits: { activeDecisions: 0, scenariosPerDecision: 0 },
    },
  );
}
