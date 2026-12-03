/**
 * Pure project logic: status, completion gate, GitHub URL validation, technology families,
 * starter-file helpers, setup-script and portfolio Markdown generation.
 * Nothing here touches the DOM, so it is unit-tested directly.
 */
import type { Difficulty, Project } from '../../content/types';
import type { ProgressSnapshot, ProjectSubmission } from '../../state';

/* ---------------- status ---------------- */

export type ProjectStatus = 'not-started' | 'in-progress' | 'submitted' | 'completed';

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  'not-started': 'Not started',
  'in-progress': 'In progress',
  submitted: 'Submitted',
  completed: 'Completed',
};

export const LEVEL_LABEL: Record<Difficulty, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

export const LEVELS: Difficulty[] = ['beginner', 'intermediate', 'advanced'];

export function submissionOf(s: ProgressSnapshot, projectId: string): ProjectSubmission | undefined {
  return s.projects[projectId];
}

export function projectStatus(s: ProgressSnapshot, projectId: string): ProjectStatus {
  return s.projects[projectId]?.status ?? 'not-started';
}

/* ---------------- task and rubric progress ---------------- */

/** Stable keys for the step checklist; stored in the submission's `checklist` next to the rubric criteria. */
export function taskKeys(project: Pick<Project, 'tasks'>): string[] {
  const seen = new Map<string, number>();
  return project.tasks.map((t) => {
    const n = seen.get(t.title) ?? 0;
    seen.set(t.title, n + 1);
    return n === 0 ? `task:${t.title}` : `task:${t.title}#${n + 1}`;
  });
}

export interface Ratio {
  done: number;
  total: number;
}

export function taskProgress(project: Project, sub?: ProjectSubmission): Ratio {
  const keys = taskKeys(project);
  return { done: keys.filter((k) => sub?.checklist[k]).length, total: keys.length };
}

export function rubricProgress(project: Project, sub?: ProjectSubmission): Ratio & { points: number; totalPoints: number } {
  const done = project.rubric.filter((r) => sub?.checklist[r.criterion]);
  return {
    done: done.length,
    total: project.rubric.length,
    points: done.reduce((a, r) => a + r.points, 0),
    totalPoints: project.rubric.reduce((a, r) => a + r.points, 0),
  };
}

/** The autograde counts as passed when its last saved score is perfect or the exercise has ever been solved. */
export function autogradePassed(project: Project, s: ProgressSnapshot): boolean {
  if (!project.autograde) return true;
  const sub = s.projects[project.id];
  return (sub?.autogradeScore ?? 0) >= 1 || !!s.exercises[project.autograde.id]?.solvedAt;
}

/* ---------------- GitHub URL ---------------- */

export type RepoCheck = { ok: true; url: string } | { ok: false; message: string };

/** Accepts only https://github.com/<owner>/<repo>[/…]; returns the trimmed URL. */
export function validateRepoUrl(raw: string): RepoCheck {
  const value = raw.trim();
  if (!value) return { ok: false, message: 'Add the URL of your GitHub repository.' };
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return { ok: false, message: 'This is not a URL. Use the form https://github.com/your-name/your-repo.' };
  }
  if (u.protocol !== 'https:') return { ok: false, message: 'The URL must start with https://.' };
  if (u.hostname !== 'github.com') return { ok: false, message: 'Only github.com repositories are accepted (https://github.com/owner/repo).' };
  if (u.username || u.password) return { ok: false, message: 'Remove the credentials from the URL.' };
  const [owner, repo] = u.pathname.split('/').filter(Boolean);
  if (!owner || !repo) return { ok: false, message: 'Include the owner and the repository: https://github.com/owner/repo.' };
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner) || !/^[\w.-]{1,100}$/.test(repo) || repo === '.' || repo === '..') {
    return { ok: false, message: 'The owner or repository name contains characters GitHub does not allow.' };
  }
  return { ok: true, url: value };
}

/* ---------------- completion gate ---------------- */

export interface GateItem {
  key: 'description' | 'repo' | 'rubric' | 'autograde';
  label: string;
  met: boolean;
  /** What to do when not met. */
  fix: string;
}

export interface Gate {
  ok: boolean;
  items: GateItem[];
  missing: string[];
}

/**
 * A project may only be marked completed when the autograde passed (if the project has one), every rubric
 * criterion is self-checked, and a valid GitHub repository URL is given. A short description is also required
 * because the portfolio shows it.
 */
