import type { Module } from '../../types';

export const m2AwsDataEngineering: Module = {
  id: 'p6-m2-aws-data-engineering',
  title: 'AWS for Data Engineering',
  summary:
    'Architect and build end-to-end AWS data platforms centered on Amazon S3, least-privilege IAM roles, AWS Glue, Amazon Athena, Redshift Serverless, Lambda, Kinesis, and EMR Serverless — with zero-spend LocalStack practice.',
  objectives: [
    'Design Amazon S3 lakehouse bucket topologies, Hive-style partition layouts, storage-class lifecycle rules, and SSE-KMS encryption.',
    'Write IAM Trust Policies and Execution Roles for AWS data services and evaluate IAM allow/deny precedence accurately.',
    'Explain when to use AWS Glue (Catalog, Crawlers, ETL Jobs), Amazon Athena, and Amazon Redshift Serverless — and prevent runaway scan bills.',
    'Select the right AWS compute and ingestion services across EC2, RDS, Lambda, EMR Serverless, Kinesis Data Streams, and Amazon Data Firehose.',
    'Practice S3, IAM, and boto3 pipeline workflows locally at $0 using LocalStack and AWS CLI.',
  ],
  lessons: [
    /* ================================================================== */
    /* LESSON 1: S3 Lakehouse Architecture, Partitioning, Lifecycle & IAM */
    /* ================================================================== */
    {
      id: 'p6-m2-l1-s3-lakehouse-and-iam',
      title: 'Amazon S3 Lakehouse Architecture, Storage Classes, Lifecycles & IAM Roles',
      summary:
        'Master Amazon S3 key layouts, storage classes, lifecycle policies, encryption, and IAM service roles — then practice creating buckets, policies, and uploads locally with LocalStack and boto3.',
      minutes: 55,
      tier: 'container',
      objectives: [
        'Explain why Amazon S3 is the decoupled storage backbone of AWS data engineering — and what workloads do NOT belong on S3.',
        'Design Hive-style partitioned S3 key layouts that avoid both high-cardinality explosion and the small-file problem.',
        'Choose optimal S3 storage classes and author JSON Lifecycle rules (including aborting incomplete multipart uploads).',
        'Distinguish SSE-S3 from SSE-KMS encryption and IAM Trust Policies from Permission Policies.',
        'Run LocalStack + AWS CLI + boto3 commands on macOS and Linux to test S3 and IAM locally at $0.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Amazon S3 Is the Center of Gravity in AWS Data Engineering

Every modern AWS data architecture — whether queried by Athena, transformed by Glue or EMR Serverless, loaded into Redshift, or exposed as Apache Iceberg tables — starts and ends on **Amazon S3 (Simple Storage Service)**.

Why? Traditional Hadoop HDFS coupled disk storage to compute servers: if you needed 100 TB more disk, you had to pay for extra CPU and RAM nodes even if your compute was idle. Amazon S3 **decouples storage from compute** completely:
- **99.999999999% (11 nines) durability** across multiple Availability Zones inside a Region.
- **Virtually unlimited scale** (objects up to 5 TB each; no capacity planning or volume resizing).
- **Cheap**: **$0.023 / GB-month** for S3 Standard (\`us-east-1\`), dropping to **$0.00099 / GB-month** in Glacier Deep Archive.
- **Zero-copy sharing**: Ten different teams can run Athena, Spark, DuckDB, and Redshift Spectrum against the *same* Parquet files concurrently without contending for a single database's CPU.

### When NOT to Use Amazon S3 Directly
S3 is an **immutable object store**, not a POSIX filesystem or transactional database:
- Never use S3 for **single-row OLTP updates** (e.g., decrementing inventory on checkout) — modifying 1 byte requires rewriting the entire object! Use Amazon RDS or DynamoDB instead.
- Never mount S3 directly as a random-write filesystem for a database engine or append-only WAL log.
- Avoid writing millions of **tiny 5 KB JSON objects**: LIST/GET request overhead and query-planning latency will cripple Athena and Spark (the **small-file problem**). Target **128 MB–1 GB** compressed Parquet files (or manage compaction automatically with Apache Iceberg).

## Designing Production S3 Key Layouts (Medallion + Hive Partitioning)

S3 has no real folders — only flat **object keys** inside a globally unique **bucket**. The \`/\` characters in a key create logical **prefixes** that query engines use for **partition pruning**.

ShopFlow organizes its data lake into three clear zones (either separate buckets for strict IAM isolation or top-level prefixes):
- \`s3://shopflow-raw/orders/dt=2026-03-15/orders_001.json.gz\` *(immutable landing zone, exact copy of source)*
- \`s3://shopflow-clean/orders/year=2026/month=03/day=15/part-0000.parquet\` *(validated, typed, deduplicated)*
- \`s3://shopflow-curated/fct_orders/year=2026/month=03/day=15/part-0000.parquet\` *(business-ready marts for BI/Athena/Redshift)*

### S3 Key Naming Rules That Prevent Hours of Debugging
1. **Zero-pad dates**: Always use \`month=03/day=05\`, never \`month=3/day=5\`. Lexicographical sorting then matches chronological sorting!
2. **Use Hive \`key=value\` prefixes** for partition columns (when not using Iceberg's hidden partitioning) so Glue Crawlers, Athena, Spark, and DuckDB discover partitions automatically.
3. **Partition on low-to-medium cardinality query predicates**: \`dt\` or \`year/month/day\` (and occasionally \`region\`). **Never** partition by \`order_id\`, \`user_id\`, or raw \`timestamp\` — creating 50 million single-row partitions destroys Glue Catalog performance and inflates \`LIST\` bills.
4. **No leading slashes, spaces, or uppercase inconsistencies**: Stick to lowercase \`a-z\`, \`0-9\`, \`-\`, \`_\`, \`/\`, \`=\`.

## S3 Storage Classes & Lifecycle Automation

| S3 Storage Class | Approx. Rate (\`us-east-1\`) | Min. Duration | Retrieval Fee | Best Data Engineering Use Case |
| :--- | :--- | :--- | :--- | :--- |
| **S3 Standard** | ~$0.023 / GB-mo | None | Free | Hot curated Parquet tables, active ETL staging |
| **S3 Intelligent-Tiering** | ~$0.023 -> $0.0125 / GB-mo (+ small monitoring fee/1k objects >128 KB) | None | Free (auto-tiers) | Analytical lakes with unpredictable query access patterns |
| **S3 Standard-IA** | ~$0.0125 / GB-mo | 30 days | ~$0.01 / GB | Historical partitions queried once a quarter |
| **S3 Glacier Instant Retrieval** | ~$0.004 / GB-mo | 90 days | ~$0.03 / GB | Compliance logs needing millisecond occasional reads |
| **S3 Glacier Flexible Retrieval** | ~$0.0036 / GB-mo | 90 days | Varies (mins–hrs) | Cold backups, raw landing data kept for annual replay |
| **S3 Glacier Deep Archive** | ~$0.00099 / GB-mo | 180 days | Varies (12–48 hrs) | 7-year financial/tax regulatory retention |

### Production Lifecycle JSON Rule (Always Abort Multipart Uploads!)
\`\`\`json
{
  "Rules": [
    {
      "ID": "RawRetentionAndCleanup",
      "Filter": { "Prefix": "orders/" },
      "Status": "Enabled",
      "Transitions": [
        { "Days": 30, "StorageClass": "STANDARD_IA" },
        { "Days": 90, "StorageClass": "GLACIER" }
      ],
      "Expiration": { "Days": 365 },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 7 }
    }
  ]
}
\`\`\`

\`\`\`mermaid
flowchart LR
    Ingest["Ingestion<br/>(Lambda / Firehose / DMS)"] --> Raw["S3 Raw Bucket<br/>SSE-KMS + Block Public Access<br/>Day 0: Standard"]
    Raw -->|"Lifecycle Day 30"| IA["Standard-IA<br/>($0.0125/GB)"]
    IA -->|"Lifecycle Day 90"| Glacier["Glacier Flexible<br/>($0.0036/GB)"]
    Glacier -->|"Lifecycle Day 365"| Expire["Auto-Expire"]
    Raw -->|"Glue / Spark ETL<br/>via IAM Service Role"| Curated["S3 Curated Bucket<br/>Partitioned Parquet<br/>Intelligent-Tiering"]
    IAM["IAM Role<br/>Trust: glue.amazonaws.com<br/>Policy: Scoped R/W + KMS"] -.->|"STS Temp Creds"| Curated
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m2-l1-q1',
              prompt:
                'ShopFlow stores raw JSON order payloads in S3 and queries them heavily for 14 days, rarely between days 30 and 90, and only keeps them for 7 years for tax audits (12-hour restore latency is acceptable). Which S3 configuration is most cost-effective?',
              options: [
                'Keep everything in S3 Standard forever to avoid lifecycle rule complexity.',
                'Move objects directly to Glacier Deep Archive on day 1 and read them back every morning during ETL.',
                'Use an S3 Lifecycle policy: S3 Standard (days 0–30) -> Standard-IA (days 30–90) -> Glacier Deep Archive (day 90 to 7 years), plus AbortIncompleteMultipartUpload after 7 days.',
                'Store them on an attached EC2 EBS gp3 volume instead of S3.',
              ],
              answer: 2,
              explanation:
                'Transitioning cold raw data along a lifecycle ladder matches storage cost to access frequency while honoring minimum duration rules (30d for Standard-IA, 180d for Deep Archive). Putting actively read day-1 data into Glacier Deep Archive would break ETL and incur massive retrieval and early-deletion charges.',
              tags: ['aws-s3', 's3-lifecycle', 'cloud-cost-control'],
            },
            {
              kind: 'truefalse',
              id: 'p6-m2-l1-q2',
              prompt:
                'Partitioning an S3 Parquet dataset by `customer_id=100001/` through `customer_id=999999/` (one prefix per customer) improves Amazon Athena performance for time-range analytics.',
              answer: false,
              explanation:
                'False! Partitioning by a high-cardinality column like `customer_id` creates hundreds of thousands of tiny files and partitions (the small-file and metadata-explosion anti-pattern). Partition by coarse time units like `dt=YYYY-MM-DD` (or `year/month/day`) and sort/cluster by `customer_id` inside Parquet row groups.',
              tags: ['aws-s3', 's3-partitioning'],
            },
          ],
        },
        {
          type: 'text',
          md: `## S3 Security & IAM Service Roles in Practice

Every production S3 bucket at ShopFlow enforces **four mandatory controls**:
1. **Block Public Access**: Enabled at **both** the AWS Account level and the Bucket level.
2. **Server-Side Encryption**:
   - **SSE-S3 (AES-256)**: Enabled automatically by default on every new S3 object at **$0 extra**. Good baseline, no separate key policy or CloudTrail key-usage audit.
   - **SSE-KMS**: Uses an AWS Key Management Service key. Adds **separate IAM/key-policy separation of duties** and **CloudTrail audit logs** showing every decrypt event — mandatory for PII/PCI datasets! Enable **S3 Bucket Keys** to cut KMS API request fees by up to 99%.
3. **IAM Trust Policy vs. Permission Policy**:
   - A **Trust Policy** answers *"Who is allowed to assume this role?"* (e.g., \`"Principal": { "Service": "glue.amazonaws.com" }\`).
   - A **Permission Policy** answers *"Once assumed, what API actions can this role call?"* (e.g., \`s3:GetObject\` on \`shopflow-raw/*\` and \`kms:Decrypt\` on the raw KMS key).

### IAM Policies vs. S3 Bucket Policies (When to Use Each)

In AWS, S3 access can be controlled from **two sides**:
- **IAM Identity-Based Policy** (attached to a Role/User): Best for managing what *your* account's pipelines can reach (e.g., \`ShopFlowGlueRole\` can read \`shopflow-raw\` and write \`shopflow-curated\`).
- **S3 Bucket Policy** (resource-based JSON attached directly to the bucket): Essential for **cross-account sharing** (e.g., letting a separate \`shopflow-bi\` AWS account read \`shopflow-curated\`) AND for **bucket-wide security guardrails** — such as denying any non-TLS HTTP request or denying any \`PutObject\` upload that omits \`SSE-KMS\` encryption headers:

\`\`\`json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyUnencryptedUploads",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::shopflow-curated/*",
      "Condition": {
        "StringNotEquals": { "s3:x-amz-server-side-encryption": "aws:kms" }
      }
    }
  ]
}
\`\`\`

### Solving the Small-File Problem Before It Reaches Curated
When upstream streaming producers drop 10,000 tiny 20 KB JSON files per hour into \`shopflow-raw\`, querying them directly causes massive Athena/Spark planning overhead. ShopFlow schedules a lightweight nightly **compaction job** (using DuckDB, Glue, or Spark \`coalesce\`) that reads each day's raw prefix and writes out **128 MB–512 MB ZSTD-compressed Parquet files** into \`shopflow-curated\`, shrinking file count by 1,000x and query latency by 20x.

### Hands-On Container Lab: LocalStack Hobby + AWS CLI + boto3 (macOS & Linux)

Run this end-to-end lab locally at **$0** (works identically on Apple Silicon macOS and 8 GB Ubuntu Linux with LocalStack Hobby running on port \`4566\` with your free \`LOCALSTACK_AUTH_TOKEN\` from Module 1):

\`\`\`bash
# 1. Create a bucket and apply a lifecycle policy in LocalStack
aws --profile localstack --endpoint-url=http://localhost:4566 \\
  s3 mb s3://shopflow-raw

# 2. Create an IAM Service Role with a Glue Trust Policy
cat << 'EOF' > /tmp/glue-trust.json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Service": "glue.amazonaws.com" },
    "Action": "sts:AssumeRole"
  }]
}
EOF

aws --profile localstack --endpoint-url=http://localhost:4566 \\
  iam create-role \\
  --role-name ShopFlowGlueEtlRole \\
  --assume-role-policy-document file:///tmp/glue-trust.json

# 3. Upload a partitioned object via Python boto3 pointed at LocalStack
python3 - << 'PY'
import boto3
s3 = boto3.client(
    "s3",
    endpoint_url="http://localhost:4566",
    aws_access_key_id="test",
    aws_secret_access_key="test",
    region_name="us-east-1",
)
s3.put_object(
    Bucket="shopflow-raw",
    Key="orders/year=2026/month=03/day=15/part-000.json",
    Body=b'{"order_id": 101, "amount": 49.99}\\n',
)
resp = s3.list_objects_v2(Bucket="shopflow-raw", Prefix="orders/year=2026/")
print([obj["Key"] for obj in resp.get("Contents", [])])
PY
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Always Enable S3 Bucket Keys When Using SSE-KMS',
          md: 'Without S3 Bucket Keys, every single \`GetObject\` or \`PutObject\` call hits AWS KMS (~$0.03 per 10,000 requests). If a Spark job reads 5 million objects, KMS request fees alone can add $15/run. Turning on **S3 Bucket Keys** generates a short-lived bucket-level data key inside S3, cutting KMS API costs by **up to 99%** while preserving KMS key policies and auditability.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m2-l1-q3',
              prompt:
                'ShopFlow’s Glue ETL role already has `s3:GetObject` on `arn:aws:s3:::shopflow-raw/*`, yet reading SSE-KMS encrypted objects fails with `AccessDenied`. What is the most likely missing permission?',
              options: [
                '`s3:PutBucketPublicAccessBlock` on the account.',
                '`kms:Decrypt` on the customer-managed KMS key used to encrypt the S3 bucket (in both the IAM role policy and the KMS key policy).',
                '`ec2:RunInstances` in `us-east-1`.',
                'Switching from Parquet to uncompressed CSV.',
              ],
              answer: 1,
              explanation:
                'SSE-KMS adds a second authorization check at AWS KMS: the caller needs BOTH S3 read permissions AND `kms:Decrypt` permission on the encrypting KMS key.',
              tags: ['aws-s3', 'cloud-security', 'iam-roles'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-s3-partition-layout',
            kind: 'python',
            title: 'Design & Validate S3 Hive-Partitioned Data Lake Paths',
            difficulty: 'intermediate',
            tags: ['aws-s3', 's3-partitioning', 's3-lifecycle'],
            xp: 150,
            prompt: `ShopFlow enforces strict S3 naming and file-sizing conventions across all ingestion jobs so Athena and Glue never suffer from partition explosion or small-file slowdowns.

Implement two functions:
1. \`build_hive_s3_uri(bucket: str, zone: str, dataset: str, event_date: str, filename: str) -> str\`
   - \`event_date\` is an ISO date string \`"YYYY-MM-DD"\` (e.g. \`"2026-03-05"\`).
   - Return a normalized lowercase S3 URI of the exact form:
     \`"s3://<bucket>/<zone>/<dataset>/year=<YYYY>/month=<MM>/day=<DD>/<filename>"\`
   - Strip leading/trailing slashes and spaces from all string segments, and ensure \`bucket\`, \`zone\`, and \`dataset\` are lowercased. Raise \`ValueError\` if \`event_date\` is not valid \`YYYY-MM-DD\` (must have 3 numeric parts of lengths 4, 2, 2 with month 1..12 and day 1..31).

2. \`audit_s3_objects(objects: list[dict]) -> dict\`
   Each dict in \`objects\` has: \`{"key": str, "size_mb": float, "age_days": int, "access_tier": str}\` where \`access_tier\` is \`"hot"\`, \`"quarterly"\`, or \`"compliance"\`.
   Inspect every object and return:
   - \`"invalid_keys"\`: list of keys that violate ANY naming rule:
     - starts with \`"/"\`
     - contains whitespace (\`" "\`)
     - contains a high-cardinality partition segment matching \`order_id=\`, \`customer_id=\`, or \`user_id=\` (case-insensitive)
   - \`"small_file_count"\`: count of objects where \`size_mb < 1.0\`
   - \`"recommended_classes"\`: dict mapping each object \`key\` to its target S3 storage class:
     - If \`access_tier == "compliance"\` and \`age_days >= 180\`: \`"DEEP_ARCHIVE"\`
     - Else if \`access_tier == "compliance"\` or (\`access_tier == "quarterly"\` and \`age_days >= 90\`): \`"GLACIER_IR"\`
     - Else if \`access_tier == "quarterly"\` and \`age_days >= 30\`: \`"STANDARD_IA"\`
     - Else: \`"STANDARD"\``,
            starter: `def build_hive_s3_uri(
    bucket: str, zone: str, dataset: str, event_date: str, filename: str
) -> str:
    """Build a normalized Hive-partitioned S3 URI."""
    # TODO: Validate event_date (YYYY-MM-DD) and return normalized s3:// URI
    return ""

def audit_s3_objects(objects: list[dict]) -> dict:
    """Audit S3 keys for naming anti-patterns, small files, and lifecycle storage classes."""
    # TODO: Return {"invalid_keys": [...], "small_file_count": int, "recommended_classes": {...}}
    return {}
`,
            hints: [
              'For build_hive_s3_uri, split event_date.strip() on "-". Check len(parts) == 3, lengths (4, 2, 2), all .isdigit(), 1 <= int(month) <= 12, and 1 <= int(day) <= 31; otherwise raise ValueError.',
              'Strip whitespace and "/" from bucket, zone, dataset, and filename via .strip().strip("/"). Lowercase bucket, zone, and dataset (keep filename stripped).',
              'In audit_s3_objects, check key.startswith("/"), (" " in key), and any(bad in key.lower() for bad in ("order_id=", "customer_id=", "user_id=")). Apply the storage-class rules in exact top-to-bottom order.',
            ],
            solution: `HIGH_CARD_PARTITIONS = ("order_id=", "customer_id=", "user_id=")

def build_hive_s3_uri(
    bucket: str, zone: str, dataset: str, event_date: str, filename: str
) -> str:
    """Build a normalized Hive-partitioned S3 URI."""
    parts = event_date.strip().split("-")
    if len(parts) != 3 or [len(p) for p in parts] != [4, 2, 2] or not all(p.isdigit() for p in parts):
        raise ValueError(f"Invalid ISO date: {event_date}")
    year, month, day = parts
    if not (1 <= int(month) <= 12 and 1 <= int(day) <= 31):
        raise ValueError(f"Out-of-range ISO date: {event_date}")

    clean_bucket = bucket.strip().strip("/").lower()
    clean_zone = zone.strip().strip("/").lower()
    clean_dataset = dataset.strip().strip("/").lower()
    clean_file = filename.strip().strip("/")

    return (
        f"s3://{clean_bucket}/{clean_zone}/{clean_dataset}/"
        f"year={year}/month={month}/day={day}/{clean_file}"
    )

def audit_s3_objects(objects: list[dict]) -> dict:
    """Audit S3 keys for naming anti-patterns, small files, and lifecycle storage classes."""
    invalid_keys = []
    small_file_count = 0
    recommended_classes = {}

    for obj in objects:
        key = obj["key"]
        size_mb = obj["size_mb"]
        age_days = obj["age_days"]
        tier = obj["access_tier"]

        lower_key = key.lower()
        is_invalid = (
            key.startswith("/")
            or " " in key
            or any(hc in lower_key for hc in HIGH_CARD_PARTITIONS)
        )
        if is_invalid:
            invalid_keys.append(key)

        if size_mb < 1.0:
            small_file_count += 1

        if tier == "compliance" and age_days >= 180:
            storage_class = "DEEP_ARCHIVE"
        elif tier == "compliance" or (tier == "quarterly" and age_days >= 90):
            storage_class = "GLACIER_IR"
        elif tier == "quarterly" and age_days >= 30:
            storage_class = "STANDARD_IA"
        else:
            storage_class = "STANDARD"

        recommended_classes[key] = storage_class

    return {
        "invalid_keys": invalid_keys,
        "small_file_count": small_file_count,
        "recommended_classes": recommended_classes,
    }
`,
            solutionExplanation: `Centralizing S3 URI construction in a shared utility library prevents inconsistent prefix casing, unpadded dates (\`month=3\`), and accidental leading slashes (which create empty \`/\` folders in S3). Auditing for high-cardinality partition keys (\`customer_id=\`) and sub-1 MB small files catches the two most expensive Athena/Spark performance bugs before data ever reaches production.`,
            tests: [
              {
                name: 'build_hive_s3_uri normalizes valid inputs cleanly',
                code: `uri = build_hive_s3_uri(" ShopFlow-Lake ", "/Curated/", "Orders/", "2026-03-05", "/part-000.parquet")
assert uri == "s3://shopflow-lake/curated/orders/year=2026/month=03/day=05/part-000.parquet", f"Got {uri}"`,
              },
              {
                name: 'build_hive_s3_uri rejects unpadded or invalid dates',
                code: `for bad in ("2026-3-5", "2026-13-01", "2026/03/05", "not-a-date"):
    raised = False
    try:
        build_hive_s3_uri("lake", "raw", "orders", bad, "a.parquet")
    except ValueError:
        raised = True
    assert raised, f"Expected ValueError for invalid date {bad}"`,
              },
              {
                name: 'audit_s3_objects flags bad keys, small files, and recommends storage classes',
                code: `sample = [
    {"key": "curated/orders/year=2026/month=03/day=15/part-0.parquet", "size_mb": 256.0, "age_days": 5, "access_tier": "hot"},
    {"key": "/raw/orders/part-1.json", "size_mb": 0.2, "age_days": 45, "access_tier": "quarterly"},
    {"key": "raw/orders/customer_id=42/a.json", "size_mb": 0.05, "age_days": 120, "access_tier": "quarterly"},
    {"key": "archive/tax 2025/ledger.parquet", "size_mb": 512.0, "age_days": 200, "access_tier": "compliance"},
    {"key": "archive/audit/q1.parquet", "size_mb": 128.0, "age_days": 60, "access_tier": "compliance"},
]
res = audit_s3_objects(sample)
assert set(res["invalid_keys"]) == {
    "/raw/orders/part-1.json",
    "raw/orders/customer_id=42/a.json",
    "archive/tax 2025/ledger.parquet",
}, f"Unexpected invalid_keys: {res.get('invalid_keys')}"
assert res["small_file_count"] == 2, f"Expected 2 small files, got {res.get('small_file_count')}"
rc = res["recommended_classes"]
assert rc["curated/orders/year=2026/month=03/day=15/part-0.parquet"] == "STANDARD"
assert rc["/raw/orders/part-1.json"] == "STANDARD_IA"
assert rc["raw/orders/customer_id=42/a.json"] == "GLACIER_IR"
assert rc["archive/tax 2025/ledger.parquet"] == "DEEP_ARCHIVE"
assert rc["archive/audit/q1.parquet"] == "GLACIER_IR"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Forgetting `AbortIncompleteMultipartUpload` in S3 Lifecycle rules, causing failed Spark/SDK uploads to accumulate invisible S3 Standard storage charges indefinitely.',
        'Confusing an IAM Role’s Trust Policy (who can assume the role) with its Permission Policy (what AWS APIs the role can invoke).',
        'Enabling SSE-KMS on a high-volume Parquet lake without turning on S3 Bucket Keys, causing huge KMS request bills.',
        'Writing unpadded date prefixes like `month=3/day=7`, breaking string range queries and alphabetical listings.',
      ],
      troubleshooting: [
        {
          problem: 'Glue job fails with `KMS.AccessDeniedException` even though the role has `s3:GetObject` on the bucket.',
          fix: 'When objects are encrypted with a customer-managed KMS key (SSE-KMS), the IAM role MUST also have `kms:Decrypt` (and `kms:GenerateDataKey` for writes) in both its IAM policy and the KMS Key Policy.',
        },
        {
          problem: '`boto3` tries to hit real AWS endpoints instead of LocalStack and raises `InvalidClientTokenId`.',
          fix: 'Explicitly pass `endpoint_url="http://localhost:4566"` to `boto3.client(...)` (or set `AWS_ENDPOINT_URL=http://localhost:4566` in newer SDK/CLI versions) along with dummy credentials.',
        },
      ],
      references: [
        {
          title: 'Amazon S3 Storage Classes',
          url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Amazon S3 Lifecycle Configuration',
          url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Amazon S3 Pricing',
          url: 'https://aws.amazon.com/s3/pricing/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Reducing KMS Costs with Amazon S3 Bucket Keys',
          url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/bucket-key.html',
          publisher: 'Amazon Web Services',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 2: AWS Glue, Amazon Athena & Redshift Serverless            */
    /* ================================================================== */
    {
      id: 'p6-m2-l2-glue-athena-and-redshift',
      title: 'Serverless Metadata, SQL & Warehousing: AWS Glue, Athena & Redshift Serverless',
      summary:
        'Connect your S3 data lake to the AWS Glue Data Catalog, query Parquet serverlessly with Amazon Athena, and serve high-concurrency BI dashboards with Amazon Redshift Serverless.',
      minutes: 60,
      tier: 'browser',
      objectives: [
        'Explain the three components of AWS Glue: Data Catalog, Crawlers (and their production caveats), and serverless PySpark ETL Jobs.',
        'Optimize Amazon Athena cost ($5/TB scanned) using Parquet, partitioning, Partition Projection, CTAS, and Workgroup scan limits.',
        'Explain Amazon Redshift Serverless architecture (decoupled Managed Storage + RPU compute starting at 4 RPUs) and when to choose Redshift over Athena.',
        'Write analytical SQL queries compatible with cloud warehouse patterns while understanding PostgreSQL vs. Athena/Trino vs. Redshift dialect differences.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why S3 Alone Isn't Enough: The Catalog + Query Layer

Amazon S3 stores bytes, not SQL tables. To run \`SELECT region, SUM(revenue) FROM fct_orders WHERE order_date >= DATE '2026-03-01'\`, you need two things on top of S3:
1. **A Metadata Catalog** that maps the table name \`fct_orders\` to its S3 path, column types, file format (Parquet/Iceberg), and partition locations -> **AWS Glue Data Catalog**.
2. **A Distributed Query Engine** that reads only the needed partitions and columns -> **Amazon Athena** (serverless lakehouse SQL) or **Amazon Redshift Serverless** (cloud data warehouse).

## 1. AWS Glue: Catalog, Crawlers & Serverless ETL

People often confuse "AWS Glue" as one single tool. It is actually **three distinct capabilities**:

### A. AWS Glue Data Catalog
A managed, Hive-compatible central metastore shared across Athena, EMR, Redshift Spectrum, and Spark.
- **Cost**: Your first **1 million objects** (tables + partitions) stored and first **1 million requests per month are free**, then ~$1 per 100,000 objects/month.
- **Role**: Single source of truth for schemas across your entire AWS account (paired with **AWS Lake Formation** for table/column/row-level governance).

### B. AWS Glue Crawlers (Use Carefully!)
Crawlers scan S3 prefixes, infer schemas (JSON, CSV, Parquet), and register tables/partitions in the Glue Catalog.
- **Great for**: Exploring messy third-party raw drops during development.
- **Dangerous in production**: If one malformed JSON file arrives with a string in a numeric field, a Crawler can silently mutate your column type or split one table into 50 broken tables. Production teams prefer **explicit DDL**, **Apache Iceberg catalogs**, or **dbt/Terraform-managed schemas** over blind scheduled Crawlers.

### C. AWS Glue ETL Jobs
Serverless PySpark (or lightweight Python Shell) jobs billed per second (1-minute minimum) in **DPUs (Data Processing Units)** — 1 standard DPU (\`G.1X\`) provides 4 vCPUs and 16 GB RAM at **$0.44 per DPU-hour** on Glue versions 2.0 to 5.1 (AWS's pricing page, December 2026). **Glue 6.0**, now the default version for new jobs, has its own per-worker-type rates, so read the current rate off the pricing page before you budget; **Glue Flex** execution and **Graviton** workers are the usual discounts for non-urgent batch jobs.
- **Job Bookmarks**: Track which S3 files have already been processed so incremental batch jobs do not reprocess yesterday's raw files.
- **DynamicFrames vs. Spark DataFrames**: Glue's \`DynamicFrame\` handles dirty semi-structured JSON with mixed types (\`ResolveChoice\`), then converts cleanly via \`.toDF()\` to standard PySpark DataFrames for transformations.

## 2. Amazon Athena: Serverless SQL Directly Over S3

Amazon Athena is a fully serverless distributed SQL engine powered by **Trino/Presto** (plus optional Apache Spark). You write ANSI SQL, Athena reads Parquet or Apache Iceberg directly from S3, and you pay **$5.00 per TB scanned** (10 MB minimum per query; DDL and failed queries are **$0**).

### How ShopFlow Cuts Athena Bills by 98%
Imagine querying 1 month of a 1 TB unpartitioned CSV dataset:
- **Unpartitioned CSV**: Scans 1,000 GB -> **$5.00 per query**.
- **Convert to Parquet + ZSTD compression** (~5x smaller, columnar read of 3 of 30 columns): Scans ~20 GB -> **$0.10 per query**.
- **Add \`year/month/day\` Partitioning** (pruning to 1 month of 12): Scans ~1.7 GB -> **$0.0085 per query** (**99.8% cheaper**!).

### Two Must-Know Production Athena Features
1. **Partition Projection**: If a table has 50,000 date/hour partitions, looking them up in the Glue Catalog slows query planning by seconds and requires constant \`MSCK REPAIR TABLE\` runs. With **Partition Projection**, you define the date range and S3 URI template in table properties; Athena computes matching S3 paths *in memory* with zero catalog lookups!
2. **Athena Workgroups**: Create a workgroup per team (\`analytics-bi\`, \`ad-hoc-dev\`) with a **hard per-query data usage cutoff** (e.g., 25 GB). If an intern runs an accidental full-table \`SELECT *\`, Athena aborts the query automatically before spending $50.

\`\`\`sql
-- Example Athena External Table with Parquet & Partitioning
CREATE EXTERNAL TABLE IF NOT EXISTS shopflow_curated.fct_orders (
  order_id      BIGINT,
  customer_id   BIGINT,
  category      STRING,
  order_status  STRING,
  gross_amount  DECIMAL(10, 2)
)
PARTITIONED BY (order_date STRING)
STORED AS PARQUET
LOCATION 's3://shopflow-curated/fct_orders/'
TBLPROPERTIES ('parquet.compression'='SNAPPY');
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m2-l2-q1',
              prompt:
                'An analyst queries an unpartitioned 2 TB CSV table in Amazon Athena using `SELECT order_id, gross_amount FROM raw_orders LIMIT 10`. Roughly how much does this single query cost?',
              options: [
                '$0.00005, because `LIMIT 10` stops after scanning 10 rows.',
                'About $10.00 ($5/TB × 2 TB), because CSV is row-oriented and unpartitioned, forcing Athena to scan the dataset.',
                '$0.00, because `SELECT` statements under 100 rows are free.',
                '$0.44 per DPU-hour.',
              ],
              answer: 1,
              explanation:
                'In per-query Athena ($5/TB scanned), CSV is neither columnar nor partitioned; `LIMIT 10` does NOT prevent distributed workers from scanning large slices (often up to the full 2 TB) of CSV files. Converting to partitioned Parquet eliminates >95% of bytes scanned.',
              tags: ['aws-athena', 'cloud-cost-control'],
            },
            {
              kind: 'truefalse',
              id: 'p6-m2-l2-q2',
              prompt:
                'AWS Glue Data Catalog charges $0 for storing your first 1 million table/partition objects and processing your first 1 million catalog requests per month.',
              answer: true,
              explanation:
                'True. AWS Glue Data Catalog includes a permanent free tier of 1 million stored objects and 1 million requests per month, making it practically free for small and mid-sized data lakes.',
              tags: ['aws-glue', 'aws-pricing'],
            },
          ],
        },
        {
          type: 'text',
          md: `## 3. Amazon Redshift Serverless: Cloud MPP Data Warehouse

Athena shines for ad-hoc exploration and lakehouse SQL, but what happens when ShopFlow launches an executive BI dashboard refreshed by 150 concurrent users requiring **sub-second latency**, complex multi-table joins, materialized views, and fine-grained workload isolation? That is where **Amazon Redshift Serverless** steps in.

### Architecture & Current Pricing (Updated Base Capacity!)
Redshift is a columnar **Massively Parallel Processing (MPP)** data warehouse built on PostgreSQL-derived SQL. **Redshift Serverless** decouples storage from compute automatically:
- **Redshift Managed Storage (RMS)**: Backed by S3 with local SSD caching at **$0.024 / GB-month**. Scales automatically up to petabytes.
- **Compute (RPUs — Redshift Processing Units)**: Each RPU provides **16 GB memory** and proportional vCPU at **~$0.375 / RPU-hour** (\`us-east-1\`), billed per second (60-second minimum), and drops to **$0 when idle**!
- **Base Capacity**: AWS lowered the minimum base capacity from 8 RPUs down to **4 RPUs** (~$1.50/active hour, 64 GB RAM, up to 32 TB storage) — making Redshift Serverless practical even for smaller startups — scaling in increments of 8 RPUs above 8 (8, 16, 24, ..., 512+ RPUs). Always configure a **Max RPU limit** and **Usage Limits** to prevent runaway autoscaling!

### Redshift Performance Essentials
- **Bulk Loading**: Never load Redshift row-by-row with \`INSERT VALUES\`. Stage Parquet/CSV in S3 and run parallel \`COPY\`:

\`\`\`sql
-- Parallel bulk load from S3 Parquet into Redshift Serverless
CREATE TABLE analytics.fct_orders (
  order_id     BIGINT       NOT NULL,
  customer_id  BIGINT       NOT NULL,
  order_date   DATE         NOT NULL,
  category     VARCHAR(64)  NOT NULL,
  net_amount   DECIMAL(10,2)
)
DISTSTYLE KEY
DISTKEY (customer_id)
SORTKEY (order_date);

COPY analytics.fct_orders
FROM 's3://shopflow-curated/fct_orders/year=2026/month=03/'
IAM_ROLE 'arn:aws:iam::123456789012:role/ShopFlowRedshiftLoadRole'
FORMAT AS PARQUET;
\`\`\`

- **Distribution Style (\`DISTSTYLE\`)**: Controls how rows are sharded across compute slices (\`AUTO\` lets Redshift optimize automatically, \`KEY\` colocates matching join keys like \`customer_id\` to eliminate network shuffles during joins, \`ALL\` replicates small dimension tables like \`dim_products\` onto every node, \`EVEN\` round-robins rows).
- **Sort Keys (\`SORTKEY\`)**: Sorts rows on disk (e.g., \`order_date\`) so Redshift's 1 MB **Zone Maps** skip blocks outside your \`WHERE\` range without scanning them.
- **Zero-ETL & Redshift Spectrum**: Query S3 Iceberg/Parquet tables directly from Redshift (Spectrum) or stream OLTP tables straight from Aurora/RDS into Redshift with Zero-ETL integrations.

### Athena vs. Redshift Serverless — Decision Guide

| Dimension | Amazon Athena | Amazon Redshift Serverless |
| :--- | :--- | :--- |
| **Best For** | Ad-hoc SQL on S3, infrequent batch reports, inspecting raw/Iceberg lakes | High-concurrency BI dashboards, complex multi-join star schemas, sub-second SLAs |
| **Pricing Model** | **$5.00 / TB scanned** (or Provisioned DPUs) | **~$0.375 / RPU-hour** (active only, 4 RPU min) + **$0.024 / GB-mo** RMS |
| **Idle Cost** | $0 | $0 compute (storage still billed) |
| **Table Format** | Open S3 files (Parquet, Apache Iceberg, Delta, JSON, CSV) | Managed columnar tables + S3 external tables via Spectrum |

\`\`\`mermaid
flowchart LR
    S3["Amazon S3 Lake<br/>(Parquet / Iceberg)"]
    Catalog["AWS Glue Data Catalog<br/>(Schemas & Partitions)"]
    GlueETL["AWS Glue ETL Jobs<br/>(Serverless PySpark)"]
    Athena["Amazon Athena<br/>($5/TB scanned + Workgroup Caps)<br/>Ad-hoc & Lakehouse SQL"]
    Redshift["Redshift Serverless<br/>(4+ RPUs, $0 idle)<br/>High-Concurrency BI & Marts"]

    S3 <--> GlueETL
    GlueETL -.->|"Register Metadata"| Catalog
    Catalog <--> Athena
    S3 -->|"Direct Read + Partition Pruning"| Athena
    S3 -->|"Parallel COPY / Spectrum"| Redshift
    Catalog -.->|"External Schema"| Redshift
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'info',
          title: 'Dialect Note: PostgreSQL (PGlite) vs. Athena (Trino) & Redshift SQL',
          md: 'In the browser exercise below, you run real **PostgreSQL** via PGlite. Redshift shares PostgreSQL’s heritage, while Athena runs **Trino SQL**. Watch three minor dialect differences in production:\n- **Date truncation**: PostgreSQL & Redshift use `DATE_TRUNC(\'month\', order_ts)` (same as Trino/Athena!).\n- **Approximate counts**: Trino/Athena uses `APPROX_DISTINCT(customer_id)` and Redshift uses `APPROXIMATE COUNT(DISTINCT customer_id)` (standard PostgreSQL uses exact `COUNT(DISTINCT customer_id)`).\n- **String types**: Athena DDL uses `STRING` and `BIGINT`; PostgreSQL/Redshift use `TEXT`/`VARCHAR` and `BIGINT`.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m2-l2-q3',
              prompt:
                'How does Amazon Redshift Serverless charge for compute during nights and weekends when zero BI users or ETL jobs run queries?',
              options: [
                'It charges 4 RPUs continuously 24/7 regardless of query activity.',
                'It charges $0 for compute while idle (you only pay for Redshift Managed Storage at ~$0.024/GB-month).',
                'It charges $5.00 per TB of stored data per night.',
                'It charges a mandatory $500/month minimum compute retainer.',
              ],
              answer: 1,
              explanation:
                'Redshift Serverless bills RPU compute per second (60-second minimum) ONLY while actively running queries, scaling compute billing to $0 during idle periods while RMS storage continues at ~$0.024/GB-month.',
              tags: ['aws-redshift', 'aws-pricing'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-athena-redshift-analytics',
            kind: 'sql',
            title: 'Warehouse Category Revenue & Partition-Pruned Analytics (Athena/Redshift Style)',
            difficulty: 'intermediate',
            tags: ['aws-athena', 'aws-redshift', 'sql-analytics', 'partition-pruning'],
            xp: 160,
            datasets: [],
            setup: `CREATE TABLE s3_fct_orders (
  order_id BIGINT PRIMARY KEY,
  customer_id BIGINT NOT NULL,
  order_date DATE NOT NULL,
  category TEXT NOT NULL,
  order_status TEXT NOT NULL,
  gross_amount NUMERIC(10,2) NOT NULL,
  discount_amount NUMERIC(10,2) NOT NULL
);

INSERT INTO s3_fct_orders VALUES
  (1001, 501, '2026-02-28', 'Electronics', 'delivered', 500.00,  50.00),
  (1002, 502, '2026-03-01', 'Electronics', 'delivered', 800.00,  80.00),
  (1003, 503, '2026-03-02', 'Electronics', 'delivered', 400.00,  20.00),
  (1004, 502, '2026-03-05', 'Electronics', 'cancelled', 600.00,   0.00),
  (1005, 504, '2026-03-03', 'Apparel',     'delivered', 120.00,  10.00),
  (1006, 505, '2026-03-10', 'Apparel',     'shipped',   200.00,  20.00),
  (1007, 504, '2026-03-12', 'Apparel',     'returned',  150.00,   0.00),
  (1008, 506, '2026-03-14', 'Home',        'delivered', 300.00,  30.00),
  (1009, 507, '2026-03-20', 'Home',        'shipped',   250.00,  25.00),
  (1010, 508, '2026-03-25', 'Home',        'delivered', 150.00,  15.00),
  (1011, 509, '2026-04-01', 'Electronics', 'delivered', 999.00,   0.00);
`,
            prompt: `ShopFlow's curated table \`s3_fct_orders\` is partitioned by \`order_date\`. Write an analytical query (valid in PostgreSQL, Athena, and Redshift!) that calculates **March 2026** completed-order performance per \`category\`.

Requirements:
1. Prune strictly to March 2026 using an index/partition-friendly range predicate: \`order_date >= DATE '2026-03-01' AND order_date < DATE '2026-04-01'\`.
2. Include only valid revenue statuses: \`order_status IN ('delivered', 'shipped')\`.
3. Return one row per \`category\` with exact columns:
   - \`category\`
   - \`order_count\`: count of qualifying orders
   - \`unique_customers\`: \`COUNT(DISTINCT customer_id)\`
   - \`net_revenue\`: \`ROUND(SUM(gross_amount - discount_amount), 2)\`
   - \`avg_net_order_value\`: \`ROUND(AVG(gross_amount - discount_amount), 2)\`
4. Order by \`net_revenue DESC, category ASC\`.`,
            starter: `SELECT
  category
  -- TODO: add order_count, unique_customers, net_revenue, avg_net_order_value
FROM s3_fct_orders
WHERE order_date >= DATE '2026-03-01'
  AND order_date < DATE '2026-04-01'
  -- TODO: filter order_status, group by category, and order by net_revenue DESC
;
`,
            hints: [
              'Filter `order_status IN (\'delivered\', \'shipped\')` inside the `WHERE` clause so cancelled and returned orders are excluded before aggregation.',
              'Net revenue per order is `(gross_amount - discount_amount)`. Wrap both `SUM(...)` and `AVG(...)` in `ROUND(..., 2)`.',
              'Use `COUNT(*) AS order_count` and `COUNT(DISTINCT customer_id) AS unique_customers`, then `GROUP BY category ORDER BY net_revenue DESC, category ASC`.',
            ],
            solution: `SELECT
  category,
  COUNT(*) AS order_count,
  COUNT(DISTINCT customer_id) AS unique_customers,
  ROUND(SUM(gross_amount - discount_amount), 2) AS net_revenue,
  ROUND(AVG(gross_amount - discount_amount), 2) AS avg_net_order_value
FROM s3_fct_orders
WHERE order_date >= DATE '2026-03-01'
  AND order_date < DATE '2026-04-01'
  AND order_status IN ('delivered', 'shipped')
GROUP BY category
ORDER BY net_revenue DESC, category ASC;
`,
            solutionExplanation: `Writing explicit half-open range filters (\`order_date >= DATE '2026-03-01' AND order_date < DATE '2026-04-01'\`) instead of wrapping the partition column in a function like \`EXTRACT(MONTH FROM order_date) = 3\` is essential in both **Athena** (for S3 partition pruning) and **Redshift** (for Zone Map block skipping). Excluding cancelled/returned rows early shrinks aggregation memory and avoids distorted KPIs.`,
            checks: [
              {
                type: 'resultMatches',
                name: 'March 2026 category revenue summary matches expected',
                ordered: true,
                expected: `SELECT
  category,
  COUNT(*) AS order_count,
  COUNT(DISTINCT customer_id) AS unique_customers,
  ROUND(SUM(gross_amount - discount_amount), 2) AS net_revenue,
  ROUND(AVG(gross_amount - discount_amount), 2) AS avg_net_order_value
FROM s3_fct_orders
WHERE order_date >= DATE '2026-03-01'
  AND order_date < DATE '2026-04-01'
  AND order_status IN ('delivered', 'shipped')
GROUP BY category
ORDER BY net_revenue DESC, category ASC;`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Wrapping a partition column in a function (`WHERE YEAR(order_date) = 2026`) — this disables partition pruning in Athena and Zone Map skipping in Redshift, forcing a full scan!',
        'Running AWS Glue Crawlers blindly on production curated tables where unexpected schema drift can break downstream BI dashboards.',
        'Loading Amazon Redshift with row-by-row `INSERT` statements instead of parallel `COPY` from compressed Parquet files in S3.',
        'Forgetting to set a per-query data scan cap on Athena Workgroups or a Max RPU limit on Redshift Serverless.',
      ],
      troubleshooting: [
        {
          problem: 'Athena returns 0 rows after new dated Parquet files were uploaded to an S3 external table.',
          fix: 'The Glue Data Catalog does not know about the new partitions yet. Run `MSCK REPAIR TABLE db.tbl` (small tables), issue targeted `ALTER TABLE ... ADD PARTITION`, configure Partition Projection, or migrate to Apache Iceberg tables.',
        },
        {
          problem: 'Glue PySpark job throws `OutOfMemoryError` when reading millions of small JSON files.',
          fix: 'Enable Glue `groupFiles: "inPartition"` / `groupSize` to bundle small files into larger Spark partitions, or switch worker type from `G.1X` (16 GB) to `G.2X` (32 GB) and compact raw files into Parquet.',
        },
      ],
      references: [
        {
          title: 'Amazon Athena Performance Tuning Guide',
          url: 'https://docs.aws.amazon.com/athena/latest/ug/performance-tuning.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Amazon Athena Pricing',
          url: 'https://aws.amazon.com/athena/pricing/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'AWS Glue Documentation & Pricing',
          url: 'https://aws.amazon.com/glue/pricing/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Amazon Redshift Serverless Documentation',
          url: 'https://docs.aws.amazon.com/redshift/latest/mgmt/working-with-serverless.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Amazon Redshift Pricing',
          url: 'https://aws.amazon.com/redshift/pricing/',
          publisher: 'Amazon Web Services',
        },
      ],
    },

    /* ================================================================== */
    /* LESSON 3: EC2, RDS, Lambda, Kinesis, EMR Serverless & Ref Arch     */
    /* ================================================================== */
    {
      id: 'p6-m2-l3-compute-streaming-and-reference-arch',
      title: 'AWS Compute, OLTP Sources, Streaming & End-to-End Reference Architecture',
      summary:
        'Connect EC2, Amazon RDS, AWS Lambda, EMR Serverless, Kinesis Data Streams, and Amazon Data Firehose into a secure, production-grade AWS data engineering reference architecture.',
      minutes: 60,
      tier: 'container',
      objectives: [
        'Differentiate EC2, Amazon RDS, AWS Lambda, and Amazon EMR Serverless and select the lightest sufficient compute for each pipeline stage.',
        'Contrast Amazon Kinesis Data Streams with Amazon Data Firehose (formerly Kinesis Data Firehose) and calculate shard capacity accurately.',
        'Trace a complete production AWS e-commerce data engineering reference architecture from ingestion to governance.',
        'Simulate AWS IAM policy evaluation (Explicit Deny > Explicit Allow > Implicit Deny) and Kinesis shard sizing in Python.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Choosing AWS Compute & Operational Databases

Data pipelines on AWS rarely run on a single engine. ShopFlow's engineers combine five core compute/database primitives based on latency, payload size, and operational budget:

### 1. Amazon EC2 (IaaS Virtual Machines)
Full Linux VMs with complete control over CPU, RAM, NVMe disks, and networking.
- **When to use in DE**: Running self-hosted tools with unusual binaries, a lightweight single-node DuckDB/Airflow runner on a cheap ARM64 **Graviton** instance (\`t4g\` / \`m7g\` — up to 40% better price-performance than x86!), or Spot worker fleets.
- **When NOT to use**: Don't self-manage PostgreSQL or Spark on raw EC2 unless you truly need custom OS tuning.

### 2. Amazon RDS & Aurora (Managed OLTP Databases)
Managed PostgreSQL, MySQL, MariaDB, Oracle, or SQL Server (Multi-AZ failover, automated snapshots, point-in-time recovery).
- **DE Role**: RDS is typically your **upstream source system** (ShopFlow's checkout application writes orders to RDS PostgreSQL) AND occasionally hosts metadata stores (like an Airflow metadata DB).
- **Never point heavy analytical BI queries at the primary RDS writer!** Instead, stream changes out via **AWS DMS (Database Migration Service)** using PostgreSQL logical replication (CDC) into S3, or extract nightly from an **RDS Read Replica**.

### 3. AWS Lambda (Event-Driven Serverless Micro-ETL)
Runs Python/Node/Go code automatically in response to triggers (S3 \`ObjectCreated\`, EventBridge cron, API Gateway, SQS, Kinesis).
- **Limits to memorize**: Maximum **15-minute execution timeout**, up to **10 GB RAM** (CPU scales proportionally with RAM), up to **10 GB ephemeral \`/tmp\` disk**.
- **Always Free**: **1 million requests and 400,000 GB-seconds per month** forever!
- **Sweet spot**: Polling a SaaS API every 15 minutes and dropping JSON into S3, validating a newly uploaded CSV on S3 trigger, or orchestrating lightweight glue triggers.
- **Anti-pattern**: Trying to transform a 40 GB Parquet join inside Lambda — you will hit the 15-minute / 10 GB ceiling!

### 4. Amazon EMR Serverless (Serverless Distributed Spark)
When data grows past single-node memory (hundreds of GBs to tens of TBs) and you want pure **Apache Spark** (open-source Spark 3.5/4.x without Glue's proprietary wrappers), **EMR Serverless** provisions drivers and executors per job and scales to zero immediately when finished. You set \`maximumCapacity\` guardrails so a buggy cross-join cannot spin up 1,000 cores.

### Worked Code: Event-Driven Lambda Micro-ETL & EMR Serverless Job Submission

Here is how ShopFlow pairs **AWS Lambda** (for fast, lightweight validation when a file lands in S3) with **EMR Serverless** (for heavy distributed Spark transformations):

\`\`\`python
# Lambda handler triggered on S3 ObjectCreated (runs in <2 seconds, $0 under Always Free)
import json
import urllib.parse
import boto3

s3 = boto3.client("s3")

def lambda_handler(event, context):
    for record in event["Records"]:
        bucket = record["s3"]["bucket"]["name"]
        key = urllib.parse.unquote_plus(record["s3"]["object"]["key"])
        head = s3.head_object(Bucket=bucket, Key=key)
        if head["ContentLength"] == 0:
            raise ValueError(f"Empty raw file landed at s3://{bucket}/{key}")
    return {"status": "validated", "files": len(event["Records"])}
\`\`\`

And when ShopFlow needs to crunch 500 GB of Parquet orders nightly using pure PySpark without managing EC2 nodes:

\`\`\`bash
# Submit an EMR Serverless PySpark job with explicit executor sizing
aws emr-serverless start-job-run \\
  --application-id "$EMR_APP_ID" \\
  --execution-role-arn "arn:aws:iam::123456789012:role/ShopFlowEmrRole" \\
  --job-driver '{
    "sparkSubmit": {
      "entryPoint": "s3://shopflow-artifacts/jobs/build_fct_orders.py",
      "sparkSubmitParameters": "--conf spark.executor.cores=4 --conf spark.executor.memory=16g"
    }
  }'
\`\`\`

### Extracting From Amazon RDS Safely (Pattern Comparison)

| Extraction Pattern | Load on Primary OLTP DB | Latency | Best For |
| :--- | :--- | :--- | :--- |
| **Direct query on Primary** | High (**dangerous** — risks checkout outages!) | Real-time | **Never** for analytical batch ETL |
| **Nightly extract from Read Replica** | Zero on primary | Daily / hourly | Small-to-mid tables (<50 GB) without delete tracking needs |
| **AWS DMS CDC (Logical Replication)** | Very low (reads PostgreSQL WAL stream) | Near-real-time (seconds–minutes) | Capturing every \`INSERT\`, \`UPDATE\`, and \`DELETE\` continuously into S3/Kinesis |`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m2-l3-q2',
              prompt:
                'A junior engineer proposes using AWS Lambda to run a 25-minute PySpark aggregation that joins 60 GB of S3 Parquet files. Why will this fail?',
              options: [
                'AWS Lambda cannot read from Amazon S3.',
                'AWS Lambda enforces a hard 15-minute execution timeout and 10 GB memory ceiling; heavy batch Spark jobs belong on AWS Glue or Amazon EMR Serverless.',
                'AWS Lambda does not support Python.',
                'AWS Lambda costs $1,000 per invocation.',
              ],
              answer: 1,
              explanation:
                'Lambda caps execution at 15 minutes and 10 GB RAM, making it ideal for event-driven micro-ETL and small API extracts — NOT 60 GB distributed Spark aggregations (use EMR Serverless or Glue ETL instead).',
              tags: ['aws-lambda', 'aws-emr-serverless'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Real-Time Streaming: Kinesis Data Streams vs. Amazon Data Firehose

> **2024–2026 Naming Update**: In February 2024, AWS officially renamed *Amazon Kinesis Data Firehose* to **Amazon Data Firehose** (APIs, CLI commands, and IAM actions remain unchanged).

| Feature | Amazon Kinesis Data Streams (KDS) | Amazon Data Firehose |
| :--- | :--- | :--- |
| **Core Purpose** | Real-time ordered event log with custom stream consumers & replay | Zero-admin near-real-time delivery straight into S3, Redshift, Iceberg, Snowflake |
| **Scaling Unit** | **Shards** (Provisioned: ~$0.015/shard-hr; **1 MB/s or 1,000 records/s write**, **2 MB/s read** per shard) OR **On-Demand** (~$0.04/GB) | Completely serverless — billed strictly per GB ingested (~$0.029/GB) |
| **Retention & Replay** | 24 hours default (up to **365 days**) — multiple consumers can replay independently | **No storage / no replay** — buffers 60–900 seconds (or 1–128 MB) then flushes to destination |
| **Built-in Format Conversion** | None (consumer decodes raw bytes) | Automatically converts JSON -> **Parquet / ORC** and writes directly to S3 or **Apache Iceberg**! |
| **When to Pick** | Real-time fraud detection, stateful Flink/Spark Streaming, multiple consumers needing replay | Shipping clickstream or app logs cleanly into your S3 data lake with zero server management |

### Beyond Kinesis: AWS DMS (CDC) & Amazon MSK (Managed Kafka)
Two additional ingestion services appear constantly on both production AWS teams and the **AWS DEA-C01** exam:
- **AWS Database Migration Service (AWS DMS):** Performs an initial full load plus continuous **log-based Change Data Capture (CDC)** by reading PostgreSQL WAL (\`rds.logical_replication = 1\`) or MySQL binlogs and streaming inserts, updates, and deletes straight into S3 Parquet or Amazon Kinesis — capturing hard deletes without hammering the OLTP primary with \`SELECT *\` scans!
- **Amazon MSK (Managed Streaming for Apache Kafka):** Choose **Amazon MSK** (supporting Apache Kafka KRaft mode — zero ZooKeeper!) over Kinesis when your organization already builds on the open-source Kafka ecosystem, needs Kafka Connect / Schema Registry portability across clouds, or wants higher per-partition throughput (> 1 MB/s) without AWS-specific APIs. Use **MSK Serverless** for bursty/unpredictable traffic so you never hand-size broker EBS volumes.

## AWS Workflow Orchestration: EventBridge, Step Functions & MWAA

How do you chain S3 landings -> Glue ETL -> Athena quality checks -> Redshift \`COPY\` -> Slack alerts without fragile cron scripts? AWS offers three orchestration tiers:

| Service | Programming Model | Cost Profile | Best Production Fit |
| :--- | :--- | :--- | :--- |
| **Amazon EventBridge** | Serverless event router (matches S3 \`ObjectCreated\`, Glue \`Job State Change\`, cron schedules) | Pennies ($1.00 per million custom events; AWS service events free) | **Event-driven glue**: triggering Lambda or Step Functions the instant a file lands or a job fails |
| **AWS Step Functions** | Managed visual/JSON state machines (retries, backoff, parallel fan-out, conditional branches) | Pay-per-state-transition (~$0.025 per 1,000 Standard transitions; **4,000/mo Always Free**) | **Cloud-native AWS ETL pipelines** (EventBridge -> Step Functions -> Glue/EMR/Athena/SNS) with **$0 idle cost**! |
| **Amazon MWAA** *(Managed Workflows for Apache Airflow)* | Fully managed Python Airflow DAGs | Always-on environment (~**$300–$350/month minimum** for \`mw1.small\`; no Always Free tier) | Teams with **existing Python Airflow DAG fleets** requiring complex multi-cloud/dbt/Snowflake operators and backfill UIs |

> **FinOps Rule for Learners & Small Teams:** Just like GCP Cloud Composer, **Amazon MWAA** carries a ~$300+/month always-on floor. Use **EventBridge + Step Functions** (virtually $0 at small volume) for AWS-native workflows, or run Apache Airflow 3 locally in Docker for learning!

## AWS Data Operations, Auditing & Governance (DEA-C01 Domains 3 & 4)

Shipping a pipeline is only half the job — production AWS data teams pair four operational & governance services around every lakehouse:
1. **Amazon CloudWatch (Logs, Metrics & Alarms):** Collects stdout/stderr from Lambda, Glue, EMR Serverless, and Step Functions; triggers SNS/PagerDuty alarms on job failures, \`OldestReplicationSlotLag\` (DMS), or Kinesis \`IteratorAgeMilliseconds\` (consumer lag!).
2. **AWS CloudTrail (Immutable API Audit Log):** Records **every single AWS API call** (\`who\` assumed \`which\` IAM role, from \`which\` IP, calling \`s3:GetObject\` or \`kms:Decrypt\` at \`what\` exact timestamp). Essential for security forensics and compliance audits — always enable S3 Data Events on sensitive PII buckets.
3. **AWS Lake Formation (Fine-Grained Lakehouse Governance):** Sits on top of S3 and the Glue Data Catalog to grant **database, table, column, row-level, and cell-level** access centrally across Athena, Redshift Spectrum, Glue, and EMR — replacing sprawling per-bucket S3 IAM policies with scalable **LF-Tags** (tag-based ABAC, e.g., \`classification=pii\`)!
4. **Amazon Macie (Automated S3 PII Discovery):** Uses machine learning and pattern matching to continuously scan S3 buckets for unmasked credit cards, SSNs, passports, and accidentally exposed public buckets, emitting findings straight to Security Hub and EventBridge.

## Putting It All Together: ShopFlow's Production AWS Reference Architecture

Notice how every lesson in Modules 1 and 2 snaps together into one cohesive, secure, cost-controlled architecture:

\`\`\`mermaid
flowchart LR
    subgraph Sources["Upstream Sources"]
        RDS["Amazon RDS PostgreSQL<br/>(Checkout OLTP)"]
        WebApp["Web & Mobile Apps<br/>(Clickstream)"]
        SaaS["External APIs<br/>(Stripe / Ads)"]
    end

    subgraph Ingestion["Ingestion Layer"]
        DMS["AWS DMS (CDC)"]
        KDS["Kinesis Data Streams"]
        Firehose["Amazon Data Firehose<br/>(JSON -> Parquet)"]
        Lambda["AWS Lambda<br/>(Micro-ETL <= 15m)"]
    end

    subgraph Lakehouse["S3 Medallion Lake (SSE-KMS + Lifecycle)"]
        Raw["S3 Raw<br/>(Immutable)"]
        Curated["S3 Curated<br/>(Partitioned Parquet / Iceberg)"]
    end

    subgraph Processing["Serverless Compute (Private VPC + S3 Gateway Endpoint $0)"]
        Glue["AWS Glue / EMR Serverless<br/>(PySpark ETL)"]
        Catalog["Glue Data Catalog<br/>+ Lake Formation"]
    end

    subgraph Serving["Serving & Governance"]
        Athena["Amazon Athena<br/>(Workgroup Scan Caps)"]
        Redshift["Redshift Serverless<br/>(4+ RPUs, $0 Idle)"]
        Obs["CloudWatch + CloudTrail<br/>+ AWS Budgets ($5 Alert)"]
    end

    RDS --> DMS --> Raw
    WebApp --> KDS --> Firehose --> Raw
    SaaS --> Lambda --> Raw
    Raw --> Glue --> Curated
    Glue -.-> Catalog
    Curated --> Athena
    Curated --> Redshift
    Catalog <--> Athena & Redshift
    Obs -.-> Processing & Serving
\`\`\`

### LocalStack Hobby Practice: Testing Lambda + Kinesis + S3 Locally at $0
Both **AWS Lambda** and **Amazon Kinesis Data Streams** are supported on the LocalStack free Hobby Plan (pass your free \`LOCALSTACK_AUTH_TOKEN\` from \`app.localstack.cloud\`!). On macOS or Ubuntu Linux (with \`--memory=1536m\`):
\`\`\`bash
docker rm -f localstack 2>/dev/null || true
docker run -d --name localstack --memory=1536m \\
  -p 127.0.0.1:4566:4566 \\
  -e LOCALSTACK_AUTH_TOKEN="$LOCALSTACK_AUTH_TOKEN" \\
  -e SERVICES=s3,iam,sts,kinesis \\
  localstack/localstack:2026.11

# Create a 1-shard Kinesis stream and push a test order event at $0
aws --profile localstack --endpoint-url=http://localhost:4566 \\
  kinesis create-stream --stream-name shopflow-clicks --shard-count 1

aws --profile localstack --endpoint-url=http://localhost:4566 \\
  kinesis put-record --stream-name shopflow-clicks \\
  --partition-key cust-501 \\
  --data '{"event":"add_to_cart","sku":"LAPTOP-14"}'

# Tear down immediately when done
docker rm -f localstack
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p6-m2-l3-q1',
              prompt:
                'ShopFlow wants clickstream JSON events delivered to S3 as Parquet files partitioned by date within 2 minutes of arrival, with zero shard management and no custom real-time consumers. Which AWS service is the simplest fit?',
              options: [
                'Amazon EC2 running a self-managed Kafka cluster across 3 AZs.',
                'Amazon Data Firehose (formerly Kinesis Data Firehose) configured with Parquet format conversion and S3 dynamic partitioning.',
                'Amazon RDS PostgreSQL with a nightly `pg_dump`.',
                'AWS Glue Crawlers polling the web servers.',
              ],
              answer: 1,
              explanation:
                'Amazon Data Firehose is purpose-built for zero-admin near-real-time ingestion straight to S3/Iceberg/Redshift with built-in JSON-to-Parquet conversion and dynamic prefix partitioning.',
              tags: ['aws-kinesis', 'aws-firehose', 'aws-architecture'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            id: 'p6-ex-aws-iam-s3-pipeline-sim',
            kind: 'python',
            title: 'Simulate AWS IAM Access Evaluation & Kinesis Shard Sizing',
            difficulty: 'advanced',
            tags: ['iam-evaluation', 'aws-kinesis', 'aws-architecture'],
            xp: 180,
            prompt: `Build two core AWS data platform utilities in Python:

1. \`evaluate_iam_access(policies: list[dict], action: str, resource: str) -> str\`
   Implement AWS's exact policy evaluation algorithm across a list of IAM policy documents (each containing \`"Statement": [...]\`):
   - Match \`action\` case-insensitively using wildcard matching (\`fnmatch.fnmatch\`, e.g. \`"s3:*"\` matches \`"s3:GetObject"\`, \`"*"\` matches everything).
   - Match \`resource\` case-sensitively using \`fnmatch.fnmatch\` (e.g. \`"arn:aws:s3:::shopflow-raw/*"\` matches \`"arn:aws:s3:::shopflow-raw/orders/a.parquet"\`).
   - Remember: \`Action\` and \`Resource\` in a statement may be either a single string or a list of strings!
   - Return:
     - \`"EXPLICIT_DENY"\` if ANY matching statement has \`Effect == "Deny"\`.
     - Else \`"ALLOW"\` if AT LEAST ONE matching statement has \`Effect == "Allow"\`.
     - Else \`"IMPLICIT_DENY"\`.

2. \`calculate_kinesis_shards(events_per_sec: int, avg_payload_bytes: int, consumers: int = 1) -> dict\`
   Each provisioned Kinesis Data Streams shard supports:
   - Write throughput: **1,000 records/sec** AND **1,048,576 bytes/sec (1 MiB/sec)**.
   - Read throughput (shared fan-out): **2,097,152 bytes/sec (2 MiB/sec)** total across standard consumers.
   - Total read bytes/sec needed = \`events_per_sec * avg_payload_bytes * consumers\`.
   - Compute \`shards_for_records\`, \`shards_for_write_bytes\`, \`shards_for_read_bytes\` using ceiling division (\`math.ceil\`, minimum 1 shard), take the maximum as \`required_shards\`, and calculate \`monthly_shard_cost_usd = round(required_shards * 0.015 * 730, 2)\`.
   - Return \`{"required_shards": int, "bottleneck": str, "monthly_shard_cost_usd": float}\` where \`bottleneck\` is \`"records"\`, \`"write_bytes"\`, or \`"read_bytes"\` (the first dimension in that order that equals \`required_shards\`).`,
            starter: `import fnmatch
import math

def evaluate_iam_access(policies: list[dict], action: str, resource: str) -> str:
    """Return 'EXPLICIT_DENY', 'ALLOW', or 'IMPLICIT_DENY' per AWS IAM precedence."""
    # TODO: Implement Explicit Deny > Explicit Allow > Implicit Deny
    return "IMPLICIT_DENY"

def calculate_kinesis_shards(
    events_per_sec: int, avg_payload_bytes: int, consumers: int = 1
) -> dict:
    """Calculate required Kinesis Data Streams shards, bottleneck, and monthly cost."""
    # TODO: Compute shards for records, write bytes (1 MiB/s), and read bytes (2 MiB/s)
    return {}
`,
            hints: [
              'For evaluate_iam_access, normalize stmt["Action"] and stmt["Resource"] to lists, check any(fnmatch.fnmatch(action.lower(), a.lower()) for a in actions) and any(fnmatch.fnmatch(resource, r) for r in resources).',
              'Track matched_allow = False while scanning all statements across all policies. If any matching statement has Effect == "Deny", immediately return "EXPLICIT_DENY". After the loop, return "ALLOW" if matched_allow else "IMPLICIT_DENY".',
              'For calculate_kinesis_shards: write_bps = events_per_sec * avg_payload_bytes; read_bps = write_bps * consumers; use max(1, math.ceil(...)) for each of the three limits (1000, 1048576, 2097152).',
            ],
            solution: `import fnmatch
import math

def _to_list(val):
    return val if isinstance(val, list) else [val]

def evaluate_iam_access(policies: list[dict], action: str, resource: str) -> str:
    """Return 'EXPLICIT_DENY', 'ALLOW', or 'IMPLICIT_DENY' per AWS IAM precedence."""
    matched_allow = False
    act_lower = action.lower()

    for policy in policies:
        for stmt in policy.get("Statement", []):
            actions = _to_list(stmt.get("Action", []))
            resources = _to_list(stmt.get("Resource", []))

            action_match = any(fnmatch.fnmatch(act_lower, a.lower()) for a in actions)
            resource_match = any(fnmatch.fnmatch(resource, r) for r in resources)

            if action_match and resource_match:
                effect = stmt.get("Effect")
                if effect == "Deny":
                    return "EXPLICIT_DENY"
                if effect == "Allow":
                    matched_allow = True

    return "ALLOW" if matched_allow else "IMPLICIT_DENY"

def calculate_kinesis_shards(
    events_per_sec: int, avg_payload_bytes: int, consumers: int = 1
) -> dict:
    """Calculate required Kinesis Data Streams shards, bottleneck, and monthly cost."""
    write_bps = events_per_sec * avg_payload_bytes
    read_bps = write_bps * consumers

    shards_records = max(1, math.ceil(events_per_sec / 1000))
    shards_write = max(1, math.ceil(write_bps / 1_048_576))
    shards_read = max(1, math.ceil(read_bps / 2_097_152))

    required = max(shards_records, shards_write, shards_read)
    if shards_records == required:
        bottleneck = "records"
    elif shards_write == required:
        bottleneck = "write_bytes"
    else:
        bottleneck = "read_bytes"

    return {
        "required_shards": required,
        "bottleneck": bottleneck,
        "monthly_shard_cost_usd": round(required * 0.015 * 730, 2),
    }
`,
            solutionExplanation: `Two critical AWS mechanics appear here: first, IAM evaluates **all** attached policies simultaneously without short-circuiting on an Allow, because a Deny in a later policy (such as an AWS Organizations SCP or bucket policy) ALWAYS overrides an earlier Allow. Second, Kinesis Data Streams shard capacity has **three** independent ceilings (1,000 records/s, 1 MiB/s ingress, and 2 MiB/s shared egress) — adding 4 standard consumers to a single stream frequently makes **read fan-out** the hidden bottleneck (which is why Kinesis offers Enhanced Fan-Out!).`,
            tests: [
              {
                name: 'Explicit Deny in second policy overrides Allow in first policy',
                code: `policies = [
    {"Statement": [{"Effect": "Allow", "Action": "s3:*", "Resource": "arn:aws:s3:::shopflow-*/*"}]},
    {"Statement": [{"Effect": "Deny", "Action": ["s3:GetObject"], "Resource": "arn:aws:s3:::shopflow-pii/*"}]},
]
assert evaluate_iam_access(policies, "s3:GetObject", "arn:aws:s3:::shopflow-raw/orders.parquet") == "ALLOW"
assert evaluate_iam_access(policies, "s3:GetObject", "arn:aws:s3:::shopflow-pii/users.parquet") == "EXPLICIT_DENY"
assert evaluate_iam_access(policies, "glue:GetTable", "arn:aws:glue:us-east-1:123:table/db/t") == "IMPLICIT_DENY"`,
              },
              {
                name: 'Kinesis shard sizing identifies record-rate bottleneck',
                code: `res = calculate_kinesis_shards(events_per_sec=3500, avg_payload_bytes=200, consumers=1)
assert res["required_shards"] == 4, f"Expected 4 shards, got {res}"
assert res["bottleneck"] == "records", f"Expected records bottleneck, got {res}"
assert res["monthly_shard_cost_usd"] == 43.8`,
              },
              {
                name: 'Kinesis shard sizing identifies write-byte and read-fanout bottlenecks',
                code: `w = calculate_kinesis_shards(events_per_sec=200, avg_payload_bytes=20_000, consumers=1)
# write_bps = 4,000,000 -> ceil(4_000_000 / 1_048_576) = 4 shards
assert w["required_shards"] == 4 and w["bottleneck"] == "write_bytes", f"Got {w}"

r = calculate_kinesis_shards(events_per_sec=200, avg_payload_bytes=20_000, consumers=4)
# read_bps = 16,000,000 -> ceil(16_000_000 / 2_097_152) = 8 shards
assert r["required_shards"] == 8 and r["bottleneck"] == "read_bytes", f"Got {r}"
assert r["monthly_shard_cost_usd"] == 87.6`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Pointing analytical ETL queries directly at the production Amazon RDS primary database instead of a Read Replica or AWS DMS CDC stream.',
        'Using Kinesis Data Streams with manual shard provisioning when simple S3 ingestion via Amazon Data Firehose would remove all shard tuning.',
        'Running multi-gigabyte batch ETL inside AWS Lambda and hitting the 15-minute timeout or 10 GB RAM ceiling.',
        'Forgetting to set `maximumCapacity` on EMR Serverless applications, risking unexpected autoscaling spikes during a skewed Spark shuffle.',
      ],
      troubleshooting: [
        {
          problem: 'Kinesis Data Streams consumers throw `ProvisionedThroughputExceededException`.',
          fix: 'Either a hot partition key is saturating a single shard (>1 MB/s or >1,000 rec/s), or multiple consumers are competing for the 2 MB/s shared read limit. Distribute partition keys evenly, enable On-Demand mode, or attach Enhanced Fan-Out consumers.',
        },
        {
          problem: 'AWS DMS CDC replication task stops syncing updates from RDS PostgreSQL.',
          fix: 'Verify `rds.logical_replication = 1` is enabled in the RDS parameter group (requires reboot) and monitor `OldestReplicationSlotLag` so stalled slots do not fill RDS WAL disk space.',
        },
      ],
      references: [
        {
          title: 'Amazon EMR Serverless User Guide',
          url: 'https://docs.aws.amazon.com/emr/latest/EMR-Serverless-UserGuide/emr-serverless.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'AWS Lambda Quotas & Limits',
          url: 'https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Amazon Data Firehose Documentation',
          url: 'https://docs.aws.amazon.com/firehose/latest/dev/what-is-this-service.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'Amazon Kinesis Data Streams Pricing & Quotas',
          url: 'https://aws.amazon.com/kinesis/data-streams/pricing/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'AWS Certified Data Engineer — Associate (DEA-C01) Exam Guide',
          url: 'https://aws.amazon.com/certification/certified-data-engineer-associate/',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'AWS Step Functions Developer Guide',
          url: 'https://docs.aws.amazon.com/step-functions/latest/dg/welcome.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'AWS Lake Formation Developer Guide',
          url: 'https://docs.aws.amazon.com/lake-formation/latest/dg/what-is-lake-formation.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'AWS CloudTrail User Guide',
          url: 'https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-user-guide.html',
          publisher: 'Amazon Web Services',
        },
        {
          title: 'AWS Database Migration Service (DMS) User Guide',
          url: 'https://docs.aws.amazon.com/dms/latest/userguide/Welcome.html',
          publisher: 'Amazon Web Services',
        },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p6-m2-q1',
      prompt: 'Why does Amazon S3 separate storage from compute so effectively for data lakes?',
      options: [
        'S3 runs PostgreSQL natively inside every bucket.',
        'Multiple engines (Athena, Glue, EMR Serverless, Redshift Spectrum) can read the same immutable Parquet/Iceberg files concurrently without coupling disk capacity to VM count.',
        'S3 allows in-place single-row SQL updates with ACID locks.',
        'S3 automatically eliminates cross-region egress charges worldwide.',
      ],
      answer: 1,
      explanation: 'S3 decouples durable, cheap object storage from stateless compute engines so teams scale storage and compute independently.',
      tags: ['aws-s3'],
    },
    {
      kind: 'mcq',
      id: 'p6-m2-q2',
      prompt: 'Which S3 storage class automatically monitors object access patterns and shifts objects between Frequent, Infrequent, and Archive tiers with no retrieval fees?',
      options: ['S3 Standard', 'S3 Intelligent-Tiering', 'S3 One Zone-IA', 'S3 Glacier Deep Archive'],
      answer: 1,
      explanation: 'S3 Intelligent-Tiering automatically optimizes storage costs for data with unpredictable access patterns without retrieval charges (for a small per-object monitoring fee on objects >= 128 KB).',
      tags: ['aws-s3', 's3-lifecycle'],
    },
    {
      kind: 'fill',
      id: 'p6-m2-q3',
      prompt: 'To cut KMS API request fees by up to 99% on an SSE-KMS encrypted S3 data lake, you should enable S3 ___ Keys.',
      answers: [['bucket', 'bucket keys']],
      explanation: 'S3 Bucket Keys derive short-lived bucket-level data keys inside S3, drastically reducing per-object calls to AWS KMS while preserving KMS access control and auditing.',
      tags: ['aws-s3', 'cloud-security'],
    },
    {
      kind: 'mcq',
      id: 'p6-m2-q4',
      prompt: 'What is the main operational risk of relying on scheduled AWS Glue Crawlers in production over curated analytical tables?',
      options: [
        'Crawlers delete the source Parquet files after reading them.',
        'Unexpected malformed input files can cause silent schema drift or split tables, breaking downstream Athena/BI queries.',
        'Crawlers cannot read Parquet format.',
        'Crawlers cost $500 per run.',
      ],
      answer: 1,
      explanation: 'Crawlers are handy for initial discovery, but production tables should enforce explicit schemas via DDL, Iceberg catalogs, or IaC so bad upstream data is quarantined rather than silently mutating table definitions.',
      tags: ['aws-glue'],
    },
    {
      kind: 'mcq',
      id: 'p6-m2-q5',
      prompt: 'In Amazon Athena, which feature avoids slow Glue Data Catalog metadata lookups and eliminates running `MSCK REPAIR TABLE` for high-partition time-series tables?',
      options: ['S3 Transfer Acceleration', 'Partition Projection', 'IAM Trust Policies', 'RDS Read Replicas'],
      answer: 1,
      explanation: 'Athena Partition Projection computes partition paths in memory from table-property rules (e.g., date range + S3 template) instead of querying thousands of partition records from the Glue Catalog.',
      tags: ['aws-athena'],
    },
    {
      kind: 'truefalse',
      id: 'p6-m2-q6',
      prompt: 'Amazon Athena Workgroups can enforce hard per-query byte-scanned cutoffs so runaway queries are automatically cancelled before incurring huge charges.',
      answer: true,
      explanation: 'True. Configuring a per-query data usage control limit on an Athena Workgroup kills any query that exceeds the configured byte threshold.',
      tags: ['aws-athena', 'cloud-cost-control'],
    },
    {
      kind: 'mcq',
      id: 'p6-m2-q7',
      prompt: 'What is the current minimum base compute capacity for Amazon Redshift Serverless?',
      options: ['1 RPU (16 GB RAM)', '4 RPUs (64 GB RAM)', '32 RPUs (512 GB RAM)', '128 RPUs (2 TB RAM)'],
      answer: 1,
      explanation: 'AWS lowered Redshift Serverless minimum base capacity from 8 RPUs to 4 RPUs (64 GB memory, ~$1.50/active hour, scaling in increments of 8 RPUs at 8 and above).',
      tags: ['aws-redshift'],
    },
    {
      kind: 'mcq',
      id: 'p6-m2-q8',
      prompt: 'What is the fastest, recommended way to bulk-load 50 GB of Parquet files from Amazon S3 into an Amazon Redshift table?',
      options: [
        'Execute 50 million single-row SQL `INSERT` statements from Python.',
        'Use Redshift’s parallel `COPY` command pointing to the S3 prefix with an attached IAM role.',
        'Attach an AWS Glue Crawler directly to Redshift.',
        'Stream every row through AWS Lambda.',
      ],
      answer: 1,
      explanation: 'Redshift `COPY` reads multiple S3 files in parallel across all compute slices directly into columnar storage at gigabytes per second.',
      tags: ['aws-redshift'],
    },
    {
      kind: 'mcq',
      id: 'p6-m2-q9',
      prompt: 'Which two limits define when a data task has outgrown AWS Lambda and should move to AWS Glue or EMR Serverless?',
      options: [
        '1-minute timeout and 512 MB RAM.',
        '15-minute execution timeout and 10 GB RAM.',
        '60-minute execution timeout and 64 GB RAM.',
        '24-hour execution timeout and 128 GB RAM.',
      ],
      answer: 1,
      explanation: 'AWS Lambda has hard upper limits of 15 minutes per invocation and 10 GB of memory.',
      tags: ['aws-lambda'],
    },
    {
      kind: 'mcq',
      id: 'p6-m2-q10',
      prompt: 'How does Amazon Kinesis Data Streams differ fundamentally from Amazon Data Firehose (formerly Kinesis Data Firehose)?',
      options: [
        'Data Firehose retains events for 365 days for replay, whereas Kinesis Data Streams has zero retention.',
        'Kinesis Data Streams is a replayable, shard-based real-time stream for custom consumers; Data Firehose is a zero-admin delivery service that buffers, transforms (e.g., to Parquet), and flushes straight to destinations like S3/Iceberg/Redshift.',
        'Kinesis Data Streams only works with SQL databases.',
        'There is no difference; they are identical aliases.',
      ],
      answer: 1,
      explanation: 'Kinesis Data Streams provides ordered, replayable streaming shards for low-latency custom consumers; Amazon Data Firehose provides fully managed, zero-replay buffered delivery with optional Parquet conversion.',
      tags: ['aws-kinesis', 'aws-firehose'],
    },
    {
      kind: 'truefalse',
      id: 'p6-m2-q11',
      prompt: 'In an AWS IAM Role, the Trust Policy specifies WHICH services or principals are allowed to assume the role, while the Permission Policy specifies WHAT actions the role can perform.',
      answer: true,
      explanation: 'True. Both policies are required: the Trust Policy authorizes `sts:AssumeRole` by e.g. `glue.amazonaws.com`, and attached Permission Policies authorize API calls like `s3:GetObject`.',
      tags: ['iam-roles'],
    },
    {
      kind: 'fill',
      id: 'p6-m2-q12',
      prompt: 'To capture real-time row changes (CDC) from an upstream Amazon RDS PostgreSQL database into Amazon S3 without impacting OLTP queries, AWS provides AWS ___ (Database Migration Service).',
      answers: [['dms', 'database migration service']],
      explanation: 'AWS DMS reads PostgreSQL logical replication slots (WAL) to stream ongoing CDC inserts, updates, and deletes to S3, Kinesis, or Redshift with minimal load on the OLTP primary.',
      tags: ['aws-rds', 'aws-architecture'],
    },
  ],
  assignment: {
    title: 'ShopFlow AWS Lakehouse Architecture Readiness Gate',
    md: `Before deploying a new AWS data pipeline to production, ShopFlow's platform team runs an automated architecture-review gate in CI. Write a Python validator that audits a serialized AWS pipeline blueprint JSON against security, governance, and cost-control standards (DEA-C01 best practices).`,
    exercise: {
      id: 'p6-ex-m2-aws-blueprint-audit',
      kind: 'python',
      title: 'Validate an AWS Data Pipeline Architecture Blueprint',
      difficulty: 'intermediate',
      tags: ['aws-architecture', 'cloud-security', 'cloud-cost-control'],
      xp: 170,
      prompt: `Implement \`review_aws_blueprint(config: dict) -> dict\` to audit a ShopFlow AWS pipeline specification (see sample \`blueprints/draft_pipeline.json\` in the virtual filesystem).

Check **six** production-readiness rules and collect failed rule codes in \`"failed_checks"\` (preserving the exact order below):
1. \`"PUBLIC_S3_ACCESS"\`: fails if \`config["s3"]["block_public_access"]\` is not \`True\`.
2. \`"MISSING_KMS_FOR_PII"\`: fails if \`config["contains_pii"]\` is \`True\` AND \`config["s3"]["encryption"] != "SSE-KMS"\`.
3. \`"MISSING_MULTIPART_CLEANUP"\`: fails if \`config["s3"]["abort_multipart_days"]\` is \`None\` or \`> 14\`.
4. \`"NO_S3_VPC_ENDPOINT"\`: fails if \`config["vpc"]["private_subnets"]\` is \`True\` AND \`config["vpc"]["s3_gateway_endpoint"]\` is not \`True\`.
5. \`"UNBOUNDED_ATHENA_COST"\`: fails if \`config["athena"]["workgroup_scan_limit_gb"]\` is \`None\` or \`<= 0\` or \`> 100\`.
6. \`"LAMBDA_OVERLOAD"\`: fails if \`config["compute"]["engine"] == "lambda"\` AND (\`config["compute"]["expected_runtime_min"] > 12\` or \`config["compute"]["expected_memory_gb"] > 8\`).

Return \`{"approved": len(failed_checks) == 0, "failed_checks": failed_checks, "score_pct": round(100 * (6 - len(failed_checks)) / 6, 1)}\`.`,
      files: {
        'blueprints/draft_pipeline.json': `{
  "name": "shopflow-orders-etl",
  "contains_pii": true,
  "s3": {
    "block_public_access": true,
    "encryption": "SSE-S3",
    "abort_multipart_days": null
  },
  "vpc": {
    "private_subnets": true,
    "s3_gateway_endpoint": false
  },
  "athena": {
    "workgroup_scan_limit_gb": 250
  },
  "compute": {
    "engine": "lambda",
    "expected_runtime_min": 20,
    "expected_memory_gb": 12
  }
}`,
      },
      starter: `import json

def review_aws_blueprint(config: dict) -> dict:
    """Audit an AWS data pipeline blueprint against 6 security, cost, and sizing gates."""
    failed_checks = []
    # TODO: Evaluate all 6 rules in order and return approved, failed_checks, score_pct
    return {
        "approved": False,
        "failed_checks": failed_checks,
        "score_pct": 0.0,
    }
`,
      hints: [
        'Check each of the 6 rules sequentially in the exact order listed so failed_checks matches the expected ordering.',
        'For abort_multipart_days and workgroup_scan_limit_gb, guard against None BEFORE doing numeric comparisons (`days is None or days > 14`).',
        'Compute score_pct = round(100 * (6 - len(failed_checks)) / 6, 1) and approved = (len(failed_checks) == 0).',
      ],
      solution: `import json

def review_aws_blueprint(config: dict) -> dict:
    """Audit an AWS data pipeline blueprint against 6 security, cost, and sizing gates."""
    failed_checks = []
    s3 = config["s3"]
    vpc = config["vpc"]
    athena = config["athena"]
    compute = config["compute"]

    if s3.get("block_public_access") is not True:
        failed_checks.append("PUBLIC_S3_ACCESS")

    if config.get("contains_pii") is True and s3.get("encryption") != "SSE-KMS":
        failed_checks.append("MISSING_KMS_FOR_PII")

    abort_days = s3.get("abort_multipart_days")
    if abort_days is None or abort_days > 14:
        failed_checks.append("MISSING_MULTIPART_CLEANUP")

    if vpc.get("private_subnets") is True and vpc.get("s3_gateway_endpoint") is not True:
        failed_checks.append("NO_S3_VPC_ENDPOINT")

    scan_limit = athena.get("workgroup_scan_limit_gb")
    if scan_limit is None or scan_limit <= 0 or scan_limit > 100:
        failed_checks.append("UNBOUNDED_ATHENA_COST")

    if compute.get("engine") == "lambda" and (
        compute.get("expected_runtime_min", 0) > 12
        or compute.get("expected_memory_gb", 0) > 8
    ):
        failed_checks.append("LAMBDA_OVERLOAD")

    return {
        "approved": len(failed_checks) == 0,
        "failed_checks": failed_checks,
        "score_pct": round(100 * (6 - len(failed_checks)) / 6, 1),
    }
`,
      solutionExplanation: `Encoding platform engineering standards as automated policy-as-code gates (similar to Open Policy Agent / Checkov in Terraform CI pipelines) stops costly and insecure architectures — like missing S3 VPC endpoints, unbounded Athena scans, or overloaded Lambda jobs — *before* a single cloud resource is provisioned.`,
      tests: [
        {
          name: 'Draft blueprint fails 5 of 6 checks',
          code: `import json
with open("blueprints/draft_pipeline.json") as f:
    draft = json.load(f)
res = review_aws_blueprint(draft)
assert res["approved"] is False
assert res["failed_checks"] == [
    "MISSING_KMS_FOR_PII",
    "MISSING_MULTIPART_CLEANUP",
    "NO_S3_VPC_ENDPOINT",
    "UNBOUNDED_ATHENA_COST",
    "LAMBDA_OVERLOAD",
], f"Got {res['failed_checks']}"
assert res["score_pct"] == 16.7, f"Expected 16.7, got {res['score_pct']}"`,
        },
        {
          name: 'Production-hardened Glue blueprint passes 100%',
          code: `prod = {
    "name": "shopflow-orders-prod",
    "contains_pii": True,
    "s3": {"block_public_access": True, "encryption": "SSE-KMS", "abort_multipart_days": 7},
    "vpc": {"private_subnets": True, "s3_gateway_endpoint": True},
    "athena": {"workgroup_scan_limit_gb": 50},
    "compute": {"engine": "glue", "expected_runtime_min": 25, "expected_memory_gb": 32},
}
res = review_aws_blueprint(prod)
assert res == {"approved": True, "failed_checks": [], "score_pct": 100.0}, f"Got {res}"`,
        },
        {
          name: 'Non-PII lightweight Lambda blueprint with SSE-S3 passes',
          code: `lite = {
    "name": "shopflow-fx-rates",
    "contains_pii": False,
    "s3": {"block_public_access": True, "encryption": "SSE-S3", "abort_multipart_days": 7},
    "vpc": {"private_subnets": False, "s3_gateway_endpoint": False},
    "athena": {"workgroup_scan_limit_gb": 10},
    "compute": {"engine": "lambda", "expected_runtime_min": 3, "expected_memory_gb": 2},
}
res = review_aws_blueprint(lite)
assert res == {"approved": True, "failed_checks": [], "score_pct": 100.0}, f"Got {res}"`,
        },
      ],
    },
  },
};
