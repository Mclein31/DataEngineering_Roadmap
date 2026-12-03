import { expect, test } from '@playwright/test';
import { assertNoExternalRequests, installNetworkGuard } from './network';

// Proves the guard that fixtures.ts puts around every other spec: CDN files come from disk, everything else that
// leaves localhost is aborted and reported, and the check that fails a test really fails.
test.describe('network guard', () => {
  test('serves the pinned CDN files locally and aborts and reports any other external request', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL });
    const report = await installNetworkGuard(context);
    const page = await context.newPage();
    await page.goto('/');

    const probe = (url: string) =>
      page.evaluate(async (u) => {
        try {
          const res = await fetch(u);
          return { ok: res.ok, status: res.status, bytes: (await res.arrayBuffer()).byteLength };
        } catch (err) {
          return { error: String(err) };
        }
      }, url);

    const lock = await probe('https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide-lock.json');
    expect(lock).toMatchObject({ ok: true, status: 200 });
    const wasm = await probe('https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide.asm.wasm');
    expect(wasm).toMatchObject({ ok: true, status: 200 });
    const mermaid = await probe('https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs');
    expect(mermaid).toMatchObject({ ok: true, status: 200 });
    expect(report.served).toHaveLength(3);
    expect(report.aborted).toEqual([]);

    const external = await probe('https://example.com/data.json');
    expect(external).toHaveProperty('error');
    const otherCdn = await probe('https://cdn.jsdelivr.net/npm/left-pad@1.3.0/index.js');
    expect(otherCdn).toHaveProperty('error');
    expect(report.aborted).toEqual(['GET https://example.com/data.json', 'GET https://cdn.jsdelivr.net/npm/left-pad@1.3.0/index.js']);
    expect(() => assertNoExternalRequests(report)).toThrow(/example\.com\/data\.json/);

    await context.close();
  });
});
