import type { Lesson } from '../../types';
import { md } from './md';

const ordersJson = md`
{
  "customers": [
    {"customer_id": 1, "email": "ana@example.com"},
    {"customer_id": 2, "email": "bob@example.com"},
    {"customer_id": 3, "email": "cy@example.com"}
  ],
  "orders": [
    {"order_id": 1001, "customer_id": 1, "email": "ana@example.com", "amount": 25.5,  "status": "delivered"},
    {"order_id": 1002, "customer_id": 2, "email": null,              "amount": 40.0,  "status": "shipped"},
    {"order_id": 1003, "customer_id": 9, "email": "zed@example.com", "amount": 10.0,  "status": "delivered"},
    {"order_id": 1004, "customer_id": 3, "email": "cy@example.com",  "amount": -5.0,  "status": "placed"},
    {"order_id": 1004, "customer_id": 3, "email": "cy@example.com",  "amount": 12.0,  "status": "placed"},
    {"order_id": 1005, "customer_id": 1, "email": "ana@example.com", "amount": "n/a", "status": "refunded"},
    {"order_id": 1006, "customer_id": 2, "email": "",                "amount": 8.0,   "status": "delivered"}
  ]
}
`;

const qualityStarter = md`
import json

with open("data/orders.json") as f:
    data = json.load(f)

ALLOWED_STATUS = {"placed", "shipped", "delivered", "cancelled", "returned"}


def run_checks(orders, customers):
    """Return a dict: check name -> sorted list of order_ids that FAIL it."""
    report = {
        "missing_email": [],
        "duplicate_order_id": [],
        "invalid_amount": [],
        "invalid_status": [],
        "orphan_customer": [],
    }
    # TODO: fill in each list
    return report


def quality_score(report, total_ids):
    """Percentage (0-100, rounded to 1 decimal) of distinct order ids that failed NO check."""
    return 0.0


report = run_checks(data["orders"], data["customers"])
print(report)
print(quality_score(report, len({o["order_id"] for o in data["orders"]})))
`;

const qualitySolution = md`
import json

with open("data/orders.json") as f:
    data = json.load(f)

ALLOWED_STATUS = {"placed", "shipped", "delivered", "cancelled", "returned"}


def run_checks(orders, customers):
    """Return a dict: check name -> sorted list of order_ids that FAIL it."""
    known_customers = {c["customer_id"] for c in customers}
    counts = {}
    for o in orders:
        counts[o["order_id"]] = counts.get(o["order_id"], 0) + 1

    def bad_amount(a):
        return isinstance(a, bool) or not isinstance(a, (int, float)) or a < 0

    report = {
        "missing_email": sorted({o["order_id"] for o in orders
                                 if o.get("email") is None or str(o["email"]).strip() == ""}),
        "duplicate_order_id": sorted(oid for oid, n in counts.items() if n > 1),
        "invalid_amount": sorted({o["order_id"] for o in orders if bad_amount(o.get("amount"))}),
        "invalid_status": sorted({o["order_id"] for o in orders if o.get("status") not in ALLOWED_STATUS}),
        "orphan_customer": sorted({o["order_id"] for o in orders if o.get("customer_id") not in known_customers}),
    }
    return report


def quality_score(report, total_ids):
    """Percentage (0-100, rounded to 1 decimal) of distinct order ids that failed NO check."""
    failing = set()
    for ids in report.values():
        failing.update(ids)
    if total_ids == 0:
        return 100.0
    return round(100 * (total_ids - len(failing)) / total_ids, 1)


report = run_checks(data["orders"], data["customers"])
print(report)
print(quality_score(report, len({o["order_id"] for o in data["orders"]})))
`;

