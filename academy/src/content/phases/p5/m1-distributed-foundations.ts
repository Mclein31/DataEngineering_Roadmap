import type { Module } from '../../types';
import { md } from './md';

const SPARK = 'Apache Software Foundation';
const PSF = 'Python Software Foundation';

export const m1DistributedFoundations: Module = {
  id: 'p5-m1-distributed-foundations',
  title: 'Why Distributed Processing Exists',
  summary:
    'The physical limits of one machine, the honest case for staying on one, and the fundamentals every distributed engine is built on: partitioning, replication, consistency, failures, stragglers and the MapReduce model.',
  objectives: [
    'Estimate scan times and node counts with back-of-the-envelope capacity math',
    'Decide, with numbers, when DuckDB or Polars on one machine is enough and when a cluster is justified',
    'Explain hash, range and round-robin partitioning and measure skew',
    'Explain replication, quorum consistency and the CAP trade-off in plain language',
    'Describe how failures and stragglers shape distributed job design',
    'Implement the map, shuffle and reduce phases of MapReduce and apply Amdahl’s law',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p5-limits-of-one-machine',
      title: 'The limits of one machine (and why you should hit them first)',
      summary:
        'Memory, disk throughput and CPU put hard ceilings on a single computer; this lesson teaches you to calculate those ceilings and to choose between scaling up, staying single-node and scaling out.',
      minutes: 45,
      objectives: [
        'Name the three physical resources that limit a data job: memory, I/O throughput and CPU',
        'Calculate how long a scan takes from data size and read throughput',
        'Show how columnar formats and compression shrink the bytes a query reads',
        'Compare scale-up and scale-out, including their hidden costs',
        'Apply rules of thumb for when DuckDB/Polars on one machine beats a cluster',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why this lesson exists

In this phase we follow the data team at **Kestrel Goods**, an online shop that has grown from a few thousand orders a day to millions of click events per hour. Every few months someone on the team asks: *"Should we move to Spark?"* or *"Do we need Kafka?"* Those are expensive questions. A cluster brings network hops, serialization, partial failures, configuration, cost and on-call pain. Moving to one because "big data" sounds right is one of the most common and costly mistakes in data engineering.

So before learning how distributed systems work, you will learn to **measure the problem**. A data job is limited by three physical resources:

1. **Memory (RAM)** — how much data you can hold at once for joins, sorts and aggregations.
2. **I/O throughput** — how many bytes per second you can read from disk or network.
3. **CPU** — how many bytes per second your cores can decode, filter and aggregate.

Whichever runs out first is your **bottleneck**. Distributed processing exists because, past a certain size or deadline, *no single machine* has enough of one of these. Your job is to know where that point is.`,
        },
        {
          type: 'text',
          md: md`## Numbers every data engineer should carry in their head

These are orders of magnitude, not benchmarks — real hardware varies by 2–3×, but the *ratios* are what matter.

| Resource | Typical throughput / size (2026) | What it means |
|---|---|---|
| RAM bandwidth | ~50–120 GB/s on a laptop | Scanning data already in memory is very fast |
| NVMe SSD sequential read | ~2–7 GB/s | A modern laptop can read 1 TB in ~3–8 minutes |
| SATA SSD sequential read | ~0.5 GB/s | An older laptop: 1 TB takes ~35 minutes |
| Network inside a data centre | 10–100 Gbit/s ≈ 1.25–12.5 GB/s | Often *slower* than a local NVMe disk |
| CSV parsing, one core | ~0.1–0.5 GB/s | Text parsing is CPU-bound; CSV is expensive |
| Laptop RAM | 8–32 GB | The learner machines: 16 GB (M-series Mac) and 8 GB (Ryzen 3) |
| Largest cloud VMs | several TB of RAM, 100+ cores | "Scale up" goes much further than people think |

Two consequences follow immediately:

- **Reading from a remote machine over the network is not free.** A cluster that moves data between nodes can be slower than one machine reading locally.
- **The format of the data often matters more than the number of machines.** Parsing CSV costs CPU; reading Parquet columns you need costs a fraction of that.`,
        },
        {
          type: 'text',
          md: md`## Step 1 — the scan-time formula

The simplest and most useful formula in capacity planning:

\`\`\`text
scan time (s) = bytes to read (GB) / read throughput (GB/s)
\`\`\`

Kestrel Goods keeps **1 TB** (1,000 GB) of raw order events as CSV. On a laptop SSD that reads 2 GB/s:

\`\`\`text
1000 GB / 2 GB/s = 500 s ≈ 8.3 minutes  — just to read the bytes once
\`\`\`

That is before any parsing, joining or sorting. If the analysts need an answer in under a minute, one laptop reading CSV cannot do it.

## Step 2 — make the data smaller before you make the cluster bigger

Now store the same data as **Parquet**, a columnar format (you met it in the warehousing and lakehouse material; Module 2 of this phase uses it with Spark). Two things happen:

1. **Compression**: similar values stored together compress well — 3–10× is common for event data. Assume 5×.
2. **Column pruning**: a query reads only the columns it needs. A revenue query touches 4 of 40 columns.

\`\`\`text
bytes read = raw size / compression ratio × (columns needed / columns total)
           = 1000 GB / 5 × (4 / 40)
           = 20 GB
scan time  = 20 GB / 2 GB/s = 10 s
\`\`\`

From 8 minutes to 10 seconds **on the same laptop** — a 50× improvement without a single extra machine. This is why the curriculum teaches modern single-node ELT (DuckDB, Polars, dbt) before Spark.

## Step 3 — when you really do need more machines

Suppose the query must scan 1,000 GB that *cannot* be pruned (a full reprocessing job), and must finish in 60 seconds. Each node reads 2 GB/s. If the work splits perfectly:

\`\`\`text
nodes = ceil(1000 GB / (2 GB/s × 60 s)) = ceil(8.33) = 9 nodes
\`\`\`

This is the honest argument for scale-out: **a deadline that one machine physically cannot meet**. Real clusters lose some efficiency to coordination and data movement, so you would budget more — Lesson 3 quantifies that with Amdahl's law.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-scan-time-basic',
              prompt:
                'A nightly job reads 300 GB of CSV from a SATA SSD that sustains 0.5 GB/s. Ignoring CPU, roughly how long does reading the bytes take?',
              options: ['6 seconds', '60 seconds', '10 minutes', '1 hour'],
              answer: 2,
              explanation:
                '300 GB / 0.5 GB/s = 600 s = 10 minutes. 6 s and 60 s assume a far faster disk (50 GB/s or 5 GB/s); an hour would be 0.083 GB/s.',
              tags: ['distributed-capacity-math'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-columnar-beats-nodes',
              prompt:
                'Converting a wide CSV table to compressed Parquet can reduce the bytes a typical analytical query reads by 10× or more, without adding any machines.',
              answer: true,
              explanation:
                'Columnar storage lets the engine read only the needed columns (column pruning), and compression shrinks those columns further. Reading 4 of 40 columns at 5× compression reads 2% of the raw bytes.',
              tags: ['distributed-capacity-math', 'distributed-when-not'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Scale up vs scale out

**Scaling up (vertical scaling)** means a bigger machine: more RAM, more cores, faster disks.

- ✅ No code changes, no network between parts of the job, one place to debug.
- ✅ Goes surprisingly far: cloud VMs with hundreds of cores and terabytes of RAM exist.
- ❌ Price grows faster than size at the top end, and there is a hard ceiling.
- ❌ One machine is one failure domain: if it dies, the whole job restarts.

**Scaling out (horizontal scaling)** means more machines working together.

- ✅ Near-unlimited aggregate RAM, disk throughput and CPU.
- ✅ Can survive the loss of individual machines (if designed for it).
- ❌ Data must be **partitioned** across machines and **moved over the network** when a computation needs data that lives elsewhere (a *shuffle* — Module 2).
- ❌ New failure modes: slow nodes, lost messages, partial failures, inconsistent views.
- ❌ More moving parts: a cluster manager, configuration, monitoring, cost.

\`\`\`mermaid
flowchart LR
  Q["How big is the job?"] --> A{"Fits on one machine<br/>within the deadline?"}
  A -- "yes" --> S["Single node:<br/>DuckDB / Polars / pandas"]
  A -- "no" --> B{"Can a bigger machine<br/>or better format fix it?"}
  B -- "yes" --> U["Scale up or<br/>convert to Parquet"]
  B -- "no" --> C["Scale out:<br/>Spark / warehouse / Flink"]
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Rules of thumb for "do we need a cluster?"',
          md: md`These are starting points, not laws — always measure your own workload.

- **Under ~10 GB working set:** pandas or Polars in memory on a laptop.
- **~10 GB to ~1 TB, columnar on local or object storage:** DuckDB or Polars (lazy/streaming). Both process data larger than RAM by streaming through it and spilling to disk; on a 16 GB laptop they routinely aggregate hundreds of GB of Parquet.
- **Beyond ~1 TB per job, tight deadlines on large scans, many concurrent heavy jobs, or continuous high-throughput streams:** a distributed engine (Spark, Flink) or a cloud warehouse.
- **The data is already distributed** (a lakehouse on S3 written by Spark, events arriving in Kafka): use the distributed tool that the platform is built on, even if each run is modest.`,
        },
        {
          type: 'text',
          md: md`## What actually breaks on one machine

It helps to recognise the symptoms of each bottleneck, because each has a different fix.

**Memory pressure.** A hash join or \`GROUP BY\` builds an in-memory table. When it does not fit, a good engine *spills* to disk (slower but correct); a naive one (plain pandas) raises \`MemoryError\` or the operating system kills the process. On Linux you will see \`Killed\` in the terminal and an OOM-killer entry in \`dmesg\`. Fixes: process in chunks, use a spilling engine, reduce columns early, or get more RAM.

**I/O bound.** CPU usage is low, the disk is at 100% (watch \`iostat\` on Linux or Activity Monitor → Disk on macOS). Fixes: columnar formats, compression, partition pruning (read only the relevant days), or more disks/nodes.

**CPU bound.** All cores at 100%, disk mostly idle. Common with CSV/JSON parsing, regexes, Python loops and row-by-row UDFs. Fixes: vectorised engines (DuckDB, Polars, Arrow), avoiding Python loops over rows, more cores.

### A worked example at Kestrel Goods

The analytics team runs a Python script every morning:

\`\`\`python
import pandas as pd
orders = pd.read_csv("orders_2026.csv")        # 40 GB of CSV on an 8 GB laptop
daily = orders.groupby("order_date")["amount"].sum()
\`\`\`

It crashes with \`MemoryError\` — pandas loads all 40 GB (plus overhead) into RAM. The tempting answer is "we need Spark". The cheaper answer is a single-node engine that streams and reads only two columns:

\`\`\`python
import duckdb
daily = duckdb.sql("""
    SELECT order_date, sum(amount) AS revenue
    FROM read_csv_auto('orders_2026.csv')
    GROUP BY order_date
    ORDER BY order_date
""").df()
\`\`\`

DuckDB streams through the file with all cores and a bounded memory footprint. Converting the CSV once to Parquet (\`COPY (SELECT * FROM read_csv_auto('orders_2026.csv')) TO 'orders_2026.parquet' (FORMAT parquet)\`) makes every later run read a few hundred MB instead of 40 GB.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Common mistake: choosing Spark for prestige',
          md: md`A 5 GB daily job on a Spark cluster typically spends more time starting JVMs, scheduling tasks and shuffling over the network than computing. Teams that move such jobs back to DuckDB or a warehouse often see them get *faster* and cheaper. Distributed engines pay off when the data or the deadline is genuinely beyond one machine — and in interviews, being able to say *why* you would **not** use Spark is a strong signal.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-scale-up-vs-out',
              prompt:
                'Which statement about scaling **out** (adding machines) is correct?',
              options: [
                'It removes the need to partition the data',
                'It introduces network data movement and partial failures that a single machine does not have',
                'It is always cheaper than scaling up',
                'It makes every query faster, regardless of size',
              ],
              answer: 1,
              explanation:
                'Scale-out spreads data across machines, so operations that need data from several machines must move it over the network (shuffles), and individual machines can fail independently. It requires partitioning, is not automatically cheaper, and small queries often get slower because of coordination overhead.',
              tags: ['distributed-scaling'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-bottleneck-symptom',
              prompt:
                'A job parses 50 GB of JSON. All 8 cores sit at 100% while the disk reads at 10% of its capacity. What is the bottleneck and the most direct fix?',
              options: [
                'I/O bound — buy a faster SSD',
                'Memory bound — add RAM',
                'CPU bound — use a vectorised engine or a binary columnar format instead of parsing JSON text',
                'Network bound — move to a cluster',
              ],
              answer: 2,
              explanation:
                'Cores saturated with an idle disk means CPU is the limit; text parsing is CPU-heavy. A faster disk will not help, nothing indicates memory pressure, and there is no network involved.',
              tags: ['distributed-scaling', 'distributed-capacity-math'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-capacity-math',
            title: 'Back-of-the-envelope capacity calculator',
            difficulty: 'beginner',
            tags: ['distributed-capacity-math', 'distributed-when-not'],
            prompt: md`Kestrel Goods wants a tiny calculator for "do we need a cluster?" discussions. Implement three functions:

1. \`scan_seconds(size_gb, read_gb_per_s)\` — seconds needed to read \`size_gb\` at \`read_gb_per_s\`.
2. \`columnar_read_gb(raw_gb, compression_ratio, cols_needed, cols_total)\` — GB actually read from Parquet when a query needs \`cols_needed\` of \`cols_total\` equally sized columns and compression shrinks data by \`compression_ratio\`.
3. \`nodes_needed(size_gb, per_node_gb_per_s, target_seconds)\` — the **smallest whole number** of nodes so a perfectly parallel scan finishes within \`target_seconds\` (always at least 1).

Run your code to print the CSV vs Parquet comparison for the 1 TB example from the lesson.`,
            starter: md`import math


def scan_seconds(size_gb, read_gb_per_s):
    """Seconds to read size_gb at read_gb_per_s."""
    return 0


def columnar_read_gb(raw_gb, compression_ratio, cols_needed, cols_total):
    """GB read from Parquet for a query that needs cols_needed of cols_total columns."""
    return 0


def nodes_needed(size_gb, per_node_gb_per_s, target_seconds):
    """Smallest whole number of nodes that meets the deadline (at least 1)."""
    return 0


csv_s = scan_seconds(1000, 2)
parquet_gb = columnar_read_gb(1000, 5, 4, 40)
print(f"CSV scan: {csv_s} s, Parquet reads {parquet_gb} GB in {scan_seconds(parquet_gb, 2)} s")
print("Nodes for a 60 s full scan:", nodes_needed(1000, 2, 60))
`,
            solution: md`import math


def scan_seconds(size_gb, read_gb_per_s):
    """Seconds to read size_gb at read_gb_per_s."""
    return size_gb / read_gb_per_s


def columnar_read_gb(raw_gb, compression_ratio, cols_needed, cols_total):
    """GB read from Parquet for a query that needs cols_needed of cols_total columns."""
    return raw_gb / compression_ratio * cols_needed / cols_total


def nodes_needed(size_gb, per_node_gb_per_s, target_seconds):
    """Smallest whole number of nodes that meets the deadline (at least 1)."""
    return max(1, math.ceil(size_gb / (per_node_gb_per_s * target_seconds)))


csv_s = scan_seconds(1000, 2)
parquet_gb = columnar_read_gb(1000, 5, 4, 40)
print(f"CSV scan: {csv_s} s, Parquet reads {parquet_gb} GB in {scan_seconds(parquet_gb, 2)} s")
print("Nodes for a 60 s full scan:", nodes_needed(1000, 2, 60))
`,
            hints: [
              'Each function is one line of arithmetic: time = bytes / throughput.',
              'For the columnar function, divide by the compression ratio first, then multiply by the fraction of columns you read.',
              'For nodes_needed, one node finishes per_node_gb_per_s × target_seconds GB in time. Divide the size by that and round **up** with math.ceil; wrap it in max(1, ...).',
            ],
            solutionExplanation: md`The calculator encodes three habits of capacity planning:

- **Time = bytes ÷ throughput.** 1,000 GB at 2 GB/s is 500 s before any computation happens.
- **Shrink bytes before adding machines.** \`1000 / 5 × 4/40 = 20 GB\` — the Parquet scan takes 10 s on the same laptop.
- **Round node counts up.** 1,000 GB needs \`1000 / (2 × 60) = 8.33\` node-minutes of reading, so you need 9 nodes, not 8. \`max(1, ...)\` covers tiny jobs that one node finishes early.

In real clusters you would add headroom (often 30–50%) for coordination, skew and failures.`,
            tests: [
              {
                name: 'scan_seconds divides size by throughput',
                code: md`import math
assert math.isclose(scan_seconds(1000, 2), 500), f"1000 GB at 2 GB/s should take 500 s, got {scan_seconds(1000, 2)}"
assert math.isclose(scan_seconds(300, 0.5), 600), f"300 GB at 0.5 GB/s should take 600 s, got {scan_seconds(300, 0.5)}"`,
              },
              {
                name: 'columnar_read_gb applies compression and column pruning',
                code: md`import math
got = columnar_read_gb(1000, 5, 4, 40)
assert math.isclose(got, 20), f"1000 GB / 5 x (4/40) should be 20 GB, got {got}"
got2 = columnar_read_gb(200, 4, 10, 10)
assert math.isclose(got2, 50), f"Reading all columns of 200 GB at 4x compression is 50 GB, got {got2}"`,
              },
              {
                name: 'nodes_needed rounds up and never returns less than 1',
                code: md`assert nodes_needed(1000, 2, 60) == 9, f"8.33 nodes must round up to 9, got {nodes_needed(1000, 2, 60)}"
assert nodes_needed(600, 2, 60) == 5, f"600 GB / (2 x 60) is exactly 5, got {nodes_needed(600, 2, 60)}"
assert nodes_needed(10, 2, 60) == 1, f"A tiny job still needs 1 node, got {nodes_needed(10, 2, 60)}"
assert isinstance(nodes_needed(1000, 2, 60), int), "Return a whole number (int) of nodes"`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

At a real company this calculation happens in design reviews and incident retros:

- **Choosing a platform.** "Our largest model scans 80 GB of Parquet per run" → a warehouse or DuckDB-based pipeline is enough; no Spark cluster to operate.
- **Sizing a cluster.** "Backfilling two years of clickstream (60 TB) must finish over a weekend" → compute node-hours from throughput, then add headroom.
- **Explaining cost.** Cloud warehouses and Spark services bill by compute time or bytes scanned (for example, Athena and BigQuery on-demand bill per TB scanned). Cutting bytes read with Parquet and partitioning cuts the bill directly.

The next lesson looks at what changes once you *do* split work across machines.`,
        },
      ],
      commonMistakes: [
        'Moving a small (single-digit GB) workload to Spark and making it slower and more expensive',
        'Treating CSV size as the size the engine must read — Parquet with column pruning reads a fraction',
        'Forgetting that network transfer (1–12 GB/s) is often slower than a local NVMe disk',
        'Rounding node counts down, then missing the deadline',
        'Diagnosing "slow" without checking whether CPU, disk or memory is the bottleneck',
      ],
      troubleshooting: [
        {
          problem: 'A pandas script on the 8 GB Linux laptop dies with "Killed" and no Python traceback.',
          fix: 'The Linux out-of-memory killer ended the process (check `dmesg | tail`). Read only needed columns (`usecols=`), process in chunks, or switch to DuckDB/Polars, which stream and spill to disk.',
        },
        {
          problem: 'A query is slow but CPU usage is low.',
          fix: 'It is probably I/O bound. Check disk throughput (Activity Monitor → Disk on macOS, `iostat -x 1` on Linux). Convert to Parquet, read fewer columns and partitions, or move data to faster storage.',
        },
      ],
      references: [
        { title: 'DuckDB documentation', url: 'https://duckdb.org/docs/', publisher: 'DuckDB Foundation' },
        { title: 'Polars user guide', url: 'https://docs.pola.rs/', publisher: 'Polars' },
        { title: 'Apache Parquet documentation', url: 'https://parquet.apache.org/docs/', publisher: SPARK },
        { title: 'Apache Spark — overview', url: 'https://spark.apache.org/docs/latest/', publisher: SPARK },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p5-distributed-systems-fundamentals',
      title: 'Distributed systems fundamentals: partitioning, replication, consistency and failure',
      summary:
        'The vocabulary and trade-offs behind every distributed engine and broker: how data is split, copied and kept consistent, and why slow machines matter as much as dead ones.',
      minutes: 55,
      objectives: [
        'Explain hash, range and round-robin partitioning and when to use each',
        'Measure partition skew with a max/mean ratio',
        'Explain why Python’s built-in hash() is unsuitable for partitioning',
        'Describe leader–follower replication and quorum reads/writes (R + W > N)',
        'Explain CAP in practical terms and give examples of CP and AP choices',
        'Recognise crash failures, network partitions and stragglers, and the standard mitigations',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why this lesson exists

Spark, Kafka, Flink, Cassandra, BigQuery and Snowflake look different on the surface, but underneath they all answer the same four questions:

1. **Partitioning** — how is the data split so many machines can work on it in parallel?
2. **Replication** — how many copies exist so that losing a machine does not lose data?
3. **Consistency** — when copies disagree, what does a reader see?
4. **Failure handling** — what happens when a machine crashes, the network splits or a node is merely *slow*?

Once you can answer these for a system, its configuration options stop being magic. Kafka's \`replication.factor\` and \`acks=all\`, Spark's \`spark.sql.shuffle.partitions\` and \`spark.speculation\`, and a warehouse's clustering keys are all knobs on these four dimensions.`,
        },
        {
          type: 'text',
          md: md`## Partitioning: splitting data so machines can share work

A **partition** is a subset of the data that one worker processes independently. There are three classic strategies.

### Hash partitioning

\`\`\`text
partition = hash(key) mod N
\`\`\`

All records with the same key land in the same partition, and keys spread roughly evenly. This is how Spark shuffles for \`groupBy\`/\`join\` and how Kafka assigns keyed messages to partitions. Kestrel Goods partitions orders by \`customer_id\` so that every order of one customer is processed together.

- ✅ Even spread for many distinct keys; same key → same place (needed for grouping, joining, per-key ordering).
- ❌ Range queries (\`order_date BETWEEN ...\`) touch every partition.
- ❌ Changing N remaps almost every key (the reason Kafka warns against adding partitions to keyed topics; *consistent hashing* is a technique that limits this movement).

### Range partitioning

Split by sorted key ranges: \`[Jan–Mar)\`, \`[Mar–Jun)\` … This is how date-partitioned tables, PostgreSQL declarative partitioning and Spark's \`orderBy\` (range partitioner) work.

- ✅ Range filters read only relevant partitions (**partition pruning**).
- ❌ Hot ranges: if most traffic is "today", the newest partition gets all the writes.

### Round-robin (and random)

Send record 1 to partition 0, record 2 to partition 1, … Perfectly even, but records with the same key scatter everywhere, so it suits only work that does not need grouping (e.g., Spark's \`repartition(n)\` without columns, Kafka records without a key).

\`\`\`mermaid
flowchart LR
  R["Records: c7, c2, c7, c9, c2"] --> H["hash(key) mod 3"]
  H --> P0["Partition 0: c9"]
  H --> P1["Partition 1: c2, c2"]
  H --> P2["Partition 2: c7, c7"]
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Never partition with Python’s built-in hash()',
          md: md`For strings, Python's \`hash()\` is **randomised per process** (controlled by \`PYTHONHASHSEED\`) to defend against hash-flooding attacks. Two workers — or the same script run twice — compute different partitions for the same key. Distributed systems use stable, documented hash functions: Kafka uses **murmur2**, Spark uses **Murmur3** for hash partitioning. In Python, \`zlib.crc32(key.encode())\` or \`hashlib\` digests are stable choices.`,
        },
        {
          type: 'text',
          md: md`## Skew: when one partition gets most of the work

Partitioning only helps if the work is **balanced**. **Skew** means some partitions are much larger than others. The usual cause is a **hot key**: one customer, one country, one \`NULL\` value or one default like \`'unknown'\` that accounts for a big share of rows.

A simple measure:

\`\`\`text
skew ratio = size of largest partition / mean partition size
\`\`\`

A ratio near 1.0 is balanced. At Kestrel Goods, a marketplace seller "MegaStore" produces 40% of all order lines. Hash-partition by \`seller_id\` into 8 partitions and one partition holds at least 40% of the data — a skew ratio of at least 3.2. The job takes as long as that one partition, no matter how many machines you add. You will fix this with **salting** in Module 2.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-partition-strategy',
              prompt:
                'Kestrel Goods needs every event of a given `session_id` processed by the same worker, in order. Which partitioning strategy fits?',
              options: ['Round-robin', 'Hash partitioning on session_id', 'Range partitioning on event timestamp', 'Random partitioning'],
              answer: 1,
              explanation:
                'Hash partitioning on the key guarantees that all records with the same key go to the same partition. Round-robin and random scatter a session across partitions; range on timestamp groups by time, not by session.',
              tags: ['distributed-partitioning'],
            },
            {
              kind: 'fill',
              id: 'p5-q-skew-ratio-fill',
              prompt:
                'Four partitions hold 70, 10, 10 and 10 rows. The skew ratio (max / mean) is ___.',
              answers: [['2.8', '2.80']],
              explanation: 'The mean is 100 / 4 = 25 rows; 70 / 25 = 2.8. A balanced layout would be close to 1.0.',
              tags: ['distributed-partitioning', 'distributed-skew'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-partitioning-skew',
            title: 'Hash vs range partitioning and a skew detector',
            difficulty: 'intermediate',
            tags: ['distributed-partitioning', 'distributed-skew', 'python-functions'],
            prompt: md`Implement the partitioners that every distributed engine relies on. A stable hash function \`stable_hash(key)\` is provided (CRC32 of the UTF-8 key).

1. \`hash_partition(keys, n)\` → a list of \`n\` lists. Key \`k\` goes to partition \`stable_hash(k) % n\`. Keep the original order inside each partition.
2. \`range_partition(values, boundaries)\` → a list of \`len(boundaries) + 1\` lists. \`boundaries\` are sorted split points; a value equal to a boundary belongs to the partition **starting** at that boundary. Example: \`range_partition([5, 10, 15, 20, 25], [10, 20])\` → \`[[5], [10, 15], [20, 25]]\`.
3. \`skew_ratio(partitions)\` → largest partition size divided by the mean partition size (return \`0.0\` if all are empty).

Then partition Kestrel's order lines by seller — one hot seller included — and print the skew ratio.`,
            starter: md`import zlib
from bisect import bisect_right


def stable_hash(key):
    """Stable across processes and machines (unlike the built-in hash())."""
    return zlib.crc32(str(key).encode("utf-8"))


def hash_partition(keys, n):
    return []


def range_partition(values, boundaries):
    return []


def skew_ratio(partitions):
    return 0.0


sellers = ["megastore"] * 40 + [f"seller-{i}" for i in range(60)]
parts = hash_partition(sellers, 8)
print("partition sizes:", [len(p) for p in parts])
print("skew ratio:", skew_ratio(parts))
`,
            solution: md`import zlib
from bisect import bisect_right


def stable_hash(key):
    """Stable across processes and machines (unlike the built-in hash())."""
    return zlib.crc32(str(key).encode("utf-8"))


def hash_partition(keys, n):
    parts = [[] for _ in range(n)]
    for k in keys:
        parts[stable_hash(k) % n].append(k)
    return parts


def range_partition(values, boundaries):
    parts = [[] for _ in range(len(boundaries) + 1)]
    for v in values:
        parts[bisect_right(boundaries, v)].append(v)
    return parts


def skew_ratio(partitions):
    sizes = [len(p) for p in partitions]
    if not sizes or sum(sizes) == 0:
        return 0.0
    mean = sum(sizes) / len(sizes)
    return max(sizes) / mean


sellers = ["megastore"] * 40 + [f"seller-{i}" for i in range(60)]
parts = hash_partition(sellers, 8)
print("partition sizes:", [len(p) for p in parts])
print("skew ratio:", skew_ratio(parts))
`,
            hints: [
              'Start each function by creating empty lists: `[[] for _ in range(n)]` (not `[[]] * n`, which repeats ONE list n times).',
              'For range partitioning, `bisect_right(boundaries, v)` returns how many boundaries are <= v — exactly the partition index you need.',
              'skew_ratio: sizes = [len(p) for p in partitions]; mean = sum(sizes) / len(sizes); return max(sizes) / mean (guard the all-empty case).',
            ],
            solutionExplanation: md`- **Hash partitioning** applies \`stable_hash(k) % n\`. Because the hash is deterministic, every worker on every machine agrees where a key lives — the property that makes distributed \`GROUP BY\` and joins possible.
- **Range partitioning** with \`bisect_right\` puts values equal to a boundary into the partition that *starts* there, matching the "lower bound inclusive, upper bound exclusive" convention of PostgreSQL range partitions and date-partitioned tables.
- **Skew ratio**: with 40 of 100 rows belonging to \`megastore\`, the partition holding it has at least 40 rows while the mean is 12.5 — a ratio above 3. Adding machines cannot fix that; spreading the hot key (salting) or handling it separately can.

A classic bug is \`[[]] * n\`: it creates *n references to the same list*, so every append lands in "all" partitions.`,
            tests: [
              {
                name: 'hash_partition sends each key to stable_hash(key) % n and keeps every key',
                code: md`keys = ["c1", "c2", "c3", "c1", "c9", "c2", "c7"]
parts = hash_partition(keys, 3)
assert isinstance(parts, list) and len(parts) == 3, f"Expected a list of 3 partitions, got {parts!r}"
assert sorted(k for p in parts for k in p) == sorted(keys), "Every key must appear exactly once across partitions"
for i, p in enumerate(parts):
    for k in p:
        assert stable_hash(k) % 3 == i, f"Key {k!r} belongs in partition {stable_hash(k) % 3}, found in {i}"`,
              },
              {
                name: 'hash_partition preserves order and builds independent lists',
                code: md`keys = [f"order-{i}" for i in range(20)]
parts = hash_partition(keys, 3)
assert len({id(p) for p in parts}) == 3, "Partitions must be separate lists (avoid [[]] * n)"
for p in parts:
    idx = [keys.index(k) for k in p]
    assert idx == sorted(idx), f"Keep the input order inside each partition, got {p}"`,
              },
              {
                name: 'range_partition uses lower-inclusive boundaries',
                code: md`got = range_partition([5, 10, 15, 20, 25], [10, 20])
assert got == [[5], [10, 15], [20, 25]], f"Expected [[5], [10, 15], [20, 25]], got {got}"
got2 = range_partition([3, 1, 2], [])
assert got2 == [[3, 1, 2]], f"No boundaries means one partition, got {got2}"`,
              },
              {
                name: 'skew_ratio is max / mean',
                code: md`import math
assert math.isclose(skew_ratio([[1] * 70, [1] * 10, [1] * 10, [1] * 10]), 2.8), "70/10/10/10 should give 2.8"
assert math.isclose(skew_ratio([[1, 2], [3, 4]]), 1.0), "Balanced partitions should give 1.0"
assert skew_ratio([[], []]) == 0.0, "All-empty partitions should give 0.0"`,
              },
              {
                name: 'the hot seller produces a skew ratio above 3',
                code: md`sellers = ["megastore"] * 40 + [f"seller-{i}" for i in range(60)]
r = skew_ratio(hash_partition(sellers, 8))
assert r > 3, f"With 40% of rows on one key, skew should exceed 3, got {r}"`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## Replication: surviving the loss of a machine

Disks die and machines get rebooted. **Replication** keeps several copies (**replicas**) of each partition on different machines. Most data systems use **leader–follower** replication:

- One replica is the **leader**; all writes go to it.
- **Followers** copy the leader's log of changes.
- If the leader fails, a follower is promoted.

Kafka works exactly like this: each topic partition has a leader broker and followers; the followers that are fully caught up form the **in-sync replica set (ISR)**. With \`replication.factor=3\` and \`min.insync.replicas=2\`, a producer using \`acks=all\` gets a success only after at least two replicas have the record — so one broker can die without losing acknowledged data.

HDFS and object stores (S3, GCS) also replicate or erasure-code data, which is why Spark can simply re-read input after a failure.

## Consistency: what does a reader see?

When copies are updated at slightly different times, a reader might see an old value. Two broad models:

- **Strong consistency** (linearizability): once a write is acknowledged, every later read sees it — as if there were a single copy.
- **Eventual consistency**: if writes stop, replicas converge; meanwhile, reads may be stale.

A useful tool is the **quorum rule**. With **N** replicas, a write waits for **W** acknowledgements and a read asks **R** replicas. If

\`\`\`text
R + W > N
\`\`\`

every read set overlaps every write set in at least one replica, so a read can always find the latest acknowledged value. With N = 3, choosing W = 2 and R = 2 gives overlap; W = 1 and R = 1 does not (fast, but possibly stale).

## CAP, in practical terms

The **CAP theorem** says that when a **network partition** happens (some nodes cannot talk to others), a system must choose between:

- **Consistency (C)** — refuse requests that might return stale or conflicting data, or
- **Availability (A)** — keep answering, accepting that answers may be stale or conflict.

You cannot "opt out" of partitions in a real network, so the real question is: *what does the system do during one?*

- **CP choices**: Kafka with \`acks=all\` and \`min.insync.replicas=2\` rejects writes (\`NotEnoughReplicas\`) rather than risk losing them; the KRaft controller quorum needs a majority to make metadata changes.
- **AP choices**: Cassandra or DynamoDB configured with low consistency levels keep accepting writes on both sides and reconcile later.

The PACELC extension adds: *Else* (no partition), you still trade **Latency** against **Consistency** — waiting for more replicas is safer but slower. That is exactly the \`acks=1\` vs \`acks=all\` choice in Kafka.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-quorum',
              prompt: 'A store keeps N = 3 replicas. Which (W, R) pair guarantees that reads see the latest acknowledged write?',
              options: ['W = 1, R = 1', 'W = 1, R = 2', 'W = 2, R = 2', 'W = 2, R = 1'],
              answer: 2,
              explanation:
                'Only W = 2, R = 2 satisfies R + W > N (4 > 3), so every read set overlaps every write set. The other pairs sum to 2 or 3, which allows a read to hit only replicas that missed the write.',
              tags: ['distributed-consistency'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-cap',
              prompt:
                'Under CAP, a Kafka cluster configured with acks=all and min.insync.replicas=2 that rejects writes when only one replica is reachable is choosing consistency over availability.',
              answer: true,
              explanation:
                'Refusing writes that cannot be safely replicated is the CP choice: durability/consistency is kept, availability for writes is sacrificed during the failure.',
              tags: ['distributed-consistency', 'kafka-replication'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Failures: crashes, partitions and the slow machine

In a cluster of hundreds of machines, *something* is always failing. Distributed engines are designed around three kinds of trouble:

1. **Crash failures** — a machine or process dies. Spark re-runs the lost tasks elsewhere, recomputing lost data from its **lineage** (the recipe of transformations) or re-reading the input. Kafka promotes a follower replica.
2. **Network partitions and lost messages** — a request may have succeeded even though the reply was lost. The caller retries, so operations must be **idempotent** (doing them twice has the same effect as once). This is why Kafka has an idempotent producer and why every sink in this phase is designed to tolerate replays.
3. **Stragglers** — a task that is merely *slow*: a noisy neighbour, a failing disk, garbage-collection pauses, or a skewed partition with 10× more data. A stage finishes only when its **slowest** task finishes, so one straggler can double a job's runtime.

Mitigations for stragglers:

- **Speculative execution**: launch a backup copy of a slow task on another machine and take whichever finishes first (\`spark.speculation=true\`; off by default). It helps with bad machines, **not** with skew — the copy has the same oversized partition.
- **Fix skew** by splitting hot keys (salting) or letting Spark's Adaptive Query Execution split skewed partitions.
- **Smaller tasks**: many small tasks balance better than a few big ones.

\`\`\`mermaid
gantt
  title One stage, four slots: the straggler sets the finish time
  dateFormat X
  axisFormat %s s
  section Slot 1
  task 1 :0, 10
  task 5 :10, 20
  section Slot 2
  task 2 :0, 10
  task 6 :10, 20
  section Slot 3
  task 3 :0, 10
  task 7 :10, 20
  section Slot 4
  task 4 (skewed) :0, 100
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Fallacies of distributed computing',
          md: md`Engineers new to distributed systems tend to assume the network is reliable, latency is zero, bandwidth is infinite and nothing changes. Every one of these assumptions is false in production. When you design a pipeline, ask: *what if this message is delivered twice? What if it is late? What if this node is slow rather than dead?*`,
        },
      ],
      commonMistakes: [
        'Using Python’s built-in hash() for partitioning — it changes between processes',
        'Building partition lists with [[]] * n, which creates one shared list',
        'Assuming more machines fixes skew — the hot partition still lands on one task',
        'Expecting speculative execution to fix skewed partitions (the backup task has the same data)',
        'Treating "eventually consistent" as "consistent after a fixed, short delay"',
      ],
      troubleshooting: [
        {
          problem: 'The same key lands in different partitions on different runs of a Python script.',
          fix: 'You are using the built-in hash() on strings, which is salted per process. Use zlib.crc32(key.encode()) or a hashlib digest.',
        },
        {
          problem: 'A distributed job’s stage is stuck at 199/200 tasks for a long time.',
          fix: 'That is a straggler. Compare the slow task’s input size with the median: if it is much larger, the cause is skew (salt or enable AQE skew handling); if similar, it may be a bad node (speculative execution can help).',
        },
      ],
      references: [
        { title: 'zlib — compression compatible with gzip (crc32)', url: 'https://docs.python.org/3/library/zlib.html', publisher: PSF },
        { title: 'bisect — array bisection algorithm', url: 'https://docs.python.org/3/library/bisect.html', publisher: PSF },
        { title: 'Kafka documentation — replication design', url: 'https://kafka.apache.org/documentation/#replication', publisher: SPARK },
        { title: 'Spark configuration (spark.speculation)', url: 'https://spark.apache.org/docs/latest/configuration.html', publisher: SPARK },
        { title: 'PostgreSQL — table partitioning', url: 'https://www.postgresql.org/docs/current/ddl-partitioning.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p5-parallel-processing-mapreduce',
      title: 'Parallel processing and MapReduce: the model behind every engine',
      summary:
        'Data parallelism, Amdahl’s law and the map → shuffle → reduce model — implemented by hand — plus the history from Google’s MapReduce and Hadoop to Spark.',
      minutes: 50,
      objectives: [
        'Distinguish data parallelism from task parallelism',
        'Use Amdahl’s law to predict the speedup ceiling of a parallel job',
        'Implement map, shuffle and reduce phases and explain what each machine does',
        'Explain how a combiner reduces shuffled data',
        'Explain why Hadoop MapReduce gave way to Spark',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why this lesson exists

Spark's \`groupBy\`, a warehouse's \`GROUP BY\`, a Kafka Streams aggregation and a Flink window all follow one pattern that Google published in 2004: **MapReduce**. If you understand it — especially the middle step, the **shuffle** — you can predict which operations will be fast or slow in any distributed engine. And Amdahl's law tells you, before buying machines, how much faster parallelism can possibly make your job.

## Two kinds of parallelism

- **Data parallelism**: the *same* operation on *different* chunks of data at once. Filtering 100 Parquet files with 100 tasks. This is what data engines do.
- **Task parallelism**: *different* operations at once. An Airflow DAG running the "load customers" and "load products" tasks in parallel.

Work that splits into fully independent pieces is called **embarrassingly parallel** — filtering, parsing, per-row transformations. Work that needs data from many pieces at once — grouping, joining, sorting, deduplicating — needs **communication** between workers. That communication is the expensive part.`,
        },
        {
          type: 'text',
          md: md`## Amdahl's law: the ceiling on speedup

If a fraction **p** of a job can run in parallel and the rest \`(1 − p)\` is serial (driver planning, a final single-threaded write, a sequential merge), then with **n** workers:

\`\`\`text
speedup(n) = 1 / ((1 − p) + p / n)
max speedup (n → ∞) = 1 / (1 − p)
\`\`\`

If 95% of a job parallelises, it can **never** run more than 20× faster, however many machines you add. With 10 workers you get about 6.9×; going from 100 to 1,000 workers improves the speedup from about 16.8× to 19.6×.

At Kestrel Goods the nightly job spends 3 minutes reading and transforming (parallel) and 1 minute in a final single-threaded export (serial): p = 0.75, so the job can at best get 4× faster. The fix is not more workers — it is parallelising the export (e.g., writing many files instead of one).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-amdahl-ceiling',
              prompt:
                'A pipeline spends 90% of its runtime in parallelizable transforms and 10% in a serial Driver step. What is the maximum theoretical speedup from adding more workers?',
              options: ['5×', '9×', '10×', 'Unlimited'],
              answer: 2,
              explanation:
                'By Amdahl’s law, max speedup as n → ∞ is 1 / (1 − p) = 1 / 0.10 = 10×. No amount of extra hardware can shrink the 10% serial step.',
              tags: ['distributed-parallelism'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-data-vs-task-parallelism',
              prompt:
                'Filtering 100 Parquet files simultaneously using identical code on 100 partitions is an example of data parallelism rather than task parallelism.',
              answer: true,
              explanation:
                'True. Data parallelism runs the same operation across different slices of data; task parallelism runs different operations concurrently (like independent DAG tasks).',
              tags: ['distributed-parallelism'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-amdahl',
            title: 'Amdahl’s law calculator',
            difficulty: 'beginner',
            tags: ['distributed-parallelism', 'distributed-capacity-math'],
            prompt: md`Implement:

1. \`speedup(p, n)\` — Amdahl speedup for parallel fraction \`p\` (0..1) and \`n\` workers.
2. \`max_speedup(p)\` — the limit as n grows; return \`float("inf")\` when \`p == 1\`.
3. \`min_workers(p, target)\` — the smallest whole \`n >= 1\` with \`speedup(p, n) >= target\`, or \`None\` if the target is **not reachable** (target >= max speedup).

Print how many workers a 95%-parallel job needs to become 8× faster.`,
            starter: md`def speedup(p, n):
    return 1.0


def max_speedup(p):
    return 1.0


def min_workers(p, target):
    return None


print("8x for p=0.95 needs", min_workers(0.95, 8), "workers")
`,
            solution: md`def speedup(p, n):
    return 1 / ((1 - p) + p / n)


def max_speedup(p):
    if p >= 1:
        return float("inf")
    return 1 / (1 - p)


def min_workers(p, target):
    if target >= max_speedup(p):
        return None
    n = 1
    while speedup(p, n) < target:
        n += 1
    return n


print("8x for p=0.95 needs", min_workers(0.95, 8), "workers")
`,
            hints: [
              'Translate the formula literally: 1 / ((1 - p) + p / n).',
              'max_speedup is the same formula with p / n → 0, i.e. 1 / (1 - p). Handle p == 1 first to avoid dividing by zero.',
              'For min_workers, first return None if target >= max_speedup(p); otherwise loop n = 1, 2, 3, … until speedup(p, n) >= target.',
            ],
            solutionExplanation: md`For p = 0.95 the ceiling is 1 / 0.05 = 20×. Reaching 8× needs \`0.05 + 0.95/n <= 0.125\`, i.e. n >= 12.67, so **13 workers**. Reaching 20× is impossible, so \`min_workers(0.95, 20)\` is \`None\`.

The practical lesson: measure the serial part of a job (driver work, single-file writes, \`collect()\` to the driver, a final \`coalesce(1)\`) before scaling a cluster. Halving the serial fraction often beats doubling the machines.`,
            tests: [
              {
                name: 'speedup follows Amdahl’s formula',
                code: md`import math
assert math.isclose(speedup(0.95, 1), 1.0), f"One worker means no speedup, got {speedup(0.95, 1)}"
assert math.isclose(speedup(0.95, 10), 1 / (0.05 + 0.095)), f"speedup(0.95, 10) should be about 6.9, got {speedup(0.95, 10)}"
assert math.isclose(speedup(0.5, 2), 1 / 0.75), f"speedup(0.5, 2) should be 1.333..., got {speedup(0.5, 2)}"`,
              },
              {
                name: 'max_speedup is 1 / (1 - p), infinite when p == 1',
                code: md`import math
assert math.isclose(max_speedup(0.95), 20), f"max_speedup(0.95) should be 20, got {max_speedup(0.95)}"
assert math.isclose(max_speedup(0.75), 4), f"max_speedup(0.75) should be 4, got {max_speedup(0.75)}"
assert max_speedup(1) == float("inf"), "A fully parallel job has no ceiling"`,
              },
              {
                name: 'min_workers finds the smallest n, or None when unreachable',
                code: md`assert min_workers(0.95, 8) == 13, f"Expected 13 workers, got {min_workers(0.95, 8)}"
assert min_workers(0.9, 6) == 14, f"Expected 14 workers, got {min_workers(0.9, 6)}"
assert min_workers(0.95, 20) is None, "20x is the ceiling for p=0.95, so it is unreachable"
assert min_workers(0.75, 1) == 1, "A target of 1x needs a single worker"`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## MapReduce step by step

MapReduce splits a computation into three phases. We will count words across Kestrel Goods' product reviews.

**1. Map.** Each **map task** reads one **input split** (a chunk of a file) and emits **key–value pairs**. For word count: for every word, emit \`(word, 1)\`. Map tasks are embarrassingly parallel and run where the data lives (*data locality*).

**2. Shuffle (and sort).** All pairs with the same key must meet at the same **reduce task**. Each map task partitions its output by \`hash(key) mod R\` (R = number of reducers), writes it to local disk, and each reducer fetches *its* partition from *every* map task over the network. This all-to-all exchange is the shuffle — the most expensive step in distributed processing.

**3. Reduce.** Each reducer receives \`(word, [1, 1, 1, …])\` groups and combines them: \`(word, sum)\`.

\`\`\`mermaid
flowchart LR
  S1["Split 1"] --> M1["Map 1<br/>(great,1) (fast,1)"]
  S2["Split 2"] --> M2["Map 2<br/>(great,1) (slow,1)"]
  M1 -- "hash(key) mod 2" --> R0["Reduce 0<br/>great: [1,1]"]
  M2 -- "hash(key) mod 2" --> R0
  M1 --> R1["Reduce 1<br/>fast: [1]<br/>slow: [1]"]
  M2 --> R1
  R0 --> O0["great 2"]
  R1 --> O1["fast 1, slow 1"]
\`\`\`

### The combiner: shrink before you shuffle

If a split contains "great" 10,000 times, the plain map emits 10,000 pairs that all cross the network. A **combiner** runs the reduce logic *locally on each map task's output first*, so it sends \`("great", 10000)\` once. This works whenever the reduce function is associative and commutative (sum, count, min, max — not median). Spark does this automatically: \`groupBy().agg(sum(...))\` computes **partial aggregates** before the shuffle; in the physical plan you see \`HashAggregate (partial)\` → \`Exchange\` → \`HashAggregate (final)\`.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-mapreduce-shuffle',
              prompt: 'In MapReduce, what does the shuffle phase guarantee?',
              options: [
                'Each map task reads a split stored on its own machine',
                'All values for the same key arrive at the same reduce task',
                'Output files are sorted by file name',
                'No data crosses the network',
              ],
              answer: 1,
              explanation:
                'The shuffle routes every pair by hash(key) mod R, so a key’s values all meet at one reducer — the precondition for correct grouping. Data locality is a map-side optimisation, and the shuffle is precisely the step that moves data over the network.',
              tags: ['mapreduce', 'spark-shuffle'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-combiner-median',
              prompt: 'A combiner can safely pre-aggregate a median on each map task before the shuffle.',
              answer: false,
              explanation:
                'A median of medians is not the median. Combiners require associative, commutative functions such as sum, count, min and max (averages work if you carry sum and count separately).',
              tags: ['mapreduce'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-mapreduce-word-count',
            title: 'MapReduce word count with a combiner',
            difficulty: 'intermediate',
            tags: ['mapreduce', 'spark-shuffle', 'python-dicts'],
            prompt: md`Implement the three MapReduce phases by hand. \`tokenize(line)\` and \`partition_for(word, n)\` are provided.

1. \`map_phase(lines, combine=False)\` — the output of **one** map task: a list of \`(word, count)\` pairs. Without a combiner, emit \`(word, 1)\` per word. With \`combine=True\`, emit one pair per distinct word with its local count.
2. \`shuffle(map_outputs, num_reducers)\` — \`map_outputs\` is a list with one pair-list per map task. Return a list of \`num_reducers\` dicts, each mapping \`word -> list of counts\`; a word goes to reducer \`partition_for(word, num_reducers)\`.
3. \`reduce_phase(groups)\` — turn one reducer's \`{word: [counts]}\` into \`{word: total}\`.
4. \`word_count(splits, num_reducers=2, combine=False)\` — run everything and return \`(totals_dict, shuffled_records)\`, where \`shuffled_records\` is the total number of pairs sent from all map tasks to the shuffle.`,
            starter: md`import re
import zlib


def tokenize(line):
    return re.findall(r"[a-z0-9']+", line.lower())


def partition_for(word, n):
    return zlib.crc32(word.encode("utf-8")) % n


def map_phase(lines, combine=False):
    return []


def shuffle(map_outputs, num_reducers):
    return []


def reduce_phase(groups):
    return {}


def word_count(splits, num_reducers=2, combine=False):
    return {}, 0


splits = [
    ["Great fast delivery", "great price, great support"],
    ["Slow delivery", "great product"],
]
print(word_count(splits))
print(word_count(splits, combine=True))
`,
            solution: md`import re
import zlib
from collections import Counter, defaultdict


def tokenize(line):
    return re.findall(r"[a-z0-9']+", line.lower())


def partition_for(word, n):
    return zlib.crc32(word.encode("utf-8")) % n


def map_phase(lines, combine=False):
    words = [w for line in lines for w in tokenize(line)]
    if combine:
        return list(Counter(words).items())
    return [(w, 1) for w in words]


def shuffle(map_outputs, num_reducers):
    reducers = [defaultdict(list) for _ in range(num_reducers)]
    for pairs in map_outputs:
        for word, count in pairs:
            reducers[partition_for(word, num_reducers)][word].append(count)
    return [dict(r) for r in reducers]


def reduce_phase(groups):
    return {word: sum(counts) for word, counts in groups.items()}


def word_count(splits, num_reducers=2, combine=False):
    map_outputs = [map_phase(split, combine) for split in splits]
    shuffled_records = sum(len(pairs) for pairs in map_outputs)
    totals = {}
    for groups in shuffle(map_outputs, num_reducers):
        totals.update(reduce_phase(groups))
    return totals, shuffled_records


splits = [
    ["Great fast delivery", "great price, great support"],
    ["Slow delivery", "great product"],
]
print(word_count(splits))
print(word_count(splits, combine=True))
`,
            hints: [
              'map_phase: build the list of words for the whole split first (a nested comprehension over lines and tokenize(line)). Without combine, return [(w, 1) for w in words].',
              'With combine=True, collections.Counter(words).items() gives one (word, local_count) pair per distinct word.',
              'shuffle: create num_reducers dicts of lists, loop over every map output and every pair, append the count to reducers[partition_for(word, n)][word].',
              'word_count: map every split, count the pairs (that is the shuffle volume), shuffle, reduce each reducer and merge the dicts.',
            ],
            solutionExplanation: md`The structure mirrors a real engine:

- **Map** tasks are independent — one per split.
- **Shuffle** routes by a stable hash, so every reducer owns a disjoint set of words. That disjointness is why merging the reducer outputs with \`dict.update\` is safe.
- **Reduce** sums each word's counts.

With the sample data, the plain version shuffles **11** pairs (7 tokens in split 1 + 4 in split 2) and the combined version **9** (\`great\` appears three times in split 1 but is sent once, saving 2 pairs). On real text the reduction is dramatic — common words appear thousands of times per split. Spark applies the same idea automatically with partial aggregation before every \`Exchange\` in a \`groupBy().agg()\` plan.`,
            tests: [
              {
                name: 'map_phase emits (word, 1) per word without a combiner',
                code: md`out = map_phase(["Great fast", "great"])
assert sorted(out) == [("fast", 1), ("great", 1), ("great", 1)], f"Expected one (word, 1) per word, got {out}"`,
              },
              {
                name: 'map_phase with combine=True emits one pair per distinct word',
                code: md`out = map_phase(["Great fast", "great"], combine=True)
assert sorted(out) == [("fast", 1), ("great", 2)], f"Expected local counts, got {out}"`,
              },
              {
                name: 'shuffle routes every word to exactly one reducer chosen by partition_for',
                code: md`groups = shuffle([[("a", 1), ("b", 1)], [("a", 1), ("c", 2)]], 3)
assert isinstance(groups, list) and len(groups) == 3, f"Expected 3 reducer dicts, got {groups!r}"
seen = {}
for i, g in enumerate(groups):
    for w, counts in g.items():
        assert w not in seen, f"Word {w!r} appears in two reducers"
        assert partition_for(w, 3) == i, f"Word {w!r} should go to reducer {partition_for(w, 3)}, not {i}"
        seen[w] = counts
assert sorted(seen["a"]) == [1, 1] and seen["c"] == [2], f"Values must be grouped per word, got {seen}"`,
              },
              {
                name: 'word_count totals match a direct count',
                code: md`from collections import Counter
splits = [["Great fast delivery", "great price, great support"], ["Slow delivery", "great product"]]
expected = Counter(w for s in splits for line in s for w in tokenize(line))
totals, shuffled = word_count(splits)
assert totals == dict(expected), f"Totals differ: {totals}"
assert shuffled == 11, f"Without a combiner 11 pairs are shuffled, got {shuffled}"`,
              },
              {
                name: 'the combiner gives the same totals with fewer shuffled records',
                code: md`splits = [["Great fast delivery", "great price, great support"], ["Slow delivery", "great product"]]
plain, n_plain = word_count(splits, num_reducers=2)
comb, n_comb = word_count(splits, num_reducers=2, combine=True)
assert plain == comb, "Combining must not change the result"
assert n_comb == 9 and n_comb < n_plain, f"Expected 9 shuffled pairs with a combiner, got {n_comb}"`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## A short history: from MapReduce to Spark

- **2003–2004**: Google publishes the Google File System and MapReduce papers. Commodity machines, data replicated three times, computation moved to the data, automatic re-execution of failed tasks.
- **2006**: **Apache Hadoop** brings HDFS + MapReduce to everyone. Batch analytics on clusters of thousands of cheap servers becomes normal.
- **The problem**: every MapReduce job writes its full output to replicated HDFS. A pipeline of 10 steps, or a machine-learning loop of 50 iterations, reads and writes the whole dataset to disk 10–50 times. Programs are verbose Java with a rigid map-then-reduce shape.
- **2010–2014**: **Apache Spark** (from UC Berkeley's AMPLab) keeps intermediate data in memory where possible, plans a whole **DAG** of steps at once, and recovers lost partitions from **lineage** instead of replicating every intermediate result. Spark SQL and DataFrames (2015) add a query optimiser.
- **Today**: Hadoop MapReduce is legacy. Spark, Flink, cloud warehouses (BigQuery, Snowflake, Redshift) and lakehouse engines (Trino, Databricks, DuckDB on a single node) dominate. HDFS has largely been replaced by object storage (S3, GCS, ADLS) — but the map → shuffle → reduce *model* lives on in every one of them.

### How this shows up at work

When a Spark job is slow, engineers open the Spark UI and look at stage boundaries — each one is a shuffle, exactly the MapReduce middle step. Reading "Shuffle Write: 180 GB" on a stage tells you the job moved 180 GB over the network; reducing that (filter early, pre-aggregate, broadcast small tables) is usually the biggest win. Module 2 teaches exactly that.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Interview angle',
          md: md`"Explain MapReduce" is still a common interview question. A strong answer covers the three phases, *why* the shuffle is expensive (serialization, disk, network, all-to-all), what a combiner does, and why Spark replaced Hadoop MapReduce (in-memory DAG execution, lineage-based recovery, higher-level APIs).`,
        },
        // p5-extra-marker-p5-parallel-processing-mapreduce
        {
          type: 'text',
          md: md`## Worked example: from MapReduce to Spark, and where each still earns its keep

The word-count exercise above is deliberately tiny, so let's trace a realistic job at Kestrel Goods: *"for every product category, count how many distinct customers viewed it yesterday"* over 400 GB of clickstream logs. In MapReduce terms:

1. **Map** each log line to \`(category, customer_id)\`. This is embarrassingly parallel: 3,200 input splits of 128 MB each become 3,200 map tasks, scheduled where the block lives (**data locality**, so bytes are read from the local disk instead of the network).
2. **Shuffle** groups every pair with the same \`category\` onto one reducer. With 40 categories you could only ever use 40 reducers, and if "Electronics" holds 35% of the traffic, one reducer does 35% of the work. This is the **skew** problem you will meet again in Spark, and it comes from the *model*, not the engine.
3. **Reduce** de-duplicates customers inside each category and emits \`(category, distinct_count)\`.

Original Hadoop MapReduce wrote the output of the map phase to local disk and the output of every *job* to HDFS. A pipeline of five chained jobs therefore read and wrote the cluster's disks ten times. Spark's central improvement was not a new idea about parallelism, it was a different answer to *"where do intermediate results live?"*: in memory when they fit, spilled to disk when they don't, and recomputed from **lineage** if an executor dies. The same job in PySpark reads like the logic above, but the engine can pipeline map-side work with the next stage without touching HDFS:

\`\`\`python
daily = (spark.read.parquet("s3a://kestrel/clicks/dt=2026-12-02/")
         .select("category", "customer_id")
         .groupBy("category")
         .agg(F.countDistinct("customer_id").alias("viewers")))
\`\`\`

Notice what you did **not** write: no mapper class, no partitioner, no combiner. Catalyst inserts a partial aggregation before the shuffle (the combiner idea from this lesson) automatically. Knowing the model lets you read \`explain()\` output and recognise \`HashAggregate (partial)\` → \`Exchange\` → \`HashAggregate (final)\` as exactly map → shuffle → reduce.

### Why the model still matters in 2026

- **Every distributed SQL engine is MapReduce with better ergonomics.** BigQuery, Snowflake, Trino, Flink batch and Spark all repartition by key, aggregate partially, and merge. If you understand why a combiner shrinks shuffle bytes, you understand why \`GROUP BY\` on a high-cardinality key is expensive and why \`COUNT(DISTINCT ...)\` is costlier than \`SUM(...)\`.
- **Classic MapReduce survives mostly as legacy.** Large Hadoop estates still run Hive-on-MapReduce or Sqoop jobs, but new work is almost always Spark, Trino or a warehouse. When a team says "we are migrating off Hadoop", the migration is typically *Hive SQL → Spark SQL / Iceberg*, and the work is dominated by file-layout and partitioning differences, not by rewriting mappers.
- **It teaches you to ask the right question.** Before writing any distributed job ask: *what is my key, how evenly is it distributed, and what can I aggregate before the shuffle?* Those three questions explain most Spark performance incidents.

### Amdahl's law in practice

Suppose 8% of that 400 GB job is serial (job planning, committing output, a single reducer for a global sort). Amdahl's law says the best possible speed-up is \`1 / (0.08 + 0.92/N)\`; with 100 cores that is about **11.6x**, not 100x, and no amount of hardware changes the 12.5x ceiling. The practical lesson is that adding executors has diminishing returns, while removing the serial fraction (for example replacing a global \`ORDER BY\` with a partitioned write) keeps paying off. This is also why a laptop with 8 cores running DuckDB often beats a badly shaped 50-node cluster.`,
        },
        {
          type: 'quiz',
          questions: [
            {"kind": "mcq", "id": "p5-mr-q-extra1", "prompt": "A MapReduce job counts distinct customers per category. 35% of all rows have category \"Electronics\". What is the most likely symptom?", "options": ["All reducers finish at the same time", "One reducer runs far longer than the rest and sets the job duration (data skew)", "The map phase becomes sequential", "The combiner cannot be used"], "answer": 1, "explanation": "The shuffle sends every row with the same key to the same reducer, so one hot key means one overloaded reducer. The job finishes only when the slowest reducer does. Fixes include pre-aggregation (combiner/partial aggregation), salting the key, or splitting the hot key.", "tags": ["mapreduce", "data-skew"]},
            {"kind": "mcq", "id": "p5-mr-q-extra2", "prompt": "Why was Spark able to run multi-step pipelines much faster than chained Hadoop MapReduce jobs?", "options": ["Spark uses a different programming language", "Spark keeps intermediate results in memory/pipelined stages and recovers lost partitions from lineage, instead of writing every step to HDFS", "Spark does not shuffle data", "Spark requires fewer machines because it compresses nothing"], "answer": 1, "explanation": "Both models shuffle data. Spark avoids materialising every intermediate result on replicated disk and uses lineage to recompute lost partitions, which removes a large fraction of I/O in multi-stage jobs.", "tags": ["mapreduce", "spark-vs-mapreduce"]}
          ],
        },
      ],
      commonMistakes: [
        'Believing more workers always means proportionally faster jobs — the serial fraction caps speedup',
        'Using a combiner for non-associative functions such as median or distinct count without a special data structure',
        'Forgetting that the shuffle writes to disk and crosses the network, making it the dominant cost',
        'Equating "Hadoop" with HDFS + MapReduce today — most modern platforms use object storage and Spark or warehouses',
      ],
      troubleshooting: [
        {
          problem: 'Your word counts differ between runs with different numbers of reducers.',
          fix: 'Each word must go to exactly one reducer. Check that you partition with a stable hash and that you merge reducer outputs instead of overwriting earlier results.',
        },
        {
          problem: 'Adding workers stopped making the job faster.',
          fix: 'Measure the serial part (driver work, single-file writes, collect()). By Amdahl’s law it dominates once the parallel part is small; parallelise or remove it.',
        },
      ],
      references: [
        {
          title: 'MapReduce: Simplified Data Processing on Large Clusters (Dean & Ghemawat, 2004)',
          url: 'https://research.google/pubs/mapreduce-simplified-data-processing-on-large-clusters/',
          publisher: 'Google Research',
        },
        {
          title: 'Hadoop MapReduce tutorial',
          url: 'https://hadoop.apache.org/docs/stable/hadoop-mapreduce-client/hadoop-mapreduce-client-core/MapReduceTutorial.html',
          publisher: SPARK,
        },
        { title: 'Spark RDD programming guide (shuffle operations)', url: 'https://spark.apache.org/docs/latest/rdd-programming-guide.html#shuffle-operations', publisher: SPARK },
        { title: 'collections.Counter', url: 'https://docs.python.org/3/library/collections.html#collections.Counter', publisher: PSF },
      ],
    },
  ],

  /* ------------------------------------------------------------------ */
  quiz: [
    {
      kind: 'mcq',
      id: 'p5-m1-quiz-1',
      prompt: 'A 200 GB Parquet dataset is queried daily on a 16 GB laptop with DuckDB, reading 3 of 30 columns. What is the most reasonable first choice?',
      options: [
        'Provision a 10-node Spark cluster',
        'Keep DuckDB on one machine — the query reads a small fraction of the data and DuckDB streams larger-than-memory data',
        'Load it all into pandas',
        'Move it to Kafka',
      ],
      answer: 1,
      explanation:
        'Column pruning and compression mean the query reads a few GB at most, and DuckDB processes larger-than-RAM data out of core. A cluster adds cost and overhead; pandas would try to load everything into RAM; Kafka is a streaming log, not a query engine.',
      tags: ['distributed-when-not'],
    },
    {
      kind: 'mcq',
      id: 'p5-m1-quiz-2',
      prompt: 'Which situation genuinely justifies scaling out?',
      options: [
        'A 2 GB CSV takes 40 s to load in pandas',
        'A full re-scan of 50 TB must finish within one hour',
        'A dashboard query is slow because it selects every column',
        'A job fails because of a typo in a column name',
      ],
      answer: 1,
      explanation:
        '50 TB in an hour needs ~14 GB/s of sustained reading — beyond any single machine’s disks, so the deadline requires many machines. The others are fixed by better formats, selecting fewer columns, or fixing code.',
      tags: ['distributed-scaling', 'distributed-capacity-math'],
    },
    {
      kind: 'truefalse',
      id: 'p5-m1-quiz-3',
      prompt: 'Range partitioning by date makes queries filtered on a date range cheaper, because irrelevant partitions can be skipped.',
      answer: true,
      explanation: 'That is partition pruning. The trade-off is hot partitions when most reads or writes target the newest range.',
      tags: ['distributed-partitioning'],
    },
    {
      kind: 'fill',
      id: 'p5-m1-quiz-4',
      prompt: 'Kafka assigns a keyed record to a partition with the ___ hash function, and Spark uses Murmur3 for hash partitioning.',
      answers: [['murmur2', 'murmur 2']],
      explanation: 'The default Kafka partitioner computes murmur2(key bytes), makes it positive and takes it modulo the number of partitions.',
      tags: ['distributed-partitioning', 'kafka-partitions'],
    },
    {
      kind: 'mcq',
      id: 'p5-m1-quiz-5',
      prompt: 'Why is Python’s built-in hash() unsuitable for assigning keys to partitions across workers?',
      options: [
        'It is too slow',
        'It only works on integers',
        'For strings it is randomised per process, so different workers compute different partitions',
        'It always returns negative numbers',
      ],
      answer: 2,
      explanation:
        'String hashing is salted per interpreter (PYTHONHASHSEED) to prevent hash-flooding attacks. Speed and type support are not the issue, and it returns both positive and negative values.',
      tags: ['distributed-partitioning'],
    },
    {
      kind: 'mcq',
      id: 'p5-m1-quiz-6',
      prompt: 'With N = 5 replicas, which configuration guarantees that reads see the latest acknowledged write?',
      options: ['W = 2, R = 2', 'W = 3, R = 3', 'W = 1, R = 4', 'W = 2, R = 3'],
      answer: 1,
      explanation:
        'R + W must exceed N = 5. Only W = 3, R = 3 (sum 6) does; the other pairs sum to 4 or 5, which allows non-overlapping read and write sets.',
      tags: ['distributed-consistency'],
    },
    {
      kind: 'truefalse',
      id: 'p5-m1-quiz-7',
      prompt: 'Speculative execution is an effective cure for data skew.',
      answer: false,
      explanation:
        'A speculative copy of a skewed task processes the same oversized partition and is just as slow. Speculation helps when a machine is slow; skew needs salting, splitting or AQE skew handling.',
      tags: ['distributed-stragglers', 'distributed-skew'],
    },
    {
      kind: 'mcq',
      id: 'p5-m1-quiz-8',
      prompt: 'A job is 80% parallelisable. What is the maximum speedup any number of workers can give?',
      options: ['4×', '5×', '8×', '80×'],
      answer: 1,
      explanation: 'Amdahl’s limit is 1 / (1 − 0.8) = 5×. 4× and 8× are not the limit; 80× confuses the percentage with a speedup.',
      tags: ['distributed-parallelism'],
    },
    {
      kind: 'mcq',
      id: 'p5-m1-quiz-9',
      prompt: 'What was the main performance problem with Hadoop MapReduce that Spark addressed?',
      options: [
        'It could not run on Linux',
        'Every job wrote its full intermediate output to replicated disk storage, so multi-step pipelines and iterative algorithms re-read data many times',
        'It had no fault tolerance',
        'It only supported SQL',
      ],
      answer: 1,
      explanation:
        'Spark keeps intermediates in memory where possible, plans multi-step DAGs together and recovers from lineage. Hadoop ran on Linux, was fault-tolerant, and its core API was Java, not SQL.',
      tags: ['mapreduce'],
    },
    {
      kind: 'fill',
      id: 'p5-m1-quiz-10',
      prompt: 'Running reduce logic locally on each map task’s output before the shuffle is done by a ___.',
      answers: [['combiner', 'combiner function']],
      explanation: 'A combiner pre-aggregates map output, reducing shuffled data; Spark does this automatically as partial aggregation.',
      tags: ['mapreduce'],
    },
    {
      kind: 'mcq',
      id: 'p5-m1-quiz-11',
      prompt: 'A network request to write a record timed out. The safest way to make retries harmless is to…',
      options: [
        'Never retry',
        'Retry with a longer timeout only',
        'Make the write idempotent, e.g. keyed by a unique event ID so a duplicate has no extra effect',
        'Increase the number of partitions',
      ],
      answer: 2,
      explanation:
        'The first attempt may have succeeded even though the reply was lost. Idempotent writes make a duplicate harmless. Not retrying loses data; timeouts and partitions do not address duplicates.',
      tags: ['distributed-failures', 'streaming-exactly-once'],
    },
  ],

  assignment: {
    title: 'Straggler lab: why one slow task sets the finish time',
    md: md`Kestrel Goods' nightly aggregation runs 8 tasks on 4 executor cores. Seven tasks take ~10 s; the task holding the hot seller takes 100 s. Your manager asks whether adding 4 more cores would help.

**Your task**

1. Implement the scheduler simulation below and use it to answer: what is the stage duration on 4 slots? On 8 slots?
2. Model "splitting" the hot partition (what salting or AQE skew handling does) with \`split_evenly\` and compute the new duration on 4 slots.
3. Write a short recommendation (3–5 sentences) in your notes: more cores, or fix the skew? Support it with your numbers.

The graded part checks your simulation functions.`,
    exercise: {
      kind: 'python',
      id: 'p5-ex-straggler-makespan',
      title: 'Simulate stage duration with stragglers',
      difficulty: 'intermediate',
      tags: ['distributed-stragglers', 'distributed-skew', 'python-heapq'],
      prompt: md`Implement:

1. \`makespan(durations, slots)\` — tasks start **in list order**; each task goes to the slot that becomes free **earliest**. Return the time the last task finishes.
2. \`split_evenly(durations, max_task)\` — replace every task longer than \`max_task\` with \`ceil(d / max_task)\` equal pieces (keeping the order: pieces replace the task where it was).
3. \`straggler_ratio(durations)\` — longest task divided by the **median** duration.

Expected: \`makespan([10]*7 + [100], 4)\` is 110; after \`split_evenly(..., 10)\` it is 50.`,
      starter: md`import heapq
import math
import statistics


def makespan(durations, slots):
    return 0


def split_evenly(durations, max_task):
    return durations


def straggler_ratio(durations):
    return 1.0


tasks = [10] * 7 + [100]
print("4 slots:", makespan(tasks, 4))
print("8 slots:", makespan(tasks, 8))
print("4 slots, skew split:", makespan(split_evenly(tasks, 10), 4))
`,
      solution: md`import heapq
import math
import statistics


def makespan(durations, slots):
    free_at = [0.0] * slots
    heapq.heapify(free_at)
    finish = 0.0
    for d in durations:
        start = heapq.heappop(free_at)
        end = start + d
        finish = max(finish, end)
        heapq.heappush(free_at, end)
    return finish


def split_evenly(durations, max_task):
    out = []
    for d in durations:
        pieces = math.ceil(d / max_task) if d > max_task else 1
        out.extend([d / pieces] * pieces)
    return out


def straggler_ratio(durations):
    return max(durations) / statistics.median(durations)


tasks = [10] * 7 + [100]
print("4 slots:", makespan(tasks, 4))
print("8 slots:", makespan(tasks, 8))
print("4 slots, skew split:", makespan(split_evenly(tasks, 10), 4))
`,
      hints: [
        'Keep a min-heap of the times at which each slot becomes free; start with [0.0] * slots.',
        'For each task: pop the earliest free time (that is its start), push start + duration back, and track the maximum end time.',
        'split_evenly: for d > max_task, pieces = math.ceil(d / max_task) and extend the output with [d / pieces] * pieces; otherwise keep d.',
        'straggler_ratio = max(durations) / statistics.median(durations).',
      ],
      solutionExplanation: md`With 4 slots, the first four 10 s tasks finish at 10 s; the remaining three short tasks and the 100 s task start at 10 s, so the stage ends at **110 s**. With 8 slots everything starts at 0 and the stage still ends at **100 s** — doubling the cores saved only 9%. Splitting the 100 s task into ten 10 s pieces gives 17 tasks of 10 s: ⌈17 / 4⌉ = 5 waves = **50 s** on the original 4 cores.

The straggler ratio (max / median = 10) is the number to look for in the Spark UI's task summary: when the max is many times the median, fix the data distribution before adding hardware.`,
      tests: [
        {
          name: 'makespan schedules tasks on the earliest free slot',
          code: md`import math
assert math.isclose(makespan([10] * 8, 4), 20), f"8 tasks of 10 s on 4 slots take 20 s, got {makespan([10] * 8, 4)}"
assert math.isclose(makespan([10] * 7 + [100], 4), 110), f"Expected 110 s, got {makespan([10] * 7 + [100], 4)}"
assert math.isclose(makespan([10] * 7 + [100], 8), 100), f"Expected 100 s on 8 slots, got {makespan([10] * 7 + [100], 8)}"
assert math.isclose(makespan([5, 1, 1, 1], 2), 5), f"Expected 5 s, got {makespan([5, 1, 1, 1], 2)}"`,
        },
        {
          name: 'split_evenly splits only long tasks into equal pieces',
          code: md`import math
got = split_evenly([10, 25, 3], 10)
assert len(got) == 5, f"Expected 25 to become three pieces (5 tasks in total), got {got}"
assert got[0] == 10 and got[-1] == 3, f"Short tasks must stay unchanged and in place, got {got}"
assert all(math.isclose(x, 25 / 3) for x in got[1:4]), f"The three pieces must be equal (25/3 each), got {got[1:4]}"
assert abs(sum(got) - 38) < 1e-9, "Splitting must not change the total work"`,
        },
        {
          name: 'splitting the hot task halves the stage time on 4 slots',
          code: md`import math
t = makespan(split_evenly([10] * 7 + [100], 10), 4)
assert math.isclose(t, 50), f"Expected 50 s after splitting, got {t}"`,
        },
        {
          name: 'straggler_ratio is max / median',
          code: md`import math
assert math.isclose(straggler_ratio([10] * 7 + [100]), 10), f"Expected 10, got {straggler_ratio([10] * 7 + [100])}"
assert math.isclose(straggler_ratio([2, 4, 6]), 1.5), f"Expected 1.5, got {straggler_ratio([2, 4, 6])}"`,
        },
      ],
    },
  },
};
