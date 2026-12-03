/** Progress bar and ring. The fill is always the true ratio; a zero has no stub. */
import type { ReactNode } from 'react';

interface BarProps {
  value: number; // 0..1
  label: string; // accessible name, e.g. "Phase 3 completion"
  size?: 'sm' | 'md' | 'lg';
  tone?: 'accent' | 'done';
  className?: string;
}

export function ProgressBar({ value, label, size = 'md', tone = 'accent', className = '' }: BarProps) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const pct = Math.round(v * 100);
  return (
    <div
      className={`progress ${size === 'sm' ? 'progress-sm' : size === 'lg' ? 'progress-lg' : ''} ${className}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      data-tone={tone === 'done' ? 'done' : undefined}
    >
      <span style={{ width: `${v * 100}%` }} />
    </div>
  );
}

interface RingProps {
  value: number; // 0..1
  size?: number;
  stroke?: number;
  label: string;
  children?: ReactNode;
}

export function ProgressRing({ value, size = 64, stroke = 5, label, children }: RingProps) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div
      className="ring-wrap"
      style={{ width: size, height: size }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
    >
      <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        {v > 0 && (
          <circle
            className="ring-fill"
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - v)}
          />
        )}
      </svg>
      {children !== undefined && <span className="ring-label">{children}</span>}
    </div>
  );
}
