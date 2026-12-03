# Python engine

`src/engines/python/` runs learner Python in the browser with **Pyodide v0.27.2** inside a module Web Worker. Nothing is sent to a server and nothing touches the learner's machine outside the browser sandbox. It implements `PythonEngine` from `src/engines/types.ts` and exports `pythonEngine`.

| File | Role |
| --- | --- |
| `index.ts` | Main-thread API: worker lifecycle, one-at-a-time queue, timeout/stop, `ready/run/grade/interrupt` |
| `worker.ts` | Thin Web Worker shell: loads Pyodide from the CDN and speaks the message protocol |
| `runtime.ts` | The engine core, free of DOM and `self`: files, packages, namespace, network guard, asyncio rewrite, test loop. The worker and `scripts/validate-pyodide.ts` both call `execute()` |
| `asyncRewrite.ts` | Python source (run inside Pyodide) that makes a module-level `asyncio.run(...)` work |
| `grader.ts` | Pure weighted scoring (`buildGradeResult`) |
| `helpers.ts` | Pure helpers: traceback trimming, hints, package plan, path/file rules |
| `protocol.ts` | Message types and guards between main thread and worker |

## Loading and offline use

- Pyodide is **not** a runtime dependency of the app. The worker does `import("https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide.mjs")` (version pinned in `helpers.ts`). The `pyodide` npm package at the same exact version is a *dev* dependency only: `scripts/validate-pyodide.ts` uses it to grade the content in Node (see "Proving the content on real Pyodide").
- The first load downloads **about 10 MB** (runtime + stdlib). **pandas adds about 20 MB** (numpy comes with it). Exercises should list `packages: ["pandas"]` only when they need it.
- After that the browser HTTP cache (and the app's service worker, if it caches `cdn.jsdelivr.net/pyodide/`) serves everything, so later sessions work offline. Measured in Chromium: cold start (empty cache) about 11 s on a fast connection; warm start about 1.6 s; `import pandas` on a warm cache about 4 s on the first use per worker.
- If the CDN is unreachable on first load, `ready()`/`run()`/`grade()` report "Could not load the Python runtime..." and retry on the next call.
- Imports of packages that ship with Pyodide (e.g. `import pandas`) are detected and loaded automatically; names in `packages` are loaded up front. A name Pyodide does not know gives "Package "x" is not available in the browser runtime; see local setup."

## Running code

Per call, inside the worker:

1. `/home/pyodide` is emptied, `files` are written into it (directories created; paths with `..` or outside `/home/pyodide` are rejected), the working directory is `/home/pyodide`.
2. Packages are loaded. micropip installs are only possible for names in `MICROPIP_ALLOW` (empty by default); everything else comes from the Pyodide distribution.
3. The code is executed (with top-level `await` allowed, see "asyncio") as file `<learner>` in a **fresh globals dict**, so line numbers in tracebacks equal editor line numbers and no variables survive to the next run. Modules the learner created under `/home/pyodide`, `sys.path` and the cwd are reset afterwards. (It is a fresh namespace, not a fresh interpreter: monkey-patching the standard library persists until the worker is recreated.)
4. stdout/stderr stream to `onStdout` as they are written (captured output is capped at 200,000 characters). `input()` reads EOF and raises `EOFError` with a hint.
5. Files that are new or changed under `/home/pyodide` come back in `result.files` (UTF-8 text only, each at most 200 KB; `__pycache__` skipped). Unchanged inputs are not returned.

### Timeout and stop

The timeout (default 10 s, `timeoutMs`) starts when the code starts, after the download and package loading, so a slow first load never counts against the learner. On expiry the worker is `terminate()`d and recreated lazily on the next call, with the error `Execution stopped after 10 s (infinite loop?)`. `interrupt()` does the same (error `Execution stopped.`). Packages loading for more than 3 minutes are also abandoned. Calls are queued, so only one run uses the worker at a time. Grading uses a 20 s budget for learner code plus all tests.

### Errors

`error` holds a trimmed traceback: only frames from the learner's code, each with its source line, library frames collapsed into `(the error was raised inside library code)`, the final `Type: message`, then one `Hint:` line for common mistakes (NameError, IndentationError/SyntaxError, KeyError, IndexError, TypeError on `None`, AttributeError on `None`, ValueError, ZeroDivisionError, FileNotFoundError, EOFError, ModuleNotFoundError → "not available in the browser runtime; see local setup", RuntimeError from `asyncio.run` inside a function or from starting a thread). `sys.exit()` with no/0 code is not an error. Any other `sys.exit(n)` is reported as an error; inside a test it fails that test. (`SystemExit` is caught in Python and handed back as a traceback: asyncio would otherwise re-raise it out of the event loop callback, which crashed the worker.)

## Grading

`pythonEngine.grade(ex, code)` sends the learner code and **all tests in one worker call**. Each test's `code` runs in the same namespace after the learner's code; a test fails with its `AssertionError` message (write helpful assert messages in content) or `ExceptionType: message`. Score is the weighted share of passing tests (`weight` defaults to 1); `passed` is true only when every test passed. If the learner's code raises or times out, no test runs: all checks fail with "Not run: fix the error shown above first." and `GradeResult.error` holds the friendly error. `output` is the learner code's stdout (output printed by tests is discarded).

## What the browser runtime can and cannot do

Everything below was checked on Pyodide 0.27.2 (CPython 3.12.7) with `scripts/validate-pyodide.ts` and by running probe code through `execute()`. Versions come from `pyodide-lock.json` of that release (<https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide-lock.json>, also listed on <https://pyodide.org/en/0.27.2/usage/packages-in-pyodide.html>).

### Packages

Declare them in the exercise (`packages: ['pydantic']`) or just `import` them: imports of distribution packages are detected and loaded. The first use downloads the wheel, then the HTTP cache serves it.

| Package | Version | Download | Notes for exercises |
| --- | --- | --- | --- |
| pandas | 2.2.3 | 24 MB (+ numpy 12 MB) | The version the content is graded against. `pd.__version__` starts with `2.2`. |
| numpy | 2.0.2 | 12 MB | |
| **pydantic** | **2.10.5** (pydantic-core 2.27.2) | 6 MB | **v2 works**: checked `BaseModel` with type coercion, `Field(gt=0)`, `@field_validator`, `model_json_schema()` and `ValidationError.errors()`. Declare `packages: ['pydantic']`. |
| **polars** | **1.18.0** | **72 MB** | Works (checked a `DataFrame` and a `select` with an aggregate). Heavy download: use it only where the lesson is about Polars, and say in the text that the first run fetches about 72 MB. |
| **duckdb** | **1.1.2** | **49 MB** | Works in-memory (checked `duckdb.sql("select ...").fetchone()`). Same warning about the download. |
| sqlite3 | SQLite 3.39 | small | Unvendored stdlib module: loaded automatically on `import sqlite3`. |
| scipy 1.14.1, scikit-learn 1.6.1, matplotlib 3.8.4, pyarrow 18.1.0, SQLAlchemy 2.0.29, jsonschema 4.21.1, PyYAML 6.0.2, lxml 5.2.1, beautifulsoup4 4.12.3, orjson 3.10.1 | as listed | varies | Present in the distribution; none is used by the current content except where a lesson's `packages` says so. |
| requests 2.31.0, httpx 0.28.1 | | | Import fine, but every call fails: the network guard is on (see "Network"). |
| Not in the distribution | | | Great Expectations, pandera, Faker, boto3, PySpark, psycopg2, Dask, openpyxl. They give "not available in the browser runtime; see local setup". `micropip` installs are off (`MICROPIP_ALLOW` is empty). |

Memory matters on the 8 GB Linux laptop: everything runs inside one browser tab. Keep polars and duckdb (the two largest wheels) out of exercises that learners re-run many times in a row.

### asyncio

The learner's code is run with `runPythonAsync`, i.e. as a task on Pyodide's own event loop (`pyodide.webloop.WebLoop`, a thin layer over the browser's `setTimeout` and promises). That loop is **already running**, so:

| Code | Result |
| --- | --- |
| `await main()` at module level | Works (top-level `await` is enabled). Fails under host CPython with a SyntaxError, so exercises that `validate-content.ts` must also grade should use `asyncio.run` instead. |
| `asyncio.run(main())` at module level (also inside `if __name__ == "__main__":`, `try`, `with`, `for`; also `from asyncio import run`, `import asyncio as aio`) | **Works**: the engine rewrites it to `(await main())` before compiling. Line numbers do not move. The same rewrite is applied to test code, so tests can call `asyncio.run(...)` too (and still run on host CPython). |
| `loop.run_until_complete(main())` at module level | Works the same way (rewritten to `await`). |
| `asyncio.run(...)` inside a **function** (or lambda, class body, comprehension) | `RuntimeError: asyncio.run() cannot be called from a running event loop`, with a hint. Make the caller `async` and `await` it. Do not write exercises whose graded function must call `asyncio.run` internally. |
| `asyncio.gather`, `create_task`, `TaskGroup`, `wait_for`, `timeout`, `Queue`, `Event`, `Semaphore`, async generators/comprehensions, `asyncio.sleep` | All work. Sleeps are real: five `sleep(0.2)` under `gather` take 0.2 s, not 1 s, so concurrency can be asserted with `time.perf_counter()`. |
| `await asyncio.to_thread(f, ...)`, `loop.run_in_executor(None, f, ...)` | Run `f` **synchronously** on the loop: results are right but nothing is concurrent. Do not teach thread-pool speed-ups with them. |
| `threading.Thread(...).start()`, `multiprocessing`, `concurrent.futures.ProcessPoolExecutor`, `subprocess` | Not possible: `RuntimeError: can't start new thread`, `_multiprocessing` removed, `OSError: emscripten does not support processes`. Show them as read-only code or use the `local` tier. |
| `time.sleep(n)` | Works, but blocks the whole worker (the timeout still applies). |

Timeouts still protect against an `await` that never finishes: the worker is terminated after the run timeout like any other infinite loop.

### Other limits

- No network from learner code (guard rail, see "Network"). No threads, processes or sockets. Files exist only under `/home/pyodide` in memory.
- `input()` reads EOF. stdout is capped at 200,000 characters. Returned files: UTF-8 text, at most 200 KB each.
- Each run gets a fresh globals dict but the same interpreter, so imported modules stay loaded between runs (fast second runs; monkey-patches of the standard library persist until the worker is recreated).
- Pyodide runs one thread and WebAssembly is slower than native Python: budget CPU-heavy exercises for the old Linux laptop (the grading timeout is 20 s).

## Network

Learner code cannot reach the network by accident: while code runs, `fetch`, `XMLHttpRequest`, `WebSocket` and `EventSource` are replaced by functions that throw "Network access is disabled in exercises...", so `js.fetch`, `pyodide.http.pyfetch/open_url` and `urllib` all fail with a hint (it is a guard rail on the learner's own machine, not a security boundary). Real HTTP from a browser would also be subject to CORS, so most public APIs would fail anyway.

API-extraction exercises therefore teach the same skills against **provided JSON files that simulate the API response** (put them in `files`, e.g. `api/users_page1.json`, and have the learner write the parsing, pagination, retry and flattening logic against `json.load`). Content should say clearly that the real `requests.get(...)` call is shown in the lesson text and run in the local setup.

## Proving the content on real Pyodide

`npm run validate:pyodide` (`scripts/validate-pyodide.ts`) loads Pyodide 0.27.2 in Node and grades every Python exercise (lesson blocks, module assignments, phase exams, project autogrades): the starter must fail and the solution must score 1. It calls `execute()` from `runtime.ts` and `buildGradeResult()` from `grader.ts`, so it uses the code the Web Worker runs. That is what `scripts/validate-content.ts --kind python` cannot do: that script uses the host `python3` (CPython 3.14, pandas 3), so a pandas 2.2 vs 3 difference could mark a correct answer wrong, or hide a wrong one. Run both before a release; they currently agree on all 146 exercises. See `scripts/README.md` for flags, timing and the offline cache.

Limits of the Node check: it cannot interrupt an infinite loop (a watchdog thread aborts the whole run after 3 minutes and names the exercise), and Node on a modern machine is faster than the learner's browser, so the printed "slowest runs" are the figure to watch against the 20 s grading budget. Browser-only concerns (Web Worker start-up, CDN failures, the Stop button) are still checked by hand.

## Using it

```ts
import { pythonEngine } from '../engines/python'; // lazy-import this module so Pyodide code stays out of the initial bundle
await pythonEngine.ready();
const r = await pythonEngine.run(code, { files, packages: ['pandas'], onStdout: (c) => append(c) });
const g = await pythonEngine.grade(exercise, code);
pythonEngine.interrupt(); // stop button
```

## Tests

`npx vitest run src/engines/python` covers traceback trimming, hint mapping, weight scoring, path/package/file rules, the message protocol, the host setup, the network guard and the asyncio rewriter (the rewriter's Python source is exercised with the host `python3`, skipped when it is missing). The unit tests never load Pyodide; real behaviour (pandas 2.2, pydantic v2, polars, duckdb, `asyncio.run`, `SystemExit`) is proven by `npm run validate:pyodide`, which also accepts `--exercises file.json` for a scratch exercise kept outside the repository.