const contractFiles = md`
{
  "contract": {
    "name": "orders.v1",
    "owner": "checkout-team",
    "fields": {
      "order_id":  {"type": "int",    "required": true},
      "email":     {"type": "string", "required": true, "pattern": "@"},
      "amount":    {"type": "float",  "required": true, "min": 0},
      "status":    {"type": "string", "required": true, "enum": ["placed", "shipped", "delivered", "cancelled", "returned"]},
      "coupon":    {"type": "string", "required": false}
    },
    "allow_extra_fields": false
  },
  "batches": {
    "good":   [{"order_id": 1, "email": "a@x.com", "amount": 9.5, "status": "placed"},
               {"order_id": 2, "email": "b@x.com", "amount": 3,   "status": "shipped", "coupon": "SPRING"}],
    "broken": [{"order_id": "3", "email": "c@x.com", "amount": 5.0, "status": "placed"},
               {"order_id": 4, "email": "no-at-sign", "amount": -1.0, "status": "lost"},
               {"order_id": 5, "email": "e@x.com", "status": "placed", "channel": "app"}]
  }
}
`;

const contractStarter = md`
import json

with open("data/contract.json") as f:
    spec = json.load(f)

CONTRACT = spec["contract"]
BATCHES = spec["batches"]

PY_TYPES = {"int": int, "float": (int, float), "string": str}


def validate_record(record, contract):
    """Return a list of violation strings. Empty list = the record honours the contract.

    Violation formats (exactly):
      "missing:<field>"            required field absent or None
      "type:<field>"               wrong type (bool is never an int/float)
      "min:<field>"                number below the declared min
      "enum:<field>"               value not in the declared enum
      "pattern:<field>"            string does not contain the declared pattern substring
      "unexpected:<field>"         field not in the contract (only when allow_extra_fields is false)
    """
    violations = []
    # TODO
    return violations


def validate_batch(records, contract):
    """Return {"valid": [...records...], "rejected": [{"record": r, "violations": [...]}, ...]}"""
    return {"valid": [], "rejected": []}


print(validate_batch(BATCHES["good"], CONTRACT))
print(validate_batch(BATCHES["broken"], CONTRACT))
`;

const contractSolution = md`
import json

with open("data/contract.json") as f:
    spec = json.load(f)

CONTRACT = spec["contract"]
BATCHES = spec["batches"]

PY_TYPES = {"int": int, "float": (int, float), "string": str}


def validate_record(record, contract):
    violations = []
    fields = contract["fields"]
    for name, rule in fields.items():
        value = record.get(name)
        if value is None:
            if rule.get("required"):
                violations.append(f"missing:{name}")
            continue
        expected = PY_TYPES[rule["type"]]
        if isinstance(value, bool) or not isinstance(value, expected):
            violations.append(f"type:{name}")
            continue
        if "min" in rule and value < rule["min"]:
            violations.append(f"min:{name}")
        if "enum" in rule and value not in rule["enum"]:
            violations.append(f"enum:{name}")
        if "pattern" in rule and rule["pattern"] not in value:
            violations.append(f"pattern:{name}")
    if not contract.get("allow_extra_fields", True):
        for name in record:
            if name not in fields:
                violations.append(f"unexpected:{name}")
    return violations


def validate_batch(records, contract):
    result = {"valid": [], "rejected": []}
    for r in records:
        v = validate_record(r, contract)
        if v:
            result["rejected"].append({"record": r, "violations": v})
        else:
            result["valid"].append(r)
    return result


print(validate_batch(BATCHES["good"], CONTRACT))
print(validate_batch(BATCHES["broken"], CONTRACT))
`;

