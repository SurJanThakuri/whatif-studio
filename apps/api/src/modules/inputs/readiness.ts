import type { ReadinessDto, ReadinessIssue, ReadinessItem, TemplateRule } from '@whatif/contracts';
import { compareDecimal, parseAssumptionValue, type VariableRules } from '@whatif/validation';
import { assumptionKey, type AssumptionRow } from './resolve';

export interface ReadinessVariable extends VariableRules {
  id: string;
  key: string;
  label: string;
  required: boolean;
  perOption: boolean;
  currencyCode: string | null;
  missingWarning: string | null;
}

export interface ReadinessInput {
  variables: readonly ReadinessVariable[];
  options: ReadonlyArray<{ id: string; name: string }>;
  factorCount: number;
  rules: readonly TemplateRule[];
  resolved: ReadonlyMap<string, AssumptionRow>;
  /** Custom decisions are compared on criteria, not on numeric inputs. */
  requiresFactors: boolean;
}

const asText = (v: string | number | boolean | null) => (v === null ? null : String(v));

/**
 * Calculation readiness. A required input counts as provided only when it has a value; "unknown" is reported
 * separately and still blocks. Nothing is ever defaulted: a missing or unknown number is never treated as zero.
 */
export function computeReadiness(input: ReadinessInput): ReadinessDto {
  const missing: ReadinessItem[] = [];
  const unknown: ReadinessItem[] = [];
  const issues: ReadinessIssue[] = [];
  let requiredTotal = 0;
  let requiredProvided = 0;

  const byKey = new Map(input.variables.map((v) => [v.key, v]));

  for (const v of input.variables) {
    const slots = v.perOption ? input.options : [null];
    for (const opt of slots) {
      const row = input.resolved.get(assumptionKey(v.id, opt?.id ?? null));
      const item: ReadinessItem = {
        variableId: v.id,
        key: v.key,
        label: v.label,
        optionId: opt?.id ?? null,
        optionName: opt?.name ?? null,
        required: v.required,
      };
      if (v.required) requiredTotal += 1;
      if (!row) {
        if (v.required) missing.push(item);
        else if (v.missingWarning)
          issues.push({
            severity: 'warning',
            code: 'OPTIONAL_INPUT_MISSING',
            message: v.missingWarning,
            variableKeys: [v.key],
          });
        continue;
      }
      if (row.status === 'UNKNOWN') {
        unknown.push(item);
        continue;
      }
      const parsed = parseAssumptionValue(v, row.value);
      if (!parsed.ok) {
        issues.push({
          severity: 'error',
          code: 'INVALID_VALUE',
          message: `${v.label}${opt ? ` (${opt.name})` : ''}: ${parsed.message}`,
          variableKeys: [v.key],
        });
        continue;
      }
      if (v.required) requiredProvided += 1;
    }
  }

  if (input.options.length < 2)
    issues.push({
      severity: 'error',
      code: 'OPTIONS_MIN',
      message: 'Add at least two options to compare.',
      variableKeys: [],
    });
  if (input.requiresFactors && input.factorCount < 1)
    issues.push({
      severity: 'error',
      code: 'FACTORS_MIN',
      message: 'Add at least one criterion to compare on.',
      variableKeys: [],
    });

  const moneyWithoutCurrency = input.variables.filter((v) => v.dataType === 'MONEY' && !v.currencyCode);
  if (moneyWithoutCurrency.length > 0)
    issues.push({
      severity: 'error',
      code: 'CURRENCY_MISSING',
      message: 'Choose a currency for the money inputs.',
      variableKeys: moneyWithoutCurrency.map((v) => v.key),
    });

  const currencies = new Set(
    input.variables.filter((v) => v.dataType === 'MONEY' && v.currencyCode).map((v) => v.currencyCode),
  );
  if (currencies.size > 1)
    issues.push({
      severity: 'error',
      code: 'CURRENCY_MIXED',
      message: `Money inputs use different currencies (${[...currencies].join(', ')}). Use one currency per decision.`,
      variableKeys: input.variables.filter((v) => v.dataType === 'MONEY').map((v) => v.key),
    });

  for (const rule of input.rules) {
    const left = byKey.get(rule.left);
    const right = byKey.get(rule.right);
    if (!left || !right) continue;
    const scopes = left.perOption || right.perOption ? input.options : [null];
    for (const opt of scopes) {
      const l = input.resolved.get(assumptionKey(left.id, left.perOption ? (opt?.id ?? null) : null));
      const r = input.resolved.get(assumptionKey(right.id, right.perOption ? (opt?.id ?? null) : null));
      if (!l || !r || l.status === 'UNKNOWN' || r.status === 'UNKNOWN') continue;
      const a = asText(l.value);
      const b = asText(r.value);
      if (a === null || b === null) continue;
      const c = compareDecimal(a, b);
      if (c === null) continue;
      const holds = rule.op === 'lte' ? c <= 0 : c >= 0;
      if (!holds)
        issues.push({
          severity: rule.severity,
          code: `RULE_${rule.id}`,
          message:
            opt && scopes.length > 0 && (left.perOption || right.perOption)
              ? `${opt.name}: ${rule.message}`
              : rule.message,
          variableKeys: [rule.left, rule.right],
        });
    }
  }

  const blocking =
    missing.length === 0 && !unknown.some((u) => u.required) && !issues.some((i) => i.severity === 'error');
  return { ready: blocking, requiredTotal, requiredProvided, missing, unknown, issues };
}
