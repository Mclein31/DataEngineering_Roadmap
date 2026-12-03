import type { Lesson } from '../../types';
import { md } from './md';

const PANDAS = 'pandas development team';

const ORDERS_CSV = [
  'order_id,customer_id,order_date,amount',
  '1,c1,2026-11-01,20.00',
  '2,c2,2026-11-01,35.50',
  '3,c1,2026-11-02,12.25',
  '4,c3,2026-11-02,8.00',
  '5,c9,2026-11-03,99.00',
  '6,c2,2026-11-03,40.00',
  '7,c4,2026-11-04,15.75',
  '',
].join('\n');

const CUSTOMERS_CSV = [
  'customer_id,name,segment',
  'c1,Ana,consumer',
  'c2,Bo,business',
  'c3,Chloe,consumer',
  'c4,Dan,business',
  'c5,Eve,consumer',
  '',
].join('\n');

const ORDER_EVENTS_CSV = [
  'order_id,ordered_at,country,amount',
  '1,2026-11-01T09:10:00Z,DE,20.0',
  '2,2026-11-01T15:30:00Z,FR,35.5',
  '3,2026-11-01T23:50:00Z,DE,12.25',
  '4,2026-11-03T08:00:00Z,DE,8.0',
  '5,2026-11-03T12:00:00Z,FR,99.0',
  '6,2026-11-04T10:00:00Z,IT,40.0',
  '',
].join('\n');

/** Deterministic 3,000-row order-lines file for the memory/chunking exercise. */
function makeOrderLines(): string {
  const statuses = ['placed', 'shipped', 'delivered', 'returned'];
  const countries = ['DE', 'FR', 'ES', 'IT', 'NL'];
  const rows = ['line_id,status,country,quantity,unit_price'];
  for (let i = 1; i <= 3000; i++) {
    const status = statuses[(i * 7) % 4];
    const country = countries[(i * 3) % 5];
    const quantity = (i % 5) + 1;
    const price = (5 + ((i * 37) % 200) / 4).toFixed(2);
    rows.push(`${i},${status},${country},${quantity},${price}`);
  }
  return rows.join('\n') + '\n';
}
export const ORDER_LINES_CSV = makeOrderLines();

/* ====================================================================== */
/* Lesson 4.3 — groupby, merge, pivot, time series                         */
/* ====================================================================== */

