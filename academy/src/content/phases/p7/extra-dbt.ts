import type { LessonBlock, Reference } from '../../types';
import { md } from './md';

/* ---------- dbt L2: materializations & incremental (deepening) ---------- */
export const dbtL2Blocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## Choosing an incremental strategy (the part that bites in production)

A plain \`incremental\` model answers one question — *"which rows do I process this run?"* — with \`is_incremental()\`. A second, separate question is *"how do the new rows get into the existing table?"*. That is the **incremental strategy**, set with \`incremental_strategy\`. The available strategies depend on the adapter (the plugin that talks to your database); on PostgreSQL the built-ins are \`append\`, \`delete+insert\` and \`merge\` (the last one since PostgreSQL 15 and dbt-postgres 1.5+), and DuckDB adds \`delete+insert\`/\`append\` too. Warehouses like BigQuery add \`insert_overwrite\`, Snowflake adds \`microbatch\` support through the generic framework.

| Strategy | What it does | Needs \`unique_key\`? | Good for | Watch out |
|---|---|---|---|---|
| \`append\` | \`INSERT\` new rows only | no | immutable event logs (page views) | re-runs or late rows create **duplicates** |
| \`delete+insert\` | deletes rows whose key appears in the batch, then inserts the batch | yes | most fact tables, widely portable | two statements; large deletes are slow on huge tables |
| \`merge\` | one \`MERGE\` statement: update matches, insert the rest | yes | tables where rows change after first load (order status) | needs adapter support; can scan the whole target |
| \`insert_overwrite\` | replaces whole partitions | no (partition list) | date-partitioned warehouse tables | wrong partition list = silent data loss |
| \`microbatch\` (dbt 1.9+) | splits the run into time slices (\`batch_size: day\`) and processes each independently | no (needs \`event_time\`) | big time-series backfills | the model SQL must not hand-filter dates |

**Why does \`unique_key\` matter so much?** Imagine the Kestrel Goods orders table. An order is created as \`placed\` on Monday and flips to \`shipped\` on Tuesday. If you use \`append\`, the table now has *two* rows for the same \`order_id\` and revenue reports double-count it. With \`unique_key='order_id'\` and \`merge\`, Tuesday's row replaces Monday's. If your key is wrong (say, you used \`customer_id\`), dbt will happily delete or overwrite the wrong rows — the key is a promise that *one key = one row forever*.

### What dbt actually runs

With \`incremental_strategy='merge'\` on PostgreSQL (15+), dbt compiles your model into a temporary relation and then generates roughly:

\`\`\`sql
-- 1. materialise the new batch
create temporary table fct_orders__dbt_tmp as (
  select order_id, customer_id, status, amount, updated_at
  from stg_orders
  where updated_at > (select coalesce(max(updated_at), '1900-01-01') from fct_orders)
);

-- 2. upsert it
merge into fct_orders as t
using fct_orders__dbt_tmp as s
  on t.order_id = s.order_id
when matched then update set
  customer_id = s.customer_id, status = s.status, amount = s.amount, updated_at = s.updated_at
when not matched then insert (order_id, customer_id, status, amount, updated_at)
  values (s.order_id, s.customer_id, s.status, s.amount, s.updated_at);
\`\`\`

Reading the compiled SQL in \`target/run/\` is the single best debugging habit for incremental models: you see exactly which rows were selected and how they were applied.

\`\`\`mermaid
flowchart TD
    A[New run starts] --> B{Table exists and<br/>not --full-refresh?}
    B -- no --> C[Build full table from scratch]
    B -- yes --> D[Select only new/changed rows<br/>via is_incremental filter + lookback]
    D --> E{Rows can change<br/>after first load?}
    E -- no, append-only events --> F[append]
    E -- yes --> G{Adapter supports merge?}
    G -- yes --> H[merge + unique_key]
    G -- no --> I[delete+insert + unique_key]
\`\`\`
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p7-m3-l2-x-strategy',
        prompt: 'An \`orders\` table receives rows whose \`status\` changes from \`placed\` to \`shipped\` days later. Which incremental setup is correct?',
        options: [
          '\`append\` with no unique key — the new row is simply added',
          '\`merge\` (or \`delete+insert\`) with \`unique_key=\'order_id\'\`',
          '\`ephemeral\` materialization',
          '\`view\` so the history is always recomputed',
        ],
        answer: 1,
        explanation: '\`append\` would keep both the old and new version of the order, double counting it. A key-based strategy replaces the old row. A view could work but is not incremental, and ephemeral models are never stored.',
        tags: ['dbt-incremental'],
      },
      {
        kind: 'truefalse',
        id: 'p7-m3-l2-x-fullrefresh',
        prompt: 'After you change the logic of an incremental model (e.g. a new column calculation), \`dbt run\` alone rewrites all historical rows with the new logic.',
        answer: false,
        explanation: 'Incremental runs only touch the new batch, so history keeps the old logic. You must run \`dbt run --full-refresh -s model\` (or backfill) deliberately.',
        tags: ['dbt-incremental'],
      },
    ],
  },
  {
    type: 'text',
    md: md`
