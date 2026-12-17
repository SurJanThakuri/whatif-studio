import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PlaygroundDto } from '@whatif/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decision, readiness, variable } from '@/test/fixtures';
import { mockApi, openSection, renderAt, user } from '@/test/render';
import { boardOf, changesOf, dialsOf, ranked } from './model';

vi.mock('../results/EChart', () => ({
  default: ({ ariaLabel }: { ariaLabel: string }) => <div role="img" aria-label={ariaLabel} />,
}));
afterEach(() => vi.unstubAllGlobals());

const d = decision();
const STAY = d.options[0]!.id;
const MOVE = d.options[1]!.id;
const url = `/decisions/${d.id}`;

const result = (ending: string) => ({
  series: [
    { month: 1, cumulativeNetCashFlow: '100.00' },
    { month: 2, cumulativeNetCashFlow: ending },
  ],
  endingCumulativeNetCashFlow: ending,
  totalIncome: '0',
  totalExpenses: '0',
  transitionCosts: '0',
  lowestCumulativeNetCashFlow: '0',
  breakEvenMonth: null,
});
const param = (
  field: string,
  label: string,
  baseValue: string,
  optionId: string | null,
  optionName: string | null,
) => ({
  field,
  label,
  kind: 'money' as const,
  variableKey: field === 'monthlyExpenses' ? 'monthlyExpenses' : 'expectedMonthlyIncomeByOption',
  optionId,
  optionName,
  baseValue,
});
const dto = (stay: string, move: string): PlaygroundDto => ({
  scenarioId: null,
  currency: 'USD',
  parameters: [
    param('monthlyExpenses', 'Monthly expenses', '2000', STAY, 'Stay'),
    param('monthlyExpenses', 'Monthly expenses', '2000', MOVE, 'Transition'),
    param('expectedMonthlyIncomeAfterTransition', 'Expected income', '3000', STAY, 'Stay'),
    param('expectedMonthlyIncomeAfterTransition', 'Expected income', '4000', MOVE, 'Transition'),
  ],
  options: [
    {
      optionId: STAY,
      optionName: 'Stay',
      modelId: 'career-cashflow',
      currency: 'USD',
      result: result(stay),
      warnings: [],
      problem: null,
    },
    {
      optionId: MOVE,
      optionName: 'Transition',
      modelId: 'career-cashflow',
      currency: 'USD',
      result: result(move),
      warnings: [],
      problem: null,
    },
  ],
  note: 'n',
});

describe('playground model', () => {
  it('makes one shared dial for equal values and one per option for different ones', () => {
    const dials = dialsOf(dto('1', '2').parameters);
    expect(dials.filter((x) => x.optionId === null).map((x) => x.field)).toEqual(['monthlyExpenses']);
    expect(dials.filter((x) => x.optionId !== null).map((x) => x.optionName)).toEqual(['Stay', 'Transition']);
    const exp = dials.find((x) => x.field === 'monthlyExpenses')!;
    expect(exp).toMatchObject({ min: 0, max: 4000, base: 2000 });
  });

  it('only reports values that differ from the saved ones', () => {
    const dials = dialsOf(dto('1', '2').parameters);
    const exp = dials.find((x) => x.field === 'monthlyExpenses')!;
    expect(changesOf(dials, { [exp.id]: 2000 })).toEqual([]);
    expect(changesOf(dials, { [exp.id]: 2500 })).toEqual([
      { field: 'monthlyExpenses', optionId: null, value: '2500' },
    ]);
  });

  it('ranks best first and reads purchase-style lower-is-better totals', () => {
    const board = boardOf(dto('500.00', '900.00'));
    expect(ranked(board).map((e) => e.name)).toEqual(['Transition', 'Stay']);
    expect(board.headline?.higherIsBetter).toBe(true);
  });
});

function open(
  onPlay: (changes: unknown[]) => PlaygroundDto,
  extra: Record<string, () => { status?: number; body?: unknown }> = {},
) {
  return mockApi({
    'GET /users/me': () => ({ body: { user } }),
    [`GET ${url}`]: () => ({ body: d }),
    'GET /decisions?view=active&limit=20': () => ({ body: { items: [], nextCursor: null } }),
    [`GET ${url}/variables`]: () => ({ body: { variables: [variable()] } }),
    [`GET ${url}/readiness`]: () => ({ body: readiness() }),
    [`GET ${url}/scenarios`]: () => ({ body: { scenarios: [] } }),
    [`POST ${url}/playground`]: (c) => ({ body: onPlay((c.body as { changes: unknown[] }).changes) }),
    ...extra,
  });
}

