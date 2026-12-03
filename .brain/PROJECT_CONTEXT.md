---
type: project-brain
title: Data Engineering Roadmap — Project Context
project: DataEngineering_Roadmap
status: active
tags:
  - project
  - data-engineering
  - roadmap
  - obsidian
  - curriculum
  - production
  - academy
  - react
  - local-first
last_updated: 2026-12-03
---

# 🛠️ Data Engineering Master Roadmap — Project Context

## 📌 Overview & Purpose
This project has two parts that share one repository:

1. **The vault (source material).** The **Data Engineering Master Roadmap Obsidian Vault** is a production-grade, 2026-aligned curriculum, operational knowledge hub, and study system designed to take an engineer from foundational software literacy to a job-ready Junior/Mid-level Data Engineer capable of building reliable, distributed, and governed data platforms. It is built strictly in **Vanilla Markdown** for Obsidian, with zero required third-party plugins, zero automation dependencies, and 100% native macOS compatibility (Apple Silicon & Intel). It emphasizes a **free-first, local-first** architecture (using LocalStack, MinIO, DuckDB, Polars, Docker, and Kafka KRaft) to ensure zero accidental cloud billing during student practice. The vault is not edited by the academy work; it is the source material the academy draws on.
2. **The Data Engineering Academy (`academy/`, added 2026-12-02/03).** A local-first, Coddy.tech/DataCamp-style interactive learning web app: written lessons, quizzes, timed phase exams, graded coding exercises and portfolio projects that run entirely in the browser (real PostgreSQL via PGlite, Python via Pyodide, a simulated Linux shell), with progress kept on the learner's device. Built for the learner's two machines: a MacBook Air M5 (16 GB) and an old Linux laptop (Ryzen 3 3250U, 8 GB). No server and no account are needed to study. Design is adapted from the AdvanCare website (see [[ARCHITECTURE]] and [[DECISIONS]]).

---

## 🎯 Current Status
- **Vault**: `100% Production Ready` (built 2026-09-23; study resources linked from the weekly plan and project READMEs on 2026-11-09). 186 Markdown files (excluding `.brain/` and `academy/`), 137 lessons with the 9 required sections (verified 2026-11-15), 5 capstone project specs, 14 Mermaid diagrams, 903 wikilinks (12 intentional example links do not resolve, see [[NOTES]]).
- **Academy**: first build complete and committed on 2026-12-03 (all under `academy/`). Counts below were taken from `src/content` and from `npx vite-node scripts/validate-content.ts` on 2026-12-03:
  - **9 phases, 40 modules, 146 lessons** (about 193,000 words of lesson text). Lesson tiers: 109 `browser`, 16 `local`, 14 `container`, 7 `cloud`.
  - **1,217 questions**: 568 inline, 467 end-of-module, 182 phase-exam.
  - **311 curriculum exercises** (154 SQL, 130 Python, 27 CLI): 250 inside lessons, 35 module assignments, 26 phase-exam exercises. Plus **18 project autogrades**, one per project.
  - **18 projects** (5 beginner, 6 intermediate, 7 advanced; tiers: 7 `local`, 6 `container`, 3 `cloud`, 2 `browser`), each with starter files, tasks, rubric and an autograde.
  - **50 verified credentials** (25 free, 7 affordable, 18 paid), all with `costVerifiedOn` 2026-12-02.
  - **Behavioural validation: 329 / 329 exercises and autogrades OK** (starter fails, solution scores 1; 134 s). 17 Vitest test files cover engines, state/sync, content structure, PWA registration and UI models.
  - **Bundle** (last `dist/` build, 2026-12-03): initial JS `index` chunk about 103 KB gzip (budget 250 KB); lazy `content` chunk about 1.45 MB gzip (4.5 MB raw); PGlite `pglite.wasm` 9.5 MB + `pglite.data` 6.3 MB fetched once on first SQL use.
- **Study Progress**: Not started in the vault: no lesson `## Status` box is ticked and the Home dashboard sprint is Phase 1, Month 1, Week 1. Academy progress lives in the browser's IndexedDB (per browser profile), not in the repo, so this brain cannot see it.
- **Repository**: Local git repo (no remote recorded in the brain). The `.gitignore` excludes `academy/node_modules/` and `academy/dist/`.

---

## ▶️ How to Run the Academy
From `academy/` (Node 20+; details and per-OS Node install in `academy/README.md`):
```bash
npm install
npm run dev        # Vite dev server, usually http://localhost:5173
npm run build && npm run preview   # production bundle + service worker (offline needs this, not dev)
npm test           # Vitest suites
npm run typecheck  # tsc -b
npx vite-node scripts/validate-content.ts   # behavioural exercise validation, about 2 min
```
Use a Chromium browser if you want the one-click sync file (File System Access API); Firefox and Safari use Export / Import JSON. Visit once online and open a Python exercise so the service worker caches Pyodide before going offline.

