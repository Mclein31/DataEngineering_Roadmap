import type { Module } from '../../types';
import { m4L4MlGenaiData } from './m4-l4-ml-genai-data';
import { m4L5CaseStudiesAdrs } from './m4-l5-case-studies-adrs';

export const m4ProductionDesign: Module = {
  id: 'p8-m4-production-design',
  title: 'Production Design: Scalability, Reliability & Cost',
  summary:
    'Design resilient, cost-efficient data platforms: capacity math, Lambda/Kappa/Lakehouse architecture patterns, data SLIs/SLOs/error budgets, idempotent backfills, DR (RPO/RTO), multi-tenancy, FinOps, and production design reviews.',
  objectives: [
    'Perform back-of-the-envelope capacity math (throughput, storage, partitions) and select cleanly between Lambda, Kappa, and Lakehouse Convergence architectures.',
    'Define quantitative data SLIs, SLOs, SLAs, and error budgets to balance feature delivery against pipeline reliability.',
    'Engineer mathematically idempotent SQL/lakehouse pipelines, safe historical backfills, RPO/RTO disaster recovery plans, and noisy-neighbor-resistant multi-tenant platforms.',
    'Quantify and cut cloud data platform spend via storage tiering, file sizing, partition pruning, VPC Gateway Endpoints, compute right-sizing, and a rigorous Production Design Review Checklist.',
  ],
  lessons: [
    {
      id: 'p8-m4-l1-patterns-capacity-slos',
      title: 'Distributed Architecture Patterns, Capacity Math & Data SLIs / SLOs / Error Budgets',
      summary:
        'Size distributed data systems quantitatively, compare Lambda vs. Kappa vs. Lakehouse Convergence, and manage pipeline reliability through measurable SLOs and error budgets.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Calculate peak network throughput (MB/s), annual raw vs. compressed storage (TB/yr), and Kafka partition counts from product traffic numbers.',
        'Evaluate Lambda, Kappa, and Modern Lakehouse Convergence architectures based on latency SLA, replayability, and engineering maintenance cost.',
        'Differentiate SLIs, SLOs, SLAs, and Error Budgets for data freshness, completeness, and pipeline availability.',
        'Apply resilience patterns — backpressure, circuit breakers, bulkhead isolation, and Dead Letter Queues — to contain cascading failures.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Architecture Reviews Start With Numbers, Not Logos

In a design review at **Northstar Commerce**, an engineer opens a slide deck with 11 logos: Kafka, Flink, Spark, Airflow, Snowflake, Redis, Cassandra, Elasticsearch, Debezium, Trino, and ClickHouse. The Staff Engineer asks two questions: *"What is our peak ingestion rate in MB/s, and what is our freshness SLO?"* Nobody knows. After doing 90 seconds of arithmetic, the team realizes total volume is 4 GB/day with a 1-hour freshness SLO — meaning **PostgreSQL + dbt + DuckDB/Iceberg** solves the problem at 5% of the cost and operational headcount!

Production system design begins with **requirements + capacity math**, followed by choosing the **simplest architecture** that satisfies those numbers with headroom.

### A 4-Step System Sizing Framework (Memorize These Anchors)

Always size distributed pipelines in four quick steps using clean decimal SI anchors:
- \`86,400\` seconds/day (\`~10^5\` seconds/day for quick mental math); \`31,536,000\` seconds/year (\`365 × 86,400\`).
- Typical JSON event size: **500 bytes – 2 KB**; Parquet + \`zstd\` compression ratio on event logs: **4x – 6x** (raw JSON → compressed Parquet).
- Single Kafka partition sustained consumer budget: **5–10 MB/s** conservative per consumer thread (add 2x–5x peak spike headroom!).

1. **Step 1 — Bandwidth (Avg & Peak MB/s):** \`events/sec × bytes/event\`, multiplied by peak traffic spike factor (\`2x–5x\`).
2. **Step 2 — Storage (Lakehouse + Kafka Replication):** Daily raw bytes × 365 ÷ compression ratio for Iceberg/Delta; plus **Kafka broker storage = \`daily_raw × retention_days × 3\`** (Replication Factor = 3 unless Tiered Storage offloads cold segments!).
3. **Step 3 — Partition & Parallelism Count:** \`ceil(peak_MB_per_sec / per_partition_budget)\`, rounded to a clean multiple of consumer workers (e.g., 16, 32, 48).
4. **Step 4 — Compute Engine Match:** Single-node DuckDB/Polars (< 100 GB/job) vs. Spark/Trino/Snowflake (> 100 GB or multi-TB joins).

**Worked Example A — Northstar Clickstream Engine (Distributed Scale):**
- Traffic: **100,000 events/sec** average, **3x Black Friday peak**, average payload **500 bytes** raw JSON.
- Average ingestion bandwidth: \`100,000 × 500 B = 50,000,000 B/s = 50 MB/s\`.
- Peak ingestion bandwidth: \`50 MB/s × 3 = 150 MB/s\`.
- Raw daily storage: \`50 MB/s × 86,400 s = 4.32 TB/day\` → **1.58 PB/year** raw!
- Kafka local NVMe (7-day retention, \`RF = 3\`): \`4.32 TB × 7 × 3 = 90.72 TB\` — which is why Northstar enables Kafka Tiered Storage after 24 hours!
- Compressed Parquet (\`5x\` ratio): \`4.32 TB / 5 = 864 GB/day\` → **315.36 TB/year** on S3.
- Kafka partitions: At \`5 MB/s\` consumer budget per partition for \`150 MB/s\` peak → \`ceil(150 / 5) = 30\` → round cleanly to **32 partitions**!

**Worked Example B — Small-Data Sanity Check (When NOT to Over-Engineer):**
Suppose Northstar’s B2B wholesale portal processes **200 orders/minute** (~3.3 events/sec at 1 KB each = **3.3 KB/s**, or **288 MB/day** = **105 GB/year** raw). Spinning up Kafka + Flink + Spark for 288 MB/day wastes $40,000/year in cloud bills and engineering maintenance — **PostgreSQL + Debezium/Airflow + DuckDB/dbt** processes the entire day’s data in **under 4 seconds** on a single node!

---

## Distributed Architecture Patterns: Lambda vs. Kappa vs. Lakehouse Convergence

\`\`\`mermaid
flowchart TD
    subgraph Lambda["Lambda Architecture (Legacy — 2 Codebases)"]
        LSrc["Event Stream"] --> LSpeed["Speed Layer (Flink/Storm)"] --> LServe["Serving Merge Layer"]
        LSrc --> LBatch["Batch Layer (Nightly Spark)"] --> LServe
    end
    subgraph Kappa["Kappa Architecture (Stream-Only — 1 Codebase)"]
        KSrc["Long-Retention Kafka / Tiered Storage"] --> KStream["Single Stream Engine (Flink/Spark)"] --> KServe["Serving Store"]
    end
    subgraph LH["Lakehouse Convergence (Unified Storage — 1 Codebase)"]
        LHSrc["Kafka + CDC"] --> LHEngine["Unified Engine (Spark / Flink / dbt)"] --> LHIce["Apache Iceberg / Delta (Bronze -> Silver -> Gold)"]
        LHIce --> LHBI["Trino / DuckDB / Snowflake / ClickHouse"]
    end
\`\`\`

| Pattern | Codebases | Strengths | Fatal Flaw / When NOT to Use |
|---|---|---|---|
| **Lambda** | **2** (Stream + Batch) | Historically bridged immature stream engines with exact nightly batch corrections | Maintaining identical business logic in two engines causes permanent metric drift ("why does the live dashboard disagree with finance?"). Largely obsolete today. |
| **Kappa** | **1** (Stream) | Single code path; historical backfills replay Kafka Tiered Storage from offset 0 | Replaying 3 years of raw events through stateful stream operators is slow and expensive for heavy ad-hoc multi-table joins. |
| **Lakehouse Convergence** | **1** (Unified SQL / DataFrame) | Streams continuously append to Bronze/Silver Iceberg/Delta tables; incremental batch SQL/Spark refines Gold; optional fast-path store (ClickHouse/Redis) ONLY for sub-second dashboards | Overkill for pure sub-100ms operational microservices that belong in an OLTP database or dedicated stream-to-cache service. |

**Real-World Story — Why Northstar Retired Lambda:** In 2023, Northstar’s Speed Layer (Flink) bucketed daily orders by **UTC** while the Batch Layer (nightly Spark) used **America/New_York** and applied a slightly different refund filter — causing a permanent **1.8% revenue discrepancy** between live ops dashboards and Finance’s close report. Consolidating onto **Lakehouse Convergence** (Kafka → Spark 4 → Iceberg Bronze/Silver → unified SQL Gold) eliminated the second codebase completely.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Always Apply Peak Multipliers and Replication Factor to Capacity Math',
          md: 'Two classic capacity misses happen in production reviews: (1) sizing Kafka partitions for **average** traffic instead of **peak** Black Friday/marketing-drop spikes (3x–5x), causing multi-hour consumer lag right when business needs live visibility; and (2) forgetting Kafka `replication.factor = 3`, which triples broker disk and cross-AZ replication bandwidth compared to raw event volume.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m4-l1-q1',
              prompt:
                'Why have most modern data engineering teams retired the classic Lambda Architecture in favor of Lakehouse Convergence or Kappa?',
              options: [
                'Object storage no longer supports Parquet files.',
                'Maintaining duplicate business logic across separate batch and streaming codebases causes metric discrepancies and doubles engineering maintenance cost.',
                'Spark 4 removed batch processing completely.',
                'Lambda Architecture cannot handle more than 100 events/sec.',
              ],
              answer: 1,
              explanation:
                'Lambda’s fatal flaw is maintaining two separate codebases (Speed + Batch) implementing the same business metrics, leading to subtle discrepancies and high maintenance overhead.',
              tags: ['architecture-patterns', 'lambda-kappa'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Reliability Engineering: SLIs, SLOs, SLAs & Error Budgets

*"The pipeline must never fail"* is not an engineering specification — 100% uptime is both mathematically impossible and infinitely expensive. Borrowing from Google Site Reliability Engineering (SRE), mature data teams quantify reliability with four constructs:

1. **SLI (Service Level Indicator):** A real-time quantitative measurement of data health:
   - *Freshness SLI:* \`COUNT(*) FILTER (WHERE published_lag_min <= 15) * 1.0 / COUNT(*)\` across hourly \`gold.orders\` runs.
   - *Completeness SLI:* \`COUNT(*) FILTER (WHERE ABS(lake_rev - stripe_rev) / stripe_rev < 0.001) * 1.0 / COUNT(*)\`.
   - *Validity SLI:* \`valid_events * 1.0 / (valid_events + dlq_events)\` passing schema & contract checks.
   - *Availability SLI:* Percentage of scheduled warehouse/API query windows responding without 5xx failures.
2. **SLO (Service Level Objective):** Internal engineering target for an SLI over a rolling window (e.g., **99.5% of 720 hourly runs over 30 days** must meet the 15-minute freshness target).
3. **SLA (Service Level Agreement):** External contractual promise (typically looser than the SLO, e.g., **99.0%**) with explicit business or financial consequences if breached.
4. **Error Budget:** \`100% - SLO\`. For a **99.5% monthly SLO** across 30 days (\`43,200 minutes\`):
   - Total error budget = \`0.5% × 43,200 = 216 minutes\` (or \`0.5% × 720 = 3.6\` late hourly runs!).
   - **How teams use it:** While error budget remains (> 0), ship new features and schema migrations normally. If a buggy deploy burns 100% of the monthly error budget, **freeze non-critical feature releases** and dedicate sprint capacity exclusively to reliability hardening, tests, and observability!
   - **Worked Error-Budget Governance Policy:**
     - **0% – 50% burned:** Normal feature shipping velocity.
     - **50% – 80% burned:** Require extra reviewer sign-off on schema/infra PRs; prioritize flaky test cleanup.
     - **>= 100% burned (Exhausted):** Automatic freeze on non-bugfix deployments + mandatory blameless postmortem identifying concrete engineering prevention items (e.g., adding a WAP schema gate or bulkhead queue) before resuming normal releases.
   - **Multi-Window Burn-Rate Alerting:** Instead of paging on-call for one transient 2-minute retry, page immediately when **both** a 1-hour and 5-minute window show the pipeline burning error budget at **> 14.4x** normal pace (which would exhaust a 30-day budget in ~2 days!).

### The Cost of Every Extra "Nine"

| Target SLO | Allowed Bad Time / Month (30d) | Allowed Misses / 720 Hourly Runs | Typical Infrastructure Cost & Effort |
|---|---|---|---|
| **99.0% (Two 9s)** | 7.2 hours | 7.2 runs | Single-region batch + automated retries (ideal for internal weekly/daily BI) |
| **99.5%** | 3.6 hours | 3.6 runs | Monitored Airflow/Spark + on-call runbooks + WAP gates |
| **99.9% (Three 9s)** | 43.2 minutes | 0.72 runs | Automated circuit breakers, multi-AZ Kafka/DB, strict bulkhead isolation |
| **99.99% (Four 9s)** | **4.32 minutes** | **0.07 runs** | Active-active multi-region failover + 24/7 follow-the-sun SREs (2x–5x infra cost; reserve for payments/fraud, NOT internal BI!) |

### Resilience Patterns That Protect Your Error Budget (2 AM Failure Containment)

- **Backpressure:** When a flash sale spikes Kafka ingress 10x, Spark’s \`maxOffsetsPerTrigger = 500000\` caps micro-batch size so executors process steady chunks smoothly instead of crashing with OOMs across all partitions.
- **Circuit Breakers:** At 02:00 UTC, an upstream vendor API returns empty \`[]\` payloads due to an expired token. Instead of overwriting \`gold.ad_spend\` with zero rows, a pre-publish assertion trips the circuit breaker, preserves yesterday’s healthy snapshot, and pages the owner.
- **Bulkhead Isolation:** Finance’s Tier-0 hourly revenue DAG runs on its own dedicated warehouse/Airflow queue separate from Marketing’s exploratory Spark notebooks so a runaway cross-join never starves Finance’s SLO.
- **Dead Letter Queues (DLQ) & Graceful Degradation:** Route malformed JSON payloads to \`orders.dlq\` (alerting if DLQ rate > 0.1%) so one poisoned record never halts 999,999 valid orders!`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Alert Fatigue Kills On-Call Response — Alert on Burn Rate, Not Individual Retries',
          md: 'Paging Slack or PagerDuty on every single Airflow task retry teaches engineers to mute alerts. Configure Airflow retries (`retries=2, retry_delay=2m`) silently for transient blips, and reserve urgent pages strictly for **SLO-threatening burn rates** or **Circuit Breaker / WAP gate blocks**.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m4-l1-q2',
              prompt:
                'A Tier-1 hourly pipeline has a 30-day freshness **SLO of 99.5%** (out of 720 hourly runs) and an external customer **SLA of 99.0%**. In a 30-day month, 5 hourly runs miss the freshness target. What is the status?',
              options: [
                'Both SLO and SLA are comfortably met.',
                'The internal **SLO error budget is exhausted** (allowed: 3.6 runs, actual: 5), triggering a reliability focus — while the external **SLA is still met** (allowed: 7.2 runs).',
                'The external SLA is breached, but the internal SLO is still met.',
                'Error budgets only apply to web servers, not data pipelines.',
              ],
              answer: 1,
              explanation:
                '5 failed runs out of 720 gives an SLI of `715/720 = 99.31%`. That breaches the stricter internal 99.5% SLO (giving the team an early warning to halt risky changes and fix reliability) BEFORE breaching the contractual 99.0% SLA!',
              tags: ['slo-error-budget', 'reliability'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p8-m4-l1-ex1',
            title: 'Distributed System Capacity Math & Data SLO Error Budget Engine',
            difficulty: 'advanced',
            tags: ['capacity-math', 'slo-error-budget', 'kafka-partitioning'],
            prompt: `Implement two production planning and reliability functions in Python:

1. \`estimate_platform_capacity(avg_events_per_sec: float, peak_multiplier: float, avg_event_bytes: int, compression_ratio: float, mb_per_sec_per_partition: float = 5.0) -> dict\`:
   Use decimal SI megabytes/terabytes (\`1 MB = 1_000_000 bytes\`, \`1 TB = 1_000_000_000_000 bytes\`, \`86_400 s/day\`, \`365 days/year\`):
   - \`"avg_mb_per_sec"\`: float rounded to 2 decimals
   - \`"peak_mb_per_sec"\`: float rounded to 2 decimals
   - \`"raw_tb_per_year"\`: float rounded to 2 decimals
   - \`"compressed_tb_per_year"\`: float (\`raw_tb_per_year_exact / compression_ratio\`) rounded to 2 decimals
   - \`"recommended_partitions"\`: int — \`math.ceil(peak_mb_per_sec / mb_per_sec_per_partition)\` rounded UP to the next multiple of \`4\` (minimum \`4\`) for clean consumer-group scaling!

2. \`evaluate_freshness_slo(runs_path: str, freshness_limit_min: float, slo_target: float = 0.99) -> dict\`:
   Read \`data/hourly_pipeline_runs.json\` (list of \`{"run_id": str, "status": "success"|"failed", "freshness_lag_min": float}\`):
   - A run is **good** ONLY IF \`status == "success"\` **AND** \`freshness_lag_min <= freshness_limit_min\`.
   - \`sli = good_runs / total_runs\` (0.0 if empty).
   - \`allowed_bad_runs = total_runs * (1.0 - slo_target)\`.
   - \`actual_bad_runs = total_runs - good_runs\`.
   - \`error_budget_consumed_pct = round((actual_bad_runs / allowed_bad_runs) * 100.0, 2)\` if \`allowed_bad_runs > 0\` else \`0.0\`.
   - Classify \`budget_status\` using that 2-decimal rounded \`error_budget_consumed_pct\` (avoiding IEEE 754 float drift such as \`1.0 - 0.98 = 0.020000000000000018\`):
     - \`"exhausted"\` if \`error_budget_consumed_pct >= 100.0\`
     - \`"warning"\` if \`error_budget_consumed_pct >= 75.0\`
     - \`"healthy"\` otherwise.
   - Return: \`{"total_runs": int, "good_runs": int, "actual_bad_runs": int, "sli_pct": round(sli * 100, 2), "error_budget_consumed_pct": error_budget_consumed_pct, "budget_status": str}\`.`,
            files: {
              'data/hourly_pipeline_runs.json': JSON.stringify(
                Array.from({ length: 200 }, (_, i) => {
                  if (i === 40) return { run_id: `r-${i}`, status: 'failed', freshness_lag_min: 0.0 };
                  if (i === 115) return { run_id: `r-${i}`, status: 'success', freshness_lag_min: 22.5 };
                  if (i === 160) return { run_id: `r-${i}`, status: 'success', freshness_lag_min: 19.0 };
                  return { run_id: `r-${i}`, status: 'success', freshness_lag_min: 8.5 };
                }),
                null,
                2
              ),
            },
            starter: `import json
import math


def estimate_platform_capacity(
    avg_events_per_sec: float,
    peak_multiplier: float,
    avg_event_bytes: int,
    compression_ratio: float,
    mb_per_sec_per_partition: float = 5.0,
) -> dict:
    # TODO: compute throughput, annual storage, and recommended Kafka partitions
    raise NotImplementedError


def evaluate_freshness_slo(
    runs_path: str, freshness_limit_min: float, slo_target: float = 0.99
) -> dict:
    # TODO: evaluate data freshness SLI and error budget consumption
    raise NotImplementedError
`,
            hints: [
              'Compute `avg_bytes_per_sec = avg_events_per_sec * avg_event_bytes`, then `avg_mb = avg_bytes_per_sec / 1_000_000` and `raw_tb_yr = (avg_bytes_per_sec * 86_400 * 365) / 1_000_000_000_000`.',
              'To round a positive integer `raw_p` up to the next multiple of 4 (minimum 4): `max(4, ((raw_p + 3) // 4) * 4)`.',
              'In `evaluate_freshness_slo`, a run is good only when `r["status"] == "success" and r["freshness_lag_min"] <= freshness_limit_min`. Round `consumed_pct = round(..., 2)` before checking `>= 100.0` / `>= 75.0` so IEEE 754 drift (`1.0 - 0.98 = 0.020000000000000018`) does not turn `75.0%` into `74.99999999999993%`.',
            ],
            solution: `import json
import math


def estimate_platform_capacity(
    avg_events_per_sec: float,
    peak_multiplier: float,
    avg_event_bytes: int,
    compression_ratio: float,
    mb_per_sec_per_partition: float = 5.0,
) -> dict:
    avg_bytes_s = avg_events_per_sec * avg_event_bytes
    avg_mb_s = avg_bytes_s / 1_000_000.0
    peak_mb_s = avg_mb_s * peak_multiplier
    raw_tb_yr = (avg_bytes_s * 86_400 * 365) / 1_000_000_000_000.0
    comp_tb_yr = raw_tb_yr / compression_ratio

    raw_parts = math.ceil(peak_mb_s / mb_per_sec_per_partition)
    rec_parts = max(4, ((raw_parts + 3) // 4) * 4)

    return {
        "avg_mb_per_sec": round(avg_mb_s, 2),
        "peak_mb_per_sec": round(peak_mb_s, 2),
        "raw_tb_per_year": round(raw_tb_yr, 2),
        "compressed_tb_per_year": round(comp_tb_yr, 2),
        "recommended_partitions": rec_parts,
    }


def evaluate_freshness_slo(
    runs_path: str, freshness_limit_min: float, slo_target: float = 0.99
) -> dict:
    with open(runs_path, "r", encoding="utf-8") as f:
        runs = json.load(f)

    total = len(runs)
    good = sum(
        1
        for r in runs
        if r["status"] == "success" and float(r["freshness_lag_min"]) <= freshness_limit_min
    )
    bad = total - good
    sli = (good / total) if total > 0 else 0.0
    allowed_bad = total * (1.0 - slo_target)
    consumed_pct = round(((bad / allowed_bad) * 100.0), 2) if allowed_bad > 0 else 0.0

    if consumed_pct >= 100.0:
        status = "exhausted"
    elif consumed_pct >= 75.0:
        status = "warning"
    else:
        status = "healthy"

    return {
        "total_runs": total,
        "good_runs": good,
        "actual_bad_runs": bad,
        "sli_pct": round(sli * 100.0, 2),
        "error_budget_consumed_pct": consumed_pct,
        "budget_status": status,
    }
`,
            solutionExplanation: `At 100,000 events/s × 500 bytes (3x peak, 5x Parquet zstd compression), Northstar needs **32 partitions** for peak throughput and **315.36 TB/year** of compressed lakehouse storage (saving >1.26 PB/yr vs. raw JSON!). On the reliability side, at a 99.0% SLO over 200 runs (2 allowed misses), 3 bad runs (1 hard failure + 2 freshness breaches) consume **150% of the error budget** (\`exhausted\`), whereas a looser 98.0% SLO (4 allowed misses) lands at **75%** (\`warning\`).`,
            tests: [
              {
                name: 'computes capacity math and partition recommendations accurately',
                code: `c = estimate_platform_capacity(100_000, 3.0, 500, 5.0, 5.0)
assert c["avg_mb_per_sec"] == 50.0, f"Got {c}"
assert c["peak_mb_per_sec"] == 150.0
assert c["raw_tb_per_year"] == 1576.8
assert c["compressed_tb_per_year"] == 315.36
assert c["recommended_partitions"] == 32, f"30 rounded up to multiple of 4 is 32, got {c['recommended_partitions']}"

tiny = estimate_platform_capacity(100, 2.0, 200, 4.0, 5.0)
assert tiny["recommended_partitions"] == 4, "Minimum recommended partitions must be 4"`,
              },
              {
                name: 'evaluates freshness SLI and error budget consumption accurately',
                code: `res99 = evaluate_freshness_slo("data/hourly_pipeline_runs.json", 15.0, 0.99)
assert res99 == {
    "total_runs": 200,
    "good_runs": 197,
    "actual_bad_runs": 3,
    "sli_pct": 98.5,
    "error_budget_consumed_pct": 150.0,
    "budget_status": "exhausted",
}, f"Unexpected 99% SLO result: {res99}"

res98 = evaluate_freshness_slo("data/hourly_pipeline_runs.json", 15.0, 0.98)
assert res98["error_budget_consumed_pct"] == 75.0 and res98["budget_status"] == "warning"

res95 = evaluate_freshness_slo("data/hourly_pipeline_runs.json", 15.0, 0.95)
assert res95["error_budget_consumed_pct"] == 30.0 and res95["budget_status"] == "healthy"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Using average traffic instead of peak traffic (2x–5x spikes) when sizing Kafka partitions and consumer groups, causing huge consumer lag during launches or Black Friday.',
        'Setting a 99.99% SLO ("four nines") on an internal analytics dashboard that nobody reads until 9 AM Monday, burning millions on active-active infrastructure.',
        'Alerting on-call engineers on every transient single-task retry instead of error-budget burn rates and SLO-impacting freshness lag.',
      ],
      troubleshooting: [
        {
          problem: 'A single data team’s ad-hoc ML feature backfill causes Finance’s hourly SLA dashboard to miss its freshness SLO.',
          fix: 'Enforce bulkhead isolation: separate compute pools/warehouses and Airflow task queues by priority tier (Tier-0 production SLA vs. Tier-2 backfill/ad-hoc).',
        },
      ],
      references: [
        {
          title: 'Google SRE Book — Service Level Objectives & Error Budgets',
          url: 'https://sre.google/sre-book/service-level-objectives/',
          publisher: 'Google SRE',
        },
        {
          title: 'Google SRE Workbook — Alerting on SLOs & Burn Rates',
          url: 'https://sre.google/workbook/alerting-on-slos/',
          publisher: 'Google SRE',
        },
      ],
    },
    {
      id: 'p8-m4-l2-idempotency-backfills-dr-multitenant',
      title: 'Idempotency, Backfills, Disaster Recovery & Multi-Tenant Design',
      summary:
        'Build pipelines that safely survive retries and 90-day historical backfills, plan concrete RPO/RTO disaster recovery, and architect multi-tenant platforms without noisy neighbors.',
      minutes: 50,
      tier: 'browser',
      objectives: [
        'Implement idempotent data loads using atomic partition overwrites and PostgreSQL (15+) `MERGE INTO` / `INSERT ... ON CONFLICT DO UPDATE` with deterministic deduplication.',
        'Parameterize pipelines by logical execution window (eliminating `NOW()` bugs), isolate backfill compute, and apply Write-Audit-Publish (WAP) safety.',
        'Define concrete Recovery Point Objective (RPO) and Recovery Time Objective (RTO) targets and architect cross-region lakehouse DR.',
        'Compare Silo, Pool, and Bridge multi-tenant data architectures across tenant isolation, cost, and operational overhead.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## The Idempotency Law: \`f(f(x)) = f(x)\`

On Black Friday at **Northstar Commerce**, a downstream network timeout caused Airflow to automatically retry \`load_daily_orders\` twice. Because the SQL task simply executed \`INSERT INTO fct_daily_revenue SELECT ... FROM stg_orders\`, **Northstar’s CEO dashboard suddenly reported 3x revenue ($12.6M instead of $4.2M)**!

In distributed systems, **everything retries**: Airflow retries failed tasks, Spark re-executes failed executors, Kafka redelivers uncommitted messages, and engineers re-run last Tuesday’s DAG after fixing a bug. **Idempotency** guarantees that executing a pipeline for logical window \`2026-11-20\` once, twice, or ten times leaves the target table in the **exact same final state**.

### Three Production Idempotency Patterns (Bad vs. Good)

#### 1. Atomic Partition Overwrite (Best for Immutable Daily/Hourly Lakehouse Partitions)
- **BAD (Non-atomic gap + crash corruption):** Running \`DELETE FROM fct_orders WHERE order_date = $1;\` followed by a separate \`INSERT INTO fct_orders ...\` outside a transaction. Readers querying between statements see **0 rows**, and if the \`INSERT\` crashes halfway, the day’s revenue disappears!
- **GOOD (Atomic swap):** Use **Apache Iceberg dynamic partition overwrite** (\`INSERT OVERWRITE\`) or wrap PostgreSQL inside a single ACID transaction (\`BEGIN; DELETE ... WHERE order_date = $1; INSERT ...; COMMIT;\`) so readers transition atomically from old partition → new partition.

#### 2. Deduplicated ACID Upsert (\`ON CONFLICT\` / PostgreSQL 15+ \`MERGE INTO\`)
When upserting mutable orders or CDC batches, raw staging data frequently contains duplicate deliveries for the same \`order_id\` *and* out-of-order replays:

\`\`\`sql
-- GOOD: Deduplicate intra-batch duplicates first AND guard against stale overwrites!
WITH deduped AS (
  SELECT DISTINCT ON (order_id)
    order_id, customer_id, status, amount, updated_at
  FROM stg_order_events
  WHERE batch_date = $1
  ORDER BY order_id, updated_at DESC
)
MERGE INTO fct_orders AS tgt
USING deduped AS src
ON tgt.order_id = src.order_id
WHEN MATCHED AND src.updated_at >= tgt.updated_at THEN
  UPDATE SET status = src.status, amount = src.amount, updated_at = src.updated_at
WHEN NOT MATCHED THEN
  INSERT (order_id, customer_id, status, amount, updated_at)
  VALUES (src.order_id, src.customer_id, src.status, src.amount, src.updated_at);
\`\`\`

Notice the two mandatory guards:
- **Intra-batch deduplication (\`DISTINCT ON\` / \`ROW_NUMBER() = 1\`):** Prevents PostgreSQL’s \`ON CONFLICT DO UPDATE command cannot affect row a second time\` crash when two events for the same key arrive in one batch.
- **Recency tie-breaker (\`src.updated_at >= tgt.updated_at\`):** Ensures replaying an older historical backfill file never overwrites a newer \`"delivered"\` status back to \`"placed"\`!
- **When to prefer \`MERGE INTO\` over \`INSERT ... ON CONFLICT\`:** PostgreSQL’s \`MERGE INTO\` (15+) handles multi-action CDC streams cleanly (\`WHEN MATCHED AND src.op = 'd' THEN DELETE\`, \`WHEN MATCHED THEN UPDATE\`, \`WHEN NOT MATCHED THEN INSERT\`) in a single atomic SQL statement!

#### 3. Exact Fixed-Point Math & Double-Entry Reconciliation (Financial Ledgers)
Binary \`FLOAT\` / \`DOUBLE PRECISION\` cannot represent \`0.10\` or \`0.20\` accurately in IEEE 754, causing penny drift that fails financial audits! Always store money in fixed-point \`NUMERIC(18, 4)\` / \`DECIMAL\` and assert \`SUM(debits) - SUM(credits) = 0\` on a Write-Audit-Publish branch before publishing.

---

## Safe Backfills & Historical Reprocessing Playbook

A naive script that queries \`WHERE order_ts >= NOW() - INTERVAL '1 day'\` is **impossible to backfill cleanly** — running it two weeks later reads *today’s* data instead of two weeks ago!

Production 90-day backfill checklist:
1. **Always parameterize by logical window** (\`--start-date\`, \`--end-date\`, or Airflow’s \`data_interval_start\` / \`data_interval_end\`), NEVER wall-clock \`NOW()\` or \`CURRENT_DATE\`.
2. **Handle late-arriving data via lookback windows:** Reprocess a rolling **3-day lookback window** idempotently on every run so mobile offline events arriving 36 hours late are captured automatically.
3. **Throttle & isolate backfill compute:** Backfilling 365 days in parallel can saturate OLTP read replicas, hit vendor rate limits (HTTP 429), or starve live Tier-0 warehouses. Cap concurrency (\`max_active_runs = 4\`) and route backfills to a dedicated compute pool.
4. **Verify via Write-Audit-Publish (WAP):** Write backfilled partitions to an Iceberg branch, assert row-count and revenue tolerances against \`main\`, and fast-forward \`main\` atomically only after verification!

\`\`\`sql
-- Worked 90-day Iceberg backfill using isolated WAP branching (zero impact on BI readers!)
ALTER TABLE lake.fct_orders CREATE OR REPLACE BRANCH backfill_q4_fix;

-- Write backfilled partitions ONLY to the isolated branch
INSERT OVERWRITE lake.fct_orders.branch_backfill_q4_fix
SELECT order_id, customer_id, status, amount, updated_at
FROM silver.orders_repaired
WHERE order_date BETWEEN DATE '2026-09-01' AND DATE '2026-11-30';

-- Audit on branch: verify zero NULL keys and exact reconciliation before publishing
SELECT count(*) AS bad_rows FROM lake.fct_orders VERSION AS OF 'backfill_q4_fix' WHERE amount < 0;

-- Publish atomically in < 50 ms once assertions pass
CALL catalog.system.fast_forward('lake.fct_orders', 'main', 'backfill_q4_fix');
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'The Wall-Clock NOW() Backfill Bug',
          md: 'Never filter source tables with `WHERE updated_at >= NOW() - INTERVAL \'1 day\'` inside a scheduled DAG! If the pipeline fails Friday and you re-run Friday’s task on Monday, `NOW()` resolves to Monday — silently skipping Friday’s data forever and double-loading Monday’s data. Always bind filters to explicit `:logical_date` parameters.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m4-l2-q1',
              prompt:
                'During a historical backfill, an older staging file containing `(order_id=501, status=\'placed\', updated_at=\'2026-11-18 10:00Z\')` is replayed against a target table that already holds `(order_id=501, status=\'delivered\', updated_at=\'2026-11-20 14:00Z\')`. How should an idempotent SQL upsert prevent state regression?',
              options: [
                'Use `INSERT ... ON CONFLICT DO UPDATE` unconditionally.',
                'Add a recency guard (`WHERE EXCLUDED.updated_at >= fct_orders.updated_at`) so older events never overwrite newer target states.',
                'Drop the primary key on `fct_orders` and append both rows.',
                'Use `NOW()` inside the `WHERE` clause.',
              ],
              answer: 1,
              explanation:
                'Guarding `DO UPDATE` (or `MERGE WHEN MATCHED AND src.updated_at >= tgt.updated_at`) guarantees monotonic state progression — replaying old backfills or out-of-order Kafka deliveries can never regress a newer row back to an older state.',
              tags: ['idempotency', 'backfills'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Disaster Recovery (DR): RPO vs. RTO

| Metric | Question It Answers | Example Target (Northstar Tier-0 vs. Tier-2) |
|---|---|---|
| **RPO (Recovery Point Objective)** | *"How much data (measured in time) can we afford to lose?"* | Tier-0 Ledger: **< 5 minutes** (cross-region streaming replication); Tier-2 Marketing BI: **24 hours** (daily S3 snapshot sync) |
| **RTO (Recovery Time Objective)** | *"How fast must the platform be back online serving queries?"* | Tier-0: **< 30 minutes** (warm standby); Tier-2: **< 8 hours** (rebuild compute via Terraform in secondary region) |

### Choosing a DR Architecture Across Tiers

| Strategy | Typical RPO | Typical RTO | Cost Multiplier | Best Fit |
|---|---|---|---|---|
| **Backup & Restore** | Hours – 24h | 4 – 24h | ~1.1x | Dev/staging, Tier-2 historical BI marts |
| **Pilot Light** | Minutes – 1h | 30m – 2h | ~1.3x | Core warehouse tables (data replicated continuously, compute spun up via Terraform on failover) |
| **Warm Standby** | Seconds – 5m | 10 – 30m | ~1.6x | Tier-0 revenue & SLA-critical analytics |
| **Active-Active Multi-Region** | Near-zero | Near-zero (< 1m) | **2x – 3x+** | Global mission-critical OLTP/fraud scoring |

**The Lakehouse DR Trap:** Replicating S3 Parquet buckets via **S3 Cross-Region Replication (CRR)** alone is NOT enough! If \`us-east-1\` fails, your Parquet files exist in \`us-west-2\`, **but your Iceberg Catalog (Glue / Polaris / Postgres) pointers and absolute \`s3://us-east-1-bucket/...\` paths inside \`metadata.json\` and manifests still point to \`us-east-1\`!**

#### Worked Cross-Region Iceberg Failover Runbook
1. **Continuous Prep:** S3 CRR mirrors \`s3://northstar-lake-east\` → \`s3://northstar-lake-west\`, while Aurora Global Database (or scheduled catalog exports) replicates the Polaris/Glue catalog metadata into \`us-west-2\`.
2. **Location Remapping on Failover:** Run Iceberg’s \`register_table\` or catalog URI-rewrite procedure (or route through an **S3 Multi-Region Access Point**) so \`s3://northstar-lake-east/...\` pointers resolve to \`s3://northstar-lake-west/...\`.
3. **DNS & Compute Spin-Up:** Terraform spins up stateless Spark/Trino clusters in \`us-west-2\` pointing at the secondary Polaris endpoint — achieving a verified **< 30-minute RTO**!

---

## Multi-Tenant Data Platform Design

When Northstar Commerce launches a B2B analytics portal hosting dashboards for **500 SMB merchants plus 5 massive enterprise "whale" retail clients**, you face the **Multi-Tenancy Spectrum**:

\`\`\`mermaid
flowchart LR
    Silo["Silo Model (Dedicated DB/Bucket per Tenant) — Max Isolation, Highest Cost"] --- Bridge["Bridge Model (Shared Cluster, Dedicated Schema/Namespace) — Balanced"] --- Pool["Pool Model (Shared Tables + tenant_id + RLS + Clustering) — Lowest Cost, Noisy-Neighbor Risk"]
\`\`\`

- **Silo Model:** Separate database/bucket/catalog per tenant. Simple compliance & blast-radius isolation, terrible operational/cost scaling past ~50 tenants. Northstar reserves Silo for its **5 enterprise whale clients** paying for dedicated compliance isolation.
- **Bridge Model:** Shared compute/warehouse cluster, dedicated database schema or Iceberg namespace per tenant. Strong logical separation without managing 500 clusters.
- **Pool Model:** Shared tables hosting all **500 SMB merchants** with a mandatory \`tenant_id\` column, **PostgreSQL RLS / Unity Catalog row filters** enforced on every query, and \`CLUSTER BY (tenant_id, event_date)\` so each tenant’s queries prune 99.8% of files.

### Four Mandatory Defenses Against the "Noisy-Neighbor" Problem in Pool Models
1. **Data Clustering:** Always place \`tenant_id\` as the leading clustering/partition key so Tenant A’s 10 MB query never scans Tenant B’s 500 GB.
2. **Per-Tenant Query Timeouts & Row Limits:** Enforce \`statement_timeout = '30s'\` and concurrency caps per tenant so one runaway dashboard never saturates worker threads.
3. **Workload Management / Separate Compute Queues:** Route interactive tenant UI queries to a low-latency warehouse and heavy CSV/Parquet bulk exports to an async background queue.
4. **Per-Tenant Cost Attribution Tags:** Tag every query and storage prefix with \`tenant_id\` so you detect abusive tenants early and graduate heavy growers into Bridge or Silo tiers!

### When NOT to Use a Multi-Tenant Pool Model
Avoid Pool tables when regulatory mandates (banking, HIPAA healthcare, sovereign data residency) require cryptographic isolation per customer with dedicated KMS keys and independent deletion guarantees, or when a single "whale" tenant generates 80% of total query load and repeatedly degrades SLA latencies for smaller tenants — graduate those tenants cleanly to a **Silo** tier.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Run Quarterly DR Game Days — Untested Backups Are Not Backups',
          md: 'Every quarter, pick a secondary region sandbox and run an actual restore drill from S3 CRR + catalog backup while timing `RTO` with a stopwatch. Almost every team discovers at least one missing KMS cross-region key permission, hardcoded `us-east-1` Terraform endpoint, or unmapped Iceberg location URI during their first real Game Day.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m4-l2-q2',
              prompt:
                'A team enables S3 Cross-Region Replication (CRR) for their Apache Iceberg bucket from `us-east-1` to `us-west-2`, expecting a 15-minute RTO if `us-east-1` goes down. What critical gap will break their failover during a real regional outage?',
              options: [
                'S3 CRR cannot copy Parquet files larger than 1 MB.',
                'The Iceberg Catalog (metadata pointers and hardcoded `s3://us-east-1-bucket/...` absolute paths inside metadata JSON & manifests) is not yet replicated and remapped in `us-west-2`.',
                'Parquet files lose their schema during cross-region transfer.',
                'Iceberg tables cannot exist in `us-west-2`.',
              ],
              answer: 1,
              explanation:
                'Iceberg metadata files and manifests embed absolute object URIs (`s3://bucket/...`), and the catalog pointer lives in the primary region. A real DR plan must replicate catalog state and register/remap locations (or use S3 Multi-Region Access Points / catalog DR tooling) and verify it in restore drills.',
              tags: ['disaster-recovery', 'rpo-rto'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p8-m4-l2-ex1',
            title: 'Build an Idempotent Upsert & Out-of-Order-Safe Backfill Function in PostgreSQL',
            difficulty: 'advanced',
            tags: ['idempotency', 'backfills', 'postgres-merge'],
            datasets: [],
            setup: `
CREATE TABLE stg_order_events (
  batch_date  date NOT NULL,
  order_id    integer NOT NULL,
  customer_id integer NOT NULL,
  status      text NOT NULL,
  amount      numeric(10,2) NOT NULL,
  updated_at  timestamptz NOT NULL
);

CREATE TABLE fct_orders (
  order_id    integer PRIMARY KEY,
  customer_id integer NOT NULL,
  status      text NOT NULL,
  amount      numeric(10,2) NOT NULL,
  updated_at  timestamptz NOT NULL
);

-- Existing target state: order 1001 is ALREADY delivered on Nov 21!
INSERT INTO fct_orders VALUES
  (1001, 10, 'delivered', 120.00, '2026-11-21 15:00:00+00'),
  (1002, 11, 'placed',     80.00, '2026-11-19 09:00:00+00');

-- Staging events for batch_date = '2026-11-20' contain:
--  * order 1001: STALE older event from Nov 20 (must NOT overwrite Nov 21 'delivered'!)
--  * order 1002: TWO duplicate/updated events inside the same batch (latest 'shipped' 14:00 must win!)
--  * order 1003: Brand-new order with duplicate identical delivery (must insert cleanly once!)
--  * order 1004: Different batch_date ('2026-11-21') — must NOT be touched when backfilling '2026-11-20'!
INSERT INTO stg_order_events VALUES
  ('2026-11-20', 1001, 10, 'shipped',   120.00, '2026-11-20 12:00:00+00'),
  ('2026-11-20', 1002, 11, 'paid',       80.00, '2026-11-20 10:00:00+00'),
  ('2026-11-20', 1002, 11, 'shipped',    80.00, '2026-11-20 14:00:00+00'),
  ('2026-11-20', 1003, 12, 'placed',    250.50, '2026-11-20 11:00:00+00'),
  ('2026-11-20', 1003, 12, 'placed',    250.50, '2026-11-20 11:00:00+00'),
  ('2026-11-21', 1004, 13, 'placed',    500.00, '2026-11-21 08:00:00+00');
`,
            prompt: `Look at \`stg_order_events\` and \`fct_orders\`:
- \`fct_orders\` already contains \`order_id = 1001\` (\`'delivered'\` at \`2026-11-21 15:00Z\`) and \`order_id = 1002\` (\`'placed'\` at \`2026-11-19 09:00Z\`).
- \`stg_order_events\` has raw at-least-once deliveries for \`batch_date = '2026-11-20'\` (including **duplicate \`order_id\`s within the same batch** AND a **stale older event** for \`order_id = 1001\`) plus an event for \`'2026-11-21'\`.

Write PostgreSQL SQL to:
1. Create a function \`run_orders_backfill(p_batch_date date) RETURNS void\` (\`LANGUAGE sql\` or \`plpgsql\`) that:
   - Reads **only** rows from \`stg_order_events\` where \`batch_date = p_batch_date\`.
   - Deduplicates them deterministically per \`order_id\` keeping the row with the latest \`updated_at\` (\`DISTINCT ON (order_id) ... ORDER BY order_id, updated_at DESC\`).
   - Upserts into \`fct_orders\` (\`INSERT INTO fct_orders ... ON CONFLICT (order_id) DO UPDATE SET ...\`) **ONLY updating when \`EXCLUDED.updated_at >= fct_orders.updated_at\`** so stale backfills never regress newer rows!
2. Call \`SELECT run_orders_backfill('2026-11-20');\` **twice** in a row to prove idempotency, then finish with \`SELECT order_id, customer_id, status, amount FROM fct_orders ORDER BY order_id;\`.`,
            starter: `-- 1. Create idempotent function run_orders_backfill(p_batch_date date)

-- 2. Execute it twice for '2026-11-20' to prove idempotency

-- 3. Inspect final fct_orders state
SELECT order_id, customer_id, status, amount FROM fct_orders ORDER BY order_id;`,
            hints: [
              'Deduplicate the batch inside a CTE or subquery with `SELECT DISTINCT ON (order_id) order_id, customer_id, status, amount, updated_at FROM stg_order_events WHERE batch_date = p_batch_date ORDER BY order_id, updated_at DESC`.',
              'Use `INSERT INTO fct_orders (...) SELECT ... ON CONFLICT (order_id) DO UPDATE SET customer_id = EXCLUDED.customer_id, status = EXCLUDED.status, amount = EXCLUDED.amount, updated_at = EXCLUDED.updated_at WHERE EXCLUDED.updated_at >= fct_orders.updated_at;`.',
              'Remember: without deduplicating staging first, PostgreSQL throws `ON CONFLICT DO UPDATE command cannot affect row a second time` when two rows for `order_id = 1002` appear in the same statement!',
            ],
            solution: `CREATE OR REPLACE FUNCTION run_orders_backfill(p_batch_date date) RETURNS void
LANGUAGE sql AS $$
  WITH deduped AS (
    SELECT DISTINCT ON (order_id)
      order_id,
      customer_id,
      status,
      amount,
      updated_at
    FROM stg_order_events
    WHERE batch_date = p_batch_date
    ORDER BY order_id, updated_at DESC
  )
  INSERT INTO fct_orders (order_id, customer_id, status, amount, updated_at)
  SELECT order_id, customer_id, status, amount, updated_at
  FROM deduped
  ON CONFLICT (order_id) DO UPDATE
  SET customer_id = EXCLUDED.customer_id,
      status      = EXCLUDED.status,
      amount      = EXCLUDED.amount,
      updated_at  = EXCLUDED.updated_at
  WHERE EXCLUDED.updated_at >= fct_orders.updated_at;
$$;

SELECT run_orders_backfill('2026-11-20');
SELECT run_orders_backfill('2026-11-20');

SELECT order_id, customer_id, status, amount
FROM fct_orders
ORDER BY order_id;`,
            solutionExplanation: `Notice the three real-world production bugs this pattern eliminates simultaneously:
1. **Intra-batch duplicate crash:** \`DISTINCT ON (order_id) ... ORDER BY order_id, updated_at DESC\` collapses duplicate deliveries for \`1002\` and \`1003\` before hitting \`ON CONFLICT\`, avoiding PostgreSQL’s *"cannot affect row a second time"* error.
2. **Stale-replay regression:** \`WHERE EXCLUDED.updated_at >= fct_orders.updated_at\` keeps \`order_id = 1001\` safely at \`'delivered'\` (Nov 21) instead of downgrading it to \`'shipped'\` (Nov 20).
3. **True window parameterization & idempotency:** \`order_id = 1004\` (Nov 21) is untouched, and calling \`run_orders_backfill('2026-11-20')\` 2, 3, or 50 times yields the exact same 3 rows and total amount (\`$450.50\`).`,
            checks: [
              {
                type: 'resultMatches',
                name: 'Final fct_orders matches exact deduplicated and non-regressed state',
                ordered: true,
                expected: `SELECT * FROM (VALUES
                  (1001, 10, 'delivered', 120.00::numeric(10,2)),
                  (1002, 11, 'shipped',    80.00::numeric(10,2)),
                  (1003, 12, 'placed',    250.50::numeric(10,2))
                ) AS t(order_id, customer_id, status, amount)`,
              },
              {
                type: 'assert',
                name: 'Re-running run_orders_backfill a 3rd time preserves exact row count and sum (true idempotency)',
                query: `SELECT (SELECT run_orders_backfill('2026-11-20')) IS NULL
                        AND (SELECT count(*) = 3 AND sum(amount) = 450.50 FROM fct_orders)`,
                equals: true,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Writing `WHERE created_at >= CURRENT_DATE - 1` instead of accepting an explicit logical date parameter, breaking historical backfills.',
        'Running `INSERT ... ON CONFLICT DO UPDATE` directly on raw un-deduplicated staging data and crashing with "cannot affect row a second time".',
        'Assuming S3 Cross-Region Replication alone provides lakehouse Disaster Recovery without replicating catalog pointers and testing actual restore drills.',
      ],
      troubleshooting: [
        {
          problem: 'PostgreSQL throws `ERROR: ON CONFLICT DO UPDATE command cannot affect row a second time`.',
          fix: 'Your source batch contains duplicate values for the conflict key (`order_id`). Deduplicate the source rows first using `SELECT DISTINCT ON (order_id) ... ORDER BY order_id, updated_at DESC` or `ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY updated_at DESC) = 1`.',
        },
        {
          problem: 'A multi-tenant Pool table slows down for all tenants whenever one large enterprise tenant runs a 1-year export.',
          fix: 'Cluster/sort the table by `(tenant_id, event_date)`, assign per-tenant query timeouts and concurrency queues, or graduate the top 1% whale tenant into a dedicated Silo compute warehouse.',
        },
      ],
      references: [
        {
          title: 'PostgreSQL Documentation — INSERT (ON CONFLICT)',
          url: 'https://www.postgresql.org/docs/current/sql-insert.html',
          publisher: 'PostgreSQL Global Development Group',
        },
        {
          title: 'PostgreSQL Documentation — MERGE',
          url: 'https://www.postgresql.org/docs/current/sql-merge.html',
          publisher: 'PostgreSQL Global Development Group',
        },
        {
          title: 'AWS Well-Architected — Disaster Recovery (RPO / RTO Strategies)',
          url: 'https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/plan-for-disaster-recovery-dr.html',
          publisher: 'Amazon Web Services',
        },
      ],
    },
    {
      id: 'p8-m4-l3-finops-cost-checklist',
      title: 'Data Platform FinOps, Cost Optimization & Production Design Review Checklist',
      summary:
        'Eliminate wasted cloud spend through storage tiering, Parquet sizing, partition pruning, VPC endpoints, and compute right-sizing — and gate every launch with a production design review checklist.',
      minutes: 50,
      tier: 'cloud',
      objectives: [
        'Apply the FinOps lifecycle (Inform → Optimize → Operate) using cost attribution tags across storage, compute, and query engines.',
        'Diagnose and quantify the five biggest cloud data platform cost traps: small files, unpruned full-table scans, cold data in hot storage, stale snapshots, and NAT Gateway egress.',
        'Right-size compute workloads by matching single-node engines (DuckDB/Polars), spot/preemptible workers, and auto-suspend warehouses to actual data scale.',
        'Run a rigorous 8-category Production Pipeline Design Review Checklist before promoting any pipeline to production.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Cost Engineering Is a Core Data Engineering Skill

In the cloud era, every bad SQL join and every uncompacted streaming job turns directly into an invoice. At **Northstar Commerce**, a single forgotten hourly Spark job writing 400 KB files into S3 Standard — scanned unpruned by an automated BI dashboard every 15 minutes in Athena/BigQuery ($5–$6.25 per TB scanned) — silently burned **$18,000 in one month** on a table containing only 80 GB of actual business data!

**Data FinOps** follows three repeating phases (from the FinOps Foundation framework):
1. **Inform (Visibility & Attribution):** Tag every S3 bucket prefix, EMR/Databricks job, Airflow DAG, and Snowflake/BigQuery query with \`team\`, \`domain\`, \`pipeline\`, and \`env\`. Share monthly **showback** dashboards with domain leads (or **chargeback** budgets to product teams) so every engineering squad sees the dollar cost of its own queries and tables — you cannot optimize what you cannot attribute.
2. **Optimize (Storage, Query, Compute, Network):** Fix structural waste systematically rather than guessing.
3. **Operate (Automated Guardrails):** Enforce billing anomaly alerts, per-query byte-scan caps, warehouse auto-suspend (\`AUTO_SUSPEND = 60\`), and lifecycle policies so costs stay bounded automatically.

---

## Cost Traps #1–#3: Small Files, Unpruned Scans & Storage Tiering

### 1. The Small Files Problem (Double Cost Penalty!)
Writing 200,000 × 100 KB Parquet files instead of 100 × 200 MB files hurts you **twice**:
- **S3 Request Costs:** Every \`PUT\` ($0.005 / 1,000) and \`GET\` ($0.0004 / 1,000) multiplies by 2,000x.
- **Compute Waste:** Query engines spend 90% of CPU time opening HTTP connections and reading Parquet footers instead of scanning data!
- **Fix:** Target **128 MB – 512 MB** Parquet files with \`zstd\` compression and schedule Iceberg \`rewrite_data_files\` / Delta \`OPTIMIZE\`.

### 2. Unpruned Full-Table Scans & Query Guardrails (Athena / BigQuery / Snowflake)
At ~$5.00–$6.25 per TB scanned:
- \`SELECT * FROM clickstream\` (50 TB table, 60 columns) run 100 times/day = **5,000 TB/day → ~$25,000/day**!
- Projecting only the 3 needed columns (columnar Parquet pruning cuts 90%) + filtering on a partitioned/clustered \`event_date\` (cuts 97% for a 7-day window) shrinks that exact query from 50 TB to **150 GB** — a **99.7% cost reduction**!
- **Engine Guardrails:** Enable BigQuery \`require_partition_filter = true\` + \`maximum_bytes_billed\`, Athena workgroup \`BytesScannedCutoffPerQuery\`, and Snowflake \`RESOURCE MONITOR\` credit quotas with \`SUSPEND_IMMEDIATE\`.

### 3. Cold Data in Hot Storage + The S3 Standard-IA 128 KB Trap
| S3 Storage Class (approx. us-east-1) | $/GB-month | Best Fit | Trap to Avoid |
|---|---|---|---|
| **S3 Standard** | ~$0.023 | Active hot Bronze/Silver/Gold (0–30 days) | Storing 5 years of untouched raw Bronze logs here |
| **S3 Standard-IA** | ~$0.0125 | Infrequently queried archives (30–180 days) | 30-day minimum duration & **128 KB minimum billable object size** (tiny files lose money in IA!) |
| **S3 Glacier Instant Retrieval** | ~$0.004 | Quarterly/audit cold lakehouse partitions (> 90 days) | High per-GB retrieval fee if scanned daily |
| **S3 Intelligent-Tiering** | ~$0.023 → $0.004 auto | Unpredictable access patterns (zero retrieval fees!) | Small monitoring fee per object (compact small files first!) |

**Worked Dollar Math — Why Tiny Files Lose Money in Standard-IA:** Suppose Northstar tiers **2,000,000 uncompacted 20 KB Parquet files** (40 GB real data) straight into S3 Standard-IA without compacting first:
- In **S3 Standard**: \`40 GB × $0.023 = $0.92/month\`.
- In **S3 Standard-IA**: S3 bills each 20 KB file as a full **128 KB** (\`2,000,000 × 128 KB ≈ 256 GB\` billable!), costing \`256 GB × $0.0125 = $3.20/month\` **plus ~$20 in transition PUT fees** — **more than 3.5x higher storage spend**! Always run \`rewrite_data_files\` *before* lifecycle tiering, and pair it with \`expire_snapshots\` / \`VACUUM\` so deleted historical files stop billing forever.`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Compact Small Files BEFORE Transitioning to S3 Standard-IA or Glacier',
          md: 'S3 Standard-IA enforces a **128 KB minimum billable object size** (and Glacier Instant Retrieval also enforces 128 KB minimums plus per-1,000 transition request fees). Never turn on S3 Lifecycle cold-tier transitions on raw streaming micro-batch folders without compacting files to 128–512 MB first.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p8-m4-l3-q2',
              prompt:
                'Moving a table composed of 2,000,000 tiny 20 KB Parquet files straight into S3 Standard-IA (Infrequent Access) without compacting them first will reliably save money.',
              answer: false,
              explanation:
                'False! S3 Standard-IA enforces a **128 KB minimum billable object size** (plus transition fees). Moving 20 KB files to Standard-IA actually makes AWS bill each 20 KB file as 128 KB — increasing your storage bill by >3x! Always compact small files FIRST before tiering.',
              tags: ['finops', 'storage-tiering', 'small-files'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Cost Traps #4–#5: Compute Right-Sizing & Cloud Networking

### 4. Over-Provisioned Compute (Pick the Right Engine Size)

| Workload Size & Pattern | Wrong (Expensive) Choice | Right-Sized Choice (Cost Reduction) |
|---|---|---|
| **5 GB – 80 GB daily batch ELT** | 10-node EMR/Databricks Spark cluster | Single-node **DuckDB** or **Polars** container (up to 10x faster, ~90% cheaper!) |
| **5 TB nightly Spark Iceberg compaction** | 100% On-Demand executors | **Spot/Preemptible executors** (60–80% discount) + **On-Demand driver** so jobs survive Spot interruptions cleanly |
| **Bursting BI analysts (9 AM – 5 PM)** | Always-on static warehouse | Serverless/auto-scaling SQL warehouse with **\`AUTO_SUSPEND = 60\` seconds** |

### 5. Hidden Network & Egress Charges (The NAT Gateway Tax)

\`\`\`mermaid
flowchart LR
    Spark["Private Subnet Spark / Airflow"] -->|"BAD: $0.045/GB NAT processing ($450 per 10 TB)"| NAT["NAT Gateway"] --> S3A["S3 Bucket (same region)"]
    Spark -->|"GOOD: $0.00/hr and $0.00/GB"| VPCE["S3 VPC Gateway Endpoint"] --> S3B["S3 Bucket (same region)"]
\`\`\`

Running Spark or Airflow workers inside a private AWS VPC subnet talking to S3 **through a NAT Gateway** charges **$0.045 per GB processed** — **$450 for every 10 TB** transferred between your own EC2/EKS nodes and your own S3 bucket in the same region!
- **Fix:** Attach a **VPC Gateway Endpoint for S3 (and DynamoDB)** — it is **$0.00/hour and $0.00/GB**! Also pin heavy Spark shuffle stages within a single Availability Zone when cross-AZ HA isn’t required (cross-AZ data transfer costs **$0.02/GB** round-trip!).

### Worked Monthly Cloud Data Bill Teardown (Northstar Before vs. After FinOps)

Here is how applying the five FinOps levers transforms an actual monthly invoice for a mid-size 100 TB platform:

| Cost Line Item | Before Optimization | FinOps Action Taken | After Optimization |
|---|---|---|---|
| **S3 Standard Storage (100 TB)** | $2,300 / mo | Expired 30 TB dead snapshots + tiered 50 TB cold archive (after compaction!) to Glacier IR | **$660 / mo** |
| **Athena / BigQuery Scans (800 TB/mo)** | $4,000 / mo | Partition pruning + banned \`SELECT *\` + \`maximum_bytes_billed\` | **$320 / mo** |
| **EMR / EKS Spark Compute** | $5,200 / mo | Moved small jobs (< 50 GB) to DuckDB; switched Spark executors to Spot + On-Demand driver | **$1,350 / mo** |
| **NAT Gateway S3 Processing (60 TB/mo)** | $2,700 / mo | Added free **S3 VPC Gateway Endpoint** | **$0 / mo** |
| **Total Monthly Platform Spend** | **$14,200 / mo** | **83.6% Total Spend Reduction** | **$2,330 / mo** |

---

## Local & Cloud Cost Controls (macOS & Linux CLI)

Always develop and test queries locally on **DuckDB / RustFS / PGlite ($0)** before running against cloud engines. Before creating any cloud resource, enforce hard budget guardrails on **macOS** or **Ubuntu/Debian Linux**:

\`\`\`bash
# macOS / Linux (AWS CLI) — create a hard $10/month budget alert BEFORE launching cloud labs
aws budgets create-budget \\
  --account-id YOUR_ACCOUNT_ID \\
  --budget '{"BudgetName":"academy-learning-cap","BudgetLimit":{"Amount":"10","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}'

# Inspect S3 bucket object count & total size locally or on AWS before running Athena/Spark
aws s3 ls s3://northstar-lake/bronze/orders/ --recursive --summarize | tail -n 2

# GCP equivalent: set a $10 billing budget & BigQuery per-query safety cap (10 GB max billed)
bq query --maximum_bytes_billed=10737418240 --use_legacy_sql=false 'SELECT count(*) FROM northstar.orders'
\`\`\`

---

## Production Pipeline Design Review Checklist

Before any pipeline enters Northstar Commerce production, it must pass all **8 engineering gates**:

1. **Data Contract & Schema:** Explicit schema (Avro/Iceberg/dbt YAML), compatibility mode (\`BACKWARD_TRANSITIVE\` / \`FULL\`), and clear domain owner. *(Reject if raw schemaless JSON enters Silver without a contract.)*
2. **Idempotency & Backfills:** Zero wall-clock \`NOW()\` partition dependencies; verified identical output on double execution; safe backfill command documented. *(Reject any SQL using \`WHERE ts >= NOW() - INTERVAL '1 day'\`.)*
3. **Partitioning & File Sizing:** Hidden partitioning or Liquid Clustering aligned to query predicates; compaction & snapshot expiration scheduled targeting 128–512 MB files.
4. **Security & PII:** Columns classified; PII masked/RLS-enforced; TLS \`verify-full\`; SSE-KMS + Bucket Keys; GDPR erasure path verified (rewrite + expire or crypto-shred). *(Reject \`sslmode=require\` or unrevoked base PII tables.)*
5. **Observability & SLOs:** Explicit freshness/completeness SLI & SLO; OpenLineage emitting to catalog; burn-rate alerts routed to owner Slack/PagerDuty.
6. **Failure Modes & DR:** DLQ configured for poisoned records; circuit breaker on empty upstream; RPO/RTO documented with tested restore runbook.
7. **FinOps & Scaling:** Cost attribution tags applied; S3 VPC Gateway Endpoint used; query byte limits & compute auto-suspend configured; peak capacity math checked. *(Reject \`SELECT *\` in scheduled marts or \`AUTO_SUSPEND = 0\`.)*
8. **Runbook & Ownership:** On-call runbook linked in alert payload detailing exact triage queries, rollback command (Iceberg snapshot rollback), and escalation path. *(Reject any production DAG whose alert lands in an unmonitored channel with no owner or rollback command — every page must tell the responder what broke, which downstream SLAs are affected, and the exact recovery procedure.)*`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Automate Design Review Gates in CI So Humans Review Architecture, Not Typos',
          md: 'Don’t rely on human memory for mechanical checklist rules: enforce `SELECT *` banning via SQLFluff, require `owner`/`tier` tags in dbt CI, verify Terraform sets `S3_VPC_ENDPOINT = true` and `AUTO_SUSPEND > 0`, and grep PRs for hardcoded `NOW()` date filters before merging.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m4-l3-q1',
              prompt:
                'A Kubernetes Spark cluster running in private AWS subnets reads and writes 50 TB/month to an S3 bucket in the same region, generating a surprise $2,250/month AWS networking charge. What is the single best zero-cost architectural fix?',
              options: [
                'Move the S3 bucket to a different AWS region.',
                'Create an AWS **S3 VPC Gateway Endpoint** and route S3 traffic through it instead of the NAT Gateway ($0/GB vs. $0.045/GB).',
                'Disable Parquet compression so files transfer faster.',
                'Convert all Parquet files to CSV.',
              ],
              answer: 1,
              explanation:
                'Routing S3 traffic through a NAT Gateway incurs $0.045/GB data processing charges ($2,250 for 50 TB). An AWS VPC Gateway Endpoint for S3 is completely free ($0/hr and $0/GB) and keeps traffic private inside AWS.',
              tags: ['finops', 'cloud-networking'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p8-m4-l3-ex1',
            title: 'Lakehouse FinOps Cost Auditor & Monthly Savings Estimator',
            difficulty: 'advanced',
            tags: ['finops', 'storage-tiering', 'partition-pruning', 'small-files'],
            prompt: `Northstar Commerce exported monthly table usage telemetry to \`data/finops_inventory.json\`. Each table entry has:
- \`table\` (str)
- \`active_gb\` (float): current live table size in GB
- \`expired_snapshot_gb\` (float): dead storage held by snapshots older than retention in GB
- \`storage_class\` (str): \`"STANDARD"\` ($0.023/GB-mo) or \`"GLACIER_IR"\` ($0.004/GB-mo)
- \`days_since_last_query\` (int): if \`>= 90\` and currently \`"STANDARD"\`, eligible to tier active data to \`"GLACIER_IR"\`!
- \`file_count\` (int)
- \`monthly_queries\` (int)
- \`avg_scan_gb_per_query\` (float): average GB scanned per query today (pay-per-TB engine rate = \`$5.00\` per \`1000 GB\` scanned)
- \`prunable_scan_reduction_pct\` (float, 0.0–1.0): fraction of scan bytes eliminable by fixing missing partition pruning/clustering (e.g. \`0.80\` means 80% fewer GB scanned!)

Implement \`analyze_finops_savings(inventory_path: str) -> dict\`:
For each table, compute (using exact rates: \`STANDARD = 0.023\`, \`GLACIER_IR = 0.004\`, \`SCAN_PER_GB = 0.005\`):
1. \`current_storage_cost = (active_gb + expired_snapshot_gb) * rate(storage_class)\`
2. \`current_query_cost = monthly_queries * avg_scan_gb_per_query * 0.005\`
3. **Savings levers**:
   - \`snapshot_cleanup_savings = expired_snapshot_gb * rate(storage_class)\`
   - \`tiering_savings = active_gb * (0.023 - 0.004)\` if (\`storage_class == "STANDARD"\` and \`days_since_last_query >= 90\`) else \`0.0\`
   - \`pruning_savings = current_query_cost * prunable_scan_reduction_pct\`
   - \`total_table_savings = snapshot_cleanup_savings + tiering_savings + pruning_savings\`
4. Flag **small-files risk** if \`file_count >= 1000\` and \`(active_gb * 1024 / file_count) < 32.0\` MB/file (note: warn NOT to tier before compacting!).
5. Return:
   - \`"current_monthly_total_usd"\`: float rounded to 2 decimals
   - \`"optimized_monthly_total_usd"\`: float rounded to 2 decimals (\`current_total - total_savings\`)
   - \`"total_monthly_savings_usd"\`: float rounded to 2 decimals
   - \`"savings_by_lever"\`: \`{"snapshot_cleanup": float, "storage_tiering": float, "partition_pruning": float}\` (each rounded to 2 decimals)
   - \`"top_opportunity_table"\`: str — table name with the highest \`total_table_savings\`
   - \`"small_files_warnings"\`: sorted list of table names flagged for small files.`,
            files: {
              'data/finops_inventory.json': JSON.stringify(
                [
                  {
                    table: 'bronze.clickstream_raw',
                    active_gb: 20000.0,
                    expired_snapshot_gb: 15000.0,
                    storage_class: 'STANDARD',
                    days_since_last_query: 2,
                    file_count: 850000,
                    monthly_queries: 3000,
                    avg_scan_gb_per_query: 500.0,
                    prunable_scan_reduction_pct: 0.90,
                  },
                  {
                    table: 'archive.orders_2022',
                    active_gb: 50000.0,
                    expired_snapshot_gb: 0.0,
                    storage_class: 'STANDARD',
                    days_since_last_query: 140,
                    file_count: 250,
                    monthly_queries: 2,
                    avg_scan_gb_per_query: 100.0,
                    prunable_scan_reduction_pct: 0.0,
                  },
                  {
                    table: 'gold.daily_kpis',
                    active_gb: 500.0,
                    expired_snapshot_gb: 200.0,
                    storage_class: 'STANDARD',
                    days_since_last_query: 0,
                    file_count: 10,
                    monthly_queries: 10000,
                    avg_scan_gb_per_query: 5.0,
                    prunable_scan_reduction_pct: 0.20,
                  },
                  {
                    table: 'archive.audit_2021',
                    active_gb: 10000.0,
                    expired_snapshot_gb: 0.0,
                    storage_class: 'GLACIER_IR',
                    days_since_last_query: 300,
                    file_count: 40,
                    monthly_queries: 0,
                    avg_scan_gb_per_query: 0.0,
                    prunable_scan_reduction_pct: 0.0,
                  },
                ],
                null,
                2
              ),
            },
            starter: `import json


def analyze_finops_savings(inventory_path: str) -> dict:
    # TODO: compute current costs, savings by lever, top opportunity, and small-file warnings
    raise NotImplementedError
`,
            hints: [
              'Map `RATES = {"STANDARD": 0.023, "GLACIER_IR": 0.004}` and `SCAN_RATE_PER_GB = 0.005`. Keep full floating-point sums while accumulating, and only call `round(..., 2)` on the final returned dictionary values!',
              'Check `tiering_savings` carefully: ONLY applies when `storage_class == "STANDARD"` AND `days_since_last_query >= 90` (so `archive.audit_2021`, already on `GLACIER_IR`, yields `0.0` tiering savings).',
              'For `small_files_warnings`: check `t["file_count"] >= 1000 and ((t["active_gb"] * 1024.0) / t["file_count"]) < 32.0`.',
            ],
            solution: `import json


def analyze_finops_savings(inventory_path: str) -> dict:
    with open(inventory_path, "r", encoding="utf-8") as f:
        tables = json.load(f)

    rates = {"STANDARD": 0.023, "GLACIER_IR": 0.004}
    scan_rate = 0.005

    current_total = 0.0
    snap_sav_total = 0.0
    tier_sav_total = 0.0
    prune_sav_total = 0.0
    best_table = ""
    best_table_sav = -1.0
    small_files_warnings: list[str] = []

    for t in tables:
        rate = rates[t["storage_class"]]
        active_gb = float(t["active_gb"])
        expired_gb = float(t["expired_snapshot_gb"])
        storage_cost = (active_gb + expired_gb) * rate
        query_cost = int(t["monthly_queries"]) * float(t["avg_scan_gb_per_query"]) * scan_rate
        current_total += storage_cost + query_cost

        snap_sav = expired_gb * rate
        tier_sav = (
            active_gb * (rates["STANDARD"] - rates["GLACIER_IR"])
            if t["storage_class"] == "STANDARD" and int(t["days_since_last_query"]) >= 90
            else 0.0
        )
        prune_sav = query_cost * float(t["prunable_scan_reduction_pct"])
        table_sav = snap_sav + tier_sav + prune_sav

        snap_sav_total += snap_sav
        tier_sav_total += tier_sav
        prune_sav_total += prune_sav

        if table_sav > best_table_sav:
            best_table_sav = table_sav
            best_table = t["table"]

        fc = int(t["file_count"])
        if fc >= 1000 and ((active_gb * 1024.0) / fc) < 32.0:
            small_files_warnings.append(t["table"])

    total_savings = snap_sav_total + tier_sav_total + prune_sav_total
    optimized_total = current_total - total_savings

    return {
        "current_monthly_total_usd": round(current_total, 2),
        "optimized_monthly_total_usd": round(optimized_total, 2),
        "total_monthly_savings_usd": round(total_savings, 2),
        "savings_by_lever": {
            "snapshot_cleanup": round(snap_sav_total, 2),
            "storage_tiering": round(tier_sav_total, 2),
            "partition_pruning": round(prune_sav_total, 2),
        },
        "top_opportunity_table": best_table,
        "small_files_warnings": sorted(small_files_warnings),
    }
`,
            solutionExplanation: `Look at the numbers from this realistic FinOps audit:
- **Unpruned query scanning on \`bronze.clickstream_raw\` alone** costs $7,500/month — fixing partition pruning saves **$6,750/month**, dwarfing all storage costs combined!
- Expiring 15 TB of dead snapshots saves another **$349.60/month**, and tiering 50 TB of untouched 2022 archives to Glacier Instant Retrieval saves **$950/month**.
- Total monthly spend drops from **$9,762.10 → $1,662.50** (an **83% reduction**!), while \`bronze.clickstream_raw\` (~24 MB avg across 850k files) is also flagged for compaction.`,
            tests: [
              {
                name: 'calculates exact current, optimized, and lever-level monthly FinOps totals',
                code: `res = analyze_finops_savings("data/finops_inventory.json")
assert res["current_monthly_total_usd"] == 9762.1, f"Got {res['current_monthly_total_usd']}"
assert res["savings_by_lever"] == {
    "snapshot_cleanup": 349.6,
    "storage_tiering": 950.0,
    "partition_pruning": 6800.0,
}, f"Got {res['savings_by_lever']}"
assert res["total_monthly_savings_usd"] == 8099.6
assert res["optimized_monthly_total_usd"] == 1662.5`,
              },
              {
                name: 'identifies top savings opportunity and flags small-files table',
                code: `res = analyze_finops_savings("data/finops_inventory.json")
assert res["top_opportunity_table"] == "bronze.clickstream_raw"
assert res["small_files_warnings"] == ["bronze.clickstream_raw"]`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Optimizing S3 storage classes before fixing unpruned pay-per-TB query scans (query scans routinely dominate cloud bills by 5x–10x!).',
        'Forgetting to configure AWS S3 VPC Gateway Endpoints for private EKS/EMR clusters, silently paying $0.045/GB to NAT Gateways.',
        'Leaving auto-suspend disabled on dev/staging Snowflake or Databricks SQL warehouses over weekends.',
      ],
      troubleshooting: [
        {
          problem: 'BigQuery or Athena monthly bills jump 4x overnight with no increase in table size.',
          fix: 'Audit `INFORMATION_SCHEMA.JOBS` (BigQuery) or CloudTrail/Athena query history sorted by `total_bytes_billed DESC`. Almost always a new BI dashboard or `SELECT *` query stopped filtering on the partition column. Enforce `require_partition_filter = true` and `maximum_bytes_billed` guardrails.',
        },
      ],
      references: [
        {
          title: 'FinOps Foundation — Cloud FinOps Framework',
          url: 'https://www.finops.org/framework/',
          publisher: 'FinOps Foundation (Linux Foundation)',
        },
        {
          title: 'Amazon S3 Storage Classes & Pricing Considerations',
          url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'AWS VPC Gateway Endpoints for Amazon S3',
          url: 'https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html',
          publisher: 'Amazon Web Services',
        },
      ],
    },
    m4L4MlGenaiData,
    m4L5CaseStudiesAdrs,
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p8-m4-q1',
      prompt: 'A telemetry stream ingests 50,000 events/sec at 1 KB average raw JSON payload. Approximately how much RAW data accumulates per day (86,400 s/day)?',
      options: [
        '43.2 GB/day',
        '432 GB/day',
        '4.32 TB/day',
        '43.2 TB/day',
      ],
      answer: 2,
      explanation:
        '50,000 × 1,000 bytes = 50 MB/s. Multiply by 86,400 seconds/day = 4,320,000 MB = 4.32 TB/day raw (typically ~0.8–1.0 TB/day compressed in Parquet zstd).',
      tags: ['capacity-math'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q2',
      prompt: 'What is the primary distinction between an SLI, an SLO, and an SLA?',
      options: [
        'They are three interchangeable names for database uptime.',
        'An SLI is the measured metric, an SLO is the internal target threshold on that metric, and an SLA is the external contractual agreement with consequences if breached.',
        'An SLA is always stricter than an SLO.',
        'An SLI is written by lawyers while an SLA is measured by Prometheus.',
      ],
      answer: 1,
      explanation:
        'SLI = quantitative measurement (e.g., freshness lag %), SLO = internal engineering target (e.g., 99.5%), SLA = external customer contract (typically looser than SLO, e.g., 99.0%, with remedies/credits).',
      tags: ['slo-error-budget'],
    },
    {
      kind: 'truefalse',
      id: 'p8-m4-q3',
      prompt:
        'When a data platform exhausts 100% of its monthly error budget, SRE best practice recommends pausing non-critical feature launches to prioritize reliability hardening and observability.',
      answer: true,
      explanation:
        'True. Error budgets create an objective, blameless mechanism balancing feature velocity against platform stability.',
      tags: ['slo-error-budget'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q4',
      prompt: 'Why is a non-transactional `DELETE FROM fct_orders WHERE order_date = \'2026-11-20\'` followed by `INSERT INTO fct_orders ...` dangerous in production?',
      options: [
        'PostgreSQL does not support `DELETE` statements.',
        'Readers querying between the `DELETE` and `INSERT` see zero rows, and if the `INSERT` fails halfway, the partition is left empty or corrupted.',
        'It automatically drops all indexes.',
        'It doubles the table’s S3 encryption cost.',
      ],
      answer: 1,
      explanation:
        'Outside an atomic transaction or atomic partition swap (`INSERT OVERWRITE` / Iceberg snapshot swap), `DELETE`-then-`INSERT` exposes an empty/partial window to readers and fails non-atomically.',
      tags: ['idempotency'],
    },
    {
      kind: 'fill',
      id: 'p8-m4-q5',
      prompt:
        'In Disaster Recovery planning, ___ defines the maximum tolerable amount of data loss measured in time, whereas RTO defines the maximum tolerable downtime before service restoration.',
      answers: [['RPO', 'rpo']],
      explanation:
        'RPO (Recovery Point Objective) bounds acceptable data loss; RTO (Recovery Time Objective) bounds acceptable recovery duration.',
      tags: ['disaster-recovery', 'rpo-rto'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q6',
      prompt: 'Why must production pipelines parameterize extraction windows using logical dates (`data_interval_start`) rather than system clock `NOW()`?',
      options: [
        'Because `NOW()` is deprecated in SQL.',
        'Because `NOW()` makes historical backfills non-deterministic — re-running a failed run from 10 days ago would pull today’s data instead of 10 days ago.',
        'Because `NOW()` returns local timezone instead of integers.',
        'Because Spark cannot call `current_timestamp()`.',
      ],
      answer: 1,
      explanation:
        'Logical window parameterization ensures running a task for `2026-11-10` produces the exact same slice of data whether executed on Nov 10 or backfilled on Dec 2.',
      tags: ['backfills', 'idempotency'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q7',
      prompt: 'In multi-tenant data platform design, which trade-off best characterizes the **Pool** model (shared tables with `tenant_id` + RLS) vs. the **Silo** model (dedicated DB/bucket per tenant)?',
      options: [
        'Pool has the highest infrastructure cost and lowest operational density.',
        'Pool maximizes infrastructure efficiency and simplifies schema rollouts across thousands of tenants, but requires strong RLS, clustering by `tenant_id`, and quotas to prevent noisy neighbors and cross-tenant leaks.',
        'Silo cannot support encryption at rest.',
        'Pool eliminates the need for access control.',
      ],
      answer: 1,
      explanation:
        'Pool scales cost-effectively to hundreds/thousands of tenants while requiring strict RLS, tenant clustering, and resource quotas to prevent noisy-neighbor impact.',
      tags: ['multi-tenant'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q8',
      prompt: 'Which architectural pattern isolates Finance’s Tier-0 hourly revenue DAG from Marketing’s heavy exploratory Spark notebooks?',
      options: [
        'Dead Letter Queue',
        'Bulkhead Isolation (dedicated compute pools / warehouse queues per priority tier)',
        'Sticky Partitioner',
        'Crypto-Shredding',
      ],
      answer: 1,
      explanation:
        'Bulkhead isolation partitions compute resources so a runaway workload in one domain cannot sink SLA-critical workloads in another.',
      tags: ['reliability', 'architecture-patterns'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q9',
      prompt: 'What is the ideal target Parquet file size range in most Apache Iceberg / Delta Lake analytical tables to balance S3 API overhead and distributed scan parallelism?',
      options: [
        '50 KB – 200 KB',
        '1 MB – 4 MB',
        '128 MB – 512 MB',
        '50 GB – 100 GB',
      ],
      answer: 2,
      explanation:
        '128 MB – 512 MB Parquet files minimize S3 request overhead and manifest bloat while still allowing dozens of parallel compute workers to scan partitions concurrently.',
      tags: ['finops', 'small-files'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q10',
      prompt: 'Why should Spark batch jobs on AWS/GCP run **executors** on Spot/Preemptible instances while keeping the **driver** on an On-Demand instance?',
      options: [
        'Spot instances do not support Java 17.',
        'Spark can gracefully recompute tasks from a lost Spot executor, whereas losing the driver kills the entire application and forces a full restart.',
        'Drivers cost less on On-Demand than on Spot.',
        'Executors never use memory.',
      ],
      answer: 1,
      explanation:
        'The Spark driver coordinates the entire DAG and state; placing it on On-Demand protects job stability while harvesting 60–80% Spot savings across the much larger executor fleet.',
      tags: ['finops', 'compute-rightsizing'],
    },
    {
      kind: 'truefalse',
      id: 'p8-m4-q11',
      prompt:
        'Using `FLOAT` / `DOUBLE PRECISION` columns in a financial ledger lakehouse is acceptable because rounding differences cancel out across millions of rows.',
      answer: false,
      explanation:
        'False! IEEE 754 binary floating-point cannot represent decimal cents like `0.10` or `0.20` exactly, causing penny drift that fails financial audits. Always use exact fixed-point `DECIMAL(18, 4)` / `NUMERIC`.',
      tags: ['financial-ledger', 'data-quality'],
    },
    {
      kind: 'fill',
      id: 'p8-m4-q12',
      prompt:
        'To eliminate $0.045/GB AWS NAT Gateway processing fees when private-subnet Spark clusters read and write S3 in the same region, configure a free S3 VPC `___` Endpoint.',
      answers: [['Gateway', 'gateway']],
      explanation:
        'AWS S3 and DynamoDB VPC Gateway Endpoints route traffic privately within AWS at $0.00/hr and $0.00/GB.',
      tags: ['finops', 'cloud-networking'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q13',
      prompt:
        'A batch feature `orders_30d` is computed at midnight and only published to the offline store at 02:00. A training label is stamped 01:00. Which rule gives a leak-free feature value for that label?',
      options: [
        'The latest value in the table, because it is the most accurate',
        'The latest value with `feature_ts + availability_delay <= label_ts`, so the 02:00 publication is not used for a 01:00 label',
        'Any value from the same calendar day',
        'The average of all values for the customer',
      ],
      answer: 1,
      explanation:
        'A point-in-time join must respect when a feature was actually available to the serving system, not only when it was computed. Using the value that became available at 02:00 for a 01:00 label leaks information the production model would not have had.',
      tags: ['ml-data', 'point-in-time-join', 'data-leakage'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q14',
      prompt:
        'For a churn model with a monthly label, which train/validation split avoids leakage?',
      options: [
        'A random 80/20 split of all rows',
        'Train on January to October and validate on November (a split by time)',
        'Validate on the same rows used for training',
        'Shuffle customers and put half in each set',
      ],
      answer: 1,
      explanation:
        'A random split lets the model train on a customer\'s future while being validated on their past. Splitting by time mirrors production, where the model only sees the past.',
      tags: ['ml-data', 'data-leakage'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q15',
      prompt:
        'A support article is deleted from the wiki, but the RAG assistant keeps quoting it weeks later. Which pipeline design flaw is the most likely cause?',
      options: [
        'The embedding vectors were too short',
        'The refresh job embeds new and changed chunks by content hash but never compares the index against the source to delete chunks that no longer exist',
        'The LLM was not fine-tuned',
        'The chunk overlap was 10%',
      ],
      answer: 1,
      explanation:
        'An incremental refresh needs three outputs: chunks to embed, chunks to delete and chunks unchanged. Without the deletion path, retired documents (and data subject to erasure) stay retrievable.',
      tags: ['rag', 'data-lifecycle'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q16',
      prompt:
        'Which Architecture Decision Record content tells a future engineer when the decision should be reopened?',
      options: [
        'The title only',
        'A revisit trigger, for example "re-evaluate if we need under 10 seconds end to end", written next to honest consequences',
        'The names of everyone who attended the meeting',
        'A screenshot of the architecture diagram',
      ],
      answer: 1,
      explanation:
        'Options considered, consequences (including what gets harder) and a revisit trigger turn an ADR from a memo into a tool. The trigger tells the next team which assumption, if it changes, invalidates the choice.',
      tags: ['adr', 'system-design'],
    },
    {
      kind: 'mcq',
      id: 'p8-m4-q17',
      prompt:
        'In the clickstream case study, why do product dashboards and the exact batch tables sometimes show slightly different counts, and what should the design do about it?',
      options: [
        'It is a bug; the real-time path must be removed',
        'The low-latency aggregator is approximate (for example it dedups by event_id within a window) while the batch tables are exact; document the difference and let product choose which number each dashboard shows',
        'Parquet rounds integers randomly',
        'Kafka drops every tenth event',
      ],
      answer: 1,
      explanation:
        'Two paths with different guarantees will diverge slightly. Naming that trade-off in the design review, and tagging each metric with its source, is part of defending a design honestly.',
      tags: ['system-design', 'streaming'],
    },
    {
      kind: 'fill',
      id: 'p8-m4-q18',
      prompt:
        'In the five-step design method (requirements, numbers, components, failure modes, cost), the step that comes immediately after "requirements" is the ___ math.',
      answers: [['capacity', 'sizing']],
      explanation:
        'Numbers decide architecture: events per second, bytes per event and daily volume tell you whether a single DuckDB job or a distributed system is justified.',
      tags: ['system-design', 'capacity-planning'],
    },
  ],
  assignment: {
    title: 'Module 4 Lab: Production Readiness Design Review Audit (CLI)',
    md: `Before Northstar Commerce promotes the new \`orders_pipeline\` repository to production, run a pre-launch **Production Design Review Audit** from the command line. Catch every anti-pattern hiding in the SQL/Python/config files (hardcoded \`NOW()\` backfill bugs, weak \`sslmode\`, unpruned \`SELECT *\`, missing \`AUTO_SUSPEND\`) and generate a clean pre-ship audit artifact!`,
    exercise: {
      kind: 'cli',
      id: 'p8-m4-assign-ex1',
      title: 'Pre-Production Pipeline Readiness Audit via CLI',
      difficulty: 'advanced',
      tags: ['design-review', 'backfills', 'finops', 'security'],
      cwd: '/home/learner/orders_pipeline',
      fs: {
        '/home/learner/orders_pipeline/sql/daily_orders.sql':
          '-- Nightly incremental load\nSELECT *\nFROM bronze.orders\nWHERE order_ts >= NOW() - INTERVAL \'1 day\';\n',
        '/home/learner/orders_pipeline/sql/revenue_mart.sql':
          'SELECT order_date, region, SUM(amount) AS revenue\nFROM silver.orders\nWHERE order_date = :logical_date\nGROUP BY 1, 2;\n',
        '/home/learner/orders_pipeline/config/warehouse.env':
          'PG_HOST=pg.northstar.internal\nPG_SSLMODE=require\nWAREHOUSE_AUTO_SUSPEND=0\nS3_VPC_ENDPOINT=false\n',
        '/home/learner/orders_pipeline/config/slo.yml':
          'pipeline: orders_daily\nowner: data-platform-core\nfreshness_slo_pct: 99.5\nrpo_minutes: 60\nrto_minutes: 30\n',
      },
      prompt: `You are reviewing \`/home/learner/orders_pipeline\` before production go-live. Complete these audit steps using shell commands:

1. Create a \`review/\` directory.
2. Scan \`sql/\` recursively with \`grep\` for two production anti-patterns — \`NOW()\` (broken backfill parameterization) and \`SELECT \\*\` (unpruned columnar scan) — and save all matching lines (with filenames!) into \`review/sql_findings.txt\`.
3. Scan \`config/warehouse.env\` for insecure/costly settings (\`SSLMODE\`, \`AUTO_SUSPEND\`, \`VPC_ENDPOINT\`) and save them into \`review/config_findings.txt\`.
4. Fix \`config/warehouse.env\` in place (or rewrite it cleanly) so it contains:
   - \`PG_SSLMODE=verify-full\`
   - \`WAREHOUSE_AUTO_SUSPEND=60\`
   - \`S3_VPC_ENDPOINT=true\`
   (keeping \`PG_HOST=pg.northstar.internal\`).
5. Print the SLO ownership file \`config/slo.yml\` to the terminal so the reviewer sees the verified owner and RPO/RTO targets.`,
      starter: `# Inspect the pipeline repository in /home/learner/orders_pipeline
ls -la sql config`,
      hints: [
        'Run `mkdir -p review`, then `grep -rnE "NOW\\(\\)|SELECT \\*" sql/ > review/sql_findings.txt` to capture both SQL anti-patterns with file names.',
        'Run `grep -E "SSLMODE|AUTO_SUSPEND|VPC_ENDPOINT" config/warehouse.env > review/config_findings.txt` to record the before-state findings.',
        'Update `config/warehouse.env` using `printf` or `cat <<EOF > config/warehouse.env` with `PG_HOST=pg.northstar.internal`, `PG_SSLMODE=verify-full`, `WAREHOUSE_AUTO_SUSPEND=60`, `S3_VPC_ENDPOINT=true`, and run `cat config/slo.yml`.',
      ],
      solution: `mkdir -p review
grep -rnE "NOW\\(\\)|SELECT \\*" sql/ > review/sql_findings.txt
grep -E "SSLMODE|AUTO_SUSPEND|VPC_ENDPOINT" config/warehouse.env > review/config_findings.txt
printf "PG_HOST=pg.northstar.internal\\nPG_SSLMODE=verify-full\\nWAREHOUSE_AUTO_SUSPEND=60\\nS3_VPC_ENDPOINT=true\\n" > config/warehouse.env
cat config/slo.yml`,
      solutionExplanation: `Every finding caught in this 60-second pre-ship review prevents a real production incident: \`NOW()\` breaks historical backfills, \`SELECT *\` wastes pay-per-TB scan spend, \`sslmode=require\` skips CA/hostname verification, \`AUTO_SUSPEND=0\` leaves warehouses billing 24/7, and \`S3_VPC_ENDPOINT=false\` pays NAT Gateway processing fees.`,
      checks: [
        { type: 'fileExists', name: 'review/sql_findings.txt exists', path: 'review/sql_findings.txt' },
        { type: 'fileContains', name: 'flagged hardcoded NOW() backfill bug', path: 'review/sql_findings.txt', text: 'NOW()' },
        { type: 'fileContains', name: 'flagged SELECT * unpruned scan', path: 'review/sql_findings.txt', text: 'SELECT *' },
        { type: 'fileContains', name: 'recorded original config findings', path: 'review/config_findings.txt', text: 'PG_SSLMODE=require' },
        { type: 'fileContains', name: 'upgraded PG_SSLMODE to verify-full', path: 'config/warehouse.env', text: 'PG_SSLMODE=verify-full' },
        { type: 'fileContains', name: 'enabled WAREHOUSE_AUTO_SUSPEND=60', path: 'config/warehouse.env', text: 'WAREHOUSE_AUTO_SUSPEND=60' },
        { type: 'fileContains', name: 'enabled S3_VPC_ENDPOINT=true', path: 'config/warehouse.env', text: 'S3_VPC_ENDPOINT=true' },
        { type: 'outputContains', name: 'verified SLO owner and RPO/RTO in terminal output', text: 'freshness_slo_pct: 99.5' },
      ],
    },
  },
};
