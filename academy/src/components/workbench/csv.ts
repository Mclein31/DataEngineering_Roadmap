/**
 * CSV helpers: RFC 4180 parsing and writing, column type inference, and turning a CSV file into
 * PostgreSQL `CREATE TABLE` + `INSERT` statements (used by the pipelines playground "Load into PostgreSQL").
 */
import { formatCell } from './format';

/** Parse RFC 4180 CSV (quoted fields, doubled quotes, CRLF or LF, embedded newlines). Trailing empty line is ignored. */
export function parseCsv(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text; // strip BOM
  while (i < s.length) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += ch; i++; continue;
    }
    if (ch === '"' && field === '') { inQuotes = true; i++; continue; }
    if (ch === delimiter) { row.push(field); field = ''; i++; continue; }
    if (ch === '\r' || ch === '\n') {
      row.push(field); field = '';
      rows.push(row); row = [];
      if (ch === '\r' && s[i + 1] === '\n') i++;
      i++; continue;
    }
    field += ch; i++;
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

function csvField(v: string): string {
  return /[",\r\n]/.test(v) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Serialize a result grid to CSV. NULL becomes an empty field (the PostgreSQL COPY CSV default). */
export function toCsv(columns: string[], rows: unknown[][]): string {
  const lines = [columns.map(csvField).join(',')];
  for (const r of rows) lines.push(r.map((v) => (v === null || v === undefined ? '' : csvField(formatCell(v)))).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

/* ------------------------------------------------------------------ */
/* Type inference + SQL generation                                     */
/* ------------------------------------------------------------------ */

export type PgType = 'bigint' | 'numeric' | 'boolean' | 'date' | 'timestamptz' | 'text';

const INT = /^[-+]?(?:0|[1-9]\d*)$/;
const DEC = /^[-+]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][-+]?\d+)?$/;
const BOOL = /^(true|false|t|f|yes|no)$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TS = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?$/;

const isNullish = (v: string) => v === '' || /^(null|none|nan)$/i.test(v);

function fits(type: PgType, v: string): boolean {
  switch (type) {
    case 'bigint': return INT.test(v) && v.replace(/^[-+]/, '').length <= 18;
    case 'numeric': return DEC.test(v);
    case 'boolean': return BOOL.test(v);
    case 'date': return DATE.test(v) && !Number.isNaN(Date.parse(v));
    case 'timestamptz': return TS.test(v) && !Number.isNaN(Date.parse(v.replace(' ', 'T')));
    default: return true;
  }
}

/** Narrowest type that every non-empty value fits. Codes with leading zeros ("01234") stay text. */
export function inferType(values: string[]): PgType {
  const present = values.map((v) => v.trim()).filter((v) => !isNullish(v));
  if (present.length === 0) return 'text';
  if (present.some((v) => /^[-+]?0\d/.test(v))) return 'text';
  for (const t of ['bigint', 'numeric', 'boolean', 'date', 'timestamptz'] as const) {
    if (present.every((v) => fits(t, v))) return t;
  }
  return 'text';
}

const RESERVED = new Set([
  'all', 'analyse', 'analyze', 'and', 'any', 'array', 'as', 'asc', 'case', 'cast', 'check', 'collate', 'column',
  'constraint', 'create', 'current_date', 'current_time', 'current_timestamp', 'current_user', 'default', 'desc',
  'distinct', 'do', 'else', 'end', 'except', 'false', 'for', 'foreign', 'from', 'grant', 'group', 'having', 'in',
  'into', 'leading', 'limit', 'not', 'null', 'offset', 'on', 'only', 'or', 'order', 'primary', 'references',
  'select', 'table', 'then', 'to', 'trailing', 'true', 'union', 'unique', 'user', 'using', 'when', 'where', 'window', 'with',
]);

/** snake_case identifier safe to use unquoted; reserved words get a trailing underscore. */
export function toIdentifier(name: string, fallback = 'col'): string {
  let id = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
  if (!id) id = fallback;
  if (/^\d/.test(id)) id = `_${id}`;
  if (RESERVED.has(id)) id = `${id}_`;
  return id.slice(0, 63);
}

export const quoteLiteral = (v: string): string => `'${v.replace(/'/g, "''")}'`;

function literal(type: PgType, raw: string): string {
  const v = raw.trim();
  if (isNullish(v)) return 'NULL';
  switch (type) {
    case 'bigint':
    case 'numeric':
      return v;
    case 'boolean':
      return /^(true|t|yes)$/i.test(v) ? 'TRUE' : 'FALSE';
    default:
      return quoteLiteral(type === 'text' ? raw : v);
  }
}

export interface CsvLoadPlan {
  table: string;
  columns: { name: string; source: string; type: PgType }[];
  rowCount: number;
  /** DROP + CREATE TABLE + batched INSERTs, ready to run. */
  sql: string;
  /** Rows whose field count did not match the header (skipped). */
  skipped: number;
}

/** Build the statements that load a CSV (first row = header) into a fresh table. */
export function csvToSql(csvText: string, tableName: string, batchSize = 250): CsvLoadPlan {
  const grid = parseCsv(csvText);
  if (grid.length === 0) throw new Error('The CSV file is empty.');
  const header = grid[0];
  const body = grid.slice(1);
  const width = header.length;
  const good = body.filter((r) => r.length === width);
  const skipped = body.length - good.length;

  const used = new Set<string>();
  const columns = header.map((h, i) => {
    let name = toIdentifier(h, `col_${i + 1}`);
    let n = 2;
    while (used.has(name)) name = `${toIdentifier(h, `col_${i + 1}`)}_${n++}`;
    used.add(name);
    return { name, source: h, type: inferType(good.map((r) => r[i])) };
  });
  const table = toIdentifier(tableName, 'loaded_csv');

  const parts: string[] = [
    `DROP TABLE IF EXISTS ${table};`,
    `CREATE TABLE ${table} (\n${columns.map((c) => `  ${c.name} ${c.type}`).join(',\n')}\n);`,
  ];
  for (let i = 0; i < good.length; i += batchSize) {
    const chunk = good.slice(i, i + batchSize);
    const values = chunk.map((r) => `  (${r.map((v, ci) => literal(columns[ci].type, v)).join(', ')})`).join(',\n');
    parts.push(`INSERT INTO ${table} (${columns.map((c) => c.name).join(', ')}) VALUES\n${values};`);
  }
  return { table, columns, rowCount: good.length, sql: parts.join('\n\n'), skipped };
}