## Late data, lookback windows and schema drift

**Late-arriving data** is the rule, not the exception: a mobile app buffers events offline and uploads them a day later. If your filter is \`event_time > max(event_time)\`, those rows are silently skipped forever. Two defences:

1. A **lookback window**: reprocess the last N days every run (\`where event_time > (select max(event_time) - interval '3 days' from {{ this }})\`) and rely on a key-based strategy to deduplicate. The cost is a little extra compute; the benefit is correctness. Choose N from the 99th percentile of observed lateness, not from hope.
2. A **periodic full refresh** (weekly, off-peak) as a safety net that heals anything the window missed.

**Schema drift.** When the upstream source adds a column, an incremental model's target table does not have it. \`on_schema_change\` controls the reaction: \`ignore\` (default — new column silently missing), \`fail\` (stop loudly), \`append_new_columns\` (add the column, old rows get NULL) or \`sync_all_columns\` (also drop removed ones — dangerous). For finance-grade tables prefer \`fail\`: a human decides.

\`\`\`yaml
models:
  - name: fct_orders
    config:
      materialized: incremental
      incremental_strategy: merge
      unique_key: order_id
      on_schema_change: fail
\`\`\`

**Microbatch (dbt 1.9+)** deserves its own mention because it changes the mental model: you declare \`event_time\`, \`batch_size\` and \`begin\`, write a model with **no** \`is_incremental()\` block, and dbt injects the time filter per batch. Each batch is idempotent and can be retried or backfilled alone (\`dbt run --event-time-start 2026-01-01 --event-time-end 2026-02-01\`). Use it when you have a large, time-series, append-mostly fact table; skip it for small tables where a plain \`table\` rebuild takes seconds.

### How a data team uses this

At a marketplace company the \`fct_events\` model had 4 billion rows and a 90-minute full rebuild. Moving to a \`delete+insert\` incremental with a 2-day lookback cut the nightly run to 4 minutes and the warehouse bill by roughly 80%; a Sunday \`--full-refresh\` guards against drift. The cautionary tale on the same team: someone changed a currency-conversion expression and forgot the refresh, so 2025 rows kept the old rate for months — which is why changes to incremental logic go through a PR checklist item "backfill needed?".
`,
  },
  {
    type: 'callout',
    tone: 'mistake',
    title: 'Hand-written date filters inside a microbatch model',
    md: md`With \`microbatch\`, dbt already filters each batch by \`event_time\`. If you also write \`where order_date >= current_date - 3\` yourself, batches outside that range come back empty and your backfill "succeeds" with no data. Remove manual time filters from microbatch models.`,
  },
];

export const dbtL2Mistakes = [
  'Using `append` for data whose rows can be updated, then wondering why totals double.',
  'Choosing a `unique_key` that is not truly unique, which makes `merge` fail or `delete+insert` remove good rows.',
  'Changing incremental logic without a full refresh/backfill so history and new rows disagree.',
];

/* ---------- dbt L3: packages, contracts, versions, slim CI, dbt v2 ---------- */
export const dbtL3Blocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## Beyond tests: packages, model contracts and slim CI

Tests catch *bad data*. Three more features catch *bad changes* and *wasted effort*.

### Packages: reuse instead of rewriting

