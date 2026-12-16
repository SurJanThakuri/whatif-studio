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

/**
 * Starter option suggestions per category. Transitional: M04 replaces these with versioned templates.
 * The user can rename, remove or add options freely.
 */
export const STARTER_OPTIONS: Record<DecisionCategory, string[]> = {
  CAREER: ['Stay in current role', 'Change job or career', 'Retrain before transitioning'],
  EDUCATION: ['Continue working', 'Study locally', 'Study abroad', 'Work while studying'],
  PURCHASE: ['Buy outright', 'Finance the purchase', 'Rent or use an alternative', 'Delay the purchase'],
  CUSTOM: ['', ''],
};
