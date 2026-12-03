import type { Lesson, Module } from '../../types';
import { deepen } from './deepen';
import { datesBlocks, datesMistakes, datesRefs, generatorsBlocks, generatorsMistakes, generatorsRefs, styleBlocks, styleMistakes, styleRefs } from './extra-deepen';
import { validationCliLesson, concurrencyLesson } from './extra-lessons';
import { m3ExtraQuiz, m5ExtraQuiz, withFollowup } from './followup';

function map(m: Module, id: string, fn: (l: Lesson) => Lesson): Module {
  if (!m.lessons.some((l) => l.id === id)) throw new Error('lesson not found: ' + id);
  return { ...m, lessons: m.lessons.map((l) => (l.id === id ? fn(l) : l)) };
}

export function augmentFormatsApis(m: Module): Module {
  const a = map(m, 'p2-dates-timezones', (l) => deepen(l, datesBlocks, { commonMistakes: datesMistakes, references: datesRefs }));
  const b = map(a, 'p2-generators-large-files', (l) => deepen(l, generatorsBlocks, { commonMistakes: generatorsMistakes, references: generatorsRefs }));
  return withFollowup({
    ...b,
    lessons: [...b.lessons, validationCliLesson],
    objectives: [...b.objectives, 'Validate incoming rows with hand-written checks and Pydantic v2, quarantine rejects with reasons and expose a job through an argparse CLI.'],
    quiz: [...b.quiz, ...m3ExtraQuiz],
  });
}

export function augmentTesting(m: Module): Module {
  const a = map(m, 'p2-code-style-etl-structure', (l) => deepen(l, styleBlocks, { commonMistakes: styleMistakes, references: styleRefs }));
  return withFollowup({
    ...a,
    lessons: [...a.lessons, concurrencyLesson],
    objectives: [...a.objectives, 'Choose threads, asyncio or processes for a workload, run bounded asyncio fetches with retries, and respect API rate limits with a token bucket.'],
    quiz: [...a.quiz, ...m5ExtraQuiz],
  });
}

/** Modules without other augmentations only receive the follow-up blocks. */
export const augmentFollowup = withFollowup;
