import type { SnapshotDto } from '@whatif/contracts';

/** One line on a chart: a label and one value per x position (month). Values are exact decimal strings. */
export interface Timeline {
  label: string;
  /** x values (months), same length as values */
  xs: number[];
  values: string[];
}

export interface Scalar {
  key: string;
  label: string;
  /** What kind of number: used for formatting and for the unit line under a table. */
  kind: 'money' | 'months';
  value: string | number | null;
  /** Shown instead of a value when it is null, to say why. */
  whenNull?: string;
}

/** What a snapshot contributes to a comparison: named timelines and headline numbers, per option / path. */
export interface SnapshotView {
  snapshotId: string;
  /** Option name, or null for whole-decision models. */
  optionName: string | null;
  currency: string | null;
  /** Months covered by the projection (series length). */
  horizonMonths: number;
  timelineLabel: string;
  timelines: Timeline[];
  /** Headline numbers keyed by an item (option or path) label. */
  scalars: Array<{ item: string; metrics: Scalar[] }>;
}

type R = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
const arr = (v: unknown): R[] => (Array.isArray(v) ? (v as R[]) : []);
const nullable = (v: unknown): string | number | null =>
  typeof v === 'string' || typeof v === 'number' ? v : null;

/** Chart label for the timeline of each model. */
export const TIMELINE_LABEL: Record<string, string> = {
  'career-cashflow': 'Cumulative net cash flow',
  'education-cost': 'Cumulative net difference versus continuing to work',
  'purchase-cost': 'Cumulative cost',
};

/**
 * Reads a stored result into comparable pieces. Unknown models yield an empty view instead of guesses, so a
 * future model can never show a fabricated chart.
 */
export function viewOf(
  s: Pick<SnapshotDto, 'id' | 'modelId' | 'optionName' | 'currency' | 'result'>,
): SnapshotView | null {
  const r = (s.result ?? {}) as R;
  const base = {
    snapshotId: s.id,
    optionName: s.optionName,
    currency: s.currency,
    timelineLabel: TIMELINE_LABEL[s.modelId] ?? 'Timeline',
  };
  if (s.modelId === 'career-cashflow') {
    const series = arr(r.series);
    return {
      ...base,
      horizonMonths: series.length,
      timelines: [
        {
          label: s.optionName ?? 'Option',
          xs: series.map((m) => Number(m.month)),
          values: series.map((m) => str(m.cumulativeNetCashFlow)),
        },
      ],
      scalars: [
        {
          item: s.optionName ?? 'Option',
          metrics: [
            {
              key: 'endingCumulativeNetCashFlow',
              label: 'Ending cumulative net cash flow',
              kind: 'money',
              value: nullable(r.endingCumulativeNetCashFlow),
            },
            { key: 'totalIncome', label: 'Total income', kind: 'money', value: nullable(r.totalIncome) },
            {
              key: 'totalExpenses',
              label: 'Total expenses',
              kind: 'money',
              value: nullable(r.totalExpenses),
            },
            {
              key: 'transitionCosts',
              label: 'Transition costs',
              kind: 'money',
              value: nullable(r.transitionCosts),
            },
            {
              key: 'lowestCumulativeNetCashFlow',
              label: 'Lowest cumulative net cash flow',
              kind: 'money',
              value: nullable(r.lowestCumulativeNetCashFlow),
            },
            {
              key: 'breakEvenMonth',
              label: 'Break-even month',
              kind: 'months',
              value: nullable(r.breakEvenMonth),
              whenNull: 'Not within the horizon',
            },
          ],
        },
      ],
    };
  }
  if (s.modelId === 'education-cost') {
    const series = arr(r.series);
    return {
      ...base,
      horizonMonths: series.length,
      timelines: [
        {
          label: s.optionName ?? 'Option',
          xs: series.map((m) => Number(m.month)),
          values: series.map((m) => str(m.cumulativeNetDifference)),
        },
      ],
      scalars: [
        {
          item: s.optionName ?? 'Option',
          metrics: [
            {
              key: 'endingCumulativeNetDifference',
              label: 'Ending cumulative net difference',
              kind: 'money',
              value: nullable(r.endingCumulativeNetDifference),
            },
            {
              key: 'totalEconomicCost',
              label: 'Total economic cost',
              kind: 'money',
              value: nullable(r.totalEconomicCost),
            },
            {
              key: 'netCashRequirement',
              label: 'Net cash requirement',
              kind: 'money',
              value: nullable(r.netCashRequirement),
            },
            {
              key: 'foregoneIncome',
              label: 'Foregone income',
              kind: 'money',
              value: nullable(r.foregoneIncome),
            },
            {
              key: 'fundingGap',
              label: 'Funding gap',
              kind: 'money',
              value: nullable(r.fundingGap),
              whenNull: 'Funding not provided',
            },
            {
              key: 'breakEvenMonth',
              label: 'Break-even month',
              kind: 'months',
              value: nullable(r.breakEvenMonth),
              whenNull: 'Not defined or not reached',
            },
          ],
        },
      ],
    };
  }
  if (s.modelId === 'purchase-cost') {
    const paths = arr(r.paths);
    const len = Math.max(0, ...paths.map((p) => arr(p.cumulativeCost).length));
    return {
      ...base,
      horizonMonths: Math.max(0, len - 1),
      timelines: paths.map((p) => ({
        label: str(p.label),
        xs: (p.cumulativeCost as unknown[]).map((_, i) => i),
        values: (p.cumulativeCost as unknown[]).map(str),
      })),
      scalars: paths.map((p) => ({
        item: str(p.label),
        metrics: [
          { key: 'totalCost', label: 'Total cost', kind: 'money' as const, value: nullable(p.totalCost) },
          {
            key: 'averageMonthlyCost',
            label: 'Average monthly cost',
            kind: 'money' as const,
            value: nullable(p.averageMonthlyCost),
          },
        ],
      })),
    };
  }
  return null;
}

