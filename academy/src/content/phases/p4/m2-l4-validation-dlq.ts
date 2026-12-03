import type { Lesson } from '../../types';
import { md } from './md';

/* ------------------------------------------------------------------ */
/* Python exercise: validate a batch and route failures to a DLQ        */
/* ------------------------------------------------------------------ */

const incomingOrders = md`
{"order_id": 1, "customer_id": 17, "amount": 45.99, "currency": "EUR", "status": "paid"}
{"order_id": 2, "customer_id": 23, "amount": 120.0, "currency": "USD", "status": "paid"}
{"order_id": 3, "customer_id": 42, "amount": -5, "currency": "EUR", "status": "paid"}
{"order_id": 4, "customer_id": 99, "amount": 10, "currency": "EUR", "status": "paid"}
{"order_id": 2, "customer_id": 23, "amount": 120.0, "currency": "USD", "status": "paid"}
{"order_id": 5, "amount": 12.5, "currency": "EUR", "status": "paid"}
{"order_id": 6, "customer_id": 8, "amount": "64.20", "currency": "EUR", "status": "paid"}
{"order_id": 7, "customer_id": 17, "amount": 19.99, "currency": "JPY", "status": "shipped"}
{"order_id": 8, "customer_id": 8, "amount": 25000, "currency": "GBP", "status": "lost"}
{"order_id": 9, "customer_id": 42, "amount": 0, "currency": "GBP", "status": "placed"}
{"order_id": 10, "customer_id": 8, "amount": 5
{"order_id": 11, "customer_id": 8, "amount": 31.5, "currency": "EUR", "status": "delivered"}
{"order_id": 12, "customer_id": 23, "amount": 7.25, "currency": "GBP", "status": "refunded"}
{"order_id": 13, "customer_id": 17, "amount": 99.0, "currency": "USD", "status": "cancelled"}
`;

const dlqCommon = md`
import json
import os

REQUIRED = ["order_id", "customer_id", "amount", "currency", "status"]
CURRENCIES = {"EUR", "USD", "GBP"}
STATUSES = {"placed", "paid", "shipped", "delivered", "refunded", "cancelled"}
MAX_AMOUNT = 10_000


class BatchRejected(Exception):
    """Raised when too many records in a batch are invalid (circuit breaker)."""


def read_lines(path):
    with open(path) as f:
        return [line.rstrip("\n") for line in f if line.strip()]
`;

const dlqStarter = md`
${''}`.concat(dlqCommon, md`


def validate_record(rec, known_customers):
    """Return the list of error codes for one parsed record ([] = valid)."""
    errors = []
    for field in REQUIRED:
        if rec.get(field) is None:
            errors.append(f"missing_{field}")
    return errors


def validate_batch(lines, known_customers):
    """Return (valid_records, dead_letters)."""
    valid, dead = [], []
    for line_no, line in enumerate(lines, start=1):
        rec = json.loads(line)
        errors = validate_record(rec, known_customers)
        if errors:
            dead.append({"line_no": line_no, "raw": line, "errors": errors})
        else:
            valid.append(rec)
    return valid, dead


def process_batch(path, customers_path, dlq_path, max_error_rate=0.2):
    lines = read_lines(path)
    with open(customers_path) as f:
        known = set(json.load(f))
    valid, dead = validate_batch(lines, known)
    # write the dead letters to dlq_path and enforce max_error_rate here
    return valid
`);

