/**
 * SQL grader. `gradeSql` seeds a fresh, throwaway database (exercise datasets + setup), runs the
 * learner's SQL, then every check in the SAME session, and always closes the database.
 *
 *  - resultMatches: the learner's LAST result set vs the result of `expected` — same column count,
 *    same rows (numbers by value with a 1e-9 tolerance, dates/timestamps as ISO text, NULL = NULL),
 *    as a multiset unless `ordered: true`.
 *  - assert: run `query`; the first column of the first row must be truthy, or equal `equals`.
 *
 * The comparison helpers are pure and exported for tests.
 */
import type { PGlite } from '@electric-sql/pglite';
import type { SqlCheck, SqlExercise } from '../../content/types';
import type { CheckResult, GradeResult } from '../types';
import { GRADE_ROW_LIMIT, inFailedTransaction, runScript, seed, type TypedResultSet } from './core';

/* ---------------- value normalisation ---------------- */

const NUMERIC_OIDS = new Set([20, 21, 23, 26, 700, 701, 1700, 790]); // int8/2/4, oid, float4/8, numeric, money
const TS_OIDS = new Set([1114, 1184]);
const JSON_OIDS = new Set([114, 3802]);

export type Norm = null | number | string | boolean | Norm[];

const TS_RE = /^(\d{4,}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(\.\d+)?(Z|[+-]\d\d(?::?\d\d){0,2})?( BC)?$/;

/** Timestamps as ISO text in UTC with microseconds: `2024-03-05T14:07:09.000000`. */
export function normTimestamp(s: string): string {
  const m = TS_RE.exec(s.trim());
  if (!m) return s;
  const [, date, time, frac = '', zone, bc] = m;
  const micros = (frac.slice(1) + '000000').slice(0, 6);
  if (!zone || zone === 'Z' || bc) return `${date}T${time}.${micros}${bc ?? ''}`;
  const sign = zone[0] === '-' ? -1 : 1;
  const parts = zone.slice(1).replace(/:/g, '');
  const offMin = sign * (Number(parts.slice(0, 2)) * 60 + Number(parts.slice(2, 4) || 0));
  const offSec = sign * Number(parts.slice(4, 6) || 0);
  const ms = Date.parse(`${date}T${time}Z`) - (offMin * 60 + offSec) * 1000;
  if (Number.isNaN(ms)) return `${date}T${time}.${micros}${zone}`;
  return `${new Date(ms).toISOString().slice(0, 19)}.${micros}`;
}

function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/** Normalise one cell for comparison, using the column's PostgreSQL type. */
export function normalizeValue(v: unknown, typeOid?: number): Norm {
  if (v === null || v === undefined) return null;
  if (typeOid !== undefined && JSON_OIDS.has(typeOid)) return `json:${canonicalJson(typeof v === 'string' ? safeParse(v) : v)}`;
  if (Array.isArray(v)) return v.map((x) => normalizeValue(x, elementOid(typeOid)));
  if (typeof v === 'number') return v;
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'boolean') return v;
  if (v instanceof Date) return normTimestamp(v.toISOString());
  if (v instanceof Uint8Array) return `\\x${[...v].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  if (typeof v === 'string') {
    if (typeOid !== undefined && NUMERIC_OIDS.has(typeOid)) {
      const n = Number(v.replace(/[$,]/g, ''));
      if (Number.isFinite(n) || v === 'NaN' || /Infinity/.test(v)) return Number.isNaN(n) ? 'NaN' : n;
      return v;
    }
    if (typeOid !== undefined && TS_OIDS.has(typeOid)) return normTimestamp(v);
    return v; // date, time, interval, text …: PostgreSQL prints them canonically
  }
  return canonicalJson(v);
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

/** Element OIDs of the array types we can meaningfully normalise. */
function elementOid(arrayOid?: number): number | undefined {
  const map: Record<number, number> = { 1005: 21, 1007: 23, 1016: 20, 1021: 700, 1022: 701, 1231: 1700, 1182: 1082, 1115: 1114, 1185: 1184, 199: 114, 3807: 3802 };
  return arrayOid === undefined ? undefined : map[arrayOid];
}

const close = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

export function valuesEqual(a: Norm, b: Norm): boolean {
  if (a === null || b === null) return a === b;
  if (typeof a === 'number' && typeof b === 'number') return close(a, b);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => valuesEqual(x, b[i]));
  return a === b;
}

/** Hash key used for the order-insensitive multiset match (numbers rounded to 12 significant digits). */
function rowKey(row: Norm[]): string {
  const k = (v: Norm): string => {
    if (v === null) return 'N';
    if (typeof v === 'number') return `n${Object.is(v, -0) ? 0 : Number(v.toPrecision(12))}`;
    if (typeof v === 'boolean') return v ? 'T' : 'F';
    if (Array.isArray(v)) return `[${v.map(k).join(',')}]`;
    return `s${JSON.stringify(v)}`;
  };
  return row.map(k).join('|');
}

/* ---------------- result comparison ---------------- */

export interface Comparable {
  columns: string[];
  rows: unknown[][];
  types?: number[];
}

export interface CompareOutcome {
  passed: boolean;
  message?: string;
}

export function formatRow(row: unknown[]): string {
  const cell = (v: unknown): string => {
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'string') return `'${v.length > 40 ? `${v.slice(0, 37)}…` : v}'`;
    if (Array.isArray(v)) return `{${v.map(cell).join(',')}}`;
    if (typeof v === 'object' && !(v instanceof Uint8Array)) return JSON.stringify(v);
    return String(v);
  };
  return `(${row.map(cell).join(', ')})`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Compare the learner's result with the expected one. Column NAMES are not graded (only the count),
 * so aliases are free; values are compared by value.
 */
export function compareResults(actual: Comparable, expected: Comparable, ordered = false): CompareOutcome {
  const ac = actual.columns.length;
  const ec = expected.columns.length;
  if (ac !== ec) {
    return {
      passed: false,
      message: `Column count differs: expected ${plural(ec, 'column')} (${expected.columns.join(', ')}), got ${ac} (${actual.columns.join(', ') || 'none'}).`,
    };
  }
  const norm = (r: Comparable) => r.rows.map((row) => row.map((v, i) => normalizeValue(v, r.types?.[i])));
  const a = norm(actual);
  const e = norm(expected);
  if (a.length !== e.length) {
    const diff = multisetDiff(a, e, actual.rows, expected.rows);
    let msg = `Expected ${plural(e.length, 'row')}, got ${a.length}.`;
    if (diff.missing.length && a.length < e.length) msg += ` Missing, for example: ${diff.missing.slice(0, 2).join('; ')}.`;
    else if (diff.extra.length && a.length > e.length) msg += ` Rows that should not be there, for example: ${diff.extra.slice(0, 2).join('; ')}.`;
    if (a.length > e.length && diff.missing.length === 0 && hasDuplicates(a)) msg += ' Some rows appear more than once — check your joins, or whether you need DISTINCT.';
    return { passed: false, message: msg };
  }
  if (ordered) {
    for (let i = 0; i < e.length; i++) {
      if (!e[i].every((v, c) => valuesEqual(v, a[i][c]))) {
        const sameSet = multisetDiff(a, e, actual.rows, expected.rows);
        if (!sameSet.missing.length && !sameSet.extra.length) {
          return {
            passed: false,
            message: `The rows are right but the order is not: row ${i + 1} should be ${formatRow(expected.rows[i])}, got ${formatRow(actual.rows[i])}. Check your ORDER BY (columns, ASC/DESC, tie-breakers).`,
          };
        }
        const col = e[i].findIndex((v, c) => !valuesEqual(v, a[i][c]));
        return {
          passed: false,
          message: `Row ${i + 1} differs: expected ${formatRow(expected.rows[i])}, got ${formatRow(actual.rows[i])}${col >= 0 ? ` (first difference in column ${col + 1}${actual.columns[col] ? `, "${actual.columns[col]}"` : ''})` : ''}.`,
        };
      }
    }
    return { passed: true };
  }
  const diff = multisetDiff(a, e, actual.rows, expected.rows);
  if (!diff.missing.length && !diff.extra.length) return { passed: true };
  const parts = [`${plural(diff.missing.length, 'expected row')} missing`];
  if (diff.missing.length) parts[0] += `, e.g. ${diff.missing.slice(0, 2).join('; ')}`;
  if (diff.extra.length) parts.push(`unexpected: ${diff.extra.slice(0, 2).join('; ')}`);
  return { passed: false, message: `Same number of rows (${e.length}) but the values differ — ${parts.join('; ')}.` };
}

function hasDuplicates(rows: Norm[][]): boolean {
  const seen = new Set<string>();
  for (const r of rows) {
    const k = rowKey(r);
    if (seen.has(k)) return true;
    seen.add(k);
  }
  return false;
}

/** Rows of `expected` not matched in `actual` (missing) and vice versa (extra), as display strings. */
function multisetDiff(actual: Norm[][], expected: Norm[][], actualRaw: unknown[][], expectedRaw: unknown[][]) {
  const pool = new Map<string, number[]>();
  actual.forEach((r, i) => {
    const k = rowKey(r);
    const list = pool.get(k);
    if (list) list.push(i);
    else pool.set(k, [i]);
  });
  const missing: string[] = [];
  const used = new Set<number>();
  expected.forEach((r, i) => {
    const list = pool.get(rowKey(r));
    const hit = list?.find((j) => !used.has(j));
    if (hit === undefined) {
      // fall back to a tolerance scan (values that round differently at 12 digits)
      const j = actual.findIndex((ar, idx) => !used.has(idx) && ar.length === r.length && ar.every((v, c) => valuesEqual(v, r[c])));
      if (j >= 0) used.add(j);
      else missing.push(formatRow(expectedRaw[i]));
    } else used.add(hit);
  });
  const extra = actual.map((_, i) => i).filter((i) => !used.has(i)).map((i) => formatRow(actualRaw[i]));
  return { missing, extra };
}

/* ---------------- assert ---------------- */

export function isTruthy(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0 && !Number.isNaN(v);
  if (typeof v === 'string') return v !== '' && !/^(f|false|0|no|off|n)$/i.test(v.trim());
  return true;
}

/** `equals` comparison: numbers by value, booleans by truth, everything else as text. */
export function assertEquals(v: unknown, want: string | number | boolean, typeOid?: number): boolean {
  if (v === null || v === undefined) return false;
  if (typeof want === 'boolean') {
    if (typeof v === 'boolean') return v === want;
    if (typeof v === 'string' && /^(t|true|f|false)$/i.test(v)) return /^t/i.test(v) === want;
    return false;
  }
  if (typeof want === 'number') {
    const n = typeof v === 'number' ? v : typeof v === 'bigint' ? Number(v) : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    return Number.isFinite(n) && close(n, want);
  }
  const got = normalizeValue(v, typeOid);
  if (typeof got === 'number') {
    const n = Number(want);
    return want.trim() !== '' && Number.isFinite(n) && close(got, n);
  }
  if (typeOid !== undefined && TS_OIDS.has(typeOid)) return got === normTimestamp(want);
  return String(typeof got === 'string' && got.startsWith('json:') ? JSON.stringify(v) : got) === want;
}

/* ---------------- grading ---------------- */

const describe = (v: unknown) => (v === undefined ? 'no rows' : formatRow([v]).slice(1, -1));

async function runCheck(pg: PGlite, check: SqlCheck, last: TypedResultSet | undefined, userError: string | undefined): Promise<CheckResult> {
  const weight = check.weight ?? 1;
  const base = { name: check.name, weight };
  if (check.type === 'resultMatches') {
    if (!last) {
      return {
        ...base,
        passed: false,
        message: userError ? 'Your SQL stopped with an error, so there is no final result to compare.' : 'Your SQL did not run any statement — write a query that returns the requested rows.',
      };
    }
    if (last.columns.length === 0) {
      return {
        ...base,
        passed: false,
        message: `Your last statement (${last.command || 'statement'}) returns no rows. End your script with the SELECT whose result should be checked.`,
      };
    }
    const exp = await runScript(pg, check.expected, { maxRows: GRADE_ROW_LIMIT });
    const expected = exp.results[exp.results.length - 1];
    if (exp.error || !expected) {
      return { ...base, passed: false, message: `This check's reference query could not run (an exercise bug — please report it): ${exp.error ?? 'no result'}` };
    }
    if (last.rowCount > last.rows.length || expected.rowCount > expected.rows.length) {
      return {
        ...base,
        passed: false,
        message: last.rowCount !== expected.rowCount
          ? `Expected ${plural(expected.rowCount, 'row')}, got ${last.rowCount}.`
          : `The result is too large to compare (over ${GRADE_ROW_LIMIT.toLocaleString('en')} rows).`,
      };
    }
    const out = compareResults(last, expected, check.ordered ?? false);
    return { ...base, passed: out.passed, ...(out.message ? { message: out.message } : {}) };
  }
  const res = await runScript(pg, check.query);
  if (res.error) {
    return { ...base, passed: false, message: `The check query failed: ${firstLine(res.error)}` };
  }
  const rs = res.results[res.results.length - 1];
  const v = rs?.rows[0]?.[0];
  if (check.equals !== undefined) {
    const ok = assertEquals(v, check.equals, rs?.types[0]);
    return { ...base, passed: ok, ...(ok ? {} : { message: `Expected ${describe(check.equals)}, got ${describe(v)}.` }) };
  }
  const ok = isTruthy(v);
  return { ...base, passed: ok, ...(ok ? {} : { message: `This condition is not met yet (the check returned ${describe(v)}).` }) };
}

