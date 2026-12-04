/**
 * Automatic sync with the connected sync file (File System Access API).
 *
 * It runs the same read → merge → write as "Sync now":
 *   - once when the app opens (picks up what the other laptop wrote),
 *   - `delayMs` after the learner's last change (a burst of changes becomes one write),
 *   - when the app is hidden or closed, if a change has not been written yet (best effort: browsers may
 *     stop a closing page before the write ends, which is why the delayed sync does most of the work).
 * It never asks for file access by itself: browsers only allow that during a click. When access has lapsed
 * (typically after a browser restart) it pauses and `resume()` (from a click) asks again.
 */
import { useSyncExternalStore } from 'react';

export type AutoSyncStatus = 'off' | 'idle' | 'syncing' | 'paused' | 'error';

export interface AutoSyncState {
  status: AutoSyncStatus;
  /** ISO time of the last successful sync. */
  lastSyncedAt?: string;
  /** Result of the last sync, for the learner. */
  message?: string;
}

export interface AutoSyncDeps {
  sync(opts: { interactive: boolean }): Promise<{ ok: boolean; message: string; needsPermission?: boolean }>;
  hasFile(): Promise<boolean>;
  onLocalChange(cb: () => void): () => void;
  ready?: Promise<unknown>;
  now?: () => Date;
  delayMs?: number;
  /** Attach pagehide / visibilitychange listeners (default: when a window exists). */
  listenToPage?: boolean;
}

export function createAutoSync(deps: AutoSyncDeps) {
  const delayMs = deps.delayMs ?? 5000;
  const clock = deps.now ?? (() => new Date());
  let state: AutoSyncState = { status: 'off' };
  let connected = false;
  let dirty = false; // a learner change has not been written to the file yet
  let running: Promise<void> | undefined;
  let rerun = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  const set = (patch: Partial<AutoSyncState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };
  const clearTimer = () => { if (timer) { clearTimeout(timer); timer = undefined; } };

  /** One sync at a time; a request during a sync runs once more after it. */
  const run = (interactive: boolean): Promise<void> => {
    if (!connected) return Promise.resolve();
    if (state.status === 'paused' && !interactive) return Promise.resolve();
    if (running) { rerun = true; return running; }
    clearTimer();
    running = (async () => {
      do {
        rerun = false;
        const hadChanges = dirty;
        dirty = false;
        set({ status: 'syncing' });
        let r: { ok: boolean; message: string; needsPermission?: boolean };
        try { r = await deps.sync({ interactive }); } catch (e) { r = { ok: false, message: `Sync failed: ${(e as Error).message}` }; }
        if (!connected) { set({ status: 'off', message: undefined }); break; }
        if (r.ok) {
          set({ status: 'idle', lastSyncedAt: clock().toISOString(), message: r.message });
        } else {
          dirty = dirty || hadChanges; // keep the change for the next attempt
          set({ status: r.needsPermission ? 'paused' : 'error', message: r.message });
          break;
        }
        interactive = false;
      } while (rerun && connected);
      running = undefined;
    })();
    return running;
  };

  const schedule = () => {
    if (!connected) return;
    dirty = true;
    if (state.status === 'paused') return; // written after `resume()`
    clearTimer();
    timer = setTimeout(() => { timer = undefined; void run(false); }, delayMs);
  };

  const unsubscribe = deps.onLocalChange(schedule);

  const flushOnLeave = () => { if (dirty && connected) void run(false); };
  const onVisibility = () => { if (document.visibilityState === 'hidden') flushOnLeave(); };
  const listen = deps.listenToPage ?? typeof window !== 'undefined';
  if (listen) {
    window.addEventListener('pagehide', flushOnLeave);
    document.addEventListener('visibilitychange', onVisibility);
  }

  return {
    getState: () => state,
    subscribe(cb: () => void) { listeners.add(cb); return () => { listeners.delete(cb); }; },

    /** Reads whether a sync file is connected and, if so, syncs once. Call when the app starts. */
    async start(): Promise<void> {
      await deps.ready;
      let has = false;
      try { has = await deps.hasFile(); } catch { has = false; }
      connected = has;
      if (!has) { set({ status: 'off' }); return; }
      set({ status: 'idle' });
      await run(false);
    },

    /** After a file was connected (from a click): turn automatic sync on and sync now. */
    connected(): Promise<void> {
      connected = true;
      set({ status: 'idle', message: undefined });
      return run(true);
    },

    /** After the file was disconnected: stop syncing. */
    disconnected(): void {
      connected = false;
      dirty = false;
      clearTimer();
      set({ status: 'off', message: undefined, lastSyncedAt: undefined });
    },

    /** Sync now (from a click): may ask for file access, and resumes a paused automatic sync. */
    syncNow(): Promise<void> { return run(true); },

    dispose() {
      clearTimer();
      unsubscribe();
      if (listen) {
        window.removeEventListener('pagehide', flushOnLeave);
        document.removeEventListener('visibilitychange', onVisibility);
      }
    },
  };
}

export type AutoSync = ReturnType<typeof createAutoSync>;

export function useAutoSyncState(a: AutoSync): AutoSyncState {
  return useSyncExternalStore(a.subscribe, a.getState, a.getState);
}
