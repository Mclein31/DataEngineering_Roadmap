import type { LessonBlock, Reference } from '../../types';
import { md } from './md';

/* ---------------- Dates & time zones ---------------- */
export const datesBlocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## Why time bugs are the most expensive bugs in data engineering

Most data bugs break loudly. Time bugs break *quietly*: totals are off by 3% on the day clocks change, an order placed at 23:30 in Berlin lands in "tomorrow" in the warehouse, a nightly job runs twice in autumn. Because dashboards are grouped by day, a few hours of offset moves real revenue between reports — and nobody notices until finance reconciles.

Three ideas prevent almost all of it:

1. **Store instants in UTC, convert only for display.** An *instant* is one unambiguous moment ("the order was placed at 2026-10-25 00:30 UTC"). Local wall-clock time ("12:30 am in Berlin") is a human presentation that depends on a place and a rule set that politicians can change.
2. **Never mix naive and aware datetimes.** A *naive* datetime has no \`tzinfo\`; Python cannot tell where it is. An *aware* one carries its zone. Comparing them raises \`TypeError\` — a gift, because the silent alternative is a wrong answer.
3. **Bucket (group into days) in the business's zone, not UTC.** "Orders per day" for a German shop means German days, so convert the UTC instant to \`Europe/Berlin\` *then* take the date.

### Daylight-saving time (DST) traps

Twice a year a local clock jumps. In Berlin on **2026-03-29** 02:00 becomes 03:00: the local times 02:00–02:59 **do not exist**. On **2026-10-25** 03:00 becomes 02:00: the times 02:00–02:59 happen **twice**. That means a local time string alone can be *nonexistent* or *ambiguous*, which is why you store the UTC instant.

\`\`\`python
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

berlin = ZoneInfo("Europe/Berlin")

# 1. A day is not always 24 hours in local time
start = datetime(2026, 10, 25, 0, 0, tzinfo=berlin)
end   = datetime(2026, 10, 26, 0, 0, tzinfo=berlin)
print(end - start)                                   # 1 day, 0:00:00  (wall-clock arithmetic)
print(end.astimezone(timezone.utc) - start.astimezone(timezone.utc))   # 1 day, 1:00:00 (25 real hours)

# 2. The repeated hour: 'fold' says which of the two occurrences
first  = datetime(2026, 10, 25, 2, 30, tzinfo=berlin, fold=0)   # still summer time (UTC+2)
second = datetime(2026, 10, 25, 2, 30, tzinfo=berlin, fold=1)   # winter time (UTC+1)
print(first.astimezone(timezone.utc), second.astimezone(timezone.utc))
# 2026-10-25 00:30:00+00:00  2026-10-25 01:30:00+00:00
\`\`\`

Notice the first result: Python's *same-zone* subtraction ignores the offset change (it subtracts wall-clock fields), while converting to UTC first gives the true elapsed time. **Do durations in UTC.** For "same time tomorrow" calendar logic, wall-clock arithmetic is what you want; for "how long did the job take", it is wrong.

\`\`\`mermaid
flowchart LR
    A[Source string<br/>'2026-10-25T02:30:00+02:00'] --> B[Parse to aware datetime]
    B --> C[Convert to UTC<br/>store this]
    C --> D[Convert to business zone<br/>Europe/Berlin]
    D --> E[Take .date for the daily bucket]
\`\`\`
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p2-dates-x-dst',
        prompt: 'In Berlin the clocks go back from 03:00 to 02:00 on 2026-10-25. What is true of the local time 02:30 that night?',
        options: [
          'It does not exist',
          'It happens twice, so a local string alone is ambiguous',
          'It happens once, in winter time only',
          'Python always picks the first occurrence and nothing can go wrong',
        ],
        answer: 1,
        explanation: 'The hour 02:00–02:59 is repeated. \`fold=0/1\` selects the occurrence, but the robust solution is to store UTC instants.',
        tags: ['python-datetime', 'timezones'],
      },
      {
        kind: 'truefalse',
        id: 'p2-dates-x-duration',
        prompt: 'To measure how long a job really took, subtract two aware datetimes after converting both to UTC.',
        answer: true,
        explanation: 'UTC has no DST jumps, so the difference is true elapsed time. Subtracting datetimes in the same local zone uses wall-clock fields and can be off by an hour.',
        tags: ['python-datetime', 'timezones'],
      },
    ],
  },
  {
    type: 'text',
    md: md`
## Messy inputs: parsing strategy and event time vs processing time

