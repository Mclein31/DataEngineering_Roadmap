/**
 * Structural validation of the whole curriculum (fast: no engines run here).
 * Whether every exercise actually grades correctly is proven by `scripts/validate-content.ts`
 * (see scripts/README.md).
 */
import { describe, expect, it } from 'vitest';
import { credentials, phases, projects } from './index';
import type { Exercise, Lesson, LessonBlock, Question } from './types';
import { datasetCatalog } from '../engines/sql/catalog';

/* ------------------------------ collectors ------------------------------ */

interface Located<T> {
  item: T;
  where: string;
}

function allQuestions(): Located<Question>[] {
  const out: Located<Question>[] = [];
  for (const ph of phases) {
    for (const m of ph.modules) {
      for (const l of m.lessons) {
        for (const b of l.blocks) if (b.type === 'quiz') for (const q of b.questions) out.push({ item: q, where: `${ph.id}/${m.id}/${l.id}` });
      }
      for (const q of m.quiz) out.push({ item: q, where: `${ph.id}/${m.id}/module quiz` });
    }
    for (const q of ph.exam.questions) out.push({ item: q, where: `${ph.id}/exam` });
  }
  return out;
}

function allExercises(): Located<Exercise>[] {
  const out: Located<Exercise>[] = [];
  for (const ph of phases) {
    for (const m of ph.modules) {
      for (const l of m.lessons) {
        for (const b of l.blocks) if (b.type === 'exercise') out.push({ item: b.exercise, where: `${ph.id}/${m.id}/${l.id}` });
      }
      if (m.assignment?.exercise) out.push({ item: m.assignment.exercise, where: `${ph.id}/${m.id}/assignment` });
    }
    for (const e of ph.exam.exercises) out.push({ item: e, where: `${ph.id}/exam` });
  }
  for (const p of projects) if (p.autograde) out.push({ item: p.autograde, where: `project ${p.id}` });
  return out;
}

function allLessons(): Located<Lesson>[] {
  return phases.flatMap((ph) => ph.modules.flatMap((m) => m.lessons.map((l) => ({ item: l, where: `${ph.id}/${m.id}/${l.id}` }))));
}

/** Every Markdown string in the curriculum, with where it lives. */
function allMarkdown(): Located<string>[] {
  const out: Located<string>[] = [];
  const add = (s: string | undefined, where: string) => {
    if (typeof s === 'string') out.push({ item: s, where });
  };
  const addQuestion = (q: Question, where: string) => {
    add(q.prompt, `${where} ${q.id}`);
    add(q.explanation, `${where} ${q.id}`);
    if (q.kind === 'mcq') q.options.forEach((o) => add(o, `${where} ${q.id}`));
  };
  const addExercise = (e: Exercise, where: string) => {
    add(e.prompt, `${where} ${e.id}`);
    add(e.solutionExplanation, `${where} ${e.id}`);
  };
  const addBlock = (b: LessonBlock, where: string) => {
    if (b.type === 'text' || b.type === 'callout') add(b.md, where);
    else if (b.type === 'quiz') b.questions.forEach((q) => addQuestion(q, where));
    else addExercise(b.exercise, where);
  };
  for (const ph of phases) {
    add(ph.description, ph.id);
    for (const m of ph.modules) {
      for (const l of m.lessons) l.blocks.forEach((b) => addBlock(b, `${ph.id}/${m.id}/${l.id}`));
      m.quiz.forEach((q) => addQuestion(q, `${ph.id}/${m.id}`));
      if (m.assignment) {
        add(m.assignment.md, `${ph.id}/${m.id}/assignment`);
        if (m.assignment.exercise) addExercise(m.assignment.exercise, `${ph.id}/${m.id}/assignment`);
      }
    }
    ph.exam.questions.forEach((q) => addQuestion(q, `${ph.id}/exam`));
    ph.exam.exercises.forEach((e) => addExercise(e, `${ph.id}/exam`));
  }
  for (const p of projects) {
    add(p.problem, `project ${p.id}`);
    p.tasks.forEach((t) => add(t.md, `project ${p.id}`));
    if (p.autograde) addExercise(p.autograde, `project ${p.id}`);
  }
  return out;
}

function duplicates(ids: string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const id of ids) (seen.has(id) ? dup : seen).add(id);
  return [...dup];
}