## 🗺️ Where Things Are
| What | Path |
| :--- | :--- |
| App overview, run instructions, security model | `academy/README.md` |
| App contracts and hardware budget | `academy/docs/ARCHITECTURE.md` |
| SQL / Python / CLI engine specs | `academy/docs/SQL_ENGINE.md`, `PYTHON_ENGINE.md`, `CLI_ENGINE.md` |
| Practice datasets, execution tiers, local tool setup | `academy/docs/DATASETS.md`, `EXECUTION_TIERS.md`, `SETUP.md` |
| Content contract (Phase, Module, Lesson, Project, Credential) | `academy/src/content/types.ts` |
| Engine contract | `academy/src/engines/types.ts` |
| Curriculum text | `academy/src/content/phases/p1-foundations.ts` … `p9-career.ts` (modules in `p1/` … `p9/`) |
| Projects, credentials | `academy/src/content/projects/`, `academy/src/content/credentials.ts` |
| Progress store, SM-2 review, achievements, sync | `academy/src/state/` |
| Design tokens (from the AdvanCare website) and fonts | `academy/src/styles/tokens.css`, `academy/src/assets/fonts/` |
| Research and audits (curriculum blueprint, sources, credentials, three content audits) | `academy/research/` |
| Content validation | `academy/src/content/content.test.ts` (structure), `academy/scripts/validate-content.ts` (behaviour), `academy/scripts/README.md` |

---

## 💻 Technical Foundation & 2026 Modern Paradigm
The app stack is React 18 + Vite 5 + TypeScript with plain CSS tokens, PGlite, Pyodide and IndexedDB (see [[ARCHITECTURE]]). The curriculum's ordering and tooling choices (single-node ELT before Spark, Iceberg before distributed compute, Kafka KRaft only, Airflow 3.x assets, local AWS emulation, macOS-first) are recorded with their rationale in [[DECISIONS]].

---

## 📂 Vault Hierarchy (23 Root Directories: `00`–`21` plus `99`; the app lives in `academy/` beside them)
- `00 - Dashboard`: Command Center (`Home.md`), `Daily Log.md`, `Weekly Review.md`, `Skill Matrix.md`
- `01 - Roadmap`: Master Roadmap, 12-Month Plan, Weekly Study System, Phase 1–5 Guides
- `02 - Foundations`: POSIX CLI, Streams, Bash, Git internals (10 lessons)
- `03 - Python`: Python 3.12+, uv, Typing, Pydantic, Polars, Pytest (14 lessons)
- `04 - SQL`: Window functions, CTEs, Execution plans, Indexing (14 lessons)
- `05 - Databases`: OLTP vs OLAP, WAL, MVCC, Pages, B-Trees (6 lessons)
- `06 - Data Modeling`: Kimball Star Schema, 3NF, SCD Types 1–6, Medallion Architecture (8 lessons)
- `07 - Modern ELT & dbt`: DuckDB, dbt-core, Jinja, Schema testing, Incremental models (10 lessons)
- `08 - Data Warehousing`: Snowflake architecture, BigQuery, Clustering, Cost governance (6 lessons)
- `09 - Data Lakes & Lakehouse`: Parquet columnar internals, Apache Iceberg, Delta UniForm, Catalogs (8 lessons)
- `10 - Apache Spark`: Spark 4.0, PySpark, Catalyst optimizer, AQE, Structured Streaming (12 lessons)
- `11 - Airflow & Orchestration`: Airflow 3.x TaskFlow, `@asset` scheduling, Dynamic DAGs (9 lessons)
- `12 - Kafka & Streaming`: Kafka 4.0 KRaft mode, Schema Registry, Exactly-Once Processing (9 lessons)
- `13 - Cloud`: AWS IAM, S3 storage tiers, Athena, Glue Catalog, EMR Serverless (6 lessons)
- `14 - DevOps & Infrastructure`: Multi-stage Docker, Compose, Terraform modular state, GitHub Actions CI/CD (8 lessons)
- `15 - Data Quality & Observability`: Soda Core, Great Expectations, Data Contracts, OpenLineage, Marquez (6 lessons)
- `16 - Data Governance & Security`: RBAC/ABAC, Column masking, Row-level security, KMS encryption, GDPR erasure (5 lessons)
- `17 - System Design`: Capacity math, Idempotency, Lambda vs Kappa, Real-world case studies (6 lessons)
- `18 - Projects`: 5 Capstone specifications, architectural blueprints, and verification checklists (16 files)
- `19 - Certifications`: Study guides for AWS DEA-C01, Databricks Associate, Microsoft Fabric DP-700 (4 files)
- `20 - Interview Preparation`: 50 SQL drills, Python coding bank, Systems defense, STAR stories, Portfolio playbook, 30-point Job-Ready Checklist (7 files)
- `21 - Resources`: Resource Library (RES-01 to RES-23), Software Setup, Books, Documentation, Practice Platforms (5 files)
- `99 - Templates`: Lesson, Project, Weekly, Monthly, and Resource Templates (5 files)
