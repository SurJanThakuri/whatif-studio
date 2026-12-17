import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Icon } from '@/components/Icon';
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
import { useReadiness } from '../inputs/queries';
import { useScenarios } from '../scenarios/queries';
import { CanvasView } from './canvas/CanvasView';
import { CompareView } from './canvas/CompareView';
import { FlowStack } from './canvas/FlowStack';
import { NodeInspector } from './canvas/NodeInspector';
import { useCanvasData } from './canvas/useCanvasData';
import { Navigator } from './workspace/Navigator';
import { JournalPanel } from '../journal/JournalPanel';
import { PlaygroundPanel } from '../playground/PlaygroundPanel';
import { NewVariableForm, VariableForm } from '../inputs/VariableForms';
import { useVariables } from '../inputs/queries';
import { decisionsApi } from './api';
import { decisionKey, useDecision, useDecisionWrite } from './queries';
import { StatusBadge } from './StatusBadge';
import { DecisionForm, FactorForm, OptionForm } from './workspace/InspectorForms';
import { FactorsPanel, OptionsPanel, OverviewPanel } from './workspace/Panels';
import { SaveIndicator } from './workspace/SaveIndicator';
import type { Section, Selection } from './workspace/types';

export function WorkspaceScreen() {
  const { id = '' } = useParams();
  const { data: decision, error, isPending, refetch } = useDecision(id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const desktop = useMediaQuery('(min-width: 1024px)');
  const [section, setSection] = useState<Section>('canvas');
  const [selection, setSelection] = useState<Selection>(() =>
    window.matchMedia('(min-width: 1024px)').matches ? { kind: 'decision' } : null,
  );
  const [confirm, setConfirm] = useState<null | 'archive' | 'delete'>(null);
  const variables = useVariables(id);
  // One active scenario for the whole workspace, kept in the URL (?scenario=) so the toolbar, navigator, canvas and
  // the assumptions editor can never disagree about which set of values is being viewed or edited.
  const [params, setParams] = useSearchParams();
  const scenarioId = params.get('scenario');
  const setScenarioId = useCallback(
    (next: string | null) =>
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (next) p.set('scenario', next);
          else p.delete('scenario');
          return p;
        },
        { replace: true },
      ),
    [setParams],
  );
  const [canvasNode, setCanvasNode] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<'flow' | 'compare'>('flow');
  const scenarios = useScenarios(id);
  const readiness = useReadiness(id);
  const canvasData = useCanvasData(id, scenarioId);
  const activeScenarios = useMemo(
    () => scenarios.data?.scenarios.filter((x) => x.status === 'ACTIVE') ?? [],
    [scenarios.data],
  );
  // a scenario that no longer exists (deleted elsewhere) falls back to the baseline; archived ones stay viewable
  useEffect(() => {
    if (scenarioId && scenarios.isSuccess && !scenarios.data?.scenarios.some((x) => x.id === scenarioId))
      setScenarioId(null);
  }, [scenarioId, scenarios.isSuccess, scenarios.data, setScenarioId]);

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

  const goSection = (next: Section) => {
    setSection(next);
    setNavOpen(false);
  };
  const editOption = (optionId: string) => {
    goSection('options');
    select({ kind: 'option', id: optionId });
  };
  const showInspector = desktop && ['canvas', 'overview', 'options', 'factors', 'inputs'].includes(section);
  const canvasInspector = (
    <NodeInspector
      decision={decision}
      data={canvasData}
      node={canvasNode}
      goTo={goSection}
      editOption={editOption}
    />
  );

  const scenarioTabs = (
    <div
      role="tablist"
      aria-label="Scenario selector"
      className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-line bg-surface-low p-0.5"
    >
      {[
        { id: null as string | null, name: 'Baseline' },
        ...activeScenarios.map((x) => ({ id: x.id as string | null, name: x.name })),
      ].map((x) => (
        <button
          key={x.id ?? 'base'}
          role="tab"
          type="button"
          aria-selected={scenarioId === x.id}
          onClick={() => setScenarioId(x.id)}
          className={`min-h-8 whitespace-nowrap rounded-md px-3 text-xs font-medium ${scenarioId === x.id ? 'bg-surface text-brand-700 shadow-sm' : 'text-ink-700 hover:text-ink-900'}`}
        >
          {x.name}
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex h-dvh flex-col bg-canvas">
      <OfflineBanner />
      <header className="flex min-h-[52px] shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-surface px-3 py-1.5">
        {!desktop && (
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setNavOpen(true)}
            className="flex size-10 items-center justify-center rounded-lg text-ink-700 hover:bg-surface-low"
          >
            <Icon name="menu" size={20} />
          </button>
        )}
        <Link
          to="/app"
          aria-label="Back to decisions"
          className="flex size-9 items-center justify-center rounded-lg text-ink-700 hover:bg-surface-low"
        >
          <Icon name="back" size={18} />
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-2 md:flex-none">
          <Icon name="tree" size={18} className="text-brand-700" />
          <h1 className="truncate font-display text-sm font-semibold md:max-w-[22rem] md:text-base">
            {decision.title}
          </h1>
          <StatusBadge status={decision.status} />
        </div>
        <SaveIndicator />
        {desktop && <div className="mx-auto">{scenarioTabs}</div>}
        <div className="ml-auto flex items-center gap-2">
          {desktop && (
            <Button variant="secondary" className="min-h-9" onClick={() => goSection('results')}>
              <Icon name="compare" size={15} /> Compare
            </Button>
          )}
          <details className="relative">
            <summary
              className="flex size-9 cursor-pointer list-none items-center justify-center rounded-lg border border-line text-ink-700 hover:bg-surface-low"
              aria-label="More actions"
            >
              <Icon name="more" size={16} />
            </summary>
            <div className="absolute right-0 z-40 mt-1 w-44 rounded-xl border border-line bg-surface p-1 shadow-node">
              {readOnly ? (
                <button
                  type="button"
                  className="min-h-10 w-full rounded-lg px-3 text-left text-sm hover:bg-surface-low"
                  onClick={() => restore.mutate(undefined)}
                >
                  Restore
                </button>
              ) : (
                <button
                  type="button"
                  className="min-h-10 w-full rounded-lg px-3 text-left text-sm hover:bg-surface-low"
                  onClick={() => setConfirm('archive')}
                >
                  Archive
                </button>
              )}
              <button
                type="button"
                className="min-h-10 w-full rounded-lg px-3 text-left text-sm text-bad hover:bg-surface-low"
                onClick={() => setConfirm('delete')}
              >
                Delete
              </button>
            </div>
          </details>
          <Button className="min-h-9" onClick={() => goSection('journal')}>
            Review decision
          </Button>
        </div>
      </header>
      {!desktop && (
        <div className="flex shrink-0 justify-center border-b border-line bg-surface px-3 py-2">
          {scenarioTabs}
        </div>
      )}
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

      <div className="flex min-h-0 flex-1">
        {desktop && (
          <aside
            aria-label="Decision navigator"
            className="w-[244px] shrink-0 border-r border-line bg-surface"
          >
            <Navigator
              decision={decision}
              section={section}
              onSection={goSection}
              readiness={readiness.data}
              scenarios={activeScenarios}
              scenarioId={scenarioId}
              onScenario={setScenarioId}
            />
          </aside>
        )}

        <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">
          {section === 'canvas' ? (
            desktop ? (
              <CanvasView
                decision={decision}
                data={canvasData}
                scenarioId={scenarioId}
                selected={canvasNode}
                onSelect={setCanvasNode}
              />
            ) : (
              <>
                <div
                  role="tablist"
                  aria-label="Phone views"
                  className="flex shrink-0 gap-4 border-b border-line bg-surface px-4"
                >
                  {(
                    [
                      ['flow', 'Decision flow'],
                      ['compare', 'Compare options'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      role="tab"
                      type="button"
                      aria-selected={mobileTab === k}
                      onClick={() => setMobileTab(k)}
                      className={`min-h-11 border-b-2 text-sm font-medium ${mobileTab === k ? 'border-brand-700 text-brand-700' : 'border-transparent text-ink-700'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {mobileTab === 'flow' ? (
                  <FlowStack decision={decision} data={canvasData} onSelect={setCanvasNode} />
                ) : (
                  <div className="p-4">
                    <CompareView decision={decision} data={canvasData} scenarioId={scenarioId} />
                  </div>
                )}
              </>
            )
          ) : (
            <div className="p-4 md:p-6">
              <div
                className={`mx-auto space-y-4 ${section === 'playground' ? 'max-w-6xl' : section === 'results' ? 'max-w-5xl' : 'max-w-2xl'}`}
              >
                {section === 'playground' && (
                  <PlaygroundPanel decision={decision} readOnly={readOnly} goTo={goSection} />
                )}
                {section === 'overview' && (
                  <OverviewPanel decision={decision} readOnly={readOnly} goTo={goSection} />
                )}
                {section === 'options' && (
                  <OptionsPanel
                    decision={decision}
                    readOnly={readOnly}
                    selection={effective}
                    onSelect={select}
                  />
                )}
                {section === 'inputs' && (
                  <InputsPanel
                    decision={decision}
                    readOnly={readOnly}
                    selection={effective}
                    onSelect={select}
                  />
                )}
                {section === 'results' && (
                  <CompareView decision={decision} data={canvasData} scenarioId={scenarioId} />
                )}
                {section === 'journal' && <JournalPanel decision={decision} readOnly={readOnly} />}
                {section === 'factors' && (
                  <FactorsPanel
                    decision={decision}
                    readOnly={readOnly}
                    selection={effective}
                    onSelect={select}
                  />
                )}
                {!desktop && ['overview', 'options', 'factors', 'inputs'].includes(section) && (
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() => setSelection({ kind: 'decision' })}
                  >
                    Edit decision details
                  </Button>
                )}
              </div>
            </div>
          )}
        </main>

        {showInspector && (
          <aside
            aria-label="Inspector"
            className="w-[300px] shrink-0 overflow-y-auto border-l border-line bg-surface p-4"
          >
            {section === 'canvas' ? canvasInspector : inspector}
          </aside>
        )}
      </div>

      {!desktop && navOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="w-72 max-w-[85%] bg-surface shadow-xl">
            <div className="flex justify-end p-2">
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setNavOpen(false)}
                className="flex size-10 items-center justify-center rounded-lg hover:bg-surface-low"
              >
                <Icon name="close" size={20} />
              </button>
            </div>
            <Navigator
              decision={decision}
              section={section}
              onSection={goSection}
              readiness={readiness.data}
              scenarios={activeScenarios}
              scenarioId={scenarioId}
              onScenario={(x) => {
                setScenarioId(x);
                setNavOpen(false);
              }}
            />
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            className="flex-1 bg-ink-900/40"
            onClick={() => setNavOpen(false)}
          />
        </div>
      )}

      {/* Mobile: inspector as a bottom sheet (canvas nodes, or the editor forms) */}
      {!desktop && (
        <BottomSheet
          open={section === 'canvas' ? canvasNode !== null : selection !== null}
          title={section === 'canvas' ? 'Details' : sheetTitle}
          onClose={() => (section === 'canvas' ? setCanvasNode(null) : setSelection(null))}
        >
          {section === 'canvas' ? canvasInspector : inspector}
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
