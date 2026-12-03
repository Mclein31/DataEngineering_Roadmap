---
type: project-brain
title: Data Engineering Roadmap — TODO
project: DataEngineering_Roadmap
last_updated: 2026-12-03
---

# 📋 Data Engineering Roadmap — TODO

Vault: no open maintenance tasks. Study progress is tracked inside the vault (`00 - Dashboard/`, lesson `## Status` boxes) and, for the Academy, in the browser's IndexedDB, not here.

## Academy: open items (as of 2026-12-03, after the follow-up round)

The first round's open list was worked through on 2026-12-03 and committed the same day; what was done is in [[CHANGELOG]] 2.1.0. What remains:

### Maintenance with a date
- [ ] **Re-verify credential prices and status by 2027-06-01** (then every 1 June and 1 December). Checklist: `academy/research/CREDENTIALS.md` §5. All 50 entries carry `costVerifiedOn: 2026-12-02`. Also re-check the Oracle exam code suffix (`1Z0-1195-26` → `-27`) and the free tiers of Google Skills Starter and AWS Skill Builder.
- [ ] **Stale-fact re-check at the next review (by 2027-06-01).** Lessons state these as current on 2026-12-02/03: PostgreSQL 19, Airflow 3.4.0, Dagster / Prefect / Kestra versions, dbt Fusion and the "v2" track, Spark 4.3, Flink 2.3, Kafka 4.2, DuckDB 2.0.1, LocalStack, and RustFS 1.0.7 (young: the 1.0 line was weeks old; re-read `academy/research/STORAGE_STATUS.md` before bumping the tag).

### Owner decisions (not done)
- [ ] **Vault drift, and the vault still names MinIO.** The app's curriculum was rewritten from the vault, not generated from it, so a vault change does not reach the app. The academy uses RustFS everywhere (see [[DECISIONS]], "RustFS as the single local S3 store"); the vault and the `21 - Resources` notes still say MinIO. Decide whether the vault should point to the app, update its MinIO mentions, or stay as source material. Owner: the user.

### Verification gaps
- [ ] **`navigator.storage.persist()` has not been seen granted in a real (non-headless) browser.** The e2e suite runs headless Chromium. Check once in the daily browser (Profile → Settings) on both machines.
- [ ] **e2e Python tests need internet** (Pyodide loads from jsDelivr on the first run) and depend on the exercise ids/titles `p3-select-where`, `p9-ex-py-heap-top-k` and `p1-m3-l1-ex2`. Renaming one breaks `npm run test:e2e` until `e2e/` is updated.

### Content follow-ups
- [ ] **P5 `estimatedHours` was not recalculated** after its lessons grew (P7 went 45 → 48 and P8 36 → 40, with the arithmetic in `AUDIT_P5_P8.md`; P5 was left).
- [ ] **Catalyst / Tungsten `explain("formatted")` walkthrough in P5** is still a single mention; a worked example would help.
- [ ] **`tabulario/iceberg-rest:1.6.0` (used in a project) is unmaintained.** It works with RustFS (tested); replace it when a maintained REST catalog image is chosen.
- [ ] **Polars `scan_csv` is slow in Pyodide**; the lessons use `read_csv().lazy()` instead. Revisit when Pyodide or Polars-in-browser changes.
