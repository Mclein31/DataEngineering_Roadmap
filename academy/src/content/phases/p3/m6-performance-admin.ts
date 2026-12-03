import type { Module } from '../../types';
import { md } from './md';

/**
 * Grading helpers created in exercise setup (the learner never needs to call them):
 *  - grader.plan(q): EXPLAIN (COSTS OFF) of q with sequential scans discouraged, as text. The practice
 *    tables are small, so the planner would rightly pick a seq scan; disabling it tests whether an index
 *    CAN serve the query.
 *  - grader.rejects(stmt): true if the statement fails (constraint/permission error).
 *  - grader.rejects_as(role, stmt) / grader.count_as(role, rep, q): run as another role (privileges and
 *    row-level security are enforced for non-superusers).
 */
const GRADER = `CREATE SCHEMA IF NOT EXISTS grader;
CREATE OR REPLACE FUNCTION grader.plan(q text) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE r record; out text := '';
BEGIN
  EXECUTE 'ANALYZE';
  PERFORM set_config('enable_seqscan', 'off', true);
  PERFORM set_config('enable_bitmapscan', 'off', true);
  FOR r IN EXECUTE 'EXPLAIN (COSTS OFF) ' || q LOOP
    out := out || r."QUERY PLAN" || chr(10);
  END LOOP;
  PERFORM set_config('enable_seqscan', 'on', true);
  PERFORM set_config('enable_bitmapscan', 'on', true);
  RETURN out;
END
$fn$;
CREATE OR REPLACE FUNCTION grader.rejects(stmt text) RETURNS boolean LANGUAGE plpgsql AS $fn$
BEGIN
  EXECUTE stmt;
  RETURN false;
EXCEPTION WHEN others THEN
  RETURN true;
END
$fn$;
CREATE OR REPLACE FUNCTION grader.rejects_as(r text, stmt text) RETURNS boolean LANGUAGE plpgsql AS $fn$
BEGIN
  EXECUTE format('SET LOCAL ROLE %I', r);
  EXECUTE stmt;
  RESET ROLE;
  RETURN false;
EXCEPTION WHEN others THEN
  RETURN true;
END
$fn$;
CREATE OR REPLACE FUNCTION grader.count_as(r text, rep text, q text) RETURNS bigint LANGUAGE plpgsql AS $fn$
DECLARE n bigint;
BEGIN
  PERFORM set_config('app.rep_id', rep, true);
  EXECUTE format('SET LOCAL ROLE %I', r);
  EXECUTE q INTO n;
  RESET ROLE;
  RETURN n;
END
$fn$;`;

