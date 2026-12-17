import { describe, expect, it } from 'vitest';
import { flattenFacts, groundExplanation, normalizeNumber, numbersIn } from './ai.grounding';

describe('number handling', () => {
  it('normalises formats', () => {
    expect(normalizeNumber('1,200.50')).toBe('1200.5');
    expect(normalizeNumber('007')).toBe('7');
    expect(numbersIn('Saves $1,200.50 over 6 months')).toEqual(['1200.5', '6']);
  });
});

describe('flattenFacts', () => {
  it('flattens scalars, samples long arrays, skips long strings', () => {
    const f = flattenFacts({
      a: { b: '12.50' },
      long: Array.from({ length: 100 }, (_, i) => i),
      s: 'x'.repeat(100),
    });
    expect(f.find((x) => x.key === 'a.b')?.value).toBe('12.50');
    expect(f.filter((x) => x.key.startsWith('long')).length).toBe(6);
    expect(f.some((x) => x.key === 's')).toBe(false);
  });
});

describe('groundExplanation', () => {
  const facts = [
    { key: 'end', value: '4500.00' },
    { key: 'months', value: '6' },
  ];
  it('accepts exact and rounded quotes', () => {
    const g = groundExplanation(
      {
        summary: 'Savings end at 4,500.',
        claims: [{ text: 'Ends at 4500 after 6 months.', evidence: ['end', 'months'] }],
      },
      facts,
    );
    expect(g?.claims).toHaveLength(1);
  });
  it('drops numbers that are not in the cited facts, even if present elsewhere', () => {
    const g = groundExplanation(
      {
        summary: 'ok',
        claims: [
          { text: 'Ends at 4500.', evidence: ['end'] },
          { text: 'Ends after 6 months at 4500.', evidence: ['end'] },
        ],
      },
      facts,
    );
    expect(g?.claims).toHaveLength(1);
    expect(g?.droppedClaims).toBe(1);
  });
  it('returns null when the summary invents a number or nothing survives', () => {
    expect(
      groundExplanation({ summary: 'Total 999.', claims: [{ text: 'At 4500.', evidence: ['end'] }] }, facts),
    ).toBeNull();
    expect(groundExplanation({ summary: 's', claims: [{ text: 'x', evidence: ['zzz'] }] }, facts)).toBeNull();
  });
});
