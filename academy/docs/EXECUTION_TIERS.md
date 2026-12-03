# Execution Tiers

Every lesson and project in Data Engineering Academy carries an `ExecutionTier` badge (`'browser' | 'local' | 'container' | 'cloud'` in `src/content/types.ts`). This lets you see at a glance whether an exercise runs directly in your browser or requires tools on your machine or a cloud sandbox.

---

## Tier Matrix

| Tier | Where It Runs | Setup Needed | Hardware Footprint (8 GB vs 16 GB) | Offline? | Cost | Isolation |
|---|---|---|---|---|---|---|
| **`browser`** | Browser Web Workers (WASM + pure TS) | None (just open the app) | Very light: one worker at a time; < 250 KB initial JS; ~10–30 MB cached Pyodide/PGlite | Yes (after first visit) | $0 | Full browser sandbox (no host disk, OS, or network access) |
| **`local`** | Your Mac or Linux OS (`uv`, Python 3.12, `psql`, `dbt`, Spark local, Airflow standalone) | One-time tool install ([`SETUP.md`](./SETUP.md)) | Light–Medium: DuckDB/dbt ~200 MB; Spark `local[2]` ~2 GB; Airflow standalone ~1–1.5 GB | Yes | $0 | Runs in your user account / Python `venv` |
| **`container`** | Local Docker / OrbStack / Colima (`kafka`, `redpanda`, `rustfs`, `localstack`, Compose stacks) | Docker Engine + Compose ([`SETUP.md`](./SETUP.md)) | Medium–Heavy: Kafka/Redpanda ~512 MB–1 GB; Airflow Compose ≥ 4 GB (use `standalone` on 8 GB) | Yes (after `docker pull`) | $0 | Containerized Linux namespaces; stop stacks when done |
| **`cloud`** | Real cloud sandboxes & free tiers (BigQuery Sandbox, AWS Free Tier, GCP) | Cloud account + billing alarms ([`SETUP.md`](./SETUP.md)) | Minimal local RAM (runs remotely) | No | Free sandbox / Free Tier (requires budget alerts & teardown) | Isolated in your cloud project/IAM account |

---

## Tier-by-Tier Guide

### 1. `browser` — Zero-Install Browser Sandboxes (Default)

Used by the majority of lessons (`Lesson.tier` defaults to `'browser'`), inline quizzes, timed phase exams, and browser-autograded projects:

- **SQL Engine (`src/engines/sql/`)**: Real PostgreSQL via PGlite (WASM) inside a Web Worker. Seeds the deterministic practice tables documented in [`DATASETS.md`](./DATASETS.md) (`ecommerce`, `banking`, `inventory`, `employees`, `analytics`, `sales`, `logistics`, or a blank DB for DDL) and supports `EXPLAIN` plans and `resultMatches` / `assert` grading.
- **Python Engine (`src/engines/python/`)**: Pyodide `v0.27.2` inside a Web Worker with virtual files (`/home/pyodide`), `pandas` / `numpy` support, hard `worker.terminate()` timeouts, and disabled browser network APIs.
- **CLI Engine (`src/engines/cli/`)**: Synchronous pure-TypeScript simulated Ubuntu POSIX shell with pipelines, redirection, `awk`/`sed`/`grep`/`find`, shell scripts, and an in-memory `git` repository.

**Which Academy features use `browser`:**
- All interactive `SqlExercise`, `PythonExercise`, and `CliExercise` coding blocks inside lessons and module assignments
- Timed phase exam coding exercises (`Phase.exam.exercises`)
- Projects that specify `autograde?: Exercise` in `src/content/types.ts`

---

### 2. `local` — Native Workstation Tools

Used when workloads need native OS files, multi-gigabyte streaming/batch files, native libraries unsupported in Pyodide (e.g., `duckdb`, `polars`, `pyarrow`, `pyspark`, `dbt-core`), or real local PostgreSQL 17 databases.

- **Tools**: Python 3.12 + `uv`, PostgreSQL 17 (`psql`), `dbt-core` + `dbt-duckdb` / `dbt-postgres`, Java 17 + PySpark (`local[2]`, `spark.driver.memory=2g`), OpenTofu/Terraform CLI, and `airflow standalone` (recommended on the 8 GB Linux laptop).
- **Which Academy features use `local`:**
  - Lessons marked `tier: 'local'` (e.g., `uv` workflows, local Python/Polars/DuckDB pipelines, dbt modeling, Spark local tuning)
  - Projects with `tier: 'local'` and downloadable `starterFiles` (`Project.starterFiles`), verified against `Project.testing`, `Project.expectedOutputs`, and `Project.rubric`

---

### 3. `container` — Docker & Local Cloud Emulation

Used when an architecture requires multi-service orchestration, persistent message brokers, or AWS-compatible APIs without incurring cloud spend.

- **Tools**: Docker Engine / OrbStack / Colima + Docker Compose running Apache Kafka 4.x (KRaft single-node, `KAFKA_HEAP_OPTS="-Xmx512m -Xms512m"`), Redpanda (`--mode=dev-container`), RustFS (the default local S3: API on `9000`, web console on `9001`, pinned `rustfs/rustfs:1.0.7`, about 30 MB RAM idle), LocalStack (only when a lesson needs IAM/SQS/Lambda/Glue/KMS emulation, port `4566`), and full Airflow 3 Compose stacks (recommended for 16 GB RAM).
- **Which Academy features use `container`:**
  - Streaming, lakehouse catalog, observability (OpenLineage/Marquez), and infrastructure lessons marked `tier: 'container'`
  - Capstone projects with `tier: 'container'` that ship `Dockerfile` / `docker-compose.yml` templates inside `Project.starterFiles`

---

### 4. `cloud` — Cloud Sandboxes & Free Tiers

Used for managed cloud data warehousing, IAM/KMS governance concepts, cloud storage tiers, and certification exam preparation.

- **Tools**: BigQuery Sandbox (free, no credit card: 10 GiB storage + 1 TiB/month queries), AWS Free Tier with a **USD 1.00 budget alarm**, and GCP projects with budget alerts (plus optional Terraform/OpenTofu deploys against real providers).
- **Which Academy features use `cloud`:**
  - Cloud & certification-prep lessons marked `tier: 'cloud'` (e.g., Phase 6 Cloud, Phase 9 Certifications)
  - Cloud capstone projects with `tier: 'cloud'` and certification tracks (`Credential` items in `src/content/credentials.ts`)

> **Rule of thumb:** Always prototype in **`browser`**, validate with real data in **`local`** or **`container`** (`RustFS` / `LocalStack`), and only touch **`cloud`** after enabling your budget alarms and reviewing the teardown checklist in [`SETUP.md`](./SETUP.md).
