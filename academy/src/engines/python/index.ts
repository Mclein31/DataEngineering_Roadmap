/** Python engine: Pyodide in a module Web Worker. Exports `pythonEngine` per src/engines/types.ts. */
import type { PythonExercise } from '../../content/types';
import type { GradeResult, PythonEngine, PythonRunOptions, PythonRunResult } from '../types';
import { buildGradeResult } from './grader';
import {
  DEFAULT_GRADE_TIMEOUT_MS,
  DEFAULT_RUN_TIMEOUT_MS,
  STOPPED_MESSAGE,
  appendCapped,
  timeoutMessage,
} from './helpers';
import { isWorkerResponse } from './protocol';
import type { ExecPayload, WorkerRequest } from './protocol';

const INIT_TIMEOUT_MS = 120_000; // first download (~10 MB) on a slow connection
const LOAD_TIMEOUT_MS = 180_000; // loading packages such as pandas before the code starts

type ExecRequest = Extract<WorkerRequest, { type: 'run' | 'grade' }>;
type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;

type Outcome =
  | { kind: 'done'; payload: ExecPayload; timeMs: number }
  | { kind: 'failed'; error: string; stdout: string; stderr: string; timeMs: number };

interface Active {
  id: number;
  stdout: string;
  stderr: string;
  startedAt: number | null;
  timeoutMs: number;
  timer: ReturnType<typeof setTimeout> | null;
  onStdout?: (chunk: string) => void;
  finish(o: Outcome): void;
}

let worker: Worker | null = null;
let initPromise: Promise<void> | null = null;
let initWaiter: { resolve(): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> } | null = null;
let active: Active | null = null;
let seq = 0;
let chain: Promise<unknown> = Promise.resolve();

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn);
  chain = p.catch(() => undefined);
  return p;
}

function clearActiveTimer(a: Active) {
  if (a.timer) clearTimeout(a.timer);
  a.timer = null;
}

/** Terminate the worker; whatever was waiting on it is settled. Pyodide is reloaded lazily on the next call. */
function killWorker(activeOutcomeError: string, initError = 'The Python runtime was stopped.') {
  const w = worker;
  worker = null;
  initPromise = null;
  w?.terminate();
  if (initWaiter) {
    clearTimeout(initWaiter.timer);
    initWaiter.reject(new Error(initError));
    initWaiter = null;
  }
  if (active) {
    const a = active;
    active = null;
    clearActiveTimer(a);
    a.finish({
      kind: 'failed',
      error: activeOutcomeError,
      stdout: a.stdout,
      stderr: a.stderr,
      timeMs: a.startedAt ? performance.now() - a.startedAt : 0,
    });
  }
}

function handleMessage(w: Worker, data: unknown) {
  if (w !== worker || !isWorkerResponse(data)) return;
  switch (data.type) {
    case 'ready':
      if (initWaiter) {
        clearTimeout(initWaiter.timer);
        initWaiter.resolve();
        initWaiter = null;
      }
      return;
    case 'init-error':
      if (initWaiter) {
        clearTimeout(initWaiter.timer);
        initWaiter.reject(new Error(data.message));
        initWaiter = null;
      }
      return;
    default:
  }
  const a = active;
  if (!a || !('id' in data) || data.id !== a.id) return;
  switch (data.type) {
    case 'started': {
      a.startedAt = performance.now();
      clearActiveTimer(a);
      a.timer = setTimeout(() => killWorker(timeoutMessage(a.timeoutMs)), a.timeoutMs);
      return;
    }
    case 'stdout':
      a.stdout = appendCapped(a.stdout, data.chunk);
      a.onStdout?.(data.chunk);
      return;
    case 'stderr':
      a.stderr = appendCapped(a.stderr, data.chunk);
      return;
    case 'result':
      active = null;
      clearActiveTimer(a);
      a.finish({ kind: 'done', payload: data.payload, timeMs: a.startedAt ? performance.now() - a.startedAt : 0 });
      return;
    case 'fatal':
      active = null;
      clearActiveTimer(a);
      a.finish({ kind: 'failed', error: data.message, stdout: a.stdout, stderr: a.stderr, timeMs: 0 });
      return;
    default:
  }
}

