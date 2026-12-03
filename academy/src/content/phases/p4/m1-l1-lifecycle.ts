import type { Lesson } from '../../types';
import { md } from './md';

const lesson: Lesson = {
  id: 'p4-de-role-and-lifecycle',
  title: 'What a data engineer does: the data engineering lifecycle',
  summary:
    'Why data engineering exists, what the job really involves, and the five-stage lifecycle (plus six undercurrents) that every pipeline follows.',
  minutes: 70,
  objectives: [
    'Explain in one sentence what problem data engineering solves for a business',
    'List the core responsibilities of a data engineer and what is usually NOT their job',
    'Name and describe the five lifecycle stages: generation, storage, ingestion, transformation, serving',
    'Name the six undercurrents (security, data management, DataOps, data architecture, orchestration, software engineering) and give an example of each',
    'Build a tiny end-to-end pipeline in SQL that ingests, transforms and serves data',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## The problem: data exists, answers don't

Meet **PineCart**, a fictional online store that sells kitchen and garden products. It has 40 employees, a web shop, a mobile app and a growing marketing budget. One Monday the CEO asks a simple question:

> "How much revenue did we make last week, by marketing channel, compared with the week before?"

Every piece of that answer already exists *somewhere*:

| Data | Where it lives | Owned by |
|---|---|---|
| Orders and order lines | The shop's PostgreSQL database (the "production" or **OLTP** database — *online transaction processing*, the database the app reads and writes) | Backend engineers |
| Payments and refunds | The payment provider's REST API | Finance + a SaaS vendor |
| Ad spend per channel | CSV exports from the ad platforms | Marketing |
| Which ad a visitor clicked | Clickstream events sent by the website | Frontend engineers |

Yet nobody can answer the question by lunch. An analyst tries: they query the production database directly (which slows down checkout for real customers), download payment CSVs by hand, and stitch everything together in a spreadsheet. The number they produce differs from the one finance calculates, because finance subtracts refunds and the analyst did not. Next week they must do it all again, by hand.

**Data engineering is the discipline that fixes this.** A data engineer designs, builds and operates the systems that move data from where it is *produced* to where it is *useful* — reliably, repeatably, securely and at a reasonable cost — so that analysts, data scientists, applications and executives can trust the numbers without heroics.

A popular definition, from *Fundamentals of Data Engineering* (Reis & Housley), puts it this way: data engineering is the development, implementation and maintenance of systems and processes that take in raw data and produce high-quality, consistent information that supports downstream use cases such as analysis and machine learning.

Notice what is *not* in that definition: a specific tool. Tools change every few years (Hadoop → Spark → cloud warehouses → lakehouses). The problems — getting data in, keeping it correct, making it usable — stay the same. That is why this phase teaches concepts first; later phases attach tools to them.
`,
    },
    {
      type: 'text',
      md: md`
## What a data engineer actually does

On a typical team, a data engineer is responsible for:

1. **Ingestion pipelines** — code and tools that copy data out of source systems (databases, APIs, files, event streams) into an analytical store, on a schedule or continuously.
2. **Storage design** — choosing where data lives (a warehouse such as BigQuery or Snowflake, a data lake on object storage, a lakehouse) and how it is laid out (file formats, partitions, tables).
3. **Transformation** — cleaning, typing, deduplicating, joining and modeling raw data into tables people can query without knowing the source quirks.
4. **Data quality** — tests and monitors that catch bad data before a dashboard or model consumes it.
5. **Orchestration and operations** — scheduling jobs in the right order, retrying failures, alerting a human when something breaks, and keeping everything running at 3 a.m.
6. **Security and governance** — access control, protecting personal data, documenting who owns what and how long it is kept.
7. **Cost and performance** — making the platform fast enough and cheap enough; a careless query on a cloud warehouse can cost real money.

What is usually **not** the data engineer's job:

- Owning the source applications. The backend team owns the orders database; you *consume* it. You negotiate with them, you do not silently change their tables.
- Deciding what a metric *means* for the business. "Active customer" is defined with the business and analysts; your job is to implement the agreed definition consistently.
- Building every dashboard. Analysts and analytics engineers own most of the reporting layer; you make sure the data under it is right.

Think of the data engineer as the person who builds and runs the **plumbing and the water treatment plant**: everyone else drinks the water, and nobody should have to think about pipes.
`,
    },
    {
      type: 'callout',
      tone: 'info',
      title: 'When you do NOT need a pipeline (yet)',
      md: md`
A 5-person startup with one PostgreSQL database and one analyst does not need Kafka, Spark and a lakehouse. A **read replica** (a copy of the production database that receives the same changes and serves read-only queries) plus a few saved SQL queries may be enough. Data engineering is about fitting the system to the problem: add stages and tools when the pain (slow queries, inconsistent numbers, many sources, manual work) is real — not because a blog post said so.
`,
    },
    {
      type: 'text',
      md: md`
## The data engineering lifecycle

Every data system, from a cron job that copies one table to a platform serving a thousand analysts, goes through the same five stages. Learning them gives you a mental map: when something breaks, you can ask "which stage is this?" instead of guessing.

### 1. Generation — where data is born
**Source systems** create data as a side effect of doing their real job: the shop database records orders, the payment provider records charges, the website emits click events, sensors emit readings. Key facts about sources:

- You usually **do not control them**. Their schema can change without notice; their owners care about their app, not your pipeline.
- Each source has its own **shape** (tables, JSON documents, CSV files, event streams) and **rhythm** (constant trickle vs. nightly export).
- Reading from them has a **cost**: a heavy query on the production database can slow down checkout.

Questions a data engineer asks about a source: How is data produced and at what volume? How do I find out about changes and deletes? What is the schema and who changes it? Is there personal data in it?

### 2. Storage — where data rests
Storage underpins every other stage: data is stored when it lands, between transformation steps, and when it is served. Choices include relational databases, cloud data warehouses, object storage (Amazon S3, Google Cloud Storage, Azure Blob/ADLS) holding files, and streaming logs such as Kafka. You will weigh **cost**, **access patterns** (many small lookups vs. big scans), **latency**, and **temperature** — *hot* data is read constantly and kept on fast storage, *cold* data is rarely read and can move to cheap archival tiers.

### 3. Ingestion — moving data in
Ingestion copies data from sources into your storage. It is where most pipeline incidents start, because it touches systems you do not own. Key decisions (Module 2 covers each in depth): **batch** (every hour/day) vs. **streaming** (continuously); **full** vs. **incremental** loads; **push** (the source sends to you) vs. **pull** (you fetch from the source).

### 4. Transformation — turning raw into useful
Raw data is rarely usable: dates are strings, amounts are in cents, the same customer appears with three spellings, and cancelled orders are mixed with real ones. Transformation **cleans** (fix types and formats), **conforms** (make sources agree on keys and units), **enriches** (join with other data), **models** (shape into facts and dimensions) and applies **business logic** (what counts as revenue).

### 5. Serving — delivering value
Data has no value until someone uses it. Serving makes data available for:
- **Analytics and BI** — dashboards and ad-hoc SQL for humans.
- **Machine learning** — training sets and features for models.
- **Reverse ETL / operational use** — pushing results back into business tools (e.g. a "customer lifetime value" score sent to the CRM so sales can prioritise).

Serving is where you meet your consumers' expectations: freshness ("data by 7 a.m."), correctness, and speed.
`,
    },
    {
      type: 'text',
      md: md`
### The lifecycle as a picture

The stages are not strictly sequential — storage is used everywhere, and serving can feed back into new sources — but the main flow looks like this. The **undercurrents** run underneath every stage.

\`\`\`mermaid
flowchart LR
  G["Generation<br/>source systems"] --> I["Ingestion<br/>batch or streaming"]
  I --> T["Transformation<br/>clean, conform, model"]
  T --> S["Serving<br/>BI, ML, reverse ETL"]
  ST[("Storage<br/>used by every stage")]
  I -.-> ST
  T -.-> ST
  S -.-> ST
  subgraph U["Undercurrents: security · data management · DataOps · data architecture · orchestration · software engineering"]
    direction LR
    X[" "]
  end
\`\`\`
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-lifecycle-stage-api',
          prompt:
            'Every hour, a job calls the payment provider\'s REST API and writes the new payments into PineCart\'s storage, unchanged. Which lifecycle stage is this job?',
          options: ['Generation', 'Ingestion', 'Transformation', 'Serving'],
          answer: 1,
          explanation:
            'Moving data from a source system into your storage is **ingestion**. Generation happened earlier, inside the payment provider. Nothing is cleaned or reshaped (so it is not transformation) and nobody consumes the result yet (so it is not serving).',
          tags: ['de-lifecycle'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-lifecycle-own-sources',
          prompt: 'Data engineers normally own and control the source systems they ingest from, so they can change those schemas whenever a pipeline needs it.',
          answer: false,
          explanation:
            'Sources are usually owned by other teams (backend, vendors, SaaS tools). Data engineers consume them and must coordinate changes — which is exactly why schema changes in sources are a top cause of broken pipelines, and why data contracts (Module 4) exist.',
          tags: ['de-lifecycle', 'de-role'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## The six undercurrents

The undercurrents are concerns that apply to **every** stage. Weak undercurrents are why "the pipeline ran green but the numbers are wrong".

| Undercurrent | What it means | PineCart example |
|---|---|---|
| **Security** | Least-privilege access, encryption, protecting personal data (PII — *personally identifiable information*, such as names, emails, addresses). | The ingestion job gets a read-only database user that can see the \`orders\` table but not the \`password_hashes\` table. |
| **Data management** | Governance, metadata, data quality, lineage, ownership, retention and lifecycle of data. | A catalog records that \`fct_orders\` is owned by the data team, contains no PII, and is deleted after 7 years. |
| **DataOps** | Applying DevOps ideas to data: automation, monitoring, alerting, incident response, fast feedback. | A failed quality check at 06:00 pages the on-call engineer before the 07:00 dashboard refresh. |
| **Data architecture** | The overall design: which systems, how they connect, trade-offs between cost, flexibility and simplicity. | Choosing a managed cloud warehouse instead of running a Spark cluster for 200 GB of data. |
| **Orchestration** | Coordinating jobs so they run in the right order, at the right time, with retries and dependencies. | The revenue model runs only after both the orders and the payments ingestions have succeeded. |
| **Software engineering** | Version control, code review, tests, CI/CD, infrastructure as code — treating pipelines as software. | Every SQL model lives in Git; a pull request runs the tests before it can be merged. |

**Lineage** deserves a definition now because it appears everywhere: it is the record of *where a piece of data came from and what depends on it*. If the \`orders\` source breaks, lineage tells you which dashboards are affected.
`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Debug by walking the lifecycle backwards',
      md: md`
When a stakeholder says "the dashboard is wrong", walk upstream one stage at a time: **serving** (is the dashboard filtering correctly?) → **transformation** (does the model's logic match the agreed definition?) → **ingestion** (did today's load run, and did it load all rows?) → **generation** (did the source change, or send bad data?). This turns a vague complaint into a short checklist.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-undercurrent-dataops',
          prompt:
            'A data test fails at 06:00, an alert pages the on-call engineer, and a runbook explains how to re-run the failed step. Which undercurrent does this practice belong to most directly?',
          options: ['Security', 'DataOps', 'Data architecture', 'Generation'],
          answer: 1,
          explanation:
            '**DataOps** covers monitoring, alerting and incident response for data systems. Security is about access and protection; data architecture is about overall design; and generation is a lifecycle stage, not an undercurrent.',
          tags: ['de-undercurrents'],
        },
        {
          kind: 'fill',
          id: 'p4-q-lineage-term',
          prompt: 'The record of where a dataset came from and which downstream tables and dashboards depend on it is called data ___.',
          answers: [['lineage']],
          explanation:
            '**Lineage** maps upstream sources and downstream consumers. It answers "what breaks if this source changes?" and "where did this number come from?".',
          tags: ['de-undercurrents', 'data-management'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Worked example: one order through the whole lifecycle

Let's follow PineCart order 1001 through a deliberately tiny pipeline built only with SQL. Real pipelines use more tools, but the stages are identical.

**Generation.** The shop app inserts a row into its production table. Amounts are stored in *cents* (integers avoid rounding errors) and timestamps in UTC:

\`\`\`sql
-- in the production database (owned by the backend team)
INSERT INTO src_orders (order_id, customer_email, status, amount_cents, created_at)
VALUES (1001, 'ana@example.com', 'delivered', 4599, '2026-11-28 09:12:00+00');
\`\`\`

**Ingestion.** We copy the source rows *unchanged* into our own storage and add metadata saying when we loaded them. Keeping an untouched copy means we can always re-run later steps without bothering the source again.

\`\`\`sql
CREATE TABLE raw_orders AS
SELECT *, now() AS _ingested_at   -- metadata column: when did this land?
FROM src_orders;
\`\`\`

The leading underscore in \`_ingested_at\` is a common convention for **pipeline metadata** columns, so nobody confuses them with business data.

**Transformation.** We apply the agreed business rules: revenue excludes cancelled orders, amounts are reported in dollars, and reports group by calendar day in UTC.

\`\`\`sql
CREATE TABLE stg_orders AS
SELECT order_id,
       customer_email,
       status,
       (amount_cents / 100.0)::numeric(10,2)     AS amount,      -- 4599 -> 45.99
       (created_at AT TIME ZONE 'UTC')::date     AS order_date   -- explicit time zone!
FROM raw_orders
WHERE status <> 'cancelled';
\`\`\`

Two details matter. \`100.0\` (not \`100\`) forces decimal division — \`4599 / 100\` in integer arithmetic is \`45\`. And converting a timestamp to a date silently uses the session's time zone unless you say \`AT TIME ZONE 'UTC'\`; an order at 23:30 UTC could otherwise land on the "wrong" day for a server in another zone.

**Serving.** A view gives analysts a stable, documented interface. A **view** is a saved query that looks like a table; it always reflects the current data in \`stg_orders\`.

\`\`\`sql
CREATE VIEW daily_revenue AS
SELECT order_date, count(*) AS orders, sum(amount) AS revenue
FROM stg_orders
GROUP BY order_date;
\`\`\`

Now the analyst runs \`SELECT * FROM daily_revenue\` and never touches production, never re-implements the cancellation rule, and always gets the same number as finance. Your turn.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-mini-lifecycle',
        title: 'Build a three-stage mini pipeline',
        difficulty: 'beginner',
        tags: ['de-lifecycle', 'sql-ctas', 'sql-views', 'data-types'],
        datasets: [],
        setup: md`
CREATE TABLE src_orders (
  order_id       int PRIMARY KEY,
  customer_email text NOT NULL,
  status         text NOT NULL,
  amount_cents   int  NOT NULL,
  created_at     timestamptz NOT NULL
);
INSERT INTO src_orders VALUES
  (1001, 'ana@example.com', 'delivered', 4599,  '2026-11-28 09:12:00+00'),
  (1002, 'ben@example.com', 'shipped',   1250,  '2026-11-28 14:40:00+00'),
  (1003, 'cho@example.com', 'cancelled', 8000,  '2026-11-28 18:05:00+00'),
  (1004, 'ana@example.com', 'placed',    2399,  '2026-11-29 08:30:00+00'),
  (1005, 'dev@example.com', 'delivered', 15000, '2026-11-29 11:00:00+00'),
  (1006, 'eli@example.com', 'cancelled', 999,   '2026-11-29 12:15:00+00'),
  (1007, 'fay@example.com', 'shipped',   3050,  '2026-11-30 07:45:00+00'),
  (1008, 'ben@example.com', 'placed',    700,   '2026-11-30 21:10:00+00');
`,
        prompt: md`
The table \`src_orders\` plays the role of PineCart's production table (8 rows, amounts in **cents**, timestamps in UTC). Build the pipeline from the worked example yourself:

1. **Ingest** — create \`raw_orders\` containing every row and column of \`src_orders\` **plus** a column \`_ingested_at\` holding the load time (\`now()\`).
2. **Transform** — create \`stg_orders\` from \`raw_orders\` with columns \`order_id\`, \`customer_email\`, \`status\`, \`amount\` (dollars, type \`numeric(10,2)\`) and \`order_date\` (the UTC calendar date of \`created_at\`). Exclude cancelled orders.
3. **Serve** — create a **view** \`daily_revenue\` with columns \`order_date\`, \`orders\` (count) and \`revenue\` (sum of \`amount\`).
4. Finish with \`SELECT * FROM daily_revenue ORDER BY order_date;\`
`,
        starter: md`
-- 1. Ingest: copy src_orders into raw_orders and add _ingested_at


-- 2. Transform: build stg_orders (dollars as numeric(10,2), UTC order_date, no cancelled orders)


-- 3. Serve: create the daily_revenue view


-- 4. Show the result
`,
        hints: [
          'Each step is one statement: `CREATE TABLE ... AS SELECT ...` for the two tables and `CREATE VIEW ... AS SELECT ...` for the view.',
          'For ingestion, `SELECT *, now() AS _ingested_at FROM src_orders` returns every source column plus the metadata column.',
          'Dollars: `(amount_cents / 100.0)::numeric(10,2)`. UTC date: `(created_at AT TIME ZONE \'UTC\')::date`. Filter with `WHERE status <> \'cancelled\'`.',
          'The view is `SELECT order_date, count(*) AS orders, sum(amount) AS revenue FROM stg_orders GROUP BY order_date`.',
        ],
        solution: md`
CREATE TABLE raw_orders AS
SELECT *, now() AS _ingested_at
FROM src_orders;

CREATE TABLE stg_orders AS
SELECT order_id,
       customer_email,
       status,
       (amount_cents / 100.0)::numeric(10,2) AS amount,
       (created_at AT TIME ZONE 'UTC')::date AS order_date
FROM raw_orders
WHERE status <> 'cancelled';

CREATE VIEW daily_revenue AS
SELECT order_date, count(*) AS orders, sum(amount) AS revenue
FROM stg_orders
GROUP BY order_date;

SELECT * FROM daily_revenue ORDER BY order_date;
`,
        solutionExplanation: md`
Each statement maps to one lifecycle stage:

- **Ingestion** keeps the source untouched (\`SELECT *\`) and only *adds* metadata. If a later rule changes — say finance decides placed-but-unpaid orders should not count — you can rebuild everything from \`raw_orders\` without re-reading production.
- **Transformation** is where business rules live, in exactly one place: cents → dollars with decimal division (\`100.0\`) and an explicit \`numeric(10,2)\` type, an explicit UTC date, and the "no cancelled orders" rule.
- **Serving** uses a view so analysts query a stable name. Because it is a view, it is always consistent with \`stg_orders\`.

Result: 2026-11-28 → 2 orders, 58.49; 2026-11-29 → 2 orders, 173.99; 2026-11-30 → 2 orders, 37.50. Order 1003 and 1006 are gone because they were cancelled.
`,
        checks: [
          {
            type: 'assert',
            name: 'raw_orders keeps all 8 source rows and has an _ingested_at column',
            query: md`
SELECT (SELECT count(*) FROM raw_orders) = 8
   AND EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_name = 'raw_orders' AND column_name = '_ingested_at')`,
          },
          {
            type: 'assert',
            name: 'stg_orders has 6 non-cancelled orders totalling 269.98 dollars',
            query: "SELECT count(*) = 6 AND bool_and(status <> 'cancelled') AND sum(amount) = 269.98 FROM stg_orders",
          },
          {
            type: 'assert',
            name: 'stg_orders.amount is numeric and order_date is a date',
            query: md`
SELECT count(*) = 2 FROM information_schema.columns
WHERE table_name = 'stg_orders'
  AND ((column_name = 'amount' AND data_type = 'numeric')
    OR (column_name = 'order_date' AND data_type = 'date'))`,
          },
          {
            type: 'assert',
            name: 'daily_revenue is a view',
            query: "SELECT EXISTS (SELECT 1 FROM information_schema.views WHERE table_name = 'daily_revenue')",
          },
          {
            type: 'resultMatches',
            name: 'Final query returns daily orders and revenue',
            ordered: true,
            expected: md`
SELECT (created_at AT TIME ZONE 'UTC')::date AS order_date,
       count(*) AS orders,
       (sum(amount_cents) / 100.0)::numeric(10,2) AS revenue
FROM src_orders
WHERE status <> 'cancelled'
GROUP BY 1
ORDER BY 1`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## How this looks at work

At a real company the same three stages are split across tools and people:

- **Ingestion** is often a managed connector (Fivetran, Airbyte) or a Python job scheduled by an orchestrator such as Airflow, landing raw tables in a warehouse or raw files in object storage.
- **Transformation** is commonly SQL managed by **dbt** (a tool that turns SQL \`SELECT\` statements into tables and views, with tests and documentation), owned jointly by data engineers and analytics engineers.
- **Serving** is a BI tool (Looker, Power BI, Metabase, Superset) on top of curated tables, plus exports to ML systems and business tools.

A typical daily rhythm at PineCart: ingestion jobs run from 01:00, transformations from 04:00, quality tests at 05:30, and dashboards refresh at 06:00 so the numbers are ready before the 09:00 stand-up. A data engineer's morning starts by checking that this chain completed — and when it did not, by walking back through the stages.

The work is rarely "write a pipeline once". Most of the job is **operating and evolving** pipelines: a source adds a column, volume doubles during Black Friday, a new privacy rule requires deleting a customer's data everywhere. Building with the lifecycle and undercurrents in mind from day one is what makes those changes cheap.
`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: 'Building pipelines nobody asked for',
      md: md`
Beginners often start from the source ("let's ingest every table!") and end up with hundreds of unused tables that still cost money and break. Start from **serving**: which question, for whom, how fresh, how correct? Then work backwards to the minimum ingestion and transformation needed to answer it.
`,
    },
  ],
  commonMistakes: [
    'Letting analysts query the production (OLTP) database directly for heavy reports — it slows the app and every analyst re-implements business rules differently.',
    'Transforming data during ingestion and throwing the raw copy away, so a bug in a rule can never be fixed retroactively.',
    'Integer division when converting cents to dollars (`4599 / 100` is `45` in SQL); use `100.0` or cast first.',
    'Converting timestamps to dates without an explicit time zone, so orders near midnight land on different days depending on the server.',
    'Thinking of data engineering as a list of tools instead of a lifecycle; tools change, the stages and undercurrents do not.',
  ],
  troubleshooting: [
    {
      problem: 'ERROR: relation "raw_orders" already exists when re-running the exercise.',
      fix: 'Each statement creates an object. Use the Reset button to get a fresh database, or add `DROP VIEW IF EXISTS daily_revenue; DROP TABLE IF EXISTS stg_orders, raw_orders;` at the top while experimenting.',
    },
    {
      problem: 'The revenue values have many decimal places (e.g. 58.4900000000000000).',
      fix: 'Decimal division produces a high-scale numeric. Cast the dollar amount with `::numeric(10,2)` in stg_orders so every sum is reported with 2 decimals.',
    },
    {
      problem: 'ERROR: cannot drop table stg_orders because other objects depend on it.',
      fix: 'The view depends on the table. Drop the view first, or use `DROP TABLE stg_orders CASCADE` (which also drops the view).',
    },
  ],
  references: [
    {
      title: 'Fundamentals of Data Engineering (Reis & Housley) — book page',
      url: 'https://www.oreilly.com/library/view/fundamentals-of-data/9781098108298/',
      publisher: "O'Reilly Media",
    },
    {
      title: 'CREATE TABLE AS',
      url: 'https://www.postgresql.org/docs/current/sql-createtableas.html',
      publisher: 'PostgreSQL Global Development Group',
    },
    {
      title: 'CREATE VIEW',
      url: 'https://www.postgresql.org/docs/current/sql-createview.html',
      publisher: 'PostgreSQL Global Development Group',
    },
    {
      title: 'AT TIME ZONE',
      url: 'https://www.postgresql.org/docs/current/functions-datetime.html#FUNCTIONS-DATETIME-ZONECONVERT',
      publisher: 'PostgreSQL Global Development Group',
    },
    {
      title: 'What is ETL?',
      url: 'https://aws.amazon.com/what-is/etl/',
      publisher: 'Amazon Web Services',
    },
  ],
};

export default lesson;
