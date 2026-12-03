import { expect, test } from './fixtures';
import { lessonById, lessonUrl } from './registry';

// The lesson route and its heading come from the content registry by id (see registry.ts).
const LESSON_ID = 'p3-select-where';
const LESSON = lessonUrl(LESSON_ID);
const LESSON_TITLE = lessonById(LESSON_ID).lesson.title;

// The service worker is the thing under test here (the config blocks it for the other specs).
test.use({ serviceWorkers: 'allow' });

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
  await expect(page.getByRole('heading', { level: 1, name: LESSON_TITLE })).toBeVisible();
  await page.goto('/#/');
  await page.waitForLoadState('networkidle');

  await context.setOffline(true);
  await page.goto('/');
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Data Engineering Academy, dashboard/ })).toBeVisible();

  await page.goto(LESSON);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: LESSON_TITLE })).toBeVisible();
  await context.setOffline(false);
});
