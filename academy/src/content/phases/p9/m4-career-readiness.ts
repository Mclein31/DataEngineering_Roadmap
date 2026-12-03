import type { Module } from '../../types';

export const m4CareerReadiness: Module = {
  id: 'p9-m4-career-readiness',
  title: 'Resume, Job Search, Certifications & Job Readiness',
  summary:
    'Translate your technical projects into high-signal resumes, production STAR behavioral stories, a metric-driven job search funnel, a smart free-first certification sequence, a 30-point verified readiness audit, and a sustainable post-academy growth plan.',
  objectives: [
    'Write crisp Impact + Scale + Tech resume bullets and a grouped technical skills taxonomy that pass the 30-second hiring manager skim',
    'Deliver structured STAR+L behavioral stories covering production incidents, performance/cost wins, technical disagreements, and ownership',
    'Run a disciplined, funnel-tracked job search targeting the right DE track (Analytics, Core DE, Platform, or AI Data Infra) with warm outreach and take-home strategy',
    'Sequence free skill badges first and optional paid proctored certifications second based on target cloud demand while avoiding retired exam codes',
    'Verify command of all 30 Data Engineering job-readiness checkpoints through a 30-question diagnostic self-assessment and prioritize any remaining study gaps',
  ],
  lessons: [
    /* ================================================================ */
    /* LESSON 1: Writing a High-Signal Data Engineering Resume          */
    /* ================================================================ */
    {
      id: 'p9-m4-l1-de-resume-craft',
      title: 'Writing a High-Signal Data Engineering Resume',
      summary:
        'Replace passive task lists and tool soup with quantified Impact + Scale + Tech bullets, strategic skills grouping, and ATS-clean formatting tailored to modern DE hiring managers.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Transform weak task-oriented bullets into quantified Impact + Scale + Tech engineering statements',
        'Write honest, high-signal project bullets as a junior or career-changer without fabricating production metrics',
        'Organize technical skills into scannable architectural categories instead of a 30-tool alphabetical wall',
        'Adapt a single core resume for Analytics Engineer, Core Data Engineer, and Data Platform roles cleanly',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Resumes Get Rejected in 10 Seconds (And How to Beat the Filter)

Recruiters spend roughly **6 to 10 seconds** scanning a resume to verify baseline role fit, and hiring managers spend **30 seconds** searching for three concrete signals:
1. **Engineering ownership:** Did you build reliable systems, or just follow tutorials and run ad-hoc SQL?
2. **Scale and constraints:** Did you handle real volume, SLAs, messy schemas, or cloud cost limits?
3. **Reliability and testing:** Did you ship tests, observability, and idempotency — not just "moved CSV A to table B"?

\`\`\`mermaid
flowchart LR
    ATS["1. ATS Parse (2s)\nSingle-column text, clear headings"] --> Rec["2. Recruiter Skim (10s)\n2-line summary + grouped core stack"]
    Rec --> HM["3. Hiring Manager (30s)\nImpact + Scale + Tech bullets + GitHub"]
    HM --> Screen["4. Technical Screen Invite"]
\`\`\`

---

## The Impact + Scale + Tech Formula

Every strong Data Engineering bullet answers three questions in **under 30 words**:

> **[Strong Action Verb] + [What You Built/Fixed] + [Scale / Constraint] + [Measurable Outcome] + [Tech Stack]**

### Six Before → After Rewrites

| Weak Bullet (Rejected) | High-Signal DE Bullet (Gets Interviews) |
| :--- | :--- |
| *"Built ETL pipelines using Python and Airflow."* | *"Rebuilt 4 nightly batch pipelines into idempotent incremental loads in Python, dbt, and Airflow, cutting warehouse compute cost by 35% and reducing SLA runtime from 5.5h to 40m."* |
| *"Responsible for writing SQL queries for analytics."* | *"Modeled a 12-table Kimball star schema (including SCD Type 2 customer history) in PostgreSQL and dbt, eliminating duplicate revenue fan-out across 18 executive dashboards."* |
| *"Worked on Spark jobs and fixed bugs."* | *"Resolved join skew and disk spills on a 2 TB/day PySpark clickstream job via key salting and AQE tuning, reducing cluster size from 32 to 12 nodes (~$4.2k/mo savings)."* |
| *"Did data quality checks on incoming files."* | *"Enforced Pydantic v2 ingestion contracts and Soda Core data tests in GitHub Actions CI, routing malformed webhooks to a DLQ and cutting silent schema-drift incidents to zero."* |
| *"Built a personal data engineering project on GitHub."* *(Junior/Portfolio)* | *"Architected an end-to-end cloud lakehouse (Kafka KRaft, PySpark, Apache Iceberg, Terraform) processing 10k simulated events/sec locally with 88% pytest coverage and OpenLineage column tracking."* |
| *"Helped clean spreadsheets as a business analyst."* *(Career-Changer)* | *"Automated weekly 400k-row CSV reconciliation across 6 regional sheets using Python and DuckDB, cutting manual reporting effort from 6 hours/week to 45 seconds with automated balance checks."* |

### A Bullet Gets Strong in Three Passes

Most weak bullets are not wrong, only unfinished. Watch one improve:

| Pass | Bullet | What an interviewer can still ask |
| :--- | :--- | :--- |
| 1 | *"Improved the nightly sales pipeline."* | Improved how, by how much, on what? (Nothing to hold on to) |
| 2 | *"Cut nightly sales pipeline runtime from 5.5h to 40m."* | Good outcome, but *how*, and on how much data? |
| 3 | *"Cut a 12M-row nightly sales load from 5.5h to 40m, replacing full reloads with an incremental dbt model (3-day lookback) on PostgreSQL and Airflow."* | Specific enough that the next question is a real conversation about incremental design |

Pass 2 adds the **outcome**, pass 3 adds the **mechanism and scale**. The mechanism matters most: it is the part nobody can copy from a template, and it is the thread an interviewer pulls ("why a 3-day lookback?") to find out whether you did the work.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m4-l1-q1',
              prompt:
                'Which resume bullet best follows the **Impact + Scale + Tech** formula for a Data Engineering role?',
              options: [
                'Responsible for helping the team maintain SQL scripts and Python pipelines every day.',
                'Used Kafka, Spark, Flink, Snowflake, BigQuery, Airflow, dbt, Docker, and Kubernetes for data engineering.',
                'Replaced full-table nightly refreshes with idempotent `MERGE` incremental loads in dbt and PostgreSQL across 40M order rows, cutting refresh time from 90m to 8m and reducing compute spend by 42%.',
                'Passionate about big data and eager to learn distributed systems in a fast-paced team.',
              ],
              answer: 2,
              explanation:
                'Option C starts with a crisp engineering action verb, names the scale (40M rows), quantifies two outcomes (90m -> 8m runtime and 42% cost drop), and grounds them in concrete technology (dbt, PostgreSQL, idempotent MERGE).',
              tags: ['resume-craft'],
            },
          ],
        },
        {
          type: 'text',
          md: `**Golden Rule on Honesty:** Never invent fake company metrics! For portfolio projects, state honest, **verifiable benchmark numbers** you actually measured (e.g., *"benchmarked at 10,000 events/sec in Docker"*, *"reduces 500 MB JSONL parsing peak RAM from 2.1 GB to 38 MB via streaming generators"*, *"92% pytest coverage + 18 dbt contract tests"*). Interviewers will ask *"How did you measure that?"* — and honest benchmarks turn that question into an instant win.

### Where Honest Numbers Come From (Even Without a Production Job)

"I do not have metrics" is almost always "I never looked". Each claim has a place to read it from, and for a portfolio project you can generate the same evidence on purpose:

| You want to claim | Where the real number lives |
| :--- | :--- |
| Runtime before/after | Orchestrator run history (task durations over the last 30 runs, so you quote a median, not your best run); for SQL, \`EXPLAIN (ANALYZE, BUFFERS)\` timings |
| Data volume | \`SELECT COUNT(*)\`, \`pg_total_relation_size('table')\`, or the file sizes in object storage |
| Cost | The warehouse's own billing or query-history views (credits or bytes billed per day before vs. after) |
| Reliability | Incident or pager history: failed runs or late deliveries per quarter, before vs. after the change |
| Adoption / impact | Number of dashboards, downstream models or teams reading the table; hours of manual work removed |

Three rules keep the numbers defensible. **Mark estimates as estimates** (\`~35%\`, "about 6 hours/week") instead of rounding up. **Say what the baseline was**: "cut by 40%" means nothing unless you can say 40% of what, measured how. **Use relative change for confidential figures**: if your employer's revenue or customer counts are private, "reduced compute cost by 35%" is shareable where "$41,200/month" is not.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p9-m4-l1-q2',
              prompt:
                'If you do not yet have formal Data Engineer work experience, you should benchmark your portfolio projects honestly (e.g., throughput, RAM reduction, test coverage) rather than leaving bullets unquantified or inventing fake production numbers.',
              answer: true,
              explanation:
                'True. Real measured engineering benchmarks (peak RAM reduction with generators, rows/sec throughput, automated test counts) demonstrate engineering rigor and stand up confidently to follow-up interview probing.',
              tags: ['resume-craft', 'portfolio-credibility'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Strategic Skills Grouping & Punchy 2-Line Summary

### Stop Writing Buzzword Summaries
- **Bad:** *"Passionate, results-driven team player seeking a challenging opportunity to leverage my synergy and data skills."*
- **Good (2 lines max):** *"Data Engineer specializing in Python, PostgreSQL, dbt, Apache Iceberg, and Airflow. Focused on idempotent ELT architectures, automated data quality gates, and FinOps cost optimization."*

### Group Your Skills Logically (Never an Alphabetical Wall of 30 Tools)
Only list tools you can confidently write code or explain architecture trade-offs for **on a whiteboard tomorrow**:
- **Languages:** Python (3.12, typing, pytest), SQL (PostgreSQL, window functions, query tuning), Bash
- **Transformation & Modeling:** dbt-core, DuckDB, Polars, Dimensional Modeling (Kimball, SCD2)
- **Distributed & Streaming:** Apache Spark (PySpark, AQE), Apache Kafka (KRaft), Apache Iceberg
- **Orchestration & Quality:** Apache Airflow 3.x, Pydantic v2, Soda Core, OpenLineage
- **Cloud & Infrastructure:** AWS (IAM, S3, Glue, Athena), Terraform, Docker, GitHub Actions

### ATS Hygiene Rules
- **One page** for 0–6 years of experience (two pages max only for 7+ years of deep relevant experience).
- **Single-column layout** (no multi-column tables, skill-bar graphics, icons, or headshots that scramble ATS text parsers).
- **Clickable top-bar links:** GitHub profile, LinkedIn, email, city/timezone — make your flagship \`production-platform\` repo one click away.
- **Test what the parser sees:** export a text-based PDF (not a scan or screenshot), open it, select all, and paste into a plain-text editor. If columns interleave, dates detach from jobs, or bullets turn into odd symbols, an ATS will read it the same way. This two-minute check catches more problems than any "ATS score" website.

---

## Worked Example: 1-Page ATS-Clean Data Engineer Resume Wireframe

Notice how every single inch earns its space — zero decorative sidebar, zero wasted objective statement, high technical density:

\`\`\`text
ALEX CHEN
Seattle, WA (Open to Remote) | alex@example.com | github.com/alex-chen | linkedin.com/in/alex-chen

SUMMARY
Data Engineer specializing in Python, PostgreSQL, dbt, Apache Iceberg, and Airflow. Focused on
idempotent ELT architectures, automated data quality contracts, and cloud warehouse cost optimization.

TECHNICAL SKILLS
- Languages: Python (3.12, typing, pytest), SQL (PostgreSQL, Window Functions, Query Tuning), Bash
- Modeling & ELT: dbt-core, DuckDB, Polars, Dimensional Modeling (Kimball Star Schema, SCD Type 2)
- Distributed & Streaming: Apache Spark (PySpark, AQE), Apache Kafka (KRaft), Apache Iceberg
- Orchestration & Quality: Apache Airflow 3.x, Pydantic v2, Soda Core, OpenLineage
- Cloud & Infra: AWS (IAM, S3, Glue, Athena), Terraform, Docker, GitHub Actions CI/CD

EXPERIENCE / SELECTED PRODUCTION PROJECTS
Production Cloud Lakehouse Platform (github.com/alex-chen/production-platform)        2026
- Architected an end-to-end batch + streaming lakehouse (Kafka KRaft, PySpark, Iceberg, dbt, Terraform)
  sustaining 10k simulated events/sec locally with Write-Audit-Publish isolation and OpenLineage.
- Eliminated duplicate order fan-out and silent schema drift by enforcing Pydantic v2 contracts, DLQ
  routing, and 42 automated pytest/dbt assertions running in GitHub Actions CI (<55s runtime).
- Reduced local/CI memory footprint by 80% (under 512 MB) via streaming Python generators and DuckDB.

(Previous Technical / Analytical Role — 3-4 Impact + Scale + Tech bullets highlighting automation,
SQL modeling, reliability, stakeholder impact, and measurable hours/dollars saved)

EDUCATION & CERTIFICATIONS
B.S. Computer Science (or Degree/Relevant Coursework) | AWS Certified Data Engineer - Associate (if earned)
\`\`\`

### Tailoring One Core Resume Across Three DE Tracks in 5 Minutes
Keep one master resume and maintain **2 lightweight variants** by swapping only your 2-line Summary and the order of your top 2 bullets/projects:
- **Applying for Analytics Engineer:** Lead with dbt-core, Kimball Star Schema/SCD2, SQL query tuning, stakeholder metric governance, and pin \`transformation-pipeline\` + \`data-quality-pipeline\`.
- **Applying for Core / Product DE:** Lead with Python, SQL, Airflow orchestration, idempotent ingestion, and \`production-platform\`.
- **Applying for Data Platform / Infra DE:** Lead with Kafka KRaft, PySpark/AQE, Apache Iceberg, Terraform IaC, Docker/CI, and FinOps cost optimization.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Common Trap: Listing Tools You Cannot Defend on a Whiteboard',
          md: `Every keyword on your resume is an explicit invitation for the interviewer to grill you on it. If you list \`Kubernetes\` or \`Apache Flink\` because you skimmed a blog post, a 60-second probe will expose the gap and undermine trust in everything else you *do* know deeply. Keep your skills list 100% honest and sharp.`,
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-resume-bullet-scorer',
            title: 'Data Engineer Resume Bullet Quality Scorer',
            prompt: `Implement \`score_resume_bullets(bullets)\` in Python to audit a list of resume bullet strings against four high-signal DE rules:

For each bullet string, compute:
1. \`strong_verb\`: \`True\` if the first whitespace-delimited word (lowercased, stripped of punctuation) is NOT in \`{"responsible", "helped", "worked", "assisted", "used", "did", "was"}\`.
2. \`has_metric\`: \`True\` if the bullet contains at least one digit (\`0-9\`) — indicating scale, latency, percentage, count, or dollar impact.
3. \`concise\`: \`True\` if the word count is between \`8\` and \`32\` words inclusive.
4. \`mentions_tech\`: \`True\` if the lowercased bullet contains at least one core DE technology keyword from \`{"python", "sql", "postgresql", "postgres", "dbt", "spark", "pyspark", "kafka", "airflow", "iceberg", "duckdb", "terraform", "docker", "aws", "bigquery", "snowflake", "pytest", "pydantic", "soda"}\`.

Score each bullet \`0..4\` (1 point per passing check) and return:
\`\`\`python
{
  "results": [
    {"bullet": str, "score": int, "passed": bool, "missing": sorted_list_of_failed_rule_names},
    ...
  ],
  "avg_score": float  # rounded to 2 decimals; 0.0 if bullets is empty
}
\`\`\`
A bullet has \`"passed": True\` only if \`score == 4\`.`,
            starter: `import re

WEAK_OPENERS = {"responsible", "helped", "worked", "assisted", "used", "did", "was"}
DE_TECH = {
    "python", "sql", "postgresql", "postgres", "dbt", "spark", "pyspark",
    "kafka", "airflow", "iceberg", "duckdb", "terraform", "docker",
    "aws", "bigquery", "snowflake", "pytest", "pydantic", "soda",
}

def score_resume_bullets(bullets: list[str]) -> dict:
    # TODO: evaluate each bullet on strong_verb, has_metric, concise, and mentions_tech
    return {"results": [], "avg_score": 0.0}
`,
            hints: [
              'Split each bullet into words with `words = bullet.strip().split()`. Extract the normalized first word via `re.sub(r"[^a-z]", "", words[0].lower())` (if `words` is non-empty).',
              'Check `has_metric = bool(re.search(r"\\d", bullet))` and `concise = 8 <= len(words) <= 32`.',
              'Extract lowercased alphabetic tokens with `tokens = set(re.findall(r"[a-z0-9]+", bullet.lower()))` and check `mentions_tech = bool(tokens & DE_TECH)`.',
            ],
            solution: `import re

WEAK_OPENERS = {"responsible", "helped", "worked", "assisted", "used", "did", "was"}
DE_TECH = {
    "python", "sql", "postgresql", "postgres", "dbt", "spark", "pyspark",
    "kafka", "airflow", "iceberg", "duckdb", "terraform", "docker",
    "aws", "bigquery", "snowflake", "pytest", "pydantic", "soda",
}

def score_resume_bullets(bullets: list[str]) -> dict:
    results: list[dict] = []
    for b in bullets:
        words = b.strip().split()
        first = re.sub(r"[^a-z]", "", words[0].lower()) if words else ""
        tokens = set(re.findall(r"[a-z0-9]+", b.lower()))

        checks = {
            "strong_verb": bool(first) and first not in WEAK_OPENERS,
            "has_metric": bool(re.search(r"\\d", b)),
            "concise": 8 <= len(words) <= 32,
            "mentions_tech": bool(tokens & DE_TECH),
        }
        score = sum(1 for ok in checks.values() if ok)
        missing = sorted(name for name, ok in checks.items() if not ok)
        results.append({
            "bullet": b,
            "score": score,
            "passed": score == 4,
            "missing": missing,
        })

    avg = round(sum(r["score"] for r in results) / len(results), 2) if results else 0.0
    return {"results": results, "avg_score": avg}
`,
            solutionExplanation:
              'Tokenizing with `re.findall(r"[a-z0-9]+", b.lower())` cleanly matches technology keywords even when adjacent to commas or parentheses (e.g., `(PySpark, Iceberg)`), giving immediate automated feedback on passive openers or unquantified bullets.',
            difficulty: 'beginner',
            tags: ['resume-craft', 'python-regex'],
            kind: 'python',
            tests: [
              {
                name: 'Distinguishes strong quantified DE bullets from weak task bullets',
                code: `bullets = [
    "Rebuilt 4 nightly pipelines into idempotent incremental loads in Python and dbt, cutting compute cost by 35%.",
    "Responsible for helping with daily data tasks.",
    "Optimized PySpark joins.",
]
res = score_resume_bullets(bullets)
assert res["results"][0]["score"] == 4 and res["results"][0]["passed"] is True
assert res["results"][1]["score"] == 0 and res["results"][1]["missing"] == ["concise", "has_metric", "mentions_tech", "strong_verb"], f"Got {res['results'][1]}"
assert res["results"][2]["score"] == 2 and res["results"][2]["missing"] == ["concise", "has_metric"], f"Got {res['results'][2]}"
assert res["avg_score"] == 2.0`,
              },
              {
                name: 'Handles empty list safely',
                code: `assert score_resume_bullets([]) == {"results": [], "avg_score": 0.0}`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Listing 35 buzzword technologies in an alphabetical wall including tools you only watched a 10-minute video on.',
        'Writing passive bullets starting with "Responsible for", "Assisted with", or "Worked on" without scale or measurable outcomes.',
        'Using multi-column graphic resume templates that scramble ATS text extraction.',
      ],
      troubleshooting: [
        {
          problem: 'You are submitting applications but getting zero recruiter callbacks.',
          fix: 'Run a 30-second skim audit: cut to 1 clean single-column page, rewrite every bullet to Impact + Scale + Tech, place a clickable GitHub link to your flagship `production-platform` at the top, and align your grouped skills block with the exact track you are targeting.',
        },
      ],
      references: [
        {
          title: 'Stack Overflow Developer Survey — Technology & Database Benchmarks',
          url: 'https://survey.stackoverflow.co/',
          publisher: 'Stack Overflow',
        },
        {
          title: 'GitHub Docs — Managing Your Profile README',
          url: 'https://docs.github.com/en/account-and-profile/how-tos/profile-customization/managing-your-profile-readme',
          publisher: 'GitHub',
        },
        {
          title: 'PostgreSQL Documentation — Using EXPLAIN (ANALYZE, BUFFERS)',
          url: 'https://www.postgresql.org/docs/current/using-explain.html',
          publisher: 'PostgreSQL Global Development Group',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 2: STAR+L Stories & Behavioral Interviews                 */
    /* ================================================================ */
    {
      id: 'p9-m4-l2-star-behavioral-interviews',
      title: 'Behavioral Interviews & Production STAR+L Stories',
      summary:
        'Master the STAR+L storytelling structure for hiring manager and cross-functional rounds with five production-ready data engineering story blueprints and high-signal questions to ask back.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Pace behavioral responses cleanly using STAR+L (Situation 15%, Task 10%, Action 50%, Result 15%, Lesson/Prevention 10%) in 2–3 minutes',
        'Prepare five versatile DE stories covering silent schema drift, performance/cost tuning, technical disagreement, stakeholder ambiguity, and owning a mistake',
        'Avoid the top behavioral red flags (hiding behind "we", blaming upstream teams, skipping systemic prevention)',
        'Evaluate prospective data teams using targeted reverse-interview questions about testing, on-call health, and data ownership',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Behavioral Rounds Decide Hiring Levels (and Rejections)

Two candidates pass the SQL and System Design rounds with identical scores. One gets leveled as Mid-level with an enthusiastic "Strong Hire"; the other gets rejected. Why? **The Behavioral / Hiring Manager round tests whether teammates actually want to carry an on-call pager with you.**

Interviewers look for four traits:
1. **Individual ownership ("I", not vague "we"):** Clearly state *your* specific diagnostic and coding actions.
2. **Blameless systems thinking:** When upstream teams break your pipeline, do you complain about them — or build automated contracts and DLQs?
3. **Pragmatic trade-offs:** Can you disagree constructively with benchmarks rather than ego?
4. **Honest self-reflection:** When you cause a bug, do you own it fast, fix it cleanly, and install guardrails?

### The STAR+L Pacing Model (Target: 2 to 3 Minutes Total)

\`\`\`mermaid
flowchart LR
    S["Situation (20s / 15%)\nContext & stakes"] --> T["Task (15s / 10%)\nYour exact goal & SLA"]
    T --> A["Action (75s / 50%)\nYOUR technical steps & trade-offs"]
    A --> R["Result (25s / 15%)\nQuantified outcome"]
    R --> L["Lesson / Prevention (15s / 10%)\nSystemic guardrail installed"]
\`\`\`

Spend **half your speaking time on Action** — that is where your real engineering depth shines!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m4-l2-q2',
              prompt:
                'In a 2.5-minute STAR+L behavioral answer, which section should receive the **largest share (~50%)** of your speaking time?',
              options: [
                'Situation (background history of the company)',
                'Action (your specific diagnostic steps, design trade-offs, and technical implementation)',
                'Listing every team member\'s job title',
                'Apologies for minor imperfections',
              ],
              answer: 1,
              explanation:
                'Spending too long on Situation leaves no time for the concrete technical actions that actually prove your engineering level. Keep Situation/Task tight (~25% combined) and dedicate ~50% to YOUR Actions.',
              tags: ['behavioral-star'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Five High-Leverage Data Engineering STAR+L Blueprints

Prepare **5 modular stories** in your own words (drawn from your jobs, internships, or deep bugs you debugged in your Academy projects) — almost every behavioral prompt maps onto one of these five:

1. **Story 1 — Production Outage / Silent Schema Drift** *(answers: "Tell me about a tough bug / outage / high-pressure incident")*
   - **S:** Executive revenue dashboard displayed $0 for European orders on day 1 of the fiscal quarter because an upstream service nested \`customer.address\` as JSON without notice.
   - **T:** Restore reporting fast, find why zero alerts fired, and stop silent drops permanently.
   - **A:** Inspected Airflow logs, found the extractor catching \`KeyError\` and dropping rows; shipped a backward-compatible unnesting patch, backfilled 14 missed hours from immutable S3 Bronze, then added Pydantic v2 ingestion contracts + Soda Core CI gates routing unexpected payloads to a DLQ with PagerDuty alerts.
   - **R:** Dashboards restored in 45 minutes with zero lost transactions; the contract framework caught 3 subsequent unannounced API changes before reaching Gold.
   - **L:** Never swallow schema exceptions with silent skips — fail loud or route to an observable DLQ.

2. **Story 2 — Performance & Cloud Cost Optimization** *(answers: "Tell me about a time you improved efficiency / saved money")*
   - **S:** A 2 TB/day PySpark clickstream ETL job took 6.5 hours (breaching its 4-hour SLA) and spilled hundreds of GB to disk.
   - **T:** Get runtime under 2 hours and reduce EMR compute cost.
   - **A:** Profiled Spark UI, uncovered severe join skew on \`user_id = NULL\` and guest sessions; filtered nulls pre-join, salted hot keys, enabled Spark AQE skew optimization, and tuned shuffle partitions from 200 to 1,200.
   - **R:** Runtime fell from 6.5 hours to 42 minutes (89% faster), eliminating spills and shrinking the EMR cluster from 32 to 12 workers (~$4,200/month saved).
   - **L:** Always inspect physical execution plans and task skew histograms before throwing bigger hardware at slow jobs.

3. **Story 3 — Constructive Technical Disagreement** *(answers: "Tell me about a time you disagreed with a teammate or manager")*
   - **S:** A senior teammate proposed deploying a persistent 8-node Spark cluster for a 25 GB/day finance batch workflow.
   - **T:** Evaluate options objectively without turning the design review into an ego battle.
   - **A:** Built a 1-day benchmark comparing DuckDB + dbt on a single VM against Spark across runtime, cold-start latency, developer iteration speed, and monthly cloud TCO. Presented the trade-off matrix cleanly and documented the exact growth threshold (>500 GB/day) at which we would migrate to distributed compute.
   - **R:** Team adopted DuckDB + dbt, cutting projected infrastructure spend by ~85% and shipping the pipeline 3 weeks ahead of schedule.
   - **L:** Benchmarks and TCO math resolve architectural debates far better than opinions.

4. **Story 4 — Stakeholder Ambiguity & Metric Alignment** *(answers: "Tell me about working with non-technical stakeholders")*
   - **S:** Marketing and Finance reported conflicting "Active Customer" counts every Monday (off by 14%).
   - **T:** Align definitions and establish a single source of truth.
   - **A:** Audited both SQL definitions, ran a 30-minute reconciliation workshop exposing that Marketing included free trials while Finance counted only settled invoices; codified two explicitly named Gold metrics (\`active_trial_users\` vs. \`active_paying_customers\`) in dbt with documented owners and automated tests.
   - **R:** Eliminated weekly executive metric disputes and reduced ad-hoc analyst verification tickets by 60%.

5. **Story 5 — Owning a Mistake & Blameless Postmortem** *(answers: "Tell me about a mistake or failure")*
   - **S:** While testing an incremental dbt model, I accidentally ran an unbounded backfill against production history during business hours, consuming 3 days of warehouse credits in 40 minutes.
   - **T:** Stop the cost bleed immediately and prevent anyone from repeating the mistake.
   - **A:** Killed the query immediately, notified my manager transparently with the exact credit cost, documented a blameless postmortem, and implemented two guardrails: per-warehouse auto-abort credit limits and a dev-environment row-limit macro (\`target.name == 'dev'\`).
   - **R:** Prevented future runaway dev queries across the entire 6-person team.

---

## High-Signal Questions to Ask Your Interviewers

Never say *"I don't have any questions."* Use your final 5 minutes to signal seniority AND vet the team:
- **To the Hiring Manager:** *"What is the single most painful data reliability or cost bottleneck the team wants solved in the next 6 months?"*
- **To a Senior DE:** *"When an upstream team changes an API or database schema today, how does your data platform detect and handle it?"*
- **About Culture & On-Call:** *"How are on-call incidents handled — do you run blameless postmortems and reserve sprint time to fix recurring flaky pipelines?"*

---

## Behavioral Question-to-Story Mapping Matrix

You do **not** need 30 memorized answers — your **5 modular STAR+L stories** cleanly cover almost every behavioral prompt in modern DE loops:

| Interview Prompt | Best Story to Deploy | Key Signal to Emphasize |
| :--- | :--- | :--- |
| *"Tell me about a high-pressure production outage."* | Story 1 (Silent Schema Drift) | Calm triage, stakeholder communication, backfill from Bronze, permanent DLQ contract |
| *"Tell me about optimizing a slow or expensive job."* | Story 2 (PySpark Skew + AQE) | Measured profiling (Spark UI), technical root cause, runtime % + monthly $ saved |
| *"Tell me about a technical disagreement with a peer."* | Story 3 (DuckDB vs. Spark) | Objective benchmark + TCO math, zero ego, clear scale trigger for future migration |
| *"Tell me about handling ambiguous stakeholder needs."* | Story 4 (Conflicting Active Customer KPI) | Empathy, SQL audit, governed semantic definitions reducing recurring tickets |
| *"Tell me about a mistake you made and what you learned."* | Story 5 (Runaway Dev Backfill) | Fast transparent ownership, immediate mitigation, team-wide credit & dev guardrails |
| *"Tell me about raising engineering quality on a team."* | Story 1 or Story 5 | Automated CI tests, data contracts, blameless postmortem culture |

### Red-Flag vs. Green-Flag Phrasing in Behavioral Rounds
- **Red Flag:** *"We fixed the pipeline by rerunning it and telling the backend team to be more careful."*
- **Green Flag:** *"I isolated the failing JSON field in Airflow logs, shipped a backward-compatible parser fix, backfilled 14 hours from immutable S3 Bronze, and partnered with the producer team to add Pydantic schema gating + DLQ alerts so breaking changes can never silently drop rows again."*`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Pro Tip: Take a Deliberate 5-Second Pause Before Speaking',
          md: `When asked an unexpected behavioral question, say *"Let me think for a second about the clearest example"* and pause 3–5 seconds to pick the right story and frame S-T-A-R-L mentally. A calm 5-second pause sounds thoughtful and senior — whereas rushing into a rambling 6-minute tangent costs offers.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m4-l2-q1',
              prompt:
                'During a behavioral interview, an interviewer asks: *"Tell me about a time an upstream team broke your pipeline."* Which framing earns the strongest senior signal?',
              options: [
                'Complain for 3 minutes about how careless the backend engineers were and how you had to work all weekend',
                'Briefly explain the schema break (Situation), describe your exact triage, hotfix, and backfill steps (Action), quantify recovery time (Result), and highlight the automated data contract / DLQ guardrail you partnered on to prevent recurrence (Lesson)',
                'Say "We fixed it quickly" without mentioning your individual actions',
                'Claim your pipelines have never broken',
              ],
              answer: 1,
              explanation:
                'Blameless engineering maturity focuses on rapid containment, verifiable personal ownership ("I"), measurable recovery, and permanent systemic prevention (contracts + DLQs) rather than blaming colleagues.',
              tags: ['behavioral-star', 'postmortem-culture'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-incident-postmortem-metrics',
            title: 'Compute On-Call Reliability & MTTR Metrics for STAR Stories',
            prompt: `A virtual file \`data/incidents.jsonl\` records ShopStream's last quarter of data platform incidents:
\`{"incident_id": str, "category": str, "detected_by": "automated_alert" | "stakeholder", "ttr_minutes": int, "sla_breached": bool}\`

Write \`summarize_incidents(filepath)\` returning a dict with quantified reliability metrics:
- \`total_incidents\`: int
- \`mttr_minutes\`: Mean Time to Recovery (\`round(sum(ttr_minutes) / total_incidents, 2)\`, or \`0.0\` if empty)
- \`automated_detection_pct\`: percentage of incidents caught by \`"automated_alert"\` (\`round(100.0 * auto / total_incidents, 2)\`, or \`0.0\` if empty)
- \`sla_breach_count\`: count of incidents where \`sla_breached is True\`
- \`by_category\`: dict mapping \`category -> count\`, sorted alphabetically by category key`,
            files: {
              'data/incidents.jsonl': `{"incident_id": "INC-1", "category": "schema_drift", "detected_by": "stakeholder", "ttr_minutes": 45, "sla_breached": true}
{"incident_id": "INC-2", "category": "spark_skew", "detected_by": "automated_alert", "ttr_minutes": 30, "sla_breached": false}
{"incident_id": "INC-3", "category": "schema_drift", "detected_by": "automated_alert", "ttr_minutes": 15, "sla_breached": false}
{"incident_id": "INC-4", "category": "upstream_delay", "detected_by": "automated_alert", "ttr_minutes": 60, "sla_breached": true}
{"incident_id": "INC-5", "category": "duplicate_rows", "detected_by": "automated_alert", "ttr_minutes": 20, "sla_breached": false}
`,
            },
            starter: `import json
from collections import Counter

def summarize_incidents(filepath: str) -> dict:
    # TODO: aggregate MTTR, automated detection %, SLA breach count, and category counts
    return {}
`,
            hints: [
              'Stream `data/incidents.jsonl` line-by-line parsing each JSON object, tracking `total`, `total_ttr`, `auto_count`, `breach_count`, and a `Counter` for `category`.',
              'Guard against division by zero if `total == 0` (return `0.0` for `mttr_minutes` and `automated_detection_pct`).',
              'Build `by_category` as `dict(sorted(cat_counts.items()))`.',
            ],
            solution: `import json
from collections import Counter

def summarize_incidents(filepath: str) -> dict:
    total = 0
    total_ttr = 0
    auto_detected = 0
    sla_breaches = 0
    cats: Counter[str] = Counter()

    with open(filepath, "r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            rec = json.loads(line)
            total += 1
            total_ttr += int(rec["ttr_minutes"])
            if rec.get("detected_by") == "automated_alert":
                auto_detected += 1
            if rec.get("sla_breached") is True:
                sla_breaches += 1
            cats[rec["category"]] += 1

    return {
        "total_incidents": total,
        "mttr_minutes": round(total_ttr / total, 2) if total else 0.0,
        "automated_detection_pct": round(100.0 * auto_detected / total, 2) if total else 0.0,
        "sla_breach_count": sla_breaches,
        "by_category": dict(sorted(cats.items())),
    }
`,
            solutionExplanation:
              'Tracking MTTR, automated-vs-stakeholder detection ratio, and root-cause categories gives you concrete before/after reliability metrics for quarterly reviews, resumes, and STAR stories.',
            difficulty: 'beginner',
            tags: ['behavioral-star', 'postmortem-culture', 'python-json'],
            kind: 'python',
            tests: [
              {
                name: 'Computes exact MTTR, detection rate, breaches, and sorted category counts',
                code: `res = summarize_incidents("data/incidents.jsonl")
assert res["total_incidents"] == 5
assert res["mttr_minutes"] == 34.0, f"170/5 = 34.0, got {res['mttr_minutes']}"
assert res["automated_detection_pct"] == 80.0, f"4/5 = 80.0%, got {res['automated_detection_pct']}"
assert res["sla_breach_count"] == 2
assert res["by_category"] == {"duplicate_rows": 1, "schema_drift": 2, "spark_skew": 1, "upstream_delay": 1}`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Using "we" for the entire story so the interviewer cannot tell what you personally built or debugged.',
        'Skipping the Systemic Prevention ("+L") step, leaving the impression you only apply band-aid fixes.',
        'Asking zero questions at the end of the interview, signaling low curiosity about the team\'s architecture.',
      ],
      troubleshooting: [
        {
          problem: 'Your behavioral answers ramble past 5 minutes and lose the interviewer\'s attention.',
          fix: 'Write 5 one-sentence bullet outlines (1 line each for S, T, A1/A2/A3, R, L) and rehearse each story aloud with a 2.5-minute stopwatch before live interviews.',
        },
      ],
      references: [
        {
          title: 'Google SRE Book — Postmortem Culture: Learning from Failure',
          url: 'https://sre.google/sre-book/postmortem-culture/',
          publisher: 'Google SRE',
        },
        {
          title: 'Google SRE Book — Service Level Objectives',
          url: 'https://sre.google/sre-book/service-level-objectives/',
          publisher: 'Google SRE',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 3: Job Search Strategy & Funnel Analytics                 */
    /* ================================================================ */
    {
      id: 'p9-m4-l3-job-search-strategy',
      title: 'Job Search Strategy, Role Targeting & Offer Evaluation',
      summary:
        'Treat your job search like a data pipeline: segment the 2026 DE job market, leverage warm engineering outreach, nail take-home assignments, diagnose funnel leaks, and evaluate offers objectively.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Target the specific Data Engineering sub-track matching your strongest skills (Analytics, Core DE, Platform, or AI Data Infra)',
        'Diagnose exactly which stage of your job search funnel is leaking (Resume vs. Tech Screen vs. Onsite) and apply the matching fix',
        'Execute concise, respectful warm engineering outreach and referral requests that outperform cold applications',
        'Approach technical take-home challenges strategically and evaluate total compensation plus team engineering health',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Treating Job Hunting Like a Data Pipeline Works

Blindly clicking "Easy Apply" on 300 generic job postings produces a ~1–2% response rate and fast burnout. Smart engineers apply the exact analytical mindset they use at work: **segment the market, track every conversion stage, locate the bottleneck, and optimize the leaking stage.**

### Know the Four 2025–2026 Data Engineering Sub-Tracks

Job titles are noisy, so read the **first 5 bullets of the job description** to see which sub-track the role actually belongs to:

| Track | Core Daily Tools | Interview Emphasis | Best Academy Projects to Highlight |
| :--- | :--- | :--- | :--- |
| **Analytics Engineer** | SQL, dbt-core, Dimensional Modeling, BI, Soda/tests | Deep SQL, Star Schema/SCD2, dbt incremental models, stakeholder clarity | \`transformation-pipeline\`, \`ecommerce-analytics-db\`, \`data-quality-pipeline\` |
| **Core / Product Data Engineer** | Python, SQL, Airflow/Dagster, Cloud Warehouse, CI/CD | SQL + Python wrangling, pipeline orchestration, data quality, medium System Design | \`airflow-etl\`, \`api-to-postgres\`, \`production-platform\` |
| **Data Platform / Infra DE** | Spark, Kafka, Iceberg/Delta, Terraform, Docker/K8s, FinOps | Distributed internals (Spark skew/AQE, Kafka KRaft), IaC, high-scale System Design | \`kafka-realtime\`, \`lakehouse\`, \`production-platform\` |
| **AI / ML Data Engineer** | Python, Streaming/Batch ingestion, Unstructured docs, Lineage/Governance | Scalable ETL for embeddings/RAG, feature freshness, data contracts & compliance | \`pyspark-large-scale\`, \`data-quality-pipeline\`, \`production-platform\` |

---

## Diagnosing Your Job Search Conversion Funnel

Track every application in a simple spreadsheet or SQLite/Postgres table (\`company, role, source, applied_date, stage_reached\`). Then diagnose your **single biggest leak**:

\`\`\`mermaid
flowchart LR
    App["Applied"] -- "< 8% Screen Rate?\nFIX: Resume + Portfolio + Referrals" --> Scr["Recruiter Screen"]
    Scr -- "< 50% Pass?\nFIX: 2-Min Pitch + Role Alignment" --> Tech["SQL / Python Tech Screen"]
    Tech -- "< 40% Pass?\nFIX: Timed Module 2 Drills" --> Ons["Onsite: System Design + STAR"]
    Ons -- "< 30% Offer?\nFIX: 45m Design Pacing + STAR+L" --> Off["Offer & Negotiation"]
\`\`\`

### Warm Outreach That Actually Gets Replies (4-Sentence Formula)
Never send a stranger *"Hi, please refer me to Job #12345."* Instead, write a concise 4-sentence note to an engineer or hiring manager on the data team:
1. **Specific hook:** *"Hi [Name], I read your team's post on migrating nightly Spark jobs to Iceberg."*
2. **Relevant credibility (1 line):** *"I recently built a similar open-source lakehouse platform using Kafka KRaft, Iceberg, dbt, and Terraform with automated CI and OpenLineage tracking: [repo link]."*
3. **Clear interest:** *"I noticed your team is hiring a Data Engineer for the Platform group and the stack overlaps heavily with what I love building."*
4. **Low-friction ask:** *"If you have 10 minutes this week, I'd love to hear what data reliability challenges the team is tackling — and no worries at all if you're swamped."*

### Winning Take-Home Assignments Without Burning 20 Hours
- **Time-box strictly** to the company's stated window (typically 3–5 hours) and note any intentional shortcuts under \`## Trade-Offs & Next Steps\` in your README.
- **Polish beats sprawling scope:** Clean modular Python/SQL, a working single-command quickstart (\`pytest\` + \`docker compose\` or DuckDB), a crisp Mermaid diagram, and 5–10 solid unit/data-quality tests outscore a messy 15-service monster that fails to run on the reviewer's machine!

### Evaluating Offers Beyond Base Salary
Compare offers holistically across:
1. **Total Compensation:** Base + target bonus + realistic equity value (public RSU liquid value vs. illiquid early-stage options — discount speculative startup options heavily) + benefits/location cost-of-living.
2. **Engineering Trajectory (Crucial for First 1–2 DE Roles):** Will you work alongside strong Senior/Staff engineers who do thorough PR reviews, write tests, and use modern tools (SQL/Python/IaC/dbt/Iceberg) — or maintain legacy drag-and-drop GUI ETL alone? Strong mentorship compounds your career value faster than an extra 5% on base salary.
3. **Team Data-Maturity Red Flags to Spot During Onsites:** Ask explicitly about CI/CD for SQL/dbt, automated data-quality alerts, incident runbooks, and how often engineers get paged at 3 AM. Watch out for teams with **zero version control on SQL**, **direct manual edits in production databases**, or **no clear producer data contracts** — joining a chaotic team as your first DE job makes it much harder to build strong habits.

### Junior vs. Mid-Level Positioning: Know Which Bar You Are Being Graded Against
Hiring committees evaluate Junior (L3 / DE I) and Mid-Level (L4 / DE II) candidates on distinct rubrics:
- **Junior Data Engineer Bar:** Clean, bug-free SQL (joins, CTEs, windows, NULL hygiene), solid Python data wrangling + tests, clear Kimball grain & SCD2 understanding, familiarity with dbt/Airflow/Docker/Git, and one strong reproducible portfolio repo (Track A).
- **Mid-Level Data Engineer Bar:** Adds independent ownership of ambiguous problems, internals-driven tuning (\`EXPLAIN ANALYZE\`, Spark skew/AQE, Parquet file sizing), 45-minute capacity-driven System Design, cloud security/FinOps judgment, and production reliability patterns (idempotency, backfills, DLQs, contracts).
If you are a career-switcher or recent graduate, **target Junior/Associate DE and Analytics Engineer roles aggressively** while letting your Track B portfolio projects qualify you for fast-growing Mid-Level loops where your SQL and System Design shine!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m4-l3-q0',
              prompt:
                'During your reverse-interview with a prospective Data Engineering team, which signal is the strongest indicator of a healthy engineering environment for accelerating your career?',
              options: [
                'All warehouse SQL scripts are edited directly in the production console with no Git history',
                'The team runs automated CI tests on pull requests, enforces explicit data contracts/quality gates, conducts blameless postmortems, and pairs junior engineers with senior reviewers',
                'Data engineers are paged 15 times a week for the same recurring broken cron job',
                'The team forbids Python and relies exclusively on emailed Excel workbooks',
              ],
              answer: 1,
              explanation:
                'Strong PR reviews, automated CI/data tests, and blameless operational culture dramatically accelerate technical growth in your first 1–2 data engineering roles.',
              tags: ['job-search-strategy', 'engineering-culture'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Your Repeatable Weekly Job-Search Operating System (12 Hours / Week)

Consistency beats sporadic 10-hour application binges. Run this balanced weekly rhythm until you sign an offer:

| Weekly Block | Hours | Concrete Deliverable |
| :--- | :---: | :--- |
| **Targeted Outreach & Referrals** | 3.5 hrs | Identify 8 target data teams; send 5 personalized 4-sentence technical notes to DEs/Hiring Managers |
| **Tailored High-Fit Applications** | 2.0 hrs | Apply to 8–10 roles matching your exact track with tailored Summary + top 2 bullets (log source in tracker!) |
| **Timed SQL & Python Interview Drills** | 3.5 hrs | Complete 3 timed SQL drills + 2 timed Python DE drills (strict 25-minute timer, narrate out loud) |
| **System Design & Portfolio Polish** | 2.0 hrs | Run 1 full 45-minute mock System Design (whiteboard/Excalidraw) + polish 1 test/README item on \`production-platform\` |
| **Weekly Funnel Audit** | 1.0 hr | Run your SQL funnel query; locate your single lowest-converting stage and adjust next week's focus |

### Second Outreach Template (Direct to a Data Engineering Hiring Manager)
> *"Hi [Manager Name] — I saw you're hiring a Data Engineer for [Team]. I recently engineered an end-to-end local-first & AWS-ready lakehouse (\`production-platform\`) using Python, PostgreSQL, dbt, Apache Iceberg, and Terraform with 42 automated CI tests and OpenLineage column tracking: [repo link]. Given [Company]'s focus on [specific product/data challenge from JD], I'd love to share a 2-minute walkthrough or discuss how my background could help the team."*

### Respectful Offer Negotiation Script (Always Anchored on Value)
Never accept or reject an offer live on the phone! Say: *"Thank you so much — I'm really excited about the team and the platform roadmap. I'd love 48 hours to review the full package carefully."* When negotiating, stay collaborative and data-backed:
> *"I'm genuinely enthusiastic about joining [Team] to tackle the lakehouse migration and cost governance roadmap. Based on market benchmarks for mid-level Data Engineers in this location and my competing loop, if we could move the base salary from $X to $Y (or add a sign-on bonus of $Z), I would be excited to sign immediately."*`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Pro Tip: Write a 5-Minute Blameless Postmortem After Every Interview',
          md: `Within 1 hour of every technical screen or onsite — win or lose — write down the exact SQL/Python/System Design questions asked, where you hesitated, and one specific drill to close that gap within 48 hours. Treating interviews as iterative feedback loops makes each loop noticeably stronger than the last.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m4-l3-q1',
              prompt:
                'You applied to 60 Data Engineer roles, got 14 recruiter screens (23%), passed 11 technical SQL/Python screens (79%), reached 10 onsites, and received **0 offers**. Which stage is your funnel bottleneck?',
              options: [
                'Your resume ATS formatting is broken',
                'Your SQL and Python fundamentals are failing screens',
                'Your **Onsite stage** (System Design pacing, architectural trade-offs, and/or STAR+L behavioral defense) — drill mock 45-minute System Design and STAR stories instead of tweaking resume fonts',
                'You need to learn 10 more cloud certifications before interviewing again',
              ],
              answer: 2,
              explanation:
                'A 23% recruiter screen rate and 79% technical screen pass rate prove your resume and coding skills are already strong. Spending energy on resume tweaks ignores the real leak at the Onsite round.',
              tags: ['job-search-strategy'],
            },
            {
              kind: 'mcq',
              id: 'p9-m4-l3-q2',
              prompt:
                'You receive a take-home data engineering assignment with a 4-hour guideline. Which strategy gives the highest chance of passing?',
              options: [
                'Spend 25 hours deploying a live Kubernetes cluster on AWS with zero tests or README',
                'Time-box cleanly, deliver modular well-tested code that runs via one command on the reviewer\'s laptop, include a concise README with a Mermaid diagram, and clearly document trade-offs and what you would add next',
                'Submit a raw Jupyter notebook with hardcoded `/Users/myname/Desktop/file.csv` paths',
                'Skip data validation checks because the sample dataset looks clean',
              ],
              answer: 1,
              explanation:
                'Reviewers grade take-homes on clarity, reproducibility, modularity, testing, and engineering judgment — not raw hours spent overbuilding fragile infrastructure.',
              tags: ['job-search-strategy', 'portfolio-credibility'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-sql-job-funnel-analytics',
            title: 'Analyze Your Job Search Conversion Funnel by Source (SQL)',
            prompt: `Setup creates a personal job-tracking table \`job_applications(app_id, company, source, reached_screen, reached_onsite, received_offer)\` tracking applications across \`'referral'\`, \`'cold_apply'\`, \`'direct_outreach'\`, and \`'recruiter_inbound'\`.

Write a PostgreSQL query analyzing conversion rates by \`source\`:
- \`source\`
- \`total_apps\` (\`INT\`)
- \`screens\` (\`INT\`, count where \`reached_screen = TRUE\`)
- \`onsites\` (\`INT\`, count where \`reached_onsite = TRUE\`)
- \`offers\` (\`INT\`, count where \`received_offer = TRUE\`)
- \`screen_rate_pct\` (\`ROUND((100.0 * screens / NULLIF(total_apps, 0))::numeric, 2)\`)
- \`offer_rate_pct\` (\`ROUND((100.0 * offers / NULLIF(total_apps, 0))::numeric, 2)\`)

Order by \`offer_rate_pct DESC, screen_rate_pct DESC, source ASC\`.`,
            datasets: [],
            setup: `CREATE TABLE job_applications (
  app_id INT PRIMARY KEY,
  company TEXT NOT NULL,
  source TEXT NOT NULL,
  reached_screen BOOLEAN NOT NULL,
  reached_onsite BOOLEAN NOT NULL,
  received_offer BOOLEAN NOT NULL
);
INSERT INTO job_applications VALUES
  (1, 'ShopStream', 'referral', TRUE, TRUE, TRUE),
  (2, 'CloudLedger', 'referral', TRUE, TRUE, FALSE),
  (3, 'MetricFlow', 'referral', TRUE, FALSE, FALSE),
  (4, 'DataPulse', 'referral', FALSE, FALSE, FALSE),
  (5, 'AlphaCorp', 'cold_apply', FALSE, FALSE, FALSE),
  (6, 'BetaRetail', 'cold_apply', FALSE, FALSE, FALSE),
  (7, 'GammaLabs', 'cold_apply', TRUE, FALSE, FALSE),
  (8, 'DeltaPay', 'cold_apply', FALSE, FALSE, FALSE),
  (9, 'EpsilonAI', 'cold_apply', FALSE, FALSE, FALSE),
  (10, 'ZetaCloud', 'cold_apply', FALSE, FALSE, FALSE),
  (11, 'EtaLogistics', 'cold_apply', FALSE, FALSE, FALSE),
  (12, 'ThetaBank', 'cold_apply', FALSE, FALSE, FALSE),
  (13, 'IotaHealth', 'cold_apply', FALSE, FALSE, FALSE),
  (14, 'KappaStore', 'cold_apply', FALSE, FALSE, FALSE),
  (15, 'LambdaOps', 'direct_outreach', TRUE, TRUE, TRUE),
  (16, 'MuAnalytics', 'direct_outreach', TRUE, TRUE, FALSE),
  (17, 'NuCommerce', 'direct_outreach', FALSE, FALSE, FALSE),
  (18, 'XiData', 'direct_outreach', FALSE, FALSE, FALSE),
  (19, 'OmicronTech', 'direct_outreach', TRUE, FALSE, FALSE),
  (20, 'PiSystems', 'recruiter_inbound', TRUE, TRUE, FALSE),
  (21, 'RhoFin', 'recruiter_inbound', TRUE, FALSE, FALSE);`,
            starter: `-- Compute job search funnel metrics and conversion rates per source
SELECT source
FROM job_applications
GROUP BY source;
`,
            hints: [
              'In a CTE `stats`, count `COUNT(*)::int AS total_apps`, `COUNT(*) FILTER (WHERE reached_screen)::int AS screens`, `COUNT(*) FILTER (WHERE reached_onsite)::int AS onsites`, and `COUNT(*) FILTER (WHERE received_offer)::int AS offers`.',
              'In the outer SELECT, compute `screen_rate_pct` and `offer_rate_pct` using `ROUND((100.0 * ... / NULLIF(total_apps, 0))::numeric, 2)`.',
              'Order by `offer_rate_pct DESC, screen_rate_pct DESC, source ASC`.',
            ],
            solution: `WITH stats AS (
  SELECT
    source,
    COUNT(*)::int AS total_apps,
    COUNT(*) FILTER (WHERE reached_screen)::int AS screens,
    COUNT(*) FILTER (WHERE reached_onsite)::int AS onsites,
    COUNT(*) FILTER (WHERE received_offer)::int AS offers
  FROM job_applications
  GROUP BY source
)
SELECT
  source,
  total_apps,
  screens,
  onsites,
  offers,
  ROUND((100.0 * screens / NULLIF(total_apps, 0))::numeric, 2) AS screen_rate_pct,
  ROUND((100.0 * offers / NULLIF(total_apps, 0))::numeric, 2) AS offer_rate_pct
FROM stats
ORDER BY offer_rate_pct DESC, screen_rate_pct DESC, source ASC;`,
            solutionExplanation:
              'Look at the numbers your query reveals: `referral` (75% screen rate, 25% offer rate) and `direct_outreach` (60% screen rate, 20% offer rate) crush `cold_apply` (10% screen rate, 0% offer rate) — proving with real SQL why allocating half your weekly job-search hours to warm outreach and referrals pays off massively.',
            difficulty: 'beginner',
            tags: ['job-search-strategy', 'sql-conditional-aggregation'],
            kind: 'sql',
            checks: [
              {
                type: 'resultMatches',
                name: 'Computes exact job-search funnel conversion rates per source',
                ordered: true,
                expected: `WITH stats AS (
  SELECT
    source,
    COUNT(*)::int AS total_apps,
    COUNT(*) FILTER (WHERE reached_screen)::int AS screens,
    COUNT(*) FILTER (WHERE reached_onsite)::int AS onsites,
    COUNT(*) FILTER (WHERE received_offer)::int AS offers
  FROM job_applications
  GROUP BY source
)
SELECT
  source,
  total_apps,
  screens,
  onsites,
  offers,
  ROUND((100.0 * screens / NULLIF(total_apps, 0))::numeric, 2) AS screen_rate_pct,
  ROUND((100.0 * offers / NULLIF(total_apps, 0))::numeric, 2) AS offer_rate_pct
FROM stats
ORDER BY offer_rate_pct DESC, screen_rate_pct DESC, source ASC;`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Spending 100% of job-search hours on cold "Easy Apply" portals with zero warm engineering outreach.',
        'Applying with the exact same un-tailored resume to Analytics Engineer, Platform Infra, and ML Engineer postings.',
        'Evaluating startup equity at inflated paper valuations without considering liquidity or team mentorship quality.',
      ],
      troubleshooting: [
        {
          problem: 'You feel discouraged after 3 consecutive interview rejections.',
          fix: 'Log every missed question in a blameless postmortem note within 1 hour of each interview, tag the weak area (e.g., `sql-gaps-islands` or `system-design-capacity`), drill that exact pattern for 48 hours, and watch conversion climb.',
        },
      ],
      references: [
        {
          title: 'PostgreSQL Documentation — Aggregate Expressions (FILTER)',
          url: 'https://www.postgresql.org/docs/current/sql-expressions.html#SYNTAX-AGGREGATES',
          publisher: 'PostgreSQL Global Development Group',
        },
        {
          title: 'Stack Overflow Developer Survey — Industry Demand & Tooling',
          url: 'https://survey.stackoverflow.co/',
          publisher: 'Stack Overflow',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 4 (NEW): Smart Certification Sequencing                   */
    /* ================================================================ */
    {
      id: 'p9-m4-l4-certification-roadmap',
      title: 'Smart Certification Sequencing: Free Credentials First, Paid Proctored Second',
      summary:
        'Build high-ROI verifiable credentials without wasting hundreds of dollars: earn free lab-graded skill badges first, align 1–2 optional paid proctored exams to your local job market, and avoid retired exam codes.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Apply the Portfolio-First, Free-First rule so certifications amplify public code proof rather than replacing it',
        'Select high-signal Level 1 Free credentials (LFS101, dbt Fundamentals, Snowflake Badges 1 & 5, Databricks Fundamentals, Confluent Kafka, Google Skills BigQuery badges, AWS Cloud Quest)',
        'Match optional paid proctored exams (AWS DEA-C01, GCP PDE, Microsoft Fabric DP-700, Databricks DE Associate, SnowPro COF-C03, HashiCorp Terraform Associate 004) to regional hiring demand',
        'Avoid retired 2024–2026 exam codes (DP-203, COF-C02, DAS-C01, Terraform 003, CompTIA DA0-001) and verify pricing and status before registering',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Certification Strategy Matters (And Why Badge Hoarding Backfires)

Every data engineering learner eventually asks: *"Should I spend $600 collecting cloud certifications before applying?"*

The honest industry answer is **NO — build working, CI-tested portfolio pipelines first, earn genuinely FREE verified skill badges along the way, and pay for at most 1–2 targeted proctored exams aligned to your regional job market!**

Why?
1. **A certificate without code fails technical interviews:** Hiring managers know exam dumps exist. A resume listing 6 paid certifications and zero GitHub repos gets screened out immediately if you cannot write a window function or explain idempotency live.
2. **A strong portfolio PLUS 1–2 targeted cloud/platform certifications wins enterprise filters:** At consulting firms, banks, healthcare systems, and large enterprises, recruiter keyword screens and partner-tier requirements genuinely reward an active **AWS DEA-C01**, **GCP Professional Data Engineer**, **Microsoft Fabric DP-700**, or **Databricks DE Associate** credential.

\`\`\`mermaid
flowchart TD
    S1["Step 1: Ship Portfolio Proof ($0)<br/>Track A (dbt + Airflow + SQL) or Track B (production-platform)"] --> S2["Step 2: Earn 3–5 Free Verified Skill Badges ($0)<br/>dbt Fundamentals • Snowflake Badges 1 & 5 • Databricks/Kafka • Google Skills"]
    S2 --> Q{"Are your target job postings<br/>dominated by one cloud/platform?"}
    Q -- "AWS-heavy market" --> AWS["AWS DEA-C01 ($150)<br/>+ optional Terraform 004 ($70.50)"]
    Q -- "GCP-heavy market" --> GCP["GCP Professional Data Engineer ($200)<br/>(Start w/ free Google Skills badges first!)"]
    Q -- "Microsoft / Power BI market" --> MS["Microsoft Fabric DP-700 ($165)<br/>(Replaced retired DP-203!)"]
    Q -- "Databricks / Snowflake market" --> PL["Databricks DE Associate ($200)<br/>OR SnowPro Core COF-C03 ($175)"]
\`\`\`

---

## Tier 1: High-Signal FREE Credentials First ($0 Out of Pocket)

Before spending a dollar on proctored exams, stack 3–5 **genuinely free, lab-graded or exam-verified** badges that map directly to the Academy phases you already completed:

| Free Credential | Issuer | Format & Verified Cost | Best Paired Academy Phase |
| :--- | :--- | :--- | :--- |
| **Introduction to Linux (LFS101)** | The Linux Foundation | Free Credly badge on ≥ 70% exam | Phase 1 (Linux & CLI) |
| **dbt Fundamentals** | dbt Labs (\`learn.getdbt.com\`) | Free self-paced course + badge | Phase 4 & 7 (ELT & dbt) |
| **Snowflake Hands-On Essentials: Data Warehousing (Badge 1) & Data Engineering (Badge 5)** | Snowflake (\`learn.snowflake.com\`) | Free DORA lab-graded Credly badges on 30-day no-card trial | Phase 4 & 6 (Cloud Warehouses) |
| **Databricks Fundamentals Accreditation** | Databricks Academy | Free online assessment + Accredible badge | Phase 5 & 6 (Spark & Lakehouse) |
| **Confluent Apache Kafka Fundamentals Accreditation** | Confluent | Free online exam + digital badge | Phase 5 (Streaming & KRaft) |
| **AWS Cloud Quest: Cloud Practitioner** | AWS Skill Builder | Free 12-lab interactive Credly badge *(note: Data Analytics role requires $29/mo subscription — stick to free Practitioner!)* | Phase 6 (AWS Core) |
| **Derive Insights / Streaming Analytics into BigQuery** | **Google Skills** (\`skills.google\`, *formerly Cloud Skills Boost*) | Free via Google Skills Starter (**35 free monthly lab credits**; optional $29/mo Pro not required!) | Phase 3 & 6 (BigQuery & GCP) |
| **Microsoft Applied Skills: Azure SQL / Fabric Real-Time Intelligence** | Microsoft Learn | Free interactive lab assessments (72-hr retake) | Phase 6 (Azure & Fabric) |
| **Oracle Data Platform 2026 Foundations Associate (\`1Z0-1195-26\`)** | Oracle University | $0 training + $0 unproctored online exam | Phase 3 & 6 (Cross-Platform Data) |`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m4-l4-cert-q1',
              prompt:
                'A career-switcher has a $250 total budget and zero public GitHub projects yet. What is the highest-ROI sequence for their time and money?',
              options: [
                'Spend all $250 immediately on an exam voucher before writing any SQL or Python projects',
                'Ship 2–3 tested, reproducible portfolio projects first ($0), earn free lab-graded badges (dbt Fundamentals, Snowflake Badge 1/5, Google Skills BigQuery), and then spend ~$220.50 on HashiCorp Terraform Associate 004 ($70.50) + one market-matched cloud exam like AWS DEA-C01 ($150)',
                'Pay $29/month for 5 different subscription platforms simultaneously without finishing any project',
                'Register for the retired Microsoft DP-203 exam',
              ],
              answer: 1,
              explanation:
                'Working code on GitHub passes technical screens while 1–2 targeted proctored exams unlock enterprise recruiter filters. Spending $0 on free verified badges first keeps budget strictly focused on the highest-ROI paid exam.',
              tags: ['certification-strategy', 'job-search-strategy'],
            },
            {
              kind: 'truefalse',
              id: 'p9-m4-l4-cert-q2',
              prompt:
                'Google Cloud’s official hands-on lab and skill-badge hub (formerly Google Cloud Skills Boost) rebranded to Google Skills (`skills.google`) and offers 35 free monthly Starter credits without requiring a paid Pro subscription.',
              answer: true,
              explanation:
                'True! Google Skills (`https://www.skills.google/`) unifies Google Cloud, DeepMind, and Grow with Google labs, granting 35 free monthly Starter credits for BigQuery and Streaming Analytics skill badges.',
              tags: ['certification-strategy', 'gcp-bigquery'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Tier 2 & 3: Targeted Paid Proctored Exams (Pick ONE Primary Cloud + Optional Platform)

Once your portfolio is live and you have scanned 20–30 local Data Engineer job postings to see which cloud dominates your target market, pick **one primary cloud exam** (plus at most one high-ROI cross-cloud tool exam):

| Active Exam (2026 Verified) | List Fee (USD) | Prep Focus Beyond Academy Core | Strongest Market Fit |
| :--- | :---: | :--- | :--- |
| **HashiCorp Terraform Associate (\`004\`)** | **$70.50** | HCL state, modules, workspaces, drift (highest ROI affordable proctored exam!) | Cloud-agnostic IaC across AWS, GCP, Azure |
| **AWS Certified Data Engineer – Associate (\`DEA-C01\`)** | **$150** | AWS Glue DataBrew, AppFlow, QuickSight, Lake Formation console & SCP precedence | #1 broadest global cloud DE demand |
| **Astronomer Apache Airflow 3 Fundamentals** | **$150** *(unproctored)* | Airflow 3 Assets, TaskFlow, dynamic task mapping, architecture | Teams running Airflow 3 heavily |
| **Microsoft Fabric Data Engineer Associate (\`DP-700\`)** | **$165** | KQL Eventhouses, Fabric Capacity Metrics app, Dataflows Gen2, Purview DLP | Enterprise Microsoft / Power BI shops |
| **Snowflake SnowPro Core (\`COF-C03\`)** | **$175** | Snowflake SQL, RBAC, Time Travel, Snowpipe, Iceberg tables, account usage views | Modern Data Stack (Snowflake + dbt) |
| **Google Cloud Professional Data Engineer (\`PDE\`)** | **$200** | Apache Beam SDK, Spanner/Bigtable design, Dataplex, BigQuery ML, Looker | GCP-native startups, ad-tech, retail |
| **Databricks Certified Data Engineer Associate** | **$200** | Updated 7-domain blueprint: Auto Loader, Lakeflow Jobs/Declarative Pipelines, DABs CI/CD (10%), Unity Catalog | Enterprise Lakehouse & Spark/AI teams |`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m4-l4-cert-q4',
              prompt:
                'Why does the Databricks Certified Data Engineer Associate exam require more than basic PySpark DataFrame knowledge in 2026?',
              options: [
                'It dropped Spark completely in favor of Excel',
                'Its updated 7-domain blueprint explicitly tests Lakeflow Jobs & Declarative Pipelines, Auto Loader, Unity Catalog governance (15%), and CI/CD with Databricks Asset Bundles (10%)',
                'It only tests legacy Hadoop MapReduce',
                'It requires passing AWS DEA-C01 first',
              ],
              answer: 1,
              explanation:
                'Databricks modernized the Associate exam to test production DataOps workflows: Lakeflow Jobs/Declarative Pipelines, Auto Loader (`cloudFiles`), Databricks Asset Bundles (`databricks.yml`), and Unity Catalog.',
              tags: ['certification-strategy', 'databricks'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Optimal Budget-Conscious Path (Total ≤ $220.50!)
1. **Month 1–5 ($0):** Ship your portfolio projects + collect free verified badges (\`LFS101\`, \`dbt Fundamentals\`, \`Snowflake Badges 1 & 5\`, \`Databricks Fundamentals\`, \`Confluent Kafka\`, \`Google Skills BigQuery\`).
2. **Month 6 ($70.50):** Pass **HashiCorp Terraform Associate (004)** right after completing Phase 7 IaC.
3. **Month 7 ($150–$200):** Pass **one** primary cloud exam matching your target job postings — **AWS DEA-C01 ($150)**, **Microsoft DP-700 ($165)**, or **GCP PDE ($200)**! *(Bonus: passing any AWS exam grants a **50% off voucher** toward your next AWS exam!)*

---

## Critical 2025–2026 Warning: Do NOT Study for Retired Exam Codes!

Outdated YouTube playlists and blog posts still recommend retired exams. Always verify the live exam code on the official vendor page before purchasing a voucher or study course:

| Retired / Superseded Exam | Retirement / Change Status | Active 2026 Replacement |
| :--- | :--- | :--- |
| **Microsoft DP-203** (*Azure Data Engineer Associate*) | **Retired March 31, 2025** | **Microsoft DP-700** (*Fabric Data Engineer Associate*) |
| **Snowflake SnowPro Core \`COF-C02\`** | **Retired May 14, 2026** (English) | **SnowPro Core \`COF-C03\`** (launched Feb 2026) |
| **AWS Data Analytics Specialty (\`DAS-C01\`) & Database Specialty (\`DBS-C01\`)** | **Retired April 2024** | **AWS Certified Data Engineer – Associate (\`DEA-C01\`)** |
| **HashiCorp Terraform Associate \`003\`** | **Retired** | **Terraform Associate \`004\`** |
| **CompTIA Data+ \`DA0-001\`** | **Retired** | **CompTIA Data+ V2 \`DA0-002\`** |
| **Microsoft Applied Skills: Fabric Lakehouse / Fabric Data Warehouse** | **Retired Jan / Jun 2026** (lab credentials ended) | **Applied Skills: Fabric Real-Time Intelligence** or **DP-700** |`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-m4-l4-cert-q3',
              prompt:
                'Which list contains ONLY **active 2026** Data Engineering certification exam codes (zero retired exams)?',
              options: [
                'Microsoft DP-203, Snowflake COF-C02, AWS DAS-C01',
                'AWS DEA-C01, Microsoft DP-700, Snowflake COF-C03, HashiCorp Terraform Associate 004',
                'HashiCorp Terraform 003, CompTIA DA0-001, AWS DBS-C01',
                'Microsoft DP-203, AWS DEA-C01, Snowflake COF-C02',
              ],
              answer: 1,
              explanation:
                'DP-203 (replaced by DP-700), COF-C02 (replaced by COF-C03), DAS-C01/DBS-C01 (replaced by DEA-C01), Terraform 003 (replaced by 004), and DA0-001 (replaced by DA0-002) are all retired.',
              tags: ['certification-strategy'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Resume Hygiene for Credentials
- List **only active, verified credentials** (with exact exam code and year, e.g., \`AWS Certified Data Engineer – Associate (DEA-C01), 2026\`).
- Cap your resume Certifications block to your **top 2–4 highest-signal credentials** — pasting 14 introductory course completion certificates dilutes your flagship projects and signals junior padding!

---

## Certification-by-Role Matrix & Worked 6-Week Exam Prep Sprint

Not sure which single paid exam matches your target sub-track? Match your exam choice directly to the role you are applying for:

| Target Sub-Track | Best Free Starter Badges ($0) | Highest-ROI Single Paid Exam | Secondary Optional Elective |
| :--- | :--- | :--- | :--- |
| **Analytics Engineer** | \`dbt Fundamentals\` + \`Snowflake Badge 1\` | **SnowPro Core (\`COF-C03\`, $175)** or **dbt Analytics Engineering ($200)** | AWS DEA-C01 ($150) |
| **Core / Cloud Data Engineer** | \`AWS Cloud Quest Practitioner\` or \`Google Skills BigQuery\` + \`dbt Fundamentals\` | **AWS DEA-C01 ($150)** or **GCP PDE ($200)** | **Terraform Associate \`004\` ($70.50)** |
| **Microsoft / Enterprise BI DE** | \`Microsoft Applied Skills: Fabric Real-Time\` + \`Azure SQL\` | **Microsoft Fabric \`DP-700\` ($165)** | Fabric Analytics Engineer \`DP-600\` ($165) |
| **Data Platform / Lakehouse DE** | \`Databricks Fundamentals\` + \`Confluent Kafka Fundamentals\` | **Databricks DE Associate ($200)** | **Terraform Associate \`004\` ($70.50)** or **CCDAK ($150)** |

### Worked 6-Week Exam Prep Sprint (Zero Cramming, High Pass Rate)
Because the Academy already covers **65%–85%** of the conceptual core for AWS DEA-C01, GCP PDE, DP-700, and Databricks Associate, do **not** buy a 50-hour beginner video course from scratch! Instead, run a focused 6-week gap-closure sprint (~10–12 hrs/week):
- **Week 1 — Blueprint Audit:** Download the official vendor Exam Guide and map every single domain weight against what you already mastered in Academy Phases 3–8. Highlight strictly the **vendor-specific gaps** (e.g., for DEA-C01: AppFlow, Glue DataBrew, QuickSight SPICE, Lake Formation console & SCP precedence; for DP-700: KQL Eventhouse syntax, Capacity Metrics app, Purview DLP; for Databricks Associate: Auto Loader \`cloudFiles\`, Lakeflow Declarative Pipelines, DABs \`databricks.yml\`).
- **Weeks 2–3 — Hands-On Gap Labs ($0 / Free Trials):** Build small labs specifically on those flagged gaps using AWS Free Plan / BigQuery Sandbox + Google Skills / Fabric 60-day trial / Databricks Free Edition — hands-on muscle memory retains far better than flashcards.
- **Week 4 — Official Documentation & Limits Pass:** Read the official FAQ/limits pages for the top 8 tested services (quotas, encryption defaults, pricing meters, IAM evaluation rules).
- **Week 5 — Timed Practice Exams + Error Log:** Take 3–4 full-length timed practice exams under realistic conditions. For every wrong or guessed question, log the *exact concept gap* in a short Markdown error table and re-read the official doc page.
- **Week 6 — Readiness Gate & Exam Day:** Schedule the real proctored exam **only when you consistently score ≥ 85%** on unseen timed practice sets (leaving a comfortable 10–15 point buffer above typical ~70%–72% passing marks!). On exam day, flag dense 3-paragraph scenario questions for a second pass so you never run out of time on easy points at the end!`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Always Check Official Issuer Pages for Current Fees & Blueprint Versions',
          md: 'Cloud vendors periodically update exam codes, domain weights (e.g., Databricks adding a dedicated 10% CI/CD DABs domain and Lakeflow), and pricing. Before buying any voucher, inspect the official certification guide linked in the Academy Credentials directory and confirm you are studying the active exam version.',
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-cert-roadmap-planner',
            title: 'Build a Free-First, Market-Aligned Certification Roadmap Planner',
            prompt: `Build a Python certification advisor \`plan_cert_roadmap(target_cloud: str, budget_usd: float, has_portfolio: bool, requested_codes: list[str]) -> dict\` that applies the Academy's verified 2026 certification rules:

1. **Retired Exam Filter:** Check every code in \`requested_codes\` (normalized \`.strip().upper()\`) against known retired codes:
   - \`"DP-203"\` -> replacement \`"DP-700"\`
   - \`"COF-C02"\` -> replacement \`"COF-C03"\`
   - \`"DAS-C01"\` -> replacement \`"DEA-C01"\`
   - \`"DBS-C01"\` -> replacement \`"DEA-C01"\`
   - \`"TERRAFORM-003"\` -> replacement \`"TERRAFORM-004"\`
   Collect a sorted list of \`retired_warnings\`, each formatted as \`"<OLD> -> <NEW>"\`.

2. **Free-First Badges (\`free_badges\`):** Always include \`["dbt-fundamentals", "snowflake-ess-data-warehousing"]\` plus the cloud-matched free starter:
   - \`"aws"\` -> \`"aws-cloud-quest-cloud-practitioner"\`
   - \`"gcp"\` -> \`"gcp-derive-insights-bigquery"\`
   - \`"azure"\` -> \`"ms-applied-skills-fabric-realtime"\`
   (Normalize \`target_cloud.strip().lower()\`; raise \`ValueError\` for unknown clouds.)

3. **Paid Exam Recommendation (\`paid_exams\` and \`estimated_spend_usd\`):**
   - If \`has_portfolio\` is \`False\`, recommend **ZERO** paid exams (\`paid_exams = []\`, \`estimated_spend_usd = 0.0\`, \`status = "BUILD_PORTFOLIO_FIRST"\`)!
   - If \`has_portfolio\` is \`True\`:
     - Primary cloud exam: \`"aws"\` -> \`("DEA-C01", 150.0)\`, \`"gcp"\` -> \`("GCP-PDE", 200.0)\`, \`"azure"\` -> \`("DP-700", 165.0)\`.
     - Secondary high-ROI exam: \`("TERRAFORM-004", 70.5)\`.
     - Add primary exam first if its fee \`<= remaining_budget\`; then add \`"TERRAFORM-004"\` if \`70.5 <= remaining_budget\`.
     - Set \`status = "READY_FOR_PAID_EXAM"\` if at least 1 paid exam fits in budget, else \`"FREE_TRACK_ONLY"\`.

Return \`{"status": str, "free_badges": list[str], "paid_exams": list[str], "estimated_spend_usd": float, "retired_warnings": list[str]}\`.`,
            starter: `def plan_cert_roadmap(
    target_cloud: str,
    budget_usd: float,
    has_portfolio: bool,
    requested_codes: list[str],
) -> dict:
    """Plan a portfolio-first, free-first 2026 certification roadmap and flag retired codes."""
    # TODO: Validate cloud, flag retired codes, pick free badges, and gate paid exams by portfolio + budget
    return {}
`,
            hints: [
              'Normalize `cloud = target_cloud.strip().lower()` and raise `ValueError` if not in `{"aws", "gcp", "azure"}`.',
              'Use a `RETIRED_MAP` dict to scan `requested_codes`, keeping unique `"OLD -> NEW"` strings sorted alphabetically.',
              'Only allocate `paid_exams` when `has_portfolio` is `True`: check primary cloud exam cost first, subtract from `remaining`, then check `70.5` for `"TERRAFORM-004"`. Round `estimated_spend_usd` to 2 decimals.',
            ],
            solution: `RETIRED_MAP = {
    "DP-203": "DP-700",
    "COF-C02": "COF-C03",
    "DAS-C01": "DEA-C01",
    "DBS-C01": "DEA-C01",
    "TERRAFORM-003": "TERRAFORM-004",
}

CLOUD_CONFIG = {
    "aws": ("aws-cloud-quest-cloud-practitioner", "DEA-C01", 150.0),
    "gcp": ("gcp-derive-insights-bigquery", "GCP-PDE", 200.0),
    "azure": ("ms-applied-skills-fabric-realtime", "DP-700", 165.0),
}


def plan_cert_roadmap(
    target_cloud: str,
    budget_usd: float,
    has_portfolio: bool,
    requested_codes: list[str],
) -> dict:
    """Plan a portfolio-first, free-first 2026 certification roadmap and flag retired codes."""
    cloud = target_cloud.strip().lower()
    if cloud not in CLOUD_CONFIG:
        raise ValueError(f"Unsupported cloud: {target_cloud}")

    free_cloud_badge, primary_exam, primary_cost = CLOUD_CONFIG[cloud]
    free_badges = [
        "dbt-fundamentals",
        "snowflake-ess-data-warehousing",
        free_cloud_badge,
    ]

    warnings_set: set[str] = set()
    for code in requested_codes:
        norm = code.strip().upper()
        if norm in RETIRED_MAP:
            warnings_set.add(f"{norm} -> {RETIRED_MAP[norm]}")
    retired_warnings = sorted(warnings_set)

    if not has_portfolio:
        return {
            "status": "BUILD_PORTFOLIO_FIRST",
            "free_badges": free_badges,
            "paid_exams": [],
            "estimated_spend_usd": 0.0,
            "retired_warnings": retired_warnings,
        }

    paid_exams: list[str] = []
    remaining = float(budget_usd)
    spend = 0.0

    if primary_cost <= remaining:
        paid_exams.append(primary_exam)
        remaining -= primary_cost
        spend += primary_cost

    if 70.5 <= remaining:
        paid_exams.append("TERRAFORM-004")
        remaining -= 70.5
        spend += 70.5

    status = "READY_FOR_PAID_EXAM" if paid_exams else "FREE_TRACK_ONLY"
    return {
        "status": status,
        "free_badges": free_badges,
        "paid_exams": paid_exams,
        "estimated_spend_usd": round(spend, 2),
        "retired_warnings": retired_warnings,
    }
`,
            solutionExplanation:
              'Enforcing `BUILD_PORTFOLIO_FIRST` prevents premature voucher spending before GitHub proof exists; matching free badges + primary cloud exam + Terraform 004 under $220.50 maximizes career ROI while automatically intercepting retired exam codes like DP-203 and COF-C02.',
            difficulty: 'beginner',
            tags: ['certification-strategy', 'job-search-strategy'],
            kind: 'python',
            tests: [
              {
                name: 'Blocks paid exams when portfolio is not built and flags retired codes',
                code: `res = plan_cert_roadmap("azure", 300.0, False, ["DP-203", "COF-C02", "DP-700"])
assert res["status"] == "BUILD_PORTFOLIO_FIRST"
assert res["paid_exams"] == []
assert res["estimated_spend_usd"] == 0.0
assert res["retired_warnings"] == ["COF-C02 -> COF-C03", "DP-203 -> DP-700"]
assert "ms-applied-skills-fabric-realtime" in res["free_badges"]`,
              },
              {
                name: 'Recommends AWS DEA-C01 + Terraform 004 within $225 budget once portfolio exists',
                code: `res = plan_cert_roadmap("AWS", 225.0, True, ["DAS-C01"])
assert res["status"] == "READY_FOR_PAID_EXAM"
assert res["paid_exams"] == ["DEA-C01", "TERRAFORM-004"], f"Got {res}"
assert res["estimated_spend_usd"] == 220.5
assert res["retired_warnings"] == ["DAS-C01 -> DEA-C01"]`,
              },
              {
                name: 'Falls back to Terraform-only or FREE_TRACK_ONLY on tight budgets and rejects unknown clouds',
                code: `tight = plan_cert_roadmap("gcp", 50.0, True, [])
assert tight["status"] == "FREE_TRACK_ONLY"
assert tight["paid_exams"] == []
assert tight["estimated_spend_usd"] == 0.0

tf_only = plan_cert_roadmap("gcp", 100.0, True, ["terraform-003"])
assert tf_only["paid_exams"] == ["TERRAFORM-004"]
assert tf_only["estimated_spend_usd"] == 70.5
assert tf_only["retired_warnings"] == ["TERRAFORM-003 -> TERRAFORM-004"]

raised = False
try:
    plan_cert_roadmap("digitalocean", 200.0, True, [])
except ValueError:
    raised = True
assert raised, "Expected ValueError for unsupported cloud"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Spending hundreds of dollars on paid exams before shipping working, tested SQL/Python/dbt portfolio repositories on GitHub.',
        'Buying outdated study courses for retired exam codes such as Microsoft DP-203, Snowflake COF-C02, AWS DAS-C01, or HashiCorp Terraform 003.',
        'Confusing paid subscription tiers (like AWS Cloud Quest Data Analytics at $29/mo) with genuinely free skill badges.',
        'Cluttering a 1-page resume with 10+ beginner course certificates instead of highlighting 2–4 high-signal credentials alongside flagship projects.',
      ],
      troubleshooting: [
        {
          problem: 'Job postings in your city are split 50/50 between AWS and Azure/Fabric and you cannot pick an exam.',
          fix: 'Pick the cloud where you already have stronger hands-on project proof, OR start with the cloud-agnostic **HashiCorp Terraform Associate (004)** ($70.50) plus free **dbt Fundamentals** and **Snowflake** badges while you interview.',
        },
      ],
      references: [
        {
          title: 'AWS Certified Data Engineer — Associate (DEA-C01)',
          url: 'https://aws.amazon.com/certification/certified-data-engineer-associate/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Google Cloud Professional Data Engineer Certification',
          url: 'https://cloud.google.com/learn/certification/data-engineer',
          publisher: 'Google Cloud',
        },
        {
          title: 'Google Skills — Free Cloud & BigQuery Labs (Formerly Cloud Skills Boost)',
          url: 'https://www.skills.google/',
          publisher: 'Google',
        },
        {
          title: 'Microsoft Certified: Fabric Data Engineer Associate (DP-700)',
          url: 'https://learn.microsoft.com/en-us/credentials/certifications/fabric-data-engineer-associate/',
          publisher: 'Microsoft Learn',
        },
        {
          title: 'Databricks Certified Data Engineer Associate',
          url: 'https://www.databricks.com/learn/certification/data-engineer-associate',
          publisher: 'Databricks',
        },
        {
          title: 'HashiCorp Certifications (Terraform Associate 004)',
          url: 'https://developer.hashicorp.com/certifications/infrastructure-automation',
          publisher: 'HashiCorp',
        },
      ],
    },

    /* ================================================================ */
    /* LESSON 4: 30-Point Job-Ready Self-Assessment & Continuing Growth */
    /* ================================================================ */
    {
      id: 'p9-m4-l4-job-ready-checklist-continuing-learning',
      title: 'The 30-Point Job-Ready Verification & Continuing Engineering Growth',
      summary:
        'Test your actual command across all 30 Data Engineering job-readiness checkpoints in a 5-pillar interactive diagnostic quiz, analyze remaining gaps in Python, and chart your continuing learning plan.',
      minutes: 75,
      tier: 'browser',
      objectives: [
        'Audit concrete proficiency across all 30 Data Engineering job-readiness checkpoints spanning Linux/Python, SQL/DBs, Modeling/ELT, Distributed/Streaming, and Cloud/DevOps/Career',
        'Convert any missed checkpoint into a prioritized, tag-tracked study plan rather than guessing what to review next',
        'Execute a strong First-90-Days plan once hired into a production data engineering team',
        'Sustain lifelong technical growth around timeless systems fundamentals without falling into vendor tool hype',
      ],
      blocks: [
        {
          type: 'text',
          md: `## The 30-Point Data Engineering Job-Readiness Verification

A passive checklist where you mentally tick *"Yeah, I think I know Spark"* creates false confidence. Instead, this lesson turns all **30 Data Engineering Job-Readiness Checkpoints** (organized across 5 core pillars) into a **30-question diagnostic self-assessment**.

**How to use your score honestly:**
- **26–30 / 30 (≥ 87%):** Production interview ready — focus on mock interviews and active outreach.
- **21–25 / 30 (70–86%):** Close — review the specific pillar tags you missed and re-run their hands-on exercises.
- **< 21 / 30 (< 70%):** Loop back to the weak phases before burning your top target company interviews.

---

### Pillar 1 (Checkpoints 1–6): Systems, Linux, Git & Modern Python
1. **CLI Fluency:** Navigate POSIX filesystems, inspect processes, and chain pipes without a GUI.
2. **Safe Bash Scripting:** Harden automation scripts with strict failure flags (\`set -euo pipefail\`).
3. **Git Mastery:** Execute interactive rebasing, resolve merge conflicts, and write Conventional Commits.
4. **Modern Typed Python:** Write Python 3.12+ with strict type annotations (\`mypy --strict\`).
5. **Schema Contracts:** Validate untyped payloads strictly (Pydantic v2) rather than trusting raw dicts.
6. **Memory-Bounded Generators & Pytest:** Stream multi-GB files in constant RAM using \`yield\` and test with \`pytest\` fixtures/mocks.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p9-ready-01',
              prompt:
                '[Checkpoint 1 — CLI Fluency] To inspect which process is listening on TCP port `5432` on macOS (or Linux without `netstat`), you run `___ -i :5432`.',
              answers: [['lsof']],
              explanation:
                '`lsof -i :5432` lists open network sockets on port 5432 natively on macOS and Linux — essential when local PostgreSQL or Docker ports collide.',
              tags: ['readiness-linux-cli'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-02',
              prompt:
                '[Checkpoint 2 — Safe Bash] What does placing `set -euo pipefail` at the top of a deployment Bash script guarantee?',
              options: [
                'It runs every command in parallel across CPU cores',
                'It exits immediately on non-zero exit status (`-e`), treats unset variables as errors (`-u`), and propagates failures inside piped commands (`-o pipefail`)',
                'It disables standard error output',
                'It automatically commits changes to Git',
              ],
              answer: 1,
              explanation:
                'Without `set -euo pipefail`, a failing command mid-pipe or an unset `$TARGET_BUCKET` variable can silently succeed and wipe or corrupt the wrong directory.',
              tags: ['readiness-bash'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-03',
              prompt:
                '[Checkpoint 3 — Git Hygiene] You made 6 messy local commits (`wip`, `fix`, `typo`) on a feature branch before opening a PR. Which Git command lets you squash and reword them into clean atomic commits?',
              options: [
                '`git reset --hard HEAD~6`',
                '`git rebase -i main` (interactive rebase)',
                '`git clone --squash`',
                '`git status --amend`',
              ],
              answer: 1,
              explanation:
                '`git rebase -i` lets you squash, fixup, reorder, and reword local branch commits cleanly before merging — never rebase shared public `main` commits.',
              tags: ['readiness-git'],
            },
            {
              kind: 'truefalse',
              id: 'p9-ready-04',
              prompt:
                '[Checkpoint 4 — Typed Python] Running `mypy --strict` catches mismatched function return types and unhandled `None` (`Optional`) dereferences statically before pipeline code ever runs in production.',
              answer: true,
              explanation:
                'True. Static type checking catches an entire class of `NoneType` and schema-mismatch crashes in CI seconds rather than at 3 AM in Airflow.',
              tags: ['readiness-python-typing'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-05',
              prompt:
                '[Checkpoint 5 — Data Validation] Why do production ingestion gateways validate incoming JSON API payloads with **Pydantic v2** models before writing downstream?',
              options: [
                'Pydantic replaces SQL databases',
                'It enforces explicit field types, required keys, and value constraints (e.g., `amount >= 0`) at the system boundary so malformed records fail fast or route to a DLQ',
                'Python cannot parse JSON without Pydantic',
                'Pydantic compresses Parquet files',
              ],
              answer: 1,
              explanation:
                'Boundary contract enforcement prevents upstream schema drift and dirty strings from silently corrupting downstream Silver and Gold tables.',
              tags: ['readiness-pydantic'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-06',
              prompt:
                '[Checkpoint 6 — Streaming Memory & Testing] Why should a Python ETL script parsing a 6 GB CSV use a generator (`yield`) rather than `list(csv.DictReader(f))`?',
              options: [
                '`yield` uses multi-GPU acceleration',
                'A generator yields one record/batch at a time in $O(1)$ / $O(\\text{batch})$ RAM, avoiding OOM crashes on memory-constrained containers and 8 GB laptops',
                '`csv.DictReader` refuses to read files over 10 MB unless wrapped in `yield`',
                'Generators skip pytest assertions',
              ],
              answer: 1,
              explanation:
                'Materializing millions of row dicts in RAM explodes memory ~3–5x raw file size; streaming generators keep RAM usage flat regardless of file size.',
              tags: ['readiness-python-generators'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Pillar 2 (Checkpoints 7–12): SQL, Query Performance & Relational Internals
7. **Logical Execution Order:** Explain why \`WHERE\` cannot reference \`SELECT\` aliases or window functions.
8. **Bounded Window Frames:** Write precise \`ROWS BETWEEN\` frames, \`LAG\`/\`LEAD\`, and \`DENSE_RANK\` queries.
9. **Recursive Hierarchies & Anti-Joins:** Traverse trees with \`WITH RECURSIVE\` and avoid \`NOT IN\` NULL traps with \`NOT EXISTS\`.
10. **Execution Plans & Indexing:** Read \`EXPLAIN (ANALYZE, BUFFERS)\` and design composite / partial B-Tree indexes.
11. **OLTP Storage & Concurrency:** Explain PostgreSQL 8 KB pages, WAL durability, and MVCC snapshot isolation.
12. **Row vs. Columnar Trade-Offs:** Explain why columnar Parquet/DuckDB crushes OLAP scans while row-stores win OLTP point writes.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-ready-07',
              prompt:
                '[Checkpoint 7 — SQL Execution Order] In ANSI SQL logical order, which clause executes immediately AFTER `GROUP BY` and BEFORE `SELECT`?',
              options: ['`LIMIT`', '`WHERE`', '`HAVING`', '`ORDER BY`'],
              answer: 2,
              explanation:
                'Logical order is `FROM -> WHERE -> GROUP BY -> HAVING -> WINDOW -> SELECT -> DISTINCT -> ORDER BY -> LIMIT`.',
              tags: ['readiness-sql-order'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-08',
              prompt:
                '[Checkpoint 8 — Window Frames] To calculate a running total that never lumps same-timestamp peer rows together, which frame clause must you specify?',
              options: [
                '`RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`',
                '`ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`',
                '`GROUP BY ROLLUP`',
                '`DISTINCT ON`',
              ],
              answer: 1,
              explanation:
                '`ROWS` operates strictly by physical row position; `RANGE` combines all peer rows with identical `ORDER BY` values.',
              tags: ['readiness-sql-windows'],
            },
            {
              kind: 'truefalse',
              id: 'p9-ready-09',
              prompt:
                '[Checkpoint 9 — Anti-Joins] Replacing `WHERE id NOT IN (SELECT id FROM t)` with `WHERE NOT EXISTS (SELECT 1 FROM t WHERE t.id = outer.id)` prevents silent empty results when `t.id` contains `NULL`.',
              answer: true,
              explanation:
                'True. `NOT EXISTS` evaluates cleanly even in the presence of NULLs.',
              tags: ['readiness-sql-antijoin'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-10',
              prompt:
                '[Checkpoint 10 — Composite Index Order] A query frequently filters `WHERE customer_id = 42 AND order_ts >= \'2026-09-01\'`. Which B-Tree composite index column order is optimal?',
              options: [
                '`(order_ts, customer_id)`',
                '`(customer_id, order_ts)` — equality predicate column first, range predicate column second',
                'Two separate single-column hash indexes on every text column',
                'Indexes do not help range predicates',
              ],
              answer: 1,
              explanation:
                'In a B-Tree composite index, placing the equality column (`customer_id`) first narrows straight to that customer\'s sorted leaf slice so the range scan on `order_ts` touches minimal pages.',
              tags: ['readiness-sql-indexing'],
            },
            {
              kind: 'fill',
              id: 'p9-ready-11',
              prompt:
                '[Checkpoint 11 — Postgres Concurrency] PostgreSQL lets analytical readers query consistent snapshots without blocking concurrent OLTP writers using ___ (four-letter acronym).',
              answers: [['mvcc']],
              explanation:
                'Multi-Version Concurrency Control (MVCC) keeps tuple versions tagged with transaction IDs (`xmin`/`xmax`) so readers never block writers and writers never block readers.',
              tags: ['readiness-db-internals'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-12',
              prompt:
                '[Checkpoint 12 — Row vs Columnar] Why are columnar formats (Parquet/DuckDB) poorly suited for high-frequency single-row OLTP updates?',
              options: [
                'Columnar formats cannot store integers',
                'Updating one row requires rewriting compressed column chunks across disk, creating severe write amplification',
                'Columnar engines do not support SQL `WHERE` clauses',
                'Columnar files cannot exceed 100 MB',
              ],
              answer: 1,
              explanation:
                'Columnar compression and contiguous column chunks maximize scan throughput at the cost of expensive single-row in-place mutations.',
              tags: ['readiness-storage-internals'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Pillar 3 (Checkpoints 13–18): Data Modeling, Modern ELT & Single-Node Analytics
13. **Kimball Dimensional Modeling:** Separate atomic grain Fact tables from descriptive Dimension tables.
14. **Slowly Changing Dimensions (SCD Type 2):** Preserve historical attribute versions via \`effective_from\`, \`effective_to\`, and \`is_current\`.
15. **Medallion Boundaries:** Enforce clear Bronze (raw immutable), Silver (conformed/deduped), and Gold (business star marts) contracts.
16. **dbt-core Incremental Models:** Use \`is_incremental()\` with \`unique_key\` merge strategies for idempotent warehouse transforms.
17. **Data Quality Gating:** Combine generic tests (\`unique\`, \`not_null\`, \`relationships\`) and singular business-rule tests (reconciliation).
18. **Single-Node First (DuckDB / Polars):** Choose lightweight single-node vectorized engines before paying distributed cluster tax.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-ready-13',
              prompt:
                '[Checkpoint 13 — Kimball Grain] What is the **single most critical rule** when designing a Fact table like `fct_order_lines`?',
              options: [
                'Mix order-level shipping fees and line-item quantities arbitrarily in the same rows',
                'Declare one exact, uniform grain (e.g., one row per order line item) and ensure every measure matches that exact grain',
                'Avoid foreign keys to dimension tables',
                'Store only text columns',
              ],
              answer: 1,
              explanation:
                'Mixing grains inside a fact table causes double-counting whenever analysts run `SUM()`. Every row in a fact table must represent the exact same atomic business event.',
              tags: ['readiness-data-modeling'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-14',
              prompt:
                '[Checkpoint 14 — SCD Type 2] A ShopStream customer moves from Germany to France in June. Finance requires Q1 orders to remain attributed to Germany and Q3 orders to France. Which SCD type solves this?',
              options: [
                'SCD Type 0 (reject all updates)',
                'SCD Type 1 (overwrite country in place)',
                'SCD Type 2 (expire the old dimension row with `effective_to` and insert a new versioned row with a new surrogate key)',
                'Drop the customer dimension',
              ],
              answer: 2,
              explanation:
                'SCD Type 2 tracks full attribute history via versioned rows and surrogate keys so historical facts remain linked to the attribute values valid at transaction time.',
              tags: ['readiness-scd2'],
            },
            {
              kind: 'truefalse',
              id: 'p9-ready-15',
              prompt:
                '[Checkpoint 15 — Medallion Architecture] The Bronze layer should preserve raw, immutable source payloads (without destructive filtering or overwrites) so you can deterministically replay Silver and Gold transforms after a bug fix.',
              answer: true,
              explanation:
                'True. Keeping Bronze append-only and untouched is your safety net for deterministic historical backfills.',
              tags: ['readiness-medallion'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-16',
              prompt:
                '[Checkpoint 16 — dbt Incremental] What happens if you configure a dbt model as `materialized=\'incremental\'` with `unique_key=\'order_id\'` and include a lookback window (`WHERE updated_at >= ... - INTERVAL \'3 days\'`)?',
              options: [
                'Every run duplicates the last 3 days of rows',
                'dbt merges only the recent 3-day slice on `order_id`, capturing late-arriving updates idempotently without rescanning multi-year history',
                'dbt deletes the entire table before each run',
                'Incremental models cannot have dbt tests',
              ],
              answer: 1,
              explanation:
                'Incremental `merge` + a bounded lookback window handles late updates idempotently while avoiding costly full-table scans.',
              tags: ['readiness-dbt'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-17',
              prompt:
                '[Checkpoint 17 — Data Quality Tests] Which dbt test type verifies a custom cross-table business invariant like *"total debits equal total credits for every journal entry"*?',
              options: [
                'A generic `not_null` test',
                'A **singular test** (a SQL query in `tests/` that passes only when it returns 0 failing rows)',
                'A YAML comment',
                'A `README.md` badge',
              ],
              answer: 1,
              explanation:
                'Singular dbt tests express arbitrary domain invariants as SQL queries that return failing rows; zero rows = PASS.',
              tags: ['readiness-data-quality'],
            },
            {
              kind: 'truefalse',
              id: 'p9-ready-18',
              prompt:
                '[Checkpoint 18 — Single-Node Analytics] For a 15 GB daily analytical workload, DuckDB or Polars on a single machine often runs faster and dramatically cheaper than provisioning a distributed Spark cluster.',
              answer: true,
              explanation:
                'True. Eliminating JVM startup, cluster spin-up, and cross-node network shuffles makes modern vectorized single-node engines hard to beat below ~100 GB/day.',
              tags: ['readiness-single-node'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Pillar 4 (Checkpoints 19–24): Lakehouse, Distributed Compute, Orchestration & Streaming
19. **Apache Parquet Internals:** Explain row groups, column chunks, min/max zone-map statistics, dictionary/RLE encoding.
20. **Apache Iceberg Metadata:** Trace Catalog → Metadata JSON → Manifest List → Manifest Files → Parquet data files (enabling ACID & time travel).
21. **PySpark Execution Model:** Distinguish lazy transformations (\`filter\`, \`join\`) from actions (\`write\`, \`count\`) and wide shuffle stages.
22. **Spark Skew & AQE Tuning:** Diagnose OOM/spill in Spark UI and apply AQE, broadcast joins, and key salting.
23. **Airflow 3.x Orchestration:** Build clean TaskFlow DAGs and event-driven \`@asset\` data-aware schedules.
24. **Kafka 4.x KRaft & Delivery Semantics:** Explain partition keys, consumer groups, offset commits, KRaft quorum, and idempotent/EOS processing.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-ready-19',
              prompt:
                '[Checkpoint 19 — Parquet Internals] How does a query engine skip reading 90% of a Parquet file when executing `WHERE event_date = \'2026-09-23\'`?',
              options: [
                'It parses every row sequentially with regex',
                'It inspects row-group min/max statistics (zone maps) stored in the Parquet footer and skips any row group whose range cannot match',
                'Parquet stores a B-Tree on every cell',
                'It decompresses the entire file into RAM first',
              ],
              answer: 1,
              explanation:
                'Parquet footers hold column min/max statistics per row group (predicate pushdown / row-group pruning), dramatically cutting disk and S3 I/O.',
              tags: ['readiness-parquet'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-20',
              prompt:
                '[Checkpoint 20 — Apache Iceberg] How does Apache Iceberg achieve atomic snapshot commits and time-travel queries on immutable S3 object storage?',
              options: [
                'By mutating bytes inside existing Parquet files in place',
                'By writing new Parquet data files plus manifest metadata, then atomically swapping the Catalog pointer to a new immutable metadata JSON snapshot',
                'By keeping all table rows inside PostgreSQL',
                'By disabling concurrent readers during writes',
              ],
              answer: 1,
              explanation:
                'Immutable data files + atomic Catalog compare-and-swap pointer updates guarantee ACID isolation and preserve prior snapshots for time travel.',
              tags: ['readiness-iceberg'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-21',
              prompt:
                '[Checkpoint 21 — PySpark Shuffles] Which PySpark DataFrame operation triggers a **wide transformation (network shuffle)** across executors?',
              options: [
                '`.filter(col("amount") > 0)`',
                '`.select("order_id", "amount")`',
                '`.groupBy("customer_id").sum("amount")`',
                '`.withColumn("amount_cents", col("amount") * 100)`',
              ],
              answer: 2,
              explanation:
                '`groupBy` (and non-broadcast `join`) must redistribute matching keys across executors over the network (shuffle), whereas `filter`, `select`, and `withColumn` are narrow partition-local transformations.',
              tags: ['readiness-spark'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-22',
              prompt:
                '[Checkpoint 22 — Spark Optimization] You join a 500 GB fact table with a 5 MB country lookup table in PySpark. Which join strategy completely avoids shuffling the 500 GB fact table?',
              options: [
                'Sort-Merge Join',
                'Broadcast Hash Join (`broadcast(dim_countries)`)',
                'Cartesian Cross Join',
                'Nested Loop Disk Spill Join',
              ],
              answer: 1,
              explanation:
                'Broadcasting the tiny 5 MB dimension table to every executor lets each partition join locally in memory with zero shuffle of the 500 GB fact table.',
              tags: ['readiness-spark-tuning'],
            },
            {
              kind: 'truefalse',
              id: 'p9-ready-23',
              prompt:
                '[Checkpoint 23 — Airflow 3.x] Using Airflow 3.x data-aware `@asset` scheduling triggers downstream transformation DAGs automatically as soon as upstream datasets finish updating, avoiding brittle guesswork cron offsets.',
              answer: true,
              explanation:
                'True. Asset-centric scheduling decouples pipelines from arbitrary cron guesses (like "run at 03:30 and hope ingestion finished at 03:15").',
              tags: ['readiness-airflow'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-24',
              prompt:
                '[Checkpoint 24 — Kafka Ordering] In Apache Kafka, strict message ordering is guaranteed at which scope?',
              options: [
                'Globally across all topics in the cluster',
                'Globally across all partitions of a topic regardless of key',
                'Strictly **within a single partition** (so events sharing the same partition key, such as `user_id`, stay ordered)',
                'Kafka never guarantees ordering',
              ],
              answer: 2,
              explanation:
                'Kafka guarantees strict append-order within a single partition. Choosing the right partition key (e.g., `user_id` or `order_id`) keeps per-entity events in order without sacrificing horizontal throughput.',
              tags: ['readiness-kafka'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Pillar 5 (Checkpoints 25–30): Cloud, Infrastructure as Code, Observability & Career Execution
25. **Cloud Primitives & Least Privilege:** Configure IAM least-privilege roles, S3 storage lifecycle rules, and serverless Glue/Athena.
26. **Terraform IaC & State:** Manage cloud resources declaratively with modular Terraform and remote state locking.
27. **Containers & Multi-Stage Docker:** Build lean multi-stage Docker images and reproducible Docker Compose stacks.
28. **CI/CD Pipelines:** Automate linting, typing, pytest, and dbt tests on every PR via GitHub Actions.
29. **Five Pillars of Observability:** Monitor Freshness, Volume, Schema, Distribution, and Column Lineage (OpenLineage/Marquez).
30. **System Design, Portfolio & Live Coding:** Lead a 45-minute design round, defend 3–4 tested GitHub repos, and solve live SQL/Python drills cleanly.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p9-ready-25',
              prompt:
                '[Checkpoint 25 — AWS IAM & S3] Which IAM policy practice follows the principle of **least privilege** for a read-only analytics Athena job?',
              options: [
                'Attach `AdministratorAccess` (`*:*`) so permissions never fail',
                'Grant only `s3:GetObject` and `s3:ListBucket` scoped specifically to the Gold S3 bucket ARN and required Glue catalog resources',
                'Make the S3 bucket publicly readable on the internet',
                'Share the root AWS account access key in `.env`',
              ],
              answer: 1,
              explanation:
                'Least-privilege IAM scopes exact actions and exact resource ARNs so a compromised job or accidental bug cannot delete raw data or mutate unrelated cloud services.',
              tags: ['readiness-cloud-iam'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-26',
              prompt:
                '[Checkpoint 26 — Terraform State] Why do production teams store `terraform.tfstate` in a remote encrypted backend (e.g., S3 with locking) instead of committing it to Git?',
              options: [
                'Git cannot store JSON files',
                'State files can contain sensitive secrets AND remote state locking prevents two engineers running `terraform apply` simultaneously from corrupting infrastructure',
                'Terraform refuses to run locally without S3',
                'Remote state makes AWS services free',
              ],
              answer: 1,
              explanation:
                'Remote locked state protects credentials out of Git and prevents concurrent apply race conditions across teams.',
              tags: ['readiness-terraform'],
            },
            {
              kind: 'truefalse',
              id: 'p9-ready-27',
              prompt:
                '[Checkpoint 27 — Multi-Stage Docker] Multi-stage Docker builds reduce final production image size and attack surface by compiling build tools/wheels in a builder stage and copying only runtime artifacts into a slim final image.',
              answer: true,
              explanation:
                'True. Smaller images pull faster in CI/Airflow Kubernetes pods, save registry storage, and exclude compilers (`gcc`) from production containers.',
              tags: ['readiness-docker'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-28',
              prompt:
                '[Checkpoint 28 — CI/CD Gating] What is the core purpose of running `ruff`, `mypy`, `pytest`, and `dbt test` inside GitHub Actions on every pull request?',
              options: [
                'To slow down developers on purpose',
                'To automatically block regressions, schema violations, and broken SQL/Python logic *before* code merges to `main`',
                'To replace code reviews permanently',
                'To deploy straight to production without testing',
              ],
              answer: 1,
              explanation:
                'Automated PR quality gates shift defect detection left — catching bugs in 60 seconds during CI instead of during a 3 AM production run.',
              tags: ['readiness-cicd'],
            },
            {
              kind: 'fill',
              id: 'p9-ready-29',
              prompt:
                '[Checkpoint 29 — Five Pillars of Observability] The five pillars of data observability are Freshness, Volume, Schema, Distribution, and ___ (tracking upstream/downstream table and column dependencies).',
              answers: [['lineage', 'data lineage']],
              explanation:
                'Lineage (captured via OpenLineage into tools like Marquez) lets engineers trace blast radius instantly when an upstream source breaks.',
              tags: ['readiness-observability'],
            },
            {
              kind: 'mcq',
              id: 'p9-ready-30',
              prompt:
                '[Checkpoint 30 — End-to-End Job Readiness] Which combination signals true production job-readiness for a Junior-to-Mid Data Engineer in 2026?',
              options: [
                'Memorizing 50 tool logos without writing tests or SQL',
                'Solving timed analytical SQL & streaming Python problems cleanly, leading a structured 45-minute capacity-driven system design, and defending 3–4 tested, reproducible GitHub projects culminating in `production-platform`',
                'Completing 100 passive video lectures with zero code written',
                'Only knowing how to drag CSV files into Excel',
              ],
              answer: 1,
              explanation:
                'Job readiness is proven by demonstrable, tested output across SQL, Python, architecture trade-offs, and public engineering craft.',
              tags: ['readiness-overall'],
            },
          ],
        },
        {
          type: 'text',
          md: `---

## Continuing Learning & Your First 90 Days on the Job

Getting hired is the starting line, not the finish line. Data engineering tooling changes every 2–3 years, while **distributed systems fundamentals stay true for decades**.

### Your First 90 Days as a Hired Data Engineer
New hires often stumble by either staying silent for two months OR proposing a massive platform rewrite on Day 12 before understanding why legacy workarounds exist. Follow a deliberate 30/60/90-day trust curve:
- **Days 1–30 (Listen, Run, Map & Earn Early Trust):**
  - Clone every core repository, get \`pytest\` and \`dbt run --target dev\` passing cleanly on your workstation, and read the last 5 postmortem docs to learn the team's real failure modes.
  - Trace the top 3 executive dashboards backward through OpenLineage / dbt docs all the way to raw OLTP/API ingestion sources.
  - Ship **3 small, low-risk, high-value PRs** in your first month: add missing \`not_null\`/\`unique\` dbt tests, clarify an outdated onboarding step in \`README.md\`, and fix one noisy alert or slow SQL filter.
- **Days 31–60 (Own a Vertical Slice End-to-End):**
  - Take full ownership of one new data source or dimensional mart from ingestion contract through Silver/Gold dbt models, automated Soda/dbt quality gates, Airflow 3 Asset triggers, and an on-call runbook.
  - Shadow a business stakeholder (Finance, Product, or Ops) for 30 minutes to watch *how* they actually filter and interpret your Gold tables — data engineers who understand the business domain get promoted twice as fast!
- **Days 61–90 (Multiply Team Leverage & Deliver a Measurable Win):**
  - Audit \`INFORMATION_SCHEMA.JOBS\` / \`QUERY_HISTORY\` / AWS Cost Explorer to find the single costliest or slowest recurring pipeline; ship one measurable improvement (e.g., partitioning/clustering a 10 TB table, eliminating a fan-out join, or cutting CI runtime by 50%).
  - Author a concise 1-page **Architecture Decision Record (ADR)** proposing one high-leverage engineering improvement backed by measured benchmark numbers rather than opinions.

### Converting Weak Checkpoints Into a Focused 14-Day Sprint
If your 30-point diagnostic score fell below 85%, resist the urge to "re-read the whole Academy from Lesson 1." Instead:
1. Group your missed checkpoints by **pillar** and sort by **interview frequency** (SQL & Data Modeling first -> Python Streaming -> Cloud & Distributed Systems).
2. For each weak tag, re-solve **two hands-on exercises from scratch** without looking at the reference solution, narrating your invariants out loud as if an interviewer is sitting beside you.
3. Re-take the missed checkpoint pillar 72 hours later (spaced repetition!) to verify retention before booking your top-choice interview loops.

### Stay Sharp Without Chasing Tool Hype
\`\`\`mermaid
flowchart LR
    Core["Timeless Core (70% Effort)\nSQL Internals, Storage Formats, Distributed Systems, Modeling"] --> Craft["Production Craft (20% Effort)\nRelease Notes: Postgres, Iceberg, Kafka, dbt, Spark"]
    Craft --> Edge["Emerging Horizon (10% Effort)\nAI/RAG Data Pipelines, Lakehouse Catalogs, FinOps"]
    Edge --> Core
\`\`\`

- **Timeless reading shelf:** *Designing Data-Intensive Applications* (Kleppmann), *Fundamentals of Data Engineering* (Reis & Housley), *The Data Warehouse Toolkit* (Kimball & Ross), and *Database Internals* (Petrov).
- **Primary engineering sources over social-media hype:** Read release changelogs and real architecture posts from **PostgreSQL**, **Apache Iceberg**, **Apache Kafka**, **DuckDB**, **Netflix TechBlog**, **Uber Engineering**, and **Stripe Engineering**.
- **Long-term specialization options:** Staff/Principal Data Engineer (cross-org architecture), Data Platform Engineer (distributed infra/IaC/FinOps), Analytics Engineering Lead (semantic modeling & business impact), or AI Data Infrastructure Engineer (unstructured/multimodal & governance pipelines).`,
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p9-ex-py-readiness-gap-analyzer',
            title: '30-Point Job-Readiness Scorecard & Study Gap Prioritizer',
            prompt: `A virtual file \`data/readiness_scores.json\` holds a learner's results across the 30 job-readiness checkpoints grouped into 5 pillars:
\`\`\`json
[
  {"id": 1, "pillar": "systems_python", "topic": "CLI Fluency", "passed": true, "weight": 2},
  ...
]
\`\`\`

Write \`analyze_readiness(filepath)\` that returns:
- \`total_passed\`: count of passed checkpoints
- \`total_checkpoints\`: total checkpoints in file
- \`overall_pct\`: \`round(100.0 * total_passed / total_checkpoints, 2)\`
- \`pillar_pct\`: dict mapping \`pillar -> round(100.0 * passed / total_in_pillar, 2)\`, sorted by pillar key
- \`job_ready\`: \`True\` ONLY if \`overall_pct >= 80.0\` AND every pillar in \`pillar_pct\` is \`>= 70.0\`
- \`top_study_gaps\`: list of up to **5** failed checkpoint \`topic\` strings, prioritized by:
  1. Weakest pillar first (\`pillar_pct[pillar] ASC\`)
  2. Highest checkpoint weight first (\`-weight\`)
  3. Checkpoint \`id ASC\` as final tiebreaker`,
            files: {
              'data/readiness_scores.json': `[
  {"id": 1, "pillar": "systems_python", "topic": "CLI Fluency", "passed": true, "weight": 2},
  {"id": 2, "pillar": "systems_python", "topic": "Safe Bash Scripting", "passed": true, "weight": 2},
  {"id": 3, "pillar": "systems_python", "topic": "Git Rebase", "passed": true, "weight": 2},
  {"id": 4, "pillar": "systems_python", "topic": "Typed Python", "passed": true, "weight": 3},
  {"id": 5, "pillar": "systems_python", "topic": "Pydantic Contracts", "passed": false, "weight": 3},
  {"id": 6, "pillar": "systems_python", "topic": "Streaming Generators", "passed": true, "weight": 3},
  {"id": 7, "pillar": "sql_databases", "topic": "SQL Execution Order", "passed": true, "weight": 3},
  {"id": 8, "pillar": "sql_databases", "topic": "Window Frames", "passed": true, "weight": 3},
  {"id": 9, "pillar": "sql_databases", "topic": "Anti-Joins", "passed": true, "weight": 3},
  {"id": 10, "pillar": "sql_databases", "topic": "Composite Indexing", "passed": false, "weight": 3},
  {"id": 11, "pillar": "sql_databases", "topic": "MVCC & WAL", "passed": true, "weight": 2},
  {"id": 12, "pillar": "sql_databases", "topic": "Row vs Columnar", "passed": true, "weight": 2},
  {"id": 13, "pillar": "modeling_elt", "topic": "Kimball Grain", "passed": true, "weight": 3},
  {"id": 14, "pillar": "modeling_elt", "topic": "SCD Type 2", "passed": true, "weight": 3},
  {"id": 15, "pillar": "modeling_elt", "topic": "Medallion Boundaries", "passed": true, "weight": 2},
  {"id": 16, "pillar": "modeling_elt", "topic": "dbt Incremental", "passed": true, "weight": 3},
  {"id": 17, "pillar": "modeling_elt", "topic": "Data Quality Tests", "passed": true, "weight": 3},
  {"id": 18, "pillar": "modeling_elt", "topic": "DuckDB Single-Node", "passed": true, "weight": 2},
  {"id": 19, "pillar": "distributed_streaming", "topic": "Parquet Internals", "passed": true, "weight": 2},
  {"id": 20, "pillar": "distributed_streaming", "topic": "Iceberg Metadata", "passed": false, "weight": 3},
  {"id": 21, "pillar": "distributed_streaming", "topic": "PySpark Shuffles", "passed": true, "weight": 3},
  {"id": 22, "pillar": "distributed_streaming", "topic": "Spark Skew & AQE", "passed": false, "weight": 4},
  {"id": 23, "pillar": "distributed_streaming", "topic": "Airflow 3 Assets", "passed": true, "weight": 2},
  {"id": 24, "pillar": "distributed_streaming", "topic": "Kafka KRaft Ordering", "passed": false, "weight": 3},
  {"id": 25, "pillar": "cloud_devops_career", "topic": "AWS IAM Least Privilege", "passed": true, "weight": 3},
  {"id": 26, "pillar": "cloud_devops_career", "topic": "Terraform State Lock", "passed": false, "weight": 2},
  {"id": 27, "pillar": "cloud_devops_career", "topic": "Multi-Stage Docker", "passed": true, "weight": 2},
  {"id": 28, "pillar": "cloud_devops_career", "topic": "GitHub Actions CI", "passed": true, "weight": 3},
  {"id": 29, "pillar": "cloud_devops_career", "topic": "Five Pillars Observability", "passed": true, "weight": 2},
  {"id": 30, "pillar": "cloud_devops_career", "topic": "System Design Delivery", "passed": true, "weight": 4}
]`,
            },
            starter: `import json
from collections import defaultdict

def analyze_readiness(filepath: str) -> dict:
    # TODO: compute pillar percentages, job_ready gate, and top 5 prioritized study gaps
    return {}
`,
            hints: [
              'Load the JSON list with `json.load(fh)`, group counts of `total` and `passed` per `pillar`, and build `pillar_pct = {p: round(100.0 * passed[p] / totals[p], 2) for p in sorted(totals)}`.',
              'Compute `overall_pct = round(100.0 * total_passed / len(items), 2)` and `job_ready = overall_pct >= 80.0 and all(pct >= 70.0 for pct in pillar_pct.values())`.',
              'Filter `failed = [x for x in items if not x["passed"]]`, sort by `key=lambda x: (pillar_pct[x["pillar"]], -x["weight"], x["id"])`, and return `[x["topic"] for x in failed[:5]]`.',
            ],
            solution: `import json
from collections import defaultdict

def analyze_readiness(filepath: str) -> dict:
    with open(filepath, "r", encoding="utf-8") as fh:
        items = json.load(fh)

    pillar_total: dict[str, int] = defaultdict(int)
    pillar_passed: dict[str, int] = defaultdict(int)
    for item in items:
        p = item["pillar"]
        pillar_total[p] += 1
        if item["passed"]:
            pillar_passed[p] += 1

    total_checkpoints = len(items)
    total_passed = sum(pillar_passed.values())
    overall_pct = round(100.0 * total_passed / total_checkpoints, 2) if total_checkpoints else 0.0
    pillar_pct = {
        p: round(100.0 * pillar_passed[p] / pillar_total[p], 2)
        for p in sorted(pillar_total)
    }

    job_ready = overall_pct >= 80.0 and all(pct >= 70.0 for pct in pillar_pct.values())

    failed = [item for item in items if not item["passed"]]
    failed.sort(key=lambda x: (pillar_pct[x["pillar"]], -x["weight"], x["id"]))
    top_study_gaps = [item["topic"] for item in failed[:5]]

    return {
        "total_passed": total_passed,
        "total_checkpoints": total_checkpoints,
        "overall_pct": overall_pct,
        "pillar_pct": pillar_pct,
        "job_ready": job_ready,
        "top_study_gaps": top_study_gaps,
    }
`,
            solutionExplanation:
              'Notice that even though the learner hits `80.0%` overall (24/30), `distributed_streaming` is at `50.0%` (< 70%), so `job_ready` is `False` — and the prioritizer automatically puts the three failed distributed/streaming topics (`Spark Skew & AQE`, `Iceberg Metadata`, `Kafka KRaft Ordering`) at the very top of the study queue!',
            difficulty: 'beginner',
            tags: ['readiness-overall', 'python-json', 'python-sorting'],
            kind: 'python',
            tests: [
              {
                name: 'Computes readiness score, catches weak pillar, and ranks top 5 study gaps',
                code: `res = analyze_readiness("data/readiness_scores.json")
assert res["total_passed"] == 24 and res["total_checkpoints"] == 30
assert res["overall_pct"] == 80.0
assert res["pillar_pct"]["distributed_streaming"] == 50.0
assert res["pillar_pct"]["modeling_elt"] == 100.0
assert res["job_ready"] is False, "distributed_streaming is 50% < 70%, so must not be job_ready"
assert res["top_study_gaps"] == [
    "Spark Skew & AQE",
    "Iceberg Metadata",
    "Kafka KRaft Ordering",
    "Pydantic Contracts",
    "Composite Indexing",
], f"Got {res['top_study_gaps']}"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Studying topics you already feel comfortable with while ignoring a single weak pillar (like Distributed Systems or SQL Indexing) that keeps blocking interviews.',
        'Chasing a new buzzword tool every month instead of deepening core storage, SQL, Python, and distributed systems principles.',
        'Trying to rewrite your new company\'s whole data stack during your first 30 days before earning trust and understanding historical context.',
      ],
      troubleshooting: [
        {
          problem: 'You scored below 70% on one specific pillar in the 30-point assessment.',
          fix: 'Filter your study review to those exact tags for 1 week, rebuild one targeted mini-exercise or project feature in that pillar, and retake the quiz until every pillar clears 70%+ and overall clears 80%+.',
        },
      ],
      references: [
        {
          title: 'PostgreSQL Current Documentation',
          url: 'https://www.postgresql.org/docs/current/',
          publisher: 'PostgreSQL Global Development Group',
        },
        {
          title: 'Apache Iceberg Documentation',
          url: 'https://iceberg.apache.org/docs/latest/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Spark Documentation',
          url: 'https://spark.apache.org/docs/latest/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Docker Documentation — Multi-Stage Builds',
          url: 'https://docs.docker.com/build/building/multi-stage/',
          publisher: 'Docker',
        },
      ],
    },
  ],

  /* ================================================================ */
  /* MODULE 4 QUIZ (12 Mixed Questions)                               */
  /* ================================================================ */
  quiz: [
    {
      kind: 'mcq',
      id: 'p9-m4-quiz-q1',
      prompt:
        'Which resume skills section layout is easiest for a hiring manager to evaluate in 10 seconds?',
      options: [
        'One alphabetical paragraph of 35 tools including Microsoft Word and Slack',
        '3–5 logical architectural groups (Languages, Modeling/ELT, Distributed/Streaming, Orchestration/Quality, Cloud/IaC) listing only tools you can defend live',
        'Graphic 5-star progress bars next to every tool',
        'Omitting technical skills altogether',
      ],
      answer: 1,
      explanation:
        'Logical grouping maps straight onto how data platforms are architected and lets managers verify stack alignment instantly.',
      tags: ['resume-craft'],
    },
    {
      kind: 'truefalse',
      id: 'p9-m4-quiz-q2',
      prompt:
        'On a Data Engineering resume, a 2-line targeted summary stating your specialization, core tools, and primary strength outperforms a generic paragraph full of buzzwords like "results-driven team player".',
      answer: true,
      explanation:
        'True. Recruiters skip cliché buzzword summaries; two concrete technical lines frame the entire page.',
      tags: ['resume-craft'],
    },
    {
      kind: 'fill',
      id: 'p9-m4-quiz-q3',
      prompt:
        'In the STAR+L behavioral interview framework, the `+L` stands for the systemic ___ or permanent guardrail you put in place after resolving the incident.',
      answers: [['lesson', 'learning', 'lessons']],
      explanation:
        'Adding Lesson/Prevention demonstrates senior systems thinking — turning a one-off firefight into permanent reliability.',
      tags: ['behavioral-star'],
    },
    {
      kind: 'mcq',
      id: 'p9-m4-quiz-q4',
      prompt:
        'You caused a production warehouse cost spike while testing an unbounded backfill. How should you discuss this in an interview when asked *"Tell me about a mistake you made"*?',
      options: [
        'Say you have never made a mistake in production',
        'Blame the cloud vendor for bad pricing defaults',
        'Own the mistake directly, explain how quickly you killed the job and communicated transparently, and describe the credit limits and dev-environment guardrails you shipped in the blameless postmortem',
        'Make up a fake minor typo story so nothing looks serious',
      ],
      answer: 2,
      explanation:
        'Hiring managers know every real engineer breaks something eventually; they hire engineers who detect fast, own transparently, and harden the platform afterward.',
      tags: ['behavioral-star', 'postmortem-culture'],
    },
    {
      kind: 'mcq',
      id: 'p9-m4-quiz-q5',
      prompt:
        'Which Data Engineering job sub-track emphasizes SQL, dbt-core, dimensional star schemas, semantic metrics, and close stakeholder collaboration most heavily?',
      options: [
        'Kernel Driver Engineer',
        'Analytics Engineer',
        'Network Hardware Engineer',
        'Embedded Firmware Engineer',
      ],
      answer: 1,
      explanation:
        'Analytics Engineers own the transformation, modeling, testing, and metric-governance layer inside the data warehouse/lakehouse.',
      tags: ['job-search-strategy'],
    },
    {
      kind: 'mcq',
      id: 'p9-m4-quiz-q6',
      prompt:
        'Your job-search tracker shows 80 cold applications, 2 recruiter screens (2.5%), and 100% pass rate once you reach screens. What is your highest-leverage next move?',
      options: [
        'Spend 3 weeks practicing hard graph algorithms',
        'Upgrade your resume bullets/portfolio visibility AND shift half your weekly effort toward warm engineering outreach and referrals',
        'Apply to 300 more jobs with the exact same unchanged resume',
        'Stop interviewing for 6 months',
      ],
      answer: 1,
      explanation:
        'A 2.5% screen rate with high interview conversion proves the top of your funnel (resume signal + cold-apply channel) is the bottleneck.',
      tags: ['job-search-strategy'],
    },
    {
      kind: 'truefalse',
      id: 'p9-m4-quiz-q7',
      prompt:
        'When sending warm outreach to a data engineer at a target company, leading with a specific technical detail about their team\'s stack or engineering blog and linking one relevant repo gets far higher replies than a generic "please refer me" message.',
      answer: true,
      explanation:
        'True. Specific, low-friction technical notes respect the engineer\'s time and immediately prove you are a genuine builder.',
      tags: ['job-search-strategy'],
    },
    {
      kind: 'mcq',
      id: 'p9-m4-quiz-q8',
      prompt:
        'When evaluating two competing Junior/Mid Data Engineer job offers with similar base salaries, which factor typically compounds your 3-year career trajectory the MOST?',
      options: [
        'Free office snacks',
        'Strong senior engineering mentorship, modern code-reviewed stack (SQL/Python/dbt/IaC/tests), and real production pipeline ownership',
        'An impressive-sounding job title on a solo team maintaining legacy spreadsheets',
        'Unverified early-stage paper options valued at a hypothetical future IPO',
      ],
      answer: 1,
      explanation:
        'Early-career compounding comes from working in an engineering-rigorous data team where code reviews, testing, and modern architecture are daily habits.',
      tags: ['job-search-strategy'],
    },
    {
      kind: 'mcq',
      id: 'p9-m4-quiz-q9',
      prompt:
        'What is the wisest strategy during your **First 30 Days** in a new Data Engineering role?',
      options: [
        'Propose rewriting the company\'s entire warehouse into a brand-new framework on Day 5',
        'Clone the repos, map real lineage and top failure/cost pain points, learn historical context, and ship small high-trust reliability fixes (tests, runbooks, bug fixes)',
        'Work in complete isolation without asking stakeholders how tables are used',
        'Delete old Airflow DAGs you do not recognize yet',
      ],
      answer: 1,
      explanation:
        'Understanding existing context and earning trust with quick, safe reliability wins sets you up to lead major architectural work in Days 60–90.',
      tags: ['continuing-learning'],
    },
    {
      kind: 'truefalse',
      id: 'p9-m4-quiz-q10',
      prompt:
        'Scoring 85% overall on the 30-point job-readiness assessment with 100% in four pillars and 25% in SQL & Databases means you are completely ready for Data Engineering technical screens.',
      answer: false,
      explanation:
        'False! Because SQL is the #1 technical screen filter, a severe gap in any single core pillar will block interview loops even if your overall average looks high.',
      tags: ['readiness-overall'],
    },
    {
      kind: 'mcq',
      id: 'p9-m4-quiz-q11',
      prompt:
        'What makes a Data Engineer\'s long-term career resilient across changing vendor trends?',
      options: [
        'Only learning one proprietary point-and-click GUI tool',
        'Investing ~70% of study time in timeless fundamentals (relational/storage internals, distributed systems, data modeling, software engineering) and ~30% tracking modern release notes and emerging AI/lakehouse patterns',
        'Chasing every trending tool launch weekly without building deep mastery',
        'Stopping all technical reading once hired',
      ],
      answer: 1,
      explanation:
        'Tools evolve, but fundamentals (columnar layout, ACID consensus, partitioning, idempotency, clean SQL/Python) transfer instantly to every new platform.',
      tags: ['continuing-learning'],
    },
    {
      kind: 'fill',
      id: 'p9-m4-quiz-q12',
      prompt:
        'Every strong Data Engineering resume bullet follows the **___ + Scale + Tech** formula.',
      answers: [['impact']],
      explanation:
        'Leading with measurable **Impact** (cost saved, latency cut, incidents prevented), grounded in **Scale** and **Tech**, transforms flat task lists into compelling engineering proof.',
      tags: ['resume-craft'],
    },
  ],

  /* ================================================================ */
  /* MODULE 4 ASSIGNMENT                                              */
  /* ================================================================ */
  assignment: {
    title: 'Assemble Your Job-Search Launch Kit & Offer Comparator',
    md: `### Part 1: Personal Career Launch Kit (Offline Deliverable)
1. **1-Page Resume:** Rewrite your top 5 bullets using **Impact + Scale + Tech**, group your skills into 4–5 clean categories, and link your GitHub \`production-platform\` repository at the top.
2. **5 STAR+L Cards:** Write concise 5-bullet outlines for each of the 5 core behavioral scenarios (outage/schema drift, optimization/cost, disagreement, stakeholder alignment, owning a mistake) and rehearse each under 2.5 minutes.
3. **Weekly Pipeline Tracker:** Set up a simple tracking table recording company, track, source (\`referral\` / \`direct_outreach\` / \`cold_apply\`), and funnel stage so you can optimize conversion objectively.

### Part 2: Risk-Adjusted Offer Comparator (Graded Below)
Build \`compare_offers(offers)\` in Python to compare competing job offers objectively on normalized annual total compensation (discounting illiquid private startup equity conservatively and adjusting for local cost-of-living index).`,
    exercise: {
      id: 'p9-assign-m4-offer-comparator',
      title: 'Normalized Data Engineering Offer Comparator',
      prompt: `Implement \`compare_offers(offers)\` where \`offers\` is a list of dicts, each containing:
- \`"company"\`: string
- \`"base_usd"\`: annual base salary (float)
- \`"bonus_pct"\`: target annual bonus percentage, e.g., \`10.0\` for 10% of base (float)
- \`"annual_equity_usd"\`: stated annual equity grant value (float)
- \`"is_public"\`: boolean (\`True\` for liquid public RSUs valued at \`1.0x\`; \`False\` for illiquid private startup options discounted to \`0.25x\`)
- \`"col_index"\`: cost-of-living index where \`1.0\` is baseline (e.g., \`1.35\` for an expensive metro, \`0.90\` for lower-cost remote)

For each offer compute:
- \`risk_adjusted_tc\`: \`round(base_usd + base_usd * (bonus_pct / 100.0) + annual_equity_usd * (1.0 if is_public else 0.25), 2)\`
- \`col_adjusted_tc\`: \`round(unrounded_risk_adjusted_tc / col_index, 2)\`

Return a list of dicts \`{"company": str, "risk_adjusted_tc": float, "col_adjusted_tc": float}\` sorted by \`col_adjusted_tc DESC, company ASC\`.`,
      starter: `def compare_offers(offers: list[dict]) -> list[dict]:
    # TODO: compute risk-adjusted and COL-adjusted total comp, sorted descending by col_adjusted_tc
    return []
`,
      hints: [
        'Calculate `equity_val = o["annual_equity_usd"] * (1.0 if o["is_public"] else 0.25)`.',
        'Calculate unrounded `tc = o["base_usd"] * (1.0 + o["bonus_pct"] / 100.0) + equity_val`, and `col_tc = tc / o["col_index"]`.',
        'Sort output dicts by `key=lambda r: (-r["col_adjusted_tc"], r["company"])`.',
      ],
      solution: `def compare_offers(offers: list[dict]) -> list[dict]:
    ranked: list[dict] = []
    for o in offers:
        equity = o["annual_equity_usd"] * (1.0 if o["is_public"] else 0.25)
        tc = o["base_usd"] * (1.0 + o["bonus_pct"] / 100.0) + equity
        col_tc = tc / o["col_index"]
        ranked.append({
            "company": o["company"],
            "risk_adjusted_tc": round(tc, 2),
            "col_adjusted_tc": round(col_tc, 2),
        })

    ranked.sort(key=lambda r: (-r["col_adjusted_tc"], r["company"]))
    return ranked
`,
      solutionExplanation:
        'Discounting illiquid private options conservatively (0.25x) and normalizing by cost-of-living index exposes cases where a slightly lower headline remote offer actually provides significantly stronger purchasing power and cash certainty than a high-COL startup offer.',
      difficulty: 'beginner',
      tags: ['job-search-strategy', 'python-sorting'],
      kind: 'python',
      tests: [
        {
          name: 'Ranks competing public, startup, and remote offers accurately',
          code: `offers = [
    {"company": "StartupX", "base_usd": 135000, "bonus_pct": 0.0, "annual_equity_usd": 60000, "is_public": False, "col_index": 1.35},
    {"company": "PublicCloud", "base_usd": 125000, "bonus_pct": 10.0, "annual_equity_usd": 25000, "is_public": True, "col_index": 1.20},
    {"company": "RemoteData", "base_usd": 120000, "bonus_pct": 8.0, "annual_equity_usd": 10000, "is_public": True, "col_index": 0.95},
]
# StartupX: tc = 135000 + 15000 = 150000; col = 111111.11
# PublicCloud: tc = 137500 + 25000 = 162500; col = 135416.67
# RemoteData: tc = 129600 + 10000 = 139600; col = 146947.37
res = compare_offers(offers)
assert [r["company"] for r in res] == ["RemoteData", "PublicCloud", "StartupX"], f"Got {res}"
assert res[0] == {"company": "RemoteData", "risk_adjusted_tc": 139600.0, "col_adjusted_tc": 146947.37}
assert res[1] == {"company": "PublicCloud", "risk_adjusted_tc": 162500.0, "col_adjusted_tc": 135416.67}
assert res[2] == {"company": "StartupX", "risk_adjusted_tc": 150000.0, "col_adjusted_tc": 111111.11}`,
        },
      ],
    },
  },
};
