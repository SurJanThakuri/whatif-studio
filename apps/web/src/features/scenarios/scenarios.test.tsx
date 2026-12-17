import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultsStateDto, ScenarioDto } from '@whatif/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assumption, decision, readiness, variable } from '@/test/fixtures';
import { mockApi, renderAt, user } from '@/test/render';

afterEach(() => vi.unstubAllGlobals());

const d = decision({ status: 'ACTIVE' });
const url = `/decisions/${d.id}`;
const income = variable();
const SID = 'a1111111-1111-4111-8111-111111111111';

const scenario = (over: Partial<ScenarioDto> = {}): ScenarioDto => ({
  id: SID,
  name: 'Optimistic',
  description: '',
  status: 'ACTIVE',
  copiedFromScenarioId: null,
  overrideCount: 0,
  version: 1,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  archivedAt: null,
  ...over,
});
const results = (over: Partial<ResultsStateDto> = {}): ResultsStateDto => ({
  scenarioId: null,
  scenarioName: null,
  latest: null,
  stale: false,
  staleReason: null,
  ...over,
});

type H = (c: { body?: unknown }) => { status?: number; body?: unknown };
function open(scenarios: ScenarioDto[], extra: Record<string, H> = {}, rows = [assumption()]) {
  return mockApi({
    'GET /users/me': () => ({ body: { user } }),
    [`GET ${url}`]: () => ({ body: d }),
    'GET /decisions?view=active&limit=20': () => ({ body: { items: [], nextCursor: null } }),
    [`GET ${url}/variables`]: () => ({ body: { variables: [income] } }),
    [`GET ${url}/assumptions`]: () => ({ body: { assumptions: rows } }),
    [`GET ${url}/readiness`]: () => ({ body: readiness({ ready: true, requiredProvided: 2 }) }),
    [`GET ${url}/scenarios`]: () => ({ body: { scenarios } }),
    [`GET ${url}/results`]: () => ({ body: results() }),
    ...extra,
  });
}
const go = (query = '') => renderAt(`/app/decisions/${d.id}${query}`);
const toAssumptions = async () => userEvent.click(await screen.findByRole('tab', { name: 'Assumptions' }));

describe('scenario selector', () => {
  it('lists the baseline and scenarios with how many values each changes', async () => {
    open([
      scenario({ overrideCount: 2 }),
      scenario({ id: 'b2222222-2222-4222-8222-222222222222', name: 'Old', status: 'ARCHIVED' }),
    ]);
    go();
    await toAssumptions();
    const select = await screen.findByLabelText('Scenario');
    expect(within(select).getByRole('option', { name: 'Baseline' })).toBeInTheDocument();
    expect(within(select).getByRole('option', { name: 'Optimistic · 2 changes' })).toBeInTheDocument();
    expect(within(select).getByRole('option', { name: 'Old (archived)' })).toBeInTheDocument();
  });

  it('creates a scenario with just a name and switches to it', async () => {
    const created = scenario({ name: 'Cheaper' });
    const calls = open([], {
      [`POST ${url}/scenarios`]: () => ({ status: 201, body: { scenario: created } }),
    });
    go();
    await toAssumptions();
    await userEvent.click(await screen.findByRole('button', { name: 'New scenario' }));
    await userEvent.type(screen.getByLabelText('Scenario name'), 'Cheaper');
    await userEvent.click(screen.getByRole('button', { name: 'Create scenario' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ name: 'Cheaper' }));
  });
});

