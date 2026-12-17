import type { AssumptionDto, AssumptionStatus, VariableDto } from '@whatif/contracts';

/** "740k", "1.2M": for cards where space is tight. The exact figure is always in the inspector and tables. */
export function compactMoney(n: number, currency: string | null): string {
  const abs = Math.abs(n);
  const body =
    abs >= 1_000_000
      ? `${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`
      : abs >= 10_000
        ? `${Math.round(abs / 1000)}k`
        : abs >= 1000
          ? `${(abs / 1000).toFixed(1)}k`
          : String(Math.round(abs));
  return `${n < 0 ? '−' : ''}${currency ? `${currency} ` : ''}${body}`;
}

export function exact(n: number, currency: string | null): string {
  return `${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}${currency ? ` ${currency}` : ''}`;
}

/** The value of one input as a short human string, honest about what is missing. */
export function valueText(v: VariableDto, a: AssumptionDto | undefined): string {
  if (v.perOption) return 'Differs by option';
  if (!a) return 'Not set';
  if (a.status === 'UNKNOWN' || a.value === null) return 'Unknown';
  const n = Number(a.value);
  switch (v.dataType) {
    case 'MONEY':
      return Number.isFinite(n) ? exact(n, v.currencyCode) : String(a.value);
    case 'PERCENT':
      return `${a.value}%`;
    case 'BOOLEAN':
      return a.value === true || a.value === 'true' ? 'Yes' : 'No';
    default:
      return `${a.value}${v.unit ? ` ${v.unit}` : ''}`;
  }
}

export const STATUS_STYLE: Record<AssumptionStatus | 'NONE', { chip: string; dot: string; label: string }> = {
  CONFIRMED: { chip: 'bg-emerald-tint text-on-emerald-tint', dot: 'bg-emerald-accent', label: 'Confirmed' },
  ESTIMATE: { chip: 'bg-amber-tint text-on-amber-tint', dot: 'bg-amber-accent', label: 'Estimate' },
  ASSUMPTION: { chip: 'bg-violet-tint text-on-violet-tint', dot: 'bg-violet-accent', label: 'Assumption' },
  UNKNOWN: { chip: 'bg-slate-tint text-on-slate-tint', dot: 'bg-slate-accent', label: 'Unknown' },
  NONE: { chip: 'bg-slate-tint text-on-slate-tint', dot: 'bg-ink-500', label: 'Not set' },
};
