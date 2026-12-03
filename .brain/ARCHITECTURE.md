---
type: project-brain
title: Data Engineering Roadmap — Architecture & Design
project: DataEngineering_Roadmap
last_updated: 2026-12-03
---

# 🏛️ Vault & Academy Architecture

Sections 1–4 describe the Obsidian vault. Section 5 describes the Academy web app in `academy/`.

## 1. Information Architecture
The vault is organized into a modular, progressive structure supporting both linear study (Phase 1 through Phase 5) and random-access reference (Dashboard, Resources, Certifications, Interview Prep).

```text
                           ┌───────────────────────────┐
                           │      00 - Dashboard       │
                           │   (Home, Logs, Matrix)    │
                           └─────────────┬─────────────┘
                                         │
                   ┌─────────────────────┴─────────────────────┐
                   ▼                                           ▼
       ┌───────────────────────┐                   ┌───────────────────────┐
       │     01 - Roadmap      │                   │ 18 - 21 Reference Hub │
       │  (Phases, 12 Months)  │                   │ (Projects, Certs, QA) │
       └───────────┬───────────┘                   └───────────────────────┘
                   │
                   ▼
       ┌────────────────────────────────────────────────────────┐
       │          Curriculum Modules (02 through 17)            │
       │   137 Granular Lessons with Metadata & DoD Criteria    │
       └────────────────────────────────────────────────────────┘
```

## 2. Note Structure & Frontmatter Schema
Each curriculum note conforms to a strict 9-section template with YAML frontmatter:
```yaml
---
id: LNX-01
title: Shell Navigation and Permissions
phase: Phase 1
module: Module 02: Systems Foundations, Linux & Git
aliases:
  - LNX-01
---
```
### Required Sections (all 137 lessons comply, verified 2026-11-15):
1. `## Status`: Checkbox tracker (`Not Started`, `In Progress`, `Completed`)
2. `## Objective`: Measurable technical capability
3. `## Concepts`: In-depth theoretical and low-level mechanics
4. `## Learning Resource`: Curated primary material with metadata and official URLs
5. `## Practice`: Terminal or coding exercises
6. `## Completion Criteria`: Definition of Done (DoD) verification checklist
7. `## Software / Tools`: macOS compatibility table (Apple Silicon/Intel, Free status, brew commands)
8. `## Notes`: Architecture diagrams, reference implementations, and production gotchas
9. `## Related Lessons`: Bidirectional links to prerequisites and subsequent lessons

## 3. Tooling & Platform Compatibility
- **OS**: macOS Sonoma & Sequoia (Native Apple Silicon ARM64 & Intel x86_64)
- **Local Emulation**: Docker Compose, LocalStack (AWS APIs), MinIO (S3 object storage)
- **Programming & Analysis**: Python 3.12+, uv package manager, Polars, DuckDB, PyArrow, Pytest
- **Orchestration & Streaming**: Apache Airflow 3.x, Apache Kafka 4.0 (KRaft mode)
- **Transformation & Lakehouse**: dbt-core, Apache Iceberg, Delta Lake UniForm, Apache Spark 4.0

## 4. Repository Layout
- The repo root is the vault: 23 content folders, `.obsidian/` (workspace state files gitignored), `.brain/` (this operational layer) and `.gitignore`.
- `academy/` (added 2026-12-02/03) is a separate Vite app inside the same repo. It reads nothing from the vault at runtime; its content was written as TypeScript from the vault plus new research (`academy/research/`). `academy/node_modules/` and `academy/dist/` are gitignored.
- `.brain/FLOW.json` is the project map used by Jarviee Project Maps.

## 5. Academy App Architecture
Full detail lives in `academy/docs/` (start with `ARCHITECTURE.md`); this is the map.

```text
 Browser (no server)
 ┌──────────────────────────────────────────────────────────────────────┐
 │ UI  React 18 + react-router (HashRouter) + plain CSS tokens          │
 │   pages/  components/{layout,content,workbench,ui}                   │
 ├───────────────┬───────────────────────────┬──────────────────────────┤
 │ content/      │ engines/ (lazy-loaded)    │ state/                   │
 │ typed TS data │  sql    PGlite in Worker  │ IndexedDB (idb-keyval)   │
 │ phases,       │  python Pyodide in Worker │ SM-2 review, XP, streaks │
 │ projects,     │  cli    pure-TS shell     │ achievements, sync.ts    │
 │ credentials   │         (main thread)     │ export/import + sync file│
 ├───────────────┴───────────────────────────┴──────────────────────────┤
 │ public/sw.js  service worker: shell, PGlite assets, pinned CDN runtimes │
 └──────────────────────────────────────────────────────────────────────┘
```

