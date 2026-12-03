import { expect, test } from '@playwright/test';
import { challengeUrl, editorOf, expectPassed, setEditor } from './helpers';

// Pyodide (CPython 3.12) is loaded from the jsDelivr CDN: these tests need a network connection.
const ID = 'p9-ex-py-heap-top-k';
const TITLE = 'Python Drill 3: Top-K Heavy Hitters Using heapq';
const SOLUTION = `import heapq
from collections import Counter

def top_k_skus(sku_stream, k: int) -> list[tuple[str, int]]:
    if k <= 0:
        return []
    counts = Counter(sku_stream)
    return heapq.nsmallest(k, counts.items(), key=lambda item: (-item[1], item[0]))
`;

test.describe('Python engine (Pyodide in a Web Worker)', () => {
  test('runs an exercise on Pyodide and grades it', async ({ page }) => {
    await page.goto(challengeUrl(ID));
    const editor = editorOf(page, new RegExp(`^Python editor for ${TITLE}`));
    await setEditor(editor, `${SOLUTION}\nprint("top2:", top_k_skus(["a", "b", "a", "c", "a", "b"], 2))\n`);
    await page.getByRole('button', { name: /^Run$/ }).click();
    await expect(page.getByText("top2: [('a', 3), ('b', 2)]")).toBeVisible({ timeout: 120_000 });

    await setEditor(editor, SOLUTION);
    await page.getByRole('button', { name: /^Check$/ }).click();
    await expectPassed(page, TITLE);
  });

  test('the starter code does not pass', async ({ page }) => {
    await page.goto(challengeUrl(ID));
    await page.getByRole('button', { name: /^Check$/ }).click();
    const out = page.getByRole('region', { name: `Output for ${TITLE}` });
    await expect(out.getByText(/\d+ of \d+ checks passed|Not graded/)).toBeVisible({ timeout: 120_000 });
    await expect(out.getByText('All checks passed')).toHaveCount(0);
  });

  test('an infinite loop is stopped by the timeout and the next run works', async ({ page }) => {
    await page.goto(challengeUrl(ID));
    const editor = editorOf(page, new RegExp(`^Python editor for ${TITLE}`));
    // Warm up Pyodide first so the 10 s budget measures the loop, not the download.
    await setEditor(editor, 'print("warm")');
    await page.getByRole('button', { name: /^Run$/ }).click();
    await expect(page.getByText('warm', { exact: true }).first()).toBeVisible({ timeout: 120_000 });

    await setEditor(editor, 'while True:\n    pass\n');
    await page.getByRole('button', { name: /^Run$/ }).click();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await expect(page.getByText(/Execution stopped after 10 s \(infinite loop\?\)/)).toBeVisible({ timeout: 60_000 });

    await setEditor(editor, 'print("after the loop:", sum(range(10)))');
    await page.getByRole('button', { name: /^Run$/ }).click();
    await expect(page.getByText('after the loop: 45')).toBeVisible({ timeout: 120_000 });
  });
});
