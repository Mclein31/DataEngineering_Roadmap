import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { SqlExercise } from '../../content/types';
import type { GradeResult } from '../../engines/types';
import { getProgress, progress } from '../../state';
import { ActionBar, TaskPane } from './ExerciseParts';
import { useExercise, type GradeOutcome } from './useExercise';

const ex: SqlExercise = {
  kind: 'sql',
  id: 'exam-ex-1',
  title: 'Count orders',
  prompt: 'Count the rows in `orders`.',
  starter: 'select 1',
  hints: ['Use count(*).', 'Group nothing.'],
  solution: 'select count(*) from orders',
  solutionExplanation: 'EXPLANATION-MARKER count(*) counts every row.',
  difficulty: 'beginner',
  datasets: [],
  checks: [],
};
const failed: GradeResult = { score: 0.5, passed: false, checks: [] };

let outcome: GradeOutcome | null = null;

function Harness({ examMode }: { examMode: boolean }) {
  const st = useExercise(ex, undefined, { examMode });
  return (
    <div>
      <TaskPane ex={ex} st={st} solutionLanguage="sql" />
      <ActionBar ex={ex} st={st} running={false} grading={false} onCheck={() => undefined} onReset={() => undefined} />
      <button type="button" onClick={() => { outcome = st.recordGrade(failed, 'select 2'); }}>grade</button>
      <button type="button" onClick={() => { st.revealHint(); st.showSolution(); }}>force</button>
    </div>
  );
}

beforeEach(() => {
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(),
  });
  // A learner who already opened every hint and the solution while practising must not see them in the exam.
  localStorage.setItem('academy:workbench:hints:exam-ex-1', '2');
  localStorage.setItem('academy:workbench:solution:exam-ex-1', 'assisted');
  outcome = null;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('exam mode', () => {
  it('practice mode offers Hint and Solution (control)', () => {
    render(<Harness examMode={false} />);
    expect(screen.getByRole('button', { name: /Hint/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Solution/ })).toBeTruthy();
    expect(screen.getByText('Use count(*).')).toBeTruthy(); // already revealed in practice
  });

  it('hides Hint, Solution, revealed hints and the explanation', () => {
    render(<Harness examMode />);
    expect(screen.queryByRole('button', { name: /Hint/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Solution/ })).toBeNull();
    expect(screen.queryByText('Use count(*).')).toBeNull();
    expect(screen.getByText(/Count the rows in/)).toBeTruthy();
    // Even when a caller forces them, nothing opens.
    act(() => screen.getByRole('button', { name: 'force' }).click());
    expect(screen.queryByText('Use count(*).')).toBeNull();
    expect(screen.queryByText(/EXPLANATION-MARKER/)).toBeNull();
    expect(screen.queryByText('select count(*) from orders')).toBeNull();
    expect(screen.queryByRole('region', { name: /Solution/ })).toBeNull();
    expect(screen.queryByRole('region', { name: /Hints/ })).toBeNull();
  });

  it('does not write the attempt to the exercise record, but still returns the result', () => {
    const spy = vi.spyOn(progress, 'recordExercise');
    render(<Harness examMode />);
    act(() => screen.getByRole('button', { name: 'grade' }).click());
    expect(spy).not.toHaveBeenCalled();
    expect(getProgress().exercises['exam-ex-1']).toBeUndefined();
    expect(outcome?.result).toEqual(failed);
    expect(outcome?.xpGained).toBe(0);
  });

  it('practice mode still records the attempt', () => {
    const spy = vi.spyOn(progress, 'recordExercise');
    render(<Harness examMode={false} />);
    act(() => screen.getByRole('button', { name: 'grade' }).click());
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('region names include the exercise title so they stay unique', () => {
    render(<Harness examMode={false} />);
    expect(screen.getByRole('region', { name: 'Hints for Count orders' })).toBeTruthy();
  });
});
