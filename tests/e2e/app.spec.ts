import type { Shot } from '../../src/lib/types';
import { createProfile, expect, loadSample, readTable, settled, test } from './helpers';

const ROUTES = ['/', '/bag', '/practice', '/dispersion', '/simulator', '/designer', '/history', '/settings'];

test('every section renders without errors or sideways scrolling', async ({ page }) => {
  await loadSample(page);
  for (const r of ROUTES) {
    await page.goto(r);
    await expect(page.locator('main h1').first()).toBeAttached();
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), r).toBeLessThanOrEqual(0);
  }
});

test('every section handles an empty log', async ({ page }) => {
  await createProfile(page, { starter: false });
  for (const r of ROUTES) {
    await page.goto(r);
    await expect(page.locator('main h1').first()).toBeAttached();
    await expect(page.locator('main')).not.toContainText(/NaN|undefined|Infinity/);
  }
});

test('dispersion compares clubs, adjusts coverage and hides outliers without deleting them', async ({ page }) => {
  await loadSample(page, '/dispersion');
  const stored = await readTable<Shot>(page, 'shots');
  await page.getByRole('button', { name: '7 Iron' }).click();
  await expect(page.locator('[data-testid^="summary-"]')).toHaveCount(2);

  const range = page.getByRole('slider', { name: /Ellipse coverage/ });
  await range.focus();
  await page.keyboard.press('End');
  await expect(page.getByTestId('coverage')).not.toHaveText('80%');

  await page.getByRole('switch', { name: /Leave out outliers/ }).click();
  await page.getByRole('radio', { name: 'Measured' }).click();
  await expect(page.locator('main')).not.toContainText(/NaN|undefined/);
  await page.getByText('Show the shots as a table').click();
  await expect(page.getByRole('table').first()).toBeVisible();
  expect(await readTable<Shot>(page, 'shots')).toEqual(stored);

  const chart = page.getByRole('application', { name: /Dispersion chart/ });
  await chart.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('status').filter({ hasText: 'yd' })).toBeVisible();
});

test('settings switch units everywhere and sample data can be reset', async ({ page }) => {
  await loadSample(page, '/settings');
  const count = (await readTable<Shot>(page, 'shots')).length;
  await page.getByRole('radio', { name: 'Meters' }).click();
  await page.waitForTimeout(300);
  await page.goto('/simulator?hole=demo-long-acre');
  await settled(page);
  await expect(page.getByTestId('mean-carry')).toContainText('218');
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Reset sample data' }).click();
  const confirm = page.getByRole('dialog');
  if (await confirm.isVisible()) await confirm.getByRole('button', { name: 'Reset sample data' }).click();
  await expect.poll(async () => (await readTable<Shot>(page, 'shots')).length).toBe(count);

  await page.getByRole('button', { name: 'Erase and start over' }).click();
  await page.getByRole('button', { name: 'Erase everything' }).click();
  await expect(page.getByRole('button', { name: 'Create my profile' })).toBeVisible();
  expect(await readTable<Shot>(page, 'shots')).toHaveLength(0);
});

test('works offline after the first visit', async ({ page, context }) => {
  await loadSample(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await context.setOffline(true);
  for (const r of ROUTES) {
    await page.goto(r);
    await expect(page.locator('main h1').first()).toBeAttached();
  }
  await page.goto('/simulator');
  await settled(page);
  // Links inside the app work too.
  await page.getByRole('link', { name: 'Dispersion' }).first().click();
  await expect(page.getByRole('heading', { name: 'Dispersion' })).toBeVisible();
});
