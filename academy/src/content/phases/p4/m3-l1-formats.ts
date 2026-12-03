import type { Lesson } from '../../types';
import { md } from './md';

const parquetFooterJson = md`
{
  "file": "s3://pinecart-lake/silver/orders/2026-11.parquet",
  "row_groups": [
    {
      "id": 0,
      "num_rows": 250000,
      "columns": {
        "order_id":    {"bytes": 1200000, "min": 1,            "max": 250000,       "null_count": 0},
        "order_date":  {"bytes": 400000,  "min": "2026-11-01", "max": "2026-11-05", "null_count": 0},
        "country":     {"bytes": 180000,  "min": "AT",         "max": "ES",         "null_count": 0},
        "amount":      {"bytes": 950000,  "min": 5.00,         "max": 480.00,       "null_count": 0},
        "coupon_code": {"bytes": 320000,  "min": "AUTUMN10",   "max": "WELCOME5",   "null_count": 250000},
        "payload_raw": {"bytes": 14500000,"min": "{",          "max": "}",          "null_count": 0}
      }
    },
    {
      "id": 1,
      "num_rows": 250000,
      "columns": {
        "order_id":    {"bytes": 1200000, "min": 250001,       "max": 500000,       "null_count": 0},
        "order_date":  {"bytes": 400000,  "min": "2026-11-06", "max": "2026-11-10", "null_count": 0},
        "country":     {"bytes": 190000,  "min": "DE",         "max": "NL",         "null_count": 0},
        "amount":      {"bytes": 960000,  "min": 8.50,         "max": 1250.00,      "null_count": 12},
        "coupon_code": {"bytes": 350000,  "min": "BF20",       "max": "VIP15",      "null_count": 210000},
        "payload_raw": {"bytes": 14800000,"min": "{",          "max": "}",          "null_count": 0}
      }
    },
    {
      "id": 2,
      "num_rows": 250000,
      "columns": {
        "order_id":    {"bytes": 1200000, "min": 500001,       "max": 750000,       "null_count": 0},
        "order_date":  {"bytes": 400000,  "min": "2026-11-11", "max": "2026-11-15", "null_count": 0},
        "country":     {"bytes": 175000,  "min": "BE",         "max": "PT",         "null_count": 0},
        "amount":      {"bytes": 940000,  "min": 4.00,         "max": 390.00,       "null_count": 0},
        "coupon_code": {"bytes": 310000,  "min": "BF20",       "max": "WELCOME5",   "null_count": 245000},
        "payload_raw": {"bytes": 14200000,"min": "{",          "max": "}",          "null_count": 0}
      }
    },
    {
      "id": 3,
      "num_rows": 250000,
      "columns": {
        "order_id":    {"bytes": 1200000, "min": 750001,       "max": 1000000,      "null_count": 0},
        "order_date":  {"bytes": 400000,  "min": "2026-11-16", "max": "2026-11-20", "null_count": 0},
        "country":     {"bytes": 185000,  "min": "DE",         "max": "FR",         "null_count": 0},
        "amount":      {"bytes": 980000,  "min": 12.00,        "max": 2400.00,      "null_count": 0},
        "coupon_code": {"bytes": 360000,  "min": "BF20",       "max": "VIP15",      "null_count": 190000},
        "payload_raw": {"bytes": 15100000,"min": "{",          "max": "}",          "null_count": 0}
      }
    },
    {
      "id": 4,
      "num_rows": 250000,
      "columns": {
        "order_id":    {"bytes": 1200000, "min": 1000001,      "max": 1250000,      "null_count": 0},
        "order_date":  {"bytes": 400000,  "min": "2026-11-21", "max": "2026-11-25", "null_count": 0},
        "country":     {"bytes": 190000,  "min": "ES",         "max": "PT",         "null_count": 0},
        "amount":      {"bytes": 970000,  "min": 10.00,        "max": 950.00,       "null_count": 0},
        "coupon_code": {"bytes": 340000,  "min": "BF20",       "max": "BF50",       "null_count": 120000},
        "payload_raw": {"bytes": 14600000,"min": "{",          "max": "}",          "null_count": 0}
      }
    },
    {
      "id": 5,
      "num_rows": 250000,
      "columns": {
        "order_id":    {"bytes": 1200000, "min": 1250001,      "max": 1500000,      "null_count": 0},
        "order_date":  {"bytes": 400000,  "min": "2026-11-26", "max": "2026-11-30", "null_count": 0},
        "country":     {"bytes": 195000,  "min": "DE",         "max": "GB",         "null_count": 0},
        "amount":      {"bytes": 990000,  "min": 15.00,        "max": 3200.00,      "null_count": 0},
        "coupon_code": {"bytes": 370000,  "min": "BF20",       "max": "CYBER30",    "null_count": 90000},
        "payload_raw": {"bytes": 15000000,"min": "{",          "max": "}",          "null_count": 0}
      }
    }
  ]
}
`;

