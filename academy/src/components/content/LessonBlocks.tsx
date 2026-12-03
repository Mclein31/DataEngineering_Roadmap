/** Renders a lesson's blocks in order (teaching and doing interleaved) and derives the lesson outline. */
import type { Lesson } from '../../content/types';
import { outline } from '../../lib/markdown';
import { Callout } from './Callout';
import { ExerciseBlock } from './ExerciseBlock';
import { Markdown } from './Markdown';
import { QuizBlock } from './QuizBlock';

export const blockId = (i: number) => `block-${i}`;

export interface LessonOutlineItem {
  id: string; // element id to scroll to
  label: string;
  kind: 'heading' | 'quiz' | 'exercise';
  depth: number; // 1 = top level
  /** Ids of the check(s) inside this item, for done marks. */
  checkIds?: string[];
}

function quizTitle(n: number, count: number): string {
  return count > 1 ? `Check your understanding (${n} of ${count})` : 'Check your understanding';
}

export function lessonOutline(lesson: Lesson): LessonOutlineItem[] {
  const items: LessonOutlineItem[] = [];
  const quizCount = lesson.blocks.filter((b) => b.type === 'quiz').length;
  let quizN = 0;
  lesson.blocks.forEach((b, i) => {
    if (b.type === 'text') {
      for (const h of outline(b.md, 2)) items.push({ id: h.id, label: h.text, kind: 'heading', depth: h.depth });
    } else if (b.type === 'quiz') {
      quizN++;
      items.push({ id: blockId(i), label: quizTitle(quizN, quizCount), kind: 'quiz', depth: 1, checkIds: b.questions.map((q) => q.id) });
    } else if (b.type === 'exercise') {
      items.push({ id: blockId(i), label: b.exercise.title, kind: 'exercise', depth: 1, checkIds: [b.exercise.id] });
    }
  });
  return items;
}

export function LessonBlocks({ lesson }: { lesson: Lesson }) {
  let quizN = 0;
  const quizCount = lesson.blocks.filter((b) => b.type === 'quiz').length;
  return (
    <div className="lesson-blocks">
      {lesson.blocks.map((b, i) => {
        switch (b.type) {
          case 'text':
            return <Markdown key={i} md={b.md} />;
          case 'callout':
            return <Callout key={i} tone={b.tone} title={b.title} md={b.md} />;
          case 'quiz':
            quizN++;
            return (
              <div key={i} id={blockId(i)} className="block-anchor">
                <QuizBlock questions={b.questions} scopeId={lesson.id} title={quizTitle(quizN, quizCount)} />
              </div>
            );
          case 'exercise':
            return (
              <div key={i} id={blockId(i)} className="block-anchor">
                <ExerciseBlock exercise={b.exercise} tier={lesson.tier} />
              </div>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
