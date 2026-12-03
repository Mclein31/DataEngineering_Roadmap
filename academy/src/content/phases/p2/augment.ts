import type { Lesson, Module } from '../../types';
import { deepen } from './deepen';
import { datesBlocks, datesMistakes, datesRefs, generatorsBlocks, generatorsMistakes, generatorsRefs, styleBlocks, styleMistakes, styleRefs } from './extra-deepen';
import { validationCliLesson, concurrencyLesson } from './extra-lessons';

function map(m: Module, id: string, fn: (l: Lesson) => Lesson): Module {
  if (!m.lessons.some((l) => l.id === id)) throw new Error('lesson not found: ' + id);
  return { ...m, lessons: m.lessons.map((l) => (l.id === id ? fn(l) : l)) };
}

export function augmentFormatsApis(m: Module): Module {
  const a = map(m, 'p2-dates-timezones', (l) => deepen(l, datesBlocks, { commonMistakes: datesMistakes, references: datesRefs }));
  const b = map(a, 'p2-generators-large-files', (l) => deepen(l, generatorsBlocks, { commonMistakes: generatorsMistakes, references: generatorsRefs }));
  return {
    ...b,
    lessons: [...b.lessons, validationCliLesson],
    objectives: [...b.objectives, 'Validate incoming rows, quarantine rejects with reasons and expose a job through an argparse CLI.'],
  };
}

export function augmentTesting(m: Module): Module {
  const a = map(m, 'p2-code-style-etl-structure', (l) => deepen(l, styleBlocks, { commonMistakes: styleMistakes, references: styleRefs }));
  return {
    ...a,
    lessons: [...a.lessons, concurrencyLesson],
    objectives: [...a.objectives, 'Choose threads, asyncio or processes for a workload and respect API rate limits with a token bucket.'],
  };
}