describe('editing inside a scenario', () => {
  it('shows an inherited baseline value as such and saves an override to the scenario route', async () => {
    const calls = open([scenario()], {
      [`GET ${url}/scenarios/${SID}/assumptions`]: () => ({ body: { assumptions: [assumption()] } }),
      [`GET ${url}/scenarios/${SID}/readiness`]: () => ({ body: readiness({ ready: true }) }),
      [`GET ${url}/scenarios/${SID}/results`]: () => ({
        body: results({ scenarioId: SID, scenarioName: 'Optimistic' }),
      }),
      [`PUT ${url}/scenarios/${SID}/assumptions`]: () => ({
        body: {
          assumptions: [
            assumption(),
            assumption({ id: 'e9999999-9999-4999-8999-999999999999', scenarioId: SID, value: '5000' }),
          ],
          readiness: readiness({ ready: true }),
        },
      }),
    });
    go(`?scenario=${SID}`);
    await toAssumptions();
    expect(await screen.findByText(/from the baseline/i)).toBeInTheDocument();
    const field = screen.getByLabelText(/value for current monthly income/i);
    expect(field).toHaveValue('4000');
    await userEvent.clear(field);
    await userEvent.type(field, '5000');
    await userEvent.click(screen.getByRole('button', { name: /save current monthly income/i }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.path).toBe(`${url}/scenarios/${SID}/assumptions`);
    // a new override: no version to compare against, and never an update of the baseline row
    expect(put.body).toMatchObject({ assumptions: [{ value: '5000', expectedVersion: null }] });
    expect(await screen.findByText(/changed in “optimistic”/i)).toBeInTheDocument();
  });

  it('offers “Revert to baseline” for an override and sends the override’s version', async () => {
    const override = assumption({
      id: 'e9999999-9999-4999-8999-999999999999',
      scenarioId: SID,
      value: '5000',
      version: 3,
    });
    const calls = open([scenario({ overrideCount: 1 })], {
      [`GET ${url}/scenarios/${SID}/assumptions`]: () => ({
        body: { assumptions: [assumption(), override] },
      }),
      [`GET ${url}/scenarios/${SID}/readiness`]: () => ({ body: readiness({ ready: true }) }),
      [`GET ${url}/scenarios/${SID}/results`]: () => ({ body: results({ scenarioId: SID }) }),
      [`DELETE ${url}/scenarios/${SID}/assumptions/${override.id}?version=3`]: () => ({
        body: { assumptions: [assumption()], readiness: readiness({ ready: true }) },
      }),
    });
    go(`?scenario=${SID}`);
    await toAssumptions();
    await userEvent.click(await screen.findByRole('button', { name: /revert to baseline/i }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
  });

  it('an archived scenario is read-only with a restore action', async () => {
    open([scenario({ status: 'ARCHIVED' })], {
      [`GET ${url}/scenarios/${SID}/assumptions`]: () => ({ body: { assumptions: [assumption()] } }),
      [`GET ${url}/scenarios/${SID}/readiness`]: () => ({ body: readiness({ ready: true }) }),
      [`GET ${url}/scenarios/${SID}/results`]: () => ({ body: results({ scenarioId: SID }) }),
    });
    go(`?scenario=${SID}`);
    await toAssumptions();
    expect(await screen.findByText(/archived and read-only/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/value for current monthly income/i)).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Restore' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^save current/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Recalculate' })).not.toBeInTheDocument();
  });
});

