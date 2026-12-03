# Data Engineering Academy — 2026 Curriculum Blueprint

> **Purpose:** Authoritative research-backed curriculum specification for **Data Engineering Academy** content writers (`academy/src/content/phases/p1-*.ts` … `p9-*.ts`, `projects/*.ts`, `credentials.ts`) and reviewers.
> **Target learners:** Career-switchers, CS graduates, and analysts progressing from zero-to-Junior Data Engineer and from Junior to Mid-Level Data Engineer.
> **Research date:** `2026-12-02` — all inline citations `[n]` correspond to [SOURCES.md](./SOURCES.md).
> **Contract alignment:** Maps cleanly to the fixed phase IDs and `ExecutionTier` values (`browser` | `local` | `container` | `cloud`) in [types.ts](../src/content/types.ts) and the 7 in-browser PostgreSQL datasets in [DATASETS.md](../docs/DATASETS.md).

---

## 1. Research Findings: What Junior & Mid-Level Data Engineers Need in 2026

### 1.1 Essential Technical Foundations

Across official IT/OS curricula (`LFCA`, `LFS101`, Cisco NetAcad), top university courses (UC Berkeley DATA C101, CMU 15-445, UW CSE 414), and foundational textbooks, four bedrock disciplines consistently separate durable engineers from tool-chasing script writers:

