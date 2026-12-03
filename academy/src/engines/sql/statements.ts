/**
 * SQL script splitting and small text helpers for the SQL engine (pure TypeScript, no PGlite).
 *
 * Learner scripts are split into single statements and run one at a time, like psql does, so that
 * every statement gets its own result set and command tag, each statement outside BEGIN … COMMIT
 * commits on its own, and an error can be reported with the statement number and the line/column
 * in the learner's editor.
 */

export interface Statement {
  /** The statement text exactly as written (leading comments/whitespace kept, terminating `;` removed). */
  text: string;
  /** Offset of `text` in the whole script. */
  start: number;
  /** Offset (in the script) of the first character that is not whitespace or a comment. */
  bodyStart: number;
}

const isIdentStart = (c: string) => /[A-Za-z_\u0080-￿]/.test(c);
const isIdentChar = (c: string) => /[A-Za-z0-9_$\u0080-￿]/.test(c);

/**
 * Split a script on top-level semicolons. Understands '…' strings (with '' and E'\'' escapes),
 * "…" identifiers, $tag$ … $tag$ dollar quoting, -- and nested /* *\/ comments, and SQL-standard
 * function bodies (`CREATE FUNCTION … BEGIN ATOMIC … END`). Statements that contain only whitespace
 * and comments are dropped. psql meta-commands (a line starting with a backslash) become their own
 * statement so the engine can explain them.
 */
export function splitStatements(script: string): Statement[] {
  const out: Statement[] = [];
  let start = 0;
  let bodyStart = -1;
  let i = 0;
  const n = script.length;
  // BEGIN ATOMIC tracking for CREATE FUNCTION/PROCEDURE bodies
  let words: string[] = [];
  let atomicDepth = 0;

  const push = (end: number) => {
    if (bodyStart >= 0) out.push({ text: script.slice(start, end), start, bodyStart });
    start = end + 1;
    bodyStart = -1;
    words = [];
    atomicDepth = 0;
  };
  const markBody = (at: number) => {
    if (bodyStart < 0) bodyStart = at;
  };

  while (i < n) {
    const c = script[i];
    const next = script[i + 1];

    // whitespace
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f') {
      i++;
      continue;
    }
    // -- line comment
    if (c === '-' && next === '-') {
      while (i < n && script[i] !== '\n') i++;
      continue;
    }
    // /* nested block comment */
    if (c === '/' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (script[i] === '/' && script[i + 1] === '*') {
          depth++;
          i += 2;
        } else if (script[i] === '*' && script[i + 1] === '/') {
          depth--;
          i += 2;
        } else i++;
      }
      continue;
    }
    // psql meta-command at the start of a statement: runs to the end of the line
    if (c === '\\' && bodyStart < 0) {
      markBody(i);
      while (i < n && script[i] !== '\n') i++;
      push(i);
      continue;
    }
    if (c === ';' && atomicDepth === 0) {
      push(i);
      i++;
      continue;
    }
    markBody(i);
    // ' string (E'…' allows backslash escapes)
    if (c === "'") {
      const prev = i > 0 ? script[i - 1] : '';
      const escapes = (prev === 'E' || prev === 'e') && (i < 2 || !isIdentChar(script[i - 2]));
      i++;
      while (i < n) {
        if (escapes && script[i] === '\\') {
          i += 2;
          continue;
        }
        if (script[i] === "'") {
          if (script[i + 1] === "'") {
            i += 2;
            continue;
          }
          break;
        }
        i++;
      }
      i++;
      continue;
    }
    // "identifier"
    if (c === '"') {
      i++;
      while (i < n) {
        if (script[i] === '"') {
          if (script[i + 1] === '"') {
            i += 2;
            continue;
          }
          break;
        }
        i++;
      }
      i++;
      continue;
    }
    // $tag$ dollar quoting (not $1 parameters, not identifiers containing $)
    if (c === '$' && (i === 0 || !isIdentChar(script[i - 1]))) {
      const m = /^\$([A-Za-z_\u0080-￿][A-Za-z0-9_\u0080-￿]*)?\$/.exec(script.slice(i, i + 64));
      if (m) {
        const tag = m[0];
        const close = script.indexOf(tag, i + tag.length);
        i = close < 0 ? n : close + tag.length;
        continue;
      }
    }
    // words: needed to recognise BEGIN ATOMIC … END in function bodies
    if (isIdentStart(c)) {
      let j = i + 1;
      while (j < n && isIdentChar(script[j])) j++;
      const w = script.slice(i, j).toUpperCase();
      if (words.length < 8) words.push(w);
      if (atomicDepth > 0) {
        if (w === 'BEGIN' || w === 'CASE') atomicDepth++;
        else if (w === 'END') atomicDepth--;
      } else if (w === 'ATOMIC' && words.length >= 2 && isRoutineDefinition(words)) {
        const before = script.slice(start, i).toUpperCase();
        if (/\bBEGIN\s*$/.test(before)) atomicDepth = 1;
      }
      i = j;
      continue;
    }
    i++;
  }
  push(n);
  return out;
}