- **Stack.** React 18, Vite 5, TypeScript, react-router with `HashRouter` (works from any static host), CodeMirror 6 editor, `marked` for lesson Markdown, `idb-keyval`. Plain CSS; tokens in `src/styles/tokens.css`. Mermaid is lazy-loaded from a pinned CDN only when a diagram is on screen.
- **Layers and contracts.** Two fixed TypeScript contracts decouple the layers: `src/content/types.ts` (Phase → Module → Lesson with ordered blocks of `text` / `callout` / `quiz` / `exercise`; Project; Credential) and `src/engines/types.ts` (SQL, Python and CLI engines, their graders and result types). UI code reaches an engine only through the lazy loaders in `src/components/workbench/engines.ts`, so each engine is its own chunk loaded when an exercise opens.
- **Engines** (all in the browser, no host access, at most one worker at a time):
  - `sql/`: real PostgreSQL via PGlite in a module Web Worker; seven deterministic datasets (`ecommerce`, `banking`, `inventory`, `employees`, `analytics`, `sales`, `logistics`) generated from a seeded PRNG, so every learner and every grader run sees the same rows; 3-session LRU, 10 s timeout by terminating the worker, a persistent playground database in IndexedDB. Grading always runs on a throwaway database. See `docs/SQL_ENGINE.md`, `docs/DATASETS.md`.
  - `python/`: Pyodide 0.27.2 (CPython 3.12, pandas 2.2) from a pinned jsDelivr URL in a Web Worker; virtual files under `/home/pyodide`; 10 s hard timeout by `terminate()`; `fetch`/`XMLHttpRequest`/`WebSocket`/`EventSource` replaced by throwing stubs while learner code runs. `src/engines/python/asyncRewrite.ts` rewrites a module-level `asyncio.run(...)` to `await`, so asyncio and Pydantic v2 examples are graded exercises (capability table in `docs/PYTHON_ENGINE.md`).
  - `cli/`: synchronous pure-TypeScript POSIX shell and in-memory filesystem (pipes, redirection, globbing, scripts, `awk`/`sed`/`grep`/`find`, simulated `git`); no `eval`, loop cap 10,000, call depth 64, `curl` blocked. See `docs/CLI_ENGINE.md`.
- **State and sync.** Everything the learner does (lesson completion, quiz attempts, exercise best scores and drafts, project submissions, notes, bookmarks, SM-2 review cards, study log, XP, streaks, achievements, settings) is stored in IndexedDB. Between machines: Export / Import JSON in any browser, or a sync file via the File System Access API (Chromium). `src/state/sync.ts` rebuilds every imported snapshot field by field (`sanitizeSnapshot`, which also strips `__proto__`-style keys) and merges per record by `updatedAt`: completions only move forward, the earliest `solvedAt` and highest `bestScore` win, and daily study-log values take the max, so repeated syncs never double-count.
- **Offline.** `public/sw.js` (plain JS, registered only in production builds): navigations network-first with cached `index.html` fallback; content-hashed `./assets/*` cache-first; other same-origin GETs stale-while-revalidate; pinned Pyodide 0.27.2 and Mermaid 11.4.1 CDN files cache-first; runtime caches capped at about 150 MB. The first visit must be online. **Offline priming** (`src/pwa/offline.ts`, `src/pwa/OfflinePanel.tsx`; Profile → Settings → Offline use → Make available offline) fetches the pinned CDN files and app assets on request: about 53 MB download, about 210 MB stored, 157 files verified in Cache Storage. Offline only works in production builds.
- **Execution tiers.** Every lesson and project carries `browser | local | container | cloud`. Browser-tier work is graded in the app; `local`/`container`/`cloud` work (Spark, dbt, Kafka, Terraform, cloud accounts) ships as lessons plus starter files, with setup in `docs/SETUP.md`.
- **Hardware budget** (8 GB Ryzen 3 3250U Linux laptop): initial JS under 250 KB gzip (measured 104 KB on 2026-12-03), engines loaded only when used, one worker at a time, no continuous animations. The lazy `content` chunk (153 lessons) is 5.0 MB raw, 1.63 MB gzip and stays one chunk: with 4x CPU throttle it costs about 106 ms main-thread and about 12 MB heap, under the 300 ms / 20 MB bar (method and revisit triggers in `academy/docs/ARCHITECTURE.md`, "Performance"; see [[DECISIONS]]). Local object storage in every lesson and project is one RustFS container (`rustfs/rustfs:1.0.7`), not MinIO.
- **Content validation (three layers).** `src/content/content.test.ts` checks structure: ids unique, answers in range, hints and solutions present, dataset keys real, rubrics sum to 100, references are https, credentials consistent. `scripts/validate-content.ts` checks behaviour: every lesson, assignment and exam exercise plus every project autograde (353 items) is graded by the app's own graders; the starter must fail and the solution must score 1 (`npm run validate:content`: 350 ok, 0 failed, 3 skipped on 2026-12-03; Python runs on host `python3`, which lacks pydantic, polars and duckdb). `scripts/validate-pyodide.ts` (`npm run validate:pyodide`, Node with `pyodide@0.27.2`, cache in `academy/.pyodide-cache`) grades all 151 Python items on the app's real runtime in about 12 s and is the authority for Python. Unit tests: 20 Vitest files, 299 tests.
- **Browser e2e.** `academy/e2e/` (`npm run test:e2e`, Playwright on Chromium against the production build served by `vite preview`): 11 tests for SQL timeout and recovery, the 3-session LRU notice, the IndexedDB playground across a reload, a Pyodide run and timeout, the CLI and an offline reload. Python tests need internet.
- **Audits.** Every phase has a dated audit in `academy/research/` (`AUDIT_P1_P6_P9`, `AUDIT_P2_P7`, `AUDIT_P3`, `AUDIT_P4`, `AUDIT_P5_P8`); `STORAGE_STATUS.md` records the MinIO / RustFS check.
- **Design.** Based on the AdvanCare website (`AdvanCare/website/src/styles/tokens.css`, `main.css`): paper / ink / teal palette, Bricolage Grotesque display and Instrument Sans body (woff2 files copied into `academy/src/assets/fonts/`), 160–240 ms ease-out-quart motion, light and dark themes, `prefers-reduced-motion` respected. The copy is one-way; the two projects share no code at build time (see `_BRAIN/CROSS_PROJECT_MAP.md`).