Real feeds mix formats: \`2026-11-02T13:30:00Z\`, \`02/11/2026 13:30\` (is that 2 November or 11 February?), epoch seconds, epoch milliseconds. A reliable ingestion function does four things:

- **Tries formats in a fixed, documented order** and records which one matched (so you can see when a source changes format).
- **Refuses ambiguity.** If \`02/11/2026\` can be read two ways, pick the source's documented convention in config; do not guess per row.
- **Treats naive input explicitly:** attach the zone the *source system* documents (\`.replace(tzinfo=ZoneInfo("America/New_York"))\`), never your laptop's zone.
- **Quarantines unparseable values** instead of crashing the whole file (see the validation lesson).

Epoch numbers hide a classic bug: \`1730554200\` is seconds, \`1730554200000\` is milliseconds. If you feed milliseconds to \`datetime.fromtimestamp\` you get \`ValueError: year 56800 is out of range\`. A cheap guard: values above \`1e11\` are milliseconds.

\`\`\`python
def parse_epoch(value: int | float) -> datetime:
    seconds = value / 1000 if value > 1e11 else value
    return datetime.fromtimestamp(seconds, tz=timezone.utc)
\`\`\`

(Always pass \`tz=\`: the older \`utcfromtimestamp\` returns a *naive* datetime and is deprecated since Python 3.12.)

### Event time vs processing time

Every record has two clocks: **event time** (when the thing happened — the customer clicked at 23:59) and **processing time** (when your pipeline saw it — 00:03). If you bucket by processing time, a click at 23:59 is counted in tomorrow's report whenever the pipeline is late, and re-running the job on a different day gives different answers. Bucket by event time, keep processing time (\`loaded_at\`) as a separate column for freshness checks, and allow for **late-arriving data** by reprocessing a few recent days (the same lookback idea used in incremental dbt models in Phase 7).

### How a data team uses this

The Kestrel Goods analytics team standardised on three columns for every table: \`event_ts_utc\` (timestamptz), \`loaded_at_utc\`, and \`business_date\` (derived once in \`Europe/Berlin\`). After a DST weekend produced a 1-hour hole in a hourly revenue chart, they added a unit test that feeds the transition dates through the pipeline — the best cheap protection is a test fixture containing the awkward days (the two DST changes, 29 February, 31 December, midnight UTC).

> **pandas note:** \`pd.to_datetime(series, utc=True)\` parses to UTC in one step and gives \`datetime64[ns, UTC]\` (pandas 3 may infer microsecond or other resolutions); \`series.dt.tz_convert("Europe/Berlin").dt.date\` gives the business date.
`,
  },
  {
    type: 'callout',
    tone: 'mistake',
    title: 'datetime.now() and utcnow() in pipelines',
    md: md`\`datetime.now()\` returns a naive local time, so the same job gives different results on your laptop and a UTC server. \`datetime.utcnow()\` is naive too and deprecated since Python 3.12. Use \`datetime.now(timezone.utc)\` — and in orchestrated jobs use the run's logical date, not the wall clock, so re-runs are repeatable.`,
  },
];
export const datesMistakes = [
  'Subtracting two datetimes in a DST zone and treating the result as elapsed time.',
  'Feeding epoch milliseconds to fromtimestamp without dividing by 1000.',
  'Bucketing by processing time so a late pipeline moves yesterday\'s sales into today.',
];

/* ---------------- Generators & large files ---------------- */
export const generatorsBlocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## Building a streaming pipeline: read → parse → validate → batch → load

A single generator is neat; the real power is **chaining** them so each record flows through every stage one at a time. Think of a conveyor belt in a warehouse: each station touches one parcel, and the belt never holds the whole day's shipments at once.

