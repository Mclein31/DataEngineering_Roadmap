/**
 * Per-exercise learner state: code + draft autosave, hints used, solution viewing, grading record and XP feedback.
 * Progress (drafts, attempts, best score, XP) lives in the shared store; hint/solution flags are small UI facts kept
 * in localStorage per exercise.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Exercise } from '../../content/types';
import type { GradeResult } from '../../engines/types';
import { XP, getProgress, progress, useProgress } from '../../state';
import { SOLUTION_FREE_AFTER_ATTEMPTS } from './HintsPanel';

const LS = 'academy:workbench:';

function readLs(key: string): string | null {
  try {
    return localStorage.getItem(LS + key);
  } catch {
    return null;
  }
}
function writeLs(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(LS + key);
    else localStorage.setItem(LS + key, value);
  } catch {
    /* storage full or blocked: the flag only lives for this visit */
  }
}

export const exerciseXp = (ex: Exercise): number => ex.xp ?? XP.exercise[ex.difficulty];

export type SaveState = 'idle' | 'pending' | 'saved';

export interface GradeOutcome {
  result: GradeResult;
  xpGained: number;
  /** Passed after viewing the solution, before ever solving it. */
  assisted: boolean;
  firstSolve: boolean;
  wasSolved: boolean;
}

export interface UseExerciseOptions {
  /**
   * Exam attempt: hints and the solution stay closed, and a graded attempt is not written to the exercise record
   * (no per-attempt XP, no "solved" mark, no review card carrying the answer). The exam page records the result once,
   * when the exam is submitted.
   */
  examMode?: boolean;
}

export function useExercise(ex: Exercise, initialCode?: (draftOrLast: string | undefined) => string, opts: UseExerciseOptions = {}) {
  const examMode = !!opts.examMode;
  const snap = useProgress();
  // In an exam the code of an earlier practice run (its last graded answer, possibly the solution) is not pre-filled.
  const record = examMode ? undefined : snap.exercises[ex.id];
  const stored = snap.drafts[ex.id] ?? record?.lastCode;
  const pick = useCallback((v: string | undefined) => (initialCode ? initialCode(v) : v ?? ex.starter), [initialCode, ex.starter]);

  const [code, setCodeState] = useState(() => pick(stored));
  const touched = useRef(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(code);
  latest.current = code;

  // The store hydrates from IndexedDB after the first render: adopt the saved draft until the learner types.
  useEffect(() => {
    if (!touched.current) setCodeState(pick(stored));
  }, [stored, pick]);

  // Switching to another exercise in the same component resets the local state.
  const idRef = useRef(ex.id);
  useEffect(() => {
    if (idRef.current === ex.id) return;
    idRef.current = ex.id;
    touched.current = false;
    setCodeState(pick(stored));
    setSaveState('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex.id]);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!touched.current) return;
    progress.saveDraft(ex.id, latest.current);
    setSaveState('saved');
  }, [ex.id]);

  useEffect(() => () => {
    // Save on unmount (navigating away mid-edit).
    if (timer.current) {
      clearTimeout(timer.current);
      if (touched.current) progress.saveDraft(ex.id, latest.current);
    }
  }, [ex.id]);

  const setCode = useCallback((next: string) => {
    touched.current = true;
    latest.current = next;
    setCodeState(next);
    setSaveState('pending');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      progress.saveDraft(ex.id, latest.current);
      setSaveState('saved');
    }, 800);
  }, [ex.id]);

  /* ---- hints ---- */
  const storedHints = () => (examMode ? 0 : Math.min(ex.hints.length, Number(readLs(`hints:${ex.id}`) ?? 0) || 0));
  const [hintsUsed, setHintsUsed] = useState(storedHints);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setHintsUsed(storedHints()), [ex.id, ex.hints.length, examMode]);
  const revealHint = useCallback(() => {
    if (examMode) return;
    setHintsUsed((n) => {
      const next = Math.min(ex.hints.length, n + 1);
      writeLs(`hints:${ex.id}`, String(next));
      return next;
    });
  }, [ex.id, ex.hints.length, examMode]);

  /* ---- solution ---- */
  // 'assisted' = viewed before the exercise was ever solved (solving afterwards earns no XP).
  const [solutionFlag, setSolutionFlag] = useState<string | null>(() => (examMode ? null : readLs(`solution:${ex.id}`)));
  useEffect(() => setSolutionFlag(examMode ? null : readLs(`solution:${ex.id}`)), [ex.id, examMode]);
  const [solutionOpen, setSolutionOpen] = useState(false);
  useEffect(() => setSolutionOpen(false), [ex.id]);
  const attempts = record?.attempts ?? 0;
  const solved = !!record?.solvedAt;
  const solutionUnlocked = solved || attempts >= SOLUTION_FREE_AFTER_ATTEMPTS;
  const assisted = solutionFlag === 'assisted';

  const showSolution = useCallback(() => {
    if (examMode) return;
    setSolutionOpen(true);
    if (!solved && !solutionFlag) {
      writeLs(`solution:${ex.id}`, 'assisted');
      setSolutionFlag('assisted');
    }
  }, [ex.id, solved, solutionFlag, examMode]);

  /* ---- grading ---- */
  const recordGrade = useCallback((result: GradeResult, submittedCode: string): GradeOutcome => {
    if (examMode) {
      // Keep the code on screen and the draft saved; the exam page owns the score.
      flush();
      return { result, xpGained: 0, assisted: false, firstSolve: false, wasSolved: false };
    }
    const now = getProgress();
    const prev = now.exercises[ex.id]?.bestScore ?? 0;
    const wasSolved = !!now.exercises[ex.id]?.solvedAt;
    const isAssisted = assisted && !wasSolved;
    // The store awards XP for any improvement of the best score. After peeking at the solution the improvement is
    // withheld: the attempt, and a pass, are still recorded (the exercise counts as solved) but the best score — and
    // with it the XP — stays where it was.
    const recorded: GradeResult = isAssisted ? { ...result, score: Math.min(result.score, prev) } : result;
    const base = exerciseXp(ex);
    const xpGained = isAssisted ? 0 : Math.max(0, Math.round(base * Math.max(prev, result.score)) - Math.round(base * prev));
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    touched.current = true; // the store deletes the draft; keep the code that is on screen
    progress.recordExercise(ex.id, ex.kind, submittedCode, recorded, ex.tags ?? []);
    setSaveState('idle');
    return { result, xpGained, assisted: isAssisted, firstSolve: result.passed && !wasSolved, wasSolved };
  }, [ex, assisted, examMode, flush]);

  return {
    examMode,
    record,
    code,
    setCode,
    saveState,
    saveNow: flush,
    hintsUsed,
    revealHint,
    attempts,
    solved,
    solutionUnlocked,
    solutionOpen: examMode ? false : solutionOpen,
    showSolution,
    hideSolution: () => setSolutionOpen(false),
    assisted: assisted && !solved,
    recordGrade,
    resetTouched: () => {
      touched.current = true;
    },
  };
}
