import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  BottomSheet,
  Button,
  ConfirmDialog,
  ErrorState,
  FullPageSpinner,
  OfflineBanner,
} from '@/components/ui';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { ApiError } from '@/lib/api';
import { InputsPanel } from '../inputs/InputsPanel';
import { JournalPanel } from '../journal/JournalPanel';
import { PlaygroundPanel } from '../playground/PlaygroundPanel';
import { ResultsPanel } from '../results/ResultsPanel';
import { NewVariableForm, VariableForm } from '../inputs/VariableForms';
import { useVariables } from '../inputs/queries';
import { decisionsApi } from './api';
import { CATEGORY_LABEL } from './labels';
import { decisionKey, useDecision, useDecisionWrite } from './queries';
import { StatusBadge } from './StatusBadge';
import { DecisionForm, FactorForm, OptionForm } from './workspace/InspectorForms';
import { FactorsPanel, OptionsPanel, OverviewPanel } from './workspace/Panels';
import { SaveIndicator } from './workspace/SaveIndicator';
import type { Section, Selection } from './workspace/types';

const SECTIONS: Array<[Section, string]> = [
  ['playground', 'Playground'],
  ['overview', 'Overview'],
  ['options', 'Options'],
  ['factors', 'Factors'],
  ['inputs', 'Assumptions'],
  ['results', 'Results'],
  ['journal', 'Decide'],
];