\`\`\`python
import csv, json
from itertools import batched          # Python 3.12+
from typing import Iterator

def read_rows(path: str) -> Iterator[dict]:
    with open(path, newline="", encoding="utf-8") as f:
        yield from csv.DictReader(f)

def parse(rows: Iterator[dict]) -> Iterator[dict]:
    for r in rows:
        yield {**r, "amount": float(r["amount"])}

def only_valid(rows: Iterator[dict]) -> Iterator[dict]:
    for r in rows:
        if r["amount"] >= 0:
            yield r

def load(batches: Iterator[tuple[dict, ...]]) -> int:
    total = 0
    for batch in batches:                # e.g. one INSERT of 1,000 rows
        total += len(batch)
    return total

pipeline = batched(only_valid(parse(read_rows("orders.csv"))), 1_000)
print(load(pipeline))
\`\`\`

Nothing is read until \`load\` pulls from the end of the chain (this is *lazy evaluation*), and memory holds roughly one batch (1,000 rows), whether the file has ten thousand lines or fifty million. **Why batch at all?** Databases are much faster with one multi-row insert than a thousand single inserts (each has network and transaction overhead), but a single giant insert can exhaust memory or time out. A batch of 1,000–10,000 rows is the usual compromise.

### NDJSON: the streaming-friendly JSON

A normal JSON file is one big array — you must parse it entirely before using any of it. **NDJSON** (newline-delimited JSON, also called JSON Lines) puts one JSON object per line, so you can stream it exactly like a CSV and append to it safely, even when a process dies mid-write (you lose at most the last, partial line).

\`\`\`python
def read_ndjson(path):
    with open(path, encoding="utf-8") as f:
        for lineno, line in enumerate(f, start=1):
            line = line.strip()
            if not line:
                continue
            try:
                yield json.loads(line)
            except json.JSONDecodeError as exc:
                # a bad line should not kill a 10-million-row job
                print(f"skipping line {lineno}: {exc.msg}")
\`\`\`

### Generator gotchas (each one has cost somebody an afternoon)

- **Single use.** Once exhausted, a generator yields nothing, silently. \`rows = parse(...); n = sum(1 for _ in rows); list(rows)\` returns \`[]\`. If you need two passes, re-create it or write to disk.
- **Errors surface late.** Because nothing runs until consumed, an exception in stage 2 appears inside stage 5's loop; read the traceback bottom-to-top.
- **Resources.** A generator holding an open file keeps it open until exhausted or garbage-collected; wrap the consumption in \`contextlib.closing\` or use \`with\` inside the generator as above.
- **pandas has streaming too:** \`pd.read_csv(path, chunksize=100_000)\` returns an iterator of DataFrames — the same idea at a coarser grain, with vectorised speed per chunk. For aggregation across chunks, keep a running dictionary/Counter, not a list of chunks.

\`\`\`mermaid
flowchart LR
    F[(orders.csv)] --> R[read_rows]
    R --> P[parse]
    P --> V[only_valid]
    V --> B["batched(1000)"]
    B --> L[(database)]
\`\`\`
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p2-gen-x-lazy',
        prompt: 'You build \`rows = parse(read_rows("big.csv"))\` and nothing else. How many lines of the file has Python read at that point?',
        options: ['All of them', 'Exactly one', 'None — generators run only when consumed', 'Half, to estimate the size'],
        answer: 2,
        explanation: 'Calling a generator function only creates the generator object. The body (and file reading) starts at the first \`next()\`.',
        tags: ['python-generators'],
      },
      {
        kind: 'truefalse',
        id: 'p2-gen-x-reuse',
        prompt: 'After iterating a generator to the end once, iterating it again yields all items again.',
        answer: false,
        explanation: 'Generators are single-use; a second loop sees an empty sequence and raises no error — a classic silent bug.',
        tags: ['python-generators'],
      },
    ],
  },
  {
    type: 'callout',
    tone: 'tip',
    title: 'Measure before you stream',
    md: md`Streaming adds code complexity. A 50 MB CSV on a 16 GB laptop is happily loaded into pandas. Reach for generators when the file is larger than roughly a quarter of your RAM (on the 8 GB laptop, that is ~2 GB), when records arrive continuously, or when you want to start writing output before the input finishes.`,
  },
];
export const generatorsMistakes = [
  'Reusing an exhausted generator and getting an empty result without any error.',
  'Wrapping a streaming pipeline in list() "just to check" and loading the whole file into memory.',
];

/* ---------------- Code style & ETL structure ---------------- */
export const styleBlocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## Let tools enforce style: ruff, mypy and configuration in pyproject.toml

Code reviews should discuss design, not whitespace. The modern toolbox is small, fast and configured in one file, \`pyproject.toml\`:

| Tool | Job | Command |
|---|---|---|
| **ruff** | linter (finds bugs and smells) **and** formatter (replaces black, isort, flake8) | \`uv run ruff check .\` · \`uv run ruff format .\` |
| **mypy** (or pyright) | static type checker: finds \`None\` handling bugs and wrong argument types *without running code* | \`uv run mypy src/\` |
| **pytest** | behaviour tests | \`uv run pytest\` |

\`\`\`toml
[tool.ruff]
line-length = 100
target-version = "py312"

[tool.ruff.lint]
select = ["E", "F", "I", "B", "UP"]   # pycodestyle, pyflakes, isort, bugbear, pyupgrade

[tool.mypy]
python_version = "3.12"
strict = true
\`\`\`

**Why lint at all?** Ruff's \`B\` (bugbear) rules catch the mutable-default-argument trap from the functions lesson; \`F\` catches unused imports and undefined names; \`UP\` modernises old syntax. One catch before the pipeline runs is worth ten after. **Why a type checker?** Consider \`def total(rows: list[dict]) -> float\` returning \`None\` on an early exit: mypy reports it immediately, while the runtime error would appear in production at 3 a.m. Start with non-strict mypy on new code and tighten gradually — "strict on day one" on an old codebase produces hundreds of errors and gets abandoned.

### Make them automatic

Humans forget, CI does not. A **pre-commit hook** (\`pre-commit\` or \`prek\`) runs ruff before each commit locally; a GitHub Actions job runs the same three commands on every pull request (Phase 7 builds that workflow). The rule of thumb: *if a check is not automated it will eventually be skipped.*

## Modern Python features worth using

- **Python 3.12:** the \`type\` statement (\`type Row = dict[str, str | int]\`) and PEP 695 generics (\`def first[T](xs: list[T]) -> T\`); more precise f-string parsing (nested quotes allowed); \`itertools.batched\`.
- **Python 3.13 (Oct 2024):** a better interactive REPL; *experimental* free-threaded (no-GIL) and JIT builds — interesting, not yet something to depend on in production pipelines.
- **Python 3.14 (Oct 2025):** deferred evaluation of annotations, template strings (t-strings), and officially supported free-threaded builds.
- **Python 3.15 (Oct 2026, the latest stable release as of December 2026):** explicit lazy imports (PEP 810), a built-in \`frozendict\` (PEP 814), UTF-8 as the default text encoding, and a sampling profiler in the new \`profiling\` package. This course's labs use 3.12, which every library here supports; move up when your dependencies do. Check the "What's new" page of the version you deploy; **pin the interpreter** in \`.python-version\` and \`requires-python\` so laptops and CI agree.

A habit that pays off: when a tutorial uses \`from typing import List, Optional\`, translate it to modern \`list[str]\` and \`str | None\`. Both work, but the modern form is shorter and is what ruff's \`UP\` rules will suggest.

### Idempotent ETL structure revisited

The ETL skeleton from this lesson has one property worth stating explicitly: **run it twice, get the same result**. Write output to a temporary file and rename it atomically (\`os.replace\`), key database writes on a business key (upsert), and take the date window as an argument rather than reading the clock. Those three habits turn a script into something an orchestrator can safely retry and backfill.
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p2-style-x-tools',
        prompt: 'Which tool catches \`def f(x: int) -> str: return x\` **without running the program**?',
        options: ['ruff format', 'pytest', 'mypy', 'pip'],
        answer: 2,
        explanation: 'A static type checker (mypy/pyright) compares the declared return type with the returned value. Formatters change layout; pytest only catches it if a test executes that path.',
        tags: ['python-typing', 'python-tooling'],
      },
      {
        kind: 'fill',
        id: 'p2-style-x-replace',
        prompt: 'To make a file write atomic, write a temporary file and then call \`os.___(tmp, final)\` so readers never see a half-written file.',
        answers: [['replace', 'rename']],
        explanation: '\`os.replace\` atomically swaps the file on the same filesystem; readers see either the old or the complete new version.',
        tags: ['python-files', 'idempotency'],
      },
    ],
  },
];
export const styleMistakes = [
  'Turning on mypy --strict for a whole legacy codebase at once, then giving up on typing.',
  'Relying on "I will run the linter before pushing" instead of automating it in CI.',
];
export const styleRefs: Reference[] = [
  { title: 'Ruff documentation', url: 'https://docs.astral.sh/ruff/', publisher: 'Astral' },
  { title: 'mypy documentation', url: 'https://mypy.readthedocs.io/en/stable/', publisher: 'mypy project' },
  { title: 'What\'s new in Python 3.13', url: 'https://docs.python.org/3/whatsnew/3.13.html', publisher: 'Python Software Foundation' },
  { title: 'What\'s new in Python 3.14', url: 'https://docs.python.org/3/whatsnew/3.14.html', publisher: 'Python Software Foundation' },
  { title: 'What\'s new in Python 3.15', url: 'https://docs.python.org/3/whatsnew/3.15.html', publisher: 'Python Software Foundation' },
];
export const generatorsRefs: Reference[] = [
  { title: 'itertools.batched', url: 'https://docs.python.org/3/library/itertools.html#itertools.batched', publisher: 'Python Software Foundation' },
  { title: 'pandas.read_csv (chunksize)', url: 'https://pandas.pydata.org/docs/reference/api/pandas.read_csv.html', publisher: 'pandas' },
];
export const datesRefs: Reference[] = [
  { title: 'zoneinfo — IANA time zone support', url: 'https://docs.python.org/3/library/zoneinfo.html', publisher: 'Python Software Foundation' },
];
