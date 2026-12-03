import type { Module } from '../../types';
import { md } from './md';
import sources from './m2-l1-sources';
import incrementalCdc from './m2-l2-incremental-cdc';
import etlElt from './m2-l3-etl-elt';
import validationDlq from './m2-l4-validation-dlq';

const m2AssignmentSetup = md`
CREATE TABLE raw_payments (
  raw_id      int PRIMARY KEY,
  batch_date  date        NOT NULL,
  payload     jsonb       NOT NULL
);

INSERT INTO raw_payments VALUES
  (1, '2026-11-30', '{"payment_id": "pay_01", "order_id": 1001, "amount_cents": 4599,  "method": "card",   "paid_at": "2026-11-30T08:15:00Z"}'),
  (2, '2026-11-30', '{"payment_id": "pay_02", "order_id": 1002, "amount_cents": 12000, "method": "sepa",   "paid_at": "2026-11-30T11:20:00Z"}'),
  (3, '2026-11-30', '{"payment_id": "pay_02", "order_id": 1002, "amount_cents": 12000, "method": "sepa",   "paid_at": "2026-11-30T11:20:00Z"}'),
  (4, '2026-11-30', '{"payment_id": "pay_03", "order_id": 1003, "amount_cents": -500,  "method": "card",   "paid_at": "2026-11-30T14:00:00Z"}'),
  (5, '2026-11-30', '{"payment_id": "pay_04", "order_id": 1004, "amount_cents": 2500,  "method": "crypto", "paid_at": "2026-11-30T16:45:00Z"}'),
  (6, '2026-11-30', '{"payment_id": "pay_05", "order_id": 1005, "amount_cents": null,  "method": "card",   "paid_at": "2026-11-30T18:10:00Z"}'),
  (7, '2026-12-01', '{"payment_id": "pay_06", "order_id": 1006, "amount_cents": 8900,  "method": "wallet", "paid_at": "2026-12-01T09:00:00Z"}');

CREATE TABLE fact_payments (
  payment_id text PRIMARY KEY,
  order_id   int  NOT NULL,
  paid_date  date NOT NULL,
  method     text NOT NULL,
  amount     numeric(10,2) NOT NULL
);

CREATE TABLE payments_dlq (
  raw_id     int  PRIMARY KEY,
  batch_date date NOT NULL,
  reason     text NOT NULL,
  payload    jsonb NOT NULL
);

-- Grader helpers (do not call directly)
CREATE FUNCTION p4_m2_check_idempotent() RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  before_fact text;
  before_dlq  text;
BEGIN
  SELECT string_agg(format('%s|%s|%s|%s|%s', payment_id, order_id, paid_date, method, amount), ';' ORDER BY payment_id)
    INTO before_fact FROM fact_payments;
  SELECT string_agg(format('%s|%s|%s', raw_id, batch_date, reason), ';' ORDER BY raw_id)
    INTO before_dlq FROM payments_dlq;

  PERFORM ingest_payments(DATE '2026-11-30');

  RETURN before_fact = (
           SELECT string_agg(format('%s|%s|%s|%s|%s', payment_id, order_id, paid_date, method, amount), ';' ORDER BY payment_id)
           FROM fact_payments
         )
     AND before_dlq = (
           SELECT string_agg(format('%s|%s|%s', raw_id, batch_date, reason), ';' ORDER BY raw_id)
           FROM payments_dlq
         );
END $$;

CREATE FUNCTION p4_m2_check_late_and_isolation() RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  -- Run 2026-12-01 first, then inject a late-arriving payment for 2026-11-30 and rerun 2026-11-30
  PERFORM ingest_payments(DATE '2026-12-01');
  INSERT INTO raw_payments VALUES
    (8, '2026-11-30', '{"payment_id": "pay_07", "order_id": 1007, "amount_cents": 1550, "method": "card", "paid_at": "2026-11-30T23:55:00Z"}');
  PERFORM ingest_payments(DATE '2026-11-30');

  RETURN (SELECT count(*) FROM fact_payments WHERE paid_date = DATE '2026-11-30') = 3
     AND (SELECT sum(amount) FROM fact_payments WHERE paid_date = DATE '2026-11-30') = 181.49
     AND (SELECT count(*) FROM fact_payments WHERE paid_date = DATE '2026-12-01') = 1
     AND (SELECT count(*) FROM payments_dlq WHERE batch_date = DATE '2026-11-30') = 4;
END $$;
`;