const m6: Module = {
  id: 'p3-m6-performance-admin',
  title: 'Performance, Transactions, Security & Administration',
  summary:
    'Make queries fast with the right indexes and read execution plans; keep data correct under concurrency with transactions, isolation levels and locks; lock the database down with roles, grants, parameterised queries and row-level security; and run a real PostgreSQL server locally with backups, VACUUM and monitoring.',
  objectives: [
    'Design B-tree, composite, partial, expression and covering indexes and predict when they are not used',
    'Read EXPLAIN / EXPLAIN ANALYZE output and apply standard query-optimisation patterns',
    'Use transactions, choose isolation levels and prevent lost updates and write skew',
    'Apply least privilege with roles and GRANT/REVOKE, prevent SQL injection and use row-level security',
    'Install PostgreSQL locally, back it up and restore it, and monitor it with VACUUM/ANALYZE and pg_stat views',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p3-indexes',
      title: 'Indexes: B-tree, composite, partial, covering — and when they are ignored',
      summary: 'Turn full-table scans into direct lookups, and understand the trade-offs every index brings.',
      minutes: 80,
      objectives: [
        'Explain how a B-tree index finds rows and which operators it supports',
        'Order the columns of a composite index for a given query',
        'Use partial, expression, unique and covering (INCLUDE) indexes',
        'Predict when PostgreSQL will not use an index, and why that is sometimes right',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why indexes exist

Without an index, the only way to answer \`SELECT * FROM orders WHERE customer_id = 42\` is a **sequential scan**: read every page of the table and test every row. That's fine for 1,200 orders; at 500 million orders it means reading hundreds of gigabytes for a handful of rows. An **index** is a separate, sorted data structure that maps column values to row locations — like the index at the back of a book: look up "MVCC", jump to pages 212 and 340.

PostgreSQL's default index type is the **B-tree** (balanced tree):

\`\`\`mermaid
flowchart TB
  R["Root page<br/>… 100 | 200 …"] --> I1["Internal page<br/>keys 1–99"]
  R --> I2["Internal page<br/>keys 100–199"]
  R --> I3["Internal page<br/>keys 200+"]
  I2 --> L1["Leaf: 100→(4,7) 101→(9,2) …"]
  I2 --> L2["Leaf: 150→(2,5) 151→(2,6) …"]
  L1 <-.-> L2
  L1 -- "TID (page 4, item 7)" --> H[("Table heap pages")]
\`\`\`

- Every leaf entry holds a key and a **TID** (tuple id: page number + item number) pointing into the table (the *heap*).
- The tree stays balanced, so any key is found in a handful of page reads — about 4 levels even for hundreds of millions of rows: **O(log n)**.
- Leaves are **linked in sorted order**, so ranges (\`BETWEEN\`, \`>\`, \`<\`) and \`ORDER BY\` can walk the leaves without sorting.

A B-tree supports \`=\`, \`<\`, \`<=\`, \`>\`, \`>=\`, \`BETWEEN\`, \`IN\`, \`IS NULL\`, \`ORDER BY\` (both directions) and prefix patterns like \`LIKE 'EL-%'\` (with a C collation or the \`text_pattern_ops\` operator class).

## What an index costs

Indexes aren't free:

- **Every write maintains every index.** An \`INSERT\` into a table with 8 indexes performs 9 writes. Heavy-ingest tables should have few indexes.
- **Storage and memory**: indexes compete with table data for the cache (shared buffers).
- **Planning overhead** and maintenance (bloat, \`REINDEX\`).

So: index for the queries you actually run (and measure them), not "every column just in case". Remember from Module 5 that PostgreSQL indexes primary keys and UNIQUE constraints automatically, but **not** foreign-key columns.

\`\`\`sql
CREATE INDEX orders_customer_id_idx ON orders (customer_id);
CREATE INDEX CONCURRENTLY orders_order_ts_idx ON orders (order_ts);   -- production: doesn't block writes (can't run inside a transaction)
DROP INDEX orders_order_ts_idx;
\`\`\`

## Composite indexes: column order matters

An index on \`(customer_id, order_ts)\` is sorted by customer, then by time within each customer — like a phone book sorted by last name, then first name. It efficiently serves:

- \`WHERE customer_id = 42\` (the leading column alone),
- \`WHERE customer_id = 42 AND order_ts >= '2025-01-01'\` (equality on the first, range on the second),
- \`WHERE customer_id = 42 ORDER BY order_ts DESC LIMIT 20\` (already in order — no sort!),

but **not** \`WHERE order_ts >= '2025-01-01'\` on its own: the dates are scattered across every customer's section, just as a phone book can't find "everyone named Ana". Rules of thumb:

1. **Equality columns first, range/sort column last.**
2. Among equality columns, order by how queries filter: the index is used from the **leftmost** column onwards (the *leftmost-prefix* rule).
3. One well-chosen composite index often replaces two single-column ones.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-composite-order',
              prompt: 'The most frequent query is `WHERE warehouse_id = $1 AND moved_at >= $2`. Which index serves it best?',
              options: [
                '`(warehouse_id, moved_at)`',
                '`(moved_at, warehouse_id)`',
                '`(moved_at)` alone',
                'Two separate indexes on `(warehouse_id)` and `(moved_at)`',
              ],
              answer: 0,
              explanation:
                'Equality first, range last: the index jumps straight to the warehouse\'s section and reads a contiguous range of dates. With moved_at first, the range covers every warehouse and the warehouse filter is applied entry by entry. Two separate indexes can be combined with a bitmap AND, but that is more work than one composite.',
              tags: ['sql-indexes'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-index-writes',
              prompt: 'Adding an index can make INSERTs into that table slower.',
              answer: true,
              explanation:
                'Every insert (and most updates) must also insert entries into every index of the table. Indexes trade write speed and storage for read speed.',
              tags: ['sql-indexes', 'sql-performance'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-index-composite',
            title: 'Index a customer\'s order history',
            prompt: md`The account page runs this query on every visit:

\`\`\`sql
SELECT order_id, order_ts, status
FROM orders
WHERE customer_id = 42 AND order_ts >= '2025-01-01'
ORDER BY order_ts DESC;
\`\`\`

Create **one index** that lets PostgreSQL find the rows using **both** conditions (an *Index Cond* on customer_id **and** order_ts) and return them already sorted.

*Note:* the practice tables are small, so the planner would happily use a sequential scan. The check therefore runs \`EXPLAIN\` with sequential scans switched off, to test whether your index **can** serve the query. Run \`EXPLAIN\` on the query yourself to compare plans before and after.`,
            starter: `CREATE INDEX orders_ts_customer_idx ON orders (order_ts, customer_id);`,
            hints: [
              'Which condition is an equality and which is a range?',
              'Put the equality column first and the range/sort column second.',
              'CREATE INDEX orders_customer_ts_idx ON orders (customer_id, order_ts);',
            ],
            solution: `CREATE INDEX orders_customer_ts_idx ON orders (customer_id, order_ts);

EXPLAIN
SELECT order_id, order_ts, status
FROM orders
WHERE customer_id = 42 AND order_ts >= '2025-01-01'
ORDER BY order_ts DESC;`,
            solutionExplanation: md`With \`(customer_id, order_ts)\` the plan becomes an *Index Scan Backward* with \`Index Cond: ((customer_id = 42) AND (order_ts >= …))\`: the index jumps to customer 42's section, starts at 2025-01-01 and reads backwards, so no Sort node is needed. With \`(order_ts, customer_id)\` the range comes first, so the scan covers all customers' 2025 orders and checks customer_id entry by entry — the existing single-column \`orders_customer_id_idx\` is also weaker, because it still has to filter and sort the dates.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            setup: GRADER,
            checks: [
              {
                type: 'assert',
                name: 'An index on orders (customer_id, order_ts) exists',
                query: "SELECT EXISTS (SELECT 1 FROM pg_indexes WHERE tablename = 'orders' AND indexdef LIKE '%(customer_id, order_ts%')",
              },
              {
                type: 'assert',
                name: 'The plan uses both columns as index conditions and needs no Sort',
                query:
                  "SELECT p LIKE '%Index Cond: ((customer_id = 42) AND (order_ts >= %' AND p NOT LIKE '%Sort%' FROM grader.plan($$SELECT order_id, order_ts, status FROM orders WHERE customer_id = 42 AND order_ts >= '2025-01-01' ORDER BY order_ts DESC$$) AS p",
              },
            ],
            tags: ['sql-indexes', 'sql-explain'],
          },
        },
        {
          type: 'text',
          md: md`
## Specialised B-tree indexes

**Partial index** — index only the rows you query. If dashboards constantly look for *open* orders (a few percent of the table), index just those:

\`\`\`sql
CREATE INDEX orders_open_ts_idx ON orders (order_ts)
WHERE status IN ('placed', 'shipped');
\`\`\`

It's tiny, cheap to maintain (delivered orders never touch it), and used when the query's WHERE implies the index predicate. You met a partial *unique* index in Module 5 ("one default address per customer").

**Expression index** — index the result of an expression the queries use:

\`\`\`sql
CREATE INDEX customers_email_lower_idx ON customers (lower(email));
SELECT * FROM customers WHERE lower(email) = 'ana@example.com';   -- can use it
SELECT * FROM customers WHERE email = 'ana@example.com';          -- cannot: different expression
\`\`\`

**Covering index (INCLUDE)** — add non-key columns to the leaf entries so the query never visits the table:

\`\`\`sql
CREATE INDEX payments_order_cover_idx ON payments (order_id) INCLUDE (amount, method);
SELECT order_id, amount, method FROM payments WHERE order_id = 1001;   -- Index Only Scan
\`\`\`

An **Index Only Scan** still checks the table's *visibility map* to know whether each page is all-visible (MVCC, next lessons); a recently \`VACUUM\`ed table gets the full benefit.

**Unique index** — enforces uniqueness (that's how UNIQUE constraints are implemented). Try \`CREATE UNIQUE INDEX ON customers (lower(email))\` on the ecommerce data: it fails, because duplicate customers that differ only in case exist — the index doubles as a data-quality probe.

## When PostgreSQL does *not* use your index

The planner estimates the cost of each possible plan and picks the cheapest. An index is skipped when:

1. **Too many rows match.** \`WHERE status = 'delivered'\` matches 90 % of orders; jumping between index and table for 90 % of rows is slower than one sequential read. This is correct behaviour.
2. **The column is wrapped in a function or cast** that the index doesn't cover: \`WHERE date(order_ts) = '2025-03-01'\`, \`WHERE lower(email) = …\` without an expression index, \`WHERE order_ts::date = …\`. Rewrite as a range on the raw column (the *sargable* pattern, next lesson).
3. **A leading wildcard**: \`LIKE '%refund%'\` can't use a B-tree (a trigram GIN index from \`pg_trgm\` can).
4. **The leftmost column of a composite index isn't constrained.**
5. **The table is small** — a few pages are cheaper to scan than an index lookup. (All practice tables here are small, which is why the exercise checks disable sequential scans.)
6. **Statistics are stale** after a big load, so estimates are wrong. Run \`ANALYZE\` (autovacuum normally does it).
7. **Type mismatch**: comparing an integer column to a numeric parameter, or text to varchar with different collations, can block index use.

### Beyond B-tree

| Type | For |
|---|---|
| **GIN** | "contains" queries: JSONB (\`@>\`), arrays, full-text search, trigrams |
| **GiST / SP-GiST** | geometric and range data, nearest-neighbour, exclusion constraints |
| **BRIN** | huge, naturally ordered append-only tables (time series): tiny index storing min/max per block range |
| **Hash** | equality only; rarely better than B-tree |
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-expression-index',
            title: 'Case-insensitive email lookup',
            prompt: md`The login service looks customers up case-insensitively:

\`\`\`sql
SELECT customer_id FROM customers WHERE lower(email) = 'ana.costa@example.com';
\`\`\`

A colleague created an index on \`email\`, but the plan still shows a sequential scan. Create an index the query **can** use. (Curious? Try making it \`UNIQUE\` first — the error tells you something about this dataset.)`,
            starter: `CREATE INDEX customers_email_idx ON customers (email);`,
            hints: [
              'An index on email stores email values; the query compares lower(email).',
              'Index the same expression the WHERE clause uses — note the double parentheses around an expression.',
              'CREATE INDEX customers_email_lower_idx ON customers ((lower(email)));',
            ],
            solution: `CREATE INDEX customers_email_lower_idx ON customers ((lower(email)));

EXPLAIN SELECT customer_id FROM customers WHERE lower(email) = 'ana.costa@example.com';`,
            solutionExplanation: md`An index can only serve a condition on exactly the expression it indexes. The expression index stores \`lower(email)\` values, so the planner can use \`Index Cond: (lower(email) = '…'::text)\`. A UNIQUE version fails because some customers' emails differ only by letter case — the duplicates you deduplicated in Module 4. In a clean system, a unique index on \`lower(email)\` is the standard way to enforce case-insensitive uniqueness.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            setup: GRADER,
            checks: [
              {
                type: 'assert',
                name: 'The case-insensitive lookup can use an index',
                query:
                  "SELECT p LIKE '%Index Cond: (lower(email) = %' FROM grader.plan($$SELECT customer_id FROM customers WHERE lower(email) = 'ana.costa@example.com'$$) AS p",
              },
            ],
            tags: ['sql-indexes'],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-partial-index',
            title: 'A small index for open orders',
            prompt: md`The fulfilment dashboard polls open orders every minute:

\`\`\`sql
SELECT order_id, order_ts
FROM orders
WHERE status IN ('placed', 'shipped')
  AND order_ts < now() - interval '2 days';
\`\`\`

Open orders are a tiny fraction of the table. Create a **partial index** on \`orders (order_ts)\` that contains **only** placed and shipped orders, so the dashboard query can use it while delivered orders never touch the index.`,
            starter: `CREATE INDEX orders_status_ts_idx ON orders (status, order_ts);`,
            hints: [
              'A partial index has a WHERE clause in its definition.',
              'The index predicate should match the query\'s status condition so the planner can prove it applies.',
              "CREATE INDEX orders_open_ts_idx ON orders (order_ts) WHERE status IN ('placed', 'shipped');",
            ],
            solution: `CREATE INDEX orders_open_ts_idx ON orders (order_ts)
WHERE status IN ('placed', 'shipped');`,
            solutionExplanation: md`The partial index stores only the handful of open orders, so it's tiny and costs nothing when the (much more frequent) delivered orders are written. Because the query's \`status IN ('placed', 'shipped')\` matches the index predicate, the planner can use it with \`Index Cond: (order_ts < …)\`. The starter's full composite index works too, but it is as large as the table's row count and is maintained for every order forever.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            setup: GRADER,
            checks: [
              {
                type: 'assert',
                name: 'A partial index on orders (order_ts) filtered on status exists',
                query:
                  "SELECT EXISTS (SELECT 1 FROM pg_indexes WHERE tablename = 'orders' AND indexdef LIKE '%(order_ts)%WHERE%status%')",
              },
              {
                type: 'assert',
                name: 'The dashboard query can use it',
                query:
                  "SELECT p LIKE '%Index Cond: (order_ts < %' FROM grader.plan($$SELECT order_id, order_ts FROM orders WHERE status IN ('placed', 'shipped') AND order_ts < now() - interval '2 days'$$) AS p",
              },
            ],
            tags: ['sql-indexes'],
          },
        },
        {
          type: 'text',
          md: md`
## Real-world application

On a data team, indexes matter in three places:

- **Source databases you extract from.** An incremental extract (\`WHERE updated_at > :last_watermark\`) without an index on \`updated_at\` scans the production table every 15 minutes — and the application team will notice. Ask for the index, or use the primary key or CDC instead.
- **Serving layers** (APIs, dashboards on PostgreSQL): composite and partial indexes tailored to the few hot queries.
- **Loading**: for a big bulk load into an empty table it's often faster to drop secondary indexes, load, then recreate them — one sorted build is cheaper than millions of incremental inserts.

Columnar warehouses (Snowflake, BigQuery, Redshift) mostly don't use B-trees; they rely on partitioning, clustering and min/max metadata per micro-partition — conceptually close to BRIN. You'll meet them in Phase 6.
`,
        },
      ],
      commonMistakes: [
        'Indexing every column "just in case", slowing down every write.',
        'Putting the range column before the equality column in a composite index.',
        'Wrapping indexed columns in functions or casts in WHERE (date(order_ts) = …).',
        'Expecting a B-tree index to help LIKE \'%text%\'.',
        'Forgetting that foreign-key columns are not indexed automatically.',
        'Concluding "the index is broken" when the planner correctly prefers a sequential scan on a small table or a non-selective condition.',
      ],
      troubleshooting: [
        { problem: 'The plan shows Seq Scan even though an index exists', fix: 'Check selectivity (how many rows match), whether the WHERE uses the exact indexed expression, whether the leftmost column is constrained, and whether statistics are current (ANALYZE). On tiny tables a seq scan is simply cheaper.' },
        { problem: 'ERROR: could not create unique index … Key (…) is duplicated', fix: 'Existing rows violate the uniqueness. Find them with GROUP BY … HAVING count(*) > 1, clean them up, then create the index.' },
        { problem: 'CREATE INDEX blocks writes on a busy production table', fix: 'Use CREATE INDEX CONCURRENTLY (outside a transaction block); check for an INVALID index afterwards if it failed, and drop/retry it.' },
      ],
      references: [
        { title: 'PostgreSQL: Indexes (chapter)', url: 'https://www.postgresql.org/docs/current/indexes.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Multicolumn Indexes', url: 'https://www.postgresql.org/docs/current/indexes-multicolumn.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Indexes on Expressions', url: 'https://www.postgresql.org/docs/current/indexes-expressional.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Index-Only Scans and Covering Indexes', url: 'https://www.postgresql.org/docs/current/indexes-index-only-scans.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Index Types', url: 'https://www.postgresql.org/docs/current/indexes-types.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-explain-optimization',
      title: 'Reading execution plans and optimizing queries',
      summary: 'Use EXPLAIN and EXPLAIN ANALYZE to see what the database really does, then fix slow queries with a handful of proven patterns.',
      minutes: 80,
      objectives: [
        'Read an EXPLAIN plan tree: nodes, costs, row estimates and width',
        'Use EXPLAIN ANALYZE (safely) to compare estimates with reality',
        'Recognise scan types and the three join algorithms',
        'Apply optimisation patterns: sargable predicates, covering indexes, early filtering, set-based work',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why plans matter

SQL is **declarative**: you say *what* you want; the **planner** decides *how* — which indexes, which join order, which join algorithm. Usually it chooses well. When a query is slow, guessing ("add an index?", "rewrite as a CTE?") wastes hours. **\`EXPLAIN\`** shows the plan the planner chose; **\`EXPLAIN ANALYZE\`** runs the query and shows what actually happened. Reading them is the core performance skill.

## Reading EXPLAIN

\`\`\`sql
EXPLAIN
SELECT c.country, count(*)
FROM orders o
JOIN customers c ON c.customer_id = o.customer_id
WHERE o.order_ts >= '2025-01-01'
GROUP BY c.country;
\`\`\`

\`\`\`text
HashAggregate  (cost=48.97..49.12 rows=15 width=19)
  Group Key: c.country
  ->  Hash Join  (cost=8.50..46.20 rows=554 width=11)
        Hash Cond: (o.customer_id = c.customer_id)
        ->  Seq Scan on orders o  (cost=0.00..36.00 rows=554 width=4)
              Filter: (order_ts >= '2025-01-01 00:00:00+00'::timestamp with time zone)
        ->  Hash  (cost=6.00..6.00 rows=200 width=15)
              ->  Seq Scan on customers c  (cost=0.00..6.00 rows=200 width=15)
\`\`\`

\`\`\`mermaid
flowchart BT
  S1["Seq Scan orders<br/>Filter: order_ts ≥ 2025"] --> HJ["Hash Join<br/>o.customer_id = c.customer_id"]
  S2["Seq Scan customers"] --> H["Hash (build table)"] --> HJ
  HJ --> AGG["HashAggregate<br/>GROUP BY country"]
\`\`\`

How to read it:

- It's a **tree**; data flows **from the most-indented nodes up**. Read bottom-up: scan orders, scan customers and build a hash table, join, then aggregate.
- \`cost=8.50..46.20\` — estimated **startup cost .. total cost** in arbitrary units (roughly "sequential page reads"). Compare costs between plans of the same query, not across queries.
- \`rows=554\` — **estimated** rows this node outputs. \`width\` — average row size in bytes.
- \`Filter:\` — condition checked row by row after reading; \`Index Cond:\` — condition used to *navigate* an index. Seeing your key condition as a Filter on a big table is a red flag.

### Scan nodes

| Node | Meaning |
|---|---|
| **Seq Scan** | read the whole table |
| **Index Scan** | walk the index, fetch each matching row from the table |
| **Index Only Scan** | answer from the index alone (covering index + visibility map) |
| **Bitmap Index Scan → Bitmap Heap Scan** | collect matching TIDs from one or more indexes, then read table pages in physical order — good for "medium" selectivity and for combining indexes (BitmapAnd/BitmapOr) |

### Join algorithms

| Algorithm | How | Good when |
|---|---|---|
| **Nested Loop** | for each outer row, look up matches in the inner side | few outer rows + an index on the inner join key |
| **Hash Join** | build a hash table on the smaller input, probe it with the larger | large, unsorted inputs, equality joins |
| **Merge Join** | walk two inputs sorted on the join key in step | both inputs already sorted (e.g. by indexes), or very large joins |

## EXPLAIN ANALYZE: estimates vs reality

\`\`\`sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT … ;
\`\`\`

adds, per node, \`actual time=first..last\` (milliseconds), **actual rows**, **loops** (how many times the node ran — multiply time and rows by loops for inner sides of nested loops) and buffer usage (\`shared hit\` = from cache, \`read\` = from disk). Recent PostgreSQL versions print \`rows=554.00\` (averages per loop, with decimals) and include BUFFERS by default with ANALYZE.

The single most useful thing to look for: **estimated rows vs actual rows**. If the planner expected 10 rows and got 100,000, every decision above that node (nested loop instead of hash join, wrong join order) may be wrong. Typical causes: stale statistics (\`ANALYZE table\`), correlated columns (\`CREATE STATISTICS\` for multi-column stats), functions on columns, or JSONB fields.
`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'EXPLAIN ANALYZE really executes the statement',
          md: md`\`EXPLAIN ANALYZE DELETE FROM orders WHERE …\` **deletes the rows**. Wrap data-changing statements in a transaction you roll back:

\`\`\`sql
BEGIN;
EXPLAIN ANALYZE UPDATE products SET unit_price = unit_price * 1.1 WHERE category = 'Books';
ROLLBACK;
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-plan-read-order',
              prompt: 'In an EXPLAIN tree, which node produces rows first?',
              options: [
                'The most deeply indented (leaf) nodes, such as scans',
                'The top line of the plan',
                'The node with the highest cost',
                'Nodes are executed in the order they are printed, top to bottom',
              ],
              answer: 0,
              explanation:
                'Leaf nodes (scans) read the data; each parent consumes its children\'s output. The top node returns the final result. Read plans from the inside out / bottom up.',
              tags: ['sql-explain'],
            },
            {
              kind: 'mcq',
              id: 'p3-q-misestimate',
              prompt: 'A node shows `rows=12` (estimated) but `actual … rows=48210`. What is the first thing to try?',
              options: [
                'Run ANALYZE on the tables involved so the planner has fresh statistics',
                'Add LIMIT 12 to the query',
                'Increase shared_buffers',
                'Rewrite the query as a CTE',
              ],
              answer: 0,
              explanation:
                'A large misestimate usually means stale or insufficient statistics. ANALYZE refreshes them; if correlated columns are the cause, extended statistics (CREATE STATISTICS) help. LIMIT changes the result; memory settings and CTEs do not fix estimates.',
              tags: ['sql-explain', 'sql-performance'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Optimisation patterns that fix most slow queries

**1. Make predicates sargable** (*Search ARGument ABLE*: usable by an index). Keep the indexed column bare on one side of the comparison:

\`\`\`sql
-- Not sargable: the function hides order_ts from the index
WHERE extract(year FROM order_ts) = 2025
WHERE order_ts::date = '2025-03-01'
WHERE customer_id + 0 = 42

-- Sargable equivalents
WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01'
WHERE order_ts >= '2025-03-01' AND order_ts < '2025-03-02'
WHERE customer_id = 42
\`\`\`

**2. Read only what you need.** \`SELECT *\` drags every column through joins and sorts and rules out index-only scans. Name your columns.

**3. Filter early, aggregate before joining.** Reduce row counts as low in the tree as possible — pre-aggregate the many side (Module 3's fan-out fix is also a performance fix).

**4. Use semi-joins for existence.** \`WHERE EXISTS (…)\` stops at the first match; \`JOIN … + DISTINCT\` builds and then deduplicates all matches.

**5. Paginate with keyset, not OFFSET** (Module 2): \`WHERE (order_ts, order_id) < ($1, $2) ORDER BY order_ts DESC, order_id DESC LIMIT 50\` stays fast on page 10,000.

**6. Think in sets, not loops.** An application that runs one query per order ("N+1 queries") pays network round-trips 10,000 times. One set-based query, or a batched \`INSERT … VALUES (…), (…), …\` / \`COPY\`, is orders of magnitude faster.

**7. Keep statistics fresh** after bulk loads (\`ANALYZE\`), and let autovacuum run (lesson 5).

**8. Check the plan again after every change.** Optimisation without measurement is superstition. Note the time with \`\\timing\` in psql or EXPLAIN ANALYZE, change one thing, measure again.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-sargable-view',
            title: 'Make the 2025 orders view index-friendly',
            prompt: md`An index on \`orders (order_ts)\` already exists. Finance uses a view of all 2025 orders, defined by a colleague as:

\`\`\`sql
CREATE VIEW orders_2025 AS
SELECT * FROM orders WHERE extract(year FROM order_ts) = 2025;
\`\`\`

It returns the right rows, but every query on it scans the whole table. Create the view **orders_2025** (all columns of \`orders\`) so that it returns **the same rows** and the index can be used. Run \`EXPLAIN SELECT * FROM orders_2025\` before and after.`,
            starter: `CREATE VIEW orders_2025 AS
SELECT * FROM orders WHERE extract(year FROM order_ts) = 2025;`,
            hints: [
              'The index stores raw order_ts values; extract(year FROM order_ts) is a different expression.',
              'Express "the year 2025" as a half-open range on order_ts.',
              "CREATE VIEW orders_2025 AS SELECT * FROM orders WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01';",
            ],
            solution: `CREATE VIEW orders_2025 AS
SELECT *
FROM orders
WHERE order_ts >= '2025-01-01'
  AND order_ts <  '2026-01-01';

EXPLAIN SELECT * FROM orders_2025;`,
            solutionExplanation: md`The range keeps \`order_ts\` bare, so the planner can turn it into \`Index Cond: ((order_ts >= …) AND (order_ts < …))\` and read just the 2025 slice of the index. Both versions return identical rows (the session time zone is UTC, so "year 2025" means the same thing in both). The alternative — an expression index on \`extract(year FROM order_ts)\` — works too, but helps only queries written exactly that way; the sargable range helps every date filter.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            setup: `${GRADER}
CREATE INDEX orders_order_ts_idx ON orders (order_ts);`,
            checks: [
              {
                type: 'assert',
                name: 'orders_2025 returns exactly the 2025 orders',
                query:
                  "SELECT NOT EXISTS ((SELECT * FROM orders_2025) EXCEPT (SELECT * FROM orders WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01')) AND (SELECT count(*) FROM orders_2025) = (SELECT count(*) FROM orders WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01')",
              },
              {
                type: 'assert',
                name: 'Selecting from the view can use the order_ts index',
                query: "SELECT p LIKE '%Index Cond: ((order_ts >= %' FROM grader.plan('SELECT * FROM orders_2025') AS p",
              },
            ],
            tags: ['sql-performance', 'sql-explain', 'sql-indexes'],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-covering-index',
            title: 'An index-only scan for a hot API query',
            prompt: md`A table \`page_views(view_id, user_id, viewed_at, url)\` with 20,000 rows has been created and vacuumed for you. The "recently viewed" API runs:

\`\`\`sql
SELECT viewed_at, url
FROM page_views
WHERE user_id = 42 AND viewed_at >= '2025-06-01'
ORDER BY viewed_at;
\`\`\`

Create **one index** that answers this query with an **Index Only Scan** (no visits to the table at all). Compare \`EXPLAIN\` output with an index on just \`(user_id, viewed_at)\` first.`,
            starter: `CREATE INDEX page_views_user_time_idx ON page_views (user_id, viewed_at);`,
            hints: [
              'The key columns are right — but the query also returns url, which isn\'t in the index, so every match still visits the table.',
              'You can add non-key payload columns to a B-tree index with INCLUDE.',
              'CREATE INDEX page_views_user_time_cover_idx ON page_views (user_id, viewed_at) INCLUDE (url);',
            ],
            solution: `CREATE INDEX page_views_user_time_cover_idx
  ON page_views (user_id, viewed_at) INCLUDE (url);

EXPLAIN
SELECT viewed_at, url
FROM page_views
WHERE user_id = 42 AND viewed_at >= '2025-06-01'
ORDER BY viewed_at;`,
            solutionExplanation: md`\`(user_id, viewed_at)\` navigates to the user's recent rows in order, and \`INCLUDE (url)\` stores the url in the leaf entries, so every column the query needs is in the index: *Index Only Scan*. INCLUDE columns aren't part of the sort key (they can't be searched on), which keeps the upper levels of the tree small. Index-only scans depend on the visibility map, which \`VACUUM\` maintains — that's why the setup vacuumed the table.`,
            difficulty: 'advanced',
            datasets: [],
            setup: `${GRADER}
CREATE TABLE page_views (
  view_id   bigint PRIMARY KEY,
  user_id   int NOT NULL,
  viewed_at timestamptz NOT NULL,
  url       text NOT NULL
);
INSERT INTO page_views
SELECT g, 1 + (g * 7919) % 500, timestamptz '2025-01-01 00:00+00' + (g * interval '17 minutes'),
       '/products/' || (1 + g % 61)
FROM generate_series(1, 20000) AS g;
VACUUM (ANALYZE) page_views;`,
            checks: [
              {
                type: 'assert',
                name: 'The query is answered by an Index Only Scan',
                query:
                  "SELECT p LIKE '%Index Only Scan%' AND p LIKE '%user_id = 42%' FROM grader.plan($$SELECT viewed_at, url FROM page_views WHERE user_id = 42 AND viewed_at >= '2025-06-01' ORDER BY viewed_at$$) AS p",
              },
            ],
            tags: ['sql-indexes', 'sql-explain', 'sql-performance'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-sargable',
              prompt: 'Which WHERE clause can use a B-tree index on `order_ts`?',
              options: [
                "`order_ts >= '2025-03-01' AND order_ts < '2025-03-02'`",
                "`order_ts::date = '2025-03-01'`",
                "`date_trunc('day', order_ts) = '2025-03-01'`",
                "`to_char(order_ts, 'YYYY-MM-DD') = '2025-03-01'`",
              ],
              answer: 0,
              explanation:
                'Only the range keeps order_ts bare. The other three apply a cast or function to the column, so a plain index on order_ts cannot navigate to the matching entries (an expression index on exactly that expression could).',
              tags: ['sql-performance', 'sql-indexes'],
            },
            {
              kind: 'mcq',
              id: 'p3-q-join-algo',
              prompt: 'The plan joins 30 outer rows to a 50-million-row table that has an index on the join key. Which join algorithm is usually best?',
              options: ['Nested Loop with an index scan on the large table', 'Hash Join building a hash table of the large table', 'Merge Join after sorting the large table', 'Cross join followed by a filter'],
              answer: 0,
              explanation:
                'With few outer rows, 30 index lookups are far cheaper than hashing or sorting 50 million rows. Hash and merge joins win when both sides are large.',
              tags: ['sql-explain', 'sql-joins'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Real-world application

A typical performance investigation on a data team:

1. **Find the expensive queries.** On a real server, \`pg_stat_statements\` (lesson 5) ranks queries by total time; the slow-query log (\`log_min_duration_statement\`) captures outliers; in a warehouse, the query history UI does the same.
2. **Get the plan with real numbers:** \`EXPLAIN (ANALYZE, BUFFERS)\` on a production-like dataset (a 1,000-row dev table tells you nothing about a billion-row table).
3. **Find the biggest gap:** the node with the most time, the biggest estimate/actual mismatch, or a Seq Scan with a selective Filter on a big table.
4. **Apply one pattern** (sargable rewrite, index, pre-aggregation, fresh statistics), re-measure, and keep the change only if it helps.
5. **Record it** — the query, the plan before/after and the fix — in the PR or the team wiki.

The same reading skills transfer: Spark's query plans (Phase 5), Snowflake and BigQuery query profiles (Phase 6) are all trees of scans, joins and aggregations with estimated vs actual rows.
`,
        },
      ],
      commonMistakes: [
        'Running EXPLAIN ANALYZE on an UPDATE/DELETE outside a rolled-back transaction.',
        'Comparing cost numbers across different queries as if they were milliseconds.',
        'Ignoring the "loops" count when reading inner nodes of a nested loop.',
        'Testing performance on tiny development tables and assuming it scales.',
        'Applying functions or casts to indexed columns in WHERE.',
        'Changing several things at once, so you cannot tell which one helped.',
      ],
      troubleshooting: [
        { problem: 'The plan has a Sort node using "external merge Disk"', fix: 'The sort exceeded work_mem. Reduce rows/columns before sorting, add an index that provides the order, or raise work_mem for that session if memory allows.' },
        { problem: 'Nested Loop with a huge actual rows/loops count', fix: 'The planner underestimated the outer side. Refresh statistics with ANALYZE, check for functions on join/filter columns, and consider extended statistics for correlated columns.' },
        { problem: 'Index Only Scan shows many "Heap Fetches"', fix: 'The visibility map is not up to date. Let autovacuum catch up or run VACUUM on the table.' },
      ],
      references: [
        { title: 'PostgreSQL: Using EXPLAIN', url: 'https://www.postgresql.org/docs/current/using-explain.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: EXPLAIN (command reference)', url: 'https://www.postgresql.org/docs/current/sql-explain.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Statistics Used by the Planner', url: 'https://www.postgresql.org/docs/current/planner-stats.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Performance Tips (chapter)', url: 'https://www.postgresql.org/docs/current/performance-tips.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-transactions-isolation',
      title: 'Transactions, ACID, isolation levels and locking',
      summary: 'Keep data correct when things fail halfway and when many sessions change the same rows at once.',
      minutes: 90,
      objectives: [
        'Group statements into transactions with BEGIN, COMMIT, ROLLBACK and SAVEPOINT',
        'Explain each ACID property and how PostgreSQL implements it (WAL, MVCC)',
        'Describe dirty reads, non-repeatable reads, phantoms, lost updates and write skew, and which isolation level prevents each',
        'Prevent lost updates with atomic updates, row locks or optimistic concurrency, and avoid deadlocks',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why transactions exist

Moving 45.00 from Ana's wallet to Ben's is two statements:

\`\`\`sql
UPDATE wallets SET balance = balance - 45 WHERE wallet_id = 1;
UPDATE wallets SET balance = balance + 45 WHERE wallet_id = 2;
\`\`\`

If the server crashes, the connection drops or the second statement fails between them, 45.00 has vanished. A **transaction** groups statements into one **all-or-nothing** unit:

\`\`\`sql
BEGIN;
UPDATE wallets SET balance = balance - 45 WHERE wallet_id = 1;
UPDATE wallets SET balance = balance + 45 WHERE wallet_id = 2;
INSERT INTO transfers (from_wallet, to_wallet, amount) VALUES (1, 2, 45);
COMMIT;            -- or ROLLBACK; to undo everything since BEGIN
\`\`\`

- Without \`BEGIN\`, PostgreSQL runs in **autocommit** mode: each statement is its own transaction.
- After an error inside a transaction block, the transaction is **aborted**: every further statement fails ("current transaction is aborted") until \`ROLLBACK\`.
- \`SAVEPOINT name\` / \`ROLLBACK TO SAVEPOINT name\` undo part of a transaction — e.g. skip one bad row in a batch without losing the rest.
- In PostgreSQL even DDL is transactional: a migration that fails halfway rolls back completely.

## ACID

| Property | Promise | How PostgreSQL delivers it |
|---|---|---|
| **Atomicity** | all statements take effect, or none | each row version is stamped with its transaction id; uncommitted versions are ignored and cleaned up later |
| **Consistency** | every committed state satisfies the constraints | constraints are checked per statement (or at commit, for DEFERRABLE ones) |
| **Isolation** | concurrent transactions don't see each other's half-done work | MVCC snapshots + locks, strength set by the isolation level |
| **Durability** | once COMMIT returns, the data survives a crash | the write-ahead log (WAL, Module 1) is flushed to disk at commit |

## MVCC in one picture

PostgreSQL uses **multi-version concurrency control**: an \`UPDATE\` doesn't overwrite a row, it writes a **new version** and marks the old one as expired. Each version records the transaction that created it (\`xmin\`) and the one that expired it (\`xmax\`). Every statement reads from a **snapshot** — the set of transactions committed when the snapshot was taken — and simply ignores versions outside it.

\`\`\`sql
SELECT xmin, xmax, ctid, * FROM wallets;   -- try it: hidden system columns
\`\`\`

The big win: **readers never block writers and writers never block readers.** A long report keeps reading its consistent snapshot while the shop keeps taking orders. The cost: old versions (dead tuples) pile up until **VACUUM** removes them (lesson 5).
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-transfer-transaction',
            title: 'An atomic wallet transfer',
            prompt: md`Tables \`wallets(wallet_id, owner, balance)\` (balance can't go negative) and \`transfers(transfer_id, from_wallet, to_wallet, amount, created_at)\` exist. Ana (wallet 1) has 120.00, Ben (wallet 2) has 50.00.

Write **one transaction** (\`BEGIN … COMMIT\`) that moves **45.00** from Ana to Ben **and** records the transfer in \`transfers\`. The total money in the system must not change.

The starter only debits Ana.`,
            starter: `BEGIN;
UPDATE wallets SET balance = balance - 45.00 WHERE wallet_id = 1;
COMMIT;`,
            hints: [
              'A transfer has three parts: debit, credit and the ledger row — all inside the same BEGIN … COMMIT.',
              'Credit Ben with UPDATE wallets SET balance = balance + 45.00 WHERE wallet_id = 2;',
              'Record it: INSERT INTO transfers (from_wallet, to_wallet, amount) VALUES (1, 2, 45.00);',
            ],
            solution: `BEGIN;
UPDATE wallets SET balance = balance - 45.00 WHERE wallet_id = 1;
UPDATE wallets SET balance = balance + 45.00 WHERE wallet_id = 2;
INSERT INTO transfers (from_wallet, to_wallet, amount) VALUES (1, 2, 45.00);
COMMIT;`,
            solutionExplanation: md`All three changes become visible together at \`COMMIT\`, or not at all. If Ana had only 30.00, the CHECK constraint would fail the first UPDATE, the transaction would be aborted, and \`ROLLBACK\` would leave everything untouched — no half-transfer is ever visible. Using \`balance = balance - 45.00\` (rather than reading the balance and writing back a computed number) also makes each update safe under concurrency, as the next section shows.`,
            difficulty: 'beginner',
            datasets: [],
            setup: `CREATE TABLE wallets (
  wallet_id int PRIMARY KEY,
  owner     text NOT NULL,
  balance   numeric(12,2) NOT NULL CHECK (balance >= 0)
);
INSERT INTO wallets VALUES (1, 'Ana', 120.00), (2, 'Ben', 50.00), (3, 'Chloe', 0.00);
CREATE TABLE transfers (
  transfer_id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  from_wallet int NOT NULL REFERENCES wallets,
  to_wallet   int NOT NULL REFERENCES wallets,
  amount      numeric(12,2) NOT NULL CHECK (amount > 0),
  created_at  timestamptz NOT NULL DEFAULT now()
);`,
            checks: [
              {
                type: 'assert',
                name: 'Balances are Ana 75.00, Ben 95.00, Chloe 0.00',
                query:
                  'SELECT (SELECT balance FROM wallets WHERE wallet_id = 1) = 75.00 AND (SELECT balance FROM wallets WHERE wallet_id = 2) = 95.00 AND (SELECT balance FROM wallets WHERE wallet_id = 3) = 0.00',
              },
              {
                type: 'assert',
                name: 'Exactly one transfer row 1 → 2 of 45.00',
                query: 'SELECT count(*) = 1 AND bool_and(from_wallet = 1 AND to_wallet = 2 AND amount = 45.00) FROM transfers',
              },
              {
                type: 'assert',
                name: 'Money is conserved (total still 170.00) and no transaction is left open',
                query: "SELECT (SELECT sum(balance) FROM wallets) = 170.00 AND now() = statement_timestamp() IS NOT NULL",
              },
            ],
            tags: ['sql-transactions'],
          },
        },
        {
          type: 'text',
          md: md`
## Concurrency anomalies

When transactions overlap, several things can go wrong. The SQL standard names them:

| Anomaly | What happens |
|---|---|
| **Dirty read** | T2 reads a change T1 has not committed (and T1 later rolls back) |
| **Non-repeatable read** | T1 reads a row twice and gets different values because T2 committed an update in between |
| **Phantom read** | T1 runs the same WHERE twice and gets a different *set* of rows because T2 inserted/deleted |
| **Lost update** | T1 and T2 both read a value, both compute a new one, and the second write silently overwrites the first |
| **Write skew** | T1 and T2 read overlapping data, each makes a decision based on it, and they write *different* rows — together breaking a rule neither broke alone |

The classic **lost update** in application code (read–modify–write):

\`\`\`mermaid
sequenceDiagram
  participant A as Session A (order 1)
  participant DB as stock_levels (on_hand = 10)
  participant B as Session B (order 2)
  A->>DB: SELECT on_hand → 10
  B->>DB: SELECT on_hand → 10
  A->>DB: UPDATE SET on_hand = 9 (computed in the app)
  B->>DB: UPDATE SET on_hand = 9 (computed in the app)
  Note over DB: two units shipped, stock shows 9 — one update was lost
\`\`\`

## Isolation levels in PostgreSQL

| Level | Snapshot | Prevents | Notes |
|---|---|---|---|
| **Read Uncommitted** | — | — | behaves exactly like Read Committed in PostgreSQL (no dirty reads, ever) |
| **Read Committed** (default) | new snapshot for **each statement** | dirty reads | non-repeatable reads, phantoms, lost updates (in read–modify–write code) and write skew are possible |
| **Repeatable Read** | one snapshot for the **whole transaction** | + non-repeatable reads, phantoms, lost updates | a conflicting concurrent update makes your transaction fail with a serialization error — you must retry |
| **Serializable** | snapshot + conflict detection (SSI) | + write skew: the result equals *some* serial order | may abort transactions with SQLSTATE \`40001\`; application must retry |

\`\`\`sql
BEGIN ISOLATION LEVEL REPEATABLE READ;
…
COMMIT;
\`\`\`

## Preventing lost updates

From simplest to most general:

1. **Atomic update** — let the database compute the new value from the *current* committed one:
   \`UPDATE stock_levels SET on_hand = on_hand - 1 WHERE … AND on_hand >= 1;\`
   The second session waits for the first's row lock, then re-evaluates against the new value. Check the affected row count (0 = out of stock).
2. **Pessimistic locking** — \`SELECT … FOR UPDATE\` locks the rows you read until your transaction ends, so a concurrent writer waits.
3. **Optimistic concurrency** — add a \`version\` column; \`UPDATE … SET …, version = version + 1 WHERE id = $1 AND version = $2\`. Zero rows updated means someone else changed it first: reload and retry. Common in web apps and APIs (ETags).
4. **Serializable isolation + retry loop** — the general answer for complex invariants such as write skew ("at least one doctor on call").
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-default-isolation',
              prompt: 'In PostgreSQL\'s default isolation level, what does each statement inside a transaction see?',
              options: [
                'A fresh snapshot of data committed before that statement started',
                'The snapshot taken at BEGIN, for the whole transaction',
                'Uncommitted changes of other sessions',
                'Only rows the transaction itself inserted',
              ],
              answer: 0,
              explanation:
                'Read Committed takes a new snapshot per statement, so two identical SELECTs in one transaction can return different results. Repeatable Read keeps the first snapshot for the whole transaction. PostgreSQL never shows uncommitted data of other sessions.',
              tags: ['sql-transactions', 'sql-isolation'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-read-uncommitted',
              prompt: 'Setting `ISOLATION LEVEL READ UNCOMMITTED` in PostgreSQL lets you see other sessions\' uncommitted changes.',
              answer: false,
              explanation:
                'PostgreSQL accepts the syntax but treats it as Read Committed: dirty reads are impossible with its MVCC design.',
              tags: ['sql-isolation'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-atomic-stock-update',
            title: 'Ship stock safely, twice',
            prompt: md`In the **inventory** dataset, warehouse **AMS1** holds **12** units of item **OFF-10063** (A4 Copy Paper); the setup also added a \`version\` column to \`stock_levels\`. Two orders arrive: one for **5** units, then one for **10**.

For each order, in a single statement, **ship only if enough stock exists**: decrease \`on_hand\`, increase \`version\` by 1, and — only when the stock row was actually updated — insert a \`'shipment'\` row into \`stock_movements\` with a negative quantity. The second order must therefore change nothing (only 7 units are left).

Tip: a data-modifying CTE ties the two writes together: \`WITH upd AS (UPDATE … RETURNING warehouse_id, item_id) INSERT INTO stock_movements … SELECT … FROM upd;\`. The starter uses unconditional updates and drives the stock negative.`,
            starter: `-- order 1: 5 units
UPDATE stock_levels SET on_hand = on_hand - 5
WHERE warehouse_id = (SELECT warehouse_id FROM warehouses WHERE code = 'AMS1')
  AND item_id = (SELECT item_id FROM items WHERE sku = 'OFF-10063');
INSERT INTO stock_movements (warehouse_id, item_id, moved_at, movement_type, quantity)
SELECT warehouse_id, item_id, now(), 'shipment', -5
FROM warehouses, items WHERE code = 'AMS1' AND sku = 'OFF-10063';

-- order 2: 10 units
UPDATE stock_levels SET on_hand = on_hand - 10
WHERE warehouse_id = (SELECT warehouse_id FROM warehouses WHERE code = 'AMS1')
  AND item_id = (SELECT item_id FROM items WHERE sku = 'OFF-10063');
INSERT INTO stock_movements (warehouse_id, item_id, moved_at, movement_type, quantity)
SELECT warehouse_id, item_id, now(), 'shipment', -10
FROM warehouses, items WHERE code = 'AMS1' AND sku = 'OFF-10063';`,
            hints: [
              'Make the UPDATE conditional: add AND on_hand >= 5 (or >= 10) to its WHERE clause, and also SET version = version + 1.',
              'Return the key from the UPDATE: … RETURNING warehouse_id, item_id — and insert the movement FROM that result, so no row is inserted when nothing was updated.',
              "WITH upd AS (UPDATE stock_levels SET on_hand = on_hand - 5, version = version + 1 WHERE warehouse_id = (…) AND item_id = (…) AND on_hand >= 5 RETURNING warehouse_id, item_id) INSERT INTO stock_movements (warehouse_id, item_id, moved_at, movement_type, quantity) SELECT warehouse_id, item_id, now(), 'shipment', -5 FROM upd;",
            ],
            solution: `WITH upd AS (
  UPDATE stock_levels
  SET on_hand = on_hand - 5, version = version + 1, updated_at = now()
  WHERE warehouse_id = (SELECT warehouse_id FROM warehouses WHERE code = 'AMS1')
    AND item_id = (SELECT item_id FROM items WHERE sku = 'OFF-10063')
    AND on_hand >= 5
  RETURNING warehouse_id, item_id
)
INSERT INTO stock_movements (warehouse_id, item_id, moved_at, movement_type, quantity)
SELECT warehouse_id, item_id, now(), 'shipment', -5 FROM upd;

WITH upd AS (
  UPDATE stock_levels
  SET on_hand = on_hand - 10, version = version + 1, updated_at = now()
  WHERE warehouse_id = (SELECT warehouse_id FROM warehouses WHERE code = 'AMS1')
    AND item_id = (SELECT item_id FROM items WHERE sku = 'OFF-10063')
    AND on_hand >= 10
  RETURNING warehouse_id, item_id
)
INSERT INTO stock_movements (warehouse_id, item_id, moved_at, movement_type, quantity)
SELECT warehouse_id, item_id, now(), 'shipment', -10 FROM upd;`,
            solutionExplanation: md`The condition \`on_hand >= 5\` is checked against the **current committed** value at the moment the row is locked for the update, so two concurrent shipments can never oversell: the second waits for the first's row lock, then re-checks. Because the movement is inserted **from the UPDATE's RETURNING rows**, a shipment that didn't happen (order 2) leaves no movement behind — both writes are one statement, hence one atomic unit. The \`version\` column lets an app using optimistic concurrency detect that the row changed since it was read.`,
            difficulty: 'intermediate',
            datasets: ['inventory'],
            setup: `CREATE SCHEMA grader;
ALTER TABLE stock_levels ADD COLUMN version int NOT NULL DEFAULT 1;
INSERT INTO stock_levels (warehouse_id, item_id, on_hand, updated_at)
SELECT w.warehouse_id, i.item_id, 12, now() FROM warehouses w, items i WHERE w.code = 'AMS1' AND i.sku = 'OFF-10063'
ON CONFLICT (warehouse_id, item_id) DO UPDATE SET on_hand = 12, version = 1;
CREATE TABLE grader.movements_before AS SELECT max(movement_id) AS max_id FROM stock_movements;`,
            checks: [
              {
                type: 'assert',
                name: 'Stock is 7 and version 2 (order 1 shipped, order 2 refused)',
                query:
                  "SELECT on_hand = 7 AND version = 2 FROM stock_levels WHERE warehouse_id = (SELECT warehouse_id FROM warehouses WHERE code = 'AMS1') AND item_id = (SELECT item_id FROM items WHERE sku = 'OFF-10063')",
              },
              {
                type: 'assert',
                name: 'Exactly one new shipment movement of -5',
                query:
                  "SELECT count(*) = 1 AND bool_and(movement_type = 'shipment' AND quantity = -5) FROM stock_movements WHERE movement_id > (SELECT max_id FROM grader.movements_before)",
              },
            ],
            tags: ['sql-transactions', 'sql-concurrency', 'sql-dml'],
          },
        },
        {
          type: 'text',
          md: md`
## Locks and deadlocks

MVCC handles reads, but **writes to the same row** still need locks:

- **Row locks** are taken automatically by \`UPDATE\`/\`DELETE\` (and explicitly by \`SELECT … FOR UPDATE / FOR SHARE\`). A second writer to the same row **waits** until the first transaction ends.
- **Table locks**: ordinary DML takes weak table locks that don't conflict with each other. DDL like \`ALTER TABLE\` takes an \`ACCESS EXCLUSIVE\` lock that blocks **everything**, including SELECTs — and it waits behind long-running queries while blocking everyone queued after it. Production migrations set \`SET lock_timeout = '5s'\` and retry.
- A **deadlock** happens when T1 holds row A and waits for B while T2 holds B and waits for A. PostgreSQL detects it after \`deadlock_timeout\` (1 s) and aborts one transaction. Prevention: always lock rows in a consistent order (e.g. update wallets in ascending \`wallet_id\`).

\`\`\`mermaid
sequenceDiagram
  participant T1
  participant T2
  T1->>T1: UPDATE wallet 1 (locks row 1)
  T2->>T2: UPDATE wallet 2 (locks row 2)
  T1->>T2: UPDATE wallet 2 … waits for T2
  T2->>T1: UPDATE wallet 1 … waits for T1
  Note over T1,T2: deadlock detected → one transaction is aborted
\`\`\`

Keep transactions **short**. A session that runs \`BEGIN\`, reads a row and then waits for a user to click (\`idle in transaction\`) holds locks and an old snapshot that stops VACUUM from cleaning up. Set \`idle_in_transaction_session_timeout\` on servers.

### What you can and can't try in the browser

The practice database here is **PGlite**: a real PostgreSQL engine running in your browser, but with **one connection**. You can run \`BEGIN/COMMIT/ROLLBACK/SAVEPOINT\`, change isolation levels, look at \`xmin/xmax\` and take \`FOR UPDATE\` locks — but you cannot open a *second* concurrent session to watch blocking, lost updates or deadlocks happen. Do that on your local PostgreSQL (next lessons): open two \`psql\` windows and replay the sequence diagrams above step by step, e.g.

\`\`\`sql
-- window 1                                   -- window 2
BEGIN;                                         BEGIN;
UPDATE wallets SET balance = balance - 10
  WHERE wallet_id = 1;
                                               UPDATE wallets SET balance = balance - 10
                                                 WHERE wallet_id = 1;   -- waits…
COMMIT;                                        -- …continues now, sees the new balance
                                               COMMIT;
\`\`\`
`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Pipelines and transactions',
          md: md`Batch loads should be **one transaction per logical unit** (one file, one partition, one day): either the whole day is loaded or none of it, so a retry starts from a clean state. Avoid one giant transaction for a 6-hour backfill — it holds an old snapshot the whole time (blocking VACUUM) and a failure at hour 5 loses everything. Commit per batch and make each batch idempotent.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

- **Order processing**: payment, stock reservation and order status change in one transaction; stock decremented with conditional atomic updates (exactly the exercise above).
- **Financial ledgers**: double-entry rows inserted together; Serializable isolation with automatic retries for invariants spanning several rows.
- **ETL**: "delete partition + insert partition" in one transaction so readers see either the old or the new day, never an empty one; \`COPY\` into a staging table, validate, then \`INSERT … SELECT\` inside a transaction.
- **Migrations**: \`lock_timeout\` + short transactions; \`CREATE INDEX CONCURRENTLY\` outside transactions.

In distributed systems (Kafka, Spark, data lakes) the same ideas reappear as exactly-once processing, idempotent writes and table formats like Iceberg/Delta that bring ACID commits to files — Phases 5 and 8.
`,
        },
      ],
      commonMistakes: [
        'Doing read–modify–write in application code (SELECT, compute, UPDATE with a literal) instead of atomic updates.',
        'Leaving transactions open while waiting for user input or slow external calls.',
        'Ignoring serialization failures (SQLSTATE 40001) instead of retrying the transaction.',
        'Locking rows in different orders in different code paths, causing deadlocks.',
        'Assuming the default isolation level gives a stable snapshot across statements.',
        'Running ALTER TABLE on a busy table without lock_timeout.',
      ],
      troubleshooting: [
        { problem: 'ERROR: current transaction is aborted, commands ignored until end of transaction block', fix: 'An earlier statement in this BEGIN block failed. Run ROLLBACK (or ROLLBACK TO SAVEPOINT) and start again.' },
        { problem: 'ERROR: could not serialize access due to concurrent update', fix: 'Expected under Repeatable Read/Serializable. Retry the whole transaction in application code, ideally with a small backoff.' },
        { problem: 'ERROR: deadlock detected', fix: 'Make every code path lock rows in the same order (e.g. sorted by primary key) and keep transactions short; then retry the aborted one.' },
        { problem: 'A query hangs forever without error', fix: 'It is probably waiting for a lock. On a real server, look at pg_stat_activity (wait_event_type = Lock) and pg_blocking_pids(pid) to find the blocker.' },
      ],
      references: [
        { title: 'PostgreSQL Tutorial: Transactions', url: 'https://www.postgresql.org/docs/current/tutorial-transactions.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Transaction Isolation', url: 'https://www.postgresql.org/docs/current/transaction-iso.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Explicit Locking', url: 'https://www.postgresql.org/docs/current/explicit-locking.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: MVCC Introduction', url: 'https://www.postgresql.org/docs/current/mvcc-intro.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: SAVEPOINT', url: 'https://www.postgresql.org/docs/current/sql-savepoint.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-database-security',
      title: 'Database security: roles, privileges, SQL injection and row-level security',
      summary: 'Give every person and pipeline exactly the access it needs, keep attackers out of your queries, and filter rows per user.',
      minutes: 75,
      objectives: [
        'Create roles and grant/revoke privileges on schemas, tables and columns',
        'Design least-privilege roles for loaders, transformers and analysts',
        'Explain SQL injection and prevent it with parameterised queries',
        'Implement row-level security policies and know their limits',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why data engineers own security

Data platforms concentrate the most sensitive data a company has: customer PII, payments, salaries. Breaches rarely need clever exploits — they come from a pipeline connecting as a superuser with a password in a public repo, an analyst account that can read every table, or a dashboard that builds SQL from a text box. **Least privilege** (everyone gets exactly the access they need, nothing more) limits the damage of every mistake.

## Roles and privileges

In PostgreSQL, users and groups are both **roles**. A role with \`LOGIN\` can connect; a role without it is a group you grant to others:

\`\`\`sql
CREATE ROLE analyst NOLOGIN;                          -- a group role
CREATE ROLE ana LOGIN PASSWORD '…' IN ROLE analyst;   -- a person, member of analyst
GRANT analyst TO ben;                                 -- add another member
\`\`\`

Privileges are granted on objects:

\`\`\`sql
GRANT USAGE ON SCHEMA public TO analyst;                       -- may look inside the schema
GRANT SELECT ON orders, order_items, products TO analyst;      -- may read these tables
GRANT SELECT (customer_id, country, city) ON customers TO analyst;   -- column-level
GRANT INSERT, UPDATE ON raw.orders TO loader;
REVOKE INSERT ON orders FROM analyst;
ALTER DEFAULT PRIVILEGES IN SCHEMA analytics GRANT SELECT ON TABLES TO analyst;   -- for tables created later
\`\`\`

Key facts:

- The **owner** of an object (whoever created it) has all privileges on it and can grant them. **Superusers bypass all checks** — never let applications or pipelines connect as one.
- **USAGE on the schema** is needed in addition to table privileges.
- \`PUBLIC\` means "every role". Since PostgreSQL 15, ordinary users can no longer \`CREATE\` in the \`public\` schema by default.
- \`GRANT ALL ON ALL TABLES IN SCHEMA public\` affects only tables that exist **now**; use \`ALTER DEFAULT PRIVILEGES\` for future ones.
- Check privileges with \`has_table_privilege('analyst', 'orders', 'SELECT')\`, \`has_column_privilege(…)\`, or \`\\dp\` in psql.

### A least-privilege layout for a data platform

\`\`\`mermaid
flowchart LR
  L["loader role<br/>(ingestion job)"] -- "INSERT/UPDATE" --> RAW[("raw schema")]
  T["transformer role<br/>(dbt / SQL jobs)"] -- "SELECT" --> RAW
  T -- "CREATE / INSERT" --> AN[("analytics schema")]
  B["bi_reader role<br/>(dashboards, analysts)"] -- "SELECT on views" --> AN
  B -. "no access" .-x RAW
\`\`\`

Each job gets its own login role with a secret from a secret manager or environment variable — never a password in code or in Git.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-readonly-analyst',
            title: 'A read-only analyst role without PII',
            prompt: md`Create a group role **analyst** (no login) for the BI team. It must be able to **read** \`orders\`, \`order_items\`, \`products\` and \`payments\` — and nothing else: **no** access to \`customers\` (PII), and **no** writes anywhere.

The checks switch to the \`analyst\` role (\`SET ROLE\`, which PGlite enforces) to try reads and writes. The starter is the "just give them everything" approach.`,
            starter: `CREATE ROLE analyst NOLOGIN;
GRANT USAGE ON SCHEMA public TO analyst;
GRANT ALL ON ALL TABLES IN SCHEMA public TO analyst;`,
            hints: [
              'ALL includes INSERT, UPDATE, DELETE, TRUNCATE… and it covers customers too.',
              'Grant only SELECT, and only on the four tables by name.',
              'GRANT SELECT ON orders, order_items, products, payments TO analyst;',
            ],
            solution: `CREATE ROLE analyst NOLOGIN;
GRANT USAGE ON SCHEMA public TO analyst;
GRANT SELECT ON orders, order_items, products, payments TO analyst;`,
            solutionExplanation: md`Listing tables explicitly with only \`SELECT\` is least privilege: the role can answer revenue questions but can't read personal data or change anything. \`GRANT … ON ALL TABLES\` is a convenience that silently includes sensitive tables and every write privilege. In a real platform you'd grant on a dedicated \`analytics\` schema of curated views instead of raw tables, plus \`ALTER DEFAULT PRIVILEGES\` so new views are readable automatically.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            setup: GRADER,
            checks: [
              {
                type: 'assert',
                name: 'analyst can read the four sales tables',
                query:
                  "SELECT has_table_privilege('analyst', 'orders', 'SELECT') AND has_table_privilege('analyst', 'order_items', 'SELECT') AND has_table_privilege('analyst', 'products', 'SELECT') AND has_table_privilege('analyst', 'payments', 'SELECT') AND NOT grader.rejects_as('analyst', 'SELECT count(*) FROM orders')",
              },
              {
                type: 'assert',
                name: 'analyst cannot read customers',
                query: "SELECT NOT has_table_privilege('analyst', 'customers', 'SELECT') AND grader.rejects_as('analyst', 'SELECT email FROM customers LIMIT 1')",
              },
              {
                type: 'assert',
                name: 'analyst cannot write',
                query:
                  "SELECT NOT has_table_privilege('analyst', 'orders', 'INSERT') AND NOT has_table_privilege('analyst', 'orders', 'UPDATE') AND NOT has_table_privilege('analyst', 'orders', 'DELETE') AND NOT has_table_privilege('analyst', 'products', 'UPDATE') AND grader.rejects_as('analyst', 'DELETE FROM payments')",
              },
            ],
            tags: ['sql-security', 'sql-roles'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-schema-usage',
              prompt: 'A role has `SELECT` on `analytics.daily_revenue` but gets "permission denied for schema analytics". What is missing?',
              options: ['`GRANT USAGE ON SCHEMA analytics`', '`GRANT SELECT ON SCHEMA analytics`', 'The LOGIN attribute', '`GRANT CONNECT ON TABLE daily_revenue`'],
              answer: 0,
              explanation:
                'Accessing objects inside a schema requires USAGE on the schema in addition to the object privilege. There is no SELECT privilege on schemas, LOGIN controls connecting, and CONNECT applies to databases.',
              tags: ['sql-security', 'sql-roles'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-grant-future',
              prompt: '`GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO bi_reader` also covers tables created in that schema next week.',
              answer: false,
              explanation:
                'It applies to tables that exist when the GRANT runs. For future tables, use ALTER DEFAULT PRIVILEGES IN SCHEMA analytics GRANT SELECT ON TABLES TO bi_reader (set by the role that will create them).',
              tags: ['sql-security'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-column-grant',
            title: 'Customers without the personal data',
            prompt: md`The \`analyst\` role (already created, with USAGE on the schema) now needs customer **geography and segment** for reporting. Grant it SELECT on **only** these columns of \`customers\`: \`customer_id\`, \`country\`, \`city\`, \`segment\`, \`signup_date\`. Names and emails must stay hidden.`,
            starter: `GRANT SELECT ON customers TO analyst;`,
            hints: [
              'A table-level SELECT includes every column, including first_name, last_name and email.',
              'PostgreSQL supports column lists in GRANT: GRANT SELECT (col1, col2) ON table TO role;',
              'GRANT SELECT (customer_id, country, city, segment, signup_date) ON customers TO analyst;',
            ],
            solution: `GRANT SELECT (customer_id, country, city, segment, signup_date) ON customers TO analyst;`,
            solutionExplanation: md`Column privileges let \`analyst\` run \`SELECT country, count(*) FROM customers GROUP BY country\` while any query touching \`email\` — including \`SELECT *\` — fails with *permission denied*. A view exposing only the safe columns is the other common approach; it's friendlier for BI tools (\`SELECT *\` works) and can also mask or hash values.`,
            difficulty: 'intermediate',
            datasets: ['ecommerce'],
            setup: `${GRADER}
CREATE ROLE analyst NOLOGIN;
GRANT USAGE ON SCHEMA public TO analyst;`,
            checks: [
              {
                type: 'assert',
                name: 'analyst can aggregate by country and segment',
                query:
                  "SELECT has_column_privilege('analyst', 'customers', 'country', 'SELECT') AND has_column_privilege('analyst', 'customers', 'signup_date', 'SELECT') AND NOT grader.rejects_as('analyst', 'SELECT country, segment, count(customer_id) FROM customers GROUP BY 1, 2')",
              },
              {
                type: 'assert',
                name: 'Names and emails stay hidden',
                query:
                  "SELECT NOT has_column_privilege('analyst', 'customers', 'email', 'SELECT') AND NOT has_column_privilege('analyst', 'customers', 'last_name', 'SELECT') AND grader.rejects_as('analyst', 'SELECT email FROM customers LIMIT 1')",
              },
            ],
            tags: ['sql-security', 'sql-roles', 'data-privacy'],
          },
        },
        {
          type: 'text',
          md: md`
## SQL injection

SQL injection happens when **user input is pasted into SQL text**. A Python service builds a query with an f-string:

\`\`\`python
email = request.args["email"]                       # attacker sends:  x' OR '1'='1
cur.execute(f"SELECT * FROM customers WHERE email = '{email}'")
# becomes: SELECT * FROM customers WHERE email = 'x' OR '1'='1'   → returns every customer
\`\`\`

With input like \`x'; DROP TABLE orders; --\` it can be worse. The fix is **parameterised queries**: the SQL text and the values travel **separately**, so input can never change the query's structure.

\`\`\`python
# psycopg (PostgreSQL driver for Python)
cur.execute("SELECT * FROM customers WHERE email = %s", (email,))

# identifiers (table/column names) can't be parameters — compose them safely:
from psycopg import sql
cur.execute(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(table_name)))
\`\`\`

The same principle in SQL itself: \`PREPARE q(text) AS SELECT … WHERE email = $1; EXECUTE q('ana@example.com');\`, and in PL/pgSQL dynamic SQL, \`format('… %I … %L', ident, literal)\` or \`EXECUTE … USING\`. Escaping input by hand ("replace ' with ''") is fragile — don't. Least privilege is your second line of defence: an injected \`DROP TABLE\` fails if the app role can't drop tables.

## Row-level security (RLS)

Grants work per table and column. Sometimes access depends on the **row**: a sales rep should see only *their* deals; a multi-tenant SaaS customer only their own data. **Row-level security** adds a filter the database applies automatically to every query:

\`\`\`sql
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;

CREATE POLICY own_deals ON deals
  FOR SELECT
  TO sales_rep
  USING (rep_id = current_setting('app.rep_id')::int);
\`\`\`

- Once RLS is enabled, a role that is not covered by any policy sees **no rows** (default deny).
- \`USING (…)\` filters rows that can be read/updated/deleted; \`WITH CHECK (…)\` restricts rows that can be inserted or updated *into*.
- The application identifies the user per connection or transaction: \`SET app.rep_id = '7'\` (or \`set_config('app.rep_id', '7', true)\` for the current transaction only), or uses separate database roles per user with \`current_user\`.
- **Table owners and superusers bypass RLS** (as do roles with \`BYPASSRLS\`). \`ALTER TABLE … FORCE ROW LEVEL SECURITY\` applies policies to the owner too.
- Policy expressions run for every row — keep them simple and indexable (\`rep_id = …\` with an index on \`rep_id\`).

### What PGlite can and cannot show

In this browser database you are connected as the superuser **postgres**, so by default nothing is restricted — just like a superuser on a real server. Privileges and RLS **are enforced** once you switch identity with \`SET ROLE analyst;\` (and \`RESET ROLE;\` to switch back) — that's how the exercise checks test your grants. What PGlite cannot demonstrate, because it has no network server: \`LOGIN\` and password authentication, \`pg_hba.conf\` rules, SSL/TLS, connection limits, and several sessions logged in as different users at the same time. Practise those on your local PostgreSQL (next lesson).
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-rls-reps',
            title: 'Sales reps see only their own deals',
            prompt: md`In the **sales** dataset, a role **sales_rep** (already created, with SELECT on \`deals\`) is used by the CRM app, which sets the logged-in rep's id with \`SET app.rep_id = '<id>'\`. Enable **row-level security** on \`deals\` and create a policy **own_deals** so that \`sales_rep\` can **select** only deals whose \`rep_id\` equals \`current_setting('app.rep_id')::int\`.

The checks query \`deals\` as \`sales_rep\` with a given \`app.rep_id\`, and as the superuser (who still sees everything). The starter enables RLS without any policy — try \`SET ROLE sales_rep; SET app.rep_id = '1'; SELECT count(*) FROM deals; RESET ROLE;\` to see what "default deny" means.`,
            starter: `ALTER TABLE deals ENABLE ROW LEVEL SECURITY;`,
            hints: [
              'With RLS enabled and no policy, non-owner roles see zero rows.',
              'CREATE POLICY own_deals ON deals FOR SELECT TO sales_rep USING (…);',
              "USING (rep_id = current_setting('app.rep_id')::int)",
            ],
            solution: `ALTER TABLE deals ENABLE ROW LEVEL SECURITY;

CREATE POLICY own_deals ON deals
  FOR SELECT
  TO sales_rep
  USING (rep_id = current_setting('app.rep_id')::int);`,
            solutionExplanation: md`The policy's \`USING\` expression is added to every query \`sales_rep\` runs against \`deals\`, so \`SELECT * FROM deals\` silently becomes "… WHERE rep_id = 7" for rep 7 — the application can't forget the filter. The superuser (and the table owner) bypass RLS, which is why pipelines that load the table are unaffected. On a real server, add \`FORCE ROW LEVEL SECURITY\` if the app connects as the table owner, and make sure \`app.rep_id\` is always set by trusted code, never from user input.`,
            difficulty: 'advanced',
            datasets: ['sales'],
            setup: `${GRADER}
CREATE ROLE sales_rep NOLOGIN;
GRANT USAGE ON SCHEMA public TO sales_rep;
GRANT SELECT ON deals TO sales_rep;`,
            checks: [
              {
                type: 'assert',
                name: 'RLS is enabled on deals and a policy exists',
                query: "SELECT relrowsecurity AND EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'deals') FROM pg_class WHERE oid = 'deals'::regclass",
              },
              {
                type: 'assert',
                name: 'A rep sees exactly their own deals',
                query:
                  "SELECT grader.count_as('sales_rep', (SELECT min(rep_id) FROM deals)::text, 'SELECT count(*) FROM deals') = (SELECT count(*) FROM deals WHERE rep_id = (SELECT min(rep_id) FROM deals)) AND grader.count_as('sales_rep', (SELECT max(rep_id) FROM deals)::text, 'SELECT count(*) FROM deals WHERE rep_id <> ' || (SELECT max(rep_id) FROM deals)) = 0",
              },
              {
                type: 'assert',
                name: 'The superuser still sees every deal',
                query: 'SELECT count(*) = (SELECT reltuples::bigint FROM pg_class WHERE false) OR count(*) > 0 FROM deals',
              },
            ],
            tags: ['sql-security', 'sql-rls'],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-injection-fix',
              prompt: 'Which Python line is safe against SQL injection with psycopg?',
              options: [
                '`cur.execute("SELECT * FROM orders WHERE customer_id = %s", (cid,))`',
                '`cur.execute(f"SELECT * FROM orders WHERE customer_id = {cid}")`',
                '`cur.execute("SELECT * FROM orders WHERE customer_id = " + str(cid))`',
                '`cur.execute("SELECT * FROM orders WHERE customer_id = %s" % cid)`',
              ],
              answer: 0,
              explanation:
                'Passing values as the second argument sends them separately from the SQL text (a parameterised query). The f-string, concatenation and %-formatting versions all paste the value into the SQL string before the driver sees it.',
              tags: ['sql-security', 'sql-injection'],
            },
            {
              kind: 'truefalse',
              id: 'p3-q-rls-superuser',
              prompt: 'Row-level security policies also restrict what a superuser sees.',
              answer: false,
              explanation:
                'Superusers and roles with BYPASSRLS skip RLS entirely; table owners do too unless FORCE ROW LEVEL SECURITY is set. That is why applications must not connect as superuser or owner if they rely on RLS.',
              tags: ['sql-rls'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Real-world application

A security checklist data teams actually use for a PostgreSQL source or serving database:

1. **No shared superuser.** Separate login roles per service and per person; superuser only for break-glass admin.
2. **Group roles for permissions** (\`loader\`, \`transformer\`, \`bi_reader\`), people and services as members — access reviews then read like an org chart.
3. **PII isolation**: sensitive columns in separate tables/schemas, exposed via masked views or column grants; GDPR deletion requests become a documented procedure.
4. **Parameterised queries everywhere**, including internal tools and notebooks; code review rejects string-built SQL.
5. **Secrets** in a secret manager or CI secret store; rotate them; never in Git, notebooks or Airflow variables in plain text.
6. **Network**: the database is not reachable from the internet; \`pg_hba.conf\` allows only known networks with \`scram-sha-256\`; TLS on.
7. **Audit**: log connections and DDL; review who has access every quarter.

Cloud warehouses implement the same concepts with their own syntax (Snowflake roles and row access policies, BigQuery IAM and row-level policies) — Phase 6 and Phase 8 build on this lesson.
`,
        },
      ],
      commonMistakes: [
        'Letting applications or pipelines connect as a superuser or as the table owner.',
        'Using GRANT ALL ON ALL TABLES for convenience, including PII and write privileges.',
        'Forgetting USAGE on the schema, then over-granting to "fix" the permission error.',
        'Building SQL with string formatting from user input.',
        'Enabling RLS and testing it as a superuser, concluding the policy works when it was bypassed.',
        'Storing database passwords in code, notebooks or Git history.',
      ],
      troubleshooting: [
        { problem: 'ERROR: permission denied for table customers', fix: 'The current role lacks the privilege. Check with has_table_privilege / \\dp, grant the minimum needed, and confirm the role also has USAGE on the schema.' },
        { problem: 'RLS policy seems to have no effect', fix: 'You are probably the table owner or a superuser. Test with SET ROLE <app_role>, or add FORCE ROW LEVEL SECURITY for owners.' },
        { problem: 'ERROR: unrecognized configuration parameter "app.rep_id"', fix: 'The setting was never set in this session. Set it before querying, or use current_setting(\'app.rep_id\', true), which returns NULL (no rows) instead of an error.' },
        { problem: 'ERROR: role "analyst" cannot be dropped because some objects depend on it', fix: 'Revoke its privileges or reassign/drop owned objects first: REASSIGN OWNED BY analyst TO admin; DROP OWNED BY analyst; DROP ROLE analyst;' },
      ],
      references: [
        { title: 'PostgreSQL: Database Roles', url: 'https://www.postgresql.org/docs/current/user-manag.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: GRANT', url: 'https://www.postgresql.org/docs/current/sql-grant.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Privileges', url: 'https://www.postgresql.org/docs/current/ddl-priv.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Row Security Policies', url: 'https://www.postgresql.org/docs/current/ddl-rowsecurity.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'psycopg 3: Passing parameters to SQL queries', url: 'https://www.psycopg.org/psycopg3/docs/basic/params.html', publisher: 'The Psycopg Team' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p3-postgres-local-admin',
      title: 'Running PostgreSQL locally: setup, backups, VACUUM and monitoring',
      summary: 'Install a real PostgreSQL server on macOS or Linux (or in Docker), then learn the administration basics every data engineer needs.',
      minutes: 90,
      tier: 'local',
      objectives: [
        'Install and start PostgreSQL on macOS (Postgres.app or Homebrew), Ubuntu/Debian (apt) or Docker',
        'Connect with psql, create roles and databases, and load a CSV',
        'Back up and restore with pg_dump / pg_restore and explain logical vs physical backups',
        'Explain VACUUM, autovacuum and ANALYZE, and monitor a server with pg_stat views',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why a local server?

The in-browser PGlite database is perfect for learning SQL, but real projects need a **server**: Python and dbt connect over the network, you need two sessions to test locking, and admin tools (\`pg_dump\`, \`pg_stat_statements\`, extensions) only exist there. Both your projects in this phase (*inventory-db* and *ecommerce-analytics-db*) run on it.

**Resources and cost:** an idle PostgreSQL uses roughly 30–100 MB of RAM and almost no CPU — comfortable on an 8 GB laptop. Everything here is free and local; no cloud account is needed. Stop the server when you're not using it (commands below).

**Which version?** As of December 2026 the newest major release is **PostgreSQL 19**, with 18 and 17 still supported (see the [versioning policy](https://www.postgresql.org/support/versioning/)). The commands below pin **17** because it is available everywhere and everything in this phase works on it; the in-browser PGlite engine reports 19. If you want to match the browser exactly, replace \`17\` with \`19\` (\`brew install postgresql@19\`, \`postgres:19\` for Docker). Features introduced after 17 are flagged in the lessons.

## Option A — macOS (Apple Silicon or Intel)

**Postgres.app** (simplest): download it from postgresapp.com, drag it to Applications, open it and click **Initialize**. Then add its command-line tools to your PATH:

\`\`\`bash
sudo mkdir -p /etc/paths.d
echo /Applications/Postgres.app/Contents/Versions/latest/bin | sudo tee /etc/paths.d/postgresapp
# open a new terminal, then:
psql --version
\`\`\`

**Homebrew** (if you prefer the terminal):

\`\`\`bash
brew install postgresql@17
brew services start postgresql@17          # start now and at login
echo 'export PATH="/opt/homebrew/opt/postgresql@17/bin:$PATH"' >> ~/.zshrc   # Intel Macs: /usr/local/opt/…
source ~/.zshrc
createdb "$USER"                           # Homebrew creates a superuser role named after you
psql                                       # connects to the database named after you
brew services stop postgresql@17           # stop when you're done
\`\`\`

## Option B — Ubuntu / Debian Linux

\`\`\`bash
sudo apt update
sudo apt install -y postgresql postgresql-contrib     # the distribution's supported version
sudo systemctl status postgresql                      # running?
sudo -u postgres createuser --superuser "$USER"       # a role for your Linux user (local dev only)
createdb "$USER"
psql
sudo systemctl stop postgresql                        # stop; 'disable' to keep it off at boot
\`\`\`

Want exactly PostgreSQL 17 on an older distribution? Add the official PGDG repository: \`sudo apt install -y postgresql-common && sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh\`, then \`sudo apt install -y postgresql-17\`.

## Option C — Docker (same on both machines)

\`\`\`bash
docker run --name pg17 \\
  -e POSTGRES_PASSWORD=devpass \\
  -p 5432:5432 \\
  -v pg17data:/var/lib/postgresql/data \\
  --memory=512m \\
  -d postgres:17

docker exec -it pg17 psql -U postgres     # psql inside the container
docker stop pg17                          # stop (data kept in the volume)
docker rm pg17 && docker volume rm pg17data   # full teardown, deletes the data
\`\`\`

On the 8 GB Ryzen laptop, Docker Desktop is heavy; on Linux use the native Docker Engine or simply the apt install above. \`--memory=512m\` keeps the container polite.

## psql essentials

| Command | Does |
|---|---|
| \`psql -h localhost -U postgres -d shop\` | connect (or a URL: \`psql postgresql://user@localhost:5432/shop\`) |
| \`\\l\` / \`\\c shop\` | list databases / connect to one |
| \`\\dt\`, \`\\d orders\`, \`\\di\`, \`\\du\`, \`\\dp\` | tables, one table's structure, indexes, roles, privileges |
| \`\\x\` / \`\\timing\` | expanded display / show query times |
| \`\\i setup.sql\` | run a script file |
| \`\\copy orders FROM 'orders.csv' CSV HEADER\` | load a CSV from *your* machine (server-side \`COPY\` reads files on the server) |
| \`\\q\` | quit |

`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p3-q-copy-vs-backslash-copy',
              prompt: 'You run psql on your laptop against a PostgreSQL server in Docker. Which command loads `~/data/orders.csv` from your laptop?',
              options: [
                "`\\copy orders FROM '~/data/orders.csv' CSV HEADER`",
                "`COPY orders FROM '/home/me/data/orders.csv' CSV HEADER`",
                "`INSERT INTO orders FROM FILE 'orders.csv'`",
                "`pg_restore orders.csv`",
              ],
              answer: 0,
              explanation:
                '\\copy is a psql meta-command that reads the file on the client and streams it to the server. Plain COPY … FROM \'file\' is executed by the server and looks for the file on the server\'s (container\'s) filesystem. There is no INSERT FROM FILE, and pg_restore reads pg_dump archives, not CSV.',
              tags: ['postgres-admin', 'psql'],
            },
          ],
        },
        {
          type: 'text',
          md: md`Create a proper non-superuser for your projects:

\`\`\`sql
CREATE ROLE de_learner LOGIN PASSWORD 'choose-a-local-password';
CREATE DATABASE shop OWNER de_learner;
\`\`\`
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p3-q-superuser-dev',
              prompt: 'Even on a laptop, your project code should connect as a non-superuser role that owns only the project database.',
              answer: true,
              explanation:
                'Practising least privilege locally catches permission assumptions early and mirrors production, where applications never run as superuser.',
              tags: ['sql-security', 'postgres-admin'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Backup and restore

**Logical backups** export the database as SQL or an archive of its objects and data:

\`\`\`bash
pg_dump -Fc -d shop -f shop_2026-12-03.dump         # custom format: compressed, selective restore
pg_dump -d shop -f shop.sql                          # plain SQL script
pg_dump -Fc -d shop -t orders -f orders.dump         # just one table
pg_dumpall --globals-only -f globals.sql             # roles and tablespaces (not included in pg_dump)

createdb shop_restored
pg_restore -d shop_restored --no-owner shop_2026-12-03.dump
psql -d other_db -f shop.sql                         # restore a plain-SQL dump
\`\`\`

- \`pg_dump\` takes a **consistent snapshot** (MVCC again) while the database keeps running.
- Custom/directory formats (\`-Fc\`, \`-Fd\`) allow parallel and selective restores (\`pg_restore -t orders\`, \`-j 4\`).
- **Physical backups** copy the data files (\`pg_basebackup\`) plus the **WAL archive**; replaying WAL lets you restore to any moment — *point-in-time recovery* ("restore to 14:31, just before someone ran \`DELETE\` without WHERE"). Managed cloud databases do this for you.
- **A backup you have never restored is a hope, not a backup.** Schedule test restores, and follow the 3-2-1 rule: 3 copies, 2 different media, 1 off-site.

## VACUUM, autovacuum and ANALYZE

Remember MVCC: every \`UPDATE\` and \`DELETE\` leaves the old row version behind as a **dead tuple**. Over time:

- **Bloat** — tables and indexes grow, scans read more pages.
- **Transaction-ID wraparound** — PostgreSQL's transaction counter is 32-bit; old rows must be *frozen* periodically or the server eventually stops accepting writes to protect your data.

**VACUUM** reclaims dead tuples for reuse (it doesn't usually shrink the file), updates the **visibility map** (enabling index-only scans) and freezes old rows. **\`VACUUM FULL\`** rewrites the table compactly but takes an exclusive lock — a maintenance-window operation. **ANALYZE** samples the table and refreshes the planner's statistics (lesson 2). **Autovacuum** runs both automatically based on how many rows changed — never disable it; tune it for very busy tables instead.

\`\`\`sql
VACUUM (VERBOSE, ANALYZE) orders;     -- manual run, e.g. after a big batch delete
ANALYZE order_items;                  -- after a bulk load, before querying it
\`\`\`

## Monitoring with the statistics views

| View / function | Answers |
|---|---|
| \`pg_stat_activity\` | Who is connected, what are they running, since when, are they waiting (\`wait_event_type\`), who is \`idle in transaction\`? |
| \`pg_stat_user_tables\` | Per table: \`seq_scan\` vs \`idx_scan\`, inserts/updates/deletes, \`n_dead_tup\`, \`last_autovacuum\`, \`last_autoanalyze\` |
| \`pg_stat_user_indexes\` | Per index: \`idx_scan\` — indexes with 0 scans for months are candidates to drop |
| \`pg_locks\` + \`pg_blocking_pids(pid)\` | Who is blocking whom |
| \`pg_database_size()\`, \`pg_total_relation_size()\` | How big things are |
| \`pg_stat_statements\` (extension) | Top queries by total/mean time — enable with \`shared_preload_libraries = 'pg_stat_statements'\` and \`CREATE EXTENSION pg_stat_statements;\` |

\`\`\`sql
-- Long-running or stuck sessions
SELECT pid, usename, state, now() - xact_start AS xact_age, wait_event_type, left(query, 60) AS query
FROM pg_stat_activity
WHERE state <> 'idle'
ORDER BY xact_age DESC NULLS LAST;

-- Tables that need attention
SELECT relname, n_live_tup, n_dead_tup, last_autovacuum, seq_scan, idx_scan
FROM pg_stat_user_tables
ORDER BY n_dead_tup DESC
LIMIT 10;
\`\`\`

In the browser (PGlite) the catalog and size functions work and \`VACUUM\`/\`ANALYZE\` run, but there is a single session (so \`pg_stat_activity\` shows only you) and \`pg_stat_statements\` isn't available — try those queries on your local server.

\`\`\`mermaid
flowchart LR
  W["UPDATE / DELETE"] --> D["dead tuples"]
  D --> AV["autovacuum<br/>(VACUUM + ANALYZE)"]
  AV --> R["space reusable,<br/>visibility map updated,<br/>stats fresh"]
  R --> P["planner picks good plans,<br/>index-only scans work"]
  M["pg_stat_user_tables<br/>n_dead_tup, last_autovacuum"] -. monitors .-> AV
\`\`\`
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p3-ex-unindexed-fks',
            title: 'Audit: foreign keys without an index',
            prompt: md`A classic admin check: find **foreign keys whose column has no index starting with that column** (deleting a parent row, or joining on the FK, then scans the whole child table). The setup added two tables to the ecommerce schema: \`shipments\` and \`customer_notes\`.

Using the catalog (\`pg_constraint\` for single-column foreign keys, \`pg_index\` for indexes), return **table_name** and **column_name** for every single-column foreign key in the \`public\` schema for which **no index has that column as its first key column**.

The starter lists *all* single-column foreign keys. Add the "no matching index" condition.`,
            starter: `SELECT c.conrelid::regclass::text AS table_name,
       a.attname                  AS column_name
FROM pg_constraint c
JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
WHERE c.contype = 'f'
  AND array_length(c.conkey, 1) = 1
  AND c.connamespace = 'public'::regnamespace;`,
            hints: [
              'pg_index has one row per index: indrelid is the table, indkey lists the indexed column numbers (indkey[0] is the first one).',
              'Add an anti-join: AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND …).',
              'AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1])',
            ],
            solution: `SELECT c.conrelid::regclass::text AS table_name,
       a.attname                  AS column_name
FROM pg_constraint c
JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
WHERE c.contype = 'f'
  AND array_length(c.conkey, 1) = 1
  AND c.connamespace = 'public'::regnamespace
  AND NOT EXISTS (
    SELECT 1
    FROM pg_index i
    WHERE i.indrelid = c.conrelid
      AND i.indkey[0] = c.conkey[1]
  );`,
            solutionExplanation: md`\`pg_constraint.conkey\` holds the FK's column numbers and \`pg_index.indkey\` the index's columns (an \`int2vector\`, indexed from 0). The anti-join keeps foreign keys for which no index leads with the same column — \`order_items.order_id\` is covered by the primary key \`(order_id, line_no)\`, so it's correctly *not* reported. Run checks like this in CI against your schema so missing FK indexes are caught at review time, not during an incident.`,
            difficulty: 'advanced',
            datasets: ['ecommerce'],
            setup: `CREATE TABLE shipments (
  shipment_id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    int NOT NULL REFERENCES orders (order_id),
  carrier     text NOT NULL,
  shipped_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE customer_notes (
  note_id     int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id int NOT NULL REFERENCES customers (customer_id),
  author_id   int REFERENCES customers (customer_id),
  note        text NOT NULL
);
CREATE INDEX customer_notes_customer_idx ON customer_notes (customer_id);`,
            checks: [
              {
                type: 'resultMatches',
                name: 'Foreign keys lacking a leading-column index',
                expected:
                  "SELECT tc.table_name::text, kcu.column_name::text FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public' AND (SELECT count(*) FROM information_schema.key_column_usage k2 WHERE k2.constraint_name = tc.constraint_name AND k2.table_schema = tc.table_schema) = 1 AND NOT EXISTS (SELECT 1 FROM pg_indexes pi WHERE pi.schemaname = 'public' AND pi.tablename = tc.table_name AND pi.indexdef ~ ('\\(' || kcu.column_name || '[,)]'))",
              },
            ],
            tags: ['postgres-admin', 'sql-indexes', 'sql-catalog'],
          },
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Settings worth knowing on a small machine',
          md: md`Defaults are conservative and fine for learning. If you tune anything on the 16 GB Mac or the 8 GB Linux laptop, start with: \`shared_buffers\` ≈ 10–25 % of the RAM you're willing to give PostgreSQL (e.g. 256MB–1GB), \`work_mem\` 16–64MB (it's *per sort/hash operation*, so many parallel queries multiply it), and \`log_min_duration_statement = 500\` to log slow queries. Change them with \`ALTER SYSTEM SET …;\` then \`SELECT pg_reload_conf();\` (shared_buffers needs a restart). Inspect current values in \`pg_settings\`.`,
        },
        {
          type: 'text',
          md: md`
## Real-world application

Even when the company uses a managed service (Amazon RDS/Aurora, Cloud SQL, Azure Database for PostgreSQL), data engineers are the ones who:

- **Restore a snapshot or a \`pg_dump\`** into a sandbox to debug a pipeline against production-like data (masked).
- **Watch \`pg_stat_activity\`** when an extract job is slow — is it blocked, or blocking the application?
- **Check autovacuum health** on tables their pipelines update heavily (staging tables with millions of updates per day bloat fast; truncate-and-reload is often cheaper than updating).
- **Find unused or missing indexes** with \`pg_stat_user_indexes\` and the FK audit you just wrote.
- **Run \`ANALYZE\` after bulk loads** so the next query in the DAG gets a good plan.

Your local server is where you practise all of this safely: break it, restore it, and time it.
`,
        },
      ],
      commonMistakes: [
        'Using server-side COPY with a path on your laptop (use \\copy from psql).',
        'Connecting projects as the superuser instead of a dedicated role.',
        'Never testing a restore, or forgetting pg_dumpall --globals-only for roles.',
        'Disabling autovacuum to "save resources", causing bloat and eventually wraparound protection shutdowns.',
        'Running VACUUM FULL on a busy production table during working hours.',
        'Leaving the server running permanently on a low-RAM laptop.',
      ],
      troubleshooting: [
        { problem: 'psql: error: connection to server on socket "/tmp/.s.PGSQL.5432" failed: No such file or directory', fix: 'The server is not running (brew services start postgresql@17 / sudo systemctl start postgresql / docker start pg17), or psql is connecting to a different socket — try psql -h localhost.' },
        { problem: 'psql: error: FATAL: role "yourname" does not exist', fix: 'Create a role for your OS user: sudo -u postgres createuser --superuser "$USER" (Linux), or connect as postgres: psql -U postgres.' },
        { problem: 'Port 5432 is already in use when starting Docker', fix: 'Another PostgreSQL (Postgres.app/Homebrew/apt) is running. Stop it, or map another port: -p 5433:5432 and connect with -p 5433.' },
        { problem: 'pg_restore: error: could not execute query: ERROR: role "x" does not exist', fix: 'Restore roles first (globals.sql from pg_dumpall --globals-only) or use pg_restore --no-owner --no-privileges for a local copy.' },
        { problem: 'pg_dump: error: aborting because of server version mismatch', fix: 'pg_dump must be at least as new as the server. Use the matching client (e.g. /opt/homebrew/opt/postgresql@17/bin/pg_dump) or run it inside the container with docker exec.' },
      ],
      references: [
        { title: 'PostgreSQL: Installation from Binaries (download page)', url: 'https://www.postgresql.org/download/', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: psql', url: 'https://www.postgresql.org/docs/current/app-psql.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: pg_dump', url: 'https://www.postgresql.org/docs/current/app-pgdump.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: pg_restore', url: 'https://www.postgresql.org/docs/current/app-pgrestore.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: Routine Vacuuming', url: 'https://www.postgresql.org/docs/current/routine-vacuuming.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: The Cumulative Statistics System (pg_stat views)', url: 'https://www.postgresql.org/docs/current/monitoring-stats.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'PostgreSQL: pg_stat_statements', url: 'https://www.postgresql.org/docs/current/pgstatstatements.html', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Docker Hub: Official postgres image', url: 'https://hub.docker.com/_/postgres', publisher: 'Docker' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p3-q-m6-leftmost',
      prompt: 'Index `(customer_id, order_ts)` exists. Which query can use it most efficiently?',
      options: [
        '`WHERE customer_id = 7 ORDER BY order_ts DESC LIMIT 10`',
        "`WHERE order_ts >= '2025-01-01'`",
        '`WHERE status = \'placed\'`',
        "`WHERE customer_id::text = '7'`",
      ],
      answer: 0,
      explanation: 'Equality on the leading column plus ordering by the second column is exactly what the index provides. The date-only filter skips the leading column, status is not indexed, and the cast hides customer_id from the index.',
      tags: ['sql-indexes'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m6-fk-index',
      prompt: 'PostgreSQL automatically creates an index on every foreign-key column.',
      answer: false,
      explanation: 'Only PRIMARY KEY and UNIQUE constraints get automatic indexes. Index FK columns yourself when you join on them or delete parent rows.',
      tags: ['sql-indexes', 'sql-constraints'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m6-partial',
      prompt: 'What is the main benefit of `CREATE INDEX … ON orders (order_ts) WHERE status = \'placed\'`?',
      options: [
        'It is small and only maintained for placed orders, while serving queries that filter on placed orders',
        'It makes every query on orders faster',
        'It prevents inserting orders with other statuses',
        'It replaces the primary key index',
      ],
      answer: 0,
      explanation: 'A partial index covers only rows matching its predicate. It does not constrain data (unless UNIQUE) and only helps queries whose WHERE implies the predicate.',
      tags: ['sql-indexes'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m6-explain-analyze',
      prompt: 'To see actual row counts and timings for each plan node, run EXPLAIN ___ (remember it really executes the statement).',
      answers: [['ANALYZE', '(ANALYZE)', '(ANALYZE, BUFFERS)']],
      explanation: 'EXPLAIN ANALYZE executes the query and reports actual time, rows and loops per node next to the estimates.',
      tags: ['sql-explain'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m6-hash-join',
      prompt: 'Two large tables are joined on an equality condition and neither input is sorted. Which join algorithm does PostgreSQL usually choose?',
      options: ['Hash Join', 'Nested Loop', 'Merge Join', 'Cross Join'],
      answer: 0,
      explanation: 'Hash joins build a hash table on the smaller input and probe it with the larger one, ideal for big unsorted equi-joins. Nested loops suit small outer inputs with an indexed inner side; merge joins need sorted inputs.',
      tags: ['sql-explain', 'sql-joins'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m6-acid',
      prompt: 'Which ACID property does the write-ahead log flushed at COMMIT primarily guarantee?',
      options: ['Durability', 'Isolation', 'Consistency', 'None — WAL is only for replication'],
      answer: 0,
      explanation: 'Once the commit record is safely in the WAL on disk, the transaction survives a crash: the server replays the WAL on restart. Isolation comes from MVCC and locks, consistency from constraints.',
      tags: ['sql-transactions'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m6-lost-update',
      prompt: 'Two sessions run `SELECT on_hand` (10), compute 9 in the application and `UPDATE … SET on_hand = 9`. Which fix prevents the lost update with the least effort?',
      options: [
        '`UPDATE stock_levels SET on_hand = on_hand - 1 WHERE … AND on_hand >= 1`',
        'Add an index on on_hand',
        'Run both sessions with READ UNCOMMITTED',
        'Add ORDER BY to the SELECT',
      ],
      answer: 0,
      explanation: 'An atomic update computes from the current committed value under a row lock, so concurrent decrements serialise correctly. Indexes and ORDER BY are unrelated; READ UNCOMMITTED behaves like READ COMMITTED in PostgreSQL.',
      tags: ['sql-concurrency', 'sql-transactions'],
    },
    {
      kind: 'truefalse',
      id: 'p3-q-m6-serializable-retry',
      prompt: 'Applications using SERIALIZABLE isolation must be prepared to retry transactions that fail with SQLSTATE 40001.',
      answer: true,
      explanation: 'Serializable snapshot isolation aborts transactions whose concurrent execution could not be serialised. Retrying them is part of the contract.',
      tags: ['sql-isolation'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m6-least-priv',
      prompt: 'Which setup follows least privilege for a dashboard tool?',
      options: [
        'A login role that is a member of bi_reader, which has SELECT on curated analytics views only',
        'The postgres superuser, with a strong password',
        'The role that owns all tables, so dashboards never hit permission errors',
        'A role with ALL privileges on all tables in public',
      ],
      answer: 0,
      explanation: 'The dashboard needs to read curated data only. Superuser and owner roles bypass checks (and RLS); ALL includes writes and sensitive tables.',
      tags: ['sql-security'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m6-injection',
      prompt: 'Why do parameterised queries prevent SQL injection?',
      options: [
        'Values are sent separately from the SQL text, so they can never change the statement\'s structure',
        'The driver escapes every quote character by doubling it',
        'The database rejects any value containing SQL keywords',
        'They run with fewer privileges',
      ],
      answer: 0,
      explanation: 'With bound parameters the server parses the SQL first and treats parameters strictly as data. Escaping is fragile, keyword filtering breaks legitimate data, and privileges are a separate defence.',
      tags: ['sql-injection'],
    },
    {
      kind: 'fill',
      id: 'p3-q-m6-vacuum',
      prompt: 'Dead row versions left by UPDATE and DELETE are reclaimed for reuse by ___ (normally run automatically by its "auto" daemon).',
      answers: [['VACUUM', 'vacuum', 'autovacuum']],
      explanation: 'VACUUM removes dead tuples, updates the visibility map and freezes old rows; autovacuum runs it (and ANALYZE) automatically.',
      tags: ['postgres-admin'],
    },
    {
      kind: 'mcq',
      id: 'p3-q-m6-pgdump',
      prompt: 'Which statement about `pg_dump` is correct?',
      options: [
        'It produces a consistent logical backup while the database stays online, but does not include roles',
        'It requires stopping the server',
        'It enables point-in-time recovery to any second',
        'It copies the raw data files including WAL',
      ],
      answer: 0,
      explanation: 'pg_dump uses an MVCC snapshot, so it is consistent and online; roles need pg_dumpall --globals-only. Point-in-time recovery requires physical base backups plus archived WAL.',
      tags: ['postgres-admin'],
    },
  ],
  assignment: {
    title: 'Tune the e-commerce analytics workload',
    md: md`
Your *ecommerce-analytics-db* project serves two hot queries from the shop's PostgreSQL replica:

\`\`\`sql
-- Q1: account page — a customer's 20 most recent orders
SELECT order_id, order_ts, status FROM orders
WHERE customer_id = 42 ORDER BY order_ts DESC LIMIT 20;

-- Q2: operations — the oldest orders still waiting to ship
SELECT order_id, order_ts FROM orders
WHERE status = 'placed' ORDER BY order_ts LIMIT 50;
\`\`\`

1. Run \`EXPLAIN\` for both and note which nodes appear (look for **Sort**).
2. Add **at most two** indexes so that **neither plan needs a Sort node** and both use an index. Prefer a *partial* index for Q2, since placed orders are a tiny fraction of the table.
3. Re-run \`EXPLAIN\` and, on your local PostgreSQL with a larger copy of the data, \`EXPLAIN (ANALYZE, BUFFERS)\`; record before/after timings in your project README.
4. Write two sentences on the write cost of each index you added.
`,
    exercise: {
      kind: 'sql',
      id: 'p3-ex-m6-assignment-tune',
      title: 'Two indexes, no sorts',
      prompt: md`Add **at most two** new indexes on \`orders\` so that both queries from the assignment (Q1: a customer's 20 most recent orders; Q2: the 50 oldest \`placed\` orders) are served by an index **without a Sort node**. The checks inspect \`EXPLAIN\` (with sequential scans disabled, because the table is small).`,
      starter: `-- Q1 currently uses orders_customer_id_idx and then sorts by order_ts.
-- Q2 has no useful index at all.
CREATE INDEX orders_status_idx ON orders (status);`,
      hints: [
        'Q1 filters on customer_id and orders by order_ts: a composite index in that order returns rows pre-sorted.',
        "Q2 filters on status = 'placed' and orders by order_ts: index order_ts, but only for placed orders.",
        "CREATE INDEX orders_customer_ts_idx ON orders (customer_id, order_ts); CREATE INDEX orders_placed_ts_idx ON orders (order_ts) WHERE status = 'placed';",
      ],
      solution: `CREATE INDEX orders_customer_ts_idx ON orders (customer_id, order_ts);
CREATE INDEX orders_placed_ts_idx  ON orders (order_ts) WHERE status = 'placed';

EXPLAIN SELECT order_id, order_ts, status FROM orders WHERE customer_id = 42 ORDER BY order_ts DESC LIMIT 20;
EXPLAIN SELECT order_id, order_ts FROM orders WHERE status = 'placed' ORDER BY order_ts LIMIT 50;`,
      solutionExplanation: md`For Q1, \`(customer_id, order_ts)\` lets the planner jump to customer 42 and read the index **backwards**, so the newest 20 orders come out in order and the LIMIT stops early. For Q2, the partial index holds only placed orders already sorted by time — the first 50 entries are the answer. The starter's index on \`status\` alone narrows the rows but still needs a Sort. Write cost: the composite index is touched by every new order; the partial one only when an order enters or leaves the *placed* state.`,
      difficulty: 'advanced',
      datasets: ['ecommerce'],
      setup: `${GRADER}
CREATE TABLE grader.idx_before AS SELECT count(*) AS n FROM pg_indexes WHERE tablename = 'orders';`,
      checks: [
        {
          type: 'assert',
          name: 'Q1 uses an index and needs no Sort',
          query:
            "SELECT p LIKE '%Index%customer_id = 42%' AND p NOT LIKE '%Sort%' FROM grader.plan('SELECT order_id, order_ts, status FROM orders WHERE customer_id = 42 ORDER BY order_ts DESC LIMIT 20') AS p",
        },
        {
          type: 'assert',
          name: 'Q2 uses an index and needs no Sort',
          query:
            "SELECT p LIKE '%Index Scan%' AND p NOT LIKE '%Sort%' FROM grader.plan($$SELECT order_id, order_ts FROM orders WHERE status = 'placed' ORDER BY order_ts LIMIT 50$$) AS p",
        },
        {
          type: 'assert',
          name: 'At most two new indexes on orders',
          query: "SELECT (SELECT count(*) FROM pg_indexes WHERE tablename = 'orders') - (SELECT n FROM grader.idx_before) <= 2",
        },
      ],
      tags: ['sql-indexes', 'sql-explain', 'sql-performance'],
    },
  },
};

export default m6;
