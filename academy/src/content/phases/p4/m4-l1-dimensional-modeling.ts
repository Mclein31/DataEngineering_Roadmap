import type { Lesson } from '../../types';
import { md } from './md';

const factSalesSolution = md`
CREATE OR REPLACE VIEW fact_sales AS
SELECT
  oi.order_id,
  oi.line_no,
  o.order_ts::date AS order_date,
  o.customer_id,
  oi.product_id,
  oi.quantity,
  round(oi.quantity * oi.unit_price * (1 - oi.discount), 2) AS net_amount
FROM order_items oi
JOIN orders o ON o.order_id = oi.order_id;

SELECT p.category,
       sum(f.net_amount) AS net_revenue,
       sum(f.quantity)   AS units
FROM fact_sales f
JOIN products p ON p.product_id = f.product_id
GROUP BY p.category
ORDER BY p.category;
`;

const factSalesStarter = md`
-- Grain: ONE ROW PER ORDER LINE (order_id + line_no).
CREATE OR REPLACE VIEW fact_sales AS
SELECT
  oi.order_id,
  oi.line_no
FROM order_items oi;

-- Then: net revenue and units per product category using fact_sales.
SELECT 1;
`;

const lesson: Lesson = {
  id: 'p4-dimensional-modeling',
  title: 'Dimensional modeling: facts, dimensions, grain and star schemas',
  summary:
    'How to shape clean source data into fact and dimension tables that analysts can query intuitively and fast, with the grain declared first.',
  minutes: 80,
  objectives: [
    'Explain why analytical data is modeled differently from application (OLTP) data, including the 3NF and BCNF vocabulary',
    'Distinguish facts (measurements) from dimensions (context) and name the three kinds of measures',
    'Declare the grain of a fact table before choosing anything else',
    'Compare a star schema with a snowflake schema and know when each is acceptable',
    'Build a fact view at order-line grain in PostgreSQL and query it through a dimension',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## The problem: the application schema is built for writing, not for asking

PineCart's shop database is **normalized** (third normal form, 3NF): each fact is stored exactly once, spread over many small tables — \`customers\`, \`orders\`, \`order_items\`, \`products\`, \`payments\`. That is perfect for an app that must insert an order safely and never store a customer's email twice.

It is miserable for analysis. "Revenue by product category and customer country per month" needs a four-table join, a calculation (\`quantity * unit_price * (1 - discount)\`) that every analyst re-invents slightly differently, and a date truncation. Two analysts will report two different revenues, and neither is "wrong" — they simply defined revenue differently.

**Dimensional modeling** (popularised by Ralph Kimball) is the answer. You deliberately *denormalize* into a shape built for questions:

- one central table of **measurements** — the **fact table**;
- surrounding tables of **descriptive context** — the **dimension tables**;
- joined by simple keys, so almost every question is "sum a number from the fact table, grouped by attributes from some dimensions".

The calculation is done **once**, in the model, so everyone gets the same number.

> When *not* to model dimensionally: a tiny team with one database and a handful of reports can query the source tables (or a few views) directly. Modeling has a maintenance cost. Reach for it when several people repeatedly ask overlapping questions, or the source schema keeps changing underneath the reports.
`,
    },
    {
      type: 'text',
      md: md`
## Normal forms in one page: why the application schema looks the way it does

The application schema is normalised on purpose, and it helps to know the vocabulary, because interviewers and source-system designers use it.

- **3NF (third normal form):** every non-key attribute depends on *the key, the whole key and nothing but the key*. In \`orders\`, a column \`customer_city\` would depend on \`customer_id\`, not on \`order_id\`, so it belongs in \`customers\`. The payoff is that each fact is stored once, so you can update a customer's city in one place and no row disagrees with another (no *update anomaly*).
- **BCNF (Boyce-Codd normal form)** is a slightly stricter 3NF: *every determinant must be a candidate key*. A classic case where 3NF holds but BCNF does not: \`enrolment(student, course, instructor)\` where each instructor teaches exactly one course. \`instructor → course\` is a dependency whose left side is not a key, so the course name is repeated for every student of that instructor. Splitting into \`teaches(instructor, course)\` and \`takes(student, instructor)\` removes the repetition.

Normalisation optimises for **safe writes by many concurrent transactions**. Analytics has the opposite profile: data is loaded in bulk by a pipeline, it is almost never updated in place, and queries read millions of rows and join many tables. So a **star schema denormalises deliberately**: \`dim_customer\` repeats \`city\` and \`country\` on every customer row, and \`dim_product\` repeats \`category\`. You accept redundancy because the pipeline rebuilds or versions the dimension (next lessons) instead of relying on transactions to keep copies consistent.

| | 3NF / BCNF (application) | Star schema (analytics) |
|---|---|---|
| **Optimised for** | Many small, safe writes | Few big loads, many scans and aggregations |
| **Redundancy** | Minimised | Accepted in dimensions |
| **Typical query** | One customer's orders (2–3 joins) | Revenue by category and month (fact joined to 2–4 dimensions) |
| **Who keeps it consistent** | Constraints and transactions | The pipeline and its tests |

## Facts and dimensions

A **fact** is a measurement of a business event: "a customer bought 2 units of product 17 on 3 March for 31.50". Facts are *numbers you aggregate* — they sit in the **fact table**, which is usually the biggest table (millions or billions of rows) and grows by appending.

A **dimension** describes the *who, what, where, when, how* of the event: the customer, the product, the date, the sales channel. Dimension tables are smaller and wide, with many text attributes people filter and group by (\`category\`, \`country\`, \`segment\`).

| | Fact table | Dimension table |
|---|---|---|
| Rows | One per event or measurement | One per entity (customer, product, day) |
| Size | Huge, narrow | Small-to-medium, wide |
| Columns | Foreign keys + numeric measures | Surrogate key + descriptive attributes |
| Changes | Append (events are history) | Attributes change slowly (see next lesson) |
| Used for | \`SUM\`, \`COUNT\`, \`AVG\` | \`WHERE\`, \`GROUP BY\`, labels |

### Three kinds of measures

Not every number can be summed over every dimension. This matters for correctness:

- **Additive** — can be summed across *all* dimensions: sales amount, units sold.
- **Semi-additive** — can be summed across some dimensions but not time: an account *balance* or inventory *on-hand*. Summing end-of-day balances across 30 days is meaningless; you take the last or average over time.
- **Non-additive** — never sum: ratios, percentages, unit prices. Store the *components* (numerator and denominator) and divide after aggregating.

### Surrogate keys

Dimension tables usually get a **surrogate key** — a meaningless integer generated by the warehouse (\`customer_key\`) — in addition to the **natural/business key** from the source (\`customer_id\`). Why? Source keys can be reused, can collide across systems (two shops merged), and — crucially — one customer can have several *versions* over time (next lesson). The fact table references the surrogate key.
`,
    },
    {
      type: 'text',
      md: md`
## Step 1 of every design: declare the grain

The **grain** is the answer to "what does one row of the fact table represent?" Write it as a sentence *before* you choose columns:

- "One row per **order line** (an order's product line)."
- "One row per **order**."
- "One row per **product per warehouse per day** (a daily stock snapshot)."

Everything else follows from the grain. If the grain is *order line*, then \`product_id\` and \`quantity\` belong in the fact; \`order_status\` belongs too (it is single-valued per order, repeated across the order's lines). If you accidentally mix grains — some rows are lines, some are whole orders — every \`SUM\` silently double counts, and nobody notices until finance disagrees with the dashboard.

Choose the **lowest (most atomic) grain** you can afford. You can always roll atomic rows up to months or categories; you can never split a pre-aggregated row back apart.

### A star schema for PineCart

\`\`\`mermaid
erDiagram
    FACT_SALES }o--|| DIM_DATE : "order_date"
    FACT_SALES }o--|| DIM_CUSTOMER : "customer_key"
    FACT_SALES }o--|| DIM_PRODUCT : "product_key"
    FACT_SALES }o--|| DIM_CHANNEL : "channel_key"
    FACT_SALES {
        int order_id
        int line_no
        date order_date
        int customer_key
        int product_key
        int channel_key
        int quantity
        numeric net_amount
    }
    DIM_PRODUCT {
        int product_key PK
        int product_id
        text name
        text category
    }
    DIM_CUSTOMER {
        int customer_key PK
        int customer_id
        text country
        text segment
    }
    DIM_DATE {
        date date_key PK
        int year
        int month
        text day_name
    }
    DIM_CHANNEL {
        int channel_key PK
        text channel
    }
\`\`\`

This is a **star schema**: a fact in the middle and each dimension one hop away, like points of a star. A query is always "fact JOIN dims, GROUP BY dimension attributes".

A **date dimension** deserves a note: instead of computing \`EXTRACT(month ...)\` in every query, you pre-build one row per calendar day with year, quarter, month name, ISO week, \`is_weekend\`, fiscal period and holiday flags. It is the one dimension every warehouse has, and it makes "compare with the same week last year" trivial.

### Star vs snowflake

A **snowflake schema** normalizes the dimensions further: \`dim_product\` points to \`dim_category\`, which points to \`dim_department\`. It saves a little storage and avoids repeating \`category\` text, but costs extra joins and makes the model harder for analysts to understand. Because dimension tables are small, the storage saving is tiny — modern columnar warehouses compress repeated text well. **Default to a star.** Snowflake only when a sub-dimension is genuinely shared, large, or maintained by a different team.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-nf-3nf-star',
          prompt: 'Why does a star schema repeat `category` on every product row instead of keeping it in a separate normalised table?',
          options: [
            'Because it is impossible to create a foreign key in an analytical database',
            'Because analytics loads data in bulk and rarely updates it in place, so the redundancy is cheap, and fewer joins make queries simpler and faster',
            'Because 3NF forbids foreign keys',
            'To make the table smaller',
          ],
          answer: 1,
          explanation:
            'The reasons for normalising (safe concurrent updates) matter less in a pipeline-loaded, read-heavy store. The star trades storage redundancy, which compresses well, for fewer joins and a model analysts can read.',
          tags: ['dimensional-modeling', 'normalization'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-nf-bcnf',
          prompt: 'In `enrolment(student, course, instructor)`, each instructor teaches exactly one course (`instructor → course`). Which statement is true?',
          options: [
            'The table is in BCNF because it has a primary key',
            'It can satisfy 3NF but violates BCNF, because `instructor` is a determinant that is not a candidate key; split it into `teaches(instructor, course)` and `takes(student, instructor)`',
            'It violates 1NF',
            'It needs a star schema',
          ],
          answer: 1,
          explanation:
            'BCNF requires every determinant to be a candidate key. `instructor` determines `course` but is not a key of `enrolment`, so the course is repeated per student. Decomposing removes that redundancy.',
          tags: ['normalization', 'bcnf'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-grain-first',
          prompt: 'A fact table mixes rows that are order lines with rows that are whole-order shipping fees. What is the most likely consequence?',
          options: [
            'Queries will refuse to run',
            'Sums and counts will silently be wrong because rows are at different grains',
            'The table will be too small to compress',
            'Nothing — databases separate the two kinds of rows automatically',
          ],
          answer: 1,
          explanation:
            'Mixed grain is one of the most damaging modeling bugs because it produces *plausible but wrong* numbers (for example a `COUNT(*)` of "lines" that includes fee rows). The database cannot know the rows mean different things. Declare one grain per fact table; put shipping fees in their own fact table or as an additional, clearly labelled line.',
          tags: ['dimensional-modeling', 'grain'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-additivity',
          prompt: 'Which measure is NON-additive?',
          options: ['units_sold', 'net_amount', 'unit_price', 'tax_amount'],
          answer: 2,
          explanation:
            '`units_sold`, `net_amount` and `tax_amount` can be summed over any dimension. `unit_price` is a rate: summing prices across rows is meaningless. Compute the average as `sum(net_amount) / sum(units_sold)` after aggregating.',
          tags: ['dimensional-modeling', 'additivity'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-star-default',
          prompt: 'In a columnar cloud warehouse you should normalize dimensions into a snowflake by default to save storage.',
          answer: false,
          explanation:
            'Dimensions are small and repeated text compresses well, so the storage saving is negligible, while the extra joins hurt readability and speed. Default to a star schema.',
          tags: ['dimensional-modeling', 'star-schema'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Building a fact at order-line grain in SQL

The \`ecommerce\` practice dataset has the normalized source tables. The fact table we want is **one row per order line**, carrying the foreign keys and the measures:

\`\`\`sql
CREATE VIEW fact_sales AS
SELECT
  oi.order_id,
  oi.line_no,                                   -- (order_id, line_no) is the grain
  o.order_ts::date AS order_date,               -- joins to dim_date
  o.customer_id,                                -- joins to the customer dimension
  oi.product_id,                                -- joins to the product dimension
  oi.quantity,
  round(oi.quantity * oi.unit_price * (1 - oi.discount), 2) AS net_amount
FROM order_items oi
JOIN orders o ON o.order_id = oi.order_id;
\`\`\`

Three design decisions are worth noticing:

1. **The measure is computed once.** \`net_amount\` embeds the business rule "price after line discount". Nobody downstream repeats it.
2. **The price is copied from the line**, not looked up in \`products\` — the line recorded what the customer actually paid when the order was placed, even if the catalog price changed later.
3. **A view here, a table in production.** For learning, a view is perfect. In a real warehouse you would persist it as a table (or incremental model) refreshed by the pipeline, so analysts hit stored rows instead of recomputing joins.

An analyst's question then becomes simple:

\`\`\`sql
SELECT p.category, sum(f.net_amount) AS net_revenue
FROM fact_sales f
JOIN products p ON p.product_id = f.product_id   -- the product dimension
GROUP BY p.category;
\`\`\`

**Sanity check every fact you build:** the row count should equal the row count of the source at the same grain (\`count(*)\` of \`order_items\`), and the grain columns should be unique. These two assertions catch most join mistakes (a fan-out join multiplies rows; an accidental inner join drops them).
`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: 'The fan-out trap',
      md: md`
Joining a fact to a dimension that has **more than one row per key** multiplies fact rows and inflates every sum. If \`dim_customer\` has two current rows for customer 7, all of customer 7's sales are counted twice. Always verify dimension keys are unique, and compare the fact row count before and after the join.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-fact-sales-star',
        title: 'Build fact_sales at order-line grain and query it by category',
        difficulty: 'intermediate',
        tags: ['dimensional-modeling', 'grain', 'sql-joins', 'sql-views'],
        datasets: ['ecommerce'],
        prompt: md`
Create a view \`fact_sales\` with **exactly these columns, in this order**:

\`order_id, line_no, order_date, customer_id, product_id, quantity, net_amount\`

- grain: **one row per order line** — it must have the same number of rows as \`order_items\`;
- \`order_date\` is the order's \`order_ts\` cast to \`date\`;
- \`net_amount = round(quantity * unit_price * (1 - discount), 2)\` using the *line's* \`unit_price\`.

Then end your script with a query returning \`category\`, \`net_revenue\` (sum of \`net_amount\`) and \`units\` (sum of \`quantity\`) per product category by joining \`fact_sales\` to \`products\`, ordered by \`category\`.
`,
        starter: factSalesStarter,
        hints: [
          'The view needs data from two tables: `order_items` (line facts) and `orders` (the timestamp and customer). Join them on `order_id`.',
          'Cast with `o.order_ts::date`. The discount is a fraction like 0.10, so the multiplier is `(1 - oi.discount)`.',
          'List the columns in the required order: order_id, line_no, order_date, customer_id, product_id, quantity, net_amount.',
          'The final query: `SELECT p.category, sum(f.net_amount) AS net_revenue, sum(f.quantity) AS units FROM fact_sales f JOIN products p ON p.product_id = f.product_id GROUP BY p.category ORDER BY p.category;`',
        ],
        solution: factSalesSolution,
        solutionExplanation: md`
The view joins the line table to its parent order so every row carries its date and customer, and computes \`net_amount\` once from the line's own price and discount. Because \`(order_id, line_no)\` is the primary key of \`order_items\` and each line has exactly one parent order, the join cannot fan out: the view has exactly as many rows as \`order_items\` — the grain check the grader performs.

The category query shows the payoff of the model: the analyst joins one dimension (\`products\`) and aggregates a ready-made measure. No one needs to remember the discount formula.
`,
        checks: [
          { type: 'assert', name: 'View has the 7 required columns', query: "SELECT count(*) = 7 FROM information_schema.columns WHERE table_name = 'fact_sales'" },
          { type: 'assert', name: 'Column order is correct', query: "SELECT string_agg(column_name, ',' ORDER BY ordinal_position) = 'order_id,line_no,order_date,customer_id,product_id,quantity,net_amount' FROM information_schema.columns WHERE table_name = 'fact_sales'" },
          { type: 'assert', name: 'One row per order line (grain preserved)', query: 'SELECT (SELECT count(*) FROM fact_sales) = (SELECT count(*) FROM order_items)' },
          { type: 'assert', name: 'Grain is unique', query: 'SELECT count(*) = count(DISTINCT (order_id, line_no)) FROM fact_sales' },
          {
            type: 'resultMatches',
            name: 'Category revenue and units are correct',
            expected: `SELECT p.category, sum(round(oi.quantity * oi.unit_price * (1 - oi.discount), 2)) AS net_revenue, sum(oi.quantity) AS units
FROM order_items oi JOIN products p ON p.product_id = oi.product_id GROUP BY p.category ORDER BY p.category`,
            ordered: true,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## Real-world application

On a real team the modeling conversation starts with the *business process*, not tables: "order placement", "shipment", "support ticket". The analytics engineer (or data engineer) interviews the stakeholders, writes the grain sentence, lists the dimensions people filter by, and lists the measures. The result is a small set of **fact tables** (one per process) sharing **conformed dimensions** — the same \`dim_customer\` and \`dim_date\` used by every fact — which is what lets someone compare orders with support tickets by customer segment.

In dbt this appears as \`models/marts/\` with \`fct_orders.sql\`, \`dim_customers.sql\`; in BigQuery or Snowflake the facts are partitioned/clustered by date. The naming convention (\`fct_\` / \`dim_\`) is a convention, not a feature — but follow your team's.

A final honesty note: many modern teams also ship **one big table** (OBT) — a pre-joined, fully denormalized table — for a specific dashboard. It is fast and simple for that one use, but duplicates logic and balloons storage; use it as a *serving* layer on top of a star, not instead of one.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'fill',
          id: 'p4-q-fill-grain',
          prompt: 'The sentence that states what one row of a fact table represents is called its ___.',
          answers: [['grain']],
          explanation: 'The **grain** is declared first; all keys and measures must be true at that grain.',
          tags: ['dimensional-modeling', 'grain'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-surrogate',
          prompt: 'Why do dimension tables usually get a surrogate key instead of using the source system key directly?',
          options: [
            'Surrogate keys are required by PostgreSQL',
            'Source keys can collide across systems or be reused, and one entity may need several historical versions of its row',
            'Integers cannot be compared with text',
            'It makes the fact table smaller by removing all measures',
          ],
          answer: 1,
          explanation:
            'The surrogate key is owned by the warehouse. It isolates the model from source quirks (reused or colliding ids) and enables tracking history — each version of a customer gets its own key.',
          tags: ['dimensional-modeling', 'surrogate-keys'],
        },
      ],
    },
  ],
  commonMistakes: [
    'Choosing columns before declaring the grain, then discovering rows at mixed levels of detail.',
    'Pre-aggregating the fact table (for example daily totals) and then needing order-level detail.',
    'Summing non-additive measures such as prices or percentages instead of storing components and dividing after aggregation.',
    'Joining to a dimension with duplicate keys and silently multiplying fact rows.',
    'Snowflaking every dimension "to be clean" and making simple questions require five joins.',
    'Putting business logic such as the revenue formula in each dashboard instead of once in the model.',
  ],
  troubleshooting: [
    {
      problem: 'Total revenue from the star is higher than from the source tables.',
      fix: 'You have a fan-out: a dimension has duplicate keys (or a many-to-many join slipped in). Compare `count(*)` of the fact before and after each join and check `count(*) = count(DISTINCT key)` on each dimension.',
    },
    {
      problem: 'Total revenue from the star is lower than from the source tables.',
      fix: 'An inner join dropped fact rows whose dimension row is missing (a late-arriving or unknown member). Use a LEFT JOIN, and give facts pointing at unknown dimension members a default "Unknown" dimension row.',
    },
    {
      problem: '`CREATE VIEW` fails because the view already exists.',
      fix: 'Use `CREATE OR REPLACE VIEW`. If you changed column types or order, `DROP VIEW fact_sales;` first.',
    },
  ],
  references: [
    { title: 'PostgreSQL: Views', url: 'https://www.postgresql.org/docs/current/sql-createview.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PostgreSQL: Joins between tables', url: 'https://www.postgresql.org/docs/current/tutorial-join.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'Kimball Group: Dimensional Modeling Techniques', url: 'https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/', publisher: 'Kimball Group' },
    { title: 'dbt: How we structure our dbt projects (marts)', url: 'https://docs.getdbt.com/best-practices/how-we-structure/1-guide-overview', publisher: 'dbt Labs' },
    { title: 'BigQuery: Schema design for analytics', url: 'https://cloud.google.com/bigquery/docs/best-practices-performance-compute', publisher: 'Google Cloud' },
  ],
};

export default lesson;
