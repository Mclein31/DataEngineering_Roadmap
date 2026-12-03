# Python engine

`src/engines/python/` runs learner Python in the browser with **Pyodide v0.27.2** inside a module Web Worker. Nothing is sent to a server and nothing touches the learner's machine outside the browser sandbox. It implements `PythonEngine` from `src/engines/types.ts` and exports `pythonEngine`.

| File | Role |
| --- | --- |
| `index.ts` | Main-thread API: worker lifecycle, one-at-a-time queue, timeout/stop, `ready/run/grade/interrupt` |
| `worker.ts` | Loads Pyodide from the CDN, runs code, captures output, collects files |
| `grader.ts` | Pure weighted scoring (`buildGradeResult`) |
| `helpers.ts` | Pure helpers: traceback trimming, hints, package plan, path/file rules |
| `protocol.ts` | Message types and guards between main thread and worker |

## Loading and offline use

- Pyodide is **not** an npm dependency. The worker does `import("https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide.mjs")` (version pinned in `helpers.ts`).
- The first load downloads **about 10 MB** (runtime + stdlib). **pandas adds about 20 MB** (numpy comes with it). Exercises should list `packages: ["pandas"]` only when they need it.
- After that the browser HTTP cache (and the app's service worker, if it caches `cdn.jsdelivr.net/pyodide/`) serves everything, so later sessions work offline. Measured in Chromium: cold start (empty cache) about 11 s on a fast connection; warm start about 1.6 s; `import pandas` on a warm cache about 4 s on the first use per worker.
- If the CDN is unreachable on first load, `ready()`/`run()`/`grade()` report "Could not load the Python runtime..." and retry on the next call.
- Imports of packages that ship with Pyodide (e.g. `import pandas`) are detected and loaded automatically; names in `packages` are loaded up front. A name Pyodide does not know gives "Package "x" is not available in the browser runtime; see local setup."

## Running code

Per call, inside the worker:

1. `/home/pyodide` is emptied, `files` are written into it (directories created; paths with `..` or outside `/home/pyodide` are rejected), the working directory is `/home/pyodide`.
2. Packages are loaded. micropip installs are only possible for names in `MICROPIP_ALLOW` (empty by default); everything else comes from the Pyodide distribution.
3. The code is executed as file `<learner>` in a **fresh globals dict**, so line numbers in tracebacks equal editor line numbers and no variables survive to the next run. Modules the learner created under `/home/pyodide`, `sys.path` and the cwd are reset afterwards. (It is a fresh namespace, not a fresh interpreter: monkey-patching the standard library persists until the worker is recreated.)
4. stdout/stderr stream to `onStdout` as they are written (captured output is capped at 200,000 characters). `input()` reads EOF and raises `EOFError` with a hint.
5. Files that are new or changed under `/home/pyodide` come back in `result.files` (UTF-8 text only, each at most 200 KB; `__pycache__` skipped). Unchanged inputs are not returned.

### Timeout and stop

The timeout (default 10 s, `timeoutMs`) starts when the code starts, after the download and package loading, so a slow first load never counts against the learner. On expiry the worker is `terminate()`d and recreated lazily on the next call, with the error `Execution stopped after 10 s (infinite loop?)`. `interrupt()` does the same (error `Execution stopped.`). Packages loading for more than 3 minutes are also abandoned. Calls are queued, so only one run uses the worker at a time. Grading uses a 20 s budget for learner code plus all tests.

### Errors

`error` holds a trimmed traceback: only frames from the learner's code, each with its source line, library frames collapsed into `(the error was raised inside library code)`, the final `Type: message`, then one `Hint:` line for common mistakes (NameError, IndentationError/SyntaxError, KeyError, IndexError, TypeError on `None`, AttributeError on `None`, ValueError, ZeroDivisionError, FileNotFoundError, EOFError, ModuleNotFoundError → "not available in the browser runtime; see local setup"). `sys.exit()` with no/0 code is not an error.

## Grading

`pythonEngine.grade(ex, code)` sends the learner code and **all tests in one worker call**. Each test's `code` runs in the same namespace after the learner's code; a test fails with its `AssertionError` message (write helpful assert messages in content) or `ExceptionType: message`. Score is the weighted share of passing tests (`weight` defaults to 1); `passed` is true only when every test passed. If the learner's code raises or times out, no test runs: all checks fail with "Not run: fix the error shown above first." and `GradeResult.error` holds the friendly error. `output` is the learner code's stdout (output printed by tests is discarded).

## Network

Learner code cannot reach the network by accident: while code runs, `fetch`, `XMLHttpRequest`, `WebSocket` and `EventSource` are replaced by functions that throw "Network access is disabled in exercises...", so `js.fetch`, `pyodide.http.pyfetch/open_url` and `urllib` all fail with a hint (it is a guard rail on the learner's own machine, not a security boundary). Real HTTP from a browser would also be subject to CORS, so most public APIs would fail anyway.

API-extraction exercises therefore teach the same skills against **provided JSON files that simulate the API response** (put them in `files`, e.g. `api/users_page1.json`, and have the learner write the parsing, pagination, retry and flattening logic against `json.load`). Content should say clearly that the real `requests.get(...)` call is shown in the lesson text and run in the local setup.

## Using it

```ts
import { pythonEngine } from '../engines/python'; // lazy-import this module so Pyodide code stays out of the initial bundle
await pythonEngine.ready();
const r = await pythonEngine.run(code, { files, packages: ['pandas'], onStdout: (c) => append(c) });
const g = await pythonEngine.grade(exercise, code);
pythonEngine.interrupt(); // stop button
```

## Tests

`npx vitest run src/engines/python` covers traceback trimming, hint mapping, weight scoring, path/package/file rules and the message protocol. Pyodide itself is checked manually in a browser (not part of the unit tests).
