# Audit — Phase 4 (`p4-de-fundamentals`)

Date: 2026-12-03. Scope: `src/content/phases/p4-de-fundamentals.ts` and `src/content/phases/p4/**`. Phase 4 was the only phase without an audit.

## 1. Blueprint coverage (CURRICULUM.md, Phase 4)

The blueprint has 4 modules and 18 lessons. The phase had 15 lessons; it now has **18**.

| Blueprint topic | Status before | Action | Status now |
|---|---|---|---|
| 5 lifecycle stages and 6 undercurrents | covered | – | covered |
| ETL vs ELT | covered | – | covered |
| **Zero-ETL** | **missing** | section in `p4-etl-vs-elt` (what it replaces, what stays yours; AWS Redshift source) + 2 questions | covered |
| Reverse ETL | covered in lifecycle only, thin | engineering concerns (idempotent upserts, rate limits, loops) in `p4-etl-vs-elt` + question | covered |
| Warehouse vs lake vs lakehouse | covered | stale MinIO mention replaced by RustFS/Garage | covered |
| Batch vs micro-batch vs streaming | covered (sources lesson) | – | covered |
| **Right-sizing compute with volume math** | **thin** (one-line advice) | **new lesson `p4-single-node-analytics-duckdb`**: scan arithmetic, per-thread memory rules, worked 8 GB / 16 GB examples, scale-out signals table, Spark bridge | covered |
| 3NF vs BCNF vs star and snowflake | thin (3NF only, no BCNF) | normal-forms section with a BCNF example and a 3NF-vs-star table + 2 questions in `p4-dimensional-modeling` | covered |
| Grain, additive / semi-additive / non-additive | covered | – | covered |
| **Transaction, periodic-snapshot, accumulating-snapshot facts** | **missing** | **new lesson `p4-fact-and-dimension-patterns`** (2 graded SQL exercises, 8 questions) | covered |
| **Conformed, degenerate, junk, role-playing dimensions, bridge tables** | **missing** (conformed named once) | same new lesson (with the multivalued fan-out and weights) | covered |
| SCD Types 1 and 2, point-in-time joins | covered | dbt snapshot detail corrected (see §4) | covered |
| **SCD Types 0, 3, 4, 6** | **missing** (two table rows) | new section, decision table, 3 questions, graded exercise `p4-ex-scd6-current-city` | covered |
| **Data Vault 2.0 and One Big Table** | **missing** (OBT in one sentence) | **new lesson `p4-data-vault-and-one-big-table`** (hubs, links, satellites, hash keys, insert-only loads, OBT failure modes, 4-way decision table; graded exercise) | covered |
| Full vs incremental, watermarks | covered | – | covered |
| **Late-arriving records, lookback windows** | **thin** (one bullet) | section in `p4-incremental-cdc-idempotency` (event-time vs commit-order lateness, lookback sizing) + 2 questions | covered |
| CDC (query, trigger, log-based) | covered | – | covered |
| Medallion layering | covered, **thin** (958 words) | layer rules, "which layer?" table, replay walk-through, reconciliation, 2 more exercise-backed sections | covered (deeper) |
| **Backfills and replayability** | **thin** (one bullet) | seven backfill rules, Airflow 3 `backfill` / `catchup` facts, graded exercise `p4-ex-backfill-window` | covered |
| Idempotency, dead-letter queues | covered | – | covered |
| **Schema evolution (add, rename, widen)** | **thin** (Avro only) | cross-format section (position / name / ID matching, Iceberg, `union_by_name`, expand-and-contract) + 2 questions | covered |
| Parquet internals (row groups, pages, stats, pushdown) | covered, two wrong numbers | row-group and page-size claims corrected (see §4) | covered |
| File sizing, partitioning, small files | covered | – | covered |
| **Local analytics with DuckDB (`memory_limit`, `temp_directory`)** | **missing** (only mentioned) | new lesson above, commands run on DuckDB 2.0.1 | covered |
| **When single-node stops working (bridge to Phase 5)** | **thin** | signals table and DuckDB-to-Spark mapping in the new lesson | covered |
| Data quality dimensions, tests, contracts | covered; **freshness / volume monitoring missing** | monitoring section (freshness, volume against same-weekday baseline, distribution), alert design, failure story, 3 questions | covered |

Not in the blueprint but kept: roles / data lifecycle / retention, cleaning and validation.

## 2. Changes made

New lessons (all in `m3` / `m4` module lists, order kept pedagogical): `p4-single-node-analytics-duckdb` (tier `local`, graded Python exercise runs in the browser), `p4-fact-and-dimension-patterns`, `p4-data-vault-and-one-big-table`.

Lesson words, before → after (text + callout blocks; `lessonwords.ts`):

