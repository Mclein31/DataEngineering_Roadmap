import type { Module, Lesson } from '../../types';
import { deepen } from './deepen';
import { dbtL2Blocks, dbtL2Mistakes, dbtL3Blocks, dbtL3Refs, airflowL3Blocks, airflowL3Refs, cicdL1Blocks, cicdL1Refs, obsL2Blocks, olL3Blocks, olL3Refs, olLessonMeta } from './extra-ops-index';

function map(m: Module, id: string, fn: (l: Lesson) => Lesson): Module {
  if (!m.lessons.some((l) => l.id === id)) throw new Error('lesson not found: ' + id);
  return { ...m, lessons: m.lessons.map((l) => (l.id === id ? fn(l) : l)) };
}

export const augmentAirflow = (m: Module) =>
  map(m, 'p7-m2-l3-resilience-idempotency-testing', (l) => deepen(l, airflowL3Blocks, { references: airflowL3Refs }));

export const augmentDbt = (m: Module) =>
  map(
    map(m, 'p7-m3-l2-materializations-incremental', (l) => deepen(l, dbtL2Blocks, { commonMistakes: dbtL2Mistakes })),
    'p7-m3-l3-tests-snapshots-docs-lineage',
    (l) => deepen(l, dbtL3Blocks, { references: dbtL3Refs }),
  );

export const augmentQuality = (m: Module): Module => {
  const withObs = map(m, 'p7-m4-l2-observability-logging-alerting', (l) => deepen(l, obsL2Blocks));
  const lesson: Lesson = { ...olLessonMeta, blocks: olL3Blocks, references: olL3Refs, tier: 'browser' };
  return { ...withObs, lessons: [...withObs.lessons, lesson], objectives: [...withObs.objectives, 'Build a lineage graph and blast-radius analysis from OpenLineage run events.'] };
};

export const augmentCicd = (m: Module) =>
  map(m, 'p7-m5-l1-git-actions-environments', (l) => deepen(l, cicdL1Blocks, { references: cicdL1Refs }));
