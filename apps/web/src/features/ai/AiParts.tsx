import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { DecisionDto, FactorSuggestion, SnapshotDto } from '@whatif/contracts';
import { Alert, Button, Card } from '@/components/ui';
import { authApi } from '@/features/auth/api';
import { SESSION_KEY, useSession } from '@/features/auth/useSession';
import { decisionsApi } from '../decisions/api';
import { useDecisionWrite } from '../decisions/queries';
import { aiApi } from './api';
import { AI_STATUS_KEY, useAiStatus } from './queries';

export function AiBadge() {
  return (
    <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">
      AI draft — check it
    </span>
  );
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'The AI helper could not be used.');

/** Settings: the opt-in. Rendered only when the server has AI switched on. */
export function AiConsentCard() {
  const qc = useQueryClient();
  const { data: user } = useSession();
  const { status } = useAiStatus();
  const save = useMutation({
    mutationFn: (on: boolean) => authApi.updateProfile({ aiAssistanceEnabled: on }),
    onSuccess: (res) => {
      qc.setQueryData(SESSION_KEY, res.user);
      void qc.invalidateQueries({ queryKey: AI_STATUS_KEY });
    },
  });
  if (!status?.enabled || !user) return null;
  return (
    <Card>
      <h2 className="text-lg font-semibold">AI assistance</h2>
      <p className="mt-1 text-sm text-ink-700">
        Optional drafting help: structure a decision from a description, suggest factors and questions, and
        explain a saved result in words. When you use it, the text of that decision (titles, descriptions,
        option and factor names, or calculation figures) is sent to the AI service configured by this server’s
        operator. Your email, notes and sources are never sent. Suggestions are drafts you accept one at a
        time; the numbers always come from the app’s own calculations.
      </p>
      <label className="mt-4 flex min-h-11 items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={user.aiAssistanceEnabled}
          disabled={save.isPending}
          onChange={(e) => save.mutate(e.target.checked)}
        />
        Allow AI assistance for my account
      </label>
      {status.remainingToday !== null && user.aiAssistanceEnabled && (
        <p className="mt-2 text-sm text-ink-500">
          {status.remainingToday} AI requests left in the last 24 hours.
        </p>
      )}
      {save.error && <Alert tone="error">{save.error.message}</Alert>}
    </Card>
  );
}

/** New decision: describe it in your own words, get a draft to edit. Never creates anything by itself. */
export function DraftWithAi({
  onDraft,
}: {
  onDraft: (d: { title: string; category: DecisionDto['category']; options: string[] }) => void;
}) {
  const { available } = useAiStatus();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [applied, setApplied] = useState(false);
  const draft = useMutation({
    mutationFn: () => aiApi.structure(text.trim()),
    onSuccess: (d) => {
      void qc.invalidateQueries({ queryKey: AI_STATUS_KEY });
      onDraft({ title: d.title, category: d.category, options: d.options });
      setApplied(true);
    },
  });
  if (!available) return null;
  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold">Draft with AI</h2>
        <AiBadge />
      </div>
      <label htmlFor="ai-text" className="text-sm text-ink-700">
        Describe your situation in a few sentences. The AI fills in the form below as a draft; nothing is
        saved until you press Create decision.
      </label>
      <textarea
        id="ai-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={2000}
        className="w-full rounded-lg border border-line bg-surface p-3 text-base"
      />
      <Button
        type="button"
        variant="secondary"
        loading={draft.isPending}
        disabled={text.trim().length < 10}
        onClick={() => draft.mutate()}
      >
        Draft decision
      </Button>
      {draft.error && <Alert tone="error">{errorText(draft.error)}</Alert>}
      {applied && !draft.error && (
        <Alert tone="info">Draft added to the form. Review and edit it before creating.</Alert>
      )}
    </Card>
  );
}

