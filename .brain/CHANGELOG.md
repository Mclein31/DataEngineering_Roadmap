---
type: project-brain
title: Data Engineering Roadmap — Changelog
project: DataEngineering_Roadmap
last_updated: 2026-12-03
---

# 📜 Data Engineering Roadmap — Changelog

## [2.0.0] - 2026-12-03 — Data Engineering Academy (`academy/`)
Brain updated 2026-12-03 from `academy/` as built and committed that day. The vault itself is unchanged.
### Added
- **Academy web app** in `academy/`: local-first, interactive learning app (React 18 + Vite 5 + TypeScript, plain CSS tokens adapted from the AdvanCare website, light and dark themes, installable PWA with an offline service worker). Pages: dashboard, roadmap, phase / module / lesson views, timed phase exams, spaced-repetition review, profile, practice playgrounds (SQL, Python, CLI, pipelines, challenges), projects catalogue / workspace / portfolio, certifications.
- **Curriculum**: 9 phases, 40 modules, 149 lessons, 1,243 questions (594 inline, 467 module, 182 exam), 315 graded exercises (154 SQL, 134 Python, 27 CLI), 18 projects with autogrades, 50 verified credentials (all `costVerifiedOn` 2026-12-02). Lesson tiers: 112 `browser`, 16 `local`, 14 `container`, 7 `cloud`.
- **Three in-browser engines**: PGlite (real PostgreSQL) with seven deterministic datasets and `EXPLAIN`; Pyodide 0.27.2 in a worker with timeouts and the network blocked; a simulated POSIX shell with an in-memory `git`.
- **Progress system**: IndexedDB store, SM-2 spaced repetition, weak-area tags, XP, streaks, achievements, study timer, notes and bookmarks; Export / Import JSON and a File System Access sync file with per-record merge and `sanitizeSnapshot` for untrusted imports.
- **Docs and research**: `academy/docs/` (ARCHITECTURE, SQL_ENGINE, PYTHON_ENGINE, CLI_ENGINE, DATASETS, EXECUTION_TIERS, SETUP) and `academy/research/` (CURRICULUM blueprint, SOURCES, CREDENTIALS, and audits AUDIT_P1_P6_P9, AUDIT_P2_P7, AUDIT_P3, AUDIT_P5_P8, all dated 2026-12-02/03).
- **Validation**: `src/content/content.test.ts` (structure) and `scripts/validate-content.ts` (behaviour: starter fails, solution scores 1). Run 2026-12-03: 333 of 333 pass (162 SQL, 144 Python, 27 CLI). 17 Vitest test files.
- **Phase 5/8 audit** (`academy/research/AUDIT_P5_P8.md`): three new Phase 8 lessons (catalog sharing, ML/GenAI data, case studies and ADRs), seven deepened Phase 5 lessons (Kafka KIP-848, transactions, Spark 4.x streaming state), two dead links replaced; 90 of 91 links return 200 (the other is a `.example` placeholder in code). Phase 4 has had no audit.
### Changed
- `.gitignore` now excludes `academy/node_modules/` and `academy/dist/`.
- Brain: `PROJECT_CONTEXT.md` (project is now vault + app, counts, how to run), `ARCHITECTURE.md` (new section 5), `DECISIONS.md` (nine academy decisions), `TODO.md` (open academy items). `_BRAIN/` index, status board and cross-project map updated for the app and its AdvanCare design reuse.
### Notes
- The vault's 186 Markdown files, lessons and wikilinks are unchanged. The academy replaced MinIO with RustFS / Garage in its own lessons (community MinIO image EOL); the vault still says MinIO.

## 2026-11-15 — Brain cleanup
- Verified counts against the vault: 186 Markdown files, 137 lessons (all with the 9 required sections), 14 Mermaid diagrams. Corrected the directory count (23, not 22) and the wikilink count (903 after the 2026-11-09 resource links; 12 intentional example links do not resolve).
- Added study progress (not started) to `PROJECT_CONTEXT.md` and a repository-layout section to `ARCHITECTURE.md`.
- Created `DECISIONS.md` (curriculum paradigm moved from `PROJECT_CONTEXT.md` with original wording, plus vanilla-Markdown and macOS-first decisions), `NOTES.md` (link-audit gotchas) and a one-line `TODO.md`. FLOW.json validated, no changes.