const firstLine = (s: string) => s.split('\n')[0].replace(/^ERROR:\s+/, '');

function summary(last: TypedResultSet | undefined, count: number): string | undefined {
  if (!last) return undefined;
  if (last.columns.length === 0) return `${count} statement${count === 1 ? '' : 's'} ran; the last one was ${last.command || 'a statement'}.`;
  return `Your last query returned ${plural(last.rowCount, 'row')} × ${plural(last.columns.length, 'column')} (${last.columns.join(', ')}).`;
}

/**
 * Grade a SQL exercise. `makeDb` creates a fresh in-memory database; it is always closed afterwards.
 * `onPhase` lets the worker tell the main thread which part is running (for the per-phase timeout).
 */
export async function gradeSql(
  ex: Pick<SqlExercise, 'datasets' | 'setup' | 'checks'>,
  userSql: string,
  makeDb: () => Promise<PGlite>,
  onPhase?: (phase: 'seed' | 'user' | 'checks') => void,
): Promise<GradeResult> {
  onPhase?.('seed');
  const pg = await makeDb();
  try {
    await seed(pg, ex.datasets, ex.setup);
    onPhase?.('user');
    const run = await runScript(pg, userSql, { maxRows: GRADE_ROW_LIMIT });
    const last = run.results[run.results.length - 1];
    if (run.error && (await inFailedTransaction(pg))) await pg.exec('ROLLBACK').catch(() => undefined);
    onPhase?.('checks');
    const checks: CheckResult[] = [];
    for (const check of ex.checks) checks.push(await runCheck(pg, check, run.error ? undefined : last, run.error));
    const total = checks.reduce((n, c) => n + c.weight, 0);
    const got = checks.reduce((n, c) => n + (c.passed ? c.weight : 0), 0);
    const score = total > 0 ? Math.round((got / total) * 1000) / 1000 : 0;
    const out: GradeResult = { score, passed: score === 1, checks };
    if (run.error) out.error = run.error;
    else {
      const s = summary(last, run.results.length);
      if (s) out.output = s;
    }
    return out;
  } finally {
    await pg.close().catch(() => undefined);
  }
}
