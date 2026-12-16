import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { AssumptionDto, DecisionDto, VariableDto } from '@whatif/contracts';
import { Alert, Button, Card, ErrorState, SelectField } from '@/components/ui';
import { currencyOptions } from '@/features/settings/options';
import type { Selection } from '../decisions/workspace/types';
import { ResultsCard } from '../scenarios/ResultsCard';
import { ScenarioBar } from '../scenarios/ScenarioBar';
import { useScenarios } from '../scenarios/queries';
import { inputsApi } from './api';
import { ReadinessCard } from './ReadinessCard';
import { useAssumptions, useReadiness, useVariableWrite, useVariables } from './queries';
import { ValueEditor } from './ValueEditor';

function CurrencyPicker({
  decisionId,
  current,
  readOnly,
}: {
  decisionId: string;
  current: string | null;
  readOnly: boolean;
}) {
  const [code, setCode] = useState(current ?? '');
  const save = useVariableWrite(decisionId, (c: string) => inputsApi.setCurrency(decisionId, c));
  return (
    <Card>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (code) save.mutate(code);
        }}
      >
        <div className="min-w-56 flex-1">
          <SelectField
            label="Currency for money inputs"
            hint={current ? undefined : 'Choose one before calculating. Every money input uses it.'}
            value={code}
            disabled={readOnly}
            onChange={(e) => setCode(e.target.value)}
          >
            <option value="">Choose a currency…</option>
            {currencyOptions().map(([c, l]) => (
              <option key={c} value={c}>
                {l}
              </option>
            ))}
          </SelectField>
        </div>
        {!readOnly && (
          <Button type="submit" loading={save.isPending} disabled={!code || code === current}>
            Apply
          </Button>
        )}
      </form>
      {save.error && <Alert tone="error">{save.error.message}</Alert>}
    </Card>
  );
}

function VariableBlock({
  decision,
  variable,
  assumptions,
  readOnly,
  selected,
  onSelect,
  scenario,
}: {
  scenario: { id: string; name: string } | null;
  decision: DecisionDto;
  variable: VariableDto;
  assumptions: AssumptionDto[];
  readOnly: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const slots = variable.perOption ? decision.options : [null];
  return (
    <section
      aria-labelledby={`var-${variable.id}`}
      className={`rounded-card border p-4 ${selected ? 'border-brand-700' : 'border-line'} bg-canvas`}
    >
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 id={`var-${variable.id}`} className="text-base font-semibold">
            {variable.label}
            {variable.required && (
              <span className="ml-2 rounded bg-brand-50 px-1.5 py-0.5 text-xs font-semibold text-brand-700">
                Required
              </span>
            )}
          </h3>
          {variable.description && <p className="mt-1 text-sm text-ink-700">{variable.description}</p>}
        </div>
        <Button variant="ghost" onClick={onSelect} aria-label={`Details for ${variable.label}`}>
          Details
        </Button>
      </div>
      <div className="mt-3 space-y-3">
        {slots.length === 0 && <p className="text-sm text-ink-500">Add an option to enter a value for it.</p>}
        {slots.map((o) => {
          const at = (sid: string | null) =>
            assumptions.find(
              (x) => x.variableId === variable.id && x.optionId === (o?.id ?? null) && x.scenarioId === sid,
            );
          const a = at(scenario?.id ?? null);
          const base = scenario ? at(null) : undefined;
          return (
            <ValueEditor
              key={`${scenario?.id ?? 'base'}-${o?.id ?? 'all'}-${a?.id ?? 'new'}-${a?.version ?? 0}-${base?.version ?? 0}`}
              decisionId={decision.id}
              variable={variable}
              option={o}
              assumption={a}
              inherited={base}
              scenario={scenario}
              readOnly={readOnly}
            />
          );
        })}
      </div>
    </section>
  );
}

export function InputsPanel({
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
  const [params, setParams] = useSearchParams();
  const scenarios = useScenarios(decision.id);
  const wanted = params.get('scenario');
  const scenario = scenarios.data?.scenarios.find((s) => s.id === wanted) ?? null;
  const sid = scenario?.id ?? null;
  const vars = useVariables(decision.id);
  const ass = useAssumptions(decision.id, sid);
  const ready = useReadiness(decision.id, sid);
  const select = (id: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set('scenario', id);
        else next.delete('scenario');
        return next;
      },
      { replace: true },
    );
  const frozen = readOnly || scenario?.status === 'ARCHIVED';

  if (vars.isPending || ass.isPending || scenarios.isPending)
    return (
      <p role="status" className="p-4 text-ink-700">
        Loading inputs…
      </p>
    );
  if (vars.error || ass.error || !vars.data || !ass.data)
    return (
      <ErrorState
        title="Couldn’t load the inputs"
        onRetry={() => {
          void vars.refetch();
          void ass.refetch();
        }}
      />
    );

  const variables = vars.data.variables;
  const money = variables.filter((v) => v.dataType === 'MONEY');
  const groups = variables.reduce<Array<[string, VariableDto[]]>>((acc, v) => {
    const g = acc.find(([name]) => name === v.group);
    if (g) g[1].push(v);
    else acc.push([v.group, [v]]);
    return acc;
  }, []);

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-lg font-semibold">Assumptions</h2>
        <p className="mt-1 text-sm text-ink-700">
          The numbers a projection will use. Mark how sure you are about each one — an unknown is kept as
          unknown, never as zero. Everything here is your own input, not a prediction.
        </p>
      </Card>
      <ScenarioBar decision={decision} readOnly={readOnly} selectedId={sid} onSelect={select} />
      {ready.data && <ReadinessCard readiness={ready.data} />}
      <ResultsCard
        decisionId={decision.id}
        scenarioId={sid}
        canCalculate={Boolean(ready.data?.ready) && !frozen}
        readOnly={frozen}
      />
      {money.length > 0 && (
        <CurrencyPicker
          key={money[0]!.currencyCode ?? 'none'}
          decisionId={decision.id}
          current={money[0]!.currencyCode}
          readOnly={readOnly || sid !== null}
        />
      )}
      {variables.length === 0 && (
        <Card>
          <p className="text-sm text-ink-700">
            This decision has no numeric inputs yet. Custom decisions are compared on your own factors, and
            you can add inputs of your own below.
          </p>
        </Card>
      )}
      {groups.map(([group, list]) => (
        <Card key={group} className="space-y-3">
          <h2 className="text-base font-semibold">{group}</h2>
          {list.map((v) => (
            <VariableBlock
              key={v.id}
              decision={decision}
              variable={v}
              assumptions={ass.data.assumptions}
              readOnly={frozen}
              scenario={scenario}
              selected={selection?.kind === 'variable' && selection.id === v.id}
              onSelect={() => onSelect({ kind: 'variable', id: v.id })}
            />
          ))}
        </Card>
      ))}
      {!readOnly && (
        <Button variant="secondary" onClick={() => onSelect({ kind: 'newVariable' })}>
          Add an input of your own
        </Button>
      )}
    </div>
  );
}
