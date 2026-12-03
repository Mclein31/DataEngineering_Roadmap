import type { Lesson } from '../../types';
import { md } from './md';

const PY = 'Python Software Foundation';

const ROWS = JSON.stringify([
  { order_id: '1001', email: 'ana@example.com', amount: '19.90', country: 'de' },
  { order_id: '1002', email: 'bo(at)example.com', amount: '5.00', country: 'FR' },
  { order_id: 'abc', email: 'chloe@example.com', amount: '12.50', country: 'ES' },
  { order_id: '1004', email: 'dan@example.com', amount: '-3', country: 'UK' },
  { order_id: '1005', email: 'eve@example.com', amount: 'free', country: 'XX' },
  { order_id: '1006', email: 'fay@example.com', amount: '80', country: 'uk' },
], null, 2);

/** Nine API records for the Pydantic exercise: indexes 0 and 8 are valid, 1..7 each break the contract differently. */
const API_BATCH = JSON.stringify([
  { order_id: '1001', email: 'ana@example.com', amount: '19.90', country: 'de' },
  { order_id: 1002, email: 'bo(at)example.com', amount: 5, country: 'FR' },
  { order_id: 'abc', email: 'chloe@example.com', amount: '12.50', country: 'ES' },
  { order_id: 1004, email: 'dan@example.com', amount: '-3', country: 'UK' },
  { order_id: 1005, email: 'eve@example.com', amount: 'free', country: 'XX' },
  { order_id: 1006, email: 'fay@example.com', amount: '1.999', country: 'DE' },
  { order_id: 1007, email: 'gus@example.com', amount: '7.50', country: 'FR', coupon: 'SPRING' },
  { order_id: 1008, email: 'hana@example.com', amount: '7.50' },
  { order_id: 1009, email: 'ivo@example.com', amount: 80, country: 'UK' },
], null, 2);

