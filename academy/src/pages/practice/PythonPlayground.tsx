/**
 * Free Python playground (Pyodide in a worker). A small workspace of sample files is passed to every run;
 * files a program writes are kept for the next run until the page is left, so steps can build on each other.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { PageHeader } from '../../components/ui/Page';
import {
  CodeEditor,
  EngineStatus,
  FilesPanel,
  OutputPanel,
  PythonConsole,
  formatCount,
  icons,
  mergeRunFiles,
  usePythonRunner,
  useTaskStatus,
  type CodeEditorHandle,
} from '../../components/workbench';
import { ShortcutHint, isMac } from '../../components/workbench/WorkbenchFrame';
import { PYTHON_EXAMPLES, PYTHON_SAMPLE_FILES } from './samples';
import { useStoredState } from './storage';

const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isStr = (v: unknown): v is string => typeof v === 'string';
const fileSize = (chars: number) => (chars < 1024 ? `${chars} B` : `${formatCount(Math.round(chars / 1024))} KB`);
const normPath = (p: string) => p.replace(/^\/home\/pyodide\//, '').replace(/^\.\//, '');

const FILE_NOTES: Record<string, string> = {
  'data/orders.csv': 'Orders extract with duplicates, blank emails and prices, messy countries',
  'data/events.json': 'Product events: funnel steps, anonymous users, late and duplicate events',
  'api/customers_page1.json': 'Customers API, page 1 of 2 (nested address, pagination block)',
  'api/customers_page2.json': 'Customers API, page 2 of 2',
};

export default function PythonPlayground() {
  const [code, setCode, codeStore] = useStoredState<string>('python:code', PYTHON_EXAMPLES[0].code, isStr);
  const [pandas, setPandas] = useStoredState<boolean>('python:pandas', false, isBool, 0);
  const [produced, setProduced] = useState<Record<string, string>>({});
  const [outTab, setOutTab] = useState('console');
  const [live, setLive] = useState('');
  const { status, track } = useTaskStatus();
  const py = usePythonRunner(track);
  const editor = useRef<CodeEditorHandle>(null);

  const workspace = useMemo(() => ({ ...PYTHON_SAMPLE_FILES, ...produced }), [produced]);
  const files = useMemo(() => mergeRunFiles(PYTHON_SAMPLE_FILES, produced), [produced]);
  const packages = pandas ? ['pandas'] : [];

  const run = useCallback(async () => {
    setOutTab('console');
    const res = await py.run(code, { files: workspace, packages });
    if (!res) return;
    const changed = Object.entries(res.files);
    if (changed.length) {
      setProduced((p) => {
        const next = { ...p };
        for (const [path, content] of changed) next[normPath(path)] = content;
        return next;
      });
    }
    setLive(res.error ? (/^Execution stopped/.test(res.error) ? 'The program was stopped.' : 'The program stopped with an error.') : `The program finished${changed.length ? ` and wrote ${changed.length} file${changed.length === 1 ? '' : 's'}` : ''}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [py, code, workspace, pandas]);

  const loadExample = (id: string) => {
    const ex = PYTHON_EXAMPLES.find((e) => e.id === id);
    if (!ex) return;
    setCode(ex.code);
    if (ex.packages?.includes('pandas')) setPandas(true);
    setLive(`Loaded the example "${ex.title}". Undo with ${isMac ? 'Command' : 'Control'}+Z in the editor.`);
    editor.current?.focus();
  };

  const resetWorkspace = () => {
    setProduced({});
    py.clear();
    setLive('Workspace restored: only the sample files remain.');
  };

  const running = py.state.running;
  const createdCount = files.filter((f) => f.origin && f.origin !== 'provided').length;

  return (
    <div className="page practice pr-wide">
      <PageHeader
        title="Python playground"
        lead="Python 3 in this tab, with sample files to read. Programs get 10 seconds; network access is off, so the API is served from JSON files."
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={resetWorkspace} disabled={createdCount === 0 && !py.state.result}>
            <icons.IconReset /> Reset workspace
          </button>
        }
      />

      <div className="pr-split">
        <div className="pr-split-main">
          <div className="wb-editor-card">
            <div className="wb-editor-bar">
              <span className="wb-file">main.py</span>
              {pandas && <span className="wb-packages">with pandas</span>}
              <span className="wb-save" data-state={codeStore.saved ? 'saved' : 'pending'}>
                {codeStore.saved ? 'Saved in this browser' : 'Editing…'}
              </span>
            </div>
            <CodeEditor
              ref={editor}
              value={code}
              onChange={setCode}
              language="python"
              onRun={() => void run()}
              onSave={codeStore.saveNow}
              ariaLabel="Python playground editor"
              minHeight={300}
            />
            <ShortcutHint check={false} />
          </div>

          <div className="wb-actions">
            <div className="wb-actions-aux">
              <label className="pr-check" title="pandas adds about 20 MB the first time">
                <input type="checkbox" checked={pandas} onChange={(e) => setPandas(e.target.checked)} />
                Load pandas
              </label>
            </div>
            <div className="wb-actions-main">
              {running ? (
                <button type="button" className="btn btn-danger btn-sm" onClick={py.stop}>
                  <icons.IconStop /> Stop
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void run()} disabled={!code.trim()} aria-keyshortcuts="Meta+Enter Control+Enter">
                  <icons.IconPlay /> Run
                </button>
              )}
            </div>
          </div>

          <EngineStatus status={status} onRetry={() => void py.prepare(packages).catch(() => undefined)} />

          <OutputPanel
            idBase="pr-py"
            active={outTab}
            onChange={setOutTab}
            tabs={[
              {
                id: 'console',
                label: 'Console',
                content: <PythonConsole state={py.state} empty={<>Run the program to see what it prints. Errors show the line they happened on.</>} />,
              },
              {
                id: 'files',
                label: 'Files',
                badge: <span className="wb-tab-count tabular">{files.length}</span>,
                content: <FilesPanel files={files} />,
              },
            ]}
          />
          <p className="sr-only" role="status" aria-live="polite">
            {live}
          </p>
        </div>

        <aside className="pr-split-side" aria-label="Examples and files">
          <section className="pr-side-section" aria-labelledby="pr-py-examples">
            <h2 id="pr-py-examples" className="pr-side-title">Examples</h2>
            <ul className="pr-examples">
              {PYTHON_EXAMPLES.map((ex) => (
                <li key={ex.id}>
                  <button type="button" className="pr-example" onClick={() => loadExample(ex.id)}>
                    <span className="pr-example-title">{ex.title}</span>
                    <span className="pr-example-desc">{ex.description}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="pr-side-note">Loading an example replaces the editor. Undo brings your code back.</p>
          </section>
          <section className="pr-side-section" aria-labelledby="pr-py-files">
            <h2 id="pr-py-files" className="pr-side-title">
              Workspace <span className="pr-muted tabular">{files.length}</span>
            </h2>
            <ul className="pr-ws">
              {files.map((f) => (
                <li key={f.path}>
                  <button
                    type="button"
                    className="pr-ws-file"
                    onClick={() => editor.current?.insertText(`"${f.path}"`)}
                    title={`Insert "${f.path}" at the cursor`}
                  >
                    <icons.IconFile size={14} />
                    <span className="pr-ws-path">{f.path}</span>
                    <span className="pr-ws-size tabular">{fileSize(f.content?.length ?? 0)}</span>
                  </button>
                  {FILE_NOTES[f.path] && <p className="pr-ws-note">{FILE_NOTES[f.path]}</p>}
                  {f.origin === 'created' && <p className="pr-ws-note">Written by your program</p>}
                </li>
              ))}
            </ul>
            <p className="pr-side-note">Click a file to insert its path. Files your programs write stay here until you leave the page.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
