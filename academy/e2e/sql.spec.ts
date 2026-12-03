import { expect, test } from './fixtures';
import { benchOf, cell, editorOf, escapeRegExp, expectPassed, setEditor } from './helpers';
import { exerciseTitle, lessonUrl } from './registry';

// Lesson and exercises are found by id; routes and titles come from the content registry (e2e/registry.ts), so renaming
// a lesson or an exercise cannot break a test, and a removed id fails with a message that names it.
const LESSON = lessonUrl('p3-select-where');
const FILTER_STATUS_IN = 'p3-ex-filter-status-in';
const PRECEDENCE_BUG = 'p3-ex-precedence-bug';
const PRICE_BAND = 'p3-ex-price-band-active';
const ILIKE_TICKETS = 'p3-ex-ilike-tickets';
const PLAYGROUND = '#/practice/sql';
const playgroundEditor = (page: import('@playwright/test').Page) => editorOf(page, /^SQL playground editor/);
const run = (page: import('@playwright/test').Page) => page.getByRole('button', { name: /^Run$/ }).click();

test.describe('SQL engine (PGlite in a Web Worker)', () => {
  test('runs and grades a query in a lesson exercise', async ({ page }) => {
    await page.goto(LESSON);
    const title = exerciseTitle(ILIKE_TICKETS);
    const editor = editorOf(page, new RegExp(`^SQL editor for ${escapeRegExp(title)}`));
    await editor.scrollIntoViewIfNeeded();
    // The starter (LIKE, case-sensitive) must not pass.
    const workbench = benchOf(page, title);
    await setEditor(editor, "SELECT ticket_id, subject\nFROM support_tickets\nWHERE subject ILIKE '%refund%';");
    await workbench.getByRole('button', { name: /^Run$/ }).click();
    await expect(workbench.getByRole('region', { name: /^Result of statement 1/ })).toBeVisible({ timeout: 60_000 });
    await workbench.getByRole('button', { name: /^Check$/ }).click();
    await expectPassed(page, title);
  });

  test('runs a query in the playground', async ({ page }) => {
    await page.goto(PLAYGROUND);
    await setEditor(playgroundEditor(page), 'SELECT 6 * 7 AS answer;');
    await run(page);
    await expect(cell(page, '42')).toBeVisible();
  });

  test('a runaway query hits the 10 s timeout, the worker restarts and the next query works', async ({ page }) => {
    await page.goto(PLAYGROUND);
    await setEditor(playgroundEditor(page), 'SELECT pg_sleep(120);');
    await run(page);
    await expect(page.getByText('Running your query.')).toBeVisible();
    const alert = page.getByRole('alert').filter({ hasText: 'Query cancelled after 10 s' });
    await expect(alert).toBeVisible({ timeout: 40_000 });
    await expect(alert).toContainText('PostgreSQL was restarted');

    await setEditor(playgroundEditor(page), 'SELECT 1 + 1 AS two;');
    await run(page);
    await expect(cell(page, '2')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('alert').filter({ hasText: 'Query cancelled' })).toHaveCount(0);
  });

  test('a runaway cross join also ends in the timeout or a clean error and the engine recovers', async ({ page }) => {
    await page.goto(PLAYGROUND);
    await setEditor(
      playgroundEditor(page),
      'SELECT count(*) FROM generate_series(1, 100000) a, generate_series(1, 100000) b, generate_series(1, 100000) c;',
    );
    await run(page);
    await expect(page.getByRole('alert').first()).toBeVisible({ timeout: 60_000 });
    await setEditor(playgroundEditor(page), 'SELECT 5 AS five;');
    await run(page);
    await expect(cell(page, '5')).toBeVisible({ timeout: 60_000 });
  });

  test('opening a 4th SQL session closes the least recently used one and shows the notice', async ({ page }) => {
    await page.goto(LESSON);
    const titles = [FILTER_STATUS_IN, PRECEDENCE_BUG, PRICE_BAND, ILIKE_TICKETS].map(exerciseTitle);
    const runIn = async (title: string, sql: string) => {
      const editor = editorOf(page, new RegExp(`^SQL editor for ${escapeRegExp(title)}`));
      await editor.scrollIntoViewIfNeeded();
      await setEditor(editor, sql);
      const bench = benchOf(page, title);
      await bench.getByRole('button', { name: /^Run$/ }).click();
      return page.getByRole('region', { name: `Output for ${title}` });
    };
    for (const [i, t] of titles.entries()) {
      const out = await runIn(t, `SELECT ${i + 101} AS n;`);
      await expect(out.getByRole('cell', { name: String(i + 101), exact: true })).toBeVisible({ timeout: 60_000 });
    }
    // The first session was evicted when the fourth opened: running in it again re-creates it, with a notice.
    const out = await runIn(titles[0], 'SELECT 99 AS n;');
    await out.getByRole('tab', { name: '1 · NOTICE' }).click();
    await expect(out.getByText(/closed to save memory \(at most 3 are kept open at once\)/)).toBeVisible({ timeout: 60_000 });
    await out.getByRole('tab', { name: '2 · SELECT' }).click();
    await expect(out.getByRole('cell', { name: '99', exact: true })).toBeVisible();
  });

  test('the playground keeps a created table across a reload (IndexedDB)', async ({ page }) => {
    await page.goto(PLAYGROUND);
    await setEditor(
      playgroundEditor(page),
      'CREATE TABLE kept_rows (n int);\nINSERT INTO kept_rows VALUES (7), (8);\nSELECT count(*) AS total FROM kept_rows;',
    );
    await run(page);
    await expect(cell(page, '2')).toBeVisible({ timeout: 60_000 });
    // Give IndexedDB a moment to flush, then reload the whole page.
    await page.waitForTimeout(1000);
    await page.reload();
    await setEditor(playgroundEditor(page), 'SELECT sum(n) AS total FROM kept_rows;');
    await run(page);
    await expect(cell(page, '15')).toBeVisible({ timeout: 60_000 });
  });
});
