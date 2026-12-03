# SQL engine

`src/engines/sql/` runs learner SQL on **real PostgreSQL compiled to WebAssembly** ([PGlite](https://pglite.dev), npm `@electric-sql/pglite` 0.6.1; `SELECT version()` reports *PostgreSQL 19.0 (PGlite 0.6.1)*) inside a dedicated module Web Worker. Nothing leaves the browser. It implements `SqlEngine` from `src/engines/types.ts` and exports `sqlEngine`, `datasetCatalog`, `prewarm()` and `PLAYGROUND_SESSION`.

| File | Role |
| --- | --- |
| `index.ts` | Main-thread API: lazy worker, one-request-at-a-time queue, 10 s timeout (terminate + recreate), 3-session LRU, `prewarm()` |
| `worker.ts` | Hosts the PGlite instances: sessions map, IndexedDB playground, spare instance, grading |
| `core.ts` | Environment-agnostic core (browser worker **and** Node tests): `createDb`, `seed`, `runScript`, `wipe`, error formatting |
| `grader.ts` | `gradeSql` plus the pure comparison helpers (`compareResults`, `normalizeValue`, `assertEquals`) |
| `statements.ts` | Statement splitter, psql-style command tags, explanations for statements PGlite cannot honour |
| `protocol.ts` | Worker message types, `PLAYGROUND_SESSION`, seed signature |
| `catalog.ts` | Dataset metadata for the UI (no generator code, so it stays out of the main bundle) |
| `datasets/` | One deterministic generator per dataset (`gen.ts` = seeded PRNG + SQL literal helpers, `index.ts` = registry) |

Bundle: `index.ts` is ~5 KB; the worker chunk (PGlite JS + generators) is ~520 KB; `pglite.wasm` (9.5 MB) and `pglite.data` (6.3 MB) are fetched once on first use and then come from the HTTP cache / service worker.

## Sessions

- `open(key, datasets, setup?)` creates (or replaces) an in-memory database, loads the datasets in order, then runs `setup`. Unknown dataset keys fail with the list of valid keys.
- At most **3 sessions** are live in the worker. Opening a 4th closes the least recently used one. If that evicted session is used again it is re-created from its datasets and the run starts with an extra result set (`command: 'NOTICE'`, one `notice` column) saying earlier changes are gone. The UI always reads the *last* result set for its own purposes, so the notice never hides the learner's result.
- `reset(key)` re-seeds from scratch; `close(key)` frees it.
- `prewarm()` starts the worker and creates one spare blank instance (compiles the WASM, unpacks the file system: ~0.6 s), so the next `open`/`grade` only has to load data. Measured in Chromium (Vite dev): prewarm 645 ms, then `open` with ecommerce + employees 60 ms.

### The persistent playground

The session key `PLAYGROUND_SESSION` (`'playground'`) is the learner's own database and lives in **IndexedDB** (`idb://academy-playground`). Every statement is flushed before it returns, so it survives reloads, LRU eviction and the 10 s timeout restart. `open` reuses the stored database when it was seeded with the same datasets/setup (a signature is kept as a comment on the database) and otherwise wipes and re-seeds it; `reset` wipes it (drops every schema, recreates `public`, drops learner roles) and re-seeds. If IndexedDB is unavailable (private window, blocked storage) it falls back to an in-memory database for the visit.

> The Practice → SQL playground page (`src/pages/practice/SqlPlayground.tsx`) uses `PLAYGROUND_SESSION` for its "My database" mode, so the learner's tables persist natively in IndexedDB. A one-time banner restores tables from the older replay log (`practice:sql:playground`) if one is found, then deletes that log.

## Running SQL

`run(key, sql)` splits the script into statements (strings, `"identifiers"`, `$tag$` bodies, nested comments and `BEGIN ATOMIC … END` function bodies are respected) and runs them **one by one**, like psql:

- one `SqlResultSet` per statement, with PostgreSQL-style command tags (`CREATE TABLE`, `INSERT`, `UPDATE`, `SELECT`, `EXPLAIN`, …) and `rowCount` (rows returned or affected);
- statements outside `BEGIN … COMMIT` commit on their own; `BEGIN`/`COMMIT`/`ROLLBACK`/`SAVEPOINT` work as in PostgreSQL;
- execution stops at the first error; results of the statements before it are returned;
- `EXPLAIN`, `EXPLAIN ANALYZE` and `EXPLAIN (FORMAT JSON)` come back as rows (`QUERY PLAN` column);
- at most **1,000 rows** per result set reach the UI; `rowCount` keeps the real total and the command tag says `… · truncated: showing the first 1000 of N rows`;
- values: integers and `bigint` (e.g. `count(*)`) as numbers (a `bigint` beyond 2^53 as exact text), `numeric` as exact text (`'12.50'`), `date`/`time`/`timestamp`/`timestamptz` as PostgreSQL prints them (`2024-03-05 14:07:09+00`), `jsonb` as objects, arrays as arrays, `bytea` as bytes. The session time zone is UTC.

### Errors

Errors read like psql, with the position mapped back to the learner's editor:

```
ERROR:  column "nme" does not exist
LINE 3: SELECT nme
               ^
(line 3, column 8, statement 3 of 3)
HINT:  Perhaps you meant to reference the column "fruit.name".
```

Extra hints: a missing table lists the tables that do exist; an error inside a transaction explains that the transaction is aborted and `ROLLBACK` is needed.

### Timeout

A request that runs longer than **10 s** terminates the worker (WASM cannot be interrupted any other way), a new worker is created lazily and the run returns *"Query cancelled after 10 s — check for a missing join condition (cartesian product)?"* plus what happened to the data: an in-memory session is re-created from its datasets on the next run (earlier changes are gone); the IndexedDB playground keeps its tables. Other live sessions are re-created too and show the notice on their next run. Seeding has a 90 s budget (first start on a slow connection). If the worker dies (e.g. out of memory on a huge result) the error says so and everything is re-created on the next call.

## Grading

`grade(ex, userSql)` always uses a **fresh throwaway database** (never the learner's session), which is closed afterwards:

1. load `ex.datasets` + `ex.setup` (budget 90 s);
2. run the learner's SQL (budget 10 s) — a failed transaction is rolled back so the checks can still query;
3. run every check in the **same** session (budget 10 s each).

Checks:

- `resultMatches` compares the learner's **last** result set with the last result set of `expected`. Column *names* are free (aliases don't matter); the column *count* must match. Values are normalised by PostgreSQL type: all numeric types by value with a 1e-9 relative tolerance (`12.5` = `'12.50'`), `timestamp`/`timestamptz` as ISO instants in UTC with microseconds, JSON canonically, NULL equals only NULL. Rows are compared as a multiset unless `ordered: true`. Results are compared in full (up to 100,000 rows), never the 1,000-row preview. Feedback is specific: *"Column count differs: expected 2 columns (player, sum), got 3 (…)"*, *"Expected 12 rows, got 15. Rows that should not be there, for example: (…)"*, *"… Some rows appear more than once — check your joins, or whether you need DISTINCT."*, *"Same number of rows (4) but the values differ — 1 expected row missing, e.g. (…); unexpected: (…)"*, *"The rows are right but the order is not: row 1 should be (…), got (…). Check your ORDER BY"*. If the script ends with a statement that returns no rows: *"Your last statement (UPDATE) returns no rows. End your script with the SELECT whose result should be checked."*
- `assert` runs `query`; the first column of the first row must be truthy (`true`, non-zero, non-empty text other than `f`/`false`/`0`), or equal `equals` (numbers by value, booleans by truth, timestamps as instants, otherwise exact text).

Score = sum of weights of passed checks / sum of weights (default weight 1); `passed` = score 1. A learner SQL error is returned in `error` (PostgreSQL message + line/column); checks still run, so state created before the error can earn credit, while `resultMatches` fails with "Your SQL stopped with an error". A broken `expected` query is reported as an exercise bug, not as the learner's mistake. Measured in Chromium: grading a `sales` exercise end to end ≈ 0.5 s.

## PGlite vs a PostgreSQL server vs SQLite

What learners should know (also useful when an exercise seems to "not work"):

| Topic | This engine (PGlite) | PostgreSQL server | SQLite |
| --- | --- | --- | --- |
| SQL dialect, planner, types, MVCC, constraints, window functions, CTEs, JSONB, `EXPLAIN ANALYZE` | Real PostgreSQL code | Same | Different dialect and planner |
| Databases | **One** database per session; `CREATE DATABASE`/`\c` are refused with an explanation — use `CREATE SCHEMA` + `SET search_path` | Many databases per cluster | One file = one database (`ATTACH` for more) |
| Connections | **One** connection, so no concurrent sessions, no lock waits or deadlocks between users, `LISTEN/NOTIFY` only within the tab | Many concurrent connections | Many readers, one writer |
| Roles and privileges | `CREATE ROLE`, `GRANT`, `SET ROLE` work and are enforced after `SET ROLE` to a non-superuser role; but the session itself starts as superuser `postgres` (bypasses privileges and RLS), and there is no login, password or `pg_hba.conf` | Full authentication and authorisation | No users or privileges |
| Extensions | Only `plpgsql` (no `pgcrypto`, `pg_trgm`, `postgis`, `pg_stat_statements` unless bundled) | Any installed extension | Loadable C extensions |
| Files | No server file system: `COPY … FROM '/path'` is refused; use `INSERT` or the playground's CSV import | `COPY` from server files | Reads local files |
| Durability | In memory (exercises) or IndexedDB (playground); no WAL archiving, replication or backups | Full | File on disk |
| Performance | Single-threaded WASM, no parallel query; fine for the practice datasets (thousands of rows) | Multi-core | Single-threaded |
| `statement_timeout` | Not usable; the engine enforces 10 s by restarting the worker | Works | n/a |
| psql meta-commands (`\dt`, `\d`, `\l`, …) | Not SQL; the engine answers with the equivalent `information_schema`/`pg_catalog` query | Supported by psql | `.tables` etc. in the CLI |

## Datasets

Seven datasets, exactly as in `docs/DATASETS.md` (keys, tables, columns, PK/FK, `CHECK` constraints for the documented enums). Each is generated in TypeScript from a seeded PRNG (`datasets/gen.ts`, mulberry32) into DDL + multi-row `INSERT`s — no `random()` in SQL, so every learner and every grader run sees the same rows. Ids are `GENERATED BY DEFAULT AS IDENTITY` with the sequence moved past the seeded ids, so learners can `INSERT` without an id. Only PK/FK indexes exist (learners practise adding the rest). The data's "today" is 2026-11-30 18:00 UTC; activity spans 2024-01-01 … 2026-11-30.

Seed time per dataset (generation + load, Node on an Apple-silicon Mac, vitest): ecommerce 50–90 ms, banking 25–45 ms, inventory 20–30 ms, employees 8–70 ms, analytics 45–90 ms, sales 15–30 ms, logistics 25–60 ms; all seven together ≈ 0.5 s. Even a 10× slower laptop stays far under the 1.5 s budget (the test suite asserts < 1.5 s each).

| key | rows | deliberate edge cases |
| --- | --- | --- |
| `ecommerce` | customers 200, products 61, orders 1,200, order_items 2,571, payments 1,240 | NULL emails; 6 duplicate customers differing only in case/whitespace; lower-case city names; a product never ordered; discontinued products; 2025-03-01 price change (old orders keep old prices); NULL category; cancelled orders with refunds, returns (negative payments), split payments, two 1-cent underpayments, delivered orders without a payment |
| `banking` | branches 8, accounts 151, transactions 2,637 | signed amounts with running `balance_after`; overdrafts with fees; internal transfer pairs; two double-posted transactions; back-dated (late-posted) rows; one broken running balance |
| `inventory` | warehouses 5, suppliers 12, items 78, stock_levels 289, stock_movements 1,750 | signed movements incl. negative adjustments; four stock levels that do not reconcile with their movements; one negative stock level; an item without a supplier |
| `employees` | departments 9, employees 149, salary_history 591 | 5-level hierarchy (CEO → VPs → managers → team leads → individual contributors); one empty department (Legal); a contractor without a department; one NULL email; two different people with the same name; exactly one employee paid more than their manager; terminated / on-leave staff (`status` = `active`, `on_leave`, `terminated`); one employee whose latest `salary_history` row never reached `employees.salary` |
| `analytics` | users 600, events 5,195, subscriptions 254 | funnel `page_view → add_to_cart → checkout → purchase`, `signup`, `login`; JSONB `properties` (`page`, `referrer`, `sku`, `price`, `qty`, `cart_value`, `order_value`, `currency`, `method`, …); `event_id` follows arrival order, so late-arriving offline events (`properties.offline_sync`) have high ids but old timestamps; ~45 double-fired duplicates (same user/name/ts/session/properties); a few events stamped before signup (`clock_skew`); server-side purchases with NULL `session_id`; subscriptions (`starter`, `pro`, `team`) with cancellations, same-day upgrades and returns |
| `sales` | regions 4, sales_reps 18, deals 650, monthly_targets 143 | NULL amounts on early leads (and some early losses); the same company under several spellings (`Contoso Ltd` / `Contoso Ltd.` / `CONTOSO LTD`); exactly one won deal without `closed_on`; a rep with no deals; monthly targets Jan 2024 – Dec 2026 with LATAM July 2025 missing |
| `logistics` | depots 6, vehicles 48, drivers 48, shipments 1,198, routes 330, route_stops 1,250 | depots with lat/lon; vans (B licence) and trucks (C1/C); late deliveries; undelivered shipments (`pending`, `in_transit`, `failed_attempt`, `returned`); failed first attempts re-delivered on a later route (a shipment on two routes); overloaded routes; B-licence drivers on trucks; today's routes still under way (`arrived_ts` NULL) |

Shipment `status` values: `pending`, `in_transit`, `delivered`, `failed_attempt`, `returned` (`delivered_ts` is set exactly when the status is `delivered`). Licence classes: `B` (≤ 3,500 kg), `C1` (≤ 7,500 kg), `C`.

## Tests

`npx vitest run src/engines/sql/` (Node environment; PGlite runs in Node):

- `datasets.test.ts` — every dataset seeds < 1.5 s, has exactly the documented tables/columns, declared FKs with no orphans, a PK on every table, identity sequences past the seeded ids, deterministic SQL, enum CHECKs, the edge cases above, and all seven load together.
- `engine.test.ts` — statement splitting, command tags, multi-statement runs, EXPLAIN/ANALYZE, 1,000-row cap, error line/column, BEGIN/ROLLBACK and aborted transactions, CREATE DATABASE refusal, `wipe`, `compareResults` (pass/fail/partial, ordered vs unordered, numeric tolerance, NULLs, timestamps), `gradeSql` (weights, asserts, errors, ROLLBACK, datasets, throwaway DB closed).

The worker layer (timeout/terminate, LRU notice, IndexedDB playground across reloads) was verified in Chromium against the Vite dev server.
