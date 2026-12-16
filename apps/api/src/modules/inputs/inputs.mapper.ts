import type { DecisionAssumption, DecisionVariable } from '@prisma/client';
import type { AssumptionDto, AssumptionValue, VariableDto } from '@whatif/contracts';

export const toVariableDto = (v: DecisionVariable): VariableDto => ({
  id: v.id,
  key: v.key,
  label: v.label,
  description: v.description,
  group: v.groupName,
  dataType: v.dataType,
  unit: v.unit,
  currencyCode: v.currencyCode,
  required: v.required,
  perOption: v.perOption,
  minValue: v.minValue,
  maxValue: v.maxValue,
  sourceKind: v.sourceKind,
  sortOrder: v.sortOrder,
  version: v.version,
  missingWarning: v.missingWarning,
});

export const toAssumptionDto = (a: DecisionAssumption): AssumptionDto => ({
  id: a.id,
  variableId: a.variableId,
  optionId: a.optionId,
  scenarioId: a.scenarioId,
  status: a.status,
  value: (a.valueJson as AssumptionValue | null) ?? null,
  sourceDescription: a.sourceDescription,
  notes: a.notes,
  version: a.version,
  updatedAt: a.updatedAt.toISOString(),
});
