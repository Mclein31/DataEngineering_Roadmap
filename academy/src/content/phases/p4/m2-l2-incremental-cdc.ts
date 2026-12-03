import type { Lesson } from '../../types';
import { md } from './md';

/* ------------------------------------------------------------------ */
/* SQL exercise: an incremental, idempotent load wrapped in a function  */
/* ------------------------------------------------------------------ */

const incrementalSetup = md`
CREATE TABLE src_customers (
  customer_id int PRIMARY KEY,
  email       text NOT NULL,
  country     text NOT NULL,
  updated_at  timestamptz NOT NULL
);
INSERT INTO src_customers VALUES
  (1, 'ana@example.com',   'PT', '2026-11-28 08:00+00'),
  (2, 'ben@example.com',   'DE', '2026-11-28 09:30+00'),
  (3, 'carla@example.com', 'ES', '2026-11-29 10:00+00'),
  (4, 'dan@example.com',   'IE', '2026-11-29 11:15+00'),
  (5, 'eve@example.com',   'FR', '2026-11-29 12:00+00'),
  (6, 'femi@example.com',  'NG', '2026-11-30 07:45+00'),
  (7, 'gus@example.com',   'AR', '2026-11-30 08:10+00'),
  (8, 'hana@example.com',  'JP', '2026-11-30 09:00+00');

CREATE TABLE dw_customers (
  customer_id int PRIMARY KEY,
  email       text NOT NULL,
  country     text NOT NULL,
  updated_at  timestamptz NOT NULL
);

CREATE TABLE etl_watermarks (
  table_name text PRIMARY KEY,
  high_water timestamptz NOT NULL
);
INSERT INTO etl_watermarks VALUES ('customers', '1970-01-01 00:00+00');

-- grader helpers (you do not need to call these)
CREATE FUNCTION p4_dw_fingerprint() RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(format('%s|%s|%s|%s', customer_id, email, country, updated_at), ';' ORDER BY customer_id), '')
  FROM dw_customers
$$;

CREATE FUNCTION p4_rerun_is_noop() RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  before text := p4_dw_fingerprint();
  n integer;
BEGIN
  n := load_customers();
  RETURN n = 0 AND p4_dw_fingerprint() = before;
END $$;

CREATE FUNCTION p4_changes_are_picked_up() RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  UPDATE src_customers SET email = 'carla.new@example.com', updated_at = '2026-12-01 10:00+00' WHERE customer_id = 3;
  INSERT INTO src_customers VALUES (9, 'ivo@example.com', 'HR', '2026-12-01 10:05+00');
  n := load_customers();
  RETURN n = 2
     AND (SELECT count(*) FROM dw_customers) = 9
     AND (SELECT email FROM dw_customers WHERE customer_id = 3) = 'carla.new@example.com'
     AND (SELECT high_water FROM etl_watermarks WHERE table_name = 'customers') = '2026-12-01 10:05+00';
END $$;
`;

const incrementalStarter = md`
CREATE OR REPLACE FUNCTION load_customers() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  v_from timestamptz;   -- the high-water mark left by the previous run
  v_to   timestamptz;   -- the upper bound of this run
  v_rows integer;
BEGIN
  -- 1. read the watermark into v_from and the newest source updated_at into v_to
  -- 2. if there is nothing newer than v_from, RETURN 0
  -- 3. upsert only the rows with v_from < updated_at <= v_to
  -- 4. move the watermark to v_to

  INSERT INTO dw_customers (customer_id, email, country, updated_at)
  SELECT customer_id, email, country, updated_at
  FROM src_customers;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END $$;

-- first run
SELECT load_customers();
`;

