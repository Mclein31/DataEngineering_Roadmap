import type { Module } from '../../types';

export const m1SystemDesign: Module = {
  id: 'p9-m1-system-design',
  title: 'End-to-End Architecture & System Design for Data',
  summary:
    'Design resilient, cost-aware data platforms from scratch using requirements scoping, back-of-envelope capacity math, batch/stream trade-offs, idempotency patterns, and production case studies.',
  objectives: [
    'Scope functional requirements, non-functional constraints, and measurable SLIs, SLOs, and SLAs before drawing architecture boxes',
    'Estimate event throughput, storage growth, compression ratios, Kafka partition counts, and peak burst headroom in Python',
    'Select intelligently between batch, micro-batch, Lambda, Kappa, and Modern Lakehouse Convergence based on latency and maintenance budgets',
    'Architect idempotent pipelines, deterministic historical backfills, and failure-isolation mechanisms (DLQs, watermarks, Write-Audit-Publish)',
    'Lead a structured 45-minute data system design interview across e-commerce, clickstream, IoT telemetry, and CDC financial ledger domains',
  ],
  lessons: [
    /* ================================================================ */
    /* LESSON 1: Requirements, SLAs/SLOs & Capacity Estimation          */
    /* ================================================================ */
    {
      id: 'p9-m1-l1-requirements-capacity',
      title: 'Requirements Gathering, SLAs/SLOs, and Capacity Estimation',
      summary:
        'Turn vague stakeholder requests into concrete functional specs, reliability SLOs, and back-of-envelope throughput and storage numbers before picking a single tool.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Separate functional requirements from non-functional constraints (freshness, volume, retention, compliance, cost ceiling)',
        'Define Service Level Indicators (SLIs), Objectives (SLOs), Agreements (SLAs), and error budgets for data pipelines',
        'Calculate average and peak MB/s, raw vs. compressed TB/day, retention footprints, and Kafka partition counts from first principles',
        'Spot over-engineering immediately when single-node tools outperform distributed clusters',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Architecture Starts With Questions and Math, Not Tools

Imagine a product manager at **ShopStream** (our running e-commerce company) walks up to your desk and says: *"We need a real-time analytics platform for orders and user clicks."*

The most common junior instinct — both on the job and in system design interviews — is to immediately start naming tools: *"Okay, let's put Kafka in front of Flink, write to Iceberg on S3, query with Trino, and orchestrate with Airflow!"*

**Stop.** That reflex fails interviews and burns tens of thousands of dollars in real companies. Why? Because *"real-time"* to a marketing manager often means *"updated every hour before the 9 AM standup"*, while *"real-time"* to a fraud team means *"under 200 milliseconds before the credit card clears."* Similarly, *"all our orders"* might be 50 MB/day (a single DuckDB or PostgreSQL instance handles it in milliseconds) or 50 TB/day (requiring partitioned distributed compute).

In 2025–2026 hiring loops, interviewers explicitly grade against **resume-driven development** (picking heavyweight distributed tools just because they sound impressive). Because AI coding assistants can already emit boilerplate YAML and PySpark scripts, companies evaluate engineers on **scoping ambiguity, quantifying scale, and making defensible cost-vs-latency trade-offs**.

### When NOT to Do Heavyweight Distributed Design
Before designing a multi-service architecture, ask whether the data actually exceeds a single modern machine:
- **Under ~50 GB/day raw and hourly+ freshness:** A single PostgreSQL database or DuckDB + dbt on a modest VM costs a fraction of a Spark cluster and eliminates network shuffles, cluster warm-up time, and distributed debugging.
- **When requirements are unvalidated:** Building a 5-service streaming stack for a dashboard nobody has looked at yet is pure operational debt. Start with the simplest architecture that satisfies today's SLO with a clean migration seam for 10x growth.

---

## Step 1: Functional vs. Non-Functional Requirements

Every credible data design separates **what the system must do** (functional) from **how well it must do it under real constraints** (non-functional).

| Category | Questions You Must Ask First | ShopStream Example Answer |
| :--- | :--- | :--- |
| **Sources & Formats** | Where does data originate? Pull API, database WAL/CDC, webhook, SFTP drop? Structured JSON, Avro, CSV? | PostgreSQL OLTP (orders) + web/mobile JSON clickstream events |
| **Consumers & Access Patterns** | Who reads the output? BI dashboards, SQL analysts, ML feature pipelines, customer-facing APIs? | Executive Looker dashboards (SQL scans) + Fraud service (key lookups) |
| **Freshness (Latency)** | How stale can data be before business value drops? Sub-second, <5 min, hourly, daily by 07:00 UTC? | Fraud: <5 seconds; Executive revenue: daily by 06:00 UTC |
| **Volume & Velocity** | Current events/sec, average payload size, peak multiplier (Black Friday / payroll day), 2-year growth rate? | 20,000 clicks/sec avg (5x Black Friday peak), 500 bytes/event |
| **Correctness & Ordering** | Can we tolerate approximate counts (e.g., HyperLogLog) or do we need exact penny-accurate reconciliation? | Clickstream: ±0.1% ok; Financial ledger: 0.00 discrepancy required |
| **Retention & Compliance** | Hot query window vs. cold audit archive? PII masking, GDPR right-to-erasure, regional residency? | 90 days hot BI, 7 years cold audit; PII hashed & erasable in 30 days |
| **Budget & Team Size** | Cloud spend cap? How many engineers carry the on-call pager? | 3-person data team; prefer managed/serverless to minimize ops toil |

\`\`\`mermaid
flowchart LR
    R["1. Clarify Scope (5m)\nSources, Consumers, Latency, PII"] --> M["2. Capacity Math (5m)\nMB/s, TB/yr, Peak 5x, Partitions"]
    M --> D["3. Architecture (10m)\nIngest -> Store -> Transform -> Serve"]
    D --> B["4. Deep Dive (15m)\nPartitioning, Idempotency, Failure Modes"]
    B --> O["5. Ops and Trade-Offs (10m)\nSLOs, FinOps Cost, Alternatives"]
\`\`\`

---

## Step 2: SLIs, SLOs, SLAs, and Error Budgets for Data

Google's Site Reliability Engineering (SRE) discipline gives data engineers a precise vocabulary for reliability — replacing vague promises like *"the pipeline should be fast and reliable"* with measurable contracts:

1. **SLI (Service Level Indicator):** A quantitative metric measuring actual behavior. For web servers, SLIs are HTTP latency and 5xx rate. For **data pipelines**, the three core SLIs are:
   - **Freshness SLI:** Percentage of scheduled intervals where target Gold tables finish updating before the cutoff (e.g., before 06:00 UTC).
   - **Completeness SLI:** Percentage of expected partitions or source rows that land in the destination without silent drops (e.g., reconciled within ±0.01% of source count).
   - **Accuracy / Contract SLI:** Percentage of pipeline runs passing all schema, uniqueness, and business-invariant tests (e.g., non-negative revenue, valid foreign keys).
2. **SLO (Service Level Objective):** The internal target threshold for an SLI over a rolling window — for example: *"99.0% of hourly order-mart refreshes over a rolling 30-day window complete within 15 minutes of the hour."*
3. **SLA (Service Level Agreement):** An external or cross-departmental contract with explicit consequences (financial credits, executive escalation, or contractual remedies) if violated. Your internal SLO must always be **stricter** than your external SLA so you catch degradation before breaching the contract.

A useful way to keep the three terms apart is to ask *who is promised what, and what happens on a miss*. The SLI is a **number you measure**; the SLO is a **target you set for yourselves** (missing it triggers engineering work, not lawyers); the SLA is a **promise to someone else** (missing it triggers credits or escalation). Writing "the pipeline should be 99% reliable" in a design doc names none of the three, which is exactly why interviewers push back on it.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m1-l1-q1',
              prompt:
                'ShopStream publishes an external **SLA** promising partner merchants that daily payout reports are ready by 08:00 UTC on 99.0% of days, with fee credits for breaches. Which **internal SLO** and **SLI** pair follows SRE best practices?',
              options: [
                'SLI: CPU utilization of the Airflow scheduler; SLO: 99.0% of days under 70% CPU',
                'SLI: % of days the payout mart passes reconciliation and finishes by 07:30 UTC; SLO: 99.5% over a rolling 90-day window',
                'SLI: % of days reports finish by 08:00 UTC; SLO: 100.0% uptime with zero tolerance for retries',
                'SLI: Total rows processed per day; SLO: 98.5% of days finish before 08:15 UTC',
              ],
              answer: 1,
              explanation:
                'An SLI must measure user-visible data outcomes (freshness + correctness before cutoff), not internal CPU metrics. The internal SLO (99.5% by 07:30 UTC) is deliberately stricter than the external SLA (99.0% by 08:00 UTC) so engineers get buffer time to remediate before breaching partner contracts. A 100% SLO leaves zero error budget and is economically unrealistic.',
              tags: ['system-design-slo', 'data-reliability'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Error Budgets: Turning an SLO Into a Decision Rule

The **error budget** is the allowable unreliability implied by an SLO: \`Error Budget = 100% - SLO\`. Over 30 days (720 hourly runs), a 99.0% freshness SLO grants \`7.2\` late runs (round down: 7 allowed breaches per 30 days).

The budget matters because it converts an argument into arithmetic. Suppose ShopStream's hourly order mart has a 99.5% SLO, so \`0.005 × 720 = 3.6\` late runs a month. By day 8 a flaky upstream API has already caused 3 late runs, so roughly 83% of the budget is gone with 22 days left. The rule agreed in advance (and written in the design doc, not invented during the incident) is: **burn more than 75% in the first third of the window and feature work freezes until reliability work lands.** No one has to win a debate about whether the pager noise is "bad enough".

> **Why 100% is the wrong target:** Pushing a pipeline from 99.9% to 99.99% reliability often multiplies infrastructure complexity and cloud spend by 5x–10x (multi-region active-active replication, dual ingestion clusters). A 100% SLO leaves a budget of zero, so the first retry of a flaky API call is already an "outage". Always tie the SLO to real business cost.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Interview Signal: Separate Freshness Tiers Early',
          md: `When an interviewer asks for "real-time analytics", explicitly ask: *"Which specific metrics truly need sub-minute latency, and which dashboards are checked once a morning?"* Splitting a system into a lean **daily batch core** plus a targeted **low-latency path** for only the 1–2 alerts that need it immediately signals senior engineering judgment.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p9-m1-l1-q2',
              prompt:
                'An hourly pipeline with a 99.5% monthly freshness SLO (720 scheduled runs in a 30-day month) has an error budget of 3.6 missed runs per 30 days.',
              answer: true,
              explanation:
                'Error budget = (1 - 0.995) * 720 = 0.005 * 720 = 3.6 runs. Tracking remaining error budget lets the team decide objectively when to halt new feature pipelines and focus on reliability engineering.',
              tags: ['system-design-slo', 'error-budget'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Step 3: Back-of-the-Envelope Capacity Math

You do not need a calculator to do capacity math on a whiteboard — you need **five memorized constants** and clean unit conversions. Let's walk through them with ShopStream's clickstream pipeline.

### The Five Constants Every Data Engineer Memorizes
1. **Seconds per day:** \`86,400\` (roughly \`10^5\` for mental sanity checks, exact \`86,400\` in Python/spreadsheets).
2. **Bytes conversions (decimal SI for network/storage sizing):**
   - \`1 KB = 1,000 B\`, \`1 MB = 10^6 B\`, \`1 GB = 10^9 B\`, \`1 TB = 10^12 B\`, \`1 PB = 10^15 B\`.
   - Quick shortcut: **\`1 MB/sec ≈ 86.4 GB/day ≈ 31.5 TB/year\`**. (Memorize this one number! Multiply any MB/sec rate by 86.4 to get GB/day instantaneously.)
3. **Columnar compression (Parquet + ZSTD / Snappy):** JSON/CSV event payloads typically compress **4x to 6x** in Parquet (use **4x** conservatively).
4. **Replication overhead (Kafka):** Production Kafka topics run with \`replication.factor = 3\`, so broker disk storage = \`raw_daily_bytes × retention_days × 3\`.
5. **Peak-to-average multiplier:** Consumer web/e-commerce traffic peaks at **3x to 5x** average during prime time or flash sales. Always size ingestion (API gateways, Kafka partitions, stream workers) for **peak**, and storage for **average** (plus growth headroom).

### Worked Example: ShopStream Clickstream (100,000 events/sec)
Suppose ShopStream ingests **100,000 events/sec** average, **500 bytes** raw JSON per event, **3x peak** during flash sales, **7 days** Kafka retention (RF=3), and **5 years** Iceberg/Parquet retention on S3 (4x compression):

\`\`\`python
events_per_sec = 100_000
avg_bytes = 500
peak_multiplier = 3.0

# 1. Ingestion throughput
avg_mb_per_sec = (events_per_sec * avg_bytes) / 1_000_000          # 50.0 MB/s
peak_mb_per_sec = avg_mb_per_sec * peak_multiplier                # 150.0 MB/s

# 2. Daily & multi-year storage
raw_tb_per_day = (avg_mb_per_sec * 86_400) / 1_000_000            # 4.32 TB/day
compressed_tb_per_day = raw_tb_per_day / 4.0                      # 1.08 TB/day (Parquet ZSTD)
five_year_tb = compressed_tb_per_day * 365 * 5                    # 1,971 TB (~1.97 PB)

# 3. Kafka cluster disk (7 days, RF=3, add 30% OS/compaction headroom)
kafka_disk_tb = raw_tb_per_day * 7 * 3 * 1.3                      # ~117.9 TB total broker disk

# 4. Kafka partition count (safe rule: 5-10 MB/s write throughput per partition at PEAK)
min_partitions = peak_mb_per_sec / 5.0                            # 30 -> round up to power-of-2: 32
\`\`\`

Look at what those 12 lines of arithmetic immediately reveal:
- **Storage economics:** At ~$23/TB/month for S3 Standard, storing 1,971 TB raw on S3 Standard would cost **~$45,300/month** — unless you immediately propose **S3 lifecycle policies** (90 days S3 Standard → Intelligent-Tiering / Glacier Instant Retrieval at ~$4/TB/month), slashing long-term storage cost by **>75%**. Interviewers LOVE seeing capacity math flow straight into FinOps governance.
- **Partition sizing:** Sizing Kafka for *average* (50 MB/s → 10 partitions) would fall behind during a 3x flash sale (150 MB/s). Sizing for *peak* (32 partitions) lets up to 32 consumer tasks scale out cleanly without re-partitioning (which breaks key ordering!).
- **Single-node reality check:** Now re-run the same math for a B2B SaaS startup doing **500 events/sec** (0.25 MB/s = 21.6 GB/day raw = **5.4 GB/day Parquet**). Would you still deploy a 10-broker Kafka cluster and 32-node Spark cluster? Absolutely not — PostgreSQL + DuckDB handles 5.4 GB/day on one laptop!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m1-l1-q3',
              prompt:
                'A ShopStream partner feed averages **20,000 events/sec** at **250 bytes** per raw JSON event and peaks at 4x. Using the decimal constants above and a conservative 4x Parquet compression, which pair is closest: **compressed lake volume per day** and **peak ingest rate**?',
              options: [
                '≈ 432 GB/day compressed, 20 MB/s peak',
                '≈ 108 GB/day compressed, 20 MB/s peak',
                '≈ 108 GB/day compressed, 5 MB/s peak',
                '≈ 27 GB/day compressed, 80 MB/s peak',
              ],
              answer: 1,
              explanation:
                'Average rate = 20,000 × 250 B = 5 MB/s. Raw volume = 5 × 86.4 = 432 GB/day, and 4x compression gives ≈ 108 GB/day. Peak = 5 MB/s × 4 = 20 MB/s, which is what ingestion and Kafka partitions must be sized for. The first option forgets the compression step, the third quotes the average rather than the peak, and the fourth is wrong on both numbers (it applies the compression twice and multiplies the peak by 16).',
              tags: ['capacity-estimation', 'system-design-slo'],
            },
          ],
        },
        {
          type: 'text',
          md: `---

## Real-World Industry Application
At mature data teams (Shopify, Stripe, Airbnb, Nubank), engineers write a 1-page **Request for Comments (RFC)** before creating a new pipeline. Every RFC includes a capacity table and SLO section exactly like the one above. Finance uses the storage/compute estimate to approve cloud budgets, SRE uses the SLO to configure PagerDuty alert thresholds, and downstream analysts sign off on the freshness contract before building dashboards on top of the tables.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Common Trap: Sizing Ingestion for Average Instead of Peak',
          md: `Storage accumulates at the **average** daily rate, so average throughput governs S3/warehouse disk sizing. **Ingestion and streaming compute**, however, must survive **peak** bursts (3x–5x on Black Friday, Monday 9 AM logins, or webhook retry storms). Sizing partitions or consumer workers for the daily average guarantees runaway consumer lag during your most commercially important hours.`,
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-capacity-estimator',
            title: 'Back-of-the-Envelope Pipeline Capacity Calculator',
            prompt: `Write a Python function \`estimate_capacity(events_per_sec, avg_event_bytes, retention_days, compression_ratio=4.0, peak_multiplier=3.0, kafka_retention_days=7, kafka_rf=3, mb_per_partition=5.0)\` that returns a dictionary with the following keys (using decimal SI units: \`1 MB = 1_000_000 bytes\`, \`1 TB = 1_000_000 MB\`, \`86_400 seconds/day\`):

- \`avg_mb_per_sec\`: average ingestion throughput in MB/s, rounded to 4 decimals
- \`peak_mb_per_sec\`: peak ingestion throughput in MB/s (\`avg_mb_per_sec * peak_multiplier\`), rounded to 4 decimals
- \`raw_tb_per_day\`: raw uncompressed volume per day in TB, rounded to 4 decimals
- \`compressed_tb_per_day\`: columnar compressed volume per day in TB (\`raw_tb_per_day / compression_ratio\`), rounded to 4 decimals
- \`lakehouse_total_tb\`: compressed volume over \`retention_days\` in TB, rounded to 4 decimals
- \`kafka_disk_tb\`: raw Kafka broker disk footprint for \`kafka_retention_days\` times \`kafka_rf\`, rounded to 4 decimals
- \`recommended_partitions\`: smallest power of 2 (minimum 1) that is \`>= ceil(peak_mb_per_sec / mb_per_partition)\`

Example: if \`peak_mb_per_sec = 150.0\` and \`mb_per_partition = 5.0\`, minimum partitions is \`30\`, so \`recommended_partitions\` is \`32\`.`,
            starter: `import math

def estimate_capacity(
    events_per_sec: float,
    avg_event_bytes: int,
    retention_days: int,
    compression_ratio: float = 4.0,
    peak_multiplier: float = 3.0,
    kafka_retention_days: int = 7,
    kafka_rf: int = 3,
    mb_per_partition: float = 5.0,
) -> dict:
    # TODO: compute ingestion rates, daily/total storage, Kafka disk, and power-of-2 partition count
    return {}
`,
            hints: [
              'Start with `avg_mb_per_sec = (events_per_sec * avg_event_bytes) / 1_000_000` and `peak_mb_per_sec = avg_mb_per_sec * peak_multiplier`.',
              'Compute `raw_tb_per_day = (avg_mb_per_sec * 86_400) / 1_000_000`, then divide by `compression_ratio` for Parquet/Iceberg storage. Multiply unrounded values before calling `round(..., 4)` at the end to avoid rounding drift.',
              'To find the smallest power of 2 >= `min_parts = max(1, math.ceil(peak_mb_per_sec / mb_per_partition))`, loop `p = 1; while p < min_parts: p *= 2` (or use `1 << (min_parts - 1).bit_length()`).',
            ],
            solution: `import math

def estimate_capacity(
    events_per_sec: float,
    avg_event_bytes: int,
    retention_days: int,
    compression_ratio: float = 4.0,
    peak_multiplier: float = 3.0,
    kafka_retention_days: int = 7,
    kafka_rf: int = 3,
    mb_per_partition: float = 5.0,
) -> dict:
    avg_mb_s = (events_per_sec * avg_event_bytes) / 1_000_000
    peak_mb_s = avg_mb_s * peak_multiplier
    raw_tb_day = (avg_mb_s * 86_400) / 1_000_000
    compressed_tb_day = raw_tb_day / compression_ratio
    lakehouse_total = compressed_tb_day * retention_days
    kafka_disk = raw_tb_day * kafka_retention_days * kafka_rf

    min_parts = max(1, math.ceil(peak_mb_s / mb_per_partition))
    partitions = 1
    while partitions < min_parts:
        partitions *= 2

    return {
        "avg_mb_per_sec": round(avg_mb_s, 4),
        "peak_mb_per_sec": round(peak_mb_s, 4),
        "raw_tb_per_day": round(raw_tb_day, 4),
        "compressed_tb_per_day": round(compressed_tb_day, 4),
        "lakehouse_total_tb": round(lakehouse_total, 4),
        "kafka_disk_tb": round(kafka_disk, 4),
        "recommended_partitions": partitions,
    }
`,
            solutionExplanation:
              'We keep full floating-point precision through intermediate multiplications and round only when assembling the output dictionary. Partition sizing uses peak throughput (not average) and rounds up to a power of two so consumer group scaling divides partitions evenly across 2, 4, 8, 16, or 32 workers.',
            difficulty: 'beginner',
            tags: ['system-design-capacity', 'python-math'],
            kind: 'python',
            tests: [
              {
                name: 'Clickstream 100k events/sec baseline',
                code: `res = estimate_capacity(100_000, 500, 365 * 5)
assert res["avg_mb_per_sec"] == 50.0, f"Expected 50.0 MB/s, got {res.get('avg_mb_per_sec')}"
assert res["peak_mb_per_sec"] == 150.0, f"Expected 150.0 MB/s peak, got {res.get('peak_mb_per_sec')}"
assert res["raw_tb_per_day"] == 4.32, f"Expected 4.32 TB/day raw, got {res.get('raw_tb_per_day')}"
assert res["compressed_tb_per_day"] == 1.08, f"Expected 1.08 TB/day compressed, got {res.get('compressed_tb_per_day')}"
assert res["lakehouse_total_tb"] == 1971.0, f"Expected 1971.0 TB total, got {res.get('lakehouse_total_tb')}"
assert res["kafka_disk_tb"] == 90.72, f"Expected 90.72 TB Kafka disk, got {res.get('kafka_disk_tb')}"
assert res["recommended_partitions"] == 32, f"Expected 32 partitions, got {res.get('recommended_partitions')}"`,
              },
              {
                name: 'Small workload stays lean (1 partition minimum)',
                code: `res = estimate_capacity(100, 250, 365, compression_ratio=5.0, peak_multiplier=2.0)
assert res["avg_mb_per_sec"] == 0.025, f"Expected 0.025, got {res.get('avg_mb_per_sec')}"
assert res["peak_mb_per_sec"] == 0.05, f"Expected 0.05, got {res.get('peak_mb_per_sec')}"
assert res["recommended_partitions"] == 1, f"Expected 1 partition for tiny load, got {res.get('recommended_partitions')}"`,
              },
              {
                name: 'Exact power-of-2 boundary stays at boundary',
                code: `res = estimate_capacity(160_000, 500, 30, peak_multiplier=1.0, mb_per_partition=5.0)
assert res["peak_mb_per_sec"] == 80.0
assert res["recommended_partitions"] == 16, f"80/5 = 16 exact power of 2, got {res.get('recommended_partitions')}"`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-slo-error-budget',
            title: 'Pipeline SLO & Error Budget Evaluator',
            prompt: `Write a Python function \`evaluate_slo(runs, freshness_sla_minutes, target_slo_pct=99.0)\` that evaluates a list of pipeline run dictionaries. Each item in \`runs\` has:
- \`"run_id"\`: string
- \`"status"\`: \`"success"\` or \`"failed"\`
- \`"duration_minutes"\`: float or int (time from scheduled cutoff start to table ready)

A run is **compliant** only if \`status == "success"\` AND \`duration_minutes <= freshness_sla_minutes\`.

Return a dictionary with:
- \`total_runs\`: total number of runs
- \`compliant_runs\`: count of compliant runs
- \`sli_pct\`: \`round(100.0 * compliant_runs / total_runs, 2)\` (or \`100.0\` if \`runs\` is empty)
- \`allowed_breaches\`: integer floor of \`total_runs * (1 - target_slo_pct / 100.0)\` (use \`math.floor(round(..., 9))\` to avoid float precision glitches like \`1.9999999999\`)
- \`actual_breaches\`: \`total_runs - compliant_runs\`
- \`budget_remaining\`: \`allowed_breaches - actual_breaches\` (can be negative if over budget)
- \`freeze_deploys\`: \`True\` if \`actual_breaches > allowed_breaches\` else \`False\``,
            starter: `import math

def evaluate_slo(runs: list[dict], freshness_sla_minutes: float, target_slo_pct: float = 99.0) -> dict:
    # TODO: evaluate pipeline freshness/success SLI and error budget
    return {}
`,
            hints: [
              'Handle the empty `runs` edge case first: return 0 runs, `sli_pct: 100.0`, 0 breaches, `freeze_deploys: False`.',
              'Count compliant runs with `sum(1 for r in runs if r["status"] == "success" and r["duration_minutes"] <= freshness_sla_minutes)`.',
              'Compute `allowed_breaches = math.floor(round(total_runs * (100.0 - target_slo_pct) / 100.0, 9))` so floating-point quirks like `200 * 0.01 = 2.0` never floor to `1`.',
            ],
            solution: `import math

def evaluate_slo(runs: list[dict], freshness_sla_minutes: float, target_slo_pct: float = 99.0) -> dict:
    total = len(runs)
    if total == 0:
        return {
            "total_runs": 0,
            "compliant_runs": 0,
            "sli_pct": 100.0,
            "allowed_breaches": 0,
            "actual_breaches": 0,
            "budget_remaining": 0,
            "freeze_deploys": False,
        }

    compliant = sum(
        1
        for r in runs
        if r["status"] == "success" and r["duration_minutes"] <= freshness_sla_minutes
    )
    actual_breaches = total - compliant
    allowed_breaches = math.floor(round(total * (100.0 - target_slo_pct) / 100.0, 9))
    budget_remaining = allowed_breaches - actual_breaches

    return {
        "total_runs": total,
        "compliant_runs": compliant,
        "sli_pct": round(100.0 * compliant / total, 2),
        "allowed_breaches": allowed_breaches,
        "actual_breaches": actual_breaches,
        "budget_remaining": budget_remaining,
        "freeze_deploys": actual_breaches > allowed_breaches,
    }
`,
            solutionExplanation:
              'A pipeline run only counts as "good" when it both succeeded AND met the freshness window — a fast failure or a slow success both consume error budget. Using `round(..., 9)` before `math.floor` guards against IEEE 754 binary rounding errors (e.g., `100 - 99.0` fractions).',
            difficulty: 'beginner',
            tags: ['system-design-slo', 'error-budget', 'python-dicts'],
            kind: 'python',
            tests: [
              {
                name: 'Within error budget does not freeze deploys',
                code: `runs = [{"run_id": f"r{i}", "status": "success", "duration_minutes": 12} for i in range(198)]
runs.append({"run_id": "r198", "status": "success", "duration_minutes": 25})
runs.append({"run_id": "r199", "status": "failed", "duration_minutes": 5})
res = evaluate_slo(runs, freshness_sla_minutes=15, target_slo_pct=99.0)
assert res["total_runs"] == 200
assert res["compliant_runs"] == 198
assert res["sli_pct"] == 99.0
assert res["allowed_breaches"] == 2, f"Expected 2 allowed breaches, got {res['allowed_breaches']}"
assert res["actual_breaches"] == 2
assert res["budget_remaining"] == 0
assert res["freeze_deploys"] is False`,
              },
              {
                name: 'Exceeding error budget triggers deploy freeze',
                code: `runs = [{"run_id": f"r{i}", "status": "success", "duration_minutes": 10} for i in range(97)]
runs += [{"run_id": f"b{i}", "status": "success", "duration_minutes": 45} for i in range(3)]
res = evaluate_slo(runs, freshness_sla_minutes=30, target_slo_pct=98.0)
assert res["allowed_breaches"] == 2
assert res["actual_breaches"] == 3
assert res["budget_remaining"] == -1
assert res["freeze_deploys"] is True`,
              },
              {
                name: 'Empty run list handled safely',
                code: `res = evaluate_slo([], freshness_sla_minutes=15)
assert res["total_runs"] == 0 and res["sli_pct"] == 100.0 and res["freeze_deploys"] is False`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Jumping into tool names (Kafka, Spark, Snowflake) before clarifying throughput, latency, correctness, and retention requirements.',
        'Confusing bits vs. bytes or forgetting the 3x Kafka replication factor and 3x–5x peak traffic multiplier during sizing.',
        'Defining SLIs on infrastructure noise (CPU/RAM) instead of data consumer outcomes (freshness, completeness, accuracy).',
        'Setting a 100% SLO instead of agreeing on a realistic error budget tied to business value.',
      ],
      troubleshooting: [
        {
          problem: 'Your capacity estimate looks wildly off by 10x or 1000x during a whiteboard interview.',
          fix: 'Anchor every calculation to 1 MB/sec = 86.4 GB/day ≈ 31.5 TB/year, write units next to every number, and sanity-check the final storage cost at ~$23/TB/month on object storage.',
        },
        {
          problem: 'Stakeholders insist every dashboard needs "real-time" updates.',
          fix: 'Ask what concrete decision changes if the number arrives in 5 seconds versus 1 hour, and quote the 3x–5x engineering and cloud cost difference side-by-side.',
        },
      ],
      references: [
        {
          title: 'Service Level Objectives — Site Reliability Engineering',
          url: 'https://sre.google/sre-book/service-level-objectives/',
          publisher: 'Google SRE',
        },
        {
          title: 'AWS Well-Architected Framework — Analytics Lens',
          url: 'https://docs.aws.amazon.com/wellarchitected/latest/analytics-lens/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Apache Kafka Documentation — Operations & Sizing',
          url: 'https://kafka.apache.org/documentation/',
          publisher: 'Apache Software Foundation',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 2: Batch vs. Stream, Lambda, Kappa & Lakehouse Convergence */
    /* ================================================================ */
    {
      id: 'p9-m1-l2-batch-stream-patterns',
      title: 'Batch vs. Streaming, Lambda vs. Kappa, and Lakehouse Convergence',
      summary:
        'Master the latency-complexity spectrum, understand why legacy Lambda failed in production, and architect unified Lakehouse Convergence pipelines with event-time watermarks.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Choose among scheduled batch, micro-batch, and continuous event streaming based on business latency and operational cost',
        'Explain the structural differences and failure modes of Lambda, Kappa, and Modern Lakehouse Convergence architectures',
        'Design event-time windowing with watermarks to handle out-of-order and late-arriving data safely',
        'Prototype batch and streaming architectures locally on modest hardware (8 GB Linux laptop or Apple Silicon Mac) at zero cloud cost',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why "Batch vs. Streaming" Is Really a Spectrum of Trade-Offs

A beginner often assumes streaming is simply "modern batch" and therefore always better. Production data engineers learn the hard way that **streaming introduces three categories of permanent complexity** that batch does not have:
1. **Out-of-order & late-arriving events:** Mobile apps go offline in a subway tunnel and flush 40 minutes of clicks at once. A batch job running at 02:00 UTC simply scans the whole day; a streaming job must manage **event time vs. processing time** and **watermarks**.
2. **Stateful failure recovery:** Computing a 30-minute rolling session or deduplicating over 24 hours requires durable distributed state stores (RocksDB checkpoints) that can bloat RAM and stall restarts.
3. **24/7 operational pager burden:** If a nightly batch job fails at 02:00 UTC, you can often fix it before 07:00 UTC with zero user impact. If a payment fraud stream stalls at 02:00 UTC, someone wakes up immediately.

### The Latency Decision Spectrum

| Pattern | Typical End-to-End Latency | Best Fit Use Cases | Operational Burden |
| :--- | :--- | :--- | :--- |
| **Scheduled Batch** (Airflow + dbt/DuckDB/Spark) | 1 hour – 24 hours | Finance close, executive BI, cohort reports, ML retraining | **Low** — stateless retries, trivial backfills |
| **Micro-Batch / Lakehouse Streaming** (Kafka → Spark/Iceberg) | 1 minute – 15 minutes | Operational dashboards, inventory sync, near-real-time marketing | **Medium** — single engine, ACID table snapshots |
| **Continuous Event Streaming** (Kafka → Flink → Redis/ClickHouse) | < 100 ms – 5 seconds | Fraud scoring, dynamic pricing, IoT safety alerting, live logistics | **High** — stateful checkpoints, 24/7 SRE coverage |

> **Rule of thumb:** Always default to **batch** until a concrete business decision loses measurable value without lower latency.

---

## Architectural Evolution: Lambda → Kappa → Lakehouse Convergence

### 1. Lambda Architecture (2011–2018 Legacy)
Invented when Hadoop MapReduce took hours and early stream processors (Apache Storm) lacked exact-once correctness, Lambda ran **two completely separate pipelines** over the same data:
- **Batch Layer:** Recomputed the complete immutable truth nightly into HDFS/Hive.
- **Speed Layer:** Processed recent events approximately in Storm/Spark Streaming for low-latency views.
- **Serving Layer:** Merged batch views and speed views at query time.

**Why industry abandoned Lambda:** You had to implement, test, debug, and evolve the **exact same business logic twice** in two different languages/frameworks (e.g., Java Storm + Hive SQL). Inevitably, subtle logic drift caused the real-time dashboard to disagree with yesterday's finance report every single week.

### 2. Kappa Architecture (2014–Present, Stream-First)
Proposed by Jay Kreps (co-creator of Apache Kafka), Kappa deletes the batch layer entirely:
- **Everything is an immutable event log** (Kafka with long or tiered retention).
- One stream processor (Flink / Kafka Streams) handles both real-time traffic and historical backfills — to recompute history after a bug fix, you spin up a second consumer group at offset \`0\` and replay the log into a new serving table, then cut over.

**When Kappa struggles:** Replaying 2 years of clickstream through a stateful stream engine is dramatically slower and pricier than running a vectorized columnar SQL scan over partitioned Parquet/Iceberg files. Ad-hoc analytical joins across 15 historical dimensions are awkward in pure stream processors.

### 3. Modern Lakehouse Convergence (2024–2026 Standard)
Open table formats (**Apache Iceberg** and **Delta Lake**) solved the core reason Lambda existed: **ACID transactions over cloud object storage**.
- Streaming writers (Kafka Connect / Flink / Spark Structured Streaming) continuously append micro-batches directly into **Bronze Iceberg tables** every 1–5 minutes with atomic snapshots.
- Downstream **dbt / Spark / DuckDB** transformations read those exact same Iceberg tables incrementally (or in full batch for backfills) using **one unified SQL/DataFrame codebase**.
- Only if a specific use case truly requires **sub-5-second** alerting (e.g., ShopStream fraud or IoT anomaly alerts), a thin **hot path** branches off Kafka into Redis, TimescaleDB, or ClickHouse — while the Lakehouse remains the single source of historical truth.

\`\`\`mermaid
flowchart LR
    subgraph Lambda["Legacy Lambda (2 Codebases)"]
        LSrc["Events"] --> LBatch["Batch Engine (SQL/MR)"]
        LSrc --> LSpeed["Speed Engine (Storm/Flink)"]
        LBatch --> LServe["Merged Serving Layer"]
        LSpeed --> LServe
    end
    subgraph Convergence["Modern Lakehouse Convergence (1 Storage + 1 Logic)"]
        CSrc["Events + CDC"] --> CKafka["Kafka 4.0 KRaft"]
        CKafka --> CIce["Apache Iceberg on S3 (Bronze -> Silver -> Gold)"]
        CIce --> CQuery["Trino / DuckDB / dbt (Unified SQL)"]
        CKafka -. "Optional <5s Hot Path" .-> CHot["ClickHouse / Redis Alerts"]
    end
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m1-l2-q1',
              prompt:
                'What was the **primary operational failure mode** that caused data engineering teams to move away from the classic Lambda Architecture?',
              options: [
                'Object storage like S3 could not store files larger than 1 GB',
                'Maintaining two separate codebases (batch layer and speed layer) for identical business logic caused constant metric drift and doubled maintenance cost',
                'Batch engines could not read JSON payloads',
                'Kafka topics did not support more than one consumer group',
              ],
              answer: 1,
              explanation:
                'Lambda forced teams to duplicate business rules across a batch engine and a stream engine. Even tiny semantic differences (timezone handling, null coercion, deduplication window) produced mismatched real-time vs. historical metrics.',
              tags: ['system-design-architecture', 'lambda-kappa-lakehouse'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Event Time, Processing Time, and Watermarks

When you *do* build a streaming tier, the #1 concept interviewers test is **event time vs. processing time**:
- **Event Time:** The timestamp when the user clicked "Buy" on their phone (\`2026-09-23T10:02:14Z\`).
- **Processing Time:** The wall-clock time when your stream processor actually received that message (\`2026-09-23T10:19:03Z\` after the phone reconnected).

If you aggregate by *processing time*, network delays silently move 10:02 AM sales into the 10:15 AM bucket, making historical reruns non-deterministic. Production streams always aggregate by **event time**, bounded by a **watermark**:

\`watermark = max_event_time_seen_so_far - allowed_lateness\`

- When \`watermark\` passes the end of a window (say \`[10:00, 10:05)\`), the engine emits and closes that window, freeing RAM in its state store.
- Any event arriving *after* the watermark has already closed its window is routed to a **late-data side output** (or DLQ) for an asynchronous batch reconciliation job — guaranteeing bounded memory AND zero silent data loss!

---

## Worked Trace: Step-by-Step Watermark & Late-Data Eviction

Let's trace a concrete 1-minute tumbling window (\`window_sec = 60\`) with \`allowed_lateness_sec = 15\` as ShopStream mobile purchases arrive out of order:

| Arrival Step | Incoming \`(event_ts, amount)\` | Window \`[start, end)\` | Prior \`max_event_ts\` | Watermark (\`max - 15\`) | Decision |
| :---: | :---: | :---: | :---: | :---: | :--- |
| 1 | \`(10, $20)\` | \`[0, 60)\` | \`None\` | \`None\` | **Accept** → \`win[0] = $20\`, \`max = 10\` |
| 2 | \`(75, $50)\` | \`[60, 120)\` | \`10\` | \`-5\` | **Accept** → \`win[60] = $50\`, \`max = 75\` |
| 3 | \`(45, $99)\` | \`[0, 60)\` | \`75\` | \`60\` | \`win_end (60) <= watermark (60)\` → **Route to Late Side-Output / DLQ!** |
| 4 | \`(65, $12)\` | \`[60, 120)\` | \`75\` | \`60\` | \`win_end (120) > watermark (60)\` → **Accept** → \`win[60] = $62\`, \`max = 75\` |

Notice why Step 3 goes to the side-output rather than mutating \`win[0]\`: once \`watermark >= 60\`, the engine has already emitted \`win[0] = $20\` downstream and freed its RAM. Routing \`(45, $99)\` to a late-arriving S3 bucket lets the nightly batch reconciliation merge it cleanly into Gold icebergs with zero memory leak and zero lost revenue.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p9-m1-l2-q2',
              prompt:
                'In event-time stream processing, a ___ advances as \`max_event_time_seen - allowed_lateness\` to tell the engine when a window can safely be closed and its state evicted from memory.',
              answers: [['watermark']],
              explanation:
                'A watermark tracks progress in event time while allowing a bounded grace period (`allowed_lateness`) for out-of-order events. Without watermarks, window state grows unbounded until the stream processor crashes with OutOfMemoryError.',
              tags: ['streaming-watermarks', 'system-design-architecture'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Real-World Migration Playbook: Legacy Lambda to Lakehouse Convergence
When interviewing at mid-to-large enterprises, you are often asked how to migrate an existing Lambda stack without breaking live dashboards:
1. **Land the single truth in Bronze Iceberg first:** Point Kafka Connect (or Flink) to append directly into Bronze Iceberg tables every 1–5 minutes while legacy Lambda stays running in parallel.
2. **Consolidate transformation logic into one dbt / Spark codebase:** Rebuild the batch and speed aggregations as a single incremental SQL/PySpark pipeline reading from Iceberg snapshots.
3. **Run shadow parity verification for 14 days:** Compare daily totals between legacy Lambda Serving and new Gold Iceberg tables automatically; investigate and resolve every discrepancy > 0.01%.
4. **Cut over BI connections and decommission the legacy Speed codebase:** Reclaim 40–60% of cluster cost and cut on-call incidents in half.

---

## Local Prototyping Without Cloud Spend (macOS & 8 GB Linux)
You never need a paid AWS EMR or Confluent Cloud cluster to learn or benchmark these patterns:
- **macOS (Apple Silicon / Intel) & Ubuntu/Debian Linux (8 GB RAM):**
  - Run **single-node Apache Kafka 4.0 in KRaft mode** (no ZooKeeper JVM, ~500 MB RAM) via Docker with \`KAFKA_HEAP_OPTS="-Xmx384m -Xms256m"\`.
  - Use **DuckDB** (embedded, zero daemon, reads Iceberg/Parquet natively) instead of spinning up a multi-GB Trino + Spark stack on an 8 GB Ryzen 3 laptop.
  - Cap Docker Compose service memory limits (\`mem_limit: 512m\`) and always tear down with \`docker compose down -v\` when finished.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Common Trap: Aggregating Streams by Processing Time',
          md: `If a Kafka consumer restarts after a 20-minute outage and you bucket sales by \`CURRENT_TIMESTAMP\` (processing time), 20 minutes of earlier orders dump into one artificial spike at the restart minute — breaking conversion charts and making historical replays impossible. Always window by **event time** with explicit watermarks.`,
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-watermark-window',
            title: 'Event-Time Tumbling Window Aggregator with Watermarks',
            prompt: `Implement \`aggregate_with_watermark(events, window_sec=60, allowed_lateness_sec=15)\` to simulate a real stream processor handling out-of-order ShopStream purchase events.

Each item in \`events\` is a tuple \`(event_ts, amount)\` where \`event_ts\` is an integer Unix timestamp in seconds and \`amount\` is a float, arriving in **processing order** (not necessarily sorted by \`event_ts\`).

Rules:
1. Assign each event to its tumbling window start: \`win_start = (event_ts // window_sec) * window_sec\`. The window covers \`[win_start, win_start + window_sec)\` (so its end is \`win_end = win_start + window_sec\`).
2. Maintain \`max_event_ts\` seen so far (initialized to \`None\`). On each event, update \`max_event_ts = event_ts if max_event_ts is None else max(max_event_ts, event_ts)\` **only if the event is accepted**, OR first compute the current watermark from the previous \`max_event_ts\`:
   - Let \`watermark = None if max_event_ts is None else (max_event_ts - allowed_lateness_sec)\`.
   - If \`watermark is not None\` and \`win_end <= watermark\`, the window is already **closed**: append the event tuple \`(event_ts, amount)\` to \`late_events\` and do NOT add it to the window totals.
   - Otherwise, accept the event: add \`amount\` to \`windows[win_start]\`, and update \`max_event_ts = max(max_event_ts, event_ts)\` (or \`event_ts\` if first).
3. Return \`{"windows": {win_start: round(total, 2), ...}, "late_events": late_events}\`.`,
            starter: `def aggregate_with_watermark(
    events: list[tuple[int, float]],
    window_sec: int = 60,
    allowed_lateness_sec: int = 15,
) -> dict:
    # TODO: aggregate accepted events into tumbling windows and route overly late events to late_events
    return {"windows": {}, "late_events": []}
`,
            hints: [
              'Check `watermark = None if max_event_ts is None else (max_event_ts - allowed_lateness_sec)` BEFORE updating `max_event_ts` with the incoming event.',
              'Calculate `win_start = (event_ts // window_sec) * window_sec` and `win_end = win_start + window_sec`. A window is closed once `watermark is not None and win_end <= watermark`.',
              'Accumulate amounts in a `dict` (or `defaultdict(float)`) and round each window sum to 2 decimal places when returning.',
            ],
            solution: `def aggregate_with_watermark(
    events: list[tuple[int, float]],
    window_sec: int = 60,
    allowed_lateness_sec: int = 15,
) -> dict:
    windows: dict[int, float] = {}
    late_events: list[tuple[int, float]] = []
    max_event_ts: int | None = None

    for event_ts, amount in events:
        win_start = (event_ts // window_sec) * window_sec
        win_end = win_start + window_sec
        watermark = None if max_event_ts is None else (max_event_ts - allowed_lateness_sec)

        if watermark is not None and win_end <= watermark:
            late_events.append((event_ts, amount))
            continue

        windows[win_start] = windows.get(win_start, 0.0) + amount
        max_event_ts = event_ts if max_event_ts is None else max(max_event_ts, event_ts)

    return {
        "windows": {k: round(v, 2) for k, v in sorted(windows.items())},
        "late_events": late_events,
    }
`,
            solutionExplanation:
              'Each event is checked against the current watermark (`max_event_ts - allowed_lateness_sec`). Events belonging to windows whose end timestamp is already at or behind the watermark are routed to `late_events` (side output / DLQ) instead of mutating closed aggregates, mirroring Apache Flink and Spark Structured Streaming watermark semantics.',
            difficulty: 'intermediate',
            tags: ['streaming-watermarks', 'python-dicts', 'system-design-architecture'],
            kind: 'python',
            tests: [
              {
                name: 'Accepts slightly out-of-order events within allowed lateness',
                code: `events = [(10, 20.0), (55, 15.0), (70, 30.0), (50, 5.0)]
# At (50, 5.0): max_event_ts=70, watermark=55, win_end of 50 is 60 > 55 -> ACCEPTED!
res = aggregate_with_watermark(events, window_sec=60, allowed_lateness_sec=15)
assert res["windows"] == {0: 40.0, 60: 30.0}, f"Got {res['windows']}"
assert res["late_events"] == [], f"Expected no late events, got {res['late_events']}"`,
              },
              {
                name: 'Routes events past closed watermark to late_events side output',
                code: `events = [(10, 20.0), (75, 50.0), (45, 99.0), (120, 10.0), (65, 7.0)]
# At (45, 99.0): max=75, watermark=60, win_end=60 <= 60 -> LATE!
# At (65, 7.0): max=120, watermark=105, win_end=120 > 105 -> ACCEPTED!
res = aggregate_with_watermark(events, window_sec=60, allowed_lateness_sec=15)
assert res["windows"] == {0: 20.0, 60: 57.0, 120: 10.0}, f"Got {res['windows']}"
assert res["late_events"] == [(45, 99.0)], f"Got {res['late_events']}"`,
              },
              {
                name: 'Handles empty stream cleanly',
                code: `res = aggregate_with_watermark([])
assert res == {"windows": {}, "late_events": []}`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Proposing Apache Flink or Kafka streaming for a daily executive dashboard that only needs hourly or morning freshness.',
        'Aggregating streaming windows by processing time instead of event time, causing non-deterministic numbers during retries or network delays.',
        'Dropping late-arriving events silently instead of routing them to a side output or batch reconciliation job.',
      ],
      troubleshooting: [
        {
          problem: 'Stream state store grows continuously until workers crash with OOM.',
          fix: 'Verify a watermark is configured on the event-time column and that late-arriving data does not disable window eviction; cap state TTL explicitly.',
        },
        {
          problem: 'Docker Compose Kafka + Spark stack freezes an 8 GB Linux laptop.',
          fix: 'Switch local prototyping to single-node Kafka KRaft (with `-Xmx384m`) + DuckDB/Polars instead of running a full multi-container JVM stack simultaneously.',
        },
      ],
      references: [
        {
          title: 'Spark Structured Streaming — Handling Late Data and Watermarking',
          url: 'https://spark.apache.org/docs/latest/structured-streaming-programming-guide.html',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Iceberg Documentation — Table Architecture',
          url: 'https://iceberg.apache.org/docs/latest/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Kafka Documentation — KRaft & Streams',
          url: 'https://kafka.apache.org/documentation/',
          publisher: 'Apache Software Foundation',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 3: Idempotency, Backfills & Failure Modes                 */
    /* ================================================================ */
    {
      id: 'p9-m1-l3-idempotency-backfills-failures',
      title: 'Idempotency, Deterministic Backfills, and Failure Modes',
      summary:
        'Engineer pipelines that survive retries, partial failures, poison pills, and 90-day historical replays without ever double-counting a single dollar.',
      minutes: 50,
      tier: 'browser',
      objectives: [
        'Implement the three production idempotency patterns: atomic partition overwrite, ACID MERGE/upsert, and Write-Audit-Publish (WAP)',
        'Design deterministic backfill architectures parameterized by logical interval instead of wall-clock NOW()',
        'Diagnose and mitigate the six major data pipeline failure modes: poison pills, schema drift, consumer lag, SPOFs, partial writes, and data skew',
        'Build both an idempotent SQL upsert mart load and a Python Dead-Letter Queue (DLQ) event router',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Idempotency Is Non-Negotiable in Production Data Engineering

In distributed systems, **failures and retries are guaranteed, not exceptional**. A network blip drops an acknowledgement after S3 already accepted your Parquet file. Airflow retries a task that timed out right after committing rows. Kafka delivers a message twice under *at-least-once* semantics.

If your pipeline simply runs \`INSERT INTO fct_daily_revenue SELECT ...\`, every single retry **doubles your company's reported revenue**. That is how engineers get paged by the CFO.

**Idempotency** means running a pipeline for the same logical input 1 time, 2 times, or 50 times produces the **exact same final state**: \`f(f(x)) = f(x)\`.

### The Three Production Idempotency Patterns

1. **Atomic Partition Overwrite (\`INSERT OVERWRITE\` / Staging Swap):**
   - Instead of deleting rows and then inserting (which leaves a window where dashboards see zero rows if the job crashes mid-way!), you write the full partition for \`order_date = '2026-09-23'\` to a staging location and **atomically swap metadata pointers** in a single ACID commit (native in Iceberg, Delta Lake, BigQuery \`WRITE_TRUNCATE\` on partition decorators, and transactional PostgreSQL \`BEGIN; DELETE ...; INSERT ...; COMMIT;\`).
   - *Best for:* Append-heavy event/fact tables cleanly partitioned by date.
2. **ACID Upsert (\`MERGE INTO\` / PostgreSQL \`INSERT ... ON CONFLICT DO UPDATE\`):**
   - Matches incoming records against a unique business key (e.g., \`(order_date, channel)\` or \`order_id\`), updating changed rows in place and inserting new keys — with zero duplicates even if run repeatedly.
   - *Best for:* Mutable entities (orders changing from \`placed\` → \`delivered\` → \`returned\`), CDC streams, and summary marts.
3. **Write-Audit-Publish (WAP):**
   - Popularized by Netflix and native to Apache Iceberg branches: you write new data to an **isolated staging branch/snapshot**, run automated data quality assertions (row counts, null rates, revenue reconciliation), and **only fast-forward the production branch if every audit passes**. Downstream BI users never see half-written or corrupt data.

\`\`\`mermaid
flowchart LR
    Ingest["Incoming Events / Batch"] --> Validate["Contract Validator\n(Schema + Business Rules)"]
    Validate -- "Invalid / Poison Pill" --> DLQ["Dead-Letter Queue (DLQ)\n+ PagerDuty / Slack Alert"]
    Validate -- "Valid" --> Stage["WAP Staging Branch / Temp Table"]
    Stage --> Audit{"Data Quality Gate\nUnique? Non-Null? Reconciled?"}
    Audit -- "FAIL" --> Halt["Abort Commit\nProduction Unchanged"]
    Audit -- "PASS" --> Publish["Atomic Swap / ACID MERGE\nto Production Gold Table"]
\`\`\`

### Where Upserts Silently Stop Being Idempotent

An upsert is only idempotent if **the update expression replaces the value rather than accumulating it**, and **the source batch has at most one row per key**. Both rules are broken in real code often enough to be interview staples:

\`\`\`sql
-- Idempotent: the value is *recomputed* from the source on every run
INSERT INTO fct_daily_revenue (order_date, channel, revenue)
SELECT order_date, channel, SUM(amount)
FROM   stg_orders
WHERE  order_date = DATE '2026-09-23'
GROUP  BY order_date, channel
ON CONFLICT (order_date, channel)
DO UPDATE SET revenue = EXCLUDED.revenue;

-- NOT idempotent: every retry adds the day's revenue again
--   DO UPDATE SET revenue = fct_daily_revenue.revenue + EXCLUDED.revenue;
\`\`\`

The second variant passes every test you run *once* and doubles revenue the first time Airflow retries a task. The second rule is enforced by the database itself: PostgreSQL documents that \`INSERT ... ON CONFLICT DO UPDATE\` is a "deterministic" statement that may not affect the same existing row more than once, and raises a cardinality-violation error if two proposed rows share a key (\`MERGE\` has the same rule). So if \`stg_orders\` contains the same \`order_id\` twice because of an at-least-once upstream, the load crashes at 02:00 instead of "just deduplicating". The fix is to collapse the source to one row per key *before* the upsert, for example \`ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY updated_at DESC) = 1\`.

### At-Least-Once Delivery + Idempotent Sink = Effectively-Once

Brokers cannot give you "exactly once" end to end for free; what you can build is **at-least-once delivery combined with an idempotent write**, which has the same observable result. The order of two lines in a consumer decides which failure you get:

| Consumer order | Crash between the two steps | Result |
| :--- | :--- | :--- |
| 1. write to sink → 2. commit offset | Sink has the rows, offset not committed | Batch is re-read and **written twice** (safe only if the sink is idempotent) |
| 1. commit offset → 2. write to sink | Offset advanced, rows never written | Rows are **lost forever** (silent data loss) |

Always pick the first order and make the sink idempotent with a natural key (\`order_id\`, or \`(topic, partition, offset)\` for raw events). Duplicates are loud and fixable; loss is neither.

### Worked Failure Trace: A Retry After a Partial Write

Airflow runs \`load_revenue\` for \`2026-09-23\`. The task inserts 40 of 100 batches, the worker is OOM-killed, and Airflow retries it 5 minutes later.

- **Plain \`INSERT\`:** the retry appends all 100 batches. 40 batches are now in the table twice and revenue is overstated by roughly 40%. Nobody is paged because no task failed on the retry.
- **\`DELETE\` then \`INSERT\` in two autocommitted statements:** if the crash lands between them, the day has *zero* rows and the executive dashboard shows $0 until someone notices.
- **One transaction (\`BEGIN; DELETE ...; INSERT ...; COMMIT;\`) or a partition swap:** the crash rolls back, readers see the previous full day, and the retry produces the same final state as a first run. This is the property you test with the "run it twice" assertion below.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m1-l3-q0',
              prompt:
                'A retried Airflow task loads `fct_daily_revenue` with `INSERT ... ON CONFLICT (order_date, channel) DO UPDATE SET revenue = fct_daily_revenue.revenue + EXCLUDED.revenue`. The first run succeeds; the task is then retried by mistake. What is the state after the retry?',
              options: [
                'Identical to after the first run, because the unique key prevents duplicate rows',
                'Revenue for that day is exactly doubled, because the update accumulates instead of replacing the value',
                'The retry fails with a cardinality-violation error',
                'The row is deleted and re-created, so the value matches the first run',
              ],
              answer: 1,
              explanation:
                'The unique key stops duplicate *rows*, but the `DO UPDATE` expression adds `EXCLUDED.revenue` to the stored value, so each retry increases it again. An idempotent upsert sets the value from the recomputed source (`SET revenue = EXCLUDED.revenue`). The cardinality-violation error only happens when one *statement* proposes the same key twice, which is a different bug.',
              tags: ['pipeline-idempotency', 'upsert'],
            },
          ],
        },
        {
          type: 'text',
          md: `---

## Deterministic Backfills: Never Trust \`NOW()\`

Imagine you discover a tax-calculation bug in ShopStream's revenue model that went live 60 days ago. You must **backfill** the last 60 days.

If your extraction or SQL code used \`WHERE updated_at >= CURRENT_DATE - INTERVAL '1 day'\`, **you cannot backfill** without editing production code under pressure!

### Rules of Backfill-Ready Engineering
- **Parameterize by logical interval:** Every pipeline accepts explicit \`--start-date\` and \`--end-date\` (or Airflow's \`data_interval_start\` / \`data_interval_end\`) — never \`datetime.now()\` for data boundaries.
- **Keep Bronze immutable:** Always archive raw untouched payloads in Bronze (S3/Iceberg) partitioned by ingestion date so you can replay transformations **without hammering the production OLTP database** or re-paying third-party API quotas.
- **Throttle concurrency:** Launching 365 daily backfill tasks in parallel will saturate your warehouse, exhaust PostgreSQL read-replica connections, and starve live daily SLAs. Use Airflow pools (\`max_active_runs\`, \`pool_slots\`) to cap backfill concurrency.
- **Separate backfill compute queues:** Run historical replays on a dedicated warehouse or spot/preemptible compute pool so live morning dashboards stay fast.

### Worked Example: Parameterizing an Extraction Script for Deterministic Backfills
Compare a **broken non-backfillable script** against a **production backfill-ready script**:

\`\`\`python
# BAD: Uses wall-clock datetime.now() — cannot replay 2026-08-14 without editing code!
from datetime import datetime, timedelta, timezone
cutoff = datetime.now(timezone.utc) - timedelta(days=1)

# GOOD: Accepts explicit --logical-date (injected by Airflow {{ ds }} or CLI backfill loop)
import argparse
from datetime import date, timedelta

def parse_interval(logical_date_str: str) -> tuple[str, str]:
    start = date.fromisoformat(logical_date_str)
    end = start + timedelta(days=1)
    return start.isoformat(), end.isoformat()
\`\`\`

And in Airflow 3.x / Bash, running a throttled 30-day replay becomes a single auditable command:
\`\`\`bash
# Replay 30 days safely without overwhelming OLTP or warehouse quotas
airflow dags backfill shopstream_orders_gold \\
  --start-date 2026-08-01 \\
  --end-date 2026-08-30 \\
  --max-active-runs 2
\`\`\`

### Real-World Industry Application: How ShopStream Runs a 60-Day Tax Backfill
When ShopStream discovered EU VAT rounding needed a fix across 60 days of orders:
1. They **never queried the live OLTP checkout database** — they re-read immutable raw Bronze Parquet/Iceberg files from S3.
2. They created an Iceberg **audit branch** (\`backfill_vat_2026q3\`), ran the patched dbt incremental model with \`--max-active-runs 3\`, and executed automated reconciliation queries verifying that order counts matched 100% while total VAT delta matched Finance's expected spreadsheet to the penny.
3. They atomically fast-forwarded the \`main\` branch pointer so Looker dashboards updated cleanly in one second with zero half-backfilled state visible to analysts.

### The Incremental-Model Trap: A Watermark Predicate Cannot Backfill

Many incremental dbt or SQL models are written as "only process rows newer than what is already in the target":

\`\`\`sql
-- Fine for the nightly run, useless for a backfill
WHERE updated_at > (SELECT MAX(updated_at) FROM {{ this }})
\`\`\`

During a backfill that predicate returns **zero rows**, because the target already contains the newest timestamp. The job exits green, and nothing was reprocessed. dbt's own answer is a full refresh (or a lookback window, or run-time variables for the interval); the pattern generalises: **a backfill needs an interval you pass in, not a high-water mark the target holds**. Also remember that \`MAX(updated_at)\` skips rows that arrive late with an older timestamp, which is why mature models re-read a lookback window (for example the last 3 days) and rely on an idempotent merge to absorb the overlap.

### A Backfill Rewrites History That Other Systems Already Consumed

Fixing 60 days of VAT changes numbers that Finance exported, that a forecasting model trained on, and that an executive quoted on Monday. Before you publish:
- **Announce the restatement** with the interval, the reason and the expected delta (for example "+0.4% VAT for 2026-07-24 to 2026-09-22") so nobody files a bug about "changed numbers".
- **Keep a rollback.** With Iceberg or Delta time travel, note the snapshot id of \`main\` before the fast-forward; if the audit missed something, rolling back is one command rather than a second backfill.
- **Re-trigger dependents.** Downstream tables built from the corrected days (weekly rollups, ML feature tables) have to be rebuilt for the same interval, or the warehouse now disagrees with itself.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m1-l3-q1',
              prompt:
                'A daily Python job pulls orders using `WHERE order_ts >= CURRENT_TIMESTAMP - INTERVAL \'24 hours\'` and runs `INSERT INTO fct_orders ...`. What happens when the job fails on Tuesday and is re-run on Wednesday afternoon?',
              options: [
                'It cleanly backfills Tuesday with zero duplicates',
                'It misses part of Tuesday (non-deterministic boundary) AND risks inserting duplicate rows for any overlapping hours (non-idempotent)',
                'PostgreSQL automatically deduplicates identical rows on INSERT',
                'The job runs faster because `CURRENT_TIMESTAMP` uses an index',
              ],
              answer: 1,
              explanation:
                'Using wall-clock `CURRENT_TIMESTAMP` makes the extraction window shift every time you retry, so Tuesday data is missed while Wednesday hours overlap. Without an atomic partition overwrite or `ON CONFLICT` upsert, overlapping rows are duplicated.',
              tags: ['pipeline-idempotency', 'backfills'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Six Production Failure Modes & How to Defend Against Them

| Failure Mode | What Breaks in Reality | Production Defense |
| :--- | :--- | :--- |
| **Poison Pill Record** | One malformed UTF-8 or corrupt JSON message causes a Kafka consumer to crash in an infinite retry loop, stalling the whole partition. | Strict per-record try/validate; route bad records with error metadata to a **Dead-Letter Queue (DLQ)** and alert when DLQ rate > threshold. |
| **Upstream Schema Drift** | An app team renames \`price\` to \`unit_price_cents\` or nests \`address\` as JSON without warning. | Schema Registry (\`BACKWARD\` compatibility), Pydantic/Soda ingestion contracts, explicit column lists (never \`SELECT *\`). |
| **Consumer Lag & Backpressure** | A Black Friday 5x spike or downstream warehouse slowdown makes stream lag climb faster than workers drain it. | Scale consumers up to partition count, decouple ingestion from heavy transforms (land raw to Iceberg first), configure lag-burn-rate alerts. |
| **Single Point of Failure (SPOF)** | One unmanaged cron VM, single-AZ database, or hardcoded personal API token takes down all analytics. | Multi-AZ orchestrator/brokers, service accounts with rotated secrets, declarative Terraform IaC so infrastructure rebuilds cleanly. |
| **Partial / Non-Atomic Writes** | Job writes 40 of 100 Parquet files then gets OOM-killed; readers scan partial data and report 60% drop in revenue. | Iceberg/Delta ACID commits or transactional staging-swap (WAP); never write directly into live query directories without atomic commit. |
| **Hot Partition / Key Skew** | \`user_id = NULL\` or one giant enterprise tenant holds 40% of all rows, stranding 1 Spark executor for 4 hours. | Filter nulls before joins, enable Spark AQE skew-join optimization, apply key salting for skewed aggregations, pick high-cardinality Kafka keys. |`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Pro Tip: Always Prove Idempotency by Running Your Load Twice in Tests',
          md: `The fastest way to catch subtle non-idempotent bugs before production is a 5-line \`pytest\` integration test: execute your pipeline function **twice in a row** on the exact same fixture partition and assert \`row_count_after_run_1 == row_count_after_run_2\` and \`sum_amount_run_1 == sum_amount_run_2\`.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m1-l3-q2',
              prompt:
                'A single corrupted JSON event in a Kafka partition causes your stream consumer to raise `JSONDecodeError`, crash, restart, re-read the exact same offset, and crash forever. What is this failure mode called and what is the standard fix?',
              options: [
                'Data skew — fix by increasing Kafka partitions',
                'Poison pill — fix by catching deserialization/validation errors per record and routing the bad payload with error context to a Dead-Letter Queue (DLQ)',
                'Split-brain — fix by switching back to ZooKeeper',
                'Watermark stall — fix by disabling event-time windowing',
              ],
              answer: 1,
              explanation:
                'A poison pill blocks partition progress indefinitely if unhandled exceptions crash the consumer before committing offsets. Routing unparseable records to a DLQ with the exception reason and original offset preserves progress AND allows replay after fixing the bug.',
              tags: ['failure-modes', 'dlq'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-idempotent-merge',
            title: 'Idempotent Daily Channel Revenue Upsert (PostgreSQL)',
            prompt: `ShopStream's daily channel revenue mart \`fct_daily_channel_revenue\` already contains stale/corrupted partial rows from a crashed earlier run (created for you in setup with a \`PRIMARY KEY (order_date, channel)\`).

Write an **idempotent PostgreSQL \`INSERT ... ON CONFLICT (order_date, channel) DO UPDATE\`** statement that recomputes daily metrics from \`orders\` and \`order_items\` (including **only \`status = 'delivered'\`** orders) and upserts them into \`fct_daily_channel_revenue\`, then ends with a \`SELECT\` returning all rows from \`fct_daily_channel_revenue\` ordered by \`order_date ASC, channel ASC\`.

Required columns in \`fct_daily_channel_revenue\`:
- \`order_date\` (\`DATE\`, derived via \`o.order_ts::date\`)
- \`channel\` (\`TEXT\`)
- \`order_count\` (\`INT\`, count of distinct delivered orders)
- \`gross_revenue\` (\`NUMERIC(12,2)\`, \`ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2)\`)

Important: Because stale partial rows already exist for some \`(order_date, channel)\` keys, a plain \`INSERT\` will fail on primary key violation and \`ON CONFLICT DO NOTHING\` will leave wrong stale revenue in place — you must update \`order_count\` and \`gross_revenue\` using \`EXCLUDED\`!`,
            datasets: ['ecommerce'],
            setup: `CREATE TABLE fct_daily_channel_revenue (
  order_date DATE NOT NULL,
  channel TEXT NOT NULL,
  order_count INT NOT NULL,
  gross_revenue NUMERIC(12,2) NOT NULL,
  PRIMARY KEY (order_date, channel)
);
-- Simulate stale/partial rows left behind by an interrupted earlier run
INSERT INTO fct_daily_channel_revenue (order_date, channel, order_count, gross_revenue)
SELECT DISTINCT o.order_ts::date, o.channel, 0, 0.00
FROM orders o
WHERE o.status = 'delivered'
LIMIT 5;`,
            starter: `-- Step 1: Idempotent upsert into fct_daily_channel_revenue using ON CONFLICT ... DO UPDATE
-- Step 2: SELECT order_date, channel, order_count, gross_revenue FROM fct_daily_channel_revenue ORDER BY order_date, channel;
SELECT order_date, channel, order_count, gross_revenue
FROM fct_daily_channel_revenue
ORDER BY order_date, channel;
`,
            hints: [
              'Aggregate delivered orders in a CTE or subquery grouped by `o.order_ts::date` and `o.channel`, computing `COUNT(DISTINCT o.order_id)` and `ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2)`.',
              'Use `INSERT INTO fct_daily_channel_revenue (order_date, channel, order_count, gross_revenue) SELECT ... ON CONFLICT (order_date, channel) DO UPDATE SET order_count = EXCLUDED.order_count, gross_revenue = EXCLUDED.gross_revenue;`.',
              'Follow the upsert statement with `SELECT order_date, channel, order_count, gross_revenue FROM fct_daily_channel_revenue ORDER BY order_date ASC, channel ASC;` so the final result set matches the expected mart state.',
            ],
            solution: `INSERT INTO fct_daily_channel_revenue (order_date, channel, order_count, gross_revenue)
SELECT
  o.order_ts::date AS order_date,
  o.channel,
  COUNT(DISTINCT o.order_id)::int AS order_count,
  ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2) AS gross_revenue
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
WHERE o.status = 'delivered'
GROUP BY o.order_ts::date, o.channel
ON CONFLICT (order_date, channel) DO UPDATE
SET
  order_count = EXCLUDED.order_count,
  gross_revenue = EXCLUDED.gross_revenue;

SELECT order_date, channel, order_count, gross_revenue
FROM fct_daily_channel_revenue
ORDER BY order_date ASC, channel ASC;`,
            solutionExplanation:
              '`INSERT ... ON CONFLICT (order_date, channel) DO UPDATE` atomically inserts missing partitions and overwrites stale values on existing keys using the `EXCLUDED` pseudo-row. Running this exact statement once or ten times yields identical mart rows with zero duplicates and zero downtime.',
            difficulty: 'intermediate',
            tags: ['pipeline-idempotency', 'sql-upsert', 'backfills'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Mart contains exact recomputed daily channel metrics',
                ordered: true,
                expected: `SELECT
  o.order_ts::date AS order_date,
  o.channel,
  COUNT(DISTINCT o.order_id)::int AS order_count,
  ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2) AS gross_revenue
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
WHERE o.status = 'delivered'
GROUP BY o.order_ts::date, o.channel
ORDER BY order_date ASC, channel ASC;`,
              },
              {
                type: 'assert',
                name: 'No stale zero-revenue rows remain in fct_daily_channel_revenue',
                query: `SELECT COUNT(*) = 0 FROM fct_daily_channel_revenue WHERE order_count = 0 OR gross_revenue <= 0`,
                equals: true,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-dlq-router',
            title: 'Idempotent Batch Processor with Dead-Letter Queue (DLQ)',
            prompt: `Implement \`process_events_with_dlq(events, already_processed_ids)\` for ShopStream's order ingestion gateway.

Each raw item in \`events\` is a Python \`dict\`. A valid event must satisfy ALL contract rules:
1. Contains non-empty string \`"event_id"\`
2. Contains non-empty string \`"order_id"\`
3. Contains \`"amount"\` convertible to \`float\` (and NOT a \`bool\`) with \`amount >= 0\`
4. Contains \`"currency"\` as a 3-letter alphabetic string (normalize to uppercase, e.g., \`"usd"\` → \`"USD"\`)

Idempotency & Deduplication rules:
- If a valid event's \`event_id\` is already in \`already_processed_ids\` OR already seen earlier in this same \`events\` batch, skip it and increment \`skipped_duplicates\` (do NOT put duplicates in the DLQ).
- If an event violates any contract rule, append \`{"raw": event, "reason": "<short reason>"}\` to \`dlq\`.
- For accepted valid events, append \`{"event_id": ..., "order_id": ..., "amount": round(float(amount), 2), "currency": currency.upper()}\` to \`valid\`.

Return \`{"valid": valid, "dlq": dlq, "skipped_duplicates": skipped_duplicates}\`. Do not mutate the caller's \`already_processed_ids\` set!`,
            starter: `def process_events_with_dlq(events: list[dict], already_processed_ids: set[str]) -> dict:
    # TODO: validate contract, enforce idempotency/dedup, route invalid records to DLQ
    return {"valid": [], "dlq": [], "skipped_duplicates": 0}
`,
            hints: [
              'Copy `seen = set(already_processed_ids)` at the start so you never mutate the caller\'s set while tracking both historical and in-batch duplicates.',
              'Remember in Python `isinstance(True, (int, float))` is `True`! Explicitly reject `isinstance(amount, bool)` before attempting `float(amount)`.',
              'Validate `isinstance(cur, str) and len(cur.strip()) == 3 and cur.strip().isalpha()` for `currency`, then check `event_id in seen` only after validating the contract (or check contract first so corrupt events with bad schema go to `dlq`).',
            ],
            solution: `def process_events_with_dlq(events: list[dict], already_processed_ids: set[str]) -> dict:
    seen = set(already_processed_ids)
    valid: list[dict] = []
    dlq: list[dict] = []
    skipped_duplicates = 0

    for ev in events:
        if not isinstance(ev, dict):
            dlq.append({"raw": ev, "reason": "payload_not_dict"})
            continue

        event_id = ev.get("event_id")
        if not isinstance(event_id, str) or not event_id.strip():
            dlq.append({"raw": ev, "reason": "missing_or_invalid_event_id"})
            continue
        event_id = event_id.strip()

        order_id = ev.get("order_id")
        if not isinstance(order_id, str) or not order_id.strip():
            dlq.append({"raw": ev, "reason": "missing_or_invalid_order_id"})
            continue
        order_id = order_id.strip()

        raw_amount = ev.get("amount")
        if isinstance(raw_amount, bool) or raw_amount is None:
            dlq.append({"raw": ev, "reason": "invalid_amount"})
            continue
        try:
            amount = float(raw_amount)
        except (TypeError, ValueError):
            dlq.append({"raw": ev, "reason": "invalid_amount"})
            continue
        if amount < 0:
            dlq.append({"raw": ev, "reason": "negative_amount"})
            continue

        raw_currency = ev.get("currency")
        if not isinstance(raw_currency, str):
            dlq.append({"raw": ev, "reason": "invalid_currency"})
            continue
        currency = raw_currency.strip().upper()
        if len(currency) != 3 or not currency.isalpha():
            dlq.append({"raw": ev, "reason": "invalid_currency"})
            continue

        if event_id in seen:
            skipped_duplicates += 1
            continue

        seen.add(event_id)
        valid.append({
            "event_id": event_id,
            "order_id": order_id,
            "amount": round(amount, 2),
            "currency": currency,
        })

    return {
        "valid": valid,
        "dlq": dlq,
        "skipped_duplicates": skipped_duplicates,
    }
`,
            solutionExplanation:
              'Validating schema and domain constraints before mutating state ensures poison pills never stall the batch or corrupt downstream tables. Copying `already_processed_ids` into a local `seen` set guarantees both historical and intra-batch deduplication without side effects on caller state.',
            difficulty: 'intermediate',
            tags: ['dlq', 'pipeline-idempotency', 'python-validation'],
            kind: 'python',
            tests: [
              {
                name: 'Routes valid, duplicate, and poison-pill records accurately',
                code: `prior = {"ev-001"}
batch = [
    {"event_id": "ev-001", "order_id": "o1", "amount": 50, "currency": "usd"},      # historical dup
    {"event_id": "ev-002", "order_id": "o2", "amount": "19.995", "currency": "eur"},# valid
    {"event_id": "ev-002", "order_id": "o2", "amount": "19.995", "currency": "eur"},# in-batch dup
    {"event_id": "ev-003", "order_id": "o3", "amount": -5, "currency": "USD"},      # negative -> DLQ
    {"event_id": "ev-004", "order_id": "", "amount": 10, "currency": "USD"},        # empty order -> DLQ
    {"event_id": "ev-005", "order_id": "o5", "amount": True, "currency": "USD"},    # bool amount -> DLQ
    {"event_id": "ev-006", "order_id": "o6", "amount": 12.5, "currency": "US1"},    # bad currency -> DLQ
]
res = process_events_with_dlq(batch, prior)
assert len(res["valid"]) == 1, f"Expected 1 valid event, got {res['valid']}"
assert res["valid"][0] == {"event_id": "ev-002", "order_id": "o2", "amount": 20.0, "currency": "EUR"}
assert res["skipped_duplicates"] == 2, f"Expected 2 skipped duplicates, got {res['skipped_duplicates']}"
assert len(res["dlq"]) == 4, f"Expected 4 DLQ items, got {len(res['dlq'])}"
assert all("raw" in item and isinstance(item.get("reason"), str) and item["reason"] for item in res["dlq"])
assert prior == {"ev-001"}, "Must not mutate caller's already_processed_ids set"`,
              },
              {
                name: 'Handles zero-amount valid order and missing event_id',
                code: `res = process_events_with_dlq([
    {"event_id": "ev-free", "order_id": "o9", "amount": 0, "currency": "gbp"},
    {"order_id": "o10", "amount": 10, "currency": "USD"},
], set())
assert res["valid"] == [{"event_id": "ev-free", "order_id": "o9", "amount": 0.0, "currency": "GBP"}]
assert len(res["dlq"]) == 1`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Writing non-atomic DELETE followed by INSERT without a transaction, leaving dashboards empty if the job crashes mid-run.',
        'Using `CURRENT_DATE` or `datetime.now()` inside pipeline transforms instead of parameterized logical dates, making backfills impossible.',
        'Catching exceptions and silently dropping malformed records with `continue` instead of writing them to an observable DLQ.',
        'Writing `DO UPDATE SET total = target.total + EXCLUDED.total`: the unique key prevents duplicate rows, but every retry adds the amount again.',
      ],
      troubleshooting: [
        {
          problem: 'An incremental model "backfilled" 60 days, finished green, and changed nothing.',
          fix: 'Its filter is a high-water mark on the target (`WHERE updated_at > (SELECT MAX(updated_at) FROM target)`), which returns zero rows for old dates. Pass an explicit interval, use a full refresh for the range, or add a lookback window.',
        },
        {
          problem: 'Backfill jobs starve live daily production pipelines.',
          fix: 'Throttle backfill parallelism using Airflow pools / `max_active_runs`, and route historical replays to a separate compute warehouse.',
        },
        {
          problem: 'PostgreSQL `INSERT ... ON CONFLICT DO UPDATE` fails with `ON CONFLICT DO UPDATE command cannot affect row a second time`.',
          fix: 'Your source SELECT produced duplicate conflict keys within the same batch. Deduplicate or aggregate on the conflict key in a CTE before inserting.',
        },
      ],
      references: [
        {
          title: 'PostgreSQL Documentation — INSERT ON CONFLICT',
          url: 'https://www.postgresql.org/docs/current/sql-insert.html',
          publisher: 'PostgreSQL Global Development Group',
        },
        {
          title: 'Apache Airflow — Best Practices for Idempotent DAGs',
          url: 'https://airflow.apache.org/docs/apache-airflow/stable/best-practices.html',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Iceberg — Branching and Tagging (Write-Audit-Publish)',
          url: 'https://iceberg.apache.org/docs/latest/branching/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Kafka Documentation — Message Delivery Semantics',
          url: 'https://kafka.apache.org/documentation/#semantics',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'dbt Documentation — Incremental Models',
          url: 'https://docs.getdbt.com/docs/build/incremental-models',
          publisher: 'dbt Labs',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 4: 4 Production Case Studies & Interview Delivery         */
    /* ================================================================ */
    {
      id: 'p9-m1-l4-case-studies-interview-delivery',
      title: 'Four Production Design Case Studies & The 45-Minute Interview Protocol',
      summary:
        'Walk through four industry-standard system design blueprints — E-Commerce Analytics, Clickstream, IoT Telemetry, and CDC Financial Ledger — and learn how to drive a 45-minute whiteboard round.',
      minutes: 60,
      tier: 'browser',
      objectives: [
        'Walk through end-to-end architectures for e-commerce analytics, 100k/s clickstream, 1M-device IoT telemetry, and ACID CDC financial ledgers',
        'Identify the unique data engineering bottleneck in each domain (returns/SCD2, sessionization, clock drift/offline bursts, zero-discrepancy double-entry)',
        'Execute the 5-step 45-minute system design interview pacing script proactively without waiting to be prompted',
        'Write an automated double-entry financial ledger reconciliation query in PostgreSQL',
      ],
      blocks: [
        {
          type: 'text',
          md: `## How to Present a System Design in a 45-Minute Interview

Many strong engineers fail the system design round not because they lack knowledge, but because they **run out of time** or **wait passively for the interviewer to steer**. Treat the 45 minutes like a consulting architecture review that *you* facilitate:

- **00:00 – 05:00 | Step 1 — Clarify Scope:** Write Functional + Non-Functional requirements in the top corner of the canvas. Explicitly state assumptions aloud: *"I'll assume 5-year cold retention and 90-day hot BI queries — does that match what you have in mind?"*
- **05:00 – 10:00 | Step 2 — Capacity Math:** Compute MB/sec (avg & peak), TB/day, 1-year compressed storage, and partition/cluster ballpark. Narrate *why* the math rules tools in or out.
- **10:00 – 20:00 | Step 3 — High-Level End-to-End Architecture:** Draw left-to-right: **Sources → Ingestion → Storage (Bronze/Silver/Gold) → Compute/Orchestration → Serving**. Trace one real record from birth to dashboard.
- **20:00 – 35:00 | Step 4 — Deep Dive (Pick 2–3 Bottlenecks):** Ask *"Would you like me to dive deeper into partitioning & skew, late-arriving data, or idempotent backfills?"* Show real depth on what matters most to the domain.
- **35:00 – 45:00 | Step 5 — Observability, Security & Trade-Offs:** Proactively add the 5 pillars of data observability (freshness, volume, schema, distribution, lineage), PII governance, FinOps cost levers, and one honest trade-off (*"If volume were 10x lower, I'd drop Spark for DuckDB"*).

---

## Case Study 1: E-Commerce Analytics Platform (ShopStream)

**Prompt:** *"Design the core analytics platform for an e-commerce company processing 2M orders/day, Stripe payments, inventory updates, and product catalog changes. Finance needs exact daily revenue by 06:00 UTC; operations wants hourly order tracking; GDPR deletion must complete within 30 days."*

- **Capacity:** 2M orders/day × ~2 KB (order + line items) = **4 GB/day raw** (~1 GB/day Parquet, ~1.8 TB over 5 years). Notice the scale! You do **not** need a massive Spark cluster here — PostgreSQL CDC + cloud warehouse / DuckDB + dbt easily crushes 4 GB/day.
- **Key Domain Challenges:**
  - **Mutable order lifecycle:** Orders move \`placed → shipped → delivered → returned\` days or weeks later. Solved via CDC + Iceberg/Warehouse \`MERGE INTO\` on \`order_id\`.
  - **Customer dimension changes (SCD Type 2):** A customer moves from US to UK; historical orders must stay attributed to US while new orders attribute to UK.
  - **GDPR erasure:** Isolate PII (email, shipping address) in a dedicated encrypted \`dim_customer_pii\` table keyed by \`customer_surrogate_key\` so crypto-shredding or deleting one row erases PII without rewriting 5 years of immutable order facts!

\`\`\`mermaid
flowchart LR
    PG["OLTP Postgres (Orders)"] --> Deb["Debezium CDC"]
    Stripe["Stripe Webhooks"] --> API["Ingestion API + Pydantic"]
    Deb --> Bronze["Bronze Iceberg / S3\n(Immutable Raw + Partitioned)"]
    API --> Bronze
    Bronze --> Orch["Airflow 3.x @asset"]
    Orch --> DBT["dbt-core Transforms\n(Silver MERGE -> Gold Star Schema)"]
    DBT --> DQ["Data Quality + OpenLineage\n(Soda / dbt tests)"]
    DQ --> BI["Warehouse / Trino -> BI"]
    DQ --> PII["Isolated Encrypted PII Vault\n(GDPR Erasure)"]
\`\`\`

---

## Case Study 2: Real-Time Clickstream Analytics (100,000 events/sec)

**Prompt:** *"Ingest web and mobile clickstream events at 100k events/sec (3x Black Friday peak). Product managers need live funnel conversion within 60 seconds and 5-year historical behavioral analysis."*

- **Capacity:** 50 MB/s avg, **150 MB/s peak**, 4.32 TB/day raw, **1.08 TB/day Parquet**, ~1.97 PB over 5 years. Kafka needs **32 partitions** (keyed by \`user_id\` so all events for one user hit the same partition for stateful sessionization).
- **Key Domain Challenges:**
  - **30-minute inactivity sessionization:** Spark Structured Streaming / Apache Flink maintains per-user session state with a 15-minute event-time watermark.
  - **Hot vs. Cold split:** Live 60-second funnel dashboards query **ClickHouse / StarRocks** (7–30 day rolling window), while **Apache Iceberg on S3** (partitioned by \`day(event_ts)\`, sorted/z-ordered by \`user_id\`) serves 5-year cohort analytics with S3 lifecycle tiering.
  - **Black Friday surge:** Stateless edge collectors autoscale behind a load balancer; Kafka absorbs spikes on disk; Flink/Spark autoscaler scales tasks up to the 32-partition ceiling.

\`\`\`mermaid
flowchart LR
    Clients["Web + Mobile SDKs\n(100k/s avg, 300k/s peak)"] --> Edge["Edge Collector / API GW"]
    Edge --> Kafka["Kafka 4.0 KRaft\n(32 Partitions, Key: user_id)"]
    Kafka --> Stream["Flink / Spark Streaming\n(30m Session + 15m Watermark)"]
    Stream -- "Late >15m" --> LateDLQ["Late Events S3 Bucket\n(Nightly Reconcile)"]
    Stream -- "Hot <60s" --> CH["ClickHouse / Redis\n(Live Funnel Dashboards)"]
    Stream -- "Cold 5yr" --> Ice["Iceberg on S3\n(day partition + Glacier Tier)"]
\`\`\`

---

## Case Study 3: IoT Telemetry Engine (1,000,000 Connected Devices)

**Prompt:** *"1M industrial sensors emit telemetry every 10 seconds (100k events/sec). Alert on overheating anomalies within 5 seconds; archive 5 years of telemetry for predictive maintenance."*

- **Capacity:** 100k events/sec × 300 bytes = 30 MB/s avg (~2.6 TB/day raw, ~650 GB/day Parquet).
- **Key Domain Challenges:**
  - **Protocol efficiency:** Devices on constrained cellular/edge links use **MQTT** (lightweight pub/sub binary protocol), bridged into **Kafka KRaft** partitioned by \`device_id\`.
  - **Clock drift & offline reconnect storms:** Field devices lose connectivity for hours, then flush thousands of stale timestamps simultaneously — AND device clocks drift! Always record **both** \`device_ts\` and \`gateway_ingest_ts\`, clamp obvious clock-skew outliers, use bounded watermarks for real-time alerting, and write *all* delayed historical readings straight to the cold Iceberg archive without triggering false "live" overheat alerts for 6-hour-old data!

\`\`\`mermaid
flowchart LR
    Dev["1M IoT Sensors\n(MQTT every 10s)"] --> MQTT["MQTT Broker Fleet"]
    MQTT --> Kafka["Kafka 4.0 KRaft\n(Partition Key: device_id)"]
    Kafka --> Anomaly["Stream Anomaly Detector\n(Moving Avg + Clock-Skew Filter)"]
    Anomaly -- "<5s Live Alert" --> TSDB["TimescaleDB (7d Hot)\n-> Grafana + PagerDuty"]
    Kafka -- "All Readings + Offline Bursts" --> Cold["Apache Iceberg on S3\n(5yr Predictive Maintenance)"]
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m1-l4-q1',
              prompt:
                'In the IoT Telemetry case study, a remote truck loses cellular service for 8 hours and reconnects, flushing 2,880 historical temperature readings (including a brief spike 6 hours ago). How should your architecture handle this reconnect burst?',
              options: [
                'Drop all readings older than 5 minutes so they never enter storage',
                'Fire urgent PagerDuty overheat alerts for the 6-hour-old spike while storing everything in Redis',
                'Exclude events older than the alerting watermark from triggering stale live alarms, while still writing the full burst into the cold Iceberg archive for maintenance analytics',
                'Overwrite every device_ts with CURRENT_TIMESTAMP at the gateway',
              ],
              answer: 2,
              explanation:
                'Live alerting needs bounded event-time watermarks so operators are not paged for resolved 6-hour-old events, whereas predictive maintenance needs complete historical telemetry in the cold Iceberg archive. Overwriting `device_ts` destroys physical event timelines.',
              tags: ['system-design-iot', 'streaming-watermarks'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Case Study 4: CDC to Warehouse & Double-Entry Financial Ledger

**Prompt:** *"Architect a banking ledger analytics pipeline from a core OLTP PostgreSQL database. Regulatory audits require exact penny accuracy, immutable history, and point-in-time balance reconstruction."*

- **Key Domain Challenges:**
  - **Zero floating-point error:** Never use \`FLOAT\` or \`DOUBLE PRECISION\` for money — enforce exact \`DECIMAL(18, 4)\` (or integer minor units like cents) end-to-end.
  - **Transactional CDC without OLTP query load:** **Debezium** tails PostgreSQL's Write-Ahead Log (WAL) via logical replication — capturing every \`INSERT\`/\`UPDATE\`/\`DELETE\` in commit order with near-zero impact on OLTP queries (never poll transactional tables with \`SELECT * WHERE updated_at > ...\` which misses hard deletes and locks buffers!).
  - **Double-entry invariant & Iceberg Time Travel:** Every financial journal entry must satisfy \`SUM(debits) - SUM(credits) = 0.00\`. Automated reconciliation gates run on every batch before publishing, and Iceberg snapshots let auditors query exact quarter-end balances \`AS OF TIMESTAMP\`.

\`\`\`mermaid
flowchart LR
    CoreDB["Core Banking Postgres\n(WAL Logical Replication)"] --> Deb["Debezium CDC Connector"]
    Deb --> Kafka["Kafka 4.0 KRaft\n(Exact Commit Order)"]
    Kafka --> Ice["Apache Iceberg Ledger\n(DECIMAL 18,4 + Snapshots)"]
    Ice --> Reconcile{"Automated Audit Gate\nSUM(Debit) - SUM(Credit) = 0?"}
    Reconcile -- "Mismatch!" --> Halt["Block Publish + Page Finance Eng"]
    Reconcile -- "Exact Zero" --> Gold["Gold Regulatory Reports\n+ Time-Travel Audit Views"]
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m1-l4-q2',
              prompt:
                'Why does the Financial Ledger case study capture changes via **Debezium reading PostgreSQL WAL (CDC)** instead of running an hourly `SELECT * FROM ledger WHERE updated_at > last_run` query?',
              options: [
                'PostgreSQL does not support indexes on timestamp columns',
                'WAL-based CDC captures every committed change in exact order (including deletes and multiple intra-hour updates) without imposing heavy analytical scan load on the OLTP database',
                'Debezium automatically converts FLOAT columns into exact DECIMAL math',
                'SQL queries cannot filter by timestamps across timezones',
              ],
              answer: 1,
              explanation:
                'Timestamp polling misses hard deletes, misses intermediate state changes between polls, breaks if clocks skew or rows commit out of timestamp order, and adds read load to production OLTP tables. WAL logical replication streams committed changes reliably with minimal OLTP overhead.',
              tags: ['system-design-cdc', 'financial-ledger'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Interview Curveball Playbook: Defending Your Architecture Under Pressure

The difference between a **Lean Hire** and a **Strong Hire** happens in the final 10 minutes when the interviewer stress-tests your diagram with four predictable curveballs:

| Interviewer Curveball | First Bottleneck to Name | Concrete Senior Engineering Fix |
| :--- | :--- | :--- |
| **"Black Friday spikes traffic 10x tomorrow!"** | Kafka partition count (write MB/s per partition), consumer group max parallelism, and warehouse write/slot concurrency | Pre-expand topic partitions (power-of-2 headroom), enable Spark/Dataflow autoscaling with max worker caps, isolate BI onto a separate Virtual Warehouse / BI Engine, and buffer non-critical analytics behind S3 micro-batches |
| **"Finance needs our cloud bill cut by 50% next quarter."** | Continuous streaming compute + hot uncompacted storage + unpartitioned BI full scans | Relax 5-second streaming SLA to 15-minute micro-batch where business decisions don't change, compact small files to 256 MB ZSTD Parquet, add S3/GCS lifecycle rules to Archive after 90 days, and enforce Athena/BigQuery byte caps + partition filters |
| **"Our primary AWS Region (\`us-east-1\`) just went completely dark!"** | Define **RPO** (max acceptable data loss window) and **RTO** (max recovery time) before proposing multi-region active-active! | Enable S3 Cross-Region Replication (CRR) on immutable Bronze/Iceberg buckets + store Terraform IaC in Git so secondary region compute spins up cleanly within RTO without doubling daily idle compute spend |
| **"A senior stakeholder asks for a 6-month backfill of a brand-new metric."** | OLTP source lock pressure and downstream warehouse concurrency saturation | Replay strictly from immutable **Bronze** on S3/GCS (zero OLTP load!), throttle Airflow \`max_active_runs=2\` on an isolated backfill warehouse/cluster, and publish via Iceberg WAP branching |

### What Interviewers Grade on the System Design Scorecard
1. **Requirements & Math First (25%):** Did you ask clarifying questions and size MB/s, TB/day, and partition counts *before* drawing Kafka or Spark?
2. **Data Model & Correctness (25%):** Did you explicitly state grain, idempotency, schema evolution, late-data watermarks, and PII/GDPR boundaries?
3. **Failure Modes & Operations (25%):** Did you proactively include DLQs, backfill paths, automated data-quality gates, and monitoring alerts without being prompted?
4. **Pragmatic Trade-Offs & FinOps (25%):** Did you defend *why NOT* to use a heavier tool, and show real awareness of cloud cost levers?`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m1-l4-q0',
              prompt:
                'During a system design curveball, the interviewer asks: "How do we cut our streaming analytics platform’s cloud spend in half without losing historical data?" Which combination produces the largest immediate savings?',
              options: [
                'Delete all Bronze backups and turn off automated data-quality tests',
                'Relax unnecessary sub-second streaming SLAs to 15-minute micro-batch where business decisions do not require real-time alerts, compact small files into ZSTD Parquet, enforce partition pruning, and apply 90-day object-storage lifecycle tiering',
                'Switch all Parquet files back to uncompressed CSV',
                'Run active-active multi-cloud mirroring between AWS and GCP',
              ],
              answer: 1,
              explanation:
                'Continuous streaming compute, unpruned full-table scans, and un-tiered hot storage dominate cloud analytics bills. Matching freshness latency to actual business decisions plus columnar compaction and lifecycle rules routinely cuts spend by 50–75% safely.',
              tags: ['system-design-tradeoffs', 'finops'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Handling Interview Curveballs Calmly',
          md: `Interviewers intentionally inject mid-session curveballs: *"What if Black Friday traffic jumps 10x?"* or *"Cut your monthly cloud bill in half."* Never panic or erase your diagram. Point directly to the affected component: **for 10x traffic**, identify the first bottleneck (usually Kafka partition count or warehouse write concurrency) and explain pre-scaling/sharding; **for 50% cost cut**, target the two biggest line items — **hot compute sizing** (relaxing sub-minute SLA to 15-min micro-batch) and **storage tiering** (S3 Intelligent-Tiering/Glacier + compaction).`,
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-ledger-reconcile',
            title: 'Double-Entry Financial Ledger Reconciliation Audit',
            prompt: `In our Financial Ledger case study, every journal entry in \`journal_postings\` must satisfy the double-entry bookkeeping invariant: total \`DEBIT\` postings must equal total \`CREDIT\` postings (\`balance_delta = 0.00\`), AND every journal entry must have at least 2 postings.

In addition to the \`banking\` dataset, setup creates a \`journal_postings(posting_id, journal_entry_id, account_id, entry_type, amount)\` table containing balanced entries alongside a few corrupted entries (unbalanced debit/credit sums or single-sided orphan postings).

Write a PostgreSQL audit query that returns **only the failing journal entries** with columns:
- \`journal_entry_id\`
- \`posting_count\` (\`INT\`)
- \`debit_total\` (\`NUMERIC(14,2)\`, \`0.00\` if none)
- \`credit_total\` (\`NUMERIC(14,2)\`, \`0.00\` if none)
- \`balance_delta\` (\`NUMERIC(14,2)\`, defined as \`debit_total - credit_total\`)

Order by \`journal_entry_id ASC\`.`,
            datasets: ['banking'],
            setup: `CREATE TABLE journal_postings (
  posting_id INT PRIMARY KEY,
  journal_entry_id INT NOT NULL,
  account_id INT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('DEBIT', 'CREDIT')),
  amount NUMERIC(14,2) NOT NULL
);
INSERT INTO journal_postings (posting_id, journal_entry_id, account_id, entry_type, amount) VALUES
  (1, 1001, 1, 'DEBIT',  250.00),
  (2, 1001, 2, 'CREDIT', 250.00),
  (3, 1002, 1, 'DEBIT',  500.00),
  (4, 1002, 3, 'CREDIT', 495.00),
  (5, 1003, 2, 'DEBIT',  100.00),
  (6, 1003, 3, 'CREDIT',  60.00),
  (7, 1003, 4, 'CREDIT',  40.00),
  (8, 1004, 1, 'CREDIT', 120.50),
  (9, 1005, 2, 'DEBIT',    0.00),
  (10, 1006, 3, 'DEBIT', 300.00),
  (11, 1006, 4, 'CREDIT', 310.25);`,
            starter: `-- Audit journal_postings for unbalanced or single-sided entries
SELECT
  journal_entry_id
FROM journal_postings
GROUP BY journal_entry_id;
`,
            hints: [
              'Use conditional aggregation with `COALESCE(SUM(amount) FILTER (WHERE entry_type = \'DEBIT\'), 0.00)` (or `SUM(CASE WHEN entry_type = \'DEBIT\' THEN amount ELSE 0.00 END)`) so missing sides evaluate to `0.00` instead of `NULL`.',
              'Compute `balance_delta` as `debit_total - credit_total` (cast/rounded to `NUMERIC(14,2)`).',
              'Filter failing entries in the `HAVING` clause: `HAVING SUM(CASE WHEN entry_type = \'DEBIT\' THEN amount ELSE -amount END) <> 0 OR COUNT(*) < 2`. Notice entry 1005 has delta `0.00` but only 1 posting — `COUNT(*) < 2` catches it!',
            ],
            solution: `SELECT
  journal_entry_id,
  COUNT(*)::int AS posting_count,
  ROUND(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE 0.00 END), 2) AS debit_total,
  ROUND(SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE 0.00 END), 2) AS credit_total,
  ROUND(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE -amount END), 2) AS balance_delta
FROM journal_postings
GROUP BY journal_entry_id
HAVING
  SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE -amount END) <> 0
  OR COUNT(*) < 2
ORDER BY journal_entry_id ASC;`,
            solutionExplanation:
              'In double-entry accounting, a zero-dollar single-sided posting (`1005`) can sneak past a naive `balance_delta <> 0` check unless you also assert `COUNT(*) >= 2`. Wrapping this exact query as a dbt singular test or Soda check guarantees zero-discrepancy publishes (zero rows returned = PASS).',
            difficulty: 'intermediate',
            tags: ['financial-ledger', 'data-quality', 'sql-conditional-aggregation'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Identifies all unbalanced and single-sided journal entries',
                ordered: true,
                expected: `SELECT
  journal_entry_id,
  COUNT(*)::int AS posting_count,
  ROUND(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE 0.00 END), 2) AS debit_total,
  ROUND(SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE 0.00 END), 2) AS credit_total,
  ROUND(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE -amount END), 2) AS balance_delta
FROM journal_postings
GROUP BY journal_entry_id
HAVING
  SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE -amount END) <> 0
  OR COUNT(*) < 2
ORDER BY journal_entry_id ASC;`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Spending 25 minutes on a generic high-level diagram and leaving zero time for failure modes, partitioning, or observability.',
        'Using `FLOAT`/`DOUBLE` instead of exact `DECIMAL` types in financial or billing pipelines.',
        'Storing raw PII directly inside immutable 7-year fact tables, making GDPR erasure painfully expensive.',
      ],
      troubleshooting: [
        {
          problem: 'You freeze in a system design interview because the prompt is unfamiliar (e.g., "Design Uber surge pricing data pipeline").',
          fix: 'Fall back immediately to the 5-step protocol: clarify sources/consumers/SLOs, compute MB/s & TB/day, draw Ingest → Store → Transform → Serve, and ask which bottleneck the interviewer wants to inspect.',
        },
      ],
      references: [
        {
          title: 'Debezium Architecture — Log-Based Change Data Capture',
          url: 'https://debezium.io/documentation/reference/stable/architecture.html',
          publisher: 'Debezium Community',
        },
        {
          title: 'PostgreSQL Documentation — Logical Replication',
          url: 'https://www.postgresql.org/docs/current/logical-replication.html',
          publisher: 'PostgreSQL Global Development Group',
        },
        {
          title: 'OpenLineage Documentation — Lineage Standard',
          url: 'https://openlineage.io/docs/',
          publisher: 'LF AI & Data / OpenLineage',
        },
      ],
    },
  ],

  /* ================================================================ */
  /* MODULE 1 QUIZ (12 Mixed Questions)                               */
  /* ================================================================ */
  quiz: [
    {
      kind: 'mcq',
      id: 'p9-m1-quiz-q1',
      prompt:
        'A pipeline ingests 20,000 events/sec at 500 bytes/event average. Roughly how much **uncompressed raw data** arrives per day?',
      options: [
        '~86.4 GB/day',
        '~864 GB/day',
        '~8.64 TB/day',
        '~4.32 TB/day',
      ],
      answer: 1,
      explanation:
        '20,000 * 500 bytes = 10,000,000 bytes/sec = 10 MB/sec. Using the shortcut 1 MB/sec ≈ 86.4 GB/day, 10 MB/sec = 864 GB/day raw.',
      tags: ['system-design-capacity'],
    },
    {
      kind: 'mcq',
      id: 'p9-m1-quiz-q2',
      prompt:
        'Which architecture uses **one unified open table format** (such as Apache Iceberg on S3) for both continuous streaming appends and batch analytical transformations, avoiding dual codebases?',
      options: [
        'Legacy Lambda Architecture',
        'Modern Lakehouse Convergence',
        'Three-tier OLTP sharding',
        'Manual SFTP staging',
      ],
      answer: 1,
      explanation:
        'Modern Lakehouse Convergence unifies batch and streaming onto ACID open table formats (Iceberg/Delta), eliminating Lambda\'s dual-codebase maintenance nightmare.',
      tags: ['lambda-kappa-lakehouse'],
    },
    {
      kind: 'truefalse',
      id: 'p9-m1-quiz-q3',
      prompt:
        'Your internal pipeline SLO should be slightly *looser* than your external customer-facing SLA so that engineering teams do not experience alert fatigue.',
      answer: false,
      explanation:
        'False. Your internal SLO must be *stricter* than your external SLA so you detect degradation and fix issues before violating contractual commitments.',
      tags: ['system-design-slo'],
    },
    {
      kind: 'fill',
      id: 'p9-m1-quiz-q4',
      prompt:
        'A pipeline is ___ if executing it multiple times with the exact same logical inputs yields the exact same storage state without duplicates.',
      answers: [['idempotent']],
      explanation:
        'Idempotency (`f(f(x)) = f(x)`) is achieved via atomic partition overwrites, ACID `MERGE INTO` upserts, or Write-Audit-Publish patterns.',
      tags: ['pipeline-idempotency'],
    },
    {
      kind: 'mcq',
      id: 'p9-m1-quiz-q5',
      prompt:
        'In the Write-Audit-Publish (WAP) pattern using Apache Iceberg, when do downstream BI dashboards first see newly loaded rows?',
      options: [
        'As each individual Parquet file finishes writing to S3',
        'Only after automated data quality audits pass on the staging branch/snapshot and the production reference is atomically fast-forwarded',
        'After a manual weekly DBA approval',
        'Before deduplication runs so dashboards show low-latency raw counts',
      ],
      answer: 1,
      explanation:
        'WAP isolates new writes on a staging branch, executes data quality checks, and atomically publishes only upon passing — preventing half-written or corrupt tables from reaching users.',
      tags: ['pipeline-idempotency', 'data-quality'],
    },
    {
      kind: 'mcq',
      id: 'p9-m1-quiz-q6',
      prompt:
        'Why should Kafka partition counts be sized for **peak throughput** rather than daily average throughput?',
      options: [
        'Kafka charges per empty partition',
        'Consumers cannot scale parallelism beyond the topic partition count, and increasing partitions later breaks key-hash ordering for stateful streaming',
        'Average throughput is always higher than peak throughput',
        'Kafka drops messages whenever CPU exceeds 50%',
      ],
      answer: 1,
      explanation:
        'Each partition is consumed by at most one consumer instance per group. Under-partitioning for average load causes unavoidable lag during 3x–5x spikes, and adding partitions later changes `hash(key) % N` routing.',
      tags: ['system-design-capacity', 'kafka-partitioning'],
    },
    {
      kind: 'truefalse',
      id: 'p9-m1-quiz-q7',
      prompt:
        'For a company generating 8 GB/day of order data with a daily 07:00 UTC BI freshness requirement, starting with PostgreSQL/DuckDB + dbt is generally superior to deploying Kafka + Flink + Spark.',
      answer: true,
      explanation:
        'True. Matching architecture complexity to real volume and latency requirements avoids unnecessary cloud spend and operational pager burden.',
      tags: ['system-design-architecture'],
    },
    {
      kind: 'mcq',
      id: 'p9-m1-quiz-q8',
      prompt:
        'How should an e-commerce lakehouse satisfy **GDPR right-to-erasure** without rewriting 5 years of immutable order fact tables on every deletion request?',
      options: [
        'Store email and street address directly inside every order_items row and run weekly full-table Spark rewrites',
        'Isolate PII in a dedicated encrypted PII dimension/vault linked by surrogate key so deleting or crypto-shredding the PII record leaves anonymized analytical facts intact',
        'Disable historical analytics beyond 30 days',
        'Ask customers not to submit deletion requests',
      ],
      answer: 1,
      explanation:
        'Separating PII into an isolated, encrypted lookup table (or per-user encryption key for crypto-shredding) preserves aggregate historical revenue analytics while cleanly satisfying erasure SLAs.',
      tags: ['system-design-ecommerce', 'data-governance'],
    },
    {
      kind: 'fill',
      id: 'p9-m1-quiz-q9',
      prompt:
        'When a single malformed event causes a stream consumer to crash repeatedly at the same offset, routing that record with error metadata to a ___ prevents the entire partition from stalling.',
      answers: [['dead-letter queue', 'dead letter queue', 'dlq']],
      explanation:
        'A Dead-Letter Queue (DLQ) isolates poison pills so healthy traffic keeps flowing while engineers inspect, fix, and replay bad events later.',
      tags: ['failure-modes', 'dlq'],
    },
    {
      kind: 'mcq',
      id: 'p9-m1-quiz-q10',
      prompt:
        'In a 45-minute data system design interview, what is the recommended order of steps?',
      options: [
        'Draw Kafka/Spark immediately -> pick cloud vendor -> ask about scale at minute 40',
        'Clarify requirements -> capacity math -> high-level end-to-end architecture -> deep dive on bottlenecks/failure modes -> observability, security & trade-offs',
        'Write SQL schemas for 30 minutes -> discuss monitoring only if asked',
        'Wait silently for the interviewer to dictate every component',
      ],
      answer: 1,
      explanation:
        'Leading the 5-step protocol ensures every design decision is justified by concrete requirements and capacity math, with dedicated time for deep technical trade-offs.',
      tags: ['system-design-interview'],
    },
    {
      kind: 'truefalse',
      id: 'p9-m1-quiz-q11',
      prompt:
        'In Kappa Architecture, historical backfills are performed by replaying immutable events from the beginning of the log through the same stream processing codebase.',
      answer: true,
      explanation:
        'True. Kappa eliminates the separate batch layer by replaying the log into a fresh output view, though long multi-year replays can be slower than columnar lakehouse scans.',
      tags: ['lambda-kappa-lakehouse'],
    },
    {
      kind: 'mcq',
      id: 'p9-m1-quiz-q12',
      prompt:
        'Why should financial ledger pipelines store monetary values in `DECIMAL(18, 4)` (or integer minor units) rather than `DOUBLE PRECISION`?',
      options: [
        '`DECIMAL` takes half as much CPU as `DOUBLE`',
        'Binary floating-point types cannot represent base-10 decimals like `0.10` exactly, causing penny rounding discrepancies across millions of ledger postings',
        'Parquet does not support floating-point columns',
        'SQL `SUM()` refuses to operate on `DOUBLE` columns',
      ],
      answer: 1,
      explanation:
        'IEEE 754 binary floats introduce small representation errors (`0.1 + 0.2 = 0.30000000000000004`) that accumulate into audit failures. Exact fixed-point `DECIMAL` or integer cents guarantee zero rounding drift.',
      tags: ['financial-ledger', 'data-quality'],
    },
  ],

  /* ================================================================ */
  /* MODULE 1 ASSIGNMENT                                              */
  /* ================================================================ */
  assignment: {
    title: 'ShopStream Black Friday 5x Surge Architecture & Capacity Sizer',
    md: `### Scenario
ShopStream is preparing for Black Friday, where clickstream and order traffic surges **5x above baseline**.

1. **Written Architecture Brief (in your study notes):** Draft a 1-page RFC covering:
   - Functional & non-functional requirements (separate <60s fraud/inventory alerts from 06:00 UTC finance reporting).
   - A Mermaid diagram showing Kafka KRaft, stream watermarking, DLQ, Iceberg Bronze/Silver/Gold, and ClickHouse hot path.
   - Your rollback and backfill plan if a downstream dbt model ships a bug mid-Friday.
2. **Automated Capacity & Cost Sizer (graded below):** Implement \`size_black_friday_platform(spec)\` in Python to size partitions, compressed storage, monthly S3 cost (with hot/cold lifecycle split), and alert when current cluster partitions are under-provisioned for peak surge.`,
    exercise: {
      id: 'p9-assign-m1-architecture-sizer',
      title: 'Black Friday Capacity, Cost & Bottleneck Sizer',
      prompt: `Implement \`size_black_friday_platform(spec)\` where \`spec\` is a dictionary containing:
- \`baseline_eps\`: baseline events per second (float)
- \`peak_multiplier\`: Black Friday surge factor (float)
- \`avg_bytes\`: average event size in bytes (int)
- \`compression_ratio\`: Parquet compression factor (float)
- \`current_kafka_partitions\`: currently provisioned Kafka partitions (int)
- \`max_mb_per_partition\`: safe peak MB/s per partition (float)
- \`hot_days\`: days stored in S3 Standard at \`$23.0 / TB / month\` (int)
- \`cold_days\`: additional days stored in Glacier Instant Retrieval at \`$4.0 / TB / month\` (int)

Return a dictionary with:
- \`peak_mb_per_sec\`: \`round((baseline_eps * peak_multiplier * avg_bytes) / 1_000_000, 4)\`
- \`compressed_tb_per_day\`: \`round((((baseline_eps * avg_bytes) / 1_000_000) * 86_400 / 1_000_000) / compression_ratio, 4)\`
- \`required_partitions\`: smallest power of 2 (min 1) \`>= math.ceil(peak_mb_per_sec / max_mb_per_partition)\`
- \`partition_bottleneck\`: \`True\` if \`current_kafka_partitions < required_partitions\` else \`False\`
- \`steady_state_monthly_storage_usd\`: \`round(hot_tb * 23.0 + cold_tb * 4.0, 2)\` where \`hot_tb = unrounded_compressed_tb_per_day * hot_days\` and \`cold_tb = unrounded_compressed_tb_per_day * cold_days\``,
      starter: `import math

def size_black_friday_platform(spec: dict) -> dict:
    # TODO: compute peak throughput, daily compressed TB, required power-of-2 partitions, bottleneck flag, and tiered S3 monthly cost
    return {}
`,
      hints: [
        'Compute unrounded `avg_mb_s = (spec["baseline_eps"] * spec["avg_bytes"]) / 1_000_000` and `peak_mb_s = avg_mb_s * spec["peak_multiplier"]`.',
        'Unrounded `comp_tb_day = (avg_mb_s * 86_400 / 1_000_000) / spec["compression_ratio"]`. Multiply by `hot_days` and `cold_days` BEFORE multiplying by `$23.0` and `$4.0`.',
        'Compute `min_p = max(1, math.ceil(peak_mb_s / spec["max_mb_per_partition"]))`, double `req = 1` until `req >= min_p`, and set `partition_bottleneck = spec["current_kafka_partitions"] < req`.',
      ],
      solution: `import math

def size_black_friday_platform(spec: dict) -> dict:
    avg_mb_s = (spec["baseline_eps"] * spec["avg_bytes"]) / 1_000_000
    peak_mb_s = avg_mb_s * spec["peak_multiplier"]
    comp_tb_day = ((avg_mb_s * 86_400) / 1_000_000) / spec["compression_ratio"]

    min_p = max(1, math.ceil(peak_mb_s / spec["max_mb_per_partition"]))
    required_partitions = 1
    while required_partitions < min_p:
        required_partitions *= 2

    hot_tb = comp_tb_day * spec["hot_days"]
    cold_tb = comp_tb_day * spec["cold_days"]
    monthly_cost = hot_tb * 23.0 + cold_tb * 4.0

    return {
        "peak_mb_per_sec": round(peak_mb_s, 4),
        "compressed_tb_per_day": round(comp_tb_day, 4),
        "required_partitions": required_partitions,
        "partition_bottleneck": spec["current_kafka_partitions"] < required_partitions,
        "steady_state_monthly_storage_usd": round(monthly_cost, 2),
    }
`,
      solutionExplanation:
        'Combining throughput sizing with tiered storage FinOps math immediately shows both whether Kafka will choke during the 5x peak (`partition_bottleneck`) and how much lifecycle tiering saves over storing all 5 years in hot storage.',
      difficulty: 'intermediate',
      tags: ['system-design-capacity', 'finops', 'kafka-partitioning'],
      kind: 'python',
      tests: [
        {
          name: 'Detects Black Friday partition bottleneck and calculates tiered storage cost',
          code: `spec = {
    "baseline_eps": 50_000,
    "peak_multiplier": 5.0,
    "avg_bytes": 500,
    "compression_ratio": 4.0,
    "current_kafka_partitions": 16,
    "max_mb_per_partition": 5.0,
    "hot_days": 90,
    "cold_days": 365 * 4,
}
res = size_black_friday_platform(spec)
assert res["peak_mb_per_sec"] == 125.0, f"Got {res['peak_mb_per_sec']}"
assert res["compressed_tb_per_day"] == 0.54, f"Got {res['compressed_tb_per_day']}"
assert res["required_partitions"] == 32, f"125/5 = 25 -> 32 partitions, got {res['required_partitions']}"
assert res["partition_bottleneck"] is True
# hot = 0.54 * 90 = 48.6 TB * 23 = 1117.8; cold = 0.54 * 1460 = 788.4 TB * 4 = 3153.6; total = 4271.4
assert res["steady_state_monthly_storage_usd"] == 4271.4, f"Got {res['steady_state_monthly_storage_usd']}"`,
        },
        {
          name: 'Adequately provisioned cluster reports no bottleneck',
          code: `spec = {
    "baseline_eps": 10_000,
    "peak_multiplier": 3.0,
    "avg_bytes": 400,
    "compression_ratio": 4.0,
    "current_kafka_partitions": 8,
    "max_mb_per_partition": 5.0,
    "hot_days": 30,
    "cold_days": 335,
}
res = size_black_friday_platform(spec)
assert res["peak_mb_per_sec"] == 12.0
assert res["required_partitions"] == 4
assert res["partition_bottleneck"] is False`,
        },
      ],
    },
  },
};
