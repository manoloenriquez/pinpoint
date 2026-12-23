import type { Page } from '@playwright/test';
import { choose, expect, loadSample, settled, test, total } from './helpers';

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
const tab = (page: Page, name: string) => choose(page, name);
const num = async (page: Page, id: string) => parseFloat((await page.getByTestId(id).innerText()).replace(/[^\d.]/g, ''));

test('dragging the aim changes the odds, never the carry', async ({ page }) => {
  await loadSample(page, '/simulator?hole=demo-gamblers-reach');
  const before = await settled(page);
  const carry = await num(page, 'mean-carry');
  expect(total(before)).toBeCloseTo(1, 9);

  // Towards the lake, and nearer to the ball: only the direction may matter.
  await dragBy(page, 'aim', page.viewportSize()!.width < 500 ? 16 : 45, 60);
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
  await page.getByRole('button', { name: '7 Iron' }).click();
  await settled(page);
  expect(await num(page, 'mean-carry')).toBeLessThan(driver - 60);

  await dragBy(page, 'ball', 0, -120);
  await settled(page);
  expect(await num(page, 'mean-remaining')).toBeLessThan(left + 60);
  await expect(page.getByRole('button', { name: /tee/i }).first()).toBeVisible();

  await choose(page, '50,000');
  await settled(page);
  await expect(page.getByTestId('sim-count')).toContainText('50,000');
});

test('strategies are compared and one can be put into play', async ({ page }) => {
  await loadSample(page, '/simulator?hole=demo-gamblers-reach');
  await settled(page);
  // Start from a plan nobody would suggest, so that using a suggestion has to change something.
  const wedge = page.getByRole('button', { name: 'Pitching Wedge' });
  await wedge.click();
  await settled(page);
  await tab(page, 'Compare');
  await page.getByRole('button', { name: 'Keep this plan' }).click();
  await tab(page, 'Strategy');
  await expect(page.getByTestId('recommendation')).toHaveAttribute('data-stale', 'false', { timeout: 20_000 });
  await expect(page.getByTestId('explanation')).not.toBeEmpty();
  for (const id of ['balanced', 'aggressive']) await expect(page.getByTestId(`profile-${id}`)).toBeVisible();

  const profile = page.getByTestId('profile-conservative');
  const club = (await profile.locator('.font-semibold').first().innerText()).trim();
  const suggested = (await profile.innerText()).match(/[^\n]*flag[^\n]*/i)![0].toLowerCase();
  expect(club).not.toBe('Pitching Wedge');
  await page.getByRole('button', { name: 'Use the conservative plan' }).click();
  const inPlay = async () => {
    await expect(page.getByRole('button', { name: club, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await tab(page, 'Outcome');
    await settled(page);
    expect((await page.getByTestId('aim-text').innerText()).toLowerCase()).toBe(suggested);
    await tab(page, 'Compare');
    const table = page.getByTestId('compare-table');
    await expect(table.getByRole('columnheader', { name: /Kept/ })).toContainText('Pitching Wedge');
    await expect(table.getByRole('columnheader', { name: /Current/ })).toContainText(club);
  };
  await inPlay();
  await page.goto('/simulator'); // Straight away: the plan must already be saved.
  await inPlay();
});

test('a suggestion for one hole can never be applied to the next', async ({ page }) => {
  await loadSample(page, '/simulator?hole=demo-gamblers-reach');
  await settled(page);
  await tab(page, 'Strategy');
  await expect(page.getByTestId('recommendation')).toHaveAttribute('data-stale', 'false', { timeout: 20_000 });
  await page.getByRole('button', { name: /^Choose a hole/ }).click();
  // Watch every frame from the moment the hole changes.
  await page.evaluate(() => {
    const w = window as unknown as { early: number };
    w.early = 0;
    const from = document.querySelector('[data-testid="explanation"]')!.textContent;
    const t = () => {
      const now = document.querySelector('[data-testid="explanation"]')?.textContent;
      if (document.querySelector('button[aria-label^="Choose a hole"]')!.getAttribute('aria-label')!.includes('Long Acre') && now === from) w.early++;
      requestAnimationFrame(t);
    };
    requestAnimationFrame(t);
  });
  await page.getByRole('dialog').getByRole('button', { name: /Long Acre/ }).click();
  await expect(page.getByTestId('recommendation')).toHaveAttribute('data-stale', 'false', { timeout: 20_000 });
  expect(await page.evaluate(() => (window as unknown as { early: number }).early)).toBe(0);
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
  await page.getByRole('button', { name: 'New Toy' }).click();
  await expect(page.getByTestId('headline-prob')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /log|practice/i }).first()).toBeVisible();
});