| Lesson | Before | After |
|---|---:|---:|
| `p4-medallion-architecture` | 958 | 1,923 |
| `p4-data-quality-and-contracts` | 1,156 | 1,730 |
| `p4-slowly-changing-dimensions` | 1,257 | 2,125 |
| `p4-validation-and-dead-letter` | 1,256 | 1,256 (untouched, above 1,200) |
| `p4-compression-and-file-sizing` | 1,249 | 1,316 |
| `p4-etl-vs-elt` | 1,295 | 1,692 |
| `p4-dimensional-modeling` | 1,464 | 1,792 |
| `p4-incremental-cdc-idempotency` | 1,763 | 2,350 |
| `p4-data-formats` | 1,766 | 2,246 |
| `p4-single-node-analytics-duckdb` (new) | – | 1,603 |
| `p4-fact-and-dimension-patterns` (new) | – | 1,800 |
| `p4-data-vault-and-one-big-table` (new) | – | 1,453 |

No Phase 4 lesson is under 1,200 words (`lessonwords.ts 4 1200` prints nothing).

New exercises (7, all validated; ids): `p4-ex-periodic-snapshot` (SQL), `p4-ex-accumulating-snapshot` (SQL), `p4-ex-scd6-current-city` (SQL), `p4-ex-vault-hub-satellite-load` (SQL), `p4-ex-medallion-reconcile` (SQL), `p4-ex-backfill-window` (SQL), `p4-ex-single-node-planner` (Python).

New questions (46): inline `p4-q-fp-*` (8), `p4-q-scd-type3`, `p4-q-scd-type4`, `p4-q-scd-type6-update`, `p4-q-dv-*` (5), `p4-q-obt-fanout`, `p4-q-model-choice`, `p4-q-medallion-which-layer`, `p4-q-medallion-no-direct-silver`, `p4-q-medallion-dedupe-rule`, `p4-q-dq-volume-baseline`, `p4-q-dq-rows-pass-but-missing`, `p4-q-dq-alert-fatigue`, `p4-q-zero-etl-what`, `p4-q-reverse-etl`, `p4-q-late-commit-order`, `p4-q-lookback-idempotent`, `p4-q-backfill-scope`, `p4-q-evo-rename-parquet`, `p4-q-evo-safe-changes`, `p4-q-nf-3nf-star`, `p4-q-nf-bcnf`, `p4-q-duck-*` (5), `p4-q-scale-out-signal`, `p4-q-threads-oom`; module quizzes `p4-m2q-lookback`, `p4-m2q-zero-etl`, `p4-m3q-single-node-signal`, `p4-m3q-schema-rename`, `p4-m4q-accumulating`, `p4-m4q-vault-hub`, `p4-m4q-scd6`; phase exam `p4-x-accumulating`, `p4-x-backfill-window`, `p4-x-single-node`.

Phase file: description, objectives and `estimatedHours` 45 → 50 (lesson minutes rose by 4.5 h). Module objectives and summaries updated.

## 3. Link check

Every URL in Phase 4 files (lessons, references, inline) fetched with plain `curl -sIL` (GET fallback), then bodies inspected for soft-404 / redirect stubs. **86 URLs: 85 return 200 with real content**; the 86th is `https://api.example.com/v1/orders`, an illustrative placeholder inside an exercise (not a reference; it never resolves by design).

Fixed (before → after):

| Problem | Replacement (200) |
|---|---|
| `arrow.apache.org/docs/python/parquet.html` → 404 | `https://arrow.apache.org/docs/python/parquet/index.html` |
| `eur-lex.europa.eu/eli/reg/2016/679/oj` → HTTP 202 (WAF challenge page, never serves content to non-browsers) | EDPB GDPR guidelines page `https://www.edpb.europa.eu/our-work-tools/general-guidance/gdpr-guidelines-recommendations-best-practices_en` |
| `avro.apache.org/docs/current/specification/` serves a stub that redirects to the literal `/docs/++version++/` | `https://avro.apache.org/docs/1.12.0/specification/#schema-resolution` (real content; 1.12.2 is the latest release but its docs path 404s) |
| `facebook.github.io/zstd/` → "Documentation moved" stub | `https://meta.github.io/zstd/` |
| `duckdb.org/docs/data/parquet/overview.html` → meta-refresh stub | `https://duckdb.org/docs/2.0/data/parquet/overview` |

Caveat: `https://www.oreilly.com/library/view/fundamentals-of-data/9781098108298/` answers HEAD 200 but serves an "Access Denied" bot page to curl. It is the canonical book page and was kept; I could not render it in a real browser (the shared Playwright browser was in use by another worker).

Outside my files: `src/content/phases/p1/m1-how-computers-work.ts:1515` and `p5/m3-kafka-event-streaming.ts:1761` still cite the `avro.apache.org/docs/current/...` stub.

## 4. Stale-fact and accuracy checks (official sources, fetched 2026-12-03)

