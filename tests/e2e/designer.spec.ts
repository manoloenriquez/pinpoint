import type { Page } from '@playwright/test';
import type { Hole } from '../../src/lib/types';
import { expect, loadSample, readTable, settled, test } from './helpers';

const own = async (page: Page) => (await readTable<Hole>(page, 'holes')).filter((h) => !h.isSample);
const nameField = async (page: Page) => {
  const details = page.getByRole('button', { name: 'Hole details' });
  if (await details.isVisible()) await details.click();
  return page.getByRole('textbox', { name: 'Name', exact: true });
};
const closeDetails = async (page: Page) => {
  const done = page.getByRole('button', { name: 'Done' });
  if (await done.isVisible()) await done.click();
};

test('draw a hole, save it, reopen it after a reload, and play it', async ({ page }) => {
  await loadSample(page, '/designer');
  await page.getByRole('button', { name: 'New hole' }).click();
  await page.getByRole('button', { name: /^Par 4/ }).click();
  await (await nameField(page)).fill('Back Garden');
  await closeDetails(page);

  // Draw water by hand, point by point.
  await page.getByRole('button', { name: 'Water tool' }).click();
  const plan = (await page.getByRole('img', { name: /^Plan of/ }).boundingBox())!;
  const at = (fx: number, fy: number) => page.mouse.click(plan.x + plan.width / 2 + fx, plan.y + plan.height * fy);
  await at(-16, 0.4);
  await at(30, 0.4);
  await at(30, 0.5);
  await at(-16, 0.5);
  await page.getByRole('button', { name: 'Finish shape' }).click();

  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Redo' }).click();
  await page.getByRole('button', { name: 'Save hole' }).click();
  await expect.poll(async () => (await own(page)).length).toBe(1);
  const [stored] = await own(page);
  expect(stored.name).toBe('Back Garden');
  expect(stored.water).toHaveLength(1);
  expect(stored.water[0].points.length).toBe(4);

  await page.reload();
  await page.getByRole('button', { name: 'Open Back Garden' }).click();
  await expect(await nameField(page)).toHaveValue('Back Garden');
  await closeDetails(page);
  expect((await own(page))[0]).toEqual(stored);

  await page.getByRole('link', { name: 'Play this hole' }).click();
  await expect(page.getByRole('button', { name: /Playing Back Garden/ })).toBeVisible();
  const p = await settled(page);
  expect(Object.values(p).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
});

test('moving a hazard into the landing area changes where shots finish', async ({ page }) => {
  await loadSample(page, '/simulator?hole=demo-gamblers-reach');
  const wet = await settled(page);
  expect(wet.water).toBeGreaterThan(0);

  await page.goto('/designer');
  await page.getByRole('button', { name: "Duplicate to edit Gambler's Reach" }).click();
  // Select the lake and take it away.
  const plan = (await page.getByRole('img', { name: /^Plan of/ }).boundingBox())!;
  const before = (await own(page))[0];
  expect(before.water).toHaveLength(1);
  await page.waitForTimeout(400);
  // The lake is the only thing right of the fairway at mid-length.
  for (const dx of [0.03, 0.05, 0.08, 0.12, 0.16]) {
    await page.mouse.click(plan.x + plan.width * (0.5 + dx), plan.y + plan.height * 0.5);
    if (await page.getByRole('button', { name: 'Cut out an island' }).first().isVisible()) break;
  }
  await page.getByRole('button', { name: 'Delete object' }).first().click();
  await page.getByRole('button', { name: 'Save hole' }).click();
  await expect.poll(async () => (await own(page))[0].water.length).toBe(0);
  await page.getByRole('link', { name: 'Play this hole' }).click();
  const dry = await settled(page);
  expect(dry.water).toBe(0);
  expect(dry.rough + dry.fairway).toBeGreaterThan(wet.rough + wet.fairway);
});

test('leaving with unsaved work asks first', async ({ page }) => {
  await loadSample(page, '/designer');
  await page.getByRole('button', { name: 'New hole' }).click();
  await page.getByRole('button', { name: /^Par 3/ }).click();
  await page.getByRole('button', { name: 'Back to holes' }).click();
  await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible();
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.getByRole('heading', { name: 'Hole Designer' })).toBeVisible();
  expect(await own(page)).toHaveLength(0);
});

test('a half-drawn shape counts as unsaved work', async ({ page }) => {
  await loadSample(page, '/designer');
  await page.getByRole('button', { name: "Duplicate to edit Gambler's Reach" }).click();
  await page.getByRole('button', { name: 'Bunker tool' }).click();
  const plan = (await page.getByRole('img', { name: /^Plan of/ }).boundingBox())!;
  await page.mouse.click(plan.x + plan.width / 2 - 20, plan.y + plan.height * 0.6);
  await expect(page.getByTestId('draft-point')).toHaveCount(1);
  await page.getByRole('button', { name: 'Back to holes' }).click();
  await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible();
});
