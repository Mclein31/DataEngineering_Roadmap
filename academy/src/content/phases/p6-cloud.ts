import type { Phase } from '../types';
import { m1CloudFundamentals } from './p6/m1-cloud-fundamentals';
import { m2AwsDataEngineering } from './p6/m2-aws-data-engineering';
import { m3GcpDataEngineering } from './p6/m3-gcp-data-engineering';
import { m4AzureFabricChoice } from './p6/m4-azure-fabric-choice';

const phase: Phase = {
  id: 'p6-cloud',
  number: 6,
  title: 'Cloud Computing & Cloud Data Engineering',
  tagline:
    'Design secure, cost-controlled cloud data platforms across AWS, Google Cloud, and Microsoft Azure / Fabric — starting with zero-spend local emulation and free sandboxes.',
  description: `Modern data engineering lives in the cloud, yet most beginners either avoid cloud services out of fear of surprise invoices or memorize vendor buzzwords without understanding the shared architectural primitives underneath.

In **Phase 6**, you build cloud fluency from the ground up — starting with **cost control, least-privilege IAM, KMS/CMEK encryption, and VPC networking FIRST** before provisioning a single cloud resource. You will master **Amazon Web Services** (S3 lakehouse layouts, Glue, Athena, Redshift Serverless, Lambda, Kinesis/Data Firehose, DMS/MSK, EMR Serverless, Step Functions/MWAA, Lake Formation/CloudTrail/Macie, plus LocalStack Hobby & RustFS/Garage local practice), **Google Cloud Platform** (Cloud Storage, IAM, BigQuery architecture/editions/partitioning/clustering using the zero-credit-card BigQuery Sandbox & Google Skills, Pub/Sub, Datastream CDC, Dataflow/Apache Beam, Dataproc, Cloud Composer, GCP database selection, and Dataplex/DLP governance), **Microsoft Azure & Microsoft Fabric** (ADLS Gen2, Data Factory, Synapse vs. Fabric positioning, OneLake, Eventhouse/KQL, Mirroring, Direct Lake, and Azure Databricks), and **Snowflake** (Virtual Warehouses, micro-partitions, and Apache Iceberg tables). You finish by comparing all platforms quantitatively and designing open-format, low-lock-in architectures.`,
  objectives: [
    'Evaluate IaaS, PaaS, SaaS, and serverless trade-offs alongside Regions, Availability Zones, data gravity, and the Shared Responsibility Model.',
    'Implement least-privilege IAM policies with short-lived roles, KMS/CMEK envelope encryption, private VPC routing with zero-cost S3 Gateway Endpoints, and day-one FinOps cost guardrails.',
    'Architect end-to-end AWS data pipelines centered on S3, Glue Data Catalog, Athena, Redshift Serverless, Lambda, Kinesis/Data Firehose, DMS/MSK, EMR Serverless, Step Functions, and Lake Formation — practicing locally at $0 with LocalStack Hobby, RustFS, or Garage.',
    'Optimize Google Cloud BigQuery workloads (On-Demand vs. Editions slots, Logical vs. Physical storage, partitioning, clustering) and design Pub/Sub, Datastream, Dataflow (Apache Beam), Dataproc, and Dataplex pipelines.',
    'Navigate Microsoft Azure, Microsoft Fabric (OneLake, Lakehouse, Data Warehouse, Eventhouse/KQL, Mirroring, Direct Lake, DP-700), Azure Databricks (Auto Loader, Lakeflow, DABs), and Snowflake (Virtual Warehouses, micro-partitions, Iceberg) — choosing the right platform for any business context.',
  ],
  prerequisites: [
    'p1-foundations',
    'p2-python',
    'p3-sql-databases',
    'p4-de-fundamentals',
    'p5-big-data',
  ],
  estimatedHours: 50,
  modules: [
    m1CloudFundamentals,
    m2AwsDataEngineering,
    m3GcpDataEngineering,
    m4AzureFabricChoice,
  ],
  requiredProjects: [
    'cloud-warehouse',
    'aws-e2e-pipeline',
    'gcp-analytics-pipeline',
  ],
  exam: {
    minutes: 75,
    passPercent: 70,
    questions: [
      {
        kind: 'mcq',
        id: 'p6-exam-q1',
        prompt:
          'ShopFlow processes a bursty 40-minute nightly ETL job and zero batch compute during the remaining 23 hours. Why is a serverless batch engine (EMR Serverless / Glue / Dataproc Serverless) usually far cheaper than an always-on IaaS VM even when its per-hour unit rate is 50% higher?',
        options: [
          'Serverless compute is always free under every cloud provider’s Always Free tier.',
          'Serverless compute scales to zero when idle (~30 billed hours/month vs. 730 billed hours/month for an always-on VM), eliminating >95% of idle waste.',
          'Always-on VMs cannot read Parquet files from object storage.',
          'Serverless engines eliminate all object storage charges.',
        ],
        answer: 1,
        explanation:
          'Utilization drives TCO: paying 1.5x per active hour for 30 hours/month costs a tiny fraction of paying 1.0x per hour for 730 hours/month.',
        tags: ['cloud-service-models', 'cloud-cost-control'],
      },
      {
        kind: 'truefalse',
        id: 'p6-exam-q2',
        prompt:
          'Amazon S3’s 99.999999999% (11 nines) durability guarantees that your Parquet files cannot be lost if an engineer accidentally runs `aws s3 rm --recursive` with an over-privileged IAM role.',
        answer: false,
        explanation:
          'False. S3 durability protects against physical hardware failures across facilities, NOT accidental or malicious API deletions. Under the Shared Responsibility Model, protecting against logical deletion requires Versioning, Object Lock, least-privilege IAM, and backups.',
        tags: ['shared-responsibility', 'aws-s3'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q3',
        prompt:
          'An AWS IAM principal has Policy A (`Allow` on `s3:*` for `arn:aws:s3:::shopflow-*/*`) and Policy B (`Deny` on `s3:GetObject` for `arn:aws:s3:::shopflow-pii/*`). What is the result when the principal calls `s3:GetObject` on `arn:aws:s3:::shopflow-pii/customers.parquet`?',
        options: [
          'Allowed, because Policy A was attached first.',
          'Allowed, because `s3:*` is broader than `s3:GetObject`.',
          'Denied, because Explicit Deny ALWAYS overrides any Explicit Allow.',
          'Prompted for root MFA approval.',
        ],
        answer: 2,
        explanation:
          'Cloud IAM evaluates Explicit Deny > Explicit Allow > Implicit Deny across all applicable policies regardless of attachment order.',
        tags: ['iam-evaluation', 'cloud-security'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q4',
        prompt:
          'Private-subnet Spark workers on AWS read and write 20 TB/month to Amazon S3 in the same Region. Adding an S3 Gateway VPC Endpoint to the private subnet route table reduces the NAT Gateway data-processing fee ($0.045/GB) on that S3 traffic by how much?',
        options: [
          '$0 — same-region S3 traffic never passes through NAT Gateways.',
          '$900/month ($0.045/GB × 20,000 GB), because S3 Gateway Endpoints carry $0 hourly and $0 per-GB charges.',
          '$200/month ($0.01/GB cross-AZ rate).',
          '$1,800/month ($0.09/GB internet egress rate).',
        ],
        answer: 1,
        explanation:
          'Without a Gateway Endpoint, private-subnet S3 traffic routes through the NAT Gateway at $0.045/GB ($900 for 20 TB). An S3 Gateway Endpoint routes traffic over the private AWS backbone at $0/hr and $0/GB.',
        tags: ['vpc-networking', 's3-gateway-endpoint', 'cloud-cost-control'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q5',
        prompt:
          'How did AWS overhaul its Free Tier for new accounts created on or after July 15, 2025?',
        options: [
          'AWS eliminated all free trials and requires a $500 upfront deposit.',
          'AWS replaced legacy 12-month fixed caps with up to $200 in credits valid for 6 months ($100 at signup + up to $100 via guided tasks), paired with a choice between a zero-billing Free Plan and a full-access Paid Plan.',
          'AWS made Amazon Redshift and EMR clusters free forever.',
          'AWS merged its Free Tier with Google Cloud BigQuery Sandbox.',
        ],
        answer: 1,
        explanation:
          'New AWS accounts receive up to $200 in credits for 6 months and choose between the Free Plan (zero accidental billing, eligible services only) and the Paid Plan (all services, PAYG after credits). Over 30 Always Free services remain active.',
        tags: ['aws-free-tier', 'cloud-cost-control'],
      },
      {
        kind: 'fill',
        id: 'p6-exam-q6',
        prompt:
          'To prevent failed Spark or SDK uploads from silently accumulating invisible S3 Standard storage charges forever, add an `___` rule to your S3 Lifecycle configuration (typically after 7 days).',
        answers: [['abortincompletemultipartupload', 'abort incomplete multipart upload', 'abort incomplete multipart uploads']],
        explanation:
          'Incomplete multipart uploads occupy hidden storage billed at full S3 Standard rates until explicitly aborted by an `AbortIncompleteMultipartUpload` lifecycle rule.',
        tags: ['aws-s3', 's3-lifecycle'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q7',
        prompt:
          'Why should you NOT partition an S3 / Athena Parquet table by `order_id` or `user_id`?',
        options: [
          'Athena does not support integer partition columns.',
          'High-cardinality partition keys create millions of tiny files and Glue Catalog partitions, ruining query planning latency and inflating S3 LIST costs.',
          'S3 forbids more than 100 objects per bucket.',
          'Parquet cannot compress integer columns.',
        ],
        answer: 1,
        explanation:
          'Partitioning should use coarse, low-to-medium cardinality keys (typically date `year/month/day`); high-cardinality keys cause metadata explosion and tiny-file overhead.',
        tags: ['s3-partitioning', 'aws-athena'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q8',
        prompt:
          'Which AWS service delivers streaming JSON clickstream data directly to Amazon S3 as Parquet or Apache Iceberg files with zero shard provisioning and no 365-day replay retention?',
        options: [
          'Amazon Kinesis Data Streams (Provisioned)',
          'Amazon Data Firehose (formerly Kinesis Data Firehose)',
          'Amazon RDS Read Replica',
          'AWS CloudTrail',
        ],
        answer: 1,
        explanation:
          'Amazon Data Firehose is a fully serverless, zero-replay delivery stream with built-in JSON-to-Parquet/ORC conversion and direct S3/Iceberg/Redshift loading.',
        tags: ['aws-firehose', 'aws-kinesis'],
      },
      {
        kind: 'truefalse',
        id: 'p6-exam-q9',
        prompt:
          'Amazon Redshift Serverless bills RPU compute per second (starting at a 4 RPU minimum base capacity) only when queries are actively running, dropping compute charges to $0 when idle.',
        answer: true,
        explanation:
          'True. Redshift Serverless supports a 4 RPU minimum base capacity (64 GB RAM) billed per active second (60-second minimum) with $0 idle compute billing while Managed Storage is billed separately.',
        tags: ['aws-redshift', 'aws-pricing'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q10',
        prompt:
          'Which AWS compute service is best suited for a 90-second Python script triggered every time a new 5 MB CSV lands in an S3 bucket?',
        options: [
          'A permanent 10-node Amazon EMR cluster.',
          'AWS Lambda triggered by an S3 ObjectCreated event notification.',
          'Amazon Redshift Serverless 64-RPU workgroup.',
          'Self-managed Apache Spark on EC2.',
        ],
        answer: 1,
        explanation:
          'Lightweight, event-driven micro-ETL well under the 15-minute / 10 GB RAM ceiling is AWS Lambda’s exact sweet spot (and fits easily within the 1M requests/month Always Free tier).',
        tags: ['aws-lambda', 'aws-architecture'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q11',
        prompt:
          'Which statement about the Google Cloud BigQuery Sandbox is TRUE?',
        options: [
          'It requires entering a valid corporate credit card before running your first query.',
          'It requires NO credit card, includes 1 TiB of query processing and 10 GiB of active storage per month free, and applies a 60-day default table expiration.',
          'It disables SQL window functions and CTEs.',
          'It only works on Google-manufactured Chromebooks.',
        ],
        answer: 1,
        explanation:
          'BigQuery Sandbox lets anyone run real cloud SQL with zero credit card and full GoogleSQL syntax within the Always Free tier (1 TiB/mo queries, 10 GiB storage, 60-day table expiration, no streaming inserts).',
        tags: ['bigquery-sandbox', 'gcp-bigquery'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q12',
        prompt:
          'In BigQuery, your 15 TiB table is partitioned by `order_date` and clustered by `(country, category)`. An analyst runs `SELECT order_id, amount FROM fct_orders WHERE FORMAT_DATE(\'%Y-%m\', order_date) = \'2026-03\' AND country = \'US\'`. What happens to partition pruning?',
        options: [
          'BigQuery prunes cleanly to March 2026 because `FORMAT_DATE` is deterministic.',
          'Partition pruning is DISABLED because `order_date` is wrapped in a function; rewrite it as `order_date >= DATE \'2026-03-01\' AND order_date < DATE \'2026-04-01\'`.',
          'BigQuery rejects the query automatically unless clustering is turned off.',
          'The query becomes free because of `country = \'US\'`.',
        ],
        answer: 1,
        explanation:
          'Wrapping a partition column in a function (`FORMAT_DATE`, `EXTRACT`, `CAST`) prevents the query planner from pruning partitions statically, scanning the entire 15 TiB table.',
        tags: ['bigquery-partitioning', 'bigquery-sql-dialect'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q13',
        prompt:
          'When is switching a BigQuery dataset from Logical (uncompressed) to Physical (compressed) storage billing mathematically cheaper?',
        options: [
          'Whenever the dataset has fewer than 10 rows.',
          'Whenever the dataset’s effective compression ratio exceeds 2:1 (after accounting for Time Travel and Fail-Safe bytes), because Physical costs ~2x per GiB compared to Logical.',
          'Never — Physical storage is always twice as expensive.',
          'Only when using BigQuery Sandbox.',
        ],
        answer: 1,
        explanation:
          'Active Physical (~$0.04/GiB) is 2x the Active Logical rate (~$0.02/GiB), so any stable analytical table compressing better than 2:1 (commonly 4:1 to 10:1 in Capacitor) saves significantly under Physical billing.',
        tags: ['bigquery-pricing', 'cloud-cost-control'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q14',
        prompt:
          'In Apache Beam / Google Cloud Dataflow, what happens to an event whose Event Time belongs to window `[10:00, 10:05)` when it arrives after `watermark > 10:05 + allowed_lateness`?',
        options: [
          'The pipeline automatically restarts from day 1.',
          'The event is classified as droppably late (excluded from the window aggregate, or routed to a dead-letter side output if configured).',
          'Beam rewrites its Event Time to equal Processing Time silently.',
          'Pub/Sub permanently deletes the topic.',
        ],
        answer: 1,
        explanation:
          'Allowed Lateness bounds how long window state is retained past the watermark; events arriving beyond `win_end + allowed_lateness` are dropped (or side-outputted) so streaming memory stays bounded.',
        tags: ['apache-beam', 'gcp-dataflow'],
      },
      {
        kind: 'truefalse',
        id: 'p6-exam-q15',
        prompt:
          'Leaving a minimal Cloud Composer (managed Apache Airflow) environment running idle in a personal GCP project is nearly free (under $5/month).',
        answer: false,
        explanation:
          'False! Cloud Composer maintains an always-on GKE + Cloud SQL footprint costing roughly $300–$400/month minimum with no Always Free tier. Use local Docker Airflow, BigQuery Scheduled Queries, or Cloud Workflows for lean personal projects.',
        tags: ['gcp-composer', 'cloud-cost-control'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q16',
        prompt:
          'Why does ADLS Gen2 require Hierarchical Namespace (HNS) for high-performance Apache Spark and Delta Lake workloads on Azure?',
        options: [
          'Without HNS, renaming or deleting a directory of thousands of Parquet files forces slow object-by-object copies/deletes instead of atomic O(1) directory operations.',
          'HNS is required to connect Power BI to SQL Server.',
          'HNS replaces Azure Entra ID authentication.',
          'Standard Blob Storage cannot store `.parquet` files at all.',
        ],
        answer: 0,
        explanation:
          'Hierarchical Namespace turns flat Blob Storage into a true hierarchical filesystem with atomic directory renames/deletes and POSIX directory ACLs.',
        tags: ['azure-adls'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q17',
        prompt:
          'Which statement accurately describes Microsoft’s current positioning of Microsoft Fabric vs. Azure Synapse Analytics?',
        options: [
          'Azure Synapse Analytics replaced Microsoft Fabric as the flagship SaaS platform.',
          'Microsoft Fabric (SaaS) is Microsoft’s strategic flagship for all new analytics workloads (OneLake + unified F-SKU capacity + DP-700 certification), while Azure Synapse Analytics (PaaS) is maintained for existing enterprise deployments and specialized infra control.',
          'Microsoft Fabric cannot read Delta Lake tables.',
          'Azure Synapse Serverless SQL is the only Microsoft tool that works with Power BI.',
        ],
        answer: 1,
        explanation:
          'Microsoft guides all greenfield analytics investments to Microsoft Fabric (SaaS) while continuing support for existing Synapse Analytics (PaaS) workloads.',
        tags: ['microsoft-fabric', 'azure-synapse'],
      },
      {
        kind: 'fill',
        id: 'p6-exam-q18',
        prompt:
          'Inside Microsoft Fabric’s OneLake, zero-copy virtual pointers that reference existing data in Amazon S3, Google Cloud Storage, or external ADLS Gen2 accounts without duplicating files are called OneLake ___.',
        answers: [['shortcuts', 'shortcut']],
        explanation:
          'OneLake Shortcuts expose external cloud storage paths directly inside a Fabric Lakehouse without copying bytes.',
        tags: ['microsoft-fabric', 'onelake'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q19',
        prompt:
          'On Azure Databricks Classic Compute, how can a data engineering team cut DBU costs by ~70% on nightly scheduled ETL pipelines without changing a single line of PySpark code?',
        options: [
          'Move the pipeline from interactive All-Purpose Compute clusters to automated Jobs Compute clusters.',
          'Disable Delta Lake transaction logs.',
          'Switch from ADLS Gen2 to email attachments.',
          'Run every job on a single-core driver only.',
        ],
        answer: 0,
        explanation:
          'Databricks charges substantially less per DBU for automated Jobs Compute than for interactive All-Purpose clusters.',
        tags: ['azure-databricks', 'cloud-cost-control'],
      },
      {
        kind: 'mcq',
        id: 'p6-exam-q20',
        prompt:
          'Which strategy delivers the strongest realistic protection against cloud vendor lock-in WITHOUT incurring punishing cross-cloud egress bills and doubled operational complexity?',
        options: [
          'Synchronize 100 TB of raw data bidirectionally between AWS S3 and GCP GCS every night.',
          'Commit cleanly to one primary cloud per workload while standardizing on open storage/table formats (Parquet + Iceberg / Delta Lake), portable SQL/dbt models, Docker containers, and Terraform IaC.',
          'Avoid all managed cloud warehouses and self-host everything on bare Linux VMs.',
          'Store all production datasets in proprietary GUI-only transformation tools.',
        ],
        answer: 1,
        explanation:
          'Open table formats (Parquet + Iceberg/Delta), portable dbt SQL, Docker, and Terraform preserve strategic portability while letting you enjoy single-cloud data gravity and managed serverless velocity.',
        tags: ['multicloud', 'cloud-selection'],
      },
    ],
    exercises: [
      /* -------------------------------------------------------------- */
      /* EXAM EXERCISE 1 (Python): IAM + FinOps Guardrail Auditor       */
      /* -------------------------------------------------------------- */
      {
        id: 'p6-exam-ex-iam-cost-audit',
        kind: 'python',
        title: 'Cloud Security & FinOps Launch Gate (IAM + Monthly Cost Audit)',
        difficulty: 'intermediate',
        tags: ['iam-policies', 'cloud-cost-control', 'aws-pricing', 'finops'],
        xp: 200,
        prompt: `You are reviewing a proposed ShopFlow AWS analytics deployment before go-live. Implement \`evaluate_launch_readiness(policy: dict, monthly_usage: dict) -> dict\` that performs both a **security check** and a **monthly budget check**:

1. **Security Check** (\`iam_passed: bool\`):
   Inspect \`policy.get("Statement", [])\`. \`iam_passed\` is \`True\` ONLY IF:
   - NO \`Effect == "Allow"\` statement contains \`"*"\` or a \`":*"\` wildcard in \`Action\` (string or list).
   - NO \`Effect == "Allow"\` statement contains \`"*"\` in \`Resource\` (string or list).
   - At least one \`Effect == "Deny"\` statement enforces \`aws:SecureTransport\` == \`"false"\` (or \`False\`) under \`Condition.Bool\`.

2. **Monthly Cost Calculation** (\`estimated_monthly_usd: float\`, rounded to 2 decimals):
   Compute total monthly USD from \`monthly_usage\`:
   - \`s3_standard_gb * 0.023\`
   - \`athena_tb_scanned * 5.00\`
   - \`glue_dpu_hours * 0.44\`
   - \`nat_gateway_gb * 0.045\` (ONLY if \`has_s3_gateway_endpoint\` is \`False\`; if \`True\`, \`0.0\`)

3. **Budget Check** (\`within_budget: bool\`):
   - \`True\` if \`estimated_monthly_usd <= monthly_usage["budget_limit_usd"]\`.

Return \`{"iam_passed": bool, "estimated_monthly_usd": float, "within_budget": bool, "launch_approved": bool}\` where \`launch_approved = iam_passed and within_budget\`.`,
        starter: `def evaluate_launch_readiness(policy: dict, monthly_usage: dict) -> dict:
    """Validate least-privilege IAM policy and monthly AWS cost budget before launch."""
    # TODO: Implement security check, monthly AWS cost calculation, and budget gate
    return {}
`,
        hints: [
          'Remember that Action and Resource in an IAM statement can be either a single string or a list of strings — normalize both to lists first.',
          'An Effect == "Deny" statement with Action: "s3:*" enforcing aws:SecureTransport is required and must NOT fail the Allow-wildcard check.',
          'Only charge nat_gateway_gb * 0.045 when monthly_usage["has_s3_gateway_endpoint"] is False.',
        ],
        solution: `def _to_list(val):
    if val is None:
        return []
    return val if isinstance(val, list) else [val]

def evaluate_launch_readiness(policy: dict, monthly_usage: dict) -> dict:
    """Validate least-privilege IAM policy and monthly AWS cost budget before launch."""
    has_bad_allow = False
    has_tls_deny = False

    for stmt in policy.get("Statement", []):
        effect = stmt.get("Effect")
        actions = _to_list(stmt.get("Action"))
        resources = _to_list(stmt.get("Resource"))

        if effect == "Deny":
            sec = stmt.get("Condition", {}).get("Bool", {}).get("aws:SecureTransport")
            if str(sec).lower() == "false":
                has_tls_deny = True
        elif effect == "Allow":
            if any(a == "*" or a.endswith(":*") for a in actions):
                has_bad_allow = True
            if any(r == "*" for r in resources):
                has_bad_allow = True

    iam_passed = (not has_bad_allow) and has_tls_deny

    nat_cost = (
        0.0
        if monthly_usage["has_s3_gateway_endpoint"]
        else monthly_usage["nat_gateway_gb"] * 0.045
    )
    total_usd = round(
        monthly_usage["s3_standard_gb"] * 0.023
        + monthly_usage["athena_tb_scanned"] * 5.00
        + monthly_usage["glue_dpu_hours"] * 0.44
        + nat_cost,
        2,
    )
    within_budget = total_usd <= monthly_usage["budget_limit_usd"]

    return {
        "iam_passed": iam_passed,
        "estimated_monthly_usd": total_usd,
        "within_budget": within_budget,
        "launch_approved": iam_passed and within_budget,
    }
`,
        solutionExplanation: `Production cloud launches require passing BOTH **security** (least-privilege IAM + TLS enforcement) and **FinOps** (cost estimation + budget limit + S3 VPC Gateway Endpoint) gates simultaneously.`,
        tests: [
          {
            name: 'Hardened policy + S3 Gateway Endpoint within budget is approved',
            code: `good_policy = {
    "Statement": [
        {"Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject"], "Resource": "arn:aws:s3:::shopflow-lake/*"},
        {"Effect": "Deny", "Action": "s3:*", "Resource": "*", "Condition": {"Bool": {"aws:SecureTransport": "false"}}},
    ]
}
usage = {
    "s3_standard_gb": 1000,
    "athena_tb_scanned": 10.0,
    "glue_dpu_hours": 50.0,
    "nat_gateway_gb": 10000,
    "has_s3_gateway_endpoint": True,
    "budget_limit_usd": 120.0,
}
res = evaluate_launch_readiness(good_policy, usage)
assert res == {
    "iam_passed": True,
    "estimated_monthly_usd": 95.0,
    "within_budget": True,
    "launch_approved": True,
}, f"Got {res}"`,
          },
          {
            name: 'Missing S3 Gateway Endpoint blows budget even with good IAM',
            code: `good_policy = {
    "Statement": [
        {"Effect": "Allow", "Action": "s3:GetObject", "Resource": "arn:aws:s3:::shopflow-lake/*"},
        {"Effect": "Deny", "Action": "*", "Resource": "*", "Condition": {"Bool": {"aws:SecureTransport": False}}},
    ]
}
usage = {
    "s3_standard_gb": 1000,
    "athena_tb_scanned": 10.0,
    "glue_dpu_hours": 50.0,
    "nat_gateway_gb": 10000,
    "has_s3_gateway_endpoint": False,
    "budget_limit_usd": 120.0,
}
res = evaluate_launch_readiness(good_policy, usage)
assert res["iam_passed"] is True
assert res["estimated_monthly_usd"] == 545.0
assert res["within_budget"] is False
assert res["launch_approved"] is False`,
          },
          {
            name: 'Wildcard IAM Allow fails launch even when under budget',
            code: `bad_policy = {
    "Statement": [
        {"Effect": "Allow", "Action": "s3:*", "Resource": "arn:aws:s3:::shopflow-lake/*"},
        {"Effect": "Deny", "Action": "s3:*", "Resource": "*", "Condition": {"Bool": {"aws:SecureTransport": "false"}}},
    ]
}
usage = {
    "s3_standard_gb": 100,
    "athena_tb_scanned": 1.0,
    "glue_dpu_hours": 5.0,
    "nat_gateway_gb": 0,
    "has_s3_gateway_endpoint": True,
    "budget_limit_usd": 100.0,
}
res = evaluate_launch_readiness(bad_policy, usage)
assert res["iam_passed"] is False
assert res["within_budget"] is True
assert res["launch_approved"] is False`,
          },
        ],
      },

      /* -------------------------------------------------------------- */
      /* EXAM EXERCISE 2 (SQL): Cross-Cloud Warehouse Cost & Perf Audit */
      /* -------------------------------------------------------------- */
      {
        id: 'p6-exam-ex-cloud-warehouse-sql',
        kind: 'sql',
        title: 'Multi-Cloud Warehouse Cost-Per-Query & Efficiency Analysis',
        difficulty: 'intermediate',
        tags: ['gcp-bigquery', 'aws-athena', 'finops', 'window-functions'],
        xp: 200,
        datasets: [],
        setup: `CREATE TABLE warehouse_query_telemetry (
  query_id INT PRIMARY KEY,
  run_date DATE NOT NULL,
  cloud_platform TEXT NOT NULL, -- 'aws_athena' ($5.00/TB) or 'gcp_bigquery' ($6.25/TB)
  team TEXT NOT NULL,
  gb_scanned NUMERIC(10,2) NOT NULL,
  rows_returned BIGINT NOT NULL
);

INSERT INTO warehouse_query_telemetry VALUES
  (1,  '2026-03-01', 'aws_athena',   'marketing', 2000.00,  50000),
  (2,  '2026-03-04', 'aws_athena',   'marketing', 3000.00, 150000),
  (3,  '2026-03-05', 'aws_athena',   'finance',   1000.00, 200000),
  (4,  '2026-03-07', 'aws_athena',   'product',    500.00,  25000),
  (5,  '2026-03-02', 'gcp_bigquery', 'marketing', 4000.00, 100000),
  (6,  '2026-03-06', 'gcp_bigquery', 'finance',   2000.00, 400000),
  (7,  '2026-03-09', 'gcp_bigquery', 'finance',   2000.00, 600000),
  (8,  '2026-03-11', 'gcp_bigquery', 'product',    800.00,  80000),
  (9,  '2026-02-25', 'gcp_bigquery', 'marketing', 9000.00, 100000); -- Feb excluded
`,
        prompt: `ShopFlow runs serverless SQL analytics on both **Amazon Athena** ($5.00 per 1,000 GB scanned) and **Google BigQuery** ($6.25 per 1,000 GB scanned).

Query \`warehouse_query_telemetry\` strictly for **March 2026** (\`run_date >= DATE '2026-03-01' AND run_date < DATE '2026-04-01'\`) to rank teams within each \`cloud_platform\` by query spend:

1. Aggregate by \`(cloud_platform, team)\`:
   - \`total_gb_scanned\`: \`ROUND(SUM(gb_scanned), 2)\`
   - \`query_cost_usd\`: compute using \`5.00\` per 1,000 GB for \`'aws_athena'\` and \`6.25\` per 1,000 GB for \`'gcp_bigquery'\`, wrapped in \`ROUND(..., 2)\`.
   - \`avg_gb_per_query\`: \`ROUND(AVG(gb_scanned), 2)\`
2. Assign \`spend_rank\` using \`ROW_NUMBER() OVER (PARTITION BY cloud_platform ORDER BY query_cost_usd DESC, team ASC)\`.
3. Return ONLY the **top 2 highest-spending teams per \`cloud_platform\`** (\`spend_rank <= 2\`) with exact columns:
   \`cloud_platform, team, total_gb_scanned, query_cost_usd, avg_gb_per_query, spend_rank\`
4. Order by \`cloud_platform ASC, spend_rank ASC\`.`,
        starter: `WITH team_spend AS (
  SELECT
    cloud_platform,
    team
    -- TODO: total_gb_scanned, query_cost_usd, avg_gb_per_query
  FROM warehouse_query_telemetry
  WHERE run_date >= DATE '2026-03-01'
    AND run_date < DATE '2026-04-01'
  GROUP BY cloud_platform, team
),
ranked AS (
  SELECT
    cloud_platform,
    team,
    total_gb_scanned,
    query_cost_usd,
    avg_gb_per_query,
    ROW_NUMBER() OVER (
      PARTITION BY cloud_platform
      ORDER BY query_cost_usd DESC, team ASC
    ) AS spend_rank
  FROM team_spend
)
SELECT cloud_platform, team, total_gb_scanned, query_cost_usd, avg_gb_per_query, spend_rank
FROM ranked
-- TODO: filter spend_rank <= 2 and order by cloud_platform ASC, spend_rank ASC
;
`,
        hints: [
          'Use a CASE expression for platform rate: `(SUM(gb_scanned) / 1000.0) * CASE WHEN cloud_platform = \'aws_athena\' THEN 5.00 ELSE 6.25 END`.',
          'Wrap each numeric output in `ROUND(..., 2)`.',
          'Filter `WHERE spend_rank <= 2` in the outer query and `ORDER BY cloud_platform ASC, spend_rank ASC`.',
        ],
        solution: `WITH team_spend AS (
  SELECT
    cloud_platform,
    team,
    ROUND(SUM(gb_scanned), 2) AS total_gb_scanned,
    ROUND(
      (SUM(gb_scanned) / 1000.0)
        * CASE WHEN cloud_platform = 'aws_athena' THEN 5.00 ELSE 6.25 END,
      2
    ) AS query_cost_usd,
    ROUND(AVG(gb_scanned), 2) AS avg_gb_per_query
  FROM warehouse_query_telemetry
  WHERE run_date >= DATE '2026-03-01'
    AND run_date < DATE '2026-04-01'
  GROUP BY cloud_platform, team
),
ranked AS (
  SELECT
    cloud_platform,
    team,
    total_gb_scanned,
    query_cost_usd,
    avg_gb_per_query,
    ROW_NUMBER() OVER (
      PARTITION BY cloud_platform
      ORDER BY query_cost_usd DESC, team ASC
    ) AS spend_rank
  FROM team_spend
)
SELECT cloud_platform, team, total_gb_scanned, query_cost_usd, avg_gb_per_query, spend_rank
FROM ranked
WHERE spend_rank <= 2
ORDER BY cloud_platform ASC, spend_rank ASC;
`,
        solutionExplanation: `Combining partition-friendly half-open date bounds, cloud-specific per-TB pricing math, and partitioned window ranking (\`ROW_NUMBER()\`) gives platform teams an instant cross-cloud FinOps leaderboard — exposing where marketing and finance are scanning multi-terabyte tables that need partitioning or clustering.`,
        checks: [
          {
            type: 'resultMatches',
            name: 'Top 2 spending teams per cloud platform match expected',
            ordered: true,
            expected: `WITH team_spend AS (
  SELECT
    cloud_platform,
    team,
    ROUND(SUM(gb_scanned), 2) AS total_gb_scanned,
    ROUND(
      (SUM(gb_scanned) / 1000.0)
        * CASE WHEN cloud_platform = 'aws_athena' THEN 5.00 ELSE 6.25 END,
      2
    ) AS query_cost_usd,
    ROUND(AVG(gb_scanned), 2) AS avg_gb_per_query
  FROM warehouse_query_telemetry
  WHERE run_date >= DATE '2026-03-01'
    AND run_date < DATE '2026-04-01'
  GROUP BY cloud_platform, team
),
ranked AS (
  SELECT
    cloud_platform,
    team,
    total_gb_scanned,
    query_cost_usd,
    avg_gb_per_query,
    ROW_NUMBER() OVER (
      PARTITION BY cloud_platform
      ORDER BY query_cost_usd DESC, team ASC
    ) AS spend_rank
  FROM team_spend
)
SELECT cloud_platform, team, total_gb_scanned, query_cost_usd, avg_gb_per_query, spend_rank
FROM ranked
WHERE spend_rank <= 2
ORDER BY cloud_platform ASC, spend_rank ASC;`,
          },
        ],
      },

      /* -------------------------------------------------------------- */
      /* EXAM EXERCISE 3 (Python): Multi-Cloud Architecture Selector    */
      /* -------------------------------------------------------------- */
      {
        id: 'p6-exam-ex-s3-lifecycle-design',
        kind: 'python',
        title: 'Multi-Cloud Storage Lifecycle & Service Equivalence Mapper',
        difficulty: 'intermediate',
        tags: ['cloud-selection', 'aws-s3', 'gcp-gcs', 'azure-adls', 'microsoft-fabric'],
        xp: 200,
        prompt: `Build a cross-cloud architecture mapping utility that translates a neutral data-platform specification into exact cloud-specific services AND computes 12-month tiered object storage cost!

Implement \`plan_cloud_storage_and_stack(cloud: str, hot_gb: float, archive_gb: float, months: int) -> dict\`:

1. Map \`cloud\` (one of \`"aws"\`, \`"gcp"\`, \`"fabric"\`; raise \`ValueError\` for any other string) to its core services:
   - \`"aws"\`: \`{"storage": "Amazon S3", "sql": "Amazon Athena", "streaming": "Amazon Kinesis Data Streams", "hot_rate": 0.023, "archive_rate": 0.00099}\`
   - \`"gcp"\`: \`{"storage": "Google Cloud Storage", "sql": "BigQuery", "streaming": "Cloud Pub/Sub", "hot_rate": 0.020, "archive_rate": 0.0012}\`
   - \`"fabric"\`: \`{"storage": "OneLake", "sql": "Fabric Data Warehouse", "streaming": "Fabric Eventstreams", "hot_rate": 0.023, "archive_rate": 0.0050}\`

2. Calculate:
   - \`"total_storage_cost_usd"\`: \`round((hot_gb * hot_rate + archive_gb * archive_rate) * months, 2)\`
   - \`"all_hot_baseline_usd"\`: \`round((hot_gb + archive_gb) * hot_rate * months, 2)\`
   - \`"lifecycle_savings_usd"\`: \`round(all_hot_baseline_usd - total_storage_cost_usd, 2)\`

Return a dict containing \`"cloud"\`, \`"storage_service"\`, \`"sql_service"\`, \`"streaming_service"\`, \`"total_storage_cost_usd"\`, \`"all_hot_baseline_usd"\`, and \`"lifecycle_savings_usd"\`.`,
        starter: `def plan_cloud_storage_and_stack(
    cloud: str, hot_gb: float, archive_gb: float, months: int
) -> dict:
    """Map neutral stack to AWS/GCP/Fabric services and calculate tiered storage savings."""
    # TODO: Validate cloud, look up services & rates, compute tiered storage cost & savings
    return {}
`,
        hints: [
          'Define a lookup dictionary for "aws", "gcp", and "fabric". Normalize cloud = cloud.strip().lower() and raise ValueError if cloud not in the dictionary.',
          'Compute total_raw = (hot_gb * cfg["hot_rate"] + archive_gb * cfg["archive_rate"]) * months and baseline_raw = (hot_gb + archive_gb) * cfg["hot_rate"] * months.',
          'Compute lifecycle_savings_usd as round(round(baseline_raw, 2) - round(total_raw, 2), 2).',
        ],
        solution: `CLOUD_CATALOG = {
    "aws": {
        "storage": "Amazon S3",
        "sql": "Amazon Athena",
        "streaming": "Amazon Kinesis Data Streams",
        "hot_rate": 0.023,
        "archive_rate": 0.00099,
    },
    "gcp": {
        "storage": "Google Cloud Storage",
        "sql": "BigQuery",
        "streaming": "Cloud Pub/Sub",
        "hot_rate": 0.020,
        "archive_rate": 0.0012,
    },
    "fabric": {
        "storage": "OneLake",
        "sql": "Fabric Data Warehouse",
        "streaming": "Fabric Eventstreams",
        "hot_rate": 0.023,
        "archive_rate": 0.0050,
    },
}

def plan_cloud_storage_and_stack(
    cloud: str, hot_gb: float, archive_gb: float, months: int
) -> dict:
    """Map neutral stack to AWS/GCP/Fabric services and calculate tiered storage savings."""
    key = cloud.strip().lower()
    if key not in CLOUD_CATALOG:
        raise ValueError(f"Unsupported cloud: {cloud}")

    cfg = CLOUD_CATALOG[key]
    total_cost = round(
        (hot_gb * cfg["hot_rate"] + archive_gb * cfg["archive_rate"]) * months,
        2,
    )
    baseline_cost = round((hot_gb + archive_gb) * cfg["hot_rate"] * months, 2)
    savings = round(baseline_cost - total_cost, 2)

    return {
        "cloud": key,
        "storage_service": cfg["storage"],
        "sql_service": cfg["sql"],
        "streaming_service": cfg["streaming"],
        "total_storage_cost_usd": total_cost,
        "all_hot_baseline_usd": baseline_cost,
        "lifecycle_savings_usd": savings,
    }
`,
        solutionExplanation: `Across AWS S3, Google Cloud Storage, and Microsoft Fabric OneLake, transitioning cold historical data from Hot storage to Archive/Cold tiers consistently saves **75–95%** of long-term storage spend — while mapping service equivalents cleanly reinforces how architectural patterns transfer across every major cloud provider.`,
        tests: [
          {
            name: 'Maps AWS services and computes 12-month Glacier Deep Archive lifecycle savings',
            code: `res = plan_cloud_storage_and_stack("aws", hot_gb=1000, archive_gb=10000, months=12)
assert res["storage_service"] == "Amazon S3"
assert res["sql_service"] == "Amazon Athena"
assert res["streaming_service"] == "Amazon Kinesis Data Streams"
assert res["total_storage_cost_usd"] == 394.8
assert res["all_hot_baseline_usd"] == 3036.0
assert res["lifecycle_savings_usd"] == 2641.2`,
          },
          {
            name: 'Maps GCP and Fabric services accurately and rejects unknown clouds',
            code: `gcp = plan_cloud_storage_and_stack("GCP", hot_gb=500, archive_gb=5000, months=6)
assert gcp["storage_service"] == "Google Cloud Storage"
assert gcp["sql_service"] == "BigQuery"
assert gcp["streaming_service"] == "Cloud Pub/Sub"
assert gcp["total_storage_cost_usd"] == 96.0
assert gcp["all_hot_baseline_usd"] == 660.0
assert gcp["lifecycle_savings_usd"] == 564.0

fab = plan_cloud_storage_and_stack("fabric", hot_gb=1000, archive_gb=2000, months=12)
assert fab["storage_service"] == "OneLake"
assert fab["sql_service"] == "Fabric Data Warehouse"
assert fab["streaming_service"] == "Fabric Eventstreams"
assert fab["total_storage_cost_usd"] == 396.0
assert fab["lifecycle_savings_usd"] == 432.0

raised = False
try:
    plan_cloud_storage_and_stack("oracle", 100, 100, 1)
except ValueError:
    raised = True
assert raised, "Expected ValueError for unsupported cloud"`,
          },
        ],
      },
    ],
  },
};

export default phase;