/* ================= Validation, dead-letter quarantine & CLI ================= */
export const validationCliLesson: Lesson = {
  id: 'p2-validation-cli',
  title: 'Validating Records, Quarantining Bad Rows and Building a CLI',
  summary: 'Enforce a data contract on incoming rows, route failures to a dead-letter list with reasons, and expose the job through a safe argparse command line.',
  minutes: 80,
  tier: 'browser',
  objectives: [
    'Explain why ingestion code validates at the boundary and what a dead-letter (quarantine) store is for.',
    'Write a row validator that returns every problem, not just the first one.',
    'Model a data contract with Pydantic v2 (types, coercion, validators, `extra="forbid"`) and turn a ValidationError into a clear reject report.',
    'Build an argparse command line with required options, typed arguments, defaults and a --dry-run flag.',
    'Choose clear exit codes so schedulers know whether a run succeeded.',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## The problem: bad rows arrive at 2 a.m.

Every pipeline eventually receives a row it did not expect: an email written \`bo(at)example.com\`, an amount of \`free\`, a country \`XX\`. What should the job do?

- **Crash on the first bad row.** Safe, but one typo in row 4,000,000 blocks the entire night's load and the on-call engineer is paged. Nothing is loaded.
- **Silently skip it.** The job is green, but revenue is understated and *nobody knows why*. This is the worst outcome because it looks like success.
- **Quarantine it** (the professional answer): load the good rows, write each bad row — together with *the reason* — to a separate **dead-letter** location (a file, a table named \`orders_rejects\`), count them, and fail the run only when the reject rate crosses a threshold you agreed with the business (say 1%). Somebody can then fix the source and replay just the rejects.

Validating at the **boundary** — the moment data enters your system — matters because everything downstream (SQL, dashboards, models) then gets to assume the data is clean. This is the same idea as a *data contract*: an explicit, testable agreement about what a record looks like.

### A validator that reports *all* problems

Returning only the first error forces a fix–rerun–fix cycle; the producer would prefer a complete list. The pattern is a function that *collects* messages and returns them (an empty list means valid):

\`\`\`python
def validate_row(row: dict) -> list[str]:
    errors = []
    if not str(row.get("order_id", "")).isdigit():
        errors.append("order_id: must be a positive integer")
    if "@" not in str(row.get("email", "")):
        errors.append("email: must contain @")
    return errors

def partition(rows):
    good, bad = [], []
    for row in rows:
        errs = validate_row(row)
        if errs:
            bad.append({"row": row, "errors": errs})   # keep the original row AND the reasons
        else:
            good.append(row)
    return good, bad
\`\`\`

Keep the **original, unmodified** row in the reject record. If you store a cleaned version you can no longer tell what the source actually sent.

\`\`\`mermaid
flowchart LR
    S[(source rows)] --> V{validate_row}
    V -- no errors --> G[good rows -> warehouse]
    V -- errors --> D[(dead-letter: row + reasons)]
    D --> R{reject rate > 1%?}
    R -- yes --> F[fail the run, alert]
    R -- no --> OK[succeed, report count]
\`\`\`
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-val-x-skip',
          prompt: 'A job skips invalid rows and ends with exit code 0, logging nothing. What is the main risk?',
          options: [
            'The job runs slowly',
            'It looks successful while data is silently missing, so no one investigates',
            'Python raises a SyntaxError',
            'The database rejects the connection',
          ],
          answer: 1,
          explanation: 'Silent loss is worse than a visible failure: dashboards are wrong and nothing alerts. Count and quarantine rejects, and alert on thresholds.',
          tags: ['data-validation'],
        },
        {
          kind: 'truefalse',
          id: 'p2-val-x-all',
          prompt: 'A validator should stop at the first error it finds, because further checks are wasted effort.',
          answer: false,
          explanation: 'Collecting all errors gives the data producer a complete list to fix at once, instead of one failure per run.',
          tags: ['data-validation'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Where Pydantic v2 fits

Hand-written validators are fine for a handful of rules and teach you what is happening. In real projects most Python teams use **Pydantic v2**, which turns the rules into a typed class. It is a third-party package (\`uv add pydantic\` locally), but this browser runtime ships Pydantic 2.10, so everything below runs here, including the graded exercise (declared with \`packages: ['pydantic']\`; the first run downloads about 6 MB).

\`\`\`python
from decimal import Decimal
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

class Order(BaseModel):
    model_config = ConfigDict(extra="forbid")          # unknown fields are errors, not silently dropped
    order_id: int = Field(gt=0)
    email: str
    amount: Decimal = Field(ge=0, decimal_places=2)
    country: Literal["DE", "FR", "ES", "UK"]

    @field_validator("country", mode="before")         # "before" sees the raw input, prior to type checking
    @classmethod
    def upper_country(cls, value):
        return value.upper() if isinstance(value, str) else value

    @field_validator("email")                          # default "after": sees an already-valid str
    @classmethod
    def email_has_at(cls, value):
        if "@" not in value:
            raise ValueError("must contain @")
        return value

try:
    Order.model_validate({"order_id": "1001", "email": "ana@example.com", "amount": "19.90", "country": "de"})
except ValidationError as exc:
    print(exc.errors())          # list of dicts, one per failing field, so you get ALL problems at once
\`\`\`

Key facts: in the default (**lax**) mode Pydantic *coerces* compatible values (\`"1001"\` becomes the integer \`1001\`, \`"19.90"\` a \`Decimal\`), while \`strict=True\` refuses; \`model_validate\` takes a dict, \`model_validate_json\` takes JSON text, and \`Order.model_json_schema()\` emits a JSON Schema that doubles as documentation for a data contract. Settings can come from environment variables with the companion \`pydantic-settings\` package (\`BaseSettings\`), which is how production jobs read the database URL without hard-coding secrets.

### Reading a ValidationError

Each entry of \`exc.errors()\` has a \`loc\` (the path to the field), a \`type\` and a \`msg\`. **Match on \`type\`, show \`msg\`**: types are short stable identifiers meant for programs, the message is human text.

| \`type\` | Meaning | Example input |
|---|---|---|
| \`missing\` | a required field is absent | no \`country\` key |
| \`int_parsing\` | text that cannot become an int | \`"abc"\` for \`order_id\` |
| \`greater_than\`, \`greater_than_equal\` | a \`Field(gt=…)\` / \`Field(ge=…)\` bound failed | \`"-3"\` for \`amount\` |
| \`decimal_parsing\`, \`decimal_max_places\` | not a number / too many decimals | \`"free"\`, \`"1.999"\` |
| \`literal_error\` | not one of the allowed \`Literal\` values | \`"XX"\` for \`country\` |
| \`extra_forbidden\` | an unknown field with \`extra="forbid"\` | a new \`coupon\` key |
| \`value_error\` | your own validator raised \`ValueError\` | \`"bo(at)example.com"\` |

Two production details. First, **\`extra\` defaults to \`"ignore"\`**: if the producer adds or renames a field, a default model silently drops it and your job stays green while the data changes shape. \`extra="forbid"\` turns schema drift into a visible reject (use \`"ignore"\` on purpose when you only want some fields from a wide payload). Second, **\`exc.errors()\` is not always JSON-serialisable**: for a \`value_error\` the \`ctx\` entry holds the exception object, so \`json.dumps(exc.errors())\` raises \`TypeError\`. Build your own small dict per error (as the exercise asks) or call \`exc.errors(include_context=False, include_url=False)\`.

**When *not* to use it:** validating millions of rows per second row-by-row in pure Python is slow even with Pydantic's Rust core; for bulk columnar validation use vectorised checks in pandas/Polars/DuckDB SQL (\`WHERE amount < 0\`) and keep Pydantic for API payloads, configuration and smaller feeds.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-val-x-extra',
          prompt: 'A producer starts sending an extra `coupon` field. Your model is a plain `class Order(BaseModel)` with no `model_config`. What happens when you validate the new records?',
          options: [
            'A ValidationError with type `extra_forbidden`',
            'They validate, and `coupon` is silently dropped from the model',
            'They validate, and `coupon` becomes an attribute of the model',
            'Pydantic raises a TypeError',
          ],
          answer: 1,
          explanation: 'The default is `extra="ignore"`: unknown keys are discarded without a trace. Set `ConfigDict(extra="forbid")` to make schema drift a visible reject; `extra="allow"` would keep the field as an attribute.',
          tags: ['pydantic', 'data-validation'],
        },
        {
          kind: 'mcq',
          id: 'p2-val-x-before',
          prompt: 'Which validator can turn the raw string `"de"` into `"DE"` *before* a `Literal["DE", "FR"]` field is checked?',
          options: [
            '`@field_validator("country")` with the default mode',
            '`@field_validator("country", mode="before")`',
            'None: Literal fields cannot be normalised',
            '`Field(gt=0)`',
          ],
          answer: 1,
          explanation: 'A `mode="before"` validator receives the raw input prior to type checking, so it can normalise it. The default (after) validator runs once the `Literal` check has already failed on `"de"`.',
          tags: ['pydantic'],
        },
        {
          kind: 'truefalse',
          id: 'p2-val-x-errors-json',
          prompt: '`json.dumps(exc.errors())` is always safe for a Pydantic `ValidationError`, so you can write it straight to the reject file.',
          answer: false,
          explanation: 'For errors raised by your own validators the `ctx` entry contains the exception object, which is not JSON-serialisable. Build a small dict (`field`, `type`, `message`) per error, or pass `include_context=False`.',
          tags: ['pydantic', 'data-validation'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-val-ex-pydantic-report',
        title: 'Validate API records with Pydantic and report every rejection',
        difficulty: 'intermediate',
        tags: ['pydantic', 'data-validation', 'python-dicts'],
        packages: ['pydantic'],
        files: { 'api/orders_batch.json': API_BATCH },
        prompt: md`
\`api/orders_batch.json\` holds nine order records as a partner API delivered them. Some are valid, others each break the contract in a different way. (This exercise loads Pydantic 2 in your browser; the first run downloads about 6 MB.)

1. Define \`class Order(BaseModel)\` with these fields and rules:
   - \`order_id: int\`, greater than 0
   - \`email: str\`, which must contain \`@\` (raise \`ValueError\` in a validator)
   - \`amount: Decimal\`, at least 0 with at most 2 decimal places
   - \`country: Literal["DE", "FR", "ES", "UK"]\`; lower-case input such as \`"de"\` must be accepted and normalised to upper case
   - unknown fields are **errors** (\`extra="forbid"\`)
2. Implement \`validate_records(records) -> (good, rejects)\`. \`good\` is the list of \`Order\` objects. \`rejects\` has one entry per invalid record: \`{"index": position_in_input, "errors": [{"field": "country", "type": "literal_error", "message": "..."}, ...]}\` with **one error dict per failing field** (\`field\` is the \`loc\` joined with dots, \`type\` and \`message\` come from Pydantic's \`type\` and \`msg\`). The report must be JSON-serialisable.
`,
        starter: md`
import json
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

with open("api/orders_batch.json") as f:
    records = json.load(f)


class Order(BaseModel):
    pass  # TODO: the four fields, their constraints, the validators and the config


def validate_records(records):
    return [], []  # TODO: (good, rejects)


good, rejects = validate_records(records)
print(len(good), "valid,", len(rejects), "rejected")
print(json.dumps(rejects, indent=2))
`,
        hints: [
          'Fields: `order_id: int = Field(gt=0)`, `amount: Decimal = Field(ge=0, decimal_places=2)`, `country: Literal["DE", "FR", "ES", "UK"]`. Put `model_config = ConfigDict(extra="forbid")` first in the class body.',
          'Two validators, both `@field_validator("...")` stacked on a `@classmethod`: one for `email` that raises `ValueError("must contain @")`, and one for `country` with `mode="before"` that returns `value.upper()` when `value` is a string.',
          'In `validate_records`, loop with `enumerate`, call `Order.model_validate(record)` inside `try`, and `except ValidationError as exc`. `exc.errors()` is a list of dicts with the keys `loc` (a tuple), `type` and `msg`.',
          'Build each error as `{"field": ".".join(str(p) for p in err["loc"]), "type": err["type"], "message": err["msg"]}`. Do not append `exc.errors()` itself: its `ctx` entries cannot be serialised to JSON.',
        ],
        solution: md`
import json
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

with open("api/orders_batch.json") as f:
    records = json.load(f)


class Order(BaseModel):
    model_config = ConfigDict(extra="forbid")

    order_id: int = Field(gt=0)
    email: str
    amount: Decimal = Field(ge=0, decimal_places=2)
    country: Literal["DE", "FR", "ES", "UK"]

    @field_validator("country", mode="before")
    @classmethod
    def normalise_country(cls, value):
        return value.upper() if isinstance(value, str) else value

    @field_validator("email")
    @classmethod
    def email_has_at(cls, value):
        if "@" not in value:
            raise ValueError("must contain @")
        return value


def validate_records(records):
    good, rejects = [], []
    for index, record in enumerate(records):
        try:
            good.append(Order.model_validate(record))
        except ValidationError as exc:
            rejects.append({
                "index": index,
                "errors": [
                    {"field": ".".join(str(part) for part in err["loc"]), "type": err["type"], "message": err["msg"]}
                    for err in exc.errors()
                ],
            })
    return good, rejects


good, rejects = validate_records(records)
print(len(good), "valid,", len(rejects), "rejected")
print(json.dumps(rejects, indent=2))
`,
        solutionExplanation: md`
The model *is* the contract: types do the coercion (\`"1001"\` becomes \`1001\`, \`"19.90"\` becomes \`Decimal("19.90")\`), \`Field\` carries the numeric bounds, \`Literal\` the allowed countries, and \`extra="forbid"\` turns the unexpected \`coupon\` key into an \`extra_forbidden\` reject instead of a silent drop. The \`mode="before"\` validator runs on the raw input, which is why \`"de"\` can be fixed *before* the \`Literal\` check; an after-validator would only ever see the failed value.

\`validate_records\` is the dead-letter pattern from the start of the lesson, with Pydantic doing the checking: record 4 (\`amount: "free"\`, \`country: "XX"\`) produces **two** error dicts from one \`ValidationError\`, so the producer gets the complete list in one go. Copying only \`field\`, \`type\` and \`message\` keeps the report JSON-ready; \`exc.errors()\` itself can hold exception objects in \`ctx\` and would crash \`json.dumps\`. In production you would also keep the original record next to the errors, as in the next exercise.
`,
        tests: [
          { name: 'valid records are coerced and normalised', code: md`
from decimal import Decimal
good, rejects = validate_records(records)
assert len(good) == 2, f"expected 2 valid records, got {len(good)}"
a, b = good
assert a.order_id == 1001 and isinstance(a.order_id, int), "order_id '1001' should be coerced to the int 1001"
assert a.amount == Decimal("19.90") and isinstance(a.amount, Decimal), f"amount should be a Decimal, got {a.amount!r}"
assert a.country == "DE", f"'de' should be normalised to 'DE', got {a.country!r}"
assert b.order_id == 1009 and b.amount == Decimal("80") and b.country == "UK", b
` },
          { name: 'every invalid record is rejected with its input position', code: md`
good, rejects = validate_records(records)
assert [r["index"] for r in rejects] == [1, 2, 3, 4, 5, 6, 7], [r["index"] for r in rejects]
` },
          { name: 'error types are the Pydantic types, one entry per failing field', code: md`
good, rejects = validate_records(records)
got = {r["index"]: sorted((e["field"], e["type"]) for e in r["errors"]) for r in rejects}
expected = {
    1: [("email", "value_error")],
    2: [("order_id", "int_parsing")],
    3: [("amount", "greater_than_equal")],
    4: [("amount", "decimal_parsing"), ("country", "literal_error")],
    5: [("amount", "decimal_max_places")],
    6: [("coupon", "extra_forbidden")],
    7: [("country", "missing")],
}
assert got == expected, f"got {got}"
` },
          { name: 'the report is JSON-serialisable with a readable message', code: md`
import json
good, rejects = validate_records(records)
text = json.dumps(rejects)
for r in rejects:
    assert set(r) == {"index", "errors"}, f"keys of a reject entry: {sorted(r)}"
    for e in r["errors"]:
        assert set(e) == {"field", "type", "message"}, f"keys of an error: {sorted(e)}"
        assert isinstance(e["message"], str) and e["message"].strip(), "message must be a non-empty string"
assert any("@" in e["message"] for r in rejects for e in r["errors"]), "the email message should mention @"
` },
          { name: 'the model is a strict contract (JSON Schema)', code: md`
schema = Order.model_json_schema()
assert sorted(schema["required"]) == ["amount", "country", "email", "order_id"], schema["required"]
assert schema.get("additionalProperties") is False, "use extra='forbid' so unknown fields are rejected"
` },
          { name: 'works on any list, not just the sample file', code: md`
good, rejects = validate_records([])
assert good == [] and rejects == []
good, rejects = validate_records([{"order_id": 1, "email": "a@b.co", "amount": "0", "country": "es"}, {"order_id": -1, "email": "a@b.co", "amount": "1", "country": "ES"}])
assert len(good) == 1 and good[0].country == "ES"
assert [(r["index"], r["errors"][0]["field"], r["errors"][0]["type"]) for r in rejects] == [(1, "order_id", "greater_than")], rejects
` },
        ],
      },
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'What a useful reject record contains',
      md: md`A reject that says only "bad row" costs the producer an afternoon. Store, next to each rejected record: the **original input** exactly as received, **every error** (field, type, readable message), where it came from (**file name and line number**, or API page and cursor) and the **run id and timestamp**. With that, the source team can fix the cause and you can **replay** just the rejects once it is fixed, instead of re-running the whole night. Count rejects per error type as well: a sudden spike of \`decimal_parsing\` usually means the producer changed their number format, not that 4,000 customers made typos.`,
    },
    {
      type: 'text',
      md: md`
## A command line other people (and schedulers) can use

A script nobody can run without editing its source is not a tool. The standard library's **argparse** turns a function into a command:

\`\`\`python
import argparse
from datetime import date

def iso_date(text: str) -> date:
    try:
        return date.fromisoformat(text)
    except ValueError:
        raise argparse.ArgumentTypeError(f"not a YYYY-MM-DD date: {text!r}")

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="load_orders", description="Load one day of orders.")
    p.add_argument("--input", required=True, help="path to orders.csv")
    p.add_argument("--date", type=iso_date, required=True, help="business date to load")
    p.add_argument("--batch-size", type=int, default=500)
    p.add_argument("--dry-run", action="store_true", help="validate and report, but write nothing")
    return p

args = build_parser().parse_args(["--input", "o.csv", "--date", "2026-11-02", "--dry-run"])
print(args.date, args.batch_size, args.dry_run)      # 2026-11-02 500 True
\`\`\`

Details that matter in production: options with dashes become attributes with underscores (\`--batch-size\` → \`args.batch_size\`); \`type=\` converts *and* validates, so a bad date prints a usage error and exits with status 2 before any work starts; \`parse_args(argv)\` accepts a list, which is what makes a CLI **unit-testable** without a terminal. The \`--date\` argument is the heart of **backfill-friendly design**: the scheduler passes the date, the script never calls \`today()\`, so re-running last Tuesday gives last Tuesday's result.

**Exit codes** are how schedulers (cron, Airflow's BashOperator, Kubernetes) learn the outcome: \`0\` success, non-zero failure. Convention: \`1\` for "the job ran and failed" (too many rejects), \`2\` for usage errors (argparse already does this). Use \`sys.exit(main())\` so the return value of \`main\` becomes the exit status.
`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Dry-run first, always',
      md: md`Every load script that writes somewhere should support \`--dry-run\`: validate, count and print what *would* happen. It is the cheapest safety net when running a backfill against production for the first time.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'fill',
          id: 'p2-val-x-flag',
          prompt: 'In argparse, a boolean flag with no value such as \`--dry-run\` is declared with \`action="___"\`.',
          answers: [['store_true']],
          explanation: '\`store_true\` sets the attribute to True when the flag is present and False otherwise.',
          tags: ['python-argparse'],
        },
        {
          kind: 'mcq',
          id: 'p2-val-x-strict',
          prompt: 'Pydantic v2 in its default lax mode receives the string \`"1001"\` for an \`int\` field. What happens?',
          options: ['ValidationError', 'It is coerced to the integer 1001', 'It stays a string', 'The field becomes None'],
          answer: 1,
          explanation: 'Lax mode converts compatible inputs; \`strict=True\` would reject the string. Decide per boundary which you want.',
          tags: ['pydantic'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-val-ex-quarantine-cli',
        title: 'Quarantine bad orders and parse the command line',
        difficulty: 'intermediate',
        tags: ['data-validation', 'python-argparse', 'python-dicts'],
        files: { 'rows.json': ROWS },
        prompt: md`
\`rows.json\` holds six incoming order rows (all values are strings, as from a CSV). Implement:

1. \`validate_row(row) -> list[str]\` returning **all** problems, using exactly these messages:
   - \`"order_id: must be a positive integer"\` if \`order_id\` is not made only of digits or is 0
   - \`"email: must contain @"\`
   - \`"amount: not a number"\` if it does not convert with \`float()\`, otherwise \`"amount: must be >= 0"\` if negative
   - \`"country: must be one of DE, FR, ES, UK"\` (compare after \`.upper()\`)
2. \`partition(rows) -> (good, bad)\`; \`good\` keeps the original dicts, \`bad\` is a list of \`{"row": original, "errors": [...]}\`.
3. \`iso_date(text)\` returning a \`datetime.date\`, raising \`argparse.ArgumentTypeError\` for anything not \`YYYY-MM-DD\`.
4. \`build_parser()\` returning an \`ArgumentParser\` with required \`--input\`, required \`--date\` (using \`iso_date\`), \`--batch-size\` (int, default 500) and a \`--dry-run\` flag.
`,
        starter: md`
import argparse
import json
from datetime import date

with open("rows.json") as f:
    rows = json.load(f)

COUNTRIES = {"DE", "FR", "ES", "UK"}


def validate_row(row):
    return []  # TODO: collect every problem


def partition(rows):
    return [], []  # TODO: (good, bad)


def iso_date(text):
    return text  # TODO: date or ArgumentTypeError


def build_parser():
    return argparse.ArgumentParser()  # TODO: add the four options
`,
        hints: [
          'Start `validate_row` with `errors = []` and append a message for each failed rule; return `errors` at the end — no early returns.',
          'For the amount rule use try/except around `float(row["amount"])`; only check `< 0` inside the `else` branch (you cannot compare a non-number).',
          '`str.isdigit()` is False for "abc" and "-3", but True for "0", so also test `int(...) > 0` once it is all digits.',
          '`parser.add_argument("--dry-run", action="store_true")` creates `args.dry_run`; `type=iso_date` plugs your converter in; `default=500` and `type=int` for the batch size.',
        ],
        solution: md`
import argparse
import json
from datetime import date

with open("rows.json") as f:
    rows = json.load(f)

COUNTRIES = {"DE", "FR", "ES", "UK"}


def validate_row(row):
    errors = []
    oid = str(row.get("order_id", ""))
    if not (oid.isdigit() and int(oid) > 0):
        errors.append("order_id: must be a positive integer")
    if "@" not in str(row.get("email", "")):
        errors.append("email: must contain @")
    try:
        amount = float(row.get("amount"))
    except (TypeError, ValueError):
        errors.append("amount: not a number")
    else:
        if amount < 0:
            errors.append("amount: must be >= 0")
    if str(row.get("country", "")).upper() not in COUNTRIES:
        errors.append("country: must be one of DE, FR, ES, UK")
    return errors


def partition(rows):
    good, bad = [], []
    for row in rows:
        errs = validate_row(row)
        if errs:
            bad.append({"row": row, "errors": errs})
        else:
            good.append(row)
    return good, bad


def iso_date(text):
    try:
        return date.fromisoformat(text)
    except ValueError:
        raise argparse.ArgumentTypeError("not a YYYY-MM-DD date: " + repr(text))


def build_parser():
    p = argparse.ArgumentParser(prog="load_orders")
    p.add_argument("--input", required=True)
    p.add_argument("--date", type=iso_date, required=True)
    p.add_argument("--batch-size", type=int, default=500)
    p.add_argument("--dry-run", action="store_true")
    return p
`,
        solutionExplanation: md`
The validator **collects** instead of returning early, so row 5 (\`amount: free\`, \`country: XX\`) reports two problems at once. Note the \`try/except/else\` for the amount: the \`else\` branch only runs when \`float()\` succeeded, which is the only time comparing with 0 is meaningful. \`partition\` keeps the *original* row in each reject so the producer sees exactly what was sent. In the parser, \`type=iso_date\` converts and validates in one step — argparse turns the \`ArgumentTypeError\` into a clean usage message — and \`parse_args\` taking a list is what lets these tests run without a terminal.
`,
        tests: [
          { name: 'valid rows pass', code: 'assert validate_row(rows[0]) == [], validate_row(rows[0])\nassert validate_row(rows[5]) == [], "lower-case country uk is acceptable"' },
          { name: 'single errors have exact messages', code: 'assert validate_row(rows[1]) == ["email: must contain @"], validate_row(rows[1])\nassert validate_row(rows[2]) == ["order_id: must be a positive integer"], validate_row(rows[2])\nassert validate_row(rows[3]) == ["amount: must be >= 0"], validate_row(rows[3])' },
          { name: 'all problems are collected', code: 'assert validate_row(rows[4]) == ["amount: not a number", "country: must be one of DE, FR, ES, UK"], validate_row(rows[4])' },
          { name: 'order id zero is invalid', code: 'r = dict(rows[0]); r["order_id"] = "0"\nassert validate_row(r) == ["order_id: must be a positive integer"]' },
          { name: 'partition keeps originals and reasons', code: 'good, bad = partition(rows)\nassert [r["order_id"] for r in good] == ["1001", "1006"], good\nassert len(bad) == 4\nassert bad[0]["row"] is rows[1] and bad[0]["errors"] == ["email: must contain @"]' },
          { name: 'iso_date parses and rejects', code: 'from datetime import date\nassert iso_date("2026-11-02") == date(2026, 11, 2)\nimport argparse\ntry:\n    iso_date("02/11/2026")\n    raise AssertionError("should have raised")\nexcept argparse.ArgumentTypeError:\n    pass' },
          { name: 'parser options and defaults', code: 'a = build_parser().parse_args(["--input", "o.csv", "--date", "2026-11-02"])\nassert a.input == "o.csv" and a.batch_size == 500 and a.dry_run is False, a\nb = build_parser().parse_args(["--input", "o.csv", "--date", "2026-11-02", "--batch-size", "50", "--dry-run"])\nassert b.batch_size == 50 and b.dry_run is True' },
          { name: 'required options are enforced', code: 'try:\n    build_parser().parse_args(["--input", "o.csv"])\n    raise AssertionError("--date should be required")\nexcept SystemExit as e:\n    assert e.code == 2, "argparse exits with status 2 on usage errors"' },
        ],
      },
    },
  ],
  commonMistakes: [
    'Stopping at the first validation error, so producers must fix and resubmit repeatedly.',
    'Storing a cleaned version of a rejected row and losing what the source really sent.',
    'Reading datetime.now() inside the script instead of taking a --date argument, which breaks backfills.',
    'Exiting 0 after rejecting most of the file, so the scheduler reports success.',
  ],
  troubleshooting: [
    { problem: 'argparse: error: the following arguments are required', fix: 'You passed fewer options than declared required=True. Print parser.print_help() or run with --help to see what the job needs.' },
    { problem: 'ModuleNotFoundError: No module named pydantic (on your own machine)', fix: 'Pydantic is a third-party package: uv add pydantic (add "pydantic[email]" for EmailStr, which needs the separate email-validator package and is not available in the browser). In the browser exercise, declare packages: [\'pydantic\'] or just import it.' },
    { problem: 'TypeError: Object of type ValueError is not JSON serializable when dumping exc.errors()', fix: 'Errors from your own validators keep the exception in ctx. Copy field, type and msg into your own dict, or call exc.errors(include_context=False, include_url=False).' },
  ],
  references: [
    { title: 'argparse — Parser for command-line options', url: 'https://docs.python.org/3/library/argparse.html', publisher: PY },
    { title: 'Pydantic v2 documentation', url: 'https://docs.pydantic.dev/latest/', publisher: 'Pydantic' },
    { title: 'Pydantic: validation error types', url: 'https://docs.pydantic.dev/latest/errors/validation_errors/', publisher: 'Pydantic' },
    { title: 'Pydantic: field validators (before / after)', url: 'https://docs.pydantic.dev/latest/concepts/validators/', publisher: 'Pydantic' },
    { title: 'Pydantic: configuration (extra="forbid")', url: 'https://docs.pydantic.dev/latest/concepts/config/', publisher: 'Pydantic' },
    { title: 'Pydantic Settings', url: 'https://docs.pydantic.dev/latest/concepts/pydantic_settings/', publisher: 'Pydantic' },
    { title: 'sys.exit and exit status', url: 'https://docs.python.org/3/library/sys.html#sys.exit', publisher: PY },
  ],
};