const dlqSolution = md`
${''}`.concat(dlqCommon, md`


def validate_record(rec, known_customers):
    """Return the list of error codes for one parsed record ([] = valid)."""
    errors = []
    for field in REQUIRED:
        if rec.get(field) is None:
            errors.append(f"missing_{field}")

    amount = rec.get("amount")
    if amount is not None:
        # bool is a subclass of int in Python: exclude it explicitly
        if isinstance(amount, bool) or not isinstance(amount, (int, float)):
            errors.append("amount_not_number")
        elif not (0 <= amount <= MAX_AMOUNT):
            errors.append("amount_out_of_range")

    if rec.get("currency") is not None and rec["currency"] not in CURRENCIES:
        errors.append("invalid_currency")
    if rec.get("status") is not None and rec["status"] not in STATUSES:
        errors.append("invalid_status")
    if rec.get("customer_id") is not None and rec["customer_id"] not in known_customers:
        errors.append("unknown_customer")
    return errors


def validate_batch(lines, known_customers):
    """Return (valid_records, dead_letters)."""
    valid, dead = [], []
    seen_ids = set()
    for line_no, line in enumerate(lines, start=1):
        try:
            rec = json.loads(line)
        except json.JSONDecodeError:
            dead.append({"line_no": line_no, "raw": line, "errors": ["invalid_json"]})
            continue

        errors = validate_record(rec, known_customers)
        order_id = rec.get("order_id")
        if order_id is not None:
            if order_id in seen_ids:
                errors.append("duplicate_order_id")
            seen_ids.add(order_id)

        if errors:
            dead.append({"line_no": line_no, "raw": line, "errors": errors})
        else:
            valid.append(rec)
    return valid, dead


def process_batch(path, customers_path, dlq_path, max_error_rate=0.2):
    lines = read_lines(path)
    with open(customers_path) as f:
        known = set(json.load(f))
    valid, dead = validate_batch(lines, known)

    # Dead letters are always written, even when the batch is rejected: they are the evidence.
    parent = os.path.dirname(dlq_path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    with open(dlq_path, "w") as f:
        for d in dead:
            f.write(json.dumps(d) + "\n")

    error_rate = len(dead) / len(lines) if lines else 0.0
    if error_rate > max_error_rate:
        raise BatchRejected(f"{len(dead)} of {len(lines)} records invalid ({error_rate:.0%})")
    return valid
`);

/* ------------------------------------------------------------------ */
/* SQL exercise: quarantine invalid rows with a reason                  */
/* ------------------------------------------------------------------ */

const quarantineSetup = md`
CREATE TABLE raw_signups (
  raw_id      int PRIMARY KEY,
  email       text,
  country     text,
  signup_date text,
  age         text
);
INSERT INTO raw_signups VALUES
  (1,  'ana@example.com',     'PT', '2026-11-01', '34'),
  (2,  NULL,                  'DE', '2026-11-01', '28'),
  (3,  '   ',                 'DE', '2026-11-02', '41'),
  (4,  'ben[at]example.com',  'ES', '2026-11-02', '22'),
  (5,  'carla@example.com',   'ES', '2026-02-30', '30'),
  (6,  'dan@example.com',     'IE', '11/03/2026', '45'),
  (7,  'eve@example.com',     'FR', '2026-11-03', '9'),
  (8,  'femi@example.com',    'NG', '2026-11-04', 'abc'),
  (9,  ' Ana@Example.com ',   'PT', '2026-11-05', '34'),
  (10, 'gus@example.com',     'ar', '2026-11-05', '51'),
  (11, 'hana@example.com',    'JP', '2026-11-06', NULL),
  (12, 'ivo@example.com',     'HR', '2026-11-06', '130'),
  (13, 'jo@example.com',      'GB', '2026-11-07', '19');
`;

const quarantineStarter = md`
CREATE TABLE signups_clean (
  raw_id      int PRIMARY KEY,
  email       text NOT NULL UNIQUE,
  country     char(2) NOT NULL,
  signup_date date NOT NULL,
  age         int
);
CREATE TABLE signups_quarantine (
  raw_id int PRIMARY KEY,
  reason text NOT NULL
);

-- Route every row of raw_signups into exactly one of the two tables.

SELECT raw_id, reason FROM signups_quarantine ORDER BY raw_id;
`;

const quarantineSolution = md`
CREATE TABLE signups_clean (
  raw_id      int PRIMARY KEY,
  email       text NOT NULL UNIQUE,
  country     char(2) NOT NULL,
  signup_date date NOT NULL,
  age         int
);
CREATE TABLE signups_quarantine (
  raw_id int PRIMARY KEY,
  reason text NOT NULL
);

-- 1. one reason per row (first failing rule wins), without ever casting invalid text
CREATE TEMP VIEW signups_checked AS
WITH checked AS (
  SELECT r.*,
         lower(trim(r.email)) AS norm_email,
         CASE
           WHEN r.email IS NULL OR trim(r.email) = '' THEN 'missing_email'
           WHEN trim(r.email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN 'invalid_email'
           WHEN r.signup_date !~ '^\d{4}-\d{2}-\d{2}$'
             OR NOT pg_input_is_valid(r.signup_date, 'date') THEN 'invalid_date'
           WHEN r.age IS NOT NULL AND NOT pg_input_is_valid(r.age, 'integer') THEN 'invalid_age'
           WHEN r.age::int NOT BETWEEN 13 AND 120 THEN 'invalid_age'
         END AS reason
  FROM raw_signups r
),
ranked AS (
  -- 2. among otherwise valid rows, the first occurrence of an email wins
  SELECT raw_id, row_number() OVER (PARTITION BY norm_email ORDER BY raw_id) AS rn
  FROM checked
  WHERE reason IS NULL
)
SELECT c.*,
       coalesce(c.reason, CASE WHEN k.rn > 1 THEN 'duplicate_email' END) AS final_reason
FROM checked c
LEFT JOIN ranked k USING (raw_id);

-- 3. route
INSERT INTO signups_clean (raw_id, email, country, signup_date, age)
SELECT raw_id, norm_email, upper(trim(country)), signup_date::date, age::int
FROM signups_checked
WHERE final_reason IS NULL;

INSERT INTO signups_quarantine (raw_id, reason)
SELECT raw_id, final_reason
FROM signups_checked
WHERE final_reason IS NOT NULL;

SELECT raw_id, reason FROM signups_quarantine ORDER BY raw_id;
`;

