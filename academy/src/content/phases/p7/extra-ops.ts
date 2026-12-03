import type { Lesson, LessonBlock, Reference } from '../../types';
import { md } from './md';

/* ---------- Airflow L3: event-driven scheduling, deferrable, backfills ---------- */
export const airflowL3Blocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## Waiting without wasting workers: sensors, deferrable operators and event-driven assets

The classic orchestration problem: the finance team's \`payments.csv\` lands in object storage "sometime between 02:00 and 05:00". A cron DAG at 02:00 fails; a DAG at 05:00 wastes three hours. The naive fix is a **sensor** — a task that *polls* ("is the file there yet?") every minute. In its default \`mode="poke"\` a sensor **occupies a worker slot the whole time**. Ten sensors waiting on ten late files can use every slot and starve the real work — *worker starvation*.

Airflow gives you three escalating answers:

1. \`mode="reschedule"\` — the sensor frees its slot between checks and is rescheduled. Simple, fine for slow polls (≥ a few minutes).
2. **Deferrable operators** — the task starts, hands a small async **trigger** to the **triggerer** process (a single process that multiplexes thousands of waiting triggers on one asyncio loop), and *releases its worker entirely*. When the trigger fires, a worker is re-attached for the real work. Most cloud providers ship \`deferrable=True\` variants (for example S3 key sensors and EMR/Databricks job operators).
3. **Event-driven scheduling (Airflow 3.0+)** — you stop polling altogether. An **Asset** can carry **watchers** (\`AssetWatcher\`) that wait on a message queue (SQS, for instance, via the common-messaging provider). When the message arrives the asset is marked updated and the downstream DAG is scheduled — no sensor task exists at all.

\`\`\`python
from airflow.sdk import Asset, AssetWatcher, dag, task
from airflow.providers.common.messaging.triggers.msg_queue import MessageQueueTrigger

trigger = MessageQueueTrigger(queue="https://sqs.eu-west-1.amazonaws.com/123456789012/payments-landed")
payments = Asset("s3://kestrel-raw/payments/", watchers=[AssetWatcher(name="payments_sqs", trigger=trigger)])

@dag(schedule=[payments])          # runs when the watcher sees a message
def load_payments():
    @task
    def load():
        ...
    load()

load_payments()
\`\`\`

(The queue URL above is a placeholder; the SQS trigger needs the Amazon and common-messaging provider packages. Check the exact import path against the docs for your provider versions — event-driven scheduling is among the newer Airflow 3 features.)

### Choosing quickly

| Situation | Use |
|---|---|
| Upstream is another Airflow DAG or task you control | Asset produced by \`outlets=[...]\` / \`@asset\` — no waiting at all |
| External system pushes an event (queue, webhook) | \`AssetWatcher\` or the REST API to mark the asset updated |
| External system only offers "is it ready?" | deferrable sensor |
| Quick one-off wait on a small deployment | \`mode="reschedule"\` sensor |
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p7-m2-l3-x-defer',
        prompt: 'Why is a deferrable operator better than a \`poke\`-mode sensor for waiting 3 hours on a late file?',
        options: [
          'It checks the file more often',
          'It releases its worker slot while waiting; a lightweight triggerer process watches instead',
          'It retries the file download automatically',
          'It skips the dependency check',
        ],
        answer: 1,
        explanation: 'A poke sensor holds a worker slot the entire time. Deferral hands the wait to the async triggerer, so the slot is free for other tasks.',
        tags: ['airflow-sensors'],
      },
    ],
  },
  {
    type: 'text',
    md: md`
## Retries, backoff and backfills you can trust

