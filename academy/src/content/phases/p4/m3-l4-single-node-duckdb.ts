import type { Lesson } from '../../types';
import { md } from './md';

const plannerStarter = md`
"""Right-sizing helpers for single-node analytics.

The thresholds below are TEACHING DEFAULTS taken from DuckDB's published rules of thumb and
simple capacity arithmetic. Calibrate them on your own workload before you rely on them.
"""


def memory_plan(ram_gb, cpu_threads, workload):
    """Return {"memory_limit_gb": ..., "threads": ...} for a DuckDB-style engine.

    memory_limit_gb = round(0.7 * ram_gb, 1)            (leave ~30 % for the OS, the browser, ...)
    per_thread_gb   = 2 for "aggregation", 4 for "join"  (the upper end of DuckDB's per-thread guidance)
    threads         = min(cpu_threads, floor(memory_limit_gb / per_thread_gb)), never below 1
    Any other workload name raises ValueError.
    """
    pass


def scan_gb(rows, avg_row_bytes, compression_ratio, cols_total, cols_read, skip_fraction):
    """Estimate how many GB a query really reads from a columnar file.

    raw    = rows * avg_row_bytes / 1e9
    stored = raw / compression_ratio
    read   = stored * (cols_read / cols_total) * (1 - skip_fraction)    # column pruning x row-group skipping
    Return read rounded to 2 decimals. compression_ratio <= 0 or cols_total <= 0 raises ValueError.
    """
    pass


def choose_engine(working_set_gb, ram_gb, free_disk_gb, concurrent_users, needs_streaming):
    """Pick where a workload should run. Apply these rules IN ORDER:

    1. needs_streaming                                          -> "streaming platform"
    2. concurrent_users > 20                                    -> "scale-out warehouse"
    3. working_set_gb <= 0.7 * ram_gb                           -> "single-node in-memory"
    4. working_set_gb <= 0.7 * ram_gb + 0.8 * free_disk_gb      -> "single-node with spill"
    5. otherwise                                                -> "distributed engine"
    """
    pass
`;

const plannerSolution = md`
import math


def memory_plan(ram_gb, cpu_threads, workload):
    per_thread = {"aggregation": 2, "join": 4}
    if workload not in per_thread:
        raise ValueError(f"unknown workload: {workload}")
    memory_limit_gb = round(0.7 * ram_gb, 1)
    threads = max(1, min(cpu_threads, math.floor(memory_limit_gb / per_thread[workload])))
    return {"memory_limit_gb": memory_limit_gb, "threads": threads}


def scan_gb(rows, avg_row_bytes, compression_ratio, cols_total, cols_read, skip_fraction):
    if compression_ratio <= 0 or cols_total <= 0:
        raise ValueError("compression_ratio and cols_total must be positive")
    raw = rows * avg_row_bytes / 1e9
    stored = raw / compression_ratio
    return round(stored * (cols_read / cols_total) * (1 - skip_fraction), 2)


def choose_engine(working_set_gb, ram_gb, free_disk_gb, concurrent_users, needs_streaming):
    if needs_streaming:
        return "streaming platform"
    if concurrent_users > 20:
        return "scale-out warehouse"
    if working_set_gb <= 0.7 * ram_gb:
        return "single-node in-memory"
    if working_set_gb <= 0.7 * ram_gb + 0.8 * free_disk_gb:
        return "single-node with spill"
    return "distributed engine"
`;

