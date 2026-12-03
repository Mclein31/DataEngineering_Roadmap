import type { Lesson } from '../../types';
import { md } from './md';

const medallionSetup = md`
CREATE TABLE bronze_orders (
  ingest_id      serial PRIMARY KEY,
  ingested_at    timestamptz NOT NULL,
  order_id       text,
  customer_email text,
  amount         text,
  status         text,
  ordered_at     text
);
INSERT INTO bronze_orders (ingested_at, order_id, customer_email, amount, status, ordered_at) VALUES
  (TIMESTAMPTZ '2025-03-03 01:00:00+00', '1001', '  Ana@Example.com ', '25.50', 'Delivered', '2025-03-01 10:00:00'),
  (TIMESTAMPTZ '2025-03-03 01:00:00+00', '1002', 'bob@example.com',   'abc',   'placed',    '2025-03-01 11:00:00'),
  (TIMESTAMPTZ '2025-03-03 01:00:00+00', '1003', 'cy@example.com',    '10.00', 'SHIPPED',   '2025-03-02 09:00:00'),
  (TIMESTAMPTZ '2025-03-04 01:00:00+00', '1003', 'cy@example.com',    '10.00', 'delivered', '2025-03-02 09:00:00'),
  (TIMESTAMPTZ '2025-03-04 01:00:00+00', '1004', 'dee@example.com',   '40.00', 'delivered', '2025-03-02 15:00:00'),
  (TIMESTAMPTZ '2025-03-04 01:00:00+00', '1001', '  Ana@Example.com ', '25.50', 'Delivered', '2025-03-01 10:00:00'),
  (TIMESTAMPTZ '2025-03-04 01:00:00+00', NULL,   'x@example.com',     '5',     'placed',    '2025-03-02 16:00:00');
`;

const medallionStarter = md`
-- Bronze is loaded for you. Build silver_orders, quarantine_orders and gold_daily_revenue.

CREATE TABLE silver_orders AS
SELECT * FROM bronze_orders;   -- <- clean, type, dedupe

SELECT 1;
`;

const medallionSolution = md`
-- Reject rules (applied in this order): missing id, then non-numeric amount.
CREATE TABLE quarantine_orders AS
SELECT ingest_id,
       CASE WHEN order_id IS NULL OR trim(order_id) = '' THEN 'missing_order_id'
            ELSE 'invalid_amount' END AS reason
FROM bronze_orders
WHERE order_id IS NULL OR trim(order_id) = ''
   OR amount !~ '^[0-9]+(\.[0-9]+)?$';

CREATE TABLE silver_orders AS
SELECT DISTINCT ON (order_id::int)
       order_id::int                    AS order_id,
       lower(trim(customer_email))      AS customer_email,
       amount::numeric(10,2)            AS amount,
       lower(trim(status))              AS status,
       ordered_at::timestamp            AS ordered_at
FROM bronze_orders
WHERE ingest_id NOT IN (SELECT ingest_id FROM quarantine_orders)
ORDER BY order_id::int, ingested_at DESC, ingest_id DESC;

CREATE TABLE gold_daily_revenue AS
SELECT ordered_at::date AS order_date,
       count(*)         AS orders,
       sum(amount)      AS revenue
FROM silver_orders
WHERE status = 'delivered'
GROUP BY ordered_at::date;

SELECT * FROM gold_daily_revenue ORDER BY order_date;
`;

