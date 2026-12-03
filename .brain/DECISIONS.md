---
type: project-brain
title: Data Engineering Roadmap — Decisions
project: DataEngineering_Roadmap
last_updated: 2026-12-03
---

# ⚖️ Data Engineering Roadmap — Decisions

Created 2026-11-15 during the brain cleanup. The entries below were not new decisions: they were already stated in `PROJECT_CONTEXT.md` ("Technical Foundation & 2026 Modern Paradigm") and `CHANGELOG.md` 1.0.1, and are moved here so each has one home. Dates are the vault build date from git (`a61b182`, 2026-09-23). The five paradigm entries keep their original wording.

## 2026-09-23 — Curriculum ordering and tooling paradigm

1. **Modern ELT (dbt + DuckDB) Precedes Distributed Spark**: Single-node processing (DuckDB, Polars) handles sub-terabyte workloads with 90% less infrastructure overhead.
2. **Open Table Formats (Apache Iceberg) Before Distributed Compute**: Understanding metadata trees (snapshots, manifests, manifest lists) makes Spark partition tuning and write modes intuitive.
3. **Kafka KRaft Exclusivity**: Apache Kafka 4.0 removed ZooKeeper; event architectures are taught purely under KRaft metadata consensus.
4. **Airflow 3.x Asset-Centric Scheduling**: Replaces deprecated cron execution dates with event-driven `@asset` data dependencies and the TaskFlow API.
5. **Decoupled Local Infrastructure**: LocalStack and MinIO emulate AWS APIs locally with zero cloud spend.

---

## 2026-09-23 — Vanilla Markdown, no required plugins

### Decision
Build the vault in plain Markdown for Obsidian with zero required third-party plugins and zero automation dependencies. Progress tracking uses standard Markdown checkboxes and tables.

### Reason
Stated in `PROJECT_CONTEXT.md` overview: keeps the vault portable and dependency-free.

---

## 2026-09-23 — macOS-first, no Linux VM

### Decision
Treat macOS (Apple Silicon and Intel) as the primary and only required workstation. No Ubuntu, Linux VMs, WSL or dual-booting.

### Consequences
Lessons spell out BSD vs GNU differences (e.g. `sed -i ''`, `lsof` instead of `netstat`, `launchd` vs cron). See `CHANGELOG.md` 1.0.1.

---

# Data Engineering Academy decisions (2026-12-02/03)

The entries below were made while building `academy/` and are recorded when the build was reviewed on 2026-12-03. Detail for each is in `academy/docs/` and `academy/research/`.

## 2026-12-02 — The academy is a separate app inside this repo; the vault stays

### Decision
Build the interactive learning app in `academy/`, a self-contained Vite project, and leave the Obsidian vault untouched as source material.

### Reason
The vault is Markdown-only by decision (see "Vanilla Markdown" above) and cannot grade code. An app can run SQL, Python and shell exercises and keep spaced-repetition state, but it needs a toolchain (`node_modules`, build output) that must not leak into the vault. Keeping it in a subfolder keeps one repository, one set of brain notes and the vault's wikilinks intact.

### Consequences
`.gitignore` excludes `academy/node_modules/` and `academy/dist/`. The app does not read the vault at runtime; curriculum text was rewritten as typed content, so the vault and the app can drift. Vault-only rules (macOS-first, no plugins) do not bind the app, but its Linux-laptop target is deliberate (the learner also uses an old Linux machine).

## 2026-12-02 — React 18 + Vite 5 + TypeScript with plain CSS tokens from the AdvanCare website

### Decision
Use React 18, Vite 5 and TypeScript, `HashRouter`, and hand-written CSS driven by design tokens (no CSS framework). The tokens, palette (paper / ink / teal) and self-hosted fonts (Bricolage Grotesque, Instrument Sans) are adapted from the AdvanCare website (`AdvanCare/website/src/styles/tokens.css`), with an added dark theme.

### Reason
Same stack as AdvanCare's apps, so existing knowledge applies; `HashRouter` lets the build run from any static host with no server rewrite rules; plain CSS keeps the bundle small for the 8 GB laptop. Reusing a finished design system avoided designing one from scratch.

### Consequences
Tokens and woff2 files are copied, not linked: changes to AdvanCare's tokens do not propagate (recorded in `_BRAIN/CROSS_PROJECT_MAP.md`). Mermaid is loaded from a pinned CDN rather than bundled (it is large), so a diagram needs the network the first time.

## 2026-12-02 — PGlite (real PostgreSQL in WASM) instead of sql.js / SQLite

### Decision
Run learner SQL on PGlite 0.6.1 (PostgreSQL compiled to WebAssembly) in a Web Worker.

### Reason
The curriculum teaches PostgreSQL, and its window functions, CTEs, `JSONB`, `MERGE`, constraints, transactions, `EXPLAIN ANALYZE` and roles behave differently in SQLite, so SQLite exercises would teach the wrong dialect and planner. PGlite is real PostgreSQL code (`select version()` reports PostgreSQL 19.0), is free, offline-capable and needs no server or Docker.

### Consequences
Cost: `pglite.wasm` 9.5 MB + `pglite.data` 6.3 MB downloaded once on first use. Limits, documented to learners in `docs/SQL_ENGINE.md`: one database and one connection per session (no lock waits or deadlocks between users), only the `plpgsql` extension, no server-side `COPY` from files, session starts as superuser, no `statement_timeout` (the engine restarts the worker after 10 s instead).

