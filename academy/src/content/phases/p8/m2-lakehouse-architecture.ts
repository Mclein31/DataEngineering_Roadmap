import type { Module } from '../../types';

export const m2LakehouseArchitecture: Module = {
  id: 'p8-m2-lakehouse-architecture',
  title: 'Lakehouse Architecture & Open Table Formats',
  summary:
    'Bring full ACID transactions, snapshot isolation, time travel, and multi-engine interoperability to cloud object storage using Apache Iceberg (v2/v3), Delta Lake & UniForm, Apache Hudi, and REST Catalogs.',
  objectives: [
    'Explain why raw Hive-style Parquet data lakes fail ACID guarantees and slow down query planning at scale.',
    'Trace Apache Iceberg’s 5-layer metadata tree, hidden partitioning, partition evolution, v2 delete files vs. v3 binary deletion vectors and row lineage, and snapshot maintenance.',
    'Reconstruct table state from a Delta Lake transaction log, compare Z-ORDER with Liquid Clustering, explain Delta UniForm and Apache Hudi, and choose the right format for a given ecosystem.',
    'Operate a local Iceberg lakehouse on macOS or Linux (8 GB RAM friendly) using DuckDB, PyIceberg, RustFS (a local S3 store), and an Iceberg REST Catalog (such as Apache Polaris).',
  ],
  lessons: [
    {
      id: 'p8-m2-l1-iceberg-internals',
      title: 'Why Open Table Formats Exist & Apache Iceberg Deep Dive (v2 & v3)',
      summary:
        'Understand ACID on object storage through Apache Iceberg’s metadata hierarchy, time travel, hidden partitioning, partition evolution, v3 deletion vectors, and table compaction.',
      minutes: 50,
      tier: 'browser',
      objectives: [
        'Diagnose the four fatal flaws of legacy Hive-style data lakes on S3/GCS/ADLS.',
        'Walk through every layer of Apache Iceberg’s metadata tree: Catalog pointer, metadata.json, Manifest List, Manifest File, and Data File.',
        'Design Iceberg hidden partitioning and zero-rewrite partition evolution, and explain how manifest column bounds eliminate S3 LIST calls.',
        'Contrast Copy-on-Write vs. Merge-on-Read, Iceberg v2 delete files vs. Iceberg v3 Binary Deletion Vectors and Row Lineage, and execute table maintenance safely.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Raw Data Lakes Needed Open Table Formats

In 2018, **Northstar Commerce** saved hundreds of thousands of dollars by dumping Parquet files into an S3 bucket arranged in Hive directories (\`s3://northstar-lake/orders/year=2025/month=11/day=24/\`). Within a year, the data team spent half its week cleaning up broken dashboards:

1. **No ACID transactions (Dirty Reads):** A Spark job writing 400 Parquet files into \`day=24/\` crashed at file #217. Every BI query running at that moment silently read half a day’s orders — and retrying the job created duplicate files unless the engineer risked an unsafe \`DELETE\`-then-\`INSERT\` window where readers saw *zero* rows!
2. **Broken concurrency:** Two pipelines appending or updating the same partition stepped on each other with no optimistic concurrency control (OCC).
3. **Slow S3 \`LIST\` planning:** A Hive table is defined merely as *whatever files happen to live under a prefix*. Planning a query over 5 years of hourly partitions forced engines to make thousands of paginated S3 \`LIST\` HTTP calls — sometimes taking **minutes before reading a single byte of data**.
4. **Rigid physical partitioning:** When \`orders\` grew 20x and needed daily instead of monthly partitions, changing the directory structure required **rewriting terabytes of historical Parquet files** and updating every downstream SQL query!

**Open Table Formats (OTFs)** — Apache Iceberg, Delta Lake, and Apache Hudi — solve all four problems by **decoupling the physical file format (Parquet/ORC) from the logical table state**. A table is no longer "a folder of files"; it is an **immutable, versioned metadata graph** committed atomically via Compare-And-Swap (CAS).

**When NOT to use an Open Table Format:** If you have a tiny static lookup CSV (< 10 MB), an ephemeral scratch dataset deleted at the end of a script, or a sub-10ms OLTP transactional workload (use PostgreSQL for OLTP point lookups and high-concurrency single-row updates!).

---

## Apache Iceberg’s 5-Layer Metadata Tree

Apache Iceberg was engineered at Netflix specifically to eliminate Hive’s reliance on filesystem listings and directory layouts. Every table state is represented by five crisp layers:

\`\`\`mermaid
flowchart TD
    Cat["1. Iceberg Catalog (Atomic CAS Pointer -> v4.metadata.json)"] --> Meta["2. Table Metadata JSON (v4.metadata.json: schemas, partition-specs, snapshots, refs)"]
    Meta --> ML3["3a. Snapshot 301 Manifest List (Avro - historical)"]
    Meta --> ML4["3b. Snapshot 302 Manifest List (Avro - current)"]
    ML4 --> M1["4a. Manifest File A (Avro: file paths, record counts, column min/max bounds)"]
    ML4 --> M2["4b. Manifest File B (Avro: file paths, record counts, column min/max bounds)"]
    M1 --> D1["5a. data-001.parquet"]
    M1 --> D2["5b. data-002.parquet"]
    M2 --> D3["5c. data-003.parquet"]
\`\`\`

1. **Catalog Pointer:** Holds a single atomic pointer per table: \`northstar.orders -> s3://.../metadata/v4.metadata.json\`. A commit succeeds **only** if the catalog’s Compare-And-Swap confirms no concurrent writer moved the pointer from \`v3\` first (Optimistic Concurrency Control).
2. **Table Metadata File (\`vN.metadata.json\`):** JSON document storing table UUID, format version (\`1\`, \`2\`, or \`3\`), schema history (columns tracked by immutable **integer field IDs**, so renaming a column is an instant metadata-only operation!), partition specs, sort orders, the full **snapshot list**, \`current-snapshot-id\`, and named branches/tags (\`refs\`).
3. **Manifest List (\`snap-<id>.avro\`):** One file per snapshot. Lists every Manifest File belonging to that snapshot, along with **partition-value lower/upper summary bounds** so engines skip whole manifest files immediately.
4. **Manifest File (\`*-m0.avro\`):** Lists individual Parquet data files (and delete files), including **per-column lower/upper bounds, null counts, and row counts**. Engines prune files **without ever calling S3 \`LIST\` or reading a single Parquet footer**!
5. **Data Files (Parquet / ORC / Avro):** Immutable columnar files on S3/GCS/Azure or a local S3 store such as RustFS. Because old snapshots still point to old data files, **readers never block writers and writers never block readers (Snapshot Isolation)**.

### Time Travel, Rollback & Write-Audit-Publish (WAP)

Because snapshots are immutable:
- **Time Travel:** Query the exact state of \`orders\` as of last Friday at 17:00 (\`SELECT * FROM lake.orders TIMESTAMP AS OF '2026-11-27 17:00:00'\` or \`VERSION AS OF 301\`).
- **Instant Rollback:** If a buggy ETL deploy writes bad totals in Snapshot 302, roll back to Snapshot 301 in **< 50 milliseconds** (just a pointer swap — zero data copied!).
- **Branches & Tags (WAP Pattern):** Write nightly batch loads to an isolated Iceberg branch \`audit_20261202\`, run automated data-quality assertions against that branch, and atomically fast-forward \`main\` only if every check passes!

### Worked Trace: How 12,000 Parquet Files Prune to 3 Files With Zero S3 \`LIST\` Calls

Suppose Northstar’s \`lake.orders\` table holds **12,000 Parquet files** across 4 years, and a BI dashboard runs:
\`\`\`sql
SELECT SUM(amount) FROM lake.orders
WHERE order_ts >= TIMESTAMP '2026-11-15 00:00:00'
  AND order_ts <  TIMESTAMP '2026-11-17 00:00:00'
  AND region = 'EMEA';
\`\`\`
Watch how Trino or DuckDB plans that scan in **< 80 ms**:
1. **Catalog → Metadata JSON:** Fetches \`v4.metadata.json\` (\~50 KB) and reads \`current-snapshot-id = 302\`.
2. **Manifest List Pruning:** Reads \`snap-302.avro\`, checking partition summary bounds for the 24 manifest files. Because \`order_ts\` is partitioned by \`month(order_ts)\`, **23 of 24 manifests** (all months outside \`2026-11\`) are skipped immediately!
3. **Manifest File Column-Bounds Pruning:** Reads the single surviving manifest file (\~180 KB), which lists 500 Parquet files for November 2026. Using embedded per-file \`lower_bounds\` / \`upper_bounds\` for \`order_ts\` and \`region\`, it eliminates 497 files whose min/max dates don’t touch Nov 15–16 or whose region range excludes \`'EMEA'\`.
4. **Targeted S3 \`GET\`s:** Only **3 Parquet files** are opened with HTTP byte-range \`GET\` requests — **zero S3 \`LIST\` API calls**!

### Real-World Application: Write-Audit-Publish (WAP) on Airflow + Spark

In production, Northstar never lets an unverified batch job write straight to \`main\`. Instead, the nightly Spark job sets \`spark.wap.branch = audit_2026_12_02\`, writes new partitions to that hidden Iceberg branch, runs Soda/dbt assertions (e.g., \`no NULL order_id\`, \`SUM(amount) > 0\`), and only runs \`CALL catalog.system.fast_forward('northstar.orders', 'main', 'audit_2026_12_02')\` if every gate passes. If a test fails, customers querying \`main\` never see a single bad row!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m2-l1-q1',
              prompt:
                'How does Apache Iceberg achieve atomic multi-file commits on cloud object storage (like S3) without holding distributed locks across query engines?',
              options: [
                'By running `aws s3 mv` sequentially on every Parquet file into a `live/` folder.',
                'By writing new Parquet files, manifests, a manifest list, and a new `vN.metadata.json` first, then performing an atomic Compare-And-Swap (CAS) on the catalog pointer.',
                'By pausing all readers until a Hive Metastore table lock expires.',
                'By concatenating all rows into a single JSON log file.',
              ],
              answer: 1,
              explanation:
                'Iceberg writers write all new immutable files (data, manifests, manifest list, and next metadata JSON) out-of-band, then atomically swap the single catalog pointer from `vN-1` to `vN` via CAS. If another writer committed first, CAS fails and the writer retries cleanly.',
              tags: ['iceberg-architecture', 'acid'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Hidden Partitioning & Partition Evolution

In Hive, if you wanted date partitioning on \`order_ts\`, you had to add a redundant physical column \`order_date STRING\` and pray every analyst remembered to filter on *both* \`order_ts\` and \`order_date\`. Forgetting \`order_date\` triggered a silent full-table scan across petabytes!

**Iceberg Hidden Partitioning** stores the **transform relationship** directly in metadata:

\`\`\`sql
CREATE TABLE lake.northstar.orders (
    order_id    BIGINT,
    customer_id BIGINT,
    order_ts    TIMESTAMPTZ,
    region      STRING,
    amount      DECIMAL(10, 2)
)
USING iceberg
PARTITIONED BY (month(order_ts), bucket(16, customer_id))
TBLPROPERTIES ('format-version' = '3');
\`\`\`

Supported transforms include \`identity\`, \`year\`, \`month\`, \`day\`, \`hour\`, \`bucket(N, col)\`, and \`truncate(W, col)\`. Analysts simply query \`WHERE order_ts >= TIMESTAMP '2026-11-01 00:00:00'\` — Iceberg automatically derives the partition range and prunes non-matching manifests!

**Partition Evolution:** One year later, Northstar’s volume grows 10x and monthly partitions are too coarse. You run:
\`\`\`sql
ALTER TABLE lake.northstar.orders REPLACE PARTITION FIELD month(order_ts) WITH day(order_ts);
\`\`\`
Iceberg records a **new \`spec-id\`** in \`metadata.json\`. Historical Parquet files remain untouched under spec 0 (\`month\`), new writes use spec 1 (\`day\`), and queries transparently prune across *both* partition specs — **zero historical rewrite required**.

---

## Row-Level Updates: CoW vs. MoR, and Iceberg v2 vs. Iceberg v3

Object storage files are immutable, so how does Iceberg execute \`UPDATE\` and \`DELETE\`?

1. **Copy-on-Write (CoW):** Rewrites the entire affected Parquet data file without the deleted/old rows. **Fastest reads**, highest write amplification (bad for frequent small updates/CDC).
2. **Merge-on-Read (MoR):** Leaves the original Parquet file untouched and records only the deleted rows — fast writes, merged at read time.
   - **Iceberg Format Version 2 (v2):** Uses separate **Positional Delete Files** (recording \`(file_path, row_pos)\`) or **Equality Delete Files** (recording deleted key values). Under heavy CDC updates, thousands of small delete files accumulate, forcing readers to perform expensive sort-merge joins between data files and delete files!
   - **Iceberg Format Version 3 (v3):** Overhauls MoR with **Binary Deletion Vectors (DVs)** — compact **Roaring Bitmaps** stored inside **Puffin** files with **at most one DV per data file**, giving **O(1) bitmap lookups** during scans instead of sort-merge joins!
   - **Other major Iceberg v3 breakthroughs:**
     - **Row Lineage:** Durable per-row metadata (\`_row_id\` and \`_last_updated_sequence_number\`) surviving compaction so downstream incremental pipelines can read exact row-level changes without computing expensive full-table diffs!
     - **Extended Data Types:** Native \`variant\` (high-performance semi-structured JSON), \`timestamp_ns\` (nanosecond precision), \`geometry\`/\`geography\` (geospatial), and \`unknown\`.
     - **Column Default Values:** Initial and write defaults during schema evolution without rewriting old Parquet files.
     - **Table Encryption Keys & Multi-argument Transforms** built directly into the table spec.

---

### Choosing Copy-on-Write vs. Merge-on-Read in Practice

| Workload Pattern | Recommended Mode | Why |
|---|---|---|
| **Nightly append/overwrite Gold marts** | **Copy-on-Write (CoW)** | Infrequent writes; BI queries get peak scan speed with zero delete-file merging |
| **Continuous 1-minute CDC / GDPR \`UPDATE\` & \`DELETE\`** | **Merge-on-Read (MoR, v3 DVs)** | Rewriting 512 MB Parquet files on every 20-row CDC batch causes 100x write amplification; MoR writes fast small DVs compacted asynchronously |

---

## Essential Iceberg Table Maintenance

Snapshots and small streaming micro-batches do not clean themselves up automatically unless you schedule three maintenance procedures:

| Procedure | What It Does | Why You Must Run It |
|---|---|---|
| \`rewrite_data_files\` (Compaction) | Bin-packs or sorts small Parquet files into ~128–512 MB files and materializes pending delete files / DVs | Fixes the small-files problem and eliminates MoR read amplification |
| \`expire_snapshots\` | Removes old snapshot metadata pointers older than retention (e.g., 7 days) and deletes unreferenced data files | Reclaims S3 storage cost AND is **mandatory for GDPR erasure**! |
| \`remove_orphan_files\` | Scans the table prefix and deletes stray Parquet files left behind by crashed jobs that never committed to metadata | Stops silent storage leaks (always use a >= 3-day safety window so in-flight writers aren’t deleted!) |

\`\`\`sql
-- Weekly Spark / Iceberg maintenance runbook for northstar.orders
CALL catalog.system.rewrite_data_files(
  table => 'northstar.orders',
  strategy => 'sort',
  sort_order => 'customer_id ASC NULLS LAST',
  options => map('target-file-size-bytes', '268435456', 'delete-file-threshold', '5')
);

CALL catalog.system.rewrite_manifests('northstar.orders');

CALL catalog.system.expire_snapshots(
  table => 'northstar.orders',
  older_than => TIMESTAMP '2026-11-25 00:00:00',
  retain_last => 5
);

-- Safety rule: NEVER set older_than to NOW(); keep >= 72 hours for active writers!
CALL catalog.system.remove_orphan_files(
  table => 'northstar.orders',
  older_than => TIMESTAMP '2026-11-29 00:00:00'
);
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Upgrading Iceberg v2 → v3 Is Metadata-Only',
          md: 'Running `ALTER TABLE lake.northstar.orders SET TBLPROPERTIES (\'format-version\' = \'3\')` atomically upgrades table metadata without rewriting existing Parquet files — just verify every query engine reading the table (Spark, Trino, Flink, DuckDB, Snowflake) supports Iceberg v3 before flipping the switch.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m2-l1-q2',
              prompt:
                'How do Apache Iceberg v3 Binary Deletion Vectors improve Merge-on-Read (MoR) scan performance compared to Iceberg v2 positional delete files?',
              options: [
                'They rewrite every Parquet data file immediately on every single `DELETE`.',
                'They store a compact Roaring Bitmap (at most one per data file, inside a Puffin file), replacing multi-file sort-merge joins with direct O(1) bitmap lookups.',
                'They disable snapshot isolation during deletes.',
                'They move deleted rows into Apache Kafka automatically.',
              ],
              answer: 1,
              explanation:
                'Iceberg v3 replaces scattered v2 positional delete files with file-local Roaring Bitmap Deletion Vectors (at most one DV per data file inside Puffin files), eliminating expensive scan-time sort-merge joins and reducing read/compaction overhead.',
              tags: ['iceberg-v3', 'deletion-vectors'],
            },
            {
              kind: 'truefalse',
              id: 'p8-m2-l1-q3',
              prompt:
                'In Apache Iceberg, evolving a table’s partition spec from `month(order_ts)` to `day(order_ts)` requires rewriting all existing historical Parquet files before new queries can run.',
              answer: false,
              explanation:
                'False. Iceberg supports zero-rewrite partition evolution: historical manifests retain the old partition spec ID while new writes use the new spec ID, and query engines prune across both seamlessly.',
              tags: ['iceberg-partitioning'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p8-m2-l1-ex1',
            title: 'Apache Iceberg Metadata Tree, Time-Travel & Manifest Pruning Engine',
            difficulty: 'advanced',
            tags: ['iceberg-architecture', 'time-travel', 'manifest-pruning', 'expire-snapshots'],
            prompt: `Inside \`iceberg_warehouse/\`, we have simulated an Apache Iceberg table’s metadata tree as JSON files:
- \`iceberg_warehouse/metadata/v3.metadata.json\`: contains \`current-snapshot-id\`, \`snapshots\` (each with \`snapshot-id\`, \`timestamp-ms\`, \`manifest-list\`).
- Manifest list files (\`metadata/snap-*.json\`): each contains \`{"manifests": ["metadata/m1.json", ...]}\`.
- Manifest files (\`metadata/m*.json\`): each contains \`{"entries": [{"file_path": str, "record_count": int, "lower_bounds": {"order_date": "YYYY-MM-DD", "amount": float}, "upper_bounds": {"order_date": "YYYY-MM-DD", "amount": float}}, ...]}\`.

Write three Python functions (using stdlib \`json\` / \`os\`):
1. \`resolve_snapshot_at(metadata_path: str, as_of_ms: int) -> dict | None\`:
   Return the snapshot dict from \`snapshots\` with the **largest \`timestamp-ms\` <= \`as_of_ms\`** (Iceberg time travel!). Return \`None\` if no snapshot existed at or before \`as_of_ms\`.
2. \`plan_pruned_files(base_dir: str, metadata_path: str, as_of_ms: int, min_date: str, max_date: str, min_amount: float) -> list[str]\`:
   - Resolve the snapshot at \`as_of_ms\` (return \`[]\` if \`None\`).
   - Load its manifest list (path joined with \`base_dir\`) and every referenced manifest file.
   - **Prune files using manifest column bounds**: Keep a data file ONLY IF its \`[lower_bounds["order_date"], upper_bounds["order_date"]]\` interval overlaps \`[min_date, max_date]\` (i.e. \`upper_date >= min_date and lower_date <= max_date\`) **AND** \`upper_bounds["amount"] >= min_amount\`.
   - Return the sorted list of surviving unique \`file_path\` strings.
3. \`find_expirable_data_files(base_dir: str, metadata_path: str, expire_older_than_ms: int) -> list[str]\`:
   Simulate \`expire_snapshots(older_than => expire_older_than_ms)\`:
   - Retain every snapshot with \`timestamp-ms >= expire_older_than_ms\` **AND always retain the \`current-snapshot-id\`** even if its timestamp is older!
   - Collect all \`file_path\`s referenced by **expired** snapshots that are **NOT referenced by any retained snapshot**.
   - Return the sorted list of safely deletable \`file_path\` strings.`,
            files: {
              'iceberg_warehouse/metadata/v3.metadata.json': JSON.stringify(
                {
                  'format-version': 3,
                  'table-uuid': '9c12d441-03fe-4693-9a96-a0705ddf69c1',
                  'current-snapshot-id': 3003,
                  snapshots: [
                    { 'snapshot-id': 3001, 'timestamp-ms': 1700000000000, 'manifest-list': 'metadata/snap-3001.json' },
                    { 'snapshot-id': 3002, 'timestamp-ms': 1700100000000, 'manifest-list': 'metadata/snap-3002.json' },
                    { 'snapshot-id': 3003, 'timestamp-ms': 1700200000000, 'manifest-list': 'metadata/snap-3003.json' },
                  ],
                },
                null,
                2
              ),
              'iceberg_warehouse/metadata/snap-3001.json': JSON.stringify({ manifests: ['metadata/m1.json'] }),
              'iceberg_warehouse/metadata/snap-3002.json': JSON.stringify({ manifests: ['metadata/m1.json', 'metadata/m2.json'] }),
              'iceberg_warehouse/metadata/snap-3003.json': JSON.stringify({ manifests: ['metadata/m2.json', 'metadata/m3.json'] }),
              'iceberg_warehouse/metadata/m1.json': JSON.stringify({
                entries: [
                  {
                    file_path: 'data/p-2026-10-a.parquet',
                    record_count: 1000,
                    lower_bounds: { order_date: '2026-10-01', amount: 10.0 },
                    upper_bounds: { order_date: '2026-10-31', amount: 250.0 },
                  },
                  {
                    file_path: 'data/p-2026-11-old.parquet',
                    record_count: 500,
                    lower_bounds: { order_date: '2026-11-01', amount: 5.0 },
                    upper_bounds: { order_date: '2026-11-10', amount: 80.0 },
                  },
                ],
              }),
              'iceberg_warehouse/metadata/m2.json': JSON.stringify({
                entries: [
                  {
                    file_path: 'data/p-2026-11-b.parquet',
                    record_count: 1200,
                    lower_bounds: { order_date: '2026-11-11', amount: 25.0 },
                    upper_bounds: { order_date: '2026-11-20', amount: 600.0 },
                  },
                  {
                    file_path: 'data/p-2026-11-low.parquet',
                    record_count: 400,
                    lower_bounds: { order_date: '2026-11-12', amount: 5.0 },
                    upper_bounds: { order_date: '2026-11-18', amount: 45.0 },
                  },
                ],
              }),
              'iceberg_warehouse/metadata/m3.json': JSON.stringify({
                entries: [
                  {
                    file_path: 'data/p-2026-11-compacted.parquet',
                    record_count: 1500,
                    lower_bounds: { order_date: '2026-11-01', amount: 5.0 },
                    upper_bounds: { order_date: '2026-11-10', amount: 150.0 },
                  },
                  {
                    file_path: 'data/p-2026-12-a.parquet',
                    record_count: 900,
                    lower_bounds: { order_date: '2026-12-01', amount: 100.0 },
                    upper_bounds: { order_date: '2026-12-02', amount: 950.0 },
                  },
                ],
              }),
            },
            starter: `import json
import os


def resolve_snapshot_at(metadata_path: str, as_of_ms: int) -> dict | None:
    # TODO: find latest snapshot with timestamp-ms <= as_of_ms
    raise NotImplementedError


def plan_pruned_files(
    base_dir: str,
    metadata_path: str,
    as_of_ms: int,
    min_date: str,
    max_date: str,
    min_amount: float,
) -> list[str]:
    # TODO: traverse metadata -> manifest list -> manifests and prune via lower/upper bounds
    raise NotImplementedError


def find_expirable_data_files(
    base_dir: str, metadata_path: str, expire_older_than_ms: int
) -> list[str]:
    # TODO: identify files only referenced by expired snapshots (never delete files still used by retained snapshots!)
    raise NotImplementedError
`,
            hints: [
              'In `resolve_snapshot_at`, filter `meta["snapshots"]` for `s["timestamp-ms"] <= as_of_ms`, and return `max(eligible, key=lambda s: s["timestamp-ms"])` (or `None` if empty).',
              'Write a small helper `_load_snapshot_entries(base_dir, snap)` that loads `os.path.join(base_dir, snap["manifest-list"])`, loops over `"manifests"`, and collects every entry from each manifest file.',
              'In `find_expirable_data_files`, partition snapshots into `retained` (`timestamp-ms >= expire_older_than_ms` OR `snapshot-id == current-snapshot-id`) and `expired`. Return `sorted(expired_files - retained_files)`!',
            ],
            solution: `import json
import os


def _read_json(path: str) -> dict:
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def _snapshot_entries(base_dir: str, snap: dict) -> list[dict]:
    ml_path = os.path.join(base_dir, snap["manifest-list"])
    ml = _read_json(ml_path)
    entries: list[dict] = []
    for m_rel in ml.get("manifests", []):
        manifest = _read_json(os.path.join(base_dir, m_rel))
        entries.extend(manifest.get("entries", []))
    return entries


def resolve_snapshot_at(metadata_path: str, as_of_ms: int) -> dict | None:
    meta = _read_json(metadata_path)
    eligible = [s for s in meta.get("snapshots", []) if s["timestamp-ms"] <= as_of_ms]
    if not eligible:
        return None
    return max(eligible, key=lambda s: s["timestamp-ms"])


def plan_pruned_files(
    base_dir: str,
    metadata_path: str,
    as_of_ms: int,
    min_date: str,
    max_date: str,
    min_amount: float,
) -> list[str]:
    snap = resolve_snapshot_at(metadata_path, as_of_ms)
    if snap is None:
        return []

    kept: set[str] = set()
    for entry in _snapshot_entries(base_dir, snap):
        lb = entry["lower_bounds"]
        ub = entry["upper_bounds"]
        date_overlaps = ub["order_date"] >= min_date and lb["order_date"] <= max_date
        amount_possible = ub["amount"] >= min_amount
        if date_overlaps and amount_possible:
            kept.add(entry["file_path"])
    return sorted(kept)


def find_expirable_data_files(
    base_dir: str, metadata_path: str, expire_older_than_ms: int
) -> list[str]:
    meta = _read_json(metadata_path)
    current_id = meta["current-snapshot-id"]
    retained_files: set[str] = set()
    expired_files: set[str] = set()

    for snap in meta.get("snapshots", []):
        paths = {e["file_path"] for e in _snapshot_entries(base_dir, snap)}
        if snap["snapshot-id"] == current_id or snap["timestamp-ms"] >= expire_older_than_ms:
            retained_files.update(paths)
        else:
            expired_files.update(paths)

    return sorted(expired_files - retained_files)
`,
            solutionExplanation: `This exercise reproduces the exact query-planning and garbage-collection logic inside Iceberg engines (Spark, DuckDB, Trino, PyIceberg):
- **Zero S3 \`LIST\` calls:** Every single data file path comes straight from the manifest tree.
- **Column-bounds pruning:** For \`2026-11-05..2026-11-25\` and \`amount >= 100\`, \`p-2026-11-low.parquet\` is skipped purely because its manifest \`upper_bounds.amount = 45.0 < 100.0\` — we never even open the Parquet file!
- **Safe snapshot expiration:** When expiring snapshots older than \`1700150000000\` (removing snapshots 3001 and 3002), manifest \`m2.json\` is **shared** with current snapshot 3003! Subtracting \`retained_files\` from \`expired_files\` ensures only the unreferenced files from \`m1.json\` (\`p-2026-10-a.parquet\` and \`p-2026-11-old.parquet\`) are deleted.`,
            tests: [
              {
                name: 'resolves point-in-time snapshots accurately (time travel)',
                code: `meta = "iceberg_warehouse/metadata/v3.metadata.json"
assert resolve_snapshot_at(meta, 1699999999999) is None
s1 = resolve_snapshot_at(meta, 1700050000000)
assert s1 is not None and s1["snapshot-id"] == 3001, f"Expected 3001, got {s1}"
s2 = resolve_snapshot_at(meta, 1700100000000)
assert s2 is not None and s2["snapshot-id"] == 3002, f"Expected 3002, got {s2}"
s3 = resolve_snapshot_at(meta, 1700999999999)
assert s3 is not None and s3["snapshot-id"] == 3003, f"Expected 3003, got {s3}"`,
              },
              {
                name: 'prunes files using manifest date and amount bounds across snapshots',
                code: `base = "iceberg_warehouse"
meta = "iceberg_warehouse/metadata/v3.metadata.json"
# At snapshot 3002 (m1 + m2), Nov 5..25 & amount >= 100 -> only p-2026-11-b.parquet matches (old max=80, low max=45, oct outside range)
f_3002 = plan_pruned_files(base, meta, 1700150000000, "2026-11-05", "2026-11-25", 100.0)
assert f_3002 == ["data/p-2026-11-b.parquet"], f"Expected only p-2026-11-b.parquet, got {f_3002}"

# At snapshot 3003 (m2 + m3), Nov 5..25 & amount >= 100 -> compacted file (max=150) + b file (max=600)
f_3003 = plan_pruned_files(base, meta, 1700250000000, "2026-11-05", "2026-11-25", 100.0)
assert f_3003 == ["data/p-2026-11-b.parquet", "data/p-2026-11-compacted.parquet"], f"Got {f_3003}"`,
              },
              {
                name: 'identifies only unreferenced files when expiring old snapshots',
                code: `base = "iceberg_warehouse"
meta = "iceberg_warehouse/metadata/v3.metadata.json"
# Expiring snapshots older than 1700150000000 expires 3001 & 3002, retaining 3003 (m2 + m3)
# m2 files must NOT be deleted because 3003 still references m2!
exp = find_expirable_data_files(base, meta, 1700150000000)
assert exp == ["data/p-2026-10-a.parquet", "data/p-2026-11-old.parquet"], f"Got {exp}"
# Even if cutoff is after current snapshot, current snapshot must ALWAYS be retained!
exp_future = find_expirable_data_files(base, meta, 1900000000000)
assert exp_future == ["data/p-2026-10-a.parquet", "data/p-2026-11-old.parquet"], f"Must protect current snapshot; got {exp_future}"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Running `remove_orphan_files` with `older_than` set to "now" (0 minutes), deleting Parquet files currently being written by active streaming/batch jobs!',
        'Assuming `DELETE FROM iceberg_table` immediately frees S3 space or satisfies GDPR erasure — historical snapshots still point to the old data files until `expire_snapshots` runs.',
        'Over-partitioning by high-cardinality columns like `identity(customer_id)`, creating millions of 5 KB Parquet files and giant manifest trees.',
      ],
      troubleshooting: [
        {
          problem: 'Concurrent Spark/Flink writers fail with `CommitFailedException: Cannot commit: base metadata location changed`.',
          fix: 'Iceberg’s Optimistic Concurrency Control detected a conflicting commit. Configure commit retries (`commit.retry.num-retries`, `commit.retry.min-wait-ms`), isolate writers by disjoint partitions, or switch write mode to Merge-on-Read for high-frequency concurrent updates.',
        },
        {
          problem: 'Query planning takes 30+ seconds even when reading 1 day of data.',
          fix: 'Thousands of tiny manifest files have accumulated from streaming commits. Run `CALL catalog.system.rewrite_manifests(\'db.table\')` alongside periodic `rewrite_data_files` compaction.',
        },
      ],
      references: [
        {
          title: 'Apache Iceberg Table Specification (v1, v2 & v3)',
          url: 'https://iceberg.apache.org/spec/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Iceberg Maintenance Procedures (Compaction & Snapshot Expiration)',
          url: 'https://iceberg.apache.org/docs/latest/maintenance/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Iceberg Partitioning & Partition Evolution',
          url: 'https://iceberg.apache.org/docs/latest/evolution/',
          publisher: 'Apache Software Foundation',
        },
      ],
    },
    {
      id: 'p8-m2-l2-delta-uniform-hudi',
      title: 'Delta Lake, Liquid Clustering, UniForm, Apache Hudi & Choosing a Format',
      summary:
        'Master Delta Lake’s JSON transaction log and checkpoints, Liquid Clustering vs. Z-ORDER, UniForm cross-engine interoperability, Apache Hudi’s indexing model, and format selection.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Reconstruct exact table state and time-travel versions by replaying `_delta_log` JSON actions (`protocol`, `metaData`, `add`, `remove`) and Parquet checkpoints.',
        'Compare Delta Lake `OPTIMIZE` + `ZORDER BY` with modern Liquid Clustering (Delta 3.1+) and enforce safe `VACUUM` retention windows.',
        'Explain how Delta Lake UniForm exposes a single Parquet dataset to Iceberg readers and identify its operational prerequisites and read-only boundary.',
        'Compare Apache Iceberg, Delta Lake, and Apache Hudi objectively to select the best table format for an organization’s engine stack.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Delta Lake Uses a Self-Describing Transaction Log

While Apache Iceberg stores a **catalog-rooted metadata tree**, **Delta Lake** (hosted by the Linux Foundation, originally created at Databricks) models a table as an **ordered, sequential write-ahead transaction log** living inside the table’s own \`_delta_log/\` directory.

Why does that design exist? It makes every Delta table **self-describing on object storage**: any engine that can read \`s3://northstar-lake/delta/orders/_delta_log/\` can reconstruct exact snapshot state without first querying a separate catalog service (though Unity Catalog adds centralized governance and multi-table coordination on top).

**When NOT to choose Delta-only storage:** If your organization relies heavily on non-Spark Iceberg-first engines (Snowflake external Iceberg tables, Trino, BigQuery, Apache Flink, or AWS S3 Tables) without Databricks/Delta writers, native Apache Iceberg avoids translation layers. Where Spark/Databricks leads ETL and external engines read the outputs, **Delta Lake + UniForm** bridges both worlds cleanly.

\`\`\`text
s3://northstar-lake/delta/orders/
├── _delta_log/
│   ├── 00000000000000000000.json          # Commit 0: protocol, metaData, add files
│   ├── 00000000000000000001.json          # Commit 1: add new files, remove old files
│   ├── ...
│   └── 00000000000000000010.checkpoint.parquet  # Consolidated snapshot state every 10 commits
├── part-00000-a1b2.snappy.parquet
└── part-00001-c3d4.snappy.parquet
\`\`\`

Each \`*.json\` commit file is **Newline-Delimited JSON (NDJSON)** containing atomic **actions**:
- **\`protocol\`:** Minimum reader and writer protocol versions (and enabled table features like column mapping or deletion vectors).
- **\`metaData\`:** Schema JSON, partition columns, table properties.
- **\`add\`:** Adds a Parquet data file to table state (path, size, modificationTime, per-column min/max \`stats\`, optional deletion vector reference).
- **\`remove\`:** Tombstones a Parquet data file logically (the file stays on S3 for time travel and active readers until \`VACUUM\` runs!).
- **\`commitInfo\`:** Audit metadata (timestamp, operation like \`MERGE\`/\`OPTIMIZE\`, user, operationMetrics).

### Worked Walkthrough: Replaying \`_delta_log\` Across Three Commits

Trace how a Delta reader reconstructs version \`2\` from scratch:
1. **Commit \`000000.json\` (\`WRITE\`):** Records \`add part-000.parquet (500 rows, order_id min=1 max=500)\` and \`add part-001.parquet (600 rows, order_id min=501 max=1100)\`. Active set = \`{part-000, part-001}\`.
2. **Commit \`000001.json\` (\`MERGE\`):** Updates 12 orders in \`part-001.parquet\`. Under Copy-on-Write (CoW), Delta writes \`remove part-001.parquet\` and \`add part-002.parquet (650 rows)\`. Notice \`part-001.parquet\` is **NOT** deleted from S3 yet — a query running \`SELECT * FROM orders VERSION AS OF 0\` still reads \`part-001.parquet\`! (When Delta **Deletion Vectors** are enabled, Delta keeps \`part-001.parquet\` and attaches a tiny roaring-bitmap DV instead of rewriting all 600 rows.)
3. **Commit \`000002.json\` (\`OPTIMIZE\`):** Compacts \`part-000\` and \`part-002\` into one 256 MB \`part-003.parquet\` (\`remove part-000\`, \`remove part-002\`, \`add part-003\`). Active set at version 2 = \`{part-003}\` — same logical rows, 10x faster scans!

**Checkpoints & Atomic Commits:** Replaying 50,000 individual JSON commits would be slow, so Delta periodically compacts all active \`add\` actions (and recent \`remove\` tombstones) into a single **Parquet checkpoint** file (and **V2 checkpoints** support multi-part sidecar Parquet files + UUID-named checkpoints so tables with millions of files never bottleneck a single driver). Readers read \`_last_checkpoint\`, load the latest checkpoint, and replay only the handful of JSON files after it! On S3, Delta enforces mutual exclusion so only one writer can create \`00000000000000000042.json\` — via S3’s conditional PUT (\`If-None-Match: *\`), a DynamoDB LogStore, or Unity Catalog.

#### Delta Deletion Vectors (Delta 2.3+ / 3.x) vs. Classic Copy-on-Write
Historically, Delta always operated in Copy-on-Write mode: updating 1 row in a 1 GB Parquet file forced Spark to rewrite all 999,999 untouched rows. Modern Delta solves that with **Deletion Vectors (DVs)** (enabled via \`delta.enableDeletionVectors = true\`): \`DELETE\` and \`MERGE\` write a compact Roaring Bitmap file alongside the Parquet file and attach a \`deletionVector\` metadata pointer inside the \`add\`/\`remove\` actions. Subsequent \`OPTIMIZE\` jobs materialize those DVs physically — cutting CDC write latency by up to 10x!

---

## \`OPTIMIZE\`, \`ZORDER BY\`, Liquid Clustering & \`VACUUM\`

1. **\`OPTIMIZE orders\`:** Compacts small Parquet files into larger, well-sized files (typically ~1 GB target by default in Databricks/Delta, tunable via \`delta.targetFileSize\`).
2. **Legacy \`ZORDER BY (customer_id, order_date)\`:** Co-locates related rows across multiple columns along a space-filling Z-curve so min/max file statistics prune far more files. **Limitation:** Not incremental — re-running Z-ORDER often rewrites already-clustered partitions and conflicts with rigid Hive-style \`PARTITIONED BY\`.
3. **Modern Liquid Clustering (Delta 3.1+):** Replaces BOTH Hive-style partitioning AND \`ZORDER BY\`!
   \`\`\`sql
   CREATE TABLE northstar.orders (
       order_id BIGINT,
       customer_id BIGINT,
       order_ts TIMESTAMP,
       region STRING,
       amount DECIMAL(10, 2)
   )
   USING DELTA
   CLUSTER BY (region, customer_id);
   \`\`\`
   - **Solves partition skew cleanly:** At Northstar Commerce, \`region = 'US'\` holds 70% of orders while \`region = 'IS'\` (Iceland) holds 0.1%. Classic \`PARTITIONED BY (region)\` creates one huge 400 GB US directory and dozens of tiny 2 MB files for small countries. Liquid Clustering dynamically packs rows into balanced ~256 MB–1 GB files clustered along a Hilbert space-filling curve!
   - **Incremental & Evolvable:** \`OPTIMIZE\` only clusters *newly written* data instead of rewriting old clustered files, and \`ALTER TABLE northstar.orders CLUSTER BY (order_ts, customer_id)\` changes clustering keys on the fly without rewriting historical data!
4. **\`VACUUM orders RETAIN 168 HOURS\`:** Physically deletes tombstoned Parquet files removed before the retention threshold (default **7 days = 168 hours**).`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Never Run VACUUM RETAIN 0 HOURS on Live Tables',
          md: 'Delta refuses `VACUUM ... RETAIN 0 HOURS` by default (`spark.databricks.delta.retentionDurationCheck.enabled = true`) for good reason: any dashboard or streaming job currently reading an earlier table version will crash with `FileNotFoundException` the instant `VACUUM` physically deletes tombstoned Parquet files, and all time-travel history is destroyed.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m2-l2-q2',
              prompt:
                'How does Delta Lake 3.1+ Liquid Clustering improve over traditional Hive-style partitioning + `ZORDER BY`?',
              options: [
                'It disables ACID transactions to improve write speed.',
                'It clusters data incrementally during `OPTIMIZE` and lets you change clustering keys via `ALTER TABLE` without rewriting historical data.',
                'It eliminates Parquet files in favor of CSV files.',
                'It runs only inside Apache Kafka.',
              ],
              answer: 1,
              explanation:
                'Liquid Clustering replaces static directory partitions and full-partition Z-ORDER rewrites with incremental clustering and flexible `CLUSTER BY` key evolution.',
              tags: ['delta-lake', 'liquid-clustering'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Delta Lake UniForm (Universal Format): Bridging Delta and Iceberg

Enterprises often run **Databricks/Spark** for heavy ETL (writing Delta tables) while finance and BI teams query from **Snowflake, Trino, BigQuery, or DuckDB** (which natively love Apache Iceberg). Duplicating terabytes of Parquet files between Delta and Iceberg doubles storage costs and breaks single-source-of-truth governance.

**Delta Lake UniForm** exploits a simple truth: **Delta, Iceberg, and Hudi all share Parquet data files — only the metadata layer differs.** When enabled on a Delta 3.1+ table:

\`\`\`sql
ALTER TABLE northstar.orders SET TBLPROPERTIES (
  'delta.columnMapping.mode' = 'name',
  'delta.enableIcebergCompatV2' = 'true',
  'delta.universalFormat.enabledFormats' = 'iceberg'
);
\`\`\`

\`\`\`mermaid
flowchart LR
    Writer["Delta / Spark Writer"] -->|"Writes Parquet ONCE + _delta_log"| S3["Shared Parquet Data Files (S3 / RustFS)"]
    Writer -->|"Async metadata translation"| IceMeta["Generated Iceberg metadata.json + manifests"]
    S3 --> DeltaRead["Delta Readers (Spark / Databricks)"]
    IceMeta --> IceRead["Iceberg Readers (Snowflake / Trino / DuckDB) [READ-ONLY]"]
    S3 --> IceRead
\`\`\`

**Real-World Northstar Application:** Northstar’s Spark platform engineers keep their existing Delta Lake \`MERGE\` pipelines and Liquid Clustering untouched, while Finance’s Snowflake and DuckDB notebooks query the **exact same S3 Parquet files** via the Iceberg REST catalog — saving **45 TB of duplicate storage** and eliminating cross-format sync pipelines.

**Crucial operational rules for UniForm:**
- Requires **Column Mapping** (\`delta.columnMapping.mode = 'name'\`), \`minReaderVersion >= 2\`, and \`minWriterVersion >= 7\`.
- Compatible with **Liquid Clustering** — when \`OPTIMIZE\` updates file layout, UniForm propagates the optimized layout into Iceberg metadata automatically!
- **Read-Only from Iceberg clients:** Only Delta writers may mutate or \`VACUUM\` a UniForm table. Running Iceberg writes or \`expire_snapshots\` directly against a UniForm table breaks the Delta transaction log and risks data loss!

---

## Apache Hudi & Choosing Your Table Format

**Apache Hudi** (originally built at Uber for high-frequency ride-share upserts) deserves explicit recognition for its unique design:
- **File Groups & File Slices:** Every partition contains hashed File Groups, each tracking versioned File Slices. In **Merge-on-Read (MoR)** mode, Hudi writes fast row-oriented **Avro \`.log\` delta files** beside immutable Parquet base files, then compacts them asynchronously into fresh Parquet slices.
- **Built-in Record-Level Indexes:** Hudi maintains Bloom indexes, Bucket indexes, and a **Metadata-Table Record Index** mapping \`primary_key -> file_group_id\`. When 50,000 CDC updates hit a 10 TB table, Hudi jumps directly to the exact File Group in O(1) rather than scanning min/max bounds across thousands of files!
- **Worked Hudi Timeline Example:** A Spark/Flink streaming writer commits \`deltacommit\` instants every 60 seconds appending small Avro delta logs (fast writes, zero Parquet rewrite). Every 10th commit, an async Spark executor schedules a \`compaction\` instant merging base Parquet + \`.log\` files into a new File Slice, while \`clean\` removes expired slices — letting you choose between fresh *Snapshot Queries* (Parquet + logs merged) and ultra-fast *Read-Optimized Queries* (base Parquet only).
- **Trade-off:** Smaller cross-engine ecosystem outside Spark/Flink/Trino compared to Iceberg’s universal industry support.

### Objective Decision Matrix (2026 Industry Reality)

| Decision Factor | Apache Iceberg (v2/v3) | Delta Lake (+ UniForm) | Apache Hudi |
|---|---|---|---|
| **Best Ecosystem Fit** | **Multi-engine open lakehouse** (Snowflake, BigQuery, Spark, Trino, Flink, DuckDB, AWS S3 Tables) | **Databricks / Microsoft Fabric / Spark-centric** teams needing Iceberg read interoperability via UniForm | **Spark/Flink CDC-heavy** pipelines needing built-in record-level indexing |
| **Choose This When…** | You want vendor-neutral multi-engine read/write parity across cloud & open-source tools | Databricks/Spark owns ETL writes and you want Liquid Clustering + optional UniForm reads | You process ultra-high-churn primary-key CDC streams with massive point-update volumes |
| **Governance** | Apache Software Foundation (vendor-neutral) | Linux Foundation (Databricks-led) | Apache Software Foundation |
| **Layout Evolution** | Hidden partitioning + zero-rewrite Partition Evolution | Liquid Clustering (Delta 3.1+) | Partitioning + Clustering / Record Index |
| **Catalog Model** | Open **Iceberg REST Catalog** (Polaris, Glue, Unity, Nessie) | Unity Catalog / Hive / filesystem log | Hive / Glue / Hudi Metaserver |`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Keep UniForm Readers Consistent During Compaction',
          md: 'Because UniForm translates `_delta_log` commits into Iceberg metadata asynchronously after the Delta commit, wait a few seconds (or run `MSCK` / catalog metadata sync if not using Unity Catalog) before triggering SLA-sensitive Iceberg downstream reads, and set `delta.deletedFileRetentionDuration` comfortably above your longest Iceberg reader runtime.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m2-l2-q1',
              prompt:
                'An analytics engineer points Trino (configured as an Apache Iceberg client) at a Delta Lake UniForm table and executes `CALL iceberg.system.expire_snapshots(...)` to save S3 costs. Why is this dangerous?',
              options: [
                'UniForm tables duplicate all Parquet files, so nothing happens.',
                'UniForm’s Iceberg compatibility layer is read-only; external Iceberg writes or snapshot garbage collection bypass `_delta_log` and can delete Parquet files still required by Delta readers.',
                'Trino cannot read Parquet files produced by Delta Lake.',
                'Liquid Clustering automatically blocks all S3 deletes.',
              ],
              answer: 1,
              explanation:
                'Delta UniForm generates Iceberg metadata for read-only consumption by Iceberg engines. All mutations, `OPTIMIZE`, and `VACUUM` garbage collection must execute through Delta Lake so `_delta_log` stays consistent.',
              tags: ['delta-uniform', 'lakehouse-interop'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p8-m2-l2-ex1',
            title: 'Delta Lake _delta_log Time-Travel & VACUUM Reconstructor',
            difficulty: 'advanced',
            tags: ['delta-lake', 'time-travel', 'vacuum'],
            prompt: `We placed five Delta Lake JSON commit files inside \`delta_orders/_delta_log/\` (\`000000.json\` through \`000004.json\`). Each file is NDJSON (one JSON action per line) containing \`commitInfo\`, \`add\`, and \`remove\` actions:
- \`{"add": {"path": "part-001.parquet", "size": 1000, "numRecords": 100}}\`
- \`{"remove": {"path": "part-001.parquet", "deletionTimestamp": 1700050000000}}\`
- \`{"commitInfo": {"timestamp": 1700000000000, "operation": "WRITE"}}\`

Implement two Python functions:
1. \`reconstruct_delta_version(log_dir: str, target_version: int) -> dict\`:
   - Replay commit files \`000000.json\` through \`f"{target_version:06d}.json"\` in exact version order.
   - Track currently active files (\`add\` adds/replaces a file entry; \`remove\` deletes that \`path\` from active files).
   - Return:
     - \`"version"\`: \`target_version\`
     - \`"active_files"\`: sorted list of active file \`path\` strings
     - \`"total_records"\`: int sum of \`numRecords\` across active files
     - \`"total_bytes"\`: int sum of \`size\` across active files
     - \`"last_operation"\`: str — the \`operation\` field from \`target_version\`’s \`commitInfo\`
2. \`plan_vacuum(log_dir: str, latest_version: int, retention_cutoff_ms: int) -> dict\`:
   - Replay all commits \`0 .. latest_version\`, tracking both active files at \`latest_version\` AND the latest \`deletionTimestamp\` (plus known \`size\`) of every removed file.
   - A file is **eligible for physical deletion by \`VACUUM\`** ONLY IF:
     1. It is **NOT** in the active file set at \`latest_version\`, **AND**
     2. Its \`deletionTimestamp < retention_cutoff_ms\`.
   - Return \`{"deletable_files": sorted list[str], "reclaimable_bytes": int}\`.`,
            files: {
              'delta_orders/_delta_log/000000.json': [
                JSON.stringify({ commitInfo: { timestamp: 1700000000000, operation: 'WRITE' } }),
                JSON.stringify({ add: { path: 'part-000.parquet', size: 10000, numRecords: 500 } }),
                JSON.stringify({ add: { path: 'part-001.parquet', size: 12000, numRecords: 600 } }),
              ].join('\n'),
              'delta_orders/_delta_log/000001.json': [
                JSON.stringify({ commitInfo: { timestamp: 1700050000000, operation: 'MERGE' } }),
                JSON.stringify({ remove: { path: 'part-001.parquet', deletionTimestamp: 1700050000000 } }),
                JSON.stringify({ add: { path: 'part-002.parquet', size: 14000, numRecords: 650 } }),
              ].join('\n'),
              'delta_orders/_delta_log/000002.json': [
                JSON.stringify({ commitInfo: { timestamp: 1700100000000, operation: 'WRITE' } }),
                JSON.stringify({ add: { path: 'part-003.parquet', size: 3000, numRecords: 150 } }),
                JSON.stringify({ add: { path: 'part-004.parquet', size: 2500, numRecords: 100 } }),
              ].join('\n'),
              'delta_orders/_delta_log/000003.json': [
                JSON.stringify({ commitInfo: { timestamp: 1700200000000, operation: 'OPTIMIZE' } }),
                JSON.stringify({ remove: { path: 'part-000.parquet', deletionTimestamp: 1700200000000 } }),
                JSON.stringify({ remove: { path: 'part-003.parquet', deletionTimestamp: 1700200000000 } }),
                JSON.stringify({ remove: { path: 'part-004.parquet', deletionTimestamp: 1700200000000 } }),
                JSON.stringify({ add: { path: 'part-compacted-01.parquet', size: 14500, numRecords: 750 } }),
              ].join('\n'),
              'delta_orders/_delta_log/000004.json': [
                JSON.stringify({ commitInfo: { timestamp: 1700300000000, operation: 'DELETE' } }),
                JSON.stringify({ remove: { path: 'part-002.parquet', deletionTimestamp: 1700300000000 } }),
                JSON.stringify({ add: { path: 'part-005.parquet', size: 13500, numRecords: 640 } }),
              ].join('\n'),
            },
            starter: `import json
import os


def reconstruct_delta_version(log_dir: str, target_version: int) -> dict:
    # TODO: replay 000000.json .. target_version.json
    raise NotImplementedError


def plan_vacuum(log_dir: str, latest_version: int, retention_cutoff_ms: int) -> dict:
    # TODO: identify tombstoned files strictly older than retention_cutoff_ms and not currently active
    raise NotImplementedError
`,
            hints: [
              'Iterate `for v in range(target_version + 1):` and open `os.path.join(log_dir, f"{v:06d}.json")`. Parse each non-empty line with `json.loads(line)`.',
              'Maintain `active = {}` mapping `path -> {"size": ..., "numRecords": ...}` and `file_sizes = {}` so you remember the byte size of a file even after a `remove` action tombstones it!',
              'In `plan_vacuum`, track `removed_at[path] = action["remove"]["deletionTimestamp"]`. A file is deletable when `path not in active and removed_at[path] < retention_cutoff_ms`.',
            ],
            solution: `import json
import os


def _replay_log(log_dir: str, max_version: int):
    active: dict[str, dict] = {}
    known_sizes: dict[str, int] = {}
    removed_at: dict[str, int] = {}
    last_op = ""

    for v in range(max_version + 1):
        path = os.path.join(log_dir, f"{v:06d}.json")
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                action = json.loads(line)
                if "commitInfo" in action:
                    last_op = action["commitInfo"]["operation"]
                elif "add" in action:
                    a = action["add"]
                    active[a["path"]] = {"size": int(a["size"]), "numRecords": int(a["numRecords"])}
                    known_sizes[a["path"]] = int(a["size"])
                    removed_at.pop(a["path"], None)
                elif "remove" in action:
                    r = action["remove"]
                    active.pop(r["path"], None)
                    removed_at[r["path"]] = int(r["deletionTimestamp"])

    return active, known_sizes, removed_at, last_op


def reconstruct_delta_version(log_dir: str, target_version: int) -> dict:
    active, _, _, last_op = _replay_log(log_dir, target_version)
    return {
        "version": target_version,
        "active_files": sorted(active.keys()),
        "total_records": sum(info["numRecords"] for info in active.values()),
        "total_bytes": sum(info["size"] for info in active.values()),
        "last_operation": last_op,
    }


def plan_vacuum(log_dir: str, latest_version: int, retention_cutoff_ms: int) -> dict:
    active, known_sizes, removed_at, _ = _replay_log(log_dir, latest_version)
    deletable = sorted(
        p for p, ts in removed_at.items()
        if p not in active and ts < retention_cutoff_ms
    )
    reclaimable = sum(known_sizes.get(p, 0) for p in deletable)
    return {
        "deletable_files": deletable,
        "reclaimable_bytes": reclaimable,
    }
`,
            solutionExplanation: `Notice how Delta Lake’s transaction log makes **time travel** and **\`VACUUM\` safety** completely transparent:
- At **version 2** (before \`OPTIMIZE\`), the table consists of 4 fragmented files (\`1400\` total rows).
- At **version 3** (\`OPTIMIZE\`), 3 small files are logically removed and replaced with \`part-compacted-01.parquet\` — row count remains **identical (\`1400\`)**, while file count drops from 4 to 2!
- When running \`plan_vacuum\` with cutoff \`1700250000000\`, \`part-002.parquet\` (deleted recently at \`1700300000000\`) is **protected** inside the retention window, while the 4 older tombstoned files (\`27,500\` bytes) are safely reclaimed.`,
            tests: [
              {
                name: 'reconstructs historical and latest Delta versions accurately',
                code: `log = "delta_orders/_delta_log"
v0 = reconstruct_delta_version(log, 0)
assert v0 == {"version": 0, "active_files": ["part-000.parquet", "part-001.parquet"], "total_records": 1100, "total_bytes": 22000, "last_operation": "WRITE"}

v2 = reconstruct_delta_version(log, 2)
assert v2["total_records"] == 1400 and len(v2["active_files"]) == 4

v3 = reconstruct_delta_version(log, 3)
assert v3["active_files"] == ["part-002.parquet", "part-compacted-01.parquet"]
assert v3["total_records"] == 1400 and v3["last_operation"] == "OPTIMIZE"

v4 = reconstruct_delta_version(log, 4)
assert v4["active_files"] == ["part-005.parquet", "part-compacted-01.parquet"]
assert v4["total_records"] == 1390 and v4["last_operation"] == "DELETE"`,
              },
              {
                name: 'VACUUM respects retention cutoff and protects recent tombstones & active files',
                code: `log = "delta_orders/_delta_log"
vac = plan_vacuum(log, 4, 1700250000000)
assert vac["deletable_files"] == ["part-000.parquet", "part-001.parquet", "part-003.parquet", "part-004.parquet"], f"Got {vac}"
assert vac["reclaimable_bytes"] == 27500, f"Expected 27500 bytes, got {vac['reclaimable_bytes']}"

vac_strict = plan_vacuum(log, 4, 1700100000000)
assert vac_strict["deletable_files"] == ["part-001.parquet"] and vac_strict["reclaimable_bytes"] == 12000`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Running `VACUUM orders RETAIN 0 HOURS` in production, deleting Parquet files still being read by active queries and destroying time-travel recovery.',
        'Allowing Iceberg clients to write or run `expire_snapshots` directly against a Delta Lake UniForm table.',
        'Combining Hive `PARTITIONED BY` with Delta Liquid Clustering (they are mutually exclusive; Liquid Clustering replaces static partitioning).',
      ],
      troubleshooting: [
        {
          problem: 'Enabling UniForm fails with `IcebergCompatV2 requires Column Mapping to be enabled`.',
          fix: 'Enable name-based column mapping first (`delta.columnMapping.mode = \'name\'`, `delta.minReaderVersion = 2`, `delta.minWriterVersion = 7`), then set `delta.enableIcebergCompatV2 = true` and `delta.universalFormat.enabledFormats = \'iceberg\'`.',
        },
        {
          problem: 'Delta Lake queries slow down over time despite small table size.',
          fix: 'Inspect `DESCRIBE DETAIL table_name` for `numFiles` vs. `sizeInBytes`. Run `OPTIMIZE` (with Liquid Clustering keys) to compact tiny files and verify checkpoints are being written normally in `_delta_log/`.',
        },
      ],
      references: [
        {
          title: 'Delta Lake Protocol & Transaction Log Specification',
          url: 'https://docs.delta.io/latest/index.html',
          publisher: 'Linux Foundation / Delta Lake',
        },
        {
          title: 'Delta Lake Universal Format (UniForm) Documentation',
          url: 'https://docs.delta.io/latest/delta-uniform.html',
          publisher: 'Linux Foundation / Delta Lake',
        },
        {
          title: 'Delta Lake Liquid Clustering',
          url: 'https://docs.delta.io/latest/delta-clustering.html',
          publisher: 'Linux Foundation / Delta Lake',
        },
        {
          title: 'Apache Hudi Technical Overview',
          url: 'https://hudi.apache.org/docs/overview/',
          publisher: 'Apache Software Foundation',
        },
      ],
    },
    {
      id: 'p8-m2-l3-catalogs-local-lakehouse',
      title: 'Open Table Catalogs (REST, Polaris, Unity, Glue) & Local Lakehouse Practice',
      summary:
        'Unify multi-engine discovery, atomic commits, and credential vending with Iceberg REST Catalogs (Polaris, Glue, Unity, Nessie), and run a zero-cost local lakehouse with PyIceberg, DuckDB, and RustFS.',
      minutes: 45,
      tier: 'local',
      objectives: [
        'Explain why the Iceberg REST Catalog specification eliminated engine-specific catalog lock-in and how credential vending secures object storage.',
        'Compare AWS Glue Data Catalog, Databricks Unity Catalog, Apache Polaris, and Project Nessie across governance, branching, and multi-cloud portability.',
        'Build and query a local Iceberg lakehouse on macOS Apple Silicon or Ubuntu/Debian Linux (8 GB RAM friendly) using DuckDB, PyIceberg, and optional RustFS.',
        'Audit lakehouse configuration and metadata files cleanly from the command line.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why the Catalog Is the True Control Plane of a Lakehouse

Putting Parquet and Iceberg metadata on S3 solves storage, but leaves three massive architectural questions unanswered:
1. **Atomic Commits:** Where does the single source-of-truth pointer (\`northstar.orders -> v42.metadata.json\`) live so Spark, Flink, Trino, and DuckDB never corrupt each other?
2. **Discovery:** How does an analyst discover tables across namespaces (\`prod.finance.orders\`) without hardcoding S3 bucket URIs?
3. **Security Without Storage Key Sprawl:** How do you let a BI analyst query \`gold.daily_revenue\` via DuckDB or Trino **without** giving them direct IAM access to the entire S3 bucket (where raw PII sits in \`bronze/\`)?

### Why Filesystem \`HadoopCatalog\` and Thick Metastore Clients Failed

Early Iceberg tutorials showed \`HadoopCatalog\`, which tracks versions using files directly on storage (\`version-hint.text\`) without a database or REST service. **Never use \`HadoopCatalog\` on S3 in production!** S3 lacks an atomic POSIX file-rename operation, so two concurrent writers easily overwrite each other’s metadata pointers. Meanwhile, legacy **Hive Metastore (HMS)** forced every engine (PyIceberg, DuckDB, ClickHouse) to bundle heavy Java/Thrift client libraries and constantly lagged behind new Iceberg features.

The **Iceberg REST Catalog Specification** solved both permanently by moving catalog logic behind a **standard HTTP/JSON API** (\`GET /v1/namespaces/{ns}/tables/{table}\`, \`POST .../commit\`). Any engine in any language speaks plain HTTPS to the catalog, and the catalog handles atomic commits, RBAC, and **STS Credential Vending**!

\`\`\`mermaid
sequenceDiagram
    participant Engine as DuckDB / PyIceberg / Spark
    participant Catalog as Apache Polaris (REST Catalog)
    participant STS as Cloud IAM / STS
    participant S3 as Object Storage (S3 / RustFS)

    Engine->>Catalog: 1. OAuth2 Token + GET /v1/namespaces/gold/tables/orders
    Catalog->>Catalog: 2. Evaluate RBAC (Has TABLE_READ_DATA?)
    Catalog->>STS: 3. AssumeRole with inline policy scoped ONLY to orders/ prefix
    STS-->>Catalog: 4. Short-lived STS token (15–60 min)
    Catalog-->>Engine: 5. LoadTableResult (v42.metadata.json path + vended S3 credentials)
    Engine->>S3: 6. Read Parquet directly using scoped temp token
\`\`\`

### Worked Trace: Polaris RBAC & STS Credential Vending in Action

At Northstar Commerce, an analyst opens a DuckDB notebook with **zero AWS IAM keys** on their laptop:
1. DuckDB authenticates to **Apache Polaris** using an OAuth2 client token tied to Principal Role \`bi_analyst\`.
2. Polaris checks its RBAC hierarchy: \`bi_analyst\` holds Catalog Role \`gold_reader\`, which has \`TABLE_READ_DATA\` on \`northstar.gold.orders\` — and **zero privileges** on \`northstar.bronze.customers_pii\`.
3. Polaris calls AWS STS \`AssumeRole\` with a **downscoped inline session policy** permitting \`s3:GetObject\` *strictly* on \`arn:aws:s3:::northstar-lake/gold/orders/*\` for 15 minutes.
4. DuckDB receives \`metadata-location\` + those temporary \`AccessKeyId / SecretAccessKey / SessionToken\` headers (\`X-Amz-Security-Token\`) and streams Parquet bytes at full S3 bandwidth! Notice Polaris never proxies gigabytes of data — it acts strictly as the lightweight control plane.

### Worked HTTP Lifecycle of an Iceberg REST Catalog Session

Under the hood, whether the client is PyIceberg, DuckDB, Spark, or Trino, every REST Catalog session speaks the exact same 4-step HTTPS sequence:
1. **\`POST /v1/oauth/tokens\`:** Client exchanges its OAuth2 \`client_credentials\` (or OIDC JWT) for a short-lived Bearer token.
2. **\`GET /v1/config?warehouse=northstar\`:** Catalog returns server-enforced prefixes, endpoint capabilities (e.g., whether multi-table commit or metrics reporting is supported), and default properties.
3. **\`GET /v1/namespaces/gold/tables/orders\`:** Returns the current \`metadata-location\`, active \`metadata\` JSON, and vended storage credentials scoped strictly to \`gold/orders/\`.
4. **\`POST /v1/namespaces/gold/tables/orders\` (Atomic Commit):** Writer sends \`requirements\` (e.g., \`assert-ref-snapshot-id: {ref: "main", snapshot-id: 301}\`) plus \`updates\` (\`add-snapshot\`, \`set-snapshot-ref\`). If a concurrent Spark job already moved \`main\` to \`302\`, the catalog atomically returns **HTTP 409 Conflict** — and the writer refreshes metadata, rebases cleanly, and retries!`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Never Hand Out Wildcard S3 IAM Keys to Query Engines',
          md: 'Giving every Trino worker or analyst laptop a static IAM policy with `s3:GetObject` on `arn:aws:s3:::northstar-lake/*` bypasses catalog RBAC completely — anyone with Python and `boto3` can read raw Bronze PII Parquet files directly off S3. Always disable direct bucket access for users and delegate scoped access via **catalog credential vending**.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m2-l3-q1',
              prompt:
                'In Apache Polaris, a BI analyst principal is granted `TABLE_READ_PROPERTIES` (metadata privilege) on `gold.orders` but is **NOT** granted `TABLE_READ_DATA`. What happens when DuckDB requests the table through Polaris?',
              options: [
                'Polaris vends full S3 read/write root credentials anyway.',
                'Polaris returns table metadata, but refuses to vend temporary S3 storage credentials so the engine cannot read underlying Parquet bytes.',
                'Polaris deletes the table’s manifest files.',
                'DuckDB bypasses Polaris and reads S3 anonymously.',
              ],
              answer: 1,
              explanation:
                'Apache Polaris cleanly separates metadata privileges from data privileges. Only `TABLE_READ_DATA` / `TABLE_WRITE_DATA` trigger downscoped STS credential vending for underlying cloud object storage.',
              tags: ['apache-polaris', 'credential-vending'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Comparing Modern Lakehouse Catalogs

| Catalog | Protocol / Formats | Standout Strength | Best Fit |
|---|---|---|---|
| **Apache Polaris** | Open **Iceberg REST Catalog** | Open-source, vendor-neutral, hierarchical RBAC separating metadata vs. data privileges (\`TABLE_READ_DATA\`), downscoped STS credential vending, OPA/Ranger hooks | Multi-engine, multi-cloud Iceberg lakehouses (Snowflake Open Catalog is managed Polaris) |
| **Databricks Unity Catalog** | Delta + Iceberg (UniForm & Iceberg REST API) | Unified 3-level namespace (\`catalog.schema.table\`), automated column lineage, row/column policies, ML model & volume governance | Organizations standardized on Databricks or needing unified Delta + Iceberg governance |
| **AWS Glue Data Catalog** | Iceberg (including native REST endpoint & S3 Tables integration), Hive, Hudi | Zero-ops serverless AWS integration with Lake Formation, Athena, EMR, Redshift | AWS-native data platforms |
| **Project Nessie** | Iceberg REST + Git-like Catalog API | **Multi-table** \`BRANCH\`, \`TAG\`, and \`MERGE\` semantics (isolate an entire 20-table dbt/Spark DAG on one branch, test, then merge atomically!) | Teams wanting Git-style multi-table Write-Audit-Publish (WAP) |

### Multi-Table Transactions: Single-Table Branches vs. Project Nessie

Single-table Iceberg branches (inside \`vN.metadata.json\`) solve WAP for *one* table. What if a nightly dbt/Spark release updates **12 intertwined tables** (\`fct_orders\`, \`fct_order_items\`, \`fct_payments\`, \`dim_customers\`, and \`gold_daily_revenue\`) and you must guarantee Finance never sees updated \`fct_orders\` paired with yesterday’s \`fct_payments\`?
- With **Project Nessie** (or Polaris/Unity multi-table commit APIs), Airflow creates a catalog-wide branch \`CREATE BRANCH release_2026_12_02 IN nessie\`.
- All 12 models write to \`release_2026_12_02\`.
- A cross-table reconciliation test asserts \`SUM(fct_orders.net_total) == SUM(fct_payments.amount)\` on the branch.
- \`MERGE BRANCH release_2026_12_02 INTO main\` publishes all 12 tables in **one atomic catalog commit**!

**Catalog Federation:** Modern catalogs like Polaris also support **External / Federated Catalogs** — mirroring read-only metadata pointers from AWS Glue or Snowflake without copying a single Parquet byte across buckets.

### Practical Catalog Selection Guide by Platform Footprint

- **Multi-Cloud / Open-Source Stack (Spark + Trino + Flink + DuckDB):** Choose **Apache Polaris** (or **Project Nessie** if Git-style multi-table \`BRANCH\`/\`MERGE\` workflows across dozens of tables are central to your CI/CD).
- **AWS-Centric Platform (Athena + EMR + Glue + Redshift):** Choose **AWS Glue Data Catalog** paired with Lake Formation RBAC and S3 Tables for zero-ops serverless integration.
- **Databricks-Centric Platform:** Choose **Databricks Unity Catalog**, enabling its Iceberg REST API endpoint + UniForm so external Snowflake/DuckDB/Trino readers consume the same governed tables seamlessly.

### When NOT to Add an Enterprise REST Catalog Yet
If you are a single engineer prototyping local Parquet analytics on 10 GB of CSV exports with DuckDB, you do not need to deploy Polaris, PostgreSQL, or a local S3 store in Docker. Start with DuckDB + PyIceberg’s local \`SqlCatalog\` (SQLite) shown below — and introduce a shared REST catalog as soon as multiple writers, multiple engines, or role-based credential vending are needed across your team.

---

## Zero-Cost Local Lakehouse Practice (macOS Apple Silicon & Ubuntu/Debian Linux)

You do **NOT** need an AWS account or a 32 GB workstation to practice real Apache Iceberg! Here are two tiers tuned specifically so an **8 GB RAM Ryzen 3 3250U laptop** runs smoothly:

### Tier A — Ultra-Light Native Python + DuckDB (< 300 MB RAM, NO Docker Required!)

Works identically on macOS Apple Silicon and Ubuntu/Debian Linux using a local SQLite catalog + local warehouse folder:

\`\`\`bash
# Install uv + DuckDB CLI
# macOS (Apple Silicon / Intel):
brew install uv duckdb

# Ubuntu / Debian Linux:
curl -LsSf https://astral.sh/uv/install.sh | sh
curl https://install.duckdb.org | sh

# Create project environment with PyIceberg + PyArrow + DuckDB
uv venv .lakehouse-venv && source .lakehouse-venv/bin/activate
uv pip install "pyiceberg[sql-sqlite,pyarrow]" duckdb
\`\`\`

\`\`\`python
# local_iceberg_demo.py — creates a REAL Iceberg v2/v3 table and queries it with DuckDB!
import pyarrow as pa
import duckdb
from pyiceberg.catalog.sql import SqlCatalog

catalog = SqlCatalog(
    "northstar",
    **{
        "uri": "sqlite:///./warehouse/catalog.db",
        "warehouse": "file://./warehouse",
    },
)
catalog.create_namespace_if_not_exists("gold")

data = pa.table({
    "order_id": [1001, 1002, 1003],
    "region": ["NA", "EMEA", "APAC"],
    "amount": [149.50, 299.00, 89.25],
})
tbl = catalog.create_table_if_not_exists("gold.orders", schema=data.schema)
tbl.append(data)

# Query the exact Iceberg metadata directly from DuckDB!
meta_loc = tbl.metadata_location.replace("file://", "")
print(duckdb.sql(f"SELECT region, SUM(amount) AS rev FROM iceberg_scan('{meta_loc}') GROUP BY region"))
\`\`\`

### Tier B — Full Local S3 (RustFS) + Apache Polaris REST Catalog (~330 MB in use, 896 MB of caps, Docker Compose)

When you want realistic S3 endpoints (\`s3://warehouse\`), OAuth2 and credential vending without spending a cent on AWS. The academy's one local S3 store is **RustFS** (Apache-2.0; the same pinned tag as Phase 6 and the setup guide, published for amd64 and arm64) and the catalog is **Apache Polaris**, an Apache Software Foundation project whose own RustFS guide uses this exact pairing. Two one-shot containers prepare the ground: one creates the \`warehouse\` bucket, the other creates the Polaris catalog and lets the \`root\` principal write tables.

\`\`\`yaml
# docker-compose.lakehouse.yml (caps memory safely for 8 GB laptops)
services:
  rustfs:
    image: rustfs/rustfs:1.0.7          # pinned; amd64 + arm64
    environment:
      RUSTFS_VOLUMES: /data
      RUSTFS_ACCESS_KEY: rustfsadmin    # practice credentials only
      RUSTFS_SECRET_KEY: rustfsadmin
    ports: ["127.0.0.1:9000:9000", "127.0.0.1:9001:9001"]   # S3 API, console (/rustfs/console/)
    volumes: ["rustfs_data:/data"]
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://127.0.0.1:9000/health/ready"]
      interval: 5s
      retries: 10
      start_period: 10s
    deploy:
      resources: { limits: { memory: 384M } }

  rustfs-init:
    image: amazon/aws-cli:2.43.2        # pinned; amd64 + arm64
    depends_on:
      rustfs: { condition: service_healthy }
    environment:
      AWS_ACCESS_KEY_ID: rustfsadmin
      AWS_SECRET_ACCESS_KEY: rustfsadmin
      AWS_DEFAULT_REGION: us-east-1
    entrypoint: ["/bin/sh", "-c", "aws --endpoint-url http://rustfs:9000 s3api head-bucket --bucket warehouse 2>/dev/null || aws --endpoint-url http://rustfs:9000 s3 mb s3://warehouse"]

  polaris:
    image: apache/polaris:1.9.1         # pinned; Apache Polaris, amd64 + arm64
    depends_on:
      rustfs-init: { condition: service_completed_successfully }
    ports: ["127.0.0.1:8181:8181"]      # Iceberg REST: http://localhost:8181/api/catalog
    environment:
      JAVA_OPTS_APPEND: "-Xmx256m"      # JVM heap cap for 8 GB laptops
      AWS_REGION: us-east-1             # Polaris's own S3 client
      AWS_ACCESS_KEY_ID: rustfsadmin
      AWS_SECRET_ACCESS_KEY: rustfsadmin
      POLARIS_BOOTSTRAP_CREDENTIALS: POLARIS,root,s3cr3t   # realm,client-id,client-secret (practice only)
      polaris.realm-context.realms: POLARIS
      quarkus.otel.sdk.disabled: "true"
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://localhost:8182/q/health"]
      interval: 5s
      timeout: 5s
      retries: 20
      start_period: 10s
    deploy:
      resources: { limits: { memory: 512M } }

  polaris-init:
    image: alpine/curl:8.23.0           # pinned; amd64 + arm64
    depends_on:
      polaris: { condition: service_healthy }
    entrypoint: ["/bin/sh", "-c"]
    command:
      - |
        set -eu
        TOKEN=$$(curl -fsS -X POST http://polaris:8181/api/catalog/v1/oauth/tokens \\
          -d grant_type=client_credentials -d client_id=root -d client_secret=s3cr3t \\
          -d scope=PRINCIPAL_ROLE:ALL | sed -n 's/.*"access_token":"\\([^"]*\\)".*/\\1/p')
        # endpoint = what clients on your laptop use; endpointInternal = what Polaris uses inside Compose
        CODE=$$(curl -s -o /dev/null -w '%{http_code}' -X POST http://polaris:8181/api/management/v1/catalogs \\
          -H "Authorization: Bearer $$TOKEN" -H 'Content-Type: application/json' \\
          -d '{"catalog":{"name":"warehouse","type":"INTERNAL","properties":{"default-base-location":"s3://warehouse"},"storageConfigInfo":{"storageType":"S3","allowedLocations":["s3://warehouse"],"endpoint":"http://localhost:9000","endpointInternal":"http://rustfs:9000","pathStyleAccess":true,"region":"us-east-1"}}}')
        [ "$$CODE" = 201 ] || [ "$$CODE" = 409 ] || { echo "create catalog failed: HTTP $$CODE"; exit 1; }
        # root may create the catalog but cannot write tables until its role holds a data privilege
        curl -fsS -X PUT http://polaris:8181/api/management/v1/catalogs/warehouse/catalog-roles/catalog_admin/grants \\
          -H "Authorization: Bearer $$TOKEN" -H 'Content-Type: application/json' \\
          -d '{"type":"catalog","privilege":"CATALOG_MANAGE_CONTENT"}'
        echo "catalog 'warehouse' ready"

volumes:
  rustfs_data:
\`\`\`

The same store has **two addresses**: Polaris reaches it as \`http://rustfs:9000\` (a Compose service name that only exists inside the Compose network), and your laptop reaches it as \`http://localhost:9000\`. That is why the catalog is created with both \`endpointInternal\` (for Polaris) and \`endpoint\` (handed to clients). On every table load Polaris returns the client-facing endpoint, the region, the path-style flag and short-lived credentials (it asks RustFS's STS for them), so the client needs no \`s3.*\` keys:

\`\`\`python
# pip install "pyiceberg[pyarrow]>=0.11" — the whole connection is OAuth2 + the catalog name
import pyarrow as pa
from pyiceberg.catalog import load_catalog

catalog = load_catalog("local", **{
    "type": "rest",
    "uri": "http://localhost:8181/api/catalog",
    "warehouse": "warehouse",                     # the catalog polaris-init created
    "credential": "root:s3cr3t",                  # client-id:client-secret from POLARIS_BOOTSTRAP_CREDENTIALS
    "scope": "PRINCIPAL_ROLE:ALL",
    "header.X-Iceberg-Access-Delegation": "vended-credentials",
})
catalog.create_namespace_if_not_exists("gold")
orders = pa.table({"order_id": [1001, 1002], "amount": [149.5, 299.0]})
tbl = catalog.create_table_if_not_exists("gold.orders", schema=orders.schema)
tbl.append(orders)
print(tbl.metadata_location)   # s3://warehouse/gold/orders/metadata/00001-<uuid>.metadata.json
\`\`\`

DuckDB reads the same table through the same catalog (verified with DuckDB 2.0.1 on 2026-12-03):

\`\`\`sql
INSTALL httpfs; LOAD httpfs; INSTALL iceberg; LOAD iceberg;
CREATE SECRET polaris (TYPE iceberg, CLIENT_ID 'root', CLIENT_SECRET 's3cr3t',
  OAUTH2_SERVER_URI 'http://localhost:8181/api/catalog/v1/oauth/tokens', OAUTH2_SCOPE 'PRINCIPAL_ROLE:ALL');
ATTACH 'warehouse' AS lake (TYPE iceberg, SECRET polaris, ENDPOINT 'http://localhost:8181/api/catalog');
SELECT sum(amount) FROM lake.gold.orders;
\`\`\`

**Spark** uses the same five settings in its \`spark.sql.catalog.<name>.*\` form (\`type=rest\`, \`uri\`, \`warehouse\`, \`credential\`, \`scope\`) plus \`header.X-Iceberg-Access-Delegation=vended-credentials\` and \`token-refresh-enabled=false\`. The packages must match your Spark line: Iceberg 1.12.0 publishes \`iceberg-spark-runtime-4.1_2.13\` (and \`-4.0_2.13\`, \`-3.5_2.12\`) but nothing for Spark 4.2 or 4.3 yet, so pair PySpark 4.1 with \`org.apache.iceberg:iceberg-spark-runtime-4.1_2.13:1.12.0\` and \`org.apache.iceberg:iceberg-aws-bundle:1.12.0\` on Java 17 or 21. We ran that combination against this exact Compose file: a Spark-created table and the PyIceberg table above were both readable from Spark.

**One thing to know before you trust it:** Polaris keeps its catalog **in memory** here, a backend Apache labels "test only". After \`docker compose restart polaris\` every client fails with *Unable to find warehouse warehouse* until \`polaris-init\` runs again, and the tables are gone from the catalog although their Parquet and metadata files remain in RustFS. Production Polaris stores the catalog in PostgreSQL.

\`\`\`bash
# Start local lakehouse (macOS & Linux); the last line waits for the catalog and is safe to repeat
docker compose -f docker-compose.lakehouse.yml up -d
docker compose -f docker-compose.lakehouse.yml run --rm polaris-init
# Teardown & free memory completely
docker compose -f docker-compose.lakehouse.yml down -v
\`\`\`

**Cloud cost guardrail:** Never practice Iceberg table compaction experiments on AWS EMR Serverless or Databricks SQL Warehouses without an AWS Budget alert ($10/month cap) and auto-terminate timeouts (10 min idle). Everything in this module runs locally on your Mac or Linux laptop for **$0** using SQLite or RustFS.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Do Not Copy an Old Tutorial’s REST Catalog Image',
          md: 'Many tutorials still run `tabulario/iceberg-rest` (last published to Docker Hub on 2024-08-28) or `apache/iceberg-rest-fixture`. Apache’s own README titles the second one an "Iceberg REST Catalog Adapter Test Fixture" that wraps a catalog backend for compatibility testing; its default is a SQLite file inside the container. Neither is a catalog you would run for a team. Apache Polaris is maintained (1.9.1 on 2026-11-29), Apache-2.0, ships amd64 and arm64 images and speaks the same REST API, so every client config in this lesson carries over to a production Polaris unchanged except the URI and credentials.',
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Inspect Iceberg Metadata JSON Files Directly With jq',
          md: 'After running `local_iceberg_demo.py`, inspect the generated metadata file directly from your shell with `jq \'{version: ."format-version", current_snap: ."current-snapshot-id", snapshots: [.snapshots[].timestamp-ms]}\' warehouse/gold/orders/metadata/*.metadata.json`. Seeing the real JSON makes snapshot rollbacks, schema IDs, and partition specs click immediately.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m2-l3-q2',
              prompt:
                'Which lakehouse catalog natively provides Git-like `BRANCH`, `TAG`, and `MERGE` operations spanning **multiple Iceberg tables atomically**?',
              options: [
                'Legacy Hive Metastore',
                'Project Nessie',
                'Local SQLite catalog',
                'ZooKeeper ensemble',
              ],
              answer: 1,
              explanation:
                'While Iceberg itself supports single-table branches/tags inside `metadata.json`, Project Nessie versions the *entire catalog* so you can branch, test, and atomically merge changes across 20 related tables at once.',
              tags: ['lakehouse-catalogs', 'nessie'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p8-m2-l3-ex1',
            title: 'Audit a Local Lakehouse Workspace via CLI',
            difficulty: 'intermediate',
            tags: ['lakehouse-catalogs', 'iceberg-architecture', 'cli-ops'],
            prompt: `You just cloned Northstar Commerce’s local lakehouse repository into \`/home/learner/lakehouse\`. Before starting the local stack, perform an operational audit using shell commands:

1. Inspect \`metadata/v3.metadata.json\` and extract the \`format-version\` and \`current-snapshot-id\` lines into \`audit/metadata_summary.txt\` (use \`grep\` and redirection \`>\`).
2. Find all \`.parquet\` files under \`warehouse/\` (excluding anything inside \`warehouse/staging/\`), sort them alphabetically, and write the list to \`audit/live_parquet.txt\`.
3. Make the maintenance script \`scripts/compact.sh\` executable with mode \`rwxr-xr-x\` (\`755\`).
4. Remove the stray temporary lock file \`warehouse/.stale.lock\` so the local REST catalog starts cleanly.
5. Verify your summary by printing \`audit/metadata_summary.txt\` to the terminal (\`cat\`).`,
            cwd: '/home/learner/lakehouse',
            fs: {
              '/home/learner/lakehouse/docker-compose.yml':
                'services:\n  rustfs:\n    image: rustfs/rustfs:1.0.7\n  polaris:\n    image: apache/polaris:1.9.1\n',
              '/home/learner/lakehouse/metadata/v3.metadata.json':
                '{\n  "format-version": 3,\n  "table-uuid": "9c12d441-03fe-4693",\n  "current-snapshot-id": 884210,\n  "location": "s3://warehouse/gold/orders"\n}\n',
              '/home/learner/lakehouse/warehouse/gold/orders/part-0001.parquet': 'PAR1-DATA-1',
              '/home/learner/lakehouse/warehouse/gold/orders/part-0002.parquet': 'PAR1-DATA-2',
              '/home/learner/lakehouse/warehouse/silver/customers/part-0001.parquet': 'PAR1-DATA-3',
              '/home/learner/lakehouse/warehouse/staging/tmp-0009.parquet': 'PAR1-TMP',
              '/home/learner/lakehouse/warehouse/.stale.lock': 'LOCKED',
              '/home/learner/lakehouse/scripts/compact.sh': '#!/bin/sh\necho "Running Iceberg rewrite_data_files"\n',
            },
            starter: `# Run commands interactively in /home/learner/lakehouse
ls -la`,
            hints: [
              'Create the `audit` directory first with `mkdir -p audit`. Then run `grep -E "format-version|current-snapshot-id" metadata/v3.metadata.json > audit/metadata_summary.txt`.',
              'Use `find warehouse -name "*.parquet" | grep -v "warehouse/staging" | sort > audit/live_parquet.txt` to list only live Parquet files.',
              'Finish with `chmod 755 scripts/compact.sh`, `rm warehouse/.stale.lock`, and `cat audit/metadata_summary.txt`.',
            ],
            solution: `mkdir -p audit
grep -E "format-version|current-snapshot-id" metadata/v3.metadata.json > audit/metadata_summary.txt
find warehouse -name "*.parquet" | grep -v "staging" | sort > audit/live_parquet.txt
chmod 755 scripts/compact.sh
rm warehouse/.stale.lock
cat audit/metadata_summary.txt`,
            solutionExplanation: `Each command maps directly to day-to-day lakehouse ops: verifying Iceberg format version and active snapshot pointer in \`metadata.json\`, distinguishing committed warehouse Parquet files from uncommitted staging artifacts, ensuring maintenance scripts are executable (\`755\`), and cleaning stale catalog locks before restarting.`,
            checks: [
              { type: 'fileExists', name: 'audit/metadata_summary.txt created', path: 'audit/metadata_summary.txt' },
              { type: 'fileContains', name: 'summary captures format-version 3', path: 'audit/metadata_summary.txt', text: '"format-version": 3' },
              { type: 'fileContains', name: 'summary captures current-snapshot-id', path: 'audit/metadata_summary.txt', text: '"current-snapshot-id": 884210' },
              { type: 'fileContains', name: 'live_parquet.txt includes gold orders parquet', path: 'audit/live_parquet.txt', text: 'gold/orders/part-0001.parquet' },
              { type: 'fileContains', name: 'live_parquet.txt includes silver customers parquet', path: 'audit/live_parquet.txt', text: 'silver/customers/part-0001.parquet' },
              { type: 'mode', name: 'scripts/compact.sh is executable (755)', path: 'scripts/compact.sh', mode: '755' },
              { type: 'fileMissing', name: 'warehouse/.stale.lock removed', path: 'warehouse/.stale.lock' },
              { type: 'outputContains', name: 'printed snapshot ID to terminal output', text: '884210' },
            ],
          },
        },
      ],
      commonMistakes: [
        'Giving compute clusters static wildcard S3 IAM keys (`s3:*` on `*`) instead of using catalog credential vending.',
        'Pointing two engines at the same S3 path using filesystem-only Iceberg HadoopCatalog (which lacks safe CAS on S3) instead of a proper REST/SQL/Glue/Polaris catalog.',
        'Running heavy Docker stacks (Spark + RustFS + Polaris + Trino + Airflow) simultaneously on an 8 GB laptop instead of using lightweight native PyIceberg + DuckDB.',
      ],
      troubleshooting: [
        {
          problem: 'PyIceberg fails connecting to the local S3 store (RustFS) with `EndpointConnectionError` or a DNS failure for `bucket.localhost`.',
          fix: 'A local S3 store is addressed path-style (`http://localhost:9000/<bucket>/<key>`), not with virtual-hosted bucket subdomains. Set `s3.endpoint=http://localhost:9000` and `s3.path-style-access=true` when you configure the client yourself (a `SqlCatalog`, or a catalog that does not vend storage settings). From inside another container use the Compose service name (`http://rustfs:9000`), never `localhost`.',
        },
        {
          problem: 'Writes through the REST catalog fail with `Could not resolve host: rustfs` (metadata calls such as `create_namespace` still work).',
          fix: 'The catalog handed your laptop the container-network address of the store. Metadata calls only touch the catalog, but the data-file upload runs on your laptop and uses the endpoint the catalog returned. Recreate the Polaris catalog with `endpoint` set to what your laptop can reach (`http://localhost:9000`) and `endpointInternal` set to what Polaris can reach (`http://rustfs:9000`); a catalog whose only endpoint is the Compose service name cannot serve host clients, and a client-side `s3.endpoint` does not override it.',
        },
        {
          problem: 'Every call fails with `NotFoundException: Unable to find warehouse warehouse` right after you restarted the Polaris container.',
          fix: 'This Compose file uses Polaris’s in-memory metastore, so a restart forgets the catalog (the tables’ files stay in RustFS). Run `docker compose -f docker-compose.lakehouse.yml run --rm polaris-init` to recreate it, then re-register or rebuild your tables; use a PostgreSQL metastore when the catalog must outlive the container.',
        },
        {
          problem: 'DuckDB `iceberg_scan` fails to read a v3 table or REST catalog table.',
          fix: 'Verify your DuckDB version (`duckdb --version`) and run `INSTALL iceberg; LOAD iceberg;`. For REST catalogs, use `ATTACH ... (TYPE iceberg, ENDPOINT ...)` rather than raw file paths.',
        },
      ],
      references: [
        {
          title: 'Apache Polaris Documentation — RBAC & Credential Vending',
          url: 'https://polaris.apache.org/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Iceberg REST Catalog Concepts',
          url: 'https://iceberg.apache.org/rest-catalog-spec/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'PyIceberg Official Documentation',
          url: 'https://py.iceberg.apache.org/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'DuckDB Iceberg Extension Documentation',
          url: 'https://duckdb.org/docs/extensions/iceberg.html',
          publisher: 'DuckDB Foundation',
        },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p8-m2-q1',
      prompt: 'Which failure mode occurs when a Spark job crashes halfway through writing 500 Parquet files into a raw Hive-style S3 folder?',
      options: [
        'S3 automatically rolls back the 250 uploaded files.',
        'Downstream readers immediately observe partial/corrupt data (dirty reads) because Hive tables lack atomic commit pointers.',
        'Parquet footers encrypt themselves.',
        'Kafka consumer lag resets to zero.',
      ],
      answer: 1,
      explanation:
        'S3 provides single-object atomicity, not multi-object transactions. In raw Hive directories, any file written before the crash is immediately visible to readers.',
      tags: ['lakehouse-acid'],
    },
    {
      kind: 'mcq',
      id: 'p8-m2-q2',
      prompt: 'What is the exact top-to-bottom order of Apache Iceberg’s 5-layer metadata hierarchy?',
      options: [
        'Catalog → Manifest File → Manifest List → Table Metadata JSON → Data File',
        'Catalog → Table Metadata JSON → Manifest List → Manifest File → Data File',
        'Manifest List → Catalog → Table Metadata JSON → Data File → Manifest File',
        'Table Metadata JSON → Catalog → Data File → Manifest List → Manifest File',
      ],
      answer: 1,
      explanation:
        'Iceberg resolves tables from Catalog pointer → Table Metadata JSON → Snapshot Manifest List (Avro) → Manifest Files (Avro) → Data/Delete Files (Parquet/Puffin).',
      tags: ['iceberg-architecture'],
    },
    {
      kind: 'mcq',
      id: 'p8-m2-q3',
      prompt: 'How does Iceberg eliminate expensive S3 `LIST` API calls during query planning?',
      options: [
        'By storing all data inside PostgreSQL instead of S3.',
        'By tracking every active file path and per-column min/max bounds inside Avro manifest files referenced by the snapshot.',
        'By limiting every table to a maximum of 10 Parquet files.',
        'By caching S3 directory listings inside DNS records.',
      ],
      answer: 1,
      explanation:
        'Iceberg query engines read the Manifest List and Manifest Files directly by exact URI from metadata, pruning partitions and individual data files using embedded statistics with zero S3 `LIST` calls.',
      tags: ['iceberg-architecture', 'manifest-pruning'],
    },
    {
      kind: 'truefalse',
      id: 'p8-m2-q4',
      prompt:
        'Iceberg Hidden Partitioning requires analysts to explicitly include a separate physical partition column (like `order_month`) in their `WHERE` clause to trigger partition pruning.',
      answer: false,
      explanation:
        'False. That was the legacy Hive trap! With Iceberg Hidden Partitioning, analysts filter directly on the natural timestamp column (`WHERE order_ts >= ...`) and Iceberg applies the partition transform automatically.',
      tags: ['iceberg-partitioning'],
    },
    {
      kind: 'mcq',
      id: 'p8-m2-q5',
      prompt: 'Which two major capabilities were introduced in Apache Iceberg Format Version 3 (v3)?',
      options: [
        'ZooKeeper metadata locks and Hive SerDes',
        'Binary Deletion Vectors (Roaring Bitmaps in Puffin files) and native Row Lineage tracking',
        'Removing Parquet support and requiring CSV files',
        'Disabling time travel to save disk space',
      ],
      answer: 1,
      explanation:
        'Iceberg v3 introduced file-local Binary Deletion Vectors (replacing scattered v2 delete files with O(1) Roaring Bitmaps) and Row Lineage (`_row_id` and `_last_updated_sequence_number`), alongside new types (`variant`, `timestamp_ns`, geospatial) and column defaults.',
      tags: ['iceberg-v3'],
    },
    {
      kind: 'fill',
      id: 'p8-m2-q6',
      prompt:
        'In Delta Lake, sequential JSON commit files and periodic Parquet checkpoints are stored inside the `___` subdirectory at the root of the table.',
      answers: [['_delta_log', '_delta_log/']],
      explanation:
        'Delta Lake stores every numbered JSON commit file (`000000...0000.json`) and consolidated Parquet checkpoint inside `_delta_log/`.',
      tags: ['delta-lake'],
    },
    {
      kind: 'mcq',
      id: 'p8-m2-q7',
      prompt: 'Why does Delta Lake write Parquet checkpoint files (typically every 10 commits)?',
      options: [
        'To encrypt the JSON files with KMS.',
        'To consolidate active file state so readers do not have to parse thousands of historical JSON commit files on every query.',
        'To replicate data to Apache Kafka.',
        'To delete active Parquet data files.',
      ],
      answer: 1,
      explanation:
        'Parquet checkpoints summarize the net active table state up to version N, allowing readers to load one checkpoint plus only the subsequent JSON commits.',
      tags: ['delta-lake'],
    },
    {
      kind: 'mcq',
      id: 'p8-m2-q8',
      prompt: 'What is the primary purpose of Delta Lake Universal Format (UniForm)?',
      options: [
        'To copy Parquet files into three separate S3 buckets.',
        'To asynchronously generate Iceberg-compatible metadata alongside `_delta_log` so Iceberg readers can query a Delta table with a single copy of Parquet data.',
        'To replace PostgreSQL with Delta Lake for OLTP workloads.',
        'To disable schema validation on writes.',
      ],
      answer: 1,
      explanation:
        'UniForm keeps a single copy of Parquet files while generating compatible Iceberg metadata, allowing Snowflake, Trino, or DuckDB to read Delta tables without data duplication.',
      tags: ['delta-uniform'],
    },
    {
      kind: 'truefalse',
      id: 'p8-m2-q9',
      prompt:
        'Delta Lake `VACUUM` with a retention period of 168 hours (7 days) removes unreferenced tombstoned Parquet files older than 7 days while protecting active queries and recent time travel.',
      answer: true,
      explanation:
        'True. `VACUUM` physically deletes files logically removed earlier than the retention window; 168 hours is the safe default to avoid pulling files out from under long-running readers.',
      tags: ['delta-lake', 'vacuum'],
    },
    {
      kind: 'mcq',
      id: 'p8-m2-q10',
      prompt: 'What distinguishes Apache Hudi’s core architecture from Iceberg and Delta Lake?',
      options: [
        'Hudi cannot store data in Parquet format.',
        'Hudi includes built-in record-level indexing (Bloom, Bucket, and Record Index) and Avro delta logs designed for high-frequency primary-key CDC upserts.',
        'Hudi requires ZooKeeper 3.x.',
        'Hudi only runs inside web browsers.',
      ],
      answer: 1,
      explanation:
        'Apache Hudi was designed around streaming primary-key upserts, offering built-in record-level indexing and Avro delta-log Merge-on-Read tables.',
      tags: ['apache-hudi'],
    },
    {
      kind: 'mcq',
      id: 'p8-m2-q11',
      prompt: 'In an enterprise Iceberg architecture using Apache Polaris, what does "credential vending" accomplish?',
      options: [
        'It emails permanent AWS root keys to every analyst.',
        'After verifying RBAC privileges, the catalog issues short-lived, prefix-scoped temporary cloud storage tokens so engines read authorized Parquet files directly without holding static bucket credentials.',
        'It caches all Parquet files inside the catalog’s RAM.',
        'It replaces TLS encryption with plaintext HTTP.',
      ],
      answer: 1,
      explanation:
        'Credential vending lets compute engines read S3/GCS/ADLS directly at full speed while enforcing least-privilege, short-lived, table-scoped credentials centrally from the catalog.',
      tags: ['apache-polaris', 'credential-vending'],
    },
    {
      kind: 'fill',
      id: 'p8-m2-q12',
      prompt:
        'In Apache Iceberg, the Write-Audit-Publish (WAP) pattern writes unverified batch data to an isolated Iceberg `___`, validates data quality checks, and only then fast-forwards `main`.',
      answers: [['branch']],
      explanation:
        'Iceberg supports Git-like table branches (and Nessie supports multi-table branches), allowing pipelines to write and audit data in isolation before atomically promoting it to `main`.',
      tags: ['iceberg-architecture', 'wap'],
    },
  ],
  assignment: {
    title: 'Module 2 Lab: Automated Lakehouse Maintenance & v3 Upgrade Planner',
    md: `As Northstar Commerce’s lakehouse grows to 150 Iceberg tables, unmaintained tables silently burn thousands of dollars in S3 storage and slow Trino queries to a crawl. Build a Python **Iceberg Table Health & Maintenance Planner** that analyzes catalog table telemetry and recommends the exact maintenance actions (\`rewrite_data_files\`, \`expire_snapshots\`, \`upgrade_to_v3\`).`,
    exercise: {
      kind: 'python',
      id: 'p8-m2-assign-ex1',
      title: 'Iceberg Fleet Maintenance & v3 Upgrade Planner',
      difficulty: 'advanced',
      tags: ['iceberg-maintenance', 'iceberg-v3', 'small-files'],
      prompt: `Read \`data/lakehouse_catalog_stats.json\`, a list of table stats objects with fields:
- \`table\` (str): fully qualified name (e.g. \`"gold.orders"\`)
- \`format_version\` (int): \`1\`, \`2\`, or \`3\`
- \`data_file_count\` (int)
- \`total_data_mb\` (float)
- \`delete_file_count\` (int)
- \`oldest_snapshot_age_days\` (int)
- \`expired_reclaimable_gb\` (float)

Implement \`build_maintenance_plan(stats_path: str) -> dict\`:
Evaluate every table against Northstar’s production maintenance rules:
1. **Needs Compaction (\`"compact"\`)**: \`data_file_count >= 50\` AND average file size (\`total_data_mb / data_file_count\`) \`< 64.0\` MB, **OR** \`delete_file_count >= 20\`.
2. **Needs Snapshot Expiration (\`"expire_snapshots"\`)**: \`oldest_snapshot_age_days > 14\` AND \`expired_reclaimable_gb >= 10.0\`.
3. **Needs Iceberg v3 Upgrade (\`"upgrade_to_v3"\`)**: \`format_version < 3\` AND \`delete_file_count >= 15\` (high MoR delete-file overhead that benefits immediately from v3 Binary Deletion Vectors!).
4. Return a dictionary with:
   - \`"table_actions"\`: dict[str, list[str]] mapping each table name to its sorted list of recommended actions (only include tables that have at least 1 action!)
   - \`"total_reclaimable_gb"\`: float — sum of \`expired_reclaimable_gb\` across all tables flagged for \`"expire_snapshots"\`, rounded to 2 decimals
   - \`"healthy_tables"\`: sorted list of table names needing zero actions.`,
      files: {
        'data/lakehouse_catalog_stats.json': JSON.stringify(
          [
            { table: 'bronze.clickstream', format_version: 2, data_file_count: 1200, total_data_mb: 18000.0, delete_file_count: 0, oldest_snapshot_age_days: 45, expired_reclaimable_gb: 320.5 },
            { table: 'silver.orders_cdc', format_version: 2, data_file_count: 80, total_data_mb: 12000.0, delete_file_count: 35, oldest_snapshot_age_days: 10, expired_reclaimable_gb: 40.0 },
            { table: 'gold.daily_revenue', format_version: 3, data_file_count: 12, total_data_mb: 2400.0, delete_file_count: 2, oldest_snapshot_age_days: 7, expired_reclaimable_gb: 1.2 },
            { table: 'silver.customers', format_version: 2, data_file_count: 25, total_data_mb: 4000.0, delete_file_count: 18, oldest_snapshot_age_days: 22, expired_reclaimable_gb: 15.75 },
            { table: 'bronze.fx_rates', format_version: 2, data_file_count: 10, total_data_mb: 2.0, delete_file_count: 0, oldest_snapshot_age_days: 30, expired_reclaimable_gb: 0.5 },
          ],
          null,
          2
        ),
      },
      starter: `import json


def build_maintenance_plan(stats_path: str) -> dict:
    # TODO: classify each Iceberg table against compaction, expiration, and v3 upgrade thresholds
    raise NotImplementedError
`,
      hints: [
        'Guard against division by zero when computing `avg_mb = t["total_data_mb"] / t["data_file_count"]` (only check `avg_mb < 64.0` when `data_file_count >= 50`).',
        'Check each of the three rules independently — a single table can receive multiple actions (remember to sort the action list per table!).',
        'Only add `t["expired_reclaimable_gb"]` to `total_reclaimable_gb` if `"expire_snapshots"` is in that table’s actions. Tables with zero actions go into `healthy_tables`.',
      ],
      solution: `import json


def build_maintenance_plan(stats_path: str) -> dict:
    with open(stats_path, "r", encoding="utf-8") as f:
        tables = json.load(f)

    table_actions: dict[str, list[str]] = {}
    healthy_tables: list[str] = []
    total_reclaimable_gb = 0.0

    for t in tables:
        actions: list[str] = []
        dfc = int(t["data_file_count"])
        avg_mb = (float(t["total_data_mb"]) / dfc) if dfc > 0 else 0.0

        if (dfc >= 50 and avg_mb < 64.0) or int(t["delete_file_count"]) >= 20:
            actions.append("compact")

        if int(t["oldest_snapshot_age_days"]) > 14 and float(t["expired_reclaimable_gb"]) >= 10.0:
            actions.append("expire_snapshots")
            total_reclaimable_gb += float(t["expired_reclaimable_gb"])

        if int(t["format_version"]) < 3 and int(t["delete_file_count"]) >= 15:
            actions.append("upgrade_to_v3")

        if actions:
            table_actions[t["table"]] = sorted(actions)
        else:
            healthy_tables.append(t["table"])

    return {
        "table_actions": table_actions,
        "total_reclaimable_gb": round(total_reclaimable_gb, 2),
        "healthy_tables": sorted(healthy_tables),
    }
`,
      solutionExplanation: `Look at how policy-driven fleet maintenance avoids wasted compute:
- \`bronze.clickstream\` averages only 15 MB/file across 1,200 files AND has 320.5 GB stuck in 45-day-old snapshots → \`["compact", "expire_snapshots"]\`.
- \`silver.orders_cdc\` has well-sized 150 MB data files, but 35 v2 delete files causing read amplification → \`["compact", "upgrade_to_v3"]\`.
- \`bronze.fx_rates\` is tiny (10 files, 0.5 GB reclaimable), so it stays in \`healthy_tables\` alongside \`gold.daily_revenue\` — no wasted compaction job!`,
      tests: [
        {
          name: 'recommends exact maintenance actions per table',
          code: `plan = build_maintenance_plan("data/lakehouse_catalog_stats.json")
assert plan["table_actions"] == {
    "bronze.clickstream": ["compact", "expire_snapshots"],
    "silver.orders_cdc": ["compact", "upgrade_to_v3"],
    "silver.customers": ["expire_snapshots", "upgrade_to_v3"],
}, f"Unexpected table_actions: {plan['table_actions']}"`,
        },
        {
          name: 'calculates reclaimable GB and identifies healthy tables accurately',
          code: `plan = build_maintenance_plan("data/lakehouse_catalog_stats.json")
assert plan["total_reclaimable_gb"] == 336.25, f"Expected 336.25, got {plan['total_reclaimable_gb']}"
assert plan["healthy_tables"] == ["bronze.fx_rates", "gold.daily_revenue"], f"Got {plan['healthy_tables']}"`,
        },
      ],
    },
  },
};
