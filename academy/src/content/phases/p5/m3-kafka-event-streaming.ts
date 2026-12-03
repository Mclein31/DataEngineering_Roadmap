import type { Module } from '../../types';
import { md } from './md';

const APACHE = 'Apache Software Foundation';
const CONFLUENT = 'Confluent Inc.';
const REDPANDA = 'Redpanda Data';
const PG = 'PostgreSQL Global Development Group';
const DEBEZIUM = 'Red Hat / Debezium';

export const m3KafkaEventStreaming: Module = {
  id: 'p5-m3-kafka-event-streaming',
  title: 'Apache Kafka & Event Streaming',
  summary:
    'Understand why modern data platforms run on distributed commit logs: topics, partitions, offsets, Kafka 4.x KRaft consensus, consumer groups and lag, delivery semantics, idempotence, Schema Registry with Avro, and lightweight Docker/Redpanda local setup.',
  objectives: [
    'Compare log-based event streaming (Kafka) with traditional message queues (RabbitMQ, SQS) and know when each fits',
    'Explain topics, partitions, offsets, log segments, retention vs log compaction, and why Kafka 4.x replaced ZooKeeper with KRaft',
    'Run a local single-node Kafka 4.x KRaft broker or lightweight Redpanda container safely within an 8 GB RAM laptop budget',
    'Design keyed producers, consumer groups, rebalancing strategies, manual offset commits, and consumer lag monitoring',
    'Implement at-most-once, at-least-once, idempotent producer, and idempotent database sink patterns for effective exactly-once delivery',
    'Enforce schema evolution contracts using Apache Avro, Schema Registry compatibility modes, and Debezium CDC',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p5-kafka-commit-log-architecture',
      title: 'Why event streaming? The commit log, topics, partitions, and KRaft',
      summary:
        'Why Kafka stores events as an immutable append-only log instead of a destructive queue, how partitions and compaction work on disk, how Kafka 4.x removes ZooKeeper with KRaft, and how to run it locally in Docker.',
      minutes: 60,
      tier: 'container',
      objectives: [
        'Explain the architectural difference between a traditional message queue and a distributed append-only commit log',
        'Describe topics, partitions, offsets, log segments, OS page-cache zero-copy reads, retention, and log compaction',
        'Explain how Kafka 4.x KRaft consensus eliminates ZooKeeper via an internal @metadata log',
        'Run a memory-capped single-node Kafka 4.x KRaft container (or Redpanda lightweight alternative) on macOS or Linux',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why event streaming exists (and when NOT to use Kafka)

At Kestrel Goods, every customer checkout triggers four independent downstream systems:
1. **Fraud detection** must score the order within 200 milliseconds.
2. **Warehouse fulfillment** needs to print a shipping label.
3. **Email service** sends the order receipt.
4. **Data lakehouse** ingests every order into Iceberg/Parquet for analytics and ML retraining.

If the checkout service makes four synchronous HTTP calls, a slow analytics endpoint breaks checkout! If instead Kestrel polls PostgreSQL every 15 minutes (\`SELECT * FROM orders WHERE updated_at > ...\`), fraud detection is 15 minutes too late, hard \`DELETE\`s vanish undetected, and analytics queries hammer the production OLTP database.

**Event streaming** solves this by inverting the architecture: producers publish immutable **facts** ("Order #9921 placed for $42.50 at 10:04:12Z") into a durable, shared event bus, and any number of downstream systems read those facts at their own pace.

When should you **not** deploy Kafka?
- **Simple background task queues** (e.g., "resize this uploaded thumbnail once, then forget it"): RabbitMQ, Amazon SQS, or Redis queues are far simpler.
- **Pure nightly batch ETL from a database that does not need real-time reaction:** Direct incremental extraction or CDC into object storage avoids operating a 24/7 broker cluster.
- **Tiny teams without Kafka ops appetite:** Prefer managed streaming (Confluent Cloud, AWS MSK / Kinesis, GCP Pub/Sub) or lightweight Redpanda rather than hand-managing self-hosted JVM brokers.

## Log-based brokers (Kafka) vs traditional message queues (RabbitMQ / SQS)

The single most important conceptual leap in streaming is how **Kafka** differs from a classic queue like **RabbitMQ** or **Amazon SQS**:

| Property | Traditional Queue (RabbitMQ / SQS) | Distributed Commit Log (Apache Kafka) |
|---|---|---|
| **When is a message removed?** | Deleted as soon as a consumer acknowledges (\`ack\`) it | **Retained on disk** for a configured time (e.g., 7 days) or size regardless of reads |
| **Multiple independent consumers** | Needs separate queue copies / fan-out exchanges | Every consumer group tracks its **own offset** over the exact same log — zero extra copies |
| **Replay / backfill** | Impossible once consumed | **Trivial:** reset a consumer group's offset to 0 (or a timestamp) and re-read history |
| **Ordering** | Often broken when multiple workers pull from one queue | **Strictly ordered per partition** |
| **Routing model** | Smart broker (complex exchanges), dumb consumer | **Dumb broker** (sequential disk append), smart consumer (tracks offset & state) |`,
        },
        {
          type: 'text',
          md: md`## Topics, partitions, offsets, and broker disk internals

A Kafka **topic** (such as \`orders\`) is a named logical feed of events. Under the hood, a topic is split into **P physical partitions** (\`orders-0\`, \`orders-1\`, \`orders-2\`, …), spread across broker machines for horizontal parallelism and fault tolerance.

Each partition is an **append-only, immutable sequence of records**. Every record carries a **key** (optional bytes), **value** (payload bytes), **timestamp**, optional **headers**, and a monotonically increasing 64-bit integer **offset** (\`0, 1, 2, 3, ...\`) unique within that partition.

### Why Kafka is astonishingly fast even though it writes to disk

Beginners assume "writing everything to disk" must be slow. Kafka achieves millions of messages/second on modest disks because of two OS-level tricks:
1. **Sequential I/O:** Appending to the end of a file and reading sequentially is orders of magnitude faster than random seeks — and stays hot inside the **Linux OS page cache**.
2. **Zero-Copy (\`sendfile\`):** Instead of copying bytes from disk → OS page cache → JVM user space → socket buffer → NIC, Kafka asks the Linux kernel (\`sendfile\`) to stream bytes **directly from the OS page cache to the network card**, bypassing the JVM heap completely!

On disk, each partition is split into rolling **log segments** (default 1 GB or 7 days):
- \`.log\` — the raw appended record batches.
- \`.index\` — a sparse index mapping logical offsets to physical byte positions in \`.log\` (for O(log N) seeks).
- \`.timeindex\` — a sparse index mapping timestamps to offsets (for "replay from 09:00 UTC").

### Retention vs Log Compaction

Kafka manages disk space with two \`cleanup.policy\` modes:
- **\`delete\` (default):** Drops whole closed log segments older than \`retention.ms\` (default 7 days) or exceeding \`retention.bytes\`. Ideal for append-only event streams like clickstreams or orders.
- **\`compact\` (Log Compaction):** Guarantees Kafka retains **at least the latest value for every non-null key** forever, discarding older superseded offsets for the same key. Deleting a key works by producing a **tombstone** record (\`value = null\`), which consumers see as a delete and the log cleaner removes after \`delete.retention.ms\`. Ideal for changelog topics like \`customer_profiles\` or Kafka's internal \`__consumer_offsets\`.

## Kafka 4.x KRaft consensus: goodbye ZooKeeper

For Kafka's first decade, every cluster required a separate **Apache ZooKeeper** cluster just to elect partition leaders and store topic metadata — doubling operational complexity and capping partition counts.

**Apache Kafka 4.0 permanently removed ZooKeeper.** Modern Kafka runs exclusively in **KRaft (Kafka Raft Metadata Mode)**:
- A dedicated quorum of **Controller** nodes (3 or 5 in production; 1 combined \`broker,controller\` node on your laptop) runs the **Raft consensus algorithm** to elect an Active Controller.
- All cluster metadata (topics, partitions, ISR leaders, ACLs) is stored as an internal replicated Kafka topic (**\`@metadata\`**).
- Follower controllers keep warm in-memory replicas of \`@metadata\`, enabling **sub-second controller failover** and scaling smoothly past a million partitions.

\`\`\`mermaid
flowchart TD
  subgraph KRaft["Kafka 4.x KRaft Quorum (No ZooKeeper)"]
    C1["Active Controller<br/>(@metadata leader)"] <--> C2["Standby Controllers<br/>(Warm Raft Replicas)"]
  end
  subgraph Topic["Topic: orders (Partition 0 Append-Only Log)"]
    L["[off 0] [off 1] [off 2] [off 3] [off 4] [off 5] --->"]
  end
  C1 -. "Metadata updates" .-> Topic
  L --> G1["Group A: fraud-engine<br/>(reading offset 5)"]
  L --> G2["Group B: lakehouse-sink<br/>(reading offset 2)"]
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-kafka-vs-queue',
              prompt:
                'Kestrel Goods needs BOTH a real-time fraud detector AND a data warehouse loader to read the exact same `orders` stream independently — and occasionally replay yesterday’s orders after fixing a bug. Why does Kafka fit better than a plain SQS queue?',
              options: [
                'SQS cannot transmit JSON payloads',
                'Kafka retains records in an append-only log where each consumer group tracks its own offset and can replay historical offsets without deleting messages for other consumers',
                'Kafka does not write to disk',
                'SQS only supports Python 2',
              ],
              answer: 1,
              explanation:
                'A traditional queue deletes messages once acknowledged, preventing replay and requiring separate queue copies for multiple readers. Kafka’s immutable commit log lets independent consumer groups read and rewind the same retained log.',
              tags: ['kafka-fundamentals', 'kafka-commit-log'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-kafka-kraft',
              prompt:
                'How does Apache Kafka 4.x manage cluster metadata (topic configs, partition leaders, ACLs)?',
              options: [
                'Via an external Apache ZooKeeper ensemble',
                'Via KRaft — an internal Raft controller quorum replicating an internal `@metadata` log with zero ZooKeeper',
                'Via a local SQLite file on Broker 0',
                'Via Spark Catalyst Catalog',
              ],
              answer: 1,
              explanation:
                'Kafka 4.0 completely removed ZooKeeper. KRaft manages cluster metadata internally using Raft consensus over the `@metadata` topic.',
              tags: ['kafka-kraft'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Local setup: Kafka 4.x KRaft vs lightweight Redpanda (macOS & Linux)

Running a full 3-broker Kafka + ZooKeeper + Schema Registry stack used to eat 6+ GB of RAM. Today you can run a **$0, single-container** local broker on both **macOS (Apple Silicon)** and **Linux (Ubuntu/Debian)** with strict memory caps so your **8 GB Ryzen 3 laptop** stays snappy.

### Option A — Official Apache Kafka 4.x (pure KRaft, capped at ~1 GB RAM)

Save this as \`docker-compose.kafka.yml\`:

\`\`\`yaml
services:
  kafka:
    image: apache/kafka:latest
    container_name: kestrel-kafka
    ports:
      - "9092:9092"
    mem_limit: 1g
    environment:
      KAFKA_NODE_ID: 1
      KAFKA_PROCESS_ROLES: broker,controller
      KAFKA_LISTENERS: PLAINTEXT://:9092,CONTROLLER://:9093
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://localhost:9092
      KAFKA_CONTROLLER_LISTENER_NAMES: CONTROLLER
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT
      KAFKA_CONTROLLER_QUORUM_VOTERS: 1@localhost:9093
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: 1
      KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: 1
      KAFKA_HEAP_OPTS: "-Xmx512m -Xms256m"
\`\`\`

Start, create a topic, and verify (identical on macOS and Linux with Docker installed):
\`\`\`bash
docker compose -f docker-compose.kafka.yml up -d

# Create a 3-partition topic:
docker exec kestrel-kafka /opt/kafka/bin/kafka-topics.sh \\
  --bootstrap-server localhost:9092 \\
  --create --topic orders --partitions 3 --replication-factor 1

# Teardown cleanly when done to free RAM and disk volumes:
docker compose -f docker-compose.kafka.yml down -v
\`\`\`

### Option B — Redpanda (C++ Kafka-compatible alternative, ~256–350 MB RAM — best for 8 GB laptops!)

**Redpanda** speaks the **exact Kafka wire protocol** (every \`confluent-kafka\`, \`kafka-python\`, and Spark Kafka client works unchanged), requires **zero JVM**, starts in ~2 seconds, and bundles a built-in **Schema Registry** on port \`8081\` inside one tiny container:

\`\`\`bash
# Runs natively on macOS Apple Silicon (arm64) and Linux (x86_64):
docker run -d --name kestrel-redpanda \\
  --memory="512m" --cpus="1" \\
  -p 9092:9092 -p 8081:8081 \\
  redpandadata/redpanda:latest \\
  redpanda start --smp 1 --memory 256M --overprovisioned \\
  --kafka-addr internal://0.0.0.0:29092,external://0.0.0.0:9092 \\
  --advertise-kafka-addr internal://localhost:29092,external://localhost:9092

# Create a 3-partition topic using Redpanda's built-in rpk CLI:
docker exec kestrel-redpanda rpk topic create orders -p 3

# Teardown cleanly:
docker rm -f kestrel-redpanda
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Memory hygiene on an 8 GB Linux laptop',
          md: md`Never run local Spark AND local Kafka Docker containers at maximum memory simultaneously on an 8 GB laptop. Pair **Redpanda (\`--memory 256M\`)** with **PySpark (\`local[2]\`, \`spark.driver.memory=1g\`)** and both fit comfortably in under 2 GB total!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-kafka-compaction-tombstone',
              prompt:
                'In a Kafka topic configured with `cleanup.policy=compact` (such as `customer_profiles`), how do you signal that a key has been deleted?',
              options: [
                'Run an SQL `DELETE` statement on the broker',
                'Publish a tombstone record with that key and a `null` value',
                'Delete the `.log` file manually on disk',
                'Lower `retention.ms` to 1',
              ],
              answer: 1,
              explanation:
                'Because Kafka logs are append-only, deletes in compacted topics are represented by appending a tombstone record (key + `null` value), which notifies downstream consumers and allows the log cleaner to purge the key later.',
              tags: ['kafka-compaction', 'kafka-commit-log'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-kafka-zero-copy',
              prompt:
                'Kafka uses the Linux `sendfile` zero-copy system call to transfer bytes directly from the OS page cache to the network socket without copying payloads through JVM heap space.',
              answer: true,
              explanation:
                'True. Zero-copy avoids redundant kernel-to-user memory copies and JVM garbage collection pressure when serving high-throughput consumer fetches.',
              tags: ['kafka-internals'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-kafka-log-compaction',
            title: 'Simulate a Kafka partition log, offset reads, and compaction',
            difficulty: 'intermediate',
            tags: ['kafka-commit-log', 'kafka-compaction', 'kafka-offsets'],
            prompt: md`Build an in-memory simulation of a single Kafka partition's append-only log and log cleaner:

Implement a class \`PartitionLog\`:
1. \`__init__(self)\` — initializes an empty log starting at \`next_offset = 0\`.
2. \`append(self, key, value)\` — appends a record \`{"offset": offset, "key": key, "value": value}\`, increments \`next_offset\`, and returns the assigned integer \`offset\`.
3. \`read(self, start_offset, max_records=None)\` — returns a list of records in ascending offset order whose \`offset >= start_offset\`. If \`max_records\` is an integer, return at most \`max_records\` records.
4. \`compact(self, drop_tombstones=False)\` — runs **log compaction** in place on the log:
   - Records with \`key is None\` are kept untouched.
   - For non-null keys, keep **only the record with the highest offset** for each key (preserving original ascending offset order!).
   - If \`drop_tombstones=True\`, also remove any surviving record whose \`value is None\` (simulating tombstones aging past \`delete.retention.ms\`).
   - Return the number of records removed by compaction.
   - Note: \`next_offset\` must **never** decrease after compaction (new appends still continue monotonically!).`,
            starter: md`class PartitionLog:
    def __init__(self):
        self._records = []
        self._next_offset = 0

    def append(self, key, value):
        return 0

    def read(self, start_offset, max_records=None):
        return []

    def compact(self, drop_tombstones=False):
        return 0


log = PartitionLog()
for k, v in [("c1", "Berlin"), ("c2", "Paris"), ("c1", "Munich"), ("c2", None)]:
    log.append(k, v)
print("Before compaction:", log.read(0))
print("Removed:", log.compact(drop_tombstones=False))
print("After compaction (tombstones kept):", log.read(0))
`,
            solution: md`class PartitionLog:
    def __init__(self):
        self._records = []
        self._next_offset = 0

    def append(self, key, value):
        offset = self._next_offset
        self._records.append({"offset": offset, "key": key, "value": value})
        self._next_offset += 1
        return offset

    def read(self, start_offset, max_records=None):
        matched = [r for r in self._records if r["offset"] >= start_offset]
        if max_records is not None:
            return matched[:max_records]
        return matched

    def compact(self, drop_tombstones=False):
        latest_offset = {}
        for r in self._records:
            if r["key"] is not None:
                latest_offset[r["key"]] = r["offset"]

        kept = []
        for r in self._records:
            if r["key"] is None:
                kept.append(r)
            elif r["offset"] == latest_offset[r["key"]]:
                if drop_tombstones and r["value"] is None:
                    continue
                kept.append(r)

        removed = len(self._records) - len(kept)
        self._records = kept
        return removed


log = PartitionLog()
for k, v in [("c1", "Berlin"), ("c2", "Paris"), ("c1", "Munich"), ("c2", None)]:
    log.append(k, v)
print("Before compaction:", log.read(0))
print("Removed:", log.compact(drop_tombstones=False))
print("After compaction (tombstones kept):", log.read(0))
`,
            hints: [
              'In `append`, assign `offset = self._next_offset`, append `{"offset": offset, "key": key, "value": value}` to `self._records`, increment `self._next_offset`, and return `offset`.',
              'In `read`, filter `[r for r in self._records if r["offset"] >= start_offset]` and slice `[:max_records]` when `max_records is not None`.',
              'In `compact`, do a first pass recording `latest_offset[r["key"]] = r["offset"]` for every record with `r["key"] is not None` (since offsets increase, the last value seen wins).',
              'In the second pass, keep records where `key is None` OR (`offset == latest_offset[key]` and not (`drop_tombstones` and `value is None`)). Return `old_len - len(kept)`.',
            ],
            solutionExplanation: md`This 35-line class captures three real subtleties of Kafka's log cleaner:

- **Offsets are immutable and monotonic:** Even after compaction removes offset 0 (\`c1 -> Berlin\`) and offset 1 (\`c2 -> Paris\`), offset 2 stays offset 2, and the next appended record gets offset 4 — gaps in offsets are completely normal in compacted topics!
- **Tombstones survive initially:** Setting \`drop_tombstones=False\` keeps \`("c2", None)\` so consumers catching up still learn that \`c2\` was deleted before the cleaner purges the tombstone later (\`drop_tombstones=True\`).
- **Multiple readers:** Calling \`log.read(0)\` and \`log.read(2)\` never mutates or deletes records from the log.`,
            tests: [
              {
                name: 'append assigns monotonic offsets and read supports start_offset and max_records',
                code: md`log = PartitionLog()
assert log.append("c1", "Berlin") == 0
assert log.append("c2", "Paris") == 1
assert log.append("c1", "Munich") == 2
assert [r["offset"] for r in log.read(0)] == [0, 1, 2]
assert [r["offset"] for r in log.read(1, max_records=1)] == [1]
assert log.read(5) == []`,
              },
              {
                name: 'compact keeps latest offset per key and preserves tombstones when drop_tombstones=False',
                code: md`log = PartitionLog()
for k, v in [("c1", "Berlin"), ("c2", "Paris"), ("c1", "Munich"), ("c2", None), (None, "anon")]:
    log.append(k, v)
removed = log.compact(drop_tombstones=False)
assert removed == 2, f"Expected 2 superseded records removed, got {removed}"
got = [(r["offset"], r["key"], r["value"]) for r in log.read(0)]
assert got == [(2, "c1", "Munich"), (3, "c2", None), (4, None, "anon")], f"Unexpected compacted log: {got}"`,
              },
              {
                name: 'compact with drop_tombstones=True purges tombstones without resetting next_offset',
                code: md`log = PartitionLog()
for k, v in [("c1", "a"), ("c2", "b"), ("c2", None)]:
    log.append(k, v)
removed = log.compact(drop_tombstones=True)
assert removed == 2, f"Expected old c2 + tombstone removed (2), got {removed}"
assert [(r["offset"], r["key"], r["value"]) for r in log.read(0)] == [(0, "c1", "a")]
assert log.append("c3", "c") == 3, "next_offset must stay monotonic after compaction"`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

Platform teams split Kafka topics into two clear families: **event topics** (\`orders.placed\`, \`clickstream.raw\`) with \`cleanup.policy=delete\` and 7–30 day retention for streaming pipelines and replays, and **entity changelog topics** (\`customers.state\`, \`products.catalog\`) with \`cleanup.policy=compact\` so any new downstream microservice or Flink/Spark job can bootstrap the latest state of every entity straight from offset 0.`,
        },
      ],
      commonMistakes: [
        'Configuring `KAFKA_ADVERTISED_LISTENERS` with an internal container hostname (`kafka:9092`) and wondering why a Python script on `localhost` cannot connect',
        'Following outdated ZooKeeper Docker Compose tutorials when Kafka 4.x uses pure KRaft',
        'Assuming Kafka guarantees global ordering across an entire multi-partition topic — ordering is ONLY guaranteed within a single partition',
        'Expecting log compaction to drop old keys immediately — compaction runs asynchronously on closed segments, not the active head segment',
      ],
      troubleshooting: [
        {
          problem: 'Docker Kafka container exits immediately with Exit Code 137 on an 8 GB Linux laptop.',
          fix: 'JVM heap exceeded `mem_limit`. Set `KAFKA_HEAP_OPTS: "-Xmx512m -Xms256m"` with `mem_limit: 1g`, or switch to the lighter Redpanda container (`--memory 256M`).',
        },
        {
          problem: 'Python producer hangs on `flush()` when connecting to Docker Kafka.',
          fix: 'Almost always an `ADVERTISED_LISTENERS` mismatch. Ensure external host clients use `PLAINTEXT://localhost:9092` and port `9092:9092` is published.',
        },
      ],
      references: [
        { title: 'Apache Kafka Documentation — Introduction & Architecture', url: 'https://kafka.apache.org/documentation/#intro', publisher: APACHE },
        { title: 'Apache Kafka Documentation — KRaft Mode', url: 'https://kafka.apache.org/documentation/#kraft', publisher: APACHE },
        { title: 'Apache Kafka Documentation — Log Compaction', url: 'https://kafka.apache.org/documentation/#compaction', publisher: APACHE },
        { title: 'Redpanda Quickstart (Docker)', url: 'https://docs.redpanda.com/current/get-started/quick-start/', publisher: REDPANDA },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p5-kafka-producers-consumers-lag',
      title: 'Producers, consumer groups, rebalancing, and consumer lag',
      summary:
        'How Kafka producers batch and partition records for ordering and throughput, how consumer groups scale across partitions, why cooperative rebalancing matters, and how to monitor consumer lag.',
      minutes: 55,
      tier: 'container',
      objectives: [
        'Explain how producers route keyed vs unkeyed messages, batch records with linger.ms/batch.size, and compress payloads',
        'Write production-ready Python producer and manual-commit consumer loops using confluent-kafka',
        'Apply the consumer-group scaling rule (at most one active consumer per partition within a group)',
        'Compare Range, Round-Robin, and Cooperative Sticky partition assignment and measure consumer lag',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Inside a Kafka Producer: partitioning, batching, and ordering

When Kestrel Goods' checkout service produces an event to the \`orders\` topic (say, 6 partitions), three things happen inside the client library before a single byte hits the network:

1. **Serialization:** Converts key and value into raw bytes (JSON UTF-8, Avro, or Protobuf).
2. **Partitioning:**
   - **Key provided (e.g., \`key="customer_482"\`):** Computes \`murmur2(key_bytes) % num_partitions\`. Every event for \`customer_482\` — \`order_placed\`, \`order_paid\`, \`order_shipped\`, \`order_cancelled\` — lands in the **exact same partition**, preserving strict chronological order for that customer!
   - **No key (\`key=None\`):** Modern Kafka uses the **Sticky Partitioner** — it fills a full batch into one partition before switching to the next partition, improving batch compression and cutting broker RPC count compared to old round-robin-per-record.
3. **Batching & Compression (\`RecordAccumulator\`):** Records queue briefly in memory buffers per partition until either \`batch.size\` (default 16 KB) fills up OR \`linger.ms\` elapses (default 0–5 ms; setting \`linger.ms=20\` + \`compression.type=zstd\` or \`lz4\` often boosts throughput 3–5× with tiny latency cost).

> **Ordering trap:** Changing a topic's partition count from 6 to 12 changes \`hash(key) % N\` for almost every key! New events for \`customer_482\` may jump to a different partition and be consumed *before* older events still draining from the original partition. Size keyed topic partitions generously up front!

## Consumer Groups: scaling reads safely

A **Consumer Group** is a team of consumer instances sharing the same \`group.id\` (for example, \`fraud-engine\`). Kafka enforces one golden rule:

> **Within a single consumer group, each partition is assigned to AT MOST ONE consumer at a time.**

Consequences:
- **4 partitions, 2 consumers in group \`fraud-engine\`:** Each consumer reads 2 partitions (2× throughput, strict per-partition order preserved).
- **4 partitions, 4 consumers:** Maximum parallelism — 1 partition per consumer.
- **4 partitions, 6 consumers:** 4 consumers read 1 partition each; **2 consumers sit completely idle** as hot standbys! To scale past 4 consumers, you need more partitions.
- **Multiple independent groups:** Group \`fraud-engine\` and Group \`lakehouse-sink\` BOTH receive every single message independently because each group maintains its own offsets in Kafka's internal \`__consumer_offsets\` topic!

\`\`\`mermaid
flowchart LR
  subgraph Topic["Topic: orders (4 partitions)"]
    P0["Partition 0"]
    P1["Partition 1"]
    P2["Partition 2"]
    P3["Partition 3"]
  end
  subgraph G1["Group: fraud-engine (2 consumers)"]
    C1["Consumer 1"]
    C2["Consumer 2"]
  end
  subgraph G2["Group: warehouse-sync (5 consumers)"]
    W1["Worker 1"]
    W2["Worker 2"]
    W3["Worker 3"]
    W4["Worker 4"]
    W5["Worker 5 (IDLE!)"]
  end
  P0 & P1 --> C1
  P2 & P3 --> C2
  P0 --> W1
  P1 --> W2
  P2 --> W3
  P3 --> W4
\`\`\``,
        },
        {
          type: 'text',
          md: md`## Rebalancing, Offset Commits, and Consumer Lag

Whenever a consumer joins a group, deploys, crashes, or misses its heartbeat (\`session.timeout.ms\` / \`max.poll.interval.ms\`), Kafka triggers a **rebalance** to redistribute partitions:

- **Eager Rebalance (legacy):** Every consumer pauses, revokes **all** partitions (stop-the-world pause!), rejoins, and receives a fresh assignment. On large groups this causes lag spikes.
- **Cooperative Sticky Rebalance (\`CooperativeStickyAssignor\`, default/recommended in modern Kafka):** Moves **only** the minimal set of partitions that must change owners while all other partitions keep streaming uninterrupted!

### Offset commits & \`auto.offset.reset\`

Each consumer periodically commits the **next offset to read** (\`last_processed_offset + 1\`) to \`__consumer_offsets\`:
- \`enable.auto.commit=True\` (default, every 5 s): Convenient for toy scripts, **dangerous in production** — a background timer can commit offset 500 *before* your code finishes writing record 495 to PostgreSQL!
- \`enable.auto.commit=False\` (manual commit): You process and persist the batch first, *then* call \`consumer.commit()\` — guaranteeing **at-least-once** delivery.
- \`auto.offset.reset\`: Only applies when a group has **no** committed offset yet (brand-new group) or its committed offset aged out of retention: \`earliest\` reads from the oldest retained record; \`latest\` skips history and reads only newly arriving messages.

### Consumer Lag: your #1 streaming health metric

\`\`\`text
partition_lag = log_end_offset - committed_offset
total_group_lag = sum(partition_lag across all partitions)
\`\`\`

If \`orders-0\` is at Log-End-Offset (LEO) 10,500 and \`fraud-engine\` has committed offset 10,000, the lag is **500 messages**. Brief lag spikes during traffic bursts are normal if they drain back down; **monotonically growing lag** means your consumer throughput is lower than your producer rate (time to optimize consumer processing, add consumers up to \`P\`, or investigate a poison-pill retry loop).

### Inspecting lag and rewinding offsets from the CLI

During a live incident you rarely wait for a UI dashboard — inspect consumer group lag directly from the terminal (works inside your local Docker container or against production brokers):

\`\`\`bash
# Official Kafka CLI:
docker exec kestrel-kafka /opt/kafka/bin/kafka-consumer-groups.sh \\
  --bootstrap-server localhost:9092 \\
  --describe --group kestrel-analytics-loader

# Sample output:
# GROUP                     TOPIC   PARTITION  CURRENT-OFFSET  LOG-END-OFFSET  LAG
# kestrel-analytics-loader  orders  0          1000            1000            0
# kestrel-analytics-loader  orders  1          800             950             150
# kestrel-analytics-loader  orders  2          0               1200            1200

# Redpanda equivalent (faster, single binary):
docker exec kestrel-redpanda rpk group describe kestrel-analytics-loader
\`\`\`

Need to **replay** yesterday's events after fixing a bug in your consumer? Stop all consumer instances in that group first (Kafka forbids resetting offsets while active members hold partitions!), then run:

\`\`\`bash
docker exec kestrel-kafka /opt/kafka/bin/kafka-consumer-groups.sh \\
  --bootstrap-server localhost:9092 \\
  --group kestrel-analytics-loader --topic orders \\
  --reset-offsets --to-datetime 2026-06-01T00:00:00.000Z --execute
\`\`\`

### Producer throughput vs latency knobs

| Config | Default | Tuning direction for high-throughput analytics | Trade-off |
|---|---|---|---|
| \`linger.ms\` | \`0\`–\`5\` ms | Set \`20\`–\`50\` ms | Waits briefly to fill bigger batches — huge broker CPU & network savings |
| \`batch.size\` | \`16 KB\` | Raise to \`64 KB\`–\`128 KB\` | Better compression ratio per batch; slightly more client buffer RAM |
| \`compression.type\` | \`none\` | Set \`zstd\` or \`lz4\` | Shrinks JSON/text payloads 3–6× on the wire and on broker disks |
| \`max.in.flight.requests.per.connection\` | \`5\` | Keep \`<= 5\` with \`enable.idempotence=true\` | Preserves strict per-partition ordering even when retries occur |

### Python client examples (\`confluent-kafka\`)

Install in your local venv: \`pip install confluent-kafka\` (works seamlessly against both local Kafka KRaft and Redpanda on \`localhost:9092\`).

\`\`\`python
# Producer (idempotent, batched, compressed)
import json
from confluent_kafka import Producer

producer = Producer({
    "bootstrap.servers": "localhost:9092",
    "acks": "all",
    "enable.idempotence": True,
    "compression.type": "zstd",
    "linger.ms": 20,
})

def on_delivery(err, msg):
    if err:
        print(f"Delivery failed: {err}")

event = {"order_id": 9921, "customer_id": "cust_482", "amount": 42.50}
producer.produce(
    topic="orders",
    key=event["customer_id"].encode("utf-8"),
    value=json.dumps(event).encode("utf-8"),
    on_delivery=on_delivery,
)
producer.flush()
\`\`\`

\`\`\`python
# Consumer (manual offset commit after processing)
from confluent_kafka import Consumer

consumer = Consumer({
    "bootstrap.servers": "localhost:9092",
    "group.id": "kestrel-analytics-loader",
    "auto.offset.reset": "earliest",
    "enable.auto.commit": False,
    "partition.assignment.strategy": "cooperative-sticky",
})
consumer.subscribe(["orders"])

try:
    while True:
        msg = consumer.poll(timeout=1.0)
        if msg is None:
            continue
        if msg.error():
            raise RuntimeError(msg.error())
        # 1. Process and persist to sink first
        process_order(msg.value())
        # 2. Commit offset ONLY after durable write succeeds
        consumer.commit(message=msg, asynchronous=False)
finally:
    consumer.close()
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-kafka-group-idle',
              prompt:
                'Topic `orders` has 6 partitions. Consumer group `billing-workers` scales up from 6 consumers to 10 consumers during a Black Friday traffic spike. What happens?',
              options: [
                'All 10 consumers share the 6 partitions simultaneously for 1.67× speed',
                '6 consumers read 1 partition each, and 4 consumers sit completely idle',
                'Kafka automatically increases the topic to 10 partitions',
                'The oldest 4 consumers are terminated with an error',
              ],
              answer: 1,
              explanation:
                'Within a consumer group, each partition can be assigned to at most one active consumer. Any consumers beyond the partition count sit idle as standbys.',
              tags: ['kafka-consumer-groups', 'kafka-partitions'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-kafka-auto-commit',
              prompt:
                'Why do production data pipelines typically set `enable.auto.commit = False`?',
              options: [
                'Auto-commit disables compression',
                'Auto-commit may commit an offset before downstream processing finishes, causing silent data loss if the consumer crashes mid-batch',
                'Auto-commit causes Kafka to delete the topic',
                'Auto-commit only works with ZooKeeper',
              ],
              answer: 1,
              explanation:
                'With timer-based auto-commit, the client can commit an offset for a polled message that has not yet been written to the database; a crash then skips that message forever.',
              tags: ['kafka-offsets', 'kafka-delivery-semantics'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Common mistake: forgetting `max.poll.interval.ms` on slow batches',
          md: md`If a consumer polls 500 messages and takes 6 minutes to write them to a slow API while \`max.poll.interval.ms\` is 5 minutes (default), the broker assumes the consumer is dead, kicks it out of the group, triggers a **rebalance storm**, and hands those 500 messages to another consumer — creating infinite duplicate loops! Fix by lowering \`max.poll.records\` or raising \`max.poll.interval.ms\`.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'fill',
              id: 'p5-q-kafka-lag-formula',
              prompt:
                'Partition 2 has a log-end offset of 14,250 and consumer group `lakehouse-sink` has committed offset 13,800. The consumer lag on Partition 2 is ___ messages.',
              answers: [['450']],
              explanation: 'Consumer lag = log_end_offset - committed_offset = 14,250 - 13,800 = 450.',
              tags: ['kafka-lag', 'kafka-offsets'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-kafka-cooperative-rebalance',
              prompt:
                'Cooperative Sticky rebalancing avoids stop-the-world pauses by revoking and reassigning only the partitions that actually need to move between consumers.',
              answer: true,
              explanation:
                'True. Unlike legacy eager rebalancing (which revokes every partition in the group at once), cooperative sticky rebalancing moves only the necessary partitions incrementally.',
              tags: ['kafka-consumer-groups'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-kafka-consumer-group',
            title: 'Simulate consumer group assignment, offset commits, and lag',
            difficulty: 'intermediate',
            tags: ['kafka-consumer-groups', 'kafka-offsets', 'kafka-lag'],
            prompt: md`Build the core coordination mechanics of a Kafka consumer group in Python:

1. \`assign_round_robin(num_partitions, consumers)\`:
   - \`consumers\` is a list of consumer IDs (sort them lexicographically first; return \`{}\` if \`consumers\` is empty).
   - Assign partitions \`0 .. num_partitions - 1\` round-robin to the sorted consumers: partition \`p\` goes to \`sorted_consumers[p % len(sorted_consumers)]\`.
   - Return \`{consumer_id: [assigned_partitions]}\` (include idle consumers with \`[]\` if \`len(consumers) > num_partitions\`).

2. \`assign_range(num_partitions, consumers)\`:
   - Mirrors Kafka's \`RangeAssignor\`: sort \`consumers\` lexicographically (return \`{}\` if empty).
   - Let \`n = len(sorted_consumers)\`, \`base = num_partitions // n\`, \`extra = num_partitions % n\`.
   - The first \`extra\` consumers receive \`base + 1\` contiguous partitions each; the remaining consumers receive \`base\` contiguous partitions each (or \`[]\` if \`base == 0\`).
   - Example: \`assign_range(5, ["c1", "c2"])\` → \`{"c1": [0, 1, 2], "c2": [3, 4]}\`.

3. \`compute_lag(log_end_offsets, committed_offsets)\`:
   - \`log_end_offsets\` is \`{partition_id: leo}\`.
   - \`committed_offsets\` is \`{partition_id: committed}\` (if a partition has no committed offset yet, treat its committed offset as \`0\`).
   - Return \`{"per_partition": {p: max(0, leo - committed)}, "total_lag": sum_of_lags, "max_lag_partition": partition_with_highest_lag_or_None}\` (break ties by lowest partition ID; return \`None\` if \`log_end_offsets\` is empty).`,
            starter: md`def assign_round_robin(num_partitions, consumers):
    return {}


def assign_range(num_partitions, consumers):
    return {}


def compute_lag(log_end_offsets, committed_offsets):
    return {"per_partition": {}, "total_lag": 0, "max_lag_partition": None}


print("Round-robin:", assign_round_robin(5, ["c2", "c1"]))
print("Range:", assign_range(5, ["c2", "c1"]))
print("Lag:", compute_lag({0: 1000, 1: 950, 2: 1200}, {0: 1000, 1: 800}))
`,
            solution: md`def assign_round_robin(num_partitions, consumers):
    if not consumers:
        return {}
    ordered = sorted(consumers)
    assignment = {c: [] for c in ordered}
    for p in range(num_partitions):
        assignment[ordered[p % len(ordered)]].append(p)
    return assignment


def assign_range(num_partitions, consumers):
    if not consumers:
        return {}
    ordered = sorted(consumers)
    n = len(ordered)
    base, extra = divmod(num_partitions, n)
    assignment = {}
    cursor = 0
    for idx, c in enumerate(ordered):
        count = base + (1 if idx < extra else 0)
        assignment[c] = list(range(cursor, cursor + count))
        cursor += count
    return assignment


def compute_lag(log_end_offsets, committed_offsets):
    if not log_end_offsets:
        return {"per_partition": {}, "total_lag": 0, "max_lag_partition": None}
    per_part = {}
    for p in sorted(log_end_offsets):
        leo = log_end_offsets[p]
        committed = committed_offsets.get(p, 0)
        per_part[p] = max(0, leo - committed)
    total_lag = sum(per_part.values())
    max_part = min(per_part, key=lambda p: (-per_part[p], p))
    return {
        "per_partition": per_part,
        "total_lag": total_lag,
        "max_lag_partition": max_part,
    }


print("Round-robin:", assign_round_robin(5, ["c2", "c1"]))
print("Range:", assign_range(5, ["c2", "c1"]))
print("Lag:", compute_lag({0: 1000, 1: 950, 2: 1200}, {0: 1000, 1: 800}))
`,
            hints: [
              'In both assignors, return `{}` if `not consumers`, otherwise start with `ordered = sorted(consumers)`.',
              'For `assign_round_robin`, initialize `{c: [] for c in ordered}` so idle consumers still appear with `[]`, then loop `p` from `0` to `num_partitions - 1`.',
              'For `assign_range`, use `base, extra = divmod(num_partitions, len(ordered))` and advance a `cursor` by `base + (1 if idx < extra else 0)` for each consumer.',
              'For `compute_lag`, default missing committed offsets to `0` (`committed_offsets.get(p, 0)`), clamp `max(0, leo - committed)`, and pick `max_lag_partition` breaking ties by lowest partition ID.',
            ],
            solutionExplanation: md`- **Range vs Round-Robin:** Notice that \`RangeAssignor\` gives contiguous slices (\`c1: [0,1,2]\`, \`c2: [3,4]\`), which is great for co-partitioned joins across two topics, while \`RoundRobin\` spreads partitions across consumers evenly even across multiple subscribed topics.
- **Idle consumers:** Passing 4 consumers for 2 partitions assigns \`[0]\`, \`[1]\`, \`[]\`, \`[]\` — making Kafka's "never more active consumers than partitions" invariant visible immediately.
- **Lag triage:** In \`compute_lag({0: 1000, 1: 950, 2: 1200}, {0: 1000, 1: 800})\`, Partition 2 has never committed (lag 1,200), Partition 1 lags by 150, and Partition 0 is caught up (lag 0) — immediately pinpointing which partition/worker is stuck.`,
            tests: [
              {
                name: 'assign_round_robin distributes evenly and leaves extra consumers idle',
                code: md`assert assign_round_robin(5, ["c2", "c1"]) == {"c1": [0, 2, 4], "c2": [1, 3]}
assert assign_round_robin(2, ["c3", "c1", "c2"]) == {"c1": [0], "c2": [1], "c3": []}
assert assign_round_robin(4, []) == {}`,
              },
              {
                name: 'assign_range gives contiguous slices with remainders to first consumers',
                code: md`assert assign_range(5, ["c2", "c1"]) == {"c1": [0, 1, 2], "c2": [3, 4]}
assert assign_range(2, ["c3", "c1", "c2"]) == {"c1": [0], "c2": [1], "c3": []}
assert assign_range(6, ["a", "b", "c"]) == {"a": [0, 1], "b": [2, 3], "c": [4, 5]}
assert assign_range(3, []) == {}`,
              },
              {
                name: 'compute_lag handles missing commits, clamping, and tie-breaking',
                code: md`res = compute_lag({0: 1000, 1: 950, 2: 1200}, {0: 1000, 1: 800})
assert res == {"per_partition": {0: 0, 1: 150, 2: 1200}, "total_lag": 1350, "max_lag_partition": 2}, f"Got {res}"
tie = compute_lag({0: 50, 1: 100, 2: 100}, {0: 50, 1: 50, 2: 50})
assert tie["max_lag_partition"] == 1 and tie["total_lag"] == 100
clamped = compute_lag({0: 10}, {0: 15})
assert clamped == {"per_partition": {0: 0}, "total_lag": 0, "max_lag_partition": 0}
assert compute_lag({}, {}) == {"per_partition": {}, "total_lag": 0, "max_lag_partition": None}`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

Every production Kafka team alerts on **consumer lag** (via Prometheus/Grafana exporters or \`kafka-consumer-groups.sh --describe\`), not just CPU usage. When Kestrel Goods runs a flash sale, checking \`max_lag_partition\` reveals immediately whether lag is uniform across all partitions (need more consumer pods up to \`P\`) or concentrated on one single partition (hot partition key skew!).`,
        },
        // p5-extra-marker-p5-kafka-producers-consumers-lag
        {
          type: 'text',
          md: md`## Kafka 4.0 and the new consumer rebalance protocol (KIP-848)

Everything above describes the **classic** group protocol, where one consumer in the group (the *group leader*) computes the partition assignment on the client side. Every membership change (a pod restarts, a deploy rolls) triggers a rebalance in which, under the default *eager* strategy, **all consumers revoke all partitions, stop processing, rejoin and wait** for a new assignment. This is the "stop-the-world" pause behind many lag spikes during deployments.

Apache Kafka 4.0 made the redesigned protocol from **KIP-848** generally available. Differences that matter to you:

| | Classic protocol | KIP-848 (\`group.protocol=consumer\`) |
|---|---|---|
| Who computes assignment | a client (group leader) | the **broker-side group coordinator** |
| Synchronisation | global barrier: everyone waits for everyone | none; members move independently via heartbeats |
| On a membership change | stop-the-world (eager) or two-phase (cooperative) | only the affected partitions move; others keep processing |
| Assignor | \`partition.assignment.strategy\` on each client | \`group.remote.assignor\` (server-side \`uniform\` or \`range\`) |
| Session liveness | \`session.timeout.ms\`, \`heartbeat.interval.ms\` on the client | configured on the broker/group (\`group.consumer.session.timeout.ms\` etc.) |

Enabling it for a Python (\`confluent-kafka\`) consumer is a configuration change, not a code change:

\`\`\`python
consumer = Consumer({
    "bootstrap.servers": "localhost:9092",
    "group.id": "orders-enricher",
    "group.protocol": "consumer",      # opt in to KIP-848 (requires a 4.0+ broker and a supporting client)
    "auto.offset.reset": "earliest",
    "enable.auto.commit": False,
})
\`\`\`

Two practical caveats. First, *client support lags the broker*: check that your client library version implements the new protocol before assuming the setting does anything. Second, the new protocol removes client-side assignors, so a custom \`partition.assignment.strategy\` stops applying. Teams with exotic assignment logic (rack-aware or sticky-by-tenant) must re-evaluate their needs or stay on the classic protocol, which Kafka 4.x still supports.

### What to do on your team

For a new service on a 4.x cluster, use the new protocol and **static membership** (\`group.instance.id\`) so a quick pod restart does not even trigger reassignment. For an older fleet, the sensible upgrade path is: upgrade brokers (KRaft-only, ZooKeeper is gone in 4.0), upgrade client libraries, flip \`group.protocol\` consumer group by consumer group, and compare rebalance duration and lag during the next deployment. The metric to watch is time spent with *no partitions assigned*: under KIP-848 it should approach zero.

> **Remember what rebalancing does not fix.** If processing one batch takes longer than \`max.poll.interval.ms\`, the consumer is still evicted from the group under any protocol. The new protocol shortens pauses; it does not make slow handlers fast.`,
        },
        {
          type: 'quiz',
          questions: [
            {"kind": "mcq", "id": "p5-cons-q-extra1", "prompt": "With Kafka 4.0 and `group.protocol=consumer` (KIP-848), who computes partition assignments?", "options": ["The group leader client", "The broker-side group coordinator", "ZooKeeper", "The producer"], "answer": 1, "explanation": "KIP-848 moves assignment to the broker coordinator and removes the global synchronisation barrier, so only affected partitions are reassigned.", "tags": ["kafka-rebalancing", "kip-848"]},
            {"kind": "mcq", "id": "p5-cons-q-extra2", "prompt": "Why is static membership (`group.instance.id`) still useful?", "options": ["It disables offset commits", "A restarted pod with the same id can rejoin without triggering a rebalance", "It removes the need for partitions", "It raises producer throughput"], "answer": 1, "explanation": "A known instance id lets the coordinator hold its partitions through a brief restart instead of reassigning them.", "tags": ["kafka-rebalancing"]}
          ],
        },
      ],
      commonMistakes: [
        'Increasing a keyed topic’s partition count in production without planning for temporary out-of-order delivery per key',
        'Adding more consumer instances than topic partitions and expecting throughput to increase',
        'Leaving `enable.auto.commit=True` when writing to external databases, silently losing events on crash',
        'Ignoring single-partition lag spikes hidden inside an "acceptable" average lag chart',
      ],
      troubleshooting: [
        {
          problem: 'A consumer group keeps rebalancing every few minutes and re-reading the same batch.',
          fix: 'Processing a polled batch took longer than `max.poll.interval.ms`. Reduce `max.poll.records`, optimize batch DB writes (bulk insert instead of row-by-row), or increase `max.poll.interval.ms`.',
        },
        {
          problem: 'A brand-new consumer group starts up and receives 0 messages even though the topic has 10,000 events.',
          fix: 'Check `auto.offset.reset`. The default in many clients is `latest`, which skips existing messages. Set `auto.offset.reset = "earliest"` to read from the beginning.',
        },
      ],
      references: [
        { title: 'Apache Kafka Documentation — Producer Configs', url: 'https://kafka.apache.org/documentation/#producerconfigs', publisher: APACHE },
        { title: 'Apache Kafka Documentation — Consumer Configs', url: 'https://kafka.apache.org/documentation/#consumerconfigs', publisher: APACHE },
        { title: 'confluent-kafka-python Documentation', url: 'https://docs.confluent.io/platform/current/clients/confluent-kafka-python/html/index.html', publisher: CONFLUENT },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p5-kafka-delivery-semantics-idempotence',
      title: 'Delivery semantics, idempotent producers, and safe sinks',
      summary:
        'Master durability (acks and min.insync.replicas), the three delivery guarantees (at-most-once, at-least-once, exactly-once), broker-side producer idempotence, and idempotent database sinks.',
      minutes: 60,
      tier: 'container',
      objectives: [
        'Configure replication.factor, acks=all, and min.insync.replicas together to prevent acknowledged data loss',
        'Explain the failure window that separates at-most-once, at-least-once, and exactly-once semantics',
        'Explain how Kafka’s idempotent producer uses Producer IDs (PID) and sequence numbers to deduplicate retries',
        'Implement an idempotent PostgreSQL sink that safely handles duplicate and out-of-order event replays',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Producer durability: why \`acks=all\` alone is not enough

Remember leader–follower replication from Module 1: each Kafka partition has one **leader** broker and \`replication.factor - 1\` **follower** replicas. The replicas currently caught up with the leader form the **In-Sync Replica set (ISR)**.

A producer chooses when the broker should reply "write succeeded" via \`acks\`:
- **\`acks=0\` (fire and forget):** Producer does not wait for any broker reply. Highest throughput, **data loss guaranteed** on network blips or broker crashes. Acceptable only for expendable metrics/telemetry.
- **\`acks=1\` (leader only):** Leader appends to its local log and replies immediately. If the leader dies *before* followers copy the record, the acknowledged message is **lost**!
- **\`acks=all\` (or \`-1\`, full ISR quorum):** Leader waits until **every replica in the current ISR** has appended the record.

Here is the subtle production trap: suppose \`replication.factor=3\`, \`acks=all\`, and two brokers crash — leaving **only the leader (1 replica)** inside the ISR. With the default \`min.insync.replicas=1\`, \`acks=all\` happily accepts writes to that single surviving broker! If that broker then loses its disk, acknowledged orders vanish.

**The production durability recipe:**
\`\`\`text
replication.factor = 3
min.insync.replicas = 2   (topic/broker setting)
acks = all                (producer setting)
enable.idempotence = true (producer setting — default true in Kafka 3.0+ / 4.x!)
\`\`\`
Now the cluster survives 1 broker outage cleanly, and if 2 brokers go down it refuses writes (\`NotEnoughReplicasException\`) rather than risking silent loss — a textbook **CP** choice!

## Idempotent Producers: eliminating retry duplicates

Even with \`acks=all\`, networks drop packets. Suppose Kestrel's producer sends Order #9921 to Broker 1. Broker 1 writes it to offset 42 and replicates it to followers — then the network drops the \`ACK\` response on the way back! The producer times out and retries. Without idempotence, Broker 1 appends Order #9921 **a second time** at offset 43!

With **\`enable.idempotence=true\`** (enabled by default in Kafka 3.0+ and 4.0):
1. On startup, the broker assigns the producer a unique **Producer ID (PID)**.
2. For each partition, the producer stamps every batch with a monotonically increasing **sequence number** (\`0, 1, 2, ...\`).
3. The broker tracks the last accepted sequence number per \`(PID, partition)\`:
   - \`seq == last_seq + 1\`: **Accept**, append to log, advance \`last_seq\`.
   - \`seq <= last_seq\`: **Duplicate retry!** Do **not** append again; simply reply \`ACK\` with the original offset so the producer moves on!
   - \`seq > last_seq + 1\`: **Gap detected** (lost batch) → reject with \`OutOfOrderSequenceException\`.`,
        },
        {
          type: 'text',
          md: md`## The three delivery guarantees (and the end-to-end reality)

Now look at the **consumer** side — where crashes happen between reading a message, writing to a database, and committing the Kafka offset:

| Semantic | Offset commit timing | Crash right between step 1 & step 2 | Risk | Typical use |
|---|---|---|---|---|
| **At-Most-Once** | Commit **before** processing | Crash after commit, before DB write | **Message lost**, never duplicated | Real-time page-view counters where occasional drops are fine |
| **At-Least-Once** (most common) | Commit **after** processing | Crash after DB write, before commit → replays on restart | **Duplicate possible**, zero loss | Nearly all analytics & business pipelines (paired with idempotent sinks!) |
| **Exactly-Once (EOS)** | Atomic transaction across offsets + output | Neither lost nor duplicated | Higher latency & complexity | Kafka-to-Kafka transforms (\`transactional.id\`, \`read_committed\`) or atomic sinks |

\`\`\`mermaid
sequenceDiagram
  participant K as Kafka Partition
  participant C as Consumer
  participant DB as PostgreSQL Sink
  Note over K,DB: At-Least-Once + Idempotent Sink = Effective Exactly-Once
  K->>C: Poll event_id="evt-99" (offset 42)
  C->>DB: INSERT ... ON CONFLICT (event_id) DO NOTHING
  DB-->>C: Committed!
  Note over C: CRASH before committing offset 42!
  K->>C: Restart -> Re-delivers offset 42 ("evt-99")
  C->>DB: INSERT ... ON CONFLICT (event_id) DO NOTHING
  DB-->>C: Duplicate safely absorbed (0 extra rows)
  C->>K: Commit offset 43
\`\`\`

### Kafka Transactions (Kafka-to-Kafka Exactly-Once)

When a stream processor reads from Kafka topic \`orders.raw\`, transforms/enriches the event, and writes to Kafka topic \`orders.validated\`, Kafka's **Transactional API** wraps both the produced output record AND the consumer's offset commit into a **single two-phase atomic commit**:

\`\`\`python
from confluent_kafka import Producer, Consumer

tx_producer = Producer({
    "bootstrap.servers": "localhost:9092",
    "transactional.id": "kestrel-order-enricher-0",  # enables EOS + fencing old zombies
    "acks": "all",
    "enable.idempotence": True,
})
tx_producer.init_transactions()

# Downstream consumers MUST set isolation.level="read_committed" to hide aborted batches!
tx_producer.begin_transaction()
try:
    tx_producer.produce("orders.validated", key=msg.key(), value=enriched_bytes)
    tx_producer.send_offsets_to_transaction(
        positions=consumer.position(consumer.assignment()),
        group_metadata=consumer.consumer_group_metadata(),
    )
    tx_producer.commit_transaction()
except Exception:
    tx_producer.abort_transaction()
    raise
\`\`\`

Notice the \`transactional.id\` bonus: **zombie fencing**. If an old network-partitioned consumer wakes up and tries to commit stale batches, Kafka bumps the producer **epoch** and immediately rejects the zombie with \`ProducerFencedException\`!

### Effective Exactly-Once into external databases (the industry workhorse)

Kafka Transactions (\`init_transactions\`, \`begin_transaction\`, \`send_offsets_to_transaction\`, \`commit_transaction\`) give true **Kafka-to-Kafka** exactly-once semantics (consumers set \`isolation.level=read_committed\`). However, Kafka transactions **cannot** span an external database like PostgreSQL or an HTTP API.

In real companies, **90% of Kafka-to-Database pipelines achieve effective exactly-once** by combining:
1. **Idempotent producer** (\`acks=all\`, \`enable.idempotence=true\`),
2. **At-least-once consumer** (\`enable.auto.commit=False\`, commit *after* DB commit), and
3. **Idempotent sink** in the database — enforcing a natural \`PRIMARY KEY\` / \`UNIQUE\` constraint on \`event_id\` using \`INSERT ... ON CONFLICT (event_id) DO NOTHING\` (or conditional \`DO UPDATE ... WHERE EXCLUDED.event_ts >= target.event_ts\` so a stale replay never overwrites a newer status!).

And on the upstream side (writing to PostgreSQL AND publishing to Kafka atomically), teams use the **Transactional Outbox pattern**: write the business row and an \`outbox_events\` row inside the **same** PostgreSQL transaction, then let Debezium CDC (Lesson 4) tail the \`outbox_events\` table into Kafka.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-kafka-acks-min-isr',
              prompt:
                'A Kafka topic has `replication.factor=3`, `min.insync.replicas=2`, and a producer sends with `acks=all`. Two of the three brokers crash, leaving only the leader alive. What happens to new writes?',
              options: [
                'Writes succeed silently on the leader',
                'Writes are rejected with `NotEnoughReplicasException` to protect durability',
                'Kafka automatically switches the producer to `acks=0`',
                'Messages are queued in ZooKeeper',
              ],
              answer: 1,
              explanation:
                'Because only 1 replica is in-sync (below `min.insync.replicas=2`), Kafka refuses writes with `acks=all` rather than risking acknowledging data stored on a single surviving broker.',
              tags: ['kafka-replication', 'kafka-delivery-semantics'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-kafka-eos-external-db',
              prompt:
                'How does a data team reliably achieve effective exactly-once results when streaming Kafka events into PostgreSQL?',
              options: [
                'Use `acks=0` and `enable.auto.commit=True`',
                'Commit Kafka offsets BEFORE inserting into PostgreSQL',
                'Use at-least-once manual commits AFTER the PostgreSQL transaction, combined with an idempotent upsert (`ON CONFLICT` on a unique event/entity key)',
                'Use only 1 partition on the topic',
              ],
              answer: 2,
              explanation:
                'Committing after DB write prevents data loss (at-least-once), and an idempotent primary/unique key constraint absorbs any duplicate replayed after a crash before commit.',
              tags: ['kafka-delivery-semantics', 'streaming-exactly-once'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-kafka-idempotent-producer',
            title: 'Simulate Kafka broker idempotent deduplication',
            difficulty: 'intermediate',
            tags: ['kafka-idempotence', 'kafka-delivery-semantics'],
            prompt: md`Implement the broker-side deduplication engine that powers Kafka's \`enable.idempotence=true\`!

Write a class \`IdempotentBroker\`:
1. \`__init__(self)\`:
   - Maintains appended partition logs \`self.logs\` (\`dict[int, list[dict]]\`) and \`self.last_seq\` (\`dict[tuple[str, int], int]\`) mapping \`(producer_id, partition) -> last_accepted_seq\`.
2. \`produce(self, producer_id, partition, seq, payload)\`:
   - Look up \`expected = self.last_seq.get((producer_id, partition), -1) + 1\`.
   - **Case 1 (\`seq == expected\`):** Append \`{"offset": offset, "producer_id": producer_id, "seq": seq, "payload": payload}\` to \`self.logs[partition]\` (where \`offset\` is the 0-based index in that partition's log), update \`self.last_seq[(producer_id, partition)] = seq\`, and return \`("ACCEPTED", offset)\`.
   - **Case 2 (\`seq < expected\`):** Duplicate network retry! Do **not** append a duplicate record. Look up the original offset for \`(producer_id, partition, seq)\` and return \`("DUPLICATE", original_offset)\`.
   - **Case 3 (\`seq > expected\`):** Sequence gap! Raise \`ValueError(f"OutOfOrderSequence: expected {expected}, got {seq}")\`.

Verify that normal sends advance offsets, retried sends return \`("DUPLICATE", original_offset)\` without duplicating log entries, and missing sequence numbers raise \`ValueError\`.`,
            starter: md`class IdempotentBroker:
    def __init__(self):
        self.logs = {}
        self.last_seq = {}

    def produce(self, producer_id, partition, seq, payload):
        return ("ACCEPTED", 0)


broker = IdempotentBroker()
print(broker.produce("pid-1", 0, 0, "order-101"))
print(broker.produce("pid-1", 0, 0, "order-101"))  # retry after dropped ACK
print(broker.produce("pid-1", 0, 1, "order-102"))
`,
            solution: md`class IdempotentBroker:
    def __init__(self):
        self.logs = {}
        self.last_seq = {}
        self._offsets = {}

    def produce(self, producer_id, partition, seq, payload):
        key = (producer_id, partition)
        expected = self.last_seq.get(key, -1) + 1

        if seq == expected:
            part_log = self.logs.setdefault(partition, [])
            offset = len(part_log)
            part_log.append({
                "offset": offset,
                "producer_id": producer_id,
                "seq": seq,
                "payload": payload,
            })
            self.last_seq[key] = seq
            self._offsets[(producer_id, partition, seq)] = offset
            return ("ACCEPTED", offset)

        if seq < expected:
            orig_offset = self._offsets.get((producer_id, partition, seq))
            return ("DUPLICATE", orig_offset)

        raise ValueError(f"OutOfOrderSequence: expected {expected}, got {seq}")


broker = IdempotentBroker()
print(broker.produce("pid-1", 0, 0, "order-101"))
print(broker.produce("pid-1", 0, 0, "order-101"))  # retry after dropped ACK
print(broker.produce("pid-1", 0, 1, "order-102"))
`,
            hints: [
              'Track sequence numbers per `(producer_id, partition)` pair, starting with `last_seq = -1` so the first expected `seq` is `0`.',
              'Keep an additional dict `self._offsets[(producer_id, partition, seq)] = offset` whenever a record is accepted so duplicate retries can return the exact original offset.',
              'If `seq == expected`, append to `self.logs.setdefault(partition, [])`, update `last_seq` and `_offsets`, and return `("ACCEPTED", offset)`.',
              'If `seq < expected`, return `("DUPLICATE", original_offset)` without modifying the log; if `seq > expected`, raise `ValueError`.',
            ],
            solutionExplanation: md`Kafka's idempotent producer prevents duplicate log writes caused by network timeouts using **zero coordination across partitions** — each partition leader simply maintains a tiny in-memory map of \`(PID -> last_seq)\`:

- Different producers (\`pid-1\`, \`pid-2\`) and different partitions (\`0\`, \`1\`) track sequence numbers completely independently.
- Retrying \`seq=0\` returns \`("DUPLICATE", 0)\` cleanly so the producer believes the write succeeded and moves on to \`seq=1\`.
- Skipping straight from \`seq=0\` to \`seq=2\` triggers \`OutOfOrderSequence\` so silent gaps cannot slip into the log.`,
            tests: [
              {
                name: 'Normal sequential writes are accepted and interleaved across producers/partitions',
                code: md`b = IdempotentBroker()
assert b.produce("p1", 0, 0, "a") == ("ACCEPTED", 0)
assert b.produce("p2", 0, 0, "b") == ("ACCEPTED", 1)
assert b.produce("p1", 0, 1, "c") == ("ACCEPTED", 2)
assert b.produce("p1", 1, 0, "d") == ("ACCEPTED", 0)
assert len(b.logs[0]) == 3 and len(b.logs[1]) == 1`,
              },
              {
                name: 'Duplicate retries return original offset without appending duplicate records',
                code: md`b = IdempotentBroker()
assert b.produce("p1", 0, 0, "order-1") == ("ACCEPTED", 0)
assert b.produce("p2", 0, 0, "order-2") == ("ACCEPTED", 1)
assert b.produce("p1", 0, 0, "order-1") == ("DUPLICATE", 0)
assert b.produce("p1", 0, 1, "order-3") == ("ACCEPTED", 2)
assert b.produce("p1", 0, 0, "order-1") == ("DUPLICATE", 0)
assert [r["payload"] for r in b.logs[0]] == ["order-1", "order-2", "order-3"]`,
              },
              {
                name: 'Sequence gaps raise ValueError (OutOfOrderSequence)',
                code: md`b = IdempotentBroker()
b.produce("p1", 0, 0, "first")
raised = False
try:
    b.produce("p1", 0, 2, "skipped-1")
except ValueError:
    raised = True
assert raised, "Skipping sequence number 1 must raise ValueError"
assert len(b.logs[0]) == 1, "Failed out-of-order write must not alter log"`,
              },
            ],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p5-q-kafka-idempotence-cross-restart',
              prompt:
                'Enabling `enable.idempotence=true` on a Kafka producer guarantees deduplication even if the producer application crashes, restarts with a brand-new PID, and re-sends the same business event.',
              answer: false,
              explanation:
                'False! A plain idempotent producer receives a NEW Producer ID (PID) when it restarts, so its sequence numbers reset to 0. Deduplicating across application restarts requires transactional producers or a downstream idempotent key (`event_id`).',
              tags: ['kafka-idempotence', 'kafka-delivery-semantics'],
            },
            {
              kind: 'fill',
              id: 'p5-q-kafka-outbox',
              prompt:
                'To avoid dual-write race conditions between PostgreSQL and Kafka, write both the business row and an event row inside one database transaction using the Transactional ___ pattern, then capture it with CDC.',
              answers: [['outbox', 'outbox pattern']],
              explanation:
                'The Transactional Outbox pattern makes database writes and event recording atomic inside one ACID transaction.',
              tags: ['kafka-cdc', 'streaming-exactly-once'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p5-ex-kafka-idempotent-sink',
            title: 'Build an idempotent PostgreSQL sink for replayed Kafka events',
            difficulty: 'intermediate',
            tags: ['kafka-delivery-semantics', 'streaming-exactly-once', 'sql-dml'],
            datasets: [],
            setup: md`CREATE TABLE order_status_sink (
  order_id   integer PRIMARY KEY,
  status     text NOT NULL,
  updated_ts timestamptz NOT NULL
);

INSERT INTO order_status_sink (order_id, status, updated_ts) VALUES
  (101, 'shipped',   '2026-06-01T12:00:00Z'),
  (102, 'placed',    '2026-06-01T09:00:00Z');

-- Simulated Kafka consumer micro-batch containing:
--   * order 101: a STALE out-of-order replay ('placed' at 10:00Z < existing 12:00Z!)
--   * order 102: a NEWER update ('delivered' at 15:00Z) AND an earlier duplicate ('shipped' at 11:00Z)
--   * order 103: a brand-new order ('placed' at 13:00Z) duplicated twice in the same replay batch
CREATE TABLE kafka_incoming_batch (
  kafka_offset integer PRIMARY KEY,
  order_id     integer NOT NULL,
  status       text NOT NULL,
  event_ts     timestamptz NOT NULL
);

INSERT INTO kafka_incoming_batch (kafka_offset, order_id, status, event_ts) VALUES
  (50, 101, 'placed',    '2026-06-01T10:00:00Z'),
  (51, 102, 'shipped',   '2026-06-01T11:00:00Z'),
  (52, 102, 'delivered', '2026-06-01T15:00:00Z'),
  (53, 103, 'placed',    '2026-06-01T13:00:00Z'),
  (54, 103, 'placed',    '2026-06-01T13:00:00Z');`,
            prompt: md`A Kafka at-least-once consumer just crashed and replayed a batch of events into \`kafka_incoming_batch\`. The batch contains:
- **Order 101:** A stale out-of-order event (\`placed\` at \`10:00Z\`), whereas \`order_status_sink\` already holds \`shipped\` at \`12:00Z\`. Do **NOT** overwrite newer state with older state!
- **Order 102:** Two events in the same batch (\`shipped\` at \`11:00Z\` and \`delivered\` at \`15:00Z\`). Keep the latest (\`delivered\` at \`15:00Z\`).
- **Order 103:** A brand-new order duplicated twice in the same batch. Insert it once!

Write a single SQL \`INSERT INTO order_status_sink ... ON CONFLICT (order_id) DO UPDATE ...\` statement (followed by \`SELECT order_id, status, updated_ts FROM order_status_sink ORDER BY order_id;\`) that:
1. Deduplicates \`kafka_incoming_batch\` per \`order_id\` first (picking the latest \`event_ts\`, breaking ties by highest \`kafka_offset\`, e.g., with \`DISTINCT ON (order_id)\` or \`ROW_NUMBER()\`), because PostgreSQL forbids \`ON CONFLICT DO UPDATE\` from updating the same target row twice in one statement!
2. Upserts into \`order_status_sink\` using \`ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status, updated_ts = EXCLUDED.updated_ts WHERE EXCLUDED.updated_ts >= order_status_sink.updated_ts\`.
3. Ends with \`SELECT order_id, status, updated_ts FROM order_status_sink ORDER BY order_id;\`.`,
            starter: md`-- 1. Deduplicate kafka_incoming_batch per order_id (latest event_ts, tie-break kafka_offset DESC)
-- 2. Idempotently upsert into order_status_sink only when EXCLUDED.updated_ts >= order_status_sink.updated_ts
-- 3. Select the resulting order_status_sink ordered by order_id
SELECT order_id, status, updated_ts FROM order_status_sink ORDER BY order_id;
`,
            solution: md`WITH latest_batch AS (
  SELECT DISTINCT ON (order_id)
    order_id,
    status,
    event_ts AS updated_ts
  FROM kafka_incoming_batch
  ORDER BY order_id, event_ts DESC, kafka_offset DESC
)
INSERT INTO order_status_sink (order_id, status, updated_ts)
SELECT order_id, status, updated_ts
FROM latest_batch
ON CONFLICT (order_id) DO UPDATE
SET
  status = EXCLUDED.status,
  updated_ts = EXCLUDED.updated_ts
WHERE EXCLUDED.updated_ts >= order_status_sink.updated_ts;

SELECT order_id, status, updated_ts
FROM order_status_sink
ORDER BY order_id;
`,
            hints: [
              'PostgreSQL raises "ON CONFLICT DO UPDATE command cannot affect row a second time" if the SELECT feeds duplicate `order_id` rows into a single INSERT. Deduplicate first in a CTE!',
              'Use `SELECT DISTINCT ON (order_id) order_id, status, event_ts AS updated_ts FROM kafka_incoming_batch ORDER BY order_id, event_ts DESC, kafka_offset DESC`.',
              'Add `ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status, updated_ts = EXCLUDED.updated_ts WHERE EXCLUDED.updated_ts >= order_status_sink.updated_ts;` so stale replays for Order 101 are ignored.',
              'End with `SELECT order_id, status, updated_ts FROM order_status_sink ORDER BY order_id;`.',
            ],
            solutionExplanation: md`This pattern is the gold standard for real-world Kafka-to-PostgreSQL (and Iceberg/Delta \`MERGE INTO\`) sinks:

1. **Pre-deduplicate the micro-batch:** Guarantees every primary key appears at most once per statement (preventing PostgreSQL's duplicate-conflict error on Orders 102 and 103).
2. **Timestamp guard (\`WHERE EXCLUDED.updated_ts >= order_status_sink.updated_ts\`):** Makes the sink safe against **both** duplicate replays *and* late out-of-order replays — Order 101 stays \`shipped\` (\`12:00Z\`), Order 102 advances to \`delivered\` (\`15:00Z\`), and Order 103 is inserted cleanly. Running this exact statement 10 times produces the exact same table state!`,
            checks: [
              {
                type: 'resultMatches',
                name: 'Sink table has deduplicated, monotonic order statuses',
                ordered: true,
                expected: md`SELECT * FROM (VALUES
  (101, 'shipped',   '2026-06-01T12:00:00Z'::timestamptz),
  (102, 'delivered', '2026-06-01T15:00:00Z'::timestamptz),
  (103, 'placed',    '2026-06-01T13:00:00Z'::timestamptz)
) AS t(order_id, status, updated_ts)
ORDER BY order_id;`,
              },
              {
                type: 'assert',
                name: 'order_status_sink itself was updated to exactly 3 rows',
                query: md`SELECT count(*) = 3 AND bool_and(
  (order_id = 101 AND status = 'shipped') OR
  (order_id = 102 AND status = 'delivered') OR
  (order_id = 103 AND status = 'placed')
) FROM order_status_sink;`,
                equals: true,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

Notice what just happened: you turned an ordinary at-least-once consumer into an **end-to-end idempotent pipeline** that survives crashes, duplicate deliveries, and out-of-order network replays without corrupting a single order status. In production interviews, walking through both the **duplicate batch error** and the **timestamp guard** signals immediately that you have built real streaming sinks.`,
        },
        // p5-extra-marker-p5-kafka-delivery-semantics-idempotence
        {
          type: 'text',
          md: md`## Kafka transactions: atomic multi-partition writes and what "exactly-once" really covers

The idempotent producer fixes duplicates caused by *retries to a single partition*. It does not help when one logical step must write to **several partitions or topics atomically**, or when you must tie "I consumed offset 500" to "I produced results" so a crash cannot do one without the other. Kafka's answer is **transactions**.

### The consume-transform-produce loop

At Kestrel Goods a stream job reads \`orders.raw\`, enriches each order and writes \`orders.enriched\`. Without a transaction, a crash between *produce* and *commit offset* replays the input and duplicates the output (at-least-once). With a transaction, the producer sends the output records **and** the consumer's offsets to the broker in one atomic unit:

\`\`\`python
producer.init_transactions()                  # registers transactional.id, fences zombies
while True:
    batch = consumer.poll(1.0)
    producer.begin_transaction()
    for rec in batch:
        producer.produce("orders.enriched", key=rec.key(), value=enrich(rec.value()))
    producer.send_offsets_to_transaction(consumer.position(consumer.assignment()),
                                         consumer.consumer_group_metadata())
    producer.commit_transaction()             # outputs + input offsets become visible together
\`\`\`

Three mechanisms make this safe:

1. **\`transactional.id\`** is a stable name for a logical producer. If a crashed instance restarts (or a "zombie" that was only paused wakes up later) the broker bumps an **epoch** for that id and **fences** the old instance, so only one live writer exists per id.
2. **The transaction coordinator** records the transaction state in the internal \`__transaction_state\` topic and writes **commit/abort markers** into every partition the transaction touched.
3. **\`isolation.level=read_committed\`** on downstream consumers hides records from open or aborted transactions. The default is \`read_uncommitted\`, which *shows aborted records*: a classic reason "exactly-once" pipelines still produce duplicates for a consumer that was never configured.

### Where the guarantee stops

Kafka's exactly-once covers **Kafka → Kafka** processing. The moment your job writes to PostgreSQL, S3 or an HTTP API, the transaction boundary ends. For those sinks you need either an **idempotent write** (upsert keyed by a stable event id, as in the PostgreSQL exercise in this lesson) or a **transactional sink** that commits the offset in the same transaction as the data. In practice, data teams standardise on *at-least-once delivery + idempotent consumers* because it is simple, debuggable and works for every sink; they reserve Kafka transactions for stream-to-stream topologies (Kafka Streams and Flink use them under the hood) where the extra latency (commit interval, markers, \`read_committed\` waiting for the last stable offset) is acceptable.

### Cost of transactions

Transactions add roughly one extra round-trip per commit and delay visibility to \`read_committed\` readers until the commit marker is written. Committing every record is slow; production jobs commit every 100 ms to a few seconds, trading latency for throughput. A hung transaction (producer died, \`transaction.timeout.ms\` not yet reached) blocks the **last stable offset (LSO)** for that partition and makes consumer lag grow although the broker is healthy. If lag is rising only for \`read_committed\` consumers, look for a stuck transaction before you scale anything.`,
        },
        {
          type: 'quiz',
          questions: [
            {"kind": "mcq", "id": "p5-ds-q-extra1", "prompt": "A consumer of `orders.enriched` still sees duplicate records after the upstream job was switched to Kafka transactions. What is the most likely cause?", "options": ["The topic has too few partitions", "The consumer uses the default isolation.level=read_uncommitted, so it reads records from aborted transactions", "Transactions only work with Avro", "acks=1 is set on the broker"], "answer": 1, "explanation": "Aborted transactional records stay in the log; only consumers with isolation.level=read_committed filter them out. Default is read_uncommitted.", "tags": ["kafka-transactions", "delivery-semantics"]},
            {"kind": "mcq", "id": "p5-ds-q-extra2", "prompt": "A streaming job consumes from Kafka and upserts into PostgreSQL. Which statement is correct?", "options": ["Kafka transactions make the PostgreSQL write exactly-once automatically", "Kafka transactions only cover Kafka-to-Kafka; for PostgreSQL you need an idempotent upsert (or offsets stored in the same DB transaction)", "Idempotent producers guarantee the sink never sees duplicates", "Exactly-once is impossible in any distributed system"], "answer": 1, "explanation": "The transaction boundary is the Kafka cluster. External sinks need idempotence keyed on a stable event id, or an atomic commit of data and offset in the sink system.", "tags": ["kafka-transactions", "idempotent-sink"]}
          ],
        },
      ],
      commonMistakes: [
        'Setting `acks=all` while leaving `min.insync.replicas=1` — gives a false sense of durability',
        'Assuming `enable.idempotence=true` prevents duplicates across producer restarts or consumer crashes',
        'Running `INSERT ... ON CONFLICT DO UPDATE` without deduplicating the incoming batch first (crashes PostgreSQL)',
        'Omitting a timestamp/version guard on upserts, allowing late replayed events to overwrite newer state backwards in time',
      ],
      troubleshooting: [
        {
          problem: 'PostgreSQL throws `ERROR: ON CONFLICT DO UPDATE command cannot affect row a second time`.',
          fix: 'Your incoming batch has two events with the same primary key. Deduplicate the batch by key (keeping the newest timestamp/offset) in a CTE before running `INSERT ... ON CONFLICT`.',
        },
        {
          problem: 'Kafka producer raises `NotEnoughReplicasException` during maintenance.',
          fix: 'Too many brokers are down relative to `min.insync.replicas`. Verify broker health; on a single-node local dev container, ensure `min.insync.replicas=1` and `replication.factor=1`.',
        },
      ],
      references: [
        { title: 'Apache Kafka Documentation — Message Delivery Semantics', url: 'https://kafka.apache.org/documentation/#semantics', publisher: APACHE },
        { title: 'PostgreSQL — INSERT ... ON CONFLICT', url: 'https://www.postgresql.org/docs/current/sql-insert.html', publisher: PG },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p5-kafka-schema-registry-cdc',
      title: 'Schema Registry, Apache Avro, and Change Data Capture',
      summary:
        'Prevent silent schema drift with Apache Avro and Schema Registry compatibility rules (BACKWARD, FORWARD, FULL), and stream database mutations in real time with Debezium CDC.',
      minutes: 50,
      tier: 'container',
      objectives: [
        'Explain why untyped JSON topics fail at scale and how Avro + Schema Registry enforce data contracts',
        'Trace the 5-byte Schema Registry wire header and binary Avro payload format',
        'Apply BACKWARD, FORWARD, and FULL compatibility rules when evolving streaming schemas',
        'Explain how Debezium Change Data Capture (CDC) reads PostgreSQL WAL logs without hammering OLTP queries',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why untyped JSON breaks streaming platforms

At first, Kestrel Goods publishes plain JSON strings to Kafka: \`{"order_id": 9921, "amount": 42.50}\`. Six months later, a backend engineer renames \`amount\` to \`total_amount\` — or changes \`order_id\` from an integer to a UUID string — and deploys. Because Kafka brokers only see raw bytes, the broker happily accepts the new JSON. Ten minutes later, **four downstream pipelines crash simultaneously** (Spark Structured Streaming, warehouse loader, fraud model, billing).

JSON also wastes 40–70% of your Kafka bandwidth and storage repeating field names (\`"customer_id":\`, \`"order_timestamp":\`) in every single event across billions of messages.

## Apache Avro + Schema Registry

**Apache Avro** is a compact binary serialization format that omits field names from the message body entirely — both writer and reader use an explicit JSON schema (\`.avsc\`):

\`\`\`json
{
  "type": "record",
  "name": "OrderPlaced",
  "namespace": "com.kestrelgoods.events",
  "fields": [
    {"name": "order_id", "type": "string"},
    {"name": "customer_id", "type": "long"},
    {"name": "amount_cents", "type": "long"},
    {"name": "coupon_code", "type": ["null", "string"], "default": null}
  ]
}
\`\`\`

Instead of stuffing that whole schema into every Kafka message, **Schema Registry** (a lightweight HTTP service — and remember, **Redpanda** includes one built-in on port \`8081\` at zero extra RAM!) stores every versioned schema and assigns it a 4-byte integer **Schema ID**:

1. Before sending, the producer checks/registers the schema with Schema Registry and caches its integer ID (say, ID \`7\`).
2. The producer writes a tiny 5-byte prefix + binary Avro body into Kafka: \`[0x00 magic byte][4-byte ID = 7][compact binary values]\`.
3. When a consumer reads a message with ID \`7\`, it fetches Schema \`7\` once from Schema Registry, caches it in memory, and decodes the binary bytes safely.

\`\`\`mermaid
flowchart LR
  P["Producer"] -- "1. Register / validate schema<br/>(returns Schema ID = 7)" --> SR["Schema Registry<br/>(HTTP :8081)"]
  P -- "2. Produce [0x00 | ID=7 | Avro bytes]" --> K["Kafka Topic: orders"]
  K -- "3. Consume compact bytes" --> C["Consumer"]
  C -. "4. Fetch Schema ID=7 once & cache" .-> SR
\`\`\``,
        },
        {
          type: 'text',
          md: md`## Compatibility modes: safe schema evolution without downtime

In a distributed company, you cannot stop every producer and consumer simultaneously to deploy a schema change. Schema Registry enforces **compatibility rules** *before* accepting a new schema version:

| Mode | Guarantee | Safe changes allowed | Upgrade order |
|---|---|---|---|
| **\`BACKWARD\`** (default) | **New** schema can read data written by **old** schema | Delete fields; add **optional** fields **with a \`default\`** | Upgrade **consumers first**, then producers |
| **\`FORWARD\`** | **Old** schema can read data written by **new** schema | Add fields; delete fields that **had a \`default\`** in the old schema | Upgrade **producers first**, then consumers |
| **\`FULL\`** | Both \`BACKWARD\` and \`FORWARD\`! | Only add fields **with defaults** or delete fields **that had defaults** | Upgrade in **any order** safely |
| **\`NONE\`** | No checks (dangerous!) | Anything — breaks consumers | Avoid in production |

> **Why \`BACKWARD\` is the default:** Consumers often rewind Kafka logs to reprocess historical events written under an *older* schema version! Under \`BACKWARD\`, your new consumer code is guaranteed to decode old events on disk. Note that **renaming a field** or **changing a field's type** (e.g., \`long\` → \`string\`) is **incompatible** under all strict modes — instead, add the new optional field with a default, migrate readers over time, and later remove the old field!

## Change Data Capture (CDC) with Debezium

How do changes from Kestrel Goods' operational PostgreSQL database reach Kafka without polling \`updated_at\`?

**Change Data Capture (CDC)** with **Debezium** connects directly to PostgreSQL's **Write-Ahead Log (WAL)** via logical replication (\`wal_level = logical\`, \`pgoutput\` plugin). Every committed \`INSERT\`, \`UPDATE\`, and \`DELETE\` becomes a structured Kafka event in milliseconds — with near-zero read load on OLTP tables and **100% capture of hard deletes**!

Each Debezium message carries a standard envelope:
- \`op\`: \`"c"\` (create/insert), \`"u"\` (update), \`"d"\` (delete), \`"r"\` (initial snapshot read)
- \`before\`: full row before change (\`null\` on insert)
- \`after\`: full row after change (\`null\` on delete)
- \`source\`: database name, table, transaction timestamp, and PostgreSQL **LSN** (Log Sequence Number — exact WAL position for ordering and deduplication).

\`\`\`json
{
  "op": "u",
  "before": {"customer_id": 42, "city": "Berlin", "segment": "consumer"},
  "after":  {"customer_id": 42, "city": "Munich", "segment": "consumer"},
  "source": {"db": "kestrel", "table": "customers", "lsn": 2498214, "ts_ms": 1780315200000}
}
\`\`\`

### Serializing Avro with Schema Registry in Python

With Redpanda running locally (remember its built-in Schema Registry listens on \`http://localhost:8081\` — zero extra containers!), producing strongly typed Avro messages takes only a few lines with \`confluent-kafka[avro]\`:

\`\`\`python
from confluent_kafka import SerializingProducer
from confluent_kafka.schema_registry import SchemaRegistryClient
from confluent_kafka.schema_registry.avro import AvroSerializer

sr_client = SchemaRegistryClient({"url": "http://localhost:8081"})
avro_schema_str = open("order_placed.avsc").read()
avro_serializer = AvroSerializer(sr_client, avro_schema_str)

producer = SerializingProducer({
    "bootstrap.servers": "localhost:9092",
    "value.serializer": avro_serializer,
    "acks": "all",
    "enable.idempotence": True,
})

producer.produce(
    topic="orders",
    key="cust_482",
    value={"order_id": "ord-9921", "customer_id": 482, "amount_cents": 4250, "coupon_code": None},
)
producer.flush()
\`\`\`

If a developer accidentally passes \`amount_cents: "forty-two"\` or removes a required field without a default, \`AvroSerializer\` + Schema Registry reject the message **at the producer before a single corrupted byte reaches Kafka**!

### Schema format trade-off: Avro vs Protobuf vs JSON Schema

Schema Registry supports all three formats:
- **Apache Avro:** Compact binary encoding, richest schema-evolution rules, first-class support across Spark, Flink, Kafka Connect, and Hadoop ecosystems — the data-engineering default.
- **Protocol Buffers (Protobuf):** Compact binary encoding with numbered field tags and strong multi-language code generation (Go, Rust, Java, Python) — popular when backend microservices already standardize on gRPC.
- **JSON Schema:** Human-readable payloads (great for debugging small volumes), but larger wire footprint and slower parsing than Avro/Protobuf.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-schema-backward-rule',
              prompt:
                'A Kafka topic enforces `BACKWARD` compatibility in Schema Registry. A producer tries to register a new Avro schema that adds a brand-new required field `currency` (type `"string"`, NO default value). What happens?',
              options: [
                'Schema Registry accepts it because adding fields is always backward compatible',
                'Schema Registry REJECTS it — a new consumer reading old Kafka messages without `currency` would have no default value to fill in',
                'Kafka automatically populates `currency = "USD"` on old messages on disk',
                'Only `FORWARD` compatibility checks new fields',
              ],
              answer: 1,
              explanation:
                'Under BACKWARD compatibility, the new schema must be able to read old messages (which lack `currency`). Adding a field therefore requires a `default` value (e.g., `["null", "string"]` with `"default": null`).',
              tags: ['kafka-schema-registry', 'kafka-avro'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-cdc-vs-polling',
              prompt:
                'Why does log-based CDC (Debezium reading PostgreSQL WAL) beat periodic SQL polling (`WHERE updated_at > last_run`)?',
              options: [
                'CDC eliminates the need for schemas',
                'CDC captures hard `DELETE`s and every intermediate `UPDATE` with millisecond latency and minimal read load on OLTP tables',
                'SQL polling cannot read PostgreSQL tables',
                'CDC requires no primary keys',
              ],
              answer: 1,
              explanation:
                'Polling misses rows deleted between polls, misses intermediate state transitions, and adds recurring scan load to the OLTP database. Log-based CDC streams every committed mutation directly from the WAL.',
              tags: ['kafka-cdc'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Avro nullable union gotcha: default must match the FIRST union branch!',
          md: md`In Avro, \`{"name": "coupon", "type": ["null", "string"], "default": null}\` is valid because \`null\` is the **first** type in the union. Writing \`"type": ["string", "null"], "default": null\` fails Avro validation because the default must match branch 0!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-schema-full-compat',
              prompt:
                'Which schema change is allowed under `FULL` compatibility (both BACKWARD and FORWARD)?',
              options: [
                'Renaming `amount` to `total_amount`',
                'Changing `order_id` from `long` to `string`',
                'Adding a new field `promo_code` with `"type": ["null", "string"]` and `"default": null`',
                'Deleting a required field that had no default value',
              ],
              answer: 2,
              explanation:
                'Adding a field with a default lets new readers read old data (using the default — BACKWARD) and lets old readers ignore the extra field in new data (FORWARD). Renames, type changes, and deleting required fields without defaults break compatibility.',
              tags: ['kafka-schema-registry', 'kafka-avro'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-cdc-op-delete',
              prompt:
                'In a Debezium CDC event for a SQL `DELETE`, `op` is `"d"`, `before` contains the deleted row, and `after` is `null`.',
              answer: true,
              explanation:
                'True. Debezium emits `op: "d"` with the prior row in `before` and `after: null` (often followed by a Kafka tombstone record for compacted topics).',
              tags: ['kafka-cdc'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-schema-compatibility',
            title: 'Build a Schema Registry Avro compatibility validator',
            difficulty: 'intermediate',
            tags: ['kafka-schema-registry', 'kafka-avro', 'python-dicts'],
            prompt: md`Build a simplified Avro Schema Registry compatibility checker!

A schema is represented as a list of field dicts, e.g.:
\`\`\`python
{"name": "amount", "type": "double"}                  # required (no "default" key)
{"name": "discount", "type": "double", "default": 0}  # optional (has "default" key; value may be None)
\`\`\`

Implement \`check_compatibility(old_fields, new_fields, mode)\` where \`mode\` is \`"BACKWARD"\`, \`"FORWARD"\`, or \`"FULL"\` (raise \`ValueError\` for unknown modes). Return \`(is_compatible: bool, errors: list[str])\`:

Rules for **\`BACKWARD\`** (new schema reads old data):
1. For every field present in both schemas, \`old["type"] == new["type"]\` (otherwise add an error describing the type mismatch).
2. Every field **added** in \`new_fields\` (not in \`old_fields\`) MUST have a \`"default"\` key (\`"default" in field\`); otherwise add an error.
3. Removing a field from \`old_fields\` is allowed (new reader simply ignores it).

Rules for **\`FORWARD\`** (old schema reads new data):
- Symmetric! Equivalent to checking whether \`old_fields\` is \`BACKWARD\`-compatible with \`new_fields\` (i.e., matching types for shared fields, and every field **removed** from \`old_fields\` MUST have had a \`"default"\` key in \`old_fields\`; adding fields is allowed).

Rules for **\`FULL\`**:
- Must satisfy **both** \`BACKWARD\` and \`FORWARD\` (combine any errors without duplicates).`,
            starter: md`def check_compatibility(old_fields, new_fields, mode="BACKWARD"):
    """Validate Avro-style schema evolution under BACKWARD, FORWARD, or FULL mode."""
    return False, ["not implemented"]


v1 = [
    {"name": "order_id", "type": "string"},
    {"name": "amount", "type": "double"},
]
v2_good = v1 + [{"name": "coupon", "type": "string", "default": None}]
v2_bad = v1 + [{"name": "currency", "type": "string"}]
print("v2_good BACKWARD:", check_compatibility(v1, v2_good, "BACKWARD"))
print("v2_bad BACKWARD:", check_compatibility(v1, v2_bad, "BACKWARD"))
`,
            solution: md`def _check_reader_reads_writer(writer_fields, reader_fields, label):
    writer_map = {f["name"]: f for f in writer_fields}
    reader_map = {f["name"]: f for f in reader_fields}
    errors = []

    for name, r_field in reader_map.items():
        if name in writer_map:
            w_field = writer_map[name]
            if w_field["type"] != r_field["type"]:
                errors.append(
                    f"{label}: type mismatch on '{name}' ({w_field['type']} -> {r_field['type']})"
                )
        else:
            if "default" not in r_field:
                errors.append(
                    f"{label}: field '{name}' missing in writer and has no default in reader"
                )
    return errors


def check_compatibility(old_fields, new_fields, mode="BACKWARD"):
    """Validate Avro-style schema evolution under BACKWARD, FORWARD, or FULL mode."""
    mode_upper = mode.upper()
    if mode_upper not in {"BACKWARD", "FORWARD", "FULL"}:
        raise ValueError(f"Unsupported compatibility mode: {mode}")

    errors = []
    if mode_upper in {"BACKWARD", "FULL"}:
        errors.extend(_check_reader_reads_writer(old_fields, new_fields, "BACKWARD"))
    if mode_upper in {"FORWARD", "FULL"}:
        errors.extend(_check_reader_reads_writer(new_fields, old_fields, "FORWARD"))

    return (len(errors) == 0), errors


v1 = [
    {"name": "order_id", "type": "string"},
    {"name": "amount", "type": "double"},
]
v2_good = v1 + [{"name": "coupon", "type": "string", "default": None}]
v2_bad = v1 + [{"name": "currency", "type": "string"}]
print("v2_good BACKWARD:", check_compatibility(v1, v2_good, "BACKWARD"))
print("v2_bad BACKWARD:", check_compatibility(v1, v2_bad, "BACKWARD"))
`,
            hints: [
              'Notice the clean symmetry! One helper `_check_reader_reads_writer(writer_fields, reader_fields)` handles both directions.',
              'For BACKWARD, writer = `old_fields` and reader = `new_fields`. For FORWARD, writer = `new_fields` and reader = `old_fields`.',
              'Inside the helper, verify that every shared field has the same `"type"`, and every field in `reader` that is absent from `writer` has `"default" in r_field` (note: check key membership `"default" in r_field`, NOT truthiness, because `"default": None` or `0` is valid!).',
              'For FULL, run both checks and combine errors. Return `(len(errors) == 0, errors)`.',
            ],
            solutionExplanation: md`The beauty of Avro compatibility is a single rule: **can the Reader schema decode bytes written by the Writer schema?**

- **\`BACKWARD\`:** New Reader reads Old Writer → any field added in New needs a \`default\` (including \`"default": None\` — checking \`"default" in field\`, not \`bool(field.get("default"))\`, is critical!).
- **\`FORWARD\`:** Old Reader reads New Writer → any field deleted from Old must have had a \`default\` in Old.
- **\`FULL\`:** Both directions pass! Changing a field's type fails in both directions immediately.`,
            tests: [
              {
                name: 'Adding field with default=None passes BACKWARD, FORWARD, and FULL',
                code: md`v1 = [{"name": "order_id", "type": "string"}, {"name": "amount", "type": "double"}]
v2 = v1 + [{"name": "coupon", "type": "string", "default": None}]
for m in ("BACKWARD", "FORWARD", "FULL"):
    ok, errs = check_compatibility(v1, v2, m)
    assert ok is True and errs == [], f"Expected {m} pass, got ok={ok}, errs={errs}"`,
              },
              {
                name: 'Adding required field without default fails BACKWARD/FULL but passes FORWARD',
                code: md`v1 = [{"name": "order_id", "type": "string"}]
v2 = v1 + [{"name": "currency", "type": "string"}]
ok_b, errs_b = check_compatibility(v1, v2, "BACKWARD")
ok_f, errs_f = check_compatibility(v1, v2, "FORWARD")
ok_full, _ = check_compatibility(v1, v2, "FULL")
assert ok_b is False and len(errs_b) >= 1
assert ok_f is True and errs_f == []
assert ok_full is False`,
              },
              {
                name: 'Deleting required field without default passes BACKWARD but fails FORWARD/FULL',
                code: md`v1 = [{"name": "order_id", "type": "string"}, {"name": "legacy", "type": "int"}]
v2 = [{"name": "order_id", "type": "string"}]
assert check_compatibility(v1, v2, "BACKWARD")[0] is True
assert check_compatibility(v1, v2, "FORWARD")[0] is False
assert check_compatibility(v1, v2, "FULL")[0] is False`,
              },
              {
                name: 'Type changes fail all modes and unknown mode raises ValueError',
                code: md`v1 = [{"name": "order_id", "type": "long"}]
v2 = [{"name": "order_id", "type": "string"}]
for m in ("BACKWARD", "FORWARD", "FULL"):
    assert check_compatibility(v1, v2, m)[0] is False
raised = False
try:
    check_compatibility(v1, v2, "YOLO")
except ValueError:
    raised = True
assert raised, "Unsupported mode must raise ValueError"`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

Mature data engineering teams put Schema Registry checks directly into **CI/CD**: before a backend PR can merge a change to \`OrderPlaced.avsc\`, GitHub Actions tests the new schema against the production Schema Registry's \`BACKWARD\` (or \`FULL\`) compatibility endpoint. Breaking changes fail in PR review in 5 seconds instead of paging the data team at 3 AM.`,
        },
        // p5-extra-marker-p5-kafka-schema-registry-cdc
        {
          type: 'text',
          md: md`## CDC in production: the parts tutorials skip

The previous sections showed the shape of a change event (\`before\`, \`after\`, \`op\`, \`source\`). Real pipelines succeed or fail on five operational details.

### 1. Snapshot first, then stream

A new Debezium connector cannot just start reading the write-ahead log: the table already contains millions of rows that never appeared in the log. So the connector runs an **initial snapshot** (events with \`op = "r"\`, *read*) and then switches to streaming (\`c\` create, \`u\` update, \`d\` delete) from the exact log position (LSN in PostgreSQL) where the snapshot began. Consumers must treat \`r\` and \`c\` the same way: both mean "upsert this row". A consumer that ignores \`r\` silently misses the entire historical table.

### 2. Deletes and tombstones

A delete produces an event with \`op = "d"\` and a populated \`before\`, followed (by default) by a **tombstone**: the same key with a \`null\` value. The tombstone exists so Kafka **log compaction** can eventually drop all earlier records for that key. A sink must therefore handle \`value == None\` gracefully rather than crash on JSON parsing. For the warehouse you usually do *not* hard-delete: write a \`deleted_at\` soft-delete flag so history stays queryable, unless a GDPR erasure request says otherwise.

### 3. Ordering is per key, not global

Debezium uses the table's primary key as the Kafka message key, so all changes to one row land in one partition **in commit order**. Across rows there is no ordering guarantee. This is exactly what an upsert sink needs, and exactly what breaks a "join two CDC topics by timestamp" design. Never assume an order/payment pair arrives in business order; carry a version (\`source.lsn\`, \`ts_ms\`) and let the sink keep the highest one:

\`\`\`sql
INSERT INTO silver.orders AS t (order_id, status, amount, src_lsn)
VALUES (%s, %s, %s, %s)
ON CONFLICT (order_id) DO UPDATE
   SET status = EXCLUDED.status, amount = EXCLUDED.amount, src_lsn = EXCLUDED.src_lsn
 WHERE t.src_lsn < EXCLUDED.src_lsn;      -- ignore stale replays
\`\`\`

### 4. The replication slot is a liability

PostgreSQL retains WAL files until the connector's **replication slot** confirms them. If the connector is stopped for a weekend, WAL accumulates on the source database's disk and can fill it, taking the *production OLTP database* down. Monitor \`pg_replication_slots\` (\`confirmed_flush_lsn\` vs current LSN, \`pg_wal_lsn_diff\`), set alerts on retained WAL size, and drop slots belonging to connectors you decommission.

### 5. Schema changes arrive mid-stream

When someone runs \`ALTER TABLE orders ADD COLUMN coupon_code text\`, Debezium registers a new schema version in the Schema Registry. With \`BACKWARD\` compatibility (the default), consumers on the new schema can still read old data, so adding a column **with a default / nullable** is safe, while renaming or dropping a required column is rejected with HTTP 409 at registration time. The organisational fix is a contract: platform engineers publish \`orders-value\` schemas, application engineers must open a PR when changing the OLTP table, and the registry is the gate in CI.

### Alternatives and when not to use CDC

CDC is overkill for a 10,000-row reference table that changes monthly: a nightly full reload is simpler and cheaper. It is also the wrong tool when the source application can publish *business events* itself. The **outbox pattern** writes an \`outbox\` row in the same transaction as the business change and lets Debezium publish only those intentional events, decoupling downstream consumers from your internal table design.`,
        },
        {
          type: 'quiz',
          questions: [
            {"kind": "mcq", "id": "p5-cdc-q-extra1", "prompt": "A Debezium PostgreSQL connector has been stopped for a week. What is the most serious risk on the source database?", "options": ["Kafka topics are deleted", "The replication slot retains WAL files, which can fill the disk of the production database", "Primary keys are rewritten", "Schema Registry loses its schemas"], "answer": 1, "explanation": "A logical replication slot prevents WAL recycling until the consumer confirms its position. An abandoned slot can exhaust disk space and crash the OLTP database.", "tags": ["cdc", "debezium", "postgres"]},
            {"kind": "mcq", "id": "p5-cdc-q-extra2", "prompt": "Your sink ignores CDC events with op = \"r\". What is the consequence?", "options": ["Nothing, r means read-only audit events", "Rows that existed before the connector started (initial snapshot) never reach the sink", "Deletes are lost", "Duplicate rows appear"], "answer": 1, "explanation": "op=r marks snapshot reads of pre-existing rows. They must be upserted just like creates.", "tags": ["cdc", "debezium"]}
          ],
        },
      ],
      commonMistakes: [
        'Using `"default": null` when `"null"` is not the FIRST type in an Avro union (`["string", "null"]` fails; use `["null", "string"]`)',
        'Setting Schema Registry compatibility to `NONE` to "just make the deploy pass," breaking every downstream consumer',
        'Renaming a column in place instead of adding an optional new field and deprecating the old one',
        'Forgetting `wal_level = logical` when configuring PostgreSQL for Debezium CDC',
      ],
      troubleshooting: [
        {
          problem: 'Producer fails with `409 Conflict: Schema being registered is incompatible with an earlier schema`.',
          fix: 'Schema Registry just saved production! Inspect which field was added without a default, removed without a default, or changed type, and make the evolution backward-compatible.',
        },
        {
          problem: 'PostgreSQL disk fills up after setting up Debezium CDC and turning the connector off.',
          fix: 'An inactive PostgreSQL replication slot prevents PostgreSQL from recycling old WAL segments! Always drop unused replication slots (`SELECT pg_drop_replication_slot(...)`) or set `max_slot_wal_keep_size`.',
        },
      ],
      references: [
        { title: 'Apache Avro Specification — Schema Resolution', url: 'https://avro.apache.org/docs/current/specification/#schema-resolution', publisher: APACHE },
        { title: 'Confluent Schema Registry — Schema Evolution & Compatibility', url: 'https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html', publisher: CONFLUENT },
        { title: 'Debezium Documentation — PostgreSQL Connector', url: 'https://debezium.io/documentation/reference/stable/connectors/postgresql.html', publisher: DEBEZIUM },
      ],
    },
  ],

  /* ------------------------------------------------------------------ */
  quiz: [
    {
      kind: 'mcq',
      id: 'p5-m3-quiz-1',
      prompt: 'How does Apache Kafka differ fundamentally from a traditional message queue like RabbitMQ or Amazon SQS?',
      options: [
        'Kafka deletes messages immediately when a consumer reads them',
        'Kafka appends immutable records to a retained disk log where independent consumer groups track their own offsets and can replay history',
        'Kafka only supports one consumer per topic',
        'Kafka keeps messages exclusively in RAM',
      ],
      answer: 1,
      explanation:
        'Kafka’s append-only retained commit log decouples storage from consumption, allowing multiple consumer groups and historical replays.',
      tags: ['kafka-commit-log'],
    },
    {
      kind: 'truefalse',
      id: 'p5-m3-quiz-2',
      prompt: 'Apache Kafka 4.x requires running an Apache ZooKeeper cluster alongside your brokers.',
      answer: false,
      explanation:
        'False. ZooKeeper was completely removed in Kafka 4.0; metadata consensus runs natively inside Kafka via KRaft.',
      tags: ['kafka-kraft'],
    },
    {
      kind: 'mcq',
      id: 'p5-m3-quiz-3',
      prompt: 'Where does Kafka guarantee strict message ordering?',
      options: [
        'Globally across all partitions of a topic',
        'Within a single partition only (so keyed messages with the same key stay ordered)',
        'Across all topics in the cluster',
        'Kafka makes no ordering guarantees at all',
      ],
      answer: 1,
      explanation:
        'Each partition is an independent ordered append-only log. Assigning a consistent key routes all events for that entity to the same partition, preserving per-entity order.',
      tags: ['kafka-partitions'],
    },
    {
      kind: 'mcq',
      id: 'p5-m3-quiz-4',
      prompt: 'A compacted Kafka topic (`cleanup.policy=compact`) stores customer profiles. How is a customer deletion communicated?',
      options: [
        'By deleting the broker disk directory',
        'By publishing a tombstone record with that customer key and a `null` value',
        'By pausing all consumers',
        'By setting `acks=0`',
      ],
      answer: 1,
      explanation:
        'Tombstones (`key`, `value=null`) inform consumers of the delete and tell the log cleaner to remove the key after `delete.retention.ms`.',
      tags: ['kafka-compaction'],
    },
    {
      kind: 'mcq',
      id: 'p5-m3-quiz-5',
      prompt: 'Topic `payments` has 8 partitions. You deploy 12 consumer instances in the SAME consumer group `ledger-writer`. How many consumers actively read messages?',
      options: ['12', '8 (and 4 sit idle as standbys)', '4', '1'],
      answer: 1,
      explanation:
        'At most one consumer per group can own a given partition at any time, so active parallelism is capped at `min(consumers, partitions) = 8`.',
      tags: ['kafka-consumer-groups'],
    },
    {
      kind: 'fill',
      id: 'p5-m3-quiz-6',
      prompt: 'The difference between a partition’s latest log-end offset and a consumer group’s committed offset is called consumer ___.',
      answers: [['lag', 'consumer lag']],
      explanation:
        'Consumer lag (`LEO - committed_offset`) measures how far behind real time a consumer group has fallen.',
      tags: ['kafka-lag'],
    },
    {
      kind: 'mcq',
      id: 'p5-m3-quiz-7',
      prompt: 'Which combination of settings prevents acknowledged data loss during a single-broker failure in a 3-broker Kafka cluster?',
      options: [
        '`replication.factor=1`, `acks=1`, `min.insync.replicas=1`',
        '`replication.factor=3`, `acks=all`, `min.insync.replicas=2`',
        '`replication.factor=3`, `acks=0`, `min.insync.replicas=2`',
        '`replication.factor=3`, `acks=all`, `min.insync.replicas=1`',
      ],
      answer: 1,
      explanation:
        '`replication.factor=3` with `min.insync.replicas=2` and `acks=all` ensures every acknowledged write lives on at least two brokers, surviving any single-broker crash.',
      tags: ['kafka-replication', 'kafka-delivery-semantics'],
    },
    {
      kind: 'mcq',
      id: 'p5-m3-quiz-8',
      prompt: 'How does Kafka’s idempotent producer (`enable.idempotence=true`) stop network retries from creating duplicate records?',
      options: [
        'It disables retries completely',
        'The broker tracks a Producer ID (PID) and monotonically increasing sequence number per partition, ignoring retries with already-seen sequence numbers',
        'It hashes the JSON payload string across all brokers',
        'It waits for the consumer to confirm receipt',
      ],
      answer: 1,
      explanation:
        'Each producer gets a PID and stamps per-partition sequence numbers; the leader deduplicates retried batches whose sequence number was already committed.',
      tags: ['kafka-idempotence'],
    },
    {
      kind: 'truefalse',
      id: 'p5-m3-quiz-9',
      prompt: 'Committing Kafka offsets BEFORE writing to a downstream database produces at-least-once delivery.',
      answer: false,
      explanation:
        'False! Committing BEFORE processing produces **at-most-once** delivery (a crash after commit loses the message). At-least-once requires committing AFTER processing succeeds.',
      tags: ['kafka-delivery-semantics'],
    },
    {
      kind: 'mcq',
      id: 'p5-m3-quiz-10',
      prompt: 'Why is the 4-byte Schema ID placed in the message prefix instead of embedding the entire Avro schema inside every Kafka record?',
      options: [
        'Kafka limits messages to 5 bytes',
        'Embedding the full JSON schema in every record would waste massive bandwidth/storage; consumers fetch each Schema ID once from Schema Registry and cache it locally',
        'Avro schemas cannot be represented as JSON',
        'Schema IDs encrypt the payload',
      ],
      answer: 1,
      explanation:
        'Only 5 bytes (`0x00` + 4-byte Schema ID) are sent per record, keeping wire payloads tiny while preserving strict typing.',
      tags: ['kafka-schema-registry', 'kafka-avro'],
    },
    {
      kind: 'fill',
      id: 'p5-m3-quiz-11',
      prompt: 'Under Schema Registry’s ___ compatibility mode (the default), a new consumer schema is guaranteed to read historical events written with an older schema.',
      answers: [['backward', 'backward compatibility']],
      explanation:
        'BACKWARD compatibility guarantees new code can decode older retained messages (required for replays and upgrading consumers before producers).',
      tags: ['kafka-schema-registry'],
    },
    {
      kind: 'mcq',
      id: 'p5-m3-quiz-12',
      prompt: 'Why is Redpanda an appealing local development alternative to Apache Kafka on an 8 GB Linux laptop?',
      options: [
        'It uses a different wire protocol that only works with Python',
        'It implements the Kafka wire protocol natively in C++ with no JVM (~256 MB RAM) and includes a built-in Schema Registry in one lightweight container',
        'It runs exclusively inside the browser',
        'It removes the concept of partitions',
      ],
      answer: 1,
      explanation:
        'Redpanda speaks the exact Kafka API (so standard Kafka clients and Spark connectors work unchanged) while using a fraction of the RAM of a JVM broker + separate Schema Registry.',
      tags: ['kafka-local-setup'],
    },
  ],

  assignment: {
    title: 'Poison-pill Dead Letter Queue & crash-recovery consumer lab',
    md: md`Kestrel Goods' \`orders\` topic has 2 partitions. During a deploy, a buggy mobile client emitted malformed JSON ("poison pills") alongside valid orders, and one consumer crashed right after writing to the sink but **before** committing its offset.

**Your task**

1. Implement the resilient at-least-once consumer processor below that:
   - Parses incoming JSON events and validates required fields (\`event_id\`, \`amount > 0\`).
   - Routes malformed/invalid records to a **Dead Letter Queue (DLQ)** list instead of crashing the consumer loop.
   - Writes valid records into an **idempotent sink** keyed by \`event_id\` so crashes before commit never double-count revenue on restart.
   - Commits offsets only *after* each message is handled (either persisted to sink or routed to DLQ).
2. In your notes, explain (in 3–4 sentences) why routing poison pills to a DLQ is critical for preventing unbounded consumer lag on healthy events sitting behind the bad offset.

The graded exercise validates your consumer loop, DLQ routing, and crash-replay recovery.`,
    exercise: {
      kind: 'python',
      id: 'p5-ex-kafka-consumer-recovery',
      title: 'Resilient Kafka consumer with DLQ and idempotent crash recovery',
      difficulty: 'advanced',
      tags: ['kafka-delivery-semantics', 'kafka-offsets', 'streaming-dlq'],
      prompt: md`Implement \`consume_partition(records, committed_offset, sink, dlq, crash_after_sink_offset=None)\`:

- \`records\`: list of \`(offset, raw_json_str)\` tuples in ascending offset order.
- \`committed_offset\`: integer next offset to read (skip any record with \`offset < committed_offset\`).
- \`sink\`: dict \`{event_id: amount}\` representing an idempotent database table (mutated in place).
- \`dlq\`: list of \`{"offset": offset, "raw": raw_json_str, "reason": str}\` dicts (mutated in place).
- \`crash_after_sink_offset\`: optional integer offset. If set, simulate a consumer crash **after** writing to \`sink\` (or \`dlq\`) for that offset and **before** advancing \`committed_offset\` — stop immediately and return the **un-advanced** \`committed_offset\`!

Validation rules for each record:
1. Parse \`raw_json_str\` with \`json.loads\`. If invalid JSON or not a dict, route to \`dlq\` with reason \`"invalid_json"\`.
2. Require \`"event_id"\` (non-empty string) and \`"amount"\` (int or float, not bool, and \`amount > 0\`). Otherwise route to \`dlq\` with reason \`"invalid_schema"\`.
3. For valid events: write \`sink[event_id] = float(amount)\` idempotently (if \`event_id\` already exists in \`sink\`, do not duplicate or sum — idempotent upsert!).
4. Check \`crash_after_sink_offset\`: if \`offset == crash_after_sink_offset\`, return \`committed_offset\` immediately (crash before commit!).
5. Otherwise advance \`committed_offset = offset + 1\`.
6. Avoid duplicating DLQ entries on replay: only append to \`dlq\` if \`offset\` is not already present in \`dlq\`.

Return the final \`committed_offset\`.`,
      starter: md`import json


def consume_partition(records, committed_offset, sink, dlq, crash_after_sink_offset=None):
    """At-least-once consumer with DLQ routing, idempotent sink, and simulated crash."""
    return committed_offset


sample = [
    (0, '{"event_id": "e1", "amount": 50}'),
    (1, 'NOT JSON{{{'),
    (2, '{"event_id": "e2", "amount": -10}'),
    (3, '{"event_id": "e3", "amount": 75.5}'),
]
sink, dlq = {}, []
off = consume_partition(sample, 0, sink, dlq, crash_after_sink_offset=0)
print("After crash at 0 -> committed:", off, "sink:", sink)
off = consume_partition(sample, off, sink, dlq)
print("After recovery -> committed:", off, "sink:", sink, "dlq:", dlq)
`,
      solution: md`import json


def consume_partition(records, committed_offset, sink, dlq, crash_after_sink_offset=None):
    """At-least-once consumer with DLQ routing, idempotent sink, and simulated crash."""
    dlq_offsets = {item["offset"] for item in dlq}

    for offset, raw in records:
        if offset < committed_offset:
            continue

        try:
            data = json.loads(raw)
        except Exception:
            if offset not in dlq_offsets:
                dlq.append({"offset": offset, "raw": raw, "reason": "invalid_json"})
                dlq_offsets.add(offset)
            if crash_after_sink_offset is not None and offset == crash_after_sink_offset:
                return committed_offset
            committed_offset = offset + 1
            continue

        if not isinstance(data, dict):
            if offset not in dlq_offsets:
                dlq.append({"offset": offset, "raw": raw, "reason": "invalid_json"})
                dlq_offsets.add(offset)
            if crash_after_sink_offset is not None and offset == crash_after_sink_offset:
                return committed_offset
            committed_offset = offset + 1
            continue

        event_id = data.get("event_id")
        amount = data.get("amount")
        valid_id = isinstance(event_id, str) and len(event_id) > 0
        valid_amt = isinstance(amount, (int, float)) and not isinstance(amount, bool) and amount > 0

        if not (valid_id and valid_amt):
            if offset not in dlq_offsets:
                dlq.append({"offset": offset, "raw": raw, "reason": "invalid_schema"})
                dlq_offsets.add(offset)
        else:
            sink[event_id] = float(amount)

        if crash_after_sink_offset is not None and offset == crash_after_sink_offset:
            return committed_offset

        committed_offset = offset + 1

    return committed_offset


sample = [
    (0, '{"event_id": "e1", "amount": 50}'),
    (1, 'NOT JSON{{{'),
    (2, '{"event_id": "e2", "amount": -10}'),
    (3, '{"event_id": "e3", "amount": 75.5}'),
]
sink, dlq = {}, []
off = consume_partition(sample, 0, sink, dlq, crash_after_sink_offset=0)
print("After crash at 0 -> committed:", off, "sink:", sink)
off = consume_partition(sample, off, sink, dlq)
print("After recovery -> committed:", off, "sink:", sink, "dlq:", dlq)
`,
      hints: [
        'Skip records with `offset < committed_offset`. Track existing DLQ offsets in a set so replays never duplicate a DLQ record.',
        'Wrap `json.loads(raw)` in `try/except`; if it fails or the parsed value is not a `dict`, route to `dlq` with `reason="invalid_json"`.',
        'Check `isinstance(event_id, str) and len(event_id) > 0` and `isinstance(amount, (int, float)) and not isinstance(amount, bool) and amount > 0` (remember in Python `isinstance(True, int)` is `True`!).',
        'Perform the sink/DLQ write FIRST, then check `if offset == crash_after_sink_offset: return committed_offset`, and only AFTER that advance `committed_offset = offset + 1`.',
      ],
      solutionExplanation: md`Watch how every production streaming safety invariant clicks together:

1. **Poison-pill isolation:** Offset 1 (corrupted JSON) and Offset 2 (negative amount) land safely in \`dlq\` with diagnostic reasons while Offset 3 (\`e3\`) processes on schedule instead of blocking the partition forever.
2. **Crash before commit:** Crashing at offset 0 leaves \`sink = {"e1": 50.0}\` and \`committed_offset = 0\`.
3. **Clean replay:** Restarting from \`committed_offset = 0\` re-reads offset 0, idempotently overwrites \`sink["e1"] = 50.0\` (zero double-counting!), and cleanly finishes through offset 4.`,
      tests: [
        {
          name: 'Valid records persist to sink and bad records route to DLQ without stalling',
          code: md`recs = [
    (0, '{"event_id": "e1", "amount": 50}'),
    (1, 'NOT JSON{{{'),
    (2, '{"event_id": "e2", "amount": -10}'),
    (3, '{"event_id": "e3", "amount": 75.5}'),
    (4, '{"event_id": "e4", "amount": true}'),
]
sink, dlq = {}, []
off = consume_partition(recs, 0, sink, dlq)
assert off == 5, f"Expected committed offset 5, got {off}"
assert sink == {"e1": 50.0, "e3": 75.5}, f"Unexpected sink: {sink}"
assert len(dlq) == 3, f"Expected 3 DLQ items, got {dlq}"
assert [d["reason"] for d in dlq] == ["invalid_json", "invalid_schema", "invalid_schema"]`,
        },
        {
          name: 'Crash after sink write and before commit recovers cleanly without double-counting',
          code: md`recs = [
    (0, '{"event_id": "e1", "amount": 50}'),
    (1, '{"event_id": "e2", "amount": 30}'),
    (2, 'BAD'),
    (3, '{"event_id": "e3", "amount": 20}'),
]
sink, dlq = {}, []
off1 = consume_partition(recs, 0, sink, dlq, crash_after_sink_offset=1)
assert off1 == 1, f"Crash at offset 1 before commit must keep committed_offset=1, got {off1}"
assert sink == {"e1": 50.0, "e2": 30.0}, "Sink should already contain offset 1 before crash"

off2 = consume_partition(recs, off1, sink, dlq)
assert off2 == 4, f"Recovery should finish at committed_offset=4, got {off2}"
assert sink == {"e1": 50.0, "e2": 30.0, "e3": 20.0}, f"Replay must be idempotent, got {sink}"
assert len(dlq) == 1 and dlq[0]["offset"] == 2`,
        },
        {
          name: 'Crash after DLQ write does not duplicate DLQ record on replay',
          code: md`recs = [(0, 'BROKEN'), (1, '{"event_id": "e1", "amount": 10}')]
sink, dlq = {}, []
off1 = consume_partition(recs, 0, sink, dlq, crash_after_sink_offset=0)
assert off1 == 0 and len(dlq) == 1
off2 = consume_partition(recs, off1, sink, dlq)
assert off2 == 2 and len(dlq) == 1 and sink == {"e1": 10.0}`,
        },
      ],
    },
  },
};