**Retries.** Transient failures (a 503 from an API, a connection reset) deserve automatic retries; deterministic failures (a bad SQL column) do not. Set them in \`default_args\` or per task:

\`\`\`python
from datetime import timedelta
from airflow.sdk import task

@task(retries=3, retry_delay=timedelta(minutes=2), retry_exponential_backoff=True,
      max_retry_delay=timedelta(minutes=30), execution_timeout=timedelta(minutes=20))
def pull_orders(): ...
\`\`\`

\`execution_timeout\` is the unsung hero: without it a hung HTTP call occupies a slot until someone notices. Pair retries with **idempotent** tasks (the same run twice leaves the same final state — write to a partition keyed by the logical date and overwrite it, or use \`MERGE\`), otherwise a retry after a half-finished write duplicates data.

**Backfills** re-run a DAG for past logical dates, for example after you fix a bug in last month's revenue logic. In Airflow 3 backfills are a first-class, server-side feature: start them from the UI, the REST API or the CLI (\`airflow backfill create --dag-id orders_daily --from-date 2026-10-01 --to-date 2026-10-31\`). Two safety rules: cap parallelism (\`max_active_runs\`) so you do not hammer the source system, and make sure the DAG reads its window from the run's \`logical_date\` / data interval — **never from \`datetime.now()\`** — otherwise a backfill of October reprocesses today's data 31 times. Note also that Airflow 3 changed the default for \`catchup\` to \`False\`, so a new DAG no longer silently creates hundreds of historical runs the first time you un-pause it.

**Testing before production.** Two cheap checks cover most breakages: a *DAG integrity test* in CI (import every file with \`DagBag\` and assert no import errors, no cycles) and \`dag.test()\` / \`airflow dags test <dag_id> <logical_date>\`, which runs the whole DAG in one local process so you can attach a debugger. This is the Airflow analogue of dbt's \`dbt build\` in CI.

### Industry note

Teams that run Airflow at scale typically alert on **SLA-style outcomes** ("the revenue dataset is not fresh by 07:00") rather than on every task failure, because one flaky retry that succeeds is noise. In Airflow 3 the legacy SLA feature was removed, so freshness is usually monitored by an Asset-level check or an external monitor (see the observability lesson).
`,
  },
  {
    type: 'callout',
    tone: 'mistake',
    title: 'Retrying a non-idempotent load',
    md: md`A task that does \`INSERT INTO fct_orders SELECT ...\` for "today" and fails *after* the insert but *before* reporting success will insert the same rows again on retry. Fix the task, not the retry count: write with \`DELETE\`+\`INSERT\` for the run's partition inside one transaction, or use \`MERGE\`.`,
  },
];

export const airflowL3Refs: Reference[] = [
  { title: 'Airflow: Event-driven scheduling (asset watchers)', url: 'https://airflow.apache.org/docs/apache-airflow/stable/authoring-and-scheduling/event-scheduling.html', publisher: 'Apache Software Foundation' },
  { title: 'Airflow: Deferring tasks (Deferrable operators & triggers)', url: 'https://airflow.apache.org/docs/apache-airflow/stable/authoring-and-scheduling/deferring.html', publisher: 'Apache Software Foundation' },
  { title: 'Airflow: Backfill', url: 'https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/backfill.html', publisher: 'Apache Software Foundation' },
];

/* ---------- CI/CD L1: OIDC, concurrency, paths, environments ---------- */
export const cicdL1Blocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## Production-grade workflows: triggers, concurrency, environments and OIDC

