import type { Module } from '../../types';
import { md } from './md';

const m2: Module = {
  id: 'p3-m2-sql-fundamentals',
  title: 'SQL Fundamentals',
  summary:
    'Read data precisely: SELECT and WHERE, the logical order a query is evaluated in, NULLs and three-valued logic, sorting, pagination, DISTINCT, CASE expressions and the string and date functions you will use every day.',
  objectives: [
    'Write SELECT queries with projections, aliases and correct boolean filters',
    'Predict how NULL behaves in comparisons, filters, NOT IN, aggregates and sorting',
    'Sort deterministically, paginate with LIMIT/OFFSET and keyset pagination, and de-duplicate with DISTINCT and DISTINCT ON',
    'Transform values with CASE, casts, string functions and date/time functions',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p3-select-where',
      title: 'SELECT, WHERE and the logical order of a query',
      summary: 'Choose columns, filter rows with boolean logic, and understand the order in which PostgreSQL logically evaluates each clause.',
      minutes: 45,
      objectives: [
        'Explain the logical processing order FROM → WHERE → GROUP BY → HAVING → SELECT → DISTINCT → ORDER BY → LIMIT',
        'Filter with comparison operators, IN, BETWEEN, LIKE and ILIKE',
        'Combine conditions with AND, OR, NOT and parentheses without precedence bugs',
        'Use half-open ranges for dates and timestamps',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why the order of clauses matters

SQL reads like English — \`SELECT … FROM … WHERE … ORDER BY …\` — but the database does **not** evaluate it top to bottom. It evaluates it in a *logical* order, and almost every confusing SQL error ("column does not exist" when you can see it right there) comes from not knowing that order.

\`\`\`mermaid
flowchart LR
  F["1 FROM / JOIN<br/>which rows exist"] --> W["2 WHERE<br/>keep matching rows"]
  W --> G["3 GROUP BY<br/>form groups"]
  G --> H["4 HAVING<br/>keep matching groups"]
  H --> S["5 SELECT<br/>compute output columns"]
  S --> D["6 DISTINCT<br/>remove duplicates"]
  D --> O["7 ORDER BY<br/>sort"]
  O --> L["8 LIMIT / OFFSET<br/>cut"]
\`\`\`

Consequences you'll use daily:

- **A column alias defined in SELECT doesn't exist yet in WHERE** (step 2 runs before step 5). \`SELECT unit_price * 1.2 AS gross FROM products WHERE gross > 100\` fails; repeat the expression in WHERE or use a subquery/CTE.
- **ORDER BY can use aliases** because it runs after SELECT.
- **WHERE filters rows before grouping; HAVING filters groups after** (Module 3).
- **LIMIT happens last**: \`ORDER BY … LIMIT 10\` gives the top 10 of the *sorted* result.

The *physical* execution can be very different — the planner may read an index first, push filters into joins, or run steps in parallel — but it always produces the same answer as this logical order.

## Projection: choosing and naming columns

\`\`\`sql
SELECT p.name,
       p.unit_price,
       p.unit_price * 1.21 AS price_incl_vat,   -- computed column with an alias
       'EUR' AS currency                         -- a constant column
FROM products AS p;                              -- table alias p
\`\`\`

- \`AS\` names an output column; without it PostgreSQL invents names like \`?column?\`.
- A **table alias** (\`products AS p\`, or just \`products p\`) shortens references and becomes essential once you join tables.
- **Identifiers vs literals:** single quotes make a text *value* (\`'EUR'\`); double quotes make an *identifier* (\`"Order Date"\`). PostgreSQL folds unquoted identifiers to lower case, so \`SELECT Name FROM Products\` works, but \`"Name"\` would look for a column literally named with a capital N.

## Filtering rows with WHERE

\`WHERE\` keeps only the rows for which a boolean condition is **true**.

| Operator | Meaning | Example |
|---|---|---|
| \`=\`, \`<>\` (or \`!=\`) | equal, not equal | \`status = 'delivered'\` |
| \`<\`, \`<=\`, \`>\`, \`>=\` | ordering comparisons | \`unit_price >= 50\` |
| \`IN (…)\` | equals any value in a list | \`status IN ('cancelled', 'returned')\` |
| \`BETWEEN a AND b\` | \`>= a AND <= b\` (inclusive both ends) | \`quantity BETWEEN 2 AND 5\` |
| \`LIKE\` | pattern match, case-sensitive | \`sku LIKE 'SKU-00%'\` |
| \`ILIKE\` | pattern match, case-insensitive (PostgreSQL) | \`subject ILIKE '%refund%'\` |
| \`IS NULL\` | value is missing | \`city IS NULL\` (next lesson) |

Text comparisons are **case-sensitive**: \`status = 'Delivered'\` matches nothing if the data says \`'delivered'\`.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-filter-status-in',
            title: 'Orders that went wrong',
            prompt: md`Customer service is reviewing problem orders. Return **order_id**, **customer_id**, **status** and **order_ts** for every order whose status is \`'cancelled'\` **or** \`'returned'\`. Use \`IN\`.`,
            starter: `SELECT order_id, customer_id, status, order_ts\nFROM orders\nWHERE status = 'cancelled';`,
            hints: [
              'You need rows matching either of two values of the same column.',
              "IN takes a parenthesised, comma-separated list of literals: status IN ('a', 'b').",
              "SELECT order_id, customer_id, status, order_ts FROM orders WHERE status IN ('cancelled', 'returned');",
            ],
            solution: `SELECT order_id, customer_id, status, order_ts\nFROM orders\nWHERE status IN ('cancelled', 'returned');`,
            solutionExplanation: md`\`status IN ('cancelled', 'returned')\` is shorthand for \`status = 'cancelled' OR status = 'returned'\`. It's shorter, harder to get wrong when combined with other conditions, and the planner treats it efficiently (it can use one index scan with an array of keys).`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [{ type: 'resultMatches', name: 'All cancelled and returned orders', expected: "SELECT order_id, customer_id, status, order_ts FROM orders WHERE status IN ('cancelled','returned')" }],
            tags: ['sql-where'],
          },
        },
        {
          type: 'text',
          md: md`
## AND, OR, NOT — and the precedence trap

\`NOT\` binds tighter than \`AND\`, which binds tighter than \`OR\`. So

\`\`\`sql
WHERE txn_type = 'withdrawal' OR txn_type = 'fee' AND abs(amount) >= 500
\`\`\`

is evaluated as

\`\`\`sql
WHERE txn_type = 'withdrawal' OR (txn_type = 'fee' AND abs(amount) >= 500)
\`\`\`

— **every** withdrawal, of any size, plus large fees. The query runs without error and returns plausible-looking rows, which is exactly what makes this bug dangerous. The fix is parentheses (or \`IN\`):

\`\`\`sql
WHERE txn_type IN ('withdrawal', 'fee') AND abs(amount) >= 500
\`\`\`

**Rule:** whenever a WHERE clause mixes \`AND\` and \`OR\`, add parentheses even if you think they're unnecessary. Reviewers will thank you.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-alias-in-where',
              prompt: '`SELECT quantity * unit_price AS line_total FROM order_items WHERE line_total > 100;` fails with *column "line_total" does not exist*. Why?',
              options: [
                'Aliases must be written in double quotes',
                'WHERE is evaluated before SELECT, so the alias does not exist yet',
                'You cannot multiply numeric columns',
                'line_total is a reserved word',
              ],
              answer: 1,
              explanation:
                'In the logical order WHERE (step 2) runs before SELECT (step 5), so aliases defined in SELECT are not visible. Repeat the expression in WHERE, or compute it in a subquery/CTE. Quoting, arithmetic and reserved words are not the issue.',
              tags: ['sql-logical-order'],
            },
            {
              kind: 'mcq',
              id: 'p3-q-precedence',
              prompt: 'How does PostgreSQL evaluate `WHERE a OR b AND c`?',
              options: ['`(a OR b) AND c`', '`a OR (b AND c)`', 'Left to right, so `(a OR b) AND c`', 'It raises an ambiguity error'],
              answer: 1,
              explanation: 'AND has higher precedence than OR, so `b AND c` is grouped first. This is the same in every mainstream SQL dialect — and the reason to always add explicit parentheses.',
              tags: ['sql-where'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-precedence-bug',
            title: 'Fix the precedence bug',
            prompt: md`The fraud team's query is supposed to list **withdrawals or fees whose absolute amount is at least 500** from the banking \`transactions\` table, returning **txn_id**, **account_id**, **txn_type** and **amount**. It runs, but returns small withdrawals too. Fix it.

(Some banks store money leaving an account as negative numbers, so the query uses \`abs(amount)\` to work with either convention.)`,
            starter: `SELECT txn_id, account_id, txn_type, amount\nFROM transactions\nWHERE txn_type = 'withdrawal' OR txn_type = 'fee' AND abs(amount) >= 500;`,
            hints: [
              'Work out how AND and OR are grouped in the current WHERE clause.',
              'The amount condition must apply to both transaction types: group the two type conditions together.',
              "WHERE (txn_type = 'withdrawal' OR txn_type = 'fee') AND abs(amount) >= 500 — or use txn_type IN ('withdrawal','fee').",
            ],
            solution: `SELECT txn_id, account_id, txn_type, amount\nFROM transactions\nWHERE txn_type IN ('withdrawal', 'fee')\n  AND abs(amount) >= 500;`,
            solutionExplanation: md`The original was parsed as \`withdrawal OR (fee AND big)\`. Using \`IN\` removes the OR entirely, which makes precedence a non-issue; explicit parentheses work too. A good habit when testing a fix: count rows before and after, and spot-check a row that *should* have been excluded (a 40.00 withdrawal).`,
            difficulty: 'beginner',
            datasets: ['banking'],
            checks: [{ type: 'resultMatches', name: 'Only large withdrawals and fees', expected: "SELECT txn_id, account_id, txn_type, amount FROM transactions WHERE (txn_type = 'withdrawal' OR txn_type = 'fee') AND abs(amount) >= 500" }],
            tags: ['sql-where', 'sql-boolean-logic'],
          },
        },
        {
          type: 'text',
          md: md`
## Ranges: BETWEEN and the timestamp trap

\`BETWEEN\` is inclusive on both ends: \`unit_price BETWEEN 20 AND 100\` includes 20.00 and 100.00. That's fine for integers and prices, but treacherous for **timestamps**:

\`\`\`sql
-- Intends "all of January", silently drops almost all of 31 January:
WHERE order_ts BETWEEN '2025-01-01' AND '2025-01-31'
-- '2025-01-31' means 2025-01-31 00:00:00, so 31 Jan 09:15 is excluded.
\`\`\`

Use a **half-open range** — inclusive start, exclusive end — for anything time-based:

\`\`\`sql
WHERE order_ts >= '2025-01-01' AND order_ts < '2025-02-01'
\`\`\`

Half-open ranges tile perfectly (each month's end is the next month's start, no gaps, no overlaps), work for dates and timestamps alike, and can use an index on \`order_ts\`. Every incremental pipeline you'll build uses this pattern to pick "rows since the last run".

## Pattern matching: LIKE and ILIKE

- \`%\` matches any sequence of characters (including none); \`_\` matches exactly one character.
- \`LIKE\` is case-sensitive; PostgreSQL's \`ILIKE\` is case-insensitive.
- To match a literal \`%\` or \`_\`, escape it: \`LIKE '50\%%'\`.

\`\`\`sql
SELECT ticket_id, subject
FROM support_tickets
WHERE subject ILIKE '%refund%';      -- "Refund please", "REFUND", "partial refund"
\`\`\`

Performance note: a pattern that starts with \`%\` can't use an ordinary B-tree index — the database must check every row. For big tables, full-text search or trigram indexes (the \`pg_trgm\` extension) solve this; for exploratory queries it's fine.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-between-timestamp',
              prompt:
                "`order_ts` is a timestamp. Which filter returns **every** order placed in March 2025, including one at `2025-03-31 18:40`?",
              options: [
                "`WHERE order_ts BETWEEN '2025-03-01' AND '2025-03-31'`",
                "`WHERE order_ts >= '2025-03-01' AND order_ts < '2025-04-01'`",
                "`WHERE order_ts > '2025-03-01' AND order_ts <= '2025-03-31'`",
                "`WHERE order_ts LIKE '2025-03%'`",
              ],
              answer: 1,
              explanation:
                "The half-open range includes all of 31 March and nothing from April. `'2025-03-31'` as a timestamp means midnight, so the BETWEEN and `<=` versions drop almost the whole last day (and `>` also drops midnight on 1 March). LIKE on a timestamp is an error in PostgreSQL (there is no `timestamptz ~~ text` operator) and could never use an index.",
              tags: ['sql-where', 'sql-dates'],
            },
            {
              kind: 'fill',
              id: 'p3-q-like-underscore',
              prompt: "In a LIKE pattern, `%` matches any run of characters and ___ matches exactly one character.",
              answers: [['_', 'underscore', 'an underscore']],
              explanation:
                "`_` is the single-character wildcard: `'A_C'` matches 'ABC' and 'A-C' but not 'AC' or 'ABBC'. Escape it (`\\_`) when you need a literal underscore, e.g. in SKU codes.",
              tags: ['sql-pattern-matching'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-price-band-active',
            title: 'Mid-range products that are still on sale',
            prompt: md`Merchandising wants every **active** product priced **from 20 to 100 inclusive**. Return **name**, **category** and **unit_price**.`,
            starter: `SELECT name, category, unit_price\nFROM products\nWHERE unit_price BETWEEN 20 AND 100;`,
            hints: [
              'Two conditions must both hold: the price range and the active flag.',
              'active is a boolean column: you can write active = true or simply active.',
              'SELECT name, category, unit_price FROM products WHERE unit_price BETWEEN 20 AND 100 AND active;',
            ],
            solution: `SELECT name, category, unit_price\nFROM products\nWHERE unit_price BETWEEN 20 AND 100\n  AND active;`,
            solutionExplanation: md`\`BETWEEN 20 AND 100\` is inclusive on both ends, which is what "from 20 to 100 inclusive" asks for. A boolean column is already a condition, so \`AND active\` is idiomatic; \`active = true\` and \`active IS TRUE\` also work (the last one treats NULL as not-true, a distinction you'll meet in the next lesson).`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [{ type: 'resultMatches', name: 'Active products priced 20–100', expected: 'SELECT name, category, unit_price FROM products WHERE unit_price >= 20 AND unit_price <= 100 AND active' }],
            tags: ['sql-where'],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-ilike-tickets',
            title: 'Find refund tickets in any spelling',
            prompt: md`The support tool stores free-text ticket subjects typed by customers, in any capitalisation. A table \`support_tickets(ticket_id, customer_id, subject, priority)\` has been created for you. Return **ticket_id** and **subject** for every ticket whose subject mentions **refund** anywhere, in any case ("Refund", "REFUND", "refunded"…).`,
            starter: `SELECT ticket_id, subject\nFROM support_tickets\nWHERE subject LIKE '%refund%';`,
            hints: [
              'LIKE is case-sensitive, so "Refund" does not match \'%refund%\'.',
              'PostgreSQL has a case-insensitive variant of LIKE.',
              "WHERE subject ILIKE '%refund%'  (lower(subject) LIKE '%refund%' also works)",
            ],
            solution: `SELECT ticket_id, subject\nFROM support_tickets\nWHERE subject ILIKE '%refund%';`,
            solutionExplanation: md`\`ILIKE\` compares case-insensitively. The portable alternative is \`lower(subject) LIKE '%refund%'\`, which also works on databases without \`ILIKE\`. Both need to scan every row because of the leading \`%\`.`,
            difficulty: 'beginner',
            datasets: [],
            setup: `CREATE TABLE support_tickets(ticket_id int PRIMARY KEY, customer_id int, subject text NOT NULL, priority text NOT NULL);
INSERT INTO support_tickets VALUES
 (1, 12, 'Where is my parcel?', 'normal'),
 (2, 40, 'Refund for damaged lamp', 'high'),
 (3, 7, 'REFUND NOT RECEIVED!!!', 'urgent'),
 (4, 19, 'Change delivery address', 'normal'),
 (5, 55, 'Item refunded twice?', 'normal'),
 (6, 61, 'Invoice copy please', 'low'),
 (7, 3, 'partial refund request', 'normal'),
 (8, 90, 'Cannot log in', 'high'),
 (9, 12, 'Wrong size, want exchange not a Refund', 'normal');`,
            checks: [{ type: 'resultMatches', name: 'All five refund tickets', expected: "SELECT ticket_id, subject FROM support_tickets WHERE lower(subject) LIKE '%refund%'" }],
            tags: ['sql-where', 'sql-pattern-matching'],
          },
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Explore before you filter',
          md: md`Before writing \`WHERE status = 'Delivered'\`, check what the values actually are: \`SELECT DISTINCT status FROM orders;\`. Real data has \`'delivered'\`, \`'Delivered'\` and \`'delivered '\` with a trailing space more often than you'd hope. Profiling distinct values first is a habit that saves hours.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

Filtering is where analytical correctness is won or lost. At ShopFlow:

- **Incremental extraction** — the nightly job pulls \`WHERE updated_at >= :last_run AND updated_at < :this_run\`: a half-open range, so no row is loaded twice or skipped at the boundary.
- **Business definitions** — "net revenue" excludes \`status IN ('cancelled', 'returned')\`. Getting one OR wrong changes the CFO's number. Teams put such definitions in one shared model (Phase 7's dbt) rather than retyping them.
- **Triage queries** — support uses \`ILIKE\` searches on ticket subjects to route tickets until a proper classifier exists.

The pattern behind all three: write the filter, then **verify it** with counts and spot checks of rows that should and shouldn't match.
`,
        },
      ],
      commonMistakes: [
        'Referencing a SELECT alias in WHERE (WHERE runs first).',
        'Mixing AND and OR without parentheses.',
        'Using BETWEEN with timestamps and silently dropping the last day.',
        'Using double quotes for text values ("delivered") — that makes an identifier, not a string.',
        'Assuming text comparison is case-insensitive.',
      ],
      troubleshooting: [
        { problem: 'ERROR: column "delivered" does not exist', fix: 'You wrote "delivered" in double quotes. Use single quotes for text values: status = \'delivered\'.' },
        { problem: 'My filter returns zero rows but I can see matching data', fix: 'Check case and whitespace with SELECT DISTINCT col, length(col) FROM t; then use ILIKE, lower() or trim() as needed.' },
      ],
      references: [
        { title: 'Queries: Overview', url: 'https://www.postgresql.org/docs/current/queries-overview.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Comparison Functions and Operators', url: 'https://www.postgresql.org/docs/current/functions-comparison.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Pattern Matching (LIKE, ILIKE, regular expressions)', url: 'https://www.postgresql.org/docs/current/functions-matching.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-null-three-valued-logic',
      title: 'NULL and three-valued logic',
      summary: 'What NULL means, why `= NULL` never matches, the NOT IN trap, IS DISTINCT FROM, COALESCE/NULLIF, and how NULLs behave in aggregates and sorting.',
      minutes: 45,
      objectives: [
        'Evaluate expressions under three-valued logic (TRUE, FALSE, UNKNOWN)',
        'Filter correctly with IS NULL / IS NOT NULL',
        'Explain and avoid the NOT IN + NULL trap using NOT EXISTS',
        'Compare nullable values with IS DISTINCT FROM',
        'Use COALESCE and NULLIF, and predict NULL handling in aggregates and ORDER BY',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## What NULL is — and isn't

\`NULL\` is a marker meaning **"no value here"**. Depending on context it can mean *unknown* (we don't know the customer's city), *not applicable* (a cancelled order has no delivery date) or *not yet* (a shipment hasn't been delivered). It is **not** zero, not an empty string and not the text \`'NULL'\`.

Because NULL means "unknown", SQL can't say whether \`NULL = 5\` is true or false — so it says **UNKNOWN**. SQL logic has three truth values: TRUE, FALSE and UNKNOWN. This is called **three-valued logic (3VL)**.

| Expression | Result |
|---|---|
| \`NULL = 5\` | UNKNOWN |
| \`NULL = NULL\` | UNKNOWN (two unknowns are not known to be equal) |
| \`NULL <> 5\` | UNKNOWN |
| \`NULL + 1\` | NULL |
| \`'Ana' \|\| NULL\` | NULL |
| \`NULL IS NULL\` | TRUE |

### The truth tables

| AND | TRUE | FALSE | UNKNOWN |
|---|---|---|---|
| **TRUE** | TRUE | FALSE | UNKNOWN |
| **FALSE** | FALSE | FALSE | FALSE |
| **UNKNOWN** | UNKNOWN | FALSE | UNKNOWN |

| OR | TRUE | FALSE | UNKNOWN |
|---|---|---|---|
| **TRUE** | TRUE | TRUE | TRUE |
| **FALSE** | TRUE | FALSE | UNKNOWN |
| **UNKNOWN** | TRUE | UNKNOWN | UNKNOWN |

\`NOT UNKNOWN\` is UNKNOWN. A useful intuition: replace UNKNOWN with "could be either". \`FALSE AND ?\` is FALSE whatever \`?\` is; \`TRUE OR ?\` is TRUE; everything else stays unknown.

### WHERE keeps only TRUE

This is the rule that bites: **\`WHERE\` keeps a row only if the condition is TRUE**. Rows where it is FALSE *or UNKNOWN* are dropped. So:

\`\`\`sql
SELECT * FROM shipments WHERE delivered_ts = NULL;   -- always zero rows!
SELECT * FROM shipments WHERE delivered_ts IS NULL;  -- the undelivered ones
\`\`\`

And a subtler case — the "everything except X" filter silently drops NULLs:

\`\`\`sql
-- Customers not in Germany... except those with an unknown country vanish too
SELECT * FROM customers WHERE country <> 'DE';
-- If NULL countries should be included, say so:
SELECT * FROM customers WHERE country IS DISTINCT FROM 'DE';
\`\`\`
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-3vl-and',
              prompt: 'What is `UNKNOWN AND FALSE`?',
              options: ['TRUE', 'FALSE', 'UNKNOWN', 'An error'],
              answer: 1,
              explanation: 'FALSE AND anything is FALSE: whatever the unknown value is, the conjunction cannot be true. (UNKNOWN AND TRUE, by contrast, stays UNKNOWN.)',
              tags: ['sql-null'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-null-equals-null',
              prompt: '`WHERE email = NULL` returns the rows whose email is missing.',
              answer: false,
              explanation: 'Any comparison with NULL using = yields UNKNOWN, and WHERE drops UNKNOWN rows, so the query returns nothing. Use `email IS NULL`.',
              tags: ['sql-null'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-undelivered-shipments',
            title: 'Shipments still out there',
            prompt: md`Using the **logistics** dataset, return **shipment_id**, **status** and **promised_ts** for every shipment that has **no delivery timestamp** (\`delivered_ts\` is missing).`,
            starter: `SELECT shipment_id, status, promised_ts\nFROM shipments\nWHERE delivered_ts = NULL;`,
            hints: [
              'Run the starter: it returns zero rows. Why can "= NULL" never be true?',
              'SQL has a dedicated predicate for testing missing values.',
              'WHERE delivered_ts IS NULL',
            ],
            solution: `SELECT shipment_id, status, promised_ts\nFROM shipments\nWHERE delivered_ts IS NULL;`,
            solutionExplanation: md`\`delivered_ts = NULL\` evaluates to UNKNOWN for every row, and \`WHERE\` keeps only TRUE rows. \`IS NULL\` is a predicate that returns TRUE or FALSE, never UNKNOWN. Notice that undelivered shipments include several statuses (in transit, created, cancelled) — NULL alone doesn't tell you *why* the value is missing, which is why systems keep a separate status column.`,
            difficulty: 'beginner',
            datasets: ['logistics'],
            checks: [{ type: 'resultMatches', name: 'All shipments without delivered_ts', expected: 'SELECT shipment_id, status, promised_ts FROM shipments WHERE delivered_ts IS NULL' }],
            tags: ['sql-null'],
          },
        },
        {
          type: 'text',
          md: md`
## The NOT IN trap

This is one of the most famous SQL bugs, and it has caused real incidents in production pipelines.

\`\`\`sql
-- do_not_contact contains customer_ids 3, 8 and one NULL (a bad legacy import)
SELECT customer_id
FROM customers
WHERE customer_id NOT IN (SELECT customer_id FROM do_not_contact);
-- returns ZERO rows
\`\`\`

Why? \`x NOT IN (3, 8, NULL)\` means \`x <> 3 AND x <> 8 AND x <> NULL\`. The last term is UNKNOWN for every x, so the whole AND is at best UNKNOWN — never TRUE. One NULL in the subquery wipes out the entire result, and there is no error.

The robust fix is **\`NOT EXISTS\`**, which asks "is there no matching row?" and treats NULLs sanely:

\`\`\`sql
SELECT c.customer_id
FROM customers c
WHERE NOT EXISTS (
  SELECT 1 FROM do_not_contact d
  WHERE d.customer_id = c.customer_id
);
\`\`\`

For each customer, the subquery looks for a matching row; \`d.customer_id = c.customer_id\` is UNKNOWN for the NULL row, which simply means "not a match". (The \`SELECT 1\` is conventional: EXISTS only cares whether a row exists, not what it contains.) You'll see this pattern again as the **anti-join** in Module 3.

\`NOT IN\` is safe when the list can never contain NULL — e.g. a literal list, or a NOT NULL column — but \`NOT EXISTS\` is safe always. Many teams ban \`NOT IN (subquery)\` in code review for this reason.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-not-in-trap',
            title: 'Build the email audience without the NOT IN trap',
            prompt: md`Marketing may only email customers who are **not** on the \`do_not_contact\` list (created for you; it contains a NULL from a legacy import). Return **customer_id** and **email** of every eligible customer. The starter uses \`NOT IN\` — run it and see what happens, then fix it.`,
            starter: `SELECT customer_id, email\nFROM customers\nWHERE customer_id NOT IN (SELECT customer_id FROM do_not_contact);`,
            hints: [
              'The list contains a NULL. What is x <> NULL? What happens to the whole NOT IN?',
              'Rewrite it as "there does not exist a do_not_contact row for this customer".',
              'WHERE NOT EXISTS (SELECT 1 FROM do_not_contact d WHERE d.customer_id = customers.customer_id)',
            ],
            solution: `SELECT c.customer_id, c.email\nFROM customers c\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM do_not_contact d\n  WHERE d.customer_id = c.customer_id\n);`,
            solutionExplanation: md`\`NOT IN\` expands to a chain of \`<>\` comparisons joined by AND; one NULL makes the chain UNKNOWN for every customer, so nobody is returned — a silent, total failure. \`NOT EXISTS\` evaluates a correlated subquery per customer and only asks whether a matching row exists, so the NULL row is just a non-match. Filtering \`WHERE customer_id IS NOT NULL\` inside the NOT IN subquery would also work, but \`NOT EXISTS\` is the habit that never fails.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            setup: `CREATE TABLE do_not_contact(customer_id int, reason text);
INSERT INTO do_not_contact VALUES (3, 'gdpr erasure request'), (8, 'hard bounce'), (NULL, 'legacy CRM import, id lost'), (15, 'complaint');`,
            checks: [
              { type: 'resultMatches', name: 'Every customer except those listed', expected: 'SELECT customer_id, email FROM customers WHERE customer_id NOT IN (SELECT customer_id FROM do_not_contact WHERE customer_id IS NOT NULL)' },
            ],
            tags: ['sql-null', 'sql-subqueries', 'sql-anti-join'],
          },
        },
        {
          type: 'text',
          md: md`
## Comparing nullable values: IS DISTINCT FROM

Change-data detection — "which rows changed since yesterday's snapshot?" — is a daily data engineering task. The naive comparison misses changes to and from NULL:

\`\`\`sql
-- Misses: email NULL -> 'a@x.com' and 'a@x.com' -> NULL (both give UNKNOWN)
WHERE old.email <> new.email
\`\`\`

PostgreSQL (and the SQL standard) offers null-safe comparison operators:

| Expression | NULL vs NULL | NULL vs 'a' | 'a' vs 'a' | 'a' vs 'b' |
|---|---|---|---|---|
| \`x = y\` | UNKNOWN | UNKNOWN | TRUE | FALSE |
| \`x IS NOT DISTINCT FROM y\` | TRUE | FALSE | TRUE | FALSE |
| \`x IS DISTINCT FROM y\` | FALSE | TRUE | FALSE | TRUE |

\`IS DISTINCT FROM\` treats NULL as an ordinary, comparable value — exactly what "has this changed?" needs.

## COALESCE and NULLIF

- **\`COALESCE(a, b, c, …)\`** returns the first non-NULL argument. Use it for defaults: \`COALESCE(city, 'unknown')\`, \`COALESCE(discount, 0)\`, \`COALESCE(cancelled_on, current_date)\`.
- **\`NULLIF(a, b)\`** returns NULL if \`a = b\`, otherwise \`a\`. Its classic job is avoiding division by zero: \`revenue / NULLIF(orders, 0)\` returns NULL instead of crashing when there were no orders. It also turns sentinel values into proper NULLs: \`NULLIF(trim(phone), '')\`.

## NULLs in aggregates, sorting and constraints

- **Aggregates ignore NULLs**: \`sum\`, \`avg\`, \`min\`, \`max\` and \`count(column)\` skip them; \`count(*)\` counts rows. So \`avg(rating)\` is the average of *known* ratings, and \`count(*) - count(email)\` is the number of missing emails — a one-line data-quality check.
- \`sum\` over zero rows (or only NULLs) returns **NULL**, not 0. Wrap with \`COALESCE(sum(x), 0)\` when a report needs zeros.
- **Sorting**: PostgreSQL sorts NULLs as if larger than every value — last in \`ASC\`, first in \`DESC\`. Override with \`NULLS FIRST\` / \`NULLS LAST\`. (Other databases differ; be explicit in portable code.)
- **UNIQUE constraints** allow many NULLs by default (two unknowns aren't equal). PostgreSQL 15+ can declare \`UNIQUE NULLS NOT DISTINCT\` to allow at most one.
- **String concatenation**: \`first_name || ' ' || middle_name\` is NULL if \`middle_name\` is NULL; \`concat_ws(' ', first_name, middle_name, last_name)\` skips NULLs.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-is-distinct-from',
            title: 'Detect changed CRM records, NULLs included',
            prompt: md`Two snapshots of the CRM contacts table were loaded: \`crm_contacts_old\` and \`crm_contacts_new\`, both with columns \`(contact_id, email, phone)\`. Return **contact_id**, the old **email**, the new **email**, the old **phone** and the new **phone** for every contact present in both snapshots whose email **or** phone changed — **including changes from or to NULL**.`,
            starter: `SELECT o.contact_id, o.email AS old_email, n.email AS new_email,\n       o.phone AS old_phone, n.phone AS new_phone\nFROM crm_contacts_old o\nJOIN crm_contacts_new n ON n.contact_id = o.contact_id\nWHERE o.email <> n.email OR o.phone <> n.phone;`,
            hints: [
              'Find contact 2 and contact 4 in both tables. Does the starter return them? Evaluate their comparisons by hand.',
              '<> yields UNKNOWN when either side is NULL. You need a comparison that treats NULL as a comparable value.',
              'WHERE o.email IS DISTINCT FROM n.email OR o.phone IS DISTINCT FROM n.phone',
            ],
            solution: `SELECT o.contact_id, o.email AS old_email, n.email AS new_email,\n       o.phone AS old_phone, n.phone AS new_phone\nFROM crm_contacts_old o\nJOIN crm_contacts_new n ON n.contact_id = o.contact_id\nWHERE o.email IS DISTINCT FROM n.email\n   OR o.phone IS DISTINCT FROM n.phone;`,
            solutionExplanation: md`\`IS DISTINCT FROM\` returns TRUE when exactly one side is NULL, FALSE when both are NULL, and behaves like \`<>\` otherwise. That makes it the right operator for change detection in snapshots, slowly changing dimensions (Phase 4) and CDC reconciliation. (The \`JOIN … ON\` matches rows from the two tables by contact_id — you'll study joins properly in Module 3.)`,
            difficulty: 'intermediate',
            datasets: [],
            setup: `CREATE TABLE crm_contacts_old(contact_id int PRIMARY KEY, email text, phone text);
CREATE TABLE crm_contacts_new(contact_id int PRIMARY KEY, email text, phone text);
INSERT INTO crm_contacts_old VALUES (1,'ana@shop.example','+351 900 000 001'),(2,NULL,'+49 151 000 002'),(3,'ben@shop.example',NULL),(4,'chloe@shop.example','+33 6 00 00 00 04'),(5,'dmitri@shop.example','+7 900 000 0005'),(6,NULL,NULL);
INSERT INTO crm_contacts_new VALUES (1,'ana@shop.example','+351 900 000 001'),(2,'elif@shop.example','+49 151 000 002'),(3,'ben@shop.example',NULL),(4,'chloe@shop.example',NULL),(5,'dmitri.new@shop.example','+7 900 000 0005'),(6,NULL,NULL),(7,'new@shop.example',NULL);`,
            checks: [
              {
                type: 'resultMatches',
                name: 'Contacts 2, 4 and 5 (changes including NULL transitions)',
                expected: 'SELECT o.contact_id, o.email, n.email, o.phone, n.phone FROM crm_contacts_old o JOIN crm_contacts_new n USING (contact_id) WHERE NOT (o.email IS NOT DISTINCT FROM n.email AND o.phone IS NOT DISTINCT FROM n.phone)',
              },
            ],
            tags: ['sql-null', 'sql-change-detection'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-not-in-null',
              prompt: '`SELECT * FROM t WHERE id NOT IN (1, 2, NULL)` returns…',
              options: ['All rows except ids 1 and 2', 'All rows', 'No rows', 'Rows where id is NULL'],
              answer: 2,
              explanation: 'It expands to `id <> 1 AND id <> 2 AND id <> NULL`. The last term is UNKNOWN for every row, so the conjunction is never TRUE and WHERE keeps nothing.',
              tags: ['sql-null'],
            },
            {
              kind: 'mcq',
              id: 'p3-q-count-star-vs-col',
              prompt: 'A table has 10 rows; 3 have `email` NULL. What do `count(*)` and `count(email)` return?',
              options: ['10 and 10', '10 and 7', '7 and 7', '7 and 10'],
              answer: 1,
              explanation: '`count(*)` counts rows regardless of content; `count(column)` counts non-NULL values. Their difference is a quick missing-value metric.',
              tags: ['sql-null', 'sql-aggregation'],
            },
            {
              kind: 'fill',
              id: 'p3-q-nullif-div',
              prompt: 'To avoid a division-by-zero error in `revenue / orders`, write `revenue / ___(orders, 0)`.',
              answers: [['NULLIF']],
              explanation: 'NULLIF(orders, 0) returns NULL when orders is 0, and dividing by NULL yields NULL instead of an error.',
              tags: ['sql-null'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-coalesce-subscriptions',
            title: 'How long has each subscription lasted?',
            prompt: md`Using the **analytics** dataset, return **sub_id**, **plan** and **days_active** for every subscription, where days_active is the number of days from \`started_on\` to \`cancelled_on\` — or to **today** (\`current_date\`) when the subscription is still active (\`cancelled_on\` is NULL). Subtracting two dates gives a whole number of days.`,
            starter: `SELECT sub_id, plan, cancelled_on - started_on AS days_active\nFROM subscriptions;`,
            hints: [
              'Run the starter: active subscriptions get NULL, because date minus NULL is NULL.',
              'You need "cancelled_on, or current_date if cancelled_on is NULL".',
              'COALESCE(cancelled_on, current_date) - started_on',
            ],
            solution: `SELECT sub_id,\n       plan,\n       COALESCE(cancelled_on, current_date) - started_on AS days_active\nFROM subscriptions;`,
            solutionExplanation: md`NULL propagates through arithmetic, so the starter turned every active subscription into NULL — and an \`avg(days_active)\` on top of it would silently average only cancelled ones, a biased number. \`COALESCE\` substitutes today's date for the missing end. This "open-ended interval" pattern appears everywhere: employment periods, SCD Type 2 validity ranges, subscription lifetimes.`,
            difficulty: 'beginner',
            datasets: ['analytics'],
            checks: [{ type: 'resultMatches', name: 'Days active for every subscription', expected: 'SELECT sub_id, plan, CASE WHEN cancelled_on IS NULL THEN current_date - started_on ELSE cancelled_on - started_on END FROM subscriptions' }],
            tags: ['sql-null', 'sql-dates'],
          },
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Joining on nullable keys',
          md: md`Rows whose join key is NULL never match in an \`=\` join — not even to another NULL. If a staging table has orders with a NULL \`customer_id\`, an inner join silently drops them and your revenue total shrinks. Count NULL keys before you join (\`count(*) - count(customer_id)\`), and decide explicitly what should happen to them.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

NULL handling is where data pipelines quietly lose rows. ShopFlow's data team has these rules in their SQL style guide:

1. **Never** write \`= NULL\` or \`<> NULL\`; linting tools (sqlfluff) flag it.
2. **No \`NOT IN (subquery)\`** — use \`NOT EXISTS\`.
3. **Change detection uses \`IS DISTINCT FROM\`**, or a hash of all columns with NULLs coalesced to a sentinel.
4. **Every report total uses \`COALESCE(sum(x), 0)\`** where an empty period must show 0, not blank.
5. **Data-quality tests count NULLs** in columns that must be populated (dbt's \`not_null\` test in Phase 7 is exactly \`SELECT count(*) FROM t WHERE col IS NULL\`).
`,
        },
      ],
      commonMistakes: [
        'Writing = NULL or <> NULL instead of IS NULL / IS NOT NULL.',
        'Using NOT IN with a subquery that can return NULL.',
        'Forgetting that col <> \'X\' also drops rows where col is NULL.',
        'Reporting sum() of an empty set as blank instead of COALESCE(sum(x), 0).',
        'Concatenating nullable columns with || and getting NULL for the whole string.',
      ],
      troubleshooting: [
        { problem: 'A filter like WHERE country <> \'DE\' returns fewer rows than total minus German customers', fix: 'The missing rows have country NULL. Use WHERE country IS DISTINCT FROM \'DE\' or add OR country IS NULL.' },
        { problem: 'ERROR: division by zero', fix: 'Wrap the denominator in NULLIF(denominator, 0).' },
      ],
      references: [
        { title: 'Comparison Functions and Operators (IS DISTINCT FROM, IS NULL)', url: 'https://www.postgresql.org/docs/current/functions-comparison.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Conditional Expressions (COALESCE, NULLIF, CASE)', url: 'https://www.postgresql.org/docs/current/functions-conditional.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Subquery Expressions (EXISTS, IN, NOT IN)', url: 'https://www.postgresql.org/docs/current/functions-subquery.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-sorting-pagination-distinct',
      title: 'Sorting, pagination and DISTINCT',
      summary: 'Deterministic ORDER BY, LIMIT/OFFSET versus keyset pagination, DISTINCT and PostgreSQL’s DISTINCT ON for “latest row per key”.',
      minutes: 40,
      objectives: [
        'Sort by several columns and expressions with explicit NULL placement',
        'Make ordering deterministic with tie-breakers',
        'Explain why OFFSET pagination degrades and implement keyset pagination',
        'Use DISTINCT and DISTINCT ON correctly, and recognise DISTINCT used to hide a bug',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## ORDER BY in depth

\`\`\`sql
SELECT product_id, name, category, unit_price
FROM products
ORDER BY category ASC, unit_price DESC, product_id;
\`\`\`

- Sort keys apply left to right: by category, then within a category by price descending, then by id.
- \`ASC\` is the default; \`DESC\` reverses.
- You can sort by an expression (\`ORDER BY lower(name)\`), by an output alias (\`ORDER BY price_incl_vat\`), or by output position (\`ORDER BY 2\`) — positions are quick in exploration but fragile in saved code.
- **NULL placement**: by default NULLs sort *last* in ASC and *first* in DESC. \`ORDER BY delivered_ts DESC NULLS LAST\` puts unknowns at the bottom of a "most recent first" list.

### Determinism: always break ties

If two products cost 49.99, which comes first in \`ORDER BY unit_price DESC\`? **Undefined.** It may differ between runs, between your laptop and production, or after a VACUUM. With \`LIMIT\`, ties at the boundary decide which rows appear at all — a "top 10" that changes every time someone refreshes the dashboard.

Fix: end every ORDER BY that feeds a LIMIT, a pagination or a "first row" with a **unique tie-breaker**, usually the primary key.

## LIMIT, OFFSET and FETCH

\`\`\`sql
SELECT order_id, order_ts FROM orders
ORDER BY order_ts DESC, order_id DESC
LIMIT 20 OFFSET 40;            -- page 3 of 20 rows

-- SQL-standard spelling, plus WITH TIES (include rows tied with the last one):
SELECT product_id, unit_price FROM products
ORDER BY unit_price DESC
FETCH FIRST 5 ROWS WITH TIES;
\`\`\`

LIMIT without ORDER BY returns *some* rows — fine for peeking at data (\`SELECT * FROM t LIMIT 5\`), wrong for anything meaningful.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-top-products',
            title: 'Top 10 most expensive active products',
            prompt: md`Return **product_id**, **name** and **unit_price** of the **10 most expensive active products**, most expensive first. If prices tie, the smaller product_id comes first. Row order is checked.`,
            starter: `SELECT product_id, name, unit_price\nFROM products\nWHERE active\nORDER BY unit_price\nLIMIT 10;`,
            hints: [
              'The starter sorts the wrong way: ascending is the default.',
              'Add DESC to the price, then a second sort key to break ties.',
              'ORDER BY unit_price DESC, product_id LIMIT 10',
            ],
            solution: `SELECT product_id, name, unit_price\nFROM products\nWHERE active\nORDER BY unit_price DESC, product_id\nLIMIT 10;`,
            solutionExplanation: md`\`DESC\` puts the highest prices first; \`product_id\` (ascending by default) makes the order total, so the same 10 rows come back in the same order every time. Note the logical order: WHERE filters, ORDER BY sorts, and only then LIMIT cuts.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [{ type: 'resultMatches', name: 'Ten rows in the right order', expected: 'SELECT product_id, name, unit_price FROM products WHERE active ORDER BY unit_price DESC, product_id LIMIT 10', ordered: true }],
            tags: ['sql-order-by', 'sql-limit'],
          },
        },
        {
          type: 'text',
          md: md`
## Why OFFSET pagination breaks down

\`OFFSET 100000 LIMIT 20\` looks cheap but the database must **produce and throw away** 100 000 sorted rows to return 20. Page 5 000 of an API is slow, and it gets slower as data grows. Worse, if new rows are inserted while a client pages through, rows shift between pages: the client sees duplicates or skips rows entirely — fatal for an extraction job.

**Keyset pagination** (also called the *seek method*) remembers where the previous page ended and asks for rows *after* it:

\`\`\`sql
-- First page
SELECT order_id, order_ts FROM orders
ORDER BY order_ts, order_id
LIMIT 20;

-- Next page: the last row of the previous page had (order_ts, order_id) = ('2025-03-04 10:12+00', 518)
SELECT order_id, order_ts FROM orders
WHERE (order_ts, order_id) > ('2025-03-04 10:12+00', 518)
ORDER BY order_ts, order_id
LIMIT 20;
\`\`\`

\`(a, b) > (x, y)\` is a **row-value comparison**: true when \`a > x\`, or \`a = x AND b > y\` — exactly "comes after in (order_ts, order_id) order". With an index on \`(order_ts, order_id)\`, the database jumps straight to the starting point: page 5 000 costs the same as page 1, and concurrent inserts don't shift anything.

\`\`\`mermaid
flowchart LR
  subgraph offset["OFFSET 40 LIMIT 20"]
    a1["read + sort rows 1–60"] --> a2["discard 40"] --> a3["return 20"]
  end
  subgraph keyset["WHERE (ts, id) > last LIMIT 20"]
    b1["index seek to last key"] --> b2["read next 20"] --> b3["return 20"]
  end
\`\`\`

The trade-off: keyset pagination can't jump to "page 37" directly — it's sequential. That's perfect for infinite scroll, APIs with \`next_cursor\` tokens and, above all, **incremental extraction**: a pipeline that stores the last \`(updated_at, id)\` it loaded (the *high-water mark*) and asks for rows after it next run is doing keyset pagination.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-keyset-page',
            title: 'Fetch the next page with a keyset cursor',
            prompt: md`An extraction job pages through \`orders\` in \`(order_ts, order_id)\` order, 20 rows at a time. The last row of the previous page is stored in a one-row table \`page_cursor(last_ts, last_id)\`. Return **order_id** and **order_ts** of the **next 20 orders** after that cursor, in \`(order_ts, order_id)\` order. Row order is checked. Do not hard-code the cursor values — read them from \`page_cursor\`.`,
            starter: `SELECT order_id, order_ts\nFROM orders\nORDER BY order_ts, order_id\nLIMIT 20 OFFSET 100;`,
            hints: [
              'Read the cursor with a scalar subquery: (SELECT last_ts FROM page_cursor). You can fetch both columns at once as a row value.',
              'Compare a row value with a row value: (order_ts, order_id) > (SELECT last_ts, last_id FROM page_cursor).',
              'SELECT order_id, order_ts FROM orders WHERE (order_ts, order_id) > (SELECT last_ts, last_id FROM page_cursor) ORDER BY order_ts, order_id LIMIT 20;',
            ],
            solution: `SELECT order_id, order_ts\nFROM orders\nWHERE (order_ts, order_id) > (SELECT last_ts, last_id FROM page_cursor)\nORDER BY order_ts, order_id\nLIMIT 20;`,
            solutionExplanation: md`The row-value comparison \`(order_ts, order_id) > (last_ts, last_id)\` selects exactly the rows that sort after the cursor, and the unique \`order_id\` tie-breaker guarantees no row is skipped or repeated even when two orders share a timestamp. The starter's OFFSET happens to start at a different place, and in production it would also drift as rows are inserted.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            setup: `CREATE TABLE page_cursor(last_ts timestamptz NOT NULL, last_id int NOT NULL);
INSERT INTO page_cursor SELECT order_ts, order_id FROM orders ORDER BY order_ts, order_id OFFSET 137 LIMIT 1;`,
            checks: [
              {
                type: 'resultMatches',
                name: 'Next 20 orders after the cursor, in order',
                expected: 'SELECT o.order_id, o.order_ts FROM orders o, page_cursor c WHERE o.order_ts > c.last_ts OR (o.order_ts = c.last_ts AND o.order_id > c.last_id) ORDER BY o.order_ts, o.order_id LIMIT 20',
                ordered: true,
              },
            ],
            tags: ['sql-pagination', 'sql-order-by'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-offset-cost',
              prompt: 'Why does `ORDER BY id LIMIT 20 OFFSET 500000` get slow on a large table?',
              options: [
                'OFFSET disables indexes',
                'The database must produce and discard the first 500 000 rows before returning 20',
                'LIMIT is applied before ORDER BY',
                'PostgreSQL caps OFFSET at 100 000',
              ],
              answer: 1,
              explanation: 'OFFSET skips rows by generating them. Keyset pagination avoids this by seeking directly to the last-seen key. Indexes are still usable with OFFSET, LIMIT is applied after ORDER BY, and there is no OFFSET cap.',
              tags: ['sql-pagination'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-tiebreak',
              prompt: '`ORDER BY unit_price DESC LIMIT 10` always returns the same 10 rows, even when several products share the 10th price.',
              answer: false,
              explanation: 'With ties at the cut-off, which tied rows are returned is undefined and can change between executions. Add a unique tie-breaker such as the primary key, or use FETCH FIRST … WITH TIES to include all tied rows.',
              tags: ['sql-order-by'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## DISTINCT and DISTINCT ON

\`SELECT DISTINCT\` removes duplicate **output rows** (all selected columns considered together):

\`\`\`sql
SELECT DISTINCT country FROM customers;             -- each country once
SELECT DISTINCT country, segment FROM customers;     -- each (country, segment) pair once
SELECT count(DISTINCT customer_id) FROM orders;      -- customers who ordered
\`\`\`

### The "latest row per key" problem

A constant question in data engineering: *for each account, what is the most recent transaction?* PostgreSQL has a concise answer, **\`DISTINCT ON\`**:

\`\`\`sql
SELECT DISTINCT ON (account_id)
       account_id, txn_ts, balance_after
FROM transactions
ORDER BY account_id, txn_ts DESC, txn_id DESC;
\`\`\`

\`DISTINCT ON (account_id)\` keeps the **first row of each account_id group**, where "first" is decided by the ORDER BY. Rules: the ORDER BY must start with the DISTINCT ON expressions, and the remaining sort keys choose which row wins (here: latest timestamp, then highest id as tie-breaker). \`DISTINCT ON\` is PostgreSQL-specific; the portable equivalent uses \`ROW_NUMBER()\` (Module 4).

### DISTINCT as a smell

If a query returns duplicates you didn't expect, \`DISTINCT\` makes them disappear — and hides the bug that created them, usually a join that multiplied rows (Module 3). Before adding DISTINCT, ask *why* there are duplicates. Use DISTINCT when duplicates are genuinely meaningless for the question, not as a patch.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-distinct-on-latest',
            title: 'Latest balance per account',
            prompt: md`Using the **banking** dataset, return one row per account with **account_id**, the **txn_ts** of its most recent transaction and that transaction's **balance_after**. If two transactions share the latest timestamp, take the one with the higher \`txn_id\`. Order the output by account_id (checked).`,
            starter: `SELECT DISTINCT account_id, txn_ts, balance_after\nFROM transactions\nORDER BY account_id;`,
            hints: [
              'Plain DISTINCT compares all three columns, so every transaction is still distinct.',
              'PostgreSQL’s DISTINCT ON (account_id) keeps the first row per account, as decided by ORDER BY.',
              'SELECT DISTINCT ON (account_id) account_id, txn_ts, balance_after FROM transactions ORDER BY account_id, txn_ts DESC, txn_id DESC;',
            ],
            solution: `SELECT DISTINCT ON (account_id)\n       account_id, txn_ts, balance_after\nFROM transactions\nORDER BY account_id, txn_ts DESC, txn_id DESC;`,
            solutionExplanation: md`\`DISTINCT ON\` groups rows by account_id and keeps the first one in ORDER BY order. Sorting \`txn_ts DESC, txn_id DESC\` within each account makes "first" mean "latest, highest id". This is the fastest way in PostgreSQL to build a *current state* table from an *event history* — e.g. the current status of each order from a status-change log.`,
            difficulty: 'intermediate',
            datasets: ['banking'],
            checks: [
              {
                type: 'resultMatches',
                name: 'One latest row per account, ordered by account',
                expected: 'SELECT account_id, txn_ts, balance_after FROM (SELECT t.*, row_number() OVER (PARTITION BY account_id ORDER BY txn_ts DESC, txn_id DESC) rn FROM transactions t) x WHERE rn = 1 ORDER BY account_id',
                ordered: true,
              },
            ],
            tags: ['sql-distinct', 'sql-order-by'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-distinct-pairs',
              prompt:
                '`customers` has 3 countries and 4 segments, and every combination occurs. How many rows does `SELECT DISTINCT country, segment FROM customers` return?',
              options: ['3', '4', '7', '12'],
              answer: 3,
              explanation:
                'DISTINCT applies to the whole output row, so it returns each distinct (country, segment) pair once: 3 × 4 = 12 when every combination occurs. 3 or 4 would be DISTINCT on one column; 7 adds the counts, which DISTINCT never does.',
              tags: ['sql-distinct'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-distinct-on-order',
              prompt:
                '`SELECT DISTINCT ON (account_id) … ORDER BY txn_ts DESC` is valid PostgreSQL and returns the latest transaction per account.',
              answer: false,
              explanation:
                'PostgreSQL rejects it: "SELECT DISTINCT ON expressions must match initial ORDER BY expressions". The ORDER BY must start with account_id; the following keys (txn_ts DESC, txn_id DESC) choose which row of each group is kept.',
              tags: ['sql-distinct', 'sql-order-by'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Sorting is not free',
          md: md`Sorting millions of rows needs memory (\`work_mem\`) or temporary disk files. Sort only where the consumer needs order (a report, a LIMIT, a window function). Don't add \`ORDER BY\` to views or intermediate pipeline steps — the next step will re-sort anyway, and in most engines the order of a subquery isn't guaranteed to survive.`,
        },
      ],
      commonMistakes: [
        'Using LIMIT without ORDER BY and treating the result as meaningful.',
        'Sorting without a unique tie-breaker before LIMIT or pagination.',
        'Paginating extraction jobs with OFFSET, which skips or duplicates rows as data changes.',
        'Adding DISTINCT to hide duplicates caused by a join bug.',
        'Writing DISTINCT ON with an ORDER BY that does not start with the DISTINCT ON columns.',
      ],
      troubleshooting: [
        { problem: 'ERROR: SELECT DISTINCT ON expressions must match initial ORDER BY expressions', fix: 'Start ORDER BY with exactly the DISTINCT ON columns, then add the keys that pick the winning row.' },
        { problem: 'Dashboard "top 10" changes on every refresh', fix: 'Add a unique tie-breaker (primary key) as the last ORDER BY key.' },
      ],
      references: [
        { title: 'Sorting Rows (ORDER BY)', url: 'https://www.postgresql.org/docs/current/queries-order.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'LIMIT and OFFSET', url: 'https://www.postgresql.org/docs/current/queries-limit.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'SELECT — DISTINCT clause', url: 'https://www.postgresql.org/docs/current/sql-select.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-expressions-case-functions',
      title: 'Expressions, CASE, and string & date functions',
      summary: 'Compute new values in SQL: arithmetic and casting pitfalls, CASE expressions for business rules, and the string and date/time functions behind every cleaning step.',
      minutes: 50,
      objectives: [
        'Avoid integer-division and floating-point pitfalls with casts and numeric types',
        'Encode business rules with searched and simple CASE expressions',
        'Clean text with lower, trim, concat_ws, split_part, replace and regexp_replace',
        'Work with date, timestamp, timestamptz and interval: date_trunc, extract, to_char, age and time zones',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why transform in SQL?

Raw data is messy: emails with stray spaces and capitals, prices stored as text, timestamps in different time zones, statuses that need grouping into business categories. You could fix it all in Python, but doing it in SQL keeps the logic **next to the data**, lets the database do the work in bulk, and makes it reusable in views and dbt models. This lesson is your toolbox.

## Arithmetic, types and casting

\`\`\`sql
SELECT 7 / 2;            -- 3    (integer / integer = integer division!)
SELECT 7 / 2.0;          -- 3.5000000000000000
SELECT 7::numeric / 2;   -- 3.5000000000000000
SELECT CAST(7 AS numeric) / 2;  -- same, SQL-standard spelling
SELECT round(7::numeric / 3, 2);  -- 2.33
SELECT 0.1::float8 + 0.2::float8; -- 0.30000000000000004
SELECT 0.1::numeric + 0.2;        -- 0.3
\`\`\`

- **Integer division truncates.** "Conversion rate = purchases / visits" with two integer counts is 0 for every row below 100 %. Cast one side: \`purchases::numeric / visits\`.
- **Money uses \`numeric\`**, never \`float\`/\`real\`/\`double precision\`, which are binary approximations. \`numeric(10,2)\` stores exact decimals with 2 digits after the point.
- \`::type\` is PostgreSQL's cast shorthand; \`CAST(x AS type)\` is the standard form. Casting invalid text (\`'abc'::int\`) raises an error — a real pipeline must handle that (PostgreSQL 16+ has \`pg_input_is_valid('abc', 'integer')\` to test first).

## CASE: business rules as expressions

A **searched CASE** evaluates conditions top to bottom and returns the first match:

\`\`\`sql
SELECT order_id,
       CASE
         WHEN status IN ('delivered', 'shipped') THEN 'fulfilled'
         WHEN status = 'placed'                  THEN 'open'
         WHEN status IN ('cancelled', 'returned') THEN 'lost'
         ELSE 'unknown'
       END AS order_bucket
FROM orders;
\`\`\`

A **simple CASE** compares one expression to values:

\`\`\`sql
CASE channel WHEN 'web' THEN 'Website' WHEN 'mobile' THEN 'App' ELSE 'Partner' END
\`\`\`

Key facts:

- **Order matters**: the first true WHEN wins, so put the most specific conditions first. \`WHEN price < 100 … WHEN price < 25 …\` never reaches the second branch.
- **No ELSE means ELSE NULL.** Add an explicit \`ELSE\` so unexpected values are visible (\`'unknown'\`) rather than silently NULL.
- All branches must return compatible types.
- CASE works anywhere an expression does: SELECT, WHERE, ORDER BY, GROUP BY, inside aggregates (\`sum(CASE WHEN … THEN amount ELSE 0 END)\` — the pre-FILTER way of conditional aggregation, Module 3).
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-case-price-band',
            title: 'Price bands with CASE',
            prompt: md`For every product, return **product_id**, **name**, **unit_price** and a **price_band**:

- \`'budget'\` when unit_price is **below 25**
- \`'standard'\` when it is **25 or more but below 100**
- \`'premium'\` when it is **100 or more**`,
            starter: `SELECT product_id, name, unit_price,\n       CASE\n         WHEN unit_price < 100 THEN 'standard'\n         WHEN unit_price < 25 THEN 'budget'\n         ELSE 'premium'\n       END AS price_band\nFROM products;`,
            hints: [
              'Run the starter and look for any product labelled budget. Why are there none?',
              'CASE returns the first matching WHEN; a price of 10 already matches "< 100".',
              "Put WHEN unit_price < 25 THEN 'budget' first, then WHEN unit_price < 100 THEN 'standard', ELSE 'premium'.",
            ],
            solution: `SELECT product_id, name, unit_price,\n       CASE\n         WHEN unit_price < 25  THEN 'budget'\n         WHEN unit_price < 100 THEN 'standard'\n         ELSE 'premium'\n       END AS price_band\nFROM products;`,
            solutionExplanation: md`CASE evaluates branches in order and stops at the first TRUE one, so ranges must go from most to least specific (or each branch must state both bounds). Writing bands in ascending order with only upper bounds is concise and leaves no gaps.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Correct band for every product',
                expected: "SELECT product_id, name, unit_price, CASE WHEN unit_price >= 100 THEN 'premium' WHEN unit_price >= 25 THEN 'standard' ELSE 'budget' END FROM products",
              },
            ],
            tags: ['sql-case'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-int-division',
              prompt: '`purchases` and `visits` are integer columns with values 3 and 4. What does `SELECT purchases / visits` return?',
              options: ['0.75', '0', '1', 'An error'],
              answer: 1,
              explanation: 'Integer divided by integer is integer division, which truncates 0.75 to 0. Cast one operand: `purchases::numeric / visits` returns 0.75.',
              tags: ['sql-expressions'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-case-no-else',
              prompt: 'A CASE expression with no ELSE branch returns NULL when no WHEN matches.',
              answer: true,
              explanation: 'The implicit ELSE is NULL. Adding an explicit ELSE (for example \'unknown\') makes unexpected values visible instead of silently NULL.',
              tags: ['sql-case'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## String functions for cleaning

| Function | Example | Result |
|---|---|---|
| \`lower\`, \`upper\`, \`initcap\` | \`initcap('ana SILVA')\` | \`Ana Silva\` |
| \`trim\`, \`ltrim\`, \`rtrim\`, \`btrim\` | \`trim('  a@b.com ')\` | \`a@b.com\` |
| \`\|\|\` | \`'Ana' \|\| ' ' \|\| 'Silva'\` | \`Ana Silva\` (NULL if any part is NULL) |
| \`concat_ws(sep, …)\` | \`concat_ws(' ', 'Ana', NULL, 'Silva')\` | \`Ana Silva\` (skips NULLs) |
| \`length\` | \`length('SKU-0042')\` | \`8\` |
| \`substring\` / \`left\` / \`right\` | \`left('SKU-0042', 3)\` | \`SKU\` |
| \`split_part(str, delim, n)\` | \`split_part('user@example.com', '@', 2)\` | \`example.com\` |
| \`replace\` | \`replace('+351 900', ' ', '')\` | \`+351900\` |
| \`regexp_replace\` | \`regexp_replace('Tel: 900-123', '[^0-9]', '', 'g')\` | \`900123\` |
| \`position\` / \`strpos\` | \`strpos('a@b.com', '@')\` | \`2\` |
| \`lpad\` | \`lpad('42', 4, '0')\` | \`0042\` |

A typical normalisation of a join key: \`lower(trim(email))\`. Two customer records with \`'USER5@example.com'\` and \`'user5@EXAMPLE.com '\` are the same person; matching raw strings would miss it.

## Dates, timestamps and intervals

PostgreSQL's temporal types:

| Type | Stores | Example |
|---|---|---|
| \`date\` | calendar day | \`2025-03-04\` |
| \`timestamp\` (without time zone) | wall-clock date + time, no zone | \`2025-03-04 10:15:00\` |
| \`timestamptz\` (with time zone) | an absolute instant, stored as UTC, displayed in the session's \`TimeZone\` | \`2025-03-04 10:15:00+00\` |
| \`interval\` | a duration | \`3 days 04:00:00\` |

**Use \`timestamptz\` for events.** An order placed at "10:15" is meaningless without knowing where; \`timestamptz\` stores the instant unambiguously and converts for display. The datasets here use \`timestamptz\`, and this playground's session time zone is UTC.

\`\`\`sql
SELECT now();                                   -- current instant (start of transaction)
SELECT current_date;                            -- today
SELECT date_trunc('month', order_ts) FROM orders;   -- 2025-03-01 00:00:00+00
SELECT extract(year FROM order_ts), extract(dow FROM order_ts) FROM orders;  -- dow: 0 = Sunday
SELECT to_char(order_ts, 'YYYY-MM') FROM orders;     -- '2025-03' (text!)
SELECT order_ts + interval '30 days' FROM orders;
SELECT delivered_ts - promised_ts FROM shipments;    -- an interval, e.g. '05:30:00'
SELECT extract(epoch FROM delivered_ts - promised_ts) / 3600 FROM shipments;  -- hours
SELECT age(DATE '2026-01-01', DATE '1990-06-15');     -- 35 years 6 mons 17 days
SELECT order_ts AT TIME ZONE 'Europe/Lisbon' FROM orders;  -- local wall-clock time
\`\`\`

- \`date_trunc\` keeps the type (timestamp) and is ideal for grouping by day/week/month.
- \`to_char\` returns **text** — great for display, bad for sorting or further date math.
- \`extract(epoch FROM interval)\` converts a duration to seconds, the easiest way to get hours or minutes as a number.
- Subtracting two \`date\`s gives an **integer** number of days; subtracting timestamps gives an **interval**.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-string-clean',
            title: 'Normalise names and emails',
            prompt: md`Build the input for a deduplication job. For every customer return **customer_id**, **full_name** (first name, a space, last name) and **clean_email**: the email **trimmed of surrounding spaces and lower-cased**. Customers without an email keep a NULL clean_email.`,
            starter: `SELECT customer_id,\n       first_name || ' ' || last_name AS full_name,\n       email AS clean_email\nFROM customers;`,
            hints: [
              'Look at customers 199 and 200 (or search for upper-case emails): they differ only by case and a trailing space.',
              'Nest two functions: one removes surrounding whitespace, one lower-cases.',
              "lower(trim(email)) AS clean_email",
            ],
            solution: `SELECT customer_id,\n       first_name || ' ' || last_name AS full_name,\n       lower(trim(email)) AS clean_email\nFROM customers;`,
            solutionExplanation: md`\`lower(trim(email))\` canonicalises the address so equal emails compare equal. Both functions return NULL for NULL input, so missing emails stay missing — which is what you want: \`COALESCE(email, '')\` would make all missing-email customers "duplicates" of each other. Email local parts are technically case-sensitive per the RFC, but virtually every provider treats them case-insensitively, and so do most dedup rules.`,
            difficulty: 'beginner',
            datasets: ['ecommerce'],
            checks: [{ type: 'resultMatches', name: 'Full name and normalised email for every customer', expected: "SELECT customer_id, concat(first_name, ' ', last_name), lower(btrim(email)) FROM customers" }],
            tags: ['sql-strings'],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-late-shipments',
            title: 'How late were late deliveries?',
            prompt: md`Using **logistics**, return **shipment_id**, **destination_city** and **hours_late** for every shipment that was **delivered after its promised time**. hours_late is the delay in hours, rounded to **1 decimal place** (\`round(x, 1)\`). Shipments that were not delivered are not included.`,
            starter: `SELECT shipment_id, destination_city, delivered_ts - promised_ts AS hours_late\nFROM shipments;`,
            hints: [
              'Filter: delivered_ts must be later than promised_ts (this also drops NULL delivered_ts — why?).',
              'delivered_ts - promised_ts is an interval. extract(epoch FROM interval) gives seconds; divide by 3600.',
              'round(extract(epoch FROM delivered_ts - promised_ts) / 3600, 1) ... WHERE delivered_ts > promised_ts',
            ],
            solution: `SELECT shipment_id,\n       destination_city,\n       round(extract(epoch FROM delivered_ts - promised_ts) / 3600, 1) AS hours_late\nFROM shipments\nWHERE delivered_ts > promised_ts;`,
            solutionExplanation: md`Subtracting timestamps yields an \`interval\`; \`extract(epoch FROM …)\` converts it to seconds as a \`numeric\`, so dividing by 3600 gives hours and \`round(…, 1)\` works directly. The filter \`delivered_ts > promised_ts\` is UNKNOWN for undelivered shipments (NULL), so WHERE drops them — three-valued logic working *for* you this time. If you also need still-undelivered shipments that are already past their promise, add \`OR (delivered_ts IS NULL AND promised_ts < now())\`.`,
            difficulty: 'intermediate',
            datasets: ['logistics'],
            checks: [
              {
                type: 'resultMatches',
                name: 'Late shipments with delay in hours',
                expected: 'SELECT shipment_id, destination_city, round(extract(epoch FROM (delivered_ts - promised_ts)) / 3600.0, 1) FROM shipments WHERE delivered_ts IS NOT NULL AND delivered_ts > promised_ts',
              },
            ],
            tags: ['sql-dates', 'sql-null'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-tochar-sort',
              prompt: 'You group revenue by `to_char(order_ts, \'Mon YYYY\')` and sort by that column. What goes wrong?',
              options: [
                'Nothing, months sort chronologically',
                'to_char returns text, so months sort alphabetically (Apr, Aug, Dec…)',
                'to_char cannot be used in GROUP BY',
                'It converts the time zone to UTC',
              ],
              answer: 1,
              explanation: 'to_char produces text, and text sorts alphabetically. Group and sort by date_trunc(\'month\', order_ts) (a timestamp), and format with to_char only for display.',
              tags: ['sql-dates'],
            },
            {
              kind: 'mcq',
              id: 'p3-q-timestamptz',
              prompt: 'Which type should store the moment a customer placed an order on a global website?',
              options: ['date', 'timestamp without time zone', 'timestamptz', 'text in ISO format'],
              answer: 2,
              explanation: 'timestamptz stores an absolute instant (normalised to UTC) and converts for display per session time zone. timestamp without time zone loses the zone, date loses the time, and text loses type checking and date arithmetic.',
              tags: ['sql-dates'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Functions on columns in WHERE can disable indexes',
          md: md`\`WHERE date(order_ts) = '2025-03-04'\` or \`WHERE lower(email) = 'a@b.com'\` applies a function to every row, so an ordinary index on \`order_ts\` or \`email\` can't be used. Prefer a range on the raw column (\`order_ts >= '2025-03-04' AND order_ts < '2025-03-05'\`) or create an *expression index* on \`lower(email)\`. Module 6 measures the difference with EXPLAIN.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

The cleaning layer of every warehouse ("staging" or "silver" models) is mostly this lesson's functions:

\`\`\`sql
SELECT
  customer_id,
  initcap(trim(first_name))                       AS first_name,
  lower(trim(email))                              AS email,
  NULLIF(regexp_replace(phone, '[^0-9+]', '', 'g'), '') AS phone,
  upper(trim(country))                            AS country_code,
  signup_date,
  CASE WHEN segment IN ('enterprise', 'small_business') THEN 'b2b' ELSE 'b2c' END AS customer_type
FROM raw_customers;
\`\`\`

Each expression encodes a decision someone should be able to read and challenge. Keep them simple, name them well, and test them on the weird rows (NULLs, extra spaces, upper case) — the exercises above did exactly that.
`,
        },
      ],
      commonMistakes: [
        'Dividing two integers and getting 0 instead of a fraction.',
        'Storing money in float/double precision instead of numeric.',
        'Ordering CASE branches from least to most specific so later branches never match.',
        'Sorting or grouping by to_char() text instead of date_trunc() timestamps.',
        'Using timestamp without time zone for event times from several time zones.',
        'Normalising NULL emails to empty strings, turning every missing value into a duplicate.',
      ],
      troubleshooting: [
        { problem: 'ERROR: invalid input syntax for type integer: "12a"', fix: 'The text column contains non-numeric values. Find them with WHERE col !~ \'^[0-9]+$\', or test with pg_input_is_valid(col, \'integer\') (PostgreSQL 16+), and clean before casting.' },
        { problem: 'ERROR: function round(double precision, integer) does not exist', fix: 'round(x, n) needs numeric. Cast first: round(x::numeric, 2).' },
      ],
      references: [
        { title: 'Conditional Expressions (CASE)', url: 'https://www.postgresql.org/docs/current/functions-conditional.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'String Functions and Operators', url: 'https://www.postgresql.org/docs/current/functions-string.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Date/Time Functions and Operators', url: 'https://www.postgresql.org/docs/current/functions-datetime.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Numeric Types', url: 'https://www.postgresql.org/docs/current/datatype-numeric.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Date/Time Types', url: 'https://www.postgresql.org/docs/current/datatype-datetime.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p3-q-m2-logical-order',
      prompt: 'Which clause is logically evaluated FIRST?',
      options: ['SELECT', 'WHERE', 'FROM', 'ORDER BY'],
      answer: 2,
      explanation: 'FROM (with joins) defines the input rows; then WHERE, GROUP BY, HAVING, SELECT, DISTINCT, ORDER BY and LIMIT.',
      tags: ['sql-logical-order'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m2-half-open',
      prompt: 'Which filter selects all orders placed in March 2025 for a timestamptz column, correctly and index-friendly?',
      options: [
        "order_ts BETWEEN '2025-03-01' AND '2025-03-31'",
        "to_char(order_ts, 'YYYY-MM') = '2025-03'",
        "order_ts >= '2025-03-01' AND order_ts < '2025-04-01'",
        "extract(month FROM order_ts) = 3",
      ],
      answer: 2,
      explanation: 'The half-open range includes all of 31 March and can use an index on order_ts. BETWEEN stops at 31 March 00:00; to_char and extract apply functions to every row (no plain index use), and extract(month) also matches March of every year.',
      tags: ['sql-where', 'sql-dates'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m2-null-or',
      prompt: '`NULL OR TRUE` evaluates to TRUE.',
      answer: true,
      explanation: 'TRUE OR anything is TRUE, whatever the unknown value is. NULL OR FALSE, however, is UNKNOWN.',
      tags: ['sql-null'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m2-coalesce',
      prompt: 'Write the function that returns its first non-NULL argument: `___(city, \'unknown\')`.',
      answers: [['COALESCE']],
      explanation: 'COALESCE returns the first argument that is not NULL; it is the standard way to supply defaults.',
      tags: ['sql-null'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m2-sum-empty',
      prompt: '`SELECT sum(amount) FROM payments WHERE false;` returns…',
      options: ['0', 'NULL', 'An empty result with zero rows', 'An error'],
      answer: 1,
      explanation: 'An aggregate without GROUP BY always returns exactly one row; sum over no rows is NULL. Use COALESCE(sum(amount), 0) when a 0 is needed. (count(*) over no rows returns 0.)',
      tags: ['sql-null', 'sql-aggregation'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m2-is-distinct',
      prompt: 'For `a = NULL` and `b = NULL`, what does `a IS DISTINCT FROM b` return?',
      options: ['TRUE', 'FALSE', 'NULL', 'An error'],
      answer: 1,
      explanation: 'IS DISTINCT FROM treats two NULLs as not distinct (equal), returning FALSE. It never returns NULL.',
      tags: ['sql-null', 'sql-change-detection'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m2-distinct-on-portable',
      prompt: 'DISTINCT ON is part of the SQL standard and works the same in every database.',
      answer: false,
      explanation: 'DISTINCT ON is a PostgreSQL extension (DuckDB also supports it). The portable equivalent filters ROW_NUMBER() OVER (PARTITION BY … ORDER BY …) = 1.',
      tags: ['sql-distinct'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m2-keyset',
      prompt: 'An extraction job stores the last (updated_at, id) it loaded and next time asks for rows with `(updated_at, id) > (:last_ts, :last_id)`. This technique is…',
      options: ['OFFSET pagination', 'Keyset (seek) pagination with a high-water mark', 'A full refresh', 'Sampling'],
      answer: 1,
      explanation: 'Remembering the last key and seeking past it is keyset pagination; in pipelines the stored key is called the high-water mark. It neither skips nor duplicates rows when new data arrives, unlike OFFSET.',
      tags: ['sql-pagination'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m2-ilike',
      prompt: 'PostgreSQL’s case-insensitive version of LIKE is ___.',
      answers: [['ILIKE']],
      explanation: 'ILIKE matches patterns ignoring case. The portable alternative is lower(col) LIKE lower(pattern).',
      tags: ['sql-pattern-matching'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m2-nulls-sort',
      prompt: 'In PostgreSQL, where do NULLs appear in `ORDER BY delivered_ts DESC` by default?',
      options: ['First', 'Last', 'Randomly', 'They are excluded'],
      answer: 0,
      explanation: 'PostgreSQL treats NULL as larger than any value: last in ASC, first in DESC. Use NULLS LAST to push them to the bottom of a descending list.',
      tags: ['sql-order-by', 'sql-null'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m2-money-type',
      prompt: 'Which column type is right for storing invoice amounts?',
      options: ['real', 'double precision', 'numeric(12,2)', 'text'],
      answer: 2,
      explanation: 'numeric stores exact decimal values. real and double precision are binary floating point and cannot represent 0.10 exactly; text loses type checking and arithmetic.',
      tags: ['sql-expressions'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m2-concat-null',
      prompt: "`'Ana' || NULL` returns 'Ana'.",
      answer: false,
      explanation: "The || operator returns NULL if any operand is NULL. concat() and concat_ws() skip NULL arguments instead.",
      tags: ['sql-strings', 'sql-null'],
    },
  ],
  assignment: {
    title: 'Customer data-quality report',
    md: md`
ShopFlow's CRM team suspects the customer table is messy. Produce a data-quality report:

1. Profile the table: total rows, rows with NULL email, NULL city, NULL country (one query using \`count(*)\` and \`count(col)\`).
2. Find emails that are not normalised (\`email <> lower(trim(email))\`).
3. Find likely duplicate people: customers whose \`lower(trim(email))\` appears more than once (you'll need \`GROUP BY … HAVING\` — peek at Module 3 or come back later).
4. **Graded:** one query that lists every customer with a problem and names the *first* problem found, in this priority: \`'missing_email'\`, then \`'unnormalized_email'\`, then \`'missing_city'\`.
5. Write three sentences for the CRM team: what you found, the likely cause, and one fix at the source (e.g. normalise emails on write, make city required at signup).
`,
    exercise: {
      kind: 'sql',
      id: 'p3-ex-m2-assignment-dq-report',
      title: 'Label each customer’s first data-quality problem',
      prompt: md`Return **customer_id** and **issue** for every customer that has at least one problem, where issue is the first that applies:

1. \`'missing_email'\` — email is NULL
2. \`'unnormalized_email'\` — email differs from \`lower(trim(email))\`
3. \`'missing_city'\` — city is NULL

Customers with none of these problems must not appear.`,
      starter: `SELECT customer_id,\n       CASE\n         WHEN city IS NULL THEN 'missing_city'\n         WHEN email IS NULL THEN 'missing_email'\n       END AS issue\nFROM customers;`,
      hints: [
        'Put the CASE branches in the priority order the task gives, and add the unnormalised-email branch.',
        'Rows with no problem get NULL from a CASE without ELSE. Filter them out — but remember WHERE cannot see the SELECT alias.',
        "Repeat the conditions in WHERE (email IS NULL OR email <> lower(trim(email)) OR city IS NULL), or wrap the query in a subquery and filter WHERE issue IS NOT NULL.",
      ],
      solution: `SELECT customer_id, issue\nFROM (\n  SELECT customer_id,\n         CASE\n           WHEN email IS NULL                THEN 'missing_email'\n           WHEN email <> lower(trim(email))  THEN 'unnormalized_email'\n           WHEN city IS NULL                 THEN 'missing_city'\n         END AS issue\n  FROM customers\n) labelled\nWHERE issue IS NOT NULL;`,
      solutionExplanation: md`The CASE encodes the priority; the subquery lets the outer WHERE use the \`issue\` alias (WHERE is evaluated before SELECT, so the alias doesn't exist inside the same query level). Note the NULL logic in branch 2: for a NULL email, \`email <> lower(trim(email))\` is UNKNOWN — but branch 1 already caught NULLs, so order handles it.`,
      difficulty: 'intermediate',
      datasets: ['ecommerce'],
      checks: [
        {
          type: 'resultMatches',
          name: 'Every customer with a problem, labelled by priority',
          expected: "SELECT customer_id, CASE WHEN email IS NULL THEN 'missing_email' WHEN email IS DISTINCT FROM lower(btrim(email)) THEN 'unnormalized_email' ELSE 'missing_city' END FROM customers WHERE email IS NULL OR email <> lower(btrim(email)) OR city IS NULL",
        },
      ],
      tags: ['sql-case', 'sql-null', 'sql-strings', 'sql-data-quality'],
    },
  },
};

export default m2;
