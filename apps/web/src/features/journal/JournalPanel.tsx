import { useState, type ReactNode } from 'react';
import type {
  ActionDto,
  ActionStatus,
  DecisionDto,
  OutcomeDto,
  OutcomeResponse,
  ReviewDto,
} from '@whatif/contracts';
import { Alert, Button, Card, ConfirmDialog, SelectField, TextField } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useScenarios } from '../scenarios/queries';
import { ReviewPrompts } from '../ai/AiParts';
import { journalApi } from './api';
import { useActions, useJournalWrite, useOutcome, useReviews } from './queries';

const today = () => new Date().toISOString().slice(0, 10);
const errText = (e: unknown) =>
  e instanceof ApiError ? (e.fields[0]?.message ?? e.message) : 'Something went wrong. Please try again.';
const fieldErr = (e: unknown, path: string) =>
  e instanceof ApiError
    ? e.fields.find((f) => f.path === path || f.path.startsWith(`${path}.`))?.message
    : undefined;

const CONFIDENCE: Record<number, string> = {
  1: '1 – Not at all sure',
  2: '2 – Not very sure',
  3: '3 – Somewhat sure',
  4: '4 – Fairly sure',
  5: '5 – Very sure',
};
const STATUS_LABEL: Record<ActionStatus, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  DONE: 'Done',
  CANCELLED: 'Cancelled',
};

function Area({
  id,
  label,
  value,
  onChange,
  rows = 3,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <textarea
        id={id}
        rows={rows}
        maxLength={4000}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block w-full rounded-lg border border-line bg-surface px-3 py-2 text-base"
      />
    </div>
  );
}

// ---------------------------------------------------------------- outcome

