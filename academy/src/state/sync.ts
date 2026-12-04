/**
 * Import / export, merge and optional sync-file support for the progress snapshot.
 * Everything arriving from outside (a JSON file, the sync file) is untrusted: it is
 * validated and rebuilt field by field by `sanitizeSnapshot` before it is merged.
 */
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval';
import type {
  Achievement, CredentialStatus, ExerciseRecord, LessonRecord, ProgressSnapshot, ProjectSubmission,
  QuestionResult, QuizAttempt, ReviewCard,
} from './types';

export const EXPORT_FORMAT = 'data-engineering-academy-progress';
export const SNAPSHOT_VERSION = 1 as const;

const LIMITS = {
  json: 60 * 1024 * 1024,
  records: 20000,
  quizzes: 20000,
  results: 500,
  code: 200_000,
  note: 500_000,
  shot: 700_000,
  shots: 12,
  days: 5000,
};

export function emptySnapshot(nowIso: string): ProgressSnapshot {
  return {
    version: 1, lessons: {}, quizzes: [], exercises: {}, drafts: {}, projects: {}, reviews: {}, notes: {},
    bookmarks: {}, credentials: {}, studyLog: {}, achievements: {},
    settings: { dailyGoalMinutes: 30, theme: 'system', displayName: '', updatedAt: nowIso },
  };
}

/* ------------------------------------------------------------------ */
/* Validation                                                           */
/* ------------------------------------------------------------------ */

type Obj = Record<string, unknown>;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length <= max ? v : undefined);
const num = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;
const iso = (v: unknown): string | undefined => (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : undefined);
const strArr = (v: unknown, maxItems: number, maxLen: number): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= maxLen).slice(0, maxItems) : [];
const ts = (v: string | undefined): number => (v ? Date.parse(v) || 0 : 0);

interface Skips { n: number }

function cleanMap<T>(raw: unknown, skips: Skips, fn: (key: string, v: Obj) => T | undefined): Record<string, T> {
  const out: Record<string, T> = {};
  if (!isObj(raw)) return out;
  let count = 0;
  for (const key of Object.keys(raw)) {
    if (UNSAFE_KEYS.has(key) || key.length === 0 || key.length > 200) { skips.n++; continue; }
    if (count >= LIMITS.records) { skips.n++; continue; }
    const v = raw[key];
    const clean = isObj(v) ? fn(key, v) : undefined;
    if (clean === undefined) { skips.n++; continue; }
    out[key] = clean;
    count++;
  }
  return out;
}

function cleanResult(v: unknown): QuestionResult | undefined {
  if (!isObj(v)) return undefined;
  const questionId = str(v.questionId, 200);
  const score = num(v.score, 0, 1);
  if (!questionId || score === undefined || typeof v.correct !== 'boolean') return undefined;
  return { questionId, correct: v.correct, score, tags: strArr(v.tags, 20, 80) };
}

