# Audit: Phase 2 (Python) and Phase 7 (Modern Data Stack)

Compared against `research/CURRICULUM.md` (blueprint + certification matrix) and `SOURCES.md`. Date: 2026-12-03.
Note: the shipped P2/P7 structure differs from the blueprint's (P2 starts from first variables; P7 has 5 modules, Docker first).

## Phase 2: blueprint coverage

| Blueprint topic | Before | After |
|---|---|---|
| Data structures, Counter/defaultdict | covered | covered |
| Functions, type hints, closures, decorators | covered (decorators thin) | thin (decorators only briefly) |
| Iterators/generators/itertools, streaming big files | thin (741 words) | covered (pipeline, NDJSON, batched, pitfalls) |
| Context managers, exceptions, retryable vs fatal | covered | covered |
| Modules, packages, uv + pyproject | covered | covered |
| pathlib, csv, json | covered | covered |
| NDJSON | missing | covered |
| REST ingestion: pagination, timeouts, backoff+jitter | covered | covered (checkpointed incremental extraction still thin) |
| Pydantic v2 validation, dead-letter quarantine | missing | covered (new lesson `p2-validation-cli`; Pydantic shown as code, exercise is hand-written because Pyodide here is stdlib/pandas) |
| Structured logging, pydantic-settings | covered logging; settings thin | covered logging; settings mentioned in new lesson |
| argparse CLIs, exit codes, dry-run | missing | covered (graded exercise) |
| Dates / time zones | thin (714 words) | covered (DST, fold, event vs processing time, epoch ms) |
| Pandas essentials, CoW, dtypes | covered (pandas 3 noted) | covered |
| Arrow, Polars lazy/streaming, DuckDB | covered conceptually (local only) | unchanged |
| pytest, fixtures, parametrize, mocking | covered | covered |
| ruff / mypy / static analysis | thin | covered (pyproject config, pre-commit, Python 3.12-3.14 notes) |
| Concurrency: threads / asyncio / multiprocessing | missing | covered (new lesson `p2-concurrency-rate-limits`, token-bucket exercise) |

## Phase 7: blueprint coverage

| Blueprint topic | Before | After |
|---|---|---|
| dbt layers, ref/source, Jinja/macros | covered | covered |
| Materializations, incremental strategies, lookback | thin (628 words) | covered (strategy table, merge SQL, late data, on_schema_change, microbatch) |
| Snapshots, generic/singular/unit tests | covered | covered |
| Packages (dbt_utils), contracts, versions, slim CI, Fusion | missing | covered |
| Airflow 3 architecture, TaskFlow, assets, mapping | covered | covered |
| Deferrable operators, event-driven assets (AssetWatcher), backfills, retries | thin | covered |
| Airflow vs Dagster/Prefect/Kestra/managed services/cron comparison | missing | covered: new lesson `p7-m2-l4-airflow-vs-orchestrators` (follow-up, 2026-12-03) |
| Docker multi-stage, Compose, memory budgets, debugging | covered (strong) | covered |
| Terraform state/locking/envs, OpenTofu | covered | covered (MinIO status note added) |
| GitHub Actions: triggers, needs, caching, environments, OIDC | thin (OIDC absent) | covered |
| Quality gates, Soda/GX, contracts, WAP | covered | covered |
| 5 pillars of observability, SLA/SLO, alert fatigue | thin | covered |
| OpenLineage lineage | thin, no exercise | covered: new lesson `p7-m4-l3-openlineage-lineage` + graded Python exercise |

## Changes (files)
- P2: `p2-python.ts` (wires augmentations, estimatedHours 40 -> 46), new `p2/augment.ts`, `p2/deepen.ts`, `p2/extra-deepen.ts`, `p2/extra-lessons.ts`.
- P7: `p7-modern-stack.ts`, new `p7/augment.ts`, `p7/deepen.ts`, `p7/extra-dbt.ts`, `p7/extra-ops.ts`, `p7/extra-ops-index.ts`; link/fact edits in `p7/m5-cicd-iac.ts`, `p7/m4-quality-observability.ts`, and doc-URL edits across `p2/*.ts`, `p7/*.ts`.
- Deepened (the 8 thinnest): P2 dates (714 -> 1605 words), generators (741 -> 1286), code-style (857 -> 1348); P7 dbt materializations (628 -> 1572), dbt tests (841 -> 1308), Airflow resilience (880 -> 1671), observability (813 -> 1231), CI/CD (728 -> 1262). Additions are inserted before each lesson's first exercise.
- New lessons: `p2-validation-cli`, `p2-concurrency-rate-limits`, `p7-m4-l3-openlineage-lineage`.