const m2AssignmentStarter = md`
CREATE OR REPLACE FUNCTION ingest_payments(p_run_date date) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  -- 1. Overwrite only the slice for p_run_date in fact_payments and payments_dlq
  -- 2. Evaluate rules in priority order on raw_payments WHERE batch_date = p_run_date:
  --      invalid_amount   -> amount_cents missing/null or <= 0
  --      invalid_method   -> method not in ('card', 'sepa', 'wallet')
  --      duplicate_payment -> among rows passing the first two rules, same payment_id with a larger raw_id
  -- 3. Insert valid rows into fact_payments (amount = (amount_cents / 100.0)::numeric(10,2), paid_date = p_run_date)
  -- 4. Insert invalid rows into payments_dlq (raw_id, batch_date, reason, payload)
  NULL;
END $$;

SELECT ingest_payments(DATE '2026-11-30');
SELECT payment_id, order_id, paid_date, method, amount FROM fact_payments ORDER BY payment_id;
`;

const m2AssignmentSolution = md`
CREATE OR REPLACE FUNCTION ingest_payments(p_run_date date) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  -- 1. Partition overwrite for p_run_date only (leaves every other date intact)
  DELETE FROM fact_payments WHERE paid_date = p_run_date;
  DELETE FROM payments_dlq  WHERE batch_date = p_run_date;

  -- 2. Classify each raw row for p_run_date once and route clean vs dead-letter
  WITH base AS (
    SELECT
      r.raw_id,
      r.batch_date,
      r.payload,
      r.payload ->> 'payment_id'            AS payment_id,
      (r.payload ->> 'order_id')::int       AS order_id,
      (r.payload ->> 'amount_cents')::int   AS amount_cents,
      r.payload ->> 'method'                AS method,
      CASE
        WHEN r.payload ->> 'amount_cents' IS NULL
          OR (r.payload ->> 'amount_cents')::int <= 0 THEN 'invalid_amount'
        WHEN r.payload ->> 'method' NOT IN ('card', 'sepa', 'wallet')
          OR r.payload ->> 'method' IS NULL THEN 'invalid_method'
      END AS base_reason
    FROM raw_payments r
    WHERE r.batch_date = p_run_date
  ),
  ranked AS (
    SELECT
      raw_id,
      row_number() OVER (PARTITION BY payment_id ORDER BY raw_id) AS rn
    FROM base
    WHERE base_reason IS NULL
  ),
  routed AS (
    SELECT
      b.*,
      coalesce(b.base_reason, CASE WHEN k.rn > 1 THEN 'duplicate_payment' END) AS reason
    FROM base b
    LEFT JOIN ranked k USING (raw_id)
  ),
  ins_fact AS (
    INSERT INTO fact_payments (payment_id, order_id, paid_date, method, amount)
    SELECT
      payment_id,
      order_id,
      p_run_date,
      method,
      (amount_cents / 100.0)::numeric(10,2)
    FROM routed
    WHERE reason IS NULL
  )
  INSERT INTO payments_dlq (raw_id, batch_date, reason, payload)
  SELECT raw_id, batch_date, reason, payload
  FROM routed
  WHERE reason IS NOT NULL;
END $$;

SELECT ingest_payments(DATE '2026-11-30');
SELECT payment_id, order_id, paid_date, method, amount FROM fact_payments ORDER BY payment_id;
`;

const m2AssignmentExpected = md`
SELECT * FROM (VALUES
  ('pay_01', 1001, DATE '2026-11-30', 'card',  45.99::numeric(10,2)),
  ('pay_02', 1002, DATE '2026-11-30', 'sepa', 120.00::numeric(10,2))
) AS t(payment_id, order_id, paid_date, method, amount)
ORDER BY payment_id
`;

