import type { Module } from '../../types';
import { md } from './md';

/* ------------------------------------------------------------------ */
/* Module 3 — Transformation with dbt                                  */
/* ------------------------------------------------------------------ */

export const m3Dbt: Module = {
  id: 'p7-m3-dbt',
  title: 'Analytics Transformation with dbt',
  summary:
    'Bring software-engineering discipline to SQL transformations: ELT architecture, staging/intermediate/marts layering, ref() and source() lineage, materializations and incremental MERGEs, generic and singular tests, SCD Type 2 snapshots, and local DuckDB/Postgres workflows.',
  objectives: [
    'Explain why Modern ELT pushed transformations inside the warehouse/DuckDB and what dbt (data build tool) manages vs what it does not.',
    'Structure a dbt project into staging, intermediate, and mart layers using `source()`, `ref()`, Jinja, and reusable macros.',
    'Choose between `view`, `table`, `incremental`, and `ephemeral` materializations and implement PostgreSQL incremental `MERGE` logic with a lookback window.',
    'Protect models with generic `data_tests`, custom singular SQL tests, unit tests, and SCD Type 2 `snapshots`.',
    'Generate lineage documentation and run `dbt build` locally at zero cost using `dbt-duckdb` or `dbt-postgres`.',
  ],
  lessons: [
    /* ================================================================ */
    /* L1 — ELT, dbt Project Structure, ref()/source(), Jinja & Macros  */
    /* ================================================================ */
    {
      id: 'p7-m3-l1-elt-dbt-project-ref-source',
      title: 'Modern ELT, dbt Project Layout, ref()/source(), and Jinja Macros',
      summary:
        'Understand why ELT replaced fragile ETL scripts, structure staging/intermediate/marts folders, resolve lineage with ref() and source(), write reusable Jinja macros, and run dbt locally with DuckDB or PostgreSQL.',
      minutes: 60,
      tier: 'local',
      objectives: [
        'Compare legacy ETL with Modern ELT and identify when dbt is (and is not) the right tool.',
        'Organize models cleanly across staging (`stg_`), intermediate (`int_`), and marts (`fct_`/`dim_`) layers.',
        'Explain how `source()` and `ref()` build the dependency DAG and isolate dev/CI/prod schemas automatically.',
        'Write compiled staging SQL in PostgreSQL and implement a mini `ref()`/`source()` compiler in Python.',
        'Set up `dbt-duckdb` or `dbt-postgres` locally on macOS (Apple Silicon) and an 8 GB Linux laptop.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## The problem: "spaghetti SQL" in production

ShopFlow's ingestion pipeline lands raw tables (\`raw.orders\`, \`raw.order_items\`, \`raw.customers\`, \`raw.payments\`) into PostgreSQL every hour. Over a year, three analysts and two engineers write 40 SQL scripts to turn those raw tables into revenue dashboards, cohort reports, and marketing exports. Soon nobody dares touch a query:

- **Hidden dependencies.** \`mart_revenue.sql\` queries \`clean_orders\`, which is built by \`script_07.sql\` — unless someone renamed it to \`v2_orders_final.sql\`. Nothing tracks execution order.
- **No dev/prod isolation.** Every script hard-codes \`CREATE TABLE analytics.mart_revenue AS ...\`. Testing a change means either editing production live or manually find-and-replacing schema names.
- **Copy-pasted logic.** The formula for net revenue (\`quantity * unit_price * (1 - discount)\`) is duplicated in nine files. Two of them forgot to exclude cancelled orders.
- **No tests or docs.** Nobody notices when a join doubles revenue until Finance checks the monthly close.

### ETL vs Modern ELT

In legacy **ETL (Extract → Transform → Load)**, transformations ran in external Python/Java servers *before* loading into an expensive database. Modern **ELT (Extract → Load → Transform)** loads raw data cheaply as-is into a SQL engine (PostgreSQL, DuckDB, Snowflake, BigQuery) first, then transforms it in-place with SQL.

**dbt (data build tool)** is the **T** in ELT. It does **not** extract APIs or load files, and it is **not** a scheduler like Airflow. Instead, dbt compiles modular \`SELECT\` statements (plus Jinja templates) into warehouse DDL/DML (\`CREATE VIEW\`, \`CREATE TABLE\`, \`MERGE\`), executes them in **DAG dependency order**, runs **automated data tests**, captures **SCD Type 2 snapshots**, and generates an interactive **documentation & lineage site**.

### When NOT to use dbt

- **Extracting APIs or scraping files.** Use Python, dlt, or Airbyte for E and L; hand off to dbt once raw data sits in tables or Parquet files.
- **Sub-second streaming or heavy ML training.** dbt runs batch SQL (or micro-batch SQL), not millisecond Kafka stream joins or PyTorch training loops.
- **One-off exploratory notebooks.** If you are answering a single ad-hoc question, run DuckDB or SQL directly; promote the query into a dbt model only when it becomes a shared, repeatable asset.
`,
        },
        {
          type: 'text',
          md: md`
## Anatomy of a dbt project and the 3-layer architecture

Every dbt project follows a clean, predictable directory layout:

\`\`\`text
shopflow_dbt/
├── dbt_project.yml          # Project name, layer materialization defaults, paths
├── models/
│   ├── staging/             # 1:1 with raw sources: light cleaning, renaming, casting (views)
│   │   ├── _sources.yml     # Declares raw tables + freshness SLAs
│   │   ├── stg_orders.sql
│   │   └── stg_customers.sql
│   ├── intermediate/        # Reusable business joins/aggregations (ephemeral or views)
│   │   └── int_order_payments.sql
│   └── marts/               # Consumer-facing Kimball facts & dims (tables / incremental)
│       ├── fct_orders.sql
│       ├── dim_customers.sql
│       └── _marts.yml       # Column docs + generic data_tests
├── macros/                  # Reusable Jinja SQL functions (e.g., cents_to_dollars)
├── seeds/                   # Small static CSV lookup tables (e.g., country_codes.csv)
├── snapshots/               # SCD Type 2 history trackers
└── tests/                   # Custom singular SQL assertions
\`\`\`

\`\`\`mermaid
flowchart LR
  subgraph RAW["Raw Sources (source())"]
    RO["raw.orders"]
    RI["raw.order_items"]
    RP["raw.payments"]
  end
  subgraph STG["Staging (views, 1:1)"]
    SO["stg_orders"]
    SI["stg_order_items"]
    SP["stg_payments"]
  end
  subgraph INT["Intermediate"]
    IOP["int_order_payments"]
  end
  subgraph MARTS["Marts (tables / incremental)"]
    FO["fct_orders"]
  end
  RO --> SO --> FO
  RI --> SI --> IOP --> FO
  RP --> SP --> IOP
\`\`\`

Why keep **staging** strictly 1:1 with raw sources (one staging model per source table, zero joins, materialized as a \`view\`)? Because every downstream model then inherits the *same* renamed columns, UTC dates, trimmed strings, and cast numeric types without duplicating cleaning logic or wasting disk space.

## \`source()\`, \`ref()\`, and environment isolation

In dbt, you **never** hard-code \`FROM raw.orders\` or \`FROM analytics.stg_orders\`. Instead you write Jinja function calls:

\`\`\`sql
-- models/staging/stg_orders.sql
SELECT
  order_id,
  customer_id,
  order_ts AS ordered_at,
  (order_ts AT TIME ZONE 'UTC')::date AS order_date,
  LOWER(TRIM(status)) AS order_status,
  LOWER(TRIM(channel)) AS sales_channel,
  (status IN ('cancelled', 'returned')) AS is_cancelled_or_returned
FROM {{ source('shopflow_raw', 'orders') }}
\`\`\`

\`\`\`sql
-- models/marts/fct_orders.sql
SELECT * FROM {{ ref('stg_orders') }}
\`\`\`

Two powerful things happen when dbt compiles those Jinja calls:

1. **Automatic DAG inference.** Because \`fct_orders\` calls \`{{ ref('stg_orders') }}\`, dbt knows \`stg_orders\` must build *before* \`fct_orders\` — no manual dependency lists to maintain.
2. **Automatic schema isolation.** Your personal \`profiles.yml\` sets \`target: dev\` with \`schema: dbt_alice\`, while CI uses \`dbt_ci_pr42\` and production uses \`analytics\`. The exact same SQL compiles to \`dbt_alice.stg_orders\` on your laptop and \`analytics.stg_orders\` in prod!

### Jinja & Macros: DRY SQL without copy-paste

**Jinja** is a templating language embedded in SQL (\`{{ expression }}\`, \`{% statement %}\`, \`{# comment #}\`). When ten models convert integer cents to rounded dollars or compute net line revenue, put it in \`macros/pricing.sql\`:

\`\`\`sql
-- macros/pricing.sql
{% macro net_line_revenue(qty_col, price_col, discount_col) %}
  ROUND({{ qty_col }} * {{ price_col }} * (1 - {{ discount_col }}), 2)
{% endmacro %}
\`\`\`

Any model calls \`{{ net_line_revenue('quantity', 'unit_price', 'discount') }} AS net_amount\`, and dbt compiles it to pure PostgreSQL SQL inside \`target/compiled/\` before sending it to the database.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m3-l1-q1',
              prompt:
                'What are the two main benefits of using `{{ ref(\'stg_orders\') }}` instead of hard-coding `analytics.stg_orders` in a dbt model?',
              options: [
                'It compresses Parquet files and encrypts passwords',
                'It lets dbt infer the execution DAG automatically AND resolves to the active target schema (`dev`, `ci`, `prod`) without editing SQL',
                'It replaces PostgreSQL with Python',
                'It skips running SQL tests in production',
              ],
              answer: 1,
              explanation:
                '`ref()` builds the dependency edge between models so dbt runs them in topological order, and dynamically qualifies the table name with your active environment\'s schema.',
              tags: ['dbt-ref-source'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m3-l1-q2',
              prompt:
                'A dbt staging model (`stg_*`) should join four raw tables together and pre-aggregate monthly KPIs for dashboards.',
              answer: false,
              explanation:
                'Staging models stay strictly 1:1 with a single raw source table (renaming, casting, light cleaning, zero joins or aggregations). Multi-table joins and KPIs belong in intermediate (`int_*`) and mart (`fct_*`/`dim_*`) models.',
              tags: ['dbt-project-structure'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p7-ex-dbt-staging-sql',
            title: 'Write the compiled PostgreSQL SQL of a dbt staging view',
            difficulty: 'beginner',
            tags: ['dbt-staging', 'dbt-materializations', 'sql-views'],
            datasets: ['ecommerce'],
            prompt: md`
When you run \`dbt run --select stg_orders\`, dbt wraps your \`SELECT\` inside a \`CREATE OR REPLACE VIEW\` statement and executes it on PostgreSQL.

Write the exact compiled PostgreSQL SQL over the \`ecommerce\` dataset's \`orders\` table:

1. Create a view named \`stg_orders\` (\`CREATE OR REPLACE VIEW stg_orders AS ...\`) selecting one row per order from \`orders\` with these exact 7 columns:
   - \`order_id\`
   - \`customer_id\`
   - \`order_ts AS ordered_at\`
   - \`(order_ts AT TIME ZONE 'UTC')::date AS order_date\`
   - \`LOWER(TRIM(status)) AS order_status\`
   - \`LOWER(TRIM(channel)) AS sales_channel\`
   - \`(LOWER(TRIM(status)) IN ('cancelled', 'returned')) AS is_cancelled_or_returned\`
2. Follow the view creation with a summary query against \`stg_orders\` for **calendar year 2026** (\`order_date >= DATE '2026-01-01' AND order_date < DATE '2027-01-01'\`) returning \`order_status\`, \`sales_channel\`, \`is_cancelled_or_returned\`, and \`COUNT(*)::integer AS order_count\`, grouped by the first three columns and ordered by \`order_status ASC, sales_channel ASC\`.
`,
            starter: md`
-- 1. Create the compiled dbt staging view stg_orders
CREATE OR REPLACE VIEW stg_orders AS
SELECT
  order_id,
  customer_id
  -- Add ordered_at, order_date, order_status, sales_channel, is_cancelled_or_returned
FROM orders;

-- 2. Query the view for 2026 orders by status and channel
SELECT 1 AS placeholder;
`,
            solution: md`
CREATE OR REPLACE VIEW stg_orders AS
SELECT
  order_id,
  customer_id,
  order_ts AS ordered_at,
  (order_ts AT TIME ZONE 'UTC')::date AS order_date,
  LOWER(TRIM(status)) AS order_status,
  LOWER(TRIM(channel)) AS sales_channel,
  (LOWER(TRIM(status)) IN ('cancelled', 'returned')) AS is_cancelled_or_returned
FROM orders;

SELECT
  order_status,
  sales_channel,
  is_cancelled_or_returned,
  COUNT(*)::integer AS order_count
FROM stg_orders
WHERE order_date >= DATE '2026-01-01'
  AND order_date < DATE '2027-01-01'
GROUP BY order_status, sales_channel, is_cancelled_or_returned
ORDER BY order_status ASC, sales_channel ASC;
`,
            checks: [
              {
                type: 'assert',
                name: 'stg_orders is materialized as a PostgreSQL VIEW',
                weight: 1,
                query: `SELECT EXISTS (SELECT 1 FROM pg_views WHERE schemaname = 'public' AND viewname = 'stg_orders');`,
              },
              {
                type: 'assert',
                name: 'stg_orders exposes all 7 standardized columns with 1:1 row grain (1200 rows)',
                weight: 2,
                query: `SELECT (SELECT count(*) FROM stg_orders) = (SELECT count(*) FROM orders)
  AND (
    SELECT array_agg(column_name::text ORDER BY ordinal_position)
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'stg_orders'
  ) = ARRAY['order_id','customer_id','ordered_at','order_date','order_status','sales_channel','is_cancelled_or_returned'];`,
              },
              {
                type: 'resultMatches',
                name: '2026 status & channel breakdown from stg_orders matches expected',
                ordered: true,
                weight: 2,
                expected: md`
SELECT
  LOWER(TRIM(status)) AS order_status,
  LOWER(TRIM(channel)) AS sales_channel,
  (LOWER(TRIM(status)) IN ('cancelled', 'returned')) AS is_cancelled_or_returned,
  COUNT(*)::integer AS order_count
FROM orders
WHERE (order_ts AT TIME ZONE 'UTC')::date >= DATE '2026-01-01'
  AND (order_ts AT TIME ZONE 'UTC')::date < DATE '2027-01-01'
GROUP BY 1, 2, 3
ORDER BY 1 ASC, 2 ASC;
`,
              },
            ],
            hints: [
              'Use `CREATE OR REPLACE VIEW stg_orders AS SELECT ... FROM orders;` — dbt materializes staging models as views by default.',
              'Convert `order_ts` safely to UTC before casting to date: `(order_ts AT TIME ZONE \'UTC\')::date AS order_date`.',
              'Compute the boolean flag directly with `(LOWER(TRIM(status)) IN (\'cancelled\', \'returned\')) AS is_cancelled_or_returned`.',
              'In the final SELECT, query `FROM stg_orders` with `WHERE order_date >= DATE \'2026-01-01\' AND order_date < DATE \'2027-01-01\'`, `GROUP BY order_status, sales_channel, is_cancelled_or_returned`, and `ORDER BY order_status ASC, sales_channel ASC`.',
            ],
            solutionExplanation: md`
This is literally what sits inside \`target/run/shopflow/models/staging/stg_orders.sql\` after \`dbt run\`:

- The view preserves a strict **1:1 grain** with raw \`orders\` (no filtering, no joins, no aggregations).
- Timestamps are normalized to UTC dates, strings are lowercased and trimmed, and reusable boolean flags (\`is_cancelled_or_returned\`) are standardized in one place so every downstream mart agrees on their definition.
`,
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-dbt-ref-compiler',
            title: 'Build a mini dbt ref() & source() compiler',
            difficulty: 'intermediate',
            tags: ['dbt-ref-source', 'dbt-lineage', 'python-regex'],
            prompt: md`
Under the hood, dbt parses \`{{ ref(...) }}\` and \`{{ source(...) }}\` expressions out of every model file, validates them, resolves qualified table names, and builds a topological execution plan.

Implement \`compile_dbt_project(models, sources, target_schema="analytics")\`:

- \`models\`: dict mapping \`model_name\` -> raw SQL string containing Jinja calls like \`{{ ref('stg_orders') }}\` or \`{{ source("shopflow_raw", "orders") }}\` (allow arbitrary spaces around braces/parens/commas, and single or double quotes).
- \`sources\`: dict mapping \`source_name\` -> \`{"schema": str, "tables": list[str]}\`.
- **Compilation rules:**
  - Replace every \`{{ ref('m') }}\` with \`f"{target_schema}.{m}"\`. If \`m\` is not in \`models\`, raise \`ValueError\` mentioning \`"unknown ref"\`.
  - Replace every \`{{ source('s', 't') }}\` with \`f"{sources[s]['schema']}.{t}"\`. If \`s\` is not in \`sources\` or \`t\` is not in \`sources[s]["tables"]\`, raise \`ValueError\` mentioning \`"unknown source"\`.
- **Lineage & build order:**
  - \`dependencies\`: dict mapping every \`model_name\` -> **sorted list of unique** upstream model names referenced via \`ref()\` (do not include sources in \`dependencies\`).
  - \`build_order\`: flat list of all model names in valid topological build order. Whenever multiple models are ready (all their \`ref\` dependencies built), pick the **alphabetically smallest** model name first. If models form a cycle (including self-ref), raise \`ValueError\` mentioning \`"cycle"\`.

Return \`{"compiled": dict, "dependencies": dict, "build_order": list}\`.
`,
            starter: md`
import heapq
import re


def compile_dbt_project(models, sources, target_schema="analytics"):
    # Your code here:
    # 1. Resolve {{ source(...) }} and {{ ref(...) }} in each model's SQL.
    # 2. Record unique model dependencies from ref() calls.
    # 3. Compute lexicographically smallest topological build_order using heapq (Kahn's algorithm).
    return {"compiled": {}, "dependencies": {}, "build_order": []}


_sources = {"raw": {"schema": "raw_shopflow", "tables": ["orders", "payments"]}}
_models = {
    "fct_orders": "SELECT * FROM {{ ref('stg_orders') }} JOIN {{ ref('stg_payments') }} USING (order_id)",
    "stg_orders": "SELECT * FROM {{ source('raw', 'orders') }}",
    "stg_payments": "SELECT * FROM {{ source('raw', 'payments') }}",
}
print(compile_dbt_project(_models, _sources, target_schema="dbt_dev"))
`,
            solution: md`
import heapq
import re

REF_RE = re.compile(r"\{\{\s*ref\(\s*(['\"])([A-Za-z0-9_]+)\1\s*\)\s*\}\}")
SOURCE_RE = re.compile(
    r"\{\{\s*source\(\s*(['\"])([A-Za-z0-9_]+)\1\s*,\s*(['\"])([A-Za-z0-9_]+)\3\s*\)\s*\}\}"
)


def compile_dbt_project(models, sources, target_schema="analytics"):
    compiled = {}
    dependencies = {}

    for model_name, raw_sql in models.items():
        refs_found = set()

        def replace_source(match):
            src_name, tbl_name = match.group(2), match.group(4)
            if src_name not in sources or tbl_name not in sources[src_name].get("tables", []):
                raise ValueError(f"Model {model_name!r} references unknown source ({src_name!r}, {tbl_name!r})")
            return f"{sources[src_name]['schema']}.{tbl_name}"

        def replace_ref(match):
            ref_name = match.group(2)
            if ref_name not in models:
                raise ValueError(f"Model {model_name!r} references unknown ref {ref_name!r}")
            refs_found.add(ref_name)
            return f"{target_schema}.{ref_name}"

        sql = SOURCE_RE.sub(replace_source, raw_sql)
        sql = REF_RE.sub(replace_ref, sql)
        compiled[model_name] = sql
        dependencies[model_name] = sorted(refs_found)

    in_degree = {m: len(deps) for m, deps in dependencies.items()}
    children = {m: [] for m in models}
    for m, deps in dependencies.items():
        for up in deps:
            children[up].append(m)

    heap = [m for m, deg in in_degree.items() if deg == 0]
    heapq.heapify(heap)
    build_order = []

    while heap:
        node = heapq.heappop(heap)
        build_order.append(node)
        for child in children[node]:
            in_degree[child] -= 1
            if in_degree[child] == 0:
                heapq.heappush(heap, child)

    if len(build_order) != len(models):
        raise ValueError("Model dependency cycle detected in dbt project")

    return {"compiled": compiled, "dependencies": dependencies, "build_order": build_order}


_sources = {"raw": {"schema": "raw_shopflow", "tables": ["orders", "payments"]}}
_models = {
    "fct_orders": "SELECT * FROM {{ ref('stg_orders') }} JOIN {{ ref('stg_payments') }} USING (order_id)",
    "stg_orders": "SELECT * FROM {{ source('raw', 'orders') }}",
    "stg_payments": "SELECT * FROM {{ source('raw', 'payments') }}",
}
print(compile_dbt_project(_models, _sources, target_schema="dbt_dev"))
`,
            tests: [
              {
                name: 'Compiles source() and ref() across staging -> intermediate -> marts',
                code: md`
_sources = {"shopflow": {"schema": "raw_shopflow", "tables": ["orders", "payments"]}}
_models = {
    "mart_rev": "SELECT * FROM {{ ref('int_orders') }}",
    "int_orders": 'SELECT * FROM {{ ref("stg_orders") }} JOIN {{ ref(\'stg_payments\') }} USING (order_id)',
    "stg_orders": "SELECT * FROM {{ source('shopflow', 'orders') }}",
    "stg_payments": 'SELECT * FROM {{source("shopflow", "payments")}}',
}
_res = compile_dbt_project(_models, _sources, target_schema="dbt_alice")
assert _res["compiled"]["stg_orders"] == "SELECT * FROM raw_shopflow.orders"
assert _res["compiled"]["stg_payments"] == "SELECT * FROM raw_shopflow.payments"
assert _res["compiled"]["int_orders"] == "SELECT * FROM dbt_alice.stg_orders JOIN dbt_alice.stg_payments USING (order_id)"
assert _res["dependencies"] == {
    "mart_rev": ["int_orders"],
    "int_orders": ["stg_orders", "stg_payments"],
    "stg_orders": [],
    "stg_payments": [],
}
assert _res["build_order"] == ["stg_orders", "stg_payments", "int_orders", "mart_rev"], f"Got {_res['build_order']}"
`,
              },
              {
                name: 'Raises ValueError on unknown ref, unknown source, and cycles',
                code: md`
_src = {"raw": {"schema": "raw", "tables": ["orders"]}}
try:
    compile_dbt_project({"a": "SELECT * FROM {{ ref('missing') }}"}, _src)
    assert False, "Expected ValueError for unknown ref"
except ValueError as exc:
    assert "unknown ref" in str(exc).lower()

try:
    compile_dbt_project({"a": "SELECT * FROM {{ source('raw', 'nope') }}"}, _src)
    assert False, "Expected ValueError for unknown source"
except ValueError as exc:
    assert "unknown source" in str(exc).lower()

try:
    compile_dbt_project({"a": "SELECT * FROM {{ ref('b') }}", "b": "SELECT * FROM {{ ref('a') }}"}, _src)
    assert False, "Expected ValueError for cycle"
except ValueError as exc:
    assert "cycle" in str(exc).lower()
`,
              },
              {
                name: 'Uses alphabetical tie-breaking among ready models and deduplicates repeated refs',
                code: md`
_models = {
    "z_mart": "SELECT * FROM {{ ref('a_stg') }} UNION ALL SELECT * FROM {{ ref('a_stg') }}",
    "b_stg": "SELECT 1",
    "a_stg": "SELECT 1",
}
_res = compile_dbt_project(_models, {}, target_schema="prod")
assert _res["dependencies"]["z_mart"] == ["a_stg"]
assert _res["build_order"] == ["a_stg", "b_stg", "z_mart"], f"Got {_res['build_order']}"
`,
              },
            ],
            hints: [
              'Use two compiled regexes: one matching `{{\\s*ref\\(\\s*([\'"])([A-Za-z0-9_]+)\\1\\s*\\)\\s*}}` and one matching `source(...)` with two quoted arguments.',
              'Pass callback functions to `REF_RE.sub(replace_ref, sql)` and `SOURCE_RE.sub(replace_source, sql)` so you can both validate existence and record `refs_found.add(ref_name)` during substitution.',
              'Use a min-heap (`heapq`) initialized with all models having `in_degree == 0` so popping the smallest element always yields a deterministic alphabetical topological order.',
              'If `len(build_order) != len(models)`, raise `ValueError("cycle detected")`.',
            ],
            solutionExplanation: md`
Every time you run \`dbt compile\` or \`dbt build\`, dbt executes this exact pipeline: parse Jinja calls into a manifest graph, validate every \`ref\`/\`source\` target, check for cycles, substitute target-specific schema names, and emit the compiled SQL into \`target/compiled/\` before executing in topological order.
`,
          },
        },
        {
          type: 'text',
          md: md`
## Running dbt locally at zero cost (macOS & Linux)

You do **not** need Snowflake or BigQuery to practice production dbt! Two free local adapters fit comfortably on both a 16 GB MacBook Air and an 8 GB Ryzen 3 Linux laptop:

| Adapter | Memory footprint | Best for |
|---|---|---|
| **\`dbt-duckdb\`** | ~100–300 MB (zero daemon, single file DB!) | **8 GB Linux laptop**, fast offline iteration, reading local CSV/Parquet directly. |
| **\`dbt-postgres\`** | ~500 MB (uses your Postgres 17 Compose container) | Matching PostgreSQL production SQL, views, indexes, and \`MERGE\`. |

### Zero-cost setup (identical on macOS Apple Silicon and Ubuntu/Debian Linux)

\`\`\`bash
mkdir -p ~/shopflow-dbt && cd ~/shopflow-dbt
uv venv .venv && source .venv/bin/activate
# Pick one (or install both — tiny footprint):
uv pip install dbt-core dbt-duckdb dbt-postgres

dbt --version
dbt init shopflow_dbt
\`\`\`

Minimal \`~/.dbt/profiles.yml\` for **DuckDB** (zero server setup):

\`\`\`yaml
shopflow_dbt:
  target: dev
  outputs:
    dev:
      type: duckdb
      path: ./shopflow_dev.duckdb
      threads: 2
\`\`\`

And for **PostgreSQL** (connecting to Module 1's Compose Postgres — keep passwords in env vars via \`env_var()\`, never hard-coded!):

\`\`\`yaml
shopflow_dbt:
  target: dev
  outputs:
    dev:
      type: postgres
      host: 127.0.0.1
      port: 5432
      user: shopflow
      password: "{{ env_var('PG_PASSWORD') }}"
      dbname: shopflow
      schema: dbt_dev
      threads: 2
\`\`\`

**Teardown:** For \`dbt-duckdb\`, delete \`shopflow_dev.duckdb\`. For \`dbt-postgres\`, run \`docker compose down -v\` when finished.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m3-l1-q3',
              prompt:
                'How should database credentials be referenced inside `~/.dbt/profiles.yml` (or a CI profile template)?',
              options: [
                'Typed directly as plain text and committed to git',
                'Read at runtime using Jinja `{{ env_var(\'PG_PASSWORD\') }}`',
                'Stored inside `dbt_project.yml` under `vars:`',
                'Hard-coded in a SQL macro',
              ],
              answer: 1,
              explanation:
                '`{{ env_var(\'PG_PASSWORD\') }}` injects secrets from the runtime environment so passwords never appear in committed files.',
              tags: ['dbt-setup', 'docker-security'],
            },
            {
              kind: 'fill',
              id: 'p7-m3-l1-q4',
              prompt: md`To reference an external raw table declared in \`_sources.yml\` (rather than another dbt model), call the Jinja function \`{{ ___('shopflow_raw', 'orders') }}\`.`,
              answers: [['source']],
              explanation:
                '`source(source_name, table_name)` points at external raw tables landed by ingestion tools, while `ref(model_name)` points at other dbt models.',
              tags: ['dbt-ref-source'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Hard-coding schema and table names (`FROM raw.orders` or `FROM analytics.stg_orders`) instead of `source()` and `ref()`, which breaks lineage and causes dev runs to overwrite prod.',
        'Putting heavy joins or aggregations inside `stg_*` models instead of keeping staging strictly 1:1 with raw tables.',
        'Committing `profiles.yml` with real database passwords or committing `target/` and `dbt_packages/` into git.',
        'Over-using Jinja macros for simple SQL when a clear CTE or intermediate model would be easier to read and debug.',
      ],
      troubleshooting: [
        {
          problem: '`Compilation Error: Model depends on a node named stg_orders which was not found.`',
          fix: 'Check that the filename is `stg_orders.sql` (dbt identifies models by filename without `.sql`), that it sits under a path listed in `model-paths` in `dbt_project.yml`, and that you used `source()` rather than `ref()` for raw tables.',
        },
        {
          problem: '`Env var required but not provided: PG_PASSWORD` when running `dbt debug`.',
          fix: 'Export `PG_PASSWORD` in your shell (`export PG_PASSWORD=...`) before invoking dbt, or switch your local target to `dbt-duckdb` for passwordless offline work.',
        },
      ],
      references: [
        { title: 'dbt Documentation — What is dbt?', url: 'https://docs.getdbt.com/docs/introduction', publisher: 'dbt Labs' },
        { title: 'dbt — How we structure our dbt projects', url: 'https://docs.getdbt.com/best-practices/how-we-structure/1-guide-overview', publisher: 'dbt Labs' },
        { title: 'dbt — ref() and source() Jinja Reference', url: 'https://docs.getdbt.com/reference/dbt-jinja-functions/ref', publisher: 'dbt Labs' },
        { title: 'dbt-duckdb Adapter Documentation', url: 'https://docs.getdbt.com/docs/local/connect-data-platform/duckdb-setup', publisher: 'dbt Labs' },
      ],
    },

    /* ================================================================ */
    /* L2 — Materializations & Incremental MERGE with Lookback Window   */
    /* ================================================================ */
    {
      id: 'p7-m3-l2-materializations-incremental',
      title: 'Materializations and Incremental Models (MERGE + Lookback)',
      summary:
        'Master view, table, ephemeral, and incremental materializations; decide when incremental complexity is worth it; and write real PostgreSQL (15+) incremental MERGE SQL with a late-data lookback window.',
      minutes: 60,
      tier: 'browser',
      objectives: [
        'Choose the right materialization (`view`, `table`, `ephemeral`, `incremental`) based on build cost, query frequency, and data size.',
        'Write an incremental dbt model using `is_incremental()`, `{{ this }}`, `unique_key`, and a lookback window for late-arriving updates.',
        'Compare incremental strategies (`merge`, `delete+insert`, `append`, `microbatch`) and know when to run `--full-refresh`.',
        'Execute a PostgreSQL `MERGE INTO` incremental update with a 2-day lookback window.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Choosing the right materialization

A **materialization** tells dbt *how* to persist a model in your database. Picking the wrong one either makes BI dashboards crawl or burns thousands of dollars rebuilding untouched history every hour.

| Materialization | What dbt runs in DB | Build speed | Query speed | Storage cost | Default layer |
|---|---|---|---|---|---|
| **\`view\`** | \`CREATE OR REPLACE VIEW\` | Instant | Re-runs SQL on every read | Zero | **Staging (\`stg_\`)** |
| **\`table\`** | \`CREATE TABLE ... AS SELECT\` (atomic swap) | Medium–Slow (full rebuild) | Very fast | Full copy | **Marts (\`fct_\`, \`dim_\`)** up to ~tens of millions of rows |
| **\`ephemeral\`** | Inlined as a CTE in downstream models (no DB object) | Zero | Depends on parent | Zero | Small private **Intermediate (\`int_\`)** helpers |
| **\`incremental\`** | First run: \`CREATE TABLE\`. Later runs: \`MERGE\` / \`DELETE+INSERT\` / \`INSERT\` on delta rows only | Very fast | Very fast | Full copy | **Large event/order fact tables** (millions–billions of rows) |

Configure defaults centrally in \`dbt_project.yml\` so you only override exceptions inside individual files:

\`\`\`yaml
models:
  shopflow:
    staging:
      +materialized: view
    intermediate:
      +materialized: ephemeral
    marts:
      +materialized: table
\`\`\`

### When NOT to use \`incremental\`

Beginners often make every table incremental "for performance." Resist that urge! Incremental models introduce real engineering complexity: late-arriving data, schema drift, and subtle state divergence from a full rebuild. **Rule of thumb:** stick to \`materialized='table'\` until a model actually takes more than ~2–3 minutes to build or noticeably affects your warehouse bill.

## How incremental models work: \`is_incremental()\` and lookback windows

Suppose ShopFlow's \`fct_orders_inc\` now has 120 million rows spanning four years. Rebuilding all four years every hour wastes 99.9% of compute on immutable 2023 orders. With \`materialized='incremental'\`, dbt processes **only recent rows** after the initial load:

\`\`\`sql
{{ config(
    materialized = 'incremental',
    unique_key = 'order_id',
    incremental_strategy = 'merge',
    on_schema_change = 'append_new_columns'
) }}

SELECT
  order_id,
  customer_id,
  status,
  net_amount,
  updated_at
FROM {{ ref('stg_orders_stream') }}

{% if is_incremental() %}
  -- Lookback window of 2 days catches late-arriving status updates!
  WHERE updated_at >= (
    SELECT COALESCE(MAX(updated_at), TIMESTAMPTZ '1970-01-01 00:00:00+00') - INTERVAL '2 days'
    FROM {{ this }}
  )
{% endif %}
\`\`\`

Look closely at three critical details:

1. **\`is_incremental()\`** evaluates to \`True\` ONLY when: (a) the model is configured as \`incremental\`, (b) the target table \`{{ this }}\` already exists in the database, and (c) you did **not** pass \`--full-refresh\`.
2. **The lookback window (\`- INTERVAL '2 days'\`).** Why not filter strictly \`updated_at > MAX(updated_at)\`? Imagine Order 102 was updated on Nov 26, got stuck in a partner API retry queue, and landed in \`stg_orders_stream\` on Nov 29 while \`MAX(updated_at)\` in the target is already Nov 28! A strict \`>\` filter silently drops late Order 102 forever. A **lookback window** re-scans the last 2–3 days and relies on \`unique_key = 'order_id'\` (\`MERGE\`) to deduplicate unchanged rows cleanly while catching late arrivals!
3. **Incremental strategies:**
   - **\`merge\`**: runs standard SQL \`MERGE INTO\` (supported natively in PostgreSQL 15+, Snowflake, BigQuery, Databricks, DuckDB). Updates matching \`unique_key\` rows and inserts new ones atomically.
   - **\`delete+insert\`**: deletes rows matching the batch's \`unique_key\` (or partition) and inserts the fresh batch — great on engines without \`MERGE\` or when replacing whole date partitions.
   - **\`append\`**: blind \`INSERT\` with no deduplication — fast for immutable clickstream logs, dangerous if re-run!
   - **\`microbatch\`** (dbt 1.9+): automatically splits time-series models into per-day or per-hour idempotent batches using \`event_time\`, making large backfills painless.
4. **Schema changes & \`--full-refresh\`.** If you add or change a column formula (e.g. fixing how tax is computed), existing historical rows will NOT recalculate on an incremental run! Set \`on_schema_change='append_new_columns'\` (or \`'fail'\` to catch surprises) and run \`dbt run --full-refresh --select fct_orders_inc\` when logic changes require rebuilding history.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m3-l2-q1',
              prompt:
                'Why do production incremental dbt models subtract a lookback interval (e.g. `MAX(updated_at) - INTERVAL \'2 days\'`) instead of filtering strictly `updated_at > MAX(updated_at)`?',
              options: [
                'PostgreSQL does not support the `>` operator on timestamps',
                'To capture late-arriving records and delayed status updates whose timestamps fall slightly behind the current high watermark, while `MERGE` on `unique_key` prevents duplicates',
                'To delete all rows older than 2 days from the warehouse',
                'Because `is_incremental()` requires an `INTERVAL` keyword to compile',
              ],
              answer: 1,
              explanation:
                'Late-arriving events often carry timestamps older than the table\'s latest watermark. A bounded lookback window captures them, and `MERGE` (or `delete+insert`) on `unique_key` keeps the run idempotent.',
              tags: ['dbt-incremental'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m3-l2-q2',
              prompt:
                'If you fix a bug in the revenue formula of an incremental model and run ordinary `dbt run`, dbt automatically recalculates all historical rows from previous years.',
              answer: false,
              explanation:
                'An ordinary incremental run only processes rows matching the `is_incremental()` filter. To apply a logic change to historical rows, run `dbt run --full-refresh --select <model>` (or re-run targeted microbatches).',
              tags: ['dbt-incremental'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p7-ex-dbt-incremental-merge',
            title: 'Execute a dbt incremental MERGE with a 2-day lookback window',
            difficulty: 'intermediate',
            tags: ['dbt-incremental', 'sql-merge', 'watermarks'],
            datasets: [],
            setup: md`
CREATE TABLE fct_orders_inc (
  order_id    integer PRIMARY KEY,
  customer_id integer NOT NULL,
  status      text NOT NULL,
  net_amount  numeric(10,2) NOT NULL,
  updated_at  timestamptz NOT NULL
);

-- Existing incremental table state (current high watermark: 2026-11-28T12:00:00Z)
INSERT INTO fct_orders_inc VALUES
  (101, 1, 'delivered', 120.00, '2026-11-20T10:00:00Z'),
  (102, 2, 'shipped',    85.00, '2026-11-26T15:00:00Z'),
  (103, 3, 'delivered',  50.00, '2026-11-27T10:00:00Z'),
  (104, 4, 'delivered', 200.00, '2026-11-28T12:00:00Z');

CREATE TABLE stg_orders_stream (
  order_id    integer PRIMARY KEY,
  customer_id integer NOT NULL,
  status      text NOT NULL,
  net_amount  numeric(10,2) NOT NULL,
  updated_at  timestamptz NOT NULL
);

-- Incoming staging table:
-- 100: ancient historical row (2026-11-15) OUTSIDE the 2-day lookback window -> must NOT be merged!
-- 101: old untouched history (2026-11-20) -> outside window
-- 102: late update (2026-11-26T18:00:00Z, WITHIN 2-day lookback of 2026-11-28T12:00:00Z!) -> shipped -> delivered!
-- 103: unchanged row inside lookback window
-- 104: status changed to 'returned' and net_amount 0.00 at 2026-11-28T16:00:00Z
-- 105: brand-new order on 2026-11-29T09:00:00Z
INSERT INTO stg_orders_stream VALUES
  (100, 9, 'delivered',  40.00, '2026-11-15T08:00:00Z'),
  (101, 1, 'delivered', 120.00, '2026-11-20T10:00:00Z'),
  (102, 2, 'delivered',  85.00, '2026-11-26T18:00:00Z'),
  (103, 3, 'delivered',  50.00, '2026-11-27T10:00:00Z'),
  (104, 4, 'returned',    0.00, '2026-11-28T16:00:00Z'),
  (105, 5, 'placed',    145.50, '2026-11-29T09:00:00Z');
`,
            prompt: md`
Write the compiled PostgreSQL \`MERGE INTO\` statement that dbt executes for an incremental model \`fct_orders_inc\` (\`unique_key = 'order_id'\`, \`incremental_strategy = 'merge'\`) with a **2-day lookback window**:

1. Build the incremental delta source from \`stg_orders_stream\` filtered to:
   \`updated_at >= (SELECT COALESCE(MAX(updated_at), TIMESTAMPTZ '1970-01-01 00:00:00+00') - INTERVAL '2 days' FROM fct_orders_inc)\`.
2. \`MERGE INTO fct_orders_inc AS target USING (<delta query>) AS src ON target.order_id = src.order_id\`:
   - \`WHEN MATCHED THEN UPDATE SET customer_id = src.customer_id, status = src.status, net_amount = src.net_amount, updated_at = src.updated_at\`
   - \`WHEN NOT MATCHED THEN INSERT (order_id, customer_id, status, net_amount, updated_at) VALUES (src.order_id, src.customer_id, src.status, src.net_amount, src.updated_at)\`
3. End with \`SELECT order_id, customer_id, status, net_amount, updated_at FROM fct_orders_inc ORDER BY order_id;\`.

Watch what this proves:
- Order \`102\` (late update at \`2026-11-26T18:00Z\`, within 2 days of \`2026-11-28T12:00Z\`) **is** caught and updated to \`delivered\`.
- Order \`104\` updates to \`returned\` (\`0.00\`) and Order \`105\` is inserted.
- Order \`100\` (\`2026-11-15\`) is **outside** the 2-day lookback window and must **not** be scanned or inserted by this incremental run!
`,
            starter: md`
-- Execute PostgreSQL MERGE INTO with a 2-day lookback window
MERGE INTO fct_orders_inc AS target
USING (
  SELECT order_id, customer_id, status, net_amount, updated_at
  FROM stg_orders_stream
  -- Add the incremental 2-day lookback WHERE filter here
) AS src
ON target.order_id = src.order_id
WHEN MATCHED THEN
  UPDATE SET
    customer_id = src.customer_id,
    status      = src.status,
    net_amount  = src.net_amount,
    updated_at  = src.updated_at
WHEN NOT MATCHED THEN
  INSERT (order_id, customer_id, status, net_amount, updated_at)
  VALUES (src.order_id, src.customer_id, src.status, src.net_amount, src.updated_at);

SELECT order_id, customer_id, status, net_amount, updated_at
FROM fct_orders_inc
ORDER BY order_id;
`,
            solution: md`
MERGE INTO fct_orders_inc AS target
USING (
  SELECT order_id, customer_id, status, net_amount, updated_at
  FROM stg_orders_stream
  WHERE updated_at >= (
    SELECT COALESCE(MAX(updated_at), TIMESTAMPTZ '1970-01-01 00:00:00+00') - INTERVAL '2 days'
    FROM fct_orders_inc
  )
) AS src
ON target.order_id = src.order_id
WHEN MATCHED THEN
  UPDATE SET
    customer_id = src.customer_id,
    status      = src.status,
    net_amount  = src.net_amount,
    updated_at  = src.updated_at
WHEN NOT MATCHED THEN
  INSERT (order_id, customer_id, status, net_amount, updated_at)
  VALUES (src.order_id, src.customer_id, src.status, src.net_amount, src.updated_at);

SELECT order_id, customer_id, status, net_amount, updated_at
FROM fct_orders_inc
ORDER BY order_id;
`,
            checks: [
              {
                type: 'assert',
                name: 'Late-arriving update for order 102 (within 2-day lookback) was merged',
                weight: 2,
                query: `SELECT status = 'delivered' AND updated_at = TIMESTAMPTZ '2026-11-26T18:00:00Z' FROM fct_orders_inc WHERE order_id = 102;`,
              },
              {
                type: 'assert',
                name: 'Ancient order 100 (outside 2-day lookback) was NOT scanned into the incremental merge',
                weight: 2,
                query: `SELECT NOT EXISTS (SELECT 1 FROM fct_orders_inc WHERE order_id = 100);`,
              },
              {
                type: 'resultMatches',
                name: 'Final fct_orders_inc rows match expected post-MERGE state',
                ordered: true,
                weight: 2,
                expected: md`
SELECT order_id, customer_id, status, net_amount, updated_at FROM (VALUES
  (101, 1, 'delivered'::text, 120.00::numeric(10,2), TIMESTAMPTZ '2026-11-20T10:00:00Z'),
  (102, 2, 'delivered'::text,  85.00::numeric(10,2), TIMESTAMPTZ '2026-11-26T18:00:00Z'),
  (103, 3, 'delivered'::text,  50.00::numeric(10,2), TIMESTAMPTZ '2026-11-27T10:00:00Z'),
  (104, 4, 'returned'::text,    0.00::numeric(10,2), TIMESTAMPTZ '2026-11-28T16:00:00Z'),
  (105, 5, 'placed'::text,    145.50::numeric(10,2), TIMESTAMPTZ '2026-11-29T09:00:00Z')
) AS t(order_id, customer_id, status, net_amount, updated_at)
ORDER BY order_id;
`,
              },
            ],
            hints: [
              'Add a `WHERE` clause inside the `USING (SELECT ... FROM stg_orders_stream WHERE ...)` subquery.',
              'Compute the lower bound from the target table: `(SELECT COALESCE(MAX(updated_at), TIMESTAMPTZ \'1970-01-01 00:00:00+00\') - INTERVAL \'2 days\' FROM fct_orders_inc)`.',
              'Use `>=` (not `>`), so records landing right on the lookback boundary are still included.',
              'With `MAX(updated_at) = 2026-11-28T12:00:00Z`, subtracting 2 days yields `2026-11-26T12:00:00Z`, which captures order `102` (`18:00Z`) while skipping order `100` (`2026-11-15`).',
            ],
            solutionExplanation: md`
PostgreSQL 15+ supports standard ANSI \`MERGE INTO\`, which is the exact DDL dbt compiles for \`incremental_strategy = 'merge'\`. Combining \`MERGE\` with a bounded lookback window gives you three production wins:

1. **Speed:** historical rows older than \`MAX - 2 days\` (like order \`100\` and \`101\`) are skipped completely (and pruned via partition/index pruning in large tables).
2. **Late-data safety:** order \`102\` arrived with a timestamp 42 hours behind the high watermark and was still updated from \`shipped\` to \`delivered\`.
3. **Idempotency:** re-running the exact same \`MERGE\` updates matching rows to identical values and inserts nothing extra.
`,
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m3-l2-q3',
              prompt:
                'Which dbt materialization creates NO object in the database at all and instead injects the model\'s SQL as a CTE inside downstream models?',
              options: ['`view`', '`table`', '`ephemeral`', '`incremental`'],
              answer: 2,
              explanation:
                'Ephemeral models are interpolated as Common Table Expressions (CTEs) inside models that `ref()` them, keeping schemas uncluttered for small intermediate helpers.',
              tags: ['dbt-materializations'],
            },
            {
              kind: 'fill',
              id: 'p7-m3-l2-q4',
              prompt: md`To force dbt to drop and rebuild an incremental model from scratch (for example after changing a column calculation), pass the CLI flag \`dbt run ___ --select fct_orders_inc\`.`,
              answers: [['--full-refresh']],
              explanation:
                '`--full-refresh` causes `is_incremental()` to return `False`, rebuilding the entire table cleanly from source history.',
              tags: ['dbt-incremental'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Making tiny 50,000-row mart tables incremental prematurely, adding lookback and schema-drift complexity for 1 second of saved build time.',
        'Filtering strictly `updated_at > MAX(updated_at)` with no lookback buffer, silently dropping late-arriving updates forever.',
        'Omitting `unique_key` on an incremental model that uses a lookback window, causing every re-scanned lookback row to be duplicated on every run!',
        'Forgetting to run `--full-refresh` after modifying historical business logic in an incremental model.',
      ],
      troubleshooting: [
        {
          problem: 'My incremental model creates duplicate rows every time `dbt run` executes.',
          fix: 'Verify `unique_key` is set in `{{ config(...) }}` AND that your model query itself produces at most one row per `unique_key` (deduplicate with `DISTINCT ON` or `ROW_NUMBER()` before merging). Without `unique_key`, dbt defaults to `append`.',
        },
        {
          problem: '`Database Error: column "new_col" of relation "fct_orders_inc" does not exist` after adding a column.',
          fix: 'Incremental tables do not alter their schema automatically by default. Configure `on_schema_change = "append_new_columns"` (or `"sync_all_columns"`) or run `dbt run --full-refresh --select fct_orders_inc`.',
        },
      ],
      references: [
        { title: 'dbt Documentation — Materializations', url: 'https://docs.getdbt.com/docs/build/materializations', publisher: 'dbt Labs' },
        { title: 'dbt Documentation — Configure Incremental Models', url: 'https://docs.getdbt.com/docs/build/incremental-models', publisher: 'dbt Labs' },
        { title: 'PostgreSQL Documentation — MERGE', url: 'https://www.postgresql.org/docs/current/sql-merge.html', publisher: 'PostgreSQL Global Development Group' },
      ],
    },

    /* ================================================================ */
    /* L3 — Tests, Snapshots (SCD2), Seeds, Docs & dbt build            */
    /* ================================================================ */
    {
      id: 'p7-m3-l3-tests-snapshots-docs-lineage',
      title: 'dbt Testing, SCD Type 2 Snapshots, Seeds, and Documentation',
      summary:
        'Catch silent bugs with generic and singular dbt tests, track historical changes with SCD Type 2 snapshots, manage lookup seeds, and ship living docs and lineage via `dbt build`.',
      minutes: 65,
      tier: 'browser',
      objectives: [
        'Configure dbt generic `data_tests` (`unique`, `not_null`, `accepted_values`, `relationships`) and severity thresholds (`warn` vs `error`).',
        'Write a custom dbt singular SQL test over real e-commerce data that returns only offending rows.',
        'Explain how dbt `snapshots` implement Slowly Changing Dimension Type 2 (`timestamp` and `check` strategies) and write the underlying PostgreSQL SCD2 SQL.',
        'Use `seeds`, column `description`s, `dbt docs generate`, and `dbt build` in production workflows.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Data testing in dbt: failing before dashboards do

In software engineering, you would never deploy a checkout service with zero tests. Yet SQL pipelines often run for months without a single assertion until an executive spots negative revenue on a board slide.

dbt makes testing a first-class part of every model via **three layers of tests**:

### 1. Generic \`data_tests\` (declared in YAML)

Four built-in generic tests cover ~80% of structural bugs:

\`\`\`yaml
# models/marts/_marts.yml
models:
  - name: fct_orders
    description: "One row per customer order with reconciled net line-item and payment totals."
    columns:
      - name: order_id
        description: "Primary key from ShopFlow OLTP orders table."
        data_tests:
          - unique
          - not_null
      - name: customer_id
        data_tests:
          - not_null
          - relationships:
              to: ref('dim_customers')
              field: customer_id
      - name: order_status
        data_tests:
          - accepted_values:
              values: ['placed', 'shipped', 'delivered', 'cancelled', 'returned']
              config:
                severity: warn   # warns instead of halting if a new status appears
\`\`\`

(Packages like \`dbt-utils\` and \`dbt-expectations\` add dozens more generic tests such as \`expression_is_true\` and \`unique_combination_of_columns\`.)

### 2. Singular tests (\`tests/*.sql\`)

For multi-table business invariants that don't fit a single column — like *"every delivered order's net line-item sum must equal its total payments"* — write a **singular test** in \`tests/\`.

**The golden rule of dbt tests:** write a query that returns **only the failing rows**.
- **0 rows returned → PASS!**
- **1 or more rows returned → FAIL** (and dbt shows you the exact failing count and lets you store failures with \`--store-failures\`).

### 3. Unit tests (\`unit_tests:\` in YAML, dbt 1.8+)

Data tests verify *real data in the warehouse*. **Unit tests** mock small 2–3 row inputs in YAML and assert exact expected output rows *before* materializing a model — ideal for testing tricky discount, timezone, or regex edge cases in CI in milliseconds!

Let's write a real dbt singular test right now against ShopFlow's \`ecommerce\` dataset to uncover the hidden payment bugs!
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p7-ex-dbt-singular-test',
            title: 'Write a dbt singular test for delivered order payment reconciliation',
            difficulty: 'intermediate',
            tags: ['dbt-tests', 'sql-ctes', 'data-quality'],
            datasets: ['ecommerce'],
            prompt: md`
ShopFlow's Finance team insists on a dbt singular test \`tests/assert_delivered_orders_paid_in_full.sql\`: every **\`delivered\`** order must have total payments equal to its net line-item total.

Remember two traps in the \`ecommerce\` dataset:
1. Some orders have **split payments** (e.g., gift card + credit card — multiple rows in \`payments\`)! Joining \`order_items\` directly to \`payments\` will cause **fan-out** and corrupt totals. Aggregate \`order_items\` and \`payments\` in **separate CTEs** first!
2. Some delivered orders are **missing a payment row completely** (\`LEFT JOIN\` + \`COALESCE(paid_total, 0)\`) or are **short by 1 cent**.

Write the singular test query that returns **only the failing delivered orders** with these exact columns:
- \`order_id\`
- \`order_total\`: \`ROUND(SUM(oi.quantity * oi.unit_price * (1 - oi.discount)), 2)\`
- \`paid_total\`: \`COALESCE(p.paid_total, 0.00::numeric(10,2))\`
- \`discrepancy\`: \`ROUND(order_total - paid_total, 2)\`

Filter to \`o.status = 'delivered'\` AND \`ABS(order_total - paid_total) > 0\`, ordered by \`order_id ASC\`.
`,
            starter: md`
-- tests/assert_delivered_orders_paid_in_full.sql
-- In dbt, a singular test returns ONLY failing rows (0 rows = PASS).
WITH line_totals AS (
  SELECT
    order_id,
    ROUND(SUM(quantity * unit_price * (1 - discount)), 2) AS order_total
  FROM order_items
  GROUP BY order_id
),
payment_totals AS (
  -- Aggregate payments per order_id here to avoid split-payment fan-out
  SELECT order_id, 0.00::numeric(10,2) AS paid_total
  FROM payments
  GROUP BY order_id
)
SELECT 1 AS placeholder;
`,
            solution: md`
WITH line_totals AS (
  SELECT
    order_id,
    ROUND(SUM(quantity * unit_price * (1 - discount)), 2) AS order_total
  FROM order_items
  GROUP BY order_id
),
payment_totals AS (
  SELECT
    order_id,
    ROUND(SUM(amount), 2) AS paid_total
  FROM payments
  GROUP BY order_id
)
SELECT
  o.order_id,
  lt.order_total,
  COALESCE(pt.paid_total, 0.00)::numeric(10,2) AS paid_total,
  ROUND(lt.order_total - COALESCE(pt.paid_total, 0.00), 2) AS discrepancy
FROM orders o
JOIN line_totals lt ON lt.order_id = o.order_id
LEFT JOIN payment_totals pt ON pt.order_id = o.order_id
WHERE o.status = 'delivered'
  AND ABS(lt.order_total - COALESCE(pt.paid_total, 0.00)) > 0
ORDER BY o.order_id ASC;
`,
            checks: [
              {
                type: 'resultMatches',
                name: 'Catches every missing payment and 1-cent underpayment on delivered orders with zero fan-out false positives',
                ordered: true,
                weight: 3,
                expected: md`
WITH line_totals AS (
  SELECT
    order_id,
    ROUND(SUM(quantity * unit_price * (1 - discount)), 2) AS order_total
  FROM order_items
  GROUP BY order_id
),
payment_totals AS (
  SELECT
    order_id,
    ROUND(SUM(amount), 2) AS paid_total
  FROM payments
  GROUP BY order_id
)
SELECT
  o.order_id,
  lt.order_total,
  COALESCE(pt.paid_total, 0.00)::numeric(10,2) AS paid_total,
  ROUND(lt.order_total - COALESCE(pt.paid_total, 0.00), 2) AS discrepancy
FROM orders o
JOIN line_totals lt ON lt.order_id = o.order_id
LEFT JOIN payment_totals pt ON pt.order_id = o.order_id
WHERE o.status = 'delivered'
  AND ABS(lt.order_total - COALESCE(pt.paid_total, 0.00)) > 0
ORDER BY o.order_id ASC;
`,
              },
            ],
            hints: [
              'Pre-aggregate `payments` in `payment_totals` as `SELECT order_id, ROUND(SUM(amount), 2) AS paid_total FROM payments GROUP BY order_id`.',
              'Start from `orders o`, `JOIN line_totals lt ON lt.order_id = o.order_id`, and `LEFT JOIN payment_totals pt ON pt.order_id = o.order_id` so orders with zero payments are NOT dropped!',
              'Use `COALESCE(pt.paid_total, 0.00)::numeric(10,2)` for `paid_total` and `ROUND(lt.order_total - COALESCE(pt.paid_total, 0.00), 2)` for `discrepancy`.',
              'Filter with `WHERE o.status = \'delivered\' AND ABS(lt.order_total - COALESCE(pt.paid_total, 0.00)) > 0` and `ORDER BY o.order_id ASC`.',
            ],
            solutionExplanation: md`
Notice how two subtle SQL habits make this singular test bulletproof:

1. **Separate pre-aggregation CTEs** prevent split-payment orders (which have 2 rows in \`payments\` and 3 rows in \`order_items\`) from fanning out into 6 bogus rows and triggering false alerts.
2. **\`LEFT JOIN\` + \`COALESCE\`** ensures that delivered orders completely missing from \`payments\` show up with \`paid_total = 0.00\` and \`discrepancy = order_total\` instead of silently vanishing from an \`INNER JOIN\`.
`,
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p7-m3-l3-q1',
              prompt:
                'In dbt, a custom singular test (`tests/assert_positive_revenue.sql`) PASSES when its SELECT query returns 0 rows and FAILS when it returns 1 or more rows.',
              answer: true,
              explanation:
                'dbt tests are written as "find every violating row" queries. Zero offending rows means the assertion passed; any returned row fails (or warns on) the test.',
              tags: ['dbt-tests'],
            },
            {
              kind: 'mcq',
              id: 'p7-m3-l3-q2',
              prompt:
                'Which built-in generic dbt test verifies that every `customer_id` in `fct_orders` exists in `dim_customers`?',
              options: ['`unique`', '`not_null`', '`accepted_values`', '`relationships`'],
              answer: 3,
              explanation:
                'The `relationships` test enforces referential integrity between a foreign key column and a parent model\'s primary key (`to: ref(\'dim_customers\'), field: customer_id`).',
              tags: ['dbt-tests'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Snapshots: Slowly Changing Dimensions (SCD Type 2) in dbt

OLTP tables overwrite values in place. When ShopFlow raises the price of Wireless Earbuds Pro from \`$79.99\` to \`$89.99\` on November 29, \`raw.products\` simply shows \`89.99\`. If Finance asks *"what was the catalog price on November 15?"*, that history is gone — unless you capture it with a **dbt Snapshot**.

A **dbt snapshot** implements **SCD Type 2** automatically by maintaining \`dbt_valid_from\` and \`dbt_valid_to\` columns (\`NULL\` means "currently active"):

\`\`\`yaml
# snapshots/snp_products.yml (modern YAML snapshot syntax in dbt 1.9+)
snapshots:
  - name: snp_products
    relation: source('shopflow_raw', 'products')
    config:
      unique_key: product_id
      strategy: check          # or strategy: timestamp with updated_at column
      check_cols: [category, unit_price]
      target_schema: snapshots
\`\`\`

Two snapshot strategies exist:
- **\`timestamp\`** (preferred whenever the source has a reliable \`updated_at\` column): compares \`src.updated_at > current.dbt_updated_at\`.
- **\`check\`** (used when there is no reliable \`updated_at\`): compares a list of tracked columns (\`check_cols: [category, unit_price]\` or \`all\`) using \`IS DISTINCT FROM\` (NULL-safe!).

On every \`dbt snapshot\` run, dbt executes two atomic steps:
1. **Close changed current rows:** set \`dbt_valid_to = src.updated_at\` on any currently open row (\`dbt_valid_to IS NULL\`) whose tracked columns changed.
2. **Insert new versions + brand-new keys:** insert a new open row (\`dbt_valid_from = src.updated_at\`, \`dbt_valid_to = NULL\`) for every source key that now has **no** open row in the snapshot table — leaving unchanged rows completely untouched!

Implement this exact two-step SQL in PostgreSQL right now so you know every detail of how dbt snapshots work under the hood.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p7-ex-dbt-scd2-snapshot',
            title: 'Implement the PostgreSQL SQL behind a dbt SCD Type 2 snapshot',
            difficulty: 'intermediate',
            tags: ['dbt-snapshots', 'scd2', 'sql-dml'],
            datasets: [],
            setup: md`
CREATE TABLE snp_products (
  product_id     integer NOT NULL,
  name           text NOT NULL,
  category       text,
  unit_price     numeric(10,2) NOT NULL,
  dbt_valid_from timestamptz NOT NULL,
  dbt_valid_to   timestamptz
);

-- Initial snapshot state (all 3 rows currently active: dbt_valid_to IS NULL)
INSERT INTO snp_products VALUES
  (1, 'Wireless Earbuds Pro',       'Electronics',  79.99, '2026-01-01T00:00:00Z', NULL),
  (2, 'Noise-Cancelling Headphones','Electronics', 199.00, '2026-01-10T00:00:00Z', NULL),
  (3, 'Bluetooth Speaker Mini',     'Audio',        34.95, '2026-02-01T00:00:00Z', NULL);

CREATE TABLE src_products (
  product_id integer PRIMARY KEY,
  name       text NOT NULL,
  category   text,
  unit_price numeric(10,2) NOT NULL,
  updated_at timestamptz NOT NULL
);

-- Latest OLTP product catalog:
-- Product 1: price increased 79.99 -> 89.99 -> close old row & open new row!
-- Product 2: completely unchanged -> MUST remain 1 untouched row!
-- Product 3: category reclassified 'Audio' -> 'Electronics' -> close old row & open new row!
-- Product 4: brand-new product -> insert 1 new active row!
INSERT INTO src_products VALUES
  (1, 'Wireless Earbuds Pro',       'Electronics',  89.99, '2026-11-29T00:00:00Z'),
  (2, 'Noise-Cancelling Headphones','Electronics', 199.00, '2026-01-10T00:00:00Z'),
  (3, 'Bluetooth Speaker Mini',     'Electronics',  34.95, '2026-11-29T00:00:00Z'),
  (4, 'USB-C Charger 65W',          'Electronics',  39.90, '2026-11-29T00:00:00Z');
`,
            prompt: md`
Write the transactional 2-step SQL that \`dbt snapshot\` (with \`strategy: check\`, \`check_cols: [category, unit_price]\`) executes against \`snp_products\` from \`src_products\`:

1. **Step 1 (Close changed active rows):** \`UPDATE snp_products AS snp SET dbt_valid_to = src.updated_at FROM src_products AS src WHERE snp.product_id = src.product_id AND snp.dbt_valid_to IS NULL AND (snp.category IS DISTINCT FROM src.category OR snp.unit_price IS DISTINCT FROM src.unit_price);\`.
2. **Step 2 (Open new versions & brand-new keys):** \`INSERT INTO snp_products (product_id, name, category, unit_price, dbt_valid_from, dbt_valid_to)\` selecting from \`src_products AS src\` where \`NOT EXISTS (SELECT 1 FROM snp_products AS snp WHERE snp.product_id = src.product_id AND snp.dbt_valid_to IS NULL)\`, setting \`dbt_valid_from = src.updated_at\` and \`dbt_valid_to = NULL\`.
3. End with \`SELECT product_id, category, unit_price, dbt_valid_from, dbt_valid_to FROM snp_products ORDER BY product_id, dbt_valid_from;\`.
`,
            starter: md`
BEGIN;

-- Step 1: Close currently active snapshot rows whose category or unit_price changed

-- Step 2: Insert new active rows for changed products AND brand-new products

COMMIT;

SELECT product_id, category, unit_price, dbt_valid_from, dbt_valid_to
FROM snp_products
ORDER BY product_id, dbt_valid_from;
`,
            solution: md`
BEGIN;

UPDATE snp_products AS snp
SET dbt_valid_to = src.updated_at
FROM src_products AS src
WHERE snp.product_id = src.product_id
  AND snp.dbt_valid_to IS NULL
  AND (
    snp.category IS DISTINCT FROM src.category
    OR snp.unit_price IS DISTINCT FROM src.unit_price
  );

INSERT INTO snp_products (product_id, name, category, unit_price, dbt_valid_from, dbt_valid_to)
SELECT
  src.product_id,
  src.name,
  src.category,
  src.unit_price,
  src.updated_at AS dbt_valid_from,
  NULL::timestamptz AS dbt_valid_to
FROM src_products AS src
WHERE NOT EXISTS (
  SELECT 1
  FROM snp_products AS snp
  WHERE snp.product_id = src.product_id
    AND snp.dbt_valid_to IS NULL
);

COMMIT;

SELECT product_id, category, unit_price, dbt_valid_from, dbt_valid_to
FROM snp_products
ORDER BY product_id, dbt_valid_from;
`,
            checks: [
              {
                type: 'assert',
                name: 'Every product has exactly ONE active row (dbt_valid_to IS NULL)',
                weight: 2,
                query: `SELECT NOT EXISTS (
  SELECT product_id FROM snp_products WHERE dbt_valid_to IS NULL GROUP BY product_id HAVING count(*) <> 1
) AND (SELECT count(*) FROM snp_products WHERE dbt_valid_to IS NULL) = 4;`,
              },
              {
                type: 'assert',
                name: 'Unchanged Product 2 was not duplicated (still 1 row total)',
                weight: 1,
                query: `SELECT count(*) = 1 FROM snp_products WHERE product_id = 2;`,
              },
              {
                type: 'resultMatches',
                name: 'Full SCD Type 2 history across all 4 products matches expected',
                ordered: true,
                weight: 3,
                expected: md`
SELECT product_id, category, unit_price, dbt_valid_from, dbt_valid_to FROM (VALUES
  (1, 'Electronics'::text,  79.99::numeric(10,2), TIMESTAMPTZ '2026-01-01T00:00:00Z', TIMESTAMPTZ '2026-11-29T00:00:00Z'),
  (1, 'Electronics'::text,  89.99::numeric(10,2), TIMESTAMPTZ '2026-11-29T00:00:00Z', NULL::timestamptz),
  (2, 'Electronics'::text, 199.00::numeric(10,2), TIMESTAMPTZ '2026-01-10T00:00:00Z', NULL::timestamptz),
  (3, 'Audio'::text,        34.95::numeric(10,2), TIMESTAMPTZ '2026-02-01T00:00:00Z', TIMESTAMPTZ '2026-11-29T00:00:00Z'),
  (3, 'Electronics'::text,  34.95::numeric(10,2), TIMESTAMPTZ '2026-11-29T00:00:00Z', NULL::timestamptz),
  (4, 'Electronics'::text,  39.90::numeric(10,2), TIMESTAMPTZ '2026-11-29T00:00:00Z', NULL::timestamptz)
) AS t(product_id, category, unit_price, dbt_valid_from, dbt_valid_to)
ORDER BY product_id, dbt_valid_from;
`,
              },
            ],
            hints: [
              'Always compare nullable columns with `IS DISTINCT FROM` instead of `<>`, because `NULL <> \'Electronics\'` evaluates to `UNKNOWN` (false) in SQL!',
              'In Step 1, filter `AND snp.dbt_valid_to IS NULL` so you only close the currently active version, never historical already-closed rows.',
              'In Step 2, `WHERE NOT EXISTS (SELECT 1 FROM snp_products snp WHERE snp.product_id = src.product_id AND snp.dbt_valid_to IS NULL)` cleanly catches both newly-closed changed products (1 & 3) and brand-new products (4), while skipping unchanged Product 2.',
              'Wrap Step 1 and Step 2 inside `BEGIN; ... COMMIT;` so readers never see a product with zero active versions.',
            ],
            solutionExplanation: md`
Look how clean that 2-step SCD Type 2 pattern is:

- Using \`IS DISTINCT FROM\` handles \`NULL\` categories safely (remember \`Gift Card 50\` has a \`NULL\` category in the \`ecommerce\` dataset!).
- Because Step 1 closes the old active rows for products 1 and 3, Step 2's \`NOT EXISTS (... dbt_valid_to IS NULL)\` automatically inserts both the new versions for 1 & 3 *and* the initial row for brand-new product 4 — while unchanged product 2 still has an open row and is skipped completely.
- Downstream queries reconstruct the exact catalog as of any historical timestamp \`T\` with \`WHERE T >= dbt_valid_from AND (T < dbt_valid_to OR dbt_valid_to IS NULL)\`.
`,
          },
        },
        {
          type: 'text',
          md: md`
## Seeds, Documentation, Lineage, and \`dbt build\`

Three final dbt primitives round out a real analytics engineering workflow:

- **Seeds (\`seeds/*.csv\`)**: Small, static reference CSVs committed to git (e.g., \`country_iso_codes.csv\`, \`channel_marketing_budget.csv\`) loaded into the warehouse by \`dbt seed\` and referenced via \`{{ ref('country_iso_codes') }}\`. Never commit raw production exports or megabyte-scale datasets as seeds — keep seeds under a few thousand rows.
- **Documentation & Lineage (\`dbt docs generate && dbt docs serve\`)**: dbt combines your YAML \`description\` fields, test definitions, column types queried from the database, and \`ref()\`/\`source()\` DAG edges into a static interactive website with a searchable **column/table lineage graph**.
- **\`dbt build\` over \`dbt run\` + \`dbt test\`**: In older tutorials you see \`dbt run\` followed by \`dbt test\`. Today, prefer **\`dbt build\`**: it executes seeds, models, snapshots, and tests **interleaved in DAG order**. If \`stg_orders\` fails its \`unique\` primary-key test, \`dbt build\` **skips** building downstream \`fct_orders\` immediately — halting corrupt data before it ever reaches a dashboard!

\`\`\`bash
# Production and CI command of choice:
dbt build --select +fct_orders        # build & test fct_orders and every upstream ancestor
dbt build --select state:modified+    # Slim CI: only build & test models touched in this PR + downstream!
\`\`\`

## How data teams use this at work

At ShopFlow, Airflow triggers \`dbt build\` inside a versioned Docker container (Module 1) right after ingestion emits its Bronze \`Asset\` (Module 2). On every Pull Request, GitHub Actions (Module 5) runs **Slim CI** (\`dbt build --select state:modified+ --defer --state prod_manifest/\`), building only changed models and their downstream descendants into a temporary PR schema in seconds, running every generic, singular, and unit test, and dropping the PR schema on merge.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m3-l3-q3',
              prompt:
                'Why is `dbt build` safer in production than running `dbt run` followed by `dbt test`?',
              options: [
                '`dbt build` skips all tests to run faster',
                '`dbt build` runs models and tests interleaved in DAG order, so a failing test on `stg_orders` immediately blocks downstream `fct_orders` from building with corrupt data',
                '`dbt build` deletes old git commits automatically',
                '`dbt build` only works with DuckDB',
              ],
              answer: 1,
              explanation:
                'When `dbt run` finishes before `dbt test` starts, broken staging rows already flowed into production marts. `dbt build` tests each node right after building it and halts downstream nodes on failure.',
              tags: ['dbt-build', 'dbt-tests'],
            },
            {
              kind: 'mcq',
              id: 'p7-m3-l3-q4',
              prompt: 'Which file is an appropriate use of a dbt `seed`?',
              options: [
                'A 500 MB daily export of raw clickstream events',
                'A 250-row static lookup CSV mapping 2-letter ISO country codes to sales regions',
                'A `.env` file containing database passwords',
                'A Parquet archive of last year\'s Stripe invoices',
              ],
              answer: 1,
              explanation:
                'Seeds are meant for small, static, version-controlled lookup tables (country codes, holiday calendars, tax tiers) — never large transactional dumps or secrets.',
              tags: ['dbt-seeds'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Using `<>` instead of `IS DISTINCT FROM` in SCD Type 2 comparison logic, missing changes from or to `NULL`.',
        'Running `dbt run` then `dbt test` in production instead of `dbt build`, letting broken staging tables poison downstream marts before tests notice.',
        'Committing large transactional CSVs into `seeds/`, bloating git history and making `dbt seed` crawl.',
        'Skipping `LEFT JOIN` + `COALESCE` in reconciliation singular tests, so missing rows silently vanish instead of failing the test.',
      ],
      troubleshooting: [
        {
          problem: 'A dbt snapshot creates duplicate current rows or errors with duplicate keys.',
          fix: 'Ensure `unique_key` is genuinely unique in the source relation before snapshotting (deduplicate in a staging view first if needed).',
        },
        {
          problem: '`dbt docs serve` fails in CI or headless environments.',
          fix: '`dbt docs serve` starts an interactive local web server. In CI, run only `dbt docs generate` and publish `target/index.html`, `manifest.json`, and `catalog.json` as static artifacts.',
        },
      ],
      references: [
        { title: 'dbt Documentation — Add Data Tests to Your DAG', url: 'https://docs.getdbt.com/docs/build/data-tests', publisher: 'dbt Labs' },
        { title: 'dbt Documentation — Add Snapshots to Your DAG', url: 'https://docs.getdbt.com/docs/build/snapshots', publisher: 'dbt Labs' },
        { title: 'dbt Documentation — About dbt build', url: 'https://docs.getdbt.com/reference/commands/build', publisher: 'dbt Labs' },
        { title: 'dbt Documentation — Seeds and Documentation', url: 'https://docs.getdbt.com/docs/build/seeds', publisher: 'dbt Labs' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p7-m3-quiz-q1',
      prompt: 'Which step of the data pipeline does dbt own in a Modern ELT stack?',
      options: [
        'Extracting REST APIs and loading raw files into object storage',
        'Transforming raw data already inside the warehouse/DuckDB using modular SQL, tests, snapshots, and lineage',
        'Replacing Airflow as a general-purpose container orchestrator',
        'Serving sub-millisecond Kafka consumer groups',
      ],
      answer: 1,
      explanation:
        'dbt owns the T (Transform) in ELT: modular SQL models, testing, SCD2 snapshots, and documentation inside your SQL engine.',
      tags: ['dbt-fundamentals'],
    },
    {
      kind: 'mcq',
      id: 'p7-m3-quiz-q2',
      prompt: 'What is the recommended default materialization for `models/staging/` (`stg_*`) models?',
      options: ['`table`', '`view`', '`incremental`', '`seed`'],
      answer: 1,
      explanation:
        'Staging models do lightweight 1:1 renaming, casting, and cleaning, so materializing them as `view` costs zero storage and always reflects the latest raw rows.',
      tags: ['dbt-materializations', 'dbt-project-structure'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m3-quiz-q3',
      prompt: 'Calling `{{ ref(\'stg_orders\') }}` inside `fct_orders.sql` automatically tells dbt to build `stg_orders` before `fct_orders`.',
      answer: true,
      explanation:
        'dbt parses all `ref()` calls to construct the dependency DAG and executes models in topological order.',
      tags: ['dbt-ref-source'],
    },
    {
      kind: 'fill',
      id: 'p7-m3-quiz-q4',
      prompt: md`Inside an incremental dbt model, the Jinja block \`{% if ___() %}\` wraps the filter clause that restricts later runs to only new or recently updated rows.`,
      answers: [['is_incremental']],
      explanation:
        '`is_incremental()` returns `True` only when the target table already exists, the model is configured as incremental, and `--full-refresh` was not passed.',
      tags: ['dbt-incremental'],
    },
    {
      kind: 'mcq',
      id: 'p7-m3-quiz-q5',
      prompt: 'What happens if you add a 2-day lookback window to an incremental model (`updated_at >= MAX - 2 days`) but forget to set `unique_key`?',
      options: [
        'dbt automatically deduplicates rows by primary key',
        'dbt defaults to append mode and inserts duplicate copies of the last 2 days on every single run',
        'PostgreSQL rejects the query with a syntax error',
        'The lookback window is automatically disabled',
      ],
      answer: 1,
      explanation:
        'Without `unique_key`, dbt uses append mode. Re-scanning the last 2 days without a `MERGE` or `delete+insert` key duplicates every re-scanned row.',
      tags: ['dbt-incremental'],
    },
    {
      kind: 'mcq',
      id: 'p7-m3-quiz-q6',
      prompt: 'Which four generic data tests ship out-of-the-box with `dbt-core`?',
      options: [
        '`unique`, `not_null`, `accepted_values`, `relationships`',
        '`min`, `max`, `median`, `stddev`',
        '`regex`, `json_schema`, `freshness`, `anomaly`',
        '`primary_key`, `foreign_key`, `index`, `vacuum`',
      ],
      answer: 0,
      explanation:
        'The four built-in generic tests in `dbt-core` are `unique`, `not_null`, `accepted_values`, and `relationships`.',
      tags: ['dbt-tests'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m3-quiz-q7',
      prompt: 'A dbt singular test passes if its SQL query returns at least 1 row confirming data exists.',
      answer: false,
      explanation:
        'dbt singular tests assert the *absence* of bad rows: 0 rows returned = PASS, 1 or more rows returned = FAIL.',
      tags: ['dbt-tests'],
    },
    {
      kind: 'mcq',
      id: 'p7-m3-quiz-q8',
      prompt: 'In a dbt SCD Type 2 snapshot table, how do you identify the currently active version of each record?',
      options: [
        '`WHERE dbt_valid_to = CURRENT_DATE`',
        '`WHERE dbt_valid_to IS NULL`',
        '`WHERE dbt_valid_from IS NULL`',
        '`WHERE is_deleted = true`',
      ],
      answer: 1,
      explanation:
        'dbt sets `dbt_valid_to = NULL` on every active snapshot row and populates `dbt_valid_to` with the change timestamp once a newer version supersedes it.',
      tags: ['dbt-snapshots', 'scd2'],
    },
    {
      kind: 'mcq',
      id: 'p7-m3-quiz-q9',
      prompt: 'Which local dbt adapter requires ZERO running database server and uses under 300 MB RAM on an 8 GB Linux laptop?',
      options: ['`dbt-snowflake`', '`dbt-duckdb`', '`dbt-redshift`', '`dbt-spark` with YARN'],
      answer: 1,
      explanation:
        '`dbt-duckdb` embeds DuckDB directly inside the Python process using a single local file — zero server daemon, tiny RAM footprint, and zero cloud cost.',
      tags: ['dbt-setup'],
    },
    {
      kind: 'fill',
      id: 'p7-m3-quiz-q10',
      prompt: md`Running \`dbt ___ --select state:modified+\` in CI executes seeds, models, snapshots, and tests in DAG order only for changed models and their downstream descendants.`,
      answers: [['build']],
      explanation:
        '`dbt build` combines run, test, seed, and snapshot in DAG order, failing fast before bad staging data reaches marts.',
      tags: ['dbt-build'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m3-quiz-q11',
      prompt: 'An ephemeral dbt model creates a physical temporary table in PostgreSQL that BI tools like Metabase can query directly.',
      answer: false,
      explanation:
        'Ephemeral models create no database object at all — they are compiled inline as CTEs inside models that `ref()` them, so external BI tools cannot query them directly.',
      tags: ['dbt-materializations'],
    },
  ],
  assignment: {
    title: 'Build a local ShopFlow dbt project with DuckDB or PostgreSQL',
    md: md`
Create a standalone, zero-cost dbt project on your laptop (connects cleanly with the \`transformation-pipeline\` and \`airflow-etl\` patterns).

**Setup (macOS Apple Silicon & 8 GB Linux laptop)**
- Install in a \`uv\` venv: \`uv pip install dbt-core dbt-duckdb\` (or \`dbt-postgres\` against Module 1's Postgres container).
- Resources: ~200 MB RAM for DuckDB (~600 MB with Postgres container). Cost: zero.

**Tasks**
1. Initialize \`shopflow_dbt\` with \`models/staging/\` (materialized as \`view\`), \`models/intermediate/\` (\`ephemeral\`), and \`models/marts/\` (\`table\` / \`incremental\`).
2. Declare raw sources (\`orders\`, \`order_items\`, \`payments\`, \`products\`) in \`models/staging/_sources.yml\` and add a small lookup seed \`seeds/channel_metadata.csv\`.
3. Build \`stg_orders\`, \`stg_order_items\`, \`stg_payments\`, and an incremental \`fct_orders_inc\` model using \`unique_key='order_id'\`, \`incremental_strategy='merge'\`, and a 2-day lookback window inside \`is_incremental()\`.
4. Add generic \`data_tests\` (\`unique\`, \`not_null\`, \`accepted_values\`, \`relationships\`) plus the singular payment-reconciliation test from Lesson 3, and add a product-price SCD Type 2 snapshot under \`snapshots/\`.
5. Run \`dbt build\`, modify one product price in the raw table, run \`dbt snapshot\` again to verify a second SCD2 row opens, and run \`dbt docs generate\` to inspect the lineage graph.

**Teardown:** Delete local \`.duckdb\` file (or \`docker compose down -v\` if using Postgres).
`,
  },
};
