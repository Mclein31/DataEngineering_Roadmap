import type { Module } from '../../types';
import { md } from './md';

const NET_LINE = 'oi.quantity * oi.unit_price * (1 - oi.discount)';

/** Raw webhook payloads from a (fictional) storefront API, used by the JSONB exercises. */
const RAW_SHOP_ORDERS = `CREATE TABLE raw_shop_orders (
  id          int PRIMARY KEY,
  received_at timestamptz NOT NULL,
  payload     jsonb NOT NULL
);
INSERT INTO raw_shop_orders VALUES
 (1, '2025-03-01 09:12+00', '{"order_ref":"SH-1001","currency":"EUR","total":"59.90","customer":{"email":"ana@example.com","country":"PT"},"line_items":[{"sku":"EL-1003","qty":1,"price":"39.90"},{"sku":"BK-2001","qty":2,"price":"10.00"}],"tags":["gift"]}'),
 (2, '2025-03-01 10:40+00', '{"order_ref":"SH-1002","currency":"USD","total":"19.99","customer":{"email":"ben@example.com","country":"US"},"line_items":[{"sku":"TY-5002","qty":1,"price":"19.99"}],"tags":[]}'),
 (3, '2025-03-01 11:05+00', '{"order_ref":"SH-1003","currency":"EUR","total":120.5,"customer":{"email":"chloe@example.fr","country":"FR"},"line_items":[{"sku":"EL-1003","qty":2,"price":"39.90"},{"sku":"HK-3004","qty":1,"price":"40.70"}],"tags":["vip","gift"]}'),
 (4, '2025-03-01 12:30+00', '{"order_ref":"SH-1004","currency":"EUR","total":"15.00","customer":{"country":"DE"},"line_items":[{"sku":"BK-2001","qty":1,"price":"15.00"}]}'),
 (5, '2025-03-01 13:02+00', '{"order_ref":"SH-TEST-1","currency":"EUR","total":"1.00","test":true,"customer":{"email":"qa@shop.example","country":"NL"},"line_items":[{"sku":"EL-1003","qty":50,"price":"0.02"}]}'),
 (6, '2025-03-01 14:47+00', '{"order_ref":"SH-1005","currency":"EUR","total":"79.80","customer":{"email":"dev@example.nl","country":"NL"},"line_items":[{"sku":"EL-1003","qty":2,"price":"39.90"}],"tags":["vip"]}'),
 (7, '2025-03-01 15:15+00', '{"order_ref":"SH-1006","currency":"GBP","total":"42.00","customer":{"email":"eve@example.co.uk","country":"GB"},"line_items":[{"sku":"HK-3004","qty":1,"price":"42.00"}],"tags":[]}'),
 (8, '2025-03-01 16:20+00', '{"order_ref":"SH-1007","currency":"EUR","total":"30.00","test":false,"customer":{"email":null,"country":"ES"},"line_items":[{"sku":"BK-2001","qty":3,"price":"10.00"}]}');`;

