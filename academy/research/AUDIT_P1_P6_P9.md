# Audit & Remediation Report: Phases 1, 6, and 9

> **Audit Date:** `2026-12-02`
> **Scope (Owned Files):** `academy/src/content/phases/p1-foundations.ts` + `p1/**`, `p6-cloud.ts` + `p6/**`, `p9-career.ts` + `p9/**`
> **Reference Blueprints:** [CURRICULUM.md](./CURRICULUM.md), [SOURCES.md](./SOURCES.md), [CREDENTIALS.md](./CREDENTIALS.md), [DATASETS.md](../docs/DATASETS.md)
> **Goal:** Audit Phases 1, 6, and 9 against the 2026 curriculum blueprint and certification coverage matrix, fix structural and depth gaps directly in the TypeScript content, verify every external URL with `curl`, cross-check volatile cloud/tooling facts, and validate every graded exercise (`starter` fails, `solution` passes).

---

## Executive Summary (Before vs. After)

| Metric | Phase 1 (`p1-foundations`) | Phase 6 (`p6-cloud`) | Phase 9 (`p9-career`) | Combined Total |
|---|---:|---:|---:|---:|
| **Modules** | 4 → **4** | 4 → **4** | 4 → **4** | 12 → **12** |
| **Lessons** | 13 → **14** (+1) | 12 → **13** (+1) | 17 → **19** (+2) | 42 → **46** (+4) |
| **Teaching Words (Total)** | 16,953 → **19,702** (+2,749) | 13,919 → **17,634** (+3,715) | 17,412 → **25,481** (+8,069) | 48,284 → **62,817** (+14,533) |
| **Avg Teaching Words / Lesson** | 1,304 → **1,407** (+103) | 1,160 → **1,356** (+196) | 1,024 → **1,341** (+317) | 1,150 → **1,366** (+216) |
| **Questions (Inline + Quiz + Exam)** | 116 → **120** (+4) | 99 → **103** (+4) | 129 → **145** (+16) | 344 → **368** (+24) |
| **Graded Exercises (Total)** | 24 → **25** (+1) | 19 → **20** (+1) | 44 → **46** (+2) | 87 → **91** (+4) |
| **Exercises by Kind (After)** | 19 CLI · 6 Py · 0 SQL | 1 CLI · 13 Py · 6 SQL | 3 CLI · 22 Py · 21 SQL | **23 CLI · 41 Py · 27 SQL** |
| **Estimated Study Hours** | 32 → **38 hrs** | 42 → **50 hrs** | 48 → **56 hrs** | 122 → **144 hrs** |
| **Clickable `references[]` URLs (200 OK)** | 45 / 45 (**100%**) | 69 / 69 (**100%**) | 47 / 47 (**100%**) | **155 / 155 unique (100%)** |
| **Exercise Validation (`starter` fails / `solution` passes)** | **25 / 25** (100%) | **20 / 20** (100%) | **46 / 46** (100%) | **91 / 91 (100%)** |
| **TypeScript (`tsc --noEmit`) Errors in Owned Files** | **0** | **0** | **0** | **0** |

*Word-count methodology:* `teachingWords` counts prose + code inside `text` and `callout` blocks (excluding Mermaid diagram syntax and raw Markdown punctuation symbols).

---

## 1. Blueprint & Certification Coverage Audit

> **Status Legend:** `covered` = taught thoroughly with examples/exercises; `thin` = mentioned briefly or missing concrete patterns/examples; `missing` = absent as a dedicated topic or section prior to this audit.

### 1.1 Phase 1 (`p1-foundations`): CS, Linux, Networking & Git Foundations

Phase 1 in the codebase keeps its existing 4-module ordering (`p1-m1-computer-architecture`, `p1-m2-networking`, `p1-m3-linux-cli`, `p1-m4-git-practices`) so saved learner progress and IDs stay intact while covering all 4 blueprint modules in [CURRICULUM.md](./CURRICULUM.md) (`p1-m1-systems-cli`, `p1-m2-git-workflow`, `p1-m3-networking-http`, `p1-m4-cs-data-formats`).

| Blueprint Learning Outcome / Topic (`CURRICULUM.md`) | Mapped Academy Location | Initial Status | Remediation Applied | Final Status |
|---|---|---|---|---|
| **Hardware physics: CPU cache, memory hierarchy & storage latencies** | `p1-m1-l1-cpu-memory-storage` | `covered` | Verified latency table, row vs. column scan intuition, and Python exercise. | `covered` |
| **OS processes, threads, virtual memory & OOM kills** | `p1-m1-l2-os-processes-threads` | `covered` | Verified OOM exit-137 diagnostics and CLI exercise. | `covered` |
| **Programming logic, data structures & Big-O for data volumes** | `p1-m1-l3-algorithms-complexity` | `covered` | Verified O(N²) vs. O(N) hash-join lesson and Python exercise. | `covered` |
| **Character encodings (UTF-8 / BOM / mojibake), UTC ISO-8601 timezones, IEEE-754 float vs. `Decimal`** | `p1-m1-l4-encodings-formats-compression` *(NEW)* | **`missing`** | **Added full Lesson 4** (1,599 words, Mermaid format pipeline diagram, 2 inline quizzes / 4 Qs, graded Python exercise `p1-m1-l4-ex1`, 5 official refs). | **`covered`** |
| **Row vs. columnar serialization formats (CSV, JSON/NDJSON, Avro, Parquet, Arrow)** | `p1-m1-l4-encodings-formats-compression` *(NEW)* | **`missing`** | Added trade-off matrix, splittability analysis, and worked NDJSON/Parquet/Arrow comparisons in new Lesson 4. | **`covered`** |
| **Compression codecs (`gzip`, `snappy`, `zstd`) & SHA-256 payload checksums** | `p1-m1-l4-encodings-formats-compression` *(NEW)* | **`missing`** | Added codec benchmark table (ratio, speed, splittability), `zlib`/SHA-256 integrity checks in new Lesson 4 + exercise. | **`covered`** |
| **OSI/TCP-IP mental model, IPv4/CIDR & ports** | `p1-m2-l1-osi-tcp-ip-ports` | `covered` | Cleaned personal host username `mclein` → `learner` and stale `MinIO` → `RustFS`. | `covered` |
| **DNS, HTTP/HTTPS, TLS & REST anatomy** | `p1-m2-l2-dns-http-tls-rest` | `covered` | Replaced WAF-403 Cloudflare DNS link with MDN DNS + IETF RFC 1035. | `covered` |
| **API Auth (API Keys, Bearer/JWT, OAuth 2.0 Client Credentials)** | `p1-m2-l2-dns-http-tls-rest` | **`thin`** | Added dedicated **API Authentication** section (header placement, short-lived tokens, secret hygiene). | **`covered`** |
| **API pagination, rate limits (`429 Retry-After`) & Push vs. Pull / Webhooks (HMAC verification)** | `p1-m2-l2-dns-http-tls-rest` | **`thin`** | Pagination/429 was covered; **added Push vs. Pull Ingestion & Webhooks** section (HMAC-SHA256 verification, fast 200 ACK, queue decoupling, idempotent dedup). | **`covered`** |
| **API inspection (`curl`), SSH keys & network troubleshooting** | `p1-m2-l3-curl-ssh-diagnostics` | `covered` | Verified `curl -v`, SSH Ed25519 key permissions (`0600`), and CLI diagnostics. | `covered` |
| **POSIX filesystem hierarchy, paths & `chmod` permissions** | `p1-m3-l1-filesystem-navigation-permissions` | `covered` | Replaced personal username `mclein` → `learner` in `ls -l` walkthrough. | `covered` |
| **Processes, signals, `nohup`/`tmux`, `lsof` vs. `ss`, env vars & package managers** | `p1-m3-l2-processes-env-packages` | **`thin`** (1,016w) | **Deepened to 1,503 words**: added process states (`R/S/D/Z`), `nohup`/`tmux`/`SIGHUP`, `lsof` (macOS) vs. `ss` (Linux), CLI-arg password leak warning, subshell variable scoping, and Northstar incident walkthrough. | **`covered`** |
| **Standard streams (`stdin`/`stdout`/`stderr`), pipes & text wrangling (`grep`, `sed`, `awk`, `cut`, `sort`, `uniq`)** | `p1-m3-l3-streams-pipes-text-processing` | `covered` | Verified two graded CLI exercises and exit-code pipeline behavior. | `covered` |
| **Defensive Bash scripting (`set -euo pipefail`), `cron`/`launchd` & macOS BSD vs. Linux GNU portability** | `p1-m3-l4-bash-scripting-scheduling` | **`thin`** (portability) | Replaced `/Users/mclein/` with `/Users/learner/` in `launchd` plist; **added BSD vs. GNU `sed -i` and `date` portability section**. | **`covered`** |
| **Git object model (blobs, trees, commits), staging & `.gitignore` secrets hygiene** | `p1-m4-l1-git-internals-staging` | `covered` | Updated `S3/GCS/MinIO` → `S3/GCS/RustFS`; verified 2 CLI git exercises. | `covered` |
| **Branching, merging, rebasing, conflict resolution & safe recovery (`reflog`, `restore`, `reset`, `revert`)** | `p1-m4-l2-branching-merging-rebasing` | **`thin`** (`revert`) | **Added Safe Recovery Matrix (`git revert` vs. `git reset` vs. `git restore`)** with shared-branch safety rules + verified `git-revert` official ref. | **`covered`** |
| **Pull requests, Conventional Commits, SemVer & documentation** | `p1-m4-l3-github-prs-semver-docs` | `covered` | Updated redirected GitHub PR docs URL to canonical path. | `covered` |