const lesson: Lesson = {
  id: 'p4-data-quality-and-contracts',
  title: 'Data quality: dimensions, tests and data contracts',
  summary:
    'Define what "good data" means, turn it into automated tests that run in every pipeline, and agree on data contracts with the teams that produce your data.',
  minutes: 80,
  objectives: [
    'Name the common data quality dimensions and give a testable rule for each',
    'Write quality checks in Python that return the failing rows, not just a pass/fail flag',
    'Decide where in the pipeline to place checks and what should block a load versus only warn',
    'Add freshness, volume and distribution monitoring that catches missing rows, and design alerts people act on',
    'Explain what a data contract is and who owns what',
    'Implement a contract validator that classifies records as valid or rejected with reasons',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## Why data quality is an engineering problem

A dashboard that shows wrong numbers is worse than no dashboard, because people **act** on it. And the errors are rarely dramatic: a column silently turns into NULL after a source release; a retried job loads yesterday twice; a currency field arrives in cents instead of euros. Nothing crashes. The pipeline is "green". The CEO's number is simply wrong, and you find out in a meeting.

Software engineers solved the same problem for code with **automated tests**. Data engineering applies the idea to data: encode your expectations as checks, run them on every load, and decide automatically what happens when one fails.

## The dimensions of data quality

"Good data" is vague until you split it into dimensions. Each has a concrete, testable rule:

| Dimension | Question | Example test (PineCart orders) |
|---|---|---|
| **Completeness** | Is required data present? | \`email\` is never NULL or blank |
| **Uniqueness** | Is each entity recorded once? | \`order_id\` appears exactly once |
| **Validity** | Does it respect format, type and range? | \`amount\` is a number ≥ 0; \`status\` in the allowed list |
| **Consistency / integrity** | Do related data agree? | every \`customer_id\` exists in \`customers\` (referential integrity); line totals add up to the order total |
| **Timeliness / freshness** | Is it recent enough? | the latest \`ingested_at\` is under 2 hours old |
| **Accuracy** | Does it match reality? | revenue reconciles with the finance ledger within 0.1% |

Accuracy is the hardest because it needs an independent source of truth. Teams usually start with the first four, add freshness for anything on a schedule, and add reconciliation for money.

> Watch out for **volume anomalies** too: a table that normally gains ~10,000 rows a day and gained 12 is broken even though every row is valid. Row-count and distribution checks catch what rule-based checks cannot.
`,
    },
    {
      type: 'text',
      md: md`
## Where and how to test

\`\`\`mermaid
flowchart LR
  S[Source] --> C1{{"Contract check<br/>at the boundary"}}
  C1 --> B[Bronze]
  B --> C2{{"Row count,<br/>freshness, schema"}}
  C2 --> SV[Silver]
  SV --> C3{{"Not null, unique,<br/>valid, referential"}}
  C3 --> G[Gold]
  G --> C4{{"Reconcile with<br/>finance, volume anomaly"}}
  C4 --> BI[Dashboards]
  C1 -. rejects .-> Q[(Quarantine)]
  C3 -. rejects .-> Q
\`\`\`

**Test early and at boundaries.** The cheapest place to catch a problem is where the data enters your control; the most expensive place is the CEO's dashboard.

**Severity matters.** Not every failure should stop the world:

- **Blocking (error):** a unique key has duplicates, a required column is entirely NULL, row count is 0. Stop the pipeline; do not publish bad data. (Downstream consumers prefer *stale* data to *wrong* data.)
- **Warning:** 0.2% of rows have an unrecognised status. Load the good rows, quarantine the rest, and notify the owner.
- **Row-level vs dataset-level:** "this row has a negative amount" can be quarantined; "50% of rows are missing email" means something upstream broke, and the whole batch should be held.

**A check that returns only True/False is nearly useless at 3 a.m.** Return *which rows* failed and *why*; an engineer can act on "order 1003 has customer 9 which does not exist" and cannot act on "referential integrity: FAIL".

Real tools implement exactly this: **dbt tests** (\`not_null\`, \`unique\`, \`accepted_values\`, \`relationships\`), **Great Expectations**, and **Soda** declare the checks in YAML or Python and report failing rows. The principles in this lesson are what those tools automate.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-dq-dimension-ri',
          prompt: 'Every `orders.customer_id` must exist in `customers`. Which data quality dimension is this?',
          options: ['Timeliness', 'Referential integrity (consistency)', 'Completeness only', 'Accuracy'],
          answer: 1,
          explanation:
            'A foreign key that points at a missing parent row is a *referential integrity* (consistency) failure. Completeness is about NULL/missing values; accuracy about agreement with reality.',
          tags: ['data-quality', 'referential-integrity'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-dq-stale-vs-wrong',
          prompt: 'When a blocking quality check fails, it is generally better to keep serving the previous (stale) data than to publish new data known to be wrong.',
          answer: true,
          explanation:
            'Stale data is visibly old (you can show "last updated" and alert), whereas wrong data is trusted and acted on. Blocking checks stop the publish step and keep the last good state.',
          tags: ['data-quality', 'pipeline-design'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p4-ex-dq-checks',
        title: 'Write data quality checks that return the failing rows',
        difficulty: 'intermediate',
        tags: ['data-quality', 'python-dicts', 'python-sets', 'validation'],
        files: { 'data/orders.json': ordersJson },
        prompt: md`
\`data/orders.json\` contains \`customers\` and \`orders\`. Complete \`run_checks(orders, customers)\` so it returns a dict mapping each check name to the **sorted list of \`order_id\`s that fail it** (each id once):

- \`missing_email\`: \`email\` is \`None\` or blank (empty/whitespace);
- \`duplicate_order_id\`: \`order_id\` appears more than once;
- \`invalid_amount\`: \`amount\` is not a number (bools and strings like \`"n/a"\` count as invalid) or is negative;
- \`invalid_status\`: \`status\` not in \`ALLOWED_STATUS\`;
- \`orphan_customer\`: \`customer_id\` not present in \`customers\`.

Then complete \`quality_score(report, total_ids)\`: the percentage of **distinct order ids** (\`total_ids\` of them) that failed **no** check, rounded to 1 decimal; an id that fails several checks counts once, and \`total_ids == 0\` gives \`100.0\`.
`,
        starter: qualityStarter,
        hints: [
          'Build `known_customers = {c["customer_id"] for c in customers}` once; membership tests on a set are O(1).',
          'For duplicates count ids with a dict (or `collections.Counter`) and keep those with count > 1.',
          '`isinstance(True, int)` is `True` in Python! Exclude bools explicitly before testing `isinstance(a, (int, float))`.',
          'Use sets of ids and `sorted(...)` at the end so each id appears once even if two rows share it. For the score: union all failing ids, then `round(100 * (total_ids - len(failing)) / total_ids, 1)`.',
        ],
        solution: qualitySolution,
        solutionExplanation: md`
Each check is a small, independent comprehension over the rows, and each returns **ids** instead of a boolean so an engineer can go straight to the bad records. Two Python subtleties matter: \`bool\` is a subclass of \`int\` (so \`True\` would pass a naive \`isinstance(..., int)\` test), and the string \`"n/a"\` must fail the numeric test rather than raise on comparison with \`< 0\`, which is why the type test runs first via short-circuit \`or\`.

\`quality_score\` takes the union of failing ids across checks — an order failing three checks still counts once — and divides by the batch size. Here orders 1002, 1003, 1004, 1005 and 1006 fail something and only 1001 is clean: 1 of 6 distinct ids passes, so the score is 16.7.
`,
        tests: [
          {
            name: 'each check lists the right order ids',
            code: md`
r = run_checks(data["orders"], data["customers"])
assert r["missing_email"] == [1002, 1006], f"missing_email wrong: {r['missing_email']} (None and blank '' both count)"
assert r["duplicate_order_id"] == [1004], f"duplicate_order_id wrong: {r['duplicate_order_id']}"
assert r["invalid_amount"] == [1004, 1005], f"invalid_amount wrong: {r['invalid_amount']} (negative AND non-numeric 'n/a')"
assert r["invalid_status"] == [1005], f"invalid_status wrong: {r['invalid_status']} ('refunded' is not allowed)"
assert r["orphan_customer"] == [1003], f"orphan_customer wrong: {r['orphan_customer']}"
`,
          },
          {
            name: 'ids are sorted and unique per check',
            code: md`
r = run_checks(data["orders"], data["customers"])
for k, v in r.items():
    assert v == sorted(set(v)), f"{k} must be a sorted list without repeated ids, got {v}"
`,
          },
          {
            name: 'bools are not valid amounts',
            code: md`
orders = [{"order_id": 1, "customer_id": 1, "email": "a@x", "amount": True, "status": "placed"}]
r = run_checks(orders, [{"customer_id": 1, "email": "a@x"}])
assert r["invalid_amount"] == [1], "True is an int in Python but must not count as a valid amount"
`,
          },
          {
            name: 'quality_score counts rows without any failure',
            code: md`
r = run_checks(data["orders"], data["customers"])
s = quality_score(r, 6)
assert s == 16.7, f"expected 16.7, got {s}"
assert quality_score({"a": [], "b": []}, 10) == 100.0, "no failures must give 100.0"
assert quality_score({"a": [1, 2], "b": [2, 3]}, 10) == 70.0, "an id failing two checks must count once"
`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## Data contracts: prevent the problem at the source

Tests find problems *after* they arrive. Most bad data, though, comes from **upstream changes nobody told you about**: the checkout team renames \`amount\` to \`total\`, changes cents to euros, or starts sending \`status = "lost"\`. You find out when your pipeline breaks — or worse, when it doesn't and the numbers shift.

A **data contract** is an explicit, versioned agreement between the team that **produces** a dataset and the teams that **consume** it. It states:

- **Schema:** field names, types, required/optional, allowed values and ranges.
- **Semantics:** what each field *means* (amount is in euros, tax included).
- **Quality expectations / SLAs:** freshness ("available by 06:00 UTC"), completeness, volume.
- **Ownership and contact:** who is on call for it.
- **Change policy:** how breaking changes are announced and versioned (\`orders.v1\` → \`orders.v2\`), and what counts as breaking (removing a field, narrowing a type, adding a *required* field without default).

The contract is usually a YAML/JSON file in a repository, checked in **continuous integration**: the producer's pull request fails if it breaks the contract, and the consumer pipeline validates incoming data at the boundary against the same file. You saw the compatibility rules for Avro in the formats lesson — schema registries enforce exactly this for streams.

\`\`\`mermaid
flowchart LR
  P[Producer team<br/>checkout service] -- owns --> K[("orders.v1<br/>contract")]
  K -- CI check on every PR --> P
  K -- validates at ingestion --> I[Ingestion job]
  I -->|valid| B[Bronze/Silver]
  I -->|violations| Q[(Quarantine<br/>+ alert to producer)]
\`\`\`

### Contract vs test: how they differ

| | Data contract | Data quality test |
|---|---|---|
| Who owns it | Shared; producer is accountable | The consuming data team |
| When it runs | Before data is accepted (and in producer CI) | After data is loaded, on every run |
| Typical content | Schema, semantics, SLAs | Business rules and anomaly checks |
| On failure | Reject / block the producer's change | Block, warn or quarantine |

They are complementary: contracts cover *structure and promises*; tests cover *business expectations* the contract cannot express.

> **Honest limits:** a contract file does nothing unless something *enforces* it, and it cannot guarantee that a value is *true* — only that it is well-formed. Start small: one contract for your most critical source, enforced in CI.
`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Make contract violations actionable',
      md: md`
A rejection message should name the **field**, the **rule** and the **offending record id**, and be routed to the producer team — not buried in your own logs. Stable machine-readable codes (\`type:amount\`, \`enum:status\`) let you count violations per rule on a dashboard.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p4-ex-contract-validator',
        title: 'Implement a data contract validator',
        difficulty: 'intermediate',
        tags: ['data-contracts', 'validation', 'python-dicts', 'dead-letter'],
        files: { 'data/contract.json': contractFiles },
        prompt: md`
\`data/contract.json\` holds the \`orders.v1\` contract and two sample batches. Implement:

- \`validate_record(record, contract)\` returning a list of violation codes (exact formats are in the docstring). For each field in the contract: a missing/\`None\` **required** field → \`missing:<field>\` (and stop checking that field); a present value of the wrong type → \`type:<field>\` (and stop checking that field; \`bool\` is never an int/float, and a string \`"3"\` is not an int); then \`min\`, \`enum\`, \`pattern\` (substring) checks. Fields in the record that are not in the contract give \`unexpected:<field>\` when \`allow_extra_fields\` is false.
- \`validate_batch(records, contract)\` returning \`{"valid": [records...], "rejected": [{"record": ..., "violations": [...]}, ...]}\` preserving the input order.

Violations for one record must appear in **contract field order**, with \`unexpected:\` codes last.
`,
        starter: contractStarter,
        hints: [
          'Loop over `contract["fields"].items()` (field name, rule) and use `record.get(name)` to read the value.',
          'Check `value is None` first: required → `missing:`; optional → skip. Only then check the type: `isinstance(value, bool) or not isinstance(value, PY_TYPES[rule["type"]])`.',
          'After the type check passes, test `"min" in rule`, `"enum" in rule`, `"pattern" in rule` independently — one value can break several rules.',
          '`unexpected:` codes: `for name in record: if name not in contract["fields"]` — only when `not contract.get("allow_extra_fields", True)`.',
        ],
        solution: contractSolution,
        solutionExplanation: md`
The validator is a table-driven loop: the *contract* is data, so adding a field or rule requires no code change — the property that lets the same file be shared by the producer's CI and the consumer's ingestion job.

Order of checks matters: \`None\` is handled before type, because \`None\` fails every type test and would otherwise produce a misleading \`type:\` code; the type check comes before \`min\`/\`enum\`/\`pattern\`, because comparing a string to a number would raise. Bool is excluded explicitly because Python treats \`True\` as \`1\`. \`validate_batch\` separates good and bad records without dropping any: rejected records keep their reasons, ready to be written to a quarantine table or dead-letter queue.
`,
        tests: [
          {
            name: 'good batch passes completely',
            code: md`
res = validate_batch(BATCHES["good"], CONTRACT)
assert len(res["valid"]) == 2 and res["rejected"] == [], f"good batch should be fully valid, got {res}"
`,
          },
          {
            name: 'broken batch is rejected with exact codes in order',
            code: md`
res = validate_batch(BATCHES["broken"], CONTRACT)
assert res["valid"] == [], f"nothing in the broken batch is valid, got {res['valid']}"
codes = [r["violations"] for r in res["rejected"]]
assert codes[0] == ["type:order_id"], f"record 3 (string id): {codes[0]}"
assert codes[1] == ["pattern:email", "min:amount", "enum:status"], f"record 4: {codes[1]}"
assert codes[2] == ["missing:amount", "unexpected:channel"], f"record 5: {codes[2]}"
`,
          },
          {
            name: 'rejected entries carry the original record, order preserved',
            code: md`
res = validate_batch(BATCHES["broken"], CONTRACT)
assert [r["record"]["email"] for r in res["rejected"]] == ["c@x.com", "no-at-sign", "e@x.com"], "input order must be preserved"
`,
          },
          {
            name: 'edge cases: bool is not a number, optional fields may be absent, extras allowed when permitted',
            code: md`
c = {"fields": {"n": {"type": "int", "required": True}, "o": {"type": "string", "required": False}}, "allow_extra_fields": True}
assert validate_record({"n": True}, c) == ["type:n"], "bool must not be accepted as int"
assert validate_record({"n": 1}, c) == [], "optional field may be missing"
assert validate_record({"n": 1, "zzz": 5}, c) == [], "extra fields allowed when allow_extra_fields is true"
assert validate_record({"n": None}, c) == ["missing:n"], "None counts as missing"
assert validate_record({"n": 1.5}, c) == ["type:n"], "float is not an int"
`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## Monitoring: the failures that no row-level test can see

A table can pass every not-null, unique and accepted-values test and still be badly wrong, because those tests only look at rows that **exist**. Three kinds of problem are about rows that are *missing* or *shifted*:

| Signal | Question it answers | Typical failure it catches |
|---|---|---|
| **Freshness** | Did the data arrive on time? | The scheduler skipped a run, a token expired, a file never landed |
| **Volume** | Is the amount of data plausible? | An API returned an empty page after a key rotation, a filter dropped half the rows |
| **Distribution** | Do the values look like they usually do? | A status that is normally 2% of rows is suddenly 40%, null rate on \`email\` jumps from 1% to 30% |

### Freshness

Compare *now* to the newest load time, against a threshold taken from the **business SLA** ("the dashboard must be no more than 26 hours old"), with some margin for retries:

\`\`\`sql
SELECT now() - max(loaded_at) > interval '26 hours' AS is_stale
FROM silver_orders;
\`\`\`

Test the *pipeline's* clock (\`loaded_at\`) for "did our job run?" and the *event* clock (\`max(ordered_at)\`) for "is the source still producing?". They fail for different reasons and have different owners.

### Volume

A fixed minimum row count breaks the first quiet weekend. Compare with the same weekday in previous weeks, because most businesses have a weekly rhythm:

\`\`\`sql
WITH daily AS (
  SELECT ordered_at::date AS d, count(*) AS n FROM silver_orders GROUP BY 1
),
baseline AS (
  SELECT avg(n) AS avg_n FROM daily
  WHERE extract(dow FROM d) = extract(dow FROM current_date)
    AND d < current_date AND d >= current_date - 28
)
SELECT t.n AS today, round(b.avg_n) AS typical_same_weekday,
       t.n < 0.8 * b.avg_n AS looks_too_low
FROM daily t, baseline b
WHERE t.d = current_date;
\`\`\`

If the last four Tuesdays averaged 10,200 orders, a Tuesday with 6,000 should alert while 9,100 should not. Pick the tolerance (here 20%) from the history of the metric, not from a guess; start simple, and move to learned baselines only when a static tolerance produces too many false alarms.

### A failure story (PineCart, hypothetical but typical)

The payments API key is rotated on Monday. The ingestion job gets a \`200 OK\` with an empty list and happily loads zero rows. Every row-level test passes (there are no bad rows), freshness passes (the job *did* run), and the revenue dashboard shows a flat line for two days until the finance team asks why. A volume check against the same weekday baseline would have paged someone within the hour, and a contract check that "an empty page for a non-empty date range is an error" would have stopped the load.

### Alerts people actually respond to

- Every check has an **owner** and a one-line **runbook** ("what to look at first").
- Route by severity: blocking failures page, warnings go to a channel or ticket queue, informational checks feed a dashboard.
- **A check that fires every week and is ignored is worse than no check**, because it trains the team to ignore the next one. Fix its threshold, fix the data, or delete it.
- Record check **results** over time in a table (check name, run id, failing rows, status). Trends such as "null rate creeping up for three weeks" are visible only if the results are kept.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-dq-volume-baseline',
          prompt: 'Why compare today\'s row count with the average of the SAME WEEKDAY in recent weeks rather than with a fixed minimum?',
          options: [
            'Because SQL cannot express a fixed minimum',
            'Because most businesses have a weekly rhythm, so a fixed number either fires every weekend or misses a real drop on a busy day',
            'Because weekdays are always larger than weekends',
            'Because fixed numbers are slower to evaluate',
          ],
          answer: 1,
          explanation:
            'A fixed floor low enough to survive Sunday is too low to catch a 40% drop on Tuesday, and one that suits Tuesday alerts every Sunday. Comparing like with like removes the seasonality.',
          tags: ['data-quality', 'monitoring', 'volume'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-dq-rows-pass-but-missing',
          prompt: 'If every row-level test (not null, unique, accepted values) passes, you can conclude that no data is missing from the table.',
          answer: false,
          explanation:
            'Row-level tests only inspect rows that exist. An empty page, a skipped run or an over-eager filter produces fewer rows, all of them valid. Volume and freshness checks exist to catch exactly that.',
          tags: ['data-quality', 'completeness', 'monitoring'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-dq-alert-fatigue',
          prompt: 'A quality check fails about once a week with a message nobody acts on, and the team has started to ignore the alert channel. What is the best response?',
          options: [
            'Mute the channel',
            'Fix the cause or the threshold of that check, or delete it, so every remaining alert is actionable',
            'Add more checks of the same kind',
            'Make the check blocking so people notice',
          ],
          answer: 1,
          explanation:
            'Alerts that are routinely ignored teach people to ignore the one that matters. Either the check is wrong (adjust it), the data is wrong (fix it), or the check is not valuable (remove it).',
          tags: ['data-quality', 'alerting'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Real-world application

A typical setup at an e-commerce company: the checkout team keeps \`contracts/orders.v1.yaml\` in the repository that defines the event. A CI job compares every pull request's schema against the last released contract and blocks breaking changes. The data platform ingests the events, validates every batch at the boundary (as you just did), quarantines violations and sends a Slack alert to the producer's channel. Downstream, dbt tests run on silver and gold, and a monitoring job tracks freshness and row-count anomalies. When something fails, the **on-call data engineer** looks at the quarantine and the test output — and, thanks to row-level failures, usually fixes or escalates within minutes rather than hours.

Culturally, the hard part is not code: it is persuading producers that data they emit is a **product with consumers**. Start by agreeing on one critical dataset, measure incidents before and after, and expand from there.
`,
    },
  ],
  commonMistakes: [
    'Writing checks that only return pass/fail without the failing rows.',
    'Treating every failure as blocking (alert fatigue) or every failure as a warning (nobody reads them).',
    'Testing only the final tables; by then the damage has propagated and root-cause analysis is harder.',
    'Forgetting that `bool` is an `int` in Python and `NULL <> value` is unknown in SQL when writing validators.',
    'Validating freshness against the pipeline run time instead of the data\'s own event time.',
    'Writing a data contract nobody enforces automatically.',
  ],
  troubleshooting: [
    {
      problem: 'A check passes in the notebook but a failing record still reaches the dashboard.',
      fix: 'The check ran on a different layer or snapshot than the one the dashboard reads. Run the same test on the published table and make the publish step depend on it.',
    },
    {
      problem: 'Too many alerts, so the team ignores them.',
      fix: 'Classify checks as blocking vs warning, tune thresholds on historical data, and alert on a rate (for example more than 1% of rows rejected) instead of a single bad row.',
    },
    {
      problem: 'TypeError: \'<\' not supported between instances of \'str\' and \'int\'.',
      fix: 'You compared a value before validating its type. Check the type first and short-circuit.',
    },
  ],
  references: [
    { title: 'dbt: Data tests', url: 'https://docs.getdbt.com/docs/build/data-tests', publisher: 'dbt Labs' },
    { title: 'Great Expectations documentation', url: 'https://docs.greatexpectations.io/docs/home/', publisher: 'GX' },
    { title: 'Soda documentation', url: 'https://docs.soda.io/', publisher: 'Soda' },
    { title: 'Python: json — JSON encoder and decoder', url: 'https://docs.python.org/3/library/json.html', publisher: 'Python Software Foundation' },
    { title: 'Open Data Contract Standard', url: 'https://bitol-io.github.io/open-data-contract-standard/latest/', publisher: 'Bitol (Linux Foundation)' },
  ],
};

export default lesson;
