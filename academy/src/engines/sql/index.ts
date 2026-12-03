/**
 * SQL engine (main thread): real PostgreSQL (PGlite, WASM) in a dedicated module Web Worker.
 * Exports `sqlEngine: SqlEngine` and `datasetCatalog: DatasetInfo[]` per src/engines/types.ts.
 *
 * - The worker is created lazily on first use (`prewarm()` starts it early).
 * - Requests run one at a time. A statement that runs longer than 10 s terminates the worker; a new
 *   one is created and sessions are re-seeded lazily the next time they are used.
 * - At most 3 sessions are kept open (least recently used is closed); grading uses its own
 *   throwaway database. A closed session is transparently re-created from its datasets on its next
 *   run, with a notice that earlier changes are gone (except the IndexedDB-backed playground).
 */
import type { SqlExercise } from '../../content/types';
import type { CheckResult, GradeResult, SqlEngine, SqlResultSet, SqlRunResult } from '../types';
import { datasetCatalog } from './catalog';
import { PLAYGROUND_SESSION, type GradePhase, type WorkerRequest, type WorkerResponse } from './protocol';

export { datasetCatalog, PLAYGROUND_SESSION };

export const MAX_LIVE_SESSIONS = 3;
export const QUERY_TIMEOUT_MS = 10_000;
/** Seeding datasets on a slow laptop, first start included (downloads ~16 MB of WASM + data once). */
const SEED_TIMEOUT_MS = 90_000;

const TIMEOUT_MESSAGE = 'Query cancelled after 10 s — check for a missing join condition (cartesian product)?';

interface Spec {
  datasets: string[];
  setup?: string;
  persistent: boolean;
  /** Open in the current worker. */
  live: boolean;
  /** Shown as a NOTICE the next time the session is re-created after being closed behind the learner's back. */
  notice?: string;
}

type Dist<T> = T extends unknown ? Omit<T, 'id'> : never;
type Request = Dist<WorkerRequest>;

interface Active {
  id: number;
  resolve(v: unknown): void;
  reject(e: Error): void;
  timer: ReturnType<typeof setTimeout> | null;
  arm(ms: number, message: string): void;
}

class EngineError extends Error {
  constructor(message: string, readonly kind: 'timeout' | 'crash' | 'fatal' | 'failed') {
    super(message);
  }
}

let worker: Worker | null = null;
let active: Active | null = null;
let seq = 0;
let chain: Promise<unknown> = Promise.resolve();
const specs = new Map<string, Spec>();
/** Live session keys, least recently used first. */
let lru: string[] = [];

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn);
  chain = p.catch(() => undefined);
  return p;
}

const touch = (key: string) => {
  lru = [...lru.filter((k) => k !== key), key];
};
const forget = (key: string) => {
  lru = lru.filter((k) => k !== key);
};

/** Terminate the worker: every session in it is gone (they are re-created lazily). */
function killWorker(reason: EngineError, culprit?: string) {
  const w = worker;
  worker = null;
  w?.terminate();
  for (const [key, spec] of specs) {
    if (!spec.live) continue;
    spec.live = false;
    if (key !== culprit) {
      spec.notice = spec.persistent
        ? 'PostgreSQL was restarted (another query was cancelled). Your playground database was reloaded from this browser\'s storage.'
        : 'PostgreSQL was restarted (another query was cancelled), so this database was re-created from its datasets: changes you made earlier in it are gone.';
    }
  }
  lru = [];
  const a = active;
  active = null;
  if (a) {
    if (a.timer) clearTimeout(a.timer);
    a.reject(reason);
  }
}

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  w.addEventListener('message', (ev: MessageEvent<WorkerResponse>) => {
    const msg = ev.data;
    const a = active;
    if (!a || msg.id !== a.id) return;
    if (msg.type === 'phase') {
      a.arm(phaseTimeout(msg.phase), phaseMessage(msg.phase));
      return;
    }
    active = null;
    if (a.timer) clearTimeout(a.timer);
    if (msg.type === 'ok') a.resolve(msg.value);
    else a.reject(new EngineError(msg.message, msg.fatal ? 'fatal' : 'failed'));
  });
  w.addEventListener('error', (ev) => {
    ev.preventDefault();
    if (worker !== w) return;
    killWorker(
      new EngineError(
        'The database engine crashed — most likely it ran out of memory. Does your query build a huge result (for example a join without a join condition)?' +
          (ev.message ? `\n(${ev.message})` : ''),
        'crash',
      ),
    );
  });
  worker = w;
  return w;
}

const phaseTimeout = (p: GradePhase) => (p === 'seed' ? SEED_TIMEOUT_MS : QUERY_TIMEOUT_MS);
const phaseMessage = (p: GradePhase) =>
  p === 'seed' ? 'Loading the exercise datasets took too long.' : p === 'user' ? TIMEOUT_MESSAGE : 'A check query was cancelled after 10 s.';

/** Send one request and wait for its answer (callers serialise through `enqueue`). */
function call<T>(req: Request, timeoutMs: number, timeoutMessage: string, culprit?: string): Promise<T> {
  const w = getWorker();
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    const a: Active = {
      id,
      resolve: resolve as (v: unknown) => void,
      reject,
      timer: null,
      arm(ms, message) {
        if (a.timer) clearTimeout(a.timer);
        a.timer = setTimeout(() => {
          if (active === a) killWorker(new EngineError(message, 'timeout'), culprit);
        }, ms);
      },
    };
    active = a;
    a.arm(timeoutMs, timeoutMessage);
    w.postMessage({ ...req, id } as WorkerRequest);
  });
}