*Certification alignment (Phase 1):* Covers Linux Foundation `LFS101` / `LFCA` core Linux, networking, and Git domains plus Cisco `Networking Basics` fundamentals.

---

### 1.2 Phase 6 (`p6-cloud`): Cloud Data Engineering (AWS, GCP, Azure/Fabric, Databricks & Snowflake)

| Blueprint Learning Outcome / Topic (`CURRICULUM.md`) | Mapped Academy Location | Initial Status | Remediation Applied | Final Status |
|---|---|---|---|---|
| **Cloud models (IaaS/PaaS/SaaS/Serverless), Regions/AZs & Shared Responsibility** | `p6-m1-l1-cloud-models-and-global-infra` | `covered` | Verified AWS/GCP/Azure shared-responsibility citations and Python TCO exercise. | `covered` |
| **IAM least privilege, STS roles, service accounts & VPC networking (private subnets, VPC endpoints, NAT)** | `p6-m1-l2-iam-and-vpc-networking` | `covered` | Verified policy evaluation logic, VPC gateway endpoints, and Python IAM validator. | `covered` |
| **Encryption at rest & in transit (TLS, Envelope Encryption DEK/KEK, AWS KMS / GCP CMEK, Deny-Unencrypted policies)** | `p6-m1-l2` + `p6-m2-l1` | **`missing`** | **Added dedicated Encryption at Rest & In Transit section** (TLS 1.3, SSE-S3/SSE-KMS envelope encryption, Bucket Keys, GCP CMEK) in `p6-m1-l2` + S3 `DenyInsecureTransport` / KMS bucket policy example in `p6-m2-l1` + AWS KMS ref. | **`covered`** |
| **Cloud pricing models, free tiers (2025/2026 terms) & cost alarms** | `p6-m1-l3-cost-control-and-local-emulation` | **`thin`** (stale 2025/2026 terms) | Updated AWS Free Tier (July 2025 Free Plan vs. Paid Plan $200 credits + 12-mo carryover), Fabric F4/F64 60-day trial, and **Google Skills (`skills.google`)**. | **`covered`** |
| **Zero-bill local emulation: LocalStack Hobby (`LOCALSTACK_AUTH_TOKEN`), RustFS & Garage (replacing EOL MinIO)** | `p6-m1-l3`, `p6-m2-l1`, `p6-m2-l3`, `p6-m4-l3` | **`thin`** (stale MinIO/LocalStack) | Added **2026 LocalStack `v2026.03.0+` auth-token requirement** and **MinIO community Docker EOL warning**; replaced MinIO CLI/Compose snippets and `min.io` link with **RustFS** (`docs.rustfs.com`) and **Garage** (`garagehq.deuxfleurs.fr`). | **`covered`** |
| **AWS S3 storage classes, lifecycle policies, prefix partitioning & IAM roles** | `p6-m2-l1-s3-lakehouse-and-iam` | `covered` | Added S3 encryption enforcement policy and `LOCALSTACK_AUTH_TOKEN` note. | `covered` |
| **AWS Glue Data Catalog/ETL, Amazon Athena & Redshift Serverless (RA3/RPU)** | `p6-m2-l2-glue-athena-and-redshift` | `covered` | Verified Redshift Serverless 4 RPU minimum and added AWS Glue 6.0 (~$0.308/DPU-hr, Flex/Graviton) pricing update. | `covered` |
| **AWS Compute (Lambda, Glue ETL, EMR Serverless) & Streaming (Kinesis Data Streams, Amazon Data Firehose)** | `p6-m2-l3-compute-streaming-and-reference-arch` | `covered` | Verified Feb 2024 Amazon Data Firehose rename and Lambda/EMR Serverless guidance. | `covered` |
| **AWS CDC & Kafka (AWS DMS, Amazon MSK KRaft)** | `p6-m2-l3-compute-streaming-and-reference-arch` | **`missing`** | **Added AWS DMS (WAL/binlog CDC) & Amazon MSK (KRaft / Serverless)** sections + verified AWS DMS ref. | **`covered`** |
| **AWS Orchestration (EventBridge, Step Functions, MWAA + ~$300+/mo cost-floor warning)** | `p6-m2-l3-compute-streaming-and-reference-arch` | **`missing`** | **Added EventBridge / Step Functions / MWAA orchestration decision guide** + AWS Step Functions ref. | **`covered`** |
| **AWS Operations, Auditing & Governance (CloudWatch, CloudTrail, AWS Lake Formation LF-Tags, Amazon Macie)** | `p6-m2-l3-compute-streaming-and-reference-arch` | **`missing`** | **Added dedicated AWS Operations, Auditing & Governance section** + CloudTrail & Lake Formation official refs (lesson deepened 970w → 1,558w). | **`covered`** |
| **GCS storage classes, GCP IAM & BigQuery serverless architecture (Sandbox + Editions)** | `p6-m3-l1-gcs-iam-and-bigquery-core` | `covered` (dead 404 ref) | Fixed **HTTP 404** `bigquery/docs/architecture` → `storage_overview` + `introduction`; added **Google Skills (`skills.google`)** 35 monthly free credits note. | `covered` |
| **BigQuery partitioning, clustering, `INFORMATION_SCHEMA` cost governance, BI Engine & BQML** | `p6-m3-l2-bigquery-partitioning-clustering-sql` | **`thin`** (1,035w) | Deepened to 1,230 words with `INFORMATION_SCHEMA.JOBS_BY_PROJECT` cost-audit SQL, `partition_expiration_days`, automatic re-clustering, BI Engine, and BigQuery ML overview. | **`covered`** |
| **GCP Ingestion (Pub/Sub, Cloud Datastream CDC, Storage Transfer Service) & Processing (Apache Beam / Dataflow, Dataproc, Composer)** | `p6-m3-l3-gcp-streaming-spark-orchestration` | **`thin`** (1,007w; missing Datastream/STS) | **Added Cloud Datastream (serverless CDC)** and **Storage Transfer Service** sections + verified Datastream ref. | **`covered`** |
| **GCP Storage Selection Matrix (GCS, BigQuery, Cloud SQL, Spanner, Bigtable, Firestore) & Governance (Dataplex, Sensitive Data Protection / Cloud DLP)** | `p6-m3-l3-gcp-streaming-spark-orchestration` | **`missing`** | **Added full 6-store GCP Storage Selection Matrix** and **Dataplex Universal Catalog + Sensitive Data Protection (DLP)** governance section + 2 verified GCP refs (lesson deepened 1,007w → 1,479w). | **`covered`** |
| **Azure Data Stack (ADLS Gen2, ADF, Synapse vs. Fabric positioning) & Databricks (Delta, Unity Catalog, Auto Loader, Lakeflow, DABs)** | `p6-m4-l1-azure-data-stack` | **`thin`** (missing Auto Loader/Lakeflow/DABs) | **Added Databricks Auto Loader (`cloudFiles`), Lakeflow Jobs & Lakeflow Spark Declarative Pipelines (formerly DLT), and Databricks Asset Bundles (DABs)** + 2 verified Databricks docs refs (1,034w → 1,242w). | **`covered`** |
| **Microsoft Fabric (OneLake, Lakehouse, Warehouse, Shortcuts, Eventhouse/KQL, Mirroring, Git/Deployment Pipelines, DP-700)** | `p6-m4-l2-microsoft-fabric-onelake` | **`thin`** (1,017w; missing RTI/Mirroring/Git) | **Added Fabric Real-Time Intelligence (Eventhouse / KQL), OneLake Mirroring, and Fabric Git Integration & Deployment Pipelines**; clarified 60-day trial (F4/F64 + 1 TB OneLake) + 2 verified Microsoft Learn refs (1,017w → 1,221w). | **`covered`** |
| **Snowflake Cloud Warehouse Architecture (Virtual Warehouses, Auto-Suspend, Micro-Partitions, Clustering, Snowpipe, Iceberg)** | `p6-m4-l3-snowflake-architecture` *(NEW)* | **`missing`** | **Added full Snowflake lesson** (1,448 words, 3-layer Mermaid diagram, worked credit & micro-partition pruning math, 2 inline quizzes / 4 Qs, graded Python exercise `p6-ex-snowflake-credit-pruning`, 4 verified `docs.snowflake.com` refs). | **`covered`** |
| **Cross-cloud Service Rosetta Stone & Multi-Cloud Portability Patterns** | `p6-m4-l3-choosing-a-cloud-and-multicloud` | `covered` | Expanded cross-cloud comparison with Snowflake/Databricks positioning, RustFS/Garage/LocalStack Hobby update, and canonical GCP analytics URL. | `covered` |

