import type { Module } from '../../types';

export const m3PortfolioGithub: Module = {
  id: 'p9-m3-portfolio-github',
  title: 'Portfolio & GitHub Engineering',
  summary:
    'Turn your completed Academy projects into high-signal, recruiter-proof public repositories with engineering-grade READMEs, Mermaid architecture diagrams, automated CI badges, and a 5-minute interview defense.',
  objectives: [
    'Distinguish production-credible data engineering repositories from generic tutorial clones that hiring managers reject in seconds',
    'Author an 8-section engineering README documenting business context, architecture, trade-offs, quickstart, testing, and cost/scale limits',
    'Build clean Mermaid diagrams and free-tier GitHub Actions CI workflows with live status badges verifying linting, tests, and data quality',
    'Curate a focused GitHub profile and execute a crisp 5-minute architectural defense of your flagship production-platform project',
  ],
  lessons: [
    /* ================================================================ */
    /* LESSON 1: Credible Portfolios & Engineering-Grade READMEs        */
    /* ================================================================ */
    {
      id: 'p9-m3-l1-credible-projects-readme',
      title: 'What Makes a Portfolio Project Credible & Engineering-Grade READMEs',
      summary:
        'Learn why hiring managers reject 90% of data portfolios in 30 seconds and how to structure an engineering-spec README with zero leaked secrets and single-command local reproducibility.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Apply the six credibility signals hiring managers look for when scanning a Data Engineer GitHub repository',
        'Structure a repository README as an engineering design document rather than a short install note',
        'Eliminate fatal repository red flags (committed .env secrets, raw data dumps, __pycache__, monolithic notebooks)',
        'Provide reproducible macOS (Apple Silicon) and 8 GB Linux quickstart instructions with zero cloud billing risk',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Most Data Engineering Portfolios Fail the 30-Second Skim

In 2025–2026 hiring loops, engineering managers review hundreds of junior and mid-level applications every week. Because AI tools can generate a 100-line script in seconds, hiring teams experience massive **tutorial fatigue** — they skip repositories that look like:
- A single \`analysis.ipynb\` Jupyter notebook reading a static Titanic/Netflix Kaggle CSV from \`~/Downloads\`.
- Zero automated tests, zero orchestration, zero data quality checks, and a 3-line \`README.md\` that just says *"ETL project using Python and SQL"*.
- Hardcoded AWS keys or a committed \`.env\` file sitting in Git history.

Hiring managers do **not** read every file in your repo on first pass. They follow a ruthless 4-stage funnel:

\`\`\`mermaid
flowchart LR
    S1["1. Recruiter (15s)\nPinned repos + clean descriptions"] --> S2["2. Hiring Manager (60s)\nREADME diagram + CI badge + trade-offs"]
    S2 --> S3["3. Tech Lead (5m)\nSQL/Python modularity + tests + .gitignore"]
    S3 --> S4["4. Live Interview (10m)\nDefend architecture & failure modes"]
\`\`\`

If your \`README.md\` and repository hygiene fail Stage 2, nobody ever reads your clever PySpark or dbt code at Stage 3.

---

## The Six Signals of a Credible Data Engineering Project

1. **Realistic, Non-Trivial Source:** Ingest from a paginated REST API, webhook stream, simulated CDC database, or scheduled multi-file drop — not one clean pre-joined CSV.
2. **Reproducible Single-Command Startup:** A reviewer can clone your repo and run \`make up\` or \`docker compose up -d\` (or a local DuckDB/pytest runner) with deterministic synthetic seed data — **zero paid cloud account required** to verify it works.
3. **Clear Data Modeling & Layering:** Distinct **Bronze (raw immutable) → Silver (cleaned, typed, deduplicated) → Gold (Kimball star schema / analytical marts)** boundaries with documented grain and primary keys.
4. **Automated Tests & Data Quality Gates:** Real \`pytest\` unit/contract tests, \`dbt test\` (\`unique\`, \`not_null\`, \`relationships\`), or Soda Core assertions wired into CI.
5. **Explicit Failure-Mode Engineering:** Idempotent loads (\`MERGE\` / atomic partition overwrite), retry with backoff, Dead-Letter Queue (DLQ) for malformed records, and logical-date backfill support.
6. **Documented Trade-Offs ("Why Not X?"):** Showing *why* you chose DuckDB over Spark for 5 GB/day (or Iceberg over raw Parquet for ACID merges) proves engineering judgment rather than copy-pasting a YouTube tutorial.

---

## The 8-Section Engineering README Template

Treat \`README.md\` like a real internal RFC for your ShopStream team:

1. **Title + One-Line Value Proposition + Live CI Badges** (build status, Python version, license).
2. **Business Problem & Requirements:** Who consumes the data, what freshness SLA applies, and what scale you designed for.
3. **Architecture Diagram (Mermaid):** Rendered directly in GitHub — shows sources, storage layers, compute, quality gates, and DLQ path.
4. **Key Engineering Trade-Offs (Mini-ADRs):** 3–5 bullet decisions explaining *why* each major tool was chosen and what you intentionally omitted.
5. **Data Model & Schema Contracts:** Fact/dimension table grain, SCD strategy, and enforced quality assertions.
6. **Quickstart (macOS & Linux):** Exact copy-paste commands to run locally (with lightweight resource notes for 8 GB laptops — e.g., \`docker compose --profile lite up\` or DuckDB mode, plus teardown \`docker compose down -v\`).
7. **Verification & Sample Output:** Exact command (\`pytest -q && dbt test\`) plus a short markdown table showing real verified Gold output or a screenshot of the lineage graph.
8. **What Changes at 100x Scale & Cost Controls:** Shows senior foresight — e.g., *"Runs locally for $0 via LocalStack Hobby / RustFS; on AWS, S3 lifecycle tiering + Athena partition projection keep 10 TB/year under $180/month."*`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m3-l1-q1',
              prompt:
                'A hiring manager has 60 seconds to inspect your flagship data engineering GitHub repo. Which combination creates the **strongest immediate engineering signal**?',
              options: [
                'A 900-line Jupyter notebook with 25 matplotlib charts and a 2-sentence README',
                'A clean README featuring a Mermaid architecture diagram, a live passing GitHub Actions CI badge, explicit "Why Not X?" trade-offs, and single-command local Quickstart + test verification',
                'Committing a 400 MB raw CSV file and all virtual environment packages so reviewers do not have to install anything',
                'Forking 20 popular open-source data repositories so your contribution graph looks busy',
              ],
              answer: 1,
              explanation:
                'Architecture clarity, green automated CI tests, documented engineering trade-offs, and reproducible local setup prove production discipline within 60 seconds. Committing giant raw data or `.venv/` folders signals poor Git hygiene.',
              tags: ['portfolio-credibility', 'readme-design'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Repository Hygiene Checklist (Zero Embarrassing Leaks)

Before pushing a single commit publicly:
- **Never commit secrets:** Add \`.env\`, \`*.pem\`, \`credentials.json\`, and \`terraform.tfstate*\` to \`.gitignore\`. Provide a safe \`.env.example\` with dummy placeholders (\`POSTGRES_PASSWORD=changeme\`).
- **Never commit build junk or multi-hundred-MB raw datasets:** Ignore \`__pycache__/\`, \`.venv/\`, \`.pytest_cache/\`, \`target/\`, \`*.parquet\` (except tiny <500 KB synthetic test fixtures).
- **Keep clean directory layout:** \`src/\`, \`dbt/\` or \`sql/\`, \`tests/\`, \`infra/\`, \`docs/\`, \`.github/workflows/ci.yml\`, \`Makefile\`, \`README.md\`.

### Audit Your Own Repo Before a Stranger Does

A \`.gitignore\` only protects *future* files. Before the first public push (and before every flagship-repo refresh), interrogate history and size like a reviewer would:

\`\`\`bash
# 1. Did a secret ever enter ANY commit, on ANY branch, even if later deleted?
git log --all --oneline -S 'AWS_SECRET_ACCESS_KEY' -- .
git log --all --oneline -- '*.env' '*.pem' 'terraform.tfstate*'

# 2. What are the biggest tracked files? (anything over ~1 MB needs a reason)
git ls-files -z | xargs -0 du -k | sort -rn | head -5

# 3. Is anything tracked that .gitignore says should not be?
git ls-files -ci --exclude-standard
\`\`\`

Command 1 uses git's "pickaxe" (\`-S\`), which finds commits that add or remove a string, so it catches a key that was committed on Monday and deleted on Tuesday. Add automation so the audit does not depend on memory: a pre-commit hook running a secret scanner such as \`gitleaks\`, plus GitHub's secret-scanning push protection, which can reject a push containing a recognised token pattern. Treat them as a safety net, never as permission to be careless: an unrecognised internal password format sails straight through both.

### Put Measured Numbers in the README, and Show How You Measured

"Runs on 8 GB" is a claim; "peak RAM 180 MB for 500k events (macOS: \`/usr/bin/time -l\`, Linux: \`/usr/bin/time -v\`)" is evidence. The two tools report differently, which is itself a good portability note to put in the repo: macOS prints \`maximum resident set size\` in **bytes**, while GNU time on Linux prints \`Maximum resident set size (kbytes)\`. Record the machine too ("MacBook Air M5, 16 GB" or "Ryzen 3 3250U, 8 GB"). An interviewer who sees a specific figure with a command beside it will ask about the number, which is the conversation you want; a vague adjective ("blazing fast") invites suspicion.

### The Cold-Clone Test

The most common failure reviewers report is a Quickstart that only works on the author's laptop (an undeclared \`pip\` package, a file under \`~/data\`, an environment variable set in a shell profile). Once per release, do exactly what a stranger does:

1. \`git clone\` your public URL into an empty temp folder (not your working copy).
2. Follow the Quickstart **literally, copying only from the README**, in a fresh virtual environment or container.
3. Time it and write the result in the README ("cold start to green tests: about 4 minutes").

Every step you had to improvise is a missing line in the README. This 10-minute habit removes the single failure that ends reviews at Stage 2 of the funnel.
`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'What If You Already Committed an API Key to Git?',
          md: `Simply deleting \`.env\` in a later commit does **not** erase it — bots scrape public GitHub commit history within seconds. If a real key was ever pushed publicly: **(1) Revoke and rotate the credential immediately**, then **(2) rewrite history** (e.g., \`git filter-repo\`) or recreate the repo cleanly.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p9-m3-l1-q2',
              prompt:
                'Running `git rm .env && git commit -m "remove secrets"` is sufficient to protect an AWS secret key that was previously pushed to a public GitHub repository.',
              answer: false,
              explanation:
                'False! Previous commits remain publicly readable in Git history and automated credential scrapers harvest leaked keys in seconds. You must immediately revoke/rotate the leaked key AND scrub history.',
              tags: ['git-hygiene', 'security-secrets'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Worked Example: Annotated Engineering README Skeleton

Copy this exact 8-section blueprint for your flagship \`production-platform\` repository and customize every benchmark with real numbers you measured on your machine:

\`\`\`markdown
# ShopStream Production Lakehouse Platform
[![CI](https://github.com/yourname/production-platform/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/yourname/production-platform/actions/workflows/ci.yml)

End-to-end local-first & cloud-ready e-commerce lakehouse unifying transactional order CDC
and simulated clickstream events into tested Kimball star-schema marts with OpenLineage.

## 1. Business Problem & SLOs
- **Freshness SLO:** Gold revenue marts ready by 06:00 UTC daily (99.5% 30-day target).
- **Correctness Contract:** Zero duplicate \`order_id\`s; double-entry reconciliation delta = 0.00.
- **Compliance:** Customer PII isolated in an encrypted lookup table for 30-day GDPR erasure.

## 2. Architecture
(Embed your Mermaid flowchart LR diagram here showing Sources -> Bronze -> Silver -> Gold -> Serving + DLQ)

## 3. Architectural Decisions & Trade-Offs (Why Not X?)
| Decision | Chosen | Why Not the Alternative? |
| :--- | :--- | :--- |
| Table Format | Apache Iceberg | Raw Parquet lacks ACID \`MERGE\`, snapshot rollback, and Write-Audit-Publish |
| Local Compute | DuckDB + PySpark local[2] | Keeps full pipeline runnable on an 8 GB Ryzen 3 laptop at $0 cloud cost |
| Infrastructure | Terraform + LocalStack | Reproducible IaC with zero ClickOps drift and zero surprise AWS charges |

## 4. Data Model & Quality Gates
- \`fct_order_lines\` (grain: 1 row per order line item), \`dim_customers_scd2\`, \`dim_products\`
- Automated checks: Pydantic v2 ingestion contracts, dbt \`unique\`/\`not_null\`/\`relationships\`, Soda balance gates

## 5. Quickstart (macOS Apple Silicon & Ubuntu/Debian Linux)
\\\`\\\`\\\`bash
cp .env.example .env
# Lightweight profile (runs smoothly on 8 GB RAM laptops, $0 cloud spend)
docker compose --profile lite up -d
pytest -q && dbt test
# Clean teardown
docker compose down -v
\\\`\\\`\\\`

## 6. Verified Output & Benchmarks
- Benchmarked 500k synthetic order events in 14.2s local DuckDB mode (peak RAM 180 MB).
- 42 automated \`pytest\` + \`dbt\` assertions passing in GitHub Actions (< 55s runtime).

## 7. Scaling to 100x & Cost Governance
- Replace local single-node Kafka KRaft with 32-partition MSK cluster; add S3 Intelligent-Tiering
  after 90 days (>75% archival savings) and enforce warehouse credit caps.
\`\`\`

### Real-World Industry Application
Hiring leads routinely share a candidate's GitHub README in Slack with their interview panel 10 minutes before the loop starts. When your README opens with a crisp diagram, explicit trade-offs, and verified test counts, interviewers walk into the room already treating you like a peer engineer rather than an unproven applicant.`,
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-cli-repo-hygiene',
            title: 'Audit & Clean a Messy Portfolio Repository (CLI)',
            prompt: `Your local project folder \`/home/learner/shopstream-elt\` is about to be published to GitHub, but it currently has classic junior red flags:
- A leaked \`.env\` file containing fake credentials (and no \`.env.example\`)
- A committed \`__pycache__/etl.pyc\` cache file
- No \`.gitignore\`
- An empty placeholder \`README.md\`

Clean up the repository in the shell:
1. Delete \`/home/learner/shopstream-elt/.env\` and \`/home/learner/shopstream-elt/__pycache__/etl.pyc\`.
2. Create \`/home/learner/shopstream-elt/.gitignore\` containing both \`.env\` and \`__pycache__/\` (use \`echo\` with \`>\` and \`>>\`).
3. Create \`/home/learner/shopstream-elt/.env.example\` containing \`DB_PASSWORD=changeme\`.
4. Update \`/home/learner/shopstream-elt/README.md\` so it contains both \`## Architecture\` and \`## Quickstart\`.`,
            cwd: '/home/learner/shopstream-elt',
            fs: {
              '/home/learner/shopstream-elt/.env': 'DB_PASSWORD=super_secret_prod_99\nAWS_SECRET_ACCESS_KEY=AKIAFAKE123\n',
              '/home/learner/shopstream-elt/__pycache__/etl.pyc': 'binary-cache-junk',
              '/home/learner/shopstream-elt/README.md': '# shopstream-elt\n',
              '/home/learner/shopstream-elt/src/etl.py': 'def run():\n    return True\n',
            },
            starter: `# Inspect the repo, remove secrets/cache, add .gitignore, .env.example, and README headings
ls -la
`,
            hints: [
              'Remove the sensitive and cache files first: `rm .env` and `rm __pycache__/etl.pyc`.',
              'Create `.gitignore` using `echo ".env" > .gitignore` and `echo "__pycache__/" >> .gitignore`, and create `.env.example` with `echo "DB_PASSWORD=changeme" > .env.example`.',
              'Append the required documentation headings to `README.md`: `echo "## Architecture" >> README.md` and `echo "## Quickstart" >> README.md`.',
            ],
            solution: `rm .env
rm __pycache__/etl.pyc
echo ".env" > .gitignore
echo "__pycache__/" >> .gitignore
echo "DB_PASSWORD=changeme" > .env.example
echo "## Architecture" >> README.md
echo "## Quickstart" >> README.md`,
            solutionExplanation:
              'Removing `.env` and compiled bytecode before your initial public push, adding explicit `.gitignore` patterns, providing a safe `.env.example`, and structuring your README with Architecture and Quickstart sections are mandatory pre-publish habits for every public engineering repo.',
            difficulty: 'beginner',
            tags: ['git-hygiene', 'portfolio-credibility', 'readme-design'],
            kind: 'cli',
            checks: [
              {
                type: 'fileMissing',
                name: 'Leaked .env file is removed',
                path: '/home/learner/shopstream-elt/.env',
              },
              {
                type: 'fileMissing',
                name: 'Compiled __pycache__/etl.pyc is removed',
                path: '/home/learner/shopstream-elt/__pycache__/etl.pyc',
              },
              {
                type: 'fileContains',
                name: '.gitignore ignores .env',
                path: '/home/learner/shopstream-elt/.gitignore',
                text: '.env',
              },
              {
                type: 'fileContains',
                name: '.gitignore ignores __pycache__/',
                path: '/home/learner/shopstream-elt/.gitignore',
                text: '__pycache__/',
              },
              {
                type: 'fileContains',
                name: '.env.example provides safe placeholder',
                path: '/home/learner/shopstream-elt/.env.example',
                text: 'DB_PASSWORD=changeme',
              },
              {
                type: 'fileContains',
                name: 'README.md includes Architecture section',
                path: '/home/learner/shopstream-elt/README.md',
                text: '## Architecture',
              },
              {
                type: 'fileContains',
                name: 'README.md includes Quickstart section',
                path: '/home/learner/shopstream-elt/README.md',
                text: '## Quickstart',
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Publishing a repository whose README lists tools without explaining the business problem, data model, or trade-offs.',
        'Forgetting to add `.env`, `.venv/`, `target/`, and `terraform.tfstate` to `.gitignore` before `git add .`.',
        'Requiring reviewers to spend $50/month on AWS/Snowflake just to run your project instead of supporting a local DuckDB/Postgres/LocalStack mode.',
      ],
      troubleshooting: [
        {
          problem: 'A file you added to `.gitignore` still shows up in `git status` as tracked.',
          fix: '`.gitignore` only ignores *untracked* files. Untrack it without deleting your local copy using `git rm --cached <file>`, then commit.',
        },
      ],
      references: [
        {
          title: 'GitHub Docs — About READMEs',
          url: 'https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes',
          publisher: 'GitHub',
        },
        {
          title: 'Git Documentation — gitignore Patterns',
          url: 'https://git-scm.com/docs/gitignore',
          publisher: 'Git Project',
        },
        {
          title: 'Git Documentation — git log (the -S pickaxe option)',
          url: 'https://git-scm.com/docs/git-log',
          publisher: 'Git Project',
        },
        {
          title: 'GitHub Docs — Removing sensitive data from a repository',
          url: 'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository',
          publisher: 'GitHub',
        },
        {
          title: 'GitHub Docs — About push protection',
          url: 'https://docs.github.com/en/code-security/secret-scanning/introduction/about-push-protection',
          publisher: 'GitHub',
        },
        {
          title: 'Conventional Commits 1.0.0 Specification',
          url: 'https://www.conventionalcommits.org/en/v1.0.0/',
          publisher: 'Conventional Commits',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 2: Architecture Diagrams, Testing & GitHub Actions CI     */
    /* ================================================================ */
    {
      id: 'p9-m3-l2-diagrams-testing-ci',
      title: 'Architecture Diagrams, Automated Testing & GitHub Actions CI Badges',
      summary:
        'Draw high-signal Mermaid data-flow diagrams, implement a realistic data engineering test pyramid, and wire free GitHub Actions CI workflows with live README status badges.',
      minutes: 50,
      tier: 'browser',
      objectives: [
        'Author clear, readable Mermaid architecture diagrams showing data flow, storage boundaries, orchestration, and failure paths',
        'Design a 3-layer Data Engineering test pyramid (unit tests, data contract tests, and lightweight local integration tests)',
        'Configure a free-tier GitHub Actions CI workflow running ruff, mypy, and pytest on every push and pull request',
        'Embed live GitHub Actions workflow status badges accurately in README.md',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Diagrams + Green CI Badges Beat 1,000 Words of Claims

Anyone can type *"Production-ready, tested, clean code"* on a resume. A hiring manager scanning your GitHub repo looks for **verifiable proof**:
1. **A Mermaid Architecture Diagram** rendered natively by GitHub right inside \`README.md\` — no stale PNG exported two months ago and forgotten, because Mermaid lives in Git and updates alongside code!
2. **A Live Green CI Badge** at the top of \`README.md\` linking directly to real GitHub Actions runs executing \`ruff\`, \`mypy\`, \`pytest\`, and SQL/dbt data tests on every commit.

---

## Designing High-Signal Mermaid Architecture Diagrams

Bad diagrams are **"box soup"**: 25 unlabeled icons with arrows pointing everywhere. Great engineering diagrams follow four rules:
- **Strict Left-to-Right (or Top-to-Bottom) Flow:** Sources → Ingestion → Bronze/Silver/Gold Storage → Serving.
- **Label the Edges with Contracts & Cadence:** Write *"JSONL / 5-min micro-batch"* or *"ACID MERGE on order_id"* on arrows so a reader understands *how* data moves.
- **Group Layers with \`subgraph\`s:** Visually separate Ingestion, Storage, Compute/Orchestration, and Observability.
- **Include the Failure Path:** Adding a dotted arrow to a **DLQ** or **Data Quality Gate** immediately separates senior architecture diagrams from textbook copies.

\`\`\`mermaid
flowchart LR
    Push["Git Push / Pull Request"] --> Lint["Job 1: Static Checks\nruff check + mypy"]
    Lint --> Unit["Job 2: Unit & Contract Tests\npytest (transforms + Pydantic schemas)"]
    Unit --> Int["Job 3: Ephemeral Integration\nDuckDB / Postgres + dbt test"]
    Int -- "All Green" --> Badge["README CI Badge: PASSING\nSafe to Merge"]
    Int -- "Any Failure" --> Block["Block Merge\nUpload Logs"]
\`\`\`

---

## The Lean GitHub Actions CI Workflow (100% Free for Public Repos)

GitHub Actions gives **unlimited free runner minutes** for public repositories. Here is a crisp, fast (\`< 60 seconds\`) workflow file at \`.github/workflows/ci.yml\` that also runs identically on your local Mac or 8 GB Linux laptop:

\`\`\`yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:

jobs:
  quality-and-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-python@v7
        with:
          python-version: "3.12"
      - name: Install dependencies
        run: pip install -r requirements-dev.txt
      - name: Lint & format check
        run: ruff check src tests
      - name: Type check
        run: mypy src
      - name: Run unit & data contract tests
        run: pytest -q --cov=src --cov-fail-under=80
\`\`\`

### Adding the Live Status Badge to \`README.md\`
Per official GitHub Docs, the exact Markdown format for a workflow status badge is:

\`\`\`markdown
[![CI](https://github.com/<OWNER>/<REPO>/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/<OWNER>/<REPO>/actions/workflows/ci.yml)
\`\`\`

**Crucial detail:** Never paste a static shields.io badge that permanently says *"tests: passing"* when no real CI workflow exists — experienced interviewers click the badge to inspect your actual GitHub Actions run logs!

### Fast & Secure CI Upgrades (\`uv\` Caching + OIDC Instead of Static Cloud Keys)
Two small refinements make your \`.github/workflows/ci.yml\` look unmistakably production-grade:
1. **Use \`uv\` for sub-5-second dependency installs:** Swapping plain \`pip install\` for \`astral-sh/setup-uv\` with \`uv sync --frozen\` cuts CI install time from 35 seconds to ~3 seconds and enforces exact lockfile reproducibility across macOS ARM64 and Ubuntu x86_64 runners!
2. **Use GitHub Actions OIDC Federation if deploying to real cloud:** If you add an optional \`terraform plan\` or cloud deploy job, **never** paste permanent \`AWS_ACCESS_KEY_ID\` / \`AWS_SECRET_ACCESS_KEY\` strings into GitHub Secrets. Use GitHub's OpenID Connect (OIDC) \`id-token: write\` permission to exchange a short-lived 15-minute STS role token directly — zero static keys to leak or rotate!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m3-l2-q0',
              prompt:
                'When wiring an optional `terraform plan` or cloud deployment step inside GitHub Actions CI, why do security-conscious data teams prefer **OIDC Federation (`id-token: write`)** over storing static `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` secrets?',
              options: [
                'GitHub Actions does not allow environment variables',
                'OIDC issues short-lived, workflow-scoped temporary STS credentials on every run with zero long-lived static keys to leak or rotate',
                'OIDC makes AWS S3 storage free',
                'Static keys do not work on Ubuntu runners',
              ],
              answer: 1,
              explanation:
                'OIDC trusts only specific repo/branch claims (e.g., `repo:yourname/production-platform:ref:refs/heads/main`) and mints ephemeral credentials that expire automatically after the job ends.',
              tags: ['ci-cd-badges', 'cloud-security'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Testing Strategy & 8 GB-Safe One-Command Reproducibility

A hiring manager cloning your flagship repo should be able to verify everything on either a 16 GB Apple Silicon MacBook Air or an **8 GB Ryzen 3 Linux laptop** in under 2 minutes without paying $1 to AWS!

### The 3-Layer Data Engineering Test Pyramid
- **Layer 1 — Pure Unit Tests (\`pytest\`, < 1s):** Test parsers, deduplicators, window/watermark logic, Decimal rounding, and Pydantic v2 models in milliseconds with zero Docker containers.
- **Layer 2 — Data Contract, Idempotency & SQL Logic Tests (< 5s):** Spin up embedded **DuckDB** or **PostgreSQL** in pytest fixtures seeded with 30–50 deterministic rows containing intentional edge cases (duplicate business keys, \`NULL\` customer emails, negative refund amounts, late-arriving timestamps). Assert:
  - **Contract gates:** Pydantic/Soda checks route poison pills to the DLQ.
  - **Idempotency proof:** Executing the exact same load twice yields identical row counts and exact revenue totals.
  - **Reconciliation gate:** \`SUM(silver_revenue) == SUM(gold_revenue)\` to \`0.00\` (catches silent fan-out joins!).
- **Layer 3 — Container & IaC Validation (< 15s):** Run \`docker compose config -q\` and \`terraform validate\` in CI so broken YAML or HCL syntax never reaches \`main\`.

### 8 GB-Safe \`docker-compose.yml\` Profiles + \`Makefile\` Blueprint
Never launch Kafka + Spark + Airflow + LocalStack all at once on an 8 GB laptop! Split your stack cleanly with **Docker Compose \`profiles\`** and explicit **\`mem_limit\` caps** so reviewers can run the core pipeline smoothly on modest hardware:

\`\`\`yaml
# docker-compose.yml (excerpt — explicit caps + profiles for 8 GB laptops!)
services:
  postgres:
    image: postgres:17-alpine
    mem_limit: 512m
    profiles: ["lite", "full"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      retries: 5
  rustfs:                       # local S3 (Apache-2.0); pinned tag verified for amd64 + arm64
    image: rustfs/rustfs:1.0.7
    mem_limit: 384m             # idles near 30 MB; the cap is a safety net
    profiles: ["lite", "full"]
    ports: ["127.0.0.1:9000:9000", "127.0.0.1:9001:9001"]   # S3 API + console (/rustfs/console/)
    environment:
      RUSTFS_VOLUMES: /data
      RUSTFS_ACCESS_KEY: \${RUSTFS_ACCESS_KEY:-rustfsadmin}   # practice defaults; override in .env
      RUSTFS_SECRET_KEY: \${RUSTFS_SECRET_KEY:-rustfsadmin}
    volumes: ["rustfs_data:/data"]
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://127.0.0.1:9000/health/ready"]
      interval: 10s
      retries: 5
      start_period: 20s
  kafka:
    image: apache/kafka:4.4.0
    mem_limit: 1024m
    profiles: ["full"]  # Opt-in streaming profile — keeps lite profile under 1 GB RAM!
volumes:
  rustfs_data:
\`\`\`

Pair that with a crisp **\`Makefile\`** exposing four self-documenting targets (\`make setup\`, \`make up-lite\`, \`make check\`, \`make down\`) so reviewers run one command instead of deciphering 12 paragraphs of manual instructions.

---

## Worked Example: Fast, High-Signal Tests That Run in CI in Under 5 Seconds

Hiring managers click directly into \`tests/\` to verify your tests actually assert business invariants rather than \`assert True\`. Here is a real 2-layer test suite you can copy into any Academy project:

\`\`\`python
# tests/test_contracts_and_idempotency.py
import duckdb
import pytest
from src.ingest import validate_order_event

def test_invalid_negative_order_routes_to_dlq():
    valid, dlq = validate_order_event({"event_id": "e1", "order_id": "o1", "amount": -12.0})
    assert valid is None
    assert dlq["reason"] == "negative_amount"

def test_daily_revenue_merge_is_idempotent():
    con = duckdb.connect(":memory:")
    con.execute("CREATE TABLE stg_orders (order_id INT, order_date DATE, amount DECIMAL(10,2))")
    con.execute("INSERT INTO stg_orders VALUES (1, '2026-09-23', 100.00), (2, '2026-09-23', 50.00)")
    con.execute("CREATE TABLE fct_daily (order_date DATE PRIMARY KEY, total DECIMAL(12,2))")

    upsert_sql = """
        INSERT OR REPLACE INTO fct_daily
        SELECT order_date, SUM(amount) FROM stg_orders GROUP BY order_date
    """
    # Run the EXACT same pipeline twice to prove idempotency!
    con.execute(upsert_sql)
    con.execute(upsert_sql)

    rows = con.execute("SELECT order_date::VARCHAR, total FROM fct_daily").fetchall()
    assert rows == [("2026-09-23", 150.00)], f"Non-idempotent duplicate total: {rows}"
\`\`\`

### Rehearsing CI Locally Before Every Push (macOS & Linux)
Never push 12 tiny *"fix lint"* commits to make GitHub Actions turn green! Add a tiny \`Makefile\` target so you run the exact CI suite locally in 3 seconds:

\`\`\`makefile
check:
	ruff check src tests
	mypy src
	pytest -q --cov=src --cov-fail-under=80
\`\`\`

Running \`make check\` on your MacBook Air or 8 GB Linux laptop guarantees a clean, one-commit green badge on GitHub every time.

### Worked Example 2: Schema-Drift Regression Test & Multi-Job CI Workflow
One of the highest-signal files a Staff Engineer looks for inside \`tests/\` is a **contract regression test** proving your pipeline blocks silent upstream schema drift:

\`\`\`python
# tests/test_schema_contract.py
import pytest
from pydantic import BaseModel, Field, ValidationError

class OrderContract(BaseModel):
    order_id: str = Field(min_length=1)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    amount_cents: int = Field(gt=0)

def test_upstream_schema_drift_rejected():
    # Upstream renamed amount_cents -> price_float overnight!
    drifted = {"order_id": "ORD-99", "currency": "USD", "price_float": 19.99}
    with pytest.raises(ValidationError):
        OrderContract.model_validate(drifted)
\`\`\`

And when your repo includes both Python + SQL/dbt + Docker Compose, split your \`.github/workflows/ci.yml\` with \`concurrency\` cancellation (canceling stale pushes immediately) and separate fast jobs:
\`\`\`yaml
concurrency:
  group: ci-\${{ github.ref }}
  cancel-in-progress: true

jobs:
  lint-and-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: astral-sh/setup-uv@v10.4.2
      - run: uv sync --frozen
      - run: uv run ruff check src tests && uv run mypy src && uv run pytest -q
  validate-infra:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: docker compose config -q
\`\`\`
Both jobs finish in **under 30 seconds** for **$0** on any public GitHub repository, proving full-stack engineering discipline automatically on every commit!

### Real-World Industry Application: Why Data Teams Care About Your Test Pyramid
On a production data team, nobody trusts a pull request that modifies a revenue dbt model or Python extractor without tests. Shipping a portfolio repo that proves idempotency, catches malformed poison pills, and enforces SQL reconciliation in CI signals you already practice the exact engineering workflow used by senior teams.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Pro Tip: Test One Intentional Dirty Row in Your CI Fixture',
          md: `Seed your CI integration test with at least **one duplicate row, one NULL key, and one negative/malformed record**. Proving in automated tests that your pipeline deduplicates cleanly and isolates the bad record into a DLQ carries 10x more credibility than testing only pristine happy-path data.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m3-l2-q1',
              prompt:
                'Why do senior data engineers prefer embedding **Mermaid** diagrams inside `README.md` over uploading static PNG screenshots?',
              options: [
                'GitHub does not allow PNG files in repositories',
                'Mermaid diagrams are plain text version-controlled alongside code in Git diffs and render natively on GitHub, making them easy to keep accurate as the pipeline evolves',
                'Mermaid automatically deploys Terraform resources',
                'PNG images break `pytest` runs',
              ],
              answer: 1,
              explanation:
                'Diagrams-as-code in Mermaid live right inside `README.md`, show clean diffs in pull requests, and never become uneditable stale screenshots.',
              tags: ['portfolio-diagrams', 'readme-design'],
            },
            {
              kind: 'mcq',
              id: 'p9-m3-l2-q2',
              prompt:
                'Which GitHub Actions badge URL correctly displays live CI build status for `.github/workflows/ci.yml` on the `main` branch of a public repository?',
              options: [
                '`https://img.shields.io/badge/tests-passing-brightgreen` (hardcoded static image)',
                '`https://github.com/<OWNER>/<REPO>/actions/workflows/ci.yml/badge.svg?branch=main`',
                '`https://github.com/<OWNER>/<REPO>/blob/main/pytest.log`',
                '`file:///home/learner/ci-badge.svg`',
              ],
              answer: 1,
              explanation:
                'GitHub dynamically serves live workflow SVG badges at `/actions/workflows/<filename>.yml/badge.svg`. Hardcoded static shields.io "passing" badges have zero credibility when clicked by technical reviewers.',
              tags: ['ci-cd-badges', 'github-actions'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-readme-ci-auditor',
            title: 'Automated Portfolio Repository Readiness Auditor',
            prompt: `Build a Python auditor \`audit_repo(repo_files)\` that inspects a dictionary mapping relative repository file paths to their string contents (e.g., \`{"README.md": "...", ".github/workflows/ci.yml": "...", ".gitignore": "...", "src/app.py": "..."}\`).

Check the following **6 production portfolio rules** (each worth 1 point, max score = 6):
1. \`has_mermaid\`: \`README.md\` exists and contains \`"\\\`\\\`\\\`mermaid"\`.
2. \`has_quickstart\`: \`README.md\` exists and contains \`"quickstart"\` (case-insensitive).
3. \`has_ci_badge\`: \`README.md\` exists and contains \`"actions/workflows/"\` AND \`"badge.svg"\`.
4. \`has_ci_tests\`: At least one file path starting with \`".github/workflows/"\` and ending in \`".yml"\` or \`".yaml"\` contains both \`"pytest"\` and (\`"ruff"\` or \`"flake8"\` or \`"mypy"\`).
5. \`ignores_env\`: \`.gitignore\` exists and has a stripped line equal to \`".env"\`.
6. \`no_hardcoded_secrets\`: No file in \`repo_files\` contains \`"AWS_SECRET_ACCESS_KEY="\` or \`"sk_live_"\` (ignoring \`.env.example\`).

Return \`{"score": int, "max_score": 6, "passed_all": bool, "checks": {rule_name: bool, ...}, "missing_rules": sorted_list_of_failed_rule_names}\`.`,
            starter: `def audit_repo(repo_files: dict[str, str]) -> dict:
    # TODO: evaluate all 6 portfolio credibility checks
    return {"score": 0, "max_score": 6, "passed_all": False, "checks": {}, "missing_rules": []}
`,
            hints: [
              'Read `readme = repo_files.get("README.md", "")` and check `"```mermaid" in readme`, `"quickstart" in readme.lower()`, and `"actions/workflows/" in readme and "badge.svg" in readme`.',
              'For `has_ci_tests`, iterate over `(path, content)` where `path.startswith(".github/workflows/") and path.endswith((".yml", ".yaml"))`, checking `"pytest" in content and any(tool in content for tool in ("ruff", "flake8", "mypy"))`.',
              'For `ignores_env`, split `repo_files.get(".gitignore", "").splitlines()` and check `any(line.strip() == ".env" for line in ...)`. For `no_hardcoded_secrets`, check every file except `".env.example"` for `"AWS_SECRET_ACCESS_KEY="` and `"sk_live_"`.',
            ],
            solution: `def audit_repo(repo_files: dict[str, str]) -> dict:
    readme = repo_files.get("README.md", "")
    gitignore_lines = [line.strip() for line in repo_files.get(".gitignore", "").splitlines()]

    has_mermaid = "\`\`\`mermaid" in readme
    has_quickstart = "quickstart" in readme.lower()
    has_ci_badge = "actions/workflows/" in readme and "badge.svg" in readme

    has_ci_tests = any(
        path.startswith(".github/workflows/")
        and path.endswith((".yml", ".yaml"))
        and "pytest" in content
        and any(tool in content for tool in ("ruff", "flake8", "mypy"))
        for path, content in repo_files.items()
    )

    ignores_env = ".env" in gitignore_lines

    secret_markers = ("AWS_SECRET_ACCESS_KEY=", "sk_live_")
    no_hardcoded_secrets = not any(
        path != ".env.example" and any(marker in content for marker in secret_markers)
        for path, content in repo_files.items()
    )

    checks = {
        "has_mermaid": has_mermaid,
        "has_quickstart": has_quickstart,
        "has_ci_badge": has_ci_badge,
        "has_ci_tests": has_ci_tests,
        "ignores_env": ignores_env,
        "no_hardcoded_secrets": no_hardcoded_secrets,
    }
    score = sum(1 for ok in checks.values() if ok)
    missing = sorted(name for name, ok in checks.items() if not ok)

    return {
        "score": score,
        "max_score": 6,
        "passed_all": score == 6,
        "checks": checks,
        "missing_rules": missing,
    }
`,
            solutionExplanation:
              'Automated pre-publish checklists catch missing badges, omitted `.gitignore` entries, and accidental secret strings before a hiring manager ever sees the repo. Notice we exempt `.env.example` from secret-marker detection while strictly scanning every other file.',
            difficulty: 'beginner',
            tags: ['portfolio-credibility', 'ci-cd-badges', 'python-dicts'],
            kind: 'python',
            tests: [
              {
                name: 'Production-grade repo passes all 6 checks',
                code: `good_repo = {
    "README.md": "# Platform\\n[![CI](https://github.com/u/p/actions/workflows/ci.yml/badge.svg)](https://github.com/u/p/actions/workflows/ci.yml)\\n## Architecture\\n\`\`\`mermaid\\nflowchart LR\\nA-->B\\n\`\`\`\\n## Quickstart\\ndocker compose up",
    ".github/workflows/ci.yml": "name: CI\\nrun: ruff check . && pytest -q",
    ".gitignore": "__pycache__/\\n.env\\n",
    ".env.example": "AWS_SECRET_ACCESS_KEY=changeme\\n",
    "src/main.py": "print('clean')",
}
res = audit_repo(good_repo)
assert res["score"] == 6 and res["passed_all"] is True and res["missing_rules"] == [], f"Got {res}"`,
              },
              {
                name: 'Flags leaked secrets and missing CI/diagram accurately',
                code: `weak_repo = {
    "README.md": "# My Project\\nJust a notebook.",
    "src/ingest.py": "KEY = 'sk_live_99999'",
}
res = audit_repo(weak_repo)
assert res["score"] == 0 and res["passed_all"] is False
assert res["missing_rules"] == [
    "has_ci_badge",
    "has_ci_tests",
    "has_mermaid",
    "has_quickstart",
    "ignores_env",
    "no_hardcoded_secrets",
], f"Got {res['missing_rules']}"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Using static fake shields.io "tests: passing" badges instead of real GitHub Actions workflow badges.',
        'Creating a CI workflow that installs dependencies but forgets to actually run `pytest` or fails to exit non-zero on lint errors.',
        'Drawing overly dense Mermaid diagrams with 30 unlabeled boxes instead of clear layered subgraphs.',
      ],
      troubleshooting: [
        {
          problem: 'Mermaid diagram fails to render on GitHub with a syntax error.',
          fix: 'Wrap any node label containing parentheses `()`, colons `:`, or slashes `/` in double quotes, e.g., `K["Kafka 4.x (KRaft / 32 Partitions)"]`.',
        },
      ],
      references: [
        {
          title: 'GitHub Docs — Creating Diagrams with Mermaid',
          url: 'https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams',
          publisher: 'GitHub',
        },
        {
          title: 'GitHub Docs — Adding a Workflow Status Badge',
          url: 'https://docs.github.com/en/actions/how-tos/monitor-workflows/add-a-status-badge',
          publisher: 'GitHub',
        },
        {
          title: 'GitHub Docs — Building and Testing Python in Actions',
          url: 'https://docs.github.com/en/actions/tutorials/build-and-test-code/python',
          publisher: 'GitHub',
        },
        {
          title: 'pytest Documentation',
          url: 'https://docs.pytest.org/en/stable/',
          publisher: 'pytest-dev',
        },
        {
          title: 'Ruff — Fast Python Linter & Formatter',
          url: 'https://docs.astral.sh/ruff/',
          publisher: 'Astral',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 3: Presenting Academy Projects & GitHub Profile           */
    /* ================================================================ */
    {
      id: 'p9-m3-l3-presenting-academy-projects-github',
      title: 'Curating Your GitHub Profile & Presenting Academy Projects',
      summary:
        'Package your Academy projects into a cohesive 4-repo portfolio showcase anchored by production-platform, optimize your GitHub profile README, and rehearse the 5-minute interview defense.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Curate 3–4 complementary Academy projects demonstrating progression from foundational ELT to a flagship production platform',
        'Configure a high-signal GitHub Profile README (<username>/<username>) and pinned repositories',
        'Maintain clean Git commit history with Conventional Commits and interactive squashing',
        'Deliver a confident, structured 5-minute architectural defense of your flagship project in live interviews',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Quality Over Quantity: Curating Your Academy Projects

Hiring managers strongly prefer **3 to 4 deeply engineered, complementary repositories** pinned to your GitHub profile over 35 half-finished tutorial repos. Notice how the Academy's project progression gives you a natural, end-to-end engineering narrative:

\`\`\`mermaid
flowchart LR
    P1["1. Ingestion & SQL Craft\napi-to-postgres / ecommerce-analytics-db\n(Idempotent API + Star Schema)"] --> P2["2. Modern ELT & Quality\ntransformation-pipeline / airflow-etl\n(dbt + Airflow + Data Quality Gates)"]
    P2 --> P3["3. Scale & Real-Time\nkafka-realtime / lakehouse\n(Kafka KRaft + Spark + Iceberg)"]
    P3 --> P4["4. Flagship Capstone\nproduction-platform\n(IaC Terraform + CI/CD + Lineage + SLOs)"]
\`\`\`

- **Beginner projects** (\`csv-cleaner\`, \`inventory-db\`, \`json-processing\`, \`api-extraction\`, \`simple-etl\`): Keep as private learning repos or consolidate into a tidy \`de-foundations-labs\` repo so they don't clutter your pinned showcase.
- **Intermediate projects** (\`api-to-postgres\`, \`ecommerce-analytics-db\`, \`transformation-pipeline\`, \`airflow-etl\`, \`dockerized-processing\`, \`data-quality-pipeline\`): Pin 1–2 polished favorites tailored to your target role (for Analytics Engineering roles, pin \`transformation-pipeline\` + \`data-quality-pipeline\`).
- **Advanced & Flagship Capstone (\`production-platform\`, plus \`kafka-realtime\` or \`lakehouse\`):** Pin **\`production-platform\`** in Slot #1! It is your primary interview walkthrough centerpiece.

### Matching Your Capstone to Your Target Level (Track A vs. Track B)
Not every candidate needs to ship a 6-service Kafka/Spark cluster before applying to their first Junior Data Engineer or Analytics Engineer job! Match your primary flagship repo cleanly to your target level:

| Capstone Track | Target Role | Core Stack (8 GB-Safe, $0 Cloud) | Must-Have Proof Signals |
| :--- | :--- | :--- | :--- |
| **Track A — Local Modern ELT Pipeline** | **Junior DE / Analytics Engineer** | Python extractor + Pydantic v2 -> DuckDB / PostgreSQL -> **dbt-core** (staging -> Kimball star schema + SCD2 snapshots + singular/schema tests) -> **Soda Core** -> **Airflow 3.x** \`@asset\` DAG -> Docker + GitHub Actions CI | Explicit grain documented in README, idempotent date-parameterized backfill, green CI running \`pytest\` + \`dbt test\` |
| **Track B — Lakehouse, Streaming & IaC Platform** | **Mid-Level / Platform DE** | **Kafka 4.x KRaft** (or Redpanda) CDC -> **PySpark 4.x** (\`local[2]\`) + **Apache Iceberg** (WAP branching) -> **dbt** Gold marts -> **Terraform/OpenTofu** (targeting LocalStack Hobby / RustFS or AWS Free Plan) -> **OpenLineage** + CI | Documented capacity math, failure-recovery & backfill runbook, 100x scaling FinOps analysis, \`mem_limit\` Compose profiles |

---

## Optimizing Your GitHub Profile Page

GitHub automatically renders a custom intro banner on your profile page when **all three official GitHub conditions** are satisfied:
1. You create a **public** repository whose name **exactly matches your GitHub username** (e.g., \`alex-chen/alex-chen\`).
2. It contains a non-empty \`README.md\` at the root.
3. Keep it **scannable in 10 seconds** — skip bloated auto-generated trophy widgets and flashing GIFs! Include:
   - **1-line role headline:** *"Data Engineer specializing in Python, PostgreSQL, dbt, Apache Iceberg, Airflow, and Terraform."*
   - **Core stack grouped cleanly** (3–4 compact lines).
   - **Featured Projects table** (3–4 rows: Project Link | Problem Solved | Key Tech | Live CI/Demo).
   - **Direct links:** LinkedIn, technical blog/notes (optional), contact email.

### Commit History Hygiene Before Sharing Publicly
Reviewers often click **Commits** to check whether you work like a professional engineer. A history reading \`fix\`, \`fix2\`, \`asdf\`, \`wip\`, \`final final\` hurts credibility. Before showcasing a repo, use \`git rebase -i\` on feature branches and write clear **Conventional Commits** (\`feat(ingest): add exponential backoff for HTTP 429\`, \`test(dbt): enforce unique order_id contract\`, \`docs(readme): add Mermaid architecture and capacity math\`).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m3-l3-q1',
              prompt:
                'Which condition is REQUIRED by GitHub for your special Profile README to appear on your main GitHub profile page?',
              options: [
                'The repository must be named `portfolio` and marked Private',
                'The repository must be **Public**, named identically to your exact GitHub username, and contain a non-empty root `README.md`',
                'You must pay for GitHub Pro',
                'It must contain at least 50 commits',
              ],
              answer: 1,
              explanation:
                'GitHub displays the profile README only when a public repository matching your exact username contains a non-empty root `README.md`.',
              tags: ['github-profile', 'portfolio-credibility'],
            },
          ],
        },
        {
          type: 'text',
          md: `## The 5-Minute Architectural Defense Script

When an interviewer says *"Walk me through a data project you're proud of"*, do **not** read your folder tree file-by-file! Use this exact 5-minute arc on your flagship **\`production-platform\`**:

- **Minute 1 — Business Problem, Scale & Requirements:** *"In \`production-platform\`, I built an end-to-end e-commerce lakehouse unifying daily transactional orders and simulated real-time clickstream telemetry under a 06:00 UTC Gold freshness SLO and strict zero-duplicate financial accuracy."*
- **Minute 2 — Architecture & "Why Not X?" Trade-Offs:** Share your screen on the README Mermaid diagram. Proactively defend two choices: *"I chose Apache Iceberg over raw Parquet on S3 for ACID MERGE upserts and Write-Audit-Publish isolation; I provisioned AWS/LocalStack resources declaratively in modular Terraform rather than ClickOps so environments tear down cleanly with zero billing drift."*
- **Minute 3 — Hardest Engineering Obstacle You Solved:** Pick ONE concrete technical war story from building it — e.g., solving a fan-out join duplicate bug, isolating poison-pill payloads in a DLQ, fixing Spark partition skew, or configuring OpenLineage column-level tracking.
- **Minute 4 — Proof of Quality, Testing & Observability:** Show your green GitHub Actions CI run (\`ruff\`, \`mypy\`, \`pytest\`, \`dbt test\` / Soda contracts) and demonstrate how bad input data fails the gate *before* publishing to Gold.
- **Minute 5 — What Changes at 100x Scale:** *"Today this runs locally on an 8 GB laptop via Docker/LocalStack for $0. At 100x scale (100k events/sec), I would scale Kafka to 32+ partitions, add a ClickHouse hot path for sub-minute funnels, and apply S3 Intelligent-Tiering/Glacier lifecycle rules after 90 days."*

> **Pro tip:** Record a crisp **2-minute silent or narrated screen capture** (GIF or Loom link in README) showing \`docker compose up\` → pipeline execution → green tests → final dashboard/lineage UI. Recruiters and busy directors LOVE a 2-minute visual proof that the system actually runs.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m3-l3-q2',
              prompt:
                'During a 5-minute portfolio project walkthrough in an interview, which presentation approach creates the highest senior engineering signal?',
              options: [
                'Opening every Python file in VS Code and reading import statements line by line',
                'Following a structured arc: Business Problem & SLO -> Mermaid Architecture & Trade-offs -> Hardest Bug Solved -> CI/Test Proof -> What Changes at 100x Scale',
                'Listing every library in `requirements.txt` in alphabetical order',
                'Apologizing that it is "just a personal learning project"',
              ],
              answer: 1,
              explanation:
                'Framing your project around business requirements, deliberate engineering trade-offs, verified quality gates, and scaling foresight mirrors how senior engineers lead real design reviews.',
              tags: ['portfolio-defense', 'interview-communication'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Worked Example: High-Signal GitHub Profile README & Commit Cleanup

### 1. Copy-Paste Profile README Template (\`<username>/<username>/README.md\`)
\`\`\`markdown
### Alex Chen — Data Engineer
Building reliable, cost-aware batch & streaming data platforms with **Python, PostgreSQL, dbt, Apache Iceberg, Airflow, and Terraform**.

**Featured Engineering Projects**
| Project | Problem Solved | Core Stack | Proof |
| :--- | :--- | :--- | :--- |
| [production-platform](https://github.com/alex-chen/production-platform) | End-to-end e-commerce lakehouse with IaC & lineage | Kafka KRaft, Iceberg, dbt, Terraform | CI Passing / 42 tests |
| [kafka-realtime](https://github.com/alex-chen/kafka-realtime) | Sub-5s IoT anomaly detection + cold archive | Kafka 4.x, PySpark Streaming, TimescaleDB | Benchmarked 10k/s |
| [transformation-pipeline](https://github.com/alex-chen/transformation-pipeline) | Kimball star schema + SCD2 analytics marts | DuckDB, dbt-core, Soda Core | 18 data contracts |

[LinkedIn](https://linkedin.com/in/alex-chen) · [Resume PDF](#) · alex@example.com
\`\`\`

### 2. Cleaning Messy Commit History Before Sharing Publicly
Before pinning a repository, inspect \`git log --oneline -n 10\`. If your feature branch shows:
\`\`\`text
a1b2c3d wip
9f8e7d6 fix typo
4c5d6e7 fix tests again
1a2b3c4 add dlq router
\`\`\`
Run \`git rebase -i main\` on your feature branch, mark the messy commits as \`squash\` (or \`fixup\`), and leave one crisp Conventional Commit:
\`\`\`text
feat(ingest): add Pydantic validation and dead-letter queue routing with unit tests
\`\`\`

### 3. Six Tough Follow-Up Questions Interviewers Ask About \`production-platform\`

| Interviewer Question | Crisp Senior Answer |
| :--- | :--- |
| *"Why Apache Iceberg instead of plain Parquet on S3?"* | *"Plain Parquet has no atomic ACID MERGE or snapshot isolation; partial writes corrupt readers and GDPR deletes require brittle manual file rewrites."* |
| *"Why DuckDB/LocalStack locally instead of live AWS?"* | *"Zero-cost deterministic CI and instant iteration on an 8 GB laptop; because IaC is modular Terraform, swapping endpoints targets real AWS cleanly."* |
| *"What happens if step 3 fails halfway through?"* | *"Bronze is immutable, transforms use WAP / atomic partition overwrites parameterized by logical date, so rerunning step 3 yields zero duplicates."* |
| *"How do you know if upstream silently drops a column?"* | *"Pydantic ingestion contracts + Soda schema checks route breaking payloads to the DLQ and halt Gold publish before bad numbers hit BI."* |
| *"How did you verify your SQL models don't fan out?"* | *"Every Gold fact has automated \`unique\` grain tests plus singular reconciliation queries asserting Silver-to-Gold revenue totals match to 0.00."* |
| *"What breaks first at 100x traffic?"* | *"Single-node DuckDB and a 4-partition Kafka topic choke first — I would scale Kafka to 32+ partitions, move heavy joins to Spark/Trino with AQE, and tier S3 after 90 days."* |`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Never Rebase Shared Public Branches After Collaboration',
          md: `Interactive rebasing (\`git rebase -i\`) is fantastic for cleaning up your **local un-pushed feature branch** before opening a PR. Once commits are merged into a shared \`main\` branch that others have pulled, avoid force-pushing rewritten history — prefer clean new atomic commits instead.`,
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-cli-profile-readme',
            title: 'Assemble & Validate Your GitHub Profile README (CLI)',
            prompt: `You are preparing your GitHub profile repository inside \`/home/learner/github-profile\`. Currently there is a cluttered \`draft_notes.txt\` and no \`README.md\`.

Complete the following steps in the shell:
1. Delete the leftover \`draft_notes.txt\` file.
2. Create \`README.md\` containing:
   - A headline mentioning \`Data Engineer\`
   - A Featured Projects heading \`## Featured Projects\`
   - A reference to your flagship \`production-platform\` project
   - Your core stack mentioning \`Python\`, \`SQL\`, and \`Terraform\`
3. Verify your \`README.md\` mentions \`production-platform\` by running \`grep production-platform README.md\` (so it appears in session output).`,
            cwd: '/home/learner/github-profile',
            fs: {
              '/home/learner/github-profile/draft_notes.txt': 'todo: clean this up later\n',
            },
            starter: `# Remove draft_notes.txt, build a concise README.md, and verify with grep
ls -la
`,
            hints: [
              'Delete the draft file with `rm draft_notes.txt`.',
              'Write clean lines to `README.md` using `echo "# Alex Chen - Data Engineer" > README.md`, then append lines with `>> README.md` for core stack (`Python, SQL, dbt, Airflow, Terraform`) and `## Featured Projects` + `production-platform`.',
              'Finish by running `grep production-platform README.md` so the verification output confirms the flagship link is present.',
            ],
            solution: `rm draft_notes.txt
echo "# Data Engineer Portfolio" > README.md
echo "Core Stack: Python, SQL, dbt, Apache Iceberg, Airflow, Terraform" >> README.md
echo "## Featured Projects" >> README.md
echo "- production-platform: End-to-end cloud lakehouse with Terraform, CI/CD, and OpenLineage" >> README.md
grep production-platform README.md`,
            solutionExplanation:
              'A crisp profile README takes 10 seconds to read, removes clutter (`draft_notes.txt`), highlights your focused core stack, and points immediately to your flagship `production-platform` capstone.',
            difficulty: 'beginner',
            tags: ['github-profile', 'readme-design'],
            kind: 'cli',
            checks: [
              {
                type: 'fileMissing',
                name: 'Clutter draft_notes.txt removed',
                path: '/home/learner/github-profile/draft_notes.txt',
              },
              {
                type: 'fileExists',
                name: 'Profile README.md created',
                path: '/home/learner/github-profile/README.md',
              },
              {
                type: 'fileContains',
                name: 'README includes Data Engineer positioning',
                path: '/home/learner/github-profile/README.md',
                text: 'Data Engineer',
              },
              {
                type: 'fileContains',
                name: 'README includes Featured Projects section',
                path: '/home/learner/github-profile/README.md',
                text: '## Featured Projects',
              },
              {
                type: 'fileContains',
                name: 'README highlights production-platform flagship',
                path: '/home/learner/github-profile/README.md',
                text: 'production-platform',
              },
              {
                type: 'fileContains',
                name: 'README lists core stack (Python)',
                path: '/home/learner/github-profile/README.md',
                text: 'Python',
              },
              {
                type: 'outputContains',
                name: 'Verified README via grep output',
                text: 'production-platform',
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Pinning 6 disconnected beginner tutorial repos instead of 3–4 cohesive, tested engineering projects culminating in `production-platform`.',
        'Leaving messy `wip`, `test123`, `fix typo` commit messages across a showcase repository.',
        'Presenting a portfolio project by reading code line-by-line instead of leading with problem, architecture, trade-offs, and test proof.',
      ],
      troubleshooting: [
        {
          problem: 'Your profile README repo exists, but GitHub still does not display it on your profile.',
          fix: 'Verify all three rules: repository visibility is **Public** (not Private), repo name matches your GitHub username character-for-character, and `README.md` is at the root and non-empty.',
        },
      ],
      references: [
        {
          title: 'GitHub Docs — Managing Your Profile README',
          url: 'https://docs.github.com/en/account-and-profile/how-tos/profile-customization/managing-your-profile-readme',
          publisher: 'GitHub',
        },
        {
          title: 'GitHub Docs — Pinning Items to Your Profile',
          url: 'https://docs.github.com/en/account-and-profile/how-tos/profile-customization/pinning-items-to-your-profile',
          publisher: 'GitHub',
        },
        {
          title: 'Pro Git Book — Rewriting History (Interactive Rebase)',
          url: 'https://git-scm.com/book/en/v2/Git-Tools-Rewriting-History',
          publisher: 'Git Project',
        },
      ],
    },
  ],

  /* ================================================================ */
  /* MODULE 3 QUIZ (10 Mixed Questions)                               */
  /* ================================================================ */
  quiz: [
    {
      kind: 'mcq',
      id: 'p9-m3-quiz-q1',
      prompt:
        'Why do hiring managers reject most static-CSV Jupyter notebook repositories during initial portfolio screening?',
      options: [
        'Python notebooks cannot run on Linux',
        'They lack real production signals: messy/live ingestion, modular code, automated tests/data quality gates, orchestration, and failure handling',
        'Hiring managers only hire Java developers',
        'CSV files cannot be opened in Pandas',
      ],
      answer: 1,
      explanation:
        'Real data engineering is about building repeatable, tested, observable pipelines — not one-off manual notebook scripts over clean static CSVs.',
      tags: ['portfolio-credibility'],
    },
    {
      kind: 'mcq',
      id: 'p9-m3-quiz-q2',
      prompt:
        'Which item should **NEVER** be committed to a public GitHub repository?',
      options: [
        '`.env.example` with dummy placeholder values',
        '`.github/workflows/ci.yml`',
        '`.env` containing real API tokens and `terraform.tfstate` containing infrastructure secrets',
        'A Mermaid architecture diagram inside `README.md`',
      ],
      answer: 2,
      explanation:
        'Both `.env` and `terraform.tfstate` frequently hold plaintext credentials and tokens. Always ignore them in `.gitignore` and provide a sanitized `.env.example`.',
      tags: ['git-hygiene', 'security-secrets'],
    },
    {
      kind: 'truefalse',
      id: 'p9-m3-quiz-q3',
      prompt:
        'Public repositories on GitHub receive free GitHub Actions CI minutes for standard Ubuntu runners, enabling live automated lint and pytest badges at $0 cost.',
      answer: true,
      explanation:
        'True. Public GitHub repositories get free standard Linux runner minutes, so there is zero cost excuse for shipping a portfolio repo without automated CI.',
      tags: ['ci-cd-badges', 'github-actions'],
    },
    {
      kind: 'fill',
      id: 'p9-m3-quiz-q4',
      prompt:
        'To enable a GitHub Profile README for user `maria-de`, you must create a public repository named ___ containing a non-empty root `README.md`.',
      answers: [['maria-de']],
      explanation:
        'The special profile repository must match your exact GitHub username (`maria-de`).',
      tags: ['github-profile'],
    },
    {
      kind: 'mcq',
      id: 'p9-m3-quiz-q5',
      prompt:
        'What makes a "Why Not X?" trade-offs section in your `README.md` so persuasive to technical interviewers?',
      options: [
        'It makes the README longer so ATS picks up extra keywords',
        'It proves you made deliberate architectural choices grounded in scale, latency, and cost rather than blindly copying a tutorial stack',
        'It proves you know how to criticize open-source maintainers',
        'It replaces the need for automated unit tests',
      ],
      answer: 1,
      explanation:
        'Articulating why DuckDB beat Spark at 5 GB/day (or why Iceberg beat raw Parquet for ACID merges) demonstrates genuine systems engineering judgment.',
      tags: ['readme-design', 'portfolio-credibility'],
    },
    {
      kind: 'mcq',
      id: 'p9-m3-quiz-q6',
      prompt:
        'In the 5-Minute Architectural Defense Script, what should you cover in **Minute 5**?',
      options: [
        'Reading your `Makefile` targets aloud',
        'Lessons learned, cost trade-offs, and what specific components you would redesign at 100x scale',
        'Explaining how to install Python on macOS',
        'Asking the interviewer to clone your repo and fix a bug',
      ],
      answer: 1,
      explanation:
        'Closing with honest trade-offs and concrete 100x scaling adjustments (partitioning, hot serving tier, storage lifecycle tiering) leaves interviewers with a strong senior impression.',
      tags: ['portfolio-defense'],
    },
    {
      kind: 'truefalse',
      id: 'p9-m3-quiz-q7',
      prompt:
        'Adding a `.gitignore` entry for `.env` automatically removes an already-committed `.env` file from Git tracking and history.',
      answer: false,
      explanation:
        'False. `.gitignore` only prevents untracked files from being added. Tracked files require `git rm --cached`, and any leaked secrets in public history must be revoked/rotated immediately.',
      tags: ['git-hygiene'],
    },
    {
      kind: 'mcq',
      id: 'p9-m3-quiz-q8',
      prompt:
        'Which commit message follows the **Conventional Commits** specification cleanly?',
      options: [
        '`updated files again final v2`',
        '`feat(ingest): route invalid webhook payloads to dead-letter queue`',
        '`fixed stuff`',
        '`commit 14`',
      ],
      answer: 1,
      explanation:
        'Conventional Commits follow `<type>(<optional scope>): <clear imperative description>` (`feat`, `fix`, `test`, `docs`, `refactor`, `chore`), producing a readable engineering history.',
      tags: ['git-hygiene'],
    },
    {
      kind: 'mcq',
      id: 'p9-m3-quiz-q9',
      prompt:
        'How should you design local reproducibility for a portfolio repo when reviewers might run it on an Apple Silicon Mac or an 8 GB Linux laptop?',
      options: [
        'Require a paid AWS account and hardcode your personal S3 bucket name',
        'Provide a single-command local mode (`docker compose up` with LocalStack Hobby / RustFS or DuckDB + synthetic seed data) with memory limits and a clean teardown command',
        'Tell reviewers to manually download 12 datasets from private links',
        'Only support x86-64 Windows PowerShell',
      ],
      answer: 1,
      explanation:
        'Local-first reproducibility with zero paid cloud dependencies lets anyone verify your pipeline and tests in minutes on macOS or Linux.',
      tags: ['portfolio-credibility'],
    },
    {
      kind: 'fill',
      id: 'p9-m3-quiz-q10',
      prompt:
        'To include a live workflow status badge for `.github/workflows/ci.yml`, GitHub serves the SVG image from `/actions/workflows/ci.yml/___`.',
      answers: [['badge.svg']],
      explanation:
        'GitHub serves live workflow badges at `https://github.com/<OWNER>/<REPO>/actions/workflows/<FILENAME>.yml/badge.svg`.',
      tags: ['ci-cd-badges', 'github-actions'],
    },
  ],

  /* ================================================================ */
  /* MODULE 3 ASSIGNMENT                                              */
  /* ================================================================ */
  assignment: {
    title: 'Prepare Your Flagship `production-platform` Release Layout',
    md: `### Deliverable
1. **Live GitHub Portfolio Audit:** Apply Lesson 1–3 to your real \`production-platform\` repository (and 2–3 supporting Academy projects):
   - Add an 8-section engineering \`README.md\` with a Mermaid diagram, "Why Not X?" trade-offs, and macOS/Linux Quickstart.
   - Wire \`.github/workflows/ci.yml\` running \`ruff\`, \`mypy\`, and \`pytest\`, and embed the live passing badge.
   - Pin your top 4 repos and publish your \`<username>/<username>\` Profile README.
   - Practice your 5-minute architectural defense script out loud with a timer.
2. **Release-Readiness CLI Lab (Graded Below):** Assemble the standard release layout for \`production-platform\` in the virtual shell, including CI config, Architecture doc, \`.gitignore\`, and an executable verification script.`,
    exercise: {
      id: 'p9-assign-m3-release-prep',
      title: 'Scaffold Release-Ready `production-platform` Repository Structure',
      prompt: `Prepare \`/home/learner/production-platform\` for public release:
1. Create directories \`docs\`, \`scripts\`, and \`.github/workflows\`.
2. Create \`docs/ARCHITECTURE.md\` containing \`flowchart LR\`.
3. Create \`.github/workflows/ci.yml\` containing \`pytest\` and \`ruff\`.
4. Create \`.gitignore\` containing \`.env\` and \`terraform.tfstate\`.
5. Create \`scripts/verify.sh\` containing \`pytest -q\` and make it executable with mode \`755\` (\`rwxr-xr-x\`).`,
      cwd: '/home/learner/production-platform',
      fs: {
        '/home/learner/production-platform/README.md': '# production-platform\n',
      },
      starter: `# Create docs, CI workflow, .gitignore, and executable scripts/verify.sh
ls -la
`,
      hints: [
        'Create directories with `mkdir -p docs scripts .github/workflows`.',
        'Write `docs/ARCHITECTURE.md`, `.github/workflows/ci.yml`, `.gitignore`, and `scripts/verify.sh` using `echo "..." > <path>` and `>>`.',
        'Set executable permissions cleanly with `chmod 755 scripts/verify.sh`.',
      ],
      solution: `mkdir -p docs scripts .github/workflows
echo "flowchart LR" > docs/ARCHITECTURE.md
echo "run: ruff check . && pytest -q" > .github/workflows/ci.yml
echo ".env" > .gitignore
echo "terraform.tfstate" >> .gitignore
echo "pytest -q" > scripts/verify.sh
chmod 755 scripts/verify.sh`,
      solutionExplanation:
        'Organizing architecture docs, automated CI, secret/state exclusions (`.env` and `terraform.tfstate`), and a single executable verification script (`scripts/verify.sh`) gives reviewers a clean, predictable production repository layout.',
      difficulty: 'beginner',
      tags: ['portfolio-credibility', 'ci-cd-badges', 'git-hygiene'],
      kind: 'cli',
      checks: [
        {
          type: 'fileContains',
          name: 'docs/ARCHITECTURE.md includes Mermaid flowchart',
          path: '/home/learner/production-platform/docs/ARCHITECTURE.md',
          text: 'flowchart LR',
        },
        {
          type: 'fileContains',
          name: 'CI workflow runs pytest',
          path: '/home/learner/production-platform/.github/workflows/ci.yml',
          text: 'pytest',
        },
        {
          type: 'fileContains',
          name: 'CI workflow runs ruff',
          path: '/home/learner/production-platform/.github/workflows/ci.yml',
          text: 'ruff',
        },
        {
          type: 'fileContains',
          name: '.gitignore excludes .env',
          path: '/home/learner/production-platform/.gitignore',
          text: '.env',
        },
        {
          type: 'fileContains',
          name: '.gitignore excludes terraform.tfstate',
          path: '/home/learner/production-platform/.gitignore',
          text: 'terraform.tfstate',
        },
        {
          type: 'fileContains',
          name: 'scripts/verify.sh runs pytest',
          path: '/home/learner/production-platform/scripts/verify.sh',
          text: 'pytest -q',
        },
        {
          type: 'mode',
          name: 'scripts/verify.sh has executable 755 permissions',
          path: '/home/learner/production-platform/scripts/verify.sh',
          mode: 'rwxr-xr-x',
        },
      ],
    },
  },
};
