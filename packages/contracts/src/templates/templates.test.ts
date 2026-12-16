import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { getTemplateForCategory, getTemplateVersion, listTemplates } from './registry';

const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

/**
 * Published template versions are immutable. If this test fails you edited a published template: revert the
 * change and add a NEW version instead (new file/constant + registry entry), so existing decisions stay pinned
 * to the version they were created from.
 */
const PUBLISHED_DIGESTS: Record<string, string> = {
  'career-v1@1.0.0': '90fac866815c93e194f844a0040c7cde7197d2d5cc78bb980ed818138ec62991',
  'career-v1@1.1.0': 'a7986baa5ec76b8f61389439e04844dbddbfb2e7a7491d86ee6b4ded8266419f',
  'education-v1@1.0.0': 'dc58627c2e1187140ec706f70e73dc360ee81d66428608b802d040d0d1c2b0a4',
  'education-v1@1.1.0': '900d5d6597ad31ef24db07c6683c733ca2caa4c447318232aea609c56f31e147',
  'purchase-v1@1.0.0': '76b5d87fd2b132a7ed2102b878db2aca74f0b4ed10a6e5680df9982be7d62d1e',
  'custom-v1@1.0.0': 'a4a7f29e14b86bf5a148656a438f1d75ffa95df17f3e9ea00a38b179b852bb71',
};

describe('template registry', () => {
  it('has a template for every category', () => {
    for (const c of ['CAREER', 'EDUCATION', 'PURCHASE', 'CUSTOM'] as const)
      expect(getTemplateForCategory(c).category).toBe(c);
  });

  it('published versions never change content', () => {
    for (const t of listTemplates()) {
      const k = `${t.id}@${t.version}`;
      expect(digest(t), k).toBe(PUBLISHED_DIGESTS[k]);
    }
  });

  it('is frozen so runtime code cannot mutate a published version', () => {
    const t = getTemplateVersion('career-v1', '1.0.0')!;
    expect(Object.isFrozen(t)).toBe(true);
    expect(Object.isFrozen(t.variables[0])).toBe(true);
    expect(() => {
      (t.variables as unknown as unknown[]).push({});
    }).toThrow();
  });

  it('has unique variable keys and rules that reference real variables', () => {
    for (const t of listTemplates()) {
      const keys = t.variables.map((v) => v.key);
      expect(new Set(keys).size, t.id).toBe(keys.length);
      for (const r of t.rules) {
        expect(keys, `${t.id}:${r.id}`).toContain(r.left);
        expect(keys, `${t.id}:${r.id}`).toContain(r.right);
      }
      for (const v of t.variables) {
        if (v.min !== undefined && v.max !== undefined)
          expect(Number(v.min)).toBeLessThanOrEqual(Number(v.max));
        expect(v.label.length, v.key).toBeGreaterThan(0);
        expect(v.help.length, v.key).toBeGreaterThan(0);
      }
    }
  });

  it('covers the variables listed in the specification', () => {
    const keys = (id: string) => getTemplateVersion(id, '1.0.0')!.variables.map((v) => v.key);
    expect(keys('career-v1')).toEqual(
      expect.arrayContaining([
        'currentMonthlyIncome',
        'expectedMonthlyIncomeByOption',
        'monthlyExpenses',
        'currentSavings',
        'oneTimeTrainingCost',
        'monthlyTrainingCost',
        'transitionDurationMonths',
        'incomeGapMonths',
        'incomeDuringGap',
        'annualIncomeGrowthRate',
        'projectionHorizonMonths',
      ]),
    );
    expect(keys('education-v1')).toEqual(
      expect.arrayContaining([
        'tuitionTotal',
        'monthlyLivingCost',
        'oneTimeFees',
        'relocationCost',
        'scholarshipAmount',
        'scholarshipTiming',
        'studyDurationMonths',
        'currentMonthlyIncome',
        'incomeDuringStudy',
        'postStudyMonthlyIncome',
        'postStudyStartMonth',
        'projectionHorizonMonths',
        'fundingAvailable',
      ]),
    );
    expect(keys('purchase-v1')).toEqual(
      expect.arrayContaining([
        'purchasePrice',
        'downPayment',
        'annualInterestRate',
        'loanTermMonths',
        'ownershipMonths',
        'fees',
        'monthlyMaintenance',
        'monthlyInsurance',
        'monthlyUsageCost',
        'resaleValueAtEnd',
        'alternativeMonthlyCost',
      ]),
    );
    expect(keys('custom-v1')).toEqual([]);
  });

  it('never ships a pre-filled money or income value', () => {
    for (const t of listTemplates())
      for (const v of t.variables) expect(Object.keys(v), `${t.id}.${v.key}`).not.toContain('default');
  });
});
