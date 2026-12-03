/** Page scaffolding shared by every page: header, titled sections, figures set as type. */
import type { ReactNode } from 'react';

interface HeaderProps {
  title: ReactNode;
  /** One or two sentences under the title. */
  lead?: ReactNode;
  /** Small facts in a row under the lead (hours, lessons, state badge…). */
  meta?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, lead, meta, actions }: HeaderProps) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        <h1>{title}</h1>
        {lead && <p className="page-lead">{lead}</p>}
        {meta && <div className="page-meta">{meta}</div>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

interface SectionProps {
  title: ReactNode;
  id?: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** A titled block of a page. Not a card: the card is opt-in with className="card". */
export function Section({ title, id, aside, children, className = '' }: SectionProps) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section className={`section ${className}`} id={id} aria-labelledby={headingId}>
      <div className="section-head">
        <h2 id={headingId}>{title}</h2>
        {aside && <div className="section-aside">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** A figure as type: value first, label under it. `value` null renders an honest dash. */
export function Stat({ label, value, sub }: { label: string; value: ReactNode | null; sub?: ReactNode }) {
  return (
    <div className="stat">
      <dt className="stat-label">{label}</dt>
      <dd className="stat-value num">{value === null || value === undefined ? <span className="muted">–</span> : value}</dd>
      {sub && <dd className="stat-sub">{sub}</dd>}
    </div>
  );
}

export function StatGrid({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <dl className="stat-grid" aria-label={label}>
      {children}
    </dl>
  );
}
