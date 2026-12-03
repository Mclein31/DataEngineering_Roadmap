/**
 * Free SQL playground on real PostgreSQL (PGlite). Two kinds of database:
 *  - the blank "playground" database: the engine's persistent PLAYGROUND_SESSION (IndexedDB), so tables and rows
 *    survive reloads natively. An old statement-replay log from earlier versions can be restored once;
 *  - one or more practice datasets, fresh on every open and restorable with Reset.
 * Query tabs and the last 50 queries are stored locally; any grid result downloads as CSV.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SqlResultSet, SqlRunResult } from '../../engines/types';
import { PageHeader } from '../../components/ui/Page';
import {
  CodeEditor,
  EngineStatus,
  OutputPanel,
  SchemaExplorer,
  SqlOutput,
  completionSchema,
  downloadText,
  ensureSqlSession,
  errorMessage,
  formatMs,
  icons,
  isSqlSessionOpen,
  relativeTime,
  releaseSqlSession,
  resetSqlSession,
  retainSqlSession,
  toCsv,
  touchesSchema,
  useSqlSchema,
  useTaskStatus,
  wasSqlOpened,
  type CodeEditorHandle,
} from '../../components/workbench';
import { ShortcutHint } from '../../components/workbench/WorkbenchFrame';
import { datasetCatalog } from '../../engines/sql/catalog';
import { PLAYGROUND_SESSION } from '../../engines/sql/protocol';
import { isStringArray, readStored, removeStored, useStoredState } from './storage';

const PLAYGROUND_KEY = PLAYGROUND_SESSION;
/** Replay log written by earlier versions of this page; only read for the one-time restore. */
const LOG_KEY = 'sql:playground-log';
const HISTORY_MAX = 50;
const TABS_MAX = 8;

type Db = { mode: 'playground' } | { mode: 'datasets'; datasets: string[] };
interface QueryTab { id: string; sql: string }
interface TabsState { tabs: QueryTab[]; active: string }
interface HistoryItem { id: string; sql: string; at: string; db: string; ok: boolean; summary: string }

const STARTER_PLAYGROUND = `-- A blank PostgreSQL database that is kept between visits.
CREATE TABLE IF NOT EXISTS pipeline_runs (
  run_id     serial PRIMARY KEY,
  job        text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  rows_in    integer,
  status     text CHECK (status IN ('running', 'success', 'failed'))
);

INSERT INTO pipeline_runs (job, rows_in, status)
VALUES ('ingest_orders', 1204, 'success'), ('load_warehouse', NULL, 'failed');

SELECT job, status, rows_in FROM pipeline_runs ORDER BY run_id;
`;

const starterFor = (datasets: string[]) => {
  const d = datasetCatalog.find((x) => x.key === datasets[0]);
  if (!d) return STARTER_PLAYGROUND;
  return `-- ${d.title}: ${d.tables.join(', ')}\nSELECT *\nFROM ${d.tables[0]}\nLIMIT 20;\n`;
};

const isDb = (v: unknown): v is Db =>
  !!v && typeof v === 'object' && ((v as Db).mode === 'playground' || ((v as Db).mode === 'datasets' && isStringArray((v as { datasets?: unknown }).datasets)));
const isTabs = (v: unknown): v is TabsState =>
  !!v && typeof v === 'object' && Array.isArray((v as TabsState).tabs) && (v as TabsState).tabs.length > 0 &&
  (v as TabsState).tabs.every((t) => typeof t?.id === 'string' && typeof t?.sql === 'string') && typeof (v as TabsState).active === 'string';
const isHistory = (v: unknown): v is HistoryItem[] => Array.isArray(v) && v.every((h) => typeof h?.sql === 'string' && typeof h?.at === 'string');

