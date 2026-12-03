// @vitest-environment node
/** SQL engine core (statement splitting, running scripts) and grader, on real PostgreSQL (PGlite) in Node. */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SqlExercise } from '../../content/types';
import { ROW_LIMIT, createDb, runScript, seed, wipe } from './core';
import { compareResults, gradeSql, normTimestamp, normalizeValue } from './grader';
import { commandTag, splitStatements, unsupportedStatement } from './statements';

describe('splitStatements', () => {
  const texts = (sql: string) => splitStatements(sql).map((s) => s.text.trim());

  it('splits on top-level semicolons and drops empty/comment-only statements', () => {
    expect(texts('SELECT 1; SELECT 2;;\n-- just a comment\n;')).toEqual(['SELECT 1', 'SELECT 2']);
    expect(texts('SELECT 1')).toEqual(['SELECT 1']);
    expect(texts('  \n -- nothing\n /* at all */ ')).toEqual([]);
  });

  it('ignores semicolons inside strings, identifiers, comments and dollar quotes', () => {
    const sql = `SELECT 'a;b', "we;ird", E'it\\'s;';  -- c;d
/* e; /* nested; */ f; */ SELECT 2;
CREATE FUNCTION f() RETURNS int LANGUAGE plpgsql AS $body$ BEGIN RETURN 1; END; $body$;
DO $$ BEGIN PERFORM 1; END $$;`;
    const parts = texts(sql);
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe(`SELECT 'a;b', "we;ird", E'it\\'s;'`);
    expect(parts[2]).toMatch(/^CREATE FUNCTION[\s\S]*\$body\$$/);
  });

  it('keeps SQL-standard function bodies (BEGIN ATOMIC … END) together', () => {
    const parts = texts('CREATE FUNCTION two() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT 1; SELECT 2; END; SELECT two();');
    expect(parts).toEqual(['CREATE FUNCTION two() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT 1; SELECT 2; END', 'SELECT two()']);
  });

  it('records where each statement body starts', () => {
    const sql = '-- intro\nSELECT 1;\n  SELECT 2';
    const [a, b] = splitStatements(sql);
    expect(sql.slice(a.bodyStart, a.bodyStart + 8)).toBe('SELECT 1');
    expect(sql.slice(b.bodyStart)).toBe('SELECT 2');
  });

  it('names CREATE/DROP/ALTER command tags like PostgreSQL does', () => {
    expect(commandTag('CREATE', 'CREATE TABLE t (a int)')).toBe('CREATE TABLE');
    expect(commandTag('CREATE', 'create or replace view v as select 1')).toBe('CREATE VIEW');
    expect(commandTag('CREATE', 'CREATE UNIQUE INDEX i ON t (a)')).toBe('CREATE INDEX');
    expect(commandTag('CREATE', 'CREATE MATERIALIZED VIEW mv AS SELECT 1')).toBe('CREATE MATERIALIZED VIEW');
    expect(commandTag('SELECT', 'SELECT 1')).toBe('SELECT');
  });

  it('explains statements PGlite cannot honour', () => {
    expect(unsupportedStatement('CREATE DATABASE shop')).toMatch(/CREATE SCHEMA shop/);
    expect(unsupportedStatement('\\dt')).toMatch(/information_schema\.tables/);
    expect(unsupportedStatement('\\c shop')).toMatch(/single database/);
    expect(unsupportedStatement("COPY t FROM '/tmp/x.csv' CSV")).toMatch(/file system/);
    expect(unsupportedStatement('SELECT 1')).toBeNull();
  });
});

