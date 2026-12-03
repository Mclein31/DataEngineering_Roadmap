/**
 * SQL engine core: create / seed / run on a PGlite instance. Environment-agnostic — the Web Worker
 * (worker.ts) uses it in the browser and the vitest suites use it directly in Node.
 */
import { PGlite, type Results } from '@electric-sql/pglite';
import type { SqlResultSet, SqlRunResult } from '../types';
import { buildDataset } from './datasets';
import { commandTag, lineAt, lineCol, splitStatements, unsupportedStatement } from './statements';

/** Rows returned to the UI per result set; the rest is reported in the command tag. */
export const ROW_LIMIT = 1000;
/** Rows kept per result set while grading (results are compared in full, never the 1,000-row preview). */
export const GRADE_ROW_LIMIT = 100_000;

/** A result set plus the PostgreSQL type OID of every column (the grader normalises values by type). */
export interface TypedResultSet extends SqlResultSet {
  types: number[];
}
export interface CoreRunResult extends SqlRunResult {
  results: TypedResultSet[];
  /** Index of the statement that failed, when `error` is set. */
  failedStatement?: number;
}

/* ---------------- value conversion ---------------- */

const OID = {
  int8: 20,
  date: 1082,
  time: 1083,
  timestamp: 1114,
  timestamptz: 1184,
  timetz: 1266,
} as const;

const asText = (v: string) => v;
/**
 * Keep dates and times as PostgreSQL prints them ("2024-03-05 14:07:09+00") instead of JS Dates,
 * and bigint (COUNT(*), SUM of integers) as a plain number when it fits exactly.
 */
const PARSERS = {
  [OID.int8]: (v: string) => {
    const n = Number(v);
    return Number.isSafeInteger(n) ? n : v;
  },
  [OID.date]: asText,
  [OID.time]: asText,
  [OID.timestamp]: asText,
  [OID.timestamptz]: asText,
  [OID.timetz]: asText,
};

/** Make a value safe for postMessage/JSON and the result grid (no BigInt, no Date objects). */
export function toCell(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString();
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? String(v) : v.toISOString();
  if (Array.isArray(v)) return v.map(toCell);
  return v;
}

/* ---------------- instances ---------------- */

export interface CreateDbOptions {
  /** PGlite data dir, e.g. `idb://academy-playground`. Omitted = in memory. */
  dataDir?: string;
  /** Flush IndexedDB writes asynchronously (only meaningful with an idb:// data dir). */
  relaxedDurability?: boolean;
}

export async function createDb(opts: CreateDbOptions = {}): Promise<PGlite> {
  const pg = await PGlite.create(opts.dataDir, { parsers: PARSERS, relaxedDurability: opts.relaxedDurability });
  // The datasets are stored in UTC; make what learners see independent of the machine's zone.
  await pg.exec("SET TimeZone TO 'UTC'");
  return pg;
}

/** Load datasets (in order) and then the exercise's setup SQL into a database. */
export async function seed(pg: PGlite, datasets: readonly string[], setup?: string): Promise<void> {
  const unique = [...new Set(datasets)];
  for (const key of unique) {
    const sql = buildDataset(key);
    try {
      await pg.exec(sql);
    } catch (e) {
      throw new Error(`Loading the "${key}" dataset failed: ${errorText(e)}`);
    }
  }
  if (setup && setup.trim()) {
    const res = await runScript(pg, setup);
    if (res.error) throw new Error(`The exercise setup SQL failed:\n${res.error}`);
  }
}

/** Drop everything a learner can create, back to an empty `public` schema (used for the persistent playground). */
export async function wipe(pg: PGlite): Promise<void> {
  await pg.exec('ROLLBACK').catch(() => undefined);
  await pg.exec(`
RESET ROLE;
RESET SESSION AUTHORIZATION;
DO $wipe$
DECLARE s text; r text;
BEGIN
  FOR s IN SELECT nspname FROM pg_namespace
           WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
             AND nspname NOT LIKE 'pg\\_temp\\_%' AND nspname NOT LIKE 'pg\\_toast\\_temp\\_%'
  LOOP
    EXECUTE format('DROP SCHEMA %I CASCADE', s);
  END LOOP;
  CREATE SCHEMA public;
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname NOT LIKE 'pg\\_%' AND rolname <> current_user
  LOOP
    EXECUTE format('DROP OWNED BY %I', r);
    EXECUTE format('DROP ROLE %I', r);
  END LOOP;
END
$wipe$;
RESET ALL;
SET TimeZone TO 'UTC';`);
}

/* ---------------- running learner SQL ---------------- */

interface PgError {
  message: string;
  code?: string;
  position?: string;
  hint?: string;
  detail?: string;
  where?: string;
  internalQuery?: string;
  internalPosition?: string;
}

