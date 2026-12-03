/** SQL exercise: real PostgreSQL (PGlite) session per exercise; Run executes in it, Check grades in a throwaway one. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ExecutionTier, SqlExercise } from '../../content/types';
import type { GradeResult, SqlRunResult } from '../../engines/types';
import { CodeEditor } from './LazyCodeEditor';
import type { CodeEditorHandle } from './editorTypes';
import { EngineStatus } from './EngineStatus';
import {
  ensureSqlSession,
  errorMessage,
  isSqlSessionOpen,
  loadSqlModule,
  releaseSqlSession,
  resetSqlSession,
  retainSqlSession,
  useTaskStatus,
  wasSqlOpened,
} from './engines';
import { ActionBar, GradeNote, TaskPane } from './ExerciseParts';
import { touchesSchema } from './format';
import { OutputPanel } from './OutputPanel';
import { ResultsPanel } from './ResultsPanel';
import { SchemaExplorer, completionSchema, useSqlSchema } from './SchemaExplorer';
import { SqlOutput } from './SqlOutput';
import { exerciseXp, useExercise, type GradeOutcome } from './useExercise';
import { SaveIndicator, ShortcutHint, WorkbenchFrame } from './WorkbenchFrame';
import { IconDatabase } from './icons';

export function SqlWorkbench({
  exercise: ex,
  onGraded,
  compact,
  autoStart,
  tier,
  headingLevel,
  examMode,
}: {
  exercise: SqlExercise;
  onGraded?: (r: GradeResult) => void;
  compact?: boolean;
  autoStart?: boolean;
  tier?: ExecutionTier;
  headingLevel?: 1 | 2 | 3 | 4;
  /** Exam attempt: no hints, no solution, nothing written to the exercise record. */
  examMode?: boolean;
}) {
  const st = useExercise(ex, undefined, { examMode });
  const key = `exercise:${ex.id}`;
  const { status, track } = useTaskStatus();
  const schema = useSqlSchema();
  const refreshSchema = schema.refresh;
  const [run, setRun] = useState<SqlRunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [grading, setGrading] = useState(false);
  const [outcome, setOutcome] = useState<GradeOutcome | null>(null);
  const [tab, setTab] = useState('output');
  const [live, setLive] = useState('');
  const editor = useRef<CodeEditorHandle>(null);
  const datasets = ex.datasets;
  const setup = ex.setup;

  useEffect(() => {
    retainSqlSession(key);
    return () => releaseSqlSession(key);
  }, [key]);

  const open = useCallback(async () => {
    if (isSqlSessionOpen(key, datasets, setup)) return ensureSqlSession(key, datasets, setup);
    const first = !wasSqlOpened();
    const engine = await track(() => ensureSqlSession(key, datasets, setup), {
      label: datasets.length ? `Starting PostgreSQL with ${datasets.join(', ')}…` : 'Starting PostgreSQL…',
      detail: first ? 'First start takes about 3 s; after that it is instant.' : undefined,
      expectedMs: first ? 3000 : 900,
    });
    void refreshSchema(engine, key);
    return engine;
  }, [key, datasets, setup, track, refreshSchema]);

  useEffect(() => {
    if (autoStart) void open().catch(() => undefined);
  }, [autoStart, open]);

  const doRun = useCallback(async (selection?: string | null) => {
    const sql = selection ?? st.code;
    if (!sql.trim()) return;
    setRunning(true);
    setTab('output');
    try {
      const engine = await open();
      const res = await engine.run(key, sql);
      setRun(res);
      setLive(res.error ? 'The query failed. See the error in the output.' : `Ran ${res.results.length} statement${res.results.length === 1 ? '' : 's'}.`);
      if (touchesSchema(sql)) void refreshSchema(engine, key);
    } catch (e) {
      setRun({ results: [], error: errorMessage(e), timeMs: 0 });
    } finally {
      setRunning(false);
    }
  }, [st.code, open, key, refreshSchema]);

  const doCheck = useCallback(async () => {
    setGrading(true);
    setTab('checks');
    try {
      const first = !wasSqlOpened();
      const { sqlEngine } = await track(() => loadSqlModule(), { label: 'Loading PostgreSQL…', detail: first ? 'First time takes about 3 s.' : undefined, expectedMs: first ? 1500 : 300 });
      const result = await sqlEngine.grade(ex, st.code);
      const o = st.recordGrade(result, st.code);
      setOutcome(o);
      setLive(result.passed ? 'All checks passed.' : `${result.checks.filter((c) => c.passed).length} of ${result.checks.length} checks passed.`);
      onGraded?.(result);
    } catch (e) {
      const result: GradeResult = { score: 0, passed: false, checks: [], error: `Grading could not run: ${errorMessage(e)}` };
      setOutcome({ result, xpGained: 0, assisted: false, firstSolve: false, wasSolved: st.solved });
    } finally {
      setGrading(false);
    }
  }, [ex, st, track, onGraded]);

  const doReset = useCallback(async () => {
    st.setCode(ex.starter);
    setRun(null);
    setOutcome(null);
    setTab('output');
    if (!isSqlSessionOpen(key, datasets, setup)) return;
    try {
      const engine = await track(() => resetSqlSession(key, datasets, setup), { label: 'Resetting the database…', expectedMs: 900 });
      void refreshSchema(engine, key);
      setLive('Starter code and database restored.');
    } catch {
      /* EngineStatus shows the failure with Retry */
    }
  }, [st, ex.starter, key, datasets, setup, track, refreshSchema]);

  const sqlSchema = useMemo(() => (schema.tables ? completionSchema(schema.tables) : undefined), [schema.tables]);
  const sessionOpen = isSqlSessionOpen(key, datasets, setup);

  const schemaPane = (
    <div className="wb-schema-pane">
      <p className="wb-schema-caption">
        {datasets.length ? <>Dataset{datasets.length > 1 ? 's' : ''}: <strong>{datasets.join(', ')}</strong></> : 'Blank database'}
      </p>
      {!sessionOpen && status.phase !== 'loading' ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void open().catch(() => undefined)}>
          <IconDatabase /> Start PostgreSQL to see tables
        </button>
      ) : (
        <SchemaExplorer tables={schema.tables} loading={schema.loading} error={schema.error} onInsert={(t) => editor.current?.insertText(t)} />
      )}
    </div>
  );

  const checksBadge = outcome ? <span className="wb-tab-badge tabular" data-passed={outcome.result.passed || undefined}>{Math.round(outcome.result.score * 100)}%</span> : null;

  return (
    <WorkbenchFrame
      title={ex.title}
      headingLevel={headingLevel}
      kind="sql"
      difficulty={ex.difficulty}
      tier={tier}
      solved={st.solved}
      xp={exerciseXp(ex)}
      compact={compact}
      examMode={examMode}
      status={live}
      task={
        <TaskPane
          ex={ex}
          st={st}
          solutionLanguage="sql"
          onCopyToEditor={() => st.setCode(ex.solution)}
          extraTab={{ id: 'schema', label: 'Schema', content: schemaPane, onOpen: () => void open().catch(() => undefined) }}
        />
      }
      work={
        <>
          <div className="wb-editor-card">
            <div className="wb-editor-bar">
              <span className="wb-file">query.sql</span>
              <SaveIndicator state={st.saveState} />
            </div>
            <CodeEditor
              ref={editor}
              value={st.code}
              onChange={st.setCode}
              language="sql"
              sqlSchema={sqlSchema}
              onRun={(sel) => void doRun(sel)}
              onSubmit={() => void doCheck()}
              onSave={st.saveNow}
              onFocus={() => void open().catch(() => undefined)}
              ariaLabel={`SQL editor for ${ex.title}`}
              minHeight={compact ? 140 : 200}
            />
            <ShortcutHint />
          </div>
          <ActionBar ex={ex} st={st} running={running} grading={grading} onRun={() => void doRun(editor.current?.getSelection() ?? null)} onCheck={() => void doCheck()} onReset={() => void doReset()} />
          <EngineStatus status={status} onRetry={() => void open().catch(() => undefined)} />
          <OutputPanel
            idBase={`wb-${ex.id}`}
            label={`Output for ${ex.title}`}
            active={tab}
            onChange={setTab}
            tabs={[
              {
                id: 'output',
                label: 'Result',
                content: (
                  <SqlOutput
                    run={run}
                    scope={ex.title}
                    empty={<>Run your query to see its result here. Results come from a real PostgreSQL database in this tab.</>}
                  />
                ),
              },
              {
                id: 'checks',
                label: 'Checks',
                badge: checksBadge,
                content: (
                  <ResultsPanel
                    result={outcome?.result ?? null}
                    grading={grading}
                    note={<GradeNote outcome={outcome} />}
                    empty={<>Check grades your SQL against {ex.checks.length} {ex.checks.length === 1 ? 'test' : 'tests'} in a fresh copy of the database.</>}
                  />
                ),
              },
            ]}
          />
        </>
      }
    />
  );
}
