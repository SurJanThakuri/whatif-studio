export type Selection =
  { kind: 'decision' } | { kind: 'option'; id: string } | { kind: 'factor'; id: string } | null;
export type Section = 'overview' | 'options' | 'factors';
