import type { Lesson } from '../../types';
import { md } from './md';

/** Lesson: set operations (UNION / INTERSECT / EXCEPT). Added in the Phase 3 audit (blueprint m3 lesson 2). */
const lesson: Lesson = {
  id: 'p3-set-operations',
  title: 'Set operations: UNION, INTERSECT and EXCEPT',
  summary: 'Stack, overlap and subtract whole result sets — the tool for reconciling two sources and building unified feeds.',
  minutes: 55,
  objectives: [
    'Explain the difference between combining tables sideways (JOIN) and combining result sets vertically (set operations)',
    'Use UNION ALL, UNION, INTERSECT and EXCEPT and predict whether duplicates survive',
    'Respect the rules: same column count, compatible types, names come from the first query',
    'Choose between EXCEPT / INTERSECT and NOT EXISTS / EXISTS and explain the NULL differences',
    'Apply set operations to real reconciliation, feed-building and conditional-pivot tasks',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## Why another way to combine data?

A **JOIN** puts columns from two tables *side by side*, row by row, using a key. But a data team constantly meets a different problem: two result sets with the **same shape** that must be **stacked, overlapped or subtracted**.

- Kestrel Goods keeps web orders and marketplace orders in separate load jobs. Finance wants *one* list of everything.
- Marketing exported "customers who opened the email" and "customers who clicked"; who did **both**?
- After a migration, an auditor asks "which order ids exist in the old system but **not** in the new one?"

None of these needs a key match; each treats a query result as a **set** of rows and applies set algebra. SQL gives you four operators:

| Operator | Result | Duplicates |
|---|---|---|
| \`A UNION ALL B\` | every row of A followed by every row of B | **kept** |
| \`A UNION B\` | rows in A or B | removed |
| \`A INTERSECT B\` | rows in **both** A and B | removed |
| \`A EXCEPT B\` | rows in A that are **not** in B | removed |

\`\`\`mermaid
flowchart LR
  A["Query A<br/>{1,2,3,3}"] --> U["UNION ALL → {1,2,3,3,3,4,5}"]
  B["Query B<br/>{3,4,5}"] --> U
  A --> I["INTERSECT → {3}"]
  B --> I
  A --> E["A EXCEPT B → {1,2}"]
  B --> E
\`\`\`

## The rules every set operation obeys

1. **Same number of columns** in both queries.
2. **Compatible types**, column by column (an integer can combine with a numeric; a date cannot combine with text without a cast).
3. **Column names come from the first query.** The second query's aliases are ignored — put your nice aliases on the first SELECT.
4. \`ORDER BY\` and \`LIMIT\` apply to the **whole** combined result and go at the very end. Inside a branch you must wrap it in parentheses.
5. Rows are compared **column by column, with NULLs treated as equal to each other** here (\`UNION\`, \`INTERSECT\`, \`EXCEPT\` use "IS NOT DISTINCT FROM" semantics). That is the opposite of \`=\`, and it matters, as you'll see below.

\`\`\`sql
-- One unified feed of "things that happened to an order"
SELECT 'order'   AS event_type, order_id, order_ts AS happened_at FROM orders   WHERE order_id <= 3
UNION ALL
SELECT 'payment' AS event_type, order_id, paid_ts                  FROM payments WHERE order_id <= 3
ORDER BY happened_at;
\`\`\`

The string literals \`'order'\` and \`'payment'\` are a standard trick: a constant column that records **which branch a row came from**. Without it you could not tell the two sources apart afterwards.
`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Default to UNION ALL',
      md: md`\`UNION\` must sort or hash the entire result to find duplicates — extra work, and often a **wrong** answer: if two different real events happen to look identical (two identical €9.99 payments on the same second), \`UNION\` silently merges them and your revenue drops. Use \`UNION ALL\` whenever the branches cannot overlap, or when duplicates are legitimate. Use \`UNION\` only when you have *decided* that deduplication is what you want.`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p3-ex-union-all-feed',
        title: 'One feed of order and payment events',
        prompt: md`For orders **1, 2 and 3**, build a single result with three columns **event_type**, **order_id**, **happened_at**: one row per order (\`event_type = 'order'\`, \`happened_at = order_ts\`) and one row per payment (\`event_type = 'payment'\`, \`happened_at = paid_ts\`). Sort by \`happened_at\`, then \`event_type\`.`,
        starter: `SELECT 'order' AS event_type, order_id, order_ts AS happened_at
FROM orders
WHERE order_id <= 3
ORDER BY happened_at, event_type;`,
        hints: [
          'Right now you only read the orders table. Payments live in another table with the same kind of information.',
          'Stack a second SELECT underneath with UNION ALL. It must also return exactly three columns of compatible types.',
          "Second branch: SELECT 'payment', order_id, paid_ts FROM payments WHERE order_id <= 3. Keep the ORDER BY at the very end.",
        ],
        solution: `SELECT 'order' AS event_type, order_id, order_ts AS happened_at
FROM orders
WHERE order_id <= 3
UNION ALL
SELECT 'payment', order_id, paid_ts
FROM payments
WHERE order_id <= 3
ORDER BY happened_at, event_type;`,
        solutionExplanation: md`Both branches return (text, integer, timestamptz), so \`UNION ALL\` can stack them. The column names come from the **first** branch, and the \`ORDER BY\` at the end sorts the combined result. \`UNION ALL\` (not \`UNION\`) is right because an order and a payment can never be "the same row", and we do not want any deduplication work.`,
        difficulty: 'beginner',
        datasets: ['ecommerce'],
        checks: [
          {
            type: 'resultMatches',
            name: 'Orders and payments stacked, in time order',
            ordered: true,
            expected: `SELECT 'order', order_id, order_ts FROM orders WHERE order_id <= 3 UNION ALL SELECT 'payment', order_id, paid_ts FROM payments WHERE order_id <= 3 ORDER BY 3, 1`,
          },
        ],
        tags: ['sql-set-operations', 'sql-union'],
      },
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p3-q-union-vs-all',
          prompt: 'Query A returns the ids (1, 2, 2) and query B returns (2, 3). What does `A UNION ALL B` return, and what does `A UNION B` return?',
          options: [
            'UNION ALL: 1,2,2,2,3 — UNION: 1,2,3',
            'UNION ALL: 1,2,3 — UNION: 1,2,2,2,3',
            'Both return 1,2,3',
            'UNION ALL: 1,2,2,3 — UNION: 1,2,3',
          ],
          answer: 0,
          explanation: 'UNION ALL simply concatenates (3 + 2 = 5 rows). UNION concatenates and then removes duplicate rows, including duplicates that were inside A itself, leaving 1, 2, 3.',
          tags: ['sql-set-operations', 'sql-union'],
        },
        {
          kind: 'truefalse',
          id: 'p3-q-union-names',
          prompt: 'In `SELECT a AS x FROM t1 UNION ALL SELECT b AS y FROM t2`, the output column is named `y`.',
          answer: false,
          explanation: 'The output column names are taken from the first query (x). Aliases in later branches are ignored; only the column count and type compatibility matter.',
          tags: ['sql-set-operations'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## INTERSECT: who is in both?

\`INTERSECT\` returns the rows that appear in **both** result sets. It reads exactly like the business question:

\`\`\`sql
-- Customers who have ordered through the web AND through the mobile app
SELECT customer_id FROM orders WHERE channel = 'web'
INTERSECT
SELECT customer_id FROM orders WHERE channel = 'mobile';
\`\`\`

The same answer with joins would need a self-join or a \`GROUP BY customer_id HAVING count(DISTINCT channel) = 2\` — correct but longer, and it gets awkward when the two sides come from *different tables*. INTERSECT also compares **whole rows**, so intersecting \`(customer_id, country)\` pairs needs no extra code.

## EXCEPT: what is missing?

\`A EXCEPT B\` returns rows from A that are not in B. It is the cleanest tool for **reconciliation** — proving two systems agree:

\`\`\`sql
-- Non-cancelled orders that have no payment at all
SELECT order_id FROM orders WHERE status <> 'cancelled'
EXCEPT
SELECT order_id FROM payments;
\`\`\`

\`EXCEPT\` is **not symmetric**: \`A EXCEPT B\` and \`B EXCEPT A\` answer different questions. A full diff between a source table and its copy runs both directions:

\`\`\`sql
(SELECT * FROM source_orders EXCEPT SELECT * FROM warehouse_orders)   -- missing in the warehouse
UNION ALL
(SELECT * FROM warehouse_orders EXCEPT SELECT * FROM source_orders);  -- unexpected extras
\`\`\`

If both halves return zero rows, the tables are identical. Data engineers run exactly this after every migration (with a row-count check first, because it is cheap).

### Precedence

\`INTERSECT\` binds tighter than \`UNION\` and \`EXCEPT\`, which are equal and evaluate left to right. \`A UNION B INTERSECT C\` means \`A UNION (B INTERSECT C)\`. Do not rely on memory: **add parentheses**. Readers (and future you) will thank you.

### EXCEPT vs NOT EXISTS vs NOT IN

You met the anti-join with \`LEFT JOIN … IS NULL\` and \`NOT EXISTS\`. When should you prefer \`EXCEPT\`?

| | EXCEPT | NOT EXISTS |
|---|---|---|
| Compares | whole rows, all selected columns | whatever the correlation condition says |
| NULLs | treated as **equal** (a NULL matches a NULL) | \`=\` is unknown for NULLs, so NULL keys never match |
| Duplicates | removes them | keeps the outer rows as they are |
| Extra columns of A | cannot return them (only compared columns come back) | can — you select anything from the outer table |

So use \`EXCEPT\` when you want a *set of keys/rows to compare*; use \`NOT EXISTS\` when you need to return *other columns* of the outer row (e.g. the customer name and email of customers who never ordered). Never use \`NOT IN (subquery)\` on a nullable column — the trap from the NULL lesson.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p3-ex-intersect-both-channels',
        title: 'Customers who used both web and mobile',
        prompt: md`Return the **customer_id** of every customer who has at least one **web** order *and* at least one **mobile** order, sorted ascending. Use a set operator.`,
        starter: `SELECT customer_id
FROM orders
WHERE channel = 'web'
ORDER BY customer_id;`,
        hints: [
          'You need the set of customers with a web order and the set with a mobile order — then the ones that are in both.',
          'Write the two SELECTs separately and join them with INTERSECT.',
          "SELECT customer_id FROM orders WHERE channel = 'web' INTERSECT SELECT customer_id FROM orders WHERE channel = 'mobile' ORDER BY customer_id;",
        ],
        solution: `SELECT customer_id FROM orders WHERE channel = 'web'
INTERSECT
SELECT customer_id FROM orders WHERE channel = 'mobile'
ORDER BY customer_id;`,
        solutionExplanation: md`Each branch produces a set of customer ids (INTERSECT also removes duplicates, so a customer with 20 web orders appears once). Only ids present in both survive. The \`ORDER BY\` after the last branch sorts the final result. The starter returned every web customer, including repeated ids — it ignored the mobile condition entirely.`,
        difficulty: 'beginner',
        datasets: ['ecommerce'],
        checks: [
          {
            type: 'resultMatches',
            name: 'Customers with both a web and a mobile order',
            ordered: true,
            expected: `SELECT customer_id FROM orders GROUP BY customer_id HAVING count(*) FILTER (WHERE channel='web') > 0 AND count(*) FILTER (WHERE channel='mobile') > 0 ORDER BY customer_id`,
          },
        ],
        tags: ['sql-set-operations', 'sql-intersect'],
      },
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p3-ex-except-unpaid',
        title: 'Reconcile orders against payments',
        prompt: md`Finance wants every **non-cancelled** order that has **no payment row at all**. Return only **order_id**, sorted ascending. Use \`EXCEPT\`.`,
        starter: `SELECT order_id
FROM orders
WHERE status <> 'cancelled'
ORDER BY order_id;`,
        hints: [
          'The starter lists all non-cancelled orders. Subtract the orders that do appear in payments.',
          'Add EXCEPT followed by a SELECT of order_id from payments.',
          "SELECT order_id FROM orders WHERE status <> 'cancelled' EXCEPT SELECT order_id FROM payments ORDER BY order_id;",
        ],
        solution: `SELECT order_id FROM orders WHERE status <> 'cancelled'
EXCEPT
SELECT order_id FROM payments
ORDER BY order_id;`,
        solutionExplanation: md`\`EXCEPT\` keeps the order ids from the first query that do not occur in the second. Because \`order_id\` is never NULL here, the NULL subtlety does not bite, and no \`NOT IN\` trap exists. This is the standard "present in system A, absent from system B" reconciliation.`,
        difficulty: 'intermediate',
        datasets: ['ecommerce'],
        checks: [
          {
            type: 'resultMatches',
            name: 'Unpaid non-cancelled orders',
            ordered: true,
            expected: `SELECT o.order_id FROM orders o WHERE o.status <> 'cancelled' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.order_id) ORDER BY o.order_id`,
          },
        ],
        tags: ['sql-set-operations', 'sql-except', 'sql-reconciliation'],
      },
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p3-q-except-direction',
          prompt: 'You compare a source table with its warehouse copy and `source EXCEPT warehouse` returns 0 rows. What can you conclude?',
          options: [
            'The tables are identical',
            'Nothing in the source is missing from the warehouse, but the warehouse may still contain extra rows',
            'The warehouse is missing rows',
            'The query is invalid because EXCEPT needs a key',
          ],
          answer: 1,
          explanation: 'EXCEPT is not symmetric. Zero rows means every source row exists in the warehouse; the warehouse could still hold extra or duplicated rows. Run the opposite direction as well (and compare row counts) to prove equality.',
          tags: ['sql-except', 'sql-reconciliation'],
        },
        {
          kind: 'fill',
          id: 'p3-q-setop-null',
          prompt: 'Unlike `=`, the set operators UNION, INTERSECT and EXCEPT treat two NULLs as ___ when comparing rows.',
          answers: [['equal', 'the same', 'not distinct']],
          explanation: 'Set operations compare rows with "IS NOT DISTINCT FROM" semantics, so (NULL) matches (NULL). That is why EXCEPT can succeed where NOT IN silently returns nothing.',
          tags: ['sql-set-operations', 'sql-null'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Pivoting and set operations in daily work

**Unpivoting** (columns → rows) is a classic use of \`UNION ALL\`: a legacy table has columns \`q1_sales, q2_sales, q3_sales, q4_sales\`, and analytics wants one row per quarter.

\`\`\`sql
SELECT region, 'Q1' AS quarter, q1_sales AS sales FROM legacy_sales
UNION ALL SELECT region, 'Q2', q2_sales FROM legacy_sales
UNION ALL SELECT region, 'Q3', q3_sales FROM legacy_sales
UNION ALL SELECT region, 'Q4', q4_sales FROM legacy_sales;
\`\`\`

(In PostgreSQL, \`CROSS JOIN LATERAL (VALUES …)\` does the same in a single pass over the table, which matters when the table is large.) The reverse direction, **pivoting** rows into columns, uses \`FILTER\` or \`CASE\` aggregation, covered in the aggregation lesson, because standard PostgreSQL has no \`PIVOT\` keyword and dynamic column lists would need dynamic SQL.

**Where this appears in the job:**

- **Loading unified fact tables**: \`INSERT INTO fact_orders SELECT … FROM web_orders UNION ALL SELECT … FROM marketplace_orders\` — the branch label column records the source system.
- **Data quality**: \`EXCEPT\` between the raw landing table and the cleaned table finds rows that were silently dropped by a transformation. dbt's \`dbt_utils.equality\` test and many "data diff" tools generate exactly these queries.
- **Migrations**: before cutting over to a new database, run both-direction \`EXCEPT\` on a sample (or on hash values per key) to prove the data matches.
- **Audience building**: marketing segments such as "bought in the last 30 days \`EXCEPT\` unsubscribed" are set algebra.

**When not to use them:** if you need columns from both sides, you need a join. If only the *key* matters and both sides are large, \`EXISTS\`/\`NOT EXISTS\` lets the planner use indexes and stop early, while \`EXCEPT\` must produce and sort or hash both full results (look for a \`HashSetOp\` node in \`EXPLAIN\`).
`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: 'Positional matching',
      md: md`Columns are matched **by position, not by name**. \`SELECT customer_id, country … UNION ALL SELECT country, customer_id …\` fails on a type mismatch if you are lucky — and if both columns happen to be text, it silently stacks countries under ids. Always write the columns in the same order in every branch.`,
    },
  ],
  commonMistakes: [
    'Using UNION when UNION ALL is meant, silently removing legitimate duplicate rows (and paying for a sort).',
    'Putting ORDER BY inside the first branch without parentheses; it must come once, at the very end.',
    'Reordering columns in one branch, so values are stacked into the wrong columns.',
    'Concluding two tables are equal from a one-directional EXCEPT.',
    'Forgetting that INTERSECT binds tighter than UNION and EXCEPT, then reading the result wrong without parentheses.',
  ],
  troubleshooting: [
    { problem: 'ERROR: each UNION query must have the same number of columns', fix: 'Count the columns in each branch. Add NULL or a constant (NULL::text) to the shorter branch to pad it.' },
    { problem: 'ERROR: UNION types text and integer cannot be matched', fix: 'Cast one side so both branches have the same type: customer_id::text, or CAST(x AS integer). Check column order too.' },
    { problem: 'ERROR: syntax error at or near "UNION" after an ORDER BY or LIMIT', fix: 'Wrap each branch that has its own ORDER BY/LIMIT in parentheses: (SELECT … ORDER BY … LIMIT 5) UNION ALL (SELECT …).' },
  ],
  references: [
    { title: 'PostgreSQL: Combining Queries (UNION, INTERSECT, EXCEPT)', url: 'https://www.postgresql.org/docs/current/queries-union.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PostgreSQL: SELECT — UNION, INTERSECT and EXCEPT clauses', url: 'https://www.postgresql.org/docs/current/sql-select.html', publisher: 'PostgreSQL Global Development Group' },
  ],
};

export default lesson;
