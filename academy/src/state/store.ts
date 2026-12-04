/**
 * Progress store: an external store (useSyncExternalStore) holding the ProgressSnapshot.
 * Loaded from IndexedDB (idb-keyval; localStorage fallback) at start, persisted debounced and on pagehide.
 *
 * XP rules (genuine work only — visiting or redoing earns nothing):
 *   lesson completed first time 20 · quiz question 5 × score (only the improvement over the previous best)
 *   exercise 15/25/40 by difficulty × score (only the improvement over the previous best)
 *   project submitted 150, completed 300 (total; status never moves backwards) · exam passed 200 · review answered 2 (only when due)
 */
import { useSyncExternalStore } from 'react';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import type { Exercise, Phase, Project } from '../content/types';
import type { GradeResult } from '../engines/types';
import type {
  Achievement, CredentialStatus, ProgressActions, ProgressSnapshot, ProjectSubmission, QuestionResult, QuizAttempt, ReviewCard,
} from './types';
import { evaluateAchievements, type ContentContext } from './achievements';
import { examScopeId, localDate } from './selectors';
import { enqueueMiss, gradeCard } from './srs';
import { createAutoSync } from './autoSync';
import { buildExport, connectFile, emptySnapshot, hasSyncFile, mergeSnapshots, parseImport, syncWithFile, type MergeStats } from './sync';

export const XP = { lesson: 20, question: 5, exercise: { beginner: 15, intermediate: 25, advanced: 40 }, submitted: 150, completed: 300, exam: 200, review: 2 } as const;
const STORAGE_KEY = 'progress-v1';
const MAX_SECONDS_PER_CALL = 3600;

/* ---------------- persistence adapters ---------------- */

export interface PersistAdapter {
  load(): Promise<unknown | undefined>;
  save(s: ProgressSnapshot): Promise<void>;
}

export function localStorageAdapter(): PersistAdapter {
  return {
    async load() {
      try { const t = localStorage.getItem(STORAGE_KEY); return t ? JSON.parse(t) : undefined; } catch { return undefined; }
    },
    async save(s) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* quota or private mode */ } },
  };
}

/** IndexedDB first; if it is unavailable or throws, localStorage. */
export function defaultAdapter(): PersistAdapter {
  const ls = localStorageAdapter();
  let idbBroken = typeof indexedDB === 'undefined';
  return {
    async load() {
      if (!idbBroken) {
        try { const v = await idbGet(STORAGE_KEY); if (v !== undefined) return v; } catch { idbBroken = true; }
      }
      return ls.load(); // also picks up data saved by the fallback path earlier
    },
    async save(s) {
      if (!idbBroken) {
        try { await idbSet(STORAGE_KEY, s); return; } catch { idbBroken = true; }
      }
      await ls.save(s);
    },
  };
}

/* ---------------- content index (exercise difficulty / lesson lookup) ---------------- */

interface ExInfo { xp: number; lessonId: string }
function indexExercises(ctx: ContentContext | undefined): Map<string, ExInfo> {
  const map = new Map<string, ExInfo>();
  if (!ctx) return map;
  const add = (ex: Exercise | undefined, lessonId: string) => {
    if (ex) map.set(ex.id, { xp: ex.xp ?? XP.exercise[ex.difficulty], lessonId });
  };
  for (const p of ctx.phases) {
    for (const m of p.modules) {
      for (const l of m.lessons) for (const b of l.blocks) if (b.type === 'exercise') add(b.exercise, l.id);
      add(m.assignment?.exercise, m.id);
    }
    for (const ex of p.exam.exercises) add(ex, `exam:${p.id}`);
  }
  for (const pr of ctx.projects) add(pr.autograde, pr.id);
  return map;
}

/* ---------------- store ---------------- */

export interface StoreOptions {
  now?: () => Date;
  adapter?: PersistAdapter | null;
  debounceMs?: number;
  content?: ContentContext;
}

