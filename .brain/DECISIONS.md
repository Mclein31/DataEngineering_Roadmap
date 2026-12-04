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
Packages that are not in the Pyodide distribution (`polars`, `duckdb`, `pyarrow`, `pyspark`) cannot run in the browser, and the P2/P7 audit found Pydantic v2 and `asyncio` examples cannot run in the sandbox either; those are `local`-tier lessons or read-only examples. Pyodide (about 10 MB, +20 MB with pandas) is fetched from jsDelivr on the first Python exercise, so offline use needs the opt-in priming step first (see "Offline is opt-in priming" below).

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
All content ships in one lazy `content` chunk (5.0 MB raw, 1.63 MB gzip on 2026-12-03, with 153 lessons; kept as one chunk, see "Content chunk stays one lazy chunk" below). The contract is fixed; changing it needs a coordinated edit of the content, the renderers and the validators.

## 2026-12-02 — Credentials are verified, dated and re-verified every six months

### Decision
Every credential in `src/content/credentials.ts` was checked against the issuer's official page, with an exact `costVerifiedOn` date, an honest `type` (`course-completion`, `skill-badge`, `professional-certification`, `proctored-exam`) and a free / affordable / paid level. Retired or misclassified items are excluded and listed in `academy/research/CREDENTIALS.md`. The directory is re-verified every 6 months (1 June and 1 December).

### Reason
Exam codes, prices and free tiers change often (for example DP-203, COF-C02 and Terraform 003 were retired, and AWS Cloud Quest: Data Analytics is not free). A stale price would mislead a learner who is budgeting.

### Consequences
There are 49 credentials (LFS169 was retired and removed on 2026-12-03); prices are dated 2026-12-02 and links and status were re-checked 2026-12-03. The next re-verification is due by 2027-06-01 (see [[TODO]]).

## 2026-12-03 — Every exercise must pass a behavioural validator

### Decision
No exercise or project autograde ships unless `scripts/validate-content.ts` shows that its **starter fails** and its **solution scores 1**, graded by the same graders the app uses. The structural test (`content.test.ts`) must also pass.

### Reason
Structural checks cannot tell whether a hidden test is wrong, too weak (starter already passes) or too strict (the reference solution fails). A learner who gets a correct answer marked wrong loses trust in the whole app.

### Consequences
Result on 2026-12-03: 333 of 333 pass (162 SQL, 144 Python, 27 CLI; 315 curriculum exercises plus 18 project autogrades). A validation run takes about 2 minutes, so it is a pre-release check, not part of `npm test`.

Update 2026-12-03 (follow-up round): the counts grew to 353 graded items (335 curriculum exercises plus 18 project autogrades; 175 SQL, 151 Python, 27 CLI). `npm run validate:content` gives 350 ok, 0 failed, 3 skipped (host CPython lacks pydantic, polars and duckdb), and the Python half is now also proven on the real runtime (see "Python correctness is proven on two runtimes" below).

## 2026-12-03 — RustFS 1.0.7 as the single local S3 store

### Decision
Every lesson, project and doc in the academy uses one local S3-compatible store: `rustfs/rustfs:1.0.7` (amd64 and arm64, Apache-2.0). MinIO appears only as a dated status note in P6 and P4. The record of the check is `academy/research/STORAGE_STATUS.md`.

### Reason
The first round replaced MinIO with RustFS / Garage on the strength of the EOL community image, and left the "maintenance mode" claim to be re-verified. The 2026-12-03 re-check found the `minio/minio` GitHub repo archived and no Docker Hub images (source only), so MinIO is not a safe default for a learner. Alternatives considered: Garage (no bucket versioning), SeaweedFS (more moving parts for a single-node lab), MinIO (archived). One store means one set of commands to learn and to validate.

### Consequences
The vault and the `21 - Resources` notes still name MinIO; whether to update them is the owner's decision (see [[TODO]]). RustFS 1.0 is young (the 1.0 line was weeks old), so re-read `STORAGE_STATUS.md` before bumping the tag. The Iceberg REST catalog image used in a project (`tabulario/iceberg-rest:1.6.0`) is unmaintained but works with RustFS (tested).

## 2026-12-03 — Content chunk stays one lazy chunk

### Decision
Keep all curriculum content in the single lazy `content` chunk instead of per-phase dynamic imports.

### Reason
Measured, not guessed: with a 4x CPU throttle the chunk costs about 106 ms of main-thread compile and evaluate and about 12 MB of heap, under the bar set beforehand (300 ms, 20 MB). The entry chunk is 104 KB gzip (budget 250 KB); content is 5.0 MB raw, 1.63 MB gzip. Splitting was not worth its extra loading states at these numbers.

### Consequences
Revisit if the chunk exceeds about 10 MB raw, the throttled import exceeds about 250 ms, or the content heap exceeds about 40 MB. The method and numbers are in `academy/docs/ARCHITECTURE.md` ("Performance"), so a later measurement is comparable.

## 2026-12-03 — Python correctness is proven on two runtimes