export function completionGate(project: Project, s: ProgressSnapshot, draft: { description: string; repoUrl: string }): Gate {
  const sub = s.projects[project.id];
  const rubric = rubricProgress(project, sub);
  const repo = validateRepoUrl(draft.repoUrl);
  const items: GateItem[] = [];
  if (project.autograde) {
    const met = autogradePassed(project, s);
    items.push({
      key: 'autograde',
      label: 'Autograde passed',
      met,
      fix: 'Run the autograde on the Verify tab until every check passes.',
    });
  }
  items.push({
    key: 'rubric',
    label: `Rubric self-assessment (${rubric.done}/${rubric.total})`,
    met: rubric.total > 0 ? rubric.done === rubric.total : false,
    fix: rubric.total === 0 ? 'This project has no rubric to self-assess.' : `Tick the ${rubric.total - rubric.done} remaining rubric criteria once you can show each one in your repository.`,
  });
  items.push({
    key: 'repo',
    label: 'GitHub repository URL',
    met: repo.ok,
    fix: repo.ok ? '' : repo.message,
  });
  items.push({
    key: 'description',
    label: 'Short description',
    met: draft.description.trim().length >= 20,
    fix: 'Write at least a couple of sentences about what you built (20 characters or more).',
  });
  const missing = items.filter((i) => !i.met).map((i) => i.fix);
  return { ok: missing.length === 0, items, missing };
}

/* ---------------- technologies ---------------- */

/**
 * Collapses "PostgreSQL 16+ (PGlite / psql)" and "PostgreSQL 16" into one family: "PostgreSQL".
 * Parentheses, version tails and "A & B" / "A / B" lists are cut at the first element.
 */
