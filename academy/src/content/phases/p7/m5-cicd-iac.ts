import type { Module } from '../../types';
import { md } from './md';

/* ------------------------------------------------------------------ */
/* Module 5 — CI/CD & Infrastructure as Code                           */
/* ------------------------------------------------------------------ */

export const m5CicdIac: Module = {
  id: 'p7-m5-cicd-iac',
  title: 'CI/CD and Infrastructure as Code',
  summary:
    'Ship data pipelines like software: git workflows, GitHub Actions for lint/test/dbt build, separate environments, and Terraform with LocalStack for zero-cost practice.',
  objectives: [
    'Describe a git workflow suited to data projects and keep secrets and data out of the repository.',
    'Read and validate a GitHub Actions workflow that lints, tests and builds a data project.',
    'Separate dev / staging / prod environments with configuration rather than code changes.',
    'Explain Terraform providers, resources, state, plan/apply, variables, modules and remote state, and practise against LocalStack.',
  ],
  lessons: [
    /* ================================================================ */
    /* L1 — Git workflow, GitHub Actions, environments                  */
    /* ================================================================ */
    {
      id: 'p7-m5-l1-git-actions-environments',
      title: 'Git Workflows and CI with GitHub Actions',
      summary: 'Make every change reviewed, tested and reproducible before it touches production data.',
      minutes: 60,
      tier: 'browser',
      objectives: [
        'Explain why CI exists and what a data-pipeline CI should check.',
        'Use trunk-based development with short-lived branches and pull requests.',
        'Write and validate a GitHub Actions workflow.',
        'Keep secrets and data files out of git using .gitignore, .env.example and repository secrets.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why CI/CD: "it worked on my laptop" at 2 a.m.

ShopFlow's analyst edits a dbt model, runs it against her dev schema and pushes straight to \`main\`. The nightly job picks it up, a column is renamed, and four dashboards break before anyone has coffee. **Continuous Integration (CI)** is the habit and the machine that prevents this: every proposed change is automatically built and tested in a clean environment *before* it is merged. **Continuous Delivery/Deployment (CD)** then ships the merged change to production the same repeatable way.

For data projects CI answers four questions on every pull request (PR):

1. **Is the code well-formed?** — lint and format (\`ruff\`, \`sqlfluff\`).
2. **Do the unit tests pass?** — \`pytest\` on the Python transformations (Pyodide-style pure functions are easy to test).
3. **Does the SQL still build?** — \`dbt build\` against a throw-away database with a small seed of data.
4. **Does the DAG load?** — import every Airflow DAG file and fail on import errors or cycles.

\`\`\`mermaid
flowchart LR
  D[Developer branch] -->|git push| PR[Pull request]
  PR --> CI{CI on GitHub Actions}
  CI -->|lint| L[ruff + sqlfluff]
  CI -->|test| T[pytest]
  CI -->|build| B[dbt build on Postgres service]
  CI -->|dag check| G[Airflow DAG import]
  L & T & B & G --> OK{All green?}
  OK -- yes --> R[Review + merge to main]
  R --> CD[CD: deploy to staging then prod]
  OK -- no --> D
\`\`\`

## A git workflow that fits data teams

- **Trunk-based development:** \`main\` is always deployable. Work happens on **short-lived branches** (\`feature/add-refund-model\`) merged within a day or two via PR. Long-lived branches turn into painful merges, especially for SQL models that everyone touches.
- **Small PRs:** a model + its tests + its docs. Reviewers can actually read 150 lines.
- **Branch protection:** require CI to pass and one approval before merging to \`main\`.
- **Conventional commit messages** (\`feat:\`, \`fix:\`, \`docs:\`) help changelogs.

### What must never be committed

- Secrets: passwords, API keys, cloud credentials. Put names in \`.env.example\`, real values in a secret manager or CI secrets, and \`.env\` in \`.gitignore\`.
- Large data files and databases (\`*.parquet\`, \`*.duckdb\`, \`data/\`). Git is for code; data lives in storage. Use a small \`seeds/\` CSV for tests only.
- Generated artifacts: \`target/\`, \`dbt_packages/\`, \`__pycache__/\`, \`.venv/\`.

If a secret does get committed, **rotate it** (revoke and issue a new one). Rewriting git history does not help once it was pushed anywhere.

## GitHub Actions in five minutes

A **workflow** is a YAML file under \`.github/workflows/\`. It has **triggers** (\`on\`), one or more **jobs** (each on a fresh virtual machine called a **runner**), and each job has ordered **steps** that either \`run\` a shell command or \`uses\` a reusable **action**.

\`\`\`yaml
name: ci
on:
  pull_request:
  push:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    services:
      postgres:
        image: postgres:17-alpine
        env:
          POSTGRES_PASSWORD: postgres
        ports: ["5432:5432"]
        options: >-
          --health-cmd "pg_isready -U postgres"
          --health-interval 5s --health-retries 10
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-python@v7
        with:
          python-version: "3.12"
          cache: pip
      - run: pip install -r requirements.txt
      - run: ruff check .
      - run: pytest -q
      - run: dbt build --target ci
        env:
          DBT_PG_PASSWORD: \${{ secrets.CI_PG_PASSWORD }}
\`\`\`

Things to notice:

- **\`services\`** starts a real Postgres container next to the job; your tests hit a real database, not a mock.
- **\`secrets.*\`** are encrypted repository variables, injected as environment variables and masked in logs. Fork PRs do not receive them.
- **Pin versions** (\`actions/checkout@v7\`, \`postgres:17-alpine\`) so a surprise upstream change cannot break your pipeline.
- **\`timeout-minutes\`** stops a hung job from burning your free minutes.
- Jobs run in parallel unless one declares \`needs: [other_job]\`.
- Free GitHub accounts include a monthly quota of Actions minutes for private repositories and unlimited for public ones, so CI practice costs nothing.

## Environments: dev, staging, prod

The code should be **identical** in every environment; only the **configuration** differs (database host, schema, credentials, bucket). dbt does this with *targets* in \`profiles.yml\`, Airflow with Connections/Variables, containers with environment variables. Deploy flow: PR runs in an ephemeral \`ci\` target → merge deploys to \`staging\` → a manual approval (GitHub *environment protection rule*) promotes to \`prod\`.
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m5-l1-q1',
              prompt: 'Why does a GitHub Actions job use a \`services: postgres\` container for dbt/pytest?',
              options: [
                'It is required by GitHub for every workflow',
                'Tests run against a real PostgreSQL, catching dialect issues that mocks hide',
                'It stores workflow secrets',
                'It speeds up checkout',
              ],
              answer: 1,
              explanation: 'A service container gives the job a real, disposable database. It is optional and has nothing to do with secrets or checkout speed.',
              tags: ['github-actions', 'ci-cd'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m5-l1-q2',
              prompt: 'After accidentally pushing a database password to GitHub, deleting the file in a new commit is enough to make it safe.',
              answer: false,
              explanation: 'The secret remains in git history and may be cached or cloned. Revoke and rotate it immediately.',
              tags: ['git-secrets', 'security'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-workflow-validator',
            title: 'Validate a GitHub Actions workflow',
            difficulty: 'intermediate',
            tags: ['github-actions', 'ci-cd', 'python-json'],
            files: {
              'good_workflow.json': JSON.stringify(
                {
                  name: 'ci',
                  on: { pull_request: {}, push: { branches: ['main'] } },
                  jobs: {
                    lint: {
                      'runs-on': 'ubuntu-latest',
                      'timeout-minutes': 10,
                      steps: [{ uses: 'actions/checkout@v7' }, { run: 'ruff check .' }],
                    },
                    test: {
                      'runs-on': 'ubuntu-latest',
                      needs: ['lint'],
                      steps: [{ uses: 'actions/checkout@v7' }, { run: 'pytest -q' }],
                    },
                  },
                },
                null,
                2,
              ),
            },
            prompt: md`
GitHub workflows are YAML, and YAML is a superset of JSON, so we can practise on the parsed structure. Write \`validate_workflow(wf)\` taking the workflow as a dict (see \`good_workflow.json\`; load it with \`json\`) and returning a **sorted list of problem strings** (empty list = valid):

- \`"missing: name"\` / \`"missing: on"\` / \`"missing: jobs"\` for absent top-level keys. If \`jobs\` is missing or empty, stop checking jobs.
- For each job id \`J\` (in sorted order of id):
  - \`"J: missing runs-on"\` if no \`runs-on\`
  - \`"J: no steps"\` if \`steps\` is missing or empty
  - \`"J: step N has neither run nor uses"\` (N = 1-based) for a step that has neither key
  - \`"J: unpinned action X"\` for a step whose \`uses\` has no \`@\` or ends with \`@main\` or \`@master\` (X is the full \`uses\` value)
  - \`"J: needs unknown job K"\` for each entry \`K\` of \`needs\` that is not a job id
- If the \`needs\` graph among jobs contains a cycle, add \`"cycle in needs"\` (once). A job needing itself is a cycle.

Return \`sorted(problems)\`.
`,
            starter: md`
import json


def validate_workflow(wf):
    problems = []
    # TODO: top-level keys, per-job checks, cycle detection in "needs"
    return sorted(problems)


with open("good_workflow.json") as f:
    print(validate_workflow(json.load(f)))
`,
            solution: md`
import json


def validate_workflow(wf):
    problems = []
    for key in ("name", "on", "jobs"):
        if key not in wf:
            problems.append(f"missing: {key}")
    jobs = wf.get("jobs") or {}
    if not jobs:
        return sorted(problems)
    graph = {}
    for jid in sorted(jobs):
        job = jobs[jid]
        if "runs-on" not in job:
            problems.append(f"{jid}: missing runs-on")
        steps = job.get("steps") or []
        if not steps:
            problems.append(f"{jid}: no steps")
        for n, step in enumerate(steps, 1):
            if "run" not in step and "uses" not in step:
                problems.append(f"{jid}: step {n} has neither run nor uses")
            uses = step.get("uses")
            if uses is not None and ("@" not in uses or uses.endswith("@main") or uses.endswith("@master")):
                problems.append(f"{jid}: unpinned action {uses}")
        needs = job.get("needs", [])
        if isinstance(needs, str):
            needs = [needs]
        graph[jid] = [k for k in needs if k in jobs]
        for k in needs:
            if k not in jobs:
                problems.append(f"{jid}: needs unknown job {k}")
    # cycle detection with DFS colours
    state = {}

    def visit(node):
        state[node] = 1
        for nxt in graph[node]:
            if state.get(nxt) == 1:
                return True
            if nxt not in state and visit(nxt):
                return True
        state[node] = 2
        return False

    if any(n not in state and visit(n) for n in graph):
        problems.append("cycle in needs")
    return sorted(problems)
`,
            tests: [
              {
                name: 'valid workflow has no problems',
                code: md`
import json
wf = json.load(open("good_workflow.json"))
assert validate_workflow(wf) == [], validate_workflow(wf)
`,
              },
              {
                name: 'top-level and job-level problems are reported',
                code: md`
wf = {
    "on": "push",
    "jobs": {
        "build": {"steps": [{"name": "nothing"}, {"uses": "actions/checkout"}, {"uses": "foo/bar@main"}, {"run": "x"}]},
        "empty": {"runs-on": "ubuntu-latest"},
    },
}
got = validate_workflow(wf)
want = sorted([
    "missing: name",
    "build: missing runs-on",
    "build: step 1 has neither run nor uses",
    "build: unpinned action actions/checkout",
    "build: unpinned action foo/bar@main",
    "empty: no steps",
])
assert got == want, f"got {got}\nwant {want}"
`,
              },
              {
                name: 'unknown needs and missing jobs',
                code: md`
assert validate_workflow({"name": "x", "on": "push"}) == ["missing: jobs"]
wf = {"name": "x", "on": "push", "jobs": {"a": {"runs-on": "u", "needs": "ghost", "steps": [{"run": "x"}]}}}
assert validate_workflow(wf) == ["a: needs unknown job ghost"], validate_workflow(wf)
`,
              },
              {
                name: 'cycles in needs are detected once',
                code: md`
def job(*needs):
    return {"runs-on": "u", "needs": list(needs), "steps": [{"run": "x"}]}
cyc = {"name": "x", "on": "push", "jobs": {"a": job("b"), "b": job("c"), "c": job("a"), "d": job()}}
assert validate_workflow(cyc) == ["cycle in needs"], validate_workflow(cyc)
selfref = {"name": "x", "on": "push", "jobs": {"a": job("a")}}
assert validate_workflow(selfref) == ["cycle in needs"], validate_workflow(selfref)
ok = {"name": "x", "on": "push", "jobs": {"a": job(), "b": job("a"), "c": job("a", "b")}}
assert validate_workflow(ok) == [], validate_workflow(ok)
`,
              },
            ],
            hints: [
              'Start with the three required top-level keys. If \`jobs\` is empty or absent, return early.',
              'Loop over \`sorted(jobs)\`; use \`enumerate(steps, 1)\` for the 1-based step number. \`needs\` can be a string or a list — normalise it to a list.',
              'Cycle detection: depth-first search with a \`state\` dict (1 = in progress, 2 = done). Reaching a node that is in progress means a cycle.',
              'Only add \`"cycle in needs"\` once, and only follow edges to jobs that exist.',
            ],
            solutionExplanation: md`
GitHub performs similar validation when it parses a workflow (an unknown \`needs\` or a cycle makes the workflow invalid), and tools such as \`actionlint\` add many more rules. **Pinning** matters for security: \`uses: someone/action@main\` runs whatever is on that branch today; a compromised or changed action can then read your secrets. Pin to a version tag or, for high-security repos, a full commit SHA. The cycle check is the same algorithm as the Airflow DAG scheduler from Module 2 — a graph of dependencies is a graph of dependencies.
`,
          },
        },
        {
          type: 'text',
          md: md`
## Hands-on: keep the repository clean

Before a project goes on GitHub you set up \`.gitignore\`, protect secrets, and make your helper script executable. That is a real, everyday CLI task: practise it in the simulated shell below.
`,
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'cli',
            id: 'p7-ex-repo-hygiene',
            title: 'Initialise a clean repository',
            difficulty: 'beginner',
            tags: ['git-basics', 'git-secrets', 'cli-permissions'],
            fs: {
              'shopflow-etl/.env': 'PG_PASSWORD=s3cr3t\n',
              'shopflow-etl/etl.py': 'print("run etl")\n',
              'shopflow-etl/run.sh': '#!/bin/bash\npython etl.py\n',
              'shopflow-etl/data/orders.csv': 'order_id,amount\n1,19.99\n',
              'shopflow-etl/README.md': '# ShopFlow ETL\n',
            },
            prompt: md`
Your project is in \`~/shopflow-etl\` (start with \`cd shopflow-etl\`). Prepare it for its first push:

1. Create a \`.gitignore\` that ignores \`.env\` and \`data/\` (one pattern per line).
2. Make \`run.sh\` executable by its owner (\`chmod u+x\`), keeping the other bits sensible (\`rwxr--r--\` is fine).
3. Initialise the repository with \`git init\`, stage everything with \`git add .\` and commit it with the message \`chore: initial commit\`.
4. Run \`git status\` or \`git log --oneline\` to confirm the commit exists.

The secret file and the data must **not** end up in the commit.
`,
            starter: md`
cd shopflow-etl
ls -a
`,
            solution: md`
cd shopflow-etl
printf '.env\ndata/\n' > .gitignore
chmod u+x run.sh
git init
git add .
git commit -m "chore: initial commit"
git log --oneline
`,
            checks: [
              { type: 'fileContains', name: '.gitignore lists .env', path: '/home/learner/shopflow-etl/.gitignore', text: '.env' },
              { type: 'fileContains', name: '.gitignore lists data/', path: '/home/learner/shopflow-etl/.gitignore', text: 'data/' },
              { type: 'fileExists', name: 'Repository was initialised', path: '/home/learner/shopflow-etl/.git' },
              { type: 'outputContains', name: 'Commit appears in the log', text: 'chore: initial commit' },
            ],
            hints: [
              'Create the ignore file with \`printf \'.env\\ndata/\\n\' > .gitignore\` before you run \`git add .\`.',
              '\`chmod u+x run.sh\` adds execute permission for the owner only.',
              'Order matters: \`git init\`, then \`git add .\`, then \`git commit -m "chore: initial commit"\`. Ignored files are skipped by \`git add\`.',
              'Finish with \`git log --oneline\` so the commit message is printed.',
            ],
            solutionExplanation: md`
\`.gitignore\` only prevents *untracked* files from being added; if \`.env\` had been committed first, ignoring it afterwards would not remove it from history. That is why you write the ignore file **before** the first \`git add\`. \`chmod u+x\` is the least-privilege way to make a script runnable. In CI the same repository will be cloned fresh, so anything not committed (like \`.env\`) must come from CI secrets or a \`.env.example\` plus documentation.
`,
          },
        },
      ],
      commonMistakes: [
        'Committing \`.env\` or credentials "just this once".',
        'Using \`uses: some/action@main\` or no version at all.',
        'Running CI against production credentials. CI should use disposable resources.',
        'Giant PRs mixing refactors, new models and config changes: no one reviews them properly.',
        'Different code per environment (\`if env == "prod"\` all over) instead of different config.',
      ],
      troubleshooting: [
        {
          problem: 'CI passes locally but fails on GitHub with "connection refused" to Postgres.',
          fix: 'The service container needs a health check and your step must wait for it; also use \`localhost:5432\` (job on runner) rather than the service name (only valid inside containers).',
        },
        {
          problem: 'A secret appears empty in a pull request from a fork.',
          fix: 'GitHub withholds secrets from fork PRs for security. Run secret-requiring jobs only on pushes to main, or use a separate trusted workflow.',
        },
      ],
      references: [
        { title: 'GitHub Actions documentation', url: 'https://docs.github.com/en/actions', publisher: 'GitHub' },
        { title: 'Workflow syntax for GitHub Actions', url: 'https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax', publisher: 'GitHub' },
        { title: 'Git — gitignore', url: 'https://git-scm.com/docs/gitignore', publisher: 'Git' },
        { title: 'dbt — Continuous integration', url: 'https://docs.getdbt.com/docs/deploy/continuous-integration', publisher: 'dbt Labs' },
      ],
    },

    /* ================================================================ */
    /* L2 — Terraform & IaC                                             */
    /* ================================================================ */
    {
      id: 'p7-m5-l2-terraform-iac',
      title: 'Infrastructure as Code with Terraform',
      summary: 'Describe infrastructure in files, preview changes with plan, and practise against LocalStack with zero cloud cost.',
      minutes: 65,
      tier: 'local',
      objectives: [
        'Explain why infrastructure should be code and what declarative means.',
        'Use providers, resources, variables, outputs and modules in HCL.',
        'Explain what Terraform state is and why remote state with locking is needed on a team.',
        'Simulate a plan: create / update / destroy / no-op.',
      ],
      blocks: [
        {
          type: 'text',
          md: md`
## Why Infrastructure as Code

ShopFlow needs an S3 bucket for raw files, a role for the loader and a queue for events. Someone clicks them together in the cloud console. Six months later nobody remembers the settings, staging does not match production, and recreating the setup after an incident takes days. **Infrastructure as Code (IaC)** stores that setup as text in git: reviewable, repeatable, diffable, and disposable.

Terraform (and its open-source fork OpenTofu) is **declarative**: you describe the *desired end state* ("a bucket named X with versioning on") and the tool works out the steps to get there. Compare with an imperative script ("create bucket; if it exists…") where you must handle every starting condition yourself.

## The Terraform vocabulary

| Term | Meaning |
|---|---|
| **Provider** | Plugin that talks to an API (AWS, Google, Docker, PostgreSQL) |
| **Resource** | One managed object: \`aws_s3_bucket.raw\` |
| **Data source** | Read-only lookup of something that exists |
| **Variable** | Input parameter (\`var.environment\`) |
| **Output** | Value exposed after apply (bucket ARN) |
| **Module** | Reusable folder of resources with inputs/outputs |
| **State** | File mapping your config to real objects (\`terraform.tfstate\`) |
| **Plan** | Preview: what would change |
| **Apply** | Make the changes |

\`\`\`hcl
terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }   # 6.x is current (registry, Dec 2026)
  }
}

variable "environment" {
  type    = string
  default = "dev"
}

provider "aws" {
  region = "us-east-1"
  # Practice mode: point every service at LocalStack, no real cloud account needed
  access_key                  = "test"
  secret_key                  = "test"
  skip_credentials_validation = true
  skip_requesting_account_id  = true
  s3_use_path_style           = true
  endpoints {
    s3 = "http://localhost:4566"
  }
}

resource "aws_s3_bucket" "raw" {
  bucket = "shopflow-raw-\${var.environment}"
  tags   = { team = "data", env = var.environment }
}

resource "aws_s3_bucket_versioning" "raw" {
  bucket = aws_s3_bucket.raw.id
  versioning_configuration { status = "Enabled" }
}

output "raw_bucket" {
  value = aws_s3_bucket.raw.bucket
}
\`\`\`

\`aws_s3_bucket.raw.id\` is a **reference**: Terraform builds a dependency graph from references, creates the bucket first, and creates independent resources in parallel (the same DAG idea as Airflow).

## The workflow

\`\`\`bash
terraform init      # download providers, set up the backend
terraform fmt       # format files
terraform validate  # catch syntax and type errors
terraform plan      # show what would change (safe, read-only)
terraform apply     # do it (asks for confirmation)
terraform destroy   # tear everything down
\`\`\`

A plan shows each resource as **+ create**, **~ update in place**, **-/+ replace**, or **- destroy**. Always read the plan; the dangerous line is a surprise \`destroy\` or \`replace\` on a database.

\`\`\`mermaid
flowchart LR
  C[".tf files (desired)"] --> P{terraform plan}
  S[("State (known)")] --> P
  R[(Real cloud)] -. refresh .-> S
  P --> D["Diff: create / update / destroy"]
  D -->|apply| R
  D -->|update| S
\`\`\`

## State: the part that bites

Terraform compares your files with **state**, its record of what it created. Local state in \`terraform.tfstate\` is fine alone, but on a team it breaks: two people apply at once and corrupt it, and the file can contain secrets. The fix is **remote state** with **locking** (for example an S3 bucket with \`use_lockfile = true\`, or HCP Terraform; the older DynamoDB lock table is deprecated, see below). Rules:

- Never edit state by hand; use \`terraform state\` subcommands and \`terraform import\`.
- Never commit state to git. Add \`*.tfstate*\` and \`.terraform/\` to \`.gitignore\`.
- One state per environment (dev/staging/prod) limits the blast radius.

## Zero-cost practice: LocalStack for infrastructure, RustFS for S3 data

**LocalStack** (Docker image) emulates many AWS APIs on \`localhost:4566\`, which is what Terraform's AWS provider needs: after it creates a bucket it also reads back versioning, ACL, tagging and policy settings, and IAM, SQS or Glue resources call their own APIs. Point the provider \`endpoints\` at it as above and \`terraform apply\` costs nothing. Current LocalStack images need a free \`LOCALSTACK_AUTH_TOKEN\`, and idle at roughly 500 MB–1 GB with \`SERVICES=s3\`. **RustFS** (Apache-2.0, pinned \`rustfs/rustfs:1.0.7\`, about 30 MB idle) is the academy's light S3-only store for data clients such as boto3, DuckDB and Spark; we verified it with those clients, not with Terraform's AWS provider, so use LocalStack for IaC practice. MinIO's community edition is archived and no longer used here (details in Phase 6, Module 1). See Module 1 of this phase for Docker/Colima setup.

\`\`\`bash
# macOS (Apple Silicon): brew install terraform   (or: brew install opentofu)
# Ubuntu/Debian: use the HashiCorp apt repository, or install OpenTofu from its docs
docker run -d --name localstack -p 4566:4566 -e SERVICES=s3 -e LOCALSTACK_AUTH_TOKEN="$LOCALSTACK_AUTH_TOKEN" localstack/localstack:2026.11
terraform init && terraform apply -auto-approve
docker exec localstack awslocal s3 ls 2>/dev/null || true
terraform destroy -auto-approve && docker rm -f localstack   # teardown
\`\`\`
`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p7-m5-l2-q1',
              prompt: 'What does \`terraform plan\` do?',
              options: [
                'Creates the resources immediately',
                'Compares configuration with state/real infrastructure and shows proposed changes without applying them',
                'Deletes the state file',
                'Formats the code',
              ],
              answer: 1,
              explanation: 'plan is a read-only preview. apply makes the changes; fmt formats; state is never deleted by plan.',
              tags: ['terraform-plan'],
            },
            {
              kind: 'truefalse',
              id: 'p7-m5-l2-q2',
              prompt: 'It is good practice to commit \`terraform.tfstate\` to git so teammates share it.',
              answer: false,
              explanation: 'State can contain secrets and cannot be safely merged or locked in git. Use a remote backend with locking.',
              tags: ['terraform-state'],
            },
            {
              kind: 'fill',
              id: 'p7-m5-l2-q3',
              prompt: 'Terraform is a ___ tool: you describe the desired end state, not the steps.',
              answers: [['declarative']],
              explanation: 'Declarative IaC lets the tool compute the difference between desired and current state.',
              tags: ['terraform-basics'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p7-ex-terraform-plan',
            title: 'Simulate a Terraform plan',
            difficulty: 'intermediate',
            tags: ['terraform-plan', 'terraform-state', 'python-dicts'],
            prompt: md`
Write \`plan(desired, state)\`. Both are dicts mapping a resource address (such as \`"aws_s3_bucket.raw"\`) to a dict of attributes. \`desired\` is what your \`.tf\` files declare, \`state\` is what Terraform last recorded.

Return a dict with:

- \`"create"\`: sorted addresses in \`desired\` but not in \`state\`.
- \`"destroy"\`: sorted addresses in \`state\` but not in \`desired\`.
- \`"update"\`: sorted addresses in both whose attribute dicts differ and where **no** changed attribute is in \`FORCES_NEW\` (a set of attribute names, such as \`"bucket"\`, that cannot change in place).
- \`"replace"\`: sorted addresses in both with at least one changed attribute (added, removed or modified) in \`FORCES_NEW\`.
- \`"summary"\`: the string \`"Plan: A to add, B to change, C to destroy."\` where A = creates + replaces, B = updates, C = destroys + replaces.

An attribute is "changed" if its value differs, or it exists in only one of the two dicts.
`,
            starter: md`
FORCES_NEW = {"bucket", "engine", "name"}


def plan(desired, state):
    result = {"create": [], "destroy": [], "update": [], "replace": []}
    # TODO
    result["summary"] = "Plan: 0 to add, 0 to change, 0 to destroy."
    return result
`,
            solution: md`
FORCES_NEW = {"bucket", "engine", "name"}


def plan(desired, state):
    create = sorted(set(desired) - set(state))
    destroy = sorted(set(state) - set(desired))
    update, replace = [], []
    for addr in sorted(set(desired) & set(state)):
        want, have = desired[addr], state[addr]
        changed = {k for k in set(want) | set(have) if want.get(k, object()) != have.get(k, object())}
        if not changed:
            continue
        if changed & FORCES_NEW:
            replace.append(addr)
        else:
            update.append(addr)
    summary = f"Plan: {len(create) + len(replace)} to add, {len(update)} to change, {len(destroy) + len(replace)} to destroy."
    return {"create": create, "destroy": destroy, "update": update, "replace": replace, "summary": summary}
`,
            tests: [
              {
                name: 'create and destroy',
                code: md`
d = {"aws_s3_bucket.raw": {"bucket": "r"}, "aws_s3_bucket.new": {"bucket": "n"}}
s = {"aws_s3_bucket.raw": {"bucket": "r"}, "aws_sqs_queue.old": {"name": "q"}}
out = plan(d, s)
assert out["create"] == ["aws_s3_bucket.new"], out
assert out["destroy"] == ["aws_sqs_queue.old"], out
assert out["update"] == [] and out["replace"] == [], out
assert out["summary"] == "Plan: 1 to add, 0 to change, 1 to destroy.", out["summary"]
`,
              },
              {
                name: 'in-place update vs replace',
                code: md`
d = {
    "aws_s3_bucket.raw": {"bucket": "raw-prod", "tags": {"env": "prod"}},
    "aws_db_instance.wh": {"engine": "postgres", "instance_class": "db.t4g.small"},
    "aws_s3_bucket.same": {"bucket": "s"},
}
s = {
    "aws_s3_bucket.raw": {"bucket": "raw-dev", "tags": {"env": "dev"}},
    "aws_db_instance.wh": {"engine": "postgres", "instance_class": "db.t4g.micro"},
    "aws_s3_bucket.same": {"bucket": "s"},
}
out = plan(d, s)
assert out["replace"] == ["aws_s3_bucket.raw"], f"bucket name change forces replacement: {out}"
assert out["update"] == ["aws_db_instance.wh"], f"instance_class changes in place: {out}"
assert out["summary"] == "Plan: 1 to add, 1 to change, 1 to destroy.", out["summary"]
`,
              },
              {
                name: 'added or removed attributes count as changes',
                code: md`
out = plan({"a.x": {"k": 1, "extra": True}}, {"a.x": {"k": 1}})
assert out["update"] == ["a.x"], out
out = plan({"a.x": {"k": 1}}, {"a.x": {"k": 1, "name": "old"}})
assert out["replace"] == ["a.x"], f"removing a force-new attribute forces replacement: {out}"
out = plan({"a.x": {"k": 1}}, {"a.x": {"k": 1}})
assert out == {"create": [], "destroy": [], "update": [], "replace": [], "summary": "Plan: 0 to add, 0 to change, 0 to destroy."}, out
`,
              },
            ],
            hints: [
              'Use set arithmetic on the dict keys: \`set(desired) - set(state)\` gives creates, the reverse gives destroys, \`&\` gives candidates for update/replace.',
              'For an address in both, collect the changed attribute names: iterate over \`set(want) | set(have)\` and compare values (use a sentinel for missing so None vs absent also differs).',
              'If \`changed & FORCES_NEW\` is non-empty it is a replace (destroy + create), otherwise an update.',
              'A replace counts toward both "add" and "destroy" in the summary.',
            ],
            solutionExplanation: md`
Real Terraform does exactly this per resource: it compares the planned attributes with the state, asks the provider which changes need **replacement** ("forces replacement" in the plan output, shown as \`-/+\`), and prints the summary line. Reading that line before every \`apply\` is the most important IaC habit: "1 to destroy" on a database you did not mean to touch is the cue to stop. Note the order-independent sorted lists, which keep plans deterministic and reviewable.
`,
          },
        },
        {
          type: 'text',
          md: md`
## Modules, variables and environments

A **module** is a folder of \`.tf\` files you call with inputs, so dev and prod are the same code with different values:

\`\`\`hcl
module "raw_zone" {
  source      = "./modules/data_bucket"
  environment = var.environment
  versioned   = var.environment == "prod"
}
\`\`\`

\`\`\`bash
terraform apply -var-file=envs/dev.tfvars     # dev
terraform apply -var-file=envs/prod.tfvars    # prod (separate state / workspace)
\`\`\`

Variables can be marked \`sensitive = true\` so Terraform hides them in output; secrets themselves belong in a secret manager or CI secrets, never in \`.tfvars\` committed to git.

## Terraform in CI/CD

Combine the two halves of this module: on every pull request a workflow runs \`terraform fmt -check\`, \`terraform validate\` and \`terraform plan\` and posts the plan as a PR comment for review; after merge a protected job runs \`terraform apply\`. Cloud credentials come from short-lived OIDC federation rather than stored keys.

## Costs and safety checklist

- Practise on LocalStack first; only then a free-tier account.
- On a real account: set a **budget alert**, tag everything, and run \`terraform destroy\` when a lab ends.
- Use \`prevent_destroy = true\` in a resource \`lifecycle\` block for stateful resources (databases, buckets with data).
- Review every plan. Never run \`apply -auto-approve\` against production by hand.
`,
        },
      ],
      commonMistakes: [
        'Editing resources in the cloud console and then wondering why \`plan\` shows drift.',
        'Committing \`terraform.tfstate\` or \`.tfvars\` with secrets.',
        'Running apply without reading the plan, especially lines marked \`-/+\` (replace).',
        'One giant state for all environments; a typo in dev then threatens prod.',
        'Forgetting teardown and paying for idle resources.',
      ],
      troubleshooting: [
        {
          problem: '\`terraform apply\` against LocalStack fails with "no valid credential sources" or tries to reach amazonaws.com.',
          fix: 'Set dummy \`access_key\`/\`secret_key\`, \`skip_credentials_validation\`, \`skip_requesting_account_id\`, \`s3_use_path_style = true\` and the \`endpoints\` block as shown.',
        },
        {
          problem: 'Error acquiring the state lock.',
          fix: 'Another run holds the lock (or crashed). Confirm nobody is applying, then \`terraform force-unlock <ID>\`.',
        },
      ],
      references: [
        { title: 'Terraform documentation', url: 'https://developer.hashicorp.com/terraform/docs', publisher: 'HashiCorp' },
        { title: 'Terraform — State', url: 'https://developer.hashicorp.com/terraform/language/state', publisher: 'HashiCorp' },
        { title: 'OpenTofu documentation', url: 'https://opentofu.org/docs/', publisher: 'Linux Foundation' },
        { title: 'LocalStack documentation', url: 'https://docs.localstack.cloud/', publisher: 'LocalStack' },
        { title: 'RustFS releases and S3 compatibility matrix', url: 'https://github.com/rustfs/rustfs', publisher: 'RustFS' },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p7-m5-quiz-q1',
      prompt: 'What is the main purpose of CI for a data project?',
      options: [
        'To store data permanently',
        'To automatically lint, test and build every change in a clean environment before merge',
        'To replace code review',
        'To schedule nightly jobs',
      ],
      answer: 1,
      explanation: 'CI catches broken code and SQL early and repeatably. It complements, not replaces, review; scheduling is the orchestrator\'s job.',
      tags: ['ci-cd'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m5-quiz-q2',
      prompt: 'Large raw data files and .env files belong in git as long as the repository is private.',
      answer: false,
      explanation: 'Git is for code. Secrets leak through clones, forks and history; data bloats the repository. Use .gitignore, storage and secret managers.',
      tags: ['git-secrets'],
    },
    {
      kind: 'mcq',
      id: 'p7-m5-quiz-q3',
      prompt: 'In a GitHub Actions workflow, which key makes job \`test\` wait for job \`lint\`?',
      options: ['\`after: lint\`', '\`needs: [lint]\`', '\`depends: lint\`', '\`requires: lint\`'],
      answer: 1,
      explanation: '\`needs\` declares job dependencies; without it, jobs run in parallel.',
      tags: ['github-actions'],
    },
    {
      kind: 'fill',
      id: 'p7-m5-quiz-q4',
      prompt: 'Workflow files live in the \`.github/___\` directory of the repository.',
      answers: [['workflows']],
      explanation: 'GitHub only discovers workflow YAML files in .github/workflows/.',
      tags: ['github-actions'],
    },
    {
      kind: 'mcq',
      id: 'p7-m5-quiz-q5',
      prompt: 'Why pin actions like \`actions/checkout@v7\` instead of \`@main\`?',
      options: [
        'It makes the job faster',
        'A moving branch can change or be compromised and then runs with access to your secrets',
        'GitHub requires it',
        'It is needed for caching',
      ],
      answer: 1,
      explanation: 'Pinning gives reproducible, reviewable builds and limits supply-chain risk. It is a best practice, not a hard requirement or a speed feature.',
      tags: ['github-actions', 'security'],
    },
    {
      kind: 'mcq',
      id: 'p7-m5-quiz-q6',
      prompt: 'Which Terraform command previews changes without making them?',
      options: ['terraform init', 'terraform plan', 'terraform apply', 'terraform fmt'],
      answer: 1,
      explanation: 'plan is read-only; init sets up providers, apply changes infrastructure, fmt formats files.',
      tags: ['terraform-plan'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m5-quiz-q7',
      prompt: 'Terraform state records which real-world objects correspond to which resources in your configuration.',
      answer: true,
      explanation: 'That mapping is what lets Terraform compute a diff and update or destroy the correct objects.',
      tags: ['terraform-state'],
    },
    {
      kind: 'fill',
      id: 'p7-m5-quiz-q8',
      prompt: 'For team use, Terraform state should be stored in a ___ backend with locking.',
      answers: [['remote']],
      explanation: 'Remote state with locking prevents concurrent applies from corrupting state and keeps it out of git.',
      tags: ['terraform-state'],
    },
    {
      kind: 'mcq',
      id: 'p7-m5-quiz-q9',
      prompt: 'How do you practise Terraform on AWS services with no cost and no account?',
      options: [
        'It is impossible',
        'Point the provider endpoints at LocalStack running in Docker',
        'Use the production account with a small budget',
        'Use terraform destroy repeatedly',
      ],
      answer: 1,
      explanation: 'LocalStack emulates the AWS APIs locally; only the provider endpoints and dummy credentials change.',
      tags: ['terraform-basics', 'localstack'],
    },
    {
      kind: 'truefalse',
      id: 'p7-m5-quiz-q10',
      prompt: 'A plan line marked as "replace" (-/+) means the existing resource will be destroyed and re-created.',
      answer: true,
      explanation: 'Some attribute changes cannot be applied in place. Replacing a stateful resource such as a database can lose data, so read plans carefully.',
      tags: ['terraform-plan'],
    },
    {
      kind: 'mcq',
      id: 'p7-m5-quiz-q11',
      prompt: 'What should differ between dev and prod environments?',
      options: [
        'The application code',
        'The configuration values (hosts, schemas, credentials, sizes)',
        'The git repository',
        'The programming language',
      ],
      answer: 1,
      explanation: 'Same code, different configuration, keeps what you test equal to what you ship.',
      tags: ['environments'],
    },
  ],
  assignment: {
    title: 'CI and IaC for the ShopFlow pipeline',
    md: md`
Add automation to the pipeline you built in Modules 1–4 (this completes the \`dockerized-processing\` and \`airflow-etl\` projects).

**Setup:** a free GitHub account; Terraform or OpenTofu installed (macOS: \`brew install terraform\`; Ubuntu: official apt repo). Practice infrastructure runs on LocalStack (about 0.5–1 GB RAM), so an 8 GB laptop is fine. Cost: zero.

**Tasks**
1. Create a workflow \`.github/workflows/ci.yml\` that runs on pull requests: \`ruff check\`, \`pytest\`, and \`dbt build --target ci\` against a \`postgres:17-alpine\` service. Pin all actions and set \`timeout-minutes\`.
2. Add a \`.gitignore\` (secrets, data, \`target/\`, \`.venv/\`, \`*.tfstate*\`) and a \`.env.example\`. Run \`git log -p\` and prove no secret was committed.
3. Write Terraform for an S3 bucket \`shopflow-raw-\${var.environment}\` with versioning and a \`dev.tfvars\` / \`prod.tfvars\`, pointed at LocalStack. Run \`plan\`, read it aloud, then \`apply\`.
4. Change the bucket name variable and run \`plan\` again: identify the *replace* line and explain why it forces replacement.
5. Run \`terraform destroy\` and stop the emulator container.

**Teardown:** \`terraform destroy -auto-approve && docker rm -f localstack\`.
`,
  },
};