A first workflow (\`on: push\` → run tests) is easy. A workflow a team can *trust with production* adds four things.

### 1. Smart triggers and concurrency

\`\`\`yaml
on:
  pull_request:
    paths: ["dbt/**", "pipelines/**", ".github/workflows/**"]   # skip CI for README-only changes
  push:
    branches: [main]

concurrency:
  group: ci-\${{ github.workflow }}-\${{ github.ref }}
  cancel-in-progress: true     # a new push cancels the now-pointless older run
\`\`\`

\`paths\` saves free-tier minutes (the free plan for private repositories is limited each month; public repositories are free). \`concurrency\` stops two *deploys* racing each other — for a deploy job use \`cancel-in-progress: false\` so a half-finished deployment is never killed mid-flight.

### 2. Dependencies and caching

Declare \`needs:\` to build a job graph (\`lint\` and \`test\` in parallel, \`deploy\` after both). Cache the package download directory (\`astral-sh/setup-uv\` can cache uv's cache; \`actions/cache\` is the generic tool) — an 80-second dependency install becomes 8 seconds. Never cache secrets or build outputs you did not hash.

### 3. Environments and approvals

A GitHub **environment** (\`environment: production\`) can require a human reviewer, restrict which branches may deploy, and hold its own secrets. Data-engineering teams use it for "\`terraform apply\` to prod needs a second pair of eyes": \`plan\` runs automatically on the pull request and posts its output; \`apply\` runs on merge, paused for approval.

### 4. No long-lived cloud keys: OIDC

The worst habit in CI is pasting an \`AWS_ACCESS_KEY_ID\` that never expires into repository secrets: anyone who ever sees the logs or a forked workflow has the keys. **OpenID Connect (OIDC)** removes the key. At run time GitHub issues the job a short-lived signed token describing *who is asking* (repository, branch, environment). The cloud's security service (AWS STS, Google Workload Identity Federation, Azure federated credentials) verifies the signature and exchanges it for temporary credentials of about an hour, but only if the token matches a **trust policy** you wrote (e.g. "only repo \`kestrel/data-platform\`, branch \`main\`").

\`\`\`yaml
permissions:
  id-token: write      # allow the job to request the OIDC token
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: actions/checkout@v6
      - uses: aws-actions/configure-aws-credentials@v5
        with:
          role-to-assume: arn:aws:iam::123456789012:role/gha-data-platform-deploy
          aws-region: eu-west-1
      - run: terraform apply -auto-approve
\`\`\`

(The account id and role are placeholders. Pin to the current major version of each action and review its release notes; for the strictest supply-chain posture pin to a full commit SHA and let Dependabot propose updates.) Because the credentials are temporary and scoped to one role, a leaked log line is useless an hour later. Apply the **least privilege** rule to the role as well: a deploy role for the data platform should not be able to read the HR bucket.

\`\`\`mermaid
sequenceDiagram
    participant J as GitHub job
    participant G as GitHub OIDC provider
    participant A as AWS STS
    J->>G: request token (id-token: write)
    G-->>J: signed JWT (repo, branch, environment)
    J->>A: AssumeRoleWithWebIdentity(JWT)
    A->>A: check trust policy
    A-->>J: temporary credentials (~1 h)
\`\`\`
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p7-m5-l1-x-oidc',
        prompt: 'What is the main security benefit of OIDC federation from GitHub Actions to a cloud account?',
        options: [
          'Workflows run faster',
          'No long-lived access keys are stored; jobs receive short-lived credentials bound to a trust policy',
          'Secrets are encrypted twice',
          'It replaces code review',
        ],
        answer: 1,
        explanation: 'Stored keys never expire and leak easily. OIDC exchanges a signed per-run token for temporary credentials only when the repo/branch matches your trust policy.',
        tags: ['ci-oidc'],
      },
      {
        kind: 'fill',
        id: 'p7-m5-l1-x-perm',
        prompt: 'To let a job request an OIDC token you must grant it the permission \`___: write\`.',
        answers: [['id-token']],
        explanation: 'Without \`permissions: id-token: write\` the job cannot obtain the token and the cloud login step fails.',
        tags: ['ci-oidc'],
      },
    ],
  },
  {
    type: 'callout',
    tone: 'warning',
    title: 'Secrets and forks',
    md: md`Repository secrets are not passed to workflows triggered from forks, by design. Never switch to \`pull_request_target\` just to "make secrets work" while checking out the fork's code: that runs untrusted code with your secrets. Run unit tests on synthetic data without secrets, and keep deploys on \`main\`.`,
  },
];

export const cicdL1Refs: Reference[] = [
  { title: 'About security hardening with OpenID Connect', url: 'https://docs.github.com/en/actions/concepts/security/openid-connect', publisher: 'GitHub' },
  { title: 'Using environments for deployment', url: 'https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments', publisher: 'GitHub' },
];

/* ---------- Observability L2: the five pillars as SQL checks ---------- */
export const obsL2Blocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## The five pillars, as queries you can actually run

