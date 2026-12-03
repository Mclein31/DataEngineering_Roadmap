import type { Module } from '../../types';
import { md } from './md';

/* ------------------------------------------------------------------ */
/* Module 4 — Data Quality & Observability                             */
/* ------------------------------------------------------------------ */

export const m4Quality: Module = {
  id: 'p7-m4-quality-observability',
  title: 'Data Quality & Observability',
  summary:
    'Make pipelines trustworthy: quality dimensions, validation gates, data contracts, freshness/volume/schema monitors, lineage, structured logging and alerting.',
  objectives: [
    'Name the common data-quality dimensions and turn each into an executable check.',
    'Build a validator with severity levels that gates a pipeline with pass / warn / fail.',
    'Write and enforce a data contract and tell breaking changes from safe ones.',
    'Instrument a pipeline with structured JSON logs, volume/freshness monitors and sensible alerts.',
  ],
  lessons: [
    /* ================================================================ */
    /* L1 — Quality dimensions, validation gates, contracts             */
    /* ================================================================ */
    {
      id: 'p7-m4-l1-quality-gates-contracts',
      title: 'Quality Dimensions, Validation Gates and Data Contracts',
      summary:
        'Define what "good data" means, test it inside the pipeline, and agree on a contract with the team that produces the data.',
      minutes: 60,
      tier: 'browser',
      objectives: [
        'List the six classic quality dimensions with a concrete ShopFlow example of each.',
        'Explain where to put checks (source, staging, marts) and why a failing check should stop the run.',
        'Distinguish warn from fail severity and implement a gate.',
        'Write a data contract and detect breaking vs non-breaking changes.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why this matters: the dashboard that was wrong for three weeks

ShopFlow is our running e-commerce company. One Monday the CFO notices that "revenue per order" dropped 18%. The data team spends two days digging and finds that the \`orders\` export started sending \`amount\` in **cents** instead of dollars for one payment provider. No job failed. No alert fired. The pipeline was *technically healthy* and the data was *quietly wrong*.

This is the central problem of data engineering in production: **code can succeed while data is broken**. A web server crashing is loud; a column silently changing meaning is not. Data quality work turns "I hope it's fine" into executable statements that fail loudly.

## The six dimensions of data quality

Quality is not one thing. Name the dimension and you can write the check:

| Dimension | Question | ShopFlow example | Typical check |
|---|---|---|---|
| **Completeness** | Is anything missing? | \`customer_id\` is NULL on 4% of orders | \`not_null\`, row-count vs expected |
| **Uniqueness** | Is anything duplicated? | Same \`order_id\` loaded twice | \`unique\` on the key |
| **Validity** | Does it follow the rules? | \`status\` = 'shiped' (typo), negative \`amount\` | accepted values, ranges, regex |
| **Consistency** | Do systems agree? | Orders total ≠ sum of order lines | cross-table reconciliation |
| **Timeliness** | Is it fresh enough? | Yesterday's orders still absent at 9 am | freshness: \`max(loaded_at)\` age |
| **Accuracy** | Does it match reality? | Revenue ≠ finance ledger | compare with a trusted source |

Accuracy is the hardest: you can only test it against *another* source you trust. The first five can be checked from the data alone, which is why most automated tests live there.

## Where to put checks

\`\`\`mermaid
flowchart LR
  SRC[(Source systems)] --> RAW[Raw / bronze]
  RAW -->|"gate 1: schema, freshness, row count"| STG[Staging / silver]
  STG -->|"gate 2: keys, not_null, valid values"| MART[Marts / gold]
  MART -->|"gate 3: reconciliation, business rules"| BI[Dashboards]
  RAW -. "fail" .-> STOP([Stop the run + alert])
  STG -. "fail" .-> STOP
\`\`\`

- **At the edge (raw):** cheap structural checks — did the file arrive, is the schema the one we expect, is the row count plausible? Catching problems here costs nothing downstream.
- **After cleaning (staging):** key and validity checks — unique IDs, no NULL foreign keys, status in the allowed set.
- **Before publishing (marts):** business reconciliation — totals add up to finance's numbers.

> **Write-Audit-Publish:** load into a staging area, *audit* it with checks, and only then *publish* (swap/merge) into the table consumers read. A failed audit leaves the old, good data in place. It is the same idea as a CI pipeline gating a merge.

## Severity: not every failure should stop the world

A check that fails on 0.01% of rows might deserve attention but not a 3 a.m. page. Most tools (dbt, Great Expectations, Soda) let you attach a **severity**:

- **error / fail** — block the pipeline; downstream tables are not updated.
- **warn** — log and notify, continue.

A **gate** summarises all results: any failure → \`fail\`; otherwise any warning → \`warn\`; otherwise \`pass\`. The orchestrator uses the gate to decide whether to continue. You will implement one in a moment.

## The tool landscape

- **dbt tests** (\`unique\`, \`not_null\`, \`accepted_values\`, \`relationships\`, plus singular SQL tests) — best when your transformations are already in dbt (Module 3).
- **Great Expectations (GX)** — Python library: define "expectations" against pandas/Spark/SQL data, produce HTML validation reports.
- **Soda Core** — YAML-based checks (\`row_count > 0\`, \`missing_count(customer_id) = 0\`, \`freshness(loaded_at) < 1d\`) run against a warehouse.
- **Hand-rolled Python/SQL** — fine for small pipelines and the best way to *understand* what these tools do. That is what the exercises below do.

All of them reduce to the same thing: **a predicate over data, a severity, and a decision**.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m4-l1-q1',
              prompt:
                'A nightly job loads 2,000 orders. 40 of them have an \`order_id\` that already exists in the table. Which quality dimension is violated?',
              options: ['Completeness', 'Uniqueness', 'Timeliness', 'Accuracy'],
              answer: 1,
              explanation:
                'Duplicate keys are a **uniqueness** violation. Completeness is about missing values, timeliness about freshness, accuracy about matching the real world.',
              tags: ['data-quality-dimensions'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m4-l1-q2',
              prompt: 'If an Airflow task exits with status "success", you can assume the data it produced is correct.',
              answer: false,
              explanation:
                'Success only means the *code* did not raise. Data can be wrong (units changed, rows dropped) with no exception. That is why explicit data checks exist.',
              tags: ['data-quality-testing'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-quality-gate',
            title: 'Build a rule validator with a pass / warn / fail gate',
            difficulty: 'intermediate',
            tags: ['data-quality-gate', 'python-dicts', 'data-quality-dimensions'],
            prompt: md`
Implement \`run_checks(rows, rules)\`. \`rows\` is a list of dicts (one per record); \`rules\` is a list of rule dicts:

\`\`\`python
{"name": "...", "column": "...", "check": "not_null" | "unique" | "range" | "in_set",
 "severity": "warn" | "error"   # optional, default "error"
 "min": 0, "max": 100            # for range
 "values": ["a", "b"]}           # for in_set
\`\`\`

For each rule count the **failed rows**:

- \`not_null\`: value is \`None\` or \`""\`.
- \`unique\`: *extra* occurrences — each non-null value counts once as its first appearance; every later repeat is a failure. NULLs are ignored.
- \`range\`: non-null value smaller than \`min\` or larger than \`max\`.
- \`in_set\`: non-null value not in \`values\`.

A rule's \`status\` is \`"pass"\` when it failed 0 rows, otherwise \`"warn"\` (severity warn) or \`"fail"\` (severity error). An unknown check name must raise \`ValueError\`.

Return \`{"results": [{"name": ..., "failed": int, "status": ...}, ...], "gate": ...}\` where the gate is \`"fail"\` if any rule failed, else \`"warn"\` if any warned, else \`"pass"\`. Results keep the order of \`rules\`.
`,
            starter: md`
def run_checks(rows, rules):
    results = []
    for rule in rules:
        # TODO: count failed rows for this rule and decide its status
        pass
    # TODO: compute the gate from the statuses
    return {"results": results, "gate": "pass"}


rows = [
    {"order_id": 1, "status": "paid", "amount": 20.0},
    {"order_id": 2, "status": "shiped", "amount": -5.0},
    {"order_id": 2, "status": "paid", "amount": None},
]
print(run_checks(rows, [{"name": "id unique", "column": "order_id", "check": "unique"}]))
`,
            solution: md`
def run_checks(rows, rules):
    results = []
    for rule in rules:
        col = rule["column"]
        vals = [row.get(col) for row in rows]
        check = rule["check"]
        if check == "not_null":
            failed = sum(1 for v in vals if v is None or v == "")
        elif check == "unique":
            seen = set()
            failed = 0
            for v in vals:
                if v is None:
                    continue
                if v in seen:
                    failed += 1
                else:
                    seen.add(v)
        elif check == "range":
            failed = sum(1 for v in vals if v is not None and (v < rule["min"] or v > rule["max"]))
        elif check == "in_set":
            failed = sum(1 for v in vals if v is not None and v not in rule["values"])
        else:
            raise ValueError(f"unknown check: {check}")
        if failed == 0:
            status = "pass"
        elif rule.get("severity", "error") == "warn":
            status = "warn"
        else:
            status = "fail"
        results.append({"name": rule["name"], "failed": failed, "status": status})
    statuses = {r["status"] for r in results}
    gate = "fail" if "fail" in statuses else "warn" if "warn" in statuses else "pass"
    return {"results": results, "gate": gate}
`,
            tests: [
              {
                name: 'each check counts failed rows',
                code: md`
rows = [
    {"order_id": 1, "status": "paid", "amount": 20.0},
    {"order_id": 2, "status": "shiped", "amount": -5.0},
    {"order_id": 2, "status": "paid", "amount": None},
    {"order_id": None, "status": "paid", "amount": 500.0},
    {"order_id": None, "status": "", "amount": 10.0},
]
rules = [
    {"name": "id not null", "column": "order_id", "check": "not_null"},
    {"name": "id unique", "column": "order_id", "check": "unique"},
    {"name": "amount range", "column": "amount", "check": "range", "min": 0, "max": 100},
    {"name": "status valid", "column": "status", "check": "in_set", "values": ["paid", "refunded"]},
]
out = run_checks(rows, rules)
got = {r["name"]: r["failed"] for r in out["results"]}
assert got == {"id not null": 2, "id unique": 1, "amount range": 2, "status valid": 2}, f"failed counts wrong: {got}"
`,
              },
              {
                name: 'severity decides warn vs fail and the gate',
                code: md`
rows = [{"x": 1}, {"x": 1}, {"x": 99}]
warn_only = run_checks(rows, [
    {"name": "u", "column": "x", "check": "unique", "severity": "warn"},
    {"name": "r", "column": "x", "check": "range", "min": 0, "max": 100},
])
assert [r["status"] for r in warn_only["results"]] == ["warn", "pass"], warn_only
assert warn_only["gate"] == "warn", f"gate should be warn, got {warn_only['gate']}"
mixed = run_checks(rows, [
    {"name": "u", "column": "x", "check": "unique", "severity": "warn"},
    {"name": "r", "column": "x", "check": "range", "min": 0, "max": 10, "severity": "error"},
])
assert mixed["results"][1]["status"] == "fail" and mixed["gate"] == "fail", mixed
clean = run_checks(rows, [{"name": "n", "column": "x", "check": "not_null"}])
assert clean["gate"] == "pass" and clean["results"][0]["failed"] == 0, clean
`,
              },
              {
                name: 'unknown check raises ValueError',
                code: md`
try:
    run_checks([{"a": 1}], [{"name": "?", "column": "a", "check": "magic"}])
except ValueError:
    pass
else:
    raise AssertionError("an unknown check name must raise ValueError")
`,
              },
            ],
            hints: [
              'Build the list of values for the column first: \`vals = [row.get(col) for row in rows]\`. Then branch on \`rule["check"]\`.',
              'For \`unique\`, keep a \`seen\` set. If a non-null value is already in \`seen\` it is a failure; otherwise add it.',
              'Use \`rule.get("severity", "error")\` so the default is error. status = pass if failed == 0, else warn/fail by severity.',
              'The gate is "fail" if any status is "fail", else "warn" if any is "warn", else "pass". Do not forget the \`raise ValueError\` in the final else branch.',
            ],
            solutionExplanation: md`
Every check is a **predicate over a column** that yields a count. Keeping the count (not just true/false) lets you report *how bad* it is and set thresholds later (for example "fail only if more than 1% of rows are NULL"). The gate is just an aggregation of statuses with a precedence order, exactly what dbt does when it runs warn-severity and error-severity tests together. Raising on unknown check names matters: a typo in a rule that silently does nothing is the worst kind of quality bug — the check you think protects you does not exist.
`,
          },
        },
        {
          type: 'text',
          md: md`
## Data contracts: agree before the data moves

Checks run on the *consumer* side catch problems after they happen. A **data contract** moves the conversation earlier: the team that **produces** the data (say, the backend team owning the \`orders\` service) and the team that **consumes** it (data engineering) agree in writing on:

- **Schema** — field names, types, which are required.
- **Semantics** — what \`amount\` means (dollars, tax included?).
- **Quality / SLA** — freshness, volume, allowed values.
- **Ownership & change process** — who to ask, how much notice before a breaking change.

A contract is usually a small YAML/JSON file in git, validated automatically on both sides (producer CI refuses a change that breaks it; consumer pipeline refuses data that violates it).

\`\`\`json
{
  "dataset": "orders",
  "owner": "orders-team@shopflow.example",
  "fields": {
    "order_id":    {"type": "int",   "required": true},
    "customer_id": {"type": "int",   "required": true},
    "amount":      {"type": "float", "required": true},
    "coupon_code": {"type": "str",   "required": false}
  }
}
\`\`\`

### Breaking vs non-breaking changes

| Change | Breaking? | Why |
|---|---|---|
| Add an **optional** field | No | Old consumers ignore it |
| Add a **required** field | **Yes** | Old producers/records lack it |
| Remove a field | **Yes** | Consumers select it |
| Change a field's type | **Yes** | \`int\` → \`str\` breaks arithmetic |
| Optional → required | **Yes** | Existing records may be missing it |
| Required → optional | No for consumers who handle NULL, but announce it |

Breaking changes need a **version bump** and a migration window (both versions delivered for a while).

> **Common mistake:** treating \`bool\` as a number. In Python, \`True\` is an \`int\`. A contract checker that says "True is a valid int" lets a flag slip into a count column. Check \`type(v) is int\` or exclude bool explicitly.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m4-l1-q3',
              prompt: 'Which schema change is **non-breaking** for existing consumers?',
              options: [
                'Renaming \`amount\` to \`total\`',
                'Adding a new optional \`gift_message\` field',
                'Changing \`order_id\` from int to string',
                'Making the optional \`coupon_code\` required',
              ],
              answer: 1,
              explanation:
                'Adding an optional field cannot break code that does not know about it. A rename is a remove + add, a type change breaks arithmetic/joins, and optional→required invalidates existing records.',
              tags: ['data-contracts'],
            },
            {
              kind: 'fill',
              id: 'p7-m4-l1-q4',
              prompt: 'The pattern "load to staging, run checks, then swap into the live table" is called Write-___-Publish.',
              answers: [['audit']],
              explanation: 'Write-Audit-Publish keeps bad data away from consumers because publishing only happens after the audit passes.',
              tags: ['data-quality-gate'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-data-contract',
            title: 'Enforce a data contract and detect breaking changes',
            difficulty: 'intermediate',
            tags: ['data-contracts', 'python-typing', 'python-dicts'],
            prompt: md`
Write two functions.

**1. \`check_contract(contract, records)\`** — \`contract\` is \`{"fields": {name: {"type": "int"|"str"|"float"|"bool", "required": bool}}}\`. Return a list of violation strings, ordered by record index, then by field order in the contract, then unexpected fields alphabetically:

- required field absent or \`None\` → \`"row {i}: {field}: missing"\`
- present (not None) but wrong type → \`"row {i}: {field}: expected {type}, got {actual}"\` where \`actual\` is \`type(value).__name__\`
- a key not in the contract → \`"row {i}: {field}: unexpected field"\`

Type rules: an \`int\` field accepts ints but **not** bools; a \`float\` field accepts floats **and ints** (but not bools); \`str\` and \`bool\` are exact. Optional fields that are absent or None are fine.

**2. \`breaking_changes(old, new)\`** — compare two contracts and return a **sorted** list of strings:

- \`"removed:{f}"\` field in old but not in new
- \`"type_changed:{f}"\` in both but with a different type
- \`"now_required:{f}"\` in both, optional → required
- \`"added_required:{f}"\` only in new and required

Added optional fields and required → optional are not reported.
`,
            starter: md`
TYPES = {"int": int, "str": str, "float": float, "bool": bool}


def check_contract(contract, records):
    violations = []
    # TODO
    return violations


def breaking_changes(old, new):
    # TODO
    return []
`,
            solution: md`
def _type_ok(expected, value):
    if expected == "int":
        return type(value) is int
    if expected == "float":
        return type(value) in (int, float)
    if expected == "str":
        return type(value) is str
    if expected == "bool":
        return type(value) is bool
    raise ValueError(f"unknown type {expected}")


def check_contract(contract, records):
    fields = contract["fields"]
    violations = []
    for i, rec in enumerate(records):
        for name, spec in fields.items():
            value = rec.get(name)
            if value is None:
                if spec.get("required"):
                    violations.append(f"row {i}: {name}: missing")
                continue
            if not _type_ok(spec["type"], value):
                violations.append(f"row {i}: {name}: expected {spec['type']}, got {type(value).__name__}")
        for extra in sorted(k for k in rec if k not in fields):
            violations.append(f"row {i}: {extra}: unexpected field")
    return violations


def breaking_changes(old, new):
    o, n = old["fields"], new["fields"]
    out = []
    for f, spec in o.items():
        if f not in n:
            out.append(f"removed:{f}")
        else:
            if n[f]["type"] != spec["type"]:
                out.append(f"type_changed:{f}")
            if not spec.get("required") and n[f].get("required"):
                out.append(f"now_required:{f}")
    for f, spec in n.items():
        if f not in o and spec.get("required"):
            out.append(f"added_required:{f}")
    return sorted(out)
`,
            tests: [
              {
                name: 'check_contract finds missing, wrong type and unexpected fields',
                code: md`
contract = {"fields": {
    "order_id": {"type": "int", "required": True},
    "amount": {"type": "float", "required": True},
    "coupon": {"type": "str", "required": False},
}}
records = [
    {"order_id": 1, "amount": 19.5, "coupon": None},
    {"order_id": "2", "amount": 10},
    {"amount": 5.0, "zeta": 1, "alpha": 2},
]
got = check_contract(contract, records)
want = [
    "row 1: order_id: expected int, got str",
    "row 2: order_id: missing",
    "row 2: alpha: unexpected field",
    "row 2: zeta: unexpected field",
]
assert got == want, f"got {got}\nwant {want}"
`,
              },
              {
                name: 'bool is not an int, int is a valid float',
                code: md`
contract = {"fields": {"n": {"type": "int", "required": True}, "x": {"type": "float", "required": True}}}
assert check_contract(contract, [{"n": 3, "x": 2}]) == [], "int is acceptable for a float field"
got = check_contract(contract, [{"n": True, "x": 1.0}])
assert got == ["row 0: n: expected int, got bool"], f"bool must not pass as int: {got}"
`,
              },
              {
                name: 'breaking_changes classification',
                code: md`
old = {"fields": {
    "a": {"type": "int", "required": True},
    "b": {"type": "str", "required": False},
    "c": {"type": "float", "required": True},
    "d": {"type": "str", "required": False},
}}
new = {"fields": {
    "a": {"type": "str", "required": True},
    "b": {"type": "str", "required": True},
    "d": {"type": "str", "required": False},
    "e": {"type": "int", "required": True},
    "f": {"type": "int", "required": False},
}}
got = breaking_changes(old, new)
want = ["added_required:e", "now_required:b", "removed:c", "type_changed:a"]
assert got == want, f"got {got}, want {want}"
assert breaking_changes(old, old) == [], "identical contracts have no breaking changes"
`,
              },
            ],
            hints: [
              'Iterate records with \`enumerate\`. For each contract field use \`rec.get(name)\`; \`None\` means absent or null.',
              'Use \`type(value) is int\` (not \`isinstance\`) so that \`True\` is rejected for int fields. For float accept \`type(value) in (int, float)\`.',
              'Unexpected fields: \`sorted(k for k in rec if k not in fields)\` after the contract fields of the same row.',
              'For breaking_changes make three passes: fields in old (removed / type_changed / now_required), then fields only in new that are required. Return \`sorted(out)\`.',
            ],
            solutionExplanation: md`
Notice the careful ordering and the exact-type check. In real projects the same ideas appear in JSON Schema, Avro/Protobuf compatibility rules (Schema Registry refuses incompatible versions), and tools like Soda contracts or dbt model contracts (\`contract: {enforced: true}\`). Running \`breaking_changes\` in the *producer's* CI is what makes a contract more than documentation: the pull request that removes a field fails before it can reach production.
`,
          },
        },
      ],
      commonMistakes: [
        'Only testing at the end (marts). Problems found there are expensive to trace back; test at the edge too.',
        'Making every check a hard failure, then disabling the noisy ones. Use severities and thresholds so the gate stays trustworthy.',
        'Writing checks that never run in CI or in the orchestrator, so nobody sees them fail.',
        'Treating a data contract as a wiki page instead of a machine-validated file.',
        'Forgetting that NULL is not equal to anything: \`WHERE x NOT IN (...)\` and Python comparisons need explicit NULL handling.',
      ],
      troubleshooting: [
        {
          problem: 'A \`unique\` check passes but you know there are duplicates.',
          fix: 'Duplicates may differ in whitespace/case (\`"A-1"\` vs \`"a-1 "\`). Normalise (trim/lower) in staging, then test uniqueness on the cleaned key.',
        },
        {
          problem: 'The gate is always "warn" and people ignore it.',
          fix: 'Alert fatigue. Fix or delete noisy rules, or raise their threshold. A warn that is always on carries no information.',
        },
      ],
      references: [
        { title: 'dbt — Data tests', url: 'https://docs.getdbt.com/docs/build/data-tests', publisher: 'dbt Labs' },
        { title: 'dbt — Model contracts', url: 'https://docs.getdbt.com/docs/mesh/govern/model-contracts', publisher: 'dbt Labs' },
        { title: 'Great Expectations documentation', url: 'https://docs.greatexpectations.io/docs/home/', publisher: 'GX' },
        { title: 'Soda documentation', url: 'https://docs.soda.io/', publisher: 'Soda' },
      ],
    },

    /* ================================================================ */
    /* L2 — Observability: monitors, lineage, logs, alerts              */
    /* ================================================================ */
    {
      id: 'p7-m4-l2-observability-logging-alerting',
      title: 'Observability: Monitors, Lineage, Structured Logs and Alerts',
      summary:
        'See inside running pipelines: volume/freshness/schema monitors, OpenLineage, JSON logging, error handling and alerting that people trust.',
      minutes: 60,
      tier: 'browser',
      objectives: [
        'Explain the difference between monitoring (known failures) and observability (asking new questions).',
        'Implement a structured JSON logger with bound context and levels.',
        'Write a SQL volume monitor that flags anomalies against a rolling baseline.',
        'Design alerts around SLAs without causing alert fatigue.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Monitoring vs observability

**Monitoring** watches for failures you anticipated: "page me if the \`orders\` DAG fails". **Observability** is the ability to answer questions you did *not* anticipate from the signals the system emits: "Why were 3,000 fewer rows loaded on Thursday, and which upstream table caused it?" Data observability platforms (Monte Carlo, Soda, Elementary for dbt) formalise five pillars:

1. **Freshness** — when was this table last updated?
2. **Volume** — did the expected number of rows arrive?
3. **Schema** — did columns appear, vanish or change type?
4. **Distribution** — did values shift (mean, NULL rate, cardinality)?
5. **Lineage** — which upstream sources and downstream consumers are affected?

You can build the first three with plain SQL and a scheduler. A **monitor** is just a query that compares today to a baseline.

\`\`\`mermaid
flowchart TD
  P[Pipeline run] -->|writes| T[(Tables)]
  P -->|emits| L[Structured logs]
  P -->|emits| E[Lineage events]
  T --> M[Monitors: freshness, volume, schema]
  L --> S[(Log store)]
  M --> A{Anomaly?}
  A -- yes --> N[Alert: Slack / PagerDuty]
  A -- no --> OK[Record metric]
  E --> G[Lineage graph - Marquez]
\`\`\`

## Volume and freshness monitors

A fixed threshold ("at least 1,000 rows") breaks as the business grows. A **rolling baseline** adapts: compare today's row count to the average of the previous N days. A common rule: flag *low* when below 50% of baseline and *high* when above 200%. SQL window functions make it a single query: \`avg(row_count) OVER (PARTITION BY table_name ORDER BY load_date ROWS BETWEEN 3 PRECEDING AND 1 PRECEDING)\` is "the average of the 3 previous loads, excluding today".

**Freshness** is \`now() - max(loaded_at)\` compared to an SLA, for example "the orders table must be younger than 6 hours on weekdays".

**Schema monitors** compare \`information_schema.columns\` snapshots day over day — the same set arithmetic as the contract checker from the last lesson.

## Lineage and OpenLineage

**Lineage** records which datasets a job read and wrote. When \`stg_payments\` is wrong you can list every downstream mart and dashboard in seconds; when a dashboard looks odd you can trace it to its sources. **OpenLineage** is an open standard: orchestrators and engines (Airflow, Spark, dbt) emit JSON *run events* (\`START\`, \`COMPLETE\`, \`FAIL\`) containing the job and its input/output datasets; **Marquez** is the reference server that stores and draws the graph. dbt gives you a lighter version for free: \`dbt docs generate\` builds a lineage graph from \`ref()\` and \`source()\`.

## Structured logging

\`print("loaded 5000 rows")\` is readable by a human and nobody else. A **structured log** is one JSON object per line:

\`\`\`json
{"ts": "2026-12-03T02:00:04Z", "level": "info", "event": "load_finished", "pipeline": "orders", "run_id": "r-17", "rows": 5000, "seconds": 3.2}
\`\`\`

Now a log platform (Loki, CloudWatch, Datadog, or just \`jq\`) can filter \`level=error\`, group by \`pipeline\`, and chart \`rows\` over time. Key habits:

- Log **events with fields**, not prose with numbers glued in.
- Bind **context** once (\`pipeline\`, \`run_id\`) so every line carries it — this is what lets you pull all logs of a failed run.
- Use levels honestly: \`debug\` (noisy detail), \`info\` (milestones), \`warning\` (recoverable/unexpected), \`error\` (the step failed).
- Never log secrets or personal data (emails, card numbers).
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m4-l2-q1',
              prompt: 'Why compare today\'s row count against a rolling average rather than a fixed minimum?',
              options: [
                'Fixed minimums are not possible in SQL',
                'A rolling baseline adapts as volume grows, seasons change, and weekdays differ',
                'Rolling averages are faster to compute',
                'Fixed minimums only work for views',
              ],
              answer: 1,
              explanation:
                'A fixed number is wrong as soon as the business grows or has seasonal peaks. A baseline derived from recent history moves with the data. Speed is not the reason, and both are possible in SQL.',
              tags: ['data-observability', 'sql-window-functions'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m4-l2-q2',
              prompt: 'A structured log line should embed numbers inside a sentence (e.g. "Loaded 5000 rows in 3.2s") so humans can read it.',
              answer: false,
              explanation:
                'Put numbers in separate fields (\`rows\`, \`seconds\`) so tools can filter and chart them. Humans can still read JSON; machines cannot reliably parse prose.',
              tags: ['structured-logging'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-json-logger',
            title: 'Write a structured JSON logger with bound context',
            difficulty: 'intermediate',
            tags: ['structured-logging', 'python-classes', 'python-json'],
            prompt: md`
Implement a class \`JsonLogger(stream, clock, min_level="info", **context)\`.

- \`stream\` has a \`write(str)\` method; \`clock\` is a zero-argument function returning a timestamp string (injected so tests are deterministic).
- Methods \`debug\`, \`info\`, \`warning\`, \`error\` each take \`(event, **fields)\`. Level order: debug < info < warning < error. A call below \`min_level\` writes nothing.
- A written line is \`json.dumps(record, sort_keys=True) + "\n"\` where \`record\` merges, in this order of precedence (later wins): the bound context, the call's fields, then \`"level"\`, \`"event"\` and \`"ts"\` (from \`clock()\`).
- If a call passes \`exc=<exception>\` it must **not** appear as \`exc\`; instead add \`"error_type"\` (the exception class name) and \`"error"\` (\`str(exc)\`).
- \`bind(**more)\` returns a **new** \`JsonLogger\` sharing the same stream, clock and min_level whose context is the old context plus \`more\`. The original logger is unchanged.
`,
            starter: md`
import json

LEVELS = {"debug": 10, "info": 20, "warning": 30, "error": 40}


class JsonLogger:
    def __init__(self, stream, clock, min_level="info", **context):
        self.stream = stream
        self.clock = clock
        self.min_level = min_level
        self.context = context

    def _log(self, level, event, **fields):
        # TODO: skip below min_level, merge context + fields, handle exc=, write one JSON line
        pass

    def debug(self, event, **fields):
        self._log("debug", event, **fields)

    def info(self, event, **fields):
        self._log("info", event, **fields)

    def warning(self, event, **fields):
        self._log("warning", event, **fields)

    def error(self, event, **fields):
        self._log("error", event, **fields)

    def bind(self, **more):
        # TODO: return a new logger with merged context
        return self
`,
            solution: md`
import json

LEVELS = {"debug": 10, "info": 20, "warning": 30, "error": 40}


class JsonLogger:
    def __init__(self, stream, clock, min_level="info", **context):
        self.stream = stream
        self.clock = clock
        self.min_level = min_level
        self.context = context

    def _log(self, level, event, **fields):
        if LEVELS[level] < LEVELS[self.min_level]:
            return
        exc = fields.pop("exc", None)
        record = {**self.context, **fields}
        if exc is not None:
            record["error_type"] = type(exc).__name__
            record["error"] = str(exc)
        record.update({"level": level, "event": event, "ts": self.clock()})
        self.stream.write(json.dumps(record, sort_keys=True) + "\n")

    def debug(self, event, **fields):
        self._log("debug", event, **fields)

    def info(self, event, **fields):
        self._log("info", event, **fields)

    def warning(self, event, **fields):
        self._log("warning", event, **fields)

    def error(self, event, **fields):
        self._log("error", event, **fields)

    def bind(self, **more):
        return JsonLogger(self.stream, self.clock, self.min_level, **{**self.context, **more})
`,
            tests: [
              {
                name: 'writes one sorted JSON line with context, fields, level, event and ts',
                code: md`
import io, json
buf = io.StringIO()
log = JsonLogger(buf, lambda: "T0", pipeline="orders")
log.info("load_finished", rows=5000, seconds=3.2)
line = buf.getvalue()
assert line.endswith("\n") and line.count("\n") == 1, f"exactly one line expected, got {line!r}"
rec = json.loads(line)
assert rec == {"pipeline": "orders", "rows": 5000, "seconds": 3.2, "level": "info", "event": "load_finished", "ts": "T0"}, rec
assert line == json.dumps(rec, sort_keys=True) + "\n", "keys must be sorted"
`,
              },
              {
                name: 'min_level filters lower levels',
                code: md`
import io
buf = io.StringIO()
log = JsonLogger(buf, lambda: "T", min_level="warning")
log.debug("a"); log.info("b")
assert buf.getvalue() == "", "debug and info must be dropped when min_level is warning"
log.warning("c"); log.error("d")
assert buf.getvalue().count("\n") == 2, "warning and error must be written"
`,
              },
              {
                name: 'exc becomes error_type and error',
                code: md`
import io, json
buf = io.StringIO()
log = JsonLogger(buf, lambda: "T")
try:
    raise KeyError("amount")
except KeyError as e:
    log.error("task_failed", exc=e, task="load")
rec = json.loads(buf.getvalue())
assert "exc" not in rec, "exc must not be written"
assert rec["error_type"] == "KeyError" and rec["error"] == str(KeyError("amount")), rec
assert rec["task"] == "load" and rec["level"] == "error"
`,
              },
              {
                name: 'bind returns a new logger and leaves the original unchanged',
                code: md`
import io, json
buf = io.StringIO()
base = JsonLogger(buf, lambda: "T", pipeline="orders")
child = base.bind(run_id="r-1")
assert child is not base, "bind must return a new logger"
base.info("x"); child.info("y")
a, b = [json.loads(l) for l in buf.getvalue().splitlines()]
assert "run_id" not in a, "original logger must not gain bound context"
assert b["run_id"] == "r-1" and b["pipeline"] == "orders", b
`,
              },
            ],
            hints: [
              'Compare numeric levels: \`LEVELS[level] < LEVELS[self.min_level]\` means "drop it".',
              'Pop \`exc\` out of \`fields\` before merging so it never lands in the record. Build the record with \`{**self.context, **fields}\`.',
              'Add \`level\`, \`event\`, \`ts\` last (\`record.update(...)\`) so they win over any user field of the same name.',
              'bind: \`JsonLogger(self.stream, self.clock, self.min_level, **{**self.context, **more})\`.',
            ],
            solutionExplanation: md`
This is the core of libraries such as \`structlog\`. The two design points worth remembering: **immutable binding** (a child logger never mutates its parent, so concurrent tasks cannot leak context into each other) and **injected clock/stream** (they make the logger testable and let production swap stdout for a file or network handler). In Airflow you would bind \`dag_id\`, \`task_id\`, \`run_id\` and \`logical_date\` once at the top of a task.
`,
          },
        },
        {
          type: 'text',
          md: md`
## Error handling that helps the next person

- **Catch narrowly.** \`except Exception: pass\` hides outages. Catch the specific error you can handle (a timeout → retry) and let the rest propagate.
- **Fail fast on bad input**, retry only on transient errors (network, 5xx). Retrying a \`ValueError\` never helps.
- **Add context when re-raising**: \`raise RuntimeError(f"loading {table} for {run_date}") from exc\` keeps the original traceback chain.
- **Dead-letter bad records** to a quarantine table with the reason, so one malformed row does not block 5 million good ones, and nothing disappears silently.

## Alerts people trust

An alert should answer: *what broke, how bad, who owns it, what to do first*. Rules of thumb:

| Principle | In practice |
|---|---|
| Alert on **symptoms tied to an SLA**, not every cause | "orders mart older than 6 h" rather than "task X retried" |
| **Severity routing** | warn → Slack channel in business hours; fail on a critical table → page on-call |
| **Deduplicate** | one alert per incident, not one per retry |
| **Link a runbook** | the message contains the dashboard and the first debugging steps |
| **Review regularly** | delete alerts nobody acts on |

An **SLA** (service level agreement) is the promise to consumers ("finance mart ready by 07:00"); an **SLO** is the internal target ("99% of days"); an **SLI** is the measurement (actual ready time). Airflow's deadline/SLA features and your monitors report the SLI; alerts fire when the SLO is at risk.

> **Real-world note:** at ShopFlow, the on-call data engineer is paged only when the finance mart will miss 07:00. Everything else lands in a Slack channel that is triaged each morning. Fewer pages, faster responses.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p7-ex-volume-monitor',
            title: 'Row-count anomaly monitor in SQL',
            difficulty: 'intermediate',
            datasets: [],
            tags: ['data-observability', 'sql-window-functions', 'sql-case'],
            setup: md`
CREATE TABLE daily_loads (load_date date, table_name text, row_count int);
INSERT INTO daily_loads VALUES
 ('2026-03-01','orders',1000),('2026-03-02','orders',1020),('2026-03-03','orders',980),('2026-03-04','orders',1010),
 ('2026-03-05','orders',400),('2026-03-06','orders',1005),('2026-03-07','orders',2500),
 ('2026-03-01','payments',500),('2026-03-02','payments',510),('2026-03-03','payments',490),('2026-03-04','payments',505),
 ('2026-03-05','payments',100);
`,
            prompt: md`
The table \`daily_loads(load_date, table_name, row_count)\` records how many rows each table received per day.

Write one query returning \`table_name\`, \`load_date\`, \`row_count\`, \`trailing_avg\` and \`status\` for every load that has **at least 3 previous loads of the same table**:

- \`trailing_avg\` = average \`row_count\` of the **3 previous** loads of that table (not including the current one), rounded to 1 decimal.
- \`status\` = \`'low'\` if \`row_count\` < 50% of \`trailing_avg\`, \`'high'\` if > 200% of it, else \`'ok'\`.

Order by \`table_name\`, \`load_date\`.
`,
            starter: md`
SELECT table_name, load_date, row_count
FROM daily_loads
ORDER BY table_name, load_date;
`,
            solution: md`
WITH w AS (
  SELECT table_name, load_date, row_count,
         avg(row_count) OVER (PARTITION BY table_name ORDER BY load_date ROWS BETWEEN 3 PRECEDING AND 1 PRECEDING) AS avg3,
         count(*)       OVER (PARTITION BY table_name ORDER BY load_date ROWS BETWEEN 3 PRECEDING AND 1 PRECEDING) AS n_prev
  FROM daily_loads
)
SELECT table_name, load_date, row_count,
       round(avg3, 1) AS trailing_avg,
       CASE WHEN row_count < 0.5 * avg3 THEN 'low'
            WHEN row_count > 2.0 * avg3 THEN 'high'
            ELSE 'ok' END AS status
FROM w
WHERE n_prev = 3
ORDER BY table_name, load_date;
`,
            checks: [
              {
                type: 'resultMatches',
                name: 'Flags the low and high days with the right baselines',
                ordered: true,
                expected: md`
SELECT * FROM (VALUES
 ('orders','2026-03-04'::date,1010,1000.0::numeric,'ok'),
 ('orders','2026-03-05'::date,400,1003.3::numeric,'low'),
 ('orders','2026-03-06'::date,1005,796.7::numeric,'ok'),
 ('orders','2026-03-07'::date,2500,805.0::numeric,'high'),
 ('payments','2026-03-04'::date,505,500.0::numeric,'ok'),
 ('payments','2026-03-05'::date,100,501.7::numeric,'low')
) AS t(table_name, load_date, row_count, trailing_avg, status)
`,
              },
            ],
            hints: [
              'Use a window function: \`avg(row_count) OVER (PARTITION BY table_name ORDER BY load_date ...)\`.',
              'The frame \`ROWS BETWEEN 3 PRECEDING AND 1 PRECEDING\` averages the three previous rows and excludes the current one.',
              'The first rows of each table have fewer than 3 previous loads. Add \`count(*) OVER (same window)\` and filter \`WHERE n_prev = 3\` in an outer query (window results cannot be used in WHERE directly).',
              'Compute status with \`CASE WHEN row_count < 0.5*avg3 THEN \'low\' WHEN row_count > 2*avg3 THEN \'high\' ELSE \'ok\' END\`, and \`round(avg3, 1)\`.',
            ],
            solutionExplanation: md`
The frame clause is the heart of it: \`1 PRECEDING\` as the end excludes today, so an anomaly cannot hide inside its own baseline. A CTE is needed because \`WHERE\` runs before window functions are computed. In production you would store the result of this query in a \`monitor_results\` table every run and alert on \`status <> 'ok'\`; this is exactly what dbt packages such as Elementary do. Note that the 2026-03-06 load is \`ok\` even though the previous day was an outage: baselines that include a bad day become tolerant for a while, which is why some teams use the median or exclude flagged days.
`,
          },
        },
      ],
      commonMistakes: [
        'Logging with \`print\` and prose; no one can filter or chart it.',
        'Logging secrets, tokens or personal data in "debug" output that later reaches a shared log store.',
        'Alerting on every task retry. Alert on SLA risk, not noise.',
        'Using a fixed row-count threshold that goes stale as the business grows.',
        'Swallowing exceptions to keep the DAG green — the data then looks fine and is wrong.',
      ],
      troubleshooting: [
        {
          problem: 'Volume monitor flags every Monday as "low".',
          fix: 'Weekly seasonality. Compare to the same weekday in previous weeks (\`PARTITION BY table_name, extract(dow from load_date)\`) instead of the previous 3 days.',
        },
        {
          problem: 'Logs from parallel tasks interleave and cannot be correlated.',
          fix: 'Bind a \`run_id\`/\`task_id\` on every logger and filter on it; JSON lines make this a one-line \`jq\` filter.',
        },
      ],
      references: [
        { title: 'OpenLineage documentation', url: 'https://openlineage.io/docs/', publisher: 'Linux Foundation' },
        { title: 'Python — logging HOWTO', url: 'https://docs.python.org/3/howto/logging.html', publisher: 'Python Software Foundation' },
        { title: 'PostgreSQL — Window function calls', url: 'https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-WINDOW-FUNCTIONS', publisher: 'PostgreSQL Global Development Group' },
        { title: 'Apache Airflow — Logging & Monitoring', url: 'https://airflow.apache.org/docs/apache-airflow/stable/administration-and-deployment/logging-monitoring/index.html', publisher: 'Apache Software Foundation' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p7-m4-quiz-q1',
      prompt: 'Revenue dashboards are 20% too high because refunds were loaded as positive amounts. Which dimension is mainly violated?',
      options: ['Uniqueness', 'Timeliness', 'Accuracy / validity', 'Completeness'],
      answer: 2,
      explanation: 'The values exist, are unique and on time, but they do not reflect reality (and break the validity rule "refunds are negative").',
      tags: ['data-quality-dimensions'],
    },
    {
      kind: 'mcq',
      id: 'p7-m4-quiz-q2',
      prompt: 'Which result should make a pipeline gate return \`fail\`?',
      options: [
        'A warn-severity rule failing on 3 rows',
        'An error-severity \`not_null\` rule failing on 1 row',
        'All rules passing',
        'A debug log line',
      ],
      answer: 1,
      explanation: 'Any failing error-severity rule fails the gate. Warn-only failures give \`warn\`; all-pass gives \`pass\`.',
      tags: ['data-quality-gate'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m4-quiz-q3',
      prompt: 'Adding a new required field to a data contract is a breaking change.',
      answer: true,
      explanation: 'Existing producers and historical records lack the field, so consumers that now require it will fail.',
      tags: ['data-contracts'],
    },
    {
      kind: 'fill',
      id: 'p7-m4-quiz-q4',
      prompt: 'A volume monitor compares today\'s row count to a ___ baseline built from previous days.',
      answers: [['rolling', 'trailing', 'moving']],
      explanation: 'A rolling (trailing / moving) baseline adapts to growth and seasonality, unlike a fixed threshold.',
      tags: ['data-observability'],
    },
    {
      kind: 'mcq',
      id: 'p7-m4-quiz-q5',
      prompt: 'What does OpenLineage standardise?',
      options: [
        'The SQL dialect used by warehouses',
        'A JSON event format describing jobs, runs and their input/output datasets',
        'The file format of Parquet files',
        'How Airflow schedules DAGs',
      ],
      answer: 1,
      explanation: 'OpenLineage defines run events (START/COMPLETE/FAIL) with job and dataset facets so tools like Marquez can build a lineage graph across systems.',
      tags: ['data-lineage'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m4-quiz-q6',
      prompt: 'Catching \`Exception\` and passing keeps a pipeline healthy, so it is good practice.',
      answer: false,
      explanation: 'It hides real failures and produces silently wrong data. Catch specific, recoverable errors and let others fail loudly.',
      tags: ['error-handling'],
    },
    {
      kind: 'mcq',
      id: 'p7-m4-quiz-q7',
      prompt: 'Which log line is best for downstream analysis?',
      options: [
        '"Finished loading orders, 5000 rows, took 3.2s"',
        '{"event": "load_finished", "table": "orders", "rows": 5000, "seconds": 3.2}',
        '"LOAD DONE"',
        '"rows=5000" printed with print()',
      ],
      answer: 1,
      explanation: 'A JSON object with separate fields can be filtered, grouped and charted by any log platform.',
      tags: ['structured-logging'],
    },
    {
      kind: 'fill',
      id: 'p7-m4-quiz-q8',
      prompt: 'In Write-Audit-Publish, data is only published after the ___ step passes.',
      answers: [['audit']],
      explanation: 'The audit step runs the quality checks on the staged data; failing it keeps bad data away from consumers.',
      tags: ['data-quality-gate'],
    },
    {
      kind: 'mcq',
      id: 'p7-m4-quiz-q9',
      prompt: 'Which alert is best aligned with an SLA?',
      options: [
        'Page when any task retries',
        'Page when the finance mart is projected to miss its 07:00 deadline',
        'Email everyone when a DAG starts',
        'Slack message for every successful run',
      ],
      answer: 1,
      explanation: 'Symptom-based alerts tied to what consumers care about avoid fatigue. Retries and successes are noise.',
      tags: ['alerting', 'sla'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m4-quiz-q10',
      prompt: 'In Python, \`isinstance(True, int)\` is \`True\`, so a naive type check lets booleans through as integers.',
      answer: true,
      explanation: 'bool is a subclass of int. Use \`type(value) is int\` when you need to exclude booleans.',
      tags: ['python-typing', 'data-contracts'],
    },
    {
      kind: 'mcq',
      id: 'p7-m4-quiz-q11',
      prompt: 'Which is a freshness check?',
      options: [
        '\`SELECT count(*) FROM orders\`',
        '\`SELECT now() - max(loaded_at) < interval \'6 hours\' FROM orders\`',
        '\`SELECT count(DISTINCT order_id) = count(*) FROM orders\`',
        '\`SELECT avg(amount) FROM orders\`',
      ],
      answer: 1,
      explanation: 'Freshness measures the age of the latest data against an SLA. The others are volume, uniqueness and distribution checks.',
      tags: ['data-observability'],
    },
  ],
  assignment: {
    title: 'Add a quality gate and structured logging to the ShopFlow loader',
    md: md`
Take the \`orders-loader\` from Module 1 (or any small pipeline you have) and make it observable. This feeds directly into the \`data-quality-pipeline\` project.

**Setup (macOS Apple Silicon & 8 GB Linux laptop):** pure Python 3.12 + the Postgres container from Module 1 (~300 MB RAM). No cloud, zero cost.

**Tasks**
1. Write a \`contract.json\` for the orders feed and validate every incoming batch with a \`check_contract\`-style function; quarantine violating rows in an \`orders_rejected\` table with the reason.
2. Add a rule set (\`not_null\`, \`unique\`, \`range\`, \`in_set\`) with severities and run it as a gate **before** the final \`INSERT ... ON CONFLICT\` into \`orders_clean\`. A \`fail\` gate must exit non-zero.
3. Replace all \`print\` calls with a JSON logger that binds \`pipeline\`, \`run_id\`; log rows read, rows rejected and duration.
4. Create \`monitor_results\` and a SQL volume monitor like the exercise; run it after each load and print any non-\`ok\` rows as warnings.
5. Write a short \`RUNBOOK.md\`: for each alert, what it means and the first three things to check.

**Teardown:** \`docker compose down -v\`.
`,
  },
};
