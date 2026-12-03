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
  minutes: 60,
  objectives: [
    'Measure DataFrame memory with memory_usage(deep=True)',
    'Reduce memory with category, downcast integers and nullable dtypes',
    'Aggregate a large CSV in chunks with read_csv(chunksize=...)',
    'Replace row-wise apply/iterrows with vectorised expressions',
    'Decide between pandas, Polars, DuckDB and a database for a given job',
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

- **Polars** — a DataFrame library written in Rust with a lazy query optimiser, multi-threaded execution and streaming for larger-than-RAM data. Often 5–20× faster than pandas on group-bys and joins and far more memory-efficient. Great default for new single-machine pipelines; the vault's lesson *PY-11 Vectorized Processing with Polars* covers it.
- **DuckDB** — an in-process analytical SQL database. \`duckdb.sql("SELECT country, sum(quantity*unit_price) FROM 'data/order_lines.csv' GROUP BY 1")\` scans CSV/Parquet directly, spills to disk when memory runs out, and plays well with pandas/Polars. Ideal when the transformation is naturally SQL. You meet it again with dbt in Phase 4.
- **A database / warehouse** — when the data already lives there, push the work down with SQL instead of pulling millions of rows into Python.
- **Spark** (Phase 5) — when data truly exceeds one machine.

pandas remains the most widely known DataFrame API, with the deepest ecosystem (Excel, plotting, scikit-learn), which is why this course teaches it first. The concepts — vectorisation, dtypes, joins, group-bys, tidy long data — transfer directly to every tool above.

Neither Polars nor DuckDB runs in this browser sandbox; both install locally in seconds with \`uv add polars duckdb\` (Module 2) on macOS and Linux and run comfortably on an 8 GB laptop.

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
  ],
  commonMistakes: [
    'Measuring memory without `deep=True` and concluding strings are cheap.',
    'Converting high-cardinality columns (ids, emails) to `category` and making memory worse.',
    'Downcasting money to float32 and losing cents on large values.',
    'Combining chunk results with `+` instead of `.add(..., fill_value=0)`, producing NaN for keys missing in a chunk.',
    'Chunking a computation that is not decomposable (median, distinct count) and getting wrong answers.',
    'Using `apply(axis=1)` / `iterrows()` for arithmetic that one vectorised expression can do.',
  ],
  troubleshooting: [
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
    { title: 'DuckDB: Python API', url: 'https://duckdb.org/docs/stable/clients/python/overview', publisher: 'DuckDB Foundation' },
  ],
};