function ensureReady(): Promise<void> {
  if (initPromise) return initPromise;
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker = w;
  const p = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => killWorker(STOPPED_MESSAGE, 'Loading the Python runtime took too long.'),
      INIT_TIMEOUT_MS,
    );
    initWaiter = { resolve, reject, timer };
  });
  initPromise = p;
  w.onmessage = (ev: MessageEvent<unknown>) => handleMessage(w, ev.data);
  w.onerror = (ev: ErrorEvent) => {
    if (w !== worker) return;
    killWorker(`The Python worker crashed: ${ev.message || 'unknown error'}`, ev.message || 'The Python worker failed to start.');
  };
  p.catch(() => {
    if (worker === w) {
      worker = null;
      initPromise = null;
      w.terminate();
    }
  });
  w.postMessage({ type: 'init' } satisfies WorkerRequest);
  return p;
}

const LOAD_FAILED =
  'Could not load the Python runtime. The first load downloads about 10 MB, so check your internet connection and try again.';

async function execute(
  req: DistributiveOmit<ExecRequest, 'id'>,
  timeoutMs: number,
  onStdout?: (chunk: string) => void,
): Promise<Outcome> {
  try {
    await ensureReady();
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return { kind: 'failed', error: `${LOAD_FAILED} (${detail})`, stdout: '', stderr: '', timeMs: 0 };
  }
  const w = worker;
  if (!w) return { kind: 'failed', error: LOAD_FAILED, stdout: '', stderr: '', timeMs: 0 };
  const id = ++seq;
  return new Promise<Outcome>((resolve) => {
    const a: Active = {
      id,
      stdout: '',
      stderr: '',
      startedAt: null,
      timer: null,
      onStdout,
      timeoutMs,
      finish: resolve,
    };
    // Until the code actually starts (packages still loading) only a generous load deadline applies.
    a.timer = setTimeout(() => killWorker('Loading Python packages took too long. Check your connection and try again.'), LOAD_TIMEOUT_MS);
    active = a;
    w.postMessage({ ...req, id } as WorkerRequest);
  });
}

export const pythonEngine: PythonEngine = {
  ready() {
    return enqueue(() => ensureReady()).catch((e) => {
      throw new Error(`${LOAD_FAILED} (${e instanceof Error ? e.message : String(e)})`);
    });
  },

  run(code: string, opts: PythonRunOptions = {}): Promise<PythonRunResult> {
    const timeoutMs = opts.timeoutMs ?? DEFAULT_RUN_TIMEOUT_MS;
    return enqueue(async () => {
      const o = await execute(
        { type: 'run', code, files: opts.files ?? {}, packages: opts.packages ?? [] },
        timeoutMs,
        opts.onStdout,
      );
      if (o.kind === 'failed') {
        return { stdout: o.stdout, stderr: o.stderr, error: o.error, timeMs: o.timeMs, files: {} };
      }
      const p = o.payload;
      return { stdout: p.stdout, stderr: p.stderr, error: p.error, timeMs: o.timeMs, files: p.files };
    });
  },

  grade(ex: PythonExercise, code: string): Promise<GradeResult> {
    return enqueue(async () => {
      const o = await execute(
        {
          type: 'grade',
          code,
          files: ex.files ?? {},
          packages: ex.packages ?? [],
          tests: ex.tests.map((t) => ({ name: t.name, code: t.code })),
        },
        DEFAULT_GRADE_TIMEOUT_MS,
      );
      if (o.kind === 'failed') return buildGradeResult(ex.tests, { stdout: o.stdout, error: o.error });
      return buildGradeResult(ex.tests, {
        stdout: o.payload.stdout,
        error: o.payload.error,
        testResults: o.payload.tests,
      });
    });
  },

  interrupt() {
    if (active || initWaiter) killWorker(STOPPED_MESSAGE, STOPPED_MESSAGE);
  },
};
