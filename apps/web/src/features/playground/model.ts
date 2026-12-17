import type { PlaygroundDto, PlaygroundParameterDto } from '@whatif/contracts';
import { viewOf } from '../results/metrics';

/** The one number each model is ranked by in the playground, and which direction is better. */
export const HEADLINE: Record<string, { key: string; label: string; higherIsBetter: boolean }> = {
  'career-cashflow': {
    key: 'endingCumulativeNetCashFlow',
    label: 'Ending cash position',
    higherIsBetter: true,
  },
  'education-cost': {
    key: 'endingCumulativeNetDifference',
    label: 'Net gain vs. continuing to work',
    higherIsBetter: true,
  },
  'purchase-cost': { key: 'totalCost', label: 'Total cost', higherIsBetter: false },
};

export interface Entry {
  /** Option name, or purchase path. */
  name: string;
  value: number | null;
  currency: string | null;
  months: number[];
  line: number[];
  problem: string | null;
}

export interface Board {
  headline: { label: string; higherIsBetter: boolean } | null;
  timelineLabel: string;
  entries: Entry[];
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' || typeof v === 'number' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** Turns a playground response into comparable entries by reading results with the same code as saved snapshots. */
export function boardOf(dto: PlaygroundDto): Board {
  const entries: Entry[] = [];
  let headline: Board['headline'] = null;
  let timelineLabel = 'Timeline';
  for (const o of dto.options) {
    const h = HEADLINE[o.modelId];
    if (h) headline = { label: h.label, higherIsBetter: h.higherIsBetter };
    if (o.problem || o.result === null) {
      entries.push({
        name: o.optionName ?? 'Result',
        value: null,
        currency: o.currency,
        months: [],
        line: [],
        problem: o.problem ?? 'Could not be calculated.',
      });
      continue;
    }
    const view = viewOf({
      id: 'playground',
      modelId: o.modelId,
      optionName: o.optionName,
      currency: o.currency,
      result: o.result,
    });
    if (!view || !h) continue;
    timelineLabel = view.timelineLabel;
    for (const sc of view.scalars) {
      const tl = view.timelines.find((t) => t.label === sc.item) ?? view.timelines[0];
      entries.push({
        name: sc.item,
        value: num(sc.metrics.find((m) => m.key === h.key)?.value),
        currency: o.currency,
        months: tl?.xs ?? [],
        line: (tl?.values ?? []).map((v) => Number(v)),
        problem: null,
      });
    }
  }
  return { headline, timelineLabel, entries };
}

/** Best first. Entries without a value sort last. */
export function ranked(board: Board): Entry[] {
  const dir = board.headline?.higherIsBetter === false ? -1 : 1;
  return [...board.entries].sort((a, b) => {
    if (a.value === null) return b.value === null ? 0 : 1;
    if (b.value === null) return -1;
    return (b.value - a.value) * dir;
  });
}

/** One dial on the board: a value shared by every option, or one option's own value. */
export interface Dial {
  id: string;
  field: string;
  label: string;
  kind: 'money' | 'percent';
  optionId: string | null;
  optionName: string | null;
  base: number;
  min: number;
  max: number;
  step: number;
}

const niceStep = (span: number) => {
  const raw = span / 200;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * pow;
};

function dialFor(p: PlaygroundParameterDto, optionId: string | null): Dial {
  const base = Number(p.baseValue);
  let min: number, max: number, step: number;
  if (p.kind === 'percent') {
    min = base >= 0 ? Math.max(0, base - 10) : base - 10;
    max = base + 10;
    step = 0.5;
  } else {
    max = base > 0 ? base * 2 : 1000;
    min = 0;
    step = Math.max(1, niceStep(max - min));
    max = Math.ceil(max / step) * step;
  }
  return {
    id: `${optionId ?? '*'}|${p.field}`,
    field: p.field,
    label: p.label,
    kind: p.kind,
    optionId,
    optionName: optionId ? p.optionName : null,
    base,
    min,
    max,
    step,
  };
}

/** A field is one shared dial when every option has it with the same value; otherwise each option gets its own. */
export function dialsOf(parameters: PlaygroundParameterDto[]): Dial[] {
  const byField = new Map<string, PlaygroundParameterDto[]>();
  for (const p of parameters) byField.set(p.field, [...(byField.get(p.field) ?? []), p]);
  const out: Dial[] = [];
  for (const group of byField.values()) {
    const same = group.every((p) => p.baseValue === group[0]!.baseValue);
    if (same) out.push(dialFor(group[0]!, null));
    else for (const p of group) out.push(dialFor(p, p.optionId));
  }
  return out;
}

export const toValueText = (n: number, step: number) => (step >= 1 ? String(Math.round(n)) : n.toFixed(1));

export function changesOf(dials: Dial[], values: Record<string, number>) {
  return dials
    .filter((d) => values[d.id] !== undefined && values[d.id] !== d.base)
    .map((d) => ({ field: d.field, optionId: d.optionId, value: toValueText(values[d.id]!, d.step) }));
}

export const fmtMoney = (n: number, currency: string | null) =>
  `${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}${currency ? ` ${currency}` : ''}`;
