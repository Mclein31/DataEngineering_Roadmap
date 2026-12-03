import type { Lesson } from '../../types';
import { md } from './md';

const PYDOCS = 'Python Software Foundation';
const NUMPY = 'NumPy Developers';
const PANDAS = 'pandas development team';

export const ORDERS_RAW_CSV = [
  'order_id,customer_id,email,country,order_date,amount,status',
  '1001,c1, Ana@Example.com ,de,2026-11-01,19.90,shipped',
  '1002,c2,bo@example.com,FR,2026-11-01,1250.00,DELIVERED',
  '1003,c3,,es,2026-11-02,5.00,placed',
  '1001,c1, Ana@Example.com ,de,2026-11-01,19.90,shipped',
  '1004,c4,chloe@example.com,DE,2026-11-02,abc,placed',
  '1005,c5,dan@example.com,it,2026-11-03,42.00,Cancelled',
  '1006,c1,ana@example.com,de,2026-11-03,-3.00,returned',
  '1007,c6,eve@example.com, nl ,2026-11-04,,placed',
  '1008,c2,BO@example.com,fr,2026-11-04,60.50, Shipped',
  '',
].join('\n');

/* ====================================================================== */
/* Lesson 4.1 — NumPy essentials                                           */
/* ====================================================================== */

