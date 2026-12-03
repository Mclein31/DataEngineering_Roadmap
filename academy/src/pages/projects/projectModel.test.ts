import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Project } from '../../content/types';
import type { ProgressSnapshot, ProjectSubmission } from '../../state';
import {
  autogradePassed,
  buildSetupScript,
  completionGate,
  dataUrlBytes,
  fitWithin,
  isSafeRelativePath,
  languageFor,
  listStarterFiles,
  portfolioItems,
  portfolioMarkdown,
  projectFamilies,
  projectStatus,
  rubricProgress,
  taskKeys,
  techFamily,
  validateRepoUrl,
} from './projectModel';

const project = (over: Partial<Project> = {}): Project => ({
  id: 'demo',
  title: 'Demo project',
  level: 'beginner',
  phase: 2,
  tier: 'local',
  problem: 'p',
  objectives: [],
  requirements: [],
  architecture: 'flowchart LR\nA-->B',
  technologies: ['Python 3.12+', 'PostgreSQL 16+ (PGlite / psql)'],
  starterFiles: {},
  tasks: [{ title: 'Set up', md: '' }, { title: 'Set up', md: '' }, { title: 'Build', md: '' }],
  testing: [],
  expectedOutputs: [],
  rubric: [{ criterion: 'Tests pass', points: 5 }, { criterion: 'README', points: 3 }],
  stretch: [],
  ...over,
});

const sub = (over: Partial<ProjectSubmission> = {}): ProjectSubmission => ({
  projectId: 'demo',
  status: 'in-progress',
  description: '',
  screenshots: [],
  checklist: {},
  technologies: [],
  updatedAt: '2026-12-02T10:00:00.000Z',
  ...over,
});

const snap = (projects: Record<string, ProjectSubmission> = {}, exercises: ProgressSnapshot['exercises'] = {}): ProgressSnapshot =>
  ({ version: 1, lessons: {}, quizzes: [], exercises, drafts: {}, projects, reviews: {}, notes: {}, bookmarks: {}, credentials: {}, studyLog: {}, achievements: {}, settings: { dailyGoalMinutes: 30, theme: 'system', displayName: '', updatedAt: '' } }) as ProgressSnapshot;

describe('validateRepoUrl', () => {
  it('accepts github.com repositories', () => {
    expect(validateRepoUrl('  https://github.com/mc-lein/de-roadmap  ')).toEqual({ ok: true, url: 'https://github.com/mc-lein/de-roadmap' });
    expect(validateRepoUrl('https://github.com/a/b/tree/main/project').ok).toBe(true);
    expect(validateRepoUrl('https://github.com/a/my.repo_1.git').ok).toBe(true);
  });
  it.each([
    '',
    'github.com/a/b',
    'http://github.com/a/b',
    'https://gitlab.com/a/b',
    'https://github.com.evil.com/a/b',
    'https://www.github.com/a/b',
    'https://github.com/a',
    'https://github.com/',
    'https://user:pw@github.com/a/b',
    'https://github.com/-bad-/b',
    'https://github.com/a/..',
    'javascript:alert(1)',
  ])('rejects %j', (v) => expect(validateRepoUrl(v).ok).toBe(false));
});

describe('task and rubric progress', () => {
  it('gives duplicate step titles distinct keys', () => {
    expect(taskKeys(project())).toEqual(['task:Set up', 'task:Set up#2', 'task:Build']);
  });
  it('counts only ticked criteria', () => {
    const r = rubricProgress(project(), sub({ checklist: { 'Tests pass': true, README: false, 'task:Build': true } }));
    expect(r).toMatchObject({ done: 1, total: 2, points: 5, totalPoints: 8 });
  });
});