/** A pretend partner API for the asyncio exercise: real latency (asyncio.sleep), data read from orders/<id>.json. */
const SIM_API_PY = md`"""A pretend partner API. Latency is real (asyncio.sleep); records come from orders/<id>.json.

api.get(order_id) is a coroutine. It raises TransientApiError (like an HTTP 503) for the first
flaky[order_id] calls, NotFoundError (404) for ids in missing, and otherwise returns the record.
Counters for you to inspect: api.calls[order_id], api.in_flight, api.max_in_flight and api.log
(the order in which requests started).
"""
import asyncio
import json


class TransientApiError(Exception):
    """HTTP 503 / 429: worth retrying."""


class NotFoundError(Exception):
    """HTTP 404: retrying can never help."""


class SimApi:
    def __init__(self, latency=0.1, flaky=None, missing=()):
        self.latency = latency
        self.flaky = dict(flaky or {})
        self.missing = set(missing)
        self.calls = {}
        self.log = []
        self.in_flight = 0
        self.max_in_flight = 0

    async def get(self, order_id):
        self.calls[order_id] = self.calls.get(order_id, 0) + 1
        self.log.append(order_id)
        self.in_flight += 1
        self.max_in_flight = max(self.max_in_flight, self.in_flight)
        try:
            await asyncio.sleep(self.latency)
            if order_id in self.missing:
                raise NotFoundError(f"order {order_id} not found")
            if self.calls[order_id] <= self.flaky.get(order_id, 0):
                raise TransientApiError(f"503 for order {order_id}")
            with open(f"orders/{order_id}.json") as f:
                return json.load(f)
        finally:
            self.in_flight -= 1
`;

