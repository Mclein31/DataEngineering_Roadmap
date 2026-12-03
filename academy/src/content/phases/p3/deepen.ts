import type { LessonBlock, Reference } from '../../types';
import { md } from './md';

/**
 * Audit additions (Phase 3). Extra teaching blocks appended to the thinnest lessons — and to lessons where
 * the research blueprint had a thin spot (funnels, SKIP LOCKED, PACELC, modern PostgreSQL 17–19 features).
 * They are merged into the lessons by `p3-sql-databases.ts`.
 */
export interface Deepening {
  minutes: number;
  objectives: string[];
  blocks: LessonBlock[];
  commonMistakes?: string[];
  references?: Reference[];
}


export const deepenA: Record<string, Deepening> = {
  /* ------------------------------------------------------------------ */
  'p3-group-by-aggregates': {
    minutes: 25,
    objectives: ['Define a metric precisely (grain, numerator, denominator) and avoid the average-of-ratios and integer-division traps'],
    blocks: [
      {
        type: 'text',
        md: md`
## Designing a metric: grain first, then the formula

Most wrong dashboards are not caused by wrong SQL syntax; they are caused by an unstated **grain** (what one row of the result represents) or an unclear definition. Before writing \`GROUP BY\`, finish this sentence: *"One row per ______, containing ______."* For a channel report: "one row per **sales channel**, containing the **number of orders** and the **share that were delivered**."

Three habits prevent most mistakes.

**1. Ratio of sums, not average of ratios.** Suppose web has 600 orders (570 delivered, 95 %) and marketplace has 10 orders (5 delivered, 50 %). The overall delivery rate is (570 + 5) / (600 + 10) ≈ **94.3 %**. Averaging the two channel percentages gives 72.5 % — a number that corresponds to no real order. Always aggregate numerator and denominator separately, then divide:

\`\`\`sql
SELECT channel,
       count(*)                                         AS orders,
       count(*) FILTER (WHERE status = 'delivered')     AS delivered,
       round(100.0 * count(*) FILTER (WHERE status = 'delivered') / count(*), 1) AS delivered_pct
FROM orders
GROUP BY channel;
\`\`\`

**2. Beware integer division.** In PostgreSQL \`3 / 4\` is \`0\` because both operands are integers. Multiplying by \`100.0\` (a numeric) or casting (\`count(*)::numeric\`) forces fractional division. \`avg()\` of an integer column already returns numeric, but \`sum(a) / sum(b)\` on integers does not.

**3. Guard the denominator.** A group with zero rows cannot exist after \`GROUP BY\`, but a *filtered* denominator can be zero: \`sum(x) FILTER (WHERE …) / sum(y) FILTER (WHERE …)\`. Use \`NULLIF(denominator, 0)\` so the result is NULL ("not defined") instead of a "division by zero" error that kills the whole report.

### \`COUNT(DISTINCT)\`, and what it costs

\`count(DISTINCT customer_id)\` answers "how many different customers" — essential when the grain of the joined rows is finer than the thing you count (orders → customers). It must remember every value it has seen per group, so on very large tables it is slow and memory-hungry; warehouses offer approximate versions (\`HyperLogLog\`, \`APPROX_COUNT_DISTINCT\`) that trade a ~1–2 % error for speed. For daily dashboards that is usually fine; for finance reports it is not.

### Sanity checks every analyst runs

- **Total check**: the sum of the group rows must equal the ungrouped total (\`SELECT sum(x) FROM t\`). If a join duplicated rows, the totals diverge.
- **Row-count check**: \`count(*)\` before and after adding a join must match for a many-to-one join.
- **NULL check**: \`count(*) - count(col)\` tells you how many NULLs hide in a column before you average it.

### GROUP BY shortcuts

\`GROUP BY 1, 2\` and \`GROUP BY alias\` are accepted by PostgreSQL. They are handy interactively, but production SQL that refers to positions breaks silently when someone reorders the select list; prefer names in code that lives in a repository.
`,
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-delivered-rate',
          title: 'Delivery rate per channel',
          prompt: md`For every sales **channel** in \`orders\`, return **channel**, **orders** (total orders), and **delivered_pct**: the percentage of that channel's orders with status \`'delivered'\`, rounded to **1 decimal place** (e.g. \`93.4\`). Sort by channel.`,
          starter: `SELECT channel,
       count(*) AS orders,
       round(count(*) FILTER (WHERE status = 'delivered') / count(*), 1) AS delivered_pct
FROM orders
GROUP BY channel
ORDER BY channel;`,
          hints: [
            'Run the starter: delivered_pct is 0 or 1. Both operands of "/" are integers, so PostgreSQL does integer division.',
            'Multiply by 100.0 (a numeric literal) before dividing, so the division is fractional and the result is a percentage.',
            "round(100.0 * count(*) FILTER (WHERE status = 'delivered') / count(*), 1) AS delivered_pct",
          ],
          solution: `SELECT channel,
       count(*) AS orders,
       round(100.0 * count(*) FILTER (WHERE status = 'delivered') / count(*), 1) AS delivered_pct
FROM orders
GROUP BY channel
ORDER BY channel;`,
          solutionExplanation: md`The numerator and denominator are both aggregated *per channel* (ratio of sums), and \`100.0 *\` turns the integer counts into a numeric calculation so the quotient keeps its decimals. \`round(..., 1)\` is applied last, after the division. The starter's \`count / count\` is integer division and truncates to 0 or 1.`,
          difficulty: 'intermediate',
          datasets: ['ecommerce'],
          checks: [
            {
              type: 'resultMatches',
              name: 'Orders and delivered percentage per channel',
              ordered: true,
              expected: `SELECT channel, count(*), round(100.0 * sum(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) / count(*), 1) FROM orders GROUP BY channel ORDER BY channel`,
            },
          ],
          tags: ['sql-aggregation', 'sql-filter-clause', 'sql-metrics'],
        },
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-ratio-of-sums',
            prompt: 'Channel A: 90 delivered of 100 orders. Channel B: 1 delivered of 2 orders. What is the correct overall delivered rate?',
            options: ['70 % (average of 90 % and 50 %)', '≈ 89.2 % (91 of 102)', '50 %', '≈ 90 %, the larger channel decides'],
            answer: 1,
            explanation: 'Add numerators and denominators first: (90 + 1) / (100 + 2) = 91/102 ≈ 89.2 %. Averaging the two percentages gives the small channel the same weight as the big one, which misrepresents the business.',
            tags: ['sql-aggregation', 'sql-metrics'],
          },
          {
            kind: 'fill',
            id: 'p3-q-nullif-zero',
            prompt: 'To avoid a "division by zero" error you can write `a / ___(b, 0)`, which returns NULL when `b` is 0.',
            answers: [['NULLIF', 'nullif']],
            explanation: 'NULLIF(b, 0) returns NULL when b equals 0, and dividing by NULL gives NULL instead of an error. Wrap it in COALESCE if the report needs a default value.',
            tags: ['sql-aggregation', 'sql-null'],
          },
        ],
      },
    ],
    commonMistakes: ['Averaging pre-computed percentages instead of dividing summed numerators by summed denominators.', 'Dividing two integer counts and getting 0 because PostgreSQL uses integer division.'],
  },

  /* ------------------------------------------------------------------ */
  'p3-join-pitfalls-grouping-sets': {
    minutes: 25,
    objectives: ['Apply three fan-out fixes and prove a query is correct with a reconciliation check'],
    blocks: [
      {
        type: 'text',
        md: md`
## Three ways to defuse a fan-out

You already know the golden rule: **make every table have one row per join key before you join**. There are three practical ways to get there, and a senior engineer picks by situation.

**1. Pre-aggregate in a CTE or subquery, then join.** The most general fix: each side is collapsed to the grain of the join key, so the join is one-to-one.

\`\`\`sql
WITH items AS (
  SELECT o.customer_id, sum(oi.quantity) AS units
  FROM orders o JOIN order_items oi ON oi.order_id = o.order_id
  GROUP BY o.customer_id
), pay AS (
  SELECT o.customer_id, sum(p.amount) AS paid
  FROM orders o JOIN payments p ON p.order_id = o.order_id
  GROUP BY o.customer_id
)
SELECT c.customer_id, items.units, pay.paid
FROM customers c
LEFT JOIN items USING (customer_id)
LEFT JOIN pay   USING (customer_id);
\`\`\`

**2. \`count(DISTINCT key)\` for counts only.** If you only need *how many* parent rows exist after a join, \`count(DISTINCT o.order_id)\` neutralises the duplication. It does **not** fix \`sum()\`: summing a repeated value still repeats it.

**3. Semi-join with \`EXISTS\`** when you only want to *filter* parents ("customers who have at least one payment by gift card") and need no child columns: the child table can never multiply the parent rows.

### Prove it: reconciliation queries

A join you cannot reconcile is a join you cannot trust. After building a report, compare against a number computed from a single table with no joins:

\`\`\`sql
-- the report total …
SELECT sum(items_value) FROM report_per_customer;
-- … must equal the independent total
SELECT sum(quantity * unit_price * (1 - discount)) FROM order_items;
\`\`\`

If they differ, a join duplicated or dropped rows (look for \`INNER JOIN\` where \`LEFT JOIN\` was needed, or the reverse). Data teams codify this as an automated test: dbt's \`relationships\` and custom "expression_is_true" tests, or a row-count assertion in the pipeline that fails the run.

### A mental checklist for each join

| Question | Why it matters |
|---|---|
| What is the grain of the left side? of the right side? | Many-to-many means fan-out |
| Is the join key unique on at least one side? | Proves one-to-many at worst |
| Which side may be missing matches? | Decides INNER vs LEFT |
| Do I aggregate after joining? | Then multiplication changes the sums |
`,
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-customer-units-orders',
          title: 'Orders and units per customer — without inflating either',
          prompt: md`For each customer who has placed orders, return **customer_id**, **orders** (number of distinct orders) and **units** (total \`quantity\` across all their order lines). Return the **five customers with the most units** (ties broken by lower customer_id). The naive join multiplies the order count by the number of lines.`,
          starter: `SELECT o.customer_id,
       count(*)         AS orders,
       sum(oi.quantity) AS units
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
GROUP BY o.customer_id
ORDER BY units DESC, o.customer_id
LIMIT 5;`,
          hints: [
            'count(*) counts joined rows (order lines), not orders. Check: how many lines does a typical order have?',
            'Either count(DISTINCT o.order_id), or pre-aggregate order_items per order before joining.',
            'Keep sum(oi.quantity) as it is — each line is counted once — and replace count(*) with count(DISTINCT o.order_id).',
          ],
          solution: `SELECT o.customer_id,
       count(DISTINCT o.order_id) AS orders,
       sum(oi.quantity)           AS units
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
GROUP BY o.customer_id
ORDER BY units DESC, o.customer_id
LIMIT 5;`,
          solutionExplanation: md`Joining orders to order lines changes the grain to **one row per line**. \`sum(oi.quantity)\` is safe because each line appears once, but \`count(*)\` counts lines. \`count(DISTINCT o.order_id)\` restores the order count. If you also needed a sum from the *orders* side (e.g. shipping fees) you would need pre-aggregation, because \`DISTINCT\` cannot fix sums.`,
          difficulty: 'intermediate',
          datasets: ['ecommerce'],
          checks: [
            {
              type: 'resultMatches',
              name: 'Top 5 customers by units, with correct order counts',
              ordered: true,
              expected: `WITH per_order AS (SELECT o.customer_id, o.order_id, sum(oi.quantity) AS q FROM orders o JOIN order_items oi ON oi.order_id = o.order_id GROUP BY o.customer_id, o.order_id) SELECT customer_id, count(*), sum(q) FROM per_order GROUP BY customer_id ORDER BY 3 DESC, 1 LIMIT 5`,
            },
          ],
          tags: ['sql-joins', 'sql-fan-out', 'sql-aggregation'],
        },
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-distinct-sum',
            prompt: 'After a join duplicated each order three times, which expression is still correct?',
            options: ['sum(o.shipping_fee)', 'count(DISTINCT o.order_id)', 'avg(o.total)', 'count(*)'],
            answer: 1,
            explanation: 'DISTINCT collapses duplicates for counting parent keys. sum and avg over a repeated value are inflated or skewed (avg is only unchanged when all parents repeat equally), and count(*) counts the duplicated rows.',
            tags: ['sql-fan-out'],
          },
          {
            kind: 'truefalse',
            id: 'p3-q-reconcile',
            prompt: 'If a report\'s grand total matches an independent single-table total, the report is guaranteed to be correct at every group level.',
            answer: false,
            explanation: 'Matching totals is necessary, not sufficient: a join could misassign amounts between groups while preserving the total. Reconcile at group level on a sample too, but a mismatch in the total is the quickest alarm for fan-out.',
            tags: ['sql-fan-out', 'sql-reconciliation'],
          },
        ],
      },
    ],
  },

  /* ------------------------------------------------------------------ */
  'p3-sorting-pagination-distinct': {
    minutes: 25,
    objectives: ['Control NULL placement and custom business ordering', 'Explain collation and why sort order can differ between systems'],
    blocks: [
      {
        type: 'text',
        md: md`
## Business ordering, NULLs and collation

Alphabetical order is rarely the order a business wants. An operations dashboard lists orders as **placed → shipped → delivered → returned → cancelled**; alphabetically that would put "cancelled" first. There are two clean ways to express your own order.

\`\`\`sql
-- 1) CASE gives each value a rank
SELECT order_id, status
FROM orders
ORDER BY CASE status
           WHEN 'placed'    THEN 1
           WHEN 'shipped'   THEN 2
           WHEN 'delivered' THEN 3
           WHEN 'returned'  THEN 4
           WHEN 'cancelled' THEN 5
           ELSE 99                      -- unknown values last
         END,
         order_id;

-- 2) array_position over an ordered list (compact, easy to keep in one place)
ORDER BY array_position(ARRAY['placed','shipped','delivered','returned','cancelled'], status), order_id;
\`\`\`

For anything used in many queries, put the ranking in a small lookup table (\`status_order(status, rank)\`) and join to it — the order then lives in data, not in a dozen copy-pasted CASE expressions.

### Where do NULLs sort?

In PostgreSQL, NULL is treated as **larger than any value**: it comes **last** in \`ASC\` and **first** in \`DESC\`. That surprises people who sort "latest delivery first" and find all undelivered shipments (NULL) at the very top. Say what you mean explicitly:

\`\`\`sql
ORDER BY delivered_ts DESC NULLS LAST;   -- real deliveries first, undelivered at the end
\`\`\`

Other databases differ (SQL Server and MySQL put NULLs first in ascending order), which is another reason to write \`NULLS FIRST/LAST\` in portable code.

### Collation: how text is compared

Sorting text needs a **collation**, rules for which letter is "smaller". With a linguistic collation (\`en_US.UTF-8\`) \`'apple'\` sorts before \`'Banana'\` (case is mostly ignored); with the \`C\` collation, byte order puts all uppercase letters before all lowercase ones, so \`'Banana'\` comes first. Consequences for a data engineer:

- The **same query on two servers** can return a different order — a classic cause of "it works on my laptop" in tests. Fix the order with an explicit \`COLLATE "C"\` when you need determinism, or sort in the application.
- **Indexes** are built with one collation; an \`ORDER BY\` or comparison using another collation cannot use them.
- Upgrading the operating system's locale libraries can change collation rules and silently corrupt indexes on text columns; this is why PostgreSQL major upgrades via \`pg_upgrade\` and OS upgrades warn about reindexing.

### Sorting costs

A sort that does not fit in \`work_mem\` spills to disk (EXPLAIN shows \`Sort Method: external merge\`). \`ORDER BY … LIMIT 10\` is much cheaper — PostgreSQL uses a "top-N heapsort" that keeps only ten rows — and an index matching the \`ORDER BY\` lets it skip the sort entirely. So an unbounded \`ORDER BY\` on a large table in a pipeline is a smell: do you really need it sorted, or just partitioned or deduplicated?
`,
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-custom-status-order',
          title: 'Operations order: placed → shipped → delivered → returned → cancelled',
          prompt: md`List **order_id** and **status** for orders with \`order_id <= 400\` **whose status is not 'delivered'**, sorted by lifecycle stage in the order **placed, shipped, returned, cancelled** and then by **order_id** ascending.`,
          starter: `SELECT order_id, status
FROM orders
WHERE order_id <= 400
  AND status <> 'delivered'
ORDER BY status, order_id;`,
          hints: [
            'ORDER BY status sorts alphabetically: cancelled, placed, returned, shipped. You want a custom sequence.',
            'Give each status a number with CASE (or array_position) and sort by that number first.',
            "ORDER BY CASE status WHEN 'placed' THEN 1 WHEN 'shipped' THEN 2 WHEN 'returned' THEN 3 WHEN 'cancelled' THEN 4 END, order_id",
          ],
          solution: `SELECT order_id, status
FROM orders
WHERE order_id <= 400
  AND status <> 'delivered'
ORDER BY CASE status
           WHEN 'placed'    THEN 1
           WHEN 'shipped'   THEN 2
           WHEN 'returned'  THEN 3
           WHEN 'cancelled' THEN 4
         END,
         order_id;`,
          solutionExplanation: md`\`ORDER BY\` accepts any expression. The \`CASE\` maps each status to its position in the business lifecycle, so the sort follows that sequence; \`order_id\` is the tie-breaker that makes the result deterministic. Values missing from the CASE would yield NULL and sort last — add an \`ELSE\` if new statuses may appear.`,
          difficulty: 'beginner',
          datasets: ['ecommerce'],
          checks: [
            {
              type: 'resultMatches',
              name: 'Lifecycle order, then order_id',
              ordered: true,
              expected: `SELECT order_id, status FROM orders WHERE order_id <= 400 AND status <> 'delivered' ORDER BY array_position(ARRAY['placed','shipped','returned','cancelled'], status), order_id`,
            },
          ],
          tags: ['sql-order-by', 'sql-case'],
        },
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-nulls-last',
            prompt: 'In PostgreSQL, `ORDER BY delivered_ts DESC` (no NULLS clause) returns rows with a NULL `delivered_ts`…',
            options: ['last', 'first', 'in random positions', 'never — NULL rows are dropped'],
            answer: 1,
            explanation: 'PostgreSQL treats NULL as larger than every value, so DESC puts NULLs first. Add NULLS LAST to push undelivered rows to the end; the default differs between database systems.',
            tags: ['sql-order-by', 'sql-null'],
          },
          {
            kind: 'truefalse',
            id: 'p3-q-collation',
            prompt: 'The same `ORDER BY name` can return rows in a different order on two PostgreSQL servers with different collations.',
            answer: true,
            explanation: 'Text ordering depends on the collation. Case, accents and punctuation are compared differently under `C` and linguistic locales, so tests that depend on text order should set COLLATE explicitly or avoid depending on it.',
            tags: ['sql-order-by', 'postgres-collation'],
          },
        ],
      },
    ],
    commonMistakes: ['Assuming NULLs sort the same way in every database, then shipping a report whose "latest" rows are really the missing ones.'],
  },
};