const lesson: Lesson = {
  id: 'p4-medallion-architecture',
  title: 'Medallion architecture: bronze, silver and gold layers',
  summary:
    'Organise a platform into progressively cleaner layers so you can replay history, quarantine bad data and give analysts trustworthy tables.',
  minutes: 65,
  objectives: [
    'Explain what the bronze, silver and gold layers contain and why separate layers exist',
    'Decide which transformations belong in which layer',
    'Quarantine rejected rows instead of silently dropping them',
    'Build a three-layer pipeline in PostgreSQL SQL',
    'Recognise when a medallion structure is overkill',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## The problem: one big pile of "cleaned" data nobody can trust or replay

Imagine PineCart's first pipeline: a script reads the API, fixes the data, and overwrites \`orders\` in the warehouse. Three months later finance says the status mapping has been wrong since January. To fix it you need the **original** API responses — but you threw them away when you "cleaned" them. And while you debug, analysts keep reading a table that is half old logic, half new.

The **medallion architecture** (named by Databricks, but the idea is much older) solves this by never mixing raw and refined data. It keeps **layers**, each one derived from the previous layer by code you can re-run:

\`\`\`mermaid
flowchart LR
  SRC[("Sources<br/>DB, API, files, events")] --> B["BRONZE<br/>raw, append-only,<br/>as received"]
  B --> S["SILVER<br/>cleaned, typed,<br/>deduplicated, conformed"]
  S --> G["GOLD<br/>business marts,<br/>aggregates, star schema"]
  B -. rejected rows .-> Q[("Quarantine<br/>with reason")]
  S --> ML[ML features]
  G --> BI[Dashboards / BI]
\`\`\`

| Layer | Contains | Typical rules | Consumers |
|---|---|---|---|
| **Bronze** | A faithful copy of source data, plus load metadata (\`ingested_at\`, source file) | Append only. Keep original types (often text). **No business logic.** Never edit | Pipelines only (and engineers debugging) |
| **Silver** | One clean, typed, deduplicated row per business entity or event | Cast types, trim/normalize text, remove duplicates, apply validation, conform keys and units | Data scientists, analysts who need detail, downstream models |
| **Gold** | Business-ready tables shaped for questions | Dimensional models, aggregates, KPIs, wide serving tables | Dashboards, finance, product teams |

Names vary (raw/staging/marts, landing/curated/consumption) — the *principle* is what matters: **each layer is reproducible from the one before it**.

### Why this pays off

1. **Replayability.** A logic bug in silver or gold is fixed by rebuilding from bronze. Nothing is lost.
2. **Debuggability.** When a number looks wrong, you can trace it back layer by layer to the raw record.
3. **Isolation.** A schema change at the source breaks only the bronze → silver step, not every dashboard.
4. **Clear contracts.** Analysts know "gold is trusted; silver is clean but granular; bronze is raw — don't query it."
5. **Cost.** Storing raw data is cheap (object storage); recomputing is far cheaper than re-extracting from a source API that rate-limits you.

> **When not to use it.** A 3-person team with one source and ten reports does not need three formal layers and a naming scheme. Two layers (raw + marts) are often enough. Add structure when the *cost of not having it* appears: debugging pain, repeated re-ingestion, or several teams reading the same data.
`,
    },
    {
      type: 'text',
      md: md`
## What goes where: a worked layer-by-layer example

Take one raw order record as it arrives from the shop's API:

\`\`\`json
{"id": "1001", "customer_email": "  Ana@Example.com ", "amount": "25.50",
 "status": "Delivered", "ordered_at": "2025-03-01 10:00:00"}
\`\`\`

**Bronze** stores it exactly like that — every column as \`text\` — alongside \`ingested_at\`. Why text? So a malformed value (\`amount = "abc"\`) is *stored* instead of crashing the load. A bronze load that fails on bad data means you lose the very evidence you need to fix the source. (This is the **ELT** idea from the previous module: land first, transform later.)

**Silver** applies the rules:

- cast: \`id\` → \`int\`, \`amount\` → \`numeric(10,2)\`, \`ordered_at\` → \`timestamp\`;
- normalize: \`lower(trim(email))\`, \`lower(status)\`;
- deduplicate: the API re-sent order 1001 on the next run, and order 1003 changed from *shipped* to *delivered*. Keep **the latest version** per key with \`DISTINCT ON\` or \`row_number()\`;
- validate: rows with no id or a non-numeric amount are **rejected** — but *to a quarantine table with a reason*, never silently dropped.

**Gold** answers questions: \`gold_daily_revenue(order_date, orders, revenue)\` counting only delivered orders.

### The quarantine habit

A silent \`WHERE amount ~ '^[0-9.]+$'\` makes bad rows vanish and nobody knows revenue is understated. A quarantine table (\`ingest_id\`, \`reason\`, optional raw payload) turns data problems into something you can **count, alert on, and send back to the source team**. A good rule: if the reject rate suddenly jumps from 0.1% to 15%, the pipeline should fail loudly or page someone.

### Incremental and idempotent

In production the silver build is usually **incremental** (only process bronze rows newer than the last run) and **idempotent** (running it twice gives the same result). The easiest way to get idempotency is to deterministically derive silver from bronze (as the SQL below does) or to \`MERGE\` on the business key. For our learning version we will rebuild each layer completely — simple, correct, and fine up to millions of rows.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-medallion-bronze-rule',
          prompt: 'Which statement best describes the bronze layer?',
          options: [
            'Cleaned, deduplicated data ready for dashboards',
            'A faithful, append-only copy of source data with load metadata and no business logic',
            'Aggregated KPIs by month',
            'A temporary cache that is deleted after each run',
          ],
          answer: 1,
          explanation:
            'Bronze preserves what the source sent. That is what allows you to rebuild silver and gold after a logic bug. Cleaning belongs in silver and aggregation in gold.',
          tags: ['medallion', 'data-layers'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-medallion-quarantine',
          prompt: 'A silver job drops rows whose `amount` is not numeric using a `WHERE` filter. Why is this risky?',
          options: [
            'Filters cannot use regular expressions',
            'The rows disappear silently, so no one knows data was lost or that revenue is understated',
            'It makes the table larger',
            'PostgreSQL does not support filtering text',
          ],
          answer: 1,
          explanation:
            'Silent drops hide problems. Write rejected rows to a quarantine table with a reason and monitor its size so a source-side bug raises an alert.',
          tags: ['medallion', 'data-quality', 'dead-letter'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-medallion-build',
        title: 'Build silver, quarantine and gold from a raw bronze table',
        difficulty: 'intermediate',
        tags: ['medallion', 'sql-distinct-on', 'data-cleaning', 'deduplication'],
        datasets: [],
        setup: medallionSetup,
        prompt: md`
\`bronze_orders\` holds two ingestion runs of raw text data (note the duplicates, a changed status, a non-numeric amount and a missing id). Create three **tables**:

1. \`quarantine_orders(ingest_id, reason)\` — bronze rows that must be rejected. \`reason\` is \`'missing_order_id'\` when \`order_id\` is NULL/blank, otherwise \`'invalid_amount'\` when \`amount\` is not a plain decimal number such as \`12\` or \`12.50\`.
2. \`silver_orders(order_id int, customer_email, amount numeric, status, ordered_at timestamp)\` — the non-rejected rows, cleaned (\`lower(trim(email))\`, \`lower(status)\`), with **one row per \`order_id\`: the version from the latest \`ingested_at\`**.
3. \`gold_daily_revenue(order_date, orders, revenue)\` — from silver, **delivered** orders only, per calendar day.

Finish with \`SELECT * FROM gold_daily_revenue ORDER BY order_date;\`.
`,
        starter: medallionStarter,
        hints: [
          'Create quarantine first: `WHERE order_id IS NULL OR trim(order_id) = \'\' OR amount !~ \'^[0-9]+(\\.[0-9]+)?$\'`.',
          'For silver exclude quarantined rows with `WHERE ingest_id NOT IN (SELECT ingest_id FROM quarantine_orders)` and cast `order_id::int`, `amount::numeric(10,2)`, `ordered_at::timestamp`.',
          'Latest version per order: `SELECT DISTINCT ON (order_id::int) ... ORDER BY order_id::int, ingested_at DESC, ingest_id DESC`.',
          'Gold: `SELECT ordered_at::date AS order_date, count(*) AS orders, sum(amount) AS revenue FROM silver_orders WHERE status = \'delivered\' GROUP BY 1`.',
        ],
        solution: medallionSolution,
        solutionExplanation: md`
Quarantine is computed from bronze with the two reject rules, giving the rejected rows a *reason* instead of discarding them. Silver then excludes those rows, casts and normalizes every column, and uses \`DISTINCT ON (order_id) ... ORDER BY order_id, ingested_at DESC\` to keep only the newest version of each order: order 1001's duplicate collapses to one row and order 1003 keeps its later *delivered* status. Gold aggregates only delivered orders by day: 1 order / 25.50 on March 1 and 2 orders / 50.00 on March 2.

Every layer is derived from the previous one by deterministic SQL, so re-running the build after fixing a rule reproduces the layers — the replayability benefit of the medallion design.
`,
        checks: [
          { type: 'assert', name: 'Two rows quarantined', query: 'SELECT count(*) = 2 FROM quarantine_orders' },
          { type: 'assert', name: 'Quarantine reasons are correct', query: "SELECT (SELECT reason FROM quarantine_orders q JOIN bronze_orders b USING (ingest_id) WHERE b.order_id IS NULL) = 'missing_order_id' AND (SELECT reason FROM quarantine_orders q JOIN bronze_orders b USING (ingest_id) WHERE b.order_id = '1002') = 'invalid_amount'" },
          { type: 'assert', name: 'Silver has one row per order (3 orders)', query: 'SELECT count(*) = 3 AND count(DISTINCT order_id) = 3 FROM silver_orders' },
          { type: 'assert', name: 'Silver is typed (int id, numeric amount)', query: "SELECT (SELECT data_type FROM information_schema.columns WHERE table_name='silver_orders' AND column_name='order_id') = 'integer' AND (SELECT data_type FROM information_schema.columns WHERE table_name='silver_orders' AND column_name='amount') = 'numeric'" },
          { type: 'assert', name: 'Emails trimmed and lower-cased; latest status kept', query: "SELECT (SELECT customer_email FROM silver_orders WHERE order_id = 1001) = 'ana@example.com' AND (SELECT status FROM silver_orders WHERE order_id = 1003) = 'delivered'" },
          {
            type: 'resultMatches',
            name: 'Gold daily revenue is correct',
            ordered: true,
            expected: `SELECT DATE '2025-03-01' AS order_date, 1 AS orders, 25.50 AS revenue UNION ALL SELECT DATE '2025-03-02', 2, 50.00 ORDER BY 1`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## Real-world application

On a lakehouse platform the layers are often separate *schemas* or storage prefixes (\`s3://pinecart-lake/bronze/orders/ingest_date=2025-03-03/\`), each a table in a format like Delta or Iceberg. In a warehouse they may be schemas such as \`raw\`, \`staging\`, \`marts\`. In dbt you will see \`models/staging\` (silver-like, one model per source table), \`models/intermediate\`, and \`models/marts\` (gold).

Practical rules teams adopt:

- **Only pipelines write to bronze and silver**; analysts get read access to gold (and sometimes silver).
- **Bronze is retained** according to policy (for example 13 months), and personal data in bronze is covered by the same deletion rules as everywhere else — "raw" is not an excuse to ignore privacy.
- Each layer has **tests** (next lesson): bronze → row counts and freshness, silver → uniqueness and not-null, gold → business reconciliation ("gold revenue = silver revenue = finance's ledger within 0.1%").

The previous module's ETL vs ELT choice shows up here: the medallion pattern is essentially ELT, with the transformations inside the warehouse or lakehouse in two clearly named steps.
`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Test the reconciliation between layers',
      md: md`
The cheapest high-value test in a medallion pipeline: \`bronze rows = silver rows + quarantined rows + duplicates removed\`. If those numbers do not add up, rows are leaking somewhere.
`,
    },
  ],
  commonMistakes: [
    'Cleaning data on the way into bronze and losing the original.',
    'Giving every layer a different primary key convention, making tracing across layers painful.',
    'Silently dropping invalid rows instead of quarantining them with a reason.',
    'Letting dashboards read silver or bronze directly, which couples them to cleaning logic that changes.',
    'Building aggregates in gold from other gold aggregates, creating long fragile chains.',
    'Adopting three layers for a ten-table project and spending more time naming schemas than delivering insights.',
  ],
  troubleshooting: [
    {
      problem: 'Casting fails: invalid input syntax for type integer.',
      fix: 'A bad value reached the cast. Filter or quarantine invalid rows in the *same* query before the cast, and remember SQL does not guarantee evaluation order — a CASE expression or a pre-filtered CTE is safer than relying on WHERE order.',
    },
    {
      problem: 'Silver has duplicates after re-running.',
      fix: 'Your dedupe key or tie-breaker is incomplete. Order by the ingestion timestamp *and* a unique tiebreaker (the bronze ingest id) so the choice is deterministic.',
    },
    {
      problem: 'CREATE TABLE fails: relation already exists.',
      fix: 'Use `DROP TABLE IF EXISTS` before rebuilding, or `CREATE OR REPLACE VIEW` for logical layers.',
    },
  ],
  references: [
    { title: 'Databricks: What is the medallion lakehouse architecture?', url: 'https://docs.databricks.com/aws/en/lakehouse/medallion', publisher: 'Databricks' },
    { title: 'PostgreSQL: SELECT — DISTINCT ON', url: 'https://www.postgresql.org/docs/current/sql-select.html#SQL-DISTINCT', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PostgreSQL: Pattern matching (regular expressions)', url: 'https://www.postgresql.org/docs/current/functions-matching.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'dbt: Staging, intermediate and marts', url: 'https://docs.getdbt.com/best-practices/how-we-structure/1-guide-overview', publisher: 'dbt Labs' },
  ],
};

export default lesson;
