/** Hints revealed one at a time, and the reference solution behind a confirmation until the learner has tried twice. */
import { useEffect, useMemo, useRef } from 'react';
import { highlight } from '../../lib/highlight';
import { Prose } from './Prose';
import { IconBulb, IconCopy } from './icons';

export const SOLUTION_FREE_AFTER_ATTEMPTS = 2;

export function HintsList({ hints, used, onReveal, title }: { hints: string[]; used: number; onReveal: () => void; /** Exercise title: keeps the region name unique when several exercises share a page. */ title?: string }) {
  const lastRef = useRef<HTMLLIElement>(null);
  const prevUsed = useRef(used);
  useEffect(() => {
    if (used > prevUsed.current) lastRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    prevUsed.current = used;
  }, [used]);
  if (hints.length === 0) return null;
  const shown = hints.slice(0, used);
  return (
    <section className="wb-hints" aria-label={title ? `Hints for ${title}` : 'Hints'}>
      {shown.length > 0 && (
        <ol className="wb-hint-list">
          {shown.map((h, i) => (
            <li key={i} ref={i === shown.length - 1 ? lastRef : undefined} className="wb-hint">
              <span className="wb-hint-label">
                <IconBulb size={14} /> Hint {i + 1}
              </span>
              <Prose md={h} className="wb-hint-body" />
            </li>
          ))}
        </ol>
      )}
      {used < hints.length && used > 0 && (
        <button type="button" className="link-btn wb-hint-more" onClick={onReveal}>
          Show hint {used + 1} of {hints.length}
        </button>
      )}
    </section>
  );
}

export function SolutionBlock({
  solution,
  explanation,
  language,
  onCopyToEditor,
  noXp,
  title,
}: {
  /** Exercise title: keeps the region name unique when several exercises share a page. */
  title?: string;
  solution: string;
  explanation: string;
  language: 'sql' | 'python' | 'bash';
  onCopyToEditor?: () => void;
  /** Viewed before solving: tell the learner solving now earns no XP. */
  noXp: boolean;
}) {
  const html = useMemo(() => highlight(solution, language), [solution, language]);
  return (
    <section className="wb-solution" aria-label={title ? `Solution for ${title}` : 'Solution'}>
      <div className="wb-solution-head">
        <h3 className="wb-solution-title">Solution</h3>
        <span className="wb-solution-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void navigator.clipboard?.writeText(solution).catch(() => undefined)}
          >
            <IconCopy /> Copy
          </button>
          {onCopyToEditor && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onCopyToEditor}>
              Put in editor
            </button>
          )}
        </span>
      </div>
      {noXp && <p className="wb-solution-note">You viewed the solution before solving, so solving this exercise now earns no XP.</p>}
      <pre className="wb-solution-code" tabIndex={0} aria-label="Solution code">
        <code dangerouslySetInnerHTML={{ __html: html }} />
      </pre>
      {explanation && <Prose md={explanation} className="wb-solution-why" />}
    </section>
  );
}

/** Native modal confirmation (focus is trapped and restored by the browser). */
export function ConfirmSolutionDialog({
  open,
  attempts,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  attempts: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="wb-dialog" aria-labelledby="wb-dialog-title" onCancel={(e) => { e.preventDefault(); onCancel(); }}>
      <h2 id="wb-dialog-title" className="wb-dialog-title">Show the solution now?</h2>
      <p>
        {attempts === 0
          ? 'You have not checked an answer yet.'
          : `You have checked ${attempts === 1 ? 'one answer' : `${attempts} answers`} so far.`}{' '}
        The solution opens on its own after {SOLUTION_FREE_AFTER_ATTEMPTS} attempts. If you look now, solving this exercise afterwards earns no XP.
      </p>
      <div className="wb-dialog-actions">
        <button type="button" className="btn btn-secondary" onClick={onConfirm}>
          Show solution
        </button>
        <button type="button" className="btn btn-primary" onClick={onCancel} autoFocus>
          Keep trying
        </button>
      </div>
    </dialog>
  );
}