const incrementalSolution = md`
CREATE OR REPLACE FUNCTION load_customers() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  v_from timestamptz;
  v_to   timestamptz;
  v_rows integer;
BEGIN
  SELECT high_water INTO v_from FROM etl_watermarks WHERE table_name = 'customers';
  SELECT max(updated_at) INTO v_to FROM src_customers;

  IF v_to IS NULL OR v_to <= v_from THEN
    RETURN 0;                                   -- nothing new since the last run
  END IF;

  INSERT INTO dw_customers (customer_id, email, country, updated_at)
  SELECT customer_id, email, country, updated_at
  FROM src_customers
  WHERE updated_at > v_from AND updated_at <= v_to
  ON CONFLICT (customer_id) DO UPDATE
    SET email      = EXCLUDED.email,
        country    = EXCLUDED.country,
        updated_at = EXCLUDED.updated_at;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  UPDATE etl_watermarks SET high_water = v_to WHERE table_name = 'customers';
  RETURN v_rows;
END $$;

-- first run
SELECT load_customers();
`;

/* ------------------------------------------------------------------ */
/* Python exercise: apply CDC events idempotently                       */
/* ------------------------------------------------------------------ */

const cdcEvents = md`
{"lsn": 101, "op": "r", "key": 1, "after": {"order_id": 1, "status": "placed", "total": "45.99"}}
{"lsn": 102, "op": "r", "key": 2, "after": {"order_id": 2, "status": "placed", "total": "120.00"}}
{"lsn": 110, "op": "c", "key": 3, "after": {"order_id": 3, "status": "placed", "total": "8.50"}}
{"lsn": 130, "op": "u", "key": 1, "after": {"order_id": 1, "status": "delivered", "total": "45.99"}}
{"lsn": 120, "op": "u", "key": 1, "after": {"order_id": 1, "status": "shipped", "total": "45.99"}}
{"lsn": 125, "op": "c", "key": 4, "after": {"order_id": 4, "status": "placed", "total": "64.20"}}
{"lsn": 140, "op": "d", "key": 2, "after": null}
{"lsn": 110, "op": "c", "key": 3, "after": {"order_id": 3, "status": "placed", "total": "8.50"}}
{"lsn": 150, "op": "u", "key": 3, "after": {"order_id": 3, "status": "cancelled", "total": "8.50"}}
{"lsn": 145, "op": "u", "key": 5, "after": {"order_id": 5, "status": "shipped", "total": "12.00"}}
`;

const cdcCommon = md`
import json


def read_events(path):
    """Read a JSON Lines file of change events (one JSON object per line)."""
    with open(path) as f:
        return [json.loads(line) for line in f if line.strip()]
`;

