import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ActionDto, OutcomeResponse, ReviewDto } from '@whatif/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decision, readiness, variable } from '@/test/fixtures';
import { mockApi, renderAt, user } from '@/test/render';

afterEach(() => vi.unstubAllGlobals());

const TODAY = new Date().toISOString().slice(0, 10);
type H = (c: { body?: unknown }) => { status?: number; body?: unknown };

function open(
  dec: ReturnType<typeof decision>,
  o: {
    outcome?: OutcomeResponse;
    actions?: ActionDto[];
    reviews?: ReviewDto[];
    extra?: Record<string, H>;
  } = {},
) {
  const url = `/decisions/${dec.id}`;
  return mockApi({
    'GET /users/me': () => ({ body: { user } }),
    [`GET ${url}`]: () => ({ body: dec }),
    'GET /decisions?view=active&limit=20': () => ({ body: { items: [], nextCursor: null } }),
    [`GET ${url}/variables`]: () => ({ body: { variables: [variable()] } }),
    [`GET ${url}/readiness`]: () => ({ body: readiness() }),
    [`GET ${url}/scenarios`]: () => ({ body: { scenarios: [] } }),
    [`GET ${url}/outcome`]: () => ({ body: o.outcome ?? { outcome: null, expectation: [], history: [] } }),
    [`GET ${url}/actions`]: () => ({ body: { actions: o.actions ?? [] } }),
    [`GET ${url}/reviews`]: () => ({ body: { reviews: o.reviews ?? [] } }),
    ...o.extra,
  });
}
const go = async (id: string) => {
  renderAt(`/app/decisions/${id}`);
  await userEvent.click(await screen.findByRole('tab', { name: 'Decide' }));
};

const active = decision({ status: 'ACTIVE' });
const outcome = (over: object = {}): OutcomeResponse => ({
  outcome: {
    id: 'o1',
    selectedOptionId: active.options[0]!.id,
    selectedOptionName: active.options[0]!.name,
    rationale: 'Stability.',
    confidence: 4,
    decidedAt: TODAY,
    reviewAt: null,
    basis: { scenarioId: null, scenarioName: null, runId: 'r', calculatedAt: new Date().toISOString() },
    version: 1,
    createdAt: new Date().toISOString(),
    supersededAt: null,
    ...over,
  },
  expectation: [
    { metricKey: 'endingCumulativeNetCashFlow', label: 'Ending cumulative net cash flow', value: '6000.00' },
  ],
  history: [],
});
const action = (over: Partial<ActionDto> = {}): ActionDto => ({
  id: 'a1',
  title: 'Talk to my manager',
  description: '',
  dueAt: null,
  status: 'TODO',
  version: 1,
  createdAt: new Date().toISOString(),
  completedAt: null,
  ...over,
});

describe('recording a choice', () => {
  it('sends exactly what the user chose and labels confidence as self-reported, not a probability', async () => {
    const calls = open(active, {
      extra: { [`PUT /decisions/${active.id}/outcome`]: () => ({ body: outcome() }) },
    });
    await go(active.id);
    expect(await screen.findByText(/isn’t a probability/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record my choice' })).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('The option I chose'), active.options[1]!.id);
    await userEvent.selectOptions(screen.getByLabelText(/how sure are you/i), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Record my choice' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.body).toMatchObject({
      selectedOptionId: active.options[1]!.id,
      confidence: 3,
      decidedAt: TODAY,
      expectedVersion: null,
      basisScenarioId: null,
    });
  });

  it('tells a draft decision what to do first instead of showing a form', async () => {
    open(decision({ status: 'DRAFT' }));
    await go(decision().id);
    expect(await screen.findByText(/activate this decision/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record my choice' })).not.toBeInTheDocument();
  });

  it('shows the recorded choice with its basis, and reopening explains that history is kept', async () => {
    const decided = decision({ status: 'DECIDED', selectedOptionId: active.options[0]!.id });
    const calls = open(decided, {
      outcome: outcome(),
      extra: {
        [`POST /decisions/${decided.id}/reopen`]: () => ({
          body: { outcome: null, expectation: [], history: [] },
        }),
      },
    });
    await go(decided.id);
    expect((await screen.findAllByText('Decided')).length).toBeGreaterThan(0);
    expect(screen.getByText(/self-reported, not a probability/i)).toBeInTheDocument();
    expect(screen.getByText(/compared against the baseline calculation/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /reopen decision/i }));
    expect(await screen.findByText(/stays in the history/i)).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/reopen'))).toBe(true));
  });
});

describe('next steps', () => {
  it('changes status with the current version and says overdue in words', async () => {
    const calls = open(active, {
      actions: [action({ dueAt: '2000-01-01' })],
      extra: {
        [`PATCH /decisions/${active.id}/actions/a1`]: () => ({
          body: action({ status: 'DONE', version: 2 }),
        }),
      },
    });
    await go(active.id);
    expect(await screen.findByText(/overdue/i)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Status of Talk to my manager'), 'DONE');
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ version: 1, status: 'DONE' });
  });

  it('adds a step with an optional due date', async () => {
    const calls = open(active, {
      extra: { [`POST /decisions/${active.id}/actions`]: () => ({ status: 201, body: action() }) },
    });
    await go(active.id);
    await userEvent.type(await screen.findByLabelText('New step'), 'Update my CV');
    await userEvent.click(screen.getByRole('button', { name: 'Add step' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      title: 'Update my CV',
      description: '',
      dueAt: null,
    });
  });
});

describe('reviews', () => {
  const decided = decision({ status: 'DECIDED', selectedOptionId: active.options[0]!.id });
  const review: ReviewDto = {
    id: 'r1',
    outcomeId: 'o1',
    reviewedAt: TODAY,
    narrative: 'Expenses were higher.',
    whatWentWell: '',
    whatChanged: '',
    lessonsLearned: 'Track spending.',
    actualValues: [
      {
        metricKey: 'endingCumulativeNetCashFlow',
        label: 'Ending cumulative net cash flow',
        expected: '6000.00',
        actual: '5500.50',
        difference: '-499.50',
      },
    ],
    createdAt: new Date().toISOString(),
  };

  it('offers the original projection next to each actual value and submits a new review', async () => {
    const calls = open(decided, {
      outcome: outcome(),
      extra: { [`POST /decisions/${decided.id}/reviews`]: () => ({ status: 201, body: review }) },
    });
    await go(decided.id);
    const field = await screen.findByLabelText('Actual: Ending cumulative net cash flow');
    expect(screen.getByText('Projected 6000.00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save review' })).toBeDisabled();
    await userEvent.type(field, '5500.50');
    await userEvent.click(screen.getByRole('button', { name: 'Save review' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      actualValues: [{ metricKey: 'endingCumulativeNetCashFlow', actual: '5500.50' }],
    });
  });

  it('lists past reviews with projected, actual and the difference in words', async () => {
    open(decided, { outcome: outcome(), reviews: [review] });
    await go(decided.id);
    const table = await screen.findByRole('table', { name: /actual compared with the original projection/i });
    expect(within(table).getByText('6000.00')).toBeInTheDocument();
    expect(within(table).getByText('5500.50')).toBeInTheDocument();
    expect(within(table).getByText('-499.50 (below the projection)')).toBeInTheDocument();
  });

  it('explains that reviews need a recorded choice', async () => {
    open(active);
    await go(active.id);
    expect(await screen.findByText(/once you’ve recorded your choice/i)).toBeInTheDocument();
  });
});
