import type { Lesson } from '../../types';
import { md } from './md';

const partitionFilesJson = md`
[
  {"partition": "dt=2026-11-28", "path": "dt=2026-11-28/part-000.parquet", "size_mb": 140},
  {"partition": "dt=2026-11-28", "path": "dt=2026-11-28/part-001.parquet", "size_mb": 135},

  {"partition": "dt=2026-11-29", "path": "dt=2026-11-29/part-000.parquet", "size_mb": 4},
  {"partition": "dt=2026-11-29", "path": "dt=2026-11-29/part-001.parquet", "size_mb": 6},
  {"partition": "dt=2026-11-29", "path": "dt=2026-11-29/part-002.parquet", "size_mb": 5},
  {"partition": "dt=2026-11-29", "path": "dt=2026-11-29/part-003.parquet", "size_mb": 3},
  {"partition": "dt=2026-11-29", "path": "dt=2026-11-29/part-004.parquet", "size_mb": 120},
  {"partition": "dt=2026-11-29", "path": "dt=2026-11-29/part-005.parquet", "size_mb": 115},

  {"partition": "dt=2026-11-30", "path": "dt=2026-11-30/part-000.parquet", "size_mb": 45},
  {"partition": "dt=2026-11-30", "path": "dt=2026-11-30/part-001.parquet", "size_mb": 50},
  {"partition": "dt=2026-11-30", "path": "dt=2026-11-30/part-002.parquet", "size_mb": 40},
  {"partition": "dt=2026-11-30", "path": "dt=2026-11-30/part-003.parquet", "size_mb": 60},
  {"partition": "dt=2026-11-30", "path": "dt=2026-11-30/part-004.parquet", "size_mb": 55},
  {"partition": "dt=2026-11-30", "path": "dt=2026-11-30/part-005.parquet", "size_mb": 30},

  {"partition": "dt=2026-11-30/country=MT", "path": "dt=2026-11-30/country=MT/part-000.parquet", "size_mb": 1},
  {"partition": "dt=2026-11-30/country=MT", "path": "dt=2026-11-30/country=MT/part-001.parquet", "size_mb": 2}
]
`;

const compactCommon = md`
import json


def load_files(path="lake/partition_files.json"):
    with open(path) as f:
        return json.load(f)
`;

const compactStarter = md`
${''}`.concat(compactCommon, md`


def audit_partitions(files, small_file_mb=16, target_mb=128):
    """Return a dict mapping each partition to its health summary:
      {
        "file_count": int,
        "total_mb": int,
        "small_files": int,      # files strictly smaller than small_file_mb
        "status": "healthy" | "needs_compaction" | "over_partitioned",
      }
    """
    return {}


def plan_compaction(files, target_mb=128, small_file_mb=16):
    """For every partition with status 'needs_compaction', pack its files into compacted
    output batches (sorted by path, greedy sequential packing up to target_mb per batch).

    Return:
      {
        "batches": {partition: [[path, ...], ...]},
        "files_before": int,   # files in compacted partitions before compaction
        "files_after": int,    # output files in compacted partitions after compaction
        "gets_saved": int,     # files_before - files_after
      }
    """
    return {}
`);

