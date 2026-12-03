import type { Lesson, Module, Phase } from '../types';
import m1 from './p3/m1-database-fundamentals';
import m2 from './p3/m2-sql-fundamentals';
import m3 from './p3/m3-joins-aggregation';
import m4 from './p3/m4-advanced-querying';
import m5 from './p3/m5-database-design';
import m6 from './p3/m6-performance-admin';
import { p3Exam } from './p3/exam';
import setOperations from './p3/m3-set-operations';
import partitioning from './p3/m6-partitioning';
import { deepenA } from './p3/deepen';
import { deepenB } from './p3/deepen-b';
import { deepenC } from './p3/deepen-c';
import { deepenD } from './p3/deepen-d';
import { deepenE } from './p3/deepen-e';
import type { Deepening } from './p3/deepen';

// A lesson can be deepened by several files (for example deepen.ts and deepen-e.ts); the extra blocks are concatenated.
function mergeDeepenings(...sources: Record<string, Deepening>[]): Record<string, Deepening> {
  const out: Record<string, Deepening> = {};
  for (const src of sources) {
    for (const [id, d] of Object.entries(src)) {
      const prev = out[id];
      out[id] = prev
        ? {
            minutes: prev.minutes + d.minutes,
            objectives: [...prev.objectives, ...d.objectives],
            blocks: [...prev.blocks, ...d.blocks],
            commonMistakes: [...(prev.commonMistakes ?? []), ...(d.commonMistakes ?? [])],
            references: [...(prev.references ?? []), ...(d.references ?? [])],
          }
        : d;
    }
  }
  return out;
}

const deepen = mergeDeepenings(deepenA, deepenB, deepenC, deepenD, deepenE);

// Audit additions: a set-operations lesson after the join-pitfalls lesson, and a partitioning/VACUUM lesson
// before the local-administration lesson. `deepen` appends extra teaching blocks to the thinnest lessons.
function insertAfter(mod: Module, afterId: string, lesson: Lesson): Module {
  const i = mod.lessons.findIndex((l) => l.id === afterId);
  return { ...mod, lessons: [...mod.lessons.slice(0, i + 1), lesson, ...mod.lessons.slice(i + 1)] };
}
function deepenModule(mod: Module): Module {
  return {
    ...mod,
    lessons: mod.lessons.map((l) => {
      const extra = deepen[l.id];
      return extra ? { ...l, minutes: l.minutes + extra.minutes, objectives: [...l.objectives, ...extra.objectives], blocks: [...l.blocks, ...extra.blocks], commonMistakes: [...l.commonMistakes, ...(extra.commonMistakes ?? [])], references: [...l.references, ...(extra.references ?? [])] } : l;
    }),
  };
}

const phase: Phase = {
  id: 'p3-sql-databases',
  number: 3,
  title: 'Databases & Advanced SQL',
  tagline: 'Think in sets, query anything, design schemas that stay correct and fast.',
  description:
    'Learn how relational databases work and how to talk to them fluently. You start with why databases exist and how PostgreSQL stores and protects data, then build real SQL skill: filtering, NULL logic, joins, aggregation, subqueries, CTEs, window functions and JSONB. Finally you design schemas with keys and normalization, write DDL and DML, and make queries fast with indexes, execution plans, transactions, security and routine administration. Every exercise runs real PostgreSQL (PGlite, in your browser) on the Kestrel Goods e-commerce data.',
  objectives: [
    'Explain how a DBMS stores, protects and serves data (pages, WAL, MVCC) and choose between OLTP/OLAP and SQL/NoSQL',
    'Write correct SELECT queries, including NULL-safe filtering, sorting, pagination and CASE expressions',
    'Combine tables with every join type and avoid fan-out and duplicate bugs in aggregations',
    'Use subqueries, CTEs, recursive CTEs, window functions and JSONB to answer real analytical questions',
    'Design normalized schemas with keys and constraints and change them safely with DDL, DML, upserts and views',
    'Speed up queries with indexes and EXPLAIN, reason about transactions and locking, and apply roles, privileges and backups',
  ],
  prerequisites: ['p1-foundations', 'p2-python', 'Comfortable with a terminal and basic data concepts (rows, columns, files)'],
  estimatedHours: 88,
  modules: ([
    m1,
    m2,
    m3,
    m4,
    m5,
    m6,
  ] as Module[]).map((m): Module => {
    if (m.id === 'p3-m3-joins-aggregation')
      return {
        ...insertAfter(m, 'p3-join-pitfalls-grouping-sets', setOperations),
        quiz: [
          ...m.quiz,
          {
            kind: 'mcq',
            id: 'p3-q-m3-setop-intersect',
            prompt: 'Which operator returns only the rows that appear in BOTH of two result sets, without duplicates?',
            options: ['UNION ALL', 'INTERSECT', 'EXCEPT', 'CROSS JOIN'],
            answer: 1,
            explanation: 'INTERSECT keeps rows present in both queries and removes duplicates. UNION ALL stacks everything, EXCEPT subtracts the second set from the first, and CROSS JOIN pairs every row with every row.',
            tags: ['sql-set-operations'],
          },
          {
            kind: 'truefalse',
            id: 'p3-q-m3-setop-null',
            prompt: 'UNION, INTERSECT and EXCEPT treat two NULLs in the same column position as equal when comparing rows.',
            answer: true,
            explanation: 'Set operations use "not distinct" comparison, unlike `=`. That is why EXCEPT is a NULL-safe way to find missing rows.',
            tags: ['sql-set-operations', 'sql-null'],
          },
        ],
      };
    if (m.id === 'p3-m6-performance-admin')
      return {
        ...insertAfter(m, 'p3-database-security', partitioning),
        quiz: [
          ...m.quiz,
          {
            kind: 'mcq',
            id: 'p3-q-m6-partition-drop',
            prompt: 'Why is dropping an old partition better than `DELETE`-ing the same rows from one big table?',
            options: [
              'It is a metadata operation: no dead tuples, no giant WAL stream and the disk space is returned immediately',
              'DELETE is not allowed on large tables',
              'Partitions cannot contain dead tuples because VACUUM is disabled',
              'It encrypts the data first',
            ],
            answer: 0,
            explanation: 'DELETE creates dead tuples that VACUUM must clean and leaves the file size unchanged. DROP/DETACH of a partition removes whole files at once.',
            tags: ['sql-partitioning', 'postgres-vacuum'],
          },
          {
            kind: 'fill',
            id: 'p3-q-m6-vacuum-full',
            prompt: 'Plain VACUUM marks space reusable inside the file. To return it to the operating system you need a table rewrite such as VACUUM ___ (which takes an exclusive lock).',
            answers: [['FULL']],
            explanation: 'VACUUM FULL rewrites the table into a new compact file under an ACCESS EXCLUSIVE lock. REPACK (PostgreSQL 19) and the pg_repack extension do the same with less blocking.',
            tags: ['postgres-vacuum', 'postgres-bloat'],
          },
        ],
      };
    return m;
  }).map(deepenModule),
  exam: p3Exam,
  requiredProjects: ['inventory-db', 'ecommerce-analytics-db'],
};

export default phase;
