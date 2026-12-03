import type { Module } from '../../types';
import { md } from './md';
import formats from './m3-l1-formats';
import compression from './m3-l2-compression-sizing';
import architectures from './m3-l3-storage-architectures';
import singleNode from './m3-l4-single-node-duckdb';

const avroSchemasJson = md`
{
  "v1": {
    "name": "OrderEvent",
    "fields": [
      {"name": "order_id",    "type": "int"},
      {"name": "customer_id", "type": "int"},
      {"name": "amount",      "type": "float"},
      {"name": "currency",    "type": "string", "default": "EUR"}
    ]
  },
  "v2_full": {
    "name": "OrderEvent",
    "fields": [
      {"name": "order_id",    "type": "int"},
      {"name": "customer_id", "type": "int"},
      {"name": "amount",      "type": "float"},
      {"name": "coupon_code", "type": "string", "default": ""}
    ]
  },
  "v2_backward_only": {
    "name": "OrderEvent",
    "fields": [
      {"name": "order_id",    "type": "long"},
      {"name": "customer_id", "type": "int"},
      {"name": "amount",      "type": "double"},
      {"name": "currency",    "type": "string", "default": "EUR"},
      {"name": "channel",     "type": "string", "default": "web"}
    ]
  },
  "v2_forward_only": {
    "name": "OrderEvent",
    "fields": [
      {"name": "order_id",    "type": "int"},
      {"name": "customer_id", "type": "int"},
      {"name": "amount",      "type": "float"},
      {"name": "currency",    "type": "string", "default": "EUR"},
      {"name": "device_id",   "type": "string"}
    ]
  },
  "v2_breaking": {
    "name": "OrderEvent",
    "fields": [
      {"name": "order_id",    "type": "string"},
      {"name": "amount",      "type": "float"},
      {"name": "currency",    "type": "string", "default": "EUR"},
      {"name": "device_id",   "type": "string"}
    ]
  }
}
`;

const avroCommon = md`
import json

# Allowed Avro primitive type promotions: writer_type -> set of valid reader_types
PROMOTIONS = {
    "int":    {"int", "long", "float", "double"},
    "long":   {"long", "float", "double"},
    "float":  {"float", "double"},
    "double": {"double"},
    "string": {"string", "bytes"},
    "bytes":  {"bytes", "string"},
    "boolean": {"boolean"},
}


def load_schemas(path="schemas/order_events.json"):
    with open(path) as f:
        return json.load(f)
`;

const avroStarter = md`
${''}`.concat(avroCommon, md`


def can_read(writer_schema, reader_schema):
    """Return (ok: bool, issues: list[str]) checking whether reader_schema can read
    data written with writer_schema under Avro schema-resolution rules:
      1. Every field in reader_schema that is missing from writer_schema MUST have a 'default' key.
      2. Every field present in BOTH schemas must have writer_type promotable to reader_type (PROMOTIONS).
      3. Extra fields in writer_schema not in reader_schema are safely ignored.
    """
    return True, []


def check_compatibility(old_schema, new_schema):
    """Return:
      {
        "backward": bool,   # new_schema can read data written by old_schema
        "forward":  bool,   # old_schema can read data written by new_schema
        "full":     bool,   # both backward and forward
        "backward_issues": list[str],
        "forward_issues":  list[str],
      }
    """
    return {}
`);

const avroSolution = md`
${''}`.concat(avroCommon, md`


def can_read(writer_schema, reader_schema):
    """Check Avro schema resolution: can reader_schema read data written with writer_schema?"""
    writer_fields = {f["name"]: f for f in writer_schema["fields"]}
    issues = []

    for r_field in reader_schema["fields"]:
        name = r_field["name"]
        if name not in writer_fields:
            if "default" not in r_field:
                issues.append(f"missing_default:{name}")
        else:
            w_type = writer_fields[name]["type"]
            r_type = r_field["type"]
            if r_type not in PROMOTIONS.get(w_type, {w_type}):
                issues.append(f"incompatible_type:{name}:{w_type}->{r_type}")

    return len(issues) == 0, issues


def check_compatibility(old_schema, new_schema):
    """Evaluate backward, forward and full Avro schema compatibility."""
    backward, backward_issues = can_read(old_schema, new_schema)
    forward, forward_issues = can_read(new_schema, old_schema)
    return {
        "backward": backward,
        "forward": forward,
        "full": backward and forward,
        "backward_issues": backward_issues,
        "forward_issues": forward_issues,
    }
`);

