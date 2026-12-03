import type { Module } from '../../types';
import { m3L4CatalogSharing } from './m3-l4-catalog-sharing';

export const m3GovernanceSecurityMetadata: Module = {
  id: 'p8-m3-governance-security-metadata',
  title: 'Governance, Security & Metadata Engineering',
  summary:
    'Operationalize governance as code: metadata catalogs and OpenLineage/Marquez lineage graphs, RBAC/ABAC with PostgreSQL Row-Level Security and dynamic PII masking, KMS envelope encryption, and GDPR lakehouse erasure.',
  objectives: [
    'Design a pragmatic data governance framework covering ownership, PII classification tiers, active metadata catalogs, and automated OpenLineage/Marquez column-level lineage.',
    'Implement RBAC and ABAC policies, enforce real PostgreSQL Row-Level Security (RLS) and dynamic column masking without duplicating tables, and understand PGlite vs. multi-user production behavior.',
    'Architect end-to-end encryption using TLS 1.3 in transit and KMS envelope encryption (DEK/KEK + S3 Bucket Keys) at rest.',
    'Engineer legally compliant GDPR Article 17 erasure pipelines in immutable lakehouses via compaction + snapshot expiration or crypto-shredding, backed by immutable audit logs.',
  ],
  lessons: [
    {
      id: 'p8-m3-l1-governance-metadata-lineage',
      title: 'Data Governance Frameworks, Metadata Catalogs & OpenLineage / Marquez',
      summary:
        'Turn governance from bureaucracy into automated engineering controls using PII classification tiers, active metadata catalogs, and column-level OpenLineage graphs.',
      minutes: 45,
      tier: 'container',
      objectives: [
        'Distinguish passive governance spreadsheets from automated "governance as code" across ownership, classification, quality, access, and retention.',
        'Classify fields into Public, Internal, Confidential, and Restricted (PII/PCI) tiers and explain active vs. passive metadata catalogs.',
        'Trace OpenLineage’s Job/Run/Dataset/Facet model and use Marquez to perform upstream root-cause triage and downstream blast-radius impact analysis.',
        'Run a lightweight OpenLineage workflow locally on macOS or Linux without exhausting an 8 GB laptop.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Governance Fails When It’s a Committee — And Succeeds as Code

When **Northstar Commerce** had 5 engineers and 12 tables, everybody knew that \`orders.email\` was PII and that the Finance dashboard depended on \`fct_daily_revenue\`. Three years later, Northstar has 900 tables across Kafka, Iceberg, dbt, and Postgres:
- A backend engineer drops an "unused" column \`discount_code\` in PostgreSQL; 14 downstream dbt models and the CEO’s Monday board report silently break.
- An analyst exports a raw customer table containing unhashed emails and home addresses to a public BI workspace because nothing classified the table as \`RESTRICTED_PII\`.
- A compliance auditor asks: *"Show me every table and dashboard that contains European customer emails, who accessed them in Q3, and prove customer #4821 was erased."* The team spends three frantic weeks grepping Git repositories.

Traditional data governance tried to fix this with quarterly spreadsheets and PDF policies — which went stale the day they were published. **Modern Data Governance as Code** embeds classification tags, ownership metadata, access policies, and runtime lineage directly into your CI/CD pipelines, dbt YAML, Iceberg/Polaris catalogs, and Spark/Airflow runtimes.

**When NOT to over-build governance tooling:** A 3-person seed startup with 15 tables does not need a 12-container DataHub + Apache Ranger + OpenMetadata cluster. Start with lightweight **version-controlled metadata** (dbt schema YAML with \`owner\` and \`meta: {pii: true}\` tags, strict RBAC roles, and automated lineage via OpenLineage file/API events) and scale up to a dedicated catalog as team and regulatory complexity grows.

---

## Core Pillars: Classification, Ownership & Active Metadata

### 1. Clear Accountability: Data Owner vs. Data Steward vs. Platform Engineer

Governance fails when "everyone owns data" (meaning nobody fixes broken tables):
- **Data Owner (Business/Domain Lead):** Accountable for who may access a domain’s datasets, approving PII access requests, and setting retention/SLA policies (e.g., Head of Checkout Data).
- **Data Steward (Analytics / Data Engineer):** Implements schemas, dbt tests, classification tags, and quality SLAs in Git.
- **Platform Engineer:** Operates the shared catalog, KMS keys, RBAC/ABAC policy engine, and OpenLineage collectors so governance checks run automatically on every PR.

### 2. Data Classification Tiers

Every dataset and sensitive column should carry an explicit classification tag enforced at the catalog layer:

| Tier | Examples at Northstar Commerce | Default Controls |
|---|---|---|
| **Public** | Product catalog names, store locations, published pricing | Open read access within company |
| **Internal** | Aggregate daily order counts, warehouse inventory levels | Authenticated employees (RBAC) |
| **Confidential** | Supplier margins, unreleased pricing strategy, employee salaries | Need-to-know RBAC/ABAC + audit logging |
| **Restricted (PII / PCI / PHI)** | Customer email, phone, street address, IP address, tax ID, payment tokens | Masked by default, KMS encrypted, RLS/ABAC scoped, GDPR erasure tracked |

### 3. Three Dimensions of Metadata & Active Catalogs

Modern data catalogs (**DataHub**, **OpenMetadata**, **Databricks Unity Catalog**, **AWS Glue Data Catalog**) manage three layers of metadata:
- **Technical metadata:** Schemas, column types, partitions, Iceberg format versions, table locations.
- **Operational metadata:** Run durations, freshness timestamps, row counts, data quality test outcomes, query frequency.
- **Business metadata:** Owners/stewards, glossary definitions ("What is Net Revenue?"), PII tags, SLA tiers.

**Passive vs. Active Metadata:** A *passive* catalog only displays docs when a human searches for them. An *active* metadata platform triggers automated actions: e.g., when a column is tagged \`classification=RESTRICTED_PII\`, ABAC policies automatically attach a dynamic masking function, alert the steward if an untagged downstream table selects it, and register it in the nightly GDPR erasure DAG!

### Worked Example: Governance-as-Code YAML + CI Policy Gate

Instead of a Confluence wiki, Northstar stores ownership and PII tags right alongside SQL in \`models/silver/schema.yml\`:

\`\`\`yaml
models:
  - name: silver_customers_clean
    meta:
      owner: "@northstar/checkout-data"
      tier: "tier-1"
      sla_freshness_min: 60
      gdpr_erasure_enabled: true
    columns:
      - name: customer_id
        tests: [not_null, unique]
      - name: contact_email
        meta:
          classification: RESTRICTED_PII
          masking_policy: mask_email_domain_only
\`\`\`

In GitHub Actions CI, a 25-line Python check reads \`dbt compile\` + catalog tags and **blocks the PR** if any Gold/BI model lacks an \`owner\`, or if a column derived from \`RESTRICTED_PII\` is promoted to a public BI schema without a \`masking_policy\`!`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Right-Size Governance to Your Team Stage',
          md: 'Match governance overhead to company stage: **1–10 engineers** → Git-tracked dbt `schema.yml` owner/PII tags + CI lint check + OpenLineage file logs; **10–50 engineers** → centralized catalog (Polaris / Unity / DataHub) + automated column lineage + RBAC/ABAC; **50+ engineers or regulated fintech/health** → full active metadata workflows, WORM audit trails, and automated GDPR erasure SLAs.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p8-m3-l1-q2',
              prompt:
                'Active metadata differs from passive metadata by automatically triggering governance actions (such as attaching masking policies or blocking downstream promotions) when classification tags or quality assertions change.',
              answer: true,
              explanation:
                'True. Passive catalogs only serve human documentation lookups; active metadata closes the loop by driving automated access policies, alerts, and pipeline gates.',
              tags: ['data-governance', 'metadata'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Automated End-to-End Lineage with OpenLineage & Marquez

**OpenLineage** (a Linux Foundation AI & Data project) is the vendor-neutral open standard for emitting runtime lineage events across Airflow, Spark, dbt, Flink, and Trino. **Marquez** is the open-source reference server and UI that ingests OpenLineage events and builds an interactive lineage graph.

\`\`\`mermaid
flowchart LR
    Airflow["Airflow 3 / dbt / Spark 4"] -->|"HTTP POST /api/v1/lineage (START, COMPLETE, FAIL)"| Marquez["Marquez Lineage Backend"]
    Marquez --> Graph["Dataset & Column-Level Lineage Graph"]
    Graph --> RCA["Upstream Root-Cause Triage (Why is BI broken?)"]
    Graph --> Impact["Downstream Blast-Radius Analysis (Who breaks if I drop/mask col X?)"]
\`\`\`

### The OpenLineage Event Model (Worked JSON Payload)

Every job execution emits structured JSON events with lifecycle states (\`START\`, \`RUNNING\`, \`COMPLETE\`, \`FAIL\`, \`ABORT\`). Notice how a single \`COMPLETE\` event captures \`job\`, \`run\`, \`inputs\`, \`outputs\`, and \`columnLineage\`:

\`\`\`json
{
  "eventType": "COMPLETE",
  "eventTime": "2026-12-02T02:18:45.120Z",
  "run": { "runId": "d47a91c0-8b2f-4e1a-9f5c-01b77c201999" },
  "job": { "namespace": "northstar_spark", "name": "silver_customers_job" },
  "inputs": [{ "namespace": "s3://northstar-lake", "name": "bronze.customers" }],
  "outputs": [{
    "namespace": "s3://northstar-lake",
    "name": "silver.customers_clean",
    "facets": {
      "columnLineage": {
        "fields": {
          "contact_email": {
            "inputFields": [{
              "namespace": "s3://northstar-lake",
              "name": "bronze.customers",
              "field": "email_raw"
            }]
          }
        }
      }
    }
  }]
}
\`\`\`

Other standard facets include \`schema\` (exact column names/types observed at runtime), \`sql\` (the exact compiled query text), and \`dataQualityAssertions\` (pass/fail outcomes of Soda/dbt/Great Expectations checks on that exact run).

#### Why Automated Facets Beat Manual Lineage Documentation

Nobody writes OpenLineage JSON by hand! You simply configure the integration once:
- **Airflow 3:** Install \`apache-airflow-providers-openlineage\` and set \`AIRFLOW__OPENLINEAGE__TRANSPORT\`; Airflow automatically emits \`START\`/\`COMPLETE\`/\`FAIL\` events for every DAG task and extracts SQL column lineage via \`sqlparser\`.
- **Spark 4:** Pass \`--packages io.openlineage:openlineage-spark_2.13:...\` and \`--conf spark.extraListeners=io.openlineage.spark.agent.OpenLineageSparkListener\`; Spark’s listener inspects Catalyst’s logical plan at runtime to emit exact \`columnLineage\` edges even for complex DataFrame joins and renames!
- **dbt:** Run \`dbt-ol run\`, which parses \`manifest.json\` + \`run_results.json\` and attaches \`dataQualityAssertions\` from every \`not_null\`, \`unique\`, and custom SQL test directly onto the output dataset node.

### Governance Operating Cadence (Keeping Metadata Honest)

Tools alone don’t keep a catalog clean — embed three lightweight habits into your team’s engineering rhythm:
1. **Per-PR CI Gate (Automated):** Block merges if new Gold models lack \`owner\`, \`tier\`, or PII classification tags on columns derived from \`RESTRICTED_PII\`.
2. **Weekly Lineage & Orphan Audit (15 min):** Review Marquez for disconnected datasets (namespace mismatches) and unowned tables consuming significant warehouse spend.
3. **Quarterly Access & Retention Review:** Verify departing engineers’ roles were revoked, audit WORM access logs for anomalous PII bulk exports, and test GDPR erasure SLA compliance.
4. **Incident Retro Link:** Whenever a schema change breaks downstream BI, record the missed contract rule in CI so the exact same failure class can never recur. Ensure every new domain table also lists a Slack escalation channel and retention SLA so automated governance bots never file orphaned tickets.

### Real-World On-Call Impact: 4 Hours of Grepping vs. 90-Second Triage

1. **Upstream Root-Cause Triage:** At 07:30 Monday, Finance reports \`bi.emea_revenue_dashboard\` shows \`$0\`. Before OpenLineage, on-call engineers spent **4 hours** grepping Airflow logs, dbt SQL, and Spark UI across 3 teams. With Marquez, you open \`bi.emea_revenue_dashboard\`, trace **upstream** 3 hops (\`gold.fct_daily_revenue\` ← \`silver.orders_clean\` ← \`bronze.orders_cdc\`), and spot \`spark_silver_orders\` marked red (\`FAIL\`) at 02:14 UTC — pinpointing the exact failed run UUID and error in **90 seconds**!
2. **Downstream Blast-Radius & PII Propagation Analysis:** Before altering \`raw.customers.email\` (or verifying GDPR erasure coverage), traverse **downstream** along \`columnLineage\` edges to discover every Silver table, Gold mart, ML feature table, and BI dashboard derived from \`email\` — even when someone renamed it to \`contact_email\` or hashed it into \`email_domain\` downstream!

### Local OpenLineage Setup (macOS Apple Silicon & Ubuntu/Debian Linux — 8 GB RAM Aware)

- **Lightweight Mode (< 50 MB RAM, ideal for 8 GB Ryzen 3 laptops):** Emit OpenLineage events straight to a local JSONL file using the built-in \`file\` transport (\`OPENLINEAGE_TRANSPORT=file\`), then inspect or parse them with Python!
- **Full Marquez UI Mode (~1.5 GB RAM via Docker Compose):**

\`\`\`bash
# Option 1 (Ultra-light, works on macOS & Linux with 0 Docker containers):
uv pip install openlineage-dbt
export OPENLINEAGE_CONFIG=./openlineage-file.yml
# openlineage-file.yml:
# transport:
#   type: file
#   log_file_path: ./lineage_events.jsonl
dbt-ol run

# Option 2 (Marquez UI + Postgres via Docker — stop when done on 8 GB machines):
git clone --depth 1 https://github.com/MarquezProject/marquez.git /tmp/marquez
cd /tmp/marquez && ./docker/up.sh --detach
# Web UI: http://localhost:3000 | Lineage API: http://localhost:5000
# Teardown immediately after lab:
./docker/down.sh --volumes
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Inconsistent Namespaces Create Disconnected Orphan Graphs',
          md: 'OpenLineage identifies every dataset by `(namespace, name)`. If Spark emits `s3a://northstar-lake` / `silver.orders` while dbt emits `aws_s3://northstar-lake` / `silver_orders`, Marquez draws two unrelated islands instead of one connected graph! Standardize canonical dataset namespaces across every Spark, Airflow, and dbt emitter.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m3-l1-q1',
              prompt:
                'An engineer renames `raw.customers.email` to `contact_address` inside a Silver Spark transformation, and a Gold dbt model later hashes `contact_address` into `customer_hash`. Which OpenLineage facet allows your compliance auditor to automatically discover that `gold.marketing_leads.customer_hash` originated from a PII column?',
              options: [
                '`sql` job facet only',
                '`columnLineage` dataset facet',
                '`nominalTime` run facet',
                '`storageLayer` cluster facet',
              ],
              answer: 1,
              explanation:
                'The `columnLineage` dataset facet explicitly maps each output field to its exact upstream `(namespace, dataset, field)` source columns, tracking PII propagation even across column renames and transformations.',
              tags: ['openlineage', 'data-lineage'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p8-m3-l1-ex1',
            title: 'OpenLineage Column Blast-Radius & Root-Cause Triage Analyzer',
            difficulty: 'advanced',
            tags: ['openlineage', 'data-lineage', 'pii-governance'],
            prompt: `Northstar Commerce exported OpenLineage events into \`data/openlineage_events.json\`. Each event object has:
- \`eventType\`: \`"COMPLETE"\` or \`"FAIL"\`
- \`job\`: \`{"name": str}\`
- \`inputs\`: list of \`{"name": str}\`
- \`outputs\`: list of \`{"name": str, "columnLineage": {out_col: [{"dataset": str, "field": str}, ...]}}\`

Implement two graph-traversal functions in Python:
1. \`trace_pii_blast_radius(events_path: str, source_dataset: str, source_field: str) -> list[tuple[str, str]]\`:
   - Using **only \`"COMPLETE"\`** events, build a directed column-level graph where an edge \`(in_dataset, in_field) -> (out_dataset, out_field)\` exists for every input entry in \`output["columnLineage"]\`.
   - Perform a BFS/DFS starting from \`(source_dataset, source_field)\` to find **all transitively impacted downstream \`(dataset, field)\` pairs** (excluding the starting \`(source_dataset, source_field)\` itself!).
   - Return the sorted list of unique \`(dataset, field)\` tuples.
2. \`find_failed_upstream_jobs(events_path: str, target_dataset: str) -> list[str]\`:
   - Build a dataset-level dependency graph across **all** events (\`"COMPLETE"\` and \`"FAIL"\`): each job connects its \`inputs\` datasets to its \`outputs\` datasets, and records which job produced each output dataset and whether that job’s latest event was \`"FAIL"\`.
   - Traverse **upstream** from \`target_dataset\` (including the job that directly produces \`target_dataset\` and all jobs producing its transitive upstream inputs).
   - Return the sorted list of unique \`job["name"]\` strings whose latest event status is \`"FAIL"\`.`,
            files: {
              'data/openlineage_events.json': JSON.stringify(
                [
                  {
                    eventType: 'COMPLETE',
                    job: { name: 'cdc_ingest_customers' },
                    inputs: [{ name: 'oltp.customers' }],
                    outputs: [
                      {
                        name: 'bronze.customers',
                        columnLineage: {
                          customer_id: [{ dataset: 'oltp.customers', field: 'id' }],
                          email_raw: [{ dataset: 'oltp.customers', field: 'email' }],
                        },
                      },
                    ],
                  },
                  {
                    eventType: 'COMPLETE',
                    job: { name: 'spark_silver_customers' },
                    inputs: [{ name: 'bronze.customers' }],
                    outputs: [
                      {
                        name: 'silver.customers_clean',
                        columnLineage: {
                          customer_id: [{ dataset: 'bronze.customers', field: 'customer_id' }],
                          contact_email: [{ dataset: 'bronze.customers', field: 'email_raw' }],
                        },
                      },
                    ],
                  },
                  {
                    eventType: 'FAIL',
                    job: { name: 'spark_silver_orders' },
                    inputs: [{ name: 'bronze.orders' }],
                    outputs: [
                      {
                        name: 'silver.orders_clean',
                        columnLineage: {
                          order_id: [{ dataset: 'bronze.orders', field: 'order_id' }],
                        },
                      },
                    ],
                  },
                  {
                    eventType: 'COMPLETE',
                    job: { name: 'dbt_gold_customer_360' },
                    inputs: [{ name: 'silver.customers_clean' }, { name: 'silver.orders_clean' }],
                    outputs: [
                      {
                        name: 'gold.customer_360',
                        columnLineage: {
                          customer_id: [{ dataset: 'silver.customers_clean', field: 'customer_id' }],
                          email_domain: [{ dataset: 'silver.customers_clean', field: 'contact_email' }],
                          total_orders: [{ dataset: 'silver.orders_clean', field: 'order_id' }],
                        },
                      },
                    ],
                  },
                  {
                    eventType: 'COMPLETE',
                    job: { name: 'bi_marketing_export' },
                    inputs: [{ name: 'gold.customer_360' }],
                    outputs: [
                      {
                        name: 'bi.crm_audience',
                        columnLineage: {
                          domain_group: [{ dataset: 'gold.customer_360', field: 'email_domain' }],
                        },
                      },
                    ],
                  },
                  {
                    eventType: 'FAIL',
                    job: { name: 'unrelated_inventory_job' },
                    inputs: [{ name: 'bronze.inventory' }],
                    outputs: [{ name: 'silver.inventory_clean', columnLineage: {} }],
                  },
                ],
                null,
                2
              ),
            },
            starter: `from collections import defaultdict, deque
import json


def trace_pii_blast_radius(
    events_path: str, source_dataset: str, source_field: str
) -> list[tuple[str, str]]:
    # TODO: build directed column-lineage graph from COMPLETE events and traverse downstream
    raise NotImplementedError


def find_failed_upstream_jobs(events_path: str, target_dataset: str) -> list[str]:
    # TODO: traverse dataset lineage upstream from target_dataset and return failed job names
    raise NotImplementedError
`,
            hints: [
              'For `trace_pii_blast_radius`, build `adj[(in_ds, in_field)].add((out_ds, out_field))` while iterating `for out in ev["outputs"]` and `for out_col, sources in out.get("columnLineage", {}).items()` (only for `ev["eventType"] == "COMPLETE"`).',
              'Use a `deque([(source_dataset, source_field)])` and a `visited = set()` to collect every reachable node downstream; exclude `(source_dataset, source_field)` from the returned sorted list.',
              'For `find_failed_upstream_jobs`, map each output dataset to its producing job(s) and upstream input datasets: `producers[out_ds].append((job_name, input_names))` and track `latest_status[job_name] = ev["eventType"]`. Then BFS backwards from `target_dataset`!',
            ],
            solution: `from collections import defaultdict, deque
import json


def trace_pii_blast_radius(
    events_path: str, source_dataset: str, source_field: str
) -> list[tuple[str, str]]:
    with open(events_path, "r", encoding="utf-8") as f:
        events = json.load(f)

    adj: dict[tuple[str, str], set[tuple[str, str]]] = defaultdict(set)
    for ev in events:
        if ev.get("eventType") != "COMPLETE":
            continue
        for out in ev.get("outputs", []):
            out_ds = out["name"]
            for out_col, sources in out.get("columnLineage", {}).items():
                for src in sources:
                    adj[(src["dataset"], src["field"])].add((out_ds, out_col))

    start = (source_dataset, source_field)
    visited: set[tuple[str, str]] = {start}
    q: deque[tuple[str, str]] = deque([start])
    impacted: set[tuple[str, str]] = set()

    while q:
        cur = q.popleft()
        for nxt in adj.get(cur, ()):
            if nxt not in visited:
                visited.add(nxt)
                impacted.add(nxt)
                q.append(nxt)

    return sorted(impacted)


def find_failed_upstream_jobs(events_path: str, target_dataset: str) -> list[str]:
    with open(events_path, "r", encoding="utf-8") as f:
        events = json.load(f)

    producers: dict[str, list[tuple[str, list[str]]]] = defaultdict(list)
    latest_status: dict[str, str] = {}

    for ev in events:
        job_name = ev["job"]["name"]
        latest_status[job_name] = ev["eventType"]
        in_names = [i["name"] for i in ev.get("inputs", [])]
        for out in ev.get("outputs", []):
            producers[out["name"]].append((job_name, in_names))

    visited_ds: set[str] = {target_dataset}
    q: deque[str] = deque([target_dataset])
    failed_jobs: set[str] = set()

    while q:
        ds = q.popleft()
        for job_name, in_names in producers.get(ds, []):
            if latest_status.get(job_name) == "FAIL":
                failed_jobs.add(job_name)
            for in_ds in in_names:
                if in_ds not in visited_ds:
                    visited_ds.add(in_ds)
                    q.append(in_ds)

    return sorted(failed_jobs)
`,
            solutionExplanation: `Even though \`oltp.customers.email\` was renamed three times (\`email_raw → contact_email → email_domain → domain_group\`), the column-lineage BFS immediately traces the complete 4-hop PII blast radius! Meanwhile, upstream root-cause triage from \`bi.crm_audience\` pinpoints \`spark_silver_orders\` as the exact broken upstream job while ignoring the unrelated \`unrelated_inventory_job\` failure.`,
            tests: [
              {
                name: 'traces transitive PII column blast radius across renames',
                code: `impacted = trace_pii_blast_radius("data/openlineage_events.json", "oltp.customers", "email")
expected = [
    ("bi.crm_audience", "domain_group"),
    ("bronze.customers", "email_raw"),
    ("gold.customer_360", "email_domain"),
    ("silver.customers_clean", "contact_email"),
]
assert impacted == expected, f"Expected {expected}, got {impacted}"`,
              },
              {
                name: 'finds exact upstream failed jobs while ignoring unrelated failures',
                code: `failed = find_failed_upstream_jobs("data/openlineage_events.json", "bi.crm_audience")
assert failed == ["spark_silver_orders"], f"Expected ['spark_silver_orders'], got {failed}"
failed_clean = find_failed_upstream_jobs("data/openlineage_events.json", "silver.customers_clean")
assert failed_clean == [], f"Expected no upstream failures for silver.customers_clean, got {failed_clean}"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Maintaining data classification and lineage manually in wiki pages instead of emitting automated OpenLineage events and versioned schema tags.',
        'Tracking only table-level lineage and missing PII leaks when one sensitive column is copied into an otherwise public mart.',
        'Forgetting to pass `OPENLINEAGE_NAMESPACE` consistently across Airflow, Spark, and dbt, causing disconnected orphan nodes in Marquez.',
      ],
      troubleshooting: [
        {
          problem: 'Marquez shows two separate nodes for the same table (e.g. `postgres://db:5432` vs `postgres://localhost:5432`).',
          fix: 'Standardize the OpenLineage dataset `namespace` across all emitters (Spark, dbt, Airflow) so every tool uses the exact same canonical URI authority.',
        },
        {
          problem: 'Docker Compose Marquez stack slows down an 8 GB laptop.',
          fix: 'Switch to the OpenLineage `file` transport during development (`OPENLINEAGE_TRANSPORT=file`) to emit zero-overhead JSONL lineage files locally, and only start Marquez when inspecting the visual graph.',
        },
      ],
      references: [
        {
          title: 'OpenLineage Official Documentation & Specification',
          url: 'https://openlineage.io/docs/',
          publisher: 'LF AI & Data / OpenLineage',
        },
        {
          title: 'Marquez Lineage Server Documentation',
          url: 'https://marquezproject.ai/',
          publisher: 'LF AI & Data / Marquez',
        },
        {
          title: 'Apache Polaris & Enterprise Catalog Governance',
          url: 'https://polaris.apache.org/',
          publisher: 'Apache Software Foundation',
        },
      ],
    },
    {
      id: 'p8-m3-l2-rbac-abac-rls-masking',
      title: 'RBAC, ABAC, Dynamic Column Masking & PostgreSQL Row-Level Security',
      summary:
        'Enforce least-privilege access without duplicating tables using RBAC/ABAC models, dynamic PII masking views, and real PostgreSQL Row-Level Security (RLS) policies.',
      minutes: 50,
      tier: 'browser',
      objectives: [
        'Compare Role-Based Access Control (RBAC) and Attribute-Based Access Control (ABAC) and recognize when role explosion calls for tag-based policies.',
        'Design PostgreSQL Row-Level Security (RLS) using PERMISSIVE vs. RESTRICTIVE policies, `USING` vs. `WITH CHECK`, and fail-closed session settings.',
        'Build dynamic PII column masking views backed by least-privilege `REVOKE`/`GRANT` boundaries without duplicating physical tables.',
        'Explain PGlite’s single-superuser execution model honestly and contrast `SET ROLE` testing with multi-user production servers and connection poolers.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## RBAC vs. ABAC: Stopping Role Explosion

Almost every database starts with **Role-Based Access Control (RBAC)**: you create functional roles (\`pipeline_writer\`, \`finance_analyst\`, \`compliance_officer\`), grant table/schema privileges to roles, and assign users to roles.

RBAC works brilliantly until Northstar Commerce expands to **12 countries × 4 departments × 3 PII clearance levels = 144 distinct permission combinations**. Creating 144 static roles (and copying \`orders\` into 144 physical views/tables like \`orders_emea_masked\`, \`orders_apac_masked\`) causes **role explosion** and **table sprawl** — multiplying storage costs and creating silent security gaps whenever a new column is added.

**Attribute-Based Access Control (ABAC)** solves role explosion by evaluating policies dynamically from **tags/attributes** on the *user* (\`user.region = 'EMEA'\`, \`user.clearance = 'PII'\`), the *resource* (\`column.tag = 'RESTRICTED_PII'\`), and the *environment* (time, VPC):
- One policy rule: *"Users see rows where \`row.region = user.region\`, and any column tagged \`RESTRICTED_PII\` is masked unless \`user.clearance = 'COMPLIANCE'\`."* Adding a 13th country requires **0 new roles** and **0 copied tables**!
- Both **Databricks Unity Catalog**, **Snowflake Horizon**, **AWS Lake Formation**, and **PostgreSQL** (via RLS + session attributes + views) implement these patterns on a **single physical table** — zero duplicated copies!

\`\`\`mermaid
flowchart LR
    Caller["Analyst / Service Role"] -->|"1. GRANT SELECT?"| View["Masking View (Masks RESTRICTED_PII via current_user)"]
    View -->|"2. Base table scan"| RLS{"PostgreSQL RLS Gate"}
    RLS -->|"PERMISSIVE (OR)"| P1["region = current_setting('app.region')"]
    RLS -->|"RESTRICTIVE (AND)"| R1["is_gdpr_erased = false"]
    P1 --> Rows["Filtered & Masked Rows Returned"]
    R1 --> Rows
\`\`\`

---

## PostgreSQL Row-Level Security (RLS) Internals

PostgreSQL Row-Level Security attaches SQL predicate filters directly to a table so the query planner rewrites every \`SELECT\`, \`INSERT\`, \`UPDATE\`, or \`DELETE\` automatically:

\`\`\`sql
-- 1. Enable RLS on the table (CRITICAL: once enabled, default policy is DENY ALL for non-owners!)
ALTER TABLE regional_orders ENABLE ROW LEVEL SECURITY;

-- 2. Fail-closed SELECT policy reading a session attribute
CREATE POLICY analyst_region_isolation ON regional_orders
  FOR SELECT
  TO regional_analyst
  USING (region = current_setting('app.region', true));

-- 3. Guardrail preventing cross-region writes via WITH CHECK
CREATE POLICY analyst_region_insert ON regional_orders
  FOR INSERT
  TO regional_analyst
  WITH CHECK (region = current_setting('app.region', true));
\`\`\`

### Four Crucial PostgreSQL RLS Rules Every Engineer Must Know

1. **Default-Deny Once Enabled:** As soon as you run \`ENABLE ROW LEVEL SECURITY\`, any non-owner, non-superuser role sees **0 rows** unless at least one matching policy explicitly permits access.
2. **\`USING\` vs. \`WITH CHECK\`:**
   - \`USING (...)\` filters *existing* rows visible to \`SELECT\`, \`UPDATE\`, and \`DELETE\`.
   - \`WITH CHECK (...)\` validates *new or modified* rows during \`INSERT\` and \`UPDATE\` (preventing an EMEA analyst from inserting a row tagged \`region = 'APAC'\`!).
3. **\`PERMISSIVE\` (OR) vs. \`RESTRICTIVE\` (AND):**
   - By default, policies are \`AS PERMISSIVE\` — multiple permissive policies are combined with **\`OR\`** (if *any* permissive policy allows the row, it’s visible).
   - A policy declared \`AS RESTRICTIVE\` is combined with **\`AND\`** — the row must satisfy **every** restrictive policy *in addition to* at least one permissive policy! Restrictive policies are ideal for global guardrails like *"never expose GDPR-erased rows to anyone"*.
4. **Superusers & Table Owners Bypass RLS by Default!**
   - Any role with the \`SUPERUSER\` or \`BYPASSRLS\` attribute **always** bypasses RLS.
   - The **table owner** also bypasses RLS unless you run \`ALTER TABLE ... FORCE ROW LEVEL SECURITY;\` (note: even \`FORCE\` never restricts a PostgreSQL superuser!).

`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p8-m3-l2-q2',
              prompt:
                'Running `ALTER TABLE orders FORCE ROW LEVEL SECURITY;` forces even the PostgreSQL `postgres` superuser to obey RLS policies.',
              answer: false,
              explanation:
                'False. `FORCE ROW LEVEL SECURITY` forces the *table owner* (when non-superuser) to obey RLS, but PostgreSQL superusers and roles with `BYPASSRLS` ALWAYS bypass RLS. That is why production apps must never connect as a superuser.',
              tags: ['postgres-rls', 'security'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Performance Trap: Indexing Your RLS Predicates

Because PostgreSQL injects your RLS \`USING\` predicate into the \`WHERE\` clause of every query (\`EXPLAIN SELECT * FROM regional_orders\` shows \`Filter: (region = current_setting('app.region', true))\`), RLS policies on multi-million-row tables **must be backed by B-Tree indexes** on the tenant/region key (e.g., \`CREATE INDEX ON regional_orders (region, order_ts)\`). Without that index, every single-tenant dashboard query degrades into a full sequential scan!

### Worked Debugging Trace: How PostgreSQL Evaluates Multiple Policies + \`LEAKPROOF\` Functions

Suppose \`orders\` has two \`PERMISSIVE\` policies (\`region = 'EMEA'\` and \`account_rep = current_user\`) plus one \`RESTRICTIVE\` policy (\`is_gdpr_erased = false\`), and an analyst runs:

\`\`\`sql
SELECT order_id, amount FROM orders WHERE amount > 100;
\`\`\`

PostgreSQL’s planner rewrites the effective filter as:
\`\`\`text
((region = 'EMEA') OR (account_rep = current_user))
AND (is_gdpr_erased = false)
AND (amount > 100)
\`\`\`

**Subtle PostgreSQL Security Trap (\`LEAKPROOF\` Functions):** Why doesn’t PostgreSQL evaluate a user-supplied filter like \`WHERE 1 / (amount - 50) > 0\` *before* checking the RLS policy? Because an attacker could deliberately trigger a division-by-zero error to infer hidden rows they aren’t allowed to see (a **side-channel oracle attack**)! Therefore, PostgreSQL forces RLS predicates to execute **before** any non-\`LEAKPROOF\` user function or operator — which is why built-in equality (\`=\`) runs safely while custom PL/pgSQL functions inside \`WHERE\` are held behind the RLS security barrier!

**When NOT to use PostgreSQL RLS:** If every tenant needs completely separate physical backups, custom table schemas, or sovereign country residency (e.g., EU data legally forbidden from US disks), use **database-per-tenant (Silo)** rather than row-level filtering inside one shared table — RLS isolates query results logically across database roles, not physical storage volumes, encryption keys, or backup snapshots.

`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m3-l2-q1',
              prompt:
                'You enable RLS on `customer_orders` and create two policies for `analyst_role`: Policy A (`AS PERMISSIVE`) allows `region = \'EMEA\'`, and Policy B (`AS RESTRICTIVE`) requires `is_gdpr_erased = false`. Which rows can `analyst_role` read?',
              options: [
                'All EMEA rows plus all non-erased rows from every other region.',
                'Only rows where `region = \'EMEA\'` AND `is_gdpr_erased = false`.',
                'Zero rows, because RESTRICTIVE policies override all PERMISSIVE policies.',
                'All rows, because PostgreSQL ignores RESTRICTIVE policies on SELECT.',
              ],
              answer: 1,
              explanation:
                'PostgreSQL combines PERMISSIVE policies with `OR`, and combines RESTRICTIVE policies with `AND` against the permissive result. Therefore a row must match Policy A (`region = \'EMEA\'`) AND Policy B (`is_gdpr_erased = false`).',
              tags: ['postgres-rls', 'access-control'],
            },
          ],
        },
        {
          type: 'text',
          md: `### Honest Note on PGlite (In-Browser PostgreSQL) vs. Production PostgreSQL

This academy runs **real PostgreSQL compiled to WebAssembly (PGlite 0.6.1, which reports PostgreSQL 19)** right inside your browser tab. Because PGlite is a single-connection embedded engine, every session starts logged in as the **\`postgres\` superuser**.

- Because \`postgres\` is a superuser, running \`SELECT * FROM regional_orders\` directly as \`postgres\` will **always bypass RLS** — even if your RLS policy is 100% correct!
- **How we test RLS authentically in PGlite:** We create real non-superuser roles (\`CREATE ROLE regional_analyst NOLOGIN;\`), grant them exact privileges, and switch into them with \`SET ROLE regional_analyst;\` (and switch back with \`RESET ROLE;\`). Inside \`SET ROLE regional_analyst;\`, PostgreSQL enforces every \`GRANT\`, \`REVOKE\`, and RLS policy identically to a production server!
- **What’s different in production:** Application services and analysts connect using dedicated **\`LOGIN NOBYPASSRLS\`** roles (never \`postgres\`!), and behind connection poolers like **PgBouncer (transaction pooling mode)** you MUST use \`SET LOCAL app.region = 'EMEA'\` (or \`set_config('app.region', 'EMEA', true)\`) inside a transaction — never session-level \`SET\` — otherwise Tenant A’s region variable leaks onto Tenant B’s next pooled query!`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'The Connection Pooler Session-Variable Leak',
          md: 'Using session-level `SET app.region = \'EMEA\'` behind PgBouncer in transaction-pooling mode is a notorious multi-tenant data breach vulnerability: the next HTTP request from an APAC user can inherit the previous request’s pooled connection and `app.region`! Always bind tenant context to the current transaction with `SELECT set_config(\'app.region\', \'EMEA\', true)` (`is_local = true`).',
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p8-m3-l2-ex1',
            title: 'Implement Multi-Tenant Row-Level Security (RLS) in PostgreSQL',
            difficulty: 'advanced',
            tags: ['postgres-rls', 'abac', 'multi-tenant'],
            datasets: [],
            setup: `
CREATE TABLE regional_orders (
  order_id integer PRIMARY KEY,
  region   text NOT NULL,
  amount   numeric(10,2) NOT NULL
);
INSERT INTO regional_orders (order_id, region, amount) VALUES
  (1, 'EMEA', 120.00),
  (2, 'EMEA', 240.50),
  (3, 'APAC',  85.00),
  (4, 'APAC', 310.00),
  (5, 'APAC', 199.99),
  (6, 'NA',   450.00);

CREATE ROLE regional_analyst NOLOGIN;
CREATE ROLE global_auditor NOLOGIN;
GRANT SELECT ON regional_orders TO regional_analyst, global_auditor;

CREATE FUNCTION _verify_rls_count(p_role text, p_region text DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  v_cnt integer;
BEGIN
  IF p_region IS NOT NULL THEN
    PERFORM set_config('app.region', p_region, true);
  ELSE
    PERFORM set_config('app.region', '', true);
  END IF;
  EXECUTE 'SET LOCAL ROLE ' || quote_ident(p_role);
  SELECT count(*)::integer INTO v_cnt FROM regional_orders;
  RESET ROLE;
  RETURN v_cnt;
END;
$$;
`,
            prompt: `Northstar Commerce has a single \`regional_orders\` table (6 rows: 2 \`EMEA\`, 3 \`APAC\`, 1 \`NA\`) and two pre-created non-superuser roles: \`regional_analyst\` and \`global_auditor\` (both already granted \`SELECT\` on \`regional_orders\`).

Write PostgreSQL DDL statements to:
1. Enable Row-Level Security on \`regional_orders\`.
2. Create a \`SELECT\` policy named \`analyst_region_policy\` for \`regional_analyst\` that **only** exposes rows matching \`region = current_setting('app.region', true)\` (fail-closed: if \`app.region\` is unset or empty, they must see 0 rows!).
3. Create a \`SELECT\` policy named \`auditor_full_access\` for \`global_auditor\` that allows reading **all** rows (\`USING (true)\`).

*(Note: Because PGlite runs as the \`postgres\` superuser, our automated grader uses a helper function that executes \`SET LOCAL ROLE\` + \`set_config('app.region', ..., true)\` to verify real PostgreSQL RLS enforcement for each role. If you test interactively with \`SET ROLE\`, make sure your submitted SQL ends with \`RESET ROLE;\` or omits \`SET ROLE\`!)*`,
            starter: `-- 1. Enable RLS on regional_orders
-- 2. Create SELECT policy for regional_analyst using current_setting('app.region', true)
-- 3. Create SELECT policy for global_auditor allowing all rows
`,
            hints: [
              'Start with `ALTER TABLE regional_orders ENABLE ROW LEVEL SECURITY;`.',
              'For `regional_analyst`: `CREATE POLICY analyst_region_policy ON regional_orders FOR SELECT TO regional_analyst USING (region = current_setting(\'app.region\', true));` — the second argument `true` returns NULL instead of throwing an error if `app.region` was never set.',
              'For `global_auditor`: `CREATE POLICY auditor_full_access ON regional_orders FOR SELECT TO global_auditor USING (true);`.',
            ],
            solution: `ALTER TABLE regional_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY analyst_region_policy ON regional_orders
  FOR SELECT
  TO regional_analyst
  USING (region = current_setting('app.region', true));

CREATE POLICY auditor_full_access ON regional_orders
  FOR SELECT
  TO global_auditor
  USING (true);`,
            solutionExplanation: `Enabling RLS activates default-deny filtering for non-superusers. Passing \`missing_ok = true\` to \`current_setting('app.region', true)\` ensures fail-closed behavior: when no region is configured, \`region = NULL\` (or \`region = ''\`) evaluates to false and exposes **0 rows**, while setting \`app.region = 'EMEA'\` or \`'APAC'\` exposes only that region’s rows and \`global_auditor\` retains full audit visibility.`,
            checks: [
              {
                type: 'assert',
                name: 'Row-Level Security is enabled on regional_orders',
                query: `SELECT relrowsecurity FROM pg_class WHERE relname = 'regional_orders'`,
                equals: true,
              },
              {
                type: 'assert',
                name: 'regional_analyst sees only the 2 EMEA rows when app.region = EMEA',
                query: `SELECT _verify_rls_count('regional_analyst', 'EMEA')`,
                equals: 2,
              },
              {
                type: 'assert',
                name: 'regional_analyst sees only the 3 APAC rows when app.region = APAC',
                query: `SELECT _verify_rls_count('regional_analyst', 'APAC')`,
                equals: 3,
              },
              {
                type: 'assert',
                name: 'regional_analyst fails closed (0 rows) when app.region is unset',
                query: `SELECT _verify_rls_count('regional_analyst', NULL)`,
                equals: 0,
              },
              {
                type: 'assert',
                name: 'global_auditor sees all 6 rows across all regions',
                query: `SELECT _verify_rls_count('global_auditor', NULL)`,
                equals: 6,
              },
            ],
          },
        },
        {
          type: 'text',
          md: `## Dynamic Column Masking & Least-Privilege Views

RLS restricts *which rows* a role sees; **Dynamic Column Masking** restricts *which column values* a role sees without duplicating tables.

In PostgreSQL, a standard view (owned by a privileged schema owner, with the default \`security_invoker = false\`) checks base-table permissions as the **view owner**, while \`current_user\` inside the view expression evaluates to the **calling role**! That lets you build rock-solid least-privilege masking in three steps:
1. **\`REVOKE SELECT ON customers FROM marketing_analyst;\`** — block direct access to the raw PII base table!
2. **Create a masking view** using \`pg_has_role(current_user, 'compliance_officer', 'MEMBER')\` to show plaintext emails to compliance officers and domain-preserving masked emails (\`a***@example.com\`, preserving \`NULL\`s!) to everyone else.
3. **\`GRANT SELECT ON v_customers_safe TO marketing_analyst, compliance_officer;\`** — analysts query the view directly for domain/country analytics without ever seeing raw customer emails!

### View Owner vs. \`security_invoker = true\` (PostgreSQL 15+)

Know when to flip \`WITH (security_invoker = true)\`:
- **Use default (\`security_invoker = false\`) for column-masking views** when analysts must NOT hold \`SELECT\` on the underlying PII table, because the view owner bridges base-table access safely while \`current_user\` selects masked vs. unmasked output.
- **Use \`WITH (security_invoker = true)\` when layering a view over an RLS-protected table** whose row policies depend on the *calling role* rather than the view owner (otherwise, if the view owner is a privileged admin, the view could unintentionally bypass base-table RLS!).

### Choosing the Right Masking Function

| Masking Technique | Example Output | Preserves Joins / Analytics? |
|---|---|---|
| **Partial Redaction** | \`a***@gmail.com\` or \`***-**-4821\` | Preserves email-domain analytics (\`GROUP BY split_part(..., '@', 2)\`); breaks cross-table user joins |
| **Salted HMAC-SHA256 Tokenization** | \`hmac(email, secret_salt, 'sha256')\` | Preserves exact \`JOIN\` / \`COUNT(DISTINCT)\` across datasets! Never use unsalted \`MD5\`/\`SHA256\` — attackers reverse unsalted email hashes in seconds via rainbow tables |
| **Generalization / Bucketing** | \`birth_date\` → \`1990–1994\`; \`salary\` → \`$120k–$140k\` | Preserves demographic cohort analysis while defeating re-identification |

### Cloud Warehouse & Lakehouse ABAC Equivalents

In **Snowflake** and **Databricks Unity Catalog**, you don’t even need a separate view name — masking policies attach directly to tagged columns:

\`\`\`sql
-- Snowflake / Unity Catalog style column mask driven by classification tag
CREATE MASKING POLICY mask_restricted_email AS (val STRING) RETURNS STRING ->
  CASE
    WHEN IS_ROLE_IN_SESSION('COMPLIANCE_OFFICER') THEN val
    WHEN val IS NULL THEN NULL
    ELSE CONCAT(LEFT(val, 1), '***@', SPLIT_PART(val, '@', 2))
  END;

ALTER TABLE customers MODIFY COLUMN email SET MASKING POLICY mask_restricted_email;
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Always Test Both Positive Access AND Negative Denial',
          md: 'Security tests that only check "Compliance sees plaintext" miss catastrophic privilege leaks! Every RLS/masking test suite must assert **negative cases** too: (1) `marketing_analyst` receives `insufficient_privilege` on raw `customers`, (2) unset `app.region` fails closed with `0` rows, and (3) `NULL` PII values stay `NULL` rather than leaking formatting artifacts.',
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p8-m3-l2-ex2',
            title: 'Dynamic PII Column Masking View & Least-Privilege Grants',
            difficulty: 'advanced',
            tags: ['column-masking', 'rbac', 'pii-governance'],
            datasets: ['ecommerce'],
            setup: `
CREATE ROLE compliance_officer NOLOGIN;
CREATE ROLE marketing_analyst NOLOGIN;
-- Deliberately over-privileged starting state: both roles currently have direct access to customers!
GRANT SELECT ON customers TO compliance_officer, marketing_analyst;

CREATE FUNCTION _can_read_base_customers(p_role text) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE v_cnt integer;
BEGIN
  EXECUTE 'SET LOCAL ROLE ' || quote_ident(p_role);
  BEGIN
    SELECT count(*)::integer INTO v_cnt FROM customers;
    RESET ROLE;
    RETURN true;
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
    RETURN false;
  END;
END;
$$;

CREATE FUNCTION _verify_masking_for(p_role text, p_expect_masked boolean) RETURNS boolean
LANGUAGE plpgsql AS $$
DECLARE
  v_total integer;
  v_bad integer;
BEGIN
  EXECUTE 'SET LOCAL ROLE ' || quote_ident(p_role);
  SELECT count(*)::integer INTO v_total FROM v_customers_safe;
  IF p_expect_masked THEN
    SELECT count(*)::integer INTO v_bad
    FROM v_customers_safe
    WHERE email_display IS NOT NULL
      AND email_display !~ '^.\\*\\*\\*@.+';
  ELSE
    SELECT count(*)::integer INTO v_bad
    FROM v_customers_safe
    WHERE email_display IS NOT NULL
      AND email_display ~ '^.\\*\\*\\*@';
  END IF;
  RESET ROLE;
  RETURN v_total > 100 AND v_bad = 0;
END;
$$;
`,
            prompt: `We loaded the \`ecommerce\` dataset (\`customers\` table with ~200 customers, including some \`NULL\` emails!) and pre-created two roles: \`compliance_officer\` and \`marketing_analyst\`. Right now, **both** roles mistakenly have direct \`SELECT\` access to the raw \`customers\` table!

Write PostgreSQL statements to enforce least-privilege dynamic column masking:
1. **Revoke** direct \`SELECT\` on \`customers\` from \`marketing_analyst\`.
2. Create a view named \`v_customers_safe\` exposing columns \`customer_id\`, \`country\`, \`segment\`, and \`email_display\`:
   - If \`email IS NULL\`, return \`NULL\`.
   - If \`pg_has_role(current_user, 'compliance_officer', 'MEMBER')\` is true, return the raw \`email\`.
   - Otherwise, mask it as: first character of \`email\` + \`'***@'\` + domain part after \`'@'\` (e.g., \`alice@shop.com\` → \`a***@shop.com\`).
3. **Grant** \`SELECT\` on \`v_customers_safe\` to both \`compliance_officer\` and \`marketing_analyst\`.`,
            starter: `-- 1. Revoke direct SELECT on customers from marketing_analyst

-- 2. Create dynamic masking view v_customers_safe

-- 3. Grant SELECT on v_customers_safe to both roles
`,
            hints: [
              'Start with `REVOKE SELECT ON customers FROM marketing_analyst;`.',
              'Use `left(email, 1) || \'***@\' || split_part(email, \'@\', 2)` inside a `CASE` expression, handling `WHEN email IS NULL THEN NULL` first so NULL emails do not turn into `***@`.',
              'Finish with `GRANT SELECT ON v_customers_safe TO compliance_officer, marketing_analyst;` (leaving the session as the default role).',
            ],
            solution: `REVOKE SELECT ON customers FROM marketing_analyst;

CREATE VIEW v_customers_safe AS
SELECT
  customer_id,
  country,
  segment,
  CASE
    WHEN email IS NULL THEN NULL
    WHEN pg_has_role(current_user, 'compliance_officer', 'MEMBER') THEN email
    ELSE left(email, 1) || '***@' || split_part(email, '@', 2)
  END AS email_display
FROM customers;

GRANT SELECT ON v_customers_safe TO compliance_officer, marketing_analyst;`,
            solutionExplanation: `Notice how clean least-privilege view masking is in PostgreSQL:
- \`marketing_analyst\` can no longer query \`customers\` directly (\`insufficient_privilege\`).
- Because \`v_customers_safe\` executes base-table checks as the view owner while evaluating \`current_user\` as the caller, \`marketing_analyst\` sees \`a***@domain.com\` (still enabling \`GROUP BY split_part(email_display, '@', 2)\` analytics!), \`NULL\` emails stay \`NULL\`, and \`compliance_officer\` sees full plaintext emails from the exact same view.`,
            checks: [
              {
                type: 'assert',
                name: 'marketing_analyst is blocked from reading raw customers table directly',
                query: `SELECT _can_read_base_customers('marketing_analyst')`,
                equals: false,
              },
              {
                type: 'assert',
                name: 'compliance_officer retains access to base customers table',
                query: `SELECT _can_read_base_customers('compliance_officer')`,
                equals: true,
              },
              {
                type: 'assert',
                name: 'marketing_analyst sees masked emails through v_customers_safe',
                query: `SELECT _verify_masking_for('marketing_analyst', true)`,
                equals: true,
              },
              {
                type: 'assert',
                name: 'compliance_officer sees unmasked emails through v_customers_safe',
                query: `SELECT _verify_masking_for('compliance_officer', false)`,
                equals: true,
              },
              {
                type: 'assert',
                name: 'NULL emails remain NULL rather than becoming ***@',
                query: `SELECT count(*) = 0 FROM v_customers_safe WHERE email_display = '***@'`,
                equals: true,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Forgetting to `REVOKE SELECT` on the base table after creating a masking view, leaving analysts free to bypass the view and read raw PII.',
        'Using `current_setting(\'app.region\')` without the second parameter `true`, crashing queries with an unhandled exception whenever the parameter is unset.',
        'Connecting application services as a `SUPERUSER` or `BYPASSRLS` role, silently disabling every RLS policy in production.',
      ],
      troubleshooting: [
        {
          problem: 'An analyst role receives 0 rows immediately after `ENABLE ROW LEVEL SECURITY`, even though they have `GRANT SELECT`.',
          fix: 'Expected PostgreSQL default-deny behavior! Inspect `SELECT * FROM pg_policies WHERE tablename = \'...\';` and confirm a `FOR SELECT` policy applies to that role (or `PUBLIC`) and its `USING` predicate evaluates to true.',
        },
        {
          problem: 'NULL values in `customers.email` get rendered as `***@` in the masking view.',
          fix: 'Always place `WHEN email IS NULL THEN NULL` as the first branch of your `CASE` expression before calling string concatenation (`||`) or `split_part`.',
        },
      ],
      references: [
        {
          title: 'PostgreSQL Documentation — Row Security Policies',
          url: 'https://www.postgresql.org/docs/current/ddl-rowsecurity.html',
          publisher: 'PostgreSQL Global Development Group',
        },
        {
          title: 'PostgreSQL Documentation — Database Roles & Privileges',
          url: 'https://www.postgresql.org/docs/current/user-manag.html',
          publisher: 'PostgreSQL Global Development Group',
        },
      ],
    },
    {
      id: 'p8-m3-l3-encryption-gdpr-auditing',
      title: 'Encryption (TLS & KMS), Lakehouse GDPR Erasure & Security Auditing',
      summary:
        'Protect data in transit with TLS 1.3 and at rest with KMS envelope encryption, architect truly compliant GDPR erasure on immutable Iceberg/Delta tables, and enforce immutable audit logs.',
      minutes: 45,
      tier: 'cloud',
      objectives: [
        'Enforce TLS 1.3 with certificate verification (`sslmode=verify-full`) across databases, Kafka brokers, and catalogs.',
        'Explain KMS envelope encryption (DEK vs. HSM-backed KEK), SSE-S3 vs. SSE-KMS, and why S3 Bucket Keys slash KMS API costs by up to 99%.',
        'Solve the immutability-vs-deletion paradox for GDPR Article 17 in Iceberg/Delta lakehouses (Delete + Compact + Expire Snapshots + Remove Orphans vs. Crypto-Shredding).',
        'Design immutable security audit trails and practice KMS encryption locally for $0 via LocalStack on macOS or Linux.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Encryption in Transit & Envelope Encryption at Rest

Security follows **defense in depth**: even if an attacker sniffs internal VPC traffic or steals a retired server SSD, ciphertext without keys is useless.

### 1. Encryption in Transit (TLS 1.3)

Every network hop between application services, Kafka brokers, Spark executors, Iceberg REST catalogs, and BI clients must resist both passive eavesdropping and active man-in-the-middle (MITM) server spoofing.

| PostgreSQL \`sslmode\` | Encrypted? | Verifies Server CA? | Verifies Hostname? | Production Verdict |
|---|---|---|---|---|
| \`disable\` | No | No | No | Never use outside localhost loopback |
| \`prefer\` / \`allow\` | Best-effort | No | No | **Unsafe** — vulnerable to silent downgrade attacks |
| \`require\` | Yes | No | No | **Incomplete** — blocks passive sniffing, fails against rogue DNS/MITM certs |
| \`verify-ca\` | Yes | Yes | No | Partial — trusts any cert signed by CA, even wrong host |
| **\`verify-full\`** | **Yes** | **Yes** | **Yes** | **Production standard** with pinned \`sslrootcert\` |

- **Kafka 4.x:** Require \`SASL_SSL\` (or mutual TLS \`mTLS\`) on all inter-broker and client listeners so neither payloads nor OAuth/SCRAM credentials ever cross the wire in plaintext.

### 2. Encryption at Rest: KMS Envelope Encryption

Why doesn’t AWS KMS (or GCP Cloud KMS / Azure Key Vault) directly encrypt a 500 MB Parquet file? Because KMS keys live inside FIPS 140-3 **Hardware Security Modules (HSMs)** designed for small cryptographic payloads (4 KB max) — sending terabytes of Parquet through a KMS API endpoint would bottleneck the entire internet!

Instead, cloud storage and lakehouses use **Envelope Encryption**:

\`\`\`mermaid
flowchart LR
    KMS["Cloud KMS HSM (Master KEK - never leaves HSM)"] -->|"1. GenerateDataKey()"| DEK["Plaintext DEK + Encrypted DEK"]
    DEK -->|"2. AES-256-GCM encrypts 256 MB Parquet locally"| Cipher["Encrypted Parquet Object on S3"]
    DEK -->|"3. Store Encrypted DEK in object metadata & wipe plaintext DEK from RAM"| Cipher
\`\`\`

1. Storage/engine requests a unique **Data Encryption Key (DEK)** from KMS. KMS returns a plaintext DEK *and* an encrypted copy of the DEK wrapped by the HSM’s **Key Encryption Key (KEK)**.
2. The engine encrypts the 256 MB Parquet file locally at wire speed using **AES-256-GCM** and the plaintext DEK, stores the *encrypted* DEK alongside the object, and immediately zeroes the plaintext DEK in memory.
   - **What actually sits on S3:** Each object’s metadata headers record \`x-amz-server-side-encryption: aws:kms\`, the KMS CMK ARN, and the small **wrapped DEK ciphertext** (typically < 256 bytes). On read, S3 sends *only* that tiny wrapped DEK to KMS (or validates via the Bucket Key), receives the plaintext DEK in memory, decrypts the 256 MB stream, and returns Parquet bytes over TLS 1.3.
3. **Key Rotation:** Rotating the KEK annually creates a new key version inside KMS in **milliseconds** without needing to re-encrypt petabytes of existing Parquet files — KMS retains old KEK versions internally and transparently unwraps historical DEKs using the exact version ID stamped inside each wrapped DEK!
4. **SSE-S3 vs. SSE-KMS vs. S3 Bucket Keys (FinOps + Security Separation of Duties):**
   - **SSE-S3:** AWS-managed keys, free, no per-role KMS key policy or CloudTrail key-usage audit.
   - **SSE-KMS:** Customer-managed CMK enforcing **dual authorization** (even an S3 admin with \`s3:GetObject\` cannot read PII unless the separate Security-owned KMS Key Policy grants \`kms:Decrypt\`) + CloudTrail audit of every decrypt — **BUT** calling KMS on every individual Parquet file GET/PUT costs $0.03 per 10,000 requests!
   - **Worked Cost Math at Northstar Commerce:** Across 40 tables with uncompacted small files, Trino and Spark trigger **200 million S3 GETs/month**. Under plain SSE-KMS: \`200,000,000 / 10,000 × $0.03 = $6,000/month\` in KMS API fees alone (plus KMS \`ThrottlingException\` limits!). Enabling **S3 Bucket Keys** derives a short-lived bucket-level intermediate key from KMS, cutting KMS API calls by **up to 99%** (dropping **$6,000/month → ~$60/month**) while keeping full KMS key-policy governance!`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Never Hardcode Secrets or Hash PII Without a Secret Salt',
          md: 'Never commit KMS key ARNs paired with static IAM keys, database passwords, or HMAC salts into Git or container images — inject them via IAM roles (IRSA/OIDC) and Secrets Manager. Likewise, never "anonymize" emails with unsalted `SHA256(email)`: an attacker can precompute hashes for millions of leaked emails in minutes. Always use KMS-backed encryption or a vaulted HMAC secret.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m3-l3-q1',
              prompt:
                'Northstar Commerce stores 10 million Parquet files in S3 encrypted with SSE-KMS and notices its monthly AWS KMS bill spiked to $4,200 from `kms:Decrypt` API calls during Trino queries. What single S3 setting reduces KMS API calls by up to 99% without weakening KMS key-policy governance?',
              options: [
                'Disable encryption at rest completely.',
                'Enable S3 Bucket Keys (`BucketKeyEnabled = true`) on the bucket.',
                'Switch PostgreSQL `sslmode` to `disable`.',
                'Double the number of Kafka partitions.',
              ],
              answer: 1,
              explanation:
                'S3 Bucket Keys derive a temporary bucket-scoped key from KMS inside S3, slashing direct KMS API calls by up to 99% while keeping full SSE-KMS key-policy access control.',
              tags: ['kms-encryption', 'finops'],
            },
          ],
        },
        {
          type: 'text',
          md: `## GDPR Article 17 ("Right to be Forgotten") in Immutable Lakehouses

Under **GDPR Article 17** (and CCPA deletion rights), when European customer \`customer_id = 4821\` submits a verified erasure request, Northstar Commerce must permanently erase their PII across analytical tables within **30 days** (unless a narrow legal exception applies, such as statutory tax invoices, which must be segregated from marketing PII).

Here is the **classic Lakehouse GDPR trap** that causes companies to fail privacy audits:

> Running \`DELETE FROM lake.customers WHERE customer_id = 4821;\` in Apache Iceberg or Delta Lake does **NOT** make you GDPR compliant!

Why? Two reasons:
1. **Merge-on-Read (MoR) Delete Files / Deletion Vectors:** In MoR mode, \`DELETE\` leaves customer #4821’s plaintext email sitting untouched inside \`part-001.parquet\` and merely writes a small positional delete file or v3 Deletion Vector hiding that row at query time! Anyone inspecting the raw Parquet file on S3 can still read the erased customer’s PII!
2. **Historical Snapshots & Orphan Files:** Even after rewriting \`part-001.parquet\` (via CoW or compaction), **previous Iceberg snapshots / Delta versions still point to the old Parquet file** until \`expire_snapshots\` (Iceberg) or \`VACUUM\` (Delta) physically deletes it from S3 — and crashed-job files linger until \`remove_orphan_files\` runs!

### Two Production-Grade Lakehouse Erasure Architectures

#### Approach 1: PII Segregation + Batched Weekly Rewrite + Compaction + Expiration (Most Common)
First, **design out unnecessary rewrites**: never copy raw \`email\`, \`phone\`, and \`street_address\` into your 50 TB \`fct_clickstream\` table! Store PII strictly in a compact \`dim_customers_pii\` table (200 MB) and join fact tables via surrogate \`customer_key\`. Then batch erasure requests weekly (well inside the 30-day legal SLA):

\`\`\`sql
-- 1. Null out PII columns (preserving anonymous order counts) or DELETE rows
UPDATE lake.dim_customers_pii
SET email = NULL, full_name = 'ERASED', phone = NULL, gdpr_erased = true
WHERE customer_id IN (SELECT customer_id FROM compliance.erasure_queue);

-- 2. Materialize Deletion Vectors / delete files into clean Parquet files (0 bytes of erased PII)
CALL catalog.system.rewrite_data_files(
  table => 'lake.dim_customers_pii',
  options => map('delete-file-threshold', '1', 'rewrite-all', 'true')
);

-- 3. Physically purge old snapshot references & stray orphan Parquet files
CALL catalog.system.expire_snapshots('lake.dim_customers_pii', TIMESTAMP '2026-12-02 03:00:00', 1);
CALL catalog.system.remove_orphan_files('lake.dim_customers_pii', TIMESTAMP '2026-11-29 03:00:00');
\`\`\`

#### Approach 2: Crypto-Shredding (Best for Kafka Archives & Immutable Backups)
What if customer PII lives inside 7-year Glacier backups or 90-day Kafka Tiered Storage segments that are prohibitively expensive to rewrite?
- Encrypt each customer’s PII columns using a **per-customer DEK** stored in a dedicated Key Vault table (\`customer_keys(customer_id, encrypted_dek)\`).
- When customer #4821 requests GDPR erasure, **permanently delete row #4821 from \`customer_keys\`**! Every copy of their PII across S3, Iceberg snapshots, Glacier backups, and Kafka logs instantly becomes mathematically unrecoverable random ciphertext — **zero Parquet rewrites required**!

| Criterion | Physical Rewrite + Expire | Crypto-Shredding |
|---|---|---|
| **Best Fit** | Compact \`dim_customers_pii\` Iceberg/Delta tables | 90-day Kafka Tiered Storage, immutable Glacier backups |
| **Query Speed & Indexing** | Fast native Parquet predicate pushdown & min/max stats | Key-lookup overhead; cannot range-scan ciphertext |
| **Time-Travel Impact** | Must expire historical snapshots before PII cutoff | Time travel still works on non-PII columns; PII returns ciphertext/NULL |

---

## Immutable Security Auditing & Zero-Cost LocalStack Practice

Regulators (SOC 2, ISO 27001, GDPR) require **non-repudiable audit trails** answering *who queried what PII table, when, and from where*:
- **Cloud control plane:** AWS CloudTrail (with S3 data events enabled for sensitive buckets) written to a separate locked Security AWS account with **S3 Object Lock (WORM — Write-Once-Read-Many)** so even a compromised admin cannot tamper with audit logs.
- **Catalog & DB layer:** Apache Polaris / Unity Catalog audit logs + PostgreSQL \`pgaudit\` extension.

### Practice KMS Envelope Encryption Locally for $0 (macOS Apple Silicon & Ubuntu/Debian Linux)

Avoid creating paid AWS KMS Customer Managed Keys ($1/month per key + API charges) while learning — use **LocalStack** (free Community Edition, ~600 MB RAM, safe on 8 GB laptops):

\`\`\`bash
# Install AWS CLI (macOS vs Ubuntu Linux)
# macOS:
brew install awscli
# Ubuntu / Debian Linux:
sudo apt-get update && sudo apt-get install -y awscli

# Run LocalStack with ONLY KMS and S3 enabled (tiny memory footprint!)
docker run -d --name localstack-kms \\
  --memory=768m \\
  -p 4566:4566 \\
  -e SERVICES=kms,s3 \\
  localstack/localstack:latest

# Create a Customer Managed Key (CMK) and S3 bucket with SSE-KMS + Bucket Key locally ($0!)
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION=us-east-1
KEY_ID=$(aws --endpoint-url=http://localhost:4566 kms create-key --query 'KeyMetadata.KeyId' --output text)
aws --endpoint-url=http://localhost:4566 s3 mb s3://northstar-pii-local
aws --endpoint-url=http://localhost:4566 s3api put-bucket-encryption \\
  --bucket northstar-pii-local \\
  --server-side-encryption-configuration "{\\"Rules\\":[{\\"ApplyServerSideEncryptionByDefault\\":{\\"SSEAlgorithm\\":\\"aws:kms\\",\\"KMSMasterKeyID\\":\\"$KEY_ID\\"},\\"BucketKeyEnabled\\":true}]}"

# Teardown cleanly to free RAM
docker rm -f localstack-kms
\`\`\`

**Cloud cost guardrail:** If you ever test KMS in real AWS, always enable \`BucketKeyEnabled: true\` on S3, set a $10 AWS Budget email alert, and schedule deletion (\`aws kms schedule-key-deletion --pending-window-in-days 7\`) when done so idle CMKs don’t bill $1/key/month forever.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'GDPR Erasure vs. 7-Year Statutory Financial Retention',
          md: 'Never blindly `DELETE` financial transaction rows (`fct_orders`, `fct_payments`) during a GDPR request — deleting historical revenue breaks tax audits and double-entry accounting! Instead, strip/null out direct PII (`email`, `name`, `ip_address`) inside `dim_customers_pii` and retain the pseudonymized surrogate `customer_key` on financial invoices under statutory retention rules.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m3-l3-q2',
              prompt:
                'Why is running `DELETE FROM lake.customers WHERE customer_id = 4821` on a Merge-on-Read Apache Iceberg v3 table insufficient on its own to prove GDPR Article 17 erasure?',
              options: [
                'Iceberg v3 does not support `DELETE` SQL statements.',
                'The customer’s raw bytes still remain inside the original Parquet file (merely masked by a Deletion Vector) AND remain reachable via prior historical snapshots until compaction, snapshot expiration, and orphan cleanup remove the old file.',
                'Iceberg automatically copies deleted rows into a public S3 bucket.',
                'GDPR only applies to PostgreSQL, not data lakes.',
              ],
              answer: 1,
              explanation:
                'In Merge-on-Read mode, `DELETE` only records a delete file or v3 Deletion Vector. True physical erasure requires compacting/rewriting the affected data file, expiring older snapshots pointing to the old file, and removing orphan files.',
              tags: ['gdpr-erasure', 'iceberg-v3'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p8-m3-l3-ex1',
            title: 'GDPR Lakehouse Erasure Compliance Auditor',
            difficulty: 'advanced',
            tags: ['gdpr-erasure', 'iceberg-maintenance', 'crypto-shredding'],
            prompt: `Northstar Commerce’s legal team needs an automated auditor to prove GDPR Article 17 compliance before closing erasure tickets.
We provided \`data/gdpr_audit_state.json\` containing:
- \`erasure_requests\`: list of \`customer_id\` ints that MUST be physically unrecoverable.
- \`key_vault_active_keys\`: list of \`customer_id\` ints whose crypto-shredding DEK still exists in KMS/vault (only applies to encrypted files).
- \`storage_files\`: list of Parquet objects physically present on S3, each with:
  - \`path\` (str)
  - \`customer_ids\` (list[int]): raw customer IDs whose bytes physically exist in this Parquet file
  - \`encrypted_per_customer\` (bool): if \`True\`, a customer’s bytes in this file are only readable if their \`customer_id\` is still in \`key_vault_active_keys\`!
  - \`masked_by_deletion_vector\` (bool): \`True\` if the current snapshot hides rows via a MoR delete file/DV without rewriting the file
  - \`referenced_by_current_snapshot\` (bool)
  - \`referenced_by_old_snapshots\` (bool)

Implement \`audit_gdpr_compliance(state_path: str) -> dict\`:
For each requested \`customer_id\` in \`erasure_requests\`, inspect all \`storage_files\`:
- A file exposes \`cid\` if \`cid in f["customer_ids"]\` **AND** (\`not f["encrypted_per_customer"]\` OR \`cid in key_vault_active_keys\`).
- Classify each exposing file into the exact remediation action required:
  1. If \`f["encrypted_per_customer"]\` is \`True\` (meaning \`cid\` is still in \`key_vault_active_keys\`): add \`"shred_customer_key"\` to that customer’s actions.
  2. Else (unencrypted / shared-key Parquet file):
     - If \`f["referenced_by_current_snapshot"]\` is \`True\` and \`f["masked_by_deletion_vector"]\` is \`True\`: add \`"compact_and_expire"\` (MoR DV still leaves raw bytes in current file!).
     - Else if \`f["referenced_by_current_snapshot"]\` is \`True\` and \`not f["masked_by_deletion_vector"]\`: add \`"delete_and_expire"\` (row wasn’t even logically deleted yet!).
     - Else if \`f["referenced_by_old_snapshots"]\` is \`True\`: add \`"expire_snapshots"\` (file is only kept alive by old snapshots!).
     - Else (referenced by NEITHER current nor old snapshots): add \`"remove_orphan_files"\` (stray uncommitted orphan Parquet file on S3!).
- Return:
  - \`"compliant_customers"\`: sorted list of \`customer_id\`s with **zero** exposing files
  - \`"non_compliant"\`: dict mapping \`customer_id\` (int) -> sorted list of unique required remediation actions (only include non-compliant customers!)
  - \`"exposed_file_count"\`: int — count of **distinct** \`storage_files\` paths that currently expose at least one requested \`customer_id\`.`,
            files: {
              'data/gdpr_audit_state.json': JSON.stringify(
                {
                  erasure_requests: [101, 102, 103, 104, 105],
                  key_vault_active_keys: [104],
                  storage_files: [
                    {
                      path: 's3://lake/customers/part-01.parquet',
                      customer_ids: [101, 200],
                      encrypted_per_customer: false,
                      masked_by_deletion_vector: true,
                      referenced_by_current_snapshot: true,
                      referenced_by_old_snapshots: true,
                    },
                    {
                      path: 's3://lake/customers/part-02.parquet',
                      customer_ids: [102, 201],
                      encrypted_per_customer: false,
                      masked_by_deletion_vector: false,
                      referenced_by_current_snapshot: false,
                      referenced_by_old_snapshots: true,
                    },
                    {
                      path: 's3://lake/customers/orphan-99.parquet',
                      customer_ids: [102],
                      encrypted_per_customer: false,
                      masked_by_deletion_vector: false,
                      referenced_by_current_snapshot: false,
                      referenced_by_old_snapshots: false,
                    },
                    {
                      path: 's3://lake/customers/part-03-clean.parquet',
                      customer_ids: [200, 201],
                      encrypted_per_customer: false,
                      masked_by_deletion_vector: false,
                      referenced_by_current_snapshot: true,
                      referenced_by_old_snapshots: false,
                    },
                    {
                      path: 's3://lake/archive/kafka-seg-01.parquet',
                      customer_ids: [103, 104],
                      encrypted_per_customer: true,
                      masked_by_deletion_vector: false,
                      referenced_by_current_snapshot: true,
                      referenced_by_old_snapshots: true,
                    },
                    {
                      path: 's3://lake/customers/part-04.parquet',
                      customer_ids: [105],
                      encrypted_per_customer: false,
                      masked_by_deletion_vector: false,
                      referenced_by_current_snapshot: true,
                      referenced_by_old_snapshots: false,
                    },
                  ],
                },
                null,
                2
              ),
            },
            starter: `import json


def audit_gdpr_compliance(state_path: str) -> dict:
    # TODO: audit physical recoverability of every erasure_request customer across storage_files
    raise NotImplementedError
`,
            hints: [
              'Convert `key_vault_active_keys` to a `set` for O(1) lookup. Notice customer `103` is in `kafka-seg-01.parquet` (`encrypted_per_customer: true`), but `103` is NOT in `key_vault_active_keys` — so customer `103` IS already compliant via crypto-shredding!',
              'For each `cid` in `erasure_requests`, keep a `set` of actions. Loop over `storage_files`: skip if `cid not in f["customer_ids"]`, and skip if `f["encrypted_per_customer"] and cid not in active_keys`.',
              'Track `exposed_paths = set()` across all non-compliant exposures so `exposed_file_count = len(exposed_paths)` counts distinct files.',
            ],
            solution: `import json


def audit_gdpr_compliance(state_path: str) -> dict:
    with open(state_path, "r", encoding="utf-8") as f:
        state = json.load(f)

    active_keys = set(state["key_vault_active_keys"])
    storage_files = state["storage_files"]

    compliant_customers: list[int] = []
    non_compliant: dict[int, list[str]] = {}
    exposed_paths: set[str] = set()

    for cid in state["erasure_requests"]:
        actions: set[str] = set()
        for sf in storage_files:
            if cid not in sf["customer_ids"]:
                continue
            if sf["encrypted_per_customer"]:
                if cid not in active_keys:
                    continue  # crypto-shredded: ciphertext is permanently unrecoverable
                actions.add("shred_customer_key")
                exposed_paths.add(sf["path"])
            else:
                exposed_paths.add(sf["path"])
                if sf["referenced_by_current_snapshot"]:
                    if sf["masked_by_deletion_vector"]:
                        actions.add("compact_and_expire")
                    else:
                        actions.add("delete_and_expire")
                elif sf["referenced_by_old_snapshots"]:
                    actions.add("expire_snapshots")
                else:
                    actions.add("remove_orphan_files")

        if actions:
            non_compliant[cid] = sorted(actions)
        else:
            compliant_customers.append(cid)

    return {
        "compliant_customers": sorted(compliant_customers),
        "non_compliant": non_compliant,
        "exposed_file_count": len(exposed_paths),
    }
`,
            solutionExplanation: `Every real-world lakehouse GDPR failure mode shows up in this audit:
- **Customer 101:** Masked by an Iceberg Deletion Vector in \`part-01.parquet\`, but raw bytes remain on S3 → requires \`compact_and_expire\`.
- **Customer 102:** Deleted from the current snapshot, yet STILL recoverable in BOTH an unexpired snapshot (\`part-02.parquet\`) AND an orphan file (\`orphan-99.parquet\`) → requires \`["expire_snapshots", "remove_orphan_files"]\`.
- **Customer 103:** Present only in \`kafka-seg-01.parquet\` encrypted per-customer, and their key was already shredded → **100% GDPR compliant** without rewriting the archive!
- **Customer 104:** Still has an active key in \`key_vault_active_keys\` → \`shred_customer_key\`.
- **Customer 105:** Still live in \`part-04.parquet\` → \`delete_and_expire\`.`,
            tests: [
              {
                name: 'identifies crypto-shredded compliant customer and exact remediation per non-compliant customer',
                code: `res = audit_gdpr_compliance("data/gdpr_audit_state.json")
assert res["compliant_customers"] == [103], f"Expected [103], got {res['compliant_customers']}"
assert res["non_compliant"] == {
    101: ["compact_and_expire"],
    102: ["expire_snapshots", "remove_orphan_files"],
    104: ["shred_customer_key"],
    105: ["delete_and_expire"],
}, f"Unexpected non_compliant map: {res['non_compliant']}"`,
              },
              {
                name: 'counts distinct exposed storage files accurately',
                code: `res = audit_gdpr_compliance("data/gdpr_audit_state.json")
assert res["exposed_file_count"] == 5, f"Expected 5 exposed files, got {res['exposed_file_count']}"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Running `DELETE FROM` on a lakehouse table for GDPR compliance and forgetting to compact delete files, expire snapshots, and purge orphan files.',
        'Using `sslmode=require` instead of `sslmode=verify-full` for production PostgreSQL connections, leaving connections exposed to MITM certificate spoofing.',
        'Enabling SSE-KMS on high-throughput S3 data lake buckets without enabling S3 Bucket Keys, causing massive unexpected KMS API bills.',
      ],
      troubleshooting: [
        {
          problem: 'AWS KMS returns `AccessDeniedException` when an Iceberg/Spark role tries to read an SSE-KMS encrypted S3 bucket, even though the IAM role has `s3:GetObject`.',
          fix: 'SSE-KMS enforces *dual* authorization: the IAM role must have BOTH `s3:GetObject` on the bucket AND `kms:Decrypt` (plus `kms:GenerateDataKey` for writes) granted on the KMS Key Policy.',
        },
        {
          problem: 'GDPR erasure pipeline times out rewriting a 20 TB unpartitioned table every day.',
          fix: 'Batch erasure requests weekly (within the 30-day statutory SLA), cluster/partition the PII dimension table cleanly (e.g., separate PII into a compact `customers_pii` lookup table joined by surrogate key), or adopt per-customer crypto-shredding.',
        },
      ],
      references: [
        {
          title: 'AWS KMS Cryptographic Details & Envelope Encryption',
          url: 'https://docs.aws.amazon.com/kms/latest/developerguide/concepts.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Amazon S3 Bucket Keys (Reducing KMS Costs)',
          url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/bucket-key.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'PostgreSQL Documentation — SSL Support & sslmode Verification',
          url: 'https://www.postgresql.org/docs/current/libpq-ssl.html',
          publisher: 'PostgreSQL Global Development Group',
        },
      ],
    },
    m3L4CatalogSharing,
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p8-m3-q1',
      prompt: 'When does Attribute-Based Access Control (ABAC) significantly outperform pure Role-Based Access Control (RBAC)?',
      options: [
        'When a company has only 2 users and 1 table.',
        'When access depends on combinations of user attributes (region, department, clearance) and resource classification tags, preventing hundreds of static roles ("role explosion").',
        'When you want to disable auditing.',
        'When every user needs `SUPERUSER` privileges.',
      ],
      answer: 1,
      explanation:
        'ABAC evaluates policies dynamically against user and resource tags (such as `region` and `PII` classification), replacing combinatorial role explosion with a handful of declarative policies.',
      tags: ['rbac', 'abac'],
    },
    {
      kind: 'mcq',
      id: 'p8-m3-q2',
      prompt: 'Which OpenLineage lifecycle event types represent normal execution start and successful finish?',
      options: [
        '`OPEN` and `CLOSE`',
        '`START` and `COMPLETE`',
        '`BEGIN` and `COMMIT`',
        '`INIT` and `SUCCESS`',
      ],
      answer: 1,
      explanation:
        'OpenLineage RunEvents use standard lifecycle states: `START`, `RUNNING`, `COMPLETE`, `FAIL`, `ABORT`, and `OTHER`.',
      tags: ['openlineage'],
    },
    {
      kind: 'truefalse',
      id: 'p8-m3-q3',
      prompt:
        'In PostgreSQL, once `ALTER TABLE t ENABLE ROW LEVEL SECURITY;` is executed, non-owner non-superuser roles see ALL rows by default until a restrictive policy is added.',
      answer: false,
      explanation:
        'False! PostgreSQL RLS is **default-deny**: once enabled, non-owner non-superuser roles see ZERO rows until at least one matching permissive policy grants access.',
      tags: ['postgres-rls'],
    },
    {
      kind: 'mcq',
      id: 'p8-m3-q4',
      prompt: 'What is the difference between `USING` and `WITH CHECK` in a PostgreSQL Row-Level Security policy?',
      options: [
        '`USING` applies only to indexes; `WITH CHECK` applies only to views.',
        '`USING` filters existing rows visible to `SELECT`/`UPDATE`/`DELETE`; `WITH CHECK` validates new or updated rows written by `INSERT`/`UPDATE`.',
        '`WITH CHECK` disables RLS for superusers.',
        'They are identical synonyms.',
      ],
      answer: 1,
      explanation:
        '`USING` controls which existing rows can be read or targeted; `WITH CHECK` ensures newly inserted or modified rows satisfy the tenant/security invariant.',
      tags: ['postgres-rls'],
    },
    {
      kind: 'mcq',
      id: 'p8-m3-q5',
      prompt: 'Why should multi-tenant web applications behind PgBouncer (transaction pooling) set tenant context via `set_config(\'app.tenant_id\', $1, true)` instead of session-level `SET app.tenant_id = ...`?',
      options: [
        'Session-level `SET` does not work inside PostgreSQL 17.',
        'Setting `is_local = true` scopes the variable strictly to the current transaction, preventing Tenant A’s context from leaking onto Tenant B’s request on a reused pooled connection.',
        '`set_config` encrypts the variable using AWS KMS.',
        'PgBouncer refuses all queries unless `is_local = false`.',
      ],
      answer: 1,
      explanation:
        'In transaction pooling, the same backend connection serves different clients on consecutive transactions. Transaction-local (`SET LOCAL` / `is_local = true`) guarantees the setting resets automatically when the transaction ends.',
      tags: ['postgres-rls', 'multi-tenant'],
    },
    {
      kind: 'fill',
      id: 'p8-m3-q6',
      prompt:
        'In PostgreSQL RLS, policies declared `AS ___` are combined using logical `AND`, making them ideal for mandatory global guardrails such as hiding GDPR-erased records from all roles.',
      answers: [['RESTRICTIVE', 'restrictive']],
      explanation:
        'RESTRICTIVE policies are AND-ed with permissive policies, ensuring no permissive policy can accidentally expose rows excluded by the restrictive guardrail.',
      tags: ['postgres-rls'],
    },
    {
      kind: 'mcq',
      id: 'p8-m3-q7',
      prompt: 'Why does duplicating tables (`customers_masked`, `customers_emea`, `customers_apac`) represent an anti-pattern compared to dynamic column masking and RLS?',
      options: [
        'PostgreSQL does not allow creating more than 5 tables.',
        'Duplicating tables multiplies storage and ETL costs, creates stale drift between copies, and increases the blast radius of unmanaged PII copies.',
        'Dynamic masking is slower than scanning 5 separate copies.',
        'Views cannot read from PostgreSQL tables.',
      ],
      answer: 1,
      explanation:
        'Dynamic column masking and RLS enforce security at query time on a single canonical table, avoiding duplicated PII copies, schema drift, and extra storage/maintenance pipelines.',
      tags: ['column-masking', 'data-governance'],
    },
    {
      kind: 'mcq',
      id: 'p8-m3-q8',
      prompt: 'Which PostgreSQL `sslmode` protects against BOTH passive eavesdropping AND active man-in-the-middle server spoofing?',
      options: [
        '`sslmode=prefer`',
        '`sslmode=require`',
        '`sslmode=verify-full`',
        '`sslmode=allow`',
      ],
      answer: 2,
      explanation:
        '`sslmode=verify-full` enforces TLS encryption, validates the server certificate chain against a trusted CA, AND verifies the server hostname matches the certificate.',
      tags: ['encryption-transit'],
    },
    {
      kind: 'mcq',
      id: 'p8-m3-q9',
      prompt: 'In KMS Envelope Encryption, what is the role of the Data Encryption Key (DEK) vs. the Key Encryption Key (KEK)?',
      options: [
        'The KEK encrypts gigabytes of Parquet directly inside the HSM; the DEK is stored in plaintext in Git.',
        'The DEK encrypts the actual data file quickly via AES-256; the HSM-protected KEK encrypts (wraps) the DEK and never leaves KMS.',
        'The DEK is only used for TLS in transit.',
        'They are identical copies of the same RSA public key.',
      ],
      answer: 1,
      explanation:
        'Envelope encryption encrypts large data locally with a unique DEK, wraps that tiny DEK with the master KEK inside KMS HSMs, and discards the plaintext DEK from memory.',
      tags: ['kms-encryption'],
    },
    {
      kind: 'mcq',
      id: 'p8-m3-q10',
      prompt: 'How does Crypto-Shredding satisfy GDPR "Right to be Forgotten" across immutable backups and Kafka archives without rewriting terabytes of files?',
      options: [
        'By renaming the S3 bucket.',
        'By encrypting each data subject’s PII with a unique per-subject DEK and permanently deleting that subject’s key upon erasure request, rendering all historical copies unrecoverable ciphertext.',
        'By setting file permissions to `chmod 000`.',
        'By compressing Parquet files with `zstd`.',
      ],
      answer: 1,
      explanation:
        'Deleting the subject’s unique encryption key mathematically destroys access to every historical copy of their encrypted PII across snapshots, backups, and Kafka archives.',
      tags: ['gdpr-erasure', 'crypto-shredding'],
    },
    {
      kind: 'truefalse',
      id: 'p8-m3-q11',
      prompt:
        'Enabling S3 Object Lock (WORM — Write-Once-Read-Many) on a centralized security audit bucket prevents even compromised application roles from altering or deleting historical access logs.',
      answer: true,
      explanation:
        'True. WORM compliance locks guarantee immutable, non-repudiable audit trails required by SOC 2, HIPAA, and financial regulators.',
      tags: ['security-auditing'],
    },
    {
      kind: 'fill',
      id: 'p8-m3-q12',
      prompt:
        'When reading an SSE-KMS encrypted S3 bucket from Spark or Trino, an IAM role needs BOTH `s3:GetObject` on the bucket and `kms:___` on the KMS key policy.',
      answers: [['Decrypt', 'decrypt']],
      explanation:
        'SSE-KMS enforces separation of duties: reading encrypted objects requires `kms:Decrypt` permission in addition to `s3:GetObject`.',
      tags: ['kms-encryption', 'iam'],
    },
    {
      kind: 'mcq',
      id: 'p8-m3-q13',
      prompt:
        'Northstar considers refreshing a full 2 TB shipment history to a partner on another cloud every day, instead of sharing it zero-copy. At about $0.02 per GB of cross-cloud egress, what does the full daily refresh cost in transfer per 30-day month, and what is the zero-copy alternative\'s transfer cost driven by?',
      options: [
        'About $12 per month; zero-copy transfer is driven by how many tables the share contains',
        'About $1,200 per month (2,000 GB x 30 x $0.02); zero-copy transfer is driven only by the bytes the consumer actually reads',
        'About $1,200 per month; zero-copy sharing costs the same because the data still moves in full',
        'Nothing, because egress is only charged for uploads',
      ],
      answer: 1,
      explanation:
        '2 TB is roughly 2,000 GB; 2,000 x 30 x $0.02 = $1,200. A zero-copy share moves only what the consumer queries (for example about 100 GB a month = about $2), plus the consumer\'s own compute. The other options miscalculate or ignore that reads, not table count, drive the cost.',
      tags: ['data-sharing', 'finops', 'egress'],
    },
    {
      kind: 'mcq',
      id: 'p8-m3-q14',
      prompt:
        'An Iceberg table is registered in two catalogs, and both Spark jobs (one per catalog) commit to it. Occasionally one team\'s commit overwrites the other\'s. What is the right fix?',
      options: [
        'Increase the snapshot retention period',
        'Declare one catalog the single system of record for writes and make the other a read-only federated view',
        'Convert the table to CSV so the writers never conflict',
        'Give both teams the same S3 access key',
      ],
      answer: 1,
      explanation:
        'Atomic commits depend on one place holding the metadata pointer. Two writers through two catalogs bypass each other\'s concurrency control. Federation is for reads; writes need one owner.',
      tags: ['catalog-federation', 'iceberg-rest'],
    },
    {
      kind: 'truefalse',
      id: 'p8-m3-q15',
      prompt:
        'After you remove a recipient from a Delta Sharing share, pre-signed file URLs that were already issued to them stop working at the same instant.',
      answer: false,
      explanation:
        'False. A pre-signed URL stays valid until it expires, so there is a revocation window equal to the URL lifetime. Keep that lifetime short (minutes to an hour) and test revocation with a negative check.',
      tags: ['data-sharing', 'revocation'],
    },
  ],
  assignment: {
    title: 'Module 3 Lab: RESTRICTIVE GDPR Guardrail + Immutable Access Audit Trigger',
    md: `Combine PostgreSQL **RESTRICTIVE Row-Level Security** with an **immutable compliance audit trigger**:
1. Prevent **all** analytical roles (\`regional_analyst\` AND \`global_auditor\`) from ever viewing rows marked \`gdpr_erased = true\` using a single \`AS RESTRICTIVE\` policy (so even \`global_auditor\`’s \`USING (true)\` permissive policy cannot accidentally leak erased subjects!).
2. Automatically write an immutable audit entry into \`erasure_audit_log\` whenever a customer row’s \`gdpr_erased\` flag flips from \`false\` to \`true\`.`,
    exercise: {
      kind: 'sql',
      id: 'p8-m3-assign-ex1',
      title: 'RESTRICTIVE GDPR RLS Policy & Erasure Audit Log Trigger',
      difficulty: 'advanced',
      tags: ['postgres-rls', 'gdpr-erasure', 'security-auditing'],
      datasets: [],
      setup: `
CREATE TABLE customer_profiles (
  customer_id integer PRIMARY KEY,
  region      text NOT NULL,
  email       text NOT NULL,
  gdpr_erased boolean NOT NULL DEFAULT false
);
INSERT INTO customer_profiles VALUES
  (1, 'EMEA', 'anna@eu.example', false),
  (2, 'EMEA', 'bruno@eu.example', true),
  (3, 'APAC', 'chen@ap.example', false),
  (4, 'NA',   'dana@us.example', false);

CREATE TABLE erasure_audit_log (
  audit_id    serial PRIMARY KEY,
  customer_id integer NOT NULL,
  erased_at   timestamptz NOT NULL DEFAULT now()
);

CREATE ROLE regional_analyst NOLOGIN;
CREATE ROLE global_auditor NOLOGIN;
GRANT SELECT ON customer_profiles TO regional_analyst, global_auditor;

ALTER TABLE customer_profiles ENABLE ROW LEVEL SECURITY;
-- Existing permissive policies (already in place):
CREATE POLICY p_analyst ON customer_profiles FOR SELECT TO regional_analyst
  USING (region = current_setting('app.region', true));
CREATE POLICY p_auditor ON customer_profiles FOR SELECT TO global_auditor
  USING (true);

CREATE FUNCTION _count_profiles_as(p_role text, p_region text DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE v_cnt integer;
BEGIN
  PERFORM set_config('app.region', COALESCE(p_region, ''), true);
  EXECUTE 'SET LOCAL ROLE ' || quote_ident(p_role);
  SELECT count(*)::integer INTO v_cnt FROM customer_profiles;
  RESET ROLE;
  RETURN v_cnt;
END;
$$;
`,
      prompt: `\`customer_profiles\` already has RLS enabled and two **permissive** \`SELECT\` policies (\`p_analyst\` and \`p_auditor\`). Right now, \`global_auditor\` sees all 4 rows — including \`customer_id = 2\` who has \`gdpr_erased = true\` — and \`regional_analyst\` in \`EMEA\` sees 2 rows instead of 1!

Write PostgreSQL SQL to:
1. Create a **\`RESTRICTIVE\`** \`SELECT\` policy named \`block_gdpr_erased\` on \`customer_profiles\` (applying to \`PUBLIC\`) requiring \`gdpr_erased = false\`.
2. Create a trigger function \`log_gdpr_erasure()\` and an \`AFTER UPDATE\` trigger \`trg_log_gdpr_erasure\` on \`customer_profiles\` that inserts \`(NEW.customer_id)\` into \`erasure_audit_log\` whenever \`OLD.gdpr_erased = false AND NEW.gdpr_erased = true\`.
3. Execute an \`UPDATE\` marking \`customer_id = 3\` as \`gdpr_erased = true\` to trigger the audit log and verify both roles immediately lose visibility of customer 3!`,
      starter: `-- 1. Add AS RESTRICTIVE SELECT policy block_gdpr_erased ON customer_profiles

-- 2. Create trigger function log_gdpr_erasure() and AFTER UPDATE trigger trg_log_gdpr_erasure

-- 3. Mark customer_id = 3 as gdpr_erased = true
`,
      hints: [
        'Use `CREATE POLICY block_gdpr_erased ON customer_profiles AS RESTRICTIVE FOR SELECT TO PUBLIC USING (gdpr_erased = false);`.',
        'In PL/pgSQL trigger function: `IF OLD.gdpr_erased = false AND NEW.gdpr_erased = true THEN INSERT INTO erasure_audit_log (customer_id) VALUES (NEW.customer_id); END IF; RETURN NEW;`.',
        'Attach it with `CREATE TRIGGER trg_log_gdpr_erasure AFTER UPDATE ON customer_profiles FOR EACH ROW EXECUTE FUNCTION log_gdpr_erasure();`, then run `UPDATE customer_profiles SET gdpr_erased = true WHERE customer_id = 3;`.',
      ],
      solution: `CREATE POLICY block_gdpr_erased ON customer_profiles
  AS RESTRICTIVE
  FOR SELECT
  TO PUBLIC
  USING (gdpr_erased = false);

CREATE FUNCTION log_gdpr_erasure() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.gdpr_erased = false AND NEW.gdpr_erased = true THEN
    INSERT INTO erasure_audit_log (customer_id) VALUES (NEW.customer_id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_log_gdpr_erasure
  AFTER UPDATE ON customer_profiles
  FOR EACH ROW
  EXECUTE FUNCTION log_gdpr_erasure();

UPDATE customer_profiles
SET gdpr_erased = true
WHERE customer_id = 3;`,
      solutionExplanation: `A single \`AS RESTRICTIVE\` policy acts as a mandatory AND-gate across **every** permissive policy — immediately blocking erased customers (2 and 3) for both \`regional_analyst\` and \`global_auditor\` without editing existing role policies. Meanwhile, the \`AFTER UPDATE\` trigger automatically builds an immutable erasure audit trail whenever a subject transitions to \`gdpr_erased = true\`.`,
      checks: [
        {
          type: 'assert',
          name: 'RESTRICTIVE policy block_gdpr_erased exists',
          query: `SELECT permissive = 'RESTRICTIVE' FROM pg_policies WHERE tablename = 'customer_profiles' AND policyname = 'block_gdpr_erased'`,
          equals: true,
        },
        {
          type: 'assert',
          name: 'global_auditor sees only the 2 non-erased customers (1 and 4)',
          query: `SELECT _count_profiles_as('global_auditor', NULL)`,
          equals: 2,
        },
        {
          type: 'assert',
          name: 'EMEA analyst sees only 1 non-erased EMEA customer',
          query: `SELECT _count_profiles_as('regional_analyst', 'EMEA')`,
          equals: 1,
        },
        {
          type: 'assert',
          name: 'APAC analyst sees 0 rows after customer 3 is erased',
          query: `SELECT _count_profiles_as('regional_analyst', 'APAC')`,
          equals: 0,
        },
        {
          type: 'assert',
          name: 'erasure_audit_log captured customer_id = 3 via trigger',
          query: `SELECT count(*)::int = 1 AND min(customer_id) = 3 FROM erasure_audit_log`,
          equals: true,
        },
      ],
    },
  },
};
