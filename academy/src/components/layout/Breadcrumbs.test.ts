import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRACTICE_TOOLS, crumbsFor } from './Breadcrumbs';

const PAGES: Record<string, string> = {
  sql: 'SqlPlayground',
  python: 'PythonPlayground',
  cli: 'CliPlayground',
  pipelines: 'PipelinesPlayground',
  challenges: 'ChallengesPage',
};

describe('practice breadcrumbs', () => {
  it.each(Object.entries(PAGES))('/practice/%s uses the page title', (route, file) => {
    const src = readFileSync(resolve(process.cwd(), 'src/pages/practice', `${file}.tsx`), 'utf8');
    const title = /<PageHeader[^>]*?\btitle="([^"]+)"/s.exec(src)?.[1];
    expect(title).toBeTruthy();
    expect(PRACTICE_TOOLS[route]).toBe(title);
    expect(crumbsFor(`/practice/${route}`, null).at(-1)?.label).toBe(title);
  });
});
