/** Curriculum lookups, routes and derived states (locked / available / in-progress / complete). */
import type { Exercise, Lesson, Module, Phase, Question } from '../content/types';
import {
  examPassed,
  lessonStatus,
  moduleCompletion,
  phaseCompletion,
  phaseMilestoneEarned,
  phaseUnlocked,
  type ProgressSnapshot,
} from '../state';

/* ---------------- routes ---------------- */

export const phasePath = (phaseId: string) => `/learn/${phaseId}`;
export const modulePath = (phaseId: string, moduleId: string) => `/learn/${phaseId}/${moduleId}`;
export const lessonPath = (phaseId: string, moduleId: string, lessonId: string) =>
  `/learn/${phaseId}/${moduleId}/${lessonId}`;
export const examPath = (phaseId: string) => `/exam/${phaseId}`;

/* ---------------- index ---------------- */

export interface LessonEntry {
  phase: Phase;
  module: Module;
  lesson: Lesson;
  order: number; // position in the whole curriculum
  path: string;
}
export interface ModuleEntry {
  phase: Phase;
  module: Module;
  path: string;
}
export interface QuestionEntry {
  question: Question;
  scope: string; // human label, e.g. "Lesson: Window functions"
  path: string; // where it is taught
}
export interface ExerciseEntry {
  exercise: Exercise;
  scope: string;
  path: string;
}

export interface CurriculumIndex {
  phases: Phase[];
  phaseById: Map<string, Phase>;
  moduleById: Map<string, ModuleEntry>;
  lessonById: Map<string, LessonEntry>;
  lessons: LessonEntry[];
  questionById: Map<string, QuestionEntry>;
  exerciseById: Map<string, ExerciseEntry>;
  /** lower-cased tag → lessons that practise it */
  lessonsByTag: Map<string, LessonEntry[]>;
}

const cache = new WeakMap<Phase[], CurriculumIndex>();

export function buildIndex(phases: Phase[]): CurriculumIndex {
  const hit = cache.get(phases);
  if (hit) return hit;
  const idx: CurriculumIndex = {
    phases,
    phaseById: new Map(),
    moduleById: new Map(),
    lessonById: new Map(),
    lessons: [],
    questionById: new Map(),
    exerciseById: new Map(),
    lessonsByTag: new Map(),
  };
  const addTag = (tag: string, entry: LessonEntry) => {
    const t = tag.trim().toLowerCase();
    if (!t) return;
    const list = idx.lessonsByTag.get(t) ?? [];
    if (!list.includes(entry)) list.push(entry);
    idx.lessonsByTag.set(t, list);
  };
  for (const phase of phases) {
    idx.phaseById.set(phase.id, phase);
    for (const module of phase.modules ?? []) {
      const mPath = modulePath(phase.id, module.id);
      idx.moduleById.set(module.id, { phase, module, path: mPath });
      for (const lesson of module.lessons ?? []) {
        const entry: LessonEntry = {
          phase,
          module,
          lesson,
          order: idx.lessons.length,
          path: lessonPath(phase.id, module.id, lesson.id),
        };
        idx.lessons.push(entry);
        idx.lessonById.set(lesson.id, entry);
        for (const block of lesson.blocks ?? []) {
          if (block.type === 'quiz') {
            for (const q of block.questions) {
              idx.questionById.set(q.id, { question: q, scope: lesson.title, path: entry.path });
              q.tags?.forEach((t) => addTag(t, entry));
            }
          } else if (block.type === 'exercise') {
            idx.exerciseById.set(block.exercise.id, { exercise: block.exercise, scope: lesson.title, path: entry.path });
            block.exercise.tags?.forEach((t) => addTag(t, entry));
          }
        }
      }
      for (const q of module.quiz ?? []) {
        idx.questionById.set(q.id, { question: q, scope: `${module.title} quiz`, path: mPath });
      }
      if (module.assignment?.exercise) {
        const ex = module.assignment.exercise;
        idx.exerciseById.set(ex.id, { exercise: ex, scope: module.assignment.title, path: mPath });
      }
    }
    for (const q of phase.exam?.questions ?? []) {
      if (!idx.questionById.has(q.id)) {
        idx.questionById.set(q.id, { question: q, scope: `Phase ${phase.number} exam`, path: examPath(phase.id) });
      }
    }
    for (const ex of phase.exam?.exercises ?? []) {
      if (!idx.exerciseById.has(ex.id)) {
        idx.exerciseById.set(ex.id, { exercise: ex, scope: `Phase ${phase.number} exam`, path: examPath(phase.id) });
      }
    }
  }
  cache.set(phases, idx);
  return idx;
}

