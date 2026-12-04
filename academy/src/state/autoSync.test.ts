import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutoSync } from './autoSync';

type Result = { ok: boolean; message: string; needsPermission?: boolean };

function setup(opts: { hasFile?: boolean; results?: Result[] } = {}) {
  const changeCbs = new Set<() => void>();
  const calls: boolean[] = [];
  const results = [...(opts.results ?? [])];
  const sync = vi.fn(async ({ interactive }: { interactive: boolean }) => {
    calls.push(interactive);
    return results.shift() ?? { ok: true, message: 'Synced.' };
  });
  const a = createAutoSync({
    sync,
    hasFile: async () => opts.hasFile ?? true,
    onLocalChange: (cb) => { changeCbs.add(cb); return () => changeCbs.delete(cb); },
    delayMs: 5000,
    listenToPage: false,
  });
  const change = () => changeCbs.forEach((cb) => cb());
  return { a, sync, calls, change };
}

describe('automatic sync', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('syncs once at start, without asking for permission', async () => {
    const { a, calls } = setup();
    await a.start();
    expect(calls).toEqual([false]);
    expect(a.getState().status).toBe('idle');
    expect(a.getState().lastSyncedAt).toBeDefined();
  });

  it('stays off when no sync file is connected', async () => {
    const { a, sync, change } = setup({ hasFile: false });
    await a.start();
    change();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sync).not.toHaveBeenCalled();
    expect(a.getState().status).toBe('off');
  });

  it('turns a burst of changes into one sync after the delay', async () => {
    const { a, calls, change } = setup();
    await a.start();
    change(); await vi.advanceTimersByTimeAsync(2000);
    change(); await vi.advanceTimersByTimeAsync(2000);
    change();
    await vi.advanceTimersByTimeAsync(4999);
    expect(calls).toHaveLength(1); // only the start sync so far
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual([false, false]);
  });

  it('pauses when the browser needs a click, then resumes from syncNow', async () => {
    const { a, calls, change } = setup({ results: [{ ok: false, message: 'paused', needsPermission: true }] });
    await a.start();
    expect(a.getState().status).toBe('paused');
    change();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toEqual([false]); // no automatic attempts while paused
    await a.syncNow();
    expect(calls).toEqual([false, true]); // the click may ask for permission
    expect(a.getState().status).toBe('idle');
  });

  it('runs once more when a change arrives during a sync', async () => {
    let release!: () => void;
    const { a, sync, change } = setup();
    await a.start();
    sync.mockImplementationOnce(() => new Promise<Result>((r) => { release = () => r({ ok: true, message: 'ok' }); }));
    const first = a.syncNow();
    change();
    void a.syncNow();
    release();
    await first;
    await vi.advanceTimersByTimeAsync(0);
    expect(sync).toHaveBeenCalledTimes(3); // start, the slow one, the rerun
  });

  it('stops after disconnect', async () => {
    const { a, sync, change } = setup();
    await a.start();
    a.disconnected();
    change();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sync).toHaveBeenCalledTimes(1);
    expect(a.getState().status).toBe('off');
  });
});