describe('reset', () => {
  it('lists exactly which changes will be replaced before anything is reset', async () => {
    const calls = open([scenario({ overrideCount: 1 })], {
      [`GET ${url}/scenarios/${SID}/assumptions`]: () => ({ body: { assumptions: [assumption()] } }),
      [`GET ${url}/scenarios/${SID}/readiness`]: () => ({ body: readiness({ ready: true }) }),
      [`GET ${url}/scenarios/${SID}/results`]: () => ({ body: results({ scenarioId: SID }) }),
      [`POST ${url}/scenarios/${SID}/reset`]: (c) => {
        const b = c.body as { dryRun?: boolean };
        return {
          body: {
            dryRun: Boolean(b.dryRun),
            replaced: [
              {
                variableId: income.id,
                variableLabel: 'Current monthly income',
                optionId: null,
                optionName: null,
                status: 'ESTIMATE',
                value: '5000',
              },
            ],
            overridesAfter: 0,
            scenario: scenario(),
          },
        };
      },
    });
    go(`?scenario=${SID}`);
    await toAssumptions();
    await userEvent.click(await screen.findByRole('button', { name: 'Reset…' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/will be thrown away/i)).toBeInTheDocument();
    expect(within(dialog).getByText('Current monthly income: 5000')).toBeInTheDocument();
    // nothing has been reset yet: only the dry run was requested
    expect(
      calls.filter((c) => c.path.endsWith('/reset')).every((c) => (c.body as { dryRun?: boolean }).dryRun),
    ).toBe(true);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reset scenario' }));
    await waitFor(() =>
      expect(calls.some((c) => c.path.endsWith('/reset') && !(c.body as { dryRun?: boolean }).dryRun)).toBe(
        true,
      ),
    );
  });
});

describe('results freshness', () => {
  const snap = {
    id: 's1',
    runId: 'r1',
    scenarioId: null,
    scenarioName: null,
    optionId: null,
    optionName: 'Stay',
    modelId: 'career-cashflow',
    modelVersion: '1',
    engineVersion: '1.0.0',
    templateId: 'career-v1',
    templateVersion: '1.1.0',
    currency: 'USD',
    inputHash: 'h',
    status: 'SUCCEEDED' as const,
    warningCount: 0,
    calculatedAt: new Date().toISOString(),
    input: {},
    provenance: [],
    result: { endingCumulativeNetCashFlow: '6000.00', breakEvenMonth: 0 },
    warnings: [],
    explanation: { formulas: [], assumptions: [], limitations: [] },
    units: { endingCumulativeNetCashFlow: 'USD' },
  };
  const latest = { runId: 'r1', calculatedAt: snap.calculatedAt, snapshots: [snap] };

  it('says “Not calculated yet” before the first run', async () => {
    open([]);
    go();
    await toAssumptions();
    expect(await screen.findByText('Not calculated yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Calculate' })).toBeEnabled();
  });

  it('labels a current result Up to date and shows its numbers as text', async () => {
    open([], { [`GET ${url}/results`]: () => ({ body: results({ latest }) }) });
    go();
    await toAssumptions();
    expect(await screen.findByText('Up to date')).toBeInTheDocument();
    expect(screen.getByText('6000.00 USD')).toBeInTheDocument();
  });

  it('keeps the previous numbers visible but labels them Out of date, in words', async () => {
    open([], {
      [`GET ${url}/results`]: () => ({
        body: results({ latest, stale: true, staleReason: 'INPUTS_CHANGED' }),
      }),
    });
    go();
    await toAssumptions();
    expect(await screen.findByText('Out of date')).toBeInTheDocument();
    expect(screen.getByText(/inputs have changed since this was calculated/i)).toBeInTheDocument();
    expect(screen.getByText('6000.00 USD')).toBeInTheDocument();
    expect(screen.getByText(/Stay \(out of date\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recalculate' })).toBeInTheDocument();
  });

  it('a failed recalculation shows the reason and keeps the previous result on screen', async () => {
    open([], {
      [`GET ${url}/results`]: () => ({
        body: results({ latest, stale: true, staleReason: 'INPUTS_CHANGED' }),
      }),
      [`POST ${url}/simulations`]: () => ({
        status: 409,
        body: {
          error: { code: 'NOT_READY', message: '1 required input is missing or unknown.', requestId: 'r' },
        },
      }),
    });
    go();
    await toAssumptions();
    await userEvent.click(await screen.findByRole('button', { name: 'Recalculate' }));
    expect(await screen.findByText(/1 required input is missing or unknown/)).toBeInTheDocument();
    expect(screen.getByText(/previous result is still shown/i)).toBeInTheDocument();
    expect(screen.getByText('6000.00 USD')).toBeInTheDocument();
  });
});
