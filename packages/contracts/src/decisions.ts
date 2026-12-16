export type DecisionCategory = 'CAREER' | 'EDUCATION' | 'PURCHASE' | 'CUSTOM';
export type DecisionStatus = 'DRAFT' | 'ACTIVE' | 'DECIDED' | 'ARCHIVED';
export type FactorType = 'NUMERIC' | 'QUALITATIVE' | 'BOOLEAN' | 'DATE' | 'TEXT';
export type FactorDirection = 'HIGHER_IS_BETTER' | 'LOWER_IS_BETTER';

export interface OptionDto {
  id: string;
  name: string;
  description: string;
  sortOrder: number;
  version: number;
}

export interface FactorDto {
  id: string;
  name: string;
  description: string;
  factorType: FactorType;
  /** The user's own relative importance, 1–10. A preference, not a measurement. */
  weight: number | null;
  direction: FactorDirection | null;
  sortOrder: number;
  version: number;
}

export interface DecisionSummaryDto {
  id: string;
  title: string;
  category: DecisionCategory;
  status: DecisionStatus;
  optionCount: number;
  targetDecisionDate: string | null;
  reviewAt: string | null;
  updatedAt: string;
  archivedAt: string | null;
  deletedAt: string | null;
}

export interface DecisionDto extends DecisionSummaryDto {
  description: string;
  version: number;
  selectedOptionId: string | null;
  templateId: string | null;
  templateVersion: string | null;
  createdAt: string;
  options: OptionDto[];
  factors: FactorDto[];
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
