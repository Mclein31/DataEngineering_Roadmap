---
type: project-brain
title: Data Engineering Roadmap — Changelog
project: DataEngineering_Roadmap
last_updated: 2026-12-05
---

# 📜 Data Engineering Roadmap — Changelog

## [2.3.0] - 2026-12-05 — Hosted on Vercel, automatic sync (`academy/`)
### Added
- **Vercel deploy**: https://data-engineering-academy-iota.vercel.app, static, deployed on every push to `main` (Root Directory `academy`). See DECISIONS 2026-12-05.
- **Automatic sync** (`src/state/autoSync.ts`): once a sync file is connected, the app syncs when it opens, 5 s after the last change and when it is hidden or closed. It never prompts by itself; when the browser has dropped file access it pauses, and a "Sync paused – click to resume" button in the top bar (or "Sync now") asks again. The store's new `onLocalChange` signal skips changes made by a sync's own merge, so a sync never schedules another. Tested with fake timers and end to end in Chromium against an OPFS file.
### Changed
- **Reset all progress** also disconnects the sync file, because the next automatic sync would otherwise merge the old progress back in (the file itself is kept).
- The "cannot keep a sync file" message and the README name the Brave flag (`brave://flags/#file-system-access-api`); the README no longer suggests keeping the sync file in this public repository.
### Fixed
- `@types/node` is a declared devDependency; the type check had only passed on the Mac through a stray `~/node_modules/@types/node`.

## [2.2.0] - 2026-12-03 — Academy second follow-up round (`academy/`)
Closed the open list left by 2.1.0. The Obsidian vault is unchanged by owner decision.
### Added
- **Phase 5 Catalyst / Tungsten walkthrough** built from real Spark 4.3.0 `explain("formatted")` output (pushdown, pruning, exchanges, partial/final aggregates, broadcast vs sort-merge join, whole-stage codegen, AQE), plus a graded exercise that parses a plan. P5 `estimatedHours` 40 → 55 (arithmetic in `AUDIT_P5_P8.md`).
- **Storage protection panel** (Profile → Settings; `src/pwa/StoragePanel.tsx`, `persistence.ts`): shows the real `navigator.storage.persisted()` answer, browser-specific steps, "Ask the browser again" and "Export progress now". Observed in headed Chrome: `http://localhost` is never granted persistence; `http://127.0.0.1` is granted after site engagement. The preview server is now pinned to `127.0.0.1:4173` (`vite.config.ts`, `strictPort`), and the README and SETUP use that address.
- **`academy/research/FACTS_2026-12.md`**: version baseline (product, current version, source, what the academy says, action) for the 2027-06-01 review.
### Changed
- **Iceberg REST catalog: Apache Polaris 1.9.1** replaces `tabulario/iceberg-rest:1.6.0` (unmaintained since 2024) and `apache/iceberg-rest-fixture` (a test fixture) in the P8 lesson and the lakehouse project. Tested with RustFS 1.0.7 from PyIceberg 0.11.1, DuckDB 2.0.1 and PySpark 4.1 (`STORAGE_STATUS.md` section 6).
- **Version sweep**: Kafka images to `apache/kafka:4.4.0` (4.0 is end of life), Debezium `3.7.1.Final`, Postgres project images to `17-alpine`, LocalStack `2026.11` (auth token required), Terraform 1.17.3, GitHub Actions unified (checkout@v7, setup-python@v7, setup-uv@v10.4.2, configure-aws-credentials@v6, setup-terraform@v4), dbt v1/v2 status rewritten (v2.0 GA 2026-09-14), Polars 2.2 and DuckDB 2.0 named for local installs.
- **Credentials**: 49 (LFS169 retired, its page redirects to "Course Inactive"); EDB renamed; eight URLs fixed or moved. `research/CREDENTIALS.md` synced.
- **Browser tests run without internet**: Pyodide and Mermaid are served from local files, every other outside request is blocked and fails the test, and exercises are found by id (`e2e/registry.ts`). 12 tests.
### Verified (2026-12-03)
`npx tsc -b` clean; vitest 21 files, 313 tests; `validate:content` 351 ok, 0 failed, 3 skipped (host lacks pydantic, polars, duckdb); `validate:pyodide` 152 of 152; `test:e2e` 12 of 12 with no outside requests. The new storage panel and the Phase 5 timeline diagram were checked in a browser.