/** Rebuilds a snapshot from untrusted data. Throws on a wrong shape/version; drops bad records. */
export function sanitizeSnapshot(raw: unknown, nowIso: string): { snapshot: ProgressSnapshot; skipped: number } {
  if (!isObj(raw)) throw new Error('This is not a progress file: expected a JSON object.');
  if (raw.version !== SNAPSHOT_VERSION) {
    throw new Error(`Unsupported progress version ${String(raw.version)}; this app reads version ${SNAPSHOT_VERSION}.`);
  }
  const skips: Skips = { n: 0 };
  const out = emptySnapshot(nowIso);

  out.lessons = cleanMap<LessonRecord>(raw.lessons, skips, (k, v) => {
    const updatedAt = iso(v.updatedAt);
    if (!updatedAt) return undefined;
    return { lessonId: k, visitedAt: iso(v.visitedAt), completedAt: iso(v.completedAt), updatedAt };
  });
  for (const r of Object.values(out.lessons)) {
    if (r.visitedAt === undefined) delete r.visitedAt;
    if (r.completedAt === undefined) delete r.completedAt;
  }

  if (Array.isArray(raw.quizzes)) {
    for (const q of raw.quizzes.slice(0, LIMITS.quizzes)) {
      if (!isObj(q)) { skips.n++; continue; }
      const scopeId = str(q.scopeId, 200), at = iso(q.at), score = num(q.score, 0, 1);
      if (!scopeId || !at || score === undefined || !Array.isArray(q.results)) { skips.n++; continue; }
      const results = q.results.slice(0, LIMITS.results).map(cleanResult).filter((x): x is QuestionResult => !!x);
      out.quizzes.push({ scopeId, at, score, results });
    }
    if (raw.quizzes.length > LIMITS.quizzes) skips.n += raw.quizzes.length - LIMITS.quizzes;
  }

  out.exercises = cleanMap<ExerciseRecord>(raw.exercises, skips, (k, v) => {
    const updatedAt = iso(v.updatedAt);
    const bestScore = num(v.bestScore, 0, 1);
    const attempts = num(v.attempts, 0, 1_000_000);
    const lastCode = str(v.lastCode, LIMITS.code);
    if (!updatedAt || bestScore === undefined || attempts === undefined || lastCode === undefined) return undefined;
    if (v.kind !== 'sql' && v.kind !== 'python' && v.kind !== 'cli') return undefined;
    const rec: ExerciseRecord = { exerciseId: k, bestScore, attempts, lastCode, kind: v.kind, tags: strArr(v.tags, 20, 80), updatedAt };
    const solvedAt = iso(v.solvedAt);
    if (solvedAt) rec.solvedAt = solvedAt;
    return rec;
  });

  if (isObj(raw.drafts)) {
    let n = 0;
    for (const k of Object.keys(raw.drafts)) {
      const v = raw.drafts[k];
      if (UNSAFE_KEYS.has(k) || k.length > 200 || typeof v !== 'string' || v.length > LIMITS.code || n >= LIMITS.records) { skips.n++; continue; }
      out.drafts[k] = v;
      n++;
    }
  }

  out.projects = cleanMap<ProjectSubmission>(raw.projects, skips, (k, v) => {
    const updatedAt = iso(v.updatedAt);
    if (!updatedAt) return undefined;
    if (v.status !== 'in-progress' && v.status !== 'submitted' && v.status !== 'completed') return undefined;
    const checklist: Record<string, boolean> = {};
    if (isObj(v.checklist)) {
      for (const ck of Object.keys(v.checklist).slice(0, 200)) {
        if (!UNSAFE_KEYS.has(ck) && ck.length <= 300 && typeof v.checklist[ck] === 'boolean') checklist[ck] = v.checklist[ck] as boolean;
      }
    }
    const screenshots = (Array.isArray(v.screenshots) ? v.screenshots : [])
      .filter((x): x is string => typeof x === 'string' && x.length <= LIMITS.shot && /^data:image\//.test(x))
      .slice(0, LIMITS.shots);
    const sub: ProjectSubmission = {
      projectId: k, status: v.status, description: str(v.description, LIMITS.note) ?? '', screenshots, checklist,
      technologies: strArr(v.technologies, 40, 80), updatedAt,
    };
    const repo = str(v.repoUrl, 500);
    if (repo) sub.repoUrl = repo;
    const auto = num(v.autogradeScore, 0, 1);
    if (auto !== undefined) sub.autogradeScore = auto;
    return sub;
  });

  out.reviews = cleanMap<ReviewCard>(raw.reviews, skips, (k, v) => {
    const due = iso(v.due), updatedAt = iso(v.updatedAt);
    const ease = num(v.ease, 1.3, 5), intervalDays = num(v.intervalDays, 0, 3650), lapses = num(v.lapses, 0, 10000);
    const scopeId = str(v.scopeId, 200);
    if (!due || !updatedAt || ease === undefined || intervalDays === undefined || lapses === undefined || scopeId === undefined) return undefined;
    if (v.kind !== 'question' && v.kind !== 'exercise') return undefined;
    return { id: k, kind: v.kind, scopeId, ease, intervalDays, due, lapses, updatedAt };
  });

  out.notes = cleanMap(raw.notes, skips, (_k, v) => {
    const md = str(v.md, LIMITS.note), updatedAt = iso(v.updatedAt);
    return md === undefined || !updatedAt ? undefined : { md, updatedAt };
  });

  out.bookmarks = cleanMap(raw.bookmarks, skips, (_k, v) => {
    const at = iso(v.at);
    if (!at) return undefined;
    return v.removed === true ? { at, removed: true } : { at };
  });

  out.credentials = cleanMap(raw.credentials, skips, (_k, v) => {
    const updatedAt = iso(v.updatedAt);
    if (!updatedAt) return undefined;
    if (v.status !== 'planned' && v.status !== 'studying' && v.status !== 'earned') return undefined;
    const rec: ProgressSnapshot['credentials'][string] = { status: v.status as CredentialStatus, updatedAt };
    const earnedOn = str(v.earnedOn, 40), evidenceUrl = str(v.evidenceUrl, 500);
    if (earnedOn) rec.earnedOn = earnedOn;
    if (evidenceUrl) rec.evidenceUrl = evidenceUrl;
    return rec;
  });

  if (isObj(raw.studyLog)) {
    let n = 0;
    for (const day of Object.keys(raw.studyLog)) {
      const v = raw.studyLog[day];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !isObj(v) || n >= LIMITS.days) { skips.n++; continue; }
      const seconds = num(v.seconds, 0, 86400), xp = num(v.xp, 0, 1_000_000);
      if (seconds === undefined || xp === undefined) { skips.n++; continue; }
      out.studyLog[day] = { seconds, xp };
      n++;
    }
  }

  out.achievements = cleanMap<Achievement>(raw.achievements, skips, (k, v) => {
    const title = str(v.title, 200), description = str(v.description, 500), earnedAt = iso(v.earnedAt);
    return title && description !== undefined && earnedAt ? { id: k, title, description, earnedAt } : undefined;
  });

  if (isObj(raw.settings)) {
    const s = raw.settings;
    const updatedAt = iso(s.updatedAt);
    if (updatedAt) {
      out.settings = {
        dailyGoalMinutes: num(s.dailyGoalMinutes, 1, 1440) ?? 30,
        theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system',
        displayName: str(s.displayName, 80) ?? '',
        updatedAt,
      };
      const loc = str(s.lastLocation, 300);
      if (loc) out.settings.lastLocation = loc;
    }
  }
  return { snapshot: out, skipped: skips.n };
}

