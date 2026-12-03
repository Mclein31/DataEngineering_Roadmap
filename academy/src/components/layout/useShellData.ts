/** Shared data for the shell: content (loaded without suspending the frame), a minute clock, nav targets. */
import { useEffect, useState } from 'react';
import { loadContent, type ContentRegistry } from '../../lib/content';
import { phasePath } from '../../lib/curriculum';
import { dueReviews, recommendedNext, type ProgressSnapshot } from '../../state';

/** The curriculum once loaded, or null while loading (the shell never suspends on it). */
export function useLoadedContent(): ContentRegistry | null {
  const [content, setContent] = useState<ContentRegistry | null>(null);
  useEffect(() => {
    let alive = true;
    loadContent().then(
      (c) => alive && setContent(c),
      () => alive && setContent({ phases: [], projects: [], credentials: [] }),
    );
    return () => {
      alive = false;
    };
  }, []);
  return content;
}

/** Re-renders every `ms` so time-based figures (due reviews, today) stay current. */
export function useNow(ms = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

export function learnTarget(snap: ProgressSnapshot, content: ContentRegistry | null): string {
  if (!content || !content.phases.length) return '/roadmap';
  const next = recommendedNext(snap, content.phases).next;
  return phasePath(next?.phaseId ?? content.phases[0].id);
}

export function dueCount(snap: ProgressSnapshot, now: Date): number {
  return dueReviews(snap, now).length;
}
