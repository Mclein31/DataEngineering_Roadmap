import type { Module } from '../../types';

export const m2TechnicalInterviews: Module = {
  id: 'p9-m2-technical-interviews',
  title: 'Technical Interview Preparation: SQL, Python & Production Scenarios',
  summary:
    'Master the highest-frequency SQL analytical patterns, Python data-engineering coding challenges, and 3 AM production incident defenses tested in modern Data Engineering interview loops.',
  objectives: [
    'Solve top-N per group, running totals, rolling averages, deduplication, gaps and islands, retention cohorts, conversion funnels, sessionization, anti-joins, and recursive CTEs in PostgreSQL',
    'Write memory-bounded, production-grade Python solutions for log parsing, hash joins, top-K heaps, k-way partition merges, streaming generators, nested JSON flattening, and dataset reconciliation',
    'Deliver structured, calm root-cause and containment responses for the five classic DE production scenarios: late data, 3 AM failures, duplicate rows, silent schema drift, and cloud cost spikes',
    'Defend storage, distributed compute, and streaming internals (row vs. columnar, Spark Catalyst/AQE, Kafka KRaft) under senior technical probing',
    'Lead a live 45-minute Dimensional Modeling Whiteboard round: declare grain, design star schemas and bridge tables, implement SCD Type 2 history, and verify with SQL',
  ],
  lessons: [
    /* ================================================================ */
    /* LESSON 1: SQL Interview Patterns I                               */
    /* ================================================================ */
    {
      id: 'p9-m2-l1-sql-ranking-running-dedup',
      title: 'SQL Interview Patterns I: Top-N per Group, Running Totals & Deduplication',
      summary:
        'Master window ranking semantics (ROW_NUMBER vs. DENSE_RANK), explicit window frame bounds for running totals and rolling averages, and deterministic staging deduplication.',
      minutes: 60,
      tier: 'browser',
      objectives: [
        'Choose correctly among ROW_NUMBER(), RANK(), and DENSE_RANK() based on business tie-handling rules',
        'Avoid the classic RANGE vs. ROWS running-total tie bug using explicit ROWS BETWEEN frames',
        'Write deterministic deduplication queries over dirty append-only staging tables',
        'Trace SQL logical execution order to explain why window functions cannot be filtered directly in WHERE',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why SQL Remains the #1 Early-Stage Filter in DE Interviews

Across 2025–2026 data engineering hiring loops, SQL is still the fastest pass/fail filter in technical screens. Interviewers do not test whether you remember obscure syntax — they test whether you think in **sets, grain, edge cases, and execution plans**:
- Do you know what happens when two employees **tie** for 3rd place?
- Do you remember that \`ORDER BY\` inside \`SUM() OVER (...)\` defaults to \`RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW\`, silently lumping tied timestamps together?
- Do you pick a **deterministic tiebreaker** when deduplicating records that share the same timestamp?
- Do you break multi-step logic into clean, readable **Common Table Expressions (CTEs)** rather than nested four-level subqueries?

### SQL Logical Execution Order (Why \`WHERE rnk <= 3\` Fails)
Every database evaluates a query in this strict logical sequence — regardless of the order you write the clauses:

\`\`\`mermaid
flowchart LR
    F["1. FROM / JOIN"] --> W["2. WHERE"]
    W --> G["3. GROUP BY"]
    G --> H["4. HAVING"]
    H --> Win["5. WINDOW Functions"]
    Win --> S["6. SELECT"]
    S --> D["7. DISTINCT"]
    D --> O["8. ORDER BY"]
    O --> L["9. LIMIT / OFFSET"]
\`\`\`

Because **WINDOW functions execute at Step 5 — AFTER \`WHERE\` (Step 2) and \`HAVING\` (Step 4)** — PostgreSQL rejects \`WHERE ROW_NUMBER() OVER (...) <= 3\`. Always compute window rankings in a CTE, then filter in the outer \`SELECT\` (some warehouses like Snowflake/DuckDB offer a \`QUALIFY\` shorthand, but a CTE is 100% portable ANSI SQL and works in PostgreSQL).

---

## Pattern 1: Top-N per Group — \`ROW_NUMBER()\` vs. \`RANK()\` vs. \`DENSE_RANK()\`

Suppose salaries in Engineering are \`[150k, 140k, 140k, 130k]\`. Look at how each function ranks them:

| Salary | \`ROW_NUMBER()\` | \`RANK()\` | \`DENSE_RANK()\` | When to Use |
| :---: | :---: | :---: | :---: | :--- |
| 150k | 1 | 1 | 1 | — |
| 140k | 2 | 2 | 2 | — |
| 140k | 3 | 2 | 2 | — |
| 130k | 4 | **4** (skips 3!) | **3** (no gap) | — |

- Use **\`DENSE_RANK() <= 3\`** when the prompt asks for *"the top 3 highest salaries (include all ties without skipping ranks)"* — 130k is the 3rd distinct salary tier.
- Use **\`ROW_NUMBER() <= N\`** with an **explicit tiebreaker** (e.g., \`ORDER BY revenue DESC, product_id ASC\`) when downstream consumers require **strictly at most N rows per group** (like a UI carousel displaying exactly 2 top products per category).

### Why Window Functions Crush Correlated Subqueries at Interview Scale
Before ANSI window functions existed, candidates solved "top 3 earners per department" with correlated subqueries:
\`\`\`sql
-- ANTI-PATTERN: O(N^2) correlated scan per employee!
SELECT e1.* FROM employees e1
WHERE (SELECT COUNT(DISTINCT e2.salary)
       FROM employees e2
       WHERE e2.dept_id = e1.dept_id AND e2.salary > e1.salary) < 3;
\`\`\`
On 100 rows that runs in 1 ms; on 2 million payroll rows it triggers **nested-loop quadratic scans** and times out! A window function (\`DENSE_RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC)\`) executes a **single $O(N \\log N)$ partition-sort pass** (or leverages an existing composite index on \`(dept_id, salary DESC)\` with zero sort!) — finishing in seconds even on 50 million rows. Mentioning this complexity contrast in a live screen proves you understand the query optimizer, not just SQL syntax.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l1-q0',
              prompt:
                'Why does PostgreSQL reject `SELECT emp_id, DENSE_RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC) AS rnk FROM employees WHERE rnk <= 3`?',
              options: [
                '`DENSE_RANK()` cannot be used with `PARTITION BY`',
                '`WHERE` is evaluated at logical Step 2 — BEFORE `WINDOW` functions (Step 5) and `SELECT` aliases (Step 6) exist',
                'PostgreSQL limits `DENSE_RANK()` to 2 groups',
                '`WHERE` only supports string comparisons',
              ],
              answer: 1,
              explanation:
                'Logical execution order evaluates `FROM` -> `WHERE` -> `GROUP BY` -> `HAVING` -> `WINDOW` -> `SELECT`. Wrap the window expression in a CTE or derived table and filter `WHERE rnk <= 3` in the outer query.',
              tags: ['sql-window-functions', 'sql-execution-order'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Pattern 2: Running Totals & Rolling Windows (\`ROWS\` vs. \`RANGE\`)

\`\`\`sql
SELECT
  channel,
  order_date,
  daily_revenue,
  SUM(daily_revenue) OVER (
    PARTITION BY channel
    ORDER BY order_date
    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
  ) AS cumulative_revenue
FROM daily_channel_sales;
\`\`\`

**Why explicit \`ROWS BETWEEN\` matters:** Without a frame clause, SQL defaults to \`RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW\`. If two rows share the same \`ORDER BY\` value (e.g., two transactions on the same timestamp), \`RANGE\` adds **both** rows together on both output rows instead of stepping row-by-row. Explicitly writing \`ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW\` (for running totals) or \`ROWS BETWEEN 6 PRECEDING AND CURRENT ROW\` (for 7-row rolling windows) guarantees predictable, linear memory usage and exact behavior.

### Calendar-Gap Warning: 7-Row Rolling Average vs. 7-Calendar-Day Rolling Average
Watch closely for a subtle interview follow-up! Suppose a store had **zero sales on Tuesday** (so Tuesday has no row in \`daily_sales\`):
- **\`ROWS BETWEEN 6 PRECEDING AND CURRENT ROW\`** always averages the **last 7 rows present in the table** (reaching back 8 calendar days to include last Monday!).
- **\`RANGE BETWEEN INTERVAL '6 days' PRECEDING AND CURRENT ROW\`** (supported natively in PostgreSQL 11+, BigQuery, and DuckDB when \`ORDER BY\` is a \`DATE\`/\`TIMESTAMP\`) averages strictly over the **7-calendar-day window** \`[d - 6 days, d]\`, OR you left-join onto a complete \`generate_series()\` calendar spine filling missing days with \`0.00\`!
Clarifying *"Do you want a 7-row trailing window or a 7-calendar-day window with zero-filled missing days?"* instantly signals production experience.

---

## Pattern 3: Deterministic Deduplication of Raw Staging Tables

In ShopStream's Bronze lakehouse layer, at-least-once webhook delivery and retry loops inevitably produce duplicate business events. The universal SQL deduplication idiom uses \`ROW_NUMBER()\` partitioned by the **natural business key** and ordered by ingestion metadata plus a unique tiebreaker:

\`\`\`sql
WITH ranked AS (
  SELECT
    *,
    ROW_NUMBER() OVER (
      PARTITION BY user_id, event_name, event_ts
      ORDER BY ingested_at ASC, raw_id ASC
    ) AS rn
  FROM stg_raw_events
)
SELECT user_id, event_name, event_ts, ingested_at
FROM ranked
WHERE rn = 1;
\`\`\`

Notice the secondary tiebreaker \`raw_id ASC\`: if two duplicates landed with the exact same \`ingested_at\`, your pipeline remains 100% deterministic across reruns.

### Worked Trace: Comparing \`ROW_NUMBER()\` vs. \`DISTINCT ON\` vs. \`QUALIFY\`
Imagine \`stg_raw_events\` receives three webhook deliveries for \`(user_id=42, event='purchase', event_ts='2026-09-23 10:00:00Z')\`:

| \`raw_id\` | \`ingested_at\` | \`payload_version\` | \`rn\` (\`ASC\` keep-first) | \`rn\` (\`DESC\` keep-latest) |
| :---: | :---: | :---: | :---: | :---: |
| 901 | 10:00:01Z | v1 | **1 (kept for immutable logs)** | 3 |
| 902 | 10:00:04Z | v1 (retry) | 2 | 2 |
| 903 | 10:01:12Z | v2 (enriched) | 3 | **1 (kept for mutable state/CDC)** |

- **Immutable append-only events (clicks, page views):** Sort \`ingested_at ASC, raw_id ASC\` to preserve the *earliest* arrival.
- **Mutable entity snapshots / CDC state (order status updates):** Sort \`updated_at DESC, ingested_at DESC, raw_id DESC\` to preserve the *latest* state.
- **Cross-warehouse syntax:** Standard CTE + \`ROW_NUMBER()\` works identically in **PostgreSQL, Snowflake, BigQuery, DuckDB, Redshift, and Spark SQL**. PostgreSQL also supports \`DISTINCT ON (keys) ... ORDER BY keys, ingested_at ASC, raw_id ASC\`, and Snowflake/BigQuery/DuckDB support \`QUALIFY ROW_NUMBER() OVER (...) = 1\`.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l1-q1',
              prompt:
                'A department has salaries `[200k, 180k, 180k, 170k]`. You want **every employee earning one of the top 3 distinct salary levels** (so 170k MUST be included). Which window function should you use?',
              options: [
                '`ROW_NUMBER() OVER (PARTITION BY dept_id ORDER BY salary DESC)` with `<= 3`',
                '`RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC)` with `<= 3`',
                '`DENSE_RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC)` with `<= 3`',
                '`NTILE(3) OVER (PARTITION BY dept_id ORDER BY salary DESC)`',
              ],
              answer: 2,
              explanation:
                '`DENSE_RANK()` assigns `[1, 2, 2, 3]`, so `<= 3` returns all 4 employees across the top 3 distinct salary tiers. `RANK()` assigns `[1, 2, 2, 4]` (dropping 170k), and `ROW_NUMBER()` arbitrarily drops one of the 180k ties or 170k.',
              tags: ['sql-window-functions', 'sql-top-n'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Worked Example: Seeing the \`RANGE\` vs. \`ROWS\` Tie Bug in Action
Suppose ShopStream has two deposits on the exact same date (\`2026-09-23\`): \`$100\` (row 1) and \`$50\` (row 2). Look at the difference between the implicit default \`RANGE\` frame and an explicit \`ROWS\` frame:

| \`txn_date\` | \`amount\` | \`SUM(amount) OVER (ORDER BY txn_date)\` *(default RANGE)* | \`SUM(amount) OVER (ORDER BY txn_date ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)\` |
| :---: | :---: | :---: | :---: |
| 2026-09-23 | 100 | **150** *(lumped both ties!)* | **100** |
| 2026-09-23 | 50 | **150** | **150** |`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p9-m2-l1-q2',
              prompt:
                'In PostgreSQL, omitting the window frame clause in `SUM(amount) OVER (ORDER BY sale_date)` defaults to `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`, which includes peer rows with identical `sale_date` values in the sum.',
              answer: true,
              explanation:
                'True. When `ORDER BY` is present without an explicit frame, ANSI SQL defaults to `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`. Always specify `ROWS BETWEEN ...` when you want strictly positional row-by-row accumulation.',
              tags: ['sql-window-functions', 'sql-running-totals'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Timed Screen Playbook (How to Pace a 30-Minute Live SQL Round)
1. **Minutes 0–3 — Inspect Grain & Clarify Edge Cases:** Check primary keys, nullable columns, status filters (\`cancelled\`/\`returned\`), and tie-breaking expectations *before* typing.
2. **Minutes 3–8 — Skeleton CTEs First:** Name each CTE by its output grain (\`daily_channel_revenue\`, \`ranked_products\`) so the interviewer can follow your mental model effortlessly.
3. **Minutes 8–18 — Write & Dry-Run Mentally on 3 Edge Rows:** Trace one normal row, one tied row, and one \`NULL\`/zero-division row by hand.
4. **Minutes 18–25 — Discuss Scale & Indexing:** Proactively mention what composite index (e.g., \`(dept_id, salary DESC)\`) or partition/cluster key makes the query fast at 100M rows!

### Worked Optimization: Eliminating Window Sorts With a Composite Index
Suppose ShopStream's \`orders\` table grows to **80 million rows**, and your deduplication or latest-order query runs every 15 minutes:
\`\`\`sql
CREATE INDEX CONCURRENTLY idx_orders_cust_ts
  ON orders (customer_id, order_ts DESC, order_id DESC);
\`\`\`
Without that index, \`EXPLAIN (ANALYZE, BUFFERS)\` shows a massive \`Sort Method: external merge Disk: 1.8 GB\` spilling temporary files to NVMe before \`WindowAgg\` can assign \`ROW_NUMBER()\`. With the composite index aligned strictly to \`(PARTITION BY col, ORDER BY cols)\`, PostgreSQL performs an **Index Scan** feeding rows into \`WindowAgg\` **already pre-sorted** — zero disk spill, constant $O(1)$ sort RAM, and 10×–30× faster execution! Mentioning how window clauses map directly to composite B-Tree index key ordering immediately impresses senior interviewers.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Interview Habit: Always Ask About Ties and Excluded Statuses',
          md: `Whenever an interviewer asks for "top 3 products" or "daily revenue", immediately ask two clarifying questions: *(1) Should ties be included (\`DENSE_RANK\`) or broken strictly (\`ROW_NUMBER\` + tiebreaker)?* and *(2) Should cancelled/returned orders be excluded?* Interviewers award bonus points for catching business edge cases upfront.`,
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-top-n-dept',
            title: 'SQL Drill 1: Top 3 Highest Earners Per Department (With Ties)',
            prompt: `Using the \`employees\` dataset (\`employees\` and \`departments\`), find all employees assigned to a department (\`INNER JOIN departments\`) who earn one of the **top 3 distinct salaries** within their department (include all tied earners without skipping ranks).

Return columns:
- \`dept_name\` (\`departments.name\`)
- \`emp_id\`
- \`first_name\`
- \`last_name\`
- \`salary\`
- \`salary_rank\` (from \`DENSE_RANK()\`)

Order the final output by \`dept_name ASC, salary_rank ASC, emp_id ASC\`.`,
            datasets: ['employees'],
            starter: `-- Find employees in the top 3 distinct salary tiers per department
WITH ranked AS (
  SELECT
    d.name AS dept_name,
    e.emp_id,
    e.first_name,
    e.last_name,
    e.salary
    -- TODO: add DENSE_RANK()
  FROM employees e
  JOIN departments d ON d.dept_id = e.dept_id
)
SELECT * FROM ranked;
`,
            hints: [
              'Add `DENSE_RANK() OVER (PARTITION BY e.dept_id ORDER BY e.salary DESC) AS salary_rank` inside the CTE.',
              'Filter the outer query with `WHERE salary_rank <= 3`.',
              'Sort deterministically with `ORDER BY dept_name ASC, salary_rank ASC, emp_id ASC`.',
            ],
            solution: `WITH ranked AS (
  SELECT
    d.name AS dept_name,
    e.emp_id,
    e.first_name,
    e.last_name,
    e.salary,
    DENSE_RANK() OVER (PARTITION BY e.dept_id ORDER BY e.salary DESC) AS salary_rank
  FROM employees e
  JOIN departments d ON d.dept_id = e.dept_id
)
SELECT dept_name, emp_id, first_name, last_name, salary, salary_rank
FROM ranked
WHERE salary_rank <= 3
ORDER BY dept_name ASC, salary_rank ASC, emp_id ASC;`,
            solutionExplanation:
              'Partitioning by `e.dept_id` resets `DENSE_RANK()` for every department, while ordering by `e.salary DESC` ranks highest earners first without skipping rank numbers when ties occur.',
            difficulty: 'beginner',
            tags: ['sql-top-n', 'sql-window-functions'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Returns top 3 distinct salary tiers per department',
                ordered: true,
                expected: `WITH ranked AS (
  SELECT
    d.name AS dept_name,
    e.emp_id,
    e.first_name,
    e.last_name,
    e.salary,
    DENSE_RANK() OVER (PARTITION BY e.dept_id ORDER BY e.salary DESC) AS salary_rank
  FROM employees e
  JOIN departments d ON d.dept_id = e.dept_id
)
SELECT dept_name, emp_id, first_name, last_name, salary, salary_rank
FROM ranked
WHERE salary_rank <= 3
ORDER BY dept_name ASC, salary_rank ASC, emp_id ASC;`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-top-products-cat',
            title: 'SQL Drill 2: Top 2 Best-Selling Products per Category (Strict Limit)',
            prompt: `Using the \`ecommerce\` dataset (\`orders\`, \`order_items\`, \`products\`), compute **gross revenue** (\`ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2)\`) per product across orders whose \`status\` is NOT in \`('cancelled', 'returned')\` and products with a non-null \`category\`.

Return **strictly the top 2 products per \`category\`** (use \`ROW_NUMBER()\` with \`gross_revenue DESC, product_id ASC\` as the deterministic tiebreaker).

Return columns: \`category, product_id, product_name, gross_revenue, category_rank\`.
Order by \`category ASC, category_rank ASC\`.`,
            datasets: ['ecommerce'],
            starter: `-- Aggregate valid gross revenue per product, then take top 2 per category
SELECT 1;
`,
            hints: [
              'First CTE `product_sales`: join `orders`, `order_items`, and `products`, filter `WHERE o.status NOT IN (\'cancelled\', \'returned\')`, and group by `p.category, p.product_id, p.name`.',
              'Second CTE `ranked`: compute `ROW_NUMBER() OVER (PARTITION BY category ORDER BY gross_revenue DESC, product_id ASC) AS category_rank`.',
              'Select where `category_rank <= 2` and order by `category ASC, category_rank ASC`.',
            ],
            solution: `WITH product_sales AS (
  SELECT
    p.category,
    p.product_id,
    p.name AS product_name,
    ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2) AS gross_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  JOIN products p ON p.product_id = oi.product_id
  WHERE o.status NOT IN ('cancelled', 'returned')
    AND p.category IS NOT NULL
  GROUP BY p.category, p.product_id, p.name
),
ranked AS (
  SELECT
    category,
    product_id,
    product_name,
    gross_revenue,
    ROW_NUMBER() OVER (
      PARTITION BY category
      ORDER BY gross_revenue DESC, product_id ASC
    ) AS category_rank
  FROM product_sales
)
SELECT category, product_id, product_name, gross_revenue, category_rank
FROM ranked
WHERE category_rank <= 2
ORDER BY category ASC, category_rank ASC;`,
            solutionExplanation:
              'Aggregating to the product grain in the first CTE before applying `ROW_NUMBER()` in the second CTE keeps the query clean and easy to read. Adding `product_id ASC` breaks any revenue ties deterministically.',
            difficulty: 'beginner',
            tags: ['sql-top-n', 'sql-cte', 'sql-window-functions'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Returns exact top 2 products per category by valid gross revenue',
                ordered: true,
                expected: `WITH product_sales AS (
  SELECT
    p.category,
    p.product_id,
    p.name AS product_name,
    ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2) AS gross_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  JOIN products p ON p.product_id = oi.product_id
  WHERE o.status NOT IN ('cancelled', 'returned')
    AND p.category IS NOT NULL
  GROUP BY p.category, p.product_id, p.name
),
ranked AS (
  SELECT
    category,
    product_id,
    product_name,
    gross_revenue,
    ROW_NUMBER() OVER (
      PARTITION BY category
      ORDER BY gross_revenue DESC, product_id ASC
    ) AS category_rank
  FROM product_sales
)
SELECT category, product_id, product_name, gross_revenue, category_rank
FROM ranked
WHERE category_rank <= 2
ORDER BY category ASC, category_rank ASC;`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-running-revenue',
            title: 'SQL Drill 3: Running Cumulative Revenue per Sales Channel',
            prompt: `Using the \`ecommerce\` dataset (\`orders\` and \`order_items\`), calculate daily delivered gross revenue (\`status = 'delivered'\`) per \`channel\`, along with the **running cumulative revenue** for each channel over time.

Return columns:
- \`channel\`
- \`order_date\` (\`o.order_ts::date\`)
- \`daily_revenue\` (\`ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2)\`)
- \`cumulative_revenue\` (running sum of \`daily_revenue\` partitioned by \`channel\`, ordered by \`order_date ASC\`, using \`ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW\`)

Order by \`channel ASC, order_date ASC\`.`,
            datasets: ['ecommerce'],
            starter: `-- Daily revenue and running cumulative revenue per sales channel
SELECT 1;
`,
            hints: [
              'First aggregate to `(channel, order_date)` in a CTE filtering `WHERE o.status = \'delivered\'`.',
              'Apply `SUM(daily_revenue) OVER (PARTITION BY channel ORDER BY order_date ASC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)` in the outer SELECT.',
              'Round both `daily_revenue` and `cumulative_revenue` to 2 decimal places (`ROUND(...::numeric, 2)`).',
            ],
            solution: `WITH daily AS (
  SELECT
    o.channel,
    o.order_ts::date AS order_date,
    ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2) AS daily_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status = 'delivered'
  GROUP BY o.channel, o.order_ts::date
)
SELECT
  channel,
  order_date,
  daily_revenue,
  ROUND(
    SUM(daily_revenue) OVER (
      PARTITION BY channel
      ORDER BY order_date ASC
      ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    )::numeric,
    2
  ) AS cumulative_revenue
FROM daily
ORDER BY channel ASC, order_date ASC;`,
            solutionExplanation:
              'Pre-aggregating to one row per `(channel, order_date)` ensures the window frame operates on the exact daily grain, and `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` computes an explicit cumulative sum per channel.',
            difficulty: 'beginner',
            tags: ['sql-running-totals', 'sql-window-functions'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Computes exact daily and cumulative channel revenue',
                ordered: true,
                expected: `WITH daily AS (
  SELECT
    o.channel,
    o.order_ts::date AS order_date,
    ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2) AS daily_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status = 'delivered'
  GROUP BY o.channel, o.order_ts::date
)
SELECT
  channel,
  order_date,
  daily_revenue,
  ROUND(
    SUM(daily_revenue) OVER (
      PARTITION BY channel
      ORDER BY order_date ASC
      ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    )::numeric,
    2
  ) AS cumulative_revenue
FROM daily
ORDER BY channel ASC, order_date ASC;`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-rolling-7d-txns',
            title: 'SQL Drill 4: 7-Row Rolling Average of Daily Deposit Volume',
            prompt: `Using the \`banking\` dataset (\`transactions\`), aggregate daily total **deposit** volume (\`txn_type = 'deposit'\`) across all accounts by \`txn_date\` (\`txn_ts::date\`).

Then compute the **7-day (7-active-day) rolling average deposit amount** using \`ROWS BETWEEN 6 PRECEDING AND CURRENT ROW\`.

Return columns:
- \`txn_date\`
- \`daily_deposit_total\` (\`ROUND(SUM(amount)::numeric, 2)\`)
- \`rolling_7d_avg\` (\`ROUND(AVG(daily_deposit_total) OVER (...)::numeric, 2)\`)

Order by \`txn_date ASC\`.`,
            datasets: ['banking'],
            starter: `-- Daily deposit totals and 7-row rolling moving average
SELECT 1;
`,
            hints: [
              'Filter `WHERE txn_type = \'deposit\'` and aggregate `SUM(amount)` grouped by `txn_ts::date` in a CTE.',
              'In the outer query, compute `ROUND(AVG(daily_deposit_total) OVER (ORDER BY txn_date ASC ROWS BETWEEN 6 PRECEDING AND CURRENT ROW)::numeric, 2)`.',
              'Make sure you order the final result by `txn_date ASC`.',
            ],
            solution: `WITH daily_deposits AS (
  SELECT
    txn_ts::date AS txn_date,
    ROUND(SUM(amount)::numeric, 2) AS daily_deposit_total
  FROM transactions
  WHERE txn_type = 'deposit'
  GROUP BY txn_ts::date
)
SELECT
  txn_date,
  daily_deposit_total,
  ROUND(
    AVG(daily_deposit_total) OVER (
      ORDER BY txn_date ASC
      ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
    )::numeric,
    2
  ) AS rolling_7d_avg
FROM daily_deposits
ORDER BY txn_date ASC;`,
            solutionExplanation:
              'Sliding window frames (`6 PRECEDING AND CURRENT ROW` = 7 rows inclusive) smooth noisy daily cash-flow charts in a single sorted scan. In an interview, always clarify whether missing calendar days should be gap-filled with `generate_series` (true 7-calendar-day average) or averaged over active business days (7-row window).',
            difficulty: 'beginner',
            tags: ['sql-running-totals', 'sql-window-functions', 'sql-time-series'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Computes exact daily deposit totals and 7-row rolling average',
                ordered: true,
                expected: `WITH daily_deposits AS (
  SELECT
    txn_ts::date AS txn_date,
    ROUND(SUM(amount)::numeric, 2) AS daily_deposit_total
  FROM transactions
  WHERE txn_type = 'deposit'
  GROUP BY txn_ts::date
)
SELECT
  txn_date,
  daily_deposit_total,
  ROUND(
    AVG(daily_deposit_total) OVER (
      ORDER BY txn_date ASC
      ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
    )::numeric,
    2
  ) AS rolling_7d_avg
FROM daily_deposits
ORDER BY txn_date ASC;`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-dedup-staging',
            title: 'SQL Drill 5: Deterministic Deduplication of Raw Staging Events',
            prompt: `Setup has seeded a dirty append-only staging table \`stg_raw_events(raw_id, user_id, event_name, event_ts, ingested_at)\` from the \`analytics\` dataset with intentional at-least-once duplicate deliveries (same \`(user_id, event_name, event_ts)\` arriving later with higher \`ingested_at\` and \`raw_id\`).

Deduplicate \`stg_raw_events\` by keeping **only the earliest arrival** per \`(user_id, event_name, event_ts)\` (ordered by \`ingested_at ASC, raw_id ASC\`).

Return the deduplicated rows with columns: \`raw_id, user_id, event_name, event_ts, ingested_at\`, ordered by \`raw_id ASC\`.`,
            datasets: ['analytics'],
            setup: `CREATE TABLE stg_raw_events (
  raw_id SERIAL PRIMARY KEY,
  user_id INT NOT NULL,
  event_name TEXT NOT NULL,
  event_ts TIMESTAMPTZ NOT NULL,
  ingested_at TIMESTAMPTZ NOT NULL
);
INSERT INTO stg_raw_events (user_id, event_name, event_ts, ingested_at)
SELECT user_id, event_name, event_ts, event_ts + INTERVAL '3 seconds'
FROM (
  SELECT DISTINCT ON (user_id, event_name, event_ts) user_id, event_name, event_ts
  FROM events
  ORDER BY user_id, event_name, event_ts
  LIMIT 40
) base;
-- Inject at-least-once duplicate retries arriving 90 seconds later
INSERT INTO stg_raw_events (user_id, event_name, event_ts, ingested_at)
SELECT user_id, event_name, event_ts, ingested_at + INTERVAL '90 seconds'
FROM stg_raw_events
WHERE raw_id <= 15;
-- Inject an exact same-timestamp duplicate to test tiebreaking on raw_id
INSERT INTO stg_raw_events (user_id, event_name, event_ts, ingested_at)
SELECT user_id, event_name, event_ts, ingested_at
FROM stg_raw_events
WHERE raw_id <= 5;`,
            starter: `-- Keep only the earliest arrival per (user_id, event_name, event_ts)
SELECT raw_id, user_id, event_name, event_ts, ingested_at
FROM stg_raw_events
ORDER BY raw_id ASC;
`,
            hints: [
              'Use a CTE computing `ROW_NUMBER() OVER (PARTITION BY user_id, event_name, event_ts ORDER BY ingested_at ASC, raw_id ASC) AS rn`.',
              'Filter `WHERE rn = 1` in the outer SELECT.',
              'Order the final output by `raw_id ASC`.',
            ],
            solution: `WITH ranked AS (
  SELECT
    raw_id,
    user_id,
    event_name,
    event_ts,
    ingested_at,
    ROW_NUMBER() OVER (
      PARTITION BY user_id, event_name, event_ts
      ORDER BY ingested_at ASC, raw_id ASC
    ) AS rn
  FROM stg_raw_events
)
SELECT raw_id, user_id, event_name, event_ts, ingested_at
FROM ranked
WHERE rn = 1
ORDER BY raw_id ASC;`,
            solutionExplanation:
              'Partitioning by the natural business key `(user_id, event_name, event_ts)` isolates duplicate deliveries, while `ORDER BY ingested_at ASC, raw_id ASC` deterministically preserves the original ingestion row even when two duplicates share an identical `ingested_at`.',
            difficulty: 'beginner',
            tags: ['sql-deduplication', 'sql-window-functions'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Removes all duplicate deliveries keeping earliest arrival',
                ordered: true,
                expected: `WITH ranked AS (
  SELECT
    raw_id,
    user_id,
    event_name,
    event_ts,
    ingested_at,
    ROW_NUMBER() OVER (
      PARTITION BY user_id, event_name, event_ts
      ORDER BY ingested_at ASC, raw_id ASC
    ) AS rn
  FROM stg_raw_events
)
SELECT raw_id, user_id, event_name, event_ts, ingested_at
FROM ranked
WHERE rn = 1
ORDER BY raw_id ASC;`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Trying to filter `WHERE ROW_NUMBER() OVER (...) = 1` directly without wrapping in a CTE.',
        'Omitting a deterministic tiebreaker column in `ROW_NUMBER()` when deduplicating rows that share identical timestamps.',
        'Confusing `RANK()` (leaves gaps after ties) with `DENSE_RANK()` (no gaps after ties).',
      ],
      troubleshooting: [
        {
          problem: 'PostgreSQL throws `ERROR: function round(double precision, integer) does not exist`.',
          fix: 'Cast the expression to `::numeric` before calling `ROUND(expr::numeric, 2)`.',
        },
      ],
      references: [
        {
          title: 'PostgreSQL Documentation — Window Functions Tutorial',
          url: 'https://www.postgresql.org/docs/current/tutorial-window.html',
          publisher: 'PostgreSQL Global Development Group',
        },
        {
          title: 'PostgreSQL Documentation — Window Function Syntax & Frame Clauses',
          url: 'https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-WINDOW-FUNCTIONS',
          publisher: 'PostgreSQL Global Development Group',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 2: SQL Interview Patterns II                              */
    /* ================================================================ */
    {
      id: 'p9-m2-l2-sql-gaps-cohorts-funnels',
      title: 'SQL Interview Patterns II: Gaps & Islands, Cohorts, Funnels & Sessionization',
      summary:
        'Crack the highest-signal analytical SQL interview problems: consecutive streak detection, monthly retention cohorts, multi-step conversion funnels, sessionization, and MoM growth.',
      minutes: 70,
      tier: 'browser',
      objectives: [
        'Solve Gaps & Islands consecutive date streak problems using distinct dates minus ROW_NUMBER()',
        'Build Month-0 to Month-1 user retention cohorts without survivorship bias',
        'Construct multi-stage e-commerce conversion funnels with safe NULLIF division',
        'Sessionize clickstream events using LAG() inactivity thresholds and cumulative SUM()',
      ],
      blocks: [
        {
          type: 'text',
          md: `## The Four Patterns That Separate Mid/Senior Candidates From Juniors

Once you clear basic aggregations and top-N ranking, interviewers immediately reach for **product analytics SQL**: streaks, retention cohorts, conversion funnels, and clickstream sessions. Every single one of these patterns reduces to a clean 2-CTE idiom once you see the underlying geometry.

---

## Pattern 1: Gaps & Islands (Consecutive Streaks)

Suppose a user logs in on Jan 1, Jan 2, Jan 3, skips Jan 4, and logs in on Jan 5 and Jan 6. How does SQL group \`{Jan 1, 2, 3}\` into one island and \`{Jan 5, 6}\` into a second island?

**The mathematical trick:** Subtract an incrementing integer \`ROW_NUMBER()\` (in days) from each **distinct** sorted date! Within any consecutive streak, both \`login_date\` and \`ROW_NUMBER()\` advance by \`+1 day\` on every row — so their difference stays **constant**! The moment there is a gap, the difference jumps forward to a new constant key:

\`\`\`mermaid
flowchart LR
    D1["Jan 01 - 1d = Dec 31"] --> I1["Island Key: Dec 31 (Streak = 3 days)"]
    D2["Jan 02 - 2d = Dec 31"] --> I1
    D3["Jan 03 - 3d = Dec 31"] --> I1
    D5["Jan 05 - 4d = Jan 01"] --> I2["Island Key: Jan 01 (Streak = 2 days)"]
    D6["Jan 06 - 5d = Jan 01"] --> I2
\`\`\`

**Critical prerequisite:** You **MUST** deduplicate to \`SELECT DISTINCT user_id, login_date\` first! If a user logged in 3 times on Jan 1, \`ROW_NUMBER()\` advances three times while the date stays constant, shattering the invariant.

### Variant B: State-Change Gaps & Islands (When Keys Aren't Dates!)
What if an interviewer asks: *"Given server status checks \`(check_ts, status)\` showing \`[OK, OK, DOWN, DOWN, DOWN, OK]\`, collapse consecutive identical states into uptime/outage intervals"*? Subtracting \`ROW_NUMBER()\` from a date won't work here because timestamps aren't spaced by 1 day! Instead, use the **\`LAG()\` change-flag + running \`SUM()\`** idiom:
\`\`\`sql
WITH flagged AS (
  SELECT
    check_ts,
    status,
    CASE
      WHEN status IS DISTINCT FROM LAG(status) OVER (ORDER BY check_ts) THEN 1
      ELSE 0
    END AS is_new_island
  FROM server_health
),
grouped AS (
  SELECT
    *,
    SUM(is_new_island) OVER (ORDER BY check_ts ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS island_id
  FROM flagged
)
SELECT island_id, status, MIN(check_ts) AS started_at, MAX(check_ts) AS ended_at, COUNT(*) AS checks
FROM grouped
GROUP BY island_id, status
ORDER BY started_at;
\`\`\`
Notice how that **exact same \`LAG()\` + running \`SUM()\` geometry** solves BOTH state-change islands AND clickstream sessionization!

---

## Pattern 2: Retention Cohorts

Product teams measure whether users who signed up in a given month (\`cohort_month = DATE_TRUNC('month', signup_ts)::date\`) stay active in subsequent months:
- **Month 0:** The signup month itself.
- **Month 1:** The exact calendar month immediately after \`cohort_month\` (\`cohort_month + INTERVAL '1 month'\`).
- **Golden rule:** Always \`LEFT JOIN\` \`users\` to \`events\` so users who signed up and NEVER returned still count in the **cohort size denominator**! Using an \`INNER JOIN\` silently drops churned users and inflates retention numbers (survivorship bias).
- **Right-censoring check (Senior Signal!):** If today is \`2026-09-15\`, users who signed up in September 2026 have **not even reached Month 1 yet**! In real production retention dashboards, exclude immature cohorts whose \`cohort_month + INTERVAL '1 month'\` hasn't finished yet, or executives will panic over a fake 0% retention cliff on the latest row!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l2-q0',
              prompt:
                'How do you group consecutive identical status values (`[UP, UP, DOWN, DOWN, UP]`) into contiguous outage intervals when timestamps are irregular?',
              options: [
                'Subtract `ROW_NUMBER()` days from `status`',
                'Flag rows where `status IS DISTINCT FROM LAG(status) OVER (ORDER BY ts)` as `1` (else `0`), then take a running `SUM(flag)` to assign each contiguous run a unique `island_id`',
                'Use `GROUP BY status` directly without window functions',
                'Use `CROSS JOIN` with `generate_series`',
              ],
              answer: 1,
              explanation:
                'Plain `GROUP BY status` merges the first and last `UP` runs into one group! Flagging state transitions with `LAG()` and computing a cumulative `SUM()` assigns separate island IDs (`1 = first UP`, `2 = DOWN`, `3 = second UP`).',
              tags: ['sql-gaps-islands', 'sql-window-functions'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Pattern 3: Conversion Funnels

Given clickstream events (\`page_view\`, \`add_to_cart\`, \`checkout\`, \`purchase\`), compute distinct users per stage in a single pass using PostgreSQL's \`COUNT(DISTINCT user_id) FILTER (WHERE event_name = ...)\`:

\`\`\`sql
SELECT
  u.acquisition_channel,
  COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'page_view') AS viewers,
  COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'purchase') AS purchasers,
  ROUND(
    100.0 * COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'purchase')
    / NULLIF(COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'page_view'), 0),
    2
  ) AS view_to_purchase_pct
FROM users u
LEFT JOIN events e ON e.user_id = u.user_id
GROUP BY u.acquisition_channel;
\`\`\`

Always guard percentages with \`NULLIF(denominator, 0)\` so a zero-viewer segment returns \`NULL\` (or \`COALESCE(..., 0.00)\`) instead of crashing the dashboard with \`division by zero\`.

---

## Pattern 4: Clickstream Sessionization (30-Minute Inactivity Window) & MoM Growth

How do you assign session IDs from raw timestamped clicks?
1. **CTE 1 (\`deltas\`):** Compare each event to the user's previous event via \`LAG(event_ts) OVER (PARTITION BY user_id ORDER BY event_ts, event_id)\`. Flag \`is_new_session = 1\` if \`prev_ts IS NULL\` OR \`EXTRACT(EPOCH FROM (event_ts - prev_ts)) > 1800\`, else \`0\`.
2. **CTE 2 (\`sessioned\`):** Take a running \`SUM(is_new_session) OVER (PARTITION BY user_id ORDER BY event_ts, event_id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)\` — every time a gap exceeds 30 minutes, the running sum increments by 1, generating a unique sequential \`session_num\` per user!

### Three Edge Cases That Separate Mid-Level From Senior SQL Answers
1. **Session boundary precision (\`>\` vs \`>=\`) & deterministic tiebreaker:** Always include \`event_id\` in \`ORDER BY event_ts, event_id\` so two clicks arriving in the same millisecond never flip order across runs, and confirm whether an exact 30:00 gap continues the session (\`> 1800\`) or opens a new one (\`>= 1800\`).
2. **Missing-month trap in Month-over-Month (MoM) growth:** Calling \`LAG(monthly_rev) OVER (ORDER BY month)\` assumes **every consecutive calendar month exists in the result**. If a niche product had zero sales in March, \`LAG()\` on April silently compares April to **February**! On sparse series, generate a continuous monthly calendar spine via \`generate_series(min_m, max_m, INTERVAL '1 month')\` and \`LEFT JOIN\` sales with \`COALESCE(rev, 0)\` before calling \`LAG()\`.
3. **Zero-denominator safety:** In \`(curr - prev) / NULLIF(prev, 0)\`, when \`prev\` is \`0\` (first launch month or zero-sales prior month), \`NULLIF\` cleanly produces \`NULL\` instead of aborting the entire batch job.

### Worked Trace: Cohort Denominator Math & Ordered vs. Unordered Funnels
Consider 4 users who signed up in January 2026:
- **User 1:** Active in Jan and Feb → counted in \`cohort_size\` AND \`retained_m1_users\`.
- **User 2:** Active in Jan only → counted in \`cohort_size\` only.
- **User 3:** Signed up in Jan, **zero events ever** → with \`LEFT JOIN\`, counted in \`cohort_size\`; with \`INNER JOIN\`, **silently dropped**!
- **User 4:** Active in Jan and Mar (skipped Feb) → counted in \`cohort_size\`, NOT \`retained_m1_users\`.

True Month-1 retention is \`1 / 4 = 25.00%\` — whereas a buggy \`INNER JOIN\` drops User 3 and reports \`1 / 3 = 33.33%\`, inflating retention by a third!

**Funnel Follow-Up Interview Question (*"What if steps must happen in strict chronological order?"*):**
The single-scan \`FILTER\` query checks *whether* a user hit each event. If an interviewer asks for a **strict sequential funnel** (user must \`page_view\` *before* \`add_to_cart\` *before* \`purchase\`), aggregate each user's earliest stage timestamp in one CTE, then evaluate strict chronological inequality:
\`\`\`sql
WITH user_steps AS (
  SELECT
    user_id,
    MIN(event_ts) FILTER (WHERE event_name = 'page_view')   AS view_ts,
    MIN(event_ts) FILTER (WHERE event_name = 'add_to_cart') AS cart_ts,
    MIN(event_ts) FILTER (WHERE event_name = 'purchase')    AS buy_ts
  FROM events
  GROUP BY user_id
)
SELECT
  COUNT(*) FILTER (WHERE view_ts IS NOT NULL) AS step1_view,
  COUNT(*) FILTER (WHERE view_ts <= cart_ts) AS step2_cart_after_view,
  COUNT(*) FILTER (WHERE view_ts <= cart_ts AND cart_ts <= buy_ts) AS step3_buy_after_cart
FROM user_steps;
\`\`\`

**Calendar-Spine MoM Growth Fix (Handling Zero-Revenue Months Safely):**
If a regional store had zero orders in March, plain \`LAG(revenue)\` silently compares April against February! Join onto a continuous monthly calendar spine first:
\`\`\`sql
WITH bounds AS (
  SELECT DATE_TRUNC('month', MIN(order_ts))::date AS min_m,
         DATE_TRUNC('month', MAX(order_ts))::date AS max_m
  FROM orders WHERE status = 'delivered'
),
calendar AS (
  SELECT generate_series(min_m, max_m, INTERVAL '1 month')::date AS month
  FROM bounds
),
monthly AS (
  SELECT c.month, COALESCE(SUM(oi.quantity * oi.unit_price), 0.00) AS revenue
  FROM calendar c
  LEFT JOIN orders o
    ON DATE_TRUNC('month', o.order_ts)::date = c.month AND o.status = 'delivered'
  LEFT JOIN order_items oi ON oi.order_id = o.order_id
  GROUP BY c.month
)
SELECT
  month,
  revenue,
  LAG(revenue) OVER (ORDER BY month) AS prev_month_revenue,
  ROUND(100.0 * (revenue - LAG(revenue) OVER (ORDER BY month))
        / NULLIF(LAG(revenue) OVER (ORDER BY month), 0), 2) AS mom_growth_pct
FROM monthly
ORDER BY month;
\`\`\`

### Real-World Industry Application
Growth and Product teams at e-commerce companies like ShopStream run automated daily dbt models implementing these exact four SQL patterns: consecutive login streaks power loyalty rewards, retention cohorts measure onboarding experiments, conversion funnels identify checkout drop-off by acquisition channel, and 30-minute sessionization feeds attribution models.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Common Trap: Comparing Month Numbers Without Year (`EXTRACT(MONTH ...)`)',
          md: `Never write \`EXTRACT(MONTH FROM event_ts) = EXTRACT(MONTH FROM signup_ts) + 1\` for Month-1 retention! It breaks on **December → January** (\`12 + 1 = 13\`) AND falsely counts activity **13 months later** (next year's February) as Month-1! Always compare full truncated calendar months: \`DATE_TRUNC('month', e.event_ts)::date = (DATE_TRUNC('month', u.signup_ts) + INTERVAL '1 month')::date\`.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l2-q1',
              prompt:
                'Why does the `login_date - ROW_NUMBER() * INTERVAL \'1 day\'` Gaps & Islands trick **break** if you skip `SELECT DISTINCT user_id, login_date` first?',
              options: [
                'PostgreSQL refuses to subtract an interval from a date without DISTINCT',
                'Multiple logins by the same user on the same date advance `ROW_NUMBER()` without advancing `login_date`, producing different island keys for the same day',
                'DISTINCT automatically sorts rows in descending order',
                'Window functions cannot read non-distinct tables',
              ],
              answer: 1,
              explanation:
                'The island-key invariant relies on date and row_number advancing in 1-to-1 lockstep (+1 day per +1 row). Same-day duplicate events break that lockstep unless you deduplicate to one row per `(user_id, login_date)` first.',
              tags: ['sql-gaps-islands', 'sql-window-functions'],
            },
            {
              kind: 'mcq',
              id: 'p9-m2-l2-q2',
              prompt:
                'When computing Month-1 retention (`active_in_month_1 / cohort_size`), why is `INNER JOIN users u ON u.user_id = e.user_id` a dangerous bug?',
              options: [
                'INNER JOIN is slower than CROSS JOIN',
                'Users who signed up and never generated any event are excluded from `cohort_size`, artificially inflating retention rates',
                'INNER JOIN duplicates `signup_ts` values',
                'PostgreSQL does not support DATE_TRUNC with INNER JOIN',
              ],
              answer: 1,
              explanation:
                'Dropping zero-event signups shrinks the denominator (`cohort_size`), creating survivorship bias. Always start from `users` with a `LEFT JOIN` to `events`.',
              tags: ['sql-retention-cohorts', 'sql-joins'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-gaps-islands-streaks',
            title: 'SQL Drill 6: Consecutive Daily Login Streaks (Gaps & Islands)',
            prompt: `Setup populates \`user_daily_activity(user_id, activity_date)\` from the \`analytics\` dataset's \`events\` table (including multiple same-day events AND guaranteed consecutive multi-day streaks).

Find every consecutive streak of **at least 3 consecutive calendar days** (\`streak_days >= 3\`) for every user.

Return columns:
- \`user_id\`
- \`streak_start\` (\`DATE\`)
- \`streak_end\` (\`DATE\`)
- \`streak_days\` (\`INT\`)

Order by \`streak_days DESC, user_id ASC, streak_start ASC\`.`,
            datasets: ['analytics'],
            setup: `CREATE TABLE user_daily_activity (
  user_id INT NOT NULL,
  activity_date DATE NOT NULL
);
INSERT INTO user_daily_activity (user_id, activity_date)
SELECT user_id, event_ts::date FROM events;
-- Guarantee deterministic 4-day streak (with same-day duplicates!) and 3-day streak
INSERT INTO user_daily_activity (user_id, activity_date)
SELECT u.user_id, d::date
FROM (SELECT MIN(user_id) AS user_id FROM users) u
CROSS JOIN (VALUES
  ('2027-01-01'), ('2027-01-01'), ('2027-01-02'), ('2027-01-03'), ('2027-01-04'),
  ('2027-01-07'), ('2027-01-08'), ('2027-01-09')
) AS v(d);`,
            starter: `-- Detect consecutive daily streaks of >= 3 calendar days per user
SELECT 1;
`,
            hints: [
              'CTE 1 (`distinct_days`): `SELECT DISTINCT user_id, activity_date FROM user_daily_activity`.',
              'CTE 2 (`islands`): compute `activity_date - (ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY activity_date))::int AS island_key` (in PostgreSQL, `date - integer` subtracts that many days and returns a `date`!).',
              'Group by `user_id, island_key`, compute `MIN(activity_date) AS streak_start`, `MAX(activity_date) AS streak_end`, `COUNT(*)::int AS streak_days`, filter `HAVING COUNT(*) >= 3`, and order by `streak_days DESC, user_id ASC, streak_start ASC`.',
            ],
            solution: `WITH distinct_days AS (
  SELECT DISTINCT user_id, activity_date
  FROM user_daily_activity
),
islands AS (
  SELECT
    user_id,
    activity_date,
    activity_date - (ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY activity_date))::int AS island_key
  FROM distinct_days
)
SELECT
  user_id,
  MIN(activity_date) AS streak_start,
  MAX(activity_date) AS streak_end,
  COUNT(*)::int AS streak_days
FROM islands
GROUP BY user_id, island_key
HAVING COUNT(*) >= 3
ORDER BY streak_days DESC, user_id ASC, streak_start ASC;`,
            solutionExplanation:
              'Deduplicating to `(user_id, activity_date)` first neutralizes multiple same-day events. Subtracting `ROW_NUMBER()::int` from `DATE` yields an identical anchor date for every consecutive day in the same streak, letting a single `GROUP BY user_id, island_key` measure each streak cleanly.',
            difficulty: 'intermediate',
            tags: ['sql-gaps-islands', 'sql-window-functions'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Finds all consecutive streaks of 3+ calendar days',
                ordered: true,
                expected: `WITH distinct_days AS (
  SELECT DISTINCT user_id, activity_date
  FROM user_daily_activity
),
islands AS (
  SELECT
    user_id,
    activity_date,
    activity_date - (ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY activity_date))::int AS island_key
  FROM distinct_days
)
SELECT
  user_id,
  MIN(activity_date) AS streak_start,
  MAX(activity_date) AS streak_end,
  COUNT(*)::int AS streak_days
FROM islands
GROUP BY user_id, island_key
HAVING COUNT(*) >= 3
ORDER BY streak_days DESC, user_id ASC, streak_start ASC;`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-retention-cohort',
            title: 'SQL Drill 7: Monthly Signup Retention Cohorts (Month-0 vs. Month-1)',
            prompt: `Using the \`analytics\` dataset (\`users\` and \`events\`), build a monthly signup retention table:
- Group all users in \`users\` by their \`cohort_month\` (\`DATE_TRUNC('month', u.signup_ts)::date\`).
- \`cohort_size\`: total distinct users who signed up in that \`cohort_month\`.
- \`retained_m1_users\`: count of distinct users from that cohort who recorded **at least one event** in the calendar month immediately following their signup month (\`DATE_TRUNC('month', e.event_ts)::date = (DATE_TRUNC('month', u.signup_ts) + INTERVAL '1 month')::date\`).
- \`m1_retention_pct\`: \`ROUND((100.0 * retained_m1_users / NULLIF(cohort_size, 0))::numeric, 2)\`.

Return columns: \`cohort_month, cohort_size, retained_m1_users, m1_retention_pct\`, ordered by \`cohort_month ASC\`.`,
            datasets: ['analytics'],
            starter: `-- Monthly cohort size and Month-1 retention percentage
SELECT 1;
`,
            hints: [
              'Start from `users u` and `LEFT JOIN events e ON e.user_id = u.user_id` so users without events stay in `cohort_size`.',
              'Compute `COUNT(DISTINCT u.user_id)::int AS cohort_size` and `COUNT(DISTINCT CASE WHEN DATE_TRUNC(\'month\', e.event_ts)::date = (DATE_TRUNC(\'month\', u.signup_ts) + INTERVAL \'1 month\')::date THEN u.user_id END)::int AS retained_m1_users`.',
              'Calculate `m1_retention_pct` in an outer query or inline using `ROUND((100.0 * retained_m1_users / NULLIF(cohort_size, 0))::numeric, 2)`.',
            ],
            solution: `WITH cohorts AS (
  SELECT
    DATE_TRUNC('month', u.signup_ts)::date AS cohort_month,
    COUNT(DISTINCT u.user_id)::int AS cohort_size,
    COUNT(DISTINCT CASE
      WHEN DATE_TRUNC('month', e.event_ts)::date = (DATE_TRUNC('month', u.signup_ts) + INTERVAL '1 month')::date
      THEN u.user_id
    END)::int AS retained_m1_users
  FROM users u
  LEFT JOIN events e ON e.user_id = u.user_id
  GROUP BY DATE_TRUNC('month', u.signup_ts)::date
)
SELECT
  cohort_month,
  cohort_size,
  retained_m1_users,
  ROUND((100.0 * retained_m1_users / NULLIF(cohort_size, 0))::numeric, 2) AS m1_retention_pct
FROM cohorts
ORDER BY cohort_month ASC;`,
            solutionExplanation:
              'Using `LEFT JOIN` from `users` preserves zero-activity users in `cohort_size`, avoiding survivorship bias. Computing calendar-month equality with `DATE_TRUNC(\'month\', ...) + INTERVAL \'1 month\'` cleanly handles variable month lengths (28, 30, 31 days) and year rollovers.',
            difficulty: 'intermediate',
            tags: ['sql-retention-cohorts', 'sql-joins', 'sql-conditional-aggregation'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Computes exact monthly cohort sizes and Month-1 retention %',
                ordered: true,
                expected: `WITH cohorts AS (
  SELECT
    DATE_TRUNC('month', u.signup_ts)::date AS cohort_month,
    COUNT(DISTINCT u.user_id)::int AS cohort_size,
    COUNT(DISTINCT CASE
      WHEN DATE_TRUNC('month', e.event_ts)::date = (DATE_TRUNC('month', u.signup_ts) + INTERVAL '1 month')::date
      THEN u.user_id
    END)::int AS retained_m1_users
  FROM users u
  LEFT JOIN events e ON e.user_id = u.user_id
  GROUP BY DATE_TRUNC('month', u.signup_ts)::date
)
SELECT
  cohort_month,
  cohort_size,
  retained_m1_users,
  ROUND((100.0 * retained_m1_users / NULLIF(cohort_size, 0))::numeric, 2) AS m1_retention_pct
FROM cohorts
ORDER BY cohort_month ASC;`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-conversion-funnel',
            title: 'SQL Drill 8: E-Commerce Conversion Funnel by Acquisition Channel',
            prompt: `Using the \`analytics\` dataset (\`users\` and \`events\`), build a user-level conversion funnel grouped by \`u.acquisition_channel\`:
- \`acquisition_channel\`
- \`viewers\`: distinct users with a \`'page_view'\` event
- \`cart_adders\`: distinct users with an \`'add_to_cart'\` event
- \`checkouts\`: distinct users with a \`'checkout'\` event
- \`purchasers\`: distinct users with a \`'purchase'\` event
- \`view_to_purchase_pct\`: \`COALESCE(ROUND((100.0 * purchasers / NULLIF(viewers, 0))::numeric, 2), 0.00)\`

Start from \`users\` with a \`LEFT JOIN\` to \`events\` so channels with zero events still appear. Order by \`view_to_purchase_pct DESC, acquisition_channel ASC\`.`,
            datasets: ['analytics'],
            starter: `-- User-level conversion funnel by acquisition_channel
SELECT 1;
`,
            hints: [
              'In a CTE, `LEFT JOIN events e ON e.user_id = u.user_id` and aggregate with `COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = \'page_view\')::int` for each of the four funnel stages.',
              'Compute `COALESCE(ROUND((100.0 * purchasers / NULLIF(viewers, 0))::numeric, 2), 0.00)` in the outer query.',
              'Order by `view_to_purchase_pct DESC, acquisition_channel ASC`.',
            ],
            solution: `WITH funnel AS (
  SELECT
    u.acquisition_channel,
    COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'page_view')::int AS viewers,
    COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'add_to_cart')::int AS cart_adders,
    COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'checkout')::int AS checkouts,
    COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'purchase')::int AS purchasers
  FROM users u
  LEFT JOIN events e ON e.user_id = u.user_id
  GROUP BY u.acquisition_channel
)
SELECT
  acquisition_channel,
  viewers,
  cart_adders,
  checkouts,
  purchasers,
  COALESCE(ROUND((100.0 * purchasers / NULLIF(viewers, 0))::numeric, 2), 0.00) AS view_to_purchase_pct
FROM funnel
ORDER BY view_to_purchase_pct DESC, acquisition_channel ASC;`,
            solutionExplanation:
              'PostgreSQL\'s `FILTER (WHERE ...)` clause computes all four funnel stage distinct counts in one clean pass without four separate self-joins. Wrapping division in `NULLIF(..., 0)` + `COALESCE(..., 0.00)` prevents division-by-zero errors on channels with no views.',
            difficulty: 'intermediate',
            tags: ['sql-funnel', 'sql-conditional-aggregation'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Computes exact funnel stage user counts and conversion rate per channel',
                ordered: true,
                expected: `WITH funnel AS (
  SELECT
    u.acquisition_channel,
    COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'page_view')::int AS viewers,
    COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'add_to_cart')::int AS cart_adders,
    COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'checkout')::int AS checkouts,
    COUNT(DISTINCT e.user_id) FILTER (WHERE e.event_name = 'purchase')::int AS purchasers
  FROM users u
  LEFT JOIN events e ON e.user_id = u.user_id
  GROUP BY u.acquisition_channel
)
SELECT
  acquisition_channel,
  viewers,
  cart_adders,
  checkouts,
  purchasers,
  COALESCE(ROUND((100.0 * purchasers / NULLIF(viewers, 0))::numeric, 2), 0.00) AS view_to_purchase_pct
FROM funnel
ORDER BY view_to_purchase_pct DESC, acquisition_channel ASC;`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-sessionization',
            title: 'SQL Drill 9: Clickstream 30-Minute Inactivity Sessionization',
            prompt: `Ignore the raw \`session_id\` column in \`analytics.events\` and **recompute user sessions from scratch**: a new session begins whenever a user's first event occurs OR more than **30 minutes (1800 seconds)** have elapsed since their previous event (ordered by \`event_ts ASC, event_id ASC\`).

Aggregate each user's recomputed sessions and return the **top 10 users by \`session_count DESC, user_id ASC\`** with columns:
- \`user_id\`
- \`session_count\` (\`INT\`)
- \`total_events\` (\`INT\`)
- \`avg_events_per_session\` (\`ROUND((total_events::numeric / session_count), 2)\`)`,
            datasets: ['analytics'],
            starter: `-- Re-sessionize analytics.events using a 30-minute (1800s) inactivity gap
SELECT 1;
`,
            hints: [
              'CTE 1 (`flagged`): compute `prev_ts = LAG(event_ts) OVER (PARTITION BY user_id ORDER BY event_ts ASC, event_id ASC)` and `is_new_session = CASE WHEN prev_ts IS NULL OR EXTRACT(EPOCH FROM (event_ts - prev_ts)) > 1800 THEN 1 ELSE 0 END`. (Avoid nesting window functions by doing `LAG` in CTE 1 and `CASE` in CTE 2, or compute `LAG` directly inside `CASE`.)',
              'CTE 2 (`sessioned`): compute `SUM(is_new_session) OVER (PARTITION BY user_id ORDER BY event_ts ASC, event_id ASC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS session_num`.',
              'Aggregate per `user_id`: `COUNT(DISTINCT session_num)::int AS session_count`, `COUNT(*)::int AS total_events`, and `ROUND((COUNT(*)::numeric / COUNT(DISTINCT session_num)), 2) AS avg_events_per_session`, then `ORDER BY session_count DESC, user_id ASC LIMIT 10`.',
            ],
            solution: `WITH deltas AS (
  SELECT
    user_id,
    event_id,
    event_ts,
    LAG(event_ts) OVER (PARTITION BY user_id ORDER BY event_ts ASC, event_id ASC) AS prev_ts
  FROM events
),
flags AS (
  SELECT
    user_id,
    event_id,
    event_ts,
    CASE
      WHEN prev_ts IS NULL OR EXTRACT(EPOCH FROM (event_ts - prev_ts)) > 1800 THEN 1
      ELSE 0
    END AS is_new_session
  FROM deltas
),
sessioned AS (
  SELECT
    user_id,
    SUM(is_new_session) OVER (
      PARTITION BY user_id
      ORDER BY event_ts ASC, event_id ASC
      ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    ) AS session_num
  FROM flags
)
SELECT
  user_id,
  COUNT(DISTINCT session_num)::int AS session_count,
  COUNT(*)::int AS total_events,
  ROUND((COUNT(*)::numeric / COUNT(DISTINCT session_num)), 2) AS avg_events_per_session
FROM sessioned
GROUP BY user_id
ORDER BY session_count DESC, user_id ASC
LIMIT 10;`,
            solutionExplanation:
              'Separating `LAG()` (boundary detection) and cumulative `SUM()` (session numbering) into stacked CTEs is the textbook PostgreSQL sessionization pattern because SQL forbids nesting one window function inside another.',
            difficulty: 'advanced',
            tags: ['sql-sessionization', 'sql-window-functions', 'sql-time-series'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Correctly sessionizes events with 1800s inactivity gap',
                ordered: true,
                expected: `WITH deltas AS (
  SELECT
    user_id,
    event_id,
    event_ts,
    LAG(event_ts) OVER (PARTITION BY user_id ORDER BY event_ts ASC, event_id ASC) AS prev_ts
  FROM events
),
flags AS (
  SELECT
    user_id,
    event_id,
    event_ts,
    CASE
      WHEN prev_ts IS NULL OR EXTRACT(EPOCH FROM (event_ts - prev_ts)) > 1800 THEN 1
      ELSE 0
    END AS is_new_session
  FROM deltas
),
sessioned AS (
  SELECT
    user_id,
    SUM(is_new_session) OVER (
      PARTITION BY user_id
      ORDER BY event_ts ASC, event_id ASC
      ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    ) AS session_num
  FROM flags
)
SELECT
  user_id,
  COUNT(DISTINCT session_num)::int AS session_count,
  COUNT(*)::int AS total_events,
  ROUND((COUNT(*)::numeric / COUNT(DISTINCT session_num)), 2) AS avg_events_per_session
FROM sessioned
GROUP BY user_id
ORDER BY session_count DESC, user_id ASC
LIMIT 10;`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-mom-growth',
            title: 'SQL Drill 10: Month-over-Month (MoM) Delivered Revenue Growth %',
            prompt: `Using the \`ecommerce\` dataset (\`orders\` and \`order_items\`), calculate monthly delivered gross revenue (\`status = 'delivered'\`) and Month-over-Month growth percentage using \`LAG()\`.

Return columns:
- \`sales_month\` (\`DATE_TRUNC('month', o.order_ts)::date\`)
- \`monthly_revenue\` (\`ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2)\`)
- \`prev_month_revenue\` (previous month's \`monthly_revenue\`, \`NULL\` for the first month)
- \`mom_growth_pct\` (\`ROUND(((monthly_revenue - prev_month_revenue) * 100.0 / NULLIF(prev_month_revenue, 0))::numeric, 2)\`, \`NULL\` for the first month)

Order by \`sales_month ASC\`.`,
            datasets: ['ecommerce'],
            starter: `-- Monthly delivered revenue and Month-over-Month growth %
SELECT 1;
`,
            hints: [
              'Aggregate monthly revenue in CTE 1 (`monthly`) filtering `WHERE o.status = \'delivered\'`.',
              'Use `LAG(monthly_revenue, 1) OVER (ORDER BY sales_month ASC)` in CTE 2 (`lagged`).',
              'Compute `ROUND(((monthly_revenue - prev_month_revenue) * 100.0 / NULLIF(prev_month_revenue, 0))::numeric, 2)` in the outer query.',
            ],
            solution: `WITH monthly AS (
  SELECT
    DATE_TRUNC('month', o.order_ts)::date AS sales_month,
    ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2) AS monthly_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status = 'delivered'
  GROUP BY DATE_TRUNC('month', o.order_ts)::date
),
lagged AS (
  SELECT
    sales_month,
    monthly_revenue,
    LAG(monthly_revenue, 1) OVER (ORDER BY sales_month ASC) AS prev_month_revenue
  FROM monthly
)
SELECT
  sales_month,
  monthly_revenue,
  prev_month_revenue,
  ROUND(((monthly_revenue - prev_month_revenue) * 100.0 / NULLIF(prev_month_revenue, 0))::numeric, 2) AS mom_growth_pct
FROM lagged
ORDER BY sales_month ASC;`,
            solutionExplanation:
              'Computing `LAG(monthly_revenue)` in an intermediate CTE avoids repeating the window expression twice in the growth formula, making the query cleaner and easier for reviewers to audit.',
            difficulty: 'beginner',
            tags: ['sql-time-series', 'sql-window-functions'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Computes exact monthly revenue and MoM growth percentage',
                ordered: true,
                expected: `WITH monthly AS (
  SELECT
    DATE_TRUNC('month', o.order_ts)::date AS sales_month,
    ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2) AS monthly_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status = 'delivered'
  GROUP BY DATE_TRUNC('month', o.order_ts)::date
),
lagged AS (
  SELECT
    sales_month,
    monthly_revenue,
    LAG(monthly_revenue, 1) OVER (ORDER BY sales_month ASC) AS prev_month_revenue
  FROM monthly
)
SELECT
  sales_month,
  monthly_revenue,
  prev_month_revenue,
  ROUND(((monthly_revenue - prev_month_revenue) * 100.0 / NULLIF(prev_month_revenue, 0))::numeric, 2) AS mom_growth_pct
FROM lagged
ORDER BY sales_month ASC;`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Forgetting `SELECT DISTINCT` before subtracting `ROW_NUMBER()` in Gaps & Islands.',
        'Using `INNER JOIN` instead of `LEFT JOIN` in cohort retention queries, hiding churned zero-activity users.',
        'Forgetting `NULLIF(denom, 0)` on conversion and growth percentages.',
      ],
      troubleshooting: [
        {
          problem: 'PostgreSQL reports `window function calls cannot be nested` during sessionization.',
          fix: 'Split `LAG(...)` into the first CTE and the cumulative `SUM(is_new_session) OVER (...)` into the next CTE.',
        },
      ],
      references: [
        {
          title: 'PostgreSQL Documentation — Date/Time Functions and Operators',
          url: 'https://www.postgresql.org/docs/current/functions-datetime.html',
          publisher: 'PostgreSQL Global Development Group',
        },
        {
          title: 'PostgreSQL Documentation — Aggregate Expressions (FILTER Clause)',
          url: 'https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-AGGREGATES',
          publisher: 'PostgreSQL Global Development Group',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 3: SQL Interview Patterns III                             */
    /* ================================================================ */
    {
      id: 'p9-m2-l3-sql-advanced-joins-hierarchies',
      title: 'SQL Interview Patterns III: Anti-Joins, Recursive CTEs, Pivots & SLAs',
      summary:
        'Eliminate the NOT IN NULL trap with anti-joins, traverse org hierarchies with Recursive CTEs, pivot metrics in a single table scan, and measure logistics delivery SLAs.',
      minutes: 55,
      tier: 'browser',
      objectives: [
        'Explain SQL three-valued logic and why NOT IN silently returns 0 rows when a subquery contains NULL',
        'Write cycle-safe WITH RECURSIVE CTEs to traverse hierarchical parent-child graphs',
        'Build multi-metric single-scan pivots using conditional aggregation (FILTER / CASE)',
        'Combine SLA threshold checks and window ranking on real operational logistics tables',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Pattern 1: Anti-Joins & The Infamous \`NOT IN\` NULL Trap

Suppose an interviewer asks: *"Find all customers who have NEVER had a delivered order."*

Many candidates write:
\`\`\`sql
-- DANGEROUS if the subquery can EVER emit a NULL!
SELECT customer_id FROM customers
WHERE customer_id NOT IN (SELECT customer_id FROM orders WHERE status = 'delivered');
\`\`\`

**Why senior engineers forbid \`NOT IN (subquery)\`:** SQL uses **three-valued logic** (\`TRUE\`, \`FALSE\`, \`UNKNOWN\`). Evaluating \`42 NOT IN (10, 20, NULL)\` expands to \`42 <> 10 AND 42 <> 20 AND 42 <> NULL\`, which evaluates to \`TRUE AND TRUE AND UNKNOWN = UNKNOWN\`. Because \`WHERE\` drops \`UNKNOWN\`, **a single \`NULL\` in the subquery makes \`NOT IN\` return ZERO rows silently!**

Always use **\`NOT EXISTS\`** (a true anti-join that PostgreSQL's planner turns into a fast Hash Anti Join and handles \`NULL\`s safely):
\`\`\`sql
SELECT c.customer_id
FROM customers c
WHERE NOT EXISTS (
  SELECT 1 FROM orders o
  WHERE o.customer_id = c.customer_id AND o.status = 'delivered'
);
\`\`\`

---

## Pattern 2: Recursive CTEs for Org Charts & Dependency Graphs

Every \`WITH RECURSIVE\` CTE has **three parts**:
1. **Anchor (Base Case):** Selects the root nodes (e.g., executives with \`manager_id IS NULL\` at \`depth = 1\`).
2. **\`UNION ALL\`** (faster than \`UNION\`, which forces deduplication sorts on every iteration).
3. **Recursive Member:** Joins the CTE back onto the base table (\`e.manager_id = h.emp_id\`) incrementing \`depth + 1\`, plus a safety guard (\`WHERE h.depth < 20\`) so a corrupted circular \`manager_id\` never causes an infinite loop!

\`\`\`mermaid
flowchart LR
    A["1. Anchor Query\n(manager_id IS NULL, depth = 1)"] --> WT["Working Table"]
    WT --> Rec["2. Recursive Term\n(JOIN employees ON manager_id = emp_id)"]
    Rec -- "New rows found" --> WT
    Rec -- "0 rows found" --> Done["3. UNION ALL Final Result"]
\`\`\`

### Query Optimizer Insight: \`NOT EXISTS\` vs. \`LEFT JOIN ... IS NULL\` vs. \`NOT IN\`
Interviewers love asking *"Is \`NOT EXISTS\` faster than \`LEFT JOIN ... WHERE right.id IS NULL\`?"*
- In **PostgreSQL, Snowflake, BigQuery, and DuckDB**, modern cost-based optimizers compile **both** \`NOT EXISTS\` and \`LEFT JOIN ... WHERE right.pk IS NULL\` into the exact same **Hash Anti Join** (or Merge Anti Join) physical operator — stopping immediately on the first match!
- **Why \`NOT EXISTS\` still wins on readability and safety:** (1) It explicitly communicates anti-join intent; (2) it cannot accidentally introduce fan-out duplicates if the right-hand join key isn't unique; and (3) unlike \`NOT IN (subquery)\`, it can NEVER silently collapse to 0 rows when a nullable column enters the subquery!

### Recursive Rollups: Computing Total Reporting-Tree Headcount & Salary Budget
Walking top-down assigns \`depth\` and \`top_exec\`. What if HR asks *"How many total direct + indirect reports roll up under each manager?"* Anchor **every** employee as their own ancestor (\`ancestor_id = emp_id, descendant_id = emp_id\`), then recursively walk downward attaching every report under every ancestor — giving a complete **closure table** so \`GROUP BY ancestor_id\` aggregates full org-tree headcount and budget in a single query!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l3-q0',
              prompt:
                'Why do senior engineers prefer `UNION ALL` over `UNION` inside a `WITH RECURSIVE` hierarchy traversal on a clean acyclic org chart?',
              options: [
                '`UNION` is illegal inside `WITH RECURSIVE`',
                '`UNION` forces an extra sort/hash deduplication step on every recursive iteration, whereas `UNION ALL` streams newly discovered tree levels directly with zero deduplication overhead',
                '`UNION ALL` automatically detects infinite cycles',
                '`UNION ALL` skips the anchor query',
              ],
              answer: 1,
              explanation:
                'On an acyclic tree (or when using an explicit `CYCLE` / path guard), `UNION ALL` avoids redundant deduplication work on every iteration — saving memory and CPU on large graphs.',
              tags: ['sql-recursive-cte', 'sql-performance'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Pattern 3: Single-Scan Conditional Pivots & SLA Compliance

Instead of scanning a 500M-row \`deals\` or \`shipments\` table three separate times (once for won deals, once for lost deals, once for open deals), scan the table **once** and pivot with \`FILTER (WHERE ...)\` or \`SUM(CASE WHEN ...)\`. In cloud warehouses billed by bytes scanned (BigQuery, Athena), turning three table scans into one cuts query cost by **66%**!

### Portability Note: PostgreSQL \`FILTER\` vs. Universal ANSI \`CASE WHEN\`
- **PostgreSQL, DuckDB, Trino/Athena, SQLite:** Support concise \`COUNT(*) FILTER (WHERE stage = 'won')\` and \`SUM(amount) FILTER (WHERE stage = 'won')\`.
- **BigQuery, Snowflake, Redshift, MySQL, Spark SQL:** Use \`COUNT(CASE WHEN stage = 'won' THEN 1 END)\` (note: **no \`ELSE 0\`** inside \`COUNT\`, because \`COUNT(0)\` counts zeros as non-null!) and \`COALESCE(SUM(CASE WHEN stage = 'won' THEN amount END), 0)\`.
Remembering that \`COUNT(CASE WHEN ... THEN 1 ELSE 0 END)\` counts **every row** instead of matching rows saves candidates from one of the most embarrassing live-interview bugs!

### Operational SLA Edge Cases (In-Flight vs. Delivered Shipments)
When auditing logistics delivery SLAs (\`delivered_ts <= promised_ts\`):
1. **Separate completed vs. in-flight shipments:** An undelivered parcel has \`delivered_ts IS NULL\`. Never silently lump in-flight parcels into "late" OR drop depots that currently have zero delivered parcels (\`LEFT JOIN\` with right-table condition inside \`ON\`, never in \`WHERE\`!).
2. **Use \`NULLIF\` + \`COALESCE\` for SLA percentages:** A newly opened depot with 0 completed deliveries should show \`0\` delivered shipments and \`NULL\` (or \`0.00\`) SLA rate cleanly rather than throwing \`division by zero\`.

---

## Pattern 4: Worked Walkthrough — Three-Valued Logic, Recursive Iteration & SCD Point-in-Time Joins

### 1. Proving the \`NOT IN\` NULL Trap Step-by-Step
Suppose \`orders\` contains \`customer_id IN (1, 2, NULL)\`. When PostgreSQL tests customer \`c.customer_id = 3\` against \`WHERE c.customer_id NOT IN (SELECT customer_id FROM orders)\`:
\`\`\`text
3 NOT IN (1, 2, NULL)
  ≡ (3 <> 1) AND (3 <> 2) AND (3 <> NULL)
  ≡   TRUE   AND   TRUE   AND   UNKNOWN
  ≡ UNKNOWN   -->  WHERE drops row 3!
\`\`\`
By contrast, \`WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)\` evaluates \`3 = NULL\` as \`UNKNOWN\` inside the subquery, finds **no matching row**, so \`NOT EXISTS\` returns **\`TRUE\`** — keeping customer 3 safely!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l3-q1',
              prompt:
                'What does `SELECT 1 WHERE 5 NOT IN (1, 2, NULL)` return in PostgreSQL?',
              options: [
                'Returns `1` because 5 is not equal to 1 or 2',
                'Returns **0 rows** because `5 <> NULL` evaluates to `UNKNOWN`, making the entire AND expression `UNKNOWN`',
                'Raises a syntax error',
                'Returns `NULL` as a single row',
              ],
              answer: 1,
              explanation:
                'Under SQL three-valued logic, `x NOT IN (a, b, NULL)` can never be `TRUE` — it is either `FALSE` (if `x` matches `a` or `b`) or `UNKNOWN` (filtered out by `WHERE`). Use `NOT EXISTS` for safe anti-joins.',
              tags: ['sql-anti-join', 'sql-nulls'],
            },
          ],
        },
        {
          type: 'text',
          md: `### 2. Tracing a \`WITH RECURSIVE\` Org Query Iteration-by-Iteration
Given \`Ada (id=1, mgr=NULL) → Grace (id=2, mgr=1) → Alan (id=3, mgr=2)\`:
- **Iteration 0 (Anchor):** Working table = \`[(emp=1, top_exec=1, depth=1)]\`.
- **Iteration 1 (Recursive join):** Finds \`emp=2\` whose \`manager_id=1\` → emits \`[(emp=2, top_exec=1, depth=2)]\`.
- **Iteration 2 (Recursive join):** Finds \`emp=3\` whose \`manager_id=2\` → emits \`[(emp=3, top_exec=1, depth=3)]\`.
- **Iteration 3:** Zero rows match \`manager_id=3\` → working table empty → loop terminates and unions all 3 rows!

In PostgreSQL 14+, you can also append \`CYCLE emp_id SET is_cycle USING path\` to detect corrupted management loops automatically without relying solely on a fixed depth ceiling.

### 3. Bonus Interview Pattern: Point-in-Time SCD / Salary History Lookup
In senior SQL rounds, you are frequently handed \`salary_history(emp_id, effective_from, salary)\` and asked: *"What was each employee's salary on \`2025-06-30\`?"* Two clean PostgreSQL patterns solve this without self-join explosions:
\`\`\`sql
-- Cleanest PostgreSQL pattern: filter effective_from <= target_date, pick latest via ROW_NUMBER()
WITH as_of AS (
  SELECT
    emp_id,
    salary,
    effective_from,
    ROW_NUMBER() OVER (PARTITION BY emp_id ORDER BY effective_from DESC) AS rn
  FROM salary_history
  WHERE effective_from <= DATE '2025-06-30'
)
SELECT emp_id, salary AS salary_on_2025_06_30
FROM as_of
WHERE rn = 1;
\`\`\`

### 4. Reading \`EXPLAIN\` Plans: Anti-Join vs. SubPlan & Bottom-Up Org Rollup
Run \`EXPLAIN ANALYZE\` on \`NOT IN\` vs. \`NOT EXISTS\` in PostgreSQL and watch the physical plan change dramatically:
- **\`WHERE c.customer_id NOT IN (SELECT o.customer_id FROM orders o)\`** (when \`o.customer_id\` is nullable): PostgreSQL **cannot** use a Hash Anti Join because of three-valued \`NULL\` semantics — it degrades to a slow **\`SubPlan\`** scanning or hashing the subquery repeatedly!
- **\`WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)\`**: Compiles cleanly into a single-pass **\`Hash Anti Join\`** in linear $O(N + M)$ time!

And here is the exact **Bottom-Up Recursive Closure Rollup** that answers *"What is the total reporting-tree headcount and salary budget rolling up under every manager?"* in one clean pass:
\`\`\`sql
WITH RECURSIVE org_closure AS (
  -- Every employee is their own ancestor at depth 0
  SELECT emp_id AS manager_root_id, emp_id AS member_id, salary, 0 AS depth
  FROM employees
  UNION ALL
  SELECT oc.manager_root_id, e.emp_id AS member_id, e.salary, oc.depth + 1
  FROM org_closure oc
  JOIN employees e ON e.manager_id = oc.member_id
  WHERE oc.depth < 20
)
SELECT
  manager_root_id AS emp_id,
  COUNT(*) - 1 AS total_reports,
  SUM(salary) AS total_org_salary_budget
FROM org_closure
GROUP BY manager_root_id;
\`\`\`

### Real-World Industry Application
Anti-joins power daily churn and orphan-record quality audits; Recursive CTEs resolve multi-tier e-commerce category trees and dbt/Airflow DAG dependency graphs; and single-scan conditional pivots power executive KPI scorecards while keeping cloud warehouse scan costs minimal.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Common Trap: Putting Right-Table Filters in `WHERE` After a `LEFT JOIN`',
          md: `Writing \`FROM depots d LEFT JOIN shipments s ON s.origin_depot = d.depot_id WHERE s.delivered_ts IS NOT NULL\` **silently destroys the LEFT JOIN** — depots with zero shipments have \`s.delivered_ts = NULL\` and get filtered out! Always place right-table filters inside the \`ON\` clause (\`AND s.delivered_ts IS NOT NULL\`).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p9-m2-l3-q2',
              prompt:
                'In a `WITH RECURSIVE` CTE traversing a management tree, adding a depth guard (such as `WHERE h.depth < 50`) or tracking visited IDs protects production queries from hanging forever on cyclic data.',
              answer: true,
              explanation:
                'True. Real HR and dependency tables occasionally contain data-entry cycles (A manages B and B manages A). PostgreSQL 14+ also supports the `CYCLE` clause, and an explicit depth limit or path array check guarantees termination.',
              tags: ['sql-recursive-cte'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-antijoin-churn',
            title: 'SQL Drill 11: Safe Anti-Join — Customers Without Delivered Orders',
            prompt: `Using the \`ecommerce\` dataset (\`customers\` and \`orders\`), find every customer who has **never had a \`'delivered'\` order** (this includes customers with zero orders at all AND customers whose orders were only \`placed\`, \`shipped\`, \`cancelled\`, or \`returned\`).

Use a safe anti-join (\`NOT EXISTS\` or \`LEFT JOIN ... IS NULL\`).

Return columns: \`customer_id, email, country, signup_date\`, ordered by \`customer_id ASC\`.`,
            datasets: ['ecommerce'],
            starter: `-- Find customers who have zero delivered orders
SELECT customer_id, email, country, signup_date
FROM customers
ORDER BY customer_id ASC;
`,
            hints: [
              'Use `WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id AND o.status = \'delivered\')`.',
              'If you use `LEFT JOIN`, make sure `o.status = \'delivered\'` goes inside the `ON` clause (NOT the `WHERE` clause, which would turn the LEFT JOIN into an INNER JOIN!).',
              'Order by `c.customer_id ASC`.',
            ],
            solution: `SELECT
  c.customer_id,
  c.email,
  c.country,
  c.signup_date
FROM customers c
WHERE NOT EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.customer_id = c.customer_id
    AND o.status = 'delivered'
)
ORDER BY c.customer_id ASC;`,
            solutionExplanation:
              '`NOT EXISTS` expresses an anti-join directly, avoids the `NOT IN` NULL trap, and avoids the common `LEFT JOIN` mistake of accidentally putting `o.status = \'delivered\'` into the `WHERE` clause.',
            difficulty: 'beginner',
            tags: ['sql-anti-join', 'sql-joins'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Finds all customers with no delivered orders',
                ordered: true,
                expected: `SELECT
  c.customer_id,
  c.email,
  c.country,
  c.signup_date
FROM customers c
WHERE NOT EXISTS (
  SELECT 1
  FROM orders o
  WHERE o.customer_id = c.customer_id
    AND o.status = 'delivered'
)
ORDER BY c.customer_id ASC;`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-recursive-org',
            title: 'SQL Drill 12: Recursive CTE — Organizational Hierarchy & Depth',
            prompt: `Using the \`employees\` dataset (\`employees\`), write a \`WITH RECURSIVE\` query to traverse the management reporting tree:
- Top-level executives (\`manager_id IS NULL\`) have \`depth = 1\` and \`top_exec_id = emp_id\`.
- Direct reports of a manager at \`depth = d\` have \`depth = d + 1\` and inherit their manager's \`top_exec_id\`.

Return columns: \`emp_id, first_name, last_name, manager_id, top_exec_id, depth\`.
Order by \`depth ASC, emp_id ASC\`.`,
            datasets: ['employees'],
            starter: `-- Traverse employees(emp_id, manager_id) with WITH RECURSIVE
WITH RECURSIVE org AS (
  SELECT emp_id, first_name, last_name, manager_id, emp_id AS top_exec_id, 1 AS depth
  FROM employees
  WHERE manager_id IS NULL
)
SELECT * FROM org;
`,
            hints: [
              'Add `UNION ALL` followed by the recursive SELECT joining `employees e JOIN org o ON e.manager_id = o.emp_id`.',
              'In the recursive member, carry `o.top_exec_id` forward and compute `o.depth + 1 AS depth` with a cycle guard `WHERE o.depth < 20`.',
              'Select `emp_id, first_name, last_name, manager_id, top_exec_id, depth` ordered by `depth ASC, emp_id ASC`.',
            ],
            solution: `WITH RECURSIVE org AS (
  SELECT
    emp_id,
    first_name,
    last_name,
    manager_id,
    emp_id AS top_exec_id,
    1 AS depth
  FROM employees
  WHERE manager_id IS NULL

  UNION ALL

  SELECT
    e.emp_id,
    e.first_name,
    e.last_name,
    e.manager_id,
    o.top_exec_id,
    o.depth + 1 AS depth
  FROM employees e
  JOIN org o ON e.manager_id = o.emp_id
  WHERE o.depth < 20
)
SELECT emp_id, first_name, last_name, manager_id, top_exec_id, depth
FROM org
ORDER BY depth ASC, emp_id ASC;`,
            solutionExplanation:
              'The anchor picks root executives (`manager_id IS NULL`), and each recursive step joins direct reports (`e.manager_id = o.emp_id`) while propagating `top_exec_id` and incrementing `depth`.',
            difficulty: 'intermediate',
            tags: ['sql-recursive-cte', 'sql-hierarchies'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Computes exact org depth and root executive for every employee',
                ordered: true,
                expected: `WITH RECURSIVE org AS (
  SELECT
    emp_id,
    first_name,
    last_name,
    manager_id,
    emp_id AS top_exec_id,
    1 AS depth
  FROM employees
  WHERE manager_id IS NULL

  UNION ALL

  SELECT
    e.emp_id,
    e.first_name,
    e.last_name,
    e.manager_id,
    o.top_exec_id,
    o.depth + 1 AS depth
  FROM employees e
  JOIN org o ON e.manager_id = o.emp_id
  WHERE o.depth < 20
)
SELECT emp_id, first_name, last_name, manager_id, top_exec_id, depth
FROM org
ORDER BY depth ASC, emp_id ASC;`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-conditional-pivot',
            title: 'SQL Drill 13: Single-Scan Sales Rep Pipeline Pivot & Win Rate',
            prompt: `Using the \`sales\` dataset (\`sales_reps\` and \`deals\`), build a single-scan performance summary for **every sales rep** (use \`LEFT JOIN\` so reps with zero deals still appear):
- \`rep_id\`
- \`rep_name\` (\`sales_reps.name\`)
- \`won_deals\`: count of deals with \`stage = 'won'\`
- \`lost_deals\`: count of deals with \`stage = 'lost'\`
- \`open_deals\`: count of deals with \`stage IN ('lead', 'qualified', 'proposal')\`
- \`won_revenue\`: \`COALESCE(ROUND(SUM(d.amount) FILTER (WHERE d.stage = 'won')::numeric, 2), 0.00)\`
- \`win_rate_pct\`: \`COALESCE(ROUND((100.0 * won_deals / NULLIF(won_deals + lost_deals, 0))::numeric, 2), 0.00)\`

Order by \`won_revenue DESC, rep_id ASC\`.`,
            datasets: ['sales'],
            starter: `-- Single-scan sales rep pivot with win rate
SELECT 1;
`,
            hints: [
              'LEFT JOIN `sales_reps r` to `deals d ON d.rep_id = r.rep_id` and group by `r.rep_id, r.name`.',
              'Use `COUNT(d.deal_id) FILTER (WHERE d.stage = \'won\')::int` (counting `d.deal_id` rather than `*` is good defensive practice with LEFT JOINs).',
              'Wrap `won_revenue` and `win_rate_pct` with `COALESCE(..., 0.00)` and `NULLIF(won_deals + lost_deals, 0)`.',
            ],
            solution: `WITH rep_stats AS (
  SELECT
    r.rep_id,
    r.name AS rep_name,
    COUNT(d.deal_id) FILTER (WHERE d.stage = 'won')::int AS won_deals,
    COUNT(d.deal_id) FILTER (WHERE d.stage = 'lost')::int AS lost_deals,
    COUNT(d.deal_id) FILTER (WHERE d.stage IN ('lead', 'qualified', 'proposal'))::int AS open_deals,
    COALESCE(ROUND(SUM(d.amount) FILTER (WHERE d.stage = 'won')::numeric, 2), 0.00) AS won_revenue
  FROM sales_reps r
  LEFT JOIN deals d ON d.rep_id = r.rep_id
  GROUP BY r.rep_id, r.name
)
SELECT
  rep_id,
  rep_name,
  won_deals,
  lost_deals,
  open_deals,
  won_revenue,
  COALESCE(
    ROUND((100.0 * won_deals / NULLIF(won_deals + lost_deals, 0))::numeric, 2),
    0.00
  ) AS win_rate_pct
FROM rep_stats
ORDER BY won_revenue DESC, rep_id ASC;`,
            solutionExplanation:
              'Using `FILTER (WHERE ...)` pivots three deal-stage counts and won revenue in one scan over `deals`, while `LEFT JOIN` and `COALESCE` ensure zero-deal reps produce clean `0.00` metrics rather than `NULL`s.',
            difficulty: 'intermediate',
            tags: ['sql-conditional-aggregation', 'sql-joins'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Computes exact rep deal counts, won revenue, and win rate',
                ordered: true,
                expected: `WITH rep_stats AS (
  SELECT
    r.rep_id,
    r.name AS rep_name,
    COUNT(d.deal_id) FILTER (WHERE d.stage = 'won')::int AS won_deals,
    COUNT(d.deal_id) FILTER (WHERE d.stage = 'lost')::int AS lost_deals,
    COUNT(d.deal_id) FILTER (WHERE d.stage IN ('lead', 'qualified', 'proposal'))::int AS open_deals,
    COALESCE(ROUND(SUM(d.amount) FILTER (WHERE d.stage = 'won')::numeric, 2), 0.00) AS won_revenue
  FROM sales_reps r
  LEFT JOIN deals d ON d.rep_id = r.rep_id
  GROUP BY r.rep_id, r.name
)
SELECT
  rep_id,
  rep_name,
  won_deals,
  lost_deals,
  open_deals,
  won_revenue,
  COALESCE(
    ROUND((100.0 * won_deals / NULLIF(won_deals + lost_deals, 0))::numeric, 2),
    0.00
  ) AS win_rate_pct
FROM rep_stats
ORDER BY won_revenue DESC, rep_id ASC;`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-sla-on-time-logistics',
            title: 'SQL Drill 14: Depot Delivery SLA Compliance & Ranking',
            prompt: `Using the \`logistics\` dataset (\`depots\` and \`shipments\`), evaluate on-time delivery SLA compliance per origin depot across all delivered shipments (\`s.delivered_ts IS NOT NULL\`):
- A shipment is **on time** if \`s.delivered_ts <= s.promised_ts\`, otherwise **late**.
- Return columns:
  - \`depot_id\`
  - \`depot_name\` (\`depots.name\`)
  - \`delivered_count\` (\`INT\`)
  - \`on_time_count\` (\`INT\`)
  - \`late_count\` (\`INT\`)
  - \`on_time_pct\` (\`COALESCE(ROUND((100.0 * on_time_count / NULLIF(delivered_count, 0))::numeric, 2), 0.00)\`)
  - \`sla_rank\` (\`DENSE_RANK() OVER (ORDER BY on_time_pct DESC)\`)

Include all depots (via \`LEFT JOIN\` with \`s.delivered_ts IS NOT NULL\` inside the \`ON\` clause). Order by \`sla_rank ASC, depot_id ASC\`.`,
            datasets: ['logistics'],
            starter: `-- Depot delivery SLA compliance and ranking
SELECT 1;
`,
            hints: [
              'Join `depots d LEFT JOIN shipments s ON s.origin_depot = d.depot_id AND s.delivered_ts IS NOT NULL`.',
              'Compute `delivered_count`, `on_time_count`, `late_count`, and `on_time_pct` in a CTE.',
              'Apply `DENSE_RANK() OVER (ORDER BY on_time_pct DESC) AS sla_rank` in the outer query and order by `sla_rank ASC, depot_id ASC`.',
            ],
            solution: `WITH depot_sla AS (
  SELECT
    d.depot_id,
    d.name AS depot_name,
    COUNT(s.shipment_id)::int AS delivered_count,
    COUNT(s.shipment_id) FILTER (WHERE s.delivered_ts <= s.promised_ts)::int AS on_time_count,
    COUNT(s.shipment_id) FILTER (WHERE s.delivered_ts > s.promised_ts)::int AS late_count,
    COALESCE(
      ROUND(
        (100.0 * COUNT(s.shipment_id) FILTER (WHERE s.delivered_ts <= s.promised_ts)
         / NULLIF(COUNT(s.shipment_id), 0))::numeric,
        2
      ),
      0.00
    ) AS on_time_pct
  FROM depots d
  LEFT JOIN shipments s
    ON s.origin_depot = d.depot_id
   AND s.delivered_ts IS NOT NULL
  GROUP BY d.depot_id, d.name
)
SELECT
  depot_id,
  depot_name,
  delivered_count,
  on_time_count,
  late_count,
  on_time_pct,
  DENSE_RANK() OVER (ORDER BY on_time_pct DESC) AS sla_rank
FROM depot_sla
ORDER BY sla_rank ASC, depot_id ASC;`,
            solutionExplanation:
              'Filtering `s.delivered_ts IS NOT NULL` in the `LEFT JOIN ON` condition preserves depots with zero delivered shipments instead of dropping them, while computing `on_time_pct` in a CTE lets `DENSE_RANK()` rank depots cleanly by the exact rounded SLA percentage.',
            difficulty: 'intermediate',
            tags: ['sql-conditional-aggregation', 'sql-window-functions', 'system-design-slo'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Computes exact depot SLA percentages and rankings',
                ordered: true,
                expected: `WITH depot_sla AS (
  SELECT
    d.depot_id,
    d.name AS depot_name,
    COUNT(s.shipment_id)::int AS delivered_count,
    COUNT(s.shipment_id) FILTER (WHERE s.delivered_ts <= s.promised_ts)::int AS on_time_count,
    COUNT(s.shipment_id) FILTER (WHERE s.delivered_ts > s.promised_ts)::int AS late_count,
    COALESCE(
      ROUND(
        (100.0 * COUNT(s.shipment_id) FILTER (WHERE s.delivered_ts <= s.promised_ts)
         / NULLIF(COUNT(s.shipment_id), 0))::numeric,
        2
      ),
      0.00
    ) AS on_time_pct
  FROM depots d
  LEFT JOIN shipments s
    ON s.origin_depot = d.depot_id
   AND s.delivered_ts IS NOT NULL
  GROUP BY d.depot_id, d.name
)
SELECT
  depot_id,
  depot_name,
  delivered_count,
  on_time_count,
  late_count,
  on_time_pct,
  DENSE_RANK() OVER (ORDER BY on_time_pct DESC) AS sla_rank
FROM depot_sla
ORDER BY sla_rank ASC, depot_id ASC;`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Using `NOT IN (SELECT ...)` when the subquery column is nullable.',
        'Putting right-table filter predicates inside `WHERE` instead of `ON`, accidentally turning a `LEFT JOIN` into an `INNER JOIN`.',
        'Writing a `WITH RECURSIVE` query without a depth limit or cycle guard.',
      ],
      troubleshooting: [
        {
          problem: 'A `LEFT JOIN` query drops rows with zero matches.',
          fix: 'Move all predicates on the right-hand table (`AND s.delivered_ts IS NOT NULL`) into the `ON` clause, and count `COUNT(right.pk)` instead of `COUNT(*)`.',
        },
      ],
      references: [
        {
          title: 'PostgreSQL Documentation — WITH Queries (Recursive CTEs)',
          url: 'https://www.postgresql.org/docs/current/queries-with.html',
          publisher: 'PostgreSQL Global Development Group',
        },
        {
          title: 'PostgreSQL Documentation — Subquery Expressions (EXISTS vs IN)',
          url: 'https://www.postgresql.org/docs/current/functions-subquery.html',
          publisher: 'PostgreSQL Global Development Group',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 4: Python DE Patterns I (Logs, Dicts, Heaps)              */
    /* ================================================================ */
    {
      id: 'p9-m2-l4-python-logs-dicts-heaps',
      title: 'Python DE Interview Patterns I: Log Parsing, Hash Joins & Heaps',
      summary:
        'Master the practical Python data structures tested in DE coding rounds: resilient log parsing, O(N+M) hash joins, min-heap top-K heavy hitters, and k-way sorted partition merges.',
      minutes: 60,
      tier: 'browser',
      objectives: [
        'Parse semi-structured production logs defensively while counting malformed lines and computing p95 latency',
        'Implement O(N + M) hash-table joins and aggregations instead of O(N * M) nested loops',
        'Use Python heapq min-heaps to track top-K items in O(N log K) time and O(K) memory',
        'Merge multiple timestamp-sorted JSONL partition files lazily with heapq.merge and deduplication',
      ],
      blocks: [
        {
          type: 'text',
          md: `## How Data Engineering Python Rounds Differ From Generic LeetCode

Good news: the vast majority of Data Engineering Python screens do **not** ask dynamic programming on red-black trees. Instead, interviewers hand you a messy log file, two JSONL/CSV exports, or a simulated stream of events and watch whether you write **clean, defensive, memory-aware, linear-time Python**.

The four patterns in this lesson appear in over 70% of practical DE Python interviews:

### 1. Defensive Log Parsing & Tail-Latency Math (Why Mean Lies!)
Real application and ingestion logs always contain truncated lines, missing fields, and unexpected status codes. Never let one corrupt log line crash a batch parser:
- Parse line-by-line (streaming from file handle, never \`f.read().splitlines()\` on a 10 GB file).
- Count skipped/malformed lines explicitly so you can alert if corruption exceeds 1%.
- **Why SRE and DE teams measure p95/p99 instead of \`mean\`:** If 95% of API calls complete in 20 ms and 5% stall for 4,000 ms, the arithmetic mean looks like a deceptive ~219 ms — hiding the fact that 1 in 20 checkouts hangs for 4 seconds!
- For exact discrete **nearest-rank** percentiles (like **p95**), sort the latency list \`vals\` of length \`N\` and take index \`idx = max(0, math.ceil(0.95 * N) - 1)\`. Always verify boundary sizes (\`N = 1 -> idx = 0\`, \`N = 20 -> idx = 18\`, \`N = 0 -> None/0\`)! Note: at billion-event streaming scale where holding all latencies in RAM is impossible, production pipelines switch to streaming quantile sketches (**t-digest** or **DDSketch**) that estimate p95/p99 in a few kilobytes of RAM.

### 2. Hash Maps (\`dict\`, \`defaultdict\`, \`Counter\`) for $O(N + M)$ Joins
When enriching a stream of 1M orders against a 100k-row customer dimension table:
- **Naive nested loop:** $10^6 \\times 10^5 = 10^{11}$ comparisons (takes hours!).
- **Hash Join (Build + Probe):** Load the **smaller** side (\`customers\`) into a dictionary keyed by \`customer_id\` in $O(M)$, then stream the **larger** side (\`orders\`) probing \`cust_map.get(order["customer_id"])\` in $O(1)$ per record — total time **$O(N + M)$** and memory **$O(M)$**! (This is literally how PostgreSQL Hash Join and Spark Broadcast Hash Join work under the hood!)
- **Pythonic dictionary idioms & hidden quadratic traps:**
  - Use \`collections.defaultdict(float)\` or \`collections.Counter\` for grouping counts/sums cleanly without verbose \`if k not in d:\` boilerplate.
  - **Avoid \`s += chunk\` string building inside loops** (immutable strings allocate copies every iteration; collect into a \`list\` and call \`"".join(parts)\` once in $O(N)$!).
  - **Missing dimension key hygiene (Left Join semantics):** Always decide upfront whether an \`order\` whose \`customer_id\` is absent from \`customers\` should map to \`"UNKNOWN"\` (Left Join — preserving 100% of revenue!) or be dropped/routed to an orphan audit counter!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l4-q0',
              prompt:
                'During a streaming Python hash join enriching `orders.jsonl` with `customers.csv`, 0.3% of orders reference a brand-new `customer_id` that has not landed in `customers.csv` yet. What happens if you write `country = cust_map[order["customer_id"]]` instead of `cust_map.get(..., "UNKNOWN")`?',
              options: [
                'Python automatically inserts `"UNKNOWN"` into `cust_map`',
                'The entire pipeline crashes with an unhandled `KeyError` on the first late-arriving customer, halting downstream revenue reporting',
                'Python silently skips the entire file',
                'It doubles the order amount',
              ],
              answer: 1,
              explanation:
                'Bracket indexing `cust_map[cid]` raises `KeyError` on any missing key! Using `.get(cid, "UNKNOWN")` (while incrementing an `unmatched_customers` metric) preserves Left-Join revenue completeness and surfaces upstream lag without crashing.',
              tags: ['python-dicts', 'hash-join'],
            },
          ],
        },
        {
          type: 'text',
          md: `### 3. Min-Heaps (\`heapq\`) for Top-K Heavy Hitters & K-Way Merge
Suppose you have 50 million distinct URLs or SKUs and need the **top 100** most frequent items:
- Full sort: $O(U \\log U)$ time and holds all $U$ entries in a sorted list.
- **Min-heap of size $K$:** Push items while \`len(heap) < k\`; once full, only replace the smallest element (\`heapq.heapreplace\`) when a new item beats \`heap[0]\`. Total time **$O(U \\log K)$**, extra heap memory **$O(K)$**!

#### Worked Trace: Size-2 Min-Heap on a Stream of Frequencies
Watch how a min-heap of size \`K = 2\` tracks the top 2 SKUs from \`[(12, "A"), (5, "B"), (20, "C"), (8, "D"), (15, "E")]\`:
1. \`(12, "A")\` -> heap not full -> push -> \`[(12, "A")]\`
2. \`(5, "B")\` -> heap not full -> push -> \`[(5, "B"), (12, "A")]\` (root \`heap[0] = 5\`, the weakest of the top 2!)
3. \`(20, "C")\` -> \`20 > heap[0]=5\` -> \`heapreplace\` evicts \`5\` -> \`[(12, "A"), (20, "C")]\` (root is now \`12\`)
4. \`(8, "D")\` -> \`8 <= heap[0]=12\` -> **skip immediately in $O(1)$!**
5. \`(15, "E")\` -> \`15 > heap[0]=12\` -> \`heapreplace\` evicts \`12\` -> \`[(15, "E"), (20, "C")]\`
Final top 2 sorted descending: \`[("C", 20), ("E", 15)]\`. At 50M SKUs with \`K = 100\`, 99.99% of items fail step 4 in $O(1)$ without touching the heap!

- **\`heapq.merge(*iterables, key=...)\` (External Merge-Sort):** Merges $K$ already-sorted files/generators lazily in $O(N \\log K)$ time while holding only **1 record per file ($O(K)$ memory)** — the exact mechanism behind external merge-sort, Spark Sort-Merge Joins, and RocksDB/LSM-tree SSTable compaction!

\`\`\`mermaid
flowchart LR
    P0["Partition 0 (Sorted JSONL)"] --> M["heapq.merge (O(K) RAM)\nPulls smallest next ts"]
    P1["Partition 1 (Sorted JSONL)"] --> M
    P2["Partition 2 (Sorted JSONL)"] --> M
    M --> Dedup["Deduplicate event_id\n(Streaming Output)"]
\`\`\`

---

## Worked Examples: Complexity & Code Walkthroughs

### 1. Why \`heapq.nsmallest\` Beats \`heapq.nlargest\` for Deterministic Tiebreakers
Suppose ShopStream wants the **top 2** most frequent SKUs, breaking count ties **alphabetically ascending** (\`"SKU-A"\` before \`"SKU-B"\`):
\`\`\`python
import heapq
from collections import Counter

counts = Counter(["SKU-B", "SKU-A", "SKU-C", "SKU-A", "SKU-B", "SKU-C"])
# counts = {'SKU-B': 2, 'SKU-A': 2, 'SKU-C': 2}

# WRONG with nlargest: reverses tuple order -> [('SKU-C', 2), ('SKU-B', 2)]!
wrong = heapq.nlargest(2, counts.items(), key=lambda item: (item[1], item[0]))

# RIGHT with nsmallest + negated count: highest count first, A before B on ties!
right = heapq.nsmallest(2, counts.items(), key=lambda item: (-item[1], item[0]))
# -> [('SKU-A', 2), ('SKU-B', 2)]
\`\`\`

### 2. Streaming Log Parsing Without RegEx Fragility
When logs follow structured \`key=value\` tokens (like Nginx/Envoy/ShopStream gateway logs), splitting whitespace + \`token.split("=", 1)\` is **3–5x faster** than complex backtracking regexes and survives reordered fields automatically:
\`\`\`python
def parse_kv_line(line: str) -> dict[str, str] | None:
    fields: dict[str, str] = {}
    for token in line.split():
        if "=" not in token:
            return None
        k, v = token.split("=", 1)
        fields[k] = v
    return fields
\`\`\`
Notice \`split("=", 1)\` (maxsplit = 1): if a URL query parameter contains an \`=\` sign (e.g., \`endpoint=/search?q=shoes\`), \`split("=")\` without \`1\` would raise \`ValueError: too many values to unpack\`, whereas \`split("=", 1)\` handles it gracefully!

### 3. Worked Code: Complete Lazy K-Way Partition Merge With Deduplication
Notice how cleanly \`contextlib.ExitStack\` + generator wrappers + \`heapq.merge\` merge arbitrarily many sorted JSONL partition files while keeping every file descriptor safely closed and peak RAM strictly $O(K)$:

\`\`\`python
import heapq, json
from contextlib import ExitStack

def iter_jsonl(file_obj):
    for line in file_obj:
        line = line.strip()
        if line:
            yield json.loads(line)

def kway_merge_dedup(paths: list[str]):
    seen_ids: set[str] = set()
    with ExitStack() as stack:
        streams = [iter_jsonl(stack.enter_context(open(p, encoding="utf-8"))) for p in paths]
        merged = heapq.merge(*streams, key=lambda r: (r["ts"], r["event_id"]))
        for rec in merged:
            eid = rec["event_id"]
            if eid in seen_ids:
                continue
            seen_ids.add(eid)
            yield rec
\`\`\`
**Senior Follow-Up (*"What if there are 1 billion unique \`event_id\`s — won't \`seen_ids\` OOM?"*):** Spot on! If duplicates only occur within a bounded time window (or share the exact same \`ts\`), replace the unbounded \`seen_ids\` set with a **last-seen key check** (\`prev_key == (rec["ts"], rec["event_id"])\`) or a **sliding-window deque/dict** evicting IDs older than the duplicate retry window — dropping deduplication state from $O(N)$ down to **$O(1)$**!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l4-q2',
              prompt:
                'Why does `heapq.merge(*sorted_file_generators, key=...)` let you merge 50 GB of pre-sorted partition files on an 8 GB laptop?',
              options: [
                'It compresses JSON strings automatically',
                'It is a lazy iterator that keeps only one current element per input partition in a size-K min-heap, using $O(K)$ memory instead of loading all files into RAM',
                'It executes SQL inside SQLite',
                'It spawns 50 parallel OS threads',
              ],
              answer: 1,
              explanation:
                '`heapq.merge` pulls one item at a time from each sorted iterator and compares only the K front elements in a min-heap, making peak memory proportional to the number of partitions K rather than total file size.',
              tags: ['python-heapq', 'python-generators'],
            },
          ],
        },
        {
          type: 'text',
          md: `### 4. CPython Memory Math & When NOT to Use Pure Python Loops
Every Python \`dict\` object carries ~232+ bytes of hash-table overhead before storing a single string! Holding 10 million JSON row dicts in RAM consumes **~5–8 GB** and OOM-kills an 8 GB Ryzen 3 laptop. Two immediate optimizations impress interviewers:
1. Store compact **tuples** or \`@dataclass(slots=True)\` instead of nested dicts when building large in-memory lookup indexes (cuts RAM by 50%–70%).
2. Clarify the engine boundary: pure Python stdlib generators/dicts/heaps shine for **messy custom log/JSON parsing, API extraction, and custom stateful streaming logic**; for standard relational joins and columnar aggregations over large local files, delegate to vectorized C++/Rust engines (**DuckDB** or **Polars lazy streaming**) which run 20–100× faster!

### Real-World Industry Application
Every production Python ingestion microservice relies on these exact patterns: parsing messy gateway logs to feed Prometheus/Grafana SLA panels, enriching streaming orders via in-memory broadcast dicts, identifying top-K skewed keys before Spark joins, and k-way merging time-sorted Kafka partition dumps into compacted Parquet files on modest hardware.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Interview Signal: State Big-O Time AND Space Complexity Before Coding',
          md: `Before typing a Python solution, say aloud: *"I'll load the smaller customer dimension into a dict in $O(M)$ time and space, then stream the orders JSONL line-by-line in $O(N)$ time and $O(1)$ extra memory per row — total $O(N + M)$ time."* That single sentence immediately separates engineering thinkers from trial-and-error coders.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l4-q1',
              prompt:
                'You must join a 20 GB `orders.jsonl` file against a 15 MB `customers.csv` file in Python on an 8 GB RAM laptop. Which strategy succeeds cleanly in $O(N + M)$ time?',
              options: [
                'Load `orders.jsonl` into a Python dict, then stream `customers.csv`',
                'Build a `dict` keyed by `customer_id` from the 15 MB `customers.csv`, then stream `orders.jsonl` line-by-line looking up each order in $O(1)$',
                'Load both files into nested lists and loop over every pair',
                'Sort both files alphabetically in RAM first',
              ],
              answer: 1,
              explanation:
                'Always build the hash table on the **smaller** relation (15 MB fits effortlessly in RAM) and stream the **larger** relation (20 GB) line-by-line in $O(1)$ memory per record.',
              tags: ['python-dicts', 'hash-join'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-log-parser',
            title: 'Python Drill 1: Resilient API Log Parser & p95 Latency Aggregator',
            prompt: `A virtual file \`logs/api.log\` contains ShopStream gateway logs in space-separated \`key=value\` format, e.g.:
\`ts=2026-09-23T10:00:01Z endpoint=/orders status=200 latency_ms=42\`

Some lines are **corrupted or truncated** (missing required keys, non-integer \`status\` or \`latency_ms\`, or blank lines).

Write \`analyze_api_log(filepath)\` that streams the file line-by-line and returns:
\`\`\`python
{
  "malformed_lines": int,   # count of non-empty lines that failed parsing
  "endpoints": {
    "/orders": {
      "requests": int,      # total valid requests
      "errors_5xx": int,    # valid requests with status >= 500
      "error_rate_pct": float, # round(100.0 * errors_5xx / requests, 2)
      "p95_latency_ms": int # nearest-rank p95: sorted_latencies[math.ceil(0.95 * n) - 1]
    },
    ...
  }
}
\`\`\`
Ignore completely blank/whitespace-only lines (do NOT count blank lines as \`malformed_lines\`).`,
            files: {
              'logs/api.log': `ts=2026-09-23T10:00:01Z endpoint=/orders status=200 latency_ms=40
ts=2026-09-23T10:00:02Z endpoint=/orders status=201 latency_ms=55
ts=2026-09-23T10:00:03Z endpoint=/orders status=500 latency_ms=320
ts=2026-09-23T10:00:04Z endpoint=/orders status=200 latency_ms=45
ts=2026-09-23T10:00:05Z endpoint=/orders status=200 latency_ms=60
CORRUPT LINE WITHOUT KEY VALUES
ts=2026-09-23T10:00:06Z endpoint=/orders status=abc latency_ms=50

ts=2026-09-23T10:00:07Z endpoint=/checkout status=200 latency_ms=110
ts=2026-09-23T10:00:08Z endpoint=/checkout status=503 latency_ms=890
ts=2026-09-23T10:00:09Z endpoint=/checkout status=200 latency_ms=130
ts=2026-09-23T10:00:10Z endpoint=/checkout status=400 latency_ms=95
ts=2026-09-23T10:00:11Z endpoint=/orders latency_ms=70
`,
            },
            starter: `import math
from collections import defaultdict

def analyze_api_log(filepath: str) -> dict:
    # TODO: stream logs, skip/count malformed lines, compute per-endpoint stats and p95 latency
    return {"malformed_lines": 0, "endpoints": {}}
`,
            hints: [
              'For each stripped non-empty line, split on whitespace and split each token with `token.split("=", 1)` into a dict (if any token lacks `"="`, treat the line as malformed).',
              'Verify keys `"endpoint"`, `"status"`, and `"latency_ms"` are present and parse `status = int(...)`, `latency_ms = int(...)` inside `try ... except ValueError`.',
              'For each endpoint, sort its latency list and pick `latencies[math.ceil(0.95 * len(latencies)) - 1]` for nearest-rank p95.',
            ],
            solution: `import math
from collections import defaultdict

def analyze_api_log(filepath: str) -> dict:
    malformed = 0
    latencies: dict[str, list[int]] = defaultdict(list)
    errors_5xx: dict[str, int] = defaultdict(int)

    with open(filepath, "r", encoding="utf-8") as fh:
        for raw_line in fh:
            line = raw_line.strip()
            if not line:
                continue
            fields: dict[str, str] = {}
            bad = False
            for token in line.split():
                if "=" not in token:
                    bad = True
                    break
                k, v = token.split("=", 1)
                fields[k] = v

            if bad or not {"endpoint", "status", "latency_ms"}.issubset(fields):
                malformed += 1
                continue

            try:
                status = int(fields["status"])
                lat = int(fields["latency_ms"])
            except ValueError:
                malformed += 1
                continue

            ep = fields["endpoint"]
            latencies[ep].append(lat)
            if status >= 500:
                errors_5xx[ep] += 1

    endpoints: dict[str, dict] = {}
    for ep, lats in latencies.items():
        lats.sort()
        n = len(lats)
        errs = errors_5xx[ep]
        p95_idx = math.ceil(0.95 * n) - 1
        endpoints[ep] = {
            "requests": n,
            "errors_5xx": errs,
            "error_rate_pct": round(100.0 * errs / n, 2),
            "p95_latency_ms": lats[p95_idx],
        }

    return {"malformed_lines": malformed, "endpoints": endpoints}
`,
            solutionExplanation:
              'Streaming line-by-line with strict validation isolates all 3 corrupt lines (`CORRUPT LINE`, `status=abc`, and missing `status`) while computing exact request counts, 5xx error rates (ignoring 4xx client errors), and nearest-rank p95 latency.',
            difficulty: 'beginner',
            tags: ['python-log-parsing', 'python-dicts'],
            kind: 'python',
            tests: [
              {
                name: 'Parses logs/api.log and counts malformed lines accurately',
                code: `res = analyze_api_log("logs/api.log")
assert res["malformed_lines"] == 3, f"Expected 3 malformed lines, got {res['malformed_lines']}"
orders = res["endpoints"]["/orders"]
assert orders["requests"] == 5, f"Got {orders}"
assert orders["errors_5xx"] == 1
assert orders["error_rate_pct"] == 20.0
assert orders["p95_latency_ms"] == 320, f"ceil(0.95*5)-1 = 4 -> 320, got {orders['p95_latency_ms']}"
checkout = res["endpoints"]["/checkout"]
assert checkout["requests"] == 4
assert checkout["errors_5xx"] == 1, "400 is 4xx, not 5xx!"
assert checkout["error_rate_pct"] == 25.0
assert checkout["p95_latency_ms"] == 890`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-stream-join',
            title: 'Python Drill 2: O(N + M) Hash Join & Revenue by Country',
            prompt: `Two virtual files are available:
- \`data/customers.csv\`: small dimension file (\`customer_id,country,segment\`)
- \`data/orders.jsonl\`: newline-delimited JSON fact file (\`{"order_id": ..., "customer_id": ..., "status": ..., "amount": ...}\`)

Write \`revenue_by_country(customers_csv, orders_jsonl)\` using a **hash join** (build dict on customers, stream orders):
1. Include **only** orders with \`status == "delivered"\`.
2. If an order's \`customer_id\` is missing from \`customers.csv\`, attribute it to country \`"UNKNOWN"\`.
3. Return a dict mapping \`country -> round(total_amount, 2)\`, sorted by \`country\` key ascending.`,
            files: {
              'data/customers.csv': `customer_id,country,segment
C1,US,vip
C2,DE,standard
C3,US,standard
C4,JP,vip
`,
              'data/orders.jsonl': `{"order_id": "O1", "customer_id": "C1", "status": "delivered", "amount": 120.50}
{"order_id": "O2", "customer_id": "C2", "status": "cancelled", "amount": 999.00}
{"order_id": "O3", "customer_id": "C3", "status": "delivered", "amount": 79.50}
{"order_id": "O4", "customer_id": "C2", "status": "delivered", "amount": 45.25}
{"order_id": "O5", "customer_id": "C99", "status": "delivered", "amount": 30.00}
{"order_id": "O6", "customer_id": "C4", "status": "returned", "amount": 200.00}
{"order_id": "O7", "customer_id": "C1", "status": "delivered", "amount": 50.10}
`,
            },
            starter: `import csv
import json
from collections import defaultdict

def revenue_by_country(customers_csv: str, orders_jsonl: str) -> dict[str, float]:
    # TODO: build customer->country hash map, stream orders, aggregate delivered revenue
    return {}
`,
            hints: [
              'Read `customers_csv` with `csv.DictReader` to build `cust_country = {row["customer_id"]: row["country"] for row in reader}`.',
              'Stream `orders_jsonl` line-by-line with `json.loads(line)`; skip if `rec.get("status") != "delivered"`.',
              'Look up `country = cust_country.get(rec.get("customer_id"), "UNKNOWN")` and accumulate `totals[country] += float(rec["amount"])`.',
            ],
            solution: `import csv
import json
from collections import defaultdict

def revenue_by_country(customers_csv: str, orders_jsonl: str) -> dict[str, float]:
    cust_country: dict[str, str] = {}
    with open(customers_csv, "r", encoding="utf-8") as cf:
        for row in csv.DictReader(cf):
            cust_country[row["customer_id"].strip()] = row["country"].strip()

    totals: dict[str, float] = defaultdict(float)
    with open(orders_jsonl, "r", encoding="utf-8") as of:
        for line in of:
            line = line.strip()
            if not line:
                continue
            order = json.loads(line)
            if order.get("status") != "delivered":
                continue
            country = cust_country.get(order.get("customer_id"), "UNKNOWN")
            totals[country] += float(order["amount"])

    return {k: round(v, 2) for k, v in sorted(totals.items())}
`,
            solutionExplanation:
              'Building the hash map on the small customer dimension lets us stream arbitrarily large order JSONL files in $O(1)$ per-order lookup time while cleanly catching orphaned foreign keys under `"UNKNOWN"` instead of raising `KeyError`.',
            difficulty: 'beginner',
            tags: ['python-dicts', 'hash-join', 'python-files'],
            kind: 'python',
            tests: [
              {
                name: 'Enriches delivered orders and buckets unknown customers',
                code: `res = revenue_by_country("data/customers.csv", "data/orders.jsonl")
assert res == {"DE": 45.25, "UNKNOWN": 30.0, "US": 250.1}, f"Got {res}"`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-heap-top-k',
            title: 'Python Drill 3: Top-K Heavy Hitters Using heapq',
            prompt: `Implement \`top_k_skus(sku_stream, k)\` that takes any iterable of SKU strings (e.g., \`["SKU-A", "SKU-B", "SKU-A", ...]\`) and an integer \`k\`, and returns a list of \`(sku, count)\` tuples for the **top \`k\` most frequent SKUs**.

Ordering & edge-case requirements:
- Sort results by \`count DESC\`, and break ties deterministically by \`sku ASC\`.
- If \`k <= 0\` or \`sku_stream\` is empty, return \`[]\`.
- Use \`collections.Counter\` and \`heapq\` (e.g. \`heapq.nsmallest(k, counts.items(), key=lambda x: (-x[1], x[0]))\` — which runs in $O(U \\log K)$ using an internal heap without sorting the entire keyspace!).`,
            starter: `import heapq
from collections import Counter

def top_k_skus(sku_stream, k: int) -> list[tuple[str, int]]:
    # TODO: return top k (sku, count) pairs ordered by (-count, sku) using heapq
    return []
`,
            hints: [
              'Handle `if k <= 0: return []` first.',
              'Count frequencies in one $O(N)$ streaming pass with `counts = Counter(sku_stream)`.',
              'Use `heapq.nsmallest(k, counts.items(), key=lambda item: (-item[1], item[0]))` so higher counts come first and ties break lexicographically ascending by SKU.',
            ],
            solution: `import heapq
from collections import Counter

def top_k_skus(sku_stream, k: int) -> list[tuple[str, int]]:
    if k <= 0:
        return []
    counts = Counter(sku_stream)
    return heapq.nsmallest(k, counts.items(), key=lambda item: (-item[1], item[0]))
`,
            solutionExplanation:
              'Why `heapq.nsmallest` with `(-count, sku)` instead of `nlargest`? Because Python\'s `nlargest` sorts ties in *descending* order of the second tuple element (`"SKU-Z"` before `"SKU-A"`). Negating the numeric count and using `nsmallest` runs in $O(U \\log K)$ time while breaking ties cleanly in ascending alphabetical SKU order.',
            difficulty: 'beginner',
            tags: ['python-heapq', 'python-dicts'],
            kind: 'python',
            tests: [
              {
                name: 'Returns top K with deterministic alphabetical tiebreaking',
                code: `stream = ["B", "A", "C", "A", "B", "D", "E", "C", "A"]
# Counts: A=3, B=2, C=2, D=1, E=1
assert top_k_skus(stream, 2) == [("A", 3), ("B", 2)], f"Got {top_k_skus(stream, 2)}"
assert top_k_skus(stream, 3) == [("A", 3), ("B", 2), ("C", 2)]`,
              },
              {
                name: 'Works with lazy generator input and edge cases',
                code: `gen = (x for x in ["Z", "M", "Z", "A", "M"])
assert top_k_skus(gen, 2) == [("M", 2), ("Z", 2)]
assert top_k_skus([], 5) == []
assert top_k_skus(["A", "B"], 0) == []`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-kway-merge',
            title: 'Python Drill 4: K-Way Merge of Sorted JSONL Partitions with Dedup',
            prompt: `Three virtual Kafka/S3 partition files (\`partitions/p0.jsonl\`, \`partitions/p1.jsonl\`, \`partitions/p2.jsonl\`) each contain JSONL event objects **already sorted by \`"ts"\` ascending**, e.g.:
\`{"event_id": "e1", "ts": 100, "val": 10}\`

Because producers occasionally retry across partitions, the **same \`event_id\`** can appear more than once (possibly at the same or slightly different \`ts\`).

Write a **generator function** \`merge_sorted_partitions(file_paths)\` that:
1. Opens each file lazily via a helper generator yielding parsed dicts.
2. Merges all streams in ascending \`"ts"\` order (tiebreaking by \`"event_id"\` ascending) using \`heapq.merge\`.
3. Yields each unique \`event_id\` **only once** (the first occurrence encountered in sorted \`(ts, event_id)\` order).`,
            files: {
              'partitions/p0.jsonl': `{"event_id": "e1", "ts": 100, "val": 10}
{"event_id": "e4", "ts": 105, "val": 40}
{"event_id": "e7", "ts": 120, "val": 70}
`,
              'partitions/p1.jsonl': `{"event_id": "e2", "ts": 102, "val": 20}
{"event_id": "e4", "ts": 105, "val": 40}
{"event_id": "e6", "ts": 115, "val": 60}
`,
              'partitions/p2.jsonl': `{"event_id": "e3", "ts": 102, "val": 30}
{"event_id": "e5", "ts": 110, "val": 50}
{"event_id": "e1", "ts": 118, "val": 10}
`,
            },
            starter: `import heapq
import json

def merge_sorted_partitions(file_paths: list[str]):
    # TODO: yield deduplicated records in global (ts, event_id) order using heapq.merge
    if False:
        yield {}
`,
            hints: [
              'Write an inner generator `_iter_jsonl(path)` that opens `path` with `with open(path) as f:` and `yield json.loads(line)` for each non-empty line.',
              'Pass `[_iter_jsonl(p) for p in file_paths]` into `heapq.merge(*streams, key=lambda r: (r["ts"], r["event_id"]))`.',
              'Track `seen: set[str] = set()`; for each merged record, if `r["event_id"] not in seen`, add it and `yield r`.',
            ],
            solution: `import heapq
import json

def merge_sorted_partitions(file_paths: list[str]):
    def _iter_jsonl(path: str):
        with open(path, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if line:
                    yield json.loads(line)

    streams = [_iter_jsonl(p) for p in file_paths]
    seen: set[str] = set()
    for record in heapq.merge(*streams, key=lambda r: (r["ts"], r["event_id"])):
        eid = record["event_id"]
        if eid not in seen:
            seen.add(eid)
            yield record
`,
            solutionExplanation:
              'Each partition is read lazily one line at a time, and `heapq.merge` maintains a min-heap of size K (here 3) keyed by `(ts, event_id)`. Tracking `seen` deduplicates cross-partition retries while preserving strict chronological order.',
            difficulty: 'intermediate',
            tags: ['python-heapq', 'python-generators', 'python-files'],
            kind: 'python',
            tests: [
              {
                name: 'Returns a generator yielding globally sorted, deduplicated events',
                code: `import inspect
paths = ["partitions/p0.jsonl", "partitions/p1.jsonl", "partitions/p2.jsonl"]
gen = merge_sorted_partitions(paths)
assert inspect.isgenerator(gen), "merge_sorted_partitions must be a generator function using yield"
out = list(gen)
ids = [r["event_id"] for r in out]
assert ids == ["e1", "e2", "e3", "e4", "e5", "e6", "e7"], f"Got {ids}"
assert [r["ts"] for r in out] == [100, 102, 102, 105, 110, 115, 120]`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Calling `f.readlines()` on huge log/JSONL files instead of iterating `for line in f:` lazily.',
        'Using nested `for` loops to join two lists ($O(N \\times M)$) instead of building a hash map on the smaller side.',
        'Forgetting `heapq.nsmallest` with negated counts when deterministic ascending tiebreaking is required.',
      ],
      troubleshooting: [
        {
          problem: '`heapq.merge` raises `TypeError: \'<\' not supported between instances of \'dict\' and \'dict\'`.',
          fix: 'Provide an explicit `key=lambda r: (r["ts"], r["event_id"])` so Python never tries to compare two raw dictionaries when timestamps tie.',
        },
      ],
      references: [
        {
          title: 'Python 3 Docs — heapq (Heap Queue Algorithm)',
          url: 'https://docs.python.org/3/library/heapq.html',
          publisher: 'Python Software Foundation',
        },
        {
          title: 'Python 3 Docs — collections (Counter, defaultdict)',
          url: 'https://docs.python.org/3/library/collections.html',
          publisher: 'Python Software Foundation',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 5: Python DE Patterns II (Files, Generators, Reconciliation) */
    /* ================================================================ */
    {
      id: 'p9-m2-l5-python-files-generators-pipelines',
      title: 'Python DE Interview Patterns II: Generators, Nested JSON & Reconciliation',
      summary:
        'Build constant-memory generator pipelines, batch chunkers, nested webhook flatteners, streaming sessionizers, and exact Decimal table reconciliation tools.',
      minutes: 60,
      tier: 'browser',
      objectives: [
        'Write custom Python generators that stream, validate, and batch large CSV files in O(batch_size) RAM',
        'Flatten deeply nested webhook JSONL payloads with array explosions into relational staging rows',
        'Implement stateful streaming sessionization as a lazy generator without materializing full input streams',
        'Reconcile source vs. warehouse exports using Decimal precision to flag missing, extra, and mismatched rows',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Generators Are a Data Engineer's Secret Weapon

Imagine running a Python ETL container capped at **256 MB RAM** (typical in AWS Lambda, Airflow KubernetesPodOperator, or an 8 GB Linux laptop) and receiving a **4 GB CSV file**.
- If you do \`rows = list(csv.DictReader(f))\`, Python allocates millions of dictionaries upfront (~12 GB RAM) and the Linux OOM-killer terminates your container with \`Exit Code 137\`.
- If you chain **generators** (\`yield\`), data flows through your pipeline **one record or one small batch at a time** — peak memory stays flat at **< 20 MB** whether the file is 4 MB or 400 GB!

\`\`\`mermaid
flowchart LR
    Disk["4 GB CSV on Disk"] --> G1["read_rows() generator\n(1 row in RAM)"]
    G1 --> G2["validate_clean() generator\n(routes bad rows to DLQ)"]
    G2 --> G3["batch_chunks(size=500)\n(500 rows in RAM)"]
    G3 --> DB["Bulk COPY / Iceberg Write"]
\`\`\`

### Composing Clean Generator Stages (And the Single-Use Exhaustion Trap!)
When Python hits a \`yield\` statement, it freezes the function's local stack frame and hands control back to the caller — resuming from the exact next line only when \`next()\` asks for another record. That lazy pull model lets you chain arbitrarily deep ETL stages without temporary files or lists:

\`\`\`python
def read_csv_lazy(path: str):
    with open(path, "r", encoding="utf-8-sig") as fh:
        yield from csv.DictReader(fh)

def filter_valid(rows, dlq: list):
    for row in rows:
        if row.get("txn_id", "").strip():
            yield row
        else:
            dlq.append(row)

def batch_iterable(iterable, batch_size: int):
    batch = []
    for item in iterable:
        batch.append(item)
        if len(batch) == batch_size:
            yield batch
            batch = []
    if batch:  # NEVER forget the final partial batch!
        yield batch
\`\`\`

Watch out for **two classic generator interview bugs**:
1. **Forgetting the trailing \`if batch: yield batch\`:** Silently drops the last \`1\` to \`batch_size - 1\` records on every run!
2. **Iterating a generator twice (Single-Use Exhaustion):** Suppose a candidate writes:
   \`\`\`python
   valid_rows = filter_valid(read_csv_lazy("txns.csv"), dlq)
   count = sum(1 for _ in valid_rows)  # Exhausts the generator completely!
   for batch in batch_iterable(valid_rows, 500):  # Runs 0 times -> 0 rows loaded!
       load_to_db(batch)
   \`\`\`
   A generator is a **one-way stream** — once consumed, iterating it a second time yields nothing! Track counts inside the single pass as batches flush rather than pre-counting the generator.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l5-q0',
              prompt:
                'An engineer creates a generator `rows = stream_valid_rows("orders.csv")`, runs `print(sum(1 for _ in rows))` to log the count, and then passes `rows` into `load_batches(rows)`. Why are **zero rows** inserted into PostgreSQL?',
              options: [
                'PostgreSQL cannot accept Python generators',
                'Python generators are single-use iterators — the `sum(...)` call exhausted `rows` completely, so `load_batches(rows)` receives an empty iterator',
                '`sum()` deletes the underlying CSV file',
                'Generators cap output at 100 rows',
              ],
              answer: 1,
              explanation:
                'Generators advance lazily once from start to finish and cannot be rewound. Count records inline inside the loading loop (e.g., `loaded += len(batch)`) instead of consuming the generator in a separate pass.',
              tags: ['python-generators'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Flattening Arbitrarily Nested Webhook JSON Safely
Third-party SaaS webhooks (Stripe, Shopify, Segment) emit deeply nested JSON containing **optional objects, explicit \`null\` values, and variable-length item arrays**. Converting one parent order JSON object with \`N\` items into \`N\` flat relational staging rows (an **array explosion**) requires four defensive rules:
1. **Guard explicit \`null\` with \`(d.get("key") or {})\`:** Remember that \`d.get("address", {})\` returns \`None\` (NOT \`{}\`!) when the key *exists* with JSON value \`null\`! Chaining \`.get("country")\` on \`None\` crashes with \`AttributeError\`.
2. **Guard empty or missing arrays (\`payload.get("items") or []\`):** Decide explicitly whether an order with zero items emits 0 line-item rows (standard fact-line grain) or 1 placeholder row.
3. **Carry parent grain keys onto every exploded child row:** Attach \`order_id\`, \`customer_id\`, \`country\`, and \`line_no\` (1-based index) to every exploded item so downstream SQL joins remain unambiguous and deduplicable.
4. **Normalize strings & types at the boundary:** Strip whitespace, uppercase currency/country codes, and parse monetary amounts with \`Decimal\` before loading Silver!

### Exact Monetary Reconciliation with \`decimal.Decimal\`
When reconciling an OLTP settlement export against a Gold warehouse table in Python, **never compare money with raw \`float\` equality** (\`0.1 + 0.2 == 0.3\` is \`False\`!). A production reconciler follows a clean 3-bucket set-algebra blueprint:
1. Index both datasets by primary key: \`src_map[order_id] = Decimal(row["amount"].strip())\` and \`tgt_map[order_id] = Decimal(row["amount"].strip())\`.
2. Compute exact key differences in $O(N + M)$ using Python sets:
   - **\`missing_in_target\`:** \`sorted(src_map.keys() - tgt_map.keys())\` (dropped rows during ingestion!)
   - **\`extra_in_target\`:** \`sorted(tgt_map.keys() - src_map.keys())\` (ghost/un-deleted rows!)
   - **\`amount_mismatches\`:** keys in \`src_map.keys() & tgt_map.keys()\` where \`abs(src_map[k] - tgt_map[k]) > tolerance\` (e.g., \`Decimal("0.00")\` for strict ledgers or \`Decimal("0.01")\` for FX rounding).
3. Emit a structured JSON reconciliation report and fail the Airflow/CI gate if any bucket is non-empty!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p9-m2-l5-q2',
              prompt:
                'In Python, `Decimal("19.99") - Decimal("10.00") == Decimal("9.99")` avoids IEEE 754 binary floating-point representation drift during financial reconciliation.',
              answer: true,
              explanation:
                'True. Always construct `Decimal` from strings (e.g., `Decimal("19.99")`), never from floats (`Decimal(19.99)` already carries binary float error).',
              tags: ['python-decimal', 'financial-ledger'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Worked Examples: Real-World Production Traps in Python ETL

### 1. Peak RAM Benchmark: \`list()\` vs. Generator Pipeline on an 8 GB Laptop
Imagine reading a 1,000,000-row CSV (~120 MB on disk) on an 8 GB Ryzen 3 laptop or a 256 MB Airflow container:
- **Eager load (\`rows = list(csv.DictReader(f))\`):** Allocates 1,000,000 Python \`dict\` objects plus keys/strings simultaneously → **~680 MB RAM** (OOM-killed inside a 512 MB pod!).
- **Generator pipeline (\`stream_valid_batches(path, batch_size=1000)\`):** Holds at most 1,000 cleaned dicts at any moment → **~1.2 MB RAM**, and starts writing the first batch to PostgreSQL/Iceberg in milliseconds without waiting for EOF!

### 2. The Defensive Nested-JSON Pattern (Handling Explicit \`null\`)
Third-party webhooks (Stripe, Shopify, Segment) frequently send **explicit JSON \`null\`** for optional nested objects:
\`\`\`python
payload = {"order_id": "ORD-4", "customer": {"id": "C4", "address": None}}

# CRASHES with AttributeError: 'NoneType' object has no attribute 'get'!
# country = payload.get("customer", {}).get("address", {}).get("country", "UNKNOWN")

# PRODUCTION-SAFE: (x or {}) handles BOTH missing keys AND explicit None!
customer = payload.get("customer") or {}
address = customer.get("address") or {}
country = address.get("country") or "UNKNOWN"
\`\`\`

### 3. Worked Trace: Designing a Stateful $O(1)$-Memory Sessionization Stream Operator
Whenever upstream SQL or Spark gives you data **pre-sorted by \`(user_id, ts_sec)\`**, you never need a giant \`dict[user_id, list[events]]\` in RAM! Track only **one open session** (\`cur_user\`, \`sess_num\`, \`start_ts\`, \`last_ts\`, \`count\`):
- Input: \`(u1, 100), (u1, 400), (u1, 3000), (u2, 50), (u2, 200)\` with \`gap = 1800s\`:
  1. \`(u1, 100)\` -> open session #1 for \`u1\` (\`start=100, last=100, count=1\`).
  2. \`(u1, 400)\` -> same user, \`400 - 100 = 300 <= 1800\` -> extend (\`last=400, count=2\`).
  3. \`(u1, 3000)\` -> same user, \`3000 - 400 = 2600 > 1800\` -> **yield** \`(u1, sess=1, 100..400, count=2)\`, open \`u1\` session #2 (\`3000..3000, count=1\`).
  4. \`(u2, 50)\` -> **user changed!** -> **yield** \`(u1, sess=2, 3000..3000, count=1)\`, reset \`sess_num=1\` for \`u2\` (\`50..50, count=1\`).
  5. \`(u2, 200)\` -> extend \`u2\` session #1 (\`50..200, count=2\`).
  6. **EOF flush** -> **yield** final open session \`(u2, sess=1, 50..200, count=2)\`!
Peak RAM stays strictly **$O(1)$** even on a 500-million-event clickstream!

### 4. Worked Code: Production Webhook Flattener + DLQ Error-Rate Circuit Breaker
In real pipelines, you rarely want a single corrupt webhook to crash a 500,000-row batch — **nor** do you want 90% corrupt rows to silently pass into the DLQ while reporting "Success"! Combine defensive flattening with an **error-rate circuit breaker**:

\`\`\`python
from decimal import Decimal, InvalidOperation

def flatten_order_webhook(payload: dict) -> tuple[list[dict], str | None]:
    order_id = str(payload.get("order_id") or "").strip()
    if not order_id:
        return [], "missing_order_id"

    customer = payload.get("customer") or {}
    address = customer.get("address") or {}
    country = (address.get("country") or "UNKNOWN").strip().upper()
    items = payload.get("items") or []
    if not items:
        return [], "empty_items"

    rows = []
    for idx, item in enumerate(items, start=1):
        try:
            qty = int(item["qty"])
            price = Decimal(str(item["unit_price"]).strip())
            if qty <= 0 or price < Decimal("0"):
                return [], "invalid_qty_or_price"
        except (KeyError, TypeError, ValueError, InvalidOperation):
            return [], "malformed_line_item"
        rows.append({
            "order_id": order_id,
            "line_no": idx,
            "country": country,
            "sku": str(item.get("sku") or "").strip(),
            "line_total": f"{(qty * price):.2f}",
        })
    return rows, None
\`\`\`
In your batch orchestrator, count \`total_seen\` and \`dlq_count\` inline as the generator streams — if \`dlq_count / total_seen > 0.05\` (> 5% failure rate), **abort before Gold publish** and page on-call!

### 5. Proving Low Memory Usage in Local Benchmarks (\`tracemalloc\`)
Want hard proof for a take-home README or portfolio benchmark? Wrap your generator pipeline in Python's built-in \`tracemalloc\`:
\`\`\`python
import tracemalloc
tracemalloc.start()
# ... run streaming generator pipeline ...
current_b, peak_b = tracemalloc.get_traced_memory()
tracemalloc.stop()
print(f"Peak Python heap: {peak_b / (1024 * 1024):.2f} MiB")
\`\`\`
Reporting *"Streamed 1M CSV rows with 1.4 MiB peak Python heap (measured via \`tracemalloc\`)"* is concrete, verifiable engineering evidence.

### Real-World Industry Application
Financial and e-commerce data teams run automated nightly Python reconciliation jobs comparing Stripe/Postgres settlement exports against Gold warehouse tables via \`Decimal\` diffs, plus streaming JSONL webhook flatteners running inside tiny serverless containers (AWS Lambda / Cloud Run) where generator memory discipline directly saves compute bills and eliminates 3 AM OOM pages.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Common Trap: `Decimal(19.99)` vs. `Decimal("19.99")`',
          md: `Passing a Python float into \`Decimal(19.99)\` captures the imprecise binary float value \`Decimal('19.989999999999998436805981327779591083526611328125')\`! Always pass the **string** directly from CSV/JSON: \`Decimal(row["amount"].strip())\`.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l5-q1',
              prompt:
                'A batching generator collects records into `batch = []` and yields whenever `len(batch) == 100`. You feed it 235 records and forget the trailing `if batch: yield batch` after the loop. How many records reach the warehouse?',
              options: [
                '235 records',
                '200 records — the final 35 records are silently lost',
                '100 records',
                'Python raises `StopIterationError`',
              ],
              answer: 1,
              explanation:
                'After yielding two full batches of 100, the remaining 35 items stay stuck inside `batch` and are discarded when the function exits unless explicitly flushed with `if batch: yield batch`.',
              tags: ['python-generators', 'data-quality'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-streaming-csv-gen',
            title: 'Python Drill 5: Memory-Bounded Streaming CSV Batch Generator',
            prompt: `A virtual file \`data/transactions.csv\` has columns \`txn_id,customer_id,amount\` with dirty rows (whitespace, empty \`txn_id\`, non-numeric \`amount\`, or \`amount <= 0\`).

Write a **generator function** \`stream_valid_batches(filepath, batch_size, rejected_out=None)\` that:
1. Streams \`filepath\` lazily with \`csv.DictReader\`.
2. Strips whitespace from all fields. A row is valid only if \`txn_id\` is non-empty, \`customer_id\` parses to \`int\`, and \`amount\` parses to \`float\` with \`amount > 0\`.
3. If \`rejected_out\` (a list) is provided, append invalid raw row dicts to \`rejected_out\`.
4. Yields lists of up to \`batch_size\` cleaned dicts \`{"txn_id": str, "customer_id": int, "amount": round(amount, 2)}\`, **including any final partial batch**!`,
            files: {
              'data/transactions.csv': `txn_id,customer_id,amount
 T1 , 101 , 25.50
T2,102,-10.00
T3,103,40.005
,104,15.00
T4,not_an_int,12.00
T5,105,99.99
T6,106,0
T7,107,18.25
T8,108,7.50
`,
            },
            starter: `import csv

def stream_valid_batches(filepath: str, batch_size: int, rejected_out: list | None = None):
    # TODO: lazily validate CSV rows and yield cleaned batches of size <= batch_size
    if False:
        yield []
`,
            hints: [
              'Validate each row inside `with open(filepath, "r", encoding="utf-8") as fh:` using `csv.DictReader(fh)`.',
              'Strip strings with `(row.get("txn_id") or "").strip()`, parse `int(...)` and `float(...)` inside `try ... except ValueError`, and check `amount > 0`.',
              'Accumulate valid cleaned dicts in `batch`; when `len(batch) == batch_size`, `yield batch` and reset `batch = []`. After the loop, `if batch: yield batch`.',
            ],
            solution: `import csv

def stream_valid_batches(filepath: str, batch_size: int, rejected_out: list | None = None):
    batch: list[dict] = []
    with open(filepath, "r", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            txn_id = (row.get("txn_id") or "").strip()
            raw_cid = (row.get("customer_id") or "").strip()
            raw_amt = (row.get("amount") or "").strip()
            if not txn_id:
                if rejected_out is not None:
                    rejected_out.append(row)
                continue
            try:
                cid = int(raw_cid)
                amt = float(raw_amt)
            except ValueError:
                if rejected_out is not None:
                    rejected_out.append(row)
                continue
            if amt <= 0:
                if rejected_out is not None:
                    rejected_out.append(row)
                continue

            batch.append({
                "txn_id": txn_id,
                "customer_id": cid,
                "amount": round(amt, 2),
            })
            if len(batch) == batch_size:
                yield batch
                batch = []

    if batch:
        yield batch
`,
            solutionExplanation:
              'Using `yield` keeps peak memory bounded at `O(batch_size)`, flushing the trailing partial batch (`[T8]`) after EOF while routing all 4 dirty records cleanly into `rejected_out`.',
            difficulty: 'beginner',
            tags: ['python-generators', 'python-files', 'python-validation'],
            kind: 'python',
            tests: [
              {
                name: 'Lazily yields full and final partial batches while capturing rejected rows',
                code: `import inspect
rejected = []
gen = stream_valid_batches("data/transactions.csv", batch_size=2, rejected_out=rejected)
assert inspect.isgenerator(gen), "Must be a generator function"
batches = list(gen)
assert [len(b) for b in batches] == [2, 2, 1], f"Expected batch sizes [2, 2, 1], got {[len(b) for b in batches]}"
all_ids = [r["txn_id"] for b in batches for r in b]
assert all_ids == ["T1", "T3", "T5", "T7", "T8"], f"Got {all_ids}"
assert batches[0][0] == {"txn_id": "T1", "customer_id": 101, "amount": 25.5}
assert len(rejected) == 4, f"Expected 4 rejected rows, got {len(rejected)}"`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-flatten-nested-json',
            title: 'Python Drill 6: Flatten Nested Webhook JSONL into Line-Item Rows',
            prompt: `A virtual file \`data/webhooks.jsonl\` contains ShopStream order webhook events with nested \`customer\` and \`items\` arrays:
\`\`\`json
{"order_id":"ORD-1","customer":{"id":"C1","address":{"country":"US"}},"items":[{"sku":"S1","qty":2,"price":10.5}]}
\`\`\`
Some payloads may be missing \`address\`, have an empty \`items\` list, or be invalid JSON lines.

Write \`flatten_order_webhooks(filepath)\` that returns a list of normalized line-item dicts (one per item inside each valid order):
- \`order_id\`: string
- \`customer_id\`: string (from \`customer.id\`)
- \`country\`: string (from \`customer.address.country\`, default \`"UNKNOWN"\` if missing/null)
- \`sku\`: string
- \`qty\`: int
- \`line_total\`: \`round(qty * float(price), 2)\`

Skip invalid JSON lines and orders without an \`order_id\` or \`items\` list.`,
            files: {
              'data/webhooks.jsonl': `{"order_id":"ORD-1","customer":{"id":"C1","address":{"country":"US"}},"items":[{"sku":"S1","qty":2,"price":10.5},{"sku":"S2","qty":1,"price":25.0}]}
{not valid json
{"order_id":"ORD-2","customer":{"id":"C2"},"items":[{"sku":"S3","qty":3,"price":5.0}]}
{"order_id":"ORD-3","customer":{"id":"C3","address":{"country":"UK"}},"items":[]}
{"order_id":"ORD-4","customer":{"id":"C4","address":null},"items":[{"sku":"S1","qty":1,"price":10.5}]}
`,
            },
            starter: `import json

def flatten_order_webhooks(filepath: str) -> list[dict]:
    # TODO: parse JSONL safely and explode each order's items into flat line-item dicts
    return []
`,
            hints: [
              'Wrap `json.loads(line)` in `try ... except json.JSONDecodeError: continue`.',
              'Navigate nullable nested dicts defensively: `addr = (customer or {}).get("address") or {}` and `country = addr.get("country") or "UNKNOWN"`.',
              'Iterate over `payload.get("items") or []` to emit one flat dict per item.',
            ],
            solution: `import json

def flatten_order_webhooks(filepath: str) -> list[dict]:
    rows: list[dict] = []
    with open(filepath, "r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                payload = json.loads(line)
            except json.JSONDecodeError:
                continue
            if not isinstance(payload, dict) or not payload.get("order_id"):
                continue

            customer = payload.get("customer") or {}
            address = customer.get("address") or {}
            country = address.get("country") or "UNKNOWN"
            items = payload.get("items")
            if not isinstance(items, list):
                continue

            for item in items:
                qty = int(item["qty"])
                price = float(item["price"])
                rows.append({
                    "order_id": payload["order_id"],
                    "customer_id": customer.get("id", ""),
                    "country": country,
                    "sku": item["sku"],
                    "qty": qty,
                    "line_total": round(qty * price, 2),
                })
    return rows
`,
            solutionExplanation:
              'The defensive `(obj.get("key") or {})` pattern handles both missing keys AND explicit JSON `null` values (`"address": null` in `ORD-4`) without throwing `AttributeError: \'NoneType\' object has no attribute \'get\'`.',
            difficulty: 'beginner',
            tags: ['python-files', 'python-json', 'python-dicts'],
            kind: 'python',
            tests: [
              {
                name: 'Flattens nested orders and handles null address and corrupt JSON',
                code: `rows = flatten_order_webhooks("data/webhooks.jsonl")
assert len(rows) == 4, f"Expected 4 line items, got {len(rows)}: {rows}"
assert rows[0] == {"order_id": "ORD-1", "customer_id": "C1", "country": "US", "sku": "S1", "qty": 2, "line_total": 21.0}
assert rows[2] == {"order_id": "ORD-2", "customer_id": "C2", "country": "UNKNOWN", "sku": "S3", "qty": 3, "line_total": 15.0}
assert rows[3] == {"order_id": "ORD-4", "customer_id": "C4", "country": "UNKNOWN", "sku": "S1", "qty": 1, "line_total": 10.5}`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-session-generator',
            title: 'Python Drill 7: Streaming Sessionization Generator',
            prompt: `Write a **generator function** \`sessionize_user_events(sorted_events, timeout_sec=1800)\` that consumes an iterable of \`(user_id, ts_sec)\` tuples **already sorted by \`(user_id, ts_sec)\` ascending** (like output from a Spark/SQL partition grouped by \`user_id\`).

Whenever \`user_id\` changes OR \`ts_sec - prev_ts > timeout_sec\`, close and **yield** the completed session dict:
\`{"user_id": ..., "session_num": int, "start_ts": int, "end_ts": int, "event_count": int}\`
where \`session_num\` starts at \`1\` for each \`user_id\`.

Remember to flush the final open session when the stream ends! Peak memory must be $O(1)$ (do NOT store all events in a list).`,
            starter: `def sessionize_user_events(sorted_events, timeout_sec: int = 1800):
    # TODO: yield completed sessions in O(1) memory without materializing sorted_events
    if False:
        yield {}
`,
            hints: [
              'Keep state variables for only the single currently open session: `cur_user`, `session_num`, `start_ts`, `end_ts`, `count`.',
              'On each `(uid, ts)`: if `cur_user is None`, start session 1. Else if `uid != cur_user`, yield the open session and start `session_num = 1` for `uid`. Else if `ts - end_ts > timeout_sec`, yield the open session and increment `session_num += 1`. Otherwise update `end_ts = ts` and `count += 1`.',
              'After the `for` loop ends, if `cur_user is not None`, yield the final session.',
            ],
            solution: `def sessionize_user_events(sorted_events, timeout_sec: int = 1800):
    cur_user = None
    session_num = 0
    start_ts = 0
    end_ts = 0
    count = 0

    for uid, ts in sorted_events:
        if cur_user is None:
            cur_user = uid
            session_num = 1
            start_ts = end_ts = ts
            count = 1
        elif uid != cur_user:
            yield {
                "user_id": cur_user,
                "session_num": session_num,
                "start_ts": start_ts,
                "end_ts": end_ts,
                "event_count": count,
            }
            cur_user = uid
            session_num = 1
            start_ts = end_ts = ts
            count = 1
        elif ts - end_ts > timeout_sec:
            yield {
                "user_id": cur_user,
                "session_num": session_num,
                "start_ts": start_ts,
                "end_ts": end_ts,
                "event_count": count,
            }
            session_num += 1
            start_ts = end_ts = ts
            count = 1
        else:
            end_ts = ts
            count += 1

    if cur_user is not None:
        yield {
            "user_id": cur_user,
            "session_num": session_num,
            "start_ts": start_ts,
            "end_ts": end_ts,
            "event_count": count,
        }
`,
            solutionExplanation:
              'Because the input is grouped and sorted by `(user_id, ts_sec)`, only five scalar state variables are needed in memory — scaling effortlessly to billions of events in $O(1)$ space.',
            difficulty: 'intermediate',
            tags: ['python-generators', 'streaming-sessionization'],
            kind: 'python',
            tests: [
              {
                name: 'Sessionizes multi-user stream lazily in O(1) memory',
                code: `import inspect
events = (e for e in [
    ("u1", 100), ("u1", 400), ("u1", 2200), ("u1", 2300),
    ("u1", 5000),
    ("u2", 50), ("u2", 1850),
])
# u1: 100..400..2200 (2200-400=1800 <= 1800, same session!)..2300 -> 4 events; 5000 -> new session (5000-2300=2700 > 1800)
# u2: 50..1850 (1850-50=1800 <= 1800, same session!) -> 2 events
gen = sessionize_user_events(events, timeout_sec=1800)
assert inspect.isgenerator(gen)
res = list(gen)
assert res == [
    {"user_id": "u1", "session_num": 1, "start_ts": 100, "end_ts": 2300, "event_count": 4},
    {"user_id": "u1", "session_num": 2, "start_ts": 5000, "end_ts": 5000, "event_count": 1},
    {"user_id": "u2", "session_num": 1, "start_ts": 50, "end_ts": 1850, "event_count": 2},
], f"Got {res}"`,
              },
              {
                name: 'Handles empty stream',
                code: `assert list(sessionize_user_events([])) == []`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-dataset-reconcile',
            title: 'Python Drill 8: Source-vs-Warehouse Exact Decimal Reconciliation',
            prompt: `Two virtual CSV files represent ShopStream's OLTP source export (\`data/source_orders.csv\`) and its analytical warehouse table (\`data/warehouse_orders.csv\`), both with columns \`order_id,amount\`.

Write \`reconcile_tables(source_path, target_path, tolerance="0.01")\` using \`decimal.Decimal\` that returns:
- \`missing_in_target\`: sorted list of \`order_id\`s present in source but absent in target
- \`extra_in_target\`: sorted list of \`order_id\`s present in target but absent in source
- \`amount_mismatches\`: sorted list of dicts \`{"order_id": str, "source_amount": str, "target_amount": str, "diff": str}\` (where \`diff = str(target_amt - source_amt)\`) for IDs present in BOTH tables whose \`abs(target_amt - source_amt) > Decimal(tolerance)\`
- \`is_reconciled\`: \`True\` only if all three lists are empty.`,
            files: {
              'data/source_orders.csv': `order_id,amount
O1,100.00
O2,55.50
O3,19.99
O4,250.00
O5,75.00
`,
              'data/warehouse_orders.csv': `order_id,amount
O1,100.00
O2,55.51
O3,19.00
O5,75.00
O6,42.00
`,
            },
            starter: `import csv
from decimal import Decimal

def reconcile_tables(source_path: str, target_path: str, tolerance: str = "0.01") -> dict:
    # TODO: compare source and target CSVs using exact Decimal math
    return {
        "missing_in_target": [],
        "extra_in_target": [],
        "amount_mismatches": [],
        "is_reconciled": False,
    }
`,
            hints: [
              'Load each CSV into a `dict[str, Decimal]` mapping `order_id -> Decimal(amount.strip())`.',
              'Use set differences: `missing = sorted(src.keys() - tgt.keys())` and `extra = sorted(tgt.keys() - src.keys())`.',
              'For each `oid` in `sorted(src.keys() & tgt.keys())`, compute `diff = tgt[oid] - src[oid]`; flag only when `abs(diff) > Decimal(tolerance)` (notice O2 differs by exactly `0.01`, which is within `tolerance` and should NOT be flagged!).',
            ],
            solution: `import csv
from decimal import Decimal

def reconcile_tables(source_path: str, target_path: str, tolerance: str = "0.01") -> dict:
    def _load(path: str) -> dict[str, Decimal]:
        data: dict[str, Decimal] = {}
        with open(path, "r", encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                data[row["order_id"].strip()] = Decimal(row["amount"].strip())
        return data

    src = _load(source_path)
    tgt = _load(target_path)
    tol = Decimal(tolerance)

    missing = sorted(src.keys() - tgt.keys())
    extra = sorted(tgt.keys() - src.keys())
    mismatches: list[dict] = []

    for oid in sorted(src.keys() & tgt.keys()):
        diff = tgt[oid] - src[oid]
        if abs(diff) > tol:
            mismatches.append({
                "order_id": oid,
                "source_amount": str(src[oid]),
                "target_amount": str(tgt[oid]),
                "diff": str(diff),
            })

    return {
        "missing_in_target": missing,
        "extra_in_target": extra,
        "amount_mismatches": mismatches,
        "is_reconciled": not (missing or extra or mismatches),
    }
`,
            solutionExplanation:
              'Python set operations (`-` and `&`) classify missing, extra, and overlapping keys cleanly in $O(N + M)$, while `Decimal` handles boundary tolerances like `abs(55.51 - 55.50) == 0.01 <= 0.01` with zero binary float surprises.',
            difficulty: 'intermediate',
            tags: ['python-decimal', 'data-quality', 'python-files'],
            kind: 'python',
            tests: [
              {
                name: 'Detects missing, extra, and out-of-tolerance Decimal mismatches',
                code: `res = reconcile_tables("data/source_orders.csv", "data/warehouse_orders.csv", tolerance="0.01")
assert res["missing_in_target"] == ["O4"], f"Got {res['missing_in_target']}"
assert res["extra_in_target"] == ["O6"], f"Got {res['extra_in_target']}"
assert res["amount_mismatches"] == [
    {"order_id": "O3", "source_amount": "19.99", "target_amount": "19.00", "diff": "-0.99"}
], f"Got {res['amount_mismatches']}"
assert res["is_reconciled"] is False`,
              },
              {
                name: 'Identical file reconciles cleanly',
                code: `res = reconcile_tables("data/source_orders.csv", "data/source_orders.csv")
assert res["is_reconciled"] is True and res["amount_mismatches"] == []`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Forgetting to flush the final partial batch or final open session after the loop exits in a generator.',
        'Passing floats into `Decimal(19.99)` instead of strings `Decimal("19.99")`.',
        'Calling `.get("address", {}).get("country")` without guarding against explicit JSON `"address": null` (where `.get()` returns `None`, not `{}`).',
      ],
      troubleshooting: [
        {
          problem: 'Calling `list(gen)` a second time returns `[]`.',
          fix: 'Generators are single-pass iterators. Once exhausted, re-invoke the generator function if you need another pass.',
        },
      ],
      references: [
        {
          title: 'Python 3 Docs — Functional Programming HOWTO (Generators)',
          url: 'https://docs.python.org/3/howto/functional.html#generators',
          publisher: 'Python Software Foundation',
        },
        {
          title: 'Python 3 Docs — decimal (Fixed-Point Arithmetic)',
          url: 'https://docs.python.org/3/library/decimal.html',
          publisher: 'Python Software Foundation',
        },
        {
          title: 'Python 3 Docs — csv & json Modules',
          url: 'https://docs.python.org/3/library/csv.html',
          publisher: 'Python Software Foundation',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 6: Production DE Scenarios & Systems Internals Defense    */
    /* ================================================================ */
    {
      id: 'p9-m2-l6-de-scenario-defense',
      title: 'Production DE Scenario Questions & Systems Internals Defense',
      summary:
        'Rehearse structured model answers for the five classic production troubleshooting scenarios (late data, 3 AM failure, duplicates, schema drift, cost spikes) plus storage/Spark/Kafka internals.',
      minutes: 55,
      tier: 'browser',
      objectives: [
        'Follow the 4-phase incident response framework (Triage -> Contain & Communicate -> Remediate -> Prevent) for every scenario question',
        'Deliver complete, production-grounded answers for late data, 3 AM pipeline failures, duplicate rows, upstream schema drift, and cloud cost spikes',
        'Debug and fix a real-world SQL fan-out join bug that silently duplicates revenue metrics',
        'Defend row vs. columnar storage, Spark Catalyst + AQE skew handling, and Kafka 4.0 KRaft consensus clearly in senior technical rounds',
      ],
      blocks: [
        {
          type: 'text',
          md: `## How to Answer Open-Ended Production Scenario Questions

In mid-level and senior interviews, hiring managers ask open-ended operational questions (*"Your pipeline failed at 3 AM — what do you do?"*). Junior candidates say *"I check the logs and rerun it."* Senior candidates structure **every** answer around four explicit steps:
1. **Triage & Blast Radius:** Read the actual error, identify which downstream dashboards/SLAs are affected, and check whether the failure is safe to retry.
2. **Communicate & Contain:** Post a concise status update to stakeholders *before* executives discover stale numbers themselves; stop bad data from reaching Gold tables.
3. **Root Cause & Idempotent Fix:** Fix the defect and backfill deterministically.
4. **Permanent Prevention:** Add an automated contract, test, alert, or cost guardrail so the exact same failure can never happen silently again.

\`\`\`mermaid
flowchart TD
    Page["Alert Fires (3 AM / Stakeholder Ping)"] --> Triage["1. Triage Logs & Blast Radius\n(Which tables & SLAs affected?)"]
    Triage --> Safe{"Is Pipeline Idempotent\n& Transient Error?"}
    Safe -- "Yes (e.g. API 503 timeout)" --> Retry["Retry Safely + Verify Row Counts"]
    Safe -- "No (Schema drift / Logic bug / Non-idempotent)" --> Hold["2. Pause Downstream Publish\n+ Notify Stakeholders"]
    Hold --> Fix["3. Patch Code / Contract\n+ Backfill from Immutable Bronze"]
    Fix --> Prevent["4. Blameless Postmortem\n+ Automated Test / Alert / Budget Cap"]
\`\`\`

---

## Model Answers to the Five Classic DE Scenario Questions

### Scenario 1: "The Data Is Late — Executive Dashboard Still Shows Yesterday's Numbers"
- **Triage:** Check orchestrator DAG state and upstream freshness sensors. Distinguish **where** the delay lives: (a) upstream source file/API hasn't arrived yet, (b) ingestion/Kafka consumer lag spiked due to volume surge, or (c) transformation job is slow/queued behind a warehouse lock or data skew.
- **Communicate:** Immediately message the \`#data-alerts\` channel with clear facts: *"Upstream Stripe settlement export is 90 min delayed; Finance revenue mart is expected by 08:15 UTC instead of 07:00 UTC."*
- **Fix:** If upstream is delayed, wait for the sensor rather than publishing partial zero-revenue partitions. If consumer lag spiked, scale consumer replicas (up to partition count) or allocate a larger temporary warehouse size to clear backlog.
- **Prevent:** Add upstream freshness SLAs with owners, switch from blind cron schedules to event/asset-driven triggers (Airflow 3.x \`@asset\`), and surface a visible \`data_as_of_ts\` timestamp on every BI dashboard so stale data is never mistaken for current data.

### Scenario 2: "A Critical Pipeline Failed at 3 AM — Walk Me Through Your Actions"
- **Triage:** Never blindly click "Clear / Rerun" before reading the stack trace! Check the exact failing task, inspect logs, and classify: **transient infra failure** (network timeout, spot node preemption) vs. **data/code defect** (OOM, schema mismatch, constraint violation). Check if the task is **idempotent** before retrying!
- **Contain:** If it is a non-critical daily mart whose SLA is 09:00 UTC and requires a code fix, silence repeat pages until morning standup if appropriate; if it violates a 06:00 UTC SLA, engage on-call mitigation immediately and keep production dashboards on the last valid WAP snapshot rather than publishing corrupt partial state.
- **Fix & Prevent:** Remediate, backfill via logical date, verify reconciliation counts, and write a **blameless postmortem** focused on missing guardrails (retry with backoff, memory headroom, pre-deploy CI tests).

### Scenario 3: "Finance Reports Duplicate Rows and Inflated Revenue in the Dashboard"
- **Triage:** Quantify scope first with a primary-key uniqueness query (\`SELECT order_id, COUNT(*) FROM fct_orders GROUP BY 1 HAVING COUNT(*) > 1\`) and walk **backward through lineage** (Gold → Silver → Bronze → Source) to isolate the exact layer where duplicates appeared.
- **Three Classic Root Causes:**
  1. **Ingestion replay:** At-least-once Kafka/webhook delivery without Silver deduplication (\`ROW_NUMBER()\`).
  2. **Non-idempotent retry:** An \`INSERT\` task retried after partial success instead of atomic partition overwrite / \`MERGE INTO\`.
  3. **SQL Fan-Out Join:** Joining a 1-to-many table (\`orders → order_items\`) directly to another 1-to-many table (\`orders → payments\`) creates a mini Cartesian product per order! (You will fix this exact bug in the exercise below!)
- **Fix & Prevent:** Roll back or overwrite affected partitions atomically, then enforce automated \`unique\` + \`not_null\` dbt/Soda tests and row-count reconciliation gates that block Gold publish if any duplicate appears.

**Fan-out in numbers.** Order \`o1\` has 3 items (\$10, \$10, \$20 = \$40) and 2 payments (\$25 + \$15 = \$40). Join both children to \`orders\` and \`o1\` becomes \`3 × 2 = 6\` rows. \`SUM(item_price)\` now reads \$80 (each item appears twice) and \`SUM(payment)\` reads \$120 (each payment three times), so a reconciliation that should show \$0 difference shows \$40 of phantom variance, and the dashboard total is inflated by a factor that depends on each order's shape. Three habits catch it in under a minute: compare \`COUNT(*)\` before and after each join (a LEFT JOIN that *adds* rows is a 1-to-many); check the grain of every table you join against the grain you want; and **never "fix" it with \`SUM(DISTINCT ...)\`**, which also collapses two legitimately equal \$10 items into one.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l6-q1',
              prompt:
                'An analyst notices that total monthly revenue on a dashboard is suddenly 3x higher than Stripe settlement totals, even though Bronze raw tables match Stripe penny-for-penny. Which root cause is MOST likely?',
              options: [
                'Kafka lost messages during a broker restart',
                'A SQL fan-out join (joining two 1-to-many child tables like `order_items` and `payments` directly onto `orders` without pre-aggregating) or a non-idempotent Silver/Gold append retry',
                'Parquet ZSTD compression altered floating-point precision',
                'S3 Glacier lifecycle tiering duplicated files',
              ],
              answer: 1,
              explanation:
                'When Bronze matches the source exactly, duplicates were introduced during transformation or loading — classic culprits are fan-out joins across two 1-to-many relationships or non-idempotent append retries.',
              tags: ['scenario-duplicates', 'sql-fanout'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Scenario 4: "An Upstream Microservice Changed Its Schema Overnight Without Telling Us"
- **Triage:** Determine whether the pipeline **failed loudly** (good — stopped bad data) or **failed silently** (worst case — dropped nulls or wrote empty European revenue!). Inspect raw Bronze payloads vs. expected schema.
- **Contain:** Halt downstream Gold updates so dashboards stay on the last valid snapshot; preserve all raw incoming payloads in Bronze/DLQ so zero events are lost.
- **Fix:** Update the Silver parser/dbt model to handle both old and new payload shapes gracefully (e.g., \`COALESCE(new_col, old_col)\`), backfill the missed window from raw Bronze/DLQ, and validate totals.
- **Prevent:** Enforce **Schema Registry (\`BACKWARD\` compatibility)** on Kafka topics, add **Pydantic / Soda data contracts** at ingestion routing unexpected fields to a DLQ with PagerDuty alerts to the *producing* team, and establish a breaking-change PR review hook on shared API schemas.

### Scenario 5: "Our Cloud Data Warehouse / Spark Bill Spiked 4x Overnight"
- **Triage:** Immediately open billing/query telemetry (\`INFORMATION_SCHEMA.JOBS\` in BigQuery, \`QUERY_HISTORY\` in Snowflake, AWS Cost Explorer + Spark History Server) and rank the **top 10 most expensive queries/jobs by bytes scanned or compute credits**.
- **Top Culprits:**
  1. A BI tool or analyst running \`SELECT *\` repeatedly without a partition filter (\`WHERE order_date >= ...\`) over a 10 TB unclustered table.
  2. A newly merged incremental dbt model missing its \`is_incremental()\` predicate — triggering a full multi-year refresh every 15 minutes!
  3. A runaway accidental Cartesian join or un-suspended XL warehouse left idle with auto-suspend disabled.
  4. Spark data skew causing 50 nodes to sit idle for 4 hours waiting on 1 straggler task.
- **Contain & Prevent:** Kill runaway queries/clusters immediately, enforce **warehouse resource monitors / daily credit caps**, require partition filters (\`require_partition_filter = true\`), configure auto-suspend (60s), and wire automated **FinOps anomaly alerts** (Slack/PagerDuty when daily spend exceeds 1.5x rolling 7-day average).

**The first query you run.** On BigQuery, rank yesterday's jobs by billed bytes (always filter on \`creation_time\`, the partitioning column of the view, or the diagnostic query itself scans far more than it needs):

\`\`\`sql
SELECT user_email,
       job_id,
       ROUND(total_bytes_billed / POW(10, 12), 3) AS tb_billed,
       statement_type
FROM   \`region-us\`.INFORMATION_SCHEMA.JOBS_BY_PROJECT
WHERE  creation_time >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 1 DAY)
  AND  job_type = 'QUERY'
ORDER  BY total_bytes_billed DESC
LIMIT  10;
\`\`\`

In Snowflake the equivalent is \`SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY\` for the costly statements plus \`WAREHOUSE_METERING_HISTORY\` for credits per warehouse per hour. Say out loud what the result tells you: **one user and one query repeated 96 times a day** is a scheduled job (look for the missing incremental predicate); **many users on one big table** is a missing partition filter or a dashboard that refreshes too often; **one warehouse burning credits overnight with few queries** is auto-suspend disabled. The fix differs for each, which is why "measure first" is the real answer and not a platitude.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l6-q2',
              prompt:
                'Your Snowflake/BigQuery spend jumped 4x overnight. What is your **very first** diagnostic step?',
              options: [
                'Immediately migrate the entire company from Snowflake to DuckDB',
                'Query `QUERY_HISTORY` / `INFORMATION_SCHEMA.JOBS` to rank the top cost-driving queries, users, and warehouses by bytes scanned or credits consumed',
                'Delete all historical partitions older than 30 days',
                'Turn off all dbt tests so pipelines run fewer queries',
              ],
              answer: 1,
              explanation:
                'Always measure before acting: ranking queries by credits/bytes scanned pinpoints the exact offending job, missing partition predicate, or misconfigured incremental model within minutes.',
              tags: ['scenario-cost-spike', 'finops'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Delivering It Out Loud: The 90-Second Shape

Interviewers listen for structure and for what you *ask*, more than for a perfect diagnosis. A reliable shape: **(1) one clarifying question** ("Is the dashboard wrong or only late? Did anything deploy in the last 24 hours?", 10 seconds), **(2) the first thing you would look at and why** (20 seconds), **(3) the most likely two root causes and how you would tell them apart** (30 seconds), **(4) containment, fix and prevention** (30 seconds). Candidates who jump straight to a single confident cause are marked down when the interviewer replies "it is not that"; candidates who show how they would discriminate between causes are marked up even when the first guess is wrong.

---

## Systems Internals Quick-Defense (Senior Follow-Ups)

| Topic | Crisp 30-Second Senior Defense |
| :--- | :--- |
| **Row (Postgres) vs. Columnar (Parquet/DuckDB)** | Postgres packs whole rows in 8 KB slotted pages + WAL for fast point lookups & ACID single-row updates, wasting I/O on wide analytical scans. Parquet/DuckDB store homogeneous columns contiguously in row groups, unlocking RLE/dictionary compression, column pruning (read only 2 of 80 columns), and CPU SIMD vectorized loops — terrible for single-row OLTP updates due to write amplification. |
| **Spark Catalyst & AQE** | Catalyst compiles SQL/DataFrames through Unresolved → Analyzed → Optimized Logical Plan (predicate pushdown, column pruning) → Physical Plan. **Adaptive Query Execution (AQE)** re-optimizes *between shuffle stages* at runtime: coalescing tiny post-shuffle partitions, switching Sort-Merge Joins to Broadcast Hash Joins when filtered tables shrink below threshold, and splitting skewed partitions automatically. |
| **Kafka 4.0 KRaft vs. ZooKeeper** | ZooKeeper stored cluster metadata outside Kafka, causing slow 30s+ controller failovers and scaling ceilings. Kafka 4.0 removed ZooKeeper completely: **KRaft** stores metadata inside a replicated internal Raft log (\`@metadata\`), keeping follower controllers hot in memory for sub-second failover and millions of partitions. |`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l6-q3',
              prompt:
                'Which feature of Spark Adaptive Query Execution (AQE) automatically mitigates an OOM or 4-hour straggler task caused by a single hot join key?',
              options: [
                'Constant folding during logical analysis',
                'Dynamic skew-join splitting (splitting oversized post-shuffle partitions into smaller sub-partitions at runtime)',
                'Disabling the Write-Ahead Log',
                'Replacing Parquet with uncompressed CSV',
              ],
              answer: 1,
              explanation:
                'Spark AQE inspects actual post-shuffle partition sizes at runtime and splits abnormally large skewed partitions into sub-partitions so work spreads across multiple executors.',
              tags: ['systems-internals-spark', 'failure-modes'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-fanout-bug-fix',
            title: 'SQL Drill 15: Debug & Fix a Production Fan-Out Join Revenue Bug',
            prompt: `A junior engineer wrote the broken starter query below on ShopStream's \`ecommerce\` database to compare each delivered order's **item gross total** (\`SUM(oi.quantity * oi.unit_price)\`) against its **payments total** (\`SUM(p.amount)\`).

**The Production Bug:** Joining \`orders\` directly to BOTH \`order_items\` (1-to-many) AND \`payments\` (1-to-many) causes a **fan-out explosion** — if an order has 3 items and 2 payments, the join emits \`3 × 2 = 6\` rows, doubling item revenue and tripling payment totals!

Fix the query by **pre-aggregating \`order_items\` and \`payments\` in separate CTEs at the \`order_id\` grain** before joining to delivered \`orders\`.

Return the **top 20 delivered orders** ordered by \`ABS(items_gross_total - payments_total) DESC, order_id ASC\` with columns:
- \`order_id\`
- \`items_gross_total\` (\`COALESCE(ROUND(...::numeric, 2), 0.00)\`)
- \`payments_total\` (\`COALESCE(ROUND(...::numeric, 2), 0.00)\`)
- \`discrepancy\` (\`ROUND((items_gross_total - payments_total)::numeric, 2)\`)`,
            datasets: ['ecommerce'],
            starter: `-- BROKEN QUERY (FAN-OUT BUG!): Fix by pre-aggregating at the order_id grain first!
SELECT
  o.order_id,
  COALESCE(ROUND(SUM(oi.quantity * oi.unit_price)::numeric, 2), 0.00) AS items_gross_total,
  COALESCE(ROUND(SUM(p.amount)::numeric, 2), 0.00) AS payments_total,
  ROUND((COALESCE(SUM(oi.quantity * oi.unit_price), 0) - COALESCE(SUM(p.amount), 0))::numeric, 2) AS discrepancy
FROM orders o
LEFT JOIN order_items oi ON oi.order_id = o.order_id
LEFT JOIN payments p ON p.order_id = o.order_id
WHERE o.status = 'delivered'
GROUP BY o.order_id
ORDER BY ABS(COALESCE(SUM(oi.quantity * oi.unit_price), 0) - COALESCE(SUM(p.amount), 0)) DESC, o.order_id ASC
LIMIT 20;
`,
            hints: [
              'Create CTE 1 `item_totals`: `SELECT order_id, ROUND(SUM(quantity * unit_price)::numeric, 2) AS items_gross_total FROM order_items GROUP BY order_id`.',
              'Create CTE 2 `payment_totals`: `SELECT order_id, ROUND(SUM(amount)::numeric, 2) AS payments_total FROM payments GROUP BY order_id`.',
              'Join `orders o` (filtered `WHERE o.status = \'delivered\'`) to `item_totals` and `payment_totals` via `LEFT JOIN` — now every join is strictly 1-to-1, so zero fan-out is possible!',
            ],
            solution: `WITH item_totals AS (
  SELECT
    order_id,
    ROUND(SUM(quantity * unit_price)::numeric, 2) AS items_gross_total
  FROM order_items
  GROUP BY order_id
),
payment_totals AS (
  SELECT
    order_id,
    ROUND(SUM(amount)::numeric, 2) AS payments_total
  FROM payments
  GROUP BY order_id
),
reconciled AS (
  SELECT
    o.order_id,
    COALESCE(it.items_gross_total, 0.00) AS items_gross_total,
    COALESCE(pt.payments_total, 0.00) AS payments_total
  FROM orders o
  LEFT JOIN item_totals it ON it.order_id = o.order_id
  LEFT JOIN payment_totals pt ON pt.order_id = o.order_id
  WHERE o.status = 'delivered'
)
SELECT
  order_id,
  items_gross_total,
  payments_total,
  ROUND((items_gross_total - payments_total)::numeric, 2) AS discrepancy
FROM reconciled
ORDER BY ABS(items_gross_total - payments_total) DESC, order_id ASC
LIMIT 20;`,
            solutionExplanation:
              'Pre-aggregating both 1-to-many child tables (`order_items` and `payments`) to the exact `order_id` grain turns the final joins into 1-to-1 joins, completely eliminating Cartesian fan-out inflation.',
            difficulty: 'intermediate',
            tags: ['sql-fanout', 'scenario-duplicates', 'sql-cte'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Eliminates fan-out inflation and matches exact order-level reconciliation',
                ordered: true,
                expected: `WITH item_totals AS (
  SELECT
    order_id,
    ROUND(SUM(quantity * unit_price)::numeric, 2) AS items_gross_total
  FROM order_items
  GROUP BY order_id
),
payment_totals AS (
  SELECT
    order_id,
    ROUND(SUM(amount)::numeric, 2) AS payments_total
  FROM payments
  GROUP BY order_id
),
reconciled AS (
  SELECT
    o.order_id,
    COALESCE(it.items_gross_total, 0.00) AS items_gross_total,
    COALESCE(pt.payments_total, 0.00) AS payments_total
  FROM orders o
  LEFT JOIN item_totals it ON it.order_id = o.order_id
  LEFT JOIN payment_totals pt ON pt.order_id = o.order_id
  WHERE o.status = 'delivered'
)
SELECT
  order_id,
  items_gross_total,
  payments_total,
  ROUND((items_gross_total - payments_total)::numeric, 2) AS discrepancy
FROM reconciled
ORDER BY ABS(items_gross_total - payments_total) DESC, order_id ASC
LIMIT 20;`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Blindly clicking "Rerun" at 3 AM before reading the error trace and confirming whether the task is idempotent.',
        'Blaming the upstream team during a schema-drift incident instead of proposing automated contract gates and blameless postmortem fixes.',
        'Joining two 1-to-many fact tables directly onto a parent key without pre-aggregating to a shared grain.',
      ],
      troubleshooting: [
        {
          problem: 'You are unsure how to structure an unfamiliar operational troubleshooting interview question.',
          fix: 'Speak the four headings aloud as you answer: (1) Triage & Blast Radius, (2) Stakeholder Communication & Containment, (3) Idempotent Fix & Backfill, (4) Permanent Automated Prevention.',
        },
      ],
      references: [
        {
          title: 'PostgreSQL Documentation — Using EXPLAIN',
          url: 'https://www.postgresql.org/docs/current/using-explain.html',
          publisher: 'PostgreSQL Global Development Group',
        },
        {
          title: 'Apache Spark — SQL Performance Tuning & AQE',
          url: 'https://spark.apache.org/docs/latest/sql-performance-tuning.html',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'dbt Documentation — Add Data Tests to Your DAG',
          url: 'https://docs.getdbt.com/docs/build/data-tests',
          publisher: 'dbt Labs',
        },
        {
          title: 'BigQuery Documentation — INFORMATION_SCHEMA.JOBS views',
          url: 'https://cloud.google.com/bigquery/docs/information-schema-jobs',
          publisher: 'Google Cloud',
        },
        {
          title: 'Snowflake Documentation — ACCOUNT_USAGE.QUERY_HISTORY view',
          url: 'https://docs.snowflake.com/en/sql-reference/account-usage/query_history',
          publisher: 'Snowflake',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 7 (NEW): Live Dimensional Modeling Whiteboard             */
    /* ================================================================ */
    {
      id: 'p9-m2-l7-dimensional-modeling-whiteboard',
      title: 'Live Dimensional Modeling Whiteboard: Grain, Star Schemas & SCD Type 2',
      summary:
        'Master the 45-minute Dimensional Modeling interview round: clarify business processes, declare grain before columns, design star schemas with conformed/role-playing/bridge dimensions, implement SCD Type 2 history, and verify with SQL.',
      minutes: 60,
      tier: 'browser',
      objectives: [
        'Execute the 6-step 45-minute Kimball Dimensional Modeling Whiteboard protocol on ambiguous product prompts (e-commerce, ride-share, subscription SaaS)',
        'Declare explicit fact-table grain first and choose accurately among Transaction, Periodic Snapshot, and Accumulating Snapshot fact patterns',
        'Classify measures as additive, semi-additive, or non-additive and handle role-playing, degenerate, junk, conformed, and many-to-many bridge dimensions cleanly',
        'Design and query SCD Type 2 historical dimension tables (surrogate keys, valid_from/valid_to, is_current) in PostgreSQL without losing point-in-time accuracy',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Dimensional Modeling Has Its Own Dedicated Interview Round

Almost every mid-level and senior Data Engineering onsite includes a **45-minute Data Modeling Whiteboard round** (e.g., *"Design the analytical warehouse schema for ShopStream's marketplace — or Uber rides, or Netflix subscriptions"*).

Why? Because anyone can run \`CREATE TABLE\` on raw JSON, yet bad schemas destroy analytics velocity for years:
- Mixing two grains in one table causes silent **revenue fan-out** whenever analysts run \`SUM()\`.
- Overwriting a customer's city or subscription tier in place (**SCD Type 1**) erases historical attribution, making last quarter's executive numbers shift every time a customer upgrades or moves!
- Over-normalizing into a 28-table 3NF OLTP schema forces analysts to write 9-way joins just to calculate weekly revenue by category.

### When NOT to Build a Classic Kimball Star Schema
- **Operational checkout databases (OLTP):** Use normalized **3NF** to guarantee single-point ACID writes with zero update anomalies.
- **High-audit regulated banking vaults requiring raw source-system lineage:** Consider **Data Vault 2.0** (Hubs, Links, Satellites) in Silver feeding a Kimball Star Schema in Gold.
- **Ultra-wide single-table ML feature extracts or BI-specific flat marts:** A pre-joined **One Big Table (OBT)** built *downstream* from your clean Star Schema is great for specific BI extracts — never as your only warehouse source of truth.

---

## The 6-Step 45-Minute Dimensional Modeling Whiteboard Protocol

Never start drawing boxes immediately! Drive the whiteboard systematically through Kimball's four-step process plus two interview-winning verification steps:

1. **Step 1 — Clarify Business Processes & Executive Questions (Minutes 0–6):** Ask: *"What exact business events are we measuring (orders placed, fulfillments shipped, subscriptions renewed, rides completed)? What top 3 metrics do executives slice by daily? Do we need historical point-in-time attribute accuracy (e.g., customer tier at time of purchase)?"*
2. **Step 2 — Declare Explicit Grain BEFORE Naming a Single Column (Minutes 6–10):** Say aloud and write at the top of the board:
   > *"The grain of \`fct_order_lines\` is **one row per individual product line item on an order**."*
   **Why atomic grain wins:** Atomic line-item facts roll up effortlessly to order, customer, day, or category totals; pre-aggregated daily facts can *never* drill down to individual SKUs!
3. **Step 3 — Pick the Right Fact Table Pattern & Classify Measures (Minutes 10–18):**
   - **Transaction Fact** (\`fct_order_lines\`): One row per discrete event; sparse (only rows when an event happens).
   - **Periodic Snapshot Fact** (\`fct_daily_inventory_snapshot\`): One row per entity per fixed period (e.g., warehouse × SKU × day); dense — essential for measuring *balances* (\`on_hand_qty\`, account balances, active MRR).
   - **Accumulating Snapshot Fact** (\`fct_order_fulfillment_lifecycle\`): One row per lifecycle with multiple milestone date FKs (\`ordered_date_sk\`, \`packed_date_sk\`, \`shipped_date_sk\`, \`delivered_date_sk\`) updated as milestones complete — ideal for measuring pipeline lag/SLA durations!
   - **Measure Additivity Trap:**
     - *Additive:* \`line_revenue\`, \`quantity\` (can \`SUM()\` across every dimension).
     - *Semi-Additive:* \`account_balance\`, \`inventory_on_hand\` (can \`SUM()\` across warehouses/accounts, **NEVER across dates** — use \`AVG()\` or latest snapshot across time!).
     - *Non-Additive:* \`unit_price\`, \`gross_margin_pct\` (NEVER average percentages! Store numerator \`gross_margin_amt\` and denominator \`net_revenue\` and compute \`SUM(margin) / SUM(revenue)\` at query time!).
4. **Step 4 — Design Dimensions Around the Star (Minutes 18–28):**
   - **Conformed Dimensions (\`dim_date\`, \`dim_customer\`, \`dim_product\`):** Shared across multiple fact tables so Sales and Refunds drill across identical definitions.
   - **Role-Playing Dimensions:** One physical \`dim_date\` table joined multiple times under different roles (\`order_date_sk\`, \`ship_date_sk\`, \`delivery_date_sk\`).
   - **Degenerate Dimensions:** High-cardinality transaction IDs like \`order_number\` stored directly on the fact table without building a redundant 1-column dimension table.
   - **Junk Dimensions:** Bundle low-cardinality boolean/flag columns (\`is_gift\`, \`payment_method\`, \`channel\`) into one tiny \`dim_order_flags\` table instead of cluttering the fact table with 12 flag columns.
   - **Bridge Tables (Many-to-Many):** When one order can use **multiple promo coupons** (M:N), attach a \`bridge_order_promotions(promo_group_sk, promo_sk, allocation_weight)\` so weights sum to \`1.0\` and revenue is **never double-counted**!

\`\`\`mermaid
erDiagram
    DIM_DATE ||--o{ FCT_ORDER_LINES : "order_date_sk / ship_date_sk (Role-Playing)"
    DIM_CUSTOMER_SCD2 ||--o{ FCT_ORDER_LINES : "customer_sk (Point-in-Time Surrogate Key)"
    DIM_PRODUCT ||--o{ FCT_ORDER_LINES : "product_sk"
    DIM_ORDER_FLAGS ||--o{ FCT_ORDER_LINES : "flags_sk (Junk Dim)"
    FCT_ORDER_LINES {
        bigint order_line_sk PK
        varchar order_id "Degenerate Dim"
        int order_date_sk FK
        int ship_date_sk FK
        bigint customer_sk FK
        bigint product_sk FK
        int flags_sk FK
        int quantity "Additive"
        numeric net_revenue "Additive"
    }
    DIM_CUSTOMER_SCD2 {
        bigint customer_sk PK "Surrogate Key"
        bigint customer_id "Natural Key"
        varchar tier "Tracked Historical Attr"
        varchar country
        date effective_from
        date effective_to
        boolean is_current
    }
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l7-q1',
              prompt:
                'During a modeling whiteboard for an inventory warehouse, a candidate proposes summing `on_hand_qty` across all 30 days of March in `fct_daily_inventory_snapshot` to report "total March inventory". What measure-classification error did they make?',
              options: [
                '`on_hand_qty` is a degenerate dimension',
                '`on_hand_qty` is **semi-additive**: it can be summed across warehouses on a single day, but summing snapshots across multiple dates counts the same physical units 30 times',
                '`on_hand_qty` must be stored as an IEEE-754 float',
                'Inventory belongs in a Junk Dimension',
              ],
              answer: 1,
              explanation:
                'Balances (inventory on hand, bank account balances, active headcount) are semi-additive: sum across entities for a fixed snapshot date, and take the latest snapshot or daily average across a date range.',
              tags: ['dimensional-modeling', 'fact-tables'],
            },
            {
              kind: 'mcq',
              id: 'p9-m2-l7-q2',
              prompt:
                'In `fct_order_lines`, every order has an `order_date_sk`, a `ship_date_sk`, and a `delivery_date_sk` all pointing to the exact same `dim_date` table. What Kimball pattern is this?',
              options: [
                'Junk Dimension',
                'Role-Playing Dimension',
                'Degenerate Dimension',
                'Snowflake Normalization',
              ],
              answer: 1,
              explanation:
                'A single conformed `dim_date` table referenced by multiple foreign keys representing distinct business events is a **Role-Playing Dimension** (joined via SQL table aliases or semantic views).',
              tags: ['dimensional-modeling', 'dimensions'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Step 5 — Handling Historical Changes: SCD Type 1 vs. Type 2 (Minutes 28–38)

Almost every modeling interviewer asks: *"Customer #42 was in the \`Bronze\` loyalty tier in January, placed a $500 order, and upgraded to \`Platinum\` on February 1st. How do we make sure January revenue stays attributed to \`Bronze\` while February revenue attributes to \`Platinum\`?"*

- **SCD Type 1 (Overwrite in place):** Updates \`tier = 'Platinum'\` on Customer #42's single row. Simple, zero extra rows — **great** for fixing spelling typos, **wrong** when historical attribution matters!
- **SCD Type 2 (Add a new versioned row with a Surrogate Key):**
  1. Never join facts directly to the natural key \`customer_id\` alone! Give every historical version its own unique **surrogate key** (\`customer_sk\`).
  2. Track validity with \`effective_from\`, \`effective_to\` (using a clean half-open interval \`[effective_from, effective_to)\` or \`9999-12-31\` sentinel), and \`is_current\`:

| \`customer_sk\` | \`customer_id\` | \`tier\` | \`effective_from\` | \`effective_to\` | \`is_current\` |
| :---: | :---: | :---: | :---: | :---: | :---: |
| 1001 | 42 | Bronze | 2026-01-01 | 2026-02-01 | \`FALSE\` |
| 1002 | 42 | Platinum | 2026-02-01 | 9999-12-31 | \`TRUE\` |

  3. When loading \`fct_order_lines\`, look up the surrogate key matching \`order_date >= effective_from AND order_date < effective_to\`. January's $500 order stamps \`customer_sk = 1001\` (\`Bronze\`); February's order stamps \`customer_sk = 1002\` (\`Platinum\`)!
  4. **Bonus senior answer:** *"How does an analyst report all historical orders under Customer #42's **current** tier?"* Simply join \`fct_order_lines\` to \`dim_customer_scd2\` via the natural key \`customer_id\` filtered to \`WHERE is_current = TRUE\` — SCD Type 2 gives you **both** *as-was* (via \`customer_sk\`) AND *as-is* (via \`customer_id + is_current\`) reporting!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m2-l7-q3',
              prompt:
                'How does a well-designed SCD Type 2 dimension (`dim_customer_scd2`) allow analysts to report revenue by a customer’s **historical tier at purchase time (as-was)** AND by their **current tier today (as-is)**?',
              options: [
                'By overwriting the tier column daily and keeping backups on tape',
                'Join `fct_order_lines` on `customer_sk` (stamped via point-in-time lookup) for **as-was** history, OR join on `customer_id` with `WHERE d.is_current = TRUE` for **as-is** reporting',
                'By duplicating every order row once per historical customer version',
                'SCD Type 2 only supports current-state reporting',
              ],
              answer: 1,
              explanation:
                'Stamping the versioned `customer_sk` on the fact table freezes the exact as-was attributes, while keeping the natural `customer_id` plus `is_current = TRUE` enables instant as-is rollups with zero fan-out.',
              tags: ['dimensional-modeling', 'scd-type-2'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Step 6 — Verify Your Schema With Live Executive SQL (Minutes 38–45)

Never end a modeling whiteboard by saying *"And that's my schema."* Spend the final 5 minutes writing **1–2 real SQL queries** against your own tables on the board (for example, *"Quarterly revenue by historical customer tier vs. current tier"*). Walking through the actual SQL proves:
1. There is **zero fan-out** (every join from fact to dimension is strictly \`N:1\` on surrogate primary keys).
2. Every executive question from Minute 2 is answerable cleanly without ugly hacks.
3. You know which columns to **partition** (\`order_date_sk\`) and **cluster** (\`customer_sk, product_sk\`) in BigQuery, Snowflake, or Apache Iceberg!

---

## Second Whiteboard Walkthrough: Ride-Share Marketplace (Uber / Grab)

To verify you can generalize beyond e-commerce, watch how the exact same 6-step protocol cracks a famous FAANG/Big-Tech modeling prompt: *"Design a data warehouse for a global ride-sharing platform tracking trip lifecycles, surge pricing, driver utilization, and multi-currency payouts."*

1. **Clarify Business Processes:** Two distinct processes -> (a) **Trip Lifecycle** (requested -> matched -> picked up -> completed/cancelled) and (b) **Driver Supply Heartbeats** (online idle vs. en-route vs. on-trip per 5-minute bucket). Never cram both into one table!
2. **Declare Grain:**
   - \`fct_trips\`: **1 row per requested trip** (**Accumulating Snapshot Fact** with \`requested_ts\`, \`matched_ts\`, \`pickup_ts\`, \`dropoff_ts\` + \`trip_status\` updated as milestones arrive!).
   - \`fct_driver_supply_5min\`: **1 row per driver × hex_zone × 5-minute window** (**Periodic Snapshot Fact** for supply-vs-demand utilization!).
3. **Key Dimensions:**
   - Conformed \`dim_date\` & \`dim_time_of_day\` (role-played across request, pickup, and dropoff!).
   - \`dim_rider_scd2\` & \`dim_driver_scd2\` (tracking vehicle class, driver tier, and home city over time!).
   - \`dim_geo_zone\` (city, country, H3 hex grid cell) + \`dim_currency_fx_daily\` (converting local fares to USD using the **transaction-date FX rate** while preserving original \`local_fare_amount\` + \`currency_code\` for regulatory audit!).
   - \`dim_trip_flags\` (Junk Dimension: \`is_shared_pool\`, \`is_airport_trip\`, \`payment_type\`, \`cancel_reason\`).
4. **Measure Additivity Check:** Store additive \`base_fare_local\`, \`surge_amount_local\`, \`driver_payout_local\`, \`trip_distance_meters\`, and \`trip_duration_sec\`. **Never** average \`surge_multiplier\` across trips as a revenue metric — compute weighted effective surge as \`SUM(gross_fare) / NULLIF(SUM(base_fare), 0)\`!`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'The #1 Modeling Whiteboard Mistake: Joining Facts to SCD2 on Natural Key Alone',
          md: `If \`dim_customer_scd2\` holds 3 historical rows for \`customer_id = 42\` and an analyst writes \`FROM fct_orders f JOIN dim_customer_scd2 d ON f.customer_id = d.customer_id\` (without matching \`customer_sk\` or a point-in-time range), every order by Customer #42 **triples in revenue**! Always join facts on the surrogate key \`customer_sk\` (for *as-was* history) or add \`AND d.is_current = TRUE\` (for *as-is* current state).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p9-m2-l7-q4',
              prompt:
                'Storing pre-computed `gross_margin_pct` on an atomic fact table and running `AVG(gross_margin_pct)` across orders produces the exact same result as `SUM(gross_margin_amt) / SUM(net_revenue)`.',
              answer: false,
              explanation:
                'False! Ratios and percentages are **non-additive** — averaging percentages weights a $5 order equally with a $50,000 enterprise order. Always store the additive numerator and denominator and divide after `SUM()`.',
              tags: ['dimensional-modeling', 'fact-tables'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-dim-model-scd2',
            title: 'SQL Drill 16: Point-in-Time SCD Type 2 Attribution (As-Was vs. As-Is Revenue)',
            prompt: `Setup creates a Kimball star-schema slice with an **SCD Type 2** customer dimension (\`dim_customer_scd2\`, using half-open validity \`[effective_from, effective_to)\`) and a fact table (\`fct_orders_raw\`).

Write a PostgreSQL query that attributes every \`'delivered'\` order to the customer's **exact historical tier at \`order_date\` (as-was)** via a point-in-time range join (\`o.order_date >= d.effective_from AND o.order_date < d.effective_to\`), AND also checks each customer's **current tier** (\`is_current = TRUE\`) without causing any fan-out!

Return one row per **historical \`as_was_tier\`** with exact columns:
- \`as_was_tier\` (\`d.tier\`)
- \`delivered_orders\` (\`INT\`, count of delivered orders attributed to that historical tier)
- \`as_was_revenue\` (\`ROUND(SUM(o.net_revenue)::numeric, 2)\`)
- \`orders_by_upgraded_customers\` (\`INT\`, count of those delivered orders where the customer's \`current_tier\` differs from \`as_was_tier\`)

Order by \`as_was_revenue DESC, as_was_tier ASC\`.`,
            datasets: [],
            setup: `CREATE TABLE dim_customer_scd2 (
  customer_sk INT PRIMARY KEY,
  customer_id INT NOT NULL,
  tier TEXT NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NOT NULL,
  is_current BOOLEAN NOT NULL
);

INSERT INTO dim_customer_scd2 VALUES
  -- Customer 1: Bronze Jan-Feb, upgraded to Gold on Mar 1
  (1, 1, 'Bronze', '2026-01-01', '2026-03-01', FALSE),
  (2, 1, 'Gold',   '2026-03-01', '9999-12-31', TRUE),
  -- Customer 2: Silver Jan, upgraded to Gold on Feb 15
  (3, 2, 'Silver', '2026-01-01', '2026-02-15', FALSE),
  (4, 2, 'Gold',   '2026-02-15', '9999-12-31', TRUE),
  -- Customer 3: Always Bronze
  (5, 3, 'Bronze', '2026-01-01', '9999-12-31', TRUE);

CREATE TABLE fct_orders_raw (
  order_id INT PRIMARY KEY,
  customer_id INT NOT NULL,
  order_date DATE NOT NULL,
  status TEXT NOT NULL,
  net_revenue NUMERIC(10,2) NOT NULL
);

INSERT INTO fct_orders_raw VALUES
  (101, 1, '2026-01-20', 'delivered', 200.00), -- Cust 1 as-was Bronze, now Gold (upgraded!)
  (102, 1, '2026-03-01', 'delivered', 500.00), -- Cust 1 boundary date: Gold (half-open!)
  (103, 1, '2026-03-10', 'cancelled', 900.00), -- Excluded
  (104, 2, '2026-02-14', 'delivered', 300.00), -- Cust 2 as-was Silver, now Gold (upgraded!)
  (105, 2, '2026-02-15', 'delivered', 450.00), -- Cust 2 boundary date: Gold
  (106, 3, '2026-02-20', 'delivered', 150.00); -- Cust 3 as-was Bronze, still Bronze
`,
            starter: `-- Point-in-time SCD Type 2 attribution (as-was tier vs current tier, zero fan-out)
SELECT 1;
`,
            hints: [
              'Join `fct_orders_raw o` to `dim_customer_scd2 hist` using `o.customer_id = hist.customer_id AND o.order_date >= hist.effective_from AND o.order_date < hist.effective_to` (half-open interval handles boundary dates like `2026-03-01` cleanly with zero duplicate match!).',
              'Join a second alias `dim_customer_scd2 curr` on `o.customer_id = curr.customer_id AND curr.is_current = TRUE` so every order gets exactly 1 historical row and 1 current row.',
              'Filter `WHERE o.status = \'delivered\'`, group by `hist.tier`, and compute `COUNT(*)::int AS delivered_orders`, `ROUND(SUM(o.net_revenue)::numeric, 2) AS as_was_revenue`, and `COUNT(*) FILTER (WHERE curr.tier <> hist.tier)::int AS orders_by_upgraded_customers`.',
            ],
            solution: `SELECT
  hist.tier AS as_was_tier,
  COUNT(*)::int AS delivered_orders,
  ROUND(SUM(o.net_revenue)::numeric, 2) AS as_was_revenue,
  COUNT(*) FILTER (WHERE curr.tier <> hist.tier)::int AS orders_by_upgraded_customers
FROM fct_orders_raw o
JOIN dim_customer_scd2 hist
  ON hist.customer_id = o.customer_id
  AND o.order_date >= hist.effective_from
  AND o.order_date < hist.effective_to
JOIN dim_customer_scd2 curr
  ON curr.customer_id = o.customer_id
  AND curr.is_current = TRUE
WHERE o.status = 'delivered'
GROUP BY hist.tier
ORDER BY as_was_revenue DESC, as_was_tier ASC;`,
            solutionExplanation:
              'Half-open intervals `[effective_from, effective_to)` guarantee that boundary dates like `2026-03-01` and `2026-02-15` match strictly ONE historical version (zero fan-out!). Joining a second alias filtered by `curr.is_current = TRUE` cleanly unlocks simultaneous *as-was* and *as-is* tier comparisons — producing Gold ($950, 0 upgraded), Bronze ($350, 1 upgraded), and Silver ($300, 1 upgraded).',
            difficulty: 'advanced',
            tags: ['dimensional-modeling', 'scd-type-2', 'sql-joins'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Attributes delivered revenue accurately to historical as-was tiers and counts upgraded-customer orders',
                ordered: true,
                expected: `SELECT
  hist.tier AS as_was_tier,
  COUNT(*)::int AS delivered_orders,
  ROUND(SUM(o.net_revenue)::numeric, 2) AS as_was_revenue,
  COUNT(*) FILTER (WHERE curr.tier <> hist.tier)::int AS orders_by_upgraded_customers
FROM fct_orders_raw o
JOIN dim_customer_scd2 hist
  ON hist.customer_id = o.customer_id
  AND o.order_date >= hist.effective_from
  AND o.order_date < hist.effective_to
JOIN dim_customer_scd2 curr
  ON curr.customer_id = o.customer_id
  AND curr.is_current = TRUE
WHERE o.status = 'delivered'
GROUP BY hist.tier
ORDER BY as_was_revenue DESC, as_was_tier ASC;`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Drawing tables and columns on a whiteboard before explicitly stating the exact grain of each fact table.',
        'Joining a fact table to an SCD Type 2 dimension on natural key alone (`customer_id`) without surrogate key or point-in-time range bounds, silently multiplying revenue by the number of historical dimension versions.',
        'Using inclusive `BETWEEN effective_from AND effective_to` when consecutive versions share a boundary date, double-counting orders placed on the transition date.',
        'Summing semi-additive balances across time or averaging non-additive ratio/percentage columns.',
      ],
      troubleshooting: [
        {
          problem: 'An interviewer asks a curveball ("What if one order uses 3 promo codes?") and your star schema only has one `promo_sk` column.',
          fix: 'Introduce a **Bridge Table** (`bridge_order_promotions(promo_group_sk, promo_sk, weight)`) with weights summing to `1.0` so M:N promo attribution never double-counts order revenue, or explain the trade-off of storing `primary_promo_sk` on the fact + a separate promo-redemption fact table.',
        },
      ],
      references: [
        {
          title: 'Kimball Group — Dimensional Modeling Techniques',
          url: 'https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/',
          publisher: 'Kimball Group',
        },
        {
          title: 'PostgreSQL Documentation — Aggregate Expressions (FILTER)',
          url: 'https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-AGGREGATES',
          publisher: 'PostgreSQL Global Development Group',
        },
      ],
    },
  ],

  /* ================================================================ */
  /* MODULE 2 QUIZ (12 Mixed Questions)                               */
  /* ================================================================ */
  quiz: [
    {
      kind: 'mcq',
      id: 'p9-m2-quiz-q1',
      prompt:
        'In SQL logical execution order, why does `SELECT emp_id, ROW_NUMBER() OVER (ORDER BY salary DESC) AS rn FROM employees WHERE rn = 1` fail?',
      options: [
        '`ROW_NUMBER()` is not valid in PostgreSQL',
        '`WHERE` executes before `WINDOW` functions and `SELECT` aliases are evaluated',
        '`ORDER BY` cannot be used inside `OVER()`',
        'Aliases can never be integers',
      ],
      answer: 1,
      explanation:
        'Logical order runs FROM -> WHERE -> GROUP BY -> HAVING -> WINDOW -> SELECT -> ORDER BY. Filter window results in an outer query over a CTE.',
      tags: ['sql-window-functions'],
    },
    {
      kind: 'mcq',
      id: 'p9-m2-quiz-q2',
      prompt:
        'Joining `orders` directly to both `order_items` (average 3 items/order) and `payments` (2 split payments on an order) produces how many joined rows for that order?',
      options: ['2 rows', '3 rows', '5 rows', '6 rows (3 × 2 Cartesian fan-out)'],
      answer: 3,
      explanation:
        'Joining two 1-to-many tables on the same parent key multiplies their cardinalities (`3 * 2 = 6`), inflating both item and payment sums unless pre-aggregated in separate CTEs.',
      tags: ['sql-fanout'],
    },
    {
      kind: 'truefalse',
      id: 'p9-m2-quiz-q3',
      prompt:
        'Using `NOT EXISTS` for an anti-join is safer than `NOT IN (subquery)` when the subquery column can contain `NULL` values.',
      answer: true,
      explanation:
        'True. `NOT IN` returns zero rows whenever a single `NULL` appears in the subquery result set due to SQL three-valued logic.',
      tags: ['sql-anti-join'],
    },
    {
      kind: 'fill',
      id: 'p9-m2-quiz-q4',
      prompt:
        'To compute a strict 7-row rolling average without lumping duplicate dates together, specify `ROWS BETWEEN ___ PRECEDING AND CURRENT ROW`.',
      answers: [['6']],
      explanation:
        '6 preceding rows plus the current row equals 7 rows inclusive.',
      tags: ['sql-running-totals', 'sql-window-functions'],
    },
    {
      kind: 'mcq',
      id: 'p9-m2-quiz-q5',
      prompt:
        'What is the time and extra heap memory complexity of finding the top `K` frequent keys among `U` unique keys using a size-`K` min-heap (`heapq`)?',
      options: [
        '$O(U^2)$ time, $O(1)$ memory',
        '$O(U \\log K)$ time, $O(K)$ heap memory',
        '$O(K \\log U)$ time, $O(U^2)$ memory',
        '$O(1)$ time, $O(U)$ memory',
      ],
      answer: 1,
      explanation:
        'Each of the `U` candidates performs at most one $O(\\log K)$ push/replace on a heap capped at size `K`.',
      tags: ['python-heapq'],
    },
    {
      kind: 'mcq',
      id: 'p9-m2-quiz-q6',
      prompt:
        'Why do columnar formats like Parquet and DuckDB outperform row-oriented PostgreSQL by 10x–100x on `SELECT AVG(amount) FROM orders` across 100M rows?',
      options: [
        'Columnar engines skip ACID completely',
        'Columnar storage reads only the `amount` column bytes (I/O pruning), compresses homogeneous values tightly (RLE/dictionary), and runs SIMD vectorized CPU loops',
        'PostgreSQL stores numbers as JSON strings',
        'Parquet keeps the entire table inside L1 CPU cache',
      ],
      answer: 1,
      explanation:
        'Row stores must load full 8 KB pages containing every column, whereas columnar formats prune unneeded columns, compress tightly, and process contiguous value arrays with SIMD instructions.',
      tags: ['systems-internals-storage'],
    },
    {
      kind: 'truefalse',
      id: 'p9-m2-quiz-q7',
      prompt:
        'Apache Kafka 4.0 requires an external Apache ZooKeeper ensemble to manage controller elections and topic partition metadata.',
      answer: false,
      explanation:
        'False. Apache Kafka 4.0 completely removed ZooKeeper in favor of KRaft (Kafka Raft metadata mode), storing cluster metadata in an internal replicated Raft log.',
      tags: ['systems-internals-kafka'],
    },
    {
      kind: 'mcq',
      id: 'p9-m2-quiz-q8',
      prompt:
        'A critical pipeline fails at 3 AM. You see a `DuplicateKeyError` in logs on a non-idempotent append job. What should you do FIRST?',
      options: [
        'Immediately click Rerun 3 times to see if it clears',
        'Do NOT blindly rerun; inspect what partially committed, assess downstream blast radius, pause Gold publish, notify stakeholders if SLA is at risk, and remediate cleanly',
        'Drop the production Gold table and recreate it from scratch without a backup',
        'Disable the primary key constraint so inserts succeed',
      ],
      answer: 1,
      explanation:
        'Rerunning a non-idempotent failing job worsens corruption. Read the error, contain downstream impact, communicate, and restore idempotently.',
      tags: ['scenario-3am-failure'],
    },
    {
      kind: 'mcq',
      id: 'p9-m2-quiz-q9',
      prompt:
        'Which Python type should you use when reconciling financial totals between an OLTP export and a data warehouse to avoid `0.1 + 0.2 != 0.3` bugs?',
      options: [
        '`float`',
        '`decimal.Decimal` constructed from strings',
        '`complex`',
        '`bytes`',
      ],
      answer: 1,
      explanation:
        '`decimal.Decimal("0.10")` represents exact base-10 currency without binary floating-point rounding drift.',
      tags: ['python-decimal', 'financial-ledger'],
    },
    {
      kind: 'fill',
      id: 'p9-m2-quiz-q10',
      prompt:
        'To clickstream-sessionize events in SQL using a 30-minute inactivity gap, first compare each timestamp to the previous one with ___ and then take a running `SUM()` of the new-session flag.',
      answers: [['lag', 'lag()']],
      explanation:
        '`LAG(event_ts) OVER (PARTITION BY user_id ORDER BY event_ts)` reveals the elapsed gap since the user\'s previous event so gaps > 1800s increment the session counter.',
      tags: ['sql-sessionization', 'sql-window-functions'],
    },
    {
      kind: 'mcq',
      id: 'p9-m2-quiz-q11',
      prompt:
        'An upstream service unexpectedly nests the `address` field from a flat string into a JSON object, causing your ingestion script to catch `KeyError` and silently drop 100% of European orders. What is the strongest permanent fix?',
      options: [
        'Ask engineers to remember to email you before deploying',
        'Enforce strict Pydantic/Soda schema contracts + Schema Registry compatibility checks that route unexpected payloads to a DLQ and fire immediate alerts instead of silent drops',
        'Wrap the entire ETL pipeline in `except Exception: pass`',
        'Remove the `address` column permanently',
      ],
      answer: 1,
      explanation:
        'Silent data loss is the worst failure mode in data engineering. Automated schema contracts + DLQ routing + paging alerts surface breaking changes immediately without losing raw payloads.',
      tags: ['scenario-schema-drift', 'dlq'],
    },
    {
      kind: 'truefalse',
      id: 'p9-m2-quiz-q12',
      prompt:
        'In Python, `payload.get("address", {}).get("country")` will raise `AttributeError` if the JSON payload explicitly contains `"address": null`.',
      answer: true,
      explanation:
        'True! Because `"address"` exists as a key with value `None`, `.get("address", {})` returns `None`, not `{}`. Use `(payload.get("address") or {}).get("country")`.',
      tags: ['python-json', 'python-dicts'],
    },
  ],

  /* ================================================================ */
  /* MODULE 2 ASSIGNMENT                                              */
  /* ================================================================ */
  assignment: {
    title: '30-Minute Timed Technical Screen & Automated Pipeline Triage Engine',
    md: `### Part 1: Timed Interview Simulation
Set a strict 30-minute timer and practice aloud (explaining your approach before coding):
1. Re-solve **one SQL drill** from Lesson 2 (Gaps & Islands or Sessionization) from a blank editor in under 12 minutes.
2. Re-solve **one Python drill** from Lesson 4–5 (K-Way Merge or Streaming CSV Generator) in under 12 minutes.
3. Spend 6 minutes answering aloud: *"Our warehouse bill spiked 4x last night and Finance says yesterday's orders are duplicated — walk me through your first 30 minutes."*

### Part 2: Automated Production Incident Triage Detector (Graded Below)
Build \`triage_pipeline_runs(filepath)\` in Python to scan a JSONL pipeline telemetry log (\`data/pipeline_runs.jsonl\`) and automatically classify the four core production anomalies: **late SLA breaches**, **duplicate key violations**, **schema drift**, and **warehouse cost spikes**.`,
    exercise: {
      id: 'p9-assign-m2-pipeline-triage',
      title: 'Automated Production Telemetry Incident Triage',
      prompt: `A virtual telemetry file \`data/pipeline_runs.jsonl\` logs daily pipeline executions with fields:
\`{"run_id": str, "pipeline": str, "delay_minutes": int, "sla_minutes": int, "duplicate_keys": int, "schema_mismatch": bool, "cost_usd": float, "baseline_cost_usd": float}\`

Write \`triage_pipeline_runs(filepath)\` returning a dict:
- \`"late_sla"\`: sorted list of \`run_id\`s where \`delay_minutes > sla_minutes\`
- \`"duplicate_rows"\`: sorted list of \`run_id\`s where \`duplicate_keys > 0\`
- \`"schema_drift"\`: sorted list of \`run_id\`s where \`schema_mismatch is True\`
- \`"cost_spike"\`: sorted list of \`run_id\`s where \`cost_usd >= 2.0 * baseline_cost_usd\` (and \`baseline_cost_usd > 0\`)
- \`"critical_runs"\`: sorted list of \`run_id\`s triggering **2 or more** distinct incident categories above`,
      files: {
        'data/pipeline_runs.jsonl': `{"run_id": "R1", "pipeline": "orders_gold", "delay_minutes": 10, "sla_minutes": 30, "duplicate_keys": 0, "schema_mismatch": false, "cost_usd": 12.0, "baseline_cost_usd": 10.0}
{"run_id": "R2", "pipeline": "orders_gold", "delay_minutes": 45, "sla_minutes": 30, "duplicate_keys": 120, "schema_mismatch": false, "cost_usd": 15.0, "baseline_cost_usd": 10.0}
{"run_id": "R3", "pipeline": "clicks_silver", "delay_minutes": 5, "sla_minutes": 15, "duplicate_keys": 0, "schema_mismatch": true, "cost_usd": 42.0, "baseline_cost_usd": 20.0}
{"run_id": "R4", "pipeline": "finance_ledger", "delay_minutes": 30, "sla_minutes": 30, "duplicate_keys": 0, "schema_mismatch": false, "cost_usd": 85.0, "baseline_cost_usd": 20.0}
{"run_id": "R5", "pipeline": "orders_bronze", "delay_minutes": 90, "sla_minutes": 15, "duplicate_keys": 5, "schema_mismatch": true, "cost_usd": 10.0, "baseline_cost_usd": 10.0}
`,
      },
      starter: `import json

def triage_pipeline_runs(filepath: str) -> dict:
    # TODO: stream telemetry JSONL and classify all 4 incident types plus critical multi-incident runs
    return {
        "late_sla": [],
        "duplicate_rows": [],
        "schema_drift": [],
        "cost_spike": [],
        "critical_runs": [],
    }
`,
      hints: [
        'Stream `filepath` line-by-line with `json.loads(line)` and check each of the 4 conditions per run, counting how many flags fired (`hits`).',
        'Notice boundary conditions: `delay_minutes > sla_minutes` (so 30 vs 30 is NOT late!), `cost_usd >= 2.0 * baseline_cost_usd` (so 42 vs 20 IS a spike!).',
        'If `hits >= 2`, append `run_id` to `critical_runs`. Sort all five result lists before returning.',
      ],
      solution: `import json

def triage_pipeline_runs(filepath: str) -> dict:
    late_sla: list[str] = []
    duplicate_rows: list[str] = []
    schema_drift: list[str] = []
    cost_spike: list[str] = []
    critical_runs: list[str] = []

    with open(filepath, "r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            r = json.loads(line)
            rid = r["run_id"]
            hits = 0

            if r["delay_minutes"] > r["sla_minutes"]:
                late_sla.append(rid)
                hits += 1
            if r["duplicate_keys"] > 0:
                duplicate_rows.append(rid)
                hits += 1
            if r["schema_mismatch"] is True:
                schema_drift.append(rid)
                hits += 1
            if r["baseline_cost_usd"] > 0 and r["cost_usd"] >= 2.0 * r["baseline_cost_usd"]:
                cost_spike.append(rid)
                hits += 1

            if hits >= 2:
                critical_runs.append(rid)

    return {
        "late_sla": sorted(late_sla),
        "duplicate_rows": sorted(duplicate_rows),
        "schema_drift": sorted(schema_drift),
        "cost_spike": sorted(cost_spike),
        "critical_runs": sorted(critical_runs),
    }
`,
      solutionExplanation:
        'Evaluating each observability pillar independently per run makes it trivial to classify single incidents versus compound emergencies (`critical_runs`, such as schema drift triggering a simultaneous cost spike or late SLA plus duplicates).',
      difficulty: 'beginner',
      tags: ['scenario-3am-failure', 'scenario-cost-spike', 'scenario-schema-drift', 'python-json'],
      kind: 'python',
      tests: [
        {
          name: 'Classifies all four anomaly categories and compound critical runs',
          code: `res = triage_pipeline_runs("data/pipeline_runs.jsonl")
assert res["late_sla"] == ["R2", "R5"], f"Got {res['late_sla']}"
assert res["duplicate_rows"] == ["R2", "R5"], f"Got {res['duplicate_rows']}"
assert res["schema_drift"] == ["R3", "R5"], f"Got {res['schema_drift']}"
assert res["cost_spike"] == ["R3", "R4"], f"Got {res['cost_spike']}"
assert res["critical_runs"] == ["R2", "R3", "R5"], f"Got {res['critical_runs']}"`,
        },
      ],
    },
  },
};
