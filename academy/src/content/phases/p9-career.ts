import type { Phase } from '../types';
import { m1SystemDesign } from './p9/m1-system-design';
import { m2TechnicalInterviews } from './p9/m2-technical-interviews';
import { m3PortfolioGithub } from './p9/m3-portfolio-github';
import { m4CareerReadiness } from './p9/m4-career-readiness';

const phase: Phase = {
  id: 'p9-career',
  number: 9,
  title: 'Professional Projects & Career Preparation',
  tagline:
    'Synthesize distributed system design, timed SQL & Python interviews, production GitHub portfolios, and career execution to land your Data Engineering role.',
  description: `Phase 9 bridges the final gap between *knowing data engineering tools* and **getting hired and thriving as a production Data Engineer**.

You will move through four capstone pillars:
1. **End-to-End Architecture & System Design:** Scope ambiguous requirements, define SLIs/SLOs and error budgets, perform back-of-envelope capacity math in Python, choose wisely between batch, Kappa, and Lakehouse Convergence, engineer idempotent backfills, and lead 45-minute whiteboard designs across e-commerce, clickstream, IoT, and financial CDC domains.
2. **Technical Interview Preparation:** Build muscle memory across 16 graded PostgreSQL interview patterns (top-N, running totals, deduplication, gaps & islands, cohorts, funnels, sessionization, anti-joins, recursive CTEs, fan-out debugging, and point-in-time SCD Type 2 dimensional attribution), 8 practical Python DE coding patterns (logs, hash joins, heaps, k-way merge, streaming generators, reconciliation), a complete 45-minute **Live Dimensional Modeling Whiteboard** playbook, and structured 3 AM production incident defenses.
3. **Portfolio & GitHub Engineering:** Turn your Academy projects — spanning **Track A (Junior Local Modern ELT)** and **Track B (Mid-Level Lakehouse & IaC)** anchored by your flagship **\`production-platform\`** capstone — into clean, recruiter-proof public repositories with engineering READMEs, Mermaid diagrams, 8 GB-safe Compose profiles, live GitHub Actions CI badges, and a 5-minute architectural defense script.
4. **Resume, Job Search, Certifications & Job Readiness:** Craft Impact + Scale + Tech resume bullets, rehearse five production STAR+L behavioral stories, run a metric-driven job search funnel, sequence **free credentials first and market-matched paid proctored exams second** (avoiding retired exam codes!), verify all **30 Job-Readiness Checkpoints** through an interactive diagnostic self-assessment, and plan your first 90 days and lifelong engineering growth.`,
  objectives: [
    'Lead a structured 45-minute distributed data system design interview and a live Kimball dimensional modeling whiteboard grounded in grain, SCD2, capacity math, and trade-offs',
    'Solve medium-to-hard analytical SQL and memory-bounded Python data engineering interview questions cleanly under timed pressure',
    'Respond calmly and systematically to production incidents (late data, 3 AM failures, duplicate rows, schema drift, and cloud cost spikes)',
    'Publish and defend a curated, CI-tested GitHub portfolio anchored by your end-to-end production-platform capstone',
    'Execute a data-driven job search with quantified Impact + Scale + Tech resume bullets, STAR+L stories, smart free-first certification sequencing, and 30-point verified readiness',
  ],
  prerequisites: [
    'p1-foundations',
    'p2-python',
    'p3-sql-databases',
    'p4-de-fundamentals',
    'p5-big-data',
    'p6-cloud',
    'p7-modern-stack',
    'p8-advanced',
  ],
  estimatedHours: 56,
  modules: [
    m1SystemDesign,
    m2TechnicalInterviews,
    m3PortfolioGithub,
    m4CareerReadiness,
  ],
  requiredProjects: ['production-platform'],
  exam: {
    minutes: 90,
    passPercent: 70,
    questions: [
      {
        kind: 'mcq',
        id: 'p9-exam-q01',
        prompt:
          'A clickstream pipeline ingests 50,000 events/sec average at 400 bytes/event, with a 4x flash-sale peak and 4x Parquet compression. What is the **peak ingestion throughput (MB/s)** and **daily compressed lakehouse growth (TB/day)**?',
        options: [
          'Peak 20 MB/s; 1.728 TB/day compressed',
          'Peak 80 MB/s; 0.432 TB/day compressed',
          'Peak 80 MB/s; 1.728 TB/day compressed',
          'Peak 200 MB/s; 4.32 TB/day compressed',
        ],
        answer: 1,
        explanation:
          'Avg = 50,000 * 400 = 20 MB/s -> Peak = 20 * 4 = 80 MB/s. Raw daily = 20 * 86,400 / 1,000,000 = 1.728 TB/day -> Compressed (4x) = 1.728 / 4 = 0.432 TB/day.',
        tags: ['system-design-capacity'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q02',
        prompt:
          'Which statement correctly distinguishes **SLI**, **SLO**, and **SLA** for a daily financial data pipeline?',
        options: [
          'SLA is the internal metric, SLI is the legal contract, SLO is CPU load',
          'SLI is the measured percentage of days tables pass audit before cutoff; SLO is the stricter internal target (generating an error budget); SLA is the external agreement carrying business consequences if breached',
          'SLI and SLA must always equal 100.0% so zero retries happen',
          'SLO applies only to web servers, never to batch data pipelines',
        ],
        answer: 1,
        explanation:
          'SLIs measure actual consumer-facing reliability, SLOs set stricter internal targets (with an error budget), and SLAs formalize external commitments.',
        tags: ['system-design-slo'],
      },
      {
        kind: 'truefalse',
        id: 'p9-exam-q03',
        prompt:
          'Modern Lakehouse Convergence replaces Lambda Architecture\'s two separate codebases by unifying continuous streaming appends and batch transformations over ACID open table formats such as Apache Iceberg.',
        answer: true,
        explanation:
          'True. Open table formats provide atomic commits and snapshot isolation directly on cloud object storage, eliminating dual-codebase metric drift.',
        tags: ['lambda-kappa-lakehouse'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q04',
        prompt:
          'Why does hardcoding `WHERE updated_at >= CURRENT_DATE - INTERVAL \'1 day\'` break deterministic historical backfilling?',
        options: [
          'PostgreSQL does not support `INTERVAL` syntax',
          'Wall-clock `CURRENT_DATE` shifts every day, preventing the pipeline from replaying a specific past logical interval without editing production code',
          '`CURRENT_DATE` forces a full cross join',
          'It disables database indexes automatically',
        ],
        answer: 1,
        explanation:
          'Backfill-ready pipelines must accept explicit logical interval bounds (`--start-date` / `--end-date` or Airflow `data_interval_start`).',
        tags: ['pipeline-idempotency', 'backfills'],
      },
      {
        kind: 'fill',
        id: 'p9-exam-q05',
        prompt:
          'In the ___ pattern (popularized on Apache Iceberg branches), new data is written to an isolated staging branch, verified by automated quality gates, and atomically promoted to production only if every check passes.',
        answers: [['write-audit-publish', 'write audit publish', 'wap']],
        explanation:
          'Write-Audit-Publish (WAP) ensures downstream BI consumers never see corrupt or half-written data.',
        tags: ['pipeline-idempotency', 'data-quality'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q06',
        prompt:
          'In an IoT telemetry pipeline serving 1M vehicles, why should live overheat alerting use **event-time watermarks** while still archiving offline reconnect bursts to cold Iceberg storage?',
        options: [
          'To permanently delete all readings from vehicles that enter tunnels',
          'To bound stream state memory and prevent false "live" pages for 6-hour-old spikes, while preserving complete historical telemetry for predictive maintenance',
          'Because Iceberg cannot read timestamps',
          'Because MQTT brokers reject messages over 10 bytes',
        ],
        answer: 1,
        explanation:
          'Separating bounded-watermark live alerting from full cold-path archival prevents memory blowups and stale alert storms without losing historical maintenance data.',
        tags: ['system-design-iot', 'streaming-watermarks'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q07',
        prompt:
          'Why is log-based CDC (Debezium tailing PostgreSQL WAL) preferred over hourly timestamp polling (`SELECT * WHERE updated_at > ...`) for a core financial ledger warehouse?',
        options: [
          'WAL CDC captures every committed insert, update, and hard delete in exact transaction order with minimal OLTP query load',
          'Timestamp polling does not work with `DECIMAL` columns',
          'Debezium eliminates the need for primary keys',
          'PostgreSQL disables WAL during business hours',
        ],
        answer: 0,
        explanation:
          'Timestamp polling misses hard deletes and intermediate mutations between polls while imposing scan pressure on the OLTP database.',
        tags: ['system-design-cdc', 'financial-ledger'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q08',
        prompt:
          'In PostgreSQL, a department has salaries `[120k, 110k, 110k, 100k]`. What rank does `100k` receive from `RANK()` vs. `DENSE_RANK()`?',
        options: [
          '`RANK()` gives 3; `DENSE_RANK()` gives 4',
          '`RANK()` gives 4; `DENSE_RANK()` gives 3',
          'Both return 3',
          'Both return 4',
        ],
        answer: 1,
        explanation:
          '`RANK()` skips rank 3 after the two tied `110k` rows (assigning 4), whereas `DENSE_RANK()` leaves no gaps (assigning 3).',
        tags: ['sql-top-n', 'sql-window-functions'],
      },
      {
        kind: 'truefalse',
        id: 'p9-exam-q09',
        prompt:
          'In SQL Gaps & Islands streak detection (`activity_date - ROW_NUMBER()::int`), skipping `SELECT DISTINCT user_id, activity_date` first will break streak grouping whenever a user has multiple events on the same day.',
        answer: true,
        explanation:
          'True. Multiple rows on the same date advance `ROW_NUMBER()` without advancing the date, shattering the constant island-key invariant.',
        tags: ['sql-gaps-islands'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q10',
        prompt:
          'Which SQL pattern safely finds all customers who have NEVER placed a delivered order even if `orders.customer_id` were nullable?',
        options: [
          '`WHERE customer_id NOT IN (SELECT customer_id FROM orders WHERE status = \'delivered\')`',
          '`WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id AND o.status = \'delivered\')`',
          '`INNER JOIN orders o ON o.customer_id <> c.customer_id`',
          '`WHERE customer_id != ANY (SELECT customer_id FROM orders)`',
        ],
        answer: 1,
        explanation:
          '`NOT EXISTS` performs a NULL-safe anti-join, whereas `NOT IN` silently returns 0 rows if the subquery ever emits a single `NULL`.',
        tags: ['sql-anti-join'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q11',
        prompt:
          'Your analytics query joins `orders` directly to both `order_items` (4 rows) and `payments` (2 rows) for order #501 and sums `payments.amount`. By what factor is order #501\'s payment total inflated?',
        options: [
          '1x (exact)',
          '2x',
          '4x (multiplied by the 4 `order_items` rows via fan-out join)',
          '8x',
        ],
        answer: 2,
        explanation:
          'Each of the 2 payment rows is duplicated across all 4 `order_items` rows, inflating `SUM(payments.amount)` by 4x! Always pre-aggregate each child table to `order_id` in separate CTEs first.',
        tags: ['sql-fanout', 'scenario-duplicates'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q12',
        prompt:
          'You need to merge 16 pre-sorted 2 GB JSONL partition files into one globally sorted output stream on an 8 GB RAM laptop in Python. Which stdlib utility solves this in $O(N \\log K)$ time and $O(K)$ memory?',
        options: [
          '`sorted(open(p).readlines() for p in paths)`',
          '`heapq.merge(*lazy_file_generators, key=...)`',
          '`random.shuffle()`',
          '`json.dumps()`',
        ],
        answer: 1,
        explanation:
          '`heapq.merge` lazily pulls one record at a time per sorted generator, holding only 16 front elements in memory at any instant.',
        tags: ['python-heapq', 'python-generators'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q13',
        prompt:
          'Your cloud warehouse bill spiked 4x overnight. Which root cause and immediate diagnostic step match production best practice?',
        options: [
          'Delete historical S3 buckets immediately; suspect Parquet compression',
          'Inspect `QUERY_HISTORY` / `INFORMATION_SCHEMA.JOBS` by credits/bytes scanned to spot runaway un-partitioned scans, broken incremental models, or un-suspended warehouses; kill offending jobs and enforce credit resource monitors',
          'Turn off automated dbt tests permanently',
          'Blame the BI vendor without checking query telemetry',
        ],
        answer: 1,
        explanation:
          'Telemetry-first attribution locates the exact cost-driving query or missing `is_incremental()` guard within minutes, followed by credit caps and auto-suspend guardrails.',
        tags: ['scenario-cost-spike', 'finops'],
      },
      {
        kind: 'truefalse',
        id: 'p9-exam-q14',
        prompt:
          'In Apache Spark 4.0, Adaptive Query Execution (AQE) can dynamically switch a Sort-Merge Join into a Broadcast Hash Join mid-query if runtime filtering shrinks one join side below the broadcast threshold.',
        answer: true,
        explanation:
          'True. AQE re-evaluates physical join strategies between shuffle stages using real runtime statistics.',
        tags: ['systems-internals-spark', 'readiness-spark-tuning'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q15',
        prompt:
          'What is the biggest immediate red flag when a hiring manager opens a candidate\'s public Data Engineering portfolio repository?',
        options: [
          'A Mermaid architecture diagram in `README.md`',
          'A `.env` file with hardcoded cloud credentials committed to Git history alongside zero tests and a 2-line README',
          'Using DuckDB and LocalStack so reviewers can run the pipeline for $0 locally',
          'A live green GitHub Actions CI badge running `ruff` and `pytest`',
        ],
        answer: 1,
        explanation:
          'Committed secrets, zero tests, and empty documentation signal lack of production discipline immediately.',
        tags: ['portfolio-credibility', 'git-hygiene'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q16',
        prompt:
          'Which three conditions are ALL required for GitHub to render your custom Profile README on your main profile page?',
        options: [
          'Private repo + named `resume` + `index.html`',
          'Public repo + exact match to your GitHub username + non-empty root `README.md`',
          'Public repo + named `portfolio` + at least 10 stars',
          'GitHub Enterprise license + `profile.yml`',
        ],
        answer: 1,
        explanation:
          'GitHub renders a profile README only from a public `<username>/<username>` repository with a non-empty root `README.md`.',
        tags: ['github-profile'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q17',
        prompt:
          'Which resume bullet best satisfies the **Impact + Scale + Tech** standard?',
        options: [
          'Worked with Python, SQL, Airflow, and Spark on various team initiatives.',
          'Responsible for maintaining data tables and assisting analysts.',
          'Eliminated join skew in a 2 TB/day PySpark clickstream pipeline using key salting and AQE, cutting runtime by 89% (6.5h to 42m) and saving $4.2k/mo in EMR compute.',
          'Built a cool machine learning and big data dashboard.',
        ],
        answer: 2,
        explanation:
          'It leads with a crisp engineering verb, names scale (2 TB/day), specifies concrete technique/tech (PySpark, key salting, AQE), and quantifies latency and dollar impact.',
        tags: ['resume-craft'],
      },
      {
        kind: 'fill',
        id: 'p9-exam-q18',
        prompt:
          'When presenting a 2.5-minute STAR+L behavioral incident story, you should spend roughly 50% of your time on the ___ section detailing your personal technical diagnosis, trade-offs, and implementation.',
        answers: [['action', 'actions']],
        explanation:
          'The Action section carries the core technical hiring signal; keep Situation and Task brief and finish with quantified Result + systemic Lesson/Prevention.',
        tags: ['behavioral-star'],
      },
      {
        kind: 'mcq',
        id: 'p9-exam-q19',
        prompt:
          'Your job search tracker shows: 50 applications → 12 recruiter screens (24%) → 3 technical screen passes (25%) → 2 onsites → 1 offer (50%). Where should you focus 80% of your prep time next week?',
        options: [
          'Redesigning your resume layout and fonts',
          'Timed SQL & Python technical screen drills (Module 2) because technical screen conversion (25%) is the clearest bottleneck',
          'Creating 10 new beginner GitHub repos',
          'Negotiation scripts only',
        ],
        answer: 1,
        explanation:
          'A 24% recruiter screen rate proves your resume works well; a 25% tech screen pass rate pinpoints timed SQL/Python execution as the highest-leverage improvement area.',
        tags: ['job-search-strategy'],
      },
      {
        kind: 'truefalse',
        id: 'p9-exam-q20',
        prompt:
          'In Apache Iceberg, keeping the Bronze layer immutable and separating PII into an encrypted lookup table linked by surrogate key allows both deterministic backfills and clean GDPR erasure without rewriting multi-year fact tables.',
        answer: true,
        explanation:
          'True. Immutable Bronze preserves raw replayability, while surrogate-keyed PII isolation satisfies erasure SLAs cleanly without expensive historical fact rewrites.',
        tags: ['system-design-ecommerce', 'readiness-iceberg', 'data-governance'],
      },
    ],

    /* ================================================================ */
    /* PHASE 9 CAPSTONE EXAM EXERCISES (2 SQL + 2 Python)               */
    /* ================================================================ */
    exercises: [
      {
        id: 'p9-exam-sql-customer-ltv-cohort',
        title: 'Exam SQL 1: Quarterly Customer Repeat-Purchase & LTV Cohort',
        prompt: `Using the \`ecommerce\` dataset (\`customers\`, \`orders\`, \`order_items\`), build a signup-quarter cohort report evaluating repeat-buyer conversion and delivered lifetime value without fan-out inflation:

For every signup quarter (\`signup_quarter = DATE_TRUNC('quarter', c.signup_date)::date\`), compute:
- \`signup_quarter\`
- \`total_customers\` (\`INT\`, all customers who signed up in that quarter — include zero-order customers via \`LEFT JOIN\`)
- \`repeat_buyers\` (\`INT\`, distinct customers in that quarter who have **>= 2 distinct \`'delivered'\` orders**)
- \`repeat_rate_pct\` (\`COALESCE(ROUND((100.0 * repeat_buyers / NULLIF(total_customers, 0))::numeric, 2), 0.00)\`)
- \`delivered_gross_revenue\` (\`COALESCE(ROUND(SUM(...)::numeric, 2), 0.00)\` using \`oi.quantity * oi.unit_price\` across all \`'delivered'\` orders by customers in that cohort)

Order by \`signup_quarter ASC\`.`,
        datasets: ['ecommerce'],
        starter: `-- Quarterly customer repeat-purchase rate and delivered gross revenue (no fan-out!)
SELECT 1;
`,
        hints: [
          'First pre-aggregate delivered orders per customer in a CTE `cust_delivered`: join `orders o` (`WHERE o.status = \'delivered\'`) to `order_items oi`, group by `o.customer_id`, computing `COUNT(DISTINCT o.order_id) AS delivered_orders` and `SUM(oi.quantity * oi.unit_price) AS cust_revenue`.',
          'Now `LEFT JOIN customers c` to `cust_delivered cd ON cd.customer_id = c.customer_id` — because `cd` is 1 row per customer, there is ZERO fan-out!',
          'Group by `DATE_TRUNC(\'quarter\', c.signup_date)::date`, count `COUNT(*)::int AS total_customers`, `COUNT(*) FILTER (WHERE COALESCE(cd.delivered_orders, 0) >= 2)::int AS repeat_buyers`, and `COALESCE(ROUND(SUM(cd.cust_revenue)::numeric, 2), 0.00) AS delivered_gross_revenue`.',
        ],
        solution: `WITH cust_delivered AS (
  SELECT
    o.customer_id,
    COUNT(DISTINCT o.order_id)::int AS delivered_orders,
    SUM(oi.quantity * oi.unit_price) AS cust_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status = 'delivered'
  GROUP BY o.customer_id
),
cohorts AS (
  SELECT
    DATE_TRUNC('quarter', c.signup_date)::date AS signup_quarter,
    COUNT(*)::int AS total_customers,
    COUNT(*) FILTER (WHERE COALESCE(cd.delivered_orders, 0) >= 2)::int AS repeat_buyers,
    COALESCE(ROUND(SUM(cd.cust_revenue)::numeric, 2), 0.00) AS delivered_gross_revenue
  FROM customers c
  LEFT JOIN cust_delivered cd ON cd.customer_id = c.customer_id
  GROUP BY DATE_TRUNC('quarter', c.signup_date)::date
)
SELECT
  signup_quarter,
  total_customers,
  repeat_buyers,
  COALESCE(ROUND((100.0 * repeat_buyers / NULLIF(total_customers, 0))::numeric, 2), 0.00) AS repeat_rate_pct,
  delivered_gross_revenue
FROM cohorts
ORDER BY signup_quarter ASC;`,
        solutionExplanation:
          'Pre-aggregating delivered order counts and gross revenue to the `customer_id` grain first makes the final `LEFT JOIN` strictly 1-to-1 — simultaneously preventing survivorship bias (keeping zero-order signups) and preventing line-item fan-out.',
        difficulty: 'advanced',
        tags: ['sql-retention-cohorts', 'sql-fanout', 'sql-conditional-aggregation'],
        kind: 'sql',
        checks: [
          {
            type: 'resultMatches',
            name: 'Computes exact quarterly cohort size, repeat buyers, repeat %, and revenue',
            ordered: true,
            expected: `WITH cust_delivered AS (
  SELECT
    o.customer_id,
    COUNT(DISTINCT o.order_id)::int AS delivered_orders,
    SUM(oi.quantity * oi.unit_price) AS cust_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status = 'delivered'
  GROUP BY o.customer_id
),
cohorts AS (
  SELECT
    DATE_TRUNC('quarter', c.signup_date)::date AS signup_quarter,
    COUNT(*)::int AS total_customers,
    COUNT(*) FILTER (WHERE COALESCE(cd.delivered_orders, 0) >= 2)::int AS repeat_buyers,
    COALESCE(ROUND(SUM(cd.cust_revenue)::numeric, 2), 0.00) AS delivered_gross_revenue
  FROM customers c
  LEFT JOIN cust_delivered cd ON cd.customer_id = c.customer_id
  GROUP BY DATE_TRUNC('quarter', c.signup_date)::date
)
SELECT
  signup_quarter,
  total_customers,
  repeat_buyers,
  COALESCE(ROUND((100.0 * repeat_buyers / NULLIF(total_customers, 0))::numeric, 2), 0.00) AS repeat_rate_pct,
  delivered_gross_revenue
FROM cohorts
ORDER BY signup_quarter ASC;`,
          },
        ],
      },
      {
        id: 'p9-exam-sql-fraud-velocity',
        title: 'Exam SQL 2: High-Velocity & Anomalous Withdrawal Detection',
        prompt: `Using the \`banking\` dataset (\`transactions\`), analyze all rows with \`txn_type = 'withdrawal'\` to flag potentially anomalous withdrawals for the fraud monitoring team (note: banking transactions may store withdrawals as signed negative amounts, so measure withdrawal magnitude using \`ABS(amount)\`!):

For each withdrawal (ordered per \`account_id\` by \`txn_ts ASC, txn_id ASC\`):
- \`rapid_repeat\` (\`BOOLEAN\`): \`TRUE\` if the account had a previous withdrawal within **24 hours (86,400 seconds inclusive)** (\`prev_ts IS NOT NULL AND EXTRACT(EPOCH FROM (txn_ts - prev_ts)) <= 86400\`), else \`FALSE\`.
- \`high_amount\` (\`BOOLEAN\`): \`TRUE\` if \`ABS(amount) > 2.0 * acct_avg_withdrawal\` (where \`acct_avg_withdrawal = AVG(ABS(amount)) OVER (PARTITION BY account_id)\`), else \`FALSE\`.

Return the **top 25 flagged withdrawals** (where \`rapid_repeat OR high_amount\`) with columns:
\`txn_id, account_id, txn_ts, amount, rapid_repeat, high_amount\`
ordered by \`ABS(amount) DESC, txn_id ASC\`.`,
        datasets: ['banking'],
        starter: `-- Flag rapid-repeat (<= 24h) or > 2x account-average magnitude withdrawals
SELECT 1;
`,
        hints: [
          'Filter `WHERE txn_type = \'withdrawal\'` in CTE 1 (`withdrawals`), computing `LAG(txn_ts) OVER (PARTITION BY account_id ORDER BY txn_ts ASC, txn_id ASC) AS prev_ts` and `AVG(ABS(amount)) OVER (PARTITION BY account_id) AS acct_avg`.',
          'In CTE 2 (`flagged`), evaluate both booleans: `(prev_ts IS NOT NULL AND EXTRACT(EPOCH FROM (txn_ts - prev_ts)) <= 86400) AS rapid_repeat` and `(ABS(amount) > 2.0 * acct_avg) AS high_amount`.',
          'Select where `rapid_repeat OR high_amount`, order by `ABS(amount) DESC, txn_id ASC`, and `LIMIT 25`.',
        ],
        solution: `WITH withdrawals AS (
  SELECT
    txn_id,
    account_id,
    txn_ts,
    amount,
    LAG(txn_ts) OVER (PARTITION BY account_id ORDER BY txn_ts ASC, txn_id ASC) AS prev_ts,
    AVG(ABS(amount)) OVER (PARTITION BY account_id) AS acct_avg
  FROM transactions
  WHERE txn_type = 'withdrawal'
),
flagged AS (
  SELECT
    txn_id,
    account_id,
    txn_ts,
    amount,
    (prev_ts IS NOT NULL AND EXTRACT(EPOCH FROM (txn_ts - prev_ts)) <= 86400) AS rapid_repeat,
    (ABS(amount) > 2.0 * acct_avg) AS high_amount
  FROM withdrawals
)
SELECT
  txn_id,
  account_id,
  txn_ts,
  amount,
  rapid_repeat,
  high_amount
FROM flagged
WHERE rapid_repeat OR high_amount
ORDER BY ABS(amount) DESC, txn_id ASC
LIMIT 25;`,
        solutionExplanation:
          'Using `ABS(amount)` guarantees the outlier check works identically on signed ledgers (where withdrawals are negative) and unsigned ledgers, while combining `LAG()` velocity and partition `AVG()` flags both burst withdrawals and anomalous sizes in a single sorted pass.',
        difficulty: 'advanced',
        tags: ['sql-window-functions', 'sql-time-series', 'financial-ledger'],
        kind: 'sql',
        checks: [
          {
            type: 'resultMatches',
            name: 'Flags exact top 25 rapid-repeat and high-amount withdrawals',
            ordered: true,
            expected: `WITH withdrawals AS (
  SELECT
    txn_id,
    account_id,
    txn_ts,
    amount,
    LAG(txn_ts) OVER (PARTITION BY account_id ORDER BY txn_ts ASC, txn_id ASC) AS prev_ts,
    AVG(ABS(amount)) OVER (PARTITION BY account_id) AS acct_avg
  FROM transactions
  WHERE txn_type = 'withdrawal'
),
flagged AS (
  SELECT
    txn_id,
    account_id,
    txn_ts,
    amount,
    (prev_ts IS NOT NULL AND EXTRACT(EPOCH FROM (txn_ts - prev_ts)) <= 86400) AS rapid_repeat,
    (ABS(amount) > 2.0 * acct_avg) AS high_amount
  FROM withdrawals
)
SELECT
  txn_id,
  account_id,
  txn_ts,
  amount,
  rapid_repeat,
  high_amount
FROM flagged
WHERE rapid_repeat OR high_amount
ORDER BY ABS(amount) DESC, txn_id ASC
LIMIT 25;`,
          },
        ],
      },
      {
        id: 'p9-exam-py-capacity-and-sla',
        title: 'Exam Python 1: End-to-End Platform Capacity & SLO Gate',
        prompt: `Write \`assess_platform_health(events_per_sec, avg_bytes, peak_mult, current_partitions, mb_per_partition, run_durations, sla_minutes, target_slo_pct=99.0)\` combining system design capacity verification and SLO compliance:

- \`peak_mb_s = (events_per_sec * avg_bytes * peak_mult) / 1_000_000\`
- \`required_partitions\`: smallest power of 2 (min 1) \`>= math.ceil(peak_mb_s / mb_per_partition)\`
- \`partitions_ok\`: \`current_partitions >= required_partitions\`
- \`run_durations\`: list of floats (minutes) for recent successful runs; a run meets SLA if \`d <= sla_minutes\`.
- \`sli_pct\`: \`round(100.0 * met / len(run_durations), 2)\` (or \`100.0\` if empty)
- \`slo_ok\`: \`sli_pct >= target_slo_pct\`
- \`ready_for_launch\`: \`partitions_ok and slo_ok\`

Return \`{"peak_mb_per_sec": round(peak_mb_s, 4), "required_partitions": required_partitions, "partitions_ok": partitions_ok, "sli_pct": sli_pct, "slo_ok": slo_ok, "ready_for_launch": ready_for_launch}\`.`,
        starter: `import math

def assess_platform_health(
    events_per_sec: float,
    avg_bytes: int,
    peak_mult: float,
    current_partitions: int,
    mb_per_partition: float,
    run_durations: list[float],
    sla_minutes: float,
    target_slo_pct: float = 99.0,
) -> dict:
    # TODO: evaluate peak partition readiness and SLO compliance gate
    return {}
`,
        hints: [
          'Compute `peak_mb_s = (events_per_sec * avg_bytes * peak_mult) / 1_000_000` and find the smallest power of 2 `>= max(1, math.ceil(peak_mb_s / mb_per_partition))`.',
          'Compute `sli_pct = round(100.0 * sum(1 for d in run_durations if d <= sla_minutes) / len(run_durations), 2)` when `run_durations` is non-empty, else `100.0`.',
          'Combine `ready_for_launch = partitions_ok and slo_ok`.',
        ],
        solution: `import math

def assess_platform_health(
    events_per_sec: float,
    avg_bytes: int,
    peak_mult: float,
    current_partitions: int,
    mb_per_partition: float,
    run_durations: list[float],
    sla_minutes: float,
    target_slo_pct: float = 99.0,
) -> dict:
    peak_mb_s = (events_per_sec * avg_bytes * peak_mult) / 1_000_000
    min_p = max(1, math.ceil(peak_mb_s / mb_per_partition))
    req_p = 1
    while req_p < min_p:
        req_p *= 2
    partitions_ok = current_partitions >= req_p

    if run_durations:
        met = sum(1 for d in run_durations if d <= sla_minutes)
        sli_pct = round(100.0 * met / len(run_durations), 2)
    else:
        sli_pct = 100.0
    slo_ok = sli_pct >= target_slo_pct

    return {
        "peak_mb_per_sec": round(peak_mb_s, 4),
        "required_partitions": req_p,
        "partitions_ok": partitions_ok,
        "sli_pct": sli_pct,
        "slo_ok": slo_ok,
        "ready_for_launch": partitions_ok and slo_ok,
    }
`,
        solutionExplanation:
          'Automated launch-readiness gates combine peak-load capacity assertions with measured SLO compliance so platforms never ship into peak traffic under-provisioned or burning error budget.',
        difficulty: 'intermediate',
        tags: ['system-design-capacity', 'system-design-slo'],
        kind: 'python',
        tests: [
          {
            name: 'Passes launch gate when both partitions and SLO pass',
            code: `res = assess_platform_health(40_000, 500, 3.0, 16, 5.0, [10, 12, 14, 15, 11] * 20, 15.0, 99.0)
assert res["peak_mb_per_sec"] == 60.0
assert res["required_partitions"] == 16
assert res["partitions_ok"] is True
assert res["sli_pct"] == 100.0
assert res["slo_ok"] is True
assert res["ready_for_launch"] is True`,
          },
          {
            name: 'Blocks launch when partitions are under-provisioned or SLO fails',
            code: `res = assess_platform_health(100_000, 500, 3.0, 16, 5.0, [10] * 95 + [25] * 5, 15.0, 98.0)
assert res["required_partitions"] == 32
assert res["partitions_ok"] is False
assert res["sli_pct"] == 95.0
assert res["slo_ok"] is False
assert res["ready_for_launch"] is False`,
          },
        ],
      },
      {
        id: 'p9-exam-py-idempotent-cdc-apply',
        title: 'Exam Python 2: Idempotent Out-of-Order CDC Stream Reconstructor',
        prompt: `A virtual file \`data/cdc_stream.jsonl\` contains Change Data Capture (CDC) events from ShopStream's OLTP orders database arriving **out of order** with **duplicate deliveries**:
\`{"seq": int, "op": "INSERT" | "UPDATE" | "DELETE", "order_id": str, "status": str | null, "amount": float | null}\`

Each \`order_id\` has monotonically increasing \`seq\` numbers from the source WAL.

Write \`apply_cdc_stream(filepath)\` that reconstructs the **exact live table state** idempotently:
1. For each \`order_id\`, track the highest \`seq\` seen so far.
2. **Ignore** any event whose \`seq <= highest_seq[order_id]\` (handles both duplicate deliveries and stale out-of-order events!).
3. When an event has \`seq > highest_seq[order_id]\`:
   - Update \`highest_seq[order_id] = seq\`.
   - If \`op == "DELETE"\`, mark the row deleted (remove from live state, while keeping \`highest_seq[order_id]\` so an older delayed \`UPDATE\` cannot resurrect a deleted row!).
   - Otherwise (\`"INSERT"\` or \`"UPDATE"\`), store \`{"status": ev["status"], "amount": round(float(ev["amount"]), 2)}\`.
4. Return a dict mapping live (non-deleted) \`order_id -> {"status": ..., "amount": ...}\` sorted by \`order_id\`.`,
        files: {
          'data/cdc_stream.jsonl': `{"seq": 2, "op": "UPDATE", "order_id": "O1", "status": "shipped", "amount": 120.0}
{"seq": 1, "op": "INSERT", "order_id": "O1", "status": "placed", "amount": 120.0}
{"seq": 2, "op": "UPDATE", "order_id": "O1", "status": "shipped", "amount": 120.0}
{"seq": 1, "op": "INSERT", "order_id": "O2", "status": "placed", "amount": 55.5}
{"seq": 3, "op": "DELETE", "order_id": "O2", "status": null, "amount": null}
{"seq": 2, "op": "UPDATE", "order_id": "O2", "status": "shipped", "amount": 55.5}
{"seq": 1, "op": "INSERT", "order_id": "O3", "status": "placed", "amount": 80.0}
{"seq": 4, "op": "UPDATE", "order_id": "O3", "status": "delivered", "amount": 80.0}
{"seq": 5, "op": "INSERT", "order_id": "O2", "status": "reopened", "amount": 55.5}
`,
        },
        starter: `import json

def apply_cdc_stream(filepath: str) -> dict[str, dict]:
    # TODO: apply out-of-order/duplicate CDC events using per-key high-watermark seq tracking
    return {}
`,
        hints: [
          'Keep two dicts: `highest_seq: dict[str, int] = {}` and `live_rows: dict[str, dict] = {}`.',
          'If `ev["seq"] <= highest_seq.get(oid, -1)`, `continue` immediately — never overwrite a newer state or delete with an older event!',
          'When `op == "DELETE"`, execute `live_rows.pop(oid, None)` while still storing `highest_seq[oid] = seq` so an older `seq=2 UPDATE` cannot resurrect it, whereas a newer `seq=5 INSERT` CAN validly re-create it!',
        ],
        solution: `import json

def apply_cdc_stream(filepath: str) -> dict[str, dict]:
    highest_seq: dict[str, int] = {}
    live_rows: dict[str, dict] = {}

    with open(filepath, "r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            ev = json.loads(line)
            oid = ev["order_id"]
            seq = int(ev["seq"])

            if seq <= highest_seq.get(oid, -1):
                continue

            highest_seq[oid] = seq
            if ev["op"] == "DELETE":
                live_rows.pop(oid, None)
            else:
                live_rows[oid] = {
                    "status": ev["status"],
                    "amount": round(float(ev["amount"]), 2),
                }

    return dict(sorted(live_rows.items()))
`,
        solutionExplanation:
          'Separating `highest_seq` (version tombstone map) from `live_rows` solves the classic CDC out-of-order delete resurrection bug: `O2` ignores stale `seq=2 UPDATE` after `seq=3 DELETE`, yet properly accepts a later `seq=5 INSERT`. Replaying the file in any permutation produces the exact same final state!',
        difficulty: 'advanced',
        tags: ['system-design-cdc', 'pipeline-idempotency', 'python-dicts'],
        kind: 'python',
        tests: [
          {
            name: 'Reconstructs exact final table state despite out-of-order and duplicate CDC events',
            code: `state = apply_cdc_stream("data/cdc_stream.jsonl")
assert state == {
    "O1": {"status": "shipped", "amount": 120.0},
    "O2": {"status": "reopened", "amount": 55.5},
    "O3": {"status": "delivered", "amount": 80.0},
}, f"Got {state}"`,
          },
          {
            name: 'Stale UPDATE cannot resurrect a deleted row when no later INSERT arrives',
            code: `with open("data/cdc_del.jsonl", "w", encoding="utf-8") as f:
    f.write('{"seq": 3, "op": "DELETE", "order_id": "X1", "status": null, "amount": null}\\n')
    f.write('{"seq": 2, "op": "UPDATE", "order_id": "X1", "status": "zombie", "amount": 10.0}\\n')
    f.write('{"seq": 1, "op": "INSERT", "order_id": "X2", "status": "ok", "amount": 5.0}\\n')
state = apply_cdc_stream("data/cdc_del.jsonl")
assert state == {"X2": {"status": "ok", "amount": 5.0}}, f"Deleted X1 was resurrected! Got {state}"`,
          },
        ],
      },
    ],
  },
};

export default phase;
