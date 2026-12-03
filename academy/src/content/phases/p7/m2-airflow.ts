import type { Module } from '../../types';
import { md } from './md';

/* ------------------------------------------------------------------ */
/* Module 2 — Orchestration with Apache Airflow 3.x                    */
/* ------------------------------------------------------------------ */

export const m2Airflow: Module = {
  id: 'p7-m2-airflow',
  title: 'Workflow Orchestration with Apache Airflow 3.x',
  summary:
    'Move beyond fragile cron jobs with Apache Airflow 3.x: understand the Airflow 3 architecture, author TaskFlow DAGs with dynamic mapping, trigger pipelines on data Assets, run safe backfills, and build idempotent, retry-resilient, unit-tested tasks.',
  objectives: [
    'Explain why data pipelines outgrow cron and what a workflow orchestrator manages (dependencies, retries, state, backfills, observability).',
    'Describe the Apache Airflow 3.x architecture (API Server, Scheduler, DAG Processor, Triggerer, Executor, Task Execution API, Metadata DB) and run Airflow locally within an 8 GB memory budget.',
    'Author modern Airflow 3 pipelines using the TaskFlow API (`@dag`, `@task`, `.expand()`) while respecting XCom size limits.',
    'Schedule workflows with both time-based data intervals (`logical_date`) and Airflow 3 data-aware Assets (`Asset`, `@asset`, `outlets`), and plan safe backfills with reprocess policies.',
    'Engineer idempotent tasks with exponential-backoff retries, execution timeouts, failure callbacks, secrets backends, and automated `DagBag` + unit tests.',
  ],
  lessons: [
    /* ================================================================ */
    /* L1 — Why orchestration, Airflow 3 architecture, DAGs & TaskFlow  */
    /* ================================================================ */
    {
      id: 'p7-m2-l1-why-orchestration-dags-taskflow',
      title: 'Why Orchestration, Airflow 3.x Architecture, and the TaskFlow API',
      summary:
        'See why cron collapses as pipelines grow, map every component of Apache Airflow 3.x, build TaskFlow DAGs with dynamic task mapping and safe XCom usage, and run Airflow lightly on macOS and Linux.',
      minutes: 60,
      tier: 'container',
      objectives: [
        'Contrast cron with an orchestrator and identify when NOT to deploy Airflow.',
        'Trace how Airflow 3.x components (Scheduler, DAG Processor, API Server, Triggerer, Executor, Task Execution API) work together.',
        'Model a pipeline as a Directed Acyclic Graph (DAG) and compute parallel execution waves with cycle detection.',
        'Write TaskFlow API pipelines (`@dag`, `@task`, `.expand()`) and avoid overloading XComs with large payloads.',
        'Start a lightweight local Airflow 3 environment on macOS (Apple Silicon) and an 8 GB Linux laptop.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## The problem: why cron breaks down

In Module 1, you packaged ShopFlow's **orders loader** into a clean Docker container. Now the team needs it to run every morning, followed by three more steps:

1. Extract yesterday's orders from the REST API into staging.
2. Extract yesterday's payments from Stripe in parallel.
3. Once **both** extractions finish, run a dbt transformation to build \`mart_daily_revenue\`.
4. After the mart builds, run data quality checks and notify Finance if anything looks wrong.

The tempting shortcut is **cron** — the Unix time-based job scheduler:

\`\`\`cron
0 2 * * * docker run shopflow/extract-orders:1.4
5 2 * * * docker run shopflow/extract-payments:1.4
30 2 * * * docker run shopflow/dbt-build:1.4
50 2 * * * docker run shopflow/quality-checks:1.4
\`\`\`

For the first week this looks fine. Then reality hits:

- **Blind timing guesses.** On Black Friday, \`extract-orders\` takes 45 minutes instead of 10. At 02:30, \`dbt-build\` fires anyway on half-loaded data and publishes wrong revenue to the CEO's dashboard.
- **No retry memory.** Stripe returns HTTP 503 for 90 seconds at 02:05. Cron logs the error into a local file nobody reads and waits until tomorrow.
- **Painful backfills.** A bug is discovered in last week's discount logic. Re-running seven historical days in the right dependency order means writing a throwaway bash loop by hand.
- **Zero visibility.** Nobody can answer "which step failed at 03:12, how long did it run, and which downstream tables are now stale?" without SSHing into a server and grepping logs.

A **workflow orchestrator** — Apache Airflow being the industry standard — replaces guesswork with an explicit **dependency graph**, a **state database** tracking every run and task attempt, automatic **retries and alerts**, a **UI/API** for inspecting logs and re-running failed branches, and first-class **backfills**.

### When NOT to use Airflow

Airflow is a **batch and event-driven workflow orchestrator**, not a hammer for every problem:

- **Sub-second streaming.** Airflow schedules tasks on the order of seconds to minutes. For millisecond event processing, use Kafka + Flink / Spark Structured Streaming (Phase 5).
- **Heavy data processing inside Airflow workers.** Airflow should *trigger and coordinate* work (SQL in Postgres/Snowflake, Spark jobs, containerized scripts), not crunch 50 GB DataFrames inside the scheduler or tiny worker pods.
- **A single script on one server.** If you truly have one independent backup script that never chains into anything else, a \`systemd\` timer or cron job with a webhook on failure is simpler and consumes zero extra RAM.
`,
        },
        {
          type: 'text',
          md: md`
## DAGs: modeling pipelines as graphs

Airflow represents every workflow as a **DAG** — a **Directed Acyclic Graph**:

- **Nodes** are **tasks** (one unit of work: extract a table, run a SQL query, execute a container).
- **Directed edges** (\`A >> B\`) mean "task \`B\` may only start after task \`A\` succeeds."
- **Acyclic** means **no loops**: if \`A\` waits for \`B\` and \`B\` waits for \`A\`, neither can ever start. Airflow rejects cyclic graphs during parsing.

Because a DAG expresses *only* real data dependencies, independent tasks automatically run in **parallel waves**. In ShopFlow's pipeline, \`extract_orders\` and \`extract_payments\` have zero upstream dependencies, so they form **Wave 0** and run simultaneously. \`build_mart\` depends on both, so it waits for **Wave 1**. \`quality_gate\` and \`export_finance_csv\` depend on \`build_mart\`, so they run together in **Wave 2**.

\`\`\`mermaid
flowchart LR
  EO["extract_orders<br/>(Wave 0)"] --> BM["build_mart<br/>(Wave 1)"]
  EP["extract_payments<br/>(Wave 0)"] --> BM
  BM --> QG["quality_gate<br/>(Wave 2)"]
  BM --> EX["export_finance_csv<br/>(Wave 2)"]
\`\`\`

Under the hood, the scheduler computes execution order using **topological sort** (most commonly **Kahn's algorithm**): count each task's unfinished upstream dependencies (*in-degree*), launch every task whose in-degree is \`0\`, decrement the in-degree of its downstream neighbours when it finishes, and repeat. If any tasks remain with in-degree \`> 0\` when the ready queue is empty, the graph has a **cycle**.

## Apache Airflow 3.x architecture

Apache Airflow 3.x (released in 2025) brought the biggest architectural clean-up in Airflow's history. If you read older tutorials from Airflow 2.x, watch for the key differences:

| Component | Role in Airflow 3.x | What changed from Airflow 2.x |
|---|---|---|
| **Metadata Database** | PostgreSQL (SQLite only for tiny local tests) storing DAG state, task instances, asset events, connections, and variables. | Workers **no longer connect directly** to the Metadata DB! |
| **API Server** (\`airflow api-server\`) | Serves the React Web UI, the public REST API, and the internal **Task Execution API**. | Replaced the legacy Flask \`webserver\` process. |
| **DAG Processor** | Parses Python files in \`dags/\` in an isolated process and writes serialized DAG definitions to the DB. | Separated from the scheduler by default so bad DAG code cannot stall scheduling. |
| **Scheduler** | Reads serialized DAGs, watches schedules and Asset events, resolves dependencies, and hands ready task instances to the Executor. | Lighter and faster now that parsing is decoupled. |
| **Executor & Workers** | Runs the actual tasks (\`LocalExecutor\` for one machine, \`CeleryExecutor\` or \`KubernetesExecutor\` for clusters). | Tasks talk back to Airflow strictly via the HTTP **Task Execution API**, improving security and enabling non-Python/remote SDK workers. |
| **Triggerer** | AsyncIO daemon running **deferrable operators** (e.g., waiting for a file in S3 or a BigQuery job) without tying up worker slots. | Same role, now even more standard for cloud sensors. |

\`\`\`mermaid
flowchart TB
  DAGS["dags/*.py<br/>(Git repo)"] --> PARSER["DAG Processor<br/>(parses Python)"]
  PARSER --> DB[("Metadata DB<br/>(PostgreSQL)")]
  SCHED["Scheduler<br/>(DAG runs, Assets, Backfills)"] <--> DB
  API["API Server<br/>(UI + REST + Task Execution API)"] <--> DB
  TRIG["Triggerer<br/>(AsyncIO deferrable sensors)"] <--> API
  SCHED --> EXEC["Executor<br/>(Local / Celery / Kubernetes)"]
  EXEC --> W["Task Workers<br/>(isolated processes/pods)"]
  W -- "HTTP Task Execution API<br/>(no direct DB access)" --> API
\`\`\`

Why does removing direct Metadata DB access from workers matter at work? In Airflow 2.x, any data engineer's Python task could accidentally (or maliciously) run raw SQL against Airflow's own database, or open thousands of Postgres connections and crash the scheduler. In Airflow 3.x, tasks talk only through the **Task Execution API**, so worker credentials stay tightly scoped and the database connection pool stays calm.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m2-l1-q1',
              prompt:
                'In Apache Airflow 3.x, how do running task workers communicate state updates, XComs, and connection lookups back to Airflow?',
              options: [
                'By opening a direct SQL connection to the PostgreSQL Metadata Database',
                'Through the HTTP Task Execution API served by the API Server',
                'By writing pickle files into the `dags/` directory',
                'Through a mandatory ZooKeeper quorum',
              ],
              answer: 1,
              explanation:
                'Airflow 3.x removed direct Metadata DB access from task workers. Workers communicate exclusively over HTTP via the Task Execution API, improving security isolation and connection-pool stability.',
              tags: ['airflow-architecture'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m2-l1-q2',
              prompt:
                'Airflow is the right execution engine for sub-second streaming aggregations and for crunching 50 GB pandas DataFrames directly inside the Scheduler process.',
              answer: false,
              explanation:
                'Airflow is a workflow orchestrator for batch and event-driven pipelines (seconds to hours), not a sub-second stream processor or compute engine. Heavy transforms should be pushed to SQL warehouses, Spark, DuckDB, or dedicated container workers.',
              tags: ['airflow-fundamentals'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-dag-topo-waves',
            title: 'Build a mini DAG scheduler with cycle detection',
            difficulty: 'intermediate',
            tags: ['airflow-dags', 'topological-sort', 'python-graphs'],
            prompt: md`
Before Airflow can run a DAG, it verifies that every referenced upstream task exists, checks that there are no dependency cycles, and determines which tasks can run in parallel.

Implement \`plan_dag_waves(dependencies)\`:

- \`dependencies\`: dict mapping each \`task_id\` (str) to a list (or set) of upstream \`task_id\`s that must succeed before it runs. Example: \`{"extract_orders": [], "extract_payments": [], "build_mart": ["extract_orders", "extract_payments"]}\`.
- **Missing upstream check:** If any task lists an upstream ID that is **not** a key in \`dependencies\`, raise \`ValueError\` with a message containing \`"unknown upstream"\`.
- **Wave scheduling (Kahn's algorithm):**
  - Wave 0 contains all tasks with 0 upstream dependencies.
  - Each subsequent wave contains all tasks whose upstream dependencies all appeared in earlier waves.
  - Sort task IDs **alphabetically** within every wave so execution order is deterministic.
- **Cycle detection:** If any tasks cannot be scheduled (including a self-loop \`"a": ["a"]\`), raise \`ValueError\` with a message containing \`"cycle"\`.
- Return \`list[list[str]]\` (an empty dict returns \`[]\`).
`,
            starter: md`
def plan_dag_waves(dependencies):
    """Return parallel execution waves using Kahn's algorithm, or raise ValueError."""
    # 1. Validate that every upstream exists as a key in dependencies.
    # 2. Compute in-degree and downstream adjacency lists.
    # 3. Repeatedly peel off all tasks with in-degree 0 (sorted) as one wave.
    # 4. If scheduled count < len(dependencies), raise ValueError("cycle detected ...").
    return []


shopflow = {
    "extract_orders": [],
    "extract_payments": [],
    "build_mart": ["extract_orders", "extract_payments"],
    "quality_gate": ["build_mart"],
    "export_finance": ["build_mart"],
}
print(plan_dag_waves(shopflow))
`,
            solution: md`
def plan_dag_waves(dependencies):
    """Return parallel execution waves using Kahn's algorithm, or raise ValueError."""
    if not dependencies:
        return []

    in_degree = {}
    downstream = {task: [] for task in dependencies}

    for task, upstreams in dependencies.items():
        unique_upstreams = set(upstreams)
        for up in unique_upstreams:
            if up not in dependencies:
                raise ValueError(f"Task {task!r} references unknown upstream {up!r}")
            downstream[up].append(task)
        in_degree[task] = len(unique_upstreams)

    ready = sorted(task for task, deg in in_degree.items() if deg == 0)
    waves = []
    scheduled = 0

    while ready:
        waves.append(ready)
        scheduled += len(ready)
        next_ready = []
        for task in ready:
            for child in downstream[task]:
                in_degree[child] -= 1
                if in_degree[child] == 0:
                    next_ready.append(child)
        ready = sorted(next_ready)

    if scheduled != len(dependencies):
        stuck = sorted(task for task, deg in in_degree.items() if deg > 0)
        raise ValueError(f"DAG cycle detected involving tasks: {stuck}")

    return waves


shopflow = {
    "extract_orders": [],
    "extract_payments": [],
    "build_mart": ["extract_orders", "extract_payments"],
    "quality_gate": ["build_mart"],
    "export_finance": ["build_mart"],
}
print(plan_dag_waves(shopflow))
`,
            tests: [
              {
                name: 'Schedules ShopFlow diamond DAG into 3 parallel waves',
                code: md`
_dag = {
    "extract_orders": [],
    "extract_payments": [],
    "build_mart": ["extract_orders", "extract_payments"],
    "quality_gate": ["build_mart"],
    "export_finance": ["build_mart"],
}
_got = plan_dag_waves(_dag)
assert _got == [
    ["extract_orders", "extract_payments"],
    ["build_mart"],
    ["export_finance", "quality_gate"],
], f"Expected 3 sorted waves, got {_got}"
`,
              },
              {
                name: 'Handles duplicate upstream entries and empty DAG cleanly',
                code: md`
assert plan_dag_waves({}) == [], "Empty DAG should return []"
_dup = {"a": [], "b": ["a", "a"], "c": ["a", "b"]}
assert plan_dag_waves(_dup) == [["a"], ["b"], ["c"]], "Duplicate upstream edges should be deduplicated"
`,
              },
              {
                name: 'Raises ValueError on cycles and self-loops',
                code: md`
for _cyclic in [
    {"a": ["b"], "b": ["a"]},
    {"start": [], "x": ["start", "z"], "y": ["x"], "z": ["y"]},
    {"self_loop": ["self_loop"]},
]:
    try:
        plan_dag_waves(_cyclic)
        assert False, f"Expected ValueError for cycle {_cyclic}"
    except ValueError as exc:
        assert "cycle" in str(exc).lower(), f"Message should mention cycle, got: {exc}"
`,
              },
              {
                name: 'Raises ValueError when an upstream task is missing',
                code: md`
try:
    plan_dag_waves({"build_mart": ["extract_orders"]})
    assert False, "Expected ValueError for unknown upstream"
except ValueError as exc:
    assert "unknown upstream" in str(exc).lower(), f"Message should mention unknown upstream, got: {exc}"
`,
              },
            ],
            hints: [
              'Deduplicate each task\'s upstream list with `set(upstreams)` so a repeated dependency does not inflate its in-degree.',
              'Before starting the loop, check `if up not in dependencies: raise ValueError(...)` and append `task` to `downstream[up]`.',
              'Collect all tasks with `in_degree[t] == 0`, sort them, append them as a wave, and decrement `in_degree[child]` for each child of every task in the wave to build the next wave.',
              'After the loop finishes, if the number of scheduled tasks is less than `len(dependencies)`, at least one cycle blocked the remaining tasks — raise `ValueError("cycle detected...")`.',
            ],
            solutionExplanation: md`
Kahn's algorithm models exactly how an orchestrator schedules parallel layers:

1. Deduplicating upstream lists prevents a double-listed dependency (\`["a", "a"]\`) from leaving \`in_degree\` stuck at \`1\`.
2. Peeling off **all** zero-in-degree tasks at once (instead of one at a time) exposes maximum parallelism: \`extract_orders\` and \`extract_payments\` run concurrently in Wave 0.
3. Any task inside (or downstream of) a cycle can never reach \`in_degree == 0\`, so comparing \`scheduled != len(dependencies)\` catches every cycle, including self-loops, in $O(V + E)$ linear time.
`,
          },
        },
        {
          type: 'text',
          md: md`
## Operators vs the TaskFlow API (\`@dag\`, \`@task\`)

Historically, Airflow pipelines were wired with verbose **Operators** (\`PythonOperator\`, \`BashOperator\`) and manual \`ti.xcom_push\` / \`ti.xcom_pull\` calls. In Airflow 3.x, the **TaskFlow API** (imported from \`airflow.sdk\`) is the idiomatic way to author Python workflows:

\`\`\`python
from datetime import datetime, timedelta
from airflow.sdk import CronDataIntervalTimetable, dag, task

@dag(
    dag_id="shopflow_orders_daily",
    # Explicit data-interval timetable: each run owns one complete day [00:00, next 00:00).
    # (A bare "@daily" string would use CronTriggerTimetable in Airflow 3: see Lesson 2.)
    schedule=CronDataIntervalTimetable("0 0 * * *", timezone="UTC"),
    start_date=datetime(2026, 1, 1),
    catchup=False,
    default_args={
        "retries": 3,
        "retry_delay": timedelta(minutes=2),
        "retry_exponential_backoff": True,
    },
    tags=["shopflow", "orders"],
)
def shopflow_orders_daily():
    @task
    def list_channels() -> list[str]:
        return ["web", "mobile", "marketplace"]

    @task
    def extract_channel(channel: str, logical_date=None) -> str:
        # With CronDataIntervalTimetable, logical_date is the START of the day being processed
        run_day = logical_date.strftime("%Y-%m-%d")
        # Write Parquet to object storage (S3, a local RustFS, or a shared volume)
        uri = f"s3://shopflow-bronze/orders/dt={run_day}/channel={channel}.parquet"
        print(f"Extracted {channel} for {run_day} -> {uri}")
        return uri

    @task
    def load_warehouse(uris: list[str]) -> dict:
        print(f"Loading {len(uris)} Parquet files into Postgres staging")
        return {"files_loaded": len(uris)}

    channels = list_channels()
    # Dynamic Task Mapping: fans out 1 parallel task instance per channel at runtime!
    bronze_uris = extract_channel.expand(channel=channels)
    load_warehouse(bronze_uris)

shopflow_orders_daily()
\`\`\`

Look at what TaskFlow gives you automatically:

- **Implicit dependencies and XComs.** Passing \`bronze_uris\` into \`load_warehouse(bronze_uris)\` creates the DAG edge *and* passes the return value through **XCom** (Cross-Communication).
- **Dynamic Task Mapping (\`.expand()\`).** When the number of inputs is only known at runtime (e.g., 3 channels today, 12 country feeds next month), \`.expand()\` dynamically spawns one mapped task instance per list element in parallel.
- **Traditional Operators still have a home.** When you want to run a container (\`DockerOperator\` / \`KubernetesPodOperator\`), execute a SQL file (\`SQLExecuteQueryOperator\`), or trigger dbt, traditional provider operators mix seamlessly with \`@task\` functions using \`>>\`.

### XCom limits: pass pointers, not data

**XCom** stores serialized task return values inside the Airflow Metadata Database (JSON by default). It was built for **tiny metadata** — a file URI, a row count, a partition date, a batch ID — typically a few kilobytes.

Never return a 500 MB pandas DataFrame or raw JSON list of 200,000 orders from an \`@task\`. You will bloat the Metadata Database, blow past Postgres/MySQL row limits, and slow down the API Server for the entire company. Write the data to **object storage** (S3, GCS, or a local RustFS) or a **staging table**, and return only the **URI or partition key** through XCom.

### Top-level DAG code runs every 30 seconds!

The DAG Processor re-imports every Python file in \`dags/\` every ~30 seconds to discover new or edited DAGs. Any code sitting at **module top level** (outside a \`@task\` function) executes on every parse cycle! Never make database queries, HTTP calls, or \`Variable.get()\` calls at top level — put them *inside* \`@task\` functions.
`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Never put API calls or `datetime.now()` at the top level of a DAG file',
          md: md`
Two classic DAG-parsing disasters:
1. Calling \`requests.get(...)\` or \`Variable.get(...)\` outside a \`@task\` hits the external API or Metadata DB every 30 seconds per file, even when no DAG is running.
2. Setting \`start_date=datetime.now()\` shifts the start date forward on every parse so the scheduler never catches up to a completed interval. Always use a **fixed, static \`start_date\`** (e.g. \`datetime(2026, 1, 1)\`).
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m2-l1-q3',
              prompt:
                'An `@task` extracts 800,000 order rows (~250 MB) for a downstream transformation task. What should it return via XCom?',
              options: [
                'The entire pandas DataFrame directly',
                'A list of 800,000 Python dicts',
                'The object-storage URI (e.g. `s3://shopflow-bronze/orders/dt=2026-11-29.parquet`) and row count',
                'A base64-encoded CSV string',
              ],
              answer: 2,
              explanation:
                'XComs live in Airflow\'s Metadata Database and are designed for small metadata pointers (URIs, partition keys, counts). Large datasets belong in object storage or staging tables.',
              tags: ['airflow-xcom', 'airflow-taskflow'],
            },
            {
              kind: 'fill',
              id: 'p7-m2-l1-q4',
              prompt: md`In the TaskFlow API, calling \`extract_channel.___(channel=channels)\` dynamically spawns one parallel task instance for each element in \`channels\` at runtime.`,
              answers: [['expand']],
              explanation:
                '`.expand()` enables Dynamic Task Mapping, turning a runtime list into parallel mapped task instances without hard-coding a static `for` loop at DAG parse time.',
              tags: ['airflow-taskflow'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Running Airflow 3.x locally without melting an 8 GB laptop

The official Airflow Docker Compose file spins up 6+ containers (Postgres, Redis, API Server, Scheduler, DAG Processor, Triggerer, Celery Worker) and wants **4–6 GB of RAM**. That works on a 16 GB MacBook Air, but chokes an 8 GB Ryzen 3 Linux laptop. Pick the option that matches your machine:

| Setup | RAM used | Best for | Pros / Cons |
|---|---|---|---|
| **\`airflow standalone\`** (Python venv) | ~0.8–1.2 GB | **8 GB Linux laptop** & quick DAG authoring | Single command, zero Docker overhead, uses SQLite by default. Not for multi-worker concurrency tests. |
| **Slim Docker Compose** (\`LocalExecutor\` + Postgres) | ~2.0–2.5 GB | **16 GB MacBook Air** (or 8 GB Linux with browser tabs closed) | Real PostgreSQL metadata DB, matches production closely, no Celery/Redis bloat. |
| **Astro CLI** (\`astro dev start\`) | ~2.5–3.5 GB | **16 GB MacBook Air** | Official Astronomer local dev CLI: live-reloads \`dags/\`, pre-wires Postgres + Airflow 3 in one command. |

### Lightweight setup: \`airflow standalone\` (macOS Apple Silicon & Ubuntu/Debian Linux)

\`\`\`bash
# Works identically on macOS and Linux (requires Python 3.12 and uv)
mkdir -p ~/airflow-lab && cd ~/airflow-lab
uv venv .venv && source .venv/bin/activate

AIRFLOW_VERSION=3.4.0  # current stable on 2026-12-03; check the release notes for newer
PYTHON_VERSION="$(python -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')"
CONSTRAINT_URL="https://raw.githubusercontent.com/apache/airflow/constraints-\${AIRFLOW_VERSION}/constraints-\${PYTHON_VERSION}.txt"
uv pip install "apache-airflow==\${AIRFLOW_VERSION}" --constraint "\${CONSTRAINT_URL}"

export AIRFLOW_HOME="$PWD/airflow_home"
export AIRFLOW__CORE__LOAD_EXAMPLES=False
airflow standalone
# UI opens at http://127.0.0.1:8080 (check terminal output for generated admin password)
\`\`\`

### Slim Docker Compose (\`LocalExecutor\`, capped at 2.5 GB total)

For the \`airflow-etl\` project, run just **two** containers — \`postgres:17-alpine\` (\`512m\`) and \`apache/airflow:3.4.0-python3.12\` (\`2g\`) running \`airflow standalone\` against Postgres (\`AIRFLOW__CORE__EXECUTOR=LocalExecutor\`, \`AIRFLOW__CORE__PARALLELISM=4\`). When finished studying:

\`\`\`bash
# Stop standalone: Ctrl+C in terminal (zero lingering daemons!)
# Stop Compose stack and reclaim memory:
docker compose down        # keeps Postgres volume
docker compose down -v     # clean reset
# macOS Colima users:
colima stop
\`\`\`

## How data teams use this at work

At ShopFlow, Airflow runs on a managed service (Amazon MWAA, Cloud Composer, or Astronomer Astro) or Kubernetes. Engineers never click around in production to edit pipelines: every DAG is Python code reviewed in a Pull Request, validated by CI tests (Lesson 3), and synced automatically from \`main\`. Heavy tasks execute as isolated Docker images via \`KubernetesPodOperator\` or push SQL into Postgres/Snowflake/dbt — Airflow stays lean, focused strictly on **what runs when, in what order, and what happens when it fails**.
`,
        },
      ],
      commonMistakes: [
        'Returning large pandas DataFrames or thousands of records through XCom instead of writing to storage and passing a URI.',
        'Making database connections, HTTP calls, or `Variable.get()` calls at top-level module scope, hammering external systems on every 30-second DAG parse.',
        'Using `start_date=datetime.now()`, which keeps moving the DAG start time forward so scheduled runs never trigger.',
        'Running the full 7-container Celery + Redis Airflow Docker Compose template on an 8 GB laptop and hitting OOM thrashing instead of using `airflow standalone` or a 2-container `LocalExecutor` stack.',
        'Putting heavy compute directly inside Airflow scheduler/worker containers instead of delegating to SQL engines, Spark, or isolated container jobs.',
      ],
      troubleshooting: [
        {
          problem: 'My new DAG file in `dags/` does not appear in the Airflow UI.',
          fix: 'Run `python dags/my_dag.py` and `airflow dags list-import-errors` to inspect syntax or import errors. Make sure the file actually invokes the `@dag`-decorated function at the bottom (`my_dag()`) and that `AIRFLOW__CORE__DAGS_FOLDER` points to your directory.',
        },
        {
          problem: '`airflow standalone` fails to install with dependency conflicts.',
          fix: 'Always pass the official Airflow constraints URL matching your exact Airflow and Python minor version (`constraints-3.12.txt`). Without constraints, transitive packages like SQLAlchemy or Pydantic often conflict.',
        },
        {
          problem: 'Airflow containers exit with code 137 on the 8 GB Linux laptop.',
          fix: 'Switch from CeleryExecutor to `LocalExecutor` (or native `airflow standalone`), set `AIRFLOW__CORE__PARALLELISM=4` and `AIRFLOW__CORE__LOAD_EXAMPLES=False`, and cap container limits (`512m` Postgres + `2g` Airflow).',
        },
      ],
      references: [
        { title: 'Apache Airflow Documentation — Architecture Overview', url: 'https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/overview.html', publisher: 'Apache Software Foundation' },
        { title: 'Apache Airflow — TaskFlow API Tutorial', url: 'https://airflow.apache.org/docs/apache-airflow/stable/tutorial/taskflow.html', publisher: 'Apache Software Foundation' },
        { title: 'Apache Airflow — Dynamic Task Mapping', url: 'https://airflow.apache.org/docs/apache-airflow/stable/authoring-and-scheduling/dynamic-task-mapping.html', publisher: 'Apache Software Foundation' },
        { title: 'Apache Airflow — Best Practices (Top-level code)', url: 'https://airflow.apache.org/docs/apache-airflow/stable/best-practices.html', publisher: 'Apache Software Foundation' },
      ],
    },

    /* ================================================================ */
    /* L2 — Scheduling, Data-Aware Assets, and First-Class Backfills    */
    /* ================================================================ */
    {
      id: 'p7-m2-l2-scheduling-assets-backfills',
      title: 'Scheduling, Data-Aware Assets, and Safe Backfills',
      summary:
        'Master Airflow 3 data intervals (`logical_date`), replace fragile cron offsets with data-aware `@asset` and `Asset` scheduling, and plan deterministic historical backfills with Airflow 3 reprocess policies.',
      minutes: 60,
      tier: 'browser',
      objectives: [
        'Explain data intervals (`data_interval_start`, `data_interval_end`, `logical_date`), the difference between Airflow 3\'s default `CronTriggerTimetable` and a `CronDataIntervalTimetable`, and why a data-interval daily run for Monday starts at Tuesday 00:00 UTC.',
        'Decouple producer and consumer DAGs with Airflow 3 `Asset` URIs, `@asset`, `outlets`, and `AND`/`OR` asset trigger rules.',
        'Use Airflow 3 first-class Backfills (`airflow backfill create`) and predict how `reprocess_behavior` (`none`, `failed`, `completed`) handles existing runs.',
        'Build Python simulators for both an Asset trigger scheduler and a Backfill planner.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Time-based scheduling: trigger timetables vs data-interval timetables

The single most confusing surprise for every Airflow beginner is **when** a scheduled DAG runs, and **which day** its \`logical_date\` names. The answer depends on the *timetable* behind your \`schedule\`, and Airflow 3 changed the default.

**Airflow 3 default: \`CronTriggerTimetable\`.** A bare cron string or preset (\`schedule="@daily"\`, \`"0 2 * * *"\`) behaves like cron itself: the run is created at the tick, \`logical_date\` is the tick time, and \`data_interval_start == data_interval_end\` (a zero-width interval). The official docs call this out: the config switch \`[scheduler] create_cron_data_intervals\` defaults to \`False\`. So with \`schedule="@daily"\`, the run that starts at \`2026-11-30 00:00 UTC\` has \`logical_date = 2026-11-30 00:00 UTC\`. If your task then loads "the day of \`logical_date\`", it loads a day that has only just begun.

**Data-interval timetables: \`CronDataIntervalTimetable\`.** When each run must own one complete, contiguous window, choose it explicitly (or flip the config to \`True\` for every cron string):

\`\`\`python
from airflow.sdk import CronDataIntervalTimetable, dag

@dag(schedule=CronDataIntervalTimetable("0 0 * * *", timezone="UTC"))
def shopflow_orders_daily(): ...
\`\`\`

Now the run for **2026-11-29** cannot execute at \`2026-11-29 00:00 UTC\`: you cannot summarise a day at the *start* of that day, because those orders have not happened yet. Airflow schedules **at the end of the data interval**:

- \`data_interval_start\`: \`2026-11-29 00:00:00 UTC\` (inclusive lower bound)
- \`data_interval_end\`: \`2026-11-30 00:00:00 UTC\` (exclusive upper bound; also when the run actually kicks off)
- \`logical_date\`: \`2026-11-29 00:00:00 UTC\` (the start of the window; this replaced the deprecated \`execution_date\`, which is gone in Airflow 3)

| | \`CronTriggerTimetable\` (Airflow 3 default for cron strings) | \`CronDataIntervalTimetable\` |
|---|---|---|
| Run starts at | the cron tick | the end of the interval (the next tick) |
| \`logical_date\` | the tick time | the start of the interval |
| \`data_interval_start\` / \`_end\` | both equal the tick time | previous tick / this tick |
| Best for | "do X at 02:00" (reports, syncs, maintenance) | "process the window that just closed" (daily partitions, backfills by day) |

Rule of thumb: if the task body contains a \`WHERE ts >= data_interval_start AND ts < data_interval_end\` filter, you want a data-interval timetable (or a trigger timetable with an explicit \`interval=\`, see Lesson 2's deepening below). If the body simply does "something at a time", the default is right. Whichever you pick, **read the first run's context in the UI** (Dag Run details) before trusting it.

In your SQL queries, always filter with half-open bounds using the interval rather than \`CURRENT_DATE\`:

\`\`\`sql
WHERE order_ts >= '{{ data_interval_start }}'
  AND order_ts <  '{{ data_interval_end }}'
\`\`\`

Using half-open bounds \`[start, end)\` guarantees two critical properties: an order at exact midnight \`2026-11-30 00:00:00\` belongs to November 30 (never double-counted), and re-running November 29 six months later reads the **exact same slice of data**.

### \`catchup=False\` by default in Airflow 3

If you deploy a DAG with \`start_date=datetime(2026, 1, 1)\` on November 30, should Airflow immediately launch 333 historical runs? In Airflow 2, \`catchup\` defaulted to \`True\` and frequently flooded clusters on first deploy. **Airflow 3 changed the default to \`catchup=False\`**, so only the latest interval runs unless you explicitly enable catchup or launch a controlled backfill.
`,
        },
        {
          type: 'text',
          md: md`
## Data-aware scheduling with Airflow 3 Assets

Time-based schedules work great for the **entry point** of a pipeline (e.g., pulling from Stripe every hour). They fall apart when chaining **separate DAGs** owned by different teams:

- Team A's \`ingest_orders\` DAG runs at 02:00 and usually finishes by 02:18.
- Team B's \`build_finance_marts\` DAG needs \`bronze.orders\` *and* \`bronze.payments\`, so Team B guesses \`schedule="0 3 * * *"\` (03:00).
- On normal days, Finance waits 42 wasted minutes. On peak days when \`ingest_orders\` finishes at 03:15, Finance gets stale numbers.

**Airflow 3 Assets** (which evolved from Airflow 2's \`Dataset\` feature) make data itself a first-class scheduling primitive. An \`Asset\` is identified by a URI such as \`postgres://warehouse/bronze/orders\` or \`s3://shopflow-lake/bronze/orders\`.

\`\`\`python
from airflow.sdk import Asset, dag, task

BRONZE_ORDERS = Asset("postgres://warehouse/bronze/orders")
BRONZE_PAYMENTS = Asset("postgres://warehouse/bronze/payments")

@dag(dag_id="ingest_orders", schedule="@daily")
def ingest_orders():
    @task(outlets=[BRONZE_ORDERS])
    def load_orders(logical_date=None):
        # Load partition idempotently; on success Airflow emits an AssetEvent!
        print(f"Loaded bronze.orders for {logical_date}")

    load_orders()

# Consumer DAG: triggers ONLY after BOTH assets emit new events since its last run!
@dag(
    dag_id="build_finance_marts",
    schedule=(BRONZE_ORDERS & BRONZE_PAYMENTS),  # AND condition (use | for OR)
)
def build_finance_marts():
    @task
    def run_dbt_marts():
        print("Running dbt build --select marts.finance+")

    run_dbt_marts()

ingest_orders()
build_finance_marts()
\`\`\`

Airflow 3 also adds the concise **\`@asset\` decorator** for single-task asset-centric definitions (similar to Dagster's software-defined assets):

\`\`\`python
from airflow.sdk import asset

@asset(uri="postgres://warehouse/silver/orders_clean", schedule=BRONZE_ORDERS)
def orders_clean():
    print("Cleaning bronze.orders -> silver.orders_clean")
\`\`\`

\`\`\`mermaid
flowchart LR
  D1["DAG: ingest_orders<br/>(@daily)"] -- "emits AssetEvent" --> A1(["Asset:<br/>bronze/orders"])
  D2["DAG: ingest_payments<br/>(@daily)"] -- "emits AssetEvent" --> A2(["Asset:<br/>bronze/payments"])
  A1 --> GATE{"Asset Trigger<br/>orders & payments"}
  A2 --> GATE
  GATE -. "both updated!" .-> D3["DAG: build_finance_marts<br/>(zero cron guesswork)"]
\`\`\`

Notice the boolean logic:
- **\`BRONZE_ORDERS & BRONZE_PAYMENTS\`** (equivalent to \`schedule=[BRONZE_ORDERS, BRONZE_PAYMENTS]\` or \`mode="all"\`): the consumer waits until **every** listed asset has received at least one new event since the consumer's previous run.
- **\`BRONZE_ORDERS | BRONZE_PAYMENTS\`** (\`mode="any"\`): the consumer triggers as soon as **any** listed asset receives a new event (useful for an alerting or search-index DAG that refreshes on every update).

Let's implement Airflow's Asset trigger engine so the semantics are crystal clear.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m2-l2-q1',
              prompt:
                'A DAG using `CronDataIntervalTimetable("0 0 * * *", timezone="UTC")` starts running at `2026-11-30 00:00:00 UTC`. What is its `logical_date` (and `data_interval_start`)?',
              options: [
                '`2026-11-30 00:00:00 UTC`',
                '`2026-11-29 00:00:00 UTC`',
                '`2026-12-01 00:00:00 UTC`',
                'Whatever `datetime.now()` returns inside the task',
              ],
              answer: 1,
              explanation:
                'A data-interval timetable runs at the *end* of the interval so all data for that day has arrived. The run starting at 2026-11-30 00:00 UTC processes `[2026-11-29 00:00, 2026-11-30 00:00)`, whose `logical_date` is `2026-11-29 00:00:00 UTC`. (With Airflow 3\'s default `CronTriggerTimetable` for a bare `@daily`, the logical date would be the trigger time itself.)',
              tags: ['airflow-scheduling'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m2-l2-q2',
              prompt:
                'If `build_finance_marts` is scheduled on `BRONZE_ORDERS & BRONZE_PAYMENTS`, and only `BRONZE_ORDERS` updates after the last run, `build_finance_marts` will immediately trigger.',
              answer: false,
              explanation:
                'The `&` operator (AND / all) requires *every* listed asset to emit at least one new event since the consumer DAG\'s last run. It waits until `BRONZE_PAYMENTS` updates too.',
              tags: ['airflow-assets'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-asset-scheduler',
            title: 'Evaluate Airflow 3 Asset-triggered DAG schedules',
            difficulty: 'intermediate',
            tags: ['airflow-assets', 'airflow-scheduling', 'python-dicts'],
            prompt: md`
Implement \`evaluate_asset_triggers(dags, events, last_runs)\` to decide which consumer DAGs should fire based on recent Asset events.

- \`dags\`: dict mapping \`dag_id\` -> \`{"mode": "all" | "any", "assets": list[str]}\`.
- \`events\`: list of dicts \`{"asset": str, "ts": str}\`, where \`ts\` is an ISO-8601 UTC timestamp string (e.g. \`"2026-11-29T02:15:00Z"\`, lexicographically comparable).
- \`last_runs\`: dict mapping \`dag_id\` -> ISO-8601 UTC timestamp string of that DAG's previous run (or \`None\` / key omitted if the DAG has never run).

Rules:
1. Ignore DAGs with an empty \`assets\` list.
2. An asset is **updated** for a DAG if there is at least one event for that asset with \`ts > last_run\` (strictly greater; if \`last_run\` is \`None\` or absent, any event counts).
3. If \`mode == "all"\`: the DAG triggers only if **every** asset in \`dag["assets"]\` is updated.
4. If \`mode == "any"\`: the DAG triggers if **at least one** asset in \`dag["assets"]\` is updated.
5. For each triggered DAG, its \`trigger_ts\` is the **maximum** timestamp among the qualifying events for its required assets (the moment the trigger condition became satisfied).
6. Return a list of \`(dag_id, trigger_ts)\` tuples sorted alphabetically by \`dag_id\`.
`,
            starter: md`
def evaluate_asset_triggers(dags, events, last_runs):
    """Return sorted [(dag_id, trigger_ts), ...] for every DAG whose Asset schedule fired."""
    # Your code here
    return []


dags = {
    "finance_marts": {"mode": "all", "assets": ["bronze/orders", "bronze/payments"]},
    "ops_alerting": {"mode": "any", "assets": ["bronze/orders", "bronze/returns"]},
}
events = [
    {"asset": "bronze/orders", "ts": "2026-11-29T02:10:00Z"},
    {"asset": "bronze/payments", "ts": "2026-11-29T02:18:00Z"},
]
print(evaluate_asset_triggers(dags, events, {"finance_marts": "2026-11-28T02:20:00Z"}))
`,
            solution: md`
def evaluate_asset_triggers(dags, events, last_runs):
    """Return sorted [(dag_id, trigger_ts), ...] for every DAG whose Asset schedule fired."""
    latest_by_asset = {}
    for ev in events:
        asset = ev["asset"]
        ts = ev["ts"]
        if asset not in latest_by_asset or ts > latest_by_asset[asset]:
            latest_by_asset[asset] = ts

    triggered = []
    for dag_id in sorted(dags):
        spec = dags[dag_id]
        assets = spec.get("assets", [])
        if not assets:
            continue
        last_run = last_runs.get(dag_id)

        updated_timestamps = []
        for asset in assets:
            latest = latest_by_asset.get(asset)
            if latest is not None and (last_run is None or latest > last_run):
                updated_timestamps.append(latest)

        mode = spec.get("mode", "all")
        if mode == "all":
            if len(updated_timestamps) == len(assets):
                triggered.append((dag_id, max(updated_timestamps)))
        elif mode == "any":
            if updated_timestamps:
                triggered.append((dag_id, max(updated_timestamps)))
        else:
            raise ValueError(f"Unknown mode {mode!r} for DAG {dag_id!r}")

    return triggered


dags = {
    "finance_marts": {"mode": "all", "assets": ["bronze/orders", "bronze/payments"]},
    "ops_alerting": {"mode": "any", "assets": ["bronze/orders", "bronze/returns"]},
}
events = [
    {"asset": "bronze/orders", "ts": "2026-11-29T02:10:00Z"},
    {"asset": "bronze/payments", "ts": "2026-11-29T02:18:00Z"},
]
print(evaluate_asset_triggers(dags, events, {"finance_marts": "2026-11-28T02:20:00Z"}))
`,
            tests: [
              {
                name: 'Fires AND DAG only when all assets update and OR DAG when any updates',
                code: md`
_dags = {
    "finance_marts": {"mode": "all", "assets": ["bronze/orders", "bronze/payments"]},
    "ops_alerting": {"mode": "any", "assets": ["bronze/orders", "bronze/returns"]},
    "empty_dag": {"mode": "all", "assets": []},
}
_events = [
    {"asset": "bronze/orders", "ts": "2026-11-29T02:10:00Z"},
    {"asset": "bronze/payments", "ts": "2026-11-29T02:18:00Z"},
]
_got = evaluate_asset_triggers(_dags, _events, {"finance_marts": "2026-11-28T02:20:00Z"})
assert _got == [
    ("finance_marts", "2026-11-29T02:18:00Z"),
    ("ops_alerting", "2026-11-29T02:10:00Z"),
], f"Got {_got}"
`,
              },
              {
                name: 'Does NOT fire AND DAG if one required asset is older than or equal to last_run',
                code: md`
_dags = {"finance_marts": {"mode": "all", "assets": ["bronze/orders", "bronze/payments"]}}
_events = [
    {"asset": "bronze/orders", "ts": "2026-11-29T02:10:00Z"},
    {"asset": "bronze/payments", "ts": "2026-11-28T02:20:00Z"},  # equal to last_run -> stale
]
assert evaluate_asset_triggers(_dags, _events, {"finance_marts": "2026-11-28T02:20:00Z"}) == []
`,
              },
              {
                name: 'Uses the latest event per asset when multiple events arrive',
                code: md`
_dags = {
    "search_index": {"mode": "any", "assets": ["bronze/products", "bronze/orders"]},
    "audit_all": {"mode": "all", "assets": ["bronze/products", "bronze/orders"]},
}
_events = [
    {"asset": "bronze/orders", "ts": "2026-11-29T01:00:00Z"},
    {"asset": "bronze/orders", "ts": "2026-11-29T04:30:00Z"},
    {"asset": "bronze/products", "ts": "2026-11-29T03:00:00Z"},
]
_got = evaluate_asset_triggers(_dags, _events, {"search_index": "2026-11-29T02:00:00Z", "audit_all": None})
assert _got == [
    ("audit_all", "2026-11-29T04:30:00Z"),
    ("search_index", "2026-11-29T04:30:00Z"),
], f"Got {_got}"
`,
              },
            ],
            hints: [
              'First build a dictionary `latest_by_asset` mapping each asset URI to its highest `ts` across all events.',
              'For each DAG in `sorted(dags)`, look up `last_run = last_runs.get(dag_id)` and collect the latest timestamp for each required asset where `latest is not None and (last_run is None or latest > last_run)`.',
              'For `mode == "all"`, check `len(updated_timestamps) == len(assets)`; for `mode == "any"`, check `bool(updated_timestamps)`.',
              'When a DAG fires, append `(dag_id, max(updated_timestamps))`. Remember to skip DAGs with an empty `assets` list.',
            ],
            solutionExplanation: md`
Pre-indexing \`latest_by_asset\` makes evaluating every consumer DAG fast ($O(E + D \cdot A)$). Comparing strictly with \`latest > last_run\` matches Airflow's real event cursor: an event that already triggered the previous run must never re-trigger the DAG a second time. Notice also that an \`all\` DAG can accumulate events over several hours — \`bronze/orders\` at 02:10, \`bronze/payments\` at 02:18 — and fires the instant the last required asset lands.
`,
          },
        },
        {
          type: 'text',
          md: md`
## First-class Backfills in Airflow 3.x

Eventually, every data team needs to re-run historical dates: an upstream bug corrupted three days of discounts, or Finance wants a brand-new column populated back to January 1.

In Airflow 2.x, \`airflow dags backfill\` ran inside your terminal process — if your laptop went to sleep or your SSH session dropped, the backfill died halfway. **Airflow 3.x moved backfills into the Scheduler** as first-class tracked database objects that you can start, pause, cancel, and monitor from the CLI, REST API, or UI:

\`\`\`bash
airflow backfill create \\
  --dag-id shopflow_orders_daily \\
  --from-date 2026-11-20 \\
  --to-date 2026-11-26 \\
  --max-active-runs 2 \\
  --reprocess-behavior failed
\`\`\`

Two flags protect production during a backfill:

1. **\`--max-active-runs 2\`**: Caps concurrency so backfilling 90 days does not launch 90 simultaneous queries and take down your Postgres warehouse or exceed your API rate limit.
2. **\`--reprocess-behavior\`**: Decides what to do when a historical date already has a past DAG run:
   - **\`none\`** (safest default): only create runs for dates that have **no** existing run at all.
   - **\`failed\`**: run missing dates **plus** dates whose previous run \`failed\`, leaving already-succeeded days alone.
   - **\`completed\`**: re-run missing, \`failed\`, **and** previously \`success\` dates (used after fixing a logic bug). Currently \`running\` dates are never duplicated.

Of course, re-running a \`completed\` day is only safe if the task itself is **idempotent** — which we tackle in Lesson 3. First, build a backfill planner to cement these exact modes.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-backfill-planner',
            title: 'Implement an Airflow 3 backfill planner',
            difficulty: 'intermediate',
            tags: ['airflow-backfills', 'airflow-scheduling', 'python-dates'],
            prompt: md`
Implement \`plan_backfill(from_date, to_date, existing_runs, reprocess_behavior="none", max_active_runs=2)\` to plan daily backfill batches.

- \`from_date\`, \`to_date\`: inclusive \`"YYYY-MM-DD"\` strings. Raise \`ValueError\` if \`from_date > to_date\`.
- \`existing_runs\`: dict mapping \`"YYYY-MM-DD"\` -> state (\`"success"\`, \`"failed"\`, or \`"running"\`).
- \`reprocess_behavior\`:
  - \`"none"\`: schedule only dates **not** in \`existing_runs\`.
  - \`"failed"\`: schedule dates not in \`existing_runs\` **or** with state \`"failed"\`.
  - \`"completed"\`: schedule dates not in \`existing_runs\` **or** with state in \`{"failed", "success"}\`.
  - Never schedule a date whose state is \`"running"\`.
  - Any other \`reprocess_behavior\` value raises \`ValueError\`.
- \`max_active_runs\`: positive integer batch size (raise \`ValueError\` if \`< 1\`).

Return:
\`\`\`python
{
    "to_run": [...],    # chronologically ordered ISO dates to run
    "skipped": [...],   # chronologically ordered ISO dates skipped
    "batches": [[...]], # to_run split into chunks of size max_active_runs
}
\`\`\`
`,
            starter: md`
from datetime import date, timedelta


def plan_backfill(from_date, to_date, existing_runs, reprocess_behavior="none", max_active_runs=2):
    # Your code here: parse dates, validate inputs, classify each day, chunk into batches.
    return {"to_run": [], "skipped": [], "batches": []}


history = {
    "2026-11-20": "success",
    "2026-11-21": "failed",
    "2026-11-22": "running",
}
print(plan_backfill("2026-11-20", "2026-11-24", history, reprocess_behavior="failed", max_active_runs=2))
`,
            solution: md`
from datetime import date, timedelta

ALLOWED_MODES = {"none", "failed", "completed"}


def plan_backfill(from_date, to_date, existing_runs, reprocess_behavior="none", max_active_runs=2):
    if reprocess_behavior not in ALLOWED_MODES:
        raise ValueError(f"Invalid reprocess_behavior: {reprocess_behavior!r}")
    if max_active_runs < 1:
        raise ValueError("max_active_runs must be >= 1")

    start = date.fromisoformat(from_date)
    end = date.fromisoformat(to_date)
    if start > end:
        raise ValueError(f"from_date ({from_date}) cannot be after to_date ({to_date})")

    to_run = []
    skipped = []
    cur = start
    while cur <= end:
        day_str = cur.isoformat()
        state = existing_runs.get(day_str)
        should_run = False
        if state is None:
            should_run = True
        elif state == "running":
            should_run = False
        elif reprocess_behavior == "failed" and state == "failed":
            should_run = True
        elif reprocess_behavior == "completed" and state in ("failed", "success"):
            should_run = True

        if should_run:
            to_run.append(day_str)
        else:
            skipped.append(day_str)
        cur += timedelta(days=1)

    batches = [to_run[i : i + max_active_runs] for i in range(0, len(to_run), max_active_runs)]
    return {"to_run": to_run, "skipped": skipped, "batches": batches}


history = {
    "2026-11-20": "success",
    "2026-11-21": "failed",
    "2026-11-22": "running",
}
print(plan_backfill("2026-11-20", "2026-11-24", history, reprocess_behavior="failed", max_active_runs=2))
`,
            tests: [
              {
                name: 'Handles none, failed, and completed reprocess modes accurately',
                code: md`
_hist = {
    "2026-11-20": "success",
    "2026-11-21": "failed",
    "2026-11-22": "running",
}
_r_none = plan_backfill("2026-11-20", "2026-11-24", _hist, "none", max_active_runs=2)
assert _r_none == {
    "to_run": ["2026-11-23", "2026-11-24"],
    "skipped": ["2026-11-20", "2026-11-21", "2026-11-22"],
    "batches": [["2026-11-23", "2026-11-24"]],
}, f"mode=none mismatch: {_r_none}"

_r_failed = plan_backfill("2026-11-20", "2026-11-24", _hist, "failed", max_active_runs=2)
assert _r_failed == {
    "to_run": ["2026-11-21", "2026-11-23", "2026-11-24"],
    "skipped": ["2026-11-20", "2026-11-22"],
    "batches": [["2026-11-21", "2026-11-23"], ["2026-11-24"]],
}, f"mode=failed mismatch: {_r_failed}"

_r_comp = plan_backfill("2026-11-20", "2026-11-24", _hist, "completed", max_active_runs=3)
assert _r_comp == {
    "to_run": ["2026-11-20", "2026-11-21", "2026-11-23", "2026-11-24"],
    "skipped": ["2026-11-22"],
    "batches": [["2026-11-20", "2026-11-21", "2026-11-23"], ["2026-11-24"]],
}, f"mode=completed mismatch: {_r_comp}"
`,
              },
              {
                name: 'Single-day range and all-skipped range return clean structures',
                code: md`
_single = plan_backfill("2026-11-29", "2026-11-29", {}, "none", max_active_runs=5)
assert _single == {"to_run": ["2026-11-29"], "skipped": [], "batches": [["2026-11-29"]]}
_none_to_run = plan_backfill("2026-11-29", "2026-11-29", {"2026-11-29": "success"}, "failed")
assert _none_to_run == {"to_run": [], "skipped": ["2026-11-29"], "batches": []}
`,
              },
              {
                name: 'Rejects reversed dates, invalid modes, and non-positive concurrency',
                code: md`
for _args in [
    ("2026-11-25", "2026-11-20", {}, "none", 2),
    ("2026-11-20", "2026-11-21", {}, "overwrite_all", 2),
    ("2026-11-20", "2026-11-21", {}, "none", 0),
]:
    try:
        plan_backfill(*_args)
        assert False, f"Expected ValueError for {_args}"
    except ValueError:
        pass
`,
              },
            ],
            hints: [
              'Use `date.fromisoformat(from_date)` and `date.fromisoformat(to_date)`, then loop `while cur <= end: ... cur += timedelta(days=1)`.',
              'Validate three guards up front: `reprocess_behavior in {"none", "failed", "completed"}`, `max_active_runs >= 1`, and `start <= end`.',
              'Check `state = existing_runs.get(day_str)`. If `state == "running"`, always skip; if `state is None`, always run; otherwise check the reprocess mode.',
              'Build batches with a list comprehension slice: `[to_run[i : i + max_active_runs] for i in range(0, len(to_run), max_active_runs)]`.',
            ],
            solutionExplanation: md`
This mirrors Airflow 3's scheduler-managed backfill behavior:

- **Guard rails first:** invalid date ranges, unknown reprocess modes, or zero concurrency fail immediately before queuing anything.
- **Never collide with active runs:** a \`"running"\` date is always skipped even under \`"completed"\` so two tasks never write the same partition concurrently.
- **Bounded concurrency:** slicing \`to_run\` by \`max_active_runs\` protects downstream databases and API quotas while keeping historical days strictly ordered.
`,
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m2-l2-q3',
              prompt:
                'You fixed a revenue calculation bug in `mart_daily_revenue` and need to re-run last week (all 7 days previously succeeded). Which Airflow 3 backfill `reprocess_behavior` should you pick?',
              options: ['`none`', '`failed`', '`completed`', '`skip_all`'],
              answer: 2,
              explanation:
                '`completed` re-runs dates whose prior run already succeeded (as well as failed and missing dates). `none` only fills gaps, and `failed` only retries failed or missing dates.',
              tags: ['airflow-backfills'],
            },
            {
              kind: 'fill',
              id: 'p7-m2-l2-q4',
              prompt: md`In Airflow 3, the deprecated \`execution_date\` context variable was removed; tasks should parameterize partition boundaries using \`___\` (or \`data_interval_start\` / \`data_interval_end\`).`,
              answers: [['logical_date']],
              explanation:
                '`logical_date` replaced `execution_date` because it clearly means the logical date of the data interval being processed, not the wall-clock time the task started.',
              tags: ['airflow-scheduling'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## How data teams use this at work

ShopFlow runs a clean two-layer scheduling model:

- **Ingestion DAGs** run on cron/timetable schedules (\`@hourly\`, \`@daily\`) and emit an \`Asset\` event upon writing each Bronze partition.
- **Transformation, ML feature, and BI refresh DAGs** have **no cron schedule at all** — they subscribe to upstream \`Asset\`s with \`&\` expressions. When Black Friday ingestion runs 40 minutes late, downstream marts simply wait and fire the instant Bronze finishes, with zero manual intervention and zero half-baked dashboards.
- When a bug needs historical repair, engineers open a PR with the fix, merge it, and run \`airflow backfill create --reprocess-behavior completed --max-active-runs 2\`. The UI shows backfill progress bar-by-bar without keeping any laptop open.
`,
        },
      ],
      commonMistakes: [
        'Using `CURRENT_DATE` or `datetime.now()` inside a task instead of `logical_date` / `data_interval_start`, which breaks backfills by overwriting today instead of the historical date.',
        'Using inclusive upper bounds (`order_ts <= data_interval_end`), causing midnight timestamps to be double-counted across consecutive daily runs.',
        'Chaining cross-DAG pipelines with arbitrary cron offsets (e.g. 02:00 and 03:00) instead of Airflow 3 Asset scheduling.',
        'Launching a 365-day backfill without `--max-active-runs`, exhausting warehouse connections or hitting upstream API rate limits.',
      ],
      troubleshooting: [
        {
          problem: 'My Asset-scheduled consumer DAG never triggers even though the producer succeeded.',
          fix: 'Check that the producer task declared `outlets=[Asset("exact-same-uri")]` (a single typo or trailing slash creates a different Asset URI) and verify under Browse -> Assets in the UI that an AssetEvent was emitted *after* the consumer\'s previous run.',
        },
        {
          problem: 'Backfill says 0 runs created for dates I want to repair.',
          fix: 'Those dates already have `success` DAG runs and `--reprocess-behavior` defaults to `none`. Re-run with `--reprocess-behavior completed` (only after verifying your tasks are idempotent!).',
        },
      ],
      references: [
        { title: 'Apache Airflow — Data-Aware Scheduling (Assets)', url: 'https://airflow.apache.org/docs/apache-airflow/stable/authoring-and-scheduling/assets.html', publisher: 'Apache Software Foundation' },
        { title: 'Apache Airflow — Timetables and Data Intervals', url: 'https://airflow.apache.org/docs/apache-airflow/stable/authoring-and-scheduling/timetable.html', publisher: 'Apache Software Foundation' },
        { title: 'Apache Airflow — Backfill', url: 'https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/backfill.html', publisher: 'Apache Software Foundation' },
      ],
    },

    /* ================================================================ */
    /* L3 — Retries, Idempotency, Secrets, Alerts, and Testing DAGs     */
    /* ================================================================ */
    {
      id: 'p7-m2-l3-resilience-idempotency-testing',
      title: 'Resilient Pipelines: Retries, Idempotency, Secrets, and Testing DAGs',
      summary:
        'Design tasks that survive transient outages without duplicating data: exponential-backoff retries, execution timeouts, callbacks and deadlines, idempotent partition loads in PostgreSQL, secrets backends, and automated DAG testing.',
      minutes: 65,
      tier: 'browser',
      objectives: [
        'Configure retries with exponential backoff, caps, jitter, and fail-fast rules for non-retryable errors.',
        'Write idempotent PostgreSQL partition loads that produce the exact same result whether run once, twice, or during a backfill.',
        'Configure execution timeouts, `on_failure_callback` alerts, and Airflow 3 Deadlines.',
        'Manage Connections and Variables safely via environment variables and Secrets Backends rather than hard-coded credentials.',
        'Separate pure-Python ETL logic from DAG glue and write fast `pytest` + `DagBag` integrity tests.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Failures are normal — design for them

At 03:00 on a Sunday, ShopFlow's warehouse restarts for maintenance, Stripe returns HTTP \`429 Too Many Requests\`, and a transient DNS hiccup drops a connection. None of these should wake up an engineer on call.

### Retries, exponential backoff, and fail-fast

Airflow retries failed tasks automatically when you configure \`default_args\`:

\`\`\`python
from datetime import timedelta

default_args = {
    "owner": "data-platform",
    "retries": 3,
    "retry_delay": timedelta(seconds=30),
    "retry_exponential_backoff": True,
    "max_retry_delay": timedelta(minutes=15),
    "execution_timeout": timedelta(minutes=20),
    "on_failure_callback": alert_slack_on_failure,
}
\`\`\`

Three engineering details separate reliable retries from a self-inflicted outage:

1. **Exponential backoff + cap.** Retrying every 1 second hammers a struggling API. Doubling the delay (\`30s -> 60s -> 120s -> 240s\`) gives the upstream time to recover, while \`max_retry_delay\` stops a 10-retry policy from waiting 4 hours.
2. **Jitter.** If 50 mapped tasks fail at the exact same second and all wait *exactly* 60 seconds, all 50 slam the API together again (a **thundering herd**). Adding small random jitter spreads retries out.
3. **Fail fast on permanent errors.** Network timeouts, HTTP \`429\`, and HTTP \`503\` are **transient** — retrying helps. HTTP \`400 Bad Request\`, \`401 Unauthorized\`, \`KeyError\`, or SQL syntax errors are **permanent** — retrying 5 times just wastes 30 minutes delaying the alert! In Airflow, raising \`AirflowFailException\` skips remaining retries immediately.
4. **Always set \`execution_timeout\`.** Without a timeout, a hung HTTP call without a socket timeout can occupy a worker slot forever.

### Alerts, SLAs, and Airflow 3 Deadlines

- **\`on_failure_callback\`**: fires after the *final* retry fails (so transient blips never page you). Pass structured context: \`dag_id\`, \`task_id\`, \`logical_date\`, \`run_id\`, \`log_url\`, and error summary.
- **Deadlines / SLAs**: Finance requires \`mart_daily_revenue\` by 07:00 UTC. Airflow 2's legacy task \`sla\` feature had many edge cases (it did not work on manual runs or Asset triggers) and was replaced in Airflow 3 by **Deadline Alerts**, which check whether a DAG run completes within a time budget from its schedule or start time and fire a callback if breached.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-retry-backoff',
            title: 'Implement exponential backoff with fail-fast retry logic',
            difficulty: 'intermediate',
            tags: ['airflow-retries', 'resilience', 'python-exceptions'],
            prompt: md`
Implement two functions for ShopFlow's resilient API client:

1. **\`compute_backoff(attempt, base_delay_sec=30.0, max_delay_sec=600.0, jitter=0.0)\`**:
   - \`attempt\` is the **1-based** retry number (\`1\` for the first retry after initial failure, \`2\` for the second, etc.). Raise \`ValueError\` if \`attempt < 1\`.
   - Formula: \`raw = base_delay_sec * (2 ** (attempt - 1)) * (1.0 + jitter)\`.
   - Cap at \`max_delay_sec\` (\`min(max_delay_sec, raw)\`) and return \`round(delay, 3)\`.

2. **\`run_with_retries(fn, max_retries=3, base_delay_sec=30.0, max_delay_sec=600.0, retryable=(TimeoutError, ConnectionError), sleep_fn=None)\`**:
   - Calls \`fn()\` up to \`1 + max_retries\` total attempts.
   - If \`fn()\` returns a value, return:
     \`{"status": "success", "result": value, "attempts": n, "delays": delays}\`.
   - If \`fn()\` raises an exception that is **not** an instance of \`retryable\`, **fail fast** immediately (no sleep, no retry) and return:
     \`{"status": "failed", "error": type(exc).__name__, "attempts": n, "delays": delays, "retryable": False}\`.
   - If \`fn()\` raises an exception that **is** an instance of \`retryable\`:
     - While retries remain (\`attempt <= max_retries\`), compute \`delay = compute_backoff(attempt, base_delay_sec, max_delay_sec, jitter=0.0)\`, append it to \`delays\`, call \`sleep_fn(delay)\` if \`sleep_fn is not None\`, and retry.
     - If retries are exhausted, return:
       \`{"status": "failed", "error": type(exc).__name__, "attempts": n, "delays": delays, "retryable": True}\`.
`,
            starter: md`
def compute_backoff(attempt, base_delay_sec=30.0, max_delay_sec=600.0, jitter=0.0):
    # Your code here
    return 0.0


def run_with_retries(
    fn,
    max_retries=3,
    base_delay_sec=30.0,
    max_delay_sec=600.0,
    retryable=(TimeoutError, ConnectionError),
    sleep_fn=None,
):
    # Your code here
    return {"status": "failed", "error": "NotImplemented", "attempts": 0, "delays": [], "retryable": False}


print(compute_backoff(1), compute_backoff(2), compute_backoff(5, max_delay_sec=300))
`,
            solution: md`
def compute_backoff(attempt, base_delay_sec=30.0, max_delay_sec=600.0, jitter=0.0):
    if attempt < 1:
        raise ValueError("attempt must be >= 1")
    raw = base_delay_sec * (2 ** (attempt - 1)) * (1.0 + jitter)
    return round(min(max_delay_sec, raw), 3)


def run_with_retries(
    fn,
    max_retries=3,
    base_delay_sec=30.0,
    max_delay_sec=600.0,
    retryable=(TimeoutError, ConnectionError),
    sleep_fn=None,
):
    delays = []
    total_allowed = 1 + max_retries
    for attempt in range(1, total_allowed + 1):
        try:
            value = fn()
            return {"status": "success", "result": value, "attempts": attempt, "delays": delays}
        except Exception as exc:
            is_retryable = isinstance(exc, retryable)
            if not is_retryable:
                return {
                    "status": "failed",
                    "error": type(exc).__name__,
                    "attempts": attempt,
                    "delays": delays,
                    "retryable": False,
                }
            if attempt <= max_retries:
                delay = compute_backoff(attempt, base_delay_sec, max_delay_sec, jitter=0.0)
                delays.append(delay)
                if sleep_fn is not None:
                    sleep_fn(delay)
            else:
                return {
                    "status": "failed",
                    "error": type(exc).__name__,
                    "attempts": attempt,
                    "delays": delays,
                    "retryable": True,
                }


print(compute_backoff(1), compute_backoff(2), compute_backoff(5, max_delay_sec=300))
`,
            tests: [
              {
                name: 'compute_backoff doubles delays, applies jitter, and honors max_delay_sec',
                code: md`
assert compute_backoff(1, 30, 600) == 30.0
assert compute_backoff(2, 30, 600) == 60.0
assert compute_backoff(3, 30, 600) == 120.0
assert compute_backoff(6, 30, 600) == 600.0, "30 * 32 = 960 must cap at 600"
assert compute_backoff(2, 30, 600, jitter=0.1) == 66.0
assert compute_backoff(5, 30, 500, jitter=0.25) == 500.0, "Jitter must still respect max_delay_sec"
try:
    compute_backoff(0)
    assert False, "attempt=0 should raise ValueError"
except ValueError:
    pass
`,
              },
              {
                name: 'Succeeds after transient failures and invokes sleep_fn with backoff delays',
                code: md`
_calls = {"n": 0}
_slept = []
def _flaky():
    _calls["n"] += 1
    if _calls["n"] < 3:
        raise TimeoutError("api timeout")
    return {"rows": 42}

_res = run_with_retries(_flaky, max_retries=3, base_delay_sec=10, max_delay_sec=100, sleep_fn=_slept.append)
assert _res == {"status": "success", "result": {"rows": 42}, "attempts": 3, "delays": [10.0, 20.0]}, f"Got {_res}"
assert _slept == [10.0, 20.0]
`,
              },
              {
                name: 'Fails fast on non-retryable exceptions with zero sleeps',
                code: md`
_slept = []
def _bad_schema():
    raise ValueError("missing column order_id")

_res = run_with_retries(_bad_schema, max_retries=3, base_delay_sec=10, sleep_fn=_slept.append)
assert _res == {"status": "failed", "error": "ValueError", "attempts": 1, "delays": [], "retryable": False}, f"Got {_res}"
assert _slept == []
`,
              },
              {
                name: 'Exhausts max_retries cleanly on persistent transient failures',
                code: md`
_slept = []
def _always_down():
    raise ConnectionError("503 service unavailable")

_res = run_with_retries(_always_down, max_retries=2, base_delay_sec=20, max_delay_sec=30, sleep_fn=_slept.append)
assert _res == {"status": "failed", "error": "ConnectionError", "attempts": 3, "delays": [20.0, 30.0], "retryable": True}, f"Got {_res}"
assert _slept == [20.0, 30.0]
`,
              },
            ],
            hints: [
              'In `compute_backoff`, validate `attempt >= 1`, compute `base_delay_sec * (2 ** (attempt - 1)) * (1.0 + jitter)`, cap with `min(max_delay_sec, ...)`, and `round(..., 3)`.',
              'In `run_with_retries`, loop `for attempt in range(1, max_retries + 2):` — attempt 1 is the initial call, and attempts `2..max_retries+1` are the retries.',
              'Inside `except Exception as exc:`, check `isinstance(exc, retryable)`. If False, return immediately without sleeping.',
              'If retryable and `attempt <= max_retries`, compute the delay for `attempt`, record it, call `sleep_fn(delay)` if given, and continue. Otherwise return the exhausted failure dict.',
            ],
            solutionExplanation: md`
Separating **transient** errors (\`TimeoutError\`, \`ConnectionError\`, HTTP 429/503) from **permanent** errors (\`ValueError\`, \`KeyError\`, HTTP 400/401) is crucial in data pipelines: transient blips heal silently during backoff, while broken schemas or bad credentials alert the team on attempt 1 instead of wasting half an hour retrying.
`,
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m2-l3-q1',
              prompt:
                'Your Airflow task parses an API response and raises `ValueError: missing required column order_id`. What is the best retry behavior?',
              options: [
                'Retry 10 times with 5-minute delays in case the code fixes itself',
                'Fail fast (e.g. raise `AirflowFailException`) because a schema mismatch is non-retryable and needs immediate alerting',
                'Swallow the exception and return an empty list so the DAG stays green',
                'Remove `execution_timeout` so it keeps waiting',
              ],
              answer: 1,
              explanation:
                'Code bugs and schema violations will not disappear on retry; failing fast alerts the owning team immediately without wasting worker slots. Swallowing the error creates a silent data outage.',
              tags: ['airflow-retries', 'resilience'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m2-l3-q2',
              prompt:
                'Adding small random jitter to exponential backoff helps prevent many simultaneously failed tasks from hitting an upstream API at the exact same second.',
              answer: true,
              explanation:
                'Without jitter, synchronized retries create a "thundering herd" spike against an already stressed API or database. Jitter spreads the retry traffic across time.',
              tags: ['airflow-retries'],
            },
          ],
        },
        {
          type: 'text',
          md: md`
## Idempotency: safe to run once, twice, or ten times

Retries and backfills only work if your tasks are **idempotent** — running a task for \`2026-11-29\` once, twice, or five times must leave the target table in the **exact same state** with zero duplicate rows and zero stale ghosts.

Compare two ways to load ShopFlow's daily channel revenue mart for \`p_date = DATE '2026-11-29'\`:

1. **Non-idempotent (\`INSERT\` only):** If the task crashes after writing rows (or is backfilled), re-running either duplicates every row (doubling revenue!) or crashes with a primary key violation.
2. **Incomplete (\`ON CONFLICT DO UPDATE\` alone):** Updating matching \`(order_date, channel)\` keys fixes changed numbers — **but** what if an earlier buggy run inserted a phantom \`'marketplace'\` row for \`2026-11-29\` that shouldn't exist anymore (e.g., its sole order was cancelled)? \`ON CONFLICT\` never deletes rows that disappeared from the source!
3. **True partition idempotency (transactional delete-then-insert):**

\`\`\`sql
DELETE FROM mart_daily_channel_revenue
WHERE order_date = p_date;

INSERT INTO mart_daily_channel_revenue (order_date, channel, order_count, net_revenue)
SELECT order_date, channel, COUNT(*), SUM(net_amount)
FROM stg_orders
WHERE order_date = p_date AND status <> 'cancelled'
GROUP BY order_date, channel;
\`\`\`

Inside a single PostgreSQL transaction (and inside any PostgreSQL function, which runs atomically within the calling transaction), readers never see the half-empty state between \`DELETE\` and \`INSERT\`. Historical dates (\`2026-11-28\`) are untouched, phantom keys from dirty prior runs vanish, and running the loader twice produces identical rows every time!

Test this right now on real PostgreSQL — the grader will execute your loader **twice** to prove idempotency.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p7-ex-idempotent-partition-sql',
            title: 'Write an idempotent partition loader (run twice by the checker)',
            difficulty: 'intermediate',
            tags: ['airflow-idempotency', 'sql-dml', 'sql-functions'],
            datasets: [],
            setup: md`
CREATE TABLE stg_orders (
  order_id    integer PRIMARY KEY,
  order_date  date NOT NULL,
  channel     text NOT NULL,
  status      text NOT NULL,
  net_amount  numeric(10,2) NOT NULL
);

INSERT INTO stg_orders VALUES
  (1, DATE '2026-11-28', 'web',         'delivered', 120.00),
  (2, DATE '2026-11-28', 'mobile',      'delivered',  80.00),
  (3, DATE '2026-11-29', 'web',         'delivered', 150.50),
  (4, DATE '2026-11-29', 'web',         'shipped',    49.50),
  (5, DATE '2026-11-29', 'mobile',      'delivered',  95.00),
  (6, DATE '2026-11-29', 'marketplace', 'cancelled', 300.00);

CREATE TABLE mart_daily_channel_revenue (
  order_date  date NOT NULL,
  channel     text NOT NULL,
  order_count integer NOT NULL,
  net_revenue numeric(10,2) NOT NULL,
  PRIMARY KEY (order_date, channel)
);

-- Pre-existing data:
-- 2026-11-28 is valid history (MUST NOT be modified!).
-- 2026-11-29 has a stale partial load: wrong 'web' total AND a phantom 'marketplace' row
-- whose only order was later cancelled!
INSERT INTO mart_daily_channel_revenue VALUES
  (DATE '2026-11-28', 'mobile',      1,  80.00),
  (DATE '2026-11-28', 'web',         1, 120.00),
  (DATE '2026-11-29', 'web',         1, 150.50),
  (DATE '2026-11-29', 'marketplace', 1, 300.00);
`,
            prompt: md`
An earlier run for \`2026-11-29\` left stale data in \`mart_daily_channel_revenue\` (an outdated \`'web'\` total and a phantom \`'marketplace'\` row whose only order was subsequently cancelled). Historical \`2026-11-28\` rows are valid and **must remain untouched**.

1. Create a PostgreSQL function \`load_daily_revenue(p_date date) RETURNS integer\` (\`LANGUAGE plpgsql\`) that:
   - Deletes **only** rows in \`mart_daily_channel_revenue\` where \`order_date = p_date\`.
   - Inserts aggregated rows from \`stg_orders\` where \`order_date = p_date\` and \`status <> 'cancelled'\`, grouped by \`(order_date, channel)\`, computing \`COUNT(*)::integer\` as \`order_count\` and \`ROUND(SUM(net_amount), 2)\` as \`net_revenue\`.
   - Returns the number of rows inserted (hint: \`GET DIAGNOSTICS v_inserted = ROW_COUNT; RETURN v_inserted;\`).
2. Call \`SELECT load_daily_revenue(DATE '2026-11-29');\`.
3. End with \`SELECT order_date, channel, order_count, net_revenue FROM mart_daily_channel_revenue ORDER BY order_date, channel;\`.

**Note:** After your script runs, the grader calls \`load_daily_revenue(DATE '2026-11-29')\` a **second time** to prove your loader is truly idempotent!
`,
            starter: md`
-- 1. Define load_daily_revenue(p_date date) RETURNS integer
CREATE OR REPLACE FUNCTION load_daily_revenue(p_date date)
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  v_inserted integer;
BEGIN
  -- Your DELETE + INSERT here
  v_inserted := 0;
  RETURN v_inserted;
END;
$$;

-- 2. Run it for 2026-11-29
SELECT load_daily_revenue(DATE '2026-11-29');

-- 3. Inspect the resulting mart
SELECT order_date, channel, order_count, net_revenue
FROM mart_daily_channel_revenue
ORDER BY order_date, channel;
`,
            solution: md`
CREATE OR REPLACE FUNCTION load_daily_revenue(p_date date)
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  v_inserted integer;
BEGIN
  DELETE FROM mart_daily_channel_revenue
  WHERE order_date = p_date;

  INSERT INTO mart_daily_channel_revenue (order_date, channel, order_count, net_revenue)
  SELECT
    order_date,
    channel,
    COUNT(*)::integer AS order_count,
    ROUND(SUM(net_amount), 2) AS net_revenue
  FROM stg_orders
  WHERE order_date = p_date
    AND status <> 'cancelled'
  GROUP BY order_date, channel;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

SELECT load_daily_revenue(DATE '2026-11-29');

SELECT order_date, channel, order_count, net_revenue
FROM mart_daily_channel_revenue
ORDER BY order_date, channel;
`,
            checks: [
              {
                type: 'resultMatches',
                name: 'First run replaces 2026-11-29 cleanly, drops phantom marketplace row, and keeps 2026-11-28 intact',
                ordered: true,
                weight: 2,
                expected: md`
SELECT order_date, channel, order_count, net_revenue FROM (VALUES
  (DATE '2026-11-28', 'mobile'::text, 1::integer,  80.00::numeric(10,2)),
  (DATE '2026-11-28', 'web'::text,    1::integer, 120.00::numeric(10,2)),
  (DATE '2026-11-29', 'mobile'::text, 1::integer,  95.00::numeric(10,2)),
  (DATE '2026-11-29', 'web'::text,    2::integer, 200.00::numeric(10,2))
) AS expected(order_date, channel, order_count, net_revenue)
ORDER BY order_date, channel;
`,
              },
              {
                type: 'assert',
                name: 'Second run of load_daily_revenue(2026-11-29) succeeds and reloads 2 rows',
                weight: 2,
                query: `SELECT load_daily_revenue(DATE '2026-11-29') = 2;`,
              },
              {
                type: 'assert',
                name: 'Table state after the second run still has exact totals and zero duplicates',
                weight: 2,
                query: `SELECT count(*) = 4
  AND SUM(net_revenue) = 495.00
  AND NOT EXISTS (
    SELECT 1 FROM mart_daily_channel_revenue
    WHERE order_date = DATE '2026-11-29' AND channel = 'marketplace'
  )
  AND EXISTS (
    SELECT 1 FROM mart_daily_channel_revenue
    WHERE order_date = DATE '2026-11-28' AND channel = 'web' AND net_revenue = 120.00
  )
FROM mart_daily_channel_revenue;`,
              },
            ],
            hints: [
              'Start the function body with `DELETE FROM mart_daily_channel_revenue WHERE order_date = p_date;` — never truncate the whole table or omit the `WHERE` clause!',
              'Next, `INSERT INTO mart_daily_channel_revenue (order_date, channel, order_count, net_revenue)` from `stg_orders WHERE order_date = p_date AND status <> \'cancelled\' GROUP BY order_date, channel`.',
              'Right after the `INSERT`, capture the count with `GET DIAGNOSTICS v_inserted = ROW_COUNT;` and `RETURN v_inserted;`.',
              'Remember to invoke `SELECT load_daily_revenue(DATE \'2026-11-29\');` before your final `SELECT ... ORDER BY order_date, channel;`.',
            ],
            solutionExplanation: md`
Delete-partition-then-insert inside a single atomic function solves both idempotency bugs at once:

1. **Re-running twice never duplicates rows or fails on the primary key** — the checker's second call to \`load_daily_revenue(DATE '2026-11-29')\` cleanly replaces the 2 partition rows and leaves the total at \`495.00\`.
2. **Stale phantom keys disappear** — the old \`'marketplace'\` row from the pre-cancellation run is removed, something \`INSERT ... ON CONFLICT DO UPDATE\` alone would have missed.
3. **Partition scoping (\`WHERE order_date = p_date\`)** guarantees historical \`2026-11-28\` rows are never touched.
`,
          },
        },
        {
          type: 'text',
          md: md`
## Connections, Variables, and Secrets Backends

Hard-coding database passwords inside DAG files is a security incident waiting to happen. Airflow separates configuration from code using two concepts:

- **Connections** store credentials and endpoints (\`postgres_shopflow\`, \`aws_default\`, \`stripe_api\`) accessed by Hooks/Operators via \`conn_id\`.
- **Variables** store non-secret runtime config (e.g., \`shopflow_lookback_days = "3"\`).

Where should those secrets actually live?

| Environment | Best practice | Example |
|---|---|---|
| **Local dev / CI** | Environment variables (never committed!) | \`AIRFLOW_CONN_SHOPFLOW_PG='postgresql://shopflow:dev@postgres:5432/shopflow'\` and \`AIRFLOW_VAR_LOOKBACK_DAYS='3'\` |
| **Production** | **Secrets Backend** (AWS Secrets Manager, GCP Secret Manager, HashiCorp Vault) | Airflow resolves \`conn_id\` at task runtime from the secret store; nothing sensitive sits in Airflow's Metadata DB or git. |

## Testing DAGs before they reach production

A single typo in a DAG file can break Airflow's parser and stall a pipeline at 02:00. Professional data teams test Airflow code at **two fast layers** in CI (no running Airflow cluster required):

1. **Pure-Python unit tests (\`< 0.5 s\`).** Keep business logic (SQL builders, schema parsers, retry policies) in plain Python modules under \`src/etl_core/\` that do not import Airflow at all. Test them with ordinary \`pytest\`.
2. **\`DagBag\` integrity tests (\`2–5 s\`).** Load the \`dags/\` folder inside \`pytest\` and assert structural invariants across *every* DAG in the repo:

\`\`\`python
# tests/test_dag_integrity.py
from airflow.models import DagBag

def test_no_dag_import_errors():
    bag = DagBag(dag_folder="dags/", include_examples=False)
    assert bag.import_errors == {}, f"DAG import errors: {bag.import_errors}"

def test_every_dag_has_retries_and_owner():
    bag = DagBag(dag_folder="dags/", include_examples=False)
    for dag_id, dag in bag.dags.items():
        assert dag.default_args.get("retries", 0) >= 1, f"{dag_id} missing retries"
        assert dag.default_args.get("owner") not in (None, "airflow"), f"{dag_id} needs a real team owner"
        assert dag.catchup is False, f"{dag_id} should explicitly disable catchup"
\`\`\`

Running \`pytest\` on every Pull Request (Module 5) catches broken imports, circular dependencies, missing retries, and forgotten owners *before* code ever merges.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m2-l3-q3',
              prompt:
                'Which environment variable name does Airflow automatically recognize as a Connection with `conn_id="shopflow_pg"`?',
              options: [
                '`SHOPFLOW_PG_CONN`',
                '`AIRFLOW_CONN_SHOPFLOW_PG`',
                '`AIRFLOW_VAR_SHOPFLOW_PG`',
                '`POSTGRES_CONNECTION_URI`',
              ],
              answer: 1,
              explanation:
                'Airflow reads connections from environment variables prefixed with `AIRFLOW_CONN_` followed by the uppercased `conn_id`. `AIRFLOW_VAR_` is for Airflow Variables, not Connections.',
              tags: ['airflow-secrets'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m2-l3-q4',
              prompt:
                'A `DagBag` integrity test can catch syntax errors, missing imports, cyclic dependencies, and missing retry policies in CI without running a full Airflow cluster.',
              answer: true,
              explanation:
                '`DagBag(dag_folder="dags/", include_examples=False)` parses every DAG file in memory in a few seconds, catching import errors, cycles, and policy violations right inside `pytest`.',
              tags: ['airflow-testing'],
            },
          ],
        },
      ],
      commonMistakes: [
        'Using `INSERT ... ON CONFLICT DO UPDATE` without deleting stale partition keys when an entire category/channel disappears after a cancellation or refund.',
        'Forgetting `execution_timeout`, letting a hung network call block a worker slot indefinitely.',
        'Storing production passwords in Airflow Variables (which are plain text unless named with secret keywords) or hard-coded inside DAG Python files instead of a Secrets Backend or `AIRFLOW_CONN_*`.',
        'Embedding all business logic directly inside `@task` functions so nothing can be unit-tested without spinning up Airflow.',
      ],
      troubleshooting: [
        {
          problem: 'My `DagBag` test fails with `AirflowConfigException` or tries to connect to a missing Postgres DB in CI.',
          fix: 'Set `AIRFLOW__DATABASE__SQL_ALCHEMY_CONN=sqlite:///:memory:` (or a temp SQLite path) in the CI test environment, and never call `Variable.get()` or hooks at DAG top level.',
        },
        {
          problem: '`on_failure_callback` fires on every retry attempt instead of only on final failure.',
          fix: 'Verify you attached the function to `on_failure_callback` (fires only when retries are exhausted) and not `on_retry_callback` (fires on each retry).',
        },
      ],
      references: [
        { title: 'Apache Airflow — Connections & Secrets Backends', url: 'https://airflow.apache.org/docs/apache-airflow/stable/security/secrets/secrets-backend/index.html', publisher: 'Apache Software Foundation' },
        { title: 'Apache Airflow — Logging & Callbacks', url: 'https://airflow.apache.org/docs/apache-airflow/stable/administration-and-deployment/logging-monitoring/callbacks.html', publisher: 'Apache Software Foundation' },
        { title: 'Apache Airflow — Testing a DAG', url: 'https://airflow.apache.org/docs/apache-airflow/stable/best-practices.html#testing-a-dag', publisher: 'Apache Software Foundation' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p7-m2-quiz-q1',
      prompt: 'What is the main weakness of chaining four data scripts with staggered cron times (02:00, 02:15, 02:45, 03:00)?',
      options: [
        'Cron cannot run Docker containers',
        'Downstream jobs fire on wall-clock time regardless of whether upstream jobs succeeded or ran late, risking partial/corrupt outputs',
        'Cron only runs on macOS and not on Linux',
        'Cron always runs jobs in parallel',
      ],
      answer: 1,
      explanation:
        'Cron has no notion of task dependencies or execution state. If step 1 runs slow or fails, step 2 still fires blindly at 02:15 on stale or incomplete data.',
      tags: ['airflow-fundamentals'],
    },
    {
      kind: 'mcq',
      id: 'p7-m2-quiz-q2',
      prompt: 'In Airflow 3.x, which component parses Python files in `dags/` independently so slow DAG code does not stall the Scheduler?',
      options: ['Triggerer', 'DAG Processor', 'Metadata Database', 'Celery Broker'],
      answer: 1,
      explanation:
        'Airflow 3.x isolates DAG parsing inside the dedicated DAG Processor, writing serialized DAGs to the Metadata DB so the Scheduler stays fast.',
      tags: ['airflow-architecture'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m2-quiz-q3',
      prompt: 'In Airflow 3.x, task workers connect directly to the Metadata Database over SQL to store XComs and read Connections.',
      answer: false,
      explanation:
        'Airflow 3.x removed direct Metadata DB access from workers. Workers interact exclusively via the HTTP Task Execution API hosted by the API Server.',
      tags: ['airflow-architecture'],
    },
    {
      kind: 'mcq',
      id: 'p7-m2-quiz-q4',
      prompt: 'Which Airflow component lets sensors wait for an external file or cloud job asynchronously without occupying a worker slot?',
      options: ['Triggerer', 'DAG Processor', 'LocalExecutor', 'API Server'],
      answer: 0,
      explanation:
        'The Triggerer runs lightweight AsyncIO deferrable triggers so waiting sensors release their worker slot until the awaited condition becomes true.',
      tags: ['airflow-architecture'],
    },
    {
      kind: 'fill',
      id: 'p7-m2-quiz-q5',
      prompt: md`In Kahn's topological sort of a DAG, if tasks remain unscheduled after the ready queue empties, the graph contains a \`___\`.`,
      answers: [['cycle', 'circular dependency']],
      explanation:
        'A DAG must be acyclic. Tasks participating in (or downstream of) a cycle never drop to in-degree 0, so Kahn\'s algorithm detects cycles cleanly.',
      tags: ['airflow-dags', 'topological-sort'],
    },
    {
      kind: 'mcq',
      id: 'p7-m2-quiz-q6',
      prompt: 'Why should you pass `s3://bucket/orders/2026-11-29.parquet` via XCom instead of returning a 300 MB pandas DataFrame?',
      options: [
        'Python functions cannot return DataFrames',
        'XCom values are serialized into Airflow\'s Metadata Database, which is built for small metadata pointers, not bulk datasets',
        'Airflow deletes XComs after 1 second',
        'TaskFlow only supports strings shorter than 20 characters',
      ],
      answer: 1,
      explanation:
        'Putting bulk payloads into XCom bloats and slows the Metadata DB for every DAG. Always write data to object storage or a staging table and pass only the pointer/URI.',
      tags: ['airflow-xcom'],
    },
    {
      kind: 'mcq',
      id: 'p7-m2-quiz-q7',
      prompt: 'A daily DAG that uses a `CronDataIntervalTimetable` (`0 0 * * *`) executes at `2026-12-01 00:00 UTC`. Which data interval is it responsible for processing?',
      options: [
        '`[2026-12-01 00:00, 2026-12-02 00:00)`',
        '`[2026-11-30 00:00, 2026-12-01 00:00)`',
        '`[2026-11-29 00:00, 2026-11-30 00:00)`',
        'All historical orders since `start_date`',
      ],
      answer: 1,
      explanation:
        'A data-interval timetable triggers at `data_interval_end`, so the run kicking off at 2026-12-01 00:00 UTC processes the completed day `2026-11-30` (`logical_date = 2026-11-30`). A bare `@daily` string uses the zero-width `CronTriggerTimetable` in Airflow 3, which does not give this contract.',
      tags: ['airflow-scheduling'],
    },
    {
      kind: 'mcq',
      id: 'p7-m2-quiz-q8',
      prompt: 'What is the main advantage of Airflow 3 Asset scheduling (`schedule=(ASSET_A & ASSET_B)`) over a fixed cron schedule on downstream DAGs?',
      options: [
        'It eliminates the need for a database',
        'Downstream DAGs trigger the moment all upstream Assets finish updating — no wasted wait buffers and no premature runs on slow days',
        'It automatically fixes SQL syntax errors',
        'It runs tasks without retries',
      ],
      answer: 1,
      explanation:
        'Data-aware Asset scheduling decouples producer and consumer DAGs and triggers consumers on actual data arrival rather than guessed clock offsets.',
      tags: ['airflow-assets'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m2-quiz-q9',
      prompt: 'An `INSERT ... ON CONFLICT DO UPDATE` statement is always sufficient on its own to make a daily aggregate partition load idempotent, even when an earlier run created a key that should no longer exist.',
      answer: false,
      explanation:
        'If a key (like channel `marketplace`) existed in a dirty prior run and then disappeared after cancellations, `ON CONFLICT DO UPDATE` leaves the phantom row behind. Delete-partition-then-insert inside a transaction removes stale keys cleanly.',
      tags: ['airflow-idempotency'],
    },
    {
      kind: 'fill',
      id: 'p7-m2-quiz-q10',
      prompt: md`To run Airflow 3 locally on an 8 GB Linux laptop with minimal RAM (~1 GB) and zero Docker overhead, launch a single-process environment with \`airflow ___\`.`,
      answers: [['standalone']],
      explanation:
        '`airflow standalone` starts the API Server, Scheduler, DAG Processor, and Triggerer in a single lightweight local process (~0.8–1.2 GB RAM), ideal for an 8 GB machine.',
      tags: ['airflow-architecture'],
    },
    {
      kind: 'mcq',
      id: 'p7-m2-quiz-q11',
      prompt: 'Which Airflow configuration keeps database passwords out of DAG code and git history in production?',
      options: [
        'Hard-coding passwords in `default_args`',
        'Putting passwords in a committed `.env` file',
        'A Secrets Backend (e.g. AWS Secrets Manager / Vault) or runtime `AIRFLOW_CONN_*` environment variables',
        'Passing passwords as XCom return values',
      ],
      answer: 2,
      explanation:
        'Secrets Backends (or injected `AIRFLOW_CONN_*` env vars in local/CI setups) supply credentials to hooks at runtime without committing secrets to git or storing them in DAG files.',
      tags: ['airflow-secrets'],
    },
  ],
  assignment: {
    title: 'Build a two-DAG Asset-orchestrated ShopFlow pipeline',
    md: md`
Put Airflow 3 into practice locally — this leads directly into the required **\`airflow-etl\`** phase project.

**Setup (choose based on your machine)**
- **8 GB Linux laptop (lightest, ~1 GB RAM):** install Airflow 3.x in a \`uv\` virtual environment with the official constraints file and run \`AIRFLOW__CORE__LOAD_EXAMPLES=False airflow standalone\`.
- **16 GB MacBook Air (or Docker practice, ~2.5 GB RAM):** run a 2-container Docker Compose stack (\`postgres:17-alpine\` at \`512m\` + \`apache/airflow:3.4.0-python3.12\` at \`2g\` with \`LocalExecutor\` and \`AIRFLOW__CORE__PARALLELISM=4\`). Cost: zero.

**Tasks**
1. Put pure-Python partition ETL helpers in \`src/etl_core/orders.py\` (zero Airflow imports) with delete-then-insert partition idempotency keyed on \`partition_date\`.
2. Write Producer DAG \`dags/shopflow_ingest_dag.py\` using \`@dag\` and \`@task\`: scheduled daily (a \`CronDataIntervalTimetable\` if each run must own one whole day), \`catchup=False\`, \`retries=3\`, \`retry_exponential_backoff=True\`, \`execution_timeout=timedelta(minutes=10)\`, parameterized by \`logical_date\`, and declaring \`outlets=[Asset("postgres://shopflow/bronze/orders")]\`.
3. Write Consumer DAG \`dags/shopflow_mart_dag.py\` scheduled strictly on \`schedule=[Asset("postgres://shopflow/bronze/orders")]\` (zero cron offset) that aggregates the daily mart and logs a structured failure alert via \`on_failure_callback\`.
4. Trigger a 3-day backfill with \`airflow backfill create --dag-id shopflow_ingest_dag --from-date 2026-11-27 --to-date 2026-11-29 --max-active-runs 2 --reprocess-behavior completed\`, then re-run it and prove table row counts stay identical.
5. Write \`tests/test_dag_integrity.py\` using \`DagBag\` (zero import errors, retries configured, no \`datetime.now()\` start dates) plus unit tests for \`src/etl_core/orders.py\`, and pass \`pytest -v\`.

**Teardown:** Stop \`airflow standalone\` with \`Ctrl+C\`, or run \`docker compose down -v\` (and \`colima stop\` on macOS).
`,
  },
};