export const lessonPandasAnalysis: Lesson = {
  id: 'p2-pandas-groupby-merge-pivot',
  title: 'Aggregating, joining and reshaping: groupby, merge, pivot and time series',
  summary:
    'The split-apply-combine pattern, SQL-style joins with merge (and how they silently duplicate or drop rows), pivot tables, and resampling time series with gap filling.',
  minutes: 80,
  objectives: [
    'Aggregate with groupby and named aggregation, and explain split-apply-combine',
    'Join DataFrames with merge, choosing how= deliberately and guarding with validate= and indicator=',
    'Reshape long data to wide with pivot_table and back with melt',
    'Bucket timestamps by day/week with resample or dt.floor and fill missing days explicitly',
    'Compute rolling windows for trend metrics',
  ],
  blocks: [
    {
      type: 'text',
      md: md`## Why: most business questions are "per something"

"Revenue **per country**", "orders **per customer segment**", "returns **per week**": almost every report is an aggregation over groups, often after combining two sources (orders + customers) and reshaping the result (countries as columns). In SQL you write \`GROUP BY\`, \`JOIN\` and \`CASE\`/\`FILTER\` pivots — Phase 3 covers those. pandas offers the same operations in Python, which is ideal for files and API data that are not (yet) in a database.

## groupby: split, apply, combine

\`\`\`mermaid
flowchart LR
    A["orders<br/>DE 20<br/>FR 35.5<br/>DE 12.25"] -->|split by country| B1["DE: 20, 12.25"]
    A --> B2["FR: 35.5"]
    B1 -->|apply sum| C1["DE 32.25"]
    B2 -->|apply sum| C2["FR 35.5"]
    C1 --> D["combine<br/>country | revenue"]
    C2 --> D
\`\`\`

\`\`\`python
import pandas as pd
orders = pd.read_csv("data/orders.csv", parse_dates=["order_date"])

orders.groupby("customer_id")["amount"].sum()          # a Series indexed by customer_id
orders.groupby("customer_id")["amount"].agg(["count", "sum", "mean"])

# Named aggregation: choose the output column names yourself (clearest form)
per_customer = (
    orders.groupby("customer_id", as_index=False)
    .agg(orders=("order_id", "count"), revenue=("amount", "sum"), first_order=("order_date", "min"))
    .sort_values("revenue", ascending=False)
)
\`\`\`

- \`as_index=False\` (or \`.reset_index()\` afterwards) keeps the group key as a normal column — what you want before writing a CSV or joining again.
- \`count\` counts **non-missing** values; \`size\` counts rows. Same distinction as SQL \`COUNT(col)\` vs \`COUNT(*)\`.
- Rows whose key is missing (NaN) are dropped from groups by default — pass \`dropna=False\` if "unknown" should be its own group.
- Need a per-row value relative to its group (share of customer revenue)? Use \`transform\`: \`orders["share"] = orders["amount"] / orders.groupby("customer_id")["amount"].transform("sum")\`. \`transform\` returns a result aligned with the original rows instead of one row per group.

## merge: joins in pandas

\`pd.merge(left, right, on=..., how=...)\` (or \`left.merge(right, ...)\`) is a SQL join:

| \`how=\` | keeps | SQL |
|---|---|---|
| \`"inner"\` (default!) | only keys present in both | \`INNER JOIN\` |
| \`"left"\` | all left rows; right columns NaN when no match | \`LEFT JOIN\` |
| \`"right"\` | all right rows | \`RIGHT JOIN\` |
| \`"outer"\` | everything | \`FULL OUTER JOIN\` |

\`\`\`python
customers = pd.read_csv("data/customers.csv")
enriched = orders.merge(customers, on="customer_id", how="left", validate="many_to_one", indicator=True)
enriched["_merge"].value_counts()    # left_only = orders whose customer we do not know
\`\`\`

Two classic data bugs live here, and both are **silent**:

1. **Dropped rows.** The default \`how="inner"\` removes order 5 because customer \`c9\` is not in the customer file — and with it €99 of revenue. For fact-to-dimension joins (orders → customers) you almost always want \`how="left"\`, then decide what "unknown customer" means.
2. **Duplicated rows (fan-out).** If the customer file accidentally contains \`c1\` twice, every order of \`c1\` appears twice after the merge and revenue doubles. \`validate="many_to_one"\` makes pandas **raise \`MergeError\`** instead of silently fanning out. Use \`"one_to_one"\`, \`"one_to_many"\` or \`"many_to_one"\` to state your assumption.

\`indicator=True\` adds a \`_merge\` column (\`both\`, \`left_only\`, \`right_only\`) — perfect for logging "3 orders had no matching customer". Always compare row counts before and after a join: \`assert len(enriched) == len(orders)\` for a left many-to-one join.`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: 'Trusting the default join',
      md: md`\`orders.merge(customers, on="customer_id")\` is an **inner** join. Every order with an unknown or late-arriving customer disappears from revenue — no error, no warning. Write \`how=\` explicitly every time, and check \`len()\` before and after.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-q-pandas-merge-fanout',
          prompt:
            'After `orders.merge(customers, on="customer_id", how="left")` the result has more rows than `orders`. What is the most likely cause?',
          options: [
            'Some orders have no matching customer',
            'customer_id is duplicated in `customers`, so matching orders are repeated',
            'how="left" always adds the unmatched customers at the end',
            'merge sorts the result',
          ],
          answer: 1,
          explanation:
            'A left join keeps every left row once per matching right row. Duplicate keys on the right side fan out the left rows. Unmatched orders are kept once (with NaN), so they do not add rows; unmatched customers are only added by right/outer joins. Guard with `validate="many_to_one"`.',
          tags: ['python-pandas', 'python-joins'],
        },
        {
          kind: 'fill',
          id: 'p2-q-pandas-transform',
          prompt:
            'To add each order\'s share of its customer\'s total, divide `amount` by `orders.groupby("customer_id")["amount"].___("sum")`, which returns a result aligned with the original rows.',
          answers: [['transform']],
          explanation:
            '`transform` broadcasts the group result back to every row of the group (same length as the input). `agg`/`sum` would return one row per customer, which no longer lines up with the orders.',
          tags: ['python-pandas', 'python-groupby'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-ex-pandas-revenue-by-segment',
        title: 'Revenue per customer segment (without losing orders)',
        difficulty: 'intermediate',
        packages: ['pandas'],
        tags: ['python-pandas', 'python-joins', 'python-groupby'],
        files: { 'data/orders.csv': ORDERS_CSV, 'data/customers.csv': CUSTOMERS_CSV },
        prompt: md`Marketing wants revenue per customer **segment**. Implement \`revenue_by_segment(orders, customers)\` (two DataFrames) returning a DataFrame with columns, in this order:

\`segment\`, \`orders\` (number of orders), \`revenue\` (sum of amount), \`avg_order_value\` (revenue / orders, rounded to 2 decimals)

Rules:
- **No order may be lost**: orders whose customer is not in \`customers\` count under segment \`"unknown"\`.
- If \`customers\` contains a duplicated \`customer_id\`, the function must **raise** \`pandas.errors.MergeError\` instead of double-counting (hint: \`validate=\`).
- Sort by \`revenue\` descending and reset the index.

The CSV files are loaded for you at the bottom.`,
        starter: md`import pandas as pd


def revenue_by_segment(orders, customers):
    merged = orders.merge(customers, on="customer_id")
    return merged.groupby("segment")["amount"].sum()


orders = pd.read_csv("data/orders.csv")
customers = pd.read_csv("data/customers.csv")
print(revenue_by_segment(orders, customers))
`,
        hints: [
          'The starter uses the default inner join: order 5 (customer c9) disappears. Use `how="left"` and add `validate="many_to_one"`.',
          'After the merge, `merged["segment"] = merged["segment"].fillna("unknown")`. Then use named aggregation: `.groupby("segment", as_index=False).agg(orders=("order_id", "count"), revenue=("amount", "sum"))`.',
          'Finish with `result["avg_order_value"] = (result["revenue"] / result["orders"]).round(2)` and `result.sort_values("revenue", ascending=False).reset_index(drop=True)`.',
        ],
        solution: md`import pandas as pd


def revenue_by_segment(orders, customers):
    merged = orders.merge(
        customers[["customer_id", "segment"]],
        on="customer_id",
        how="left",
        validate="many_to_one",
    )
    merged["segment"] = merged["segment"].fillna("unknown")
    result = merged.groupby("segment", as_index=False).agg(
        orders=("order_id", "count"),
        revenue=("amount", "sum"),
    )
    result["avg_order_value"] = (result["revenue"] / result["orders"]).round(2)
    return result.sort_values("revenue", ascending=False).reset_index(drop=True)


orders = pd.read_csv("data/orders.csv")
customers = pd.read_csv("data/customers.csv")
print(revenue_by_segment(orders, customers))
`,
        solutionExplanation: md`The left join keeps all 7 orders; \`validate="many_to_one"\` turns the "customer file has duplicates" data bug into a loud \`MergeError\` instead of doubled revenue. Selecting only \`customer_id\` and \`segment\` from \`customers\` before merging avoids dragging unneeded columns (and name clashes) along.

The interesting result: **unknown** is the largest segment (€99 from customer \`c9\`). With the starter's inner join that revenue silently vanished — a real report would have under-stated revenue by more than 40 %. Surfacing "unknown" makes the data-quality problem visible so someone fixes the customer feed.`,
        tests: [
          {
            name: 'returns the expected columns and rows, sorted by revenue',
            code: md`import pandas as pd
r = revenue_by_segment(pd.read_csv("data/orders.csv"), pd.read_csv("data/customers.csv"))
assert list(r.columns) == ["segment", "orders", "revenue", "avg_order_value"], f"columns: {list(r.columns)}"
assert list(r["segment"]) == ["unknown", "business", "consumer"], f"segments (sorted by revenue): {list(r['segment'])}"
assert list(r.index) == [0, 1, 2], "reset the index"`,
          },
          {
            name: 'no order is lost and the numbers are right',
            code: md`import pandas as pd
r = revenue_by_segment(pd.read_csv("data/orders.csv"), pd.read_csv("data/customers.csv")).set_index("segment")
assert int(r["orders"].sum()) == 7, f"all 7 orders must be counted, got {int(r['orders'].sum())}"
assert round(float(r.loc["business", "revenue"]), 2) == 91.25, f"business revenue: {r.loc['business', 'revenue']}"
assert round(float(r.loc["consumer", "revenue"]), 2) == 40.25, f"consumer revenue: {r.loc['consumer', 'revenue']}"
assert float(r.loc["consumer", "avg_order_value"]) == 13.42, f"consumer AOV: {r.loc['consumer', 'avg_order_value']}"
assert float(r.loc["unknown", "revenue"]) == 99.0, "the order of unknown customer c9 must count under 'unknown'"`,
          },
          {
            name: 'duplicated customers raise MergeError',
            code: md`import pandas as pd
from pandas.errors import MergeError
dup = pd.concat([pd.read_csv("data/customers.csv"), pd.DataFrame([{"customer_id": "c1", "name": "Ana B", "segment": "business"}])])
try:
    revenue_by_segment(pd.read_csv("data/orders.csv"), dup)
except MergeError:
    pass
else:
    raise AssertionError("a duplicated customer_id must raise MergeError (use validate='many_to_one')")`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`## Reshaping: pivot_table and melt

Data arrives **long** (one row per order) but people often want it **wide** (one row per day, one column per country):

\`\`\`python
daily = orders.pivot_table(
    index="order_date", columns="country", values="amount",
    aggfunc="sum", fill_value=0,
)
\`\`\`

\`pivot_table\` is groupby-by-two-keys plus "unstack the second key into columns". \`fill_value=0\` fills the day/country combinations that had no orders (here 0 really means "no revenue", so it is correct). The opposite operation, wide → long, is \`melt\`:

\`\`\`python
long = daily.reset_index().melt(id_vars="order_date", var_name="country", value_name="revenue")
\`\`\`

Rule of thumb: **store and process long, present wide.** Long data is what databases, groupby and plotting libraries want; wide data is what humans read in a spreadsheet.

## Time series: bucketing, gaps and rolling windows

pandas has first-class support for timestamps. First make the column a real datetime — for event timestamps, in UTC (Module 3):

\`\`\`python
events = pd.read_csv("data/order_events.csv")
events["ordered_at"] = pd.to_datetime(events["ordered_at"], utc=True)
\`\`\`

Then bucket by period:

\`\`\`python
# Option A: resample a datetime-indexed Series (fills empty periods automatically)
per_day = events.set_index("ordered_at")["amount"].resample("D").sum()

# Option B: floor to the day and group (empty days are simply absent!)
events["day"] = events["ordered_at"].dt.floor("D")
per_day_b = events.groupby("day")["amount"].sum()
\`\`\`

Frequency strings: \`"D"\` day, \`"h"\` hour, \`"W-MON"\` weeks ending Monday, \`"MS"\` month start, \`"ME"\` month end (pandas ≥ 2.2; older code uses \`"M"\`).

**Gaps are the time-series trap.** If nobody ordered on 2 November, option B has no row for that day. A chart then draws a straight line from the 1st to the 3rd, and a "3-day rolling average" silently averages over *4* calendar days. Make missing days explicit:

\`\`\`python
full = per_day_b.asfreq("D", fill_value=0)     # reindex to every day in the range
\`\`\`

### Rolling windows

\`\`\`python
full.rolling(3, min_periods=1).sum()      # 3-day moving total (needs a gap-free daily index!)
full.rolling("7D").mean()                 # time-based window on a DatetimeIndex
\`\`\`

\`min_periods=1\` lets the first rows produce a value from fewer than 3 days instead of NaN.

## How a data team uses this

Kestrel's daily trading report is exactly this lesson: events from the orders API → UTC timestamps → pivot by day × country → gap-fill → 7-day rolling revenue for the trend line. In production the heavy version runs in SQL/dbt in the warehouse; the pandas version is how a data engineer prototypes it on a sample, reconciles it against the warehouse output, and builds the occasional one-off analysis that does not justify a dbt model.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'truefalse',
          id: 'p2-q-pandas-groupby-gaps',
          prompt:
            'Grouping orders by `ordered_at.dt.floor("D")` returns a row for every calendar day in the range, with 0 for days without orders.',
          answer: false,
          explanation:
            'groupby only produces groups that exist in the data; days without orders are absent. Use `resample("D")` on a DatetimeIndex, or `.asfreq("D", fill_value=0)` / `reindex(pd.date_range(...))` to make gaps explicit before rolling windows or charts.',
          tags: ['python-pandas', 'python-time-series'],
        },
        {
          kind: 'mcq',
          id: 'p2-q-pandas-long-wide',
          prompt: 'You have one row per (day, country, revenue). Which call produces one row per day and one column per country?',
          options: [
            'df.melt(id_vars="day")',
            'df.pivot_table(index="day", columns="country", values="revenue", aggfunc="sum")',
            'df.groupby("country").sum()',
            'df.T',
          ],
          answer: 1,
          explanation:
            '`pivot_table` turns the values of `country` into columns (long → wide). `melt` goes the other way (wide → long); `groupby("country")` gives one row per country; `.T` transposes rows and columns without regrouping.',
          tags: ['python-pandas', 'python-reshaping'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-ex-pandas-daily-pivot',
        title: 'Daily revenue per country with gap filling',
        difficulty: 'intermediate',
        packages: ['pandas'],
        tags: ['python-pandas', 'python-time-series', 'python-reshaping'],
        files: { 'data/order_events.csv': ORDER_EVENTS_CSV },
        prompt: md`Build the data behind Kestrel's daily trading chart from \`data/order_events.csv\`.

1. \`daily_revenue(events)\` takes the raw DataFrame and returns a **wide** DataFrame:
   - index: one entry per **calendar day** (UTC, as tz-aware timestamps at midnight) from the first to the last order day — **including days without orders**;
   - one column per country (\`DE\`, \`FR\`, \`IT\`, sorted), values = summed amount, \`0\` where there was no revenue.
2. \`rolling_total(daily, days)\` returns a Series: the total revenue across all countries per day, summed over a rolling window of \`days\` days (\`min_periods=1\`).

Do not modify the \`events\` DataFrame passed in (work on a copy or use \`assign\`).`,
        starter: md`import pandas as pd


def daily_revenue(events):
    events["day"] = events["ordered_at"].str[:10]
    return events.pivot_table(index="day", columns="country", values="amount", aggfunc="sum")


def rolling_total(daily, days):
    pass


events = pd.read_csv("data/order_events.csv")
daily = daily_revenue(events)
print(daily)
print(rolling_total(daily, 3))
`,
        hints: [
          'Parse first: `ts = pd.to_datetime(events["ordered_at"], utc=True)`, then `day = ts.dt.floor("D")`. Use `events.assign(day=...)` so the input is not modified.',
          '`pivot_table(index="day", columns="country", values="amount", aggfunc="sum", fill_value=0)` gives the wide table, but 2 November is still missing. `.asfreq("D", fill_value=0)` adds it.',
          '`rolling_total`: `daily.sum(axis=1)` gives the total per day; then `.rolling(days, min_periods=1).sum()`.',
        ],
        solution: md`import pandas as pd


def daily_revenue(events):
    day = pd.to_datetime(events["ordered_at"], utc=True).dt.floor("D")
    wide = events.assign(day=day).pivot_table(
        index="day", columns="country", values="amount", aggfunc="sum", fill_value=0
    )
    wide = wide.asfreq("D", fill_value=0)
    return wide.sort_index(axis=1)


def rolling_total(daily, days):
    return daily.sum(axis=1).rolling(days, min_periods=1).sum()


events = pd.read_csv("data/order_events.csv")
daily = daily_revenue(events)
print(daily)
print(rolling_total(daily, 3))
`,
        solutionExplanation: md`Slicing the first 10 characters of the string (the starter) "works" until a timestamp arrives with an offset such as \`+01:00\` — then orders land on the wrong day. Parsing with \`utc=True\` and \`dt.floor("D")\` buckets correctly by UTC day, and the index becomes a real \`DatetimeIndex\`, which enables \`asfreq\`.

\`pivot_table(..., fill_value=0)\` fills missing day/country *combinations*, but it cannot invent a day that never appears in the data: that is what \`asfreq("D", fill_value=0)\` does. Without it, the 3-day rolling total for 3 November would have summed 1, 3 and 4 November — four calendar days. With the gap filled, the values are 67.75, 67.75, 174.75, 147.0.`,
        tests: [
          {
            name: 'one row per calendar day, including the empty 2 November',
            code: md`import pandas as pd
d = daily_revenue(pd.read_csv("data/order_events.csv"))
expected = pd.date_range("2026-11-01", "2026-11-04", freq="D", tz="UTC")
assert len(d) == 4, f"expected 4 days (1-4 Nov), got {len(d)}: {list(d.index)}"
assert list(d.index) == list(expected), f"index should be tz-aware UTC days, got {list(d.index)}"
assert float(d.loc[pd.Timestamp("2026-11-02", tz="UTC")].sum()) == 0.0, "2 November had no orders: all zeros"`,
          },
          {
            name: 'countries are columns with summed revenue',
            code: md`import pandas as pd
d = daily_revenue(pd.read_csv("data/order_events.csv"))
assert list(d.columns) == ["DE", "FR", "IT"], f"columns: {list(d.columns)}"
assert float(d.loc[pd.Timestamp("2026-11-01", tz="UTC"), "DE"]) == 32.25, "DE on 1 Nov = 20.0 + 12.25"
assert float(d.loc[pd.Timestamp("2026-11-04", tz="UTC"), "DE"]) == 0.0, "no DE revenue on 4 Nov must be 0, not NaN"
assert not d.isna().any().any(), "there must be no NaN in the result"`,
          },
          {
            name: 'rolling_total sums the last N calendar days',
            code: md`import pandas as pd
d = daily_revenue(pd.read_csv("data/order_events.csv"))
r = rolling_total(d, 3)
assert [round(float(x), 2) for x in r] == [67.75, 67.75, 174.75, 147.0], f"got {list(r)}"`,
          },
          {
            name: 'the input DataFrame is not modified',
            code: md`import pandas as pd
ev = pd.read_csv("data/order_events.csv")
before = list(ev.columns)
daily_revenue(ev)
assert list(ev.columns) == before, f"daily_revenue added columns to its input: {list(ev.columns)}"`,
          },
        ],
      },
    },
  ],
  commonMistakes: [
    'Relying on the default inner join in `merge` and losing rows without noticing.',
    'Merging against a dimension with duplicate keys and multiplying facts (no `validate=`).',
    'Using `count` when you meant `size` (or vice versa) on columns with missing values.',
    'Grouping by day without filling missing days, then computing rolling averages or drawing charts over gaps.',
    'Bucketing timestamps by slicing strings instead of parsing them as UTC datetimes.',
    'Mutating a DataFrame passed into a function, surprising the caller.',
  ],
  troubleshooting: [
    {
      problem: 'pandas.errors.MergeError: Merge keys are not unique in right dataset; not a many-to-one merge',
      fix: 'Your `validate=` caught a real data problem. Inspect `right[right.duplicated("key", keep=False)]` and fix or deduplicate the source deliberately.',
    },
    {
      problem: 'ValueError: You are trying to merge on object and int64 columns',
      fix: 'The join keys have different types (e.g. "42" vs 42). Convert one side first: `df["customer_id"] = df["customer_id"].astype(str)`.',
    },
    {
      problem: 'TypeError: Only valid with DatetimeIndex ... (resample / asfreq)',
      fix: 'The index is not datetime. Parse with `pd.to_datetime(..., utc=True)` and `set_index` the timestamp column (or use the `on=` argument of resample).',
    },
  ],
  references: [
    { title: 'pandas: Group by — split-apply-combine', url: 'https://pandas.pydata.org/docs/user_guide/groupby.html', publisher: PANDAS },
    { title: 'pandas: Merge, join, concatenate and compare', url: 'https://pandas.pydata.org/docs/user_guide/merging.html', publisher: PANDAS },
    { title: 'pandas: Reshaping and pivot tables', url: 'https://pandas.pydata.org/docs/user_guide/reshaping.html', publisher: PANDAS },
    { title: 'pandas: Time series / date functionality', url: 'https://pandas.pydata.org/docs/user_guide/timeseries.html', publisher: PANDAS },
    { title: 'pandas: Windowing operations', url: 'https://pandas.pydata.org/docs/user_guide/window.html', publisher: PANDAS },
  ],
};

/* ====================================================================== */
/* Lesson 4.4 — memory, dtypes, chunking and choosing the right tool       */
/* ====================================================================== */

export const lessonPandasScale: Lesson = {
  id: 'p2-pandas-memory-tools',
  title: 'pandas at scale: dtypes, memory, chunking — and when to use Polars or DuckDB',
  summary:
    'Measure and cut DataFrame memory with the right dtypes, process files bigger than RAM in chunks, replace slow row-wise apply with vectorised code, and recognise when pandas is the wrong tool.',
  minutes: 85,
  objectives: [
    'Measure DataFrame memory with memory_usage(deep=True)',
    'Reduce memory with category, downcast integers and nullable dtypes',
    'Aggregate a large CSV in chunks with read_csv(chunksize=...)',
    'Replace row-wise apply/iterrows with vectorised expressions',
    'Decide between pandas, Polars, DuckDB and a database for a given job',
    'Run a lazy Polars query and a parameterised DuckDB query on a CSV file (optional, heavy downloads)',
  ],
  blocks: [
    {
      type: 'text',
      md: md`## Why memory matters on your laptop

pandas loads the **whole** dataset into RAM, and intermediate results (a filtered copy, a merge, a groupby) need more. A 1 GB CSV can easily need 3–5 GB while you work on it. On the 8 GB Linux laptop from the course setup, that is the difference between a job that finishes and one that gets killed by the operating system (the dreaded \`Killed\` message, or a frozen desktop while the machine swaps).

You have three levers, in this order:

1. **Load less**: only the columns you need (\`usecols=\`), only the rows you need (filter early, or push the filter to the source with SQL).
2. **Store it smaller**: better dtypes.
3. **Don't hold it all at once**: process in chunks — or use a tool that streams for you.

## Measuring

\`\`\`python
lines = pd.read_csv("data/order_lines.csv")
lines.info(memory_usage="deep")
lines.memory_usage(deep=True)          # bytes per column
lines.memory_usage(deep=True).sum() / 1e6   # MB
\`\`\`

\`deep=True\` matters: without it, pandas reports only the 8-byte pointers of string columns, not the strings themselves — wildly under-counting text-heavy data.

## Choosing dtypes

| column | default after read_csv | better | why |
|---|---|---|---|
| \`status\` (4 distinct values) | object (Python strings) | \`category\` | stores each distinct string once + small integer codes |
| \`quantity\` (1–5) | int64 | int8 (\`pd.to_numeric(..., downcast="integer")\`) | 1 byte instead of 8 |
| \`customer_id\` with blanks | float64 (NaN forces float) | \`Int64\` / \`string\` | nullable types keep ints as ints |
| \`unit_price\` | float64 | float64 (keep!) | float32 has only ~7 significant digits — risky for money |

\`\`\`python
small = lines.astype({"status": "category", "country": "category"})
small["quantity"] = pd.to_numeric(small["quantity"], downcast="integer")
\`\`\`

You can also declare dtypes when reading — the cheapest option, because the big version never exists:

\`\`\`python
lines = pd.read_csv("data/order_lines.csv", dtype={"status": "category", "country": "category", "quantity": "int8"},
                    usecols=["status", "country", "quantity", "unit_price"])
\`\`\`

\`category\` is a great fit for **low-cardinality** columns (statuses, countries, channels). For high-cardinality columns (emails, order ids) it can be *bigger* than plain strings. Measure, don't guess.

\`\`\`mermaid
flowchart TD
    A{"Does the data fit comfortably in RAM<br/>(under ~1/3 of it after dtypes)?"} -->|yes| B["pandas (or Polars) in memory"]
    A -->|no| C{"Is the job a scan + aggregate?"}
    C -->|yes| D["read_csv(chunksize=...) and combine partial results<br/>or DuckDB / Polars streaming"]
    C -->|"no: joins, sorts, window functions"| E["DuckDB, a database, or Spark (Phase 5)"]
\`\`\``,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-q-pandas-category',
          prompt: 'Which column benefits most from the `category` dtype?',
          options: [
            '`order_id` — 10 million unique strings',
            '`status` — 10 million rows, 5 distinct values',
            '`amount` — floats',
            '`email` — mostly unique',
          ],
          answer: 1,
          explanation:
            '`category` stores each distinct value once plus a small integer code per row, so it shines when there are few distinct values. For mostly-unique columns the dictionary is as big as the data and you gain nothing (or lose); numeric columns are already compact.',
          tags: ['python-pandas', 'python-dtypes', 'python-memory'],
        },
        {
          kind: 'truefalse',
          id: 'p2-q-pandas-deep',
          prompt: '`df.memory_usage()` without `deep=True` can greatly under-report the memory used by string columns.',
          answer: true,
          explanation:
            'Without `deep=True` pandas counts only the 8-byte references for object columns, not the Python string objects they point to.',
          tags: ['python-pandas', 'python-memory'],
        },
      ],
    },
    {
      type: 'text',
      md: md`## Chunked processing

When a file is too big, read it in pieces and **combine partial results**:

\`\`\`python
totals = None
for chunk in pd.read_csv("data/order_lines.csv", chunksize=100_000, usecols=["country", "quantity", "unit_price"]):
    part = (chunk["quantity"] * chunk["unit_price"]).groupby(chunk["country"]).sum()
    totals = part if totals is None else totals.add(part, fill_value=0)
\`\`\`

\`read_csv(chunksize=n)\` returns an iterator of DataFrames of at most \`n\` rows — a generator pipeline (Module 3) with DataFrames as items. Memory stays bounded by one chunk plus the (small) running result. \`Series.add(other, fill_value=0)\` matters: a country present in one chunk but not another would otherwise become NaN.

This works for **decomposable** aggregations — sum, count, min, max (and mean via sum/count). It does **not** directly work for medians, distinct counts or anything needing all rows at once, and joins/sorts across chunks get hard quickly. That is the moment to switch tools.

## Vectorise instead of apply

\`\`\`python
# slow: a Python function call per row
lines["revenue"] = lines.apply(lambda r: r["quantity"] * r["unit_price"], axis=1)
# fast: one vectorised expression
lines["revenue"] = lines["quantity"] * lines["unit_price"]
# conditional logic, vectorised
import numpy as np
lines["band"] = np.select([lines["revenue"] >= 100, lines["revenue"] >= 20], ["high", "mid"], default="low")
\`\`\`

\`apply(axis=1)\` and \`iterrows()\` are Python loops in disguise — often 100× slower. Reach for them only when the logic truly cannot be expressed column-wise (e.g. calling a parser per value), and then consider doing it on the *distinct* values only and mapping back.

## When pandas is the wrong tool

- **Polars** — a DataFrame library written in Rust with a lazy query optimiser, multi-threaded execution and streaming for larger-than-RAM data. Usually much faster than pandas on group-bys and joins and lighter on memory (how much depends on the query: measure your own data). Great default for new single-machine pipelines; the vault's lesson *PY-11 Vectorized Processing with Polars* covers it.
- **DuckDB** — an in-process analytical SQL database. \`duckdb.sql("SELECT country, sum(quantity*unit_price) FROM 'data/order_lines.csv' GROUP BY 1")\` scans CSV/Parquet directly, spills to disk when memory runs out, and plays well with pandas/Polars. Ideal when the transformation is naturally SQL. You meet it again with dbt in Phase 4.
- **A database / warehouse** — when the data already lives there, push the work down with SQL instead of pulling millions of rows into Python.
- **Spark** (Phase 5) — when data truly exceeds one machine.

pandas remains the most widely known DataFrame API, with the deepest ecosystem (Excel, plotting, scikit-learn), which is why this course teaches it first. The concepts — vectorisation, dtypes, joins, group-bys, tidy long data — transfer directly to every tool above.

Both install locally in seconds with \`uv add polars duckdb\` (Module 2) on macOS and Linux and run comfortably on an 8 GB laptop. They also run in this browser (Polars 72 MB and DuckDB 49 MB to download once): try them in the hands-on section after the first exercise.

## How a data team uses this

Kestrel's returns analysis started as a pandas notebook on a 200 MB export. When the export grew to 6 GB, the notebook began crashing the analyst's laptop. The data engineer's fix took an hour: declare dtypes and \`usecols\` (memory down 70 %), and move the heavy join + aggregation into a DuckDB query over Parquet files, returning a small result to pandas for the final formatting. No cluster needed.`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'A quick profiling habit',
      md: md`Before optimising, time it: in a notebook \`%time df.groupby("country")["revenue"].sum()\`; in scripts \`time.perf_counter()\` around the step. Optimise the slowest step only, and re-measure memory with \`memory_usage(deep=True)\` after each change.`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-ex-pandas-dtypes-chunks',
        title: 'Shrink a DataFrame and aggregate in chunks',
        difficulty: 'intermediate',
        packages: ['pandas'],
        tags: ['python-pandas', 'python-dtypes', 'python-memory', 'python-chunking'],
        files: { 'data/order_lines.csv': ORDER_LINES_CSV },
        prompt: md`\`data/order_lines.csv\` has 3,000 order lines (pretend it is 300 million).

1. \`optimise(df)\` returns a **new** DataFrame (the input must stay unchanged) where \`status\` and \`country\` are \`category\` and \`quantity\` is downcast to the smallest integer type. \`unit_price\` stays \`float64\`. The result must use **at most half** the memory of the input (\`memory_usage(deep=True)\`).
2. \`revenue_by_country_chunked(path, chunksize)\` returns a Series indexed by country (sorted) with total revenue (\`quantity * unit_price\`) rounded to 2 decimals — computed by reading the file with \`pd.read_csv(path, chunksize=chunksize)\` and combining partial results. Never load the whole file at once.

Call \`pd.read_csv\` through the \`pd\` alias — the tests watch it.`,
        starter: md`import pandas as pd


def optimise(df):
    return df


def revenue_by_country_chunked(path, chunksize):
    df = pd.read_csv(path)
    return (df["quantity"] * df["unit_price"]).groupby(df["country"]).sum().round(2)


lines = pd.read_csv("data/order_lines.csv")
print(lines.memory_usage(deep=True).sum(), optimise(lines).memory_usage(deep=True).sum())
print(revenue_by_country_chunked("data/order_lines.csv", 500))
`,
        hints: [
          '`df.astype({"status": "category", "country": "category"})` returns a new DataFrame, so the input stays unchanged.',
          'Downcast with `out["quantity"] = pd.to_numeric(out["quantity"], downcast="integer")` on the copy.',
          'For chunks: `for chunk in pd.read_csv(path, chunksize=chunksize):` compute `part = (chunk["quantity"] * chunk["unit_price"]).groupby(chunk["country"]).sum()` and accumulate with `total = part if total is None else total.add(part, fill_value=0)`. Finish with `.sort_index().round(2)`.',
        ],
        solution: md`import pandas as pd


def optimise(df):
    out = df.astype({"status": "category", "country": "category"})
    out["quantity"] = pd.to_numeric(out["quantity"], downcast="integer")
    return out


def revenue_by_country_chunked(path, chunksize):
    total = None
    for chunk in pd.read_csv(path, chunksize=chunksize, usecols=["country", "quantity", "unit_price"]):
        part = (chunk["quantity"] * chunk["unit_price"]).groupby(chunk["country"]).sum()
        total = part if total is None else total.add(part, fill_value=0)
    return total.sort_index().round(2)


lines = pd.read_csv("data/order_lines.csv")
print(lines.memory_usage(deep=True).sum(), optimise(lines).memory_usage(deep=True).sum())
print(revenue_by_country_chunked("data/order_lines.csv", 500))
`,
        solutionExplanation: md`\`astype\` with a dict returns a new DataFrame, so the caller's data is untouched; the low-cardinality text columns shrink from one Python string per row to one byte-sized code per row, and \`quantity\` goes from 8 bytes to 1. On this file memory drops by roughly 70–80 %.

The chunked version holds at most \`chunksize\` rows plus a five-entry running Series. \`add(part, fill_value=0)\` is the important detail: plain \`+\` would produce NaN for a country missing from one chunk. Sum is decomposable, so the chunked result equals the full-file result — the test checks exactly that. Adding \`usecols\` means the unused columns are never even parsed.`,
        tests: [
          {
            name: 'optimise uses category and a small integer type',
            code: md`import pandas as pd
src = pd.read_csv("data/order_lines.csv")
o = optimise(src)
assert isinstance(o["status"].dtype, pd.CategoricalDtype) and isinstance(o["country"].dtype, pd.CategoricalDtype), f"status/country should be category, got {o['status'].dtype}/{o['country'].dtype}"
assert o["quantity"].dtype == "int8", f"quantity should be downcast to int8, got {o['quantity'].dtype}"
assert o["unit_price"].dtype == "float64", "keep unit_price as float64 (float32 is risky for money)"`,
          },
          {
            name: 'optimise halves memory and leaves the input unchanged',
            code: md`import pandas as pd
src = pd.read_csv("data/order_lines.csv")
before = src.memory_usage(deep=True).sum()
after = optimise(src).memory_usage(deep=True).sum()
assert after <= before / 2, f"expected at most {before // 2} bytes, got {after}"
assert src["quantity"].dtype == "int64" and not isinstance(src["status"].dtype, pd.CategoricalDtype), "optimise must not modify its input"`,
          },
          {
            name: 'chunked result equals the full computation',
            code: md`import pandas as pd
full = pd.read_csv("data/order_lines.csv")
expected = (full["quantity"] * full["unit_price"]).groupby(full["country"]).sum().sort_index().round(2)
got = revenue_by_country_chunked("data/order_lines.csv", 500)
assert list(got.index) == list(expected.index), f"index: {list(got.index)}"
assert all(abs(a - b) < 0.01 for a, b in zip(got, expected)), f"got {got.to_dict()}, expected {expected.to_dict()}"`,
          },
          {
            name: 'the file is read in chunks, never whole',
            code: md`import pandas as pd
_orig = pd.read_csv
_calls = []
def _spy(*a, **kw):
    _calls.append(kw.get("chunksize"))
    return _orig(*a, **kw)
pd.read_csv = _spy
try:
    revenue_by_country_chunked("data/order_lines.csv", 700)
finally:
    pd.read_csv = _orig
assert _calls, "call pd.read_csv(path, chunksize=...) inside the function"
assert all(c == 700 for c in _calls), f"every read_csv call must pass the chunksize argument; saw chunksize values {_calls}"`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: md`
## Try them: Polars and DuckDB in the browser

Both libraries are part of this browser runtime, so you can run real Polars and DuckDB code here. The price is the download: the Polars wheel is about **72 MB** and the DuckDB wheel about **49 MB**, fetched the first time an exercise needs them (the browser caches them afterwards). Everything lives in one browser tab, so on the 8 GB Linux laptop **run each of the two exercises below once**, close other heavy tabs first, and do not re-run them in a loop. The browser runs them single-threaded (WebAssembly), so you will not see their speed advantage here; the point is the API. This runtime has Polars 1.18 and DuckDB 1.1; locally \`uv add polars duckdb\` installs newer releases (Polars 2.2 and DuckDB 2.0 as of December 2026), and the calls in this lesson work the same (the read, lazy filter, group-by, sort and DuckDB query calls used here were re-run on those versions).

### Polars: expressions and a lazy query

The pandas pipeline you wrote above, and the same job in Polars:

\`\`\`python
# pandas: eager, each step runs immediately
(lines.query("status != 'returned'")
      .assign(revenue=lambda d: d["quantity"] * d["unit_price"])
      .groupby("country")["revenue"].sum().round(2).sort_values(ascending=False))

# Polars: describe the query first, run it once at the end
import polars as pl
(pl.scan_csv("data/order_lines.csv")                  # a LazyFrame: nothing has been read yet
   .filter(pl.col("status") != "returned")
   .group_by("country")
   .agg((pl.col("quantity") * pl.col("unit_price")).sum().round(2).alias("revenue"))
   .sort("revenue", descending=True)
   .collect())                                        # the optimiser plans the whole query, then runs it
\`\`\`

Three ideas carry over to every Polars script:

- **Expressions.** \`pl.col("quantity") * pl.col("unit_price")\` is not a number or a column of numbers yet; it is a *description* of a computation that \`filter\`, \`select\`, \`with_columns\` and \`agg\` evaluate. There is no row index and no in-place mutation: each step returns a new frame.
- **Lazy execution.** \`scan_csv\` returns a \`LazyFrame\`. Because Polars sees the entire query before running it, it can read only the columns the query uses and apply filters while reading (*projection* and *predicate pushdown*). \`.explain()\` prints the plan it chose; \`pl.read_csv\` is the eager version that loads everything first, and \`.lazy()\` turns any DataFrame into a LazyFrame.

**Browser caveat.** Polars compiled to WebAssembly scans files slowly: when this lesson was checked (Pyodide 0.27.2 with Polars 1.18), \`pl.scan_csv(...).collect()\` took 8 to 17 seconds even for this 3,000-line file and once failed with a \`capacity overflow\` error, while \`pl.read_csv(path).lazy()\` takes a few milliseconds. The exercise below therefore builds its LazyFrame with \`pl.read_csv(path).lazy()\`. On your own machine use \`pl.scan_csv\`, which is the form that benefits from pushdown on big files.
- **Row order is not guaranteed after \`group_by\`.** pandas sorts the group keys for you; Polars does not unless you pass \`maintain_order=True\` or add an explicit \`.sort(...)\`. Tests and exports that depend on order must sort.

### DuckDB: SQL straight over files

\`\`\`python
import duckdb

duckdb.sql("""
    SELECT country, round(sum(quantity * unit_price), 2) AS revenue
    FROM 'data/order_lines.csv'               -- the file is the table; types are detected from the data
    WHERE status <> 'returned'
    GROUP BY country ORDER BY revenue DESC
""").fetchall()                               # a list of tuples; .df() gives a pandas DataFrame
\`\`\`

DuckDB runs inside your Python process (no server, one \`pip\`/\`uv\` install), queries CSV and Parquet **in place**, and can also query a pandas DataFrame by its variable name. When a value comes from outside, pass it as a **parameter** (\`WHERE status = ?\` with \`duckdb.execute(sql, [status])\`) instead of formatting it into the SQL text: a status of \`x' OR '1'='1\` pasted into an f-string rewrites your query, a parameter stays data. Locally DuckDB also spills large sorts, joins and aggregations to disk when they outgrow RAM, which is why it is the usual answer to "this join does not fit in pandas".

### Choosing between them

| Situation | Reach for |
|---|---|
| Fits in memory, you need the wider ecosystem (plotting, scikit-learn, Excel) or the team knows it | pandas |
| A repeated multi-step transformation you want expressed once, with a query optimiser and a smaller memory footprint | Polars (lazy) |
| The logic is SQL-shaped (joins, window functions, ad-hoc questions) and the data sits in CSV/Parquet files, possibly larger than RAM | DuckDB |
| The data already lives in a warehouse or database | SQL there, and move only the result |

No tool wins everywhere, and published speed-ups depend on the query and the data: when it matters, time the three on your own file with the same output check.
`,
    },
    {
      type: 'callout',
      tone: 'warning',
      title: 'Heavy downloads: run once, not on repeat',
      md: md`The first run of the Polars exercise downloads about **72 MB**, the first run of the DuckDB exercise about **49 MB**. Memory use is real too: each library is loaded into the same browser tab as the editor. On the old 8 GB laptop run each exercise once, keep other tabs closed, and use the hints before pressing **Run** again. They are optional: the rest of the course does not depend on them.`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p2-q-polars-lazy',
          prompt: 'In `pl.scan_csv("big.csv").filter(...).group_by("country").agg(...)`, when is the file actually read?',
          options: [
            'At `scan_csv`',
            'At `filter`',
            'When `.collect()` is called (or another call that runs the query)',
            'Never: LazyFrames cannot return data',
          ],
          answer: 2,
          explanation: '`scan_csv` and the following calls only build a query plan. `.collect()` optimises and runs it, which is what lets Polars read just the needed columns and apply the filter while reading.',
          tags: ['polars', 'python-pandas'],
        },
        {
          kind: 'truefalse',
          id: 'p2-q-polars-order',
          prompt: 'Like pandas, Polars `group_by(...).agg(...)` returns the groups sorted by key, so you never need an explicit sort.',
          answer: false,
          explanation: 'Group order is not guaranteed unless you pass `maintain_order=True` (first-appearance order) or call `.sort(...)`. Anything that depends on row order (tests, exports) must sort explicitly.',
          tags: ['polars'],
        },
        {
          kind: 'mcq',
          id: 'p2-q-duckdb-params',
          prompt: 'Why call `duckdb.execute("... WHERE status = ?", [status])` instead of building the SQL with an f-string?',
          options: [
            'Parameters make the query run on more threads',
            'The value is passed as data, so quotes or SQL fragments in it cannot change the query',
            'f-strings are not allowed in Python 3.12',
            'DuckDB can only read files through parameters',
          ],
          answer: 1,
          explanation: 'A parameter is bound as a value. An input such as `x\' OR \'1\'=\'1` in an f-string becomes part of the SQL text and changes what the query does (SQL injection).',
          tags: ['duckdb', 'sql-injection'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-ex-polars-revenue',
        title: 'Polars: revenue per country with a lazy query (downloads ~72 MB)',
        difficulty: 'intermediate',
        packages: ['polars'],
        tags: ['polars', 'python-dataframes'],
        files: { 'data/order_lines.csv': ORDER_LINES_CSV },
        prompt: md`**First run downloads about 72 MB (Polars). Run this exercise once, not in a loop.**

Implement \`revenue_by_country(path)\` with the **lazy** Polars API: load the file with \`pl.read_csv(path)\`, switch to a LazyFrame with \`.lazy()\` (on your own machine you would use \`pl.scan_csv(path)\`; in the browser it is far too slow, see the caveat above), drop the lines whose \`status\` is \`"returned"\`, group by \`country\`, compute \`revenue\` as the sum of \`quantity * unit_price\` rounded to 2 decimals, sort by \`revenue\` from highest to lowest, and \`collect()\` into a \`polars.DataFrame\` with exactly the columns \`country\` and \`revenue\`.`,
        starter: md`import polars as pl


def revenue_by_country(path):
    lazy = pl.read_csv(path).lazy()
    return lazy.collect()  # TODO: filter, group_by, agg, sort, then collect


result = revenue_by_country("data/order_lines.csv")
print(result)
`,
        hints: [
          'Start from \`pl.read_csv(path).lazy()\` and chain on the LazyFrame: \`.filter(pl.col("status") != "returned")\` removes the returned lines.',
          '\`.group_by("country").agg((pl.col("quantity") * pl.col("unit_price")).sum().round(2).alias("revenue"))\` builds one row per country with the column named \`revenue\`.',
          'Finish with \`.sort("revenue", descending=True).collect()\`. Group order is not guaranteed, so the sort is not optional.',
        ],
        solution: md`import polars as pl


def revenue_by_country(path):
    return (
        pl.read_csv(path)
        .lazy()
        .filter(pl.col("status") != "returned")
        .group_by("country")
        .agg((pl.col("quantity") * pl.col("unit_price")).sum().round(2).alias("revenue"))
        .sort("revenue", descending=True)
        .collect()
    )


result = revenue_by_country("data/order_lines.csv")
print(result)
`,
        solutionExplanation: md`Nothing runs until \`collect()\`: \`lazy()\`, \`filter\`, \`group_by\`, \`agg\` and \`sort\` only build a plan, and Polars then optimises it as a whole (with \`scan_csv\` on a big file it would also read just the three needed columns and filter while reading). \`pl.col("quantity") * pl.col("unit_price")\` is an *expression*, evaluated column-wise inside \`agg\`; \`.alias\` names the result. Because \`group_by\` does not promise any order, the explicit \`sort\` is what makes the output deterministic (and testable). The same query in pandas needs \`query\`/\`assign\`/\`groupby\`/\`sort_values\` and materialises every intermediate frame.`,
        tests: [
          {
            name: 'returns a Polars DataFrame with country and revenue',
            code: md`import polars as pl
r = revenue_by_country("data/order_lines.csv")
assert isinstance(r, pl.DataFrame), f"collect() the lazy query into a DataFrame, got {type(r).__name__}"
assert r.columns == ["country", "revenue"], r.columns`,
          },
          {
            name: 'revenue excludes returned lines and is rounded',
            code: md`import csv
expected = {}
with open("data/order_lines.csv", newline="") as f:
    for row in csv.DictReader(f):
        if row["status"] != "returned":
            expected[row["country"]] = expected.get(row["country"], 0.0) + int(row["quantity"]) * float(row["unit_price"])
r = revenue_by_country("data/order_lines.csv")
got = dict(zip(r["country"].to_list(), r["revenue"].to_list()))
assert set(got) == set(expected), f"countries: {sorted(got)}"
assert all(abs(got[c] - round(expected[c], 2)) < 0.005 for c in expected), f"got {got}, expected {expected}"`,
          },
          {
            name: 'sorted from the highest revenue to the lowest',
            code: md`r = revenue_by_country("data/order_lines.csv")
values = r["revenue"].to_list()
assert len(values) == 5 and values == sorted(values, reverse=True), values`,
          },
          {
            name: 'the query is built lazily and collected once',
            code: md`import polars as pl
_orig = pl.LazyFrame.collect
_calls = []
def _spy(self, *a, **kw):
    _calls.append(1)
    return _orig(self, *a, **kw)
pl.LazyFrame.collect = _spy
try:
    revenue_by_country("data/order_lines.csv")
finally:
    pl.LazyFrame.collect = _orig
assert _calls, "build a LazyFrame (.lazy()) and call .collect() so Polars can plan the whole query"
assert len(_calls) == 1, f"collect once at the end, not after every step ({len(_calls)} collects)"`,
          },
        ],
      },
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p2-ex-duckdb-sql-csv',
        title: 'DuckDB: SQL over a CSV file with parameters (downloads ~49 MB)',
        difficulty: 'intermediate',
        packages: ['duckdb'],
        tags: ['duckdb', 'sql-injection', 'python-dataframes'],
        files: { 'data/order_lines.csv': ORDER_LINES_CSV },
        prompt: md`**First run downloads about 49 MB (DuckDB). Run this exercise once, not in a loop.**

Query \`data/order_lines.csv\` with DuckDB SQL; never format values into the SQL text.

1. \`revenue_by_country(path, status)\` returns a list of \`(country, revenue)\` tuples for the order lines with that \`status\`: revenue is \`sum(quantity * unit_price)\` rounded to 2 decimals, highest revenue first. Pass both the \`path\` and the \`status\` as **parameters** (\`?\`); \`read_csv(?)\` accepts the file name as a parameter.
2. \`status_counts(path)\` returns a dict mapping each \`status\` to its number of lines.`,
        starter: md`import duckdb


def revenue_by_country(path, status):
    return []  # TODO: SELECT ... FROM read_csv(?) WHERE status = ? ...


def status_counts(path):
    return {}  # TODO: GROUP BY status


print(revenue_by_country("data/order_lines.csv", "shipped"))
print(status_counts("data/order_lines.csv"))
`,
        hints: [
          'The call shape is \`duckdb.execute(sql, [path, status]).fetchall()\`. The two \`?\` placeholders are filled in order.',
          'The query: \`SELECT country, round(sum(quantity * unit_price), 2) AS revenue FROM read_csv(?) WHERE status = ? GROUP BY country ORDER BY revenue DESC\`.',
          'For the counts: \`SELECT status, count(*) FROM read_csv(?) GROUP BY status\`, then \`dict(rows)\`.',
        ],
        solution: md`import duckdb


def revenue_by_country(path, status):
    return duckdb.execute(
        """
        SELECT country, round(sum(quantity * unit_price), 2) AS revenue
        FROM read_csv(?)
        WHERE status = ?
        GROUP BY country
        ORDER BY revenue DESC, country
        """,
        [path, status],
    ).fetchall()


def status_counts(path):
    rows = duckdb.execute("SELECT status, count(*) FROM read_csv(?) GROUP BY status", [path]).fetchall()
    return dict(rows)


print(revenue_by_country("data/order_lines.csv", "shipped"))
print(status_counts("data/order_lines.csv"))
`,
        solutionExplanation: md`\`read_csv(?)\` makes the CSV a table (column types are detected from the data, so \`quantity\` is an integer and \`unit_price\` a double), and the whole aggregation runs inside DuckDB; Python only receives the five result tuples. The status and the path are bound as parameters, so a hostile or merely odd value (an apostrophe in a name, \`x' OR '1'='1\`) is treated as data and simply matches no row, which the injection test checks. \`ORDER BY revenue DESC, country\` adds a tie-breaker so the output is deterministic. \`fetchall()\` returns tuples; \`.df()\` would return the same result as a pandas DataFrame.`,
        tests: [
          {
            name: 'revenue per country for one status',
            code: md`import csv
expected = {}
with open("data/order_lines.csv", newline="") as f:
    for row in csv.DictReader(f):
        if row["status"] == "shipped":
            expected[row["country"]] = expected.get(row["country"], 0.0) + int(row["quantity"]) * float(row["unit_price"])
r = revenue_by_country("data/order_lines.csv", "shipped")
assert isinstance(r, list) and all(isinstance(t, tuple) and len(t) == 2 for t in r), f"expected a list of (country, revenue) tuples, got {r!r}"
assert {c: v for c, v in r} == {c: round(v, 2) for c, v in expected.items()}, f"got {r}"
assert [v for _, v in r] == sorted((v for _, v in r), reverse=True), "highest revenue first"`,
          },
          {
            name: 'values are parameters, not pasted into the SQL',
            code: md`r = revenue_by_country("data/order_lines.csv", "x' OR '1'='1")
assert r == [], f"a hostile status must match nothing; got {len(r)} rows (are you formatting it into the SQL?)"
assert revenue_by_country("data/order_lines.csv", "placed") != []`,
          },
          {
            name: 'status counts',
            code: md`import csv
from collections import Counter
with open("data/order_lines.csv", newline="") as f:
    expected = dict(Counter(row["status"] for row in csv.DictReader(f)))
got = status_counts("data/order_lines.csv")
assert got == expected, f"got {got}, expected {expected}"`,
          },
        ],
      },
    },
  ],
  commonMistakes: [
    'Measuring memory without `deep=True` and concluding strings are cheap.',
    'Converting high-cardinality columns (ids, emails) to `category` and making memory worse.',
    'Downcasting money to float32 and losing cents on large values.',
    'Combining chunk results with `+` instead of `.add(..., fill_value=0)`, producing NaN for keys missing in a chunk.',
    'Chunking a computation that is not decomposable (median, distinct count) and getting wrong answers.',
    'Using `apply(axis=1)` / `iterrows()` for arithmetic that one vectorised expression can do.',
    'Building a DuckDB query with an f-string from outside input instead of binding parameters (`?`).',
    'Relying on Polars `group_by` returning groups in a stable order without sorting.',
  ],
  troubleshooting: [
    {
      problem: 'The Polars or DuckDB exercise sits on "Loading" for a long time on the first run',
      fix: 'The runtime is downloading the library (Polars about 72 MB, DuckDB about 49 MB). Wait for it once; the browser caches it afterwards. On a slow connection or an 8 GB machine, close other tabs and do not re-run it repeatedly.',
    },
    {
      problem: 'pl.scan_csv(...).collect() takes many seconds in the browser exercise',
      fix: 'File scanning is slow in the WebAssembly build of Polars. Use pl.read_csv(path).lazy() in the browser; use pl.scan_csv on your own machine, where it is the fast path for big files.',
    },
    {
      problem: 'The Python process is "Killed" or the laptop freezes while loading a CSV',
      fix: 'Out of memory. Add `usecols=` and `dtype=`, test with `nrows=100_000`, process with `chunksize=`, or query the file with DuckDB/Polars instead of loading it whole.',
    },
    {
      problem: 'ValueError: Integer column has NA values (when passing dtype={"col": "int64"})',
      fix: 'NumPy ints cannot hold missing values. Use the nullable dtype `"Int64"` (capital I) or clean the column first.',
    },
    {
      problem: 'Category column suddenly becomes object after concat or merge',
      fix: 'Combining categoricals with different category sets falls back to object. Use `union_categoricals`, or convert to category again after combining.',
    },
  ],
  references: [
    { title: 'pandas: Scaling to large datasets', url: 'https://pandas.pydata.org/docs/user_guide/scale.html', publisher: PANDAS },
    { title: 'pandas: Categorical data', url: 'https://pandas.pydata.org/docs/user_guide/categorical.html', publisher: PANDAS },
    { title: 'pandas: Enhancing performance', url: 'https://pandas.pydata.org/docs/user_guide/enhancingperf.html', publisher: PANDAS },
    { title: 'Polars user guide', url: 'https://docs.pola.rs/', publisher: 'Polars' },
    { title: 'Polars: lazy API and query optimisations', url: 'https://docs.pola.rs/user-guide/concepts/lazy-api/', publisher: 'Polars' },
    { title: 'DuckDB: Python DB API (parameters)', url: 'https://duckdb.org/docs/stable/clients/python/dbapi', publisher: 'DuckDB Foundation' },
    { title: 'DuckDB: CSV import', url: 'https://duckdb.org/docs/stable/data/csv/overview', publisher: 'DuckDB Foundation' },
    { title: 'DuckDB: Python API', url: 'https://duckdb.org/docs/stable/clients/python/overview', publisher: 'DuckDB Foundation' },
  ],
};
