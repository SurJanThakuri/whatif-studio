import type { DecisionCategory, FactorDirection, FactorType } from './decisions';

/** Every AI response is a draft: it is never saved and never counts as a user-confirmed value. */
export interface AiDraftMeta {
  aiGenerated: true;
}

export interface AiStatusDto {
  /** The operator switched AI on (AI_ENABLED). When false nothing below is usable. */
  enabled: boolean;
  /** The user opted in (Settings). */
  consented: boolean;
  /** Provider calls left in the rolling 24 hours; null when AI is disabled. */
  remainingToday: number | null;
}

export interface StructuredDecisionDraft extends AiDraftMeta {
  title: string;
  category: DecisionCategory;
  options: string[];
}

export interface FactorSuggestion {
  name: string;
  description: string;
  factorType: FactorType;
  direction: FactorDirection | null;
  rationale: string;
}

export interface VariableSuggestionsDraft extends AiDraftMeta {
  factors: FactorSuggestion[];
  missingQuestions: string[];
}

export interface ReviewQuestionsDraft extends AiDraftMeta {
  questions: string[];
}

export interface ExplanationClaim {
  text: string;
  /** Keys into `facts`; each was checked against the saved calculation. */
  evidence: string[];
}

export interface ExplanationDraft extends AiDraftMeta {
  summary: string;
  claims: ExplanationClaim[];
  /** The calculation facts the claims cite, taken from the snapshot, not from the AI. */
  facts: Array<{ key: string; value: string }>;
  /** Claims the server removed because they cited unknown facts or used numbers not in the snapshot. */
  droppedClaims: number;
}