const ORDER_FILES: Record<string, string> = {};
for (let id = 1001; id <= 1012; id++) {
  if (id === 1011) continue; // this order does not exist: the simulator answers 404
  ORDER_FILES[`orders/${id}.json`] = JSON.stringify({ order_id: id, status: id % 3 === 0 ? 'shipped' : 'placed', total: 10 + (id % 7) * 5 });
}

/* ================= Concurrency & rate limiting ================= */
export const concurrencyLesson: Lesson = {
  id: 'p2-concurrency-rate-limits',
  title: 'Concurrency for Ingestion: Threads, asyncio, Processes and Rate Limits',
  summary: 'Pick the right concurrency model for I/O-bound API pulls versus CPU-bound parsing, and respect API quotas with a token-bucket rate limiter.',
  minutes: 85,
  tier: 'browser',
  objectives: [
    'Distinguish I/O-bound from CPU-bound work and explain what the GIL does and does not limit.',
    'Choose between threads, asyncio and multiprocessing for a given ingestion task.',
    'Write an asyncio fetcher that bounds concurrency with a semaphore and retries transient errors (graded here, against a simulated API) and read a ThreadPoolExecutor fan-out (local only).',
    'Explain why a retry back-off must not hold a semaphore slot, and what gather, TaskGroup and timeout do on failure.',
    'Implement a testable token-bucket rate limiter with an injected clock.',
    'Keep concurrent jobs polite and safe: bounded parallelism, timeouts, idempotent writes.',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## The problem: 4,000 API calls and a 40-minute job

Kestrel Goods must pull order details from a partner API: one HTTP call per order, 4,000 orders, ~600 ms each. Sequentially that is 4,000 × 0.6 s = **40 minutes**, and your program spends almost all of that time *waiting* for the network — the CPU is idle. If you could have 20 requests in flight at once, the same job would take about 2 minutes.

But concurrency is a loaded gun. Fire 4,000 requests at once and the partner's server returns \`429 Too Many Requests\`, bans your IP, or you exhaust your own memory and sockets. So this lesson is about **bounded** concurrency: faster, but polite.

### I/O-bound vs CPU-bound

- **I/O-bound** work waits on something outside the CPU: network calls, disk reads, database queries. More concurrency helps, because while one task waits another can run.
- **CPU-bound** work is limited by computation: parsing huge JSON in Python, compressing, hashing, heavy regex. More *processors* help, not more waiting tasks.

Before optimising, **measure**: if a profile shows 95% of the time inside \`socket.recv\`, you are I/O-bound.

### The GIL, honestly

CPython has a **Global Interpreter Lock (GIL)**: only one thread executes Python bytecode at a time. Consequences: threads do **not** speed up CPU-bound Python code; but the GIL is released while a thread waits on I/O (and inside many C extensions such as NumPy and hashing), so threads **do** speed up I/O-bound work. Since Python 3.13 an experimental free-threaded build (no GIL) exists, and in 3.14 it is officially supported but optional; most libraries and deployments still assume the GIL, so treat it as something to watch, not rely on.

| Model | Mechanism | Best for | Costs |
|---|---|---|---|
| \`ThreadPoolExecutor\` | OS threads, shared memory | I/O-bound with blocking libraries (\`requests\`, database drivers) | thread safety; ~dozens of threads, not thousands |
| \`asyncio\` | one thread, cooperative tasks (\`await\`) | thousands of concurrent I/O waits with async libraries (\`httpx\`, \`aiohttp\`) | the whole call chain must be async |
| \`ProcessPoolExecutor\` / \`multiprocessing\` | separate processes, own GIL each | CPU-bound parsing/transform | startup + pickling data between processes; memory per process |
| Vectorised libraries (NumPy, Polars, DuckDB) | native multi-threaded code | tabular math | usually the first thing to try instead of any of the above |

\`\`\`mermaid
flowchart TD
    A[Slow job] --> B{Where is the time?}
    B -- waiting on network/disk --> C{Library is async?}
    C -- yes --> D[asyncio + Semaphore]
    C -- no --> E[ThreadPoolExecutor]
    B -- computing in Python --> F{Can it be vectorised?}
    F -- yes --> G[pandas / Polars / DuckDB]
    F -- no --> H[ProcessPoolExecutor]
\`\`\`
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-conc-x-model',
          prompt: 'You must parse 2 GB of JSON-heavy log files using pure-Python code. Which approach most likely gives a speed-up on a 4-core laptop?',
          options: [
            'A ThreadPoolExecutor with 4 threads',
            'asyncio with 4 tasks',
            'A ProcessPoolExecutor with 4 workers (each handling different files)',
            'Nothing helps; Python cannot use multiple cores',
          ],
          answer: 2,
          explanation: 'Pure-Python CPU work is serialised by the GIL in threads and asyncio. Separate processes each have their own interpreter and can use separate cores.',
          tags: ['python-concurrency', 'gil'],
        },
        {
          kind: 'truefalse',
          id: 'p2-conc-x-io',
          prompt: 'Threads can speed up many blocking HTTP requests even though CPython has a GIL.',
          answer: true,
          explanation: 'The GIL is released while a thread waits on network I/O, so other threads run in the meantime.',
          tags: ['python-concurrency', 'gil'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Threads: read-only code for your own machine

Threads and processes cannot run in this browser sandbox: the Python runtime has a single thread and cannot start processes. The thread example below is therefore **read-only**; run it locally after \`uv add requests\`. (Even \`asyncio.to_thread\` does not help in the browser: there it calls your function directly on the event loop, one call after another, so nothing becomes concurrent.)

\`\`\`python
# Threads with a blocking client. max_workers is your concurrency limit.
from concurrent.futures import ThreadPoolExecutor, as_completed
import requests

def fetch(order_id: int) -> dict:
    r = requests.get(f"https://api.kestrel.example/v1/orders/{order_id}", timeout=10)
    r.raise_for_status()
    return r.json()

with ThreadPoolExecutor(max_workers=8) as pool:
    futures = {pool.submit(fetch, oid): oid for oid in range(1, 4001)}
    for fut in as_completed(futures):
        oid = futures[fut]
        try:
            record = fut.result()
        except requests.RequestException as exc:
            print("failed", oid, exc)      # collect failures; do not abort the batch
\`\`\`

## asyncio: one thread, and it does run here

asyncio needs no extra threads, so it works in the browser and the exercise below runs it for real. The mental model: one **event loop** runs many **coroutines**. A coroutine runs until it reaches an \`await\` on something slow, then hands control back so the loop can run another one while the first waits. \`await\` is the *only* place a switch happens, which is why one blocking call such as \`time.sleep(5)\` or \`requests.get(...)\` freezes **every** task.

\`\`\`python
import asyncio, time

async def call(i):
    await asyncio.sleep(0.1)          # stands in for a 100 ms HTTP call
    return i

async def main():
    t = time.perf_counter()
    for i in range(10):
        await call(i)                                          # one after another
    print("sequential:", round(time.perf_counter() - t, 2))    # about 1.0 s
    t = time.perf_counter()
    await asyncio.gather(*(call(i) for i in range(10)))        # all waiting at once
    print("gather:    ", round(time.perf_counter() - t, 2))    # about 0.1 s

asyncio.run(main())            # the entry point: module level, once
\`\`\`

Ten waits of 100 ms cost 1 s in a row and 0.1 s together. The same file runs unchanged on your laptop and in this browser, as long as \`asyncio.run(...)\` is called at module level (called *inside* a function it fails in the browser, whose event loop is already running).

The real-client version has the same shape. It is read-only because it needs the network (\`uv add httpx\`):

\`\`\`python
# asyncio: one thread, many waits. The semaphore caps in-flight requests.
import asyncio, httpx

async def fetch(client, sem, oid):
    async with sem:                                   # at most 20 at once
        r = await client.get(f"/v1/orders/{oid}", timeout=10)
        r.raise_for_status()
        return r.json()

async def main():
    sem = asyncio.Semaphore(20)
    async with httpx.AsyncClient(base_url="https://api.kestrel.example") as client:
        results = await asyncio.gather(*(fetch(client, sem, i) for i in range(1, 4001)),
                                       return_exceptions=True)   # failures come back as values
    return results

asyncio.run(main())
\`\`\`

### Where the semaphore goes when you retry

Capping concurrency is one \`async with sem:\`. The subtle part is **how much code sits inside it**. If the whole retry loop (attempt, sleep, attempt, sleep) is inside the \`with\`, a task that is merely *sleeping* between attempts keeps its slot. During a partner outage every slot ends up asleep in a back-off, nothing is in flight, and the job crawls although the API is idle. Acquire the semaphore **per attempt** and sleep outside it:

\`\`\`python
async def fetch_one(api, sem, order_id, attempts=3, backoff=0.5):
    for attempt in range(attempts):
        try:
            async with sem:                          # held only while a request is in flight
                return await api.get(order_id)
        except TransientApiError:
            if attempt == attempts - 1:
                raise                                # out of attempts: let the caller decide
        await asyncio.sleep(backoff * 2 ** attempt)  # back off WITHOUT holding a slot
\`\`\`

Only *transient* errors (503, 429, timeouts) are retried. A 404 raised by \`api.get\` propagates at once, because asking again cannot change the answer.

### gather, TaskGroup and timeouts

\`asyncio.gather(*coros)\` waits for all of them, but without \`return_exceptions=True\` the *first* exception is raised to you while the other tasks **keep running** in the background. With \`return_exceptions=True\` failures come back as ordinary values in the result list, which is what an ingestion job usually wants: record the failure, carry on. \`asyncio.TaskGroup\` (Python 3.11+) is the structured alternative: when one task fails, its siblings are cancelled and the errors arrive together as an \`ExceptionGroup\`. That fits "all or nothing", not "load what you can". Either way, bound the time: \`async with asyncio.timeout(30):\` (3.11+) cancels the block with \`TimeoutError\` when it overruns.

Three production rules: (1) **always bound concurrency** (\`max_workers\`, a semaphore); (2) **always set timeouts**, because a call without one can hang a worker forever; (3) **make the work idempotent**, because with parallel retries the same record may be written twice.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-conc-x-sem-retry',
          prompt: 'Each task retries a transient error with `await asyncio.sleep(backoff)`. Where should `async with sem:` go for the best throughput during an API outage?',
          options: [
            'Around the whole retry loop, so a task keeps its slot until it is done',
            'Around each single request attempt, with the back-off sleep outside it',
            'Around the sleep only',
            'Nowhere: retries do not need a semaphore',
          ],
          answer: 1,
          explanation: 'A sleeping task is not using the API, so it should not occupy a slot. If the sleep is inside the `with`, every slot ends up asleep during an outage and nothing is in flight. Without any semaphore the retries would be unbounded.',
          tags: ['python-asyncio', 'python-concurrency', 'python-retries'],
        },
        {
          kind: 'truefalse',
          id: 'p2-conc-x-gather',
          prompt: '`await asyncio.gather(a(), b())` (default arguments): when `a()` raises, `b()` is cancelled automatically.',
          answer: false,
          explanation: 'The first exception propagates to the awaiting code, but the other tasks keep running. Use `return_exceptions=True` to collect failures as values, or `asyncio.TaskGroup` when siblings should be cancelled.',
          tags: ['python-asyncio', 'python-concurrency'],
        },
        {
          kind: 'mcq',
          id: 'p2-conc-x-block',
          prompt: 'Inside an `async def` fetcher you call `time.sleep(1)` to wait before a retry. With 50 tasks running, what is the effect?',
          options: [
            'Only that task waits for 1 s',
            'The whole event loop is blocked for 1 s, so no task makes progress',
            'Python raises RuntimeWarning and skips the sleep',
            'Nothing: time.sleep is async-aware',
          ],
          answer: 1,
          explanation: '`time.sleep` blocks the single thread that runs the event loop. Use `await asyncio.sleep(...)`, which yields control to the other tasks while waiting.',
          tags: ['python-asyncio'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-conc-ex-async-fetch',
        title: 'Fetch orders concurrently with a semaphore and retries',
        difficulty: 'advanced',
        tags: ['python-asyncio', 'python-concurrency', 'python-retries', 'rate-limiting'],
        files: { 'sim_api.py': SIM_API_PY, ...ORDER_FILES },
        prompt: md`
The module \`sim_api.py\` (provided, read it in the file list) simulates a partner API on top of the JSON files in \`orders/\`. Its \`await api.get(order_id)\` really waits (\`latency\` seconds) and then returns the order dict, or raises \`TransientApiError\` (a 503 worth retrying) or \`NotFoundError\` (a 404 that is not). Order 1011 does not exist.

Implement two coroutines:

1. \`fetch_one(api, sem, order_id, attempts=3, backoff=0.01)\` returns the order. Retry **only** \`TransientApiError\`: at most \`attempts\` calls in total, awaiting \`asyncio.sleep(backoff * 2 ** n)\` after the n-th failed attempt (n = 0, 1, ...), and re-raise the last error when attempts run out. \`NotFoundError\` must propagate immediately. Hold the semaphore **only while a request is in flight**, not while sleeping.
2. \`fetch_all(api, ids, limit=4, attempts=3, backoff=0.01)\` runs all ids concurrently with at most \`limit\` requests in flight (create the \`asyncio.Semaphore\` inside) and returns \`(records, failures)\`: \`records\` maps id to order, \`failures\` maps id to the **class name** of the error (\`"TransientApiError"\` or \`"NotFoundError"\`). One failing id must not stop the others.

The starter works but is sequential. Call \`asyncio.run(...)\` at module level only (not inside a function), as in the starter.
`,
        starter: md`
import asyncio
import time

from sim_api import NotFoundError, SimApi, TransientApiError


async def fetch_one(api, sem, order_id, attempts=3, backoff=0.01):
    return await api.get(order_id)  # TODO: semaphore per attempt + retry transient errors


async def fetch_all(api, ids, limit=4, attempts=3, backoff=0.01):
    records, failures = {}, {}
    for order_id in ids:  # TODO: correct, but sequential and not limited by limit
        try:
            records[order_id] = await fetch_one(api, None, order_id, attempts, backoff)
        except (TransientApiError, NotFoundError) as exc:
            failures[order_id] = type(exc).__name__
    return records, failures


async def main():
    api = SimApi(latency=0.1, flaky={1003: 1}, missing={1011})
    started = time.perf_counter()
    records, failures = await fetch_all(api, list(range(1001, 1013)))
    print(len(records), "ok,", failures, f"in {time.perf_counter() - started:.2f}s, max in flight: {api.max_in_flight}")


asyncio.run(main())
`,
        hints: [
          'In `fetch_one`: \`for attempt in range(attempts):\` then \`try: async with sem: return await api.get(order_id)\` and \`except TransientApiError:\`. On the last attempt re-raise; otherwise fall out of the \`except\` and \`await asyncio.sleep(backoff * 2 ** attempt)\` **after** the \`async with\` block has ended.',
          'In `fetch_all`: create \`sem = asyncio.Semaphore(limit)\`, then write a small inner coroutine that calls \`fetch_one\` and returns \`(order_id, record, error_name)\`, catching \`TransientApiError\` and \`NotFoundError\` so one failure cannot cancel the rest.',
          'Run them together with \`results = await asyncio.gather(*(one(i) for i in ids))\`, then build the two dicts from \`results\`.',
          'If \`api.max_in_flight\` stays at 1 you are still awaiting one call at a time; if it reaches 12 the semaphore is missing or unused. The expected demo output is 11 ok with the failure \`{1011: "NotFoundError"}\` in well under a second.',
        ],
        solution: md`
import asyncio
import time

from sim_api import NotFoundError, SimApi, TransientApiError


async def fetch_one(api, sem, order_id, attempts=3, backoff=0.01):
    for attempt in range(attempts):
        try:
            async with sem:  # a slot is held only while a request is in flight
                return await api.get(order_id)
        except TransientApiError:
            if attempt == attempts - 1:
                raise
        await asyncio.sleep(backoff * 2 ** attempt)  # back off without holding a slot


async def fetch_all(api, ids, limit=4, attempts=3, backoff=0.01):
    sem = asyncio.Semaphore(limit)

    async def one(order_id):
        try:
            return order_id, await fetch_one(api, sem, order_id, attempts, backoff), None
        except (TransientApiError, NotFoundError) as exc:
            return order_id, None, type(exc).__name__

    results = await asyncio.gather(*(one(order_id) for order_id in ids))
    records = {oid: rec for oid, rec, err in results if err is None}
    failures = {oid: err for oid, rec, err in results if err is not None}
    return records, failures


async def main():
    api = SimApi(latency=0.1, flaky={1003: 1}, missing={1011})
    started = time.perf_counter()
    records, failures = await fetch_all(api, list(range(1001, 1013)))
    print(len(records), "ok,", failures, f"in {time.perf_counter() - started:.2f}s, max in flight: {api.max_in_flight}")


asyncio.run(main())
`,
        solutionExplanation: md`
**Why it is fast:** \`gather\` starts one coroutine per id, and each \`await api.get(...)\` hands control back to the loop while it waits, so up to \`limit\` simulated requests overlap. Twelve calls of 0.1 s take about 0.3 s with four slots (three waves) instead of 1.2 s in a row, which is exactly what the timing test measures. The semaphore is the *bound*: without it all twelve would be in flight at once (\`max_in_flight == 12\`), which is how real jobs get 429 responses.

**Why the semaphore sits inside the attempt loop:** the back-off \`sleep\` is outside the \`async with\`, so a task waiting to retry does not keep a slot. The slot-release test checks the order requests start in: with one slot, the retry of order 1001 must start *after* the other orders have used the slot during its back-off.

**Error handling:** only \`TransientApiError\` is retried and the last error is re-raised, so the caller sees why the id finally failed; \`NotFoundError\` is not caught in \`fetch_one\` and therefore costs a single call. \`fetch_all\` turns each outcome into a value (\`records\` / \`failures\`), so one bad id never cancels its siblings, the same effect as \`gather(..., return_exceptions=True)\` but with the failure class name kept for the report.
`,
        tests: [
          { name: 'all orders are fetched and the limit is respected', code: md`
import asyncio
from sim_api import SimApi
api = SimApi(latency=0.05)
ids = list(range(1001, 1011)) + [1012]
records, failures = asyncio.run(fetch_all(api, ids, limit=4))
assert failures == {}, failures
assert sorted(records) == sorted(ids), sorted(records)
import json
with open("orders/1003.json") as f:
    assert records[1003] == json.load(f), records[1003]
assert api.max_in_flight == 4, f"expected exactly 4 requests in flight at the peak (the limit), saw {api.max_in_flight}"
` },
          { name: 'real concurrency: 12 calls of 0.1 s finish far faster than one after another', code: md`
import asyncio, time
from sim_api import SimApi
api = SimApi(latency=0.1)
ids = list(range(1001, 1011)) + [1012, 1001]
t0 = time.perf_counter()
records, failures = asyncio.run(fetch_all(api, ids, limit=4))
elapsed = time.perf_counter() - t0
assert len(api.log) == 12 and not failures
assert elapsed < 0.8, f"took {elapsed:.2f}s; 12 sequential calls take 1.2 s, with 4 slots about 0.3 s"
` },
          { name: 'a transient error is retried until it works', code: md`
import asyncio
from sim_api import SimApi
api = SimApi(latency=0.01, flaky={1003: 2, 1005: 1})
records, failures = asyncio.run(fetch_all(api, [1001, 1003, 1005], limit=2, attempts=3))
assert failures == {} and sorted(records) == [1001, 1003, 1005], (records, failures)
assert api.calls == {1001: 1, 1003: 3, 1005: 2}, api.calls
` },
          { name: 'gives up after the given number of attempts, others unaffected', code: md`
import asyncio
from sim_api import SimApi
api = SimApi(latency=0.01, flaky={1004: 99})
ids = [1001, 1002, 1003, 1004, 1005]
records, failures = asyncio.run(fetch_all(api, ids, limit=3, attempts=3))
assert failures == {1004: "TransientApiError"}, failures
assert api.calls[1004] == 3, f"expected exactly 3 attempts, got {api.calls[1004]}"
assert sorted(records) == [1001, 1002, 1003, 1005], sorted(records)
` },
          { name: 'a 404 is reported and never retried', code: md`
import asyncio
from sim_api import SimApi
api = SimApi(latency=0.01, missing={1011})
records, failures = asyncio.run(fetch_all(api, [1001, 1011, 1012], limit=2, attempts=4))
assert failures == {1011: "NotFoundError"}, failures
assert api.calls[1011] == 1, f"a 404 must not be retried, saw {api.calls[1011]} calls"
assert sorted(records) == [1001, 1012]
` },
          { name: 'the semaphore slot is released while backing off', code: md`
import asyncio
from sim_api import SimApi
api = SimApi(latency=0.05, flaky={1001: 1})
records, failures = asyncio.run(fetch_all(api, [1001, 1002, 1003], limit=1, attempts=2, backoff=0.3))
assert not failures and sorted(records) == [1001, 1002, 1003]
assert api.log == [1001, 1002, 1003, 1001], f"requests started in this order: {api.log}; with the slot released during the back-off the others go first"
` },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## Rate limiting: staying under the quota

A worker pool limits *how many requests are running*; an API quota limits *how many you may start per second* (for example "10 requests/second, bursts up to 20"). They are different limits. The standard tool is the **token bucket**:

- A bucket holds up to \`capacity\` tokens (the burst allowance).
- Tokens refill continuously at \`rate\` per second, never beyond capacity.
- Each request takes one token; with no token available you must **wait** (or fail fast).

\`\`\`python
import time

class TokenBucket:
    def __init__(self, rate, capacity, clock=time.monotonic):
        self.rate, self.capacity, self.clock = rate, capacity, clock
        self.tokens = capacity
        self.updated = clock()
\`\`\`

Note the injected \`clock\` argument. Real code uses \`time.monotonic\` (a clock that never jumps backwards, unlike wall-clock time), but tests pass a fake clock they control, so the test is **fast and deterministic** — no \`sleep\` calls. This is *dependency injection for time*, a technique you will use constantly when testing pipelines.

Also honour the server: when you get \`429\` with a \`Retry-After\` header, wait at least that long (you met this in the HTTP lesson) — the server knows its own load better than your static limit.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-conc-ex-token-bucket',
        title: 'Implement a token-bucket rate limiter',
        difficulty: 'intermediate',
        tags: ['python-concurrency', 'rate-limiting', 'python-classes'],
        prompt: md`
Complete the \`TokenBucket\` class.

- \`TokenBucket(rate, capacity, clock)\`: starts **full** (\`capacity\` tokens). \`clock()\` returns the current time in seconds.
- \`try_acquire(n=1) -> bool\`: first refill (\`elapsed * rate\` tokens, capped at \`capacity\`), then if at least \`n\` tokens are available consume them and return \`True\`, otherwise consume nothing and return \`False\`.
- \`wait_time(n=1) -> float\`: after refilling, return \`0.0\` if \`n\` tokens are available, else the seconds until they will be (\`(n - tokens) / rate\`). It must **not** consume tokens.
- Raise \`ValueError\` if \`n\` is larger than \`capacity\` (it could never succeed).
`,
        starter: md`
import time


class TokenBucket:
    def __init__(self, rate, capacity, clock=time.monotonic):
        self.rate = rate
        self.capacity = capacity
        self.clock = clock
        self.tokens = capacity
        self.updated = clock()

    def _refill(self):
        pass  # TODO: add elapsed * rate tokens, cap at capacity, update self.updated

    def try_acquire(self, n=1):
        return True  # TODO

    def wait_time(self, n=1):
        return 0.0  # TODO
`,
        hints: [
          'In `_refill`: `now = self.clock()`, `elapsed = now - self.updated`, then `self.tokens = min(self.capacity, self.tokens + elapsed * self.rate)` and `self.updated = now`.',
          'Both public methods start by validating `n > self.capacity` (raise ValueError) and calling `self._refill()`.',
          '`try_acquire`: `if self.tokens >= n: self.tokens -= n; return True` else `return False`.',
          '`wait_time`: return `0.0` when enough tokens, otherwise `(n - self.tokens) / self.rate`. Do not change `self.tokens` there.',
        ],
        solution: md`
import time


class TokenBucket:
    def __init__(self, rate, capacity, clock=time.monotonic):
        self.rate = rate
        self.capacity = capacity
        self.clock = clock
        self.tokens = capacity
        self.updated = clock()

    def _refill(self):
        now = self.clock()
        elapsed = now - self.updated
        self.tokens = min(self.capacity, self.tokens + elapsed * self.rate)
        self.updated = now

    def _check(self, n):
        if n > self.capacity:
            raise ValueError("n exceeds bucket capacity")

    def try_acquire(self, n=1):
        self._check(n)
        self._refill()
        if self.tokens >= n:
            self.tokens -= n
            return True
        return False

    def wait_time(self, n=1):
        self._check(n)
        self._refill()
        if self.tokens >= n:
            return 0.0
        return (n - self.tokens) / self.rate
`,
        solutionExplanation: md`
The bucket never uses a timer or thread: it **lazily refills** from elapsed time whenever it is asked, which is why it needs no background work and is trivially testable with a fake clock. Capping with \`min(capacity, ...)\` prevents a long idle period from creating an unbounded burst. \`wait_time\` lets a caller sleep for exactly the needed time (\`time.sleep(bucket.wait_time())\`) rather than polling. In a threaded program you would protect \`tokens\` with a \`threading.Lock\`; asyncio code, being single-threaded between awaits, does not need one.
`,
        tests: [
          { name: 'starts full and allows a burst', code: 't = [0.0]\nb = TokenBucket(rate=2, capacity=3, clock=lambda: t[0])\nassert [b.try_acquire() for _ in range(4)] == [True, True, True, False], "3 tokens at start, the 4th request is refused"' },
          { name: 'refills over time', code: 't = [0.0]\nb = TokenBucket(rate=2, capacity=3, clock=lambda: t[0])\nfor _ in range(3): b.try_acquire()\nt[0] = 0.5   # 0.5s * 2/s = 1 token\nassert b.try_acquire() is True\nassert b.try_acquire() is False' },
          { name: 'never exceeds capacity', code: 't = [0.0]\nb = TokenBucket(rate=10, capacity=2, clock=lambda: t[0])\nt[0] = 100.0\nassert b.try_acquire() and b.try_acquire() and not b.try_acquire(), "idle time must not create more than capacity tokens"' },
          { name: 'wait_time is exact and does not consume', code: 't = [0.0]\nb = TokenBucket(rate=4, capacity=2, clock=lambda: t[0])\nb.try_acquire(2)\nassert abs(b.wait_time(1) - 0.25) < 1e-9, b.wait_time(1)\nassert abs(b.wait_time(1) - 0.25) < 1e-9, "calling wait_time twice must give the same answer"\nt[0] = 0.25\nassert b.wait_time(1) == 0.0' },
          { name: 'multi-token requests are all-or-nothing', code: 't = [0.0]\nb = TokenBucket(rate=1, capacity=5, clock=lambda: t[0])\nassert b.try_acquire(4)\nassert b.try_acquire(2) is False\nassert b.try_acquire(1) is True, "a refused request must not consume tokens"' },
          { name: 'request larger than capacity is an error', code: 'b = TokenBucket(rate=1, capacity=2, clock=lambda: 0.0)\ntry:\n    b.try_acquire(3)\n    raise AssertionError("expected ValueError")\nexcept ValueError:\n    pass' },
        ],
      },
    },
  ],
  commonMistakes: [
    'Using threads to speed up pure-Python CPU work and seeing no improvement because of the GIL.',
    'Unbounded fan-out (one task per record) that triggers 429s or exhausts sockets.',
    'Calling time.sleep inside async code, which blocks the whole event loop; use await asyncio.sleep.',
    'No timeouts on network calls, so one stuck request hangs the pool forever.',
    'Sharing mutable state between threads without a lock.',
    'Holding the semaphore across the whole retry loop, so sleeping tasks occupy slots and an outage stalls the job.',
    'Using gather without return_exceptions and assuming the other tasks were cancelled when one failed.',
  ],
  troubleshooting: [
    { problem: 'RuntimeError: asyncio.run() cannot be called from a running event loop', fix: 'You are already inside a loop (a notebook, or an async framework). await the coroutine instead of calling asyncio.run().' },
    { problem: 'ProcessPoolExecutor fails with "Can\'t pickle local object"', fix: 'Worker functions and their arguments must be importable top-level objects; move the function to module level.' },
    { problem: 'asyncio.run() cannot be called from a running event loop in the browser exercise', fix: 'asyncio.run(main()) is rewritten to an await only at module level (also inside if/try/with/for). Inside a function, make the caller async and await the coroutine instead.' },
    { problem: 'Everything is correct but the async job is as slow as the sequential one', fix: 'Something blocks the event loop (time.sleep, requests.get, a CPU-heavy loop) or you await each call in a for loop instead of gathering them. Print api.max_in_flight or time the batch to see the real overlap.' },
    { problem: 'The pool is running but the API still answers 429', fix: 'Limiting workers is not limiting request rate. Add a token bucket and honour Retry-After.' },
  ],
  references: [
    { title: 'concurrent.futures — Launching parallel tasks', url: 'https://docs.python.org/3/library/concurrent.futures.html', publisher: PY },
    { title: 'asyncio — Asynchronous I/O', url: 'https://docs.python.org/3/library/asyncio.html', publisher: PY },
    { title: 'asyncio synchronization primitives (Semaphore)', url: 'https://docs.python.org/3/library/asyncio-sync.html', publisher: PY },
    { title: 'Coroutines and Tasks (TaskGroup, gather)', url: 'https://docs.python.org/3/library/asyncio-task.html', publisher: PY },
    { title: 'Python support for free-threading', url: 'https://docs.python.org/3/howto/free-threading-python.html', publisher: PY },
    { title: 'HTTPX async client', url: 'https://www.python-httpx.org/async/', publisher: 'Encode' },
  ],
};