*Certification Coverage Matrix Alignment (`CURRICULUM.md` §3):*
- **AWS DEA-C01:** Closed Phase 6 gaps in Domain 1 (DMS, MSK, EventBridge/Step Functions/MWAA), Domain 3 (CloudWatch/CloudTrail), and Domain 4 (KMS envelope encryption, Lake Formation LF-Tags, Macie). Intentional vendor-UI exam-prep boundaries remain as documented in `CURRICULUM.md` §3.1 (QuickSight SPICE admin, Glue DataBrew visual recipes, AppFlow connectors, deep DynamoDB GSI tuning).
- **GCP PDE:** Closed Phase 6 gaps in Section 2 (Datastream CDC, Storage Transfer Service), Section 3 (6-store selection matrix across Cloud SQL, Spanner, Bigtable, Firestore, GCS, BigQuery), Section 4 (BQML & BI Engine overview), and Section 5 (`INFORMATION_SCHEMA` FinOps, Dataplex, Cloud DLP). Intentional vendor-UI/SDK boundaries remain per §3.2 (LookML, Connected Sheets, Cloud Data Fusion CDAP, deep Spanner TrueTime/Bigtable row-key labs).
- **Microsoft DP-700:** Closed conceptual gaps in Real-Time Intelligence (Eventhouse/KQL), OneLake Mirroring, Fabric Git/Deployment Pipelines, and F4/F64 trial/SKU economics. Learners targeting DP-700 still pair the Academy with Microsoft Learn hands-on KQL/Capacity Metrics labs as noted in §3.3.
- **Databricks Associate/Professional:** Closed conceptual gaps in Auto Loader (`cloudFiles`), Lakeflow Jobs, Lakeflow Spark Declarative Pipelines, and DABs (`databricks.yml`), aligned to the 7-domain Associate blueprint (§3.4).

---

### 1.3 Phase 9 (`p9-career`): Portfolio Capstones, Technical Interviews, System Design & Certifications

Phase 9 in the codebase organizes the 3 blueprint modules (`p9-m1-capstone-architecture`, `p9-m2-technical-interviews`, `p9-m3-career-certifications`) across 4 focused modules (`p9-m1-system-design`, `p9-m2-technical-interviews`, `p9-m3-portfolio-github`, `p9-m4-career-readiness`). All blueprint outcomes map cleanly below:

