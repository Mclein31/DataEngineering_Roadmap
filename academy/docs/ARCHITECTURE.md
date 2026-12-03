# Data Engineering Academy — architecture (contract for all workers)

Local-first single-page app in `academy/`. No server is required to study.

- **Stack:** React 18 + Vite 5 + TypeScript, react-router (HashRouter so it works from `file://`-like static hosting), plain CSS with design tokens (no CSS framework). CodeMirror 6 editor. `marked` for lesson Markdown; mermaid is lazy-loaded from a pinned CDN only when a diagram is on screen.
- **Design:** based on the AdvanCare website (`../../AdvanCare/website/src/styles/tokens.css`, `main.css`): paper/ink/teal palette, Bricolage Grotesque display + Instrument Sans body (self-hosted woff2 copied from AdvanCare), calm shadows, 160–240 ms ease-out-quart motion, `prefers-reduced-motion` respected. Adapted for a dense, technical product (Linear-like clarity), with a dark theme. Tokens live in `src/styles/tokens.css`.
- **Content:** `src/content/types.ts` is the contract. Phases in `src/content/phases/pN-*.ts`, projects in `src/content/projects/*.ts`, credentials in `src/content/credentials.ts`, registry in `src/content/index.ts`.
- **Engines** (`src/engines/types.ts` contract), all lazy-loaded, all in the browser, no host access:
  - `sql/` — real PostgreSQL via PGlite (WASM) in a Web Worker; datasets per `docs/DATASETS.md`; `runSql`, `gradeSql`, `EXPLAIN` support; reset = fresh instance.
  - `python/` — Pyodide (pinned CDN version) in a Web Worker; virtual files; hard timeout by terminating the worker; `runPython`, `gradePython`.
  - `cli/` — simulated POSIX shell over an in-memory filesystem (ls, cd, pwd, mkdir, touch, cat, echo, cp, mv, rm, chmod, grep, head, tail, wc, sort, uniq, cut, find, pipes, redirection, env vars, simple scripts, simulated git) with `gradeCli`.
- **State:** `src/state/` — progress store in IndexedDB (idb-keyval): lesson completion (only after the lesson's checks are done), quiz attempts, exercise submissions + best score, project submissions/portfolio, notes, bookmarks, review queue (spaced repetition, SM-2-style), XP, streaks, study time. Sync between Mac and Linux: export/import a JSON snapshot and an optional sync file via the File System Access API, merged per-record by `updatedAt`.
- **Offline:** service worker caches the app shell, PGlite and Pyodide assets after first load.
- **Hardware budget:** must run well on an 8 GB Ryzen 3 3250U Linux laptop: initial JS < 250 KB gzip, engines loaded only when used, one engine worker at a time, no continuous animations.
