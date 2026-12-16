import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assumption, decision, readiness, variable } from '@/test/fixtures';
import { mockApi, renderAt, user } from '@/test/render';

afterEach(() => vi.unstubAllGlobals());

const d = decision({ status: 'ACTIVE' });
const url = `/decisions/${d.id}`;
const income = variable();
const expected = variable({
  id: 'e5555555-5555-4555-8555-555555555555',
  key: 'expectedMonthlyIncomeByOption',
  label: 'Expected monthly income',
  perOption: true,
  group: 'Income by option',
});

type H = () => { status?: number; body?: unknown };
function open(
  over: {
    vars?: unknown[];
    assumptions?: unknown[];
    ready?: unknown;
    extra?: Record<string, H>;
    dec?: typeof d;
  } = {},
) {
  return mockApi({
    'GET /users/me': () => ({ body: { user } }),
    [`GET ${url}`]: () => ({ body: over.dec ?? d }),
    'GET /decisions?view=active&limit=20': () => ({ body: { items: [], nextCursor: null } }),
    [`GET ${url}/variables`]: () => ({ body: { variables: over.vars ?? [income] } }),
    [`GET ${url}/assumptions`]: () => ({ body: { assumptions: over.assumptions ?? [] } }),
    [`GET ${url}/readiness`]: () => ({ body: over.ready ?? readiness() }),
    [`GET ${url}/scenarios`]: () => ({ body: { scenarios: [] } }),
    [`GET ${url}/results`]: () => ({
      body: { scenarioId: null, scenarioName: null, latest: null, stale: false, staleReason: null },
    }),
    ...over.extra,
  });
}
const goToAssumptions = async () => userEvent.click(await screen.findByRole('tab', { name: 'Assumptions' }));