## Link check
145 distinct URL strings extracted (references + inline). Each requested with `curl -sIL` (15 s, UA set, GET fallback).
- 136 returned 200. 9 non-200 are intentional placeholders/examples (localhost, api.example.com, api.kestrel.example, example.com/certs.pem, a truncated GitHub constraints URL, `https://__token__:$(cat`), not real references.
- 13 redirected to relocated pages; updated: MDN Retry-After and HTTP Status, dbt model-contracts and duckdb-setup, GitHub workflow-syntax, Great Expectations docs home. Left (still resolve, redirect only): docs.python.org stdlib pages that now redirect to `/3/builtins/...`, rfc-editor rfc4180, docs.docker.com overview, astral install script. MinIO docs link replaced by the GitHub project.
- New links added (all verified 200): dbt packages / state selection / fusion, Airflow event-scheduling / deferring / backfill, GitHub OIDC / environments, OpenLineage docs and object model, Marquez, Ruff, mypy, Python 3.13/3.14 what's new, argparse, Pydantic + settings, concurrent.futures, asyncio, free-threading, HTTPX.
- Could not verify: none of the real doc links failed; only MinIO/GA status claims rest on web search rather than a re-read official page.

## Stale-fact cross-check
- Airflow 3: `airflow.sdk` imports, `logical_date`, no `execution_date`: already correct. Added: AssetWatcher, `airflow backfill create`, catchup default False, legacy SLA removed (check against current docs).
- dbt: unit tests (1.8+), microbatch and YAML snapshots (1.9+) already correct. Fusion status stated as Preview/Beta per docs.getdbt.com fusion pages (web search 2026-12), dbt Core v2 alpha noted.
- GitHub Actions: `checkout@v4`/`setup-python@v5` updated to v6 (web search: checkout v6 Nov 2025, setup-python v6).
- MinIO: community project in maintenance mode, noted (from memory/search, not an official page re-read: please re-verify).
- Python 3.12/3.13/3.14 features written from the official what's-new pages; pandas 3 copy-on-write already present in P2.
- Docker Compose: no `version:` key or `docker-compose` v1 syntax found (one `brew install docker-compose` line is the v2 plugin installer, fine).

## Validation
- `npx tsc -p tsconfig.app.json --noEmit`: 0 errors in P2/P7 files.
- All 46 Python exercises in both phases (3 new + 43 existing) executed with local python3: every solution passes every test; every starter fails at least one test. Throwaway scripts live in the session scratchpad, not the repo.
- SQL exercises: none touched; not re-run.

## Open issues
- The three new lessons are 600-900 words of teaching text, below the 1,500 target; several P2 lessons (~1,000) remained under target (all P2 lessons are now above 1,200 words, see the Phase 2 follow-up) (all Phase 7 lessons are now above 1,200 words, see the Phase 7 follow-up section). I shipped depth over padding but did not reach 1,500 everywhere.
- ~~P2 has no Polars/DuckDB exercises (browser cannot run them).~~ Closed 2026-12-03: both run on Pyodide 0.27.2 and each has a graded exercise (see the Phase 2 follow-up). (The P7 Airflow-vs-orchestrators lesson was added in the follow-up below.)
- ~~Pydantic v2 and asyncio code cannot run in the Pyodide sandbox; those examples are read-only.~~ **Wrong, corrected 2026-12-03.** Pydantic 2.10.5 loads in Pyodide 0.27.2 (`packages: ['pydantic']`) and asyncio runs (module-level `asyncio.run(...)` is rewritten to an await, `gather`, `TaskGroup`, `Semaphore` and real sleeps work), so both are now graded exercises. Only threads and processes stay read-only (the runtime has one thread and cannot start processes). See `docs/PYTHON_ENGINE.md`, "What the browser runtime can and cannot do".
- ~~Phase exams were not extended with questions for the new P2 lessons.~~ Closed 2026-12-03 (`p2-exam-19`..`22`). (The P7 exam now covers the OpenLineage and orchestrator-comparison lessons, see below.)

## Phase 2 follow-up (2026-12-03)

