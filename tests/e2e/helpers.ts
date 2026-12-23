import { expect, test as base, type Locator, type Page } from '@playwright/test';

/** Every test fails on an uncaught error or a console error. */
export const test = base.extend<{ quiet: void }>({
  quiet: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load resource|Failed to fetch/.test(m.text())) problems.push(m.text());
      });
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export async function loadSample(page: Page, path = '/') {
  await page.goto(path);
  await page.getByRole('button', { name: 'Explore with sample data' }).click();
  await expect(page.getByRole('button', { name: 'Explore with sample data' })).toBeHidden();
}

export async function createProfile(page: Page, { name = 'Robin', starter = true } = {}) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create my profile' }).click();
  await page.getByLabel('Name').fill(name);
  if (!starter) await page.getByRole('switch', { name: /Start with a standard set/ }).click();
  await page.getByRole('button', { name: 'Create profile' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`Welcome, ${name}`) })).toBeVisible();
}

export const LIES = ['green', 'fairway', 'rough', 'bunker', 'water', 'ob'] as const;
export type Probs = Record<(typeof LIES)[number], number>;

/** Unrounded probabilities behind the outcome panel, once the full run has replaced the preview. */
export async function settled(page: Page): Promise<Probs> {
  await expect(page.getByTestId('sim-count')).toHaveAttribute('data-settled', 'true');
  const out = {} as Probs;
  for (const l of LIES) out[l] = Number(await page.getByTestId(`prob-${l}`).getAttribute('data-value'));
  return out;
}
export const total = (p: Probs) => LIES.reduce((a, l) => a + p[l], 0);

/** Reads straight from IndexedDB, to prove what was stored rather than what is shown. */
export const readTable = <T>(page: Page, table: string): Promise<T[]> =>
  page.evaluate(
    (t) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('pinpoint');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction(t).objectStore(t).getAll();
          req.onsuccess = () => {
            open.result.close();
            resolve(req.result as never);
          };
          req.onerror = () => reject(req.error);
        };
      }),
    table,
  ) as Promise<T[]>;

/** Segmented controls hide the radio itself; people press its label, so tests do too. */
export async function choose(page: Page | Locator, name: string | RegExp) {
  const radio = page.getByRole('radio', { name, exact: true });
  await radio.locator('xpath=ancestor::label[1]').click();
  await expect(radio).toBeChecked();
}
