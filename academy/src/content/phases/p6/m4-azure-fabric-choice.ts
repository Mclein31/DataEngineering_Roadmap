import type { Module } from '../../types';

export const m4AzureFabricChoice: Module = {
  id: 'p6-m4-azure-fabric-choice',
  title: 'Azure, Microsoft Fabric, Databricks, Snowflake & Cloud Choice',
  summary:
    'Navigate Microsoft’s data engineering ecosystem (ADLS Gen2, Data Factory, Synapse vs. Microsoft Fabric, and Azure Databricks), master Snowflake’s decoupled warehouse architecture, and compare platforms head-to-head to make sound cloud and multi-cloud decisions.',
  objectives: [
    'Explain how ADLS Gen2 (Hierarchical Namespace), Azure Data Factory, Azure Synapse Analytics, and Azure Databricks (Auto Loader, Lakeflow, DABs, Unity Catalog) fit together in enterprise Azure architectures.',
    'Articulate Microsoft’s current positioning of Microsoft Fabric (flagship SaaS analytics platform) vs. Azure Synapse Analytics (maintained PaaS), including the DP-203 -> DP-700 certification transition.',
    'Design OneLake architectures using Delta Parquet, OneLake Shortcuts, Mirroring, Eventhouse/KQL, Direct Lake Power BI, and pausable F-SKU capacities.',
    'Architect and cost-optimize Snowflake workloads using Virtual Warehouses, auto-suspend, micro-partitions, clustering keys, Snowpipe, Zero-Copy Cloning, and Apache Iceberg tables.',
    'Map equivalent data engineering services across AWS, GCP, Azure/Fabric, Databricks, and Snowflake, distinguishing expensive active-active egress traps from pragmatic open-format portability.',
  ],
  lessons: [
    /* ================================================================== */
    /* LESSON 1: Core Azure Data Stack                                    */
    /* ================================================================== */
    {
      id: 'p6-m4-l1-azure-data-stack',
      title: 'Core Azure Data Engineering: ADLS Gen2, Data Factory, Synapse & Azure Databricks',
      summary:
        'Understand why enterprises run on Azure, how ADLS Gen2 solves object-store directory performance, how Data Factory bridges on-premises and cloud data, and where Synapse Analytics and Azure Databricks fit today.',
      minutes: 55,
      tier: 'cloud',
      objectives: [
        'Explain why ADLS Gen2’s Hierarchical Namespace (HNS) matters for Apache Spark and Delta Lake atomic commits.',
        'Distinguish Azure Data Factory’s core components (Linked Services, Pipelines, Copy Activity, Self-Hosted Integration Runtime).',
        'Explain Azure Synapse Analytics’ PaaS pools and its current strategic status relative to Microsoft Fabric.',
        'Describe Azure Databricks pricing (Premium tier, Classic DBUs + VMs vs. Serverless compute) and Unity Catalog governance.',
        'Apply Azure cost controls (Azure Free Account, Budgets, and single-command Resource Group teardown).',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Enterprise Data Teams Run on Microsoft Azure

If ShopFlow acquires an established B2B retail supplier with 2,000 employees, there is a high probability that company already runs **Microsoft 365**, **Active Directory (Microsoft Entra ID)**, **SQL Server**, and **Power BI**. For organizations rooted in Microsoft identity and hybrid data centers, **Microsoft Azure** eliminates massive integration friction.

Over the past decade, Microsoft's data platform evolved across four core PaaS building blocks — and recently unified into a SaaS successor (**Microsoft Fabric**, covered in depth in Lesson 2). You must understand *both* the classic Azure PaaS stack (still running in thousands of enterprises!) and Fabric.

## 1. Azure Data Lake Storage Gen2 (ADLS Gen2)

ADLS Gen2 is **not** a separate storage product — it is standard **Azure Blob Storage** with one critical checkbox enabled at creation: **Hierarchical Namespace (HNS)**.

### Why Hierarchical Namespace (HNS) Matters for Spark & Big Data
In flat object stores (like standard Blob Storage or raw S3), "renaming a directory" containing 5,000 Parquet files is an expensive fake operation that must copy and delete all 5,000 objects one by one. Spark job committers historically wasted minutes on directory renames!
- With **HNS enabled**, ADLS Gen2 maintains true directory metadata so **directory renames and deletes are atomic O(1) operations** — completing in milliseconds.
- HNS also unlocks **POSIX-style directory/file ACLs** layered alongside **Azure RBAC** (Microsoft Entra ID), letting you restrict a single folder inside a container to Finance analysts.

### ADLS Gen2 Access Tiers & Early-Deletion Traps
| Tier | Approx. Storage Rate (East US) | Minimum Duration | Key Rule |
| :--- | :--- | :--- | :--- |
| **Hot** | ~$0.018 / GB-mo | None | Active Bronze/Silver/Gold Delta & Parquet lakes |
| **Cool** | ~$0.010 / GB-mo | **30 days** | Monthly historical datasets; early deletion bills remaining days |
| **Cold** | ~$0.0036 / GB-mo | **90 days** | Quarterly archives; higher read/transaction fees |
| **Archive** | ~$0.00099 / GB-mo | **180 days** | Offline storage (rehydration takes hours); severe early-deletion penalty |

## 2. Azure Data Factory (ADF)

**Azure Data Factory** is Azure's managed data integration and orchestration service (visual low-code designer + JSON/Git CI/CD).
- **Linked Services**: Connection strings / Managed Identity auth to 90+ sources (SQL Server, SAP, S3, REST APIs, Snowflake, ADLS Gen2).
- **Pipelines & Activities**: Control flow (Copy Activity, Databricks Notebook activity, Stored Procedure, ForEach loops).
- **Integration Runtimes (IR)**: The compute engine executing data movement. Its superpower in enterprise environments is the **Self-Hosted Integration Runtime** — a lightweight agent installed inside an on-premises corporate network that securely pulls data from private on-prem SQL Server databases into ADLS Gen2 without opening inbound corporate firewall ports!

### Worked Code: Reading ADLS Gen2 With \`abfss://\` & Unity Catalog in Azure Databricks

Notice how ADLS Gen2 uses the **\`abfss://\`** (Azure Blob File System Secure) URI scheme — never legacy \`wasbs://\` — so Spark leverages Hierarchical Namespace atomic operations:

\`\`\`python
# PySpark on Azure Databricks reading ADLS Gen2 via Unity Catalog Managed Identity
raw_orders = (
    spark.read.format("parquet")
    .load("abfss://raw@shopflowdatalake.dfs.core.windows.net/orders/dt=2026-03-15/")
)

# Write governed Delta table directly into Unity Catalog (three-level namespace)
(
    raw_orders.filter("order_status IN ('delivered', 'shipped')")
    .write.format("delta")
    .mode("overwrite")
    .option("replaceWhere", "order_date = '2026-03-15'")
    .saveAsTable("prod_catalog.silver.fct_orders")
)
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m4-l1-q1',
              prompt:
                'Why is enabling Hierarchical Namespace (HNS) mandatory when configuring Azure Storage as ADLS Gen2 for Apache Spark and Delta Lake workloads?',
              options: [
                'HNS automatically converts CSV files into Power BI dashboards.',
                'HNS adds true directory semantics so Spark directory renames/deletes are atomic O(1) operations instead of slow object-by-object copies, and enables POSIX directory ACLs.',
                'HNS makes all Azure Blob Storage completely free forever.',
                'HNS is required only for Microsoft Excel users.',
              ],
              answer: 1,
              explanation:
                'Without Hierarchical Namespace, Blob Storage is a flat key-value store where renaming a directory containing thousands of Parquet files requires copying and deleting every single blob. HNS makes directory operations atomic and enables POSIX ACLs.',
              tags: ['azure-adls', 'azure-data-engineering'],
            },
          ],
        },
        {
          type: 'text',
          md: `## 3. Azure Synapse Analytics (PaaS) — and Its 2025–2026 Status

**Azure Synapse Analytics** attempted to bundle four PaaS engines into one workspace:
1. **Dedicated SQL Pools** (provisioned MPP data warehouse — formerly Azure SQL DW, billed continuously per DWU unless paused).
2. **Serverless SQL Pools** (pay-per-TB T-SQL engine over ADLS Parquet/Delta at ~$5/TB scanned — Azure's counterpart to Amazon Athena).
3. **Apache Spark Pools** (managed Spark clusters inside Synapse).
4. **Synapse Pipelines** (embedded Data Factory engine).

> **2025–2026 Official Positioning (Crucial Career Context!)**: Microsoft officially positions **Microsoft Fabric (SaaS)** as the flagship strategic platform for **all new analytics investments**, while **Azure Synapse Analytics (PaaS)** remains supported for existing enterprise deployments and specialized workloads requiring granular Azure VNet/infrastructure control. Reflecting this shift, Microsoft **retired the Azure Data Engineer Associate exam (DP-203) on March 31, 2025** and replaced it with **Microsoft Certified: Fabric Data Engineer Associate (DP-700)**. Never build a brand-new greenfield Synapse Dedicated SQL Pool without evaluating Fabric or Azure Databricks first!

## 4. Azure Databricks (First-Party Managed Lakehouse)

Unlike AWS and GCP where Databricks is a third-party marketplace partner, **Azure Databricks** is a **first-party Microsoft Azure service** — deeply integrated with Microsoft Entra ID, Azure Billing, ADLS Gen2, and even **OneLake Shortcuts** in Fabric!
- **Why teams pick Azure Databricks**: Industry-leading Spark performance (**Photon** C++ vectorized engine), **Delta Lake** + **Liquid Clustering**, **Unity Catalog** unified governance, mature MLflow/AI tooling, and **multi-cloud portability** (the exact same Databricks code runs on AWS and GCP!).
- **Pricing reality**: The legacy Standard tier is retired — **Premium tier** is now standard.
  - **Classic Compute**: You pay **two separate meters**: Databricks Units (**DBUs**, cheaper for automated **Jobs Compute** than interactive **All-Purpose Compute**!) **plus** the underlying **Azure VM** cost.
  - **Serverless Compute** (Serverless SQL Warehouses & Serverless Jobs): Instant startup (~2–5 seconds!) with a single bundled DBU rate and $0 idle cost.

### Modern Databricks Core Primitives (2025–2026 Blueprint Alignment)
Whether you run Databricks on Azure, AWS, or GCP, four platform primitives appear in virtually every production deployment and Databricks certification exam:
1. **Auto Loader (\`cloudFiles\`):** Incrementally ingests newly arriving JSON/CSV/Parquet files from ADLS Gen2, S3, or GCS using file notifications and RocksDB state checkpoints — automatically tracking processed files, evolving schemas cleanly, and routing malformed fields to a \`_rescued_data\` column without expensive full-bucket \`LIST\` scans.
2. **Lakeflow Jobs & Lakeflow Spark Declarative Pipelines (formerly Delta Live Tables / DLT):** Lakeflow Jobs orchestrates multi-task DAGs with repair runs and serverless compute, while **Lakeflow Declarative Pipelines** lets engineers declare Bronze -> Silver -> Gold Streaming Tables and Materialized Views with inline **Expectations** (\`EXPECT ... ON VIOLATION DROP ROW / FAIL UPDATE\`) so Databricks handles dependencies, checkpoints, and retries automatically.
3. **Unity Catalog (3-Level Namespace):** Centralizes governance across tables, files (Volumes), functions, and ML models under \`catalog.schema.table\` with fine-grained RBAC, row/column masking, automated column-level lineage, and **Delta Sharing** zero-copy external sharing.
4. **Databricks Asset Bundles (DABs):** Defines jobs, pipelines, schemas, and permissions declaratively in version-controlled \`databricks.yml\` files deployed via CI/CD (\`databricks bundle deploy -t prod\`) — eliminating click-ops workspace drift!

\`\`\`mermaid
flowchart LR
    OnPrem["On-Prem SQL Server / ERP"] -->|"Self-Hosted IR"| ADF["Azure Data Factory<br/>(Ingestion & Orchestration)"]
    SaaS["External SaaS APIs"] --> ADF
    ADF --> ADLS["ADLS Gen2<br/>(Hierarchical Namespace + Delta Lake)"]
    ADLS <--> ADB["Azure Databricks<br/>(Photon Spark + Unity Catalog)"]
    ADLS <--> Synapse["Azure Synapse Analytics<br/>(Maintained PaaS / Legacy)"]
    ADB & Synapse --> PBI["Power BI & Downstream Apps"]
\`\`\`

### Azure RBAC Trap: Control Plane vs. Data Plane Permissions
A classic Azure permissions bug hits almost every newcomer: granting a Managed Identity the standard **\`Contributor\`** role on an Azure Storage Account lets it *modify or delete the storage account configuration* (control plane), yet **still fails with \`AuthorizationPermissionMismatch\` when reading Parquet files** (data plane)! Always grant explicit **data-plane** RBAC roles like **\`Storage Blob Data Reader\`** or **\`Storage Blob Data Contributor\`** to data pipelines.

### Cost Safety on Azure (macOS & Linux CLI)
Azure's **Free Account** gives **$200 credit for 30 days** plus 12 months of selected free services (and does not auto-upgrade without your consent). Always place every learning lab inside **one dedicated Resource Group**, and tear down 100% of resources with a single command:
\`\`\`bash
# Install Azure CLI:
# macOS (Apple Silicon): brew install azure-cli
# Linux (Ubuntu/Debian): curl -sL https://aka.ms/InstallAzureCLIDeb | sudo bash

az login
az group create --name rg-shopflow-lab --location eastus2
# ... run your lab resources inside rg-shopflow-lab ...
# Teardown EVERYTHING inside the group cleanly in one command:
az group delete --name rg-shopflow-lab --yes --no-wait
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m4-l1-q2',
              prompt:
                'What is Microsoft’s official 2025–2026 strategic positioning between Azure Synapse Analytics and Microsoft Fabric?',
              options: [
                'Azure Synapse Analytics replaced Microsoft Fabric in 2025.',
                'Microsoft Fabric (SaaS) is the primary strategic platform for all new analytics workloads (and DP-700 replaced the retired DP-203 exam), while Azure Synapse Analytics (PaaS) is maintained for existing enterprise deployments and granular infrastructure control.',
                'Both services were discontinued in favor of SQL Server on-premises.',
                'Synapse and Fabric are identical services with different regional names.',
              ],
              answer: 1,
              explanation:
                'Microsoft explicitly directs new analytics initiatives to Microsoft Fabric (SaaS) while continuing to support existing Synapse Analytics (PaaS) workloads. DP-203 retired on March 31, 2025 and was replaced by DP-700 (Fabric Data Engineer Associate).',
              tags: ['azure-synapse', 'microsoft-fabric'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-azure-storage-tier-optimizer',
            kind: 'python',
            title: 'ADLS Gen2 Early-Deletion & Azure Databricks Compute Cost Optimizer',
            difficulty: 'intermediate',
            tags: ['azure-adls', 'azure-databricks', 'finops'],
            xp: 160,
            prompt: `ShopFlow is auditing two Azure cost traps: (1) deleting ADLS Gen2 Cool/Cold/Archive blobs *before* their minimum retention period expires (triggering early-deletion penalties!), and (2) running scheduled Azure Databricks pipelines on expensive **All-Purpose** interactive clusters instead of **Jobs Compute**.

Implement \`analyze_azure_costs(blobs: list[dict], databricks_jobs: list[dict]) -> dict\`:

1. **ADLS Gen2 Storage + Early-Deletion Math**:
   Each item in \`blobs\` has \`{"size_gb": float, "tier": str, "days_stored": int}\` where \`tier\` is one of:
   - \`"Hot"\`: \`$0.018 / GB-month\`, min duration \`0\` days
   - \`"Cool"\`: \`$0.010 / GB-month\`, min duration \`30\` days
   - \`"Cold"\`: \`$0.0036 / GB-month\`, min duration \`90\` days
   - \`"Archive"\`: \`$0.00099 / GB-month\`, min duration \`180\` days
   Using a 30-day billing month (\`daily_rate = monthly_rate / 30.0\`):
   - \`billed_days = max(days_stored, min_duration)\`
   - \`actual_storage_cost = size_gb * daily_rate * days_stored\`
   - \`penalty_cost = size_gb * daily_rate * (billed_days - days_stored)\`
   Sum across all blobs to get \`"adls_total_usd"\` (actual + penalty) and \`"adls_early_deletion_penalty_usd"\`.

2. **Azure Databricks Jobs Compute Savings**:
   Each item in \`databricks_jobs\` has \`{"dbu_hours": float, "vm_hours": float, "vm_hourly_rate": float, "cluster_type": str}\` where \`cluster_type\` is \`"all_purpose"\` ($0.55/DBU) or \`"jobs"\` ($0.15/DBU).
   - Compute \`"databricks_current_usd"\`: sum of \`dbu_hours * (0.55 if all_purpose else 0.15) + vm_hours * vm_hourly_rate\`.
   - Compute \`"databricks_potential_savings_usd"\`: how much USD you save per month if every \`"all_purpose"\` scheduled job is moved to \`"jobs"\` compute ($0.55 -> $0.15 = $0.40 saved per DBU-hour on \`all_purpose\` jobs).

Return a dict with all four keys rounded to 2 decimal places.`,
            starter: `TIER_RATES = {
    "Hot": (0.018, 0),
    "Cool": (0.010, 30),
    "Cold": (0.0036, 90),
    "Archive": (0.00099, 180),
}

def analyze_azure_costs(blobs: list[dict], databricks_jobs: list[dict]) -> dict:
    """Compute ADLS Gen2 storage + early-deletion penalties and Databricks Jobs savings."""
    # TODO: Return adls_total_usd, adls_early_deletion_penalty_usd,
    # databricks_current_usd, databricks_potential_savings_usd
    return {}
`,
            hints: [
              'For each blob, look up monthly_rate, min_days = TIER_RATES[blob["tier"]]. Then daily_rate = monthly_rate / 30.0, penalty_days = max(0, min_days - blob["days_stored"]).',
              'adls_total_usd is the sum of size_gb * daily_rate * max(days_stored, min_days) across all blobs (rounded to 2 decimals at the end).',
              'For Databricks, only jobs with cluster_type == "all_purpose" contribute to databricks_potential_savings_usd (saving (0.55 - 0.15) * dbu_hours per job).',
            ],
            solution: `TIER_RATES = {
    "Hot": (0.018, 0),
    "Cool": (0.010, 30),
    "Cold": (0.0036, 90),
    "Archive": (0.00099, 180),
}

def analyze_azure_costs(blobs: list[dict], databricks_jobs: list[dict]) -> dict:
    """Compute ADLS Gen2 storage + early-deletion penalties and Databricks Jobs savings."""
    adls_total = 0.0
    adls_penalty = 0.0

    for blob in blobs:
        monthly_rate, min_days = TIER_RATES[blob["tier"]]
        daily_rate = monthly_rate / 30.0
        days = blob["days_stored"]
        billed_days = max(days, min_days)
        penalty_days = billed_days - days

        adls_total += blob["size_gb"] * daily_rate * billed_days
        adls_penalty += blob["size_gb"] * daily_rate * penalty_days

    db_current = 0.0
    db_savings = 0.0

    for job in databricks_jobs:
        is_all_purpose = job["cluster_type"] == "all_purpose"
        dbu_rate = 0.55 if is_all_purpose else 0.15
        db_current += job["dbu_hours"] * dbu_rate + job["vm_hours"] * job["vm_hourly_rate"]
        if is_all_purpose:
            db_savings += job["dbu_hours"] * (0.55 - 0.15)

    return {
        "adls_total_usd": round(adls_total, 2),
        "adls_early_deletion_penalty_usd": round(adls_penalty, 2),
        "databricks_current_usd": round(db_current, 2),
        "databricks_potential_savings_usd": round(db_savings, 2),
    }
`,
            solutionExplanation: `This exercise exposes two huge real-world Azure FinOps savings opportunities: (1) placing short-lived staging files into **Cool** or **Archive** tiers triggers mandatory 30/90/180-day early-deletion billing penalties, and (2) running automated scheduled pipelines on **All-Purpose** clusters ($0.55/DBU) instead of **Jobs Compute** ($0.15/DBU) wastes **~73% of your DBU spend**!`,
            tests: [
              {
                name: 'Detects early-deletion penalties on Cool and Archive blobs and All-Purpose DBU waste',
                code: `blobs = [
    {"size_gb": 1000.0, "tier": "Hot", "days_stored": 15},      # 1000 * 0.0006 * 15 = $9.00, penalty $0
    {"size_gb": 3000.0, "tier": "Cool", "days_stored": 10},     # billed 30d = $30.00, penalty 20d = $20.00
    {"size_gb": 10000.0, "tier": "Archive", "days_stored": 30}, # billed 180d = $59.40, penalty 150d = $49.50
]
jobs = [
    {"dbu_hours": 500.0, "vm_hours": 100.0, "vm_hourly_rate": 0.40, "cluster_type": "all_purpose"}, # 275 + 40 = 315; save 200
    {"dbu_hours": 400.0, "vm_hours": 80.0,  "vm_hourly_rate": 0.40, "cluster_type": "jobs"},        # 60 + 32 = 92; save 0
]
res = analyze_azure_costs(blobs, jobs)
assert res["adls_total_usd"] == 98.4, f"Expected 98.4, got {res.get('adls_total_usd')}"
assert res["adls_early_deletion_penalty_usd"] == 69.5, f"Expected 69.5, got {res.get('adls_early_deletion_penalty_usd')}"
assert res["databricks_current_usd"] == 407.0, f"Expected 407.0, got {res.get('databricks_current_usd')}"
assert res["databricks_potential_savings_usd"] == 200.0, f"Expected 200.0, got {res.get('databricks_potential_savings_usd')}"`,
              },
              {
                name: 'Properly retained Cold blobs and Jobs clusters have zero penalties or waste',
                code: `res = analyze_azure_costs(
    [{"size_gb": 5000.0, "tier": "Cold", "days_stored": 120}],
    [{"dbu_hours": 200.0, "vm_hours": 50.0, "vm_hourly_rate": 0.50, "cluster_type": "jobs"}],
)
assert res["adls_early_deletion_penalty_usd"] == 0.0
assert res["adls_total_usd"] == 72.0
assert res["databricks_potential_savings_usd"] == 0.0
assert res["databricks_current_usd"] == 55.0`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Creating an Azure Storage Account for Spark without toggling Hierarchical Namespace ON — it cannot be flipped seamlessly without migration later.',
        'Scheduling production Azure Databricks pipelines on interactive All-Purpose clusters instead of Jobs Compute, paying 3x–4x more per DBU.',
        'Starting a brand-new enterprise warehouse on Azure Synapse Dedicated SQL Pools without evaluating Microsoft Fabric or Azure Databricks.',
        'Scattering lab resources across multiple Azure Resource Groups instead of grouping them into one lab Resource Group for clean teardown.',
      ],
      troubleshooting: [
        {
          problem: 'Azure Data Factory pipeline cannot connect to an on-premises SQL Server database.',
          fix: 'Install and register a Self-Hosted Integration Runtime (SHIR) on a Windows VM inside the corporate network and assign it to the SQL Server Linked Service.',
        },
        {
          problem: 'Azure Databricks notebook throws `AuthorizationPermissionMismatch` reading ADLS Gen2.',
          fix: 'Ensure the Managed Identity / Unity Catalog Access Connector has the `Storage Blob Data Contributor` RBAC role (not just `Contributor`, which only manages the storage account control plane, not data reads!).',
        },
      ],
      references: [
        {
          title: 'Introduction to Azure Data Lake Storage Gen2 (Hierarchical Namespace)',
          url: 'https://learn.microsoft.com/en-us/azure/storage/blobs/data-lake-storage-introduction',
          publisher: 'Microsoft Learn',
        },
        {
          title: 'Azure Data Factory Documentation',
          url: 'https://learn.microsoft.com/en-us/azure/data-factory/introduction',
          publisher: 'Microsoft Learn',
        },
        {
          title: 'Azure Databricks Architecture & Pricing Overview',
          url: 'https://learn.microsoft.com/en-us/azure/databricks/introduction/',
          publisher: 'Microsoft Learn',
        },
        {
          title: 'Microsoft Certified: Fabric Data Engineer Associate (DP-700)',
          url: 'https://learn.microsoft.com/en-us/credentials/certifications/fabric-data-engineer-associate/',
          publisher: 'Microsoft Learn',
        },
        {
          title: 'Databricks Auto Loader (cloudFiles) Documentation',
          url: 'https://docs.databricks.com/aws/en/ingestion/cloud-object-storage/auto-loader/',
          publisher: 'Databricks',
        },
        {
          title: 'Databricks Asset Bundles (DABs) Documentation',
          url: 'https://docs.databricks.com/aws/en/dev-tools/bundles/',
          publisher: 'Databricks',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 2: Microsoft Fabric & OneLake                               */
    /* ================================================================== */
    {
      id: 'p6-m4-l2-microsoft-fabric-onelake',
      title: 'Microsoft Fabric & OneLake: Unified SaaS Lakehouse Analytics',
      summary:
        'Explore how Microsoft Fabric unifies OneLake, Spark Lakehouses, T-SQL Warehouses, Data Factory pipelines, and Power BI Direct Lake under one F-SKU capacity pool — and practice Medallion SQL modeling.',
      minutes: 55,
      tier: 'cloud',
      objectives: [
        'Explain the integration and data-duplication problem Microsoft Fabric solves compared to assembling separate PaaS services.',
        'Describe OneLake’s architecture (single tenant-wide ADLS Gen2 lake, native Delta Lake Parquet format, and zero-copy OneLake Shortcuts to S3/ADLS/GCS).',
        'Differentiate Fabric Lakehouse (Spark + read-only SQL Analytics Endpoint), Fabric Data Warehouse (full T-SQL), Data Factory Pipelines, and Power BI Direct Lake.',
        'Calculate Microsoft Fabric F-SKU capacity billing (pausable CU-hours, F2 vs. F64 viewer licensing) and access the 60-day free trial safely.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Microsoft Built Fabric (The SaaS Analytics Bet)

Building a classic cloud data platform on PaaS meant gluing together 6 separate services: an ingestion tool, a data lake storage account, a Spark workspace, a SQL warehouse, a BI import dataset, and a governance catalog — with **separate bills, separate IAM setups, and 3–4 duplicated copies of the same data** (one in ADLS, one copied into Synapse Dedicated SQL, and another imported into Power BI RAM!).

**Microsoft Fabric** collapses all of those workloads into **one unified Software-as-a-Service (SaaS) platform** sharing a **single storage copy** (**OneLake**) and a **single compute pool** (**Fabric Capacities / F-SKUs**).

### When NOT to Choose Microsoft Fabric
- If your engineering org is deeply invested in **AWS** or **GCP** with Looker/Tableau/dbt-heavy workflows and has little Power BI usage, Fabric adds an unnecessary second cloud ecosystem.
- If you require deep Linux/VPC/Kubernetes infrastructure tuning or strict multi-cloud runtime portability, **Databricks + Iceberg/Delta** or **AWS/GCP open lakehouses** offer greater infrastructure flexibility.

## 1. OneLake: "OneDrive for Data"

Every Microsoft Fabric tenant automatically gets **one** logical, tenant-wide data lake called **OneLake** (built under the hood on ADLS Gen2, exposing the exact same ABFS APIs!):
- **One Open Format**: Every Fabric engine — Spark Lakehouse, T-SQL Data Warehouse, Dataflow Gen2, Real-Time Intelligence — writes tables in open **Delta Lake (Parquet + JSON transaction log)** with **V-Order** write optimization for blazing analytical reads.
- **Zero-Copy OneLake Shortcuts**: Already have 50 TB of Parquet or Iceberg/Delta tables sitting in **Amazon S3**, **Google Cloud Storage**, or an existing **ADLS Gen2** account? Create a **OneLake Shortcut**! The external folder appears natively inside your Fabric Lakehouse as if it were local — **zero data copying, zero extra ETL duplication** (note: reading across clouds still incurs source-cloud egress, so cache wisely!).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m4-l2-q1',
              prompt:
                'ShopFlow already stores 30 TB of Delta Parquet data in Amazon S3 and wants Microsoft Fabric Spark notebooks and Power BI Direct Lake to query it without duplicating the 30 TB into OneLake storage. Which Fabric feature solves this?',
              options: [
                'Scheduled nightly CSV exports via email.',
                'OneLake Shortcuts pointing directly to the Amazon S3 bucket.',
                'Migrating all of AWS onto Azure Virtual Machines.',
                'Power BI scheduled Import mode.',
              ],
              answer: 1,
              explanation:
                'OneLake Shortcuts virtualize external storage (ADLS Gen2, Amazon S3, Google Cloud Storage, Dataverse) inside OneLake without copying files, letting Fabric engines query them directly.',
              tags: ['microsoft-fabric', 'onelake'],
            },
          ],
        },
        {
          type: 'text',
          md: `## 2. Core Fabric Workloads Sharing OneLake

| Fabric Experience | Primary Engine & Language | Best For | Key Detail |
| :--- | :--- | :--- | :--- |
| **Lakehouse** | Apache Spark (PySpark / Spark SQL / Notebooks) | Bronze -> Silver -> Gold engineering, unstructured files + Delta tables | Auto-generates a **read-only SQL Analytics Endpoint** so analysts can query Spark Delta tables in T-SQL immediately! |
| **Data Warehouse** | Distributed T-SQL MPP engine | Traditional SQL-first data engineering teams needing multi-table ACID T-SQL \`INSERT/UPDATE/MERGE\` | Stores tables natively as Delta Parquet in OneLake too — Spark can read Warehouse tables directly! |
| **Data Factory in Fabric** | Pipelines + Dataflow Gen2 (Power Query) | High-scale Copy Activity ingestion & low-code business transforms | Mirrors classic ADF Pipelines natively inside Fabric workspaces |
| **Real-Time Intelligence** | Eventstreams + KQL Eventhouses | High-velocity IoT/clickstream ingestion & log analytics | Replaces deprecated Synapse Data Explorer |
| **Power BI Direct Lake** | VertiPaq in-memory over OneLake Delta Parquet | Executive dashboards at scale | Reads Delta Parquet **directly from OneLake** with Import-like speed and **zero scheduled dataset refreshes**! |

\`\`\`mermaid
flowchart TD
    subgraph External["External Clouds (Zero-Copy Shortcuts)"]
        S3["Amazon S3"]
        GCS["Google Cloud Storage"]
        ExtADLS["Existing ADLS Gen2"]
    end

    subgraph OneLake["OneLake (Single Tenant-Wide Storage — Open Delta Parquet + V-Order)"]
        Bronze["Bronze (Files / Raw Delta)"]
        Silver["Silver (Cleaned Delta Tables)"]
        Gold["Gold (Curated Star Schema Delta)"]
    end

    subgraph Engines["Unified Compute Engines (Shared F-SKU Capacity Units)"]
        DF["Fabric Data Factory<br/>(Pipelines & Dataflow Gen2)"]
        LH["Fabric Lakehouse<br/>(Spark Notebooks + SQL Endpoint)"]
        WH["Fabric Data Warehouse<br/>(Full T-SQL Engine)"]
        PBI["Power BI Direct Lake<br/>(Zero-Copy BI)"]
    end

    S3 & GCS & ExtADLS -.->|"OneLake Shortcuts"| OneLake
    DF --> Bronze
    Bronze --> LH --> Silver --> WH --> Gold
    Gold -->|"Direct Lake (No Import Refresh)"| PBI
\`\`\`

## 3. Fabric Capacity Pricing (F-SKUs) & Free 60-Day Trial

Instead of separate bills for Data Factory, Spark, Synapse SQL, and Power BI Premium, Fabric bills unified **Capacity Units (CUs)** via **F-SKUs** (\`F2\`, \`F4\`, \`F8\`, ..., \`F64\`, ..., \`F2048\`):
- **Pay-As-You-Go Rate**: Roughly **$0.18 per CU-hour** (East US 2).
  - Entry-level **F2 (2 CUs)**: \`2 × $0.18 × 730 hrs ≈ $262.80/month\` if left running 24/7.
  - **Pause when idle!** Unlike legacy Power BI capacities, F-SKUs can be **paused via API/CLI** overnight and on weekends — running an F2 only 8 hours/weekday (~170 hrs/mo) drops compute cost to **~$61/month**!
  - **1-Year Reservation**: Cuts continuous 24/7 compute cost by ~41%.
- **The F64 Licensing Milestone**: Below **F64**, Power BI report viewers still require a paid Power BI Pro license ($10–$14/user/mo). At **F64 and above**, unlimited free viewers can consume Power BI dashboards!
- **OneLake Storage**: Billed separately at **~$0.023 / GB-month** (Hot) — continues accruing even when compute capacity is paused.
- **Zero-Cost Learning**: Microsoft offers a **60-day Free Microsoft Fabric Trial** (provisions an F4 or F64 trial capacity + 1 TB OneLake storage depending on tenant eligibility; no credit card required, requires a work/school or Microsoft 365 developer tenant email) — ideal for studying for the **DP-700** certification!

### Three Additional DP-700 Exam Pillars: Real-Time Intelligence (KQL), OneLake Mirroring & CI/CD
If you work in Microsoft Fabric or study for **Exam DP-700**, three platform capabilities round out the unified architecture:
1. **Real-Time Intelligence (Eventstreams + Eventhouse / KQL):** **Eventstreams** ingests Kafka, Azure Event Hubs, or CDC streams with zero code and routes events simultaneously to a Delta Lakehouse (cold analytics) and an **Eventhouse** (sub-second time-series/log analytics queried with **Kusto Query Language — KQL**, e.g., \`OrdersStream | where Status == "failed" | summarize count() by bin(Timestamp, 5m)\`).
2. **OneLake Mirroring (Zero-ETL Continuous CDC):** Continuously replicates operational databases (**Azure SQL Database, Cosmos DB, PostgreSQL Flexible Server, Snowflake**) into open **Delta Parquet tables in OneLake** in near real time — letting Power BI Direct Lake and Fabric Spark query fresh operational data without building or maintaining nightly Copy pipelines!
3. **Fabric Git Integration & Deployment Pipelines:** Every Fabric workspace connects directly to **Azure DevOps or GitHub** (storing notebooks, Lakehouse definitions, Warehouse SQL scripts, and Pipelines as JSON/code in Git branches) and promotes tested changes cleanly across **Dev -> Test -> Prod** stages with Deployment Rules.

### Worked Code: Fabric Lakehouse Spark V-Order + Cross-Database T-SQL Warehouse

In a Fabric Lakehouse notebook, enabling **V-Order** reorganizes Parquet row groups during writes so Power BI Direct Lake reads columns straight into VertiPaq memory with minimal CPU decompression:

\`\`\`python
# Microsoft Fabric Lakehouse PySpark Notebook
spark.conf.set("spark.sql.parquet.vorder.enabled", "true")

df_silver = (
    spark.read.table("bronze_orders_raw")
    .dropDuplicates(["order_id"])
    .filter("status = 'delivered'")
)
df_silver.write.format("delta").mode("overwrite").saveAsTable("silver_orders")
\`\`\`

Because both Lakehouses and Data Warehouses share OneLake, a Fabric **T-SQL Data Warehouse** can immediately join a Spark Lakehouse table using standard three-part T-SQL — zero ETL copy needed:

\`\`\`sql
-- Fabric Data Warehouse T-SQL joining directly across a Spark Lakehouse!
SELECT
  lh.region,
  COUNT(*) AS delivered_orders,
  SUM(lh.amount) AS delivered_revenue
FROM shopflow_lakehouse.dbo.silver_orders AS lh
JOIN shopflow_warehouse.dbo.dim_region_targets AS t
  ON lh.region = t.region
GROUP BY lh.region;
\`\`\`

### Smoothing & Bursting: How Fabric Capacity Units Handle Spikes
Unlike a rigid VM that crashes the instant CPU hits 100%, Fabric Capacities allow **bursting** (borrowing extra CUs temporarily so a 2-minute Spark ETL job finishes fast) and **smoothing** (averaging that burst smoothly over 24 hours for background jobs or 5 minutes for interactive BI queries). If sustained usage exceeds 100% of your F-SKU quota, Fabric applies progressive throttling (interactive delay -> rejection) rather than surprising you with unbounded pay-as-you-go overages — giving FinOps teams strong budget predictability!`,
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Lakehouse SQL Analytics Endpoint vs. Fabric Data Warehouse',
          md: 'A frequent **DP-700** exam question: In a **Fabric Lakehouse**, Spark owns writes (`INSERT`/`MERGE`/`UPDATE`), and the automatically generated **SQL Analytics Endpoint** is **read-only** (you can run `SELECT`, create views, and apply RLS/masking, but not `INSERT`/`UPDATE` Delta tables). If your team wants full multi-table transactional T-SQL writes (`INSERT`, `UPDATE`, `MERGE`), build a **Fabric Data Warehouse** instead — both store open Delta tables inside OneLake!',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p6-m4-l2-q2',
              prompt:
                'When you pause a Microsoft Fabric F2 capacity overnight, both your F2 compute charges AND your OneLake storage charges drop to $0.',
              answer: false,
              explanation:
                'False! Pausing an F-SKU capacity stops compute CU-hour billing immediately, but OneLake storage (~$0.023/GB-month) continues to be billed separately for all retained Delta tables and files.',
              tags: ['microsoft-fabric', 'cloud-cost-control'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-fabric-medallion-sql',
            kind: 'sql',
            title: 'Build a Medallion Silver -> Gold Warehouse Pipeline (Fabric / Lakehouse Pattern)',
            difficulty: 'intermediate',
            tags: ['microsoft-fabric', 'medallion-architecture', 'sql-ddl-dml'],
            xp: 170,
            datasets: [],
            setup: `CREATE TABLE bronze_orders_raw (
  ingest_id INT PRIMARY KEY,
  order_id INT NOT NULL,
  order_date DATE NOT NULL,
  region TEXT NOT NULL,
  status TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL,
  loaded_at TIMESTAMPTZ NOT NULL
);

INSERT INTO bronze_orders_raw VALUES
  -- Duplicate delivery for order_id 101 (keep latest loaded_at!)
  (1, 101, '2026-03-10', 'NA',   'placed',    200.00, '2026-03-10 08:00:00+00'),
  (2, 101, '2026-03-10', 'NA',   'delivered', 200.00, '2026-03-10 12:00:00+00'),
  (3, 102, '2026-03-10', 'NA',   'delivered', 350.00, '2026-03-10 09:00:00+00'),
  (4, 103, '2026-03-10', 'NA',   'cancelled', 500.00, '2026-03-10 10:00:00+00'),
  -- Duplicate delivery for order_id 104 (updated amount on latest load!)
  (5, 104, '2026-03-10', 'EMEA', 'placed',    120.00, '2026-03-10 07:00:00+00'),
  (6, 104, '2026-03-10', 'EMEA', 'delivered', 150.00, '2026-03-10 15:00:00+00'),
  (7, 105, '2026-03-11', 'EMEA', 'delivered', 400.00, '2026-03-11 11:00:00+00'),
  (8, 106, '2026-03-11', 'APAC', 'delivered', 275.50, '2026-03-11 13:00:00+00');
`,
            prompt: `In a Fabric Warehouse (or any cloud Medallion SQL pipeline), **Bronze** holds raw immutable duplicates, **Silver** deduplicates to one latest record per business key, and **Gold** aggregates clean marts for Power BI Direct Lake.

Using PostgreSQL (note: in Fabric T-SQL you'd write \`CREATE TABLE ... AS SELECT\` or \`MERGE\` with \`TOP 1\` / \`ROW_NUMBER()\`), write a **multi-statement SQL script** that:
1. Creates table \`silver_orders\` containing **strictly the latest row per \`order_id\`** (ordered by \`loaded_at DESC, ingest_id DESC\`) from \`bronze_orders_raw\`, keeping columns \`order_id, order_date, region, status, amount\`.
2. Creates table \`gold_daily_region_kpis\` aggregated from \`silver_orders\` including **only \`status = 'delivered'\`** rows, with exact columns:
   - \`order_date\`
   - \`region\`
   - \`delivered_orders\`: count of delivered orders
   - \`delivered_revenue\`: \`ROUND(SUM(amount), 2)\`
3. Ends with a final \`SELECT\` query reading all rows from \`gold_daily_region_kpis\` ordered by \`order_date ASC, region ASC\`.`,
            starter: `-- Step 1: Create deduplicated silver_orders table
CREATE TABLE silver_orders AS
SELECT order_id, order_date, region, status, amount
FROM (
  SELECT
    order_id, order_date, region, status, amount,
    ROW_NUMBER() OVER (
      PARTITION BY order_id
      ORDER BY loaded_at DESC, ingest_id DESC
    ) AS rn
  FROM bronze_orders_raw
) ranked
WHERE rn = 1;

-- Step 2: TODO - Create gold_daily_region_kpis from silver_orders (delivered only)

-- Step 3: TODO - Select final gold_daily_region_kpis ordered by order_date ASC, region ASC
`,
            hints: [
              'Step 1 is already sketched out — verify it keeps 6 unique order_ids (101 through 106) with the latest status and amount for 101 and 104.',
              'For Step 2, write `CREATE TABLE gold_daily_region_kpis AS SELECT order_date, region, COUNT(*) AS delivered_orders, ROUND(SUM(amount), 2) AS delivered_revenue FROM silver_orders WHERE status = \'delivered\' GROUP BY order_date, region;`.',
              'For Step 3, end with `SELECT order_date, region, delivered_orders, delivered_revenue FROM gold_daily_region_kpis ORDER BY order_date ASC, region ASC;`.',
            ],
            solution: `CREATE TABLE silver_orders AS
SELECT order_id, order_date, region, status, amount
FROM (
  SELECT
    order_id, order_date, region, status, amount,
    ROW_NUMBER() OVER (
      PARTITION BY order_id
      ORDER BY loaded_at DESC, ingest_id DESC
    ) AS rn
  FROM bronze_orders_raw
) ranked
WHERE rn = 1;

CREATE TABLE gold_daily_region_kpis AS
SELECT
  order_date,
  region,
  COUNT(*) AS delivered_orders,
  ROUND(SUM(amount), 2) AS delivered_revenue
FROM silver_orders
WHERE status = 'delivered'
GROUP BY order_date, region;

SELECT order_date, region, delivered_orders, delivered_revenue
FROM gold_daily_region_kpis
ORDER BY order_date ASC, region ASC;
`,
            solutionExplanation: `This classic Bronze -> Silver -> Gold SQL pattern runs identically across Fabric Data Warehouses, BigQuery, Redshift, and Snowflake: deduplicating Bronze CDC drops with \`ROW_NUMBER()\` produces an idempotent **Silver** layer (6 unique orders with latest states for orders 101 and 104), and filtering \`status = 'delivered'\` into **Gold** gives Power BI Direct Lake a compact, pre-aggregated Delta table with zero double-counting.`,
            checks: [
              {
                type: 'assert',
                name: 'silver_orders contains exactly 6 deduplicated rows',
                query: 'SELECT COUNT(*) = 6 FROM silver_orders',
                equals: true,
              },
              {
                type: 'assert',
                name: 'silver_orders retains latest amount (150.00) for order 104',
                query: 'SELECT amount = 150.00 AND status = \'delivered\' FROM silver_orders WHERE order_id = 104',
                equals: true,
              },
              {
                type: 'resultMatches',
                name: 'gold_daily_region_kpis matches expected daily regional revenue',
                ordered: true,
                expected: `SELECT
  order_date,
  region,
  COUNT(*) AS delivered_orders,
  ROUND(SUM(amount), 2) AS delivered_revenue
FROM (
  SELECT DISTINCT ON (order_id) order_id, order_date, region, status, amount
  FROM bronze_orders_raw
  ORDER BY order_id, loaded_at DESC, ingest_id DESC
) s
WHERE status = 'delivered'
GROUP BY order_date, region
ORDER BY order_date ASC, region ASC;`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Trying to execute `INSERT` or `UPDATE` statements against a Fabric Lakehouse SQL Analytics Endpoint (it is read-only; use Spark for Lakehouse writes or a Fabric Data Warehouse for T-SQL writes).',
        'Assuming an F2 capacity ($263/mo 24/7) includes free Power BI viewer licenses — free viewer access only starts at F64.',
        'Creating cross-cloud OneLake Shortcuts to an S3 bucket and running repetitive uncached full scans, silently racking up AWS S3 internet egress charges.',
        'Leaving a pay-as-you-go Fabric F-SKU running 24/7 in a dev workspace instead of pausing it outside working hours.',
      ],
      troubleshooting: [
        {
          problem: 'Fabric workspace hits capacity throttling errors (`Capacity limit exceeded`) during morning BI refresh.',
          fix: 'Inspect the Microsoft Fabric Capacity Metrics app to identify bursty Spark or Dataflow Gen2 jobs, enable V-Order on Gold Delta tables, stagger pipeline schedules, or scale up the F-SKU temporarily during peak hours.',
        },
        {
          problem: 'Newly written Spark files in a Fabric Lakehouse do not appear immediately in the SQL Analytics Endpoint.',
          fix: 'Verify the data was saved as a **Delta table** inside the `Tables/` folder (not raw CSV/Parquet inside `Files/`) and trigger a metadata sync if the endpoint cache lags.',
        },
      ],
      references: [
        {
          title: 'What is Microsoft Fabric?',
          url: 'https://learn.microsoft.com/en-us/fabric/get-started/microsoft-fabric-overview',
          publisher: 'Microsoft Learn',
        },
        {
          title: 'OneLake, the OneDrive for Data (and Shortcuts)',
          url: 'https://learn.microsoft.com/en-us/fabric/onelake/onelake-overview',
          publisher: 'Microsoft Learn',
        },
        {
          title: 'Microsoft Fabric Pricing & Capacities (F-SKUs)',
          url: 'https://azure.microsoft.com/en-us/pricing/details/microsoft-fabric/',
          publisher: 'Microsoft Azure',
        },
        {
          title: 'Microsoft Fabric 60-Day Free Trial',
          url: 'https://learn.microsoft.com/en-us/fabric/fundamentals/fabric-trial',
          publisher: 'Microsoft Learn',
        },
        {
          title: 'Microsoft Fabric Real-Time Intelligence — Eventhouse Overview',
          url: 'https://learn.microsoft.com/en-us/fabric/real-time-intelligence/eventhouse',
          publisher: 'Microsoft Learn',
        },
        {
          title: 'Microsoft Fabric OneLake Mirroring Overview',
          url: 'https://learn.microsoft.com/en-us/fabric/database/mirrored-database/overview',
          publisher: 'Microsoft Learn',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 3 (NEW): Snowflake Cloud Data Platform Architecture         */
    /* ================================================================== */
    {
      id: 'p6-m4-l3-snowflake-architecture',
      title: 'Snowflake Cloud Data Platform: Virtual Warehouses, Micro-Partitions & Iceberg',
      summary:
        'Master Snowflake’s three-layer decoupled architecture, Virtual Warehouse credit sizing and auto-suspend guardrails, automatic micro-partition pruning, Snowpipe, Zero-Copy Cloning, and Apache Iceberg tables.',
      minutes: 55,
      tier: 'cloud',
      objectives: [
        'Explain Snowflake’s three decoupled layers (Cloud Services, Compute Virtual Warehouses, and Centralized Storage) and why multi-cluster isolation eliminates ETL-vs-BI contention.',
        'Control Snowflake compute spend accurately using T-shirt Virtual Warehouse sizing, AUTO_SUSPEND, Resource Monitors, and query result caching.',
        'Describe how Snowflake automatically organizes data into 50–500 MB micro-partitions with min/max metadata pruning, and when to add explicit Clustering Keys.',
        'Apply Snowpipe, Time Travel, Zero-Copy Cloning, and Snowflake Apache Iceberg Tables in modern open-lakehouse workflows.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Every Data Engineer Must Understand Snowflake

Snowflake appears in roughly **29%–35% of Data Engineering job postings** globally and runs as a fully managed SaaS Data Cloud on top of **AWS, Google Cloud, and Microsoft Azure**. Why did Snowflake win so many analytics teams away from legacy on-prem and early cloud warehouses?

Because Snowflake solved the classic warehouse bottleneck — **compute and storage locked together on the same cluster** — with a clean **three-layer decoupled architecture**:

\`\`\`mermaid
flowchart TB
    CS["Layer 3: Cloud Services Layer<br/>Auth & RBAC • SQL Optimizer • Metadata & Pruning • 24h Result Cache"]
    subgraph Compute["Layer 2: Independent Virtual Warehouses (MPP Compute — Billed per Second)"]
        WH1["WH_INGEST (X-Small, 1 credit/hr)<br/>Auto-Suspend: 60s"]
        WH2["WH_DBT_TRANSFORM (Medium, 4 credits/hr)<br/>Nightly Batch"]
        WH3["WH_BI_EXEC (Small, Multi-Cluster 1–4)<br/>Auto-Scale for Concurrency"]
    end
    subgraph Storage["Layer 1: Centralized Columnar Storage (S3 / GCS / Azure Blob)"]
        MP["Snowflake Micro-Partitions<br/>(50–500 MB uncompressed, encrypted, compressed)"]
        ICE["Apache Iceberg Tables<br/>(Open Parquet in Your Own S3/GCS Bucket!)"]
    end

    CS --> WH1 & WH2 & WH3
    WH1 & WH2 & WH3 <--> MP & ICE
\`\`\`

### The Three Layers Explained
1. **Database Storage Layer:** All tables are automatically compressed, encrypted, and sliced into immutable columnar **micro-partitions** stored on cloud object storage (S3 on AWS, GCS on GCP, Blob on Azure) at near-object-storage prices (~$23/TB-month on-demand compressed in AWS \`us-east-1\`).
2. **Query Processing Layer (Virtual Warehouses):** Independent, elastic MPP compute clusters (\`X-Small\`, \`Small\`, \`Medium\`, \`Large\`, ...) that read the *same* underlying storage concurrently with **zero resource contention**! Your heavy nightly dbt build (\`WH_TRANSFORM\`) never slows down the CEO's morning dashboard (\`WH_BI\`) because they run on completely isolated compute clusters.
3. **Cloud Services Layer:** The stateless brain coordinating authentication, query parsing/optimization, ACID transactions, micro-partition pruning metadata, and the **free 24-hour Query Result Cache** (identical queries over unchanged tables return instantly using **$0 Virtual Warehouse credits**!).

### When NOT to Choose Snowflake
- If your workload is **sub-100 GB local/single-node batch analytics** on a tight budget, **DuckDB + Parquet** runs at **$0**.
- If you run massive **unstructured ML/deep-learning or custom JVM/Scala streaming jobs**, **Databricks / Spark** or **GCP Dataflow** is a stronger compute engine (though Snowflake Snowpark handles moderate Python workloads cleanly).

---

## Virtual Warehouse Sizing, Per-Second Billing & Cost Controls

Snowflake bills compute in **Credits** (list price varies by edition — Standard ~$2/credit, Enterprise ~$3/credit, Business Critical ~$4/credit in AWS \`us-east-1\`). Each T-shirt size **doubles** compute nodes and credit burn rate:

| Warehouse Size | Credits / Hour | Best Workload |
| :--- | :---: | :--- |
| **X-Small (XS)** | 1 | Ad-hoc exploration, small dbt models, lightweight loads |
| **Small (S)** | 2 | Standard dbt pipelines, routine BI dashboards |
| **Medium (M)** | 4 | Multi-hundred-GB joins, complex window functions |
| **Large (L)** | 8 | Multi-TB analytical backfills (often same total cost as XS, just 8× faster!) |

> **The Scaling Paradox (Speed vs. Cost):** Snowflake bills **per second** (with a **60-second minimum** each time a warehouse resumes). If a 16-minute query on an \`X-Small\` (1 credit/hr -> \`0.267 credits\`) finishes in **2 minutes** on a \`Large\` (8 credits/hr -> \`0.267 credits\`), **both cost the exact same amount** — except your team gets answers 8× faster! Always benchmark scaling up when a query spills to local/remote disk.

### Four Mandatory Snowflake FinOps Guardrails
\`\`\`sql
-- 1. Always enable aggressive AUTO_SUSPEND (60s) & AUTO_RESUME!
CREATE WAREHOUSE wh_dbt_transform
  WAREHOUSE_SIZE = 'SMALL'
  AUTO_SUSPEND = 60
  AUTO_RESUME = TRUE
  INITIALLY_SUSPENDED = TRUE;

-- 2. Cap runaway queries at 15 minutes (900s) instead of the 48-hour default!
ALTER WAREHOUSE wh_dbt_transform
  SET STATEMENT_TIMEOUT_IN_SECONDS = 900;

-- 3. Attach a hard Resource Monitor to suspend before budget overruns
CREATE RESOURCE MONITOR rm_monthly_cap
  WITH CREDIT_QUOTA = 500
  TRIGGERS ON 75 PERCENT DO NOTIFY
           ON 95 PERCENT DO SUSPEND;
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m4-l3-sf-q1',
              prompt:
                'ShopFlow’s nightly dbt batch job saturates compute while marketing analysts refresh dashboards at 8:00 AM. How does Snowflake’s architecture eliminate contention between ETL and BI cleanly?',
              options: [
                'By copying the entire 10 TB database into a second storage account every morning.',
                'By assigning ETL and BI to two separate Virtual Warehouses that read the exact same underlying storage layer concurrently with isolated compute.',
                'By forcing analysts to query raw CSV files directly.',
                'By disabling SQL joins during business hours.',
              ],
              answer: 1,
              explanation:
                'Snowflake decouples compute from storage: `WH_TRANSFORM` and `WH_BI` run on completely isolated Virtual Warehouses sharing the exact same single copy of micro-partitioned data.',
              tags: ['snowflake-architecture'],
            },
            {
              kind: 'truefalse',
              id: 'p6-m4-l3-sf-q2',
              prompt:
                'Because Snowflake bills Virtual Warehouses per second (60-second minimum on resume), scaling a disk-spilling batch query from Small (2 credits/hr) to Medium (4 credits/hr) that cuts runtime in half costs roughly the same total credits.',
              answer: true,
              explanation:
                'True! `2 credits/hr × 10 min` equals `4 credits/hr × 5 min` (= 0.333 credits). Eliminating remote disk spill can actually make the larger warehouse *cheaper* overall!',
              tags: ['snowflake-pricing', 'cloud-cost-control'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Micro-Partitions, Pruning & Clustering Keys

Unlike PostgreSQL (where you manually build B-Tree indexes) or Hive/Athena (where you manually manage \`year=/month=/day=\` folder partitions), **Snowflake automatically divides every table into contiguous 50–500 MB (uncompressed) immutable columnar micro-partitions** as data loads!

For *every* column in *every* micro-partition, Snowflake's Cloud Services metadata automatically records:
- **Minimum and Maximum values** (e.g., \`order_date: [2026-03-01, 2026-03-03]\`)
- **Distinct value count** and **NULL count**

When an analyst runs \`WHERE order_date = DATE '2026-03-15'\`, the optimizer checks only metadata and **prunes (skips) 99% of micro-partitions before touching a single Virtual Warehouse disk block!**

### When Do You Need an Explicit Clustering Key?
If rows arrive in chronological order, \`order_date\` naturally clusters tightly across micro-partitions for free. However, on **multi-terabyte tables (> 1 TB)** where frequent queries filter by a non-ingestion column (e.g., \`tenant_id\` or \`country\`) or where heavy \`UPDATE\`/\`MERGE\` operations scatter values across partitions, define an explicit **Clustering Key** (\`ALTER TABLE fct_orders CLUSTER BY (order_date, country);\`). Snowflake's background **Automatic Clustering** service continuously re-sorts micro-partitions (note: Automatic Clustering consumes serverless credits, so only enable it on large, heavily queried tables!).

---

## Ingestion, Time Travel, Zero-Copy Cloning & Open Iceberg Tables

Four signature Snowflake features dramatically speed up day-to-day data engineering:
1. **Bulk \`COPY INTO\` vs. Continuous \`Snowpipe\`:** Use \`COPY INTO\` on a scheduled Virtual Warehouse for large hourly/daily S3/GCS batches; use serverless **Snowpipe** (triggered automatically by S3/GCS event notifications, billed per file + serverless compute) when fresh files must appear in Bronze tables within 1–2 minutes!
2. **Time Travel & Fail-Safe:** Every micro-partition is immutable, so Snowflake retains historical snapshots (1 day Standard, up to **90 days** on Enterprise Edition). Accidentally ran \`DROP TABLE fct_orders\` or a bad \`UPDATE\` without a \`WHERE\` clause? Recover instantaneously with \`UNDROP TABLE fct_orders;\` or \`SELECT * FROM fct_orders AT (OFFSET => -300);\`.
3. **Zero-Copy Cloning (\`CREATE DATABASE dev_db CLONE prod_db;\`):** Creates an instant, writable development copy of a **50 TB production database in seconds at $0 extra storage cost**! The clone simply shares pointers to production's immutable micro-partitions and stores *only* new/modified micro-partitions written by your dev dbt tests.
4. **Apache Iceberg Tables in Snowflake:** To prevent storage lock-in, Snowflake supports **Apache Iceberg Tables** stored directly as open **Parquet + Iceberg metadata inside your own S3, GCS, or Azure bucket** (either Snowflake-managed or externally managed via Iceberg REST Catalog / AWS Glue) — letting Spark, DuckDB, Trino, and Snowflake read the *exact same* open lakehouse tables with zero copying!

### Worked Code: External Stage + Snowpipe Auto-Ingest + Least-Privilege RBAC
Look how cleanly Snowflake wires an S3 landing bucket into an automated Bronze table while keeping ingestion, transformation, and BI roles strictly isolated:

\`\`\`sql
-- 1. Connect an S3 bucket via a Storage Integration (uses IAM Role, zero static AWS keys!)
CREATE STAGE raw.s3_orders_stage
  STORAGE_INTEGRATION = shopflow_s3_int
  URL = 's3://shopflow-raw/orders/'
  FILE_FORMAT = (TYPE = PARQUET);

-- 2. Continuous serverless Snowpipe triggered by S3 SQS event notifications
CREATE PIPE raw.orders_snowpipe AUTO_INGEST = TRUE AS
  COPY INTO raw.orders_bronze
  FROM @raw.s3_orders_stage
  MATCH_BY_COLUMN_NAME = CASE_INSENSITIVE;

-- 3. Role-Based Access Control (RBAC): never run dbt or BI as ACCOUNTADMIN!
CREATE ROLE role_dbt_transformer;
CREATE ROLE role_bi_analyst;
GRANT USAGE ON WAREHOUSE wh_dbt_transform TO ROLE role_dbt_transformer;
GRANT SELECT ON ALL TABLES IN SCHEMA gold TO ROLE role_bi_analyst;
\`\`\`

### Reading Snowflake Query Profile Like a FinOps Engineer
When a Snowflake dashboard feels sluggish or burns excessive credits, open **Query Profile** and inspect three metrics immediately:
1. **Partitions Scanned vs. Partitions Total:** Scanning \`14,800 / 15,000\` micro-partitions on a 1-day query means pruning failed (usually caused by wrapping the date column in a function like \`TO_CHAR(order_date, 'YYYY-MM')\` or filtering on an unclustered high-cardinality column!).
2. **Bytes Spilled to Local / Remote Storage:** Local SSD spill slows queries 3×–5×; **remote object-storage spill** slows them 20×+ and signals you should either reduce intermediate join fan-out or step up one Virtual Warehouse size.
3. **Exploding Join Output Rows:** If two 1M-row tables produce 800M output rows in a Hash Join node, you have a duplicate join key or missing \`DATE\` join predicate — fix the SQL grain before throwing bigger compute at it!

### Free Zero-Cost Practice Path
Snowflake offers a **30-day free trial** with **$400 in free credits** (no credit card required during signup!) and free, lab-graded **Hands-On Essentials** Credly badges (*Badge 1: Data Warehousing* and *Badge 5: Data Engineering*) at [learn.snowflake.com](https://learn.snowflake.com/) — usable from any browser on an 8 GB Linux laptop or MacBook Air!`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Do Not Set `AUTO_SUSPEND = 0` or Leave `STATEMENT_TIMEOUT` at 48 Hours!',
          md: 'Setting `AUTO_SUSPEND = 0` disables auto-suspension completely, burning credits 24/7 even when nobody is querying! And Snowflake’s default `STATEMENT_TIMEOUT_IN_SECONDS` is **172,800 seconds (48 hours)** — one accidental Cartesian cross-join can burn hundreds of dollars before timing out. Always set `AUTO_SUSPEND = 60` and a sane query timeout (e.g., `900`–`3600` seconds) on every warehouse.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m4-l3-sf-q3',
              prompt:
                'How can a ShopFlow data engineer create an isolated development copy of a 20 TB Snowflake production database to test a risky dbt refactor in under 10 seconds without doubling storage bills?',
              options: [
                'Export all tables to CSV on S3 and re-import them into a second account.',
                'Run `CREATE DATABASE dev_shopflow CLONE prod_shopflow;` using Snowflake Zero-Copy Cloning, which shares pointers to immutable micro-partitions and bills storage only for newly modified micro-partitions.',
                'Disable micro-partitioning across the production database.',
                'Run `SELECT *` into a local Python list on an 8 GB laptop.',
              ],
              answer: 1,
              explanation:
                'Zero-Copy Cloning copies only metadata pointers to existing immutable micro-partitions, completing in seconds at $0 initial storage cost while isolating all dev writes cleanly.',
              tags: ['snowflake-cloning', 'snowflake-architecture'],
            },
            {
              kind: 'mcq',
              id: 'p6-m4-l3-sf-q4',
              prompt:
                'ShopFlow wants Snowflake SQL analysts AND external AWS EMR Serverless / DuckDB pipelines to query the exact same curated Parquet files stored in ShopFlow’s own Amazon S3 bucket without duplicating data. Which Snowflake table type solves this?',
              options: [
                'Temporary Tables',
                'Snowflake Apache Iceberg Tables stored on ShopFlow’s S3 bucket',
                'Legacy CSV stage dumps only',
                'Cloning into a second Snowflake region',
              ],
              answer: 1,
              explanation:
                'Snowflake Apache Iceberg Tables store open Parquet data and Iceberg metadata directly in customer-owned object storage (S3/GCS/Azure), enabling multi-engine interoperability with Spark, DuckDB, Athena, and Trino.',
              tags: ['snowflake-iceberg', 'multicloud'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-snowflake-credit-pruning',
            kind: 'python',
            title: 'Snowflake Virtual Warehouse Credit & Micro-Partition Pruning Simulator',
            difficulty: 'intermediate',
            tags: ['snowflake-pricing', 'snowflake-architecture', 'finops'],
            xp: 170,
            prompt: `Build a Snowflake FinOps & query-pruning simulator with two functions:

1. \`simulate_warehouse_credits(size: str, active_bursts_sec: list[int], credit_price_usd: float = 3.0) -> dict\`
   - Supported sizes and credits/hour: \`{"XS": 1, "S": 2, "M": 4, "L": 8, "XL": 16}\` (normalize \`.strip().upper()\`; raise \`ValueError\` if unsupported).
   - Snowflake bills **per second**, with a **60-second minimum per resume burst** (\`billed_sec = max(60, sec)\` for each positive burst in \`active_bursts_sec\`; ignore bursts \`<= 0\`).
   - \`total_billed_seconds = sum(max(60, s) for s in active_bursts_sec if s > 0)\`
   - \`credits_used = round((total_billed_seconds / 3600.0) * credits_per_hour, 4)\`
   - \`cost_usd = round(((total_billed_seconds / 3600.0) * credits_per_hour) * credit_price_usd, 2)\`
   - Return \`{"size": key, "total_billed_seconds": int, "credits_used": float, "cost_usd": float}\`.

2. \`prune_micro_partitions(partitions: list[dict], target_date: str) -> dict\`
   - Each partition dict has \`{"id": str, "min_date": str, "max_date": str, "mb": float}\` (ISO \`YYYY-MM-DD\` strings).
   - A micro-partition **must be scanned** iff \`p["min_date"] <= target_date <= p["max_date"]\`; otherwise it is **pruned (skipped)**!
   - Return:
     - \`"scanned_ids"\`: list of scanned partition IDs (in input order)
     - \`"pruned_count"\`: int count of skipped partitions
     - \`"pruning_pct"\`: \`round(100.0 * pruned_count / len(partitions), 2)\` (or \`0.0\` if \`partitions\` is empty)
     - \`"scanned_mb"\`: \`round(sum_of_scanned_mb, 2)\``,
            starter: `def simulate_warehouse_credits(
    size: str, active_bursts_sec: list[int], credit_price_usd: float = 3.0
) -> dict:
    """Compute Snowflake Virtual Warehouse credits & USD with 60s resume minimum."""
    # TODO: Validate size, enforce 60s min per positive burst, return billing summary
    return {}


def prune_micro_partitions(partitions: list[dict], target_date: str) -> dict:
    """Simulate Snowflake micro-partition min/max metadata pruning for an equality date filter."""
    # TODO: Scan only partitions where min_date <= target_date <= max_date
    return {}
`,
            hints: [
              'Use `SIZE_CREDITS = {"XS": 1, "S": 2, "M": 4, "L": 8, "XL": 16}`. Normalize `key = size.strip().upper()` and raise `ValueError` if not present.',
              'For each burst `s > 0`, bill `max(60, s)` seconds. Compute raw credits `(total_billed_seconds / 3600.0) * SIZE_CREDITS[key]`, then round credits to 4 decimals and `raw_credits * credit_price_usd` to 2 decimals.',
              'Because ISO dates `YYYY-MM-DD` compare chronologically as plain strings, check `p["min_date"] <= target_date <= p["max_date"]` to determine scanned micro-partitions.',
            ],
            solution: `SIZE_CREDITS = {"XS": 1, "S": 2, "M": 4, "L": 8, "XL": 16}


def simulate_warehouse_credits(
    size: str, active_bursts_sec: list[int], credit_price_usd: float = 3.0
) -> dict:
    """Compute Snowflake Virtual Warehouse credits & USD with 60s resume minimum."""
    key = size.strip().upper()
    if key not in SIZE_CREDITS:
        raise ValueError(f"Unsupported warehouse size: {size}")

    total_billed_seconds = sum(max(60, s) for s in active_bursts_sec if s > 0)
    raw_credits = (total_billed_seconds / 3600.0) * SIZE_CREDITS[key]
    return {
        "size": key,
        "total_billed_seconds": total_billed_seconds,
        "credits_used": round(raw_credits, 4),
        "cost_usd": round(raw_credits * credit_price_usd, 2),
    }


def prune_micro_partitions(partitions: list[dict], target_date: str) -> dict:
    """Simulate Snowflake micro-partition min/max metadata pruning for an equality date filter."""
    scanned = [
        p for p in partitions
        if p["min_date"] <= target_date <= p["max_date"]
    ]
    pruned_count = len(partitions) - len(scanned)
    pruning_pct = round(100.0 * pruned_count / len(partitions), 2) if partitions else 0.0
    return {
        "scanned_ids": [p["id"] for p in scanned],
        "pruned_count": pruned_count,
        "pruning_pct": pruning_pct,
        "scanned_mb": round(sum(p["mb"] for p in scanned), 2),
    }
`,
            solutionExplanation: `Notice two practical Snowflake lessons in the numbers: (1) waking up a warehouse 10 separate times for 5-second queries bills \`10 × 60 = 600\` seconds instead of 50 seconds — batching tiny queries or using Snowpipe avoids resume-minimum waste; and (2) well-clustered micro-partitions allow the Cloud Services metadata layer to skip 75%–99% of storage blocks before compute ever reads a byte.`,
            tests: [
              {
                name: 'Enforces 60-second resume minimum and calculates Virtual Warehouse credits accurately',
                code: `res = simulate_warehouse_credits("M", [15, 45, 180, 0], credit_price_usd=3.0)
# Billed seconds: 60 + 60 + 180 = 300s = 1/12 hr; M = 4 credits/hr -> 0.3333 credits -> $1.00
assert res["size"] == "M"
assert res["total_billed_seconds"] == 300, f"Expected 300s, got {res}"
assert res["credits_used"] == 0.3333, f"Got {res}"
assert res["cost_usd"] == 1.0, f"Got {res}"

raised = False
try:
    simulate_warehouse_credits("MEGA", [60])
except ValueError:
    raised = True
assert raised, "Expected ValueError for unsupported size"`,
              },
              {
                name: 'Prunes non-overlapping micro-partitions cleanly using min/max metadata',
                code: `parts = [
    {"id": "mp-1", "min_date": "2026-03-01", "max_date": "2026-03-05", "mb": 16.0},
    {"id": "mp-2", "min_date": "2026-03-06", "max_date": "2026-03-10", "mb": 18.5},
    {"id": "mp-3", "min_date": "2026-03-10", "max_date": "2026-03-14", "mb": 15.0},
    {"id": "mp-4", "min_date": "2026-03-15", "max_date": "2026-03-20", "mb": 17.0},
]
p = prune_micro_partitions(parts, "2026-03-10")
assert p["scanned_ids"] == ["mp-2", "mp-3"], f"Got {p}"
assert p["pruned_count"] == 2
assert p["pruning_pct"] == 50.0
assert p["scanned_mb"] == 33.5
assert prune_micro_partitions([], "2026-03-10")["pruning_pct"] == 0.0`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Leaving `AUTO_SUSPEND` unset or set to `0`, causing idle Virtual Warehouses to burn credits continuously overnight and over weekends.',
        'Putting all ETL, BI, and ad-hoc analyst queries onto one giant shared warehouse instead of isolating workloads onto right-sized Virtual Warehouses.',
        'Enabling Automatic Clustering on small (< 1 TB) or rarely queried tables where background re-clustering credits exceed query savings.',
        'Assuming `DROP TABLE` permanently deletes data immediately and ignoring Time Travel storage retention on high-churn staging tables (use `TRANSIENT` tables for disposable staging to skip 7-day Fail-Safe storage fees!).',
      ],
      troubleshooting: [
        {
          problem: 'A Snowflake query takes 12 minutes and Query Profile shows heavy "Bytes spilled to remote storage".',
          fix: 'The Virtual Warehouse ran out of local RAM and SSD cache during a huge join or sort. Scale up the warehouse one or two sizes (e.g., Small -> Medium/Large) or filter/aggregate earlier; eliminating remote spill often cuts both runtime AND total credit cost!',
        },
        {
          problem: 'Storage costs keep climbing even though the active table only has 500 GB of rows.',
          fix: 'Check `TABLE_STORAGE_METRICS` for Time Travel and Fail-Safe bytes caused by frequent `CREATE OR REPLACE` or full-table `MERGE` rewrites on permanent tables. Switch ephemeral staging tables to `CREATE TRANSIENT TABLE` with `DATA_RETENTION_TIME_IN_DAYS = 0`.',
        },
      ],
      references: [
        {
          title: 'Snowflake Key Concepts & Architecture',
          url: 'https://docs.snowflake.com/en/user-guide/intro-key-concepts',
          publisher: 'Snowflake',
        },
        {
          title: 'Snowflake Virtual Warehouses Overview & Sizing',
          url: 'https://docs.snowflake.com/en/user-guide/warehouses-overview',
          publisher: 'Snowflake',
        },
        {
          title: 'Snowflake Micro-Partitions & Data Clustering',
          url: 'https://docs.snowflake.com/en/user-guide/tables-clustering-micropartitions',
          publisher: 'Snowflake',
        },
        {
          title: 'Snowflake Apache Iceberg Tables',
          url: 'https://docs.snowflake.com/en/user-guide/tables-iceberg',
          publisher: 'Snowflake',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 3: Choosing a Cloud & Multi-Cloud Trade-Offs                */
    /* ================================================================== */
    {
      id: 'p6-m4-l3-choosing-a-cloud-and-multicloud',
      title: 'AWS vs. GCP vs. Azure/Fabric: Service Equivalence, Costs & Multi-Cloud Trade-Offs',
      summary:
        'Synthesize everything you learned into a crisp cross-cloud service equivalence matrix, run a head-to-head workload cost comparison, and separate genuine open-format portability from costly multi-cloud hype.',
      minutes: 55,
      tier: 'browser',
      objectives: [
        'Map every core data engineering layer across AWS, GCP, Azure (PaaS), and Microsoft Fabric (SaaS) along with their architectural differences.',
        'Compare total monthly cost and operational ergonomics for the same e-commerce workload across AWS, GCP, and Microsoft Fabric.',
        'Explain why naive active-active multi-cloud data architectures usually fail financially and operationally.',
        'Design pragmatic, low-lock-in portable data platforms using open table formats (Parquet, Iceberg, Delta UniForm), dbt SQL, Terraform, and containers.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## The Big Picture: Cloud Concepts Transfer 90% Across Providers

Now that you have studied **AWS**, **Google Cloud**, and **Azure / Microsoft Fabric**, step back and notice the pattern: **every cloud solves the exact same data engineering primitives** — decoupled object storage, least-privilege IAM, serverless SQL over lakes, MPP warehousing, managed Spark, event buses, and workflow orchestration. Only the brand names, pricing meters, and integration seams change!

## Master Service-Equivalence Matrix (2025–2026)

| Data Layer | AWS | Google Cloud (GCP) | Azure (PaaS / Classic) | Microsoft Fabric (SaaS) | Key Differences & Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Object Storage / Lake** | **Amazon S3** (~$0.023/GB) | **Cloud Storage (GCS)** (~$0.020/GB) | **ADLS Gen2** (~$0.018/GB, HNS) | **OneLake** (~$0.023/GB, Delta Parquet) | ADLS Gen2 has atomic dir renames; OneLake adds cross-cloud zero-copy Shortcuts |
| **IAM & Identity** | **AWS IAM** (Roles/STS) | **Cloud IAM** (Service Accts / WIF) | **Microsoft Entra ID** + RBAC/ACLs | **Entra ID** + Workspace/OneLake Security | AWS scopes per Account; GCP inherits Org->Folder->Project; Azure unifies with M365 |
| **Serverless Lake SQL** | **Amazon Athena** ($5/TB) | **BigQuery** ($6.25/TiB, 1 TiB free) | **Synapse Serverless SQL** ($5/TB) | **Lakehouse SQL Endpoint** (F-SKU) | BigQuery combines warehouse + serverless lake; Athena reads open S3 Iceberg/Parquet |
| **Cloud Data Warehouse** | **Redshift Serverless** ($0.375/RPU-hr, 4 RPU min) | **BigQuery Editions** ($0.04–$0.10/slot-hr) | **Synapse Dedicated** (legacy) / **Databricks SQL** | **Fabric Data Warehouse** (T-SQL on Delta) | BigQuery needs zero sizing; Redshift Serverless scales to $0 idle; Fabric shares F-SKU |
| **Managed Spark / Batch** | **AWS Glue** ($0.44/DPU-hr) / **EMR Serverless** | **Dataproc Serverless** / Ephemeral Dataproc | **Azure Databricks** (Photon + DBUs) | **Fabric Spark Lakehouse** | Databricks leads Spark perf & Unity Catalog; EMR/Dataproc Serverless are pure open Spark |
| **Streaming Event Bus** | **Kinesis Data Streams** / **Data Firehose** | **Cloud Pub/Sub** (10 GB/mo free) | **Azure Event Hubs** (Kafka-compatible) | **Fabric Eventstreams** | Pub/Sub needs zero shard sizing and writes directly to BigQuery; Firehose converts to Parquet |
| **Stream Processing** | **Managed Flink** / Glue Streaming | **Cloud Dataflow** (Apache Beam) | **Stream Analytics** / Databricks Structured Streaming | **Real-Time Intelligence** (KQL Eventhouse) | Dataflow unifies batch+stream via Beam; Databricks unifies via Spark Structured Streaming |
| **Managed Orchestration** | **MWAA** (Airflow) / **Step Functions** | **Cloud Composer** (~$300+/mo) / Cloud Workflows | **Azure Data Factory** | **Fabric Data Factory Pipelines** | Managed Airflow (MWAA/Composer) has steep always-on floor; prefer lightweight or self-hosted for small teams |
| **Serverless Functions** | **AWS Lambda** (1M req free) | **Cloud Run / Cloud Functions** | **Azure Functions** (1M req free) | Fabric Notebooks / Pipelines | Lambda/Functions ideal for lightweight <15m API extraction & triggers |
| **Best Free Learning Path** | **LocalStack Hobby / RustFS / Garage** + AWS Free Plan ($100–$200 credits) | **BigQuery Sandbox** (no credit card! 1 TiB/mo free) + **Google Skills** (\`skills.google\`) | **Azure $200 credit** (30d) | **Fabric 60-day Free Trial** (F4/F64 + 1 TB OneLake) | Combine LocalStack/RustFS + BigQuery Sandbox + Fabric/Snowflake 30–60d trials for $0 multi-cloud mastery! |

### Cross-Cloud Data Platforms (Run on AWS, GCP & Azure!)
Two specialized lakehouse/warehouse platforms intentionally span all three hyperscalers and deserve a clear row in your mental Rosetta Stone:
- **Snowflake:** Decoupled Virtual Warehouses + automatic micro-partitions + Snowpipe + Iceberg Tables on AWS/GCP/Azure — unmatched SQL warehouse ergonomics and zero-copy cloning.
- **Databricks:** Photon Spark + Delta Lake (Liquid Clustering / UniForm) + Auto Loader + Lakeflow Jobs/Declarative Pipelines + Unity Catalog on AWS/GCP/Azure — leading engine for Spark, lakehouse engineering, and enterprise AI/ML pipelines.

## When to Pick Each Cloud (Pragmatic Decision Framework)

1. **Choose AWS when**:
   - Your production application microservices, RDS databases, and engineering talent already live on AWS (strongest **data gravity**!).
   - You want deep Lego-brick composability (S3 + Iceberg + EMR Serverless + Athena + Step Functions + Snowflake/Databricks) and the largest hiring/ecosystem pool.
2. **Choose Google Cloud (GCP) when**:
   - You want the **fastest time-to-value for analytics & ML** with minimal infrastructure administration (**BigQuery + Pub/Sub + dbt + Looker** is famously productive for lean 2–10 person data teams!).
   - You run heavy Google Analytics 4 / Google Ads / Firebase workloads (native zero-effort BigQuery exports!).
3. **Choose Microsoft Fabric / Azure when**:
   - Your enterprise already standardizes on **Microsoft Entra ID, SQL Server, Microsoft 365, and Power BI**.
   - **Fabric** excels when you want one SaaS billing model, OneLake Direct Lake Power BI speed, and minimal platform glue; pair with **Azure Databricks** when you need advanced Spark/ML engineering or multi-cloud compute portability.

\`\`\`mermaid
flowchart TD
    Start["Choosing a Cloud Data Stack"] --> Q1{"Where do your app DBs<br/>& company ecosystem live?"}
    Q1 -->|"Microsoft 365 / Entra ID / Power BI"| AzQ{"SaaS unified BI simplicity<br/>OR heavy Spark/ML portability?"}
    AzQ -->|"Unified SaaS + Direct Lake BI"| Fabric["Microsoft Fabric<br/>(OneLake + Lakehouse/WH + Direct Lake)"]
    AzQ -->|"Heavy Spark / ML / Multi-Cloud"| ADB["Azure Databricks + ADLS Gen2<br/>(+ optional Fabric Shortcuts)"]

    Q1 -->|"Google Ads / GA4 / Lean Analytics Team"| GCP["Google Cloud<br/>(GCS + Pub/Sub + BigQuery + dbt)"]

    Q1 -->|"AWS App Ecosystem / Broadest Infra"| AWS["AWS Lakehouse<br/>(S3 + Iceberg + Glue/EMR + Athena / Redshift)"]
\`\`\`

## Head-to-Head Cost Benchmark: ShopFlow Analytics (5 TB Lake, 30 TB/mo Scanned)

Putting real numbers on the same mid-sized e-commerce workload makes trade-offs crystal clear:
- **Storage**: 5 TB hot curated Parquet/Delta data.
- **Queries**: 50 analysts & dashboards scanning 30 TB/month total.
- **Monthly Stack Estimates (US baseline rates)**:
  - **AWS (S3 Standard + Athena)**: \`(5,000 × $0.023 = $115)\` + \`(30 × $5.00 = $150)\` = **~$265/month** (plus ~$40–$80/mo Glue ETL).
  - **GCP (GCS Standard + BigQuery On-Demand)**: \`(5,000 × $0.020 = $100)\` + \`(29 billable TiB × $6.25 = $181.25)\` = **~$281/month** (and drops to **~$210/mo** if BigQuery Physical storage compresses 5 TB -> 1 TB!).
  - **Microsoft Fabric (OneLake Hot + F2 paused nights/weekends ~220 hrs/mo)**: \`(5,000 × $0.023 = $115)\` + \`(220 × 2 × $0.18 = $79.20)\` = **~$194/month** (plus Power BI Pro viewer licenses if below F64).

Notice how **close** all three clouds are once engineered properly! The real 10x cost differences come from **engineering discipline** (partitioning, clustering, pausing dev capacity, avoiding NAT/egress leaks) — NOT from which cloud logo is on the invoice.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m4-l3-q1',
              prompt:
                'A 4-person startup runs its web store on Google Cloud with Firebase and Google Analytics 4, has no dedicated DevOps engineers, and wants fast SQL analytics plus reliable clickstream ingestion. Which stack fits best?',
              options: [
                'Self-managed Apache Hadoop and Hive installed on bare AWS EC2 instances.',
                'Google Cloud: Pub/Sub + BigQuery (with GA4 native export & dbt) + GCS.',
                'Active-active dual replication between Azure Synapse Dedicated Pools and AWS Redshift.',
                'On-premises Oracle Exadata hardware.',
              ],
              answer: 1,
              explanation:
                'Data gravity (Firebase + GA4 native exports to BigQuery) and zero-ops serverless ergonomics make GCP (Pub/Sub + BigQuery + GCS + dbt) the highest-leverage choice for a 4-person team.',
              tags: ['cloud-selection', 'gcp-bigquery'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Multi-Cloud Trade-Offs: Anti-Patterns vs. Pragmatic Portability

Executives occasionally mandate *"Let's be 100% cloud-agnostic and run active-active across AWS and GCP so we avoid lock-in!"* As a data engineer, you must know why **naive active-active multi-cloud data engineering usually backfires**:

### The 3 Hidden Costs of Naive Active-Active Multi-Cloud
1. **Brutal Network Egress Bills**: Syncing 50 TB/month between AWS S3 and GCP BigQuery at ~$0.09/GB costs **~$4,500/month in raw network fees alone** — before you run a single query!
2. **Double Operational & Security Complexity**: Maintaining two separate IAM systems, two VPC/PrivateLink topologies, two audit pipelines, and double on-call runbooks slows a small team by 40–50%.
3. **Lowest-Common-Denominator Mediocrity**: Avoiding managed gems like BigQuery, S3 Gateway Endpoints, or Direct Lake just to stay "100% generic" forces you to self-manage everything on VMs/Kubernetes — paying *more* in engineering salary than the lock-in you feared!

### Pragmatic Portability (How Senior Teams Avoid True Lock-In)
Instead of running the *same* pipeline on two clouds simultaneously, keep **storage formats, transformation logic, and infrastructure code portable** while committing cleanly to **one primary cloud per workload**:
- **Open Storage & Table Formats**: Store curated data in **Apache Parquet** with **Apache Iceberg** or **Delta Lake (with UniForm)** — readable natively by AWS Athena, Snowflake, Databricks, BigQuery BigLake, and Microsoft Fabric!
- **ANSI SQL + dbt**: Keep 90% of business transformation logic in portable SQL/dbt models rather than proprietary GUI-only drag-and-drop tools.
- **Infrastructure as Code + Containers**: Define cloud resources in **Terraform/OpenTofu** and package Python extractors in **Docker** containers.
- **Zero-Copy Federation for Mergers**: When a company genuinely inherits two clouds (e.g., an acquisition on AWS plus a headquarters on Azure), use **OneLake Shortcuts** or **BigQuery Omni** to query remote data selectively rather than bulk-copying raw petabytes nightly.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Interview Gold: The Best Answer to "Which Cloud Is Best for Data Engineering?"',
          md: 'Never answer with fanboy loyalty ("AWS is always best" or "BigQuery kills everything"). Senior candidates answer through **four lenses**: (1) **Data gravity** (where upstream OLTP databases and SaaS exports already live), (2) **Downstream BI & identity ecosystem** (Power BI + Entra ID -> Fabric/Azure; GA4 + lean team -> GCP/BigQuery; AWS microservices -> AWS S3/Iceberg), (3) **Workload utilization math** (spiky serverless vs. steady capacity slots/F-SKUs), and (4) **Portability via open formats** (Parquet + Iceberg/Delta + dbt).',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m4-l3-q2',
              prompt:
                'What is the most pragmatic way to protect your data platform from severe vendor lock-in WITHOUT suffering active-active multi-cloud egress bills and double operational complexity?',
              options: [
                'Copy all 100 TB of data back and forth between AWS and GCP every night.',
                'Avoid all cloud object storage and keep files on developer laptops.',
                'Run cleanly on one primary cloud while keeping data in open formats (Parquet + Apache Iceberg / Delta Lake), business logic in dbt/SQL, and infra in Terraform/Docker.',
                'Forbid engineers from using IAM roles or managed warehouses.',
              ],
              answer: 2,
              explanation:
                'Pragmatic portability decouples your valuable assets — data (open Parquet/Iceberg/Delta), business logic (SQL/dbt), and deployment definitions (Terraform/Docker) — without paying ~$0.09/GB cross-cloud egress or doubling ops overhead.',
              tags: ['multicloud', 'open-table-formats'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-multicloud-recommender',
            kind: 'python',
            title: 'Cross-Cloud Monthly Cost & Egress Lock-In Analyzer (AWS vs. GCP vs. Fabric)',
            difficulty: 'advanced',
            tags: ['cloud-selection', 'multicloud', 'finops'],
            xp: 180,
            prompt: `Build a cross-cloud TCO comparison tool for ShopFlow's architecture committee!

Implement \`compare_cloud_stacks(workload: dict) -> dict\` to estimate monthly costs across **three single-cloud stacks** AND evaluate the **multi-cloud egress penalty** if data is copied out to another cloud.

Input \`workload\` keys:
- \`storage_gb\`: total hot lakehouse data stored (float, GB)
- \`monthly_query_tb\`: total TB scanned per month by serverless SQL (float; treat 1 TB ≈ 1 TiB for this planning estimate)
- \`fabric_active_hours\`: hours/month a paused-when-idle **Fabric F2 (2 CUs)** capacity runs (float, 0..730)
- \`cross_cloud_egress_gb\`: GB/month copied to a second cloud if running naive multi-cloud (float)

Use these verified baseline unit rates:
1. **AWS (S3 Standard + Athena)**:
   - Storage: \`storage_gb * 0.023\`
   - Query: \`monthly_query_tb * 5.00\`
2. **GCP (GCS Standard + BigQuery On-Demand)**:
   - Storage: \`storage_gb * 0.020\`
   - Query: \`max(0.0, monthly_query_tb - 1.0) * 6.25\` *(1 TB/mo Always Free allowance!)*
3. **Microsoft Fabric (OneLake Hot + F2 Capacity @ 2 CUs × $0.18/CU-hr)**:
   - Storage: \`storage_gb * 0.023\`
   - Compute: \`fabric_active_hours * 2 * 0.18\` *(F2 includes lakehouse + SQL + Power BI Direct Lake compute!)*
4. **Naive Multi-Cloud Egress Surcharge**:
   - \`egress_penalty_usd = round(cross_cloud_egress_gb * 0.09, 2)\`

Return a dict with:
- \`"aws_usd"\`, \`"gcp_usd"\`, \`"fabric_usd"\` (rounded to 2 decimals)
- \`"cheapest_single_cloud"\`: \`"aws"\`, \`"gcp"\`, or \`"fabric"\` (break ties in order \`"aws"\`, \`"gcp"\`, \`"fabric"\`)
- \`"egress_penalty_usd"\`: rounded to 2 decimals
- \`"egress_warning"\`: \`True\` if \`egress_penalty_usd > 100.0\` else \`False\`.`,
            starter: `def compare_cloud_stacks(workload: dict) -> dict:
    """Compare monthly costs across AWS, GCP, and Microsoft Fabric plus multi-cloud egress penalty."""
    # TODO: Compute aws_usd, gcp_usd, fabric_usd, cheapest_single_cloud,
    # egress_penalty_usd, and egress_warning
    return {}
`,
            hints: [
              'Remember GCP BigQuery includes 1.0 TB/month Always Free query scanning: max(0.0, workload["monthly_query_tb"] - 1.0) * 6.25.',
              'Fabric F2 has 2 Capacity Units at $0.18/CU-hour = $0.36 per active hour, plus OneLake Hot storage at $0.023/GB-month.',
              'Find cheapest_single_cloud using min([("aws", aws_raw), ("gcp", gcp_raw), ("fabric", fabric_raw)], key=lambda x: x[1])[0].',
            ],
            solution: `def compare_cloud_stacks(workload: dict) -> dict:
    """Compare monthly costs across AWS, GCP, and Microsoft Fabric plus multi-cloud egress penalty."""
    storage_gb = workload["storage_gb"]
    query_tb = workload["monthly_query_tb"]
    fabric_hours = workload["fabric_active_hours"]
    egress_gb = workload["cross_cloud_egress_gb"]

    aws_raw = storage_gb * 0.023 + query_tb * 5.00
    gcp_raw = storage_gb * 0.020 + max(0.0, query_tb - 1.0) * 6.25
    fabric_raw = storage_gb * 0.023 + fabric_hours * 2 * 0.18

    options = [("aws", aws_raw), ("gcp", gcp_raw), ("fabric", fabric_raw)]
    cheapest = min(options, key=lambda item: item[1])[0]

    egress_penalty = round(egress_gb * 0.09, 2)

    return {
        "aws_usd": round(aws_raw, 2),
        "gcp_usd": round(gcp_raw, 2),
        "fabric_usd": round(fabric_raw, 2),
        "cheapest_single_cloud": cheapest,
        "egress_penalty_usd": egress_penalty,
        "egress_warning": egress_penalty > 100.0,
    }
`,
            solutionExplanation: `Notice the striking pricing crossover this tool reveals: for **light query volumes** (e.g., 1–4 TB/mo), **GCP** wins thanks to lower GCS storage ($0.020/GB) and the 1 TB free BigQuery tier; for **moderate-to-heavy pay-per-TB lake scanning** (15 TB/mo), **AWS S3 + Athena** ($5/TB) undercuts BigQuery On-Demand ($6.25/TB); and for **very high scan volumes** (100+ TB/mo) with paused business-hours compute, **Microsoft Fabric F2** (flat capacity pricing) beats per-TB billing dramatically — while naive cross-cloud copying immediately adds massive egress overhead!`,
            tests: [
              {
                name: 'Small startup workload favors GCP (1 TB free BigQuery + lower GCS rate)',
                code: `res = compare_cloud_stacks({
    "storage_gb": 500,
    "monthly_query_tb": 1.5,
    "fabric_active_hours": 160,
    "cross_cloud_egress_gb": 200,
})
assert res["aws_usd"] == 19.0
assert res["gcp_usd"] == 13.12 or res["gcp_usd"] == 13.13  # 10.0 + 3.125 = 13.125 -> round(13.125, 2) == 13.12
assert res["fabric_usd"] == 69.1
assert res["cheapest_single_cloud"] == "gcp"
assert res["egress_penalty_usd"] == 18.0
assert res["egress_warning"] is False`,
              },
              {
                name: 'Mid-sized 20 TB lake scan favors AWS Athena over BigQuery On-Demand',
                code: `res = compare_cloud_stacks({
    "storage_gb": 2000,
    "monthly_query_tb": 20.0,
    "fabric_active_hours": 500,
    "cross_cloud_egress_gb": 5000,
})
assert res["aws_usd"] == 146.0      # 46 + 100
assert res["gcp_usd"] == 158.75     # 40 + 19*6.25
assert res["fabric_usd"] == 226.0   # 46 + 180
assert res["cheapest_single_cloud"] == "aws"
assert res["egress_penalty_usd"] == 450.0
assert res["egress_warning"] is True`,
              },
              {
                name: 'Heavy 100 TB scan with business-hours paused Fabric F2 favors Fabric capacity',
                code: `res = compare_cloud_stacks({
    "storage_gb": 5000,
    "monthly_query_tb": 100.0,
    "fabric_active_hours": 200,
    "cross_cloud_egress_gb": 0,
})
assert res["aws_usd"] == 615.0      # 115 + 500
assert res["gcp_usd"] == 718.75     # 100 + 618.75
assert res["fabric_usd"] == 187.0   # 115 + 72
assert res["cheapest_single_cloud"] == "fabric"
assert res["egress_warning"] is False`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Choosing a cloud platform purely from a feature checklist while ignoring where upstream operational databases, BI users, and team skills already reside (data gravity).',
        'Copying terabytes daily across clouds in an active-active multi-cloud design without budgeting $0.08–$0.12/GB egress fees.',
        'Locking business logic into proprietary GUI-only transformation tools instead of keeping SQL transformations portable in dbt.',
        'Comparing AWS Athena ($5/TB) against BigQuery On-Demand ($6.25/TB) without factoring in BigQuery’s 1 TiB/month free tier, Physical storage compression, and Editions slots.',
      ],
      troubleshooting: [
        {
          problem: 'Finance flags unexpectedly high cross-cloud network transfer charges after connecting two cloud analytics tools.',
          fix: 'Inspect whether a BI tool or remote shortcut is scanning raw tables across clouds repeatedly. Materialize compact, aggregated Gold summaries before cross-cloud reads or colocate BI compute in the primary lakehouse Region.',
        },
        {
          problem: 'Leadership asks for a multi-cloud strategy to negotiate vendor pricing leverage.',
          fix: 'Propose open-format portability (Apache Iceberg / Delta UniForm + dbt + Terraform) plus selective multi-cloud only at the workload boundary (e.g., AWS for core app + GCP for marketing/GA4 analytics), avoiding costly cross-cloud raw lake mirroring.',
        },
      ],
      references: [
        {
          title: 'AWS for Data & Analytics Overview',
          url: 'https://aws.amazon.com/big-data/datalakes-and-analytics/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Google Cloud Data Analytics & AI Solutions',
          url: 'https://cloud.google.com/solutions/data-analytics-and-ai',
          publisher: 'Google Cloud',
        },
        {
          title: 'Microsoft Fabric vs. Azure Synapse Analytics Guidance',
          url: 'https://learn.microsoft.com/en-us/fabric/fundamentals/decision-guide-data-store',
          publisher: 'Microsoft Learn',
        },
        {
          title: 'Google Cloud BigLake (Multi-Cloud Open Format Governance)',
          url: 'https://cloud.google.com/bigquery/docs/biglake-intro',
          publisher: 'Google Cloud',
        },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p6-m4-q1',
      prompt: 'Which Azure storage feature turns standard Azure Blob Storage into ADLS Gen2 with atomic directory renames and POSIX ACLs?',
      options: ['Blob Versioning', 'Hierarchical Namespace (HNS)', 'Geo-Redundant Storage', 'Azure CDN'],
      answer: 1,
      explanation: 'Enabling Hierarchical Namespace creates true directory semantics for atomic O(1) Spark renames and POSIX directory/file ACLs.',
      tags: ['azure-adls'],
    },
    {
      kind: 'mcq',
      id: 'p6-m4-q2',
      prompt: 'Which Azure Data Factory component lets you securely pull data from an on-premises SQL Server behind a corporate firewall into ADLS Gen2 without opening inbound firewall ports?',
      options: ['Azure DNS', 'Self-Hosted Integration Runtime (SHIR)', 'Power BI Direct Lake', 'Blob Archive Tier'],
      answer: 1,
      explanation: 'The Self-Hosted Integration Runtime runs inside the private corporate network and initiates secure outbound connections to Azure Data Factory.',
      tags: ['azure-adf'],
    },
    {
      kind: 'fill',
      id: 'p6-m4-q3',
      prompt: 'Microsoft retired the Azure Data Engineer Associate (DP-203) certification on March 31, 2025 and replaced it with the Microsoft Certified: Fabric Data Engineer Associate exam, code ___.',
      answers: [['dp-700', 'dp700']],
      explanation: 'DP-700 (Microsoft Certified: Fabric Data Engineer Associate) is the official active certification replacing DP-203.',
      tags: ['microsoft-fabric'],
    },
    {
      kind: 'mcq',
      id: 'p6-m4-q4',
      prompt: 'What open table format does Microsoft Fabric’s OneLake standardize on across Spark Lakehouses, T-SQL Data Warehouses, and Power BI Direct Lake?',
      options: ['Proprietary SQL Server `.mdf` files', 'CSV with gzip', 'Delta Lake (Parquet + transaction log)', 'XML documents'],
      answer: 2,
      explanation: 'Every Fabric analytics engine stores and shares tables natively in open Delta Lake (Parquet) format inside OneLake so there is a single copy of data.',
      tags: ['microsoft-fabric', 'onelake'],
    },
    {
      kind: 'mcq',
      id: 'p6-m4-q5',
      prompt: 'Why is Power BI Direct Lake mode inside Microsoft Fabric a major architectural upgrade over traditional Import mode?',
      options: [
        'It eliminates the need for any data modeling.',
        'It loads Delta Parquet columns directly from OneLake on demand with Import-like speed and zero scheduled data-duplication refresh pipelines.',
        'It stores dashboards inside S3 Glacier.',
        'It requires no Microsoft Fabric capacity.',
      ],
      answer: 1,
      explanation: 'Direct Lake reads V-Order Delta Parquet files directly from OneLake into Power BI’s engine without duplicating data into separate scheduled Import datasets.',
      tags: ['microsoft-fabric', 'onelake'],
    },
    {
      kind: 'truefalse',
      id: 'p6-m4-q6',
      prompt: 'In Microsoft Fabric, a Lakehouse’s auto-generated SQL Analytics Endpoint supports full T-SQL `INSERT`, `UPDATE`, and `DELETE` DML statements on Delta tables.',
      answer: false,
      explanation: 'False! A Lakehouse SQL Analytics Endpoint is read-only for table data (Spark handles Lakehouse writes). Full transactional T-SQL DML requires a Fabric Data Warehouse.',
      tags: ['microsoft-fabric'],
    },
    {
      kind: 'mcq',
      id: 'p6-m4-q7',
      prompt: 'On Azure Databricks Classic Compute, how are you billed — and how can you drastically reduce scheduled pipeline costs?',
      options: [
        'Flat $100/month unlimited compute.',
        'You pay Databricks DBUs PLUS underlying Azure VM charges; switching scheduled pipelines from interactive All-Purpose clusters to automated Jobs Compute slashes DBU rates dramatically.',
        'You only pay for ADLS Gen2 storage; Spark compute is free.',
        'Azure Databricks only supports single-node laptops.',
      ],
      answer: 1,
      explanation: 'Classic Compute bills both DBUs and Azure VMs; Jobs Compute DBUs cost roughly 70%+ less than All-Purpose interactive DBUs.',
      tags: ['azure-databricks', 'cloud-cost-control'],
    },
    {
      kind: 'mcq',
      id: 'p6-m4-q8',
      prompt: 'Which set of services represents direct equivalents for serverless SQL querying directly over object storage across AWS, GCP, and Azure PaaS?',
      options: [
        'AWS Lambda, Cloud Composer, Azure Key Vault',
        'Amazon Athena, Google BigQuery (external/native tables), Azure Synapse Serverless SQL',
        'Amazon EC2, Google Compute Engine, Azure VMs',
        'Amazon Kinesis, Cloud Pub/Sub, Azure Event Hubs',
      ],
      answer: 1,
      explanation: 'Athena, BigQuery, and Synapse Serverless SQL all provide pay-per-TB serverless SQL over columnar lake storage without managing clusters.',
      tags: ['cloud-selection'],
    },
    {
      kind: 'mcq',
      id: 'p6-m4-q9',
      prompt: 'Which AWS, GCP, and Azure services are the direct equivalents for managed event-streaming message ingestion?',
      options: [
        'Amazon S3, Cloud Storage, ADLS Gen2',
        'Amazon Kinesis Data Streams, Google Cloud Pub/Sub, Azure Event Hubs',
        'AWS Glue, Cloud Composer, Azure Data Factory',
        'Amazon RDS, BigQuery, Microsoft OneLake',
      ],
      answer: 1,
      explanation: 'Kinesis Data Streams (AWS), Cloud Pub/Sub (GCP), and Azure Event Hubs (Azure) are the primary managed streaming event buses.',
      tags: ['cloud-selection'],
    },
    {
      kind: 'mcq',
      id: 'p6-m4-q10',
      prompt: 'What is the biggest financial danger of running an active-active multi-cloud data lake that syncs raw terabytes daily between AWS and GCP?',
      options: [
        'Ingress fees for uploading data into GCP.',
        'Recurring cross-cloud internet egress fees (~$0.08–$0.12/GB) plus doubled IAM, networking, and operational overhead.',
        'Parquet files are incompatible between AWS and GCP.',
        'SQL syntax cannot run on both clouds.',
      ],
      answer: 1,
      explanation: 'Cloud providers make ingress free but charge heavily for egress out of their network, turning continuous raw cross-cloud replication into a huge recurring bill alongside doubled ops complexity.',
      tags: ['multicloud', 'data-gravity'],
    },
    {
      kind: 'truefalse',
      id: 'p6-m4-q11',
      prompt: 'A Microsoft Fabric F2 capacity can be paused programmatically during nights and weekends to stop CU-hour compute charges.',
      answer: true,
      explanation: 'True. Fabric F-SKU capacities are pausable via Azure Portal/CLI/REST API, stopping compute CU-hour billing while paused (OneLake storage continues separately).',
      tags: ['microsoft-fabric', 'cloud-cost-control'],
    },
    {
      kind: 'fill',
      id: 'p6-m4-q12',
      prompt: 'To enable single-command lab cleanup on Microsoft Azure so no orphaned disks or IPs keep billing you, put every lab resource inside one dedicated Resource ___.',
      answers: [['group', 'resource group']],
      explanation: 'Deleting an Azure Resource Group (`az group delete -n <name> --yes`) atomically removes every resource inside it.',
      tags: ['azure-data-engineering', 'cloud-cost-control'],
    },
  ],
  assignment: {
    title: 'Multi-Cloud Security & Configuration Hygiene Audit (CLI)',
    md: `Before ShopFlow ships its multi-cloud repository to production, you must audit the repo directory \`/home/learner/cloud-audit\` from the command line:
1. Locate and remove the accidentally committed static AWS credentials file (\`aws-dev.env\`).
2. Lock down permissions on the local GCP config credentials file (\`gcp-local.conf\`) to owner-read/write only (\`chmod 600\`).
3. Scan \`configs/buckets.txt\` for any buckets marked \`PUBLIC_READ\` and save those matching lines into \`public-buckets.txt\` so the security team can remediate them.`,
    exercise: {
      id: 'p6-ex-m4-cloud-config-audit-cli',
      kind: 'cli',
      title: 'Remediate Leaked Cloud Credentials & Audit Public Buckets in Shell',
      difficulty: 'beginner',
      tags: ['cloud-security', 'iam-roles', 'aws-s3', 'multicloud'],
      xp: 140,
      cwd: '/home/learner/cloud-audit',
      fs: {
        '/home/learner/cloud-audit/aws-dev.env':
          'AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE\nAWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY\nAWS_DEFAULT_REGION=us-east-1\n',
        '/home/learner/cloud-audit/gcp-local.conf':
          '[project]\nid=shopflow-sandbox\nregion=us-central1\n',
        '/home/learner/cloud-audit/configs/buckets.txt':
          's3://shopflow-raw PRIVATE SSE-KMS\ns3://shopflow-legacy-exports PUBLIC_READ SSE-S3\ngs://shopflow-curated PRIVATE UNIFORM_IAM\ngs://shopflow-marketing-drop PUBLIC_READ LEGACY_ACL\nadls://shopflowlake PRIVATE HNS_ENABLED\n',
      },
      prompt: `You are inside \`/home/learner/cloud-audit\`. Perform all three security remediations using standard shell commands:
1. Delete the committed static AWS key file \`aws-dev.env\` (we use IAM Roles / OIDC instead!).
2. Restrict \`gcp-local.conf\` permissions to \`600\` (\`rw-------\`) using \`chmod\`.
3. Extract all lines containing \`PUBLIC_READ\` from \`configs/buckets.txt\` and redirect them into a new file named \`public-buckets.txt\` in the current directory.`,
      starter: `# Inspect files first
ls -la
`,
      hints: [
        'Remove the static credentials file with: `rm aws-dev.env`.',
        'Lock down the GCP config file to owner read/write only with: `chmod 600 gcp-local.conf`.',
        'Extract matching lines into the report file with: `grep PUBLIC_READ configs/buckets.txt > public-buckets.txt`.',
      ],
      solution: `rm aws-dev.env
chmod 600 gcp-local.conf
grep PUBLIC_READ configs/buckets.txt > public-buckets.txt`,
      solutionExplanation: `Removing committed static \`AKIA...\` credentials, tightening credential config permissions to \`600\` (\`rw-------\`), and auditing bucket inventory files for \`PUBLIC_READ\` exposures are routine day-one DevSecOps hygiene steps across AWS, GCP, and Azure repositories.`,
      checks: [
        {
          type: 'fileMissing',
          name: 'Static AWS credentials file aws-dev.env removed',
          path: '/home/learner/cloud-audit/aws-dev.env',
        },
        {
          type: 'mode',
          name: 'gcp-local.conf permissions restricted to rw------- (600)',
          path: '/home/learner/cloud-audit/gcp-local.conf',
          mode: 'rw-------',
        },
        {
          type: 'fileExists',
          name: 'public-buckets.txt report created',
          path: '/home/learner/cloud-audit/public-buckets.txt',
        },
        {
          type: 'fileContains',
          name: 'public-buckets.txt flags exposed S3 bucket',
          path: '/home/learner/cloud-audit/public-buckets.txt',
          text: 's3://shopflow-legacy-exports PUBLIC_READ',
        },
        {
          type: 'fileContains',
          name: 'public-buckets.txt flags exposed GCS bucket',
          path: '/home/learner/cloud-audit/public-buckets.txt',
          text: 'gs://shopflow-marketing-drop PUBLIC_READ',
        },
      ],
    },
  },
};
