/**
 * Lazy access to the three engines (each its own chunk, loaded on first use) plus a small
 * ref-counted SQL session manager so a workbench can open its session once and close it when unmounted.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DatasetInfo, PythonEngine, SqlEngine, CreateShell, GradeCli } from '../../engines/types';

/* ---------------- module loaders ---------------- */

interface SqlModule { sqlEngine: SqlEngine; datasetCatalog: DatasetInfo[] }
interface CliModule { createShell: CreateShell; gradeCli: GradeCli }

let sqlModule: Promise<SqlModule> | null = null;
let cliModule: Promise<CliModule> | null = null;
let pythonModule: Promise<PythonEngine> | null = null;

function retryable<T>(get: () => Promise<T> | null, set: (p: Promise<T> | null) => void, load: () => Promise<T>): Promise<T> {
  let p = get();
  if (!p) {
    p = load();
    set(p);
    p.catch(() => set(null)); // a failed load (offline) can be retried
  }
  return p;
}

export function loadSqlModule(): Promise<SqlModule> {
  return retryable(() => sqlModule, (p) => (sqlModule = p), () =>
    import('../../engines/sql').then((m) => ({ sqlEngine: m.sqlEngine, datasetCatalog: m.datasetCatalog })),
  );
}

export function loadCliModule(): Promise<CliModule> {
  return retryable(() => cliModule, (p) => (cliModule = p), () =>
    import('../../engines/cli').then((m) => ({ createShell: m.createShell, gradeCli: m.gradeCli })),
  );
}

export function loadPythonModule(): Promise<PythonEngine> {
  return retryable(() => pythonModule, (p) => (pythonModule = p), () => import('../../engines/python').then((m) => m.pythonEngine));
}

/* ---------------- Python readiness ---------------- */

let pythonReady = false;
let pythonEverLoaded = false;

/** Load Pyodide (first time: download, then browser-cached). Resolves with the engine once it can run code. */
export async function readyPython(): Promise<PythonEngine> {
  const engine = await loadPythonModule();
  await engine.ready();
  pythonReady = true;
  pythonEverLoaded = true;
  return engine;
}
export const isPythonReady = () => pythonReady;
export const wasPythonLoaded = () => pythonEverLoaded;

/** Stop button: the engine terminates its worker; the next run reloads Pyodide from the browser cache. */
export async function stopPython(): Promise<void> {
  const engine = await loadPythonModule();
  engine.interrupt();
  pythonReady = false;
}

/* ---------------- SQL sessions ---------------- */

interface Session { sig: string; refs: number; ready: Promise<void> | null; closeTimer: ReturnType<typeof setTimeout> | null }
const sessions = new Map<string, Session>();
let sqlEverOpened = false;
export const wasSqlOpened = () => sqlEverOpened;

const sigOf = (datasets: string[], setup?: string) => JSON.stringify([[...datasets].sort(), setup ?? '']);

/** Mark a session as in use by a mounted component (closing is deferred while any user remains). */
export function retainSqlSession(key: string): void {
  const s = sessions.get(key);
  if (s) {
    s.refs++;
    if (s.closeTimer) clearTimeout(s.closeTimer);
    s.closeTimer = null;
  } else {
    sessions.set(key, { sig: '', refs: 1, ready: null, closeTimer: null });
  }
}

/** Release a session; when nobody uses it for a moment it is closed to free memory. */
export function releaseSqlSession(key: string, delayMs = 4000): void {
  const s = sessions.get(key);
  if (!s) return;
  s.refs = Math.max(0, s.refs - 1);
  if (s.refs > 0) return;
  if (s.closeTimer) clearTimeout(s.closeTimer);
  s.closeTimer = setTimeout(() => {
    const cur = sessions.get(key);
    if (!cur || cur.refs > 0) return;
    sessions.delete(key);
    if (cur.ready) {
      void loadSqlModule()
        .then(({ sqlEngine }) => sqlEngine.close(key))
        .catch(() => undefined);
    }
  }, delayMs);
}

export function isSqlSessionOpen(key: string, datasets: string[], setup?: string): boolean {
  const s = sessions.get(key);
  return !!s && !!s.ready && s.sig === sigOf(datasets, setup);
}

/** Open (or reuse) a seeded session. Re-opens when the datasets/setup differ from what the session was opened with. */
export async function ensureSqlSession(key: string, datasets: string[], setup?: string): Promise<SqlEngine> {
  const { sqlEngine } = await loadSqlModule();
  const sig = sigOf(datasets, setup);
  let s = sessions.get(key);
  if (!s) {
    s = { sig: '', refs: 0, ready: null, closeTimer: null };
    sessions.set(key, s);
  }
  if (!s.ready || s.sig !== sig) {
    const sess = s;
    sess.sig = sig;
    const ready = sqlEngine.open(key, datasets, setup);
    sess.ready = ready;
    ready.then(
      () => { sqlEverOpened = true; },
      () => { if (sess.ready === ready) sess.ready = null; },
    );
  }
  await s.ready;
  return sqlEngine;
}

export async function resetSqlSession(key: string, datasets: string[], setup?: string): Promise<SqlEngine> {
  const { sqlEngine } = await loadSqlModule();
  const s = sessions.get(key);
  if (s?.ready && s.sig === sigOf(datasets, setup)) {
    const ready = s.ready.then(() => sqlEngine.reset(key));
    s.ready = ready;
    ready.catch(() => { if (s.ready === ready) s.ready = null; });
    await ready;
    return sqlEngine;
  }
  return ensureSqlSession(key, datasets, setup);
}

/** Forget a session (e.g. the persistent playground was wiped) and close it now. */
export async function dropSqlSession(key: string): Promise<void> {
  const s = sessions.get(key);
  sessions.delete(key);
  if (s?.closeTimer) clearTimeout(s.closeTimer);
  if (s?.ready) {
    const { sqlEngine } = await loadSqlModule();
    await sqlEngine.close(key).catch(() => undefined);
  }
}

/* ---------------- task status hook (loading / error with retry) ---------------- */

export type TaskPhase = 'idle' | 'loading' | 'ready' | 'error';
export interface TaskStatus {
  phase: TaskPhase;
  /** e.g. "Starting PostgreSQL…" */
  label?: string;
  /** e.g. "First time takes about 3 s" */
  detail?: string;
  expectedMs?: number;
  startedAt?: number;
  error?: string;
  offline?: boolean;
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  return 'Unknown error';
}

/** Runs async loads and keeps a status the EngineStatus component can show. Ignores results after unmount. */
export function useTaskStatus() {
  const [status, setStatus] = useState<TaskStatus>({ phase: 'idle' });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const track = useCallback(async <T,>(fn: () => Promise<T>, info: { label: string; detail?: string; expectedMs: number }): Promise<T> => {
    if (alive.current) setStatus({ phase: 'loading', label: info.label, detail: info.detail, expectedMs: info.expectedMs, startedAt: performance.now() });
    try {
      const v = await fn();
      if (alive.current) setStatus({ phase: 'ready' });
      return v;
    } catch (e) {
      if (alive.current) {
        setStatus({ phase: 'error', label: info.label, error: errorMessage(e), offline: typeof navigator !== 'undefined' && !navigator.onLine });
      }
      throw e;
    }
  }, []);
  const clear = useCallback(() => setStatus({ phase: 'idle' }), []);
  return { status, track, clear };
}
