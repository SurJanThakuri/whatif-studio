import type { DecisionStatus } from '@whatif/contracts';
import { STATUS_LABEL } from './labels';

const tone: Record<DecisionStatus, string> = {
  DRAFT: 'bg-slate-100 text-ink-700',
  ACTIVE: 'bg-brand-50 text-brand-700',
  DECIDED: 'bg-green-50 text-ok',
  ARCHIVED: 'bg-amber-50 text-warn',
};

/** Status is always conveyed by text, not colour alone. */
export function StatusBadge({ status }: { status: DecisionStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone[status]}`}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}
