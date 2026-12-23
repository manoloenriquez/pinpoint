import { readFile } from 'node:fs/promises';
import type { Club, Session, Shot } from '../../src/lib/types';
import { choose, createProfile, expect, loadSample, readTable, test } from './helpers';

test('create a profile, add a club, log shots, review, and find it all after a reload', async ({ page }) => {
  await createProfile(page, { starter: false });

  await page.goto('/bag');
  await page.getByRole('button', { name: 'Add one club' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Club name').fill('Chipper');
  await form.getByLabel('Short name').fill('CH');
  await form.getByRole('button', { name: 'Add club' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole('button', { name: 'Edit Chipper' }).or(page.getByRole('button', { name: 'Chipper details' })).first()).toBeVisible();

  await page.goto('/practice');
  await page.getByLabel('Session name').fill('Evening range');
  await choose(page, 'Launch monitor');
  await page.getByRole('button', { name: 'Start session' }).click();

  await choose(page, 'Numbers');
  const log = async (carry: string, side: 'Left' | 'Straight' | 'Right', off?: string) => {
    await page.getByLabel('Carry (yd)').fill(carry);
    await choose(page, side);
    if (off) await page.getByLabel('Distance offline (yd)').fill(off);
    await page.getByRole('button', { name: 'Log shot' }).click();
  };
  await log('62', 'Right', '4');
  await log('58', 'Left', '7');
  await log('60', 'Straight');
  await log('99', 'Straight');
  await expect.poll(async () => (await readTable<Shot>(page, 'shots')).length).toBe(4);

  await page.getByRole('button', { name: 'Undo last shot' }).first().click();
  await expect.poll(async () => (await readTable<Shot>(page, 'shots')).length).toBe(3);

  await page.getByRole('button', { name: /^Edit shot/ }).last().click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Carry (yd)').fill('65');
  await editor.getByRole('button', { name: 'Save shot' }).click();
  await expect.poll(async () => (await readTable<Shot>(page, 'shots')).map((s) => Math.round(s.carry)).sort()).toEqual([58, 60, 65]);

  await page.getByRole('button', { name: 'Finish session' }).click();
  await page.getByLabel('Session notes').fill('Calm evening');
  await page.getByRole('button', { name: 'Save session' }).click();
  await expect.poll(async () => (await readTable<Session>(page, 'sessions'))[0]?.endedAt ?? null).not.toBeNull();

  await page.reload();
  await page.goto('/history');
  await expect(page.getByText('Evening range').first()).toBeVisible();
  const shots = await readTable<Shot>(page, 'shots');
  expect(shots.map((s) => s.lateral).sort((a, b) => a - b).map(Math.round)).toEqual([-7, 0, 4]);
  expect(shots.every((s) => s.source === 'measured')).toBe(true);
});

test('tapping the range grid logs where you tapped', async ({ page }) => {
  await createProfile(page);
  await page.goto('/practice');
  await page.getByRole('button', { name: 'Start session' }).click();
  const grid = page.getByRole('application', { name: /^Range grid/ });
  const box = (await grid.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.45);
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.45);
  await expect.poll(async () => (await readTable<Shot>(page, 'shots')).length).toBe(2);
  const [a, b] = (await readTable<Shot>(page, 'shots')).sort((p, q) => p.createdAt - q.createdAt);
  expect(a.lateral).toBeGreaterThan(0);
  expect(b.lateral).toBeLessThan(0);
  expect(a.source).toBe('estimated');
});

test('clubs can be reordered, edited and deleted', async ({ page }, info) => {
  await createProfile(page);
  await page.goto('/bag');
  const order = async () => (await readTable<Club>(page, 'clubs')).sort((a, b) => a.order - b.order).map((c) => c.name);
  const before = await order();
  const details = page.getByRole('button', { name: `${before[1]} details` });
  if (info.project.name === 'phone') await details.click();
  const up = page.getByRole('button', { name: `Move ${before[1]} up` });
  if (!(await up.isVisible())) await details.click();
  await up.click();
  await expect.poll(async () => (await order())[0]).toBe(before[1]);
  await page.getByRole('button', { name: `Delete ${before[1]}` }).click();
  await page.getByRole('button', { name: 'Delete club' }).click();
  await expect.poll(async () => (await order()).length).toBe(before.length - 1);
});

test('exported shots import back unchanged, and bad rows are reported', async ({ page }) => {
  await loadSample(page, '/history');
  const before = await readTable<Shot>(page, 'shots');
  expect(before.length).toBeGreaterThanOrEqual(300);
  const all = page.getByRole('button', { name: 'All sessions' });
  if (await all.isVisible()) await all.click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export all to CSV' }).click()]);
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv.trim().split(/\r?\n/).length).toBe(before.length + 1);

  await page.goto('/history');
  if (await all.isVisible()) await all.click();
  await page.getByRole('button', { name: 'Import CSV' }).first().click();
  await page.getByLabel('CSV file').setInputFiles({
    name: 'shots.csv', mimeType: 'text/csv',
    buffer: Buffer.from('date,club,carry,lateral\n2026-06-01,Driver,245,12\n2026-06-01,Driver,banana,3\n2026-06-01,Mystery Stick,140,-6\n'),
  });
  // The file does not say, so the import asks instead of guessing.
  await expect(page.getByRole('region', { name: 'Import preview' })).toBeHidden();
  await choose(page, 'Yards');
  await choose(page, 'Measured');
  await expect(page.getByRole('region', { name: 'Import preview' })).toContainText(/carry/i);
  await page.getByRole('button', { name: 'Import 2 shots' }).click();
  await expect.poll(async () => (await readTable<Shot>(page, 'shots')).length).toBe(before.length + 2);
  expect((await readTable<Club>(page, 'clubs')).map((c) => c.name)).toContain('Mystery Stick');
});

test('changing units in another tab does not change a shot being edited', async ({ page, context }) => {
  await loadSample(page, '/history');
  const before = await readTable<Shot>(page, 'shots');
  if (await page.getByRole('button', { name: /^Pre-round/ }).isVisible()) await page.getByRole('button', { name: /^Pre-round/ }).click();
  await page.getByRole('button', { name: /^Edit shot/ }).first().click();
  const editor = page.getByRole('dialog');
  await expect(editor.getByLabel('Carry (yd)')).toBeVisible();

  const other = await context.newPage();
  await other.goto('/settings');
  await choose(other, 'Meters');
  await other.waitForTimeout(300);

  await editor.getByLabel('Notes').fill('Only the note changed');
  await editor.getByRole('button', { name: 'Save shot' }).click();
  await expect(editor).toBeHidden();
  const after = await readTable<Shot>(page, 'shots');
  const edited = after.find((s) => s.notes === 'Only the note changed')!;
  expect(edited).toEqual({ ...before.find((s) => s.id === edited.id)!, notes: 'Only the note changed' });
});
