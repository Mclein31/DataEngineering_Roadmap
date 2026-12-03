import { md } from './md';

/** Teaching text added by the Phase 2 follow-up (2026-12-03). Wired into the lessons by ./followup.ts. */

export const closuresText = md`
### Closures and the late-binding trap

A function defined inside another function (or a \`lambda\`) can use the variables around it: it **closes over** them. The catch is that Python looks a closed-over variable up **when the inner function is called**, not when it is defined. Inside a loop that is a classic pipeline bug:

\`\`\`python
# one cleaner per column, built in a loop
cleaners = [lambda s: f"{col}:{s.strip()}" for col in ("email", "name")]
[f(" x ") for f in cleaners]        # ['name:x', 'name:x']   <- both see the last value of col
\`\`\`

Both lambdas share the same \`col\`, and by the time you call them the loop has finished and \`col\` is \`"name"\`. The cure is to bind the value **at definition time**, with a default argument or with \`functools.partial\`:

\`\`\`python
cleaners = [lambda s, col=col: f"{col}:{s.strip()}" for col in ("email", "name")]   # default is evaluated now

import functools
def clean(col, s):
    return f"{col}:{s.strip()}"
cleaners = [functools.partial(clean, col) for col in ("email", "name")]
\`\`\`

Both versions give \`['email:x', 'name:x']\`. The same trap appears whenever you create callables in a loop: per-column validators, per-table loaders, or the tasks of a workflow built with a \`for\` loop in later phases. Whenever a function is created in a loop, ask what it captures and when that value is read.
`;

export const deque_heapqText = md`
### Two more standard-library structures: deque and heapq

**\`collections.deque\`** is a double-ended queue: adding or removing at either end is O(1), whereas \`list.pop(0)\` shifts every remaining element (O(n)). With \`maxlen=n\` it silently drops the oldest item when a new one arrives, which makes a *sliding window* trivial. Here it lets a stream deduplicate ids **within the last N items** while using bounded memory:

\`\`\`python
from collections import deque

def dedupe_window(ids, window=1000):
    seen, order = set(), deque()
    for i in ids:
        if i in seen:
            continue
        yield i
        seen.add(i)
        order.append(i)
        if len(order) > window:
            seen.discard(order.popleft())      # forget the oldest id

list(dedupe_window([1, 2, 1, 3, 4, 1, 5, 1], window=3))    # [1, 2, 3, 4, 1, 5]
\`\`\`

Note the second \`1\` in the output: it was forgotten after three newer ids went by. That trade-off (bounded memory, duplicates beyond the window slip through) is what you accept for an unbounded stream.

**\`heapq.nlargest(k, items, key=...)\`** (and \`nsmallest\`) finds the top k without sorting everything: it keeps only k candidates, so the cost is O(n log k) instead of O(n log n) and memory stays at k items.

\`\`\`python
import heapq
spend = {"ana": 120.5, "ben": 80.0, "cy": 310.0, "di": 45.0}
heapq.nlargest(2, spend.items(), key=lambda kv: kv[1])     # [('cy', 310.0), ('ana', 120.5)]
\`\`\`

For k = 1 plain \`max(..., key=...)\` is enough, and for a small list \`sorted(...)[:k]\` is fine. Choosing by need: first-in-first-out or a window → \`deque\`; top or bottom k → \`heapq\`; membership → \`set\`; lookup by key → \`dict\`.
`;

export const oopText = md`
### Building objects from messy input: alternative constructors

\`__init__\` should receive clean, typed values. The messy part ("the SKU is padded and lower-case, the quantity is a string") belongs in a **\`@classmethod\`** that returns an instance. A classmethod receives the class itself (\`cls\`) as its first argument, so it also works for subclasses; a \`@staticmethod\` does not know the class and could not call \`cls(...)\`.

\`\`\`python
from dataclasses import dataclass

@dataclass(frozen=True, slots=True)
class OrderLine:
    order_id: str
    sku: str
    qty: int
    unit_price: float

    @classmethod
    def from_row(cls, row: dict) -> "OrderLine":
        return cls(
            order_id=row["order_id"],
            sku=row["sku"].strip().upper(),
            qty=int(row["qty"]),
            unit_price=float(row["unit_price"]),
        )

OrderLine.from_row({"order_id": "o1", "sku": " mug-01 ", "qty": "2", "unit_price": "9.5"})
# OrderLine(order_id='o1', sku='MUG-01', qty=2, unit_price=9.5)
\`\`\`

Every loader (CSV, JSON, API) can now build objects the same way, and the parsing rules live in one place that you can unit-test.

### \`slots=True\`: less memory for millions of small records

Normally every instance carries its own \`__dict__\` to hold attributes. \`@dataclass(slots=True)\` (Python 3.10+) stores the fields in a fixed layout instead. Two consequences: a typo such as \`line.discont = 1\` raises \`AttributeError\` instead of quietly creating a new attribute, and memory drops. In a quick \`tracemalloc\` measurement, 100,000 four-field instances took 15.9 MB as a normal dataclass and 11.9 MB with \`slots=True\` (your numbers will differ with the fields and the Python version, so measure). Combine it with \`frozen=True\` for immutable value objects. It matters when you hold many small records in memory; for a handful of configuration objects it is not worth thinking about.
`;

