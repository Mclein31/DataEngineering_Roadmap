import type { Lesson } from '../../types';
import { md } from './md';

const stockSetup = md`
CREATE TABLE products_s (product_id int PRIMARY KEY, sku text NOT NULL);
INSERT INTO products_s VALUES (1, 'MUG-01'), (2, 'TEE-02');

CREATE TABLE stock_movements (
  move_id    serial PRIMARY KEY,
  product_id int  NOT NULL REFERENCES products_s,
  move_date  date NOT NULL,
  qty_change int  NOT NULL
);
INSERT INTO stock_movements (product_id, move_date, qty_change) VALUES
  (1, DATE '2025-03-01',  50),
  (1, DATE '2025-03-02', -10),
  (1, DATE '2025-03-04',  -5),
  (2, DATE '2025-03-02',  30),
  (2, DATE '2025-03-03', -30),
  (2, DATE '2025-03-05',  20);
`;

const stockStarter = md`
-- Grain: ONE ROW PER PRODUCT PER DAY, 2025-03-01 .. 2025-03-05, even on days with no movement.
-- This starter copies the movements: it is a TRANSACTION fact, not a snapshot.
CREATE TABLE fact_stock_daily AS
SELECT product_id, move_date AS snapshot_date, qty_change AS on_hand
FROM stock_movements;

SELECT product_id, snapshot_date, on_hand FROM fact_stock_daily ORDER BY product_id, snapshot_date;
`;

const stockSolution = md`
CREATE TABLE fact_stock_daily AS
SELECT p.product_id,
       d::date AS snapshot_date,
       coalesce((SELECT sum(m.qty_change)
                 FROM stock_movements m
                 WHERE m.product_id = p.product_id
                   AND m.move_date <= d::date), 0)::int AS on_hand
FROM products_s p
CROSS JOIN generate_series(DATE '2025-03-01', DATE '2025-03-05', INTERVAL '1 day') AS d;

SELECT product_id, snapshot_date, on_hand FROM fact_stock_daily ORDER BY product_id, snapshot_date;
`;

const fulfilSetup = md`
CREATE TABLE order_events (
  event_id serial PRIMARY KEY,
  order_id int  NOT NULL,
  event    text NOT NULL,       -- ordered | paid | shipped | delivered
  event_ts timestamp NOT NULL
);
INSERT INTO order_events (order_id, event, event_ts) VALUES
  (1, 'ordered',   TIMESTAMP '2025-03-01 10:00:00'),
  (1, 'paid',      TIMESTAMP '2025-03-01 10:05:00'),
  (1, 'shipped',   TIMESTAMP '2025-03-02 09:00:00'),
  (1, 'delivered', TIMESTAMP '2025-03-04 15:00:00'),
  (2, 'ordered',   TIMESTAMP '2025-03-01 12:00:00'),
  (2, 'paid',      TIMESTAMP '2025-03-02 08:00:00'),
  (2, 'shipped',   TIMESTAMP '2025-03-03 10:00:00'),
  (3, 'ordered',   TIMESTAMP '2025-03-02 09:00:00');
`;

const fulfilStarter = md`
-- Grain: ONE ROW PER ORDER. Milestone columns stay NULL until the milestone happens.
-- This starter keeps one row per EVENT, which is the wrong grain.
CREATE TABLE fact_order_fulfilment AS
SELECT order_id, event_ts::date AS ordered_date
FROM order_events;

SELECT * FROM fact_order_fulfilment ORDER BY order_id;
`;

const fulfilSolution = md`
CREATE TABLE fact_order_fulfilment AS
WITH m AS (
  SELECT order_id,
         max(event_ts::date) FILTER (WHERE event = 'ordered')   AS ordered_date,
         max(event_ts::date) FILTER (WHERE event = 'paid')      AS paid_date,
         max(event_ts::date) FILTER (WHERE event = 'shipped')   AS shipped_date,
         max(event_ts::date) FILTER (WHERE event = 'delivered') AS delivered_date
  FROM order_events
  GROUP BY order_id
)
SELECT order_id, ordered_date, paid_date, shipped_date, delivered_date,
       shipped_date   - ordered_date AS days_to_ship,
       delivered_date - ordered_date AS days_to_deliver
FROM m;

SELECT * FROM fact_order_fulfilment ORDER BY order_id;
`;

