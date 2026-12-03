/** Pure read-side functions over the progress snapshot (and content where needed). No side effects, no clock reads except the optional `now` defaults. */
import type { Lesson, Module, Phase } from '../content/types';
import type { ProgressSnapshot, ReviewCard } from './types';

/* ---------------- dates (local time) ---------------- */

const pad = (n: number) => String(n).padStart(2, '0');
export const localDate = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseLocalDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const localDateOfIso = (iso: string): string => localDate(new Date(iso));

/* ---------------- completion ---------------- */

export interface Completion { done: number; total: number; pct: number }
const completion = (done: number, total: number): Completion => ({ done, total, pct: total === 0 ? 0 : Math.round((done / total) * 100) });
const lessonsOfPhase = (p: Phase): Lesson[] => p.modules.flatMap((m) => m.lessons);
const isDone = (s: ProgressSnapshot, id: string) => !!s.lessons[id]?.completedAt;

export function lessonStatus(s: ProgressSnapshot, lessonId: string): 'not-started' | 'in-progress' | 'complete' {
  const r = s.lessons[lessonId];
  if (r?.completedAt) return 'complete';
  if (r?.visitedAt || s.drafts[lessonId]) return 'in-progress';
  return 'not-started';
}
export function moduleCompletion(s: ProgressSnapshot, m: Module): Completion {
  return completion(m.lessons.filter((l) => isDone(s, l.id)).length, m.lessons.length);
}
export function phaseCompletion(s: ProgressSnapshot, phase: Phase): Completion {
  const ls = lessonsOfPhase(phase);
  return completion(ls.filter((l) => isDone(s, l.id)).length, ls.length);
}
export function overallCompletion(s: ProgressSnapshot, phases: Phase[]): Completion {
  const ls = phases.flatMap(lessonsOfPhase);
  return completion(ls.filter((l) => isDone(s, l.id)).length, ls.length);
}

/* ---------------- XP & levels ---------------- */

export function xpTotal(s: ProgressSnapshot): number {
  let t = 0;
  for (const d of Object.values(s.studyLog)) t += d.xp;
  return t;
}

const LEVEL_TITLES: [number, string][] = [
  [1, 'Newcomer'], [2, 'Apprentice'], [4, 'Query Writer'], [6, 'Script Crafter'], [9, 'Pipeline Builder'],
  [12, 'Warehouse Engineer'], [16, 'Stream Wrangler'], [21, 'Platform Engineer'], [28, 'Data Architect'], [36, 'Principal Engineer'],
];
/** XP needed to reach level n: 50·n·(n−1) → 0, 100, 300, 600, 1000 … */
const levelStart = (n: number) => 50 * n * (n - 1);

export function levelFor(xp: number): { level: number; title: string; progressPct: number; nextAt: number } {
  const x = Math.max(0, xp);
  let level = Math.floor((1 + Math.sqrt(1 + x / 12.5)) / 2);
  while (levelStart(level + 1) <= x) level++;
  while (level > 1 && levelStart(level) > x) level--;
  const from = levelStart(level), nextAt = levelStart(level + 1);
  let title = LEVEL_TITLES[0][1];
  for (const [min, t] of LEVEL_TITLES) if (level >= min) title = t;
  return { level, title, progressPct: Math.round(((x - from) / (nextAt - from)) * 100), nextAt };
}

/* ---------------- streaks ---------------- */

const activeDay = (e: { seconds: number; xp: number } | undefined) => !!e && (e.seconds >= 60 || e.xp >= 1);

export function currentStreak(s: ProgressSnapshot, now: Date = new Date()): number {
  let day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!activeDay(s.studyLog[localDate(day)])) day = addDays(day, -1); // today may still be filled in
  let n = 0;
  while (activeDay(s.studyLog[localDate(day)])) { n++; day = addDays(day, -1); }
  return n;
}

