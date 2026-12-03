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

const reconcileSetup = md`
CREATE TABLE bronze_orders (
  ingest_id  serial PRIMARY KEY,
  order_id   text,
  amount     text
);
INSERT INTO bronze_orders (order_id, amount) VALUES
  ('1001', '25.50'),   -- 1
  ('1002', 'abc'),     -- 2  invalid amount  -> quarantine
  ('1003', '10.00'),   -- 3
  ('1003', '10.00'),   -- 4  duplicate
  ('1004', '40.00'),   -- 5
  ('1001', '25.50'),   -- 6  duplicate
  (NULL,   '5'),       -- 7  missing id      -> quarantine
  ('1005', '12.00');   -- 8  valid, but the silver job lost it

CREATE TABLE quarantine_orders (ingest_id int PRIMARY KEY, reason text NOT NULL);
INSERT INTO quarantine_orders VALUES (2, 'invalid_amount'), (7, 'missing_order_id');

CREATE TABLE silver_orders (order_id int PRIMARY KEY, amount numeric(10,2) NOT NULL);
INSERT INTO silver_orders VALUES (1001, 25.50), (1003, 10.00), (1004, 40.00);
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
    'Place a given transformation in the right layer using a decision rule',
    'Repair a logic bug by replaying from bronze, and prove with a reconciliation query that no rows leaked',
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
      type: 'text',
      md: md`
## Layer by layer: what belongs where

Most medallion trouble comes from putting a transformation in the wrong layer, so it helps to have a rule for each one.

**Bronze: land everything, judge nothing.**