| Blueprint Learning Outcome / Topic (`CURRICULUM.md`) | Mapped Academy Location | Initial Status | Remediation Applied | Final Status |
|---|---|---|---|---|
| **45-Minute Data System Design Framework: requirements, sizing math, architecture, failure modes & trade-offs** | `p9-m1-l1` through `p9-m1-l4` | `covered` (`l4` thin) | Deepened `p9-m1-l4` (1,006w → 1,381w) with an **Interview Curveball Playbook** (10× spike, 50% cost cut, multi-region RPO/RTO DR, 6-month backfill), **Interview Scorecard Rubric**, and 2nd inline quiz; canonicalized AWS Analytics Lens URL in `p9-m1-l1`. | **`covered`** |
| **Timed SQL Technical Screen Drills (Top-N, running totals, dedup, gaps-and-islands, cohorts, funnels, sessionization, anti-joins, recursive CTEs, pivots, SLAs)** | `p9-m2-l1`, `p9-m2-l2`, `p9-m2-l3` | **`thin` prose** (813–896w) | Deepened all 3 lessons to **1,456–1,533 words** each with execution traces, `RANGE` vs. `ROWS` calendar-gap analysis, state-change `LAG()` islands, right-censoring, strict sequential funnels, `EXPLAIN` anti-join plans, bottom-up recursive closure, and a 2nd inline quiz per lesson. Verified all 14 SQL exercises on PGlite. | **`covered`** |
| **Timed Python DE Coding Drills (log parsing, hash joins, heaps, k-way merge, streaming generators, nested JSON, reconciliation)** | `p9-m2-l4`, `p9-m2-l5` | **`thin` prose** (568–710w) | Deepened both lessons from the **two thinnest in the entire audit** to **1,391w** and **1,411w** with p95/p99 tail-latency math, `ExitStack` + `heapq.merge` full code, CPython dict RAM overhead, generator stack suspension & exhaustion traps, webhook flattening + 5% DLQ circuit breaker, `Decimal` reconciliation set algebra, `tracemalloc` benchmark, and 2nd inline quizzes. Verified all 8 Python exercises. | **`covered`** |
| **Systems Internals Rapid-Fire Defense (B-Trees, WAL/MVCC, Parquet, Catalyst/AQE, Kafka 4 KRaft, Iceberg, IAM)** | `p9-m2-l6-de-scenario-defense` | `covered` | Verified Kafka 4.0 KRaft-only and Spark 4 / Iceberg currency + SQL fan-out debugging exercise. | `covered` |
| **Live Dimensional Modeling Whiteboard (requirements → grain → facts/dimensions → bridge tables → SCD Type 2 → SQL verification)** | `p9-m2-l7-dimensional-modeling-whiteboard` *(NEW)* | **`missing`** | **Added full Lesson 7** (1,514 words, Mermaid ER star schema, 6-step 45-min whiteboard protocol, E-Commerce + Ride-Share blueprints, 2 inline quizzes / 4 Qs, graded PGlite SQL SCD Type 2 exercise `p9-ex-sql-dim-model-scd2`, 2 verified refs). | **`covered`** |
| **What hiring managers audit in a DE repo & engineering-grade READMEs** | `p9-m3-l1-credible-projects-readme` | `covered` | Updated `LocalStack/MinIO` → `LocalStack Hobby / RustFS / Garage` across local reproducibility guidance. | `covered` |
| **Repo blueprint, 8 GB-safe Docker Compose (`--profile`, `mem_limit`), automated tests & GitHub Actions CI/OIDC** | `p9-m3-l2-diagrams-testing-ci` | **`thin`** (873w) | **Deepened to 1,458 words**: added `uv` CI caching, GitHub Actions OIDC, 3-layer DE testing pyramid, 8 GB-safe `docker-compose.yml` with `--profile` and `mem_limit`, Pydantic schema-drift regression test, multi-job CI YAML, 2nd inline quiz, and canonical GitHub Docs URLs. | **`covered`** |
| **Capstone Track A (Junior Local Modern ELT) vs. Track B (Mid-Level Lakehouse, Streaming & IaC) + GitHub curation** | `p9-m3-l3-presenting-academy-projects-github` | **`thin`** (missing Track A/B split) | **Added explicit Track A (Junior ELT) vs. Track B (Mid-Level Lakehouse & IaC)** comparison matrix and README storytelling guidance (1,138w → 1,322w). | **`covered`** |
| **Resume craft & STAR+L behavioral stories** | `p9-m4-l1`, `p9-m4-l2` | `covered` | Replaced WAF-403 `bls.gov` ref in `p9-m4-l1` with verified `https://survey.stackoverflow.co/` and canonicalized GitHub Profile README URL. | `covered` |
| **Job-search positioning (Junior vs. Mid-Level rubric & team data-maturity red flags)** | `p9-m4-l3-job-search-strategy` | **`thin`** (967w) | **Deepened to 1,187 words** with Junior vs. Mid-Level hiring rubric, team data-maturity red flags, 2nd inline quiz, and verified Stack Overflow Survey ref. | **`covered`** |
| **Smart Certification Sequencing (Free Credentials First, Paid Proctored Second; retired exam warnings)** | `p9-m4-l4-certification-roadmap` *(NEW)* | **`missing`** | **Added full Certification Roadmap lesson** (1,515 words, Mermaid decision flowchart, free-first badge table incl. **Google Skills `skills.google`**, active paid exams table aligned to [CREDENTIALS.md](./CREDENTIALS.md), retired exam trap table, 6-week prep sprint, 2 inline quizzes / 4 Qs, graded Python exercise `p9-ex-py-cert-roadmap-planner`, 6 verified refs). | **`covered`** |
| **30-Point Job-Ready Verification & Continuing Learning Loop** | `p9-m4-l4-job-ready-checklist-continuing-learning` | **`thin`** (935w) | Deepened to 1,216 words with expanded 30/60/90-day onboarding guide and 14-day weak-tag remediation sprint (plus its 30 diagnostic self-check questions). | **`covered`** |

---

## 2. Depth & Word-Count Remediation

### 2.1 The 6 Thinnest Lessons Deepened (Plus Next 3 Thinnest Across P6 & P1)

