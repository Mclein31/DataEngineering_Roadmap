import type { Module } from '../../types';
import { md } from './md';
import dimensional from './m4-l1-dimensional-modeling';
import factPatterns from './m4-l5-fact-dimension-patterns';
import scd from './m4-l2-scd';
import vault from './m4-l6-data-vault-obt';
import medallion from './m4-l3-medallion';
import quality from './m4-l4-quality-contracts';

const dqReportSolution = md`
SELECT 'delivered_without_payment' AS check_name, count(*) AS failed_rows
FROM orders o
WHERE o.status = 'delivered'
  AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.order_id)
UNION ALL
SELECT 'duplicate_emails', count(*)
FROM (SELECT lower(email) AS e FROM customers) c
WHERE e IN (SELECT lower(email) FROM customers GROUP BY lower(email) HAVING count(*) > 1)
UNION ALL
SELECT 'nonpositive_price', count(*) FROM products WHERE unit_price <= 0
UNION ALL
SELECT 'payment_mismatch', count(*)
FROM (
  SELECT o.order_id,
         (SELECT coalesce(sum(oi.quantity * oi.unit_price * (1 - oi.discount)), 0) FROM order_items oi WHERE oi.order_id = o.order_id) AS items_total,
         (SELECT coalesce(sum(p.amount), 0) FROM payments p WHERE p.order_id = o.order_id) AS paid
  FROM orders o
  WHERE o.status = 'delivered'
) t
WHERE abs(items_total - paid) > 0.01
ORDER BY check_name;
`;

const dqReportStarter = md`
-- One row per check: (check_name, failed_rows), ordered by check_name.
-- Checks: delivered_without_payment, duplicate_emails, nonpositive_price, payment_mismatch
SELECT 'delivered_without_payment' AS check_name, 0 AS failed_rows
ORDER BY check_name;
`;

