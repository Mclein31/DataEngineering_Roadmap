/**
 * Deterministic data-generation helpers for the practice datasets.
 * Everything here is pure TypeScript: a seeded PRNG (mulberry32), UTC date helpers
 * and SQL literal builders. No `random()` is ever sent to PostgreSQL, so every
 * learner (and every grader run) sees exactly the same rows.
 */

export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [min, max] (inclusive). */
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
  weighted<T>(entries: readonly (readonly [T, number])[]): T;
  shuffle<T>(items: T[]): T[];
  /** Approximately normal (sum of uniforms), clamped to [min, max]. */
  normal(mean: number, sd: number, min: number, max: number): number;
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  return {
    next,
    int,
    pick: (items) => items[Math.floor(next() * items.length)],
    chance: (p) => next() < p,
    weighted(entries) {
      if (entries.length === 0) throw new Error('weighted(): called with no entries');
      const total = entries.reduce((n, [, w]) => n + w, 0);
      if (!(total > 0)) throw new Error('weighted(): weights must add up to more than 0');
      let r = next() * total;
      for (const [v, w] of entries) {
        r -= w;
        if (r < 0) return v;
      }
      return entries[entries.length - 1][0];
    },
    shuffle(items) {
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
      return items;
    },
    normal(mean, sd, min, max) {
      const z = (next() + next() + next() + next() + next() + next() - 3) / Math.sqrt(0.5);
      return Math.min(max, Math.max(min, mean + z * sd));
    },
  };
}

/* ---------------- time (all UTC, milliseconds since epoch) ---------------- */

export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

/** The datasets' "today": nothing is dated after this instant. */
export const DATA_NOW = Date.UTC(2026, 10, 30, 18, 0, 0); // 2026-11-30 18:00 UTC
export const DATA_START = Date.UTC(2024, 0, 1); // 2024-01-01

export const utc = (y: number, m: number, d: number, h = 0, mi = 0, s = 0) => Date.UTC(y, m - 1, d, h, mi, s);

const p2 = (n: number) => String(n).padStart(2, '0');

/** `2024-03-05` */
export function fmtDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}

/** `2024-03-05 14:07:09+00` — a timestamptz literal in UTC. */
export function fmtTs(ms: number): string {
  const d = new Date(Math.floor(ms / 1000) * 1000);
  return `${fmtDate(ms)} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}+00`;
}

/** Midnight UTC of the day containing `ms`. */
export const dayStart = (ms: number) => Math.floor(ms / DAY) * DAY;

/** A plausible local-business time of day (more weight 9:00–22:00). */
export function timeOfDay(rng: Rng): number {
  const h = rng.weighted([
    [rng.int(0, 6), 1],
    [rng.int(7, 11), 4],
    [rng.int(12, 17), 5],
    [rng.int(18, 22), 4],
    [23, 1],
  ] as const);
  return h * HOUR + rng.int(0, 59) * MINUTE + rng.int(0, 59) * 1000;
}

/* ---------------- SQL literals ---------------- */

/** Verbatim SQL (already-formatted numeric literal, expression, …). */
export class Raw {
  constructor(readonly sql: string) {}
}
export const raw = (sql: string) => new Raw(sql);

export type SqlValue = string | number | boolean | null | Raw;

/** Integer cents → exact numeric literal, e.g. 1250 → 12.50, -399 → -3.99. */
export function money(cents: number): Raw {
  const c = Math.round(cents);
  const sign = c < 0 ? '-' : '';
  const abs = Math.abs(c);
  return raw(`${sign}${Math.floor(abs / 100)}.${p2(abs % 100)}`);
}

/** Round a float to `digits` decimals and emit it as a numeric literal. */
export function decimal(value: number, digits: number): Raw {
  return raw(value.toFixed(digits));
}

export function lit(v: SqlValue): string {
  if (v === null) return 'NULL';
  if (v instanceof Raw) return v.sql;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`non-finite number in dataset: ${v}`);
    return String(v);
  }
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return `'${v.replace(/'/g, "''")}'`;
}