Closed the open Phase 2 items above. Only Phase 2 files changed: `p2-python.ts`, `p2/extra-lessons.ts`, `p2/m4-lessons-b.ts`, `p2/exam.ts`, `p2/augment.ts`, and two new files, `p2/followup.ts` (blocks and questions wired in with the existing `deepen()` helper) and `p2/followup-text.ts` (the added teaching text).

### What changed
- **Pydantic v2 is now graded.** `p2-validation-cli` rewrites the Pydantic section so every example runs in the browser (no `EmailStr`, which needs the separate `email-validator` package): lax coercion, `extra="forbid"` (the default `ignore` silently drops new fields, a schema-drift trap), `field_validator` before/after, a table of the error `type` values, and the gotcha that `exc.errors()` is not JSON-serialisable (the `ctx` of a `value_error` holds the exception). New exercise `p2-val-ex-pydantic-report`: a model for nine API records, a `validate_records` that returns the good `Order` objects plus a JSON-ready reject report with one entry per failing field (`packages: ['pydantic']`, about 6 MB). New questions `p2-val-x-extra`, `p2-val-x-before`, `p2-val-x-errors-json`.
- **asyncio is now graded; threads and processes stay read-only and are labelled so.** `p2-concurrency-rate-limits` gets a runnable asyncio section (sequential vs `gather` timing, where the semaphore goes when retrying, `gather` vs `TaskGroup` vs `asyncio.timeout`). New exercise `p2-conc-ex-async-fetch` (advanced): `fetch_one` and `fetch_all` against the provided `sim_api.py` plus twelve `orders/<id>.json` files (real `asyncio.sleep` latency; flaky 503s and a 404). Tests check the concurrency limit (`max_in_flight == 4`), real concurrency by timing (12 calls of 0.1 s finish in under 0.8 s, sequential would take 1.2 s), retries with a call count, give-up behaviour, no retry on 404, and that the semaphore slot is released during back-off (the request start order). The module-level `asyncio.run(...)` form works on host CPython and on Pyodide. New questions `p2-conc-x-sem-retry`, `p2-conc-x-gather`, `p2-conc-x-block`.
- **Polars and DuckDB exercises** in `p2-pandas-memory-tools`, with an explicit warning (callout plus the exercise prompts) that the first run downloads about 72 MB (Polars 1.18.0) and 49 MB (DuckDB 1.1.2) and that learners should run each once. `p2-ex-polars-revenue` (lazy query: filter, `group_by`, `agg`, `sort`, `collect`, graded against a pure-`csv` computation, with a spy that checks one `collect()` on a LazyFrame) and `p2-ex-duckdb-sql-csv` (`read_csv(?)` with bound parameters, an injection test, a status count). The lesson also gains the Polars expression and laziness model, DuckDB over files, and a decision table; the unmeasured "5-20x faster" claim was replaced with "measure your own data". The lesson text that said neither library runs in the browser was corrected. New questions `p2-q-polars-lazy`, `p2-q-polars-order`, `p2-q-duckdb-params`.
- **Found while checking Polars on Pyodide:** `pl.scan_csv(...).collect()` took 8 to 17 seconds even for a 3,000-line file and once failed with `capacity overflow`, while `pl.read_csv(path).lazy()` takes milliseconds. The exercise therefore builds its LazyFrame with `read_csv(...).lazy()`, and the lesson says why and that `scan_csv` is the form to use locally. (Measured in Node; not re-measured in a real browser.)
- **Exam 18 -> 22 questions** (limit 15-25), plus the 2 existing exercises: `p2-exam-19`, `p2-exam-20` (validation: quarantine design, `ValidationError.errors()`), `p2-exam-21`, `p2-exam-22` (asyncio: what a semaphore guarantees, back-off outside the slot). Module quizzes: M3 +3 (`p2-m3-quiz-12`..`14`, Pydantic), M5 +3 (`p2-m5-quiz-12`..`14`, asyncio). `estimatedHours` 46 -> 50.
- **Eleven lessons deepened** (words, before -> after; target 1,200): `p2-functions-scope-comprehensions` 1,093 -> 1,311 (closures and late binding), `p2-data-structures` 1,054 -> 1,303 (`deque`, `heapq`), `p2-oop-dataclasses` 975 -> 1,225 (alternative constructors, `slots=True` with a measured memory comparison), `p2-csv-json` 958 -> 1,243 (ragged rows, serialising dates/Decimal, NaN, `ensure_ascii`), `p2-http-apis` 1,024 -> 1,246 (high-water marks, conditional requests), `p2-validation-cli` 898 -> 1,282, `p2-pandas-selection-cleaning` 1,187 -> 1,388 (pandas 2.2 vs 3 differences, checked on both), `p2-pandas-groupby-merge-pivot` 912 -> 1,205 (dropped NaN keys, `count` vs `size`, `observed`), `p2-pandas-memory-tools` 946 -> 1,763, `p2-debugging-logging` 1,059 -> 1,331 (post-mortem `pdb`, `pytest --pdb`, `-W error`), `p2-concurrency-rate-limits` 889 -> 1,398. New inline questions: `p2-fn-x-late-binding`, `p2-ds-x-deque`, `p2-oop-x-classmethod`, `p2-oop-x-slots`, `p2-cj-x-ragged`, `p2-cj-x-nan`, `p2-http-x-watermark`, `p2-pc-x-string-dtype`, `p2-gb-x-dropna`, `p2-gb-x-size-count`, `p2-dbg-x-postmortem`.