### Decision
`npm run validate:content` (host CPython) is the quick check; `npm run validate:pyodide` (`scripts/validate-pyodide.ts`, Node with `pyodide@0.27.2`) is the authority, because Pyodide is what learners run. A Python exercise ships only if it passes on Pyodide.

### Reason
The first round validated Python on the host (3.14.6) while the app runs CPython 3.12 with pandas 2.2 and numpy 2.0, so a pandas behaviour difference could mark a correct answer wrong. The Pyodide pass closes that gap in about 12 s (151 of 151 on 2026-12-03), cheap enough to run every time.

### Consequences
Pyodide's files are cached in `academy/.pyodide-cache` (gitignored). The three host-skipped exercises (pydantic, polars, duckdb) are covered by this pass. Python engine unit tests still do not load Pyodide; the validator and the e2e suite do.

## 2026-12-03 — Browser e2e tests run against the production build

### Decision
`npm run test:e2e` (Playwright, Chromium, `academy/e2e/`) runs against the production build served by `vite preview`, not against `vite dev`.

### Reason
The service worker and offline mode exist only in production builds, and the worker layer (PGlite, Pyodide, terminate-and-restart on timeout) was the part with no automated browser test. Testing the artifact that ships is the only way to cover offline reloads.

### Consequences
11 of 11 pass in about 40–55 s. The Python tests need internet for the Pyodide download and depend on the ids `p3-select-where`, `p9-ex-py-heap-top-k` and `p1-m3-l1-ex2` (see [[TODO]]). Headless Chromium cannot show whether a real browser grants `storage.persist()`.

## 2026-12-03 — Offline is opt-in priming, verified against Cache Storage

### Decision
Offline use is an explicit action, not a flag or an assumption: Profile → Settings → Offline use → "Make available offline" shows the plan and sizes, downloads about 53 MB (about 210 MB stored), and verifies the files (157) in Cache Storage before reporting success. Code: `src/pwa/offline.ts`, `OfflinePanel.tsx`.

### Reason
The first round's service worker cached the Pyodide and Mermaid CDN files only after first use, so a learner who had not opened a pandas exercise online first could not run one offline (the gap listed in the first round's TODO). A priming step with a verified result removes that surprise and lets the learner decide whether to spend the disk.

### Consequences
Offline works only in production builds. The orchestrator checked with the network off that a pandas exercise ran and graded, a Mermaid diagram rendered and SQL ran.

## 2026-12-03 — Apache Polaris as the single local Iceberg REST catalog

### Decision
The P8 lesson and the lakehouse project use `apache/polaris:1.9.1` with RustFS 1.0.7. `tabulario/iceberg-rest` and `apache/iceberg-rest-fixture` are no longer used anywhere.

### Reason
`tabulario/iceberg-rest` has had no release since 2024, and Apache describes the fixture as a test adapter. Lakekeeper is lighter but sends its single storage endpoint to clients, so laptop clients could not reach RustFS without a networking workaround. Polaris has separate client and server endpoints and an official RustFS guide. Tested end to end (see `academy/research/STORAGE_STATUS.md` section 6).

### Consequences
Polaris runs with its in-memory metastore, so restarting the container forgets the catalog; the lesson documents this and the recovery. Keep `apache/polaris-admin-tool` on the same version if PostgreSQL persistence is added.

## 2026-12-03 — The daily study address is http://127.0.0.1:4173

### Decision
`vite preview` is pinned to `127.0.0.1:4173` with `strictPort`, and the docs tell learners to use that exact address.

### Reason
Progress is stored per address. In headed Chrome, `http://localhost` was never granted persistent storage, while `http://127.0.0.1` was after site engagement. A silent port change would also open an empty copy of the app.

### Consequences
Learners who used `localhost` must export their progress there and import it at `127.0.0.1` (the storage panel says so).


## 2026-12-05 — Daily study address moves to Vercel (static, still no backend)

### Decision
Deploy the built academy as static files to Vercel: https://data-engineering-academy-iota.vercel.app (project `data-engineering-academy`, config in `academy/vercel.json`, deployed with `npx vercel deploy --prod` from `academy/`). This supersedes http://127.0.0.1:4173 as the daily study address; the local preview stays for development. No backend: the 2026-12-02 local-first decision still holds.

### Reason
At an http address Chromium never counts an installed app toward persistent storage, and the learner had to run `npm run preview` before every session. An https origin fixes both and lets the Mac and the Linux laptop open the same address without a Node setup. A backend would only add live cross-device sync, which the sync file already covers, at the cost of accounts, a database and hosting to secure.

### Consequences
Progress is per address, so this is a fresh start (the learner was at 0 XP when it moved). The lessons are public to anyone with the link; progress stays in the learner's browser. `@types/node` is now a declared devDependency: the type-check had only passed on the Mac because of a stray `~/node_modules/@types/node`. Each push to `main` deploys automatically (GitHub repo connected, Vercel Root Directory = `academy`). Because of that Root Directory, a manual `npx vercel deploy --prod` must now run from the repo root, not from `academy/`.
