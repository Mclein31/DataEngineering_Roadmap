import type { Lesson, Question } from '../../types';
import { md } from './md';

/**
 * Module 2, Lesson 4: Airflow vs the other ways to run a pipeline.
 * Product facts below were read from the vendors' own docs / release pages on 2026-12-03 and are dated in the text.
 */
export const orchestratorsLesson: Lesson = {
  id: 'p7-m2-l4-airflow-vs-orchestrators',
  title: 'Airflow vs Other Orchestrators: Choosing, Migrating, and Not Choosing One',
  summary:
    'Compare Airflow 3, Dagster, Prefect, Kestra, managed Airflow and low-code cloud pipelines with cron and systemd timers, decide with a matrix, estimate migration cost, and build a retrying mini-scheduler.',
  minutes: 60,
  tier: 'browser',
  objectives: [
    'Decide whether a pipeline needs an orchestrator at all, and which signals say you have outgrown cron or a systemd timer.',
    'Describe the programming model, authoring language and operating footprint of Airflow 3, Dagster, Prefect and Kestra, with their status as verified on 2026-12-03.',
    'Tell apart Amazon MWAA, Google\'s managed Airflow (formerly Cloud Composer) and the Azure/Fabric options, including what Microsoft retired.',
    'Apply a written decision matrix and estimate the cost of migrating between orchestrators.',
    'Implement the core of any orchestrator: dependency order, per-task retries and "upstream failed" skipping.',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## First question: do you need an orchestrator at all?

Lessons 1 to 3 showed what an orchestrator gives you: **dependencies**, **per-task retries**, **run history**, **backfills**, **alerts** and one screen to look at. They also showed the price: Airflow 3 runs a scheduler, a DAG processor, an API server and a metadata database before your first task starts. Every extra service is something you upgrade, secure and get paged for. Reaching for an orchestrator is a trade, not a badge.

Think of a ladder and climb only as far as the problem forces you:

| Rung | Tool | You get | You still lack | Good fit |
|---|---|---|---|---|
| 1 | **cron** (\`crontab(5)\`) | one command at a wall-clock time | dependencies, retries, history, "did it run?" | a single idempotent script, one owner |
| 2 | **systemd timer** + service | \`OnCalendar=\` schedules, \`Persistent=true\` to catch up runs missed while the machine was off, \`RandomizedDelaySec=\`, logs in the journal (\`journalctl -u\`) | data dependencies, backfills, a shared UI | a Linux box that must not forget a nightly job |
| 3 | **A script or Makefile** with explicit order, \`set -euo pipefail\` and a retry helper | ordering and fail-fast in one reviewable file | history, partial re-runs, alert routing | 2 to 4 steps in a straight line |
| 4 | **An orchestrator** | all of the above as managed features | nothing, but you now operate a platform | many pipelines, several people, SLAs |

The two man pages are worth reading once: [systemd.timer](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html) documents \`Persistent=\` ("the service unit is triggered immediately if it would have been triggered at least once during the time when the timer was inactive") and \`RandomizedDelaySec=\`; \`crontab(5)\` documents the table format cron reads, and nothing in it models dependencies, retries or history.

### Signals you have outgrown rungs 1 to 3

1. **You wrote the same retry loop twice.** Retries belong in the platform, per task.
2. **A silent upstream failure produced a wrong result.** The classic: step 2 exits non-zero at 02:10, cron still starts step 3 at 02:30, and step 3 happily publishes yesterday's data as today's. Nothing "failed" from the dashboard's point of view.
3. **You need to re-run from step N for last Tuesday only.** A shell script can be taught this, at the cost of building a worse orchestrator.
4. **More than one person asks "did it run?"** History and a UI are the product here.
5. **Backfills.** Rewriting a month after a bug fix is where hand-rolled loops fall apart.

And the signals that you do **not** need one: fewer than about four steps in a line, one machine, one owner, a re-run of the whole chain is cheap and safe (idempotent, Lesson 3), and a non-zero exit code reaches a human (an email, a chat message, or a dead-man's-switch ping that alerts when the success ping is *missing*).

\`\`\`mermaid
flowchart TD
  Q1{"More than ~4 dependent steps,<br/>or several owners?"} -- no --> Q2{"Must a failed step block later steps,<br/>or need re-run from the middle?"}
  Q2 -- no --> CRON["cron or systemd timer<br/>+ failure alert + dead-man's switch"]
  Q2 -- yes --> SCRIPT["One script / Makefile<br/>with fail-fast and retries"]
  Q1 -- yes --> Q3{"Backfills, SLAs, run history<br/>or many pipelines?"}
  Q3 -- no --> SCRIPT
  Q3 -- yes --> ORCH["Use an orchestrator<br/>(next sections: which one?)"]
\`\`\`
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p7-m2-l4-q1',
          prompt: 'Which situation most clearly justifies moving from a cron entry to an orchestrator?',
          options: [
            'One Python script runs at 02:00 and emails its output',
            'Step 3 must not run when step 2 fails, and you must be able to re-run from step 2 for one past date',
            'The job should run on a laptop that is sometimes off',
            'The team wants a nicer-looking log file',
          ],
          answer: 1,
          explanation:
            'Failure-aware dependencies and partial, per-date re-runs are exactly what cron lacks. A single script (option 1) needs no platform; a laptop that is sometimes off is a job for a systemd timer with `Persistent=true`; log aesthetics do not justify operating a scheduler.',
          tags: ['orchestration-choice', 'cron-vs-orchestrator'],
        },
        {
          kind: 'truefalse',
          id: 'p7-m2-l4-q2',
          prompt: 'A systemd timer with `Persistent=true` triggers its service after boot if a scheduled run was missed while the machine was powered off.',
          answer: true,
          explanation:
            'The systemd.timer documentation: the last trigger time is stored on disk, and when the timer is activated the service is started immediately if it would have fired at least once while the timer was inactive. Plain cron has no such catch-up.',
          tags: ['systemd-timers', 'cron-vs-orchestrator'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## The contenders, as verified on 2026-12-03

Product pages change monthly, so each fact below was read from the vendor's own documentation or release page on **2026-12-03** and is dated. Re-check before you quote a version in a design document.

| | Latest seen | Mental model | You write | Runs as |
|---|---|---|---|---|
| **Apache Airflow** | **3.4.0** (released 2026-11-06, official release notes) | A **DAG** of tasks on a time schedule, plus data-aware **Assets** (Lessons 1 and 2) | Python (TaskFlow \`@dag\`/\`@task\`, operators) | Self-hosted, or a managed service (below) |
| **Dagster** | **1.13.x** (docs show "Latest (1.13.31)") | Software-defined **assets**: declare the data object and the code that produces it; schedules, sensors, partitions and checks hang off the asset graph | Python (\`@dg.asset\`) | Open source self-hosted, or the hosted Dagster+ |
| **Prefect** | **3.9.x** (3.9.6 published 2026-11-30 on PyPI) | **Flows and tasks are ordinary Python functions** with decorators; "run anywhere you can run Python" (Prefect docs) | Python only, no DSL | Self-hosted server, or Prefect Cloud |
| **Kestra** | **2.1.0** (GitHub release 2026-12-01; Apache-2.0 open source) | A **declarative YAML flow** of plugin tasks, scheduled or event-driven, with "2,900+ plugins" (Kestra docs) | YAML, with scripts embedded in tasks | Open source self-hosted; Enterprise and Cloud editions exist |

### How they differ in practice

- **Airflow** is the default. It is *task-first with assets added*: the unit you reason about is still the task in a DAG, and Airflow 3 made assets, event-driven scheduling and first-class backfills part of the core. Strengths: the largest catalogue of provider operators and hooks, a managed offering on every large cloud, and the biggest pool of people who already know it. Costs: the heaviest operating footprint of the four, and DAG-file conventions (no top-level work, no \`datetime.now()\`, Lesson 1) that newcomers trip over.
- **Dagster** is *asset-first by design*. Its docs describe it as "a data orchestrator built for data engineers, with integrated lineage, observability, a declarative programming model, and best-in-class testability", and its navigation puts **assets, asset checks, partitions and backfills** at the centre. It fits teams who think "this table must be fresh" more than "this job must run at 02:00" and want lineage and quality checks attached to the data. Costs: its own vocabulary (assets, resources, I/O managers, code locations), and a smaller hiring pool.
- **Prefect** has the lowest ceremony: decorate existing functions with \`@flow\` and \`@task\`, and ordinary Python control flow (loops, \`if\`, exceptions) is your workflow logic. Good for wrapping existing scripts and for dynamic runs. Costs: you design data-aware dependencies and lineage yourself rather than getting them from the model, and many job ads still say Airflow.
- **Kestra** puts the workflow in YAML, so analysts and platform engineers can review a flow without reading Python, and triggers (schedules, webhooks, events) are first-class. It suits mixed-skill teams and polyglot or infrastructure-style automation. Costs: real logic ends up as scripts inside YAML, the hiring pool is smaller, and some governance features are edition-specific (check the vendor's edition comparison).

> **Same ideas, different spelling.** All four implement what you built in the exercise at the end of Lesson 1 and again below: a dependency graph, a state per task, retries, and "do not run what depends on a failure". Learn the concepts once, and a second orchestrator takes days, not months.
`,
    },
    {
      type: 'text',
      md: md`
## Managed services: someone else runs Airflow (and renames it)

Operating the platform is the main cost of Airflow, so every large cloud sells it as a service. Three real cases, each from the provider's own docs on 2026-12-03:

- **Amazon MWAA** (Managed Workflows for Apache Airflow). Its version table lists **Airflow 3.3.1** (upstream release 12 August 2026, MWAA availability 1 September 2026), 3.2.1 and 2.11.2 (the Airflow 3 versions on Python 3.12). Two lessons: a managed service **lags upstream** (3.4.0 was not yet listed), and AWS states it supports each version for **at least 12 months** and announces end of support **at least 180 days** ahead. Version pinning and upgrade windows become a calendar item for you.
- **Google Cloud: Composer is becoming "Managed Service for Apache Airflow".** The docs carry a banner announcing the rename. Generation 3 environments run **Airflow 2 or Airflow 3**, and the feature table lists capabilities "not yet supported in Airflow 3" at the time of reading, including the **snapshot-based and in-place upgrades from an Airflow 2 environment**. Translation: moving a Composer environment from Airflow 2 to 3 was a side-by-side migration, not a button.
- **Microsoft Azure: three different things with similar names.** (1) **Azure Data Factory / Synapse pipelines** and their Fabric successor, **Fabric Data Factory pipelines**, are *low-code activity orchestrators*; the ADF docs describe "serverless pipelines for data process orchestration, data movement with 100+ managed connectors, and visual transformations with the mapping data flow". You assemble copy, notebook, stored-procedure and dataflow activities on a canvas. (2) **ADF Workflow Orchestration Manager** was managed Airflow inside ADF; Microsoft's notice says that **from 1 January 2026 you can no longer create new instances** and recommends migrating to (3) **Apache Airflow jobs in Microsoft Fabric**, described as "the next generation" of it.

The Azure story is the cleanest warning in the lesson: a managed product can be **renamed, merged or retired** within a few years. The part you own and can carry to the next product is the **DAG code and the task bodies** (a container, a dbt command, a script). Keep the platform-specific surface thin.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p7-m2-l4-q3',
          prompt: 'What is the primary object you declare in Dagster?',
          options: [
            'A cron expression that owns a list of shell commands',
            'An asset: a data object together with the code that produces it',
            'A YAML flow of plugin tasks',
            'A Docker image',
          ],
          answer: 1,
          explanation:
            'Dagster is asset-first: schedules, sensors, partitions and asset checks attach to the asset graph. YAML flows describe Kestra; cron-plus-commands is the rung below an orchestrator.',
          tags: ['dagster', 'orchestration-choice'],
        },
        {
          kind: 'mcq',
          id: 'p7-m2-l4-q4',
          prompt: 'As of 2026-12-03, what does Microsoft say about "Workflow Orchestration Manager" (managed Airflow in Azure Data Factory)?',
          options: [
            'It is the recommended way to run Airflow on Azure',
            'New instances cannot be created after 1 January 2026; migrate to Apache Airflow jobs in Microsoft Fabric',
            'It was merged into Amazon MWAA',
            'It only supports Airflow 1',
          ],
          answer: 1,
          explanation:
            'Microsoft\'s notice on the Workflow Orchestration Manager page announces the end of creation of new instances on 1 January 2026 and points to Apache Airflow jobs in Fabric, described as its next generation.',
          tags: ['managed-airflow', 'orchestration-choice'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## A decision matrix you can defend

A tool choice that lives only in someone's head gets re-litigated every year. Write it down. First **eliminate by constraint**, then **score by fit**.

**Step 1: constraints that decide on their own**

1. **There is already a platform standard** (the company runs MWAA, Composer or Fabric). Use it unless you can name a concrete need it cannot meet. Being different costs more than the feature gap.
2. **The work is mostly managed copy and transform activities** configured on a canvas by people who do not write Python. Azure Data Factory or Fabric pipelines are built for that; do not put a Python orchestrator in their way.
3. **Compliance or hosting rules** forbid a SaaS control plane. Self-hosted open source, or your cloud's managed Airflow, are the candidates.

**Step 2: score what is left** (my judgement for a team of 3 to 10; tune the weights to yours)

| Criterion | cron / systemd | Airflow 3 | Dagster | Prefect | Kestra |
|---|---|---|---|---|---|
| Ops effort to run it | lowest | highest (several services) | medium | low to medium | medium |
| Asset / lineage as a first-class idea | none | present (Assets), task-first | strongest | you build it | you build it |
| Wrapping existing scripts fast | fast | medium | medium | fastest | fast |
| Reviewable by non-Python people | n/a | low | low | low | highest (YAML) |
| Catalogue of ready integrations | none | largest | good | good | large (plugins) |
| Managed option on your cloud | n/a | yes (MWAA, Google, Fabric) | vendor-hosted Dagster+ | vendor-hosted Cloud | vendor-hosted Cloud edition |
| People who already know it | everyone | most | fewer | fewer | fewest |

**Step 3: write a one-page decision record** (an ADR): context, options considered, decision, consequences, and a **revisit date** (12 months is typical). The revisit date is the part people skip, and it is what stops a hasty choice from becoming permanent by neglect.

### What it costs to migrate later

Migration cost depends far more on **how you wrote the tasks** than on the destination. Compare two Airflow DAGs that do the same job:

- *Thick:* the DAG file contains 200 lines of pandas code, passes DataFrames between tasks through XCom and calls Airflow Variables everywhere. Moving it means rewriting the logic.
- *Thin:* each task runs \`docker run orders-loader --date {{ ds }}\` or \`dbt build --select tag:daily\`, and the DAG only declares order, schedule and retries. Moving it means re-declaring a graph.

What carries over: task bodies in containers, SQL, dbt projects, asset names and URIs, table contracts. What does not: operators and hooks from one ecosystem, connections and secrets wiring, schedules and calendars, alert routing, **run history** (plan to keep the old UI read-only for audits), and the team's habits.

**Worked estimate (illustrative assumptions, not a benchmark).** A team has 40 Airflow DAGs. 30 are thin (about 0.5 engineer-day each to re-declare and test), 8 use custom operators or XCom plumbing (about 3 days each), 2 use heavy branching and dynamic mapping (about 8 days each): 15 + 24 + 16 = **55 engineer-days**, plus a **parallel-run period** (say 4 weeks) where both systems run and row counts are compared, plus the cost of two on-call rotations. Even a *version* migration can be this big: Airflow 2 to 3 changed imports to \`airflow.sdk\` and removed \`execution_date\`, and Google's table above shows managed in-place upgrades were not yet available for Airflow 3.

Use a **strangler pattern**: new pipelines go on the new tool, old ones move when they are next touched, outputs are compared during the parallel run, and the old system is switched off only when its last DAG is gone.
`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Keep orchestration thin and portable',
      md: md`
Put business logic in plain functions, containers or dbt models that you can run and test **without** the orchestrator, and let the orchestrator own only four things: order, schedule, retries and alerts. That one habit makes every other decision in this lesson cheaper to reverse.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'truefalse',
          id: 'p7-m2-l4-q5',
          prompt: 'Migrating orchestrators is cheapest when task bodies are thin (a container, a dbt command, a script) and the DAG only declares order, schedule and retries.',
          answer: true,
          explanation:
            'Operators, connections, schedules and alert routing must be redone either way, but thin tasks keep the real logic outside the orchestrator, so only the graph has to be re-declared.',
          tags: ['orchestration-migration'],
        },
        {
          kind: 'fill',
          id: 'p7-m2-l4-q6',
          prompt: 'In Airflow, a task that is not run because an upstream task failed (default trigger rule `all_success`) gets the state `___`.',
          answers: [['upstream_failed']],
          explanation:
            'Airflow marks such tasks `upstream_failed`, and a Dag run fails if any leaf task is `failed` or `upstream_failed`. You implement the same idea in the exercise below.',
          tags: ['airflow-dags', 'orchestration-basics'],
        },
      ],
    },
    {
      type: 'callout',
      tone: 'info',
      title: 'What the job market asks for: measure it, do not trust a lesson',
      md: md`
No official survey was fetched for this lesson, so treat the following as judgement, not statistics. In data-engineer postings, **Airflow** is the orchestrator named most often; "Airflow or similar" is a common phrasing; **Dagster** and **Prefect** appear less often but are rising in start-ups and analytics-engineering teams; the managed services show up by cloud (MWAA in AWS shops, Fabric or Data Factory in Microsoft shops); **Kestra** is rare. Cron-and-scripts still run a surprising share of real pipelines and are rarely advertised.

Do this instead of believing me: open 20 postings in the market you will apply to, tally the orchestrator names, and write the counts in your notes. What employers are really screening for is **transferable skill**: modelling dependencies, idempotent tasks, retries and timeouts, backfills, alerting and SLAs, and testing pipelines. Show it with one deployed Airflow pipeline (the \`airflow-etl\` project) and one small pipeline in a second tool; that pair proves you can move.
`,
    },
    {
      type: 'text',
      md: md`
## Build the core of every orchestrator

Strip away the UI, the metadata database and the plugins, and every tool above does the same four things: **order** the tasks by their dependencies, **run** them, **retry** the ones that fail, and **skip** whatever depends on a failure. Lesson 1's exercise computed parallel waves. This one *runs* the graph.

The contract is deliberately close to Airflow's defaults. The default trigger rule is \`all_success\`, so a task whose upstream did not succeed is not executed and is marked \`upstream_failed\`; an independent branch carries on. Write \`run_pipeline(tasks, deps, retries=None)\` and test your own code the way a scheduler author does: no task may run if the graph is invalid.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p7-ex-mini-scheduler-retries',
        title: 'Mini scheduler: dependency order, retries, upstream_failed',
        difficulty: 'advanced',
        tags: ['orchestration-basics', 'airflow-retries', 'topological-sort', 'python-functions'],
        prompt: md`
Implement \`run_pipeline(tasks, deps, retries=None)\`.

- \`tasks\`: dict \`task_id -> callable\` (no arguments). A task **succeeds** if the call returns, and **fails** if it raises an \`Exception\`.
- \`deps\`: dict \`task_id -> list of upstream task_ids\`. A task missing from \`deps\` has no upstream.
- \`retries\`: optional dict \`task_id -> int\`. A task is attempted at most \`1 + retries.get(task_id, 0)\` times and stops at the first success.

**Validation (before any task is called).** Raise \`ValueError\` containing \`"unknown"\` if \`deps\` has a key that is not in \`tasks\` or lists an upstream that is not in \`tasks\`. Raise \`ValueError\` containing \`"cycle"\` if the graph has a cycle (a self-loop counts). No task may run when validation fails.

**Order.** Repeatedly take the **alphabetically smallest ready task**, where ready means all its upstreams have been processed (whatever their outcome). Record the processing order in \`"order"\`.

**States.** A task with **any** upstream whose state is not \`"success"\` is not called: its state is \`"upstream_failed"\` and its attempts are \`0\`. Every other task is called; it ends as \`"success"\`, or \`"failed"\` once its attempts are used up.

**Return** a dict with:
- \`"order"\`: list of task ids in processing order
- \`"state"\`: \`task_id -> "success" | "failed" | "upstream_failed"\`
- \`"attempts"\`: \`task_id -> number of calls made\`
- \`"events"\`: list of \`(task_id, attempt_number, "ok" | "error")\` in the order calls happened (attempt numbers start at 1)

Example: with \`{"a": boom, "b": ok}\`, \`deps={"b": ["a"]}\`, \`retries={"a": 1}\`, the result has \`state == {"a": "failed", "b": "upstream_failed"}\`, \`attempts == {"a": 2, "b": 0}\` and \`events == [("a", 1, "error"), ("a", 2, "error")]\`.
`,
        starter: md`
def run_pipeline(tasks, deps, retries=None):
    """Run tasks in dependency order with per-task retries; skip downstream of failures."""
    # 1. Validate deps: unknown task / unknown upstream -> ValueError("unknown ...").
    # 2. Build the order WITHOUT calling any task: always take the alphabetically smallest
    #    ready task. If some tasks never become ready, raise ValueError("cycle ...").
    # 3. Walk the order. If any upstream state != "success": state "upstream_failed", attempts 0.
    #    Otherwise call the task up to 1 + retries.get(task, 0) times, recording events.
    return {"order": [], "state": {}, "attempts": {}, "events": []}
`,
        solution: md`
import heapq


def run_pipeline(tasks, deps, retries=None):
    """Run tasks in dependency order with per-task retries; skip downstream of failures."""
    retries = retries or {}

    # 1. validate names
    for task, ups in deps.items():
        if task not in tasks:
            raise ValueError(f"unknown task {task!r} in deps")
        for up in ups:
            if up not in tasks:
                raise ValueError(f"unknown upstream {up!r} for task {task!r}")

    upstream = {t: set(deps.get(t, [])) for t in tasks}
    downstream = {t: [] for t in tasks}
    for task, ups in upstream.items():
        for up in ups:
            downstream[up].append(task)

    # 2. compute the whole order first (pure, calls nothing)
    waiting = {t: len(ups) for t, ups in upstream.items()}
    ready = [t for t, n in waiting.items() if n == 0]
    heapq.heapify(ready)
    order = []
    while ready:
        task = heapq.heappop(ready)
        order.append(task)
        for child in downstream[task]:
            waiting[child] -= 1
            if waiting[child] == 0:
                heapq.heappush(ready, child)
    if len(order) != len(tasks):
        stuck = sorted(set(tasks) - set(order))
        raise ValueError(f"cycle detected among: {stuck}")

    # 3. run
    state, attempts, events = {}, {}, []
    for task in order:
        attempts[task] = 0
        if any(state[up] != "success" for up in upstream[task]):
            state[task] = "upstream_failed"
            continue
        state[task] = "failed"
        for attempt in range(1, retries.get(task, 0) + 2):
            attempts[task] = attempt
            try:
                tasks[task]()
            except Exception:
                events.append((task, attempt, "error"))
            else:
                events.append((task, attempt, "ok"))
                state[task] = "success"
                break
    return {"order": order, "state": state, "attempts": attempts, "events": events}
`,
        tests: [
          {
            name: 'runs the diamond DAG in deterministic dependency order',
            code: md`
_calls = []
def _mk(name):
    def _f():
        _calls.append(name)
    return _f
_names = ["extract_orders", "extract_payments", "build_mart", "quality_gate", "export_finance"]
_tasks = {n: _mk(n) for n in _names}
_deps = {
    "build_mart": ["extract_orders", "extract_payments"],
    "quality_gate": ["build_mart"],
    "export_finance": ["build_mart"],
}
_res = run_pipeline(_tasks, _deps)
_want = ["extract_orders", "extract_payments", "build_mart", "export_finance", "quality_gate"]
assert _res["order"] == _want, f"order {_res['order']}"
assert _calls == _want, f"tasks were called in {_calls}"
assert set(_res["state"].values()) == {"success"}, _res["state"]
assert _res["attempts"] == {n: 1 for n in _names}, _res["attempts"]
assert _res["events"] == [(n, 1, "ok") for n in _want], _res["events"]
`,
          },
          {
            name: 'retries a flaky task until it succeeds',
            code: md`
_n = {"calls": 0}
def _flaky():
    _n["calls"] += 1
    if _n["calls"] < 3:
        raise RuntimeError("transient")
_ran = []
_res = run_pipeline({"extract": _flaky, "load": lambda: _ran.append("load")}, {"load": ["extract"]}, retries={"extract": 2})
assert _res["state"] == {"extract": "success", "load": "success"}, _res["state"]
assert _res["attempts"] == {"extract": 3, "load": 1}, _res["attempts"]
assert _res["events"] == [("extract", 1, "error"), ("extract", 2, "error"), ("extract", 3, "ok"), ("load", 1, "ok")], _res["events"]
assert _ran == ["load"]
`,
          },
          {
            name: 'exhausted retries fail the task and mark downstream upstream_failed without calling it',
            code: md`
def _boom():
    raise ValueError("bad data")
_ran = []
_tasks = {"a_extract": _boom, "b_load": lambda: _ran.append("b"), "c_notify": lambda: _ran.append("c")}
_res = run_pipeline(_tasks, {"b_load": ["a_extract"], "c_notify": ["b_load"]}, retries={"a_extract": 1})
assert _res["state"] == {"a_extract": "failed", "b_load": "upstream_failed", "c_notify": "upstream_failed"}, _res["state"]
assert _res["attempts"] == {"a_extract": 2, "b_load": 0, "c_notify": 0}, _res["attempts"]
assert _res["events"] == [("a_extract", 1, "error"), ("a_extract", 2, "error")], _res["events"]
assert _ran == [], "downstream tasks must not run after an upstream failure"
`,
          },
          {
            name: 'an independent branch keeps running; a task with one failed upstream is skipped',
            code: md`
def _boom():
    raise RuntimeError("source down")
_ran = []
_tasks = {
    "ingest_a": _boom,
    "ingest_b": lambda: _ran.append("ingest_b"),
    "report_b": lambda: _ran.append("report_b"),
    "merge": lambda: _ran.append("merge"),
}
_deps = {"report_b": ["ingest_b"], "merge": ["ingest_a", "ingest_b"]}
_res = run_pipeline(_tasks, _deps)
assert _res["order"] == ["ingest_a", "ingest_b", "merge", "report_b"], _res["order"]
assert _res["state"] == {"ingest_a": "failed", "ingest_b": "success", "report_b": "success", "merge": "upstream_failed"}, _res["state"]
assert _ran == ["ingest_b", "report_b"], _ran
assert _res["attempts"]["ingest_a"] == 1 and _res["attempts"]["merge"] == 0
`,
          },
          {
            name: 'invalid graphs raise ValueError before any task is called',
            code: md`
_calls = []
def _t():
    _calls.append(1)
_cases = [
    ({"ok": _t, "a": _t, "b": _t}, {"a": ["b"], "b": ["a"]}, "cycle"),
    ({"ok": _t, "a": _t}, {"a": ["a"]}, "cycle"),
    ({"a": _t}, {"a": ["ghost"]}, "unknown"),
    ({"a": _t}, {"ghost": ["a"]}, "unknown"),
]
for _tasks, _deps, _word in _cases:
    try:
        run_pipeline(_tasks, _deps)
    except ValueError as exc:
        assert _word in str(exc).lower(), f"message should mention {_word!r}: {exc}"
    else:
        raise AssertionError(f"expected ValueError for {_deps}")
assert _calls == [], "no task may run when the graph is invalid"
`,
          },
        ],
        hints: [
          'Validate names first, then compute the full order with a pure function; only after that call any task. That is why an invalid graph can promise "nothing ran".',
          'Keep a `waiting` count per task and a min-heap (`heapq`) of ready tasks, so `heappop` always returns the alphabetically smallest one. When a task is popped, decrement its children and push those that reach 0.',
          'If `len(order) != len(tasks)` after the loop, the leftover tasks sit on or behind a cycle: raise `ValueError("cycle ...")`. A self-loop never reaches `waiting == 0`, so it is caught the same way.',
          'While running, start each task as `"failed"`, then loop `for attempt in range(1, retries.get(task, 0) + 2)`; call inside `try/except Exception`, record the event, and `break` on the first success. Check upstream states *before* calling.',
        ],
        solutionExplanation: md`
Four ideas, each of which is a real orchestrator feature:

1. **Validate, then execute.** Computing the order is pure, so a bad graph is rejected before any side effect. Airflow does the same when it parses a Dag file: a cycle or unknown dependency is an import error, not a half-run pipeline.
2. **Deterministic order.** Always taking the smallest ready task makes runs reproducible, which makes tests and incident reviews possible. Real schedulers run ready tasks in parallel; the *set* of tasks that may run is the same.
3. **\`upstream_failed\` is a state, not an exception.** Downstream tasks are recorded as skipped for a reason, so the UI can show *why* a table was not built. Independent branches continue, which limits the blast radius of one bad source. In Airflow this is the default trigger rule \`all_success\`; other rules (\`all_done\`, \`one_failed\`) change which states allow a task to run.
4. **Retries belong to the task.** The attempt counter and the event log are the seed of run history. A production scheduler adds a *delay* between attempts (Airflow: \`retry_delay\`, \`retry_exponential_backoff\`, Lesson 3), timeouts, and persistence of state in a database so a crash can resume.

Everything else a platform adds (UI, backfills, calendars, secrets, sensors) sits on top of exactly this loop.
`,
      },
    },
    {
      type: 'text',
      md: md`
## Putting it together

For ShopFlow's three-step nightly orders load (extract, load, dbt build) with one owner, a **systemd timer plus an alert** would be honest and enough. Once the team grows to six people, adds a Finance mart that must wait for Payments, and gets its first "please backfill October" request, Airflow 3 with Assets (Lesson 2) earns its footprint; on AWS you would start with MWAA rather than self-hosting the scheduler. If the team instead lived in dbt and cared most about "is \`fct_orders\` fresh?", Dagster would be a serious candidate. In every case, write the decision record, keep the tasks thin, and set the revisit date.
`,
    },
  ],
  commonMistakes: [
    'Choosing an orchestrator for the brand name before listing the constraints (existing cloud standard, who writes the pipelines, who is on call).',
    'Running a full Airflow stack for one two-step nightly script that a systemd timer and an alert would handle.',
    'Putting business logic inside orchestrator-specific operators and XCom plumbing, which makes every later migration a rewrite.',
    'Assuming a managed service tracks the upstream release: MWAA and Google\'s managed Airflow lag upstream and have their own support calendars.',
    'Treating a vendor product name as permanent: Cloud Composer is being renamed and Azure retired creation of Workflow Orchestration Manager instances after 1 January 2026.',
    'Skipping the decision record and the revisit date, so the choice is either re-argued every quarter or never reviewed.',
  ],
  troubleshooting: [
    {
      problem: 'A cron chain published stale data after step 2 failed.',
      fix: 'Cron does not model dependencies. Short term: chain with `&&` or `set -e` in one script and alert on non-zero exit. Long term: move to an orchestrator where downstream tasks become `upstream_failed` instead of running.',
    },
    {
      problem: 'The systemd timer did not fire after the server was down overnight.',
      fix: 'Add `Persistent=true` to the `[Timer]` section so a missed `OnCalendar=` run is triggered when the timer is activated again, then `systemctl daemon-reload` and check `systemctl list-timers`.',
    },
    {
      problem: 'The managed Airflow version you need is not offered yet.',
      fix: 'Check the provider\'s version table (managed services trail upstream by weeks to months), pin your DAGs to the version that is available, and plan upgrades against the provider\'s end-of-support dates.',
    },
  ],
  references: [
    { title: 'Apache Airflow: Release Notes', url: 'https://airflow.apache.org/docs/apache-airflow/stable/release_notes.html', publisher: 'Apache Software Foundation' },
    { title: 'Dagster documentation', url: 'https://docs.dagster.io/', publisher: 'Dagster Labs' },
    { title: 'Prefect documentation: Get started', url: 'https://docs.prefect.io/v3/get-started', publisher: 'Prefect Technologies' },
    { title: 'Kestra documentation', url: 'https://kestra.io/docs', publisher: 'Kestra Technologies' },
    { title: 'Amazon MWAA: Apache Airflow versions', url: 'https://docs.aws.amazon.com/mwaa/latest/userguide/airflow-versions.html', publisher: 'Amazon Web Services' },
    { title: 'Managed Airflow (Cloud Composer): versioning overview', url: 'https://cloud.google.com/composer/docs/composer-versioning-overview', publisher: 'Google Cloud' },
    { title: 'Workflow Orchestration Manager in Azure Data Factory', url: 'https://learn.microsoft.com/en-us/azure/data-factory/concepts-workflow-orchestration-manager', publisher: 'Microsoft' },
    { title: 'What is an Apache Airflow job? (Microsoft Fabric)', url: 'https://learn.microsoft.com/en-us/fabric/data-factory/apache-airflow-jobs-concepts', publisher: 'Microsoft' },
    { title: 'Data Factory in Microsoft Fabric: overview', url: 'https://learn.microsoft.com/en-us/fabric/data-factory/data-factory-overview', publisher: 'Microsoft' },
    { title: 'systemd.timer: timer unit configuration', url: 'https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html', publisher: 'systemd project' },
    { title: 'crontab(5): tables for driving cron', url: 'https://man7.org/linux/man-pages/man5/crontab.5.html', publisher: 'Linux man-pages project' },
  ],
};