### Validation (2026-12-03)
- `npx tsc -p tsconfig.app.json --noEmit`: no errors. `npx vitest run src/content/content.test.ts`: 29 passed.
- `npm run validate:pyodide -- --phase 2`: 35 ok, 0 failed (starter fails, solution scores 1 on Pyodide 0.27.2, pandas 2.2.3, pydantic 2.10.5, polars 1.18.0, duckdb 1.1.2).
- `npx vite-node scripts/validate-content.ts --phase 2` (host `python3` 3.14.6 without pydantic/polars/duckdb): 32 ok, 0 failed, 3 skipped (the three new exercises that need those packages). Re-run with a throw-away venv (outside the repo) that had pydantic 2.14.4, polars 2.2.0, duckdb 2.0.1, pandas 3.1.2: 35 ok, 0 failed, 0 skipped, so the exercises also hold on much newer releases.
- Facts used in the new text were run, not remembered: Pydantic error types and `include_context`, the `gather`/`TaskGroup`/`timeout` behaviour, the pandas 2.2 vs 3.0.3 differences, `DictReader` ragged rows, `slots` memory. Links added (all HTTP 200): the Pydantic error, validator and config pages, `asyncio-sync`, the MDN conditional-requests page, Polars lazy API, DuckDB DB-API and CSV pages, `pdb`, the pytest failures page, the Python command-line page, `functools`, `heapq`, `collections`, `dataclasses`, `json`, pandas groupby and the pandas 3.0.0 release notes.

### Still open
- Not re-measured in a real browser: the Polars `scan_csv` slowness and the asyncio timing test were measured under Node. The timing assertion has a wide margin (0.8 s against about 0.3 s expected).

## Phase 7 follow-up (2026-12-03)

Closed the Phase 7 items above. Only Phase 7 files changed: `p7-modern-stack.ts`, `p7/augment.ts`, `p7/m2-l4-orchestrators.ts` (new), `p7/extra-deepen.ts` (new), `p7/m2-airflow.ts`, `p7/m5-cicd-iac.ts`.

### What changed
- **New lesson `p7-m2-l4-airflow-vs-orchestrators`** (about 2,500 words of teaching text). cron and systemd timers (and when no orchestrator is needed), Airflow 3.4.0, Dagster 1.13.x, Prefect 3.9.x, Kestra 2.1.0, Amazon MWAA, Google's managed Airflow (Cloud Composer being renamed "Managed Service for Apache Airflow"), Azure Data Factory / Fabric pipelines and the retired Workflow Orchestration Manager. Includes a decision flowchart, a constraints-then-scoring decision matrix, a migration-cost worked estimate (labelled as illustrative), and an honest job-market callout that tells the learner to tally 20 postings instead of trusting the lesson (no survey was fetched). Graded Python exercise `p7-ex-mini-scheduler-retries` (dependency order, per-task retries, `upstream_failed` skipping, validate before running). Six inline quiz questions (`p7-m2-l4-q1`..`q6`).
- **Exam**: 20 -> 24 questions (limit 15-25) plus the 2 existing exercises. New: `p7-exam-q21`, `q22` (orchestrator lesson), `q23`, `q24` (OpenLineage). The weakest item, `p7-exam-q20` (a MinIO RAM-footprint question that rested on an unverified figure and promoted the now-EOL community image), was replaced with a saved-plan Terraform question. `estimatedHours` 45 -> 48.
- **Module quizzes**: M2 +2 (`p7-m2-quiz-q12`, `q13`), M4 +2 (`p7-m4-quiz-q12`, `q13`). New inline questions: `p7-m2-l2-q5`, `q6`, `p7-m3-l1-q5`, `q6`, `p7-m4-l1-q5`, `q6`, `p7-m4-l3-q3`, `q4`, `p7-m5-l2-q4`, `q5`.
- **Deepened** (words before -> after): `p7-m4-l3-openlineage-lineage` 598 -> 1,288 (canonical naming, facets, parent runs, integrations, dark-dataset coverage, incident walk-through); `p7-m5-l2-terraform-iac` 946 -> 1,515 (S3 `use_lockfile`, drift and `-refresh-only`, `import` and `moved` blocks, saved plans, `terraform test`, OpenTofu); `p7-m4-l1-quality-gates-contracts` 956 -> 1,507 (relative checks that catch unit changes, `warn_if`/`error_if`, `store_failures`, stop vs quarantine, measuring alert quality); `p7-m2-l2-scheduling-assets-backfills` 960 -> 1,658 (trigger vs data-interval timetables, `interval=`, time zones and DST); `p7-m3-l1-elt-dbt-project-ref-source` 1,035 -> 1,496 (compile/show/ls/selection debugging loop).

