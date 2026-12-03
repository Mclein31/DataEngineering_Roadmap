/** Pure formatting helpers for result tables, timings and labels. No DOM, no React. */

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** PostgreSQL-style text for a timestamp/date value coming back from PGlite. Dates at UTC midnight print as a plain date. */
export function formatDate(d: Date): string {
  if (Number.isNaN(d.getTime())) return 'Invalid date';
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const h = d.getUTCHours(), m = d.getUTCMinutes(), s = d.getUTCSeconds(), ms = d.getUTCMilliseconds();
  if (h === 0 && m === 0 && s === 0 && ms === 0) return date;
  const frac = ms ? `.${pad(ms, 3)}` : '';
  return `${date} ${pad(h)}:${pad(m)}:${pad(s)}${frac}+00`;
}

function bytesToHex(b: Uint8Array): string {
  let out = '\\x';
  for (let i = 0; i < b.length && i < 64; i++) out += b[i].toString(16).padStart(2, '0');
  return b.length > 64 ? `${out}…` : out;
}

/** Text for one cell. `null`/`undefined` are handled by the caller (rendered as a distinct NULL mark). */
export function formatCell(v: unknown): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : String(v);
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (v instanceof Date) return formatDate(v);
  if (v instanceof Uint8Array) return bytesToHex(v);
  if (Array.isArray(v)) return `{${v.map((x) => (x === null ? 'NULL' : formatCell(x))).join(',')}}`;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

const NUMERIC_TEXT = /^[-+]?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?$/;

/** True when a value should be right-aligned as a number. Strings like "01234" (codes) stay text. */
export function isNumericValue(v: unknown): boolean {
  if (typeof v === 'number' || typeof v === 'bigint') return true;
  if (typeof v === 'string') return NUMERIC_TEXT.test(v) || /^[-+]?0\.\d+$/.test(v);
  return false;
}

/** A column is numeric when every non-null value in it (sampled) is numeric and at least one value exists. */
export function numericColumns(rows: unknown[][], columnCount: number, sample = 200): boolean[] {
  const out: boolean[] = [];
  const n = Math.min(rows.length, sample);
  for (let c = 0; c < columnCount; c++) {
    let seen = 0;
    let numeric = true;
    for (let r = 0; r < n; r++) {
      const v = rows[r]?.[c];
      if (v === null || v === undefined) continue;
      seen++;
      if (!isNumericValue(v)) { numeric = false; break; }
    }
    out.push(numeric && seen > 0);
  }
  return out;
}

export function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1) return '<1 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
}

const nf = new Intl.NumberFormat('en-US');
export const formatCount = (n: number): string => nf.format(n);

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}

/** Commands whose rowCount means "rows affected" (psql shows them as command tags). */
const AFFECTING = new Set(['INSERT', 'UPDATE', 'DELETE', 'MERGE', 'COPY']);

/** psql-like command tag for a statement without a result grid, e.g. "INSERT · 3 rows" or "CREATE TABLE". */
export function commandTag(command: string | undefined, rowCount: number): string {
  const c = (command ?? '').toUpperCase().trim();
  if (!c) return rowCount > 0 ? `${plural(rowCount, 'row')} affected` : 'Statement executed';
  if (AFFECTING.has(c.split(' ')[0])) return `${c} · ${plural(rowCount, 'row')} affected`;
  return c;
}

/** True for EXPLAIN output: a single "QUERY PLAN" column. */
export function isPlanResult(columns: string[]): boolean {
  return columns.length === 1 && columns[0].toUpperCase() === 'QUERY PLAN';
}

/** Rough check for statements that change the schema, so callers know to refresh the schema explorer. */
export function touchesSchema(sql: string): boolean {
  return /\b(create|alter|drop|truncate|rename|comment\s+on)\b/i.test(sql);
}

/** Rough check for statements that change data or schema (used to decide what to persist in the playground log). */
export function mutates(sql: string): boolean {
  return /\b(create|alter|drop|truncate|insert|update|delete|merge|copy|grant|revoke|comment\s+on)\b/i.test(sql);
}

export function relativeTime(iso: string, now: Date = new Date()): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const s = Math.round((now.getTime() - t) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return 'yesterday';
  if (d < 30) return `${d} days ago`;
  return new Date(iso).toISOString().slice(0, 10);
}