- Add *load metadata* next to the source columns: \`ingested_at\`, a \`batch_id\` or run id, the source file name or API request, and a \`source_system\`. This is what lets you answer "which run brought this row?" months later.
- Keep source columns as they arrived. Databricks' guidance for bronze is to store most fields as strings (or a semi-structured type such as \`VARIANT\`, or raw bytes) so that an unexpected schema change cannot make a load fail and lose data. The PostgreSQL equivalent is \`text\` or \`jsonb\`.
- Append only. If the source sends the same order twice, bronze has two rows, and that is correct: it is the record of *what was received*.
- Nobody queries bronze for reports. It is read by the silver job and by engineers debugging.

**Silver: one trustworthy, detailed version of each thing.**

- Cast to real types, trim and normalise text, standardise units and currencies, map codes to names.
- Deduplicate with an *explicit, deterministic* rule: latest \`ingested_at\`, then a unique tie-breaker such as the bronze row id. "Pick any one" produces different tables on different days.
- Validate, and send failures to quarantine with a reason (below).
- Keep the **detail**: silver should still contain every valid order, not a monthly summary. Data scientists and analysts who need row-level data read silver.
- Databricks adds one design rule worth copying: *do not write to silver directly from ingestion*. A source schema change or a corrupt record would then break ingestion itself; going through bronze means ingestion cannot fail on content.

**Gold: shaped for a question, at a declared grain.**

- Star-schema facts and dimensions, KPI tables, wide serving tables. Each has a grain sentence, as in the previous lessons.
- Gold reads from silver (or from other conformed silver-level tables), not from other gold tables. A gold table that depends on another gold table inherits both sets of logic and both sets of delays.
- Gold carries **business** definitions ("revenue = delivered orders, net of discounts"). They change on the business's schedule, not the source's, which is a reason they do not belong in silver.

### Which layer does this belong in?

| Transformation | Layer | Why |
|---|---|---|
| Cast \`amount\` from text to \`numeric\` | Silver | Typing is cleaning, and bronze must accept bad text |
| Lower-case and trim emails | Silver | Normalisation applies to every consumer |
| Keep the latest of several versions of an order | Silver | Deduplication, with a deterministic rule |
| Add \`ingested_at\` and the source file name | Bronze | Provenance is captured at landing |
| Map status code \`D\` to \`delivered\` | Silver | A conformance rule shared by all consumers |
| Exclude test accounts from revenue | Gold | A *business* decision about a metric, not a data defect |
| Monthly revenue by category | Gold | An aggregate with its own grain |
| Hash or mask email addresses for analysts | Silver or a gold view | Decide once, and apply it before wide access is granted |
| Convert currency at the order-date rate | Silver (rate applied), Gold (reporting currency) | Keep the original amount and the rate; report in gold |

The test: *if the answer to "should this be true for every consumer?" is yes, it is silver; if it depends on the question being asked, it is gold.*
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-medallion-which-layer',
          prompt: 'Finance decides that internal test accounts must be excluded from the "revenue" KPI, but data scientists want test accounts kept to test their models. Where should the exclusion live?',
          options: [
            'Bronze, so test accounts are never stored',
            'Silver, so every consumer sees the same rows',
            'Gold, in the revenue definition, because it is a business rule about one metric',
            'Nowhere: dashboards should filter it',
          ],
          answer: 2,
          explanation:
            'Silver holds what is true for every consumer, including that test accounts exist. Whether they count towards revenue is a metric definition, so it belongs in gold where it can be versioned and changed without touching other consumers. Bronze must keep everything.',
          tags: ['medallion', 'data-layers'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-medallion-no-direct-silver',
          prompt: 'A good medallion design lets the ingestion job write cleaned, typed rows straight into silver to save the cost of storing bronze.',
          answer: false,
          explanation:
            'Writing to silver straight from ingestion means a schema change or a corrupt record fails the ingestion itself, and you lose the raw evidence needed to replay. Land first in bronze, then build silver from it.',
          tags: ['medallion', 'elt'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-medallion-dedupe-rule',
          prompt: 'Silver keeps "one of the duplicate rows" per order using `DISTINCT ON (order_id)` with no `ORDER BY` on a timestamp. What is the problem?',
          options: [
            'DISTINCT ON is not allowed in silver',
            'Which row survives is arbitrary, so reruns can produce a different silver table',
            'It makes the table larger',
            'It removes the quarantine rows',
          ],
          answer: 1,
          explanation:
            'Without a deterministic ordering (latest ingestion time, then a unique tie-breaker) PostgreSQL may return any row from each group. The pipeline is then not reproducible, which defeats the point of replaying from bronze.',
          tags: ['medallion', 'deduplication', 'idempotency'],
        },
      ],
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
## Replaying: fixing a logic bug without going back to the source

Here is the situation the layers are designed for. In week 3, finance notices that gold revenue is too high. The investigation finds that silver's status mapping treated the API's \`'returned'\` as \`'delivered'\`, so returned orders counted as revenue since 1 January.

Without layers you would be stuck: the original statuses were overwritten. With layers the repair is a routine rebuild:

1. **Fix the rule** in the silver SQL (a unit test would have caught it; add one now).
2. **Snapshot the old numbers** (\`CREATE TABLE gold_daily_revenue_before AS SELECT * FROM gold_daily_revenue\`) so you can show finance exactly what changed.
3. **Rebuild silver from bronze for the affected window** (all of 2025, here). Because the silver build is deterministic and idempotent, rebuilding a range is "delete that range, insert it again from bronze".
4. **Rebuild gold** from the corrected silver.
5. **Diff** old against new and publish the restatement:

\`\`\`sql
SELECT n.order_date, o.revenue AS old_revenue, n.revenue AS new_revenue,
       n.revenue - o.revenue AS change
FROM gold_daily_revenue n
JOIN gold_daily_revenue_before o USING (order_date)
WHERE n.revenue IS DISTINCT FROM o.revenue
ORDER BY n.order_date;
\`\`\`

Nothing was re-extracted from the shop's API, which rate-limits and may no longer return old versions of an order. Bronze is the insurance, and its retention period (see the previous module) is the length of time you can replay.

### Reconciliation: prove that no row leaked

The cheapest test of a medallion build is arithmetic. For one load window:

\`\`\`text
bronze rows  =  quarantined rows  +  duplicates removed  +  silver rows
\`\`\`

where *duplicates removed* is the number of valid bronze rows minus the number of distinct business keys among them. If the two sides differ, rows are disappearing (a join, a filter, a cast that returned NULL) or appearing (a fan-out). Run the check after every build and fail the pipeline when it does not balance. The exercise below does it for a build that has a deliberate leak.

\`\`\`mermaid
flowchart LR
  B["bronze_orders<br/>8 rows"] --> Q["quarantine<br/>2"]
  B --> D["duplicates removed<br/>2"]
  B --> S["silver_orders<br/>3"]
  B -. unaccounted .-> L["1 row lost<br/>(silver is missing order 1005)"]
\`\`\`
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-medallion-reconcile',
        title: 'Reconcile bronze, quarantine and silver and find the leaked row',
        difficulty: 'intermediate',
        tags: ['medallion', 'reconciliation', 'data-quality', 'sql-cte'],
        datasets: [],
        setup: reconcileSetup,
        prompt: md`