const pushdownCommon = md`
import json


def load_footer(path="meta/orders_parquet_footer.json"):
    with open(path) as f:
        return json.load(f)
`;

const pushdownStarter = md`
${''}`.concat(pushdownCommon, md`


def row_group_may_match(rg, predicates):
    """Return False if footer stats prove NO row in rg can satisfy all predicates; True otherwise.

    Each predicate is a tuple:
      (col, "=", value)
      (col, ">=", value)
      (col, "<=", value)
      (col, "IS NOT NULL", None)
    """
    return True


def plan_parquet_scan(footer, select_cols, predicates):
    """Return a dict describing the pruned scan:
      - read_row_groups: list of row group ids that must be read
      - skipped_row_groups: list of row group ids pruned by predicates
      - columns_read: sorted list of unique columns needed (select_cols U predicate columns)
      - bytes_read: total bytes of columns_read inside read_row_groups
      - full_file_bytes: total bytes of ALL columns across ALL row groups
      - pct_saved: round((1 - bytes_read / full_file_bytes) * 100, 2)
    """
    return {}
`);

const pushdownSolution = md`
${''}`.concat(pushdownCommon, md`


def row_group_may_match(rg, predicates):
    """Return False if footer stats prove NO row in rg can satisfy all predicates; True otherwise."""
    cols = rg["columns"]
    num_rows = rg["num_rows"]
    for col, op, val in predicates:
        stats = cols[col]
        all_null = stats["null_count"] >= num_rows
        if op == "IS NOT NULL":
            if all_null:
                return False
        elif op == "=":
            if all_null or val < stats["min"] or val > stats["max"]:
                return False
        elif op == ">=":
            if all_null or stats["max"] < val:
                return False
        elif op == "<=":
            if all_null or stats["min"] > val:
                return False
        else:
            raise ValueError(f"Unsupported operator: {op}")
    return True


def plan_parquet_scan(footer, select_cols, predicates):
    """Simulate Parquet column pruning + row-group predicate pushdown."""
    row_groups = footer["row_groups"]
    full_file_bytes = sum(
        col_meta["bytes"]
        for rg in row_groups
        for col_meta in rg["columns"].values()
    )

    needed_cols = sorted(set(select_cols) | {col for col, _, _ in predicates})
    read_rgs = []
    skipped_rgs = []
    bytes_read = 0

    for rg in row_groups:
        if row_group_may_match(rg, predicates):
            read_rgs.append(rg["id"])
            bytes_read += sum(rg["columns"][c]["bytes"] for c in needed_cols)
        else:
            skipped_rgs.append(rg["id"])

    pct_saved = round((1 - bytes_read / full_file_bytes) * 100, 2) if full_file_bytes else 0.0
    return {
        "read_row_groups": read_rgs,
        "skipped_row_groups": skipped_rgs,
        "columns_read": needed_cols,
        "bytes_read": bytes_read,
        "full_file_bytes": full_file_bytes,
        "pct_saved": pct_saved,
    }
`);

