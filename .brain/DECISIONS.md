---
type: project-brain
title: Data Engineering Roadmap — Decisions
project: DataEngineering_Roadmap
last_updated: 2026-11-15
---

# ⚖️ Data Engineering Roadmap — Decisions

Created 2026-11-15 during the brain cleanup. The entries below were not new decisions: they were already stated in `PROJECT_CONTEXT.md` ("Technical Foundation & 2026 Modern Paradigm") and `CHANGELOG.md` 1.0.1, and are moved here so each has one home. Dates are the vault build date from git (`a61b182`, 2026-09-23). The five paradigm entries keep their original wording.

## 2026-09-23 — Curriculum ordering and tooling paradigm

1. **Modern ELT (dbt + DuckDB) Precedes Distributed Spark**: Single-node processing (DuckDB, Polars) handles sub-terabyte workloads with 90% less infrastructure overhead.
2. **Open Table Formats (Apache Iceberg) Before Distributed Compute**: Understanding metadata trees (snapshots, manifests, manifest lists) makes Spark partition tuning and write modes intuitive.
3. **Kafka KRaft Exclusivity**: Apache Kafka 4.0 removed ZooKeeper; event architectures are taught purely under KRaft metadata consensus.
4. **Airflow 3.x Asset-Centric Scheduling**: Replaces deprecated cron execution dates with event-driven `@asset` data dependencies and the TaskFlow API.
5. **Decoupled Local Infrastructure**: LocalStack and MinIO emulate AWS APIs locally with zero cloud spend.

---

## 2026-09-23 — Vanilla Markdown, no required plugins

### Decision
Build the vault in plain Markdown for Obsidian with zero required third-party plugins and zero automation dependencies. Progress tracking uses standard Markdown checkboxes and tables.

### Reason
Stated in `PROJECT_CONTEXT.md` overview: keeps the vault portable and dependency-free.

---

## 2026-09-23 — macOS-first, no Linux VM

### Decision
Treat macOS (Apple Silicon and Intel) as the primary and only required workstation. No Ubuntu, Linux VMs, WSL or dual-booting.

### Consequences
Lessons spell out BSD vs GNU differences (e.g. `sed -i ''`, `lsof` instead of `netstat`, `launchd` vs cron). See `CHANGELOG.md` 1.0.1.
