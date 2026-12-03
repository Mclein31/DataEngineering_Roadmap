import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests for the worker layer (SQL, Python, CLI engines, offline). They run against the production build
 * served by `vite preview`, in Chromium only. `npm run test:e2e` builds first (the webServer command does it).
 * Python tests load Pyodide from the jsDelivr CDN, so they need a network connection.
 */
const PORT = 4173;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: true,
  workers: 2,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    trace: 'retain-on-failure',
    viewport: { width: 1280, height: 900 },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
    stdout: 'ignore',
    stderr: 'ignore',
  },
});