export const csv_jsonText = md`
### Ragged rows: too many or too few fields

Real CSV files are ragged. \`csv.DictReader\` quietly fills missing trailing fields with \`None\` and parks surplus fields in a **list under the key \`None\`**, which is easy to overlook:

\`\`\`python
import csv, io
data = "a,b,c\n1,2\n3,4,5,6\n"
list(csv.DictReader(io.StringIO(data)))
# [{'a': '1', 'b': '2', 'c': None}, {'a': '3', 'b': '4', 'c': '5', None: ['6']}]

list(csv.DictReader(io.StringIO(data), restkey="_extra", restval=""))
# [{'a': '1', 'b': '2', 'c': ''}, {'a': '3', 'b': '4', 'c': '5', '_extra': ['6']}]
\`\`\`

Name the surplus key (\`restkey\`) so it is visible, and treat a row that has \`_extra\` as a **reject**: a stray unquoted comma has shifted every later column, so the values you did read are probably in the wrong fields.

### Writing JSON that other systems can read

\`json.dumps\` only knows \`dict\`, \`list\`, \`str\`, \`int\`, \`float\`, \`bool\` and \`None\`. A \`date\` or a \`Decimal\` raises \`TypeError\` (\`Object of type Decimal is not JSON serializable\`). A \`default=\` hook converts what JSON lacks, and raising for everything else keeps surprises loud:

\`\`\`python
from datetime import date, datetime
from decimal import Decimal

def encode(obj):
    if isinstance(obj, (date, datetime)):
        return obj.isoformat()
    if isinstance(obj, Decimal):
        return str(obj)                       # a string keeps every digit
    raise TypeError(f"not serialisable: {type(obj).__name__}")

json.dumps({"day": date(2026, 11, 2), "amount": Decimal("1.50")}, default=encode)
# '{"day": "2026-11-02", "amount": "1.50"}'
\`\`\`

Two more switches matter for files other systems read. By default Python writes \`float("nan")\` as the bare token \`NaN\`, which is **not valid JSON**: strict parsers (JavaScript's \`JSON.parse\`, many warehouse loaders) reject the whole file. \`json.dumps(..., allow_nan=False)\` raises \`ValueError\` at write time instead, so you can turn NaN into \`None\` (\`null\`) where it is cheap to fix. And \`ensure_ascii=False\` writes \`Zoë\` instead of \`Zoë\`; combine it with \`open(..., "w", encoding="utf-8")\`.
`;

export const httpText = md`
### Incremental pulls: high-water marks and conditional requests

An \`updated_since\` parameter implements a **high-water mark**: each run asks only for what changed after the last run. Two details decide whether you lose data:

1. **Store the largest \`updated_at\` you actually received, not the clock time when the job started.** Records committed while you were paginating, or written by a server whose clock runs slightly behind, can carry a timestamp *older* than your "now" and would fall into a gap forever. A common safeguard is to start the next run a few minutes before the stored mark and make the load **idempotent** (upsert by id), so reading a row twice is harmless.
2. **Advance the mark only after the pulled data is safely stored.** If the mark is saved first and the job dies before the write, that window of changes is skipped silently.

Some APIs also support **conditional requests** for data you poll often but that rarely changes, such as a product catalogue. The first response carries an \`ETag\` header; you send it back as \`If-None-Match: <etag>\` and the server answers **\`304 Not Modified\`** with no body when nothing changed, saving bandwidth and quota. Not every API supports it, so read its documentation. A 304 is not an error and not an empty result: it means "keep the copy you already have".
`;