describe('completionGate', () => {
  const ok = { description: 'A pipeline that loads and checks orders.', repoUrl: 'https://github.com/a/b' };
  const allTicked = { 'Tests pass': true, README: true };

  it('is open only when rubric, repo and description are all satisfied (no autograde)', () => {
    const p = project();
    expect(completionGate(p, snap({ demo: sub({ checklist: allTicked }) }), ok).ok).toBe(true);
    expect(completionGate(p, snap({ demo: sub({ checklist: { 'Tests pass': true } }) }), ok).ok).toBe(false);
    expect(completionGate(p, snap({ demo: sub({ checklist: allTicked }) }), { ...ok, repoUrl: '' }).ok).toBe(false);
    expect(completionGate(p, snap({ demo: sub({ checklist: allTicked }) }), { ...ok, repoUrl: 'https://example.com/a/b' }).ok).toBe(false);
    expect(completionGate(p, snap({ demo: sub({ checklist: allTicked }) }), { ...ok, description: 'short' }).ok).toBe(false);
    expect(completionGate(p, snap(), ok).ok).toBe(false);
  });

  it('requires the autograde when the project has one', () => {
    const p = project({ autograde: { kind: 'sql', id: 'ag-1', title: 't', prompt: '', starter: '', hints: [], solution: '', solutionExplanation: '', difficulty: 'beginner', datasets: [], checks: [] } });
    const ticked = { demo: sub({ checklist: allTicked }) };
    const g = completionGate(p, snap(ticked), ok);
    expect(g.ok).toBe(false);
    expect(g.items[0].key).toBe('autograde');
    expect(g.missing.join(' ')).toMatch(/autograde/i);
    expect(completionGate(p, snap({ demo: sub({ checklist: allTicked, autogradeScore: 0.8 }) }), ok).ok).toBe(false);
    expect(completionGate(p, snap({ demo: sub({ checklist: allTicked, autogradeScore: 1 }) }), ok).ok).toBe(true);
    const solved = { 'ag-1': { exerciseId: 'ag-1', bestScore: 1, attempts: 1, solvedAt: 'x', lastCode: '', kind: 'sql' as const, tags: [], updatedAt: 'x' } };
    expect(autogradePassed(p, snap(ticked, solved))).toBe(true);
    expect(completionGate(p, snap(ticked, solved), ok).ok).toBe(true);
  });

  it('a project with no rubric can never be completed', () => {
    expect(completionGate(project({ rubric: [] }), snap({ demo: sub() }), ok).ok).toBe(false);
  });
});

describe('status', () => {
  it('derives from the saved submission', () => {
    expect(projectStatus(snap(), 'demo')).toBe('not-started');
    expect(projectStatus(snap({ demo: sub({ status: 'submitted' }) }), 'demo')).toBe('submitted');
  });
});

describe('technology families', () => {
  it.each([
    ['Python 3.12+', 'Python'],
    ['PostgreSQL 16+ (PGlite / psql)', 'PostgreSQL'],
    ['PostgreSQL 16', 'PostgreSQL'],
    ['Apache Airflow 3.x (TaskFlow & Assets)', 'Apache Airflow'],
    ['dbt-core & dbt-duckdb', 'dbt-core'],
    ['Docker Compose v2 (Healthchecks & Profiles)', 'Docker Compose'],
    ['Pydantic v2 or dataclasses', 'Pydantic'],
    ['csv / decimal / datetime / pathlib', 'csv'],
    ['SQL (CTEs, Window Functions, Medallion)', 'SQL'],
    ['DuckDB', 'DuckDB'],
  ])('%s -> %s', (a, b) => expect(techFamily(a)).toBe(b));
  it('deduplicates per project', () => {
    expect(projectFamilies(project())).toEqual(['Python', 'PostgreSQL']);
  });
});

describe('starter files', () => {
  it('sorts README first and detects languages', () => {
    const l = listStarterFiles({ 'src/b.py': 'x', 'README.md': '# hi\n', 'a.sql': 'select 1' });
    expect(l.map((f) => f.path)).toEqual(['README.md', 'a.sql', 'src/b.py']);
    expect(l[0].lines).toBe(1);
    expect(languageFor('Dockerfile')).toBe('dockerfile');
    expect(languageFor('x/y/test_a.py')).toBe('python');
    expect(languageFor('docker-compose.yml')).toBe('yaml');
    expect(languageFor('LICENSE')).toBe('text');
  });
  it('only accepts safe relative paths', () => {
    expect(isSafeRelativePath('a/b.txt')).toBe(true);
    for (const bad of ['', '/etc/passwd', '../x', 'a/../b', 'a//b', './a', 'a\\b']) expect(isSafeRelativePath(bad)).toBe(false);
  });
});

