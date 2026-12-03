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

## Performance: the `content` chunk (measured 2026-12-03, decision: do not split)

`src/content/index.ts` imports all nine phases statically, so `vite build` emits one lazy `content` chunk: **4,825 KB raw / 1,574 KB gzip** (the entry `index` chunk is 311 KB raw / 103 KB gzip and the editor chunk 467 KB / 158 KB). `src/lib/content.ts` loads it with `import()` right after the shell paints and pages suspend on `useContent()`, so the shell and navigation are already visible while it loads. The question was whether per-phase dynamic imports would pay for themselves. The rule set beforehand: implement only if a split saves at least 300 ms on the throttled first load or at least 20 MB of JS heap.

**Method.** Production build (`vite build`, served by `vite preview`), headless Chromium 1248 with a fresh context per run (cold HTTP cache, no service worker state), CDP `Emulation.setCPUThrottlingRate` = 4 (roughly the Ryzen 3 3250U), localhost network (not throttled). Three runs each, medians. Heap = `Runtime.getHeapUsage` after `HeapProfiler.collectGarbage`.

| Measurement (4x CPU throttle, median of 3) | Result |
|---|---|
| Dashboard (`#/`): navigation start to `main h1` "Dashboard" rendered (real content, not the loading skeleton) | 716 ms (runs 675 / 716 / 796) |
| Lesson (`#/learn/p1-foundations/p1-m1-computer-architecture/p1-m1-l1-cpu-memory-storage`): navigation start to lesson title rendered | 677 ms (runs 673 / 677 / 1495; one slow outlier) |
| Content chunk response end to dashboard rendered (upper bound of everything that waits on the chunk: parse, evaluate, first render) | 269 ms |
| `import()` of the content chunk with the HTTP cache warm (main-thread compile + evaluate of all 4.8 MB) | 106 ms (84 / 107 / 113) |
| Same, as seen in a trace: V8 `parseOnBackground` for the chunk | off the main thread (113 / 621 / 198 ms of background work) |
| JS heap after load, dashboard, content chunk loaded | 14.2 MB |
| JS heap after load, dashboard, content chunk blocked (shell only) | 2.1 MB |
| JS heap after load, lesson page (includes rendered Markdown and highlighting) | 19.5 MB |
| JS heap after only importing the content module in an empty page | 12.1 MB |

**Result.** Even if a split removed the chunk completely, the saving is bounded by about **106 ms** of main-thread compile and evaluate and about **12 MB** of heap (a lesson would still need its own phase, roughly one ninth). Both are well under the 300 ms and 20 MB thresholds, and a real split would give some of that back: an eager outline, a loading state for every lesson, quiz, exam and review-item open, and a second copy of phase metadata to keep in sync. Decision: **no code change**; `src/content/index.ts` stays the single eager registry (it is also what `scripts/validate-content.ts` and `content.test.ts` import).

What was not measured, and why it is not decisive:
- **Network transfer of 1.5 MB gzip on a slow link** was not throttled. It happens once: `public/sw.js` serves `./assets/*` cache-first after the first visit, and the chunk loads after the shell paints, off the main thread. A split would not reduce what offline use must cache (the whole curriculum).
- **Memory on the real 8 GB laptop**: only a Chromium headless run on the Mac was done; a 12 MB heap is small next to the Pyodide and PGlite workers, but their footprint was not measured here.

**Revisit when** the chunk passes roughly 10 MB raw (the content is still growing), the 4x-throttled `import()` passes about 250 ms, or the content heap passes about 40 MB. Re-run the same procedure, and if it is then worth it: generate a light outline at build time from the phase modules (Vite plugin or virtual module that imports them in Node, so it cannot drift), keep `src/content/index.ts` as the eager registry for Node tools, and make `public/sw.js` keep caching every lazy chunk (its `./assets/*` rule already does).