export function WorkspaceScreen() {
  const { id = '' } = useParams();
  const { data: decision, error, isPending, refetch } = useDecision(id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const desktop = useMediaQuery('(min-width: 1024px)');
  const [section, setSection] = useState<Section>('playground');
  const [selection, setSelection] = useState<Selection>(() =>
    window.matchMedia('(min-width: 1024px)').matches ? { kind: 'decision' } : null,
  );
  const [confirm, setConfirm] = useState<null | 'archive' | 'delete'>(null);
  const variables = useVariables(id);

  const archive = useDecisionWrite(id, () => decisionsApi.archive(id));
  const restore = useDecisionWrite(id, () => decisionsApi.restore(id));
  const remove = useMutation({
    mutationFn: () => decisionsApi.remove(id),
    onSuccess: () => {
      qc.removeQueries({ queryKey: decisionKey(id) });
      void qc.invalidateQueries({ queryKey: ['decisions'] });
      navigate('/app', { replace: true });
    },
  });

  if (isPending) return <FullPageSpinner label="Opening your decision…" />;
  if (error instanceof ApiError && error.status === 404) {
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <h1 className="text-xl font-semibold">Decision not found</h1>
        <p className="mt-2 text-ink-700">It may have been deleted, or the link is wrong.</p>
        <Link
          to="/app"
          className="mt-4 inline-flex min-h-11 items-center font-semibold text-brand-700 underline"
        >
          Back to your decisions
        </Link>
      </div>
    );
  }
  if (error || !decision)
    return <ErrorState title="Couldn’t open this decision" onRetry={() => void refetch()} />;

  const readOnly = decision.status === 'ARCHIVED';
  const option =
    selection?.kind === 'option' ? decision.options.find((o) => o.id === selection.id) : undefined;
  const factor =
    selection?.kind === 'factor' ? decision.factors.find((f) => f.id === selection.id) : undefined;
  const variable =
    selection?.kind === 'variable' ? variables.data?.variables.find((v) => v.id === selection.id) : undefined;
  // A selected item can disappear (removed elsewhere); fall back to the decision itself. On desktop the inspector always shows something.
  const effective: Selection =
    (selection?.kind === 'option' && !option) ||
    (selection?.kind === 'factor' && !factor) ||
    (selection?.kind === 'variable' && !variable)
      ? { kind: 'decision' }
      : (selection ?? { kind: 'decision' });
  const select = (s: Selection) => setSelection(s);

  const inspector =
    effective.kind === 'option' && option ? (
      <OptionForm
        key={`${option.id}-${option.version}`}
        decision={decision}
        option={option}
        readOnly={readOnly}
        onDone={() => setSelection({ kind: 'decision' })}
      />
    ) : effective.kind === 'factor' && factor ? (
      <FactorForm
        key={`${factor.id}-${factor.version}`}
        decision={decision}
        factor={factor}
        readOnly={readOnly}
        onDone={() => setSelection({ kind: 'decision' })}
      />
    ) : effective.kind === 'variable' && variable ? (
      <VariableForm
        key={`${variable.id}-${variable.version}`}
        decisionId={decision.id}
        variable={variable}
        readOnly={readOnly}
        onDone={() => setSelection({ kind: 'decision' })}
      />
    ) : effective.kind === 'newVariable' ? (
      <NewVariableForm decisionId={decision.id} onDone={() => setSelection({ kind: 'decision' })} />
    ) : (
      <DecisionForm key={`d-${decision.version}`} decision={decision} readOnly={readOnly} />
    );
  const sheetTitle =
    effective.kind === 'option'
      ? 'Edit option'
      : effective.kind === 'factor'
        ? 'Edit factor'
        : effective.kind === 'variable'
          ? 'Input details'
          : effective.kind === 'newVariable'
            ? 'Add an input'
            : 'Decision details';

  return (
    <div className="flex h-dvh flex-col bg-canvas">
      <OfflineBanner />
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2">
        <Link to="/app" className="flex min-h-11 items-center text-sm font-medium text-brand-700 underline">
          ← Decisions
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <h1 className="truncate text-base font-semibold md:text-lg">{decision.title}</h1>
          <StatusBadge status={decision.status} />
        </div>
        <SaveIndicator />
        <div className="flex gap-2">
          {readOnly ? (
            <Button variant="secondary" loading={restore.isPending} onClick={() => restore.mutate(undefined)}>
              Restore
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => setConfirm('archive')}>
              Archive
            </Button>
          )}
          <Button variant="ghost" onClick={() => setConfirm('delete')}>
            Delete
          </Button>
        </div>
      </header>
      {readOnly && (
        <div className="px-4 pt-3">
          <Alert tone="info">This decision is archived and read-only. Restore it to make changes.</Alert>
        </div>
      )}
      {restore.error && (
        <div className="px-4 pt-3">
          <Alert tone="error">{restore.error.message}</Alert>
        </div>
      )}

      <div
        className={`grid min-h-0 flex-1 ${section === 'playground' ? 'lg:grid-cols-[16rem_minmax(0,1fr)]' : 'lg:grid-cols-[16rem_minmax(0,1fr)_21rem]'}`}
      >
        {/* Left rail: options at a glance (desktop only; mobile uses the Options tab) */}
        <aside
          aria-label="Decision outline"
          className="hidden overflow-y-auto border-r border-line bg-surface p-4 lg:block"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
            {CATEGORY_LABEL[decision.category]}
          </p>
          <h2 className="mt-3 text-sm font-semibold">Options</h2>
          <ul className="mt-1">
            {decision.options.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSection('options');
                    select({ kind: 'option', id: o.id });
                  }}
                  aria-current={effective.kind === 'option' && effective.id === o.id}
                  className="min-h-11 w-full truncate rounded-lg px-2 text-left text-sm hover:bg-canvas aria-[current=true]:bg-brand-50 aria-[current=true]:font-semibold"
                >
                  {o.name}
                </button>
              </li>
            ))}
            {decision.options.length === 0 && <li className="px-2 py-2 text-sm text-ink-500">None yet</li>}
          </ul>
          <h2 className="mt-4 text-sm font-semibold">Factors</h2>
          <ul className="mt-1">
            {decision.factors.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSection('factors');
                    select({ kind: 'factor', id: f.id });
                  }}
                  aria-current={effective.kind === 'factor' && effective.id === f.id}
                  className="min-h-11 w-full truncate rounded-lg px-2 text-left text-sm hover:bg-canvas aria-[current=true]:bg-brand-50 aria-[current=true]:font-semibold"
                >
                  {f.name}
                </button>
              </li>
            ))}
            {decision.factors.length === 0 && <li className="px-2 py-2 text-sm text-ink-500">None yet</li>}
          </ul>
        </aside>

        {/* Center canvas */}
        <main className="min-w-0 overflow-y-auto p-4 md:p-6">
          <div
            role="tablist"
            aria-label="Decision sections"
            className="mb-4 flex gap-1 overflow-x-auto border-b border-line"
          >
            {SECTIONS.map(([key, label]) => (
              <button
                key={key}
                role="tab"
                type="button"
                aria-selected={section === key}
                onClick={() => setSection(key)}
                className={`min-h-11 border-b-2 px-4 text-sm font-medium ${section === key ? 'border-brand-700 text-brand-700' : 'border-transparent text-ink-700'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div
            className={`mx-auto space-y-4 ${section === 'playground' ? 'max-w-6xl' : section === 'results' ? 'max-w-4xl' : 'max-w-2xl'}`}
          >
            {section === 'playground' && (
              <PlaygroundPanel decision={decision} readOnly={readOnly} goTo={setSection} />
            )}
            {section === 'overview' && (
              <OverviewPanel decision={decision} readOnly={readOnly} goTo={setSection} />
            )}
            {section === 'options' && (
              <OptionsPanel decision={decision} readOnly={readOnly} selection={effective} onSelect={select} />
            )}
            {section === 'inputs' && (
              <InputsPanel decision={decision} readOnly={readOnly} selection={effective} onSelect={select} />
            )}
            {section === 'results' && <ResultsPanel decision={decision} />}
            {section === 'journal' && <JournalPanel decision={decision} readOnly={readOnly} />}
            {section === 'factors' && (
              <FactorsPanel decision={decision} readOnly={readOnly} selection={effective} onSelect={select} />
            )}
            {!desktop && (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => setSelection({ kind: 'decision' })}
              >
                Edit decision details
              </Button>
            )}
          </div>
        </main>

        {/* Right inspector (desktop) */}
        {desktop && section !== 'playground' && (
          <aside aria-label="Inspector" className="overflow-y-auto border-l border-line bg-surface p-4">
            {inspector}
          </aside>
        )}
      </div>

      {/* Mobile editor: bottom sheet */}
      {!desktop && (
        <BottomSheet open={selection !== null} title={sheetTitle} onClose={() => setSelection(null)}>
          {inspector}
        </BottomSheet>
      )}

      <ConfirmDialog
        open={confirm === 'archive'}
        title="Archive this decision?"
        body="It moves out of your active list and becomes read-only. Nothing is lost, and you can restore it any time."
        confirmLabel="Archive"
        tone="primary"
        busy={archive.isPending}
        error={archive.error?.message}
        onCancel={() => setConfirm(null)}
        onConfirm={() => archive.mutate(undefined, { onSuccess: () => setConfirm(null) })}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        title={`Delete “${decision.title}”?`}
        body="It moves to Recently deleted and is permanently removed after 30 days. Until then you can recover it from your dashboard."
        confirmLabel="Delete decision"
        busy={remove.isPending}
        error={remove.error?.message}
        onCancel={() => setConfirm(null)}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