"Data observability" is a fancy word for *knowing your data is broken before your stakeholders do*. Five signals cover most incidents. For each one, here is the failure it catches and the check, written for PostgreSQL against the Kestrel Goods \`orders\` table.

| Pillar | Failure story | Check |
|---|---|---|
| **Freshness** | the nightly load silently did not run; the CEO dashboard shows yesterday | \`select now() - max(loaded_at) < interval '26 hours' from orders\` |
| **Volume** | an upstream filter bug sends 3 rows instead of 30 000 | compare today's row count with the trailing 7-day median; alert below 50% |
| **Schema** | the app team renames \`amount\` to \`total_amount\` | compare \`information_schema.columns\` with the expected list |
| **Distribution** | a currency bug makes every amount 100× larger; counts are fine, values are not | null rate, min/max, mean vs history, share of each \`status\` |
| **Lineage** | a source breaks and nobody knows which dashboards are affected | graph of datasets and jobs (next lesson) |

\`\`\`sql
-- Volume check: is today's load within 50% of the last week's median?
with daily as (
  select order_date, count(*) as n
  from orders
  where order_date >= current_date - 8 and order_date < current_date + 1
  group by order_date
),
baseline as (
  select percentile_cont(0.5) within group (order by n) as median_n
  from daily where order_date < current_date
)
select d.n as today, b.median_n, d.n >= 0.5 * b.median_n as ok
from daily d cross join baseline b
where d.order_date = current_date;
\`\`\`

### Thresholds, severity and alert fatigue

A check that fires every day teaches people to ignore it. Good practice:

- **Two severities.** \`warn\` posts to a channel; \`error\` pages someone *and* blocks downstream tasks (the circuit-breaker idea from Write-Audit-Publish).
- **Learn thresholds from history**, not intuition: use medians and percentiles, and account for weekends and promotions.
- **Every alert links to a runbook** — "who owns this, what to check first, how to re-run safely".
- Track **time to detect** and **time to resolve**; these are the metrics of an observability programme, not "number of checks".

An **SLA** is the promise made to a stakeholder ("revenue data is ready by 07:00 on business days"); the **SLO** is your internal target (06:30) leaving margin; the **SLI** is what you measure (the timestamp the dataset became fresh). Writing them down turns "the data is late again" into a measurable conversation.
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p7-m4-l2-x-pillar',
        prompt: 'Row counts are normal, but every order amount is suddenly 100 times larger. Which pillar catches this?',
        options: ['Freshness', 'Volume', 'Distribution', 'Schema'],
        answer: 2,
        explanation: 'Freshness and volume look fine and the schema is unchanged; only a statistical (distribution) check on values notices the shift.',
        tags: ['observability-pillars'],
      },
      {
        kind: 'truefalse',
        id: 'p7-m4-l2-x-alert',
        prompt: 'The more checks and alerts a team adds, the safer it is, regardless of how often they fire.',
        answer: false,
        explanation: 'Noisy alerts cause fatigue and get ignored. Fewer, well-tuned, severity-ranked checks with runbooks protect better.',
        tags: ['observability-alerting'],
      },
    ],
  },
];

/* ---------- NEW lesson: OpenLineage ---------- */
export const olEvents = JSON.stringify(
  [
    { eventTime: '2026-11-02T01:00:00Z', eventType: 'START', run: { runId: 'r-ingest-1' }, job: { namespace: 'airflow', name: 'ingest_orders' }, inputs: [{ namespace: 's3://kestrel-raw', name: 'orders/2026-11-02' }], outputs: [{ namespace: 'postgres://wh', name: 'staging.orders' }], producer: 'https://example.com/airflow', schemaURL: 'https://openlineage.io/spec/2-0-2/OpenLineage.json#/$defs/RunEvent' },
    { eventTime: '2026-11-02T01:05:00Z', eventType: 'COMPLETE', run: { runId: 'r-ingest-1' }, job: { namespace: 'airflow', name: 'ingest_orders' }, inputs: [{ namespace: 's3://kestrel-raw', name: 'orders/2026-11-02' }], outputs: [{ namespace: 'postgres://wh', name: 'staging.orders' }], producer: 'https://example.com/airflow', schemaURL: 'https://openlineage.io/spec/2-0-2/OpenLineage.json#/$defs/RunEvent' },
    { eventTime: '2026-11-02T02:00:00Z', eventType: 'START', run: { runId: 'r-fct-1' }, job: { namespace: 'dbt', name: 'fct_orders' }, inputs: [{ namespace: 'postgres://wh', name: 'staging.orders' }, { namespace: 'postgres://wh', name: 'staging.customers' }], outputs: [{ namespace: 'postgres://wh', name: 'marts.fct_orders' }], producer: 'https://example.com/dbt', schemaURL: 'https://openlineage.io/spec/2-0-2/OpenLineage.json#/$defs/RunEvent' },
    { eventTime: '2026-11-02T02:09:00Z', eventType: 'COMPLETE', run: { runId: 'r-fct-1' }, job: { namespace: 'dbt', name: 'fct_orders' }, inputs: [{ namespace: 'postgres://wh', name: 'staging.orders' }, { namespace: 'postgres://wh', name: 'staging.customers' }], outputs: [{ namespace: 'postgres://wh', name: 'marts.fct_orders' }], producer: 'https://example.com/dbt', schemaURL: 'https://openlineage.io/spec/2-0-2/OpenLineage.json#/$defs/RunEvent' },
    { eventTime: '2026-11-02T03:00:00Z', eventType: 'START', run: { runId: 'r-rev-1' }, job: { namespace: 'dbt', name: 'rpt_revenue' }, inputs: [{ namespace: 'postgres://wh', name: 'marts.fct_orders' }], outputs: [{ namespace: 'postgres://wh', name: 'marts.rpt_revenue' }], producer: 'https://example.com/dbt', schemaURL: 'https://openlineage.io/spec/2-0-2/OpenLineage.json#/$defs/RunEvent' },
    { eventTime: '2026-11-02T03:04:00Z', eventType: 'FAIL', run: { runId: 'r-rev-1' }, job: { namespace: 'dbt', name: 'rpt_revenue' }, inputs: [{ namespace: 'postgres://wh', name: 'marts.fct_orders' }], outputs: [{ namespace: 'postgres://wh', name: 'marts.rpt_revenue' }], producer: 'https://example.com/dbt', schemaURL: 'https://openlineage.io/spec/2-0-2/OpenLineage.json#/$defs/RunEvent' },
    { eventTime: '2026-11-02T04:00:00Z', eventType: 'COMPLETE', run: { runId: 'r-dash-1' }, job: { namespace: 'bi', name: 'refresh_dashboard' }, inputs: [{ namespace: 'postgres://wh', name: 'marts.fct_orders' }], outputs: [{ namespace: 'bi', name: 'dashboards/exec' }], producer: 'https://example.com/bi', schemaURL: 'https://openlineage.io/spec/2-0-2/OpenLineage.json#/$defs/RunEvent' },
    { eventTime: '2026-11-02T05:00:00Z', eventType: 'COMPLETE', run: { runId: 'r-bad-1' }, job: { namespace: 'airflow' }, inputs: [], outputs: [], producer: 'https://example.com/airflow' },
  ],
  null,
  2,
);

export const olL3Blocks: LessonBlock[] = [
  {
    type: 'text',
    md: md`
