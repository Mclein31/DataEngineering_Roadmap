import type { Phase } from '../../types';
import { md } from './md';

type Exam = Phase['exam'];

export const p2Exam: Exam = {
  minutes: 75,
  passPercent: 70,
  questions: [
    { kind: 'mcq', id: 'p2-exam-1', prompt: 'Which structure gives average O(1) membership tests?', options: ['list', 'tuple', 'set', 'str'], answer: 2, explanation: 'Sets and dicts are hash tables; list/tuple membership scans linearly.', tags: ['python-sets'] },
    { kind: 'truefalse', id: 'p2-exam-2', prompt: 'A function default like `def f(x, seen=[])` creates a fresh list on every call.', answer: false, explanation: 'Defaults are evaluated once at definition time, so the same list is shared across calls.', tags: ['python-functions'] },
    { kind: 'mcq', id: 'p2-exam-3', prompt: 'What does `{k: v for k, v in pairs}` build?', options: ['A set', 'A list', 'A dict', 'A generator'], answer: 2, explanation: 'Curly braces with `key: value` form a dict comprehension.', tags: ['python-comprehensions'] },
    { kind: 'fill', id: 'p2-exam-4', prompt: 'To build `data/clean/` and missing parents safely: `Path("data/clean").mkdir(parents=True, ___=True)`.', answers: [['exist_ok']], explanation: '`exist_ok=True` avoids an error when the folder already exists.', tags: ['python-pathlib'] },
    { kind: 'mcq', id: 'p2-exam-5', prompt: 'Why open CSV files with `newline=""`?', options: ['To speed up reading', 'So the csv module handles line endings inside quoted fields correctly', 'To convert to UTF-8', 'It is required for pathlib'], answer: 1, explanation: 'The csv module does its own newline handling; the documented pattern is `open(..., newline="")`.', tags: ['python-csv'] },
    { kind: 'truefalse', id: 'p2-exam-6', prompt: 'A bare `except:` also catches `KeyboardInterrupt`.', answer: true, explanation: 'It catches BaseException; catch specific exceptions instead.', tags: ['python-exceptions'] },
    { kind: 'mcq', id: 'p2-exam-7', prompt: 'Best way to store timestamps from many systems?', options: ['Local naive strings', 'Timezone-aware datetimes, normalized to UTC', 'Epoch strings with no unit', 'Free-form text'], answer: 1, explanation: 'Aware datetimes in UTC avoid daylight-saving and zone ambiguity.', tags: ['python-datetime'] },
    { kind: 'mcq', id: 'p2-exam-8', prompt: 'A paginated API returns `next_cursor: null` on the last page. What ends your loop?', options: ['A fixed page count', 'cursor is None', 'An exception', 'An empty `print`'], answer: 1, explanation: 'Cursor pagination ends when the server stops returning a next cursor.', tags: ['python-api'] },
    { kind: 'mcq', id: 'p2-exam-9', prompt: 'Retries with exponential backoff should usually also add...', options: ['More threads', 'Jitter (random delay)', 'Bare except', 'A larger page size'], answer: 1, explanation: 'Jitter prevents many clients retrying at exactly the same moment.', tags: ['python-api', 'python-retries'] },
    { kind: 'truefalse', id: 'p2-exam-10', prompt: 'A generator function lets you process a huge file one line at a time without loading it all into memory.', answer: true, explanation: '`yield` produces values lazily.', tags: ['python-generators'] },
    { kind: 'mcq', id: 'p2-exam-11', prompt: 'In pandas, which is the safest way to join order lines to products while catching duplicate keys?', options: ['`merge(..., how="cross")`', '`merge(..., validate="many_to_one")`', '`concat`', '`append`'], answer: 1, explanation: '`validate` raises `MergeError` when the key relation is not what you expect.', tags: ['pandas-merge'] },
    { kind: 'mcq', id: 'p2-exam-12', prompt: 'Which pandas call counts missing values per column?', options: ['`df.isna().sum()`', '`df.count_na()`', '`df.nulls()`', '`df.missing()`'], answer: 0, explanation: '`isna()` returns booleans; `sum()` adds them per column.', tags: ['pandas-missing'] },
    { kind: 'mcq', id: 'p2-exam-13', prompt: 'You need to aggregate a 200 GB dataset on an 8 GB laptop. What is the best direction?', options: ['`pd.read_csv` the whole file', 'Use DuckDB/Polars or chunked processing', 'Increase pandas display options', 'Convert to a list'], answer: 1, explanation: 'Out-of-core or streaming tools avoid loading everything in RAM.', tags: ['pandas-scale'] },
    { kind: 'truefalse', id: 'p2-exam-14', prompt: 'Type hints are enforced at run time by the Python interpreter.', answer: false, explanation: 'They are metadata for tools such as mypy and editors.', tags: ['python-typing'] },
    { kind: 'mcq', id: 'p2-exam-15', prompt: 'Which log call records an error plus its traceback inside `except`?', options: ['`logger.warning(e)`', '`logger.exception("msg")`', '`print(e)`', '`logger.info(e)`'], answer: 1, explanation: '`logger.exception` appends the traceback at ERROR level.', tags: ['python-logging'] },
    { kind: 'fill', id: 'p2-exam-16', prompt: 'Run a project tool inside its environment with `uv ___ pytest`.', answers: [['run']], explanation: '`uv run <cmd>` runs a command in the project environment.', tags: ['python-venv'] },
    { kind: 'mcq', id: 'p2-exam-17', prompt: 'Which is a pure function?', options: ['Reads a file and returns rows', 'Takes a dict and returns a cleaned copy', 'Prints and returns None', 'Appends to a global list'], answer: 1, explanation: 'Pure functions depend only on inputs and produce only a return value.', tags: ['python-etl'] },
    { kind: 'truefalse', id: 'p2-exam-18', prompt: '`@dataclass(frozen=True)` makes instances immutable and hashable.', answer: true, explanation: 'Assignment raises FrozenInstanceError and `__hash__` is generated.', tags: ['python-dataclasses'] },
    { kind: 'mcq', id: 'p2-exam-19', prompt: 'A nightly job receives 5,000 order rows and 40 are invalid. Which design is the professional default?', options: ['Stop at the first invalid row and load nothing', 'Skip invalid rows silently and exit 0', 'Load the valid rows, write each invalid row with all its error reasons to a quarantine store, and fail the run only when the reject rate passes an agreed threshold', 'Fix the invalid values automatically and load them as if they were valid'], answer: 2, explanation: 'Stopping blocks the whole load for one typo, silent skipping hides data loss, and auto-fixing invents data. Quarantine with reasons, count, alert on a threshold, and replay the rejects after the source is fixed.', tags: ['data-validation'] },
    { kind: 'fill', id: 'p2-exam-20', prompt: 'With Pydantic v2, `except ValidationError as exc:` followed by `exc.___()` returns a list of dicts (one per failing field) with the keys `loc`, `type` and `msg`.', answers: [['errors']], explanation: '`ValidationError.errors()` lists every failing field, so you can report all problems of a record at once. Match on `type`, show `msg`, and copy the values into your own dict before writing JSON because `ctx` can hold exception objects.', tags: ['pydantic', 'data-validation'] },
    { kind: 'mcq', id: 'p2-exam-21', prompt: 'You gather 4,000 `async` API calls and create `asyncio.Semaphore(20)` that every call enters with `async with sem:`. What does that guarantee?', options: ['At most 20 requests per second', 'At most 20 requests in flight at the same moment', 'The calls run on 20 threads', 'Failed calls are retried 20 times'], answer: 1, explanation: 'A semaphore bounds how many coroutines are inside the guarded block at once (concurrency). It says nothing about requests per second; for a quota use a token bucket as well, and honour Retry-After.', tags: ['python-asyncio', 'python-concurrency'] },
    { kind: 'truefalse', id: 'p2-exam-22', prompt: 'In an async retry loop, the back-off `await asyncio.sleep(...)` should be done while still holding the semaphore slot, so the task keeps its place in line.', answer: false, explanation: 'A task that is only waiting to retry is not using the API; holding its slot lets sleeping tasks starve the others, and during an outage nothing is in flight. Acquire the semaphore per attempt and sleep outside it.', tags: ['python-asyncio', 'python-retries'] },
  ],
  exercises: [
    {
      kind: 'python',
      id: 'p2-exam-ex-1',
      title: 'Deduplicate and summarize orders',
      difficulty: 'intermediate',
      tags: ['python-dicts', 'python-csv'],
      files: {
        'data/orders.csv': ['order_id,customer,amount', 'A1,ana,10.00', 'A2,ben,5.50', 'A1,ana,10.00', 'A3,ana,4.50', ''].join('\n'),
      },
      prompt: md`Read \`data/orders.csv\`. Return a dict mapping each customer to the **sum of amounts** over **unique** \`order_id\`s (a repeated order_id counts once, first occurrence wins). Implement \`spend_per_customer(path)\`; amounts are rounded to 2 decimals.`,
      starter: md`import csv


def spend_per_customer(path):
    pass
`,
      hints: [
        'Keep a `seen` set of order ids and skip rows already seen.',
        'Use `totals[c] = totals.get(c, 0.0) + amount` for the sum.',
        'Round at the end: `{c: round(v, 2) for c, v in totals.items()}`.',
      ],
      solution: md`import csv


def spend_per_customer(path):
    seen = set()
    totals = {}
    with open(path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["order_id"] in seen:
                continue
            seen.add(row["order_id"])
            totals[row["customer"]] = totals.get(row["customer"], 0.0) + float(row["amount"])
    return {c: round(v, 2) for c, v in totals.items()}
`,
      solutionExplanation: md`A set gives O(1) duplicate detection and a dict accumulates totals in one pass, so memory depends on distinct ids and customers, not file size.`,
      tests: [
        { name: 'sums unique orders per customer', code: md`r = spend_per_customer("data/orders.csv")
assert r == {"ana": 14.5, "ben": 5.5}, f"got {r}"` },
        { name: 'does not need duplicates removed in the file', code: md`from pathlib import Path
Path("data/x.csv").write_text("order_id,customer,amount\nZ,c,1\nZ,c,1\nY,c,2\n")
assert spend_per_customer("data/x.csv") == {"c": 3.0}, "repeated order_id must count once"` },
      ],
    },
    {
      kind: 'python',
      id: 'p2-exam-ex-2',
      title: 'Retry with backoff',
      difficulty: 'intermediate',
      tags: ['python-api', 'python-retries', 'python-exceptions'],
      prompt: md`Implement \`fetch_with_retry(fetch, max_attempts=4, sleep=time.sleep)\`. \`fetch()\` may raise \`TransientError\`. Retry up to \`max_attempts\` total calls, sleeping \`1, 2, 4, ...\` seconds between attempts via the injected \`sleep\` (no sleep after the last failure). If every attempt fails, re-raise the last \`TransientError\`. Non-\`TransientError\` exceptions must propagate immediately without retry.`,
      starter: md`import time


class TransientError(Exception):
    pass


def fetch_with_retry(fetch, max_attempts=4, sleep=time.sleep):
    pass
`,
      hints: [
        'Loop `for attempt in range(max_attempts)` and `try: return fetch()`.',
        'Catch only `TransientError`; on the final attempt re-raise instead of sleeping.',
        'The delay is `2 ** attempt` seconds, passed to `sleep`.',
      ],
      solution: md`import time


class TransientError(Exception):
    pass


def fetch_with_retry(fetch, max_attempts=4, sleep=time.sleep):
    for attempt in range(max_attempts):
        try:
            return fetch()
        except TransientError:
            if attempt == max_attempts - 1:
                raise
            sleep(2 ** attempt)
`,
      solutionExplanation: md`Injecting \`sleep\` makes the delays testable without waiting. Catching only the transient error means bugs surface at once, and re-raising on the last attempt preserves the original exception and traceback.`,
      tests: [
        { name: 'succeeds after transient failures with growing delays', code: md`calls = {"n": 0}
def flaky():
    calls["n"] += 1
    if calls["n"] < 3:
        raise TransientError("503")
    return "ok"
delays = []
assert fetch_with_retry(flaky, sleep=delays.append) == "ok"
assert delays == [1, 2], f"delays: {delays}"` },
        { name: 'gives up and re-raises after max attempts', code: md`n = {"c": 0}
def bad():
    n["c"] += 1
    raise TransientError("down")
delays = []
try:
    fetch_with_retry(bad, max_attempts=3, sleep=delays.append)
except TransientError:
    pass
else:
    raise AssertionError("must re-raise TransientError")
assert n["c"] == 3, f"expected 3 calls, got {n['c']}"
assert delays == [1, 2], f"no sleep after the last failure; delays: {delays}"` },
        { name: 'other errors are not retried', code: md`n = {"c": 0}
def boom():
    n["c"] += 1
    raise KeyError("x")
try:
    fetch_with_retry(boom, sleep=lambda s: None)
except KeyError:
    pass
else:
    raise AssertionError("KeyError must propagate")
assert n["c"] == 1, "non-transient errors must not be retried"` },
      ],
    },
  ],
};