## [2.1.0] - 2026-12-03 — Academy follow-up round (`academy/`)
Worked through the open items in `TODO.md` ("Academy: open items"); committed 2026-12-03. The vault is unchanged. The 2.0.0 counts below are superseded by these.
### Added
- **Curriculum growth**: now **9 phases, 40 modules, 153 lessons** (was 149), **1,396 questions** (704 inline, 494 module quiz, 198 exam), **335 curriculum exercises** (274 in lessons, 35 module assignments, 26 exam) plus 18 project autogrades = **353 graded items** (175 SQL, 151 Python, 27 CLI). Lesson tiers: 115 `browser`, 17 `local`, 14 `container`, 7 `cloud`. About 239,000 words of teaching text (text and callout blocks; the earlier "about 201,000" used a different count). No lesson is under 1,200 words; 65 are between 1,200 and 1,500 (depth over padding).
- **Phase 4 audit** (`academy/research/AUDIT_P4.md`): three new lessons (Phase 4 is now 16); 85 of 86 links return 200, the other is a placeholder. All nine phases now have an audit.
- **New lessons and coverage**: P7 "Airflow vs other orchestrators" (`p7/m2-l4-orchestrators.ts`); graded Polars and DuckDB exercises in P2; a graded retention-cohort SQL exercise in P3 (`p3-ex-retention-cohorts`); P5 event-time and watermarks lesson deepened; a Flink-vs-Spark decision section in P8.
- **Lesson depth**: P1, P2 (11 lessons), P3, P4, P5, P7 and P9 deepened. P2 and P7 exams extended for their new lessons; P8 module quizzes and exam now cover the three new P8 lessons.
- **Pydantic v2 and `asyncio` exercises are now graded.** The Python engine rewrites a module-level `asyncio.run(...)` to `await` (`src/engines/python/asyncRewrite.ts`); capability table in `academy/docs/PYTHON_ENGINE.md`.
- **`npm run validate:pyodide`** (`scripts/validate-pyodide.ts`, Node plus `pyodide@0.27.2` as a devDependency, cache in `academy/.pyodide-cache`, gitignored): grades every Python item on the app's real runtime. 151 of 151 pass in about 12 s.
- **`npm run test:e2e`** (Playwright, Chromium, run against the production build served by `vite preview`; `academy/e2e/`): 11 of 11 pass in about 40–55 s. Covers SQL timeout and recovery, the 3-session LRU notice, the IndexedDB playground across a reload, a Pyodide run and its timeout, the CLI, and an offline reload.
- **Offline priming** (`src/pwa/offline.ts`, `OfflinePanel.tsx`; Profile → Settings → Offline use → Make available offline): shows the plan and sizes, downloads about 53 MB (about 210 MB stored), and verifies 157 files in Cache Storage. Checked with the network off: a pandas exercise ran and graded, a Mermaid diagram rendered and SQL ran.
- **`academy/research/STORAGE_STATUS.md`**: dated record of the MinIO status check and the RustFS choice.
### Changed
- **MinIO replaced by RustFS 1.0.7 everywhere** (`rustfs/rustfs:1.0.7`, amd64 and arm64, Apache-2.0): every lesson, project and doc now uses one local S3. MinIO appears only as a dated status note in P6 and P4. Re-verified: the `minio/minio` GitHub repo is archived and has no Docker Hub images (source only). The vault still says MinIO.
- **Airflow pins aligned to 3.4.0** (`apache/airflow:3.4.0-python3.12`). `estimatedHours`: P7 45 → 48, P8 36 → 40 (arithmetic in `AUDIT_P5_P8.md`).
- All bundled quizzes split into interleaved blocks: Phase 9, `p2-modules-envs-typing`, `p2-csv-json`, `p3-postgres-local-admin` and `p8-m3-l2-rbac-abac-rls-masking`. No bundled quiz is left app-wide.
- **Content chunk measured, not split.** With 4x CPU throttle the single chunk costs about 106 ms of main-thread compile and evaluate and about 12 MB of heap, under the 300 ms / 20 MB bar. Method, numbers and revisit triggers are in `academy/docs/ARCHITECTURE.md` ("Performance"); see [[DECISIONS]].
- Brain: `PROJECT_CONTEXT.md` (counts, validation, how to run), `ARCHITECTURE.md` (section 5), `DECISIONS.md` (five new entries), `TODO.md` (open list rewritten), `NOTES.md`, `FLOW.json`; `_BRAIN/PROJECT_STATUS.md` and `PROJECT_INDEX.md` updated.
### Verified (2026-12-03)
- `npm run validate:content`: 350 ok, 0 failed, 3 skipped of 353. The skipped three (pydantic, polars, duckdb exercises) need packages the host CPython lacks; `validate:pyodide` covers them.
- `npm run validate:pyodide`: 151 of 151 Python items. `npx vitest run`: 20 files, 299 tests. `npm run test:e2e`: 11 of 11. `npx tsc -b` clean. The nine Phase 9 SQL exercises that were first validated on stand-in seeds now pass on the real dataset registry (21 of 21 in that set).
- `vite build`: entry chunk 104 KB gzip (budget 250 KB); content chunk 5.0 MB raw, 1.63 MB gzip.
### Closed from `TODO.md`
Python validated on Pyodide; Phase 9 stand-in seeds; no automated worker-layer browser test; content chunk split (decided against, with numbers); offline priming; lesson depth; Phase 9 and other bundled quizzes; P2/P7 exams; missing P7/P2/P3 coverage; Pydantic and asyncio read-only examples; P5/P8 audit follow-ups; Phase 4 audit; MinIO re-verification.

