import type { DecisionDto } from '@whatif/contracts';
import { Icon, KindChip, type Kind } from '@/components/Icon';
import { formatDate } from '@/lib/format';
import type { Section } from '../workspace/types';
import { CATEGORY_LABEL } from '../labels';
import { exact, STATUS_STYLE, valueText } from './format';
import type { NodeId } from './CanvasView';
import type { CanvasData } from './useCanvasData';

function Go({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-4 flex min-h-10 w-full items-center justify-between rounded-lg border border-line bg-surface px-3 text-sm font-medium text-brand-700 hover:bg-brand-50"
    >
      {label}
      <Icon name="right" size={16} />
    </button>
  );
}

/** Read-only summary of the selected canvas node, with a way into the editor for it. Never a second editor. */
export function NodeInspector({
  decision,
  data,
  node,
  goTo,
  editOption,
}: {
  decision: DecisionDto;
  data: CanvasData;
  node: NodeId | null;
  goTo: (s: Section) => void;
  editOption: (id: string) => void;
}) {
  const wrap = (kind: Kind, label: string, title: string, body: React.ReactNode) => (
    <div>
      <KindChip kind={kind} label={label} />
      <h2 className="mt-2 text-base font-semibold">{title}</h2>
      {body}
    </div>
  );

  if (node === 'factors')
    return wrap(
      'factor',
      'Factors & criteria',
      `${decision.factors.length} criteria`,
      <>
        <p className="mt-1 text-xs text-ink-700">
          Your own priorities. The dots show how much each one matters to you; they are preferences, not
          measurements.
        </p>
        <ul className="mt-3 divide-y divide-line text-sm">
          {decision.factors.map((f) => (
            <li key={f.id} className="flex justify-between py-1.5">
              <span>{f.name}</span>
              <span className="num text-ink-700">{f.weight ?? '–'}/10</span>
            </li>
          ))}
        </ul>
        <Go label="Edit factors" onClick={() => goTo('factors')} />
      </>,
    );

  if (node === 'variables')
    return wrap(
      'variable',
      'Variables & assumptions',
      `${data.rows.length} inputs`,
      <>
        <p className="mt-1 text-xs text-ink-700">
          {data.readiness
            ? `${data.readiness.requiredProvided} of ${data.readiness.requiredTotal} required inputs provided.`
            : 'Measurable inputs behind every projection.'}
        </p>
        <ul className="mt-3 space-y-2 text-sm">
          {data.rows.map(({ variable, assumption, overridden }) => {
            const st = STATUS_STYLE[variable.perOption ? 'NONE' : (assumption?.status ?? 'NONE')];
            return (
              <li key={variable.id} className="rounded-lg border border-line p-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">{variable.label}</span>
                  {!variable.perOption && (
                    <span className={`rounded-sm px-1.5 py-px text-[10px] font-semibold ${st.chip}`}>
                      {st.label}
                    </span>
                  )}
                </div>
                <p className="num mt-0.5 text-xs text-ink-700">
                  {valueText(variable, assumption)}
                  {overridden && <span className="text-violet-accent"> · scenario value</span>}
                </p>
              </li>
            );
          })}
        </ul>
        <Go label="Edit values" onClick={() => goTo('inputs')} />
      </>,
    );

  if (node === 'scenarios')
    return wrap(
      'scenario',
      'Scenarios',
      `${data.activeScenarios.length + 1} assumption sets`,
      <>
        <p className="mt-1 text-xs text-ink-700">
          A scenario changes some values and leaves the rest as in the baseline. Choose the active one in the
          toolbar.
        </p>
        <ul className="mt-3 space-y-2 text-sm">
          <li className="rounded-lg border border-line p-2">
            <span className="font-medium">Baseline</span>
            <p className="text-xs text-ink-700">Your starting values.</p>
          </li>
          {data.activeScenarios.map((s) => (
            <li key={s.id} className="rounded-lg border border-line p-2">
              <span className="font-medium">{s.name}</span>
              <p className="text-xs text-ink-700">
                {s.description || `${s.overrideCount} changed value${s.overrideCount === 1 ? '' : 's'}.`}
              </p>
            </li>
          ))}
        </ul>
        <Go label="Manage scenarios" onClick={() => goTo('inputs')} />
        <Go label="Try values in the playground" onClick={() => goTo('playground')} />
      </>,
    );

  if (node?.startsWith('projection:')) {
    const p = data.projections[Number(node.split(':')[1])];
    return wrap(
      'projection',
      'Projection',
      p?.name ?? 'Not calculated',
      p ? (
        <>
          <p className="mt-1 text-xs text-ink-700">
            Modelled from your assumptions. A projection, not a forecast.
          </p>
          <dl className="mt-3 divide-y divide-line text-sm">
            {p.metrics.map((m) => (
              <div key={m.key} className="flex justify-between gap-2 py-1.5">
                <dt className="text-ink-700">{m.label}</dt>
                <dd className="num text-right">
                  {m.value === null
                    ? (m.whenNull ?? 'n/a')
                    : m.kind === 'months'
                      ? `Month ${m.value}`
                      : exact(Number(m.value), p.currency)}
                </dd>
              </div>
            ))}
          </dl>
          <Go label="Open comparisons" onClick={() => goTo('results')} />
        </>
      ) : (
        <>
          <p className="mt-1 text-xs text-ink-700">Nothing has been calculated for this scenario yet.</p>
          <Go label="Go to comparisons to calculate" onClick={() => goTo('results')} />
        </>
      ),
    );
  }

  if (node === 'comparison')
    return wrap(
      'compare',
      'Trade-off comparison',
      'Compare all options',
      <>
        <p className="mt-1 text-xs text-ink-700">
          Side by side numbers for the active scenario. There is no automatic winner: you decide what matters.
        </p>
        <Go label="Open comparisons" onClick={() => goTo('results')} />
      </>,
    );

  if (node === 'action')
    return wrap(
      'outcome',
      'Decision & action plan',
      data.outcome ? `Chose: ${data.outcome.selectedOptionName}` : 'Not decided yet',
      <>
        {data.outcome && (
          <p className="mt-1 text-xs text-ink-700">
            Decided {formatDate(data.outcome.decidedAt, 'en')}. {data.outcome.rationale}
          </p>
        )}
        <ul className="mt-3 space-y-1 text-sm">
          {data.actions.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2">
              <span className={a.status === 'DONE' ? 'text-ink-500 line-through' : ''}>{a.title}</span>
              <span className="text-[11px] text-ink-500">
                {a.status === 'DONE' ? 'Done' : a.dueAt ? formatDate(a.dueAt, 'en') : ''}
              </span>
            </li>
          ))}
        </ul>
        <Go label="Open plan & review" onClick={() => goTo('journal')} />
      </>,
    );

  if (node?.startsWith('option:')) {
    const o = decision.options.find((x) => `option:${x.id}` === node);
    if (o)
      return wrap(
        'option',
        'Option',
        o.name,
        <>
          <p className="mt-1 text-sm text-ink-700">{o.description || 'No description yet.'}</p>
          <Go label="Edit this option" onClick={() => editOption(o.id)} />
        </>,
      );
  }

  return wrap(
    'root',
    'Decision root',
    decision.title,
    <>
      <p className="mt-1 text-sm text-ink-700">{decision.description || 'No description yet.'}</p>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div>
          <dt className="text-ink-500">Category</dt>
          <dd className="font-medium">{CATEGORY_LABEL[decision.category]}</dd>
        </div>
        <div>
          <dt className="text-ink-500">Options</dt>
          <dd className="font-medium">{decision.options.length}</dd>
        </div>
      </dl>
      <Go label="Edit decision details" onClick={() => goTo('overview')} />
      <p className="mt-4 text-xs text-ink-500">Select any card on the canvas to see what is behind it.</p>
    </>,
  );
}
