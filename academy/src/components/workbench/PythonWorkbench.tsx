/** Python exercise: Pyodide in a worker. Run streams output; Check runs the hidden tests; Stop kills the worker. */
import { useCallback, useMemo, useState } from 'react';
import type { ExecutionTier, PythonExercise } from '../../content/types';
import type { GradeResult } from '../../engines/types';
import { CodeEditor } from './LazyCodeEditor';
import { EngineStatus } from './EngineStatus';
import { errorMessage, isPythonReady, loadPythonModule, useTaskStatus } from './engines';
import { ActionBar, GradeNote, TaskPane } from './ExerciseParts';
import { FilesPanel, mergeRunFiles } from './FilesPanel';
import { OutputPanel } from './OutputPanel';
import { PythonConsole, usePythonRunner } from './PythonConsole';
import { ResultsPanel } from './ResultsPanel';
import { exerciseXp, useExercise, type GradeOutcome } from './useExercise';
import { SaveIndicator, ShortcutHint, WorkbenchFrame } from './WorkbenchFrame';

export function PythonWorkbench({
  exercise: ex,
  onGraded,
  compact,
  tier,
  headingLevel,
  examMode,
}: {
  exercise: PythonExercise;
  onGraded?: (r: GradeResult) => void;
  compact?: boolean;
  tier?: ExecutionTier;
  headingLevel?: 1 | 2 | 3 | 4;
  /** Exam attempt: no hints, no solution, nothing written to the exercise record. */
  examMode?: boolean;
}) {
  const st = useExercise(ex, undefined, { examMode });
  const { status, track } = useTaskStatus();
  const py = usePythonRunner(track);
  const [grading, setGrading] = useState(false);
  const [outcome, setOutcome] = useState<GradeOutcome | null>(null);
  const [tab, setTab] = useState('output');
  const [live, setLive] = useState('');
  const provided = useMemo(() => ex.files ?? {}, [ex.files]);
  const files = useMemo(() => mergeRunFiles(provided, py.state.result?.files ?? {}), [provided, py.state.result]);

  const doRun = useCallback(async () => {
    setTab('output');
    const res = await py.run(st.code, { files: provided, packages: ex.packages });
    if (res) setLive(res.error ? (/^Execution stopped/.test(res.error) ? 'The program was stopped.' : 'The program stopped with an error.') : 'The program finished.');
  }, [py, st.code, provided, ex.packages]);

  const doCheck = useCallback(async () => {
    setGrading(true);
    setTab('checks');
    try {
      await py.prepare(ex.packages);
    } catch {
      setGrading(false);
      return;
    }
    try {
      const engine = await loadPythonModule();
      const result = await engine.grade(ex, st.code);
      const o = st.recordGrade(result, st.code);
      setOutcome(o);
      setLive(result.passed ? 'All tests passed.' : `${result.checks.filter((c) => c.passed).length} of ${result.checks.length} tests passed.`);
      onGraded?.(result);
    } catch (e) {
      setOutcome({ result: { score: 0, passed: false, checks: [], error: `Grading could not run: ${errorMessage(e)}` }, xpGained: 0, assisted: false, firstSolve: false, wasSolved: st.solved });
    } finally {
      setGrading(false);
    }
  }, [ex, st, py, onGraded]);

  const doReset = useCallback(() => {
    st.setCode(ex.starter);
    py.clear();
    setOutcome(null);
    setTab('output');
    setLive('Starter code restored.');
  }, [st, ex.starter, py]);

  const running = py.state.running;
  const stopGrading = grading && isPythonReady();

  return (
    <WorkbenchFrame
      title={ex.title}
      headingLevel={headingLevel}
      kind="python"
      difficulty={ex.difficulty}
      tier={tier}
      solved={st.solved}
      xp={exerciseXp(ex)}
      compact={compact}
      examMode={examMode}
      status={live}
      task={<TaskPane ex={ex} st={st} solutionLanguage="python" onCopyToEditor={() => st.setCode(ex.solution)} />}
      work={
        <>
          <div className="wb-editor-card">
            <div className="wb-editor-bar">
              <span className="wb-file">main.py</span>
              {ex.packages?.length ? <span className="wb-packages">uses {ex.packages.join(', ')}</span> : null}
              <SaveIndicator state={st.saveState} />
            </div>
            <CodeEditor
              value={st.code}
              onChange={st.setCode}
              language="python"
              onRun={() => void doRun()}
              onSubmit={() => void doCheck()}
              onSave={st.saveNow}
              ariaLabel={`Python editor for ${ex.title}`}
              minHeight={compact ? 160 : 240}
            />
            <ShortcutHint />
          </div>
          <ActionBar
            ex={ex}
            st={st}
            running={running || stopGrading}
            grading={grading}
            onRun={() => void doRun()}
            onStop={py.stop}
            onCheck={() => void doCheck()}
            onReset={doReset}
          />
          <EngineStatus status={status} onRetry={() => void py.prepare(ex.packages).catch(() => undefined)} />
          <OutputPanel
            idBase={`wb-${ex.id}`}
            label={`Output for ${ex.title}`}
            active={tab}
            onChange={setTab}
            tabs={[
              {
                id: 'output',
                label: 'Console',
                content: <PythonConsole label={`Program output for ${ex.title}`} state={py.state} empty={<>Run your program to see what it prints. Runs Python 3 in this tab with a 10 s time limit.</>} />,
              },
              {
                id: 'checks',
                label: 'Checks',
                badge: outcome ? <span className="wb-tab-badge tabular" data-passed={outcome.result.passed || undefined}>{Math.round(outcome.result.score * 100)}%</span> : null,
                content: (
                  <ResultsPanel
                    result={outcome?.result ?? null}
                    grading={grading}
                    note={<GradeNote outcome={outcome} />}
                    empty={<>Check runs {ex.tests.length} {ex.tests.length === 1 ? 'test' : 'tests'} against your code.</>}
                  />
                ),
              },
              {
                id: 'files',
                label: 'Files',
                badge: files.length ? <span className="wb-tab-count tabular">{files.length}</span> : null,
                content: <FilesPanel files={files} emptyLabel="This exercise has no files. Files your program writes appear here after a run." />,
              },
            ]}
          />
        </>
      }
    />
  );
}
