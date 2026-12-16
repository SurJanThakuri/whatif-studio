import type { DecisionDto, DecisionSummaryDto, FactorDto, OptionDto } from '@whatif/contracts';
import type { DecisionFactor, DecisionOption, DecisionSpace } from '@prisma/client';

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export const toOptionDto = (o: DecisionOption): OptionDto => ({
  id: o.id,
  name: o.name,
  description: o.description,
  sortOrder: o.sortOrder,
  version: o.version,
});

export const toFactorDto = (f: DecisionFactor): FactorDto => ({
  id: f.id,
  name: f.name,
  description: f.description,
  factorType: f.factorType,
  weight: f.weight,
  direction: f.direction,
  sortOrder: f.sortOrder,
  version: f.version,
});

export const toSummaryDto = (d: DecisionSpace & { _count: { options: number } }): DecisionSummaryDto => ({
  id: d.id,
  title: d.title,
  category: d.category,
  status: d.status,
  optionCount: d._count.options,
  targetDecisionDate: day(d.targetDecisionDate),
  reviewAt: day(d.reviewAt),
  updatedAt: d.updatedAt.toISOString(),
  archivedAt: d.archivedAt?.toISOString() ?? null,
  deletedAt: d.deletedAt?.toISOString() ?? null,
});

export const toDecisionDto = (
  d: DecisionSpace & { options: DecisionOption[]; factors: DecisionFactor[] },
): DecisionDto => ({
  ...toSummaryDto({ ...d, _count: { options: d.options.length } }),
  description: d.description,
  version: d.version,
  selectedOptionId: d.selectedOptionId,
  templateId: d.templateId,
  templateVersion: d.templateVersion,
  createdAt: d.createdAt.toISOString(),
  options: d.options.map(toOptionDto),
  factors: d.factors.map(toFactorDto),
});