## 2026-11-09 — Study resources linked (from git log)
- **Changed**: Linked study resources from the weekly plan (`Home.md`), the five project READMEs and `Resource Library.md` (`5c28148`).

## [1.0.1] - 2026-09-23
### Changed
- **Strict macOS-First Compliance Audit**: Verified that 100% of curriculum lessons, exercises, capstone projects, and setup guides treat macOS (Apple Silicon & Intel) as the primary and supported workstation.
- **Removed OS Switching Friction**: Confirmed zero requirements for Ubuntu, Linux VMs, WSL, or dual-booting.
- **macOS vs Linux Tooling Nuances**: Added explicit macOS BSD vs GNU differences to lessons:
  - `LNX-01`: macOS default Zsh login shell (`~/.zshrc`) vs Bash script execution, and Activity Monitor.
  - `LNX-03`: BSD `sed -i ''` syntax vs GNU `sed -i`, and `brew install gnu-sed` (`gsed`) option.
  - `LNX-04`: Portable `#!/usr/bin/env bash` shebang and Homebrew Bash 5+ guidance.
  - `LNX-05`: macOS Full Disk Access permissions for `/usr/sbin/cron` and `launchd` architectural comparison.
  - `LNX-06`: macOS native `lsof -nP -iTCP:<PORT> -sTCP:LISTEN` standard vs unsupported Linux `netstat -tulpn`.
- **Software Setup Guide**: Added prominent "macOS-First Architecture & Operating Principles" banner to `Software Setup.md`.

## [1.0.0] - 2026-09-23
### Added
- **Full Vault Construction Completed**: Physically constructed all 22 required directories and 186 Markdown documents.
- **Curriculum Architecture**: Authored 137 modular, production-grade lesson files across Modules 02 through 17. Every lesson includes complete YAML frontmatter, objective, deep concepts, curated resources, practice tasks, Definition of Done completion criteria, macOS compatibility tables, notes, and bidirectional wikilinks.
- **Interactive Dashboard**: Built Command Center (`Home.md`), `Daily Log.md`, `Weekly Review.md`, and 40-skill `Skill Matrix.md`.
- **Roadmap & Progression**: Authored Master Roadmap with Mermaid flowcharts, 12-Month execution schedule, Weekly Study System, and Phase 1–5 overview guides.
- **Capstone Projects**: Engineered complete specifications, architecture blueprints, and verification checklists for 5 portfolio projects (Local Modern ELT, Scalable Lakehouse Spark Iceberg, Real-Time Streaming Ingestion, Production Cloud Platform Terraform, Converged Enterprise Lakehouse).
- **Certifications**: Created comprehensive study and preparation tracks for AWS Certified Data Engineer (DEA-C01), Databricks Certified Data Engineer Associate, and Microsoft Fabric Data Engineer (DP-700).
- **Interview Preparation**: Authored 50 High-Frequency SQL Drills, Python Data Wrangling Coding Bank, Systems Internals Question Defense, Behavioral STAR Incident Stories, Portfolio Presentation Playbook, and 30-point Job-Ready Checklist.
- **Resources**: Established central Resource Library (RES-01 to RES-23), macOS Software Setup Guide, Books & PDFs, Official Documentation index, and Practice Platforms directory.
- **Templates**: Standardized Lesson, Project, Weekly, Monthly, and Resource Templates in `99 - Templates/`.
- **Mermaid Diagrams**: Embedded 14 syntactically verified architectural diagrams across the curriculum and capstone projects.
- **Integrity Verification**: Audited vault with 100% passing tests: 0 broken wikilinks across 891 links, 0 placeholders, 100% macOS compatibility.
