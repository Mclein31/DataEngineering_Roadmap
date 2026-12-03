/**
 * Phase exam: scoring and the running attempt.
 * A running attempt is kept in localStorage so a reload or a closed tab resumes with the clock still
 * running; an attempt whose time ran out while the learner was away is submitted on return.
 */
import type { Phase } from '../content/types';
import type { QuestionResult } from '../state';
import { emptyResponse, gradeQuestion, toResult, type Grade, type Response } from './quiz';

export interface RunningExam {
  phaseId: string;
  startedAt: number; // epoch ms
  responses: Record<string, Response>;
  /** Best grade per coding task within this attempt (0..1). */
  exercises: Record<string, number>;
}

const key = (phaseId: string) => `academy-exam:${phaseId}`;

export function loadRunning(phaseId: string): RunningExam | null {
  try {
    const raw = localStorage.getItem(key(phaseId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<RunningExam>;
    if (v.phaseId !== phaseId || typeof v.startedAt !== 'number' || !Number.isFinite(v.startedAt)) return null;
    return {
      phaseId,
      startedAt: v.startedAt,
      responses: v.responses && typeof v.responses === 'object' ? v.responses : {},
      exercises: v.exercises && typeof v.exercises === 'object' ? v.exercises : {},
    };
  } catch {
    return null;
  }
}

export function saveRunning(r: RunningExam): void {
  try {
    localStorage.setItem(key(r.phaseId), JSON.stringify(r));
  } catch {
    /* storage full or blocked: the attempt still works until the tab closes */
  }
}

export function clearRunning(phaseId: string): void {
  try {
    localStorage.removeItem(key(phaseId));
  } catch {
    /* ignore */
  }
}

export const examDurationMs = (phase: Phase) => Math.max(1, phase.exam.minutes) * 60_000;

export interface ExamScore {
  results: QuestionResult[];
  grades: Record<string, Grade>;
  score: number; // 0..1, every question and coding task weighs the same
}

/** Grade a whole attempt. Unanswered questions and untried coding tasks score 0. */
export function scoreExam(phase: Phase, responses: Record<string, Response>, exercises: Record<string, number>): ExamScore {
  const grades: Record<string, Grade> = {};
  const results: QuestionResult[] = [];
  for (const q of phase.exam.questions) {
    const r = responses[q.id];
    const g = gradeQuestion(q, r && r.kind === emptyResponse(q).kind ? r : emptyResponse(q));
    grades[q.id] = g;
    results.push(toResult(q, g));
  }
  for (const ex of phase.exam.exercises) {
    const score = Math.max(0, Math.min(1, exercises[ex.id] ?? 0));
    results.push({ questionId: ex.id, correct: score >= 1, score, tags: ex.tags ?? [] });
  }
  const score = results.length ? results.reduce((a, r) => a + r.score, 0) / results.length : 0;
  return { results, grades, score };
}
