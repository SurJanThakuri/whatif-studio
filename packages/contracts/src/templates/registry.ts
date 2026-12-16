import type { DecisionCategory } from '../decisions';
import { CAREER_V1, CAREER_V1_1 } from './career';
import { CUSTOM_V1 } from './custom';
import { EDUCATION_V1, EDUCATION_V1_1 } from './education';
import { PURCHASE_V1 } from './purchase';
import type { DecisionTemplate, TemplateSummaryDto } from './types';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v);
  }
  return value;
}

/**
 * Published template versions. A published version is immutable: to change a template, add a NEW version
 * (and keep the old one) so decisions pinned to the old version are never silently altered.
 */
const ALL: readonly DecisionTemplate[] = deepFreeze([
  CAREER_V1,
  CAREER_V1_1,
  EDUCATION_V1,
  EDUCATION_V1_1,
  PURCHASE_V1,
  CUSTOM_V1,
]);

/** The template version new decisions of each category are created from. */
const LATEST_BY_CATEGORY: Record<DecisionCategory, string> = {
  CAREER: 'career-v1@1.1.0',
  EDUCATION: 'education-v1@1.1.0',
  PURCHASE: 'purchase-v1@1.0.0',
  CUSTOM: 'custom-v1@1.0.0',
};

const key = (id: string, version: string) => `${id}@${version}`;
const INDEX = new Map(ALL.map((t) => [key(t.id, t.version), t]));

export const listTemplates = (): readonly DecisionTemplate[] => ALL;
/** The version new decisions are created from, one per category. */
export const listCurrentTemplates = (): DecisionTemplate[] =>
  (Object.keys(LATEST_BY_CATEGORY) as DecisionCategory[]).map(getTemplateForCategory);
export const getTemplateVersion = (id: string, version: string): DecisionTemplate | undefined =>
  INDEX.get(key(id, version));
export const getLatestTemplateById = (id: string): DecisionTemplate | undefined =>
  [...ALL].reverse().find((t) => t.id === id);
export const getTemplateForCategory = (category: DecisionCategory): DecisionTemplate => {
  const t = INDEX.get(LATEST_BY_CATEGORY[category]);
  if (!t) throw new Error(`No template registered for ${category}`);
  return t;
};

export const summarizeTemplate = (t: DecisionTemplate): TemplateSummaryDto => ({
  id: t.id,
  version: t.version,
  category: t.category,
  title: t.title,
  description: t.description,
  defaultOptionNames: t.defaultOptions.map((o) => o.name),
  variableCount: t.variables.length,
  requiredVariableCount: t.variables.filter((v) => v.required).length,
});
