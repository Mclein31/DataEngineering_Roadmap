import type { Lesson } from '../../types';
import { md } from './md';

/** Lesson: declarative partitioning, VACUUM and bloat. Added in the Phase 3 audit (blueprint m4 lesson 5). */
const lesson: Lesson = {
  id: 'p3-partitioning-vacuum',
  title: 'Partitioning, VACUUM and table bloat',
  summary: 'Split huge tables into prunable pieces, drop old data instantly, and understand why dead rows pile up and how PostgreSQL cleans them.',
  minutes: 65,
  objectives: [
    'Explain what table partitioning solves (pruning, cheap retention, maintenance) and what it does not (it is not an index)',
    'Create range, list and hash partitioned tables and attach, detach and drop partitions',
    'Read an EXPLAIN plan to confirm partition pruning',
    'Explain dead tuples and bloat as consequences of MVCC, and what VACUUM, autovacuum, VACUUM FULL and REPACK do',
    'Choose a sensible partition key and avoid the common over-partitioning mistakes',
  ],
  tier: 'browser',
  blocks: [
    {
      type: 'text',
      md: md`
## The problem: one table that only grows

Kestrel Goods records every click and cart action in an \`events\` table. After two years it holds 4 billion rows (about 600 GB). Three things now hurt:

1. **Queries scan too much.** "Yesterday's events" has an index, but the index itself is 80 GB; the planner still touches scattered pages of a table too big to cache.
2. **Deleting old data is brutal.** \`DELETE FROM events WHERE event_date < '2024-01-01'\` removes 1.5 billion rows one at a time, writes 1.5 billion WAL records, leaves the table full of dead rows and runs for hours while holding resources.
3. **Maintenance is all-or-nothing.** \`VACUUM\`, \`ANALYZE\` and index rebuilds must process the whole 600 GB object.

**Declarative partitioning** splits one *logical* table into many *physical* tables ("partitions") by a rule on a column. You query the parent as usual; PostgreSQL routes inserts to the right partition and **skips partitions that cannot match your filter** (*partition pruning*).

\`\`\`mermaid
flowchart TD
  Q["SELECT … WHERE event_date = '2025-02-10'"] --> P["events (partitioned parent, no data)"]
  P -.pruned.-> A["events_2025_01"]
  P ==scanned==> B["events_2025_02"]
  P -.pruned.-> C["events_2025_03"]
\`\`\`

## Three partitioning methods

\`\`\`sql
-- RANGE: continuous values such as dates (the data engineer's favourite)
CREATE TABLE shop_events (
  event_id   bigint,
  event_date date NOT NULL,
  payload    text
) PARTITION BY RANGE (event_date);

CREATE TABLE shop_events_2025_01 PARTITION OF shop_events
  FOR VALUES FROM ('2025-01-01') TO ('2025-02-01');   -- lower bound inclusive, upper EXCLUSIVE
CREATE TABLE shop_events_2025_02 PARTITION OF shop_events
  FOR VALUES FROM ('2025-02-01') TO ('2025-03-01');

-- LIST: discrete categories (country, tenant)
--   CREATE TABLE sales_eu PARTITION OF sales FOR VALUES IN ('DE','FR','NL');
-- HASH: spread evenly when no natural range exists
--   CREATE TABLE t_p0 PARTITION OF t FOR VALUES WITH (MODULUS 4, REMAINDER 0);
\`\`\`

Rules worth knowing:

- Bounds are **half-open**: \`FROM ('2025-01-01') TO ('2025-02-01')\` includes 1 January and excludes 1 February, so adjacent partitions never overlap or leave gaps.
- A row that fits **no partition** makes the \`INSERT\` fail with *"no partition of relation found for row"*. A \`DEFAULT\` partition can catch strays (but a busy default partition is a sign your partition creation job is late).
- A **primary key or unique index must include the partition key** (\`PRIMARY KEY (event_id, event_date)\`), because each partition enforces uniqueness only on its own rows.
- You can index the parent; PostgreSQL creates a matching index on every partition.

## Seeing pruning in the plan

\`\`\`sql
EXPLAIN SELECT count(*) FROM shop_events WHERE event_date = DATE '2025-02-10';
\`\`\`

The plan shows a scan of \`shop_events_2025_02\` only. With a filter that does not use the partition key (\`WHERE payload = 'x'\`) **every** partition is scanned and the plan is *more* expensive than for a single table. The partition key must match how you filter, otherwise partitioning hurts.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p3-ex-partition-range',
        title: 'Partition the event log by month',
        prompt: md`A staging table \`staging_events(event_id, event_date, payload)\` holds six events from January to March 2025. Create the partitioned table **shop_events** (same three columns; \`event_id bigint\`, \`event_date date NOT NULL\`, \`payload text\`) partitioned **by RANGE on event_date**, with three monthly partitions named **shop_events_2025_01**, **shop_events_2025_02** and **shop_events_2025_03**, then copy all rows from \`staging_events\` into \`shop_events\`.`,
        starter: `CREATE TABLE shop_events (
  event_id   bigint,
  event_date date NOT NULL,
  payload    text
);

INSERT INTO shop_events SELECT * FROM staging_events;`,
        hints: [
          'A plain table cannot have partitions. Add a PARTITION BY clause to the parent definition.',
          'PARTITION BY RANGE (event_date), then one CREATE TABLE … PARTITION OF shop_events FOR VALUES FROM (…) TO (…) per month. The upper bound is exclusive.',
          "…FOR VALUES FROM ('2025-01-01') TO ('2025-02-01'), then ('2025-02-01') TO ('2025-03-01'), then ('2025-03-01') TO ('2025-04-01'). Create the partitions before the INSERT.",
        ],
        solution: `CREATE TABLE shop_events (
  event_id   bigint,
  event_date date NOT NULL,
  payload    text
) PARTITION BY RANGE (event_date);

CREATE TABLE shop_events_2025_01 PARTITION OF shop_events FOR VALUES FROM ('2025-01-01') TO ('2025-02-01');
CREATE TABLE shop_events_2025_02 PARTITION OF shop_events FOR VALUES FROM ('2025-02-01') TO ('2025-03-01');
CREATE TABLE shop_events_2025_03 PARTITION OF shop_events FOR VALUES FROM ('2025-03-01') TO ('2025-04-01');

INSERT INTO shop_events SELECT * FROM staging_events;`,
        solutionExplanation: md`\`PARTITION BY RANGE (event_date)\` turns the parent into a routing table that stores no rows itself. Each \`PARTITION OF … FOR VALUES FROM … TO …\` creates a child table with half-open bounds, so 1 February belongs to the February partition. The \`INSERT\` through the parent routes every row to the right child automatically; you can confirm with \`SELECT tableoid::regclass, * FROM shop_events\`.`,
        difficulty: 'intermediate',
        datasets: [],
        setup: `CREATE TABLE staging_events (event_id bigint, event_date date NOT NULL, payload text);
INSERT INTO staging_events VALUES
 (1,'2025-01-05','view'),(2,'2025-01-28','cart'),
 (3,'2025-02-01','view'),(4,'2025-02-14','buy'),
 (5,'2025-03-02','view'),(6,'2025-03-30','cart');`,
        checks: [
          { type: 'assert', name: 'shop_events is a partitioned table', query: `SELECT relkind = 'p' FROM pg_class WHERE relname = 'shop_events'` },
          { type: 'assert', name: 'It has exactly three partitions', query: `SELECT count(*) = 3 FROM pg_inherits WHERE inhparent = 'shop_events'::regclass` },
          { type: 'assert', name: 'February partition holds the two February rows', query: `SELECT count(*) = 2 FROM shop_events_2025_02` },
          { type: 'assert', name: 'All six rows were loaded', query: `SELECT count(*) = 6 FROM shop_events` },
        ],
        tags: ['sql-partitioning', 'sql-ddl'],
      },
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p3-q-partition-bound',
          prompt: 'A partition is declared `FOR VALUES FROM (\'2025-02-01\') TO (\'2025-03-01\')`. Which row belongs to it?',
          options: ['event_date = 2025-01-31', 'event_date = 2025-03-01', 'event_date = 2025-02-01', 'None; the bounds are both exclusive'],
          answer: 2,
          explanation: 'The lower bound is inclusive and the upper bound exclusive, so 1 February is in, and 1 March goes to the next partition. This half-open convention makes adjacent partitions tile without gaps or overlaps.',
          tags: ['sql-partitioning'],
        },
        {
          kind: 'truefalse',
          id: 'p3-q-partition-key-filter',
          prompt: 'Partitioning a table by `event_date` speeds up queries that filter only on `payload`.',
          answer: false,
          explanation: 'Pruning needs a condition on the partition key. A filter on another column must visit every partition, which is slightly slower than one big table. Choose the key to match your dominant filter.',
          tags: ['sql-partitioning'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Why partitioning makes retention cheap

Dropping old data from a partitioned table is a **metadata operation**:

\`\`\`sql
ALTER TABLE shop_events DETACH PARTITION shop_events_2025_01;   -- now a normal, standalone table
-- archive it (pg_dump, COPY to Parquet) … then:
DROP TABLE shop_events_2025_01;                                  -- instant, returns space to the OS
\`\`\`

There are no dead rows, no giant WAL stream, and no VACUUM debt: the file is simply deleted. Conversely, loading a month of data can happen offline: build a table with the right constraint, then \`ATTACH PARTITION\` it in one quick step. Production setups create next month's partition ahead of time with a scheduled job or an extension (\`pg_partman\`).

\`DETACH PARTITION … CONCURRENTLY\` (PostgreSQL 14+) avoids the heavy lock but cannot run inside a transaction block.

## When *not* to partition

- Tables under roughly tens of millions of rows or a few GB usually do not need it; a good index is simpler.
- Too many partitions (thousands) slow planning and use memory. Monthly or daily partitions on time-series data are the typical sweet spot.
- If your queries rarely filter on the key, you pay overhead for no pruning.
- Foreign keys *to* partitioned tables and unique constraints without the key are restricted.

Partitioning is a **maintenance and pruning** tool. It is not a replacement for indexes: queries inside a partition still need them.

## Why dead rows exist: MVCC and bloat

Recall from the architecture lesson that an \`UPDATE\` in PostgreSQL writes a **new row version** and marks the old one as expired; \`DELETE\` only marks the row expired. This is what lets readers see a consistent snapshot without blocking writers. The cost: expired versions (**dead tuples**) stay in the table's 8 KB pages until something cleans them. If cleanup lags behind, the table and its indexes contain mostly garbage — **bloat** — so scans read far more pages than the live data justifies.

\`\`\`mermaid
flowchart LR
  A["UPDATE / DELETE<br/>creates dead tuple"] --> B["dead tuples fill pages<br/>(bloat grows)"]
  B --> C["VACUUM marks space reusable<br/>inside the table file"]
  C --> D["new rows reuse the free space"]
  B --> E["VACUUM FULL / REPACK rewrites the file<br/>(returns space to the OS)"]
\`\`\`

## The cleaners

| Tool | What it does | Locking | Use when |
|---|---|---|---|
| **autovacuum** | background workers run \`VACUUM\` and \`ANALYZE\` automatically when a table's changes pass a threshold (default: 20 % of rows + 50, scaled per table) | none significant | always on; tune per table |
| \`VACUUM\` | removes dead tuples, marks space reusable, updates the visibility map and freezes old rows | no blocking of reads/writes | routine and after bulk deletes |
| \`VACUUM FULL\` | rewrites the whole table into a new file, shrinking it | **ACCESS EXCLUSIVE**: blocks everything | maintenance windows only |
| \`REPACK\` (PostgreSQL 19) | the modern rewrite command, with a \`CONCURRENTLY\` option for busy tables; similar to the long-standing \`pg_repack\` extension | brief locks with \`CONCURRENTLY\` | severe bloat on a live table |
| \`ANALYZE\` | refreshes planner statistics (row counts, value distributions) | none | after bulk loads |

Plain \`VACUUM\` rarely shrinks the file; it makes the free space reusable. Only rewrite commands give space back to the operating system, which is why *partition dropping* is the cleanest way to expire old data.

Why autovacuum sometimes falls behind: a **long-running transaction** (an analyst's forgotten \`BEGIN\`, or an idle replication slot) holds back the "oldest snapshot", so VACUUM must keep dead rows that the old snapshot might still see. The classic production fix is to find and end the idle transaction, not to run VACUUM harder.

\`\`\`sql
-- Which tables have the most dead rows right now?
SELECT relname, n_live_tup, n_dead_tup,
       round(100.0 * n_dead_tup / nullif(n_live_tup + n_dead_tup, 0), 1) AS dead_pct,
       last_autovacuum
FROM pg_stat_user_tables
ORDER BY n_dead_tup DESC
LIMIT 10;

-- Who is holding the oldest snapshot?
SELECT pid, state, xact_start, left(query, 60) AS query
FROM pg_stat_activity
WHERE xact_start IS NOT NULL
ORDER BY xact_start
LIMIT 5;
\`\`\`

Bloat also explains an odd surprise: after \`DELETE\`-ing half a table, \`pg_relation_size\` stays the same. The rows are gone logically; the pages are still there.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p3-ex-partition-retention',
        title: 'Expire the oldest month without a DELETE',
        prompt: md`\`shop_events\` is partitioned by month (January–March 2025). Retention policy says January data must leave the live table but be **kept as an archive**. Detach the January partition so it becomes the standalone table \`shop_events_2025_01\` (do **not** drop it), and rename it to **archive_events_2025_01**. Afterwards \`shop_events\` must contain only the February and March rows.`,
        starter: `DELETE FROM shop_events
WHERE event_date < '2025-02-01';`,
        hints: [
          'DELETE leaves dead tuples and loses the data. A partition can be detached instead: it is a metadata change.',
          'ALTER TABLE shop_events DETACH PARTITION … ; the partition remains as a normal table.',
          'ALTER TABLE shop_events DETACH PARTITION shop_events_2025_01; then ALTER TABLE shop_events_2025_01 RENAME TO archive_events_2025_01;',
        ],
        solution: `ALTER TABLE shop_events DETACH PARTITION shop_events_2025_01;
ALTER TABLE shop_events_2025_01 RENAME TO archive_events_2025_01;`,
        solutionExplanation: md`\`DETACH PARTITION\` removes the child from the parent without touching its rows; it becomes an ordinary table, which we rename to mark it as an archive. The live table now contains only February and March, and no dead tuples were created. The starter's \`DELETE\` would have destroyed the January rows (nothing left to archive) and produced dead tuples that VACUUM must later clean.`,
        difficulty: 'intermediate',
        datasets: [],
        setup: `CREATE TABLE shop_events (event_id bigint, event_date date NOT NULL, payload text) PARTITION BY RANGE (event_date);
CREATE TABLE shop_events_2025_01 PARTITION OF shop_events FOR VALUES FROM ('2025-01-01') TO ('2025-02-01');
CREATE TABLE shop_events_2025_02 PARTITION OF shop_events FOR VALUES FROM ('2025-02-01') TO ('2025-03-01');
CREATE TABLE shop_events_2025_03 PARTITION OF shop_events FOR VALUES FROM ('2025-03-01') TO ('2025-04-01');
INSERT INTO shop_events VALUES
 (1,'2025-01-05','view'),(2,'2025-01-28','cart'),(3,'2025-02-01','view'),
 (4,'2025-02-14','buy'),(5,'2025-03-02','view'),(6,'2025-03-30','cart');`,
        checks: [
          { type: 'assert', name: 'Live table has only the 4 rows from Feb–Mar', query: `SELECT count(*) = 4 FROM shop_events` },
          { type: 'assert', name: 'The January rows still exist in the archive table', query: `SELECT count(*) = 2 FROM archive_events_2025_01` },
          { type: 'assert', name: 'The archive is a standalone table, not a partition', query: `SELECT relispartition = false AND relkind = 'r' FROM pg_class WHERE relname = 'archive_events_2025_01'` },
          { type: 'assert', name: 'Two partitions remain', query: `SELECT count(*) = 2 FROM pg_inherits WHERE inhparent = 'shop_events'::regclass` },
        ],
        tags: ['sql-partitioning', 'sql-retention'],
      },
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p3-q-vacuum-full',
          prompt: 'A table lost 80 % of its rows to a big DELETE and a plain `VACUUM` ran, but the file on disk is still huge. Which statement is correct?',
          options: [
            'VACUUM failed; run it again',
            'Plain VACUUM makes the space reusable inside the file; only a rewrite (VACUUM FULL, REPACK) returns it to the OS',
            'The DELETE did not commit',
            'PostgreSQL never shrinks files',
          ],
          answer: 1,
          explanation: 'Plain VACUUM only marks dead space reusable (and trims empty pages at the very end of the file). Returning space to the OS needs a full rewrite — VACUUM FULL (exclusive lock), REPACK (PostgreSQL 19) or the pg_repack extension — or dropping a partition.',
          tags: ['postgres-vacuum', 'postgres-bloat'],
        },
        {
          kind: 'mcq',
          id: 'p3-q-vacuum-blocked',
          prompt: 'Autovacuum runs frequently on a table, yet dead tuples keep growing. What is the most likely cause?',
          options: [
            'The table is too small',
            'A long-running or idle-in-transaction session holds an old snapshot, so dead rows are still "visible" to it and cannot be removed',
            'Indexes prevent vacuum',
            'ANALYZE is disabled',
          ],
          answer: 1,
          explanation: 'VACUUM can only remove row versions that no active snapshot may still need. One forgotten open transaction (or a stale replication slot) pins the horizon for the whole database.',
          tags: ['postgres-vacuum', 'postgres-mvcc'],
        },
      ],
    },
    {
      type: 'callout',
      tone: 'info',
      title: 'What the browser database can and cannot show',
      md: md`PGlite runs real declarative partitioning, so the exercises above are genuine. It has no autovacuum worker and no second session, so you cannot watch dead tuples being cleaned in the background; the \`pg_stat_user_tables\` queries are best tried on a local server (see the local administration lesson). \`REPACK\` needs PostgreSQL 19 or newer; on 17/18 use \`pg_repack\` or \`VACUUM FULL\` in a maintenance window.`,
    },
    {
      type: 'text',
      md: md`
## How a data team uses this

- **Event and log tables** are partitioned by day or month, with a job that creates the next partitions in advance and a retention job that detaches and archives (to Parquet in object storage) the oldest one.
- **Backfills and reloads** target one partition: build the corrected month in a staging table, then swap it in with \`DETACH\`/\`ATTACH\`, so readers never see a half-loaded month.
- **Warehouses use the same idea** under other names: BigQuery partitioned tables, Snowflake micro-partition pruning and Iceberg/Delta partition specs all exist so that a filter on the key skips most of the data. What you learn here transfers directly.
- **DBAs watch bloat**: dashboards on \`n_dead_tup\`, table size trend and the age of the oldest transaction catch problems before queries slow down.
`,
    },
  ],
  commonMistakes: [
    'Partitioning a small table, or by a column that queries never filter on.',
    'Creating thousands of tiny partitions; planning time and memory grow with the partition count.',
    'Forgetting that a primary key or unique index on a partitioned table must contain the partition key.',
    'Letting rows arrive for a date with no partition (insert error) because the create-ahead job failed.',
    'Running VACUUM FULL on a live production table and blocking every query.',
    'Using DELETE for retention instead of dropping or detaching partitions.',
  ],
  troubleshooting: [
    { problem: 'ERROR: no partition of relation "shop_events" found for row', fix: 'Create a partition covering that date (or a DEFAULT partition), then retry the insert.' },
    { problem: 'ERROR: unique constraint on partitioned table must include all partitioning columns', fix: 'Add the partition key to the primary key / unique constraint, e.g. PRIMARY KEY (event_id, event_date).' },
    { problem: 'The query still scans every partition', fix: 'Filter directly on the partition key with a constant or parameter (not a function of it), and check with EXPLAIN. Pruning also needs enable_partition_pruning = on (the default).' },
    { problem: 'ERROR: partition "x" would overlap partition "y"', fix: 'Bounds are half-open: the upper bound of one partition must equal the lower bound of the next, not exceed it.' },
  ],
  references: [
    { title: 'PostgreSQL: Table Partitioning', url: 'https://www.postgresql.org/docs/current/ddl-partitioning.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PostgreSQL: Routine Vacuuming', url: 'https://www.postgresql.org/docs/current/routine-vacuuming.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PostgreSQL: VACUUM', url: 'https://www.postgresql.org/docs/current/sql-vacuum.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PostgreSQL: REPACK', url: 'https://www.postgresql.org/docs/current/sql-repack.html', publisher: 'PostgreSQL Global Development Group' },
  ],
};

export default lesson;
