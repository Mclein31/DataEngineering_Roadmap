import type { Module } from '../../types';

export const m3GcpDataEngineering: Module = {
  id: 'p6-m3-gcp-data-engineering',
  title: 'Google Cloud for Data Engineering',
  summary:
    'Master Google Cloud’s serverless analytics ecosystem — Cloud Storage, GCP IAM, BigQuery (architecture, slots vs. on-demand, partitioning, clustering, and the free Sandbox), Pub/Sub, Dataflow (Apache Beam), Dataproc, and Cloud Composer.',
  objectives: [
    'Organize GCP permissions using the Resource Hierarchy (Organization, Folders, Projects), Service Accounts, and Predefined Roles.',
    'Configure Google Cloud Storage (GCS) classes, Autoclass, and Uniform Bucket-Level Access.',
    'Explain BigQuery’s decoupled architecture (Dremel, Colossus, Jupiter, Borg), compare On-Demand vs. Editions (Slots) pricing, and use the zero-credit-card BigQuery Sandbox.',
    'Optimize BigQuery query latency and cost with partitioning, clustering, and partition-pruning SQL patterns.',
    'Architect streaming and batch GCP pipelines using Pub/Sub, Dataflow (Apache Beam windowing/watermarks), Dataproc Serverless, and Cloud Composer (with strict cost controls).',
  ],
  lessons: [
    /* ================================================================== */
    /* LESSON 1: GCS, GCP IAM & BigQuery Core + Sandbox                   */
    /* ================================================================== */
    {
      id: 'p6-m3-l1-gcs-iam-and-bigquery-core',
      title: 'Google Cloud Storage, GCP IAM & BigQuery Serverless Architecture',
      summary:
        'Learn GCP’s IAM hierarchy and Cloud Storage classes, dissect BigQuery’s Dremel/Colossus architecture and On-Demand vs. Editions pricing, and launch the free no-credit-card BigQuery Sandbox.',
      minutes: 55,
      tier: 'cloud',
      objectives: [
        'Explain GCP’s Resource Hierarchy and why Predefined Roles + Workload Identity beat Basic Roles and JSON service account key files.',
        'Select GCS storage classes (Standard, Nearline, Coldline, Archive, Autoclass) and enforce Uniform Bucket-Level Access.',
        'Describe the four internal Google pillars powering BigQuery (Dremel, Colossus, Jupiter, Borg).',
        'Calculate BigQuery compute costs under On-Demand ($6.25/TiB) vs. BigQuery Editions (Slots) and storage costs under Logical vs. Physical models.',
        'Set up the free, no-credit-card BigQuery Sandbox and optional gcloud CLI on macOS and Linux.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Data Teams Love Google Cloud (GCP)

While AWS grew out of general-purpose infrastructure (EC2 + S3), Google Cloud's data stack grew directly out of Google's own internal web-scale systems: **Dremel** (BigQuery), **FlumeJava/MillWheel** (Dataflow/Apache Beam), and **Colossus** (Cloud Storage). The result is a **serverless-first** data platform where a lean analytics team can query petabytes in SQL without ever sizing a cluster, running \`VACUUM\`, or tuning warehouse nodes.

Even better for learners: Google provides the **BigQuery Sandbox completely free with NO credit card required** — including **1 TiB of query processing and 10 GiB of storage every month** — making GCP the easiest real cloud to practice on safely!

## 1. GCP Resource Hierarchy & IAM

Unlike AWS (which centers on separate Accounts), GCP organizes resources in a strict inheritance tree:

\`Organization\` -> \`Folders\` (e.g., \`prod\`, \`analytics\`, \`sandbox\`) -> \`Projects\` (billing & API boundary) -> \`Resources\` (GCS buckets, BigQuery datasets, Pub/Sub topics).

IAM policies granted at a higher level (like a Project) **inherit downward** to every resource inside it (and cannot be revoked by a lower-level policy, though **IAM Deny Policies** override Allow just like AWS!).

### Three Critical GCP IAM Rules
1. **Never use Basic Roles (\`Owner\`, \`Editor\`, \`Viewer\`) in production**: \`roles/editor\` grants write access across *every* service in the project. Always grant **Predefined Roles** scoped to the exact dataset or bucket, such as:
   - \`roles/bigquery.dataViewer\` (read table data in one dataset)
   - \`roles/bigquery.jobUser\` (submit and pay for query jobs in a project — *note: without this role, a user with \`dataViewer\` still cannot run queries!*)
   - \`roles/storage.objectAdmin\` (manage objects inside a specific GCS bucket)
2. **Avoid downloadable Service Account JSON keys**: Just like AWS static keys, JSON key files leak easily. Use **Attached Service Accounts** on GCP compute (Dataflow, Dataproc, Cloud Run) and **Workload Identity Federation** for external CI/CD (GitHub Actions, AWS).
3. **Always enable Uniform Bucket-Level Access on GCS**: Disables legacy fine-grained per-object ACLs so IAM is the single source of truth for bucket security.

## 2. Google Cloud Storage (GCS)

GCS is GCP's regional/dual-region/multi-region object store (equivalent to Amazon S3).

| GCS Storage Class | Approx. Rate (\`us-central1\`) | Min. Duration | Retrieval Fee | Best Data Engineering Use Case |
| :--- | :--- | :--- | :--- | :--- |
| **Standard** | ~$0.020 / GB-mo | None | Free | Hot lakehouse Parquet/Iceberg, staging loads |
| **Nearline** | ~$0.010 / GB-mo | 30 days | ~$0.01 / GB | Monthly backfills and infrequent raw reads |
| **Coldline** | ~$0.004 / GB-mo | 90 days | ~$0.02 / GB | Quarterly disaster-recovery snapshots |
| **Archive** | ~$0.0012 / GB-mo | 365 days | ~$0.05 / GB | Multi-year regulatory compliance archives |
| **Autoclass** | Automatic tiering | None | Free (auto-managed) | Lakes with unpredictable access (GCS equivalent of S3 Intelligent-Tiering) |

**Always Free GCS allowance**: **5 GB-months** of Standard storage per month (strictly inside \`us-central1\`, \`us-east1\`, or \`us-west1\`) plus 5,000 Class A and 50,000 Class B operations.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m3-l1-q1',
              prompt:
                'A ShopFlow analyst has `roles/bigquery.dataViewer` on dataset `shopflow_curated`, but gets a permission denied error whenever they try to run a `SELECT` query in BigQuery Studio. Which missing IAM role is required to submit query jobs?',
              options: [
                '`roles/owner` on the entire GCP organization.',
                '`roles/bigquery.jobUser` on the project where the query executes.',
                '`roles/storage.objectAdmin` on Cloud Storage.',
                '`roles/editor` on the dataset.',
              ],
              answer: 1,
              explanation:
                'BigQuery separates data read permission (`roles/bigquery.dataViewer`) from compute/job submission permission (`roles/bigquery.jobUser`). Granting both predefined roles follows least privilege without exposing Basic roles like `roles/editor`.',
              tags: ['gcp-iam', 'gcp-bigquery'],
            },
          ],
        },
        {
          type: 'text',
          md: `## 3. BigQuery Architecture & Pricing Models

BigQuery achieves true serverless petabyte analytics by cleanly decoupling four Google technologies:
1. **Colossus**: Distributed filesystem storing tables in **Capacitor**, Google's columnar format (compressed, encrypted, replicated automatically).
2. **Dremel**: Multi-tenant distributed execution engine that compiles SQL into dynamic serving trees (**mixers** aggregating results from thousands of stateless **leaf workers**).
3. **Jupiter**: Petabit-scale bisection datacenter network allowing Dremel workers to read directly from Colossus at huge bandwidth — eliminating the need for local disk caching or HDFS data locality.
4. **Borg**: Google's cluster manager dynamically scheduling compute units called **Slots** (a virtual CPU + RAM + network slice) on demand.

\`\`\`mermaid
flowchart TD
    SQL["SQL Client / dbt / Looker"] --> Root["Dremel Root Server<br/>(Query Planner)"]
    Root --> M1["Dremel Mixer Tier<br/>(Shuffle & Partial Aggregation)"]
    M1 --> L1["Leaf Slots (Borg)"]
    M1 --> L2["Leaf Slots (Borg)"]
    M1 --> L3["Leaf Slots (Borg)"]
    L1 & L2 & L3 <-->|"Jupiter Petabit Network"| Storage["Colossus Distributed Storage<br/>(Capacitor Columnar Files)"]
\`\`\`

### Compute Pricing: On-Demand vs. BigQuery Editions (Slots)

| Billing Model | How You Pay | Current US List Price | When to Choose It |
| :--- | :--- | :--- | :--- |
| **On-Demand** | Per **TiB scanned** by referenced columns (10 MiB min per table; **first 1 TiB/mo free**) | **$6.25 / TiB** | Low-to-moderate query volume, spiky ad-hoc exploration, startups (< ~150–250 TiB/month scanned) |
| **BigQuery Editions (Capacity / Slots)** | Per **slot-hour** with automatic slot autoscaling (plus optional 1- or 3-yr commitments for steep discounts) | **Standard**: ~$0.04/slot-hr<br/>**Enterprise**: ~$0.06/slot-hr<br/>**Enterprise Plus**: ~$0.10/slot-hr | High scan volumes, heavy continuous BI dashboards, predictable budget caps, enterprise governance (row/column masking in Enterprise+) |

### Storage Pricing (Billed Separately)
- **Active vs. Long-Term**: Any table or partition **unmodified for 90 consecutive days** automatically drops ~50% in storage cost with **zero performance penalty**!
- **Logical vs. Physical Billing**: Datasets default to **Logical (uncompressed)** bytes (~$0.02/GiB-mo active, ~$0.01/GiB-mo long-term), OR you can switch a dataset to **Physical (compressed)** bytes (~$0.04/GiB-mo active, ~$0.02/GiB-mo long-term). Because columnar Capacitor compression frequently achieves **4x–10x compression ratios**, switching stable datasets to Physical billing often slashes storage bills by **50–70%** (watch out: Physical billing includes Time Travel + Fail-Safe bytes!).

### Zero-Cost Practice: Setting Up BigQuery Sandbox (macOS & Linux)
No local RAM overhead and **no credit card required**:
1. Open [console.cloud.google.com/bigquery](https://console.cloud.google.com/bigquery) in your browser and sign in with any Google account.
2. Accept Terms of Service and create a new Project (e.g. \`shopflow-sandbox-study\`) — **skip** any prompt to activate billing! You will see a **SANDBOX** badge at the top of BigQuery Studio.
3. Run queries immediately against Google's free public datasets (e.g., \`bigquery-public-data.thelook_ecommerce.orders\`), checking the **green validator icon** at top right *before clicking Run* to see the exact bytes the query will scan!
4. **Bonus Free Guided Labs:** Pair BigQuery Sandbox with **Google Skills** ([skills.google](https://www.skills.google/), the unified platform that replaced *Google Cloud Skills Boost*) — its Starter tier grants **35 free monthly lab credits** so you can earn verifiable BigQuery and Streaming Analytics skill badges at $0.
5. *(Optional CLI setup)*:
   - **macOS (Apple Silicon)**: \`brew install --cask google-cloud-sdk && gcloud auth login\`
   - **Linux (Ubuntu/Debian)**: Install \`google-cloud-cli\` via Google's official APT repo (\`sudo apt-get install google-cloud-cli\`), then run \`bq query --dry_run --use_legacy_sql=false 'SELECT ...'\` to preview bytes billed before spending a single byte of your 1 TiB free allowance!

### Worked Code: Safe Python BigQuery Querying With Dry-Run + Byte Cap

In production Python scripts, ShopFlow engineers **never** submit an uncapped BigQuery query. Always attach \`QueryJobConfig(maximum_bytes_billed=...)\` so BigQuery aborts any runaway query *before* charging a cent:

\`\`\`python
from google.cloud import bigquery

client = bigquery.Client(project="shopflow-analytics")
sql = """
SELECT country, COUNT(*) AS orders, SUM(net_amount) AS revenue
FROM \`shopflow-analytics.curated.fct_orders\`
WHERE order_date >= DATE '2026-03-01' AND order_date < DATE '2026-04-01'
GROUP BY country
"""

# Step 1: Free dry-run check to inspect bytes before executing
dry_cfg = bigquery.QueryJobConfig(dry_run=True, use_query_cache=False)
dry_job = client.query(sql, job_config=dry_cfg)
print(f"Estimated scan: {dry_job.total_bytes_processed / (1024**3):.3f} GiB")

# Step 2: Execute with a hard 10 GiB billing guardrail
safe_cfg = bigquery.QueryJobConfig(maximum_bytes_billed=10 * 1024**3)
rows = list(client.query(sql, job_config=safe_cfg).result())
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Always Run Dry Runs and Set `maximum_bytes_billed`',
          md: 'BigQuery’s Python client and CLI support a free **dry run** (`dry_run=True`) that calculates exact bytes scanned without executing the query. In production Python/dbt configs, always set `maximum_bytes_billed` (e.g., `50 * 1024**3` = 50 GiB) so BigQuery refuses to run an accidental full-table scan and charges **$0** instead of $60!',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m3-l1-q2',
              prompt:
                'ShopFlow stores a historical BigQuery dataset of 20 TiB uncompressed (logical) data that compresses 8:1 down to 2.5 TiB physical bytes (including Time Travel). Assuming Active Logical costs $0.02/GiB-mo and Active Physical costs $0.04/GiB-mo, which storage billing model is cheaper?',
              options: [
                'Logical billing (~$409.60/mo) is cheaper than Physical (~$102.40/mo).',
                'Physical billing (~$102.40/mo) is roughly 4x cheaper than Logical billing (~$409.60/mo) because the 8:1 compression ratio far outweighs the 2x unit rate.',
                'Both cost the exact same amount.',
                'Storage is completely free after 10 TiB.',
              ],
              answer: 1,
              explanation:
                'When a dataset’s compression ratio exceeds 2:1 (after accounting for Time Travel and Fail-Safe bytes), Physical storage billing ($0.04/GiB × compressed size) beats Logical billing ($0.02/GiB × uncompressed size). At 8:1 compression, Physical saves 75%!',
              tags: ['gcp-bigquery', 'bigquery-pricing', 'cloud-cost-control'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-bq-pricing-model-advisor',
            kind: 'python',
            title: 'BigQuery On-Demand vs. Editions (Slots) & Storage Pricing Advisor',
            difficulty: 'intermediate',
            tags: ['gcp-bigquery', 'bigquery-pricing', 'finops'],
            xp: 160,
            prompt: `ShopFlow's analytics usage on BigQuery is growing fast. Help the team decide whether to stay on **On-Demand** compute or switch to **BigQuery Enterprise Edition** autoscaling slots, AND whether to choose **Logical** vs. **Physical** storage billing.

Implement \`compare_bigquery_pricing(profile: dict) -> dict\` using these US baseline rates:
- **On-Demand Compute**:
  - \`monthly_tib_scanned\`: total TiB scanned per month (float).
  - First **1.0 TiB/month is free**! Billable TiB = \`max(0.0, monthly_tib_scanned - 1.0)\`.
  - Rate: **$6.25 / TiB**.
- **Enterprise Edition (Slots) Compute**:
  - \`avg_slots\`: average active autoscaled slots (int/float).
  - \`active_hours_per_month\`: active compute hours per month (float).
  - Rate: **$0.06 / slot-hour** (compute = \`avg_slots * active_hours_per_month * 0.06\`).
- **Storage Billing (Compare Logical vs. Physical)**:
  - \`active_logical_gib\` ($0.02/GiB-mo) and \`longterm_logical_gib\` ($0.01/GiB-mo).
  - \`active_physical_gib\` ($0.04/GiB-mo) and \`longterm_physical_gib\` ($0.02/GiB-mo).
  -Note: First **10.0 GiB of active storage** is free in Logical billing (subtract \`min(10.0, active_logical_gib)\` from \`active_logical_gib\`); do not apply free tier to Physical billing.

Return a dict with:
- \`"on_demand_compute_usd"\`: rounded to 2 decimals
- \`"editions_compute_usd"\`: rounded to 2 decimals
- \`"recommended_compute"\`: \`"on_demand"\` if \`on_demand_compute_usd <= editions_compute_usd\` else \`"editions"\`
- \`"logical_storage_usd"\`: rounded to 2 decimals
- \`"physical_storage_usd"\`: rounded to 2 decimals
- \`"recommended_storage"\`: \`"physical"\` if \`physical_storage_usd < logical_storage_usd\` else \`"logical"\`
- \`"optimal_monthly_total_usd"\`: sum of \`min(on_demand, editions)\` + \`min(logical, physical)\` (from unrounded values, then rounded to 2 decimals).`,
            starter: `def compare_bigquery_pricing(profile: dict) -> dict:
    """Compare BigQuery On-Demand vs Enterprise Editions and Logical vs Physical storage."""
    # TODO: Compute compute and storage options and recommend the cheapest combination
    return {}
`,
            hints: [
              'Remember the Always Free allowances: subtract 1.0 TiB from monthly_tib_scanned (clamped at 0.0) for On-Demand, and subtract up to 10.0 GiB from active_logical_gib (clamped at 0.0) for Logical storage.',
              'Enterprise Editions compute = profile["avg_slots"] * profile["active_hours_per_month"] * 0.06.',
              'Compute optimal_monthly_total_usd by adding min(on_demand_raw, editions_raw) + min(logical_raw, physical_raw), then round(..., 2).',
            ],
            solution: `def compare_bigquery_pricing(profile: dict) -> dict:
    """Compare BigQuery On-Demand vs Enterprise Editions and Logical vs Physical storage."""
    billable_tib = max(0.0, profile["monthly_tib_scanned"] - 1.0)
    on_demand_raw = billable_tib * 6.25
    editions_raw = profile["avg_slots"] * profile["active_hours_per_month"] * 0.06

    billable_active_logical = max(0.0, profile["active_logical_gib"] - 10.0)
    logical_raw = (
        billable_active_logical * 0.02
        + profile["longterm_logical_gib"] * 0.01
    )
    physical_raw = (
        profile["active_physical_gib"] * 0.04
        + profile["longterm_physical_gib"] * 0.02
    )

    on_demand_usd = round(on_demand_raw, 2)
    editions_usd = round(editions_raw, 2)
    logical_usd = round(logical_raw, 2)
    physical_usd = round(physical_raw, 2)

    recommended_compute = "on_demand" if on_demand_usd <= editions_usd else "editions"
    recommended_storage = "physical" if physical_usd < logical_usd else "logical"
    optimal_total = round(
        min(on_demand_raw, editions_raw) + min(logical_raw, physical_raw),
        2,
    )

    return {
        "on_demand_compute_usd": on_demand_usd,
        "editions_compute_usd": editions_usd,
        "recommended_compute": recommended_compute,
        "logical_storage_usd": logical_usd,
        "physical_storage_usd": physical_usd,
        "recommended_storage": recommended_storage,
        "optimal_monthly_total_usd": optimal_total,
    }
`,
            solutionExplanation: `This calculator demonstrates the two biggest levers in BigQuery FinOps: (1) staying on **On-Demand** while monthly scan volume is modest (and leveraging the free 1 TiB/mo tier) vs. moving to **BigQuery Editions** slots once heavy BI teams scan hundreds of TiB/month, and (2) flipping highly compressible analytical datasets (compression > 2x) from **Logical** to **Physical** storage billing.`,
            tests: [
              {
                name: 'Small startup stays within Always Free tier ($0)',
                code: `res = compare_bigquery_pricing({
    "monthly_tib_scanned": 0.8,
    "avg_slots": 50,
    "active_hours_per_month": 20,
    "active_logical_gib": 8.0,
    "longterm_logical_gib": 0.0,
    "active_physical_gib": 3.0,
    "longterm_physical_gib": 0.0,
})
assert res["on_demand_compute_usd"] == 0.0
assert res["editions_compute_usd"] == 60.0
assert res["recommended_compute"] == "on_demand"
assert res["logical_storage_usd"] == 0.0
assert res["physical_storage_usd"] == 0.12
assert res["recommended_storage"] == "logical"
assert res["optimal_monthly_total_usd"] == 0.0`,
              },
              {
                name: 'Heavy BI enterprise saves with Editions slots and Physical storage',
                code: `res = compare_bigquery_pricing({
    "monthly_tib_scanned": 601.0,  # 600 billable TiB * $6.25 = $3750
    "avg_slots": 100,
    "active_hours_per_month": 300, # 100 * 300 * $0.06 = $1800
    "active_logical_gib": 10010.0, # 10000 billable * $0.02 = $200
    "longterm_logical_gib": 40000.0, # 40000 * $0.01 = $400 -> Logical = $600
    "active_physical_gib": 2000.0, # 2000 * $0.04 = $80
    "longterm_physical_gib": 6000.0, # 6000 * $0.02 = $120 -> Physical = $200
})
assert res["on_demand_compute_usd"] == 3750.0
assert res["editions_compute_usd"] == 1800.0
assert res["recommended_compute"] == "editions"
assert res["logical_storage_usd"] == 600.0
assert res["physical_storage_usd"] == 200.0
assert res["recommended_storage"] == "physical"
assert res["optimal_monthly_total_usd"] == 2000.0`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Granting Basic Roles (`roles/editor`, `roles/owner`) to pipelines or analysts instead of scoped Predefined Roles (`roles/bigquery.dataViewer`, `roles/bigquery.jobUser`).',
        'Downloading long-lived GCP Service Account JSON key files onto developer laptops or CI servers instead of using Attached Service Accounts or Workload Identity Federation.',
        'Forgetting that `LIMIT 100` in BigQuery On-Demand does NOT reduce bytes scanned — you still pay for every column read across all unpruned partitions.',
        'Switching a dataset to Physical storage billing without checking Time Travel and Fail-Safe byte overhead on high-churn tables that get rewritten hourly.',
      ],
      troubleshooting: [
        {
          problem: 'BigQuery Sandbox returns an error when trying to run streaming inserts or certain DML statements.',
          fix: 'BigQuery Sandbox intentionally disables paid streaming inserts and imposes a 60-day table expiration. Use batch loads from CSV/JSON/Parquet (free in BigQuery!) or upgrade to a billing account with your $300 free trial credit and a $5 budget alert.',
        },
        {
          problem: 'GCS bucket throws `AccessDeniedException` when trying to set legacy object ACLs.',
          fix: 'Uniform Bucket-Level Access is enabled (best practice!). Manage access exclusively via bucket-level IAM roles (`roles/storage.objectViewer` / `roles/storage.objectAdmin`) rather than per-object ACLs.',
        },
      ],
      references: [
        {
          title: 'Overview of BigQuery Storage & Architecture (Capacitor & Colossus)',
          url: 'https://cloud.google.com/bigquery/docs/storage_overview',
          publisher: 'Google Cloud',
        },
        {
          title: 'BigQuery Introduction (Serverless Compute & Dremel)',
          url: 'https://cloud.google.com/bigquery/docs/introduction',
          publisher: 'Google Cloud',
        },
        {
          title: 'BigQuery Pricing (On-Demand, Editions & Storage)',
          url: 'https://cloud.google.com/bigquery/pricing',
          publisher: 'Google Cloud',
        },
        {
          title: 'Using the BigQuery Sandbox (No Credit Card)',
          url: 'https://cloud.google.com/bigquery/docs/sandbox',
          publisher: 'Google Cloud',
        },
        {
          title: 'Google Cloud Storage Classes & Autoclass',
          url: 'https://cloud.google.com/storage/docs/storage-classes',
          publisher: 'Google Cloud',
        },
        {
          title: 'Google Cloud IAM Overview & Best Practices',
          url: 'https://cloud.google.com/iam/docs/overview',
          publisher: 'Google Cloud',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 2: BigQuery Partitioning, Clustering & Analytical SQL       */
    /* ================================================================== */
    {
      id: 'p6-m3-l2-bigquery-partitioning-clustering-sql',
      title: 'BigQuery Partitioning, Clustering & Analytical SQL Dialect Mastery',
      summary:
        'Slash BigQuery bytes scanned by 99% using time-unit partitioning, multi-column clustering, and partition-filter guardrails — then practice BigQuery-style analytical SQL in PostgreSQL.',
      minutes: 55,
      tier: 'browser',
      objectives: [
        'Explain how BigQuery Partitioning and Clustering work together to prune bytes scanned and reduce query cost.',
        'Choose effective partition columns (coarse time/integer) and ordered cluster columns (up to 4 columns, most selective filter first).',
        'Enforce `require_partition_filter = true` so queries without a partition predicate are rejected at $0 cost.',
        'Translate seamlessly between BigQuery GoogleSQL idioms (`SAFE_DIVIDE`, `QUALIFY`, `DATE_TRUNC`, `STRUCT`/`ARRAY`) and PostgreSQL SQL.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Partitioning + Clustering Is the #1 BigQuery Skill

Remember: under BigQuery On-Demand pricing ($6.25/TiB scanned), **every column you select across every unpruned partition costs money**.

Suppose ShopFlow's \`events\` table holds **5 years of clickstream data (10 TiB total)**. An analyst queries yesterday's checkout events for \`country = 'US'\` and \`category = 'Electronics'\`:

| Table Design | Data Scanned | Cost per Query | 1,000 BI Refreshes / Month |
| :--- | :--- | :--- | :--- |
| Unpartitioned + \`SELECT *\` | 10.0 TiB | **$62.50** | **$62,500** |
| Unpartitioned + 4 columns selected | 1.8 TiB | **$11.25** | **$11,250** |
| Partitioned by \`DATE(event_ts)\` (1 day) | 5.5 GiB | **$0.034** | **$34.00** |
| Partitioned + Clustered by \`(country, category)\` | **0.45 GiB** | **$0.0028** | **$2.80** |

Two lines of DDL (\`PARTITION BY\` + \`CLUSTER BY\`) cut a **$62,500 monthly bill down to $2.80** — a **99.995% cost reduction**!

## 1. Partitioning in BigQuery

Partitioning physically divides a table into separate storage segments:
- **Time-unit column partitioning** (most common): \`PARTITION BY DATE(order_ts)\` (daily, hourly, monthly, or yearly).
- **Ingestion-time partitioning**: BigQuery automatically partitions by load timestamp into pseudo-column \`_PARTITIONDATE\` / \`_PARTITIONTIME\`.
- **Integer-range partitioning**: Useful for shard IDs or numeric buckets (e.g., \`RANGE_BUCKET(store_id, GENERATE_ARRAY(0, 10000, 100))\`).

### Critical Partitioning Guardrails
- **Max 10,000 partitions per table** (Google raised the legacy 4,000 limit to 10,000 — still avoid hourly partitioning on 5-year tables, which would need 43,800 partitions!).
- **Enforce \`require_partition_filter = true\`**: Forces every query on large tables to include a constant \`WHERE\` filter on the partition column. If someone runs \`SELECT COUNT(*) FROM fct_orders\` without a date filter, BigQuery rejects it immediately at **$0 cost**!
- **Never wrap the partition column in a function** inside \`WHERE\`:
  - **BAD (scans entire table!)**: \`WHERE FORMAT_DATE('%Y-%m', order_date) = '2026-03'\`
  - **GOOD (prunes cleanly!)**: \`WHERE order_date >= DATE '2026-03-01' AND order_date < DATE '2026-04-01'\`

## 2. Clustering in BigQuery

Within *each* partition, **Clustering** physically sorts and colocates rows by **up to 4 columns** (\`CLUSTER BY country, category, customer_id\`).
- **Order matters!** Put the most frequently filtered / grouped column **first** (just like a composite B-tree index!). Filtering on \`category\` alone without \`country\` yields weaker pruning than filtering on \`country\` or \`(country, category)\`.
- **Automatic Free Re-clustering**: As new rows trickle in, BigQuery silently reorganizes storage blocks in the background at **$0 compute cost**!
- **Best for tables > 1 GB**: Tiny tables (< 100 MB) do not benefit materially from clustering because they already fit inside a single storage block.

\`\`\`sql
-- Production BigQuery DDL: Partitioned + Clustered + Mandatory Filter Guardrail
CREATE TABLE \`shopflow-prod.analytics.fct_orders\` (
  order_id       INT64 NOT NULL,
  customer_id    INT64 NOT NULL,
  order_date     DATE NOT NULL,
  country        STRING,
  category       STRING,
  net_amount     NUMERIC
)
PARTITION BY order_date
CLUSTER BY country, category, customer_id
OPTIONS (
  require_partition_filter = true,
  partition_expiration_days = 1095,
  description = 'Curated ShopFlow orders partitioned by day and clustered for BI.'
);
\`\`\`

\`\`\`mermaid
flowchart TD
    Full["Full Table: fct_orders (10 TiB)<br/>5 Years of Daily Partitions"]
    Part["Step 1: Partition Pruning<br/>WHERE order_date BETWEEN '2026-03-01' AND '2026-03-07'<br/>-> Reads ONLY 7 Partitions (40 GiB)"]
    Clust["Step 2: Cluster Block Pruning<br/>AND country = 'US' AND category = 'Electronics'<br/>-> Skips non-matching sorted Capacitor blocks (3.2 GiB)"]
    Cols["Step 3: Columnar Projection<br/>SELECT customer_id, net_amount (not SELECT *)<br/>-> Final Bytes Billed: 0.45 GiB ($0.0028)"]

    Full --> Part --> Clust --> Cols
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m3-l2-q1',
              prompt:
                'A BigQuery table is configured with `PARTITION BY order_date` and `CLUSTER BY country, category, customer_id`. Which query achieves the strongest partition AND cluster pruning?',
              options: [
                '`SELECT * FROM fct_orders WHERE EXTRACT(YEAR FROM order_date) = 2026`',
                '`SELECT order_id, net_amount FROM fct_orders WHERE order_date >= DATE \'2026-03-01\' AND order_date < DATE \'2026-04-01\' AND country = \'US\' AND category = \'Electronics\'`',
                '`SELECT order_id, net_amount FROM fct_orders WHERE customer_id = 42`',
                '`SELECT * FROM fct_orders LIMIT 50`',
              ],
              answer: 1,
              explanation:
                'Option B selects only needed columns, uses an sargable range predicate on `order_date` for partition pruning, and filters on the leading cluster columns `(country, category)` in order. Option A wraps `order_date` in `EXTRACT`, Option C omits the partition filter and leading cluster columns, and Option D scans all columns/partitions.',
              tags: ['bigquery-partitioning', 'bigquery-clustering'],
            },
            {
              kind: 'truefalse',
              id: 'p6-m3-l2-q2',
              prompt:
                'In BigQuery, you must schedule weekly `RECLUSTER` maintenance jobs and pay extra slot compute to keep clustered tables sorted as new data arrives.',
              answer: false,
              explanation:
                'False! BigQuery performs automatic background re-clustering continuously at zero additional compute cost to the customer.',
              tags: ['bigquery-clustering'],
            },
          ],
        },
        {
          type: 'text',
          md: `## BigQuery GoogleSQL vs. PostgreSQL Dialect Cheat Sheet

In the browser lab below, your SQL runs on real **PostgreSQL (PGlite)** — including real declarative PostgreSQL range partitioning (\`PARTITION BY RANGE\`). Knowing how to translate cleanly between PostgreSQL and BigQuery GoogleSQL is an everyday data engineering skill:

| Pattern | BigQuery (GoogleSQL) | PostgreSQL (PGlite / RDS) |
| :--- | :--- | :--- |
| **Table identifier** | Backticks: \`\` \`project.dataset.table\` \`\` | Double quotes / dot: \`schema.table\` |
| **Core types** | \`INT64\`, \`FLOAT64\`, \`STRING\`, \`BOOL\`, \`NUMERIC\` | \`BIGINT\`, \`DOUBLE PRECISION\`, \`TEXT\`, \`BOOLEAN\`, \`NUMERIC\` |
| **Safe division** | \`SAFE_DIVIDE(a, b)\` (returns \`NULL\` on div-by-zero) | \`a / NULLIF(b, 0)\` |
| **Date truncation** | \`DATE_TRUNC(order_date, MONTH)\` *(column FIRST!)* | \`DATE_TRUNC('month', order_date)::date\` *(unit FIRST!)* |
| **Filter window results** | \`QUALIFY ROW_NUMBER() OVER (...) = 1\` | Wrap window function in a CTE, then \`WHERE rn = 1\` |
| **Count distinct approx.** | \`APPROX_COUNT_DISTINCT(user_id)\` | \`COUNT(DISTINCT user_id)\` (exact) |
| **Nested arrays/structs** | Native \`ARRAY<STRUCT<...>>\` + \`UNNEST(items)\` | \`JSONB\` + \`jsonb_array_elements(...)\` or \`UNNEST(array)\` |

> Notice \`DATE_TRUNC\` argument order! BigQuery puts the **column first** (\`DATE_TRUNC(order_date, MONTH)\`), whereas PostgreSQL, Snowflake, Redshift, and DuckDB put the **unit string first** (\`DATE_TRUNC('month', order_date)\`). Mixing those up is the #1 syntax slip when switching clouds!

### Worked Example: Idiomatic BigQuery GoogleSQL vs. PostgreSQL

Compare how ShopFlow computes monthly top-spending customers with refund ratios in **BigQuery GoogleSQL** — notice how \`QUALIFY\`, \`SAFE_DIVIDE\`, and nested \`UNNEST\` eliminate boilerplate:

\`\`\`sql
-- BigQuery GoogleSQL (runs directly in BigQuery Sandbox!)
SELECT
  DATE_TRUNC(order_date, MONTH) AS order_month,
  country,
  customer_id,
  SUM(net_amount) AS net_spend,
  SAFE_DIVIDE(SUM(refund_amount), SUM(gross_amount)) AS refund_ratio
FROM \`shopflow-prod.analytics.fct_orders\`
WHERE order_date >= DATE '2026-03-01'
  AND order_date < DATE '2026-04-01'
GROUP BY 1, 2, 3
QUALIFY ROW_NUMBER() OVER (PARTITION BY country ORDER BY net_spend DESC) <= 2;
\`\`\`

### Nested \`ARRAY<STRUCT<...>>\` & Zero-Join Denormalization
BigQuery's Capacitor storage natively excels at **nested and repeated fields** (for example, storing an order's \`line_items\` array directly inside each \`orders\` row!). In PostgreSQL, you normalize into separate \`orders\` and \`order_items\` tables and join them at query time. In BigQuery, embedding \`line_items\` as an \`ARRAY<STRUCT<sku STRING, qty INT64, price NUMERIC>>\` preserves 1:N hierarchy **with zero shuffle joins**, and you flatten items on demand using \`CROSS JOIN UNNEST(line_items) AS item\`.

### Query Result Caching & Materialized Views
BigQuery automatically caches every query's output for **24 hours** (unless the underlying table changes or the query uses non-deterministic functions like \`CURRENT_TIMESTAMP()\` — prefer \`CURRENT_DATE()\` or parameterized dates!). Identical dashboard refreshes hit the cache and cost **$0.00**. For recurring heavy aggregations over append-only partitions, **BigQuery Materialized Views** incrementally pre-compute sums and counts automatically and let the optimizer rewrite analyst queries to hit the compact view transparently.

### Production Cost & Lifecycle Hygiene: \`INFORMATION_SCHEMA.JOBS\`, Partition Expiration & BI Engine
Three operational BigQuery features turn good SQL engineers into trusted platform owners:
1. **Audit Every Penny With \`INFORMATION_SCHEMA.JOBS_BY_PROJECT\`:** BigQuery exposes system metadata tables recording \`user_email\`, \`total_bytes_billed\`, \`total_slot_ms\`, \`cache_hit\`, and \`query\` text for every job in the past 180 days. Running a daily audit query immediately reveals which Looker dashboard or scheduled script is burning 60% of your monthly bill!
2. **Automatic Partition Expiration (\`partition_expiration_days\`):** On raw staging or clickstream tables that only need 90-day retention, set \`OPTIONS(partition_expiration_days = 90)\` in DDL so BigQuery purges aged partitions automatically at $0 — zero manual \`DELETE\` jobs required.
3. **Automatic Re-Clustering, BI Engine & BigQuery ML:** BigQuery re-clusters modified tables automatically in the background at **$0 compute charge** to keep cluster pruning sharp. For sub-second Looker dashboards, **BigQuery BI Engine** caches hot Gold tables in memory, and **BigQuery ML (\`CREATE MODEL\`)** lets SQL-first teams train forecasting and churn models directly inside BigQuery without exporting terabytes to external clusters!`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'BigQuery Dry-Run Estimate vs. Actual Cost on Clustered Tables',
          md: 'Before a query runs, BigQuery’s validator estimates the **upper bound** based on *partition* pruning alone — it cannot know exact *cluster* block pruning until execution reads the block metadata. Therefore, on a partitioned + clustered table, your actual billed bytes after execution are frequently **much lower** than the dry-run estimate!',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m3-l2-q3',
              prompt:
                'Why should you avoid calling `CURRENT_TIMESTAMP()` directly inside a Looker dashboard’s BigQuery SQL query if you want to benefit from BigQuery’s free 24-hour query result cache?',
              options: [
                'BigQuery does not support `CURRENT_TIMESTAMP()`.',
                'Non-deterministic functions like `CURRENT_TIMESTAMP()` disable BigQuery’s 24-hour query cache, forcing every dashboard refresh to re-scan storage and incur compute costs.',
                '`CURRENT_TIMESTAMP()` deletes older table partitions.',
                'It switches the query from Standard SQL to Legacy SQL.',
              ],
              answer: 1,
              explanation:
                'Queries containing non-deterministic functions (`CURRENT_TIMESTAMP()`, `RAND()`) are never served from BigQuery’s free 24-hour result cache; passing explicit date parameters lets repeated dashboard views run at $0.',
              tags: ['bigquery-sql-dialect', 'cloud-cost-control'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-bq-partition-cluster-sql',
            kind: 'sql',
            title: 'Partition-Pruned Cohort Conversion & Top-Customer Ranking (BigQuery Patterns in PostgreSQL)',
            difficulty: 'intermediate',
            tags: ['bigquery-partitioning', 'bigquery-sql-dialect', 'window-functions'],
            xp: 170,
            datasets: [],
            setup: `CREATE TABLE bq_orders (
  order_id BIGINT NOT NULL,
  order_date DATE NOT NULL,
  country TEXT NOT NULL,
  customer_id BIGINT NOT NULL,
  gross_amount NUMERIC(10,2) NOT NULL,
  refund_amount NUMERIC(10,2) NOT NULL,
  PRIMARY KEY (order_id, order_date)
) PARTITION BY RANGE (order_date);

CREATE TABLE bq_orders_2026_02 PARTITION OF bq_orders
  FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');
CREATE TABLE bq_orders_2026_03 PARTITION OF bq_orders
  FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');
CREATE TABLE bq_orders_2026_04 PARTITION OF bq_orders
  FOR VALUES FROM ('2026-04-01') TO ('2026-05-01');

CREATE INDEX idx_bq_orders_cluster ON bq_orders (country, customer_id);

INSERT INTO bq_orders VALUES
  (1,  '2026-02-20', 'US', 101, 500.00,   0.00),
  (2,  '2026-03-02', 'US', 101, 400.00,  40.00),
  (3,  '2026-03-10', 'US', 101, 200.00,   0.00),
  (4,  '2026-03-05', 'US', 102, 750.00, 150.00),
  (5,  '2026-03-12', 'US', 103, 180.00,   0.00),
  (6,  '2026-03-04', 'DE', 201, 300.00,  30.00),
  (7,  '2026-03-15', 'DE', 201, 250.00,  25.00),
  (8,  '2026-03-18', 'DE', 202, 600.00,   0.00),
  (9,  '2026-03-22', 'DE', 203, 100.00, 100.00),
  (10, '2026-03-25', 'JP', 301, 450.00,  45.00),
  (11, '2026-03-28', 'JP', 302, 450.00,   0.00),
  (12, '2026-04-02', 'US', 101, 900.00,   0.00);
`,
            prompt: `The table \`bq_orders\` is declaratively range-partitioned by \`order_date\` (mirroring BigQuery \`PARTITION BY order_date\`) and indexed on \`(country, customer_id)\` (mirroring \`CLUSTER BY country, customer_id\`).

Write a PostgreSQL query implementing a classic BigQuery analytics pattern (what you would write with \`SAFE_DIVIDE\` and \`QUALIFY\` in BigQuery!) for **March 2026** ONLY (\`order_date >= DATE '2026-03-01' AND order_date < DATE '2026-04-01'\`):

1. Aggregate by \`(country, customer_id)\` to compute:
   - \`net_spend\`: \`ROUND(SUM(gross_amount - refund_amount), 2)\`
   - \`refund_rate_pct\`: PostgreSQL safe-division equivalent of BigQuery's \`SAFE_DIVIDE\`:
     \`ROUND(100.0 * SUM(refund_amount) / NULLIF(SUM(gross_amount), 0), 1)\`
2. Rank customers **within each \`country\`** by \`net_spend DESC, customer_id ASC\` using \`ROW_NUMBER() OVER (PARTITION BY country ORDER BY net_spend DESC, customer_id ASC)\` (the CTE equivalent of BigQuery's \`QUALIFY\`).
3. Return ONLY the **top 2 customers per country** (\`country_rank <= 2\`) with exact columns:
   \`country, customer_id, net_spend, refund_rate_pct, country_rank\`
4. Order the final result by \`country ASC, country_rank ASC\`.`,
            starter: `WITH customer_march AS (
  SELECT
    country,
    customer_id
    -- TODO: compute net_spend and refund_rate_pct for March 2026
  FROM bq_orders
  WHERE order_date >= DATE '2026-03-01'
    AND order_date < DATE '2026-04-01'
  GROUP BY country, customer_id
),
ranked AS (
  SELECT
    country,
    customer_id,
    net_spend,
    refund_rate_pct,
    ROW_NUMBER() OVER (
      PARTITION BY country
      ORDER BY net_spend DESC, customer_id ASC
    ) AS country_rank
  FROM customer_march
)
SELECT country, customer_id, net_spend, refund_rate_pct, country_rank
FROM ranked
-- TODO: filter top 2 per country and order by country ASC, country_rank ASC
;
`,
            hints: [
              'Inside customer_march, compute `ROUND(SUM(gross_amount - refund_amount), 2) AS net_spend` and `ROUND(100.0 * SUM(refund_amount) / NULLIF(SUM(gross_amount), 0), 1) AS refund_rate_pct`.',
              'In the final SELECT from `ranked`, filter `WHERE country_rank <= 2` (this two-step CTE pattern is how you translate BigQuery’s `QUALIFY` clause to PostgreSQL!).',
              'End with `ORDER BY country ASC, country_rank ASC;`.',
            ],
            solution: `WITH customer_march AS (
  SELECT
    country,
    customer_id,
    ROUND(SUM(gross_amount - refund_amount), 2) AS net_spend,
    ROUND(100.0 * SUM(refund_amount) / NULLIF(SUM(gross_amount), 0), 1) AS refund_rate_pct
  FROM bq_orders
  WHERE order_date >= DATE '2026-03-01'
    AND order_date < DATE '2026-04-01'
  GROUP BY country, customer_id
),
ranked AS (
  SELECT
    country,
    customer_id,
    net_spend,
    refund_rate_pct,
    ROW_NUMBER() OVER (
      PARTITION BY country
      ORDER BY net_spend DESC, customer_id ASC
    ) AS country_rank
  FROM customer_march
)
SELECT country, customer_id, net_spend, refund_rate_pct, country_rank
FROM ranked
WHERE country_rank <= 2
ORDER BY country ASC, country_rank ASC;
`,
            solutionExplanation: `Every piece of this query translates directly to production BigQuery: (1) the half-open date predicate prunes \`bq_orders\` strictly to \`bq_orders_2026_03\` (leaving February and April partitions untouched), (2) \`/ NULLIF(SUM(gross_amount), 0)\` mirrors BigQuery's \`SAFE_DIVIDE\`, and (3) filtering \`country_rank <= 2\` in an outer query mirrors BigQuery's concise \`QUALIFY ROW_NUMBER() OVER (...) <= 2\`. Notice also our tie-breaker \`customer_id ASC\` so equal spenders (like US customers 101 and 102, both at $600 net spend!) produce deterministic ordering.`,
            checks: [
              {
                type: 'resultMatches',
                name: 'Top 2 customers per country for March 2026 match expected',
                ordered: true,
                expected: `WITH customer_march AS (
  SELECT
    country,
    customer_id,
    ROUND(SUM(gross_amount - refund_amount), 2) AS net_spend,
    ROUND(100.0 * SUM(refund_amount) / NULLIF(SUM(gross_amount), 0), 1) AS refund_rate_pct
  FROM bq_orders
  WHERE order_date >= DATE '2026-03-01'
    AND order_date < DATE '2026-04-01'
  GROUP BY country, customer_id
),
ranked AS (
  SELECT
    country,
    customer_id,
    net_spend,
    refund_rate_pct,
    ROW_NUMBER() OVER (
      PARTITION BY country
      ORDER BY net_spend DESC, customer_id ASC
    ) AS country_rank
  FROM customer_march
)
SELECT country, customer_id, net_spend, refund_rate_pct, country_rank
FROM ranked
WHERE country_rank <= 2
ORDER BY country ASC, country_rank ASC;`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Forgetting `require_partition_filter = true` on large BigQuery tables, allowing accidental full-table scans from BI tools.',
        'Reversing the argument order of `DATE_TRUNC` when moving between PostgreSQL (`DATE_TRUNC(\'month\', col)`) and BigQuery (`DATE_TRUNC(col, MONTH)`).',
        'Listing clustering columns in arbitrary order instead of placing the highest-priority filter column first.',
        'Using `PARTITION BY` on an hourly granularity for a 5-year table, hitting BigQuery’s 10,000-partition table limit.',
      ],
      troubleshooting: [
        {
          problem: 'BigQuery rejects query with `Cannot query over table without a filter over column(s) \'order_date\' that can be used for partition elimination`.',
          fix: 'The table enforces `require_partition_filter = true`. Add a constant sargable predicate like `WHERE order_date >= DATE \'2026-03-01\'` without wrapping `order_date` in functions.',
        },
        {
          problem: 'Query still scans 100% of a partitioned table even though `WHERE` filters on date.',
          fix: 'Check for non-sargable expressions (like `CAST(order_ts AS STRING) LIKE \'2026-03%\'`) or comparing a `DATE` partition column to a dynamic subquery result rather than a literal/constant expression.',
        },
      ],
      references: [
        {
          title: 'Introduction to Partitioned Tables in BigQuery',
          url: 'https://cloud.google.com/bigquery/docs/partitioned-tables',
          publisher: 'Google Cloud',
        },
        {
          title: 'Introduction to Clustered Tables in BigQuery',
          url: 'https://cloud.google.com/bigquery/docs/clustered-tables',
          publisher: 'Google Cloud',
        },
        {
          title: 'BigQuery GoogleSQL Reference (QUALIFY, SAFE_DIVIDE, DATE_TRUNC)',
          url: 'https://cloud.google.com/bigquery/docs/reference/standard-sql/query-syntax',
          publisher: 'Google Cloud',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 3: Pub/Sub, Dataflow (Beam), Dataproc & Cloud Composer      */
    /* ================================================================== */
    {
      id: 'p6-m3-l3-gcp-streaming-spark-orchestration',
      title: 'GCP Streaming, Processing & Orchestration: Pub/Sub, Dataflow, Dataproc & Composer',
      summary:
        'Design end-to-end GCP pipelines using Cloud Pub/Sub, Cloud Dataflow (Apache Beam’s unified batch/stream windowing model), Dataproc Serverless, and Cloud Composer — while avoiding expensive always-on orchestration traps.',
      minutes: 60,
      tier: 'cloud',
      objectives: [
        'Explain Cloud Pub/Sub topics, subscriptions, dead-letter topics, and zero-code BigQuery direct subscriptions.',
        'Apply Apache Beam’s unified batch/streaming model on Cloud Dataflow (PCollection, PTransform, Event Time, Fixed/Sliding/Session Windows, Watermarks, Allowed Lateness).',
        'Compare Cloud Dataproc ephemeral clusters vs. Dataproc Serverless for PySpark workloads.',
        'Evaluate when Cloud Composer (managed Airflow) is justified vs. cheaper alternatives like Cloud Workflows or BigQuery Scheduled Queries.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Beyond the Warehouse: Moving & Transforming Data on GCP

Once data reaches BigQuery, SQL and dbt handle transformations beautifully. But how does ShopFlow get real-time checkout events, third-party webhooks, and massive Spark ML feature jobs *into* GCS and BigQuery reliably? GCP provides four specialized pipeline engines:

## 1. Cloud Pub/Sub (Serverless Global Message Bus)

Cloud Pub/Sub decouples event producers (web checkout, mobile apps, IoT warehouse scanners) from consumers (Dataflow, Cloud Run, BigQuery).
- **No shards or brokers to provision!** Unlike Kafka or Provisioned Kinesis, Pub/Sub scales horizontally automatically from 10 messages/sec to 10+ million messages/sec.
- **Core model**: Publishers send messages to a **Topic**; each independent consumer reads from its own **Subscription** (Pull, Push, **BigQuery Subscription**, or **Cloud Storage Subscription**).
- **Killer GCP shortcut**: If you only need raw JSON events landed cleanly in BigQuery or GCS with zero transformation, attach a **Pub/Sub BigQuery Subscription** directly — **you don't even need to deploy or pay for Dataflow!**
- **Reliability**: At-least-once delivery by default (plus optional **Exactly-Once Delivery** for Pull subscriptions), **Dead-Letter Topics** for poisoned messages, and **10 GB/month Always Free**.

### Additional GCP Ingestion Services: Datastream (CDC) & Storage Transfer Service
Not every upstream source speaks Pub/Sub! For operational databases and bulk cross-cloud migrations, GCP provides two serverless ingestion tools tested heavily on the **GCP Professional Data Engineer** exam:
- **Google Cloud Datastream (Serverless CDC):** Continuously streams row-level inserts, updates, and deletes directly from **PostgreSQL, MySQL, Oracle, or SQL Server** (on Cloud SQL, AWS RDS, or on-premises) straight into **BigQuery** or **Cloud Storage** with automatic schema-drift handling and zero self-managed Debezium/Kafka clusters!
- **Storage Transfer Service:** Moves terabytes to petabytes into Cloud Storage from **Amazon S3, Azure Blob Storage, HTTP URLs, or on-premises POSIX servers** with built-in checksum verification, bandwidth caps, and incremental sync schedules — eliminating brittle hand-rolled download scripts.

## 2. Cloud Dataflow & the Apache Beam Model

**Cloud Dataflow** is Google's fully managed, serverless runner for **Apache Beam** pipelines (written in Python, Java, or Go).

### Why Apache Beam's Unified Model Matters
Traditionally, teams maintained two separate codebases — Spark batch jobs for nightly totals and Kafka/Flink jobs for real-time metrics (the Lambda Architecture) — and fought endless discrepancies between them. Apache Beam unifies batch and streaming under four core concepts:

1. **\`PCollection\`**: An immutable, distributed dataset — either **bounded** (a GCS Parquet batch) or **unbounded** (a live Pub/Sub stream).
2. **\`PTransform\` & \`ParDo\`**: Parallel operations (\`Map\`, \`Filter\`, \`GroupByKey\`, \`Combine\`) applied identically to bounded or unbounded \`PCollection\`s.
3. **Event Time vs. Processing Time**: A mobile shopper loses Wi-Fi on a subway at \`14:02\` (**Event Time**), and their app syncs the purchase event at \`14:09\` (**Processing Time**). Grouping by Processing Time corrupts your \`14:00–14:05\` revenue window! Beam groups by **Event Time** using three window types:
   - **Fixed (Tumbling) Windows**: Non-overlapping intervals (e.g., every 5 minutes).
   - **Sliding (Hopping) Windows**: Overlapping intervals (e.g., 10-minute window sliding every 1 minute for rolling averages).
   - **Session Windows**: Dynamic per-user activity windows closing after an inactivity gap (e.g., 30 minutes of no clicks).
4. **Watermarks & Allowed Lateness**: A **Watermark** is the engine's heuristic estimate that *"we have probably seen all events with Event Time <= T."* Events arriving *after* the watermark passes their window end are **late data** — accepted if within **Allowed Lateness**, or dropped / routed to a dead-letter side output if too late!

### Worked Code: Apache Beam Streaming Pipeline on Cloud Dataflow

Look how concise Beam's Python SDK makes reading from Pub/Sub, applying 5-minute **Fixed Event-Time Windows**, and aggregating revenue per country before writing to BigQuery:

\`\`\`python
import json
import apache_beam as beam
from apache_beam import window

with beam.Pipeline(options=pipeline_options) as p:
    (
        p
        | "ReadPubSub" >> beam.io.ReadFromPubSub(subscription=SUBSCRIPTION_PATH)
        | "ParseJSON" >> beam.Map(lambda b: json.loads(b.decode("utf-8")))
        | "AssignEventTime" >> beam.Map(
            lambda r: window.TimestampedValue(r, r["event_epoch_sec"])
        )
        | "Fixed5MinWindow" >> beam.WindowInto(window.FixedWindows(300))
        | "KeyByCountry" >> beam.Map(lambda r: (r["country"], r["amount"]))
        | "SumPerCountry" >> beam.CombinePerKey(sum)
        | "WriteBQ" >> beam.io.WriteToBigQuery(TARGET_TABLE)
    )
\`\`\`

### When NOT to Use Dataflow
Dataflow has **no Always Free tier** and bills continuously while a streaming pipeline runs (vCPU + RAM + Streaming Engine units). **Do not** use Dataflow for simple SQL joins or raw event archival — use Pub/Sub BigQuery Subscriptions + dbt/SQL inside BigQuery instead! Reserve Dataflow for complex stateful streaming, custom Python/ML enrichment, or session windowing.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m3-l3-q1',
              prompt:
                'ShopFlow needs to land raw mobile clickstream JSON events from Cloud Pub/Sub directly into a BigQuery landing table with zero custom transformation and minimal operational cost. Which architecture is best?',
              options: [
                'Deploy a 10-node always-on Cloud Dataproc Spark Streaming cluster.',
                'Configure a native Cloud Pub/Sub BigQuery Subscription directly from the topic to the BigQuery table (no Dataflow compute needed).',
                'Spin up Cloud Composer to poll Pub/Sub every 10 seconds.',
                'Write events to Cloud SQL and export CSVs nightly.',
              ],
              answer: 1,
              explanation:
                'Pub/Sub BigQuery Subscriptions write messages directly into BigQuery without provisioning or paying for intermediate Dataflow or Spark Streaming workers.',
              tags: ['gcp-pubsub', 'gcp-bigquery', 'cloud-cost-control'],
            },
          ],
        },
        {
          type: 'text',
          md: `## 3. Cloud Dataproc (Managed Apache Spark)

Already have an existing PySpark codebase (from Phase 5)? **Cloud Dataproc** runs Apache Spark natively on GCP in two modes:
- **Ephemeral Clusters**: Spin up a cluster in ~90 seconds using cheap **Spot VMs** for secondary workers, read/write directly to GCS (never HDFS!), run your Spark job, and **delete the cluster immediately** when done!
- **Dataproc Serverless**: Submit PySpark batches directly with zero cluster provisioning or idle VM fees — GCP's direct equivalent of **AWS EMR Serverless**:

\`\`\`bash
# Submit a serverless PySpark batch on GCP (scales to zero when done!)
gcloud dataproc batches submit pyspark \\
  gs://shopflow-artifacts/jobs/curate_orders.py \\
  --region=us-central1 \\
  --deps-bucket=gs://shopflow-staging \\
  --service-account=dataproc-etl@shopflow-prod.iam.gserviceaccount.com \\
  -- --input=gs://shopflow-raw/orders/ --output=gs://shopflow-curated/orders/
\`\`\`

### Choosing Between Dataflow, Dataproc Serverless & BigQuery SQL

| Workload | Recommended GCP Engine | Why |
| :--- | :--- | :--- |
| **SQL transformations & dimensional modeling** | **BigQuery + dbt** | Fastest dev velocity, zero worker tuning, pushdown columnar execution |
| **Unified stateful streaming + event-time windows** | **Cloud Dataflow (Apache Beam)** | Native watermarks, session windows, serverless Streaming Engine autoscaling |
| **Existing PySpark jobs or massive DataFrame ETL** | **Dataproc Serverless** | Zero rewrite of Spark code, pure serverless scale-to-zero billing |
| **Zero-transform event archival to BigQuery / GCS** | **Pub/Sub Direct Subscription** | Lowest cost and operational surface — zero compute middleware |

## 4. Cloud Composer (Managed Apache Airflow) — Major Cost Warning!

**Cloud Composer** (Google's docs say it is evolving into a product called *Managed Service for Apache Airflow*; this course keeps the Composer name used by the API, Terraform and older tutorials) runs fully managed Apache Airflow on GKE Autopilot, integrating tightly with BigQuery, Dataflow, and Dataproc operators.

> **Cost Reality Check**: Because Cloud Composer maintains an always-on GKE control plane, Airflow scheduler, web server, and Cloud SQL metadata database, even the smallest environment costs **~$300–$400/month continuously** — with **no Always Free tier**!
> - **For learning / personal projects**: Develop Airflow DAGs locally via Docker (or Astro CLI), OR use **BigQuery Scheduled Queries** ($0 orchestration fee) and **Cloud Workflows / Cloud Scheduler** (pennies/month)!
> - **In production teams**: Cloud Composer pays for itself once you orchestrate dozens of multi-service dependencies where engineering hours cost far more than $350/month.

\`\`\`mermaid
flowchart LR
    Apps["ShopFlow Apps<br/>(Checkout & Clicks)"] --> PubSub["Cloud Pub/Sub<br/>(10 GB/mo Free)"]
    PubSub -->|"Zero-Code Archival"| GCS["Cloud Storage (GCS)<br/>Raw Zone"]
    PubSub -->|"Stateful Windowing &<br/>Enrichment"| Dataflow["Cloud Dataflow<br/>(Apache Beam)"]
    Dataflow --> BQ["BigQuery<br/>(Partitioned + Clustered)"]
    GCS -->|"Batch PySpark"| Dataproc["Dataproc Serverless<br/>(Scale-to-Zero)"]
    Dataproc --> BQ
    Orch["Orchestration:<br/>Cloud Composer (Prod) OR<br/>Cloud Workflows / Scheduled Queries (Lean)"] -.-> Dataflow & Dataproc & BQ
    BQ --> BI["Looker / Looker Studio"]
\`\`\`

## 5. Choosing the Right GCP Data Store (GCP PDE Exam Core!)

A classic GCP architecture question asks: *"Which Google Cloud database should hold this workload?"* Memorize this clean decision matrix:

| GCP Data Store | Data Model | Primary Workload | Scaling & Consistency | When to Pick It |
| :--- | :--- | :--- | :--- | :--- |
| **Cloud Storage (GCS)** | Object store (blobs/Parquet/Iceberg) | Raw data lake, ML artifacts, backups | Unlimited global/regional objects | Immutable Bronze/Silver lakehouse files & staging |
| **BigQuery** | Columnar OLAP Warehouse | Petabyte SQL analytics, BI, ML | Serverless; petabyte analytical scans | Analytical reporting, dbt marts, ad-hoc SQL |
| **Cloud SQL** | Managed Regional Relational (PostgreSQL / MySQL / SQL Server) | Transactional OLTP apps up to ~64 TB | Vertical scaling + read replicas; regional ACID | Standard e-commerce checkout DBs & application backends |
| **Cloud Spanner** | Globally Distributed Relational SQL | Mission-critical global OLTP requiring horizontal write scale | Horizontal multi-region ACID via **TrueTime** | Global banking ledgers, worldwide inventory needing 99.999% SLA |
| **Cloud Bigtable** | Wide-Column NoSQL (HBase-compatible) | Ultra-low-latency (< 10 ms) high-throughput time-series / IoT / ad-tech | Linear petabyte horizontal scale; single-row atomicity | 1M+ writes/sec sensor telemetry, real-time ML feature serving (design row keys to avoid monotonic timestamp hotspots!) |
| **Firestore** | Serverless Document NoSQL | Mobile/web app user state, real-time sync, catalogs | Automatic serverless scaling; offline mobile sync | Real-time mobile profiles, shopping carts, flexible JSON app docs |

## 6. GCP Data Governance & Privacy: Dataplex & Sensitive Data Protection (Cloud DLP)

As ShopFlow's datasets grow across GCS buckets and BigQuery projects, governance prevents the lake from turning into an undocumented swamp:
- **Dataplex Universal Catalog:** Centrally discovers, catalogs, and tags assets across BigQuery and GCS, runs **automated Data Quality scans** (null/uniqueness/range rules) and **data profiling**, tracks **end-to-end lineage** across BigQuery/Dataflow/Dataproc/Composer, and propagates unified IAM policies across storage zones.
- **Sensitive Data Protection (formerly Cloud DLP):** Automatically scans GCS files, BigQuery tables, and live Dataflow streams to classify 150+ PII infoTypes (emails, SSNs, credit cards, phone numbers) and apply **de-identification transformations** (masking, cryptographic tokenization, format-preserving encryption, or bucketing) *before* sensitive rows land in analyst-facing Gold marts!`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Never Leave Cloud Composer or Streaming Dataflow Running Overnight in a Personal Trial',
          md: 'A single forgotten **Cloud Composer** environment (~$10–$14/day) or a 4-worker streaming **Dataflow** pipeline can burn through your entire $300 GCP trial credit in two to three weeks. Always verify active environments with `gcloud composer environments list` and cancel streaming jobs with `gcloud dataflow jobs drain <JOB_ID>` after every lab!',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m3-l3-q2',
              prompt:
                'In Apache Beam / Cloud Dataflow, why does a mobile analytics pipeline group revenue by Event Time (with Watermarks and Allowed Lateness) instead of Processing Time?',
              options: [
                'Processing Time is not supported in Python.',
                'Offline or delayed mobile clients deliver events minutes after the purchase actually happened; Event Time assigns each purchase to the window when it occurred, while Watermarks + Allowed Lateness cleanly bound how long late arrivals are accepted.',
                'Event Time eliminates the need for Cloud Pub/Sub.',
                'Watermarks guarantee zero network latency.',
              ],
              answer: 1,
              explanation:
                'Event Time reflects real-world user activity regardless of network delays or backlog replays; Watermarks estimate completeness of a window and Allowed Lateness bounds late-data acceptance before dropping or side-outputting very old records.',
              tags: ['gcp-dataflow', 'apache-beam'],
            },
            {
              kind: 'mcq',
              id: 'p6-m3-l3-q3',
              prompt:
                'A solo data engineer wants to schedule 3 daily BigQuery SQL transformations in a personal GCP account without blowing their budget. Why is Cloud Composer a poor fit here?',
              options: [
                'Cloud Composer cannot run BigQuery SQL queries.',
                'Cloud Composer runs on dedicated always-on GKE + Cloud SQL infrastructure (~$300+/month minimum, no Always Free tier); BigQuery Scheduled Queries or Cloud Workflows accomplish this for $0–$1/month.',
                'Cloud Composer only works with Amazon Redshift.',
                'Cloud Composer requires manually compiling Apache Airflow in C++.',
              ],
              answer: 1,
              explanation:
                'Cloud Composer’s always-on infrastructure footprint makes sense for multi-team production DAG fleets, not 3 simple SQL schedules where BigQuery Scheduled Queries ($0 orchestration fee) or Cloud Workflows suffice.',
              tags: ['gcp-composer', 'cloud-cost-control'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-beam-window-simulator',
            kind: 'python',
            title: 'Simulate Apache Beam Event-Time Fixed Windowing & Allowed Lateness',
            difficulty: 'advanced',
            tags: ['gcp-dataflow', 'apache-beam', 'streaming-windowing'],
            xp: 180,
            prompt: `One of the best ways to internalize Cloud Dataflow / Apache Beam's streaming semantics is to implement a mini event-time windowing engine in Python!

Implement \`run_beam_fixed_windows(events: list[dict], window_size_sec: int, allowed_lateness_sec: int) -> dict\`.

Each event arrives **in processing order** and has:
- \`"event_ts"\`: integer Unix timestamp (seconds) when the purchase actually occurred (**Event Time**).
- \`"watermark_ts"\`: integer Unix timestamp representing the pipeline's current **Watermark** at the moment this event arrives.
- \`"amount"\`: float dollar amount.

Rules (faithful to Apache Beam Fixed Windows):
1. Each event belongs to the fixed window \`[win_start, win_end)\` where:
   - \`win_start = (event_ts // window_size_sec) * window_size_sec\`
   - \`win_end = win_start + window_size_sec\`
2. Classify each event based on \`watermark_ts\`:
   - **On-time**: \`watermark_ts < win_end\` -> include in window total.
   - **Late but accepted**: \`win_end <= watermark_ts <= win_end + allowed_lateness_sec\` -> include in window total AND increment \`"late_accepted_count"\`.
   - **Too late (dropped)**: \`watermark_ts > win_end + allowed_lateness_sec\` -> DO NOT add to window total; increment \`"dropped_count"\`.
3. Return a dict:
   - \`"window_totals"\`: dict mapping \`win_start\` (int) -> \`round(sum_of_accepted_amounts, 2)\` (include only windows that accepted at least 1 event).
   - \`"late_accepted_count"\`: int
   - \`"dropped_count"\`: int`,
            starter: `def run_beam_fixed_windows(
    events: list[dict], window_size_sec: int, allowed_lateness_sec: int
) -> dict:
    """Simulate Apache Beam fixed event-time windows with watermarks and allowed lateness."""
    # TODO: Bucket events by event_ts, check watermark_ts against win_end + allowed_lateness_sec
    return {
        "window_totals": {},
        "late_accepted_count": 0,
        "dropped_count": 0,
    }
`,
            hints: [
              'Compute win_start = (ev["event_ts"] // window_size_sec) * window_size_sec and win_end = win_start + window_size_sec.',
              'Check the three mutually exclusive watermark regions carefully: if watermark_ts > win_end + allowed_lateness_sec -> dropped; elif watermark_ts >= win_end -> late_accepted (and add amount); else -> on-time (and add amount).',
              'Round each value in window_totals to 2 decimal places at the end: {k: round(v, 2) for k, v in totals.items()}.',
            ],
            solution: `def run_beam_fixed_windows(
    events: list[dict], window_size_sec: int, allowed_lateness_sec: int
) -> dict:
    """Simulate Apache Beam fixed event-time windows with watermarks and allowed lateness."""
    totals: dict[int, float] = {}
    late_accepted = 0
    dropped = 0

    for ev in events:
        event_ts = ev["event_ts"]
        watermark_ts = ev["watermark_ts"]
        amount = ev["amount"]

        win_start = (event_ts // window_size_sec) * window_size_sec
        win_end = win_start + window_size_sec

        if watermark_ts > win_end + allowed_lateness_sec:
            dropped += 1
            continue

        if watermark_ts >= win_end:
            late_accepted += 1

        totals[win_start] = totals.get(win_start, 0.0) + amount

    return {
        "window_totals": {k: round(v, 2) for k, v in totals.items()},
        "late_accepted_count": late_accepted,
        "dropped_count": dropped,
    }
`,
            solutionExplanation: `Notice how clean Apache Beam's streaming model actually is under the hood: **Event Time** determines *which* fixed window an event belongs to (\`event_ts // window_size_sec\`), while the **Watermark** determines *when* the window closes and whether an out-of-order mobile event is on-time, late-but-allowed (triggering a window pane update), or expired past \`win_end + allowed_lateness_sec\` (dropped or routed to a dead-letter side output).`,
            tests: [
              {
                name: 'Handles on-time, late-accepted, and dropped events across two 60-second windows',
                code: `events = [
    {"event_ts": 10,  "watermark_ts": 20,  "amount": 50.0},   # [0, 60) on-time
    {"event_ts": 45,  "watermark_ts": 55,  "amount": 25.5},   # [0, 60) on-time
    {"event_ts": 70,  "watermark_ts": 75,  "amount": 100.0},  # [60, 120) on-time
    {"event_ts": 30,  "watermark_ts": 80,  "amount": 14.5},   # [0, 60) late: 60 <= 80 <= 90 -> accepted!
    {"event_ts": 15,  "watermark_ts": 91,  "amount": 999.0},  # [0, 60) too late: 91 > 90 -> dropped!
]
res = run_beam_fixed_windows(events, window_size_sec=60, allowed_lateness_sec=30)
assert res["window_totals"] == {0: 90.0, 60: 100.0}, f"Got {res['window_totals']}"
assert res["late_accepted_count"] == 1, f"Expected 1 late accepted, got {res['late_accepted_count']}"
assert res["dropped_count"] == 1, f"Expected 1 dropped, got {res['dropped_count']}"`,
              },
              {
                name: 'Boundary watermark exactly equal to win_end + allowed_lateness is accepted; exact win_end is late',
                code: `events = [
    {"event_ts": 120, "watermark_ts": 180, "amount": 10.0},  # [120, 180), wm == 180 -> late accepted
    {"event_ts": 125, "watermark_ts": 210, "amount": 20.0},  # [120, 180), wm == 210 (exact boundary) -> late accepted
    {"event_ts": 130, "watermark_ts": 211, "amount": 30.0},  # [120, 180), wm == 211 -> dropped
]
res = run_beam_fixed_windows(events, window_size_sec=60, allowed_lateness_sec=30)
assert res["window_totals"] == {120: 30.0}, f"Got {res['window_totals']}"
assert res["late_accepted_count"] == 2
assert res["dropped_count"] == 1`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Provisioning Cloud Composer (~$300–$400/month minimum) for a hobby project or two simple BigQuery SQL scripts instead of using BigQuery Scheduled Queries or Cloud Workflows.',
        'Leaving Dataproc clusters running 24/7 instead of using ephemeral job-scoped clusters or Dataproc Serverless.',
        'Building a costly Dataflow streaming job just to copy raw Pub/Sub JSON into BigQuery when a zero-code Pub/Sub BigQuery Subscription handles it directly.',
        'Using Processing Time instead of Event Time in Apache Beam streaming pipelines, distorting metrics whenever mobile clients reconnect late or queues backfill.',
      ],
      troubleshooting: [
        {
          problem: 'Cloud Dataflow streaming pipeline backlog grows continuously and workers max out.',
          fix: 'Check for hot keys in `GroupByKey` (add key salting / `Combine.perKey` fanout), verify Streaming Engine is enabled, and check `max_num_workers` limits and GCP CPU quotas in that Region.',
        },
        {
          problem: 'Dataproc Spark job fails reading GCS paths with `403 Access Denied`.',
          fix: 'Verify the Dataproc cluster’s attached Service Account has `roles/storage.objectViewer` (and `objectCreator` for output buckets) and that the Compute Engine OAuth scopes include `cloud-platform`.',
        },
      ],
      references: [
        {
          title: 'Cloud Pub/Sub Documentation & BigQuery Subscriptions',
          url: 'https://cloud.google.com/pubsub/docs/bigquery',
          publisher: 'Google Cloud',
        },
        {
          title: 'Cloud Dataflow & Apache Beam Programming Model',
          url: 'https://cloud.google.com/dataflow/docs/concepts/beam-programming-model',
          publisher: 'Google Cloud',
        },
        {
          title: 'Dataproc Serverless for Spark Documentation',
          url: 'https://cloud.google.com/dataproc-serverless/docs/overview',
          publisher: 'Google Cloud',
        },
        {
          title: 'Cloud Composer Pricing & Architecture',
          url: 'https://cloud.google.com/composer/pricing',
          publisher: 'Google Cloud',
        },
        {
          title: 'Google Cloud Datastream (Serverless CDC) Overview',
          url: 'https://cloud.google.com/datastream/docs/overview',
          publisher: 'Google Cloud',
        },
        {
          title: 'Dataplex Universal Catalog Documentation',
          url: 'https://cloud.google.com/dataplex/docs/introduction',
          publisher: 'Google Cloud',
        },
        {
          title: 'Sensitive Data Protection (Cloud DLP) Documentation',
          url: 'https://cloud.google.com/sensitive-data-protection/docs',
          publisher: 'Google Cloud',
        },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p6-m3-q1',
      prompt: 'Which four internal Google technologies form the foundation of BigQuery’s serverless architecture?',
      options: [
        'EC2, S3, EBS, and Redshift',
        'Dremel (execution engine), Colossus (distributed storage), Jupiter (petabit network), and Borg (compute orchestration)',
        'HDFS, YARN, MapReduce, and ZooKeeper',
        'OneLake, Spark Pools, Direct Lake, and Entra ID',
      ],
      answer: 1,
      explanation: 'BigQuery combines Dremel (tree execution), Colossus (Capacitor columnar storage), Jupiter (high-bisection network), and Borg (slot orchestration).',
      tags: ['gcp-bigquery'],
    },
    {
      kind: 'mcq',
      id: 'p6-m3-q2',
      prompt: 'What is Google Cloud BigQuery’s Always Free monthly allowance (also available with zero credit card in the BigQuery Sandbox)?',
      options: [
        '100 GiB queries and 1 GiB storage',
        '1 TiB of query processing and 10 GiB of active storage per month',
        '10 TiB of query processing and 1 TiB of storage per month',
        'Unlimited queries for 30 days only',
      ],
      answer: 1,
      explanation: 'Every BigQuery project (including the no-credit-card BigQuery Sandbox) receives the first 1 TiB of On-Demand query scanning and 10 GiB of active storage free each month.',
      tags: ['bigquery-sandbox', 'gcp-free-tier'],
    },
    {
      kind: 'fill',
      id: 'p6-m3-q3',
      prompt: 'BigQuery’s On-Demand compute rate in US regions is $___ per TiB of data processed (after the 1 TiB/month free tier).',
      answers: [['6.25']],
      explanation: 'BigQuery On-Demand pricing in US regions is $6.25 per TiB scanned (10 MiB minimum per referenced table).',
      tags: ['bigquery-pricing'],
    },
    {
      kind: 'truefalse',
      id: 'p6-m3-q4',
      prompt: 'In BigQuery, if a table partition is not modified for 90 consecutive days, its storage price automatically drops by roughly 50% with no loss of query speed or availability.',
      answer: true,
      explanation: 'True. BigQuery automatically transitions untouched partitions (90+ consecutive days without edits) to Long-Term Storage at half price with identical performance.',
      tags: ['bigquery-pricing'],
    },
    {
      kind: 'mcq',
      id: 'p6-m3-q5',
      prompt: 'Which BigQuery table option prevents analysts from accidentally running expensive full-table scans by rejecting any query that omits a constant predicate on the partition column?',
      options: [
        '`allow_large_results = false`',
        '`require_partition_filter = true`',
        '`enable_clustering = strict`',
        '`force_long_term_storage = true`',
      ],
      answer: 1,
      explanation: 'Setting `require_partition_filter = true` forces every query against the table to include a partition-pruning `WHERE` predicate or fail cleanly at $0 cost.',
      tags: ['bigquery-partitioning', 'cloud-cost-control'],
    },
    {
      kind: 'mcq',
      id: 'p6-m3-q6',
      prompt: 'How many columns can you specify in a BigQuery `CLUSTER BY` clause, and does column order matter?',
      options: [
        'Up to 4 columns, and order matters significantly — put the most frequently filtered column first.',
        'Unlimited columns, and order does not matter.',
        'Only 1 column, which must be a DATE.',
        'Up to 2 columns, ordered alphabetically.',
      ],
      answer: 0,
      explanation: 'BigQuery supports up to 4 clustering columns; data is sorted hierarchically in the exact order listed, so placing the most selective/common filter column first maximizes block pruning.',
      tags: ['bigquery-clustering'],
    },
    {
      kind: 'mcq',
      id: 'p6-m3-q7',
      prompt: 'Which GCS feature automatically moves objects between Standard, Nearline, Coldline, and Archive based on actual access patterns (similar to S3 Intelligent-Tiering)?',
      options: ['Uniform Bucket-Level Access', 'GCS Autoclass', 'Cloud NAT', 'BigLake'],
      answer: 1,
      explanation: 'GCS Autoclass automatically transitions objects to colder or warmer classes based on access without manual lifecycle age rules.',
      tags: ['gcp-gcs'],
    },
    {
      kind: 'mcq',
      id: 'p6-m3-q8',
      prompt: 'What is the main conceptual advantage of Cloud Dataflow’s Apache Beam programming model?',
      options: [
        'It only runs SQL queries inside BigQuery.',
        'One unified API (`PCollection`, `PTransform`, Event-Time Windowing, Watermarks) executes identically across both bounded batch datasets and unbounded streaming pipelines.',
        'It is completely free forever for continuous 24/7 streaming.',
        'It replaces IAM with SSH keys.',
      ],
      answer: 1,
      explanation: 'Apache Beam unifies batch and stream processing so engineers avoid maintaining two divergent codebases while properly handling out-of-order Event Time data.',
      tags: ['gcp-dataflow', 'apache-beam'],
    },
    {
      kind: 'fill',
      id: 'p6-m3-q9',
      prompt: 'In Apache Beam / Dataflow, a ___ is the engine’s heuristic estimate of progress in Event Time that signals when a window can safely emit results.',
      answers: [['watermark', 'watermarks']],
      explanation: 'A Watermark tracks event-time completeness so the streaming engine knows when to trigger window calculations and classify subsequent records as late data.',
      tags: ['apache-beam', 'gcp-dataflow'],
    },
    {
      kind: 'mcq',
      id: 'p6-m3-q10',
      prompt: 'When moving an existing PySpark ETL pipeline to Google Cloud, which option lets you run Spark batch jobs with zero cluster creation or idle VM billing?',
      options: ['Cloud Composer', 'Dataproc Serverless', 'Cloud SQL', 'BigQuery Sandbox'],
      answer: 1,
      explanation: 'Dataproc Serverless runs Spark batches directly without provisioning or tearing down persistent GCE clusters (GCP’s counterpart to AWS EMR Serverless).',
      tags: ['gcp-dataproc'],
    },
    {
      kind: 'truefalse',
      id: 'p6-m3-q11',
      prompt: 'Cloud Composer (managed Apache Airflow) includes a permanent Always Free tier suitable for running small personal Airflow projects 24/7 at $0.',
      answer: false,
      explanation: 'False! Cloud Composer runs on dedicated GKE and Cloud SQL infrastructure with no Always Free tier and typically costs ~$300+/month even when idle.',
      tags: ['gcp-composer', 'cloud-cost-control'],
    },
    {
      kind: 'mcq',
      id: 'p6-m3-q12',
      prompt: 'What is the correct BigQuery GoogleSQL syntax for truncating `order_date` to the first day of its month?',
      options: [
        '`DATE_TRUNC(\'month\', order_date)`',
        '`DATE_TRUNC(order_date, MONTH)`',
        '`TRUNC_DATE(MONTH, order_date)`',
        '`MONTH_START(order_date)`',
      ],
      answer: 1,
      explanation: 'Unlike PostgreSQL (`DATE_TRUNC(\'month\', order_date)`), BigQuery puts the date expression FIRST and the unquoted date part SECOND: `DATE_TRUNC(order_date, MONTH)`.',
      tags: ['bigquery-sql-dialect'],
    },
  ],
  assignment: {
    title: 'BigQuery FinOps Audit: Inspect Simulated `INFORMATION_SCHEMA.JOBS_BY_PROJECT`',
    md: `In real GCP production environments, BigQuery automatically logs every query job — including \`total_bytes_billed\`, \`user_email\`, \`statement_type\`, and \`cache_hit\` — into \`INFORMATION_SCHEMA.JOBS_BY_PROJECT\`. Write a SQL FinOps report over a simulated jobs table to surface ShopFlow's top spenders, calculate On-Demand query cost at **$6.25 / TiB**, and flag users who triggered unguarded large scans (> 50 GiB).`,
    exercise: {
      id: 'p6-ex-m3-bq-query-log-audit-sql',
      kind: 'sql',
      title: 'Audit BigQuery Query Logs for On-Demand Spend & Runaway Scans',
      difficulty: 'intermediate',
      tags: ['gcp-bigquery', 'bigquery-pricing', 'finops', 'sql-aggregation'],
      xp: 170,
      datasets: [],
      setup: `CREATE TABLE bq_jobs_by_project (
  job_id TEXT PRIMARY KEY,
  creation_date DATE NOT NULL,
  user_email TEXT NOT NULL,
  statement_type TEXT NOT NULL,
  cache_hit BOOLEAN NOT NULL,
  total_bytes_billed BIGINT NOT NULL
);

-- 1 GiB = 1073741824 bytes; 1 TiB = 1099511627776 bytes
INSERT INTO bq_jobs_by_project VALUES
  ('job-01', '2026-03-02', 'alice@shopflow.io', 'SELECT', FALSE, 1099511627776), -- 1.0 TiB (1024 GiB) -> >50 GiB
  ('job-02', '2026-03-03', 'alice@shopflow.io', 'SELECT', TRUE,              0), -- cached -> $0
  ('job-03', '2026-03-05', 'alice@shopflow.io', 'SELECT', FALSE, 2199023255552), -- 2.0 TiB (2048 GiB) -> >50 GiB
  ('job-04', '2026-03-04', 'bob@shopflow.io',   'SELECT', FALSE,   32212254720), -- 30 GiB
  ('job-05', '2026-03-06', 'bob@shopflow.io',   'SELECT', FALSE,   42949672960), -- 40 GiB
  ('job-06', '2026-03-07', 'bob@shopflow.io',   'CREATE_TABLE', FALSE,       0), -- DDL -> excluded
  ('job-07', '2026-03-08', 'carol@shopflow.io', 'SELECT', FALSE,  107374182400), -- 100 GiB -> >50 GiB
  ('job-08', '2026-03-09', 'carol@shopflow.io', 'SELECT', FALSE,  107374182400), -- 100 GiB -> >50 GiB
  ('job-09', '2026-03-10', 'carol@shopflow.io', 'SELECT', TRUE,              0), -- cached
  ('job-10', '2026-02-28', 'alice@shopflow.io', 'SELECT', FALSE, 5497558138880); -- Feb -> excluded
`,
      prompt: `Query \`bq_jobs_by_project\` for **March 2026** (\`creation_date >= DATE '2026-03-01' AND creation_date < DATE '2026-04-01'\`) and include ONLY \`statement_type = 'SELECT'\`.

Group by \`user_email\` and return these exact columns:
- \`user_email\`
- \`query_count\`: total March \`SELECT\` queries (including cache hits!)
- \`cache_hit_count\`: count of queries where \`cache_hit = TRUE\`
- \`total_gib_billed\`: \`ROUND(SUM(total_bytes_billed)::numeric / 1073741824.0, 2)\`
- \`estimated_cost_usd\`: \`ROUND((SUM(total_bytes_billed)::numeric / 1099511627776.0) * 6.25, 2)\`
- \`large_scan_violations\`: count of queries where \`total_bytes_billed > 53687091200\` (50 GiB guardrail!)

Order by \`estimated_cost_usd DESC, user_email ASC\`.`,
      starter: `SELECT
  user_email
  -- TODO: query_count, cache_hit_count, total_gib_billed, estimated_cost_usd, large_scan_violations
FROM bq_jobs_by_project
WHERE creation_date >= DATE '2026-03-01'
  AND creation_date < DATE '2026-04-01'
  AND statement_type = 'SELECT'
GROUP BY user_email
-- TODO: order by estimated_cost_usd DESC, user_email ASC
;
`,
      hints: [
        'Use `SUM(CASE WHEN cache_hit THEN 1 ELSE 0 END)` (or PostgreSQL `COUNT(*) FILTER (WHERE cache_hit)`) for `cache_hit_count`, and similarly for `large_scan_violations` where `total_bytes_billed > 53687091200`.',
        'Cast `SUM(total_bytes_billed)::numeric` before dividing by `1073741824.0` (1 GiB) and `1099511627776.0` (1 TiB) so PostgreSQL retains exact decimal precision.',
        'Multiply billed TiB by `6.25` and wrap in `ROUND(..., 2)`.',
      ],
      solution: `SELECT
  user_email,
  COUNT(*) AS query_count,
  SUM(CASE WHEN cache_hit THEN 1 ELSE 0 END) AS cache_hit_count,
  ROUND(SUM(total_bytes_billed)::numeric / 1073741824.0, 2) AS total_gib_billed,
  ROUND((SUM(total_bytes_billed)::numeric / 1099511627776.0) * 6.25, 2) AS estimated_cost_usd,
  SUM(CASE WHEN total_bytes_billed > 53687091200 THEN 1 ELSE 0 END) AS large_scan_violations
FROM bq_jobs_by_project
WHERE creation_date >= DATE '2026-03-01'
  AND creation_date < DATE '2026-04-01'
  AND statement_type = 'SELECT'
GROUP BY user_email
ORDER BY estimated_cost_usd DESC, user_email ASC;
`,
      solutionExplanation: `Every real GCP FinOps dashboard runs an almost identical query against \`region-us.INFORMATION_SCHEMA.JOBS_BY_PROJECT\`. Notice two BigQuery truths revealed by the results: **cached queries (\`cache_hit = TRUE\`) cost $0**, and monitoring \`large_scan_violations\` (> 50 GiB) immediately pinpoints which analysts or service accounts are running unpartitioned queries and need \`maximum_bytes_billed\` guardrails.`,
      checks: [
        {
          type: 'resultMatches',
          name: 'BigQuery March 2026 per-user scan cost and guardrail violations match expected',
          ordered: true,
          expected: `SELECT
  user_email,
  COUNT(*) AS query_count,
  SUM(CASE WHEN cache_hit THEN 1 ELSE 0 END) AS cache_hit_count,
  ROUND(SUM(total_bytes_billed)::numeric / 1073741824.0, 2) AS total_gib_billed,
  ROUND((SUM(total_bytes_billed)::numeric / 1099511627776.0) * 6.25, 2) AS estimated_cost_usd,
  SUM(CASE WHEN total_bytes_billed > 53687091200 THEN 1 ELSE 0 END) AS large_scan_violations
FROM bq_jobs_by_project
WHERE creation_date >= DATE '2026-03-01'
  AND creation_date < DATE '2026-04-01'
  AND statement_type = 'SELECT'
GROUP BY user_email
ORDER BY estimated_cost_usd DESC, user_email ASC;`,
        },
      ],
    },
  },
};