const quarantineExpected = md`
SELECT * FROM (VALUES
  (2, 'missing_email'), (3, 'missing_email'), (4, 'invalid_email'),
  (5, 'invalid_date'), (6, 'invalid_date'), (7, 'invalid_age'),
  (8, 'invalid_age'), (9, 'duplicate_email'), (12, 'invalid_age')
) AS t(raw_id, reason)
ORDER BY raw_id
`;

const lesson: Lesson = {
  id: 'p4-validation-and-dead-letter',
  title: 'Data cleaning, validation and dead-letter queues',
  summary:
    'Clean data deliberately, check it at record and batch level (schema, nulls, ranges, uniqueness, references), and handle failures without losing data or stopping for every bad row.',
  minutes: 90,
  objectives: [
    'Apply standard cleaning operations and explain when NOT to "fix" a value',
    'Write record-level checks for schema, nulls, types, ranges, allowed values, uniqueness and referential integrity',
    'Distinguish transient from permanent errors and choose retry, dead-letter or stop',
    'Implement a dead-letter queue with error reasons and a batch-level circuit breaker',
    'Quarantine invalid rows in SQL without unsafe casts, using pg_input_is_valid',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## Why validation is a pipeline's job

"Garbage in, garbage out" understates the problem: in a data platform, garbage in becomes **confident-looking garbage out**. A negative amount, a duplicated order or an order for a customer that does not exist all flow silently into dashboards, finance reports and ML features. The cost of a bad record grows at every stage it passes:

- caught at ingestion: one record in a dead-letter queue;
- caught in the warehouse: a model rebuild and an apology to the analyst;
- caught by the CFO in a board deck: an incident and lost trust in the whole data team.

So pipelines check data **as early as possible** and make every rejection visible.

## Cleaning: standardise, do not invent

Cleaning makes valid data consistent. Typical operations:

| Operation | Example |
|---|---|
| Trim and normalise case | \`" Ana@Example.com "\` → \`ana@example.com\` |
| Parse types | \`"2026-11-30"\` → \`date\`; \`"1,200.00"\` → \`120000\` cents |
| Standardise codes and units | \`"ar"\`, \`"Argentina"\` → \`AR\` (ISO 3166); grams → kilograms |
| One timezone | store timestamps in UTC, convert for display |
| Deduplicate | the same order delivered twice counts once |

What cleaning must **not** do is invent information. Replacing a missing amount with \`0\` turns "unknown" into "free"; guessing a country from a phone prefix creates facts nobody recorded. Keep unknowns as \`NULL\` (and count them), reject the record, or impute *explicitly* in a clearly named column (\`amount_imputed\`) that consumers can see.

## Validation: the checks every pipeline needs

| Check | Question it answers | Example rule |
|---|---|---|
| **Schema** | Are the expected fields there, with the expected types? | \`amount\` is a number, not the string \`"64.20"\` |
| **Completeness (nulls)** | Are required values present? | \`customer_id\` is not null |
| **Validity (range / domain)** | Is the value plausible and allowed? | \`0 <= amount <= 10000\`; \`currency IN (EUR, USD, GBP)\` |
| **Format** | Does a string have the right shape? | email matches \`^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$\`; date is \`YYYY-MM-DD\` |
| **Uniqueness** | Is each key there once? | no repeated \`order_id\` |
| **Referential integrity** | Does each reference point at something that exists? | \`customer_id\` exists in \`customers\` |
| **Cross-field consistency** | Do fields agree with each other? | \`shipped_at >= ordered_at\` |

These are **record-level** checks. Pipelines also need **batch-level** checks that look at the whole load:

- **Volume** — today's 40 rows when yesterday had 40,000 means the extract broke, even if every row is valid.
- **Freshness** — the newest record is from three days ago.
- **Error rate** — 30% of records failing validation usually means the *source* changed, not that 30% of customers misbehaved.
`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: 'Python\'s booleans are integers',
      md: md`
\`isinstance(True, int)\` is \`True\` in Python, because \`bool\` is a subclass of \`int\`. A type check written as \`isinstance(amount, (int, float))\` therefore accepts \`"amount": true\` as the number 1. Exclude booleans explicitly: \`isinstance(amount, bool) or not isinstance(amount, (int, float))\`.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-check-type',
          prompt: 'An order references `customer_id = 99`, but no customer 99 exists. Which kind of check catches this?',
          options: ['Completeness', 'Uniqueness', 'Referential integrity', 'Format'],
          answer: 2,
          explanation:
            '**Referential integrity** checks that a reference points at an existing row. The value is present (complete), may be unique, and is a well-formed integer — it just refers to nothing.',
          tags: ['data-validation'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-fill-zero',
          prompt: 'Replacing missing order amounts with 0 is a safe default because it keeps the column numeric.',
          answer: false,
          explanation:
            'A missing amount is **unknown**, not zero. Filling it with 0 silently lowers revenue and averages. Keep `NULL` and count it, reject the record, or impute explicitly in a separate, documented column.',
          tags: ['data-cleaning'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Errors: retry, dead-letter or stop?

Not every failure deserves the same response. Sort them into three kinds:

1. **Transient errors** — the network timed out, the API returned 503, the database was failing over. Retrying with backoff usually succeeds (Lesson 1).
2. **Permanent record errors** — this one record is malformed: invalid JSON, a negative amount, an unknown currency. Retrying will fail forever. Do not block the other 9,999 good records because of it — **set it aside** with the reason and continue.
3. **Systemic errors** — the source changed its schema or sent the wrong file, so a large share of records fail. Continuing would load a half-empty or wrong dataset. **Stop the batch** and alert a human.

### The dead-letter queue (DLQ)
A **dead-letter queue** is where records that cannot be processed go, instead of being dropped. The name comes from messaging systems (Kafka Connect, Amazon SQS and Google Pub/Sub all have DLQ features), but the idea works for any pipeline: a table, a folder of JSON files or a topic. Every dead letter should carry:

- the **original record**, byte for byte (\`raw\`) — you may need to replay it;
- the **error reasons** (machine-readable codes, not just a stack trace);
- **context**: source, batch/run id, line or offset, time, pipeline version.

A DLQ is only useful if someone looks at it. Monitor its size, alert when it grows, and give it an owner. After the cause is fixed (a new currency added to the allowed list, a producer bug fixed), **replay** the dead letters through the normal pipeline.

### The circuit breaker
A batch-level threshold — "if more than 20% of records are invalid, reject the whole batch" — is called a **circuit breaker**. It turns a systemic problem into a loud, early failure instead of a quiet, partial load.

\`\`\`mermaid
flowchart LR
  src["Incoming batch"] --> parse{"Parses?"}
  parse -- no --> dlq[("Dead-letter store<br/>raw + reasons + context")]
  parse -- yes --> rules{"Record checks pass?"}
  rules -- no --> dlq
  rules -- yes --> good["Valid records"]
  good --> rate{"Error rate ≤ threshold?"}
  dlq -. counts .-> rate
  rate -- yes --> load[("Load to target")]
  rate -- no --> stop["Reject batch + alert<br/>(nothing loaded)"]
\`\`\`
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p4-ex-validate-dlq',
        title: 'Validate a batch, dead-letter the failures, break the circuit',
        difficulty: 'intermediate',
        tags: ['data-validation', 'dead-letter', 'python-exceptions', 'json-lines'],
        files: {
          'incoming/orders.jsonl': incomingOrders,
          'ref/customers.json': '[8, 17, 23, 42]\n',
        },
        prompt: md`
\`incoming/orders.jsonl\` is a batch of 14 order events; \`ref/customers.json\` lists the customer ids that exist. Implement validation with these **error codes**:

| Code | Rule |
|---|---|
| \`invalid_json\` | the line cannot be parsed (it is the only error for that line) |
| \`missing_<field>\` | a required field (\`order_id\`, \`customer_id\`, \`amount\`, \`currency\`, \`status\`) is absent or null — already done |
| \`amount_not_number\` | \`amount\` is present but not an \`int\`/\`float\` (booleans do not count as numbers) |
| \`amount_out_of_range\` | \`amount\` is a number outside \`0 ... 10000\` |
| \`invalid_currency\` / \`invalid_status\` | value not in \`CURRENCIES\` / \`STATUSES\` |
| \`unknown_customer\` | \`customer_id\` is present but not in the known set |
| \`duplicate_order_id\` | the \`order_id\` already appeared on an earlier line of the batch |

A record can have several errors. **validate_batch(lines, known_customers)** returns \`(valid, dead)\`, where each dead letter is \`{"line_no": n, "raw": line, "errors": [...]}\` (\`line_no\` starts at 1).

**process_batch(path, customers_path, dlq_path, max_error_rate=0.2)** must write **every** dead letter as one JSON line to \`dlq_path\` (creating its parent directory if needed, even when the batch is then rejected), and raise \`BatchRejected\` if \`len(dead) / len(lines) > max_error_rate\`; otherwise return the valid records.
`,
        starter: dlqStarter,
        hints: [
          'Wrap `json.loads(line)` in `try/except json.JSONDecodeError` and append a dead letter with `["invalid_json"]`, then `continue`.',
          'Amount: `if isinstance(amount, bool) or not isinstance(amount, (int, float))` → `amount_not_number`, `elif not (0 <= amount <= MAX_AMOUNT)` → `amount_out_of_range`. Only check when the amount is not None (missing is already reported).',
          'Duplicates need state across lines: keep `seen_ids = set()` in `validate_batch`, add `duplicate_order_id` when the id is already in it, then add the id.',
          'In `process_batch`: create the parent directory if `os.path.dirname(dlq_path)` is non-empty (`os.makedirs(..., exist_ok=True)`), open `dlq_path` with `"w"`, write `json.dumps(d) + "\\n"` for each dead letter, then compute `len(dead) / len(lines)` and `raise BatchRejected(...)` if it is above the threshold.',
        ],
        solution: dlqSolution,
        solutionExplanation: md`
The design separates three levels:

- **Record level** — \`validate_record\` is a pure function returning *all* error codes for one record, so a producer fixing their bug sees every problem at once, not one per replay. Checks that need a value only run when it is present, so a missing amount yields \`missing_amount\` rather than also \`amount_not_number\`.
- **Batch context** — duplicates and unparseable lines can only be judged with state, so they live in \`validate_batch\`. Invalid JSON short-circuits: there is no record to check.
- **Batch decision** — \`process_batch\` writes the DLQ **first** and only then applies the circuit breaker. If the batch is rejected, the dead letters are exactly the evidence the on-call engineer needs. In this batch 8 of 14 lines fail (57%), which with a 20% threshold means "something upstream is broken — do not load".

Each dead letter keeps the raw line byte for byte. Once the cause is fixed (say \`JPY\` becomes an accepted currency), replaying is just feeding the \`raw\` values through \`validate_batch\` again.
`,
        tests: [
          {
            name: 'valid records are exactly orders 1, 2, 9, 11, 12, 13',
            code: md`
known = {8, 17, 23, 42}
valid, dead = validate_batch(read_lines("incoming/orders.jsonl"), known)
ids = [r["order_id"] for r in valid]
assert ids == [1, 2, 9, 11, 12, 13], f"expected valid orders [1, 2, 9, 11, 12, 13], got {ids}"
assert len(dead) == 8, f"expected 8 dead letters, got {len(dead)}"
`,
          },
          {
            name: 'each dead letter carries the right error codes',
            code: md`
known = {8, 17, 23, 42}
_, dead = validate_batch(read_lines("incoming/orders.jsonl"), known)
got = {d["line_no"]: set(d["errors"]) for d in dead}
expected = {
    3: {"amount_out_of_range"},
    4: {"unknown_customer"},
    5: {"duplicate_order_id"},
    6: {"missing_customer_id"},
    7: {"amount_not_number"},
    8: {"invalid_currency"},
    9: {"amount_out_of_range", "invalid_status"},
    11: {"invalid_json"},
}
for line_no, codes in expected.items():
    assert line_no in got, f"line {line_no} should be dead-lettered with {sorted(codes)}"
    assert got[line_no] == codes, f"line {line_no}: expected {sorted(codes)}, got {sorted(got[line_no])}"
`,
          },
          {
            name: 'dead letters keep the raw line',
            code: md`
lines = read_lines("incoming/orders.jsonl")
_, dead = validate_batch(lines, {8, 17, 23, 42})
for d in dead:
    assert d["raw"] == lines[d["line_no"] - 1], f"dead letter for line {d['line_no']} must keep the original line text in 'raw'"
`,
          },
          {
            name: 'booleans are not accepted as amounts',
            code: md`
_, dead = validate_batch(['{"order_id": 50, "customer_id": 8, "amount": true, "currency": "EUR", "status": "paid"}'], {8})
assert dead and dead[0]["errors"] == ["amount_not_number"], f"amount true must give ['amount_not_number'], got {dead[0]['errors'] if dead else 'a valid record'}"
`,
          },
          {
            name: 'process_batch writes the DLQ and returns valid records under the threshold',
            code: md`
valid = process_batch("incoming/orders.jsonl", "ref/customers.json", "dlq/orders_batch_1.jsonl", max_error_rate=0.6)
assert len(valid) == 6, f"with max_error_rate=0.6 the 6 valid records should be returned, got {len(valid)}"
with open("dlq/orders_batch_1.jsonl") as f:
    rows = [json.loads(l) for l in f if l.strip()]
assert len(rows) == 8, f"the DLQ file should contain 8 dead letters, got {len(rows)}"
assert all({"line_no", "raw", "errors"} <= set(r) for r in rows), "each DLQ line needs line_no, raw and errors"
`,
          },
          {
            name: 'process_batch rejects the batch above the threshold but still writes the DLQ',
            code: md`
import os
try:
    process_batch("incoming/orders.jsonl", "ref/customers.json", "dlq/orders_batch_2.jsonl", max_error_rate=0.2)
except BatchRejected:
    pass
else:
    raise AssertionError("8 of 14 invalid (57%) is above 20%: BatchRejected must be raised")
assert os.path.exists("dlq/orders_batch_2.jsonl"), "write the DLQ before raising, so the evidence is kept"
`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## Validation in SQL: quarantine tables

When data has already landed in a database (ELT), the same idea becomes a **quarantine table**: every raw row goes to *either* the clean table *or* the quarantine table with a reason — never nowhere, never both.

The trap in SQL is the **cast that blows up**. \`'2026-02-30'::date\` raises an error and aborts the whole statement, so one bad row stops the load. PostgreSQL 16+ offers \`pg_input_is_valid(text, type)\`, which answers "would this cast work?" without raising:

\`\`\`sql
SELECT pg_input_is_valid('2026-02-30', 'date');   -- false
SELECT pg_input_is_valid('34', 'integer');        -- true
SELECT pg_input_is_valid('abc', 'integer');       -- false
\`\`\`

Two more details matter:

- **Ambiguous formats parse "successfully".** \`'11/03/2026'::date\` is accepted and interpreted according to the session's \`DateStyle\` (November 3 under the default MDY order) — whether the sender meant 3 November or 11 March. Enforce the format you expect (\`^\\d{4}-\\d{2}-\\d{2}$\`) *and* validity.
- **Use \`CASE\` to order checks.** SQL does not promise to evaluate \`a AND b\` left to right, so \`is_valid(x) AND x::int > 0\` can still attempt the cast. \`CASE WHEN ... THEN ... WHEN ...\` evaluates its conditions in order, so a later \`WHEN\` that casts only runs for rows that passed the earlier ones.

\`\`\`mermaid
flowchart LR
  raw[("raw_signups<br/>all text")] --> chk["checked view:<br/>one reason per row<br/>(first failing rule wins)"]
  chk -- "reason IS NULL" --> clean[("signups_clean<br/>typed + constrained")]
  chk -- "reason IS NOT NULL" --> q[("signups_quarantine<br/>raw_id + reason")]
\`\`\`
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'sql',
        id: 'p4-ex-sql-quarantine',
        title: 'Quarantine invalid sign-ups with a reason',
        difficulty: 'intermediate',
        tags: ['data-validation', 'dead-letter', 'sql-case', 'sql-window-functions'],
        datasets: [],
        setup: quarantineSetup,
        prompt: md`
\`raw_signups(raw_id, email, country, signup_date, age)\` holds 13 sign-ups exactly as a partner sent them — every column is \`text\`. The starter creates the two target tables. Route **every** raw row into exactly one of them.

**Rules, in priority order** (a row gets the reason of the *first* rule it breaks):

1. \`missing_email\` — email is NULL or blank.
2. \`invalid_email\` — the trimmed email does not match \`^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$\`.
3. \`invalid_date\` — \`signup_date\` is not \`YYYY-MM-DD\` or not a real date.
4. \`invalid_age\` — \`age\` is present but not an integer between 13 and 120 (a NULL age is allowed).
5. \`duplicate_email\` — among rows that pass rules 1–4, the email (trimmed, lower-case) was already used by a row with a smaller \`raw_id\`.

Clean rows go to \`signups_clean\` with the email **trimmed and lower-case**, the country **upper-case**, and \`signup_date\`/\`age\` cast to \`date\`/\`int\`. Failing rows go to \`signups_quarantine(raw_id, reason)\`.

End with \`SELECT raw_id, reason FROM signups_quarantine ORDER BY raw_id;\`.
`,
        starter: quarantineStarter,
        hints: [
          'Compute the reason once, in a `CREATE TEMP VIEW signups_checked AS ...`, and use it for both INSERTs. A `CASE` with one `WHEN` per rule gives the first failing reason, or NULL.',
          "Safe checks: `email !~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'`, `signup_date !~ '^\\d{4}-\\d{2}-\\d{2}$' OR NOT pg_input_is_valid(signup_date, 'date')`, `age IS NOT NULL AND NOT pg_input_is_valid(age, 'integer')`, then a separate `WHEN age::int NOT BETWEEN 13 AND 120`.",
          'For duplicates, number the rows that have no reason yet: `row_number() OVER (PARTITION BY lower(trim(email)) ORDER BY raw_id)`; a number above 1 means `duplicate_email`.',
          'Insert with `WHERE final_reason IS NULL` into `signups_clean` (casting `signup_date::date`, `age::int`) and `WHERE final_reason IS NOT NULL` into `signups_quarantine`.',
        ],
        solution: quarantineSolution,
        solutionExplanation: md`
The solution computes **one reason per row** in a single place (the temp view) and then routes on it. Because both INSERTs read the same definition, a row cannot land in both tables or in neither.

- The \`CASE\` encodes rule priority: its \`WHEN\`s are tried in order and the first true one wins. It also makes the casts safe — \`age::int\` is only reached for rows whose age passed \`pg_input_is_valid\`, and for a NULL age the comparison is NULL, so the row falls through as valid.
- \`'11/03/2026'\` would cast to a date, but the format check rejects it as ambiguous; \`'2026-02-30'\` matches the format but is not a real date.
- Duplicates are judged **only among otherwise valid rows**, after normalising the email; raw_id 9 (\`' Ana@Example.com '\`) loses to raw_id 1.
- The \`UNIQUE\` and \`NOT NULL\` constraints on \`signups_clean\` are a second line of defence: if the routing logic had a bug, the database would refuse the insert instead of accepting bad data.

The quarantine table plays the role of the DLQ. In production you would also store the batch id and load time, and a job would report the reasons per day.
`,
        checks: [
          {
            type: 'assert',
            name: 'Every raw row is in exactly one table',
            query: 'SELECT (SELECT count(*) FROM signups_clean) + (SELECT count(*) FROM signups_quarantine) = 13 AND NOT EXISTS (SELECT 1 FROM signups_clean c JOIN signups_quarantine q USING (raw_id))',
          },
          {
            type: 'resultMatches',
            name: 'Quarantined rows have the right reasons',
            expected: quarantineExpected,
            ordered: true,
          },
          {
            type: 'assert',
            name: 'Clean rows are normalised and typed',
            query: "SELECT string_agg(format('%s|%s|%s|%s|%s', raw_id, email, country, signup_date, coalesce(age::text, '-')), ';' ORDER BY raw_id) = '1|ana@example.com|PT|2026-11-01|34;10|gus@example.com|AR|2026-11-05|51;11|hana@example.com|JP|2026-11-06|-;13|jo@example.com|GB|2026-11-07|19' FROM signups_clean",
          },
        ],
      },
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-error-kind',
          prompt: 'Overnight, 35% of a partner\'s records fail with `missing_customer_id`. Yesterday it was 0.1%. What should the pipeline do?',
          options: [
            'Load the 65% valid records and dead-letter the rest, as usual',
            'Retry the batch with exponential backoff',
            'Stop the batch (circuit breaker), keep the dead letters, and alert — the source probably changed',
            'Fill the missing ids with -1 and load everything',
          ],
          answer: 2,
          explanation:
            'A sudden jump in one error is **systemic** — likely a renamed field or a producer bug. Loading 65% creates a misleading partial dataset; retrying cannot fix bad data; filling ids invents information. Stop, keep the evidence, alert.',
          tags: ['dead-letter', 'data-validation'],
        },
        {
          kind: 'fill',
          id: 'p4-q-dlq-term',
          prompt: 'Records that cannot be processed are stored, with their error reasons, in a ___ queue instead of being dropped.',
          answers: [['dead-letter', 'dead letter', 'deadletter', 'DLQ']],
          explanation:
            'A **dead-letter queue (DLQ)** keeps failed records with context so they can be inspected and replayed after the cause is fixed.',
          tags: ['dead-letter'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## How data teams use this at work

- **Contracts at the edge, tests in the warehouse.** Record checks run where data enters (an ingestion service, Kafka Connect with a DLQ topic, a Python loader). Inside the warehouse, dbt tests (\`not_null\`, \`unique\`, \`accepted_values\`, \`relationships\`) and tools like Soda or Great Expectations run the same checks on tables — Module 4 covers them.
- **Severity levels.** Not every failure blocks: teams tag checks as *error* (reject or stop) or *warn* (load, but report). A missing phone number is a warning; a missing order id is an error.
- **DLQ dashboards and ownership.** Dead letters per source per day are charted; a growing DLQ pages the owning team. A DLQ with 2 million unread records is just a slower way of deleting data.
- **Replays are routine.** Because dead letters keep the raw record, fixing a rule and replaying is a normal operation, often a single orchestrator task.
`,
    },
  ],
  commonMistakes: [
    'Silently dropping invalid records instead of storing them with a reason.',
    'Filling missing values with 0 or "unknown" and treating them as real data.',
    'Stopping a 10,000-record batch for one bad record — or loading a batch where a third of the records fail.',
    'Retrying permanent errors (bad data) as if they were transient.',
    'Casting text to dates or numbers in SQL without checking first, so one bad row aborts the load.',
    'Accepting ambiguous dates like 11/03/2026 because they parse.',
    'Forgetting that `True` passes `isinstance(x, int)` in Python.',
    'Building a DLQ nobody monitors.',
  ],
  troubleshooting: [
    {
      problem: 'json.decoder.JSONDecodeError: Expecting \',\' delimiter',
      fix: 'One line is truncated. Catch `json.JSONDecodeError` per line and dead-letter it with `invalid_json` instead of letting it crash the batch.',
    },
    {
      problem: 'ERROR: date/time field value out of range: "2026-02-30"',
      fix: 'A cast ran on an invalid value. Check with `pg_input_is_valid(value, \'date\')` inside a `CASE` before casting.',
    },
    {
      problem: 'ERROR: invalid input syntax for type integer: "abc"',
      fix: 'Your age cast is evaluated for invalid rows. Put the `pg_input_is_valid` test in an earlier `WHEN` of the same `CASE`, not in an `AND`.',
    },
    {
      problem: 'ERROR: duplicate key value violates unique constraint "signups_clean_email_key"',
      fix: 'Two clean rows have the same normalised email. Apply the `duplicate_email` rule with `row_number()` over the normalised email.',
    },
  ],
  references: [
    { title: 'json — JSON encoder and decoder', url: 'https://docs.python.org/3/library/json.html', publisher: 'Python Software Foundation' },
    { title: 'Built-in Exceptions', url: 'https://docs.python.org/3/library/exceptions.html', publisher: 'Python Software Foundation' },
    { title: 'System Information Functions — pg_input_is_valid', url: 'https://www.postgresql.org/docs/current/functions-info.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'Pattern Matching (POSIX regular expressions)', url: 'https://www.postgresql.org/docs/current/functions-matching.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'Conditional Expressions (CASE)', url: 'https://www.postgresql.org/docs/current/functions-conditional.html', publisher: 'PostgreSQL Global Development Group' },
    { title: 'Using dead-letter queues in Amazon SQS', url: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html', publisher: 'Amazon Web Services' },
    { title: 'Data tests', url: 'https://docs.getdbt.com/docs/build/data-tests', publisher: 'dbt Labs' },
  ],
};

export default lesson;
