import type { Page } from '@playwright/test';
import { expect, loadSample, settled, test, total } from './helpers';

const dragBy = async (page: Page, name: 'aim' | 'ball', dx: number, dy = 0) => {
  const el = name === 'aim' ? page.getByRole('slider', { name: 'Aim' }) : page.getByRole('button', { name: /^Ball position/ });
  const b = (await el.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
};
const tab = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).or(page.getByRole('tab', { name, exact: true })).first().click();
const num = async (page: Page, id: string) => parseFloat((await page.getByTestId(id).innerText()).replace(/[^\d.]/g, ''));

test('dragging the aim changes the odds, never the carry', async ({ page }) => {
  await loadSample(page, '/simulator?hole=demo-gamblers-reach');
  const before = await settled(page);
  const carry = await num(page, 'mean-carry');
  expect(total(before)).toBeCloseTo(1, 9);

  // Towards the lake, and nearer to the ball: only the direction may matter.
  await dragBy(page, 'aim', 45, 60);
  const right = await settled(page);
  expect(total(right)).toBeCloseTo(1, 9);
  expect(right.water).toBeGreaterThan(before.water + 0.15);
  expect(await num(page, 'mean-carry')).toBe(carry);

  // The keyboard reaches the same control.
  const aim = page.getByRole('slider', { name: 'Aim' });
  await aim.focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowLeft');
  expect((await settled(page)).water).toBeLessThan(right.water);
});

test('the numbers move while the pointer is still down', async ({ page }) => {
  await loadSample(page, '/simulator?hole=demo-gamblers-reach');
  await settled(page);
  const b = (await page.getByRole('slider', { name: 'Aim' }).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  const seen = new Set<string>();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(b.x + b.width / 2 + i * 6, b.y + b.height / 2);
    await page.waitForTimeout(40);
    seen.add((await page.getByTestId('prob-water').getAttribute('data-value'))!);
  }
  await expect(page.getByTestId('sim-count')).toHaveAttribute('data-settled', 'false');
  expect(seen.size).toBeGreaterThan(4);
  await page.mouse.up();
  await settled(page);
});

test('club, start position and simulation size all take effect', async ({ page }) => {
  await loadSample(page, '/simulator?hole=demo-long-acre');
  await settled(page);
  const driver = await num(page, 'mean-carry');
  const left = await num(page, 'mean-remaining');
  await page.getByRole('radio', { name: '7 Iron' }).or(page.getByRole('button', { name: '7 Iron' })).first().click();
  await settled(page);
  expect(await num(page, 'mean-carry')).toBeLessThan(driver - 60);

  await dragBy(page, 'ball', 0, -120);
  await settled(page);
  expect(await num(page, 'mean-remaining')).toBeLessThan(left + 60);
  await expect(page.getByRole('button', { name: /tee/i }).first()).toBeVisible();

  await page.getByRole('radio', { name: '50,000' }).click();
  await settled(page);
  await expect(page.getByTestId('sim-count')).toContainText('50,000');
});

test('strategies are compared and one can be put into play', async ({ page }) => {
  await loadSample(page, '/simulator?hole=demo-gamblers-reach');
  await settled(page);
  await tab(page, 'Compare');
  await page.getByRole('button', { name: 'Keep this plan' }).click();
  await tab(page, 'Strategy');
  await expect(page.getByTestId('recommendation')).toHaveAttribute('data-stale', 'false', { timeout: 20_000 });
  await expect(page.getByTestId('explanation')).not.toBeEmpty();
  for (const id of ['conservative', 'balanced', 'aggressive']) await expect(page.getByTestId(`profile-${id}`)).toBeVisible();
  await expect(page.getByText(/strokes gained/i).filter({ hasNotText: /not/i })).toHaveCount(0);

  const club = await page.getByTestId('profile-conservative').getAttribute('data-club');
  await page.getByRole('button', { name: 'Use the conservative plan' }).click();
  await tab(page, 'Compare');
  const table = page.getByTestId('compare-table');
  await expect(table.getByRole('columnheader', { name: /Kept/ })).toHaveCount(1);
  await expect(table.getByRole('columnheader', { name: /Current/ })).toHaveCount(1);
  expect(club).toBeTruthy();

  // Plan and kept plan survive a reload.
  const aim = await table.getByRole('columnheader', { name: /Current/ }).innerText();
  await page.waitForTimeout(600);
  await page.goto('/simulator');
  await tab(page, 'Compare');
  await expect(table.getByRole('columnheader', { name: /Kept/ })).toHaveCount(1);
  expect(await table.getByRole('columnheader', { name: /Current/ }).innerText()).toBe(aim);
});

test('a club with too few shots gets no numbers', async ({ page }) => {
  await loadSample(page, '/bag');
  await page.getByRole('button', { name: 'Add club' }).first().click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Club name').fill('New Toy');
  await form.getByLabel('Short name').fill('NT');
  await form.getByRole('button', { name: 'Add club' }).click();
  await expect(form).toBeHidden();
  await page.goto('/simulator');
  await page.getByRole('radio', { name: 'New Toy' }).or(page.getByRole('button', { name: 'New Toy' })).first().click();
  await expect(page.getByTestId('headline-prob')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /log|practice/i }).first()).toBeVisible();
});
