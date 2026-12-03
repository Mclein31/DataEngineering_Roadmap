/** One statement's result: a grid (sticky header, NULL marked, numbers right-aligned), a command tag, or an EXPLAIN plan. */
import { memo, useMemo } from 'react';
import type { SqlResultSet } from '../../engines/types';
import { commandTag, formatCell, formatCount, isPlanResult, numericColumns } from './format';

export const DISPLAY_ROW_CAP = 1000;

export const SqlResultTable = memo(function SqlResultTable({ result, label }: { result: SqlResultSet; label?: string }) {
  const { columns, rows } = result;
  const shown = useMemo(() => (rows.length > DISPLAY_ROW_CAP ? rows.slice(0, DISPLAY_ROW_CAP) : rows), [rows]);
  const numeric = useMemo(() => numericColumns(shown, columns.length), [shown, columns.length]);

  if (isPlanResult(columns)) {
    const text = rows.map((r) => formatCell(r[0])).join('\n');
    return (
      <figure className="wb-plan">
        <figcaption className="wb-result-meta">Query plan</figcaption>
        <pre tabIndex={0} aria-label="Query plan">{text}</pre>
      </figure>
    );
  }

  if (columns.length === 0) {
    return (
      <p className="wb-command-tag">
        <span className="mono">{commandTag(result.command, result.rowCount)}</span>
      </p>
    );
  }

  const total = Math.max(result.rowCount ?? rows.length, rows.length);
  const capped = shown.length < total;

  return (
    <div className="wb-result">
      <div className="wb-grid-scroll" tabIndex={0} role="region" aria-label={label ?? 'Query result'}>
        <table className="wb-grid">
          <thead>
            <tr>
              <th scope="col" className="wb-grid-rownum" aria-label="Row number" />
              {columns.map((c, i) => (
                <th key={i} scope="col" className={numeric[i] ? 'num' : undefined}>
                  {c || <span className="muted">?column?</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, ri) => (
              <tr key={ri}>
                <td className="wb-grid-rownum">{ri + 1}</td>
                {columns.map((_, ci) => {
                  const v = r[ci];
                  if (v === null || v === undefined) {
                    return (
                      <td key={ci} className={numeric[ci] ? 'num' : undefined}>
                        <span className="wb-null">NULL</span>
                      </td>
                    );
                  }
                  const text = formatCell(v);
                  return (
                    <td key={ci} className={numeric[ci] ? 'num' : undefined} title={text.length > 60 ? text : undefined}>
                      {text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="wb-grid-empty">The query returned no rows.</p>}
      </div>
      <p className="wb-result-meta">
        <span className="tabular">{formatCount(total)} {total === 1 ? 'row' : 'rows'}</span>
        {capped && (
          <span>
            Showing the first {formatCount(shown.length)}. Add <code>LIMIT</code> or filter to see specific rows.
          </span>
        )}
      </p>
    </div>
  );
});
