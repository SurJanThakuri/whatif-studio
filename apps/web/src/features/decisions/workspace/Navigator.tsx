import { Link } from 'react-router-dom';
import type { DecisionDto, ScenarioDto } from '@whatif/contracts';
import { Icon, KIND, type IconName, type Kind } from '@/components/Icon';
import { LegalLinks } from '@/screens/legal/LegalPage';
import type { Section } from './types';

interface Item {
  key: Section;
  label: string;
  icon: IconName;
  kind: Kind;
  badge?: string;
}

/** Left navigator: where the app is, the structure of this decision, and which scenario is active. */
export function Navigator({
  decision,
  section,
  onSection,
  readiness,
  scenarios,
  scenarioId,
  onScenario,
}: {
  decision: DecisionDto;
  section: Section;
  onSection: (s: Section) => void;
  readiness?: { requiredProvided: number; requiredTotal: number };
  scenarios: ScenarioDto[];
  scenarioId: string | null;
  onScenario: (id: string | null) => void;
}) {
  const items: Item[] = [
    { key: 'canvas', label: 'Canvas', icon: 'tree', kind: 'root' },
    { key: 'playground', label: 'Playground', icon: 'play', kind: 'projection' },
    { key: 'overview', label: 'Overview', icon: 'flag', kind: 'root' },
    {
      key: 'options',
      label: 'Options',
      icon: 'work',
      kind: 'option',
      badge: String(decision.options.length),
    },
    {
      key: 'factors',
      label: 'Factors & criteria',
      icon: 'tune',
      kind: 'factor',
      badge: String(decision.factors.length),
    },
    {
      key: 'inputs',
      label: 'Variables & assumptions',
      icon: 'data',
      kind: 'variable',
      badge: readiness ? `${readiness.requiredProvided}/${readiness.requiredTotal}` : undefined,
    },
    { key: 'results', label: 'Comparisons', icon: 'compare', kind: 'compare' },
    { key: 'journal', label: 'Plan & review', icon: 'task', kind: 'outcome' },
  ];
  const link = 'flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm text-ink-700 hover:bg-surface-low';
  return (
    <div className="flex h-full flex-col justify-between overflow-y-auto">
      <div className="flex flex-col gap-4 p-3">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-brand-700 text-white">
            <Icon name="branch" size={16} />
          </span>
          <span className="font-display text-sm font-semibold">WhatIf Studio</span>
        </div>
        <nav aria-label="Main navigation" className="flex flex-col gap-0.5">
          <Link to="/app" className={link}>
            <Icon name="dashboard" size={17} /> Dashboard
          </Link>
          <Link to="/app" className={`${link} bg-brand-50 font-medium text-brand-900`}>
            <Icon name="branch" size={17} /> My decisions
          </Link>
          <Link to="/app/decisions/new" className={link}>
            <Icon name="grid" size={17} /> New from template
          </Link>
          <Link to="/app/settings" className={link}>
            <Icon name="settings" size={17} /> Settings
          </Link>
        </nav>
        <div className="border-t border-line pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Current decision</p>
          <p className="mt-1 line-clamp-2 text-sm font-semibold">{decision.title}</p>
          <div
            role="tablist"
            aria-label="Decision sections"
            aria-orientation="vertical"
            className="mt-2 flex flex-col gap-0.5"
          >
            {items.map((it) => (
              <button
                key={it.key}
                role="tab"
                type="button"
                aria-selected={section === it.key}
                onClick={() => onSection(it.key)}
                className={`flex min-h-10 items-center justify-between gap-2 rounded-lg px-2 text-left text-sm ${section === it.key ? 'bg-surface-low font-semibold' : 'hover:bg-surface-low'}`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Icon name={it.icon} size={16} className={KIND[it.kind].accent} />
                  <span className="truncate">{it.label}</span>
                </span>
                {it.badge && (
                  <span className="num text-[11px] text-ink-700" aria-hidden="true">
                    {it.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="space-y-3 border-t border-line bg-surface-low/50 p-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">Active scenario</p>
          <div className="mt-1 flex flex-col gap-0.5">
            {[
              { id: null as string | null, name: 'Baseline' },
              ...scenarios.map((s) => ({ id: s.id as string | null, name: s.name })),
            ].map((s) => (
              <button
                key={s.id ?? 'base'}
                type="button"
                aria-pressed={s.id === scenarioId}
                onClick={() => onScenario(s.id)}
                className={`flex min-h-9 items-center justify-between rounded-lg px-2 text-left text-sm ${s.id === scenarioId ? 'bg-brand-50 font-medium text-brand-900' : 'text-ink-700 hover:bg-surface-low'}`}
              >
                <span className="truncate">{s.name}</span>
                {s.id === scenarioId && <Icon name="check" size={15} />}
              </button>
            ))}
          </div>
        </div>
        <div className="text-xs text-ink-500">
          <LegalLinks />
        </div>
      </div>
    </div>
  );
}
