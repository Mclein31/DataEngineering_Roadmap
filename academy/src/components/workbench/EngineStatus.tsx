/** Inline engine loading / failure block: label, elapsed time against the expected time, and Retry on failure. */
import { useEffect, useState } from 'react';
import type { TaskStatus } from './engines';
import { IconAlert, IconOffline } from './icons';

/** Fraction shown for an elapsed time: linear up to 85% of the expected time, then easing toward 97% (never claims done). */
export function loadFraction(elapsedMs: number, expectedMs: number): number {
  if (expectedMs <= 0) return 0;
  const x = elapsedMs / expectedMs;
  if (x <= 0.85) return Math.max(0.04, x);
  return Math.min(0.97, 0.85 + (1 - Math.exp(-(x - 0.85) * 1.5)) * 0.12);
}

export function EngineStatus({ status, onRetry, compact = false }: { status: TaskStatus; onRetry?: () => void; compact?: boolean }) {
  const [now, setNow] = useState(() => performance.now());
  const loading = status.phase === 'loading';

  useEffect(() => {
    if (!loading) return;
    const id = window.setInterval(() => setNow(performance.now()), 200);
    return () => window.clearInterval(id);
  }, [loading]);

  if (status.phase === 'loading') {
    const elapsed = Math.max(0, now - (status.startedAt ?? now));
    const frac = loadFraction(elapsed, status.expectedMs ?? 3000);
    return (
      <div className={`wb-engine${compact ? ' wb-engine--compact' : ''}`} role="status" aria-live="polite">
        <div className="wb-engine-row">
          <span className="wb-engine-label">{status.label}</span>
          <span className="wb-engine-time tabular">{(elapsed / 1000).toFixed(1)} s</span>
        </div>
        <div className="progress progress-sm" aria-hidden="true">
          <span style={{ width: `${Math.round(frac * 100)}%` }} />
        </div>
        {status.detail && <p className="wb-engine-detail">{status.detail}</p>}
      </div>
    );
  }

  if (status.phase === 'error') {
    return (
      <div className={`wb-engine wb-engine--error${compact ? ' wb-engine--compact' : ''}`} role="alert">
        <div className="wb-engine-row">
          <span className="wb-engine-icon">{status.offline ? <IconOffline /> : <IconAlert />}</span>
          <span className="wb-engine-label">
            {status.offline ? 'You are offline.' : `${status.label?.replace(/…$/, '') ?? 'Loading'} failed.`}
          </span>
          {onRetry && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
              Retry
            </button>
          )}
        </div>
        <p className="wb-engine-detail">
          {status.offline
            ? 'The engine downloads once and is then cached for offline use. Reconnect and retry.'
            : status.error}
        </p>
      </div>
    );
  }
  return null;
}