const module3: Module = {
  id: 'p4-m3-data-formats-and-storage',
  title: 'Data formats and storage',
  summary:
    'Choosing file formats (CSV, JSON/JSONL, XML, Avro, Parquet, ORC), compression codecs and splittability, partitioning and small-file compaction, comparing OLAP warehouses, data lakes and lakehouses, and single-node analytics with DuckDB.',
  objectives: [
    'Choose the right file format for landing, streaming and analytical layers based on row vs columnar layout, schemas and I/O',
    'Explain Parquet internals (row groups, column chunks, pages, encodings, footer stats) and predicate pushdown',
    'Select compression codecs (Zstd, Snappy, Gzip, LZ4) with splittability in mind and prevent the small-files problem',
    'Compare OLTP vs OLAP and architect appropriately across cloud data warehouses, data lakes and Open Table Format lakehouses',
    'Verify Avro backward, forward and full schema-evolution compatibility programmatically',
    'Query Parquet locally with DuckDB under memory, thread and spill limits, and size a workload to decide when to scale out',
  ],
  lessons: [formats, compression, architectures, singleNode],
  quiz: [
    {
      kind: 'mcq',
      id: 'p4-m3q-single-node-signal',
      prompt: 'Which is the best measurable reason to move a workload from DuckDB on one laptop to a distributed engine or scale-out warehouse?',
      options: [
        'The table has more than a hundred million rows',
        'The working set exceeds memory plus spill capacity, or many users query at once and queue behind each other',
        'The files are stored as Parquet',
        'The team likes clusters',
      ],
      answer: 1,
      explanation: 'Row count alone says little. Bytes scanned after pruning, spill capacity and concurrency are what a single node runs out of.',
      tags: ['right-sizing', 'single-node'],
    },
    {
      kind: 'mcq',
      id: 'p4-m3q-schema-rename',
      prompt: 'A column is renamed in new Parquet files written to the same folder as old files. A query that selects the new name sees…',
      options: [
        'The right values for every file',
        'NULLs for the old files, with no error, because plain Parquet files are matched by column name',
        'An automatic conversion of old values',
        'A guaranteed error',
      ],
      answer: 1,
      explanation: 'Name-matched formats fill missing columns with NULL. Tables that track columns by ID (Iceberg) or an expand-and-contract migration avoid the silent gap.',
      tags: ['schema-evolution', 'parquet'],
    },
    {
      kind: 'mcq',
      id: 'p4-m3q-columnar-compression',
      prompt: 'Why does Apache Parquet compress the same dataset 3–10× smaller than CSV or JSON?',
      options: [
        'Parquet drops unused columns automatically when writing',
        'Columnar layout groups values of the same data type together, enabling specialised encodings (dictionary, RLE, delta) before compression',
        'Parquet removes all decimal precision from numeric columns',
        'Parquet uses XML tags internally',
      ],
      answer: 1,
      explanation:
        'Storing each column contiguously means adjacent values share the same type and repeat heavily, making **dictionary encoding**, **RLE** and **delta encoding** dramatically more effective than compressing heterogeneous rows.',
      tags: ['parquet', 'compression'],
    },
    {
      kind: 'mcq',
      id: 'p4-m3q-parquet-footer',
      prompt: 'Where does Apache Parquet store the schema, column byte offsets and per-row-group min/max statistics?',
      options: [
        'In a separate CSV sidecar file',
        'At the beginning of every single row',
        'In the Thrift footer at the end of the file (so writers can stream data and compute stats before writing metadata)',
        'Only inside an external PostgreSQL database',
      ],
      answer: 2,
      explanation:
        'Parquet writes metadata in the **footer at the end** because exact byte offsets and min/max statistics are only known after all row groups have been written. Readers jump directly to the end of the file to read the footer first.',
      tags: ['parquet'],
    },
    {
      kind: 'truefalse',
      id: 'p4-m3q-predicate-pushdown-exact',
      prompt: 'If a Parquet row group\'s footer says `country.min = "AT"` and `country.max = "PT"`, the query engine can skip reading that row group for `WHERE country = \'DE\'`.',
      answer: false,
      explanation:
        'Because `"AT" <= "DE" <= "PT"`, `"DE"` falls **inside** the `[min, max]` interval, so the row group *may* contain matching rows and **must be read**. Predicate pushdown only skips when the value lies strictly *outside* `[min, max]`.',
      tags: ['parquet', 'predicate-pushdown'],
    },
    {
      kind: 'mcq',
      id: 'p4-m3q-avro-backward',
      prompt: 'In Apache Avro, which schema change is **backward-compatible** (new consumers can still read historical data written with the old schema)?',
      options: [
        'Adding a new required field with no default value',
        'Adding a new field that has a default value',
        'Changing `order_id` from `string` to `int`',
        'Renaming a field without aliases or defaults',
      ],
      answer: 1,
      explanation:
        'When a new reader reads old data that lacks the new field, Avro fills in the field\'s **default value**. Without a default, reading old records fails.',
      tags: ['avro', 'schema-evolution'],
    },
    {
      kind: 'mcq',
      id: 'p4-m3q-orc-vs-parquet',
      prompt: 'How does Apache ORC compare to Apache Parquet?',
      options: [
        'ORC is a row-oriented JSON format while Parquet is columnar',
        'Both are columnar binary formats with statistics and compression (ORC uses stripes and grew from Hive; Parquet is the dominant cross-engine lakehouse default)',
        'ORC is an Open Table Format that replaces Iceberg',
        'ORC does not support compression',
      ],
      answer: 1,
      explanation:
        'Both **ORC** and **Parquet** are columnar binary formats with footer statistics and predicate pushdown. ORC originated in Hive; Parquet became the universal cross-engine standard across DuckDB, Spark, Snowflake, BigQuery, Iceberg and Delta.',
      tags: ['data-formats', 'parquet'],
    },
    {
      kind: 'mcq',
      id: 'p4-m3q-gzip-csv',
      prompt: 'A partner sends a single 15 GB `transactions.csv.gz` file every night. Why is reading it slow even on a 32-core cluster?',
      options: [
        'Gzip cannot compress numbers',
        'Raw Gzip streams are non-splittable, so only one core can decompress the file serially from byte 0',
        'S3 throttles `.gz` extensions',
        'CSV headers cannot be read in parallel',
      ],
      answer: 1,
      explanation:
        'Raw `.csv.gz` is **not splittable** — decompression state depends on all preceding bytes. Splitting into multiple ~128–256 MB files or converting to Parquet + Zstd restores full parallelism.',
      tags: ['compression', 'splittability'],
    },
    {
      kind: 'fill',
      id: 'p4-m3q-target-file-size',
      prompt: 'To avoid the small-files problem on cloud object storage without limiting parallelism, Parquet files should typically target ___ MB to 512 MB compressed.',
      answers: [['128', '100', '128 mb']],
      explanation:
        'Targeting **128 MB–512 MB** per Parquet file amortises object-storage HTTP `GET` and footer-parsing overhead while giving query engines plenty of parallel units of work.',
      tags: ['small-files', 'compaction'],
    },
    {
      kind: 'mcq',
      id: 'p4-m3q-bad-partition-key',
      prompt: 'Which column is the **worst** choice for Hive-style directory partitioning on PineCart\'s `orders` table?',
      options: ['`order_month`', '`order_date`', '`customer_id` (2 million distinct values)', '`region` (4 values)'],
      answer: 2,
      explanation:
        'Partitioning on a high-cardinality column like `customer_id` creates **2 million tiny directories and files** — catastrophic over-partitioning. Use low-cardinality date columns for partitions and sorting/clustering for high-cardinality filters.',
      tags: ['partitioning', 'small-files'],
    },
    {
      kind: 'mcq',
      id: 'p4-m3q-hive-lake-flaw',
      prompt: 'Which problem directly motivated Open Table Formats (Apache Iceberg, Delta Lake, Apache Hudi) on top of cloud object storage?',
      options: [
        'Object storage cannot store files larger than 1 MB',
        'Raw directory-based lakes lack ACID transactions, suffer dirty reads on failed writes, cannot safely run row-level updates/deletes, and incur slow `LIST` calls',
        'Parquet cannot be stored on Amazon S3',
        'SQL cannot query columnar files',
      ],
      answer: 1,
      explanation:
        'Open Table Formats add a versioned metadata/snapshot layer on top of immutable Parquet files, bringing **ACID commits, snapshot isolation, time travel, safe deletes/merges and manifest-based planning** to object storage.',
      tags: ['lakehouse', 'open-table-formats'],
    },
    {
      kind: 'truefalse',
      id: 'p4-m3q-lakehouse-lockin',
      prompt: 'A key advantage of an Apache Iceberg lakehouse over a legacy proprietary data warehouse is that multiple engines (DuckDB, Spark, Trino, Snowflake, BigQuery) can query the same open Parquet files on your own object storage without duplicating data.',
      answer: true,
      explanation:
        'Separating open storage + open table metadata from compute engines lets teams pick the best engine per workload (e.g., DuckDB for lightweight jobs, Spark for TB shuffles, Snowflake/BI for dashboards) on **one single copy of data**.',
      tags: ['lakehouse', 'open-table-formats'],
    },
    {
      kind: 'mcq',
      id: 'p4-m3q-grouping-fn',
      prompt: 'In PostgreSQL, why should you use `GROUPING(category) = 1` rather than `category IS NULL` to label subtotal rows produced by `GROUP BY ROLLUP (channel, category)`?',
      options: [
        'Because PostgreSQL forbids `IS NULL` in `CASE` expressions',
        'Because `category` may contain legitimate NULL data rows, whereas `GROUPING(category)` returns 1 *only* for synthetic rollup subtotal rows',
        'Because `GROUPING()` automatically sorts results alphabetically',
        'Because `ROLLUP` replaces NULL data with empty strings',
      ],
      answer: 1,
      explanation:
        '`GROUPING(expr)` distinguishes real `NULL` values (`0`) from super-aggregate subtotal placeholders (`1`), preventing real uncategorised products from being mislabelled as `"ALL CATEGORIES"`.',
      tags: ['olap', 'sql-rollup'],
    },
    {
      kind: 'fill',
      id: 'p4-m3q-schema-on-read',
      prompt: 'Whereas traditional data warehouses enforce schema-on-write, raw data lakes traditionally apply structure only when querying, a model known as ___.',
      answers: [['schema-on-read', 'schema on read']],
      explanation:
        '**Schema-on-read** lets raw lakes ingest diverse files quickly without up-front DDL, though without discipline (Silver validation or Iceberg schema enforcement) it can degrade into a data swamp.',
      tags: ['data-lake', 'data-warehouse'],
    },
  ],
  assignment: {
    title: 'Design PineCart\'s storage architecture & build an Avro compatibility gate',
    md: md`
PineCart's platform now handles 50 GB/month of orders, 800 GB/month of clickstream events and 5 GB/month of partner CSVs.

**Written part (in your notes):** write a short one-page storage recommendation covering:
1. Which **file format** and **compression codec** you choose for Bronze (raw), Silver (cleaned) and Gold (marts) — and why.
2. Your **partitioning and compaction strategy** for clickstream vs orders (preventing both small files and over-partitioning).
3. Whether PineCart should use a **managed cloud warehouse**, a **raw data lake**, or a **lakehouse** today — stating the trade-offs explicitly.

**Graded part:** implement a CI schema-evolution gate in Python that checks Avro **backward**, **forward** and **full** compatibility before a producer team can deploy a schema change.
`,
    exercise: {
      kind: 'python',
      id: 'p4-ex-avro-schema-compat',
      title: 'Build an Avro schema-evolution compatibility checker',
      difficulty: 'intermediate',
      tags: ['avro', 'schema-evolution', 'data-contracts', 'python-dicts'],
      files: { 'schemas/order_events.json': avroSchemasJson },
      prompt: md`
\`schemas/order_events.json\` contains PineCart's \`OrderEvent\` schema \`v1\` plus four proposed \`v2\` evolutions. Each schema has \`{"name": ..., "fields": [{"name": ..., "type": ..., "default"?: ...}, ...]}\`. The allowed Avro primitive type promotions map \`PROMOTIONS\` is provided.

Implement two functions:

1. **\`can_read(writer_schema, reader_schema)\`** — returns \`(ok, issues)\` checking whether a consumer using \`reader_schema\` can safely read records written with \`writer_schema\`:
   - For every field in \`reader_schema["fields"]\` (in order):
     - If the field is **not** in \`writer_schema\`, it **must** have a \`"default"\` key in \`reader_schema\`; otherwise append \`f"missing_default:{name}"\` to \`issues\`.
     - If the field **is** in \`writer_schema\`, \`reader_type\` must be in \`PROMOTIONS[writer_type]\`; otherwise append \`f"incompatible_type:{name}:{writer_type}->{reader_type}"\` to \`issues\`.
   - Extra fields present in \`writer_schema\` but absent from \`reader_schema\` are safely ignored (not an issue).
   - \`ok\` is \`len(issues) == 0\`.

2. **\`check_compatibility(old_schema, new_schema)\`** — returns:
   - \`"backward"\`: \`can_read(old_schema, new_schema)[0]\` (new readers read old data)
   - \`"forward"\`: \`can_read(new_schema, old_schema)[0]\` (old readers read new data)
   - \`"full"\`: \`backward and forward\`
   - \`"backward_issues"\`: issues list from \`can_read(old_schema, new_schema)\`
   - \`"forward_issues"\`: issues list from \`can_read(new_schema, old_schema)\`
`,
      starter: avroStarter,
      hints: [
        'Index writer fields by name first: `writer_fields = {f["name"]: f for f in writer_schema["fields"]}`.',
        'Watch the `"default"` check carefully: use `"default" not in r_field` — NOT `not r_field.get("default")`, because an empty string `""`, `0` or `False` is a completely valid default value!',
        'Look at the symmetry of Avro evolution: **backward** is `can_read(old_schema, new_schema)` and **forward** is simply `can_read(new_schema, old_schema)` (swapping writer and reader!).',
        'Verify with `v2_backward_only`: widening `int -> long` and `float -> double` is allowed when `old` writes and `new` reads (backward=True), but `long -> int` and `double -> float` are NOT allowed in reverse (forward=False)!',
      ],
      solution: avroSolution,
      solutionExplanation: md`
All of Avro's compatibility matrix collapses cleanly into **one directional function** \`can_read(writer, reader)\`:

- **\`v1 → v2_full\`:** drops \`currency\` (which had a default in \`v1\`, so old readers can still read new messages!) and adds \`coupon_code\` with \`default: ""\` (so new readers can still read old messages!). Result: **FULL** compatibility.
- **\`v1 → v2_backward_only\`:** widens \`order_id\` (\`int → long\`) and \`amount\` (\`float → double\`) and adds \`channel\` with a default. New readers safely promote old values (**backward = True**), but old readers cannot narrow \`long → int\` or \`double → float\` (**forward = False**).
- **\`v1 → v2_forward_only\`:** adds \`device_id\` **without a default**. Old readers simply ignore the unknown field (**forward = True**), but new readers crash on old records that lack \`device_id\` (**backward = False**).
- **\`v1 → v2_breaking\`:** changes \`order_id\` from \`int\` to \`string\`, drops required \`customer_id\` (no default in \`v1\`), and adds required \`device_id\` (no default in \`v2\`). Fails **both** directions.

A subtle Python trap avoided here: checking \`"default" not in r_field\` rather than \`not r_field.get("default")\` ensures falsy defaults like \`""\`, \`0\`, \`False\` or \`None\` are recognised as valid defaults. Real Schema Registries (Confluent, AWS Glue, Apicurio) run this exact compatibility check on every schema registration!
`,
      tests: [
        {
          name: 'v2_full is backward, forward and full compatible (including empty-string default)',
          code: md`
s = load_schemas()
res = check_compatibility(s["v1"], s["v2_full"])
assert res["backward"] is True and res["forward"] is True and res["full"] is True, f"v2_full must be FULL compatible, got {res}"
assert res["backward_issues"] == [] and res["forward_issues"] == []
`,
        },
        {
          name: 'v2_backward_only allows type widening backward but rejects narrowing forward',
          code: md`
s = load_schemas()
res = check_compatibility(s["v1"], s["v2_backward_only"])
assert res["backward"] is True, f"int->long and float->double must be backward compatible: {res}"
assert res["forward"] is False and res["full"] is False, f"narrowing long->int / double->float must fail forward: {res}"
assert set(res["forward_issues"]) == {"incompatible_type:order_id:long->int", "incompatible_type:amount:double->float"}, f"wrong forward_issues: {res['forward_issues']}"
`,
        },
        {
          name: 'v2_forward_only fails backward when a new field lacks a default',
          code: md`
s = load_schemas()
res = check_compatibility(s["v1"], s["v2_forward_only"])
assert res["backward"] is False and res["forward"] is True and res["full"] is False, f"unexpected result: {res}"
assert res["backward_issues"] == ["missing_default:device_id"], f"wrong backward_issues: {res['backward_issues']}"
`,
        },
        {
          name: 'v2_breaking fails both backward and forward with exact issue codes',
          code: md`
s = load_schemas()
res = check_compatibility(s["v1"], s["v2_breaking"])
assert res["backward"] is False and res["forward"] is False and res["full"] is False
assert set(res["backward_issues"]) == {"incompatible_type:order_id:int->string", "missing_default:device_id"}, f"wrong backward_issues: {res['backward_issues']}"
assert set(res["forward_issues"]) == {"incompatible_type:order_id:string->int", "missing_default:customer_id"}, f"wrong forward_issues: {res['forward_issues']}"
`,
        },
      ],
    },
  },
};

export default module3;