/* ------------------------------------------------------------------ */
/* Export / import text                                                 */
/* ------------------------------------------------------------------ */

export function buildExport(snapshot: ProgressSnapshot, nowIso: string): string {
  return JSON.stringify({ format: EXPORT_FORMAT, version: SNAPSHOT_VERSION, exportedAt: nowIso, data: snapshot }, null, 2);
}

/** Parses an export (envelope or bare snapshot). Throws an Error with a learner-facing message when invalid. */
export function parseImport(json: string, nowIso: string): { snapshot: ProgressSnapshot; skipped: number } {
  if (typeof json !== 'string' || json.trim() === '') throw new Error('The file is empty.');
  if (json.length > LIMITS.json) throw new Error('The file is too large to be a progress export.');
  let parsed: unknown;
  try { parsed = JSON.parse(json); } catch { throw new Error('The file is not valid JSON.'); }
  if (!isObj(parsed)) throw new Error('This is not a progress file: expected a JSON object.');
  const data = parsed.format === EXPORT_FORMAT ? parsed.data : parsed;
  return sanitizeSnapshot(data, nowIso);
}

/* ------------------------------------------------------------------ */
/* Merge                                                                */
/* ------------------------------------------------------------------ */

export interface MergeStats { added: number; updated: number; skipped: number }

function sameJson(a: unknown, b: unknown): boolean { return JSON.stringify(a) === JSON.stringify(b); }
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