A medallion build has already run. \`bronze_orders\` (raw text, one row per received record), \`quarantine_orders\` (the \`ingest_id\`s rejected) and \`silver_orders\` (typed, one row per order) exist. Write **one query** that returns a single row with these columns:

- \`bronze_rows\`: all bronze rows;
- \`quarantined_rows\`: rows in quarantine;
- \`duplicates_removed\`: valid (non-quarantined) bronze rows minus the number of **distinct** \`order_id\`s among them;
- \`silver_rows\`: rows in silver;
- \`unaccounted_rows\`: \`bronze_rows - quarantined_rows - duplicates_removed - silver_rows\` (it should be 0 for a healthy build);
- \`first_missing_order_id\`: the smallest valid bronze \`order_id\` (as an integer) that is **absent from silver**, or \`NULL\` if none.
`,
        starter: md`
-- One row: bronze_rows, quarantined_rows, duplicates_removed, silver_rows, unaccounted_rows, first_missing_order_id
SELECT count(*) AS bronze_rows FROM bronze_orders;
`,
        hints: [
          'Start with the valid rows: `SELECT * FROM bronze_orders WHERE ingest_id NOT IN (SELECT ingest_id FROM quarantine_orders)`. Put them in a CTE named `valid`.',
          '`duplicates_removed` = `count(*)` of `valid` minus `count(DISTINCT order_id)` of `valid`.',
          'Compute each number in a scalar subquery inside one `SELECT`, or in a CTE `c`, so that `unaccounted_rows` can be an arithmetic expression over them.',
          '`first_missing_order_id`: `SELECT min(order_id::int) FROM valid WHERE order_id::int NOT IN (SELECT order_id FROM silver_orders)`. Remember silver stores `order_id` as an integer and bronze as text.',
        ],
        solution: md`
WITH valid AS (
  SELECT * FROM bronze_orders
  WHERE ingest_id NOT IN (SELECT ingest_id FROM quarantine_orders)
),
c AS (
  SELECT (SELECT count(*) FROM bronze_orders)                              AS bronze_rows,
         (SELECT count(*) FROM quarantine_orders)                          AS quarantined_rows,
         (SELECT count(*) FROM valid) - (SELECT count(DISTINCT order_id) FROM valid) AS duplicates_removed,
         (SELECT count(*) FROM silver_orders)                              AS silver_rows
)
SELECT c.*,
       c.bronze_rows - c.quarantined_rows - c.duplicates_removed - c.silver_rows AS unaccounted_rows,
       (SELECT min(order_id::int) FROM valid
        WHERE order_id::int NOT IN (SELECT order_id FROM silver_orders))         AS first_missing_order_id
FROM c;
`,
        solutionExplanation: md`
Every term of the reconciliation equation is one scalar count. *Duplicates removed* is the number of valid rows minus the number of distinct keys among them: order 1003 and order 1001 each arrived twice, so 2. Then the balance \`8 - 2 - 2 - 3 = 1\` exposes a row that no rule accounts for. The last column finds *which* one: order 1005 is valid in bronze (not quarantined, not a duplicate) but absent from silver.

This is the check to schedule after every build: the numbers must balance, and when they do not, the \`first_missing_order_id\` query points at the leak (here a silver job that silently lost a row).
`,
        checks: [
          {
            type: 'resultMatches',
            name: 'Reconciliation row is correct and exposes the leak',
            ordered: true,
            expected: `SELECT 8 AS bronze_rows, 2 AS quarantined_rows, 2 AS duplicates_removed, 3 AS silver_rows, 1 AS unaccounted_rows, 1005 AS first_missing_order_id`,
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
