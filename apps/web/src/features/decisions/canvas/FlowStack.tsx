import type { DecisionDto } from '@whatif/contracts';
import { Icon, KindChip } from '@/components/Icon';
import { formatDate } from '@/lib/format';
import { STATUS_LABEL } from '../labels';
import { exact, STATUS_STYLE, valueText } from './format';
import type { NodeId } from './CanvasView';
import type { CanvasData } from './useCanvasData';

/** The phone layout: the same decision as a vertical flow of cards; tapping one opens its inspector. */
export function FlowStack({
  decision,
  data,
  onSelect,
}: {
  decision: DecisionDto;
  data: CanvasData;
  onSelect: (id: NodeId) => void;
}) {
  const tap = (id: NodeId, label: string, children: React.ReactNode, cls = '') => (
    <button
      type="button"
      onClick={() => onSelect(id)}
      aria-label={label}
      className={`block w-full rounded-xl border border-line bg-surface p-4 text-left shadow-node ${cls}`}
    >
      {children}
    </button>
  );
  return (
    <div className="space-y-4 p-4">
      {tap(
        'root',
        `Inspect: ${decision.title}`,
        <>
          <div className="flex items-center justify-between">
            <KindChip kind="root" label="Decision root" />
            <span className="text-xs font-medium text-sky-accent">{STATUS_LABEL[decision.status]}</span>
          </div>
          <h2 className="mt-2 text-lg font-semibold">{decision.title}</h2>
          <p className="mt-1 text-sm text-ink-700">{decision.description || 'No description yet.'}</p>
        </>,
        'rounded-[16px] border-brand-700/30',
      )}

      <section aria-labelledby="flow-options">
        <h2 id="flow-options" className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">
          Alternative options ({decision.options.length})
        </h2>
        <ul className="space-y-2">
          {decision.options.map((o, i) => {
            const p = data.projections.find((x) => x.name === o.name);
            return (
              <li key={o.id}>
                {tap(
                  `option:${o.id}`,
                  `Inspect: ${o.name}`,
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <KindChip kind="option" label={`Option ${String.fromCharCode(65 + i)}`} />
                      <h3 className="mt-1 truncate text-sm font-semibold">{o.name}</h3>
                      {p && p.headline !== null && (
                        <p className="num text-xs text-ink-700">
                          {p.headlineLabel}: {exact(p.headline, p.currency)}
                        </p>
                      )}
                    </div>
                    <Icon name="right" size={18} className="text-ink-500" />
                  </div>,
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="flow-vars">
        <h2 id="flow-vars" className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">
          Key variables & assumptions
        </h2>
        {tap(
          'variables',
          'Inspect: variables and assumptions',
          <ul className="divide-y divide-line">
            {data.rows.slice(0, 5).map(({ variable, assumption }) => {
              const st = STATUS_STYLE[variable.perOption ? 'NONE' : (assumption?.status ?? 'NONE')];
              return (
                <li key={variable.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <span className="block font-medium">{variable.label}</span>
                    <span className="num text-xs text-ink-700">{valueText(variable, assumption)}</span>
                  </span>
                  {!variable.perOption && (
                    <span className={`rounded-sm px-1.5 py-px text-[10px] font-semibold ${st.chip}`}>
                      {st.label}
                    </span>
                  )}
                </li>
              );
            })}
            {data.rows.length > 5 && (
              <li className="py-2 text-xs text-ink-500">+{data.rows.length - 5} more</li>
            )}
          </ul>,
        )}
      </section>

      {tap(
        'action',
        'Inspect: decision and action plan',
        <>
          <KindChip kind="outcome" label="Action plan" />
          <p className="mt-2 text-sm text-ink-700">
            {data.outcome ? `Chose ${data.outcome.selectedOptionName}.` : 'Exploring.'}{' '}
            {decision.reviewAt ? `Review: ${formatDate(decision.reviewAt, 'en')}.` : ''}
          </p>
          <p className="mt-1 text-xs text-ink-500">
            {data.actions.length === 0
              ? 'No next steps yet.'
              : `${data.actions.filter((a) => a.status === 'DONE').length} of ${data.actions.length} next steps done.`}
          </p>
        </>,
      )}
    </div>
  );
}