export const groupbyText = md`
## Traps that silently change group-by results

Group-by results are easy to get *plausibly* wrong, because nothing raises. Three traps, all checked on this course's pandas 2.2 and on pandas 3:

### 1. Rows with a missing key disappear

\`\`\`python
df = pd.DataFrame({"country": ["DE", "FR", None, "DE"], "amount": [10.0, 5.0, 7.0, np.nan]})
df.groupby("country")["amount"].sum()                  # DE 10.0, FR 5.0 -> the 7.0 with no country is gone
df.groupby("country", dropna=False)["amount"].sum()    # adds a NaN group holding the 7.0
\`\`\`

By default \`groupby\` drops rows whose key is missing, so the grand total no longer matches the source. Either clean the key first, or pass \`dropna=False\` and decide what the NaN group means. A reconciliation check (\`result.sum()\` equals \`df["amount"].sum()\`) catches this class of bug in one line.

### 2. \`count\` is not \`size\`

\`g.count()\` counts **non-missing values** per column; \`g.size()\` counts **rows**. In the example \`DE\` has two rows but one non-missing amount, so \`count()\` says 1 and \`size()\` says 2. Use \`size()\` for "how many orders", \`count()\` for "how many orders have an amount".

### 3. Categorical keys: version-dependent unused groups

When the key column has the \`category\` dtype (see the memory lesson that follows), \`groupby\` can also emit groups for categories that **never occur** in the data. With \`observed=False\` they appear with a sum of 0, with \`observed=True\` they do not. The *default* differs by version: pandas 2.2 (the Pyodide runtime here) defaults to \`observed=False\` and raises a \`FutureWarning\`; pandas 3 defaults to \`observed=True\`. Always write \`observed=True\` (or \`False\` on purpose, for a report that must list every status) so that the same code returns the same rows on both.

Also useful: \`as_index=False\` returns the keys as a normal column instead of the index, which is what you want before a \`merge\` or \`to_csv\`.
`;

export const pandas_versionsText = md`
### Same script, pandas 2.2 and pandas 3

The browser runtime in this course runs **pandas 2.2**, while a fresh \`uv add pandas\` today installs **pandas 3**. Most code behaves identically, but three differences affect cleaning code. They were checked by running the same snippets on 2.2.3 and 3.0.3:

| Snippet | pandas 2.2 | pandas 3 |
|---|---|---|
| \`pd.Series(["a", "b"]).dtype\` | \`object\` | \`str\` (a dedicated string dtype is the default) |
| \`s = df["a"]; s.iloc[0] = 99\` | also changes \`df\` (shared data) | does **not** change \`df\` (copy-on-write) |
| \`df[df["a"] > 1]["a"] = 0\` | \`SettingWithCopyWarning\`, \`df\` unchanged | \`ChainedAssignmentError\` warning, \`df\` unchanged |

So write code that does not depend on either behaviour:

- Test for text with \`pd.api.types.is_string_dtype(s)\`, not \`s.dtype == object\`.
- Assign through one indexer, \`df.loc[mask, "country"] = "GB"\`, instead of chaining two brackets.
- When you want an independent frame, say so with \`.copy()\`; when you modify a slice, do not rely on the parent changing (or not changing).

This is also why the course validates every pandas exercise twice, once on the browser's pandas 2.2 and once on the host's pandas 3: a correct answer must pass on both.
`;

export const debuggingText = md`
### Debugging after the fact: post-mortems, pytest and warnings

Not every bug happens where you can put a \`breakpoint()\` in advance. Three tools cover the rest:

- **Post-mortem.** \`python -m pdb etl.py\` runs the script under the debugger and, if it dies with an exception, drops you into \`pdb\` at the failing frame, with every local variable still alive (\`p row\`, \`ll\`, \`up\` to move to the caller). You see the actual bad record instead of guessing from the traceback.
- **pytest.** \`pytest -x --pdb\` stops at the first failing test and opens the debugger at the failure; \`pytest --lf\` re-runs only what failed last time, and \`pytest -x\` stops at the first failure. Pair them with the "minimal reproduction" step: copy the offending input into a small test, then iterate on it in seconds.
- **Make warnings fail.** Many silent data bugs announce themselves as warnings (\`SettingWithCopyWarning\`, \`FutureWarning\`, \`DeprecationWarning\`, an unclosed file). \`python -W error etl.py\` turns every warning into an exception with a traceback, and \`pytest -W error\` does the same for the test run, so they cannot scroll past unnoticed. Python's development mode (\`python -X dev\`) enables extra runtime checks such as \`ResourceWarning\` for files that were never closed.

The production habit that makes all this possible is to **keep the evidence**: when a row is rejected or a batch fails, write the offending input (the raw row or the raw API page) to a quarantine location together with the run id and the error. A bug you can replay from a saved file is a ten-minute bug; one that needs production access and luck is a three-day bug.
`;