### Stale or wrong facts found and fixed (all checked against official docs on 2026-12-03)
- **Airflow 3 schedule semantics (real error).** The lesson, its quiz and the module quiz said a bare `schedule="@daily"` run starts at the end of the interval with `logical_date` = interval start. The Airflow 3.4 docs say the default is `CronTriggerTimetable` (`[scheduler] create_cron_data_intervals = False`): the run starts at the tick and `logical_date` is the tick time, with a zero-width interval. Rewritten as "trigger vs data-interval timetables" with a comparison table; the TaskFlow sample now uses `CronDataIntervalTimetable`; quiz items `p7-m2-l2-q1` and `p7-m2-quiz-q7` rewritten; new default-timetable question `p7-m2-quiz-q13`.
- Terraform: "S3 bucket plus a lock table" replaced with `use_lockfile = true` (DynamoDB locking is deprecated per the S3 backend docs); AWS provider pin `~> 5.0` -> `~> 6.0` (registry shows 6.74.0; `s3_use_path_style`, `skip_credentials_validation` and `skip_requesting_account_id` still documented).
- Airflow install snippets: `3.0.1` -> `3.4.0` (Docker Hub tag `apache/airflow:3.4.0-python3.12` and the `constraints-3.4.0` file both exist).

### Open items closed
- "No Airflow-vs-orchestrator comparison lesson": closed (new lesson).
- "Phase exam not extended for `p7-m4-l3-openlineage-lineage`": closed (`q23`, `q24`, module `q12`, `q13`, lesson `q3`, `q4`).
- "P7 lessons below 1,200 words": closed. `lessonwords.ts 7 1200` lists no lesson; the smallest is `p7-m4-l2-observability-logging-alerting` at 1,228.

### Validation
- `npx tsc -p tsconfig.app.json --noEmit`: no errors in P7 files. `npx vitest run src/content/content.test.ts`: 29 passed.
- `npx vite-node scripts/validate-content.ts --phase 7`: 25 ok, 0 failed (7 SQL, 2 CLI, 16 Python), including the new exercise (starter fails, solution passes).
- 32 distinct URLs added or touched: all returned HTTP 200 (HEAD, GET fallback).

### Still open
- Product versions in the new lesson (Airflow 3.4.0, Dagster 1.13.x, Prefect 3.9.x, Kestra 2.1.0, MWAA 3.3.1) will go stale within weeks: re-check at the next stale-fact review (`TODO.md`). Dagster, Prefect and Kestra versions came from PyPI and the GitHub releases API plus each product's docs home page; the strengths/weaknesses are judgement and are labelled as such.
- The job-market paragraph is judgement, not data; replace it with a cited survey if one is later fetched.
- The Airflow 3 timetable sample code (`CronDataIntervalTimetable("0 0 * * *", timezone="UTC")`, `CronTriggerTimetable(..., interval=...)`) follows the 3.4 docs but is not executed against a live Airflow here.
- dbt docs now show a "v2" track alongside 1.x (Fusion/v2 status in `p7/extra-dbt.ts` still says Preview/Beta); not re-verified in this pass.