## [2.0.0] - 2026-12-03 — Data Engineering Academy (`academy/`)
Brain updated 2026-12-03 from `academy/` as built and committed that day. The vault itself is unchanged.
### Added
- **Academy web app** in `academy/`: local-first, interactive learning app (React 18 + Vite 5 + TypeScript, plain CSS tokens adapted from the AdvanCare website, light and dark themes, installable PWA with an offline service worker). Pages: dashboard, roadmap, phase / module / lesson views, timed phase exams, spaced-repetition review, profile, practice playgrounds (SQL, Python, CLI, pipelines, challenges), projects catalogue / workspace / portfolio, certifications.
- **Curriculum**: 9 phases, 40 modules, 149 lessons, 1,243 questions (594 inline, 467 module, 182 exam), 315 graded exercises (154 SQL, 134 Python, 27 CLI), 18 projects with autogrades, 50 verified credentials (all `costVerifiedOn` 2026-12-02). Lesson tiers: 112 `browser`, 16 `local`, 14 `container`, 7 `cloud`.
- **Three in-browser engines**: PGlite (real PostgreSQL) with seven deterministic datasets and `EXPLAIN`; Pyodide 0.27.2 in a worker with timeouts and the network blocked; a simulated POSIX shell with an in-memory `git`.
- **Progress system**: IndexedDB store, SM-2 spaced repetition, weak-area tags, XP, streaks, achievements, study timer, notes and bookmarks; Export / Import JSON and a File System Access sync file with per-record merge and `sanitizeSnapshot` for untrusted imports.
- **Docs and research**: `academy/docs/` (ARCHITECTURE, SQL_ENGINE, PYTHON_ENGINE, CLI_ENGINE, DATASETS, EXECUTION_TIERS, SETUP) and `academy/research/` (CURRICULUM blueprint, SOURCES, CREDENTIALS, and audits AUDIT_P1_P6_P9, AUDIT_P2_P7, AUDIT_P3, AUDIT_P5_P8, all dated 2026-12-02/03).
- **Validation**: `src/content/content.test.ts` (structure) and `scripts/validate-content.ts` (behaviour: starter fails, solution scores 1). Run 2026-12-03: 333 of 333 pass (162 SQL, 144 Python, 27 CLI). 17 Vitest test files.
- **Phase 5/8 audit** (`academy/research/AUDIT_P5_P8.md`): three new Phase 8 lessons (catalog sharing, ML/GenAI data, case studies and ADRs), seven deepened Phase 5 lessons (Kafka KIP-848, transactions, Spark 4.x streaming state), two dead links replaced; 90 of 91 links return 200 (the other is a `.example` placeholder in code). Phase 4 has had no audit.
### Changed
- `.gitignore` now excludes `academy/node_modules/` and `academy/dist/`.
- Brain: `PROJECT_CONTEXT.md` (project is now vault + app, counts, how to run), `ARCHITECTURE.md` (new section 5), `DECISIONS.md` (nine academy decisions), `TODO.md` (open academy items). `_BRAIN/` index, status board and cross-project map updated for the app and its AdvanCare design reuse.
### Notes
- The vault's 186 Markdown files, lessons and wikilinks are unchanged. The academy replaced MinIO with RustFS / Garage in its own lessons (community MinIO image EOL); the vault still says MinIO.

