import { expect, test, type Page } from '@playwright/test';

/**
 * The critical vertical slice (spec: "Critical vertical slice"): create a career decision, enter assumptions,
 * make two independent scenarios, calculate, compare, reload, and prove a stored calculation never changes.
 */
const EMAIL = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
const PASSWORD = 'correct horse battery staple';

async function saveValue(page: Page, labelPattern: RegExp, value: string, nth = 0) {
  const field = page.getByLabel(labelPattern).nth(nth);
  await field.fill(value);
  await page
    .getByRole('button', {
      name: new RegExp(`^save ${labelPattern.source.replace(/^value for /i, '')}`, 'i'),
    })
    .nth(nth)
    .click();
  await expect(page.getByText('✓ Saved').first()).toBeVisible();
}

/** Set E2E_SHOTS=<dir> to keep screenshots for visual review. */
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS)
    await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png`, fullPage: true });
};

/** On a phone the section navigator lives in a drawer behind the menu button. */
const goToTab = async (page: Page, name: string) => {
  const menu = page.getByRole('button', { name: 'Open navigation' });
  const tab = page.getByRole('tab', { name, exact: true });
  await menu.or(tab).first().waitFor(); // the workspace may still be loading after a reload
  if (await menu.isVisible()) await menu.click();
  await tab.click();
};

async function calculate(page: Page, scenarioLabel: string | null) {
  await goToTab(page, 'Variables & assumptions');
  await page
    .getByLabel('Scenario', { exact: true })
    .selectOption(
      scenarioLabel === null ? { label: 'Baseline' } : { index: scenarioLabel === 'first' ? 1 : 2 },
    );
  // wait until the view really switched (the hint under the selector differs for baseline and scenario)
  await expect(
    page.getByText(scenarioLabel === null ? /starting set of values/i : /only the values you change here/i),
  ).toBeVisible();
  await page.getByRole('button', { name: /^(re)?calculate$/i }).click();
  await expect(page.getByText('Up to date')).toBeVisible();
}

test('career decision: create → assume → scenarios → calculate → compare → reload → history is immutable', async ({
  page,
}) => {
  // 1. account
  await page.goto('/register');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel('Preferred currency').selectOption('USD');
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page).toHaveURL(/\/app$/);

  // 2. a career decision with the template's options
  await page.goto('/app/decisions/new');
  await page.getByLabel('Career').check();
  await page.getByLabel('Title').fill('Should I change careers?');
  await page.getByRole('button', { name: 'Create decision' }).click();
  await expect(page).toHaveURL(/\/app\/decisions\/[0-9a-f-]{36}/);
  const decisionId = page.url().match(/decisions\/([0-9a-f-]{36})/)![1]!;

  // 3. assumptions (required inputs only)
  await goToTab(page, 'Variables & assumptions');
  await saveValue(page, /value for current monthly income/i, '3000');
  await saveValue(page, /value for monthly expenses/i, '2000');
  await saveValue(page, /value for current savings/i, '1500');
  await saveValue(page, /value for projection horizon/i, '6');
  await saveValue(page, /value for expected monthly income/i, '3000', 0);
  await saveValue(page, /value for expected monthly income/i, '4000', 1);
  await saveValue(page, /value for expected monthly income/i, '4000', 2);
  await expect(page.getByText('Ready for calculation')).toBeVisible();

  // 4. two independent scenarios
  for (const [name, income] of [
    ['Pay rise', '5000'],
    ['Pay cut', '2000'],
  ] as const) {
    await page.getByRole('button', { name: 'New scenario' }).click();
    await page.getByLabel('Scenario name').fill(name);
    await page.getByRole('button', { name: 'Create scenario' }).click();
    await expect(page.getByLabel('Scenario', { exact: true })).toContainText(name);
    await expect(page.getByText(/from the baseline/i).first()).toBeVisible();
    await saveValue(page, /value for expected monthly income/i, income, 0);
    await expect(page.getByText(/changed in “/i).first()).toBeVisible();
  }

  // 5. calculate baseline and both scenarios
  await calculate(page, null);
  await calculate(page, 'first');
  await calculate(page, 'second');

  // 6. compare
  await goToTab(page, 'Comparisons');
  await page.getByLabel('Metric').selectOption('endingCumulativeNetCashFlow');
  const table = page.getByRole('table', { name: /ending cumulative net cash flow/i });
  await expect(table.getByRole('columnheader', { name: 'Baseline' })).toBeVisible();
  const stayRow = table.getByRole('row', { name: /stay in current role/i });
  await expect(stayRow).toContainText('6,000.00 USD'); // baseline: (3000 − 2000) × 6
  await expect(stayRow).toContainText('18,000.00 USD'); // pay rise: (5000 − 2000) × 6
  await expect(stayRow).toContainText('0.00 USD'); // pay cut: (2000 − 2000) × 6
  await page.getByLabel('Metric').selectOption('timeline');
  await expect(page.locator('canvas').first()).toBeVisible(); // the chart really rendered
  await page.getByRole('img', { name: /chart/i }).scrollIntoViewIfNeeded();
  await shot(page, 'results-desktop');
  await expect(page.getByRole('img', { name: /cumulative net cash flow chart/i })).toBeVisible();

  // 6b. sensitivity: which assumption moves the result most (read-only, no snapshot is created)
  await page.getByRole('button', { name: 'Analyse' }).click();
  const rank = page.getByRole('table', { name: /changing each assumption by 10%/i });
  await expect(rank).toBeVisible();
  await expect(rank.getByRole('row').nth(1)).toContainText('Expected monthly income after the change'); // largest swing first
  await expect(page.getByText(/not a forecast/i).first()).toBeVisible();

  // 6c. playground: drag a value, every option responds live; keep it as a real scenario
  await goToTab(page, 'Playground');
  const board = page.getByRole('list', { name: /ranking by/i });
  await expect(board).toBeVisible();
  const expenses = page.getByLabel(/^Monthly expenses/).first();
  await expenses.focus();
  await expenses.press('End'); // slider jumps to its maximum
  await expect(page.getByText(/vs\. saved/i).first()).toBeVisible();
  await shot(page, 'playground-desktop');
  await page.getByLabel('Scenario name').fill('Costs spike');
  await page.getByRole('button', { name: 'Save as scenario' }).click();
  await expect(page.getByText(/Saved “Costs spike” as a scenario/)).toBeVisible();

  // 7. reload: everything is still there, from the server
  await page.reload();
  await goToTab(page, 'Comparisons');
  await page.getByLabel('Metric').selectOption('endingCumulativeNetCashFlow');
  await expect(
    page
      .getByRole('table', { name: /ending cumulative net cash flow/i })
      .getByRole('row', { name: /stay in current role/i }),
  ).toContainText('18,000.00 USD');

  // 8. a stored calculation never changes when inputs change later
  const baselineSnapshots = async () => {
    const list = await page.request.get(`/api/v1/decisions/${decisionId}/snapshots?limit=100`);
    expect(list.ok()).toBeTruthy();
    return (
      (await list.json()) as {
        snapshots: Array<{ id: string; scenarioId: string | null; optionName: string }>;
      }
    ).snapshots.filter((s) => s.scenarioId === null && s.optionName === 'Stay in current role');
  };
  const before = (await baselineSnapshots())[0]!;
  const detail = async (id: string) =>
    (await (await page.request.get(`/api/v1/decisions/${decisionId}/snapshots/${id}`)).json()) as {
      result: unknown;
      input: unknown;
      inputHash: string;
    };
  const original = await detail(before.id);

  await goToTab(page, 'Variables & assumptions');
  await page.getByLabel('Scenario', { exact: true }).selectOption({ label: 'Baseline' });
  await expect(page.getByText(/starting set of values/i)).toBeVisible(); // the editor really switched
  await saveValue(page, /value for expected monthly income/i, '3500', 0);
  await expect(page.getByText('Out of date', { exact: true })).toBeVisible();
  await goToTab(page, 'Comparisons');
  await expect(page.getByText(/out of date: baseline/i)).toBeVisible();

  await calculate(page, null);
  expect(await detail(before.id)).toEqual(original); // old snapshot byte-for-byte unchanged
  expect((await baselineSnapshots()).length).toBe(2); // the recalculation added one; it replaced nothing

  // 8b. decide, plan, and look back (the decision loop)
  await goToTab(page, 'Overview');
  await page.getByRole('button', { name: 'Start exploring this decision' }).click();
  await goToTab(page, 'Plan & review');
  await page.getByLabel('The option I chose').selectOption({ label: 'Stay in current role' });
  await page.getByLabel('Why (optional)').fill('Stability matters more right now.');
  await page.getByLabel(/how sure are you/i).selectOption('4');
  await page.getByRole('button', { name: 'Record my choice' }).click();
  await expect(page.getByText('Decided', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/self-reported, not a probability/i)).toBeVisible();
  await page.getByLabel('New step').fill('Talk to my manager');
  await page.getByRole('button', { name: 'Add step' }).click();
  await page.getByLabel('Status of Talk to my manager').selectOption('DONE');
  await expect(page.getByLabel('Status of Talk to my manager')).toHaveValue('DONE');
  await page.getByLabel('Actual: Ending cumulative net cash flow').fill('1000');
  await page.getByLabel('What I learned').fill('Track spending monthly.');
  await page.getByRole('button', { name: 'Save review' }).click();
  const comparison = page.getByRole('table', { name: /actual compared with the original projection/i });
  await expect(comparison).toBeVisible();
  await expect(comparison).toContainText('1000'); // actual, next to the projection it was written against
  await page.reload();
  await goToTab(page, 'Plan & review');
  await expect(page.getByText('Talk to my manager').first()).toBeVisible();
  await expect(
    page.getByRole('table', { name: /actual compared with the original projection/i }),
  ).toBeVisible();

  // 9. mobile: the same results are usable without horizontal page scrolling
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload(); // a phone loads the page at this size; the inspector sheet starts closed
  await goToTab(page, 'Comparisons');
  await expect(page.getByRole('table').first()).toBeVisible();
  await expect(page.locator('canvas').first()).toBeVisible();
  await shot(page, 'results-mobile');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
