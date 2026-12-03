/**
 * Counts study time only while the page is visible AND the learner was active in the last 2 minutes
 * (pointer, keys, scroll, touch). Seconds are flushed to the progress store every 30 s, when the tab
 * hides and when the component unmounts.
 */
import { useEffect } from 'react';
import { progress } from '../state';

const IDLE_AFTER_MS = 120_000;
const TICK_MS = 1_000;
const FLUSH_EVERY_S = 30;

export function useStudyTimer(enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    let lastActivity = Date.now();
    let pending = 0;

    const flush = () => {
      if (pending > 0) {
        progress.addStudyTime(pending);
        pending = 0;
      }
    };
    const onActivity = () => {
      lastActivity = Date.now();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
      else lastActivity = Date.now();
    };

    const tick = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastActivity > IDLE_AFTER_MS) return;
      pending += TICK_MS / 1000;
      if (pending >= FLUSH_EVERY_S) flush();
    }, TICK_MS);

    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);

    return () => {
      window.clearInterval(tick);
      events.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [enabled]);
}