const blankCount = (prompt: string) => (prompt.match(/_{3,}/g) ?? []).length;

/* ------------------------------ tests ------------------------------ */

describe('phases', () => {
  it('has 9 phases numbered 1..9 in order', () => {
    expect(phases.map((p) => p.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('has unique, kebab-case ids that start with the phase number', () => {
    expect(duplicates(phases.map((p) => p.id))).toEqual([]);
    for (const p of phases) {
      expect(p.id, p.id).toMatch(/^p\d+(-[a-z0-9]+)+$/);
      expect(p.id.startsWith(`p${p.number}-`), `${p.id} should start with p${p.number}-`).toBe(true);
    }
  });

  it('has globally unique module and lesson ids', () => {
    expect(duplicates(phases.flatMap((p) => p.modules.map((m) => m.id)))).toEqual([]);
    expect(duplicates(phases.flatMap((p) => p.modules.flatMap((m) => m.lessons.map((l) => l.id))))).toEqual([]);
  });

  it('gives every phase modules, objectives, an exam and sane numbers', () => {
    for (const p of phases) {
      expect(p.modules.length, `${p.id} modules`).toBeGreaterThan(0);
      expect(p.objectives.length, `${p.id} objectives`).toBeGreaterThan(0);
      expect(p.estimatedHours, `${p.id} hours`).toBeGreaterThan(0);
      expect(p.exam.minutes, `${p.id} exam minutes`).toBeGreaterThan(0);
      expect(p.exam.passPercent, `${p.id} pass %`).toBeGreaterThan(0);
      expect(p.exam.passPercent, `${p.id} pass %`).toBeLessThanOrEqual(100);
      expect(p.exam.questions.length + p.exam.exercises.length, `${p.id} exam items`).toBeGreaterThan(0);
      for (const m of p.modules) {
        expect(m.lessons.length, `${m.id} lessons`).toBeGreaterThan(0);
        expect(m.quiz.length, `${m.id} module quiz`).toBeGreaterThan(0);
        expect(m.objectives.length, `${m.id} objectives`).toBeGreaterThan(0);
      }
    }
  });

  it('only requires projects that exist (and that belong to a phase ≤ this one)', () => {
    const byId = new Map(projects.map((p) => [p.id, p]));
    for (const ph of phases) {
      for (const id of ph.requiredProjects) {
        const proj = byId.get(id);
        expect(proj, `${ph.id} requires unknown project "${id}"`).toBeDefined();
        if (proj) expect(proj.phase, `${ph.id} requires "${id}" of phase ${proj.phase}`).toBeLessThanOrEqual(ph.number);
      }
    }
  });
});

describe('lessons', () => {
  it('have an objective, a reference, a quiz block and a realistic duration', () => {
    for (const { item: l, where } of allLessons()) {
      expect(l.objectives.length, `${where} objectives`).toBeGreaterThanOrEqual(1);
      expect(l.references.length, `${where} references`).toBeGreaterThanOrEqual(1);
      expect(l.blocks.some((b) => b.type === 'quiz' && b.questions.length > 0), `${where} needs a quiz block`).toBe(true);
      expect(l.minutes, `${where} minutes`).toBeGreaterThan(0);
      expect(l.summary.trim().length, `${where} summary`).toBeGreaterThan(0);
    }
  });
});

describe('references', () => {
  it('are https URLs that parse, with a title', () => {
    const refs = [
      ...allLessons().flatMap(({ item: l, where }) => l.references.map((r) => ({ r, where }))),
    ];
    expect(refs.length).toBeGreaterThan(0);
    for (const { r, where } of refs) {
      expect(r.title.trim().length, `${where} reference title`).toBeGreaterThan(0);
      let u: URL | null = null;
      try {
        u = new URL(r.url);
      } catch {
        /* reported below */
      }
      expect(u, `${where}: "${r.url}" does not parse`).not.toBeNull();
      expect(u?.protocol, `${where}: ${r.url} must be https`).toBe('https:');
      expect(u?.hostname.includes('.'), `${where}: ${r.url} has no real host`).toBe(true);
    }
  });
});

describe('questions', () => {
  const qs = allQuestions();

  it('exist in volume and have globally unique ids', () => {
    expect(qs.length).toBeGreaterThan(100);
    expect(duplicates(qs.map((q) => q.item.id))).toEqual([]);
  });

  it('have a prompt and an explanation', () => {
    for (const { item: q, where } of qs) {
      expect(q.prompt.trim().length, `${where} ${q.id} prompt`).toBeGreaterThan(0);
      expect(q.explanation.trim().length, `${where} ${q.id} explanation`).toBeGreaterThan(0);
    }
  });

  it('MCQ answers point at real options (multi-select arrays too)', () => {
    for (const { item: q, where } of qs) {
      if (q.kind !== 'mcq') continue;
      const tag = `${where} ${q.id}`;
      expect(q.options.length, `${tag} needs ≥ 2 options`).toBeGreaterThanOrEqual(2);
      expect(new Set(q.options.map((o) => o.trim())).size, `${tag} has duplicate options`).toBe(q.options.length);
      for (const o of q.options) expect(o.trim().length, `${tag} has an empty option`).toBeGreaterThan(0);
      const answers = Array.isArray(q.answer) ? q.answer : [q.answer];
      expect(answers.length, `${tag} has no answer`).toBeGreaterThan(0);
      expect(new Set(answers).size, `${tag} repeats an answer index`).toBe(answers.length);
      if (Array.isArray(q.answer)) expect(q.answer.length, `${tag} multi-select needs ≥ 2 correct options`).toBeGreaterThanOrEqual(2);
      for (const a of answers) {
        expect(Number.isInteger(a) && a >= 0 && a < q.options.length, `${tag}: answer ${a} outside 0..${q.options.length - 1}`).toBe(true);
      }
      // a multi-select must not mark every option correct
      expect(answers.length, `${tag} marks every option as correct`).toBeLessThan(q.options.length);
    }
  });

  it('true/false answers are booleans', () => {
    for (const { item: q, where } of qs) if (q.kind === 'truefalse') expect(typeof q.answer, `${where} ${q.id}`).toBe('boolean');
  });

  it('fill-in-the-blank: one answer list per ___ and no empty answers', () => {
    for (const { item: q, where } of qs) {
      if (q.kind !== 'fill') continue;
      const tag = `${where} ${q.id}`;
      expect(q.answers.length, `${tag} has no answers`).toBeGreaterThan(0);
      expect(blankCount(q.prompt), `${tag}: ${blankCount(q.prompt)} blank(s) in the prompt vs ${q.answers.length} answer list(s)`).toBe(q.answers.length);
      for (const [i, list] of q.answers.entries()) {
        expect(list.length, `${tag} blank ${i + 1} has no accepted answer`).toBeGreaterThan(0);
        for (const a of list) expect(a.trim().length, `${tag} blank ${i + 1} has an empty answer`).toBeGreaterThan(0);
      }
    }
  });
});

describe('exercises', () => {
  const exs = allExercises();
  const datasetKeys = new Set(datasetCatalog.map((d) => d.key));

  it('exist in volume and have globally unique ids', () => {
    expect(exs.length).toBeGreaterThan(100);
    expect(duplicates(exs.map((e) => e.item.id))).toEqual([]);
  });

  it('have ≥ 3 hints, a solution and an explanation', () => {
    for (const { item: e, where } of exs) {
      const tag = `${where} ${e.id}`;
      expect(e.hints.length, `${tag} needs ≥ 3 hints`).toBeGreaterThanOrEqual(3);
      for (const h of e.hints) expect(h.trim().length, `${tag} has an empty hint`).toBeGreaterThan(0);
      expect(e.solution.trim().length, `${tag} solution`).toBeGreaterThan(0);
      expect(e.solutionExplanation.trim().length, `${tag} solutionExplanation`).toBeGreaterThan(0);
      expect(e.prompt.trim().length, `${tag} prompt`).toBeGreaterThan(0);
      expect(e.title.trim().length, `${tag} title`).toBeGreaterThan(0);
      expect(e.solution.trim(), `${tag}: the solution is identical to the starter`).not.toBe(e.starter.trim());
    }
  });

  it('have at least one check/test, each named, with positive weights', () => {
    for (const { item: e, where } of exs) {
      const tag = `${where} ${e.id}`;
      const checks = e.kind === 'python' ? e.tests : e.checks;
      expect(checks.length, `${tag} needs ≥ 1 check`).toBeGreaterThanOrEqual(1);
      expect(duplicates(checks.map((c) => c.name)), `${tag} has duplicate check names`).toEqual([]);
      for (const c of checks) {
        expect(c.name.trim().length, `${tag} has an unnamed check`).toBeGreaterThan(0);
        const w = (c as { weight?: number }).weight;
        if (w !== undefined) expect(Number.isFinite(w) && w > 0, `${tag} [${c.name}] weight ${w} must be > 0`).toBe(true);
      }
    }
  });

  it('SQL exercises use datasets that exist, and every check has its query', () => {
    for (const { item: e, where } of exs) {
      if (e.kind !== 'sql') continue;
      const tag = `${where} ${e.id}`;
      for (const k of e.datasets) expect(datasetKeys.has(k), `${tag}: unknown dataset "${k}" (valid: ${[...datasetKeys].join(', ')})`).toBe(true);
      for (const c of e.checks) {
        if (c.type === 'resultMatches') expect(c.expected.trim().length, `${tag} [${c.name}] expected query`).toBeGreaterThan(0);
        else expect(c.query.trim().length, `${tag} [${c.name}] assert query`).toBeGreaterThan(0);
      }
    }
  });

  it('Python exercises have non-empty test code and no empty file paths', () => {
    for (const { item: e, where } of exs) {
      if (e.kind !== 'python') continue;
      const tag = `${where} ${e.id}`;
      for (const t of e.tests) expect(t.code.trim().length, `${tag} [${t.name}] test code`).toBeGreaterThan(0);
      for (const p of Object.keys(e.files ?? {})) expect(p.trim().length, `${tag} has an empty file path`).toBeGreaterThan(0);
    }
  });

  it('CLI exercises have a filesystem, absolute cwd and checks with paths/text', () => {
    for (const { item: e, where } of exs) {
      if (e.kind !== 'cli') continue;
      const tag = `${where} ${e.id}`;
      if (e.cwd) expect(e.cwd.startsWith('/'), `${tag} cwd must be absolute`).toBe(true);
      for (const c of e.checks) {
        if ('path' in c) expect(c.path.trim().length, `${tag} [${c.name}] path`).toBeGreaterThan(0);
        if (c.type === 'fileContains' || c.type === 'outputContains') expect(c.text.length, `${tag} [${c.name}] text`).toBeGreaterThan(0);
      }
    }
  });
});

describe('projects', () => {
  it('have globally unique ids and valid phase / required-by links', () => {
    expect(projects.length).toBeGreaterThan(0);
    expect(duplicates(projects.map((p) => p.id))).toEqual([]);
    for (const p of projects) {
      expect(Number.isInteger(p.phase) && p.phase >= 1 && p.phase <= 9, `${p.id} phase ${p.phase}`).toBe(true);
    }
  });

  it('have a rubric that sums to exactly 100', () => {
    for (const p of projects) {
      expect(p.rubric.length, `${p.id} rubric`).toBeGreaterThan(0);
      for (const r of p.rubric) expect(r.points, `${p.id} rubric "${r.criterion}"`).toBeGreaterThan(0);
      expect(p.rubric.reduce((s, r) => s + r.points, 0), `${p.id} rubric total`).toBe(100);
    }
  });

  it('are complete: problem, objectives, requirements, tasks, outputs, architecture, files', () => {
    for (const p of projects) {
      expect(p.problem.trim().length, `${p.id} problem`).toBeGreaterThan(0);
      expect(p.objectives.length, `${p.id} objectives`).toBeGreaterThan(0);
      expect(p.requirements.length, `${p.id} requirements`).toBeGreaterThan(0);
      expect(p.tasks.length, `${p.id} tasks`).toBeGreaterThan(0);
      expect(p.testing.length, `${p.id} testing`).toBeGreaterThan(0);
      expect(p.expectedOutputs.length, `${p.id} expectedOutputs`).toBeGreaterThan(0);
      expect(p.technologies.length, `${p.id} technologies`).toBeGreaterThan(0);
      expect(p.architecture.trim().length, `${p.id} architecture`).toBeGreaterThan(0);
      expect(Object.keys(p.starterFiles).length, `${p.id} starterFiles`).toBeGreaterThan(0);
      for (const [path, content] of Object.entries(p.starterFiles)) {
        expect(path.trim().length, `${p.id} has an empty starter file path`).toBeGreaterThan(0);
        expect(content.length, `${p.id} starter file ${path} is empty`).toBeGreaterThan(0);
      }
    }
  });

  it('use datasets that exist', () => {
    const keys = new Set(datasetCatalog.map((d) => d.key));
    for (const p of projects) for (const k of p.datasets ?? []) expect(keys.has(k), `${p.id}: unknown dataset "${k}"`).toBe(true);
  });

  it('are required by at least one phase milestone (no orphan projects)', () => {
    const required = new Set(phases.flatMap((ph) => ph.requiredProjects));
    const orphans = projects.filter((p) => !required.has(p.id)).map((p) => p.id);
    expect(orphans, 'projects no phase requires').toEqual([]);
  });
});

describe('mermaid diagrams', () => {
  it('no ```mermaid block in any Markdown field is empty', () => {
    let blocks = 0;
    for (const { item: md, where } of allMarkdown()) {
      for (const m of md.matchAll(/```mermaid[^\S\n]*\n([\s\S]*?)```/g)) {
        blocks++;
        expect(m[1].trim().length, `${where}: empty mermaid block`).toBeGreaterThan(0);
      }
      // an opened mermaid fence that never closes
      const opens = (md.match(/```mermaid/g) ?? []).length;
      const closes = (md.match(/```mermaid[^\S\n]*\n[\s\S]*?```/g) ?? []).length;
      expect(closes, `${where}: unterminated mermaid fence`).toBe(opens);
    }
    expect(blocks).toBeGreaterThan(0);
  });

  it('every project architecture starts with a Mermaid diagram keyword', () => {
    const start = /^(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(-v2)?|erDiagram|gantt|journey|pie|mindmap|timeline|gitGraph|C4Context|quadrantChart|requirementDiagram|block-beta|architecture-beta)\b/;
    for (const p of projects) {
      const src = p.architecture.replace(/^\s*```mermaid\s*/, '').replace(/^\s*(%%.*\n|---[\s\S]*?---\s*\n|%%\{[\s\S]*?\}%%\s*\n)*/, '').trim();
      expect(start.test(src), `${p.id} architecture does not start with a diagram keyword: "${src.slice(0, 30)}"`).toBe(true);
    }
  });
});

describe('credentials', () => {
  it('have globally unique ids', () => {
    expect(credentials.length).toBeGreaterThan(0);
    expect(duplicates(credentials.map((c) => c.id))).toEqual([]);
  });

  it('level and free agree: only level 1 is free', () => {
    for (const c of credentials) {
      expect([1, 2, 3], `${c.id} level`).toContain(c.level);
      expect(c.free, `${c.id}: free=${c.free} but level=${c.level}`).toBe(c.level === 1);
      if (c.free) expect(/free|\$0|usd 0/i.test(c.cost), `${c.id}: free credential but cost is "${c.cost}"`).toBe(true);
    }
  });

  it('carry an ISO costVerifiedOn date that is a real, non-future day', () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const c of credentials) {
      expect(/^\d{4}-\d{2}-\d{2}$/.test(c.costVerifiedOn), `${c.id}: "${c.costVerifiedOn}" is not YYYY-MM-DD`).toBe(true);
      const d = new Date(`${c.costVerifiedOn}T00:00:00Z`);
      expect(Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== c.costVerifiedOn, `${c.id}: ${c.costVerifiedOn} is not a real date`).toBe(false);
      expect(c.costVerifiedOn <= today, `${c.id}: verified on a future date ${c.costVerifiedOn}`).toBe(true);
    }
  });

  it('have an https official URL, outcomes and valid related phases', () => {
    for (const c of credentials) {
      let u: URL | null = null;
      try {
        u = new URL(c.url);
      } catch {
        /* reported below */
      }
      expect(u, `${c.id}: "${c.url}" does not parse`).not.toBeNull();
      expect(u?.protocol, `${c.id}: ${c.url} must be https`).toBe('https:');
      expect(c.outcomes.length, `${c.id} outcomes`).toBeGreaterThan(0);
      expect(c.prepHours, `${c.id} prepHours`).toBeGreaterThan(0);
      expect(c.relatedPhases.length, `${c.id} relatedPhases`).toBeGreaterThan(0);
      for (const n of c.relatedPhases) expect(n >= 1 && n <= 9 && Number.isInteger(n), `${c.id}: phase ${n}`).toBe(true);
    }
  });
});
