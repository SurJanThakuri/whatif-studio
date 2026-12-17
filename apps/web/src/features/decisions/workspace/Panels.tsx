import { useState } from 'react';
import type { DecisionDto } from '@whatif/contracts';
import { DECISION_LIMITS } from '@whatif/validation';
import { Alert, Button, Card } from '@/components/ui';
import { decisionsApi } from '../api';
import { FactorSuggestions } from '../../ai/AiParts';
import { useReadiness } from '../../inputs/queries';
import { useDecisionWrite } from '../queries';
import type { Section, Selection } from './types';

function move<T extends { id: string }>(items: T[], id: string, delta: -1 | 1): string[] | null {
  const i = items.findIndex((x) => x.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= items.length) return null;
  const ids = items.map((x) => x.id);
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  return ids;
}

function AddRow({
  label,
  placeholder,
  busy,
  error,
  disabled,
  onAdd,
}: {
  label: string;
  placeholder: string;
  busy: boolean;
  error: string | null;
  disabled: boolean;
  onAdd: (name: string) => void;
}) {
  const [name, setName] = useState('');
  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) {
          onAdd(name.trim());
          setName('');
        }
      }}
    >
      <label htmlFor={`add-${label}`} className="sr-only">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={`add-${label}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={placeholder}
          maxLength={DECISION_LIMITS.nameMax}
          disabled={disabled}
          className="min-h-11 flex-1 rounded-lg border border-line bg-surface px-3 text-base"
        />
        <Button type="submit" loading={busy} disabled={disabled || !name.trim()}>
          Add
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-bad">
          {error}
        </p>
      )}
    </form>
  );
}

export function OptionsPanel({
  decision,
  readOnly,
  selection,
  onSelect,
}: {
  decision: DecisionDto;
  readOnly: boolean;
  selection: Selection;
  onSelect: (s: Selection) => void;
}) {
  const add = useDecisionWrite(decision.id, (name: string) => decisionsApi.addOption(decision.id, { name }));
  const reorder = useDecisionWrite(decision.id, (ids: string[]) =>
    decisionsApi.reorderOptions(decision.id, ids),
  );
  const full = decision.options.length >= DECISION_LIMITS.maxActiveOptions;
  return (
    <Card>
      <h2 className="text-lg font-semibold">Options</h2>
      <p className="mt-1 text-sm text-ink-700">
        The alternatives you’re choosing between. Scenarios — sets of assumptions — are separate and come
        later.
      </p>
      {decision.options.length === 0 ? (
        <p className="mt-4 rounded-lg bg-canvas p-4 text-sm text-ink-700">
          No options yet. Add at least two to compare.
        </p>
      ) : (
        <ol className="mt-4 divide-y divide-line">
          {decision.options.map((o, i) => (
            <li key={o.id} className="flex items-center gap-2 py-2">
              <span aria-hidden className="w-6 text-sm text-ink-500">
                {i + 1}.
              </span>
              <button
                type="button"
                onClick={() => onSelect({ kind: 'option', id: o.id })}
                aria-current={selection?.kind === 'option' && selection.id === o.id}
                className="min-h-11 flex-1 truncate rounded-lg px-2 text-left font-medium hover:bg-canvas aria-[current=true]:bg-brand-50"
              >
                {o.name}
              </button>
              {!readOnly && (
                <span className="flex">
                  <Button
                    variant="ghost"
                    aria-label={`Move ${o.name} up`}
                    disabled={i === 0 || reorder.isPending}
                    onClick={() => {
                      const ids = move(decision.options, o.id, -1);
                      if (ids) reorder.mutate(ids);
                    }}
                  >
                    ↑
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={`Move ${o.name} down`}
                    disabled={i === decision.options.length - 1 || reorder.isPending}
                    onClick={() => {
                      const ids = move(decision.options, o.id, 1);
                      if (ids) reorder.mutate(ids);
                    }}
                  >
                    ↓
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
      {reorder.error && <Alert tone="error">{reorder.error.message}</Alert>}
      {!readOnly && (
        <AddRow
          label="Add an option"
          placeholder={full ? 'Option limit reached' : 'Add an option…'}
          busy={add.isPending}
          error={add.error?.message ?? null}
          disabled={full}
          onAdd={(n) => add.mutate(n)}
        />
      )}
    </Card>
  );
}

export function FactorsPanel({
  decision,
  readOnly,
  selection,
  onSelect,
}: {
  decision: DecisionDto;
  readOnly: boolean;
  selection: Selection;
  onSelect: (s: Selection) => void;
}) {
  const add = useDecisionWrite(decision.id, (name: string) => decisionsApi.addFactor(decision.id, { name }));
  const reorder = useDecisionWrite(decision.id, (ids: string[]) =>
    decisionsApi.reorderFactors(decision.id, ids),
  );
  const full = decision.factors.length >= DECISION_LIMITS.maxFactors;
  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-lg font-semibold">Factors</h2>
        <p className="mt-1 text-sm text-ink-700">
          What matters in this decision — money, learning, stability, family. Importance ratings are your own
          preferences.
        </p>
        {decision.factors.length === 0 ? (
          <p className="mt-4 rounded-lg bg-canvas p-4 text-sm text-ink-700">
            No factors yet. Adding a few helps you compare options on more than numbers.
          </p>
        ) : (
          <ol className="mt-4 divide-y divide-line">
            {decision.factors.map((f, i) => (
              <li key={f.id} className="flex items-center gap-2 py-2">
                <button
                  type="button"
                  onClick={() => onSelect({ kind: 'factor', id: f.id })}
                  aria-current={selection?.kind === 'factor' && selection.id === f.id}
                  className="min-h-11 flex-1 rounded-lg px-2 text-left hover:bg-canvas aria-[current=true]:bg-brand-50"
                >
                  <span className="font-medium">{f.name}</span>
                  <span className="ml-2 text-sm text-ink-500">
                    {f.weight !== null ? `Importance ${f.weight}/10` : 'Importance not set'}
                  </span>
                </button>
                {!readOnly && (
                  <span className="flex">
                    <Button
                      variant="ghost"
                      aria-label={`Move ${f.name} up`}
                      disabled={i === 0 || reorder.isPending}
                      onClick={() => {
                        const ids = move(decision.factors, f.id, -1);
                        if (ids) reorder.mutate(ids);
                      }}
                    >
                      ↑
                    </Button>
                    <Button
                      variant="ghost"
                      aria-label={`Move ${f.name} down`}
                      disabled={i === decision.factors.length - 1 || reorder.isPending}
                      onClick={() => {
                        const ids = move(decision.factors, f.id, 1);
                        if (ids) reorder.mutate(ids);
                      }}
                    >
                      ↓
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
        {reorder.error && <Alert tone="error">{reorder.error.message}</Alert>}
        {!readOnly && (
          <AddRow
            label="Add a factor"
            placeholder={full ? 'Factor limit reached' : 'Add a factor…'}
            busy={add.isPending}
            error={add.error?.message ?? null}
            disabled={full}
            onAdd={(n) => add.mutate(n)}
          />
        )}
      </Card>
      {!readOnly && !full && <FactorSuggestions decision={decision} />}
    </div>
  );
}

export function OverviewPanel({
  decision,
  readOnly,
  goTo,
}: {
  decision: DecisionDto;
  readOnly: boolean;
  goTo: (s: Section) => void;
}) {
  const activate = useDecisionWrite(decision.id, () => decisionsApi.activate(decision.id));
  const hasOptions = decision.options.length >= 2;
  const readiness = useReadiness(decision.id);
  const r = readiness.data;
  const steps: Array<[boolean, string, Section | null]> = [
    [decision.title.trim().length > 0, 'Name the decision', null],
    [hasOptions, 'Add at least two options', 'options'],
    [decision.factors.length > 0, 'Add the factors that matter (recommended)', 'factors'],
    ...(r && r.requiredTotal > 0
      ? ([
          [r.ready, `Enter the required assumptions (${r.requiredProvided} of ${r.requiredTotal})`, 'inputs'],
        ] as Array<[boolean, string, Section | null]>)
      : []),
  ];
  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-lg font-semibold">Where this stands</h2>
        {decision.description && <p className="mt-2 text-ink-700">{decision.description}</p>}
        <ul className="mt-4 space-y-2">
          {steps.map(([done, label, section]) => (
            <li key={label} className="flex min-h-11 items-center gap-3 text-sm">
              <span
                aria-hidden
                className={`grid size-6 place-items-center rounded-full text-xs font-bold ${done ? 'bg-ok text-white' : 'border border-line text-ink-500'}`}
              >
                {done ? '✓' : ''}
              </span>
              <span className={done ? 'text-ink-700' : 'font-medium'}>
                {label}
                <span className="sr-only">{done ? ' — done' : ' — to do'}</span>
              </span>
              {!done && section && !readOnly && (
                <button
                  type="button"
                  onClick={() => goTo(section)}
                  className="ml-auto min-h-11 px-2 text-sm font-semibold text-brand-700 underline"
                >
                  Go
                </button>
              )}
            </li>
          ))}
        </ul>
        {decision.status === 'DRAFT' && !readOnly && (
          <div className="mt-4 space-y-2">
            {activate.error && <Alert tone="error">{activate.error.message}</Alert>}
            <Button
              onClick={() => activate.mutate(undefined)}
              loading={activate.isPending}
              disabled={!hasOptions}
            >
              Start exploring this decision
            </Button>
            {!hasOptions && <p className="text-sm text-ink-500">Add a second option to continue.</p>}
          </div>
        )}
        {decision.status === 'ACTIVE' && (
          <p className="mt-4 text-sm text-ink-700">This decision is active and ready for the next steps.</p>
        )}
      </Card>
      <Card>
        <h2 className="text-base font-semibold">What’s next</h2>
        <p className="mt-1 text-sm text-ink-700">
          Scenarios and comparisons aren’t available yet; they’re being built next. Nothing here is a
          prediction — future results will be projections from the assumptions you enter.
        </p>
      </Card>
    </div>
  );
}
