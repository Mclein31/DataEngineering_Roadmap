/**
 * Keyboard access to scrollable panes. A pane that overflows must be reachable with Tab so a keyboard user can scroll it
 * (WCAG 2.1.1, axe "scrollable-region-focusable"); a pane that does not overflow stays out of the tab order.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

const overflows = (el: HTMLElement) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;

/** `tabIndex` to put on the element behind `ref`: 0 while it overflows, undefined otherwise. */
export function useScrollTabIndex<T extends HTMLElement>(): [RefObject<T>, 0 | undefined] {
  const ref = useRef<T>(null);
  const [tab, setTab] = useState<0 | undefined>(undefined);
  const measure = useCallback(() => {
    const el = ref.current;
    if (el) setTab(overflows(el) ? 0 : undefined);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // Content changes (a hint appears) alter scrollHeight without resizing the box.
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(measure);
    mo?.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      ro.disconnect();
      mo?.disconnect();
    };
  }, [measure]);
  return [ref, tab];
}

/** Give every overflowing `<pre>` inside `root` a tab stop (code blocks in rendered Markdown). */
export function syncPreTabStops(root: HTMLElement): void {
  for (const pre of root.querySelectorAll<HTMLElement>('pre')) {
    if (overflows(pre)) {
      if (!pre.hasAttribute('tabindex')) pre.setAttribute('tabindex', '0');
    } else if (pre.getAttribute('tabindex') === '0') pre.removeAttribute('tabindex');
  }
}