/** Module-quiz additions for the new lesson and the Airflow 3 schedule-default correction. */
export const orchestratorModuleQuiz: Question[] = [
  {
    kind: 'mcq',
    id: 'p7-m2-quiz-q12',
    prompt: 'A single owner runs one idempotent two-step load every night on one Linux VM and wants missed runs (VM was off) caught up. What is the most proportionate setup?',
    options: [
      'A self-hosted Airflow 3 cluster with Celery workers',
      'A systemd timer with `Persistent=true`, a script that fails fast, and an alert on failure',
      'Dagster+ with a dozen assets',
      'A manual run each morning',
    ],
    answer: 1,
    explanation:
      'The problem is small and well understood: a timer with catch-up, a fail-fast script and an alert cover it with no platform to operate. Move up the ladder when you need failure-aware dependencies, partial re-runs, backfills or several owners.',
    tags: ['orchestration-choice', 'systemd-timers'],
  },
  {
    kind: 'mcq',
    id: 'p7-m2-quiz-q13',
    prompt: 'In Airflow 3, a DAG has `schedule="@daily"` and a default configuration. Which timetable is used and what is the `logical_date` of the run created at 2026-12-01 00:00 UTC?',
    options: [
      '`CronDataIntervalTimetable`; `logical_date` is 2026-11-30 00:00 UTC',
      '`CronTriggerTimetable`; `logical_date` is 2026-12-01 00:00 UTC (the trigger time, zero-width interval)',
      '`CronTriggerTimetable`; `logical_date` is 2026-11-30 00:00 UTC',
      'An asset timetable; there is no logical date',
    ],
    answer: 1,
    explanation:
      'Airflow 3 defaults `[scheduler] create_cron_data_intervals` to False, so a bare cron string or preset uses CronTriggerTimetable: the logical date is the trigger time and the data interval has zero width. Use `CronDataIntervalTimetable` (or set the option to True) to get contiguous intervals with the start as logical date.',
    tags: ['airflow-scheduling', 'airflow-timetables'],
  },
];