const compactSolution = md`
${''}`.concat(compactCommon, md`


def audit_partitions(files, small_file_mb=16, target_mb=128):
    """Audit each partition for small files and over-partitioning."""
    by_part = {}
    for f in files:
        by_part.setdefault(f["partition"], []).append(f)

    report = {}
    for part, items in sorted(by_part.items()):
        total_mb = sum(x["size_mb"] for x in items)
        small_files = sum(1 for x in items if x["size_mb"] < small_file_mb)
        file_count = len(items)
        avg_mb = total_mb / file_count

        if total_mb < small_file_mb:
            status = "over_partitioned"
        elif file_count > 1 and (small_files > 0 or avg_mb < target_mb / 2):
            status = "needs_compaction"
        else:
            status = "healthy"

        report[part] = {
            "file_count": file_count,
            "total_mb": total_mb,
            "small_files": small_files,
            "status": status,
        }
    return report


def plan_compaction(files, target_mb=128, small_file_mb=16):
    """Plan greedy sequential compaction batches for every partition that needs compaction."""
    audit = audit_partitions(files, small_file_mb=small_file_mb, target_mb=target_mb)
    by_part = {}
    for f in files:
        by_part.setdefault(f["partition"], []).append(f)

    batches = {}
    files_before = 0
    files_after = 0

    for part, info in sorted(audit.items()):
        if info["status"] != "needs_compaction":
            continue
        items = sorted(by_part[part], key=lambda x: x["path"])
        part_batches = []
        current_paths = []
        current_mb = 0
        for item in items:
            if current_paths and current_mb + item["size_mb"] > target_mb:
                part_batches.append(current_paths)
                current_paths = [item["path"]]
                current_mb = item["size_mb"]
            else:
                current_paths.append(item["path"])
                current_mb += item["size_mb"]
        if current_paths:
            part_batches.append(current_paths)

        batches[part] = part_batches
        files_before += len(items)
        files_after += len(part_batches)

    return {
        "batches": batches,
        "files_before": files_before,
        "files_after": files_after,
        "gets_saved": files_before - files_after,
    }
`);

