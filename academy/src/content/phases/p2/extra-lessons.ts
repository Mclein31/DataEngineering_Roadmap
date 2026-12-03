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

/* ================= Validation, dead-letter quarantine & CLI ================= */
export const validationCliLesson: Lesson = {
  id: 'p2-validation-cli',
  title: 'Validating Records, Quarantining Bad Rows and Building a CLI',
  summary: 'Enforce a data contract on incoming rows, route failures to a dead-letter list with reasons, and expose the job through a safe argparse command line.',
  minutes: 60,
  tier: 'browser',
  objectives: [
    'Explain why ingestion code validates at the boundary and what a dead-letter (quarantine) store is for.',
    'Write a row validator that returns every problem, not just the first one.',
    'Know what Pydantic v2 adds in production (types, coercion, JSON Schema) and when a hand-written validator is enough.',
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

Hand-written validators are fine for a handful of rules and teach you what is happening. In real projects most Python teams use **Pydantic v2** (pip/uv package \`pydantic\`), which turns the rules into a typed class:

\`\`\`python
from decimal import Decimal
from typing import Literal
from pydantic import BaseModel, EmailStr, Field, ValidationError   # EmailStr needs: uv add "pydantic[email]"

class Order(BaseModel):
    order_id: int = Field(gt=0)
    email: EmailStr
    amount: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    country: Literal["DE", "FR", "ES", "UK"]

try:
    Order.model_validate({"order_id": "1001", "email": "ana@example.com", "amount": "19.90", "country": "DE"})
except ValidationError as exc:
    print(exc.errors())          # list of dicts: loc, msg, type — one entry per failing field
\`\`\`

Key facts: in the default (**lax**) mode Pydantic *coerces* compatible values (\`"1001"\` becomes \`1001\`), while \`strict=True\` refuses; \`model_validate\` takes a dict, \`model_validate_json\` takes JSON text, \`ValidationError.errors()\` lists every failing field (the same "collect all errors" behaviour you just designed by hand), and \`Order.model_json_schema()\` emits a JSON Schema that doubles as documentation for a data contract. It is a package, not part of the standard library, so the exercises in this browser sandbox implement the same idea by hand; the structure transfers directly. Settings can come from environment variables with the companion \`pydantic-settings\` package (\`BaseSettings\`), which is how production jobs read the database URL without hard-coding secrets.

**When *not* to use it:** validating millions of rows per second row-by-row in pure Python is slow even with Pydantic's Rust core; for bulk columnar validation use vectorised checks in pandas/Polars/DuckDB SQL (\`WHERE amount < 0\`) and keep Pydantic for API payloads, configuration and smaller feeds.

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
    { problem: 'ModuleNotFoundError: No module named pydantic', fix: 'Pydantic is a third-party package: uv add pydantic (add "pydantic[email]" for EmailStr). It is not available in the browser sandbox exercises.' },
  ],
  references: [
    { title: 'argparse — Parser for command-line options', url: 'https://docs.python.org/3/library/argparse.html', publisher: PY },
    { title: 'Pydantic v2 documentation', url: 'https://docs.pydantic.dev/latest/', publisher: 'Pydantic' },
    { title: 'Pydantic Settings', url: 'https://docs.pydantic.dev/latest/concepts/pydantic_settings/', publisher: 'Pydantic' },
    { title: 'sys.exit and exit status', url: 'https://docs.python.org/3/library/sys.html#sys.exit', publisher: PY },
  ],
};

/* ================= Concurrency & rate limiting ================= */
export const concurrencyLesson: Lesson = {
  id: 'p2-concurrency-rate-limits',
  title: 'Concurrency for Ingestion: Threads, asyncio, Processes and Rate Limits',
  summary: 'Pick the right concurrency model for I/O-bound API pulls versus CPU-bound parsing, and respect API quotas with a token-bucket rate limiter.',
  minutes: 65,
  tier: 'browser',
  objectives: [
    'Distinguish I/O-bound from CPU-bound work and explain what the GIL does and does not limit.',
    'Choose between threads, asyncio and multiprocessing for a given ingestion task.',
    'Write a ThreadPoolExecutor fan-out and an asyncio gather with a semaphore (as code to run locally).',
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
## Threads and asyncio in practice (run these locally)

These need a network and, for asyncio, an async HTTP client, so they are not run in the browser sandbox; the patterns are what matters.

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

Three production rules: (1) **always bound concurrency** (\`max_workers\`, a semaphore); (2) **always set timeouts** — a call without one can hang a worker forever; (3) **make the work idempotent**, because with parallel retries the same record may be written twice. Since Python 3.11, \`asyncio.TaskGroup\` is the structured alternative to \`gather\`: if one task fails, its siblings are cancelled and the errors are raised together as an \`ExceptionGroup\`.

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
  ],
  troubleshooting: [
    { problem: 'RuntimeError: asyncio.run() cannot be called from a running event loop', fix: 'You are already inside a loop (a notebook, or an async framework). await the coroutine instead of calling asyncio.run().' },
    { problem: 'ProcessPoolExecutor fails with "Can\'t pickle local object"', fix: 'Worker functions and their arguments must be importable top-level objects; move the function to module level.' },
    { problem: 'The pool is running but the API still answers 429', fix: 'Limiting workers is not limiting request rate. Add a token bucket and honour Retry-After.' },
  ],
  references: [
    { title: 'concurrent.futures — Launching parallel tasks', url: 'https://docs.python.org/3/library/concurrent.futures.html', publisher: PY },
    { title: 'asyncio — Asynchronous I/O', url: 'https://docs.python.org/3/library/asyncio.html', publisher: PY },
    { title: 'Coroutines and Tasks (TaskGroup, gather)', url: 'https://docs.python.org/3/library/asyncio-task.html', publisher: PY },
    { title: 'Python support for free-threading', url: 'https://docs.python.org/3/howto/free-threading-python.html', publisher: PY },
    { title: 'HTTPX async client', url: 'https://www.python-httpx.org/async/', publisher: 'Encode' },
  ],
};
