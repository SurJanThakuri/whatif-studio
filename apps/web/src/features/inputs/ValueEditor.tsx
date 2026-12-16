import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { AssumptionDto, AssumptionStatus, OptionDto, VariableDto } from '@whatif/contracts';
import { INPUT_LIMITS } from '@whatif/validation';
import { Alert, Button } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { ASSUMPTION_STATUS_LABEL, STATUS_HELP } from '../decisions/labels';
import { inputsApi } from './api';
import { assumptionsKey, useAssumptionWrite } from './queries';

const STATUSES: AssumptionStatus[] = ['CONFIRMED', 'ESTIMATE', 'ASSUMPTION', 'UNKNOWN'];

interface Draft {
  status: AssumptionStatus;
  value: string;
  source: string;
  notes: string;
}

const fromServer = (a: AssumptionDto | undefined): Draft => ({
  status: a?.status ?? 'ESTIMATE',
  value: a?.value === null || a?.value === undefined ? '' : String(a.value),
  source: a?.sourceDescription ?? '',
  notes: a?.notes ?? '',
});

const inputMode = (v: VariableDto) =>
  v.dataType === 'INTEGER'
    ? 'numeric'
    : ['MONEY', 'DECIMAL', 'PERCENT'].includes(v.dataType)
      ? 'decimal'
      : undefined;

/**
 * One input value (for the whole decision, or for one option). The draft lives in local state, so a validation
 * or network error never discards what the user typed; it is replaced only when the server confirms a save or
 * the user chooses to load the latest version.
 */