export const lessonNumpy: Lesson = {
  id: 'p2-numpy-essentials',
  title: 'NumPy essentials: arrays, vectorisation and missing values',
  summary:
    'Why Python loops are slow for numeric data, and how NumPy arrays, dtypes, vectorised operations, broadcasting and boolean masks fix it — the engine underneath pandas.',
  minutes: 60,
  objectives: [
    'Explain why a NumPy array is faster and smaller than a list of Python numbers',
    'Create arrays, read their shape and dtype, and choose an appropriate dtype',
    'Replace Python loops with vectorised arithmetic, broadcasting and np.where',
    'Filter with boolean masks and aggregate along an axis',
    'Handle NaN correctly with np.isnan and the nan-aware aggregations',
  ],
  blocks: [
    {
      type: 'text',
      md: md`## The problem NumPy solves

In Module 1 you summed revenue with a \`for\` loop over a list of dicts. That is perfect for a few thousand records. Now imagine the Kestrel Goods finance team asks for *line totals with a volume discount* over **ten million** order lines. A Python loop does this, per element:

1. fetch the next object from the list (a pointer to a full Python \`float\` object somewhere on the heap),
2. check its type, find the right \`*\` implementation, allocate a **new** \`float\` object for the result,
3. append that pointer to another list.

Each Python \`float\` is a 24-byte object, plus an 8-byte pointer in the list. Ten million of them is ~320 MB just for one column — and the interpreter overhead per element dominates the actual multiplication.

**NumPy** (Numerical Python) stores numbers the way C or Fortran would: one contiguous block of raw machine values, all of the same type. An array of ten million \`float64\` is exactly 80 MB, and an operation such as \`prices * quantities\` runs as one tight compiled loop over that memory. This style is called **vectorisation**: you write *one* expression for the whole column and NumPy runs the loop in C. Typical speed-ups over pure Python are 10–100×.

Why should a *data engineer* care, when you will mostly use pandas, Polars or SQL? Because:

- **pandas is built on NumPy.** A pandas column is (usually) a NumPy array with a label. Its dtypes, its \`NaN\`, its speed rules and its memory behaviour are NumPy's.
- **Vectorised thinking transfers everywhere.** "Operate on whole columns, never on rows in a loop" is exactly how SQL, Spark, Polars and DuckDB want you to think.
- Many libraries (scikit-learn, PyArrow conversions, plotting) hand you NumPy arrays.

**When not to use NumPy:** for heterogeneous records (an order with a string id, a nested address and a list of items) a list of dicts or dataclasses is clearer. For labelled, mixed-type tables use pandas. NumPy shines for homogeneous numeric data.

\`\`\`mermaid
flowchart LR
    subgraph PyList["Python list of floats"]
      P1["ptr"] --> O1["float object 24 B"]
      P2["ptr"] --> O2["float object 24 B"]
      P3["ptr"] --> O3["float object 24 B"]
    end
    subgraph NpArr["NumPy float64 array"]
      A1["8 B | 8 B | 8 B | 8 B ... contiguous"]
    end
    PyList -- "np.array(list)" --> NpArr
\`\`\`

## Creating arrays and reading their metadata

\`\`\`python
import numpy as np

prices = np.array([9.5, 18.0, 12.0, 45.0])     # from a list
qty = np.array([2, 1, 3, 1])

print(prices.dtype, prices.shape, prices.ndim)  # float64 (4,) 1
print(qty.dtype)                                 # int64 on macOS/Linux

np.zeros(3)              # array([0., 0., 0.])
np.arange(5)             # array([0, 1, 2, 3, 4])
np.linspace(0, 1, 5)     # 5 evenly spaced numbers from 0 to 1
grid = np.array([[1, 2, 3], [4, 5, 6]])
print(grid.shape)        # (2, 3)  -> 2 rows, 3 columns
\`\`\`

The **dtype** (data type) is fixed for the whole array. Common ones:

| dtype | bytes | use |
|---|---|---|
| \`int64\` / \`int32\` / \`int8\` | 8 / 4 / 1 | counts, ids, quantities |
| \`float64\` / \`float32\` | 8 / 4 | measurements, money in analytics (see warning below) |
| \`bool\` | 1 | masks, flags |
| \`datetime64[ns]\` | 8 | timestamps |

If you mix types, NumPy **upcasts** to a type that can hold everything: \`np.array([1, 2.5])\` is \`float64\`. \`np.array([1, "a"])\` becomes an array of strings — almost never what you want.`,
    },
    {
      type: 'callout',
      tone: 'warning',
      title: 'Floats and money',
      md: md`\`float64\` cannot represent most decimal fractions exactly: \`0.1 + 0.2 == 0.30000000000000004\`. For analytics and dashboards that is fine if you **round at the end** and compare with a tolerance (\`np.isclose\`). For invoicing or ledger balances, use integer cents or \`decimal.Decimal\` (Module 1), and \`NUMERIC\` in the database.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-q-numpy-why',
          prompt: 'What is the main reason `prices * qty` on NumPy arrays is much faster than a Python loop over two lists?',
          options: [
            'NumPy uses several CPU cores automatically for every operation',
            'The values are stored contiguously with one fixed dtype, so one compiled loop runs without per-element Python object overhead',
            'NumPy caches the result of previous multiplications',
            'Python lists cannot hold floats',
          ],
          answer: 1,
          explanation:
            'Vectorised NumPy operations run a single C loop over raw, same-typed values. Most element-wise operations are single-threaded — the speed comes from avoiding the interpreter and object allocation per element, not from parallelism. There is no result caching, and lists can of course hold floats (as pointers to objects).',
          tags: ['python-numpy'],
        },
        {
          kind: 'fill',
          id: 'p2-q-numpy-upcast',
          prompt: '`np.array([3, 4.5, 6]).dtype` is `___`.',
          answers: [['float64', 'np.float64', 'numpy.float64']],
          explanation:
            'Mixing ints and floats upcasts to the type that can hold all values: `float64`. The ints become `3.0` and `6.0`.',
          tags: ['python-numpy', 'python-dtypes'],
        },
      ],
    },
    {
      type: 'text',
      md: md`## Vectorised arithmetic and broadcasting

Arithmetic between two arrays of the same shape works **element by element**:

\`\`\`python
totals = prices * qty            # array([19. , 18. , 36. , 45. ])
totals.sum()                     # 118.0
totals.mean(), totals.max()      # (29.5, 45.0)
\`\`\`

Arithmetic between an array and a single number **broadcasts** the number to every element:

\`\`\`python
with_vat = totals * 1.19         # every element times 1.19
in_cents = (totals * 100).round().astype(np.int64)
\`\`\`

Broadcasting also works between arrays of *compatible* shapes. A common data-engineering case: a 2-D array of daily revenue per store (rows = days, columns = stores) divided by a 1-D array of per-store targets:

\`\`\`python
daily = np.array([[100., 80., 50.],
                  [120., 60., 70.]])       # shape (2, 3): 2 days x 3 stores
target = np.array([100., 100., 50.])        # shape (3,)
pct_of_target = daily / target              # shape (2, 3) — target is "stretched" over rows
\`\`\`

The rule: compare shapes from the right; dimensions must be equal or one of them must be 1 (or missing). \`(2, 3)\` and \`(3,)\` are compatible; \`(2, 3)\` and \`(2,)\` are **not** — you would get \`ValueError: operands could not be broadcast together\`. Reshape with \`target[:, np.newaxis]\` if you meant "per row".

### Aggregating along an axis

\`\`\`python
daily.sum()            # 480.0   — everything
daily.sum(axis=0)      # array([220., 140., 120.])  — collapse rows: total per store
daily.sum(axis=1)      # array([230., 250.])        — collapse columns: total per day
\`\`\`

Remember \`axis=0\` as "the axis that disappears is the rows". This is the same idea as pandas' \`df.sum()\` (per column) vs \`df.sum(axis=1)\` (per row).

## Boolean masks: filtering without loops

A comparison on an array returns a **boolean array** of the same shape — a *mask*:

\`\`\`python
big = totals > 30                 # array([False, False,  True,  True])
totals[big]                       # array([36., 45.])  — only the True positions
big.sum()                         # 2  — True counts as 1: "how many orders over 30?"
totals[(totals > 15) & (totals < 40)]   # combine with & | ~ and parentheses
\`\`\`

Use \`&\`, \`|\` and \`~\` (not \`and\`, \`or\`, \`not\`) and wrap each comparison in parentheses — the bitwise operators bind more tightly than \`>\`.

### Conditional values with \`np.where\`

\`np.where(condition, value_if_true, value_if_false)\` is a vectorised \`if/else\`:

\`\`\`python
# 10 % discount on line totals of 40 or more
discounted = np.where(totals >= 40, totals * 0.9, totals)
\`\`\`

For more than two branches, \`np.select([cond1, cond2], [val1, val2], default=...)\` reads like SQL's \`CASE WHEN\`.`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: 'Using `and` / `or` with arrays',
      md: md`\`(totals > 15) and (totals < 40)\` raises \`ValueError: The truth value of an array with more than one element is ambiguous\`. Python's \`and\` wants a single True/False. Use \`&\` and parentheses: \`(totals > 15) & (totals < 40)\`. The same error appears in pandas.`,
    },
    {
      type: 'text',
      md: md`## Missing values: NaN

Real data has gaps. NumPy represents a missing float as **NaN** ("not a number", \`np.nan\`), a special IEEE-754 value with two surprising properties:

\`\`\`python
x = np.array([20.0, np.nan, 12.5])
x.sum()                 # nan  — NaN poisons ordinary aggregations
np.nan == np.nan        # False — NaN is not equal to anything, even itself
np.isnan(x)             # array([False,  True, False])  — the correct test
np.nansum(x)            # 32.5  — nan-aware: ignores missing values
np.nanmean(x)           # 16.25 — mean of the 2 present values
x[~np.isnan(x)]         # array([20. , 12.5]) — drop the missing ones
\`\`\`

Two consequences for pipelines:

- **Never test \`value == np.nan\`.** It is always False, so a filter like that silently keeps all the bad rows.
- **Integers cannot hold NaN.** An integer array that needs a missing value gets converted to \`float64\` — this is why a pandas column of order quantities with one blank becomes \`2.0, 1.0, NaN\`. pandas has nullable types (\`Int64\` with a capital I) to avoid that; you will see them in the next lessons.

Which aggregation to choose is a business decision, not a technical one: "average order value ignoring orders with unknown amount" (\`nanmean\`) is different from "we cannot report the average until the data is fixed" (fail the job). Write the choice down.

## How a data team uses this

At Kestrel Goods, the pricing team runs a nightly job that scores 4 million SKU × store combinations. The first version used \`for\` loops over dicts and took 40 minutes; rewriting the scoring as array expressions (\`np.where\` for the price bands, broadcasting for per-store multipliers, \`np.nanmean\` for the competitor price average) brought it under a minute on the same laptop. Most of your daily work will happen one level up, in pandas, Polars or SQL — but when a pandas \`apply\` is slow, the fix is almost always "express it as NumPy-style column arithmetic".

\`\`\`mermaid
flowchart TD
    Q{"Data shape?"} -->|"homogeneous numbers, matrix maths"| N["NumPy arrays"]
    Q -->|"labelled table, mixed types, joins"| P["pandas / Polars DataFrame"]
    Q -->|"nested records, small volumes"| D["dicts / dataclasses"]
    Q -->|"larger than RAM, SQL-shaped"| S["DuckDB / database / Spark"]
\`\`\``,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-q-numpy-mask',
          prompt: 'Given `a = np.array([5, 12, 30, 8])`, which expression returns `array([12, 30])`?',
          options: ['a[a > 10 and a < 40]', 'a[(a > 10) & (a < 40)]', 'a.where(a > 10)', 'a[a > 10 & a < 40]'],
          answer: 1,
          explanation:
            '`(a > 10) & (a < 40)` builds an element-wise mask; indexing with it keeps the True positions. `and` raises an "ambiguous truth value" error, arrays have no `.where` method (it is `np.where`), and without parentheses `10 & a` is evaluated first.',
          tags: ['python-numpy'],
        },
        {
          kind: 'truefalse',
          id: 'p2-q-numpy-nan-eq',
          prompt: '`arr[arr == np.nan]` returns the missing values in `arr`.',
          answer: false,
          explanation:
            'NaN is never equal to anything, including NaN, so the mask is all False and the result is empty. Use `np.isnan(arr)` (or `pd.isna` in pandas).',
          tags: ['python-numpy', 'python-missing-data'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-ex-numpy-line-totals',
        title: 'Vectorised line totals with a volume discount',
        difficulty: 'beginner',
        packages: ['numpy'],
        tags: ['python-numpy', 'python-missing-data'],
        prompt: md`Kestrel's finance team needs line totals for a batch of order lines. Some unit prices are missing (\`np.nan\`) because the price service timed out.

Implement three functions **without Python loops** (no \`for\`/\`while\`, no list comprehensions):

1. \`line_totals(prices, qty)\` — return \`prices * qty\` as a NumPy array.
2. \`apply_discount(totals, threshold, rate)\` — lines whose total is **greater than or equal to** \`threshold\` get \`rate\` off (e.g. \`rate=0.1\` → 10 % off); other lines are unchanged. Missing totals stay missing.
3. \`summary(totals)\` — return a dict with:
   - \`"lines"\`: number of lines (including missing),
   - \`"missing"\`: number of missing totals,
   - \`"revenue"\`: sum of the present totals, rounded to 2 decimals (a Python \`float\`),
   - \`"avg_line"\`: mean of the present totals, rounded to 2 decimals.

The sample arrays at the bottom are used by the tests.`,
        starter: md`import numpy as np


def line_totals(prices, qty):
    # TODO: multiply element by element
    pass


def apply_discount(totals, threshold, rate):
    # TODO: use np.where
    pass


def summary(totals):
    # TODO: use np.isnan, np.nansum and np.nanmean
    pass


prices = np.array([9.5, 18.0, np.nan, 45.0, 12.0])
qty = np.array([2, 3, 1, 1, 5])
totals = line_totals(prices, qty)
print(totals)
`,
        hints: [
          'Arithmetic between two arrays of the same shape is element-wise: `prices * qty` already gives all line totals.',
          '`np.where(totals >= threshold, totals * (1 - rate), totals)` — NaN >= threshold is False, so NaN falls into the "unchanged" branch and stays NaN.',
          'For the summary: `int(np.isnan(totals).sum())` counts missing values; `round(float(np.nansum(totals)), 2)` and `round(float(np.nanmean(totals)), 2)` give the rest; `len(totals)` is the line count.',
        ],
        solution: md`import numpy as np


def line_totals(prices, qty):
    return np.asarray(prices, dtype=float) * np.asarray(qty)


def apply_discount(totals, threshold, rate):
    totals = np.asarray(totals, dtype=float)
    return np.where(totals >= threshold, totals * (1 - rate), totals)


def summary(totals):
    totals = np.asarray(totals, dtype=float)
    return {
        "lines": int(totals.size),
        "missing": int(np.isnan(totals).sum()),
        "revenue": round(float(np.nansum(totals)), 2),
        "avg_line": round(float(np.nanmean(totals)), 2),
    }


prices = np.array([9.5, 18.0, np.nan, 45.0, 12.0])
qty = np.array([2, 3, 1, 1, 5])
totals = line_totals(prices, qty)
print(totals)
print(summary(apply_discount(totals, 50, 0.1)))
`,
        solutionExplanation: md`\`line_totals\` is a single element-wise multiplication; \`np.asarray\` lets callers pass plain lists too. In \`apply_discount\`, \`np.where\` evaluates the condition for every element at once: \`NaN >= 50\` is False, so missing totals take the "unchanged" branch and remain NaN — exactly what we want (we must not invent a price).

The summary uses the **nan-aware** functions: a plain \`totals.sum()\` would return \`nan\` as soon as one price is missing. Converting with \`int(...)\` / \`float(...)\` turns NumPy scalars into plain Python numbers, which is what you want before writing JSON or comparing in tests.`,
        tests: [
          {
            name: 'line_totals multiplies element-wise and returns an array',
            code: md`import numpy as np
t = line_totals(np.array([9.5, 18.0, np.nan]), np.array([2, 3, 1]))
assert isinstance(t, np.ndarray), f"line_totals should return a NumPy array, got {type(t).__name__}"
assert t[0] == 19.0 and t[1] == 54.0, f"expected [19, 54, nan], got {t}"
assert np.isnan(t[2]), "a missing price must give a missing (NaN) total"`,
          },
          {
            name: 'apply_discount uses >= threshold and keeps NaN',
            code: md`import numpy as np
d = apply_discount(np.array([40.0, 50.0, 60.0, np.nan]), 50, 0.1)
assert np.allclose(d[:3], [40.0, 45.0, 54.0]), f"expected [40, 45, 54, nan], got {d}"
assert np.isnan(d[3]), "missing totals must stay NaN"`,
          },
          {
            name: 'summary ignores missing values in revenue and average',
            code: md`import numpy as np
s = summary(np.array([19.0, 54.0, np.nan, 45.0, 60.0]))
assert s == {"lines": 5, "missing": 1, "revenue": 178.0, "avg_line": 44.5}, f"got {s}"
assert type(s["revenue"]) is float and type(s["missing"]) is int, "return plain Python numbers"`,
          },
          {
            name: 'no Python loops in the functions',
            code: md`import dis, types
def _has_loop(code_obj):
    for instr in dis.get_instructions(code_obj):
        if instr.opname == "FOR_ITER" or "BACKWARD" in instr.opname:
            return True
    for const in code_obj.co_consts:
        if isinstance(const, types.CodeType) and _has_loop(const):
            return True
    return False
for fn in (line_totals, apply_discount, summary):
    assert not _has_loop(fn.__code__), f"{fn.__name__} should be vectorised (no for/while loops or comprehensions)"`,
          },
        ],
      },
    },
  ],
  commonMistakes: [
    'Looping over a NumPy array element by element — you pay Python overhead and lose the reason to use NumPy.',
    'Using `and`/`or` instead of `&`/`|` with arrays, or forgetting parentheses around each comparison.',
    'Testing for missing values with `== np.nan` instead of `np.isnan`.',
    'Calling `.sum()` / `.mean()` on data with NaN and getting `nan` — use `np.nansum` / `np.nanmean` deliberately.',
    'Storing invoice amounts in float and comparing with `==`; round at the end or use integer cents / Decimal.',
    'Building an array from mixed ints and strings, which silently turns everything into strings.',
  ],
  troubleshooting: [
    {
      problem: 'ValueError: operands could not be broadcast together with shapes (2,3) (2,)',
      fix: 'Shapes are compared from the right and must be equal or 1. If you meant one value per row, reshape: `arr / per_row[:, np.newaxis]`.',
    },
    {
      problem: 'ValueError: The truth value of an array with more than one element is ambiguous',
      fix: 'You used `if arr > 0:` or `and`/`or` on arrays. Use `(arr > 0).any()` / `.all()`, or `&`/`|` with parentheses.',
    },
    {
      problem: 'An integer column suddenly has dtype float64',
      fix: 'It contains a missing value (NaN is a float). Fill or drop the missing values, or use a nullable integer type in pandas (`Int64`).',
    },
  ],
  references: [
    { title: 'NumPy: the absolute basics for beginners', url: 'https://numpy.org/doc/stable/user/absolute_beginners.html', publisher: NUMPY },
    { title: 'NumPy: Broadcasting', url: 'https://numpy.org/doc/stable/user/basics.broadcasting.html', publisher: NUMPY },
    { title: 'NumPy: Data types', url: 'https://numpy.org/doc/stable/user/basics.types.html', publisher: NUMPY },
    { title: 'Floating-point arithmetic: issues and limitations', url: 'https://docs.python.org/3/tutorial/floatingpoint.html', publisher: PYDOCS },
  ],
};