const lesson: Lesson = {
  id: 'p4-single-node-analytics-duckdb',
  title: 'Single-node analytics with DuckDB: right-sizing compute and knowing when to scale out',
  summary:
    'Query Parquet on one machine with DuckDB, set memory and spill limits for an 8 GB laptop, do the volume arithmetic, and name the concrete signals that justify Spark, a warehouse or a streaming platform.',
  minutes: 90,
  tier: 'local',
  objectives: [
    'Explain why one machine with a columnar engine handles far more data than people expect, and how DuckDB spills to disk',
    'Configure memory_limit, threads and temp_directory for an 8 GB laptop, and read EXPLAIN ANALYZE to confirm row-group skipping',
    'Estimate bytes scanned from rows, row width, compression, column pruning and skipping',
    'Choose between single-node, scale-out warehouse, distributed engine and streaming platform using measurable signals',
    'Map DuckDB concepts (row groups, spilling, union_by_name) to their Spark equivalents for Phase 5',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## Start on one machine, and know exactly why you would leave

The word "big data" makes beginners reach for a cluster. The honest question is smaller: **how many bytes does this query have to read, and do they fit through one machine?** Three facts change the answer:

1. **Columnar files read only what a query needs.** A report that uses 3 of 50 columns, on a table sorted by date and filtered to one month, may read a few percent of the stored bytes (the previous lessons: column pruning, row-group skipping).
2. **Compression shrinks storage a lot.** A table that is 200 GB as CSV is often a small fraction of that as Parquet with Zstd. The exact ratio depends on your columns, so measure it on a sample.
3. **Modern laptops have fast SSDs and several cores.** An engine that runs *inside your process* and streams from disk needs no network, no cluster and no data copy.

**DuckDB** is that engine: an in-process analytical SQL database. There is no server to install or secure, it queries Parquet, CSV and JSON files where they sit, and its operators can **spill to disk** when a query needs more memory than you allow. That is why it is the right first tool for the learner machines in this course (a 16 GB MacBook Air, an 8 GB Ryzen 3 Linux laptop) and for many production workloads under a few hundred gigabytes.

> **This lesson's hands-on parts run on your own machine.** The graded exercise is a Python capacity planner that runs in the browser; the DuckDB commands are for your terminal, and they were run against DuckDB 2.0 when this lesson was written.

## DuckDB in five minutes

Install it into a throwaway virtual environment (or download the CLI from \`install.duckdb.org\`):

\`\`\`bash
python3 -m venv .venv && source .venv/bin/activate
pip install duckdb
python3
\`\`\`

Generate a sample table sorted by date, written as Parquet with Zstd and small row groups so there is something to skip:

\`\`\`python
import duckdb
con = duckdb.connect()                      # in-memory database; nothing to start
con.sql("""
COPY (
  SELECT i AS order_id,
         DATE '2026-01-01' + (i % 330)::INT AS order_date,
         i % 5000                           AS customer_id,
         round(random() * 200, 2)           AS amount,
         ['web','app','store'][1 + (i % 3)] AS channel
  FROM range(3000000) t(i)
  ORDER BY order_date
) TO 'orders.parquet' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 200000)
""")
\`\`\`

Inspect the file's footer without reading the data, then query it in place:

\`\`\`python
con.sql("""
SELECT row_group_id, row_group_num_rows, stats_min, stats_max
FROM parquet_metadata('orders.parquet')
WHERE path_in_schema = 'order_date' LIMIT 3
""").show()

con.sql("""
SELECT channel, count(*) AS orders, round(sum(amount)) AS revenue
FROM 'orders.parquet'
WHERE order_date >= DATE '2026-11-01'
GROUP BY channel ORDER BY channel
""").show()
\`\`\`

The footer shows each row group's minimum and maximum \`order_date\`: because the file was written sorted, the ranges are tight and do not overlap. Now ask the engine what it actually did:

\`\`\`python
print(con.sql("""
EXPLAIN ANALYZE
SELECT channel, count(*) FROM 'orders.parquet'
WHERE order_date >= DATE '2026-11-01' GROUP BY channel
""").fetchall()[0][1])
\`\`\`

In the plan, the \`PARQUET_SCAN\` node reports **Row Groups Scanned: 2 / 15** (on the sample above). Thirteen of fifteen row groups were skipped from footer statistics alone. Rewrite the file *without* the \`ORDER BY\` and the same query scans all 15, which is the "sort before you write" advice from the Parquet lesson, measured.

Two more patterns you will use constantly:

\`\`\`python
# a Hive-partitioned folder: lake/channel=app/..., lake/channel=web/...
con.sql("COPY (SELECT * FROM 'orders.parquet') TO 'lake' (FORMAT parquet, PARTITION_BY (channel), COMPRESSION zstd)")
con.sql("SELECT channel, count(*) FROM read_parquet('lake/*/*.parquet', hive_partitioning = true) GROUP BY 1").show()

# files whose schemas drifted: missing columns become NULL
con.sql("SELECT * FROM read_parquet('lake/*/*.parquet', union_by_name = true) LIMIT 5").show()
\`\`\`
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-duck-rowgroups-scanned',
          prompt: 'The same query scans "2 / 15" row groups on a file written sorted by `order_date`, but "15 / 15" on a copy written in random order. What explains the difference?',
          options: [
            'The sorted file is compressed with a different codec',
            'In the sorted file each row group covers a narrow date range, so the footer min/max statistics let the engine skip groups outside the filter; in the random file every group spans nearly all dates',
            'DuckDB only reads sorted files in parallel',
            'The random file has more columns',
          ],
          answer: 1,
          explanation:
            'Row-group skipping uses per-group min/max statistics. Sorting by the filter column makes those ranges tight and disjoint. The data are identical, but the layout decides how much has to be read.',
          tags: ['duckdb', 'parquet', 'predicate-pushdown'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-duck-no-server',
          prompt: 'DuckDB runs inside the calling process (Python, CLI, an application), so using it does not require installing or operating a database server.',
          answer: true,
          explanation:
            'DuckDB is an in-process analytical database. That is its main operational advantage for local analytics and for pipelines on small machines, and also its limit: there is one process, so concurrent writers and many simultaneous users are not what it is for.',
          tags: ['duckdb', 'single-node'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Memory, threads and spilling on an 8 GB laptop

DuckDB's defaults assume the machine is yours: its \`memory_limit\` defaults to **80% of RAM**. On a laptop that also runs a browser and an editor, set limits on purpose:

\`\`\`sql
SET memory_limit   = '4GB';                 -- the buffer manager's budget
SET threads        = 2;                     -- each thread needs working memory too
SET temp_directory = '/tmp/duckdb_spill';   -- where operators spill when over the limit
\`\`\`

The documented behavior to build on:

- **Larger-than-memory queries work by spilling.** DuckDB has out-of-core support for grouping, joining, sorting and windowing: when a *blocking operator* (hash aggregate, hash join, sort, window) needs more than the limit, it writes intermediate data to the temporary directory instead of failing. This works in in-memory mode as well as with a database file.
- **Budget per thread.** DuckDB suggests aiming for **1 to 4 GB per thread**: roughly **1–2 GB** for aggregation-heavy work and **3–4 GB** for join-heavy work, and at least about 125 MB per thread as an absolute floor. If memory is short, reduce threads (\`SET threads = 4\`) rather than letting every thread spill.
- **Spilling needs disk, and speed.** It is designed for SSD or NVMe disks; the temporary space is capped by \`max_temp_directory_size\` (by default 90% of the available disk).
- **\`memory_limit\` is not a hard cap on the whole process.** The documentation notes that it applies to the buffer manager.

### Worked example: the Ryzen 3 3250U with 8 GB

That CPU has 2 cores and 4 threads. Keep about 30% of RAM for the OS and everything else, so \`memory_limit ≈ 5.6 GB\`. For an **aggregation-heavy** report, 5.6 GB ÷ 2 GB per thread leaves room for **2 threads**; for a **join-heavy** one, 5.6 ÷ 4 gives **1 thread**. More threads would only make every thread spill. On the 16 GB MacBook Air the same arithmetic gives 11.2 GB, which lets an aggregation-heavy query use 5 threads. You will code exactly this rule in the exercise.

\`\`\`mermaid
flowchart LR
  F["Parquet files<br/>on SSD"] --> S["Scan<br/>(prune columns,<br/>skip row groups)"]
  S --> O["Blocking operator<br/>(hash join / group by / sort)"]
  O -->|"fits in memory_limit"| R["Result"]
  O -->|"exceeds memory_limit"| T[("temp_directory<br/>spill files")]
  T --> O
\`\`\`

## Volume arithmetic before you pick a tool

Do the capacity arithmetic on paper first. For a columnar table:

\`\`\`text
raw_gb    = rows × average_row_bytes / 1e9
stored_gb = raw_gb / compression_ratio              (measure the ratio on a 1 % sample)
read_gb   = stored_gb × (columns_read / columns_total) × (1 − fraction_skipped)
\`\`\`

**Example.** 200 million orders × 120 bytes = 24 GB raw. At a measured 6× compression it stores in 4 GB. A report that reads 3 of 20 columns and, thanks to sorting by date, skips 90% of the row groups reads 4 × (3/20) × 0.1 = **0.06 GB**: one second of work for a laptop. The same table scanned *without* pruning or skipping reads the full 4 GB, which is still comfortable on one machine. Compare that with the instinct to build a cluster.

The arithmetic also tells you when the instinct is right: 1 billion rows × 200 bytes = 200 GB raw, 50 GB stored at 4×, and a query that cannot be pruned reads all 50 GB. That is still possible on one SSD, but it now takes minutes, and every user doing it at the same time multiplies the load.

## When single-node stops working

Leave the single machine when a **measurable** signal says so, not because the data "feels big":

| Signal | How to measure it | Where it points |
|---|---|---|
| **The working set does not fit memory plus spill** | \`EXPLAIN ANALYZE\` shows heavy spilling, queries slow dramatically as data grows; \`working_set > 0.7 × RAM + 0.8 × free disk\` | A distributed engine (Spark) or a scale-out warehouse |
| **Concurrency** | Dozens of analysts or jobs query at once and queue behind each other | A warehouse with separate compute clusters |
| **Ingest volume** | A single node cannot write and compact the daily data in the time window (multi-terabyte days) | Distributed processing, partitioned storage |
| **Latency and freshness** | Results are needed in seconds from events as they happen | A streaming platform (Kafka plus a stream processor) |
| **Availability and governance** | Shared catalog, fine-grained access control, failover, audit | A managed warehouse or lakehouse |

Notice that "the table has a billion rows" is not on the list. Row count is a poor guide; bytes scanned after pruning, concurrency and latency are the ones that bite.

### Bridge to Phase 5 (Spark)

| In DuckDB | In Spark | Why it matters |
|---|---|---|
| Row group (a unit of skipping and parallelism) | Input split / task over a Parquet row group | More row groups than cores means good parallelism in both |
| Spill to \`temp_directory\` | Shuffle and spill to executor local disks | In both, spilling is a safety net with a speed penalty |
| \`SET threads\` and \`memory_limit\` | Executor cores and memory | Per-thread memory budgets decide spill or no spill |
| \`union_by_name = true\` | \`mergeSchema\` when reading Parquet | Reconciling files written with different schemas |
| \`PARTITION_BY\` and \`hive_partitioning\` | \`partitionBy\` and partition discovery | Folder-per-value layouts are read the same way |

What Spark adds is **many machines**: a cluster manager, a shuffle across the network and fault tolerance. Phase 5 teaches those costs honestly, and now you know the question to ask first: *does this need more than one machine?*
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p4-ex-single-node-planner',
        title: 'Build a single-node capacity planner',
        difficulty: 'intermediate',
        tags: ['right-sizing', 'duckdb', 'capacity-planning', 'python-functions'],
        prompt: md`
Implement three small functions that encode this lesson's rules. The docstrings in the starter give the exact formulas and rule order.

1. \`memory_plan(ram_gb, cpu_threads, workload)\` returns \`{"memory_limit_gb": ..., "threads": ...}\`. \`workload\` is \`"aggregation"\` (2 GB per thread) or \`"join"\` (4 GB per thread); anything else raises \`ValueError\`.
2. \`scan_gb(rows, avg_row_bytes, compression_ratio, cols_total, cols_read, skip_fraction)\` returns the estimated GB read, rounded to 2 decimals.
3. \`choose_engine(working_set_gb, ram_gb, free_disk_gb, concurrent_users, needs_streaming)\` applies the five rules **in order** and returns one of the five strings.

The thresholds are teaching defaults: in real life you would measure them for your workload.
`,
        starter: plannerStarter,
        hints: [
          'The starter functions return `None` (`pass`). Start with `memory_plan`: `memory_limit_gb = round(0.7 * ram_gb, 1)` and a dict `{"aggregation": 2, "join": 4}` for the per-thread budget.',
          'For the thread count use `math.floor(memory_limit_gb / per_thread)`, cap it with `cpu_threads` via `min(...)`, and never go below 1 with `max(1, ...)`. Raise `ValueError` if the workload key is missing.',
          '`scan_gb`: `raw = rows * avg_row_bytes / 1e9`, `stored = raw / compression_ratio`, then multiply by `cols_read / cols_total` and `(1 - skip_fraction)` and `round(..., 2)`. Validate the two divisors first.',
          '`choose_engine` is five `if` statements in the order given. Compare with `<=` for the two memory rules and `>` for concurrency (exactly 20 users is still fine for one node).',
        ],
        solution: plannerSolution,
        solutionExplanation: md`
\`memory_plan\` is DuckDB's own guidance turned into arithmetic: reserve 30% of RAM, give each thread its per-workload budget and cap the thread count at what the CPU has. On the 8 GB Ryzen laptop a join-heavy workload gets only 1 thread (5.6 GB ÷ 4), whereas an aggregation gets 2: more threads would simply spill.

\`scan_gb\` multiplies three independent savings: compression, column pruning and row-group skipping. The worked example (200 million rows, 120 bytes, 6× compression, 3 of 20 columns, 90% skipped) gives 0.06 GB, which shows why a billion-row table is not automatically a big-data problem.

\`choose_engine\` orders its rules by how decisive each signal is: needs for streaming or many concurrent users send you away from a single node regardless of size, and only then does the working-set size decide between memory, spilling and a distributed engine.
`,
        tests: [
          {
            name: 'memory_plan follows the per-thread budget',
            code: md`
assert memory_plan(8, 4, "join") == {"memory_limit_gb": 5.6, "threads": 1}, memory_plan(8, 4, "join")
assert memory_plan(8, 4, "aggregation") == {"memory_limit_gb": 5.6, "threads": 2}, memory_plan(8, 4, "aggregation")
assert memory_plan(16, 8, "aggregation") == {"memory_limit_gb": 11.2, "threads": 5}, memory_plan(16, 8, "aggregation")
assert memory_plan(64, 4, "join")["threads"] == 4, "threads must be capped by the CPU"
assert memory_plan(1, 8, "join")["threads"] == 1, "never fewer than one thread"
`,
          },
          {
            name: 'memory_plan rejects unknown workloads',
            code: md`
try:
    memory_plan(8, 4, "etl")
except ValueError:
    pass
else:
    raise AssertionError("an unknown workload must raise ValueError")
`,
          },
          {
            name: 'scan_gb combines compression, pruning and skipping',
            code: md`
assert scan_gb(200_000_000, 120, 6, 20, 3, 0.9) == 0.06, scan_gb(200_000_000, 120, 6, 20, 3, 0.9)
assert scan_gb(1_000_000_000, 200, 4, 50, 5, 0) == 5.0, scan_gb(1_000_000_000, 200, 4, 50, 5, 0)
assert scan_gb(1_000_000_000, 200, 4, 50, 50, 0) == 50.0
for bad in [(10, 10, 0, 5, 1, 0), (10, 10, 2, 0, 1, 0)]:
    try:
        scan_gb(*bad)
    except ValueError:
        continue
    raise AssertionError(f"invalid input {bad} must raise ValueError")
`,
          },
          {
            name: 'choose_engine applies the rules in order',
            code: md`
assert choose_engine(2, 8, 100, 3, False) == "single-node in-memory"
assert choose_engine(30, 8, 100, 3, False) == "single-node with spill"
assert choose_engine(900, 16, 500, 3, False) == "distributed engine"
assert choose_engine(1, 16, 500, 50, False) == "scale-out warehouse"
assert choose_engine(1, 16, 500, 1, True) == "streaming platform"
assert choose_engine(1, 16, 500, 50, True) == "streaming platform", "streaming is checked first"
assert choose_engine(1, 16, 500, 20, False) == "single-node in-memory", "exactly 20 users is not above the limit"
assert choose_engine(5.6, 8, 0, 1, False) == "single-node in-memory", "the memory rule uses <="
`,
          },
        ],
      },
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'fill',
          id: 'p4-q-duck-memory-setting',
          prompt: 'In DuckDB, `SET ___ = \'4GB\';` caps the memory the buffer manager may use before operators start spilling to disk.',
          answers: [['memory_limit', 'max_memory']],
          explanation: '`memory_limit` (alias `max_memory`) sets the budget. Beyond it, supported operators spill to `temp_directory` instead of failing.',
          tags: ['duckdb', 'memory-limit'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-scale-out-signal',
          prompt: 'Which situation is the strongest, measurable reason to move from DuckDB on one machine to a scale-out warehouse or a distributed engine?',
          options: [
            'The main table has 800 million rows',
            'About 60 analysts query at the same time and queue behind one another, and the working set exceeds memory plus spill capacity',
            'The team prefers a cluster',
            'The data is stored as Parquet',
          ],
          answer: 1,
          explanation:
            'Row count alone says little (a pruned scan of 800 million rows can be tiny). Sustained concurrency and a working set beyond memory plus spill are measurable limits of one node. Parquet is what makes single-node analytics efficient in the first place.',
          tags: ['right-sizing', 'scale-out', 'concurrency'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-threads-oom',
          prompt: 'A join-heavy DuckDB query on an 8 GB laptop with `threads = 8` keeps slowing down as it spills heavily. What is the most sensible first adjustment?',
          options: [
            'Raise `memory_limit` to 100 GB',
            'Reduce `threads` so each thread has a bigger share of the memory budget (DuckDB suggests about 3–4 GB per thread for join-heavy work)',
            'Convert the files to CSV',
            'Delete the temp directory',
          ],
          answer: 1,
          explanation:
            'The per-thread memory guidance means too many threads on too little RAM guarantees spilling. Fewer threads give each one a larger budget, and a limit above the physical memory would just move the problem to the operating system.',
          tags: ['duckdb', 'threads', 'right-sizing'],
        },
      ],
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Measure on a slice first',
      md: md`
Before running anything large, test on a 1% sample (\`USING SAMPLE 1%\` or a single partition) and read \`EXPLAIN ANALYZE\`: bytes read, row groups scanned, and whether anything spilled. A sample tells you the compression ratio, the pruning you get and roughly how the cost scales, which are exactly the inputs the sizing arithmetic needs.
`,
    },
  ],
  commonMistakes: [
    'Sizing a system from the row count instead of from bytes scanned after column pruning and row-group skipping.',
    'Leaving DuckDB at its default 80%-of-RAM limit on a laptop that also runs a browser, then blaming DuckDB when the machine swaps.',
    'Using as many threads as there are CPU threads without checking the per-thread memory budget, so every thread spills.',
    'Writing Parquet in random order and then wondering why the engine scans every row group.',
    'Choosing a cluster for a workload one machine finishes in seconds, and paying operational cost for no gain.',
    'Treating DuckDB as a multi-user server: it is in-process, with one writer, and not a replacement for a shared warehouse.',
  ],
  troubleshooting: [
    {
      problem: 'Out of memory error, or the laptop starts swapping.',
      fix: 'Lower `memory_limit`, reduce `threads`, and set `temp_directory` to a fast local disk with free space, so operators spill instead of exhausting RAM. Check `max_temp_directory_size` if spilling itself fails.',
    },
    {
      problem: 'EXPLAIN ANALYZE shows every row group scanned despite a date filter.',
      fix: 'The data are not sorted by that column (or the filter wraps the column in a function). Rewrite the file sorted by the filter column and compare the filter with the raw column, e.g. `order_date >= DATE \'2026-11-01\'`.',
    },
    {
      problem: 'Reading a folder of Parquet files fails because the schemas differ.',
      fix: 'Pass `union_by_name = true` to `read_parquet`: missing columns are filled with NULL. In the long term, move shared data to a table format or enforce a contract.',
    },
  ],
  references: [
    { title: 'DuckDB: Environment (memory, threads, larger-than-memory workloads)', url: 'https://duckdb.org/docs/2.0/guides/performance/environment', publisher: 'DuckDB Foundation' },
    { title: 'DuckDB: How to tune workloads (spilling and temp_directory)', url: 'https://duckdb.org/docs/2.0/guides/performance/how_to_tune_workloads', publisher: 'DuckDB Foundation' },
    { title: 'DuckDB: Configuration (memory_limit, threads, max_temp_directory_size)', url: 'https://duckdb.org/docs/2.0/configuration/overview', publisher: 'DuckDB Foundation' },
    { title: 'DuckDB: Parquet tips (ROW_GROUP_SIZE, partitioning, union_by_name)', url: 'https://duckdb.org/docs/2.0/data/parquet/tips', publisher: 'DuckDB Foundation' },
    { title: 'Apache Parquet: Configurations (row group and data page size)', url: 'https://parquet.apache.org/docs/file-format/configurations/', publisher: 'Apache Software Foundation' },
  ],
};

export default lesson;
