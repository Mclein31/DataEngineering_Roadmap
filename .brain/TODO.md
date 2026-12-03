---
type: project-brain
title: Data Engineering Roadmap — TODO
project: DataEngineering_Roadmap
last_updated: 2026-12-03
---

# 📋 Data Engineering Roadmap — TODO

Vault: no open maintenance tasks. Study progress is tracked inside the vault (`00 - Dashboard/`, lesson `## Status` boxes) and, for the Academy, in the browser's IndexedDB, not here.

## Academy: open items (as of 2026-12-03)

### Maintenance with a date
- [ ] **Re-verify credential prices and status by 2027-06-01** (then every 1 June and 1 December). Checklist: `academy/research/CREDENTIALS.md` §5. All 50 entries carry `costVerifiedOn: 2026-12-02`. Also re-check the Oracle exam code suffix (`1Z0-1195-26` → `-27`) and the free tiers of Google Skills Starter and AWS Skill Builder.
- [ ] **Re-verify the MinIO status.** The academy replaced MinIO with RustFS / Garage in P1, P6 and P9 because the community image is EOL and `min.io/docs` redirects to the commercial AIStor (`AUDIT_P1_P6_P9.md` §3.1). The P2/P7 audit's "maintenance mode" note came from memory and search, not an official page, and it asked for re-verification. The vault still names MinIO (see [[DECISIONS]], decision 5 and the `21 - Resources` notes), so decide whether to update it.

### Verification gaps
- [ ] **Python exercises are validated with CPython, not Pyodide.** `scripts/validate-content.ts` runs host `python3` (the 2026-12-02 audits used 3.14.6), while the app runs Pyodide 0.27.2 (CPython 3.12, pandas 2.2, numpy 2.0). Add a Pyodide-in-Node (or headless browser) pass for the pandas/numpy exercises; until then, a pandas 2.x vs 3.x behaviour difference could mark a correct answer wrong. Python engine tests do not load Pyodide either (checked by hand in a browser).
- [ ] **Re-smoke-test the nine Phase 9 SQL exercises** that were first validated against contract-compliant stand-in seeds (`AUDIT_P1_P6_P9.md` §5.1). The full 2026-12-03 run passes all 333, so this is likely done; confirm and delete this line.
- [ ] **Worker layer is browser-verified only.** SQL timeout/terminate, the 3-session LRU notice and the IndexedDB playground across reloads were checked by hand in Chromium; there is no automated browser test.

### Performance
- [ ] **The `content` chunk is about 1.49 MB gzip (4.6 MB raw)** and loads as one piece. Consider per-phase dynamic imports (the registry in `src/content/index.ts` imports all nine phases statically) to help the 8 GB Linux laptop and first-load time. Measure first.
- [ ] **Offline needs priming.** The first visit must be online, and a Python (and pandas) exercise must be opened once so the service worker caches Pyodide; Mermaid also loads from a CDN the first time a diagram appears, so diagrams do not render offline until then. Consider a "Download for offline" action that prefetches the pinned CDN files.

### Content follow-ups recorded by the audits
- [ ] **Lesson depth.** Many lessons are below the 1,500-word target: P3 (14 lessons at 1,120–1,450 words), P2 and P7 (several near 1,000; the three new lessons are 600–900), and about seven P1/P9 lessons at 1,056–1,250 words (`p9-m4-l1`, `p1-m4-l1`, `p9-m1-l3`, `p9-m3-l1`, `p9-m2-l6`, `p1-m2-l3`, `p1-m4-l3`). Depth was chosen over padding; deepen only where there is something real to teach.
- [ ] **Phase 9 inline quizzes.** Eight Phase 9 lessons (`p9-m1-l1`–`l3`, `p9-m2-l6`, `p9-m3-l1`, `p9-m3-l3`, `p9-m4-l1`, `p9-m4-l2`) bundle 2–3 questions in one `quiz` block; split into two interleaved blocks.
- [ ] **Phase exams for P2/P7** were not extended with questions for the three new lessons (`p2-validation-cli`, `p2-concurrency-rate-limits`, `p7-m4-l3-openlineage-lineage`).
- [ ] **Missing coverage noted by the audits:** an Airflow-vs-other-orchestrators lesson in P7; Polars/DuckDB graded exercises in P2 (not runnable in the browser); a retention-cohort graded exercise in P3.
- [ ] **Pydantic v2 and `asyncio` examples** are read-only because the Pyodide sandbox cannot run them (`AUDIT_P2_P7.md`).
- [ ] **Phase 5/8 audit follow-ups** (`AUDIT_P5_P8.md`): `p5-event-time-windows-watermarks` is still thin (about 1,050 words); the Flink-vs-Spark comparison in P8 is short; P8 `estimatedHours` is 36 against the blueprint's 60; module quizzes and the P8 exam do not yet cover the three new P8 lessons.
- [ ] **Audit Phase 4** against the blueprint and check its reference links (the only phase without an `AUDIT_*.md`).
- [ ] **Stale-fact checks.** Lessons state PostgreSQL 19.0 as current and Airflow 3, dbt Fusion (Preview/Beta), GitHub Actions `checkout@v6`, Spark 4.x and Kafka 4.0 facts as of 2026-12-02/03; re-check at the next credential review.

### Housekeeping
- [ ] **Vault drift.** The app's curriculum was rewritten from the vault, not generated from it; if a vault lesson changes, the matching app lesson does not. Decide whether the vault should point to the app, or the reverse.