function errorText(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

function convert(res: Results, body: string, maxRows: number): TypedResultSet {
  const columns = res.fields.map((f) => f.name);
  const all = res.rows as unknown[][];
  const total = res.rowCount ?? all.length;
  const tag = commandTag(res.command, body);
  const truncated = all.length > maxRows;
  const rows = (truncated ? all.slice(0, maxRows) : all).map((r) => r.map(toCell));
  return {
    columns,
    rows,
    rowCount: Math.max(total, all.length),
    command: truncated ? `${tag} · truncated: showing the first ${maxRows} of ${all.length} rows` : tag,
    types: res.fields.map((f) => f.dataTypeID),
  };
}

/** psql-style error text: message, the offending line with a caret, detail and hint. */
export function formatPgError(e: unknown, script: string, stmtStart: number, stmtIndex: number, stmtCount: number): string {
  const err = (e && typeof e === 'object' ? e : { message: String(e) }) as PgError;
  const lines = [`ERROR:  ${err.message}`];
  const pos = err.position ? Number(err.position) : NaN;
  if (Number.isFinite(pos) && pos > 0) {
    const abs = stmtStart + pos - 1;
    const { line, col } = lineCol(script, abs);
    const text = lineAt(script, abs);
    const prefix = `LINE ${line}: `;
    lines.push(`${prefix}${text}`);
    lines.push(`${' '.repeat(prefix.length + col - 1)}^`);
    lines.push(`(line ${line}, column ${col}${stmtCount > 1 ? `, statement ${stmtIndex + 1} of ${stmtCount}` : ''})`);
  } else if (stmtCount > 1) {
    const { line } = lineCol(script, stmtStart);
    lines.push(`(statement ${stmtIndex + 1} of ${stmtCount}, starting on line ${line})`);
  }
  if (err.detail) lines.push(`DETAIL:  ${err.detail}`);
  if (err.hint) lines.push(`HINT:  ${err.hint}`);
  if (err.internalQuery) lines.push(`QUERY:  ${err.internalQuery}`);
  if (err.where) lines.push(`CONTEXT:  ${err.where}`);
  return lines.join('\n');
}

/** Extra learner hints for a few very common mistakes. */
async function extraHint(pg: PGlite, e: unknown): Promise<string | null> {
  const code = (e as PgError | null)?.code;
  if (code === '42P01') {
    try {
      const res = await pg.query<{ t: string }>(
        `SELECT table_schema || '.' || table_name AS t FROM information_schema.tables
         WHERE table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY 1 LIMIT 40`,
      );
      const names = res.rows.map((r) => r.t.replace(/^public\./, ''));
      return names.length ? `Tables in this database: ${names.join(', ')}.` : 'This database has no tables yet — create one with CREATE TABLE.';
    } catch {
      return null;
    }
  }
  if (code === '25P02') return 'An earlier statement in this transaction failed. Run ROLLBACK (or ROLLBACK TO SAVEPOINT …) to continue.';
  return null;
}

/** True when the session sits in a failed transaction block (every statement is rejected until ROLLBACK). */
export async function inFailedTransaction(pg: PGlite): Promise<boolean> {
  try {
    await pg.exec('SELECT 1');
    return false;
  } catch (e) {
    return (e as PgError).code === '25P02';
  }
}

/**
 * Run a script statement by statement (like psql): one result set per statement, stop at the first
 * error. Statements outside an explicit BEGIN … COMMIT commit on their own.
 */
export async function runScript(pg: PGlite, script: string, opts: { maxRows?: number } = {}): Promise<CoreRunResult> {
  const maxRows = opts.maxRows ?? ROW_LIMIT;
  const t0 = performance.now();
  const statements = splitStatements(script);
  const results: TypedResultSet[] = [];
  const done = (error?: string, failedStatement?: number): CoreRunResult => ({
    results,
    timeMs: Math.round(performance.now() - t0),
    ...(error !== undefined ? { error, failedStatement } : {}),
  });

  for (let k = 0; k < statements.length; k++) {
    const st = statements[k];
    const body = script.slice(st.bodyStart, st.start + st.text.length);
    const blocked = unsupportedStatement(body);
    if (blocked) {
      const { line } = lineCol(script, st.bodyStart);
      return done(`${blocked}${statements.length > 1 ? `\n(statement ${k + 1} of ${statements.length}, line ${line})` : ''}`, k);
    }
    try {
      const res = await pg.exec(st.text, { rowMode: 'array' });
      for (const r of res) results.push(convert(r, body, maxRows));
    } catch (e) {
      let msg = formatPgError(e, script, st.start, k, statements.length);
      const hint = await extraHint(pg, e);
      if (hint) msg += `\n${hint}`;
      else if (await inFailedTransaction(pg)) {
        msg += '\nYou are inside a transaction (BEGIN), which is now aborted: run ROLLBACK before trying again.';
      }
      return done(msg, k);
    }
  }
  return done();
}