function mergeMap<T>(local: Record<string, T>, remote: Record<string, T>, stats: MergeStats, pick: (l: T, r: T) => T): Record<string, T> {
  const out: Record<string, T> = { ...local };
  for (const k of Object.keys(remote)) {
    if (!has(local, k)) { out[k] = remote[k]; stats.added++; continue; }
    const chosen = pick(local[k], remote[k]);
    if (sameJson(chosen, local[k])) { stats.skipped++; continue; }
    out[k] = chosen;
    stats.updated++;
  }
  return out;
}

const newer = <T extends { updatedAt: string }>(l: T, r: T): T => (ts(r.updatedAt) > ts(l.updatedAt) ? r : l);
const earliest = (a?: string, b?: string): string | undefined => (a && b ? (ts(a) <= ts(b) ? a : b) : a ?? b);

export const quizKey = (q: QuizAttempt) => `${q.scopeId}\u0000${q.at}`;

/**
 * Per-record merge of two snapshots. Records are chosen by `updatedAt` (ties keep local);
 * monotonic facts (lesson completion, best score, solved date, earned achievements) are never lost;
 * arrays are merged by identity; study-log days keep the larger value (so repeated syncs never double count).
 */
export function mergeSnapshots(local: ProgressSnapshot, remote: ProgressSnapshot): { merged: ProgressSnapshot } & MergeStats {
  const stats: MergeStats = { added: 0, updated: 0, skipped: 0 };
  const lessons = mergeMap(local.lessons, remote.lessons, stats, (l, r) => {
    const w = newer(l, r);
    const rec: LessonRecord = { lessonId: l.lessonId, updatedAt: w.updatedAt };
    const v = earliest(l.visitedAt, r.visitedAt), c = earliest(l.completedAt, r.completedAt);
    if (v) rec.visitedAt = v;
    if (c) rec.completedAt = c;
    return rec;
  });
  const seen = new Set(local.quizzes.map(quizKey));
  const quizzes = local.quizzes.slice();
  for (const q of remote.quizzes) {
    if (seen.has(quizKey(q))) { stats.skipped++; continue; }
    seen.add(quizKey(q));
    quizzes.push(q);
    stats.added++;
  }
  quizzes.sort((a, b) => ts(a.at) - ts(b.at));
  const exercises = mergeMap(local.exercises, remote.exercises, stats, (l, r) => {
    const w = newer(l, r);
    const rec: ExerciseRecord = { ...w, bestScore: Math.max(l.bestScore, r.bestScore), attempts: Math.max(l.attempts, r.attempts) };
    const solved = earliest(l.solvedAt, r.solvedAt);
    if (solved) rec.solvedAt = solved;
    return rec;
  });
  const drafts = { ...local.drafts };
  for (const k of Object.keys(remote.drafts)) {
    if (!has(drafts, k)) { drafts[k] = remote.drafts[k]; stats.added++; } else stats.skipped++;
  }
  const projects = mergeMap(local.projects, remote.projects, stats, newer);
  const reviews = mergeMap(local.reviews, remote.reviews, stats, newer);
  const notes = mergeMap(local.notes, remote.notes, stats, newer);
  const credentials = mergeMap(local.credentials, remote.credentials, stats, newer);
  const bookmarks = mergeMap(local.bookmarks, remote.bookmarks, stats, (l, r) => (ts(r.at) > ts(l.at) ? r : l));
  const studyLog = mergeMap(local.studyLog, remote.studyLog, stats, (l, r) => ({
    seconds: Math.max(l.seconds, r.seconds), xp: Math.max(l.xp, r.xp),
  }));
  const achievements = mergeMap(local.achievements, remote.achievements, stats, (l, r) => (ts(r.earnedAt) < ts(l.earnedAt) ? r : l));
  const settings = ts(remote.settings.updatedAt) > ts(local.settings.updatedAt) ? remote.settings : local.settings;
  if (settings === remote.settings) stats.updated++; else stats.skipped++;
  return {
    merged: { version: 1, lessons, quizzes, exercises, drafts, projects, reviews, notes, bookmarks, credentials, studyLog, achievements, settings },
    ...stats,
  };
}

/* ------------------------------------------------------------------ */
/* Sync file (File System Access API)                                   */
/* ------------------------------------------------------------------ */