const module4: Module = {
  id: 'p4-m4-modeling-and-quality',
  title: 'Data modeling for analytics and data quality',
  summary:
    'Shape data into fact and dimension tables, preserve history with slowly changing dimensions, organise pipelines into medallion layers, and enforce quality with tests and data contracts.',
  objectives: [
    'Design a star schema by declaring the grain, then choosing facts and dimensions',
    'Choose among transaction, periodic-snapshot and accumulating-snapshot facts and use conformed, role-playing, junk and bridge dimensions',
    'Implement SCD Type 1 and Type 2, know Types 0, 3, 4 and 6, and run point-in-time joins',
    'Compare star schemas, Data Vault 2.0 and one-big-table designs',
    'Organise a platform into bronze, silver and gold layers with a quarantine for rejected rows',
    'Name the data quality dimensions and turn each into an automated check',
    'Explain and implement a data contract validator',
  ],
  lessons: [dimensional, factPatterns, scd, vault, medallion, quality],
  quiz: [
    {
      kind: 'mcq',
      id: 'p4-m4q-accumulating',
      prompt: 'Which fact table type has one row per order that is updated as the order is paid, shipped and delivered?',
      options: ['Transaction fact', 'Periodic snapshot', 'Accumulating snapshot', 'Factless fact'],
      answer: 2,
      explanation: 'An accumulating snapshot has one row per process instance, with a date column per milestone and lag facts, revisited as the process advances.',
      tags: ['fact-table-types', 'accumulating-snapshot'],
    },
    {
      kind: 'mcq',
      id: 'p4-m4q-vault-hub',
      prompt: 'In a Data Vault, what does a hub table contain?',
      options: [
        'Descriptive attributes with their full history',
        'The unique list of business keys of one entity, with load date and record source',
        'Pre-aggregated KPIs',
        'Only foreign keys to other hubs',
      ],
      answer: 1,
      explanation: 'Hubs store business keys; links store relationships; satellites store descriptive attributes and their history.',
      tags: ['data-vault', 'hub'],
    },
    {
      kind: 'mcq',
      id: 'p4-m4q-scd6',
      prompt: 'Marketing wants revenue by the city a customer lived in at order time AND by where they live now, from one dimension. Which technique fits?',
      options: ['SCD Type 0', 'SCD Type 1 only', 'SCD Type 6: Type 2 versions plus a current-city column on every row', 'Deleting history after a month'],
      answer: 2,
      explanation: 'Type 6 keeps the versioned rows and embeds the current value, overwritten on every version row, so both views work without a second join.',
      tags: ['scd', 'scd-type-6'],
    },
    {
      kind: 'mcq',
      id: 'p4-m4q-grain',
      prompt: 'What should you decide FIRST when designing a fact table?',
      options: ['Which BI tool will read it', 'The grain: what one row represents', 'The partition column', 'The name of the schema'],
      answer: 1,
      explanation: 'The grain determines which keys and measures are valid. Every other design choice depends on it.',
      tags: ['dimensional-modeling', 'grain'],
    },
    {
      kind: 'truefalse',
      id: 'p4-m4q-additive',
      prompt: 'An account balance is a semi-additive measure: it can be summed across accounts but not across time.',
      answer: true,
      explanation: 'Adding a customer\'s balances on 30 different days has no meaning; you take the last value or an average across time. Across accounts on one day, summing is fine.',
      tags: ['dimensional-modeling', 'additivity'],
    },
    {
      kind: 'mcq',
      id: 'p4-m4q-star-snowflake',
      prompt: 'Compared with a star schema, a snowflake schema typically…',
      options: [
        'Needs fewer joins',
        'Normalises dimensions into sub-tables, adding joins for a small storage saving',
        'Stores facts and dimensions in one table',
        'Cannot be queried with SQL',
      ],
      answer: 1,
      explanation: 'Snowflaking normalises dimension tables. Dimensions are small and compress well, so the extra joins are rarely worth it.',
      tags: ['dimensional-modeling', 'star-schema'],
    },
    {
      kind: 'mcq',
      id: 'p4-m4q-scd-type',
      prompt: 'A customer moves city and your reports must still show old orders under the OLD city. Which SCD type?',
      options: ['Type 0', 'Type 1', 'Type 2', 'No type; use a view'],
      answer: 2,
      explanation: 'Type 2 keeps one row per version with validity dates; facts join to the version valid at the event time. Type 1 overwrites history.',
      tags: ['scd'],
    },
    {
      kind: 'fill',
      id: 'p4-m4q-scd-distinct',
      prompt: 'To compare two values in SQL so that NULL-to-value changes are detected, use `IS ___ FROM`.',
      answers: [['distinct']],
      explanation: '`a IS DISTINCT FROM b` treats NULL as a comparable value, unlike `<>` which yields unknown with NULL.',
      tags: ['scd', 'sql-null'],
    },
    {
      kind: 'truefalse',
      id: 'p4-m4q-idempotent-scd',
      prompt: 'A correct Type 2 load can be run twice with the same staging data without creating extra rows.',
      answer: true,
      explanation: 'The insert is conditioned on "no current row exists" and the close step finds no differences the second time, so the load is idempotent.',
      tags: ['scd', 'idempotency'],
    },
    {
      kind: 'mcq',
      id: 'p4-m4q-medallion-silver',
      prompt: 'Where do type casting, trimming and deduplication belong in a medallion pipeline?',
      options: ['Bronze', 'Silver', 'Gold', 'In the dashboard'],
      answer: 1,
      explanation: 'Bronze keeps data as received; silver cleans and conforms it; gold shapes it for business questions.',
      tags: ['medallion'],
    },
    {
      kind: 'mcq',
      id: 'p4-m4q-medallion-replay',
      prompt: 'Why is bronze kept append-only and unmodified?',
      options: [
        'To make queries faster',
        'So silver and gold can be rebuilt after a logic bug without re-extracting from the source',
        'Because object storage cannot update files',
        'To reduce the number of tables',
      ],
      answer: 1,
      explanation: 'Replayability is the main benefit: the raw record is the source of truth for every derived layer.',
      tags: ['medallion'],
    },
    {
      kind: 'mcq',
      id: 'p4-m4q-dq-dimension',
      prompt: 'Which pair correctly matches a data quality dimension to an example test?',
      options: [
        'Uniqueness — order_id appears once',
        'Timeliness — amount is positive',
        'Completeness — status is in an allowed list',
        'Validity — latest load is under 2 hours old',
      ],
      answer: 0,
      explanation: 'Uniqueness = no duplicate keys. Positive amounts and allowed lists are validity; "under 2 hours old" is timeliness; completeness is about missing values.',
      tags: ['data-quality'],
    },
    {
      kind: 'truefalse',
      id: 'p4-m4q-dq-boolean',
      prompt: 'A quality check that returns only PASS/FAIL is as useful as one that returns the failing rows.',
      answer: false,
      explanation: 'Failing rows (or at least their ids and reason) make the problem actionable; a bare FAIL forces a manual investigation.',
      tags: ['data-quality'],
    },
    {
      kind: 'mcq',
      id: 'p4-m4q-contract',
      prompt: 'Which is NOT normally part of a data contract?',
      options: ['Field types and allowed values', 'Freshness SLA', 'The producer team that owns the data', 'The SQL used by each dashboard'],
      answer: 3,
      explanation: 'A contract covers the agreement between producer and consumers: schema, semantics, SLAs, ownership and change policy — not each consumer\'s queries.',
      tags: ['data-contracts'],
    },
    {
      kind: 'fill',
      id: 'p4-m4q-fanout',
      prompt: 'Joining a fact table to a dimension that has duplicate keys causes a row ___-out that inflates sums.',
      answers: [['fan', 'fan-out', 'fanout']],
      explanation: 'A fan-out multiplies fact rows. Always check that dimension keys are unique.',
      tags: ['dimensional-modeling', 'sql-joins'],
    },
    {
      kind: 'truefalse',
      id: 'p4-m4q-stale-wrong',
      prompt: 'When a blocking data quality check fails, publishing the new data anyway is usually safer than keeping the previous version.',
      answer: false,
      explanation: 'Stale data is visibly old; wrong data is trusted. Block the publish and alert.',
      tags: ['data-quality'],
    },
  ],
  assignment: {
    title: 'Audit PineCart\'s e-commerce data with a quality report',
    md: md`
**Scenario.** The CFO suspects the dashboards disagree with finance. As the data engineer you will build the first automated quality report on the \`ecommerce\` dataset.

**Written part (in your notes):**
1. For each check below, say which data quality *dimension* it covers and whether a failure should **block** the pipeline or **warn**.
2. Sketch (on paper) the star schema you would build over these tables: grain of the fact, its measures, and which dimensions you would track with SCD Type 2 and why.
3. Decide which layer (bronze / silver / gold) each of these checks should run on.

**Graded part:** write one query returning a row per check (\`check_name\`, \`failed_rows\`), ordered by \`check_name\`:

- \`delivered_without_payment\` — delivered orders with no payment row;
- \`duplicate_emails\` — customers whose lower-cased email is shared with another customer (count the customer rows involved);
- \`nonpositive_price\` — products with \`unit_price <= 0\`;
- \`payment_mismatch\` — delivered orders where total paid differs from the net line total (\`quantity * unit_price * (1 - discount)\`) by more than 0.01 (treat missing payments or items as 0).
`,
    exercise: {
      kind: 'sql',
      id: 'p4-ex-dq-report',
      title: 'Build a data quality report query',
      difficulty: 'advanced',
      tags: ['data-quality', 'sql-subqueries', 'sql-union', 'referential-integrity'],
      datasets: ['ecommerce'],
      prompt: md`
Return exactly two columns, \`check_name\` and \`failed_rows\`, one row per check (four rows) ordered by \`check_name\`. Use the definitions in the assignment text above.
`,
      starter: dqReportStarter,
      hints: [
        'Each check is its own `SELECT ... count(*)`; combine them with `UNION ALL` and put one `ORDER BY` at the very end.',
        '`delivered_without_payment`: `FROM orders o WHERE o.status = \'delivered\' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.order_id)`.',
        '`duplicate_emails`: a customer row counts when `lower(email)` appears more than once: `WHERE lower(email) IN (SELECT lower(email) FROM customers GROUP BY 1 HAVING count(*) > 1)`.',
        '`payment_mismatch`: compute `items_total` and `paid` in separate scalar subqueries (not one join — joining items and payments together would multiply rows) with `coalesce(..., 0)` and compare `abs(items_total - paid) > 0.01`.',
      ],
      solution: dqReportSolution,
      solutionExplanation: md`
Four independent counting queries are stacked with \`UNION ALL\` and sorted once. The reconciliation check is the subtle one: items and payments are both one-to-many from the order, so joining both at once multiplies rows (a fan-out) and inflates both sums. Computing each total in its own correlated subquery keeps each at order grain; \`coalesce(..., 0)\` makes orders with no items or payments comparable rather than NULL (NULL comparisons would silently skip them).
`,
      checks: [
        {
          type: 'resultMatches',
          name: 'Report counts are correct',
          ordered: true,
          expected: `WITH items AS (
  SELECT order_id, sum(quantity * unit_price * (1 - discount)) AS total FROM order_items GROUP BY order_id
), paid AS (
  SELECT order_id, sum(amount) AS total FROM payments GROUP BY order_id
), dup AS (
  SELECT lower(email) AS e FROM customers GROUP BY lower(email) HAVING count(*) > 1
)
SELECT 'delivered_without_payment' AS check_name,
       (SELECT count(*) FROM orders o LEFT JOIN paid p USING (order_id) WHERE o.status = 'delivered' AND p.order_id IS NULL) AS failed_rows
UNION ALL SELECT 'duplicate_emails', (SELECT count(*) FROM customers c JOIN dup d ON d.e = lower(c.email))
UNION ALL SELECT 'nonpositive_price', (SELECT count(*) FROM products WHERE NOT unit_price > 0)
UNION ALL SELECT 'payment_mismatch', (SELECT count(*) FROM orders o LEFT JOIN items i USING (order_id) LEFT JOIN paid p USING (order_id)
   WHERE o.status = 'delivered' AND abs(coalesce(i.total, 0) - coalesce(p.total, 0)) > 0.01)
ORDER BY check_name`,
        },
      ],
    },
  },
};

export default module4;