const lesson: Lesson = {
  id: 'p4-compression-and-file-sizing',
  title: 'Compression codecs, partitioning and the small-files problem',
  summary:
    'How compression codecs trade CPU for I/O, why splittability matters, why thousands of tiny files cripple data lakes, and how partitioning and compaction keep queries fast.',
  minutes: 75,
  objectives: [
    'Compare Snappy, Zstd, Gzip, LZ4 and Bzip2 by compression ratio, speed and splittability',
    'Explain why Parquet + Gzip/Zstd is splittable even though raw .csv.gz is not',
    'Diagnose the small-files problem and explain why 128 MB–512 MB is the sweet spot for object storage',
    'Design Hive-style partition keys that enable partition pruning without causing over-partitioning',
    'Implement a partition health auditor and compaction batch planner in Python',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## Why compression and file layout can make or break a data lake

Picking Parquet is only half the battle. Two engineers can store the exact same 100 GB dataset in Parquet on S3 and get a **50× difference in query time**:

- Engineer A writes **500 files of ~200 MB** each, compressed with **Zstd**, partitioned by \`order_date\`. A 7-day query touches ~10 files and finishes in **1.5 seconds**.
- Engineer B's streaming job writes **120,000 files of ~800 KB** each, partitioned by \`order_date/country/hour\`. The same 7-day query spends **75 seconds** just listing directories, making 120,000 HTTP \`GET\` requests, and parsing 120,000 tiny Parquet footers!

This lesson teaches the three physical-storage knobs every data engineer tunes: **compression codecs**, **file sizing (compaction)**, and **partitioning**.

## Compression codecs: the speed vs size trade-off

Compression trades CPU cycles for fewer bytes stored on disk and transferred over the network. Because reading from cloud object storage (S3/GCS) is much slower than modern CPUs, **fast compression almost always speeds up queries** — you spend a few milliseconds decompressing to save seconds of network I/O.

| Codec | Compression ratio | Decompression speed | Splittable (raw text)? | Best use in 2026 |
|---|---|---|---|---|
| **Zstd (Zstandard)** | High (near Gzip, tunable levels 1–22) | Very fast | No (raw) / **Yes inside Parquet** | **Modern default** for Parquet, Iceberg, Delta and cold/warm data |
| **Snappy** | Moderate | Very fast | No (raw) / **Yes inside Parquet** | Long-time Parquet default (still the default in several writers); hot compute clusters prioritising minimal CPU |
| **LZ4** | Low–moderate | Ultra-fast | No (raw) / **Yes inside Parquet** | Spark shuffle spills, Kafka wire compression, ultra-low-latency pipelines |
| **Gzip** | High | Slow | **No** | Archival text logs, HTTP APIs, interoperability when Zstd is unavailable |
| **Bzip2** | Very high | Very slow | Yes (block-based) | Rare today — largely superseded by Zstd |

### Splittability: the hidden trap of \`.csv.gz\`
Suppose a partner drops a single **10 GB \`events.csv.gz\`** file into S3 and you have a 16-core machine (or a 10-node Spark cluster). You expect 16 cores to read 16 slices of the file in parallel.

**They cannot.** A raw Gzip stream has no internal seek boundaries — byte 5,000,000,000 depends on the compression dictionary built from bytes 0 through 4,999,999,999. **One single core** must decompress the entire 10 GB serially while the other 15 cores sit idle!

Why doesn't this happen with **Parquet + Gzip** or **Parquet + Zstd**? Because Parquet does **not** compress the whole file as one stream. It compresses each **data page inside each row group independently** (the page size is a writer setting; the Parquet documentation describes it as a trade-off between point-lookup speed and metadata/compression efficiency) and records the exact byte offsets in the file footer. Every worker can jump straight to its assigned Row Group and decompress pages in parallel!

> **Practical default for 2026:** use **Parquet + Zstd (level 3)** for almost all analytical storage — you usually get Gzip-like storage savings (clearly smaller than Snappy; measure on your own data, because the gain depends heavily on the columns) at decompression speed close to Snappy's, with full row-group splittability. Defaults lag behind this advice: DuckDB's documentation says its Parquet writer uses Snappy unless you pass \`COMPRESSION zstd\`, so set the codec explicitly.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-gzip-splittable',
          prompt: 'Why does a 16-worker cluster process a single 8 GB `orders.csv.gz` file using only 1 worker, while an 8 GB `orders.parquet` file compressed with Zstd uses all 16 workers?',
          options: [
            'Zstd files are always split into 16 separate objects by S3',
            'Raw Gzip is a single continuous stream with no seek boundaries, whereas Parquet compresses pages independently inside each Row Group and indexes their offsets in the footer',
            'CSV files cannot be read by distributed clusters',
            'Gzip is a columnar codec while Zstd is row-oriented',
          ],
          answer: 1,
          explanation:
            'Container format matters! Raw `.csv.gz` is non-splittable, forcing single-threaded decompression. Parquet compresses individual pages inside row groups, so any codec (Snappy, Zstd, Gzip) inside Parquet remains splittable across row groups.',
          tags: ['compression', 'splittability', 'parquet'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-codec-choice',
          prompt: 'Which codec gives the best all-around balance of high compression ratio and fast decompression speed for modern Parquet / Iceberg tables?',
          options: ['Uncompressed', 'Zstd (Zstandard)', 'Bzip2', 'Plain text'],
          answer: 1,
          explanation:
            '**Zstd** delivers near-Gzip compression ratios at speeds close to Snappy, cutting both S3 storage bills and query scan I/O without bottlenecking CPU.',
          tags: ['compression'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## The small-files problem and target file sizing

Object stores like Amazon S3, Google Cloud Storage and S3-compatible stores such as RustFS are **not** local SSDs. Every object read requires an HTTP request with ~10–50 ms of network round-trip latency, plus per-request API charges (\`LIST\` and \`GET\`). For Parquet files, each file also requires a separate footer read and creates a separate task in query engines like Spark, Trino or DuckDB.

Compare reading **1 GB of orders** in two layouts:

| Layout | Files | HTTP GETs (data + footers) | Overhead | Parquet compression quality |
|---|---|---|---|---|
| **Tiny files (100 KB each)** | 10,000 | 20,000+ requests | Minutes of \`LIST\` + request latency + scheduling overhead | Terrible — dictionaries and RLE barely build over a few hundred rows |
| **Right-sized (256 MB each)** | 4 | ~8 requests | Milliseconds | Excellent — rich dictionaries, tight row-group stats |

Where do small files come from? Usually **frequent micro-batch or streaming ingestion** (writing a new file every 60 seconds = 1,440 tiny files per day) or **over-partitioning**.

### Target file sizes and compaction
- **Sweet spot:** **128 MB to 512 MB** compressed per Parquet file (up to 1 GB on multi-terabyte tables). Files below ~16 MB are "small files"; files above ~2 GB limit parallelism on smaller engines.
- **Compaction** (also called *bin-packing* or *coalescing*) is a scheduled maintenance job that reads dozens or thousands of tiny files in a partition and rewrites them into a handful of 128–256 MB files, swapping them atomically (trivial in Iceberg/Delta via \`rewrite_data_files\` / \`OPTIMIZE\`).

\`\`\`mermaid
flowchart LR
  subgraph Before["Before compaction (dt=2026-11-30: 1,440 tiny files)"]
    f1["part-0001 (0.2 MB)"]
    f2["part-0002 (0.3 MB)"]
    f3["... 1,437 more ..."]
    f4["part-1440 (0.2 MB)"]
  end
  C["Compaction job<br/>(bin-pack to ~128–256 MB)"]
  subgraph After["After compaction (2 optimal files)"]
    g1["compacted-000 (180 MB)"]
    g2["compacted-001 (175 MB)"]
  end
  Before --> C --> After
\`\`\`

## Partitioning (and how not to overdo it)

**Partitioning** splits a table's files into subdirectories by the value of one or more low-cardinality columns — most famously **Hive-style partitioning**:

\`\`\`text
s3://pinecart-lake/silver/orders/
├── order_date=2026-11-28/
│   ├── part-000.parquet   (140 MB)
│   └── part-001.parquet   (135 MB)
├── order_date=2026-11-29/
│   └── part-000.parquet   (253 MB)
└── order_date=2026-11-30/
    ├── part-000.parquet   (145 MB)
    └── part-001.parquet   (135 MB)
\`\`\`

When a query runs \`WHERE order_date = '2026-11-30'\`, the engine performs **partition pruning**: it ignores the \`2026-11-28\` and \`2026-11-29\` folders completely — zero files listed, zero footers read.

### The over-partitioning trap
Partitioning is so helpful that beginners partition by *everything*: \`year/month/day/hour/country/channel\`. Do the math for PineCart:

- 365 days × 24 hours × 30 countries × 5 channels = **1,314,000 partitions per year!**
- Even if PineCart generates 500 GB/year, each partition averages **380 KB** — you just manufactured a catastrophic small-files problem!

**Three rules for choosing partition keys:**
1. **Pick columns almost every query filters on** — usually a date (\`order_date\` or \`event_month\`), almost never a high-cardinality ID like \`customer_id\` or \`order_id\`.
2. **Each partition should hold at least ~128 MB–1 GB of data.** If a daily partition is only 3 MB, partition by **month** (or don't partition at all — a single sorted Parquet file with row-group min/max stats is faster!).
3. **Prefer sorting/clustering for secondary filters.** Partition by \`order_date\`, then *sort* rows inside each day's file by \`country\` so Parquet min/max predicate pushdown handles \`WHERE country = 'DE'\` without exploding directory count.
`,
    },
    {
      type: 'callout',
      tone: 'warning',
      title: 'Keep local experiments light on 8 GB laptops',
      md: md`
When experimenting locally on a MacBook Air or an 8 GB Linux laptop, test compression and compaction on **10–50 MB sample slices** with Python's \`gzip\`/\`zstandard\` or DuckDB (\`COPY (SELECT ...) TO 'out.parquet' (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 100000);\`) rather than pulling multi-gigabyte production dumps into RAM. Both macOS (\`brew install duckdb\`) and Ubuntu/Debian (\`curl -fsSL https://install.duckdb.org | sh\`) run DuckDB natively in under 50 MB of RAM.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-overpartitioning',
          prompt: 'PineCart\'s `orders` table is 40 GB total across 2 years (~55 MB/day) and spans 35 countries. A teammate proposes partitioning by `order_date` AND `country`. What will happen?',
          options: [
            'Every query becomes 35× faster with no downside',
            'Each partition averages ~1.5 MB (over-partitioning), creating ~25,000 tiny files that hurt listing, footer I/O and compression',
            'Parquet refuses to write more than 10 partitions',
            'Partition pruning stops working on dates',
          ],
          answer: 1,
          explanation:
            '55 MB/day ÷ 35 countries ≈ 1.5 MB per partition (and tiny countries like Malta will have KB-sized files). Partitioning by **month** (≈ 1.6 GB/month) and **sorting** inside each file by `(order_date, country)` gives fast pruning with optimal ~256 MB files.',
          tags: ['partitioning', 'small-files'],
        },
        {
          kind: 'fill',
          id: 'p4-q-compaction-term',
          prompt: 'The maintenance process of rewriting many tiny files in a data lake partition into fewer target-sized (~128–512 MB) files is called ___.',
          answers: [['compaction', 'bin-packing', 'bin packing']],
          explanation:
            '**Compaction** (or bin-packing) merges small files from streaming or frequent micro-batches into optimal analytical files, cutting object-storage `LIST`/`GET` overhead and improving columnar compression.',
          tags: ['small-files', 'compaction'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p4-ex-compaction-planner',
        title: 'Audit partitions and plan small-file compaction',
        difficulty: 'intermediate',
        tags: ['small-files', 'compaction', 'partitioning', 'python-dicts'],
        files: { 'lake/partition_files.json': partitionFilesJson },
        prompt: md`
\`lake/partition_files.json\` lists the Parquet files currently sitting in four PineCart lake partitions (\`partition\`, \`path\`, \`size_mb\`).

Implement two functions:

1. **\`audit_partitions(files, small_file_mb=16, target_mb=128)\`** — groups files by \`partition\` and returns \`{partition: {"file_count": int, "total_mb": int, "small_files": int, "status": str}}\`:
   - \`small_files\`: number of files with \`size_mb < small_file_mb\`.
   - \`status\`:
     - \`"over_partitioned"\` if \`total_mb < small_file_mb\` (even compacting the entire partition into 1 file still leaves a tiny file — the partition key itself is too granular!).
     - \`"needs_compaction"\` otherwise, if \`file_count > 1\` AND (\`small_files > 0\` OR average file size \`total_mb / file_count < target_mb / 2\`).
     - \`"healthy"\` otherwise.

2. **\`plan_compaction(files, target_mb=128, small_file_mb=16)\`** — for every partition whose status is \`"needs_compaction"\`, sort its files by \`path\` and pack them sequentially into output batches so that adding the next file stays \`<= target_mb\` (if a single file exceeds \`target_mb\`, it goes into a batch of its own). Return:
   - \`"batches"\`: \`{partition: [[path, ...], ...]}\` (only compacted partitions)
   - \`"files_before"\`: total input files across the compacted partitions
   - \`"files_after"\`: total output batches across the compacted partitions
   - \`"gets_saved"\`: \`files_before - files_after\`
`,
        starter: compactStarter,
        hints: [
          'Group records with `by_part.setdefault(f["partition"], []).append(f)`. Check `total_mb < small_file_mb` FIRST so `dt=2026-11-30/country=MT` (total 3 MB) is marked `"over_partitioned"`, not `"needs_compaction"`.',
          'For `"needs_compaction"`, `dt=2026-11-29` has 4 small files (<16 MB) alongside two big files, and `dt=2026-11-30` has 6 medium files averaging 46.7 MB (< 64 MB = `target_mb / 2`). Both need compaction.',
          'In `plan_compaction`, iterate over `items = sorted(by_part[part], key=lambda x: x["path"])`. Maintain `current_paths` and `current_mb`: if `current_paths` is non-empty and `current_mb + item["size_mb"] > target_mb`, flush `current_paths` to `part_batches` and start a fresh batch with `[item["path"]]`.',
          'Do not forget to append the final `current_paths` after the loop ends, and track `files_before += len(items)` and `files_after += len(part_batches)`.',
        ],
        solution: compactSolution,
        solutionExplanation: md`
This planner illustrates two distinct real-world storage fixes:

- **\`dt=2026-11-28\` (2 files × ~138 MB):** already \`healthy\` — skipping it avoids wasting compute rewriting good files.
- **\`dt=2026-11-29\` (6 files: 4, 6, 5, 3, 120, 115 MB) & \`dt=2026-11-30\` (6 files: 45, 50, 40, 60, 55, 30 MB):** both \`needs_compaction\`. Sequential bin-packing merges \`2026-11-29\` from 6 files into **3** (\`[4,6,5,3]\`, \`[120]\`, \`[115]\`) and \`2026-11-30\` from 6 files into **3** (\`[45,50]\`, \`[40,60]\`, \`[55,30]\`) — cutting 12 files down to 6 (**6 fewer HTTP GETs** and fewer footers per query).
- **\`dt=2026-11-30/country=MT\` (3 MB total):** marked \`over_partitioned\`. Compaction alone cannot fix a 3 MB partition — the fix is architectural: drop \`country\` from the partition key and sort by \`country\` inside the daily partition instead.

Open table formats like Apache Iceberg (\`rewrite_data_files\`) and Delta Lake (\`OPTIMIZE\`) run this exact bin-packing algorithm automatically in the background while keeping concurrent readers isolated from half-rewritten files.
`,
        tests: [
          {
            name: 'classifies healthy, needs_compaction and over_partitioned partitions accurately',
            code: md`
report = audit_partitions(load_files())
assert report["dt=2026-11-28"]["status"] == "healthy", f"dt=2026-11-28 should be healthy, got {report['dt=2026-11-28']}"
assert report["dt=2026-11-29"]["status"] == "needs_compaction", f"dt=2026-11-29 has 4 small files: {report['dt=2026-11-29']}"
assert report["dt=2026-11-29"]["small_files"] == 4
assert report["dt=2026-11-30"]["status"] == "needs_compaction", f"dt=2026-11-30 avg 46.7MB < 64MB: {report['dt=2026-11-30']}"
assert report["dt=2026-11-30/country=MT"]["status"] == "over_partitioned", f"3 MB total must be over_partitioned: {report['dt=2026-11-30/country=MT']}"
`,
          },
          {
            name: 'packs needs_compaction partitions into target-sized batches and leaves others untouched',
            code: md`
plan = plan_compaction(load_files(), target_mb=128, small_file_mb=16)
assert sorted(plan["batches"]) == ["dt=2026-11-29", "dt=2026-11-30"], f"wrong compacted partitions: {sorted(plan['batches'])}"
assert plan["batches"]["dt=2026-11-29"] == [
    ["dt=2026-11-29/part-000.parquet", "dt=2026-11-29/part-001.parquet", "dt=2026-11-29/part-002.parquet", "dt=2026-11-29/part-003.parquet"],
    ["dt=2026-11-29/part-004.parquet"],
    ["dt=2026-11-29/part-005.parquet"],
], f"unexpected batches for 2026-11-29: {plan['batches']['dt=2026-11-29']}"
assert plan["batches"]["dt=2026-11-30"] == [
    ["dt=2026-11-30/part-000.parquet", "dt=2026-11-30/part-001.parquet"],
    ["dt=2026-11-30/part-002.parquet", "dt=2026-11-30/part-003.parquet"],
    ["dt=2026-11-30/part-004.parquet", "dt=2026-11-30/part-005.parquet"],
], f"unexpected batches for 2026-11-30: {plan['batches']['dt=2026-11-30']}"
`,
          },
          {
            name: 'calculates files_before, files_after and gets_saved correctly',
            code: md`
plan = plan_compaction(load_files(), target_mb=128, small_file_mb=16)
assert plan["files_before"] == 12, f"expected 12 input files, got {plan['files_before']}"
assert plan["files_after"] == 6, f"expected 6 output files, got {plan['files_after']}"
assert plan["gets_saved"] == 6, f"expected 6 GETs saved, got {plan['gets_saved']}"
`,
          },
          {
            name: 'handles a single file larger than target_mb cleanly',
            code: md`
custom = [
    {"partition": "p1", "path": "p1/a.parquet", "size_mb": 5},
    {"partition": "p1", "path": "p1/b.parquet", "size_mb": 200},
    {"partition": "p1", "path": "p1/c.parquet", "size_mb": 10},
]
plan = plan_compaction(custom, target_mb=128, small_file_mb=16)
assert plan["batches"]["p1"] == [["p1/a.parquet"], ["p1/b.parquet"], ["p1/c.parquet"]]
assert plan["gets_saved"] == 0
`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## How data teams use this at work

- **Automate compaction.** Streaming pipelines land small files every minute for low latency; an asynchronous nightly or hourly maintenance job compacts yesterday's/last hour's files into 128–256 MB Parquet files and expires old snapshots.
- **Monitor file count alongside row count.** A sudden jump from 10 files/day to 10,000 files/day (often caused by a Spark job writing with \`spark.sql.shuffle.partitions = 200\` on every micro-batch) is caught early by storage observability.
- **Let modern engines manage partitions when possible.** Snowflake uses automatic micro-partitions (50–500 MB uncompressed), BigQuery supports date partitioning + clustering on up to 4 columns, and Apache Iceberg offers **hidden partitioning** so queries filter on raw timestamps without knowing the directory layout — you will see why in the next lesson.
`,
    },
  ],
  commonMistakes: [
    'Compressing multi-gigabyte CSV or JSON files with Gzip and wondering why distributed jobs run on a single core (non-splittable).',
    'Partitioning by high-cardinality columns like `customer_id`, `order_id` or `timestamp`, creating millions of tiny files.',
    'Leaving streaming ingestion without a compaction schedule so query performance degrades steadily every week.',
    'Thinking "smaller files = faster reads" — on object storage, per-request latency and footer overhead dominate once files drop below ~16 MB.',
    'Using legacy Snappy or uncompressed Parquet everywhere when Zstd offers significantly smaller files at nearly identical read speed.',
  ],
  troubleshooting: [
    {
      problem: 'Over-partitioned partition `dt=2026-11-30/country=MT` gets marked `needs_compaction` instead of `over_partitioned`.',
      fix: 'Check `total_mb < small_file_mb` BEFORE checking `small_files > 0` — if even the whole partition sums to less than 16 MB, compaction cannot fix it.',
    },
    {
      problem: 'The last batch in a partition is missing from `plan_compaction`.',
      fix: 'After iterating through all files in a partition, append the remaining `current_paths` if non-empty.',
    },
    {
      problem: 'Batches are packed in the wrong order.',
      fix: 'Sort the partition\'s files by `item["path"]` before packing sequentially.',
    },
  ],
  references: [
    { title: 'Zstandard (Zstd) Compression Algorithm', url: 'https://meta.github.io/zstd/', publisher: 'Meta Open Source' },
    { title: 'Apache Parquet Compression & Encodings', url: 'https://parquet.apache.org/docs/file-format/data-pages/compression/', publisher: 'Apache Software Foundation' },
    { title: 'Apache Iceberg — Maintenance & Compaction', url: 'https://iceberg.apache.org/docs/latest/maintenance/', publisher: 'Apache Software Foundation' },
    { title: 'DuckDB — Parquet Export & Compression Options', url: 'https://duckdb.org/docs/2.0/data/parquet/overview', publisher: 'DuckDB Foundation' },
    { title: 'Best Practices Design Patterns: Optimizing Amazon S3 Performance', url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html', publisher: 'Amazon Web Services' },
  ],
};

export default lesson;
