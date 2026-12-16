import { Link } from 'react-router-dom';

const points = [
  ['Structure the decision', 'Define your options and the factors that matter, in one workspace.'],
  ['Test your assumptions', 'Create independent scenarios and see what each set of assumptions implies.'],
  ['Learn from the outcome', 'Record what you chose, then compare reality with your expectations later.'],
];

export function LandingScreen() {
  return (
    <div className="pt-8 md:pt-16">
      <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance md:text-5xl">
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
      <ul className="mt-16 grid gap-6 md:grid-cols-3">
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
