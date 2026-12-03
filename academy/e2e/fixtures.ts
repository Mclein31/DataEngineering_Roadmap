import { test as base, expect } from '@playwright/test';
import { assertNoExternalRequests, installNetworkGuard } from './network';

/**
 * `test` for every spec: each browser context gets the network guard (see network.ts), and a test fails when a
 * request left localhost or a Pyodide/Mermaid file could not be served from disk.
 */
export const test = base.extend<{ networkGuard: void }>({
  networkGuard: [
    async ({ context }, use) => {
      const report = await installNetworkGuard(context);
      await use();
      assertNoExternalRequests(report);
    },
    { auto: true },
  ],
});

export { expect };
