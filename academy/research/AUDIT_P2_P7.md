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
| Airflow vs Dagster/Prefect/Step Functions comparison | missing | missing (not added) |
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
- The three new lessons are 600-900 words of teaching text, below the 1,500 target; P7 m4-l1 (958) and several P2 lessons (~1,000) remain under target. I shipped depth over padding but did not reach 1,500 everywhere.
- P7 has no Airflow-vs-orchestrator comparison lesson; P2 has no Polars/DuckDB exercises (browser cannot run them).
- Pydantic v2 and asyncio code cannot run in the Pyodide sandbox; those examples are read-only.
- Phase exams were not extended with questions for the new lessons.
