import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { DecisionDto, ResetItemDto, ScenarioDto } from '@whatif/contracts';
import { SCENARIO_LIMITS } from '@whatif/contracts';
import { Alert, Button, Card, ConfirmDialog, SelectField, TextField } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { scenariosApi } from './api';
import { useScenarios, useScenarioWrite } from './queries';

const errorText = (e: unknown) =>
  e instanceof ApiError ? (e.fields[0]?.message ?? e.message) : 'Something went wrong. Please try again.';

const describeItem = (i: ResetItemDto) =>
  `${i.variableLabel}${i.optionName ? ` — ${i.optionName}` : ''}: ${i.status === 'UNKNOWN' ? 'unknown' : String(i.value)}`;

function NameForm({
  initial,
  submitLabel,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  initial: string;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(name.trim());
      }}
    >
      <div className="min-w-56 flex-1">
        <TextField
          label="Scenario name"
          value={name}
          maxLength={SCENARIO_LIMITS.nameMax}
          error={error ?? undefined}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </div>
      <Button type="submit" loading={busy} disabled={name.trim() === ''}>
        {submitLabel}
      </Button>
      <Button type="button" variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}

function ResetDialog({
  decisionId,
  scenario,
  others,
  onClose,
  onDone,
}: {
  decisionId: string;
  scenario: ScenarioDto;
  others: ScenarioDto[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [source, setSource] = useState('BASELINE');
  const body = {
    version: scenario.version,
    source:
      source === 'BASELINE'
        ? ({ type: 'BASELINE' } as const)
        : ({ type: 'SCENARIO', scenarioId: source } as const),
  };
  const preview = useQuery({
    queryKey: ['decision', decisionId, 'reset-preview', scenario.id, scenario.version, source],
    queryFn: () => scenariosApi.reset(decisionId, scenario.id, { ...body, dryRun: true }),
    gcTime: 0,
    staleTime: 0,
  });
  const run = useScenarioWrite(decisionId, () => scenariosApi.reset(decisionId, scenario.id, body));
  const sourceName = others.find((o) => o.id === source)?.name;
  const replaced = preview.data?.replaced ?? [];
  return (
    <ConfirmDialog
      open
      title={`Reset “${scenario.name}”?`}
      confirmLabel="Reset scenario"
      busy={run.isPending}
      error={run.error ? errorText(run.error) : preview.error ? errorText(preview.error) : null}
      onCancel={onClose}
      onConfirm={() => {
        if (preview.data) run.mutate(undefined, { onSuccess: onDone });
      }}
      body={
        <div className="space-y-3">
          <SelectField label="Reset to" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="BASELINE">Baseline (remove all changes)</option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                Copy of “{o.name}”
              </option>
            ))}
          </SelectField>
          {preview.isPending ? (
            <p role="status">Checking what would change…</p>
          ) : replaced.length === 0 ? (
            <p>This scenario has no changes of its own yet, so nothing would be replaced.</p>
          ) : (
            <div>
              <p className="font-medium text-ink-900">
                These {replaced.length} change{replaced.length === 1 ? '' : 's'} will be thrown away:
              </p>
              <ul className="mt-1 max-h-40 list-disc space-y-1 overflow-auto pl-5">
                {replaced.map((i) => (
                  <li key={`${i.variableId}-${i.optionId ?? ''}`}>{describeItem(i)}</li>
                ))}
              </ul>
            </div>
          )}
          {preview.data && sourceName && (
            <p>
              It will then have {preview.data.overridesAfter} change
              {preview.data.overridesAfter === 1 ? '' : 's'} copied from “{sourceName}”.
            </p>
          )}
          {preview.data && !sourceName && <p>Every value will follow the baseline again.</p>}
          <p className="text-ink-500">Its earlier calculations are kept in its history.</p>
        </div>
      }
    />
  );
}

/**
 * Chooses which set of values is being viewed and edited — the baseline or one scenario — and offers the scenario
 * actions. Scenarios store only what they change; every other value follows the baseline.
 */