const newId = () => `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

function tabTitle(sql: string): string {
  const line = sql.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('--'));
  if (!line) return 'Untitled';
  return line.length > 26 ? `${line.slice(0, 25)}…` : line;
}

function dbLabel(db: Db): string {
  if (db.mode === 'playground') return 'Playground database';
  return db.datasets.map((k) => datasetCatalog.find((d) => d.key === k)?.title ?? k).join(' + ');
}

function runSummary(res: SqlRunResult): string {
  if (res.error) return 'Error';
  const last = res.results[res.results.length - 1];
  if (!last) return 'No statements';
  if (last.columns.length) return `${last.rowCount ?? last.rows.length} ${last.rowCount === 1 ? 'row' : 'rows'} · ${formatMs(res.timeMs)}`;
  return `${(last.command ?? 'OK').toUpperCase()} · ${formatMs(res.timeMs)}`;
}

export default function SqlPlayground() {
  const [db, setDb] = useStoredState<Db>('sql:db', { mode: 'playground' }, isDb, 0);
  const [tabsState, setTabsState, tabsStore] = useStoredState<TabsState>('sql:tabs', () => {
    const id = newId();
    return { tabs: [{ id, sql: STARTER_PLAYGROUND }], active: id };
  }, isTabs);
  const [history, setHistory] = useStoredState<HistoryItem[]>('sql:history', [], isHistory, 0);
  const [results, setResults] = useState<Record<string, SqlRunResult>>({});
  const [running, setRunning] = useState(false);
  const [outTab, setOutTab] = useState('result');
  const [live, setLive] = useState('');
  const [oldLog, setOldLog] = useState<string[]>(() => readStored<string[]>(LOG_KEY, [], isStringArray).filter((s) => s.trim()));
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const { status, track } = useTaskStatus();
  const schema = useSqlSchema();
  const refreshSchema = schema.refresh;
  const clearSchema = schema.clear;
  const editor = useRef<CodeEditorHandle>(null);

  const key = db.mode === 'playground' ? PLAYGROUND_KEY : `practice:sql:${[...db.datasets].sort().join('+')}`;
  const datasets = useMemo(() => (db.mode === 'playground' ? [] : db.datasets), [db]);
  const tab = tabsState.tabs.find((t) => t.id === tabsState.active) ?? tabsState.tabs[0];
  const result = results[tab.id] ?? null;

  useEffect(() => {
    retainSqlSession(key);
    return () => releaseSqlSession(key);
  }, [key]);

  const open = useCallback(async () => {
    if (isSqlSessionOpen(key, datasets)) return ensureSqlSession(key, datasets);
    const first = !wasSqlOpened();
    const engine = await track(() => ensureSqlSession(key, datasets), {
      label: datasets.length ? `Starting PostgreSQL with ${datasets.join(', ')}…` : 'Starting PostgreSQL…',
      detail: first ? 'First start takes about 3 s; after that it is instant.' : undefined,
      expectedMs: (first ? 3000 : 900) + datasets.length * 400,
    });
    void refreshSchema(engine, key);
    return engine;
  }, [key, datasets, track, refreshSchema]);

  // The page exists to run SQL: start the database right away, and again when the database changes.
  useEffect(() => {
    clearSchema();
    void open().catch(() => undefined);
  }, [open, clearSchema]);

  const setTabSql = useCallback((sql: string) => {
    setTabsState((s) => ({ ...s, tabs: s.tabs.map((t) => (t.id === s.active ? { ...t, sql } : t)) }));
  }, [setTabsState]);

  const run = useCallback(async (sqlText: string, tabId: string) => {
    if (!sqlText.trim() || running) return;
    setRunning(true);
    setOutTab('result');
    let res: SqlRunResult;
    try {
      const engine = await open();
      res = await engine.run(key, sqlText);
      if (touchesSchema(sqlText)) void refreshSchema(engine, key);
    } catch (e) {
      res = { results: [], error: errorMessage(e), timeMs: 0 };
    }
    setResults((r) => ({ ...r, [tabId]: res }));
    setRunning(false);
    setLive(res.error ? 'The query failed. The error is shown under the editor.' : `Done: ${runSummary(res)}.`);
    setHistory((h) => [
      { id: newId(), sql: sqlText, at: new Date().toISOString(), db: dbLabel(db), ok: !res.error, summary: runSummary(res) },
      ...h.filter((x) => x.sql !== sqlText),
    ].slice(0, HISTORY_MAX));
  }, [running, open, key, refreshSchema, setHistory, db]);

  const runActive = useCallback((selection?: string | null) => {
    void run(selection ?? tab.sql, tab.id);
  }, [run, tab]);

  const addTab = useCallback((sql = '') => {
    setTabsState((s) => {
      if (s.tabs.length >= TABS_MAX) return s;
      const id = newId();
      return { tabs: [...s.tabs, { id, sql }], active: id };
    });
  }, [setTabsState]);

  const closeTab = (id: string) => {
    setTabsState((s) => {
      if (s.tabs.length <= 1) return s;
      const i = s.tabs.findIndex((t) => t.id === id);
      const tabs = s.tabs.filter((t) => t.id !== id);
      const active = s.active === id ? tabs[Math.max(0, i - 1)].id : s.active;
      return { tabs, active };
    });
    setResults((r) => {
      const { [id]: _drop, ...rest } = r;
      void _drop;
      return rest;
    });
  };

  const preview = (table: string) => {
    const sql = `SELECT *\nFROM ${table}\nLIMIT 100;\n`;
    if (!tab.sql.trim()) {
      setTabSql(sql);
      void run(sql, tab.id);
      return;
    }
    if (tabsState.tabs.length >= TABS_MAX) {
      setTabSql(sql);
      void run(sql, tab.id);
      return;
    }
    const id = newId();
    setTabsState((s) => ({ tabs: [...s.tabs, { id, sql }], active: id }));
    void run(sql, id);
  };

  const resetDatabase = async () => {
    setConfirmReset(false);
    setResults({});
    clearSchema();
    try {
      if (key === PLAYGROUND_KEY) {
        const engine = await track(async () => {
          const e = await ensureSqlSession(PLAYGROUND_KEY, []);
          await e.reset(PLAYGROUND_KEY);
          return e;
        }, { label: 'Emptying the playground database…', expectedMs: 900 });
        void refreshSchema(engine, PLAYGROUND_KEY);
        setLive('The playground database is empty again.');
      } else {
        const engine = await track(() => resetSqlSession(key, datasets), { label: 'Restoring the datasets…', expectedMs: 900 + datasets.length * 400 });
        void refreshSchema(engine, key);
        setLive('The datasets are back to their original state.');
      }
    } catch {
      /* EngineStatus shows the failure with Retry */
    }
  };

  const restoreOld = async () => {
    setRestoring(true);
    setRestoreError('');
    try {
      const engine = await open();
      for (const script of oldLog) {
        const res = await engine.run(PLAYGROUND_KEY, script);
        if (res.error) throw new Error(res.error);
      }
      removeStored(LOG_KEY);
      setOldLog([]);
      void refreshSchema(engine, PLAYGROUND_KEY);
      setLive('Your previous tables were restored.');
    } catch (e) {
      setRestoreError(errorMessage(e));
    }
    setRestoring(false);
  };

  const discardOld = () => {
    removeStored(LOG_KEY);
    setOldLog([]);
    setRestoreError('');
  };

  const exportCsv = (rs: SqlResultSet) => {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    downloadText(`query-${stamp}.csv`, toCsv(rs.columns, rs.rows), 'text/csv');
  };

  const sqlSchema = useMemo(() => (schema.tables ? completionSchema(schema.tables) : undefined), [schema.tables]);
  const isPlayground = db.mode === 'playground';

  return (
    <div className="page practice pr-wide">
      <PageHeader
        title="SQL playground"
        lead="Real PostgreSQL running in this tab. Nothing you run here is graded, and nothing leaves your computer."
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => (isPlayground ? setConfirmReset(true) : void resetDatabase())} disabled={status.phase === 'loading'}>
            <icons.IconReset /> {isPlayground ? 'Empty the playground' : 'Reset datasets'}
          </button>
        }
      />

      <div className="pr-split">
        <div className="pr-split-main">
          <div className="pr-tabs" role="tablist" aria-label="Query tabs">
            {tabsState.tabs.map((t, i) => (
              <div key={t.id} className="pr-qtab" data-active={t.id === tab.id || undefined}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={t.id === tab.id}
                  className="pr-qtab-btn"
                  onClick={() => setTabsState((s) => ({ ...s, active: t.id }))}
                  title={t.sql.slice(0, 300)}
                >
                  <span className="sr-only">Query {i + 1}: </span>
                  {tabTitle(t.sql)}
                  {results[t.id]?.error && <span className="pr-qtab-dot" aria-label="(last run failed)" />}
                </button>
                {tabsState.tabs.length > 1 && (
                  <button type="button" className="pr-qtab-close" onClick={() => closeTab(t.id)} aria-label={`Close query ${i + 1}`}>
                    <icons.IconX size={12} />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              className="pr-qtab-add"
              onClick={() => addTab()}
              disabled={tabsState.tabs.length >= TABS_MAX}
              aria-label="New query tab"
              title={tabsState.tabs.length >= TABS_MAX ? `At most ${TABS_MAX} tabs` : 'New query tab'}
            >
              <icons.IconPlus size={14} />
            </button>
          </div>

          <div className="wb-editor-card">
            <div className="wb-editor-bar">
              <span className="wb-file">{dbLabel(db)}</span>
              <span className="wb-save" data-state={tabsStore.saved ? 'saved' : 'pending'}>
                {tabsStore.saved ? 'Saved in this browser' : 'Editing…'}
              </span>
            </div>
            <CodeEditor
              ref={editor}
              key={tab.id}
              value={tab.sql}
              onChange={setTabSql}
              language="sql"
              sqlSchema={sqlSchema}
              onRun={(sel) => runActive(sel)}
              onSave={tabsStore.saveNow}
              ariaLabel="SQL playground editor"
              minHeight={220}
            />
            <ShortcutHint check={false} />
          </div>

          <div className="wb-actions">
            <div className="wb-actions-aux">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTabSql('')} disabled={!tab.sql}>
                Clear editor
              </button>
            </div>
            <div className="wb-actions-main">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => runActive(editor.current?.getSelection() ?? null)}
                disabled={running || !tab.sql.trim()}
                aria-keyshortcuts="Meta+Enter Control+Enter"
              >
                <icons.IconPlay /> {running ? 'Running…' : 'Run'}
              </button>
            </div>
          </div>

          <EngineStatus status={status} onRetry={() => void open().catch(() => undefined)} />
          {confirmReset && isPlayground && (
            <div className="pr-recover" role="alertdialog" aria-label="Empty the playground">
              <p>This permanently deletes every table, row and index in your playground database. It cannot be undone.</p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void resetDatabase()}>
                Yes, delete everything
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
            </div>
          )}
          {oldLog.length > 0 && isPlayground && (
            <div className="pr-recover" role="status">
              <p>
                {restoreError
                  ? `Could not restore: ${restoreError}`
                  : 'Tables from an earlier version of the playground were found in this browser.'}
              </p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void restoreOld()} disabled={restoring || status.phase === 'loading'}>
                {restoring ? 'Restoring…' : 'Restore my previous tables'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={discardOld} disabled={restoring}>
                Discard
              </button>
            </div>
          )}
          <OutputPanel
            idBase="pr-sql"
            active={outTab}
            onChange={setOutTab}
            tabs={[
              {
                id: 'result',
                label: 'Result',
                content: running ? (
                  <div className="wb-output-empty" role="status">
                    Running your query. A query that takes longer than 10 s is stopped.
                  </div>
                ) : (
                  <SqlOutput
                    run={result}
                    onExportCsv={exportCsv}
                    empty={<>Run a query to see its result. Each statement gets its own result; EXPLAIN shows the query plan.</>}
                  />
                ),
              },
              {
                id: 'history',
                label: 'History',
                badge: history.length ? <span className="wb-tab-count tabular">{history.length}</span> : null,
                content: (
                  <HistoryList
                    items={history}
                    onOpen={(sql) => {
                      if (tab.sql.trim() && tabsState.tabs.length < TABS_MAX) addTab(sql);
                      else setTabSql(sql);
                      setOutTab('result');
                    }}
                    onClear={() => setHistory([])}
                  />
                ),
              },
            ]}
          />
          <p className="sr-only" role="status" aria-live="polite">
            {live}
          </p>
        </div>

        <aside className="pr-split-side" aria-label="Database">
          <DatabasePicker db={db} busy={status.phase === 'loading'} onChange={(next) => {
            setDb(next);
            setResults({});
            if (next.mode === 'datasets' && db.mode === 'playground' && tabsState.tabs.length === 1 && tab.sql === STARTER_PLAYGROUND) {
              setTabSql(starterFor(next.datasets));
            }
          }} />
          <section className="pr-side-section" aria-labelledby="pr-sql-tables">
            <h2 id="pr-sql-tables" className="pr-side-title">
              Tables
              {schema.tables && <span className="pr-muted tabular"> {schema.tables.length}</span>}
            </h2>
            <SchemaExplorer
              tables={schema.tables}
              loading={schema.loading}
              error={schema.error}
              onInsert={(t) => editor.current?.insertText(t)}
              onPreview={preview}
              emptyLabel={isPlayground ? 'No tables yet. Create one with CREATE TABLE and it will be here next time.' : 'No tables.'}
            />
          </section>
        </aside>
      </div>
    </div>
  );
}

function DatabasePicker({ db, busy, onChange }: { db: Db; busy: boolean; onChange: (db: Db) => void }) {
  const [mode, setMode] = useState<Db['mode']>(db.mode);
  const [picked, setPicked] = useState<string[]>(db.mode === 'datasets' ? db.datasets : ['ecommerce']);
  useEffect(() => {
    setMode(db.mode);
    if (db.mode === 'datasets') setPicked(db.datasets);
  }, [db]);

  const target: Db = mode === 'playground' ? { mode } : { mode, datasets: picked };
  const same = dbLabel(target) === dbLabel(db) && target.mode === db.mode;
  const valid = mode === 'playground' || picked.length > 0;

  return (
    <section className="pr-side-section" aria-labelledby="pr-sql-db">
      <h2 id="pr-sql-db" className="pr-side-title">Database</h2>
      <form
        className="pr-db"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !same) onChange(target);
        }}
      >
        <label className="pr-db-option">
          <input type="radio" name="pr-db-mode" checked={mode === 'playground'} onChange={() => setMode('playground')} />
          <span>
            <span className="pr-db-name">Playground</span>
            <span className="pr-db-desc">Blank. Your tables are kept in this browser.</span>
          </span>
        </label>
        <label className="pr-db-option">
          <input type="radio" name="pr-db-mode" checked={mode === 'datasets'} onChange={() => setMode('datasets')} />
          <span>
            <span className="pr-db-name">Practice datasets</span>
            <span className="pr-db-desc">Fresh copies. Reset restores them.</span>
          </span>
        </label>
        {mode === 'datasets' && (
          <fieldset className="pr-datasets">
            <legend className="sr-only">Datasets to load</legend>
            {datasetCatalog.map((d) => (
              <label key={d.key} className="pr-dataset" title={d.description}>
                <input
                  type="checkbox"
                  checked={picked.includes(d.key)}
                  onChange={(e) => setPicked((p) => (e.target.checked ? [...p, d.key] : p.filter((k) => k !== d.key)))}
                />
                <span>
                  <span className="pr-db-name">{d.title}</span>
                  <span className="pr-db-desc mono-list">{d.tables.join(', ')}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <button type="submit" className="btn btn-secondary btn-sm btn-block" disabled={!valid || same || busy}>
          {same ? 'Connected' : mode === 'playground' ? 'Open the playground' : `Load ${picked.length} ${picked.length === 1 ? 'dataset' : 'datasets'}`}
        </button>
      </form>
    </section>
  );
}

function HistoryList({ items, onOpen, onClear }: { items: HistoryItem[]; onOpen: (sql: string) => void; onClear: () => void }) {
  if (items.length === 0) return <p className="wb-output-empty">Queries you run appear here, newest first. The last {HISTORY_MAX} are kept.</p>;
  const now = new Date();
  return (
    <div className="pr-history">
      <div className="pr-history-bar">
        <span className="pr-muted">Last {items.length} {items.length === 1 ? 'query' : 'queries'}</span>
        <button type="button" className="link-btn" onClick={onClear}>
          Clear history
        </button>
      </div>
      <ul className="pr-history-list">
        {items.map((h) => (
          <li key={h.id}>
            <button type="button" className="pr-history-item" onClick={() => onOpen(h.sql)}>
              <code className="pr-history-sql">{h.sql.trim().split('\n').slice(0, 3).join('\n')}</code>
              <span className="pr-history-meta">
                <span data-ok={h.ok || undefined} className="pr-history-status">{h.summary}</span>
                <span>{h.db}</span>
                <time dateTime={h.at}>{relativeTime(h.at, now)}</time>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