const restartNote = (spec: Spec | undefined) =>
  spec?.persistent
    ? '\nPostgreSQL was restarted to stop it. Your playground tables are kept; only the cancelled statement (and an unfinished transaction) is lost.'
    : '\nPostgreSQL was restarted to stop it, so this database is re-created from its datasets the next time you run something — changes made since it was opened are gone.';

/** Make room for one more live session by closing the least recently used one. */
async function evictFor(key: string) {
  while (lru.filter((k) => k !== key).length >= MAX_LIVE_SESSIONS) {
    const victim = lru.find((k) => k !== key);
    if (!victim) break;
    forget(victim);
    const spec = specs.get(victim);
    if (spec) {
      spec.live = false;
      if (!spec.persistent) {
        spec.notice = `This database was closed to save memory (at most ${MAX_LIVE_SESSIONS} are kept open at once) and has been re-created from its datasets: changes you made earlier in it are gone.`;
      }
    }
    await call({ type: 'close', key: victim }, QUERY_TIMEOUT_MS, 'Closing a database took too long.').catch(() => undefined);
  }
}

async function openLive(key: string, spec: Spec): Promise<void> {
  await evictFor(key);
  try {
    await call({ type: 'open', key, datasets: spec.datasets, setup: spec.setup, persistent: spec.persistent }, SEED_TIMEOUT_MS, 'Starting the database took too long.', key);
  } catch (e) {
    forget(key);
    spec.live = false;
    throw e instanceof EngineError && e.kind === 'timeout'
      ? new Error(`${e.message} The datasets or the setup SQL may contain a very slow statement.`)
      : e;
  }
  spec.live = true;
  touch(key);
}

const noticeSet = (text: string): SqlResultSet => ({ columns: ['notice'], rows: [[text]], rowCount: 1, command: 'NOTICE' });

async function runNow(key: string, sql: string): Promise<SqlRunResult> {
  const spec = specs.get(key);
  if (!spec) return { results: [], error: 'This database session is not open. Reload the page or the exercise to start it again.', timeMs: 0 };
  let notice: string | undefined;
  if (!spec.live) {
    await openLive(key, spec);
    notice = spec.notice;
    spec.notice = undefined;
  }
  touch(key);
  const t0 = performance.now();
  try {
    const res = await call<SqlRunResult>({ type: 'run', key, sql }, QUERY_TIMEOUT_MS, TIMEOUT_MESSAGE, key);
    return notice ? { ...res, results: [noticeSet(notice), ...res.results] } : res;
  } catch (e) {
    const err = e as EngineError;
    if (err.kind === 'fatal') {
      spec.live = false;
      forget(key);
    }
    const extra = err.kind === 'timeout' || err.kind === 'crash' ? restartNote(spec) : err.kind === 'fatal' ? '\nThe database had to be restarted; it is re-created on your next run.' : '';
    return { results: notice ? [noticeSet(notice)] : [], error: `${err.message}${extra}`, timeMs: Math.round(performance.now() - t0) };
  }
}

function failedGrade(ex: SqlExercise, error: string): GradeResult {
  const checks: CheckResult[] = ex.checks.map((c) => ({ name: c.name, passed: false, weight: c.weight ?? 1, message: 'Not checked: grading stopped early.' }));
  return { score: 0, passed: false, checks, error };
}

export const sqlEngine: SqlEngine = {
  open(sessionKey, datasets, setup) {
    return enqueue(async () => {
      const prev = specs.get(sessionKey);
      const spec: Spec = { datasets: [...datasets], setup, persistent: sessionKey === PLAYGROUND_SESSION, live: prev?.live ?? false };
      specs.set(sessionKey, spec);
      await openLive(sessionKey, spec);
    });
  },

  run(sessionKey, sql) {
    return enqueue(() => runNow(sessionKey, sql)).catch((e: unknown) => ({
      results: [],
      error: e instanceof Error ? e.message : String(e),
      timeMs: 0,
    }));
  },

  reset(sessionKey) {
    return enqueue(async () => {
      const spec = specs.get(sessionKey);
      if (!spec) throw new Error('This database session is not open.');
      spec.notice = undefined;
      if (!spec.live) return openLive(sessionKey, spec);
      touch(sessionKey);
      await call({ type: 'reset', key: sessionKey }, SEED_TIMEOUT_MS, 'Resetting the database took too long.', sessionKey);
    });
  },

  close(sessionKey) {
    return enqueue(async () => {
      const spec = specs.get(sessionKey);
      specs.delete(sessionKey);
      forget(sessionKey);
      if (spec?.live && worker) await call({ type: 'close', key: sessionKey }, QUERY_TIMEOUT_MS, 'Closing a database took too long.').catch(() => undefined);
    });
  },

  grade(ex, userSql) {
    return enqueue(async () => {
      try {
        return await call<GradeResult>(
          { type: 'grade', ex: { datasets: ex.datasets, setup: ex.setup, checks: ex.checks }, sql: userSql },
          SEED_TIMEOUT_MS,
          'Preparing the grading database took too long.',
        );
      } catch (e) {
        const err = e as EngineError;
        const extra = err.kind === 'timeout' || err.kind === 'crash' ? '\nPostgreSQL was restarted to stop it; your own editor session is re-created on your next run.' : '';
        return failedGrade(ex, `${err.message}${extra}`);
      }
    });
  },
};

/** Start the worker and PostgreSQL ahead of time (e.g. when an exercise page opens). Safe to call repeatedly. */
export function prewarm(): Promise<void> {
  return enqueue(() => call<void>({ type: 'prewarm' }, SEED_TIMEOUT_MS, 'Starting PostgreSQL took too long.')).catch(() => undefined);
}