/* ====================================================================== */
/* Lesson 4.2 — pandas: Series, DataFrames, selection and cleaning        */
/* ====================================================================== */

export const lessonPandasCleaning: Lesson = {
  id: 'p2-pandas-selection-cleaning',
  title: 'pandas DataFrames: loading, selecting and cleaning messy data',
  summary:
    'The DataFrame mental model, loc/iloc selection, boolean filtering, and the standard cleaning toolkit — strings, numbers, dates, duplicates and missing values — applied to a messy orders export.',
  minutes: 75,
  objectives: [
    'Describe a DataFrame as labelled columns (Series) sharing one index',
    'Load a CSV with read_csv and inspect it with head, info, dtypes and describe',
    'Select rows and columns with [], .loc and .iloc, and filter with boolean masks',
    'Clean strings, coerce numbers and dates, remove duplicates and handle missing values',
    'Avoid the SettingWithCopy / chained-assignment trap by using .loc and assign',
  ],
  blocks: [
    {
      type: 'text',
      md: md`## Why pandas exists

The csv module (Module 3) gives you rows as dicts of strings. To answer "revenue per country last week" you then write loops, conversions and accumulators by hand — fine for a script, slow and verbose for exploration. **pandas** gives you a **DataFrame**: an in-memory table with named, typed columns and vectorised operations, plus readers and writers for CSV, JSON, Excel, Parquet and SQL.

For a data engineer pandas is the everyday tool to:

- **explore** a new source ("what does this export actually contain?"),
- **clean and reshape** small-to-medium datasets (up to a few GB on a laptop),
- **prototype** transformations before they move to SQL/dbt or Spark,
- **glue** systems together (API → DataFrame → Parquet/Postgres).

**When not to use pandas:** data larger than about a third of your RAM (pandas often needs 2–5× the file size in memory), heavy production transformations that belong in the warehouse (SQL/dbt), or high-performance jobs where Polars or DuckDB are faster. Lesson 4.4 covers those choices.

## The mental model: Series + Index = DataFrame

A **Series** is a one-dimensional array (NumPy underneath) with a label for each element — the **index**. A **DataFrame** is a dict of Series that share the same index.

\`\`\`mermaid
flowchart LR
    subgraph DF["DataFrame orders"]
      direction LR
      I["index<br/>0<br/>1<br/>2"] --- C1["order_id (int64)<br/>1001<br/>1002<br/>1003"] --- C2["country (object)<br/>DE<br/>FR<br/>ES"] --- C3["amount (float64)<br/>19.9<br/>1250.0<br/>5.0"]
    end
\`\`\`

\`\`\`python
import pandas as pd

s = pd.Series([19.9, 1250.0, 5.0], name="amount")
df = pd.DataFrame({
    "order_id": [1001, 1002, 1003],
    "country": ["DE", "FR", "ES"],
    "amount": [19.9, 1250.0, 5.0],
})
df["amount"]          # a Series
df[["order_id", "amount"]]   # a DataFrame (note the double brackets: a list of columns)
df.shape              # (3, 3)
df.dtypes             # one dtype per column
\`\`\`

The index is what pandas uses to **align** data: adding two Series matches labels, not positions. That is powerful (and occasionally surprising) — always know what your index is. After filtering or sorting, \`reset_index(drop=True)\` gives you a clean 0..n-1 index again.

## Loading and inspecting

\`\`\`python
orders = pd.read_csv("data/orders_raw.csv")
orders.head()          # first 5 rows
orders.info()          # columns, non-null counts, dtypes, memory
orders.describe()      # count/mean/min/max for numeric columns
orders["status"].value_counts(dropna=False)   # frequency of each value, including missing
orders.isna().sum()    # missing values per column
\`\`\`

Run these **every time** you meet a new source. On the Kestrel export they immediately show that \`amount\` is not numeric (dtype \`object\`, meaning "Python objects", here strings), because one row contains \`abc\`. read_csv infers a type per column; a single bad value turns the whole column into strings.

Useful read_csv parameters: \`dtype={"customer_id": "string"}\` to force types, \`usecols=[...]\` to load fewer columns, \`parse_dates=["order_date"]\`, \`na_values=["n/a", "-"]\` for extra missing markers, \`sep=";"\`, \`encoding="utf-8-sig"\`, and \`nrows=1000\` to peek at a huge file.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-q-pandas-double-brackets',
          prompt: 'What does `df[["order_id", "amount"]]` return?',
          options: [
            'A Series with two values',
            'A DataFrame with the two columns',
            'The rows labelled "order_id" and "amount"',
            'A KeyError, because you must use .loc for columns',
          ],
          answer: 1,
          explanation:
            'Passing a **list** of column names returns a DataFrame with those columns. A single name (`df["amount"]`) returns a Series. Plain `[]` with labels selects columns, not rows; `.loc` is optional here.',
          tags: ['python-pandas'],
        },
        {
          kind: 'truefalse',
          id: 'p2-q-pandas-object-dtype',
          prompt:
            'If `read_csv` gives the `amount` column dtype `object`, at least one value in that column could not be parsed as a number.',
          answer: true,
          explanation:
            'read_csv chooses one type per column. Numeric columns become int64/float64; if any value is non-numeric (like "abc" or "1,250.00") the column stays as strings (object, or the string dtype in newer pandas). Check with `pd.to_numeric(col, errors="coerce")` and look at what became NaN.',
          tags: ['python-pandas', 'python-dtypes'],
        },
      ],
    },
    {
      type: 'text',
      md: md`## Selecting rows and columns

pandas has two explicit indexers. Prefer them over guessing:

- \`.loc[rows, columns]\` — by **label** (index labels and column names), and by boolean mask.
- \`.iloc[rows, columns]\` — by **integer position**, like a list.

\`\`\`python
orders.loc[0, "email"]                    # one value: row label 0, column "email"
orders.loc[:, ["order_id", "amount"]]     # all rows, two columns
orders.iloc[0:3]                          # first three rows by position
orders.iloc[-1]                           # last row (a Series)
\`\`\`

### Filtering with boolean masks

Exactly like NumPy: a comparison yields a boolean Series, which selects rows.

\`\`\`python
de = orders[orders["country"] == "DE"]
big_de = orders.loc[(orders["country"] == "DE") & (orders["amount"] > 50), ["order_id", "amount"]]
open_orders = orders[orders["status"].isin(["placed", "shipped"])]
no_email = orders[orders["email"].isna()]
\`\`\`

\`.query("country == 'DE' and amount > 50")\` is an alternative that reads like SQL.

### Creating and changing columns — safely

\`\`\`python
orders["amount_eur"] = orders["amount"] * 0.92                 # new column, vectorised
orders.loc[orders["country"] == "UK", "country"] = "GB"        # conditional update with .loc
orders = orders.assign(is_big=orders["amount"] > 100)          # returns a new DataFrame
\`\`\`

Never write \`orders[orders["country"] == "UK"]["country"] = "GB"\` (two brackets in a row = **chained assignment**). The first bracket may return a *copy*, and the assignment then changes the copy, not \`orders\`. Older pandas warns with \`SettingWithCopyWarning\`; pandas 3 (Copy-on-Write) makes it never modify the original. One \`.loc[mask, column] = value\` always works.

## The cleaning toolkit

Here is the Kestrel export you will clean in the exercise:

\`\`\`text
order_id,customer_id,email,country,order_date,amount,status
1001,c1, Ana@Example.com ,de,2026-11-01,19.90,shipped
1004,c4,chloe@example.com,DE,2026-11-02,abc,placed
1007,c6,eve@example.com, nl ,2026-11-04,,placed
...
\`\`\`

### Strings: the \`.str\` accessor

\`\`\`python
orders["email"] = orders["email"].str.strip().str.lower()
orders["country"] = orders["country"].str.strip().str.upper()
orders["status"] = orders["status"].str.strip().str.lower()
\`\`\`

\`.str\` methods are vectorised versions of the Python string methods, and they pass missing values through untouched (a missing email stays missing instead of raising). Others you will use: \`.str.contains("@")\`, \`.str.replace(",", "")\`, \`.str.split("-", expand=True)\`, \`.str.len()\`.

### Numbers: \`pd.to_numeric(..., errors="coerce")\`

\`\`\`python
orders["amount"] = pd.to_numeric(orders["amount"], errors="coerce")
\`\`\`

\`errors="coerce"\` turns anything unparsable (\`"abc"\`, empty) into NaN instead of raising. That is the right default for cleaning **if you then deal with the NaN explicitly** — count them, quarantine them, or drop them with a logged reason. Silently coercing and forgetting is how revenue disappears from reports.

### Dates: \`pd.to_datetime\`

\`\`\`python
orders["order_date"] = pd.to_datetime(orders["order_date"], format="%Y-%m-%d", errors="coerce")
orders["order_date"].dt.day_name()   # .dt accessor: year, month, day_name(), floor("D") ...
\`\`\`

Always pass \`format=\` when you know it: it is faster and avoids ambiguous guesses such as 03/04 meaning March or April. For timestamps with offsets use \`utc=True\` (Module 3: store in UTC).

### Missing values

\`\`\`python
orders.isna().sum()                              # how many per column
orders = orders.dropna(subset=["amount"])        # drop rows missing a REQUIRED field
orders["email"] = orders["email"].fillna("unknown@invalid")   # only if the business agrees!
\`\`\`

Decide per column: required fields → reject the row (and keep the rejects somewhere); optional fields → leave missing, or fill with a documented default. Filling a numeric column with 0 changes averages; do it only when 0 is really the meaning.

### Duplicates

\`\`\`python
orders.duplicated().sum()                                     # fully identical rows
orders = orders.drop_duplicates(subset=["order_id"], keep="first")   # one row per business key
\`\`\`

Deduplicate on the **business key** (here \`order_id\`), not only on identical rows — the same order exported twice with a changed status is still one order. Which copy to keep (\`first\`, \`last\`, or the latest \`updated_at\`) is a rule you must decide and document.

### Putting it together: a cleaning function

\`\`\`python
def clean_orders(path):
    df = pd.read_csv(path)
    df = df.assign(
        email=df["email"].str.strip().str.lower(),
        country=df["country"].str.strip().str.upper(),
        amount=pd.to_numeric(df["amount"], errors="coerce"),
    )
    df = df[df["amount"] > 0]            # NaN > 0 is False, so this also drops missing amounts
    return df.drop_duplicates(subset=["order_id"]).reset_index(drop=True)
\`\`\`

Note the shape: **one function, input path in, clean DataFrame out**, no printing, no global state. That makes it testable (Module 5) and reusable from a notebook, a script or an Airflow task.

## How a data team uses this

At Kestrel the marketplace partners deliver daily CSV files. The ingestion job loads each file with pandas, applies a cleaning function like the one above, writes rejected rows (bad amount, missing order id) to a \`rejects/\` folder with a reason column, and loads the clean rows to Postgres. A Slack alert fires when the reject rate exceeds 2 %. The analysts never see \`abc\` in an amount column — and the data engineer can answer "why is order 1004 missing?" in one minute by opening the rejects file.`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Keep the rejects',
      md: md`Before you drop rows, capture them: \`rejects = df[df["amount"].isna() | (df["amount"] <= 0)]\`. Write them out with a \`reason\` column. Dropping without a trace makes reconciliation ("source sent 9 rows, we loaded 5 — why?") impossible.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-q-pandas-chained-assignment',
          prompt: 'Which line reliably sets `country` to "GB" for rows where it is "UK"?',
          options: [
            'df[df["country"] == "UK"]["country"] = "GB"',
            'df.loc[df["country"] == "UK", "country"] = "GB"',
            'df["country"][df["country"] == "UK"] == "GB"',
            'df.where(df["country"] == "UK", "GB")',
          ],
          answer: 1,
          explanation:
            'A single `.loc[mask, column] = value` modifies `df` itself. The first option is chained assignment and may modify a temporary copy; the third uses `==` (a comparison, not an assignment); `df.where` keeps values where the condition is True and replaces the *others*, across all columns.',
          tags: ['python-pandas'],
        },
        {
          kind: 'mcq',
          id: 'p2-q-pandas-coerce',
          prompt: 'What does `pd.to_numeric(pd.Series(["19.90", "abc", ""]), errors="coerce")` return?',
          options: ['[19.9, 0.0, 0.0]', 'It raises ValueError', '[19.9, NaN, NaN]', '["19.90", NaN, NaN]'],
          answer: 2,
          explanation:
            'With `errors="coerce"`, values that cannot be parsed become NaN and the result is float64. The default `errors="raise"` would raise on "abc". Nothing becomes 0 — you must decide what to do with the NaN.',
          tags: ['python-pandas', 'python-missing-data'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-ex-pandas-clean-orders',
        title: 'Clean the partner orders export',
        difficulty: 'intermediate',
        packages: ['pandas'],
        tags: ['python-pandas', 'python-data-cleaning', 'python-missing-data'],
        files: { 'data/orders_raw.csv': ORDERS_RAW_CSV },
        prompt: md`\`data/orders_raw.csv\` is a messy partner export (open it in the file panel). Write \`clean_orders(path)\` that returns a **clean DataFrame**:

1. \`email\`: stripped and lower-cased (missing emails stay missing — the row is kept).
2. \`country\` and \`status\`: stripped; \`country\` upper-case, \`status\` lower-case.
3. \`amount\`: numeric (float). Unparsable or empty amounts become missing.
4. \`order_date\`: a real datetime column (format \`YYYY-MM-DD\`).
5. Drop rows whose amount is missing or **not positive** (\`<= 0\`).
6. Keep one row per \`order_id\` (the first occurrence).
7. Sort by \`order_id\` and reset the index to 0..n-1.

Keep all original columns. Do not modify the file.`,
        starter: md`import pandas as pd


def clean_orders(path):
    df = pd.read_csv(path)
    # TODO: clean strings, coerce amount and order_date, drop bad rows and duplicates
    return df


clean = clean_orders("data/orders_raw.csv")
print(clean)
print(clean.dtypes)
`,
        hints: [
          'Start with `df.info()` and `df["amount"].unique()` to see what is wrong. String cleaning: `df["email"].str.strip().str.lower()`.',
          '`pd.to_numeric(df["amount"], errors="coerce")` and `pd.to_datetime(df["order_date"], format="%Y-%m-%d")`. Then `df = df[df["amount"] > 0]` drops both NaN and non-positive amounts, because `NaN > 0` is False.',
          'Finish with `df.drop_duplicates(subset=["order_id"], keep="first").sort_values("order_id").reset_index(drop=True)`.',
        ],
        solution: md`import pandas as pd


def clean_orders(path):
    df = pd.read_csv(path)
    df = df.assign(
        email=df["email"].str.strip().str.lower(),
        country=df["country"].str.strip().str.upper(),
        status=df["status"].str.strip().str.lower(),
        amount=pd.to_numeric(df["amount"], errors="coerce"),
        order_date=pd.to_datetime(df["order_date"], format="%Y-%m-%d"),
    )
    df = df[df["amount"] > 0]
    return (
        df.drop_duplicates(subset=["order_id"], keep="first")
        .sort_values("order_id")
        .reset_index(drop=True)
    )


clean = clean_orders("data/orders_raw.csv")
print(clean)
print(clean.dtypes)
`,
        solutionExplanation: md`\`assign\` builds all cleaned columns in one expression and returns a new DataFrame, which avoids chained-assignment problems. The \`.str\` methods skip missing values, so order 1003 keeps its (missing) email.

\`df["amount"] > 0\` does two jobs at once: it removes negative/zero amounts (order 1006, a return) and — because comparisons with NaN are False — the rows whose amount could not be parsed (1004 \`abc\`, 1007 empty). In a production job you would first save those rows as rejects with a reason.

Deduplication happens on the **business key** \`order_id\`; the duplicate 1001 line disappears. Order 1008 (\`BO@example.com\`, \` Shipped\`) shows why normalising case and whitespace matters: without it, grouping by status or email would split one customer or one status into several.`,
        tests: [
          {
            name: 'keeps exactly the 5 valid, unique orders in order',
            code: md`c = clean_orders("data/orders_raw.csv")
assert list(c["order_id"]) == [1001, 1002, 1003, 1005, 1008], f"expected orders 1001, 1002, 1003, 1005, 1008; got {list(c['order_id'])}"
assert list(c.index) == [0, 1, 2, 3, 4], "reset the index to 0..n-1 after filtering"`,
          },
          {
            name: 'amount and order_date have real types',
            code: md`import pandas as pd
c = clean_orders("data/orders_raw.csv")
assert pd.api.types.is_float_dtype(c["amount"]), f"amount should be float, got {c['amount'].dtype}"
assert pd.api.types.is_datetime64_any_dtype(c["order_date"]), f"order_date should be datetime, got {c['order_date'].dtype}"
assert round(float(c["amount"].sum()), 2) == 1377.4, f"total amount should be 1377.40, got {c['amount'].sum()}"`,
          },
          {
            name: 'strings are normalised and missing email is kept',
            code: md`import pandas as pd
c = clean_orders("data/orders_raw.csv").set_index("order_id")
assert c.loc[1001, "email"] == "ana@example.com", f"got {c.loc[1001, 'email']!r}"
assert c.loc[1008, "email"] == "bo@example.com", f"got {c.loc[1008, 'email']!r}"
assert list(c["country"]) == ["DE", "FR", "ES", "IT", "FR"], f"got {list(c['country'])}"
assert c.loc[1008, "status"] == "shipped" and c.loc[1002, "status"] == "delivered", "status should be stripped and lower-case"
assert pd.isna(c.loc[1003, "email"]), "order 1003 has no email: keep the row, leave the email missing"`,
          },
          {
            name: 'the input file is not modified',
            code: md`from pathlib import Path
assert Path("data/orders_raw.csv").read_text().count("\n") == 10, "do not write back to the raw file"`,
          },
        ],
      },
    },
  ],
  commonMistakes: [
    'Assuming read_csv typed a column correctly without checking `df.dtypes` / `df.info()`.',
    'Chained assignment (`df[mask]["col"] = x`) — use `df.loc[mask, "col"] = x` or `assign`.',
    'Using `errors="coerce"` and then never looking at the NaN it produced, so bad rows vanish silently.',
    'Deduplicating only fully identical rows instead of on the business key.',
    'Filling missing numeric values with 0 by reflex, which distorts sums and averages.',
    'Forgetting `reset_index(drop=True)` and then using positional assumptions on a gappy index.',
  ],
  troubleshooting: [
    {
      problem: 'KeyError: "amount" although the column is clearly there',
      fix: 'The header probably has whitespace or a BOM (`" amount"`, `"\\ufeffamount"`). Inspect `df.columns.tolist()`; read with `encoding="utf-8-sig"` and/or `df.columns = df.columns.str.strip()`.',
    },
    {
      problem: 'SettingWithCopyWarning (pandas 2) or my change "did nothing" (pandas 3)',
      fix: 'You modified a slice. Take an explicit copy (`subset = df[mask].copy()`) or assign through a single `.loc[mask, col] = value` on the original DataFrame.',
    },
    {
      problem: "AttributeError: Can only use .str accessor with string values",
      fix: 'The column is not text (e.g. all-numeric or all-missing). Convert first with `.astype("string")`, or check why the column has an unexpected type.',
    },
  ],
  references: [
    { title: '10 minutes to pandas', url: 'https://pandas.pydata.org/docs/user_guide/10min.html', publisher: PANDAS },
    { title: 'pandas: Indexing and selecting data', url: 'https://pandas.pydata.org/docs/user_guide/indexing.html', publisher: PANDAS },
    { title: 'pandas: Working with missing data', url: 'https://pandas.pydata.org/docs/user_guide/missing_data.html', publisher: PANDAS },
    { title: 'pandas: Working with text data', url: 'https://pandas.pydata.org/docs/user_guide/text.html', publisher: PANDAS },
    { title: 'pandas: Copy-on-Write', url: 'https://pandas.pydata.org/docs/user_guide/copy_on_write.html', publisher: PANDAS },
    { title: 'pandas.read_csv', url: 'https://pandas.pydata.org/docs/reference/api/pandas.read_csv.html', publisher: PANDAS },
  ],
};