describe('runScript', () => {
  let pg: PGlite;
  beforeAll(async () => {
    pg = await createDb();
  }, 30_000);
  afterAll(() => pg.close());

  it('returns one result set per statement with command tags', async () => {
    const res = await runScript(pg, `
      CREATE TABLE fruit (id int PRIMARY KEY, name text, price numeric(6,2), picked timestamptz, day date);
      INSERT INTO fruit VALUES (1, 'apple', 1.20, '2024-03-05 14:07:09+00', '2024-03-05'), (2, 'pear', 0.95, NULL, NULL);
      UPDATE fruit SET price = price + 0.10 WHERE id = 2;
      SELECT id, name, price, picked, day, count(*) OVER () AS n FROM fruit ORDER BY id;`);
    expect(res.error).toBeUndefined();
    expect(res.results.map((r) => r.command)).toEqual(['CREATE TABLE', 'INSERT', 'UPDATE', 'SELECT']);
    expect(res.results[1].rowCount).toBe(2);
    expect(res.results[2].rowCount).toBe(1);
    const sel = res.results[3];
    expect(sel.columns).toEqual(['id', 'name', 'price', 'picked', 'day', 'n']);
    // numeric stays exact text, timestamps/dates print like psql, bigint becomes a plain number
    expect(sel.rows[0]).toEqual([1, 'apple', '1.20', '2024-03-05 14:07:09+00', '2024-03-05', 2]);
    expect(sel.rows[1]).toEqual([2, 'pear', '1.05', null, null, 2]);
    expect(typeof res.timeMs).toBe('number');
  });

  it('returns EXPLAIN and EXPLAIN ANALYZE as rows', async () => {
    const res = await runScript(pg, 'EXPLAIN SELECT * FROM fruit WHERE id = 1; EXPLAIN ANALYZE SELECT count(*) FROM fruit;');
    expect(res.error).toBeUndefined();
    expect(res.results[0].columns).toEqual(['QUERY PLAN']);
    expect(String(res.results[0].rows[0][0])).toMatch(/Scan/);
    expect(res.results[1].rows.map((r) => String(r[0])).join('\n')).toMatch(/Execution Time/);
  });

  it(`caps returned rows at ${ROW_LIMIT} and says so in the command tag`, async () => {
    const res = await runScript(pg, 'SELECT g FROM generate_series(1, 2500) g');
    const rs = res.results[0];
    expect(rs.rows).toHaveLength(ROW_LIMIT);
    expect(rs.rowCount).toBe(2500);
    expect(rs.command).toMatch(/truncated.*1000 of 2500/);
  });

  it('stops at the first error, keeps earlier results and points at line and column', async () => {
    const res = await runScript(pg, 'SELECT 1;\nSELECT 2;\nSELECT nme\n  FROM fruit;');
    expect(res.results).toHaveLength(2);
    expect(res.failedStatement).toBe(2);
    expect(res.error).toMatch(/^ERROR: {2}column "nme" does not exist/);
    expect(res.error).toMatch(/LINE 3: SELECT nme\n {15}\^/);
    expect(res.error).toMatch(/line 3, column 8, statement 3 of 3/);
  });

  it('reports syntax errors with their position', async () => {
    const res = await runScript(pg, 'SELEC * FROM fruit');
    expect(res.error).toMatch(/syntax error at or near "SELEC"/);
    expect(res.error).toMatch(/line 1, column 1/);
  });

  it('lists the existing tables when a table is missing', async () => {
    const res = await runScript(pg, 'SELECT * FROM fruits');
    expect(res.error).toMatch(/relation "fruits" does not exist/);
    expect(res.error).toMatch(/Tables in this database: fruit/);
  });

  it('commits statements one by one and honours BEGIN … ROLLBACK', async () => {
    await runScript(pg, 'CREATE TABLE ledger (id int PRIMARY KEY, amount int)');
    const res = await runScript(pg, `
      INSERT INTO ledger VALUES (1, 100);
      BEGIN;
      INSERT INTO ledger VALUES (2, 200);
      UPDATE ledger SET amount = 0;
      ROLLBACK;
      SELECT id, amount FROM ledger ORDER BY id;`);
    expect(res.error).toBeUndefined();
    expect(res.results.map((r) => r.command)).toEqual(['INSERT', 'BEGIN', 'INSERT', 'UPDATE', 'ROLLBACK', 'SELECT']);
    expect(res.results[5].rows).toEqual([[1, 100]]);
  });

  it('explains an aborted transaction and recovers after ROLLBACK', async () => {
    const res = await runScript(pg, 'BEGIN; INSERT INTO ledger VALUES (1, 5);');
    expect(res.error).toMatch(/duplicate key value/);
    expect(res.error).toMatch(/run ROLLBACK/);
    const blocked = await runScript(pg, 'SELECT 1');
    expect(blocked.error).toMatch(/current transaction is aborted/);
    expect(blocked.error).toMatch(/ROLLBACK/);
    const ok = await runScript(pg, 'ROLLBACK; SELECT count(*) FROM ledger;');
    expect(ok.error).toBeUndefined();
    expect(ok.results[1].rows).toEqual([[1]]);
  });

  it('refuses CREATE DATABASE honestly and offers CREATE SCHEMA', async () => {
    const res = await runScript(pg, 'SELECT 1;\nCREATE DATABASE shop;');
    expect(res.results).toHaveLength(1);
    expect(res.error).toMatch(/single database/);
    expect(res.error).toMatch(/CREATE SCHEMA shop/);
    const schema = await runScript(pg, 'CREATE SCHEMA shop; CREATE TABLE shop.t (a int); SELECT count(*) FROM shop.t;');
    expect(schema.error).toBeUndefined();
    expect(schema.results.map((r) => r.command)).toEqual(['CREATE SCHEMA', 'CREATE TABLE', 'SELECT']);
  });

  it('returns no result sets for an empty script', async () => {
    expect((await runScript(pg, '  -- nothing to do\n')).results).toEqual([]);
  });

  it('wipe() empties the database back to a blank public schema', async () => {
    const db = await createDb();
    try {
      await runScript(db, 'CREATE TABLE a (x int); CREATE SCHEMA s; CREATE TABLE s.b (y int); CREATE ROLE analyst;');
      await wipe(db);
      const left = await runScript(db, "SELECT count(*) FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema'); SELECT count(*) FROM pg_roles WHERE rolname = 'analyst';");
      expect(left.results.map((r) => r.rows[0][0])).toEqual([0, 0]);
      const again = await runScript(db, 'CREATE TABLE a (x int); SELECT count(*) FROM a;');
      expect(again.error).toBeUndefined();
    } finally {
      await db.close();
    }
  });
});

