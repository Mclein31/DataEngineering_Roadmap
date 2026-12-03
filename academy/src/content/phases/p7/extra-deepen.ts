import type { LessonBlock, Question, Reference } from '../../types';
import { md } from './md';

/**
 * Phase 7 depth additions (2026-12-03 audit follow-up).
 * Each export is a list of blocks inserted into an existing lesson by `augment.ts`.
 * Facts were checked against the vendors' docs on 2026-12-03 (Airflow 3.4 docs, dbt docs, OpenLineage 1.55 docs,
 * Terraform 1.17 docs, OpenTofu migration guide).
 */

/* ------------------------------------------------------------------ */
/* p7-m2-l2: timetables with intervals, time zones, DST                 */
/* ------------------------------------------------------------------ */

export const schedL2Blocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## A trigger timetable with an \`interval=\`, and the time-zone trap

Suppose Finance wants "the 24 hours ending at 02:00" and is happy to start at 02:00. You do not need the data-interval timetable: a **trigger timetable can carry a fixed window** with \`interval=\`.

\`\`\`python
from datetime import timedelta
from airflow.sdk import dag
from airflow.timetables.trigger import CronTriggerTimetable

@dag(schedule=CronTriggerTimetable("0 2 * * *", timezone="UTC", interval=timedelta(days=1)))
def finance_rolling_day(): ...
\`\`\`

For the run triggered at \`2026-12-01 02:00 UTC\` the data interval is \`[2026-11-30 02:00, 2026-12-01 02:00)\`, and \`logical_date = trigger time - interval = 2026-11-30 02:00\` (the Airflow docs state this rule). Note what you bought and what you did not: a **rolling 24-hour window**, *not* the calendar day 2026-11-30. If the business question is "orders **for the calendar day**", use \`CronDataIntervalTimetable\`, and deal with late events by **re-processing the last N days idempotently on every run** (Lesson 3) rather than by shifting the schedule and hoping.

### Time zones and daylight saving

Airflow's guidance (Time Zones page): store and schedule in **UTC**, and keep \`[core] default_timezone = utc\`. The reason is DST: "if you're working in local time, you're likely to encounter errors twice a year". Two documented behaviours matter:

- A **time-zone-aware** DAG with a cron schedule **respects DST**: the docs' example is a US/Eastern DAG with \`0 0 * * *\`, which runs at **04:00 UTC during daylight saving time and at 05:00 UTC otherwise**. Timedelta schedules respect DST only for the start date and do not adjust afterwards.
- A local-time day is therefore **23 or 25 hours long** twice a year. If your SQL uses \`data_interval_start\`/\`data_interval_end\` the filter is right automatically. If someone hard-codes \`data_interval_start + interval '24 hours'\`, that day silently drops or double-counts an hour, and no test fails.

A failure you can predict: a team in Berlin schedules \`0 2 * * *\` in local time while its upstream export runs on a UTC clock. On the night the clocks jump from 02:00 to 03:00 there is no 02:30 at all, and the load and the export drift an hour apart relative to the other 364 nights. Nothing errors; one day a year the numbers are quietly short or doubled. Prefer UTC for the scheduler, convert for display, and **open the first run after every DST change** in the UI to check its interval.

> **Rule:** author in UTC. If the business really needs local midnight (a store's trading day), use a time-zone-aware timetable *and* a data-interval window, and add a test that renders the interval for both DST transition dates.
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p7-m2-l2-q5',
        prompt: 'A DAG uses `CronTriggerTimetable("0 2 * * *", timezone="UTC", interval=timedelta(days=1))`. For the run triggered at 2026-12-01 02:00 UTC, what is its `logical_date`?',
        options: [
          '2026-12-01 02:00 UTC (the trigger time)',
          '2026-11-30 02:00 UTC (trigger time minus the interval)',
          '2026-11-30 00:00 UTC (start of the previous calendar day)',
          '2026-12-02 02:00 UTC (the next trigger)',
        ],
        answer: 1,
        explanation:
          'With a non-zero `interval=` on a trigger timetable the run starts at the trigger time, the data interval ends at the trigger time, and the logical date is the interval start: trigger time minus the interval. It is a rolling window, not a calendar day.',
        tags: ['airflow-timetables', 'airflow-scheduling'],
      },
      {
        kind: 'truefalse',
        id: 'p7-m2-l2-q6',
        prompt: 'A time-zone-aware DAG on `US/Eastern` with schedule `0 0 * * *` runs at the same UTC hour all year.',
        answer: false,
        explanation:
          'Time-zone-aware cron schedules respect daylight saving time: the run happens at midnight local time, which is 04:00 UTC during DST and 05:00 UTC otherwise. That is also why a local-time "day" has 23 or 25 hours twice a year.',
        tags: ['airflow-scheduling', 'time-zones'],
      },
    ],
  },
];

export const schedL2Mistakes: string[] = [
  'Hard-coding a 24-hour window (`data_interval_start + 24h`) instead of using `data_interval_end`, which breaks on the two DST days of a local-time schedule.',
  'Reading `schedule="@daily"` as "the run for yesterday": in Airflow 3 the default timetable is `CronTriggerTimetable`, whose logical date is the trigger time. Pick `CronDataIntervalTimetable` when you need the closed window.',
];

export const schedL2Refs: Reference[] = [
  { title: 'Apache Airflow: Cron & Time Intervals', url: 'https://airflow.apache.org/docs/apache-airflow/stable/authoring-and-scheduling/cron.html', publisher: 'Apache Software Foundation' },
  { title: 'Apache Airflow: Time Zones', url: 'https://airflow.apache.org/docs/apache-airflow/stable/authoring-and-scheduling/timezone.html', publisher: 'Apache Software Foundation' },
  { title: 'Apache Airflow: Dag Runs (data interval)', url: 'https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/dag-run.html', publisher: 'Apache Software Foundation' },
];

/* ------------------------------------------------------------------ */
/* p7-m3-l1: debugging a dbt build                                      */
/* ------------------------------------------------------------------ */

export const dbtL1Blocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## When a model fails: read what dbt actually ran

dbt is a compiler plus an executor, so every failure belongs to one of two places, and the first debugging question is **which one**:

| Error type | Where it happens | What to inspect |
|---|---|---|
| **Compilation Error** | Jinja or graph resolution, before any SQL is sent | the model file, the \`ref()\`/\`source()\` names, macro arguments |
| **Database Error** | the warehouse rejected the compiled SQL | the **compiled** SQL in \`target/compiled/\` and the SQL that was run in \`target/run/\` |

A typical compilation error is a typo in a dependency: \`{{ ref('stg_order') }}\` when the model is \`stg_orders\`. dbt stops with a message that the model "depends on a node named 'stg_order' which was not found" (wording varies by version) and nothing is sent to the database, so do not go looking in the warehouse logs.

### The five-command loop

\`\`\`bash
dbt compile --select stg_orders          # compile and print the SQL; also written under target/
dbt compile --inline "select * from {{ ref('stg_orders') }} limit 5"   # test a snippet, not a file
dbt show --select stg_orders             # compile AND run the model's query, show the first 5 rows
dbt ls --select "stg_orders+"            # list the model and its children, no queries run
dbt build --select "+fct_orders"         # fct_orders plus all its parents, models and tests in DAG order
\`\`\`

\`dbt show\` compiles and runs the query **from source**; it does not read the table you materialised earlier, so it shows what the code would produce *now*. That is exactly what you want when asking "did my change fix it?". \`dbt ls\` reads your profile to resolve target-specific logic but does not run queries, which makes it a safe way to confirm that a selector picks what you think it picks *before* a \`dbt build\` that takes an hour.

### Selection operators worth memorising

| Selector | Meaning |
|---|---|
| \`my_model\` | just that model |
| \`my_model+\` | the model and **all its children** (what breaks if I change it) |
| \`+my_model\` | the model and **all its parents** (what feeds it) |
| \`@my_model\` | the model, its children, **and the parents of its children** (what CI should build for a change) |
| \`tag:daily\` | everything tagged \`daily\` |

**A worked case.** \`fct_orders\` fails in production with "column \`discount_pct\` does not exist". Run \`dbt compile --select fct_orders\` and open \`target/compiled/.../fct_orders.sql\`: the compiled SQL shows it selects from \`analytics.stg_orders\`. \`dbt show --select stg_orders\` shows the staging view has no such column, because a teammate renamed it to \`discount_rate\` in the same PR. Fix the staging model, then \`dbt build --select "stg_orders+"\` rebuilds the model and everything downstream, **tests included**, in one command.
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p7-m3-l1-q5',
        prompt: 'You changed `stg_orders` and want to rebuild it plus everything that depends on it. Which selector do you use?',
        options: ['`+stg_orders`', '`stg_orders+`', '`tag:stg_orders`', '`--exclude stg_orders`'],
        answer: 1,
        explanation:
          'A plus after the name selects the node and all its children (downstream). A plus before the name selects its parents (upstream). `+stg_orders` would rebuild what feeds the model, not what depends on it.',
        tags: ['dbt-selection', 'dbt-commands'],
      },
      {
        kind: 'truefalse',
        id: 'p7-m3-l1-q6',
        prompt: 'A dbt "Compilation Error" means the warehouse rejected your SQL, so you should start by reading warehouse query logs.',
        answer: false,
        explanation:
          'A compilation error happens before any SQL is sent: a Jinja error, a missing `ref()`/`source()` target, a macro problem. Database errors are the ones to chase in the compiled SQL and the warehouse logs.',
        tags: ['dbt-debugging'],
      },
    ],
  },
];

export const dbtL1Mistakes: string[] = [
  'Debugging a dbt failure by reading the model file only: always compare it with the compiled SQL in `target/compiled/`, where Jinja is already expanded.',
  'Running `dbt build` on the whole project to test one change, instead of selecting `my_model+` (check the selection first with `dbt ls`).',
];

export const dbtL1Refs: Reference[] = [
  { title: 'dbt: compile command', url: 'https://docs.getdbt.com/reference/commands/compile', publisher: 'dbt Labs' },
  { title: 'dbt: show command', url: 'https://docs.getdbt.com/reference/commands/show', publisher: 'dbt Labs' },
  { title: 'dbt: list (ls) command', url: 'https://docs.getdbt.com/reference/commands/list', publisher: 'dbt Labs' },
  { title: 'dbt: node selection syntax', url: 'https://docs.getdbt.com/reference/node-selection/syntax', publisher: 'dbt Labs' },
];

/* ------------------------------------------------------------------ */
/* p7-m4-l1: calibrating quality checks                                 */
/* ------------------------------------------------------------------ */

export const qualityL1Blocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## Calibrating checks: thresholds, failing rows and alerts people trust

Writing a check is easy; writing one that fires **only when someone should act** is the craft.

### Why the cents bug slipped past range checks

Back in the opening story, \`amount\` switched from dollars to cents for one provider. A validity rule such as \`amount BETWEEN 0 AND 10000\` **still passes**: 4,999 cents is a perfectly valid-looking number. Unit and meaning changes are invisible to per-row rules. What catches them is a **distribution check against recent history**:

\`\`\`sql
-- dbt convention: the query returns the rows that VIOLATE the rule
WITH today AS (
  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY amount) AS median_amount
  FROM orders WHERE order_ts >= current_date - 1 AND order_ts < current_date
), baseline AS (
  SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY amount) AS median_amount
  FROM orders WHERE order_ts >= current_date - 8 AND order_ts < current_date - 1
)
SELECT t.median_amount AS today_median, b.median_amount AS baseline_median
FROM today t, baseline b
WHERE t.median_amount > 5 * b.median_amount OR t.median_amount < b.median_amount / 5;
\`\`\`

Two lessons: a **relative** check (compare with a trailing window) catches what a **static** one cannot, and a **contract** that states the unit (\`amount_usd\`) prevents the problem upstream. A cheap volume version is "yesterday's row count is at least 70% of the trailing 7-day average": \`row_count > 0\` only notices a *completely* empty load.

### Failure thresholds instead of all-or-nothing

dbt counts failures per test and lets you decide how many are tolerable with \`warn_if\` and \`error_if\`:

\`\`\`yaml
models:
  - name: stg_orders
    columns:
      - name: customer_id
        data_tests:
          - not_null:
              config:
                warn_if: ">0"      # any NULL: notify
                error_if: ">50"    # more than 50: stop the run
\`\`\`

Without configuration, any nonzero failure count is an error. With the settings above, 10 NULLs produce a warning and the run continues; 51 stop it. Choose the numbers from **observed noise and business impact**, not from taste, and write the reason next to them.

### Keep the failing rows

\`dbt test --store-failures\` (or the \`store_failures: true\` config on a test) saves the failing rows, up to the \`limit\` setting, into a table named after the test. The on-call engineer then runs \`SELECT * FROM ...\` on the actual bad rows at 07:55 instead of re-running a test and guessing. Without it you learn *that* something failed, but not *what*.

### Stop the line, or quarantine the rows?

- **Stop the run** when a failure can poison aggregates or every consumer: a unit change, a missing partition, duplicated keys in a fact table.
- **Quarantine** when failures are independent and the rest of the data is useful: an invalid email, an unparseable date. Write the bad rows to a \`quarantine_orders\` table with a \`reason\` column and let the good rows through; a growing quarantine is itself a metric to alert on.

### Measure the checks themselves

Every alert should end in an action. Once a month list the checks that fired, and for each ask: did anyone do something? A check that always warns carries no information (see Troubleshooting below); one that never fires on real incidents may be testing the wrong thing. Give every check an **owner** and a one-line runbook link in its description, because a check nobody owns is deleted in the next incident.
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p7-m4-l1-q5',
        prompt: 'One payment provider starts sending `amount` in cents instead of dollars. Which check is MOST likely to catch it the same day?',
        options: [
          '`amount BETWEEN 0 AND 10000` on every row',
          '`not_null` on `amount`',
          'A comparison of today\'s median `amount` with the trailing 7-day median',
          '`unique` on `order_id`',
        ],
        answer: 2,
        explanation:
          'A per-row range rule still accepts 4,999 cents, `not_null` and `unique` are unaffected, but a unit change shifts the whole distribution, which a relative check against recent history detects.',
        tags: ['data-quality-checks', 'data-quality-dimensions'],
      },
      {
        kind: 'truefalse',
        id: 'p7-m4-l1-q6',
        prompt: 'A dbt `not_null` test configured with `warn_if: ">0"` and `error_if: ">50"` reports a warning, not an error, when it finds 10 failing rows.',
        answer: true,
        explanation:
          'The failure count (10) satisfies the warning condition but not the error condition (more than 50), so the run continues with a warning. With no configuration, any nonzero count would be an error.',
        tags: ['dbt-tests', 'data-quality-severity'],
      },
    ],
  },
];

export const qualityL1Refs: Reference[] = [
  { title: 'dbt: severity, error_if and warn_if', url: 'https://docs.getdbt.com/reference/resource-configs/severity', publisher: 'dbt Labs' },
  { title: 'dbt: store_failures', url: 'https://docs.getdbt.com/reference/resource-configs/store_failures', publisher: 'dbt Labs' },
];

/* ------------------------------------------------------------------ */
/* p7-m4-l3: OpenLineage facets, naming, parents, integrations          */
/* ------------------------------------------------------------------ */

export const olDeepBlocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## What makes lineage trustworthy: names, facets and parents

A lineage graph is only as good as the events behind it. Four details decide whether the graph you get is the graph you need.

### 1. Names must be canonical

The spec identifies a dataset by **namespace + name**, and it defines naming conventions per system. For PostgreSQL the namespace is \`postgres://{host}:{port}\` and the name is \`{database}.{schema}.{table}\`; for S3 the namespace is \`s3://{bucket name}\` and the name is the object key. This lesson's events use short forms (\`postgres://wh\`, \`staging.orders\`) so they fit on a screen. In production the same table is \`postgres://warehouse.internal:5432\` + \`shopflow.staging.orders\`.

The failure mode is silent: if dbt reports the table as \`shopflow.staging.orders\` and a Python loader reports \`staging.orders\`, the graph contains **two unrelated datasets**. Both look fine, the edge between the loader and dbt is simply missing, and your blast-radius query under-reports. Enforce one naming convention in every producer's configuration, and use the **Symlinks facet** to declare that two names are aliases when a rename is unavoidable.

### 2. Facets carry the interesting metadata

The core model says who read and wrote what. **Facets** (optional, versioned blocks attached to a run, a job or a dataset) say the rest. The dataset facets in the 1.55 docs include **Schema**, **Column Level Lineage**, **Data Quality Metrics**, **Data Quality Assertions**, **Ownership**, **Documentation** and **Symlinks**. Column-level lineage answers "which source columns feed \`revenue\`?", and a data-quality facet lets a lineage tool show a red dot on the node whose check failed, linking *quality* to *impact*, which is the point of Module 4. Producers can add custom facets, and consumers should tolerate facets they do not understand.

### 3. Parent runs explain *why* something ran

When Airflow starts a dbt build, three runs are involved: the DAG run, the task run, and the dbt run. The **ParentRunFacet** on a child run points to the run that spawned it (run id plus job namespace and name), so the graph can show "this \`fct_orders\` build was launched by task \`dbt_build\` of DAG \`shopflow_daily\`". Without parents you can see *that* something ran but not *what scheduled it*, which is exactly the question during an incident.

### 4. Integrations: who emits the events

You rarely write events by hand. Airflow emits them through the **\`apache-airflow-providers-openlineage\`** package (docs version 2.21.1 on 2026-12-03). For dbt you run the **\`dbt-ol\`** wrapper (\`dbt-ol run\`), which parses dbt's JSON artifacts **after the command finishes** and emits events describing the models it ran; the docs describe a second mode that consumes structured logs for near-real-time events, trading simplicity for freshness. The events go to an HTTP backend such as **Marquez**, or to a catalog that accepts OpenLineage.

The run cycle also matters when you consume events: per the spec, events for one run are **cumulative**, and \`COMPLETE\`, \`ABORT\` and \`FAIL\` are the **terminal** states. That is why this lesson's exercise takes the *latest* event per run. The docs list six states: START, RUNNING, COMPLETE, ABORT, FAIL and OTHER.

### The gap nobody sees: dark datasets

Lineage covers only what is instrumented. A cron job running a Python script that reads a CSV and writes \`staging.refunds\` emits **nothing**, so refunds appear to have no producer and no consumers. Measure the hole: list the tables written in the last 7 days (from the warehouse's query log or table metadata), subtract the tables that appear as an output of any \`COMPLETE\` run, and treat the remainder as your **dark datasets**. The number is a coverage KPI, and the list is your instrumentation backlog.

### Walking the 07:55 incident with the events below

Finance reports \`marts.rpt_revenue\` is stale. In the events you are about to process, the latest event of run \`r-rev-1\` is **\`FAIL\` at 03:04**, so the job that produces that table failed. Its input was \`marts.fct_orders\`, produced by a \`COMPLETE\` run at 02:09, so the input is fresh and the fault is inside \`rpt_revenue\` itself. Meanwhile \`refresh_dashboard\` also reads \`marts.fct_orders\`, so the executive dashboard is unaffected. Lineage turned a vague "revenue looks wrong" into a **three-step answer in under a minute**: which job, whether its inputs were healthy, and who else is exposed.
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p7-m4-l3-q3',
        prompt: 'dbt reports a table as `shopflow.staging.orders` while a Python loader reports the same table as `staging.orders`. What happens in the lineage graph?',
        options: [
          'Nothing; backends merge the names automatically',
          'The graph shows two unrelated datasets, so the loader-to-dbt edge is missing and blast-radius queries under-report',
          'The dbt run is rejected as invalid',
          'Both runs are marked as FAIL',
        ],
        answer: 1,
        explanation:
          'Dataset identity is namespace plus name. Different spellings are different datasets unless an alias (the Symlinks facet) says otherwise. The events are valid, so nothing errors: the graph is silently incomplete.',
        tags: ['openlineage', 'data-lineage'],
      },
      {
        kind: 'fill',
        id: 'p7-m4-l3-q4',
        prompt: 'A dbt run launched by an Airflow task links back to the Airflow run through the ___ run facet.',
        answers: [['parent', 'ParentRun', 'ParentRunFacet', 'parent run']],
        explanation:
          'The ParentRunFacet names the run (and job) that spawned the current run, which is how a lineage UI shows which orchestrator task triggered a transformation.',
        tags: ['openlineage'],
      },
    ],
  },
];

export const olDeepMistakes: string[] = [
  'Letting each producer invent its own dataset names, which splits the graph into disconnected islands.',
  'Reading lineage as complete without measuring how many recently written tables never appear as an output of any run.',
];

export const olDeepRefs: Reference[] = [
  { title: 'OpenLineage: naming conventions', url: 'https://openlineage.io/docs/spec/naming', publisher: 'LF AI & Data Foundation' },
  { title: 'OpenLineage: the run cycle', url: 'https://openlineage.io/docs/spec/run-cycle', publisher: 'LF AI & Data Foundation' },
  { title: 'OpenLineage: facets and extensibility', url: 'https://openlineage.io/docs/spec/facets/', publisher: 'LF AI & Data Foundation' },
  { title: 'OpenLineage: job hierarchy (parent runs)', url: 'https://openlineage.io/docs/spec/job-hierarchy', publisher: 'LF AI & Data Foundation' },
  { title: 'OpenLineage: dbt integration', url: 'https://openlineage.io/docs/integrations/dbt', publisher: 'LF AI & Data Foundation' },
  { title: 'Apache Airflow OpenLineage provider', url: 'https://airflow.apache.org/docs/apache-airflow-providers-openlineage/stable/index.html', publisher: 'Apache Software Foundation' },
];

/** Module 4 quiz additions (module-level; lesson-level questions are above). */
export const olModuleQuiz: Question[] = [
  {
    kind: 'mcq',
    id: 'p7-m4-quiz-q12',
    prompt: 'Which statement about OpenLineage run events is correct?',
    options: [
      'Each run emits exactly one event, so there is nothing to deduplicate',
      'Events for one run are cumulative and `COMPLETE`, `ABORT` and `FAIL` are terminal, so a consumer should use the latest event of each run',
      '`START` is the only event that lists inputs and outputs',
      'A `FAIL` run is the safest source of confirmed lineage edges',
    ],
    answer: 1,
    explanation:
      'The run cycle defines six states; events describing one run accumulate and the three terminal states end it. The final state decides whether a run should add confirmed lineage edges, and runs routinely emit more than one event.',
    tags: ['openlineage', 'data-lineage'],
  },
  {
    kind: 'truefalse',
    id: 'p7-m4-quiz-q13',
    prompt: 'A Python script run by cron that writes `staging.refunds` without any OpenLineage instrumentation will still show up in the lineage graph through its table name.',
    answer: false,
    explanation:
      'Lineage is built from emitted events. An uninstrumented job leaves a dark dataset: no producer and no consumers in the graph. Compare recently written tables with the outputs of completed runs to measure that gap.',
    tags: ['openlineage', 'data-lineage'],
  },
];

/* ------------------------------------------------------------------ */
/* p7-m5-l2: Terraform state in practice                                */
/* ------------------------------------------------------------------ */

export const tfL2Blocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## State in practice: backends, drift, imports and renames

The vocabulary table showed *what* state is. Four situations show how you live with it.

### 1. A remote backend with locking

For the S3 backend, Terraform's documentation says state locking is enabled with the \`use_lockfile\` argument; the older **DynamoDB-based locking is deprecated and will be removed in a future minor version**. (Many tutorials still say "S3 plus a DynamoDB table": that is the old recipe.)

\`\`\`hcl
terraform {
  backend "s3" {
    bucket       = "shopflow-tfstate"             # created once, by hand or by a tiny bootstrap config
    key          = "prod/data-platform.tfstate"   # one key per environment limits the blast radius
    region       = "us-east-1"
    use_lockfile = true                           # lock object stored next to the state (.tflock)
  }
}
\`\`\`

Enable **bucket versioning** on the state bucket (the docs strongly recommend it) so a deleted or corrupted state can be recovered. The identity that runs Terraform needs \`s3:GetObject\`, \`s3:PutObject\` and \`s3:DeleteObject\` on the lock file as well as the state. The state bucket cannot be created by the configuration that stores its state in it, which is the chicken-and-egg that gives every team a small "bootstrap" step.

### 2. Drift

Someone enables a lifecycle rule in the console. Your next \`terraform plan\` shows a change that would **revert** it. You have two honest options, and you must choose deliberately: apply (revert the console change and keep the code as truth), or accept the change. To accept it, run \`terraform plan -refresh-only\`: that mode "creates a plan whose goal is only to update the Terraform state ... to match changes made to remote objects outside of Terraform", then update the code to match so the next plan is empty.

### 3. Adopt and rename without destroying

Two block types make refactors reviewable instead of scary:

\`\`\`hcl
# adopt a bucket that already exists, then run plan/apply
import {
  to = aws_s3_bucket.raw
  id = "shopflow-raw-dev"
}

# rename a resource or move it into a module WITHOUT destroy + create
moved {
  from = aws_s3_bucket.raw
  to   = module.raw_zone.aws_s3_bucket.this
}
\`\`\`

A failure story that justifies \`moved\`: an engineer tidies the code by renaming \`aws_s3_bucket.raw\` to \`aws_s3_bucket.raw_zone\`. Terraform sees an old address that disappeared and a new one that appeared, so the plan says **destroy the bucket holding the data and create an empty one**. Reading the plan caught it; a \`moved\` block turned it into a pure state rename with no change to the real bucket.

### 4. Review exactly what you apply, and test modules

Without \`-out\`, \`terraform plan\` is a *speculative* plan: a preview only. In automation, save it and apply that file, so what a reviewer approved is what runs, even if the cloud changed in between:

\`\`\`bash
terraform plan -out=tfplan
terraform apply tfplan      # applies exactly the saved plan, no new plan, no prompt
\`\`\`

Since Terraform 1.6 you can also test a module with \`terraform test\`: files ending in \`.tftest.hcl\` run \`plan\` or \`apply\` against short-lived resources and assert on the result; version 1.7 added mocked providers so the tests need no cloud account. On the 2026-12-03 docs the current line is **Terraform 1.17.x**. **OpenTofu** states that it "aims to maintain compatibility with Terraform configurations" and publishes a migration guide, so the concepts here transfer; pick one tool per repository and pin it with \`required_version\`.
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p7-m5-l2-q4',
        prompt: 'You renamed `aws_s3_bucket.raw` to `aws_s3_bucket.raw_zone` and `terraform plan` now wants to destroy and recreate the bucket. What is the right fix?',
        options: [
          'Run `terraform apply -auto-approve` and restore the data from a backup',
          'Add a `moved { from = ...raw  to = ...raw_zone }` block so the state address changes without touching the real bucket',
          'Delete the state file and re-import everything',
          'Rename the bucket in the console to match',
        ],
        answer: 1,
        explanation:
          'A `moved` block tells Terraform the old and new address are the same object, so the plan becomes a state rename. Applying blindly destroys data; deleting state loses the mapping; renaming in the console creates drift.',
        tags: ['terraform-state', 'terraform-refactoring'],
      },
      {
        kind: 'truefalse',
        id: 'p7-m5-l2-q5',
        prompt: 'In current Terraform, locking state in an S3 backend requires a DynamoDB table.',
        answer: false,
        explanation:
          'The S3 backend supports native locking with `use_lockfile = true`. DynamoDB-based locking is deprecated and scheduled for removal in a future minor version, though old configurations may still use it during migration.',
        tags: ['terraform-state'],
      },
    ],
  },
];

export const tfL2Refs: Reference[] = [
  { title: 'Terraform: S3 backend (state locking)', url: 'https://developer.hashicorp.com/terraform/language/backend/s3', publisher: 'HashiCorp' },
  { title: 'Terraform: plan command (saved plans, refresh-only)', url: 'https://developer.hashicorp.com/terraform/cli/commands/plan', publisher: 'HashiCorp' },
  { title: 'Terraform: moved block reference', url: 'https://developer.hashicorp.com/terraform/language/block/moved', publisher: 'HashiCorp' },
  { title: 'Terraform: import block reference', url: 'https://developer.hashicorp.com/terraform/language/block/import', publisher: 'HashiCorp' },
  { title: 'Terraform: tests', url: 'https://developer.hashicorp.com/terraform/language/tests', publisher: 'HashiCorp' },
  { title: 'OpenTofu: migrating from Terraform', url: 'https://opentofu.org/docs/intro/migration/', publisher: 'Linux Foundation' },
];

export const tfL2Mistakes: string[] = [
  'Following an old tutorial that sets up a DynamoDB lock table for the S3 backend, when `use_lockfile = true` is the documented current approach.',
  'Renaming a resource label in code without a `moved` block, so the plan quietly proposes to destroy and recreate a stateful resource.',
];