const lesson: Lesson = {
  id: 'p4-data-formats',
  title: 'Data file formats: CSV, JSON, XML, Parquet, Avro and ORC',
  summary:
    'Why file format choices change query speed and cloud bills by an order of magnitude — comparing row-oriented text formats, Avro schema evolution, and columnar Parquet/ORC internals.',
  minutes: 85,
  objectives: [
    'Compare CSV, JSON/JSON Lines and XML and explain where each breaks down at scale',
    'Contrast row-oriented and columnar storage layouts and identify which workload each accelerates',
    'Explain Apache Parquet internals: magic bytes, row groups, column chunks, pages, encodings and footer statistics',
    'Calculate I/O savings from column pruning and row-group predicate pushdown',
    'Explain how Apache Avro stores schemas and handles backward, forward and full schema evolution, and where Apache ORC fits',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## Why file format choices matter before you write a single query

PineCart's analytics team stores 500 GB of historical orders in object storage (Amazon S3) as daily **CSV** files with 20 columns. An analyst wants last week's total revenue by country:

\`\`\`sql
SELECT country, SUM(amount)
FROM orders
WHERE order_date >= '2026-11-24'
GROUP BY country;
\`\`\`

Only **3 of the 20 columns** (\`order_date\`, \`country\`, \`amount\`) are needed, and only **2% of the rows** match the date filter. Yet because the files are plain CSV:

1. The engine must read **all 500 GB** off storage — every byte of the 17 unused columns (including giant free-text delivery notes and raw JSON blobs).
2. The CPU must scan every character for commas, quotes and newlines, and parse text strings like \`"45.99"\` into numbers over and over again.
3. On pay-per-terabyte query engines (Amazon Athena, BigQuery external tables), you literally pay for all 500 GB scanned on every run.

Convert the exact same data to **Apache Parquet** and sort it by \`order_date\`: the file shrinks to ~100 GB through columnar compression, column pruning drops 17 columns immediately, and footer statistics skip 98% of row groups. Your query reads **~0.3 GB instead of 500 GB** — over 1,000× less I/O and orders of magnitude faster and cheaper.

Understanding file formats is one of the highest-leverage fundamentals in data engineering.

## Row-oriented text formats: CSV, JSON and XML

Text formats are **human-readable** and **row-oriented**: all fields of row 1 sit side by side on disk, followed by all fields of row 2. That makes them easy to inspect with \`head\` or append to line by line, but expensive for analytics.

### CSV (Comma-Separated Values)
- **Strengths:** universal — every tool from Excel to PostgreSQL \`COPY\` speaks it; compact for flat numbers and short strings.
- **Weaknesses:**
  - **No schema or data types.** Is \`"0042"\` a zip code string or the integer \`42\`? Is \`""\` an empty string or \`NULL\`? Every reader guesses differently.
  - **No nested structures.** Arrays or nested customer addresses must be stuffed into escaped strings.
  - **Fragile parsing.** Commas, quotes and embedded newlines inside text fields break naive splitters (always use a real RFC 4180 parser like Python's \`csv\` module, never \`line.split(",")\`).
- **When to use it:** ad-hoc exports for spreadsheets, tiny lookup tables, legacy partner drops you cannot negotiate away. Never as the primary storage format of an analytical platform.

### JSON and JSON Lines (NDJSON)
- **JSON** represents nested objects, arrays, numbers, booleans and \`null\` natively — making it the standard language of REST APIs and web events.
- **JSON Lines (\`.jsonl\` / NDJSON)** puts **one JSON object per line** instead of wrapping the whole file in \`[ ... ]\`. Why does that matter? A 10 GB JSON array must be parsed from character 1 to the closing \`]\` as one giant object; a 10 GB JSON Lines file can be streamed line by line and split across 32 CPU cores at any newline boundary.
- **Weaknesses:** every single row repeats every field name (\`"customer_email":\`, \`"order_date":\`), bloating storage 3–8× compared to binary formats, and types are still weak (no native \`date\`, \`timestamp\` or exact \`decimal\` type — dates and money travel as strings).
- **When to use it:** raw API landing zones (Bronze layer), event payloads, configuration and semi-structured logs.

### XML (Extensible Markup Language)
- XML wraps values in opening and closing tags (\`<amount currency="EUR">45.99</amount>\`), supports namespaces and formal validation via XSD schemas.
- **Weaknesses:** even more verbose than JSON and slower to parse.
- **When you meet it:** rarely chosen for greenfield pipelines, but still ubiquitous in banking (SEPA / ISO 20022 payment files), healthcare, government open data and legacy enterprise ERPs. Extract and convert it to Parquet or relational tables as early as possible.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-jsonl-vs-json',
          prompt: 'PineCart lands 20 GB of raw API responses per day into object storage. Why is JSON Lines (one object per line) much better than a single JSON array `[ {...}, {...} ]`?',
          options: [
            'JSON Lines supports native decimal and timestamp data types',
            'JSON Lines removes repeated field names from each record',
            'JSON Lines can be streamed line-by-line and split across parallel workers without loading the entire file into memory',
            'JSON Lines is columnar and supports predicate pushdown',
          ],
          answer: 2,
          explanation:
            'Because each line is an independent JSON document, workers can seek to newline boundaries and process chunks in parallel with constant memory. JSON Lines still repeats keys and lacks native date/decimal types — it is still row-oriented text.',
          tags: ['data-formats', 'json-lines'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-csv-types',
          prompt: 'CSV files store column data types in their header row so readers always distinguish NULL, empty strings, integers and text reliably.',
          answer: false,
          explanation:
            'A CSV header only holds column *names* (and headers are optional). Every cell is untyped text, so readers must infer types and often misread zip codes, dates or empty strings vs NULL.',
          tags: ['data-formats'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Row-oriented binary: Apache Avro and schema evolution

What if you need **row-oriented** writes (appending one event at a time to a Kafka topic or CDC log) without paying JSON's key-repetition tax or CSV's missing-schema hazard? That is **Apache Avro**.

- **Schema stored once, not per row.** An Avro data file writes its schema (expressed in JSON) once in the file header, followed by tightly packed binary rows with **zero field names** inside the payload. In Kafka, producers don't even put the schema in every message — they register it in a **Schema Registry** and prefix each message with a 4-byte schema ID!
- **Rich types:** primitives (\`int\`, \`long\`, \`float\`, \`double\`, \`boolean\`, \`string\`, \`bytes\`), logical types (\`date\`, \`timestamp-millis\`, \`decimal\`), and nested records, arrays, maps and unions (how nullable fields are modeled: \`["null", "string"]\`).
- **Splittable:** Avro files insert 16-byte sync markers between blocks so distributed engines can split a large file across workers.

### Schema evolution: changing schemas without breaking pipelines
Schemas *always* change — PineCart adds a \`coupon_code\` field or retires an old \`legacy_channel\` field. Avro was designed for **schema evolution** by comparing the **writer schema** (used when the data was written) with the **reader schema** (expected by the consumer):

| Compatibility mode | What it guarantees | Example safe change |
|---|---|---|
| **Backward** | New readers can read **old** data | Add a new field *with a default value*; remove an existing field |
| **Forward** | Old readers can read **new** data | Add a new field (old readers ignore unknown fields); remove a field *that had a default value* |
| **Full** | Both backward **and** forward | Add or remove only optional fields **with default values** |

Avro also allows safe **type promotion** when reading (for example reading an old \`int\` as a \`long\`, \`float\` or \`double\`), while rejecting incompatible changes like changing \`string\` to \`int\`. You will implement a schema-evolution compatibility checker in this module's assignment.

### Schema evolution beyond Avro: names, positions and IDs

Avro has a writer schema and a reader schema to compare. Plain files and tables do not, so what survives a schema change depends on **how a reader finds a column**:

| Reader finds a column by… | Formats | Adding a column | Renaming a column | Reordering columns |
|---|---|---|---|---|
| **Position** | CSV without a header contract | Silent shift if added in the middle | Invisible (and meaning may change) | Silently wrong data |
| **Name** | JSON, Avro, Parquet in a plain folder | Old files read the new column as NULL (or its default) | The old name no longer matches: **NULLs**, no error | Harmless |
| **Unique column ID** | Apache Iceberg tables | Safe, metadata only | Safe: the ID stays the same | Safe |

Apache Iceberg's documentation makes the last row explicit: schema updates (add, drop, rename, widen a type, reorder) are *metadata changes* that rewrite no data files, because each column is tracked by a unique ID and added columns never read values from another column.

In a **plain folder of Parquet files** each file carries its own schema, so a table spanning old and new files must be reconciled at read time (Spark's \`mergeSchema\` option, DuckDB's \`union_by_name = true\`, which fills missing columns with NULL). It works, but nothing stops two writers from drifting apart, which is why teams move shared data to a table format or a schema registry.

Rules of thumb that hold in almost every system:

- **Adding a nullable column (or one with a default) is safe.** Everything else needs a plan.
- **Widening a type is safe, narrowing is not.** Avro promotes \`int\` to \`long\`, \`float\` or \`double\`, and \`long\` to \`float\` or \`double\` (note that \`long\` to \`float\` can lose precision), but you cannot read a \`long\` as an \`int\`. Iceberg allows widening, not narrowing.
- **Never rename in place in a name-matched format.** Use *expand and contract*: add the new column, populate both, migrate every reader, and only then drop the old one.
- **The schema cannot see a change of meaning.** If \`amount\` silently switches from cents to euros, every type check passes and every total is wrong by 100x. That is a job for the data contract in Module 4, not for the file format.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-evo-rename-parquet',
          prompt: 'A column `amount` is renamed to `total` in new Parquet files written to the same folder. A reader that selects `total` over old and new files together will most likely see…',
          options: [
            'The correct values for all files, because Parquet tracks renames',
            'NULL for every row from the old files, with no error, because Parquet files in a plain folder are matched by column name',
            'An error that stops the query',
            'The old values converted automatically',
          ],
          answer: 1,
          explanation:
            'Plain Parquet matches by name. Old files have no `total` column, so a union-by-name read fills it with NULL. Iceberg avoids this because it tracks columns by ID, but in a bare folder you need expand-and-contract or a backfill.',
          tags: ['schema-evolution', 'parquet'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-evo-safe-changes',
          prompt: 'Which change is generally SAFE for readers of existing data?',
          options: [
            'Narrowing `long` to `int`',
            'Adding a nullable column (or one with a default) at the end',
            'Renaming a column in a name-matched format',
            'Changing `amount` from cents to euros but keeping the type',
          ],
          answer: 1,
          explanation:
            'Old data simply has no value for the new column (NULL or the default). Narrowing can overflow, renaming breaks name matching, and a change of unit passes every type check while corrupting every total.',
          tags: ['schema-evolution', 'compatibility'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Columnar binary: Apache Parquet (and Apache ORC)

For analytical queries — scanning millions of rows across a handful of columns — row-oriented formats still force you to read every unused column. **Columnar formats** flip the layout on disk: all values of column A are stored contiguously, then all values of column B, then column C.

\`\`\`mermaid
flowchart TB
  subgraph Row["Row-oriented (CSV / JSON / Avro) — great for single-row writes & lookups"]
    direction LR
    r1["Row 1: 1001, DE, 45.99"] --> r2["Row 2: 1002, DE, 120.00"] --> r3["Row 3: 1003, PT, 8.50"]
  end
  subgraph Col["Columnar (Parquet / ORC) — great for analytics & compression"]
    direction TB
    c1["Column order_id: 1001 | 1002 | 1003  → delta encoding"]
    c2["Column country:  DE | DE | PT        → dictionary + RLE"]
    c3["Column amount:   45.99 | 120.00 | 8.50 → tight numeric pages"]
  end
\`\`\`

Two massive advantages fall straight out of columnar layout:

1. **Column pruning (projection pushdown):** a query asking for \`country\` and \`amount\` reads *only* those two column chunks and never touches the other 18 columns on disk.
2. **Dramatically better compression:** every value in a column has the **same data type** and often repeats. Instead of compressing mixed text + dates + floats together, Parquet applies specialised **encodings** *before* general-purpose compression:
   - **Dictionary encoding:** stores \`["DE", "PT", "ES"]\` once and replaces millions of strings with tiny integers (\`0, 0, 1, ...\`).
   - **Run-Length Encoding (RLE) & Bit-Packing:** 50,000 consecutive \`"DE"\` values become \`(count=50000, value=0)\` — a few bytes!
   - **Delta encoding:** sorted timestamps or auto-incrementing \`order_id\`s store only the tiny differences between consecutive values.

### Inside a Parquet file

Parquet is not purely columnar end-to-end — it is a **hybrid layout** so a reader can still reconstruct rows without seeking gigabytes apart:

\`\`\`mermaid
flowchart TB
  M1["4-byte Magic Header: PAR1"]
  subgraph RG1["Row Group 1 (horizontal slice of rows)"]
    direction LR
    CC1["Column Chunk: order_id<br/>[Data Pages]"]
    CC2["Column Chunk: order_date<br/>[Data Pages]"]
    CC3["Column Chunk: amount<br/>[Dict + Data Pages]"]
  end
  subgraph RG2["Row Group 2 (next slice of rows)"]
    direction LR
    CC4["Column Chunk: order_id"]
    CC5["Column Chunk: order_date"]
    CC6["Column Chunk: amount"]
  end
  FT["Thrift File Footer<br/>• Full schema<br/>• Byte offsets of every Row Group & Column Chunk<br/>• Min, Max, Null count per column per Row Group"]
  M2["4-byte Footer Length + Magic Trailer: PAR1"]
  M1 --> RG1 --> RG2 --> FT --> M2
\`\`\`

Look at what happens when DuckDB, Spark, Trino or Snowflake queries a Parquet file:

1. **Read the footer first** (one tiny range request at the end of the file).
2. **Predicate pushdown (row-group skipping):** suppose your query has \`WHERE order_date >= '2026-11-26' AND amount >= 1000\`. For Row Group 0, the footer says \`order_date.max = '2026-11-05'\`. No row in Row Group 0 can *possibly* match — **skip the entire row group without reading a byte of it!**
3. **Column pruning:** for the surviving row groups, fetch *only* the byte ranges of the column chunks referenced in \`SELECT\` and \`WHERE\`.

Notice one subtle requirement for predicate pushdown to shine: **data ordering**. If rows are randomly shuffled across row groups, every row group's \`order_date\` spans \`2026-11-01\` to \`2026-11-30\`, so min/max stats can skip *nothing*. Sorting data by common filter columns (like \`order_date\` or \`customer_id\`) before writing Parquet turns min/max ranges tight and non-overlapping!

**How big is a row group?** It is a *writer setting*, and writers disagree. The Parquet documentation recommends large row groups (512 MB to 1 GB) for sequential-I/O friendly, HDFS-style layouts, while DuckDB's own Parquet writer cuts row groups of 122,880 rows by default (its \`ROW_GROUP_SIZE\` option sets the minimum number of rows). Bigger groups give more room to compress and fewer metadata entries; smaller groups give finer-grained skipping and more parallelism within a file. Inspect your files (\`parquet_metadata()\` in DuckDB, \`read_metadata()\` in PyArrow) rather than assuming a size.

### What about Apache ORC?
**Apache ORC** (*Optimized Row Columnar*) grew out of the Apache Hive ecosystem and solves the same analytical problem as Parquet: horizontal **stripes** (analogous to row groups; the ORC writer's default stripe size is 64 MB), built-in lightweight indexes every 10,000 rows, columnar encodings and footer statistics. ORC excels in legacy Hive/Hadoop stacks. In 2026, **Parquet** is the dominant cross-engine default across cloud warehouses, DuckDB, Polars, Spark, Snowflake, BigQuery, Apache Iceberg and Delta Lake — so default to Parquet unless an existing Hive/Presto platform specifically standardises on ORC.
`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Format cheat sheet: one rule of thumb',
      md: md`
- **Analytical tables & lakehouse storage (Silver / Gold, BI, ML training):** **Parquet** (columnar, fast reads, universal).
- **Streaming messages, CDC & write-heavy row logs (Kafka, Schema Registry):** **Avro** (row-oriented, compact binary, strict schema evolution).
- **Raw API / webhook landing (Bronze):** **JSON Lines** (preserves exact source payloads, splittable, easy to inspect) — or Parquet once schema is known.
- **Human spreadsheet hand-offs only:** **CSV**.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-parquet-pushdown-sort',
          prompt: 'PineCart wrote 100 million orders to Parquet, but `WHERE order_date = \'2026-11-28\'` still reads 100% of the row groups. What is the most likely reason?',
          options: [
            'Parquet does not store min/max statistics for date columns',
            'Rows were written in random order (e.g. sorted by `customer_id`), so every row group has `min=2026-01-01` and `max=2026-11-30`',
            'Predicate pushdown only works on CSV files',
            'Column pruning disables predicate pushdown',
          ],
          answer: 1,
          explanation:
            'Min/max statistics can only prune a row group when the target value falls *outside* `[min, max]`. If dates are scattered across every row group, every row group\'s range overlaps the filter and must be read. Sorting (or partitioning/clustering) by `order_date` creates narrow, non-overlapping ranges.',
          tags: ['parquet', 'predicate-pushdown'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-avro-vs-parquet',
          prompt: 'Which format is purpose-built for compact, row-by-row streaming events in Kafka with strict schema evolution via a Schema Registry?',
          options: ['CSV', 'Apache Parquet', 'Apache Avro', 'XML'],
          answer: 2,
          explanation:
            '**Apache Avro** is row-oriented binary with a separate JSON schema and formal backward/forward/full evolution rules, making it ideal for single-record streaming messages. Parquet buffers entire row groups before writing, so it is built for analytical files, not per-message transport.',
          tags: ['avro', 'data-formats'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p4-ex-parquet-pushdown',
        title: 'Simulate Parquet column pruning and predicate pushdown',
        difficulty: 'intermediate',
        tags: ['parquet', 'predicate-pushdown', 'column-pruning', 'python-json'],
        files: { 'meta/orders_parquet_footer.json': parquetFooterJson },
        prompt: md`
\`meta/orders_parquet_footer.json\` contains a simplified Parquet file footer for 1.5 million PineCart orders split across **6 row groups** (id \`0\`..\`5\`), sorted by \`order_date\`. Notice that \`payload_raw\` is ~14.5 MB per row group while \`country\` is only ~180 KB.

Implement two functions:

1. **\`row_group_may_match(rg, predicates)\`** — returns \`False\` if the row group's column statistics (\`min\`, \`max\`, \`null_count\`) **prove** no row in \`rg\` can satisfy *all* predicates (AND semantics); otherwise returns \`True\`. Supported predicates are tuples \`(col, op, val)\`:
   - \`(col, "=", val)\` → impossible if all rows are null (\`null_count >= num_rows\`) OR \`val < min\` OR \`val > max\`.
   - \`(col, ">=", val)\` → impossible if all rows are null OR \`max < val\`.
   - \`(col, "<=", val)\` → impossible if all rows are null OR \`min > val\`.
   - \`(col, "IS NOT NULL", None)\` → impossible if \`null_count >= num_rows\`.

2. **\`plan_parquet_scan(footer, select_cols, predicates)\`** — returns a dict:
   - \`"read_row_groups"\`: list of surviving row-group \`id\`s (in file order)
   - \`"skipped_row_groups"\`: list of pruned row-group \`id\`s (in file order)
   - \`"columns_read"\`: sorted list of unique columns required (both \`select_cols\` AND any column referenced in \`predicates\`)
   - \`"bytes_read"\`: sum of \`bytes\` of \`columns_read\` inside \`read_row_groups\`
   - \`"full_file_bytes"\`: sum of \`bytes\` of **all** columns across **all** row groups
   - \`"pct_saved"\`: \`round((1 - bytes_read / full_file_bytes) * 100, 2)\`
`,
        starter: pushdownStarter,
        hints: [
          'In `row_group_may_match`, iterate through `(col, op, val)` in `predicates`. Look up `stats = rg["columns"][col]` and check `all_null = stats["null_count"] >= rg["num_rows"]`.',
          'Remember: a row group can ONLY be skipped when the predicate is provably impossible for EVERY row in it. For `">="`, if `stats["max"] < val`, no row can reach `val`, so return `False`. For `"="`, return `False` if `val < stats["min"] or val > stats["max"]`.',
          'For column pruning, the engine must read every column in `select_cols` PLUS every column in `predicates` (otherwise it cannot evaluate the `WHERE` filter on the surviving row groups!): `needed_cols = sorted(set(select_cols) | {col for col, _, _ in predicates})`.',
          'Sum `rg["columns"][c]["bytes"]` for `c in needed_cols` only when `row_group_may_match(rg, predicates)` is `True`.',
        ],
        solution: pushdownSolution,
        solutionExplanation: md`
This ~45-line planner mirrors what DuckDB, Spark and Trino actually execute when reading a Parquet file footer:

- **Soundness over guesswork:** min/max pruning never produces *false negatives*. If \`min="DE"\` and \`max="NL"\` and you search for \`country = "FR"\`, \`"DE" <= "FR" <= "NL"\`, so the row group *may* contain France and must be read — even if France happens not to be present. Conversely, if \`max = "ES"\`, France (\`"FR" > "ES"\`) is provably absent and the row group is safely skipped.
- **All-null shortcut:** Row Group 0 has \`null_count == 250000 == num_rows\` for \`coupon_code\`, so \`coupon_code IS NOT NULL\` skips Row Group 0 completely.
- **Why \`columns_read\` includes filter columns:** even if a query only \`SELECT\`s \`amount\`, filtering on \`order_date\` requires reading the \`order_date\` column chunk in surviving row groups to evaluate the predicate row-by-row.
- **Real impact:** querying \`SELECT country, amount WHERE order_date >= '2026-11-26' AND amount >= 1000\` reads only Row Group 5 and 3 small columns — **1.58 MB out of 106.59 MB (98.51% I/O saved!)** because the giant \`payload_raw\` column and 5 out of 6 row groups are never touched.
`,
        tests: [
          {
            name: 'prunes row groups and unused columns for a date + amount query',
            code: md`
footer = load_footer()
plan = plan_parquet_scan(
    footer,
    select_cols=["country", "amount"],
    predicates=[("order_date", ">=", "2026-11-26"), ("amount", ">=", 1000)],
)
assert plan["read_row_groups"] == [5], f"only row group 5 can match, got {plan['read_row_groups']}"
assert plan["skipped_row_groups"] == [0, 1, 2, 3, 4], f"wrong skipped list: {plan['skipped_row_groups']}"
assert plan["columns_read"] == ["amount", "country", "order_date"], f"filter column order_date must be included: {plan['columns_read']}"
assert plan["bytes_read"] == 195000 + 990000 + 400000, f"unexpected bytes_read: {plan['bytes_read']}"
assert plan["pct_saved"] > 98.0, f"expected >98% saved, got {plan['pct_saved']}"
`,
          },
          {
            name: 'skips all-null row group on IS NOT NULL predicate',
            code: md`
footer = load_footer()
plan = plan_parquet_scan(
    footer,
    select_cols=["order_id"],
    predicates=[("coupon_code", "IS NOT NULL", None)],
)
assert plan["read_row_groups"] == [1, 2, 3, 4, 5], f"row group 0 is 100% null coupon_code and must be skipped, got {plan['read_row_groups']}"
assert plan["skipped_row_groups"] == [0], f"expected [0] skipped, got {plan['skipped_row_groups']}"
assert plan["columns_read"] == ["coupon_code", "order_id"]
`,
          },
          {
            name: 'handles equality and upper-bound predicates across multiple row groups',
            code: md`
footer = load_footer()
plan = plan_parquet_scan(
    footer,
    select_cols=["order_id", "amount"],
    predicates=[("country", "=", "PT"), ("order_date", "<=", "2026-11-22")],
)
# country PT is within [min,max] for RG 2 (BE..PT) and RG 4 (ES..PT); both have order_date min <= 2026-11-22
assert plan["read_row_groups"] == [2, 4], f"expected row groups [2, 4], got {plan['read_row_groups']}"
assert plan["skipped_row_groups"] == [0, 1, 3, 5]
`,
          },
          {
            name: 'returns 0 bytes read (100% saved) when no row group can match',
            code: md`
footer = load_footer()
plan = plan_parquet_scan(
    footer,
    select_cols=["order_id"],
    predicates=[("amount", ">=", 5000)],
)
assert plan["read_row_groups"] == [], f"no row group has max >= 5000, got {plan['read_row_groups']}"
assert plan["bytes_read"] == 0 and plan["pct_saved"] == 100.0
`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## How data teams use this at work

- **Inspect before assuming.** On your own machine (macOS Apple Silicon or an 8 GB Linux laptop), you can inspect real Parquet footers in milliseconds without loading the data using \`pyarrow.parquet.read_metadata("orders.parquet")\` or DuckDB's \`SELECT * FROM parquet_metadata('orders.parquet')\`.
- **Match format to layer.** At PineCart: Kafka topics carry **Avro** events validated by Schema Registry; raw API dumps land in Bronze as **JSON Lines**; Silver and Gold tables live in **Parquet** sorted by \`order_date\`.
- **Beware schema-on-write surprises.** Parquet files inside the same folder must agree on column types — if Monday's file writes \`amount\` as \`INT64\` and Tuesday's writes \`DOUBLE\`, readers crash with a schema-merge error. Always cast explicitly before writing Parquet.
`,
    },
  ],
  commonMistakes: [
    'Using CSV for multi-gigabyte analytical tables — paying 10–100× extra in storage, scan cost and brittle type parsing.',
    'Writing a single massive JSON array instead of JSON Lines, making files unsplittable and blowing up parser memory.',
    'Expecting Parquet predicate pushdown to speed up queries on randomly ordered data where every row group spans the entire min–max range.',
    'Forgetting that Avro backward compatibility requires default values on newly added fields.',
    'Writing Parquet files with inconsistent column types across batches (e.g., int64 on one day and float64 on the next).',
  ],
  troubleshooting: [
    {
      problem: 'row_group_may_match keeps Row Group 0 for `coupon_code IS NOT NULL` because `min`/`max` are strings.',
      fix: 'Check `stats["null_count"] >= rg["num_rows"]` first — when every row in a row group is null, `IS NOT NULL` (and equality/range filters) cannot match any row.',
    },
    {
      problem: 'bytes_read is lower than expected because filter columns were omitted.',
      fix: 'Include BOTH `select_cols` and the columns appearing in `predicates` in `columns_read` — the query engine must read a column to evaluate its `WHERE` condition.',
    },
    {
      problem: 'String comparison in Python for ISO dates (`"2026-11-26" >= "2026-11-05"`).',
      fix: 'Because ISO-8601 `YYYY-MM-DD` strings sort lexicographically in chronological order, standard `<` and `>` work directly on them — another reason to always format dates as `YYYY-MM-DD`!',
    },
  ],
  references: [
    { title: 'Apache Parquet File Format Specification', url: 'https://parquet.apache.org/docs/file-format/', publisher: 'Apache Software Foundation' },
    { title: 'Apache Avro Specification — Schema Resolution', url: 'https://avro.apache.org/docs/1.12.0/specification/#schema-resolution', publisher: 'Apache Software Foundation' },
    { title: 'Apache ORC Specification', url: 'https://orc.apache.org/docs/', publisher: 'Apache Software Foundation' },
    { title: 'RFC 4180 — Common Format and MIME Type for CSV Files', url: 'https://www.rfc-editor.org/rfc/rfc4180', publisher: 'IETF' },
    { title: 'JSON Lines Format', url: 'https://jsonlines.org/', publisher: 'JSON Lines' },
    { title: 'Apache Iceberg: Evolution (schema and partition evolution)', url: 'https://iceberg.apache.org/docs/latest/evolution/', publisher: 'Apache Software Foundation' },
    { title: 'Apache Parquet: Configurations (row group and data page size)', url: 'https://parquet.apache.org/docs/file-format/configurations/', publisher: 'Apache Software Foundation' },
    { title: 'DuckDB: Tips for reading and writing Parquet files', url: 'https://duckdb.org/docs/2.0/data/parquet/tips', publisher: 'DuckDB Foundation' },
    { title: 'PyArrow Parquet Documentation', url: 'https://arrow.apache.org/docs/python/parquet/index.html', publisher: 'Apache Arrow' },
  ],
};

export default lesson;
