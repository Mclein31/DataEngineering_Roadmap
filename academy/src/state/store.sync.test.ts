import { describe, expect, it, vi } from 'vitest';
import type { ProgressSnapshot } from './types';

// Stand-in for the sync file: hands the store a remote snapshot with one note, as a real sync would.
vi.mock('./sync', async (orig) => {
  const real = await orig<typeof import('./sync')>();
  return {
    ...real,
    syncWithFile: async (
      _getLocal: () => ProgressSnapshot,
      applyRemote: (r: ProgressSnapshot, skipped: number) => unknown,
      nowIso: () => string,
    ) => {
      const remote = real.emptySnapshot(nowIso());
      remote.notes = { 'from-other-laptop': { md: 'hi', updatedAt: nowIso() } } as ProgressSnapshot['notes'];
      applyRemote(remote, 0);
      return { ok: true, message: 'Synced.' };
    },
  };
});

describe('store change signal', () => {
  it('fires for learner changes but not for a sync merging the file in', async () => {
    const { createProgressStore } = await import('./store');
    const store = createProgressStore({ adapter: null });
    const onChange = vi.fn();
    const onAny = vi.fn();
    store.onLocalChange(onChange);
    store.subscribe(onAny);

    store.progress.setNote('l1', 'hello');
    expect(onChange).toHaveBeenCalledTimes(1);

    await store.progress.syncNow({ interactive: false });
    expect(store.getSnapshot().notes['from-other-laptop']).toBeDefined(); // the merge happened
    expect(onAny).toHaveBeenCalledTimes(2); // the page re-renders with it
    expect(onChange).toHaveBeenCalledTimes(1); // but it does not schedule another sync
  });
});