describe('buildSetupScript', () => {
  const files = {
    'README.md': '# Title\nwith `ticks`, $HOME, $(date) and \'quotes\'\n',
    'src/main.py': 'print("hi")\n\nEOF\nACADEMY_EOF\n',
    'tests/test it.py': 'no trailing newline',
    '../escape.txt': 'must be dropped',
  };

  it('drops unsafe paths and picks a heredoc tag that never appears in the content', () => {
    const s = buildSetupScript('my-proj', 'My "proj"', files);
    expect(s).not.toContain('escape.txt');
    expect(s).toContain("<<'ACADEMY_EOF_1'");
    expect(s).toContain('Created ./$DIR with 3 files.');
  });

  it('recreates the folder byte for byte when run with sh', () => {
    const work = mkdtempSync(join(tmpdir(), 'academy-script-'));
    try {
      const script = join(work, 'setup.sh');
      writeFileSync(script, buildSetupScript('my-proj', 'My proj', files));
      execFileSync('sh', [script], { cwd: work });
      const root = join(work, 'my-proj');
      expect(readFileSync(join(root, 'README.md'), 'utf8')).toBe(files['README.md']);
      expect(readFileSync(join(root, 'src/main.py'), 'utf8')).toBe(files['src/main.py']);
      expect(readFileSync(join(root, 'tests/test it.py'), 'utf8')).toBe('no trailing newline\n');
      expect(readdirSync(work).sort()).toEqual(['my-proj', 'setup.sh']);
      expect(() => execFileSync('sh', [script], { cwd: work, stdio: 'pipe' })).toThrow(); // refuses to overwrite
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});

describe('portfolio', () => {
  const p1 = project({ id: 'a', title: 'Alpha *one*' });
  const p2 = project({ id: 'b', title: 'Beta', level: 'intermediate', phase: 4 });
  const p3 = project({ id: 'c', title: 'Gamma' });
  const s = snap({
    a: sub({ projectId: 'a', status: 'submitted', description: 'Alpha desc', technologies: ['Python', 'dbt'], repoUrl: 'https://github.com/x/alpha', updatedAt: '2026-12-01T00:00:00.000Z' }),
    b: sub({ projectId: 'b', status: 'completed', description: 'Beta desc', technologies: [], updatedAt: '2026-11-01T00:00:00.000Z' }),
    c: sub({ projectId: 'c', status: 'in-progress' }),
  });
  it('lists completed first, then submitted, and skips in-progress', () => {
    expect(portfolioItems(s, [p1, p2, p3]).map((i) => i.project.id)).toEqual(['b', 'a']);
  });
  it('renders README-ready Markdown', () => {
    const md = portfolioMarkdown(portfolioItems(s, [p1, p2, p3]), 'Projects');
    expect(md).toContain('## Projects');
    expect(md).toContain('### Alpha \\*one\\*');
    expect(md).toContain('*Intermediate · Phase 4 · Completed*');
    expect(md).toContain('**Stack:** `Python`, `dbt`');
    expect(md).toContain('[x/alpha](https://github.com/x/alpha)');
    expect(md).not.toContain('Gamma');
    expect(portfolioMarkdown([])).toBe('');
  });
});

describe('image helpers', () => {
  it('measures data URL payloads', () => {
    expect(dataUrlBytes('data:image/jpeg;base64,QUJD')).toBe(3);
    expect(dataUrlBytes('data:image/jpeg;base64,QUI=')).toBe(2);
  });
  it('fits within the longest edge without upscaling', () => {
    expect(fitWithin(4000, 2000, 1280)).toEqual({ width: 1280, height: 640 });
    expect(fitWithin(800, 600, 1280)).toEqual({ width: 800, height: 600 });
  });
});
