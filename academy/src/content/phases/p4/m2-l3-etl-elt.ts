import type { Lesson } from '../../types';
import { md } from './md';

/* ------------------------------------------------------------------ */
/* Python exercise: a small, idempotent ETL                             */
/* ------------------------------------------------------------------ */

const landingCsv = md`
order_id,customer_email,amount,currency,status,ordered_at
1001, Ana@Example.com ,45.99,EUR,PAID,2026-11-30T09:00:00Z
1002,ben@example.com,"1,200.00",EUR,paid,2026-11-30T09:10:00Z
1003,carla@example.com,8.50,eur,Refunded,2026-11-30T09:20:00Z
1002,ben@example.com,"1,200.00",EUR,paid,2026-11-30T09:10:00Z
1004,dan@example.com,,EUR,paid,2026-11-30T09:30:00Z
1005,EVE@example.com,19.90,EUR,cancelled,2026-11-30T10:00:00Z
1006,femi@example.com,abc,EUR,paid,2026-11-30T10:30:00Z
`;

const etlCommon = md`
import csv
import json
import os
from decimal import Decimal, InvalidOperation

IN_PATH = "landing/orders_2026-11-30.csv"
OUT_PATH = "warehouse/orders/date=2026-11-30/orders.jsonl"


def extract(path):
    """E: read the landed CSV exactly as it is (every value is a string)."""
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))
`;

const etlRun = md`


def run_pipeline(in_path=IN_PATH, out_path=OUT_PATH):
    rows = extract(in_path)
    records, stats = transform(rows)
    load(records, out_path)
    return {**stats, "loaded": len(records)}
`;

const etlStarter = md`
${''}`.concat(etlCommon, md`


def transform(rows):
    """T: clean and type the rows. Returns (records, stats)."""
    stats = {"read": len(rows), "duplicates": 0, "rejected": 0}
    records = []
    for row in rows:
        records.append({
            "order_id": int(row["order_id"]),
            "customer_email": row["customer_email"],
            "amount_cents": row["amount"],
            "currency": row["currency"],
            "status": row["status"],
            "ordered_at": row["ordered_at"],
        })
    return records, stats


def load(records, out_path):
    """L: write the records as JSON Lines."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "a") as f:
        for r in records:
            f.write(json.dumps(r) + "\n")
`, etlRun);

const etlSolution = md`
${''}`.concat(etlCommon, md`


def to_cents(text):
    """'1,200.00' -> 120000; returns None when the amount is missing or not a number."""
    cleaned = (text or "").strip().replace(",", "")
    if not cleaned:
        return None
    try:
        return int(Decimal(cleaned) * 100)
    except InvalidOperation:
        return None


def transform(rows):
    """T: clean and type the rows. Returns (records, stats)."""
    stats = {"read": len(rows), "duplicates": 0, "rejected": 0}
    records = []
    seen = set()
    for row in rows:
        order_id = int(row["order_id"])
        if order_id in seen:
            stats["duplicates"] += 1
            continue
        cents = to_cents(row["amount"])
        if cents is None:
            stats["rejected"] += 1
            continue
        seen.add(order_id)
        records.append({
            "order_id": order_id,
            "customer_email": row["customer_email"].strip().lower(),
            "amount_cents": cents,
            "currency": row["currency"].strip().upper(),
            "status": row["status"].strip().lower(),
            "ordered_at": row["ordered_at"],
        })
    return records, stats


def load(records, out_path):
    """L: replace the partition file atomically, so reruns never duplicate."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    tmp_path = out_path + ".tmp"
    with open(tmp_path, "w") as f:
        for r in records:
            f.write(json.dumps(r) + "\n")
    os.replace(tmp_path, out_path)
`, etlRun);

/* ------------------------------------------------------------------ */
/* SQL exercise: ELT — transform raw JSON inside the database           */
/* ------------------------------------------------------------------ */

