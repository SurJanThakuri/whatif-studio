import type { DecisionCategory, DecisionStatus } from '@whatif/contracts';

export const CATEGORY_LABEL: Record<DecisionCategory, string> = {
  CAREER: 'Career',
  EDUCATION: 'Education',
  PURCHASE: 'Major purchase',
  CUSTOM: 'Custom',
};

export const CATEGORY_BLURB: Record<DecisionCategory, string> = {
  CAREER: 'Stay, switch jobs or retrain.',
  EDUCATION: 'Study, work, or both.',
  PURCHASE: 'Buy, finance, rent or wait.',
  CUSTOM: 'Compare any alternatives on your own criteria.',
};

export const STATUS_LABEL: Record<DecisionStatus, string> = {
  DRAFT: 'Draft',
  ACTIVE: 'Active',
  DECIDED: 'Decided',
  ARCHIVED: 'Archived',
};

export const STATUS_HELP = {
  CONFIRMED: 'A figure you know for sure (a contract, a statement).',
  ESTIMATE: 'Your best estimate.',
  ASSUMPTION: 'A guess you are choosing to work with.',
  UNKNOWN: 'You don’t know yet. This is not the same as zero.',
} as const;

export const ASSUMPTION_STATUS_LABEL = {
  CONFIRMED: 'Confirmed',
  ESTIMATE: 'Estimate',
  ASSUMPTION: 'Assumption',
  UNKNOWN: 'Unknown',
} as const;
