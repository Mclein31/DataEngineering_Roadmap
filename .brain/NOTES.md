---
type: project-brain
title: Data Engineering Roadmap — Notes
project: DataEngineering_Roadmap
last_updated: 2026-12-03
---

# 📝 Data Engineering Roadmap — Notes

## Unresolved wikilinks are intentional
A 2026-11-15 scan found 903 wikilinks. All resolve except 12 targets that are examples, not real notes:
- `99 - Templates/` (Lesson, Monthly and Resource templates): `[[PREREQ-LESSON]]`, `[[NEXT-LESSON]]`, `[[MODULE-OVERVIEW]]`, `[[LESSON-01]]`–`[[LESSON-04]]`, `[[Project Name]]`.
- `00 - Dashboard/Daily Log.md` and `Weekly Review.md`: example entries such as `[[Lesson ID - Title]]` and `[[LESSON-01]]`.
- `03 - Python/PY-02 …` (`dict[str, Any]` in code) and `01 - Roadmap/Weekly Study System.md` (the word "wikilinks") are text that looks like a link.
Ignore these when auditing for broken links.

## Link syntax gotcha
Links inside Markdown tables escape the pipe (`[[Note\|Alias]]`). A naive link checker reads the trailing backslash as part of the target and reports false breaks.

## Lesson IDs
155 notes carry an `id:` frontmatter field (the 137 lessons plus other notes). Lesson files are named `<ID> - <Title>.md`, e.g. `LNX-01 - Shell Navigation and Permissions.md`.

## Academy gotchas (2026-12-03)
- **Dev server does not test offline.** The service worker registers only in production builds. Use `npm run build && npm run preview` to test offline behaviour; the app uses `HashRouter`, so every route resolves to `index.html`.
- **Pyodide and Mermaid come from jsDelivr**, pinned (`pyodide/v0.27.2`, `mermaid@11.4.1`). Use Profile → Settings → Offline use → Make available offline once online (about 53 MB download, about 210 MB stored) so the service worker caches them before you go offline. A failed first load reports "Could not load the Python runtime…" and retries on the next call.
- **PGlite WASM is large** (`pglite.wasm` 9.5 MB + `pglite.data` 6.3 MB) and is fetched on first SQL use. Vite needs `optimizeDeps.exclude: ['@electric-sql/pglite']` (already set in `vite.config.ts`).
- **SQL runtime differences from a server** that surprise learners (and exercise authors): one database and one connection, so no `CREATE DATABASE`, no concurrent sessions, no `COPY` from server files, only `plpgsql`, session starts as superuser, 10 s timeout by worker restart. Table in `academy/docs/SQL_ENGINE.md`.
- **Datasets are deterministic**: a seeded PRNG generates them (no `random()` in SQL), the data's "today" is 2026-11-30 18:00 UTC, and each has deliberate edge cases (duplicates, NULLs, late rows, a broken running balance). Changing a generator changes expected results, so re-run the validator.
- **Validator semantics.** `validate-content.ts` runs host `python3` (Pyodide-only differences are caught by `validate-pyodide.ts`, which is the authority for Python), skips (and lists) exercises whose package the host lacks (pydantic, polars and duckdb: 3 skipped on 2026-12-03), and treats a starter that already passes as a failure. It takes about 2 minutes; filter with `--kind`, `--phase`, `--id`, `--only solution`.
- **Progress is per browser profile and origin.** Two ports (`localhost:5173` dev vs `4173` preview; daily use is `npm run build` then `npm run preview`) or two browsers each have their own IndexedDB; use Export / Import or the sync file to move progress.
- **Content ids** are kebab-case and globally unique within their kind; `content.test.ts` found two duplicate question ids during the P3 pass, so run it after every content edit.
- **Obsidian sees `academy/`.** The vault root contains `academy/` with Markdown docs and `node_modules/` when installed; if Obsidian search or graph gets noisy, exclude `academy/` in Obsidian's "Excluded files" setting. (Not configured in the brain; a suggestion.)
- **Pyodide validator and e2e setup (2026-12-03).** `npm run validate:pyodide` caches the runtime in `academy/.pyodide-cache/` (gitignored, about 190 MB; the first run downloads it from jsDelivr, later runs work offline; delete the folder to start clean). The `pyodide` devDependency must equal `PYODIDE_VERSION` in `src/engines/python/helpers.ts`: bump both together. `npm run test:e2e` needs a one-time `npx playwright install chromium` per machine, and its Python tests need internet. Details in `academy/scripts/README.md`.
- **e2e tests depend on exercise ids** `p3-select-where`, `p9-ex-py-heap-top-k` and `p1-m3-l1-ex2`; renaming one breaks the suite.
- **Polars in Pyodide:** `scan_csv` is slow, so lessons use `read_csv().lazy()`. **Module-level `asyncio.run(...)`** is rewritten to `await` by `src/engines/python/asyncRewrite.ts` so asyncio examples can be graded.
- **MinIO vs RustFS.** The academy uses `rustfs/rustfs:1.0.7` as its only local S3 (`academy/research/STORAGE_STATUS.md`); the vault and `21 - Resources` still say MinIO. When auditing, a MinIO mention outside `academy/` is expected, not a bug.
- **Superseded counts.** The CHANGELOG 2.0.0 entry quotes the first build's counts (149 lessons, 333 validated items); the current numbers are in `PROJECT_CONTEXT.md` and CHANGELOG 2.1.0.