## Why lineage? The 07:55 problem

At 07:55 the finance lead messages the data team: *"the revenue dashboard looks wrong."* Somewhere upstream a table is broken — but which of the 40 jobs touched it, and **who else** is reading the same bad table? Without lineage you grep through code and ask around. With lineage you click the broken dataset and see (a) everything **upstream** (candidate causes) and (b) everything **downstream** (the **blast radius** — whom to warn).

**OpenLineage** is an open standard (a JSON event format plus client libraries) so that Airflow, dbt, Spark and others all describe their work *the same way*, and any compatible backend — the reference implementation is **Marquez**, many catalogs also ingest it — can stitch the events into one graph. You do not write the graph; each tool **emits events** while it runs.

### The three core objects

- **Job** — a recurring piece of work, identified by \`namespace\` + \`name\` (e.g. \`dbt\` / \`fct_orders\`).
- **Run** — one execution of a job, identified by a unique \`runId\` (a UUID in real life).
- **Dataset** — a table, file or topic, identified by \`namespace\` (where it lives, e.g. \`postgres://wh\`) + \`name\` (e.g. \`marts.fct_orders\`).

A **RunEvent** says "at \`eventTime\`, this run of this job reached state \`eventType\`, reading these \`inputs\` and writing these \`outputs\`". States: \`START\`, \`RUNNING\`, \`COMPLETE\`, \`ABORT\`, \`FAIL\`, \`OTHER\`. A minimal event looks like this:

\`\`\`json
{
  "eventTime": "2026-11-02T02:09:00Z",
  "eventType": "COMPLETE",
  "run": {"runId": "r-fct-1"},
  "job": {"namespace": "dbt", "name": "fct_orders"},
  "inputs": [{"namespace": "postgres://wh", "name": "staging.orders"}],
  "outputs": [{"namespace": "postgres://wh", "name": "marts.fct_orders"}],
  "producer": "https://example.com/dbt",
  "schemaURL": "https://openlineage.io/spec/2-0-2/OpenLineage.json#/$defs/RunEvent"
}
\`\`\`

(\`schemaURL\` points at the version of the spec the producer used; \`producer\` identifies the emitting software. Check openlineage.io for the current spec version.) Real events can also carry **facets** — optional extra metadata blocks such as the dataset's schema, row counts, or the SQL text. The standard is deliberately extensible: facets are how column-level lineage and data-quality results are attached.

\`\`\`mermaid
flowchart LR
    R[("s3: orders/2026-11-02")] -->|ingest_orders| S[(staging.orders)]
    S -->|fct_orders| F[(marts.fct_orders)]
    C[(staging.customers)] -->|fct_orders| F
    F -->|refresh_dashboard| D[/dashboards/exec/]
    F -.->|rpt_revenue FAILED| V[(marts.rpt_revenue)]
\`\`\`

### How to read events correctly

1. **A run emits several events.** Take only the *latest* event of each run to know its final state. A run whose last event is \`FAIL\` or \`ABORT\` did not produce trustworthy output, so it should not create lineage edges.
2. **Edges come from inputs → job → outputs**; to keep it simple we collapse them to \`input_dataset → output_dataset (via job)\`.
3. **Validate before trusting.** Events come from many producers; malformed ones (missing job name, unknown type) must be rejected and counted, not silently merged.
4. **Idempotence.** Events can be delivered twice. Deduplicating on \`runId\`/\`eventTime\` or collapsing edges into a set keeps the graph stable.
`,
  },
  {
    type: 'quiz',
    questions: [
      {
        kind: 'mcq',
        id: 'p7-m4-l3-x-blast',
        prompt: 'A source table is found to be corrupt. Which lineage query tells you whom to warn?',
        options: [
          'All upstream datasets of the source table',
          'All downstream datasets and jobs reachable from the source table',
          'Only the job that last wrote the table',
          'The list of failed runs',
        ],
        answer: 1,
        explanation: 'The blast radius is everything *downstream* of the broken dataset: that is where bad data can have spread. Upstream is where you look for the cause.',
        tags: ['openlineage'],
      },
      {
        kind: 'truefalse',
        id: 'p7-m4-l3-x-fail',
        prompt: 'A run whose latest event is \`FAIL\` should still add its inputs and outputs as confirmed lineage edges.',
        answer: false,
        explanation: 'A failed run may have written nothing or partial data. Lineage used for impact analysis should be built from successful (COMPLETE) runs; failures are tracked separately for incident analysis.',
        tags: ['openlineage'],
      },
    ],
  },
  {
    type: 'text',
    md: md`
## Your turn: build a lineage graph from raw events

The exercise gives you \`events.json\` — eight events exported from a small Kestrel Goods stack (including one failed run and one malformed event). You will write the three functions a lineage service performs on ingestion and query:

1. \`validate_event(event)\` → list of human-readable problems (empty list = valid).
2. \`lineage_edges(events)\` → sorted list of \`(input, output, job)\` tuples from valid events, using only runs whose **latest** event is \`COMPLETE\`.
3. \`downstream(edges, dataset)\` → set of every dataset reachable from \`dataset\` (the blast radius).

A dataset is written \`"namespace/name"\`, a job \`"namespace/name"\` too. In production you would use the OpenLineage client library and a backend such as Marquez (a ~1 GB Docker Compose stack, so optional on an 8 GB laptop); here the logic is pure Python so it runs in your browser.
`,
  },
  {
    type: 'exercise',
    exercise: {
      kind: 'python',
      id: 'p7-m4-l3-ex-lineage',
      title: 'Build a lineage graph from OpenLineage run events',
      difficulty: 'intermediate',
      tags: ['openlineage', 'python-json', 'lineage-graph'],
      prompt: md`
Read the provided \`events.json\` (a list of OpenLineage-style RunEvents) and implement:

- \`validate_event(event) -> list[str]\`. Return one message per problem. Required: \`eventTime\`, \`eventType\`, \`producer\`, \`schemaURL\`, \`run.runId\`, \`job.namespace\`, \`job.name\`. A missing field gives \`"missing <dotted.path>"\` (e.g. \`"missing job.name"\`). An \`eventType\` outside \`START, RUNNING, COMPLETE, ABORT, FAIL, OTHER\` gives \`"bad eventType <value>"\`. Every dataset in \`inputs\`/\`outputs\` needs \`namespace\` and \`name\`, otherwise \`"dataset missing namespace/name"\`.
- \`lineage_edges(events) -> list[tuple[str, str, str]]\`. Ignore invalid events. Group the valid events by \`run.runId\`, take each run's **latest** event by \`eventTime\` (ISO strings sort correctly), and keep the run only if that event is \`COMPLETE\`. For each kept run emit a tuple \`(input, output, job)\` for **every** input × output pair, where each value is \`"namespace/name"\`. Return the de-duplicated tuples sorted.
- \`downstream(edges, dataset) -> set[str]\`: every dataset reachable from \`dataset\` by following input→output edges (not including \`dataset\` itself). It must terminate even if the graph has a cycle.
`,
      files: { 'events.json': olEvents },
      starter: md`
import json

VALID_TYPES = {"START", "RUNNING", "COMPLETE", "ABORT", "FAIL", "OTHER"}

with open("events.json") as f:
    events = json.load(f)


def validate_event(event):
    """Return a list of problems (empty if the event is valid)."""
    return []  # TODO


def lineage_edges(events):
    """Return sorted, de-duplicated (input, output, job) tuples."""
    return []  # TODO


def downstream(edges, dataset):
    """Return every dataset reachable from dataset."""
    return set()  # TODO
`,
      hints: [
        'Write a tiny helper `get(d, "run.runId")` that walks a dotted path and returns None when a key is missing; reuse it for all required fields.',
        'For `lineage_edges`, first filter with `not validate_event(e)`, then build `latest = {}` mapping runId to the event with the greatest `eventTime`.',
        'Only runs where `latest[run]["eventType"] == "COMPLETE"` produce edges. Use a `set()` of `(i, o, job)` and return `sorted(...)`.',
        'For `downstream`, do a breadth-first search: keep a `seen` set and a stack; add each edge target when its source is in the stack.',
      ],
      solution: md`
import json

VALID_TYPES = {"START", "RUNNING", "COMPLETE", "ABORT", "FAIL", "OTHER"}

with open("events.json") as f:
    events = json.load(f)

REQUIRED = ["eventTime", "eventType", "producer", "schemaURL", "run.runId", "job.namespace", "job.name"]


def _get(d, path):
    cur = d
    for part in path.split("."):
        if not isinstance(cur, dict) or part not in cur or cur[part] in (None, ""):
            return None
        cur = cur[part]
    return cur


def validate_event(event):
    problems = []
    for path in REQUIRED:
        if _get(event, path) is None:
            problems.append("missing " + path)
    et = event.get("eventType")
    if et is not None and et not in VALID_TYPES:
        problems.append("bad eventType " + str(et))
    for ds in event.get("inputs", []) + event.get("outputs", []):
        if not ds.get("namespace") or not ds.get("name"):
            problems.append("dataset missing namespace/name")
    return problems


def _fqn(x):
    return x["namespace"] + "/" + x["name"]


def lineage_edges(events):
    latest = {}
    for e in events:
        if validate_event(e):
            continue
        rid = e["run"]["runId"]
        if rid not in latest or e["eventTime"] > latest[rid]["eventTime"]:
            latest[rid] = e
    edges = set()
    for e in latest.values():
        if e["eventType"] != "COMPLETE":
            continue
        job = _fqn(e["job"])
        for i in e.get("inputs", []):
            for o in e.get("outputs", []):
                edges.add((_fqn(i), _fqn(o), job))
    return sorted(edges)


def downstream(edges, dataset):
    seen, stack = set(), [dataset]
    while stack:
        cur = stack.pop()
        for i, o, _ in edges:
            if i == cur and o not in seen:
                seen.add(o)
                stack.append(o)
    seen.discard(dataset)
    return seen
`,
      solutionExplanation: md`
Three ideas are worth keeping. **Validation first**: the malformed event (no job name, no schemaURL) is rejected with specific messages, so ingestion can count and quarantine bad producers instead of corrupting the graph. **Latest event per run**: a run emits START then COMPLETE or FAIL; only the final state matters, which is why \`rpt_revenue\` (FAIL) contributes no edges. **Reachability with a seen-set**: the \`seen\` set both collects the blast radius and guarantees termination on cycles. Real backends such as Marquez do exactly this at scale, with a database instead of lists.
`,
      tests: [
        { name: 'valid events produce no problems', code: 'assert validate_event(events[1]) == [], "a complete, well-formed event must return []"' },
        { name: 'malformed event reports specific problems', code: 'p = validate_event(events[-1])\nassert "missing job.name" in p, p\nassert "missing schemaURL" in p, p' },
        { name: 'bad eventType is reported', code: 'import copy\ne = copy.deepcopy(events[1])\ne["eventType"] = "DONE"\nassert "bad eventType DONE" in validate_event(e)' },
        { name: 'dataset without name is reported', code: 'import copy\ne = copy.deepcopy(events[1])\ne["inputs"] = [{"namespace": "x"}]\nassert "dataset missing namespace/name" in validate_event(e)' },
        { name: 'edges ignore failed and malformed runs', code: 'got = lineage_edges(events)\nassert ("postgres://wh/marts.fct_orders", "postgres://wh/marts.rpt_revenue", "dbt/rpt_revenue") not in got, "FAIL run must not create edges"\nassert len(got) == 4, got' },
        { name: 'edges are exact and sorted', code: 'got = lineage_edges(events)\nassert got == sorted(got), "must be sorted"\nassert ("postgres://wh/staging.customers", "postgres://wh/marts.fct_orders", "dbt/fct_orders") in got, got' },
        { name: 'blast radius of the raw file', code: 'edges = lineage_edges(events)\nd = downstream(edges, "s3://kestrel-raw/orders/2026-11-02")\nassert d == {"postgres://wh/staging.orders", "postgres://wh/marts.fct_orders", "bi/dashboards/exec"}, d' },
        { name: 'downstream terminates on cycles and excludes start', code: 'e = [("a","b","j"),("b","a","j")]\nr = downstream(e, "a")\nassert r == {"b"}, r' },
      ],
    },
  },
];