## 2026-12-02 — Python on Pyodide in a Web Worker, with timeouts and network blocked

### Decision
Run learner Python with Pyodide 0.27.2 in a dedicated module Web Worker: fresh globals per run, a 10 s default timeout enforced by `worker.terminate()`, output and returned-file size caps, virtual files confined to `/home/pyodide`, and `fetch` / `XMLHttpRequest` / `WebSocket` / `EventSource` replaced by throwing stubs while learner code runs.

### Reason
Infinite loops cannot be interrupted in WASM except by killing the worker, and the main thread must stay responsive. Blocking the network stops an exercise from calling out by accident (a guard rail on the learner's own machine, not a security boundary). API-extraction exercises therefore use provided JSON files that simulate responses.

### Consequences
Packages that are not in the Pyodide distribution (`polars`, `duckdb`, `pyarrow`, `pyspark`) cannot run in the browser, and the P2/P7 audit found Pydantic v2 and `asyncio` examples cannot run in the sandbox either; those are `local`-tier lessons or read-only examples. Pyodide (about 10 MB, +20 MB with pandas) is fetched from jsDelivr on the first Python exercise, so offline use requires one online visit first.

## 2026-12-02 — A simulated shell instead of a real one

### Decision
Implement a pure-TypeScript, synchronous POSIX shell over an in-memory filesystem (including `awk`, `sed`, `grep`, `find`, pipes, scripts and an in-memory `git`), instead of running a real shell.

### Reason
A browser cannot run the host's shell, and any bridge that did (a local server or terminal relay) would give web content access to the learner's machine. A simulation has no `eval`, no `new Function`, no host access, loop and call-depth caps, an `rm -rf /` refusal and a blocked `curl`, and it makes exercises deterministic and gradable (`gradeCli`).

### Consequences
It is a teaching approximation, not bash: unsupported flags and commands print `command not found` with a "did you mean" hint. Real tools are covered by `local`-tier lessons and `docs/SETUP.md`.

## 2026-12-02 — Local-first progress: IndexedDB + export/import + sync file, no server or account

### Decision
Store all learner state in IndexedDB. Move it between the Mac and the Linux laptop with Export / Import JSON (any browser) or a sync file via the File System Access API (Chromium), merged per record by `updatedAt`.

### Reason
It keeps the app free to run, usable offline, private, and deployable as static files, and there is no backend to build, secure or pay for. The sync file is meant to sit in a folder already shared between the machines (this repo, Syncthing, iCloud Drive, Dropbox).

### Consequences
Progress is per browser profile and is lost if site data is cleared (mitigated by `navigator.storage.persist()` and by the exports). Imported files are untrusted: `sanitizeSnapshot` rebuilds every field and bounds size and type. Merge rules are monotonic, so a sync can never lose a completion or double-count study time. No cross-device live sync and no multi-user features.

## 2026-12-02 — Content as typed TypeScript objects

### Decision
Write the curriculum as TypeScript objects typed by `src/content/types.ts` (the contract), not as Markdown files parsed at runtime. Lesson bodies are Markdown strings inside `text` blocks; modules live in `src/content/phases/pN/` and are wired into `pN-*.ts`.

### Reason
The compiler catches missing fields; ids, dataset keys and cross-references can be tested; teaching, quizzes and graded exercises interleave as ordered blocks; and many authors could work in parallel against one fixed contract.

### Consequences
All content ships in one lazy `content` chunk of about 1.45 MB gzip (4.5 MB raw). The contract is fixed; changing it needs a coordinated edit of the content, the renderers and the validators.

## 2026-12-02 — Credentials are verified, dated and re-verified every six months

### Decision
Every credential in `src/content/credentials.ts` was checked against the issuer's official page, with an exact `costVerifiedOn` date, an honest `type` (`course-completion`, `skill-badge`, `professional-certification`, `proctored-exam`) and a free / affordable / paid level. Retired or misclassified items are excluded and listed in `academy/research/CREDENTIALS.md`. The directory is re-verified every 6 months (1 June and 1 December).

### Reason
Exam codes, prices and free tiers change often (for example DP-203, COF-C02 and Terraform 003 were retired, and AWS Cloud Quest: Data Analytics is not free). A stale price would mislead a learner who is budgeting.

### Consequences
There are 50 credentials, all dated 2026-12-02. The next re-verification is due by 2027-06-01 (see [[TODO]]).

## 2026-12-03 — Every exercise must pass a behavioural validator

### Decision
No exercise or project autograde ships unless `scripts/validate-content.ts` shows that its **starter fails** and its **solution scores 1**, graded by the same graders the app uses. The structural test (`content.test.ts`) must also pass.

### Reason
Structural checks cannot tell whether a hidden test is wrong, too weak (starter already passes) or too strict (the reference solution fails). A learner who gets a correct answer marked wrong loses trust in the whole app.

### Consequences
Result on 2026-12-03: 329 of 329 pass (162 SQL, 140 Python, 27 CLI; 311 curriculum exercises plus 18 project autogrades). Python is run on the host `python3`, not Pyodide, so pandas 2.2 behaviour is not proven (see [[TODO]]). A validation run takes about 2 minutes, so it is a pre-release check, not part of `npm test`.