export function ScenarioBar({
  decision,
  readOnly,
  selectedId,
  onSelect,
}: {
  decision: DecisionDto;
  readOnly: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const list = useScenarios(decision.id);
  const [mode, setMode] = useState<'new' | 'rename' | null>(null);
  const [dialog, setDialog] = useState<'reset' | 'archive' | 'delete' | null>(null);

  const create = useScenarioWrite(decision.id, (name: string) => scenariosApi.create(decision.id, { name }));
  const rename = useScenarioWrite(decision.id, (v: { sid: string; version: number; name: string }) =>
    scenariosApi.rename(decision.id, v.sid, { version: v.version, name: v.name }),
  );
  const duplicate = useScenarioWrite(decision.id, (sid: string) => scenariosApi.duplicate(decision.id, sid));
  const archive = useScenarioWrite(decision.id, (s: ScenarioDto) =>
    scenariosApi.archive(decision.id, s.id, s.version),
  );
  const restore = useScenarioWrite(decision.id, (s: ScenarioDto) =>
    scenariosApi.restore(decision.id, s.id, s.version),
  );
  const remove = useScenarioWrite(decision.id, (s: ScenarioDto) =>
    scenariosApi.remove(decision.id, s.id, s.version),
  );

  if (list.isPending)
    return (
      <Card>
        <p role="status" className="text-sm text-ink-700">
          Loading scenarios…
        </p>
      </Card>
    );
  if (list.error || !list.data)
    return (
      <Card>
        <Alert tone="error">Couldn’t load the scenarios.</Alert>
        <Button className="mt-3" variant="secondary" onClick={() => void list.refetch()}>
          Try again
        </Button>
      </Card>
    );

  const all = list.data.scenarios;
  const active = all.filter((s) => s.status === 'ACTIVE');
  const archived = all.filter((s) => s.status === 'ARCHIVED');
  const current = all.find((s) => s.id === selectedId) ?? null;
  const actionError = [duplicate, archive, restore, remove].map((m) => m.error).find(Boolean);

  const label = (s: ScenarioDto) =>
    `${s.name}${s.overrideCount > 0 ? ` · ${s.overrideCount} change${s.overrideCount === 1 ? '' : 's'}` : ''}`;

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <SelectField
            label="Scenario"
            hint={
              current
                ? 'Only the values you change here belong to this scenario. Everything else follows the baseline, including later baseline edits.'
                : 'The baseline is your starting set of values. Scenarios let you try “what if” changes without touching it.'
            }
            value={current?.id ?? ''}
            onChange={(e) => {
              setMode(null);
              onSelect(e.target.value || null);
            }}
          >
            <option value="">Baseline</option>
            {active.map((s) => (
              <option key={s.id} value={s.id}>
                {label(s)}
              </option>
            ))}
            {archived.length > 0 && (
              <optgroup label="Archived">
                {archived.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (archived)
                  </option>
                ))}
              </optgroup>
            )}
          </SelectField>
        </div>
        {!readOnly && (
          <Button variant="secondary" onClick={() => setMode(mode === 'new' ? null : 'new')}>
            New scenario
          </Button>
        )}
      </div>

      {mode === 'new' && (
        <NameForm
          initial=""
          submitLabel="Create scenario"
          busy={create.isPending}
          error={create.error ? errorText(create.error) : null}
          onCancel={() => {
            create.reset();
            setMode(null);
          }}
          onSubmit={(name) =>
            create.mutate(name, {
              onSuccess: (res) => {
                setMode(null);
                onSelect(res.scenario.id);
              },
            })
          }
        />
      )}

      {current && (
        <div className="mt-4 border-t border-line pt-4">
          {current.status === 'ARCHIVED' && (
            <Alert tone="info">This scenario is archived and read-only. Restore it to change it.</Alert>
          )}
          {mode === 'rename' && (
            <NameForm
              initial={current.name}
              submitLabel="Save name"
              busy={rename.isPending}
              error={rename.error ? errorText(rename.error) : null}
              onCancel={() => {
                rename.reset();
                setMode(null);
              }}
              onSubmit={(name) =>
                rename.mutate(
                  { sid: current.id, version: current.version, name },
                  { onSuccess: () => setMode(null) },
                )
              }
            />
          )}
          {!readOnly && (
            <div className="mt-3 flex flex-wrap gap-2">
              {current.status === 'ACTIVE' ? (
                <>
                  <Button variant="secondary" onClick={() => setMode('rename')}>
                    Rename
                  </Button>
                  <Button
                    variant="secondary"
                    loading={duplicate.isPending}
                    onClick={() =>
                      duplicate.mutate(current.id, { onSuccess: (res) => onSelect(res.scenario.id) })
                    }
                  >
                    Duplicate
                  </Button>
                  <Button variant="secondary" onClick={() => setDialog('reset')}>
                    Reset…
                  </Button>
                  <Button variant="secondary" onClick={() => setDialog('archive')}>
                    Archive
                  </Button>
                </>
              ) : (
                <Button
                  variant="secondary"
                  loading={restore.isPending}
                  onClick={() => restore.mutate(current)}
                >
                  Restore
                </Button>
              )}
              <Button variant="ghost" onClick={() => setDialog('delete')}>
                Delete…
              </Button>
            </div>
          )}
          {actionError && (
            <div className="mt-3">
              <Alert tone="error">{errorText(actionError)}</Alert>
            </div>
          )}
        </div>
      )}

      {current && dialog === 'reset' && (
        <ResetDialog
          decisionId={decision.id}
          scenario={current}
          others={active.filter((s) => s.id !== current.id)}
          onClose={() => setDialog(null)}
          onDone={() => setDialog(null)}
        />
      )}
      <ConfirmDialog
        open={Boolean(current) && dialog === 'archive'}
        title={`Archive “${current?.name ?? ''}”?`}
        tone="primary"
        confirmLabel="Archive"
        busy={archive.isPending}
        error={archive.error ? errorText(archive.error) : null}
        body="It becomes read-only and drops out of the active list. Nothing is deleted, and you can restore it any time."
        onCancel={() => setDialog(null)}
        onConfirm={() => current && archive.mutate(current, { onSuccess: () => setDialog(null) })}
      />
      <ConfirmDialog
        open={Boolean(current) && dialog === 'delete'}
        title={`Delete “${current?.name ?? ''}” permanently?`}
        confirmLabel="Delete scenario"
        busy={remove.isPending}
        error={remove.error ? errorText(remove.error) : null}
        body="This removes the scenario, its changes and all of its calculation history. Your baseline and other scenarios are not affected. This can’t be undone."
        onCancel={() => setDialog(null)}
        onConfirm={() =>
          current &&
          remove.mutate(current, {
            onSuccess: () => {
              setDialog(null);
              onSelect(null);
            },
          })
        }
      />
    </Card>
  );
}
