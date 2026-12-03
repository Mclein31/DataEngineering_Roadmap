import type { Module } from '../../types';
import { md } from './md';

const APACHE = 'Apache Software Foundation';
const PG = 'PostgreSQL Global Development Group';
const DOCKER = 'Docker Inc.';

export const m2ApacheSparkPyspark: Module = {
  id: 'p5-m2-apache-spark-pyspark',
  title: 'Apache Spark & PySpark',
  summary:
    'Master distributed batch processing with Apache Spark 4.x (4.3 is current as of December 2026) and PySpark: cluster architecture, lazy DAG execution, DataFrames and Spark SQL, Catalyst and AQE, shuffles, joins, skew salting, unified memory tuning, the Spark UI, and lightweight local setup.',
  objectives: [
    'Explain how the Spark Driver, Cluster Manager, Executors, and Spark Connect collaborate to execute jobs, stages, and tasks',
    'Set up and run local PySpark safely on an 8 GB laptop (macOS Apple Silicon or Linux) using local[2], Java 17, or Docker',
    'Distinguish transformations from actions, narrow from wide dependencies, and predict stage boundaries before running a job',
    'Write idiomatic PySpark DataFrame and Spark SQL pipelines with explicit schemas, Parquet I/O, and Arrow-vectorized UDFs',
    'Select between Broadcast Hash Join and Sort-Merge Join, tune shuffle partitions, and eliminate join skew with salting and AQE',
    'Diagnose spills, Driver OOM, Executor OOM, and Exit Code 137 using Spark Unified Memory rules and the Spark UI',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p5-spark-architecture-setup',
      title: 'Spark architecture, lazy execution, and local setup',
      summary:
        'How a Spark cluster splits your code into jobs, stages, and tasks across Driver and Executors, why DataFrames replaced RDDs, and how to run PySpark comfortably on macOS or an 8 GB Linux laptop.',
      minutes: 60,
      tier: 'local',
      objectives: [
        'Explain the roles of Driver, Cluster Manager, Executors, and Spark Connect in Spark 4.x',
        'Trace how a DataFrame pipeline compiles into jobs, stages, and tasks via lazy evaluation',
        'Classify DataFrame operations as narrow transformations, wide transformations, or actions',
        'Install and configure PySpark locally on macOS (Apple Silicon) and Ubuntu/Debian Linux within an 8 GB RAM budget, or run it via Docker',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why Apache Spark exists (and when not to reach for it)

In Module 1, Kestrel Goods saw that DuckDB and Polars handle hundreds of gigabytes of Parquet on a single workstation. Eventually, though, Kestrel's clickstream, ad impressions, and multi-year order history grow into multiple terabytes per backfill — and the team needs a nightly pipeline that joins 4 TB of events against 200 million user profiles in under 20 minutes.

That is where **Apache Spark** earns its keep. Spark is a **distributed, general-purpose compute engine** that keeps intermediate partitions in memory where possible, compiles multi-step queries into a single **Directed Acyclic Graph (DAG)** of stages, and recovers automatically from machine crashes by replaying the transformation lineage.

When should you **not** use Spark?
- **Under ~50–100 GB of Parquet on a daily batch:** DuckDB or Polars starts in milliseconds instead of waiting 10–60 seconds for JVMs and containers.
- **Single-row low-latency OLTP lookups (< 10 ms):** Spark is a throughput engine, not a transactional key-value store. Use PostgreSQL or Redis.
- **Sub-second event-by-event complex stateful streaming:** Apache Flink (or Kafka Streams) typically beats Spark's micro-batch latency, though Spark Structured Streaming covers most sub-minute lakehouse pipelines cleanly (Module 4).`,
        },
        {
          type: 'text',
          md: md`## Cluster architecture: Driver, Cluster Manager, Executors, and Spark Connect

Every Spark application — whether on a 100-node Kubernetes cluster or your laptop — has three logical roles:

1. **Driver process:** Runs your \`main()\` script, owns the \`SparkSession\`, compiles DataFrame/SQL code through the **Catalyst Optimizer**, builds the execution **DAG**, schedules tasks onto executors, and collects final results (or metadata). The Driver does **not** hold big datasets unless you make the mistake of calling \`.collect()\`.
2. **Cluster Manager:** Allocates CPU cores and RAM containers across the cluster. Production teams run Spark on **Kubernetes**, **YARN**, **Standalone**, or managed serverless offerings (AWS EMR Serverless, Databricks, GCP Dataproc Serverless). On your laptop, \`local[2]\` runs both Driver and a single in-process executor with 2 worker threads inside one JVM.
3. **Executors:** Long-lived JVM worker processes launched on worker nodes. Each executor has **task slots** (typically 1 slot per allocated CPU core), an **Execution** memory pool (shuffles, joins, sorts), and a **Storage** memory pool (cached DataFrames and broadcast tables).

### Spark Connect (the Spark 4.x thin-client architecture)

Historically, PySpark tightly coupled your Python process to the JVM Driver via Py4J sockets: if your laptop wanted to talk to a cluster, you had to match exact Java, Scala, and Spark versions locally. **Spark Connect** (introduced in 3.4 and first-class in **Spark 4.0**) decouples the client from the Driver over **gRPC + Protocol Buffers + Apache Arrow**. Your laptop runs a tiny pure-Python client (the \`pyspark-client\` package named in the Spark docs) with **zero local JVM**, sending unresolved logical plans to a remote Spark driver while keeping native \`pytest\`, \`ruff\`, and IDE debugging intact.

\`\`\`mermaid
flowchart TD
  Client["Python Client / IDE<br/>(Spark Connect gRPC or local Py4J)"] --> Driver["Spark Driver (JVM)<br/>SparkSession + Catalyst + DAG Scheduler"]
  Driver <--> CM["Cluster Manager<br/>(Kubernetes / YARN / Standalone / local[2])"]
  CM --> E1["Executor 1 (JVM)<br/>Slots 1..N | Execution + Storage RAM"]
  CM --> E2["Executor 2 (JVM)<br/>Slots 1..N | Execution + Storage RAM"]
  Driver -- "Serialised tasks + metadata" --> E1
  Driver -- "Serialised tasks + metadata" --> E2
  E1 -. "Shuffle blocks over network" .-> E2
\`\`\``,
        },
        {
          type: 'text',
          md: md`## RDDs to DataFrames: why structured APIs won

Spark began in 2010 with the **RDD (Resilient Distributed Dataset)** — an immutable, partitioned collection of arbitrary JVM/Python objects (\`rdd.filter(lambda x: x[2] > 100)\`). RDDs gave fault tolerance through **lineage** (if a partition on Executor 2 disappears, the Driver replays the exact parent transformations to rebuild only that lost partition), but RDDs had a fatal flaw in Python: Spark treated your \`lambda\` as an opaque black box. It could not reorder filters, skip unused columns, or compile fast JVM bytecode, and every single row had to be pickled between the JVM and Python worker processes.

**DataFrames** (introduced in Spark 1.3 and the universal standard today) attach a **schema** (column names and data types) and a declarative expression tree to distributed data. Because Catalyst *understands* \`df.filter(F.col("status") == "delivered").select("order_id", "amount")\`, it pushes the filter directly into Parquet readers, skips 38 unused columns, and compiles native JVM code — making PySpark DataFrames run at the **exact same speed as Scala Spark**, as long as you stay in built-in expressions.

## Lazy evaluation: Transformations vs Actions, Narrow vs Wide

Spark does **zero computation** when you call \`.read.parquet()\`, \`.filter()\`, \`.withColumn()\`, \`.groupBy()\`, or \`.join()\`. Each call simply adds a node to a logical plan. This is **lazy evaluation**, and it lets Catalyst inspect the *entire* pipeline before reading a single byte (for example, pushing a filter written at line 40 all the way down to the Parquet reader at line 5).

Only an **action** — \`.count()\`, \`.show()\`, \`.write.parquet()\`, \`.collect()\`, \`.take(n)\` — triggers execution and creates a **Job**.

Inside a job, the DAG Scheduler breaks transformations into **Stages** at every **wide dependency**:

- **Narrow transformations** (\`filter\`, \`select\`, \`withColumn\`, \`drop\`, \`coalesce\`, \`union\`): each output partition depends on **at most one** input partition. Spark pipelines consecutive narrow transformations into a single **Stage** — one pass over data in CPU registers with zero network traffic.
- **Wide transformations** (\`groupBy\`, \`join\` without broadcast, \`distinct\`, \`repartition\`, \`orderBy\`, \`dropDuplicates\`): each output partition needs rows scattered across **many** input partitions. Spark must stop the stage, write shuffle files to local disk, transfer them across the network (**Exchange**), and begin a new **Stage**.
- **Tasks:** One task processes **one partition** within one stage. If a stage has 200 partitions, Spark launches 200 tasks across the available executor cores.

\`\`\`mermaid
flowchart LR
  R["read.parquet (8 parts)"] --> F["filter (narrow)"]
  F --> S["select (narrow)"]
  S -->|"Stage 0 (8 tasks, pipelined)"| SH["SHUFFLE Exchange<br/>groupBy(country)"]
  SH -->|"Stage 1 (shuffle.partitions tasks)"| A["HashAggregate (final)"]
  A --> W["write.parquet (action)"]
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-spark-lazy-action',
              prompt:
                'You write a PySpark script that calls `spark.read.parquet(...)`, `.filter(...)`, `.groupBy("country").agg(...)`, and `.orderBy("revenue")` — and nothing else. How many Spark jobs execute?',
              options: [
                '4 jobs (one per method call)',
                '2 jobs (one per wide transformation)',
                '0 jobs — all four calls are lazy transformations; no action was called',
                '1 job that finishes immediately',
              ],
              answer: 2,
              explanation:
                'Every method listed is a lazy transformation that only builds a logical plan. Spark submits a job only when an action such as `count()`, `show()`, or `write` is invoked.',
              tags: ['spark-lazy-evaluation', 'spark-architecture'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-spark-narrow-wide',
              prompt:
                'Which list contains ONLY **narrow** transformations (no shuffle, no new stage boundary)?',
              options: [
                '`filter`, `select`, `withColumn`, `coalesce`',
                '`filter`, `groupBy`, `select`, `drop`',
                '`repartition`, `coalesce`, `select`, `withColumn`',
                '`distinct`, `orderBy`, `join`, `groupBy`',
              ],
              answer: 0,
              explanation:
                '`filter`, `select`, `withColumn`, and `coalesce` (reducing partitions without shuffling) are narrow. `groupBy`, `repartition`, `distinct`, `orderBy`, and sort-merge `join` are all wide transformations that trigger a shuffle and create a new stage.',
              tags: ['spark-narrow-wide', 'spark-shuffle'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Local PySpark setup: macOS (Apple Silicon) & Linux (8 GB laptop safe)

You do **not** need a cloud cluster or a credit card to learn Spark deeply. Running locally costs **$0** and exposes the real Catalyst optimizer, real shuffles, and the real Spark UI at \`http://localhost:4040\`.

### Resource budget for an 8 GB Ryzen 3 laptop (and 16 GB MacBook Air)

PySpark defaults assume a cluster: \`local[*]\` grabs every CPU core and \`spark.sql.shuffle.partitions=200\` spawns 200 shuffle tasks for a 20 MB sample file, thrashing an 8 GB laptop. Always cap local mode explicitly:

- **Master:** \`local[2]\` (2 worker threads — leaves cores for your OS and browser on a 2-core/4-thread Ryzen 3; use \`local[4]\` on a 16 GB MacBook Air).
- **Driver RAM:** \`1g\` on an 8 GB Linux laptop (\`2g\` on 16 GB Mac). Remember: in \`local[2]\` mode, Driver and Executor share one JVM, so \`spark.driver.memory\` controls the whole JVM heap.
- **Shuffle partitions:** \`8\` for local dev datasets (instead of 200) — cuts task-scheduling overhead by 25×.
- **Disk:** ~700 MB for OpenJDK 17 + PySpark wheel.

### Option A — Native install (lightest RAM footprint, recommended on 8 GB laptops)

**macOS (Apple Silicon M-series):**
\`\`\`bash
brew install openjdk@17
# Symlink so macOS java_home detects it, and export JAVA_HOME in ~/.zshrc:
export JAVA_HOME="\$(brew --prefix openjdk@17)/libexec/openjdk.jdk/Contents/Home"
export PATH="\$JAVA_HOME/bin:\$PATH"
java -version   # confirm OpenJDK 17

# Inside your project virtual environment (uv or python3 -m venv):
python3 -m venv .venv && source .venv/bin/activate
pip install pyspark pyarrow
\`\`\`

**Linux (Ubuntu / Debian):**
\`\`\`bash
sudo apt-get update && sudo apt-get install -y openjdk-17-jdk-headless
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export PATH="\$JAVA_HOME/bin:\$PATH"
java -version   # confirm OpenJDK 17

python3 -m venv .venv && source .venv/bin/activate
pip install pyspark pyarrow
\`\`\`

### Option B — Docker alternative (zero host Java installation)

If you prefer not to install Java on your host OS, run the official Apache Spark container with a hard memory cap (\`--memory=2g\`) and mount your scripts folder. The image is large (about 2 GB on disk for the arm64 4.3.0 build), so on a small disk prefer Option A and delete the image when you are done:

\`\`\`bash
# Works identically on macOS (Apple Silicon pulls arm64) and Linux:
docker run --rm -it \\
  --name spark-local \\
  --memory="2g" --cpus="2" \\
  -p 4040:4040 \\
  -v "\$(pwd):/work" -w /work \\
  apache/spark:4.3.0-python3 \\
  /opt/spark/bin/pyspark --master "local[2]" \\
  --conf spark.driver.memory=1g \\
  --conf spark.sql.shuffle.partitions=8

# Teardown: exit PySpark (Ctrl-D); --rm deletes the container automatically.
# Free image disk space later if needed: docker image rm apache/spark:4.3.0-python3
\`\`\`

### Verified 8 GB-safe starter script

\`\`\`python
from pyspark.sql import SparkSession
from pyspark.sql import functions as F

spark = (
    SparkSession.builder
    .appName("kestrel-local-dev")
    .master("local[2]")
    .config("spark.driver.memory", "1g")          # 2g on 16 GB Mac
    .config("spark.sql.shuffle.partitions", "8")  # override 200 default locally
    .config("spark.ui.port", "4040")
    .getOrCreate()
)

orders = spark.createDataFrame(
    [(1, "DE", 120.0), (2, "DE", 80.0), (3, "FR", 210.0)],
    ["order_id", "country", "amount"],
)
summary = orders.filter(F.col("amount") > 50).groupBy("country").agg(F.sum("amount").alias("rev"))
summary.explain("formatted")
summary.show()

spark.stop()  # always stop to release JVM RAM and port 4040
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Java version compatibility with Spark',
          md: md`Spark 3.5 supports Java 8/11/17; **Spark 4.x dropped Java 8 and 11**, and the current docs (4.3) list **Java 17, 21 and 25** (Java 25 before 25.0.3 is deprecated as of 4.2). If \`java -version\` shows Java 11 or an unsupported newer JDK and PySpark throws \`UnsupportedClassVersionError\` or \`getSubject is not supported\`, point \`JAVA_HOME\` explicitly to **OpenJDK 17** (the version these lessons install). The 4.3 docs also require **Python 3.11 or newer** for PySpark.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p5-q-spark-local-driver-mem',
              prompt:
                'In `local[2]` mode, setting `spark.executor.memory` has no effect because both Driver and worker threads share a single JVM sized by `spark.driver.memory`.',
              answer: true,
              explanation:
                'True. In local mode there are no separate executor JVMs; all threads run inside the Driver JVM, so `spark.driver.memory` controls total heap memory.',
              tags: ['spark-local-setup', 'spark-memory'],
            },
            {
              kind: 'fill',
              id: 'p5-q-spark-connect-protocol',
              prompt:
                'In Spark 4.x, ___ decouples thin Python clients from the remote Spark Driver using gRPC and Protocol Buffers, removing the need for a local JVM.',
              answers: [['spark connect', 'sparkconnect']],
              explanation:
                'Spark Connect serializes unresolved DataFrame plans over gRPC to a remote Spark Driver so lightweight clients need no local Java runtime.',
              tags: ['spark-architecture'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-spark-dag-stages',
            title: 'Predict Spark DAG stages, shuffles, and task counts',
            difficulty: 'intermediate',
            tags: ['spark-lazy-evaluation', 'spark-narrow-wide', 'spark-shuffle'],
            prompt: md`Before you run a Spark job on production data, you should be able to look at a chain of DataFrame operations and predict **how many shuffles and stages** Spark will create.

Implement \`plan_dag(ops, input_partitions, shuffle_partitions=200)\` where \`ops\` is a list of operation names (strings):

- **Narrow transformations** (stay in the current stage): \`"filter"\`, \`"select"\`, \`"withColumn"\`, \`"drop"\`, \`"coalesce"\`, \`"broadcastJoin"\`
- **Wide transformations** (end the current stage, cause 1 shuffle, and start a new stage with \`shuffle_partitions\` partitions): \`"groupBy"\`, \`"join"\`, \`"distinct"\`, \`"repartition"\`, \`"orderBy"\`
- **Actions** (trigger execution): \`"count"\`, \`"show"\`, \`"collect"\`, \`"write"\`

Rules:
1. Raise \`ValueError\` if any operation name is unknown.
2. If \`ops\` contains **no action**, lazy evaluation applies: return \`{"executed": False, "shuffles": 0, "stages": [], "total_tasks": 0}\`.
3. Only operations up to and including the **first** action are part of the first job (ignore anything after the first action).
4. Start Stage 0 with \`input_partitions\` tasks and empty op list. Each narrow op appends to the current stage's \`"ops"\` list. Each wide op ends the current stage (recording \`"shuffle_out": True\`), increments \`shuffles\`, and starts the next stage with \`shuffle_partitions\` tasks and \`"ops": [op]\`.
5. Each stage dict has: \`{"stage_id": int, "ops": list[str], "tasks": int, "shuffle_out": bool}\` (the final stage has \`"shuffle_out": False\`).
6. Return \`{"executed": True, "shuffles": int, "stages": [...], "total_tasks": sum of tasks across stages}\`.`,
            starter: md`NARROW = {"filter", "select", "withColumn", "drop", "coalesce", "broadcastJoin"}
WIDE = {"groupBy", "join", "distinct", "repartition", "orderBy"}
ACTIONS = {"count", "show", "collect", "write"}


def plan_dag(ops, input_partitions, shuffle_partitions=200):
    """Simulate Spark's lazy DAG stage splitter for the first job."""
    return {"executed": False, "shuffles": 0, "stages": [], "total_tasks": 0}


pipeline = ["filter", "withColumn", "broadcastJoin", "groupBy", "select", "orderBy", "write"]
print(plan_dag(pipeline, input_partitions=16, shuffle_partitions=8))
`,
            solution: md`NARROW = {"filter", "select", "withColumn", "drop", "coalesce", "broadcastJoin"}
WIDE = {"groupBy", "join", "distinct", "repartition", "orderBy"}
ACTIONS = {"count", "show", "collect", "write"}


def plan_dag(ops, input_partitions, shuffle_partitions=200):
    """Simulate Spark's lazy DAG stage splitter for the first job."""
    known = NARROW | WIDE | ACTIONS
    for op in ops:
        if op not in known:
            raise ValueError(f"Unknown Spark operation: {op}")

    action_idx = next((i for i, op in enumerate(ops) if op in ACTIONS), None)
    if action_idx is None:
        return {"executed": False, "shuffles": 0, "stages": [], "total_tasks": 0}

    job_ops = ops[:action_idx]
    stages = [{"stage_id": 0, "ops": [], "tasks": input_partitions, "shuffle_out": False}]
    shuffles = 0

    for op in job_ops:
        if op in NARROW:
            stages[-1]["ops"].append(op)
        elif op in WIDE:
            stages[-1]["shuffle_out"] = True
            shuffles += 1
            stages.append({
                "stage_id": len(stages),
                "ops": [op],
                "tasks": shuffle_partitions,
                "shuffle_out": False,
            })

    total_tasks = sum(s["tasks"] for s in stages)
    return {
        "executed": True,
        "shuffles": shuffles,
        "stages": stages,
        "total_tasks": total_tasks,
    }


pipeline = ["filter", "withColumn", "broadcastJoin", "groupBy", "select", "orderBy", "write"]
print(plan_dag(pipeline, input_partitions=16, shuffle_partitions=8))
`,
            hints: [
              'First validate every operation against NARROW | WIDE | ACTIONS and raise ValueError on any unknown name.',
              'Find the index of the first action. If there is none, return {"executed": False, "shuffles": 0, "stages": [], "total_tasks": 0}.',
              'Iterate over ops[:action_idx]. Append narrow ops to stages[-1]["ops"]. On a wide op, set stages[-1]["shuffle_out"] = True, increment shuffles, and append a new stage with tasks=shuffle_partitions and ops=[op].',
              'Sum s["tasks"] across stages for total_tasks.',
            ],
            solutionExplanation: md`This simulator mirrors Spark's \`DAGScheduler\`:

- **No action → no execution.** Lazy transformations alone cost zero cluster time.
- **Narrow ops pipeline together.** In \`["filter", "withColumn", "broadcastJoin", "groupBy", "select", "orderBy", "write"]\`, \`filter\`, \`withColumn\`, and \`broadcastJoin\` all execute in **Stage 0** (16 tasks) with zero shuffle!
- **Wide ops split stages.** \`groupBy\` triggers Shuffle #1 (starting Stage 1 with 8 tasks, also pipelining the following \`select\`), and \`orderBy\` triggers Shuffle #2 (starting Stage 2 with 8 tasks). Total: 3 stages, 2 shuffles, 32 tasks.
- Notice why tuning \`shuffle_partitions\` locally matters: with the default \`200\`, Stage 1 and Stage 2 would launch 400 tasks instead of 16!`,
            tests: [
              {
                name: 'Lazy pipeline without an action executes 0 stages',
                code: md`res = plan_dag(["filter", "groupBy", "select"], input_partitions=16, shuffle_partitions=8)
assert res == {"executed": False, "shuffles": 0, "stages": [], "total_tasks": 0}, f"Expected lazy non-execution, got {res}"`,
              },
              {
                name: 'Narrow-only pipeline stays in 1 stage with 0 shuffles',
                code: md`res = plan_dag(["filter", "select", "withColumn", "broadcastJoin", "count"], input_partitions=12, shuffle_partitions=8)
assert res["executed"] is True and res["shuffles"] == 0, f"Expected 0 shuffles, got {res}"
assert len(res["stages"]) == 1 and res["total_tasks"] == 12, f"Expected 1 stage of 12 tasks, got {res}"
assert res["stages"][0]["ops"] == ["filter", "select", "withColumn", "broadcastJoin"]
assert res["stages"][0]["shuffle_out"] is False`,
              },
              {
                name: 'Wide transformations split stages and apply shuffle_partitions',
                code: md`res = plan_dag(["filter", "withColumn", "broadcastJoin", "groupBy", "select", "orderBy", "write"], 16, 8)
assert res["executed"] is True and res["shuffles"] == 2, f"Expected 2 shuffles, got {res}"
assert len(res["stages"]) == 3, f"Expected 3 stages, got {len(res['stages'])}"
assert res["stages"][0] == {"stage_id": 0, "ops": ["filter", "withColumn", "broadcastJoin"], "tasks": 16, "shuffle_out": True}
assert res["stages"][1] == {"stage_id": 1, "ops": ["groupBy", "select"], "tasks": 8, "shuffle_out": True}
assert res["stages"][2] == {"stage_id": 2, "ops": ["orderBy"], "tasks": 8, "shuffle_out": False}
assert res["total_tasks"] == 32, f"Expected 32 tasks (16+8+8), got {res['total_tasks']}"`,
              },
              {
                name: 'Unknown operations raise ValueError and ops after first action are ignored',
                code: md`raised = False
try:
    plan_dag(["filter", "magicOp", "count"], 4)
except ValueError:
    raised = True
assert raised, "Unknown operation should raise ValueError"
res = plan_dag(["filter", "count", "groupBy", "write"], 4, 8)
assert res["shuffles"] == 0 and len(res["stages"]) == 1, f"Ops after first action should not be in job 0: {res}"`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

At Kestrel Goods, engineers prototype transformations locally against a 1% Parquet sample with \`local[2]\` and \`shuffle.partitions=8\`, verify the exact stage count and DAG in \`localhost:4040\`, and then submit the **identical** PySpark code to EMR Serverless or Kubernetes with cluster-sized memory and partitions. Understanding lazy evaluation and narrow/wide boundaries is what lets you review a pull request and spot an accidental extra shuffle before it burns $500 of cloud compute.`,
        },
      ],
      commonMistakes: [
        'Leaving `spark.sql.shuffle.partitions` at 200 on local dev runs, turning a 2-second test into 30 seconds of scheduling overhead',
        'Calling `.collect()` or `.toPandas()` on a multi-gigabyte DataFrame and crashing the Driver with OutOfMemoryError',
        'Forgetting `spark.stop()` in scripts or notebooks, leaving orphaned Java processes holding gigabytes of RAM',
        'Installing Java 8 or 11 (dropped in Spark 4.0) or an unsupported newer JDK instead of Java 17, 21 or 25',
        'Assuming `broadcastJoin` causes a full shuffle of the large table — it is a narrow map-side join on the large side',
      ],
      troubleshooting: [
        {
          problem: 'PySpark fails to start with `JAVA_GATEWAY_EXITED` or `UnsupportedClassVersionError`.',
          fix: 'Check `java -version`. Install OpenJDK 17 (`brew install openjdk@17` on macOS or `sudo apt install openjdk-17-jdk-headless` on Ubuntu) and export `JAVA_HOME` before launching Python.',
        },
        {
          problem: 'Local Spark runs slowly and freezes an 8 GB Linux laptop.',
          fix: 'Switch `.master("local[*]")` to `.master("local[2]")`, set `spark.driver.memory=1g`, lower `spark.sql.shuffle.partitions=8`, and close browser tabs before running large tests.',
        },
      ],
      references: [
        { title: 'Apache Spark — Cluster Mode Overview', url: 'https://spark.apache.org/docs/latest/cluster-overview.html', publisher: APACHE },
        { title: 'Apache Spark — Spark Connect Overview', url: 'https://spark.apache.org/docs/latest/spark-connect-overview.html', publisher: APACHE },
        { title: 'PySpark — Getting Started & Quickstart', url: 'https://spark.apache.org/docs/latest/api/python/getting_started/index.html', publisher: APACHE },
        { title: 'Official Apache Spark Docker Image', url: 'https://hub.docker.com/r/apache/spark', publisher: DOCKER },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p5-spark-dataframes-sql-parquet',
      title: 'PySpark DataFrames, Spark SQL, Parquet I/O, and Catalyst',
      summary:
        'Write high-speed PySpark DataFrames and Spark SQL with explicit schemas, columnar Parquet reads and writes, Catalyst query plan inspection, and Arrow-backed Pandas UDFs.',
      minutes: 90,
      tier: 'local',
      objectives: [
        'Enforce explicit StructType schemas on reads to eliminate double scans and silent schema drift',
        'Read and write Parquet files cleanly using partition pruning and avoiding the small-files problem',
        'Write equivalent transformations in PySpark DataFrame API and Spark SQL, understanding why Catalyst executes both identically',
        'Read the four Catalyst optimization stages and trace a real query through explain("extended") and explain("formatted")',
        'Find column pruning, partition pruning and predicate pushdown in a Parquet scan node (ReadSchema, PartitionFilters, PushedFilters)',
        'Identify Exchange, HashAggregate partial/final, BroadcastHashJoin vs SortMergeJoin, whole-stage codegen markers and AdaptiveSparkPlan isFinalPlan in a physical plan, and explain what AQE changed after execution',
        'Avoid row-by-row Python UDFs in favor of native functions or Apache Arrow-backed Pandas UDFs',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why DataFrame discipline matters

Two PySpark scripts can compute the exact same business metric on 500 GB of Kestrel Goods orders — one finishes in **45 seconds**, the other takes **38 minutes**. The difference is rarely cluster size; it comes down to four decisions:

1. **Schema definition:** Did you hand Spark an explicit \`StructType\` or force \`inferSchema=True\` to scan the raw CSV/JSON twice?
2. **File format & layout:** Are you reading/writing **Parquet** with sensible partition columns, or scanning raw text and creating 50,000 tiny 20 KB files?
3. **Catalyst visibility:** Did you use native \`pyspark.sql.functions\` / Spark SQL so Catalyst can push filters down and compile Tungsten bytecode?
4. **Python boundary crossings:** Did you accidentally wrap simple math in a row-by-row \`@udf\` that serializes every single row out of the JVM into Python?

## Explicit schemas and Parquet I/O

For CSV and JSON files, \`inferSchema=True\` forces Spark to run an extra full-file job just to guess data types — and if a column happens to have only integers in day 1's file (\`order_code = 1042\`) and a string on day 2 (\`A-1042\`), your downstream table silently corrupts or fails. Always declare an explicit \`StructType\` for raw sources:

\`\`\`python
from pyspark.sql import functions as F
from pyspark.sql.types import (
    StructType, StructField, IntegerType, StringType, DecimalType, TimestampType
)

order_schema = StructType([
    StructField("order_id", IntegerType(), nullable=False),
    StructField("customer_id", IntegerType(), nullable=False),
    StructField("order_ts", TimestampType(), nullable=False),
    StructField("status", StringType(), nullable=False),
    StructField("amount", DecimalType(10, 2), nullable=False),
])

raw_orders = (
    spark.read
    .schema(order_schema)
    .option("mode", "PERMISSIVE")
    .option("columnNameOfCorruptRecord", "_corrupt_record")
    .json("data/raw/orders/")
)
\`\`\`

When writing curated tables, write **Parquet** (or an Iceberg/Delta table backed by Parquet, covered in Phase 7). Parquet embeds the schema in each file's footer, stores values column-by-column, compresses 4–10× better than JSON/CSV, and records min/max statistics per row group so Spark skips irrelevant row groups automatically (**predicate pushdown**):

\`\`\`python
(
    raw_orders
    .withColumn("order_date", F.to_date("order_ts"))
    .repartition("order_date")            # avoid 200 tiny files per date!
    .write
    .mode("overwrite")
    .option("partitionOverwriteMode", "dynamic")  # overwrite ONLY affected dates
    .partitionBy("order_date")
    .parquet("data/curated/orders/")
)
\`\`\`

Notice the \`partitionBy("order_date")\` choice: pick a **low-to-medium cardinality** column that queries filter on (typically date). Never partition by \`order_id\` or \`customer_id\` — millions of partition folders destroy cloud object-store listing performance and produce the **small-files problem**.`,
        },
        {
          type: 'text',
          md: md`## Catalyst Optimizer & Tungsten: inside df.explain("formatted")

Whether you write PySpark DataFrames or **Spark SQL** (\`df.createOrReplaceTempView("orders"); spark.sql("SELECT ...")\`), Spark parses both into the exact same **Logical Plan** and passes it through the four phases of the **Catalyst Optimizer**:

1. **Analysis:** Resolves column names and types against the Catalog (catching typos before a cluster wakes up).
2. **Logical Optimization:** Applies rule-based rewrites — **predicate pushdown** (moves \`WHERE\` filters before joins and into Parquet scans), **projection pruning** (drops columns never referenced downstream), and **constant folding** (\`1 + 1\` → \`2\`).
3. **Physical Planning:** Generates candidate execution strategies (e.g. Broadcast Hash Join vs Sort-Merge Join) and picks the lowest-cost plan.
4. **Code Generation (Project Tungsten):** Fuses pipelined operators into tight Java bytecode (\`WholeStageCodegen\`) operating directly on off-heap binary memory — eliminating virtual method calls and JVM garbage collection overhead.

\`\`\`mermaid
flowchart LR
  SQL["PySpark DataFrame<br/>or Spark SQL"] --> U["Unresolved<br/>Logical Plan"]
  U -- "1. Analysis<br/>(Catalog)" --> A["Analyzed<br/>Logical Plan"]
  A -- "2. Logical Opt<br/>(Pushdown / Pruning)" --> O["Optimized<br/>Logical Plan"]
  O -- "3. Physical Plan<br/>(Join / Cost)" --> P["Selected<br/>Physical Plan"]
  P -- "4. Tungsten<br/>WholeStageCodegen" --> B["Compiled<br/>JVM Bytecode"]
\`\`\``,
        },
        {
          type: 'text',
          md: md`## Worked walkthrough: one query, read from real Spark output

Everything in this walkthrough is **real output from Apache Spark 4.3.0**, the release on spark.apache.org on 2026-12-03. It was produced with the official \`apache/spark:4.3.0-python3\` Docker image (Java 21), \`local[2]\` and \`spark.sql.shuffle.partitions=8\`. The plans are quoted verbatim; where a very long line is cut, the text says so. Node names and tags drift between Spark versions, so learn the *method* of reading a plan, not the exact strings.

The data is a small synthetic slice of Kestrel Goods, written as Parquet:

- **\`orders\`**: 60,000 rows, 7 columns (\`order_id\`, \`customer_id\`, \`status\`, \`amount\`, \`shipping_note\`, \`top_sku\`, \`order_date\`), written with \`partitionBy("order_date")\` into **90 daily folders** (2026-09-01 to 2026-11-29), 1.5 MB in total.
- **\`customers\`**: 2,000 rows, 4 columns (\`customer_id\`, \`name\`, \`country\`, \`segment\`), one 19 KB file.

The question: *delivered revenue and order count per customer country, for orders since 1 November.*

\`\`\`python
from pyspark.sql import functions as F

o = spark.read.parquet("/tmp/shop/orders")
c = spark.read.parquet("/tmp/shop/customers")

q = (
    o.filter((F.col("status") == "delivered") & (F.col("order_date") >= "2026-11-01"))
     .join(c, "customer_id")
     .groupBy("country")
     .agg(F.sum("amount").alias("revenue"), F.count("*").alias("orders"))
)
\`\`\`

To rebuild the same tables yourself (any Spark 4.x session; the exact row counts below match this generator on \`local[2]\`):

\`\`\`python
countries = ["DE", "FR", "GB", "ES", "IT", "NL", "PL", "SE"]
segments = ["retail", "wholesale", "vip"]
statuses = ["delivered", "delivered", "delivered", "shipped", "cancelled", "returned"]
pick = lambda values, idx: F.element_at(F.array(*[F.lit(v) for v in values]), idx.cast("int"))

customers = spark.range(1, 2001).select(
    F.col("id").cast("int").alias("customer_id"),
    F.concat(F.lit("Customer "), F.col("id")).alias("name"),
    pick(countries, F.col("id") % 8 + 1).alias("country"),
    pick(segments, F.col("id") % 3 + 1).alias("segment"),
)
customers.coalesce(1).write.mode("overwrite").parquet("/tmp/shop/customers")

orders = spark.range(1, 60001).select(
    F.col("id").cast("int").alias("order_id"),
    (F.floor(F.rand(1) * 2000) + 1).cast("int").alias("customer_id"),
    pick(statuses, F.floor(F.rand(2) * 6) + 1).alias("status"),
    F.date_add(F.lit("2026-09-01").cast("date"), F.floor(F.rand(3) * 90).cast("int")).alias("order_date"),
    F.round(F.lit(5) + F.rand(4) * 295, 2).alias("amount"),
    F.concat(F.lit("gift note "), F.col("id")).alias("shipping_note"),
    F.concat(F.lit("SKU-"), (F.floor(F.rand(5) * 900) + 100).cast("int")).alias("top_sku"),
)
orders.repartition("order_date").write.mode("overwrite").partitionBy("order_date").parquet("/tmp/shop/orders")
\`\`\`

The same logic in Spark SQL (\`o.createOrReplaceTempView("orders")\` and so on) produces an identical plan, because both front-ends build the same Catalyst tree.

### Step 1: the logical plans (\`q.explain(mode="extended")\`)

\`explain(mode="extended")\` prints four plans: Parsed, Analyzed, Optimized (all *logical*: what to compute, not how) and Physical. Here are the first and third, verbatim:

\`\`\`text
== Parsed Logical Plan ==
'Aggregate ['country], ['country, 'sum('amount) AS revenue#26, 'count(*) AS orders#27]
+- Project [customer_id#14, order_id#13, status#15, amount#16, shipping_note#17, top_sku#18, order_date#19, name#21, country#22, segment#23]
   +- Join Inner, (customer_id#14 = customer_id#20)
      :- Filter ((status#15 = delivered) AND (order_date#19 >= cast(2026-11-01 as date)))
      :  +- Relation [order_id#13,customer_id#14,status#15,amount#16,shipping_note#17,top_sku#18,order_date#19] parquet
      +- Relation [customer_id#20,name#21,country#22,segment#23] parquet
\`\`\`

\`\`\`text
== Optimized Logical Plan ==
Aggregate [country#22], [country#22, sum(amount#16) AS revenue#26, count(1) AS orders#27L]
+- Project [amount#16, country#22]
   +- Join Inner, (customer_id#14 = customer_id#20)
      :- Project [customer_id#14, amount#16]
      :  +- Filter (((isnotnull(status#15) AND isnotnull(order_date#19)) AND ((status#15 = delivered) AND (order_date#19 >= 2026-11-01))) AND isnotnull(customer_id#14))
      :     +- Relation [order_id#13,customer_id#14,status#15,amount#16,shipping_note#17,top_sku#18,order_date#19] parquet
      +- Project [customer_id#20, country#22]
         +- Filter isnotnull(customer_id#20)
            +- Relation [customer_id#20,name#21,country#22,segment#23] parquet
\`\`\`

How to read them:

- **The \`#14\`-style numbers are attribute ids.** One id is one column, wherever it appears. \`customer_id#14\` (from \`orders\`) and \`customer_id#20\` (from \`customers\`) are two different columns; the join condition ties them together. In the Parsed plan \`'country\` still has a leading quote: the name is *unresolved*. The Analyzed plan (not shown) is the same tree with every name resolved against the catalog and typed (\`country: string, revenue: double, orders: bigint\`). A typo in a column name fails here, before any task runs.
- **Column pruning.** \`Relation\` lists all 7 \`orders\` columns, but in the Optimized plan the first thing above it is \`Project [customer_id#14, amount#16]\`: \`order_id\`, \`shipping_note\` and \`top_sku\` are never needed, and \`name\` and \`segment\` are dropped on the \`customers\` side. The Parsed plan's \`Project\` with 10 columns is what \`join(c, "customer_id")\` adds; Catalyst replaced it with \`Project [amount#16, country#22]\`.
- **Filters stay glued to the source.** I wrote the filter before the join, and it sits directly on the \`orders\` \`Relation\`. Had I written it after the join, Catalyst would move it here (the "predicate pushdown" from the earlier quiz).
- **Inferred filters.** The Optimized plan contains \`isnotnull(customer_id#14)\`, \`isnotnull(status#15)\` and \`isnotnull(order_date#19)\` that you never wrote. An inner join on \`=\` and a comparison like \`status = 'delivered'\` can never be true for NULL, so Catalyst adds the NULL checks.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-plan-inferred-isnotnull',
              prompt:
                md`The Optimized Logical Plan contains \`isnotnull(customer_id#14)\` on the \`orders\` side, but the code never wrote that condition. Where did it come from?`,
              options: [
                md`Catalyst inferred it: an inner join on \`customer_id = customer_id\` can never match a NULL key, so NULL rows can be dropped before the join`,
                md`Parquet adds a NOT NULL filter to every column automatically`,
                md`Adaptive Query Execution inserted it at runtime after measuring the data`,
                md`It is a bug: Spark rewrote the query and may return different results`,
              ],
              answer: 0,
              explanation:
                md`The optimizer derives extra constraints from the predicates you did write. For an inner equi-join, rows with a NULL key cannot match, so removing them early is safe and shrinks the data entering the join. Parquet does not add filters, AQE only acts on the physical plan between stages, and the rewrite is result-preserving by design.`,
              tags: ['spark-catalyst', 'spark-explain'],
            },
          ],
        },
        {
          type: 'text',
          md: md`### Step 2: the physical plan before the job runs (\`q.explain("formatted")\`)

\`explain("formatted")\` splits the physical plan into an **outline** (the tree) and **node details** (the numbered blocks below it). Read the tree from the **leaves up**: the deepest nodes run first, and the number in brackets is the key into the details.

\`\`\`text
== Physical Plan ==
AdaptiveSparkPlan (12)
+- HashAggregate (11)
   +- Exchange (10)
      +- HashAggregate (9)
         +- Project (8)
            +- BroadcastHashJoin Inner BuildRight (7)
               :- Project (3)
               :  +- Filter (2)
               :     +- Scan parquet  (1)
               +- BroadcastExchange (6)
                  +- Filter (5)
                     +- Scan parquet  (4)
\`\`\`

Two scans (leaves \`(1)\` and \`(4)\`), the small side wrapped in a \`BroadcastExchange\`, a \`BroadcastHashJoin\`, then aggregation in two halves around one \`Exchange\`. The details of the \`orders\` scan are where the Parquet savings show up:

\`\`\`text
(1) Scan parquet 
Output [4]: [customer_id#14, status#15, amount#16, order_date#19]
Batched: true
Location: InMemoryFileIndex [file:/tmp/shop/orders]
PartitionFilters: [isnotnull(order_date#19), (order_date#19 >= 2026-11-01)]
PushedFilters: [IsNotNull(status), EqualTo(status,delivered), IsNotNull(customer_id)]
ReadSchema: struct<customer_id:int,status:string,amount:double>
\`\`\`

Four lines tell the whole I/O story:

| Line | What it proves in this plan |
|---|---|
| \`ReadSchema: struct<customer_id:int,status:string,amount:double>\` | **Column pruning.** Parquet stores each column separately, so only 3 of the 7 columns are read from disk. \`Output [4]\` has one more column, \`order_date\`, which is not read from the files at all: it comes from the folder name. |
| \`PartitionFilters: [isnotnull(order_date#19), (order_date#19 >= 2026-11-01)]\` | **Partition pruning.** Spark lists the 90 date folders and opens only the 29 that match. This is the cheapest saving there is: files that are never opened. |
| \`PushedFilters: [IsNotNull(status), EqualTo(status,delivered), IsNotNull(customer_id)]\` | **Predicate pushdown.** These conditions are *handed to the Parquet reader*, which compares them with each row group's min/max statistics and can skip a whole group. |
| \`Batched: true\` | The vectorized Parquet reader returns column batches; \`ColumnarToRow\` (visible later) converts them for the row-based operators above. |

\`PushedFilters\` is an offer, not a measurement. Spark still keeps \`(2) Filter\` above the scan, and it re-checks every row it receives. In *this* data \`status\` is random inside every file, so every row group contains some \`delivered\` rows and the reader skips nothing. Pushdown pays when the filtered column is clustered or sorted in the files (for example, a table written sorted by \`status\`); the plan alone cannot tell you how many row groups were skipped, the **Spark UI SQL tab** shows the real row counts.

The numbers behind the plan, measured on this data: 19,436 of the 60,000 rows live in the 29 surviving folders, and 9,761 of those are \`delivered\`. So after pruning and filtering, about **16%** of the table reaches the join.

The rest of the tree, node by node:

| Node | What it does |
|---|---|
| \`Filter (2)\`, \`Project (3)\` | Re-check \`status = 'delivered'\` and keep two columns (\`customer_id\`, \`amount\`). |
| \`BroadcastExchange (6)\` + \`BroadcastHashJoin Inner BuildRight (7)\` | \`customers\` (19 KB, far below the 10 MB default of \`spark.sql.autoBroadcastJoinThreshold\`) is copied to every executor as a hash table (**BuildRight**: the right side is the build side). Each \`orders\` row probes it in place, so **\`orders\` is never shuffled for the join**. |
| \`HashAggregate (9)\` with \`partial_sum\`, \`partial_count\` | Map-side combine: each task pre-aggregates its own rows by \`country\`. |
| \`Exchange (10)\`: \`hashpartitioning(country#22, 8)\` | **The only shuffle.** Rows are routed by the hash of \`country\` into 8 partitions (8 is \`spark.sql.shuffle.partitions\`). It is also a **stage boundary**. Only partial aggregates cross the network, a handful of rows per task instead of 9,761 order rows. |
| \`HashAggregate (11)\` with \`sum\`, \`count\` | Final merge of the partials per country. |
| \`AdaptiveSparkPlan (12)\`, \`isFinalPlan=false\` | The wrapper added by AQE. \`false\` means "this is the *initial* plan; nothing has run, so it may still change." |

A fast review habit: **count the lines that say \`Exchange\`** (not \`BroadcastExchange\`). Each is a shuffle, and shuffles dominate the cost of a Spark job.

For \`customers\` the same readout is shorter, because there is nothing to prune by folder:

\`\`\`text
(4) Scan parquet 
Output [2]: [customer_id#20, country#22]
Batched: true
Location: InMemoryFileIndex [file:/tmp/shop/customers]
PushedFilters: [IsNotNull(customer_id)]
ReadSchema: struct<customer_id:int,country:string>
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p5-q-plan-pushdown-meaning',
              prompt:
                md`A teammate says: "\`PushedFilters\` lists \`EqualTo(status,delivered)\` and there is still a \`Filter\` node right above the scan, so the pushdown failed." Is the teammate right?`,
              answer: false,
              explanation:
                md`No. \`PushedFilters\` means the predicate was offered to the Parquet reader for row-group skipping; Spark deliberately keeps a \`Filter\` above the scan to re-check the rows the reader returns, because pushdown is best-effort. The real warning sign is the opposite one: a predicate you wrote that is *missing* from \`PushedFilters\` (and \`PartitionFilters\`), which usually means something opaque such as a Python UDF is in the way.`,
              tags: ['spark-catalyst', 'spark-explain', 'spark-parquet'],
            },
          ],
        },
        {
          type: 'text',
          md: md`### Step 3: after the job runs: the final plan, Tungsten markers and what AQE changed

Plans from \`explain\` are only *initial* until a query has executed. Run the action on the same DataFrame object, then explain it again:

\`\`\`python
q.collect()                # run it
q.explain("formatted")     # now isFinalPlan=true and the plan has two sections
\`\`\`

Spark prints a **Final Plan** (what actually ran) and, below it, the **Initial Plan** (what you saw in step 2). The final tree:

\`\`\`text
== Physical Plan ==
AdaptiveSparkPlan (27)
+- == Final Plan ==
   ResultQueryStage (17)
   +- * HashAggregate (16)
      +- AQEShuffleRead (15), coalesced
         +- ShuffleQueryStage (14), Statistics(sizeInBytes=640.0 B, rowCount=16)
            +- Exchange (13)
               +- * HashAggregate (12)
                  +- * Project (11)
                     +- * BroadcastHashJoin Inner BuildRight (10)
                        :- * Project (4)
                        :  +- * Filter (3)
                        :     +- * ColumnarToRow (2)
                        :        +- Scan parquet  (1)
                        +- BroadcastQueryStage (9), Statistics(sizeInBytes=32.0 MiB, rowCount=2.00E+3)
                           +- BroadcastExchange (8)
                              +- * Filter (7)
                                 +- * ColumnarToRow (6)
                                    +- Scan parquet  (5)
+- == Initial Plan ==
   HashAggregate (26)
   +- Exchange (25)
      +- HashAggregate (24)
         +- Project (23)
            +- BroadcastHashJoin Inner BuildRight (22)
               :- Project (19)
               :  +- Filter (18)
               :     +- Scan parquet  (1)
               +- BroadcastExchange (21)
                  +- Filter (20)
                     +- Scan parquet  (5)
\`\`\`

Three new things appear.

**1. The \`*\` markers are Tungsten's whole-stage code generation.** Operators with a \`*\` (and, in the node details, \`[codegen id : n]\`) are fused by \`WholeStageCodegen\` into **one generated Java method per stage**, instead of a chain of separate operator objects passing rows through virtual calls. The classic \`explain()\` text shows the same grouping as a number, \`*(n)\`:

\`\`\`text
== Physical Plan ==
AdaptiveSparkPlan isFinalPlan=true
+- == Final Plan ==
   ResultQueryStage 2
   +- *(3) HashAggregate(keys=[country#22], functions=[sum(amount#16), count(1)])
      +- AQEShuffleRead coalesced
         +- ShuffleQueryStage 1
            +- Exchange hashpartitioning(country#22, 8), ENSURE_REQUIREMENTS, [plan_id=207]
               +- *(2) HashAggregate(keys=[country#22], functions=[partial_sum(amount#16), partial_count(1)])
                  +- *(2) Project [amount#16, country#22]
                     +- *(2) BroadcastHashJoin [customer_id#14], [customer_id#20], Inner, BuildRight, false, false
                        :- *(2) Project [customer_id#14, amount#16]
                        :  +- *(2) Filter ((isnotnull(status#15) AND (status#15 = delivered)) AND isnotnull(customer_id#14))
                        :     +- *(2) ColumnarToRow
\`\`\`

(The \`FileScan parquet\` line under the last \`ColumnarToRow\` is a 500-character line, already shown in step 2, so it is cut here.) So the orders pipeline, \`ColumnarToRow\`, \`Filter\`, \`Project\`, \`BroadcastHashJoin\`, \`Project\` and the partial \`HashAggregate\`, is *one* loop, \`*(2)\`, over each batch. The broadcast side is its own unit \`*(1)\`, and the final merge is \`*(3)\`. Every \`Exchange\` ends a unit, because rows must be written to shuffle files there. Not starred: \`Scan parquet\` itself, \`AQEShuffleRead\` and the query stages. The pre-run plan in step 2 has no \`*\` and no \`[codegen id : n]\` at all: code generation only appears once a stage is prepared for execution. That is the other half of Tungsten: besides codegen, it keeps rows in a compact binary format instead of JVM objects, so the fused loop works on raw bytes with little garbage-collection pressure.

**2. Query stages with real statistics.** AQE cuts the plan at every \`Exchange\`, runs that part first, and *measures* it. \`ShuffleQueryStage (14), Statistics(sizeInBytes=640.0 B, rowCount=16)\` is the measured output of the partial aggregation: 16 rows and 640 bytes were all that crossed the network. With the planned 8 shuffle partitions holding 640 bytes in total, there is nothing worth keeping apart, so the next node is \`AQEShuffleRead (15), coalesced\`: AQE merged the partitions into fewer, bigger reads (the target is \`spark.sql.adaptive.advisoryPartitionSizeInBytes\`, 64 MB by default). On a real 500 GB job the same mechanism removes thousands of tiny tasks; here it just removes the pointless ones.

**3. The \`sizeInBytes=32.0 MiB\` on \`BroadcastQueryStage (9)\` is not the size of \`customers\`.** The 2,000 customer rows measure 62.5 KiB in the shuffle statistics of the next example, and the Parquet file is 19 KB. Treat that statistic as an internal estimate and read its \`rowCount\` instead.

AQE can also change a **join strategy** after seeing real sizes. Take away the planner's ability to choose a broadcast join in advance (\`spark.sql.autoBroadcastJoinThreshold\` set to \`-1\`) while leaving the adaptive threshold at 10 MB (\`spark.sql.adaptive.autoBroadcastJoinThreshold\`, which defaults to the static value), then run and explain again:

\`\`\`python
spark.conf.set("spark.sql.autoBroadcastJoinThreshold", "-1")
spark.conf.set("spark.sql.adaptive.autoBroadcastJoinThreshold", "10485760")
q2 = (
    o.filter((F.col("status") == "delivered") & (F.col("order_date") >= "2026-11-01"))
     .join(c, "customer_id")
     .groupBy("country")
     .agg(F.sum("amount").alias("revenue"), F.count("*").alias("orders"))
)
q2.collect()
q2.explain("formatted")
\`\`\`

\`\`\`text
== Physical Plan ==
AdaptiveSparkPlan (36)
+- == Final Plan ==
   ResultQueryStage (23)
   +- * HashAggregate (22)
      +- AQEShuffleRead (21), coalesced
         +- ShuffleQueryStage (20), Statistics(sizeInBytes=320.0 B, rowCount=8)
            +- Exchange (19)
               +- * HashAggregate (18)
                  +- * Project (17)
                     +- * BroadcastHashJoin Inner BuildRight (16)
                        :- AQEShuffleRead (7), local
                        :  +- ShuffleQueryStage (6), Statistics(sizeInBytes=228.8 KiB, rowCount=9.76E+3)
                        :     +- Exchange (5)
                        :        +- * Project (4)
                        :           +- * Filter (3)
                        :              +- * ColumnarToRow (2)
                        :                 +- Scan parquet  (1)
                        +- BroadcastQueryStage (15), Statistics(sizeInBytes=32.0 MiB, rowCount=2.00E+3)
                           +- BroadcastExchange (14)
                              +- AQEShuffleRead (13), local
                                 +- ShuffleQueryStage (12), Statistics(sizeInBytes=62.5 KiB, rowCount=2.00E+3)
                                    +- Exchange (11)
                                       +- * Filter (10)
                                          +- * ColumnarToRow (9)
                                             +- Scan parquet  (8)
+- == Initial Plan ==
   HashAggregate (35)
   +- Exchange (34)
      +- HashAggregate (33)
         +- Project (32)
            +- SortMergeJoin Inner (31)
               :- Sort (27)
               :  +- Exchange (26)
               :     +- Project (25)
               :        +- Filter (24)
               :           +- Scan parquet  (1)
               +- Sort (30)
                  +- Exchange (29)
                     +- Filter (28)
                        +- Scan parquet  (8)
\`\`\`

Read the two halves against each other. The **Initial Plan** (bottom) chose \`SortMergeJoin\`, with a \`Sort\` and an \`Exchange\` on both sides. After the two shuffle stages ran, AQE saw about 9,760 rows (228.8 KiB) and 2,000 rows (62.5 KiB), decided the small side qualified, and the **Final Plan** (top) runs a \`BroadcastHashJoin\`, with \`AQEShuffleRead ... local\` so the already-written shuffle files are read locally instead of over the network. The docs say candidly why this is a second choice: the shuffles \`Exchange (5)\` and \`Exchange (11)\` had *already happened*. Planning the broadcast up front (step 2) saves them entirely.

\`\`\`mermaid
flowchart LR
  I["Initial plan<br/>isFinalPlan=false"] --> S["Run the stages<br/>below an Exchange"]
  S --> M["Measure real<br/>shuffle statistics"]
  M --> R["Re-optimize the<br/>remaining plan"]
  R -->|"more Exchanges left"| S
  R -->|"none left"| F["Final plan<br/>isFinalPlan=true"]
\`\`\`
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-plan-aqe-final',
              prompt:
                md`\`q.explain("formatted")\` printed \`AdaptiveSparkPlan\` with \`isFinalPlan=false\` and no \`[codegen id : n]\` tags. A colleague runs \`q.collect()\` and prints the plan again. What do they see?`,
              options: [
                md`Exactly the same plan: \`explain\` never changes`,
                md`A **Final Plan** and an **Initial Plan** section with \`isFinalPlan=true\`, \`*\` markers or \`[codegen id : n]\` tags, and query stages that carry measured \`Statistics(...)\``,
                md`A completely new plan with a different join order chosen by the Driver's cost model before any data moved`,
                md`An error, because a DataFrame cannot be explained after an action`,
              ],
              answer: 1,
              explanation:
                md`Before execution the adaptive plan is only the initial one. Once the stages have run, AQE has replaced parts of it using real statistics and the whole-stage-codegen units exist, so the same DataFrame prints both the final and the initial plan. (Explain the *same* DataFrame object you ran the action on: a different DataFrame built from it keeps its own, unexecuted plan.)`,
              tags: ['spark-aqe', 'spark-explain', 'spark-tungsten'],
            },
          ],
        },
        {
          type: 'text',
          md: md`### Step 4: three one-line changes, three different plans

The fastest way to learn plan reading is to change the code and watch the plan move. All three runs below use the same data and query, on Spark 4.3.0.

**A. Switch broadcasting off** (\`spark.sql.autoBroadcastJoinThreshold\` = \`-1\`). The planner can no longer pick a broadcast join:

\`\`\`python
spark.conf.set("spark.sql.autoBroadcastJoinThreshold", "-1")
q_a = (
    o.filter((F.col("status") == "delivered") & (F.col("order_date") >= "2026-11-01"))
     .join(c, "customer_id")
     .groupBy("country")
     .agg(F.sum("amount").alias("revenue"), F.count("*").alias("orders"))
)
q_a.explain("formatted")
\`\`\`

\`\`\`text
== Physical Plan ==
AdaptiveSparkPlan (15)
+- HashAggregate (14)
   +- Exchange (13)
      +- HashAggregate (12)
         +- Project (11)
            +- SortMergeJoin Inner (10)
               :- Sort (5)
               :  +- Exchange (4)
               :     +- Project (3)
               :        +- Filter (2)
               :           +- Scan parquet  (1)
               +- Sort (9)
                  +- Exchange (8)
                     +- Filter (7)
                        +- Scan parquet  (6)
\`\`\`

\`SortMergeJoin\` needs both sides sorted and partitioned by the join key, so each side gets an \`Exchange\` and a \`Sort\`: **three shuffles instead of one** (two for the join, one for the aggregation), and the 9,761 order rows now cross the network. This is the plan that hurts at scale, and it is also what you get when \`customers\` has no statistics or is a view the planner cannot size.

**B. Add a broadcast hint**, still with the threshold at \`-1\`:

\`\`\`python
from pyspark.sql import functions as F

q3 = (
    o.filter((F.col("status") == "delivered") & (F.col("order_date") >= "2026-11-01"))
     .join(F.broadcast(c), "customer_id")
     .groupBy("country")
     .agg(F.sum("amount").alias("revenue"), F.count("*").alias("orders"))
)
q3.explain("formatted")
\`\`\`

The hint overrides the threshold (the docs: with a \`BROADCAST\` hint the broadcast join is preferred even when the statistics exceed \`spark.sql.autoBroadcastJoinThreshold\`), and the outline comes back **identical to step 2's tree**: one \`BroadcastHashJoin\`, one \`Exchange\`. The hint is a promise that the side fits in executor memory: never put it on a table that grows.

**C. Replace a native filter with a Python UDF** (threshold back at its 10 MB default):

\`\`\`python
spark.conf.set("spark.sql.autoBroadcastJoinThreshold", "10485760")

@F.udf("boolean")
def is_delivered(s):
    return s == "delivered"

q4 = (
    o.filter(is_delivered("status") & (F.col("order_date") >= "2026-11-01"))
     .join(c, "customer_id")
     .groupBy("country")
     .agg(F.sum("amount").alias("revenue"), F.count("*").alias("orders"))
)
q4.explain("formatted")
\`\`\`

\`\`\`text
== Physical Plan ==
AdaptiveSparkPlan (14)
+- HashAggregate (13)
   +- Exchange (12)
      +- HashAggregate (11)
         +- Project (10)
            +- BroadcastHashJoin Inner BuildRight (9)
               :- Project (5)
               :  +- Filter (4)
               :     +- BatchEvalPython (3)
               :        +- Filter (2)
               :           +- Scan parquet  (1)
               +- BroadcastExchange (8)
                  +- Filter (7)
                     +- Scan parquet  (6)
\`\`\`

\`\`\`text
(1) Scan parquet 
Output [4]: [customer_id#14, status#15, amount#16, order_date#19]
Batched: true
Location: InMemoryFileIndex [file:/tmp/shop/orders]
PartitionFilters: [isnotnull(order_date#19), (order_date#19 >= 2026-11-01)]
PushedFilters: [IsNotNull(customer_id)]
ReadSchema: struct<customer_id:int,status:string,amount:double>
\`\`\`

\`\`\`text
(3) BatchEvalPython
Input [4]: [customer_id#14, status#15, amount#16, order_date#19]
Arguments: [is_delivered(status#15)#86], [pythonUDF0#101]
\`\`\`

Compare with step 2 line by line:

- \`PushedFilters\` shrank from three entries to \`[IsNotNull(customer_id)]\`. **\`EqualTo(status,delivered)\` is gone**: Catalyst cannot look inside Python code, so it cannot turn the UDF into a Parquet condition.
- \`PartitionFilters\` is unchanged: the date condition does not involve the UDF, so folder pruning still works. A UDF costs you *row-level* pushdown, not partition pruning.
- A new node, \`BatchEvalPython (3)\`, sits between the scan filter and the \`Filter\` on \`pythonUDF0\`. Every row that survives the folder pruning, **19,436 of them**, is pickled (in batches), sent to a Python worker process, evaluated by calling the function once per row and sent back, just to learn whether \`status\` is \`delivered\`. In step 2 no Python was involved at all. \`ReadSchema\` is unchanged (still 3 columns), so the damage is CPU and serialization, not extra I/O.

The fix is the one-liner you already know: \`F.col("status") == "delivered"\`, or a \`pandas_udf\` if the logic is truly custom. And the review rule for pull requests: **grep the plan for \`BatchEvalPython\` (or \`ArrowEvalPython\`)** before you grep the code.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p5-q-plan-udf-blocks-pushdown',
              prompt:
                md`After a native filter \`status = 'delivered'\` is replaced by a Python UDF that returns the same answer, the scan's \`PushedFilters\` no longer contains \`EqualTo(status,delivered)\`, and a ___ node appears in the plan because Catalyst cannot see inside the UDF.`,
              answers: [["BatchEvalPython", "ArrowEvalPython"]],
              explanation:
                md`A Python UDF is opaque: Catalyst can neither translate it into a Parquet source filter nor reorder it past other operators, so the plan gains a \`BatchEvalPython\` node (\`ArrowEvalPython\` for Arrow-based UDFs) that ships every surviving row to a Python worker. Partition filters on other columns still apply.`,
              tags: ['spark-udf', 'spark-explain', 'spark-catalyst'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-plan-exchange-count',
              prompt:
                md`Plan A (broadcast join) has one \`Exchange hashpartitioning(country#22, 8)\`. The same query with \`spark.sql.autoBroadcastJoinThreshold=-1\` has three \`Exchange\` nodes and a \`SortMergeJoin\`. Which statement about the extra two shuffles is correct?`,
              options: [
                md`They repartition both join inputs by \`customer_id\`, so the 9,761 filtered order rows and the customer rows are sent across the network before sorting and merging`,
                md`They are the \`BroadcastExchange\` nodes copying \`customers\` to every executor`,
                md`They are harmless: shuffles only matter when a Python UDF is involved`,
                md`They only exist because \`shuffle.partitions\` is 8 and would vanish with 200`,
              ],
              answer: 0,
              explanation:
                md`A sort-merge join needs rows with the same key in the same partition and sorted, so Spark inserts an \`Exchange\` (hash partition by the join key) plus a \`Sort\` on each side. \`BroadcastExchange\` is a different node used by broadcast joins, and the number of shuffle partitions changes how many pieces each shuffle has, not how many shuffles the plan contains.`,
              tags: ['spark-joins', 'spark-shuffle', 'spark-explain'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-explain-plan-reader',
            title: 'Read Spark plans in code: pushdown, shuffles and join strategy',
            difficulty: 'intermediate',
            tags: ['spark-explain', 'spark-catalyst', 'spark-joins', 'python-regex'],
            prompt: md`Pyodide has no Spark, but plans are just text. The folder \`plans/\` holds three **real** \`df.explain("formatted")\` outputs captured from Spark 4.3.0 (the walkthrough above): \`revenue_broadcast.txt\` (step 2), \`revenue_sortmerge.txt\` (broadcasting off) and \`revenue_python_udf.txt\` (a Python UDF filter).

Write \`summarize_plan(text)\` that parses one plan and returns a dict with exactly these keys:

- \`"join"\`: the join operator name, one of \`BroadcastHashJoin\`, \`SortMergeJoin\`, \`ShuffledHashJoin\`, \`BroadcastNestedLoopJoin\`, \`CartesianProduct\`, or \`None\` if the plan has no join.
- \`"shuffles"\`: the number of \`Exchange\` nodes (shuffles). **Do not count \`BroadcastExchange\`.**
- \`"python_udf"\`: \`True\` if the plan contains a \`BatchEvalPython\` or \`ArrowEvalPython\` node.
- \`"scans"\`: a dict keyed by **table folder name** (the last path component of \`Location\`, e.g. \`"orders"\`). Each value is a dict with three lists: \`"read_columns"\` (the column names from \`ReadSchema\`, without types), \`"partition_filters"\` and \`"pushed_filters"\` (the entries of those bracketed lists; \`[]\` when the line is absent).

Watch the commas: \`EqualTo(status,delivered)\` is **one** filter that contains a comma, so a plain \`.split(",")\` returns the wrong answer. A helper \`load(name)\` that returns the text of \`plans/<name>.txt\` is provided in the starter.`,
            starter: md`import re

def load(name):
    with open(f"plans/{name}.txt") as f:
        return f.read()

def summarize_plan(text):
    """Return {"join": str | None, "shuffles": int, "python_udf": bool, "scans": {table: {...}}}."""
    # Your code here
    return {}

# Try it:
# print(summarize_plan(load("revenue_broadcast")))
`,
            files: {
              'plans/revenue_broadcast.txt': md`== Physical Plan ==
AdaptiveSparkPlan (12)
+- HashAggregate (11)
   +- Exchange (10)
      +- HashAggregate (9)
         +- Project (8)
            +- BroadcastHashJoin Inner BuildRight (7)
               :- Project (3)
               :  +- Filter (2)
               :     +- Scan parquet  (1)
               +- BroadcastExchange (6)
                  +- Filter (5)
                     +- Scan parquet  (4)


(1) Scan parquet 
Output [4]: [customer_id#14, status#15, amount#16, order_date#19]
Batched: true
Location: InMemoryFileIndex [file:/tmp/shop/orders]
PartitionFilters: [isnotnull(order_date#19), (order_date#19 >= 2026-11-01)]
PushedFilters: [IsNotNull(status), EqualTo(status,delivered), IsNotNull(customer_id)]
ReadSchema: struct<customer_id:int,status:string,amount:double>

(2) Filter
Input [4]: [customer_id#14, status#15, amount#16, order_date#19]
Condition : ((isnotnull(status#15) AND (status#15 = delivered)) AND isnotnull(customer_id#14))

(3) Project
Output [2]: [customer_id#14, amount#16]
Input [4]: [customer_id#14, status#15, amount#16, order_date#19]

(4) Scan parquet 
Output [2]: [customer_id#20, country#22]
Batched: true
Location: InMemoryFileIndex [file:/tmp/shop/customers]
PushedFilters: [IsNotNull(customer_id)]
ReadSchema: struct<customer_id:int,country:string>

(5) Filter
Input [2]: [customer_id#20, country#22]
Condition : isnotnull(customer_id#20)

(6) BroadcastExchange
Input [2]: [customer_id#20, country#22]
Arguments: HashedRelationBroadcastMode(List(cast(input[0, int, false] as bigint)),false), [plan_id=116]

(7) BroadcastHashJoin
Left keys [1]: [customer_id#14]
Right keys [1]: [customer_id#20]
Join type: Inner
Join condition: None

(8) Project
Output [2]: [amount#16, country#22]
Input [4]: [customer_id#14, amount#16, customer_id#20, country#22]

(9) HashAggregate
Input [2]: [amount#16, country#22]
Keys [1]: [country#22]
Functions [2]: [partial_sum(amount#16), partial_count(1)]
Aggregate Attributes [2]: [sum#40, count#41L]
Results [3]: [country#22, sum#42, count#43L]

(10) Exchange
Input [3]: [country#22, sum#42, count#43L]
Arguments: hashpartitioning(country#22, 8), ENSURE_REQUIREMENTS, [plan_id=121]

(11) HashAggregate
Input [3]: [country#22, sum#42, count#43L]
Keys [1]: [country#22]
Functions [2]: [sum(amount#16), count(1)]
Aggregate Attributes [2]: [sum(amount#16)#39, count(1)#38L]
Results [3]: [country#22, sum(amount#16)#39 AS revenue#26, count(1)#38L AS orders#27L]

(12) AdaptiveSparkPlan
Output [3]: [country#22, revenue#26, orders#27L]
Arguments: isFinalPlan=false
`,
              'plans/revenue_sortmerge.txt': md`== Physical Plan ==
AdaptiveSparkPlan (15)
+- HashAggregate (14)
   +- Exchange (13)
      +- HashAggregate (12)
         +- Project (11)
            +- SortMergeJoin Inner (10)
               :- Sort (5)
               :  +- Exchange (4)
               :     +- Project (3)
               :        +- Filter (2)
               :           +- Scan parquet  (1)
               +- Sort (9)
                  +- Exchange (8)
                     +- Filter (7)
                        +- Scan parquet  (6)


(1) Scan parquet 
Output [4]: [customer_id#14, status#15, amount#16, order_date#19]
Batched: true
Location: InMemoryFileIndex [file:/tmp/shop/orders]
PartitionFilters: [isnotnull(order_date#19), (order_date#19 >= 2026-11-01)]
PushedFilters: [IsNotNull(status), EqualTo(status,delivered), IsNotNull(customer_id)]
ReadSchema: struct<customer_id:int,status:string,amount:double>

(2) Filter
Input [4]: [customer_id#14, status#15, amount#16, order_date#19]
Condition : ((isnotnull(status#15) AND (status#15 = delivered)) AND isnotnull(customer_id#14))

(3) Project
Output [2]: [customer_id#14, amount#16]
Input [4]: [customer_id#14, status#15, amount#16, order_date#19]

(4) Exchange
Input [2]: [customer_id#14, amount#16]
Arguments: hashpartitioning(customer_id#14, 8), ENSURE_REQUIREMENTS, [plan_id=270]

(5) Sort
Input [2]: [customer_id#14, amount#16]
Arguments: [customer_id#14 ASC NULLS FIRST], false, 0

(6) Scan parquet 
Output [2]: [customer_id#20, country#22]
Batched: true
Location: InMemoryFileIndex [file:/tmp/shop/customers]
PushedFilters: [IsNotNull(customer_id)]
ReadSchema: struct<customer_id:int,country:string>

(7) Filter
Input [2]: [customer_id#20, country#22]
Condition : isnotnull(customer_id#20)

(8) Exchange
Input [2]: [customer_id#20, country#22]
Arguments: hashpartitioning(customer_id#20, 8), ENSURE_REQUIREMENTS, [plan_id=271]

(9) Sort
Input [2]: [customer_id#20, country#22]
Arguments: [customer_id#20 ASC NULLS FIRST], false, 0

(10) SortMergeJoin
Left keys [1]: [customer_id#14]
Right keys [1]: [customer_id#20]
Join type: Inner
Join condition: None

(11) Project
Output [2]: [amount#16, country#22]
Input [4]: [customer_id#14, amount#16, customer_id#20, country#22]

(12) HashAggregate
Input [2]: [amount#16, country#22]
Keys [1]: [country#22]
Functions [2]: [partial_sum(amount#16), partial_count(1)]
Aggregate Attributes [2]: [sum#61, count#62L]
Results [3]: [country#22, sum#63, count#64L]

(13) Exchange
Input [3]: [country#22, sum#63, count#64L]
Arguments: hashpartitioning(country#22, 8), ENSURE_REQUIREMENTS, [plan_id=278]

(14) HashAggregate
Input [3]: [country#22, sum#63, count#64L]
Keys [1]: [country#22]
Functions [2]: [sum(amount#16), count(1)]
Aggregate Attributes [2]: [sum(amount#16)#60, count(1)#59L]
Results [3]: [country#22, sum(amount#16)#60 AS revenue#47, count(1)#59L AS orders#48L]

(15) AdaptiveSparkPlan
Output [3]: [country#22, revenue#47, orders#48L]
Arguments: isFinalPlan=false
`,
              'plans/revenue_python_udf.txt': md`== Physical Plan ==
AdaptiveSparkPlan (14)
+- HashAggregate (13)
   +- Exchange (12)
      +- HashAggregate (11)
         +- Project (10)
            +- BroadcastHashJoin Inner BuildRight (9)
               :- Project (5)
               :  +- Filter (4)
               :     +- BatchEvalPython (3)
               :        +- Filter (2)
               :           +- Scan parquet  (1)
               +- BroadcastExchange (8)
                  +- Filter (7)
                     +- Scan parquet  (6)


(1) Scan parquet 
Output [4]: [customer_id#14, status#15, amount#16, order_date#19]
Batched: true
Location: InMemoryFileIndex [file:/tmp/shop/orders]
PartitionFilters: [isnotnull(order_date#19), (order_date#19 >= 2026-11-01)]
PushedFilters: [IsNotNull(customer_id)]
ReadSchema: struct<customer_id:int,status:string,amount:double>

(2) Filter
Input [4]: [customer_id#14, status#15, amount#16, order_date#19]
Condition : isnotnull(customer_id#14)

(3) BatchEvalPython
Input [4]: [customer_id#14, status#15, amount#16, order_date#19]
Arguments: [is_delivered(status#15)#86], [pythonUDF0#101]

(4) Filter
Input [5]: [customer_id#14, status#15, amount#16, order_date#19, pythonUDF0#101]
Condition : pythonUDF0#101

(5) Project
Output [2]: [customer_id#14, amount#16]
Input [5]: [customer_id#14, status#15, amount#16, order_date#19, pythonUDF0#101]

(6) Scan parquet 
Output [2]: [customer_id#20, country#22]
Batched: true
Location: InMemoryFileIndex [file:/tmp/shop/customers]
PushedFilters: [IsNotNull(customer_id)]
ReadSchema: struct<customer_id:int,country:string>

(7) Filter
Input [2]: [customer_id#20, country#22]
Condition : isnotnull(customer_id#20)

(8) BroadcastExchange
Input [2]: [customer_id#20, country#22]
Arguments: HashedRelationBroadcastMode(List(cast(input[0, int, false] as bigint)),false), [plan_id=557]

(9) BroadcastHashJoin
Left keys [1]: [customer_id#14]
Right keys [1]: [customer_id#20]
Join type: Inner
Join condition: None

(10) Project
Output [2]: [amount#16, country#22]
Input [4]: [customer_id#14, amount#16, customer_id#20, country#22]

(11) HashAggregate
Input [2]: [amount#16, country#22]
Keys [1]: [country#22]
Functions [2]: [partial_sum(amount#16), partial_count(1)]
Aggregate Attributes [2]: [sum#102, count#103L]
Results [3]: [country#22, sum#104, count#105L]

(12) Exchange
Input [3]: [country#22, sum#104, count#105L]
Arguments: hashpartitioning(country#22, 8), ENSURE_REQUIREMENTS, [plan_id=562]

(13) HashAggregate
Input [3]: [country#22, sum#104, count#105L]
Keys [1]: [country#22]
Functions [2]: [sum(amount#16), count(1)]
Aggregate Attributes [2]: [sum(amount#16)#100, count(1)#99L]
Results [3]: [country#22, sum(amount#16)#100 AS revenue#87, count(1)#99L AS orders#88L]

(14) AdaptiveSparkPlan
Output [3]: [country#22, revenue#87, orders#88L]
Arguments: isFinalPlan=false
`,
            },
            hints: [
              md`Start with the three easy keys using \`re.search\` / \`re.findall\` on the whole text. A shuffle is a *node detail header* that is exactly \`(10) Exchange\` (number, space, the word \`Exchange\`, end of line): use \`re.findall(r"^\(\d+\) Exchange\s*$", text, flags=re.M)\`. That pattern does not match \`(6) BroadcastExchange\`.`,
              md`The node details are separated by blank lines. \`re.split(r"\n\s*\n", text)\` gives one block per node; keep the blocks whose first line matches \`\(\d+\) Scan parquet\`. In a block, every other line is \`Key: value\`, so \`line.partition(": ")\` splits it.`,
              md`The table name is the last path segment inside the brackets of \`Location: InMemoryFileIndex [file:/tmp/shop/orders]\`. For the lists, strip the outer \`[\` \`]\` (or \`struct<\` \`>\`) and then split on commas that are **not inside parentheses**: write a small loop that counts \`(\` and \`)\` and only cuts at a comma when the depth is 0.`,
              md`Column names from \`ReadSchema: struct<customer_id:int,status:string,amount:double>\`: take the text between \`struct<\` and the last \`>\`, split with the same parenthesis-aware splitter, and keep what is before the first \`:\` of each piece. The join name is the first match of \`BroadcastHashJoin|SortMergeJoin|ShuffledHashJoin|BroadcastNestedLoopJoin|CartesianProduct\` in the text; use \`None\` when nothing matches.`,
            ],
            solution: md`import re

def load(name):
    with open(f"plans/{name}.txt") as f:
        return f.read()

JOIN_PATTERN = r"\b(BroadcastHashJoin|SortMergeJoin|ShuffledHashJoin|BroadcastNestedLoopJoin|CartesianProduct)\b"

def split_top_level(text):
    parts, depth, current = [], 0, []
    for ch in text:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append("".join(current).strip())
            current = []
        else:
            current.append(ch)
    last = "".join(current).strip()
    if last:
        parts.append(last)
    return parts

def parse_scan(block):
    fields = {}
    for line in block.splitlines()[1:]:
        key, sep, value = line.partition(": ")
        if sep:
            fields[key.strip()] = value.strip()
    location = fields["Location"]
    path = location[location.index("[") + 1 : location.rindex("]")]
    table = path.rstrip("/").split("/")[-1]

    def as_list(key):
        return split_top_level(fields.get(key, "[]")[1:-1])

    schema = fields["ReadSchema"]
    columns = [c.split(":", 1)[0] for c in split_top_level(schema[len("struct<"):-1])]
    return table, {
        "read_columns": columns,
        "partition_filters": as_list("PartitionFilters"),
        "pushed_filters": as_list("PushedFilters"),
    }

def summarize_plan(text):
    join = re.search(JOIN_PATTERN, text)
    scans = {}
    for block in re.split(r"\n\s*\n", text):
        if re.match(r"\(\d+\) Scan parquet", block):
            table, info = parse_scan(block)
            scans[table] = info
    return {
        "join": join.group(1) if join else None,
        "shuffles": len(re.findall(r"^\(\d+\) Exchange\s*$", text, flags=re.M)),
        "python_udf": re.search(r"\b(Batch|Arrow)EvalPython\b", text) is not None,
        "scans": scans,
    }
`,
            solutionExplanation: md`The plan is a small, regular language, and the three plans give you the review a person does by eye:

- **\`revenue_broadcast\`**: \`BroadcastHashJoin\`, **1** shuffle, no Python, and the \`orders\` scan carries \`PartitionFilters\` (folder pruning) plus three \`PushedFilters\` and a 3-column \`ReadSchema\`.
- **\`revenue_sortmerge\`**: \`SortMergeJoin\` and **3** shuffles, the same scans: only the join strategy changed.
- **\`revenue_python_udf\`**: \`python_udf\` is \`True\`, and the \`orders\` entry is left with \`["IsNotNull(customer_id)"]\`: the \`EqualTo(status,delivered)\` filter disappeared, while \`partition_filters\` is unchanged.

The comma trap is the real lesson: filter lists nest parentheses, so the splitter tracks depth instead of calling \`split(",")\`. The same function is the heart of a **plan linter** you could run in CI against the text that \`explain("formatted")\` prints (or text copied from the Spark UI) to fail a pull request when a Python UDF appears in a hot path or a table scan loses its partition filter.`,
            tests: [
              {
                name: "Broadcast plan: join strategy, shuffle count and no Python UDF",
                code: md`s = summarize_plan(load("revenue_broadcast"))
assert s["join"] == "BroadcastHashJoin", f"join: {s['join']!r}"
assert s["shuffles"] == 1, f"BroadcastExchange must not count as a shuffle, got {s['shuffles']}"
assert s["python_udf"] is False, "no Python UDF in this plan"`,
              },
              {
                name: "Orders scan: columns, partition filters and pushed filters (comma inside EqualTo)",
                code: md`o = summarize_plan(load("revenue_broadcast"))["scans"]["orders"]
assert o["read_columns"] == ["customer_id", "status", "amount"], o["read_columns"]
assert o["partition_filters"] == ["isnotnull(order_date#19)", "(order_date#19 >= 2026-11-01)"], o["partition_filters"]
assert o["pushed_filters"] == ["IsNotNull(status)", "EqualTo(status,delivered)", "IsNotNull(customer_id)"], o["pushed_filters"]`,
              },
              {
                name: "Customers scan: no PartitionFilters line gives an empty list",
                code: md`s = summarize_plan(load("revenue_broadcast"))["scans"]
assert sorted(s) == ["customers", "orders"], sorted(s)
c = s["customers"]
assert c["read_columns"] == ["customer_id", "country"], c["read_columns"]
assert c["partition_filters"] == [], c["partition_filters"]
assert c["pushed_filters"] == ["IsNotNull(customer_id)"], c["pushed_filters"]`,
              },
              {
                name: "Sort-merge plan: SortMergeJoin and three Exchange nodes",
                code: md`s = summarize_plan(load("revenue_sortmerge"))
assert s["join"] == "SortMergeJoin", s["join"]
assert s["shuffles"] == 3, f"expected 3 shuffles, got {s['shuffles']}"
assert s["python_udf"] is False`,
              },
              {
                name: "Python-UDF plan: UDF detected and the status filter is no longer pushed",
                code: md`s = summarize_plan(load("revenue_python_udf"))
assert s["python_udf"] is True, "BatchEvalPython must be detected"
o = s["scans"]["orders"]
assert o["pushed_filters"] == ["IsNotNull(customer_id)"], o["pushed_filters"]
assert o["partition_filters"] == ["isnotnull(order_date#19)", "(order_date#19 >= 2026-11-01)"], "partition pruning still applies"
assert s["join"] == "BroadcastHashJoin" and s["shuffles"] == 1`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`### A plan-review checklist

Open \`explain("formatted")\` (or the Spark UI SQL tab) and answer these in order. It takes about a minute and catches most preventable slowdowns before they reach a cluster.

| # | Look at | Healthy | Investigate when |
|---|---|---|---|
| 1 | Every \`Scan\` node: \`ReadSchema\` | Only the columns the query uses | Lots of columns for a narrow query: \`select("*")\`, or a UDF taking the whole row, blocked pruning |
| 2 | \`PartitionFilters\` | Your date or partition predicate is listed | It is \`[]\` on a partitioned table: the predicate is on another column (say \`order_ts\`), not on the partition column \`order_date\` |
| 3 | \`PushedFilters\` | Each of your simple predicates appears | A predicate is missing: a Python UDF, or a function or cast wrapped around the column |
| 4 | Lines that say \`Exchange\` | Few, and each one explained by a join, \`groupBy\` or \`repartition\` | More than you expect: broadcast threshold, missing statistics, redundant \`repartition\` |
| 5 | Join node | \`BroadcastHashJoin\` for a small side | \`SortMergeJoin\` where one side is small, or \`BroadcastNestedLoopJoin\` / \`CartesianProduct\` (a join with no equality key) |
| 6 | \`HashAggregate\` pairs | \`partial_\` below the \`Exchange\`, final above | No \`partial_\` aggregate below the \`Exchange\`: no map-side combine |
| 7 | \`BatchEvalPython\` / \`ArrowEvalPython\` | Absent from hot paths | Present: replace with native functions |
| 8 | \`isFinalPlan\` and \`AQEShuffleRead\` | After a run: \`true\`, with \`coalesced\` / \`skew\` / \`local\` where data is small or skewed | Always \`false\` after a run: you explained a different DataFrame object, or AQE is off |

Plans show *what Spark decided*, not how long it took. Take the "who is slow" half from the **Spark UI**: the SQL tab shows the same plan with real row counts and the time spent in each operator, and the Stages tab shows task skew.
`,
        },
        {
          type: 'text',
          md: md`### Temporary views vs catalog tables

When mixing PySpark and Spark SQL, distinguish the three ways to name a table:
- **\`df.createOrReplaceTempView("orders")\`:** Exists only inside the current \`SparkSession\` (zero disk I/O, disappears on \`spark.stop()\`).
- **\`df.createOrReplaceGlobalTempView("orders")\`:** Shared across multiple sessions within the same Spark application under \`global_temp.orders\`.
- **\`df.write.mode("overwrite").saveAsTable("curated.orders")\`:** Persists both the Parquet/Iceberg files AND the table metadata in the catalog (Hive Metastore, AWS Glue, Unity Catalog, or Iceberg REST Catalog) so other notebooks and SQL users can query it tomorrow.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-spark-sql-vs-df',
              prompt:
                'A teammate claims you must rewrite a slow Spark SQL query using the PySpark DataFrame API because "DataFrames are faster than SQL." Is that true?',
              options: [
                'Yes — Spark SQL skips the Catalyst Optimizer',
                'Yes — Spark SQL runs on the Driver only',
                'No — both Spark SQL and PySpark DataFrames compile to the exact same Catalyst Logical Plan and Tungsten bytecode',
                'Only when reading CSV files',
              ],
              answer: 2,
              explanation:
                'Spark SQL and the DataFrame API are two front-ends to the same Catalyst optimizer and Tungsten execution engine. Choose whichever is cleaner to read and maintain.',
              tags: ['spark-catalyst', 'spark-sql'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-spark-parquet-partition',
              prompt:
                'Kestrel Goods writes 50 million daily order rows to Parquet. Which `partitionBy` column is appropriate?',
              options: [
                '`partitionBy("order_id")`',
                '`partitionBy("customer_id")`',
                '`partitionBy("order_date")`',
                '`partitionBy("order_ts")` (millisecond timestamp)',
              ],
              answer: 2,
              explanation:
                'Partitioning by `order_date` creates one directory per day (hundreds of directories, ~128–256 MB files) and enables fast date-range pruning. High-cardinality columns like `order_id`, `customer_id`, or raw timestamps create millions of tiny files.',
              tags: ['spark-parquet', 'spark-partitioning'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## The Python UDF trap vs Arrow-vectorized Pandas UDFs

Sometimes built-in \`pyspark.sql.functions\` genuinely cannot express a domain calculation (for example, scoring with a custom Python library). Engineers often reach for \`@F.udf\`:

\`\`\`python
# SLOW: row-by-row serialization JVM <-> Python worker, opaque to Catalyst!
@F.udf("double")
def slow_net_amount(qty, price, disc):
    return float(qty * price * (1.0 - disc))
\`\`\`

For every row in an executor partition, the JVM serializes the row via pickle, pipes it across a local socket to a separate Python worker process, runs the Python function on **one row**, and pickles the result back. On 50 million rows this can be **10–50× slower** than built-in expressions — and Catalyst cannot inspect inside the UDF to push predicates down.

Follow this strict hierarchy:
1. **First choice (fastest, JVM-native):** Built-in \`pyspark.sql.functions\` or Spark SQL expressions (\`F.col("quantity") * F.col("unit_price") * (1 - F.col("discount"))\`). Zero Python worker overhead!
2. **Second choice (fast vectorized Python):** \`@F.pandas_udf\` powered by **Apache Arrow**. Instead of row-by-row pickling, Spark sends whole columnar **Arrow RecordBatches** (thousands of rows at once) to Python, where Pandas/NumPy executes in compiled C/SIMD loops:

\`\`\`python
import pandas as pd
from pyspark.sql import functions as F
from pyspark.sql.types import DoubleType

@F.pandas_udf(DoubleType())
def fast_net_amount(qty: pd.Series, price: pd.Series, disc: pd.Series) -> pd.Series:
    return qty * price * (1.0 - disc)
\`\`\`

3. **Last resort:** Standard row-by-row \`@F.udf\`, only on small pre-filtered datasets when neither native functions nor vectorized NumPy/Pandas can express the logic.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Spark SQL and PostgreSQL share ANSI SQL',
          md: md`One reason senior data engineers love Spark SQL is portability: CTEs (\`WITH\`), window functions (\`DENSE_RANK() OVER (PARTITION BY ... ORDER BY ...)\`), \`EXTRACT\`, \`ROUND\`, and \`COALESCE\` follow ANSI SQL across PostgreSQL, DuckDB, BigQuery, and Spark SQL. The SQL exercise below runs on real PostgreSQL in your browser while practicing the exact Spark SQL aggregation + window pattern used in production.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-spark-udf-hierarchy',
              prompt:
                'Why is a standard Python `@udf` typically an order of magnitude slower than a `@pandas_udf` on PySpark?',
              options: [
                '`@udf` runs only on the Driver',
                '`@udf` pickles data row-by-row across the JVM–Python boundary, whereas `@pandas_udf` transfers columnar Apache Arrow batches for vectorized C/NumPy execution',
                '`@pandas_udf` disables fault tolerance',
                '`@udf` cannot return numeric types',
              ],
              answer: 1,
              explanation:
                'Row-by-row Python UDFs incur massive pickle/unpickle and Python interpreter loop overhead per row. Pandas UDFs transfer columnar Arrow RecordBatches and execute vectorized operations.',
              tags: ['spark-udf', 'spark-sql'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-spark-predicate-pushdown',
              prompt:
                'If you write `.join(...)` first and `.filter(F.col("status") == "delivered")` afterwards on a native DataFrame column, Catalyst will typically push the filter below the join automatically.',
              answer: true,
              explanation:
                'True. Predicate pushdown is one of Catalyst’s core logical optimizations — reducing the number of rows entering the shuffle/join. (Still, writing filters early makes code clearer and prevents subtle issues with outer joins or opaque UDFs.)',
              tags: ['spark-catalyst'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p5-ex-spark-sql-revenue',
            title: 'Spark SQL pattern: Yearly category revenue leaderboard',
            difficulty: 'intermediate',
            tags: ['spark-sql', 'sql-window-functions', 'sql-ctes'],
            datasets: ['ecommerce'],
            prompt: md`Write an ANSI SQL query (valid in both **Spark SQL** and **PostgreSQL**) against Kestrel Goods' \`ecommerce\` tables (\`orders\`, \`order_items\`, \`products\`) to compute the **top 3 product categories by delivered net revenue for each calendar year**.

Requirements:
1. Filter early to \`orders.status = 'delivered'\` and exclude products whose \`category IS NULL\`.
2. Compute net line revenue as \`oi.quantity * oi.unit_price * (1 - oi.discount)\`.
3. Extract the calendar year in UTC: \`EXTRACT(YEAR FROM o.order_ts AT TIME ZONE 'UTC')::int AS order_year\`.
4. Group by \`order_year\` and \`p.category\` to compute:
   - \`order_year\`
   - \`category\`
   - \`order_count\`: distinct delivered orders containing that category (\`COUNT(DISTINCT o.order_id)\`)
   - \`net_revenue\`: \`ROUND(SUM(oi.quantity * oi.unit_price * (1 - oi.discount)), 2)\`
5. Rank categories within each \`order_year\` by \`net_revenue DESC, category ASC\` using \`DENSE_RANK()\` as \`revenue_rank\`.
6. Return only rows with \`revenue_rank <= 3\`, ordered by \`order_year ASC, revenue_rank ASC, category ASC\`.`,
            starter: md`-- Compute top 3 product categories per UTC year by delivered net revenue.
-- Columns: order_year, category, order_count, net_revenue, revenue_rank
SELECT 1 AS placeholder;
`,
            solution: md`WITH category_yearly AS (
  SELECT
    EXTRACT(YEAR FROM o.order_ts AT TIME ZONE 'UTC')::int AS order_year,
    p.category,
    COUNT(DISTINCT o.order_id) AS order_count,
    ROUND(SUM(oi.quantity * oi.unit_price * (1 - oi.discount)), 2) AS net_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  JOIN products p ON p.product_id = oi.product_id
  WHERE o.status = 'delivered'
    AND p.category IS NOT NULL
  GROUP BY
    EXTRACT(YEAR FROM o.order_ts AT TIME ZONE 'UTC')::int,
    p.category
),
ranked AS (
  SELECT
    order_year,
    category,
    order_count,
    net_revenue,
    DENSE_RANK() OVER (
      PARTITION BY order_year
      ORDER BY net_revenue DESC, category ASC
    ) AS revenue_rank
  FROM category_yearly
)
SELECT
  order_year,
  category,
  order_count,
  net_revenue,
  revenue_rank
FROM ranked
WHERE revenue_rank <= 3
ORDER BY order_year ASC, revenue_rank ASC, category ASC;
`,
            hints: [
              'Start with a CTE joining `orders`, `order_items`, and `products`, filtering `o.status = \'delivered\'` and `p.category IS NOT NULL`.',
              'Inside the CTE, extract `EXTRACT(YEAR FROM o.order_ts AT TIME ZONE \'UTC\')::int AS order_year`, count `COUNT(DISTINCT o.order_id)`, and compute `ROUND(SUM(oi.quantity * oi.unit_price * (1 - oi.discount)), 2) AS net_revenue`.',
              'In a second CTE, apply `DENSE_RANK() OVER (PARTITION BY order_year ORDER BY net_revenue DESC, category ASC) AS revenue_rank`.',
              'Filter `WHERE revenue_rank <= 3` in the outer SELECT and order by `order_year ASC, revenue_rank ASC, category ASC`.',
            ],
            solutionExplanation: md`Look at how directly this maps to a Spark SQL execution plan:

1. **Predicate pushdown:** \`o.status = 'delivered'\` and \`p.category IS NOT NULL\` shrink rows before the joins.
2. **Broadcast join candidate:** \`products\` has only 61 rows — in Spark, Catalyst broadcasts \`products\` to every executor so joining \`order_items\` to \`products\` incurs **zero shuffle**.
3. **Partial + final aggregation:** Grouping by \`(order_year, category)\` computes partial sums per partition before shuffling only a few dozen summary rows.
4. **Window partition:** \`PARTITION BY order_year\` sorts just the aggregated category totals (tiny!) to pick the top 3 per year.`,
            checks: [
              {
                type: 'resultMatches',
                name: 'Top 3 categories per UTC year match expected revenue and ranks',
                ordered: true,
                expected: md`WITH category_yearly AS (
  SELECT
    EXTRACT(YEAR FROM o.order_ts AT TIME ZONE 'UTC')::int AS order_year,
    p.category,
    COUNT(DISTINCT o.order_id) AS order_count,
    ROUND(SUM(oi.quantity * oi.unit_price * (1 - oi.discount)), 2) AS net_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  JOIN products p ON p.product_id = oi.product_id
  WHERE o.status = 'delivered'
    AND p.category IS NOT NULL
  GROUP BY
    EXTRACT(YEAR FROM o.order_ts AT TIME ZONE 'UTC')::int,
    p.category
),
ranked AS (
  SELECT
    order_year,
    category,
    order_count,
    net_revenue,
    DENSE_RANK() OVER (
      PARTITION BY order_year
      ORDER BY net_revenue DESC, category ASC
    ) AS revenue_rank
  FROM category_yearly
)
SELECT
  order_year,
  category,
  order_count,
  net_revenue,
  revenue_rank
FROM ranked
WHERE revenue_rank <= 3
ORDER BY order_year ASC, revenue_rank ASC, category ASC;`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

Production data platforms standardize on **Spark SQL or DataFrame transformations over Parquet/Iceberg** with strict schema contracts and zero row-by-row Python UDFs in hot paths. During code review, checking \`explain("formatted")\` for \`PushedFilters\`, \`ReadSchema\`, and \`BatchEvalPython\` (a red flag for slow Python UDFs!) catches the vast majority of preventable slowdowns before deployment.`,
        },
      ],
      commonMistakes: [
        'Using `inferSchema=True` in production CSV/JSON pipelines — causes an extra full scan and risks silent type drift',
        'Writing row-by-row `@udf` functions when built-in `pyspark.sql.functions` or `@pandas_udf` can do the job 10–50× faster',
        'Calling `.write.mode("overwrite").partitionBy("order_date")` without `partitionOverwriteMode=dynamic`, accidentally wiping EVERY historical date in the table instead of just today',
        'Partitioning Parquet output by high-cardinality columns like `customer_id`, exploding file counts',
        'Reading a plan top-down and stopping at the first operator: execution starts at the leaves (the scans), so read from the bottom up',
        'Treating `PushedFilters` as proof that rows were skipped. It only means the predicate was offered to the Parquet reader; check the Spark UI row counts, and look for predicates that are *missing* from `PushedFilters` and `PartitionFilters`',
        'Putting a Python UDF in a filter or join condition and losing predicate pushdown on that column (the plan shows a `BatchEvalPython` node and a shorter `PushedFilters` list)',
      ],
      troubleshooting: [
        {
          problem: '`explain("formatted")` still prints `isFinalPlan=false` and no `*` / `[codegen id : n]` markers after I ran the query.',
          fix: 'You are explaining a different DataFrame object from the one that ran. Plans are per DataFrame: `q.orderBy("country").collect()` executes a new plan and leaves `q` unexecuted. Call the action on the same object (`q.collect()`, then `q.explain("formatted")`), or open the SQL tab of the Spark UI at `http://localhost:4040`, which shows the final plan of every executed query.',
        },
        {
          problem: 'My plan has different `#` ids, `plan_id` numbers or node names than the lesson, and my physical plan has no `Exchange` I expected.',
          fix: 'Attribute ids (`#14`) and `plan_id` values change from run to run and between Spark versions, and small data can legitimately plan differently (a table under the broadcast threshold becomes a broadcast join). Compare the *shape* (scan details, join type, number of `Exchange` lines), not the numbers.',
        },
        {
          problem: '`explain("formatted")` shows `BatchEvalPython` taking 90% of stage time.',
          fix: 'You have a standard row-by-row Python UDF. Rewrite it with native `pyspark.sql.functions` / Spark SQL, or convert it to an Arrow-backed `@pandas_udf` (ensure `pyarrow` is installed).',
        },
        {
          problem: 'A daily partitioned Parquet write created 200 tiny 100 KB files inside one date folder.',
          fix: 'Your DataFrame had 200 shuffle partitions before writing. Call `.repartition("order_date")` (or `.coalesce(N)` for a single date) before `.write.parquet(...)` to target 128–256 MB per output file.',
        },
      ],
      references: [
        { title: 'Apache Spark — SQL, DataFrames and Datasets Guide', url: 'https://spark.apache.org/docs/latest/sql-programming-guide.html', publisher: APACHE },
        { title: 'Apache Spark — Parquet Files Data Source', url: 'https://spark.apache.org/docs/latest/sql-data-sources-parquet.html', publisher: APACHE },
        { title: 'PySpark — Apache Arrow & Pandas UDFs', url: 'https://spark.apache.org/docs/latest/api/python/tutorial/sql/arrow_pandas.html', publisher: APACHE },
        { title: 'PySpark — DataFrame.explain (modes: simple, extended, codegen, cost, formatted)', url: 'https://spark.apache.org/docs/latest/api/python/reference/pyspark.sql/api/pyspark.sql.DataFrame.explain.html', publisher: APACHE },
        { title: 'Apache Spark — SQL Performance Tuning (broadcast joins, join hints, Adaptive Query Execution)', url: 'https://spark.apache.org/docs/latest/sql-performance-tuning.html', publisher: APACHE },
        { title: 'Apache Spark — EXPLAIN statement', url: 'https://spark.apache.org/docs/latest/sql-ref-syntax-qry-explain.html', publisher: APACHE },
        { title: 'PostgreSQL — Window Functions', url: 'https://www.postgresql.org/docs/current/tutorial-window.html', publisher: PG },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p5-spark-shuffles-partitions-joins',
      title: 'Shuffles, partitioning, joins, and skew salting',
      summary:
        'Look inside Spark’s most expensive operation — the shuffle — learn repartition vs coalesce, choose Broadcast vs Sort-Merge Joins, and defeat hot-key skew with salting.',
      minutes: 60,
      tier: 'local',
      objectives: [
        'Explain what physically happens during a Spark shuffle (serialization, disk spill, network fetch, sort/merge)',
        'Choose between repartition() and coalesce() and size partitions to the 128–256 MB sweet spot',
        'Compare Broadcast Hash Join, Sort-Merge Join, Shuffle Hash Join, and Broadcast Nested Loop Join',
        'Implement key salting to eliminate join and aggregation skew when one hot key dominates a partition',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why shuffles dominate Spark cost and latency

In Module 1 you built a MapReduce shuffle by hand. Spark's **shuffle** is the same physical bottleneck: whenever a transformation needs rows with matching keys on the same executor (\`groupBy\`, \`join\`, \`distinct\`, \`repartition\`, \`orderBy\`), every map-side task must:

1. Hash each row's key modulo \`spark.sql.shuffle.partitions\` (Murmur3).
2. Sort and serialize the output into local scratch disk files (\`.data\` and \`.index\`).
3. Serve partition slices over the cluster network to every reduce-side task (an **M × R** all-to-all transfer).
4. Deserialize, merge, and aggregate/join on the reduce side — spilling to local disk if execution memory fills up.

Every byte you eliminate *before* a shuffle — by filtering rows, dropping unused columns, or choosing a **Broadcast Join** — multiplies your speedup.

## Partition sizing, repartition(), and coalesce()

A healthy Spark task processes roughly **128 MB to 256 MB** of uncompressed data in memory:
- **Too few / too large partitions (e.g. 2 GB each):** Tasks spill to disk or crash with Executor OOM; cores sit idle because there are fewer tasks than cluster cores.
- **Too many / too tiny partitions (e.g. 200 partitions for 50 MB):** The Driver spends more time scheduling tasks and opening thousands of tiny shuffle connections than computing.

Know the exact difference between the two manual partitioning methods:

| Method | Triggers a full shuffle? | Can increase partitions? | Evenly balances data? | Typical use |
|---|---|---|---|---|
| \`df.repartition(n)\` / \`repartition(n, "col")\` | **Yes** (wide) | Yes (up or down) | **Yes** | Balancing skewed data, increasing parallelism, grouping by partition column before Parquet write |
| \`df.coalesce(n)\` | **No** (narrow) | No (only reduces) | **No** (merges local partitions) | Reducing file count right before \`.write.parquet()\` without paying for a shuffle |

> **Watch out:** Putting \`df.coalesce(1)\` before a heavy transformation collapses the entire upstream stage onto **1 task**! Only call \`coalesce\` right before an action, and never use \`coalesce(1)\` on multi-gigabyte tables.

### Sizing \`spark.sql.shuffle.partitions\` with math instead of guessing

The default \`spark.sql.shuffle.partitions = 200\` is almost always wrong if you do not have AQE coalescing enabled or if your dataset is larger than ~25 GB:

\`\`\`text
target_shuffle_partitions = ceil(shuffle_data_mb / 128 MB)
# Round to a clean multiple of your total cluster cores (e.g., 2× to 4× total cores)
\`\`\`

- **Local 8 GB laptop (50 MB dataset, 2 cores):** \`spark.sql.shuffle.partitions = 4\` or \`8\`.
- **Medium cloud job (20 GB shuffle, 16 cores):** \`20,000 / 128 ≈ 156\` → \`160\` (10× cores, or let AQE coalesce from \`200\`).
- **Heavy backfill (500 GB shuffle, 64 cores):** \`500,000 / 128 ≈ 3,906\` → \`4000\`! Leaving it at \`200\` forces each task to digest **2.5 GB**, causing severe shuffle spills and Executor OOMs!

### Pre-shuffling repeated joins with Bucketing

If Kestrel Goods joins the exact same two massive tables (\`orders\` and \`order_items\`) on \`order_id\` in ten different daily pipelines, you can eliminate the repeated Sort-Merge shuffle completely using **bucketing** at write time: write both tables to the catalog with \`bucketBy(64, "order_id").sortBy("order_id").saveAsTable(...)\`. When two tables share the exact same bucket count and hash key, Spark skips the \`Exchange\` shuffle on both sides and goes straight to a local merge!`,
        },
        {
          type: 'text',
          md: md`## Distributed join strategies in Spark

Joining two distributed tables is where Spark performance is won or lost. Catalyst chooses among four strategies:

### 1. Broadcast Hash Join (BHJ) — the zero-shuffle hero
When one side is small (default **\`spark.sql.autoBroadcastJoinThreshold = 10 MB\`**, or when you pass an explicit \`F.broadcast(small_df)\` hint), the Driver collects the small table, builds a hash table, and **broadcasts a read-only copy to every executor**. Each partition of the huge fact table probes that local hash table in memory — **zero shuffle on the large table!**

- **Best for:** Fact-to-dimension joins (e.g. 500 GB \`order_items\` joined to 4 MB \`products\`).
- **Danger:** Forcing \`F.broadcast()\` on a 3 GB table pulls 3 GB onto the Driver and copies it into every executor's RAM — instant Driver or Executor OOM! Also note: you cannot broadcast the *left* side of a \`LEFT OUTER JOIN\` (each executor needs all left rows, so only the right build side can be broadcast).

### 2. Sort-Merge Join (SMJ) — the scalable workhorse
Default for two large tables with an equality join (\`ON a.customer_id = b.customer_id\`). Spark **shuffles both tables** by the join key into matching partitions, **sorts** both sides within each partition, and streams a linear merge. Because sorted runs can spill cleanly to disk, SMJ handles terabytes reliably — at the cost of a full two-sided shuffle and sort.

### 3. Shuffle Hash Join (SHJ)
Shuffles both tables like SMJ, then builds an in-memory hash table on the smaller partition without sorting. Faster than SMJ when one side is moderately smaller and fits in executor execution memory, but risks OOM if a single partition is skewed.

### 4. Broadcast Nested Loop Join (BNLJ) — the Cartesian danger
Fallback for **non-equi joins** (\`ON a.event_ts BETWEEN b.start_ts AND b.end_ts\`) or cross joins without an equality key. Evaluates O(N × M) pairs — avoid on large tables unless paired with a bucketed equality key (such as joining on \`event_date\` first!).

\`\`\`mermaid
flowchart LR
  subgraph BHJ["Broadcast Hash Join (Zero Shuffle on Fact)"]
    F1["Fact Part 0..N<br/>(stays local)"] --> P1["Probe local<br/>Hash Table"]
    D1["Small Dim (<10 MB)<br/>Driver broadcasts copy"] --> P1
  end
  subgraph SMJ["Sort-Merge Join (Two-Sided Shuffle)"]
    L1["Large Left"] -- "Hash Shuffle + Sort" --> M1["Merge Part 0..R"]
    R1["Large Right"] -- "Hash Shuffle + Sort" --> M1
  end
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-spark-repartition-coalesce',
              prompt:
                'You finished filtering a 40 GB dataset down to 400 MB across 200 partitions, and want to write ~4 Parquet files with minimal network overhead. Which call is best right before `.write.parquet()`?',
              options: [
                '`df.repartition(4)`',
                '`df.coalesce(4)`',
                '`df.coalesce(400)`',
                '`df.repartition(200)`',
              ],
              answer: 1,
              explanation:
                '`coalesce(4)` merges adjacent partitions locally without triggering a full network shuffle. `repartition(4)` triggers an unnecessary shuffle, and `coalesce` cannot increase partitions to 400.',
              tags: ['spark-partitioning', 'spark-shuffle'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-spark-broadcast-trap',
              prompt:
                'When does `F.broadcast(dim_df)` cause a Spark job to crash rather than speed up?',
              options: [
                'When the fact table has more than 100 partitions',
                'When `dim_df` is much larger than expected (e.g., gigabytes) and exhausts Driver or Executor memory during collection and broadcast',
                'When both tables are stored as Parquet',
                'When the join uses an equality condition',
              ],
              answer: 1,
              explanation:
                'A broadcast join collects the entire broadcasted table onto the Driver and sends a full copy to every executor. If the table does not comfortably fit in memory, either the Driver or executors OOM.',
              tags: ['spark-joins', 'spark-memory'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Defeating data skew with key salting

Suppose Kestrel Goods joins two huge tables — \`order_items\` (2 TB) and \`seller_profiles\` (80 GB, too big to broadcast!) — on \`seller_id\`. One marketplace giant (\`"megastore"\`) accounts for **40% of all order lines**, or millions of guest checkouts share \`customer_id = NULL\`.

In a Sort-Merge Join, **every single row** with \`seller_id = "megastore"\` hashes to the **exact same partition**. 199 tasks finish in 15 seconds; Task #47 runs for 45 minutes or crashes with Executor OOM. Adding 50 more machines does nothing!

### Fix 1: Isolate NULL / sentinel keys
In SQL, \`NULL = NULL\` never matches in an inner join anyway! Filter \`WHERE seller_id IS NOT NULL\` before an inner join, or split NULLs out for a \`LEFT JOIN\` and \`unionByName\` them back afterward.

### Fix 2: Key salting (for real hot keys)
If \`"megastore"\` genuinely needs to join, break the single hot key into **K** sub-keys (\`"megastore#0"\`, \`"megastore#1"\`, …, \`"megastore#(K-1)"\`):

1. **Fact (skewed) side:** For hot keys (or all keys), attach a random integer salt \`0 .. K-1\`: \`salted_key = concat(seller_id, "#", floor(rand() * K))\`. Now \`"megastore"\`'s rows spread evenly across **K** partitions!
2. **Dimension (lookup) side:** **Explode** each matching hot key row into **K** copies, one for every salt \`0 .. K-1\`: \`"megastore#0"\`, \`"megastore#1"\`, …, \`"megastore#(K-1)"\`.
3. **Join on \`salted_key\`**, then drop the salt column. Every fact row matches **exactly one** exploded copy — mathematically identical output, **K× less peak partition pressure**!

\`\`\`python
from pyspark.sql import functions as F

SALT_K = 8

fact_salted = fact_df.withColumn(
    "salted_key",
    F.concat(F.col("seller_id"), F.lit("#"), F.floor(F.rand() * SALT_K).cast("int")),
)

dim_exploded = (
    dim_df
    .withColumn("salt", F.explode(F.sequence(F.lit(0), F.lit(SALT_K - 1))))
    .withColumn("salted_key", F.concat(F.col("seller_id"), F.lit("#"), F.col("salt")))
)

joined = fact_salted.join(dim_exploded, on="salted_key", how="inner").drop("salted_key", "salt")
\`\`\`

Even cleaner in production: **selective salting** — salt *only* the known hot keys (leaving normal keys untouched with suffix \`#0\`) so you do not inflate the entire dimension table by K×! And for standard Sort-Merge Joins in Spark 3.2+ and 4.x, **Adaptive Query Execution (AQE)** can even split skewed partitions automatically (Lesson 4) — though knowing manual salting remains essential for skewed \`groupBy\` aggregations (two-stage aggregation: partial aggregate by \`(key, salt)\`, then final aggregate by \`key\`) and custom joins.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Two-stage aggregation for skewed groupBy()',
          md: md`Salting works for skewed \`groupBy("seller_id").agg(F.sum("amount"))\` too: **Stage 1** appends a random salt \`0..K-1\` and groups by \`(seller_id, salt)\` to compute K partial sums in parallel; **Stage 2** drops the salt and sums those K partial sums by \`seller_id\`. Just like a MapReduce combiner, this works for associative operations (\`sum\`, \`count\`, \`min\`, \`max\`).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-spark-salting-side',
              prompt:
                'When salting a skewed join with salt factor K = 8, what must you do to the two tables so no matches are lost and no duplicates are invented?',
              options: [
                'Attach a random salt 0..7 to BOTH tables',
                'Attach a random salt 0..7 to each row of the skewed fact table, and explode each matching key on the lookup table into all 8 salt values 0..7',
                'Explode both tables by 8×',
                'Drop 7/8 of the hot key rows from the fact table',
              ],
              answer: 1,
              explanation:
                'Randomly salting both sides would cause 7/8 of matching rows to miss each other! Each fact row gets ONE salt 0..K-1, while the lookup side is replicated for ALL K salts so every fact row finds its exact match.',
              tags: ['spark-skew', 'spark-joins'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-spark-bnlj',
              prompt:
                'A join condition `ON a.event_ts >= b.window_start AND a.event_ts < b.window_end` with no equality predicate cannot use Sort-Merge Join and falls back to a costly Broadcast Nested Loop Join.',
              answer: true,
              explanation:
                'True. Sort-Merge and Hash joins require at least one equality key (`=`) to hash-partition both inputs. Adding a coarse equality key such as `a.event_date = b.window_date` restores hash partitioning.',
              tags: ['spark-joins'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-spark-salted-join',
            title: 'Join strategy selector & salted join skew reducer',
            difficulty: 'intermediate',
            tags: ['spark-joins', 'spark-skew', 'spark-partitioning'],
            prompt: md`Build two core pieces of Spark's join toolkit in pure Python:

1. \`choose_join_strategy(left_mb, right_mb, is_equi, broadcast_threshold_mb=10.0)\`:
   - If \`not is_equi\`, return \`"BroadcastNestedLoopJoin"\`.
   - Else if \`min(left_mb, right_mb) <= broadcast_threshold_mb\`, return \`"BroadcastHashJoin"\`.
   - Else return \`"SortMergeJoin"\`.

2. \`salted_join(fact_rows, dim_map, hot_keys, salt_factor, num_partitions)\`:
   - \`fact_rows\` is a list of \`(key, amount)\` tuples.
   - \`dim_map\` is a dict \`{key: tier_name}\`.
   - \`hot_keys\` is a set of skewed keys to salt (if \`salt_factor <= 1\` or \`key not in hot_keys\`, do not salt it — use \`salted_key = key\`).
   - For a hot key, assign deterministic round-robin salt \`idx % salt_factor\` (using the row's 0-based index \`idx\` in \`fact_rows\`) so \`salted_key = f"{key}#{idx % salt_factor}"\`.
   - Explode \`dim_map\` for hot keys into all \`f"{key}#{s}"\` for \`s in range(salt_factor)\` (non-hot keys stay as \`key\`).
   - Route each fact row to partition \`stable_hash(salted_key) % num_partitions\`, count how many fact rows landed in each of the \`num_partitions\` partitions (\`partition_counts\`), and perform the inner join against the exploded dimension to produce \`joined_rows\` as \`(key, amount, tier_name)\` tuples (dropping the salt!).
   - Return \`(joined_rows, partition_counts)\`.

Run the starter script to watch \`salted_join\` cut the skew ratio while returning the exact same joined rows.`,
            starter: md`import zlib


def stable_hash(key):
    return zlib.crc32(str(key).encode("utf-8"))


def choose_join_strategy(left_mb, right_mb, is_equi, broadcast_threshold_mb=10.0):
    return ""


def salted_join(fact_rows, dim_map, hot_keys, salt_factor, num_partitions):
    return [], [0] * num_partitions


facts = [("megastore", i) for i in range(80)] + [(f"shop-{i % 20}", i) for i in range(20)]
dims = {"megastore": "enterprise", **{f"shop-{i}": "smb" for i in range(20)}}
plain_rows, plain_counts = salted_join(facts, dims, set(), 1, 8)
salt_rows, salt_counts = salted_join(facts, dims, {"megastore"}, 8, 8)
print("Plain partition counts:", plain_counts)
print("Salted partition counts:", salt_counts)
`,
            solution: md`import zlib


def stable_hash(key):
    return zlib.crc32(str(key).encode("utf-8"))


def choose_join_strategy(left_mb, right_mb, is_equi, broadcast_threshold_mb=10.0):
    if not is_equi:
        return "BroadcastNestedLoopJoin"
    if min(left_mb, right_mb) <= broadcast_threshold_mb:
        return "BroadcastHashJoin"
    return "SortMergeJoin"


def salted_join(fact_rows, dim_map, hot_keys, salt_factor, num_partitions):
    exploded_dim = {}
    for k, tier in dim_map.items():
        if k in hot_keys and salt_factor > 1:
            for s in range(salt_factor):
                exploded_dim[f"{k}#{s}"] = tier
        else:
            exploded_dim[k] = tier

    partition_counts = [0] * num_partitions
    joined_rows = []
    for idx, (k, amount) in enumerate(fact_rows):
        if k in hot_keys and salt_factor > 1:
            sk = f"{k}#{idx % salt_factor}"
        else:
            sk = k
        part = stable_hash(sk) % num_partitions
        partition_counts[part] += 1
        if sk in exploded_dim:
            joined_rows.append((k, amount, exploded_dim[sk]))

    return joined_rows, partition_counts


facts = [("megastore", i) for i in range(80)] + [(f"shop-{i % 20}", i) for i in range(20)]
dims = {"megastore": "enterprise", **{f"shop-{i}": "smb" for i in range(20)}}
plain_rows, plain_counts = salted_join(facts, dims, set(), 1, 8)
salt_rows, salt_counts = salted_join(facts, dims, {"megastore"}, 8, 8)
print("Plain partition counts:", plain_counts)
print("Salted partition counts:", salt_counts)
`,
            hints: [
              'In choose_join_strategy, check `not is_equi` first -> "BroadcastNestedLoopJoin", then `min(left_mb, right_mb) <= broadcast_threshold_mb` -> "BroadcastHashJoin", otherwise "SortMergeJoin".',
              'Build `exploded_dim`: for keys in `hot_keys` (when `salt_factor > 1`), insert `f"{k}#{s}": tier` for every `s in range(salt_factor)`. For all other keys, keep `k: tier`.',
              'Loop with `enumerate(fact_rows)`: compute `sk = f"{k}#{idx % salt_factor}"` if `k in hot_keys and salt_factor > 1` else `k`. Increment `partition_counts[stable_hash(sk) % num_partitions]`.',
              'If `sk in exploded_dim`, append `(k, amount, exploded_dim[sk])` — using the original `k`, not `sk`.',
            ],
            solutionExplanation: md`- **Strategy choice:** Catalyst avoids shuffles whenever either table fits inside \`autoBroadcastJoinThreshold\`, falls back to \`SortMergeJoin\` for large-large equality joins, and warns/slows down on non-equi \`BroadcastNestedLoopJoin\`.
- **Selective salting:** Without salting, all 80 \`megastore\` rows pile into a single partition (peak ≥ 80 rows out of 100 — skew ratio > 6.4). By exploding *only* \`megastore\` in \`dim_map\` across 8 salts and round-robin salting \`megastore\` in \`fact_rows\`, peak partition load drops dramatically while the inner-join result (\`joined_rows\`) stays **100% identical**!`,
            tests: [
              {
                name: 'choose_join_strategy picks BHJ, SMJ, and BNLJ correctly',
                code: md`assert choose_join_strategy(5000, 4, True) == "BroadcastHashJoin"
assert choose_join_strategy(8, 2000, True) == "BroadcastHashJoin"
assert choose_join_strategy(500, 200, True) == "SortMergeJoin"
assert choose_join_strategy(500, 20, True, broadcast_threshold_mb=25) == "BroadcastHashJoin"
assert choose_join_strategy(500, 2, False) == "BroadcastNestedLoopJoin"`,
              },
              {
                name: 'salted_join produces identical output to an unsalted join and ignores unmatched keys',
                code: md`facts = [("megastore", i) for i in range(40)] + [("shop-1", 10), ("missing", 99)]
dims = {"megastore": "enterprise", "shop-1": "smb"}
plain_rows, plain_counts = salted_join(facts, dims, set(), 1, 8)
salt_rows, salt_counts = salted_join(facts, dims, {"megastore"}, 8, 8)
assert plain_rows == salt_rows, "Salting must produce the exact same joined rows"
assert len(salt_rows) == 41, f"Expected 41 matched rows (excluding 'missing'), got {len(salt_rows)}"
assert sum(plain_counts) == 42 and sum(salt_counts) == 42, "All input fact rows must be counted across partitions"`,
              },
              {
                name: 'salted_join dramatically lowers the peak partition size on skewed data',
                code: md`facts = [("megastore", i) for i in range(80)] + [(f"shop-{i % 20}", i) for i in range(20)]
dims = {"megastore": "enterprise", **{f"shop-{i}": "smb" for i in range(20)}}
_, plain_counts = salted_join(facts, dims, set(), 1, 8)
_, salt_counts = salted_join(facts, dims, {"megastore"}, 8, 8)
assert max(plain_counts) >= 80, f"Unsalted hot key should pile >=80 rows into one partition, got {plain_counts}"
assert max(salt_counts) < 40, f"Salted peak partition should drop well below 40, got {salt_counts}"`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

When a Spark join runs for 40 minutes instead of 3, senior engineers follow a repeatable 3-step triage:
1. Check \`explain("formatted")\` — should a small lookup table be broadcast (\`BroadcastHashJoin\`)?
2. Check the Spark UI Tasks summary for that stage — is \`Max\` duration or shuffle read 5–100× larger than \`Median\`? If yes, profile the join key distribution (\`GROUP BY key ORDER BY count(*) DESC LIMIT 10\`) to find the hot or \`NULL\` key.
3. Let AQE handle moderate skew automatically, isolate \`NULL\`s, or apply selective salting on extreme hot keys.`,
        },
      ],
      commonMistakes: [
        'Forcing `F.broadcast()` on a table whose size grows unbounded over time (works in January at 5 MB, crashes Driver OOM in November at 3 GB)',
        'Calling `df.coalesce(1)` before a heavy filter or join, forcing single-threaded execution',
        'Salting both sides of a join with random numbers — loses (K-1)/K of all matches',
        'Ignoring NULL join keys in left/outer joins, causing all NULLs to hash into one straggler partition',
      ],
      troubleshooting: [
        {
          problem: 'A Sort-Merge Join has 199 tasks finishing in 8 seconds and 1 task stuck for 25 minutes.',
          fix: 'Classic key skew. Check for `NULL` or placeholder keys (`"unknown"`, `0`, `-1`) first; if a real key dominates, enable AQE skew join or salt that key.',
        },
        {
          problem: 'Spark ignored `autoBroadcastJoinThreshold` even though the Parquet file on disk is 6 MB.',
          fix: 'A 6 MB compressed Parquet file can decompress to 50+ MB in JVM memory, or table stats may be missing. Check `df.explain()`, run `ANALYZE TABLE`, or verify the decompressed size before adding `F.broadcast()`.',
        },
      ],
      references: [
        { title: 'Apache Spark — Performance Tuning (Broadcast Joins & Partitioning)', url: 'https://spark.apache.org/docs/latest/sql-performance-tuning.html', publisher: APACHE },
        { title: 'Apache Spark — RDD Programming Guide (Shuffle Operations)', url: 'https://spark.apache.org/docs/latest/rdd-programming-guide.html#shuffle-operations', publisher: APACHE },
        { title: 'PySpark — DataFrame.repartition & coalesce', url: 'https://spark.apache.org/docs/latest/api/python/reference/pyspark.sql/api/pyspark.sql.DataFrame.repartition.html', publisher: APACHE },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p5-spark-aqe-memory-tuning',
      title: 'AQE, unified memory, caching, and the Spark UI',
      summary:
        'Let Adaptive Query Execution fix plans at runtime, understand Spark’s Unified Memory pools and caching pitfalls, triage OOM/Exit 137 crashes, and read the Spark UI like an on-call engineer.',
      minutes: 55,
      tier: 'local',
      objectives: [
        'Explain the three runtime optimizations performed by Adaptive Query Execution (AQE)',
        'Calculate Spark Executor memory pools (Reserved, Execution, Storage, User, and Overhead) and explain dynamic eviction',
        'Decide when .cache() / .persist() helps versus hurts, and choose the right StorageLevel',
        'Diagnose Driver OOM, Executor OOM, Exit Code 137, and Shuffle Spill in the Spark UI',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Adaptive Query Execution (AQE): re-planning with real runtime stats

Traditional query optimizers plan everything *before* the job starts using table metadata — which is frequently missing or stale after complex filters. Suppose Kestrel Goods filters a 200 GB \`customers\` table down to \`country = 'Iceland'\` (only 2 MB!), then joins it to \`orders\`. Before running, Catalyst did not know how small the filtered result would be, so it planned a full **Sort-Merge Join** with 200 shuffle partitions.

**Adaptive Query Execution (AQE)** — enabled by default since Spark 3.2 and still on in **Spark 4.x** (\`spark.sql.adaptive.enabled = true\`) — pauses at every **shuffle stage boundary**, measures the **actual** byte sizes of the shuffle partitions just produced, and re-optimizes the remaining DAG on the fly!

AQE performs three major optimizations automatically:

1. **Dynamically coalescing shuffle partitions:** Merges adjacent tiny post-shuffle partitions until each approaches \`spark.sql.adaptive.advisoryPartitionSizeInBytes\` (default **64 MB**). You can set \`spark.sql.shuffle.partitions\` moderately high (e.g. 200 or 400) for peak days without drowning small days in 200 tiny tasks.
2. **Dynamically switching join strategies:** If a filtered branch shrinks below \`spark.sql.adaptive.autoBroadcastJoinThreshold\`, AQE converts the planned \`SortMergeJoin\` into a \`BroadcastHashJoin\` mid-flight!
3. **Dynamically optimizing skewed joins:** When a shuffle partition exceeds both \`skewedPartitionFactor\` (default **5×** the median partition size) and \`skewedPartitionThresholdInBytes\` (default **256 MB**), AQE automatically splits that oversized partition into smaller sub-partitions and replicates the matching partition on the other side — automatic salting without touching your code!

\`\`\`python
spark.conf.set("spark.sql.adaptive.enabled", "true")
spark.conf.set("spark.sql.adaptive.coalescePartitions.enabled", "true")
spark.conf.set("spark.sql.adaptive.advisoryPartitionSizeInBytes", "64m")
spark.conf.set("spark.sql.adaptive.skewJoin.enabled", "true")
\`\`\``,
        },
        {
          type: 'text',
          md: md`## Spark Unified Memory Management & caching

Every Spark Executor container is divided into **JVM On-Heap** (\`spark.executor.memory\`) plus **Container Overhead** (\`spark.executor.memoryOverhead\`, default \`max(384 MB, 10% of heap)\` for JVM metaspace, Netty buffers, and **PySpark Python/Arrow worker processes**):

Inside the JVM heap:
1. **Reserved Memory:** **300 MB** hardcoded for Spark internal objects.
2. **Usable Memory:** \`heap - 300 MB\`.
3. **Spark Memory Pool (\`spark.memory.fraction = 0.6\` of Usable):** Dynamically shared between:
   - **Execution Memory** (shuffles, joins, sorts, hash aggregations).
   - **Storage Memory** (cached DataFrames via \`.cache()\`/\`.persist()\`, broadcast variables).
   - **Dynamic borrowing rule:** Either pool may borrow unused space from the other. If Execution needs memory back, it **can evict cached Storage blocks** (down to \`spark.memory.storageFraction = 0.5\` of Spark Memory, which is immune from eviction). Storage can **never** evict Execution — because failing a running shuffle crashes the task, whereas a cache block can always be recomputed or read from disk.
4. **User Memory (remaining 40% of Usable):** User data structures, Spark internal metadata, and UDF objects.

\`\`\`mermaid
flowchart TD
  C["Total Container RAM = Heap + Overhead"] --> H["JVM Heap (spark.executor.memory)"]
  C --> OH["Off-Heap Overhead (max 384 MB or 10%)<br/>PySpark Python workers, Arrow, Netty"]
  H --> RES["Reserved Memory (300 MB)"]
  H --> USE["Usable Memory (Heap - 300 MB)"]
  USE --> POOL["Spark Memory Pool (60% of Usable)"]
  USE --> USER["User Memory (40% of Usable)"]
  POOL --> EXEC["Execution Memory<br/>Shuffles, Joins, Sorts"]
  POOL --> STOR["Storage Memory<br/>Cached DataFrames, Broadcasts"]
  EXEC -. "Can borrow & evict down to 50%" .-> STOR
\`\`\`

### When to cache (and when NOT to)

Calling \`df.cache()\` (shorthand for \`df.persist(StorageLevel.MEMORY_AND_DISK_DESER)\` on DataFrames in Spark 3+ and 4.x) is **lazy** — it populates memory only on the first action.

- ✅ **Cache when** an expensive intermediate DataFrame (after joins/aggregations) is reused **2 or more times** in the same job (e.g., writing both a summary table and a detail table, or iterative ML loops). Always call \`df.unpersist()\` once downstream actions finish!
- ❌ **Do NOT cache** a DataFrame used only once — serialization and RAM pressure make it *slower*, and it steals memory from Execution, triggering shuffle spills!

### Choosing the right \`StorageLevel\` when you DO cache

Not every cache needs raw uncompressed JVM objects in RAM:

| StorageLevel | RAM | Disk fallback | Serialized (compact)? | Best use |
|---|---|---|---|---|
| \`MEMORY_ONLY\` | Yes | **No** (evicted partitions recompute!) | No (fast CPU, high RAM) | Small DataFrames that fit comfortably in Storage RAM |
| \`MEMORY_AND_DISK\` (DataFrame default \`cache()\`) | Yes | **Yes** (spills cleanly to SSD) | Internal Tungsten binary | General multi-use DataFrames — safe against recomputation storms |
| \`MEMORY_AND_DISK_SER\` | Yes | Yes | Yes (compact Kryo/binary) | Tight RAM budgets where storing 2–4× more rows in RAM outweighs CPU decode cost |
| \`DISK_ONLY\` | No | Yes | Yes | Very expensive upstream lineage when executor RAM is fully needed for shuffles |

Always verify your cache actually helped by opening the Spark UI **Storage** tab: check **Fraction Cached** (if only 12% fit in memory, caching probably hurt!).

### Worked Spark UI incident walkthrough at Kestrel Goods

At 06:15 AM, Kestrel Goods' nightly customer-lifetime-value job takes **48 minutes** instead of its normal 6 minutes. Here is how an on-call engineer triages it in 90 seconds on the Spark UI:

1. **Jobs tab:** Job 4 (\`write.parquet\`) spent 45 of the 48 minutes. Click into Job 4.
2. **Stages tab:** Stage 7 (\`SortMergeJoin\` on \`customer_id\`) has 200 tasks and took 44 minutes. Open Stage 7's **Summary Metrics** table:
   - \`Duration\`: Min = \`2 s\`, 25th = \`4 s\`, **Median = \`5 s\`**, 75th = \`7 s\`, **Max = \`43 min\`**!
   - \`Shuffle Read Size / Records\`: Median = \`32 MB / 180k\`, **Max = \`14.8 GB / 84M\`**!
   - \`Spill (Memory)\`: \`38 GB\`, \`Spill (Disk)\`: \`9.4 GB\` — all on **Task #112**!
3. **Diagnosis in one glance:** Task #112 holds a massive hot key (most likely \`customer_id IS NULL\` from guest checkouts or a bot account). Neither more executors nor bigger heaps fix it cleanly.
4. **Fix:** Run \`SELECT customer_id, count(*) FROM events GROUP BY 1 ORDER BY 2 DESC LIMIT 5\` → discover 84M rows have \`customer_id = 'guest'\`! Filter or salt \`'guest'\`, re-run, and watch Stage 7 drop from **44 minutes to 90 seconds** with **0 GB disk spill**!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-spark-aqe-three',
              prompt:
                'Which of the following is NOT one of the three core runtime optimizations performed by Spark Adaptive Query Execution (AQE)?',
              options: [
                'Dynamically coalescing small post-shuffle partitions',
                'Dynamically converting a Sort-Merge Join to a Broadcast Hash Join after runtime filters',
                'Dynamically splitting skewed join partitions',
                'Automatically rewriting row-by-row Python UDFs into C++',
              ],
              answer: 3,
              explanation:
                'AQE operates on shuffle stage statistics to coalesce partitions, switch join strategies, and split skewed join partitions. It cannot inspect or rewrite opaque Python UDFs.',
              tags: ['spark-aqe'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-spark-memory-evict',
              prompt:
                'During a heavy Sort-Merge Join, Execution Memory runs out of space while Storage Memory holds cached DataFrames above its 50% protected threshold. What happens?',
              options: [
                'The executor immediately crashes with OutOfMemoryError',
                'Execution Memory borrows space by evicting cached Storage blocks (to disk or dropping them), because Storage cannot evict Execution',
                'Storage Memory evicts the shuffle buffers',
                'Spark restarts the Driver',
              ],
              answer: 1,
              explanation:
                'Under Unified Memory Management, Execution can evict cached Storage blocks above `spark.memory.storageFraction` (0.5). Storage can never evict Execution.',
              tags: ['spark-memory', 'spark-caching'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Diagnosing OOM crashes, Spills, and reading the Spark UI

Open **\`http://localhost:4040\`** while any local Spark job is running (or inspect the Spark History Server after a cloud job ends). Five tabs answer 95% of performance mysteries:

1. **Jobs tab:** Timeline of actions; quickly see which action took 90% of wall-clock time.
2. **SQL / DataFrame tab:** Interactive visual DAG of Catalyst + AQE! Look for \`AdaptiveSparkPlan\`, \`AQEShuffleRead\`, \`Exchange\`, and actual row counts flowing between operators.
3. **Stages tab (the gold mine):** Click a slow stage and inspect **Summary Metrics**:
   - **Duration (Min / 25th / Median / 75th / Max):** If Median = 4 s and Max = 14 min → **data skew / straggler**.
   - **Shuffle Read / Write Size:** Gigabytes moving over the network.
   - **Spill (Memory) vs Spill (Disk):** **Spill (Memory)** is the uncompressed size of data evicted from Execution RAM; **Spill (Disk)** is its compressed size written to local SSD. Heavy disk spill means your partitions are too large for executor RAM (increase shuffle partitions or executor memory).
   - **GC Time:** If JVM Garbage Collection exceeds ~10% of task time, you are pressuring heap memory (too much caching, bloated objects, or too little heap).
4. **Storage tab:** Shows exactly which cached DataFrames occupy RAM/disk and what fraction fit in memory.
5. **Executors tab:** Tracks active cores, memory usage, failed tasks, and dead executors.

### Quick OOM triage table

| Error / Symptom | Where it died | Most common causes | First fixes |
|---|---|---|---|
| \`java.lang.OutOfMemoryError\` on **Driver** | Driver JVM | \`.collect()\`, \`.toPandas()\`, oversized \`F.broadcast()\`, huge query plan | Remove \`.collect()\` (write to Parquet or \`.take(20)\`), lower broadcast threshold, raise \`spark.driver.memory\` |
| \`java.lang.OutOfMemoryError\` on **Executor** | Executor JVM | Skewed huge partition, too few shuffle partitions, over-caching | Fix skew, increase \`shuffle.partitions\`, \`unpersist()\` unused caches, raise \`spark.executor.memory\` |
| **Container killed (Exit Code 137)** | OS / K8s / YARN | Off-heap RAM exceeded (PySpark Python workers, Pandas UDFs, Arrow buffers) | Raise \`spark.executor.memoryOverhead\` (or \`spark.executor.pyspark.memory\`), reduce Arrow batch size |`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Exit Code 137 is NOT a Java heap error!',
          md: md`When Kubernetes or YARN kills an executor with **Exit Code 137** (SIGKILL from the Linux OOM killer), increasing \`spark.executor.memory\` often makes things *worse* if container limits stay tight! In PySpark, Python workers and PyArrow run **outside** the JVM heap, inside \`memoryOverhead\`. Fix Exit 137 by increasing \`spark.executor.memoryOverhead\` and tuning \`spark.sql.execution.arrow.maxRecordsPerBatch\`.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-spark-exit-137',
              prompt:
                'A PySpark job using a `@pandas_udf` fails repeatedly on Kubernetes with `Container exited with status 137` even though the JVM heap is only 50% full. What is the root cause and fix?',
              options: [
                'A syntax error in SQL — check Catalyst Analysis',
                'Off-heap memory (Python/Arrow worker processes) exceeded the container limit — increase `spark.executor.memoryOverhead` and/or reduce Arrow batch size',
                'Not enough Kafka partitions',
                'Driver forgot to call `cache()`',
              ],
              answer: 1,
              explanation:
                'Exit Code 137 means the OS OOM-killer terminated the container. PySpark Python/Arrow workers allocate memory outside the JVM heap, so you fix it via `spark.executor.memoryOverhead` (and smaller Arrow batches).',
              tags: ['spark-memory', 'spark-oom', 'spark-ui'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-spark-cache-once',
              prompt:
                'Caching a large DataFrame that is only read by a single downstream `.write.parquet()` action generally makes the job faster.',
              answer: false,
              explanation:
                'False. Caching adds serialization/copy overhead and steals Unified Memory from Execution (potentially causing shuffle spills). Only cache DataFrames reused multiple times.',
              tags: ['spark-caching', 'spark-memory'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-spark-memory-aqe',
            title: 'Executor Unified Memory calculator & AQE partition coalescer',
            difficulty: 'intermediate',
            tags: ['spark-memory', 'spark-aqe', 'spark-partitioning'],
            prompt: md`Implement two functions that model Spark's Unified Memory layout and AQE's post-shuffle partition coalescing:

1. \`executor_memory_pools(heap_mb, memory_fraction=0.6, storage_fraction=0.5, overhead_fraction=0.1)\`:
   - \`reserved_mb = 300.0\`
   - \`usable_mb = max(0.0, heap_mb - reserved_mb)\`
   - \`spark_pool_mb = round(usable_mb * memory_fraction, 2)\`
   - \`user_mb = round(usable_mb - spark_pool_mb, 2)\`
   - \`protected_storage_mb = round(spark_pool_mb * storage_fraction, 2)\`
   - \`overhead_mb = round(max(384.0, heap_mb * overhead_fraction), 2)\`
   - \`total_container_mb = round(heap_mb + overhead_mb, 2)\`
   - Return a dict with keys: \`"reserved_mb"\`, \`"usable_mb"\`, \`"spark_pool_mb"\`, \`"user_mb"\`, \`"protected_storage_mb"\`, \`"overhead_mb"\`, \`"total_container_mb"\`.

2. \`aqe_coalesce_partitions(partition_sizes_mb, advisory_mb=64.0)\`:
   - Simulate AQE's greedy coalescing of adjacent non-empty post-shuffle partitions:
   - Drop empty partitions (\`size <= 0\`).
   - Walk left-to-right: start a new coalesced partition with the first non-empty size; for each subsequent partition, if \`current + size <= advisory_mb\`, merge it into \`current\`; otherwise finalize \`current\` and start a new coalesced partition with \`size\`.
   - Return the list of coalesced partition sizes (each rounded to 2 decimals). Return \`[]\` if no non-empty partitions exist.`,
            starter: md`def executor_memory_pools(
    heap_mb,
    memory_fraction=0.6,
    storage_fraction=0.5,
    overhead_fraction=0.1,
):
    return {}


def aqe_coalesce_partitions(partition_sizes_mb, advisory_mb=64.0):
    return []


print("8 GB executor pools:", executor_memory_pools(8192))
print("AQE coalesced:", aqe_coalesce_partitions([0, 12, 18, 25, 40, 20, 80, 10, 15], 64.0))
`,
            solution: md`def executor_memory_pools(
    heap_mb,
    memory_fraction=0.6,
    storage_fraction=0.5,
    overhead_fraction=0.1,
):
    reserved_mb = 300.0
    usable_mb = round(max(0.0, heap_mb - reserved_mb), 2)
    spark_pool_mb = round(usable_mb * memory_fraction, 2)
    user_mb = round(usable_mb - spark_pool_mb, 2)
    protected_storage_mb = round(spark_pool_mb * storage_fraction, 2)
    overhead_mb = round(max(384.0, heap_mb * overhead_fraction), 2)
    total_container_mb = round(heap_mb + overhead_mb, 2)
    return {
        "reserved_mb": reserved_mb,
        "usable_mb": usable_mb,
        "spark_pool_mb": spark_pool_mb,
        "user_mb": user_mb,
        "protected_storage_mb": protected_storage_mb,
        "overhead_mb": overhead_mb,
        "total_container_mb": total_container_mb,
    }


def aqe_coalesce_partitions(partition_sizes_mb, advisory_mb=64.0):
    non_empty = [s for s in partition_sizes_mb if s > 0]
    if not non_empty:
        return []
    merged = []
    current = non_empty[0]
    for size in non_empty[1:]:
        if current + size <= advisory_mb:
            current += size
        else:
            merged.append(round(current, 2))
            current = size
    merged.append(round(current, 2))
    return merged


print("8 GB executor pools:", executor_memory_pools(8192))
print("AQE coalesced:", aqe_coalesce_partitions([0, 12, 18, 25, 40, 20, 80, 10, 15], 64.0))
`,
            hints: [
              'For executor_memory_pools, subtract 300.0 from heap_mb first (clamped at 0.0) to get usable_mb, then take 60% for spark_pool_mb and the remainder for user_mb.',
              'Remember overhead_mb has a minimum floor of 384.0 MB: `max(384.0, heap_mb * overhead_fraction)`.',
              'For aqe_coalesce_partitions, filter out zeros/negatives first. Maintain a running `current` sum; if `current + size <= advisory_mb`, add to `current`, otherwise append `round(current, 2)` and reset `current = size`.',
              'Do not forget to append the final `current` after the loop finishes!',
            ],
            solutionExplanation: md`- **Unified Memory math:** An 8,192 MB (8 GB) executor actually requests **9,011.2 MB** from Kubernetes/YARN once the 10% overhead (819.2 MB) is added! Of the 7,892 MB usable heap, 4,735.2 MB goes to the shared Execution/Storage pool (2,367.6 MB protected storage floor) and 3,156.8 MB to User Memory. On a small 1,024 MB local executor, overhead hits the 384 MB floor.
- **AQE coalescing:** \`[0, 12, 18, 25, 40, 20, 80, 10, 15]\` drops the empty partition and merges 8 tiny/mixed partitions into 4 healthy tasks: \`[55, 60, 80, 25]\` (keeping the oversized 80 MB partition intact as its own task). In real Spark, this avoids launching 200 tiny tasks on small days.`,
            tests: [
              {
                name: 'executor_memory_pools computes an 8 GB executor accurately',
                code: md`p = executor_memory_pools(8192)
assert p["reserved_mb"] == 300.0
assert p["usable_mb"] == 7892.0, f"Expected 7892.0, got {p['usable_mb']}"
assert p["spark_pool_mb"] == 4735.2, f"Expected 4735.2, got {p['spark_pool_mb']}"
assert p["user_mb"] == 3156.8, f"Expected 3156.8, got {p['user_mb']}"
assert p["protected_storage_mb"] == 2367.6, f"Expected 2367.6, got {p['protected_storage_mb']}"
assert p["overhead_mb"] == 819.2, f"Expected 819.2, got {p['overhead_mb']}"
assert p["total_container_mb"] == 9011.2, f"Expected 9011.2, got {p['total_container_mb']}"`,
              },
              {
                name: 'executor_memory_pools enforces the 384 MB overhead minimum',
                code: md`p = executor_memory_pools(1024)
assert p["overhead_mb"] == 384.0, f"Overhead floor must be 384 MB, got {p['overhead_mb']}"
assert p["total_container_mb"] == 1408.0`,
              },
              {
                name: 'aqe_coalesce_partitions drops empties and greedily merges adjacent partitions',
                code: md`got = aqe_coalesce_partitions([0, 12, 18, 25, 40, 20, 80, 10, 15], advisory_mb=64.0)
assert got == [55, 60, 80, 25], f"Expected [55, 60, 80, 25], got {got}"
assert aqe_coalesce_partitions([0, 0, 0]) == [], "All-empty partitions should return []"
assert aqe_coalesce_partitions([10, 10, 10], advisory_mb=30.0) == [30], "Exact advisory boundary should merge"`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

On-call data engineers keep the Spark UI's **Stages** and **SQL** tabs bookmarked. Before throwing bigger EC2 or Kubernetes instances at a slow job, they check three numbers: (1) did AQE coalesce tiny partitions, (2) is \`Spill (Disk)\` non-zero, and (3) is \`Max / Median\` task duration skewed? Nine times out of ten, fixing partition sizing, removing a wasted \`.cache()\`, or bumping \`memoryOverhead\` solves the incident at zero extra hardware cost.`,
        },
      ],
      commonMistakes: [
        'Increasing `spark.executor.memory` to fix Exit Code 137 when the real culprit is off-heap `memoryOverhead` (PyArrow / Python workers)',
        'Calling `.cache()` on every intermediate DataFrame out of habit, starving Execution Memory and triggering disk spills',
        'Disabling AQE because of outdated blog posts from Spark 2.4',
        'Ignoring Spill (Disk) in the Spark UI while wondering why an "in-memory" engine is running slowly',
      ],
      troubleshooting: [
        {
          problem: 'Spark UI at `http://localhost:4040` disappears as soon as my Python script finishes.',
          fix: 'The Spark UI only lives while the `SparkSession` is active. To inspect plans after a local run, add `input("Press Enter to stop...")` before `spark.stop()`, or enable event logging (`spark.eventLog.enabled=true`) and run Spark History Server.',
        },
        {
          problem: 'A stage shows high `Spill (Disk)` even though executor RAM is 8 GB.',
          fix: 'Each task slot shares Execution Memory across concurrent cores (e.g., 4 cores = ~1.1 GB per task). Either increase `spark.sql.shuffle.partitions` to shrink per-task data, reduce cores per executor, or fix data skew.',
        },
      ],
      references: [
        { title: 'Apache Spark — Adaptive Query Execution', url: 'https://spark.apache.org/docs/latest/sql-performance-tuning.html#adaptive-query-execution', publisher: APACHE },
        { title: 'Apache Spark — Memory Management Overview', url: 'https://spark.apache.org/docs/latest/tuning.html#memory-management-overview', publisher: APACHE },
        { title: 'Apache Spark — Web UI Guide', url: 'https://spark.apache.org/docs/latest/web-ui.html', publisher: APACHE },
      ],
    },
  ],

  /* ------------------------------------------------------------------ */
  quiz: [
    {
      kind: 'mcq',
      id: 'p5-m2-quiz-1',
      prompt: 'Which Spark component compiles your DataFrame code into a DAG and schedules tasks onto worker processes?',
      options: ['Executor', 'Driver', 'Parquet footer', 'Kafka Broker'],
      answer: 1,
      explanation:
        'The Driver runs the SparkSession, Catalyst Optimizer, DAG Scheduler, and Task Scheduler. Executors execute individual tasks and store cached blocks.',
      tags: ['spark-architecture'],
    },
    {
      kind: 'mcq',
      id: 'p5-m2-quiz-2',
      prompt: 'What triggers Spark to actually submit a job and process data?',
      options: [
        'Calling `.filter()`',
        'Calling `.groupBy()`',
        'Calling an action such as `.count()`, `.show()`, or `.write.parquet()`',
        'Creating a temporary view with `.createOrReplaceTempView()`',
      ],
      answer: 2,
      explanation:
        'Transformations (`filter`, `groupBy`) and temp view registration are lazy. Only actions trigger physical execution.',
      tags: ['spark-lazy-evaluation'],
    },
    {
      kind: 'truefalse',
      id: 'p5-m2-quiz-3',
      prompt: 'In Spark, every wide transformation introduces a shuffle and creates a new stage boundary.',
      answer: true,
      explanation:
        'True. Wide transformations (`groupBy`, sort-merge `join`, `repartition`, `distinct`, `orderBy`) require shuffling data across partitions, which defines stage boundaries.',
      tags: ['spark-narrow-wide', 'spark-shuffle'],
    },
    {
      kind: 'fill',
      id: 'p5-m2-quiz-4',
      prompt: 'To leave enough CPU and RAM for the OS on an 8 GB laptop, run local PySpark with `.master("___")` instead of `local[*]` and lower `spark.sql.shuffle.partitions` from 200 to ~8.',
      answers: [['local[2]', 'local[1]']],
      explanation:
        '`local[2]` caps Spark to 2 worker threads inside the Driver JVM so an 8 GB / 2-core laptop stays responsive.',
      tags: ['spark-local-setup'],
    },
    {
      kind: 'mcq',
      id: 'p5-m2-quiz-5',
      prompt: 'Which sequence lists the four phases of the Spark Catalyst Optimizer in the correct order?',
      options: [
        'Code Generation → Physical Planning → Analysis → Logical Optimization',
        'Analysis → Logical Optimization → Physical Planning → Code Generation (Tungsten)',
        'Physical Planning → Analysis → Code Generation → Logical Optimization',
        'Logical Optimization → Analysis → Tungsten → Shuffle',
      ],
      answer: 1,
      explanation:
        'Catalyst resolves names/types (Analysis), applies rule rewrites like predicate pushdown (Logical Optimization), picks join/scan operators (Physical Planning), and emits JVM bytecode (Tungsten Whole-Stage Codegen).',
      tags: ['spark-catalyst'],
    },
    {
      kind: 'mcq',
      id: 'p5-m2-quiz-6',
      prompt: 'Which option gives the best performance for a custom mathematical transformation across 100 million PySpark rows?',
      options: [
        'Native `pyspark.sql.functions` expression (no Python worker crossing)',
        'Standard row-by-row Python `@udf`',
        'Calling `.collect()` and looping in Python on the Driver',
        'Converting to CSV and using `awk`',
      ],
      answer: 0,
      explanation:
        'Native Spark functions stay entirely inside Tungsten JVM bytecode. If custom Python is unavoidable, an Arrow-backed `@pandas_udf` is second best; row-by-row `@udf` and `.collect()` are bottlenecks.',
      tags: ['spark-udf', 'spark-catalyst'],
    },
    {
      kind: 'mcq',
      id: 'p5-m2-quiz-7',
      prompt: 'How does `df.coalesce(10)` differ from `df.repartition(10)` when shrinking from 200 partitions to 10?',
      options: [
        '`coalesce(10)` triggers a full network shuffle; `repartition(10)` does not',
        '`coalesce(10)` avoids a full shuffle by merging existing local partitions, whereas `repartition(10)` performs a full hash/round-robin shuffle',
        '`coalesce(10)` can also increase partitions from 10 to 200',
        'They are aliases with identical plans',
      ],
      answer: 1,
      explanation:
        '`coalesce` is a narrow transformation that merges partitions locally without shuffling (so it can only decrease partitions and may leave uneven sizes). `repartition` triggers a full shuffle to evenly redistribute data.',
      tags: ['spark-partitioning'],
    },
    {
      kind: 'mcq',
      id: 'p5-m2-quiz-8',
      prompt: 'You join a 1 TB fact table with a 5 MB product lookup table on `product_id`. Which join strategy avoids shuffling the 1 TB fact table?',
      options: ['Sort-Merge Join', 'Broadcast Hash Join', 'Broadcast Nested Loop Join', 'Shuffle Hash Join'],
      answer: 1,
      explanation:
        'Broadcast Hash Join sends a copy of the 5 MB table to every executor so each fact partition probes it locally with zero shuffle on the 1 TB table.',
      tags: ['spark-joins'],
    },
    {
      kind: 'truefalse',
      id: 'p5-m2-quiz-9',
      prompt: 'Adaptive Query Execution (AQE) can dynamically switch a planned Sort-Merge Join into a Broadcast Hash Join at runtime if an upstream filter makes one side smaller than the broadcast threshold.',
      answer: true,
      explanation:
        'True. AQE inspects actual post-shuffle byte sizes between stages and converts SMJ to BHJ dynamically when one side shrinks below the threshold.',
      tags: ['spark-aqe', 'spark-joins'],
    },
    {
      kind: 'fill',
      id: 'p5-m2-quiz-10',
      prompt: 'When one hot key dominates a large-to-large Sort-Merge Join, appending a random suffix `0..K-1` on the skewed side and exploding the lookup side across all `K` suffixes is called key ___.',
      answers: [['salting', 'key salting']],
      explanation:
        'Key salting splits a single hot key into K sub-keys so its rows distribute across K tasks instead of overloading one straggler executor.',
      tags: ['spark-skew', 'spark-joins'],
    },
    {
      kind: 'mcq',
      id: 'p5-m2-quiz-11',
      prompt: 'In the Spark UI Stages tab, one stage shows `Spill (Disk): 18 GB` and `Max Duration: 12 min` vs `Median Duration: 15 s`. What are the two problems shown?',
      options: [
        'Too many broadcast variables and idle Driver',
        'Data skew (straggler task) AND execution memory pressure causing shuffle spills to disk',
        'Syntax error in Spark SQL and missing Java 17',
        'A narrow transformation ran too fast',
      ],
      answer: 1,
      explanation:
        'Max >> Median signals severe partition skew; non-zero `Spill (Disk)` proves execution memory could not hold the shuffle/sort buffers in RAM and spilled compressed blocks to disk.',
      tags: ['spark-ui', 'spark-skew', 'spark-memory'],
    },
    {
      kind: 'mcq',
      id: 'p5-m2-quiz-12',
      prompt: 'Which failure is most likely caused by calling `.collect()` on a 50-million-row DataFrame?',
      options: [
        'Driver `java.lang.OutOfMemoryError: Java heap space`',
        'Executor `Exit Code 137`',
        'Parquet schema mismatch',
        'Kafka rebalance timeout',
      ],
      answer: 0,
      explanation:
        '`.collect()` pulls every partition across the network into the Driver JVM’s heap, causing a Driver OOM.',
      tags: ['spark-oom', 'spark-architecture'],
    },
  ],

  assignment: {
    title: 'Pre-join skew audit in Spark SQL (Kestrel Goods)',
    md: md`Before running a large Sort-Merge Join on Kestrel Goods' \`orders\` and \`order_items\` tables, your team runs a **pre-join skew audit** in Spark SQL to check whether any \`customer_id\` dominates the dataset badly enough to require salting or AQE skew handling.

**Your task**

1. Write the SQL skew-audit query below against the \`ecommerce\` dataset to inspect per-customer order-item volume, compute each customer's ratio against the average rows per active customer, and classify every customer with \`skew_ratio >= 2.5\` as a hot key candidate.
2. In your notes, inspect the top 5 customers returned and explain (in 3–4 sentences) whether Kestrel Goods' current \`order_items\` join on \`customer_id\` needs manual key salting yet, or whether standard AQE is sufficient — citing the actual \`skew_ratio\` values you observed.

The graded exercise validates your SQL skew-audit query on PostgreSQL.`,
    exercise: {
      kind: 'sql',
      id: 'p5-ex-spark-sql-skew-audit',
      title: 'Profile join-key skew in SQL (Spark SQL pre-join audit)',
      difficulty: 'intermediate',
      tags: ['spark-skew', 'spark-sql', 'sql-window-functions'],
      datasets: ['ecommerce'],
      prompt: md`Audit join-key skew on \`customer_id\` across Kestrel Goods' \`orders\` joined with \`order_items\`.

Write a query that returns the **top 10 customers by line-item count** with these exact columns:
1. \`customer_id\`
2. \`line_count\` — total rows in \`order_items\` for that customer (\`COUNT(*)\`)
3. \`avg_lines_per_customer\` — average \`line_count\` across all customers who have at least one order item, rounded to 2 decimals (\`ROUND(AVG(line_count) OVER (), 2)\`)
4. \`skew_ratio\` — \`ROUND(line_count::numeric / AVG(line_count) OVER (), 2)\`
5. \`is_hot_key\` — boolean: \`line_count::numeric / AVG(line_count) OVER () >= 2.5\`

Order by \`line_count DESC, customer_id ASC\` and \`LIMIT 10\`.`,
      starter: md`-- Profile customer_id skew across orders JOIN order_items.
-- Columns: customer_id, line_count, avg_lines_per_customer, skew_ratio, is_hot_key
SELECT 1 AS placeholder;
`,
      solution: md`WITH per_customer AS (
  SELECT
    o.customer_id,
    COUNT(*) AS line_count
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  GROUP BY o.customer_id
)
SELECT
  customer_id,
  line_count,
  ROUND(AVG(line_count) OVER (), 2) AS avg_lines_per_customer,
  ROUND(line_count::numeric / AVG(line_count) OVER (), 2) AS skew_ratio,
  (line_count::numeric / AVG(line_count) OVER () >= 2.5) AS is_hot_key
FROM per_customer
ORDER BY line_count DESC, customer_id ASC
LIMIT 10;
`,
      hints: [
        'First compute `per_customer` in a CTE: join `orders o` to `order_items oi ON oi.order_id = o.order_id` and `GROUP BY o.customer_id` with `COUNT(*) AS line_count`.',
        'In the outer query, use `AVG(line_count) OVER ()` (window over the entire CTE) to get the mean line count across active customers without collapsing rows.',
        'Cast `line_count::numeric` before dividing by `AVG(line_count) OVER ()` so PostgreSQL does decimal division rather than integer division.',
        'Compare the unrounded ratio `>= 2.5` for `is_hot_key`, order by `line_count DESC, customer_id ASC`, and `LIMIT 10`.',
      ],
      solutionExplanation: md`Running a lightweight skew profile (\`GROUP BY join_key\` + \`count / AVG(count) OVER ()\`) before tuning a slow Spark join gives you hard numbers instead of guesswork:

- Values near **1.0–2.0×** mean normal power-law variation that Spark AQE handles effortlessly.
- Keys exceeding **2.5–5.0×** (or a single key holding 10%+ of all rows) warrant inspecting whether the key is a \`NULL\`/sentinel value or a genuine mega-account needing AQE skew split or manual salting.`,
      checks: [
        {
          type: 'resultMatches',
          name: 'Top 10 customers with skew ratios and hot-key flags match expected',
          ordered: true,
          expected: md`WITH per_customer AS (
  SELECT
    o.customer_id,
    COUNT(*) AS line_count
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  GROUP BY o.customer_id
)
SELECT
  customer_id,
  line_count,
  ROUND(AVG(line_count) OVER (), 2) AS avg_lines_per_customer,
  ROUND(line_count::numeric / AVG(line_count) OVER (), 2) AS skew_ratio,
  (line_count::numeric / AVG(line_count) OVER () >= 2.5) AS is_hot_key
FROM per_customer
ORDER BY line_count DESC, customer_id ASC
LIMIT 10;`,
        },
      ],
    },
  },
};
