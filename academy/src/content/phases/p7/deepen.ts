import type { Lesson, LessonBlock, Reference } from '../../types';

/**
 * Audit helper (Phase 7): adds teaching blocks to an existing lesson right BEFORE its first
 * hands-on exercise (so the new explanation is read before the practice), and appends
 * references / common mistakes. Keeps the original lesson object untouched.
 */
export function deepen(
  lesson: Lesson,
  blocks: LessonBlock[],
  extra: { references?: Reference[]; commonMistakes?: string[]; troubleshooting?: { problem: string; fix: string }[] } = {},
): Lesson {
  const at = lesson.blocks.findIndex((b) => b.type === 'exercise');
  const idx = at === -1 ? lesson.blocks.length : at;
  return {
    ...lesson,
    minutes: lesson.minutes + Math.round(blocks.filter((b) => b.type === 'text').length * 6),
    blocks: [...lesson.blocks.slice(0, idx), ...blocks, ...lesson.blocks.slice(idx)],
    references: [...lesson.references, ...(extra.references ?? [])],
    commonMistakes: [...lesson.commonMistakes, ...(extra.commonMistakes ?? [])],
    troubleshooting: [...(lesson.troubleshooting ?? []), ...(extra.troubleshooting ?? [])],
  };
}
