import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Automated accessibility audit (axe-core, WCAG 2.0/2.1 A+AA rules) of the main screens at desktop and phone
 * widths. Automated rules catch roughly a third of real issues: this is a floor, not a substitute for
 * keyboard and screen-reader testing (see docs/TESTING_GUIDE.md).
 */
const EMAIL = `a11y-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
const PASSWORD = 'correct horse battery staple';

async function audit(page: Page, name: string) {
  // let colour transitions (e.g. a button leaving its disabled state) finish before sampling colours
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const summary = res.violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help} — ${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(' '))
        .join(' | ')}`,
  );
  expect(summary, `${name}: accessibility violations`).toEqual([]);
}

test('main screens have no automated WCAG A/AA violations', async ({ page }) => {
  await page.goto('/');
  await audit(page, 'landing');
  await page.goto('/login');
  await audit(page, 'login');
  await page.goto('/register');
  await audit(page, 'register');
  for (const p of ['privacy', 'terms', 'support']) {
    await page.goto('/' + p);
    await audit(page, p);
  }

  await page.goto('/register');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  await audit(page, 'onboarding');
  await page.getByLabel('Preferred currency').selectOption('USD');
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page).toHaveURL(/\/app$/);
  await audit(page, 'dashboard (empty)');

  await page.goto('/app/decisions/new');
  await audit(page, 'new decision');
  await page.getByLabel('Career').check();
  await page.getByLabel('Title').fill('Should I change careers?');
  await page.getByRole('button', { name: 'Create decision' }).click();
  await expect(page).toHaveURL(/\/app\/decisions\/[0-9a-f-]{36}/);

  for (const tab of [
    'Canvas',
    'Playground',
    'Overview',
    'Options',
    'Factors & criteria',
    'Variables & assumptions',
    'Comparisons',
    'Plan & review',
  ]) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.getByRole('tab', { name: tab, selected: true })).toBeVisible();
    await audit(page, `workspace ${tab}`);
  }

  await page.goto('/app/settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await audit(page, 'settings');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/app');
  await audit(page, 'dashboard (phone)');
  await page.goto('/app/decisions/new');
  await audit(page, 'new decision (phone)');
});
