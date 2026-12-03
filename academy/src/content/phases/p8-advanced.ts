import type { Phase } from '../types';
import { m1RealtimeAtScale } from './p8/m1-realtime-at-scale';
import { m2LakehouseArchitecture } from './p8/m2-lakehouse-architecture';
import { m3GovernanceSecurityMetadata } from './p8/m3-governance-security-metadata';
import { m4ProductionDesign } from './p8/m4-production-design';

const phase: Phase = {
  id: 'p8-advanced',
  number: 8,
  title: 'Advanced Data Engineering',
  tagline: 'Real-time streaming at scale, open lakehouses, governance as code & production architecture.',
  description: `Move from building working pipelines to designing **enterprise-scale, governed, cost-efficient data platforms**.

Across four deep modules — anchored by the running case study of **Northstar Commerce** — you will master:
1. **Real-Time Processing at Scale:** Apache Kafka 4.x (KRaft, partition skew control, KIP-848 rebalancing, transactions/EOS, Tiered Storage), Kafka Connect + Debezium CDC, Schema Registry compatibility modes, stream-table duality, and Apache Spark 4 (AQE internals, skew salting, unified executor memory, RocksDB state stores, and \`transformWithState\`).
2. **Lakehouse Architecture & Open Table Formats:** Why raw object-storage lakes break ACID, Apache Iceberg’s 5-layer metadata tree (v2 & v3 Binary Deletion Vectors and Row Lineage, hidden partitioning, partition evolution, compaction), Delta Lake (\`_delta_log\`, Liquid Clustering, UniForm), Apache Hudi, and REST Catalogs (Apache Polaris, Unity Catalog, AWS Glue, Nessie) with zero-cost local DuckDB/PyIceberg/RustFS practice.
3. **Governance, Security & Metadata Engineering:** Governance as code, active metadata catalogs, column-level OpenLineage/Marquez lineage, RBAC/ABAC, live PostgreSQL Row-Level Security (RLS) in the in-browser engine and dynamic PII masking, TLS 1.3 & KMS envelope encryption, and GDPR Article 17 lakehouse erasure (physical rewrite + snapshot expiration vs. crypto-shredding).
4. **Production Design: Scalability, Reliability & Cost:** Capacity math, Lambda vs. Kappa vs. Lakehouse Convergence, data SLIs/SLOs/error budgets, idempotent backfills, RPO/RTO disaster recovery, multi-tenant platforms, cloud FinOps optimization, and an 8-gate Production Pipeline Design Review Checklist.`,
  objectives: [
    'Design and troubleshoot high-throughput Kafka 4.x, Debezium CDC, and Spark 4 Structured Streaming systems with bounded state and end-to-end delivery guarantees.',
    'Inspect, optimize, and govern Apache Iceberg (v2/v3) and Delta Lake (+ UniForm) lakehouses across multiple engines through open REST catalogs.',
    'Enforce least-privilege data security with OpenLineage, RBAC/ABAC, PostgreSQL Row-Level Security, dynamic PII masking, KMS envelope encryption, and auditable GDPR erasure.',
    'Architect scalable, idempotent, disaster-recoverable, multi-tenant data platforms governed by quantitative SLO error budgets and FinOps cost controls.',
  ],
  prerequisites: [
    'p5-big-data',
    'p6-cloud',
    'p7-modern-stack',
    'Solid SQL (CTEs, window functions, DDL/DML), Python 3.12, and foundational familiarity with Spark, Kafka, and cloud object storage.',
  ],
  estimatedHours: 40,
  modules: [
    m1RealtimeAtScale,
    m2LakehouseArchitecture,
    m3GovernanceSecurityMetadata,
    m4ProductionDesign,
  ],
  requiredProjects: ['lakehouse'],
  exam: {
    minutes: 75,
    passPercent: 70,
    questions: [
      {
        kind: 'mcq',
        id: 'p8-exam-q1',
        prompt:
          'In Apache Kafka 4.0, which two architectural changes are true simultaneously?',
        options: [
          'ZooKeeper is required for controller election, and eager rebalancing is the only protocol.',
          'ZooKeeper has been completely removed in favor of KRaft, and KIP-848 (`group.protocol=consumer`) is GA for broker-driven incremental consumer rebalancing.',
          'Partitions can now be decreased online, and `isolation.level=read_committed` is disabled.',
          'Kafka Connect was removed and replaced with cron jobs.',
        ],
        answer: 1,
        explanation:
          'Apache Kafka 4.0 operates purely on KRaft (ZooKeeper fully removed) and ships KIP-848 as GA, moving incremental consumer rebalance coordination to the broker Group Coordinator.',
        tags: ['kafka-kraft', 'kip-848'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q2',
        prompt:
          'A Kafka producer writes transactional messages across two output topics (`orders_enriched` and `billing_events`), then crashes before calling `commit_transaction()`. What will a downstream consumer configured with `isolation.level=read_committed` see?',
        options: [
          'Only the messages written to `orders_enriched`.',
          'Neither topic’s uncommitted/aborted messages; the broker withholds them once the transaction aborts.',
          'Duplicate copies of every message.',
          'An automatic `DROP TOPIC` error.',
        ],
        answer: 1,
        explanation:
          'With `isolation.level=read_committed`, consumers only expose messages belonging to committed transactions; uncommitted or aborted transactional records are filtered out by the broker.',
        tags: ['kafka-transactions', 'eos'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q3',
        prompt:
          'Why is log-based CDC (Debezium reading PostgreSQL WAL via `pgoutput`) strictly superior to `SELECT ... WHERE updated_at > :watermark` polling for capturing order mutations?',
        options: [
          'Debezium requires zero disk space for WAL.',
          'Log-based CDC captures hard `DELETE`s and every intermediate state transition with minimal OLTP read-lock overhead and exact LSN ordering.',
          'Query polling cannot read timestamp columns.',
          'Debezium automatically compresses PostgreSQL tables into Iceberg v3.',
        ],
        answer: 1,
        explanation:
          'Query polling misses hard deletes, skips intermediate updates between polls, contends with OLTP reads, and risks clock-skew gaps. Log-based CDC streams every committed WAL change in LSN order.',
        tags: ['debezium-cdc'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q4',
        prompt:
          'A team runs a 180-day Tiered Storage Kafka topic and enforces `BACKWARD_TRANSITIVE` compatibility in Schema Registry. Which schema change is ALLOWED?',
        options: [
          'Renaming `unit_price` to `price_usd`.',
          'Adding a new required field `warehouse_code` with no default value.',
          'Adding a new optional field `promo_tag` (`["null", "string"]`) with `"default": null`.',
          'Changing `order_id` from `long` to `string`.',
        ],
        answer: 2,
        explanation:
          'Under `BACKWARD_TRANSITIVE`, new readers must be able to deserialize every prior version ever written to the topic. Adding an optional field with a default value satisfies backward compatibility against all prior versions.',
        tags: ['schema-evolution'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q5',
        prompt:
          'During a Spark 4 Sort-Merge Join, AQE observes actual post-filter shuffle map sizes of 8 MB on the right table (below the 10 MB broadcast threshold) and 400 GB on the left table. What optimization does AQE apply?',
        options: [
          'It switches to a Cartesian Cross Join.',
          'It dynamically converts the Sort-Merge Join into a Broadcast Hash Join at runtime, avoiding a shuffle/sort on the 400 GB table.',
          'It disables RocksDB state storage.',
          'It spills the 8 MB table to S3 Glacier.',
        ],
        answer: 1,
        explanation:
          'One of AQE’s three flagship optimizations is dynamically downgrading a planned Sort-Merge Join into a Broadcast Hash Join when runtime shuffle statistics reveal one side shrank below `autoBroadcastJoinThreshold`.',
        tags: ['spark-aqe'],
      },
      {
        kind: 'truefalse',
        id: 'p8-exam-q6',
        prompt:
          'In Spark 4 Structured Streaming, switching from the default JVM heap-backed state store to `RocksDBStateStoreProvider` moves state storage off-heap into native C++/local SSD memory, avoiding JVM garbage-collection pauses and enabling `transformWithState`.',
        answer: true,
        explanation:
          'True. RocksDB stores state off-heap on local disk + block cache backed by checkpoint storage, scaling to hundreds of millions of keys without JVM GC stalls and powering Spark 4’s `transformWithState`.',
        tags: ['rocksdb-state', 'structured-streaming'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q7',
        prompt:
          'In Apache Iceberg, how do query engines prune non-matching Parquet data files WITHOUT invoking S3 `LIST` or reading Parquet footers?',
        options: [
          'By parsing date strings out of Hive folder names.',
          'By reading partition summaries in the Snapshot Manifest List and per-column lower/upper bounds stored in Avro Manifest Files.',
          'By loading the entire table into the driver’s JVM heap first.',
          'By querying PostgreSQL `pg_stats`.',
        ],
        answer: 1,
        explanation:
          'Iceberg’s metadata hierarchy embeds partition range bounds in Manifest Lists and per-file column min/max bounds and null counts in Manifest Files, enabling zero-`LIST` file pruning.',
        tags: ['iceberg-architecture', 'manifest-pruning'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q8',
        prompt:
          'Which statement accurately describes Apache Iceberg Format Version 3 (v3) compared to v2?',
        options: [
          'v3 removes time travel and hidden partitioning.',
          'v3 replaces proliferating v2 positional delete files with file-local Binary Deletion Vectors (Roaring Bitmaps in Puffin files) and adds native Row Lineage tracking, `variant`, and `timestamp_ns` types.',
          'v3 requires Apache ZooKeeper for commits.',
          'v3 can only be read by Databricks.',
        ],
        answer: 1,
        explanation:
          'Iceberg v3’s marquee upgrades are Binary Deletion Vectors (O(1) bitmap lookups, at most one DV per data file), Row Lineage (`_row_id` and last-updated sequence number), extended types (`variant`, `timestamp_ns`, geospatial), and column defaults.',
        tags: ['iceberg-v3'],
      },
      {
        kind: 'fill',
        id: 'p8-exam-q9',
        prompt:
          'Delta Lake ___ enables a Delta table to expose its single copy of Parquet files to Apache Iceberg readers by asynchronously generating compatible Iceberg metadata alongside `_delta_log`.',
        answers: [['UniForm', 'uniform', 'Universal Format']],
        explanation:
          'Delta Lake Universal Format (UniForm) generates read-only Iceberg (and Hudi) metadata asynchronously alongside `_delta_log`, avoiding Parquet duplication across engines.',
        tags: ['delta-uniform'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q10',
        prompt:
          'Why is running `VACUUM delta_table RETAIN 0 HOURS` while BI dashboards and streaming jobs are querying the table dangerous?',
        options: [
          'It immediately physically deletes recently tombstoned Parquet files that active readers may still be scanning, breaking running queries and wiping out time-travel recovery.',
          'It upgrades the table to Iceberg v3 automatically.',
          'It turns off S3 encryption.',
          'It doubles the file count inside `_delta_log/`.',
        ],
        answer: 0,
        explanation:
          'Active readers operating on an earlier snapshot rely on tombstoned Parquet files staying intact during the retention window (default 168 hours). Zero retention deletes files out from under active scans.',
        tags: ['delta-lake', 'vacuum'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q11',
        prompt:
          'How does Apache Polaris (an Iceberg REST Catalog) prevent Trino or DuckDB clusters from requiring broad static AWS S3 access keys?',
        options: [
          'It proxies every gigabyte of Parquet data through Polaris’s single REST container.',
          'It verifies RBAC privileges (specifically `TABLE_READ_DATA` / `TABLE_WRITE_DATA`) and uses Credential Vending to return short-lived, prefix-scoped temporary STS tokens alongside table metadata.',
          'It makes all S3 buckets public-read.',
          'It stores Parquet bytes inside SQLite.',
        ],
        answer: 1,
        explanation:
          'Polaris authorizes the caller and vends downscoped, short-lived cloud credentials (e.g. AWS STS tokens) limited to the authorized table’s prefix, combining centralized security with direct high-speed S3 reads.',
        tags: ['apache-polaris', 'credential-vending'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q12',
        prompt:
          'Which OpenLineage capability allows a data engineer to know — BEFORE dropping a column in a Bronze table — every Silver/Gold table and BI dashboard column derived from it?',
        options: [
          'S3 Object Lock',
          'Downstream traversal of the `columnLineage` dataset facet stored in Marquez / a metadata catalog',
          'Kafka Sticky Partitioning',
          'PostgreSQL `VACUUM ANALYZE`',
        ],
        answer: 1,
        explanation:
          'OpenLineage’s `columnLineage` facet records exact column-to-column input/output mappings across Spark, dbt, and Airflow runs, enabling automated downstream blast-radius analysis.',
        tags: ['openlineage', 'data-lineage'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q13',
        prompt:
          'In PostgreSQL, you enable RLS on `orders` and create an `AS PERMISSIVE` policy for `region = \'EMEA\'` plus an `AS RESTRICTIVE` policy for `is_deleted = false`. Why is `AS RESTRICTIVE` essential here?',
        options: [
          'Because permissive policies are combined with `OR` — adding a second permissive policy for `is_deleted = false` would accidentally expose non-deleted rows from ALL regions, whereas `AS RESTRICTIVE` enforces `AND`.',
          'Because PostgreSQL ignores permissive policies on tables with more than 100 rows.',
          'Because `AS RESTRICTIVE` automatically masks email columns.',
          'Because `AS RESTRICTIVE` overrides `SUPERUSER` roles.',
        ],
        answer: 0,
        explanation:
          'Multiple `PERMISSIVE` policies are OR-ed together! Using `AS RESTRICTIVE` forces PostgreSQL to AND that guardrail against every permissive policy.',
        tags: ['postgres-rls'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q15',
        prompt:
          'Which complete sequence guarantees physical GDPR Article 17 erasure of a customer’s PII from a Merge-on-Read Apache Iceberg table (assuming crypto-shredding is not used)?',
        options: [
          'Run `DELETE FROM table WHERE customer_id = X` and stop.',
          'Run `DELETE` (or PII null-out `UPDATE`) → compact affected data files (`rewrite_data_files`) to materialize Deletion Vectors/delete files → `expire_snapshots` past the compaction timestamp → `remove_orphan_files`.',
          'Create a masking view over the table without modifying Parquet files.',
          'Change the table’s S3 storage class to Glacier.',
        ],
        answer: 1,
        explanation:
          'Logical deletes in MoR only mask rows via delete files/DVs, and historical snapshots still reference old Parquet files. Physical erasure requires rewriting the affected Parquet files, expiring old snapshots, and cleaning orphan files.',
        tags: ['gdpr-erasure', 'iceberg-maintenance'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q16',
        prompt:
          'Why does AWS KMS use Envelope Encryption (DEK + KEK) paired with S3 Bucket Keys for multi-terabyte data lakes?',
        options: [
          'Because S3 does not support AES-256.',
          'DEKs encrypt multi-hundred-MB Parquet files locally at wire speed while HSM-bound KEKs wrap only tiny keys; S3 Bucket Keys further derive short-lived bucket keys to cut KMS API request bills by up to 99%.',
          'Because Envelope Encryption disables key rotation.',
          'Because Bucket Keys store unencrypted keys in public DNS.',
        ],
        answer: 1,
        explanation:
          'HSMs cannot encrypt gigabytes directly; envelope encryption wraps fast per-object DEKs with KMS KEKs, and S3 Bucket Keys drastically cut per-object `kms:Decrypt`/`GenerateDataKey` API charges.',
        tags: ['kms-encryption', 'finops'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q17',
        prompt:
          'A production pipeline requires a **99.9% monthly freshness SLO** across 1,000 scheduled runs. So far this month, 2 runs missed the freshness target. What is the pipeline’s error budget status?',
        options: [
          '50% consumed (healthy).',
          '200% consumed (exhausted — allowed misses = 1, actual = 2; freeze risky changes and prioritize reliability fixes).',
          '0% consumed.',
          'Error budgets cannot be calculated for fewer than 10,000 runs.',
        ],
        answer: 1,
        explanation:
          'At 99.9% SLO across 1,000 runs, the error budget allows only `0.1% × 1000 = 1` bad run. Two misses represent 200% budget consumption (exhausted).',
        tags: ['slo-error-budget'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q19',
        prompt:
          'Why does moving 1,000,000 tiny 25 KB Parquet files directly from S3 Standard to S3 Standard-IA *without compacting them first* actually INCREASE your AWS bill?',
        options: [
          'S3 Standard-IA has a higher per-GB price than S3 Standard.',
          'S3 Standard-IA enforces a 128 KB minimum billable object size (plus transition request charges), billing every 25 KB object as if it were 128 KB.',
          'S3 Standard-IA uncompresses Parquet into CSV.',
          'S3 Standard-IA deletes metadata files.',
        ],
        answer: 1,
        explanation:
          'Every object smaller than 128 KB stored in S3 Standard-IA is billed for a full 128 KB, inflating storage bills >2.5x–3x. Always compact small Parquet files into 128–512 MB files before lifecycle tiering.',
        tags: ['finops', 'storage-tiering', 'small-files'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q20',
        prompt:
          'Which combination best fixes runaway cloud data costs for a Spark + Iceberg platform running in private AWS subnets and queried via Athena?',
        options: [
          'Use `SELECT *`, disable auto-suspend, and route S3 through NAT Gateways.',
          'Attach free S3 VPC Gateway Endpoints, compact small files to 128–512 MB with `zstd`, enforce partition/column pruning, expire stale snapshots, and run Spark executors on Spot with On-Demand drivers.',
          'Switch all Iceberg tables to uncompressed JSON in S3 Standard.',
          'Move every query onto an oversized 64-node Spark cluster.',
        ],
        answer: 1,
        explanation:
          'This combination directly attacks every major FinOps lever: eliminating NAT Gateway fees ($0.045/GB), slashing pay-per-TB scan volume, cutting dead snapshot storage, and harvesting 60–80% Spot compute discounts safely.',
        tags: ['finops', 'compute-rightsizing', 'cloud-networking'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q21',
        prompt:
          'Parcelo, a logistics partner on another cloud, needs live order status. Which design best limits both cost and privacy risk?',
        options: [
          'Nightly full export of the `orders` table to a partner bucket',
          'A zero-copy share of a purpose-built view with only the needed columns and rows, an owner, a review date and short-lived credentials',
          'Give the partner read access to the production bucket and the raw `customers` table',
          'E-mail a CSV every morning',
        ],
        answer: 1,
        explanation:
          'Sharing a governed view removes the duplicate copy and the staleness, keeps PII out of an external contract, and gives you an access log and a revocation path. Full exports pay egress and lose your RLS and masking; raw-table access is the classic over-sharing incident.',
        tags: ['data-sharing', 'governance'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q22',
        prompt:
          'In which situation is a physical copy (not a live share) the correct way to hand data to another party?',
        options: [
          'A partner wants always-current inventory',
          'A regulator needs the report exactly as filed on 31 March, or the consumer cannot reach your cloud at all',
          'Two analytics teams in the same company want the same table',
          'Anyone who asks for read access',
        ],
        answer: 1,
        explanation:
          'A frozen snapshot for audit, or an air-gapped consumer, is the legitimate case for a copy. Live, governed views are better when the consumer needs current data and you want your policies to keep applying.',
        tags: ['data-sharing'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q23',
        prompt:
          'A fraud model scores 0.96 AUC in training and 0.7 in production. The training set joined each label to the latest feature row per customer. What is the correct repair?',
        options: [
          'Add more layers to the model',
          'Rebuild the dataset with a point-in-time (as-of) join: for each label, the latest feature value at or before the label time (minus the availability delay), and split train/validation by time',
          'Increase the Parquet row-group size',
          'Retrain nightly with the same join',
        ],
        answer: 1,
        explanation:
          'The latest feature row contains behaviour from after the label time, which is leakage. A point-in-time join, an availability delay and a time-based split reproduce what production will really know.',
        tags: ['ml-data', 'data-leakage'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q24',
        prompt:
          'Your RAG ingestion job re-embeds the full corpus every night, costs rise every month, and a customer\'s erasure request is not reflected in answers. Which change fixes both problems?',
        options: [
          'Use a larger embedding model',
          'Hash each chunk, embed only new or changed chunks, and delete index entries whose chunk or source document no longer exists',
          'Lower the number of retrieved passages',
          'Increase the chunk overlap to 50%',
        ],
        answer: 1,
        explanation:
          'A content-hash diff cuts embedding cost to the changed fraction and produces an explicit delete list, which is also the erasure mechanism. Model size, retrieval depth and overlap change neither.',
        tags: ['rag', 'data-lifecycle'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q25',
        prompt:
          'A two-person team must deliver orders from PostgreSQL to the lakehouse within 5 minutes. Which design decision is best supported by the requirements?',
        options: [
          'Flink with exactly-once sinks, because it has the lowest latency',
          'Debezium CDC to Kafka, then Spark Structured Streaming with a 1-minute trigger into Iceberg and an idempotent MERGE; record an ADR with a revisit trigger for sub-10-second needs',
          'Poll the `updated_at` column every minute from a cron job',
          'A new database per analyst',
        ],
        answer: 1,
        explanation:
          'A 5-minute freshness target is met by micro-batch with a wide margin and uses the skills the team already has. Polling misses hard deletes; Flink adds an on-call burden the requirement does not justify. The ADR records the condition that would change the choice.',
        tags: ['system-design', 'adr', 'cdc'],
      },
      {
        kind: 'truefalse',
        id: 'p8-exam-q26',
        prompt:
          'An Architecture Decision Record that lists only the benefits of the chosen option is complete, because the downsides are obvious to everyone.',
        answer: false,
        explanation:
          'False. Consequences must include what becomes harder, and the options considered with the reason each was rejected. Without them a future engineer cannot tell which assumption to re-test.',
        tags: ['adr', 'system-design'],
      },
      {
        kind: 'mcq',
        id: 'p8-exam-q27',
        prompt:
          'Which workload most clearly justifies Apache Flink over Spark Structured Streaming (Spark 4.3) today?',
        options: [
          'A 3-minute-fresh revenue table written to Iceberg once per minute',
          'A sub-200 ms rule that joins two live streams and uses per-key timers, with large long-lived state and savepoint-based upgrades',
          'A nightly batch backfill',
          'A job that must run only when new files appear, then stop',
        ],
        answer: 1,
        explanation:
          'Stream-stream joins are not supported in Spark Real-time Mode, and Flink\'s savepoints and state backends suit large long-lived state. The Iceberg revenue table and the run-then-stop job are exactly what Spark micro-batch (including availableNow) does well.',
        tags: ['flink-vs-spark'],
      },
    ],
    exercises: [
      {
        kind: 'python',
        id: 'p8-exam-ex1',
        title: 'Exam Lab 1: Iceberg v3 Deletion Vector Reader & Snapshot Reconciliation',
        difficulty: 'advanced',
        tags: ['iceberg-v3', 'deletion-vectors', 'time-travel'],
        prompt: `Northstar Commerce upgraded its \`orders\` lakehouse table to **Apache Iceberg Format Version 3** with **Binary Deletion Vectors (DVs)**.
We placed simulated v3 metadata and file contents inside \`v3_table/\`:
- \`v3_table/metadata.json\`: contains \`snapshots\` (list of \`{"snapshot_id": int, "timestamp_ms": int, "files": [{"data_file": str, "dv_file": str | null}]}\`).
- Data files (\`v3_table/data/*.json\`): JSON array of row objects in positional index order \`0, 1, 2, ...\` (each row has \`order_id\`, \`customer_id\`, \`amount\`).
- Deletion Vector files (\`v3_table/dvs/*.json\`): JSON object \`{"deleted_positions": [int, ...]}\` representing the decoded Roaring Bitmap of deleted 0-based row positions for its paired data file!

Implement \`query_iceberg_v3_snapshot(base_dir: str, as_of_ms: int) -> dict\`:
1. Resolve the latest snapshot in \`metadata.json\` with \`timestamp_ms <= as_of_ms\` (if none, return \`{"snapshot_id": None, "live_row_count": 0, "deleted_row_count": 0, "total_amount": 0.0, "live_order_ids": []}\`).
2. For each file entry in that snapshot, load the data file and (if \`dv_file\` is not \`None\`) load its deletion vector’s \`deleted_positions\` set.
3. Skip every row whose 0-based positional index \`idx\` is in \`deleted_positions\` (O(1) bitmap/set lookup — count skipped rows in \`deleted_row_count\`).
4. Return:
   - \`"snapshot_id"\`: int
   - \`"live_row_count"\`: int
   - \`"deleted_row_count"\`: int
   - \`"total_amount"\`: float rounded to 2 decimals across all live rows
   - \`"live_order_ids"\`: sorted list of live \`order_id\` ints.`,
        files: {
          'v3_table/metadata.json': JSON.stringify(
            {
              'format-version': 3,
              snapshots: [
                {
                  snapshot_id: 101,
                  timestamp_ms: 1700000000000,
                  files: [
                    { data_file: 'data/f1.json', dv_file: null },
                    { data_file: 'data/f2.json', dv_file: null },
                  ],
                },
                {
                  snapshot_id: 102,
                  timestamp_ms: 1700100000000,
                  files: [
                    { data_file: 'data/f1.json', dv_file: 'dvs/f1-dv1.json' },
                    { data_file: 'data/f2.json', dv_file: null },
                    { data_file: 'data/f3.json', dv_file: 'dvs/f3-dv1.json' },
                  ],
                },
              ],
            },
            null,
            2
          ),
          'v3_table/data/f1.json': JSON.stringify([
            { order_id: 1, customer_id: 10, amount: 50.0 },
            { order_id: 2, customer_id: 11, amount: 120.5 },
            { order_id: 3, customer_id: 12, amount: 30.0 },
          ]),
          'v3_table/data/f2.json': JSON.stringify([
            { order_id: 4, customer_id: 13, amount: 200.0 },
            { order_id: 5, customer_id: 14, amount: 75.25 },
          ]),
          'v3_table/data/f3.json': JSON.stringify([
            { order_id: 6, customer_id: 15, amount: 90.0 },
            { order_id: 7, customer_id: 16, amount: 45.0 },
          ]),
          'v3_table/dvs/f1-dv1.json': JSON.stringify({ deleted_positions: [1] }),
          'v3_table/dvs/f3-dv1.json': JSON.stringify({ deleted_positions: [0] }),
        },
        starter: `import json
import os


def query_iceberg_v3_snapshot(base_dir: str, as_of_ms: int) -> dict:
    # TODO: resolve snapshot, apply file-local deletion vectors via O(1) position lookup
    raise NotImplementedError
`,
        hints: [
          'Read `os.path.join(base_dir, "metadata.json")` and select the snapshot with maximum `timestamp_ms <= as_of_ms`.',
          'For each file entry, load `deleted = set(dv["deleted_positions"])` if `entry["dv_file"]` is not None, else `set()`.',
          'Enumerate rows with `for idx, row in enumerate(rows):`. If `idx in deleted`, increment `deleted_row_count`; otherwise accumulate `total_amount` and append `row["order_id"]`.',
        ],
        solution: `import json
import os


def _load(path: str):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def query_iceberg_v3_snapshot(base_dir: str, as_of_ms: int) -> dict:
    meta = _load(os.path.join(base_dir, "metadata.json"))
    eligible = [s for s in meta["snapshots"] if s["timestamp_ms"] <= as_of_ms]
    if not eligible:
        return {
            "snapshot_id": None,
            "live_row_count": 0,
            "deleted_row_count": 0,
            "total_amount": 0.0,
            "live_order_ids": [],
        }

    snap = max(eligible, key=lambda s: s["timestamp_ms"])
    live_ids: list[int] = []
    deleted_count = 0
    total_amount = 0.0

    for entry in snap["files"]:
        rows = _load(os.path.join(base_dir, entry["data_file"]))
        deleted_pos = (
            set(_load(os.path.join(base_dir, entry["dv_file"]))["deleted_positions"])
            if entry["dv_file"] is not None
            else set()
        )
        for idx, row in enumerate(rows):
            if idx in deleted_pos:
                deleted_count += 1
            else:
                live_ids.append(int(row["order_id"]))
                total_amount += float(row["amount"])

    return {
        "snapshot_id": snap["snapshot_id"],
        "live_row_count": len(live_ids),
        "deleted_row_count": deleted_count,
        "total_amount": round(total_amount, 2),
        "live_order_ids": sorted(live_ids),
    }
`,
        solutionExplanation: `At snapshot 101, no Deletion Vectors exist, so all 5 rows (\`$475.75\`) are live. At snapshot 102, \`f1.json\` was NOT rewritten — instead a file-local v3 Deletion Vector masked position \`1\` (\`order_id = 2\`), and \`f3.json\`’s DV masked position \`0\` (\`order_id = 6\`), giving 5 live rows (\`[1, 3, 4, 5, 7]\`, \`$400.25\`) with O(1) position checks.`,
        tests: [
          {
            name: 'handles timestamp before first snapshot cleanly',
            code: `r0 = query_iceberg_v3_snapshot("v3_table", 1600000000000)
assert r0 == {"snapshot_id": None, "live_row_count": 0, "deleted_row_count": 0, "total_amount": 0.0, "live_order_ids": []}`,
          },
          {
            name: 'reads snapshot 101 before any deletion vectors',
            code: `r1 = query_iceberg_v3_snapshot("v3_table", 1700050000000)
assert r1 == {"snapshot_id": 101, "live_row_count": 5, "deleted_row_count": 0, "total_amount": 475.75, "live_order_ids": [1, 2, 3, 4, 5]}, f"Got {r1}"`,
          },
          {
            name: 'applies v3 file-local deletion vectors at snapshot 102',
            code: `r2 = query_iceberg_v3_snapshot("v3_table", 1700200000000)
assert r2 == {"snapshot_id": 102, "live_row_count": 5, "deleted_row_count": 2, "total_amount": 400.25, "live_order_ids": [1, 3, 4, 5, 7]}, f"Got {r2}"`,
          },
        ],
      },
      {
        kind: 'sql',
        id: 'p8-exam-ex2',
        title: 'Exam Lab 2: Multi-Tenant Ledger RLS & Double-Entry Reconciliation (PostgreSQL)',
        difficulty: 'advanced',
        tags: ['postgres-rls', 'multi-tenant', 'financial-ledger'],
        datasets: [],
        setup: `
CREATE TABLE ledger_postings (
  posting_id       integer PRIMARY KEY,
  tenant_id        text NOT NULL,
  journal_entry_id integer NOT NULL,
  entry_type       text NOT NULL CHECK (entry_type IN ('DEBIT', 'CREDIT')),
  amount           numeric(18,4) NOT NULL CHECK (amount > 0)
);

INSERT INTO ledger_postings VALUES
  -- Tenant acme: journal 101 balanced (150 - 150 = 0), journal 102 UNBALANCED (+25.0000 delta!)
  (1, 'acme',  101, 'DEBIT',  150.0000),
  (2, 'acme',  101, 'CREDIT', 150.0000),
  (3, 'acme',  102, 'DEBIT',  200.0000),
  (4, 'acme',  102, 'CREDIT', 175.0000),
  -- Tenant globex: journal 201 balanced (500 - 500 = 0)
  (5, 'globex', 201, 'DEBIT',  500.0000),
  (6, 'globex', 201, 'CREDIT', 500.0000);

CREATE ROLE tenant_reader NOLOGIN;
GRANT SELECT ON ledger_postings TO tenant_reader;

CREATE FUNCTION _verify_tenant_rows(p_tenant text) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE v_cnt integer;
BEGIN
  PERFORM set_config('app.tenant_id', COALESCE(p_tenant, ''), true);
  EXECUTE 'SET LOCAL ROLE tenant_reader';
  SELECT count(*)::integer INTO v_cnt FROM ledger_postings;
  RESET ROLE;
  RETURN v_cnt;
END;
$$;
`,
        prompt: `Northstar’s multi-tenant financial ledger stores double-entry postings in \`ledger_postings\` using exact \`NUMERIC(18,4)\` arithmetic.

Complete BOTH parts in the in-browser PostgreSQL:
1. **Multi-Tenant Isolation (RLS):** Enable Row-Level Security on \`ledger_postings\` and create a fail-closed \`SELECT\` policy named \`tenant_isolation\` for \`tenant_reader\` matching \`tenant_id = current_setting('app.tenant_id', true)\`.
2. **Double-Entry Reconciliation Check (Final \`SELECT\`):** Write a final \`SELECT\` query returning all **unbalanced** journal entries across \`ledger_postings\` with columns \`(tenant_id, journal_entry_id, balance_delta)\` where \`balance_delta = SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE -amount END)\` is \`<> 0\`, ordered by \`tenant_id, journal_entry_id\`.`,
        starter: `-- 1. Enable RLS and create fail-closed tenant_isolation policy for tenant_reader

-- 2. Return unbalanced journal entries (tenant_id, journal_entry_id, balance_delta)
`,
        hints: [
          'Enable RLS with `ALTER TABLE ledger_postings ENABLE ROW LEVEL SECURITY;` and add `CREATE POLICY tenant_isolation ON ledger_postings FOR SELECT TO tenant_reader USING (tenant_id = current_setting(\'app.tenant_id\', true));`.',
          'For the reconciliation query, `GROUP BY tenant_id, journal_entry_id` and filter with `HAVING SUM(CASE WHEN entry_type = \'DEBIT\' THEN amount ELSE -amount END) <> 0`.',
          'Leave the session as the default role so the final `SELECT` runs across all tenants and returns `(acme, 102, 25.0000)`.',
        ],
        solution: `ALTER TABLE ledger_postings ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON ledger_postings
  FOR SELECT
  TO tenant_reader
  USING (tenant_id = current_setting('app.tenant_id', true));

SELECT
  tenant_id,
  journal_entry_id,
  SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE -amount END) AS balance_delta
FROM ledger_postings
GROUP BY tenant_id, journal_entry_id
HAVING SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE -amount END) <> 0
ORDER BY tenant_id, journal_entry_id;`,
        solutionExplanation: `Multi-tenant pool isolation via PostgreSQL RLS ensures \`tenant_reader\` for \`'acme'\` sees only its 4 rows, \`'globex'\` sees only its 2 rows, and an unset \`app.tenant_id\` fails closed with 0 rows. Simultaneously, the exact \`NUMERIC(18,4)\` double-entry reconciliation query flags \`(acme, 102, 25.0000)\` immediately so a Write-Audit-Publish gate can halt publishing before corrupting financial reports.`,
        checks: [
          {
            type: 'resultMatches',
            name: 'Reconciliation query flags exactly the unbalanced journal entry (acme, 102, 25.0000)',
            ordered: true,
            expected: `SELECT 'acme'::text AS tenant_id, 102 AS journal_entry_id, 25.0000::numeric AS balance_delta`,
          },
          {
            type: 'assert',
            name: 'RLS restricts tenant_reader to 4 acme rows, 2 globex rows, and 0 when unset',
            query: `SELECT _verify_tenant_rows('acme') = 4
                    AND _verify_tenant_rows('globex') = 2
                    AND _verify_tenant_rows(NULL) = 0`,
            equals: true,
          },
        ],
      },
      {
        kind: 'python',
        id: 'p8-exam-ex3',
        title: 'Exam Lab 3: Production Platform Health & FinOps Risk Scorer',
        difficulty: 'advanced',
        tags: ['slo-error-budget', 'finops', 'design-review', 'disaster-recovery'],
        prompt: `Write a production platform gatekeeper \`evaluate_production_readiness(spec_path: str) -> dict\` that reads \`data/pipeline_specs.json\` (a list of candidate pipeline review specs) and enforces Northstar Commerce’s mandatory launch gates.

Each pipeline spec dict has:
- \`name\` (str)
- \`uses_logical_date_param\` (bool): must be \`True\` (fail if \`False\` → blocker \`"non_idempotent_now"\`)
- \`tls_sslmode\` (str): must be \`"verify-full"\` (fail otherwise → blocker \`"weak_tls"\`)
- \`s3_vpc_gateway_endpoint\` (bool): must be \`True\` (fail if \`False\` → blocker \`"nat_gateway_cost_leak"\`)
- \`rpo_actual_min\` (int) and \`rpo_target_min\` (int): must satisfy \`rpo_actual_min <= rpo_target_min\` (fail otherwise → blocker \`"rpo_breach"\`)
- \`slo_30d_good_runs\` (int), \`slo_30d_total_runs\` (int), \`slo_target\` (float): must satisfy \`(slo_30d_good_runs / slo_30d_total_runs) >= slo_target\` (fail otherwise → blocker \`"slo_budget_exhausted"\`)

Return:
- \`"approved"\`: sorted list of pipeline names with **0 blockers**
- \`"blocked"\`: dict mapping blocked pipeline name -> sorted list of its blocker codes (only include pipelines with >= 1 blocker!)`,
        files: {
          'data/pipeline_specs.json': JSON.stringify(
            [
              {
                name: 'gold_revenue_hourly',
                uses_logical_date_param: true,
                tls_sslmode: 'verify-full',
                s3_vpc_gateway_endpoint: true,
                rpo_actual_min: 15,
                rpo_target_min: 30,
                slo_30d_good_runs: 718,
                slo_30d_total_runs: 720,
                slo_target: 0.995,
              },
              {
                name: 'legacy_crm_sync',
                uses_logical_date_param: false,
                tls_sslmode: 'require',
                s3_vpc_gateway_endpoint: false,
                rpo_actual_min: 120,
                rpo_target_min: 60,
                slo_30d_good_runs: 95,
                slo_30d_total_runs: 100,
                slo_target: 0.99,
              },
              {
                name: 'clickstream_silver',
                uses_logical_date_param: true,
                tls_sslmode: 'verify-full',
                s3_vpc_gateway_endpoint: true,
                rpo_actual_min: 5,
                rpo_target_min: 15,
                slo_30d_good_runs: 980,
                slo_30d_total_runs: 1000,
                slo_target: 0.99,
              },
            ],
            null,
            2
          ),
        },
        starter: `import json


def evaluate_production_readiness(spec_path: str) -> dict:
    # TODO: check all 5 production launch gates per pipeline spec
    raise NotImplementedError
`,
        hints: [
          'Check each of the 5 gates independently and append the exact blocker code string to a list for that pipeline.',
          'For `gold_revenue_hourly`: `718 / 720 = 0.99722 >= 0.995`, and every other check passes → approved!',
          'For `clickstream_silver`: `980 / 1000 = 0.98 < 0.99` → blocked solely by `["slo_budget_exhausted"]`. Sort every blocker list and the `approved` list.',
        ],
        solution: `import json


def evaluate_production_readiness(spec_path: str) -> dict:
    with open(spec_path, "r", encoding="utf-8") as f:
        specs = json.load(f)

    approved: list[str] = []
    blocked: dict[str, list[str]] = {}

    for sp in specs:
        blockers: list[str] = []
        if not sp["uses_logical_date_param"]:
            blockers.append("non_idempotent_now")
        if sp["tls_sslmode"] != "verify-full":
            blockers.append("weak_tls")
        if not sp["s3_vpc_gateway_endpoint"]:
            blockers.append("nat_gateway_cost_leak")
        if int(sp["rpo_actual_min"]) > int(sp["rpo_target_min"]):
            blockers.append("rpo_breach")
        total = int(sp["slo_30d_total_runs"])
        sli = (int(sp["slo_30d_good_runs"]) / total) if total > 0 else 0.0
        if sli < float(sp["slo_target"]):
            blockers.append("slo_budget_exhausted")

        if blockers:
            blocked[sp["name"]] = sorted(blockers)
        else:
            approved.append(sp["name"])

    return {
        "approved": sorted(approved),
        "blocked": blocked,
    }
`,
        solutionExplanation: `Automating production readiness gates in CI prevents human checklist fatigue: \`gold_revenue_hourly\` clears all 5 gates, \`clickstream_silver\` is held back for an exhausted SLO error budget, and \`legacy_crm_sync\` is flagged across all 5 reliability, security, DR, and FinOps blockers before reaching production.`,
        tests: [
          {
            name: 'approves compliant pipeline and reports exact blockers for failing pipelines',
            code: `res = evaluate_production_readiness("data/pipeline_specs.json")
assert res["approved"] == ["gold_revenue_hourly"], f"Expected ['gold_revenue_hourly'], got {res['approved']}"
assert res["blocked"] == {
    "clickstream_silver": ["slo_budget_exhausted"],
    "legacy_crm_sync": [
        "nat_gateway_cost_leak",
        "non_idempotent_now",
        "rpo_breach",
        "slo_budget_exhausted",
        "weak_tls",
    ],
}, f"Unexpected blocked map: {res['blocked']}"`,
          },
        ],
      },
    ],
  },
};

export default phase;
