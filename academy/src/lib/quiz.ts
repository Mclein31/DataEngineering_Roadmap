/** Pure grading for knowledge-check questions (mcq single/multi, true/false, fill-in-the-blank). */
import type { Question } from '../content/types';
import type { QuestionResult } from '../state';
import { countBlanks } from './markdown';

export type Response =
  | { kind: 'mcq'; selected: number[] }
  | { kind: 'truefalse'; value: boolean | null }
  | { kind: 'fill'; values: string[] };

export interface Grade {
  correct: boolean;
  score: number; // 0..1 partial credit
  /** Per option (mcq) or per blank (fill): was this part right? */
  parts: boolean[];
}

export const isMulti = (q: Question): boolean => q.kind === 'mcq' && Array.isArray(q.answer);

export const correctOptions = (q: Question): number[] =>
  q.kind === 'mcq' ? (Array.isArray(q.answer) ? q.answer : [q.answer]) : [];

export function emptyResponse(q: Question): Response {
  if (q.kind === 'mcq') return { kind: 'mcq', selected: [] };
  if (q.kind === 'truefalse') return { kind: 'truefalse', value: null };
  return { kind: 'fill', values: Array.from({ length: Math.max(countBlanks(q.prompt), q.answers.length) }, () => '') };
}

/** Whether the learner has given enough of an answer to check it. */
export function isAnswered(q: Question, r: Response): boolean {
  if (q.kind === 'mcq' && r.kind === 'mcq') return r.selected.length > 0;
  if (q.kind === 'truefalse' && r.kind === 'truefalse') return r.value !== null;
  if (q.kind === 'fill' && r.kind === 'fill') return r.values.some((v) => v.trim() !== '');
  return false;
}

const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

export function gradeQuestion(q: Question, r: Response): Grade {
  if (q.kind === 'mcq') {
    const selected = r.kind === 'mcq' ? r.selected : [];
    const right = new Set(correctOptions(q));
    const parts = q.options.map((_, i) => right.has(i) === selected.includes(i));
    if (!isMulti(q)) {
      const ok = selected.length === 1 && right.has(selected[0]);
      return { correct: ok, score: ok ? 1 : 0, parts };
    }
    // Multi-select partial credit: each correct pick earns a share, each wrong pick costs one.
    const hits = selected.filter((i) => right.has(i)).length;
    const misses = selected.filter((i) => !right.has(i)).length;
    const score = right.size === 0 ? 0 : Math.max(0, (hits - misses) / right.size);
    const correct = hits === right.size && misses === 0;
    return { correct, score: correct ? 1 : Math.min(score, 0.99), parts };
  }
  if (q.kind === 'truefalse') {
    const ok = r.kind === 'truefalse' && r.value === q.answer;
    return { correct: ok, score: ok ? 1 : 0, parts: [ok] };
  }
  const values = r.kind === 'fill' ? r.values : [];
  const parts = q.answers.map((accepted, i) => {
    const v = normalize(values[i] ?? '');
    return v !== '' && accepted.some((a) => normalize(a) === v);
  });
  const hits = parts.filter(Boolean).length;
  const score = q.answers.length === 0 ? 0 : hits / q.answers.length;
  return { correct: score === 1, score, parts };
}

export function toResult(q: Question, g: Grade): QuestionResult {
  return { questionId: q.id, correct: g.correct, score: g.score, tags: q.tags ?? [] };
}

/** The correct answer written out, for feedback after a wrong attempt. */
export function answerText(q: Question): string {
  if (q.kind === 'mcq') return correctOptions(q).map((i) => q.options[i]).join(' · ');
  if (q.kind === 'truefalse') return q.answer ? 'True' : 'False';
  return q.answers.map((a) => a[0] ?? '').join(' · ');
}
