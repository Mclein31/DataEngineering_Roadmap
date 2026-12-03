/**
 * Data engineering playground: Python and SQL together, as a three-step guided ETL run.
 *  1. Python reads raw files and writes a clean CSV.
 *  2. "Load into PostgreSQL" turns any CSV into CREATE TABLE + batched INSERTs (types inferred) in a SQL session.
 *  3. SQL queries the loaded table.
 * Code is saved in this browser; files and tables last while the page is open.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SqlRunResult } from '../../engines/types';
import { PageHeader } from '../../components/ui/Page';
import {
  CodeEditor,
  EngineStatus,
  FilesPanel,
  PythonConsole,
  SchemaExplorer,
  SqlOutput,
  completionSchema,
  csvToSql,
  downloadText,
  dropSqlSession,
  ensureSqlSession,
  errorMessage,
  formatCount,
  icons,
  isSqlSessionOpen,
  mergeRunFiles,
  parseCsv,
  releaseSqlSession,
  retainSqlSession,
  toCsv,
  touchesSchema,
  usePythonRunner,
  useSqlSchema,
  useTaskStatus,
  wasSqlOpened,
  type CodeEditorHandle,
  type VirtualFile,
} from '../../components/workbench';
import { ShortcutHint } from '../../components/workbench/WorkbenchFrame';
import { toIdentifier, type CsvLoadPlan } from '../../components/workbench/csv';
import { PIPELINE_FILES, PIPELINE_PYTHON, PIPELINE_SQL } from './samples';
import { isString, useStoredState } from './storage';

const KEY = 'practice:pipelines';
const normPath = (p: string) => p.replace(/^\/home\/pyodide\//, '').replace(/^\.\//, '');

interface Loaded { table: string; path: string; plan: Omit<CsvLoadPlan, 'sql'> & { preview: string }; at: number }

export default function PipelinesPlayground() {
  const [pyCode, setPyCode, pyStore] = useStoredState<string>('pipe:python', PIPELINE_PYTHON, isString);
  const [sql, setSql, sqlStore] = useStoredState<string>('pipe:sql', PIPELINE_SQL, isString);
  const [produced, setProduced] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const [loading, setLoading] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ path: string; message: string } | null>(null);
  const [queryRun, setQueryRun] = useState<SqlRunResult | null>(null);
  const [querying, setQuerying] = useState(false);
  const [live, setLive] = useState('');
  const pyStatus = useTaskStatus();
  const sqlStatus = useTaskStatus();
  const trackSql = sqlStatus.track;
  const py = usePythonRunner(pyStatus.track);
  const schema = useSqlSchema();
  const refreshSchema = schema.refresh;
  const sqlEditor = useRef<CodeEditorHandle>(null);

  useEffect(() => {
    retainSqlSession(KEY);
    return () => releaseSqlSession(KEY, 1000);
  }, []);

  const files = useMemo(() => mergeRunFiles(PIPELINE_FILES, produced), [produced]);
  const csvFiles = useMemo(
    () =>
      files
        .filter((f) => f.path.toLowerCase().endsWith('.csv') && f.content)
        .sort((a, b) => Number(a.origin === 'provided') - Number(b.origin === 'provided') || a.path.localeCompare(b.path)),
    [files],
  );

  const openSql = useCallback(async () => {
    if (isSqlSessionOpen(KEY, [])) return ensureSqlSession(KEY, []);
    const first = !wasSqlOpened();
    return trackSql(() => ensureSqlSession(KEY, []), {
      label: 'Starting PostgreSQL…',
      detail: first ? 'First start takes about 3 s; after that it is instant.' : undefined,
      expectedMs: first ? 3000 : 900,
    });
  }, [trackSql]);

  /* ---- step 1: Python ---- */
  const runPython = useCallback(async () => {
    const res = await py.run(pyCode, { files: { ...PIPELINE_FILES, ...produced } });
    if (!res) return;
    const changed = Object.entries(res.files);
    if (changed.length) {
      setProduced((p) => {
        const next = { ...p };
        for (const [path, content] of changed) next[normPath(path)] = content;
        return next;
      });
    }
    setLive(res.error ? 'The Python step stopped with an error.' : `The Python step finished and wrote ${changed.length} file${changed.length === 1 ? '' : 's'}.`);
  }, [py, pyCode, produced]);

  /* ---- step 2: load ---- */
  const loadCsv = useCallback(async (file: VirtualFile, tableName: string) => {
    if (!file.content) return;
    setLoading(file.path);
    setLoadError(null);
    try {
      const plan = csvToSql(file.content, tableName);
      const engine = await openSql();
      const res = await engine.run(KEY, plan.sql);
      if (res.error) throw new Error(res.error);
      const preview = plan.sql.length > 2400 ? `${plan.sql.slice(0, plan.sql.indexOf('INSERT INTO') > 0 ? plan.sql.indexOf('\n', plan.sql.indexOf('INSERT INTO') + 600) : 2400)}\n…` : plan.sql;
      const { sql: _full, ...meta } = plan;
      void _full;
      setLoaded((l) => ({ ...l, [plan.table]: { table: plan.table, path: file.path, plan: { ...meta, preview }, at: Date.now() } }));
      void refreshSchema(engine, KEY);
      setLive(`Loaded ${plan.rowCount} rows into table ${plan.table}.`);
    } catch (e) {
      setLoadError({ path: file.path, message: errorMessage(e) });
    } finally {
      setLoading(null);
    }
  }, [openSql, refreshSchema]);

  /* ---- step 3: query ---- */
  const runQuery = useCallback(async (selection?: string | null) => {
    const text = selection ?? sql;
    if (!text.trim()) return;
    setQuerying(true);
    try {
      const engine = await openSql();
      const res = await engine.run(KEY, text);
      setQueryRun(res);
      if (touchesSchema(text)) void refreshSchema(engine, KEY);
      setLive(res.error ? 'The query failed.' : 'The query finished.');
    } catch (e) {
      setQueryRun({ results: [], error: errorMessage(e), timeMs: 0 });
    } finally {
      setQuerying(false);
    }
  }, [sql, openSql, refreshSchema]);

  const startOver = async () => {
    setProduced({});
    setLoaded({});
    setQueryRun(null);
    setLoadError(null);
    py.clear();
    schema.clear();
    sqlStatus.clear();
    await dropSqlSession(KEY);
    retainSqlSession(KEY);
    setLive('Files and tables cleared. Your code is kept.');
  };

  const step1Done = Object.keys(produced).some((p) => p.endsWith('.csv'));
  const step2Done = Object.keys(loaded).length > 0;
  const step3Done = !!queryRun && !queryRun.error && queryRun.results.length > 0;
  const current = !step1Done ? 1 : !step2Done ? 2 : !step3Done ? 3 : 0;
  const sqlSchema = useMemo(() => (schema.tables ? completionSchema(schema.tables) : undefined), [schema.tables]);

  return (
    <div className="page practice pr-pipes">
      <PageHeader
        title="Pipeline playground"
        lead="A small ETL run from end to end: transform raw files with Python, load the result into PostgreSQL, then query it with SQL."
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void startOver()} disabled={!step1Done && !step2Done && !py.state.result}>
            <icons.IconReset /> Start over
          </button>
        }
      />

      <ol className="pr-steps">
        <li className="pr-step" data-done={step1Done || undefined} data-current={current === 1 || undefined}>
          <StepHead n={1} done={step1Done} title="Extract and transform with Python" />
          <div className="pr-step-body">
            <p className="pr-step-text">
              The script reads <code>raw/orders.csv</code> and both pages of the customers API, drops the rows a retried extract delivered twice,
              quarantines rows without a price, adds each customer&rsquo;s segment and writes <code>out/clean_orders.csv</code>. Run it, read the
              counts it prints, then change a rule and run it again.
            </p>
            <div className="wb-editor-card">
              <div className="wb-editor-bar">
                <span className="wb-file">transform.py</span>
                <span className="wb-save" data-state={pyStore.saved ? 'saved' : 'pending'}>{pyStore.saved ? 'Saved in this browser' : 'Editing…'}</span>
              </div>
              <CodeEditor value={pyCode} onChange={setPyCode} language="python" onRun={() => void runPython()} onSave={pyStore.saveNow} ariaLabel="Python transform step" minHeight={240} />
              <ShortcutHint check={false} />
            </div>
            <div className="wb-actions">
              <div className="wb-actions-aux">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPyCode(PIPELINE_PYTHON)} disabled={pyCode === PIPELINE_PYTHON}>
                  Restore the original script
                </button>
              </div>
              <div className="wb-actions-main">
                {py.state.running ? (
                  <button type="button" className="btn btn-danger btn-sm" onClick={py.stop}>
                    <icons.IconStop /> Stop
                  </button>
                ) : (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void runPython()}>
                    <icons.IconPlay /> Run the Python step
                  </button>
                )}
              </div>
            </div>
            <EngineStatus status={pyStatus.status} onRetry={() => void py.prepare().catch(() => undefined)} />
            {(py.state.running || py.state.result) && (
              <div className="pr-step-output">
                <PythonConsole state={py.state} />
              </div>
            )}
          </div>
        </li>

        <li className="pr-step" data-done={step2Done || undefined} data-current={current === 2 || undefined}>
          <StepHead n={2} done={step2Done} title="Load the CSV into PostgreSQL" />
          <div className="pr-step-body">
            <p className="pr-step-text">
              Loading turns a CSV into SQL: the header becomes the column names, each column gets the narrowest PostgreSQL type that all its
              values fit (<code>bigint</code>, <code>numeric</code>, <code>date</code>, <code>timestamptz</code>, <code>boolean</code> or{' '}
              <code>text</code>) and the rows go in as batched <code>INSERT</code>s. Loading again drops and recreates the table: a full refresh.
            </p>
            {!step1Done && <p className="pr-note">Run step 1 first: it writes <code>out/clean_orders.csv</code>. You can also load the raw file to compare.</p>}
            <ul className="pr-loads">
              {csvFiles.map((f) => (
                <LoadRow key={f.path} file={f} busy={loading === f.path} disabled={!!loading} onLoad={loadCsv} loaded={Object.values(loaded).filter((l) => l.path === f.path)} />
              ))}
            </ul>
            {loadError && (
              <div className="wb-error" role="alert">
                <icons.IconAlert />
                <pre>Could not load {loadError.path}: {loadError.message}</pre>
              </div>
            )}
            <EngineStatus status={sqlStatus.status} onRetry={() => void openSql().catch(() => undefined)} />
            {Object.values(loaded).length > 0 && (
              <div className="pr-loaded">
                {Object.values(loaded)
                  .sort((a, b) => b.at - a.at)
                  .map((l) => (
                    <LoadedTable key={l.table} item={l} />
                  ))}
              </div>
            )}
            <details className="pr-details">
              <summary>All files in the run ({files.length})</summary>
              <div className="pr-details-body">
                <FilesPanel files={files} />
              </div>
            </details>
          </div>
        </li>

        <li className="pr-step" data-done={step3Done || undefined} data-current={current === 3 || undefined}>
          <StepHead n={3} done={step3Done} title="Query it with SQL" />
          <div className="pr-step-body">
            <p className="pr-step-text">
              The table now lives in PostgreSQL, where analysts and dashboards would read it. Ask it a question. Tables loaded so far:{' '}
              {Object.keys(loaded).length ? Object.keys(loaded).map((t, i) => <span key={t}>{i > 0 && ', '}<code>{t}</code></span>) : 'none yet'}.
            </p>
            <div className="pr-query">
              <div className="pr-query-main">
                <div className="wb-editor-card">
                  <div className="wb-editor-bar">
                    <span className="wb-file">query.sql</span>
                    <span className="wb-save" data-state={sqlStore.saved ? 'saved' : 'pending'}>{sqlStore.saved ? 'Saved in this browser' : 'Editing…'}</span>
                  </div>
                  <CodeEditor
                    ref={sqlEditor}
                    value={sql}
                    onChange={setSql}
                    language="sql"
                    sqlSchema={sqlSchema}
                    onRun={(sel) => void runQuery(sel)}
                    onSave={sqlStore.saveNow}
                    ariaLabel="SQL query step"
                    minHeight={180}
                  />
                  <ShortcutHint check={false} />
                </div>
                <div className="wb-actions">
                  <div className="wb-actions-aux">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSql(PIPELINE_SQL)} disabled={sql === PIPELINE_SQL}>
                      Restore the original query
                    </button>
                  </div>
                  <div className="wb-actions-main">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void runQuery(sqlEditor.current?.getSelection() ?? null)} disabled={querying || !sql.trim()}>
                      <icons.IconPlay /> {querying ? 'Running…' : 'Run the query'}
                    </button>
                  </div>
                </div>
                <div className="pr-step-output">
                  <SqlOutput
                    run={queryRun}
                    onExportCsv={(rs) => downloadText('pipeline-query.csv', toCsv(rs.columns, rs.rows), 'text/csv')}
                    empty={<>Load a table in step 2, then run the query.</>}
                  />
                </div>
              </div>
              <aside className="pr-query-side" aria-label="Tables in this run">
                <h3 className="pr-side-title">Tables</h3>
                <SchemaExplorer
                  tables={schema.tables}
                  loading={schema.loading}
                  error={schema.error}
                  onInsert={(t) => sqlEditor.current?.insertText(t)}
                  emptyLabel="Nothing loaded yet."
                />
              </aside>
            </div>
          </div>
        </li>
      </ol>
      <p className="sr-only" role="status" aria-live="polite">
        {live}
      </p>
    </div>
  );
}

