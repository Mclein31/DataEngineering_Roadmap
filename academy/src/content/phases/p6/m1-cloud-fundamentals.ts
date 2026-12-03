import type { Module } from '../../types';

export const m1CloudFundamentals: Module = {
  id: 'p6-m1-cloud-fundamentals',
  title: 'Cloud Fundamentals, IAM, Networking & Cost Control First',
  summary:
    'Master cloud service models, global infrastructure, least-privilege IAM, VPC networking, and financial guardrails so you can build cloud data platforms without security incidents or surprise bills.',
  objectives: [
    'Differentiate IaaS, PaaS, SaaS, and serverless architectures and identify when cloud is — and is not — the right fit for a data workload.',
    'Explain Regions, Availability Zones, and the Shared Responsibility Model for cloud data security.',
    'Design least-privilege IAM policies using roles and short-lived credentials instead of static access keys.',
    'Architect private VPC networking for data pipelines, eliminating unnecessary NAT Gateway data-processing charges with VPC Gateway Endpoints.',
    'Implement day-one cost controls — budgets, billing alerts, query byte caps, free-tier rules, teardown routines, and LocalStack Hobby and RustFS local emulation.',
  ],
  lessons: [
    /* ================================================================== */
    /* LESSON 1: Cloud Computing Models, Global Infra & Shared Resp       */
    /* ================================================================== */
    {
      id: 'p6-m1-l1-cloud-models-and-global-infra',
      title: 'Cloud Computing Models, Global Infrastructure & Shared Responsibility',
      summary:
        'Understand why data teams move to the cloud, how IaaS/PaaS/SaaS/serverless trade control for velocity, how Regions and AZs affect latency and cost, and where your security responsibility begins.',
      minutes: 45,
      tier: 'browser',
      objectives: [
        'Explain the economic and operational problems cloud computing solves for bursty analytical workloads (CAPEX vs OPEX, elasticity).',
        'Identify realistic scenarios where staying on-premises or using single-node compute beats a cloud architecture.',
        'Classify common data engineering tools across IaaS, PaaS, SaaS, and serverless models.',
        'Describe how Regions, Availability Zones (AZs), and cross-AZ data transfer impact resilience and billing.',
        'Apply the Shared Responsibility Model to determine which security controls your data team owns.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Cloud Computing Exists for Data Engineering

Imagine you are the first data engineer at **ShopFlow**, a fast-growing online retailer. Every weekday at 02:00 UTC, your ETL pipeline processes 400 GB of clickstream logs and order transactions. During Black Friday weekend, traffic spikes **18x** to 7.2 TB per day. For the other 22 hours of an ordinary Tuesday, your transformation cluster sits nearly idle.

Before public cloud providers (Amazon Web Services, Google Cloud Platform, and Microsoft Azure), ShopFlow had to buy physical servers sized for **Black Friday peak demand** — a large upfront capital expenditure (**CAPEX**). You paid for racks, cooling, power, hard drives, and network switches six months in advance, and 90% of that hardware sat idle 350 days a year. Worse, if a sudden marketing campaign went viral and exceeded your rack capacity, pipelines simply crashed while you waited six weeks for server deliveries.

Cloud computing replaces upfront hardware ownership with on-demand utility billing — an operational expenditure (**OPEX**). Instead of provisioning for peak capacity year-round, you rent **elastic compute** for 40 minutes at 02:00 UTC, scale up 18x on Black Friday, and pay **$0 for compute** the moment the job finishes.

### When NOT to Use the Cloud (or Managed Cloud Services)

A strong data engineer never treats "the cloud" as an automatic default. Cloud services are often the **wrong** choice when:

- **Your workload is small and fits on one machine**: If ShopFlow has 15 GB of order data, spinning up a distributed cloud Spark cluster or always-on data warehouse adds networking overhead, IAM complexity, and monthly baseline bills. Single-node DuckDB or PostgreSQL on a modest box handles it in seconds.
- **Steady, predictable 24/7 heavy compute**: Renting on-demand cloud VMs at 100% utilization 24/7 for three years is typically **2x–3x more expensive** than owning colocated hardware (unless you commit to 1-to-3-year Reserved Instances / Savings Plans).
- **High-egress hybrid loops**: Moving terabytes *into* a cloud provider (ingress) is almost always free, but pulling terabytes *out* to the internet or another cloud (egress) costs roughly **$0.08–$0.12 per GB**. Constantly shipping raw datasets back and forth between on-premises servers and cloud buckets creates punishing network bills.
- **Strict air-gapped regulatory mandates**: Certain defense, sovereign-banking, or industrial systems legally prohibit multi-tenant public cloud storage.`,
        },
        {
          type: 'text',
          md: `## The Four Cloud Service Models (IaaS, PaaS, SaaS, Serverless)

Every cloud service falls somewhere on a spectrum from **maximum control (and maximum maintenance)** to **minimum maintenance (and higher abstraction)**. Understanding these four tiers lets you pick the right tool for your team's headcount.

| Model | Full Name | You Manage | Cloud Provider Manages | Data Engineering Examples |
| :--- | :--- | :--- | :--- | :--- |
| **IaaS** | Infrastructure as a Service | OS patching, runtime, scaling scripts, app code, data | Physical servers, hypervisor, storage hardware, network | AWS EC2, Google Compute Engine, Azure VMs |
| **PaaS** | Platform as a Service | Schema, queries, job logic, scaling policy, access rules | OS patching, hardware failover, backups, engine installation | Amazon RDS, Cloud SQL, AWS EMR clusters, Azure Synapse |
| **SaaS** | Software as a Service | Data modeling, user roles, queries, workspace governance | Entire underlying platform, capacity pools, UI, upgrades | Snowflake, Microsoft Fabric, Looker, Fivetran |
| **Serverless** | Event-driven / Scale-to-Zero | Function or SQL code, input/output schemas, cost guardrails | Provisioning, auto-scaling, idle shutdown, patching | AWS Lambda, Amazon Athena, Google BigQuery, Cloud Dataflow |

> **Jargon decoded — "Serverless"**: Serverless does *not* mean there are no servers. It means **you never provision, size, patch, or pay for idle servers**. Billing scales strictly with execution (per TB scanned, per GB-second, or per request) and drops to zero when nobody is querying.

### How a Real Data Team Chooses Between Them

At ShopFlow, a three-person data team cannot afford to spend Fridays patching Linux kernels on 20 virtual machines. Look at how they map their stack:

1. **Avoid IaaS for commodity databases**: Running PostgreSQL manually on an EC2 VM (IaaS) means you build your own automated backups, replication, failover, and OS security patches. Using **Amazon RDS** (PaaS) offloads all of that for a modest surcharge.
2. **Default to Serverless for spiky analytics**: Ad-hoc SQL exploration happens irregularly between 09:00 and 18:00. **Amazon Athena** or **Google BigQuery** (Serverless) charges only when queries run — zero idle cluster cost overnight.
3. **Use PaaS or SaaS for predictable high-concurrency BI**: Once 200 ShopFlow analysts hammer dashboards every minute, per-TB serverless query billing can become unpredictable. Moving to a managed warehouse capacity tier (BigQuery Editions slots, Redshift Serverless, or Snowflake/Fabric capacity) stabilizes both latency and cost.

\`\`\`mermaid
flowchart LR
    subgraph Spectrum["Control vs. Operational Burden"]
        direction LR
        OnPrem["On-Premises<br/>You own hardware<br/>to data"]
        IaaS["IaaS<br/>EC2 / GCE / Azure VM<br/>Manage OS & runtime"]
        PaaS["PaaS<br/>RDS / Cloud SQL / EMR<br/>Manage engine & data"]
        Serverless["Serverless<br/>Athena / BigQuery / Lambda<br/>Manage code & queries"]
        SaaS["SaaS<br/>Fabric / Snowflake<br/>Manage data & governance"]
    end
    OnPrem --> IaaS --> PaaS --> Serverless --> SaaS
\`\`\`

### Worked Example: Comparing Annual Cost of Steady vs. Bursty Compute

Suppose ShopFlow runs a daily ETL job requiring **8 vCPUs and 32 GB RAM** for **1 hour per day** (30 hours/month):

- **Always-on IaaS VM** (\`$0.40/hour\` running 730 hrs/month because nobody automated shutdown): \`730 × $0.40 = $292.00/month\`.
- **Ephemeral / Serverless ETL** (\`$0.60/hour\` effective rate, runs strictly 1 hr/day + 2 min startup): \`31 × $0.60 = $18.60/month\`.

Even though the serverless *hourly rate* is **50% higher**, the **monthly bill is 93.6% lower** because idle hours drop to zero. Conversely, if that exact workload ran **24/7 at 100% CPU**, the serverless job would cost \`$438/month\` while a 1-year reserved VM might cost \`$180/month\`. Always run the utilization math before choosing a model.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m1-l1-q1',
              prompt:
                'ShopFlow runs a lightweight PySpark transformation for 45 minutes every morning at 03:00 UTC and performs zero batch transformations the rest of the day. Which cloud model minimizes operational toil AND idle spend?',
              options: [
                'IaaS: Provision a permanent multi-node EC2 cluster and install Spark manually.',
                'Serverless: Submit the job to EMR Serverless, AWS Glue, or Dataproc Serverless so compute scales to zero when finished.',
                'On-premises: Purchase physical rack servers sized for Black Friday peak throughput.',
                'PaaS: Keep a persistent 24/7 provisioned cluster running so jobs start 30 seconds faster.',
              ],
              answer: 1,
              explanation:
                'Serverless batch engines (EMR Serverless, Glue, Dataproc Serverless) bill strictly for active execution seconds and scale to zero between runs. Permanent IaaS or 24/7 PaaS clusters waste >95% of their bill on idle hours, and on-premises hardware requires upfront CAPEX.',
              tags: ['cloud-service-models', 'serverless', 'cloud-cost-control'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Global Infrastructure: Regions, Availability Zones & Data Gravity

Cloud providers organize physical data centers into a clear geographic hierarchy:

1. **Region**: A distinct geographic area (for example, AWS \`us-east-1\` in Northern Virginia, GCP \`europe-west4\` in the Netherlands, or Azure \`eastus2\`). Regions are completely isolated from one another to guarantee fault tolerance and satisfy data residency laws (such as GDPR requiring EU customer rows to remain inside EU borders).
2. **Availability Zone (AZ)**: One or more physically separate data centers *inside* a single Region, with independent power, cooling, and fiber networking, linked by ultra-low-latency private links (< 2 ms). Most major Regions have **3 or more AZs**.
3. **Edge Locations / Points of Presence (PoPs)**: Hundreds of caching and network entry nodes close to end users (used by CDNs like CloudFront or Cloud CDN, and for accelerating data uploads).

### Why Regions and AZs Matter Directly to Data Engineers

- **Storage-compute colocation**: Never store your Parquet data lake in \`us-east-1\` and run your warehouse or Spark cluster in \`eu-west-1\`. Cross-region reads introduce high latency **and** cross-region data transfer fees (~$0.02/GB on AWS, higher between continents). Always colocate compute and object storage in the **same Region**.
- **Cross-AZ transfer fees**: Reading 10 TB from a Kafka broker or database replica in \`us-east-1a\` into Spark workers in \`us-east-1b\` typically incurs **~$0.01/GB each way** (~$0.02/GB total = $200 for one 10 TB shuffle!). Object storage like S3 is regional (reading S3 from any AZ in the same Region is free), whereas EC2-to-EC2 or RDS-to-EC2 cross-AZ traffic is billed.
- **High availability (Multi-AZ)**: Production OLTP databases (RDS Multi-AZ) synchronously replicate writes across two AZs so a data center power failure triggers automatic failover in ~60 seconds.

\`\`\`mermaid
flowchart TD
    subgraph Region["Cloud Region (e.g., us-east-1)"]
        S3["Regional Object Storage<br/>(S3 / GCS / ADLS)<br/>Replicated across >=3 AZs<br/>Same-region read = $0"]
        subgraph AZA["Availability Zone A"]
            AppA["ETL Worker / Primary DB"]
        end
        subgraph AZB["Availability Zone B"]
            AppB["Standby DB / Worker"]
        end
        AppA <-->|"Sync Replication / Cross-AZ<br/>(~$0.01/GB each way)"| AppB
        AppA -->|"Private Regional Access ($0)"| S3
        AppB -->|"Private Regional Access ($0)"| S3
    end
\`\`\`

## The Shared Responsibility Model

Security in the cloud is a contract divided cleanly in two:

- **Security *of* the Cloud (Provider's job)**: Physical data center guards, server hardware decommissioning, virtualization hypervisor isolation, underlying network fabric, and (for PaaS/Serverless) managed OS patching.
- **Security *in* the Cloud (Your team's job)**: **Customer data** (classification, encryption choices, retention), **IAM** (who can read/write buckets and tables), **network firewall rules** (Security Groups, public vs private subnets), and application/pipeline code vulnerabilities.

> **Industry reality**: Almost every high-profile cloud data breach in history was **not** a hacker breaking into an AWS or GCP data center. It was a customer leaving an S3/GCS bucket publicly readable, committing static IAM credentials to a public GitHub repository, or granting \`Action: "*"\` to a compromised container.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Common Misconception: "The Cloud Provider Backs Up and Secures My Data Automatically"',
          md: 'Amazon S3 provides **99.999999999% (11 nines) durability** against *hardware failure* by storing redundant copies across multiple facilities. It does **not** protect you from an engineer accidentally running `aws s3 rm --recursive` or a compromised IAM key deleting every Parquet file! **Durability is not backup**: you are responsible for enabling Bucket Versioning, Object Lock/immutability, least-privilege IAM, and cross-account backups for critical datasets.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p6-m1-l1-q2',
              prompt:
                'Under the cloud Shared Responsibility Model, when using a serverless object store like Amazon S3 or Google Cloud Storage, the cloud provider is responsible for configuring bucket access permissions and preventing accidental public exposure of customer PII.',
              answer: false,
              explanation:
                'False. The cloud provider secures the physical storage infrastructure and service availability ("security of the cloud"), while the customer is ALWAYS responsible for data classification, IAM permissions, bucket policies, and preventing public exposure ("security in the cloud").',
              tags: ['shared-responsibility', 'cloud-security'],
            },
            {
              kind: 'mcq',
              id: 'p6-m1-l1-q3',
              prompt:
                'ShopFlow stores 40 TB of raw Parquet files in Amazon S3 in `us-east-1` and wants to run daily Spark transformations with minimal network cost. Where should the Spark compute run?',
              options: [
                'In `eu-central-1` so European analysts experience lower dashboard latency.',
                'In `us-east-1` (the same Region as the S3 bucket), keeping worker-to-worker shuffle traffic inside a single Availability Zone when possible.',
                'On-premises in ShopFlow’s office, pulling the 40 TB over the internet daily.',
                'Split evenly across three Regions to double S3 read bandwidth.',
              ],
              answer: 1,
              explanation:
                'Colocating compute in the same Region as S3 makes S3 reads free ($0 transfer) and fast. Keeping ephemeral batch Spark nodes inside one AZ avoids cross-AZ shuffle transfer charges (~$0.01/GB each way). Cross-region or internet egress on 40 TB/day would cost thousands of dollars per day.',
              tags: ['regions-azs', 'data-gravity', 'cloud-cost-control'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-service-model-tco',
            kind: 'python',
            title: 'Evaluate Cloud Deployment TCO & Model Fit',
            difficulty: 'beginner',
            tags: ['cloud-service-models', 'regions-azs', 'cloud-cost-control'],
            xp: 100,
            prompt: `ShopFlow's platform lead wants a Python helper to compare running a data workload on an **always-on IaaS VM** vs. **serverless execution**, while also accounting for **cross-AZ or cross-region data transfer penalties**.

Implement \`evaluate_workload_options(workload: dict) -> dict\` using these pricing assumptions:
- \`hours_per_month\`: active compute hours per month (float, 0..730).
- \`iaas_hourly_rate\`: hourly cost of an always-on VM running 730 hours/month (float).
- \`serverless_hourly_rate\`: effective hourly cost during active execution only (float).
- \`cross_az_gb\`: GB transferred across Availability Zones per month, billed at **$0.02 per GB** (combined egress + ingress).
- \`cross_region_gb\`: GB transferred across Regions per month, billed at **$0.02 per GB** (compute misplacement penalty).

Return a dictionary with keys:
1. \`"iaas_monthly_usd"\`: \`round(730 * iaas_hourly_rate + transfer_cost, 2)\`
2. \`"serverless_monthly_usd"\`: \`round(hours_per_month * serverless_hourly_rate + transfer_cost, 2)\`
3. \`"transfer_penalty_usd"\`: \`round((cross_az_gb + cross_region_gb) * 0.02, 2)\`
4. \`"recommended_model"\`: \`"serverless"\` if \`serverless_monthly_usd <= iaas_monthly_usd\` else \`"iaas"\`
5. \`"monthly_savings_usd"\`: \`round(abs(iaas_monthly_usd - serverless_monthly_usd), 2)\`

Notice how compute pricing and network placement interact cleanly in real FinOps models.`,
            starter: `def evaluate_workload_options(workload: dict) -> dict:
    """Compare always-on IaaS vs serverless monthly cost including transfer penalties."""
    # TODO: Compute transfer_penalty_usd, iaas_monthly_usd, serverless_monthly_usd,
    # recommended_model, and monthly_savings_usd.
    return {}
`,
            hints: [
              'Start by computing transfer_penalty_usd = round((workload["cross_az_gb"] + workload["cross_region_gb"]) * 0.02, 2).',
              'Always-on IaaS runs 730 hours per month regardless of active hours; serverless bills only for workload["hours_per_month"]. Both pay the transfer penalty if data placement is poor.',
              'Remember to round each USD value to 2 decimal places with round(val, 2), and set recommended_model to "serverless" when serverless_monthly_usd <= iaas_monthly_usd.',
            ],
            solution: `def evaluate_workload_options(workload: dict) -> dict:
    """Compare always-on IaaS vs serverless monthly cost including transfer penalties."""
    transfer_penalty = (workload["cross_az_gb"] + workload["cross_region_gb"]) * 0.02
    iaas_cost = 730 * workload["iaas_hourly_rate"] + transfer_penalty
    serverless_cost = (
        workload["hours_per_month"] * workload["serverless_hourly_rate"]
        + transfer_penalty
    )

    iaas_monthly = round(iaas_cost, 2)
    serverless_monthly = round(serverless_cost, 2)
    transfer_monthly = round(transfer_penalty, 2)
    recommended = "serverless" if serverless_monthly <= iaas_monthly else "iaas"
    savings = round(abs(iaas_monthly - serverless_monthly), 2)

    return {
        "iaas_monthly_usd": iaas_monthly,
        "serverless_monthly_usd": serverless_monthly,
        "transfer_penalty_usd": transfer_monthly,
        "recommended_model": recommended,
        "monthly_savings_usd": savings,
    }
`,
            solutionExplanation: `The function separates **fixed always-on compute** (\`730 * iaas_hourly_rate\`) from **elastic execution compute** (\`hours_per_month * serverless_hourly_rate\`) while adding the **network placement penalty** (\`$0.02/GB\` for cross-AZ or cross-region movement). For bursty ETL running 30–60 hours/month, serverless wins decisively even at a higher per-hour rate; for steady 24/7 jobs running 730 hours/month, IaaS/reserved compute wins. Meanwhile, \`transfer_penalty_usd\` exposes a hidden bill that switching compute models alone cannot fix — you must colocate compute and storage in the same Region and AZ.`,
            tests: [
              {
                name: 'Bursty daily ETL favors serverless',
                code: `res = evaluate_workload_options({
    "hours_per_month": 35.0,
    "iaas_hourly_rate": 0.40,
    "serverless_hourly_rate": 0.65,
    "cross_az_gb": 0,
    "cross_region_gb": 0,
})
assert res["iaas_monthly_usd"] == 292.0, f"Expected 292.0, got {res.get('iaas_monthly_usd')}"
assert res["serverless_monthly_usd"] == 22.75, f"Expected 22.75, got {res.get('serverless_monthly_usd')}"
assert res["recommended_model"] == "serverless", f"Expected serverless, got {res.get('recommended_model')}"
assert res["monthly_savings_usd"] == 269.25, f"Expected 269.25, got {res.get('monthly_savings_usd')}"`,
              },
              {
                name: 'Steady 24/7 streaming workload favors IaaS',
                code: `res = evaluate_workload_options({
    "hours_per_month": 730.0,
    "iaas_hourly_rate": 0.35,
    "serverless_hourly_rate": 0.55,
    "cross_az_gb": 500,
    "cross_region_gb": 250,
})
assert res["transfer_penalty_usd"] == 15.0, f"Expected 15.0, got {res.get('transfer_penalty_usd')}"
assert res["iaas_monthly_usd"] == 270.5, f"Expected 270.5, got {res.get('iaas_monthly_usd')}"
assert res["serverless_monthly_usd"] == 416.5, f"Expected 416.5, got {res.get('serverless_monthly_usd')}"
assert res["recommended_model"] == "iaas", f"Expected iaas, got {res.get('recommended_model')}"
assert res["monthly_savings_usd"] == 146.0, f"Expected 146.0, got {res.get('monthly_savings_usd')}"`,
              },
              {
                name: 'Exact break-even tie recommends serverless',
                code: `res = evaluate_workload_options({
    "hours_per_month": 365.0,
    "iaas_hourly_rate": 0.50,
    "serverless_hourly_rate": 1.00,
    "cross_az_gb": 100,
    "cross_region_gb": 0,
})
assert res["iaas_monthly_usd"] == 367.0
assert res["serverless_monthly_usd"] == 367.0
assert res["recommended_model"] == "serverless"
assert res["monthly_savings_usd"] == 0.0`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Assuming serverless is always cheaper than provisioned VMs — for steady 24/7 high-utilization workloads, reserved compute is frequently 40–60% cheaper.',
        'Confusing object storage durability (11 nines against disk failure) with backup protection against accidental deletion or ransomware.',
        'Placing compute clusters in a different Region from the data lake bucket, triggering silent cross-region data transfer fees on every job.',
        'Ignoring cross-AZ shuffle traffic costs when running distributed engines across multiple Availability Zones unnecessarily.',
      ],
      troubleshooting: [
        {
          problem: 'Monthly cloud invoice shows unexpected "Data Transfer - Regional" line items.',
          fix: 'Check whether Spark/Kafka/database nodes are communicating across Availability Zones or Regions. Pin ephemeral batch clusters to a single AZ and verify compute and object storage share the exact same Region.',
        },
        {
          problem: 'A small 20 GB analytics pipeline costs more in cloud infrastructure overhead than it saves.',
          fix: 'Downsize from distributed cluster PaaS to serverless SQL (Athena/BigQuery) or a single-node DuckDB/Polars job until data volume or concurrency justifies distributed infrastructure.',
        },
      ],
      references: [
        {
          title: 'AWS Shared Responsibility Model',
          url: 'https://aws.amazon.com/compliance/shared-responsibility-model/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'AWS Global Infrastructure — Regions and Availability Zones',
          url: 'https://aws.amazon.com/about-aws/global-infrastructure/regions_az/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Google Cloud Shared Responsibility and Shared Fate',
          url: 'https://cloud.google.com/architecture/framework/security/shared-responsibility-shared-fate',
          publisher: 'Google Cloud',
        },
        {
          title: 'Shared Responsibility in the Cloud',
          url: 'https://learn.microsoft.com/en-us/azure/security/fundamentals/shared-responsibility',
          publisher: 'Microsoft Learn',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 2: Cloud IAM (Least Privilege) & VPC Networking             */
    /* ================================================================== */
    {
      id: 'p6-m1-l2-iam-and-vpc-networking',
      title: 'Cloud IAM (Least Privilege) & VPC Networking Fundamentals',
      summary:
        'Design least-privilege IAM policies using short-lived roles instead of static keys, and architect private VPC subnets with zero-cost S3 Gateway Endpoints.',
      minutes: 55,
      tier: 'browser',
      objectives: [
        'Distinguish IAM principals (users, groups, roles/service accounts) and policy types (identity-based, resource-based, trust policies).',
        'Apply the cloud IAM evaluation rule (Explicit Deny > Explicit Allow > Implicit Deny) to predict whether an API call succeeds.',
        'Explain why short-lived IAM Roles (STS / Workload Identity) are strictly safer than long-lived static access keys.',
        'Design a private VPC topology with subnets, route tables, Security Groups, NAT Gateways, and S3 Gateway Endpoints.',
        'Calculate and eliminate surprise NAT Gateway data-processing bills when private pipelines read/write object storage.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why IAM & Networking Are Non-Negotiable for Data Engineers

Two operational nightmares haunt data teams in the cloud:

1. **Over-privileged credentials**: An engineer gets tired of \`AccessDenied\` errors while debugging a pipeline, pastes \`"Action": "*", "Resource": "*"\` into an IAM policy, and commits an \`AWS_SECRET_ACCESS_KEY\` into a notebook. Months later, automated bots scrape the key in under 60 seconds and spin up GPU crypto-miners — or exfiltrate every customer PII table in the data lake.
2. **Misconfigured VPC networking**: An ETL worker runs safely inside a private subnet with no public IP, but routes its traffic to Amazon S3 through a **NAT Gateway**. Processing 20 TB/month through that NAT Gateway adds **$900/month in completely avoidable data-processing fees** — when a free **S3 Gateway Endpoint** would have cost **$0.00**.

You do not need to become a full-time network architect, but every production data engineer must master **IAM least privilege** and **VPC data-path fundamentals**.

## Identity & Access Management (IAM) Core Concepts

Although AWS, GCP, and Azure use slightly different names, every cloud IAM system answers the same four questions: **Who (Principal)** can perform **What (Action)** on **Which target (Resource)** under **What rules (Condition)**?

### 1. Principals (Identities)
- **Root / Organization Owner Account**: Has unrestricted power over billing and account closure. Lock it down with hardware/app MFA, **never** create access keys for it, and never use it for daily work.
- **IAM Users / Workforce Identities**: Represent human engineers. Modern teams connect their corporate identity provider (SSO / AWS IAM Identity Center / Microsoft Entra ID) so humans get temporary session credentials rather than permanent passwords and static keys.
- **IAM Roles (AWS) / Service Accounts (GCP) / Managed Identities (Azure)**: Identities assumed temporarily by **services and workloads** (Glue jobs, Lambda functions, Airflow workers, GitHub Actions via OIDC).

### 2. Why Roles Beat Static Access Keys
A static access key (\`AKIA...\` + secret) lives forever until manually rotated. If leaked into logs, Docker images, or Git history, an attacker has permanent access.

An **IAM Role** has **no permanent password or secret key**. Instead, a trusted service calls **STS (Security Token Service)** \`AssumeRole\` (or GCP Workload Identity Federation) and receives **short-lived temporary credentials** (typically expiring in 15 minutes to 1 hour) that rotate automatically.

### 3. Policy Evaluation Logic (Memorize This!)
Every cloud API request starts as **Implicit Deny**. The IAM engine evaluates all applicable policies in strict order:

1. Is there **any Explicit \`Deny\`** matching this request? -> **DENIED** (an explicit Deny ALWAYS wins, even over AdministratorAccess!).
2. Is there **an Explicit \`Allow\`** matching the principal, action, resource, and conditions? -> **ALLOWED**.
3. Otherwise -> **IMPLICIT DENY** (default closed).

### Worked Example: Least-Privilege IAM Policy JSON

Suppose ShopFlow's nightly Glue ETL job needs to read raw JSON files from \`shopflow-raw\` and write Parquet outputs into the \`curated/orders/\` prefix of \`shopflow-curated\`. Notice two crucial details in the policy below:

- \`s3:ListBucket\` acts on the **bucket ARN itself** (\`arn:aws:s3:::shopflow-raw\`), whereas \`s3:GetObject\` and \`s3:PutObject\` act on **objects inside the bucket** (\`arn:aws:s3:::shopflow-raw/*\`). Mixing these up is the #1 cause of S3 \`AccessDenied\` errors!
- A third statement uses **Explicit Deny** with a \`Condition\` (\`aws:SecureTransport: false\`) to guarantee no client can ever transfer data over unencrypted HTTP.

\`\`\`json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ListRawBucketPrefix",
      "Effect": "Allow",
      "Action": ["s3:ListBucket"],
      "Resource": "arn:aws:s3:::shopflow-raw",
      "Condition": {
        "StringLike": { "s3:prefix": ["orders/*"] }
      }
    },
    {
      "Sid": "ReadRawOrdersObjects",
      "Effect": "Allow",
      "Action": ["s3:GetObject"],
      "Resource": "arn:aws:s3:::shopflow-raw/orders/*"
    },
    {
      "Sid": "WriteCuratedOrdersObjects",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:AbortMultipartUpload"],
      "Resource": "arn:aws:s3:::shopflow-curated/orders/*"
    },
    {
      "Sid": "DenyInsecureTransport",
      "Effect": "Deny",
      "Action": "s3:*",
      "Resource": [
        "arn:aws:s3:::shopflow-raw/*",
        "arn:aws:s3:::shopflow-curated/*"
      ],
      "Condition": {
        "Bool": { "aws:SecureTransport": "false" }
      }
    }
  ]
}
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m1-l2-q1',
              prompt:
                'An analyst belongs to a group with `Allow` on `s3:*` for all buckets, and also has a policy attached with `Deny` on `s3:GetObject` for `arn:aws:s3:::shopflow-pii/*`. What happens when the analyst tries to read `s3://shopflow-pii/customers.parquet`?',
              options: [
                'Allowed, because the broader `s3:*` Allow overrides specific Deny rules.',
                'Denied, because an Explicit Deny always overrides any Explicit Allow in cloud IAM.',
                'Allowed only if the analyst uses HTTPS.',
                'Depends on which policy was attached more recently.',
              ],
              answer: 1,
              explanation:
                'IAM evaluation is order-independent and follows Explicit Deny > Explicit Allow > Implicit Deny. A single Explicit Deny beats every Allow statement, including AdministratorAccess.',
              tags: ['iam-evaluation', 'least-privilege'],
            },
            {
              kind: 'fill',
              id: 'p6-m1-l2-q2',
              prompt:
                'To grant an AWS Glue job permission to read objects without embedding permanent keys, you attach an IAM ___ that AWS services assume via STS for temporary credentials.',
              answers: [['role', 'iam role', 'service role']],
              explanation:
                'IAM Roles (and Service Accounts / Managed Identities in GCP and Azure) provide short-lived, automatically rotated credentials via STS AssumeRole rather than static long-lived access keys.',
              tags: ['iam-roles', 'cloud-security'],
            },
          ],
        },
        {
          type: 'text',
          md: `## VPC Networking Basics for Data Pipelines

A **Virtual Private Cloud (VPC)** (called *Virtual Network / VNet* in Azure) is your isolated private IP network inside a cloud Region. Every database, Spark cluster, Airflow scheduler, and warehouse connector lives inside subnets within a VPC.

### Key Building Blocks (Plain-English Guide)

- **CIDR Block**: The private IP range assigned to your VPC, e.g., \`10.0.0.0/16\` (65,536 private IP addresses). Subnets carve this range into smaller slices per Availability Zone, such as \`10.0.1.0/24\` (256 IPs).
- **Public Subnet**: A subnet whose Route Table sends outbound internet traffic (\`0.0.0.0/0\`) to an **Internet Gateway (IGW)**. Used for load balancers or NAT Gateways — **never** place databases or internal data pipelines here!
- **Private Subnet**: A subnet with **no direct route to the public internet**. Your RDS PostgreSQL databases, Redshift clusters, Glue jobs, and Airflow workers belong here.
- **NAT Gateway**: Lives in a *public* subnet so instances in *private* subnets can make **outbound** connections to the internet (e.g., calling an external Stripe/Shopify API or downloading PyPI packages) without allowing unsolicited **inbound** traffic from the internet.
- **Security Group**: A **stateful** virtual firewall attached to a resource (like an RDS database or Lambda ENI). You write *Allow* rules only — e.g., "Allow inbound TCP port \`5432\` strictly from the \`sg-etl-workers\` Security Group." Stateful means return traffic is automatically allowed back out.

### 4. Security Groups vs. Network ACLs (NACLs)

Engineers frequently confuse these two VPC firewall layers:

| Layer | Attached To | Statefulness | Rule Evaluation | Typical Data Engineering Use |
| :--- | :--- | :--- | :--- | :--- |
| **Security Group** | Individual resource ENI (RDS, EC2, Lambda, Redshift) | **Stateful** (return traffic auto-allowed) | Allow rules only; all rules evaluated together | Primary firewall: allow TCP \`5432\` strictly from \`sg-etl-workers\` to \`sg-rds\` |
| **Network ACL (NACL)** | Entire Subnet | **Stateless** (must explicitly allow inbound AND outbound ephemeral ports) | Numbered Allow & Deny rules evaluated top-to-bottom | Coarse subnet-level emergency IP blocklists |

### Worked Example: How STS \`AssumeRole\` Works During a Nightly Pipeline

When ShopFlow's Airflow task triggers an AWS Glue ETL job, zero static passwords travel over the wire:
1. AWS Glue presents its verified service identity (\`glue.amazonaws.com\`) to **AWS STS** and requests to assume \`arn:aws:iam::123456789012:role/ShopFlowGlueOrdersRole\`.
2. STS checks the role's **Trust Policy** to confirm \`glue.amazonaws.com\` is permitted.
3. STS returns a short-lived triple — \`AccessKeyId\` (starting with \`ASIA...\`, not \`AKIA...\`), \`SecretAccessKey\`, and \`SessionToken\` — valid for 1 hour.
4. Every S3 \`GetObject\` call carries that temporary token, which IAM validates against the role's least-privilege Permission Policy. Even if someone leaked the token from a memory dump, it expires automatically and can only touch \`shopflow-raw/orders/*\`.

### The Classic Cloud Networking Cost Trap: NAT Gateway vs. S3 Gateway Endpoint

Look closely at official AWS NAT Gateway pricing in \`us-east-1\`:
- **Hourly fee**: **$0.045 per hour** (~$32.85/month per NAT Gateway, even with zero traffic).
- **Data processing fee**: **$0.045 per GB** for *every gigabyte* that passes through it — **even if the destination is Amazon S3 in the exact same AWS Region!**

Now compare that with an **Amazon S3 Gateway VPC Endpoint** (also available for DynamoDB):
- **Hourly fee**: **$0.00**
- **Data processing fee**: **$0.00**
- **Security benefit**: Traffic never leaves the private AWS backbone network!

If ShopFlow's private Spark and Lambda pipelines read and write **30 TB/month** to S3:
- Through a NAT Gateway: \`30,000 GB × $0.045 = $1,350/month\` (+ $33 hourly fee).
- Through an S3 Gateway Endpoint: **$0.00/month**.

\`\`\`mermaid
flowchart LR
    subgraph VPC["ShopFlow VPC (10.0.0.0/16)"]
        subgraph PrivSub["Private Subnet (10.0.10.0/24)"]
            ETL["Lambda / Glue / Spark<br/>(sg-etl-workers)"]
            RDS["RDS PostgreSQL<br/>(sg-rds: port 5432<br/>from sg-etl-workers ONLY)"]
        end
        subgraph PubSub["Public Subnet (10.0.1.0/24)"]
            NAT["NAT Gateway<br/>$0.045/hr + $0.045/GB"]
        end
        IGW["Internet Gateway"]
        VPCE["S3 Gateway Endpoint<br/>$0/hr + $0/GB"]
    end

    ExtAPI["External SaaS API<br/>(Stripe / Shopify)"]
    S3["Amazon S3<br/>(Same Region)"]

    ETL -->|"TCP 5432"| RDS
    ETL -->|"Outbound API pull"| NAT --> IGW --> ExtAPI
    ETL -->|"Bulk Parquet R/W<br/>(Route Table -> vpce-xxx)"| VPCE --> S3
\`\`\`

## Encryption at Rest & In Transit (TLS, Envelope Encryption & KMS / CMEK)

IAM controls *who* can call an API; VPC networking controls *where* packets travel; **encryption** protects the bytes themselves even if storage media or network links are inspected:
1. **Encryption in Transit (TLS 1.2 / 1.3):** Every API call to S3, GCS, BigQuery, Redshift, or Snowflake must travel over HTTPS/TLS. On AWS, enforce this with an Explicit Deny bucket policy matching \`"Bool": {"aws:SecureTransport": "false"}\` so no misconfigured client can ever upload plaintext HTTP.
2. **Encryption at Rest & Envelope Encryption:** Cloud storage encrypts every file using fast symmetric **AES-256** **Data Encryption Keys (DEKs)** unique to each object, and then encrypts each DEK using a master **Key Encryption Key (KEK)** held inside a Hardware Security Module (**AWS KMS**, **Google Cloud KMS**, or **Azure Key Vault**).
   - **Provider-Managed Keys (SSE-S3 / Google-managed):** Zero configuration, $0 extra fee — great baseline for non-sensitive public/product tables.
   - **Customer-Managed Keys (SSE-KMS / GCP CMEK):** You control the key policy, automatic annual rotation schedule, immutable CloudTrail/Cloud Audit decryption logs, and instant cryptographic revocation ("kill switch") — mandatory for regulated PII, financial, and healthcare datasets!`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Multi-Cloud Equivalent of S3 Gateway Endpoints',
          md: 'Every major cloud offers a private, zero-NAT path to object storage: **AWS** uses **S3 Gateway VPC Endpoints** ($0), **Google Cloud** uses **Private Google Access** on a subnet ($0 to reach GCS and BigQuery without external IPs or Cloud NAT), and **Azure** uses **Service Endpoints** ($0) or **Private Endpoints** (private IP via Azure Private Link). Always enable these before running bulk pipelines inside private networks.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m1-l2-q3',
              prompt:
                'ShopFlow’s private-subnet ETL workers transfer 10,000 GB/month to Amazon S3 in the same Region. Currently, the private subnet route table points `0.0.0.0/0` to a NAT Gateway and has no VPC endpoints. How much monthly NAT Gateway data-processing cost can you eliminate by adding an S3 Gateway Endpoint?',
              options: [
                '$0 — same-region S3 traffic is automatically exempt from NAT Gateway fees.',
                '$450/month ($0.045/GB × 10,000 GB), because Gateway Endpoints carry $0 hourly and $0 per-GB charges.',
                '$900/month ($0.09/GB internet egress rate).',
                '$32.85/month only, because the per-GB charge still applies to Gateway Endpoints.',
              ],
              answer: 1,
              explanation:
                'NAT Gateways charge $0.045/GB for ALL traffic passing through them, even to S3 in the same Region. Adding an S3 Gateway Endpoint updates the private route table so S3 traffic travels directly over the AWS backbone at $0/hr and $0/GB, saving $450/month.',
              tags: ['vpc-networking', 's3-gateway-endpoint', 'cloud-cost-control'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-iam-policy-validator',
            kind: 'python',
            title: 'Build a Least-Privilege IAM Policy Linter',
            difficulty: 'intermediate',
            tags: ['iam-policies', 'least-privilege', 'cloud-security'],
            xp: 150,
            prompt: `Data platform teams run automated IAM linters in CI/CD so overly broad policies never reach production.

We have provided two IAM policy JSON files in the virtual filesystem (\`policies/bad_policy.json\` and \`policies/good_policy.json\`). Implement \`audit_iam_policy(policy: dict) -> list[dict]\` to inspect every statement in \`policy.get("Statement", [])\` and return a list of violation dicts with keys \`"sid"\`, \`"code"\`, and \`"message"\`.

Flag the following **four** violations (only inspect statements where \`Effect == "Allow"\` for the first three rules, and check the policy as a whole for rule 4):
1. \`"WILDCARD_ACTION"\`: Any action in \`Action\` (which may be a string OR a list of strings!) is \`"*"\` or ends with \`":*"\` (e.g. \`"s3:*"\`, \`"iam:*"\`).
2. \`"WILDCARD_RESOURCE"\`: Any resource in \`Resource\` (string or list of strings) is exactly \`"*"\`.
3. \`"IAM_PRIVILEGE_ESCALATION"\`: Any action (case-insensitive) is in \`{"iam:passrole", "iam:attachrolepolicy", "iam:putrolepolicy", "iam:createpolicyversion"}\` AND the statement's \`Resource\` contains \`"*"\`.
4. \`"MISSING_HTTPS_DENY"\`: After checking all statements, if the policy contains **no** \`Effect == "Deny"\` statement whose \`Condition\` enforces \`aws:SecureTransport\` as \`"false"\` (or boolean \`False\`) under \`"Bool"\`, append one violation with \`sid: "POLICY"\`, \`code: "MISSING_HTTPS_DENY"\`.

Note: Emit at most **one** violation per \`(sid, code)\` pair per statement (use \`stmt.get("Sid", f"Statement-{idx}")\` if \`Sid\` is missing).`,
            files: {
              'policies/bad_policy.json': `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "LazyAdminS3",
      "Effect": "Allow",
      "Action": "s3:*",
      "Resource": "*"
    },
    {
      "Sid": "DangerousPassRole",
      "Effect": "Allow",
      "Action": ["iam:PassRole", "glue:StartJobRun"],
      "Resource": "*"
    }
  ]
}`,
              'policies/good_policy.json': `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadRawOrders",
      "Effect": "Allow",
      "Action": ["s3:GetObject"],
      "Resource": ["arn:aws:s3:::shopflow-raw/orders/*"]
    },
    {
      "Sid": "EnforceTLS",
      "Effect": "Deny",
      "Action": "s3:*",
      "Resource": "arn:aws:s3:::shopflow-raw/*",
      "Condition": {
        "Bool": { "aws:SecureTransport": "false" }
      }
    }
  ]
}`,
            },
            starter: `import json

ESCALATION_ACTIONS = {
    "iam:passrole",
    "iam:attachrolepolicy",
    "iam:putrolepolicy",
    "iam:createpolicyversion",
}

def _as_list(value):
    if value is None:
        return []
    return value if isinstance(value, list) else [value]

def audit_iam_policy(policy: dict) -> list[dict]:
    """Return a list of least-privilege violation dicts: {'sid', 'code', 'message'}."""
    violations = []
    # TODO: Inspect policy["Statement"] and enforce all 4 rules.
    return violations
`,
            hints: [
              'Normalize both stmt.get("Action") and stmt.get("Resource") with _as_list(...) because AWS IAM JSON allows either a single string or a list of strings.',
              'Remember: Rules 1–3 only apply when stmt.get("Effect") == "Allow". A Deny statement using Action: "s3:*" to block insecure HTTP transport is good practice and MUST NOT trigger WILDCARD_ACTION!',
              'For Rule 4, track has_https_deny = False while iterating. Set it to True when stmt.get("Effect") == "Deny" and str(stmt.get("Condition", {}).get("Bool", {}).get("aws:SecureTransport", "")).lower() == "false".',
            ],
            solution: `import json

ESCALATION_ACTIONS = {
    "iam:passrole",
    "iam:attachrolepolicy",
    "iam:putrolepolicy",
    "iam:createpolicyversion",
}

def _as_list(value):
    if value is None:
        return []
    return value if isinstance(value, list) else [value]

def audit_iam_policy(policy: dict) -> list[dict]:
    """Return a list of least-privilege violation dicts: {'sid', 'code', 'message'}."""
    violations = []
    has_https_deny = False

    for idx, stmt in enumerate(policy.get("Statement", [])):
        sid = stmt.get("Sid", f"Statement-{idx}")
        effect = stmt.get("Effect", "")
        actions = _as_list(stmt.get("Action"))
        resources = _as_list(stmt.get("Resource"))

        if effect == "Deny":
            bool_cond = stmt.get("Condition", {}).get("Bool", {})
            secure_val = bool_cond.get("aws:SecureTransport")
            if str(secure_val).lower() == "false":
                has_https_deny = True
            continue

        if effect != "Allow":
            continue

        if any(a == "*" or a.endswith(":*") for a in actions):
            violations.append({
                "sid": sid,
                "code": "WILDCARD_ACTION",
                "message": f"Statement '{sid}' uses wildcard action(s): {actions}",
            })

        has_wildcard_resource = any(r == "*" for r in resources)
        if has_wildcard_resource:
            violations.append({
                "sid": sid,
                "code": "WILDCARD_RESOURCE",
                "message": f"Statement '{sid}' grants access to wildcard Resource '*'.",
            })

        if has_wildcard_resource and any(a.lower() in ESCALATION_ACTIONS for a in actions):
            violations.append({
                "sid": sid,
                "code": "IAM_PRIVILEGE_ESCALATION",
                "message": f"Statement '{sid}' allows privilege-escalation IAM action on '*'.",
            })

    if not has_https_deny:
        violations.append({
            "sid": "POLICY",
            "code": "MISSING_HTTPS_DENY",
            "message": "Policy lacks an Explicit Deny enforcing aws:SecureTransport.",
        })

    return violations
`,
            solutionExplanation: `Real-world IAM static analyzers (like AWS IAM Access Analyzer and Checkov) distinguish carefully between **Allow** and **Deny** statements: using \`"s3:*"\` inside a \`Deny\` statement that blocks non-TLS requests is a security *control*, whereas using \`"s3:*"\` or \`"*"\` inside an \`Allow\` statement violates least privilege. Notice also the privilege-escalation rule: granting \`iam:PassRole\` on \`Resource: "*"\` lets an attacker attach an administrator role to a Lambda function or Glue job they create and escalate privileges.`,
            tests: [
              {
                name: 'Good least-privilege policy passes with zero violations',
                code: `import json
with open("policies/good_policy.json") as f:
    good = json.load(f)
findings = audit_iam_policy(good)
assert findings == [], f"Expected no violations for good policy, got: {findings}"`,
              },
              {
                name: 'Bad policy flags wildcard actions, wildcard resources, escalation, and missing TLS deny',
                code: `import json
with open("policies/bad_policy.json") as f:
    bad = json.load(f)
findings = audit_iam_policy(bad)
pairs = {(v["sid"], v["code"]) for v in findings}
assert ("LazyAdminS3", "WILDCARD_ACTION") in pairs, f"Missing WILDCARD_ACTION on LazyAdminS3: {pairs}"
assert ("LazyAdminS3", "WILDCARD_RESOURCE") in pairs, f"Missing WILDCARD_RESOURCE on LazyAdminS3: {pairs}"
assert ("DangerousPassRole", "WILDCARD_RESOURCE") in pairs, f"Missing WILDCARD_RESOURCE on DangerousPassRole: {pairs}"
assert ("DangerousPassRole", "IAM_PRIVILEGE_ESCALATION") in pairs, f"Missing IAM_PRIVILEGE_ESCALATION: {pairs}"
assert ("POLICY", "MISSING_HTTPS_DENY") in pairs, f"Missing MISSING_HTTPS_DENY: {pairs}"`,
              },
              {
                name: 'Scoped iam:PassRole on a specific role ARN does not trigger escalation',
                code: `scoped = {
    "Version": "2012-10-17",
    "Statement": [
        {
            "Sid": "PassGlueRoleOnly",
            "Effect": "Allow",
            "Action": "iam:PassRole",
            "Resource": "arn:aws:iam::123456789012:role/ShopFlowGlueRole"
        },
        {
            "Sid": "DenyHTTP",
            "Effect": "Deny",
            "Action": "*",
            "Resource": "*",
            "Condition": {"Bool": {"aws:SecureTransport": False}}
        }
    ]
}
findings = audit_iam_policy(scoped)
assert findings == [], f"Scoped iam:PassRole + Deny HTTP should pass, got: {findings}"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Forgetting that `s3:ListBucket` applies to the bucket ARN (`arn:aws:s3:::my-bucket`) while `s3:GetObject`/`s3:PutObject` apply to object ARNs (`arn:aws:s3:::my-bucket/*`).',
        'Embedding static IAM access keys in `.env` files, Jupyter notebooks, or Docker images instead of using IAM Roles / Service Accounts.',
        'Allowing `0.0.0.0/0` inbound on port 5432 (PostgreSQL) or 3306 (MySQL) in a Security Group instead of restricting ingress to the ETL Security Group.',
        'Leaving private-subnet Spark/Lambda workloads routing S3 traffic through a NAT Gateway instead of attaching a free S3 Gateway Endpoint.',
      ],
      troubleshooting: [
        {
          problem: 'Pipeline fails with `AccessDenied` when listing files in an S3 prefix despite having `s3:GetObject` on `bucket/*`.',
          fix: 'Add a separate Allow statement granting `s3:ListBucket` on the bucket ARN (`arn:aws:s3:::bucket-name`, without `/*`), optionally scoped with an `s3:prefix` Condition.',
        },
        {
          problem: 'AWS Lambda function inside a private VPC subnet times out when calling an external REST API.',
          fix: 'Ensure the private subnet’s Route Table routes `0.0.0.0/0` to a NAT Gateway placed in a public subnet (which itself routes `0.0.0.0/0` to an Internet Gateway), and verify the Lambda Security Group permits outbound HTTPS (TCP 443).',
        },
      ],
      references: [
        {
          title: 'AWS IAM Best Practices',
          url: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'IAM Policy Evaluation Logic',
          url: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Gateway Endpoints for Amazon S3 (AWS PrivateLink)',
          url: 'https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Amazon VPC Pricing (NAT Gateway)',
          url: 'https://aws.amazon.com/vpc/pricing/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'AWS Key Management Service (KMS) Concepts & Envelope Encryption',
          url: 'https://docs.aws.amazon.com/kms/latest/developerguide/concepts.html',
          publisher: 'Amazon Web Services',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 3: Pricing Models, Cost Control First & Local Emulation     */
    /* ================================================================== */
    {
      id: 'p6-m1-l3-cost-control-and-local-emulation',
      title: 'Cloud Pricing Models, Cost Control First & Zero-Spend Local Practice',
      summary:
        'Understand cloud billing mechanics, 2025–2026 Free Tier changes across AWS/GCP/Azure, mandatory day-one billing guardrails, and how to practice locally for $0 using LocalStack Hobby and RustFS.',
      minutes: 55,
      tier: 'container',
      objectives: [
        'Explain the four primary cloud cost dimensions (compute, storage, network egress, API/query scans) and how elastic bills spiral out of control.',
        'Navigate current 2025–2026 Free Tier rules across AWS (credit-based Free Plan vs Paid Plan), GCP (BigQuery Sandbox + Always Free + Google Skills), and Azure ($200 credit + Fabric 60-day trial).',
        'Configure day-one cost guardrails: billing alerts, query scan caps, resource tagging, and repeatable teardown scripts.',
        'Run LocalStack Hobby (with LOCALSTACK_AUTH_TOKEN) or RustFS locally on both macOS (Apple Silicon) and Linux (including 8 GB RAM laptops) for zero-cost cloud practice.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Cost Control Comes BEFORE Your First Cloud Resource

In a traditional data center, a bug in your SQL join makes a query run slowly. In an elastic cloud, a bug in your SQL join or an unmonitored loop **spends real money automatically**.

Real incidents happen to junior and senior engineers alike:
- Leaving a small **Cloud Composer** (managed Airflow) environment idle for a month: **~$300–$400**.
- Leaving an unpaused **Redshift** or **NAT Gateway + RDS** test stack running across three test environments: **$200–$800/month**.
- Running an unpartitioned \`SELECT *\` on a 10 TB BigQuery table 20 times in a BI refresh loop: \`20 × 10 TiB × $6.25 = $1,250\` in one afternoon.
- Abandoning thousands of failed **S3 multipart uploads**: silently billed as full S3 Standard storage every month forever until a lifecycle rule expires them.

In industry, cloud cost engineering is called **FinOps**. Every ShopFlow engineer installs cost guardrails **before** launching their first cloud resource.

## The Four Pricing Dimensions of Every Cloud

1. **Compute**:
   - *On-Demand*: Pay per second/hour, highest rate, zero commitment.
   - *Reserved / Savings Plans / Committed Use Discounts (CUDs)*: 1- or 3-year commit for **30–72% savings** on steady baseline workloads.
   - *Spot / Preemptible VMs*: Unused cloud capacity at **60–90% discount**, interruptible with 30s–2min notice — **gold** for fault-tolerant Spark worker nodes!
   - *Serverless*: Pay per active vCPU-second, RPU-hour, or TB scanned — $0 when idle.
2. **Storage**:
   - Priced per **GB-month** (or GiB-month) by temperature tier (Hot/Standard vs Infrequent Access vs Archive).
   - **Hidden traps**: *Minimum storage duration* (deleting a Glacier Deep Archive file after 10 days still bills you for all 180 days!) and *retrieval fees* (reading cold archive data costs extra per GB and per 1,000 requests).
3. **Network Egress (Data Gravity)**:
   - Ingress (uploading to the cloud) is almost always **$0**.
   - Internet egress typically starts around **$0.08–$0.09/GB** (after small monthly free allowances). Moving 100 TB out of AWS costs roughly **$8,500–$9,000** — which is why cloud ecosystems exhibit strong "data gravity."
4. **Query Scans & API Requests**:
   - Athena ($5.00/TB scanned, 10 MB minimum) and BigQuery On-Demand ($6.25/TiB scanned, 10 MiB minimum per table) bill by **bytes read from storage**, not rows returned.

## Current Cloud Free Tiers & Sandboxes (2025–2026 Reality)

Cloud free tiers changed significantly — beware of outdated blog posts!

| Provider | Sign-Up / Trial Offer | Zero-Bill Safety Net | Always-Free Highlights for Data Engineers |
| :--- | :--- | :--- | :--- |
| **AWS** *(updated July 2025)* | Replaced old 12-month fixed caps with **up to $200 credits** ($100 at signup + up to $100 via 5 guided starter tasks). | **Free Plan** at signup blocks pay-as-you-go charges completely (expires at 6 mo or credit exhaustion; curated eligible services). **Paid Plan** unlocks all services (unused credits carry over up to 12 months from signup; PAYG thereafter). | **Lambda** (1M req/mo), **DynamoDB** (25 GB), **Glue Data Catalog** (first 1M objects & 1M req/mo), **SNS/SQS** allowances. |
| **Google Cloud** | **$300 credit for 90 days** (no auto-charge after trial ends unless you explicitly upgrade to a paid billing account). | **BigQuery Sandbox** requires **no credit card** at all! (Tables expire after 60 days; streaming inserts disabled.) Plus **Google Skills** (\`skills.google\`, formerly *Cloud Skills Boost*) grants 35 free monthly lab credits. | **BigQuery** (1 TiB queries/mo + 10 GiB storage), **GCS** (5 GB-mo in \`us-central1\`/\`us-east1\`/\`us-west1\`), **Pub/Sub** (10 GB/mo). |
| **Microsoft Azure & Fabric** | **$200 Azure credit for 30 days** + 12 months of selected free monthly amounts. | Must manually upgrade to Pay-As-You-Go after $200 / 30 days. **Fabric 60-day trial** provisions an F4 or F64 trial capacity + 1 TB OneLake separately. | **65+ Always Free** services (Azure Functions 1M req/mo, Cosmos DB 1000 RU/s); Fabric trial gives full Lakehouse/OneLake access for 60 days. |

\`\`\`mermaid
flowchart TD
    L1["Layer 1: Local Emulation ($0)<br/>LocalStack Hobby / RustFS / DuckDB<br/>Develop & test 90% of code offline"]
    L2["Layer 2: Sandboxes & Free Plans ($0)<br/>BigQuery Sandbox / AWS Free Plan / Fabric Trial"]
    L3["Layer 3: Hard Technical Guardrails<br/>Athena Workgroup Byte Cap / BQ maximum_bytes_billed<br/>S3 Lifecycle + Abort Incomplete Multipart Uploads"]
    L4["Layer 4: Financial Visibility<br/>$5 Budget Alert + Mandatory Tags (env, owner, project)"]
    L5["Layer 5: Automated Teardown<br/>terraform destroy / az group delete after every lab"]

    L1 --> L2 --> L3 --> L4 --> L5
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m1-l3-q1',
              prompt:
                'Under AWS’s updated Free Tier model (effective July 15, 2025 for new accounts), what is the key difference between choosing the Free Plan vs. the Paid Plan at signup?',
              options: [
                'The Free Plan lasts 12 months with unlimited EC2, while the Paid Plan lasts 3 months.',
                'The Free Plan guarantees zero unexpected charges by blocking pay-as-you-go billing (expiring after 6 months or when up to $200 in credits run out, with a subset of services), whereas the Paid Plan unlocks all services and bills pay-as-you-go once credits are used.',
                'The Free Plan includes free Amazon Redshift and EMR clusters indefinitely.',
                'There is no difference; both plans automatically charge your credit card once $100 is spent.',
              ],
              answer: 1,
              explanation:
                'AWS replaced its legacy 12-month per-service caps with a 6-month credit model (up to $200: $100 initial + up to $100 earned from learning activities). The Free Plan protects beginners with a zero-billing guarantee on eligible services, while the Paid Plan unlocks every AWS service and switches to PAYG when credits expire.',
              tags: ['aws-free-tier', 'cloud-cost-control'],
            },
            {
              kind: 'truefalse',
              id: 'p6-m1-l3-q2',
              prompt:
                'You must enter a credit card and activate a paid Google Cloud Billing account before you can query datasets in the BigQuery Sandbox.',
              answer: false,
              explanation:
                'False! The BigQuery Sandbox requires NO credit card and no billing account, and still gives you the full Always Free allowance (1 TiB of query processing and 10 GiB of active storage per month), with 60-day table expiration.',
              tags: ['gcp-free-tier', 'bigquery-sandbox', 'cloud-cost-control'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Day-One Cost Guardrails & Teardown Discipline

Whenever you *do* use a real cloud account, run these three steps on day one:

1. **Create a $5 Monthly Budget Alert**:
   - **AWS**: AWS Budgets -> Zero-spend or $5 monthly cost budget (alert at 50% actual and 80% forecasted) + CloudWatch Billing Alarm in \`us-east-1\`.
   - **GCP**: Cloud Billing -> Budgets & alerts -> $5 monthly target, email alerts at 50%, 90%, 100%.
   - **Azure**: Cost Management -> Budgets -> $5 monthly alert, and put **every lab inside one Resource Group** so \`az group delete -n rg-shopflow-lab --yes\` wipes every disk, NIC, IP, and database cleanly.
2. **Tag Everything**: Attach \`project\`, \`owner\`, and \`env=lab\` tags to every resource so Cost Explorer tells you *who* owns every penny.
3. **Never Trust Console Memory for Teardown**: Provision labs with Terraform or a shell script that includes an explicit cleanup section checking NAT Gateways, Elastic IPs, RDS instances, Redshift namespaces, and Cloud Composer environments.

## Zero-Spend Local Practice: LocalStack Hobby & RustFS (2026 Setup)

You do **not** need a credit card to practice S3, IAM, STS, Lambda, SQS, and \`awscli\`/\`boto3\`. Run a local AWS emulator or S3-compatible object store in Docker!

> **Critical 2026 Ecosystem Changes (Beware Outdated Tutorials!):**
> 1. **LocalStack Unified Image (\`v2026.03.0+\`, March 2026):** Running \`localstack/localstack\` now requires a free Hobby account **\`LOCALSTACK_AUTH_TOKEN\`** from \`app.localstack.cloud\` passed as an environment variable.
> 2. **MinIO's community edition is archived (checked 2026-12-03):** the \`minio/minio\` GitHub repository is archived and its README opens with "THIS REPOSITORY IS NO LONGER MAINTAINED". The last release (\`RELEASE.2025-10-15T17-29-55Z\`) was source-only, with no prebuilt images or binaries, and the old \`minio/minio\` repository no longer resolves on Docker Hub. The vendor now points to its commercial **AIStor** (a free single-node edition exists under a vendor licence). Plenty of companies still run older MinIO clusters, so you will meet it at work, but do not start new practice on it. The academy's one local S3 is **RustFS** (Apache-2.0, pinned \`rustfs/rustfs:1.0.7\`, amd64 + arm64).

### Hardware & RAM Budget (8 GB Linux Laptop Friendly!)
- **LocalStack Hobby (trimmed services):** Set \`SERVICES=s3,iam,sts,lambda\` and cap container RAM to \`--memory=1536m\`. Idle footprint is **~500 MB–1.0 GB** — smooth on both an **8 GB Ryzen 3 Linux laptop** and a **16 GB MacBook Air (Apple Silicon)**.
- **RustFS (the S3-only store):** if you only need S3 APIs (\`aws s3\`, \`boto3\`, DuckDB \`s3://\`, Polars, Iceberg), run **RustFS**. It idled at about **30 MB RAM** in our test (v1.0.7, Apple Silicon, \`docker stats\`), so a \`--memory=384m\` cap is generous, and it ships a web console. Its S3 coverage includes multipart upload, presigned URLs, versioning and event notifications. **Garage** (AGPL-3.0) is smaller still, but it has no bucket versioning and no S3 bucket policies, so it cannot run the versioning drills.

### Setup on macOS (Apple Silicon)
\`\`\`bash
# 1. Install AWS CLI (native ARM64)
brew install awscli

# 2. Ensure Docker Desktop or Colima (lighter on RAM!) is running:
#    brew install colima docker && colima start --cpu 2 --memory 2

# 3. Export your free Hobby token from https://app.localstack.cloud (store in .env, never commit!)
export LOCALSTACK_AUTH_TOKEN="ls-your-free-hobby-token"

# 4. Start lightweight LocalStack (only S3, IAM, STS)
docker run -d --name localstack \\
  --memory=1536m \\
  -p 127.0.0.1:4566:4566 \\
  -e LOCALSTACK_AUTH_TOKEN="$LOCALSTACK_AUTH_TOKEN" \\
  -e SERVICES=s3,iam,sts \\
  -e DEBUG=0 \\
  localstack/localstack:latest

# 5. Configure a dedicated localstack profile (fake keys only!)
aws configure set aws_access_key_id test --profile localstack
aws configure set aws_secret_access_key test --profile localstack
aws configure set region us-east-1 --profile localstack

# 6. Verify S3 works locally at $0
aws --profile localstack --endpoint-url=http://localhost:4566 s3 mb s3://shopflow-raw
aws --profile localstack --endpoint-url=http://localhost:4566 s3 ls
\`\`\`

### Setup on Linux (Ubuntu / Debian — 8 GB RAM Friendly)
\`\`\`bash
# 1. Install AWS CLI v2 (x86_64)
sudo apt-get update && sudo apt-get install -y unzip curl
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o /tmp/awscliv2.zip
unzip -q /tmp/awscliv2.zip -d /tmp && sudo /tmp/aws/install
rm -rf /tmp/aws /tmp/awscliv2.zip

# 2. Start LocalStack Hobby with a 1.5 GB memory cap (native Linux Docker Engine, zero VM overhead!)
docker run -d --name localstack \\
  --memory=1536m \\
  -p 127.0.0.1:4566:4566 \\
  -e LOCALSTACK_AUTH_TOKEN="$LOCALSTACK_AUTH_TOKEN" \\
  -e SERVICES=s3,iam,sts \\
  -e DEBUG=0 \\
  localstack/localstack:latest

# 3. Lightweight S3-only store (RustFS: Apache 2.0, ~30 MB RAM idle, web console at http://localhost:9001/rustfs/console/):
docker run -d --name rustfs \\
  --memory=384m \\
  -p 127.0.0.1:9000:9000 -p 127.0.0.1:9001:9001 \\
  -e RUSTFS_ACCESS_KEY=rustfsadmin \\
  -e RUSTFS_SECRET_KEY=rustfsadmin \\
  rustfs/rustfs:1.0.7 /data

# 4. Same AWS CLI, different endpoint and credentials (path-style is automatic for custom endpoints):
AWS_ACCESS_KEY_ID=rustfsadmin AWS_SECRET_ACCESS_KEY=rustfsadmin AWS_DEFAULT_REGION=us-east-1 \\
  aws --endpoint-url http://localhost:9000 s3 mb s3://shopflow-raw
\`\`\`

### Clean Teardown (Free Your RAM Immediately After Practice)
\`\`\`bash
docker rm -f localstack 2>/dev/null || true
docker rm -f rustfs 2>/dev/null || true
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'LocalStack Hobby vs. Paid Tier Coverage',
          md: 'LocalStack’s free Hobby Plan (requiring a free `LOCALSTACK_AUTH_TOKEN` since v2026.03.0) emulates core services like **S3, IAM, STS, Lambda, SQS, SNS, Kinesis, and DynamoDB** cleanly, while advanced analytics services like **Athena, Glue, EMR, and Redshift** require paid tiers. For free local SQL over S3 Parquet files, combine **RustFS (or LocalStack) + DuckDB** locally — and use **BigQuery Sandbox** for free real-cloud serverless SQL!',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m1-l3-q3',
              prompt:
                'You are studying AWS S3 and Python `boto3` workflows on an 8 GB RAM Linux laptop and want the absolute lightest zero-cost local S3 emulator. Which setup uses the least memory?',
              options: [
                'Running LocalStack with every service enabled and no Docker memory limit.',
                'Running RustFS (`--memory=384m`) for S3-only drills, or LocalStack Hobby trimmed to `SERVICES=s3,iam,sts` with `--memory=1536m`.',
                'Provisioning a live 8-node Amazon EMR cluster in `us-east-1`.',
                'Installing a full Windows VM inside VirtualBox.',
              ],
              answer: 1,
              explanation:
                'A modern open-source S3-compatible store like RustFS idles at roughly 30 MB (v1.0.7, measured with `docker stats`) and replaces the archived MinIO community image for S3-only drills, and trimming LocalStack Hobby to `SERVICES=s3,iam,sts` keeps an 8 GB Linux laptop responsive at $0.',
              tags: ['local-emulation', 'cloud-cost-control'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-monthly-cloud-cost-estimator',
            kind: 'python',
            title: 'Build a Monthly AWS Data Stack Cost Estimator',
            difficulty: 'intermediate',
            tags: ['cloud-cost-control', 'aws-pricing', 'finops'],
            xp: 150,
            prompt: `Before approving ShopFlow's new analytics pipeline, Finance wants an exact monthly cost estimate and a top cost-optimization recommendation.

Implement \`estimate_monthly_aws_cost(usage: dict) -> dict\` using these real \`us-east-1\` baseline rates:
- **S3 Storage**:
  - \`s3_standard_gb\`: **$0.023 / GB-month**
  - \`s3_glacier_deep_gb\`: **$0.00099 / GB-month**
- **Amazon Athena**:
  - \`athena_queries\`: a list of floats representing **MB scanned per query**.
  - Remember AWS's rule: **each query has a 10 MB minimum** (\`max(mb, 10.0)\`)!
  - Convert total billed MB to TB using \`1_000_000 MB = 1 TB\` and multiply by **$5.00 / TB**.
- **VPC NAT Gateway**:
  - If \`use_s3_gateway_endpoint\` is \`True\`, S3 traffic through NAT is **$0**.
  - If \`use_s3_gateway_endpoint\` is \`False\`, bill \`nat_hours * 0.045 + nat_s3_gb * 0.045\`.
  - If \`use_s3_gateway_endpoint\` is \`True\`, you still pay \`nat_hours * 0.045\` (for outbound external APIs), just **$0** for \`nat_s3_gb\`.
- **Redshift Serverless**:
  - \`redshift_rpu_hours\`: **$0.375 / RPU-hour**

Return a dict with:
- \`"s3_usd"\`, \`"athena_usd"\`, \`"nat_usd"\`, \`"redshift_usd"\`, \`"total_usd"\` (each rounded to 2 decimals; compute \`total_usd\` from the unrounded sum then round to 2 decimals)
- \`"top_cost_driver"\`: one of \`"s3"\`, \`"athena"\`, \`"nat"\`, \`"redshift"\` (the category with the highest unrounded USD cost; break ties in that order).`,
            starter: `def estimate_monthly_aws_cost(usage: dict) -> dict:
    """Estimate monthly AWS data engineering costs and identify the top cost driver."""
    # TODO: Calculate s3, athena (with 10 MB min per query), nat, redshift, total, and top_cost_driver
    return {}
`,
            hints: [
              'For Athena, apply the 10 MB minimum to EACH query individually: billed_mb = sum(max(q_mb, 10.0) for q_mb in usage["athena_queries"]), then athena = (billed_mb / 1_000_000.0) * 5.0.',
              'For NAT Gateway, always include usage["nat_hours"] * 0.045; only add usage["nat_s3_gb"] * 0.045 when not usage["use_s3_gateway_endpoint"].',
              'Find top_cost_driver by comparing the four unrounded category costs in order ("s3", "athena", "nat", "redshift") with max(..., key=lambda item: item[1]).',
            ],
            solution: `def estimate_monthly_aws_cost(usage: dict) -> dict:
    """Estimate monthly AWS data engineering costs and identify the top cost driver."""
    s3_cost = (
        usage["s3_standard_gb"] * 0.023
        + usage["s3_glacier_deep_gb"] * 0.00099
    )

    billed_athena_mb = sum(max(mb, 10.0) for mb in usage["athena_queries"])
    athena_cost = (billed_athena_mb / 1_000_000.0) * 5.0

    nat_data_cost = (
        0.0 if usage["use_s3_gateway_endpoint"] else usage["nat_s3_gb"] * 0.045
    )
    nat_cost = usage["nat_hours"] * 0.045 + nat_data_cost

    redshift_cost = usage["redshift_rpu_hours"] * 0.375
    total_cost = s3_cost + athena_cost + nat_cost + redshift_cost

    categories = [
        ("s3", s3_cost),
        ("athena", athena_cost),
        ("nat", nat_cost),
        ("redshift", redshift_cost),
    ]
    top_driver = max(categories, key=lambda item: item[1])[0]

    return {
        "s3_usd": round(s3_cost, 2),
        "athena_usd": round(athena_cost, 2),
        "nat_usd": round(nat_cost, 2),
        "redshift_usd": round(redshift_cost, 2),
        "total_usd": round(total_cost, 2),
        "top_cost_driver": top_driver,
    }
`,
            solutionExplanation: `This estimator captures three real-world AWS billing nuances that frequently surprise engineers: (1) Glacier Deep Archive is **~23x cheaper** than S3 Standard (\`$0.00099\` vs \`$0.023/GB\`), (2) Athena's **10 MB minimum per query** penalizes thousands of tiny unbatched queries, and (3) enabling an **S3 Gateway Endpoint** zeros out the \`$0.045/GB\` NAT data-processing fee while keeping the base NAT hourly fee only if private subnets still reach external internet APIs.`,
            tests: [
              {
                name: 'Missing S3 Gateway Endpoint makes NAT the top cost driver',
                code: `res = estimate_monthly_aws_cost({
    "s3_standard_gb": 2000,
    "s3_glacier_deep_gb": 10000,
    "athena_queries": [5000.0, 2500.0, 1.5, 2.0],
    "nat_hours": 730,
    "nat_s3_gb": 15000,
    "use_s3_gateway_endpoint": False,
    "redshift_rpu_hours": 100,
})
assert res["s3_usd"] == 55.9, f"Expected 55.9, got {res.get('s3_usd')}"
assert res["athena_usd"] == 0.04, f"Expected 0.04, got {res.get('athena_usd')}"
assert res["nat_usd"] == 707.85, f"Expected 707.85, got {res.get('nat_usd')}"
assert res["redshift_usd"] == 37.5, f"Expected 37.5, got {res.get('redshift_usd')}"
assert res["total_usd"] == 801.29, f"Expected 801.29, got {res.get('total_usd')}"
assert res["top_cost_driver"] == "nat", f"Expected nat, got {res.get('top_cost_driver')}"`,
              },
              {
                name: 'Enabling S3 Gateway Endpoint drops NAT cost dramatically',
                code: `res = estimate_monthly_aws_cost({
    "s3_standard_gb": 2000,
    "s3_glacier_deep_gb": 10000,
    "athena_queries": [5000.0, 2500.0, 1.5, 2.0],
    "nat_hours": 730,
    "nat_s3_gb": 15000,
    "use_s3_gateway_endpoint": True,
    "redshift_rpu_hours": 100,
})
assert res["nat_usd"] == 32.85, f"Expected 32.85, got {res.get('nat_usd')}"
assert res["total_usd"] == 126.29, f"Expected 126.29, got {res.get('total_usd')}"
assert res["top_cost_driver"] == "s3", f"Expected s3, got {res.get('top_cost_driver')}"`,
              },
              {
                name: 'Many tiny Athena queries enforce the 10 MB per-query minimum',
                code: `res = estimate_monthly_aws_cost({
    "s3_standard_gb": 10,
    "s3_glacier_deep_gb": 0,
    "athena_queries": [0.5] * 10000,  # 10,000 tiny queries -> 100,000 MB billed = 0.1 TB = $0.50
    "nat_hours": 0,
    "nat_s3_gb": 0,
    "use_s3_gateway_endpoint": True,
    "redshift_rpu_hours": 0,
})
assert res["athena_usd"] == 0.5, f"Expected 0.5, got {res.get('athena_usd')}"
assert res["top_cost_driver"] == "athena", f"Expected athena, got {res.get('top_cost_driver')}"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Assuming deleting a Glacier or Archive object after 5 days avoids charges — minimum storage duration rules (30, 90, or 180 days) still bill for the full minimum period.',
        'Starting LocalStack with default settings on an 8 GB Linux laptop without setting `SERVICES=...` and `--memory=1g`, starving the OS of memory.',
        'Forgetting to set a lifecycle rule to abort incomplete S3 multipart uploads after 7 days.',
        'Relying on manual console clicks to tear down lab infrastructure instead of a repeatable script or Resource Group deletion, leaving paid NAT Gateways or Elastic IPs behind.',
      ],
      troubleshooting: [
        {
          problem: 'AWS CLI complains `Unable to locate credentials` when running against LocalStack.',
          fix: 'Pass `--profile localstack` (configured with dummy `test`/`test` credentials) and `--endpoint-url=http://localhost:4566`, or export `AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION=us-east-1`.',
        },
        {
          problem: 'RustFS prints `permission denied` on startup, or its console at `http://localhost:9001/` answers 403.',
          fix: 'The container runs as user 10001, so a bind-mounted host folder must be owned by it (`sudo chown -R 10001:10001 ./data`), or use a named Docker volume instead. The console is served under `/rustfs/console/`; the bare `/` path returns 403 by design.',
        },
        {
          problem: 'Docker container feels sluggish on an 8 GB RAM Linux laptop.',
          fix: 'Stop unused containers (`docker ps`), restrict LocalStack Hobby to `SERVICES=s3,iam,sts` with `--memory=1536m`, or switch to RustFS (`--memory=384m`) when practicing S3-only workflows.',
        },
      ],
      references: [
        {
          title: 'AWS Free Tier Overview & Plan Details',
          url: 'https://aws.amazon.com/free/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'AWS Budgets Documentation',
          url: 'https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Google Cloud Free Program & BigQuery Sandbox',
          url: 'https://cloud.google.com/free/docs/free-cloud-features',
          publisher: 'Google Cloud',
        },
        {
          title: 'LocalStack Official Documentation',
          url: 'https://docs.localstack.cloud/',
          publisher: 'LocalStack',
        },
        {
          title: 'RustFS Documentation (Apache 2.0 S3-Compatible Local Object Store)',
          url: 'https://docs.rustfs.com/',
          publisher: 'RustFS',
        },
        {
          title: 'RustFS releases and S3 compatibility matrix',
          url: 'https://github.com/rustfs/rustfs',
          publisher: 'RustFS',
        },
        {
          title: 'MinIO community repository (archived; read the notice at the top of the README)',
          url: 'https://github.com/minio/minio',
          publisher: 'MinIO',
        },
        {
          title: 'Garage S3 compatibility status (AGPL-3.0; no bucket versioning)',
          url: 'https://garagehq.deuxfleurs.fr/documentation/reference-manual/s3-compatibility/',
          publisher: 'Deuxfleurs',
        },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p6-m1-q1',
      prompt: 'Which cloud model requires your team to patch the Linux operating system and manage database backup scripts yourself?',
      options: ['IaaS (e.g., PostgreSQL installed on EC2)', 'PaaS (e.g., Amazon RDS)', 'Serverless (e.g., Amazon Athena)', 'SaaS (e.g., Microsoft Fabric)'],
      answer: 0,
      explanation: 'In IaaS, the provider manages physical servers and the hypervisor, while you remain responsible for OS patching, runtime installation, and database administration.',
      tags: ['cloud-service-models'],
    },
    {
      kind: 'truefalse',
      id: 'p6-m1-q2',
      prompt: 'Running an on-demand serverless data pipeline is always cheaper than reserved IaaS VMs, even when the workload runs continuously at 100% utilization 24/7.',
      answer: false,
      explanation: 'False. Serverless carries a higher effective unit rate in exchange for scaling to zero. For steady 24/7 high-utilization workloads, 1-to-3-year reserved compute is usually substantially cheaper.',
      tags: ['cloud-service-models', 'cloud-cost-control'],
    },
    {
      kind: 'mcq',
      id: 'p6-m1-q3',
      prompt: 'What is the primary architectural purpose of Availability Zones (AZs) inside a cloud Region?',
      options: [
        'To satisfy international GDPR data residency across different continents.',
        'To isolate physical power, cooling, and network faults while maintaining low-latency links (< 2 ms) for high availability.',
        'To cache static website images near end users.',
        'To eliminate all network data-transfer fees between VMs.',
      ],
      answer: 1,
      explanation: 'AZs are physically separated data centers within one Region connected by low-latency fiber, enabling fault-tolerant architectures. Cross-AZ VM traffic still incurs transfer fees.',
      tags: ['regions-azs'],
    },
    {
      kind: 'mcq',
      id: 'p6-m1-q4',
      prompt: 'Under the Shared Responsibility Model for Amazon RDS (PaaS), which task is YOUR data team’s responsibility?',
      options: [
        'Replacing failed physical NVMe drives in the data center.',
        'Applying underlying host OS kernel security patches.',
        'Managing database user privileges, Security Group inbound rules, and PII masking.',
        'Securing physical badge entry to the server room.',
      ],
      answer: 2,
      explanation: 'For PaaS databases like RDS, the provider handles hardware and host OS patching, while you remain responsible for network firewall rules (Security Groups), database credentials/roles, and data governance.',
      tags: ['shared-responsibility'],
    },
    {
      kind: 'fill',
      id: 'p6-m1-q5',
      prompt: 'In cloud IAM policy evaluation, an Explicit ___ always overrides any Explicit Allow.',
      answers: [['deny']],
      explanation: 'IAM evaluates Explicit Deny > Explicit Allow > Implicit Deny. Even AdministratorAccess cannot bypass an Explicit Deny.',
      tags: ['iam-evaluation'],
    },
    {
      kind: 'mcq',
      id: 'p6-m1-q6',
      prompt: 'Why should production data pipelines on EC2, Glue, or GitHub Actions authenticate via IAM Roles / OIDC instead of static IAM User access keys?',
      options: [
        'Static keys cannot access Amazon S3 buckets.',
        'IAM Roles issue short-lived, automatically rotated temporary credentials via STS, eliminating permanent leaked secrets.',
        'IAM Roles bypass all bucket policies for faster execution.',
        'Static keys cost $50/month per user.',
      ],
      answer: 1,
      explanation: 'IAM Roles never store permanent secret keys; services obtain short-lived STS tokens that automatically expire and rotate, shrinking the blast radius if compromised.',
      tags: ['iam-roles', 'cloud-security'],
    },
    {
      kind: 'mcq',
      id: 'p6-m1-q7',
      prompt: 'Your ETL role has `"Action": ["s3:GetObject"]` on `"arn:aws:s3:::shopflow-raw/*"`, yet `aws s3 ls s3://shopflow-raw/` fails with `AccessDenied`. Why?',
      options: [
        'S3 requires `s3:PutObject` before listing objects.',
        '`s3:ListBucket` is missing and must be granted on the bucket ARN (`arn:aws:s3:::shopflow-raw`, without `/*`).',
        'Wildcards are forbidden in S3 object ARNs.',
        'You must put the role inside a public subnet to list S3 buckets.',
      ],
      answer: 1,
      explanation: 'In AWS S3 IAM, bucket-level actions like `s3:ListBucket` target the bucket ARN (`arn:aws:s3:::bucket`), whereas object-level actions (`s3:GetObject`, `s3:PutObject`) target `arn:aws:s3:::bucket/*`.',
      tags: ['iam-policies', 'least-privilege'],
    },
    {
      kind: 'truefalse',
      id: 'p6-m1-q8',
      prompt: 'An AWS Security Group is stateful, meaning if you allow inbound TCP port 5432 from an ETL subnet, the database’s response packets are automatically allowed back out.',
      answer: true,
      explanation: 'True. Security Groups track connection state so return traffic for an allowed inbound or outbound connection is automatically permitted (unlike stateless Network ACLs).',
      tags: ['vpc-networking'],
    },
    {
      kind: 'mcq',
      id: 'p6-m1-q9',
      prompt: 'Which VPC component routes private-subnet traffic directly to Amazon S3 over the private AWS backbone with $0 hourly and $0 per-GB charges?',
      options: ['NAT Gateway', 'Internet Gateway (IGW)', 'S3 Gateway VPC Endpoint', 'Application Load Balancer'],
      answer: 2,
      explanation: 'An S3 Gateway VPC Endpoint is completely free ($0/hr, $0/GB) and avoids both public internet routing and NAT Gateway’s $0.045/GB data-processing charge.',
      tags: ['vpc-networking', 's3-gateway-endpoint'],
    },
    {
      kind: 'mcq',
      id: 'p6-m1-q10',
      prompt: 'Why is cloud internet egress pricing (~$0.08–$0.09/GB) considered a major driver of "data gravity"?',
      options: [
        'Because uploading data into the cloud is very expensive.',
        'Because moving hundreds of terabytes OUT of a cloud provider or continuously across clouds generates huge network bills, encouraging compute to stay near the data.',
        'Because cloud providers throttle downloads to 1 MB/s.',
        'Because object storage cannot be read from another VPC.',
      ],
      answer: 1,
      explanation: 'Ingress into clouds is generally free, whereas egress out to the internet or another provider costs ~$0.08–$0.12/GB. This makes it economical to colocate analytics compute where the large dataset already lives.',
      tags: ['data-gravity', 'cloud-cost-control'],
    },
    {
      kind: 'fill',
      id: 'p6-m1-q11',
      prompt: 'To practice S3, IAM, and STS APIs locally at $0 with Docker and AWS CLI, engineers run ___ (or the lightweight open-source S3-only store RustFS).',
      answers: [['localstack']],
      explanation: 'LocalStack emulates AWS APIs locally on port 4566 (`--endpoint-url=http://localhost:4566`) so you can test Terraform, boto3, and AWS CLI workflows with zero cloud spend.',
      tags: ['local-emulation', 'cloud-cost-control'],
    },
    {
      kind: 'mcq',
      id: 'p6-m1-q12',
      prompt: 'Which set of day-one FinOps controls best prevents a learning or staging cloud account from generating a surprise $500 invoice?',
      options: [
        'Using the root account for all labs so bills appear in one place.',
        'Setting a $5 monthly budget alert, enforcing query byte limits, tagging lab resources, and running automated teardown scripts after each session.',
        'Keeping all databases in public subnets so you don’t need a NAT Gateway.',
        'Disabling CloudTrail and CloudWatch logs to save pennies on log storage.',
      ],
      answer: 1,
      explanation: 'Defense-in-depth FinOps combines proactive caps (budgets + query byte limits), ownership visibility (tags), and automated cleanup — never sacrificing security (root usage, public DBs, or disabling audit logs).',
      tags: ['cloud-cost-control', 'finops'],
    },
  ],
  assignment: {
    title: 'Day-1 FinOps Audit: Detect Untagged Resources & Runaway Spend in Cloud Billing Logs',
    md: `Every major cloud exports line-item billing tables (AWS Cost & Usage Report, GCP Billing Export to BigQuery, Azure Cost Management exports). Your team lead asks you to run a SQL FinOps audit over ShopFlow's monthly cloud billing export to flag services that exceeded budget thresholds or lack an \`owner\` tag so Finance can shut down orphaned lab stacks.`,
    exercise: {
      id: 'p6-ex-m1-billing-audit-sql',
      kind: 'sql',
      title: 'Audit Cloud Billing Export for Untagged & High-Spend Services',
      difficulty: 'intermediate',
      tags: ['finops', 'cloud-cost-control', 'sql-aggregation'],
      xp: 160,
      datasets: [],
      setup: `CREATE TABLE cloud_billing_export (
  usage_id INT PRIMARY KEY,
  usage_date DATE NOT NULL,
  service_name TEXT NOT NULL,
  region TEXT NOT NULL,
  env_tag TEXT,
  owner_tag TEXT,
  usage_gb NUMERIC(12,2) NOT NULL,
  cost_usd NUMERIC(10,2) NOT NULL
);

INSERT INTO cloud_billing_export VALUES
  (1,  '2026-03-01', 'NAT Gateway',       'us-east-1', 'prod', 'data-platform', 4200.00, 221.85),
  (2,  '2026-03-02', 'NAT Gateway',       'us-east-1', 'prod', 'data-platform', 4800.00, 248.85),
  (3,  '2026-03-01', 'Amazon S3',         'us-east-1', 'prod', 'data-platform', 2500.00,  57.50),
  (4,  '2026-03-02', 'Amazon S3',         'us-east-1', 'lab',  NULL,            1200.00,  27.60),
  (5,  '2026-03-03', 'Redshift Serverless','us-east-1','lab',  NULL,               0.00, 144.00),
  (6,  '2026-03-04', 'Redshift Serverless','us-east-1','lab',  '',                 0.00, 144.00),
  (7,  '2026-03-03', 'Amazon Athena',     'us-east-1', 'prod', 'analytics',     3000.00,  15.00),
  (8,  '2026-03-04', 'Amazon Athena',     'us-east-1', 'prod', 'analytics',     5000.00,  25.00),
  (9,  '2026-03-04', 'AWS Glue',          'us-east-1', 'prod', 'data-platform',    0.00,  66.00),
  (10, '2026-03-05', 'NAT Gateway',       'eu-west-1', 'lab',  NULL,            1000.00,  77.85);
`,
      prompt: `Query \`cloud_billing_export\` to produce a service-level FinOps summary for **March 2026** (\`usage_date >= '2026-03-01' AND usage_date < '2026-04-01'\`).

Return one row per \`service_name\` with these exact columns:
- \`service_name\`
- \`total_cost_usd\`: \`ROUND(SUM(cost_usd), 2)\`
- \`untagged_cost_usd\`: \`ROUND(SUM(CASE WHEN owner_tag IS NULL OR TRIM(owner_tag) = '' THEN cost_usd ELSE 0 END), 2)\`
- \`untagged_pct\`: percentage of that service's spend that lacks an owner tag, computed as \`ROUND(100.0 * SUM(CASE WHEN owner_tag IS NULL OR TRIM(owner_tag) = '' THEN cost_usd ELSE 0 END) / NULLIF(SUM(cost_usd), 0), 1)\`

Filter to include **only** services where \`SUM(cost_usd) >= 50.00\`, and order by \`total_cost_usd DESC, service_name ASC\`.`,
      starter: `SELECT
  service_name
  -- TODO: add total_cost_usd, untagged_cost_usd, untagged_pct
FROM cloud_billing_export
WHERE usage_date >= '2026-03-01' AND usage_date < '2026-04-01'
GROUP BY service_name
-- TODO: filter total spend >= 50.00 and order properly
;
`,
      hints: [
        'Treat both NULL and blank strings as untagged: `owner_tag IS NULL OR TRIM(owner_tag) = \'\'`.',
        'Use `HAVING SUM(cost_usd) >= 50.00` to drop low-cost services like Amazon Athena ($40.00 total).',
        'Multiply by `100.0` (not integer `100`) and divide by `NULLIF(SUM(cost_usd), 0)` before `ROUND(..., 1)` so PostgreSQL performs decimal division safely.',
      ],
      solution: `SELECT
  service_name,
  ROUND(SUM(cost_usd), 2) AS total_cost_usd,
  ROUND(
    SUM(CASE WHEN owner_tag IS NULL OR TRIM(owner_tag) = '' THEN cost_usd ELSE 0 END),
    2
  ) AS untagged_cost_usd,
  ROUND(
    100.0 * SUM(CASE WHEN owner_tag IS NULL OR TRIM(owner_tag) = '' THEN cost_usd ELSE 0 END)
      / NULLIF(SUM(cost_usd), 0),
    1
  ) AS untagged_pct
FROM cloud_billing_export
WHERE usage_date >= '2026-03-01' AND usage_date < '2026-04-01'
GROUP BY service_name
HAVING SUM(cost_usd) >= 50.00
ORDER BY total_cost_usd DESC, service_name ASC;
`,
      solutionExplanation: `This query mirrors a real FinOps report over AWS CUR or GCP Billing Exports: filtering with half-open date bounds (\`>=\` / \`<\`) preserves partition pruning, conditional aggregation quantifies orphaned spend where \`owner_tag\` is missing or empty, and \`HAVING SUM(cost_usd) >= 50.00\` focuses engineering attention on material spend — immediately spotlighting the **$288.00 of 100% untagged lab Redshift Serverless spend** and **$548.55 of NAT Gateway charges**.`,
      checks: [
        {
          type: 'resultMatches',
          name: 'FinOps service spend and untagged percentage summary matches expected',
          ordered: true,
          expected: `SELECT
  service_name,
  ROUND(SUM(cost_usd), 2) AS total_cost_usd,
  ROUND(
    SUM(CASE WHEN owner_tag IS NULL OR TRIM(owner_tag) = '' THEN cost_usd ELSE 0 END),
    2
  ) AS untagged_cost_usd,
  ROUND(
    100.0 * SUM(CASE WHEN owner_tag IS NULL OR TRIM(owner_tag) = '' THEN cost_usd ELSE 0 END)
      / NULLIF(SUM(cost_usd), 0),
    1
  ) AS untagged_pct
FROM cloud_billing_export
WHERE usage_date >= '2026-03-01' AND usage_date < '2026-04-01'
GROUP BY service_name
HAVING SUM(cost_usd) >= 50.00
ORDER BY total_cost_usd DESC, service_name ASC;`,
        },
      ],
    },
  },
};
