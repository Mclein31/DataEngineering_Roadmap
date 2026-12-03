/**
 * Read-side helpers for the pages that summarise a learner (dashboard, profile, exam results).
 * Pure functions over the progress snapshot + the curriculum index; nothing here writes.
 */
import type { Project } from '../content/types';
import { localDate, type ProgressSnapshot, type QuestionResult } from '../state';
import { lessonCheckProgress, type CurriculumIndex, type LessonEntry } from './curriculum';

/* ---------------- continue learning ---------------- */

export interface ContinueTarget {
  entry: LessonEntry;
  /** "resume": the lesson the learner last had open; "next": the next lesson they have not started. */
  reason: 'resume' | 'next';
}

const LESSON_ROUTE = /^\/learn\/[^/]+\/[^/]+\/([^/?#]+)/;

/** The lesson to continue: the last one open (if unfinished), else the most recently visited unfinished one. */
export function resumeLesson(s: ProgressSnapshot, idx: CurriculumIndex): LessonEntry | null {
  const fromRoute = s.settings.lastLocation?.match(LESSON_ROUTE)?.[1];
  if (fromRoute) {
    const e = idx.lessonById.get(decodeURIComponent(fromRoute));
    if (e && !s.lessons[e.lesson.id]?.completedAt) return e;
  }
  let best: { e: LessonEntry; at: number } | null = null;
  for (const r of Object.values(s.lessons)) {
    if (r.completedAt || !r.visitedAt) continue;
    const e = idx.lessonById.get(r.lessonId);
    if (!e) continue;
    const at = Date.parse(r.updatedAt) || Date.parse(r.visitedAt) || 0;
    if (!best || at > best.at) best = { e, at };
  }
  return best?.e ?? null;
}

/** Lessons opened but not completed, most recent first. */
export function lessonsInProgress(s: ProgressSnapshot, idx: CurriculumIndex): LessonEntry[] {
  return Object.values(s.lessons)
    .filter((r) => r.visitedAt && !r.completedAt && idx.lessonById.has(r.lessonId))
    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
    .map((r) => idx.lessonById.get(r.lessonId)!);
}

export function checksLabel(s: ProgressSnapshot, e: LessonEntry): string | null {
  const c = lessonCheckProgress(s, e.lesson);
  if (!c.total) return null;
  return `${c.attempted} of ${c.total} checks done`;
}

/* ---------------- time ---------------- */

export function minutesOn(s: ProgressSnapshot, day: Date): number {
  return Math.floor((s.studyLog[localDate(day)]?.seconds ?? 0) / 60);
}

export function totalStudyMinutes(s: ProgressSnapshot): number {
  let sec = 0;
  for (const d of Object.values(s.studyLog)) sec += d.seconds;
  return Math.floor(sec / 60);
}

/* ---------------- tag breakdown (exam results, weak areas) ---------------- */

export interface TagScore {
  tag: string;
  items: number;
  score: number; // 0..1 average
}

export function tagBreakdown(results: QuestionResult[]): TagScore[] {
  const map = new Map<string, { n: number; sum: number }>();
  for (const r of results) {
    const tags = r.tags.length ? r.tags : ['untagged'];
    for (const raw of tags) {
      const t = raw.trim().toLowerCase() || 'untagged';
      const cur = map.get(t) ?? { n: 0, sum: 0 };
      cur.n++;
      cur.sum += r.score;
      map.set(t, cur);
    }
  }
  return [...map.entries()]
    .map(([tag, v]) => ({ tag, items: v.n, score: v.sum / v.n }))
    .sort((a, b) => a.score - b.score || b.items - a.items || a.tag.localeCompare(b.tag));
}

const TAG_WORDS: Record<string, string> = Object.fromEntries(
  (
    'API CLI SQL CSV JSON NDJSON YAML XML HTTP HTTPS TLS DNS TCP UDP IP SSH OOM CPU RAM SSD HDD IO ETL ELT CDC SCD DAG DBT CI CD AWS GCP SDK UUID UTF ACID OLAP OLTP CTE ORM RBAC IAM VPC SLA SLO KPI JWT REST URL ' +
    'ID UI UX GPU NoSQL PostgreSQL MySQL DuckDB SQLite BigQuery Git GitHub Python Bash Linux macOS POSIX Docker Kubernetes Kafka Spark PySpark Airflow Parquet Avro Iceberg Delta Snowflake Terraform Pandas Polars Unix'
  )
    .split(' ')
    .map((w) => [w.toLowerCase(), w]),
);

/** "window-functions" → "Window functions"; known acronyms and product names keep their case ("cli-awk" → "CLI awk", "big-o" → "Big O"). */
export function tagLabel(tag: string): string {
  const words = tag.replace(/[-_]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return tag;
  const out = words.map((w, i) => {
    const lower = w.toLowerCase();
    if (TAG_WORDS[lower]) return TAG_WORDS[lower];
    if (lower === 'o' && words[i - 1]?.toLowerCase() === 'big') return 'O';
    return lower;
  });
  if (out[0] === out[0].toLowerCase()) out[0] = out[0][0].toUpperCase() + out[0].slice(1);
  return out.join(' ');
}

/* ---------------- learning history ---------------- */

export type HistoryKind = 'lesson' | 'quiz' | 'exam' | 'exercise' | 'project' | 'achievement';

export interface HistoryEvent {
  at: string;
  kind: HistoryKind;
  title: string;
  detail?: string;
  path?: string;
}

function scopeLabel(scopeId: string, idx: CurriculumIndex): { title: string; path?: string; exam: boolean } {
  if (scopeId.startsWith('exam:')) {
    const p = idx.phaseById.get(scopeId.slice(5));
    return { title: p ? `Phase ${p.number} exam` : 'Phase exam', path: p ? `/exam/${p.id}` : undefined, exam: true };
  }
  const l = idx.lessonById.get(scopeId);
  if (l) return { title: `${l.lesson.title} check`, path: l.path, exam: false };
  const m = idx.moduleById.get(scopeId);
  if (m) return { title: `${m.module.title} quiz`, path: m.path, exam: false };
  return { title: 'Quiz', exam: false };
}

export function learningHistory(s: ProgressSnapshot, idx: CurriculumIndex, projects: Project[]): HistoryEvent[] {
  const out: HistoryEvent[] = [];
  for (const r of Object.values(s.lessons)) {
    if (!r.completedAt) continue;
    const e = idx.lessonById.get(r.lessonId);
    out.push({
      at: r.completedAt,
      kind: 'lesson',
      title: e ? e.lesson.title : 'A lesson that is no longer in the curriculum',
      detail: e ? `Phase ${e.phase.number} · ${e.module.title}` : undefined,
      path: e?.path,
    });
  }
  for (const q of s.quizzes) {
    const sc = scopeLabel(q.scopeId, idx);
    out.push({
      at: q.at,
      kind: sc.exam ? 'exam' : 'quiz',
      title: sc.title,
      detail: `${Math.round(q.score * 100)}% · ${q.results.length} ${q.results.length === 1 ? 'item' : 'items'}`,
      path: sc.path,
    });
  }
  for (const x of Object.values(s.exercises)) {
    if (!x.solvedAt) continue;
    const e = idx.exerciseById.get(x.exerciseId);
    out.push({
      at: x.solvedAt,
      kind: 'exercise',
      title: e ? e.exercise.title : 'An exercise',
      detail: `${x.kind.toUpperCase()} solved${x.attempts > 1 ? ` after ${x.attempts} attempts` : ' first try'}`,
      path: e?.path,
    });
  }
  const projectTitle = new Map(projects.map((p) => [p.id, p.title]));
  for (const p of Object.values(s.projects)) {
    if (p.status === 'in-progress') continue;
    out.push({
      at: p.updatedAt,
      kind: 'project',
      title: projectTitle.get(p.projectId) ?? 'Project',
      detail: p.status === 'completed' ? 'Completed' : 'Submitted',
      path: `/projects/${p.projectId}`,
    });
  }
  for (const a of Object.values(s.achievements)) {
    out.push({ at: a.earnedAt, kind: 'achievement', title: a.title, detail: a.description });
  }
  return out.filter((e) => Number.isFinite(Date.parse(e.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Group events by local day, keeping their order. */
export function byDay<T extends { at: string }>(events: T[]): { day: string; items: T[] }[] {
  const groups: { day: string; items: T[] }[] = [];
  for (const e of events) {
    const day = localDate(new Date(e.at));
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(e);
    else groups.push({ day, items: [e] });
  }
  return groups;
}