function StepHead({ n, done, title }: { n: number; done: boolean; title: string }) {
  return (
    <div className="pr-step-head">
      <span className="pr-step-mark" aria-hidden="true">
        {done ? <icons.IconCheck size={14} /> : n}
      </span>
      <h2 className="pr-step-title">
        {title}
        {done && <span className="sr-only"> (done)</span>}
      </h2>
    </div>
  );
}

function LoadRow({ file, busy, disabled, loaded, onLoad }: { file: VirtualFile; busy: boolean; disabled: boolean; loaded: Loaded[]; onLoad: (f: VirtualFile, table: string) => void }) {
  const base = file.path.split('/').pop()?.replace(/\.csv$/i, '') ?? 'loaded_csv';
  const [table, setTable] = useState(() => toIdentifier(file.origin === 'provided' ? `raw_${base}` : base, 'loaded_csv'));
  const rows = useMemo(() => Math.max(0, parseCsv(file.content ?? '').length - 1), [file.content]);
  const id = `pr-load-${file.path.replace(/[^a-z0-9]/gi, '-')}`;
  const last = loaded[loaded.length - 1];
  return (
    <li className="pr-load">
      <div className="pr-load-file">
        <icons.IconFile size={14} />
        <code>{file.path}</code>
        <span className="pr-muted tabular">{formatCount(rows)} rows</span>
        {file.origin === 'created' && <span className="wb-file-origin" data-origin="created">new</span>}
        {file.origin === 'changed' && <span className="wb-file-origin" data-origin="changed">changed</span>}
      </div>
      <form
        className="pr-load-form"
        onSubmit={(e) => {
          e.preventDefault();
          onLoad(file, table);
        }}
      >
        <label htmlFor={id} className="pr-load-label">Table</label>
        <input id={id} className="input pr-load-input" value={table} onChange={(e) => setTable(e.target.value)} spellCheck={false} autoCapitalize="off" />
        <button type="submit" className="btn btn-secondary btn-sm" disabled={disabled || !table.trim()}>
          <icons.IconUpload /> {busy ? 'Loading…' : last ? 'Reload into PostgreSQL' : 'Load into PostgreSQL'}
        </button>
      </form>
      {table.trim() && toIdentifier(table) !== table.trim() && (
        <p className="pr-load-hint">Will be created as <code>{toIdentifier(table)}</code>.</p>
      )}
    </li>
  );
}