export const olL3Refs: Reference[] = [
  { title: 'OpenLineage documentation', url: 'https://openlineage.io/docs/', publisher: 'LF AI & Data Foundation' },
  { title: 'OpenLineage object model', url: 'https://openlineage.io/docs/spec/object-model', publisher: 'LF AI & Data Foundation' },
  { title: 'Marquez project', url: 'https://marquezproject.ai/', publisher: 'Marquez Project' },
];

export const olLessonMeta: Omit<Lesson, 'blocks' | 'references'> = {
  id: 'p7-m4-l3-openlineage-lineage',
  title: 'Lineage with OpenLineage: Events, Graphs and Blast Radius',
  summary: 'Learn the OpenLineage run-event model and build a lineage graph and impact analysis from raw events.',
  minutes: 50,
  objectives: [
    'Explain jobs, runs and datasets and why lineage shortens incident response.',
    'Validate OpenLineage-style RunEvents and reject malformed producers.',
    'Derive a dataset lineage graph from the latest event of each successful run.',
    'Compute the downstream blast radius of a broken dataset.',
  ],
  commonMistakes: [
    'Building edges from every event, including START events and failed runs.',
    'Treating dataset names without their namespace as unique (two systems can both have a table called orders).',
    'Trusting events without validation, which lets one misconfigured producer pollute the whole graph.',
  ],
  troubleshooting: [
    { problem: 'The graph has duplicate edges after a retry', fix: 'Collapse edges into a set keyed by (input, output, job), or key runs by runId so redelivered events overwrite each other.' },
    { problem: 'Marquez shows no lineage for dbt/Airflow', fix: 'Check the OpenLineage transport URL in the integration config and that the job is actually emitting COMPLETE events (see the producer logs).' },
  ],
};