describe('playground tab', () => {
  it('opens first, ranks the options and updates live when a slider moves, announcing a new leader', async () => {
    const calls = open((changes) =>
      changes.length === 0 ? dto('500.00', '900.00') : dto('1500.00', '900.00'),
    );
    renderAt(`/app/decisions/${d.id}`);
    await openSection('Playground');
    const list = await screen.findByRole('list', { name: /ranking by/i });
    const first = within(list).getAllByRole('heading', { level: 3 })[0]!;
    expect(first).toHaveTextContent('Transition');

    const slider = screen
      .getAllByLabelText(/Expected income/i)
      .find((e) => e.getAttribute('type') === 'range')!;
    fireEvent.change(slider, { target: { value: '3500' } });

    expect(await screen.findByText(/Stay takes the lead \(was Transition\)/)).toBeInTheDocument();
    const play = calls.filter((c) => c.path.endsWith('/playground'));
    expect(play.at(-1)?.body).toEqual({
      changes: [{ field: 'expectedMonthlyIncomeAfterTransition', optionId: STAY, value: '3500' }],
    });
    expect(screen.getByText(/vs\. saved/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Reset all' }));
    await waitFor(() => expect(screen.queryByText(/vs\. saved/i)).not.toBeInTheDocument());
  });

  it('keeps a what-if as a real scenario: creates it, writes only the changed values, then calculates', async () => {
    const calls = open(() => dto('500.00', '900.00'), {
      [`GET ${url}/variables`]: () => ({
        body: { variables: [variable({ key: 'monthlyExpenses', id: 'v-exp', label: 'Monthly expenses' })] },
      }),
      [`POST ${url}/scenarios`]: () => ({
        status: 201,
        body: { scenario: { id: 'sc1', name: 'Lower rent', version: 1 } },
      }),
      [`PUT ${url}/scenarios/sc1/assumptions`]: () => ({ body: { assumptions: [], readiness: readiness() } }),
      [`POST ${url}/scenarios/sc1/simulations`]: () => ({ status: 201, body: {} }),
    });
    renderAt(`/app/decisions/${d.id}`);
    await openSection('Playground');
    await screen.findByRole('list', { name: /ranking by/i });
    const slider = screen
      .getAllByLabelText(/Monthly expenses/i)
      .find((e) => e.getAttribute('type') === 'range')!;
    fireEvent.change(slider, { target: { value: '1500' } });
    await userEvent.type(screen.getByLabelText('Scenario name'), 'Lower rent');
    await userEvent.click(screen.getByRole('button', { name: 'Save as scenario' }));
    expect(await screen.findByText(/Saved “Lower rent” as a scenario/)).toBeInTheDocument();
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.path).toBe(`${url}/scenarios/sc1/assumptions`);
    const items = (put.body as { assumptions: Array<{ value: string; status: string }> }).assumptions;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.value === '1500' && i.status === 'ASSUMPTION')).toBe(true);
    expect(calls.some((c) => c.path === `${url}/scenarios/sc1/simulations`)).toBe(true);
  });

  it('explains what is needed when the decision is not ready yet', async () => {
    mockApi({
      'GET /users/me': () => ({ body: { user } }),
      [`GET ${url}`]: () => ({ body: d }),
      'GET /decisions?view=active&limit=20': () => ({ body: { items: [], nextCursor: null } }),
      [`GET ${url}/variables`]: () => ({ body: { variables: [variable()] } }),
      [`GET ${url}/readiness`]: () => ({ body: readiness() }),
      [`GET ${url}/scenarios`]: () => ({ body: { scenarios: [] } }),
    });
    renderAt(`/app/decisions/${d.id}`);
    await openSection('Playground');
    expect(await screen.findByText(/needs the required assumptions first/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /go to assumptions/i })).toBeInTheDocument();
  });
});