describe('compareResults', () => {
  const rs = (columns: string[], rows: unknown[][], types?: number[]) => ({ columns, rows, types });

  it('passes on the same multiset of rows in any order, with any column names', () => {
    const exp = rs(['a', 'b'], [[1, 'x'], [2, 'y'], [2, 'y']]);
    expect(compareResults(rs(['id', 'name'], [[2, 'y'], [1, 'x'], [2, 'y']]), exp).passed).toBe(true);
  });

  it('compares numbers by value (numeric text, floats within 1e-9)', () => {
    const exp = rs(['total'], [['12.50']], [1700]);
    expect(compareResults(rs(['t'], [[12.5]], [701]), exp).passed).toBe(true);
    expect(compareResults(rs(['t'], [[0.1 + 0.2]], [701]), rs(['t'], [['0.3']], [1700])).passed).toBe(true);
    expect(compareResults(rs(['t'], [['12.51']], [1700]), exp).passed).toBe(false);
  });

  it('treats NULL as equal only to NULL', () => {
    expect(compareResults(rs(['a'], [[null]]), rs(['a'], [[null]])).passed).toBe(true);
    expect(compareResults(rs(['a'], [[null]]), rs(['a'], [['']])).passed).toBe(false);
  });

  it('compares timestamps as instants (ISO text, UTC)', () => {
    expect(normTimestamp('2024-03-05 16:07:09+02')).toBe('2024-03-05T14:07:09.000000');
    expect(normTimestamp('2024-03-05 14:07:09.5+00')).toBe('2024-03-05T14:07:09.500000');
    expect(normalizeValue('2024-03-05 14:07:09', 1114)).toBe('2024-03-05T14:07:09.000000');
    const a = rs(['ts'], [['2024-03-05 14:07:09+00']], [1184]);
    expect(compareResults(a, rs(['ts'], [['2024-03-05 14:07:09']], [1114])).passed).toBe(true);
  });

  it('gives specific feedback', () => {
    const exp = rs(['a'], [[1], [2], [3]]);
    expect(compareResults(rs(['a', 'b'], [[1, 1]]), exp).message).toMatch(/Column count differs: expected 1 column \(a\), got 2/);
    expect(compareResults(rs(['a'], [[1], [2]]), exp).message).toMatch(/Expected 3 rows, got 2\. Missing, for example: \(3\)/);
    expect(compareResults(rs(['a'], [[1], [2], [3], [3]]), exp).message).toMatch(/Expected 3 rows, got 4.*\(3\).*more than once/);
    expect(compareResults(rs(['a'], [[1], [2], [4]]), exp).message).toMatch(/1 expected row missing, e\.g\. \(3\); unexpected: \(4\)/);
  });

  it('checks order only when asked to', () => {
    const exp = rs(['a', 'b'], [[1, 'x'], [2, 'y']]);
    const swapped = rs(['a', 'b'], [[2, 'y'], [1, 'x']]);
    expect(compareResults(swapped, exp, false).passed).toBe(true);
    const out = compareResults(swapped, exp, true);
    expect(out.passed).toBe(false);
    expect(out.message).toMatch(/order is not: row 1 should be \(1, 'x'\), got \(2, 'y'\)/);
    const wrong = compareResults(rs(['a', 'b'], [[1, 'x'], [2, 'z']]), exp, true);
    expect(wrong.message).toMatch(/Row 2 differs.*column 2/);
  });
});