export function neighbours(idx: CurriculumIndex, lessonId: string): { prev?: LessonEntry; next?: LessonEntry } {
  const e = idx.lessonById.get(lessonId);
  if (!e) return {};
  return { prev: idx.lessons[e.order - 1], next: idx.lessons[e.order + 1] };
}

/* ---------------- lesson gates ---------------- */

export interface LessonChecks {
  questionIds: string[];
  exerciseIds: string[];
}

export function lessonChecks(lesson: Lesson): LessonChecks {
  const questionIds: string[] = [];
  const exerciseIds: string[] = [];
  for (const b of lesson.blocks ?? []) {
    if (b.type === 'quiz') b.questions.forEach((q) => questionIds.push(q.id));
    else if (b.type === 'exercise') exerciseIds.push(b.exercise.id);
  }
  return { questionIds, exerciseIds };
}

/** Questions this scope has a recorded answer for. */
export function answeredQuestions(s: ProgressSnapshot, scopeId: string): Set<string> {
  const set = new Set<string>();
  for (const q of s.quizzes) if (q.scopeId === scopeId) q.results.forEach((r) => set.add(r.questionId));
  return set;
}

/** How many of the lesson's inline checks are attempted (quiz questions answered + exercises submitted). */
export function lessonCheckProgress(s: ProgressSnapshot, lesson: Lesson): { attempted: number; total: number } {
  const { questionIds, exerciseIds } = lessonChecks(lesson);
  const answered = answeredQuestions(s, lesson.id);
  const attempted =
    questionIds.filter((id) => answered.has(id)).length +
    exerciseIds.filter((id) => (s.exercises[id]?.attempts ?? 0) > 0).length;
  return { attempted, total: questionIds.length + exerciseIds.length };
}

/* ---------------- states ---------------- */

export type PathState = 'locked' | 'available' | 'in-progress' | 'complete';

export const STATE_LABEL: Record<PathState, string> = {
  locked: 'Locked',
  available: 'Available',
  'in-progress': 'In progress',
  complete: 'Complete',
};

/** Best recorded score (0..1) for a quiz scope (lesson, module or `exam:<phaseId>`), or null if never attempted. */
export function bestScore(s: ProgressSnapshot, scopeId: string): number | null {
  let best: number | null = null;
  for (const q of s.quizzes) if (q.scopeId === scopeId) best = Math.max(best ?? 0, q.score);
  return best;
}

export function moduleQuizPassed(s: ProgressSnapshot, module: Module): boolean {
  if (!module.quiz?.length) return true;
  return s.quizzes.some((q) => q.scopeId === module.id && q.score >= 0.7);
}

export function moduleState(s: ProgressSnapshot, module: Module): PathState {
  const c = moduleCompletion(s, module);
  if (c.total > 0 && c.done === c.total && moduleQuizPassed(s, module)) return 'complete';
  const touched =
    module.lessons.some((l) => lessonStatus(s, l.id) !== 'not-started') ||
    s.quizzes.some((q) => q.scopeId === module.id);
  return touched || c.done > 0 ? 'in-progress' : 'available';
}

export function phaseState(s: ProgressSnapshot, phase: Phase, phases: Phase[]): PathState {
  const c = phaseCompletion(s, phase);
  const milestone = phaseMilestoneEarned(s, phase);
  if (milestone && (c.total === 0 || c.done === c.total)) return 'complete';
  const started =
    c.done > 0 ||
    phase.modules.some((m) => m.lessons.some((l) => lessonStatus(s, l.id) !== 'not-started')) ||
    s.quizzes.some((q) => q.scopeId === `exam:${phase.id}`);
  if (started) return 'in-progress';
  return phaseUnlocked(s, phase, phases) ? 'available' : 'locked';
}

export { examPassed };

/** Total realistic study minutes of a module's lessons. */
export const moduleMinutes = (m: Module) => m.lessons.reduce((a, l) => a + (l.minutes || 0), 0);
export const phaseMinutes = (p: Phase) => p.modules.reduce((a, m) => a + moduleMinutes(m), 0);
export const phaseLessonCount = (p: Phase) => p.modules.reduce((a, m) => a + m.lessons.length, 0);

/** Plain-language prerequisites, with phase ids resolved to titles. */
export function describePrerequisites(phase: Phase, idx: CurriculumIndex): { label: string; path?: string }[] {
  return (phase.prerequisites ?? []).map((p) => {
    const ref = idx.phaseById.get(p);
    return ref ? { label: `Phase ${ref.number}: ${ref.title}`, path: phasePath(ref.id) } : { label: p };
  });
}
