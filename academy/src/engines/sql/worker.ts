/// Module Web Worker that hosts PGlite (PostgreSQL compiled to WASM). Created by index.ts; never imported directly.
/// A runaway query blocks this worker, never the UI: the main thread terminates and recreates it on timeout.
import type { PGlite } from '@electric-sql/pglite';
import { createDb, runScript, seed, wipe } from './core';
import { gradeSql } from './grader';
import type { WorkerRequest, WorkerResponse } from './protocol';
import { PLAYGROUND_DATA_DIR, seedSignature } from './protocol';

interface Session {
  pg: PGlite;
  datasets: string[];
  setup?: string;
  persistent: boolean;
}

const sessions = new Map<string, Session>();
/** One pre-created blank in-memory database (prewarm), used by the next open/grade. */
let spare: Promise<PGlite> | null = null;

const post = (msg: WorkerResponse) => (self as unknown as Worker).postMessage(msg);

async function freshDb(): Promise<PGlite> {
  if (spare) {
    const p = spare;
    spare = null;
    try {
      return await p;
    } catch {
      /* fall through to a new instance */
    }
  }
  return createDb();
}

const META_SQL = "SELECT shobj_description(oid, 'pg_database') AS d FROM pg_database WHERE datname = current_database()";
const metaComment = (sig: string) => `academy-playground ${sig}`;

async function writeMeta(pg: PGlite, sig: string) {
  await pg.exec(`DO $m$ BEGIN EXECUTE format('COMMENT ON DATABASE %I IS %L', current_database(), '${metaComment(sig)}'); END $m$;`);
}

/**
 * The learner's own playground lives in IndexedDB (idb://academy-playground) and survives reloads.
 * It is seeded only when it is new or was seeded with different datasets/setup.
 */
async function openPersistent(datasets: string[], setup?: string): Promise<PGlite> {
  let pg: PGlite;
  try {
    // every statement is flushed to IndexedDB before it returns, so nothing is pending when the database closes
    pg = await createDb({ dataDir: PLAYGROUND_DATA_DIR });
  } catch {
    // IndexedDB unavailable (private window, blocked storage): fall back to a database that lasts for this visit.
    pg = await freshDb();
    await seed(pg, datasets, setup);
    return pg;
  }
  const sig = seedSignature(datasets, setup);
  const meta = await pg.query<{ d: string | null }>(META_SQL).catch(() => null);
  if (meta?.rows[0]?.d !== metaComment(sig)) {
    await wipe(pg);
    await seed(pg, datasets, setup);
    await writeMeta(pg, sig);
  }
  return pg;
}

async function closeSession(key: string) {
  const s = sessions.get(key);
  sessions.delete(key);
  if (s) await s.pg.close().catch(() => undefined);
}

async function open(key: string, datasets: string[], setup: string | undefined, persistent: boolean) {
  await closeSession(key);
  let pg: PGlite;
  if (persistent) pg = await openPersistent(datasets, setup);
  else {
    pg = await freshDb();
    try {
      await seed(pg, datasets, setup);
    } catch (e) {
      await pg.close().catch(() => undefined);
      throw e;
    }
  }
  sessions.set(key, { pg, datasets, setup, persistent });
}

async function reset(key: string) {
  const s = sessions.get(key);
  if (!s) throw new Error('This database session is not open.');
  if (s.persistent) {
    await wipe(s.pg);
    await seed(s.pg, s.datasets, s.setup);
    await writeMeta(s.pg, seedSignature(s.datasets, s.setup));
    return;
  }
  await open(key, s.datasets, s.setup, false);
}

/** WASM aborts leave an instance unusable; the session is dropped so the main thread re-creates it. */
const isFatal = (e: unknown) => /RuntimeError|unreachable|out of bounds|Aborted\(|out of memory/i.test(String(e instanceof Error ? `${e.name} ${e.message}` : e));

async function handle(req: WorkerRequest): Promise<unknown> {
  switch (req.type) {
    case 'open':
      await open(req.key, req.datasets, req.setup, req.persistent);
      return null;
    case 'run': {
      const s = sessions.get(req.key);
      if (!s) throw new Error('This database session is not open.');
      const res = await runScript(s.pg, req.sql);
      // the grader-only type information stays in the worker
      return { ...res, results: res.results.map(({ types: _t, ...rest }) => (void _t, rest)) };
    }
    case 'reset':
      await reset(req.key);
      return null;
    case 'close':
      await closeSession(req.key);
      return null;
    case 'grade':
      return gradeSql(req.ex, req.sql, freshDb, (phase) => post({ id: req.id, type: 'phase', phase }));
    case 'prewarm':
      if (!spare) {
        spare = createDb();
        spare.catch(() => (spare = null));
      }
      await spare;
      return null;
  }
}

/** IndexedDB writes racing a close() are harmless (the data was flushed); don't let them look like a crash. */
const benign = (e: unknown) => /connection is closing|database connection is closed/i.test(String(e instanceof Error ? e.message : e));
self.addEventListener('error', (ev: ErrorEvent) => {
  if (benign(ev.error ?? ev.message)) ev.preventDefault();
});
self.addEventListener('unhandledrejection', (ev: PromiseRejectionEvent) => {
  if (benign(ev.reason)) ev.preventDefault();
});

self.addEventListener('message', (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  handle(req).then(
    (value) => post({ id: req.id, type: 'ok', value }),
    async (e: unknown) => {
      const fatal = isFatal(e);
      if (fatal && 'key' in req) await closeSession(req.key).catch(() => undefined);
      post({ id: req.id, type: 'err', message: e instanceof Error ? e.message : String(e), fatal });
    },
  );
});