describe('gradeSql', () => {
  const setup = `CREATE TABLE scores (id int PRIMARY KEY, player text NOT NULL, points int NOT NULL, played_on date);
INSERT INTO scores VALUES (1, 'ana', 30, '2025-01-02'), (2, 'ben', 12, '2025-01-03'), (3, 'ana', 25, '2025-01-04'), (4, 'cy', 40, NULL);`;
  const ex = (checks: SqlExercise['checks'], extra: Partial<SqlExercise> = {}) => ({ datasets: [], setup, checks, ...extra });
  const totals = { type: 'resultMatches' as const, name: 'Points per player', expected: 'SELECT player, sum(points) FROM scores GROUP BY player' };

  it('passes a correct answer and always closes the throwaway database', async () => {
    const made: PGlite[] = [];
    const makeDb = async () => {
      const db = await createDb();
      made.push(db);
      return db;
    };
    const phases = vi.fn();
    const res = await gradeSql(ex([totals]), 'SELECT player AS who, SUM(points) AS total\nFROM scores\nGROUP BY 1;', makeDb, phases);
    expect(res).toMatchObject({ score: 1, passed: true });
    expect(res.checks[0]).toMatchObject({ name: 'Points per player', passed: true, weight: 1 });
    expect(res.output).toMatch(/returned 3 rows × 2 columns/);
    expect(phases.mock.calls.map((c) => c[0])).toEqual(['seed', 'user', 'checks']);
    expect(made).toHaveLength(1);
    expect(made[0].closed).toBe(true);
  });

  it('fails with specific feedback and awards weighted partial credit', async () => {
    const res = await gradeSql(
      ex([
        { ...totals, weight: 3 },
        { type: 'assert', name: 'Uses a table called results', query: "SELECT to_regclass('results') IS NOT NULL" },
      ]),
      "CREATE TABLE results AS SELECT 1 AS x;\nSELECT player, sum(points) FROM scores WHERE played_on IS NOT NULL GROUP BY player;",
      createDb,
    );
    expect(res.passed).toBe(false);
    expect(res.score).toBe(0.25);
    expect(res.checks[0].message).toMatch(/Expected 3 rows, got 2.*'cy', 40/);
    expect(res.checks[1].passed).toBe(true);
  });

  it('grades ordered results only when the check asks for it', async () => {
    const ordered = { type: 'resultMatches' as const, name: 'Top scores first', expected: 'SELECT id, points FROM scores ORDER BY points DESC', ordered: true };
    expect((await gradeSql(ex([ordered]), 'SELECT id, points FROM scores ORDER BY points DESC', createDb)).passed).toBe(true);
    const wrong = await gradeSql(ex([ordered]), 'SELECT id, points FROM scores ORDER BY points', createDb);
    expect(wrong.passed).toBe(false);
    expect(wrong.checks[0].message).toMatch(/order is not/);
    expect((await gradeSql(ex([{ ...ordered, ordered: false }]), 'SELECT id, points FROM scores ORDER BY points', createDb)).passed).toBe(true);
  });

  it('supports assert checks with equals (numbers, text, booleans)', async () => {
    const res = await gradeSql(
      ex([
        { type: 'assert', name: 'four rows left', query: 'SELECT count(*) FROM scores', equals: 3 },
        { type: 'assert', name: 'ben removed', query: "SELECT NOT EXISTS (SELECT 1 FROM scores WHERE player = 'ben')", equals: true },
        { type: 'assert', name: 'top player', query: 'SELECT player FROM scores ORDER BY points DESC LIMIT 1', equals: 'cy' },
        { type: 'assert', name: 'average', query: 'SELECT round(avg(points), 2) FROM scores', equals: '31.67' },
      ]),
      "DELETE FROM scores WHERE player = 'ben';",
      createDb,
    );
    expect(res.checks.map((c) => c.passed)).toEqual([true, true, true, true]);
    expect(res.passed).toBe(true);
    const wrong = await gradeSql(ex([{ type: 'assert', name: 'count', query: 'SELECT count(*) FROM scores', equals: 3 }]), 'SELECT 1', createDb);
    expect(wrong.checks[0].message).toBe('Expected 3, got 4.');
  });

  it('reports learner SQL errors with the PostgreSQL message and position', async () => {
    const res = await gradeSql(ex([totals]), 'SELECT player, sum(point)\nFROM scores GROUP BY player', createDb);
    expect(res.passed).toBe(false);
    expect(res.score).toBe(0);
    expect(res.error).toMatch(/column "point" does not exist/);
    expect(res.error).toMatch(/line 1, column 20/);
    expect(res.checks[0].message).toMatch(/stopped with an error/);
  });

  it('asks for a final SELECT when the script ends with a statement that returns no rows', async () => {
    const res = await gradeSql(ex([totals]), 'SELECT player, sum(points) FROM scores GROUP BY player; UPDATE scores SET points = 0 WHERE false;', createDb);
    expect(res.checks[0].message).toMatch(/last statement \(UPDATE\) returns no rows/);
  });

  it('runs checks in the same session after a learner ROLLBACK', async () => {
    const check = { type: 'assert' as const, name: 'nothing deleted', query: 'SELECT count(*) FROM scores', equals: 4 };
    const rolledBack = await gradeSql(ex([check]), 'BEGIN; DELETE FROM scores; ROLLBACK;', createDb);
    expect(rolledBack.passed).toBe(true);
    // a failed transaction is rolled back before the checks run, so they can still query
    const aborted = await gradeSql(ex([check]), 'BEGIN; DELETE FROM scores; SELECT 1/0;', createDb);
    expect(aborted.error).toMatch(/division by zero/);
    expect(aborted.checks[0].passed).toBe(true);
  });

  it('compares full results, not the 1,000-row preview', async () => {
    const check = { type: 'resultMatches' as const, name: 'all numbers', expected: 'SELECT g FROM generate_series(1, 2500) g ORDER BY g DESC' };
    expect((await gradeSql({ datasets: [], checks: [check] }, 'SELECT g FROM generate_series(1, 2500) g', createDb)).passed).toBe(true);
    const short = await gradeSql({ datasets: [], checks: [check] }, 'SELECT g FROM generate_series(1, 2499) g', createDb);
    expect(short.checks[0].message).toMatch(/Expected 2500 rows, got 2499/);
  });

  it('seeds datasets for the exercise', async () => {
    const res = await gradeSql(
      { datasets: ['employees'], checks: [{ type: 'resultMatches', name: 'CEO', expected: 'SELECT emp_id FROM employees WHERE manager_id IS NULL' }] },
      'SELECT emp_id FROM employees e WHERE NOT EXISTS (SELECT 1 FROM employees m WHERE m.emp_id = e.manager_id)',
      createDb,
    );
    expect(res.passed).toBe(true);
  });

  it('flags a broken reference query as an exercise bug instead of blaming the learner', async () => {
    const res = await gradeSql(ex([{ type: 'resultMatches', name: 'x', expected: 'SELECT nope FROM scores' }]), 'SELECT 1', createDb);
    expect(res.checks[0].message).toMatch(/reference query could not run/);
  });

  it('a failing seed surfaces as an error', async () => {
    await expect(gradeSql({ datasets: [], setup: 'CREATE TABLE x (', checks: [] }, 'SELECT 1', createDb)).rejects.toThrow(/setup SQL failed/);
  });
});

describe('seed()', () => {
  it('runs setup SQL after datasets', async () => {
    const pg = await createDb();
    try {
      await seed(pg, ['sales'], 'CREATE VIEW won AS SELECT * FROM deals WHERE stage = \'won\';');
      const res = await runScript(pg, 'SELECT count(*) > 0 FROM won');
      expect(res.results[0].rows[0][0]).toBe(true);
    } finally {
      await pg.close();
    }
  });
});
