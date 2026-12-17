import { describe, expect, it } from 'vitest';
import { layoutOf } from './layout';

const counts = { options: 3, factors: 6, variableRows: 8, scenarios: 3, projections: 3, actionRows: 2 };

describe('canvas layout', () => {
  it('never overlaps nodes in the same column and leaves room below the last one', () => {
    const l = layoutOf(counts);
    const columns = [
      [l.root, l.factors],
      l.options,
      [l.variables, l.scenarios],
      [...l.projections, l.comparison, l.action],
    ];
    for (const col of columns)
      for (let i = 1; i < col.length; i++)
        expect(col[i]!.y).toBeGreaterThanOrEqual(col[i - 1]!.y + col[i - 1]!.h);
    expect(l.height).toBeGreaterThan(Math.max(...[l.factors, l.action].map((r) => r.y + r.h)));
  });

  it('draws one connector per link', () => {
    const l = layoutOf(counts);
    // root→options (3), root→factors, options→variables (3), variables→scenarios, scenarios→projections (3), projections→comparison, comparison→action
    expect(l.edges).toHaveLength(3 + 1 + 3 + 1 + 3 + 1 + 1);
    expect(l.edges.every((d) => d.startsWith('M '))).toBe(true);
  });

  it('copes with an empty decision', () => {
    const l = layoutOf({
      options: 0,
      factors: 0,
      variableRows: 0,
      scenarios: 1,
      projections: 0,
      actionRows: 0,
    });
    expect(l.options).toHaveLength(1);
    expect(l.height).toBeGreaterThan(0);
  });
});
