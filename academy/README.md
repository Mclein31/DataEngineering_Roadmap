# Data Engineering Academy

A local-first, interactive learning web app for the **Data Engineering Master Roadmap**. No backend server or cloud account is required to study: lessons, quizzes, timed phase exams, projects, and real SQL/Python/CLI coding sandboxes run directly in your browser.

---

## Features

- **9-Phase Curriculum**: Structured modules covering Foundations, Python, SQL & Databases, Data Engineering Fundamentals, Big Data & Spark, Cloud, Modern Data Stack, Advanced Governance/Streaming, and Career/Certifications.
- **Interactive Coding Sandboxes (Zero Host Access)**:
  - **PostgreSQL (`sql/`)**: Real PostgreSQL running in-browser via [PGlite](https://pglite.dev/) (WASM) in a Web Worker, pre-seeded with deterministic datasets (`ecommerce`, `banking`, `inventory`, `employees`, `analytics`, `sales`, `logistics`) and `EXPLAIN` support.
  - **Python (`python/`)**: [Pyodide v0.27.2](https://pyodide.org/) (WASM) in a dedicated Web Worker with virtual files, hard timeout termination, and automatic package loading (`pandas`, `numpy`).
  - **POSIX Shell & Git (`cli/`)**: Pure-TypeScript synchronous simulated Linux shell and in-memory filesystem (`ls`, `grep`, `awk`, `sed`, `find`, pipes, scripts, and simulated `git`).
- **Active Recall & Mastery**: Inline quizzes, end-of-module checks (≥ 70% pass), timed phase exams, SM-2-style spaced repetition review queue, weak-area tag tracking, XP, streaks, and study timer.
- **Hands-On Projects & Credentials**: Scoped projects across all four [execution tiers](./docs/EXECUTION_TIERS.md) with downloadable `starterFiles`, rubrics, and a curated credentials tracker.
- **Offline PWA Support**: A plain-JS service worker (`public/sw.js`) serves the app offline, progress is kept locally in IndexedDB, and **Profile → Settings → Offline use → Make available offline** saves everything (app, SQL engine, Python with its packages, diagram renderer) in one step.
- **Light & Dark Themes**: Accessible paper/ink/teal design tokens (`src/styles/tokens.css`) respecting `prefers-color-scheme` and `prefers-reduced-motion`.

---

## Quick Start

Daily study, from the repository root:

```bash
cd academy
npm install        # first time only
npm run build      # again after the app or lessons change
npm run preview
```

Open **`http://127.0.0.1:4173`** and always use that exact address. Progress is stored per address (browser + host + port), and Chromium only lets an IP address keep its storage protected, never a bare `localhost` (see [Storage protection](./docs/SETUP.md)). The preview server is pinned to that address and port and stops with an error instead of moving to another port.

For working on the app itself, `npm run dev` serves a hot-reloading copy at `http://localhost:5173` (no offline mode, separate progress).

---

## Running on Your Machines (Node 20+)

This app is tuned for both a **MacBook Air M5 (16 GB, macOS)** and a **Ryzen 3 3250U (8 GB, Linux)** laptop: initial JS is kept under 250 KB gzip, engines lazy-load only when an exercise opens, at most one engine worker runs at a time, and there are no continuous background animations.

### macOS (Apple Silicon — MacBook Air M5)

Install Node 20 LTS or 22 LTS via Homebrew or `nvm`:

```bash
# Option A: Homebrew
brew install node@22
echo 'export PATH="/opt/homebrew/opt/node@22/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc

# Option B: nvm (recommended if you juggle multiple Node versions)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.zshrc
nvm install --lts
nvm use --lts
```

Verify `node -v` prints `v20.x` or newer, then run `npm install && npm run build && npm run preview` inside `academy/` and open `http://127.0.0.1:4173`.

### Linux (Debian / Ubuntu — Ryzen 3 3250U, 8 GB)

System `apt` repositories on older Ubuntu/Debian releases often ship Node 18 or older. Use **`nvm`** (recommended) or NodeSource to get Node 20+:

```bash
# Option A: nvm (no sudo required)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc
nvm install --lts
nvm use --lts

# Option B: NodeSource apt repo (Node 22 LTS on Debian/Ubuntu)
sudo apt-get update && sudo apt-get install -y ca-certificates curl gnupg
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
```

Verify `node -v` is `v20+`, then run `npm install && npm run build && npm run preview` and open `http://127.0.0.1:4173` (the production preview also uses less memory than the Vite dev server).

---

## Recommended Browser

- **Chromium-based browsers (Chrome, Chromium, Brave, Edge)** are recommended because they support the **File System Access API**, which the **Sync file** uses to read and write a file on disk. Brave ships it switched off: enable `brave://flags/#file-system-access-api` and relaunch.
- **Firefox and Safari** are fully supported for studying, offline caching, and all WASM engines (`PGlite`, `Pyodide`, `cli`), and use manual **Export / Import JSON** snapshots instead of the File System Access sync file.

---

## Progress Storage & Syncing Between Machines

- **Where progress lives**: All learner state (lesson completion, quiz attempts, exercise best scores and code drafts, project submissions, notes, bookmarks, spaced-repetition review cards, study log, XP, and settings) is stored locally in **IndexedDB** via `idb-keyval` (scoped per origin and browser profile).
- **Eviction protection**: Profile → Settings → **Storage protection** (`src/pwa/StoragePanel.tsx`, rules in `src/pwa/persistence.ts`) shows whether the browser marked this site's storage persistent (`navigator.storage.persisted()`), gives browser-specific steps when it did not, an **Ask the browser again** button (`persist()`), and **Export progress now**. Chromium never grants it at `http://localhost`; serve with `npm run preview -- --host 127.0.0.1`, open `http://127.0.0.1:4173`, and see [docs/SETUP.md §11](docs/SETUP.md) for the checked rules (Chromium, Firefox, Safari's 7-day cap). `src/pwa/register.ts` also exports `storageEstimate()` (`navigator.storage.estimate()`).
- **Moving progress between Mac and Linux**:
  1. **Sync file (Chromium)**: Connect a sync file (for example `academy-progress.json`) saved inside a folder you already sync between machines, such as **Syncthing**, **iCloud Drive** or **Dropbox** (not this repository: it is public). Once connected it syncs automatically (`src/state/autoSync.ts`): when the app opens, 5 seconds after the last change, and when the app is hidden or closed; after a browser restart it may pause until a click grants file access again ("Sync paused – click to resume"). Each sync (`src/state/sync.ts`) reads the file, validates every field through `sanitizeSnapshot()`, merges records per item by `updatedAt` (preserving monotonic completions, earliest `solvedAt`, highest `bestScore`, and max daily `studyLog` values so repeated syncs never double-count), and writes the merged snapshot back.
  2. **Export / Import JSON (any browser)**: Export a snapshot file from your profile/settings view, copy it via your synced folder or USB/AirDrop, and import it on the second machine. The same per-record merge rules apply.

---

## Offline Behaviour

In production builds (`npm run build && npm run preview`, or static hosting over HTTPS / `localhost`):

- `registerServiceWorker()` (`src/pwa/register.ts`) registers `./sw.js` with relative scope `./` only when `import.meta.env.PROD` is true.
- **On install**: precaches `./` and `./index.html` (because the app uses `HashRouter`, every route resolves to `index.html`).
- **At runtime**:
  - **Navigations**: network-first, falling back to cached `index.html` when offline.
  - **Vite `./assets/*`** (content-hashed JS, CSS, fonts, and PGlite WASM/data): cache-first.
  - **Other same-origin `GET` requests**: stale-while-revalidate.
  - **Pinned CDN runtimes**: cache-first with versioned caches for Pyodide `v0.27.2` (`https://cdn.jsdelivr.net/pyodide/v0.27.2/full/*`, ~10 MB base + ~20 MB if an exercise uses `pandas`) and Mermaid `11.4.1` (`https://cdn.jsdelivr.net/npm/mermaid@11.4.1/*`).
  - **Size cap**: runtime caches are capped at **~150 MB** (evicting oldest non-shell entries first) and opaque error responses or non-`GET` requests are never cached.

### Make available offline (Profile → Settings → Offline use)

The runtime caches above fill up only as you use things, so Python and diagrams would not work offline until you had opened one of each. **Make available offline** (`src/pwa/offline.ts`, UI in `src/pwa/OfflinePanel.tsx`) saves it all ahead of time. It works in the production build only (`npm run build && npm run preview`, or HTTPS hosting); the dev server has no service worker.

1. **It computes the file list; nothing is hand-listed.** The app files (chunks, workers, WASM, fonts) are found by crawling the running page's entry script and styles. The Python packages are whatever the curriculum declares (`exercise.packages`) or imports, mapped through the pinned `pyodide-lock.json` the way Pyodide's `loadPackagesFromImports` does, plus their dependencies. The Mermaid 11.4.1 module is crawled for its chunks.
2. **It shows the size before it starts**: files and download size per group, the packages, and the free browser storage from `navigator.storage.estimate()`. The browser stores compressed downloads uncompressed, so the Python files take more disk than they download; the panel shows an upper bound first and the exact figure afterwards. On the 2026-12-03 build: 157 files, about 59 MB to download, about 205–211 MB stored (the curriculum uses `pandas`, `numpy`, `duckdb`, `polars` and `pydantic`).
3. **It downloads with real progress** (files done of total, MB done of total, up to four files at once, three attempts per file). Files that still fail are listed with a **Retry** button; files already stored are skipped, so a retry or a stopped download resumes. It then asks for `navigator.storage.persist()` (after the estimate check); whether the browser said yes is shown in Storage protection.
4. **"Ready offline (X MB, checked <date>)" is read from Cache Storage every time**, not from a flag: the saved manifest (`de-academy-offline-v1`) is compared with the cache keys. If files are missing the panel says *incomplete* (**Repair**); if the app was rebuilt since, *out of date* (**Update**).
5. **Remove offline files** deletes the Python, diagram, app-file and manifest caches (progress and settings are not touched). The next visit needs a connection.

> **First-visit note:** the offline worker only starts serving after the first load. Open the app once online, then use **Make available offline**; the app shell itself no longer depends on you having opened Python or a diagram first.

---

## Project Structure

```text
academy/
├── docs/
│   ├── ARCHITECTURE.md       # System contracts and hardware budget
│   ├── CLI_ENGINE.md         # Simulated POSIX shell & git spec
│   ├── DATASETS.md           # Fixed PGlite practice schemas
│   ├── EXECUTION_TIERS.md    # Browser / Local / Container / Cloud tiers
│   ├── PYTHON_ENGINE.md      # Pyodide worker, grading, and timeout rules
│   └── SETUP.md              # macOS & Linux local data-stack setup guide
├── public/
│   ├── icons/                # App icons (SVG + 192/512/maskable PNG)
│   ├── manifest.webmanifest  # PWA manifest
│   └── sw.js                 # Plain-JS offline service worker
├── src/
│   ├── components/           # UI primitives, layout, content renderers, workbench
│   ├── content/
│   │   ├── types.ts          # Fixed content contract (Phase, Module, Lesson, Project, Credential)
│   │   ├── index.ts          # Registry exporting phases, projects, credentials
│   │   ├── credentials.ts    # Certification & credential catalog
│   │   ├── phases/           # p1-foundations.ts … p9-career.ts
│   │   └── projects/         # beginner.ts, intermediate.ts, advanced.ts
│   ├── engines/
│   │   ├── types.ts          # Fixed engine contract
│   │   ├── cli/              # Pure-TS POSIX shell & virtual filesystem
│   │   ├── python/           # Pyodide Web Worker + grader
│   │   └── sql/              # PGlite Web Worker + datasets + grader
│   ├── lib/                  # Markdown, Mermaid lazy-loader, search, theme, formatting
│   ├── pages/                # Route views
│   ├── pwa/                  # Service worker registration, storage persistence, "Make available offline"
│   ├── state/                # IndexedDB store, SRS, achievements, sync/merge
│   └── styles/               # Design tokens and stylesheets
├── index.html
├── package.json
└── vite.config.ts
```

---

## How to Add Content

All curriculum data is strictly typed against `src/content/types.ts`:

1. **Lessons & Modules**: Edit or add modules in `src/content/phases/p1/`–`p9/` and wire them into the corresponding `src/content/phases/pN-*.ts` file. Every lesson ID must be globally unique kebab-case (`Id`) and can interleave `text`, `callout`, `quiz` (`mcq` / `truefalse` / `fill`), and `exercise` (`sql` / `python` / `cli`) blocks.
2. **SQL Datasets**: When writing `SqlExercise` items, reference only the deterministic dataset keys documented in [`docs/DATASETS.md`](./docs/DATASETS.md) (`ecommerce`, `banking`, `inventory`, `employees`, `analytics`, `sales`, `logistics`, or `[]` for DDL/normalization).
3. **Projects**: Add `Project` entries under `src/content/projects/` (`beginner.ts`, `intermediate.ts`, or `advanced.ts`) and ensure they are exported by `src/content/projects/index.ts`. Set `tier` (`'browser' | 'local' | 'container' | 'cloud'`) and `hardware` notes accurately for 8 GB learners.
4. **Credentials**: Add `Credential` records to `src/content/credentials.ts` with a real official `url` and `costVerifiedOn` ISO date.
5. **Registry**: Verify `src/content/index.ts` exports all phases, projects, and credentials, then run `npm run typecheck` and `npm test`.

---

## Tests & Validation

Run from `academy/`:

```bash
npm run typecheck   # TypeScript check across app and node configs
npm test            # Run all Vitest unit tests (engines, state, pwa, content)
npm run test:e2e    # Browser tests of the worker layer (Playwright, Chromium; builds and serves dist/ itself)
npm run lint        # ESLint check
npm run build       # Typecheck + production Vite bundle into dist/
```

---

## Sandbox Security Model

All in-browser coding exercises are isolated from your host operating system:

- **No host access**: None of the three engines can read your local disk, spawn OS processes, or read environment variables.
- **SQL (`PGlite`)**: Runs PostgreSQL compiled to WebAssembly inside a Web Worker; `reset()` recreates an isolated in-memory database instance.
- **Python (`Pyodide`)**: Runs Python compiled to WebAssembly inside a Web Worker. Browser network globals (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`) are disabled while learner code runs, virtual files are restricted to `/home/pyodide` (no `..` traversal), output and returned file sizes are capped, and infinite loops are stopped via `worker.terminate()` on timeout.
- **CLI**: Pure TypeScript simulation over an in-memory map—no `eval`, no `new Function`, loop iteration (`10,000`) and call-depth (`64`) caps, `rm -rf /` failsafe, and `curl` blocked for real network hosts.
- **Untrusted imports**: Any progress JSON imported via file upload or sync file is parsed and rebuilt field-by-field in `src/state/sync.ts` (`sanitizeSnapshot`), stripping `__proto__`/`constructor`/`prototype` keys and enforcing size/type bounds.

---

## Further Reading

- [`docs/SETUP.md`](./docs/SETUP.md) — Step-by-step installation guide for local, container, and cloud tools (macOS Apple Silicon & Linux).
- [`docs/EXECUTION_TIERS.md`](./docs/EXECUTION_TIERS.md) — Which exercises and projects run in the browser vs locally, in containers, or in cloud sandboxes.
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — App architecture, contracts, and hardware budget.
- [`docs/DATASETS.md`](./docs/DATASETS.md) — Practice SQL dataset schemas.