const lesson: Lesson = {
  id: 'p4-incremental-cdc-idempotency',
  title: 'Full vs incremental loads, change data capture and idempotency',
  summary:
    'How much to move on each run (full snapshot or only changes), how to capture changes with watermarks or the database log, and how to make every run safe to repeat.',
  minutes: 90,
  objectives: [
    'Choose between a full load and an incremental load for a given table, and explain what each misses',
    'Implement a watermark-based incremental load with a bounded window and an upsert',
    'Explain query-based vs log-based change data capture (CDC) and what a CDC event contains',
    'Define idempotency and apply the three standard techniques: upsert by key, partition overwrite, and dedupe by event id',
    'Apply out-of-order, duplicated CDC events correctly using their log position',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## The problem: every run has to decide what to move

The previous lesson answered *where* data comes from and *how often* you collect it. This one answers *how much* you move on each run — and what happens when a run fails halfway and the orchestrator starts it again.

PineCart's \`customers\` table has 2 million rows; about 3,000 change each day. Two naive options:

- Copy **all 2 million rows** every night. Simple and always correct — but it reads the source heavily and the cost grows with the table, not with the changes.
- Copy **only today's changes**. Cheap — but "only today's changes" is harder to define than it sounds: what about rows updated at 23:59:59.9, rows deleted in the source, or a run that fails after loading half the rows?

This lesson gives you the vocabulary and patterns to make that choice deliberately.

## Full loads

A **full load** (also *snapshot* or *full refresh*) extracts the entire source table each run and replaces the target.

\`\`\`sql
BEGIN;
TRUNCATE dw_products;
INSERT INTO dw_products SELECT * FROM staging_products;   -- staging = this run's full extract
COMMIT;
\`\`\`

Wrapping the swap in a transaction means readers see either the old or the new version, never an empty table. Warehouses offer the same idea as \`CREATE OR REPLACE TABLE ... AS SELECT\` or by swapping a view to point at a freshly built table.

**Use full loads when** the table is small (thousands to a few million rows), when the source has no reliable "last modified" column, or when you must reflect **deletes** and the source gives you no other way to see them. Reference data — products, countries, currencies — is usually fully loaded.

**Avoid them when** the table is large and grows (orders, events, logs): runtime and source load grow forever, and you lose history unless you keep each snapshot.

## Incremental loads and the watermark

An **incremental load** extracts only rows created or changed since the previous run. The usual mechanism is a **watermark** (or *high-water mark*): the largest \`updated_at\` (or the largest auto-increment id) you have already loaded, stored in a small state table.

Each run:

1. Read the stored watermark, e.g. \`2026-11-29 23:58:12\`.
2. Fix the **upper bound** of this run first: \`v_to = max(updated_at)\` in the source right now.
3. Extract rows with \`watermark < updated_at <= v_to\`.
4. Upsert them into the target (insert new keys, update existing ones).
5. Only after the load succeeds, save \`v_to\` as the new watermark.

\`\`\`mermaid
sequenceDiagram
  participant O as Orchestrator
  participant S as Source DB
  participant T as Target
  participant W as Watermark table
  O->>W: read high_water (2026-11-29 23:58)
  O->>S: SELECT max(updated_at)  → v_to = 2026-11-30 23:59
  O->>S: SELECT rows WHERE updated_at > high_water AND updated_at <= v_to
  O->>T: upsert rows (insert new keys, update changed ones)
  O->>W: UPDATE high_water = v_to   (only after the load succeeded)
\`\`\`

Why fix the upper bound first? Rows keep arriving while you extract. If you computed the new watermark *after* loading, from \`max(updated_at)\` at that later moment, a row written in between would be newer than everything you loaded yet older than your new watermark: the next run would skip it forever. Fixing \`v_to\` up front makes the window explicit and closed.

Why save the watermark last? If the load fails, the watermark has not moved, so the next run simply retries the same window. This only works if loading the same window twice is harmless — which is what **idempotency** (below) guarantees.
`,
    },
    {
      type: 'callout',
      tone: 'warning',
      title: 'What a watermark cannot see',
      md: md`
Watermark extraction trusts the source's \`updated_at\`. It silently misses:

- **Hard deletes** — a deleted row has no \`updated_at\` to find. Ask for soft deletes (\`deleted_at\`), run periodic full reconciliations, or use log-based CDC.
- **Writers that forget to update the column** — a bulk fix done by hand with \`UPDATE ... SET status = ...\` but not \`updated_at\`. A database trigger that sets \`updated_at\` on every write protects you.
- **Late commits** — a long transaction may commit a row whose \`updated_at\` (set when it *started*) is older than a watermark you already saved. Teams add a **lookback window** (re-read the last 10–60 minutes on every run) and rely on idempotent upserts to make the overlap harmless.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-full-vs-incremental',
          prompt: 'PineCart\'s `countries` table has 250 rows and no `updated_at` column. Rows are occasionally deleted. What is the most sensible load strategy?',
          options: [
            'Incremental by `updated_at`',
            'Full load each run, swapped in a transaction',
            'Log-based CDC with Debezium',
            'Load it once and never again',
          ],
          answer: 1,
          explanation:
            'A tiny table with no change column and deletes is the textbook case for a **full load**: it is cheap, always correct and reflects deletes. Incremental needs a reliable change column; CDC infrastructure is overkill for 250 rows; loading once ignores changes.',
          tags: ['incremental-load'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-watermark-last',
          prompt: 'The new watermark should be saved before loading the rows, so that a crash cannot cause the same rows to be loaded twice.',
          answer: false,
          explanation:
            'Saving it first means a crash after the save **skips** the window forever (data loss). Save it **after** a successful load, and make the load idempotent so a retried window is harmless.',
          tags: ['incremental-load', 'idempotency'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Change data capture (CDC)

**Change data capture** means recording every insert, update and delete in a source so that downstream systems can replay them. There are two families.

### Query-based CDC
What you just saw: periodically query \`WHERE updated_at > :watermark\`. Easy, works with any database user that can \`SELECT\`. Misses hard deletes and intermediate states (if an order goes \`placed → shipped → delivered\` between two runs, you only see \`delivered\`).

### Log-based CDC
Every serious database writes changes to a log before applying them, for crash recovery and replication — PostgreSQL's **write-ahead log (WAL)**, MySQL's **binlog**, SQL Server's transaction log. Log-based CDC tools read that log and turn each change into an event:

\`\`\`json
{
  "op": "u",
  "before": {"order_id": 1, "status": "shipped"},
  "after":  {"order_id": 1, "status": "delivered"},
  "source": {"table": "orders", "lsn": 24023128, "ts_ms": 1764500000000}
}
\`\`\`

\`op\` says what happened: \`c\` = create (insert), \`u\` = update, \`d\` = delete, \`r\` = read during the initial snapshot. \`before\` and \`after\` are the row images (\`after\` is null for a delete).

The **LSN** (*log sequence number*) is the event's position in the log: a strictly increasing number that tells you the true order of changes. Debezium (open source, usually publishing to Kafka), AWS DMS, Google Datastream and Fivetran are common implementations. In PostgreSQL the mechanism underneath is **logical decoding** through a *replication slot*.

Log-based CDC captures **deletes**, **every intermediate state**, and adds almost no query load to the source. The costs: more infrastructure, database configuration (\`wal_level = logical\`, a replication user), and a new operational risk — an abandoned replication slot makes PostgreSQL keep WAL forever and can fill the disk.

A CDC pipeline normally starts with an **initial snapshot** (events with \`op = "r"\`) of the existing rows, then streams changes from the log position where the snapshot ended.

\`\`\`mermaid
flowchart LR
  app["Checkout app"] -->|INSERT/UPDATE/DELETE| pg[("PostgreSQL")]
  pg -->|WAL| slot["Replication slot<br/>(logical decoding)"]
  slot --> dbz["Debezium connector"]
  dbz -->|"change events (op, before, after, lsn)"| k[["Kafka topic: pinecart.public.orders"]]
  k --> c1["Consumer: apply to lake / warehouse"]
  k --> c2["Consumer: search index"]
\`\`\`

### Applying CDC events correctly
Change events are delivered **at least once** (after a failure the connector may resend some) and, once spread across partitions or retried, they can arrive **out of order**. A consumer that blindly applies events in arrival order can resurrect deleted rows or regress an order from \`delivered\` back to \`shipped\`. The fix is to use the LSN:

1. Sort each batch by LSN.
2. Skip any event whose LSN is not greater than the last LSN already applied (it is a duplicate or a replay).
3. Apply \`c\`, \`r\` and \`u\` as an **upsert** of the \`after\` image; apply \`d\` as a delete (ignoring keys that are already gone).
4. Store the last applied LSN together with the data, so a restart resumes exactly there.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-cdc-deletes',
          prompt: 'Customer records are hard-deleted in the source when a user closes their account, and compliance needs the warehouse to reflect this within an hour. Which approach captures the deletes?',
          options: [
            'Query-based CDC on `updated_at` every 15 minutes',
            'Log-based CDC reading the database\'s write-ahead log',
            'An incremental load on the largest `customer_id`',
            'A larger lookback window',
          ],
          answer: 1,
          explanation:
            'A hard-deleted row no longer exists, so no query on `updated_at` or ids can find it. The database **log** records the delete, so log-based CDC emits a `d` event. (A periodic full reconciliation would also work, but less promptly.)',
          tags: ['cdc'],
        },
        {
          kind: 'fill',
          id: 'p4-q-lsn-term',
          prompt: 'The strictly increasing position of a change in PostgreSQL\'s write-ahead log, used to order and deduplicate CDC events, is called the log sequence number, abbreviated ___.',
          answers: [['LSN']],
          explanation:
            'The **LSN** identifies a position in the WAL. Comparing LSNs tells you which of two changes happened first, regardless of arrival order.',
          tags: ['cdc'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p4-ex-apply-cdc',
        title: 'Apply out-of-order, duplicated CDC events',
        difficulty: 'intermediate',
        tags: ['cdc', 'idempotency', 'python-dicts', 'json-lines'],
        files: { 'cdc/orders_changes.jsonl': cdcEvents },
        prompt: md`
\`cdc/orders_changes.jsonl\` holds a batch of change events for PineCart's \`orders\` table, as a CDC connector would deliver them: **out of order** and with **one duplicate** (\`lsn\` 110 appears twice). Each event has \`lsn\`, \`op\` (\`r\`, \`c\`, \`u\`, \`d\`), \`key\` and \`after\` (\`null\` for deletes). \`read_events(path)\` is provided.

Implement \`apply_changes(table, events, last_lsn)\`:

- \`table\` is a dict \`{key: row}\` that you **modify in place**.
- Process events in **LSN order**; skip events whose \`lsn <= last_lsn\` and never apply the same LSN twice.
- \`c\`, \`r\`, \`u\` → \`table[key] = after\` (an upsert: an update for a key you have never seen still creates it).
- \`d\` → remove the key if present (a delete for a missing key is not an error).
- Return the new \`last_lsn\`: the largest LSN applied, or the old \`last_lsn\` if nothing was applied.

Calling it again with the same events and the returned \`last_lsn\` must change nothing — that is what makes a replay after a crash safe.
`,
        starter: md`
${''}`.concat(cdcCommon, md`


def apply_changes(table, events, last_lsn):
    # Naive version: applies events in arrival order and never skips anything.
    for e in events:
        if e["op"] == "d":
            del table[e["key"]]
        else:
            table[e["key"]] = e["after"]
    return last_lsn
`),
        hints: [
          'Start with `for e in sorted(events, key=lambda e: e["lsn"]):` so the true order is restored.',
          'Keep a running `last_lsn`: `if e["lsn"] <= last_lsn: continue`. Because events are sorted, this also skips the duplicate the second time you meet LSN 110.',
          'Use `table.pop(e["key"], None)` for deletes so a missing key does not raise `KeyError`.',
          'After applying an event set `last_lsn = e["lsn"]`, and `return last_lsn` at the end.',
        ],
        solution: md`
${''}`.concat(cdcCommon, md`


def apply_changes(table, events, last_lsn):
    for e in sorted(events, key=lambda e: e["lsn"]):
        if e["lsn"] <= last_lsn:
            continue                      # already applied: duplicate or replay
        if e["op"] == "d":
            table.pop(e["key"], None)     # deleting a missing key is fine
        else:                             # c, r, u are all upserts of the after image
            table[e["key"]] = e["after"]
        last_lsn = e["lsn"]
    return last_lsn
`),
        solutionExplanation: md`
Three small rules make the consumer correct under at-least-once, out-of-order delivery:

1. **Order by log position, not arrival.** Sorting by \`lsn\` restores the order in which the database committed the changes, so order 1 ends \`delivered\` (LSN 130) even though the \`shipped\` update (LSN 120) arrived later.
2. **Skip what is not newer than the last applied LSN.** That one comparison removes duplicates inside the batch (the second LSN 110) *and* makes a full replay of the batch a no-op — the definition of idempotent.
3. **Treat changes as upserts and deletes as "ensure absent".** Order 5 only has an update in this batch (its create happened before our snapshot), so an update must be able to insert. A delete of an already-missing key is the desired end state, not an error.

In production the \`last_lsn\` is stored **in the same transaction** as the data it describes (for example a row in a state table), so the data and the position can never disagree after a crash. Kafka consumers do the same with committed offsets.
`,
        tests: [
          {
            name: 'final state is correct after applying the batch',
            code: md`
table = {}
lsn = apply_changes(table, read_events("cdc/orders_changes.jsonl"), 0)
assert sorted(table) == [1, 3, 4, 5], f"expected keys [1, 3, 4, 5] (order 2 was deleted), got {sorted(table)}"
assert table[1]["status"] == "delivered", f"order 1 should end 'delivered' (LSN 130 is the latest), got {table[1]['status']!r} — are you sorting by lsn?"
assert table[3]["status"] == "cancelled", "order 3 should end 'cancelled'"
assert table[5]["status"] == "shipped", "an update for an unseen key must still upsert it"
`,
          },
          {
            name: 'returns the highest applied LSN',
            code: md`
table = {}
lsn = apply_changes(table, read_events("cdc/orders_changes.jsonl"), 0)
assert lsn == 150, f"expected last_lsn 150, got {lsn!r}"
`,
          },
          {
            name: 'replaying the same batch changes nothing',
            code: md`
import copy
table = {}
events = read_events("cdc/orders_changes.jsonl")
lsn = apply_changes(table, events, 0)
snapshot = copy.deepcopy(table)
lsn2 = apply_changes(table, events, lsn)
assert table == snapshot, "re-applying an already applied batch must not change the table"
assert lsn2 == lsn, f"last_lsn should stay {lsn} on a replay, got {lsn2!r}"
`,
          },
          {
            name: 'events at or below last_lsn are skipped',
            code: md`
table = {1: {"order_id": 1, "status": "delivered", "total": "45.99"}}
lsn = apply_changes(table, read_events("cdc/orders_changes.jsonl"), 130)
assert table[1]["status"] == "delivered", "events with lsn <= last_lsn must be ignored"
assert 2 not in table and sorted(table) == [1, 3, 5], f"only events after LSN 130 should apply, got keys {sorted(table)}"
`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## Idempotency: make every run safe to repeat

An operation is **idempotent** if doing it twice has the same effect as doing it once. For pipelines this is not a nice-to-have, because runs *will* repeat:

- the orchestrator **retries** a task that timed out — but the first attempt actually finished;
- a CDC connector or Kafka consumer **redelivers** messages after a restart;
- someone **backfills** last month after fixing a bug in the transformation.

A non-idempotent pipeline (plain \`INSERT\` of the extracted rows) doubles revenue on every retry. Three techniques cover almost every case:

### 1. Upsert (merge) by a key
Insert new keys, update existing ones. Running it twice leaves one row per key.

\`\`\`sql
INSERT INTO dw_customers (customer_id, email, country, updated_at)
SELECT customer_id, email, country, updated_at FROM stg_customers
ON CONFLICT (customer_id) DO UPDATE
  SET email = EXCLUDED.email, country = EXCLUDED.country, updated_at = EXCLUDED.updated_at;
\`\`\`

\`EXCLUDED\` is the row that *would have been* inserted. \`ON CONFLICT\` needs a unique index or primary key on the conflict columns. The SQL-standard alternative, available in PostgreSQL 15+, Snowflake, BigQuery and Spark/Delta, is \`MERGE INTO target USING source ON ... WHEN MATCHED THEN UPDATE ... WHEN NOT MATCHED THEN INSERT ...\`.

### 2. Overwrite a partition (delete + insert)
For append-only facts grouped by date, replace the whole slice the run is responsible for:

\`\`\`sql
BEGIN;
DELETE FROM fact_payments WHERE paid_date = DATE '2026-11-30';
INSERT INTO fact_payments
SELECT ... FROM stg_payments WHERE paid_date = DATE '2026-11-30';
COMMIT;
\`\`\`

Rerunning the day yields the same rows. It also handles **late data**: a payment that arrives a day late is picked up simply by re-running that day. Lakes and lakehouses do the same with partition overwrite (\`INSERT OVERWRITE\`, Spark's dynamic partition overwrite, Iceberg/Delta \`replaceWhere\`).

### 3. Deduplicate by a unique event id
For events, keep a unique key from the source (an event id or the CDC LSN) and ignore repeats: \`INSERT ... ON CONFLICT (event_id) DO NOTHING\`, or the "skip if lsn ≤ last applied" rule you just implemented.

### Determinism
Idempotency also needs **deterministic** transformations. A model that uses \`now()\` or \`random()\` produces different results on a rerun. Parameterise runs with the *logical date* the orchestrator passes in (Airflow calls it the data interval) instead of the wall clock.
`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: '"It worked when I ran it once"',
      md: md`
Test every pipeline by running it **twice in a row** and comparing the target. If row counts or totals change on the second run, it is not idempotent and it will corrupt data the first time the orchestrator retries it. The exercise below grades exactly that.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-incremental-upsert',
        title: 'An incremental, idempotent customer load',
        difficulty: 'intermediate',
        tags: ['incremental-load', 'idempotency', 'sql-upsert', 'plpgsql'],
        datasets: [],
        setup: incrementalSetup,
        prompt: md`
The setup created three tables:

- \`src_customers(customer_id, email, country, updated_at)\` — the source, 8 rows;
- \`dw_customers\` — the empty target with the same columns (primary key \`customer_id\`);
- \`etl_watermarks(table_name, high_water)\` — one row, \`('customers', '1970-01-01')\`.

Pipelines are called by an orchestrator again and again, so the load is a **function**. Complete \`load_customers()\` so that it:

1. reads the watermark (\`v_from\`) and the newest source \`updated_at\` (\`v_to\`);
2. returns \`0\` without touching anything if there is nothing newer than the watermark;
3. **upserts** only rows with \`v_from < updated_at <= v_to\` into \`dw_customers\`;
4. moves the watermark to \`v_to\`;
5. returns the number of rows upserted.

Keep the final \`SELECT load_customers();\`. The grader then calls your function **again** (it must change nothing and return 0), and finally changes one customer and adds another in the source and calls it a third time (it must load exactly those 2 rows).
`,
        starter: incrementalStarter,
        hints: [
          '`SELECT high_water INTO v_from FROM etl_watermarks WHERE table_name = \'customers\';` and `SELECT max(updated_at) INTO v_to FROM src_customers;` read the two bounds.',
          'Exit early with `IF v_to IS NULL OR v_to <= v_from THEN RETURN 0; END IF;`',
          'Add `WHERE updated_at > v_from AND updated_at <= v_to` to the SELECT and `ON CONFLICT (customer_id) DO UPDATE SET email = EXCLUDED.email, country = EXCLUDED.country, updated_at = EXCLUDED.updated_at` to the INSERT.',
          'After `GET DIAGNOSTICS v_rows = ROW_COUNT;` run `UPDATE etl_watermarks SET high_water = v_to WHERE table_name = \'customers\';` and then `RETURN v_rows;`.',
        ],
        solution: incrementalSolution,
        solutionExplanation: md`
The function combines the two ideas of this lesson:

- **Incremental:** the bounded window \`v_from < updated_at <= v_to\` reads only changes, and \`v_to\` is fixed *before* loading, so rows that arrive during the run belong to the next window instead of being skipped.
- **Idempotent:** \`ON CONFLICT (customer_id) DO UPDATE\` turns the insert into an upsert. Even if the watermark were reset and the same window loaded again, each customer would still have exactly one row.

The watermark moves **last**. In PostgreSQL the whole function runs inside the caller's transaction, so if the insert fails, the watermark update never happens and the next call retries the same window.

The early \`RETURN 0\` makes the "nothing new" case explicit and cheap — and it is what lets the grader verify that a second run does no work. In Airflow or Dagster this function body would live in a task that receives the window from the scheduler; the logic does not change.
`,
        checks: [
          {
            type: 'assert',
            name: 'The first run loads all 8 customers',
            query: 'SELECT count(*) = 8 FROM dw_customers',
          },
          {
            type: 'assert',
            name: 'The watermark moved to the newest source updated_at',
            query: "SELECT high_water = '2026-11-30 09:00+00' FROM etl_watermarks WHERE table_name = 'customers'",
          },
          {
            type: 'assert',
            name: 'A second run returns 0 and changes nothing (idempotent)',
            query: 'SELECT p4_rerun_is_noop()',
          },
          {
            type: 'assert',
            name: 'A third run after source changes upserts exactly the 2 changed rows',
            query: 'SELECT p4_changes_are_picked_up()',
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## How data teams use this at work

- **Defaults by table type.** Small reference tables: full load. Large mutable tables (orders, customers): incremental by \`updated_at\` with a lookback, or log-based CDC when deletes matter. Append-only events: incremental by event time, partition overwrite per day, dedupe by event id.
- **State lives in a table, not in memory.** Watermarks, last LSNs and Kafka offsets are stored durably so any worker can resume the job. Managed tools (Fivetran, Airbyte, AWS DMS) keep this state for you; in dbt, an *incremental model* filters with \`{{ is_incremental() }}\` and \`max(updated_at)\` of the existing table, and uses a \`unique_key\` to merge.
- **Periodic full reconciliation.** Even good incremental pipelines drift (missed deletes, manual fixes in the source). Many teams run a weekly full comparison of keys and counts, or a full reload of medium tables on weekends.
- **Backfills are a normal operation.** Because loads are idempotent and parameterised by date, "re-run March" is a routine command, not an incident.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-idempotent-technique',
          prompt: 'A daily job loads payments into `fact_payments` partitioned by `paid_date`. Late payments for yesterday sometimes arrive today. Which design is idempotent AND picks up the late rows?',
          options: [
            '`INSERT INTO fact_payments SELECT ...` for the run date',
            'Delete the run date\'s rows and re-insert them in one transaction; re-run recent days when late data is expected',
            'Append and deduplicate manually once a month',
            'Use `now()` to decide which day to load',
          ],
          answer: 1,
          explanation:
            '**Partition overwrite** (delete + insert per date, in a transaction) gives the same result on every rerun, and re-running a recent day absorbs late rows. A plain insert duplicates on retries; monthly manual dedupe leaves a month of wrong numbers; `now()` makes runs non-deterministic.',
          tags: ['idempotency', 'incremental-load'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-on-conflict-needs-key',
          prompt: '`INSERT ... ON CONFLICT (customer_id) DO UPDATE` requires a unique index or primary key covering `customer_id` on the target table.',
          answer: true,
          explanation:
            'PostgreSQL detects the conflict through a **unique constraint or index** on the conflict target; without one the statement is rejected ("there is no unique or exclusion constraint matching the ON CONFLICT specification").',
          tags: ['sql-upsert', 'idempotency'],
        },
      ],
    },
  ],
  commonMistakes: [
    'Saving the watermark before the load succeeds, so a failed run silently skips a window.',
    'Computing the new watermark after loading (from the live source) instead of fixing the window\'s upper bound first.',
    'Assuming `updated_at` sees deletes or manual fixes; it does neither.',
    'Plain `INSERT` loads that duplicate data on every retry or backfill.',
    'Applying CDC events in arrival order instead of log (LSN) order.',
    'Using `now()` inside transformations, which makes reruns produce different results.',
    'Leaving an unused PostgreSQL replication slot behind, which retains WAL until the disk fills.',
  ],
  troubleshooting: [
    {
      problem: 'ERROR: duplicate key value violates unique constraint "dw_customers_pkey" when the grader runs the load again.',
      fix: 'Your INSERT is not idempotent. Add `ON CONFLICT (customer_id) DO UPDATE SET ...` and filter by the watermark window.',
    },
    {
      problem: 'ERROR: there is no unique or exclusion constraint matching the ON CONFLICT specification.',
      fix: 'The column list in `ON CONFLICT (...)` must match a primary key or unique index on the target exactly.',
    },
    {
      problem: 'The second run returns 8 instead of 0.',
      fix: 'You are not filtering by `updated_at > v_from`, or you never update `etl_watermarks` at the end of the function.',
    },
    {
      problem: 'KeyError when applying a delete in the Python exercise.',
      fix: 'Use `table.pop(key, None)`; a delete for a key that is already absent is valid in at-least-once delivery.',
    },
  ],
  references: [
    { title: 'INSERT — ON CONFLICT clause', url: 'https://www.postgresql.org/docs/current/sql-insert.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'MERGE', url: 'https://www.postgresql.org/docs/current/sql-merge.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'Logical Decoding', url: 'https://www.postgresql.org/docs/current/logicaldecoding.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'PL/pgSQL — SQL Procedural Language', url: 'https://www.postgresql.org/docs/current/plpgsql.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'Debezium connector for PostgreSQL', url: 'https://debezium.io/documentation/reference/stable/connectors/postgresql.html', publisher: 'Debezium' },
    { title: 'Incremental models', url: 'https://docs.getdbt.com/docs/build/incremental-models', publisher: 'dbt Labs' },
  ],
};

export default lesson;
