import type { Lesson } from '../../types';
import { md } from './md';

const olapExpected = md`
SELECT
  CASE WHEN GROUPING(o.channel) = 1 THEN 'ALL CHANNELS' ELSE o.channel END AS channel,
  CASE WHEN GROUPING(coalesce(p.category, 'Uncategorized')) = 1 THEN 'ALL CATEGORIES' ELSE coalesce(p.category, 'Uncategorized') END AS category,
  count(DISTINCT o.order_id) AS orders,
  sum(oi.quantity) AS units,
  round(sum(oi.quantity * oi.unit_price * (1 - oi.discount)), 2) AS net_revenue
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
JOIN products p     ON p.product_id = oi.product_id
WHERE o.status = 'delivered'
  AND o.order_ts >= TIMESTAMPTZ '2025-01-01 00:00:00+00'
  AND o.order_ts <  TIMESTAMPTZ '2026-01-01 00:00:00+00'
GROUP BY ROLLUP (o.channel, coalesce(p.category, 'Uncategorized'))
ORDER BY GROUPING(o.channel), channel, GROUPING(coalesce(p.category, 'Uncategorized')), category
`;

const lesson: Lesson = {
  id: 'p4-warehouses-lakes-lakehouses',
  title: 'OLAP, data warehouses, data lakes and lakehouses',
  summary:
    'How analytical engines (OLAP) differ from transactional databases (OLTP), and how data warehouses, data lakes and modern open lakehouses compare in architecture, cost and trade-offs.',
  minutes: 85,
  objectives: [
    'Contrast OLTP and OLAP workloads across query shape, storage layout, latency and schema design',
    'Explain how modern cloud data warehouses decouple storage from compute and eliminate ETL vs BI contention',
    'Describe the strengths of data lakes and the four failure modes of raw directory-based lakes',
    'Explain how Open Table Formats (Apache Iceberg, Delta Lake, Apache Hudi) power the Data Lakehouse architecture',
    'Write multi-dimensional OLAP aggregation queries with GROUP BY ROLLUP and GROUPING() in PostgreSQL',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## OLTP vs OLAP: two completely different jobs

Why don't companies simply run every dashboard straight against their application's PostgreSQL database? Because **running an application** and **analysing a business** pull a database in opposite directions:

| Dimension | OLTP (Online Transaction Processing) | OLAP (Online Analytical Processing) |
|---|---|---|
| **Job** | Power the live app (checkout, login, payments) | Answer business questions, dashboards, ML features |
| **Typical query** | Read or update **1–10 rows** by primary key (\`WHERE order_id = 1001\`) | Scan **millions of rows**, aggregate 3–5 columns (\`SUM(amount) GROUP BY month, category\`) |
| **Users / concurrency** | Thousands of concurrent shoppers | Tens to hundreds of analysts and scheduled jobs |
| **Latency target** | Single-digit milliseconds | Sub-second to a few minutes |
| **Optimal storage** | **Row-oriented** + B-Tree indexes (fast point lookups & single-row updates) | **Columnar** (Parquet / micro-partitions) + vectorised execution |
| **Schema style** | Highly normalised (3NF) to prevent write anomalies | Denormalised / dimensional (Star Schema) for fast joins and clarity |
| **Examples** | PostgreSQL, MySQL, SQL Server, DynamoDB | Snowflake, BigQuery, Redshift, ClickHouse, DuckDB, Trino |

When an analyst runs an OLAP scan on PineCart's OLTP database, PostgreSQL has to read full rows across millions of disk pages, evicting hot checkout pages from RAM and slowing down real customers. Separating analytical storage from operational storage solves this — and over the past 30 years three main analytical architectures have evolved: **data warehouses**, **data lakes**, and **data lakehouses**.

## Data warehouses: curated, SQL-first and decoupled

A **data warehouse** is an OLAP database designed for structured, curated data with **schema-on-write** (you define tables and types up front), strong **ACID transactions**, SQL analytics and governance.

Early warehouses (Teradata, Netezza, legacy Amazon Redshift) used a **shared-nothing** architecture: each compute node owned its own local disks. If you ran out of storage, you had to buy more compute nodes — and reshuffle terabytes across the cluster. Worse, a heavy nightly ETL job competed directly for CPU with morning BI dashboards.

Modern **cloud data warehouses** (Snowflake, Google BigQuery, Amazon Redshift Serverless) broke that bottleneck with **decoupled storage and compute**:

- All table data lives in **centralised cloud object storage** (internally stored as columnar micro-partitions).
- **Compute clusters are stateless and independent.** PineCart runs an \`ETL_WH\` cluster for nightly dbt builds and a separate \`BI_WH\` cluster for Looker/Metabase dashboards — both reading the exact same tables with **zero resource contention**. When nobody is querying at 2 a.m., compute suspends to zero and you pay only for cheap object storage.

\`\`\`mermaid
flowchart TB
  subgraph CloudDW["Modern Cloud Data Warehouse (Decoupled Storage & Compute)"]
    direction TB
    SVC["Control Plane: Query Optimiser · Metadata · Security · Caching"]
    subgraph Compute["Independent Stateless Compute Clusters"]
      direction LR
      C1["ETL Cluster<br/>(runs dbt nightly, auto-suspends)"]
      C2["BI Cluster<br/>(serves dashboards, scales out)"]
      C3["Ad-hoc / DS Cluster<br/>(isolated heavy scans)"]
    end
    ST[("Centralised Columnar Storage<br/>(Micro-partitions on Cloud Object Storage)")]
    SVC --> C1 & C2 & C3
    C1 & C2 & C3 --> ST
  end
\`\`\`

**Strengths:** blazing-fast SQL, minimal operations, strong RBAC/governance, instant zero-copy cloning and time travel.
**Limitations:** proprietary internal storage format (lock-in unless using external/Iceberg tables), poor fit for unstructured data (images, audio, raw PDFs for ML), and costs can spike fast if runaway queries go unmonitored.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-decoupled-dw',
          prompt: 'Why does decoupling storage from compute in a cloud data warehouse prevent heavy nightly ELT jobs from slowing down analysts\' morning BI dashboards?',
          options: [
            'Because decoupled warehouses store data as CSV files',
            'Because ELT and BI run on separate, independent compute clusters that share the same underlying cloud storage without fighting for CPU or memory',
            'Because cloud warehouses forbid running SQL queries at night',
            'Because decoupled warehouses eliminate columnar compression',
          ],
          answer: 1,
          explanation:
            'With **decoupled storage and compute**, each workload gets its own stateless compute cluster reading from central storage. Scaling or suspending one cluster has zero impact on the others.',
          tags: ['data-warehouse', 'olap'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-oltp-vs-olap',
          prompt: 'Row-oriented B-Tree storage is ideal for OLAP queries that sum 2 columns across 500 million rows.',
          answer: false,
          explanation:
            'Row-oriented storage excels at OLTP point lookups and single-row updates. Wide analytical aggregations (OLAP) are dramatically faster on **columnar** storage, which skips unused columns and compresses homogeneous values tightly.',
          tags: ['olap', 'oltp'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Data lakes: cheap, open and flexible — until they rot

As companies began collecting clickstreams, raw API JSON, server logs and images for machine learning, loading everything into a proprietary warehouse grew expensive and rigid. The **data lake** emerged: dump *any* file (Parquet, JSON, CSV, images, audio) into cheap cloud object storage (**Amazon S3**, **Google Cloud Storage**, **Azure Data Lake Storage**), and apply structure only when reading (**schema-on-read**).

In a classic Hive-style data lake, a "table" is literally just a directory path (\`s3://pinecart-lake/orders/dt=2026-11-30/\`) registered in a metastore.

### Why traditional data lakes fail (the "data swamp")
Cheap storage hid four painful engineering flaws:

1. **No ACID transactions (dirty reads):** if a Spark job writing 40 Parquet files crashes after file 22, those 22 files are immediately visible in the directory. Downstream dashboards read corrupt, half-written totals!
2. **No safe \`UPDATE\` or \`DELETE\`:** object storage objects are **immutable**. Deleting a single customer's rows for a GDPR erasure request means locating every file containing that customer, rewriting entire multi-hundred-megabyte Parquet files, and hoping nobody queries the directory mid-swap.
3. **Slow file listing (\`LIST\` overhead):** planning a query requires recursively listing thousands of directories and millions of objects on S3 — sometimes taking longer than the query itself.
4. **Rigid physical partitioning:** changing a table from daily to monthly partitioning means rewriting the entire historical dataset and updating every query that hard-coded the partition column.

Without governance, lakes quickly devolved into **data swamps** — cheap buckets of untrusted files nobody dared use for finance. Teams ended up running a **two-tier architecture**: a Data Lake for raw/ML data *plus* a Data Warehouse for BI — paying to copy, sync and maintain two separate platforms!

## Data lakehouses: open storage meets warehouse reliability

The **data lakehouse** unites both worlds: keep your data in **open Parquet files on cheap cloud object storage**, and put an **Open Table Format (OTF)** — **Apache Iceberg**, **Delta Lake**, or **Apache Hudi** — on top of those files.

How does an Open Table Format turn dumb files in S3 into an ACID table? Instead of defining a table as "whatever files happen to sit in this folder", an OTF defines a table as a **versioned metadata tree (transaction log / snapshots)**:

- Every commit (\`INSERT\`, \`UPDATE\`, \`DELETE\`, \`MERGE\`, compaction) writes new immutable Parquet files, creates a new metadata snapshot listing the exact active files (with column min/max statistics!), and performs a **single atomic pointer swap** in the catalog (e.g., REST Catalog, AWS Glue, Unity Catalog, Polaris).
- **Readers see snapshot isolation:** a crashed writer's half-written files are never referenced by any committed snapshot — dirty reads disappear completely.
- **Time travel & rollback:** older snapshots stay around until expired, so you can query the table *as of yesterday at 08:00* or roll back a bad pipeline run instantly.
- **Zero \`LIST\` calls:** query planners read the compact metadata manifests instead of scanning S3 directories.
- **Multi-engine freedom:** Spark, DuckDB, Trino, Flink, Snowflake and BigQuery can all read (and increasingly write) the **same** Iceberg or Delta table without copying data!

\`\`\`mermaid
flowchart TB
  subgraph DW["Data Warehouse"]
    direction TB
    dw_e["Built-in SQL Engine"] --> dw_s[("Proprietary Managed<br/>Columnar Storage")]
  end
  subgraph DL["Traditional Data Lake"]
    direction TB
    dl_e["Spark / Trino / ML"] --> dl_s[("Raw Object Storage Directories<br/>(No ACID, slow LIST, fragile writes)")]
  end
  subgraph LH["Modern Data Lakehouse"]
    direction TB
    lh_e["Multiple Engines:<br/>DuckDB · Spark · Trino · Snowflake · ML"]
    lh_m["Open Table Format + Catalog<br/>(Apache Iceberg / Delta Lake:<br/>ACID · Snapshots · Time Travel · Schema Evolution)"]
    lh_s[("Open Columnar Files (Parquet + Zstd)<br/>on Cloud Object Storage (S3 / GCS / ADLS)")]
    lh_e --> lh_m --> lh_s
  end
\`\`\`

### Choosing honestly: when NOT to build a lakehouse
More architecture is **not** better architecture:

- **< 100 GB, 1–5 analysts:** a PostgreSQL read replica or **DuckDB** querying Parquet files directly on a single machine (even an 8 GB Ryzen 3 laptop!) is faster, free and takes zero infrastructure to operate.
- **100 GB – 50 TB, SQL-centric BI team:** a managed **cloud data warehouse** (BigQuery, Snowflake) lets a small team move fast with almost zero ops overhead — and both now support open Iceberg tables when you outgrow proprietary storage.
- **Large scale, mixed SQL + Python/ML + streaming, or multi-engine / zero lock-in requirements:** a **lakehouse** (Parquet + Iceberg/Delta + open catalog) eliminates the two-tier lake+warehouse duplication.

> **Cost-control tip for learners:** you never need a paid cloud account to practise these architectures. Locally on macOS or Linux (8 GB RAM), **DuckDB** queries Parquet and Iceberg locally in-process, **PostgreSQL** practises OLAP SQL (\`ROLLUP\`, \`CUBE\`, \`GROUPING SETS\`, window functions), and an open-source S3-compatible store emulates S3 in a small Docker container with zero cloud spend. The course's one choice is **RustFS** (Apache-2.0, pinned image, setup in the SETUP guide). MinIO's community edition was archived in 2026, so it is not used here, although plenty of companies still run it.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-otf-acid',
          prompt: 'How does an Open Table Format like Apache Iceberg or Delta Lake prevent readers from seeing half-written files when a writer crashes mid-job?',
          options: [
            'By locking the entire S3 bucket so nobody can read during writes',
            'By defining the table via atomic metadata snapshots — uncommitted files are never referenced by the current snapshot pointer',
            'By converting all Parquet files back to CSV',
            'By disabling parallel writers',
          ],
          answer: 1,
          explanation:
            'Writers create new Parquet files first and only flip the catalog\'s current metadata pointer once every file succeeds. If a job crashes halfway, the pointer never moves and readers keep seeing the clean previous snapshot.',
          tags: ['lakehouse', 'open-table-formats'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-right-size-arch',
          prompt: 'A 10-person startup has 15 GB of order data in PostgreSQL and two analysts running daily SQL reports. What is the smartest analytical setup right now?',
          options: [
            'Deploy a 20-node Spark cluster, Kafka and an enterprise Iceberg catalog',
            'A PostgreSQL read replica or single-node DuckDB over Parquet — cheap, fast and nearly zero ops',
            'Export daily XML files to SFTP for Excel',
            'Store all tables in two separate cloud warehouses for redundancy',
          ],
          answer: 1,
          explanation:
            '15 GB easily fits on a single machine (and comfortably in Parquet under 3 GB). Starting with a read replica or DuckDB avoids premature distributed complexity and cloud spend until scale actually demands it.',
          tags: ['data-architecture', 'lakehouse', 'data-warehouse'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Hands-on OLAP: multi-dimensional rollups in SQL

One hallmark of OLAP queries is slicing a metric across multiple dimensions **and** producing subtotals and a grand total in a single scan — instead of running three separate \`GROUP BY\` queries and stitching them together with \`UNION ALL\`.

PostgreSQL supports the SQL-standard OLAP extensions \`GROUP BY ROLLUP (...)\`, \`CUBE (...)\` and \`GROUPING SETS (...)\`:

\`\`\`sql
SELECT
  CASE WHEN GROUPING(channel) = 1 THEN 'ALL CHANNELS' ELSE channel END AS channel,
  CASE WHEN GROUPING(category) = 1 THEN 'ALL CATEGORIES' ELSE category END AS category,
  sum(revenue) AS total_revenue
FROM ...
GROUP BY ROLLUP (channel, category);
\`\`\`

Why use **\`GROUPING(col)\`** instead of \`COALESCE(category, 'ALL CATEGORIES')\`? Because a real column can legitimately contain \`NULL\` values! (In our \`ecommerce\` dataset, the Gift Card product has \`category IS NULL\`.) \`GROUPING(col)\` returns \`1\` **only** for synthetic subtotal rows generated by \`ROLLUP\`/\`CUBE\`, and \`0\` for real data rows (even when their value is \`NULL\`) — cleanly separating "missing category" from "subtotal across all categories".
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-olap-rollup-analytics',
        title: 'Multi-dimensional OLAP revenue rollup by channel and category',
        difficulty: 'intermediate',
        tags: ['olap', 'sql-rollup', 'sql-aggregation', 'ecommerce'],
        datasets: ['ecommerce'],
        prompt: md`
PineCart's executive dashboard needs a **2025 delivered-revenue rollup** across \`orders.channel\` and \`products.category\` in a single OLAP query over the \`ecommerce\` dataset (\`orders\`, \`order_items\`, \`products\`).

Write one \`SELECT\` query with these exact rules:

1. Include only \`orders\` with \`status = 'delivered'\` and \`order_ts\` in calendar year **2025 UTC**: \`order_ts >= TIMESTAMPTZ '2025-01-01 00:00:00+00'\` and \`order_ts < TIMESTAMPTZ '2026-01-01 00:00:00+00'\`.
2. Replace any real \`NULL\` product category with \`'Uncategorized'\` (hint: \`coalesce(p.category, 'Uncategorized')\`).
3. Use \`GROUP BY ROLLUP (o.channel, coalesce(p.category, 'Uncategorized'))\` to produce:
   - every \`(channel, category)\` detail row,
   - one subtotal row per \`channel\` (where \`category\` displays \`'ALL CATEGORIES'\`),
   - one grand total row (where \`channel\` displays \`'ALL CHANNELS'\` and \`category\` displays \`'ALL CATEGORIES'\`).
4. Return exactly these 5 columns:
   - \`channel\`
   - \`category\`
   - \`orders\` — \`count(DISTINCT o.order_id)\`
   - \`units\` — \`sum(oi.quantity)\`
   - \`net_revenue\` — \`round(sum(oi.quantity * oi.unit_price * (1 - oi.discount)), 2)\`
5. Order so detail rows come before subtotals and grand total is last:
   \`ORDER BY GROUPING(o.channel), channel, GROUPING(coalesce(p.category, 'Uncategorized')), category\`.
`,
        starter: md`
SELECT
  o.channel,
  coalesce(p.category, 'Uncategorized') AS category,
  count(DISTINCT o.order_id) AS orders,
  sum(oi.quantity) AS units,
  round(sum(oi.quantity * oi.unit_price * (1 - oi.discount)), 2) AS net_revenue
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
JOIN products p     ON p.product_id = oi.product_id
WHERE o.status = 'delivered'
-- Add the 2025 UTC date filter, GROUP BY ROLLUP, GROUPING() labels, and ORDER BY
GROUP BY o.channel, coalesce(p.category, 'Uncategorized')
ORDER BY o.channel, category;
`,
        hints: [
          'Filter 2025 UTC with half-open bounds (avoids leap-second and timestamp-precision bugs): `o.order_ts >= TIMESTAMPTZ \'2025-01-01 00:00:00+00\' AND o.order_ts < TIMESTAMPTZ \'2026-01-01 00:00:00+00\'`.',
          'Change `GROUP BY` to `GROUP BY ROLLUP (o.channel, coalesce(p.category, \'Uncategorized\'))`.',
          'Label subtotal rows using `CASE WHEN GROUPING(o.channel) = 1 THEN \'ALL CHANNELS\' ELSE o.channel END AS channel` and the analogous `CASE` for `coalesce(p.category, \'Uncategorized\')`.',
          'Notice `count(DISTINCT o.order_id)` is non-additive across categories: an order containing both a Book and a Mug counts once in each category AND once in the channel subtotal — `ROLLUP` computes it accurately in one pass!',
        ],
        solution: olapExpected + ';\n',
        solutionExplanation: md`
Look closely at two OLAP subtleties handled cleanly by this query:

1. **\`GROUPING()\` vs \`NULL\` data:** the Gift Card product has \`category IS NULL\`. Coalescing it to \`'Uncategorized'\` *inside* the \`ROLLUP\` expression ensures \`GROUPING(...)\` unambiguously identifies subtotal rows (\`1\`) vs real uncategorised products (\`0\`).
2. **Non-additive distinct counts:** \`count(DISTINCT o.order_id)\` cannot simply be summed from category subtotals to get the channel total, because a single order often contains items from multiple categories. Computing \`ROLLUP\` in the engine gives the **exact** distinct order count at every hierarchy level in a single pass.
3. **Half-open time range (\`>=\` and \`<\`):** filtering with \`order_ts >= '2025-01-01+00' AND order_ts < '2026-01-01+00'\` is index- and partition-pruning friendly (unlike \`EXTRACT(YEAR FROM order_ts) = 2025\`, which wraps the column in a function and defeats range pruning!).
`,
        checks: [
          {
            type: 'resultMatches',
            name: 'Returns exact 2025 delivered OLAP rollup with subtotals and grand total',
            expected: olapExpected,
            ordered: true,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## How data teams use this at work

- **Lakehouse convergence is the 2026 reality.** Even "classic" cloud warehouses like Snowflake and BigQuery now natively read and write **Apache Iceberg** tables on your own cloud object storage, blurring the historical wall between warehouses and lakes.
- **Keep one source of truth.** Avoid copying the exact same tables across a separate S3 lake and a separate warehouse unless compliance or latency forces it — every extra copy doubles storage bills, pipeline code and reconciliation bugs.
- **Query predicates enable pruning.** Writing \`order_ts >= '2025-01-01' AND order_ts < '2026-01-01'\` instead of \`date_trunc('year', order_ts) = '2025-01-01'\` lets warehouses, Parquet footers and Iceberg manifests prune partitions automatically — often cutting query cost by 90%+.
`,
    },
  ],
  commonMistakes: [
    'Running heavy OLAP analytical aggregations directly on the production OLTP primary database.',
    'Assuming raw Parquet files in S3 folders provide ACID transactions — without an Open Table Format (Iceberg/Delta/Hudi), partial writes cause dirty reads.',
    'Building a distributed lakehouse when 20 GB of data on DuckDB or a managed warehouse would be faster and 10× simpler.',
    'Using `COALESCE(col, \'ALL\')` with `ROLLUP` when `col` has real NULL values — use `GROUPING(col) = 1` instead.',
    'Wrapping date/timestamp filter columns in functions (`EXTRACT(YEAR FROM ts) = 2025`) instead of half-open range predicates, which defeats index and partition pruning.',
  ],
  troubleshooting: [
    {
      problem: 'ERROR: arguments to GROUPING must be grouping expressions of the associated query level',
      fix: 'Pass the exact expression used inside `GROUP BY ROLLUP (...)` into `GROUPING(...)` — for example `GROUPING(coalesce(p.category, \'Uncategorized\'))`, not just `GROUPING(p.category)`.',
    },
    {
      problem: 'Grand total or subtotal rows appear at the top instead of the bottom.',
      fix: 'Order by `GROUPING(o.channel), channel, GROUPING(coalesce(p.category, \'Uncategorized\')), category` — `GROUPING()` returns `0` for detail rows and `1` for totals, sorting totals last.',
    },
    {
      problem: 'Orders right at midnight UTC are included or missed.',
      fix: 'Include explicit `+00` timezone offsets on both `TIMESTAMPTZ` bounds (`2025-01-01 00:00:00+00` and `< 2026-01-01 00:00:00+00`).',
    },
  ],
  references: [
    { title: 'GROUPING SETS, CUBE, and ROLLUP', url: 'https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-GROUPING-SETS', publisher: 'PostgreSQL Global Development Group' },
    { title: 'Apache Iceberg — Table Specification & Architecture', url: 'https://iceberg.apache.org/docs/latest/', publisher: 'Apache Software Foundation' },
    { title: 'Delta Lake Documentation — Introduction', url: 'https://docs.delta.io/latest/delta-intro.html', publisher: 'Linux Foundation' },
    { title: 'Key Concepts & Architecture (Snowflake)', url: 'https://docs.snowflake.com/en/user-guide/intro-key-concepts', publisher: 'Snowflake' },
    { title: 'BigQuery Overview & Storage Architecture', url: 'https://cloud.google.com/bigquery/docs/storage_overview', publisher: 'Google Cloud' },
  ],
};

export default lesson;