const m4: Module = {
  id: 'p3-m4-advanced-querying',
  title: 'Advanced Querying: Subqueries, CTEs, Window Functions & JSONB',
  summary:
    'Answer multi-step questions with subqueries and CTEs, walk hierarchies with recursive CTEs, compute rankings, running totals and period-over-period changes with window functions, apply the classic window patterns (top-N per group, dedup, gaps-and-islands, sessionization) and query semi-structured JSONB.',
  objectives: [
    'Choose between a scalar, correlated, derived-table and LATERAL subquery for a question',
    'Structure a multi-step query as a readable pipeline of CTEs',
    'Traverse hierarchies and generate series with recursive CTEs, safely',
    'Use window functions for ranking, running totals, LAG/LEAD and moving windows with explicit frames',
    'Apply top-N per group, deduplication, gaps-and-islands and sessionization patterns',
    'Extract, unnest and filter JSONB documents and decide when JSON belongs in columns instead',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p3-subqueries-ctes',
      title: 'Subqueries, correlated subqueries, LATERAL and CTEs',
      summary: 'Nest one question inside another, and turn long queries into readable step-by-step pipelines with WITH.',
      minutes: 75,
      objectives: [
        'Use scalar, list (IN / EXISTS) and table subqueries in the right clause',
        'Explain what makes a subquery correlated and how PostgreSQL evaluates it',
        'Use LATERAL to run a "per-row" query such as "latest 3 per warehouse"',
        'Write multi-step queries as CTE pipelines and know when CTEs are materialised',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why subqueries exist

Many business questions are really **two questions in a trench coat**:

- "Which products cost **more than the average** product?" — first compute the average, then filter by it.
- "Which customers placed **their first order** in 2025?" — first find each customer's first order, then filter and count.
- "Show each warehouse's **three most recent** stock movements" — for every warehouse, run a small "latest 3" query.

You could run the first query, copy the number into the second one by hand, and move on — until the data changes tomorrow and your hard-coded 62.90 is wrong. A **subquery** is a query nested inside another query, so the whole question is answered from current data in one statement. A **CTE** (common table expression, the \`WITH\` clause) is the same idea with a name, so a five-step question reads as five named steps instead of one unreadable block.

## Four kinds of subquery, by what they return

| Kind | Returns | Typical place | Example |
|---|---|---|---|
| **Scalar** | exactly one row, one column | SELECT list, WHERE | \`(SELECT avg(unit_price) FROM products)\` |
| **List / set** | one column, many rows | \`IN\`, \`= ANY\`, \`EXISTS\` | \`customer_id IN (SELECT customer_id FROM orders)\` |
| **Table (derived table)** | rows and columns | FROM | \`FROM (SELECT … GROUP BY …) AS t\` |
| **LATERAL** | rows per outer row | FROM, after another table | \`CROSS JOIN LATERAL (SELECT … WHERE x = outer.x LIMIT 3)\` |

You already used set subqueries for semi- and anti-joins in Module 3 (\`EXISTS\`, \`NOT EXISTS\`, and the \`NOT IN\` NULL trap). This lesson completes the picture.

## Scalar subqueries

A scalar subquery is evaluated and its single value is used like a constant:

\`\`\`sql
SELECT name, unit_price,
       unit_price - (SELECT avg(unit_price) FROM products) AS diff_from_avg
FROM products
WHERE unit_price > (SELECT avg(unit_price) FROM products);
\`\`\`

Two rules:

1. It must return **at most one row**. If it returns two, PostgreSQL raises *"more than one row returned by a subquery used as an expression"* — at run time, so a query that worked yesterday can break when the data changes. Guarantee one row with an aggregate (\`max\`, \`avg\`) or a unique key.
2. If it returns **zero rows**, the value is **NULL** — and comparisons with NULL are UNKNOWN (Module 2), so a \`WHERE x > (empty subquery)\` silently returns nothing.

Why can't you just write \`WHERE unit_price > avg(unit_price)\`? Remember the logical order of evaluation: \`WHERE\` runs **before** aggregation, row by row, when no average exists yet. PostgreSQL rejects it with *"aggregate functions are not allowed in WHERE"*. The subquery computes the aggregate separately, first.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-scalar-above-avg',
            title: 'Products above the average price',
            prompt: md`Merchandising wants every product priced **above the average price of all products**. Return **name** and **unit_price**.

The starter is a very common first attempt. Run it, read the error, and fix it with a scalar subquery.`,
            starter: `SELECT name, unit_price
FROM products
WHERE unit_price > avg(unit_price);`,
            hints: [
              'WHERE is evaluated row by row before any aggregate exists, so avg() cannot appear there.',
              'Compute the average in its own query: (SELECT avg(unit_price) FROM products).',
              'WHERE unit_price > (SELECT avg(unit_price) FROM products)',
            ],
            solution: `SELECT name, unit_price
FROM products
WHERE unit_price > (SELECT avg(unit_price) FROM products);`,
            solutionExplanation: md`The scalar subquery runs once, returns one number (about 62.90 in this dataset), and the outer \`WHERE\` compares each row against it. Because the subquery is **uncorrelated** (it does not mention the outer row), PostgreSQL evaluates it a single time — the plan shows it as an *InitPlan*. If prices change tomorrow, the query still answers correctly, which a hard-coded \`> 62.90\` would not.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Products priced above the overall average',
                expected: 'WITH a AS (SELECT avg(unit_price) AS v FROM products) SELECT p.name, p.unit_price FROM products p, a WHERE p.unit_price > a.v',
              },
            ],
            tags: ['sql-subqueries'],
          },
        },
        {
          type: 'text',
          md: md`
## Correlated subqueries: a question per row

A subquery is **correlated** when it refers to a column of the outer query. "Products priced above the average **of their own category**" needs a different average for each product:

\`\`\`sql
SELECT p.name, p.category, p.unit_price
FROM products p
WHERE p.unit_price > (
  SELECT avg(p2.unit_price)
  FROM products p2
  WHERE p2.category = p.category      -- ← refers to the outer row: correlated
);
\`\`\`

**Conceptually** the inner query runs once per outer row, with \`p.category\` replaced by that row's value. In practice the planner is smarter: \`EXISTS\` / \`NOT EXISTS\` / \`IN\` subqueries are usually rewritten into semi- and anti-joins (Module 3), and repeated values can be cached. But a correlated scalar subquery in the SELECT list over a big table can still mean "run this query a million times" — in that case rewrite it as a **join to a pre-aggregated derived table**:

\`\`\`sql
SELECT p.name, p.category, p.unit_price
FROM products p
JOIN (
  SELECT category, avg(unit_price) AS avg_price
  FROM products
  GROUP BY category
) AS cat ON cat.category = p.category        -- derived table needs an alias
WHERE p.unit_price > cat.avg_price;
\`\`\`

…or, as you'll see in Lesson 3, with a window function: \`avg(unit_price) OVER (PARTITION BY category)\`. All three return the same rows; pick the one that is clearest, then check the plan if it's slow.

Notice an edge case: one product has a **NULL category**. \`p2.category = p.category\` is UNKNOWN for it, so its "category average" is NULL and the product is never returned. That is usually right ("no category, no comparison"), but it is a decision — make it consciously.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-scalar-multirow',
              prompt:
                '`SELECT order_id, (SELECT amount FROM payments p WHERE p.order_id = o.order_id) AS paid FROM orders o;` worked last month. Today it fails. What is the most likely reason?',
              options: [
                'An order now has two payments (e.g. a split payment or a refund), so the scalar subquery returned more than one row',
                'An order has no payment, so the subquery returned zero rows',
                'Correlated subqueries are not allowed in the SELECT list',
                'The payments table grew too large for a subquery',
              ],
              answer: 0,
              explanation:
                'A scalar subquery must return at most one row; when it returns two, PostgreSQL raises "more than one row returned by a subquery used as an expression". Zero rows is fine — it yields NULL. Correlated subqueries are allowed in SELECT, and table size does not cause an error. Fix it with an aggregate: (SELECT sum(amount) …).',
              tags: ['sql-subqueries'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-correlated-def',
              prompt: '`SELECT * FROM orders WHERE customer_id IN (SELECT customer_id FROM customers WHERE country = \'France\')` contains a correlated subquery.',
              answer: false,
              explanation:
                'The subquery never mentions a column of the outer query (orders), so it is uncorrelated: it can be evaluated once. A subquery becomes correlated only when it references the outer row, e.g. `WHERE c.customer_id = o.customer_id`.',
              tags: ['sql-subqueries'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-correlated-category-avg',
            title: 'Expensive for its category',
            prompt: md`Pricing analysts don't care that a TV costs more than a paperback — they want products priced **above the average of their own category**. Return **name**, **category** and **unit_price**.

The starter compares every product with the *overall* average. Make the subquery correlated.`,
            starter: `SELECT p.name, p.category, p.unit_price
FROM products p
WHERE p.unit_price > (SELECT avg(unit_price) FROM products);`,
            hints: [
              'The inner query must only average products of the same category as the outer row.',
              'Give the inner products table its own alias (p2) so you can tell the two apart.',
              'WHERE p.unit_price > (SELECT avg(p2.unit_price) FROM products p2 WHERE p2.category = p.category)',
            ],
            solution: `SELECT p.name, p.category, p.unit_price
FROM products p
WHERE p.unit_price > (
  SELECT avg(p2.unit_price)
  FROM products p2
  WHERE p2.category = p.category
);`,
            solutionExplanation: md`The condition \`p2.category = p.category\` ties the inner query to the current outer row, so each product is compared with its own category's average. The product with a NULL category is never returned: its inner average is computed over zero rows (NULL = NULL is UNKNOWN), and \`price > NULL\` is UNKNOWN. A join to a grouped derived table or \`avg(...) OVER (PARTITION BY category)\` gives the same answer.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Products above their category average',
                expected:
                  'SELECT name, category, unit_price FROM (SELECT p.*, avg(unit_price) OVER (PARTITION BY category) AS a FROM products p WHERE category IS NOT NULL) x WHERE unit_price > a',
              },
            ],
            tags: ['sql-subqueries', 'sql-correlated-subqueries'],
          },
        },
        {
          type: 'text',
          md: md`
## CTEs: name your steps

A **common table expression** gives a subquery a name with \`WITH\`, before the main query:

\`\`\`sql
WITH first_orders AS (                       -- step 1: one row per customer
  SELECT customer_id, min(order_ts) AS first_order_ts
  FROM orders
  GROUP BY customer_id
),
cohorts AS (                                 -- step 2: label each customer's cohort
  SELECT customer_id,
         date_trunc('month', first_order_ts)::date AS cohort_month
  FROM first_orders
)
SELECT cohort_month, count(*) AS new_customers   -- step 3: the answer
FROM cohorts
GROUP BY cohort_month
ORDER BY cohort_month;
\`\`\`

\`\`\`mermaid
flowchart LR
  O[(orders)] --> F["first_orders<br/>1 row per customer"]
  F --> C["cohorts<br/>customer → cohort month"]
  C --> R["final SELECT<br/>new customers per month"]
\`\`\`

Why data teams love CTEs:

- **Readability.** The query reads top to bottom like a recipe; each step has a name that says what it holds. dbt's style guide builds every model this way: *import* CTEs (\`orders AS (SELECT * FROM …)\`), *logical* CTEs, and a *final* CTE.
- **Debuggability.** To check step 2, change the final line to \`SELECT * FROM cohorts LIMIT 20\`.
- **Reuse within the query.** A CTE can be referenced several times, e.g. joined to itself.
- **Grain control.** Each CTE has a clear grain ("one row per customer"), which is exactly what prevents the fan-out bugs from Module 3.

### Are CTEs slower? Materialisation in PostgreSQL

Since PostgreSQL 12, a CTE that is referenced **once** and has no side effects is **inlined** — optimised exactly as if you had written a subquery. A CTE referenced **twice or more** is computed once and stored (*materialised*). You can override this:

\`\`\`sql
WITH big AS MATERIALIZED (…)       -- compute once, use as an optimisation fence
WITH big AS NOT MATERIALIZED (…)   -- inline even if referenced twice
\`\`\`

So in modern PostgreSQL, write CTEs for clarity first; reach for these keywords only when \`EXPLAIN\` (Module 6) shows a problem. (Old blog posts that say "CTEs are always an optimisation fence" describe PostgreSQL 11 and earlier.)

### Data-modifying CTEs

A CTE can also contain \`INSERT\`, \`UPDATE\` or \`DELETE … RETURNING\`. A classic use is an atomic "move" in one statement:

\`\`\`sql
WITH moved AS (
  DELETE FROM orders_staging WHERE loaded = true
  RETURNING *
)
INSERT INTO orders_archive SELECT * FROM moved;
\`\`\`

You'll practise \`RETURNING\` in Module 5.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-cte-cohorts',
            title: 'New customers per month (cohorts)',
            prompt: md`Growth wants to know how many **new** customers the shop acquired each month of **2025**. A customer is "new" in the month of their **first ever order** (any status). Return **cohort_month** (a \`date\`, the first day of the month) and **new_customers**, ordered by cohort_month.

The starter, written by a colleague, counts *active* customers per month instead — a returning customer is counted again every month they buy. Rewrite it with a CTE.`,
            starter: `SELECT date_trunc('month', order_ts)::date AS cohort_month,
       count(DISTINCT customer_id)        AS new_customers
FROM orders
WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01'
GROUP BY 1
ORDER BY 1;`,
            hints: [
              'First reduce orders to one row per customer holding their first order timestamp: min(order_ts) … GROUP BY customer_id.',
              'Put that in WITH first_orders AS (...). Filter on first_order_ts being in 2025 — not on order_ts.',
              "WITH first_orders AS (SELECT customer_id, min(order_ts) AS first_order_ts FROM orders GROUP BY customer_id) SELECT date_trunc('month', first_order_ts)::date AS cohort_month, count(*) AS new_customers FROM first_orders WHERE first_order_ts >= '2025-01-01' AND first_order_ts < '2026-01-01' GROUP BY 1 ORDER BY 1;",
            ],
            solution: `WITH first_orders AS (
  SELECT customer_id, min(order_ts) AS first_order_ts
  FROM orders
  GROUP BY customer_id
)
SELECT date_trunc('month', first_order_ts)::date AS cohort_month,
       count(*)                                   AS new_customers
FROM first_orders
WHERE first_order_ts >= '2025-01-01'
  AND first_order_ts <  '2026-01-01'
GROUP BY 1
ORDER BY 1;`,
            solutionExplanation: md`The CTE changes the grain from *one row per order* to *one row per customer*, so every customer is counted exactly once, in the month of their first order. The year filter must be applied **after** finding the first order: filtering orders to 2025 first would make a 2024 customer's first 2025 order look like a first-ever order. Cohort tables like this are the starting point for retention analysis.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'New customers per 2025 month',
                expected:
                  "SELECT date_trunc('month', f)::date, count(*) FROM (SELECT min(order_ts) AS f FROM orders GROUP BY customer_id) x WHERE f >= '2025-01-01' AND f < '2026-01-01' GROUP BY 1 ORDER BY 1",
                ordered: true,
              },
            ],
            tags: ['sql-ctes', 'sql-aggregation'],
          },
        },
        {
          type: 'text',
          md: md`
## LATERAL: "for each row, run this query"

A normal derived table in \`FROM\` cannot see the other tables of the same \`FROM\` clause. Adding **\`LATERAL\`** lets it reference columns of the tables listed before it — so the subquery runs (conceptually) once per outer row, and may return **several** rows and columns. That's what you need for "the latest 3 movements per warehouse":

\`\`\`sql
SELECT w.code, m.movement_id, m.moved_at
FROM warehouses w
CROSS JOIN LATERAL (
  SELECT movement_id, moved_at
  FROM stock_movements sm
  WHERE sm.warehouse_id = w.warehouse_id     -- refers to the outer row
  ORDER BY sm.moved_at DESC, sm.movement_id DESC
  LIMIT 3
) AS m;
\`\`\`

- \`CROSS JOIN LATERAL\` drops outer rows for which the subquery returns nothing (like an inner join).
- \`LEFT JOIN LATERAL (…) ON true\` keeps them, NULL-extended (like a left join).
- Set-returning functions in \`FROM\` are implicitly lateral: \`FROM orders o, jsonb_array_elements(o.payload->'items')\` — you'll use that in Lesson 5.

LATERAL with an index on \`(warehouse_id, moved_at)\` is often the fastest way to get "top N per group" when there are few groups and many rows per group, because each subquery reads only N index entries. The window-function version (Lesson 4) reads everything and then filters — simpler, and better when you need most rows anyway.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-lateral-latest-movements',
            title: 'Latest three movements per warehouse',
            prompt: md`The operations dashboard shows, for **every warehouse**, its **three most recent** stock movements. Return **code**, **movement_id**, **moved_at**, **movement_type** and **quantity**. If two movements share a timestamp, the higher movement_id counts as more recent.

The starter returns the three most recent movements of the whole company, not per warehouse.`,
            starter: `SELECT w.code, m.movement_id, m.moved_at, m.movement_type, m.quantity
FROM warehouses w
JOIN stock_movements m ON m.warehouse_id = w.warehouse_id
ORDER BY m.moved_at DESC
LIMIT 3;`,
            hints: [
              'The LIMIT must apply inside each warehouse, not to the final result.',
              'Move the ORDER BY … LIMIT 3 into a subquery that filters on the outer warehouse, and join it with CROSS JOIN LATERAL.',
              'FROM warehouses w CROSS JOIN LATERAL (SELECT movement_id, moved_at, movement_type, quantity FROM stock_movements sm WHERE sm.warehouse_id = w.warehouse_id ORDER BY sm.moved_at DESC, sm.movement_id DESC LIMIT 3) m',
            ],
            solution: `SELECT w.code, m.movement_id, m.moved_at, m.movement_type, m.quantity
FROM warehouses w
CROSS JOIN LATERAL (
  SELECT movement_id, moved_at, movement_type, quantity
  FROM stock_movements sm
  WHERE sm.warehouse_id = w.warehouse_id
  ORDER BY sm.moved_at DESC, sm.movement_id DESC
  LIMIT 3
) AS m;`,
            solutionExplanation: md`The lateral subquery is evaluated per warehouse, and its \`ORDER BY … LIMIT 3\` picks that warehouse's newest three movements. The tie-breaker \`movement_id DESC\` makes the result deterministic — without it, two movements with the same timestamp could swap places between runs, and a dashboard would "flicker".`,
            difficulty: 'advanced',
            datasets: ['inventory'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Three newest movements for each warehouse',
                expected:
                  'SELECT code, movement_id, moved_at, movement_type, quantity FROM (SELECT w.code, m.*, row_number() OVER (PARTITION BY m.warehouse_id ORDER BY m.moved_at DESC, m.movement_id DESC) AS rn FROM stock_movements m JOIN warehouses w ON w.warehouse_id = m.warehouse_id) x WHERE rn <= 3',
              },
            ],
            tags: ['sql-lateral', 'sql-subqueries'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-cte-inline',
              prompt: 'In PostgreSQL 12 or later, what happens to a side-effect-free CTE that is referenced exactly once in the main query?',
              options: [
                'It is inlined and optimised together with the main query, like a subquery',
                'It is always computed first and stored in a temporary table',
                'It is cached across queries in shared buffers',
                'It is rejected unless you add MATERIALIZED',
              ],
              answer: 0,
              explanation:
                'Since PostgreSQL 12, single-reference CTEs without side effects are inlined, so filters from the outer query can be pushed into them. CTEs referenced more than once are materialised (computed once per query). Nothing is cached across queries, and MATERIALIZED is optional.',
              tags: ['sql-ctes'],
            },
            {
              kind: 'fill',
              id: 'p3-q-lateral-keyword',
              prompt: 'A subquery in FROM can reference columns of tables listed earlier in the same FROM clause only if it is marked ___.',
              answers: [['LATERAL']],
              explanation:
                'LATERAL lets the derived table see the current row of the preceding FROM items, which makes "top-N per row" subqueries possible. Set-returning functions in FROM are lateral automatically.',
              tags: ['sql-lateral'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'CTE soup',
          md: md`CTEs make long queries readable — up to a point. A 400-line query with 25 CTEs is a pipeline pretending to be a query: nobody can test step 14 on its own. When a CTE is reused by other queries, promote it to a **view** (Module 5) or, in an analytics team, a **dbt model** with its own tests. Rule of thumb: if you'd want to unit-test a step, it deserves its own object.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

On an e-commerce data team, subqueries and CTEs show up everywhere:

- **Cohort and retention reports** (first order per customer → cohort month → activity per later month) are CTE pipelines; the same shape is how dbt models are written.
- **Data-quality checks** are often a CTE that computes a metric and a final \`SELECT\` that returns rows only when something is wrong — e.g. orders whose payments don't add up. A scheduler alerts when the query returns any rows.
- **"Latest N per entity"** (latest 3 tickets per customer for the support sidebar, latest price per product) uses LATERAL in OLTP apps with good indexes, and window functions in batch pipelines.
- **Archiving and backfills** use data-modifying CTEs (\`DELETE … RETURNING\` into \`INSERT\`) so rows can't be lost between two statements.

The guiding principle: **one CTE = one clearly stated grain and purpose.** If you can't name a step, you don't yet understand it.
`,
        },
      ],
      commonMistakes: [
        'Putting an aggregate directly in WHERE (`WHERE price > avg(price)`) instead of computing it in a subquery or HAVING.',
        'Writing a scalar subquery that can return more than one row — it works until the data changes, then fails at run time.',
        'Forgetting that a scalar subquery over zero rows yields NULL, which silently filters everything out.',
        'Filtering before finding "the first" of something (e.g. restricting orders to 2025 before computing each customer\'s first order).',
        'Using LIMIT outside a LATERAL subquery when the limit was meant per group.',
        'Believing every CTE is an optimisation fence — that was PostgreSQL 11 and earlier.',
      ],
      troubleshooting: [
        { problem: 'ERROR: more than one row returned by a subquery used as an expression', fix: 'The scalar subquery is not guaranteed to return one row. Aggregate it (sum, max), filter by a unique key, or turn it into a join.' },
        { problem: 'ERROR: subquery in FROM must have an alias', fix: 'Every derived table needs a name: FROM (SELECT …) AS t.' },
        { problem: 'ERROR: invalid reference to FROM-clause entry for table "w"', fix: 'A subquery in FROM is referencing an earlier table without LATERAL. Add LATERAL (CROSS JOIN LATERAL / LEFT JOIN LATERAL … ON true).' },
        { problem: 'A correlated subquery in SELECT makes the query very slow on a big table', fix: 'Rewrite it as a join to a pre-aggregated derived table or as a window function, then compare EXPLAIN ANALYZE output.' },
      ],
      references: [
        { title: 'PostgreSQL: Subquery Expressions (EXISTS, IN, ANY, ALL)', url: 'https://www.postgresql.org/docs/current/functions-subquery.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Scalar Subqueries', url: 'https://www.postgresql.org/docs/current/sql-expressions.html#SQL-SYNTAX-SCALAR-SUBQUERIES', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Table Expressions — LATERAL Subqueries', url: 'https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-LATERAL', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: WITH Queries (Common Table Expressions)', url: 'https://www.postgresql.org/docs/current/queries-with.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'dbt: How we structure our dbt projects (CTE-based model style)', url: 'https://docs.getdbt.com/best-practices/how-we-structure/1-guide-overview', publisher: 'dbt Labs' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-recursive-ctes',
      title: 'Recursive CTEs: hierarchies, graphs and series',
      summary: 'Walk org charts and trees of unknown depth, generate series, and protect yourself against cycles.',
      minutes: 65,
      objectives: [
        'Describe the anchor / recursive-term structure and how iteration stops',
        'Generate sequences and date spines with WITH RECURSIVE',
        'Compute depth, paths and subtree totals in a management hierarchy',
        'Prevent infinite recursion with depth limits, path tracking or the CYCLE clause',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## The problem: hierarchies of unknown depth

The \`employees\` table stores the org chart as an **adjacency list**: every employee row has a \`manager_id\` pointing at another employee. In Module 3 you used a self-join to show each employee's manager — one level. But HR asks questions like:

- "What is each person's **level** in the company?"
- "How many people roll up to each VP, **directly or indirectly**?"
- "Show the **chain of command** from the CEO down to Ana."

With self-joins you'd need one join per level — and you don't know how many levels there are (today 5, after a reorg maybe 7). The same shape appears in category trees (Electronics → Audio → Headphones), bill-of-materials (a bike contains a wheel contains spokes), folder trees, and graphs such as "which tables depend on this table" in a data catalog. **Recursive CTEs** solve all of them with one query.

## Anatomy of WITH RECURSIVE

\`\`\`sql
WITH RECURSIVE counter(n) AS (
  SELECT 1                 -- anchor (non-recursive term): the starting rows
  UNION ALL
  SELECT n + 1             -- recursive term: refers to the CTE itself
  FROM counter
  WHERE n < 5              -- stop condition
)
SELECT n FROM counter;     -- 1, 2, 3, 4, 5
\`\`\`

How PostgreSQL evaluates it — not "a function calling itself", but **iteration over a working table**:

\`\`\`mermaid
flowchart TD
  A["Run the anchor<br/>→ rows {1}"] --> W["Working table = new rows<br/>append them to the result"]
  W --> R["Run the recursive term<br/>against the WORKING table only"]
  R --> Q{"Any new rows?"}
  Q -- "yes: {2}, then {3}… " --> W
  Q -- "no rows" --> D["Stop: result = all rows produced"]
\`\`\`

Key facts:

1. The recursive term sees **only the rows produced by the previous iteration**, not the whole result so far.
2. Recursion stops when an iteration produces **no rows**. If your stop condition is wrong, it never stops (PostgreSQL will run until it hits a statement timeout or runs out of memory).
3. \`UNION ALL\` keeps duplicates; \`UNION\` discards rows already produced — which can stop some cycles, but costs a comparison per row and doesn't help when rows differ (e.g. by a growing depth column).
4. The column types are fixed by the anchor. \`SELECT 1\` makes \`n\` an integer; if the recursive term produces text or a longer varchar, cast in the anchor.

## A date spine

Reports need a row for **every** day, including days with no orders — otherwise a chart silently skips the zero days. A recursive CTE can generate the calendar:

\`\`\`sql
WITH RECURSIVE days AS (
  SELECT DATE '2025-01-01' AS day
  UNION ALL
  SELECT day + 1 FROM days WHERE day < DATE '2025-01-31'
)
SELECT d.day, count(o.order_id) AS orders
FROM days d
LEFT JOIN orders o
  ON o.order_ts >= d.day AND o.order_ts < d.day + 1
GROUP BY d.day
ORDER BY d.day;
\`\`\`

\`count(o.order_id)\` (not \`count(*)\`) returns 0 for NULL-extended days — the Module 3 lesson on counting outer joins. In PostgreSQL, \`generate_series('2025-01-01'::date, '2025-01-31', interval '1 day')\` does the same job more concisely; the recursive version works on any SQL database that supports the standard \`WITH RECURSIVE\`.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-recursive-date-spine',
            title: 'Orders per day, including empty days',
            prompt: md`Return one row for **every day of January 2025** with **day** (a \`date\`) and **orders** (the number of orders placed that day — **0** if none), ordered by day.

The starter only shows days that had orders; January has several days without any. Use a recursive CTE (or \`generate_series\`) as a date spine and LEFT JOIN orders to it.`,
            starter: `SELECT order_ts::date AS day, count(*) AS orders
FROM orders
WHERE order_ts >= '2025-01-01' AND order_ts < '2025-02-01'
GROUP BY 1
ORDER BY 1;`,
            hints: [
              'You need a table of 31 dates that exists independently of orders.',
              "WITH RECURSIVE days AS (SELECT DATE '2025-01-01' AS day UNION ALL SELECT day + 1 FROM days WHERE day < DATE '2025-01-31')",
              'Then: SELECT d.day, count(o.order_id) AS orders FROM days d LEFT JOIN orders o ON o.order_ts >= d.day AND o.order_ts < d.day + 1 GROUP BY d.day ORDER BY d.day;',
            ],
            solution: `WITH RECURSIVE days AS (
  SELECT DATE '2025-01-01' AS day
  UNION ALL
  SELECT day + 1 FROM days WHERE day < DATE '2025-01-31'
)
SELECT d.day, count(o.order_id) AS orders
FROM days d
LEFT JOIN orders o
  ON o.order_ts >= d.day
 AND o.order_ts <  d.day + 1
GROUP BY d.day
ORDER BY d.day;`,
            solutionExplanation: md`The spine guarantees 31 rows. The LEFT JOIN keeps days without orders, NULL-extended, and \`count(o.order_id)\` counts only real matches, so those days show 0. Joining on a half-open timestamp range (instead of \`o.order_ts::date = d.day\`) keeps the condition index-friendly. Date spines are a standard building block — dbt even ships a \`date_spine\` macro.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: '31 days with zero-filled order counts',
                expected:
                  "SELECT g::date, (SELECT count(*) FROM orders WHERE order_ts::date = g::date) FROM generate_series('2025-01-01'::date, '2025-01-31'::date, interval '1 day') AS g ORDER BY 1",
                ordered: true,
              },
            ],
            tags: ['sql-recursive-cte', 'sql-outer-joins'],
          },
        },
        {
          type: 'text',
          md: md`
## Walking an org chart

The anchor selects the root(s) — employees with no manager. The recursive term joins **employees whose manager is in the previous level**:

\`\`\`sql
WITH RECURSIVE org AS (
  SELECT emp_id, manager_id, first_name, job_title,
         1 AS level,
         ARRAY[emp_id] AS path                       -- ids from the root down to me
  FROM employees
  WHERE manager_id IS NULL                           -- anchor: the top
  UNION ALL
  SELECT e.emp_id, e.manager_id, e.first_name, e.job_title,
         o.level + 1,
         o.path || e.emp_id
  FROM employees e
  JOIN org o ON e.manager_id = o.emp_id              -- my manager is in the previous level
)
SELECT repeat('    ', level - 1) || first_name AS org_chart, job_title, level
FROM org
ORDER BY path;                                       -- depth-first: each manager followed by their team
\`\`\`

- **level** grows by one per iteration — iteration *k* finds the people at depth *k*.
- **path** (an integer array) records the chain of ids. Ordering by it gives the classic indented tree, and it's the key to cycle protection below.
- **Walking up** (ancestors) is the same pattern in reverse: anchor on one employee, recursive term joins \`e.emp_id = o.manager_id\`.

Employees who are not reachable from a root — e.g. someone whose \`manager_id\` points at a row that was deleted — never appear. That's a useful data-quality check: compare \`count(*)\` of the CTE with \`count(*)\` of the table.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-recursive-working-table',
              prompt: 'In iteration 3 of a recursive CTE, which rows can the recursive term read when it references the CTE name?',
              options: [
                'Only the rows produced by iteration 2',
                'All rows produced so far (anchor, iterations 1 and 2)',
                'Only the anchor rows',
                'The final result of the whole CTE',
              ],
              answer: 0,
              explanation:
                'PostgreSQL keeps a working table that holds just the previous iteration\'s new rows; the recursive term runs against it. That is why a level-by-level traversal works, and why the recursion ends as soon as an iteration produces nothing.',
              tags: ['sql-recursive-cte'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-recursive-union',
              prompt: 'Switching from UNION ALL to UNION is guaranteed to stop an infinite recursion caused by a cycle in the data.',
              answer: false,
              explanation:
                'UNION only discards rows identical to rows already produced. If each row carries a growing column such as level or path, rows in a cycle are never identical, so the recursion still never ends. Use a path check, the CYCLE clause or a depth limit.',
              tags: ['sql-recursive-cte'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-recursive-org-levels',
            title: 'Everyone\'s level in the company',
            prompt: md`HR wants each employee's **level**: employees with no manager are level **1**, their direct reports level **2**, and so on. Return **emp_id**, **manager_id** and **level** for every employee reachable from the top.

The starter is only the anchor. Add the recursive term.`,
            starter: `SELECT emp_id, manager_id, 1 AS level
FROM employees
WHERE manager_id IS NULL;`,
            hints: [
              'Wrap the starter in WITH RECURSIVE org AS ( … UNION ALL … ) and select from org.',
              'The recursive term joins employees e to org o where e.manager_id = o.emp_id.',
              'SELECT e.emp_id, e.manager_id, o.level + 1 FROM employees e JOIN org o ON e.manager_id = o.emp_id',
            ],
            solution: `WITH RECURSIVE org AS (
  SELECT emp_id, manager_id, 1 AS level
  FROM employees
  WHERE manager_id IS NULL
  UNION ALL
  SELECT e.emp_id, e.manager_id, o.level + 1
  FROM employees e
  JOIN org o ON e.manager_id = o.emp_id
)
SELECT emp_id, manager_id, level
FROM org;`,
            solutionExplanation: md`Iteration 1 finds everyone whose manager is a root (level 2), iteration 2 their reports (level 3), and so on until an iteration finds nobody. Each employee is produced exactly once because each has exactly one manager — in a tree there is one path from the root to every node.`,
            difficulty: 'intermediate',
            datasets: ['employees'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Level for every reachable employee',
                expected:
                  'WITH RECURSIVE t(emp_id, manager_id, lvl) AS (SELECT emp_id, manager_id, 1 FROM employees WHERE manager_id IS NULL UNION ALL SELECT c.emp_id, c.manager_id, t.lvl + 1 FROM t JOIN employees c ON c.manager_id = t.emp_id) SELECT emp_id, manager_id, lvl FROM t',
              },
            ],
            tags: ['sql-recursive-cte', 'sql-self-join'],
          },
        },
        {
          type: 'text',
          md: md`
## Subtree totals: carry the root along

"How many people roll up to each VP?" needs every descendant **labelled with the VP it belongs to**. The trick is to carry the VP's id unchanged through the recursion:

\`\`\`sql
WITH RECURSIVE tree AS (
  SELECT emp_id AS vp_id, emp_id                     -- anchor: each VP is the root of its own subtree
  FROM employees
  WHERE manager_id IN (SELECT emp_id FROM employees WHERE manager_id IS NULL)
  UNION ALL
  SELECT t.vp_id, e.emp_id                           -- vp_id is copied down unchanged
  FROM tree t
  JOIN employees e ON e.manager_id = t.emp_id
)
SELECT vp_id, count(*) - 1 AS total_reports          -- minus the VP themself
FROM tree
GROUP BY vp_id;
\`\`\`

The same idea answers "total salary cost under each director" (\`sum(salary)\` instead of \`count\`) and "revenue per top-level product category" in a category tree.

## Cycles: when the data isn't a tree

Real data is messy. If someone sets Ana's manager to Ben while Ben reports to Ana, the recursion loops forever. Three defences, from simplest to most precise:

\`\`\`sql
-- 1) Depth limit: crude but always terminates
... JOIN org o ON e.manager_id = o.emp_id WHERE o.level < 20

-- 2) Path check: never revisit an id already on this branch
... JOIN org o ON e.manager_id = o.emp_id WHERE NOT e.emp_id = ANY (o.path)

-- 3) SQL-standard CYCLE clause (PostgreSQL 14+): marks and stops cycles for you
WITH RECURSIVE org AS (…)
  CYCLE emp_id SET is_cycle USING path_ids
SELECT * FROM org WHERE is_cycle;      -- shows exactly where the loop is
\`\`\`

In production pipelines, combine a cycle guard with a **data-quality test** that fails loudly when a cycle exists: a silent depth cap hides a real data problem.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-recursive-vp-headcount',
            title: 'Headcount under each VP',
            prompt: md`The CFO asks how many people roll up to each **VP** — defined here as anyone who reports **directly to a top-level employee** (an employee with no manager). Count **direct and indirect** reports. Return **vp_id** and **total_reports** (not counting the VP themself). VPs without any reports must appear with 0.

The starter only counts direct reports.`,
            starter: `SELECT e.manager_id AS vp_id, count(*) AS total_reports
FROM employees e
WHERE e.manager_id IN (
  SELECT emp_id FROM employees
  WHERE manager_id IN (SELECT emp_id FROM employees WHERE manager_id IS NULL)
)
GROUP BY e.manager_id;`,
            hints: [
              'Anchor on the VPs themselves, and keep a vp_id column that is copied unchanged into every descendant row.',
              'Recursive term: SELECT t.vp_id, e.emp_id FROM tree t JOIN employees e ON e.manager_id = t.emp_id',
              'Finally SELECT vp_id, count(*) - 1 AS total_reports FROM tree GROUP BY vp_id — the minus one removes the VP\'s own anchor row (and makes VPs without reports show 0).',
            ],
            solution: `WITH RECURSIVE tree AS (
  SELECT emp_id AS vp_id, emp_id
  FROM employees
  WHERE manager_id IN (SELECT emp_id FROM employees WHERE manager_id IS NULL)
  UNION ALL
  SELECT t.vp_id, e.emp_id
  FROM tree t
  JOIN employees e ON e.manager_id = t.emp_id
)
SELECT vp_id, count(*) - 1 AS total_reports
FROM tree
GROUP BY vp_id;`,
            solutionExplanation: md`Every row in \`tree\` is (VP, someone in that VP's subtree), including the VP itself from the anchor. Grouping by vp_id and subtracting the VP's own row gives the subtree size. Because the anchor row always exists, a VP with no reports still produces a group, with 0. Starting from the VPs (instead of the CEO) is what lets each descendant inherit the right label.`,
            difficulty: 'advanced',
            datasets: ['employees'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Direct + indirect reports per VP',
                expected:
                  'WITH RECURSIVE t AS (SELECT emp_id, ARRAY[emp_id] AS path FROM employees WHERE manager_id IS NULL UNION ALL SELECT e.emp_id, t.path || e.emp_id FROM employees e JOIN t ON e.manager_id = t.emp_id) SELECT path[2], count(*) - 1 FROM t WHERE array_length(path, 1) >= 2 GROUP BY path[2]',
              },
            ],
            tags: ['sql-recursive-cte', 'sql-aggregation'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-recursive-path-guard',
              prompt:
                'Your org-chart query carries `path int[]`. Which condition in the recursive term stops a branch from revisiting an employee (a cycle) while still returning every real descendant?',
              options: [
                '`WHERE NOT e.emp_id = ANY (o.path)`',
                '`WHERE e.emp_id > o.emp_id`',
                '`WHERE o.level < 3`',
                '`WHERE e.manager_id IS NOT NULL`',
              ],
              answer: 0,
              explanation:
                'Checking the new id against the ids already on this branch stops exactly at the point where a loop would start. Comparing ids assumes managers always have smaller ids (not true in general); a level cap of 3 cuts off real descendants deeper than level 3; the NOT NULL test does nothing against cycles.',
              tags: ['sql-recursive-cte'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-recursive-carry-root',
              prompt: 'To total salaries per VP subtree, the recursive term should copy the VP\'s id unchanged from the parent row into every descendant row.',
              answer: true,
              explanation:
                'Carrying the root id down the recursion labels each descendant with the subtree it belongs to, so a simple GROUP BY vp_id (with sum(salary) or count(*)) finishes the job.',
              tags: ['sql-recursive-cte'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Recursive CTEs are not a loop for everything',
          md: md`It's tempting to use recursion as a general \`for\` loop (e.g. to compute running totals row by row). Don't: window functions (next lesson) do that in one pass and are far faster. Use recursion for **graph-shaped** problems — trees, hierarchies, dependency chains — and for generating sequences when \`generate_series\` isn't available.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

- **HR analytics**: headcount and salary cost per organisational unit, span of control (direct reports per manager), "levels from the CEO" for compensation bands.
- **E-commerce catalogues**: categories stored as a parent–child table; revenue must roll up from leaf categories to top-level departments.
- **Data platforms**: lineage graphs (table A feeds B feeds C). "If I change \`stg_orders\`, which dashboards break?" is a recursive walk down the dependency edges — exactly what tools like dbt and OpenLineage store.
- **Finance and fraud**: following chains of transfers between accounts, with a depth limit, to find money moving in circles.

Many warehouses (Snowflake, BigQuery, DuckDB) support the same \`WITH RECURSIVE\` syntax, so this skill transfers directly.
`,
        },
      ],
      commonMistakes: [
        'Forgetting the stop condition in a generator (`WHERE n < 5`), creating an infinite loop.',
        'Joining in the wrong direction (e.manager_id = o.emp_id walks down; e.emp_id = o.manager_id walks up).',
        'Expecting UNION to protect against cycles when rows carry a growing level or path column.',
        'Declaring a narrow type in the anchor (e.g. a short varchar path) and getting type errors when the recursive term produces longer values — cast in the anchor.',
        'Using a recursive CTE as a general loop where a window function would do the job in one pass.',
      ],
      troubleshooting: [
        { problem: 'The query never finishes', fix: 'Check the stop condition and look for cycles: add `WHERE level < 50` temporarily, then inspect rows with high levels, or use the CYCLE clause to flag them.' },
        { problem: 'ERROR: recursive query "org" column 3 has type integer in non-recursive term but type bigint overall', fix: 'Cast the anchor column to the wider type (e.g. 1::bigint) so both terms agree.' },
        { problem: 'Some employees are missing from the hierarchy result', fix: 'They are not reachable from the anchor — usually a manager_id pointing to a missing or inactive employee. Find them with an anti-join between employees and the CTE result.' },
      ],
      references: [
        { title: 'PostgreSQL: WITH Queries — Recursive Queries, Search Order and Cycle Detection', url: 'https://www.postgresql.org/docs/current/queries-with.html#QUERIES-WITH-RECURSIVE', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Set Returning Functions (generate_series)', url: 'https://www.postgresql.org/docs/current/functions-srf.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Array Functions and Operators', url: 'https://www.postgresql.org/docs/current/functions-array.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-window-functions',
      title: 'Window functions: ranking, running totals, LAG/LEAD and frames',
      summary: 'Compute values across related rows without collapsing them — the most powerful tool in analytical SQL.',
      minutes: 85,
      objectives: [
        'Explain how a window function differs from GROUP BY and where it runs in the logical order',
        'Use PARTITION BY and ORDER BY inside OVER()',
        'Pick between ROW_NUMBER, RANK and DENSE_RANK for ties',
        'Build running totals and use LAG/LEAD for period-over-period comparisons',
        'Control frames with ROWS, RANGE (including interval offsets) and avoid the default-frame traps',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## The problem GROUP BY can't solve

\`GROUP BY\` **collapses** rows: one output row per group. Often you need the detail rows **and** an aggregate about their neighbours at the same time:

- each product **next to** its category's average price;
- each bank transaction **with** the account's running balance;
- each order **with** the number of days since that customer's previous order;
- each sales rep **with** their rank inside their region.

Before window functions (SQL:2003), this meant self-joins and correlated subqueries — slow and hard to read. A **window function** computes a value over a set of rows *related to the current row* — its **window** — and returns one value **per input row**. Nothing is collapsed.

\`\`\`sql
SELECT name, category, unit_price,
       avg(unit_price) OVER (PARTITION BY category) AS category_avg
FROM products;
\`\`\`

\`\`\`mermaid
flowchart LR
  subgraph "PARTITION category = Books"
    B1["Novel 12.00"] --- B2["Atlas 30.00"] --- B3["Cookbook 24.00"]
  end
  subgraph "PARTITION category = Electronics"
    E1["Charger 39.90"] --- E2["Earbuds 79.99"]
  end
  B2 -. "avg over its partition = 22.00" .-> OUT1["Atlas · 30.00 · 22.00"]
  E1 -. "avg over its partition = 59.95" .-> OUT2["Charger · 39.90 · 59.95"]
\`\`\`

## Anatomy of OVER()

\`\`\`sql
function(args) OVER (
  PARTITION BY …      -- split rows into independent groups (optional)
  ORDER BY …          -- order rows inside each partition (needed for ranking, running totals, LAG)
  frame clause        -- which rows around the current one count (optional, has a default)
)
\`\`\`

- \`OVER ()\` with nothing inside: the window is **all rows** of the result — handy for "percent of total": \`100.0 * amount / sum(amount) OVER ()\`.
- Any aggregate (\`sum\`, \`avg\`, \`count\`, \`min\`, \`max\`) becomes a window function when followed by \`OVER\`.
- Dedicated window functions: \`row_number\`, \`rank\`, \`dense_rank\`, \`ntile\`, \`percent_rank\`, \`cume_dist\`, \`lag\`, \`lead\`, \`first_value\`, \`last_value\`, \`nth_value\`.

### Where window functions run

Window functions are computed **after** \`FROM\`, \`WHERE\`, \`GROUP BY\` and \`HAVING\`, and **before** \`DISTINCT\`, \`ORDER BY\` and \`LIMIT\`. Two consequences:

1. **You can't filter on a window function in \`WHERE\`** (it doesn't exist yet). Compute it in a CTE or subquery, then filter outside — the top-N pattern in the next lesson.
2. You **can** window over aggregates: \`sum(sum(amount)) OVER ()\` is legal after a GROUP BY (the inner \`sum\` is the group aggregate, the outer one the window).
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-window-category-avg',
            title: 'Each product next to its category average',
            prompt: md`For a pricing review, return every product with **name**, **category**, **unit_price** and **category_avg** — the average unit_price of its category, rounded to 2 decimals. Every product must stay in the result (no collapsing).

The starter's window covers the whole table instead of the product's category.`,
            starter: `SELECT name, category, unit_price,
       round(avg(unit_price) OVER (), 2) AS category_avg
FROM products;`,
            hints: [
              'OVER () means "all rows". You want one window per category.',
              'Add PARTITION BY category inside the OVER clause.',
              'round(avg(unit_price) OVER (PARTITION BY category), 2) AS category_avg',
            ],
            solution: `SELECT name, category, unit_price,
       round(avg(unit_price) OVER (PARTITION BY category), 2) AS category_avg
FROM products;`,
            solutionExplanation: md`\`PARTITION BY category\` gives each category its own window, and \`avg\` is computed per window but attached to every row. Unlike GROUP BY, the row count is unchanged (all products). Note that the product with a NULL category forms its own partition — window partitions group NULLs together, just like GROUP BY.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Every product with its category average',
                expected:
                  'SELECT p.name, p.category, p.unit_price, round(a.avg_price, 2) FROM products p JOIN (SELECT category, avg(unit_price) AS avg_price FROM products GROUP BY category) a ON a.category IS NOT DISTINCT FROM p.category',
              },
            ],
            tags: ['sql-window-functions'],
          },
        },
        {
          type: 'text',
          md: md`
## Ranking: ROW_NUMBER, RANK, DENSE_RANK

All three number the rows of each partition in \`ORDER BY\` order. They differ only in how they treat **ties** (peers):

| score | row_number() | rank() | dense_rank() |
|---|---|---|---|
| 100 | 1 | 1 | 1 |
| 90 | 2 | 2 | 2 |
| 90 | 3 | 2 | 2 |
| 80 | 4 | 4 | 3 |

- **row_number()** — unique 1, 2, 3… Ties are broken arbitrarily, so **add a tie-breaker** (\`ORDER BY score DESC, rep_id\`) or results can change between runs. Use it for "exactly one row per group" (dedup, latest record).
- **rank()** — ties share a rank, then it skips (1, 2, 2, **4**). Sports-style ranking: "two people came second, nobody was third".
- **dense_rank()** — ties share a rank, no gaps (1, 2, 2, **3**). Use it for "the top 3 distinct values".
- **ntile(4)** splits each partition into 4 nearly equal buckets (quartiles); \`percent_rank()\` and \`cume_dist()\` give relative positions between 0 and 1.

\`\`\`sql
SELECT rep_id, region_id, won_amount,
       rank() OVER (PARTITION BY region_id ORDER BY won_amount DESC) AS region_rank
FROM rep_totals;
\`\`\`
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-rank-vs-dense',
              prompt: 'Revenue per product is 500, 400, 400, 300. What does `dense_rank() OVER (ORDER BY revenue DESC)` return for the product with 300?',
              options: ['3', '4', '2', '1'],
              answer: 0,
              explanation: 'dense_rank gives 1, 2, 2, 3 — no gap after the tie. rank() would give 4 (it skips), and row_number would give 4 as well.',
              tags: ['sql-window-functions', 'sql-ranking'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-window-in-where',
              prompt: '`SELECT * FROM products WHERE row_number() OVER (ORDER BY unit_price DESC) <= 5` returns the five most expensive products.',
              answer: false,
              explanation:
                'It is an error: "window functions are not allowed in WHERE". Window functions are evaluated after WHERE, so compute row_number() in a subquery or CTE and filter in the outer query (or use ORDER BY … LIMIT 5 for this simple case).',
              tags: ['sql-window-functions'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Running totals and the meaning of ORDER BY in OVER

Adding \`ORDER BY\` to an aggregate's window changes its meaning from "the whole partition" to "**from the start of the partition up to the current row**":

\`\`\`sql
SELECT account_id, txn_ts, amount,
       sum(amount) OVER (PARTITION BY account_id ORDER BY txn_ts, txn_id) AS running_total
FROM transactions;
\`\`\`

Why? With \`ORDER BY\`, the default **frame** is \`RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW\`. That default has a subtle trap: \`RANGE\` includes the current row's **peers** — every row with the same ORDER BY value. If two transactions share a timestamp and you order only by \`txn_ts\`, both get the *same* running total (the sum including both). Fix it with a unique tie-breaker (\`ORDER BY txn_ts, txn_id\`) or an explicit \`ROWS\` frame.

In banking, a running total of signed amounts should reproduce the stored \`balance_after\` — which makes it a powerful **reconciliation** check: any row where they differ points at a missing, duplicated or mis-signed transaction.

## LAG and LEAD: look at neighbouring rows

\`lag(expr, offset = 1, default)\` returns \`expr\` from the row *offset* rows **before** the current one in the window order; \`lead\` looks **after**. They're how you compute changes:

\`\`\`sql
SELECT customer_id, order_id, order_ts,
       lag(order_ts) OVER (PARTITION BY customer_id ORDER BY order_ts, order_id) AS prev_order_ts
FROM orders;
\`\`\`

- The first row of each partition has no previous row → **NULL** (or the \`default\` argument).
- **Forgetting PARTITION BY** is the classic bug: the "previous order" becomes another customer's order.
- Month-over-month growth: aggregate per month first, then \`lag(revenue) OVER (ORDER BY month)\`.

\`first_value\`, \`last_value\` and \`nth_value\` return values from the frame. Careful: with the default frame (ending at the **current row**), \`last_value(x) OVER (ORDER BY …)\` returns the current row's value, not the partition's last. Use \`ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING\` — or simply \`first_value\` with the order reversed.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-running-balance',
            title: 'Running total per account',
            prompt: md`Finance wants to reconcile each account's ledger. For **every transaction**, return **txn_id**, **account_id**, **amount** and **running_total** — the cumulative sum of \`amount\` for that account, in time order (\`txn_ts\`, then \`txn_id\` for ties).

The starter computes each account's *grand total* on every row.`,
            starter: `SELECT txn_id, account_id, amount,
       sum(amount) OVER (PARTITION BY account_id) AS running_total
FROM transactions;`,
            hints: [
              'Without ORDER BY in the window, sum() covers the whole partition.',
              'Add ORDER BY inside OVER so the frame runs from the first transaction to the current one.',
              'sum(amount) OVER (PARTITION BY account_id ORDER BY txn_ts, txn_id) AS running_total',
            ],
            solution: `SELECT txn_id, account_id, amount,
       sum(amount) OVER (PARTITION BY account_id ORDER BY txn_ts, txn_id) AS running_total
FROM transactions;`,
            solutionExplanation: md`With \`ORDER BY\`, the window frame becomes "start of the partition up to the current row", so the sum accumulates. Ordering by \`txn_ts, txn_id\` makes every row unique, so the default RANGE frame never lumps two same-timestamp transactions together. Try comparing \`running_total\` with \`balance_after\` (accounts may have an opening balance): rows where the difference *changes* reveal the double-posted and late-posted transactions hidden in this dataset.`,
            difficulty: 'intermediate',
            datasets: ['banking'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Cumulative sum per account in time order',
                expected:
                  'SELECT txn_id, account_id, amount, sum(amount) OVER (PARTITION BY account_id ORDER BY txn_ts, txn_id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) FROM transactions',
              },
            ],
            tags: ['sql-window-functions', 'sql-running-total'],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-lag-days-between',
            title: 'Days since the previous order',
            prompt: md`To study repurchase behaviour, return every order with **customer_id**, **order_id**, **order_ts** and **days_since_prev**: the number of days between this order's date (\`order_ts::date\`) and the **same customer's** previous order date. A customer's first order has NULL. Order each customer's history by \`order_ts\`, then \`order_id\`.

The starter has the classic LAG bug. Find it.`,
            starter: `SELECT customer_id, order_id, order_ts,
       order_ts::date - lag(order_ts::date) OVER (ORDER BY order_ts, order_id) AS days_since_prev
FROM orders;`,
            hints: [
              'Whose previous order does lag() return in the starter?',
              'The window must restart for each customer.',
              'lag(order_ts::date) OVER (PARTITION BY customer_id ORDER BY order_ts, order_id)',
            ],
            solution: `SELECT customer_id, order_id, order_ts,
       order_ts::date - lag(order_ts::date) OVER (PARTITION BY customer_id ORDER BY order_ts, order_id) AS days_since_prev
FROM orders;`,
            solutionExplanation: md`Without \`PARTITION BY customer_id\`, \`lag\` looks at the previous order **of the whole shop**, which belongs to a different customer. Partitioning restarts the window per customer, so each customer's first order gets NULL. Subtracting two \`date\` values in PostgreSQL yields an integer number of days. The median of \`days_since_prev\` is a common input to "when should we send the reminder email?" decisions.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Days since the same customer\'s previous order',
                expected:
                  'SELECT o.customer_id, o.order_id, o.order_ts, o.order_ts::date - p.prev_day FROM orders o LEFT JOIN LATERAL (SELECT o2.order_ts::date AS prev_day FROM orders o2 WHERE o2.customer_id = o.customer_id AND (o2.order_ts, o2.order_id) < (o.order_ts, o.order_id) ORDER BY o2.order_ts DESC, o2.order_id DESC LIMIT 1) p ON true',
              },
            ],
            tags: ['sql-window-functions', 'sql-lag-lead'],
          },
        },
        {
          type: 'text',
          md: md`
## Frames: exactly which rows count

The frame clause picks rows **relative to the current row** inside the ordered partition:

\`\`\`sql
avg(x) OVER (ORDER BY day ROWS  BETWEEN 6 PRECEDING AND CURRENT ROW)                  -- last 7 ROWS
sum(x) OVER (ORDER BY day RANGE BETWEEN INTERVAL '6 days' PRECEDING AND CURRENT ROW)  -- last 7 CALENDAR DAYS
sum(x) OVER (ORDER BY day GROUPS BETWEEN 1 PRECEDING AND CURRENT ROW)                -- this + previous peer group
\`\`\`

- **ROWS** counts physical rows. A "7-row moving average" is only a 7-*day* average if every day has exactly one row. When days are missing (no orders on Sunday), 7 rows can span 10 days.
- **RANGE** works on the **value** of the ORDER BY column. With an offset (\`INTERVAL '6 days' PRECEDING\`) it means "rows whose day is within 6 days before the current day" — a true calendar window, gaps or not. RANGE with an offset needs a single ORDER BY column of a numeric or date/time type.
- **GROUPS** counts peer groups (sets of tied rows).
- Bounds: \`UNBOUNDED PRECEDING\`, \`n PRECEDING\`, \`CURRENT ROW\`, \`n FOLLOWING\`, \`UNBOUNDED FOLLOWING\`. You can also \`EXCLUDE CURRENT ROW\`.

Use a **named window** when several functions share one definition:

\`\`\`sql
SELECT day, revenue,
       avg(revenue) OVER w7 AS avg_7d,
       max(revenue) OVER w7 AS max_7d
FROM daily_revenue
WINDOW w7 AS (ORDER BY day RANGE BETWEEN INTERVAL '6 days' PRECEDING AND CURRENT ROW);
\`\`\`
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-moving-7day',
            title: 'A true 7-day moving sum',
            prompt: md`For 2025, build a daily series of the days that had at least one order: **day** (\`order_ts::date\`), **orders** (orders that day) and **orders_7d** — the number of orders in the **7 calendar days** ending on that day (\`day − 6\` … \`day\`). Only 2025 orders count. Order by day.

The starter uses a 7-*row* frame. Because some days have no orders (and so no row), 7 rows can stretch over more than 7 days. Fix the frame.`,
            starter: `WITH daily AS (
  SELECT order_ts::date AS day, count(*) AS orders
  FROM orders
  WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01'
  GROUP BY 1
)
SELECT day, orders,
       sum(orders) OVER (ORDER BY day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS orders_7d
FROM daily
ORDER BY day;`,
            hints: [
              'ROWS counts rows; you want to count calendar days.',
              'A RANGE frame with an interval offset looks at the value of day, not at row positions.',
              "sum(orders) OVER (ORDER BY day RANGE BETWEEN INTERVAL '6 days' PRECEDING AND CURRENT ROW)",
            ],
            solution: `WITH daily AS (
  SELECT order_ts::date AS day, count(*) AS orders
  FROM orders
  WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01'
  GROUP BY 1
)
SELECT day, orders,
       sum(orders) OVER (ORDER BY day RANGE BETWEEN INTERVAL '6 days' PRECEDING AND CURRENT ROW) AS orders_7d
FROM daily
ORDER BY day;`,
            solutionExplanation: md`\`RANGE BETWEEN INTERVAL '6 days' PRECEDING AND CURRENT ROW\` includes every row whose \`day\` lies within the six days before the current one, however many rows that is. With the ROWS frame, a quiet week inflated the "7-day" figure by reaching back 9 or 10 days. An alternative is to first fill the gaps with a date spine (previous lesson) so that rows and days line up — useful when you also need zero rows in the output.`,
            difficulty: 'advanced',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Calendar-based 7-day sums',
                expected:
                  "WITH daily AS (SELECT order_ts::date AS day, count(*) AS orders FROM orders WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01' GROUP BY 1) SELECT d.day, d.orders, (SELECT sum(d2.orders) FROM daily d2 WHERE d2.day BETWEEN d.day - 6 AND d.day) FROM daily d ORDER BY d.day",
                ordered: true,
              },
            ],
            tags: ['sql-window-functions', 'sql-window-frames'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-last-value-frame',
              prompt: '`last_value(price) OVER (PARTITION BY sku ORDER BY changed_at)` returns the current row\'s price instead of the latest price. Why?',
              options: [
                'The default frame ends at the current row, so the last value in the frame is the current row',
                'last_value ignores ORDER BY',
                'PARTITION BY must come after ORDER BY',
                'last_value only works with ROWS frames and errors otherwise',
              ],
              answer: 0,
              explanation:
                'With ORDER BY, the default frame is RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW. Extend it with ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING, or use first_value with ORDER BY changed_at DESC.',
              tags: ['sql-window-frames'],
            },
            {
              kind: 'fill',
              id: 'p3-q-lag-fn',
              prompt: 'To compare each month\'s revenue with the previous month\'s, use the window function ___(revenue) OVER (ORDER BY month).',
              answers: [['lag']],
              explanation: 'lag looks backwards in the window order (lead looks forwards). The first month returns NULL unless you pass a default: lag(revenue, 1, 0).',
              tags: ['sql-lag-lead'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Window functions cost a sort',
          md: md`Each distinct \`PARTITION BY … ORDER BY\` combination usually needs the rows sorted that way. Several functions sharing one window (use \`WINDOW w AS (…)\`) share one sort; five different windows may mean five sorts. On big tables, check \`EXPLAIN\` for multiple \`WindowAgg\`/\`Sort\` nodes and align your windows where possible.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

Window functions are the analytics engineer's daily bread:

- **Finance**: running balances, cumulative revenue year-to-date (\`sum() OVER (PARTITION BY year ORDER BY day)\`), reconciliation against stored balances.
- **Growth**: month-over-month and week-over-week change with \`lag\`, 7- and 28-day rolling active users, percent of total per channel with \`sum() OVER ()\`.
- **Sales**: rep leaderboards per region with \`rank\`, quota attainment percentiles with \`ntile\` / \`percent_rank\`.
- **Customer analytics**: time between purchases, first and latest order per customer (\`first_value\`), "is this the customer's first order?" (\`row_number() = 1\`).

They exist in every serious engine — PostgreSQL, Snowflake, BigQuery, Spark SQL, DuckDB — with nearly identical syntax, and they're among the most frequent topics in data-engineering SQL interviews.
`,
        },
      ],
      commonMistakes: [
        'Trying to filter on a window function in WHERE instead of in an outer query.',
        'Forgetting PARTITION BY in LAG/LEAD, so the "previous" row belongs to another entity.',
        'Ordering a running total by a non-unique column; tied rows share one cumulative value under the default RANGE frame.',
        'Using a ROWS frame for a "last 7 days" metric when days can be missing.',
        'Expecting last_value to return the partition\'s last row with the default frame.',
        'Using row_number() without a tie-breaker and getting different results on each run.',
      ],
      troubleshooting: [
        { problem: 'ERROR: window functions are not allowed in WHERE', fix: 'Compute the window function in a CTE or subquery and filter in the outer query.' },
        { problem: 'ERROR: RANGE with offset PRECEDING/FOLLOWING requires exactly one ORDER BY column', fix: 'Use a single date/numeric ORDER BY column for RANGE offsets, or switch to ROWS/GROUPS.' },
        { problem: 'Running totals jump by two transactions at once', fix: 'Rows with the same ORDER BY value are peers under RANGE. Add a unique tie-breaker column or use ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW.' },
        { problem: 'Query with many window functions is slow', fix: 'Share window definitions (WINDOW clause), reduce distinct PARTITION/ORDER combinations, and filter rows before the window step.' },
      ],
      references: [
        { title: 'PostgreSQL Tutorial: Window Functions', url: 'https://www.postgresql.org/docs/current/tutorial-window.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Window Functions (function list)', url: 'https://www.postgresql.org/docs/current/functions-window.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Window Function Calls (frame clause syntax)', url: 'https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-WINDOW-FUNCTIONS', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-window-patterns',
      title: 'Window patterns: top-N, dedup, gaps-and-islands, sessionization',
      summary: 'Four battle-tested patterns that solve a huge share of real analytics and pipeline problems.',
      minutes: 85,
      objectives: [
        'Return the top N rows per group, with or without ties',
        'Deduplicate records deterministically with ROW_NUMBER',
        'Find consecutive runs (islands) and missing ranges (gaps)',
        'Split event streams into sessions with LAG and a running sum',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why patterns?

Most "hard" SQL interview questions and a surprising share of production pipeline logic are variations of a handful of patterns. Once you recognise the pattern, the query almost writes itself. All four in this lesson share one shape:

1. **Compute** a window function in a CTE (rank, previous value, row number…).
2. **Filter or group** on it in the outer query.

## Pattern 1 — Top N per group

"The 3 best-selling products **in each category**." \`ORDER BY … LIMIT 3\` gives the top 3 overall; you need the limit to restart per category:

\`\`\`sql
WITH product_revenue AS (
  SELECT p.category, p.product_id, sum(oi.quantity * oi.unit_price) AS revenue
  FROM order_items oi
  JOIN products p ON p.product_id = oi.product_id
  GROUP BY p.category, p.product_id
),
ranked AS (
  SELECT *,
         row_number() OVER (PARTITION BY category ORDER BY revenue DESC, product_id) AS rn
  FROM product_revenue
)
SELECT category, product_id, revenue
FROM ranked
WHERE rn <= 3;
\`\`\`

Choose the ranking function by how ties should behave:

- \`row_number()\` — **exactly** N rows per group; ties broken by your tie-breaker.
- \`rank()\` / \`dense_rank()\` — "everyone tied for 3rd place is included", so a group may return more than N rows.

Alternatives: \`DISTINCT ON\` for N = 1 (Module 2), and \`LATERAL … LIMIT N\` (Lesson 1) when an index lets each group read just N rows. Other engines (Snowflake, BigQuery, DuckDB) offer \`QUALIFY rn <= 3\` to filter window results without a CTE; PostgreSQL does not, so use the CTE.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-top3-per-category',
            title: 'Top 3 products per category',
            prompt: md`Category managers each want their **top 3 products by net revenue** (\`quantity × unit_price × (1 − discount)\`), counting only orders that are **not cancelled**. Return **category**, **product_id** and **revenue** (rounded to 2 decimals). Break revenue ties by the lower product_id. Rank on the unrounded revenue.

The starter returns the top 3 of the whole shop.`,
            starter: `SELECT p.category, p.product_id,
       round(sum(${NET_LINE}), 2) AS revenue
FROM order_items oi
JOIN orders o   ON o.order_id = oi.order_id
JOIN products p ON p.product_id = oi.product_id
WHERE o.status <> 'cancelled'
GROUP BY p.category, p.product_id
ORDER BY revenue DESC
LIMIT 3;`,
            hints: [
              'Keep the aggregation, but put it in a CTE (product_revenue) without ORDER BY/LIMIT.',
              'Number the products inside each category: row_number() OVER (PARTITION BY category ORDER BY revenue DESC, product_id).',
              'In the outer query keep rn <= 3 and round the revenue for display.',
            ],
            solution: `WITH product_revenue AS (
  SELECT p.category, p.product_id,
         sum(${NET_LINE}) AS revenue
  FROM order_items oi
  JOIN orders o   ON o.order_id = oi.order_id
  JOIN products p ON p.product_id = oi.product_id
  WHERE o.status <> 'cancelled'
  GROUP BY p.category, p.product_id
),
ranked AS (
  SELECT category, product_id, revenue,
         row_number() OVER (PARTITION BY category ORDER BY revenue DESC, product_id) AS rn
  FROM product_revenue
)
SELECT category, product_id, round(revenue, 2) AS revenue
FROM ranked
WHERE rn <= 3;`,
            solutionExplanation: md`The first CTE fixes the grain (one row per product), the second ranks products **within** each category, and the outer query keeps the top three. Ranking on unrounded revenue avoids creating artificial ties. The single uncategorised product forms its own NULL partition and is (correctly) its own "top 1".`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Top 3 products in every category',
                expected: `WITH pr AS (SELECT p.category, p.product_id, sum(${NET_LINE}) AS revenue FROM order_items oi JOIN orders o ON o.order_id = oi.order_id JOIN products p ON p.product_id = oi.product_id WHERE o.status <> 'cancelled' GROUP BY p.category, p.product_id) SELECT c.category, t.product_id, round(t.revenue, 2) FROM (SELECT DISTINCT category FROM pr) c CROSS JOIN LATERAL (SELECT product_id, revenue FROM pr WHERE pr.category IS NOT DISTINCT FROM c.category ORDER BY revenue DESC, product_id LIMIT 3) t`,
              },
            ],
            tags: ['sql-window-functions', 'sql-top-n'],
          },
        },
        {
          type: 'text',
          md: md`
## Pattern 2 — Deduplication with ROW_NUMBER

Duplicates arrive in every pipeline: an API returns the same record on two pages, a CDC feed sends three versions of a customer, a user signs up twice with \`Ana@Mail.com\` and \`ana@mail.com \`. The fix is always the same three decisions:

1. **What makes two rows "the same"?** The *business key* — here the normalised email \`lower(btrim(email))\`.
2. **Which one survives?** A deterministic rule — latest \`updated_at\`, earliest signup, highest id — **plus a tie-breaker**.
3. **What happens to the others?** Filter them out in a view/model, or \`DELETE\` them.

\`\`\`sql
WITH ranked AS (
  SELECT *,
         row_number() OVER (
           PARTITION BY lower(btrim(email))         -- 1. the business key
           ORDER BY signup_date, customer_id        -- 2. survivor rule + tie-breaker
         ) AS rn
  FROM customers
  WHERE email IS NOT NULL
)
SELECT * FROM ranked WHERE rn = 1;                  -- 3. keep one per key
\`\`\`

To physically delete the losers in PostgreSQL, join back on the primary key:

\`\`\`sql
DELETE FROM customers c
USING ranked r
WHERE r.customer_id = c.customer_id AND r.rn > 1;
\`\`\`

In a real system you'd also re-point their orders to the survivor first — deleting a customer that still has orders violates the foreign key (Module 5). That's why analytics teams usually dedup **in a model** (keep raw data intact) rather than deleting from the source.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-dedup-customers',
            title: 'One customer per email',
            prompt: md`The CRM export contains duplicate customers whose emails differ only in letter case or surrounding spaces. Produce the **deduplicated list**: one row per normalised email \`lower(btrim(email))\`, keeping the customer with the **earliest signup_date** (ties: lowest customer_id). Skip customers with a NULL email. Return **customer_id** and **email_norm**.

The starter loses the customer_id — it can tell you *which* emails exist but not *which customer* survives.`,
            starter: `SELECT DISTINCT lower(btrim(email)) AS email_norm
FROM customers
WHERE email IS NOT NULL;`,
            hints: [
              'Number the customers within each normalised email with row_number() OVER (PARTITION BY lower(btrim(email)) ORDER BY …).',
              'The survivor rule is ORDER BY signup_date, customer_id — keep rn = 1.',
              'WITH ranked AS (SELECT customer_id, lower(btrim(email)) AS email_norm, row_number() OVER (PARTITION BY lower(btrim(email)) ORDER BY signup_date, customer_id) AS rn FROM customers WHERE email IS NOT NULL) SELECT customer_id, email_norm FROM ranked WHERE rn = 1;',
            ],
            solution: `WITH ranked AS (
  SELECT customer_id,
         lower(btrim(email)) AS email_norm,
         row_number() OVER (
           PARTITION BY lower(btrim(email))
           ORDER BY signup_date, customer_id
         ) AS rn
  FROM customers
  WHERE email IS NOT NULL
)
SELECT customer_id, email_norm
FROM ranked
WHERE rn = 1;`,
            solutionExplanation: md`Partitioning by the normalised key puts all spellings of one email into one window; ordering by signup date (then id) makes the oldest account row 1. Six emails in this dataset have two customer rows, so the result has six fewer rows than there are non-NULL emails. \`DISTINCT ON (lower(btrim(email))) … ORDER BY lower(btrim(email)), signup_date, customer_id\` is the PostgreSQL shortcut for the same thing.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'One surviving customer per normalised email',
                expected:
                  'SELECT DISTINCT ON (lower(btrim(email))) customer_id, lower(btrim(email)) FROM customers WHERE email IS NOT NULL ORDER BY lower(btrim(email)), signup_date, customer_id',
              },
            ],
            tags: ['sql-window-functions', 'sql-dedup', 'data-quality'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-topn-ties',
              prompt: 'You need "the top 3 reps per region, and if several reps tie for 3rd place, include all of them". Which function do you filter on?',
              options: ['rank() <= 3', 'row_number() <= 3', 'ntile(3) = 1', 'lag() <= 3'],
              answer: 0,
              explanation:
                'rank() (or dense_rank()) gives tied rows the same number, so everyone tied for 3rd has rank 3 and passes the filter. row_number() would cut ties arbitrarily; ntile splits into equal-sized buckets; lag returns a previous value, not a position.',
              tags: ['sql-top-n', 'sql-ranking'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-dedup-tiebreak',
              prompt: '`row_number() OVER (PARTITION BY email ORDER BY updated_at DESC)` always keeps the same survivor on every run, even when two rows share the same updated_at.',
              answer: false,
              explanation:
                'When the ORDER BY has ties, which tied row gets number 1 is unspecified and can change between runs or after a VACUUM. Add a unique tie-breaker such as the primary key.',
              tags: ['sql-dedup'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Pattern 3 — Gaps and islands

An **island** is a run of consecutive values (days with sales, sequential invoice numbers, minutes a sensor was online); a **gap** is a missing stretch between islands. Questions: "What was our longest streak of days with orders?", "Which invoice numbers are missing?".

The classic trick: in a sequence of consecutive days, **day − row_number** is constant within an island and jumps between islands.

| day | row_number | day − row_number (days) | island |
|---|---|---|---|
| Jan 05 | 1 | Jan 04 | A |
| Jan 06 | 2 | Jan 04 | A |
| Jan 07 | 3 | Jan 04 | A |
| Jan 11 | 4 | Jan 07 | B |
| Jan 12 | 5 | Jan 07 | B |

\`\`\`sql
WITH days AS (
  SELECT DISTINCT order_ts::date AS day FROM orders
),
grouped AS (
  SELECT day, day - (row_number() OVER (ORDER BY day))::int AS island
  FROM days
)
SELECT min(day) AS streak_start, max(day) AS streak_end, count(*) AS days
FROM grouped
GROUP BY island
ORDER BY streak_start;
\`\`\`

Two requirements: the values must be **distinct** (hence \`DISTINCT\`) and **evenly spaced** when consecutive (days, integers). For irregular data use the **LAG version**: flag a row as a new island when \`value − lag(value) <> step\`, then take a running \`sum\` of the flags as the island id — exactly the technique of the next pattern.

**Gaps** are the complement: \`lead(day) OVER (ORDER BY day)\` gives the next existing day; where \`next_day − day > 1\`, the gap runs from \`day + 1\` to \`next_day − 1\`.

\`\`\`mermaid
flowchart LR
  A["Jan 05–07<br/>island A"] -- "gap Jan 08–10" --> B["Jan 11–12<br/>island B"]
\`\`\`
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-gaps-islands',
            title: 'Long order streaks in 2025',
            prompt: md`Marketing wants to celebrate momentum: find every streak of **at least 7 consecutive calendar days in 2025** on which at least one order was placed. Return **streak_start**, **streak_end** and **days**, ordered by streak_start.

The starter lists the order days but doesn't group them into islands.`,
            starter: `WITH days AS (
  SELECT DISTINCT order_ts::date AS day
  FROM orders
  WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01'
)
SELECT day AS streak_start, day AS streak_end, 1 AS days
FROM days
ORDER BY day;`,
            hints: [
              'Within a streak, day minus its row_number (ordered by day) is the same date.',
              'Add a CTE: SELECT day, day - (row_number() OVER (ORDER BY day))::int AS island FROM days.',
              'GROUP BY island, return min(day), max(day), count(*), and keep HAVING count(*) >= 7.',
            ],
            solution: `WITH days AS (
  SELECT DISTINCT order_ts::date AS day
  FROM orders
  WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01'
),
grouped AS (
  SELECT day,
         day - (row_number() OVER (ORDER BY day))::int AS island
  FROM days
)
SELECT min(day) AS streak_start,
       max(day) AS streak_end,
       count(*) AS days
FROM grouped
GROUP BY island
HAVING count(*) >= 7
ORDER BY streak_start;`,
            solutionExplanation: md`Subtracting the row number from consecutive dates yields the same "anchor" date for every day in a run, so grouping by it collects each island. \`DISTINCT\` is essential: two orders on one day would otherwise consume two row numbers and break the arithmetic. \`HAVING\` filters islands after grouping. The same query with \`HAVING count(*) >= 1\` and \`ORDER BY days DESC LIMIT 1\` answers "longest streak ever".`,
            difficulty: 'advanced',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'All 7+ day streaks in 2025',
                expected:
                  "WITH d AS (SELECT DISTINCT order_ts::date AS day FROM orders WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01'), f AS (SELECT day, CASE WHEN day - lag(day) OVER (ORDER BY day) = 1 THEN 0 ELSE 1 END AS new_island FROM d), g AS (SELECT day, sum(new_island) OVER (ORDER BY day) AS island FROM f) SELECT min(day), max(day), count(*) FROM g GROUP BY island HAVING count(*) >= 7 ORDER BY 1",
                ordered: true,
              },
            ],
            tags: ['sql-window-functions', 'sql-gaps-islands'],
          },
        },
        {
          type: 'text',
          md: md`
## Pattern 4 — Sessionization

Web and app analytics group a user's events into **sessions**: a session ends after a period of inactivity, conventionally **30 minutes**. Raw events don't come with reliable session ids (server-side events, offline clients, buggy SDKs), so data teams compute them:

\`\`\`sql
WITH flagged AS (
  SELECT user_id, event_id, event_ts,
         CASE
           WHEN lag(event_ts) OVER w IS NULL                          THEN 1  -- user's first event
           WHEN event_ts - lag(event_ts) OVER w > INTERVAL '30 minutes' THEN 1  -- long gap
           ELSE 0
         END AS is_new_session
  FROM events
  WINDOW w AS (PARTITION BY user_id ORDER BY event_ts, event_id)
)
SELECT user_id, event_id, event_ts,
       sum(is_new_session) OVER (PARTITION BY user_id ORDER BY event_ts, event_id) AS session_no
FROM flagged;
\`\`\`

\`\`\`mermaid
flowchart LR
  E1["09:00 page_view<br/>flag 1 → session 1"] --> E2["09:05 add_to_cart<br/>flag 0 → session 1"]
  E2 --> E3["09:12 checkout<br/>flag 0 → session 1"]
  E3 -- "gap 3h" --> E4["12:15 page_view<br/>flag 1 → session 2"]
\`\`\`

Step by step: \`lag\` gives each event the user's previous timestamp; a \`CASE\` turns "first event or long gap" into a 1/0 flag; a **running sum of the flags** numbers the sessions. "Flag + running sum" is the general recipe for turning *change points* into *group ids* — it also solves gaps-and-islands on irregular data.

Once you have \`session_no\`, everything else is aggregation: session length (\`max − min\` of event_ts), events per session, conversion (did the session contain a \`purchase\`?), bounce rate (sessions with one event).
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-sessionize',
            title: 'Sessions per user',
            prompt: md`Using the **analytics** dataset, ignore the unreliable \`session_id\` column and compute sessions yourself: a new session starts at a user's **first event**, or when **more than 30 minutes** have passed since **that user's** previous event (order events by \`event_ts\`, then \`event_id\`). Return **user_id** and **sessions** (the number of sessions) for every user who has events.

The starter is almost right — but its LAG compares each event with the previous event of *anyone*.`,
            starter: `WITH gaps AS (
  SELECT user_id, event_ts,
         lag(event_ts) OVER (ORDER BY event_ts, event_id) AS prev_ts
  FROM events
)
SELECT user_id,
       count(*) FILTER (WHERE prev_ts IS NULL OR event_ts - prev_ts > INTERVAL '30 minutes') AS sessions
FROM gaps
GROUP BY user_id;`,
            hints: [
              'The previous event must be the same user\'s previous event.',
              'Add PARTITION BY user_id to the window used by lag().',
              "lag(event_ts) OVER (PARTITION BY user_id ORDER BY event_ts, event_id) AS prev_ts — the FILTER then counts session starts per user.",
            ],
            solution: `WITH gaps AS (
  SELECT user_id, event_ts,
         lag(event_ts) OVER (PARTITION BY user_id ORDER BY event_ts, event_id) AS prev_ts
  FROM events
)
SELECT user_id,
       count(*) FILTER (WHERE prev_ts IS NULL OR event_ts - prev_ts > INTERVAL '30 minutes') AS sessions
FROM gaps
GROUP BY user_id;`,
            solutionExplanation: md`Counting **session starts** gives the number of sessions, so you don't even need the running sum here — you'd add it when you need a session number on every event. Partitioning by user is what makes "previous event" mean *this user's* previous event; without it, a busy app interleaves users and almost nobody's gap exceeds 30 minutes. Duplicate events (same timestamp) produce a gap of zero and correctly stay in the same session.`,
            difficulty: 'advanced',
            datasets: ['analytics'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Session count per user (30-minute inactivity rule)',
                expected:
                  "SELECT e.user_id, count(*) FROM events e WHERE NOT EXISTS (SELECT 1 FROM events p WHERE p.user_id = e.user_id AND (p.event_ts, p.event_id) < (e.event_ts, e.event_id) AND p.event_ts >= e.event_ts - INTERVAL '30 minutes') GROUP BY e.user_id",
              },
            ],
            tags: ['sql-window-functions', 'sql-sessionization'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-islands-distinct',
              prompt: 'In the "day − row_number()" islands trick, why must the days be DISTINCT first?',
              options: [
                'A repeated day consumes an extra row number, shifting the difference and splitting an island',
                'row_number() rejects duplicate values',
                'GROUP BY cannot group dates',
                'DISTINCT makes the query use an index',
              ],
              answer: 0,
              explanation:
                'Two rows for Jan 6 get row numbers 2 and 3, so Jan 6 − 3 and Jan 7 − 4 no longer equal Jan 5 − 1: the arithmetic breaks. row_number accepts duplicates and GROUP BY groups dates fine; DISTINCT has nothing to do with index use here.',
              tags: ['sql-gaps-islands'],
            },
            {
              kind: 'fill',
              id: 'p3-q-session-runsum',
              prompt: 'To turn 1/0 "new session" flags into a session number on every event, take a running ___ of the flags per user.',
              answers: [['sum', 'total', 'sum()']],
              explanation:
                'sum(flag) OVER (PARTITION BY user_id ORDER BY event_ts, event_id) increases by one at each session start, so every event carries its session number. This "flag + running sum" trick turns change points into group ids.',
              tags: ['sql-sessionization'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Not every aggregate works as a window',
          md: md`PostgreSQL doesn't support \`count(DISTINCT x) OVER (…)\` ("DISTINCT is not implemented for window functions"). For a cumulative distinct count, flag the first occurrence of each value with \`row_number() OVER (PARTITION BY x ORDER BY ts) = 1\` and take a running sum of the flags — the same flag-and-sum recipe again.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

- **Top-N**: "top 10 products per category" feeds for the homepage; "latest status per order" from a status-history table (N = 1).
- **Dedup**: every ingestion layer (bronze → silver) deduplicates API pages, CDC versions and retried events with \`row_number() … = 1\`. dbt projects often have a reusable macro for exactly this.
- **Gaps and islands**: SLA reports ("longest outage"), subscription periods merged from overlapping contracts, missing invoice numbers for auditors, user streaks in gamified apps.
- **Sessionization**: web analytics (sessions, bounce rate, time on site), IoT (machine runs), fraud (bursts of transactions).

In the PySpark phase you'll implement the same four patterns with \`Window.partitionBy(...).orderBy(...)\` — the logic is identical, only the syntax changes.
`,
        },
      ],
      commonMistakes: [
        'Applying LIMIT to the final result when the limit should be per group.',
        'Using row_number() when ties should be included (or rank() when exactly N rows are required).',
        'Deduplicating without a tie-breaker, so the surviving row changes between runs.',
        'Running the gaps-and-islands trick on non-distinct values.',
        'Forgetting PARTITION BY user_id when sessionizing.',
        'Deleting duplicate parent rows that child tables still reference.',
      ],
      troubleshooting: [
        { problem: 'Top-N query returns more than N rows for some groups', fix: 'You filtered on rank()/dense_rank() and there are ties. Use row_number() with a tie-breaker if exactly N rows are required.' },
        { problem: 'ERROR: DISTINCT is not implemented for window functions', fix: 'Replace count(DISTINCT x) OVER (...) with a running sum of first-occurrence flags.' },
        { problem: 'Every event ends up in its own session', fix: 'Check the interval comparison (> INTERVAL \'30 minutes\', not 30 seconds) and that the timestamps are timestamptz rather than text.' },
      ],
      references: [
        { title: 'PostgreSQL: Window Functions (row_number, rank, lag, lead)', url: 'https://www.postgresql.org/docs/current/functions-window.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL Tutorial: Window Functions', url: 'https://www.postgresql.org/docs/current/tutorial-window.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: SELECT — DISTINCT ON', url: 'https://www.postgresql.org/docs/current/sql-select.html#SQL-DISTINCT', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Spark SQL: Window Functions (same patterns at scale)', url: 'https://spark.apache.org/docs/latest/sql-ref-syntax-qry-select-window.html', publisher: 'Apache Software Foundation' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-jsonb',
      title: 'Querying semi-structured data with JSONB',
      summary: 'Land raw API payloads in PostgreSQL, extract typed fields, unnest arrays, and decide what should become real columns.',
      minutes: 65,
      objectives: [
        'Explain json vs jsonb and when JSON in a relational database is appropriate',
        'Extract values with ->, ->>, #> and #>> and cast them to proper types',
        'Filter with containment (@>) and key-existence (?) operators',
        'Unnest JSON arrays with jsonb_array_elements and jsonb_to_recordset',
        'Index JSONB and recognise when fields should be promoted to columns',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why JSON in a relational database?

Data engineers ingest a lot of JSON: webhooks from a shop platform, payment-provider events, REST API pages, app analytics events whose \`properties\` differ per event type. Forcing every payload into fixed columns **at ingestion** is fragile — the provider adds a field and your load breaks. The modern ELT approach is:

1. **Land** the raw payload as-is in a \`jsonb\` column (the *bronze* / raw layer), with metadata like \`received_at\`.
2. **Extract** the fields you need into typed columns in a cleaned model (*silver*), with SQL.
3. Keep the raw JSON so you can re-extract when requirements change.

PostgreSQL has two JSON types:

| | \`json\` | \`jsonb\` |
|---|---|---|
| Storage | exact input text | decomposed binary format |
| Key order / duplicate keys / whitespace | preserved | not preserved (last duplicate wins) |
| Processing speed | re-parsed on every access | fast |
| Indexing (GIN), containment \`@>\` | no | yes |

Use **\`jsonb\`** unless you must keep the exact original text (e.g. to verify a signature). In the exercises below, \`raw_shop_orders\` holds webhook payloads like this:

\`\`\`json
{
  "order_ref": "SH-1001",
  "currency": "EUR",
  "total": "59.90",
  "customer": { "email": "ana@example.com", "country": "PT" },
  "line_items": [
    { "sku": "EL-1003", "qty": 1, "price": "39.90" },
    { "sku": "BK-2001", "qty": 2, "price": "10.00" }
  ],
  "tags": ["gift"]
}
\`\`\`

## Extracting values

| Operator | Returns | Example | Result |
|---|---|---|---|
| \`->\` | jsonb | \`payload->'customer'\` | \`{"email": …, "country": "PT"}\` |
| \`->>\` | text | \`payload->>'currency'\` | \`EUR\` |
| \`#>\` | jsonb at a path | \`payload#>'{customer,country}'\` | \`"PT"\` (a JSON string) |
| \`#>>\` | text at a path | \`payload#>>'{customer,country}'\` | \`PT\` |
| \`->\` with an int | array element (0-based) | \`payload->'line_items'->0\` | first item |

Rules that prevent most bugs:

- **\`->\` keeps JSON, \`->>\` gives text.** Chain \`->\` through objects and finish with \`->>\`: \`payload->'customer'->>'email'\`.
- **Compare text with text.** \`payload->'currency' = 'EUR'\` tries to parse \`'EUR'\` as JSON and fails ("invalid input syntax for type json"); use \`payload->>'currency' = 'EUR'\`.
- **Cast extracted text to real types**: \`(payload->>'total')::numeric(10,2)\`, \`(payload->>'qty')::int\`, \`(payload->>'created')::timestamptz\`. Note that APIs are inconsistent: \`"total": "59.90"\` (a string) and \`"total": 120.5\` (a number) both come out of \`->>\` as text, and both cast to numeric.
- **Missing key → SQL NULL.** So does a JSON \`null\` when extracted with \`->>\`. With \`->\`, a JSON null is the jsonb value \`null\`, which is **not** SQL NULL — \`payload->'email' IS NULL\` is false for \`{"email": null}\`.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-jsonb-extract',
            title: 'Flatten the webhook payloads',
            prompt: md`The table \`raw_shop_orders(id, received_at, payload jsonb)\` holds storefront webhooks. Build the first "silver" query: for **EUR** orders only, return **order_ref** (text), **email** (the customer's email, text) and **total** as \`numeric(10,2)\`.

Payloads are inconsistent — one total is a JSON number, one customer has no email key, one has \`"email": null\` — your query must handle all of them (missing emails become NULL).`,
            starter: `SELECT payload->'order_ref'             AS order_ref,
       payload->'customer'->'email'     AS email,
       payload->'total'                 AS total
FROM raw_shop_orders
WHERE payload->'currency' = 'EUR';`,
            hints: [
              '-> returns jsonb; ->> returns text. Comparisons with a string literal need text.',
              "Use payload->>'currency' = 'EUR', and finish each path with ->> (payload->'customer'->>'email').",
              "Cast the total: (payload->>'total')::numeric(10,2) AS total",
            ],
            solution: `SELECT payload->>'order_ref'                  AS order_ref,
       payload->'customer'->>'email'          AS email,
       (payload->>'total')::numeric(10,2)     AS total
FROM raw_shop_orders
WHERE payload->>'currency' = 'EUR';`,
            solutionExplanation: md`\`->>\` returns text, so \`'EUR'\` is compared as text and the order_ref/email columns come out as plain strings rather than JSON strings with quotes. Both the string \`"59.90"\` and the number \`120.5\` become text under \`->>\` and cast cleanly to numeric. A missing \`email\` key and an explicit JSON \`null\` both become SQL NULL with \`->>\`. In a real pipeline this query becomes a view or dbt model over the raw table.`,
            difficulty: 'beginner',
            datasets: [],
            setup: RAW_SHOP_ORDERS,
            checks: [
              {
                type: 'resultMatches',
                name: 'EUR orders with typed fields',
                expected:
                  "SELECT payload#>>'{order_ref}', payload#>>'{customer,email}', (payload#>>'{total}')::numeric(10,2) FROM raw_shop_orders WHERE payload @> '{\"currency\": \"EUR\"}'",
              },
            ],
            tags: ['sql-jsonb'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-jsonb-arrow',
              prompt: 'For `payload = \'{"customer": {"country": "PT"}}\'`, what does `payload->\'customer\'->\'country\'` return?',
              options: [
                'The jsonb string "PT" (with quotes)',
                'The text PT (without quotes)',
                'SQL NULL',
                'An error, because -> cannot be chained',
              ],
              answer: 0,
              explanation:
                '-> always returns jsonb, so the result is the JSON string "PT". Use ->> for the last step to get text PT. Chaining -> through nested objects is normal.',
              tags: ['sql-jsonb'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-jsonb-null',
              prompt: "For a payload `{\"email\": null}`, the condition `payload->'email' IS NULL` is true.",
              answer: false,
              explanation:
                "-> returns the jsonb value null, which is a real (non-NULL) SQL value. `payload->>'email' IS NULL` is true, because ->> converts JSON null to SQL NULL. Use jsonb_typeof(payload->'email') = 'null' to detect explicit JSON nulls.",
              tags: ['sql-jsonb', 'sql-null'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Filtering: containment and key existence

\`\`\`sql
WHERE payload @> '{"currency": "EUR"}'          -- contains this sub-document
WHERE payload @> '{"tags": ["vip"]}'            -- array contains "vip"
WHERE payload ? 'test'                          -- top-level key exists
WHERE payload->'customer' ? 'email'             -- nested key exists
WHERE payload ?| array['coupon', 'discount']     -- any of these keys exist
WHERE NOT (payload @> '{"test": true}')          -- exclude test orders
\`\`\`

Containment (\`@>\`) is the most important: it's expressive *and* it can use a **GIN index**:

\`\`\`sql
CREATE INDEX raw_shop_orders_payload_gin ON raw_shop_orders USING gin (payload jsonb_path_ops);
\`\`\`

\`jsonb_path_ops\` indexes are smaller and faster for \`@>\`; the default \`jsonb_ops\` also supports the key-existence operators. For a single field you filter on constantly, an **expression B-tree index** is better: \`CREATE INDEX ON raw_shop_orders ((payload->>'order_ref'));\` — and at that point, ask whether it should simply be a column.

## Unnesting arrays

Line items are an **array inside each row**. To aggregate them you need **one row per element** — unnesting:

\`\`\`sql
SELECT r.payload->>'order_ref' AS order_ref,
       li->>'sku'              AS sku,
       (li->>'qty')::int       AS qty
FROM raw_shop_orders r
CROSS JOIN LATERAL jsonb_array_elements(r.payload->'line_items') AS li;
\`\`\`

- \`jsonb_array_elements(arr)\` returns one jsonb row per element (\`jsonb_array_elements_text\` for arrays of scalars like \`tags\`). Add \`WITH ORDINALITY\` to get the position: \`… WITH ORDINALITY AS li(item, line_no)\`.
- Set-returning functions in \`FROM\` are implicitly \`LATERAL\`, so \`FROM raw_shop_orders r, jsonb_array_elements(r.payload->'line_items') li\` also works. An order whose array is empty or missing disappears from a cross join — use \`LEFT JOIN LATERAL … ON true\` to keep it.
- \`jsonb_to_recordset(arr) AS x(sku text, qty int, price numeric)\` unnests an array of objects **straight into typed columns** — concise and self-documenting.
- \`jsonb_each(obj)\` / \`jsonb_object_keys(obj)\` turn an object's keys into rows — useful for profiling which keys actually occur.

\`\`\`mermaid
flowchart LR
  R["1 row: SH-1003<br/>line_items: [EL-1003 ×2, HK-3004 ×1]"] --> U["jsonb_array_elements"]
  U --> L1["SH-1003 · EL-1003 · 2"]
  U --> L2["SH-1003 · HK-3004 · 1"]
\`\`\`
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-jsonb-explode',
            title: 'Units and revenue per SKU from nested line items',
            prompt: md`From \`raw_shop_orders\`, compute per **sku**: **units** (total \`qty\`) and **revenue** (sum of \`qty × price\`, as \`numeric(10,2)\`), across all line items of all orders **except test orders** (payloads with \`"test": true\`; most payloads have no \`test\` key at all, one has \`"test": false\`). Ignore currencies for this exercise. Order by sku.

The starter only looks at the first line item of each order.`,
            starter: `SELECT payload->'line_items'->0->>'sku'             AS sku,
       sum((payload->'line_items'->0->>'qty')::int)   AS units
FROM raw_shop_orders
GROUP BY 1
ORDER BY 1;`,
            hints: [
              'Unnest the array first: CROSS JOIN LATERAL jsonb_array_elements(r.payload->\'line_items\') AS li — then li is one line item.',
              'Exclude test orders with WHERE NOT (r.payload @> \'{"test": true}\') — this keeps payloads with no test key and with "test": false.',
              "SELECT li->>'sku' AS sku, sum((li->>'qty')::int) AS units, sum((li->>'qty')::int * (li->>'price')::numeric)::numeric(10,2) AS revenue … GROUP BY 1 ORDER BY 1",
            ],
            solution: `SELECT li->>'sku'                                                   AS sku,
       sum((li->>'qty')::int)                                         AS units,
       sum((li->>'qty')::int * (li->>'price')::numeric)::numeric(10,2) AS revenue
FROM raw_shop_orders r
CROSS JOIN LATERAL jsonb_array_elements(r.payload->'line_items') AS li
WHERE NOT (r.payload @> '{"test": true}')
GROUP BY 1
ORDER BY 1;`,
            solutionExplanation: md`Unnesting turns each order into one row per line item, so \`GROUP BY sku\` sees every item. The containment filter excludes only payloads that explicitly say \`"test": true\`; a filter like \`payload->>'test' = 'false'\` would wrongly drop all the orders that have no test key (NULL). This query is the heart of turning an API's nested document into a fact table of order lines.`,
            difficulty: 'intermediate',
            datasets: [],
            setup: RAW_SHOP_ORDERS,
            checks: [
              {
                type: 'resultMatches',
                name: 'Units and revenue per SKU without test orders',
                expected:
                  "SELECT x.sku, sum(x.qty), sum(x.qty * x.price)::numeric(10,2) FROM raw_shop_orders r, jsonb_to_recordset(r.payload->'line_items') AS x(sku text, qty int, price numeric) WHERE coalesce((r.payload->>'test')::boolean, false) = false GROUP BY x.sku ORDER BY x.sku",
                ordered: true,
              },
            ],
            tags: ['sql-jsonb', 'sql-lateral'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-jsonb-empty-array',
              prompt:
                'Order SH-2000 has `"line_items": []`. What happens to it in `FROM raw_shop_orders r CROSS JOIN LATERAL jsonb_array_elements(r.payload->\'line_items\') li`?',
              options: [
                'It disappears, because the function returns no rows for it',
                'It appears once with li = NULL',
                'The query fails with an error',
                'It appears once with li = []',
              ],
              answer: 0,
              explanation:
                'A cross join with zero rows on one side produces zero rows. Use LEFT JOIN LATERAL jsonb_array_elements(…) li ON true to keep orders without items (li is then NULL). An empty array is valid input, so there is no error.',
              tags: ['sql-jsonb', 'sql-lateral'],
            },
            {
              kind: 'fill',
              id: 'p3-q-jsonb-contains',
              prompt: "The containment operator that tests whether `payload` includes the sub-document `'{\"currency\": \"EUR\"}'` is ___.",
              answers: [['@>']],
              explanation:
                '@> ("contains") is true when the right-hand JSON is contained in the left one; <@ is the reverse. Containment can use a GIN index, which is why it is the preferred way to filter JSONB.',
              tags: ['sql-jsonb'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Building JSON (the other direction)

APIs and exports often need JSON **out** of the database:

\`\`\`sql
SELECT c.customer_id,
       jsonb_build_object(
         'name',   c.first_name || ' ' || c.last_name,
         'orders', jsonb_agg(jsonb_build_object('id', o.order_id, 'status', o.status)
                             ORDER BY o.order_ts)
       ) AS doc
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id
GROUP BY c.customer_id;
\`\`\`

\`jsonb_build_object\`, \`jsonb_agg\`, \`to_jsonb(row)\` and \`jsonb_set\` (update one path) cover most needs. For complex filtering *inside* documents, PostgreSQL also implements the SQL/JSON path language: \`jsonb_path_query(payload, '$.line_items[*] ? (@.qty > 1).sku')\` returns the SKUs bought more than once per order.

## When JSONB is the wrong choice

JSONB is flexible, and flexibility has costs:

- **No types or constraints** — nothing stops \`"qty": "two"\`. Columns give you \`NOT NULL\`, \`CHECK\` and foreign keys (Module 5).
- **Weak statistics** — the planner can't estimate how many rows match \`payload->>'country' = 'PT'\` as well as for a column, so plans get worse.
- **Bigger and slower** — keys are stored in every row; updating one key rewrites the whole document.

Guideline: anything you **join on, filter on routinely, aggregate, or must validate** becomes a real column (or a generated column: \`order_ref text GENERATED ALWAYS AS (payload->>'order_ref') STORED\`). Keep JSONB for the raw landing copy and for genuinely variable attributes — event properties, product attributes that differ per category, rarely-used metadata.
`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Using JSONB to avoid designing a schema',
          md: md`"Let's just store everything as JSON, it's flexible" is how teams end up with five spellings of the same key (\`customerId\`, \`customer_id\`, \`CustomerID\`…) and dashboards that silently miss data. JSONB is great for **landing** data; your **modelled** layer still deserves real columns, types and constraints.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

A typical e-commerce data team receives order, refund and fulfilment **webhooks** from its shop platform and payment provider. A small ingestion service writes each payload into \`raw_*\` tables (\`id\`, \`received_at\`, \`payload jsonb\`). Then SQL models:

1. Extract and cast top-level fields (order id, currency, totals, timestamps) into a \`stg_orders\` model.
2. Unnest \`line_items\` into \`stg_order_lines\` with \`jsonb_array_elements … WITH ORDINALITY\` to keep the line number.
3. Deduplicate retries with the \`row_number()\` pattern on the provider's event id.
4. Monitor schema drift: a daily query over \`jsonb_object_keys(payload)\` lists keys never seen before — an early warning that the provider changed its API.

The same skills carry to warehouses: Snowflake's \`VARIANT\` with \`FLATTEN\`, BigQuery's \`JSON\` type with \`UNNEST\`, and Spark's \`from_json\` + \`explode\` all implement this pattern.
`,
        },
      ],
      commonMistakes: [
        "Comparing jsonb with a text literal (`payload->'currency' = 'EUR'`) instead of using ->>.",
        'Forgetting to cast extracted text before arithmetic or numeric comparison (text comparison sorts "100" before "9").',
        "Testing `payload->'x' IS NULL` to find JSON nulls — it is only true when the key is missing.",
        'Cross-joining with jsonb_array_elements and silently losing rows whose array is empty or missing.',
        "Filtering test records with `->>'test' = 'false'`, which also drops rows that have no test key.",
        'Leaving frequently filtered or joined attributes inside JSONB instead of promoting them to columns.',
      ],
      troubleshooting: [
        { problem: 'ERROR: invalid input syntax for type json', fix: "You compared a jsonb value with a plain string. Use ->> to extract text, or write a JSON literal: payload->'currency' = '\"EUR\"'." },
        { problem: 'ERROR: cannot extract elements from a scalar / an object', fix: 'jsonb_array_elements was called on something that is not an array for some rows. Guard with WHERE jsonb_typeof(payload->\'line_items\') = \'array\'.' },
        { problem: 'ERROR: operator does not exist: text > integer', fix: "->> returns text. Cast before comparing: (payload->>'qty')::int > 1." },
        { problem: 'Containment queries are slow on a large table', fix: 'Create a GIN index (USING gin (payload jsonb_path_ops)) and make sure the query uses @> rather than ->> comparisons.' },
      ],
      references: [
        { title: 'PostgreSQL: JSON Types (json vs jsonb, containment, indexing)', url: 'https://www.postgresql.org/docs/current/datatype-json.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: JSON Functions and Operators', url: 'https://www.postgresql.org/docs/current/functions-json.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: GIN Indexes', url: 'https://www.postgresql.org/docs/current/gin.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Generated Columns', url: 'https://www.postgresql.org/docs/current/ddl-generated-columns.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p3-q-m4-scalar-zero',
      prompt: 'A scalar subquery in `WHERE price > (SELECT max(price) FROM products WHERE category = \'Garden\')` finds no Garden products. What does the outer query return?',
      options: ['No rows, because the subquery yields NULL and the comparison is UNKNOWN', 'All products', 'An error: subquery returned no rows', 'Products priced above 0'],
      answer: 0,
      explanation: 'max() over zero rows is NULL; price > NULL is UNKNOWN, so WHERE keeps nothing. No error is raised for zero rows.',
      tags: ['sql-subqueries', 'sql-null'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m4-cte-readonce',
      prompt: 'A CTE referenced twice in the same query is, by default, computed once and reused in PostgreSQL 12+.',
      answer: true,
      explanation: 'Multi-reference CTEs are materialised by default (you can force inlining with NOT MATERIALIZED). Single-reference, side-effect-free CTEs are inlined.',
      tags: ['sql-ctes'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m4-recursive-stop',
      prompt: 'When does a recursive CTE stop iterating?',
      options: [
        'When the recursive term produces no new rows',
        'After exactly as many iterations as the anchor has rows',
        'When the result exceeds work_mem',
        'After 100 iterations by default',
      ],
      answer: 0,
      explanation: 'Iteration continues while the recursive term yields rows. There is no built-in iteration limit — a missing stop condition loops until a timeout or resource limit hits.',
      tags: ['sql-recursive-cte'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m4-cycle',
      prompt: 'PostgreSQL 14+ can detect loops in recursive queries with the standard ___ clause, e.g. `CYCLE emp_id SET is_cycle USING path`.',
      answers: [['CYCLE']],
      explanation: 'The CYCLE clause tracks visited values and marks rows that close a loop, stopping the recursion on that branch.',
      tags: ['sql-recursive-cte'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m4-window-vs-group',
      prompt: 'Table `orders` has 1,200 rows in 3 channels. How many rows does `SELECT channel, count(*) OVER (PARTITION BY channel) FROM orders` return?',
      options: ['1,200', '3', '1', '3,600'],
      answer: 0,
      explanation: 'Window functions never collapse rows: every order is returned, each annotated with its channel\'s count. GROUP BY channel would return 3 rows.',
      tags: ['sql-window-functions'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m4-default-frame',
      prompt: 'What is the default frame of `sum(amount) OVER (PARTITION BY account_id ORDER BY txn_ts)`?',
      options: [
        'RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW (including the current row\'s peers)',
        'ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING',
        'ROWS BETWEEN 1 PRECEDING AND CURRENT ROW',
        'The whole partition',
      ],
      answer: 0,
      explanation: 'With ORDER BY the default frame runs from the partition start to the current row and its peers (rows with equal txn_ts). Without ORDER BY it is the whole partition.',
      tags: ['sql-window-frames'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m4-rows-vs-range',
      prompt: '`ROWS BETWEEN 6 PRECEDING AND CURRENT ROW` over a daily table always covers exactly 7 calendar days.',
      answer: false,
      explanation: 'ROWS counts rows. If some days have no row, 7 rows span more than 7 days. Use RANGE BETWEEN INTERVAL \'6 days\' PRECEDING AND CURRENT ROW or fill gaps with a date spine.',
      tags: ['sql-window-frames'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m4-dedup',
      prompt: 'Which query keeps the latest version of each customer from a CDC staging table `stg(customer_id, updated_at, seq, …)`?',
      options: [
        '`… row_number() OVER (PARTITION BY customer_id ORDER BY updated_at DESC, seq DESC) AS rn … WHERE rn = 1`',
        '`SELECT DISTINCT * FROM stg`',
        '`SELECT customer_id, max(updated_at) FROM stg GROUP BY customer_id` (and nothing else)',
        '`… rank() OVER (ORDER BY updated_at DESC) … WHERE rank = 1`',
      ],
      answer: 0,
      explanation: 'Partition by the key, order by recency with a tie-breaker, keep row 1. DISTINCT * keeps every distinct version; the GROUP BY returns only the timestamp, not the row; rank() without PARTITION BY finds only the single latest row overall.',
      tags: ['sql-dedup', 'sql-window-functions'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m4-islands',
      prompt: 'Which expression is constant within a run of consecutive integers `n` (each appearing once)?',
      options: ['`n - row_number() OVER (ORDER BY n)`', '`n + row_number() OVER (ORDER BY n)`', '`lag(n) OVER (ORDER BY n)`', '`rank() OVER (ORDER BY n)`'],
      answer: 0,
      explanation: 'Both n and row_number increase by 1 per row inside a run, so their difference is constant and changes only when n jumps.',
      tags: ['sql-gaps-islands'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m4-jsonb-filter',
      prompt: 'Which filter can use a GIN index on `payload jsonb_path_ops` to find VIP orders?',
      options: [
        "`WHERE payload @> '{\"tags\": [\"vip\"]}'`",
        "`WHERE payload->>'tags' LIKE '%vip%'`",
        "`WHERE 'vip' = ANY (string_to_array(payload->>'tags', ','))`",
        "`WHERE payload::text ILIKE '%vip%'`",
      ],
      answer: 0,
      explanation: 'jsonb_path_ops GIN indexes support the containment operator @>. The other filters work on text derived from the document and require scanning every row (and the text-matching ones can match the wrong thing).',
      tags: ['sql-jsonb', 'sql-indexes'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m4-jsonb-columns',
      prompt: 'A field that is joined on and filtered on in most queries is a good candidate to promote from JSONB into a typed column.',
      answer: true,
      explanation: 'Columns give types, constraints, better planner statistics and simple indexes. Keep JSONB for raw landing data and genuinely variable attributes.',
      tags: ['sql-jsonb', 'data-modeling'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m4-unnest',
      prompt: 'To turn each element of a jsonb array into its own row, use the function ___.',
      answers: [['jsonb_array_elements', 'jsonb_array_elements()', 'jsonb_array_elements_text']],
      explanation: 'jsonb_array_elements returns one jsonb value per element (jsonb_array_elements_text for scalar arrays as text); jsonb_to_recordset unnests arrays of objects into typed columns.',
      tags: ['sql-jsonb'],
    },
  ],
  assignment: {
    title: 'Customer value leaderboard',
    md: md`
The CRM team wants a **leaderboard of the top 3 customers by lifetime value in each country**, to invite them to a loyalty programme. Build it in one query, as a CTE pipeline:

1. **order_totals** — one row per order, net value \`sum(quantity × unit_price × (1 − discount))\`, only orders whose status is **not** \`cancelled\` or \`returned\`.
2. **ltv** — one row per customer: customer_id, country, lifetime_value.
3. **ranked** — add \`country_rank\` with \`dense_rank()\` by lifetime_value (highest first) within each country, and the customer's **share of the country's total lifetime value** in percent (over *all* customers of that country, not only the top 3).
4. Final query — keep \`country_rank <= 3\`.

Return **customer_id**, **country**, **lifetime_value** (rounded to 2 decimals), **country_rank** and **share_of_country_pct** (rounded to 1 decimal), ordered by country, country_rank, customer_id.

When it passes, write two sentences in your notes: why the share must be computed *before* filtering to the top 3, and why \`dense_rank\` may return more than three customers for a country.
`,
    exercise: {
      kind: 'sql',
      id: 'p3-ex-m4-assignment-ltv-leaderboard',
      title: 'Top 3 customers per country by lifetime value',
      prompt: md`Build the leaderboard described in the assignment: **customer_id**, **country**, **lifetime_value** (2 decimals), **country_rank** (dense_rank within the country) and **share_of_country_pct** (1 decimal, share of the whole country's lifetime value), keeping country_rank ≤ 3, ordered by country, country_rank, customer_id. Exclude cancelled and returned orders.`,
      starter: `WITH order_totals AS (
  SELECT o.order_id, o.customer_id,
         sum(${NET_LINE}) AS total
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status NOT IN ('cancelled', 'returned')
  GROUP BY o.order_id, o.customer_id
)
SELECT customer_id, sum(total) AS lifetime_value
FROM order_totals
GROUP BY customer_id;`,
      hints: [
        'Add an ltv CTE that joins order_totals to customers and groups by customer_id, country.',
        'In a ranked CTE: dense_rank() OVER (PARTITION BY country ORDER BY lifetime_value DESC) and 100 * lifetime_value / sum(lifetime_value) OVER (PARTITION BY country).',
        'Filter country_rank <= 3 only in the final SELECT (after the share was computed), round the two numbers, and ORDER BY country, country_rank, customer_id.',
      ],
      solution: `WITH order_totals AS (
  SELECT o.order_id, o.customer_id,
         sum(${NET_LINE}) AS total
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status NOT IN ('cancelled', 'returned')
  GROUP BY o.order_id, o.customer_id
),
ltv AS (
  SELECT c.customer_id, c.country, sum(ot.total) AS lifetime_value
  FROM order_totals ot
  JOIN customers c ON c.customer_id = ot.customer_id
  GROUP BY c.customer_id, c.country
),
ranked AS (
  SELECT customer_id, country, lifetime_value,
         dense_rank() OVER (PARTITION BY country ORDER BY lifetime_value DESC) AS country_rank,
         100 * lifetime_value / sum(lifetime_value) OVER (PARTITION BY country) AS share
  FROM ltv
)
SELECT customer_id, country,
       round(lifetime_value, 2) AS lifetime_value,
       country_rank,
       round(share, 1)          AS share_of_country_pct
FROM ranked
WHERE country_rank <= 3
ORDER BY country, country_rank, customer_id;`,
      solutionExplanation: md`Each CTE has one grain: order → customer → ranked customer. The share is a window over **all** customers of the country, computed in \`ranked\` before the outer \`WHERE\` removes everyone below rank 3 — filtering first would make the top 3 always add up to 100 %. \`dense_rank\` gives tied customers the same rank, so a country can show more than three people when there is a tie, which is fair for a loyalty invitation.`,
      difficulty: 'advanced',
      datasets: ['ecommerce'],
      checks: [
        {
          type: 'resultMatches',
          name: 'Top-3 leaderboard per country with shares',
          expected: `WITH ltv AS (SELECT c.customer_id, c.country, sum(${NET_LINE}) AS v FROM customers c JOIN orders o ON o.customer_id = c.customer_id AND o.status NOT IN ('cancelled', 'returned') JOIN order_items oi ON oi.order_id = o.order_id GROUP BY c.customer_id, c.country), r AS (SELECT l.*, (SELECT count(DISTINCT l2.v) FROM ltv l2 WHERE l2.country = l.country AND l2.v > l.v) + 1 AS rk, 100 * l.v / (SELECT sum(l3.v) FROM ltv l3 WHERE l3.country = l.country) AS sh FROM ltv l) SELECT customer_id, country, round(v, 2), rk, round(sh, 1) FROM r WHERE rk <= 3 ORDER BY country, rk, customer_id`,
          ordered: true,
        },
      ],
      tags: ['sql-ctes', 'sql-window-functions', 'sql-top-n'],
    },
  },
};

export default m4;
