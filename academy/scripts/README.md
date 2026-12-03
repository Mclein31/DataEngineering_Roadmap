# Scripts

## Content validation

Two layers prove the curriculum works:

| Layer | What it checks | How to run | Speed |
| --- | --- | --- | --- |
| `src/content/content.test.ts` | **Structure**: ids unique, question answers valid, hints/solutions present, dataset keys real, rubrics sum to 100, references are https, mermaid blocks not empty, credentials consistent | `npm test` (or `npx vitest run src/content/content.test.ts`) | ~1 s |
| `scripts/validate-content.ts` | **Behaviour**: every exercise and project autograde is actually graded — the *starter* must not pass, the *solution* must score 1 | `npx vite-node scripts/validate-content.ts` | ~1.5 min |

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
- **Python** — runs the host `python3` (3.10+ recommended): the exercise `files` are written to a temp dir, the learner code and each test run in **one namespace** (`exec`), a test passes if it raises nothing, `SystemExit(0)` counts as a clean exit, stdin is empty — the semantics of `src/engines/python/worker.ts`. Exercises that declare a package the host lacks (or whose code needs a missing third-party module) are **skipped and listed**, never counted as failures.

### Things to know

- The host Python is not Pyodide. The app runs Pyodide 0.27.2 (CPython 3.12, pandas 2.2, numpy 2.0). If a pandas/numpy exercise fails here but looks right, check whether the difference is a pandas 3.x vs 2.x behaviour before changing the content (and prefer content that works on both).
- A check that passes on the starter is reported as a failure too ("solved before the learner does anything").
- To find a failing exercise in the source, the script prints the file whose `id:` matches.
- When you add a new exercise kind or check type to the engines, extend this script (it is deliberately a thin wrapper around the real graders).