/** One selected result set (baseline or a scenario) with its views. */
export interface Source {
  id: string;
  name: string;
  stale: boolean;
  currency: string | null;
  horizonMonths: number;
  views: SnapshotView[];
}

export type Blocker = { code: 'CURRENCY'; message: string } | { code: 'HORIZON'; message: string };

/**
 * Documented comparison rule: results are only compared when they use the same currency and the same projection
 * horizon. Nothing is converted or truncated silently; otherwise the comparison is blocked with the reason.
 */
export function blockers(sources: readonly Source[]): Blocker[] {
  const out: Blocker[] = [];
  const currencies = [...new Set(sources.map((s) => s.currency).filter((c): c is string => c !== null))];
  if (currencies.length > 1)
    out.push({
      code: 'CURRENCY',
      message: `These results use different currencies (${currencies.join(', ')}). They aren’t converted, so they can’t be compared. Recalculate them together.`,
    });
  const horizons = [...new Set(sources.map((s) => s.horizonMonths))];
  if (horizons.length > 1)
    out.push({
      code: 'HORIZON',
      message: `These results cover different time horizons (${horizons.join(' and ')} months). Totals and timelines over different horizons can’t be compared fairly. Recalculate them together.`,
    });
  return out;
}

/** The metrics offered in the selector: every scalar key present in the sources, plus the timeline. */
export function metricChoices(
  sources: readonly Source[],
): Array<{ key: string; label: string; kind: Scalar['kind'] | 'timeline' }> {
  const seen = new Map<string, { key: string; label: string; kind: Scalar['kind'] | 'timeline' }>();
  const first = sources.flatMap((s) => s.views)[0];
  seen.set('timeline', { key: 'timeline', label: first?.timelineLabel ?? 'Timeline', kind: 'timeline' });
  for (const v of sources.flatMap((s) => s.views))
    for (const sc of v.scalars)
      for (const m of sc.metrics)
        if (!seen.has(m.key)) seen.set(m.key, { key: m.key, label: m.label, kind: m.kind });
  return [...seen.values()];
}

/** Compact currency/number text for tables. Exact value is kept in the title/aria text; display only. */
export function formatValue(
  value: string | number | null,
  kind: Scalar['kind'],
  currency: string | null,
  whenNull?: string,
): string {
  if (value === null) return whenNull ?? 'Not available';
  if (kind === 'months') return value === 0 ? 'Immediately (month 0)' : `Month ${value}`;
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const text = n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${text} ${currency}` : text;
}