const lesson: Lesson = {
  id: 'p4-fact-and-dimension-patterns',
  title: 'Fact table types and dimension patterns: snapshots, role-playing, junk and bridge',
  summary:
    'Choose between transaction, periodic-snapshot and accumulating-snapshot facts, and use conformed, role-playing, degenerate, junk and bridge dimensions correctly.',
  minutes: 95,
  objectives: [
    'Pick the right fact table type (transaction, periodic snapshot, accumulating snapshot, factless) from the question being asked',
    'Build a dense periodic snapshot from a movement log and explain why semi-additive measures need care',
    'Build an accumulating snapshot with milestone dates and lag facts from an event log',
    'Recognise conformed, role-playing, degenerate, junk and bridge dimensions and say what problem each solves',
    'Avoid double counting when a dimension is multivalued',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## One business process, three ways to record it

The previous lesson fixed the **grain** (what one row means) and built a fact at *order-line* grain. That is the most common fact table, but it cannot answer every question. Consider three questions PineCart's operations team asks about the same shop:

1. "How much did we sell of each product yesterday?" — a list of **events**.
2. "How many mugs did we have on the shelf at the end of each day last quarter?" — a **state** that exists whether or not anything happened.
3. "How long does an order take from payment to delivery, and where do orders get stuck?" — a **process** with milestones.

Kimball's method gives each its own fact table type. The type is decided by the grain sentence:

| Type | One row is… | Rows are… | PineCart example |
|---|---|---|---|
| **Transaction** | one measurement event | inserted once, never changed | \`fact_sales\`: one row per order line |
| **Periodic snapshot** | one entity over one standard period (a day, a month) | inserted once per period, even when nothing happened | \`fact_stock_daily\`: one row per product per day |
| **Accumulating snapshot** | one instance of a process with a start and an end | **inserted once, then updated** as each milestone is reached | \`fact_order_fulfilment\`: one row per order |
| **Factless** | an event or a coverage with no numeric measure | inserted once | \`fact_promotion_exposure\`: which customers saw which promotion; you *count rows* |

\`\`\`mermaid
flowchart TB
  D1[dim_date]:::dim
  D2[dim_product]:::dim
  D3[dim_customer]:::dim
  F1["fact_sales<br/>(transaction)"] --> D1 & D2 & D3
  F2["fact_stock_daily<br/>(periodic snapshot)"] --> D1 & D2
  F3["fact_order_fulfilment<br/>(accumulating snapshot)"] --> D1 & D3
  classDef dim fill:#eef,stroke:#446
\`\`\`

The three facts share the same dimension tables. Dimensions used by several fact tables with identical keys and attribute definitions are called **conformed dimensions** (more below), and they are what lets you put sales and stock on one report.

> **A useful test.** Ask "what happens if nothing happens?" A transaction fact gets *no row*. A periodic snapshot *still gets its row* (stock on hand is 40 whether or not anyone bought a mug). An accumulating snapshot row simply *stays as it was* until the next milestone.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-fp-which-type',
          prompt: 'A table has exactly one row per product per calendar day, including days on which the product had no sales or stock movement. Which fact table type is it?',
          options: ['Transaction fact', 'Periodic snapshot fact', 'Accumulating snapshot fact', 'Factless fact'],
          answer: 1,
          explanation:
            'The grain is "one product on one day", and rows exist whether or not anything happened: that is a periodic snapshot. A transaction fact only has rows for events. An accumulating snapshot has one row per process instance (for example per order), not per day.',
          tags: ['fact-table-types', 'dimensional-modeling'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-fp-updated-rows',
          prompt: 'Which fact table type is the one whose rows are normally UPDATED after they were inserted, as the business process advances?',
          options: ['Transaction fact', 'Periodic snapshot fact', 'Accumulating snapshot fact', 'None: fact rows are never updated'],
          answer: 2,
          explanation:
            'An accumulating snapshot row (one per order, claim, shipment…) starts with only its first milestone filled and is revisited as each later milestone happens. Transaction and periodic-snapshot rows are written once. The idempotent way to do the update is to recompute the row from the immutable event log.',
          tags: ['fact-table-types', 'accumulating-snapshot'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Periodic snapshots: state, density and semi-additive measures

Source systems usually store the *current* state (stock on hand now) or a log of *movements* (+50, -10, -5). Neither answers "what was on hand on 3 March?" without replaying history. A **periodic snapshot** stores the answer in advance.

Given a movement log, the snapshot is a running total evaluated on every date of the calendar:

\`\`\`sql
SELECT p.product_id, d::date AS snapshot_date,
       coalesce((SELECT sum(m.qty_change) FROM stock_movements m
                 WHERE m.product_id = p.product_id AND m.move_date <= d::date), 0) AS on_hand
FROM products p
CROSS JOIN generate_series(DATE '2025-03-01', DATE '2025-03-05', INTERVAL '1 day') AS d;
\`\`\`

The \`CROSS JOIN\` against the calendar is the point. A table built *only from days that had movements* is **sparse**: the product that sat untouched for six days has no rows for them, a chart shows a gap, and \`AVG(on_hand)\` averages only the days something happened (so it over-weights busy days). Density is what makes a snapshot trustworthy: *no row* must never be a way of saying *no change*.

### Semi-additive measures, again

\`on_hand\` is the semi-additive measure from the previous lesson. Summing it **across products on one date** is meaningful ("total units in the warehouse on 3 March"). Summing it **across dates** is not: five days of 40 units is not 200 units. Over time you take the last value in the period (\`WHERE snapshot_date = month_end\`), or the average (\`AVG\` over a *dense* table), or the min/max.

\`\`\`sql
-- Total stock per day: fine.
SELECT snapshot_date, sum(on_hand) FROM fact_stock_daily GROUP BY snapshot_date;
-- Average daily stock per product in March: fine only because the table is dense.
SELECT product_id, avg(on_hand) FROM fact_stock_daily GROUP BY product_id;
\`\`\`

### What it costs

A snapshot grows with *entities × periods*, not with activity: 2 million SKUs × 365 days is 730 million rows a year even if almost nothing moves. Teams keep daily snapshots for recent history and roll older ones up to weekly or month-end (a *shrunken* snapshot), or they only snapshot what changed and compute the dense view with a window function on demand. Decide from the questions you must answer, not by default.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-periodic-snapshot',
        title: 'Build a dense daily stock snapshot from a movement log',
        difficulty: 'intermediate',
        tags: ['fact-table-types', 'periodic-snapshot', 'semi-additive', 'generate-series'],
        datasets: [],
        setup: stockSetup,
        prompt: md`
\`stock_movements\` records stock changes (\`+\` receipts, \`-\` sales) for two products. Create the periodic snapshot **table** \`fact_stock_daily(product_id, snapshot_date, on_hand)\`:

- grain: **one row per product per day** for every date from \`2025-03-01\` to \`2025-03-05\` (10 rows), including days with no movement;
- \`on_hand\` is the cumulative sum of \`qty_change\` up to and **including** that date, and \`0\` before a product's first movement.

Finish with \`SELECT product_id, snapshot_date, on_hand FROM fact_stock_daily ORDER BY product_id, snapshot_date;\`.
`,
        starter: stockStarter,
        hints: [
          'The starter has only the 6 rows that had a movement. You need every product on every date, so start from a calendar: `generate_series(DATE \'2025-03-01\', DATE \'2025-03-05\', INTERVAL \'1 day\')`.',
          '`products_s CROSS JOIN generate_series(...) AS d` gives all 10 (product, day) pairs. `d` is a timestamp: use `d::date`.',
          'For each pair, `on_hand` is a correlated subquery: `SELECT sum(qty_change) FROM stock_movements m WHERE m.product_id = p.product_id AND m.move_date <= d::date`.',
          'Wrap the subquery in `coalesce(..., 0)` so days before the first movement are 0, and cast with `::int`.',
        ],
        solution: stockSolution,
        solutionExplanation: md`
The \`CROSS JOIN\` against the generated calendar guarantees the **dense** grain: every product appears on every date, so a day with no movement still gets a row. The correlated subquery turns the movement log into a running state ("everything that happened up to and including this date"), and \`coalesce(…, 0)\` covers the days before the first receipt, where \`sum\` over zero rows is \`NULL\`, not 0.

Product 2 shows why density matters: it is received on 2 March, sold out on 3 March, and has no movement on 4 March. A sparse table would have no row for 4 March, and an average of \`on_hand\` would silently skip a day on which stock was zero.
`,
        checks: [
          { type: 'assert', name: 'Ten rows: 2 products x 5 days', query: 'SELECT count(*) = 10 AND count(DISTINCT (product_id, snapshot_date)) = 10 FROM fact_stock_daily' },
          { type: 'assert', name: 'Days without movement are present', query: "SELECT count(*) = 1 FROM fact_stock_daily WHERE product_id = 2 AND snapshot_date = DATE '2025-03-04' AND on_hand = 0" },
          {
            type: 'resultMatches',
            name: 'Cumulative on-hand is correct for every product and day',
            ordered: true,
            expected: `SELECT * FROM (VALUES
  (1, DATE '2025-03-01', 50), (1, DATE '2025-03-02', 40), (1, DATE '2025-03-03', 40), (1, DATE '2025-03-04', 35), (1, DATE '2025-03-05', 35),
  (2, DATE '2025-03-01', 0),  (2, DATE '2025-03-02', 30), (2, DATE '2025-03-03', 0),  (2, DATE '2025-03-04', 0),  (2, DATE '2025-03-05', 20)
) v(product_id, snapshot_date, on_hand) ORDER BY 1, 2`,
          },
        ],
      },
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'truefalse',
          id: 'p4-q-fp-semi-additive',
          prompt: 'End-of-day `on_hand` stock can safely be summed across all the days of a month to get "total stock for March".',
          answer: false,
          explanation:
            'Stock on hand is semi-additive: you may sum it across products on one date, but not across time. Summing five days of 40 units reports 200 units that never existed. Use the last value of the period, or an average over a dense table.',
          tags: ['semi-additive', 'periodic-snapshot'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-fp-sparse',
          prompt: 'A snapshot table was built only from days that had a stock movement. What goes wrong when you compute `AVG(on_hand)` per product?',
          options: [
            'Nothing: AVG ignores missing days correctly',
            'Days with no movement are missing, so the average over-weights busy days and misrepresents the true daily average',
            'The query fails because the table is too small',
            'AVG returns NULL',
          ],
          answer: 1,
          explanation:
            'A sparse table encodes "no change" as "no row". AVG only sees the rows that exist, so quiet days (often zero-stock days) are excluded. Make the snapshot dense by joining to a calendar.',
          tags: ['periodic-snapshot', 'data-quality'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Accumulating snapshots: one row that follows a process

Order fulfilment has a start (ordered), standard steps (paid, shipped) and an end (delivered). The question is about the *time between steps*. A transaction fact holding one row per event would force every report to self-join four times. An **accumulating snapshot** has **one row per order**, with one **date column per milestone** and **lag facts** computed between them:

| order_id | ordered_date | paid_date | shipped_date | delivered_date | days_to_ship | days_to_deliver |
|---|---|---|---|---|---|---|
| 1 | 2025-03-01 | 2025-03-01 | 2025-03-02 | 2025-03-04 | 1 | 3 |
| 2 | 2025-03-01 | 2025-03-02 | 2025-03-03 | *(not yet)* | 2 | *(not yet)* |
| 3 | 2025-03-02 | *(not yet)* | *(not yet)* | *(not yet)* | *(not yet)* | *(not yet)* |

Three rules make it work:

1. **Milestone dates are role-playing foreign keys** to \`dim_date\`: the same calendar table plays the role of ordered date, paid date, shipped date. Unfilled milestones are \`NULL\` (some teams use a special "not yet happened" date key so inner joins do not drop the row; decide once and document).
2. **Rows are updated, but the update should be a recomputation.** Instead of \`UPDATE … SET shipped_date = …\` on every event (which is not safe to retry), rebuild or \`MERGE\` each affected order from the **immutable event log**: \`max(event_ts) FILTER (WHERE event = 'shipped')\`. Running it twice gives the same row, so the job is idempotent.
3. **Lag facts are computed once**, in the row, so \`AVG(days_to_ship)\` needs no joins.

### The averaging trap

\`AVG(days_to_deliver)\` ignores rows where the value is \`NULL\`, which means it only averages **orders that have already been delivered**. Slow orders that are still open are invisible, so the metric looks better the more orders are stuck. Report the number of open orders and their age (\`current_date - ordered_date\`) next to it, or analyse by order cohort once cohorts are old enough to be complete.

\`\`\`sql
SELECT count(*) FILTER (WHERE delivered_date IS NULL) AS open_orders,
       avg(days_to_deliver)                           AS avg_days_delivered_only
FROM fact_order_fulfilment;
\`\`\`
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-accumulating-snapshot',
        title: 'Build an accumulating snapshot of order fulfilment from events',
        difficulty: 'intermediate',
        tags: ['fact-table-types', 'accumulating-snapshot', 'sql-filter', 'idempotency'],
        datasets: [],
        setup: fulfilSetup,
        prompt: md`
\`order_events\` is an append-only log (\`ordered\`, \`paid\`, \`shipped\`, \`delivered\`). Create the **table** \`fact_order_fulfilment\` with **one row per order** and these columns, in this order:

\`order_id, ordered_date, paid_date, shipped_date, delivered_date, days_to_ship, days_to_deliver\`

- the four milestone columns are **dates**, \`NULL\` when the milestone has not happened;
- \`days_to_ship = shipped_date - ordered_date\` and \`days_to_deliver = delivered_date - ordered_date\`, \`NULL\` when the later milestone is missing.

Finish with \`SELECT * FROM fact_order_fulfilment ORDER BY order_id;\`.
`,
        starter: fulfilStarter,
        hints: [
          'One row per order means `GROUP BY order_id`. The starter keeps one row per event.',
          'Pivot the log with filtered aggregates: `max(event_ts::date) FILTER (WHERE event = \'shipped\') AS shipped_date`. Repeat for the other three events.',
          'Lag facts need the pivoted columns, so compute the pivot in a CTE (`WITH m AS (...)`) and subtract the dates in the outer SELECT: `shipped_date - ordered_date`.',
          'Subtracting two `date` values gives an integer number of days, and any subtraction involving NULL is NULL, which is exactly what you want for open orders.',
        ],
        solution: fulfilSolution,
        solutionExplanation: md`
Each \`max(...) FILTER (WHERE event = '…')\` picks the one timestamp of that milestone for the order (and \`NULL\` when the milestone is absent), turning the event log into one row per order. The lag facts are plain date subtraction in the outer query, so open orders get \`NULL\` automatically: order 2 has \`days_to_ship = 2\` but no delivery lag, and order 3 has no lags at all.

Because the whole table is derived from the append-only log, running the statement again produces identical rows: that is how an accumulating snapshot stays idempotent even though its rows "change" over time.
`,
        checks: [
          { type: 'assert', name: 'One row per order', query: 'SELECT count(*) = 3 AND count(DISTINCT order_id) = 3 FROM fact_order_fulfilment' },
          { type: 'assert', name: 'Open order 3 has NULL milestones and lags', query: 'SELECT paid_date IS NULL AND shipped_date IS NULL AND delivered_date IS NULL AND days_to_ship IS NULL AND days_to_deliver IS NULL FROM fact_order_fulfilment WHERE order_id = 3' },
          {
            type: 'resultMatches',
            name: 'Milestones and lag facts are correct',
            ordered: true,
            expected: `SELECT * FROM (VALUES
  (1, DATE '2025-03-01', DATE '2025-03-01', DATE '2025-03-02', DATE '2025-03-04', 1, 3),
  (2, DATE '2025-03-01', DATE '2025-03-02', DATE '2025-03-03', NULL::date, 2, NULL::int),
  (3, DATE '2025-03-02', NULL::date, NULL::date, NULL::date, NULL::int, NULL::int)
) v(order_id, ordered_date, paid_date, shipped_date, delivered_date, days_to_ship, days_to_deliver) ORDER BY 1`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## Dimension patterns that keep stars honest

Fact table types decide the rows. These dimension patterns decide how context is attached without breaking the grain.

### Conformed dimensions

A dimension **conforms** when every fact table that uses it shares the same keys, column names and meanings. If \`fact_sales\` and \`fact_stock_daily\` both join to the *same* \`dim_product\`, "category" means the same thing in both, and you can **drill across**: compute sales and stock per category in two separate queries and align them on \`category\`. If marketing keeps its own \`dim_product\` with different category names, sales-versus-stock reports need a manual mapping forever. Conformance is mostly organisational work (agreeing definitions), and it is what Kimball calls the essence of integration in an enterprise warehouse. A **bus matrix** (business processes as rows, conformed dimensions as columns) is the planning tool.

### Role-playing dimensions

One physical dimension referenced several times by the same fact, once per **role**. \`fact_order_fulfilment\` has four dates, all pointing at \`dim_date\`:

\`\`\`sql
SELECT f.order_id, od.day_name AS ordered_on, sd.day_name AS shipped_on, sd.is_weekend AS shipped_on_weekend
FROM fact_order_fulfilment f
JOIN dim_date od ON od.date_key = f.ordered_date
JOIN dim_date sd ON sd.date_key = f.shipped_date;   -- same table, two aliases (two roles)
\`\`\`

The aliases (or separate views named \`dim_order_date\`, \`dim_ship_date\`) matter: columns must read \`ship_month\`, not an ambiguous \`month\`, so a dashboard can never confuse the roles. Do **not** copy the table four times.

### Degenerate dimensions

An identifier with no attributes of its own, kept **in the fact table**: \`order_number\` on \`fact_sales\`. It is useful for grouping order lines back into baskets (\`COUNT(DISTINCT order_number)\`) and for tracing a row to the source, but a dimension table with only a key column would add a join and nothing else.

### Junk dimensions

Operational events carry a handful of low-cardinality flags: \`is_gift\`, \`payment_method\`, \`channel\`, \`is_express\`. Ten fact columns of flags bloat the table; ten tiny dimensions clutter the model. A **junk dimension** holds the *combinations that actually occur* (say 40 rows, not the 2×4×3×2 = 48 possible, and not a million) and the fact stores one \`order_profile_key\`. Build it with \`SELECT DISTINCT\` over the source flags.

### Multivalued dimensions and bridge tables

A dimension is **multivalued** when one fact row legitimately has several members: an order that used two promotion codes, a patient with three simultaneous diagnoses, a book with two authors. A direct join multiplies the fact row:

\`\`\`sql
-- order 1001 (revenue 100) used PROMO10 and FREESHIP:
SELECT sum(f.revenue) FROM fact_sales f JOIN order_promo p USING (order_id);  -- 200! 
\`\`\`

The fix is a **bridge table** between the fact (through a *group key*) and the dimension, with a **weighting factor** on each row so the weights of a group sum to 1:

| promo_group_key | promotion_key | weight |
|---|---|---|
| 77 | PROMO10 | 0.5 |
| 77 | FREESHIP | 0.5 |

\`sum(f.revenue * b.weight)\` allocates the 100 across the two promotions and the grand total stays at 100. If the business wants "revenue touched by each promotion", drop the weight deliberately and label the report as *not additive*. Both are valid; the failure mode is doing the second without knowing it.

\`\`\`mermaid
flowchart LR
  F["fact_sales<br/>promo_group_key"] --> B["bridge_promo_group<br/>promo_group_key, promotion_key, weight"]
  B --> P[dim_promotion]
\`\`\`
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-fp-role-playing',
          prompt: '`fact_shipment` has `order_date_key`, `ship_date_key` and `delivery_date_key`, all joining to one `dim_date` table through aliases or views. What is this pattern called?',
          options: ['Snowflaking', 'Role-playing dimension', 'Degenerate dimension', 'Slowly changing dimension Type 3'],
          answer: 1,
          explanation:
            'One physical dimension used several times by a fact, each use with its own role and its own attribute names, is a role-playing dimension. Snowflaking normalises a dimension into sub-tables; a degenerate dimension has no table at all.',
          tags: ['role-playing-dimension', 'dimensional-modeling'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-fp-bridge-double-count',
          prompt: 'Orders can carry several promotion codes. A report joins `fact_sales` straight to the order-promotion rows and total revenue doubles. What is the standard fix?',
          options: [
            'Use `SELECT DISTINCT` on the revenue column',
            'Put a bridge table with weighting factors between the fact and the promotion dimension, or report explicitly as non-additive',
            'Delete the second promotion from each order',
            'Switch the fact table to a snowflake schema',
          ],
          answer: 1,
          explanation:
            '`DISTINCT` on revenue would also collapse two genuinely equal revenues. A bridge with weights that sum to 1 per group allocates revenue once, while the alternative (no weights) must be labelled as non-additive "revenue touched by promotion".',
          tags: ['bridge-table', 'multivalued-dimension', 'fan-out'],
        },
        {
          kind: 'fill',
          id: 'p4-q-fp-degenerate',
          prompt: 'An invoice number stored directly in the fact table, with no dimension table of its own, is called a ___ dimension.',
          answers: [['degenerate']],
          explanation: 'A degenerate dimension is an identifier kept in the fact row because it has no descriptive attributes that would justify a table.',
          tags: ['degenerate-dimension'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-fp-junk',
          prompt: 'Each order has `is_gift` (2 values), `channel` (4) and `is_express` (2). What does a junk dimension contain?',
          options: [
            'All 16 theoretical combinations, always',
            'Only the combinations of flag values that actually occur in the data, referenced by one key in the fact',
            'One row per order',
            'The three flags as separate tables',
          ],
          answer: 1,
          explanation:
            'A junk dimension combines low-cardinality flags into one small table of the observed combinations, so the fact carries one key instead of three flag columns and the model avoids three tiny dimensions.',
          tags: ['junk-dimension', 'dimensional-modeling'],
        },
      ],
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Choosing quickly',
      md: md`
Write the grain sentence first, then read the type off it. "One row per **event**" → transaction. "One row per **entity per period**" → periodic snapshot. "One row per **process instance**, updated as it progresses" → accumulating snapshot. "Several members per fact row" → bridge. "A pile of flags" → junk. "An id with nothing to say" → degenerate. Many dates on one fact → role-playing.
`,
    },
    {
      type: 'text',
      md: md`
## Real-world application

On an e-commerce platform you will usually find all three fact types around the same dimensions. Revenue reporting reads the transaction fact. Inventory and subscription-balance reports read daily or month-end periodic snapshots (finance often needs a month-end snapshot that is *frozen* and never restated). Operations dashboards read an accumulating snapshot for "orders stuck at payment for more than 2 days".

In a dbt project the conformed dimensions live in \`models/marts/\` and are referenced by several \`fct_\` models; snapshot facts are often built incrementally by appending one date partition per run, which is naturally idempotent if each run deletes and rewrites its own date. Whatever the tooling, the design questions in this lesson come first: which grain, which dimensions conform, and what *no row* is allowed to mean.
`,
    },
  ],
  commonMistakes: [
    'Building a periodic snapshot only from days with activity, so "no row" is mistaken for "no change" and averages are wrong.',
    'Summing a semi-additive measure (stock, balance) across time.',
    'Updating accumulating-snapshot rows event by event instead of recomputing them from the event log, which makes retries unsafe.',
    'Averaging a lag fact over closed rows only and reporting it as the average for all orders.',
    'Copying `dim_date` once per role instead of aliasing one table, then letting the copies drift apart.',
    'Joining a fact to a multivalued dimension without a bridge or weights and silently double counting revenue.',
    'Creating a junk dimension as the full Cartesian product of flags (including millions of impossible combinations).',
  ],
  troubleshooting: [
    {
      problem: 'Total revenue doubles after joining to promotions (or tags, authors, diagnoses).',
      fix: 'A one-to-many join fanned out the fact. Check `count(*)` before and after the join. Use a bridge table with weights, or aggregate the many-side to one row per fact key first.',
    },
    {
      problem: 'A snapshot chart has gaps, or the average looks too high.',
      fix: 'The snapshot is sparse. Rebuild it from a calendar `CROSS JOIN` and carry the state forward, so every entity has a row for every period.',
    },
    {
      problem: 'Orders vanish from a join to `dim_date` on the delivered date.',
      fix: 'Unfilled milestones are NULL and an inner join drops them. Use a LEFT JOIN, or give the dimension a "not yet happened" row and a fixed key.',
    },
    {
      problem: 'An accumulating snapshot shows different values after a retried job.',
      fix: 'The job applied incremental updates. Recompute each affected row from the immutable event log (`max(...) FILTER (WHERE event = ...)`) so the result is the same however often it runs.',
    },
  ],
  references: [
    { title: 'Kimball Group: Periodic Snapshot Fact Tables', url: 'https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/periodic-snapshot-fact-table/', publisher: 'Kimball Group' },
    { title: 'Kimball Group: Accumulating Snapshot Fact Tables', url: 'https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/accumulating-snapshot-fact-table/', publisher: 'Kimball Group' },
    { title: 'Kimball Group: Conformed Dimensions', url: 'https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/conformed-dimension/', publisher: 'Kimball Group' },
    { title: 'Kimball Group: Role-Playing Dimensions', url: 'https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/role-playing-dimension/', publisher: 'Kimball Group' },
    { title: 'Kimball Group: Junk Dimensions', url: 'https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/junk-dimension/', publisher: 'Kimball Group' },
    { title: 'Kimball Group: Multivalued Dimensions and Bridge Tables', url: 'https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/multivalued-dimension-bridge-table/', publisher: 'Kimball Group' },
    { title: 'PostgreSQL: Set returning functions (generate_series)', url: 'https://www.postgresql.org/docs/current/functions-srf.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PostgreSQL: Aggregate expressions (FILTER)', url: 'https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-AGGREGATES', publisher: 'PostgreSQL Global Development Group' },
  ],
};

export default lesson;