function OutcomeForm({
  decision,
  outcome,
  onDone,
}: {
  decision: DecisionDto;
  outcome: OutcomeDto | null;
  onDone: () => void;
}) {
  const scenarios = useScenarios(decision.id);
  const [optionId, setOptionId] = useState(outcome?.selectedOptionId ?? '');
  const [rationale, setRationale] = useState(outcome?.rationale ?? '');
  const [confidence, setConfidence] = useState(outcome?.confidence ? String(outcome.confidence) : '');
  const [decidedAt, setDecidedAt] = useState(outcome?.decidedAt ?? today());
  const [reviewAt, setReviewAt] = useState(outcome?.reviewAt ?? '');
  const [basis, setBasis] = useState(outcome?.basis?.scenarioId ?? '');
  const save = useJournalWrite(decision.id, () =>
    journalApi.putOutcome(decision.id, {
      selectedOptionId: optionId,
      rationale,
      confidence: confidence ? Number(confidence) : null,
      decidedAt,
      reviewAt: reviewAt || null,
      basisScenarioId: basis || null,
      expectedVersion: outcome?.version ?? null,
    }),
  );
  const conflict = save.error instanceof ApiError && save.error.code === 'VERSION_CONFLICT';
  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(undefined, { onSuccess: onDone });
      }}
    >
      <SelectField
        label="The option I chose"
        value={optionId}
        error={fieldErr(save.error, 'selectedOptionId')}
        onChange={(e) => setOptionId(e.target.value)}
      >
        <option value="">Choose an option…</option>
        {decision.options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </SelectField>
      <Area id="rationale" label="Why (optional)" value={rationale} onChange={setRationale} />
      <SelectField
        label="How sure are you? (optional)"
        hint="Your own sense of confidence. It isn’t a probability and nothing in the app calculates with it."
        value={confidence}
        onChange={(e) => setConfidence(e.target.value)}
      >
        <option value="">Not stated</option>
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>
            {CONFIDENCE[n]}
          </option>
        ))}
      </SelectField>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Decision date"
          type="date"
          max={today()}
          value={decidedAt}
          error={fieldErr(save.error, 'decidedAt')}
          onChange={(e) => setDecidedAt(e.target.value)}
        />
        <TextField
          label="Review date (optional)"
          type="date"
          value={reviewAt}
          hint="When you’d like to look back. Reminders aren’t available yet, so nothing will notify you."
          error={fieldErr(save.error, 'reviewAt')}
          onChange={(e) => setReviewAt(e.target.value)}
        />
      </div>
      <SelectField
        label="Projection to compare with later"
        hint="Later reviews compare what actually happened with the latest calculation of this one, as it is today."
        value={basis}
        onChange={(e) => setBasis(e.target.value)}
      >
        <option value="">Baseline</option>
        {(scenarios.data?.scenarios ?? []).map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </SelectField>
      {conflict && (
        <Alert tone="error">
          The recorded choice was changed elsewhere. Reload this page to see the latest, then try again.
        </Alert>
      )}
      {save.error &&
        !conflict &&
        !fieldErr(save.error, 'selectedOptionId') &&
        !fieldErr(save.error, 'decidedAt') &&
        !fieldErr(save.error, 'reviewAt') && <Alert tone="error">{errText(save.error)}</Alert>}
      <div className="flex gap-3">
        <Button type="submit" loading={save.isPending} disabled={!optionId}>
          {outcome ? 'Save changes' : 'Record my choice'}
        </Button>
        {outcome && (
          <Button type="button" variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function OutcomeCard({
  decision,
  readOnly,
  data,
}: {
  decision: DecisionDto;
  readOnly: boolean;
  data: OutcomeResponse;
}) {
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const reopen = useJournalWrite(decision.id, () => journalApi.reopen(decision.id));
  const o = data.outcome;
  return (
    <Card>
      <h2 className="text-lg font-semibold">Your choice</h2>
      {!o && decision.status === 'DRAFT' && (
        <p className="mt-2 text-sm text-ink-700">
          Activate this decision (it needs at least two options) before recording a choice.
        </p>
      )}
      {!o && decision.status !== 'DRAFT' && !readOnly && !editing && (
        <>
          <p className="mt-2 text-sm text-ink-700">
            Nothing is chosen for you. When you’ve decided, record it here so you can look back later.
          </p>
          <OutcomeForm decision={decision} outcome={null} onDone={() => setEditing(false)} />
        </>
      )}
      {o && !editing && (
        <div className="mt-2 space-y-2 text-sm">
          <p>
            <span className="rounded-full bg-green-50 px-3 py-1 font-semibold text-ok">Decided</span>{' '}
            <strong>{o.selectedOptionName}</strong> on {o.decidedAt}
          </p>
          {o.rationale && <p className="whitespace-pre-wrap text-ink-700">{o.rationale}</p>}
          <p className="text-ink-700">
            Confidence (self-reported, not a probability):{' '}
            {o.confidence ? CONFIDENCE[o.confidence] : 'not stated'}
          </p>
          {o.reviewAt && <p className="text-ink-700">Review on {o.reviewAt}</p>}
          <p className="text-ink-700">
            {o.basis
              ? `Compared against the ${o.basis.scenarioName ? `“${o.basis.scenarioName}” scenario` : 'baseline'} calculation from ${new Date(o.basis.calculatedAt).toLocaleString()}.`
              : 'No calculation existed when you decided, so there is no projection to compare with.'}
          </p>
          {data.expectation.length > 0 && (
            <details>
              <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                What the original projection said
              </summary>
              <ul className="list-disc pl-5">
                {data.expectation.map((e) => (
                  <li key={e.metricKey}>
                    {e.label}: {e.value}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {!readOnly && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Edit
              </Button>
              <Button variant="secondary" onClick={() => setConfirm(true)}>
                Reopen decision…
              </Button>
            </div>
          )}
        </div>
      )}
      {o && editing && <OutcomeForm decision={decision} outcome={o} onDone={() => setEditing(false)} />}
      {data.history.length > 0 && (
        <details className="mt-3">
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">
            Earlier choices ({data.history.length})
          </summary>
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-700">
            {data.history.map((h) => (
              <li key={h.id}>
                {h.selectedOptionName} — decided {h.decidedAt}, reopened {h.supersededAt?.slice(0, 10)}
              </li>
            ))}
          </ul>
        </details>
      )}
      <ConfirmDialog
        open={confirm}
        tone="primary"
        title="Reopen this decision?"
        confirmLabel="Reopen"
        busy={reopen.isPending}
        error={reopen.error ? errText(reopen.error) : null}
        body="The decision becomes active again so you can revise it. Your current choice stays in the history and your reviews stay with it."
        onCancel={() => setConfirm(false)}
        onConfirm={() => reopen.mutate(undefined, { onSuccess: () => setConfirm(false) })}
      />
    </Card>
  );
}

// ---------------------------------------------------------------- actions

function ActionRow({ decisionId, a, readOnly }: { decisionId: string; a: ActionDto; readOnly: boolean }) {
  const update = useJournalWrite(decisionId, (status: ActionStatus) =>
    journalApi.updateAction(decisionId, a.id, { version: a.version, status }),
  );
  const remove = useJournalWrite(decisionId, () => journalApi.deleteAction(decisionId, a.id, a.version));
  const overdue = a.dueAt !== null && a.dueAt < today() && a.status !== 'DONE' && a.status !== 'CANCELLED';
  const err = update.error ?? remove.error;
  return (
    <li className="rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p
            className={`font-medium ${a.status === 'DONE' || a.status === 'CANCELLED' ? 'text-ink-500 line-through' : ''}`}
          >
            {a.title}
          </p>
          <p className="text-sm text-ink-700">
            {a.dueAt ? `Due ${a.dueAt}` : 'No due date'}
            {overdue && <strong> — overdue</strong>}
          </p>
        </div>
        <div>
          <label className="sr-only" htmlFor={`st-${a.id}`}>
            Status of {a.title}
          </label>
          <select
            id={`st-${a.id}`}
            value={a.status}
            disabled={readOnly || update.isPending}
            onChange={(e) => update.mutate(e.target.value as ActionStatus)}
            className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base"
          >
            {(Object.keys(STATUS_LABEL) as ActionStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        {!readOnly && (
          <Button variant="ghost" loading={remove.isPending} onClick={() => remove.mutate(undefined)}>
            Delete<span className="sr-only"> {a.title}</span>
          </Button>
        )}
      </div>
      {err && (
        <div className="mt-2">
          <Alert tone="error">{errText(err)}</Alert>
        </div>
      )}
    </li>
  );
}

function ActionsCard({ decision, readOnly }: { decision: DecisionDto; readOnly: boolean }) {
  const list = useActions(decision.id);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const create = useJournalWrite(decision.id, () =>
    journalApi.createAction(decision.id, { title: title.trim(), description: '', dueAt: due || null }),
  );
  return (
    <Card>
      <h2 className="text-lg font-semibold">Next steps</h2>
      {list.isPending && (
        <p role="status" className="mt-2 text-sm">
          Loading…
        </p>
      )}
      {list.error && <Alert tone="error">Couldn’t load the actions.</Alert>}
      {list.data && list.data.actions.length === 0 && (
        <p className="mt-2 text-sm text-ink-700">No steps yet.</p>
      )}
      <ul className="mt-3 space-y-2">
        {list.data?.actions.map((a) => (
          <ActionRow key={`${a.id}-${a.version}`} decisionId={decision.id} a={a} readOnly={readOnly} />
        ))}
      </ul>
      {!readOnly && (
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(undefined, {
              onSuccess: () => {
                setTitle('');
                setDue('');
              },
            });
          }}
        >
          <div className="min-w-56 flex-1">
            <TextField
              label="New step"
              value={title}
              maxLength={120}
              error={fieldErr(create.error, 'title')}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <TextField
            label="Due (optional)"
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
          <Button type="submit" loading={create.isPending} disabled={!title.trim()}>
            Add step
          </Button>
        </form>
      )}
      {create.error && !fieldErr(create.error, 'title') && (
        <div className="mt-2">
          <Alert tone="error">{errText(create.error)}</Alert>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- reviews

function ReviewView({ r }: { r: ReviewDto }) {
  const prose: Array<[string, string]> = [
    ['What happened', r.narrative],
    ['What went well', r.whatWentWell],
    ['What changed', r.whatChanged],
    ['What I learned', r.lessonsLearned],
  ];
  return (
    <li className="rounded-lg border border-line p-3 text-sm">
      <p className="font-semibold">Review of {r.reviewedAt}</p>
      {prose
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k} className="mt-2">
            <h4 className="font-medium">{k}</h4>
            <p className="whitespace-pre-wrap text-ink-700">{v}</p>
          </div>
        ))}
      {r.actualValues.length > 0 && (
        <div className="mt-3 overflow-auto">
          <table className="w-full text-left">
            <caption className="pb-1 text-left font-medium">
              Actual compared with the original projection
            </caption>
            <thead>
              <tr>
                {['Measure', 'Projected', 'Actual', 'Difference'].map((h) => (
                  <th key={h} scope="col" className="px-2 py-1 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.actualValues.map((v) => (
                <tr key={v.metricKey} className="border-t border-line">
                  <th scope="row" className="px-2 py-1 font-normal">
                    {v.label}
                  </th>
                  <td className="px-2 py-1">{v.expected ?? '—'}</td>
                  <td className="px-2 py-1">{v.actual}</td>
                  <td className="px-2 py-1">
                    {v.difference === null
                      ? '—'
                      : `${Number(v.difference) > 0 ? '+' : ''}${v.difference} (${Number(v.difference) > 0 ? 'above' : Number(v.difference) < 0 ? 'below' : 'same as'} the projection)`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </li>
  );
}

function ReviewsCard({
  decision,
  readOnly,
  data,
}: {
  decision: DecisionDto;
  readOnly: boolean;
  data: OutcomeResponse;
}) {
  const list = useReviews(decision.id);
  const [narrative, setNarrative] = useState('');
  const [well, setWell] = useState('');
  const [changed, setChanged] = useState('');
  const [lessons, setLessons] = useState('');
  const [reviewedAt, setReviewedAt] = useState(today());
  const [actual, setActual] = useState<Record<string, string>>({});
  const reset = () => {
    setNarrative('');
    setWell('');
    setChanged('');
    setLessons('');
    setActual({});
    setReviewedAt(today());
  };
  const create = useJournalWrite(decision.id, () =>
    journalApi.createReview(decision.id, {
      reviewedAt,
      narrative,
      whatWentWell: well,
      whatChanged: changed,
      lessonsLearned: lessons,
      actualValues: Object.entries(actual)
        .filter(([, v]) => v.trim() !== '')
        .map(([metricKey, v]) => ({ metricKey, actual: v.trim() })),
    }),
  );
  const decided = decision.status === 'DECIDED' && data.outcome !== null;
  const empty =
    !narrative && !well && !changed && !lessons && Object.values(actual).every((v) => v.trim() === '');
  return (
    <Card>
      <h2 className="text-lg font-semibold">Looking back</h2>
      <p className="mt-1 text-sm text-ink-700">
        Each review is a new dated record. Your original projection and assumptions are never changed.
      </p>
      {decided && !readOnly && (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(undefined, {
              onSuccess: () => {
                reset();
                create.reset();
                void list.refetch();
              },
            });
          }}
        >
          <TextField
            label="Review date"
            type="date"
            max={today()}
            value={reviewedAt}
            error={fieldErr(create.error, 'reviewedAt')}
            onChange={(e) => setReviewedAt(e.target.value)}
          />
          <Area id="rv-n" label="What happened" value={narrative} onChange={setNarrative} />
          {data.expectation.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">What actually happened, in numbers (optional)</legend>
              {data.expectation.map((e) => (
                <TextField
                  key={e.metricKey}
                  label={`Actual: ${e.label}`}
                  hint={`Projected ${e.value}`}
                  inputMode="decimal"
                  value={actual[e.metricKey] ?? ''}
                  error={fieldErr(
                    create.error,
                    `actualValues.${Object.keys(actual)
                      .filter((k) => actual[k]?.trim())
                      .indexOf(e.metricKey)}`,
                  )}
                  onChange={(ev) => setActual((a) => ({ ...a, [e.metricKey]: ev.target.value }))}
                />
              ))}
            </fieldset>
          )}
          <Area id="rv-w" label="What went well" value={well} onChange={setWell} rows={2} />
          <Area id="rv-c" label="What changed" value={changed} onChange={setChanged} rows={2} />
          <Area id="rv-l" label="What I learned" value={lessons} onChange={setLessons} rows={2} />
          {create.error && <Alert tone="error">{errText(create.error)}</Alert>}
          <Button type="submit" loading={create.isPending} disabled={empty}>
            Save review
          </Button>
        </form>
      )}
      {!decided && (
        <p className="mt-2 text-sm text-ink-700">You can write a review once you’ve recorded your choice.</p>
      )}
      {list.isPending && (
        <p role="status" className="mt-3 text-sm">
          Loading reviews…
        </p>
      )}
      {list.data && list.data.reviews.length === 0 && decided && (
        <p className="mt-3 text-sm text-ink-700">No reviews yet.</p>
      )}
      <ul className="mt-4 space-y-3">
        {list.data?.reviews.map((r) => (
          <ReviewView key={r.id} r={r} />
        ))}
      </ul>
    </Card>
  );
}

export function JournalPanel({
  decision,
  readOnly,
}: {
  decision: DecisionDto;
  readOnly: boolean;
}): ReactNode {
  const outcome = useOutcome(decision.id);
  if (outcome.isPending)
    return (
      <p role="status" className="p-4 text-ink-700">
        Loading…
      </p>
    );
  if (outcome.error || !outcome.data) return <Alert tone="error">Couldn’t load your choice and notes.</Alert>;
  return (
    <div className="space-y-4">
      <OutcomeCard decision={decision} readOnly={readOnly} data={outcome.data} />
      <ActionsCard decision={decision} readOnly={readOnly} />
      <ReviewsCard decision={decision} readOnly={readOnly} data={outcome.data} />
      {outcome.data.outcome && <ReviewPrompts decisionId={decision.id} />}
    </div>
  );
}
