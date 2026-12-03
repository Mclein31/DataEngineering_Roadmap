/** Every coding exercise in the curriculum, flattened for the challenge list and the practice overview. */
import type { Difficulty, Exercise, Phase, Project } from '../../content/types';

export type ExerciseSource = 'lesson' | 'assignment' | 'exam' | 'project';

export interface ChallengeEntry {
  exercise: Exercise;
  phase: Phase | null;
  source: ExerciseSource;
  /** Where it appears, e.g. the lesson title. */
  where: string;
  /** Route of the lesson/module/project it belongs to. */
  path: string;
  order: number;
}

const DIFF_ORDER: Record<Difficulty, number> = { beginner: 0, intermediate: 1, advanced: 2 };
export const DIFFICULTIES: Difficulty[] = ['beginner', 'intermediate', 'advanced'];
export const KINDS = ['sql', 'python', 'cli'] as const;
export type Kind = (typeof KINDS)[number];

const cache = new WeakMap<Phase[], ChallengeEntry[]>();

export function collectChallenges(phases: Phase[], projects: Project[] = []): ChallengeEntry[] {
  const hit = cache.get(phases);
  if (hit) return hit;
  const out: ChallengeEntry[] = [];
  const seen = new Set<string>();
  const add = (e: Omit<ChallengeEntry, 'order'>) => {
    if (!e.exercise?.id || seen.has(e.exercise.id)) return;
    if (!KINDS.includes(e.exercise.kind)) return;
    seen.add(e.exercise.id);
    out.push({ ...e, order: out.length });
  };
  for (const phase of phases) {
    for (const module of phase.modules ?? []) {
      for (const lesson of module.lessons ?? []) {
        for (const block of lesson.blocks ?? []) {
          if (block.type === 'exercise') {
            add({ exercise: block.exercise, phase, source: 'lesson', where: lesson.title, path: `/learn/${phase.id}/${module.id}/${lesson.id}` });
          }
        }
      }
      if (module.assignment?.exercise) {
        add({ exercise: module.assignment.exercise, phase, source: 'assignment', where: module.assignment.title, path: `/learn/${phase.id}/${module.id}` });
      }
    }
    for (const ex of phase.exam?.exercises ?? []) {
      add({ exercise: ex, phase, source: 'exam', where: `Phase ${phase.number} exam`, path: `/exam/${phase.id}` });
    }
  }
  for (const p of projects) {
    if (p.autograde) {
      add({ exercise: p.autograde, phase: phases.find((ph) => ph.number === p.phase) ?? null, source: 'project', where: p.title, path: `/projects/${p.id}` });
    }
  }
  cache.set(phases, out);
  return out;
}

export function sortChallenges(list: ChallengeEntry[], by: 'curriculum' | 'difficulty' | 'title'): ChallengeEntry[] {
  const copy = [...list];
  if (by === 'difficulty') copy.sort((a, b) => DIFF_ORDER[a.exercise.difficulty] - DIFF_ORDER[b.exercise.difficulty] || a.order - b.order);
  else if (by === 'title') copy.sort((a, b) => a.exercise.title.localeCompare(b.exercise.title));
  else copy.sort((a, b) => a.order - b.order);
  return copy;
}

export interface Counts {
  total: number;
  byKind: Record<Kind, number>;
  byDifficulty: Record<Difficulty, number>;
  grid: Record<Kind, Record<Difficulty, number>>;
}

export function countChallenges(list: ChallengeEntry[]): Counts {
  const zero = (): Record<Difficulty, number> => ({ beginner: 0, intermediate: 0, advanced: 0 });
  const c: Counts = {
    total: 0,
    byKind: { sql: 0, python: 0, cli: 0 },
    byDifficulty: zero(),
    grid: { sql: zero(), python: zero(), cli: zero() },
  };
  for (const e of list) {
    const k = e.exercise.kind;
    const d = e.exercise.difficulty;
    c.total++;
    c.byKind[k]++;
    if (d in c.byDifficulty) {
      c.byDifficulty[d]++;
      c.grid[k][d]++;
    }
  }
  return c;
}

export const challengePath = (id: string) => `/practice/challenges/${encodeURIComponent(id)}`;
