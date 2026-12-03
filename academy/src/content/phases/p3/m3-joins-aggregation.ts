import type { Module } from '../../types';
import { md } from './md';

const NET_LINE = 'oi.quantity * oi.unit_price * (1 - oi.discount)';

const m3: Module = {
  id: 'p3-m3-joins-aggregation',
  title: 'Joins & Aggregation',
  summary:
    'Combine tables with every join type (inner, outer, self, cross, semi, anti and non-equi), avoid the fan-out and duplicate traps that silently inflate numbers, and summarise data with GROUP BY, HAVING, FILTER, ROLLUP and GROUPING SETS.',
  objectives: [
    'Predict exactly which rows each join type returns, including NULL-extended rows from outer joins',
    'Choose between a join, a semi-join (EXISTS) and an anti-join (NOT EXISTS) for a business question',
    'Aggregate with GROUP BY, HAVING and FILTER, and pivot rows into columns with conditional aggregation',
    'Detect and fix join fan-out by aggregating before joining',
    'Produce subtotals and grand totals with ROLLUP, CUBE and GROUPING SETS',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p3-inner-outer-joins',
      title: 'Joining tables: INNER, LEFT, RIGHT and FULL OUTER',
      summary: 'Reassemble normalised data with joins and know precisely which rows survive each join type.',
      minutes: 60,
      objectives: [
        'Explain a join as "pair rows, keep the pairs where ON is true"',
        'Write inner joins across several tables with clear aliases',
        'Use LEFT, RIGHT and FULL OUTER joins and predict their NULL-extended rows',
        'Avoid the "outer join turned inner" bug caused by filtering in WHERE',
        'Reconcile two systems with a FULL OUTER JOIN',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why joins exist

In Module 1 you saw why a relational database splits data into several tables: a customer's email lives in **one** row of \`customers\`, not copied into each of their 40 orders. That design (you'll formalise it as *normalisation* in Module 5) prevents contradictions — but almost every business question needs data from several tables at once:

- "Which **customers** placed **orders** last week?" — customers + orders
- "What did each **product category** earn?" — order_items + products + orders
- "Who **manages** whom?" — employees + employees

A **join** reassembles rows that belong together, using the keys that link them (\`orders.customer_id\` → \`customers.customer_id\`). It is the single most important operation in SQL, and also the most common source of wrong numbers in data teams. This module is about doing it *correctly*.

## The mental model: pair rows, keep the pairs that match

Conceptually, \`A JOIN B ON condition\` does two things:

1. Pair **every** row of A with **every** row of B (the *Cartesian product*: 200 customers × 1,200 orders = 240,000 pairs).
2. Keep only the pairs where the \`ON\` condition is **TRUE** (not FALSE, not UNKNOWN — the three-valued logic from Module 2 applies).

The planner never actually builds 240,000 pairs — it uses hash tables, sorted merges or index lookups (Module 6) — but the **result is always the same as this definition**. When you're unsure what a join returns, fall back on it.

\`\`\`mermaid
flowchart LR
  subgraph customers
    C1["1 · Ana · PT"]
    C2["2 · Ben · DE"]
    C3["3 · Chloe · FR"]
  end
  subgraph orders
    O1["101 · customer 1"]
    O2["102 · customer 1"]
    O3["103 · customer 2"]
    O4["104 · customer 9"]
  end
  C1 -- "ON matches" --> O1
  C1 -- "ON matches" --> O2
  C2 -- "ON matches" --> O3
\`\`\`

With \`ON o.customer_id = c.customer_id\` the inner join returns **three** rows: (Ana, 101), (Ana, 102), (Ben, 103). Chloe has no order, so she disappears. Order 104 points at a customer that doesn't exist (an *orphan* — impossible when a foreign key is enforced, common in raw data lakes), so it disappears too. Notice that **Ana appears twice**: a join repeats the "one" side once per matching row on the "many" side. That is correct, and it is also the root of the fan-out bug in Lesson 4.

## INNER JOIN in practice

\`\`\`sql
SELECT o.order_id,
       o.order_ts,
       c.first_name,
       c.last_name,
       c.country
FROM orders AS o
JOIN customers AS c            -- JOIN means INNER JOIN
  ON c.customer_id = o.customer_id
WHERE o.status = 'delivered';
\`\`\`

Habits that professionals follow:

- **Alias every table** (\`o\`, \`c\`, \`oi\`) and **qualify every column** (\`o.order_id\`). When two tables share a column name (\`unit_price\` exists in both \`products\` and \`order_items\`!), an unqualified name is an error — or worse, silently refers to the column you didn't mean after a schema change.
- **Write the join condition on the keys.** Joining on names or emails ("they look the same") produces wrong matches as soon as two customers share a name.
- **Chain joins** for more tables. Each \`JOIN\` adds one table to the growing intermediate result:

\`\`\`sql
SELECT o.order_id, p.name AS product, oi.quantity
FROM orders o
JOIN order_items oi ON oi.order_id   = o.order_id
JOIN products    p  ON p.product_id  = oi.product_id;
\`\`\`

When the join columns have the **same name** on both sides you can write \`JOIN order_items USING (order_id)\`. \`USING\` also merges the two columns into one output column, so \`SELECT order_id\` is no longer ambiguous. It's concise; many teams still prefer explicit \`ON\` because it reads the same for every join and survives column renames more visibly.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-inner-join-rows',
              prompt:
                'Table `customers` has 3 rows. Table `orders` has 5 rows: customer 1 has 3 orders, customer 2 has 2 orders, customer 3 has none. How many rows does `customers c JOIN orders o ON o.customer_id = c.customer_id` return?',
              options: ['3', '5', '8', '15'],
              answer: 1,
              explanation:
                'Each order matches exactly one customer, so the inner join returns one row per matching pair = 5. 3 would be "one row per customer" (a join does not collapse rows), 8 is just 3+5, and 15 is the Cartesian product before the ON filter.',
              tags: ['sql-joins'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-join-key-names',
              prompt: 'Joining `orders` to `customers` on first and last name is acceptable when the customer table has no duplicates today.',
              answer: false,
              explanation:
                'Names are not keys: two different people can share a name (the employees dataset has exactly that case), and spellings change. Join on the declared key (`customer_id`) so the result stays correct as data grows.',
              tags: ['sql-joins', 'sql-keys'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-join-orders-customers',
            title: 'Who received their orders in 2025?',
            prompt: md`The customer-success team wants a list of every **delivered** order **placed in 2025** with the customer's details. Return **order_id**, **order_ts**, **first_name**, **last_name** and **country**.

Use a half-open range for the year (\`>= '2025-01-01'\` and \`< '2026-01-01'\`), as you learned in Module 2.`,
            starter: `SELECT o.order_id, o.order_ts
FROM orders o
WHERE o.status = 'delivered';`,
            hints: [
              'The name and country live in customers. Which column in orders points at a customer?',
              'Add JOIN customers c ON c.customer_id = o.customer_id, then select c.first_name, c.last_name, c.country.',
              "Finally restrict the year: AND o.order_ts >= '2025-01-01' AND o.order_ts < '2026-01-01'.",
            ],
            solution: `SELECT o.order_id, o.order_ts, c.first_name, c.last_name, c.country
FROM orders o
JOIN customers c ON c.customer_id = o.customer_id
WHERE o.status = 'delivered'
  AND o.order_ts >= '2025-01-01'
  AND o.order_ts <  '2026-01-01';`,
            solutionExplanation: md`The inner join pairs each order with its one customer (orders → customers is many-to-one), so the row count equals the number of matching orders — the join adds columns, not rows. The half-open range catches every timestamp in 2025, including \`2025-12-31 23:59:59.999\`, which \`BETWEEN '2025-01-01' AND '2025-12-31'\` would miss.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Delivered 2025 orders with customer details',
                expected:
                  "SELECT o.order_id, o.order_ts, c.first_name, c.last_name, c.country FROM orders o JOIN customers c ON c.customer_id = o.customer_id WHERE o.status = 'delivered' AND o.order_ts >= '2025-01-01' AND o.order_ts < '2026-01-01'",
              },
            ],
            tags: ['sql-joins'],
          },
        },
        {
          type: 'text',
          md: md`
## Outer joins: keeping rows that have no match

An inner join answers "which pairs match?". Often the question is "show me **all** X, plus Y **if there is one**": all customers with their orders *including customers who never ordered*; all products with sales *including products that never sold*. That is an **outer join**.

\`\`\`sql
SELECT c.customer_id, c.first_name, o.order_id
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id;
\`\`\`

\`LEFT JOIN\` (= \`LEFT OUTER JOIN\`) returns every inner-join row **plus** every row of the *left* table that matched nothing, with the right-hand columns filled with **NULL**. Using the small example above:

| customer | order_id | why |
|---|---|---|
| Ana | 101 | match |
| Ana | 102 | match |
| Ben | 103 | match |
| Chloe | NULL | no match → kept, right side NULL-extended |

The four outer variants differ only in **which unmatched rows they keep**:

\`\`\`mermaid
flowchart TB
  J["Matched pairs<br/>(the INNER JOIN result)"]
  L["+ unmatched LEFT rows<br/>right columns = NULL"]
  R["+ unmatched RIGHT rows<br/>left columns = NULL"]
  J --> INNER["INNER JOIN = matched pairs only"]
  J --> LEFT["LEFT JOIN = matched + unmatched left"]
  L --> LEFT
  J --> RIGHT["RIGHT JOIN = matched + unmatched right"]
  R --> RIGHT
  J --> FULL["FULL JOIN = matched + both unmatched sets"]
  L --> FULL
  R --> FULL
\`\`\`

- **RIGHT JOIN** is a LEFT JOIN written backwards: \`A RIGHT JOIN B\` = \`B LEFT JOIN A\`. Most style guides tell you to rewrite it as a LEFT JOIN so every query reads "start from the table you want all rows of".
- **FULL OUTER JOIN** keeps unmatched rows from **both** sides. Its main job in data engineering is **reconciliation**: comparing two systems that should agree.

A NULL produced by an outer join means "no matching row", which is different from a NULL stored in the data ("value unknown"). If you need to tell them apart, test the join **key** of the right table: \`o.order_id IS NULL\` can only be NULL because there was no match, since \`order_id\` is a NOT NULL primary key.
`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Filtering the right table in WHERE turns a LEFT JOIN into an INNER JOIN',
          md: md`
\`\`\`sql
-- "All Dutch customers, with their cancelled orders if any"  ← WRONG
SELECT c.customer_id, o.order_id
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE c.country = 'Netherlands'
  AND o.status = 'cancelled';   -- NULL-extended rows have status NULL → UNKNOWN → dropped
\`\`\`

\`WHERE\` runs **after** the join (logical order from Module 2). The customers without a cancelled order were NULL-extended, \`o.status = 'cancelled'\` is UNKNOWN for them, and \`WHERE\` throws them away — the LEFT JOIN silently became an INNER JOIN. Put conditions on the **optional** (right-hand) table in the **ON clause**, where they decide *which rows match*, and conditions on the **preserved** (left) table in **WHERE**, where they decide *which rows are in the report*.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-left-join-on-vs-where',
            title: 'Fix the vanishing customers',
            prompt: md`An account manager asked for **every customer in the Netherlands** together with the **order_id of each cancelled order** they have. Customers with no cancelled order must still appear once, with a NULL order_id. Return **customer_id**, **last_name** and **order_id**.

The starter is the query a colleague wrote. Run it, count the customers, and fix it.`,
            starter: `SELECT c.customer_id, c.last_name, o.order_id
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE c.country = 'Netherlands'
  AND o.status = 'cancelled';`,
            hints: [
              'How many Dutch customers are there (SELECT count(*) FROM customers WHERE country = ...)? How many distinct customers does the starter return?',
              'For a customer without a cancelled order, the LEFT JOIN produces o.status = NULL. What does WHERE do with NULL = \'cancelled\'?',
              "Move AND o.status = 'cancelled' into the ON clause; keep c.country = 'Netherlands' in WHERE.",
            ],
            solution: `SELECT c.customer_id, c.last_name, o.order_id
FROM customers c
LEFT JOIN orders o
       ON o.customer_id = c.customer_id
      AND o.status = 'cancelled'
WHERE c.country = 'Netherlands';`,
            solutionExplanation: md`In the ON clause, \`o.status = 'cancelled'\` decides which orders count as a *match*. Customers with no matching order are still preserved by the LEFT JOIN and NULL-extended. In the WHERE clause the same condition ran *after* the join and removed exactly those NULL-extended rows. Rule of thumb: conditions on the optional side of an outer join belong in ON.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Every Dutch customer, cancelled orders where they exist',
                expected:
                  "SELECT c.customer_id, c.last_name, o.order_id FROM customers c LEFT JOIN orders o ON o.customer_id = c.customer_id AND o.status = 'cancelled' WHERE c.country = 'Netherlands'",
              },
            ],
            tags: ['sql-joins', 'sql-outer-joins', 'sql-null'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-right-join-rewrite',
              prompt: 'Which query returns the same rows as `SELECT * FROM orders o RIGHT JOIN customers c ON c.customer_id = o.customer_id`?',
              options: [
                '`SELECT * FROM customers c LEFT JOIN orders o ON c.customer_id = o.customer_id`',
                '`SELECT * FROM orders o LEFT JOIN customers c ON c.customer_id = o.customer_id`',
                '`SELECT * FROM customers c JOIN orders o ON c.customer_id = o.customer_id`',
                '`SELECT * FROM orders o FULL JOIN customers c ON c.customer_id = o.customer_id`',
              ],
              answer: 0,
              explanation:
                'A RIGHT JOIN preserves the right-hand table (customers). Swapping the tables and using LEFT JOIN preserves the same table, so the rows are identical (only the column order differs with SELECT *). Option 2 preserves orders instead, option 3 drops customers without orders, option 4 also keeps orphan orders.',
              tags: ['sql-outer-joins'],
            },
            {
              kind: 'mcq',
              id: 'p3-q-full-join-use',
              prompt: 'The finance export and the payment provider export should contain the same invoices. Which join shows invoices missing on **either** side in one query?',
              options: ['INNER JOIN', 'LEFT JOIN', 'FULL OUTER JOIN', 'CROSS JOIN'],
              answer: 2,
              explanation:
                'FULL OUTER JOIN keeps unmatched rows from both inputs, so "missing in finance" and "missing at the provider" both show up (with NULLs on the missing side). INNER drops both kinds, LEFT only finds one direction, CROSS pairs everything with everything.',
              tags: ['sql-outer-joins', 'data-reconciliation'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## FULL OUTER JOIN for reconciliation

Reconciliation — proving that two systems agree — is a daily data-engineering task: the warehouse vs the source database after a load, the ERP vs the bank, yesterday's snapshot vs today's. The shape is always the same:

\`\`\`sql
SELECT COALESCE(a.key, b.key) AS key,
       a.value AS value_in_a,
       b.value AS value_in_b,
       CASE WHEN b.key IS NULL THEN 'missing_in_b'
            WHEN a.key IS NULL THEN 'missing_in_a'
            ELSE 'value_mismatch' END AS issue
FROM a
FULL JOIN b ON b.key = a.key
WHERE a.key IS NULL                      -- only in b
   OR b.key IS NULL                      -- only in a
   OR a.value IS DISTINCT FROM b.value;  -- in both, but different
\`\`\`

Three details make it correct:

1. **\`COALESCE(a.key, b.key)\`** — on unmatched rows one key is NULL; take whichever side exists.
2. **Test the keys for NULL** to classify the row, never the values (a value may legitimately be NULL).
3. **\`IS DISTINCT FROM\`** (Module 2) compares values NULL-safely.

## Joins at work

In a real data team you rarely write one-off joins; you write *models* (Phase 4 introduces dbt) that join staging tables into reporting tables every night. Two habits prevent most incidents:

- **Know the cardinality of every join** before you write it: one-to-one, many-to-one, or one-to-many. A many-to-one join (orders → customers) never changes the row count of the many side; a one-to-many join multiplies rows. If you expected the first and got the second, your totals are wrong.
- **Check row counts before and after** (\`SELECT count(*)\`), and test key uniqueness in the joined-to table (\`SELECT key, count(*) … GROUP BY key HAVING count(*) > 1\`). Data-quality tools (Phase 4) automate exactly these tests.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-full-outer-reconcile',
            title: 'Reconcile invoices with bank receipts',
            prompt: md`Finance exported its invoices to \`erp_invoices(invoice_no, amount)\` and the bank exported received payments to \`bank_receipts(invoice_no, amount)\` (both created for you). Return one row per **problem** invoice with:

- **invoice_no** (from whichever side has it)
- **erp_amount** and **bank_amount** (NULL when that side has no row)
- **issue**: \`'missing_in_bank'\`, \`'missing_in_erp'\` or \`'amount_mismatch'\`

Invoices present on both sides with the same amount must not appear.`,
            starter: `SELECT e.invoice_no,
       e.amount AS erp_amount,
       b.amount AS bank_amount,
       'amount_mismatch' AS issue
FROM erp_invoices e
JOIN bank_receipts b ON b.invoice_no = e.invoice_no
WHERE e.amount <> b.amount;`,
            hints: [
              'The starter finds mismatches but can never see an invoice that exists on only one side. Which join keeps unmatched rows from both tables?',
              'With FULL JOIN, one of e.invoice_no / b.invoice_no is NULL on unmatched rows. Use COALESCE for the output key and test the keys in a CASE to classify.',
              "WHERE e.invoice_no IS NULL OR b.invoice_no IS NULL OR e.amount <> b.amount, and CASE WHEN b.invoice_no IS NULL THEN 'missing_in_bank' WHEN e.invoice_no IS NULL THEN 'missing_in_erp' ELSE 'amount_mismatch' END",
            ],
            solution: `SELECT COALESCE(e.invoice_no, b.invoice_no) AS invoice_no,
       e.amount AS erp_amount,
       b.amount AS bank_amount,
       CASE WHEN b.invoice_no IS NULL THEN 'missing_in_bank'
            WHEN e.invoice_no IS NULL THEN 'missing_in_erp'
            ELSE 'amount_mismatch'
       END AS issue
FROM erp_invoices e
FULL JOIN bank_receipts b ON b.invoice_no = e.invoice_no
WHERE e.invoice_no IS NULL
   OR b.invoice_no IS NULL
   OR e.amount <> b.amount;`,
            solutionExplanation: md`The FULL JOIN produces matched pairs plus unmatched rows from both sides. Classifying by **key** NULLs is reliable because invoice_no is a primary key on both sides and can only be NULL when the row is missing. The result has five problems: one short payment (INV-1002), two unpaid invoices and two receipts finance never invoiced — the last two are exactly what an INNER or LEFT join would have hidden.`,
            difficulty: 'intermediate',
            datasets: [],
            setup: `CREATE TABLE erp_invoices(invoice_no text PRIMARY KEY, amount numeric(10,2) NOT NULL);
CREATE TABLE bank_receipts(invoice_no text PRIMARY KEY, amount numeric(10,2) NOT NULL);
INSERT INTO erp_invoices VALUES ('INV-1001',120.00),('INV-1002',75.50),('INV-1003',300.00),('INV-1004',42.00),('INV-1005',990.00),('INV-1006',15.25);
INSERT INTO bank_receipts VALUES ('INV-1001',120.00),('INV-1002',75.00),('INV-1004',42.00),('INV-1006',15.25),('INV-1007',60.00),('INV-1008',210.00);`,
            checks: [
              {
                type: 'resultMatches',
                name: 'Five problem invoices, correctly classified',
                expected:
                  "SELECT COALESCE(e.invoice_no, b.invoice_no), e.amount, b.amount, CASE WHEN b.invoice_no IS NULL THEN 'missing_in_bank' WHEN e.invoice_no IS NULL THEN 'missing_in_erp' ELSE 'amount_mismatch' END FROM erp_invoices e FULL JOIN bank_receipts b ON b.invoice_no = e.invoice_no WHERE e.invoice_no IS NULL OR b.invoice_no IS NULL OR e.amount <> b.amount",
              },
            ],
            tags: ['sql-outer-joins', 'data-reconciliation'],
          },
        },
      ],
      commonMistakes: [
        'Filtering the optional side of a LEFT JOIN in WHERE, which silently converts it to an inner join.',
        'Joining on descriptive columns (names, emails) instead of keys.',
        'Leaving columns unqualified in multi-table queries; a later schema change makes them ambiguous or wrong.',
        'Assuming a join returns one row per left-hand row: one-to-many joins multiply rows.',
        'Treating NULLs produced by an outer join as "value is unknown" instead of "no matching row".',
      ],
      troubleshooting: [
        { problem: 'ERROR: column reference "order_id" is ambiguous', fix: 'Both joined tables have that column. Prefix it with the table alias (o.order_id) or join with USING (order_id).' },
        { problem: 'My LEFT JOIN returns fewer rows than the left table has', fix: 'Look for a WHERE condition on the right-hand table; move it into the ON clause, or test for IS NULL explicitly.' },
        { problem: 'ERROR: missing FROM-clause entry for table "c"', fix: 'You used an alias that is not declared (or misspelled it). Every alias must appear after FROM/JOIN, e.g. JOIN customers c.' },
      ],
      references: [
        { title: 'PostgreSQL: Joins Between Tables (tutorial)', url: 'https://www.postgresql.org/docs/current/tutorial-join.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Table Expressions — Joined Tables', url: 'https://www.postgresql.org/docs/current/queries-table-expressions.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Comparison Functions and Operators (IS DISTINCT FROM)', url: 'https://www.postgresql.org/docs/current/functions-comparison.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },
    /* ------------------------------------------------------------------ */
    {
      id: 'p3-self-cross-semi-anti-joins',
      title: 'Self, cross, semi and anti joins',
      summary: 'Join a table to itself, generate every combination on purpose, and answer "has a match" / "has no match" questions without duplicates.',
      minutes: 60,
      objectives: [
        'Write self joins for hierarchies and row-to-row comparisons',
        'Use CROSS JOIN with generate_series to build complete grids (date spines)',
        'Answer existence questions with semi-joins (EXISTS) without duplicating rows',
        'Find missing relationships with anti-joins (NOT EXISTS / LEFT JOIN … IS NULL)',
        'Recognise non-equi joins such as date-range and band lookups',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Self joins: a table that refers to itself

The \`employees\` table has a \`manager_id\` column that points at **another row of the same table**. That is a hierarchy stored as a *self-referencing foreign key*:

\`\`\`mermaid
flowchart TB
  CEO["CEO · manager_id NULL"] --> VP1["VP Engineering"]
  CEO --> VP2["VP Sales"]
  VP1 --> M1["Engineering Manager"]
  M1 --> TL["Team Lead"]
  TL --> IC1["Engineer"]
  TL --> IC2["Engineer"]
\`\`\`

To show each employee next to their manager, join \`employees\` to **itself** under two different aliases. Think of them as two copies: \`e\` is "the employee", \`m\` is "the manager":

\`\`\`sql
SELECT e.emp_id,
       e.first_name || ' ' || e.last_name AS employee,
       m.first_name || ' ' || m.last_name AS manager
FROM employees e
LEFT JOIN employees m ON m.emp_id = e.manager_id;
\`\`\`

Read the ON clause aloud: "the manager row is the row whose emp_id equals my manager_id". Getting the direction backwards (\`m.manager_id = e.emp_id\`) is the classic self-join bug: it pairs each employee with their *reports* instead.

Why \`LEFT JOIN\`? The CEO's \`manager_id\` is NULL, so an inner join would drop the CEO from the list. Hierarchies almost always need the outer join at the top.

Self joins are not only for hierarchies. Any "compare a row with another row of the same table" question is a self join: employees who earn more than their manager, flights whose return leg departs before the outbound arrives, two transactions on the same account within one minute (duplicate detection). Window functions (Module 4) solve many of the "previous row" variants more efficiently, but the self join is the general tool.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-self-join-managers',
            title: 'The org chart as a list',
            prompt: md`Using the **employees** dataset, return every employee with their manager: **emp_id**, **employee** (\`first_name || ' ' || last_name\`) and **manager** (the manager's full name, built the same way). Employees without a manager must appear with a NULL manager.`,
            starter: `SELECT e.emp_id,
       e.first_name || ' ' || e.last_name AS employee,
       m.first_name || ' ' || m.last_name AS manager
FROM employees e
JOIN employees m ON m.emp_id = e.manager_id;`,
            hints: [
              'Compare the row count of the starter with SELECT count(*) FROM employees. Who is missing?',
              "The person at the top has manager_id NULL, so there's no matching m row. Which join keeps rows without a match?",
              'Change JOIN to LEFT JOIN.',
            ],
            solution: `SELECT e.emp_id,
       e.first_name || ' ' || e.last_name AS employee,
       m.first_name || ' ' || m.last_name AS manager
FROM employees e
LEFT JOIN employees m ON m.emp_id = e.manager_id;`,
            solutionExplanation: md`The LEFT JOIN preserves every employee; when \`manager_id\` is NULL, \`m.emp_id = NULL\` is UNKNOWN, no manager row matches, and the manager columns are NULL-extended. With the inner join the top of the hierarchy silently vanished — the kind of bug that makes a headcount report one short.`,
            difficulty: 'beginner',
            datasets: ['employees'],
            checks: [
              {
                type: 'resultMatches',
                name: 'One row per employee, NULL manager at the top',
                expected:
                  "SELECT e.emp_id, e.first_name || ' ' || e.last_name, m.first_name || ' ' || m.last_name FROM employees e LEFT JOIN employees m ON m.emp_id = e.manager_id",
              },
            ],
            tags: ['sql-self-join', 'sql-outer-joins'],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-paid-more-than-manager',
            title: 'Paid more than the boss',
            prompt: md`HR wants to review pay equity. Return every employee who earns **more than their own manager**: **emp_id**, **employee** (full name), **salary**, **manager** (full name) and **manager_salary**.

The starter has a bug that makes it answer a different question. Find it.`,
            starter: `SELECT e.emp_id,
       e.first_name || ' ' || e.last_name AS employee,
       e.salary,
       m.first_name || ' ' || m.last_name AS manager,
       m.salary AS manager_salary
FROM employees e
JOIN employees m ON m.manager_id = e.emp_id
WHERE e.salary > m.salary;`,
            hints: [
              'Read the ON clause aloud: "m is the row whose manager_id is my emp_id". Is m the manager or a report?',
              'The manager row is the one whose emp_id equals the employee\'s manager_id.',
              'JOIN employees m ON m.emp_id = e.manager_id',
            ],
            solution: `SELECT e.emp_id,
       e.first_name || ' ' || e.last_name AS employee,
       e.salary,
       m.first_name || ' ' || m.last_name AS manager,
       m.salary AS manager_salary
FROM employees e
JOIN employees m ON m.emp_id = e.manager_id
WHERE e.salary > m.salary;`,
            solutionExplanation: md`The starter joined each employee to their **direct reports** and listed managers who earn more than one of their reports — nearly every manager. With \`m.emp_id = e.manager_id\` the alias \`m\` really is the manager. An inner join is right here: someone without a manager can't out-earn one.`,
            difficulty: 'intermediate',
            datasets: ['employees'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Only employees who out-earn their manager',
                expected:
                  "SELECT e.emp_id, e.first_name || ' ' || e.last_name, e.salary, m.first_name || ' ' || m.last_name, m.salary FROM employees e JOIN employees m ON m.emp_id = e.manager_id WHERE e.salary > m.salary",
              },
            ],
            tags: ['sql-self-join'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p3-q-self-join-direction',
              prompt: 'Complete the join so that `m` is the manager of `e`: `FROM employees e JOIN employees m ON m.___ = e.___`',
              answers: [['emp_id'], ['manager_id']],
              explanation: 'The manager is the row whose primary key (emp_id) equals the employee\'s foreign key (manager_id). Swapping them returns reports instead of managers.',
              tags: ['sql-self-join'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## CROSS JOIN: every combination, on purpose

\`A CROSS JOIN B\` returns the Cartesian product — every row of A with every row of B, no ON clause. Accidentally it's a disaster (a forgotten join condition on two million-row tables is 10¹² rows). Deliberately, it's how you build **complete grids**:

- every region × every month (so months with no sales show as 0 instead of disappearing)
- every product × every warehouse (to find where an item is *not* stocked)
- every user × every day (for daily-active-user charts with no gaps)

PostgreSQL's \`generate_series\` produces the "every month" side:

\`\`\`sql
SELECT gs::date AS month
FROM generate_series(date '2025-01-01', date '2025-12-01', interval '1 month') AS gs;
\`\`\`

A **date spine** cross-joined with a dimension, then **left-joined** to the facts, is one of the most-used patterns in analytics engineering:

\`\`\`sql
SELECT r.name, m.month, t.target
FROM regions r
CROSS JOIN months m                      -- 4 regions × N months, no gaps
LEFT JOIN monthly_targets t
       ON t.region_id = r.region_id
      AND t.month     = m.month;         -- missing targets show as NULL
\`\`\`

Without the spine, a month that has no row simply isn't in the result — and a chart quietly connects the dots across the gap.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-cross-join-calendar',
            title: 'Find the missing sales target',
            prompt: md`Using the **sales** dataset, the planning team suspects a regional monthly target was never entered. Build the complete grid of **every region × every month** from the earliest to the latest month in \`monthly_targets\` and return **region** (the region name), **month** and **target** — with target NULL where no row exists.

The starter already builds the month spine in a \`WITH\` clause (a *common table expression* — a named sub-result; Module 4 covers them properly). Fix the main query.`,
            starter: `WITH months AS (
  SELECT gs::date AS month
  FROM (SELECT min(month) AS lo, max(month) AS hi FROM monthly_targets) b,
       generate_series(b.lo, b.hi, interval '1 month') AS gs
)
SELECT r.name AS region, t.month, t.target
FROM regions r
JOIN monthly_targets t ON t.region_id = r.region_id;`,
            hints: [
              'The starter never uses months, so it can only show targets that exist.',
              'Every region must meet every month: regions CROSS JOIN months. Then attach targets with a LEFT JOIN on both region_id and month.',
              'FROM regions r CROSS JOIN months m LEFT JOIN monthly_targets t ON t.region_id = r.region_id AND t.month = m.month — and select m.month, not t.month.',
            ],
            solution: `WITH months AS (
  SELECT gs::date AS month
  FROM (SELECT min(month) AS lo, max(month) AS hi FROM monthly_targets) b,
       generate_series(b.lo, b.hi, interval '1 month') AS gs
)
SELECT r.name AS region, m.month, t.target
FROM regions r
CROSS JOIN months m
LEFT JOIN monthly_targets t
       ON t.region_id = r.region_id
      AND t.month = m.month;`,
            solutionExplanation: md`The CROSS JOIN guarantees one row per (region, month); the LEFT JOIN then fills in the target where one exists. Selecting \`m.month\` (from the spine) instead of \`t.month\` matters: on the missing row \`t.month\` is NULL. Add \`WHERE t.target IS NULL\` to turn the grid into a "missing data" alert — a check data teams schedule every month.`,
            difficulty: 'intermediate',
            datasets: ['sales'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Complete region × month grid with NULL for the gap',
                expected:
                  "WITH months AS (SELECT gs::date AS month FROM (SELECT min(month) AS lo, max(month) AS hi FROM monthly_targets) b, generate_series(b.lo, b.hi, interval '1 month') gs) SELECT r.name, m.month, t.target FROM regions r CROSS JOIN months m LEFT JOIN monthly_targets t ON t.region_id = r.region_id AND t.month = m.month",
              },
            ],
            tags: ['sql-cross-join', 'sql-date-spine', 'sql-outer-joins'],
          },
        },
        {
          type: 'text',
          md: md`
## Semi-joins: "has at least one match"

"Which customers bought something from Electronics?" sounds like a join, but a plain join returns one row **per matching order line** — a customer with 7 electronics purchases appears 7 times. Slapping \`DISTINCT\` on top hides the symptom but makes the database build and then de-duplicate all those rows.

The precise tool is a **semi-join**: keep each left row **once** if at least one match exists. SQL spells it \`EXISTS\` (or \`IN\` with a subquery):

\`\`\`sql
SELECT c.customer_id, c.first_name, c.last_name
FROM customers c
WHERE EXISTS (
  SELECT 1
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  JOIN products p     ON p.product_id = oi.product_id
  WHERE o.customer_id = c.customer_id          -- correlation to the outer row
    AND p.category = 'Electronics'
);
\`\`\`

\`EXISTS\` stops at the first match, never duplicates the outer row, and never returns columns from the inner tables. The planner turns it into a "Semi Join" node (you'll see it in EXPLAIN in Module 6).

## Anti-joins: "has no match"

The opposite question — customers who **never** ordered, products never sold, items without a supplier — is an **anti-join**. Two correct spellings:

\`\`\`sql
-- 1. NOT EXISTS (preferred: clear, NULL-safe)
SELECT c.customer_id, c.email
FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id);

-- 2. LEFT JOIN … IS NULL (the same plan in PostgreSQL)
SELECT c.customer_id, c.email
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE o.order_id IS NULL;      -- test a NOT NULL column of the right table
\`\`\`

And one dangerous spelling you met in Module 2: \`NOT IN (subquery)\`, which returns nothing at all if the subquery yields a single NULL.

\`\`\`mermaid
flowchart LR
  Q{"Business question"} -->|"show columns from both"| J["JOIN"]
  Q -->|"keep left rows that HAVE a match, once"| S["Semi-join: EXISTS"]
  Q -->|"keep left rows with NO match"| A["Anti-join: NOT EXISTS"]
  Q -->|"all left rows + match if any"| L["LEFT JOIN"]
\`\`\`
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-semi-join-electronics',
            title: 'Electronics buyers, each once',
            prompt: md`Marketing wants to invite everyone who has **ever bought a product in the 'Electronics' category** to a launch event. Return **customer_id**, **first_name** and **last_name** — each customer exactly once.`,
            starter: `SELECT c.customer_id, c.first_name, c.last_name
FROM customers c
JOIN orders o       ON o.customer_id = c.customer_id
JOIN order_items oi ON oi.order_id = o.order_id
JOIN products p     ON p.product_id = oi.product_id
WHERE p.category = 'Electronics';`,
            hints: [
              'Count the rows of the starter and the number of distinct customer_ids in it. Why is there a difference?',
              'You only need to know whether at least one electronics line exists for each customer: that is EXISTS.',
              "WHERE EXISTS (SELECT 1 FROM orders o JOIN order_items oi ON oi.order_id = o.order_id JOIN products p ON p.product_id = oi.product_id WHERE o.customer_id = c.customer_id AND p.category = 'Electronics')",
            ],
            solution: `SELECT c.customer_id, c.first_name, c.last_name
FROM customers c
WHERE EXISTS (
  SELECT 1
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  JOIN products p     ON p.product_id = oi.product_id
  WHERE o.customer_id = c.customer_id
    AND p.category = 'Electronics'
);`,
            solutionExplanation: md`The join version returns one row per electronics *order line*, so loyal customers appear many times — send that list to an email tool and they get the invitation repeatedly. \`EXISTS\` keeps each customer once. \`SELECT DISTINCT\` on the join would also produce the right rows, but it states the intent less clearly and makes the database generate and then throw away the duplicates.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Each electronics buyer exactly once',
                expected:
                  "SELECT c.customer_id, c.first_name, c.last_name FROM customers c WHERE EXISTS (SELECT 1 FROM orders o JOIN order_items oi ON oi.order_id = o.order_id JOIN products p ON p.product_id = oi.product_id WHERE o.customer_id = c.customer_id AND p.category = 'Electronics')",
              },
            ],
            tags: ['sql-semi-join', 'sql-joins'],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-anti-join-never-ordered',
            title: 'Signed up, never bought',
            prompt: md`The growth team wants to send a first-purchase voucher. Return **customer_id**, **email** and **signup_date** for every customer who has **never placed any order**.`,
            starter: `SELECT DISTINCT c.customer_id, c.email, c.signup_date
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id;`,
            hints: [
              'The starter returns the customers who DID order. You need the complement.',
              'Keep a customer when no order row exists for them: WHERE NOT EXISTS (…).',
              'WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id) — or LEFT JOIN orders o … WHERE o.order_id IS NULL.',
            ],
            solution: `SELECT c.customer_id, c.email, c.signup_date
FROM customers c
WHERE NOT EXISTS (
  SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id
);`,
            solutionExplanation: md`An anti-join keeps left rows that have **no** match. \`NOT EXISTS\` is NULL-safe and reads like the question. The \`LEFT JOIN … WHERE o.order_id IS NULL\` form is equivalent (PostgreSQL plans both as a Hash Anti Join); make sure you test a column that can only be NULL because the match is missing, such as the right table's primary key.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Customers without any order',
                expected: 'SELECT c.customer_id, c.email, c.signup_date FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)',
              },
            ],
            tags: ['sql-anti-join'],
          },
        },
        {
          type: 'text',
          md: md`
## Non-equi joins: matching on ranges

Join conditions don't have to be \`=\`. Any boolean expression works, and **range joins** are common:

\`\`\`sql
-- Which salary was in force for each employee on 2025-06-30?
SELECT e.emp_id, sh.salary
FROM employees e
JOIN salary_history sh
  ON sh.emp_id = e.emp_id
 AND sh.effective_from <= date '2025-06-30'
 AND NOT EXISTS (                       -- … and no later change before that date
       SELECT 1 FROM salary_history later
       WHERE later.emp_id = sh.emp_id
         AND later.effective_from >  sh.effective_from
         AND later.effective_from <= date '2025-06-30');
\`\`\`

Other classics: assigning orders to price bands (\`ON o.total >= b.min_total AND o.total < b.max_total\`), matching events to the campaign that was live at the time, and joining a fact to the version of a dimension that was valid then (slowly changing dimensions, Phase 4). Range joins can't use a hash table, so on large tables they rely on indexes or sorting — keep an eye on performance (Module 6).
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-semi-vs-join',
              prompt: 'Why is `WHERE EXISTS (…)` usually better than `JOIN … ` + `SELECT DISTINCT` for "customers who bought X"?',
              options: [
                'EXISTS returns each outer row at most once and can stop at the first match',
                'EXISTS is the only way to read from two tables',
                'DISTINCT is not allowed together with JOIN',
                'EXISTS automatically creates an index',
              ],
              answer: 0,
              explanation: 'A semi-join states "at least one match" directly, never multiplies the outer rows and can stop early. DISTINCT works but builds the duplicates first; joins obviously read two tables; DISTINCT and JOIN combine fine; nothing creates indexes automatically.',
              tags: ['sql-semi-join'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-anti-join-is-null-col',
              prompt: 'In the `LEFT JOIN … WHERE right_table.some_column IS NULL` anti-join, any column of the right table can be tested.',
              answer: false,
              explanation: 'Only a column that is never NULL in real rows (the primary key or join key) proves the row is missing. A nullable column would also be NULL for genuine matches whose value happens to be NULL, so those matches would be wrongly reported as "no match".',
              tags: ['sql-anti-join', 'sql-null'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Reversing the direction of a self join (m.manager_id = e.emp_id instead of m.emp_id = e.manager_id).',
        'Using an inner self join for a hierarchy and losing the root (manager_id IS NULL).',
        'Forgetting a join condition and creating an accidental Cartesian product.',
        'Using JOIN + DISTINCT to answer an existence question instead of EXISTS.',
        'Writing an anti-join with NOT IN over a nullable subquery column.',
      ],
      troubleshooting: [
        { problem: 'A query suddenly returns millions of rows or runs forever', fix: 'Look for a table in FROM/JOIN without a join condition (or with a condition that is always true). That is an accidental cross join.' },
        { problem: 'ERROR: table name "employees" specified more than once', fix: 'A self join needs a different alias for each copy: FROM employees e JOIN employees m …' },
        { problem: 'My date-spine report still has gaps', fix: 'Make sure you select the date from the spine (m.month), not from the fact table, and that the facts are attached with a LEFT JOIN.' },
      ],
      references: [
        { title: 'PostgreSQL: Table Expressions — Joined Tables (CROSS, LATERAL, self joins)', url: 'https://www.postgresql.org/docs/current/queries-table-expressions.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Subquery Expressions (EXISTS, IN, NOT IN)', url: 'https://www.postgresql.org/docs/current/functions-subquery.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Set Returning Functions (generate_series)', url: 'https://www.postgresql.org/docs/current/functions-srf.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },
    /* ------------------------------------------------------------------ */
    {
      id: 'p3-group-by-aggregates',
      title: 'Aggregation: GROUP BY, HAVING and FILTER',
      summary: 'Summarise many rows into one per group, filter groups, and pivot categories into columns with conditional aggregation.',
      minutes: 55,
      objectives: [
        'Explain how GROUP BY collapses rows and which columns may appear in SELECT',
        'Use COUNT(*), COUNT(col), COUNT(DISTINCT col), SUM, AVG, MIN, MAX correctly with NULLs',
        'Choose between WHERE (rows) and HAVING (groups)',
        'Pivot rows into columns with FILTER and CASE-based conditional aggregation',
        'Use string_agg, bool_or and percentile_cont for richer summaries',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## From rows to answers

Executives don't read 3,000 order lines; they read "Electronics earned €48,210 last quarter". **Aggregation** turns many rows into one summary value, and **GROUP BY** produces one summary row **per group**:

\`\`\`mermaid
flowchart LR
  R["order_items rows<br/>(one per line)"] --> G{"GROUP BY category"}
  G --> E["Electronics · 812 lines"]
  G --> B["Books · 403 lines"]
  G --> H["Home & Kitchen · 377 lines"]
  E --> S1["SUM(...) → 1 row"]
  B --> S2["SUM(...) → 1 row"]
  H --> S3["SUM(...) → 1 row"]
\`\`\`

\`\`\`sql
SELECT p.category,
       count(*)                                              AS lines,
       sum(oi.quantity)                                      AS units,
       round(sum(oi.quantity * oi.unit_price * (1 - oi.discount)), 2) AS net_revenue
FROM order_items oi
JOIN products p ON p.product_id = oi.product_id
GROUP BY p.category
ORDER BY net_revenue DESC;
\`\`\`

## The one rule of GROUP BY

After grouping, each output row represents a **whole group**. So every expression in SELECT must be either:

1. a **grouping column** (\`p.category\`) — the same for all rows in the group, or
2. an **aggregate** (\`count(*)\`, \`sum(…)\`) — one value computed from all rows in the group.

\`SELECT p.category, p.name, sum(…) … GROUP BY p.category\` fails with *"column p.name must appear in the GROUP BY clause or be used in an aggregate function"*: which of the 12 product names in the group should it show? (PostgreSQL relaxes the rule in one safe case: if you group by a table's **primary key**, you may select any other column of that table, because it's functionally determined.)

## Aggregates and NULL

| Function | Counts / uses | NULL behaviour |
|---|---|---|
| \`count(*)\` | rows | counts every row |
| \`count(col)\` | non-NULL values | ignores NULLs |
| \`count(DISTINCT col)\` | distinct non-NULL values | ignores NULLs |
| \`sum\`, \`avg\`, \`min\`, \`max\` | non-NULL values | ignore NULLs; return NULL for an empty set |

\`avg(amount)\` over (100, NULL, 200) is **150**, not 100: the NULL is ignored, not treated as 0. If business rules say "missing means zero", write \`avg(COALESCE(amount, 0))\`. And \`sum\` of no rows is NULL, not 0 — wrap it in \`COALESCE(sum(x), 0)\` when a report needs a number.

**Grouping by an expression** is how you bucket time: \`date_trunc('month', order_ts)\` truncates every timestamp to the first instant of its month, so all of March lands in one group.

The products table has one product whose category is NULL. GROUP BY treats all NULLs as **one group** (unlike \`=\`, where NULL never equals NULL). Label it for humans with \`COALESCE(p.category, 'Uncategorised')\`.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-revenue-by-category',
            title: 'Net revenue by category',
            prompt: md`Return the **net revenue per product category** for all orders that were **not cancelled**: columns **category** (show \`'Uncategorised'\` instead of NULL) and **revenue** = \`sum(quantity * unit_price * (1 - discount))\` from \`order_items\`, rounded to 2 decimals. Sort by revenue, highest first.`,
            starter: `SELECT p.category,
       round(sum(${NET_LINE}), 2) AS revenue
FROM order_items oi
JOIN orders o   ON o.order_id = oi.order_id
JOIN products p ON p.product_id = oi.product_id
WHERE o.status <> 'cancelled'
ORDER BY revenue DESC;`,
            hints: [
              'Run it: PostgreSQL complains that p.category must appear in GROUP BY. Why?',
              'Add GROUP BY on the category expression you select.',
              "SELECT COALESCE(p.category, 'Uncategorised') AS category, … GROUP BY COALESCE(p.category, 'Uncategorised') ORDER BY revenue DESC",
            ],
            solution: `SELECT COALESCE(p.category, 'Uncategorised') AS category,
       round(sum(${NET_LINE}), 2) AS revenue
FROM order_items oi
JOIN orders o   ON o.order_id = oi.order_id
JOIN products p ON p.product_id = oi.product_id
WHERE o.status <> 'cancelled'
GROUP BY COALESCE(p.category, 'Uncategorised')
ORDER BY revenue DESC;`,
            solutionExplanation: md`WHERE removes cancelled orders **before** grouping, GROUP BY forms one group per category, and \`sum\` collapses each group. The unit price comes from \`order_items\`, not \`products\`: the line stores the price **at the time of sale**, while \`products.unit_price\` is today's list price — using the latter is a classic analytics bug.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Revenue per category, highest first',
                ordered: true,
                expected: `SELECT COALESCE(p.category, 'Uncategorised'), round(sum(${NET_LINE}), 2) AS revenue FROM order_items oi JOIN orders o ON o.order_id = oi.order_id JOIN products p ON p.product_id = oi.product_id WHERE o.status <> 'cancelled' GROUP BY 1 ORDER BY revenue DESC`,
              },
            ],
            tags: ['sql-aggregation', 'sql-group-by'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-avg-null',
              prompt: '`SELECT avg(x) FROM t` where x has the values 10, NULL, 20, NULL. What is returned?',
              options: ['7.5', '15', 'NULL', 'An error'],
              answer: 1,
              explanation: 'Aggregates ignore NULLs, so avg = (10 + 20) / 2 = 15. 7.5 would treat NULL as 0 (use COALESCE for that). The result is NULL only if all values are NULL.',
              tags: ['sql-aggregation', 'sql-null'],
            },
            {
              kind: 'mcq',
              id: 'p3-q-group-by-rule',
              prompt: 'Which query is valid in PostgreSQL?',
              options: [
                '`SELECT country, city, count(*) FROM customers GROUP BY country`',
                '`SELECT country, count(*) FROM customers GROUP BY country`',
                '`SELECT country, count(*) FROM customers`',
                '`SELECT * , count(*) FROM customers GROUP BY country`',
              ],
              answer: 1,
              explanation: 'Every selected column must be grouped or aggregated. Option 1 selects city without grouping it; option 3 mixes a plain column with an aggregate and has no GROUP BY; option 4 selects every column.',
              tags: ['sql-group-by'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## WHERE filters rows, HAVING filters groups

Remember the logical order: \`FROM → WHERE → GROUP BY → HAVING → SELECT\`. WHERE runs before groups exist, so it can't see \`count(*)\`. **HAVING** runs after grouping and filters whole groups:

\`\`\`sql
-- Customers with at least 10 non-cancelled orders
SELECT customer_id, count(*) AS orders
FROM orders
WHERE status <> 'cancelled'          -- row filter: which orders count
GROUP BY customer_id
HAVING count(*) >= 10;               -- group filter: which customers qualify
\`\`\`

Put every condition that doesn't involve an aggregate in **WHERE**: it shrinks the data before the expensive grouping step, and it's clearer.

## FILTER and conditional aggregation: pivoting

Reports often want categories **as columns**: one row per month, one column per channel. Each aggregate can carry its own row filter with the standard \`FILTER\` clause:

\`\`\`sql
SELECT date_trunc('month', order_ts)::date              AS month,
       count(*) FILTER (WHERE channel = 'web')          AS web,
       count(*) FILTER (WHERE channel = 'mobile')       AS mobile,
       count(*)                                         AS total
FROM orders
GROUP BY 1
ORDER BY 1;
\`\`\`

\`GROUP BY 1\` means "the first select-list expression" — handy for long expressions, but write names in production code where readability matters. Databases without FILTER (MySQL, older SQL Server) use \`sum(CASE WHEN channel = 'web' THEN 1 ELSE 0 END)\`, which is called **conditional aggregation** — you'll see both in the wild.

## Useful aggregates beyond SUM

- \`string_agg(name, ', ' ORDER BY name)\` — concatenate values into one string (great for readable reports).
- \`array_agg(x)\` / \`jsonb_agg(x)\` — collect values into an array / JSON array.
- \`bool_or(cond)\` / \`bool_and(cond)\` — "any" / "all" rows satisfy a condition.
- \`percentile_cont(0.5) WITHIN GROUP (ORDER BY amount)\` — the median, an *ordered-set aggregate*. Medians resist outliers far better than averages: one €50,000 B2B order moves the average order value a lot and the median not at all.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-having-repeat-customers',
            title: 'Loyal customers',
            prompt: md`Return **customer_id** and **orders** (the number of their orders that are **not cancelled**) for every customer with **at least 10** such orders.`,
            starter: `SELECT customer_id, count(*) AS orders
FROM orders
WHERE status <> 'cancelled'
  AND count(*) >= 10
GROUP BY customer_id;`,
            hints: [
              'Read the error: aggregate functions are not allowed in WHERE. When does WHERE run compared to grouping?',
              'Conditions on aggregates go in a clause that runs after GROUP BY.',
              "Keep WHERE status <> 'cancelled', and add HAVING count(*) >= 10 after GROUP BY.",
            ],
            solution: `SELECT customer_id, count(*) AS orders
FROM orders
WHERE status <> 'cancelled'
GROUP BY customer_id
HAVING count(*) >= 10;`,
            solutionExplanation: md`WHERE decides which **rows** take part (non-cancelled orders), GROUP BY builds one group per customer, and HAVING keeps the **groups** whose count reaches 10. Moving the status condition into HAVING would not even be possible — status is not a grouping column.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Customers with 10+ non-cancelled orders',
                expected: "SELECT customer_id, count(*) FROM orders WHERE status <> 'cancelled' GROUP BY customer_id HAVING count(*) >= 10",
              },
            ],
            tags: ['sql-having', 'sql-group-by'],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-filter-pivot-channel',
            title: 'Orders per channel, pivoted',
            prompt: md`Build the monthly channel report for **2025**: one row per month with columns **month** (a \`date\`, first day of the month), **web**, **mobile**, **marketplace** (order counts for each channel) and **total**. Include orders of every status and sort by month.`,
            starter: `SELECT date_trunc('month', order_ts)::date AS month,
       channel,
       count(*) AS orders
FROM orders
WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01'
GROUP BY 1, 2
ORDER BY 1, 2;`,
            hints: [
              'The starter is in "long" format: one row per (month, channel). The report needs one row per month, so group by month only.',
              'Each channel becomes its own aggregate with a row filter: count(*) FILTER (WHERE channel = ...).',
              "SELECT date_trunc('month', order_ts)::date AS month, count(*) FILTER (WHERE channel = 'web') AS web, … , count(*) AS total … GROUP BY 1 ORDER BY 1",
            ],
            solution: `SELECT date_trunc('month', order_ts)::date              AS month,
       count(*) FILTER (WHERE channel = 'web')          AS web,
       count(*) FILTER (WHERE channel = 'mobile')       AS mobile,
       count(*) FILTER (WHERE channel = 'marketplace')  AS marketplace,
       count(*)                                         AS total
FROM orders
WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01'
GROUP BY 1
ORDER BY 1;`,
            solutionExplanation: md`Grouping by month alone gives 12 rows; each \`FILTER\` limits one aggregate to one channel, turning the channel values into columns (a *pivot*). \`total\` should equal web + mobile + marketplace — if a new channel appeared in the data, it would show up only in total, which is a handy built-in sanity check.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Twelve monthly rows with one column per channel',
                ordered: true,
                expected:
                  "SELECT date_trunc('month', order_ts)::date, count(*) FILTER (WHERE channel = 'web'), count(*) FILTER (WHERE channel = 'mobile'), count(*) FILTER (WHERE channel = 'marketplace'), count(*) FROM orders WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01' GROUP BY 1 ORDER BY 1",
              },
            ],
            tags: ['sql-filter-clause', 'sql-pivot', 'sql-aggregation'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-where-vs-having',
              prompt: 'You want departments whose **average salary exceeds 80,000**, counting only **active** employees. Where does each condition go?',
              options: [
                "status = 'active' in WHERE, avg(salary) > 80000 in HAVING",
                'Both in WHERE',
                'Both in HAVING',
                "status = 'active' in HAVING, avg(salary) > 80000 in WHERE",
              ],
              answer: 0,
              explanation: 'Row conditions (status) go in WHERE so inactive employees never enter the groups; aggregate conditions go in HAVING. Aggregates are not allowed in WHERE, and status is not a grouping column, so it cannot be used in HAVING without an aggregate.',
              tags: ['sql-having'],
            },
            {
              kind: 'fill',
              id: 'p3-q-filter-clause',
              prompt: 'Complete the pivot column: `count(*) ___ (WHERE channel = \'web\') AS web`',
              answers: [['FILTER']],
              explanation: 'The FILTER clause restricts the rows a single aggregate sees. The portable alternative is sum(CASE WHEN channel = \'web\' THEN 1 ELSE 0 END).',
              tags: ['sql-filter-clause'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Selecting a column that is neither grouped nor aggregated.',
        'Putting aggregate conditions in WHERE, or row conditions in HAVING.',
        'Assuming avg() treats NULL as zero, or that sum() of no rows is 0.',
        'Using products.unit_price (today\'s list price) instead of the price stored on the order line.',
        'Grouping by a formatted string (to_char) and then sorting it alphabetically instead of by date.',
      ],
      troubleshooting: [
        { problem: 'ERROR: column "x" must appear in the GROUP BY clause or be used in an aggregate function', fix: 'Add x to GROUP BY if it defines the group, or wrap it in an aggregate (min, max, string_agg) if you only need one value per group.' },
        { problem: 'ERROR: aggregate functions are not allowed in WHERE', fix: 'Move the condition into HAVING (after GROUP BY).' },
        { problem: 'A monthly report shows no row for a month with zero sales', fix: 'GROUP BY can only form groups that have rows. Left-join the aggregate to a generate_series month spine (previous lesson).' },
      ],
      references: [
        { title: 'PostgreSQL: Aggregate Functions', url: 'https://www.postgresql.org/docs/current/functions-aggregate.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Aggregate Expressions (FILTER, ORDER BY within aggregates)', url: 'https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-AGGREGATES', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: GROUP BY and HAVING Clauses', url: 'https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-GROUP', publisher: 'PostgreSQL Global Development Group' },
      ],
    },
    /* ------------------------------------------------------------------ */
    {
      id: 'p3-join-pitfalls-grouping-sets',
      title: 'Join fan-out, duplicates, and ROLLUP / GROUPING SETS',
      summary: 'Catch the joins that silently inflate totals, fix them by aggregating first, and produce subtotals with ROLLUP, CUBE and GROUPING SETS.',
      minutes: 60,
      objectives: [
        'Explain join fan-out and recognise it in row counts and totals',
        'Fix fan-out by aggregating each child table before joining',
        'Know when COUNT(DISTINCT) is a valid fix and when it is not',
        'Produce subtotals and grand totals with ROLLUP, CUBE and GROUPING SETS, and label them with GROUPING()',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## The most expensive bug in analytics

A finance analyst asks for "items sold and amount paid per customer". The obvious query:

\`\`\`sql
SELECT o.customer_id,
       sum(oi.quantity * oi.unit_price * (1 - oi.discount)) AS items_value,
       sum(p.amount)                                         AS paid
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
LEFT JOIN payments p ON p.order_id = o.order_id
GROUP BY o.customer_id;
\`\`\`

It runs, it returns plausible numbers, and it is **wrong**. An order with 3 lines and 2 payments (a split payment) produces 3 × 2 = **6 joined rows**: every line is repeated once per payment, and every payment once per line. Both sums are inflated.

\`\`\`mermaid
flowchart LR
  O["order 501"] --> L1["line 1 · €20"]
  O --> L2["line 2 · €30"]
  O --> L3["line 3 · €50"]
  O --> P1["payment A · €60"]
  O --> P2["payment B · €40"]
  L1 & L2 & L3 -.->|"× 2 payments"| X["6 joined rows<br/>items_value = €200 (true €100)<br/>paid = €300 (true €100)"]
  P1 & P2 -.->|"× 3 lines"| X
\`\`\`

This is **fan-out**: joining one parent to **two independent child tables** (lines and payments are both "many" relative to the order) multiplies them by each other. It also happens with a single child when the "one" side isn't really unique — e.g. a customers table with duplicate rows for the same customer_id after a bad load, or a dimension with two "current" rows.

### How to detect it

- **Row counts**: \`count(*)\` after the join vs the number of rows of the table you meant to count.
- **Reconcile a total**: \`sum(amount)\` from \`payments\` alone must equal the paid column summed over the report.
- **Test key uniqueness** of every table on the "one" side of a join: \`SELECT key, count(*) FROM t GROUP BY key HAVING count(*) > 1\` must return nothing.

### How to fix it: aggregate first, then join

Bring each child table to the grain you want (**one row per customer**) *before* joining, so every join is one-to-one:

\`\`\`sql
WITH items AS (
  SELECT o.customer_id, sum(oi.quantity * oi.unit_price * (1 - oi.discount)) AS items_value
  FROM orders o JOIN order_items oi ON oi.order_id = o.order_id
  GROUP BY o.customer_id
), paid AS (
  SELECT o.customer_id, sum(p.amount) AS paid
  FROM orders o JOIN payments p ON p.order_id = o.order_id
  GROUP BY o.customer_id
)
SELECT i.customer_id, i.items_value, COALESCE(p.paid, 0) AS paid
FROM items i
LEFT JOIN paid p ON p.customer_id = i.customer_id;
\`\`\`

(\`WITH\` names intermediate results — *common table expressions*, covered in depth in Module 4. A subquery in FROM does the same job.)

**COUNT(DISTINCT …) is a partial fix**: \`count(DISTINCT o.order_id)\` counts orders correctly even after fan-out, but there is no "sum distinct" that works for money — \`sum(DISTINCT amount)\` would merge two genuinely different €40 payments into one. When sums are involved, aggregate before joining.

The vocabulary data teams use for this is **grain**: "the grain of this table is one row per order line". Every model should state its grain, and every join should preserve it or deliberately change it.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-fan-out-fix',
            title: 'Stop the double counting',
            prompt: md`Return one row per customer who has **at least one order line**, with:

- **customer_id**
- **items_value** — \`sum(quantity * unit_price * (1 - discount))\` over all their order lines, rounded to 2 decimals
- **paid** — the sum of all their payments (refunds are negative amounts and count too), **0** when they have none, rounded to 2 decimals

Include orders of every status. The starter double counts; fix it so both columns are correct.`,
            starter: `SELECT o.customer_id,
       round(sum(${NET_LINE}), 2) AS items_value,
       round(COALESCE(sum(p.amount), 0), 2) AS paid
FROM orders o
JOIN order_items oi ON oi.order_id = o.order_id
LEFT JOIN payments p ON p.order_id = o.order_id
GROUP BY o.customer_id;`,
            hints: [
              'Pick one customer and compare sum(amount) straight from payments with the starter\'s paid value. Why is it bigger?',
              'Aggregate order_items per customer in one CTE and payments per customer in another, then join the two results on customer_id.',
              'WITH items AS (… GROUP BY o.customer_id), paid AS (… GROUP BY o.customer_id) SELECT i.customer_id, round(i.items_value, 2), round(COALESCE(p.paid, 0), 2) FROM items i LEFT JOIN paid p ON p.customer_id = i.customer_id',
            ],
            solution: `WITH items AS (
  SELECT o.customer_id,
         sum(${NET_LINE}) AS items_value
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  GROUP BY o.customer_id
), paid AS (
  SELECT o.customer_id, sum(p.amount) AS paid
  FROM orders o
  JOIN payments p ON p.order_id = o.order_id
  GROUP BY o.customer_id
)
SELECT i.customer_id,
       round(i.items_value, 2) AS items_value,
       round(COALESCE(p.paid, 0), 2) AS paid
FROM items i
LEFT JOIN paid p ON p.customer_id = i.customer_id;`,
            solutionExplanation: md`Each CTE reduces one child table to the target grain (one row per customer), so the final join is one-to-one and cannot multiply anything. The LEFT JOIN keeps customers whose orders have no payment yet, and COALESCE turns their missing total into 0. A good habit: check that \`sum(paid)\` over your result equals \`SELECT sum(amount) FROM payments\` — reconciling totals catches fan-out instantly.`,
            difficulty: 'advanced',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Correct items value and payments per customer',
                expected: `WITH items AS (SELECT o.customer_id, sum(${NET_LINE}) AS v FROM orders o JOIN order_items oi ON oi.order_id = o.order_id GROUP BY o.customer_id), paid AS (SELECT o.customer_id, sum(p.amount) AS paid FROM orders o JOIN payments p ON p.order_id = o.order_id GROUP BY o.customer_id) SELECT i.customer_id, round(i.v, 2), round(COALESCE(p.paid, 0), 2) FROM items i LEFT JOIN paid p ON p.customer_id = i.customer_id`,
              },
            ],
            tags: ['sql-fan-out', 'sql-joins', 'sql-aggregation'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-fan-out-factor',
              prompt: 'An order has 4 lines and 3 payments. After `orders JOIN order_items JOIN payments`, how many rows does that order produce?',
              options: ['1', '4', '7', '12'],
              answer: 3,
              explanation: 'Each of the 4 lines pairs with each of the 3 payments: 4 × 3 = 12 rows. Sums over either child are therefore inflated (lines ×3, payments ×4).',
              tags: ['sql-fan-out'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-sum-distinct',
              prompt: '`sum(DISTINCT p.amount)` is a safe fix for fan-out on payment totals.',
              answer: false,
              explanation: 'DISTINCT removes equal values, not duplicate rows: two genuine €40 payments would be counted once. Only count(DISTINCT key) is safe after fan-out; for sums, aggregate each child before joining.',
              tags: ['sql-fan-out'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Subtotals: ROLLUP, CUBE and GROUPING SETS

Finance reports need **subtotals and a grand total**, not just the detail rows. You could \`UNION ALL\` three GROUP BY queries — or ask PostgreSQL to compute several groupings in one pass:

\`\`\`sql
SELECT r.name AS region, s.name AS rep, sum(d.amount) AS won
FROM deals d
JOIN sales_reps s ON s.rep_id = d.rep_id
JOIN regions r    ON r.region_id = s.region_id
WHERE d.stage = 'won'
GROUP BY ROLLUP (r.name, s.name)
ORDER BY r.name NULLS LAST, s.name NULLS LAST;
\`\`\`

\`ROLLUP (a, b)\` is shorthand for the grouping sets \`(a, b)\`, \`(a)\` and \`()\`: detail per rep, a subtotal per region, and the grand total. In subtotal rows the rolled-up column is **NULL**.

| Clause | Produces groupings | Typical use |
|---|---|---|
| \`ROLLUP (a, b)\` | (a,b), (a), () | hierarchies: region → rep, year → month |
| \`CUBE (a, b)\` | (a,b), (a), (b), () | every combination for cross-tab analysis |
| \`GROUPING SETS ((a), (b))\` | exactly the sets you list | custom combinations, e.g. by channel **and** by country in one query |

### Telling subtotal NULLs from data NULLs

If the data itself contains NULLs (the uncategorised product!), a NULL in the output is ambiguous. \`GROUPING(col)\` returns **1** when \`col\` was rolled up in that row and **0** otherwise:

\`\`\`sql
SELECT CASE WHEN GROUPING(r.name) = 1 THEN 'All regions' ELSE r.name END AS region,
       CASE WHEN GROUPING(s.name) = 1 THEN 'Subtotal'    ELSE s.name END AS rep,
       sum(d.amount) AS won
FROM deals d
JOIN sales_reps s ON s.rep_id = d.rep_id
JOIN regions r    ON r.region_id = s.region_id
WHERE d.stage = 'won'
GROUP BY ROLLUP (r.name, s.name);
\`\`\`

In a modern stack, BI tools often compute subtotals themselves; ROLLUP shines when SQL **is** the report (scheduled CSV exports, finance reconciliations) or when you materialise aggregate tables at several grains for a dashboard.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-rollup-region-rep',
            title: 'Won revenue with subtotals',
            prompt: md`Using the **sales** dataset, report the total \`amount\` of **won** deals by **region** (region name) and **rep** (rep name), **including** one subtotal row per region (rep is NULL) and one grand-total row (both NULL). Return three columns: **region**, **rep**, **won_amount**. Leave the NULLs of subtotal rows as NULL.`,
            starter: `SELECT r.name AS region, s.name AS rep, sum(d.amount) AS won_amount
FROM deals d
JOIN sales_reps s ON s.rep_id = d.rep_id
JOIN regions r    ON r.region_id = s.region_id
WHERE d.stage = 'won'
GROUP BY r.name, s.name;`,
            hints: [
              'The starter has only detail rows. You need two more levels: per region, and overall.',
              'One GROUP BY extension produces (region, rep), (region) and () in a single query.',
              'GROUP BY ROLLUP (r.name, s.name)',
            ],
            solution: `SELECT r.name AS region, s.name AS rep, sum(d.amount) AS won_amount
FROM deals d
JOIN sales_reps s ON s.rep_id = d.rep_id
JOIN regions r    ON r.region_id = s.region_id
WHERE d.stage = 'won'
GROUP BY ROLLUP (r.name, s.name)
ORDER BY r.name NULLS LAST, s.name NULLS LAST;`,
            solutionExplanation: md`\`ROLLUP (r.name, s.name)\` adds a subtotal for each region and a grand total in the same scan. The \`ORDER BY … NULLS LAST\` puts each subtotal under its reps and the grand total at the bottom, like a spreadsheet. To label the subtotal rows, wrap the columns in \`CASE WHEN GROUPING(…) = 1 THEN 'Total' …\`.`,
            difficulty: 'intermediate',
            datasets: ['sales'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Detail rows, region subtotals and a grand total',
                expected:
                  "SELECT r.name, s.name, sum(d.amount) FROM deals d JOIN sales_reps s ON s.rep_id = d.rep_id JOIN regions r ON r.region_id = s.region_id WHERE d.stage = 'won' GROUP BY ROLLUP (r.name, s.name)",
              },
            ],
            tags: ['sql-rollup', 'sql-grouping-sets'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-cube-sets',
              prompt: 'How many grouping sets does `GROUP BY CUBE (country, channel, segment)` compute?',
              options: ['3', '4', '6', '8'],
              answer: 3,
              explanation: 'CUBE produces every subset of its columns: 2³ = 8 grouping sets, from (country, channel, segment) down to (). ROLLUP of three columns would produce 4.',
              tags: ['sql-grouping-sets'],
            },
            {
              kind: 'mcq',
              id: 'p3-q-grouping-fn',
              prompt: 'Why use `GROUPING(category)` instead of `category IS NULL` to detect a subtotal row?',
              options: [
                'Because the data itself may contain NULL categories, which would be mistaken for subtotals',
                'Because IS NULL is not allowed after GROUP BY',
                'Because GROUPING() is faster than IS NULL',
                'Because ROLLUP replaces NULLs with empty strings',
              ],
              answer: 0,
              explanation: 'A NULL in a rolled-up column can mean "all categories" or "the category is unknown in the data". GROUPING() returns 1 only for the former. IS NULL is allowed, speed is irrelevant, and ROLLUP really does produce NULLs.',
              tags: ['sql-grouping-sets', 'sql-null'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Joining a parent to two child tables and summing either child (fan-out).',
        'Using sum(DISTINCT …) or DISTINCT on the whole result to "fix" inflated totals.',
        'Not stating or checking the grain of a table before joining it.',
        'Confusing subtotal NULLs from ROLLUP with NULLs in the data; use GROUPING().',
        'Re-implementing subtotals with several UNION ALL queries that drift apart over time.',
      ],
      troubleshooting: [
        { problem: 'Revenue in my report is higher than in the finance system', fix: 'Compare count(*) before and after each join and test the uniqueness of the join keys on the "one" side. Aggregate child tables before joining.' },
        { problem: 'ROLLUP subtotal rows appear in random places', fix: 'Add ORDER BY with NULLS LAST on the rolled-up columns (or order by GROUPING(col)).' },
        { problem: 'ERROR: column must appear in the GROUP BY clause when using ROLLUP', fix: 'Every non-aggregated select column must be one of the ROLLUP/GROUPING SETS columns (or be wrapped in an aggregate).' },
      ],
      references: [
        { title: 'PostgreSQL: GROUPING SETS, CUBE, and ROLLUP', url: 'https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-GROUPING-SETS', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Grouping Operations (GROUPING function)', url: 'https://www.postgresql.org/docs/current/functions-aggregate.html#FUNCTIONS-GROUPING-TABLE', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: WITH Queries (Common Table Expressions)', url: 'https://www.postgresql.org/docs/current/queries-with.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p3-q-m3-left-join-count',
      prompt: '`customers` has 200 rows; 47 customers have no orders; the others have 1,200 orders between them. How many rows does `customers LEFT JOIN orders` return?',
      options: ['200', '1,200', '1,247', '1,400'],
      answer: 2,
      explanation: 'The 1,200 matched pairs plus one NULL-extended row for each of the 47 customers without orders = 1,247.',
      tags: ['sql-outer-joins'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m3-where-outer',
      prompt: 'Adding `WHERE o.status = \'delivered\'` to `customers c LEFT JOIN orders o …` still returns customers without orders.',
      answer: false,
      explanation: 'For NULL-extended rows o.status is NULL, the WHERE condition is UNKNOWN and the row is removed: the outer join behaves like an inner join. Put the condition in ON instead.',
      tags: ['sql-outer-joins', 'sql-null'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m3-anti',
      prompt: 'Which query lists products that have **never** been ordered, safely even if order_items.product_id could contain NULL?',
      options: [
        '`SELECT * FROM products WHERE product_id NOT IN (SELECT product_id FROM order_items)`',
        '`SELECT * FROM products p WHERE NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.product_id = p.product_id)`',
        '`SELECT p.* FROM products p JOIN order_items oi ON oi.product_id <> p.product_id`',
        '`SELECT DISTINCT p.* FROM products p JOIN order_items oi USING (product_id)`',
      ],
      answer: 1,
      explanation: 'NOT EXISTS is the NULL-safe anti-join. NOT IN returns no rows if the subquery yields a NULL; the <> join pairs each product with every other line; the last query returns products that WERE ordered.',
      tags: ['sql-anti-join'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m3-cross',
      prompt: 'A join without any join condition that pairs every row of A with every row of B is a ___ JOIN.',
      answers: [['CROSS']],
      explanation: 'CROSS JOIN produces the Cartesian product. Deliberate uses: date spines and complete grids; accidental uses: runaway queries.',
      tags: ['sql-cross-join'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m3-count-col',
      prompt: '`SELECT count(*), count(email), count(DISTINCT email) FROM customers` returns (200, 196, 190). What does this tell you?',
      options: [
        '4 customers have a NULL email, and some non-NULL emails are shared by more than one row',
        '4 customers have duplicate emails and 10 have NULL emails',
        'The table has 190 unique customers',
        'count(DISTINCT) is broken',
      ],
      answer: 0,
      explanation: 'count(*) − count(email) = 4 NULL emails; count(email) − count(DISTINCT email) = 6 surplus rows sharing an email. It says nothing about "unique customers" (one person may use two emails).',
      tags: ['sql-aggregation', 'sql-null', 'data-quality'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m3-having',
      prompt: 'Which clause can reference `sum(amount)` to filter results?',
      options: ['WHERE', 'HAVING', 'ON', 'FROM'],
      answer: 1,
      explanation: 'HAVING is evaluated after GROUP BY, when aggregates exist. WHERE and ON filter individual rows before grouping; FROM names inputs.',
      tags: ['sql-having'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m3-group-null',
      prompt: 'GROUP BY puts all rows with a NULL category into a single group.',
      answer: true,
      explanation: 'For grouping (and DISTINCT), NULLs are treated as equal to each other, so they form one group — even though NULL = NULL is UNKNOWN in a WHERE clause.',
      tags: ['sql-group-by', 'sql-null'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m3-fanout-fix',
      prompt: 'A report joins orders to order_items and to shipments (an order can ship in several parcels) and sums item revenue. Revenue is too high. The best fix is:',
      options: [
        'Aggregate order_items (and shipments, if needed) to one row per order before joining',
        'Add DISTINCT to the SELECT',
        'Use sum(DISTINCT revenue)',
        'Switch the joins to LEFT JOIN',
      ],
      answer: 0,
      explanation: 'Fan-out comes from joining two independent child tables. Reducing each to the order grain first makes the joins one-to-one. DISTINCT and sum(DISTINCT) remove legitimate equal values, and LEFT JOIN changes which rows are kept, not the multiplication.',
      tags: ['sql-fan-out'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m3-rollup',
      prompt: '`GROUP BY ROLLUP (year, month)` produces which grouping sets?',
      options: ['(year, month) only', '(year, month), (year), ()', '(year, month), (year), (month), ()', '(year), (month)'],
      answer: 1,
      explanation: 'ROLLUP walks a hierarchy from the most detailed level up to the grand total. The version that also includes (month) on its own is CUBE.',
      tags: ['sql-rollup'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m3-semi',
      prompt: 'A query that keeps each outer row once if at least one matching row exists is a ___-join, written in SQL with ___.',
      answers: [['semi'], ['EXISTS', 'IN']],
      explanation: 'Semi-joins (EXISTS / IN subquery) test existence without multiplying rows; anti-joins (NOT EXISTS) test absence.',
      tags: ['sql-semi-join'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m3-self',
      prompt: 'Which problem is most naturally solved with a **self join**?',
      options: [
        'Pairs of bank transactions on the same account less than 60 seconds apart',
        'Total revenue per country',
        'Customers who never ordered',
        'Every region × every month',
      ],
      answer: 0,
      explanation: 'Comparing rows of the same table to each other is the self-join use case (t1 JOIN t2 ON same account AND time difference < 60 s AND t1.id < t2.id). The others are an aggregate, an anti-join and a cross join.',
      tags: ['sql-self-join'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m3-using',
      prompt: '`JOIN order_items USING (order_id)` outputs a single merged `order_id` column, so `SELECT order_id` is not ambiguous.',
      answer: true,
      explanation: 'USING merges the equally named join columns into one output column. With ON, both copies exist and must be qualified.',
      tags: ['sql-joins'],
    },
  ],
  assignment: {
    title: 'Country performance pack',
    md: md`
The head of e-commerce wants a one-page **country performance** table for the board deck. You will build it carefully, defending every number.

**Deliverable** (graded below): one query returning, per customer **country**:

| column | definition |
|---|---|
| country | \`customers.country\` |
| customers | number of distinct customers with at least one **non-cancelled** order |
| orders | number of **non-cancelled** orders |
| revenue | \`sum(quantity * unit_price * (1 - discount))\` of those orders' lines, rounded to 2 decimals |
| avg_order_value | revenue ÷ orders, rounded to 2 decimals (compute it from the unrounded revenue) |

**Then, outside the grader, write down for yourself:**

1. The grain of each intermediate result you built.
2. One reconciliation query that proves your total revenue equals the revenue computed directly from \`order_items\` for non-cancelled orders.
3. One sentence on why \`count(*)\` after joining order lines would have been wrong for the **orders** column.
`,
    exercise: {
      kind: 'sql',
      id: 'p3-ex-m3-assignment-country-kpis',
      title: 'Country performance pack',
      prompt: md`Return **country**, **customers**, **orders**, **revenue** and **avg_order_value** exactly as defined in the assignment table (non-cancelled orders only; revenue and average rounded to 2 decimals, the average computed from unrounded revenue).`,
      starter: `SELECT c.country,
       count(DISTINCT c.customer_id) AS customers,
       count(*) AS orders,
       round(sum(${NET_LINE}), 2) AS revenue,
       round(sum(${NET_LINE}) / count(*), 2) AS avg_order_value
FROM customers c
JOIN orders o       ON o.customer_id = c.customer_id
JOIN order_items oi ON oi.order_id = o.order_id
WHERE o.status <> 'cancelled'
GROUP BY c.country;`,
      hints: [
        'Check the orders column: count(*) runs after joining order lines. What grain is each row?',
        'Build one row per order first (order_id, customer_id, order total) in a CTE, then join customers and aggregate per country.',
        'WITH order_totals AS (SELECT o.order_id, o.customer_id, sum(… ) AS total FROM orders o JOIN order_items oi … WHERE o.status <> \'cancelled\' GROUP BY o.order_id, o.customer_id) SELECT c.country, count(DISTINCT ot.customer_id), count(*), round(sum(ot.total), 2), round(sum(ot.total) / count(*), 2) FROM order_totals ot JOIN customers c … GROUP BY c.country',
      ],
      solution: `WITH order_totals AS (
  SELECT o.order_id,
         o.customer_id,
         sum(${NET_LINE}) AS total
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status <> 'cancelled'
  GROUP BY o.order_id, o.customer_id
)
SELECT c.country,
       count(DISTINCT ot.customer_id)      AS customers,
       count(*)                            AS orders,
       round(sum(ot.total), 2)             AS revenue,
       round(sum(ot.total) / count(*), 2)  AS avg_order_value
FROM order_totals ot
JOIN customers c ON c.customer_id = ot.customer_id
GROUP BY c.country
ORDER BY revenue DESC;`,
      solutionExplanation: md`The CTE fixes the grain at **one row per order**, so \`count(*)\` counts orders and the average divides by the right number. In the starter, each order appeared once per line, so "orders" was really "order lines" and the average order value was about half the truth. Revenue happened to be right in the starter (summing lines is fine at line grain) — fan-out bugs often hide inside one correct-looking column.`,
      difficulty: 'intermediate',
      datasets: ['ecommerce'],
      checks: [
        {
          type: 'resultMatches',
          name: 'Correct KPIs per country',
          expected: `WITH ot AS (SELECT o.order_id, o.customer_id, sum(${NET_LINE}) AS total FROM orders o JOIN order_items oi ON oi.order_id = o.order_id WHERE o.status <> 'cancelled' GROUP BY o.order_id, o.customer_id) SELECT c.country, count(DISTINCT ot.customer_id), count(*), round(sum(ot.total), 2), round(sum(ot.total) / count(*), 2) FROM ot JOIN customers c ON c.customer_id = ot.customer_id GROUP BY c.country`,
        },
      ],
      tags: ['sql-fan-out', 'sql-aggregation', 'sql-joins'],
    },
  },
};

export default m3;
