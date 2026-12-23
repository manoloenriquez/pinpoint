import { defineConfig, devices } from '@playwright/test';

const PORT = 4310;

/** Runs against a production build, so the service worker and hashed bundles are the ones that ship. */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', contextOptions: { reducedMotion: 'reduce' } },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    // Chromium with a phone's viewport, touch and pixel ratio.
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: { command: `pnpm build && pnpm exec next start -p ${PORT}`, url: `http://localhost:${PORT}`, timeout: 180_000, reuseExistingServer: !process.env.CI },
});