/** Factors panel: suggestions the user accepts or dismisses one by one. */
export function FactorSuggestions({ decision }: { decision: DecisionDto }) {
  const { available } = useAiStatus();
  const qc = useQueryClient();
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const ask = useMutation({
    mutationFn: () => aiApi.variables(decision.id),
    onSuccess: () => {
      setDismissed(new Set());
      void qc.invalidateQueries({ queryKey: AI_STATUS_KEY });
    },
  });
  const accept = useDecisionWrite(decision.id, (f: FactorSuggestion) =>
    decisionsApi.addFactor(decision.id, {
      name: f.name,
      description: f.description,
      factorType: f.factorType,
      direction: f.direction,
    }),
  );
  if (!available) return null;
  const have = new Set(decision.factors.map((f) => f.name.toLowerCase()));
  const factors = (ask.data?.factors ?? []).filter(
    (f) => !dismissed.has(f.name) && !have.has(f.name.toLowerCase()),
  );
  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="text-base font-semibold">Ideas from AI</h3>
        <AiBadge />
      </div>
      <p className="text-sm text-ink-700">
        Suggested factors and questions based on this decision’s titles and names. Nothing is added unless you
        accept it.
      </p>
      <Button type="button" variant="secondary" loading={ask.isPending} onClick={() => ask.mutate()}>
        {ask.data ? 'Get new ideas' : 'Suggest factors and questions'}
      </Button>
      {ask.error && <Alert tone="error">{errorText(ask.error)}</Alert>}
      {accept.error && <Alert tone="error">{accept.error.message}</Alert>}
      {factors.length > 0 && (
        <ul className="divide-y divide-line">
          {factors.map((f) => (
            <li key={f.name} className="flex flex-wrap items-start gap-2 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{f.name}</p>
                <p className="text-sm text-ink-700">{f.rationale}</p>
              </div>
              <Button
                type="button"
                aria-label={`Accept ${f.name}`}
                loading={accept.isPending && accept.variables?.name === f.name}
                onClick={() => accept.mutate(f)}
              >
                Accept
              </Button>
              <Button
                type="button"
                variant="ghost"
                aria-label={`Dismiss ${f.name}`}
                onClick={() => setDismissed((s) => new Set(s).add(f.name))}
              >
                Dismiss
              </Button>
            </li>
          ))}
        </ul>
      )}
      {ask.data && factors.length === 0 && (
        <p className="text-sm text-ink-500">No more factor suggestions.</p>
      )}
      {ask.data && ask.data.missingQuestions.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold">Questions to consider</h4>
          <ul className="mt-1 list-disc pl-5 text-sm text-ink-700">
            {ask.data.missingQuestions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/** Decide tab: reflective prompts for a future review. Display only. */
export function ReviewPrompts({ decisionId }: { decisionId: string }) {
  const { available } = useAiStatus();
  const qc = useQueryClient();
  const ask = useMutation({
    mutationFn: () => aiApi.reviewQuestions(decisionId),
    onSuccess: () => void qc.invalidateQueries({ queryKey: AI_STATUS_KEY }),
  });
  if (!available) return null;
  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="text-base font-semibold">Questions for your review</h3>
        <AiBadge />
      </div>
      <p className="text-sm text-ink-700">
        Prompts to think about when you look back. Your own notes are not sent.
      </p>
      <Button type="button" variant="secondary" loading={ask.isPending} onClick={() => ask.mutate()}>
        Suggest questions
      </Button>
      {ask.error && <Alert tone="error">{errorText(ask.error)}</Alert>}
      {ask.data && (
        <ul className="list-disc pl-5 text-sm text-ink-700">
          {ask.data.questions.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Results: a plain-words reading of one saved calculation, with every claim tied to a cited fact. */
export function ExplainCard({
  decisionId,
  snapshot,
}: {
  decisionId: string;
  snapshot: SnapshotDto;
}): ReactNode {
  const { available } = useAiStatus();
  const qc = useQueryClient();
  const ask = useMutation({
    mutationFn: () => aiApi.explain(decisionId, snapshot.id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: AI_STATUS_KEY }),
  });
  if (!available || snapshot.status !== 'SUCCEEDED') return null;
  const facts = new Map((ask.data?.facts ?? []).map((f) => [f.key, f.value] as const));
  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="text-base font-semibold">Explain in words</h3>
        <AiBadge />
      </div>
      <p className="text-sm text-ink-700">
        A reading of this saved calculation. The app removes any statement that cites a figure the calculation
        does not contain. It is a summary, not advice or a forecast.
      </p>
      <Button type="button" variant="secondary" loading={ask.isPending} onClick={() => ask.mutate()}>
        {ask.data ? 'Explain again' : 'Explain this result'}
      </Button>
      {ask.error && <Alert tone="error">{errorText(ask.error)}</Alert>}
      {ask.data && (
        <div className="space-y-3 text-sm">
          <p>{ask.data.summary}</p>
          <ul className="list-disc space-y-1 pl-5">
            {ask.data.claims.map((c) => (
              <li key={c.text}>
                {c.text}{' '}
                <span className="text-ink-500">
                  (based on {c.evidence.map((k) => `${k} = ${facts.get(k) ?? '?'}`).join(', ')})
                </span>
              </li>
            ))}
          </ul>
          {ask.data.droppedClaims > 0 && (
            <p className="text-ink-500">
              {ask.data.droppedClaims} statement(s) were removed because they could not be checked against the
              calculation.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
