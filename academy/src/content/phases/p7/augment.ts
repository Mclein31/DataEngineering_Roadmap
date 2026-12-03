import type { Module, Lesson, Reference } from '../../types';
import { deepen } from './deepen';
import { orchestratorsLesson, orchestratorModuleQuiz } from './m2-l4-orchestrators';
import {
  schedL2Blocks, schedL2Mistakes, schedL2Refs,
  dbtL1Blocks, dbtL1Mistakes, dbtL1Refs,
  qualityL1Blocks, qualityL1Refs,
  olDeepBlocks, olDeepMistakes, olDeepRefs, olModuleQuiz,
  tfL2Blocks, tfL2Refs, tfL2Mistakes,
} from './extra-deepen';
import { dbtL2Blocks, dbtL2Mistakes, dbtL3Blocks, dbtL3Refs, airflowL3Blocks, airflowL3Refs, cicdL1Blocks, cicdL1Refs, obsL2Blocks, olL3Blocks, olL3Refs, olLessonMeta } from './extra-ops-index';

/** Insert blocks right AFTER the first block that matches `pred` (used where `deepen` would place them too late). */
function insertAfter(lesson: Lesson, pred: (b: Lesson['blocks'][number]) => boolean, blocks: Lesson['blocks'], extra: { references?: Reference[]; commonMistakes?: string[] } = {}): Lesson {
  const at = lesson.blocks.findIndex(pred);
  if (at === -1) throw new Error('anchor block not found in ' + lesson.id);
  return {
    ...lesson,
    minutes: lesson.minutes + Math.round(blocks.filter((b) => b.type === 'text').length * 6),
    blocks: [...lesson.blocks.slice(0, at + 1), ...blocks, ...lesson.blocks.slice(at + 1)],
    references: [...lesson.references, ...(extra.references ?? [])],
    commonMistakes: [...lesson.commonMistakes, ...(extra.commonMistakes ?? [])],
  };
}

function map(m: Module, id: string, fn: (l: Lesson) => Lesson): Module {
  if (!m.lessons.some((l) => l.id === id)) throw new Error('lesson not found: ' + id);
  return { ...m, lessons: m.lessons.map((l) => (l.id === id ? fn(l) : l)) };
}

const isText = (b: Lesson['blocks'][number]) => b.type === 'text';
const isTextWith = (needle: string) => (b: Lesson['blocks'][number]) => b.type === 'text' && b.md.includes(needle);

export const augmentAirflow = (m: Module): Module => {
  const withL2 = map(m, 'p7-m2-l2-scheduling-assets-backfills', (l) =>
    insertAfter(l, isText, schedL2Blocks, { references: schedL2Refs, commonMistakes: schedL2Mistakes }),
  );
  const withL3 = map(withL2, 'p7-m2-l3-resilience-idempotency-testing', (l) => deepen(l, airflowL3Blocks, { references: airflowL3Refs }));
  return {
    ...withL3,
    lessons: [...withL3.lessons, orchestratorsLesson],
    quiz: [...withL3.quiz, ...orchestratorModuleQuiz],
    objectives: [...withL3.objectives, 'Decide when a pipeline needs an orchestrator, compare Airflow with Dagster, Prefect, Kestra, managed services and cron/systemd timers, and build a retrying mini-scheduler.'],
  };
};

export const augmentDbt = (m: Module) =>
  map(
    map(
      map(m, 'p7-m3-l1-elt-dbt-project-ref-source', (l) =>
        insertAfter(l, isTextWith('Running dbt locally at zero cost'), dbtL1Blocks, { references: dbtL1Refs, commonMistakes: dbtL1Mistakes }),
      ),
      'p7-m3-l2-materializations-incremental',
      (l) => deepen(l, dbtL2Blocks, { commonMistakes: dbtL2Mistakes }),
    ),
    'p7-m3-l3-tests-snapshots-docs-lineage',
    (l) => deepen(l, dbtL3Blocks, { references: dbtL3Refs }),
  );

export const augmentQuality = (m: Module): Module => {
  const withQ1 = map(m, 'p7-m4-l1-quality-gates-contracts', (l) => deepen(l, qualityL1Blocks, { references: qualityL1Refs }));
  const withObs = map(withQ1, 'p7-m4-l2-observability-logging-alerting', (l) => deepen(l, obsL2Blocks));
  // Lineage lesson: concept text + first quiz, then the new "what makes lineage trustworthy" blocks, then the hands-on part.
  const blocks = [...olL3Blocks.slice(0, 2), ...olDeepBlocks, ...olL3Blocks.slice(2)];
  const lesson: Lesson = {
    ...olLessonMeta,
    minutes: olLessonMeta.minutes + 12,
    commonMistakes: [...olLessonMeta.commonMistakes, ...olDeepMistakes],
    blocks,
    references: [...olL3Refs, ...olDeepRefs],
    tier: 'browser',
  };
  return {
    ...withObs,
    lessons: [...withObs.lessons, lesson],
    quiz: [...withObs.quiz, ...olModuleQuiz],
    objectives: [...withObs.objectives, 'Build a lineage graph and blast-radius analysis from OpenLineage run events.'],
  };
};

export const augmentCicd = (m: Module) =>
  map(
    map(m, 'p7-m5-l1-git-actions-environments', (l) => deepen(l, cicdL1Blocks, { references: cicdL1Refs })),
    'p7-m5-l2-terraform-iac',
    (l) => deepen(l, tfL2Blocks, { references: tfL2Refs, commonMistakes: tfL2Mistakes }),
  );
