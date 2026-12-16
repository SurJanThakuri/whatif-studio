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
