import { Link } from 'react-router-dom';

const points = [
  ['Structure the decision', 'Define your options and the factors that matter, in one workspace.'],
  ['Test your assumptions', 'Create independent scenarios and see what each set of assumptions implies.'],
  ['Learn from the outcome', 'Record what you chose, then compare reality with your expectations later.'],
];

export function LandingScreen() {
  return (
    <div className="pt-8 md:pt-16">
      <h1 className="max-w-2xl font-display text-4xl font-semibold tracking-tight text-balance md:text-5xl">
        Think through big decisions before you make them.
      </h1>
      <p className="mt-5 max-w-xl text-lg text-ink-700">
        WhatIf Studio is a personal decision workspace for career, education and major purchase choices.
        Explore possibilities, compare scenarios and understand the trade-offs — the choice always stays
        yours.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          to="/register"
          className="inline-flex min-h-11 items-center rounded-lg bg-brand-700 px-5 font-semibold text-white hover:bg-brand-600"
        >
          Create a free account
        </Link>
        <Link
          to="/login"
          className="inline-flex min-h-11 items-center rounded-lg border border-line bg-surface px-5 font-semibold hover:bg-canvas"
        >
          Sign in
        </Link>
      </div>
      <div
        role="img"
        aria-label="A sketch of the decision canvas: a question connected to options, assumptions and projections"
        className="canvas-dots mt-12 overflow-hidden rounded-[16px] border border-line p-4 shadow-node md:p-8"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-2 items-center gap-3 text-xs md:grid-cols-4 md:gap-6">
          <div className="rounded-[16px] border border-brand-700/30 bg-surface p-3 shadow-node">
            <span className="rounded-sm bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
              Decision
            </span>
            <p className="mt-2 font-semibold">Should I switch careers?</p>
          </div>
          <div className="space-y-2">
            {['Stay in my job', 'Switch jobs', 'Retrain first'].map((o) => (
              <div key={o} className="rounded-xl border border-line bg-surface p-2 shadow-node">
                <span className="rounded-sm bg-sky-tint px-1.5 py-px text-[10px] font-semibold text-on-sky-tint">
                  Option
                </span>
                <p className="mt-1 font-medium">{o}</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-line bg-surface p-3 shadow-node">
            <span className="rounded-sm bg-amber-tint px-2 py-0.5 text-[11px] font-semibold text-on-amber-tint">
              Assumptions
            </span>
            <p className="mt-2">Income · Expenses</p>
            <p className="text-ink-500">Confirmed · Estimate</p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-3 shadow-node">
            <span className="rounded-sm bg-violet-tint px-2 py-0.5 text-[11px] font-semibold text-on-violet-tint">
              Scenarios
            </span>
            <p className="mt-2">Baseline · Cautious</p>
            <p className="num mt-1 text-ink-700">What happens to each option?</p>
          </div>
        </div>
      </div>
      <ul className="mt-12 grid gap-6 md:grid-cols-3">
        {points.map(([title, body]) => (
          <li key={title}>
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-1 text-ink-700">{body}</p>
          </li>
        ))}
      </ul>
      <p className="mt-12 max-w-xl text-sm text-ink-500">
        Results are projections based on the numbers you enter. They are not predictions, guarantees, or
        personalised financial, legal or medical advice.
      </p>
    </div>
  );
}