export function ValueEditor({
  decisionId,
  variable,
  option,
  assumption,
  inherited,
  scenario,
  readOnly,
}: {
  decisionId: string;
  variable: VariableDto;
  option: OptionDto | null;
  /** The value stored for exactly this scope (baseline row, or this scenario's override). */
  assumption: AssumptionDto | undefined;
  /** In a scenario with no override: the baseline value that applies. */
  inherited?: AssumptionDto;
  scenario?: { id: string; name: string } | null;
  readOnly: boolean;
}) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => fromServer(assumption ?? inherited));
  const [open, setOpen] = useState(() => Boolean(assumption?.sourceDescription || assumption?.notes));
  const server = fromServer(assumption ?? inherited);
  const dirty = (Object.keys(draft) as Array<keyof Draft>).some((k) => draft[k] !== server[k]);
  const idBase = `${variable.id}-${option?.id ?? 'all'}`;
  const name = `${variable.label}${option ? ` — ${option.name}` : ''}`;

  const save = useAssumptionWrite(
    decisionId,
    (d: Draft) =>
      inputsApi.putAssumptions(
        decisionId,
        [
          {
            variableId: variable.id,
            optionId: option?.id ?? null,
            status: d.status,
            value:
              d.status === 'UNKNOWN'
                ? null
                : variable.dataType === 'BOOLEAN'
                  ? d.value === 'true'
                  : d.value.trim(),
            sourceDescription: d.source.trim() || null,
            notes: d.notes.trim() || null,
            expectedVersion: assumption?.version ?? null,
          },
        ],
        scenario?.id,
      ),
    scenario?.id,
  );
  const clear = useAssumptionWrite(
    decisionId,
    () => inputsApi.clearAssumption(decisionId, assumption!.id, assumption!.version, scenario?.id),
    scenario?.id,
  );

  const error = save.error ?? clear.error;
  const conflict = error instanceof ApiError && error.code === 'VERSION_CONFLICT';
  const fieldMsg =
    error instanceof ApiError && error.code === 'VALIDATION_FAILED'
      ? error.fields.find((f) => f.path.endsWith('value'))?.message
      : undefined;
  const generalMsg =
    error && !conflict && !fieldMsg
      ? error instanceof ApiError
        ? error.message
        : 'Something went wrong. Please try again.'
      : null;
  const unknown = draft.status === 'UNKNOWN';
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const unit = [variable.dataType === 'MONEY' ? variable.currencyCode : null, variable.unit]
    .filter(Boolean)
    .join(' · ');

  return (
    <form
      aria-label={name}
      className="rounded-lg border border-line bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(draft, { onSuccess: () => setOpen(false) });
      }}
    >
      {option && <p className="mb-2 text-sm font-semibold">{option.name}</p>}
      {scenario && (
        <p className="mb-2 text-xs font-semibold text-ink-700">
          {assumption
            ? `Changed in “${scenario.name}”`
            : inherited
              ? 'From the baseline — change it to make it this scenario’s own'
              : 'Not set in the baseline'}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <label htmlFor={`${idBase}-v`} className="text-sm font-medium">
              Value<span className="sr-only"> for {name}</span>
            </label>
            {unit && (
              <span id={`${idBase}-unit`} className="text-sm text-ink-500">
                ({unit})
              </span>
            )}
          </div>
          {variable.dataType === 'BOOLEAN' ? (
            <select
              id={`${idBase}-v`}
              value={draft.value}
              disabled={readOnly || unknown}
              onChange={(e) => set({ value: e.target.value })}
              className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
            >
              <option value="">Choose…</option>
              <option value="true">Yes</option>
              <option value="false">No</option>
            </select>
          ) : (
            <input
              id={`${idBase}-v`}
              type={variable.dataType === 'DATE' ? 'date' : 'text'}
              inputMode={inputMode(variable)}
              autoComplete="off"
              value={unknown ? '' : draft.value}
              disabled={readOnly || unknown}
              placeholder={unknown ? 'Unknown — not the same as 0' : undefined}
              maxLength={INPUT_LIMITS.textValueMax}
              aria-invalid={fieldMsg ? true : undefined}
              aria-describedby={
                [unit ? `${idBase}-unit` : '', fieldMsg ? `${idBase}-err` : ''].filter(Boolean).join(' ') ||
                undefined
              }
              onChange={(e) => set({ value: e.target.value })}
              className={`mt-1 block min-h-11 w-full rounded-lg border bg-surface px-3 text-base placeholder:text-ink-500 ${fieldMsg ? 'border-bad' : 'border-line'}`}
            />
          )}
          {fieldMsg && (
            <p id={`${idBase}-err`} role="alert" className="mt-1 text-sm text-bad">
              {fieldMsg}
            </p>
          )}
        </div>
        <div>
          <label htmlFor={`${idBase}-s`} className="block text-sm font-medium">
            How sure?<span className="sr-only"> for {name}</span>
          </label>
          <select
            id={`${idBase}-s`}
            value={draft.status}
            disabled={readOnly}
            onChange={(e) =>
              set({
                status: e.target.value as AssumptionStatus,
                ...(e.target.value === 'UNKNOWN' ? { value: '' } : {}),
              })
            }
            className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {ASSUMPTION_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="mt-1 text-xs text-ink-500">{STATUS_HELP[draft.status]}</p>

      {open && (
        <div className="mt-3 grid gap-3">
          <label className="block text-sm font-medium" htmlFor={`${idBase}-src`}>
            Where does this come from?
            <input
              id={`${idBase}-src`}
              value={draft.source}
              maxLength={INPUT_LIMITS.sourceMax}
              disabled={readOnly}
              onChange={(e) => set({ source: e.target.value })}
              className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base font-normal"
            />
          </label>
          <label className="block text-sm font-medium" htmlFor={`${idBase}-notes`}>
            Notes
            <textarea
              id={`${idBase}-notes`}
              rows={2}
              value={draft.notes}
              maxLength={INPUT_LIMITS.notesMax}
              disabled={readOnly}
              onChange={(e) => set({ notes: e.target.value })}
              className="mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-base font-normal"
            />
          </label>
        </div>
      )}

      {conflict && (
        <div className="mt-3">
          <Alert tone="error">
            This value was changed elsewhere.{' '}
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => {
                save.reset();
                clear.reset();
                void qc.invalidateQueries({ queryKey: assumptionsKey(decisionId, scenario?.id) });
              }}
            >
              Load the latest
            </button>{' '}
            (what you typed stays here until you do).
          </Alert>
        </div>
      )}
      {generalMsg && (
        <div className="mt-3">
          <Alert tone="error">{generalMsg}</Alert>
        </div>
      )}

      {!readOnly && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            loading={save.isPending}
            disabled={!dirty || (draft.status !== 'UNKNOWN' && draft.value.trim() === '')}
          >
            Save<span className="sr-only"> {name}</span>
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? 'Hide source & notes' : 'Add source & notes'}
          </Button>
          {assumption && (
            <Button
              type="button"
              variant="ghost"
              loading={clear.isPending}
              onClick={() => clear.mutate(undefined)}
            >
              {scenario ? 'Revert to baseline' : 'Clear'}
              <span className="sr-only"> {name}</span>
            </Button>
          )}
          {dirty && <span className="text-xs text-ink-500">Not saved yet</span>}
        </div>
      )}
    </form>
  );
}
