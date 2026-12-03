/** Pieces shared by the SQL, Python and CLI workbenches: the task pane, the action bar and the grade note. */
import { useEffect, useState, type ReactNode } from 'react';
import type { Exercise } from '../../content/types';
import { ConfirmSolutionDialog, HintsList, SolutionBlock } from './HintsPanel';
import { Prose } from './Prose';
import type { GradeOutcome } from './useExercise';
import type { useExercise } from './useExercise';
import { ENTER, MOD, SHIFT } from './WorkbenchFrame';
import { IconBulb, IconCheck, IconEye, IconPlay, IconReset, IconStop } from './icons';

type ExState = ReturnType<typeof useExercise>;

export function TaskPane({
  ex,
  st,
  solutionLanguage,
  onCopyToEditor,
  extraTab,
}: {
  ex: Exercise;
  st: ExState;
  solutionLanguage: 'sql' | 'python' | 'bash';
  onCopyToEditor?: () => void;
  /** A second tab next to "Task" (the SQL schema). */
  extraTab?: { id: string; label: string; content: ReactNode; onOpen?: () => void };
}) {
  const [tab, setTab] = useState<'task' | string>('task');
  // A revealed hint or the solution appears in the Task tab, so bring it forward.
  useEffect(() => setTab('task'), [st.hintsUsed, st.solutionOpen]);
  const taskBody = (
    <>
      <Prose md={ex.prompt} className="wb-prompt" />
      {!st.examMode && <HintsList hints={ex.hints} used={st.hintsUsed} onReveal={st.revealHint} title={ex.title} />}
      {!st.examMode && st.solutionOpen && (
        <SolutionBlock
          title={ex.title}
          solution={ex.solution}
          explanation={ex.solutionExplanation}
          language={solutionLanguage}
          onCopyToEditor={onCopyToEditor}
          noXp={st.assisted}
        />
      )}
    </>
  );
  if (!extraTab) return <div className="wb-task-scroll">{taskBody}</div>;
  const tabId = (id: string) => `wb-${ex.id}-tab-${id}`;
  const panelId = (id: string) => `wb-${ex.id}-panel-${id}`;
  return (
    <>
      <div className="tabs wb-task-tabs" role="tablist" aria-label="Exercise panes">
        {[{ id: 'task', label: 'Task' }, { id: extraTab.id, label: extraTab.label }].map((t) => (
          <button
            key={t.id}
            id={tabId(t.id)}
            type="button"
            role="tab"
            className="tab"
            aria-selected={tab === t.id}
            aria-controls={panelId(t.id)}
            onClick={() => {
              setTab(t.id);
              if (t.id === extraTab.id) extraTab.onOpen?.();
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="wb-task-scroll" role="tabpanel" id={panelId(tab)} aria-labelledby={tabId(tab)}>
        {tab === 'task' ? taskBody : extraTab.content}
      </div>
    </>
  );
}

export function ActionBar({
  ex,
  st,
  running,
  grading,
  onRun,
  onStop,
  onCheck,
  onReset,
  runLabel = 'Run',
  canRun = true,
  busyLabel,
}: {
  ex: Exercise;
  st: ExState;
  running: boolean;
  grading: boolean;
  onRun?: () => void;
  /** Python: replaces Run while code is running. */
  onStop?: () => void;
  onCheck: () => void;
  onReset: () => void;
  runLabel?: string;
  canRun?: boolean;
  busyLabel?: string;
}) {
  const [confirm, setConfirm] = useState(false);
  const hintsLeft = ex.hints.length - st.hintsUsed;
  return (
    <div className="wb-actions">
      <div className="wb-actions-aux">
        {!st.examMode && ex.hints.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={st.revealHint} disabled={hintsLeft === 0} title={hintsLeft === 0 ? 'All hints shown' : 'Reveal the next hint'}>
            <IconBulb />
            Hint
            <span className="wb-count tabular">
              {st.hintsUsed}/{ex.hints.length}
            </span>
          </button>
        )}
        {!st.examMode && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-pressed={st.solutionOpen}
            onClick={() => {
              if (st.solutionOpen) st.hideSolution();
              else if (st.solutionUnlocked) st.showSolution();
              else setConfirm(true);
            }}
          >
            <IconEye />
            {st.solutionOpen ? 'Hide solution' : 'Solution'}
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onReset} title="Restore the starter code and a fresh environment">
          <IconReset />
          Reset
        </button>
      </div>
      <div className="wb-actions-main">
        {busyLabel && <span className="wb-busy" aria-hidden="true">{busyLabel}</span>}
        {onRun && (running && onStop ? (
          <button type="button" className="btn btn-danger btn-sm" onClick={onStop}>
            <IconStop />
            Stop
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onRun}
            disabled={!canRun || running || grading}
            aria-keyshortcuts="Meta+Enter Control+Enter"
            title={`${runLabel} without grading (${MOD}${ENTER})`}
          >
            <IconPlay />
            {running ? 'Running…' : runLabel}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={onCheck}
          disabled={grading || running}
          aria-keyshortcuts="Shift+Meta+Enter Shift+Control+Enter"
          title={`Grade your answer (${SHIFT}${MOD}${ENTER})`}
        >
          <IconCheck />
          {grading ? 'Checking…' : 'Check'}
        </button>
      </div>
      {!st.examMode && (
        <ConfirmSolutionDialog
          open={confirm}
          attempts={st.attempts}
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            st.showSolution();
          }}
        />
      )}
    </div>
  );
}

/** What the last grade meant for progress: XP gained, no XP after viewing the solution, or already solved. */
export function GradeNote({ outcome }: { outcome: GradeOutcome | null }) {
  if (!outcome) return null;
  const { result, xpGained, assisted, wasSolved } = outcome;
  if (result.passed && assisted) return <p>Solved. No XP this time: you viewed the solution before solving it.</p>;
  if (result.passed && xpGained > 0) return <p><strong className="wb-xp-gain tabular">+{xpGained} XP</strong> {wasSolved ? 'for reaching a full score.' : 'Exercise solved.'}</p>;
  if (result.passed && wasSolved) return <p>Solved again. XP is awarded once, for your best score.</p>;
  if (!result.passed && xpGained > 0) return <p><strong className="wb-xp-gain tabular">+{xpGained} XP</strong> for partial credit. Fix the failing checks to finish.</p>;
  if (!result.passed && assisted) return <p>Partial credit after viewing the solution earns no XP.</p>;
  return null;
}
