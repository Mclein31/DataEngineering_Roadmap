# Scripts

## Content validation

Three layers prove the curriculum works:

| Layer | What it checks | How to run | Speed |
| --- | --- | --- | --- |
| `src/content/content.test.ts` | **Structure**: ids unique, question answers valid, hints/solutions present, dataset keys real, rubrics sum to 100, references are https, mermaid blocks not empty, credentials consistent | `npm test` (or `npx vitest run src/content/content.test.ts`) | ~1 s |
| `scripts/validate-content.ts` | **Behaviour**: every exercise and project autograde is actually graded — the *starter* must not pass, the *solution* must score 1 | `npx vite-node scripts/validate-content.ts` | ~1.5 min |
| `scripts/validate-pyodide.ts` | **Behaviour on the app's real Python runtime**: the same starter/solution check for every Python exercise, graded on Pyodide 0.27.2 | `npm run validate:pyodide` | ~15 s (cached), ~2 min with `--fresh` |

### Running the behavioural check

From `academy/`:

```bash
npm run validate:content                                  # everything (same as the next line)
npx vite-node scripts/validate-content.ts                 # everything
npx vite-node scripts/validate-content.ts --kind sql      # sql | cli | python
npx vite-node scripts/validate-content.ts --phase 3       # 1..9 (project autogrades are phase 101..109)
npx vite-node scripts/validate-content.ts --id <exercise-id> # a single exercise
npx vite-node scripts/validate-content.ts --only solution # skip the "starter must fail" half
npx vite-node scripts/validate-content.ts --verbose       # one line per exercise
```

