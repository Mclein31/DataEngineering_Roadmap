import type { Phase } from '../types';
import { md } from './p5/md';
import { m1DistributedFoundations } from './p5/m1-distributed-foundations';
import { m2ApacheSparkPyspark } from './p5/m2-apache-spark-pyspark';
import { m3KafkaEventStreaming } from './p5/m3-kafka-event-streaming';
import { m4StreamingFaultTolerance } from './p5/m4-streaming-fault-tolerance';

const phase: Phase = {
  id: 'p5-big-data',
  number: 5,
  title: 'Data Processing & Big Data',
  tagline:
    'Know when one machine is enough, scale out cleanly with Apache Spark 4.x (4.3 is current as of December 2026) and PySpark, stream reliably with Kafka 4.x KRaft, and engineer fault-tolerant event-time pipelines.',
  description: md`Moving from single-machine scripts to distributed clusters is one of the biggest leaps in data engineering — and one of the easiest places to over-engineer.

In **Phase 5**, you build distributed systems judgment from first principles using the growing data platform at **Kestrel Goods**:

1. **Why Distributed Processing Exists:** Measure memory, I/O, and CPU bottlenecks; know (with numbers!) when DuckDB and Polars on one machine beat a cluster; and master partitioning, skew, replication, quorum consistency, CAP trade-offs, stragglers, Amdahl’s law, and MapReduce.
2. **Apache Spark & PySpark:** Run Spark 4.x (4.3 is the current release as of December 2026) locally within an 8 GB laptop budget (macOS Apple Silicon, Linux, or Docker), trace lazy DAG stages and narrow vs wide dependencies, inspect Catalyst and Adaptive Query Execution (AQE), tune shuffles, joins, key salting, unified memory, and triage OOM/Exit 137 crashes in the Spark UI.
3. **Apache Kafka & Event Streaming:** Understand append-only commit logs vs message queues, KRaft consensus (zero ZooKeeper in Kafka 4.x), log compaction, consumer groups and lag, idempotent producers and sinks, Schema Registry with Apache Avro, and Debezium CDC — with lightweight Kafka KRaft and Redpanda local setups.
4. **Streaming Architectures & Fault Tolerance:** Master event time vs processing time, tumbling/sliding/session windows, watermarks and late data, RocksDB state stores, WAL checkpoint recovery, Spark Structured Streaming (including cost-saving \`availableNow\` triggers), backpressure, and Lakehouse Convergence patterns.`,
  objectives: [
    'Use capacity math and Amdahl’s law to decide honestly between single-node tools (DuckDB/Polars) and distributed clusters',
    'Explain partitioning, skew, leader–follower replication, quorum consistency, CAP trade-offs, stragglers, and MapReduce shuffles',
    'Build, optimize, and troubleshoot PySpark DataFrame and Spark SQL jobs using Catalyst plans, Broadcast/Sort-Merge Joins, salting, AQE, and Unified Memory tuning',
    'Architect reliable Kafka 4.x KRaft event streams with consumer-group scaling, lag monitoring, idempotent producers/sinks, Avro Schema Registry contracts, and CDC',
    'Design fault-tolerant, event-time streaming pipelines with windows, watermarks, checkpoints, backpressure controls, and deterministic Lakehouse backfills',
  ],
  prerequisites: [
    'p1-foundations',
    'p2-python',
    'p3-sql-databases',
    'p4-de-fundamentals',
  ],
  estimatedHours: 55,
  modules: [
    m1DistributedFoundations,
    m2ApacheSparkPyspark,
    m3KafkaEventStreaming,
    m4StreamingFaultTolerance,
  ],
  requiredProjects: ['kafka-realtime', 'pyspark-large-scale'],
  exam: {
    minutes: 75,
    passPercent: 70,
    questions: [
      /* ---------------- Module 1: Distributed Foundations ---------------- */
      {
        kind: 'mcq',
        id: 'p5-exam-q1',
        prompt:
          'A daily analytics script scans 400 GB of raw CSV (20 columns) but only aggregates 2 columns. Converting the dataset to 5× compressed Parquet reduces the bytes read to roughly how much?',
        options: ['80 GB', '40 GB', '8 GB', '400 GB'],
        answer: 2,
        explanation:
          '400 GB / 5 (compression) × (2 / 20 columns) = 8 GB — small enough for DuckDB or Polars on a single laptop in seconds without a cluster.',
        tags: ['distributed-capacity-math', 'distributed-when-not'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q2',
        prompt:
          'A distributed batch job spends 20% of its runtime in a serial Driver export (`coalesce(1)` write) and 80% in parallel transformations. By Amdahl’s law, adding 1,000 more executors can speed up the job by at most:',
        options: ['2×', '5×', '20×', '1,000×'],
        answer: 1,
        explanation:
          'Maximum speedup = 1 / (1 - p) = 1 / 0.20 = 5×. Removing the serial bottleneck beats adding machines.',
        tags: ['distributed-parallelism'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q3',
        prompt:
          'A distributed store keeps N = 3 replicas and enforces W = 2, R = 2. Why does a read guarantee seeing the latest acknowledged write?',
        options: [
          'Because R + W > N (4 > 3), every read quorum overlaps every write quorum in at least one replica',
          'Because it disables network partitions',
          'Because Python’s `hash()` always maps to replica 0',
          'Because every write copies to all 3 replicas synchronously',
        ],
        answer: 0,
        explanation:
          'Under quorum consistency, `R + W > N` guarantees non-empty overlap between any read set and any write set.',
        tags: ['distributed-consistency'],
      },
      {
        kind: 'truefalse',
        id: 'p5-exam-q4',
        prompt:
          'In MapReduce and Spark, a combiner (map-side partial aggregation) can safely pre-aggregate a `COUNT(DISTINCT user_id)` or `MEDIAN(amount)` before the shuffle.',
        answer: false,
        explanation:
          'False. Combiners require associative and commutative functions (`SUM`, `COUNT`, `MIN`, `MAX`). A median of medians is wrong, and summing per-split distinct counts double-counts users present in multiple splits.',
        tags: ['mapreduce'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q5',
        prompt:
          'Why does `spark.speculation=true` (speculative execution) fail to fix a stage stuck at 199/200 tasks caused by a hot join key?',
        options: [
          'Speculative execution only runs on the Driver',
          'The backup task is launched with the exact same oversized skewed partition, so it is just as slow',
          'Speculative execution disables Parquet reading',
          'Speculative execution drops the skewed partition',
        ],
        answer: 1,
        explanation:
          'Speculative execution mitigates slow/degraded hardware nodes, NOT data skew. Skew must be fixed by isolating NULLs, salting hot keys, or AQE skew join splitting.',
        tags: ['distributed-stragglers', 'spark-skew'],
      },

      /* ---------------- Module 2: Apache Spark & PySpark ---------------- */
      {
        kind: 'mcq',
        id: 'p5-exam-q6',
        prompt:
          'Which sequence of PySpark operations creates **2 shuffles (3 stages)** when triggered by `.write.parquet(...)`?',
        options: [
          '`filter -> select -> withColumn -> write`',
          '`filter -> broadcast(dim) join -> coalesce(4) -> write`',
          '`filter -> groupBy("country").agg(...) -> orderBy("revenue") -> write`',
          '`select -> drop -> filter -> count`',
        ],
        answer: 2,
        explanation:
          '`groupBy` triggers Shuffle 1 (Stage 0 → Stage 1) and `orderBy` triggers Shuffle 2 (Stage 1 → Stage 2). `filter`, `select`, `withColumn`, `drop`, `coalesce`, and `broadcast` joins are narrow.',
        tags: ['spark-narrow-wide', 'spark-shuffle'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q7',
        prompt:
          'In Spark 4.x, what architectural improvement does **Spark Connect** provide?',
        options: [
          'It replaces Parquet with CSV',
          'It decouples lightweight Python/IDE clients from the remote Spark Driver over gRPC + Protobuf + Arrow, removing local JVM dependencies',
          'It eliminates the need for Executors',
          'It forces every query to use RDDs',
        ],
        answer: 1,
        explanation:
          'Spark Connect sends unresolved logical plans over gRPC to a remote driver, letting thin Python clients run without installing Java locally.',
        tags: ['spark-architecture'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q8',
        prompt:
          'Your PySpark pipeline uses an `@F.udf` to multiply `quantity * unit_price` across 80 million rows and runs 20× slower than expected. What is the single best fix?',
        options: [
          'Double the number of executors and keep the `@F.udf`',
          'Replace the `@F.udf` with native `F.col("quantity") * F.col("unit_price")` so it runs inside Tungsten JVM bytecode with zero Python serialization',
          'Add `.cache()` right before the UDF',
          'Switch to `inferSchema=True`',
        ],
        answer: 1,
        explanation:
          'Built-in Catalyst expressions stay inside compiled JVM bytecode without row-by-row pickle serialization across the JVM–Python socket.',
        tags: ['spark-udf', 'spark-catalyst'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q9',
        prompt:
          'Which Kubernetes / YARN executor failure is typically fixed by increasing `spark.executor.memoryOverhead` rather than `spark.executor.memory`?',
        options: [
          'Driver `OutOfMemoryError` after `.collect()`',
          'Container killed with `Exit Code 137` during a PySpark `@pandas_udf` / Arrow job while JVM heap usage looks low',
          'Catalyst `AnalysisException` for a missing column',
          'Slow CSV schema inference',
        ],
        answer: 1,
        explanation:
          'Python worker processes and Apache Arrow buffers live off-heap inside `memoryOverhead`. Exceeding the container cgroup limit causes Linux OOM-killer SIGKILL (Exit Code 137).',
        tags: ['spark-oom', 'spark-memory'],
      },
      {
        kind: 'fill',
        id: 'p5-exam-q10',
        prompt:
          'Spark’s ___ Query Execution (enabled by default since Spark 3.2, including 4.x) inspects real post-shuffle statistics between stages to coalesce small partitions, switch joins to broadcast, and split skewed partitions.',
        answers: [['adaptive', 'aqe']],
        explanation:
          'Adaptive Query Execution (AQE) re-optimizes the physical plan dynamically at shuffle stage boundaries.',
        tags: ['spark-aqe'],
      },

      /* ---------------- Module 3: Apache Kafka & Event Streaming ---------------- */
      {
        kind: 'mcq',
        id: 'p5-exam-q11',
        prompt:
          'A Kafka 4.x topic `orders` has 4 partitions. Group `fraud` runs 2 consumers and Group `lakehouse` runs 6 consumers on the same topic. How many consumers are actively reading in each group?',
        options: [
          '`fraud`: 2 active; `lakehouse`: 6 active',
          '`fraud`: 2 active (2 partitions each); `lakehouse`: 4 active (1 partition each) and 2 idle',
          '`fraud`: 4 active; `lakehouse`: 0 active because `fraud` locked the topic',
          'Both groups share the 4 partitions so only 4 consumers total can read',
        ],
        answer: 1,
        explanation:
          'Consumer groups are completely independent, and within each group at most 1 consumer owns a partition (`min(consumers, partitions)`).',
        tags: ['kafka-consumer-groups', 'kafka-partitions'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q12',
        prompt:
          'A 3-broker Kafka cluster configures `replication.factor=3`, `min.insync.replicas=2`, and a producer sets `acks=all` + `enable.idempotence=true`. Which guarantee holds?',
        options: [
          'No acknowledged message is lost if 1 broker crashes, AND retried network batches from the same producer session are deduplicated by PID + sequence number',
          'The cluster continues accepting writes even if 2 brokers crash simultaneously',
          'Messages are globally ordered across all partitions',
          'ZooKeeper stores every message payload',
        ],
        answer: 0,
        explanation:
          'Every acknowledged write is durable on >=2 replicas (surviving 1 broker failure, rejecting writes if 2 fail) and broker-side PID+sequence tracking deduplicates network retries.',
        tags: ['kafka-replication', 'kafka-idempotence'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q13',
        prompt:
          'A Kafka consumer reads an order, commits the Kafka offset FIRST, and then crashes before writing to PostgreSQL. Which delivery semantic is this, and what happened to the order?',
        options: [
          'At-least-once — the order will be replayed',
          'At-most-once — the order is permanently lost',
          'Exactly-once — PostgreSQL rolls back Kafka',
          'Log compaction — Kafka keeps a tombstone',
        ],
        answer: 1,
        explanation:
          'Committing offsets before downstream persistence yields at-most-once delivery: crashes between commit and DB write permanently skip the event.',
        tags: ['kafka-delivery-semantics', 'kafka-offsets'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q14',
        prompt:
          'Your Schema Registry enforces `BACKWARD` compatibility on `orders-value`. Which Avro schema change will Schema Registry ACCEPT?',
        options: [
          'Changing `amount` from `double` to `string`',
          'Adding a required field `tax_region` with no default value',
          'Adding an optional field `loyalty_tier` with `"type": ["null", "string"]` and `"default": null`',
          'Renaming `order_id` to `id`',
        ],
        answer: 2,
        explanation:
          'Adding a field with a default lets new consumers decode old messages seamlessly (filling in `null`). Type changes, renames, and adding fields without defaults break BACKWARD compatibility.',
        tags: ['kafka-schema-registry', 'kafka-avro'],
      },
      {
        kind: 'truefalse',
        id: 'p5-exam-q15',
        prompt:
          'In Apache Kafka 4.0, cluster metadata is managed by KRaft controllers replicating an internal `@metadata` topic, and ZooKeeper is no longer supported.',
        answer: true,
        explanation:
          'True. Kafka 4.0 fully removed ZooKeeper in favor of KRaft Raft consensus.',
        tags: ['kafka-kraft'],
      },

      /* ---------------- Module 4: Streaming & Fault Tolerance ---------------- */
      {
        kind: 'mcq',
        id: 'p5-exam-q16',
        prompt:
          'A Spark Structured Streaming job runs `.withWatermark("event_ts", "10 minutes")` with 5-minute tumbling windows in `append` mode. Events arrive up to `event_ts = 10:15`. What is the watermark, and is window `[10:00, 10:05)` finalized and emitted?',
        options: [
          'Watermark is `10:15`; window `[10:00, 10:05)` stays open',
          'Watermark is `10:05`; window `[10:00, 10:05)` has `end (10:05) <= watermark (10:05)`, so it is finalized, emitted, and evicted from state',
          'Watermark is `10:00`; window `[10:00, 10:05)` is dropped with zero output',
          'Append mode ignores watermarks',
        ],
        answer: 1,
        explanation:
          'Watermark = `max_event_time (10:15) - 10 min = 10:05`. Once `window_end <= watermark`, `append` mode finalizes, emits, and evicts the window state.',
        tags: ['streaming-watermarks', 'spark-streaming'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q17',
        prompt:
          'Why does a streaming job need **all three** of: (1) a replayable source, (2) a checkpointed processor, and (3) an idempotent or transactional sink to guarantee end-to-end exactly-once?',
        options: [
          'Without (1) crashes lose in-flight input; without (2) state & offset progress vanish; without (3) replaying an uncommitted batch creates duplicate sink rows',
          'Because Spark refuses to start without PostgreSQL',
          'To avoid using Parquet compression',
          'Because Kafka deletes offsets every 5 seconds',
        ],
        answer: 0,
        explanation:
          'Each link guards a distinct failure mode; breaking any one of the three degrades the pipeline to at-most-once or at-least-once with duplicates.',
        tags: ['streaming-exactly-once', 'streaming-checkpointing'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q18',
        prompt:
          'A Structured Streaming job processes Kafka events into Iceberg tables, and stakeholders only require 15-minute freshness. Which trigger cuts compute bills most dramatically while keeping incremental checkpoints and watermarks?',
        options: [
          'Default continuous micro-batch trigger',
          '`trigger(processingTime="1 second")`',
          '`trigger(availableNow=True)` scheduled every 15 minutes',
          'Removing `checkpointLocation`',
        ],
        answer: 2,
        explanation:
          '`availableNow=True` processes all pending data in bounded micro-batches and shuts down to $0 idle compute between scheduled runs.',
        tags: ['spark-streaming'],
      },
      {
        kind: 'fill',
        id: 'p5-exam-q19',
        prompt:
          'To backfill June 2025 deterministically while keeping partition pruning active and avoiding midnight double-counting, filter with half-open bounds: `order_ts >= \'2025-06-01\' AND order_ts ___ \'2025-07-01\'`.',
        answers: [['<']],
        explanation:
          'Strict `<` on the upper bound (`[2025-06-01, 2025-07-01)`) prevents `2025-07-01 00:00:00` from being counted in both June and July.',
        tags: ['pipeline-idempotency'],
      },
      {
        kind: 'mcq',
        id: 'p5-exam-q20',
        prompt:
          'Which architecture eliminates the dual-codebase drift of the legacy Lambda Architecture by unifying near-real-time micro-batch ingestion and historical batch SQL over one ACID open table format?',
        options: [
          'Lakehouse Convergence (e.g., Kafka + Spark Structured Streaming + Apache Iceberg / Delta Lake)',
          'Two independent Hadoop MapReduce clusters',
          'Nightly CSV exports loaded into pandas',
          'Processing-time TCP socket streaming',
        ],
        answer: 0,
        explanation:
          'Lakehouse Convergence keeps one SQL/PySpark codebase and one ACID columnar storage layer for both streaming ingestion and batch backfills.',
        tags: ['streaming-architectures'],
      },
    ],

    exercises: [
      /* -------------------------------------------------------------- */
      /* EXAM EXERCISE 1 (Python): Spark Job Optimizer & Skew Triage    */
      /* -------------------------------------------------------------- */
      {
        kind: 'python',
        id: 'p5-exam-ex-spark-optimizer',
        title: 'Spark join, AQE coalescing, and skew triage planner',
        difficulty: 'intermediate',
        tags: ['spark-joins', 'spark-aqe', 'spark-skew', 'distributed-capacity-math'],
        xp: 200,
        prompt: md`Build an automated Spark query-plan advisor \`advise_spark_join(left_mb, right_mb, shuffle_partition_sizes_mb, broadcast_threshold_mb=10.0, advisory_mb=64.0, skew_factor=5.0)\` that combines join selection, skew detection, and AQE coalescing:

1. **Join strategy (\`"join_strategy"\`):**
   - If \`min(left_mb, right_mb) <= broadcast_threshold_mb\`, choose \`"BroadcastHashJoin"\`.
   - Else choose \`"SortMergeJoin"\`.
2. **Non-empty shuffle partitions:** filter \`non_empty = [s for s in shuffle_partition_sizes_mb if s > 0]\`.
3. **Skew check (\`"skew_detected"\`, \`"max_to_median_ratio"\`):**
   - If \`non_empty\` is empty, \`max_to_median_ratio = 0.0\` and \`skew_detected = False\`.
   - Else \`median_mb = statistics.median(non_empty)\`, \`ratio = round(max(non_empty) / median_mb, 2)\`, and \`skew_detected = (max(non_empty) / median_mb) >= skew_factor\`.
4. **AQE coalesced count (\`"coalesced_partitions"\`):**
   - Greedily merge adjacent \`non_empty\` partitions left-to-right while \`current + size <= advisory_mb\` (same rule as AQE coalescing). Record the resulting integer partition count (\`0\` if \`non_empty\` is empty).
5. **Recommendation (\`"recommendation"\`):**
   - If \`join_strategy == "BroadcastHashJoin"\`: \`"broadcast"\`
   - Else if \`skew_detected\`: \`"salt_or_aqe_skew_join"\`
   - Else: \`"standard_sort_merge"\`

Return a dict with keys: \`"join_strategy"\`, \`"skew_detected"\`, \`"max_to_median_ratio"\`, \`"coalesced_partitions"\`, \`"recommendation"\`.`,
        starter: md`import statistics


def advise_spark_join(
    left_mb,
    right_mb,
    shuffle_partition_sizes_mb,
    broadcast_threshold_mb=10.0,
    advisory_mb=64.0,
    skew_factor=5.0,
):
    return {}


print(advise_spark_join(2000, 500, [10, 15, 12, 14, 180, 11, 13]))
`,
        solution: md`import statistics


def advise_spark_join(
    left_mb,
    right_mb,
    shuffle_partition_sizes_mb,
    broadcast_threshold_mb=10.0,
    advisory_mb=64.0,
    skew_factor=5.0,
):
    join_strategy = (
        "BroadcastHashJoin"
        if min(left_mb, right_mb) <= broadcast_threshold_mb
        else "SortMergeJoin"
    )

    non_empty = [s for s in shuffle_partition_sizes_mb if s > 0]
    if not non_empty:
        max_to_median_ratio = 0.0
        skew_detected = False
        coalesced_partitions = 0
    else:
        med = statistics.median(non_empty)
        raw_ratio = max(non_empty) / med
        max_to_median_ratio = round(raw_ratio, 2)
        skew_detected = raw_ratio >= skew_factor

        merged_count = 1
        current = non_empty[0]
        for size in non_empty[1:]:
            if current + size <= advisory_mb:
                current += size
            else:
                merged_count += 1
                current = size
        coalesced_partitions = merged_count

    if join_strategy == "BroadcastHashJoin":
        recommendation = "broadcast"
    elif skew_detected:
        recommendation = "salt_or_aqe_skew_join"
    else:
        recommendation = "standard_sort_merge"

    return {
        "join_strategy": join_strategy,
        "skew_detected": skew_detected,
        "max_to_median_ratio": max_to_median_ratio,
        "coalesced_partitions": coalesced_partitions,
        "recommendation": recommendation,
    }


print(advise_spark_join(2000, 500, [10, 15, 12, 14, 180, 11, 13]))
`,
        hints: [
          'Compare `min(left_mb, right_mb) <= broadcast_threshold_mb` to pick between `"BroadcastHashJoin"` and `"SortMergeJoin"`.',
          'Filter `non_empty = [s for s in shuffle_partition_sizes_mb if s > 0]` before computing `statistics.median(non_empty)` and coalescing.',
          'Check skew using the unrounded `max(non_empty) / med >= skew_factor`, and round `max_to_median_ratio` to 2 decimals.',
          'Remember broadcast takes priority in `"recommendation"` (even if the small table had uneven input files, broadcasting avoids shuffling the big table altogether!).',
        ],
        solutionExplanation: md`This planner mirrors the exact decision tree Catalyst + AQE follow in production:
- Broadcast whenever either side fits inside the threshold (zero shuffle!).
- Otherwise use Sort-Merge Join, inspect the post-shuffle \`max / median\` ratio for straggler skew (\`180 / 13 = 13.85 >= 5.0\` → \`"salt_or_aqe_skew_join"\`), and coalesce adjacent small partitions into ~64 MB tasks.`,
        tests: [
          {
            name: 'Detects skewed Sort-Merge Join and coalesces adjacent small partitions',
            code: md`res = advise_spark_join(2000, 500, [0, 10, 15, 12, 14, 180, 11, 13])
assert res == {
    "join_strategy": "SortMergeJoin",
    "skew_detected": True,
    "max_to_median_ratio": 13.85,
    "coalesced_partitions": 3,
    "recommendation": "salt_or_aqe_skew_join",
}, f"Unexpected result: {res}"`,
          },
          {
            name: 'Selects BroadcastHashJoin when smaller side fits threshold',
            code: md`res = advise_spark_join(5000, 8.5, [20, 20, 20])
assert res["join_strategy"] == "BroadcastHashJoin"
assert res["recommendation"] == "broadcast"
assert res["coalesced_partitions"] == 1`,
          },
          {
            name: 'Selects standard_sort_merge for balanced large-large joins and handles empty input',
            code: md`res = advise_spark_join(1000, 800, [50, 55, 48, 52])
assert res == {
    "join_strategy": "SortMergeJoin",
    "skew_detected": False,
    "max_to_median_ratio": 1.08,
    "coalesced_partitions": 4,
    "recommendation": "standard_sort_merge",
}, f"Got {res}"
empty = advise_spark_join(100, 100, [0, 0])
assert empty["coalesced_partitions"] == 0 and empty["skew_detected"] is False`,
          },
        ],
      },

      /* -------------------------------------------------------------- */
      /* EXAM EXERCISE 2 (Python): Kafka Group + Watermark Pipeline     */
      /* -------------------------------------------------------------- */
      {
        kind: 'python',
        id: 'p5-exam-ex-kafka-streaming-pipeline',
        title: 'End-to-end Kafka consumer-group lag & watermarked stream processor',
        difficulty: 'advanced',
        tags: ['kafka-consumer-groups', 'kafka-lag', 'streaming-watermarks', 'streaming-windows'],
        xp: 250,
        prompt: md`Combine Module 3 (Kafka consumer groups & lag) and Module 4 (event-time tumbling windows & watermarks) into one end-to-end streaming audit function:

Implement \`evaluate_streaming_pipeline(partition_events, consumers, committed_offsets, window_sec, watermark_delay)\`:
- \`partition_events\`: dict \`{partition_id: [(event_ts, amount), ...]}\` where the list index is the offset (\`0 .. len-1\`) and \`log_end_offset = len(events)\`.
- \`consumers\`: list of consumer IDs in the group.
- \`committed_offsets\`: dict \`{partition_id: committed_offset}\` (default \`0\` if missing).

Compute and return a dict with:
1. \`"active_consumers"\`: integer count of consumers assigned at least 1 partition under round-robin assignment across \`sorted(partition_events)\` (using sorted consumer IDs; \`0\` if no consumers or no partitions).
2. \`"idle_consumers"\`: \`len(consumers) - active_consumers\`.
3. \`"initial_total_lag"\`: total unread messages across all partitions (\`sum(max(0, len(evts) - committed_offsets.get(p, 0)) for p, evts in partition_events.items())\`).
4. \`"emitted_windows"\` and \`"dropped_late"\`:
   - Collect all unread events (\`offset >= committed_offsets.get(p, 0)\`) across partitions in ascending \`partition_id\` order (preserving each partition's offset order).
   - Process them sequentially with tumbling window \`window_sec\` and \`watermark_delay\`:
     - Before adding each \`(ts, amt)\`, if \`watermark is not None\` and \`win_end <= watermark\`, increment \`dropped_late\` and skip.
     - Otherwise accumulate \`amt\` into \`open_sums[(start, end)]\`, update \`max_ts = max(max_ts, ts)\`, \`watermark = max_ts - watermark_delay\`, and emit + pop any open window with \`end <= watermark\` (sorted ascending by \`start\`) as \`(start, end, total)\`.
5. Return \`{"active_consumers": int, "idle_consumers": int, "initial_total_lag": int, "emitted_windows": list, "dropped_late": int}\`.`,
        starter: md`def evaluate_streaming_pipeline(
    partition_events,
    consumers,
    committed_offsets,
    window_sec,
    watermark_delay,
):
    return {
        "active_consumers": 0,
        "idle_consumers": 0,
        "initial_total_lag": 0,
        "emitted_windows": [],
        "dropped_late": 0,
    }
`,
        solution: md`def evaluate_streaming_pipeline(
    partition_events,
    consumers,
    committed_offsets,
    window_sec,
    watermark_delay,
):
    num_parts = len(partition_events)
    active_consumers = min(len(consumers), num_parts)
    idle_consumers = len(consumers) - active_consumers

    initial_total_lag = 0
    unread = []
    for p in sorted(partition_events):
        evts = partition_events[p]
        committed = committed_offsets.get(p, 0)
        initial_total_lag += max(0, len(evts) - committed)
        if committed < len(evts):
            unread.extend(evts[committed:])

    max_ts = None
    watermark = None
    open_sums = {}
    emitted_windows = []
    dropped_late = 0

    for ts, amt in unread:
        start = (ts // window_sec) * window_sec
        win = (start, start + window_sec)
        if watermark is not None and win[1] <= watermark:
            dropped_late += 1
            continue
        open_sums[win] = open_sums.get(win, 0) + amt
        max_ts = ts if max_ts is None else max(max_ts, ts)
        watermark = max_ts - watermark_delay
        for w in sorted(k for k in open_sums if k[1] <= watermark):
            emitted_windows.append((w[0], w[1], open_sums.pop(w)))

    return {
        "active_consumers": active_consumers,
        "idle_consumers": idle_consumers,
        "initial_total_lag": initial_total_lag,
        "emitted_windows": emitted_windows,
        "dropped_late": dropped_late,
    }
`,
        hints: [
          'Under Kafka’s 1-consumer-per-partition rule, `active_consumers = min(len(consumers), len(partition_events))` and `idle_consumers = len(consumers) - active_consumers`.',
          'Iterate `for p in sorted(partition_events)` and slice `evts[committed_offsets.get(p, 0):]` to collect all unread events while summing `max(0, len(evts) - committed)` into `initial_total_lag`.',
          'Apply the exact event-time watermarked tumbling window loop over `unread`: check `watermark is not None and win[1] <= watermark` before adding, then advance `max_ts` / `watermark` and pop closed windows in ascending `start` order.',
        ],
        solutionExplanation: md`This capstone simulation links Kafka scaling limits directly to downstream event-time stream semantics:
- Scaling 5 consumers on a 2-partition topic yields only **2 active** and **3 idle** consumers.
- Starting from \`committed_offsets\` skips already-processed history and measures exact initial lag.
- Advancing \`watermark = max_ts - watermark_delay\` finalizes closed windows deterministically and counts late arrivals dropped past the watermark.`,
        tests: [
          {
            name: 'Computes active/idle consumers, lag, emitted windows, and dropped late events',
            code: md`parts = {
    0: [(5, 100), (10, 5), (25, 10)],
    1: [(12, 7), (45, 20), (14, 99)],
}
# Partition 0 already committed offset 1 -> skips (5, 100); Partition 1 starts at 0
res = evaluate_streaming_pipeline(parts, ["c1", "c2", "c3", "c4", "c5"], {0: 1}, window_sec=20, watermark_delay=15)
assert res == {
    "active_consumers": 2,
    "idle_consumers": 3,
    "initial_total_lag": 5,
    "emitted_windows": [(0, 20, 12)],
    "dropped_late": 1,
}, f"Got {res}"`,
          },
          {
            name: 'Handles fewer consumers than partitions and zero lag cleanly',
            code: md`parts = {0: [(10, 4)], 1: [(20, 6)], 2: [(30, 8)]}
res = evaluate_streaming_pipeline(parts, ["c1", "c2"], {0: 1, 1: 1, 2: 1}, window_sec=10, watermark_delay=5)
assert res == {
    "active_consumers": 2,
    "idle_consumers": 0,
    "initial_total_lag": 0,
    "emitted_windows": [],
    "dropped_late": 0,
}, f"Got {res}"`,
          },
        ],
      },

      /* -------------------------------------------------------------- */
      /* EXAM EXERCISE 3 (SQL): Spark SQL Quarterly Channel Analytics   */
      /* -------------------------------------------------------------- */
      {
        kind: 'sql',
        id: 'p5-exam-ex-spark-sql-channel-kpi',
        title: 'Spark SQL analytics: 2025 quarterly channel revenue share & QoQ delta',
        difficulty: 'advanced',
        tags: ['spark-sql', 'pipeline-idempotency', 'sql-window-functions', 'sql-ctes'],
        xp: 250,
        datasets: ['ecommerce'],
        prompt: md`Write a deterministic ANSI SQL query (Spark SQL & PostgreSQL compatible) over Kestrel Goods' \`ecommerce\` tables (\`orders\`, \`order_items\`) covering **calendar year 2025** using partition-prunable **half-open UTC bounds**:

1. Filter early to \`o.status = 'delivered'\` AND \`o.order_ts >= TIMESTAMPTZ '2025-01-01 00:00:00+00' AND o.order_ts < TIMESTAMPTZ '2026-01-01 00:00:00+00'\`.
2. Compute UTC quarter number \`EXTRACT(QUARTER FROM o.order_ts AT TIME ZONE 'UTC')::int AS quarter\`.
3. Aggregate per \`(quarter, o.channel)\` to compute \`net_revenue = ROUND(SUM(oi.quantity * oi.unit_price * (1 - oi.discount)), 2)\`.
4. Using window functions over the aggregated rows, compute:
   - \`quarter\`
   - \`channel\`
   - \`net_revenue\`
   - \`quarter_share_pct\`: \`ROUND(100.0 * net_revenue / SUM(net_revenue) OVER (PARTITION BY quarter), 2)\`
   - \`prev_quarter_revenue\`: \`LAG(net_revenue) OVER (PARTITION BY channel ORDER BY quarter)\` (\`NULL\` for Q1)
   - \`qoq_delta\`: \`ROUND(net_revenue - LAG(net_revenue) OVER (PARTITION BY channel ORDER BY quarter), 2)\` (\`NULL\` for Q1)
5. Order by \`quarter ASC, net_revenue DESC, channel ASC\`.`,
        starter: md`-- 2025 delivered quarterly channel revenue share and QoQ delta.
-- Columns: quarter, channel, net_revenue, quarter_share_pct, prev_quarter_revenue, qoq_delta
SELECT 1 AS placeholder;
`,
        solution: md`WITH quarterly_channel AS (
  SELECT
    EXTRACT(QUARTER FROM o.order_ts AT TIME ZONE 'UTC')::int AS quarter,
    o.channel,
    ROUND(SUM(oi.quantity * oi.unit_price * (1 - oi.discount)), 2) AS net_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status = 'delivered'
    AND o.order_ts >= TIMESTAMPTZ '2025-01-01 00:00:00+00'
    AND o.order_ts < TIMESTAMPTZ '2026-01-01 00:00:00+00'
  GROUP BY
    EXTRACT(QUARTER FROM o.order_ts AT TIME ZONE 'UTC')::int,
    o.channel
)
SELECT
  quarter,
  channel,
  net_revenue,
  ROUND(
    100.0 * net_revenue / SUM(net_revenue) OVER (PARTITION BY quarter),
    2
  ) AS quarter_share_pct,
  LAG(net_revenue) OVER (PARTITION BY channel ORDER BY quarter) AS prev_quarter_revenue,
  ROUND(
    net_revenue - LAG(net_revenue) OVER (PARTITION BY channel ORDER BY quarter),
    2
  ) AS qoq_delta
FROM quarterly_channel
ORDER BY quarter ASC, net_revenue DESC, channel ASC;
`,
        hints: [
          'Start with CTE `quarterly_channel` joining `orders o` and `order_items oi`, filtering `o.status = \'delivered\'` and half-open UTC bounds `[2025-01-01, 2026-01-01)`.',
          'Extract `EXTRACT(QUARTER FROM o.order_ts AT TIME ZONE \'UTC\')::int AS quarter` and aggregate `ROUND(SUM(oi.quantity * oi.unit_price * (1 - oi.discount)), 2) AS net_revenue`.',
          'In the outer SELECT, use two different window partitions: `SUM(net_revenue) OVER (PARTITION BY quarter)` for channel share, and `LAG(net_revenue) OVER (PARTITION BY channel ORDER BY quarter)` for prior quarter comparison.',
          'Order by `quarter ASC, net_revenue DESC, channel ASC`.',
        ],
        solutionExplanation: md`This query combines three Phase 5 best practices in one Spark SQL / PostgreSQL pipeline:
1. **Partition-prunable half-open date bounds** (\`>=\` / \`<\`) for a deterministic 2025 backfill.
2. **Pre-aggregation before windowing:** Shrinking thousands of line items down to 12 summary rows (\`4 quarters × 3 channels\`) before applying \`SUM() OVER\` and \`LAG() OVER\` — keeping the window shuffle practically free!
3. **Dual window partitions** (\`PARTITION BY quarter\` vs \`PARTITION BY channel\`) to compute both cross-channel mix and quarter-over-quarter momentum in a single pass.`,
        checks: [
          {
            type: 'resultMatches',
            name: '2025 quarterly channel revenue share and QoQ delta match expected',
            ordered: true,
            expected: md`WITH quarterly_channel AS (
  SELECT
    EXTRACT(QUARTER FROM o.order_ts AT TIME ZONE 'UTC')::int AS quarter,
    o.channel,
    ROUND(SUM(oi.quantity * oi.unit_price * (1 - oi.discount)), 2) AS net_revenue
  FROM orders o
  JOIN order_items oi ON oi.order_id = o.order_id
  WHERE o.status = 'delivered'
    AND o.order_ts >= TIMESTAMPTZ '2025-01-01 00:00:00+00'
    AND o.order_ts < TIMESTAMPTZ '2026-01-01 00:00:00+00'
  GROUP BY
    EXTRACT(QUARTER FROM o.order_ts AT TIME ZONE 'UTC')::int,
    o.channel
)
SELECT
  quarter,
  channel,
  net_revenue,
  ROUND(
    100.0 * net_revenue / SUM(net_revenue) OVER (PARTITION BY quarter),
    2
  ) AS quarter_share_pct,
  LAG(net_revenue) OVER (PARTITION BY channel ORDER BY quarter) AS prev_quarter_revenue,
  ROUND(
    net_revenue - LAG(net_revenue) OVER (PARTITION BY channel ORDER BY quarter),
    2
  ) AS qoq_delta
FROM quarterly_channel
ORDER BY quarter ASC, net_revenue DESC, channel ASC;`,
          },
        ],
      },
    ],
  },
};

export default phase;
