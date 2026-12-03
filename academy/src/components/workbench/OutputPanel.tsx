/** Tabbed output area under the editor (Output / Checks / Files / Schema …). Panels stay mounted only while active. */
import type { ReactNode } from 'react';

export interface OutputTab {
  id: string;
  label: string;
  /** Small trailing marker, e.g. "2/3" or a dot for new output. */
  badge?: ReactNode;
  content: ReactNode;
}

export function OutputPanel({
  idBase,
  tabs,
  active,
  onChange,
  actions,
  className,
  label = 'Output',
}: {
  idBase: string;
  tabs: OutputTab[];
  active: string;
  onChange: (id: string) => void;
  /** Right side of the tab row. */
  actions?: ReactNode;
  className?: string;
  /** Accessible name of the output region; include the exercise title when several share a page. */
  label?: string;
}) {
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  const tid = (id: string) => `${idBase}-otab-${id}`;
  const pid = (id: string) => `${idBase}-opanel-${id}`;
  return (
    <section className={`wb-output${className ? ` ${className}` : ''}`} aria-label={label}>
      <div className="wb-output-head">
        <div className="tabs wb-output-tabs" role="tablist" aria-label={`${label} views`}>
          {tabs.map((t) => (
            <button
              key={t.id}
              id={tid(t.id)}
              type="button"
              role="tab"
              className="tab"
              aria-selected={t.id === current?.id}
              aria-controls={pid(t.id)}
              tabIndex={t.id === current?.id ? 0 : -1}
              onClick={() => onChange(t.id)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                e.preventDefault();
                const i = tabs.findIndex((x) => x.id === t.id);
                const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
                onChange(next.id);
                document.getElementById(tid(next.id))?.focus();
              }}
            >
              {t.label}
              {t.badge}
            </button>
          ))}
        </div>
        {actions && <div className="wb-output-actions">{actions}</div>}
      </div>
      {current && (
        <div className="wb-output-body" role="tabpanel" id={pid(current.id)} aria-labelledby={tid(current.id)}>
          {current.content}
        </div>
      )}
    </section>
  );
}
