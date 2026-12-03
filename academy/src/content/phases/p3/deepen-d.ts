import { md } from './md';
import type { Deepening } from './deepen';

export const deepenD: Record<string, Deepening> = {
  /* ------------------------------------------------------------------ */
  'p3-explain-optimization': {
    minutes: 30,
    objectives: ['Explain where row estimates come from and fix bad estimates with ANALYZE and extended statistics', 'Walk through a complete tuning loop: measure, hypothesise, change one thing, re-measure'],
    blocks: [
      {
        type: 'text',
        md: md`
## Where the planner's numbers come from

Every cost in an \`EXPLAIN\` plan is derived from **statistics** the database keeps about each column: the number of rows, the fraction of NULLs, the most common values and their frequencies, and a histogram of the rest. \`ANALYZE\` (run automatically by autovacuum, or by hand after a bulk load) samples the table and refreshes them. You can read them yourself:

\`\`\`sql
SELECT attname, null_frac, n_distinct, most_common_vals, most_common_freqs
FROM pg_stats
WHERE tablename = 'orders' AND attname IN ('status', 'channel');
\`\`\`

For \`WHERE status = 'delivered'\` the planner multiplies the table's row count by the frequency of \`'delivered'\` in the most-common-values list: that is the **estimated rows** you see in the plan. When estimates and actual rows differ by 10× or more, the planner chose its strategy (join order, scan type, join algorithm) on false premises, and *that* is the real reason behind most "mysteriously slow" queries.

### The classic cause: correlated columns

The planner assumes that conditions on different columns are **independent** and multiplies their selectivities. If 20 % of orders are \`'mobile'\` and 5 % are \`'returned'\`, it expects 1 % to be both. But if returns happen almost only on mobile, the truth is 5 %, five times more rows than estimated, and the plan may pick a nested loop that is catastrophic at the real size. The fix is to tell PostgreSQL the columns are related with **extended statistics**:

\`\`\`sql
CREATE STATISTICS orders_channel_status (dependencies, mcv) ON channel, status FROM orders;
ANALYZE orders;   -- statistics are only collected by ANALYZE
\`\`\`

\`dependencies\` captures "channel determines status"-style relationships and \`mcv\` stores the most common *combinations*. Other estimation helpers: raise \`default_statistics_target\` (or per column with \`ALTER TABLE … ALTER COLUMN … SET STATISTICS 500\`) for skewed columns with many distinct values; run \`ANALYZE\` after every large load (a table that grew 50× since the last ANALYZE gets plans designed for its old size).

## A tuning loop you can repeat

Treat optimisation like an experiment, not guesswork:

1. **Find the slow query** with data, not hunches: \`pg_stat_statements\` sorted by total time shows the queries worth fixing (a 2-second query run 10 times a day matters less than a 20 ms query run 5 million times).
2. **Capture the baseline**: \`EXPLAIN (ANALYZE, BUFFERS) …\`, saved with the date. Run it **twice**: the first run may include a cold cache, the second shows steady state.
3. **Read bottom-up** for the node with the largest *actual time × loops*, then check its estimate against actual rows. Also note \`Rows Removed by Filter\` (a huge number means the scan reads a lot to keep little: an index or a more selective predicate is needed) and \`Buffers: shared read\` (disk) versus \`hit\` (cache).
4. **Form one hypothesis**: bad estimate → statistics; scan reads too many rows → index; non-sargable predicate → rewrite; sort spills → \`work_mem\` or an index providing order; join explosion → fix fan-out.
5. **Change exactly one thing**, re-run, compare. If it did not help, undo it: indexes you keep "just in case" cost every write.
6. **Record the result** in the pull request (before/after plan and timings). A data team that does this builds a body of knowledge instead of folklore.

Safety rails: \`EXPLAIN ANALYZE\` **really executes** the query, so wrap data-modifying statements in \`BEGIN; … ROLLBACK;\`. Test on a copy or replica with realistic volume; a plan for 10,000 rows says little about 100 million, because the planner picks different algorithms at different sizes.

### Reading a plan: a mini worked example

\`\`\`text
Hash Join  (cost=… rows=120 …) (actual time=4.1..38.2 rows=11700 loops=1)
  -> Seq Scan on order_items oi  (rows=3000 … actual rows=3000)
  -> Hash  (actual rows=1100)
        -> Seq Scan on orders o  (rows=… ) Filter: status = 'delivered'  Rows Removed by Filter: 121
\`\`\`

The join estimate (120) is 100× below the actual (11,700). Everything above this node, such as a nested loop that expected 120 rows, will be too slow. Tracing the 100× mistake to a column pair, creating extended statistics and re-analysing turns the estimate into a realistic number and typically changes the join strategy by itself, without touching the SQL.

### Do not tune what you cannot measure

Warehouse engines (BigQuery, Snowflake) hide most of these knobs: you cannot add an index, but the same reasoning (read less data, avoid fan-out, filter early, partition and cluster on the filter columns) is exactly what their "query profile" pages ask you to do.
`,
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-extended-statistics',
          title: 'Teach the planner that two columns are related',
          prompt: md`The planner mis-estimates filters that combine \`channel\` and \`status\` on \`orders\`. Create an extended statistics object named **orders_channel_status** on columns **channel, status** of **orders** with the **dependencies** kind, then collect it by running \`ANALYZE orders\`.`,
          starter: `ANALYZE orders;`,
          hints: [
            'ANALYZE alone refreshes per-column statistics, but nothing tells PostgreSQL that the two columns are related.',
            'CREATE STATISTICS name (kind) ON col1, col2 FROM table; then ANALYZE the table.',
            'CREATE STATISTICS orders_channel_status (dependencies) ON channel, status FROM orders; ANALYZE orders;',
          ],
          solution: `CREATE STATISTICS orders_channel_status (dependencies) ON channel, status FROM orders;
ANALYZE orders;`,
          solutionExplanation: md`\`CREATE STATISTICS\` registers the object; the numbers are produced the next time the table is analysed, which is why the \`ANALYZE\` is part of the task. Afterwards \`pg_statistic_ext_data\` holds the dependency coefficients and the planner uses them when both columns appear in \`WHERE\`/\`GROUP BY\`.`,
          difficulty: 'advanced',
          datasets: ['ecommerce'],
          checks: [
            { type: 'assert', name: 'The statistics object exists on orders', query: `SELECT count(*) = 1 FROM pg_statistic_ext WHERE stxname = 'orders_channel_status' AND stxrelid = 'orders'::regclass` },
            { type: 'assert', name: 'It uses the dependencies kind', query: `SELECT coalesce((SELECT 'f' = ANY (stxkind) FROM pg_statistic_ext WHERE stxname = 'orders_channel_status'), false)` },
            { type: 'assert', name: 'It has been populated by ANALYZE', query: `SELECT count(*) = 1 FROM pg_statistic_ext_data d JOIN pg_statistic_ext s ON s.oid = d.stxoid WHERE s.stxname = 'orders_channel_status' AND d.stxddependencies IS NOT NULL` },
          ],
          tags: ['sql-performance', 'sql-statistics', 'sql-explain'],
        },
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-estimate-vs-actual',
            prompt: 'A plan node shows `rows=50` estimated but `actual rows=40000`. What does that most strongly suggest?',
            options: ['The query is fast', 'The planner\'s statistics or independence assumption are off, so downstream plan choices may be poor', 'The disk is slow', 'The index is corrupt'],
            answer: 1,
            explanation: 'A large estimate error means the plan was chosen for the wrong data size. Fix it with ANALYZE, extended statistics or a higher statistics target before reaching for hints or hardware.',
            tags: ['sql-explain', 'sql-statistics'],
          },
          {
            kind: 'truefalse',
            id: 'p3-q-explain-analyze-runs',
            prompt: '`EXPLAIN ANALYZE UPDATE orders SET status = \'x\'` only shows a plan and does not change any data.',
            answer: false,
            explanation: 'ANALYZE executes the statement for real. Wrap data-modifying statements in BEGIN … ROLLBACK when you only want the measurements.',
            tags: ['sql-explain'],
          },
        ],
      },
    ],
    commonMistakes: ['Tuning from a plan without comparing estimated and actual rows.', 'Running EXPLAIN ANALYZE on an UPDATE/DELETE without a surrounding transaction that is rolled back.', 'Adding several indexes at once, so nobody knows which one helped.'],
  },

  /* ------------------------------------------------------------------ */
  'p3-jsonb': {
    minutes: 25,
    objectives: ['Project JSON onto typed columns with JSON_TABLE', 'Choose a JSONB indexing strategy and decide when to promote JSON keys to real columns'],
    blocks: [
      {
        type: 'text',
        md: md`
## JSON_TABLE: JSON in, typed rows out

You already extract single values with \`->>\` and expand arrays with \`jsonb_array_elements\`. When a document has several fields you want as typed columns, the SQL-standard **\`JSON_TABLE\`** (PostgreSQL 17+) declares the whole projection in one place:

\`\`\`sql
SELECT jt.sku, jt.qty, jt.price
FROM events e,
     JSON_TABLE(e.properties, '$' COLUMNS (
        sku   text    PATH '$.sku',
        qty   int     PATH '$.qty',
        price numeric PATH '$.price'
     )) AS jt
WHERE e.event_name = 'add_to_cart';
\`\`\`

Each \`COLUMNS\` entry names the output column, its **SQL type** (the value is cast for you) and a **JSON path**. Missing keys become NULL (or follow \`DEFAULT … ON EMPTY\`), and malformed values can be handled with \`ON ERROR\` rather than failing a whole batch. \`NESTED PATH '$.items[*]' COLUMNS (…)\` unnests an array into rows in the same statement. The older operators remain essential — they work on every supported version, and \`JSON_TABLE\` needs 17 or newer.

## Indexing JSONB

A filter such as \`properties->>'sku' = 'COURSE-SQL'\` on a large table scans everything. Pick the index that matches *how you query*:

| Query shape | Index |
|---|---|
| \`properties @> '{"sku":"COURSE-SQL"}'\` (containment), \`properties ? 'cart_value'\` (key exists) | \`CREATE INDEX ON events USING gin (properties)\` |
| Only containment, smaller and faster | \`USING gin (properties jsonb_path_ops)\` |
| Equality or range on one known key | **expression index**: \`CREATE INDEX ON events ((properties->>'sku'))\` (a B-tree; for numbers cast: \`((properties->>'price')::numeric)\`) |
| Rows that have the key at all | partial index \`… WHERE properties ? 'cart_value'\` |

GIN indexes are larger and slower to update than B-trees (each document produces many index entries), so measure the write cost on ingest-heavy tables. The query must use the **same expression** as the index; \`properties->'sku'\` (jsonb) does not match an index built on \`properties->>'sku'\` (text).

## Promote hot keys to columns

JSONB is wonderful for the **shape you do not control**: third-party webhooks, event payloads that vary by type, fields that arrive before anyone decides they matter. But three signals say a key should become a real column:

1. Almost every row has it and every query filters or groups by it.
2. It needs a constraint (\`NOT NULL\`, a foreign key, a \`CHECK\`) — JSONB cannot enforce those on a key.
3. Its type matters (numbers stored as strings sort wrongly).

PostgreSQL helps migration: add a **generated column** (\`ALTER TABLE events ADD COLUMN sku text GENERATED ALWAYS AS (properties->>'sku') STORED\`), index it, and move consumers to it without changing the ingestion. This is the standard "land it raw, promote what proves useful" pattern in lakehouse bronze → silver layers too.

### Robust JSON ingestion habits

- Keep the **raw payload** unmodified (\`raw jsonb\`) beside the parsed columns, so a parsing bug can be fixed by re-deriving, not by re-requesting data from the API.
- Validate with \`jsonb_typeof(properties->'qty') = 'number'\` in a \`CHECK\` or in a data-quality query before casting; \`('abc')::int\` aborts the whole statement.
- Remember JSON \`null\` is not SQL NULL: \`properties->'x'\` returns the JSON value \`null\` (non-NULL!), while \`properties->>'x'\` returns SQL NULL. Test with \`->>\`.
- Key order and duplicate keys are not preserved in JSONB; do not rely on them.
`,
      },
      {
        type: 'exercise',
        exercise: {
          kind: 'sql',
          id: 'p3-ex-json-table-cart',
          title: 'Units and value per SKU with JSON_TABLE',
          prompt: md`Each \`add_to_cart\` event has \`properties\` such as \`{"sku":"COURSE-SQL","qty":1,"price":49}\`. Return one row per **sku** with **units** (sum of qty) and **cart_value** (sum of qty × price), sorted by **sku**. Use \`JSON_TABLE\` (or the \`->>\` operators with casts).`,
          starter: `SELECT properties->>'sku' AS sku,
       count(*)           AS units,
       0                  AS cart_value
FROM events
WHERE event_name = 'add_to_cart'
GROUP BY 1
ORDER BY 1;`,
          hints: [
            'The starter counts events and hard-codes a zero. qty and price are inside the JSON document and need to be extracted and cast to numbers.',
            "(properties->>'qty')::int and (properties->>'price')::numeric give typed values; or declare them in JSON_TABLE ... COLUMNS.",
            "SELECT properties->>'sku', sum((properties->>'qty')::int), sum((properties->>'qty')::int * (properties->>'price')::numeric) FROM events WHERE event_name='add_to_cart' GROUP BY 1 ORDER BY 1",
          ],
          solution: `SELECT jt.sku,
       sum(jt.qty)            AS units,
       sum(jt.qty * jt.price) AS cart_value
FROM events e,
     JSON_TABLE(e.properties, '$' COLUMNS (
        sku   text    PATH '$.sku',
        qty   int     PATH '$.qty',
        price numeric PATH '$.price'
     )) AS jt
WHERE e.event_name = 'add_to_cart'
GROUP BY jt.sku
ORDER BY jt.sku;`,
          solutionExplanation: md`\`JSON_TABLE\` turns each \`properties\` document into a typed row, so the aggregation works on real integers and numerics instead of text. The equivalent using \`->>\` and \`::int\` / \`::numeric\` casts gives the same answer on every PostgreSQL version. The starter counted *events* (not units) and never read qty or price.`,
          difficulty: 'intermediate',
          datasets: ['analytics'],
          checks: [
            {
              type: 'resultMatches',
              name: 'Units and cart value per SKU',
              ordered: true,
              expected: `SELECT properties->>'sku', sum((properties->>'qty')::int), sum((properties->>'qty')::int * (properties->>'price')::numeric) FROM events WHERE event_name = 'add_to_cart' GROUP BY 1 ORDER BY 1`,
            },
          ],
          tags: ['sql-jsonb', 'sql-json-table'],
        },
      },
      {
        type: 'quiz',
        questions: [
          {
            kind: 'mcq',
            id: 'p3-q-jsonb-index',
            prompt: 'You frequently run `WHERE properties @> \'{"sku":"COURSE-SQL"}\'` on a huge events table. Which index fits best?',
            options: ['B-tree on properties', 'GIN on properties (optionally jsonb_path_ops)', 'No index; JSONB cannot be indexed', 'Hash index on properties->>\'qty\''],
            answer: 1,
            explanation: 'Containment (@>) and key-existence (?) are what GIN indexes accelerate. jsonb_path_ops is smaller and faster when you only need containment. A B-tree on the whole document cannot answer containment.',
            tags: ['sql-jsonb', 'sql-indexes'],
          },
          {
            kind: 'truefalse',
            id: 'p3-q-json-null',
            prompt: 'For `{"x": null}`, `properties->\'x\'` returns SQL NULL.',
            answer: false,
            explanation: '`->` returns the JSON value null, which is a real (non-NULL) jsonb value. `->>` returns SQL NULL for a JSON null. Use `->>` when you want "missing or null" semantics.',
            tags: ['sql-jsonb', 'sql-null'],
          },
        ],
      },
    ],
    commonMistakes: ['Querying JSONB with an expression that differs from the index expression, so the index is ignored.', 'Casting JSON strings to numbers without validating them first.', 'Keeping a key that every query filters on buried in JSONB instead of promoting it to a column.'],
  },
};