function LoadedTable({ item }: { item: Loaded }) {
  const { plan } = item;
  return (
    <section className="pr-loaded-item" aria-label={`Table ${item.table}`}>
      <p className="pr-loaded-head">
        <icons.IconCircleCheck size={16} />
        <span>
          Loaded <strong className="tabular">{formatCount(plan.rowCount)}</strong> {plan.rowCount === 1 ? 'row' : 'rows'} from <code>{item.path}</code> into{' '}
          <code>{item.table}</code>
          {plan.skipped > 0 && <span className="pr-warn"> · {plan.skipped} malformed {plan.skipped === 1 ? 'row' : 'rows'} skipped</span>}
        </span>
      </p>
      <div className="table-wrap">
        <table className="table pr-coltypes">
          <caption className="sr-only">Columns of {item.table} and their inferred types</caption>
          <thead>
            <tr>
              <th scope="col">CSV header</th>
              <th scope="col">Column</th>
              <th scope="col">Type</th>
            </tr>
          </thead>
          <tbody>
            {plan.columns.map((c) => (
              <tr key={c.name}>
                <td>{c.source}</td>
                <td><code>{c.name}</code></td>
                <td><code>{c.type}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="pr-details">
        <summary>Show the generated SQL</summary>
        <pre className="pr-sql-preview">{plan.preview}</pre>
      </details>
    </section>
  );
}
