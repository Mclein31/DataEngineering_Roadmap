---
type: project-brain
title: Data Engineering Roadmap — TODO
project: DataEngineering_Roadmap
last_updated: 2026-12-03
---

# 📋 Data Engineering Roadmap — TODO

Vault: no open maintenance tasks. Study progress is tracked inside the vault (`00 - Dashboard/`, lesson `## Status` boxes) and, for the Academy, in the browser's IndexedDB, not here.

## Academy: open items (as of 2026-12-03, after the second follow-up round)

Both earlier open lists were worked through on 2026-12-03; what was done is in [[CHANGELOG]] 2.1.0 and 2.2.0. What remains:

### Maintenance with a date
- [ ] **Re-verify credential prices and status by 2027-06-01** (then every 1 June and 1 December). Checklist: `academy/research/CREDENTIALS.md` section 5. 49 entries; prices dated 2026-12-02, links and status re-checked 2026-12-03. Check by hand the three pages that block scripts (DataCamp Data Engineer, Oracle `1Z0-1195-26`, Oracle `1Z0-909`), the Oracle exam-code suffix (`-26` to `-27`) and the EDB price (renamed to "EDB Essentials for PostgreSQL").
- [ ] **Version re-check by 2027-06-01**, using `academy/research/FACTS_2026-12.md` as the baseline (product, version, source, what the academy says). Re-run the Phase 5 Spark plan output when Spark is bumped (it is quoted from 4.3.0), and bump the lakehouse Spark pairing (PySpark 4.1) once Maven Central has an `iceberg-spark-runtime-4.3` artifact.

### Possible improvements (not defects)
- [ ] **Polaris keeps its catalog in memory** in the P8 lesson and the lakehouse project: a container restart forgets the tables (the files stay in RustFS). Documented in the lesson with the recovery command. Optional: a PostgreSQL metastore plus `apache/polaris-admin-tool` bootstrap (same version as `apache/polaris`).
- [ ] **Polars `scan_csv` is slow in Pyodide**; the lessons use `read_csv().lazy()` instead. Revisit when Pyodide or Polars-in-browser changes.

The Obsidian vault is deliberately not synced with the app (owner decision 2026-12-03): the vault stays source material and is not edited from the academy work.