describe('assumptions panel', () => {
  it('groups inputs, marks required ones, shows units and the readiness state in words', async () => {
    open({
      ready: readiness({
        missing: [
          {
            variableId: income.id,
            key: income.key,
            label: income.label,
            optionId: null,
            optionName: null,
            required: true,
          },
        ],
      }),
    });
    renderAt(`/app/decisions/${d.id}`);
    await goToAssumptions();
    const main = within(screen.getByRole('main'));
    expect(await main.findByRole('heading', { name: 'Today' })).toBeInTheDocument();
    expect(main.getByRole('heading', { name: /current monthly income/i })).toHaveTextContent('Required');
    expect(main.getByText(/USD · per month/)).toBeInTheDocument();
    expect(main.getByText('Not ready for calculation yet')).toBeInTheDocument();
    expect(main.getByText('0 of 2 required inputs provided')).toBeInTheDocument();
    expect(main.getByText('Still needed')).toBeInTheDocument();
  });

  it('saves a value with provenance, sends expectedVersion null for a new input and updates readiness from the response', async () => {
    const saved = assumption({ value: '4200.5', status: 'CONFIRMED' });
    const calls = open({
      extra: {
        [`PUT ${url}/assumptions`]: () => ({
          body: {
            assumptions: [saved],
            readiness: readiness({ ready: true, requiredTotal: 1, requiredProvided: 1 }),
          },
        }),
      },
    });
    renderAt(`/app/decisions/${d.id}`);
    await goToAssumptions();
    await userEvent.type(await screen.findByLabelText(/value for current monthly income/i), '4200.50');
    await userEvent.selectOptions(
      screen.getByLabelText(/how sure\? for current monthly income/i),
      'CONFIRMED',
    );
    await userEvent.click(screen.getByRole('button', { name: /save current monthly income/i }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      assumptions: [
        {
          variableId: income.id,
          optionId: null,
          status: 'CONFIRMED',
          value: '4200.50',
          sourceDescription: null,
          notes: null,
          expectedVersion: null,
        },
      ],
    });
    expect(await screen.findByText('Ready for calculation')).toBeInTheDocument();
    expect(await screen.findByText('✓ Saved')).toBeInTheDocument();
  });

  it('keeps unknown distinct from zero: no value is sent and the field says so', async () => {
    const calls = open({
      extra: {
        [`PUT ${url}/assumptions`]: () => ({
          body: { assumptions: [assumption({ status: 'UNKNOWN', value: null })], readiness: readiness() },
        }),
      },
    });
    renderAt(`/app/decisions/${d.id}`);
    await goToAssumptions();
    await userEvent.selectOptions(
      await screen.findByLabelText(/how sure\? for current monthly income/i),
      'UNKNOWN',
    );
    const field = screen.getByLabelText(/value for current monthly income/i);
    expect(field).toBeDisabled();
    expect(field).toHaveAttribute('placeholder', expect.stringMatching(/not the same as 0/i));
    await userEvent.click(screen.getByRole('button', { name: /save current monthly income/i }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({
      assumptions: [{ status: 'UNKNOWN', value: null }],
    });
  });

  it('shows the server’s validation message and keeps what was typed', async () => {
    open({
      extra: {
        [`PUT ${url}/assumptions`]: () => ({
          status: 422,
          body: {
            error: {
              code: 'VALIDATION_FAILED',
              message: 'Some fields need attention.',
              requestId: 'r',
              fields: [
                { path: 'assumptions.0.value', code: 'INVALID_VALUE', message: 'Must be at least 0.' },
              ],
            },
          },
        }),
      },
    });
    renderAt(`/app/decisions/${d.id}`);
    await goToAssumptions();
    const field = await screen.findByLabelText(/value for current monthly income/i);
    await userEvent.type(field, '-5');
    await userEvent.click(screen.getByRole('button', { name: /save current monthly income/i }));
    expect(await screen.findByText('Must be at least 0.')).toBeInTheDocument();
    expect(field).toHaveValue('-5');
    expect(screen.queryByText('✓ Saved')).not.toBeInTheDocument();
  });

  it('keeps the typed value on a conflict and offers to load the latest', async () => {
    const calls = open({
      assumptions: [assumption()],
      extra: {
        [`PUT ${url}/assumptions`]: () => ({
          status: 409,
          body: {
            error: { code: 'VERSION_CONFLICT', message: 'This input was changed elsewhere.', requestId: 'r' },
          },
        }),
      },
    });
    renderAt(`/app/decisions/${d.id}`);
    await goToAssumptions();
    const field = await screen.findByLabelText(/value for current monthly income/i);
    await userEvent.clear(field);
    await userEvent.type(field, '5000');
    await userEvent.click(screen.getByRole('button', { name: /save current monthly income/i }));
    expect(await screen.findByRole('button', { name: /load the latest/i })).toBeInTheDocument();
    expect(field).toHaveValue('5000');
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({
      assumptions: [{ expectedVersion: 1 }],
    });
  });

  it('shows one editor per option for per-option inputs', async () => {
    open({ vars: [expected] });
    renderAt(`/app/decisions/${d.id}`);
    await goToAssumptions();
    expect(await screen.findByLabelText('Value for Expected monthly income — Stay')).toBeInTheDocument();
    expect(screen.getByLabelText('Value for Expected monthly income — Transition')).toBeInTheDocument();
  });

  it('is read-only on an archived decision', async () => {
    open({ dec: decision({ status: 'ARCHIVED' }) });
    renderAt(`/app/decisions/${d.id}`);
    await goToAssumptions();
    expect(await screen.findByLabelText(/value for current monthly income/i)).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^save /i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add an input of your own/i })).not.toBeInTheDocument();
  });

  it('opens the input inspector with provenance and lets the user edit a template input', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('1024'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const calls = open({
      extra: {
        [`PATCH ${url}/variables/${income.id}`]: () => ({
          body: { variables: [{ ...income, label: 'Take-home pay', version: 2 }] },
        }),
      },
    });
    renderAt(`/app/decisions/${d.id}`);
    await goToAssumptions();
    await userEvent.click(await screen.findByRole('button', { name: /details for current monthly income/i }));
    const inspector = within(screen.getByRole('complementary', { name: 'Inspector' }));
    expect(inspector.getByText('From the decision template')).toBeInTheDocument();
    const label = inspector.getByLabelText('Label');
    await userEvent.clear(label);
    await userEvent.type(label, 'Take-home pay');
    await userEvent.click(inspector.getByRole('button', { name: 'Save input' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
      version: 1,
      label: 'Take-home pay',
    });
  });
});
