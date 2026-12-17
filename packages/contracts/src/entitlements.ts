export type FeatureKey = 'export' | 'sensitivity';
export type LimitKey = 'activeDecisions' | 'scenariosPerDecision';

export interface EntitlementsDto {
  /** The plan that currently applies to this account (before any single-decision pass). */
  plan: string;
  features: Record<FeatureKey, boolean>;
  /** null = unlimited. */
  limits: Record<LimitKey, number | null>;
  usage: { activeDecisions: number };
  /** Decisions that have a single-decision pass, with what it unlocks. */
  decisionPasses: Array<{ decisionId: string; endsAt: string | null }>;
  /** False until the owner configures a billing provider; nothing can be bought while false. */
  paymentsEnabled: boolean;
}

export type ExportKind = 'ASSUMPTIONS_CSV' | 'SNAPSHOTS_CSV' | 'COMPARISON_CSV' | 'SUMMARY_PDF';

export interface ExportDto {
  id: string;
  decisionId: string;
  kind: ExportKind;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  expiresAt: string;
  /** Authenticated download path (owner's session required). */
  downloadPath: string;
}