| Rank (Before) | Phase / Lesson ID | Before Words | After Words | Delta | Concrete Engineering Depth Added (No Padding) |
|---:|---|---:|---:|---:|---|
| 1 | `p9-m2-l5-python-files-generators-pipelines` | 568 | **1,411** | **+843 (+148%)** | Generator stack-frame suspension & single-use exhaustion trap, defensive nested webhook flattening + 5% DLQ circuit-breaker code, `Decimal` reconciliation set algebra, `tracemalloc` benchmark, 2nd inline quiz. |
| 2 | `p9-m2-l4-python-logs-dicts-heaps` | 710 | **1,391** | **+681 (+96%)** | p95/p99 tail latency vs. mean, missing-key Left-Join hygiene, size-K min-heap trace, complete `ExitStack` + `heapq.merge` multi-file code, CPython `dict` RAM overhead math, 2nd inline quiz. |
| 3 | `p9-m2-l3-sql-advanced-joins-hierarchies` | 813 | **1,456** | **+643 (+79%)** | `NOT EXISTS` vs. `NOT IN` PostgreSQL `EXPLAIN` hash anti-join plans, bottom-up recursive closure rollup, `FILTER (WHERE ...)` vs. `CASE` dialect portability, in-flight SLA NULL semantics, 2nd inline quiz. |
| 4 | `p9-m3-l2-diagrams-testing-ci` | 873 | **1,458** | **+585 (+67%)** | `uv` CI dependency caching, GitHub Actions OIDC keyless auth, 3-layer DE test pyramid, 8 GB-safe `docker-compose.yml` (`--profile` + `mem_limit`), Pydantic schema-drift test, multi-job CI YAML, 2nd inline quiz. |
| 5 | `p9-m2-l1-sql-ranking-running-dedup` | 890 | **1,476** | **+586 (+66%)** | Window vs. correlated subquery O(N log N) vs. O(N²) complexity, calendar-gap `RANGE` vs. `ROWS` trap, step-by-step deterministic deduplication trace, composite index sort elimination, 2nd inline quiz. |
| 6 | `p9-m2-l2-sql-gaps-cohorts-funnels` | 896 | **1,533** | **+637 (+71%)** | State-change `LAG()` islands, cohort right-censoring bias, strict sequential funnel SQL, calendar-spine `generate_series` MoM SQL without silent gap drops, 2nd inline quiz. |
| 7 *(P6 thinnest)* | `p6-m2-l3-compute-streaming-and-reference-arch` | 970 | **1,558** | **+588 (+61%)** | AWS DMS (CDC), Amazon MSK (KRaft / Serverless), EventBridge / Step Functions / MWAA (with ~$300+/mo floor warning), CloudWatch, CloudTrail, AWS Lake Formation + LF-Tags, Amazon Macie. |
| 8 *(P6 #2 thinnest)* | `p6-m3-l3-gcp-streaming-spark-orchestration` | 1,007 | **1,479** | **+472 (+47%)** | Cloud Datastream (serverless CDC), Storage Transfer Service, 6-store GCP Storage Selection Matrix, Dataplex Universal Catalog, and Sensitive Data Protection (Cloud DLP). |
| 9 *(P1 thinnest)* | `p1-m3-l2-processes-env-packages` | 1,016 | **1,503** | **+487 (+48%)** | Process states (`R/S/D/Z`), `nohup`/`tmux`/`SIGHUP`, `lsof` (macOS) vs. `ss` (Linux), CLI-argument credential leak warning, subshell variable scoping, and Northstar incident walkthrough. |

### 2.2 Four Newly Added Full Lessons (Blueprint Gaps Closed)

| Phase | New Lesson ID | Teaching Words | Diagrams | Inline Checks | Graded Exercise | Refs (All 200 OK) |
|---|---|---:|---:|---:|---|---:|
| Phase 1 | `p1-m1-l4-encodings-formats-compression` | **1,599** | 1 Mermaid | 2 blocks (4 Qs) | `p1-m1-l4-ex1` (Python) | 5 |
| Phase 6 | `p6-m4-l3-snowflake-architecture` | **1,448** | 1 Mermaid | 2 blocks (4 Qs) | `p6-ex-snowflake-credit-pruning` (Python) | 4 |
| Phase 9 | `p9-m2-l7-dimensional-modeling-whiteboard` | **1,514** | 1 Mermaid | 2 blocks (4 Qs) | `p9-ex-sql-dim-model-scd2` (SQL) | 2 |
| Phase 9 | `p9-m4-l4-certification-roadmap` | **1,515** | 1 Mermaid | 2 blocks (4 Qs) | `p9-ex-py-cert-roadmap-planner` (Python) | 6 |

### 2.3 Honest Depth Notes (Status After the 2026-12-03 Follow-Up)

- **Closed - depth.** The seven lessons that the original pass left at 1,056-1,250 words (`p9-m4-l1`, `p1-m4-l1`, `p9-m1-l3`, `p9-m3-l1`, `p9-m2-l6`, `p1-m2-l3`, `p1-m4-l3`) were deepened with real material (see 2.4). No P1 or P9 lesson is now below 1,200 teaching words (`lessonwords.ts 1 1200` and `lessonwords.ts 9 1200` list nothing); the shortest are `p9-m4-l4-job-ready-checklist-continuing-learning` (1,200) and `p9-m4-l3-job-search-strategy` (1,234).
- **Closed - bundled Phase 9 quizzes.** All eight Phase 9 lessons named by the first audit (`p9-m1-l1`, `l2`, `l3`, `p9-m2-l6`, `p9-m3-l1`, `l3`, `p9-m4-l1`, `l2`) now carry one question per `quiz` block, each placed after the section that teaches it (see 2.4).
- **Open, deliberately kept - 11 two-question blocks.** After the pass, 11 inline `quiz` blocks across P1/P9 still hold two questions (the five 6-question blocks of `p9-m4-l4-job-ready-checklist-continuing-learning` are a self-assessment, not inline checks). Each pair tests sibling facts from one section (for example `head` and `mkdir -p` in `p1-m3-l1`, or the `403` and retryable-status questions in `p1-m2-l2`), or tests concepts that the lesson teaches before the block with no closer heading to anchor to. They are: `p1-m2-l1` (q3/q4), `p1-m2-l2` (q3/q4), `p1-m3-l1` (q1/q2 and q3/q4), `p1-m3-l3` (q3/q4), `p1-m3-l4` (q1/q2), `p9-m2-l2` (q1/q2), `p9-m2-l7` (q1/q2), `p9-m3-l2` (q1/q2), `p9-m4-l3` (q1/q2), `p9-m4-l4-certification-roadmap` (q1/q2). A future pass could split them if the text is restructured; none of them is a lesson whose questions all sit at the end.

### 2.4 Follow-Up Pass (2026-12-03): What Changed

**Quiz splitting.** Questions were moved (text unchanged unless noted) so each sits directly after the concept it tests; no question was deleted. Besides the eight lessons above, the same fix was applied wherever four questions sat in two back-to-back blocks after a single text block (`p1-m2-l3`, `p1-m3-l2`, `p1-m4-l1`, `p1-m4-l3`) or where a two-question block spanned different headed sections (`p9-m1-l4`; `p1-m1-l1` to `l4`; `p1-m2-l1`, `l2`; `p1-m3-l3`, `l4`; `p1-m4-l2`; `p9-m2-l1`, `l3`, `l4`, `l5`, `l7`; `p9-m4-l4-certification-roadmap`). A helper that moved the question objects and split the surrounding text blocks at heading boundaries kept the question objects byte-identical.

**Deepened lessons** (teaching words = `text` + `callout` blocks, from `lessonwords.ts`):

| Lesson | Before | After | Real teaching added |
|---|---:|---:|---|
| `p9-m1-l3-idempotency-backfills-failures` | 1,106 | **1,909** | Upserts that are not idempotent (`DO UPDATE SET x = t.x + EXCLUDED.x`) and the PostgreSQL cardinality-violation rule for duplicate keys in one statement; at-least-once + idempotent sink, and why "write then commit offset" beats the reverse; a worked partial-write retry trace (plain insert vs. autocommitted delete+insert vs. one transaction); the high-water-mark predicate that makes an "incremental" backfill a silent no-op; backfills as restatements (announce, snapshot for rollback, rebuild dependents). New question `p9-m1-l3-q0`; 2 new references (Kafka delivery semantics, dbt incremental models), Iceberg link corrected to the branching page, new common mistake and troubleshooting case. |
| `p9-m4-l1-de-resume-craft` | 1,107 | **1,564** | A three-pass bullet rewrite; a table of where every metric can actually be read (run history, `EXPLAIN ANALYZE`, billing views, incident counts); estimate/baseline/confidentiality rules; a plain-text paste test for ATS parsing. New reference (PostgreSQL `EXPLAIN`). |
| `p9-m3-l1-credible-projects-readme` | 1,107 | **1,540** | Pre-publish audit commands (`git log --all -S`, largest tracked files, `git ls-files -ci`), the `/usr/bin/time -l` (macOS, bytes) vs `-v` (Linux GNU, kbytes) difference for README benchmarks, and the cold-clone test; the leaked-key callout now sits next to the hygiene section. 3 new references (git log, GitHub sensitive-data removal, push protection). |
| `p9-m2-l6-de-scenario-defense` | 1,196 | **1,609** | Fan-out join worked in numbers (6 rows, 2x and 3x inflation, why `SUM(DISTINCT)` is wrong); the first cost-spike query on BigQuery (`INFORMATION_SCHEMA.JOBS_BY_PROJECT`, filtered on `creation_time`) and what each result pattern means; the 90-second spoken answer shape. 2 new references (BigQuery jobs views, Snowflake `QUERY_HISTORY`). |
| `p1-m4-l1-git-internals-staging` | 1,138 | **1,675** | `git add -p` hunk staging; the four `git diff` forms and what an empty result means; `git check-ignore -v`, the "cannot re-include a file whose parent directory is excluded" rule, global ignore for `.DS_Store`; why a deleted large file still weighs on every clone (`git count-objects -vH`). 3 new references (git-add, check-ignore, count-objects). |
| `p1-m2-l3-curl-ssh-diagnostics` | 1,258 | **1,759** | Timeouts, `--retry` semantics (transient set, backoff, `Retry-After`, partial-output caveat), `--fail-with-body`, and the curl manual's warning that `-f` is not fail-safe for 401/407; `-H @file` to keep tokens out of `ps` and history; splitting latency with `-w` timing variables (worked numbers); SSH `ProxyJump` and `AddKeysToAgent`. The `-f` question explanation was corrected to match the manual. |
| `p1-m4-l3-github-prs-semver-docs` | 1,226 | **1,827** | `git fetch` then `HEAD..origin/main` / three-dot diff before integrating, and `--force-with-lease` vs `--force`; a worked review of a ten-line diff with two real blockers; expand / migrate / contract for a breaking column rename; a concrete PR description. New question `p1-m4-l3-q5` (multi-select), 2 new references (git-push, git-diff), new troubleshooting case. |

Word counts of the other lessons whose quizzes were only re-sequenced moved by 0-3 words (stray `---` separators removed at split points): `p1-m1-l1` 1,676 to 1,675; `p1-m1-l4` 1,643 to 1,640; `p1-m2-l2` 1,720 to 1,719; `p1-m3-l2` 1,576 to 1,573; `p1-m3-l3` 1,303 to 1,302; `p9-m1-l2` 1,404 to 1,403; `p9-m1-l4` 1,607 to 1,605; `p9-m3-l3` 1,355 to 1,353; `p9-m4-l2` 1,319 to 1,318. `p9-m1-l1` rose from 1,629 to 1,825 (error-budget worked example, a new capacity question `p9-m1-l1-q3`).

**Verification (2026-12-03).** `npx tsc -p tsconfig.app.json --noEmit`: no errors in P1/P9 files. `npx vitest run src/content/content.test.ts`: 29 passed. `npx vite-node scripts/validate-content.ts --phase 1`: 25 ok / 0 failed (19 CLI, 6 Python). `--phase 9`: 46 ok / 0 failed (21 SQL, 3 CLI, 22 Python). No exercise was added or changed. Question totals (inline + module quizzes + exam): P1 120 to 121, P9 145 to 147. Every URL added in this pass returned HTTP 200 (`git-add`, `git-check-ignore`, `git-count-objects`, `git-diff`, `git-log`, `git-push`, `docs.getdbt.com/.../incremental-models`, `kafka.apache.org/documentation/#semantics`, `iceberg.apache.org/docs/latest/branching/`, the two GitHub Docs security pages, the BigQuery jobs-view page, the Snowflake `QUERY_HISTORY` page, PostgreSQL `using-explain`). Version-sensitive claims were read from the official pages the same day: curl manual (`--retry`, `--fail-with-body`, `-f` not fail-safe for 401/407, `-w` time variables, `-H @file`), `ssh_config` (`ProxyJump`, `AddKeysToAgent`), PostgreSQL `INSERT` (deterministic `ON CONFLICT DO UPDATE`), `gitignore` (parent-directory rule, `core.excludesFile`), `git-count-objects` (`size-pack`), and BigQuery `JOBS_BY_PROJECT` columns.

---

## 3. External Link Verification Report

Every URL in `references[]` and inline Markdown across all 15 owned files was extracted programmatically and checked with `curl -sIL --max-time 15` (following redirects, falling back to `GET` when `HEAD` returned non-200 or failed).

- **Post-edit totals:** **204 URL occurrences** across **177 unique URLs**:
  - **155 unique clickable `references[]` URLs:** **155 / 155 returned HTTP 200 OK (100.0%)** — zero 404s, zero 403s, zero timeouts.
  - **23 unique inline URLs (1 overlap with refs):** 9 live external URLs returned **HTTP 200 OK** (`skills.google`, `app.localstack.cloud`, `console.cloud.google.com/bigquery`, `aka.ms/InstallAzureCLIDeb`, `awscli.amazonaws.com/...`, `apple.com/.../PropertyList-1.0.dtd`, `github.com/`, `linkedin.com/in/alex-chen`, etc.); **14 are intentional non-routable placeholder/example URLs** inside code blocks or README/webhook templates (detailed in §3.2).

### 3.1 Dead, WAF-Blocked, EOL & Redirected Links Fixed

| Phase / File | Original URL | Status Observed | Action Taken (Verified HTTP 200 OK Replacement) |
|---|---|---|---|
| `p6/m3-gcp-data-engineering.ts` (`p6-m3-l1`) | `https://cloud.google.com/bigquery/docs/architecture` | **HTTP 404 (Dead)** | Replaced with `https://cloud.google.com/bigquery/docs/storage_overview` and `https://cloud.google.com/bigquery/docs/introduction`. |
| `p1/m2-networking.ts` (`p1-m2-l2`) | `https://www.cloudflare.com/learning/dns/what-is-dns/` | **HTTP 403** to `curl` (Cloudflare WAF; live in browser) | Replaced with curl-200 official specs: `https://developer.mozilla.org/en-US/docs/Glossary/DNS` and `https://datatracker.ietf.org/doc/html/rfc1035`. |
| `p9/m4-career-readiness.ts` (`p9-m4-l1`, `p9-m4-l3`) | `https://www.bls.gov/ooh/math/data-scientists.htm` | **HTTP 403** to `curl` (BLS bot protection; live in browser) | Replaced with curl-200 industry benchmark `https://survey.stackoverflow.co/`. |
| `p6/m1-cloud-fundamentals.ts` (`p6-m1-l3`) | `https://min.io/docs/minio/container/index.html` | **Redirected to commercial AIStor** (`docs.min.io/aistor/...`); community image EOL | Replaced with active open-source local S3 alternatives: `https://docs.rustfs.com/` (Apache 2.0) and `https://garagehq.deuxfleurs.fr/` (AGPLv3). |
| `p1/m4-git-practices.ts` (`p1-m4-l3`) | `https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests` | 301 Redirect | Canonicalized to `https://docs.github.com/en/pull-requests/reference/pull-requests`. |
| `p6/m4-azure-fabric-choice.ts` (`p6-m4-l2`) | `https://learn.microsoft.com/en-us/fabric/get-started/fabric-trial` | 301 Redirect | Canonicalized to `https://learn.microsoft.com/en-us/fabric/fundamentals/fabric-trial`. |
| `p6/m4-azure-fabric-choice.ts` (`p6-m4-l3-choosing`) | `https://cloud.google.com/solutions/smart-analytics` | 301 Redirect | Canonicalized to `https://cloud.google.com/solutions/data-analytics-and-ai`. |
| `p9/m1-system-design.ts` (`p9-m1-l1`) | `https://docs.aws.amazon.com/wellarchitected/latest/analytics-lens/analytics-lens.html` | 301 Redirect | Canonicalized to `https://docs.aws.amazon.com/wellarchitected/latest/analytics-lens/`. |
| `p9/m3-portfolio-github.ts` (`p9-m3-l2`, `p9-m3-l3`) & `p9/m4` (`p9-m4-l1`) | 4 legacy `docs.github.com` paths (`managing-your-profile-readme`, `pinning-items-to-your-profile`, `adding-a-workflow-status-badge`, `building-and-testing-python`) | 301 Redirects | Canonicalized all 4 to current `docs.github.com/en/.../how-tos/...` and `.../tutorials/...` paths (all direct HTTP 200 OK). |

*(Note: During authoring of new lessons, pre-check `curl` validation also caught 404s on candidate URLs `parquet.apache.org/docs/file-format/overview/` and `cloud.google.com/sensitive-data-protection/docs/dlp-overview`, and a 403 on `snowflake.com/en/resources/certifications/`; all were replaced with verified 200 OK canonical URLs before finalizing.)*

### 3.2 Unverifiable / Intentional Placeholder Inline URLs (Not Broken Links)

These **14 inline URLs** live strictly inside illustrative bash/Python/Markdown code blocks (mock APIs, local Docker endpoints, README templates) and are intentionally non-routable:

- **RFC 2606 / `.example` & localhost endpoints (7):** `http://localhost:4566`, `https://example.com`, `https://api.example.com/daily.csv`, `https://api.northstar.example/v1/health`, `https://api.northstar.example/v1/orders`, `https://api.northstar.example/v1/orders?limit=100`, `https://api.northstar-commerce.example/v1/orders`, `https://hooks.northstar.example/v1/pipeline-events` (8 unique strings across P1/P6/P9).
- **Intentional error-handling demo URL (1):** `https://bad-url` (in `p1/m3-linux-cli.ts` demonstrating `curl --fail` exit-code behavior).
- **Fictional portfolio template URLs in `p9/m3` & `p9/m4` (5):** `https://github.com/yourname/production-platform/actions/workflows/ci.yml`, `.../badge.svg?branch=main`, `https://github.com/alex-chen/production-platform`, `.../kafka-realtime`, `.../transformation-pipeline` (all 404 on GitHub by design because `yourname` / `alex-chen` are placeholder handles).
- **Notes on `GET`-fallback / soft-redirect 200s:** `https://manpages.debian.org/stable/apt/apt.8.en.html` rejects `HEAD` and succeeds via `GET` (200 → `trixie`); several `cloud.google.com/.../docs/...` URLs redirect cleanly (301 → 200) to Google's newer `docs.cloud.google.com` host (kept canonical `cloud.google.com` URLs since both resolve reliably).

---

## 4. Stale-Fact Cross-Check & Citations (2025–2026 Currency)

| Topic / Fact Checked | Stale / Risky Claim Found | Verified 2025–2026 Reality & Fix Applied | Official Citation |
|---|---|---|---|
| **AWS Free Tier (July 15, 2025 overhaul)** | Older content omitted Free Plan vs. Paid Plan credit carryover mechanics. | Updated `p6-m1-l3`: up to **$200 credits** ($100 signup + $100 across 5 guided tasks); **Free Plan** (6 months or credit exhaustion, zero accidental charges, curated services) vs. **Paid Plan** (all services, unused credits carry over up to 12 months from signup, PAYG thereafter); 30+ Always Free services remain. | https://aws.amazon.com/free/ |
| **Amazon Data Firehose naming** | Legacy name *Amazon Kinesis Data Firehose*. | Verified already updated across `p6-m2-l3` and `p6-cloud.ts` with explicit Feb 2024 rename callout (APIs/IAM unchanged). | https://docs.aws.amazon.com/firehose/latest/dev/what-is-this-service.html |
| **Amazon Redshift Serverless baseline** | Older 8 RPU / 32 RPU minimums in legacy blog posts. | Verified `p6-m2-l2` accurately states **4 RPU** minimum base capacity (64 GB RAM, ~$0.375/RPU-hr in `us-east-1` = $1.50/hr active, 60-s min, $0 idle compute). | https://aws.amazon.com/redshift/pricing/ |
| **AWS Glue 6.0 pricing** | Only listed legacy $0.44/DPU-hr baseline. | Added **AWS Glue 6.0** update in `p6-m2-l2` (~$0.308/DPU-hr base — ~30% reduction — plus Flex and Graviton discounts). | https://aws.amazon.com/glue/pricing/ |
| **BigQuery Pricing & Sandbox** | Checked on-demand, Editions, and no-credit-card Sandbox terms. | Verified `p6-m3-l1`/`l2`: On-Demand **$6.25/TiB** (first 1 TiB/mo free); Editions Standard **$0.04**, Enterprise **$0.06**, Enterprise Plus **$0.10** per slot-hr; **BigQuery Sandbox** requires no credit card (1 TiB/mo queries, 10 GiB storage, 60-day table expiry). | https://cloud.google.com/bigquery/pricing , https://cloud.google.com/bigquery/docs/sandbox |
| **Google Cloud Skills Boost → Google Skills** | Not referenced in P6/P9; legacy branding still common online. | Added **Google Skills** (`https://www.skills.google/`, formerly *Google Cloud Skills Boost*) with **35 free monthly Starter credits** in `p6-m1-l3`, `p6-m3-l1`, and `p9-m4-l4`. | https://www.skills.google/ |
| **Microsoft Fabric vs. Azure Synapse & DP-203 → DP-700** | Needed clear F4/F64 trial details and Fabric RTI/Mirroring/Git scope. | Verified Fabric (SaaS) as flagship for all new analytics while Synapse (PaaS) is maintained for existing workloads; **DP-203 retired March 31, 2025 → DP-700**; clarified 60-day trial (F4 or F64 + 1 TB OneLake) in `p6-m1-l3`, `p6-m4-l1`/`l2`, and `p9-m4-l4`. | https://learn.microsoft.com/en-us/fabric/fundamentals/fabric-trial , https://learn.microsoft.com/en-us/credentials/certifications/fabric-data-engineer-associate/ |
| **LocalStack 2026 Auth Token (`v2026.03.0+`)** | Unauthenticated `localstack/localstack` Docker snippets fail on current builds. | Updated `p6-m1-l3`, `p6-m2-l1`, `p6-m2-l3`, and `p9-m3-l1`: unified LocalStack image (`v2026.03.0+`, March 2026) requires `LOCALSTACK_AUTH_TOKEN` even on the free **Hobby Plan** (`app.localstack.cloud`). | https://docs.localstack.cloud/ |
| **MinIO Community Docker EOL → RustFS / Garage** | `p1`, `p6`, and `p9` recommended legacy `minio/minio` Docker images and `min.io` docs. | Replaced all active recommendations of EOL `minio/minio` community images (pivoted to commercial AIStor) with **RustFS** (Apache 2.0, Web UI, ~150–300 MB RAM) and **Garage** (AGPLv3, ~50 MB RAM) across `p1`, `p6`, and `p9`. | https://docs.rustfs.com/ , https://garagehq.deuxfleurs.fr/ |
| **Kafka 4.0 (KRaft), Airflow 3.x (Assets), Spark 4.x** | Checked for legacy ZooKeeper, Airflow `execution_date`, or Spark 3-only claims. | Confirmed **0 stale usages** across P1, P6, and P9: Kafka 4.0 is taught purely as KRaft (ZooKeeper removed), Airflow 3.x uses Assets/TaskFlow, and Spark 4.x (ANSI SQL default, Spark Connect, `VARIANT`) is reflected accurately. | https://kafka.apache.org/documentation/ , https://spark.apache.org/docs/latest/ |
| **Retired Certification Codes (2024–2026)** | Learners risk buying prep for retired codes. | Documented exact retirement table in `p9-m4-l4`: `DP-203` → `DP-700`, `COF-C02` (retired May 14, 2026) → `COF-C03`, `DAS-C01`/`DBS-C01` → `DEA-C01`, Terraform `003` → `004`, CompTIA `DA0-001` → `DA0-002`. | [CREDENTIALS.md](./CREDENTIALS.md) |
| **Personal Host Username Leakage** | `p1/m2-networking.ts` and `p1/m3-linux-cli.ts` contained `/Users/mclein/` and `mclein` in examples and CLI mock fixtures. | Replaced all occurrences with portable `/Users/learner/` and `learner`; re-validated CLI exercises cleanly. | Internal hygiene audit |

---

## 5. Automated Verification Results

All validation ran in the foreground via throwaway scripts stored outside the repository (`/Users/mclein/.gemini/antigravity-cli/brain/14dd28f8-d47b-4249-9de4-93531a59b268/scratch/`) so zero temporary files entered the repo.

### 5.1 Exercise Validation (All 91 Exercises Across P1, P6, and P9)

| Kind | Runtime Used | Total | Starter Fails | Solution Passes | Result |
|---|---|---:|---:|---:|---|
| **SQL** | `@electric-sql/pglite` (`0.6.1`) in Node `v26.4.0` | **27** | **27 / 27** | **27 / 27** | **PASS (100%)** |
| **Python** | Local `python3` (`3.14.6`) in isolated tempdirs with `ex.files` | **41** | **41 / 41** | **41 / 41** | **PASS (100%)** |
| **CLI** | App's own `academy/src/engines/cli` (`createShell` + `gradeCli`) | **23** | **23 / 23** | **23 / 23** | **PASS (100%)** |
| **Total** | — | **91** | **91 / 91** | **91 / 91** | **91 / 91 PASS** |

*Dataset honesty note:* Of the 27 SQL exercises, **18** ran against the repository's real dataset builders (`buildEcommerce`, `buildBanking`, `buildInventory`) or blank DB + `ex.setup`. The remaining **9** exercises in Phase 9 (`p9-ex-sql-top-n-dept`, `p9-ex-sql-dedup-staging`, `p9-ex-sql-gaps-islands-streaks`, `p9-ex-sql-retention-cohort`, `p9-ex-sql-conversion-funnel`, `p9-ex-sql-sessionization`, `p9-ex-sql-recursive-org`, `p9-ex-sql-conditional-pivot`, `p9-ex-sql-sla-on-time-logistics`) reference the 4 dataset keys (`employees`, `analytics`, `sales`, `logistics`) whose seed modules are being authored concurrently by another worker; those 9 were validated against deterministic `DATASETS.md`-contract-compliant seeds in PGlite and should be re-smoke-tested once those 4 seed files land.

**Update 2026-12-03:** the four dataset seed modules (`employees`, `analytics`, `sales`, `logistics`) have since landed in `src/engines/sql/datasets/`, and `scripts/validate-content.ts --phase 9` now runs all 21 Phase 9 SQL exercises (including the nine named above) against the app's real dataset registry on PGlite: 21 of 21 starters fail and 21 of 21 solutions pass. The stand-in-seed caveat is closed. The Python numbers above are still from host `python3`, not Pyodide (see `.brain/TODO.md`).

### 5.2 Schema Integrity & TypeScript Compilation

- **ID & Assessment Schema Check:** Verified **12 modules, 46 lessons, 368 questions, and 91 exercises** (371 questions after the 2026-12-03 follow-up, which added `p9-m1-l1-q3`, `p9-m1-l3-q0` and `p1-m4-l3-q5`; the content test still passes and question ids stay unique) — **0 duplicate IDs**, **0 out-of-bounds MCQ answer indices**, **0 fill-in-the-blank `___` count mismatches**, and **0 lessons missing `references` or `commonMistakes`**.
- **TypeScript (`cd academy && ./node_modules/.bin/tsc -p tsconfig.app.json --noEmit`):** **0 errors** across all 15 owned files (`p1-foundations.ts`, `p1/*`, `p6-cloud.ts`, `p6/*`, `p9-career.ts`, `p9/*`). *(Pre-existing errors reported by `tsc` belong solely to unrelated files owned by concurrent workers: `src/App.tsx`, `src/engines.ts`, `src/engines/cli/*`, `src/pages/practice/*`, `src/pages/projects/*`.)*