const module2: Module = {
  id: 'p4-m2-ingestion-and-pipelines',
  title: 'Ingestion and pipelines',
  summary:
    'Extracting data from databases, APIs, files and streams; choosing batch vs streaming and full vs incremental loads; CDC and idempotency; ETL vs ELT; and validation with dead-letter queues.',
  objectives: [
    'Select the right extraction pattern (replica, CDC, cursor-paginated API, file drop, event stream) and processing latency (batch, micro-batch, streaming)',
    'Design incremental loads using bounded watermarks or log-based CDC, and guarantee idempotency across retries and backfills',
    'Decide when ELT in the warehouse fits versus when transformation must happen in flight (ETL/EtLT)',
    'Build testable, atomic pipelines in both Python and SQL',
    'Validate records and batches, quarantine bad rows to a dead-letter store, and stop systemic failures with a circuit breaker',
  ],
  lessons: [sources, incrementalCdc, etlElt, validationDlq],
  quiz: [
    {
      kind: 'mcq',
      id: 'p4-m2q-lookback',
      prompt: 'An incremental job filters `updated_at > watermark` and occasionally misses rows whose transactions committed late. What is the standard defence?',
      options: [
        'Run the job less often',
        'Re-read a lookback window before the watermark and make the load idempotent, so the overlap is harmless',
        'Switch the watermark column to text',
        'Delete the target table before every run',
      ],
      answer: 1,
      explanation: 'A lookback window re-reads recent rows; an idempotent upsert or partition overwrite means processing them twice leaves the same end state.',
      tags: ['incremental-load', 'late-arriving-data'],
    },
    {
      kind: 'mcq',
      id: 'p4-m2q-zero-etl',
      prompt: 'What does a cloud "zero-ETL" integration replace?',
      options: [
        'The whole data platform, including modeling and tests',
        'The extract-and-load pipeline, leaving you the transformation, quality and governance work on the replicated tables',
        'Only the BI tool',
        'The source database',
      ],
      answer: 1,
      explanation: 'Zero-ETL automates the copy into the warehouse. The raw replica still needs cleaning, modeling and tests, like a bronze layer.',
      tags: ['zero-etl', 'etl-vs-elt'],
    },
    {
      kind: 'mcq',
      id: 'p4-m2q-replica-vs-primary',
      prompt: 'PineCart\'s nightly 40-minute orders extract is causing checkout timeouts for shoppers. What is the lowest-effort first fix?',
      options: [
        'Run the same SQL against a read replica instead of the production primary',
        'Replace PostgreSQL with a NoSQL store',
        'Ask analysts to download CSVs from the admin panel',
        'Disable indexes on the production orders table',
      ],
      answer: 0,
      explanation:
        'Pointing analytical extraction at a **read replica** removes query load from the primary immediately with minimal code change. Log-based CDC is the next step if deletes or lower latency are needed.',
      tags: ['ingestion-patterns', 'databases'],
    },
    {
      kind: 'mcq',
      id: 'p4-m2q-cursor-vs-offset',
      prompt: 'Why is cursor pagination preferred over `?offset=N&limit=100` when extracting from a live REST API?',
      options: [
        'Cursor pagination removes the need for authentication',
        'Offset pagination shifts rows when concurrent inserts/deletes happen, causing skipped or duplicated records',
        'Cursor pagination always returns all rows in a single response',
        'Offset pagination cannot return JSON',
      ],
      answer: 1,
      explanation:
        'With **offset/limit**, inserting a row before your current page shifts everything forward, so you see the same row again or miss one. A **cursor** anchors to a stable position in the result set.',
      tags: ['pagination', 'ingestion-api'],
    },
    {
      kind: 'truefalse',
      id: 'p4-m2q-retry-401',
      prompt: 'When an API returns HTTP 401 Unauthorized, an ingestion job should retry five times with exponential backoff in case it recovers.',
      answer: false,
      explanation:
        '**HTTP 401** means credentials are missing, invalid or expired — retrying the identical request will not fix it. Retry transient errors (429, 500, 502, 503, timeouts); fail fast and alert on 4xx client errors.',
      tags: ['retries', 'ingestion-api'],
    },
    {
      kind: 'mcq',
      id: 'p4-m2q-batch-vs-stream',
      prompt: 'Which use case genuinely justifies continuous streaming over a 15-minute or hourly batch?',
      options: [
        'Weekly executive revenue report by marketing channel',
        'Monthly finance invoice reconciliation',
        'Blocking a fraudulent card payment before checkout approves it',
        'Updating a product catalogue that changes once a day',
      ],
      answer: 2,
      explanation:
        'Fraud checks decay in **milliseconds** — a decision must happen before approval. Weekly reports, monthly reconciliation and daily catalogues gain nothing from always-on streaming infrastructure.',
      tags: ['batch-vs-streaming'],
    },
    {
      kind: 'mcq',
      id: 'p4-m2q-watermark-upper-bound',
      prompt: 'Why should an incremental watermark job fix its upper bound (`v_to = max(updated_at)`) BEFORE reading rows, rather than computing `max(updated_at)` from the source after the load finishes?',
      options: [
        'PostgreSQL does not allow `max()` after an `INSERT`',
        'Rows written during the extract would be newer than what you loaded yet older than the saved watermark, so the next run would skip them forever',
        'Fixing `v_to` first makes hard deletes visible',
        'It eliminates the need for `ON CONFLICT`',
      ],
      answer: 1,
      explanation:
        'Fixing `v_to` up front creates a closed interval `(v_from, v_to]`. Any row arriving during the extract has `updated_at > v_to` and will cleanly fall into the next run instead of slipping through a gap.',
      tags: ['incremental-load'],
    },
    {
      kind: 'mcq',
      id: 'p4-m2q-log-cdc-risk',
      prompt: 'What is a notorious operational risk of PostgreSQL log-based CDC if a downstream connector is abandoned without being cleaned up?',
      options: [
        'PostgreSQL deletes the source table automatically',
        'The unused replication slot forces PostgreSQL to retain WAL segments indefinitely until the disk fills up',
        'All `SELECT` queries stop working',
        'Existing rows lose their primary keys',
      ],
      answer: 1,
      explanation:
        'A **replication slot** tells PostgreSQL not to recycle WAL until the consumer confirms it has read up to that LSN. An abandoned slot retains WAL forever and can crash the primary database with a full disk.',
      tags: ['cdc', 'databases'],
    },
    {
      kind: 'fill',
      id: 'p4-m2q-idempotency-fill',
      prompt: 'A pipeline property meaning that running the same job twice produces the exact same target state as running it once is called ___.',
      answers: [['idempotency', 'idempotent']],
      explanation:
        '**Idempotency** makes retries, at-least-once delivery and historical backfills safe. Common techniques are upserts by key, transactional partition overwrites and event-id deduplication.',
      tags: ['idempotency'],
    },
    {
      kind: 'mcq',
      id: 'p4-m2q-etl-vs-elt-hybrid',
      prompt: 'PineCart extracts raw JSON from an internal API, strips credit-card fields in Python during extraction, lands the remaining raw JSON in the warehouse, and transforms it with dbt SQL models. This pattern is best described as:',
      options: [
        'Pure ETL — nothing raw is stored',
        'EtLT — minimal compliance/encoding cleanup before load, heavy business transformation in the warehouse',
        'Reverse ETL',
        'Query-based CDC',
      ],
      answer: 1,
      explanation:
        '**EtLT** keeps the benefits of ELT (raw history, SQL/dbt modeling) while handling transformations that *must* happen before storage (stripping forbidden PII/PCI fields).',
      tags: ['etl-vs-elt', 'security'],
    },
    {
      kind: 'truefalse',
      id: 'p4-m2q-float-money',
      prompt: 'Converting `"45.99"` to cents using `int(float("45.99") * 100)` in Python is safe because `45.99` only has two decimal places.',
      answer: false,
      explanation:
        'In binary IEEE-754 floating point, `45.99 * 100` evaluates to `4598.999999999999`, so `int(...)` truncates it to **4598** — losing a cent! Always parse money with `decimal.Decimal` and store integer cents or SQL `numeric`.',
      tags: ['data-cleaning', 'python-decimal'],
    },
    {
      kind: 'mcq',
      id: 'p4-m2q-atomic-file-write',
      prompt: 'How do you make overwriting a partitioned output file atomic on POSIX filesystems so readers never observe a half-written file?',
      options: [
        'Open the target file with mode `"a"` and flush after every line',
        'Delete the target file first, then write the new one',
        'Write the complete new data to a temporary file in the same directory/filesystem, then swap it in with `os.replace()`',
        'Write the file twice in a row',
      ],
      answer: 2,
      explanation:
        '**Write-then-rename** (`os.replace`) atomically replaces the directory entry on the same filesystem: readers see either the full previous file or the full new file, never a truncated half-write.',
      tags: ['idempotency', 'etl-vs-elt'],
    },
    {
      kind: 'mcq',
      id: 'p4-m2q-circuit-breaker',
      prompt: 'Why should a validation pipeline write failing records to the dead-letter queue BEFORE raising a circuit-breaker exception?',
      options: [
        'Because Python cannot raise an exception until a file is written',
        'So the on-call engineer has the exact raw records and error codes as evidence to diagnose why the batch breached the threshold',
        'So downstream dashboards can still load the invalid rows',
        'To avoid needing an orchestrator alert',
      ],
      answer: 1,
      explanation:
        'Persisting the dead letters first gives engineers **concrete evidence** (raw payloads + error codes) to pinpoint a schema change or producer bug, while the circuit breaker prevents corrupting the target table.',
      tags: ['dead-letter', 'data-validation'],
    },
    {
      kind: 'fill',
      id: 'p4-m2q-pg-input-valid',
      prompt: 'In PostgreSQL 16+, the function `___(text_value, type_name)` tests whether a text string can safely be cast to a data type without raising an error.',
      answers: [['pg_input_is_valid']],
      explanation:
        '`pg_input_is_valid(\'2026-02-30\', \'date\')` returns `false` without aborting the SQL statement, letting ELT quarantine queries route bad values cleanly when combined with `CASE`.',
      tags: ['data-validation', 'sql-case'],
    },
  ],
  assignment: {
    title: 'Build PineCart\'s idempotent daily payment ingestion job',
    md: md`
Bring every Module 2 skill together into a single daily pipeline for PineCart's payments.

**Written part (in your notes):** answer these three design questions in 2–3 sentences each:
1. Why is **partition overwrite by \`paid_date\`** safer here than a plain \`INSERT\` or a \`updated_at\` watermark alone?
2. What would happen if the payment provider sends a late payment for \`2026-11-30\` on \`2026-12-01\`, and how does your pipeline recover it?
3. If \`payments_dlq\` suddenly jumps from 2% of rows to 45% tomorrow morning, what should happen next?

**Graded part:** implement \`ingest_payments(p_run_date date)\` in PostgreSQL below so it parses raw JSONB payloads for \`p_run_date\`, enforces validation and deduplication, routes failures to \`payments_dlq\`, and overwrites only that day's slice idempotently.
`,
    exercise: {
      kind: 'sql',
      id: 'p4-ex-m2-payment-reconcile',
      title: 'Idempotent partition-overwrite payment ingestion with DLQ',
      difficulty: 'intermediate',
      tags: ['idempotency', 'etl-vs-elt', 'data-validation', 'dead-letter', 'plpgsql'],
      datasets: [],
      setup: m2AssignmentSetup,
      prompt: md`
The setup creates three tables:

- \`raw_payments(raw_id, batch_date, payload jsonb)\` — 6 rows for \`2026-11-30\` and 1 row for \`2026-12-01\`.
- \`fact_payments(payment_id, order_id, paid_date, method, amount)\` — clean daily partition target.
- \`payments_dlq(raw_id, batch_date, reason, payload)\` — dead-letter table for rejected rows.

Implement \`ingest_payments(p_run_date date)\` so that it:

1. Deletes existing rows for **only** \`p_run_date\` from \`fact_payments\` (\`paid_date = p_run_date\`) and \`payments_dlq\` (\`batch_date = p_run_date\`).
2. Reads \`raw_payments\` where \`batch_date = p_run_date\` and applies these rules in **priority order**:
   - \`invalid_amount\`: \`amount_cents\` is null/missing or \`<= 0\`.
   - \`invalid_method\`: \`method\` is null or not one of \`'card'\`, \`'sepa'\`, \`'wallet'\`.
   - \`duplicate_payment\`: among rows that pass the first two rules, the same \`payment_id\` already appeared with a smaller \`raw_id\`.
3. Inserts valid rows into \`fact_payments\` with \`paid_date = p_run_date\` and \`amount = (amount_cents / 100.0)::numeric(10,2)\`.
4. Inserts failing rows into \`payments_dlq(raw_id, batch_date, reason, payload)\`.

Keep the final two statements (\`SELECT ingest_payments(DATE '2026-11-30');\` and the \`SELECT\` from \`fact_payments\`). The grader also re-runs \`2026-11-30\` to check idempotency, runs \`2026-12-01\`, injects a late row for \`2026-11-30\` and re-runs \`2026-11-30\` to check partition isolation and backfill recovery.
`,
      starter: m2AssignmentStarter,
      hints: [
        'Start the function body with `DELETE FROM fact_payments WHERE paid_date = p_run_date;` and `DELETE FROM payments_dlq WHERE batch_date = p_run_date;`.',
        'Use a CTE `base` extracting `payload ->> \'payment_id\'`, `(payload ->> \'order_id\')::int`, `(payload ->> \'amount_cents\')::int`, `payload ->> \'method\'` and a `CASE` returning `\'invalid_amount\'` or `\'invalid_method\'`.',
        'In a second CTE `ranked`, compute `row_number() OVER (PARTITION BY payment_id ORDER BY raw_id) AS rn` over rows where `base_reason IS NULL`, then combine with `coalesce(base_reason, CASE WHEN rn > 1 THEN \'duplicate_payment\' END)`.',
        'You can populate both target tables from the same CTE chain in one statement using a data-modifying CTE: `WITH ..., ins_fact AS (INSERT INTO fact_payments ... WHERE reason IS NULL) INSERT INTO payments_dlq ... WHERE reason IS NOT NULL;`.',
      ],
      solution: m2AssignmentSolution,
      solutionExplanation: md`
\`ingest_payments(p_run_date)\` combines four production patterns in ~40 lines of SQL:

- **Partition overwrite (idempotency & isolation):** deleting only \`p_run_date\` before inserting means running \`2026-11-30\` twice yields the exact same rows in both \`fact_payments\` and \`payments_dlq\`, and backfilling \`2026-11-30\` after a late payment arrives never touches \`2026-12-01\`.
- **Single-pass classification:** computing \`reason\` once in the CTE guarantees every raw row for that date lands in *either* \`fact_payments\` *or* \`payments_dlq\` — never both, never lost.
- **Exact decimal conversion:** \`(amount_cents / 100.0)::numeric(10,2)\` avoids integer truncation and floating-point drift.
- **Preserved raw payload in DLQ:** storing \`payload\` alongside \`reason\` lets PineCart replay \`pay_04\` if \`crypto\` becomes an accepted method later.
`,
      checks: [
        {
          type: 'resultMatches',
          name: 'fact_payments contains the 2 valid payments for 2026-11-30',
          expected: m2AssignmentExpected,
          ordered: true,
        },
        {
          type: 'assert',
          name: 'payments_dlq captures all 4 invalid rows for 2026-11-30 with the right reasons',
          query: "SELECT string_agg(raw_id || ':' || reason, ',' ORDER BY raw_id) = '3:duplicate_payment,4:invalid_amount,5:invalid_method,6:invalid_amount' FROM payments_dlq WHERE batch_date = DATE '2026-11-30'",
        },
        {
          type: 'assert',
          name: 'Running 2026-11-30 a second time is idempotent',
          query: 'SELECT p4_m2_check_idempotent()',
        },
        {
          type: 'assert',
          name: 'Late-arriving row backfill updates 2026-11-30 without touching 2026-12-01',
          query: 'SELECT p4_m2_check_late_and_isolation()',
        },
      ],
    },
  },
};

export default module2;