function isRoutineDefinition(words: string[]): boolean {
  if (words[0] !== 'CREATE') return false;
  const rest = words[1] === 'OR' ? words.slice(3) : words.slice(1);
  return rest[0] === 'FUNCTION' || rest[0] === 'PROCEDURE';
}

/** 1-based line and column of an offset in a text. */
export function lineCol(text: string, offset: number): { line: number; col: number } {
  let line = 1;
  let lastNl = -1;
  for (let k = 0; k < offset && k < text.length; k++) {
    if (text[k] === '\n') {
      line++;
      lastNl = k;
    }
  }
  return { line, col: offset - lastNl };
}

/** The full line of `text` containing `offset`. */
export function lineAt(text: string, offset: number): string {
  const from = text.lastIndexOf('\n', Math.max(0, offset - 1)) + 1;
  const to = text.indexOf('\n', offset);
  return text.slice(from, to < 0 ? text.length : to).replace(/\r$/, '');
}

/**
 * The command tag shown to the learner. PGlite reports only the first keyword ("CREATE");
 * PostgreSQL's own tag also names the object ("CREATE TABLE", "DROP INDEX").
 */
export function commandTag(pgliteCommand: string | undefined, body: string): string {
  const cmd = (pgliteCommand ?? '').toUpperCase();
  const m = /^(CREATE|DROP|ALTER)\s+(?:OR\s+REPLACE\s+)?((?:(?:GLOBAL|LOCAL|TEMP|TEMPORARY|UNLOGGED|UNIQUE|RECURSIVE|TRUSTED|PROCEDURAL)\s+)*)(MATERIALIZED\s+VIEW|FOREIGN\s+TABLE|EVENT\s+TRIGGER|TEXT\s+SEARCH\s+\w+|[A-Za-z]+)/i.exec(body);
  if (m && (!cmd || cmd === m[1].toUpperCase())) return `${m[1]} ${m[3].replace(/\s+/g, ' ')}`.toUpperCase();
  if (cmd) return cmd;
  const first = /^[A-Za-z]+/.exec(body);
  return first ? first[0].toUpperCase() : '';
}

/**
 * Statements PGlite cannot honour in a learner-meaningful way. Returns a learner-facing explanation,
 * or null when the statement can run.
 */
export function unsupportedStatement(body: string): string | null {
  if (body.startsWith('\\')) {
    const meta = body.split(/\s/)[0];
    const alt: Record<string, string> = {
      '\\dt': "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';",
      '\\d': "SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'your_table' ORDER BY ordinal_position;",
      '\\dn': 'SELECT schema_name FROM information_schema.schemata;',
      '\\di': "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public';",
      '\\dv': "SELECT table_name FROM information_schema.views WHERE table_schema = 'public';",
      '\\l': 'SELECT datname FROM pg_database;',
      '\\du': 'SELECT rolname FROM pg_roles;',
      '\\df': "SELECT routine_name FROM information_schema.routines WHERE routine_schema = 'public';",
    };
    const key = meta.replace(/\+$/, '');
    const hint = alt[key] ?? (key.startsWith('\\d') ? alt['\\d'] : null);
    if (key === '\\c' || key === '\\connect') {
      return `${meta} is a psql command, not SQL. This practice database is a single database with one connection, so there is nothing to connect to — organise your work with schemas instead (CREATE SCHEMA, SET search_path).`;
    }
    return `${meta} is a psql meta-command, not SQL, so the database cannot run it.${hint ? ` The SQL equivalent is:\n  ${hint}` : ''}`;
  }
  if (/^CREATE\s+DATABASE\b/i.test(body)) {
    const name = /^CREATE\s+DATABASE\s+("[^"]+"|\w+)/i.exec(body)?.[1] ?? 'name';
    return (
      'CREATE DATABASE is not available here: this in-browser PostgreSQL (PGlite) runs a single database over a single connection, ' +
      'so a new database could never be connected to. Each practice session is one database. ' +
      `To keep a project's tables apart, create a schema instead:\n  CREATE SCHEMA ${name};\n  SET search_path TO ${name}, public;`
    );
  }
  if (/^(DROP|ALTER)\s+DATABASE\b/i.test(body)) {
    return `${body.split(/\s+/).slice(0, 2).join(' ').toUpperCase()} is not available here: each practice session is a single database (PGlite). Use schemas (CREATE SCHEMA / DROP SCHEMA … CASCADE) to group or remove tables.`;
  }
  if (/^COPY\b[\s\S]*\b(FROM|TO)\s+(PROGRAM\b|'[^']*'|E'[^']*')/i.test(body) && !/\b(FROM\s+STDIN|TO\s+STDOUT)\b/i.test(body)) {
    return 'COPY to or from a file needs the database server\'s file system, which an in-browser database does not have. Use INSERT … VALUES, or the CSV import in the SQL playground, to load data.';
  }
  return null;
}