export function longestStreak(s: ProgressSnapshot): number {
  const days = Object.keys(s.studyLog).filter((d) => activeDay(s.studyLog[d])).sort();
  let best = 0, run = 0, prev: string | null = null;
  for (const d of days) {
    run = prev !== null && localDate(addDays(parseLocalDate(prev), 1)) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** Local dates (sorted) with any activity. */
export const activeDays = (s: ProgressSnapshot): string[] => Object.keys(s.studyLog).filter((d) => activeDay(s.studyLog[d])).sort();

/* ---------------- quizzes, exercises, weak areas ---------------- */

export function quizAverage(s: ProgressSnapshot, scopeId?: string): number | null {
  const qs = scopeId ? s.quizzes.filter((q) => q.scopeId === scopeId) : s.quizzes;
  return qs.length === 0 ? null : qs.reduce((a, q) => a + q.score, 0) / qs.length;
}

export function solvedCounts(s: ProgressSnapshot): { sql: number; python: number; cli: number } {
  const c = { sql: 0, python: 0, cli: 0 };
  for (const e of Object.values(s.exercises)) if (e.solvedAt) c[e.kind]++;
  return c;
}

export interface WeakArea { tag: string; attempts: number; recent: number; average: number }

/**
 * A tag is weak when it has at least 2 graded items (question results or exercises) averaging under 70 % over the
 * last 10, or when it has at least one unsolved exercise and at least one wrong question. Worst first.
 * One failed module quiz is enough to show a weak area; a single item on its own is not.
 */
export function weakAreas(s: ProgressSnapshot): WeakArea[] {
  type Item = { at: number; score: number; failedExercise: boolean; wrongQuestion: boolean };
  const byTag = new Map<string, Item[]>();
  const push = (tag: string, item: Item) => {
    const t = tag.trim().toLowerCase();
    if (!t) return;
    let arr = byTag.get(t);
    if (!arr) byTag.set(t, (arr = []));
    arr.push(item);
  };
  for (const q of s.quizzes) {
    const at = Date.parse(q.at) || 0;
    for (const r of q.results) for (const t of new Set(r.tags)) push(t, { at, score: r.score, failedExercise: false, wrongQuestion: !r.correct });
  }
  for (const e of Object.values(s.exercises)) {
    const at = Date.parse(e.updatedAt) || 0;
    for (const t of new Set(e.tags)) push(t, { at, score: e.bestScore, failedExercise: !e.solvedAt, wrongQuestion: false });
  }
  const out: WeakArea[] = [];
  for (const [tag, arr] of byTag) {
    arr.sort((a, b) => a.at - b.at);
    const last = arr.slice(-10);
    const average = last.reduce((a, x) => a + x.score, 0) / last.length;
    const lowAverage = arr.length >= 2 && average < 0.7;
    const mixedMiss = arr.some((x) => x.failedExercise) && arr.some((x) => x.wrongQuestion);
    if (lowAverage || mixedMiss) out.push({ tag, attempts: arr.length, recent: last.length, average });
  }
  return out.sort((a, b) => a.average - b.average || b.attempts - a.attempts || a.tag.localeCompare(b.tag));
}

/* ---------------- reviews ---------------- */

export function dueReviews(s: ProgressSnapshot, now: Date = new Date()): ReviewCard[] {
  const t = now.getTime();
  return Object.values(s.reviews).filter((c) => Date.parse(c.due) <= t).sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
}

/* ---------------- exams, projects, milestones ---------------- */

export const examScopeId = (phaseId: string): string => `exam:${phaseId}`;

/** An exam attempt is a quiz attempt with scopeId `exam:<phaseId>` whose score is the overall exam score (0..1). */
export function examPassed(s: ProgressSnapshot, phaseId: string, passPercent = 70): boolean {
  const id = examScopeId(phaseId);
  return s.quizzes.some((q) => q.scopeId === id && q.score * 100 >= passPercent);
}
function examPassedAt(s: ProgressSnapshot, phaseId: string, passPercent: number): string | undefined {
  const id = examScopeId(phaseId);
  return s.quizzes.filter((q) => q.scopeId === id && q.score * 100 >= passPercent).map((q) => q.at).sort()[0];
}

const projectDone = (s: ProgressSnapshot, id: string) => s.projects[id]?.status === 'completed';

export interface Milestone {
  phaseId: string; phaseNumber: number; title: string; earned: boolean; earnedAt?: string; unlocked: boolean;
  examPassed: boolean; projects: { id: string; done: boolean }[];
}

/** Phase milestone earned = exam passed + every required project completed. */
export function phaseMilestoneEarned(s: ProgressSnapshot, phase: Phase): boolean {
  return examPassed(s, phase.id, phase.exam.passPercent) && phase.requiredProjects.every((p) => projectDone(s, p));
}

/** Gate for milestones/exams only (every lesson stays readable): the previous phase's milestone must be earned. */
export function phaseUnlocked(s: ProgressSnapshot, phase: Phase, phases: Phase[]): boolean {
  const prev = phases.filter((p) => p.number < phase.number).sort((a, b) => b.number - a.number)[0];
  return !prev || phaseMilestoneEarned(s, prev);
}

export function milestones(s: ProgressSnapshot, phases: Phase[]): { earned: Milestone[]; upcoming: Milestone[] } {
  const ordered = phases.slice().sort((a, b) => a.number - b.number);
  const earned: Milestone[] = [], upcoming: Milestone[] = [];
  for (const p of ordered) {
    const passed = examPassed(s, p.id, p.exam.passPercent);
    const isEarned = phaseMilestoneEarned(s, p);
    const m: Milestone = {
      phaseId: p.id, phaseNumber: p.number, title: p.title, earned: isEarned, unlocked: phaseUnlocked(s, p, phases),
      examPassed: passed, projects: p.requiredProjects.map((id) => ({ id, done: projectDone(s, id) })),
    };
    if (isEarned) {
      const times = [examPassedAt(s, p.id, p.exam.passPercent), ...p.requiredProjects.map((id) => s.projects[id]?.updatedAt)].filter(Boolean) as string[];
      m.earnedAt = times.sort().slice(-1)[0];
      earned.push(m);
    } else upcoming.push(m);
  }
  return { earned, upcoming };
}

/* ---------------- recommendations ---------------- */

export interface LessonRef { phaseId: string; phaseNumber: number; moduleId: string; lessonId: string; title: string }
export interface Remediation { tag: string; average: number; attempts: number; lessons: LessonRef[] }
export interface Recommendation { next: LessonRef | null; remediation: Remediation[] }

function lessonTags(l: Lesson): Set<string> {
  const tags = new Set<string>();
  for (const b of l.blocks) {
    if (b.type === 'quiz') for (const q of b.questions) q.tags?.forEach((t) => tags.add(t.toLowerCase()));
    else if (b.type === 'exercise') b.exercise.tags?.forEach((t) => tags.add(t.toLowerCase()));
  }
  return tags;
}

export function recommendedNext(s: ProgressSnapshot, phases: Phase[]): Recommendation {
  const ordered = phases.slice().sort((a, b) => a.number - b.number);
  const ref = (p: Phase, m: Module, l: Lesson): LessonRef => ({ phaseId: p.id, phaseNumber: p.number, moduleId: m.id, lessonId: l.id, title: l.title });
  const phaseDone = (id: string) => {
    const p = ordered.find((x) => x.id === id);
    return !p || lessonsOfPhase(p).every((l) => isDone(s, l.id));
  };
  let next: LessonRef | null = null, firstIncomplete: LessonRef | null = null;
  outer: for (const p of ordered) {
    const prereqsMet = p.prerequisites.every((id) => !ordered.some((x) => x.id === id) || phaseDone(id));
    for (const m of p.modules) for (const l of m.lessons) {
      if (isDone(s, l.id)) continue;
      firstIncomplete ??= ref(p, m, l);
      if (prereqsMet) { next = ref(p, m, l); break outer; }
    }
  }
  next ??= firstIncomplete;
  const remediation: Remediation[] = [];
  for (const w of weakAreas(s).slice(0, 3)) {
    const lessons: LessonRef[] = [];
    for (const p of ordered) for (const m of p.modules) for (const l of m.lessons) {
      if (lessons.length >= 3 || l.id === next?.lessonId) continue;
      if (lessonTags(l).has(w.tag) || l.id.toLowerCase().includes(w.tag.replace(/\s+/g, '-'))) lessons.push(ref(p, m, l));
    }
    if (lessons.length) remediation.push({ tag: w.tag, average: w.average, attempts: w.attempts, lessons });
  }
  return { next, remediation };
}

/* ---------------- weekly summary & heatmap ---------------- */

export interface WeekStats { minutes: number; xp: number; lessons: number; exercises: number; quizzes: number }

export function weeklySummary(s: ProgressSnapshot, now: Date = new Date()): { current: WeekStats; previous: WeekStats } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const range = (from: number, to: number): Set<string> => {
    const set = new Set<string>();
    for (let i = from; i <= to; i++) set.add(localDate(addDays(today, -i)));
    return set;
  };
  const stats = (days: Set<string>): WeekStats => {
    let seconds = 0, xp = 0;
    for (const d of days) { const e = s.studyLog[d]; if (e) { seconds += e.seconds; xp += e.xp; } }
    return {
      minutes: Math.round(seconds / 60), xp,
      lessons: Object.values(s.lessons).filter((l) => l.completedAt && days.has(localDateOfIso(l.completedAt))).length,
      exercises: Object.values(s.exercises).filter((e) => e.solvedAt && days.has(localDateOfIso(e.solvedAt))).length,
      quizzes: s.quizzes.filter((q) => days.has(localDateOfIso(q.at))).length,
    };
  };
  return { current: stats(range(0, 6)), previous: stats(range(7, 13)) };
}

export interface HeatCell { date: string; weekday: number; minutes: number; xp: number; level: 0 | 1 | 2 | 3 | 4; future: boolean }

/** `weeks` columns of 7 days (Sunday first), ending with the current week. Returned column-major. */
export function activityHeatmap(s: ProgressSnapshot, weeks = 20, now: Date = new Date()): HeatCell[][] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = addDays(today, -today.getDay() - 7 * (weeks - 1));
  const cols: HeatCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(start, w * 7 + d);
      const key = localDate(date);
      const e = s.studyLog[key];
      const minutes = e ? Math.round(e.seconds / 60) : 0, xp = e?.xp ?? 0;
      const level = !e || (minutes === 0 && xp === 0) ? 0 : minutes >= 60 || xp >= 150 ? 4 : minutes >= 30 || xp >= 80 ? 3 : minutes >= 10 || xp >= 30 ? 2 : 1;
      col.push({ date: key, weekday: d, minutes, xp, level, future: date.getTime() > today.getTime() });
    }
    cols.push(col);
  }
  return cols;
}
