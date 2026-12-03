import { expect, type Locator, type Page } from '@playwright/test';

/** Escape a string for use inside a RegExp (exercise titles contain `.`, `(`, `?` ...). */
export const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Replace the whole content of a CodeMirror editor (a contenteditable textbox). */
export async function setEditor(editor: Locator, text: string) {
  await editor.click();
  await editor.press('ControlOrMeta+a');
  await editor.press('Delete');
  await editor.page().keyboard.insertText(text);
}

/** The editor of an exercise workbench or playground, found by its aria-label prefix. */
export function editorOf(page: Page, name: string | RegExp): Locator {
  return page.getByRole('textbox', { name });
}

/** Hash-router URL of an exercise on its own page. */
export const challengeUrl = (id: string) => `#/practice/challenges/${id}`;

export async function runQuery(page: Page) {
  await page.getByRole('button', { name: /^Run$/ }).click();
}

/** Wait until the Checks tab of an exercise reports a full score. */
export async function expectPassed(page: Page, exerciseTitle: string) {
  const out = page.getByRole('region', { name: `Output for ${exerciseTitle}` });
  await expect(out.getByText('All checks passed')).toBeVisible({ timeout: 60_000 });
}

/** The playground / exercise result grid cell with this exact text. */
export const cell = (page: Page, text: string) => page.getByRole('cell', { name: text, exact: true }).first();

/** The workbench of one lesson exercise (a labelled region that holds the editor, the buttons and the output). */
export const benchOf = (page: Page, title: string): Locator => page.getByRole('region', { name: `Exercise: ${title}`, exact: true });