/** Multi-row INSERT statements (chunked so no single statement gets huge). */
export function insertSql(table: string, columns: readonly string[], rows: readonly SqlValue[][], chunk = 400): string {
  const out: string[] = [];
  for (let i = 0; i < rows.length; i += chunk) {
    const values = rows
      .slice(i, i + chunk)
      .map((r) => {
        if (r.length !== columns.length) throw new Error(`${table}: row has ${r.length} values, expected ${columns.length}`);
        return `(${r.map(lit).join(',')})`;
      })
      .join(',\n');
    out.push(`INSERT INTO ${table} (${columns.join(', ')}) VALUES\n${values};`);
  }
  return out.join('\n');
}

/** Move an identity column's sequence past the explicitly inserted ids, so learners can INSERT without an id. */
export function resetIdentity(table: string, column: string): string {
  return `SELECT setval(pg_get_serial_sequence('${table}', '${column}'), (SELECT COALESCE(MAX(${column}), 0) + 1 FROM ${table}), false);`;
}

/* ---------------- shared name pools (fictional people, reserved example domains) ---------------- */

export const FIRST_NAMES = [
  'Maria', 'James', 'Sofia', 'Liam', 'Emma', 'Noah', 'Olivia', 'Lucas', 'Ava', 'Mateo',
  'Mia', 'Ethan', 'Amelia', 'Daniel', 'Hannah', 'Arjun', 'Priya', 'Chen', 'Wei', 'Yuki',
  'Haruto', 'Fatima', 'Omar', 'Aisha', 'Kwame', 'Amara', 'Lars', 'Ingrid', 'Pieter', 'Sanne',
  'Jonas', 'Lena', 'Matteo', 'Giulia', 'Pierre', 'Camille', 'Javier', 'Lucia', 'Tomasz', 'Zofia',
  'Ana', 'Joao', 'Beatriz', 'Diego', 'Valentina', 'Elif', 'Mehmet', 'Nadia', 'Ivan', 'Olga',
  'Grace', 'Samuel', 'Chloe', 'Benjamin', 'Isabel', 'Rohan', 'Ananya', 'Kenji', 'Mei', 'Tariq',
  'Leila', 'Erik', 'Freya', 'Hugo', 'Elena', 'Marco', 'Nina', 'Oscar', 'Paula', 'Ruben',
  'Sara', 'Thomas', 'Ursula', 'Victor', 'Wanda', 'Xavier', 'Yara', 'Zane', 'Adele', 'Bruno',
] as const;

export const LAST_NAMES = [
  'Garcia', 'Smith', 'Muller', 'Rossi', 'Dubois', 'Jansen', 'de Vries', 'Kowalski', 'Novak', 'Silva',
  'Santos', 'Fernandez', 'Lopez', 'Martin', 'Bernard', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Bakker',
  'Visser', 'Nielsen', 'Hansen', 'Johansson', 'Andersson', 'Kim', 'Park', 'Lee', 'Wang', 'Zhang',
  'Li', 'Tanaka', 'Suzuki', 'Sato', 'Patel', 'Sharma', 'Singh', 'Khan', 'Ahmed', 'Hassan',
  "O'Brien", 'Murphy', 'Kelly', 'Walsh', 'Brown', 'Taylor', 'Wilson', 'Davies', 'Evans', 'Thomas',
  'Okafor', 'Mensah', 'Adeyemi', 'Nkosi', 'Moreau', 'Laurent', 'Romano', 'Ricci', 'Costa', 'Pereira',
  'Ivanova', 'Petrov', 'Yilmaz', 'Demir', 'Horvath', 'Nagy', 'Popescu', 'Dimitrov', 'Berg', 'Lindqvist',
] as const;

export function personName(rng: Rng): [string, string] {
  return [rng.pick(FIRST_NAMES), rng.pick(LAST_NAMES)];
}

/** `maria.garcia` style local part: lower-case, spaces and apostrophes removed. */
export function emailLocal(first: string, last: string): string {
  return `${first}.${last}`.toLowerCase().replace(/[\s']/g, '');
}