1. **SQL & Relational Database Theory (Non-Negotiable #1 Core):** SQL appears in **69%–80%** of data engineering job postings [18][19], and PostgreSQL remains the **#1 most-used database** globally (~56%–58% of developers) [20]. University curricula devote major weight to relational algebra, normalization (3NF/BCNF), query execution plans, B-Tree/hash indexing, and ACID/MVCC transactions because cloud warehouses and lakehouses inherit the exact same cost-based optimizer and I/O physics [15][16][17][26].
2. **Production Python & Software Engineering Hygiene:** Python appears in **70%–80%** of Data Engineer job postings [18][19] and ~58% of developers overall [20]. Both industry exams and hiring guides expect modular code, type safety, exception handling, automated unit tests (`pytest`), dependency management, and memory-safe streaming I/O rather than monolithic notebooks [6][11][12][22][27][31].
3. **POSIX CLI, Git, Networking & Data Representation:** Linux fundamentals, process/stream handling, shell scripting, Git branching/rebasing, HTTP/REST/TLS networking, and binary/columnar encodings (UTF-8, ISO-8601 timestamps, JSON, Parquet, Arrow) appear across Linux Foundation `LFCA`/`LFS101`, Cisco `Networking Basics`, IBM's certificate, and cloud certification security/networking domains [2][7][8][9][10][28][34][35].
4. **The Data Engineering Lifecycle & Data Modeling:** Reis & Housley's *Fundamentals of Data Engineering* frames the discipline around **5 lifecycle stages** (*Generation, Storage, Ingestion, Transformation, Serving*) supported by **6 cross-cutting undercurrents** (*Security, Data Management, DataOps, Data Architecture, Orchestration, Software Engineering*) [13]. Kimball dimensional modeling (grain, star schemas, conformed dimensions, SCD Types 1–2) remains a core test area across AWS DEA-C01, Microsoft DP-700, Databricks exams, university syllabi, and technical interviews [2][4][5][6][14][15][22].

### 1.2 Most-Used Tools & Architectural Shifts in 2026

| Technology / Category | Market Signal (2025–2026) | 2026 Architectural Reality | Sources |
|---|---|---|---|
| **SQL & PostgreSQL** | 69%–80% of DE postings; #1 DB (~56%–58% dev share) | PostgreSQL 18 (Sep 2025) & 19 (Nov 2026) active; standard SQL window functions, CTEs, `MERGE`, `JSONB`, and `EXPLAIN ANALYZE` transfer directly to warehouses. | [18][19][20][26] |
| **Python + Modern Tooling** | 70%–80% of DE postings | Python 3.13–3.15 active; `uv`, Pydantic v2, `pytest`, Polars (streaming engine), and DuckDB dominate local/single-node data engineering alongside Pandas. | [18][19][27][29][30][31][32][33] |
| **Cloud Platforms (AWS / GCP / Azure)** | 65%–75% combined (AWS leads) | Serverless/managed analytics dominate: AWS (S3, Glue, Athena, Redshift, EMR, Kinesis/MSK, IAM), GCP (GCS, BigQuery, Dataflow, Pub/Sub, Dataproc), Azure/Microsoft Fabric (OneLake, Lakehouse, Eventhouse, Data Factory). | [1][2][3][4][18][19] |
| **Apache Spark (4.x)** | 35%–40% (~38.7%) of DE postings | Spark 4.0/4.1 requires JDK 17/21, enables **ANSI SQL mode by default**, matures **Spark Connect** (gRPC), ships GA `VARIANT` type, Spark Declarative Pipelines (SDP), and Structured Streaming Real-Time Mode. | [18][19][36] |
| **Cloud Warehouses & Lakehouses** | Snowflake ~29%–35%; strong Databricks & BigQuery demand | Storage and compute are decoupled; open table formats (**Apache Iceberg v2/v3 + REST Catalog** and **Delta Lake Liquid Clustering + UniForm**) are baseline enterprise standards. | [5][6][18][19][39][40][64][65] |
| **dbt (Analytics Engineering)** | 25%–35% of DE postings | Default transformation, modular SQL DAG, testing, snapshot (SCD2), and documentation layer over cloud warehouses and local DuckDB/Postgres. | [18][19][41][42] |
| **Apache Airflow (3.x)** | 25%–30% of DE postings; 5,800+ survey practitioners | **Airflow 3.x** shifts to **Assets** (replacing Datasets) and TaskFlow API; 26% already run Airflow 3 in production and 84% plan migration; 32% run GenAI/MLOps workloads on Airflow (62%–83% in enterprise cohorts). | [18][19][21][43] |
| **Apache Kafka (4.0 KRaft)** | Primary event backbone where streaming is justified | **Kafka 4.0 completely removed ZooKeeper**; KRaft consensus is mandatory (3.9 was the final bridge release). Teams increasingly scope streaming strictly to latency-sensitive or CDC/AI use cases. | [37] |
| **Containers, IaC & DataOps** | Standard across cloud & platform exams | Docker, CI/CD (GitHub Actions), Terraform/OpenTofu, data contracts, automated quality checks (dbt tests, Soda Core, Great Expectations), and **OpenLineage** have moved from "nice-to-have" to tested exam domains (e.g., Databricks Associate added a dedicated 10% CI/CD domain). | [4][5][6][44][45][46][47][48][49][50] |

### 1.3 Junior Data Engineer Expectations

Synthesizing associate certification blueprints (AWS DEA-C01, Databricks Associate, DP-700, IBM DE) and hiring benchmarks [2][4][5][7][18][22]:
- **Execute well-scoped tickets reliably:** Write clean, idiomatic SQL (joins, CTEs, window functions, NULL/duplicate handling) and maintainable Python (API extraction, CSV/JSON/Parquet I/O, exception handling, unit tests) [22][24].
- **Operate within an existing Modern Data Stack:** Build and test staging/mart models in dbt, author simple TaskFlow/Asset DAGs in Airflow, containerize scripts with Docker, and navigate Git pull requests without breaking main [5][28][41][43][44].
- **Understand data correctness basics:** Declare table grain, implement basic SCD Type 1/2 logic, write idempotent batch loads, and add schema/freshness/uniqueness checks [4][14][22].
- **Work comfortably in one primary cloud:** Read/write object storage (S3 or GCS), respect least-privilege IAM roles, run serverless queries (Athena or BigQuery), and avoid naive scan-cost mistakes [2][3][51][52][57].

### 1.4 Differentiators for Mid-Level & Experienced Engineers

Comparing associate vs. professional blueprints (Databricks Professional, GCP PDE, CMU 15-445, system design guides) [3][6][13][16][23]:
- **Anticipating failure modes before writing code:** Designing for idempotency, safe backfills, late-arriving/out-of-order events, dead-letter queues, schema evolution, and replayability rather than fixing outages reactively [2][6][13][23].
- **Internals-driven performance tuning:** Diagnosing PostgreSQL `EXPLAIN (ANALYZE, BUFFERS)` regressions, Spark shuffle skew/spill/OOMs via Catalyst & AQE, Parquet small-file problems, and Iceberg/Delta compaction or Liquid Clustering [6][15][16][36][39][40].
- **Cost & Governance Ownership (FinOps + Security):** Partitioning/clustering for query scan reduction (BigQuery bytes/slots, Athena scans, Snowflake credits, Spark serverless sizing), RBAC/ABAC, row-level security, dynamic PII masking, KMS encryption, and GDPR/CCPA erasure in immutable lakehouses [2][3][4][6][57][64].
- **Right-sizing & Trade-off Defense:** Choosing single-node tools (DuckDB/Polars) for sub-terabyte workloads instead of spinning up gratuitous Spark/Kafka clusters, and articulating latency, cost, consistency, and operational trade-offs clearly [13][23][32][33].
- **DataOps & AI-Readiness:** Production CI/CD (slim CI, Terraform/DABs), end-to-end lineage (OpenLineage), data contracts, and clean feature/unstructured pipelines feeding ML or RAG applications [5][6][18][21][50].

### 1.5 Common Interview Topics

Hiring benchmarks and interview repositories converge on **5 recurring rounds** [18][22][23][24][25]:
1. **Live SQL (Universal Gatekeeper):** Multi-table joins with `NULL`/fan-out traps, CTEs, window functions (`ROW_NUMBER`, `DENSE_RANK`, `LAG`/`LEAD`, rolling frames), top-N-per-group, deduplication, cohort retention, sessionization, and gaps-and-islands — plus `EXPLAIN` plan diagnosis at mid/senior level [22][24][25].
2. **Python Data Wrangling & Engineering:** Parsing nested JSON/CSV streams under memory limits, REST API pagination/retry logic, hash-map/set aggregations, clean error handling, and unit testing — usually practical data manipulation rather than esoteric competitive-programming graph tricks [22][25].
3. **Dimensional Data Modeling Whiteboard:** Translating an ambiguous product prompt (e.g., ride-share, e-commerce, subscription SaaS) into fact/dimension tables, explicitly stating grain, handling many-to-many bridges, late facts, and SCD Type 2 history [14][22][25].
4. **Data Pipeline & System Design (Mid-Level+):** Designing end-to-end batch or streaming pipelines from source CDC/API to warehouse/lakehouse, covering back-of-the-envelope capacity math, idempotency, backfills, schema evolution, quality gates, monitoring, and explicit tool trade-offs [13][23][25].
5. **Systems Internals & Behavioral Defense:** Explaining *why* things work (B-Tree vs. columnar Parquet, MVCC, Spark wide vs. narrow stages, Kafka partitions/consumer groups, Iceberg snapshots) and walking through STAR stories about production incidents, data bugs, and ambiguous stakeholder requirements [16][22][23].

### 1.6 Practical Portfolio & Project Expectations

Interview guides and academic capstones consistently note that generic single-script tutorials (e.g., pulling weather JSON into a local CSV) fail hiring review [15][22][23]:
- **Junior-Ready Portfolio Standard:** An automated, reproducible ELT pipeline ingesting realistic messy data into object storage or PostgreSQL/DuckDB, transformed via **dbt** (staging → intermediate → Kimball marts with SCD2 & data tests), orchestrated with **Airflow 3** (or equivalent), containerized in Docker, and backed by CI checks + a clear README stating table grain and architecture diagrams [7][22][41][43].
- **Mid-Level Differentiating Portfolio Standard:** Adds distributed or streaming realism — e.g., CDC/event stream (Kafka KRaft/Redpanda) + Lakehouse table format (Iceberg/Delta) + PySpark transformations + Infrastructure as Code (Terraform/OpenTofu targeting LocalStack or free-tier cloud) + OpenLineage/Soda quality gates + documented failure recovery, backfill procedure, and cost/benchmark numbers [2][6][23][39][45][48][50].

### 1.7 Research Verification & Honesty Notes

- **Verified via live web search (`2026-12-02`):** Exam domain structures and weights for AWS DEA-C01 [2], GCP PDE [3], Microsoft DP-700 [4], Databricks Associate [5], LFCA [8], official doc URLs and major 2025/2026 releases (PostgreSQL 18/19 [26], Python 3.13–3.15 [27], Spark 4.0/4.1 [36], Kafka 4.0 KRaft [37], Airflow 3.x [43], Iceberg v3/REST [39], LocalStack 2026 Hobby auth token [67], MinIO community image EOL [68]).
- **Could not be verified line-by-line (explicitly flagged):**
  - Raw binary exam PDFs (AWS DEA-C01 PDF [2]) and LMS-gated course internals (IBM Coursera labs [7], Cisco NetAcad LMS [10][11][12], Interview Query paywalled problems [25]) could not be downloaded verbatim inside the sandbox; syllabus structures and task statements were verified via official pages and indexed extracts.
  - Databricks Certified Data Engineer Professional [6] underwent a 2025/2026 blueprint refresh adding Lakeflow/DABs; indexed sources showed 1–3 percentage-point variance on several domain weights, so ranges are reported transparently in Section 3.
  - Aggregated job-board percentages [18][19] fluctuate continuously by geography and sampling window; they are cited as directional ranges (e.g., 69%–80%) rather than false precision.

---

## 2. Recommended 9-Phase Curriculum Architecture

### 2.1 Architectural Strategy & Reordering Recommendations

The application contract (`academy/src/content/index.ts`) defines **9 fixed phase slots** (`p1-foundations` through `p9-career`). Content workers MUST keep these exact file names and phase IDs so parallel work integrates cleanly.

However, our 2026 research surfaced **four important pedagogical improvements** over a naive linear progression from Big Data → Cloud → Modern Stack:

1. **Make Phase 3 (`p3-sql-databases`) the deepest, highest-hour phase (~95 hrs, 5 modules, 26 lessons):** SQL is the #1 hiring gatekeeper [18][24], PostgreSQL is the #1 database [20], and our app runs **real PostgreSQL (PGlite)** directly in the browser with 7 rich datasets (`ecommerce`, `banking`, `inventory`, `employees`, `analytics`, `sales`, `logistics`) plus a blank DB [DATASETS.md](../docs/DATASETS.md). Every learner gets zero-setup, deep mastery here.
2. **Bridge Single-Node Columnar Analytics (Parquet + DuckDB/Polars) inside Phase 4 (`p4-de-fundamentals`) BEFORE Phase 5 (`p5-big-data`):** Single-node engines handle sub-terabyte workloads with a fraction of the complexity [32][33]. Teaching Parquet layout, file sizing, and DuckDB analytical SQL in Phase 4 eliminates the cliff into distributed Spark in Phase 5.
3. **Publish a Recommended "Junior Fast-Track" Study Order alongside Linear Order:** Job-market data shows junior roles test `dbt`, `Docker`, and `Airflow` far more immediately than multi-node Kafka/Spark clusters [18][21]. Within the fixed 9-phase catalog:
   - **Recommended Junior Fast-Track Study Order:** `Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 7 (Modules 7.1 dbt, 7.2 Airflow, 7.3 Docker) → Phase 6 (Modules 6.1–6.2 AWS or 6.3 GCP) → Phase 5 (Spark & Kafka) → Phase 7 (Modules 7.4 IaC/CI-CD, 7.5 Quality/Observability) → Phase 8 → Phase 9`.
   - **Systems-First Linear Order:** `Phase 1 → Phase 2 → … → Phase 9` (works cleanly because Phase 5 includes lightweight local alternatives and explicit prerequisite links to Docker basics).
4. **Update 2026 Tooling Baselines Everywhere:** Teach **Kafka 4.0 KRaft only** (zero ZooKeeper) [37], **Airflow 3.x Assets + TaskFlow** [43], **Spark 4.x** (JDK 17/21, ANSI SQL default, Spark Connect) [36], **Iceberg v2/v3 + REST Catalog** and **Delta Liquid Clustering / UniForm** [39][40], and **Garage/RustFS + LocalStack Hobby** in place of discontinued community MinIO Docker images [67][68][69][70].

### 2.2 Master Phase Summary

| Phase | File / ID | Focus | Modules | Lessons | Est. Hours | Primary Execution Tiers |
|---:|---|---|---:|---:|---:|---|
| 1 | `p1-foundations` | CS, POSIX CLI, Git & Networking | 4 | 17 | 48 | `browser` (CLI), `local` |
| 2 | `p2-python` | Production Python for Data Engineering | 4 | 19 | 60 | `browser` (Pyodide), `local` |
| 3 | `p3-sql-databases` | **Databases & Advanced Analytical SQL (Deepest)** | 5 | 26 | 95 | `browser` (PGlite — all 7 datasets + blank), `local` |
| 4 | `p4-de-fundamentals` | DE Lifecycle, Dimensional Modeling & Local ELT | 4 | 18 | 55 | `browser` (PGlite/Pyodide), `local` |
| 5 | `p5-big-data` | Distributed Processing & Streaming (Spark 4 & Kafka 4) | 4 | 19 | 70 | `browser` (concept/SQL), `local`, `container` |
| 6 | `p6-cloud` | Cloud DE (AWS & GCP Practical + Fabric/Snowflake Map) | 4 | 19 | 60 | `browser`, `container` (LocalStack), `cloud` |
| 7 | `p7-modern-stack` | Modern Stack (dbt, Airflow 3, Docker, IaC, Quality) | 5 | 22 | 70 | `browser`, `local`, `container` |
| 8 | `p8-advanced` | Lakehouse, Production Streaming, Governance, FinOps & Design | 4 | 19 | 60 | `browser`, `local`, `container` |
| 9 | `p9-career` | Portfolio Capstones, Interviews & Certifications | 3 | 13 | 45 | `browser`, `local`, `container`, `cloud` |
| **Total** | **9 Phases** | **Zero-to-Mid-Level Data Engineering** | **37** | **172** | **563 hrs** | **Full browser core + 8 GB-safe local/container path** |

> **Pacing guide:** At 12–15 hrs/week, the full 9-phase curriculum takes **~9–11 months**. The Junior Fast-Track subset (~330 hrs) takes **~5–6 months**.

---

### Phase 1 (`p1-foundations`): CS, Linux, Networking & Git Foundations

- **Tagline:** Master the terminal, version control, networking mental models, and binary data formats every pipeline relies on.
- **Prerequisites:** Basic computer literacy; no prior coding or database experience required.
- **Estimated study hours:** **48 hours** (40 hrs modules + 4 hrs phase exam + 4 hrs mini-project).
- **Vault source alignment:** `02 - Foundations` (LNX-01–06, GIT-01–04).
- **Learning outcomes:**
  1. Navigate POSIX filesystems, manage permissions/processes, and compose streaming text pipelines using pipes and redirection [8][9].
  2. Collaborate cleanly using Git branches, rebases, conflict resolution, and Conventional Commits [8][28].
  3. Diagnose HTTP API calls, DNS/TLS/port issues, and CIDR/firewall rules that govern cloud data connectivity [2][10].
  4. Choose appropriate text/binary serialization formats and compression codecs based on CPU, memory, and storage trade-offs [34][35].

#### `p1-m1-systems-cli` — POSIX Shell, Filesystems & Text Streams *(12 hrs)*
- **Lessons:**
  1. *Filesystem Hierarchy, Paths & Permissions* — Navigate directories, inspect file metadata, and manage POSIX `rwx`/`chmod` permissions.
  2. *Standard Streams, Pipes & Redirection* — Chain `stdin`, `stdout`, `stderr`, exit codes, and `|` / `>` / `2>&1` for composable data filtering.
  3. *Text Wrangling Toolkit (`grep`, `cut`, `sort`, `uniq`, `wc`, `head`, `tail`)* — Inspect and summarize messy log and CSV files without loading them into RAM.
  4. *Environment Variables, Processes & Shell Startup* — Manage `PATH`, secrets-via-env hygiene, background jobs, and process inspection (`ps`, `lsof`/`ss`).
  5. *Defensive Shell Scripting & macOS vs. Linux Portability* — Write safe scripts (`set -euo pipefail`) while handling BSD vs. GNU flag differences (`sed`, `date`).
- **Official docs to cite:** Linux Foundation LFS101 [9], LFCA [8].
- **Execution tiers:** Lessons 1–4 `browser` (Academy simulated CLI shell: `ls`, `cd`, `chmod`, `grep`, `cut`, `sort`, `uniq`, pipes, redirection); Lesson 5 `browser` + `local` (verify real Bash/Zsh on macOS & Linux).

#### `p1-m2-git-workflow` — Git Internals, Branching & Collaborative Workflows *(10 hrs)*
- **Lessons:**
  1. *The Git Object Model (Blobs, Trees, Commits)* — Understand working tree, staging index, and immutable commit DAGs.
  2. *Branching, Fast-Forward Merges & Safe Rebasing* — Keep feature branches clean and understand when to merge vs. rebase.
  3. *Resolving Merge Conflicts & Safe Recovery* — Resolve competing diffs methodically and recover mistakes with `git reflog`, `restore`, and `revert`.
  4. *Pull Requests, `.gitignore` & Secrets Hygiene* — Structure atomic commits, exclude data artifacts/credentials, and review diffs like a teammate.
- **Official docs to cite:** Git Official Documentation [28], LFCA DevOps domain [8].
- **Execution tiers:** Lessons 1–3 `browser` (simulated git in CLI engine); Lesson 4 `local` (real repo + GitHub PR practice).

#### `p1-m3-networking-http` — Networking Basics, HTTP/REST & Cloud Connectivity *(10 hrs)*
- **Lessons:**
  1. *OSI/TCP-IP Mental Model, DNS & IPv4/CIDR* — Trace how packets route across private subnets (`10.0.0.0/16`), DNS resolvers, and TCP handshakes.
  2. *Ports, TLS/HTTPS, SSH & Firewalls* — Understand why database connections (`5432`), SSH tunnels, certificates, and security groups fail—and how to debug them.
  3. *HTTP/REST Anatomy for Data Ingestion* — Interpret HTTP methods, status classes (`2xx`/`4xx`/`5xx`), headers, query parameters, and auth (Bearer/OAuth2/API keys).
  4. *API Pagination, Rate Limits & Webhooks* — Handle cursor/offset pagination, `429 Retry-After` backoff, and push vs. pull ingestion semantics.
- **Official docs to cite:** Cisco Networking Basics [10], AWS DEA-C01 Task 1.1 & 4.1 [2].
- **Execution tiers:** Lessons 1–3 `browser` (interactive quizzes + CLI curl-log analysis); Lesson 4 `browser` (Pyodide mock HTTP parsing) + `local`.

#### `p1-m4-cs-data-formats` — Hardware Physics, Encodings & Serialization Formats *(8 hrs)*
- **Lessons:**
  1. *Memory Hierarchy & Latency Numbers Every DE Should Know* — Compare CPU cache, RAM, SSD, and network object-store latencies to build cost intuition.
  2. *Character Encodings, Timezones & Numeric Precision* — Eliminate classic pipeline bugs: UTF-8 mojibake, naive vs. UTC `ISO-8601` timestamps, and IEEE-754 float vs. `DECIMAL`.
  3. *Row vs. Columnar Data Formats* — Compare CSV, JSON/NDJSON, Avro (row), Parquet (columnar), and Arrow (in-memory columnar) across read/write workloads.
  4. *Compression Codecs & Checksums* — Choose between `gzip`, `snappy`, and `zstd` by splittability, compression ratio, and CPU speed; verify payload integrity with SHA-256.
- **Official docs to cite:** Apache Parquet Docs [34], Apache Arrow Docs [35], CMU 15-445 [16].
- **Execution tiers:** Lessons 1–4 `browser` (Pyodide encoding/size benchmarks + quizzes).

---

### Phase 2 (`p2-python`): Production Python for Data Engineering

- **Tagline:** Move from ad-hoc scripts to typed, tested, memory-safe Python data pipelines.
- **Prerequisites:** Phase 1 (`p1-foundations`).
- **Estimated study hours:** **60 hours** (50 hrs modules + 4 hrs phase exam + 6 hrs ETL mini-project).
- **Vault source alignment:** `03 - Python` (PY-01–14), `20 - Interview Preparation/Python Data Wrangling Coding Bank.md`.
- **Learning outcomes:**
  1. Write clean, typed Python 3.13+ using generators, context managers, and appropriate standard-library data structures [11][12][27].
  2. Build resilient file and REST API extractors with schema validation (Pydantic v2), structured logging, and exponential backoff [22][30].
  3. Process medium-to-large tabular data efficiently using Pandas, Polars (lazy/streaming), and DuckDB without exhausting 8 GB RAM [32][33].
  4. Verify pipeline code automatically with `pytest`, linting/typing (`ruff`/`mypy`), and appropriate concurrency primitives [27][31].

#### `p2-m1-core-python` — Core Python, Data Structures & Memory-Safe Iteration *(14 hrs)*
- **Lessons:**
  1. *Core Data Structures & Complexity for Data Work* — Pick `list`, `dict`, `set`, `tuple`, and `collections` (`Counter`, `defaultdict`) for O(1) lookups and deduplication.
  2. *Functions, Type Hints, Closures & Decorators* — Annotate signatures cleanly (`typing`, `Protocol`), build retry/timing decorators, and avoid mutable default traps.
  3. *Iterators, Generators & Streaming Large Files* — Process gigabyte CSV/NDJSON files lazily in O(1) memory using `yield` and `itertools`.
  4. *Context Managers & Defensive Exception Handling* — Manage file/DB resources safely (`with`), design domain exceptions, and distinguish retryable vs. fatal errors.
  5. *Modules, Packages & Modern Dependency Management (`uv`)* — Structure `src/` packages, lock reproducible environments with `uv` + `pyproject.toml`.
- **Official docs to cite:** Python.org Tutorial [27], Cisco Python Essentials 1 & 2 [11][12], uv Docs [29].
- **Execution tiers:** Lessons 1–4 `browser` (Pyodide engine with virtual files); Lesson 5 `local` (`uv init` / `uv sync`).

#### `p2-m2-io-apis-validation` — File I/O, APIs & Schema Contracts *(14 hrs)*
- **Lessons:**
  1. *Structured File I/O (`pathlib`, `csv`, `json`, NDJSON)* — Read, normalize, and safely write malformed CSVs, nested JSON payloads, and line-delimited JSON.
  2. *Production REST API Ingestion* — Implement pagination, timeouts, exponential backoff with jitter, and checkpointed incremental extraction.
  3. *Runtime Schema Validation with Pydantic v2* — Enforce strict input contracts, type coercion rules, custom validators, and dead-letter quarantine of bad rows.
  4. *Structured Logging & Configuration Hygiene* — Replace `print()` with structured JSON logging and environment-driven settings (`pydantic-settings`).
  5. *Composable CLI Pipelines (`argparse`)* — Expose date-windowed, backfill-friendly Python scripts with clean exit codes and dry-run flags.
- **Official docs to cite:** Python.org Tutorial [27], Pydantic v2 Docs [30], AWS DEA-C01 Task 1.1 [2].
- **Execution tiers:** Lessons 1, 3 (dataclasses/validation logic), 4, 5 `browser` (Pyodide); Lesson 2 (live HTTP + Pydantic v2) `local`.

#### `p2-m3-dataframes-polars` — Tabular Processing: Pandas, Polars & DuckDB *(12 hrs)*
- **Lessons:**
  1. *Apache Arrow & Vectorized Columnar Execution* — Understand why vectorized C/Rust operations crush Python `for` loops by 50–100×.
  2. *Pandas Essentials & Common Memory Pitfalls* — Vectorized transforms, `merge`/`groupby`, dtype optimization (`category`, nullable ints), and avoiding `SettingWithCopy` / `iterrows`.
  3. *Polars Expressions & Lazy Query Optimization* — Compose parallel Rust expressions, inspect `.explain()`, and leverage predicate/projection pushdown.
  4. *Out-of-Core Processing: Polars Streaming & DuckDB Python* — Process larger-than-RAM Parquet datasets using `collect(engine="streaming")`, `sink_parquet()`, and DuckDB SQL integration.
  5. *Tool Selection Matrix: Stdlib vs. Pandas vs. Polars vs. DuckDB vs. Spark* — Choose the lightest tool that meets volume and team constraints.
- **Official docs to cite:** Apache Arrow Docs [35], Polars User Guide [33], DuckDB Docs [32].
- **Execution tiers:** Lessons 1–2 `browser` (Pyodide with lightweight `pandas` / stdlib); Lessons 3–5 `local` (Polars + DuckDB on local Parquet; Pyodide conceptual quizzes in browser).

#### `p2-m4-testing-concurrency` — Testing, Code Quality & Concurrency *(10 hrs)*
- **Lessons:**
  1. *Unit & Data Transformation Testing with `pytest`* — Write isolated tests using fixtures, `@pytest.mark.parametrize`, `tmp_path`, and golden-file assertions.
  2. *Mocking External APIs & Databases* — Decouple ingestion logic from live network calls using dependency injection and test doubles.
  3. *Static Analysis & Automated Formatting* — Catch bugs before runtime with `ruff` (lint/format) and `mypy`/`pyright` strict checks.
  4. *Concurrency for Data Engineers (`threading`, `asyncio`, `multiprocessing`)* — Match I/O-bound API scraping (`asyncio`/threads) vs. CPU-bound parsing (`multiprocessing`) while respecting Python's GIL context.
- **Official docs to cite:** pytest Docs [31], Python.org Docs [27], Databricks Professional Debugging/Code [6].
- **Execution tiers:** Lessons 1–2 `browser` (Pyodide test harnesses) + `local`; Lessons 3–4 `local`.

---

### Phase 3 (`p3-sql-databases`): Relational Databases & Advanced Analytical SQL *(Most Comprehensive)*

- **Tagline:** Build elite PostgreSQL mastery — from relational design and window functions to storage internals, execution plans, and MVCC concurrency.
- **Prerequisites:** Phase 1 (`p1-foundations`); Phase 2 helpful for application integration.
- **Estimated study hours:** **95 hours** (80 hrs modules + 6 hrs timed SQL exam + 9 hrs SQL analytics & schema tuning project).
- **Vault source alignment:** `04 - SQL` (SQL-01–14), `05 - Databases` (DB-01–06), `20 - Interview Preparation/50 High-Frequency SQL Drills.md`.
- **Contract datasets used:** ALL 7 PGlite datasets (`ecommerce`, `banking`, `inventory`, `employees`, `analytics`, `sales`, `logistics`) + blank DB [DATASETS.md](../docs/DATASETS.md).
- **Learning outcomes:**
  1. Design normalized relational schemas with integrity constraints, keys, and clean data types [15][17][26].
  2. Solve senior-level analytical SQL problems (recursive hierarchies, funnels, retention cohorts, moving frames, gaps-and-islands) fluently under time pressure [18][24][25].
  3. Query semi-structured `JSONB`, perform idempotent upserts (`ON CONFLICT` / `MERGE`), and manage safe schema migrations [26].
  4. Diagnose slow SQL queries using PostgreSQL `EXPLAIN (ANALYZE, BUFFERS)`, indexing strategies, join algorithms, and partitioning [15][16][26].
  5. Reason rigorously about WAL, MVCC isolation levels, locking/deadlocks, OLTP vs. OLAP layouts, and NoSQL trade-offs [16][17][26].

#### `p3-m1-relational-sql-core` — Relational Model, DDL/DML & Core Querying *(16 hrs)*
- **Lessons:**
  1. *Relational Tables, Constraints & DDL Design* — Create normalized tables with primary/foreign keys, `NOT NULL`, `UNIQUE`, `CHECK`, and proper numeric/temporal types *(blank DB)*.
  2. *Filtering, Sorting & Three-Valued `NULL` Logic* — Master `WHERE`, `IS DISTINCT FROM`, `COALESCE`, `NULLIF`, and avoid classic `NOT IN (NULL)` traps *(`ecommerce`)*.
  3. *Multi-Table Joins, Fan-Out Traps & Anti-Joins* — Combine `INNER`, `LEFT`, `FULL`, `CROSS`, and `LEFT JOIN ... IS NULL` / `NOT EXISTS` without silently duplicating metrics *(`ecommerce`, `inventory`)*.
  4. *Aggregations, `HAVING`, `FILTER` & Grouping Sets* — Build multi-grain summaries using `GROUP BY`, `HAVING`, `COUNT(*) FILTER (...)`, `ROLLUP`, and `CUBE` *(`sales`, `ecommerce`)*.
  5. *Conditional Logic, String Cleaning & Temporal Math* — Normalize mixed-case text, bucket metrics with `CASE`, and compute SLA lateness across `timestamptz` intervals *(`logistics`)*.
- **Official docs to cite:** PostgreSQL Tutorial & SQL Language [26], UW CSE 414 [17].
- **Execution tiers:** All 5 lessons `browser` (PGlite SQL engine).

#### `p3-m2-ctes-windows` — CTEs, Subqueries & Analytical Window Functions *(20 hrs)*
- **Lessons:**
  1. *Scalar, Correlated Subqueries & `LATERAL` Joins* — Contrast `IN` vs. `EXISTS`, correlated lookups, and `CROSS JOIN LATERAL` top-K lookups *(`ecommerce`, `sales`)*.
  2. *Composable CTEs & Recursive Org/Graph Queries* — Structure multi-step pipelines with `WITH` and traverse 4+ management levels using `WITH RECURSIVE` *(`employees`)*.
  3. *Window Functions & Frame Clauses (`ROWS`, `RANGE`, `GROUPS`)* — Understand why default `RANGE` frames surprise engineers on duplicate timestamps and control frames precisely *(`banking`)*.
  4. *Ranking, Top-N per Group & Deterministic Deduplication* — Apply `ROW_NUMBER`, `RANK`, `DENSE_RANK`, and `NTILE` to eliminate late/duplicate rows cleanly *(`ecommerce`, `employees`)*.
  5. *`LAG`, `LEAD`, Sessionization & Conversion Funnels* — Compute step-to-step funnel drop-offs, inter-event gaps, and user sessions from raw clickstreams *(`analytics`)*.
  6. *Running Totals, Rolling Windows, Cohorts & Gaps-and-Islands* — Solve high-frequency interview patterns: running account balances, 7-day rolling averages, retention cohorts, and consecutive streaks *(`banking`, `sales`, `analytics`)*.
- **Official docs to cite:** PostgreSQL Window Functions & `WITH` Queries [26], Start Data Engineering SQL Guide [24], UC Berkeley DATA C101 [15].
- **Execution tiers:** All 6 lessons `browser` (PGlite SQL engine).

#### `p3-m3-semi-structured-dml` — JSONB, Set Operations & Idempotent Data Mutations *(12 hrs)*
- **Lessons:**
  1. *Querying & Unnesting `JSONB` Payloads* — Extract nested keys (`->`, `->>`, `#>>`), expand arrays (`jsonb_array_elements`), and filter structured attributes inside event logs *(`analytics`)*.
  2. *Set Operations & Conditional Pivoting* — Reconcile datasets with `UNION [ALL]`, `INTERSECT`, `EXCEPT`, and pivot metrics cleanly without fragile dynamic SQL *(`sales`, `inventory`)*.
  3. *Idempotent Writes: `INSERT ... ON CONFLICT` & `MERGE`* — Build re-runnable incremental loaders that safely insert, update, or ignore existing records *(`inventory`, `ecommerce`)*.
  4. *Views, Materialized Views & Zero-Downtime Schema Migrations* — Contrast logical views vs. materialized views and apply expand/contract column changes safely *(blank DB / `ecommerce`)*.
- **Official docs to cite:** PostgreSQL JSON Types, `INSERT`, `MERGE` & Views [26], UC Berkeley DATA C101 [15].
- **Execution tiers:** All 4 lessons `browser` (PGlite SQL engine).

#### `p3-m4-storage-internals` — Storage Internals, Indexing & Query Optimization *(18 hrs)*
- **Lessons:**
  1. *Inside PostgreSQL Storage: Pages, Heap Tuples, TOAST & Buffer Pool* — Visualize 8 KB pages, sequential I/O vs. random I/O, and shared buffers.
  2. *Index Structures: B-Tree, Composite Keys, Covering, GIN & BRIN* — Choose indexes by selectivity, leftmost-prefix rule, partial indexes, and write amplification costs.
  3. *Reading `EXPLAIN (ANALYZE, BUFFERS)` Like a Systems Engineer* — Interpret scan nodes (`Seq Scan`, `Index Scan`, `Index Only Scan`, `Bitmap Heap Scan`), estimated vs. actual rows, and buffer hits/reads.
  4. *Join Algorithms & Cost-Based Optimization* — Understand Nested Loop, Hash Join, and Merge Join memory/sort trade-offs and why stale `ANALYZE` statistics derail plans.
  5. *Table Partitioning, `VACUUM`, Bloat & Maintenance* — Use declarative range/list partitioning for partition pruning and understand autovacuum/dead-tuple management.
  6. *End-to-End SQL Optimization Lab* — Rewrite non-SARGable predicates, eliminate redundant sorts/scans, and prove speedups with `EXPLAIN` *(`ecommerce`, `analytics`, `banking`)*.
- **Official docs to cite:** PostgreSQL Internals, Indexes & `EXPLAIN` [26], CMU 15-445 [16], UC Berkeley DATA C101 [15].
- **Execution tiers:** Lessons 1–4, 6 `browser` (PGlite supports real `CREATE INDEX` and `EXPLAIN ANALYZE`!); Lesson 5 `browser` (declarative partitioning in PGlite) + `local` (inspecting disk bloat/autovacuum on local Postgres).

#### `p3-m5-transactions-nosql` — ACID, Concurrency (MVCC) & NoSQL Trade-offs *(14 hrs)*
- **Lessons:**
  1. *ACID Guarantees & Write-Ahead Logging (WAL)* — Trace how WAL enables crash recovery, point-in-time recovery, and logical replication/CDC.
  2. *MVCC & Transaction Isolation Levels* — Understand snapshot visibility (`xmin`/`xmax`) and contrast `READ COMMITTED`, `REPEATABLE READ`, and `SERIALIZABLE`.
  3. *Concurrency Anomalies, Locks & Deadlocks* — Recognize lost updates, phantom reads, write skew, row vs. table locks, and `SELECT ... FOR UPDATE`.
  4. *OLTP Row-Stores vs. OLAP Column-Stores* — Connect physical row vs. column layout to transactional throughput vs. analytical scan compression.
  5. *NoSQL Data Models & CAP/PACELC Trade-offs* — Evaluate document (MongoDB/Firestore), key-value (DynamoDB/Redis), wide-column (Cassandra/Bigtable), and graph stores against relational PostgreSQL.
- **Official docs to cite:** PostgreSQL Concurrency Control [26], CMU 15-445 [16], UW CSE 414 [17], IBM DE NoSQL module [7].
- **Execution tiers:** Lessons 1–3 `browser` (PGlite transactions + scenario quizzes); Lessons 4–5 `browser` (design quizzes) + optional `local`.

---

### Phase 4 (`p4-de-fundamentals`): Data Engineering Fundamentals & Analytical Modeling

- **Tagline:** Design trustworthy analytical schemas, idempotent ingestion patterns, and fast local Parquet/DuckDB pipelines before touching distributed clusters.
- **Prerequisites:** Phase 2 (`p2-python`), Phase 3 (`p3-sql-databases`).
- **Estimated study hours:** **55 hours** (44 hrs modules + 4 hrs phase exam + 7 hrs Dimensional Warehouse & Local ELT project).
- **Vault source alignment:** `06 - Data Modeling` (MOD-01–08), `07 - Modern ELT & dbt` (DuckDB foundations), `09 - Data Lakes & Lakehouse` (Parquet internals).
- **Learning outcomes:**
  1. Map business problems onto the 5 Data Engineering Lifecycle stages and 6 undercurrents [13].
  2. Design Kimball dimensional models (facts, conformed dimensions, SCD Types 1–6) and compare them to 3NF, Data Vault 2.0, and One Big Table [14].
  3. Engineer idempotent batch and CDC ingestion pipelines with Medallion layering, watermarks, schema evolution, and replayable backfills [2][6][13].
  4. Exploit Parquet columnar internals and DuckDB out-of-core SQL locally on 8 GB hardware before scaling to Spark [32][34].

#### `p4-m1-de-lifecycle` — The Data Engineering Lifecycle & Architectures *(10 hrs)*
- **Lessons:**
  1. *The 5 Lifecycle Stages & 6 Undercurrents* — Frame every pipeline across Generation, Storage, Ingestion, Transformation, Serving, and cross-cutting undercurrents.
  2. *ETL vs. ELT vs. Zero-ETL & Reverse ETL* — Match transformation placement to compute cost, compliance (PII stripping before load), and analytical agility.
  3. *Data Warehouse vs. Data Lake vs. Lakehouse* — Trace architectural evolution from schema-on-write warehouses and swamps to ACID open-table lakehouses.
  4. *Batch vs. Micro-Batch vs. Streaming & Right-Sizing Compute* — Select processing latency and single-node vs. distributed compute using concrete data-volume math.
- **Official docs to cite:** *Fundamentals of Data Engineering* (Reis & Housley) [13], AWS DEA-C01 [2], GCP PDE [3].
- **Execution tiers:** All 4 lessons `browser` (architecture decision exercises & quizzes).

#### `p4-m2-dimensional-modeling` — Dimensional Modeling (Kimball), Grain & History *(14 hrs)*
- **Lessons:**
  1. *3NF/BCNF vs. Star & Snowflake Schemas* — Contrast operational normalization against analytical join simplicity and query predictability.
  2. *Declaring Grain & Fact Table Patterns* — Design transaction, periodic snapshot, and accumulating snapshot facts; handle additive, semi-additive, and non-additive measures *(`ecommerce`, `inventory`, `logistics`)*.
  3. *Conformed, Degenerate, Junk & Role-Playing Dimensions* — Build reusable `dim_date`, `dim_customer`, and bridge tables for many-to-many relationships.
  4. *Slowly Changing Dimensions (SCD Types 0, 1, 2, 3, 4 & 6)* — Implement production SCD Type 2 valid-from/valid-to history tables in PostgreSQL SQL *(`employees` `salary_history` + `ecommerce`)*.
  5. *Alternative Methodologies: Data Vault 2.0 & One Big Table (OBT)* — Know when Hub/Link/Satellite auditability or denormalized OBT beats classic Kimball Star Schema.
- **Official docs to cite:** Kimball Group Resources [14], Start Data Engineering [22], Microsoft DP-700 [4], Databricks Associate [5].
- **Execution tiers:** Lessons 1–4 `browser` (PGlite schema modeling & SCD2 SQL grading); Lesson 5 `browser` (comparison & schema critique).

#### `p4-m3-ingestion-patterns` — Ingestion, Idempotency, CDC & Medallion Layering *(12 hrs)*
- **Lessons:**
  1. *Full vs. Incremental Ingestion & Watermarking* — Design append-only, watermark, and partition-overwrite loads that survive late-arriving records.
  2. *Change Data Capture (CDC) Fundamentals* — Compare query polling, database triggers, and WAL/binlog log-based CDC (Debezium / DMS / Datastream) on latency and source DB load.
  3. *Medallion Architecture (Bronze, Silver, Gold)* — Enforce immutability in Bronze, cleaning/conformance/dedup in Silver, and business-grain marts in Gold.
  4. *Idempotency, Backfills, Replayability & Dead-Letter Queues* — Guarantee re-running any time window produces identical outputs without double-counting.
  5. *Schema Evolution & Data Compatibility* — Handle added columns, renamed fields, type widening, and backward/forward schema evolution safely.
- **Official docs to cite:** *Fundamentals of Data Engineering* [13], AWS DEA-C01 Tasks 1.1 & 2.4 [2], Databricks Associate [5].
- **Execution tiers:** Lessons 1, 3, 4 `browser` (PGlite + Pyodide idempotency/backfill checks); Lessons 2, 5 `browser` + `local`.

#### `p4-m4-columnar-local-elt` — Parquet Internals & Single-Node Analytics (DuckDB) *(8 hrs)*
- **Lessons:**
  1. *Inside Apache Parquet: Row Groups, Column Chunks & Min/Max Statistics* — Understand predicate pushdown, column pruning, dictionary/RLE encoding, and footer metadata.
  2. *File Sizing, Partitioning & the Small-File Problem* — Target 128 MB–1 GB files, avoid over-partitioning high-cardinality columns, and plan compaction.
  3. *Local Analytical Engineering with DuckDB* — Query nested JSON/CSV/Parquet directly with DuckDB SQL, configure `memory_limit` and `temp_directory` for out-of-core execution on 8 GB RAM.
  4. *When Single-Node Stops Working (Bridge to Phase 5)* — Identify concrete thresholds (RAM/disk spill, concurrency, multi-TB daily volumes, low-latency streaming) that justify Spark or Kafka.
- **Official docs to cite:** Apache Parquet Docs [34], DuckDB Docs [32], Apache Arrow Docs [35].
- **Execution tiers:** Lessons 1–2 `browser` (quizzes + Python metadata inspection); Lessons 3–4 `local` (DuckDB CLI/Python on small sample Parquet files).

---

### Phase 5 (`p5-big-data`): Distributed Processing & Event Streaming (Spark & Kafka)

- **Tagline:** Master distributed compute with Apache Spark 4.x and durable event streaming with Apache Kafka 4.x (KRaft) — engineered to run cleanly on an 8 GB laptop.
- **Prerequisites:** Phase 2 (`p2-python`), Phase 3 (`p3-sql-databases`), Phase 4 (`p4-de-fundamentals`). *(Familiarity with Docker Compose from Phase 7 Module 7.3 is recommended before Module 5.3.)*
- **Estimated study hours:** **70 hours** (56 hrs modules + 5 hrs phase exam + 9 hrs Spark/Kafka local pipeline project).
- **Vault source alignment:** `10 - Apache Spark` (SPK-01–12), `12 - Kafka & Streaming` (KFK-01–09).
- **Learning outcomes:**
  1. Write clean PySpark 4.x and Spark SQL transformations while respecting Spark 4 defaults (ANSI SQL, Spark Connect, explicit schemas) [36].
  2. Diagnose Catalyst plans, shuffles, join strategies, AQE, data skew, and executor memory issues [6][36].
  3. Design Apache Kafka 4.x (KRaft) topics, partitioning keys, consumer groups, and Schema Registry contracts without legacy ZooKeeper [37].
  4. Build fault-tolerant streaming pipelines using watermarks, windows, checkpointing, and CDC ingestion [2][6][36][37].

#### `p5-m1-spark-architecture` — Apache Spark 4.x Architecture & PySpark DataFrames *(15 hrs)*
- **Lessons:**
  1. *Distributed Execution Model: Driver, Executors, Jobs, Stages & Tasks* — Trace DAG scheduling, lazy evaluation, transformations vs. actions, and fault tolerance via lineage.
  2. *Spark 4.x Runtime & Ecosystem* — Understand JDK 17/21 baseline, **ANSI SQL mode enabled by default**, **Spark Connect** (gRPC decoupled client), and the GA `VARIANT` type.
  3. *PySpark DataFrame API & Spark SQL* — Compose column expressions, aggregations, window functions, and Spark SQL views idiomatically.
  4. *Reading & Writing Structured Data Safely* — Enforce explicit `StructType` schemas, avoid `inferSchema` traps, handle corrupt records (`PERMISSIVE`/`DROPMALFORMED`), and write partitioned Parquet.
  5. *Lightweight Local Spark (`local[2]`) & DuckDB Stand-In Drills* — Configure memory-capped local PySpark on 8 GB RAM (`spark.driver.memory=1g`, `shuffle.partitions=4`) and map concepts directly to DuckDB SQL.
- **Official docs to cite:** Apache Spark 4.x Docs [36], UC Berkeley DATA C101 [15], Databricks Associate [5].
- **Execution tiers:** Lessons 1–3 `browser` (Spark SQL / conceptual quizzes in PGlite/Pyodide) + `local`; Lessons 4–5 `local` or `container` (`spark local[2]`).

#### `p5-m2-spark-tuning` — Catalyst Optimizer, Shuffles, Skew & Memory Tuning *(15 hrs)*
- **Lessons:**
  1. *Catalyst Optimizer & Tungsten Execution* — Read `df.explain("formatted")` from unresolved logical plan through optimized physical plan and whole-stage codegen.
  2. *Narrow vs. Wide Transformations & Shuffle Mechanics* — Minimize shuffle bytes, size `spark.sql.shuffle.partitions`, and contrast `repartition()` vs. `coalesce()`.
  3. *Join Strategies & Adaptive Query Execution (AQE)* — Trigger Broadcast Hash Joins safely, understand Sort-Merge Joins, and leverage AQE coalescing and dynamic join switching.
  4. *Diagnosing Skew, Spill & OOM Errors* — Interpret Spark UI metrics, detect straggler tasks, apply key salting/AQE skew join, and tune driver vs. executor memory.
  5. *UDFs, Pandas/Arrow UDFs & Serialization Costs* — Know why Python row UDFs destroy performance and replace them with native Catalyst expressions or vectorized Arrow UDFs.
- **Official docs to cite:** Apache Spark SQL Performance Tuning Docs [36], Databricks Professional [6], Microsoft DP-700 [4].
- **Execution tiers:** Lessons 1, 3, 5 `browser` (plan-reading & optimization scenarios); Lessons 2, 4 `local` / `container` (Spark UI inspection on synthetic skewed Parquet).

#### `p5-m3-kafka-kraft` — Apache Kafka 4.x (KRaft) Architecture & Event Design *(14 hrs)*
- **Lessons:**
  1. *Append-Only Logs, Topics, Partitions & KRaft Consensus* — Understand brokers, Raft controller quorum, why **Kafka 4.0 removed ZooKeeper completely**, and partition ordering guarantees.
  2. *Producers: Partitioning Keys, Batching & Delivery Guarantees* — Choose message keys to preserve entity order without hot partitions; configure `acks=all`, retries, and idempotent producers.
  3. *Consumers: Groups, Offsets, Rebalancing & Consumer Lag* — Design consumer group parallelism (1 partition → ≤1 consumer per group), manual vs. auto offset commits, and lag triage.
  4. *Event Contracts & Schema Registry* — Enforce Avro/Protobuf/JSON Schema evolution (`BACKWARD`, `FORWARD`, `FULL`) to stop breaking downstream consumers.
  5. *Running Single-Node Kafka KRaft vs. Redpanda on 8 GB RAM* — Launch a memory-capped single-node broker locally and test produce/consume cycles in Python.
- **Official docs to cite:** Apache Kafka 4.0 Documentation [37], Redpanda Docs [66], AWS DEA-C01 Task 1.1 [2].
- **Execution tiers:** Lessons 1–4 `browser` (interactive design quizzes + Pyodide schema checks); Lesson 5 `container` (single-node Kafka KRaft or Redpanda with `mem_limit: 1g`).

#### `p5-m4-stream-processing-intro` — Stream Processing Foundations & CDC *(12 hrs)*
- **Lessons:**
  1. *Spark Structured Streaming & Real-Time Mode* — Model streams as unbounded tables; configure `availableNow`, micro-batch triggers, and Spark 4.1 Real-Time Mode concepts.
  2. *Event Time, Watermarks & Windowed Aggregations* — Handle out-of-order late events using tumbling, sliding, and session windows bounded by watermarks.
  3. *Checkpointing, State Stores & Delivery Semantics* — Implement fault recovery via WAL/offset checkpoints and distinguish at-most-once, at-least-once, and end-to-end exactly-once sinks.
  4. *End-to-End CDC Pipeline Pattern (Postgres → Kafka → Sink)* — Trace log-based CDC envelopes (`before`/`after`/`op`) and apply idempotent upserts downstream.
- **Official docs to cite:** Apache Spark Structured Streaming Docs [36], Apache Kafka Docs [37], Databricks Professional [6].
- **Execution tiers:** Lessons 1–3 `browser` (event-time/watermark simulation exercises) + `local`/`container`; Lesson 4 `container` (lightweight Docker profile, run standalone).

---

### Phase 6 (`p6-cloud`): Cloud Data Engineering (AWS & GCP Practical + Azure/Fabric Mapping)

- **Tagline:** Architect secure, cost-controlled cloud data platforms with hands-on depth in AWS and GCP, plus cross-cloud fluency in Microsoft Fabric, Databricks, and Snowflake.
- **Prerequisites:** Phase 1 (`p1-foundations`), Phase 4 (`p4-de-fundamentals`), Phase 5 (`p5-big-data`).
- **Estimated study hours:** **60 hours** (48 hrs modules + 5 hrs phase exam + 7 hrs local-emulated / free-tier cloud data lake project).
- **Vault source alignment:** `08 - Data Warehousing` (DW-01–06), `13 - Cloud` (CLD-01–06), `19 - Certifications`.
- **Learning outcomes:**
  1. Configure cloud IAM least privilege, VPC networking boundaries, KMS encryption, and object storage lifecycle tiers without billing surprises [2][3][51][52].
  2. Design and troubleshoot end-to-end AWS data pipelines across S3, Glue, Athena, Redshift, EMR, Kinesis/MSK, Step Functions, and CloudWatch/CloudTrail [1][2][53][54][55].
  3. Build and optimize GCP analytical workloads in BigQuery (Sandbox), Pub/Sub, Dataflow (Apache Beam), Dataproc, and Cloud Composer [3][57][58][59][60][61].
  4. Translate architectures cleanly to Microsoft Fabric (DP-700), Databricks, and Snowflake using a cross-cloud service Rosetta Stone [4][5][63][64][65].

#### `p6-m1-cloud-iam-storage` — Cloud IAM, Networking & Object Storage (AWS S3 & GCS) *(12 hrs)*
- **Lessons:**
  1. *IAM Least Privilege, Roles & Service Accounts* — Author least-privilege AWS IAM policies/roles and GCP IAM bindings; understand cross-account trust and STS temporary credentials.
  2. *Cloud Networking for Data Pipelines* — Design private subnets, VPC Endpoints / Private Google Access, NAT gateways, and security groups to keep traffic off the public internet.
  3. *Object Storage Internals & Lifecycle Cost Tiers* — Master S3 & GCS consistency, prefix partitioning, storage classes (Standard, IA/Intelligent-Tiering, Glacier / Nearline, Coldline, Archive), and retention rules.
  4. *Encryption at Rest & In Transit (SSE, KMS/CMEK)* — Configure TLS, envelope encryption, customer-managed keys, and bucket policies denying unencrypted uploads.
  5. *Zero-Bill Local Emulation: LocalStack Hobby, RustFS & Garage* — Run S3/IAM/STS/Lambda workflows locally via Docker without cloud spend (noting 2026 LocalStack auth-token and MinIO EOL changes).
- **Official docs to cite:** AWS S3 [51], AWS IAM [52], AWS DEA-C01 Domains 2 & 4 [2], LocalStack [67], RustFS [69], Garage [70].
- **Execution tiers:** Lessons 1–4 `browser` (IAM policy & architecture quizzes); Lesson 5 `container` (LocalStack Hobby or RustFS/Garage) + optional `cloud` (AWS Free Tier [56]).

#### `p6-m2-aws-data-stack` — AWS Data Engineering Stack *(14 hrs)*
- **Lessons:**
  1. *Serverless Lake Querying: AWS Glue Data Catalog, Crawlers & Amazon Athena* — Register partitioned Parquet/Iceberg tables, handle schema discovery safely, and cut Athena scan costs by 90%+.
  2. *AWS Compute for ETL: Glue ETL, EMR Serverless & Lambda* — Choose between Lambda (small event transforms), Glue ETL (managed Spark), and EMR Serverless (custom Spark/Iceberg tuning).
  3. *Amazon Redshift Architecture & Loading* — Understand RA3 managed storage, Redshift Serverless, distribution styles, sort keys, `COPY`/`UNLOAD` with S3, and Redshift Spectrum.
  4. *AWS Ingestion & Orchestration (Kinesis, MSK, DMS, EventBridge, Step Functions, MWAA)* — Match streaming/CDC ingestion and event-driven vs. DAG-based orchestration services to SLAs.
  5. *AWS Data Operations, Auditing & Governance* — Configure CloudWatch logs/alarms, CloudTrail API auditing, AWS Lake Formation fine-grained access, and Macie PII discovery.
- **Official docs to cite:** AWS DEA-C01 Exam Guide [2], AWS Glue [53], Athena [54], Redshift [55], AWS Free Tier [56].
- **Execution tiers:** Lessons 1–5 `browser` (SQL/architecture checks) + `container` (LocalStack S3/SQS/Lambda/EventBridge) + optional `cloud` (strictly billing-alarmed AWS Free Tier).

#### `p6-m3-gcp-data-stack` — GCP Data Engineering Stack *(12 hrs)*
- **Lessons:**
  1. *BigQuery Architecture, Partitioning & Clustering* — Understand Capacitor columnar storage, Dremel slots, on-demand vs. capacity pricing, partition pruning, and hands-on practice in the no-credit-card **BigQuery Sandbox**.
  2. *GCP Ingestion: Cloud Pub/Sub, Datastream CDC & Transfer Service* — Design decoupled Pub/Sub fan-out subscriptions, push/pull acks, dead-letter topics, and serverless CDC into BigQuery.
  3. *Unified Batch & Stream Processing: Apache Beam & Cloud Dataflow* — Learn Beam's `PCollection`, `ParDo`, windowing/watermarks, and how Dataflow autoscales unified pipelines.
  4. *Managed Spark & Orchestration: Dataproc, Cloud Composer & Workflows* — Run ephemeral Dataproc Serverless clusters and orchestrate dependencies with Cloud Composer (Airflow).
  5. *GCP Storage Selection & Governance* — Choose among Cloud Storage, Cloud SQL, Spanner, Bigtable, Firestore, and BigQuery; govern metadata and PII with Dataplex and Cloud DLP.
- **Official docs to cite:** GCP PDE Exam Guide [3], BigQuery Docs [57], BigQuery Sandbox [58], Dataflow [59], Apache Beam [60], Pub/Sub [61], GCP Free Tier [62].
- **Execution tiers:** Lesson 1 `cloud` (BigQuery Sandbox — free, zero credit card!) + `browser`; Lessons 2–5 `browser` (architecture & SQL scenarios) + optional `cloud`.

#### `p6-m4-azure-fabric-snowflake` — Cross-Cloud Mapping: Microsoft Fabric (DP-700), Databricks & Snowflake *(10 hrs)*
- **Lessons:**
  1. *Microsoft Fabric Unified Platform (DP-700 Alignment)* — Map OneLake, Lakehouses (Delta/Spark), Warehouses (T-SQL), Eventhouses (KQL real-time analytics), Shortcuts, Mirroring, and Data Factory.
  2. *Databricks Data Intelligence Platform* — Map Delta Lake, Auto Loader, Lakeflow Jobs & Declarative Pipelines, Unity Catalog, and Databricks Asset Bundles (DABs).
  3. *Snowflake Cloud Warehouse Architecture* — Understand decoupled storage/compute, virtual warehouse sizing & auto-suspend, micro-partitions, clustering keys, Snowpipe, and Iceberg tables.
  4. *Cross-Cloud Service Rosetta Stone & Portability Patterns* — Translate any AWS/GCP/Azure/Fabric/Databricks/Snowflake architecture cleanly and avoid unnecessary vendor lock-in.
- **Official docs to cite:** Microsoft DP-700 [4], Microsoft Fabric Docs [63], Databricks Docs [65], Snowflake Docs [64].
- **Execution tiers:** Lessons 1–4 `browser` (mapping exercises & SQL patterns) + optional `cloud` free trials.

---

### Phase 7 (`p7-modern-stack`): Modern Data Stack, Orchestration, Infrastructure & Quality

- **Tagline:** Operationalize pipelines like a software team — modular dbt transformations, Airflow 3 asset orchestration, reproducible Docker/Terraform infrastructure, CI/CD, and automated quality gates.
- **Prerequisites:** Phase 2 (`p2-python`), Phase 3 (`p3-sql-databases`), Phase 4 (`p4-de-fundamentals`). *(Modules 7.1–7.3 require NO Phase 5/6 prerequisites and can be taken immediately after Phase 4 on the Junior Fast-Track.)*
- **Estimated study hours:** **70 hours** (56 hrs modules + 5 hrs phase exam + 9 hrs End-to-End Modern Data Stack project).
- **Vault source alignment:** `07 - Modern ELT & dbt` (DBT-01–10), `11 - Airflow & Orchestration` (AIR-01–09), `14 - DevOps & Infrastructure` (OPS-01–08), `15 - Data Quality & Observability` (DAT-01–06).
- **Learning outcomes:**
  1. Build layered, tested, incremental **dbt-core** projects with Jinja macros, SCD2 snapshots, and slim CI [41][42].
  2. Orchestrate data-aware pipelines using **Apache Airflow 3.x** Assets, TaskFlow API, dynamic task mapping, and safe backfills [21][43].
  3. Containerize data workloads with secure multi-stage Dockerfiles and memory-bounded Docker Compose stacks [44].
  4. Provision reproducible infrastructure with Terraform/OpenTofu and automate tests/linting/deploys via GitHub Actions [45][46][47].
  5. Enforce data contracts, automated quality checks (dbt, Soda Core, Great Expectations), and OpenLineage observability [48][49][50].

#### `p7-m1-dbt-analytics-eng` — Analytics Engineering with dbt-core *(14 hrs)*
- **Lessons:**
  1. *dbt Project Architecture & Lineage (`ref`, `source`, Layers)* — Structure staging (`stg_`), intermediate (`int_`), and Kimball marts (`fct_`/`dim_`) with zero hardcoded table names.
  2. *Materializations & Incremental Strategies* — Contrast views, tables, ephemeral models, and incremental `merge` / `delete+insert` / `append` strategies with `is_incremental()` lookback windows.
  3. *Jinja, Macros, Packages & SCD2 Snapshots* — Eliminate repetitive SQL cleanly with Jinja macros and track historical dimension changes via `dbt snapshot`.
  4. *Testing Pyramid in dbt: Schema, Singular & Unit Tests* — Enforce `unique`, `not_null`, `relationships`, `accepted_values`, custom business invariants, and deterministic SQL unit tests.
  5. *Documentation, Exposures & Local `dbt-duckdb` / `dbt-postgres` Workflow* — Generate lineage docs and run a complete dbt project locally on DuckDB or PostgreSQL with zero cloud cost.
- **Official docs to cite:** dbt Learn [41], dbt Developer Hub [42], DuckDB Docs [32].
- **Execution tiers:** Lessons 1–4 `browser` (SQL model & test logic on PGlite datasets) + `local`; Lesson 5 `local` (`dbt-duckdb` or `dbt-postgres`).

#### `p7-m2-airflow-orchestration` — Workflow Orchestration with Apache Airflow 3.x *(14 hrs)*
- **Lessons:**
  1. *Airflow 3.x Architecture & Core Components* — Understand Scheduler, DAG Processor, API Server, Workers, Triggerer, and Metadata DB (and how Airflow 3 separates task execution cleanly).
  2. *TaskFlow API (`@dag`, `@task`) & Dynamic Task Mapping* — Author Pythonic pipelines, respect XCom size limits (pass URIs/references, never raw DataFrames!), and fan out dynamically with `.expand()`.
  3. *Asset-Centric Scheduling (`@asset` / Assets)* — Trigger downstream pipelines on upstream data updates (e.g., Iceberg/warehouse tables) instead of brittle cron timing offsets.
  4. *Resilience: Retries, Deferrable Operators, Idempotency & Backfills* — Use deferrable sensors to avoid worker starvation, parameterize logical intervals cleanly, and test DAG integrity in CI.
  5. *Orchestration Landscape & Trade-offs* — Compare Apache Airflow 3 vs. Dagster, Prefect, AWS Step Functions, and Databricks Lakeflow Jobs.
- **Official docs to cite:** Apache Airflow 3.x Stable Docs [43], Astronomer State of Airflow [21], Databricks Lakeflow [5].
- **Execution tiers:** Lessons 1, 5 `browser` (quizzes & DAG-graph debugging); Lessons 2–4 `local` / `container` (`airflow standalone` with `LocalExecutor` and `mem_limit: 2g`).

#### `p7-m3-docker-containers` — Containers & Reproducible Environments with Docker *(10 hrs)*
- **Lessons:**
  1. *Images, Layers & Multi-Stage Dockerfiles for Data Apps* — Build slim, reproducible Python/dbt images with layer caching (`uv` lockfiles first) and minimal attack surface.
  2. *Container Networking, Volumes & Non-Root Security* — Manage bind mounts vs. named volumes, Compose bridge DNS, `.dockerignore`, and non-root container users.
  3. *Docker Compose Profiles & Memory Budgets for 8 GB Laptops* — Orchestrate local stacks cleanly with explicit `mem_limit` caps, healthchecks, and `--profile` isolation so only one stack runs at a time.
  4. *Debugging Containers Across macOS & Linux* — Diagnose OOM kills (exit code 137), port collisions, ARM64 vs. AMD64 image mismatches, and container logs.
- **Official docs to cite:** Docker Official Documentation [44], LFCA DevOps domain [8].
- **Execution tiers:** Lessons 1–2 `browser` (Dockerfile review quizzes) + `container`; Lessons 3–4 `container`.

#### `p7-m4-iac-cicd` — Infrastructure as Code (Terraform/OpenTofu) & Data CI/CD *(10 hrs)*
- **Lessons:**
  1. *Declarative IaC Fundamentals (Terraform & OpenTofu)* — Write HCL providers, resources, variables, outputs, and reusable modules for storage buckets, IAM roles, and catalogs.
  2. *State Management, Locking & Environment Isolation* — Store remote state securely, prevent concurrent corruption with state locking, detect drift, and separate `dev`/`staging`/`prod`.
  3. *GitHub Actions CI/CD for Data Repositories* — Automate `pytest`, `ruff`, `sqlfluff`, dbt slim CI (`state:modified+`), and `terraform plan` on pull requests.
  4. *Secrets Management, OIDC Federation & Safe Rollbacks* — Replace long-lived cloud keys in CI with short-lived OIDC tokens and design reversible schema/pipeline deployments.
- **Official docs to cite:** Terraform Docs [45], OpenTofu Docs [46], GitHub Actions Docs [47], Databricks Associate CI/CD domain [5].
- **Execution tiers:** Lessons 1–2 `local` + `container` (Terraform/OpenTofu targeting LocalStack); Lessons 3–4 `local` + `cloud` (GitHub Actions free runner minutes).

#### `p7-m5-quality-observability` — Data Quality, Contracts & Pipeline Observability *(8 hrs)*
- **Lessons:**
  1. *The 5 Pillars of Data Observability* — Monitor freshness, volume, schema drift, statistical distribution, and lineage before stakeholders spot broken dashboards.
  2. *Automated Quality Gates: Soda Core (SodaCL) & Great Expectations* — Author declarative YAML/Python validation checks and wire Write-Audit-Publish (WAP) circuit breakers.
  3. *Data Contracts at Producer Boundaries* — Define explicit schema, SLA, and semantic ownership contracts between application engineers and data teams.
  4. *End-to-End Lineage with OpenLineage* — Emit standardized `RunEvent`/`JobEvent`/`DatasetEvent` metadata across Airflow, Spark, and dbt to trace blast radius.
- **Official docs to cite:** Soda Core Docs [48], Great Expectations Docs [49], OpenLineage Docs [50], *Fundamentals of Data Engineering* [13].
- **Execution tiers:** Lessons 1, 3 `browser` (contract design & incident triage); Lessons 2, 4 `local` / `container`.

---

### Phase 8 (`p8-advanced`): Advanced Lakehouse, Streaming, Governance, FinOps & System Design

- **Tagline:** Master the mid-to-senior differentiators: open table internals, production streaming architectures, privacy/governance at scale, cloud FinOps, and defensible system design.
- **Prerequisites:** Phases 5 (`p5-big-data`), 6 (`p6-cloud`), and 7 (`p7-modern-stack`).
- **Estimated study hours:** **60 hours** (48 hrs modules + 5 hrs phase exam + 7 hrs Architecture & Converged Lakehouse design/implementation project).
- **Vault source alignment:** `09 - Data Lakes & Lakehouse` (LAK-01–08), `16 - Data Governance & Security` (GOV-01–05), `17 - System Design` (DES-01–06).
- **Learning outcomes:**
  1. Reason through Apache Iceberg (v2/v3, REST Catalog) and Delta Lake (Liquid Clustering, UniForm) metadata internals and table maintenance [39][40].
  2. Architect production streaming systems (Lambda vs. Kappa, stream joins, backpressure, Flink vs. Spark RTM) with disaster-recovery guarantees [36][38].
  3. Implement enterprise governance (RBAC/ABAC, RLS, masking, GDPR/CCPA erasure) and Cloud FinOps query/storage optimization [2][3][4][6].
  4. Design high-throughput data platforms from scratch with capacity math, failure analysis, AI/RAG data pipelines, and clear ADRs [13][21][23].

#### `p8-m1-lakehouse-open-tables` — Open Table Formats: Apache Iceberg & Delta Lake *(14 hrs)*
- **Lessons:**
  1. *Iceberg Metadata Tree & ACID Snapshots* — Trace catalog pointer → metadata JSON → manifest list → manifest files → Parquet data files enabling atomic commits and time travel.
  2. *Row-Level Mutations: CoW vs. MoR & Iceberg v3 Deletion Vectors* — Compare Copy-on-Write vs. Merge-on-Read, v2 position/equality deletes, and v3 bitmap Deletion Vectors + `Variant` type.
  3. *Iceberg REST Catalog, Hidden Partitioning & Partition Evolution* — Decouple catalog from compute engines and evolve partition specs without rewriting historical terabytes.
  4. *Delta Lake Internals, Liquid Clustering & UniForm* — Understand `_delta_log` checkpoints, incremental Liquid Clustering (replacing static partitioning/Z-Order), and UniForm Iceberg interoperability.
  5. *Lakehouse Table Maintenance & Lifecycle* — Schedule bin-pack compaction, snapshot expiration, orphan-file cleanup, and Write-Audit-Publish (WAP) branching.
- **Official docs to cite:** Apache Iceberg Docs & Spec [39], Delta Lake Docs [40], Databricks Professional [6].
- **Execution tiers:** Lessons 1–2 `browser` (metadata-tree drills); Lessons 3–5 `local` (DuckDB/PyIceberg) or `container` (Spark 4 + Iceberg REST catalog on 8 GB cap).

#### `p8-m2-advanced-streaming` — Production Streaming Patterns & Real-Time Architectures *(10 hrs)*
- **Lessons:**
  1. *Lambda vs. Kappa vs. Lakehouse Streaming Architectures* — Evaluate operational duplication, replay cost, and sub-second vs. minute-level freshness requirements.
  2. *Stateful Processing, Stream-Stream & Stream-Table Joins* — Manage bounded state TTLs, temporal dimension enrichment, and late-event reconciliation.
  3. *Backpressure, Consumer Lag & Failure Recovery* — Handle downstream slowness, poison-pill events, dead-letter routing, and replay storms without OOMs.
  4. *Engine Trade-offs: Apache Flink vs. Spark Structured Streaming / RTM* — Know when true event-at-a-time streaming (Flink) beats micro-batch or Spark Real-Time Mode.
- **Official docs to cite:** Apache Flink Docs [38], Apache Spark Docs [36], Apache Kafka Docs [37].
- **Execution tiers:** Lessons 1–4 `browser` (architecture/failure simulations) + optional `container` lab.

#### `p8-m3-governance-finops` — Enterprise Governance, Privacy & Cloud FinOps *(12 hrs)*
- **Lessons:**
  1. *RBAC, ABAC & Tag-Based Access Control* — Scale permissions via attribute/tag governance across Lake Formation, Unity Catalog, Dataplex, and Snowflake.
  2. *Row-Level Security (RLS) & Dynamic Column Masking* — Implement tenant isolation and dynamic PII redaction directly in SQL *(hands-on in PostgreSQL PGlite!)*.
  3. *Privacy Compliance & GDPR/CCPA Erasure in Immutable Lakes* — Handle right-to-be-forgotten deletes in Iceberg/Delta, cryptographic shredding, and audit trails.
  4. *Catalog Federation & Zero-Copy Sharing* — Share datasets safely without copies using Delta Sharing, BigQuery Analytics Hub, Fabric Shortcuts, and Iceberg REST federation.
  5. *Cloud FinOps for Data Platforms* — Model unit costs (BigQuery bytes/slots, Athena scans, Snowflake credits, S3 egress/lifecycle, Spark serverless right-sizing) and set budget guardrails.
- **Official docs to cite:** AWS DEA-C01 Domain 4 [2], GCP PDE Section 1 & 5 [3], Microsoft DP-700 [4], Databricks Professional [6], PostgreSQL RLS Docs [26].
- **Execution tiers:** Lesson 2 `browser` (real PostgreSQL RLS/masking in PGlite!); Lessons 1, 3, 4, 5 `browser` (cost-math calculators & governance scenarios) + `local`.

#### `p8-m4-reliability-system-design` — Data System Design, Reliability & AI Data Readiness *(12 hrs)*
- **Lessons:**
  1. *Back-of-the-Envelope Capacity Math* — Estimate ingestion QPS, daily/annual compressed storage, Kafka partition counts, network egress, and warehouse compute sizing.
  2. *Failure Mode & Reliability Engineering* — Design runbooks, SLOs/SLAs, circuit breakers, and blast-radius isolation for schema breaks, duplicate bursts, and backfill storms.
  3. *System Design Case Studies* — Architect 3 canonical systems end-to-end: (a) E-Commerce CDC → Lakehouse, (b) Real-Time Telemetry/Clickstream, (c) Multi-Tenant SaaS Analytics Platform.
  4. *Data Pipelines for ML & GenAI (Feature Stores & RAG)* — Prevent data leakage with point-in-time feature joins and build chunking/embedding/freshness pipelines for vector/RAG systems.
  5. *Writing Architecture Decision Records (ADRs) & Defending Trade-offs* — Document context, options rejected, consequences, and cost/complexity justifications cleanly.
- **Official docs to cite:** *Fundamentals of Data Engineering* [13], Start Data Engineering System Design [23], Astronomer State of Airflow (GenAI/MLOps) [21], UC Berkeley DATA C101 [15].
- **Execution tiers:** All 5 lessons `browser` (structured design drills, capacity-math checks, ADR critiques).

---

### Phase 9 (`p9-career`): Portfolio Capstones, Certifications & Interview Readiness

- **Tagline:** Convert technical depth into verifiable public proof — production-grade capstones, timed technical screens, targeted certifications, and sharp trade-off communication.
- **Prerequisites:** Phases 1–4 + 7.1–7.3 for Junior Track capstones/interviews; Phases 5–8 for Mid-Level capstones/system design.
- **Estimated study hours:** **45 hours** (30 hrs structured modules + 15 hrs capstone polish & mock interview loops).
- **Vault source alignment:** `18 - Projects` (Projects 1–5), `19 - Certifications`, `20 - Interview Preparation`.
- **Learning outcomes:**
  1. Ship 2–3 reproducible, well-tested public portfolio repositories with architecture diagrams, data contracts, CI checks, and documented trade-offs [22][23].
  2. Pass timed SQL, Python wrangling, dimensional modeling, and system design interview loops under realistic constraints [22][24][25].
  3. Choose certifications strategically (starting with free/verified skills before paid proctored exams) and defend incident stories using the STAR framework [1][3][4][5].

#### `p9-m1-capstone-architecture` — Production Portfolio Engineering & Capstone Execution *(12 hrs)*
- **Lessons:**
  1. *What Hiring Managers Actually Audit in a DE Repo* — Eliminate "tutorial smell": clear problem statement, explicit table grain, realistic messy data, tests, and zero committed secrets.
  2. *Repository Blueprint & One-Command Reproducibility* — Structure `README.md`, Mermaid architecture diagram, `Makefile`/`docker-compose.yml` (with 8 GB RAM profile), automated tests, and GitHub Actions CI.
  3. *Capstone Track A (Junior): Local Modern ELT Pipeline* — Ingest messy e-commerce/API feeds → DuckDB/PostgreSQL → dbt Kimball star schema + SCD2 + Soda/dbt tests + Airflow 3 Asset DAG.
  4. *Capstone Track B (Mid-Level): Lakehouse, Streaming & IaC Platform* — Combine Kafka KRaft/Redpanda CDC + Spark 4/Iceberg + Terraform/OpenTofu (LocalStack/cloud) + OpenLineage + documented backfill & cost analysis.
- **Official docs to cite:** Start Data Engineering [22][23], dbt Docs [42], Apache Airflow 3 [43], Apache Iceberg [39].
- **Execution tiers:** Lessons 1–2 `browser` (rubric & repo checklists); Lessons 3–4 `local` + `container` + optional `cloud`.

#### `p9-m2-technical-interviews` — Technical Interview Mastery *(12 hrs)*
- **Lessons:**
  1. *Timed SQL Technical Screen Drills* — Solve mixed medium/hard analytical prompts (funnels, retention, dedup, gaps-and-islands, query tuning) against Academy PGlite datasets under a 30–45 min clock.
  2. *Timed Python Data Engineering Coding Drills* — Solve practical streaming JSON/CSV parsing, API retry/pagination, rate limiting, and memory-bounded aggregation prompts in Pyodide.
  3. *Live Dimensional Modeling Whiteboard* — Walk through requirements clarification → grain declaration → facts/dimensions → SCD2 → SQL query verification.
  4. *45-Minute Data System Design Framework* — Structure functional/non-functional requirements, sizing math, architecture diagram, failure modes, and cost trade-offs.
  5. *Systems Internals Rapid-Fire Defense* — Articulate concise, accurate explanations of B-Trees, WAL/MVCC, Parquet, Catalyst/AQE, KRaft, Iceberg snapshots, and IAM least privilege.
- **Official docs to cite:** Start Data Engineering SQL & System Design [22][23][24], Interview Query [25], PostgreSQL Docs [26].
- **Execution tiers:** Lessons 1–2 `browser` (timed PGlite + Pyodide graded drills!); Lessons 3–5 `browser` (structured interactive prompts & rubrics).

#### `p9-m3-career-certifications` — Career Strategy, Behavioral Defense & Certification Roadmaps *(6 hrs)*
- **Lessons:**
  1. *Smart Certification Sequencing (Free Credentials First, Paid Proctored Second)* — Align optional paid exams (AWS DEA-C01, GCP PDE, DP-700, Databricks Associate) to target local job markets rather than collecting badges blindly.
  2. *STAR Behavioral Stories for Data Engineers* — Craft credible stories covering broken pipelines, schema surprises, ambiguous stakeholder requests, and cost/latency trade-offs.
  3. *Resume, GitHub & Job-Search Positioning (Junior vs. Mid-Level)* — Frame quantified engineering impact (latency, scan cost, test coverage, reliability) rather than tool laundry lists.
  4. *30-Point Job-Readiness Audit & Continuous Learning Loop* — Verify end-to-end readiness across SQL, Python, modeling, cloud, DevOps, and portfolio artifacts.
- **Official docs to cite:** AWS DEA-C01 [1], GCP PDE [3], Microsoft DP-700 [4], Databricks Associate [5], 365 Data Science Market Report [18].
- **Execution tiers:** All 4 lessons `browser`.

---

## 3. Certification Coverage Matrix & Gap Analysis

> **Legend:** **Full** = core concepts and hands-on patterns directly taught; **Partial** = conceptual/open-standard core taught, vendor-specific UI/SDK requires exam-prep supplement; **Gap** = intentionally outside core vendor-neutral curriculum (must be covered via official vendor study guide before sitting the exam).

### 3.1 AWS Certified Data Engineer – Associate (`DEA-C01`) [1][2]

| Official Exam Domain & Weight | Task Statements | Mapped Academy Modules | Coverage | Flagged Gaps & Remediation |
|---|---|---|---|---|
| **Domain 1: Data Ingestion and Transformation** (34%) | 1.1 Perform data ingestion; 1.2 Transform & process data; 1.3 Orchestrate data pipelines | `p2-m2`, `p4-m3`, `p5-m1`, `p5-m2`, `p5-m3`, `p5-m4`, `p6-m2`, `p7-m2` | **Full (Core) / Partial (AWS-specific)** | **Gap:** AWS-specific service minutiae such as **Amazon AppFlow**, **AWS Glue DataBrew**, EKS/ECS container tuning specifics, and **Kinesis Data Firehose** buffer/delivery flags. Close via official AWS DEA-C01 skill-builder labs before exam. |
| **Domain 2: Data Store Management** (26%) | 2.1 Choose a data store; 2.2 Data cataloging systems; 2.3 Manage data lifecycle; 2.4 Data models & schema evolution | `p3-m1`, `p3-m4`, `p3-m5`, `p4-m2`, `p4-m3`, `p4-m4`, `p6-m1`, `p6-m2`, `p8-m1` | **Full** | **Minor gap:** Deep **Amazon DynamoDB** partition/GSI/LSI key design & DAX caching, and **AWS Lake Formation** console workflows. |
| **Domain 3: Data Operations and Support** (22%) | 3.1 Automate data processing; 3.2 Analyze data using AWS services; 3.3 Maintain & monitor pipelines | `p3-m1`–`p3-m4`, `p6-m2`, `p7-m4`, `p7-m5`, `p8-m3`, `p8-m4` | **Full (Ops/SQL) / Partial (BI)** | **Gap:** **Amazon QuickSight** visualization/SPICE administration and **AWS Glue DataBrew** visual recipes (vendor BI/no-code tooling). |
| **Domain 4: Data Security and Governance** (18%) | 4.1 Authentication; 4.2 Authorization; 4.3 Encryption & masking; 4.4 Prepare logs for audit | `p1-m3`, `p6-m1`, `p6-m2`, `p8-m3` | **Full** | **Minor gap:** AWS-specific policy evaluation precedence edge cases (SCPs, permission boundaries, KMS key policies vs. IAM policies) and **Amazon Macie** job configuration. |

### 3.2 Google Cloud Professional Data Engineer (`PDE`) [3]

| Official Exam Section & Weight | Key Exam Scope | Mapped Academy Modules | Coverage | Flagged Gaps & Remediation |
|---|---|---|---|---|
| **Section 1: Designing data processing systems** (~22%) | Security/compliance, reliability, DR, migration, portability | `p4-m1`, `p6-m1`, `p6-m3`, `p8-m3`, `p8-m4` | **Full** | **Minor gap:** GCP-specific org policies, VPC Service Controls, and regional vs. dual/multi-region SLA nuances. |
| **Section 2: Ingesting and processing the data** (~25%) | Pub/Sub, Datastream, Dataflow (Beam), Dataproc, Cloud Data Fusion | `p4-m3`, `p5-m1`–`p5-m4`, `p6-m3`, `p8-m2` | **Full (Concepts) / Partial (GCP Tools)** | **Gap:** **Cloud Data Fusion** (CDAP visual ETL), hands-on **Apache Beam Python/Java SDK** pipeline authoring, and **Dataflow Flex Templates**. |
| **Section 3: Storing the data** (~20%) | Cloud SQL, Spanner, Bigtable, Firestore, BigQuery, Cloud Storage, lake/mesh | `p3-m4`, `p3-m5`, `p4-m2`, `p6-m1`, `p6-m3`, `p8-m1` | **Full (BigQuery/GCS) / Partial (NoSQL)** | **Gap:** Deep **Cloud Spanner** interleaving/TrueTime design and **Cloud Bigtable** row-key hotspot avoidance drills. |
| **Section 4: Preparing and using data for analysis** (~15%) | Cleansing, feature engineering, Looker, Connected Sheets, Analytics Hub | `p3-m2`, `p6-m3`, `p7-m1`, `p8-m3`, `p8-m4` | **Partial** | **Gap:** **Looker / LookML**, **Connected Sheets**, **BigQuery ML (`CREATE MODEL`)** syntax, and **Analytics Hub** exchange UI. |
| **Section 5: Maintaining and automating data workloads** (~18%) | Cloud Composer, Cloud Monitoring/Logging, troubleshooting, FinOps | `p6-m3`, `p7-m2`, `p7-m4`, `p7-m5`, `p8-m3`, `p8-m4` | **Full** | **Minor gap:** GCP Cloud Monitoring MQL/alerting syntax and Cloud Composer environment sizing tiers. |

### 3.3 Microsoft Exam `DP-700` (Microsoft Fabric Data Engineer) [4][63]

| Official Functional Group & Weight | Key Exam Scope | Mapped Academy Modules | Coverage | Flagged Gaps & Remediation |
|---|---|---|---|---|
| **1. Implement and manage an analytics solution** (30–35%) | Fabric workspaces, capacities/SKUs, OneLake security, Purview sensitivity/DLP, Git & Deployment Pipelines | `p1-m2`, `p6-m4`, `p7-m4`, `p8-m3` | **Partial** | **Gap:** Fabric-specific **capacity SKU sizing/throttling**, workspace roles, **Microsoft Purview** sensitivity labels/DLP policies, and Fabric Deployment Pipelines UI. |
| **2. Ingest and transform data** (30–35%) | Data Factory pipelines, Shortcuts, Mirroring, Eventstreams, Eventhouses (**KQL**), PySpark/Delta V-Order, **T-SQL**, dimensional models & SCDs | `p3-m1`–`p3-m3`, `p4-m2`, `p4-m3`, `p5-m1`, `p6-m4`, `p8-m1` | **Full (Spark/Delta/SQL/Modeling) / Gap (Fabric-specific)** | **Gap:** **Kusto Query Language (KQL)** for Eventhouses, **T-SQL** dialect specifics (vs. PostgreSQL), **Fabric Dataflows Gen2** (Power Query M), and **V-Order** Fabric storage settings. |
| **3. Monitor and optimize an analytics solution** (30–35%) | Fabric Monitoring Hub, Capacity Metrics app, Spark/T-SQL/KQL/OneLake tuning | `p3-m4`, `p5-m2`, `p6-m4`, `p7-m5`, `p8-m1`, `p8-m3` | **Partial** | **Gap:** **Fabric Capacity Metrics App**, KQL materialized-view/query tuning, and Fabric-specific Warehouse statistics/indexing behavior. |

> **Strategic note on DP-700:** Because the Academy's practical cloud track prioritizes **AWS + GCP** (with Azure/Fabric mapped conceptually in `p6-m4`), learners targeting DP-700 should treat the Academy as ~65%–70% foundational coverage (Spark, Delta Lake, SQL, dimensional modeling, SCDs, CI/CD, governance) and add **25–40 hours of Microsoft Learn DP-700 hands-on Fabric labs** (especially KQL, Data Factory, OneLake Security, and Capacity Metrics).

### 3.4 Databricks Certified Data Engineer Associate & Professional [5][6][65]

#### A. Databricks Certified Data Engineer Associate (Updated 7-Domain Blueprint) [5]

| Official Domain & Weight | Mapped Academy Modules | Coverage | Flagged Gaps & Remediation |
|---|---|---|---|
| **1. Databricks Intelligence Platform** (6%) | `p6-m4` | **Partial** | **Gap:** Databricks workspace UI, SQL Warehouses vs. Serverless vs. All-Purpose compute controls. |
| **2. Data Ingestion and Loading** (21%) | `p4-m3`, `p5-m1`, `p5-m4`, `p6-m4`, `p8-m1` | **Partial** | **Gap:** Proprietary **Auto Loader (`cloudFiles`)**, `COPY INTO`, and **Lakeflow Connect** syntax. |
| **3. Data Transformation and Modeling** (22%) | `p3-m1`–`p3-m3`, `p4-m2`, `p4-m3`, `p5-m1`, `p7-m1`, `p8-m1` | **Full** | **Minor gap:** **Lakeflow Spark Declarative Pipelines** (formerly DLT) decorator/SQL syntax. |
| **4. Working with Lakeflow Jobs** (16%) | `p6-m4`, `p7-m2` | **Partial** | **Gap:** Databricks **Lakeflow Jobs** UI/task parameters, repair runs, and serverless job triggers (concepts transfer from Airflow 3, syntax is Databricks-specific). |
| **5. Implementing CI/CD** (10%) | `p1-m2`, `p6-m4`, `p7-m4` | **Full (Git/CI-CD) / Partial (DABs)** | **Gap:** **Databricks Asset Bundles (DABs)** `databricks.yml` syntax and Databricks Git Folders. |
| **6. Troubleshooting, Monitoring & Optimization** (10%) | `p5-m2`, `p7-m5`, `p8-m1` | **Full** | **Minor gap:** Databricks **System Tables** (`system.billing`, `system.lakeflow`) and Query Profile UI. |
| **7. Governance and Security** (15%) | `p6-m4`, `p8-m3` | **Partial** | **Gap:** **Unity Catalog** 3-level namespace (`catalog.schema.table`), external locations, storage credentials, and grant inheritance edge cases. |

#### B. Databricks Certified Data Engineer Professional (Updated 2025/2026 Blueprint) [6]
*(Weight percentages shown as verified ranges across 2025/2026 guide transitions [6].)*

| Official Section & Weight Range | Mapped Academy Modules | Coverage | Flagged Gaps |
|---|---|---|---|
| **Developing Code (Python & SQL)** (~22%–23%) | `p2-m1`–`p2-m4`, `p3-m1`–`p3-m3`, `p5-m1`, `p5-m2` | **Full** | Databricks notebook/wheel packaging quirks. |
| **Cost & Performance Optimization** (~13%–15%) | `p5-m2`, `p8-m1`, `p8-m3` | **Full** | Photon engine internals & Databricks cluster policies. |
| **Data Ingestion & Acquisition** (~7%–12%) | `p4-m3`, `p5-m3`, `p5-m4`, `p6-m4` | **Partial** | Auto Loader rescue-data column & schema hints. |
| **Transformation, Cleansing & Quality** (~10%–12%) | `p5-m4`, `p7-m5`, `p8-m2` | **Full (Concepts) / Partial (DLT)** | Lakeflow Declarative Pipeline expectations (`EXPECT OR DROP/FAIL`). |
| **Monitoring & Alerting** (~10%) | `p7-m5`, `p8-m4` | **Partial** | Databricks System Tables & Lakehouse Monitoring UI. |
| **Debugging & Deploying** (~10%) | `p2-m4`, `p7-m4`, `p6-m4` | **Full (CI/CD) / Partial (CLI/DABs)** | Databricks CLI, REST API & DABs target overrides. |
| **Security & Compliance** (~8%–10%) | `p6-m1`, `p8-m3` | **Full** | Databricks Secret Scopes & workspace ACLs. |
| **Data Governance** (~5%–7%) | `p6-m4`, `p8-m3` | **Partial** | Unity Catalog lineage/audit log queries. |
| **Data Modeling** (~5%–6%) | `p4-m2`, `p8-m1` | **Full** | Delta CDF (`table_changes`) syntax. |
| **Data Sharing & Federation** (~5%) | `p8-m3` | **Partial** | Lakehouse Federation connection setup & Delta Sharing recipients. |

---

## 4. Hardware Budget & Execution-Tier Notes

### 4.1 Target Machines & Browser-First Guarantee

| Machine | Specs | Role in Study Plan |
|---|---|---|
| **MacBook Air M5 (Primary)** | 16 GB unified RAM, Apple Silicon (ARM64), macOS | Runs all browser, local, and Docker container profiles smoothly (allocate Docker VM cap of 6–8 GB via OrbStack/Colima/Docker Desktop). |
| **Linux Laptop (Secondary / Constraint Target)** | **AMD Ryzen 3 3250U** (2 cores / 4 threads), **8 GB RAM**, x86_64 Linux | Runs native Docker Engine with **zero VM overhead**, but only **~4.5–5.0 GB RAM** remains free after OS (~1.3 GB) + browser (~1.2–1.5 GB). **Every single module must remain completable on this machine.** |

**Browser-First Architecture Win:** Phases **1, 2, 3, 4 (Modules 4.1–4.3), and 9 (Module 9.2 drills)** run directly inside the Academy web app via lazy-loaded Web Workers (**PGlite** for real PostgreSQL, **Pyodide** for Python, pure-TS **CLI shell**) — **zero Docker, zero JVM, and one engine worker active at a time** ([ARCHITECTURE.md](../docs/ARCHITECTURE.md)).

### 4.2 Which Topics Require Local / Container Runtime vs. Lightweight Stand-Ins

| Topic / Phase | Needs Docker / Local? | Heavy "Naive" Setup (Breaks 8 GB!) | Recommended 8 GB Ryzen 3 Setup | Est. RAM | Sources |
|---|---|---|---|---:|---|
| **PostgreSQL SQL & Internals** (Phase 3) | **No** (100% browser!) | Local Postgres + pgAdmin (~1.2 GB) | Academy built-in **PGlite** WASM worker (all 7 datasets + `EXPLAIN ANALYZE`). Optional native Linux Postgres (~150 MB) only for autovacuum/bloat inspection. | ~150–250 MB (in tab) | [26] |
| **Python, Polars, DuckDB, dbt-duckdb** (Phases 2, 4, 7.1) | **Local** (no Docker needed) | Loading 5 GB CSV into Pandas (OOMs 8 GB!) | **DuckDB** (`SET memory_limit='2GB'; SET temp_directory='/tmp/duckdb_tmp'; SET threads=2;`) and **Polars** (`lf.collect(engine="streaming")` / `lf.sink_parquet()`). Use 5–50 MB sample Parquet inputs. | 150–600 MB | [32][33] |
| **Apache Spark 4.x** (Phases 5.1, 5.2, 8.1) | **Local** (JDK 17/21 + `pyspark`) or single container | Multi-container Spark Master + 2 Workers + Jupyter (~5–7 GB) | **Spark Local Mode**: `master("local[2]")`, `spark.driver.memory=1g` (max `1536m`), `spark.sql.shuffle.partitions=4` (never default 200!), `spark.ui.enabled=true` on 5–50 MB Parquet. **Conceptual stand-in:** DuckDB SQL queries Parquet/Iceberg with identical predicate pushdown & partitioning semantics on <300 MB RAM. | 800 MB–1.5 GB (Spark) / <300 MB (DuckDB) | [32][36] |
| **Event Streaming: Kafka 4.0 vs. Redpanda** (Phases 5.3, 5.4) | **Container** (1 broker only) | 3-broker Kafka + ZooKeeper + Connect + Control Center (~6–9 GB) | **Option A — Kafka 4.0 KRaft single-node:** combined controller+broker container, `KAFKA_HEAP_OPTS="-Xmx512m -Xms256m"`, Docker `mem_limit: 1g` (zero ZooKeeper!).<br>**Option B — Redpanda dev container:** C++ zero-JVM binary using `--smp 1 --memory 1G --reserve-memory 0M --overprovisioned` (`mem_limit: 1200m`). *Honesty note:* Redpanda's production docs recommend ≥2 GiB/core + 2 MB/partition [66]; `--overprovisioned --memory 1G` is strictly for single-node learning. | 600 MB–1.1 GB | [37][66] |
| **Airflow 3.x Orchestration** (Phase 7.2) | **Local or Container** | Full `CeleryExecutor` + Redis + Postgres + Flower + 3 workers (~4.5–6 GB) | **Airflow 3 `standalone` / `LocalExecutor`:** single container (or `uv` venv), `AIRFLOW__CORE__PARALLELISM=4`, `AIRFLOW__CORE__MAX_ACTIVE_RUNS_PER_DAG=2`, Docker `mem_limit: 2g`. | 1.2–2.0 GB | [43] |
| **Local S3 & AWS Emulation** (Phases 6.1, 6.2, 7.4) | **Container** | Running full LocalStack default services + MinIO + Terraform (~4+ GB) | **Local S3 only:** Use **Garage** (~50 MB RAM, AGPLv3, distroless) [70] or **RustFS** (~150–300 MB RAM, Apache 2.0, built-in Web UI) [69]. *2026 warning:* Legacy free **MinIO** Docker Hub community images reached EOL when MinIO pivoted to commercial AIStor [68] — do not rely on unpatched `:latest` MinIO tags.<br>**AWS API emulation (S3/IAM/STS/SQS/Lambda):** **LocalStack Free Hobby Plan** (requires `LOCALSTACK_AUTH_TOKEN` from v2026.03.0+ [67]) with `SERVICES=s3,iam,sts,sqs,lambda` and `mem_limit: 1536m`. | 50–300 MB (Garage/RustFS) / 1.0–1.5 GB (LocalStack minimal) | [67][68][69][70] |
| **Cloud Warehouses** (Phase 6.3, 6.4) | **Cloud** (zero local RAM!) | Local heavyweight emulators | **BigQuery Sandbox** (free, no credit card required — ideal off-machine SQL warehouse practice on Ryzen 3!) [58], plus optional AWS Free Tier with strict $1 billing alarm [56]. | ~0 MB local | [56][58][62] |

### 4.3 Operating Rules for Content Writers & Learners on 8 GB Hardware

1. **Rule of One Heavy Stack at a Time:** Never design a lab or Compose file that launches Airflow + Spark + Kafka + LocalStack simultaneously on an 8 GB machine. Split multi-service capstones into Compose `--profile` stages (e.g., `docker compose --profile ingest up`, tear down, then `--profile transform up`) or substitute DuckDB/Garage for JVM-heavy services.
2. **Always Cap Container Memory Explicitly:** Every `docker-compose.yml` starter file provided in `projects/*.ts` MUST declare `mem_limit` (or `deploy.resources.limits.memory`) and keep combined profile memory **≤ 3.5 GB** so an 8 GB Linux host never freezes into swap thrashing.
3. **Keep Sample Datasets Compact & Realistic:** Local Spark/Kafka/dbt exercises should use deterministic **5 MB–50 MB** datasets (50k–500k rows) with realistic edge cases (skewed keys, late events, NULLs, duplicates) — big enough to demonstrate partitions, shuffles, and spills without needing 16 GB RAM.
4. **Cross-OS Portability (macOS ARM64 ↔ Linux x86_64):**
   - Pin multi-arch (`linux/amd64` + `linux/arm64`) Docker images in every Compose file so M5 MacBook Air and Ryzen 3 Linux run the exact same definitions without slow QEMU emulation.
   - Avoid BSD-only (`sed -i ''`, `date -v`) or GNU-only (`sed -i`, `date -d`) idioms in shell tasks without noting the cross-platform equivalent.
   - Use **2–4 GB swap / zram** on the 8 GB Linux laptop as an OOM safety net when experimenting with Spark or Airflow containers.

---

## 5. Checklist for Content Writers & Reviewers

Before marking any Phase file (`p1-*.ts` … `p9-*.ts`), Project (`projects/*.ts`), or Credential (`credentials.ts`) complete, verify:
- [ ] **Phase ID & module IDs** match Section 2 (`p1-foundations` … `p9-career`, 3–5 deep modules per phase).
- [ ] **Execution tier accuracy:** Every lesson's `tier` (`browser` | `local` | `container` | `cloud`) matches actual runtime capability; browser exercises strictly use `DATASETS.md` keys (`ecommerce`, `banking`, `inventory`, `employees`, `analytics`, `sales`, `logistics`, or `[]` blank DB) and keep Pyodide packages light.
- [ ] **2026 currency:** Zero references to Kafka ZooKeeper, Airflow `execution_date` legacy scheduling, Spark 2/3-only defaults without noting Spark 4 ANSI SQL, or broken unauthenticated LocalStack / EOL MinIO community `:latest` images.
- [ ] **Official citations only:** Every lesson's `references: Reference[]` uses verified canonical URLs from [SOURCES.md](./SOURCES.md) (no dead links, no grounding redirects, no blogspam).
- [ ] **8 GB hardware verification:** Every `container` / `local` project explicitly documents `hardware` notes and memory limits compatible with the Ryzen 3 3250U 8 GB laptop.
