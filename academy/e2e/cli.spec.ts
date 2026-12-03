import { expect, test } from './fixtures';
import { challengeUrl, escapeRegExp, expectPassed } from './helpers';
import { exerciseById } from './registry';

// The exercise is found by id; its title comes from the content registry, so renaming it cannot break the test.
const ID = 'p1-m3-l1-ex2';
const TITLE = exerciseById(ID, 'cli').title;

test.describe('CLI engine (simulated shell)', () => {
  test('runs commands and grades the session', async ({ page }) => {
    await page.goto(challengeUrl(ID));
    const term = page.getByRole('textbox', { name: new RegExp(`^Terminal for ${escapeRegExp(TITLE)} command line`) });
    await expect(term).toBeVisible();

    await page.getByRole('button', { name: /^Check$/ }).click();
    const out = page.getByRole('region', { name: `Output for ${TITLE}` });
    await expect(out.getByText(/\d+ of \d+ checks passed/)).toBeVisible();
    await expect(out.getByText('All checks passed')).toHaveCount(0);

    await term.click();
    for (const line of ['chmod 750 run_etl.sh', 'chmod 644 schema.md', 'chmod 600 .env', 'ls -la']) {
      await page.keyboard.type(line);
      await page.keyboard.press('Enter');
    }
    await expect(page.getByRole('log', { name: new RegExp(`^Terminal for ${escapeRegExp(TITLE)} output`) })).toContainText('-rwxr-x---');
    await page.getByRole('button', { name: /^Check$/ }).click();
    await expectPassed(page, TITLE);
  });
});
