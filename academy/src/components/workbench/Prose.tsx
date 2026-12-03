/** Exercise Markdown (trusted, authored content) rendered with the app's Markdown pipeline; code-block Copy buttons work. */
import { useEffect, useMemo, useRef, type MouseEvent } from 'react';
import { renderMarkdown } from '../../lib/markdown';
import { syncPreTabStops } from './scrollFocus';

export function Prose({ md, className, headingOffset = 2 }: { md: string; className?: string; headingOffset?: number }) {
  const html = useMemo(() => renderMarkdown(md, { headingOffset }), [md, headingOffset]);
  const ref = useRef<HTMLDivElement>(null);
  // A code block wider than the pane scrolls sideways: make it reachable with the keyboard.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    syncPreTabStops(el);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncPreTabStops(el));
    ro.observe(el);
    return () => ro.disconnect();
  }, [html]);
  function onClick(e: MouseEvent<HTMLDivElement>) {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-copy]');
    if (!btn) return;
    const code = btn.closest('.code-block')?.querySelector('code')?.textContent ?? '';
    void navigator.clipboard?.writeText(code).then(
      () => {
        const label = btn.querySelector('span');
        if (!label) return;
        label.textContent = 'Copied';
        window.setTimeout(() => (label.textContent = 'Copy'), 1500);
      },
      () => undefined,
    );
  }
  return <div ref={ref} className={`md wb-prose${className ? ` ${className}` : ''}`} onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}
