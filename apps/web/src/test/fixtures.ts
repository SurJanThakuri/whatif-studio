import type { DecisionDto, DecisionSummaryDto } from '@whatif/contracts';

export const decision = (over: Partial<DecisionDto> = {}): DecisionDto => ({
  id: '22222222-2222-4222-8222-222222222222',
  title: 'Should I change careers?',
  description: 'Compare staying with moving.',
  category: 'CAREER',
  status: 'DRAFT',
  version: 1,
  optionCount: 2,
  targetDecisionDate: null,
  reviewAt: null,
  updatedAt: new Date().toISOString(),
  createdAt: new Date().toISOString(),
  archivedAt: null,
  deletedAt: null,
  selectedOptionId: null,
  templateId: null,
  templateVersion: null,
  options: [
    { id: 'a1111111-1111-4111-8111-111111111111', name: 'Stay', description: '', sortOrder: 0, version: 1 },
    {
      id: 'b2222222-2222-4222-8222-222222222222',
      name: 'Transition',
      description: '',
      sortOrder: 1,
      version: 1,
    },
  ],
  factors: [],
  ...over,
});

export const summary = (d: DecisionDto): DecisionSummaryDto => ({
  id: d.id,
  title: d.title,
  category: d.category,
  status: d.status,
  optionCount: d.options.length,
  targetDecisionDate: d.targetDecisionDate,
  reviewAt: d.reviewAt,
  updatedAt: d.updatedAt,
  archivedAt: d.archivedAt,
  deletedAt: d.deletedAt,
});

import type { AssumptionDto, ReadinessDto, VariableDto } from '@whatif/contracts';

export const variable = (over: Partial<VariableDto> = {}): VariableDto => ({
  id: 'c3333333-3333-4333-8333-333333333333',
  key: 'currentMonthlyIncome',
  label: 'Current monthly income',
  description: 'Take-home income you receive now, per month.',
  group: 'Today',
  dataType: 'MONEY',
  unit: 'per month',
  currencyCode: 'USD',
  required: true,
  perOption: false,
  minValue: '0',
  maxValue: null,
  sourceKind: 'TEMPLATE_DEFAULT',
  sortOrder: 0,
  version: 1,
  missingWarning: null,
  ...over,
});

export const assumption = (over: Partial<AssumptionDto> = {}): AssumptionDto => ({
  id: 'd4444444-4444-4444-8444-444444444444',
  variableId: 'c3333333-3333-4333-8333-333333333333',
  optionId: null,
  scenarioId: null,
  status: 'ESTIMATE',
  value: '4000',
  sourceDescription: null,
  notes: null,
  version: 1,
  updatedAt: new Date().toISOString(),
  ...over,
});

export const readiness = (over: Partial<ReadinessDto> = {}): ReadinessDto => ({
  ready: false,
  requiredTotal: 2,
  requiredProvided: 0,
  missing: [],
  unknown: [],
  issues: [],
  ...over,
});
