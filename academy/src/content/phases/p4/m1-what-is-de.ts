import type { Module } from '../../types';
import { md } from './md';
import lifecycle from './m1-l1-lifecycle';
import roles from './m1-l2-roles-data-lifecycle';

/** Shared grading helper: returns true when a statement is rejected by a constraint. */
export const rejectsHelper = md`
CREATE FUNCTION p4_rejects(stmt text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'statement was accepted';
EXCEPTION
  WHEN check_violation OR not_null_violation OR unique_violation OR foreign_key_violation THEN
    RETURN true;
  WHEN raise_exception THEN
    RETURN false;
END $$;
`;

const module1: Module = {
  id: 'p4-m1-what-is-data-engineering',
  title: 'What data engineering is',
  summary:
    'The job, the five-stage data engineering lifecycle and its undercurrents, the roles around a data engineer, and how data is managed from creation to deletion.',
  objectives: [
    'Explain what problem data engineering solves and what a data engineer is (and is not) responsible for',
    'Use the lifecycle (generation, storage, ingestion, transformation, serving) and its undercurrents to reason about any pipeline',
    'Describe the neighbouring roles and what each needs from a data engineer',
    'Apply the data lifecycle and a retention policy to real datasets',
  ],
  lessons: [lifecycle, roles],
  quiz: [
    {
      kind: 'mcq',
      id: 'p4-m1q-definition',
      prompt: 'Which statement best describes the core purpose of data engineering?',
      options: [
        'Building machine-learning models that predict business outcomes',
        'Designing, building and operating systems that turn raw data from sources into reliable, usable information for downstream consumers',
        'Creating dashboards and reports for executives',
        'Administering the production database of the main application',
      ],
      answer: 1,
      explanation:
        'Data engineering builds and runs the systems that move and refine data for others. Modeling (data science/ML), dashboards (analysts) and production database administration (backend/DBA) are neighbouring jobs that depend on it.',
      tags: ['de-role'],
    },
    {
      kind: 'mcq',
      id: 'p4-m1q-stage-transform',
      prompt: 'Converting amounts from cents to dollars, removing cancelled orders and joining orders to customers happens in which lifecycle stage?',
      options: ['Generation', 'Ingestion', 'Transformation', 'Serving'],
      answer: 2,
      explanation:
        'Cleaning, applying business rules and joining are **transformation**. Ingestion only moves data; serving exposes the result to consumers.',
      tags: ['de-lifecycle'],
    },
    {
      kind: 'mcq',
      id: 'p4-m1q-reverse-etl',
      prompt: 'PineCart pushes a "likely to churn" flag computed in the warehouse back into the CRM so the sales team sees it. This is an example of:',
      options: ['Generation', 'Reverse ETL, a form of serving', 'Ingestion', 'Archiving'],
      answer: 1,
      explanation:
        '**Reverse ETL** sends modeled data from the analytical store back into operational tools. It is a serving pattern: the data is being delivered to a consumer.',
      tags: ['de-lifecycle', 'serving'],
    },
    {
      kind: 'mcq',
      id: 'p4-m1q-undercurrent-security',
      prompt: 'Giving the ingestion job a database user that can only `SELECT` from the three tables it needs is an application of which undercurrent?',
      options: ['Orchestration', 'Security (least privilege)', 'Data architecture', 'DataOps'],
      answer: 1,
      explanation:
        'Granting the minimum access needed is the **principle of least privilege**, part of the security undercurrent.',
      tags: ['de-undercurrents', 'security'],
    },
    {
      kind: 'truefalse',
      id: 'p4-m1q-storage-everywhere',
      prompt: 'Storage is only relevant at the end of a pipeline, when the final tables are written.',
      answer: false,
      explanation:
        'Storage underpins every stage: raw data is stored when it lands, intermediate results between transformations, and final tables for serving.',
      tags: ['de-lifecycle'],
    },
    {
      kind: 'truefalse',
      id: 'p4-m1q-keep-raw',
      prompt: 'Keeping an untouched raw copy of ingested data lets you re-run transformations after fixing a bug, without re-reading the source system.',
      answer: true,
      explanation:
        'A raw (or "bronze") layer makes pipelines reproducible and lets you fix logic retroactively — and protects the source from repeated heavy reads.',
      tags: ['de-lifecycle', 'ingestion'],
    },
    {
      kind: 'mcq',
      id: 'p4-m1q-ml-engineer',
      prompt: 'Who is primarily responsible for running a trained model reliably in production, including its feature pipelines and monitoring?',
      options: ['Data analyst', 'ML engineer', 'Data steward', 'Analytics engineer'],
      answer: 1,
      explanation:
        'The **ML engineer** productionises models. Data scientists usually prototype; analysts answer business questions; stewards own a dataset\'s meaning and access.',
      tags: ['de-roles'],
    },
    {
      kind: 'fill',
      id: 'p4-m1q-orchestration-fill',
      prompt: 'Making sure the revenue model runs only after both the orders and the payments loads have succeeded is the job of ___.',
      answers: [['orchestration', 'an orchestrator', 'orchestrator']],
      explanation:
        '**Orchestration** coordinates jobs: order, dependencies, schedules and retries (tools: Airflow, Dagster, Prefect).',
      tags: ['de-undercurrents', 'orchestration'],
    },
    {
      kind: 'mcq',
      id: 'p4-m1q-data-lifecycle-order',
      prompt: 'Which sequence lists the data lifecycle phases in order?',
      options: [
        'Generate → ingest → transform → serve',
        'Create → store → use → share → archive → destroy',
        'Bronze → silver → gold',
        'Extract → transform → load',
      ],
      answer: 1,
      explanation:
        'The **data lifecycle** follows a piece of data from creation to destruction. The first option is the data *engineering* lifecycle (what systems do); bronze/silver/gold is a storage layering pattern; ETL is a pipeline pattern.',
      tags: ['data-lifecycle'],
    },
    {
      kind: 'truefalse',
      id: 'p4-m1q-gdpr-storage-limitation',
      prompt: 'Under GDPR\'s storage-limitation principle, personal data should not be kept longer than necessary for the purpose it was collected for.',
      answer: true,
      explanation:
        'Storage limitation is one of GDPR\'s core principles (Article 5). It is why retention policies and deletion pipelines are part of a data engineer\'s work.',
      tags: ['retention', 'data-governance'],
    },
    {
      kind: 'mcq',
      id: 'p4-m1q-classification',
      prompt: 'A dataset of support chat transcripts contains customers\' names and free-text messages. Which classification is most appropriate in a public / internal / confidential / restricted scheme?',
      options: ['Public', 'Internal', 'Confidential or restricted', 'No classification needed for text data'],
      answer: 2,
      explanation:
        'Personal data and free text (which can contain anything a customer typed) must be at least **confidential**, often **restricted**, which limits who can access it and how it is protected.',
      tags: ['data-governance', 'security'],
    },
    {
      kind: 'mcq',
      id: 'p4-m1q-integer-division',
      prompt: 'In PostgreSQL, what does `SELECT 4599 / 100;` return?',
      options: ['45.99', '45', '46', 'An error'],
      answer: 1,
      explanation:
        'Both operands are integers, so PostgreSQL performs **integer division** and truncates to `45`. Write `4599 / 100.0` or cast to `numeric` to get `45.99`.',
      tags: ['data-types', 'sql-basics'],
    },
  ],
  assignment: {
    title: 'Start PineCart\'s data catalog',
    md: md`
Before PineCart builds more pipelines, the data team wants a minimal **data catalog**: one row per dataset recording its owner, sensitivity, lifecycle stage and retention. A catalog table with constraints is a surprisingly effective first step — the database itself refuses incomplete or invalid entries.

**Written part (in your notes):** for each dataset you register, write one sentence explaining *why* you chose its classification and retention period, and name the role (from this module) that should own it.

**Graded part:** create the table and register at least five datasets in the exercise below.
`,
    exercise: {
      kind: 'sql',
      id: 'p4-ex-data-catalog',
      title: 'A data catalog table that enforces its own rules',
      difficulty: 'beginner',
      tags: ['data-governance', 'data-lifecycle', 'sql-constraints', 'sql-ddl'],
      datasets: [],
      setup: rejectsHelper,
      prompt: md`
Create a table \`data_catalog\` with these columns and rules:

| column | type | rule |
|---|---|---|
| \`dataset\` | text | primary key |
| \`owner\` | text | required |
| \`classification\` | text | required; one of \`public\`, \`internal\`, \`confidential\`, \`restricted\` |
| \`lifecycle_stage\` | text | required; one of \`generation\`, \`ingestion\`, \`storage\`, \`transformation\`, \`serving\` |
| \`contains_pii\` | boolean | required, default \`false\` |
| \`retention_days\` | int | optional (NULL = keep forever), but if present it must be greater than 0 |

Plus one **table-level** rule: a dataset that contains PII must be classified \`confidential\` or \`restricted\`.

Then insert **at least five** PineCart datasets covering **at least four different lifecycle stages** (for example \`src_orders\`, \`raw_orders\`, \`stg_orders\`, \`daily_revenue\`, \`support_chats\`). Finish with \`SELECT * FROM data_catalog ORDER BY dataset;\`.

The grader will try to insert invalid rows and expects your constraints to reject them.
`,
      starter: md`
CREATE TABLE data_catalog (
  dataset text PRIMARY KEY
  -- add the other columns and their constraints here
);

-- INSERT INTO data_catalog (...) VALUES (...);

SELECT * FROM data_catalog ORDER BY dataset;
`,
      hints: [
        'Column-level rules: `owner text NOT NULL`, `classification text NOT NULL CHECK (classification IN (...))`, `retention_days int CHECK (retention_days > 0)` (a CHECK passes when the value is NULL).',
        'Default values go before or after the constraint: `contains_pii boolean NOT NULL DEFAULT false`.',
        "A table-level rule is written after the columns: `CHECK (NOT contains_pii OR classification IN ('confidential', 'restricted'))`.",
        "Insert several rows in one statement: `INSERT INTO data_catalog VALUES ('src_orders', 'backend-team', 'confidential', 'generation', true, 2555), (...), ...;`",
      ],
      solution: md`
CREATE TABLE data_catalog (
  dataset         text PRIMARY KEY,
  owner           text NOT NULL,
  classification  text NOT NULL
                  CHECK (classification IN ('public', 'internal', 'confidential', 'restricted')),
  lifecycle_stage text NOT NULL
                  CHECK (lifecycle_stage IN ('generation', 'ingestion', 'storage', 'transformation', 'serving')),
  contains_pii    boolean NOT NULL DEFAULT false,
  retention_days  int CHECK (retention_days > 0),
  CHECK (NOT contains_pii OR classification IN ('confidential', 'restricted'))
);

INSERT INTO data_catalog (dataset, owner, classification, lifecycle_stage, contains_pii, retention_days) VALUES
  ('src_orders',    'backend-team',   'confidential', 'generation',     true,  2555),
  ('raw_orders',    'data-platform',  'confidential', 'ingestion',      true,  2555),
  ('stg_orders',    'analytics-eng',  'confidential', 'transformation', true,  2555),
  ('daily_revenue', 'analytics-eng',  'internal',     'serving',        false, NULL),
  ('support_chats', 'support-ops',    'restricted',   'storage',        true,  365),
  ('dim_date',      'analytics-eng',  'public',       'serving',        false, NULL);

SELECT * FROM data_catalog ORDER BY dataset;
`,
      solutionExplanation: md`
Constraints turn a catalog from a wiki page nobody updates into a source of truth that **cannot** hold invalid entries:

- \`CHECK (classification IN (...))\` and \`CHECK (lifecycle_stage IN (...))\` restrict values to a controlled vocabulary — no "Confidential " with a trailing space, no "secret".
- \`retention_days int CHECK (retention_days > 0)\` allows \`NULL\` (keep forever) because a CHECK constraint only fails when the expression is **false**; for NULL it is *unknown*, which passes.
- The table-level \`CHECK (NOT contains_pii OR classification IN ('confidential','restricted'))\` encodes a governance rule across two columns: "if PII then sensitive". \`NOT a OR b\` is the standard way to write "a implies b".

In real platforms this information lives in a catalog tool (DataHub, OpenMetadata, Glue, Purview), but the same idea applies: controlled vocabularies, required owners and rules checked automatically.
`,
      checks: [
        {
          type: 'assert',
          name: 'At least 5 datasets covering at least 4 lifecycle stages',
          query: 'SELECT count(*) >= 5 AND count(DISTINCT lifecycle_stage) >= 4 FROM data_catalog',
        },
        {
          type: 'assert',
          name: 'An unknown classification is rejected',
          query: "SELECT p4_rejects($q$INSERT INTO data_catalog (dataset, owner, classification, lifecycle_stage, contains_pii) VALUES ('zz_bad_class', 'x', 'secret', 'serving', false)$q$)",
        },
        {
          type: 'assert',
          name: 'An unknown lifecycle stage is rejected',
          query: "SELECT p4_rejects($q$INSERT INTO data_catalog (dataset, owner, classification, lifecycle_stage, contains_pii) VALUES ('zz_bad_stage', 'x', 'internal', 'dashboard', false)$q$)",
        },
        {
          type: 'assert',
          name: 'A missing owner is rejected',
          query: "SELECT p4_rejects($q$INSERT INTO data_catalog (dataset, owner, classification, lifecycle_stage, contains_pii) VALUES ('zz_no_owner', NULL, 'internal', 'serving', false)$q$)",
        },
        {
          type: 'assert',
          name: 'A zero or negative retention is rejected',
          query: "SELECT p4_rejects($q$INSERT INTO data_catalog (dataset, owner, classification, lifecycle_stage, contains_pii, retention_days) VALUES ('zz_bad_ret', 'x', 'internal', 'serving', false, 0)$q$)",
        },
        {
          type: 'assert',
          name: 'PII classified as public or internal is rejected',
          query: "SELECT p4_rejects($q$INSERT INTO data_catalog (dataset, owner, classification, lifecycle_stage, contains_pii) VALUES ('zz_pii_public', 'x', 'internal', 'serving', true)$q$)",
        },
        {
          type: 'assert',
          name: 'A valid row with NULL retention and default contains_pii is accepted',
          query: "SELECT NOT p4_rejects($q$INSERT INTO data_catalog (dataset, owner, classification, lifecycle_stage) VALUES ('zz_ok', 'x', 'public', 'serving')$q$)",
        },
      ],
    },
  },
};

export default module1;
