export type Selection =
  | { kind: 'decision' }
  | { kind: 'option'; id: string }
  | { kind: 'factor'; id: string }
  | { kind: 'variable'; id: string }
  | { kind: 'newVariable' }
  | null;
export type Section =
  'canvas' | 'playground' | 'overview' | 'options' | 'factors' | 'inputs' | 'results' | 'journal';
