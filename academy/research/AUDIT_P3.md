# Audit — Phase 3 (`p3-sql-databases`)

Date: 2026-12-03. Scope: `src/content/phases/p3-sql-databases.ts` and `src/content/phases/p3/**`.

## 1. Blueprint coverage (CURRICULUM.md, Phase 3)

| Blueprint topic / outcome | Status before | Action | Status now |
|---|---|---|---|
| DDL, keys, constraints, types | covered | – | covered |
| NULL logic, `IS DISTINCT FROM`, `COALESCE/NULLIF`, `NOT IN` trap | covered | – | covered |
| Joins, fan-out, anti-joins | covered | added fan-out fixes + reconciliation, anti-join forms, "only ever" pattern | covered (deeper) |
| Aggregation, `HAVING`, `FILTER`, ROLLUP/CUBE/GROUPING SETS | covered | added metric design (ratio of sums, integer division) | covered (deeper) |
| String cleaning, `CASE`, `timestamptz` temporal math, SLA lateness | covered, time zones thin | time-zone / DST / bucket section + exercise | covered |
| **Set operations (`UNION [ALL]`, `INTERSECT`, `EXCEPT`) and unpivot** | **missing** (only mentioned in passing) | **new lesson `p3-set-operations`** (3 exercises, 4 inline questions) | covered |
| Conditional pivoting | covered (FILTER) | – | covered |
| Subqueries, `LATERAL`, CTEs, recursive CTEs | covered | – | covered |
| Window frames (`ROWS/RANGE/GROUPS`), ranking, `NTILE`, `LAG/LEAD` | covered | – | covered |
| Sessionization, gaps-and-islands | covered | – | covered |
| **Conversion funnels** | **thin** (exam only) | funnel section + strict-vs-ever-did + retention recipe + exercise | covered |
| Retention cohorts | thin (a CTE example only) | recipe + pitfalls in funnel section (no graded exercise) | thin |
| JSONB `->`, `->>`, `#>>`, unnesting | covered | added `JSON_TABLE`, indexing (GIN/jsonb_path_ops/expression), promotion, JSON null | covered (deeper) |
| `ON CONFLICT` / `MERGE` idempotent loads | covered | added `MERGE … RETURNING`/`merge_action()` | covered |
| Views, materialized views | covered | contracts, `security_invoker`, `WITH CHECK OPTION`, refresh design + exercise | covered |
| Zero-downtime migrations (expand/contract) | covered in DDL lesson (add column with default; constraint steps) | – | covered |
| Pages, heap tuples, TOAST, buffer pool | covered (m1) | – | covered |
| B-tree/composite/covering/partial/GIN/BRIN indexes | covered | – | covered |
| `EXPLAIN (ANALYZE, BUFFERS)` and estimates vs actual | covered | added statistics source, extended statistics, tuning loop + exercise | covered (deeper) |
| Join algorithms (nested loop / hash / merge) | covered (short) | – | covered |
| **Table partitioning, pruning** | **missing** | **new lesson `p3-partitioning-vacuum`** (range/list/hash, pruning, detach/drop retention, 2 exercises) | covered |
| VACUUM, bloat, autovacuum | thin (admin lesson) | dead tuples, VACUUM FULL, `REPACK` (PG 19), snapshot horizon in the new lesson | covered |
| WAL, crash recovery, PITR, logical replication/CDC | covered (m1, m6 admin) | – | covered |
| MVCC, isolation levels, anomalies (lost update, write skew), `FOR UPDATE` | covered | added `FOR UPDATE SKIP LOCKED` work-queue pattern + lock-mode table | covered |
| Deadlocks | covered | – | covered |
| OLTP vs OLAP row/column layout | covered | – | covered |
| **CAP / PACELC, NoSQL families** | CAP covered, **PACELC missing** | PACELC section with classification table | covered |
| Security: roles, grants, RLS, injection | covered | added defence-in-depth, SCRAM/TLS/at-rest, masking view, privacy/erasure + exercise | covered (deeper) |
| Local PostgreSQL setup (macOS + Linux + Docker) | covered | version guidance (current major is 19) | covered |

## 2. Content changes

