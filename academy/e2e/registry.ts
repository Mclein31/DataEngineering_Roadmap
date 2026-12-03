/**
 * Looks up lessons and exercises in the real content registry (src/content) by id, so a test never repeats a title.
 * Ids are the contract: a title or a prompt may change without breaking a test, but when an id is removed the test
 * fails with a message that names it.
 */
import { phases, projects } from '../src/content';
import type { Exercise, Lesson, Module, Phase } from '../src/content/types';

export interface LessonRef {
  phase: Phase;
  module: Module;
  lesson: Lesson;
}

export function lessonById(id: string): LessonRef {
  for (const phase of phases) {
    for (const module of phase.modules) {
      const lesson = module.lessons.find((l) => l.id === id);
      if (lesson) return { phase, module, lesson };
    }
  }
  throw new Error(`e2e: lesson id "${id}" is not in src/content any more. Ids are the contract of the browser tests: restore the id or update the test.`);
}

/** Hash-router URL of a lesson, built from the registry (phase / module / lesson ids). */
export function lessonUrl(id: string): string {
  const { phase, module, lesson } = lessonById(id);
  return `#/learn/${phase.id}/${module.id}/${lesson.id}`;
}

export function exerciseById<K extends Exercise['kind'] = Exercise['kind']>(id: string, kind?: K): Extract<Exercise, { kind: K }> {
  const found = allExercises().find((e) => e.id === id);
  if (!found) {
    throw new Error(`e2e: exercise id "${id}" is not in src/content any more. Ids are the contract of the browser tests: restore the id or update the test.`);
  }
  if (kind && found.kind !== kind) {
    throw new Error(`e2e: exercise "${id}" is a ${found.kind} exercise now, the test expects ${kind}.`);
  }
  return found as Extract<Exercise, { kind: K }>;
}

function allExercises(): Exercise[] {
  const out: Exercise[] = [];
  for (const phase of phases) {
    for (const module of phase.modules) {
      for (const lesson of module.lessons) {
        for (const block of lesson.blocks) if (block.type === 'exercise') out.push(block.exercise);
      }
      if (module.assignment?.exercise) out.push(module.assignment.exercise);
    }
    out.push(...phase.exam.exercises);
  }
  for (const project of projects) if (project.autograde) out.push(project.autograde);
  return out;
}

/** The title of a lesson exercise looked up by id. */
export const exerciseTitle = (id: string): string => exerciseById(id).title;
