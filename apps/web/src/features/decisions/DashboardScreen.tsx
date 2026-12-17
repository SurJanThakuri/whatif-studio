import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { DecisionSummaryDto } from '@whatif/contracts';
import { Icon, KIND, type Kind } from '@/components/Icon';
import { Alert, Button, ErrorState } from '@/components/ui';
import { useSession } from '@/features/auth/useSession';
import { formatDate, relativeTime } from '@/lib/format';
import { decisionsApi, type DecisionView } from './api';
import { CATEGORY_LABEL } from './labels';
import { useDecisionList } from './queries';
import { StatusBadge } from './StatusBadge';

const TABS: Array<[DecisionView, string]> = [
  ['active', 'Active'],
  ['archived', 'Archived'],
  ['deleted', 'Recently deleted'],
];

const CATEGORY_KIND: Record<DecisionSummaryDto['category'], Kind> = {
  CAREER: 'option',
  EDUCATION: 'scenario',
  PURCHASE: 'variable',
  CUSTOM: 'compare',
};

function Row({ d, view, locale }: { d: DecisionSummaryDto; view: DecisionView; locale: string }) {
  const qc = useQueryClient();
  const restore = useMutation({
    mutationFn: () => decisionsApi.restore(d.id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['decisions'] }),
  });
  const inner = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-ink-900">{d.title}</h3>
        <StatusBadge status={d.status} />
      </div>
      <p className="mt-1 text-sm text-ink-500">
        {CATEGORY_LABEL[d.category]} · {d.optionCount} {d.optionCount === 1 ? 'option' : 'options'} · Updated{' '}
        {relativeTime(d.updatedAt, locale)}
        {d.reviewAt && ` · Review ${formatDate(d.reviewAt, locale)}`}
      </p>
    </>
  );
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 shadow-node transition-colors duration-100 hover:border-brand-700">
      <span
        className={`hidden size-10 shrink-0 items-center justify-center rounded-lg sm:flex ${KIND[CATEGORY_KIND[d.category]].chip}`}
      >
        <Icon name={KIND[CATEGORY_KIND[d.category]].icon} size={18} />
      </span>
      {view === 'deleted' ? (
        <div className="min-w-0">{inner}</div>
      ) : (
        <Link to={`/app/decisions/${d.id}`} className="min-w-0 flex-1 rounded hover:underline-offset-2">
          {inner}
        </Link>
      )}
      {view !== 'active' && (
        <Button variant="secondary" loading={restore.isPending} onClick={() => restore.mutate()}>
          {view === 'deleted' ? 'Recover' : 'Restore'}
        </Button>
      )}
      {restore.error && (
        <span role="alert" className="sr-only">
          {restore.error.message}
        </span>
      )}
    </li>
  );
}

export function DashboardScreen() {
  const [view, setView] = useState<DecisionView>('active');
  const { data: user } = useSession();
  const list = useDecisionList(view);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const locale = user?.locale ?? 'en';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-semibold leading-9 tracking-tight">Your decisions</h1>
          <p className="mt-1 text-ink-700">
            Each decision keeps its options, factors and history in one place.
          </p>
        </div>
        <Link
          to="/app/decisions/new"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-medium text-white hover:bg-brand-600"
        >
          New decision
        </Link>
      </div>

      <div role="tablist" aria-label="Decision lists" className="flex gap-1 border-b border-line">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={view === key}
            onClick={() => setView(key)}
            className={`min-h-11 border-b-2 px-3 text-sm font-medium ${view === key ? 'border-brand-700 text-brand-700' : 'border-transparent text-ink-700 hover:text-ink-900'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'deleted' && (
        <Alert tone="info">
          Deleted decisions are permanently removed after 30 days. Recover one to bring it back.
        </Alert>
      )}

      {list.isPending ? (
        <p role="status" className="py-10 text-center text-ink-700">
          Loading your decisions…
        </p>
      ) : list.isError ? (
        <ErrorState title="Couldn’t load your decisions" onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState view={view} />
      ) : (
        <>
          <ul className="space-y-3">
            {items.map((d) => (
              <Row key={d.id} d={d} view={view} locale={locale} />
            ))}
          </ul>
          {list.hasNextPage && (
            <div className="text-center">
              <Button
                variant="secondary"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                Show more
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function EmptyState({ view }: { view: DecisionView }) {
  if (view !== 'active') {
    return (
      <p className="py-10 text-center text-ink-700">
        {view === 'archived' ? 'Nothing archived.' : 'Nothing deleted recently.'}
      </p>
    );
  }
  return (
    <div className="rounded-card border border-dashed border-line bg-surface px-6 py-12 text-center">
      <h2 className="text-lg font-semibold">Start with a decision you’re weighing</h2>
      <p className="mx-auto mt-2 max-w-md text-ink-700">
        Name the choice, list the alternatives, and note what matters. You can come back and refine it as you
        learn more.
      </p>
      <Link
        to="/app/decisions/new"
        className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-brand-700 px-5 text-sm font-semibold text-white hover:bg-brand-600"
      >
        Create your first decision
      </Link>
    </div>
  );
}