| Claim | Result | Source |
|---|---|---|
| `pg_input_is_valid` is PostgreSQL 16+ | correct | PG 16 release notes, functions-info |
| `MERGE` is PostgreSQL 15+ | correct | PG 15 release notes, sql-merge |
| Parquet row groups "~128–512 MB" in the diagram | **wrong as a universal**: docs recommend 512 MB–1 GB, DuckDB's writer defaults to 122,880 rows. Diagram labels fixed, writer-setting paragraph added | parquet.apache.org/docs/file-format/configurations; duckdb.org/docs/2.0/data/parquet/tips |
| "Each 1 MB page" | **changed**: the Parquet docs (edited 2026-11-24) now call page size a tradeoff, not a fixed 1 MB | same Parquet configurations page |
| ORC stripes "64–256 MB" | **fixed**: default stripe size is 64 MB (67,108,864) | orc.apache.org/docs/hive-config.html |
| Zstd "20–35% smaller than Snappy" | **unsupported number removed**; added that DuckDB's writer still defaults to Snappy | duckdb.org/docs/2.0/data/parquet/overview |
| Snowflake micro-partitions 50–500 MB uncompressed | correct | docs.snowflake.com micro-partitions |
| BigQuery clustering up to 4 columns | correct | cloud.google.com/bigquery/docs/clustered-tables |
| Snowflake and BigQuery read and write Iceberg | correct (Iceberg tables / managed Iceberg tables) | docs.snowflake.com tables-iceberg; BigQuery Iceberg tables |
| Avro promotion `int → long, float, double` | correct (spec 1.12.0) | avro.apache.org/docs/1.12.0/specification |
| Iceberg tracks columns by unique ID, schema changes are metadata-only | correct | iceberg.apache.org/docs/latest/evolution |
| Airflow: "logical date (data interval)" | **imprecise, fixed**: `logical_date` and `data_interval_start/end` are separate; asset-triggered Dags have no logical date; catchup is off by default (`scheduler.catchup_by_default=False`); `airflow backfill create` exists | airflow.apache.org (stable, 3.x) templates-ref, dag-run |
| dbt snapshot "uses `9999-12-31`" | **clarified**: dbt leaves `dbt_valid_to` NULL by default; `dbt_valid_to_current` and `hard_deletes` (`ignore`/`invalidate`/`new_record`) exist; YAML config applies to dbt 1.9+ | docs.getdbt.com/docs/build/snapshots |
| MinIO as local S3 | **replaced** by RustFS / Garage, following the academy decision in `AUDIT_P1_P6_P9.md` §3.1 (the MinIO re-verification in `.brain/TODO.md` is still open) | – |
| GDPR storage limitation and erasure | correct | EDPB |
| DuckDB 2.0 settings: `memory_limit` default 80% RAM, `temp_directory`, `max_temp_directory_size` 90% of disk, 1–4 GB per thread, 125 MB floor | verified in text; commands run on DuckDB 2.0.1 (`parquet_metadata`, `hive_partitioning`, `union_by_name`, `EXPLAIN ANALYZE` showing "Row Groups Scanned: 2 / 15") | duckdb.org/docs/2.0 environment, how_to_tune_workloads, configuration, operations_manual/limits |
| Kimball SCD types and fact table definitions | verified on the Kimball technique pages | kimballgroup.com |

No lesson calls PGlite "PostgreSQL 17"; version-specific SQL features are only claimed against the PostgreSQL release notes.

## 5. Validation output

- `npx tsc -p tsconfig.app.json --noEmit`: no errors in Phase 4 files.
- `npx vitest run src/content/content.test.ts`: 29 passed.
- `npx vite-node scripts/validate-content.ts --phase 4`: `p4 SQL 19/0/0 of 19, Python 12/0/0 of 12, all 31/0/0 of 31` — "OK — 31 ok, 0 failed, 0 skipped" (starter fails and solution passes for every exercise).
- `npx vite-node scripts/validate-pyodide.ts --phase 4`: `p4 12/0 of 12` — "OK — 12 ok, 0 failed" on Pyodide 0.27.2 (the 11 existing Python exercises plus the new planner).
- Inline SQL samples in the new text (volume and freshness checks) were run on PGlite 0.6.1 (PostgreSQL 19.0).

## 6. Open items

- Re-check the O'Reilly book URL in a real browser.
- Fix the `avro.apache.org/docs/current/` references in Phases 1 and 5 (other workers' files).
- MinIO status still needs the official re-verification listed in `.brain/TODO.md`; Phase 4 now avoids naming it.
- The `.brain` counts (149 lessons) are now 152 academy-wide (+3 here), 40 modules unchanged; the orchestrator updates `.brain/`.
- Not done: DuckDB exercises are text/terminal-only (the browser has no DuckDB); the graded part is the Python planner.
