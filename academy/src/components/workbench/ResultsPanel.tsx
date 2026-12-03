/** Grading feedback: weighted score bar, one row per check with its message, and runtime errors. */
import type { ReactNode } from 'react';
import type { GradeResult } from '../../engines/types';
import { IconAlert, IconCircleCheck, IconCircleX } from './icons';

export function ResultsPanel({ result, grading, note, empty }: { result: GradeResult | null; grading?: boolean; note?: ReactNode; empty?: ReactNode }) {
  if (grading && !result) {
    return (
      <div className="wb-results" aria-busy="true">
        <p className="wb-results-msg">Checking your answer…</p>
      </div>
    );
  }
  if (!result) return <div className="wb-output-empty">{empty}</div>;

  const passedCount = result.checks.filter((c) => c.passed).length;
  const total = result.checks.length;
  const pct = Math.round(result.score * 100);
  const weighted = new Set(result.checks.map((c) => c.weight)).size > 1;

  return (
    <div className="wb-results" aria-busy={grading || undefined}>
      <div className="wb-score" data-passed={result.passed || undefined}>
        <div className="wb-score-row">
          <strong className="wb-score-title">
            {result.passed ? 'All checks passed' : total === 0 ? 'Not graded' : `${passedCount} of ${total} checks passed`}
          </strong>
          <span className="wb-score-pct tabular">{pct}%</span>
        </div>
        <div
          className="progress"
          data-tone={result.passed ? 'done' : undefined}
          role="meter"
          aria-label="Score"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <span style={{ width: `${pct}%` }} />
        </div>
        {note && <div className="wb-score-note">{note}</div>}
      </div>

      {result.error && (
        <div className="wb-error" role="alert">
          <IconAlert />
          <pre>{result.error}</pre>
        </div>
      )}

      {total > 0 && (
        <ul className="wb-checks">
          {result.checks.map((c, i) => (
            <li key={i} className="wb-check" data-passed={c.passed || undefined}>
              <span className="wb-check-icon">{c.passed ? <IconCircleCheck /> : <IconCircleX />}</span>
              <span className="wb-check-body">
                <span className="wb-check-name">
                  {c.name}
                  <span className="sr-only">{c.passed ? ' — passed' : ' — failed'}</span>
                  {weighted && <span className="wb-check-weight tabular"> ×{c.weight}</span>}
                </span>
                {!c.passed && c.message && <span className="wb-check-msg">{c.message}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {result.output && result.output.trim() && (
        <details className="wb-results-output">
          <summary>Output while grading</summary>
          <pre tabIndex={0} aria-label="Output while grading">{result.output}</pre>
        </details>
      )}
    </div>
  );
}
