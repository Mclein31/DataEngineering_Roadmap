import { md } from './md';
import type { Deepening } from './deepen';

export const deepenB: Record<string, Deepening> = {
  /* ------------------------------------------------------------------ */
  'p3-views-matviews': {
    minutes: 25,
    objectives: ['Use security_invoker and WITH CHECK OPTION correctly', 'Manage view dependencies and plan refreshes for materialized views'],
    blocks: [
      {
        type: 'text',
        md: md`
## Views as contracts

A view is not just a saved query; in a team it is a **contract**. The BI tool, the finance export and the data science notebook all read \`v_active_products\`; as long as its columns keep their names and meanings, you can reorganise the tables underneath freely. That is the same idea as an API: a stable interface over a changeable implementation.

Practical consequences:

- **Name views for the audience** (a \`v_\` prefix, or a separate \`reporting\` schema) and grant consumers access to the *schema of views*, never to raw tables.
- **\`CREATE OR REPLACE VIEW\` may only add columns at the end.** You cannot rename, remove or retype columns without dropping the view, and dropping it breaks everything that depends on it. Plan additive changes, or version names (\`v_orders_v2\`) and migrate consumers.
- **Dependencies are tracked.** \`DROP TABLE orders\` fails while a view reads from it (a good protection); \`DROP … CASCADE\` removes the dependent views silently (a good way to ruin a Monday). Look first with \`\\d+ viewname\` in psql or the \`pg_depend\` catalog.
- **Views do not store data.** Every query re-runs the underlying SELECT; the planner merges the view's SQL into yours, so filters you add are pushed down and indexes on the base tables still help.

### Whose permissions apply? \`security_invoker\`

By default a view runs with the privileges of its **owner**. That is what lets you expose \`customers_public\` without granting access to \`customers\`, but it also means a view owned by a superuser silently bypasses row-level security for everyone who reads it. Since PostgreSQL 15 you can choose:

\`\`\`sql
CREATE VIEW v_active_products
  WITH (security_invoker = true)        -- run with the privileges (and RLS) of whoever queries
AS SELECT product_id, sku, name, category, unit_price
   FROM products
   WHERE active
WITH CASCADED CHECK OPTION;             -- see below
\`\`\`

Rule of thumb: use the default (owner) mode to deliberately **hide** columns; use \`security_invoker\` when the view is only a convenience and base-table security must still apply.

### \`WITH CHECK OPTION\`: no escaping the view

A simple view like the one above is *updatable*: \`INSERT\`/\`UPDATE\`/\`DELETE\` through it change the base table. Without protection you could update a product through the view so that it is no longer \`active\`, and the row would vanish from the view. \`WITH CHECK OPTION\` rejects any write that would produce a row the view cannot show, so the view also acts as a constraint on what can be written through it.

## Materialized views: designing the refresh

A materialized view stores its result and goes stale until refreshed. Decide four things deliberately:

1. **Freshness.** Does the dashboard tolerate data as of last night? Hourly? Schedule \`REFRESH MATERIALIZED VIEW\` accordingly (cron, \`pg_cron\`, an Airflow task).
2. **Blocking.** Plain \`REFRESH\` takes an exclusive lock, so readers wait. \`REFRESH MATERIALIZED VIEW CONCURRENTLY\` lets readers continue, but needs a **unique index** on the view and does extra work (it diffs old and new).
3. **Cost.** A refresh recomputes everything. If the source is large and changes in small increments, an incremental table maintained by your pipeline (as dbt incremental models do) beats a materialized view, because PostgreSQL has no built-in incremental refresh.
4. **Indexes.** The stored result can be indexed like a table, which is half the point: a 50 ms lookup on a precomputed aggregate instead of a 20-second scan.

\`\`\`mermaid
flowchart LR
  T[(orders, order_items)] -->|"REFRESH … CONCURRENTLY<br/>(nightly)"| M[("mv_daily_revenue<br/>stored + unique index")]
  M --> D["BI dashboard<br/>fast reads"]
\`\`\`

**Industry pattern:** raw tables → *staging views* (rename and cast columns) → *mart tables or materialized views* (joins and aggregates) → BI. dbt generates exactly this layering, choosing view, table or incremental per model based on size and freshness needs.
`,
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-view-check-option',
          title: 'A safe view of active products',
          prompt: md`Create a view **v_active_products** exposing \`product_id, sku, name, category, unit_price\` of products where \`active\` is true. It must be created **WITH (security_invoker = true)** and **WITH CASCADED CHECK OPTION**, so nobody can use it to write inactive products.`,
          starter: `CREATE VIEW v_active_products AS
SELECT product_id, sku, name, category, unit_price
FROM products
WHERE active;`,
          hints: [
            'The starter works but has neither safeguard. Look at the options CREATE VIEW accepts.',
            'security_invoker goes in a WITH (...) list right after the view name; the check option goes at the very end of the statement.',
            'CREATE VIEW v_active_products WITH (security_invoker = true) AS SELECT … WHERE active WITH CASCADED CHECK OPTION;',
          ],
          solution: `CREATE VIEW v_active_products
  WITH (security_invoker = true)
AS
SELECT product_id, sku, name, category, unit_price
FROM products
WHERE active
WITH CASCADED CHECK OPTION;`,
          solutionExplanation: md`\`security_invoker = true\` (PostgreSQL 15+) makes the view check privileges and row-level security as the *querying user*. \`WITH CASCADED CHECK OPTION\` verifies every INSERT/UPDATE through the view against the \`WHERE active\` condition (and those of any underlying views). Both are stored with the view, and the checks read them from the catalog.`,
          difficulty: 'intermediate',
          datasets: ['ecommerce'],
          checks: [
            { type: 'assert', name: 'View returns exactly the active products', query: `SELECT (SELECT count(*) FROM v_active_products) = (SELECT count(*) FROM products WHERE active)` },
            { type: 'assert', name: 'security_invoker is on', query: `SELECT coalesce((SELECT reloptions::text LIKE '%security_invoker=true%' FROM pg_class WHERE relname = 'v_active_products'), false)` },
            { type: 'assert', name: 'The view has a CASCADED check option', query: `SELECT coalesce((SELECT check_option = 'CASCADED' FROM information_schema.views WHERE table_name = 'v_active_products'), false)` },
          ],
          tags: ['sql-views', 'postgres-security'],
        },
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-refresh-concurrently',
            prompt: 'What does `REFRESH MATERIALIZED VIEW CONCURRENTLY mv` require?',
            options: ['A superuser', 'A unique index on the materialized view', 'That the view has no rows', 'That autovacuum is off'],
            answer: 1,
            explanation: 'CONCURRENTLY builds the new result aside and diffs it against the old one, which needs a unique index to match rows. Readers are not blocked, but the refresh does more work.',
            tags: ['sql-views', 'sql-materialized-views'],
          },
          {
            kind: 'truefalse',
            id: 'p3-q-view-stores-nothing',
            prompt: 'A plain (non-materialized) view stores a copy of its result so queries against it are fast.',
            answer: false,
            explanation: 'A plain view stores only its query. Each use is re-planned and re-executed against the base tables. Only a materialized view stores rows.',
            tags: ['sql-views'],
          },
        ],
      },
    ],
    commonMistakes: ['Using DROP … CASCADE on a table and silently dropping every view that depends on it.', 'Giving consumers access to base tables "just in case", which defeats the purpose of the view layer.'],
  },

  /* ------------------------------------------------------------------ */
  'p3-self-cross-semi-anti-joins': {
    minutes: 25,
    objectives: ['Choose the right anti-join form and explain the plan differences', 'Use joins for data-quality hunting (orphans, duplicates, "only ever" conditions)'],
    blocks: [
      {
        type: 'text',
        md: md`
## Joins as a data-quality tool

Most joins build reports. Some of the most valuable ones **find problems**. Four recurring questions in real pipelines, each one a join pattern:

| Question | Pattern |
|---|---|
| Which child rows have no parent? (**orphans**, after a bad load) | anti-join: child \`LEFT JOIN\` parent \`WHERE parent.id IS NULL\` |
| Which parents have no children? (never-ordered customers) | anti-join the other way |
| Which parents have children **only** of one kind? ("customers who only ever cancelled") | \`EXISTS\` for some, \`NOT EXISTS\` for the rest |
| Which keys appear more than once? | self-join or \`GROUP BY … HAVING count(*) > 1\` |

### "Only ever": the double-negative pattern

"Customers whose **every** order was cancelled" has no direct SQL keyword (SQL has no \`FORALL\`). Translate with logic: *has at least one order* **and** *has no order that is not cancelled*.

\`\`\`sql
SELECT c.customer_id
FROM customers c
WHERE EXISTS     (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)
  AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id AND o.status <> 'cancelled');
\`\`\`

The first condition matters: a customer with **no orders** also satisfies "no non-cancelled orders" (vacuous truth). Forgetting it is a classic bug, because "all of an empty set" is true.

### Which anti-join form should I write?

You have three ways to say "rows with no match":

1. \`LEFT JOIN … WHERE right.key IS NULL\`
2. \`NOT EXISTS (SELECT 1 …)\`
3. \`NOT IN (SELECT key …)\`: **avoid** on nullable columns (one NULL in the subquery makes the whole predicate never true)

PostgreSQL's planner turns forms 1 and 2 into the **same plan**, an *Anti Join* (\`Hash Anti Join\` or \`Nested Loop Anti Join\`), so choose by readability. \`NOT EXISTS\` states the intent most directly and is safe with NULLs; the LEFT JOIN form is handy when you also want other columns from the right table for the rows that *do* match in the same query. \`NOT IN\` with a subquery often cannot be converted into an anti join at all and may run as a slow repeated "hashed SubPlan".

### A semi-join is not a join

\`WHERE EXISTS\` never multiplies rows (the subquery just answers yes or no), whereas \`JOIN\` multiplies parent rows by the number of matches. If you write \`SELECT c.* FROM customers c JOIN orders o USING (customer_id)\` to "get customers who ordered", you get each customer once per order and then reach for \`DISTINCT\` to hide it. That DISTINCT is the smell from the DISTINCT lesson: the join was the wrong tool.

### CROSS JOIN at scale

\`CROSS JOIN\` yields |A| × |B| rows. 10,000 customers × 365 days = 3.65 million, which is fine as a "spine" you left-join facts onto and disastrous when you wanted a match condition and forgot it. A tell-tale sign of an accidental cross join is a result count equal to the product of your table sizes, or a query that never finishes. \`EXPLAIN\` shows a \`Nested Loop\` with no join filter.
`,
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-only-cancelled',
          title: 'Customers who only ever cancelled',
          prompt: md`Return the **customer_id** of every customer who has **at least one order** and **all of whose orders have status 'cancelled'**. Sort ascending.`,
          starter: `SELECT DISTINCT customer_id
FROM orders
WHERE status = 'cancelled'
ORDER BY customer_id;`,
          hints: [
            "The starter returns anyone with at least one cancelled order, even if they also have delivered ones. You need 'all', not 'any'.",
            'Say it as: has an order AND there is NO order with a status other than cancelled. NOT EXISTS expresses the second half.',
            "SELECT c.customer_id FROM customers c WHERE EXISTS (… their orders …) AND NOT EXISTS (… their orders WHERE status <> 'cancelled') ORDER BY 1",
          ],
          solution: `SELECT c.customer_id
FROM customers c
WHERE EXISTS     (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)
  AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id AND o.status <> 'cancelled')
ORDER BY c.customer_id;`,
          solutionExplanation: md`"All" is expressed as "none of them is the opposite". The \`EXISTS\` clause excludes customers with no orders at all (otherwise they would pass the second condition vacuously). \`status <> 'cancelled'\` is safe because \`status\` is never NULL in this dataset; with a nullable column you would use \`IS DISTINCT FROM\`.`,
          difficulty: 'intermediate',
          datasets: ['ecommerce'],
          checks: [
            {
              type: 'resultMatches',
              name: 'Customers whose orders are all cancelled',
              ordered: true,
              expected: `SELECT customer_id FROM orders GROUP BY customer_id HAVING bool_and(status = 'cancelled') ORDER BY customer_id`,
            },
          ],
          tags: ['sql-anti-join', 'sql-exists'],
        },
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-vacuous-truth',
            prompt: 'You write `WHERE NOT EXISTS (… non-cancelled orders …)` to find customers who "only cancelled". Which customers sneak in if you omit a check that they have orders?',
            options: ['Customers with several cancelled orders', 'Customers with no orders at all', 'Customers with delivered orders', 'None'],
            answer: 1,
            explanation: 'A customer with zero orders has zero non-cancelled orders, so NOT EXISTS is true. "All of nothing" is vacuously true; add a separate EXISTS for at least one order.',
            tags: ['sql-anti-join', 'sql-exists'],
          },
          {
            kind: 'mcq',
            id: 'p3-q-antijoin-forms',
            prompt: 'Which statement about anti-join forms in PostgreSQL is correct?',
            options: [
              'NOT IN is always fastest',
              'LEFT JOIN … IS NULL and NOT EXISTS usually produce the same Anti Join plan',
              'NOT EXISTS cannot use indexes',
              'LEFT JOIN … IS NULL removes duplicates',
            ],
            answer: 1,
            explanation: 'The planner recognises both forms and plans an Anti Join. NOT IN (subquery) is the risky one: NULL handling can make it return nothing, and it often plans worse.',
            tags: ['sql-anti-join', 'sql-performance'],
          },
        ],
      },
    ],
    commonMistakes: ['Using NOT EXISTS for "all" without also requiring at least one row (vacuous truth).', 'Adding DISTINCT to hide the duplicates a join created instead of using EXISTS.'],
  },

  /* ------------------------------------------------------------------ */
  'p3-expressions-case-functions': {
    minutes: 25,
    objectives: ['Reason about timestamptz, time zones and calendar boundaries correctly', 'Build time buckets and spans with date_trunc, generate_series and intervals'],
    blocks: [
      {
        type: 'text',
        md: md`
## Time is the hardest data type

Almost every pipeline you will own contains timestamps, and almost every subtle bug involves a time zone or a boundary. Learn four ideas well.

### 1. \`timestamptz\` stores an instant; the zone is a display setting

PostgreSQL's \`timestamp with time zone\` does **not** store a zone. It stores a single moment (internally UTC) and renders it in the **session's** \`TimeZone\` setting. \`2025-03-30 23:30+00\` is the same instant as \`2025-03-31 01:30+02\`. By contrast \`timestamp\` (without zone) stores "wall-clock text" with no instant attached: two cities' clocks can show the same value for different moments. For events that *happened*, use \`timestamptz\`; use plain \`timestamp\`/\`date\` for calendar facts ("the invoice date", "a birthday").

### 2. \`AT TIME ZONE\` converts in both directions

\`\`\`sql
-- timestamptz → local wall-clock time (returns timestamp WITHOUT zone)
SELECT order_ts AT TIME ZONE 'Europe/Berlin' FROM orders LIMIT 1;

-- timestamp (no zone) → timestamptz, interpreting it as Berlin time
SELECT TIMESTAMP '2025-03-30 02:30' AT TIME ZONE 'Europe/Berlin';
\`\`\`

Use **named zones** (\`Europe/Berlin\`), never fixed offsets (\`+01:00\`): named zones know about daylight saving. Note the second example: 02:30 on 30 March 2025 **does not exist** in Berlin (the clocks jump from 02:00 to 03:00), and on the autumn change 02:30 happens **twice**. Pipelines that convert local times and ignore this produce rare, maddening off-by-one-hour errors.

### 3. "Which day is it?" depends on whose day

Daily revenue for a business in Berlin must group by the **Berlin calendar date**, not the UTC date. An order at 23:30 UTC belongs to the next day in Berlin (UTC+1 in winter, +2 in summer). Compare:

\`\`\`sql
SELECT (order_ts AT TIME ZONE 'UTC')::date           AS utc_day,
       (order_ts AT TIME ZONE 'Europe/Berlin')::date AS berlin_day
FROM orders;
\`\`\`

Decide the reporting time zone once, document it, and apply it in one place (a view or a dbt model). Mixing zones across reports is why "the finance number doesn't match the dashboard".

### 4. Buckets and spans

- \`date_trunc('week', ts)\` snaps a timestamp to the start of its week (Monday in PostgreSQL), month, quarter, hour and so on, giving you a group key. On \`timestamptz\` it truncates in the **session zone**; pass a zone as the third argument (\`date_trunc('day', ts, 'Europe/Berlin')\`, PostgreSQL 12+) to be explicit.
- \`age(a, b)\` gives a human interval ("2 years 3 mons"), but for durations in a single unit use subtraction: \`delivered_ts - created_ts\` is an \`interval\`, and \`EXTRACT(EPOCH FROM interval)\` converts it to seconds (divide by 3600 for hours). \`EXTRACT(DAY FROM interval)\` returns only the *days component*, a classic mistake for a 49-hour interval.
- \`generate_series(start, stop, interval '1 day')\` builds a calendar so that days with zero activity still appear in the report once you \`LEFT JOIN\` the facts onto it.
- Adding months with \`+ interval '1 month'\` clamps month ends (\`2025-01-31 + 1 month = 2025-02-28\`), which is usually what finance wants but is not reversible.

\`\`\`sql
-- hours between creation and delivery, rounded
SELECT shipment_id,
       round(EXTRACT(EPOCH FROM (delivered_ts - created_ts)) / 3600.0, 1) AS hours_to_deliver
FROM shipments
WHERE delivered_ts IS NOT NULL;
\`\`\`

### Modern PostgreSQL helpers

\`uuidv7()\` (PostgreSQL 18+) generates time-ordered UUIDs whose B-tree inserts stay cache-friendly, a much better primary key for large tables than random \`gen_random_uuid()\` (version 4). **Virtual generated columns** (also PostgreSQL 18, and now the default kind of generated column) compute a derived value at read time instead of storing it, handy for conversions such as \`total_with_tax\`.
`,
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-berlin-vs-utc-day',
          title: 'Orders that change day between UTC and Berlin',
          prompt: md`The business reports daily revenue in **Berlin time**, but the warehouse job still groups by UTC date. Count how many orders have a **different calendar date in \`Europe/Berlin\` than in UTC**. Return a single column named **shifted_orders**.`,
          starter: `SELECT count(*) AS shifted_orders
FROM orders
WHERE (order_ts AT TIME ZONE 'UTC')::date <> (order_ts AT TIME ZONE 'UTC')::date;`,
          hints: [
            'The starter compares UTC to UTC, so it can never differ. One side must use the Berlin zone.',
            "order_ts AT TIME ZONE 'Europe/Berlin' converts the instant to Berlin wall-clock time; cast it to date to get the Berlin calendar day.",
            "WHERE (order_ts AT TIME ZONE 'UTC')::date <> (order_ts AT TIME ZONE 'Europe/Berlin')::date",
          ],
          solution: `SELECT count(*) AS shifted_orders
FROM orders
WHERE (order_ts AT TIME ZONE 'UTC')::date <> (order_ts AT TIME ZONE 'Europe/Berlin')::date;`,
          solutionExplanation: md`\`AT TIME ZONE\` applied to a \`timestamptz\` returns the local wall-clock \`timestamp\` in the given zone; casting to \`date\` keeps its calendar day. Orders placed in the last one or two hours of the UTC day (depending on daylight saving time) fall on the next Berlin day, which is exactly the set that shifts between the two reports.`,
          difficulty: 'intermediate',
          datasets: ['ecommerce'],
          checks: [
            {
              type: 'resultMatches',
              name: 'Number of orders whose Berlin date differs from the UTC date',
              expected: `SELECT count(*) FROM orders WHERE (order_ts AT TIME ZONE 'UTC')::date <> (order_ts AT TIME ZONE 'Europe/Berlin')::date`,
            },
            { type: 'assert', name: 'The answer is not zero', query: `SELECT count(*) > 0 FROM orders WHERE (order_ts AT TIME ZONE 'UTC')::date <> (order_ts AT TIME ZONE 'Europe/Berlin')::date` },
          ],
          tags: ['sql-timestamps', 'sql-time-zones'],
        },
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-tz-what-stored',
            prompt: 'What does a `timestamptz` column actually store?',
            options: ['The local time plus the zone name', 'A single instant (UTC), shown in the session time zone', 'Text exactly as inserted', 'Only the offset such as +02:00'],
            answer: 1,
            explanation: 'PostgreSQL normalises input to UTC and stores the instant; the display depends on the session TimeZone. The original zone is not remembered.',
            tags: ['sql-timestamps'],
          },
          {
            kind: 'mcq',
            id: 'p3-q-extract-epoch',
            prompt: 'You subtract two timestamps and get an interval of 2 days 1 hour (`2 days 01:00:00`). Which expression returns the total number of hours, 49?',
            options: ['EXTRACT(DAY FROM i) * 24', 'EXTRACT(HOUR FROM i)', 'EXTRACT(EPOCH FROM i) / 3600', "date_trunc('hour', i)"],
            answer: 2,
            explanation: 'EXTRACT(EPOCH …) gives total seconds, so dividing by 3600 gives total hours (49). EXTRACT(HOUR …) returns only the hour component (1), and EXTRACT(DAY …) * 24 ignores the leftover hour (48).',
            tags: ['sql-timestamps'],
          },
        ],
      },
    ],
    commonMistakes: ['Grouping a business-day report by the UTC date.', 'Using EXTRACT(DAY FROM interval) as "total days" (it returns the day component only).', 'Converting local times without considering daylight-saving gaps and overlaps.'],
  },

  /* ------------------------------------------------------------------ */
  'p3-select-where': {
    minutes: 25,
    objectives: ['Turn a business question into a query step by step and check it on small samples', 'Filter on several columns at once with row values and = ANY'],
    blocks: [
      {
        type: 'text',
        md: md`
## From question to query: a repeatable method

Beginners stare at a blank editor; experienced engineers follow a procedure. Use it until it is automatic.

1. **Restate the question with precise nouns.** "Big customers in Europe" becomes: *which table has customers, what defines big, what counts as Europe?* Ambiguity found now costs nothing; found after the dashboard ships, it costs trust.
2. **Find the grain.** One row per customer? per order? The \`FROM\` clause must start at the table whose rows you want to return.
3. **Look at the data first.** \`SELECT * FROM customers LIMIT 20;\`, then \`SELECT DISTINCT segment FROM customers;\` to see the real spellings and NULLs. Filtering on \`'Enterprise'\` when the data says \`'enterprise'\` returns nothing, and no error.
4. **Add one condition at a time** and check the row count after each (\`SELECT count(*)\`). When the count drops by an unexpected amount, you have found a misunderstanding early.
5. **Compare against a known answer**: a number from a colleague, a different table, a hand count on a tiny sample.

### Exploring safely

- \`LIMIT\` is for peeking, not for correctness: without \`ORDER BY\` the rows you see are arbitrary.
- \`TABLESAMPLE SYSTEM (1)\` reads roughly 1 % of a table's pages, a cheap way to profile a billion-row table (the sample is random by page, not by row).
- \`EXPLAIN\` (without \`ANALYZE\`) shows the plan *without running the query*; on production-sized data it tells you in milliseconds that a query will scan everything.
- In shared databases, add a \`LIMIT\` during development and run heavy queries against a replica or a warehouse.

### Several conditions at once

Matching **pairs** of values is a common source of subtle bugs. Suppose you want enterprise customers in Germany and small businesses in France. This looks right but is wrong:

\`\`\`sql
-- WRONG: also returns Germany + small_business and France + enterprise
WHERE country IN ('Germany', 'France') AND segment IN ('enterprise', 'small_business')
\`\`\`

Each \`IN\` is independent, so all four combinations pass. Use a **row value** (tuple) comparison:

\`\`\`sql
WHERE (country, segment) IN (('Germany', 'enterprise'), ('France', 'small_business'))
\`\`\`

or an explicit \`(a AND b) OR (c AND d)\` with parentheses (remember the precedence trap).

### \`= ANY(array)\` and parameters

\`WHERE country = ANY (ARRAY['Germany','France'])\` is equivalent to an \`IN\` list, but the array can be passed as **one parameter** from application code (\`WHERE country = ANY($1)\`) instead of generating a different number of placeholders for every call. Python drivers such as psycopg adapt a Python list to an array automatically. This is how pipelines pass a "list of ids to process" safely, without string-building.

### Why filtering early matters

\`WHERE\` runs before grouping and before most of the expensive work, so a selective condition shrinks everything downstream. It is also what makes **indexes** useful (a later lesson). Follow the rule the optimiser follows: *reduce rows as soon as possible, and select only the columns you need*. \`SELECT *\` in a pipeline forces every column to be read and breaks silently when someone adds a column upstream.

### Industry habit: leave a trail

Real teams keep queries in version control and put the *question* in a comment at the top, with the owner and the definition of each business term. Six months later nobody remembers what "active customer" meant, but the comment does.
`,
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-row-value-in',
          title: 'Match pairs of country and segment',
          prompt: md`Return **customer_id**, **country** and **segment** for customers who are either **enterprise customers in Germany** or **small_business customers in France**, and only those two combinations. Sort by customer_id.`,
          starter: `SELECT customer_id, country, segment
FROM customers
WHERE country IN ('Germany', 'France')
  AND segment IN ('enterprise', 'small_business')
ORDER BY customer_id;`,
          hints: [
            'Check which combinations the starter returns: it includes Germany + small_business and France + enterprise too.',
            'Each IN list is independent. Compare the pair together: (country, segment) IN ((…), (…)).',
            "WHERE (country, segment) IN (('Germany','enterprise'), ('France','small_business'))",
          ],
          solution: `SELECT customer_id, country, segment
FROM customers
WHERE (country, segment) IN (('Germany', 'enterprise'), ('France', 'small_business'))
ORDER BY customer_id;`,
          solutionExplanation: md`A row-value comparison treats the two columns as one unit, so only the listed pairs match. The same result could be written as \`(country = 'Germany' AND segment = 'enterprise') OR (country = 'France' AND segment = 'small_business')\`. The independent \`IN\` lists in the starter accept the cross product of the values.`,
          difficulty: 'beginner',
          datasets: ['ecommerce'],
          checks: [
            {
              type: 'resultMatches',
              name: 'Only the two requested combinations',
              ordered: true,
              expected: `SELECT customer_id, country, segment FROM customers WHERE (country = 'Germany' AND segment = 'enterprise') OR (country = 'France' AND segment = 'small_business') ORDER BY customer_id`,
            },
          ],
          tags: ['sql-where', 'sql-in'],
        },
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-limit-no-order',
            prompt: 'You run `SELECT * FROM orders LIMIT 5` twice. Can the five rows differ?',
            options: ['Never; LIMIT is deterministic', 'Yes: without ORDER BY the row order is not guaranteed', 'Only if the table has an index', 'Only on PostgreSQL 16 and older'],
            answer: 1,
            explanation: 'Row order without ORDER BY is whatever the executor produces (heap order, parallel workers, synchronised scans). It often looks stable on small tables and then changes in production.',
            tags: ['sql-limit', 'sql-order-by'],
          },
          {
            kind: 'fill',
            id: 'p3-q-any-array',
            prompt: 'To pass a whole list of ids as ONE query parameter you can write `WHERE id = ___ ($1)`.',
            answers: [['ANY', 'any']],
            explanation: '`= ANY($1)` compares against every element of an array parameter, replacing a variable-length IN list and avoiding string concatenation.',
            tags: ['sql-where', 'sql-in'],
          },
        ],
      },
    ],
  },
};
