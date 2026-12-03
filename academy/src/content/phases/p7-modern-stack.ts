import type { Phase, Question, Exercise } from '../types';
import { md } from './p7/md';
import { m1Containers } from './p7/m1-containers';
import { m2Airflow } from './p7/m2-airflow';
import { m3Dbt } from './p7/m3-dbt';
import { m4Quality } from './p7/m4-quality-observability';
import { m5CicdIac } from './p7/m5-cicd-iac';
import { augmentAirflow, augmentDbt, augmentQuality, augmentCicd } from './p7/augment';

const examQuestions: Question[] = [
  {
    kind: 'mcq',
    id: 'p7-exam-q1',
    prompt: 'What is the relationship between a Docker image and a container?',
    options: [
      'They are the same thing',
      'An image is a read-only template; a container is a running (or stopped) instance of it with a writable layer',
      'A container is a template; an image is a running instance',
      'Images only exist on Linux',
    ],
    answer: 1,
    explanation: 'Images are immutable layered templates; containers are instances created from them. Many containers can share one image.',
    tags: ['docker-basics'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q2',
    prompt: 'Which Dockerfile practice most reduces final image size and attack surface for a Python data job?',
    options: [
      'Installing build tools in the final image',
      'A multi-stage build on a slim base, running as a non-root user',
      'Using \`latest\` tags',
      'Copying the whole project, including \`.git\` and \`.env\`',
    ],
    answer: 1,
    explanation: 'Multi-stage builds leave compilers and caches behind; slim bases and non-root users reduce risk. \`latest\` and copying secrets do the opposite.',
    tags: ['docker-dockerfile'],
  },
  {
    kind: 'truefalse',
    id: 'p7-exam-q3',
    prompt: 'Data written inside a container\'s writable layer survives \`docker rm\` without a volume.',
    answer: false,
    explanation: 'The writable layer is deleted with the container. Use a named volume or bind mount for a database\'s data directory.',
    tags: ['docker-volumes'],
  },
  {
    kind: 'fill',
    id: 'p7-exam-q4',
    prompt: 'In Docker Compose, services on the same default network reach each other by their ___ name.',
    answers: [['service']],
    explanation: 'Compose runs an internal DNS: the Postgres service named \`postgres\` is reachable as host \`postgres\`, not \`localhost\`.',
    tags: ['docker-compose'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q5',
    prompt: 'Why is an orchestrator such as Airflow preferred over a cron entry for multi-step pipelines?',
    options: [
      'Cron cannot run Python',
      'Orchestrators provide dependencies, retries, backfills, history, alerting and visibility',
      'Cron is paid software',
      'Airflow processes data faster than cron',
    ],
    answer: 1,
    explanation: 'Cron only starts commands on a clock. Orchestrators model dependencies and failures. Airflow schedules; it does not make processing faster.',
    tags: ['airflow-basics'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q6',
    prompt: 'A task inserts yesterday\'s orders with plain \`INSERT\`. After a retry the table has duplicates. What property was missing?',
    options: ['Atomicity of the network', 'Idempotency', 'Parallelism', 'Caching'],
    answer: 1,
    explanation: 'An idempotent task produces the same end state however many times it runs, for example by deleting/overwriting the partition or using an upsert.',
    tags: ['airflow-idempotency'],
  },
  {
    kind: 'truefalse',
    id: 'p7-exam-q7',
    prompt: 'XComs are designed for passing small metadata between tasks, not large datasets.',
    answer: true,
    explanation: 'XComs are stored in the metadata database. Pass references (paths, IDs) and keep the data in storage.',
    tags: ['airflow-xcom'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q8',
    prompt: 'What does asset (data-aware) scheduling in Airflow 3 let a DAG do?',
    options: [
      'Run only at a fixed cron time',
      'Run when upstream assets have been updated by producer tasks',
      'Skip retries',
      'Run without a metadata database',
    ],
    answer: 1,
    explanation: 'Consumer DAGs can be triggered by asset events from producers, rather than guessing a time.',
    tags: ['airflow-assets'],
  },
  {
    kind: 'fill',
    id: 'p7-exam-q9',
    prompt: 'Reprocessing historical dates for a DAG is called a ___.',
    answers: [['backfill']],
    explanation: 'A backfill runs the DAG for past data intervals, which is only safe if tasks are idempotent.',
    tags: ['airflow-backfill'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q10',
    prompt: 'In dbt, what does \`{{ ref(\'stg_orders\') }}\` accomplish?',
    options: [
      'It reads a raw source table',
      'It resolves the model name to the right relation and records a dependency in the DAG',
      'It runs a Python function',
      'It creates an index',
    ],
    answer: 1,
    explanation: '\`ref()\` makes dbt build models in dependency order and resolves schema/name per environment. \`source()\` is used for raw tables.',
    tags: ['dbt-ref-source'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q11',
    prompt: 'Which materialization only processes new or changed rows after the first run?',
    options: ['view', 'table', 'incremental', 'ephemeral'],
    answer: 2,
    explanation: 'Incremental models append/merge only new rows (with a unique_key and an is_incremental() filter). Tables are rebuilt fully; views are queries; ephemeral models are inlined CTEs.',
    tags: ['dbt-materializations'],
  },
  {
    kind: 'truefalse',
    id: 'p7-exam-q12',
    prompt: 'A dbt snapshot implements slowly changing dimension Type 2 by keeping history rows with validity ranges.',
    answer: true,
    explanation: 'Snapshots add dbt_valid_from/dbt_valid_to so each version of a row is preserved.',
    tags: ['dbt-snapshots', 'scd2'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q13',
    prompt: 'Which dbt test is a singular test?',
    options: [
      '\`unique\` on a column in YAML',
      'A SQL file in \`tests/\` returning the rows that violate a rule',
      '\`accepted_values\`',
      '\`relationships\`',
    ],
    answer: 1,
    explanation: 'Singular tests are custom SQL queries; the test fails if the query returns any rows. The others are generic tests declared in YAML.',
    tags: ['dbt-tests'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q14',
    prompt: 'Which is a data-quality **timeliness** check?',
    options: [
      '\`count(DISTINCT id) = count(*)\`',
      '\`now() - max(loaded_at) < interval \'6 hours\'\`',
      '\`amount BETWEEN 0 AND 10000\`',
      '\`status IN (\'paid\',\'refunded\')\`',
    ],
    answer: 1,
    explanation: 'Timeliness compares the age of the newest data with an SLA. The others check uniqueness and validity.',
    tags: ['data-quality-dimensions'],
  },
  {
    kind: 'truefalse',
    id: 'p7-exam-q15',
    prompt: 'Removing a field from a published data contract is a breaking change.',
    answer: true,
    explanation: 'Consumers may select the field; removing it breaks their queries. Version the contract and migrate.',
    tags: ['data-contracts'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q16',
    prompt: 'What is the main advantage of JSON-structured logs?',
    options: [
      'They are smaller than text logs',
      'Fields can be filtered, grouped and charted by log tools',
      'They are encrypted',
      'They remove the need for log levels',
    ],
    answer: 1,
    explanation: 'Machine-readable fields make it easy to find all lines of one run or chart rows loaded. They are not smaller or encrypted by default.',
    tags: ['structured-logging'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q17',
    prompt: 'Which is the best way to give a CI job a database password?',
    options: [
      'Commit it in \`.env\`',
      'Store it as an encrypted repository secret and inject it as an environment variable',
      'Paste it into the workflow file',
      'Print it in the logs to check it',
    ],
    answer: 1,
    explanation: 'Encrypted secrets are masked in logs and not stored in git. The other options leak the credential.',
    tags: ['github-actions', 'git-secrets'],
  },
  {
    kind: 'fill',
    id: 'p7-exam-q18',
    prompt: 'The Terraform command that shows what would change without changing anything is \`terraform ___\`.',
    answers: [['plan']],
    explanation: '\`terraform plan\` previews the diff between configuration and state; \`apply\` performs it.',
    tags: ['terraform-plan'],
  },
  {
    kind: 'truefalse',
    id: 'p7-exam-q19',
    prompt: 'Terraform state should be committed to git so that every teammate has the same copy.',
    answer: false,
    explanation: 'Use a remote backend with locking. State can hold secrets and cannot be safely merged.',
    tags: ['terraform-state'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q20',
    prompt: 'A reviewer approved a `terraform plan` in a pull request. How do you make sure the later `apply` does exactly what was reviewed?',
    options: [
      'Run `terraform apply -auto-approve`; the plan will be the same',
      'Save the plan with `terraform plan -out=tfplan` and later run `terraform apply tfplan`',
      'Run `terraform refresh` first',
      'Commit `terraform.tfstate` next to the code',
    ],
    answer: 1,
    explanation: 'A saved plan file is applied as is. A plain `apply` makes a new plan against whatever the cloud looks like at that moment. Refresh does not freeze a plan, and state must never be committed to git.',
    tags: ['terraform-plan', 'terraform-state'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q21',
    prompt: 'Which situation most clearly justifies an orchestrator over a cron entry or a systemd timer?',
    options: [
      'One idempotent script runs nightly on one VM and a failure emails its owner',
      'Step 3 must not run when step 2 fails, and you must re-run from step 2 for one past date',
      'The job must survive a reboot of the machine',
      'You want the log lines to be coloured',
    ],
    answer: 1,
    explanation: 'Failure-aware dependencies and partial per-date re-runs are what cron lacks. A single script needs no platform, and surviving a reboot is what a systemd timer with `Persistent=true` handles.',
    tags: ['orchestration-choice', 'cron-vs-orchestrator'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q22',
    prompt: 'In a pipeline using the default `all_success` rule, `extract_a` fails after its last retry. `merge` depends on `extract_a` and `extract_b`, and `report_b` depends only on `extract_b`. What happens?',
    options: [
      '`merge` runs with partial data and `report_b` is skipped',
      '`merge` is marked `upstream_failed` and never runs, while `report_b` still runs',
      'Every remaining task is cancelled',
      'Both `merge` and `report_b` are marked `upstream_failed`',
    ],
    answer: 1,
    explanation: 'A task runs only if all its upstream tasks succeeded; otherwise it is `upstream_failed`. Independent branches are unaffected, which limits the blast radius of one bad source.',
    tags: ['airflow-dags', 'orchestration-basics'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q23',
    prompt: 'Which OpenLineage run states are terminal (they end the run)? Select all that apply.',
    options: ['`START`', '`COMPLETE`', '`ABORT`', '`FAIL`', '`RUNNING`'],
    answer: [1, 2, 3],
    explanation: 'The run cycle defines START, RUNNING, COMPLETE, ABORT, FAIL and OTHER. COMPLETE, ABORT and FAIL are terminal; START and RUNNING describe a run in progress.',
    tags: ['openlineage', 'data-lineage'],
  },
  {
    kind: 'mcq',
    id: 'p7-exam-q24',
    prompt: 'dbt reports a table as `shopflow.staging.orders` and a Python loader reports the same table as `staging.orders`. What is the consequence for the lineage graph?',
    options: [
      'Backends merge the two names automatically',
      'The graph shows two unrelated datasets, so edges are missing and blast-radius results are incomplete',
      'The OpenLineage client rejects the second event',
      'Nothing; names are only labels',
    ],
    answer: 1,
    explanation: 'A dataset is identified by namespace plus name. Different spellings are different datasets unless an alias (the Symlinks facet) says otherwise, so the graph is silently incomplete.',
    tags: ['openlineage', 'data-lineage'],
  },
];

const examExercises: Exercise[] = [
  {
    kind: 'python',
    id: 'p7-exam-ex-backoff',
    title: 'Exponential backoff schedule',
    difficulty: 'intermediate',
    tags: ['airflow-retries', 'python-functions'],
    prompt: md`
Write \`backoff_delays(retries, base, factor, cap)\` returning the list of wait times (seconds) before each retry attempt: attempt \`n\` (starting at 0) waits \`base * factor ** n\` seconds but never more than \`cap\`. \`retries\` is the number of retries. Raise \`ValueError\` if \`retries < 0\`, \`base <= 0\`, \`factor < 1\` or \`cap < base\`.

Example: \`backoff_delays(5, 2, 2, 20)\` → \`[2, 4, 8, 16, 20]\`.
`,
    starter: md`
def backoff_delays(retries, base, factor, cap):
    # TODO
    return []
`,
    solution: md`
def backoff_delays(retries, base, factor, cap):
    if retries < 0 or base <= 0 or factor < 1 or cap < base:
        raise ValueError("invalid backoff parameters")
    return [min(base * factor ** n, cap) for n in range(retries)]
`,
    tests: [
      {
        name: 'basic schedule is capped',
        code: md`
assert backoff_delays(5, 2, 2, 20) == [2, 4, 8, 16, 20], backoff_delays(5, 2, 2, 20)
assert backoff_delays(0, 1, 2, 10) == [], "zero retries means no waits"
assert backoff_delays(3, 1, 1, 5) == [1, 1, 1], "factor 1 means constant delay"
`,
      },
      {
        name: 'invalid parameters raise ValueError',
        code: md`
for args in [(-1, 1, 2, 10), (1, 0, 2, 10), (1, 1, 0.5, 10), (1, 5, 2, 4)]:
    try:
        backoff_delays(*args)
    except ValueError:
        continue
    raise AssertionError(f"{args} should raise ValueError")
`,
      },
    ],
    hints: [
      'A list comprehension over \`range(retries)\` is enough.',
      'Cap each delay with \`min(value, cap)\`.',
      'Validate the parameters first and raise \`ValueError\`.',
    ],
    solutionExplanation: md`
Exponential backoff gives a struggling service room to recover instead of hammering it; the cap keeps waits from growing without bound. Airflow exposes the same idea as \`retry_exponential_backoff\` and \`max_retry_delay\`. Production code often adds random **jitter** so many failing tasks do not retry at the same instant.
`,
  },
  {
    kind: 'sql',
    id: 'p7-exam-ex-dedup',
    title: 'Staging model: latest row per key',
    difficulty: 'intermediate',
    datasets: [],
    tags: ['dbt-staging', 'sql-window-functions'],
    setup: md`
CREATE TABLE raw_customers (customer_id int, email text, updated_at timestamp);
INSERT INTO raw_customers VALUES
 (1,'a@old.example','2026-01-01 10:00'),
 (1,'a@new.example','2026-02-01 10:00'),
 (2,'b@shop.example','2026-01-15 09:00'),
 (3,'c@old.example','2026-01-10 09:00'),
 (3,'c@new.example','2026-03-10 09:00'),
 (3,'c@mid.example','2026-02-10 09:00');
`,
    prompt: md`
Raw data contains several versions of each customer. Write the SQL a dbt staging model \`stg_customers\` would compile to: return **one row per customer** (the most recent by \`updated_at\`) with columns \`customer_id\` and \`email\`, ordered by \`customer_id\`.
`,
    starter: md`
SELECT customer_id, email FROM raw_customers ORDER BY customer_id;
`,
    solution: md`
WITH ranked AS (
  SELECT customer_id, email,
         row_number() OVER (PARTITION BY customer_id ORDER BY updated_at DESC) AS rn
  FROM raw_customers
)
SELECT customer_id, email FROM ranked WHERE rn = 1 ORDER BY customer_id;
`,
    checks: [
      {
        type: 'resultMatches',
        name: 'Latest email per customer',
        ordered: true,
        expected: md`SELECT * FROM (VALUES (1,'a@new.example'),(2,'b@shop.example'),(3,'c@new.example')) AS t(customer_id, email)`,
      },
    ],
    hints: [
      'You need to rank rows inside each customer by recency.',
      '\`row_number() OVER (PARTITION BY customer_id ORDER BY updated_at DESC)\` gives 1 to the newest.',
      'Wrap the ranking in a CTE and keep \`rn = 1\`.',
    ],
    solutionExplanation: md`
"Latest row per key" is the most common staging pattern when raw data is an append-only change log. In PostgreSQL you could also use \`SELECT DISTINCT ON (customer_id) ... ORDER BY customer_id, updated_at DESC\`. dbt would add \`unique\` and \`not_null\` tests on \`customer_id\` to prove the model really is one row per customer.
`,
  },
];

const phase: Phase = {
  id: 'p7-modern-stack',
  number: 7,
  title: 'The Modern Data Engineering Stack',
  tagline: 'Containers, orchestration, dbt, data quality and CI/CD: how real pipelines run.',
  description: md`
Phases 1–6 taught you the building blocks: Linux, Python, SQL, modelling, big-data engines and the cloud. Phase 7 puts them together the way a working data team does.

You will **package** pipelines in containers, **orchestrate** them with Apache Airflow 3, **transform** data with dbt, **protect** it with quality checks, contracts, structured logging and monitors, and **ship** it through CI/CD with Infrastructure as Code. Everything is designed to run on an 8 GB laptop with free tools (Docker/Colima, DuckDB or PostgreSQL, LocalStack, RustFS), and many exercises run directly in your browser so the key logic (schedulers, retries, ref() compilers, quality gates, plan simulators) is something you build and understand, not just configure.

By the end you can read and write the files that run a modern pipeline: \`Dockerfile\`, \`compose.yaml\`, a DAG, a dbt project, a GitHub Actions workflow and a Terraform module.
`,
  objectives: [
    'Containerise a Python data job and run a Postgres + pipeline stack with Docker Compose within an 8 GB memory budget.',
    'Design idempotent, retry-safe Airflow DAGs with asset-based scheduling and backfills.',
    'Build layered dbt projects with tests, incremental models and snapshots.',
    'Implement data-quality gates, contracts, structured logging and monitors.',
    'Create CI pipelines with GitHub Actions and manage infrastructure with Terraform against LocalStack.',
  ],
  prerequisites: ['p1-foundations', 'p2-python', 'p3-sql-databases', 'p4-de-fundamentals'],
  estimatedHours: 48,
  modules: [m1Containers, augmentAirflow(m2Airflow), augmentDbt(m3Dbt), augmentQuality(m4Quality), augmentCicd(m5CicdIac)],
  exam: { minutes: 60, passPercent: 70, questions: examQuestions, exercises: examExercises },
  requiredProjects: ['airflow-etl', 'dockerized-processing', 'data-quality-pipeline'],
};

export default phase;
