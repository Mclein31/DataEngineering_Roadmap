import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests for the worker layer (SQL, Python, CLI engines, offline). They run against the production build
 * served by `vite preview`, in Chromium only. `npm run test:e2e` builds first (the webServer command does it).
 *
 * The tests do not need the internet. The app asks cdn.jsdelivr.net for Pyodide and Mermaid; e2e/network.ts answers
 * those requests from local files (node_modules/pyodide, .pyodide-cache) and aborts and reports every other request
 * that leaves localhost, and the browser itself cannot resolve any host except 127.0.0.1 (launch arg below), which
 * also covers requests the page does not route (service worker, workers). The first run may need a one-time
 * download of a missing file into .pyodide-cache; `npm run validate:pyodide` fills that folder.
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
    // Without a service worker every request of the page is visible to the network guard (e2e/network.ts).
    // offline.spec.ts turns it back on: the service worker is what it tests.
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Every host except localhost fails to resolve: nothing can reach the internet, whatever the page does.
        launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'] },
      },
    },
  ],
  webServer: {
    command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
    stdout: 'ignore',
    stderr: 'ignore',
  },
});