export function techFamily(tech: string): string {
  let t = tech.replace(/\([^)]*\)/g, ' ');
  t = (t.split(/\s+(?:&|\/|or)\s+|,|\//)[0] ?? t).trim();
  t = t.replace(/\s+v?\d[\w.+x-]*$/i, '').replace(/\s+v\d+\b/gi, '');
  t = t.replace(/\s+/g, ' ').trim();
  return t || tech.trim();
}

export function projectFamilies(p: Pick<Project, 'technologies'>): string[] {
  return [...new Set(p.technologies.map(techFamily))];
}

/* ---------------- starter files ---------------- */

const EXT_LANG: Record<string, string> = {
  py: 'python',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  json: 'json',
  ndjson: 'json',
  yml: 'yaml',
  yaml: 'yaml',
  ts: 'typescript',
  js: 'javascript',
  toml: 'toml',
  md: 'text',
  csv: 'csv',
  txt: 'text',
  tf: 'hcl',
  ini: 'ini',
  cfg: 'ini',
};

export function languageFor(path: string): string {
  const base = path.split('/').pop() ?? path;
  if (/^dockerfile/i.test(base)) return 'dockerfile';
  if (/^makefile$/i.test(base)) return 'bash';
  const ext = base.includes('.') ? base.split('.').pop()!.toLowerCase() : '';
  return EXT_LANG[ext] ?? 'text';
}

export interface StarterFile {
  path: string;
  dir: string;
  name: string;
  content: string;
  lines: number;
}

/** Files sorted README first, then by folder, then by name. */
export function listStarterFiles(files: Record<string, string>): StarterFile[] {
  const out = Object.entries(files).map(([path, content]) => {
    const i = path.lastIndexOf('/');
    return { path, dir: i < 0 ? '' : path.slice(0, i), name: i < 0 ? path : path.slice(i + 1), content, lines: content === '' ? 0 : content.replace(/\n$/, '').split('\n').length };
  });
  const rank = (f: StarterFile) => (/^readme/i.test(f.name) && f.dir === '' ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || a.dir.localeCompare(b.dir) || a.name.localeCompare(b.name));
}

export function isSafeRelativePath(path: string): boolean {
  if (!path || path.startsWith('/') || path.includes('\\') || path.includes('\0')) return false;
  return path.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}

const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/**
 * One POSIX shell script that recreates the starter folder: `sh setup-<id>.sh` creates ./<id>/ with every file.
 * Content is written through quoted here-documents, so nothing in a file is expanded or executed.
 */
export function buildSetupScript(projectId: string, title: string, files: Record<string, string>): string {
  const entries = Object.entries(files).filter(([p]) => isSafeRelativePath(p));
  const dir = projectId.replace(/[^\w.-]/g, '-');
  const everything = entries.map(([, c]) => c).join('\n');
  let tag = 'ACADEMY_EOF';
  for (let n = 1; new RegExp(`^${tag}$`, 'm').test(everything); n++) tag = `ACADEMY_EOF_${n}`;
  const lines: string[] = [
    '#!/bin/sh',
    `# Data Engineering Academy: starter files for "${title.replace(/[\r\n]+/g, ' ')}".`,
    `# Usage: sh setup-${dir}.sh   (creates ./${dir}/ in the current directory)`,
    'set -eu',
    '',
    `DIR=${shq(dir)}`,
    'if [ -e "$DIR" ]; then',
    '  echo "Refusing to overwrite: ./$DIR already exists. Move it or run this script elsewhere." >&2',
    '  exit 1',
    'fi',
    'mkdir -p "$DIR"',
    '',
  ];
  for (const [path, content] of entries) {
    const slash = path.lastIndexOf('/');
    if (slash > 0) lines.push(`mkdir -p "$DIR"/${shq(path.slice(0, slash))}`);
    lines.push(`cat > "$DIR"/${shq(path)} <<'${tag}'`);
    lines.push(content.endsWith('\n') ? content.slice(0, -1) : content);
    lines.push(tag);
    lines.push('');
  }
  lines.push(`echo "Created ./$DIR with ${entries.length} file${entries.length === 1 ? '' : 's'}."`, '');
  return lines.join('\n');
}

/* ---------------- portfolio ---------------- */

export interface PortfolioItem {
  project: Project;
  sub: ProjectSubmission;
}

export function portfolioItems(s: ProgressSnapshot, projects: Project[]): PortfolioItem[] {
  const order = { completed: 0, submitted: 1, 'in-progress': 2 } as const;
  return projects
    .map((project) => ({ project, sub: s.projects[project.id] }))
    .filter((x): x is PortfolioItem => !!x.sub && (x.sub.status === 'completed' || x.sub.status === 'submitted'))
    .sort((a, b) => order[a.sub.status] - order[b.sub.status] || b.sub.updatedAt.localeCompare(a.sub.updatedAt));
}

const mdEscape = (t: string) => t.replace(/([\\`*_[\]<>])/g, '\\$1');

/** README-ready portfolio section. Screenshots are kept in the Academy (they would bloat a README). */
export function portfolioMarkdown(items: PortfolioItem[], heading = 'Data Engineering Projects'): string {
  if (items.length === 0) return '';
  const out: string[] = [`## ${mdEscape(heading)}`, ''];
  for (const { project, sub } of items) {
    out.push(`### ${mdEscape(project.title)}`, '');
    out.push(`*${LEVEL_LABEL[project.level]} · Phase ${project.phase} · ${STATUS_LABEL[sub.status]}*`, '');
    if (sub.description.trim()) out.push(sub.description.trim().replace(/\r\n/g, '\n'), '');
    const techs = sub.technologies.length ? sub.technologies : project.technologies;
    if (techs.length) out.push(`**Stack:** ${techs.map((t) => `\`${t.replace(/`/g, "'")}\``).join(', ')}`, '');
    if (sub.repoUrl) out.push(`**Repository:** [${sub.repoUrl.replace(/^https:\/\/github\.com\//, '')}](${sub.repoUrl})`, '');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

/* ---------------- datasets ---------------- */

/** Where the SQL workbench opens with a dataset loaded. Kept in one place so it can follow the Practice routes. */
export const sqlPlaygroundPath = (dataset: string) => `/practice/sql?dataset=${encodeURIComponent(dataset)}`;

export const DATASET_TABLES: Record<string, string> = {
  ecommerce: 'customers, products, orders, order_items, payments',
  banking: 'branches, accounts, transactions',
  inventory: 'warehouses, suppliers, items, stock_levels, stock_movements',
  employees: 'departments, employees, salary_history',
  analytics: 'users, events, subscriptions',
  sales: 'regions, sales_reps, deals, monthly_targets',
  logistics: 'depots, vehicles, drivers, shipments, routes, route_stops',
};

/* ---------------- images ---------------- */

export const MAX_SCREENSHOTS = 4;
export const MAX_SCREENSHOT_BYTES = 500 * 1024;
export const MAX_SCREENSHOT_EDGE = 1280;

/** Decoded size of a base64 data URL in bytes. */
export function dataUrlBytes(url: string): number {
  const i = url.indexOf(',');
  const b64 = i < 0 ? '' : url.slice(i + 1);
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

/** Largest dimensions within `maxEdge` that keep the aspect ratio (never upscales). */
export function fitWithin(w: number, h: number, maxEdge: number): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}