export function createProgressStore(opts: StoreOptions = {}) {
  const clock = opts.now ?? (() => new Date());
  const adapter = opts.adapter === undefined ? defaultAdapter() : opts.adapter;
  const debounceMs = opts.debounceMs ?? 300;
  let ctx: ContentContext | undefined = opts.content;
  let exIndex = indexExercises(ctx);
  // epoch timestamps: anything stored on disk (or done by the learner before the load finishes) is newer
  let state: ProgressSnapshot = emptySnapshot(new Date(0).toISOString());
  let loaded = adapter === null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  // Changes made by the learner, not by a sync merging the file in: automatic sync listens here, so its own merge
  // does not schedule another sync.
  const localChangeListeners = new Set<() => void>();
  let applyingSync = false;
  const achievementListeners = new Set<(a: Achievement) => void>();

  /* ----- persistence ----- */
  const flush = async (): Promise<void> => {
    if (timer) { clearTimeout(timer); timer = undefined; }
    if (!adapter || !loaded) return;
    await adapter.save(state);
  };
  const schedule = () => {
    if (!adapter || !loaded) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = undefined; void flush(); }, debounceMs);
  };

  /* ----- commit ----- */
  const addXpToDay = (s: ProgressSnapshot, xp: number, seconds: number, now: Date): ProgressSnapshot => {
    if (xp <= 0 && seconds <= 0) return s;
    const day = localDate(now);
    const cur = s.studyLog[day] ?? { seconds: 0, xp: 0 };
    return { ...s, studyLog: { ...s.studyLog, [day]: { seconds: cur.seconds + seconds, xp: cur.xp + xp } } };
  };

  const commit = (next: ProgressSnapshot, now: Date, xp = 0, seconds = 0) => {
    let s = addXpToDay(next, xp, seconds, now);
    const fresh = evaluateAchievements(s, ctx, now);
    if (fresh.length) {
      const map = { ...s.achievements };
      for (const a of fresh) map[a.id] = a;
      s = { ...s, achievements: map };
    }
    state = s;
    listeners.forEach((l) => l());
    if (!applyingSync) localChangeListeners.forEach((l) => { try { l(); } catch { /* listener errors must not break the store */ } });
    schedule();
    for (const a of fresh) achievementListeners.forEach((cb) => { try { cb(a); } catch { /* listener errors must not break the store */ } });
  };

  /* ----- actions ----- */
  const progress: ProgressActions = {
    visitLesson(lessonId, route) {
      const now = clock(), iso = now.toISOString();
      const cur = state.lessons[lessonId];
      let next = state;
      if (!cur?.visitedAt) {
        next = { ...next, lessons: { ...next.lessons, [lessonId]: { ...cur, lessonId, visitedAt: iso, updatedAt: iso } } };
      }
      if (next.settings.lastLocation !== route) next = { ...next, settings: { ...next.settings, lastLocation: route, updatedAt: iso } };
      if (next !== state) commit(next, now);
    },

    completeLesson(lessonId) {
      const now = clock(), iso = now.toISOString();
      const cur = state.lessons[lessonId];
      if (cur?.completedAt) return; // re-doing earns nothing
      const rec = { ...cur, lessonId, visitedAt: cur?.visitedAt ?? iso, completedAt: iso, updatedAt: iso };
      commit({ ...state, lessons: { ...state.lessons, [lessonId]: rec } }, now, XP.lesson);
    },

    recordQuiz(scopeId, results) {
      const now = clock(), iso = now.toISOString();
      const clean: QuestionResult[] = results.slice(0, 500).map((r) => ({
        questionId: r.questionId, correct: !!r.correct, score: clamp01(r.score), tags: r.tags ?? [],
      }));
      const score = clean.length ? clean.reduce((a, r) => a + r.score, 0) / clean.length : 0;
      const attempt: QuizAttempt = { scopeId, at: iso, score, results: clean };

      const best = new Map<string, number>();
      for (const q of state.quizzes) for (const r of q.results) best.set(r.questionId, Math.max(best.get(r.questionId) ?? 0, r.score));
      let xp = 0;
      const reviews = { ...state.reviews };
      for (const r of clean) {
        const prev = best.get(r.questionId) ?? 0;
        if (r.score > prev) xp += Math.round(XP.question * r.score) - Math.round(XP.question * prev);
        best.set(r.questionId, Math.max(prev, r.score));
        if (!r.correct) reviews[r.questionId] = enqueueMiss(reviews[r.questionId], r.questionId, 'question', scopeId, now);
      }
      if (scopeId.startsWith('exam:')) {
        const phase = ctx?.phases.find((p) => examScopeId(p.id) === scopeId);
        const pass = (phase?.exam.passPercent ?? 70) / 100;
        const before = state.quizzes.some((q) => q.scopeId === scopeId && q.score >= pass);
        if (!before && score >= pass) xp += XP.exam;
      }
      commit({ ...state, quizzes: [...state.quizzes, attempt], reviews }, now, xp);
      return attempt;
    },

    recordExercise(exerciseId, kind, code, result: GradeResult, tags = []) {
      const now = clock(), iso = now.toISOString();
      const info = exIndex.get(exerciseId);
      const base = info?.xp ?? XP.exercise.intermediate;
      const prev = state.exercises[exerciseId];
      const score = clamp01(result.score);
      const passed = result.passed || score >= 1;
      const bestScore = Math.max(prev?.bestScore ?? 0, score);
      const xp = Math.round(base * bestScore) - Math.round(base * (prev?.bestScore ?? 0));
      const rec = {
        exerciseId, kind, bestScore, attempts: (prev?.attempts ?? 0) + 1, lastCode: code.slice(0, 200_000),
        tags: tags.length ? tags : prev?.tags ?? [], updatedAt: iso,
        ...(prev?.solvedAt ? { solvedAt: prev.solvedAt } : passed ? { solvedAt: iso } : {}),
      };
      const reviews = passed ? state.reviews : { ...state.reviews, [exerciseId]: enqueueMiss(state.reviews[exerciseId], exerciseId, 'exercise', info?.lessonId ?? exerciseId, now) };
      const drafts = { ...state.drafts };
      delete drafts[exerciseId];
      commit({ ...state, exercises: { ...state.exercises, [exerciseId]: rec }, reviews, drafts }, now, Math.max(0, xp));
    },

    saveDraft(exerciseId, code) {
      if (state.drafts[exerciseId] === code) return;
      state = { ...state, drafts: { ...state.drafts, [exerciseId]: code.slice(0, 200_000) } };
      listeners.forEach((l) => l());
      schedule();
    },

    saveProject(sub: Omit<ProjectSubmission, 'updatedAt'>) {
      const now = clock(), iso = now.toISOString();
      const rank = { 'in-progress': 0, submitted: 1, completed: 2 } as const;
      const prev = state.projects[sub.projectId];
      // status never moves backwards, so submitted/completed XP can be earned only once
      const status = prev && rank[prev.status] > rank[sub.status] ? prev.status : sub.status;
      const tier = (st: ProjectSubmission['status']) => (st === 'completed' ? XP.completed : st === 'submitted' ? XP.submitted : 0);
      const xp = Math.max(0, tier(status) - (prev ? tier(prev.status) : 0));
      commit({ ...state, projects: { ...state.projects, [sub.projectId]: { ...sub, status, updatedAt: iso } } }, now, xp);
    },

    reviewAnswered(cardId, grade) {
      const now = clock();
      const card = state.reviews[cardId];
      if (!card) return;
      const wasDue = Date.parse(card.due) <= now.getTime();
      const next: ReviewCard = gradeCard(card, grade, now);
      commit({ ...state, reviews: { ...state.reviews, [cardId]: next } }, now, wasDue ? XP.review : 0);
    },

    setNote(lessonId, md) {
      const now = clock();
      commit({ ...state, notes: { ...state.notes, [lessonId]: { md: md.slice(0, 500_000), updatedAt: now.toISOString() } } }, now);
    },

    toggleBookmark(lessonId) {
      const now = clock();
      const cur = state.bookmarks[lessonId];
      const next = cur && !cur.removed ? { at: now.toISOString(), removed: true } : { at: now.toISOString() };
      commit({ ...state, bookmarks: { ...state.bookmarks, [lessonId]: next } }, now);
    },

    setCredentialStatus(credentialId, status: CredentialStatus, extra = {}) {
      const now = clock();
      const prev = state.credentials[credentialId];
      const rec = { ...prev, ...extra, status, updatedAt: now.toISOString() };
      commit({ ...state, credentials: { ...state.credentials, [credentialId]: rec } }, now);
    },

    addStudyTime(seconds) {
      if (!Number.isFinite(seconds) || seconds <= 0) return;
      const now = clock();
      commit(state, now, 0, Math.min(seconds, MAX_SECONDS_PER_CALL));
    },

    updateSettings(patch) {
      const now = clock();
      commit({ ...state, settings: { ...state.settings, ...patch, updatedAt: now.toISOString() } }, now);
    },

    exportJson() { return buildExport(state, clock().toISOString()); },

    importJson(json) {
      const now = clock();
      const parsed = parseImport(json, now.toISOString()); // throws an Error with a learner-facing message when invalid
      const m = mergeSnapshots(state, parsed.snapshot);
      commit(m.merged, now);
      return { added: m.added, updated: m.updated, skipped: m.skipped + parsed.skipped };
    },

    connectSyncFile() { return connectFile(); },

    syncNow(opts) {
      return syncWithFile(
        () => state,
        (remote, skipped): MergeStats => {
          const m = mergeSnapshots(state, remote);
          applyingSync = true;
          try { commit(m.merged, clock()); } finally { applyingSync = false; }
          return { added: m.added, updated: m.updated, skipped: m.skipped + skipped };
        },
        () => clock().toISOString(),
        opts,
      );
    },

    resetAll() {
      state = emptySnapshot(clock().toISOString());
      listeners.forEach((l) => l());
      if (timer) { clearTimeout(timer); timer = undefined; }
      if (adapter && loaded) void adapter.save(state);
    },
  };

  /* ----- loading ----- */
  const ready: Promise<void> = adapter
    ? adapter.load().then((raw) => {
        if (raw !== undefined) {
          try {
            const { snapshot } = parseImport(JSON.stringify(raw), clock().toISOString());
            // actions taken before the load finished have newer timestamps, so they win the merge
            state = mergeSnapshots(snapshot, state).merged;
          } catch { /* corrupt stored data: keep the in-memory snapshot */ }
        }
        loaded = true;
        commit(state, clock());
        return flush();
      }).catch(() => { loaded = true; })
    : Promise.resolve();

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => { void flush(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush(); });
  }

  return {
    progress,
    ready,
    flush,
    getSnapshot: () => state,
    subscribe(cb: () => void) { listeners.add(cb); return () => { listeners.delete(cb); }; },
    /** Fires after each change the learner makes (not after a sync merges the sync file in). */
    onLocalChange(cb: () => void) { localChangeListeners.add(cb); return () => { localChangeListeners.delete(cb); }; },
    onAchievement(cb: (a: Achievement) => void) { achievementListeners.add(cb); return () => { achievementListeners.delete(cb); }; },
    /** Registers curriculum data (exercise difficulty, phase exams, phase achievements). */
    setContent(c: ContentContext) { ctx = c; exIndex = indexExercises(c); commit(state, clock()); },
    getContent: () => ctx,
  };
}

function clamp01(n: number): number { return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0; }

/* ---------------- the app-wide instance ---------------- */

const store = createProgressStore();
export const progress: ProgressActions = store.progress;
export const progressReady: Promise<void> = store.ready;
export const onAchievement = store.onAchievement;
export const registerContent = store.setContent;
export const flushProgress = store.flush;
export const getProgress = store.getSnapshot;
export const onLocalChange = store.onLocalChange;

/** Automatic sync with the connected sync file; `autoSync.start()` runs once at app start (main.tsx). */
export const autoSync = createAutoSync({
  sync: (o) => store.progress.syncNow(o),
  hasFile: hasSyncFile,
  onLocalChange: store.onLocalChange,
  ready: store.ready,
});

/** The live snapshot; the component re-renders whenever progress changes. */
export function useProgress(): ProgressSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

// Curriculum data is loaded lazily so the state module stays importable on its own (and in tests).
if (import.meta.env.MODE !== 'test') {
  void import('../content').then((c: { phases: Phase[]; projects: Project[] }) => store.setContent({ phases: c.phases, projects: c.projects })).catch(() => { /* content not available: XP falls back to defaults */ });
}