dbt packages are other dbt projects you install. You list them in \`packages.yml\` and run \`dbt deps\`:

\`\`\`yaml
# packages.yml
packages:
  - package: dbt-labs/dbt_utils
    version: [">=1.3.0", "<2.0.0"]
\`\`\`

\`dbt_utils\` gives you generic tests such as \`dbt_utils.unique_combination_of_columns\` (a composite key) and \`dbt_utils.expression_is_true\`, plus macros like \`generate_surrogate_key\`. The version range matters: an unpinned package is a supply-chain risk and a source of "it worked yesterday" CI failures.

### Model contracts: make the shape of a mart a promise

A **contract** (\`contract: {enforced: true}\`) makes dbt compare the model's output with the columns and data types you declared *before* building it. If \`fct_orders.amount\` silently turns from \`numeric(12,2)\` into \`text\`, the build fails instead of breaking every dashboard downstream.

\`\`\`yaml
models:
  - name: fct_orders
    config:
      contract: {enforced: true}
    columns:
      - name: order_id
        data_type: bigint
        constraints: [{type: not_null}, {type: primary_key}]
      - name: amount
        data_type: numeric(12,2)
\`\`\`

Contracts also let you **version** a model (\`versions:\` with \`v1\`, \`v2\` and a \`deprecation_date\`) so consumers can migrate on their schedule — the dbt equivalent of an API version. Note the honest limit: on PostgreSQL only \`not_null\` and \`check\`-style constraints are enforced by the database; other constraint types are recorded but not enforced, and dbt tells you so in the logs.

### Slim CI: only build what changed

A project with 400 models cannot rebuild everything on every pull request. dbt compares your branch with a saved **manifest** (\`manifest.json\`, the compiled description of the project from the last production run) and selects only modified models plus their children:

\`\`\`bash
dbt build --select state:modified+ --defer --state ./prod-artifacts
\`\`\`

\`state:modified+\` means "changed models and everything downstream"; \`--defer\` means "for unchanged upstream models, read the production tables instead of rebuilding them". The result is a PR check that takes a minute instead of an hour, in a throwaway schema. Remember \`dbt build\` runs models, tests, snapshots and seeds **in DAG order and stops a branch when an upstream test fails** — that is the "circuit breaker" behaviour you want.

\`\`\`mermaid
flowchart LR
    PR[Pull request] --> M[Download prod manifest]
    M --> S["dbt build --select state:modified+ --defer"]
    S -->|tests pass| OK[Merge allowed]
    S -->|test or contract fails| X[Block merge]
\`\`\`
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p7-m3-l3-x-contract',
        prompt: 'What does \`contract: {enforced: true}\` do for a model?',
        options: [
          'It encrypts the model\'s table',
          'It checks the built columns and data types against the declared ones and fails the build on mismatch',
          'It makes the model incremental',
          'It stops other teams from reading the model',
        ],
        answer: 1,
        explanation: 'A contract validates the output shape (names and types) up front, so schema changes become explicit, reviewed events rather than surprises downstream.',
        tags: ['dbt-contracts'],
      },
      {
        kind: 'fill',
        id: 'p7-m3-l3-x-slim',
        prompt: 'In slim CI, the selector \`state:modified___\` builds changed models **and everything downstream** of them.',
        answers: [['+']],
        explanation: 'The trailing plus adds descendants. A leading plus (\`+state:modified\`) would add ancestors instead.',
        tags: ['dbt-ci'],
      },
    ],
  },
  {
    type: 'callout',
    tone: 'info',
    title: 'dbt v1 vs dbt v2 (status as of December 2026)',
    md: md`dbt now has two generations. **dbt v2** is a Rust rewrite with a built-in SQL parser, editor support and column-level lineage; it went generally available on 14 September 2026 and is what dbt's docs install by default (an Apache-2.0 build called *dbt OSS* exists for teams that need a fully open-source runtime). **dbt v1** is the original Python \`dbt-core\`: 1.12 (July 2026) is in active support until July 2027 and 1.11 is in critical-fixes-only support until 18 December 2026. This course's labs use \`dbt-core\` 1.x with \`dbt-duckdb\` or \`dbt-postgres\` because it installs with one \`uv pip install\`; refs, tests, contracts, incremental models and state selection work the same way in v2, so what you learn here carries over. Before you start a new project, read the version page below and the adapter page for your warehouse.`,
  },
];

export const dbtL3Refs: Reference[] = [
  { title: 'dbt packages', url: 'https://docs.getdbt.com/docs/build/packages', publisher: 'dbt Labs' },
  { title: 'State-aware selection (state:modified, defer)', url: 'https://docs.getdbt.com/reference/node-selection/state-selection', publisher: 'dbt Labs' },
  { title: 'About dbt versions (v1 and v2 support dates)', url: 'https://docs.getdbt.com/docs/dbt-versions/core', publisher: 'dbt Labs' },
  { title: 'What is dbt? (v2 engine and versions)', url: 'https://docs.getdbt.com/docs/fusion/about-fusion', publisher: 'dbt Labs' },
];
