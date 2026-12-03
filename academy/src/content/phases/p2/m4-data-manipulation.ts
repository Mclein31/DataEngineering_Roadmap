import type { Module } from '../../types';
import { md } from './md';
import { lessonNumpy, lessonPandasCleaning } from './m4-lessons-a';
import { lessonPandasAnalysis, lessonPandasScale } from './m4-lessons-b';

const ORDER_ITEMS_CSV = [
  'order_id,sku,qty,unit_price',
  '1,MUG-01,2,9.50',
  '1,TEE-02,1,18.00',
  '2,CAP-03,3,12.00',
  '3,MUG-01,1,9.50',
  '3,BAG-04,1,45.00',
  '4,TEE-02,2,18.00',
  '5,ZZZ-99,1,5.00',
  '6,CAP-03,0,12.00',
  '',
].join('\n');

const PRODUCTS_CSV = [
  'sku,name,category',
  'MUG-01,Kestrel Mug,kitchen',
  'TEE-02,Logo Tee,apparel',
  'CAP-03,Field Cap,apparel',
  'BAG-04,Tote Bag,accessories',
  '',
].join('\n');

export const m4DataManipulation: Module = {
  id: 'p2-m4-data-manipulation',
  title: 'Data Manipulation with NumPy and pandas',
  summary:
    'Vectorised thinking with NumPy, then the pandas toolkit a data engineer uses daily: cleaning messy files, joining safely, aggregating, reshaping, time series — and knowing when to switch to Polars or DuckDB.',
  objectives: [
    'Use NumPy arrays, vectorised arithmetic, masks and NaN-aware aggregations',
    'Load, inspect, select and clean tabular data with pandas',
    'Aggregate with groupby, join with merge (guarded by validate=), and reshape with pivot_table/melt',
    'Bucket and gap-fill time series and compute rolling windows',
    'Control memory with dtypes and chunking, and choose pandas vs Polars vs DuckDB deliberately',
  ],
  lessons: [lessonNumpy, lessonPandasCleaning, lessonPandasAnalysis, lessonPandasScale],
  quiz: [
    {
      kind: 'mcq',
      id: 'p2-m4-quiz-1',
      prompt: '`np.array([4.0, np.nan, 6.0]).mean()` returns…',
      options: ['5.0', 'nan', '3.33', 'It raises ValueError'],
      answer: 1,
      explanation: 'Ordinary aggregations propagate NaN. `np.nanmean` would return 5.0 by ignoring the missing value.',
      tags: ['python-numpy', 'python-missing-data'],
    },
    {
      kind: 'fill',
      id: 'p2-m4-quiz-2',
      prompt: 'A vectorised if/else over a NumPy array or pandas column is written `np.___(condition, value_if_true, value_if_false)`.',
      answers: [['where']],
      explanation: '`np.where` evaluates the condition element-wise. For more than two branches use `np.select`.',
      tags: ['python-numpy'],
    },
    {
      kind: 'mcq',
      id: 'p2-m4-quiz-3',
      prompt: 'What is the difference between `.loc` and `.iloc`?',
      options: [
        '`.loc` selects by label (and boolean mask); `.iloc` selects by integer position',
        '`.loc` is for rows, `.iloc` for columns',
        '`.iloc` is the faster version of `.loc`',
        'There is no difference; `.iloc` is deprecated',
      ],
      answer: 0,
      explanation:
        'Both select rows *and* columns. `.loc` uses index labels and column names (and boolean masks); `.iloc` uses 0-based positions like a list. After filtering, labels and positions differ — which is exactly when mixing them up hurts.',
      tags: ['python-pandas'],
    },
    {
      kind: 'truefalse',
      id: 'p2-m4-quiz-4',
      prompt: '`orders.merge(customers, on="customer_id")` keeps orders whose customer is missing from `customers`.',
      answer: false,
      explanation: 'The default is `how="inner"`, which drops unmatched rows. Use `how="left"` for fact-to-dimension enrichment.',
      tags: ['python-pandas', 'python-joins'],
    },
    {
      kind: 'mcq',
      id: 'p2-m4-quiz-5',
      prompt: 'Which `merge` argument makes pandas raise an error if the right-hand keys are not unique?',
      options: ['indicator=True', 'validate="many_to_one"', 'how="left"', 'sort=True'],
      answer: 1,
      explanation:
        '`validate=` checks your cardinality assumption and raises `MergeError` when it is violated. `indicator=True` only labels where each row came from; `how` chooses the join type; `sort` orders the keys.',
      tags: ['python-pandas', 'python-joins'],
    },
    {
      kind: 'mcq',
      id: 'p2-m4-quiz-6',
      prompt: 'You need, for every order row, the total revenue of that order\'s customer. Which expression returns a Series aligned with the order rows?',
      options: [
        'orders.groupby("customer_id")["amount"].sum()',
        'orders.groupby("customer_id")["amount"].transform("sum")',
        'orders["amount"].sum()',
        'orders.pivot_table(index="customer_id", values="amount")',
      ],
      answer: 1,
      explanation:
        '`transform` returns one value per original row. `.sum()` after groupby returns one row per customer; `orders["amount"].sum()` is a single grand total; the pivot table is one row per customer (and averages by default).',
      tags: ['python-pandas', 'python-groupby'],
    },
    {
      kind: 'truefalse',
      id: 'p2-m4-quiz-7',
      prompt: 'Store and process data in long format; pivot to wide format mainly for presentation.',
      answer: true,
      explanation:
        'Long ("tidy") data is what groupby, joins, databases and plotting libraries expect. Wide tables are convenient for humans to read but awkward to process further.',
      tags: ['python-pandas', 'python-reshaping'],
    },
    {
      kind: 'mcq',
      id: 'p2-m4-quiz-8',
      prompt: 'Why should you fill missing days before computing a 7-row rolling average of daily revenue?',
      options: [
        'rolling() fails on DatetimeIndex',
        'Without gap filling, 7 rows may span more than 7 calendar days, so the "7-day" average is wrong',
        'Gap filling makes the computation faster',
        'rolling() ignores zeros',
      ],
      answer: 1,
      explanation:
        'A row-count window treats each row as one day. Days without orders have no row, so the window stretches over more calendar days. `resample("D")` or `asfreq("D", fill_value=0)` fixes that (or use a time-based window like `rolling("7D")`).',
      tags: ['python-pandas', 'python-time-series'],
    },
    {
      kind: 'fill',
      id: 'p2-m4-quiz-9',
      prompt: 'To process a CSV too large for memory, pass `___=100_000` to `pd.read_csv` and iterate over the resulting DataFrames.',
      answers: [['chunksize']],
      explanation: '`chunksize` turns read_csv into an iterator of DataFrames; combine partial results for decomposable aggregations.',
      tags: ['python-pandas', 'python-chunking'],
    },
    {
      kind: 'mcq',
      id: 'p2-m4-quiz-10',
      prompt:
        'A nightly job joins two 20 GB Parquet datasets and aggregates them on an 8 GB laptop. What is the most sensible first choice?',
      options: [
        'pandas with read_parquet on both files',
        'pandas with float32 everywhere',
        'DuckDB (or Polars streaming), which can process out-of-core and spill to disk',
        'A Python for-loop over rows',
      ],
      answer: 2,
      explanation:
        'The data is several times larger than RAM, and the job needs a join — not a simple decomposable scan. DuckDB or Polars streaming handle this on one machine. pandas would run out of memory, float32 only shrinks numbers (and harms precision), and row loops are far too slow.',
      tags: ['python-pandas', 'python-memory', 'python-tool-choice'],
    },
    {
      kind: 'truefalse',
      id: 'p2-m4-quiz-11',
      prompt: '`df.apply(lambda r: r["qty"] * r["price"], axis=1)` is the idiomatic, fast way to compute revenue in pandas.',
      answer: false,
      explanation:
        '`apply(axis=1)` calls a Python function per row. `df["qty"] * df["price"]` is vectorised and typically orders of magnitude faster.',
      tags: ['python-pandas', 'python-vectorisation'],
    },
  ],
  assignment: {
    title: 'Category sales report from order items',
    md: md`Build the first real report of your pandas career: **revenue per product category**, from two raw files, written to a CSV that the merchandising team opens in a spreadsheet.

This assignment combines the whole module: reading CSVs, cleaning (drop zero-quantity lines), a **left** join guarded by \`validate=\`, an "unknown" bucket for products missing from the catalogue, named aggregation, finding the top item per group, sorting and writing output.

When it passes, extend it locally (optional): add a \`--date\` filter, write Parquet with \`df.to_parquet\` (\`uv add pyarrow\`), and compare the run time against the same query in DuckDB.`,
    exercise: {
      kind: 'python',
      id: 'p2-m4-assignment',
      title: 'Category sales report',
      difficulty: 'intermediate',
      packages: ['pandas'],
      tags: ['python-pandas', 'python-joins', 'python-groupby', 'python-data-cleaning'],
      files: { 'data/order_items.csv': ORDER_ITEMS_CSV, 'data/products.csv': PRODUCTS_CSV },
      prompt: md`Implement \`build_report(items_path, products_path, out_path)\` which:

1. Reads \`data/order_items.csv\` and \`data/products.csv\`.
2. Drops item lines with \`qty <= 0\`, and computes \`revenue = qty * unit_price\` per line.
3. Joins the product catalogue **without losing any line**; items whose SKU is not in the catalogue get category \`"unknown"\`. A duplicated SKU in the catalogue must raise \`pandas.errors.MergeError\`.
4. Aggregates per category into the columns \`category\`, \`units\` (sum of qty), \`revenue\` (sum, rounded to 2 decimals) and \`top_sku\` (the SKU with the highest revenue in that category).
5. Sorts by revenue descending, resets the index, writes the result to \`out_path\` as CSV **without the index**, creating the parent folder if needed, and returns the DataFrame.`,
      starter: md`import pandas as pd
from pathlib import Path


def build_report(items_path, products_path, out_path):
    items = pd.read_csv(items_path)
    products = pd.read_csv(products_path)
    # TODO: clean, join, aggregate, find the top SKU, sort, write
    report = pd.DataFrame(columns=["category", "units", "revenue", "top_sku"])
    return report


print(build_report("data/order_items.csv", "data/products.csv", "out/category_report.csv"))
`,
      hints: [
        'Clean first: `items = items[items["qty"] > 0].assign(revenue=lambda d: d["qty"] * d["unit_price"])`. Then `items.merge(products[["sku", "category"]], on="sku", how="left", validate="many_to_one")` and `fillna("unknown")` on category.',
        'Totals per category: `merged.groupby("category", as_index=False).agg(units=("qty", "sum"), revenue=("revenue", "sum"))`. For the top SKU, first sum revenue per (category, sku), then pick the row with the largest revenue per category — `sort_values("revenue").groupby("category").tail(1)` or `idxmax`.',
        'Merge the top SKU table back onto the totals (`on="category"`), `round(2)` the revenue, sort descending, `reset_index(drop=True)`. Write with `Path(out_path).parent.mkdir(parents=True, exist_ok=True)` and `report.to_csv(out_path, index=False)`.',
      ],
      solution: md`import pandas as pd
from pathlib import Path


def build_report(items_path, products_path, out_path):
    items = pd.read_csv(items_path)
    products = pd.read_csv(products_path)

    items = items[items["qty"] > 0].assign(revenue=lambda d: d["qty"] * d["unit_price"])
    merged = items.merge(products[["sku", "category"]], on="sku", how="left", validate="many_to_one")
    merged["category"] = merged["category"].fillna("unknown")

    totals = merged.groupby("category", as_index=False).agg(
        units=("qty", "sum"), revenue=("revenue", "sum")
    )
    per_sku = merged.groupby(["category", "sku"], as_index=False)["revenue"].sum()
    top = per_sku.loc[per_sku.groupby("category")["revenue"].idxmax(), ["category", "sku"]]
    top = top.rename(columns={"sku": "top_sku"})

    report = totals.merge(top, on="category", how="left", validate="one_to_one")
    report["revenue"] = report["revenue"].round(2)
    report = report.sort_values("revenue", ascending=False).reset_index(drop=True)
    report = report[["category", "units", "revenue", "top_sku"]]

    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    report.to_csv(out, index=False)
    return report


print(build_report("data/order_items.csv", "data/products.csv", "out/category_report.csv"))
`,
      solutionExplanation: md`The pipeline reads top to bottom like the spec: **filter → derive → enrich → aggregate → rank → write**. Each step is one expression, so a reviewer can map it to a requirement.

- Filtering \`qty > 0\` *before* the join keeps junk out of every later step.
- \`how="left"\` + \`validate="many_to_one"\` is the safe enrichment pattern; \`fillna("unknown")\` makes the missing catalogue entry (ZZZ-99) visible instead of dropping €5.
- The top SKU needs a two-level aggregation: revenue per (category, sku) first, then \`idxmax\` per category returns the row label of the best SKU, which \`.loc\` picks out. (For apparel, TEE-02 earns 54 vs CAP-03's 36.)
- \`to_csv(index=False)\` avoids the meaningless \`Unnamed: 0\` column people otherwise find in your exports.

Expected report: apparel 6 units / 90.0 / TEE-02, accessories 1 / 45.0 / BAG-04, kitchen 3 / 28.5 / MUG-01, unknown 1 / 5.0 / ZZZ-99.`,
      tests: [
        {
          name: 'returns the right categories, units and revenue',
          code: md`r = build_report("data/order_items.csv", "data/products.csv", "out/t1/report.csv")
assert list(r.columns) == ["category", "units", "revenue", "top_sku"], f"columns: {list(r.columns)}"
assert list(r["category"]) == ["apparel", "accessories", "kitchen", "unknown"], f"categories by revenue: {list(r['category'])}"
assert [int(x) for x in r["units"]] == [6, 1, 3, 1], f"units: {list(r['units'])}"
assert [float(x) for x in r["revenue"]] == [90.0, 45.0, 28.5, 5.0], f"revenue: {list(r['revenue'])}"`,
        },
        {
          name: 'top_sku is the best-selling SKU per category',
          code: md`r = build_report("data/order_items.csv", "data/products.csv", "out/t2/report.csv")
assert list(r["top_sku"]) == ["TEE-02", "BAG-04", "MUG-01", "ZZZ-99"], f"top_sku: {list(r['top_sku'])}"`,
        },
        {
          name: 'writes a CSV without the index, creating the folder',
          code: md`import csv
from pathlib import Path
build_report("data/order_items.csv", "data/products.csv", "out/new/dir/report.csv")
p = Path("out/new/dir/report.csv")
assert p.exists(), "the report file was not written (create parent folders with mkdir(parents=True))"
rows = list(csv.reader(p.open(newline="", encoding="utf-8")))
assert rows[0] == ["category", "units", "revenue", "top_sku"], f"header: {rows[0]} (write with index=False)"
assert rows[1] == ["apparel", "6", "90.0", "TEE-02"], f"first row: {rows[1]}"`,
        },
        {
          name: 'a duplicated SKU in the catalogue raises MergeError',
          code: md`from pathlib import Path
from pandas.errors import MergeError
Path("data/products_dup.csv").write_text(Path("data/products.csv").read_text() + "MUG-01,Mug again,kitchen\n")
try:
    build_report("data/order_items.csv", "data/products_dup.csv", "out/t3/report.csv")
except MergeError:
    pass
else:
    raise AssertionError("duplicated SKUs must raise MergeError (validate='many_to_one')")`,
        },
      ],
    },
  },
};