const eltSetup = md`
CREATE TABLE raw_orders (
  load_id   int         NOT NULL,
  loaded_at timestamptz NOT NULL,
  payload   jsonb       NOT NULL
);
INSERT INTO raw_orders VALUES
  (1, '2026-11-30 10:00+00', '{"id": "1001", "customer": {"email": " Ana@Example.com "}, "amount": "45.99",   "status": "PAID",     "ordered_at": "2026-11-30T09:00:00Z"}'),
  (1, '2026-11-30 10:00+00', '{"id": "1002", "customer": {"email": "ben@example.com"},    "amount": "1200.00", "status": "paid",     "ordered_at": "2026-11-30T09:10:00Z"}'),
  (1, '2026-11-30 10:00+00', '{"id": "1003", "customer": {"email": "carla@example.com"},  "amount": "8.50",    "status": "placed",   "ordered_at": "2026-11-30T09:20:00Z"}'),
  (2, '2026-11-30 11:00+00', '{"id": "1003", "customer": {"email": "carla@example.com"},  "amount": "8.50",    "status": "Refunded", "ordered_at": "2026-11-30T09:20:00Z"}'),
  (2, '2026-11-30 11:00+00', '{"id": "1004", "customer": {"email": "dan@example.com"},    "amount": null,      "status": "paid",     "ordered_at": "2026-11-30T09:30:00Z"}'),
  (2, '2026-11-30 11:00+00', '{"id": "1005", "customer": {"email": "EVE@example.com"},    "amount": "19.90",   "status": "cancelled","ordered_at": "2026-11-30T10:00:00Z"}');

-- grader helper: simulates the loader landing a new batch, then reads your view
CREATE FUNCTION p4_view_sees_new_load() RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO raw_orders VALUES
    (3, '2026-11-30 12:00+00', '{"id": "1001", "customer": {"email": "ana@example.com"}, "amount": "45.99", "status": "refunded", "ordered_at": "2026-11-30T09:00:00Z"}');
  RETURN (SELECT status FROM stg_orders WHERE order_id = 1001) = 'refunded'
     AND (SELECT count(*) FROM stg_orders) = 5;
END $$;
`;

const eltExpected = md`
SELECT * FROM (VALUES
  (1001, 'ana@example.com',   45.99::numeric,   'paid',      timestamptz '2026-11-30 09:00+00'),
  (1002, 'ben@example.com',   1200.00::numeric, 'paid',      timestamptz '2026-11-30 09:10+00'),
  (1003, 'carla@example.com', 8.50::numeric,    'refunded',  timestamptz '2026-11-30 09:20+00'),
  (1004, 'dan@example.com',   NULL::numeric,    'paid',      timestamptz '2026-11-30 09:30+00'),
  (1005, 'eve@example.com',   19.90::numeric,   'cancelled', timestamptz '2026-11-30 10:00+00')
) AS t(order_id, customer_email, amount, status, ordered_at)
`;

