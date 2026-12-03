import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../components/ui/Icon';
import { highlight, languageLabel } from '../../lib/highlight';
import { copyText, downloadFile } from './browserUtils';
import { buildSetupScript, languageFor, listStarterFiles } from './projectModel';

interface Props {
  projectId: string;
  title: string;
  files: Record<string, string>;
}

/** Starter files: a file list, a highlighted viewer, copy and download per file, and one setup script for all. */
export function FileBrowser({ projectId, title, files }: Props) {
  const list = useMemo(() => listStarterFiles(files), [files]);
  const [selected, setSelected] = useState(list[0]?.path ?? '');
  const [note, setNote] = useState('');
  const timer = useRef<number>(0);
  const current = list.find((f) => f.path === selected) ?? list[0];
  const lang = current ? languageFor(current.path) : 'text';
  const html = useMemo(() => (current ? highlight(current.content, lang) : ''), [current, lang]);

  const say = (msg: string) => {
    setNote(msg);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNote(''), 2400);
  };

  if (!current) {
    return (
      <div className="empty">
        <strong>No starter files</strong>
        <div>This project starts from an empty folder; the brief lists what to create.</div>
      </div>
    );
  }

  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const i = list.findIndex((f) => f.path === current.path);
    let next = -1;
    if (e.key === 'ArrowDown') next = Math.min(list.length - 1, i + 1);
    else if (e.key === 'ArrowUp') next = Math.max(0, i - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = list.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setSelected(list[next].path);
    document.getElementById(`pf-${next}`)?.scrollIntoView({ block: 'nearest' });
  };

  const script = () => buildSetupScript(projectId, title, files);
  const dirName = projectId.replace(/[^\w.-]/g, '-');

  return (
    <div className="pj-files">
      <div className="pj-files-bar row row-wrap">
        <span className="muted num">
          {list.length} file{list.length === 1 ? '' : 's'}
        </span>
        <span className="spacer" />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            downloadFile(`setup-${dirName}.sh`, script(), 'text/x-shellscript');
            say(`Saved setup-${dirName}.sh`);
          }}
        >
          <Icon name="download" />
          Download all as setup script
        </button>
      </div>
      <p className="field-hint">
        Run <code className="mono">sh setup-{dirName}.sh</code> in the folder where you want the project; it creates <code className="mono">./{dirName}/</code> with every file below and refuses to overwrite an existing folder.
      </p>
      <div className="pj-files-body">
        <ul className="pj-filelist" role="listbox" aria-label="Starter files" tabIndex={0} aria-activedescendant={`pf-${list.indexOf(current)}`} onKeyDown={onKey}>
          {list.map((f, i) => (
            <li
              key={f.path}
              id={`pf-${i}`}
              role="option"
              aria-selected={f.path === current.path}
              tabIndex={-1}
              onClick={() => setSelected(f.path)}
              title={f.path}
            >
              <Icon name="file" />
              <span className="pj-filename">
                {f.dir && <span className="pj-filedir">{f.dir}/</span>}
                {f.name}
              </span>
            </li>
          ))}
        </ul>
        <div className="pj-viewer">
          <div className="pj-viewer-head">
            <span className="pj-viewer-path mono" title={current.path}>
              {current.path}
            </span>
            <span className="muted pj-viewer-meta num">
              {languageLabel(lang)} · {current.lines} line{current.lines === 1 ? '' : 's'}
            </span>
            <span className="spacer" />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={async () => say((await copyText(current.content)) ? `Copied ${current.name}` : 'Copy failed. Select the text and copy it by hand.')}
            >
              <Icon name="copy" />
              Copy
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                downloadFile(current.name, current.content);
                say(`Saved ${current.name}`);
              }}
            >
              <Icon name="download" />
              Download
            </button>
          </div>
          <pre className="pj-code" tabIndex={0} aria-label={`Contents of ${current.path}`}>
            <code dangerouslySetInnerHTML={{ __html: html }} />
          </pre>
        </div>
      </div>
      <p className="status-line pj-note" role="status" aria-live="polite">
        {note}
      </p>
    </div>
  );
}
