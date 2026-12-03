/** Virtual files of a Python run or a shell session: list on the left, content on the right, download per file. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { formatCount } from './format';
import { IconDownload, IconFile, IconFolder } from './icons';

export type FileOrigin = 'provided' | 'created' | 'changed';
export interface VirtualFile { path: string; content: string | null; origin?: FileOrigin }

const ORIGIN_LABEL: Record<FileOrigin, string> = { provided: 'given', created: 'new', changed: 'changed' };

export function downloadText(filename: string, text: string, mime = 'text/plain') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.split('/').pop() || 'file.txt';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const mimeFor = (path: string) => (path.endsWith('.csv') ? 'text/csv' : path.endsWith('.json') ? 'application/json' : 'text/plain');

/** Merge the files a run started with and what it produced (only changed/created files come back from the engine). */
export function mergeRunFiles(provided: Record<string, string>, produced: Record<string, string>): VirtualFile[] {
  const out = new Map<string, VirtualFile>();
  for (const [p, c] of Object.entries(provided)) out.set(norm(p), { path: norm(p), content: c, origin: 'provided' });
  for (const [p, c] of Object.entries(produced)) {
    const key = norm(p);
    const before = out.get(key);
    out.set(key, { path: key, content: c, origin: before ? (before.content === c ? 'provided' : 'changed') : 'created' });
  }
  return [...out.values()].sort((a, b) => a.path.localeCompare(b.path));
}

const norm = (p: string) => p.replace(/^\/home\/pyodide\//, '').replace(/^\.\//, '');

export function FilesPanel({
  files,
  emptyLabel = 'No files.',
  fileActions,
  maxPreviewChars = 60_000,
}: {
  files: VirtualFile[];
  emptyLabel?: string;
  /** Extra actions for the selected file (e.g. "Load into PostgreSQL" for a CSV). */
  fileActions?: (file: VirtualFile) => ReactNode;
  maxPreviewChars?: number;
}) {
  const visible = useMemo(() => files.filter((f) => f.content !== null), [files]);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    if (!visible.some((f) => f.path === selected)) {
      const fresh = visible.find((f) => f.origin === 'created' || f.origin === 'changed');
      setSelected((fresh ?? visible[0])?.path ?? null);
    }
  }, [visible, selected]);

  if (visible.length === 0) return <p className="wb-output-empty">{emptyLabel}</p>;
  const file = visible.find((f) => f.path === selected) ?? visible[0];
  const content = file.content ?? '';
  const lines = content ? content.split('\n').length - (content.endsWith('\n') ? 1 : 0) : 0;

  return (
    <div className="wb-files">
      <ul className="wb-files-list" aria-label="Files">
        {visible.map((f) => {
          const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/') + 1) : '';
          return (
            <li key={f.path}>
              <button type="button" className="wb-file-item" aria-current={f.path === file.path || undefined} onClick={() => setSelected(f.path)}>
                <IconFile size={14} />
                <span className="wb-file-path">
                  {dir && <span className="wb-file-dir">{dir}</span>}
                  {f.path.slice(dir.length)}
                </span>
                {f.origin && f.origin !== 'provided' && <span className="wb-file-origin" data-origin={f.origin}>{ORIGIN_LABEL[f.origin]}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="wb-file-view">
        <div className="wb-file-view-bar">
          <span className="wb-file-name">
            <IconFolder size={14} />
            {file.path}
          </span>
          <span className="wb-file-size tabular">{formatCount(lines)} {lines === 1 ? 'line' : 'lines'}</span>
          {fileActions?.(file)}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => downloadText(file.path, content, mimeFor(file.path))}>
            <IconDownload /> Download
          </button>
        </div>
        <pre className="wb-file-content" tabIndex={0} aria-label={`Contents of ${file.path}`}>
          {content.length > maxPreviewChars ? `${content.slice(0, maxPreviewChars)}\n… (${formatCount(content.length - maxPreviewChars)} more characters; download to see all)` : content || ' '}
        </pre>
      </div>
    </div>
  );
}