interface FsFile { getFile(): Promise<{ text(): Promise<string> }>; createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>; }
interface FsHandle extends FsFile {
  queryPermission?(d: { mode: 'readwrite' }): Promise<string>;
  requestPermission?(d: { mode: 'readwrite' }): Promise<string>;
}
type PickerWindow = { showSaveFilePicker?: (o: unknown) => Promise<FsHandle> };

const HANDLE_KEY = 'sync-file-handle';
export const UNSUPPORTED_MESSAGE =
  'This browser cannot keep a sync file (the File System Access API is available in Chrome and Edge; in Brave, enable brave://flags/#file-system-access-api and relaunch). ' +
  'Use Export / Import instead, or save the export file in a folder you already sync between your computers (Syncthing, iCloud Drive, Dropbox…).';

export function syncSupport(): { supported: boolean; message: string } {
  const ok = typeof window !== 'undefined' && typeof (window as unknown as PickerWindow).showSaveFilePicker === 'function';
  return { supported: ok, message: ok ? 'Sync file available.' : UNSUPPORTED_MESSAGE };
}

export async function hasSyncFile(): Promise<boolean> {
  try { return !!(await idbGet(HANDLE_KEY)); } catch { return false; }
}

export async function disconnectSyncFile(): Promise<void> {
  try { await idbDel(HANDLE_KEY); } catch { /* nothing stored */ }
}

/** Must be called from a user gesture. Returns false when unsupported or the picker was cancelled. */
export async function connectFile(): Promise<boolean> {
  if (!syncSupport().supported) return false;
  try {
    const handle = await (window as unknown as PickerWindow).showSaveFilePicker!({
      suggestedName: 'academy-progress.json',
      types: [{ description: 'Academy progress (JSON)', accept: { 'application/json': ['.json'] } }],
    });
    await idbSet(HANDLE_KEY, handle);
    return true;
  } catch {
    return false; // cancelled or blocked
  }
}

export interface SyncResult {
  ok: boolean;
  message: string;
  /** Set when a non-interactive sync stopped because the browser needs a click to grant access to the file again. */
  needsPermission?: boolean;
}

/**
 * read → merge → write. `applyRemote` merges the validated remote snapshot into the live store and returns the stats.
 * `interactive: false` (automatic sync) never asks for permission: browsers only allow that during a click.
 */
export async function syncWithFile(
  getLocal: () => ProgressSnapshot,
  applyRemote: (remote: ProgressSnapshot, skipped: number) => MergeStats,
  nowIso: () => string,
  opts: { interactive?: boolean } = {},
): Promise<SyncResult> {
  const interactive = opts.interactive ?? true;
  const support = syncSupport();
  if (!support.supported) return { ok: false, message: support.message };
  let handle: FsHandle | undefined;
  try { handle = await idbGet(HANDLE_KEY); } catch { handle = undefined; }
  if (!handle) return { ok: false, message: 'No sync file connected yet. Choose “Connect sync file” first.' };
  try {
    if (handle.queryPermission && (await handle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
      if (!interactive) {
        return { ok: false, needsPermission: true, message: 'Automatic sync is paused: the browser needs you to allow access to the sync file again.' };
      }
      if (!handle.requestPermission || (await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') {
        return { ok: false, message: 'Permission to use the sync file was not granted.' };
      }
    }
    const text = await (await handle.getFile()).text();
    let stats: MergeStats = { added: 0, updated: 0, skipped: 0 };
    if (text.trim() !== '') {
      let parsed;
      try { parsed = parseImport(text, nowIso()); } catch (e) {
        return { ok: false, message: `The sync file was not changed because it cannot be read: ${(e as Error).message}` };
      }
      stats = applyRemote(parsed.snapshot, parsed.skipped);
    }
    const writable = await handle.createWritable();
    await writable.write(buildExport(getLocal(), nowIso()));
    await writable.close();
    return { ok: true, message: `Synced: ${stats.added} added, ${stats.updated} updated, ${stats.skipped} unchanged.` };
  } catch (e) {
    return { ok: false, message: `Sync failed: ${(e as Error).message}` };
  }
}
