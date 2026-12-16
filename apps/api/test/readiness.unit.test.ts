import { describe, expect, it } from 'vitest';
import { computeReadiness, type ReadinessVariable } from '../src/modules/inputs/readiness';
import { assumptionKey, resolveAssumptions, type AssumptionRow } from '../src/modules/inputs/resolve';

const row = (
  variableId: string,
  value: string | null,
  extra: Partial<AssumptionRow> = {},
): AssumptionRow => ({
  variableId,
  optionId: null,
  scenarioId: null,
  status: value === null ? 'UNKNOWN' : 'ESTIMATE',
  value,
  ...extra,
});

describe('resolveAssumptions', () => {
  it('uses the baseline when no scenario is given', () => {
    const m = resolveAssumptions([row('v', '10'), row('v', '99', { scenarioId: 's1' })]);
    expect(m.get(assumptionKey('v', null))?.value).toBe('10');
  });
  it('lets a scenario override the baseline for only that variable', () => {
    const m = resolveAssumptions([row('a', '1'), row('b', '2'), row('a', '5', { scenarioId: 's1' })], 's1');
    expect(m.get(assumptionKey('a', null))?.value).toBe('5');
    expect(m.get(assumptionKey('b', null))?.value).toBe('2');
  });
  it('an override to unknown wins over a known baseline instead of falling back', () => {
    const m = resolveAssumptions([row('a', '7'), row('a', null, { scenarioId: 's1' })], 's1');
    expect(m.get(assumptionKey('a', null))?.status).toBe('UNKNOWN');
  });
  it('ignores other scenarios (isolation)', () => {
    const m = resolveAssumptions([row('a', '1'), row('a', '5', { scenarioId: 's2' })], 's1');
    expect(m.get(assumptionKey('a', null))?.value).toBe('1');
  });
  it('keeps per-option values separate', () => {
    const m = resolveAssumptions([row('a', '1', { optionId: 'o1' }), row('a', '2', { optionId: 'o2' })]);
    expect(m.get(assumptionKey('a', 'o1'))?.value).toBe('1');
    expect(m.get(assumptionKey('a', 'o2'))?.value).toBe('2');
  });
});

const v = (id: string, over: Partial<ReadinessVariable> = {}): ReadinessVariable => ({
  id,
  key: id,
  label: id,
  required: true,
  perOption: false,
  currencyCode: null,
  missingWarning: null,
  dataType: 'INTEGER',
  minValue: null,
  maxValue: null,
  ...over,
});
const opts = [
  { id: 'o1', name: 'One' },
  { id: 'o2', name: 'Two' },
];

describe('computeReadiness', () => {
  it('treats unknown as present-but-blocking, never as zero', () => {
    const r = computeReadiness({
      variables: [v('a')],
      options: opts,
      factorCount: 0,
      rules: [],
      resolved: resolveAssumptions([row('a', null)]),
      requiresFactors: false,
    });
    expect(r.ready).toBe(false);
    expect(r.requiredProvided).toBe(0);
    expect(r.unknown).toHaveLength(1);
    expect(r.missing).toHaveLength(0);
  });
  it('flags a stored value that no longer satisfies the variable’s bounds', () => {
    const r = computeReadiness({
      variables: [v('a', { maxValue: '5' })],
      options: opts,
      factorCount: 0,
      rules: [],
      resolved: resolveAssumptions([row('a', '9')]),
      requiresFactors: false,
    });
    expect(r.ready).toBe(false);
    expect(r.issues[0]).toMatchObject({ code: 'INVALID_VALUE' });
  });
  it('compares rule operands as decimals, not floats', () => {
    const base = {
      variables: [v('a', { dataType: 'DECIMAL' }), v('b', { dataType: 'DECIMAL' })],
      options: opts,
      factorCount: 0,
      requiresFactors: false,
      rules: [
        { id: 'r', left: 'a', op: 'lte' as const, right: 'b', severity: 'error' as const, message: 'm' },
      ],
    };
    const eq = computeReadiness({
      ...base,
      resolved: resolveAssumptions([row('a', '0.3'), row('b', '0.30')]),
    });
    expect(eq.ready).toBe(true);
    const gt = computeReadiness({
      ...base,
      resolved: resolveAssumptions([row('a', '0.31'), row('b', '0.3')]),
    });
    expect(gt.issues.map((i) => i.code)).toContain('RULE_r');
  });
  it('skips a rule when either side is unknown or absent', () => {
    const r = computeReadiness({
      variables: [v('a'), v('b')],
      options: opts,
      factorCount: 0,
      requiresFactors: false,
      rules: [{ id: 'r', left: 'a', op: 'lte', right: 'b', severity: 'error', message: 'm' }],
      resolved: resolveAssumptions([row('a', '10'), row('b', null)]),
    });
    expect(r.issues.some((i) => i.code === 'RULE_r')).toBe(false);
  });
});