New lessons: `p3-set-operations` (m3, after join pitfalls) and `p3-partitioning-vacuum` (m6, after security). Deepened (extra sections, graded exercises, inline questions) the thinnest lessons: `p3-group-by-aggregates` (718→1177), `p3-join-pitfalls-grouping-sets` (813→1198), `p3-sorting-pagination-distinct` (829→1285), `p3-views-matviews` (915→1529), `p3-self-cross-semi-anti-joins` (940→1448), `p3-expressions-case-functions` (963→1535), `p3-select-where` (990→1543), `p3-database-security` (1041→1637), plus `p3-explain-optimization` (1051→1500+), `p3-jsonb`, `p3-window-patterns`, `p3-transactions-isolation`, `p3-oltp-olap-engines`, `p3-ddl-dml`. Two module-quiz questions added to m3 and m6 each.

Implementation: new files `p3/m3-set-operations.ts`, `p3/m6-partitioning.ts`, `p3/deepen.ts` (+ `deepen-b/c/d.ts`); `p3-sql-databases.ts` merges them (extra blocks appended after a lesson's existing blocks; objectives/mistakes/references merged). `estimatedHours` 78 → 88.

Totals now: 6 modules, 27 lessons, ~39,200 teaching words (average ~1,450 per lesson), 86 lesson exercises (96 SQL exercises in total incl. assignments/exam, all validated: starter fails, solution passes), 131 inline questions.

**Not met:** the ≥1,500-word target is not reached by every lesson. Still below it (1,120–1,450 words, all complete with exercises and quizzes): `p3-null-three-valued-logic`, `p3-sorting-pagination-distinct`, `p3-inner-outer-joins`, `p3-self-cross-semi-anti-joins`, `p3-group-by-aggregates`, `p3-join-pitfalls-grouping-sets`, `p3-set-operations`, `p3-recursive-ctes`, `p3-window-functions`, `p3-keys-relationships-constraints`, `p3-normalization`, `p3-indexes`, `p3-partitioning-vacuum`, `p3-postgres-local-admin`. No retention-cohort graded exercise yet.

## 3. Link check

All 92 distinct URLs in P3 (references + inline links) were requested with `curl -sIL -m 15`, retrying with GET: **all return HTTP 200**; no replacements were needed. Unverifiable: none. (`postgresql.org/docs/current/sql-wait-for.html` returned 404, so a claim based on `WAIT FOR LSN` was removed rather than cited.)

## 4. Stale-fact check

Verified on 2026-12-03 against postgresql.org/support/versioning (current: **19.0**, 18.7, 17.12, 16.16, 15.20, 14.25, 13.23) and by running the in-browser engine (`select version()` → PostgreSQL 19.0, PGlite 0.6.1):

- `MERGE … RETURNING merge_action()` (PG 17), `JSON_TABLE` (PG 17), `uuidv7()` and virtual generated columns (PG 18) all execute in PGlite; `io_method` (async I/O, PG 18) exists and is `sync` in PGlite. `REPACK` documented at postgresql.org/docs/current/sql-repack.html (PG 19, with `CONCURRENTLY`).
- Existing claims re-checked as correct: `MERGE` 15+, `UNIQUE NULLS NOT DISTINCT` 15+, `security_invoker` views 15+, public-schema CREATE revoked 15+, `CYCLE` clause 14+, CTE inlining 12+, `pg_input_is_valid` 16+, instant `ADD COLUMN … DEFAULT` 11+.
- PGlite: single connection (no concurrent-session demos), `SET ROLE`, privileges and RLS are enforced (validated by existing exercises). The local-setup lesson still pins PostgreSQL 17 commands (works everywhere) and now says that 19 is current and how to switch (brew `postgresql@19` and Docker `postgres:19` both exist).
- MD5 password wording softened to "deprecated, newer releases warn" (not tied to a specific release).

## 5. Verification

- `npx tsc -p tsconfig.app.json --noEmit`: no errors in P3 files.
- `npx vite-node scripts/validate-content.ts --phase 3`: 96 ok / 0 failed (was 80).
- `npx vitest run src/content/content.test.ts`: 29/29 pass (two duplicate question ids were found and renamed).
