import { expect, test } from '@playwright/test';

const LESSON = '#/learn/p3-sql-databases/p3-m2-sql-fundamentals/p3-select-where';

test('after one online visit the dashboard and a visited lesson load offline', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeVisible();
  // Wait for the service worker to install and take control, then visit the lesson so its code is cached.
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.ready;
    return !!reg.active;
  });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.goto(LESSON);
  await expect(page.getByRole('heading', { level: 1, name: 'SELECT, WHERE and the logical order of a query' })).toBeVisible();
  await page.goto('/#/');
  await page.waitForLoadState('networkidle');

  await context.setOffline(true);
  await page.goto('/');
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Data Engineering Academy, dashboard/ })).toBeVisible();

  await page.goto(LESSON);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'SELECT, WHERE and the logical order of a query' })).toBeVisible();
  await context.setOffline(false);
});