Covers every exercise in lesson blocks, module assignments and phase exams, plus every project `autograde`.
It prints a table per phase and kind (`ok / failed / skipped of total`), then the list of skipped exercises, then the failures
(exercise id, kind, phase, source file, and why: which checks failed with the grader's own message).
The exit code is **1** when anything fails (2 on a crash of the script itself), so it can gate CI.

How each kind is graded — with the same code the app uses:

- **SQL** — `gradeSql` from `src/engines/sql/grader.ts` on a fresh in-memory PGlite (the engine core also runs in Node): datasets and `setup` are seeded, the learner SQL runs, every check runs in the same session.
- **CLI** — `createShell(ex.fs, ex.cwd)`; the solution is fed **one non-empty line at a time**, exactly like `CliWorkbench`; then `gradeCli`. The *starter* state is the untouched shell.
- **Python** — runs the host `python3` (fast first pass; the authoritative Python check is `validate-pyodide.ts` below) (3.10+ recommended): the exercise `files` are written to a temp dir, the learner code and each test run in **one namespace** (`exec`), a test passes if it raises nothing, `SystemExit(0)` counts as a clean exit, stdin is empty — the semantics of `src/engines/python/worker.ts`. Exercises that declare a package the host lacks (or whose code needs a missing third-party module) are **skipped and listed**, never counted as failures.

### Things to know

- The host Python is not Pyodide. The app runs Pyodide 0.27.2 (CPython 3.12, pandas 2.2, numpy 2.0). If a pandas/numpy exercise fails here but looks right, run `npm run validate:pyodide --id <id>`: that result is the one that matters for learners (and prefer content that works on both).
- A check that passes on the starter is reported as a failure too ("solved before the learner does anything").
- To find a failing exercise in the source, the script prints the file whose `id:` matches.
- When you add a new exercise kind or check type to the engines, extend this script (it is deliberately a thin wrapper around the real graders).

## Proving Python on Pyodide (`validate-pyodide.ts`)

`validate-content.ts` grades Python with the host `python3` (CPython 3.14, pandas 3). The app runs **Pyodide 0.27.2** (CPython 3.12, pandas 2.2, numpy 2.0), so a pandas 2 vs 3 difference could mark a correct learner answer wrong. `validate-pyodide.ts` loads the same Pyodide in Node and grades every Python exercise (lesson blocks, module assignments, phase exams, project autogrades) with the code the Web Worker uses: `execute()` from `src/engines/python/runtime.ts` (files, packages, fresh namespace, network guard, asyncio rewrite, test loop) and `buildGradeResult()` from `src/engines/python/grader.ts`. The starter must fail and the solution must score 1.

```bash
npm run validate:pyodide                                   # all Python exercises
npx vite-node scripts/validate-pyodide.ts --phase 2        # 1..9 (project autogrades are phase 101..109)
npx vite-node scripts/validate-pyodide.ts --id <exercise-id>
npx vite-node scripts/validate-pyodide.ts --only solution  # skip the "starter must fail" half
npx vite-node scripts/validate-pyodide.ts --fresh          # reload Pyodide for every exercise
npx vite-node scripts/validate-pyodide.ts --exercises /tmp/scratch.json   # a JSON array of PythonExercise objects, outside the repo
npx vite-node scripts/validate-pyodide.ts --verbose        # one line per exercise
```

Output matches `validate-content.ts`: a table per phase (`ok / failed of total`), the five slowest runs, then the failures (id, phase, source file, which check failed with the grader's own message). Exit code **1** on any failure, **2** when the script crashes or an exercise hangs.

- **Cache and offline use.** The first run downloads the runtime and the packages the exercises need from `https://cdn.jsdelivr.net/pyodide/v0.27.2/full/` (the URL the app uses) into `academy/.pyodide-cache/v0.27.2/` (gitignored, about 190 MB once pandas, pydantic, polars and duckdb are in). Package files are checked against the sha256 in `pyodide-lock.json`. Later runs read only from that folder and work offline; delete the folder to start clean. If a needed file is missing and there is no network, the exercise is reported as a failure with the download error, never skipped.
- **Timing.** A full run of the 146 exercises takes about 15 s with a warm cache on an Apple Silicon laptop (the first run adds the downloads), about 100 s with `--fresh`. The script prints how long each exercise ran from "code starts" to "tests end" and fails any run above the app's 20 s grading budget (Node on a fast machine is quicker than the learner's laptop, so look at the slowest list too).
- **Hangs.** Python cannot be interrupted inside Node, so a watchdog thread kills the process (exit via SIGKILL, message `HANG: <id>`) when one exercise takes more than 3 minutes.
- **Version pin.** The `pyodide` devDependency must equal `PYODIDE_VERSION` in `src/engines/python/helpers.ts` (the script stops with an explanation if they differ). Upgrade both together, then delete the cache folder.
- **What it does not cover.** Web Worker start-up, CDN failures and the Stop button (browser only), and speed on the learners' machines. Pyodide-specific failures (a test that passes on CPython but not here) are real learner-facing bugs: fix the content, not the script.

## Browser tests of the worker layer (`e2e/`)

The unit tests cannot load a real Web Worker, so `e2e/` drives the production build in Chromium (Playwright). `npm run test:e2e` runs `vite build`, serves `dist/` with `vite preview` on `127.0.0.1:4173` (see `playwright.config.ts`; an already running server on that port is reused outside CI) and runs 2 workers. Every test gets a fresh browser context, so storage (localStorage, IndexedDB, service worker) is empty at the start.

One-time setup on a machine: `npx playwright install chromium` (about 100 MB, cached in `~/Library/Caches/ms-playwright` on macOS or `~/.cache/ms-playwright` on Linux).

| Spec | What it proves |
| --- | --- |
| `e2e/sql.spec.ts` | A lesson exercise runs and is graded on PGlite; the playground runs a query; `pg_sleep(120)` is cancelled after 10 s with the "PostgreSQL was restarted" message and the next query works; a runaway triple `generate_series` cross join ends in an error and the engine recovers; opening a 4th session in one lesson closes the least recently used one and the notice "closed to save memory (at most 3 are kept open at once)" appears on its next run; a playground table survives a page reload (IndexedDB) |
| `e2e/python.spec.ts` | Pyodide 0.27.2 runs an exercise and grades it; the starter fails; `while True: pass` is stopped after 10 s ("Execution stopped after 10 s (infinite loop?)") and the next run works |
| `e2e/cli.spec.ts` | The simulated shell takes typed commands and the exercise is graded (starter fails, solution passes) |
| `e2e/offline.spec.ts` | After one online visit the service worker serves the dashboard and a visited lesson with the browser context offline |
| `e2e/network.spec.ts` | The network guard itself: the pinned Pyodide and Mermaid files are served from disk, any other external request is aborted and reported, and the check that fails a test really fails |

Things to know:

- **Network.** The tests do not need the internet. `e2e/fixtures.ts` (the `test` every spec imports) installs a guard from `e2e/network.ts` on each browser context: requests to `https://cdn.jsdelivr.net/pyodide/v0.27.2/full/**` are answered from `node_modules/pyodide` (core files) or `.pyodide-cache/v0.27.2/` (packages, filled by `npm run validate:pyodide`), requests to `https://cdn.jsdelivr.net/npm/mermaid@11.4.1/**` from `.pyodide-cache/mermaid@11.4.1/`, and every other request that leaves localhost is aborted and recorded. A test fails at its end when a request was aborted or a file could not be served ("The browser tests must not need the internet" with the URLs). `playwright.config.ts` also starts Chromium with `--host-resolver-rules` so that no host except `127.0.0.1` resolves at all. A file missing from the cache is downloaded once, by Node and not by the browser, into `.pyodide-cache`; if that fails the message says to run `npm run validate:pyodide` first. After the first run the whole suite works with no connection. Service workers are blocked in the config so the guard sees every request; `offline.spec.ts` turns them on because the service worker is what it tests.
- **Time.** A full run takes about 1 minute including the build (M-series laptop); the two timeout tests wait for the real 10 s limits, so do not lower the per-test timeouts.
- **Selectors and ids.** Tests use roles and the app's labels (`Exercise: <title>` regions, `SQL editor for <title>`, `Output for <title>`, `SQL playground editor`, `Terminal for <title> command line`). Lessons and exercises are found by **id** through `e2e/registry.ts`, which reads `src/content`: the titles and the lesson route are looked up at test time, so renaming a title cannot break a test. The ids are the contract: `p3-select-where` (lesson), `p3-ex-filter-status-in`, `p3-ex-precedence-bug`, `p3-ex-price-band-active`, `p3-ex-ilike-tickets` (its SQL exercises), `p9-ex-py-heap-top-k` and `p1-m3-l1-ex2`. If one is removed or changes kind, the spec fails at load with a message that names the id. Text that is not a title (error messages, notices, button names) is still matched as written.
- **Debugging.** A failure keeps a trace in `test-results/` (gitignored): `npx playwright show-trace test-results/<test>/trace.zip`.
