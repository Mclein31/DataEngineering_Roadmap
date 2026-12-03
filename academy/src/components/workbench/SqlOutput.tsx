/** Output of one SQL run: one result per statement (switchable), error feedback and timing. */
import { useEffect, useState, type ReactNode } from 'react';
import type { SqlResultSet, SqlRunResult } from '../../engines/types';
import { formatMs, isPlanResult } from './format';
import { SqlResultTable } from './SqlResultTable';
import { IconAlert, IconDownload } from './icons';

function statementLabel(rs: SqlResultSet, i: number): string {
  if (isPlanResult(rs.columns)) return `${i + 1} · EXPLAIN`;
  const cmd = (rs.command ?? (rs.columns.length ? 'SELECT' : 'OK')).toUpperCase();
  return `${i + 1} · ${cmd}`;
}

export function SqlOutput({
  run,
  empty,
  onExportCsv,
  scope,
}: {
  run: SqlRunResult | null;
  /** Exercise title, appended to the result region's name so it stays unique on a page with several exercises. */
  scope?: string;
  /** Shown before the first run. */
  empty?: ReactNode;
  /** When given, a CSV download action appears for grid results. */
  onExportCsv?: (rs: SqlResultSet) => void;
}) {
  const count = run?.results.length ?? 0;
  const [active, setActive] = useState(Math.max(0, count - 1));
  useEffect(() => setActive(Math.max(0, count - 1)), [run, count]);

  if (!run) return <div className="wb-output-empty">{empty}</div>;

  const current = run.results[active];
  return (
    <div className="wb-sql-output">
      <div className="wb-output-bar">
        {count > 1 ? (
          <div className="wb-stmt-switch" role="tablist" aria-label="Statement results">
            {run.results.map((rs, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === active}
                className="wb-stmt"
                onClick={() => setActive(i)}
              >
                {statementLabel(rs, i)}
              </button>
            ))}
          </div>
        ) : (
          <span className="wb-output-title">
            {count === 1 ? statementLabel(run.results[0], 0).replace(/^1 · /, '') : run.error ? 'Error' : 'No statements'}
          </span>
        )}
        <span className="wb-output-time tabular" title="Execution time">{formatMs(run.timeMs)}</span>
        {onExportCsv && current && current.columns.length > 0 && !isPlanResult(current.columns) && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onExportCsv(current)}>
            <IconDownload /> CSV
          </button>
        )}
      </div>
      {run.error && (
        <div className="wb-error" role="alert">
          <IconAlert />
          <pre>{run.error}</pre>
        </div>
      )}
      {current && <SqlResultTable key={active} result={current} label={`Result of statement ${active + 1}${scope ? ` for ${scope}` : ''}`} />}
      {!run.error && count === 0 && <p className="wb-command-tag">Nothing to run: the editor has no SQL statements.</p>}
    </div>
  );
}
