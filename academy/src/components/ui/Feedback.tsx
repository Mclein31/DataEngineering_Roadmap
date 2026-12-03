/** Empty states, skeletons, confirmation dialog, page-level error boundary. */
import { Component, useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

export function EmptyState({
  title,
  children,
  action,
  center = false,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  center?: boolean;
}) {
  return (
    <div className={`empty${center ? ' empty-center' : ''}`}>
      <strong>{title}</strong>
      {children && <div>{children}</div>}
      {action}
    </div>
  );
}

export function SkeletonLines({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="skeleton skeleton-text" style={{ width: `${92 - i * 14}%` }} />
      ))}
    </div>
  );
}

/** Route-level loading: the page frame with flat bars at their real size. */
export function PageSkeleton() {
  return (
    <div className="page" aria-busy="true" aria-label="Loading">
      <span className="skeleton skeleton-title" />
      <span className="skeleton skeleton-text" style={{ width: '55%', marginTop: 12 }} />
      <div className="card" style={{ marginTop: 24 }}>
        <SkeletonLines lines={4} />
      </div>
    </div>
  );
}

interface ConfirmProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** When set, the learner must type this word to enable the confirm button. */
  typeToConfirm?: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({ open, title, children, confirmLabel, danger, typeToConfirm, onConfirm, onClose }: ConfirmProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="confirm-title">
      <form
        method="dialog"
        className="stack-16"
        onSubmit={(e) => {
          e.preventDefault();
          if (typeToConfirm && inputRef.current?.value.trim() !== typeToConfirm) return;
          onConfirm();
          onClose();
        }}
      >
        <h2 id="confirm-title">{title}</h2>
        <div className="muted">{children}</div>
        {typeToConfirm && (
          <label className="field">
            <span className="field-label">
              Type <span className="mono">{typeToConfirm}</span> to confirm
            </span>
            <input ref={inputRef} className="input" autoComplete="off" spellCheck={false} />
          </label>
        )}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={`btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}

interface BoundaryState {
  error: Error | null;
}

interface BoundaryProps {
  children: ReactNode;
  resetKey?: string;
  /** What failed, in the learner's words ("page", "exercise", "diagram"). Anything but "page" renders inline. */
  what?: string;
}

/** Catches render errors in a page (or one block of it) so the rest of the app keeps working. */
export class PageErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };
  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }
  componentDidUpdate(prev: BoundaryProps) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    const what = this.props.what ?? 'page';
    const chunk = /dynamically imported module|Failed to fetch|Importing a module script failed|error loading dynamically/i.test(this.state.error.message);
    const box = (
      <div className="callout" data-tone="mistake" role="alert">
        <span className="callout-icon">
          <Icon name="alert" />
        </span>
        <span className="callout-title">{chunk ? `This ${what} could not be loaded` : `This ${what} hit an error`}</span>
        <div className="callout-body stack-12">
          <p>
            {chunk
              ? 'Part of the app failed to download. Check your connection, then reload. Your progress is saved.'
              : `${this.state.error.message || 'Something went wrong while showing it.'} Your progress is saved.`}
          </p>
          <div className="row row-wrap">
            <button className="btn btn-secondary btn-sm" onClick={() => window.location.reload()}>
              Reload
            </button>
            {what === 'page' ? (
              <a className="btn btn-ghost btn-sm" href="#/">
                Go to dashboard
              </a>
            ) : (
              <button className="btn btn-ghost btn-sm" onClick={() => this.setState({ error: null })}>
                Try again
              </button>
            )}
          </div>
        </div>
      </div>
    );
    return what === 'page' ? <div className="page">{box}</div> : box;
  }
}