const lesson: Lesson = {
  id: 'p4-etl-vs-elt',
  title: 'ETL vs ELT: building a pipeline step by step',
  summary:
    'Where transformation happens and why it moved into the warehouse, when ETL is still the right call, and a complete small pipeline built twice: in Python (ETL) and in SQL (ELT).',
  minutes: 90,
  objectives: [
    'Explain ETL and ELT, why the industry shifted toward ELT, and the cases where ETL is still the better fit',
    'Break a pipeline into extract, transform and load steps with clear responsibilities',
    'Build an idempotent Python ETL that parses, cleans, deduplicates and atomically writes a partition',
    'Transform raw JSON into a typed, deduplicated staging view inside PostgreSQL (ELT)',
    'Explain what zero-ETL replaces (extract and load, not transformation) and what reverse ETL does',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## Two orders for the same three letters

Every pipeline **extracts** data from a source, **transforms** it into something useful, and **loads** it into a destination. The question is the order.

- **ETL — extract, transform, load.** Data is transformed on a separate processing server (an ETL tool, a Python job, a Spark cluster) and only the finished result is loaded into the warehouse.
- **ELT — extract, load, transform.** Raw data is loaded into the warehouse or lakehouse first, then transformed *inside* it with SQL (typically managed by **dbt**).

\`\`\`mermaid
flowchart LR
  subgraph ETL["ETL"]
    direction LR
    s1[(Sources)] --> e1["Extract"] --> t1["Transform<br/>(ETL server / Python / Spark)"] --> l1["Load"] --> w1[("Warehouse:<br/>clean tables only")]
  end
  subgraph ELT["ELT"]
    direction LR
    s2[(Sources)] --> e2["Extract"] --> l2["Load"] --> r2[("Warehouse:<br/>raw tables")] --> t2["Transform in SQL<br/>(dbt models)"] --> m2[("Warehouse:<br/>clean models")]
  end
\`\`\`

## Why ELT became the default

ETL dominated for decades because warehouse compute was **expensive and fixed**: an on-premises appliance sized for the queries analysts ran. You could not afford to land raw data there and churn through it, so data was shrunk and cleaned before it arrived.

Cloud warehouses (BigQuery, Snowflake, Redshift, Databricks SQL, Fabric) changed the economics: storage is cheap, compute scales on demand and is separate from storage. That makes ELT attractive:

- **Raw history is kept.** When a business rule changes ("revenue should exclude gift cards"), you re-run SQL over the raw data you already have. With ETL, the raw data was thrown away after transformation and you must re-extract — if the source still has it.
- **One language for transformations.** SQL is what analysts and analytics engineers already know, so more people can read and change the logic.
- **Better tooling.** dbt adds version control, testing, documentation and lineage to SQL transformations.
- **Simpler extraction.** Loaders become generic "copy this table/API into raw" tools — which is exactly what Fivetran, Airbyte and similar products sell.

## When ETL is still the right choice

ELT is a default, not a law. Transform **before** loading when:

- **Sensitive data must not land.** If a field may not be stored in the warehouse (card numbers, health data), it must be removed or tokenised in flight. "Load it, then delete it" is a compliance breach.
- **The destination cannot transform.** Loading into an operational database, a search index, a CRM or an API means the data must arrive in its final shape.
- **The transformation is not SQL-shaped.** Parsing PDFs, resizing images, calling an ML model, complex Python libraries.
- **Volume must shrink first.** Billions of raw IoT readings per hour might be aggregated to one row per device-minute before loading to keep warehouse cost sane.
- **Streaming enrichment.** Joining events with reference data in flight (Kafka Streams, Flink) before they reach the destination.

In practice most stacks are a hybrid sometimes called **EtLT**: a light "t" during extraction (drop secrets, fix encodings, add load metadata), then the heavy "T" in the warehouse.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-etl-when',
          prompt: 'PineCart receives support tickets that may contain customers\' full card numbers typed into free text. Policy forbids storing card numbers in the warehouse. What should the pipeline do?',
          options: [
            'ELT: load raw tickets, then a dbt model masks card numbers',
            'ETL (or EtLT): detect and mask card numbers in flight, before anything is loaded',
            'Load raw tickets and restrict access to the raw table',
            'Skip loading tickets entirely',
          ],
          answer: 1,
          explanation:
            'If data **must not be stored**, it has to be removed *before* the load — a transformation in flight. Masking after loading means card numbers already landed (and were likely backed up and replicated); restricting access does not change that they are stored. Skipping tickets throws away useful data.',
          tags: ['etl-vs-elt', 'security'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-elt-rerun',
          prompt: 'One advantage of ELT is that a changed business rule can be applied to past data by re-running transformations over the raw tables already in the warehouse.',
          answer: true,
          explanation:
            'Keeping raw data in the warehouse means history can be **re-transformed** at any time. In classic ETL the raw data is usually discarded, so a rule change needs a re-extraction from the source.',
          tags: ['etl-vs-elt'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Zero-ETL and reverse ETL: two more directions

**Zero-ETL** is a product feature, not a technique: the *platform* replicates data from an operational source into the analytical store for you, with no pipeline you write or schedule. A concrete example is Amazon Redshift's zero-ETL integrations, whose documentation lists sources such as Amazon Aurora (MySQL and PostgreSQL-compatible), Amazon RDS, DynamoDB and several SaaS applications. The change data is copied continuously, so the warehouse is a near-real-time replica of the source tables.

What you get is the **Extract and Load** for free. What you still own:

- **The T.** The replica is a raw copy shaped like the source schema, which is the same job as bronze: you still need cleaning, dedup, modeling and tests on top.
- **What gets replicated.** Every column that is copied is stored. If a column holds data that must not land in the warehouse, zero-ETL does not remove the compliance problem (check what filtering the integration supports before enabling it).
- **Lock-in and cost.** The mechanism belongs to one cloud and a list of supported source/destination pairs. Teams that need several clouds or an unsupported source keep a loader tool.

Zero-ETL is attractive when the source and destination are both in the same cloud provider's supported pairs and a raw, near-real-time copy is what you wanted anyway. It replaces the *extract-and-load* tool, not the transformation layer.

**Reverse ETL** flows the other way: it takes modeled data **out of the warehouse and into operational tools**: a "churn risk" score pushed to the CRM so sales sees it, an audience segment pushed to an ads platform, a product's computed stock level pushed to the storefront. It matters because the warehouse is where the metric is defined once, and it should not be re-implemented in every tool. The engineering concerns are the mirror image of ingestion:

- **Idempotent upserts keyed on the target's id.** Re-running must update records, not duplicate them.
- **Rate limits and partial failure.** Operational APIs are slower and stricter than warehouses; send in batches, retry with backoff and record per-row failures.
- **Ownership and contracts.** The CRM team owns what fields may be written, and the sync should only touch fields it is meant to own.
- **Loops.** If the CRM feeds the warehouse and the warehouse writes back to the CRM, make sure a value is not bounced back and forth.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-zero-etl-what',
          prompt: 'A cloud provider offers a zero-ETL integration from its managed PostgreSQL service into its warehouse. What does it replace, and what remains your job?',
          options: [
            'It replaces all data engineering, including modeling and tests',
            'It replaces the extract-and-load pipeline; you still transform, model, test and govern the replicated raw tables',
            'It replaces only the warehouse; you still need your own loader',
            'It removes the need to think about sensitive columns, because the provider handles them',
          ],
          answer: 1,
          explanation:
            'Zero-ETL automates the copy (E and L). The result is a raw, source-shaped replica, like a bronze layer, so cleaning, modeling, quality checks and decisions about which columns may be stored remain yours.',
          tags: ['zero-etl', 'etl-vs-elt'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-reverse-etl',
          prompt: 'Which description fits reverse ETL?',
          options: [
            'Loading raw files from the CRM into the warehouse',
            'Syncing modeled warehouse data (for example a churn score) back into operational tools such as a CRM, using idempotent upserts keyed on the target\'s id',
            'Reading a Parquet file backwards',
            'Deleting data from the warehouse after loading',
          ],
          answer: 1,
          explanation:
            'Reverse ETL pushes warehouse-defined metrics and segments to the tools where people act on them. Because those systems are operational, writes must be idempotent, rate-limited and scoped to fields the sync owns.',
          tags: ['reverse-etl'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Each step's job, in detail

Whichever order you choose, the three steps have different responsibilities. Keeping them separate makes pipelines testable and easy to debug.

### Extract: get the data, change nothing
- Read the source with the right pattern (full or incremental, API pages, files) — previous lessons.
- **Do not clean during extraction.** Store what you received *as received* (raw JSON, the original CSV) plus **load metadata**: source name, extraction time, batch or run id, file name. If a transformation bug appears later you can always reprocess from raw.
- Make extraction **restartable**: write each page/file as it arrives, record state (cursor, watermark) only when the data is safely stored.

### Transform: make it correct and useful
Typical operations, roughly in this order:

1. **Parse and type** — strings to integers, decimals, dates; nested JSON to columns.
2. **Standardise** — trim whitespace, consistent case, one timezone (UTC), ISO country codes, cents instead of floats for money.
3. **Validate** — required fields, ranges, allowed values (next lesson); route failures somewhere visible.
4. **Deduplicate** — the same record delivered twice must count once.
5. **Apply business rules** — what counts as revenue, which orders are "completed".
6. **Join and aggregate** — enrich with customers and products, compute daily totals.

Write transformations as **pure functions** where you can: same input, same output, no hidden I/O. They are then trivial to unit test.

### Load: write it safely
- Choose the **write mode**: append (new events), overwrite a partition (daily slices), upsert/merge (mutable entities), or full replace (small tables).
- Make it **atomic**: readers must never see half a load. Databases give you transactions. Files give you **write to a temporary name, then rename**: on POSIX filesystems a rename within the same filesystem replaces the target atomically. Object stores and table formats (Iceberg, Delta) give you atomic commits of new snapshots.
- Make it **idempotent** (previous lesson): re-running yesterday must not double yesterday.

### Money is not a float
Binary floating point cannot represent most decimal fractions exactly: in Python \`0.1 + 0.2 == 0.30000000000000004\`. Over millions of rows these errors become visible cents. Parse monetary amounts with \`decimal.Decimal\` and store them as integer cents or as SQL \`numeric\`.
`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'The write-then-rename pattern in Python',
      md: md`
\`\`\`python
tmp = out_path + ".tmp"
with open(tmp, "w") as f:
    f.write(data)
os.replace(tmp, out_path)   # atomic on the same filesystem; overwrites the old file
\`\`\`
\`os.replace\` (unlike \`os.rename\`) also overwrites an existing target on Windows. A reader sees either the complete old file or the complete new one, never a half-written file.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p4-ex-python-etl',
        title: 'A small, idempotent ETL in Python',
        difficulty: 'intermediate',
        tags: ['etl-vs-elt', 'data-cleaning', 'idempotency', 'python-csv', 'python-decimal'],
        files: { 'landing/orders_2026-11-30.csv': landingCsv },
        prompt: md`
PineCart's storefront drops a daily CSV into \`landing/\`. Open it first (\`print(open(IN_PATH).read())\`): it has stray whitespace, mixed case, a thousands separator inside quotes, a duplicated order, a missing amount and an amount that is not a number.

\`extract\` and \`run_pipeline\` are done. Fix \`transform\` and \`load\`:

**transform(rows)** returns \`(records, stats)\`:
- \`order_id\` → \`int\`; \`customer_email\` → trimmed and lower-case; \`currency\` → upper-case; \`status\` → lower-case; \`ordered_at\` unchanged.
- \`amount\` → integer **\`amount_cents\`** (\`"1,200.00"\` → \`120000\`), parsed with \`Decimal\`, never \`float\`.
- A row whose \`order_id\` was already seen is a **duplicate**: skip it and count it in \`stats["duplicates"]\`.
- A row whose amount is empty or not a number is **rejected**: skip it and count it in \`stats["rejected"]\`.
- Keep the input order. \`stats["read"]\` is the number of input rows.

**load(records, out_path)** writes one JSON object per line and must be **idempotent and atomic**: running the pipeline twice leaves exactly the same file, and no temporary file is left behind.
`,
        starter: etlStarter,
        hints: [
          'Write a helper `to_cents(text)`: strip, remove `","`, return `None` for an empty string, otherwise `int(Decimal(cleaned) * 100)` — and catch `decimal.InvalidOperation` (raised for `"abc"`) to return `None`.',
          'Keep a `seen = set()` of order ids. Check it **before** anything else: `if order_id in seen: stats["duplicates"] += 1; continue`.',
          'Mode `"a"` appends on every run. Write to `out_path + ".tmp"` with mode `"w"`, then call `os.replace(tmp_path, out_path)`.',
          'Expected result: `run_pipeline()` returns `{"read": 7, "duplicates": 1, "rejected": 2, "loaded": 4}`.',
        ],
        solution: etlSolution,
        solutionExplanation: md`
The solution keeps the three steps honest:

- **Extract** returns the CSV untouched. All cleaning lives in **transform**, which is a pure function of its input and therefore easy to test without files.
- \`to_cents\` uses \`Decimal\`, so \`"45.99"\` becomes exactly \`4599\`. With floats, \`int(float("45.99") * 100)\` returns \`4598\` — a classic one-cent bug. Removing the thousands separator first handles \`"1,200.00"\`; \`csv\` already removed the surrounding quotes.
- The **duplicate check comes first**, so the second \`1002\` is counted as a duplicate even though it is otherwise valid. Rejected rows are counted, not silently dropped; the next lesson sends them to a dead-letter store with a reason.
- **load** writes the whole partition to a temporary file and swaps it in with \`os.replace\`. Re-running replaces the file instead of appending to it, which is the file-system version of "overwrite the partition". Because the swap is a single rename, a crash mid-write leaves the previous good file in place.

The output path \`warehouse/orders/date=2026-11-30/\` uses the **Hive-style partition** naming (\`key=value\` directories) that Spark, Trino, Athena and DuckDB understand; you will meet it again in Module 3.
`,
        tests: [
          {
            name: 'stats count reads, duplicates, rejects and loads',
            code: md`
stats = run_pipeline()
assert stats == {"read": 7, "duplicates": 1, "rejected": 2, "loaded": 4}, f"expected read 7, duplicates 1, rejected 2, loaded 4 — got {stats}"
`,
          },
          {
            name: 'records are cleaned and typed',
            code: md`
records, _ = transform(extract(IN_PATH))
by_id = {r["order_id"]: r for r in records}
assert list(by_id) == [1001, 1002, 1003, 1005], f"expected orders 1001, 1002, 1003, 1005 in input order, got {list(by_id)}"
assert by_id[1001]["customer_email"] == "ana@example.com", f"email should be trimmed and lower-case, got {by_id[1001]['customer_email']!r}"
assert by_id[1001]["amount_cents"] == 4599, f"45.99 should be 4599 cents (use Decimal, not float), got {by_id[1001]['amount_cents']!r}"
assert by_id[1002]["amount_cents"] == 120000, f'"1,200.00" should be 120000 cents, got {by_id[1002]["amount_cents"]!r}'
assert by_id[1003]["currency"] == "EUR" and by_id[1003]["status"] == "refunded", "currency upper-case, status lower-case"
assert by_id[1001]["status"] == "paid" and by_id[1005]["customer_email"] == "eve@example.com", "status and email must be normalised for every row"
assert all(isinstance(r["amount_cents"], int) for r in records), "amount_cents must be an int"
`,
          },
          {
            name: 'the output file holds the 4 clean records',
            code: md`
run_pipeline()
with open(OUT_PATH) as f:
    lines = [json.loads(l) for l in f if l.strip()]
assert [r["order_id"] for r in lines] == [1001, 1002, 1003, 1005], f"expected 4 records in the output file, got ids {[r['order_id'] for r in lines]}"
assert lines[1]["amount_cents"] == 120000, "the written records must be the transformed ones"
`,
          },
          {
            name: 'running twice is idempotent and leaves no temp file',
            code: md`
run_pipeline()
run_pipeline()
with open(OUT_PATH) as f:
    n = sum(1 for l in f if l.strip())
assert n == 4, f"after two runs the file must still have 4 lines, got {n} — are you appending?"
leftovers = [p for p in os.listdir(os.path.dirname(OUT_PATH)) if p != "orders.jsonl"]
assert leftovers == [], f"no temporary files should remain, found {leftovers}"
`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## The same pipeline as ELT

Now the ELT version. A generic loader has already copied the API's JSON into a table \`raw_orders\` — one row per record, untouched, plus \`load_id\` and \`loaded_at\`. Nothing has been cleaned. The transformation is SQL that runs **inside** PostgreSQL.

PostgreSQL's \`jsonb\` type stores JSON in a binary form you can query:

| Expression | Returns |
|---|---|
| \`payload -> 'customer'\` | the \`customer\` object, as \`jsonb\` |
| \`payload ->> 'id'\` | the \`id\` value as **text** |
| \`payload -> 'customer' ->> 'email'\` | a nested value as text |
| \`(payload ->> 'amount')::numeric\` | text cast to a number (a JSON \`null\` becomes SQL \`NULL\`) |

Because the same order can arrive in several loads (it was updated in the source), staging keeps **only the latest version per key**. PostgreSQL's \`DISTINCT ON\` does exactly that:

\`\`\`sql
SELECT DISTINCT ON (order_id) *
FROM some_rows
ORDER BY order_id, loaded_at DESC;   -- the first row per order_id = the newest one
\`\`\`

(Other warehouses use \`ROW_NUMBER() OVER (PARTITION BY key ORDER BY loaded_at DESC) = 1\`, or BigQuery/Snowflake's \`QUALIFY\`.)

Making staging a **view** means it is always computed from the current raw data: when the loader lands a new batch, the view reflects it immediately, with no job to re-run. dbt calls this the *view* materialisation; for large data you would materialise it as a table or an incremental model instead.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-elt-jsonb-staging',
        title: 'ELT: a typed, deduplicated staging view over raw JSON',
        difficulty: 'intermediate',
        tags: ['etl-vs-elt', 'sql-jsonb', 'deduplication', 'sql-views'],
        datasets: [],
        setup: eltSetup,
        prompt: md`
\`raw_orders(load_id, loaded_at, payload jsonb)\` holds two loads of PineCart orders exactly as the API sent them. Order \`1003\` appears in both loads (it was refunded between them) and order \`1004\` has a JSON \`null\` amount.

Create a **view** \`stg_orders\` with exactly these columns, in this order:

| column | type | rule |
|---|---|---|
| \`order_id\` | \`int\` | from \`payload ->> 'id'\` |
| \`customer_email\` | \`text\` | trimmed, lower-case |
| \`amount\` | \`numeric\` | \`NULL\` stays \`NULL\` (staging types data; it does not reject) |
| \`status\` | \`text\` | lower-case |
| \`ordered_at\` | \`timestamptz\` | |

with **one row per order**: the version from the most recent \`loaded_at\`. Finish with \`SELECT * FROM stg_orders ORDER BY order_id;\`.

The grader also lands a third batch afterwards and checks that your view picks it up.
`,
        starter: md`
CREATE VIEW stg_orders AS
SELECT
  payload ->> 'id'     AS order_id,
  payload ->> 'status' AS status
FROM raw_orders;

SELECT * FROM stg_orders ORDER BY order_id;
`,
        hints: [
          'Casts: `(payload ->> \'id\')::int`, `(payload ->> \'amount\')::numeric`, `(payload ->> \'ordered_at\')::timestamptz`. Nested: `payload -> \'customer\' ->> \'email\'`.',
          'Normalise with `lower(trim(...))` for the email and `lower(...)` for the status.',
          'Add `DISTINCT ON ((payload ->> \'id\')::int)` after `SELECT` and end the view with `ORDER BY (payload ->> \'id\')::int, loaded_at DESC`.',
          'If the view already exists from an earlier attempt, use `CREATE OR REPLACE VIEW` — or `DROP VIEW stg_orders;` first if you change column types.',
        ],
        solution: md`
CREATE VIEW stg_orders AS
SELECT DISTINCT ON ((payload ->> 'id')::int)
  (payload ->> 'id')::int                     AS order_id,
  lower(trim(payload -> 'customer' ->> 'email')) AS customer_email,
  (payload ->> 'amount')::numeric             AS amount,
  lower(payload ->> 'status')                 AS status,
  (payload ->> 'ordered_at')::timestamptz     AS ordered_at
FROM raw_orders
ORDER BY (payload ->> 'id')::int, loaded_at DESC;

SELECT * FROM stg_orders ORDER BY order_id;
`,
        solutionExplanation: md`
This is the **T** of ELT, written as SQL over data that is already in the database:

- \`->\` navigates JSON and \`->>\` extracts text; casting the text gives real types. A JSON \`null\` extracted with \`->>\` is SQL \`NULL\`, and \`NULL::numeric\` is still \`NULL\`, so order 1004 is kept with an unknown amount — rejecting it is a *validation* decision you will make deliberately in the next lesson, not a side effect of staging.
- \`DISTINCT ON (order_id) ... ORDER BY order_id, loaded_at DESC\` keeps the first row of each \`order_id\` group in that sort order: the newest load. Order 1003 therefore shows \`refunded\`.
- As a **view**, \`stg_orders\` is recomputed on every query, so the third load the grader inserted (order 1001 refunded) appears immediately. This is how dbt staging models usually start; when raw tables grow large they become incremental tables instead.

Notice what stayed in raw: the untouched payloads. If the business later decides that emails must keep their original case, you change one line of SQL and the full history is re-derived — no re-extraction from the API.
`,
        checks: [
          {
            type: 'assert',
            name: 'stg_orders is a view',
            query: "SELECT count(*) = 1 FROM information_schema.views WHERE table_name = 'stg_orders'",
          },
          {
            type: 'assert',
            name: 'Columns and types are order_id int, customer_email text, amount numeric, status text, ordered_at timestamptz',
            query: "SELECT string_agg(column_name || ':' || data_type, ',' ORDER BY ordinal_position) = 'order_id:integer,customer_email:text,amount:numeric,status:text,ordered_at:timestamp with time zone' FROM information_schema.columns WHERE table_name = 'stg_orders'",
          },
          {
            type: 'resultMatches',
            name: 'One cleaned row per order, latest version wins',
            expected: eltExpected,
          },
          {
            type: 'assert',
            name: 'A newly landed batch shows up through the view',
            query: 'SELECT p4_view_sees_new_load()',
          },
        ],
      },
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-extract-raw',
          prompt: 'Why should the extract step store records exactly as received, instead of cleaning them on the way in?',
          options: [
            'Raw data is smaller than clean data',
            'So transformations can be fixed and re-run from the original data without re-reading the source',
            'Because databases reject cleaned data',
            'Cleaning is not allowed in ETL',
          ],
          answer: 1,
          explanation:
            'An untouched raw copy makes the pipeline **reproducible**: when a cleaning rule turns out to be wrong you reprocess from raw. The source may no longer have the data, may rate-limit you, or may have changed it since.',
          tags: ['etl-vs-elt', 'ingestion'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-distinct-on',
          prompt: 'In PostgreSQL, which query keeps only the most recently loaded row per `order_id`?',
          options: [
            '`SELECT DISTINCT order_id, status FROM raw ORDER BY loaded_at DESC`',
            '`SELECT DISTINCT ON (order_id) * FROM raw ORDER BY order_id, loaded_at DESC`',
            '`SELECT order_id, max(status) FROM raw GROUP BY order_id`',
            '`SELECT * FROM raw WHERE loaded_at = max(loaded_at)`',
          ],
          answer: 1,
          explanation:
            '`DISTINCT ON (key)` keeps the **first row per key** according to `ORDER BY`, which must start with the key; sorting by `loaded_at DESC` makes that the newest. Plain `DISTINCT` deduplicates whole rows; `max(status)` picks the alphabetically largest status, not the latest; aggregates are not allowed in `WHERE`.',
          tags: ['deduplication', 'sql-basics'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## How this looks at work

- **The modern default:** a managed or open-source loader (Fivetran, Airbyte, dlt, cloud-native services) lands raw data; **dbt** transforms it in the warehouse in layers (staging → intermediate → marts); an orchestrator runs both. Python ETL remains for sources nobody supports and for non-SQL work.
- **Raw is immutable.** Teams treat raw tables or raw files as append-only and never "fix" them in place; corrections happen in transformations.
- **Pipelines are code.** Extraction scripts and SQL models live in Git, are reviewed in pull requests, and run in CI against sample data — the DataOps undercurrent from Module 1.
- **Every load is observable.** The stats dictionary in the exercise is a miniature version of what production jobs log on every run (rows read, rejected, duplicated, loaded), so a sudden jump in rejects raises an alert instead of a silent gap.
`,
    },
  ],
  commonMistakes: [
    'Cleaning data during extraction, so the original values are lost when a rule turns out to be wrong.',
    'Loading sensitive fields "to clean them later" when policy says they must never be stored.',
    'Using `float` for money; parse with `Decimal` and store cents or `numeric`.',
    'Writing output with append mode, so every retry duplicates the partition.',
    'Writing directly to the final file, so a crash leaves a half-written file that readers consume.',
    'Silently dropping bad rows instead of counting them and keeping them somewhere visible.',
    'Forgetting that `DISTINCT ON` requires the `ORDER BY` to start with the same expressions.',
  ],
  troubleshooting: [
    {
      problem: 'decimal.InvalidOperation: [<class \'decimal.ConversionSyntax\'>]',
      fix: 'The amount is not a valid number (for example `"abc"` or `"1,200.00"` with the comma still in it). Remove thousands separators first and catch `InvalidOperation` to reject the row.',
    },
    {
      problem: 'The output file has 8 or 12 lines after several runs.',
      fix: 'You are appending. Open the temporary file with mode `"w"` and swap it in with `os.replace`.',
    },
    {
      problem: 'ERROR: SELECT DISTINCT ON expressions must match initial ORDER BY expressions',
      fix: 'Start the `ORDER BY` with exactly the expression inside `DISTINCT ON (...)`, e.g. `ORDER BY (payload ->> \'id\')::int, loaded_at DESC`.',
    },
    {
      problem: 'ERROR: cannot change data type of view column "order_id"',
      fix: '`CREATE OR REPLACE VIEW` cannot change column types. Run `DROP VIEW stg_orders;` and create it again.',
    },
  ],
  references: [
    { title: 'csv — CSV File Reading and Writing', url: 'https://docs.python.org/3/library/csv.html', publisher: 'Python Software Foundation' },
    { title: 'decimal — Decimal fixed-point and floating-point arithmetic', url: 'https://docs.python.org/3/library/decimal.html', publisher: 'Python Software Foundation' },
    { title: 'os.replace', url: 'https://docs.python.org/3/library/os.html#os.replace', publisher: 'Python Software Foundation' },
    { title: 'JSON Functions and Operators', url: 'https://www.postgresql.org/docs/current/functions-json.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'SELECT — DISTINCT clause', url: 'https://www.postgresql.org/docs/current/sql-select.html#SQL-DISTINCT', publisher: 'PostgreSQL Global Development Group' },
    { title: 'What is dbt?', url: 'https://docs.getdbt.com/docs/introduction', publisher: 'dbt Labs' },
    { title: 'Zero-ETL integrations with Amazon Redshift', url: 'https://docs.aws.amazon.com/redshift/latest/mgmt/zero-etl-using.html', publisher: 'Amazon Web Services' },
  ],
};

export default lesson;