## 2026-11-15 — Brain cleanup
- Verified counts against the vault: 186 Markdown files, 137 lessons (all with the 9 required sections), 14 Mermaid diagrams. Corrected the directory count (23, not 22) and the wikilink count (903 after the 2026-11-09 resource links; 12 intentional example links do not resolve).
- Added study progress (not started) to `PROJECT_CONTEXT.md` and a repository-layout section to `ARCHITECTURE.md`.
- Created `DECISIONS.md` (curriculum paradigm moved from `PROJECT_CONTEXT.md` with original wording, plus vanilla-Markdown and macOS-first decisions), `NOTES.md` (link-audit gotchas) and a one-line `TODO.md`. FLOW.json validated, no changes.

## 2026-11-09 — Study resources linked (from git log)
- **Changed**: Linked study resources from the weekly plan (`Home.md`), the five project READMEs and `Resource Library.md` (`5c28148`).

## [1.0.1] - 2026-09-23
### Changed
- **Strict macOS-First Compliance Audit**: Verified that 100% of curriculum lessons, exercises, capstone projects, and setup guides treat macOS (Apple Silicon & Intel) as the primary and supported workstation.
- **Removed OS Switching Friction**: Confirmed zero requirements for Ubuntu, Linux VMs, WSL, or dual-booting.
- **macOS vs Linux Tooling Nuances**: Added explicit macOS BSD vs GNU differences to lessons:
  - `LNX-01`: macOS default Zsh login shell (`~/.zshrc`) vs Bash script execution, and Activity Monitor.
  - `LNX-03`: BSD `sed -i ''` syntax vs GNU `sed -i`, and `brew install gnu-sed` (`gsed`) option.
  - `LNX-04`: Portable `#!/usr/bin/env bash` shebang and Homebrew Bash 5+ guidance.
  - `LNX-05`: macOS Full Disk Access permissions for `/usr/sbin/cron` and `launchd` architectural comparison.
  - `LNX-06`: macOS native `lsof -nP -iTCP:<PORT> -sTCP:LISTEN` standard vs unsupported Linux `netstat -tulpn`.
- **Software Setup Guide**: Added prominent "macOS-First Architecture & Operating Principles" banner to `Software Setup.md`.

## [1.0.0] - 2026-09-23
### Added
- **Full Vault Construction Completed**: Physically constructed all 22 required directories and 186 Markdown documents.
- **Curriculum Architecture**: Authored 137 modular, production-grade lesson files across Modules 02 through 17. Every lesson includes complete YAML frontmatter, objective, deep concepts, curated resources, practice tasks, Definition of Done completion criteria, macOS compatibility tables, notes, and bidirectional wikilinks.
- **Interactive Dashboard**: Built Command Center (`Home.md`), `Daily Log.md`, `Weekly Review.md`, and 40-skill `Skill Matrix.md`.
- **Roadmap & Progression**: Authored Master Roadmap with Mermaid flowcharts, 12-Month execution schedule, Weekly Study System, and Phase 1–5 overview guides.
- **Capstone Projects**: Engineered complete specifications, architecture blueprints, and verification checklists for 5 portfolio projects (Local Modern ELT, Scalable Lakehouse Spark Iceberg, Real-Time Streaming Ingestion, Production Cloud Platform Terraform, Converged Enterprise Lakehouse).
- **Certifications**: Created comprehensive study and preparation tracks for AWS Certified Data Engineer (DEA-C01), Databricks Certified Data Engineer Associate, and Microsoft Fabric Data Engineer (DP-700).
- **Interview Preparation**: Authored 50 High-Frequency SQL Drills, Python Data Wrangling Coding Bank, Systems Internals Question Defense, Behavioral STAR Incident Stories, Portfolio Presentation Playbook, and 30-point Job-Ready Checklist.
- **Resources**: Established central Resource Library (RES-01 to RES-23), macOS Software Setup Guide, Books & PDFs, Official Documentation index, and Practice Platforms directory.
- **Templates**: Standardized Lesson, Project, Weekly, Monthly, and Resource Templates in `99 - Templates/`.
- **Mermaid Diagrams**: Embedded 14 syntactically verified architectural diagrams across the curriculum and capstone projects.
- **Integrity Verification**: Audited vault with 100% passing tests: 0 broken wikilinks across 891 links, 0 placeholders, 100% macOS compatibility.
