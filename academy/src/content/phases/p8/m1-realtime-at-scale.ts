import type { Module } from '../../types';

export const m1RealtimeAtScale: Module = {
  id: 'p8-m1-realtime-at-scale',
  title: 'Real-Time Processing at Scale',
  summary:
    'Operate high-throughput Apache Kafka 4.x clusters, log-based Debezium CDC pipelines with strict schema compatibility, and Apache Spark 4 Structured Streaming with AQE, skew mitigation, and RocksDB state stores.',
  objectives: [
    'Design Kafka 4.x partition strategies, compare CooperativeStickyAssignor with the KIP-848 consumer rebalance protocol, and configure transactional exactly-once delivery with tiered storage.',
    'Implement log-based Change Data Capture (CDC) via Kafka Connect and Debezium, enforce Schema Registry compatibility modes, and apply stream-table duality.',
    'Tune Apache Spark 4 Adaptive Query Execution (AQE), diagnose executor memory pressure and data skew, and architect fault-tolerant stateful streaming pipelines using RocksDB and transformWithState.',
    'Connect streaming engines cleanly to open lakehouse sinks (Iceberg and Delta) without creating small-file storms or duplicate commits.',
  ],
  lessons: [
    {
      id: 'p8-m1-l1-advanced-kafka',
      title: 'Advanced Apache Kafka 4.x: Partitioning, Rebalancing, Transactions & Tiered Storage',
      summary:
        'Master production Kafka 4.x internals: key-based partitioning and skew control, KIP-848 incremental rebalancing, transactional exactly-once semantics, and S3-backed tiered storage.',
      minutes: 45,
      tier: 'container',
      objectives: [
        'Explain why Apache Kafka 4.x removed ZooKeeper in favor of KRaft consensus and how partition counts govern parallelism and operational overhead.',
        'Choose partition keys that preserve per-entity ordering without creating hot partitions, and contrast eager rebalancing, CooperativeStickyAssignor, and KIP-848.',
        'Trace Kafka idempotent producers and two-phase transactional commits (EOS), and decide when downstream idempotent sinks beat Kafka transactions.',
        'Use Kafka Tiered Storage (KIP-405) to decouple long-term retention from broker local NVMe disks.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Basic Kafka Breaks Under Production Load

When a junior data engineer builds their first Kafka prototype for **Northstar Commerce**, everything looks effortless: one topic called \`orders\`, three partitions, default producer settings, and a Python consumer committing offsets every 5 seconds. Then Black Friday arrives. Traffic spikes from 500 to 60,000 events per second, a single corporate buyer account generates 35% of all checkout events, a consumer container restarts during a rolling deploy, and the finance dashboard suddenly shows **$1.4 million in duplicate revenue** alongside a 22-minute ingestion stall.

None of those failures are bugs in Kafka. Every single one stems from default settings optimized for low-friction demos rather than production scale:

- **Naive partitioning** puts all events for a hot key onto one partition, bottlenecking one consumer thread while 31 other consumers sit idle.
- **Stop-the-world rebalancing** freezes the entire consumer group whenever a single pod deploys or hits a garbage-collection pause.
- **At-least-once retries without deduplication** replay already-processed orders after a crash.
- **Coupling retention to local broker disks** forces teams to pay for expensive replicated SSDs just to keep 30 days of replayable history — and makes broker replacements take hours of network replication.

**When NOT to use Kafka at scale:** Do not deploy Kafka for low-volume nightly batch jobs, request-reply RPC microservices, or datasets where a simple PostgreSQL table or object-storage batch drop meets the latency requirement (e.g., hourly SLA). Kafka shines when you need **decoupled, durable, replayable, high-throughput event streams** shared by multiple independent consumers.

---

## Kafka 4.x Foundation: Pure KRaft Mode

As of **Apache Kafka 4.0**, Apache ZooKeeper has been completely removed. Every Kafka 4.x cluster runs exclusively in **KRaft (Kafka Raft)** mode, where a quorum of controller nodes maintains cluster metadata (topics, partitions, leaders, ACLs, configurations) in an internal Raft-replicated log (\`__cluster_metadata\`).

Why this matters operationally:
1. **Single distributed system to secure and upgrade:** No separate ZooKeeper ensemble, separate JVM tuning, or split-brain metadata drift.
2. **Millions of partitions supported:** Metadata updates stream incrementally to brokers rather than requiring full ZooKeeper tree reloads during controller failover, shrinking controller recovery from minutes to milliseconds.
3. **Java 17+ baseline:** Kafka 4.x brokers and Connect require Java 17 (clients require Java 11+).

---

## Partitioning Strategy: Ordering vs. Throughput vs. Skew

A Kafka **partition** is the atomic unit of **ordering**, **storage**, and **consumer parallelism**. Within a single partition, offsets strictly increase (\`0, 1, 2, ...\`) and messages are read in exact append order. Across different partitions, Kafka provides **zero ordering guarantees**.

### How Producers Choose a Partition

| Key Present? | Default Strategy | Ordering Guarantee | Primary Risk |
|---|---|---|---|
| **Yes** (\`key = customer_id\`) | Deterministic hash (\`murmur2(key) % num_partitions\`) | Strict per-key ordering | **Hot-key skew** if one key dominates traffic |
| **No** (\`key = null\`) | **Sticky Partitioner** (fills one batch per partition before rotating) | None (maximizes batching & compression) | Events for the same entity scatter across partitions |

### Choosing the Right Partition Count

Suppose Northstar Commerce ingests **50 MB/s** of clickstream events at peak, and each single consumer instance can deserialize, validate, and write **5 MB/s** to downstream storage:

- **Minimum throughput partitions:** \`ceil(50 / 5) = 10\` partitions.
- **Headroom rule of thumb:** Provision **2x–3x peak** (e.g., **32 partitions**) because **you can increase partition counts later, but you can NEVER decrease them** — and increasing partitions changes \`hash(key) % N\`, breaking key-to-partition affinity for active stateful consumers!
- **Why not just create 10,000 partitions per topic?** Each partition creates open file handles (log + index + timeindex segments), increases end-to-end replication latency, consumes controller metadata memory, and lengthens consumer rebalance coordination. Most production topics land between **6 and 128 partitions** depending on throughput.

### Defending Against Hot-Key Skew

If \`customer_id = "corp-001"\` produces 40% of all events, hashing by \`customer_id\` starves every other partition. Production teams mitigate hot keys using:
1. **Compound keys** when finer ordering suffices — e.g., \`customer_id + ":" + session_id\` or \`warehouse_id + ":" + sku\`.
2. **Key salting** (\`key + "#" + (seq % K)\`) for stateless downstream aggregation, then performing a two-stage aggregation (partial sum per salted key → final sum per logical key).
3. **Dedicated high-volume topics** isolating VIP/enterprise tenants from standard retail traffic (bulkhead isolation).`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m1-l1-q1',
              prompt:
                'Northstar Commerce hashes order events by `customer_id` into an 8-partition topic. Traffic grows 4x, so an engineer runs `kafka-topics --alter --partitions 32`. What immediate side effect breaks stateful downstream consumers reading by `customer_id`?',
              options: [
                'Kafka automatically re-hashes and moves all historical messages into the 32 partitions, pausing reads for hours.',
                'Existing messages stay in partitions 0–7 while new events for the same `customer_id` hash to different partitions, breaking per-customer ordering across the boundary.',
                'The Sticky Partitioner disables itself and drops messages whose key is null.',
                'KRaft refuses partition expansion once a topic has non-zero offsets.',
              ],
              answer: 1,
              explanation:
                'Kafka never re-shuffles existing log segments when you add partitions. Because `murmur2(key) % 32` produces different partition numbers than `murmur2(key) % 8`, new events for an existing customer land on a different partition than older unread events, violating per-key ordering and splitting stateful joins until old records drain.',
              tags: ['kafka-partitioning', 'ordering'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Consumer Rebalancing: Eager → Cooperative Sticky → KIP-848

Inside a **consumer group**, each partition is assigned to **at most one consumer** at a time. When a consumer joins (autoscaling up), leaves (rolling deployment), or misses its heartbeat (\`session.timeout.ms\`) or poll interval (\`max.poll.interval.ms\`), Kafka triggers a **rebalance** to redistribute partitions.

\`\`\`mermaid
flowchart LR
    subgraph Legacy["1. Eager Rebalance (Legacy)"]
        E1["All consumers STOP"] --> E2["Revoke ALL partitions"]
        E2 --> E3["Client leader recomputes"] --> E4["Resume ALL partitions"]
    end
    subgraph Coop["2. CooperativeStickyAssignor"]
        C1["Keep unaffected partitions"] --> C2["Revoke ONLY moving subset"]
        C2 --> C3["2nd sync reassigns moved subset"]
    end
    subgraph K848["3. Kafka 4.0 KIP-848 (group.protocol=consumer)"]
        K1["Broker Group Coordinator computes target"] --> K2["Heartbeat carries delta per member"]
        K2 --> K3["Only affected member revokes & hands off"]
    end
\`\`\`

### The Three Rebalance Generations

1. **Eager Protocol (Legacy \`RangeAssignor\` / \`RoundRobinAssignor\`):** "Stop-the-world." Every consumer revokes *all* of its partitions before anyone can resume. In a 64-consumer group, a single pod restart halts processing across all 64 pods!
2. **Incremental Cooperative Rebalancing (\`CooperativeStickyAssignor\`):** Still client-driven (a designated consumer leader computes assignments), but avoids global pauses by running two lightweight sync rounds: consumers keep their existing partitions and only revoke the minimal subset that must move to a new member.
3. **KIP-848 Next-Generation Consumer Rebalance Protocol (GA in Kafka 4.0):** Shifts assignment computation **from client libraries to the broker-side Group Coordinator**. Consumers simply send periodic heartbeats with \`group.protocol=consumer\`; the broker computes the target assignment (using server-side assignors such as \`uniform\` or \`range\`) and incrementally reconciles *only* the members whose partitions need to change — with **no global synchronization barrier**.

> **Operational tuning tip:** Always pair KIP-848 (or \`CooperativeStickyAssignor\`) with **Static Group Membership** (\`group.instance.id\`) for StatefulSets on Kubernetes. When a pod restarts cleanly within \`session.timeout.ms\`, Kafka hands back its exact partitions without triggering a rebalance at all.

---

## Producer Idempotence, Transactions & Exactly-Once Semantics (EOS)

Let's distinguish three often-confused guarantees:

1. **Idempotent Producer (\`enable.idempotence=true\`, default since Kafka 3.0+):**
   - The broker assigns the producer a **Producer ID (PID)** and the producer stamps every batch per partition with a monotonically increasing **sequence number** (\`0, 1, 2, ...\`).
   - If a network glitch drops the broker's \`ACK\` and the producer retries batch #42, the broker sees \`(PID, partition, seq=42)\` was already committed and deduplicates it silently — **zero duplicates from producer retries within a single session**.
   - Requires \`acks=all\` (writes survive leader crash when paired with \`min.insync.replicas=2\` and replication factor \`3\`).

2. **Kafka Transactions (Multi-Partition Atomic Writes & Consume-Transform-Produce EOS):**
   - Idempotence only covers *one partition* in *one producer session*. What if a stream processor reads from topic \`orders\`, writes enriched events to \`orders_enriched\` AND \`billing_events\`, and commits the input consumer offset? If it crashes halfway, downstream sees half a transaction!
   - By configuring a stable \`transactional.id\`, Kafka uses a **Transaction Coordinator** and an internal \`__transaction_state\` topic to run a **Two-Phase Commit (2PC)**:
     1. Producer calls \`begin_transaction()\`, writes records to output topics, and calls \`send_offsets_to_transaction()\` to include the input consumer offset inside the same atomic unit.
     2. Broker writes an atomic \`COMMIT\` (or \`ABORT\`) marker to all participating partitions.
     3. Downstream consumers set \`isolation.level=read_committed\`, instructing brokers to hide uncommitted or aborted records (Wait: \`read_uncommitted\` is still the default — forgetting \`read_committed\` breaks EOS!).
     4. **Zombie fencing:** If a stalled old producer wakes up with the same \`transactional.id\`, its older **producer epoch** is immediately rejected (\`ProducerFencedException\`).

\`\`\`python
# Production transactional consume-transform-produce loop (confluent-kafka)
producer_conf = {
    "bootstrap.servers": "kafka-1:9092,kafka-2:9092,kafka-3:9092",
    "acks": "all",
    "enable.idempotence": True,
    "transactional.id": "orders-enricher-p0",   # Stable per worker/partition
    "compression.type": "zstd",
    "linger.ms": 15,
}
consumer_conf = {
    "bootstrap.servers": "kafka-1:9092,kafka-2:9092,kafka-3:9092",
    "group.id": "orders-enricher",
    "group.protocol": "consumer",               # Kafka 4.0 KIP-848 protocol
    "enable.auto.commit": False,
    "isolation.level": "read_committed",        # Ignore aborted/uncommitted txns
}
\`\`\`

3. **When NOT to use Kafka Transactions:** Kafka transactions ONLY provide atomicity **inside Kafka** (Kafka → Kafka). If your sink is PostgreSQL, Snowflake, or an API, Kafka's 2PC cannot coordinate with the external database! In that case, use **at-least-once consumption + an idempotent external sink** (e.g., \`INSERT ... ON CONFLICT (event_id) DO NOTHING\` or Iceberg \`MERGE INTO\`), and commit consumer offsets only after the sink commit succeeds.

---

## Tiered Storage (KIP-405): Decoupling Retention from Broker Disks

Traditionally, keeping 90 days of clickstream history in Kafka meant provisioning massive NVMe EBS volumes on every broker (multiplied by 3x replication) — and replacing one failed broker meant copying terabytes over the cluster network.

**Kafka Tiered Storage (KIP-405)** splits every partition log into two tiers:
- **Local Tier (Broker NVMe/SSD):** Holds the active log segment and recent hours (e.g., \`local.retention.ms = 86400000\`, 24 hours) for sub-millisecond real-time tail reads straight from the OS page cache.
- **Remote Tier (S3 / GCS / Azure Blob):** As soon as a log segment rolls, a background \`RemoteLogManager\` copies it once (not 3x!) to cheap cloud object storage (\`retention.ms = 7776000000\`, 90 days). Consumers replaying old data read transparently through the exact same Kafka fetch API without touching local broker page cache.

### Local Practice Setup (macOS Apple Silicon & Ubuntu/Debian Linux — 8 GB RAM Friendly)

You can run a real **single-node Kafka 4.0 KRaft broker** (no ZooKeeper!) using ~600 MB RAM — safe even on an **8 GB Ryzen 3 3250U laptop** alongside your browser:

\`\`\`bash
# macOS (Apple Silicon / Intel) — install Docker Desktop or lightweight Colima
brew install colima docker docker-compose
colima start --cpu 2 --memory 4

# Ubuntu / Debian Linux — native Docker Engine (lowest RAM overhead!)
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-plugin
sudo usermod -aG docker "$USER"

# Run Kafka 4.0 in KRaft mode with strict 768 MB memory limit (works on both macOS & Linux)
docker run -d --name kafka4-kraft \\
  --memory=768m \\
  -p 9092:9092 \\
  -e KAFKA_NODE_ID=1 \\
  -e KAFKA_PROCESS_ROLES=broker,controller \\
  -e KAFKA_LISTENERS=PLAINTEXT://:9092,CONTROLLER://:9093 \\
  -e KAFKA_ADVERTISED_LISTENERS=PLAINTEXT://localhost:9092 \\
  -e KAFKA_CONTROLLER_LISTENER_NAMES=CONTROLLER \\
  -e KAFKA_LISTENER_SECURITY_PROTOCOL_MAP=CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT \\
  -e KAFKA_CONTROLLER_QUORUM_VOTERS=1@localhost:9093 \\
  -e KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR=1 \\
  -e KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR=1 \\
  -e KAFKA_TRANSACTION_STATE_LOG_MIN_ISR=1 \\
  -e KAFKA_HEAP_OPTS="-Xms256m -Xmx512m" \\
  apache/kafka:4.0.0

# Teardown when done to free RAM immediately
docker rm -f kafka4-kraft
\`\`\`

**Cost control:** Local Docker KRaft costs **$0**. Never leave a managed AWS MSK or Confluent Cloud Dedicated cluster idle overnight — an idle 3-broker \`kafka.m5.large\` MSK cluster costs ~$450/month even with zero messages.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'The read_uncommitted Silent Bug',
          md: 'Enabling `transactional.id` on the producer does **not** automatically shield consumers from aborted transactions! Unless consumers explicitly set `isolation.level=read_committed`, brokers happily serve records from rolled-back transactions, silently double-counting failed batches.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'truefalse',
              id: 'p8-m1-l1-q2',
              prompt:
                'In Apache Kafka 4.0 with KIP-848 enabled (`group.protocol=consumer`), the broker-side Group Coordinator computes partition assignments incrementally without requiring a global stop-the-world synchronization barrier across all consumers.',
              answer: true,
              explanation:
                'True. KIP-848 moves assignment calculation from a client-side group leader to the broker Group Coordinator and communicates per-member partition transitions via heartbeats, eliminating global stop-the-world pauses.',
              tags: ['kafka-rebalancing', 'kip-848'],
            },
            {
              kind: 'fill',
              id: 'p8-m1-l1-q3',
              prompt:
                'To ensure a Kafka consumer only reads records from committed transactions and skips aborted writes, you must configure `isolation.level` to `___`.',
              answers: [['read_committed']],
              explanation:
                'Setting `isolation.level=read_committed` tells the broker to filter out records belonging to aborted transactions and withhold records from open (in-progress) transactions until their commit marker is written.',
              tags: ['kafka-transactions', 'eos'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p8-m1-l1-ex1',
            title: 'Kafka Partitioning, Idempotence & Transactional Consumer Simulator',
            difficulty: 'advanced',
            tags: ['kafka-partitioning', 'kafka-transactions', 'eos', 'skew'],
            prompt: `Northstar Commerce captured a raw broker produce trace in \`data/broker_trace.json\`. Each entry in the JSON array represents a produce attempt arriving at a Kafka broker with fields:
- \`pid\` (int): Producer ID
- \`seq\` (int): Per-producer per-partition sequence number
- \`key\` (str): Partition key (e.g. \`"cust-001"\`)
- \`txn_id\` (str | null): Transaction ID, or \`null\` for non-transactional records
- \`txn_status\` (str): \`"committed"\`, \`"aborted"\`, or \`"none"\` (for non-transactional records)
- \`amount\` (float): Order amount in USD

Implement two functions in Python:
1. \`assign_partition(key: str, num_partitions: int) -> int\`: Deterministically map \`key\` to \`0 .. num_partitions - 1\` using \`zlib.crc32(key.encode("utf-8")) % num_partitions\`.
2. \`process_broker_trace(path: str, num_partitions: int = 4) -> dict\`:
   - Read the JSON array from \`path\`.
   - Route each event to \`partition = assign_partition(event["key"], num_partitions)\`.
   - **Idempotent deduplication**: Track seen \`(pid, partition, seq)\` tuples. If a duplicate \`(pid, partition, seq)\` arrives (a network retry), ignore it completely.
   - **\`read_committed\` filtering**: Keep only deduplicated events whose \`txn_status\` is \`"committed"\` or \`"none"\` (drop \`"aborted"\` transactions).
   - Return a dictionary with:
     - \`"committed_count"\`: int — total unique committed/non-transactional records kept
     - \`"deduplicated_retries"\`: int — number of duplicate \`(pid, partition, seq)\` retries dropped
     - \`"aborted_dropped"\`: int — number of unique aborted records dropped
     - \`"committed_revenue"\`: float — sum of \`amount\` across kept records, rounded to 2 decimal places
     - \`"partition_counts"\`: dict[int, int] — map of \`{0: count, ..., num_partitions-1: count}\` for kept records (include partitions with 0 count!)
     - \`"hot_partitions"\`: list[int] — sorted list of partition IDs holding strictly more than \`40%\` of \`committed_count\` (empty list if \`committed_count == 0\`).`,
            files: {
              'data/broker_trace.json': JSON.stringify(
                [
                  { pid: 101, seq: 0, key: 'corp-vip', txn_id: 'tx-1', txn_status: 'committed', amount: 120.0 },
                  { pid: 101, seq: 0, key: 'corp-vip', txn_id: 'tx-1', txn_status: 'committed', amount: 120.0 },
                  { pid: 101, seq: 1, key: 'corp-vip', txn_id: 'tx-1', txn_status: 'committed', amount: 80.5 },
                  { pid: 101, seq: 2, key: 'corp-vip', txn_id: 'tx-2', txn_status: 'aborted', amount: 999.0 },
                  { pid: 101, seq: 2, key: 'corp-vip', txn_id: 'tx-2', txn_status: 'aborted', amount: 999.0 },
                  { pid: 101, seq: 3, key: 'corp-vip', txn_id: 'tx-3', txn_status: 'committed', amount: 50.0 },
                  { pid: 101, seq: 4, key: 'corp-vip', txn_id: 'tx-3', txn_status: 'committed', amount: 75.25 },
                  { pid: 102, seq: 0, key: 'cust-10', txn_id: null, txn_status: 'none', amount: 40.0 },
                  { pid: 102, seq: 0, key: 'cust-10', txn_id: null, txn_status: 'none', amount: 40.0 },
                  { pid: 102, seq: 1, key: 'cust-22', txn_id: 'tx-4', txn_status: 'committed', amount: 60.0 },
                  { pid: 102, seq: 2, key: 'cust-35', txn_id: 'tx-5', txn_status: 'aborted', amount: 310.0 },
                  { pid: 103, seq: 0, key: 'corp-vip', txn_id: 'tx-6', txn_status: 'committed', amount: 110.0 },
                ],
                null,
                2
              ),
            },
            starter: `import json
import zlib


def assign_partition(key: str, num_partitions: int) -> int:
    # TODO: deterministic partition using zlib.crc32
    raise NotImplementedError


def process_broker_trace(path: str, num_partitions: int = 4) -> dict:
    # TODO: deduplicate (pid, partition, seq), filter read_committed, detect hot partitions
    raise NotImplementedError
`,
            hints: [
              'Start with `assign_partition`: call `zlib.crc32(key.encode("utf-8")) % num_partitions`. In Python 3, `zlib.crc32` always returns an unsigned 32-bit integer.',
              'Keep a `seen = set()` of `(ev["pid"], partition, ev["seq"])`. Check membership BEFORE checking `txn_status` so retried aborted records are counted as `deduplicated_retries`, not double-counted as aborted.',
              'Initialize `partition_counts = {p: 0 for p in range(num_partitions)}` so empty partitions still appear. A partition is hot when `committed_count > 0 and count / committed_count > 0.40`.',
            ],
            solution: `import json
import zlib


def assign_partition(key: str, num_partitions: int) -> int:
    return zlib.crc32(key.encode("utf-8")) % num_partitions


def process_broker_trace(path: str, num_partitions: int = 4) -> dict:
    with open(path, "r", encoding="utf-8") as f:
        events = json.load(f)

    seen: set[tuple[int, int, int]] = set()
    partition_counts: dict[int, int] = {p: 0 for p in range(num_partitions)}
    committed_count = 0
    deduplicated_retries = 0
    aborted_dropped = 0
    committed_revenue = 0.0

    for ev in events:
        part = assign_partition(ev["key"], num_partitions)
        dedup_key = (ev["pid"], part, ev["seq"])
        if dedup_key in seen:
            deduplicated_retries += 1
            continue
        seen.add(dedup_key)

        if ev["txn_status"] == "aborted":
            aborted_dropped += 1
            continue

        committed_count += 1
        committed_revenue += float(ev["amount"])
        partition_counts[part] += 1

    hot_partitions = sorted(
        p for p, c in partition_counts.items()
        if committed_count > 0 and (c / committed_count) > 0.40
    )

    return {
        "committed_count": committed_count,
        "deduplicated_retries": deduplicated_retries,
        "aborted_dropped": aborted_dropped,
        "committed_revenue": round(committed_revenue, 2),
        "partition_counts": partition_counts,
        "hot_partitions": hot_partitions,
    }
`,
            solutionExplanation: `Notice the exact order mirrors a real Kafka broker + \`read_committed\` consumer:
1. **Partition routing** happens deterministically from the record key. Notice \`corp-vip\` appears across two different producers (\`pid=101\` and \`pid=103\`), yet always lands on the same partition — creating a hot partition!
2. **Idempotent deduplication** keys on \`(pid, partition, seq)\` on the broker side, dropping 3 network retries immediately (including the retried aborted write).
3. **Transaction isolation (\`read_committed\`)** skips the 2 unique aborted records ($999 + $310) so downstream revenue equals exactly **$535.75** instead of inflating revenue by over $1,400.
4. **Skew detection** catches the partition holding all 5 \`corp-vip\` records (5/7 = 71.4% > 40%), flagging it for compound keying or salting.`,
            tests: [
              {
                name: 'assign_partition is deterministic and in range',
                code: `p1 = assign_partition("corp-vip", 4)
p2 = assign_partition("corp-vip", 4)
assert p1 == p2 and 0 <= p1 < 4, f"Expected deterministic partition in 0..3, got {p1}"
assert p1 == (zlib.crc32(b"corp-vip") % 4), "Must use zlib.crc32(key.encode('utf-8')) % num_partitions"`,
              },
              {
                name: 'deduplicates retries and drops aborted transactions accurately',
                code: `res = process_broker_trace("data/broker_trace.json", 4)
assert res["committed_count"] == 7, f"Expected 7 committed records, got {res['committed_count']}"
assert res["deduplicated_retries"] == 3, f"Expected 3 deduplicated retries, got {res['deduplicated_retries']}"
assert res["aborted_dropped"] == 2, f"Expected 2 aborted records dropped, got {res['aborted_dropped']}"
assert res["committed_revenue"] == 535.75, f"Expected revenue 535.75, got {res['committed_revenue']}"`,
              },
              {
                name: 'computes full partition distribution and identifies hot partition',
                code: `res = process_broker_trace("data/broker_trace.json", 4)
assert set(res["partition_counts"].keys()) == {0, 1, 2, 3}, f"Must include all partitions 0..3: {res['partition_counts']}"
assert sum(res["partition_counts"].values()) == 7, "Partition counts must sum to committed_count"
corp_part = assign_partition("corp-vip", 4)
assert res["hot_partitions"] == [corp_part], f"Expected hot partition [{corp_part}], got {res['hot_partitions']}"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Increasing partitions on a live keyed topic without draining or re-keying stateful consumers, silently breaking per-key ordering.',
        'Enabling transactional producers while leaving consumers on the default `isolation.level=read_uncommitted`.',
        'Using Kafka transactions to fake distributed atomicity with an external database instead of designing an idempotent sink.',
        'Setting `max.poll.interval.ms` too low for heavy batch transformations, causing endless rebalance loops ("rebalance storm").',
      ],
      troubleshooting: [
        {
          problem: 'Consumer group stays stuck in `PreparingRebalance` / `CompletingRebalance` and lag grows continuously.',
          fix: 'Check consumer logs for `CommitFailedException` or poll timeouts. Reduce `max.poll.records`, move slow external I/O off the poll loop, switch to KIP-848 (`group.protocol=consumer`) or `CooperativeStickyAssignor`, and assign static `group.instance.id` values.',
        },
        {
          problem: 'Producer throws `ProducerFencedException` during rolling deploys.',
          fix: 'Two live instances are using the same `transactional.id`. Ensure each stateful pod receives a unique deterministic `transactional.id` (e.g. tied to Kubernetes StatefulSet ordinal) and wait for old pods to terminate before starting replacements.',
        },
        {
          problem: 'One consumer instance runs at 100% CPU while sibling instances sit at 5% CPU.',
          fix: 'Inspect per-partition lag and message rates. A hot partition key is skewing traffic; redesign the key (compound key or salting) or isolate the heavy tenant into a dedicated topic.',
        },
      ],
      references: [
        {
          title: 'Apache Kafka 4.0 Documentation — Design, Transactions & KRaft',
          url: 'https://kafka.apache.org/documentation/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'KIP-848: The Next Generation of the Consumer Rebalance Protocol',
          url: 'https://cwiki.apache.org/confluence/display/KAFKA/KIP-848%3A+The+Next+Generation+of+the+Consumer+Rebalance+Protocol',
          publisher: 'Apache Kafka Community',
        },
        {
          title: 'KIP-405: Kafka Tiered Storage',
          url: 'https://cwiki.apache.org/confluence/display/KAFKA/KIP-405%3A+Kafka+Tiered+Storage',
          publisher: 'Apache Kafka Community',
        },
      ],
    },
    {
      id: 'p8-m1-l2-cdc-schema-duality',
      title: 'Kafka Connect, Debezium CDC, Schema Evolution & Stream-Table Duality',
      summary:
        'Capture every OLTP database mutation via Debezium WAL decoding, govern wire formats with Schema Registry compatibility modes, and materialize changelog streams into tables.',
      minutes: 45,
      tier: 'container',
      objectives: [
        'Explain why log-based Change Data Capture (Debezium) outperforms query-based polling on production OLTP databases.',
        'Parse Debezium CDC envelopes (`r`, `c`, `u`, `d`, tombstones, and source LSNs) and apply the Transactional Outbox pattern to prevent dual-write bugs.',
        'Evaluate Avro/JSON schema changes against BACKWARD, FORWARD, FULL, and transitive Schema Registry compatibility rules.',
        'Apply Stream-Table Duality to reconstruct exact point-in-time table snapshots from an append-only changelog stream.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Query Polling Fails Production OLTP Systems

Every growing company starts by extracting PostgreSQL tables into its warehouse with a cron job running \`SELECT * FROM orders WHERE updated_at > :last_run\`. At scale, query polling breaks in four painful ways:

1. **Silent hard-delete blindness:** If a row is \`DELETE\`d in PostgreSQL, no \`updated_at\` row exists to poll — your analytical lakehouse keeps ghost records forever.
2. **Missed intermediate states:** If an order moves \`placed → paid → shipped → cancelled\` within 4 minutes between 5-minute polls, analytics only sees \`cancelled\` and loses funnel conversion metrics.
3. **Production database contention:** Heavy range scans on \`updated_at\` contend with checkout transactions for shared buffer pool pages and I/O bandwidth.
4. **Clock skew & long transactions:** A transaction that started at \`12:00:01\` and committed at \`12:00:15\` can be permanently skipped by a poll that ran at \`12:00:05\` with watermark \`12:00:05\`.

**When NOT to use Debezium CDC:** If you only need a daily snapshot of a 5,000-row lookup table (e.g., country tax rates), a simple nightly \`pg_dump\` or \`dlt\`/Airbyte full extract is far simpler than managing PostgreSQL logical replication slots and Kafka Connect clusters.

---

## Kafka Connect & Debezium Log-Based CDC Architecture

**Kafka Connect** is Kafka's distributed integration runtime. Instead of writing bespoke ingestion scripts, you declare JSON connector configurations; Connect distributes **tasks** across worker nodes and persists connector state in three internal Kafka topics: \`connect-configs\`, \`connect-offsets\`, and \`connect-status\`.

**Debezium** runs as a Kafka Connect source connector that reads PostgreSQL's **Write-Ahead Log (WAL)** via logical replication (\`wal_level = logical\` and PostgreSQL's built-in \`pgoutput\` plugin).

\`\`\`mermaid
flowchart LR
    PG["PostgreSQL OLTP (wal_level=logical)"] -->|"1. Initial Snapshot + WAL Stream"| Slot["Replication Slot (pgoutput)"]
    Slot -->|"2. CDC Envelopes"| Debezium["Kafka Connect (Debezium Worker)"]
    Debezium -->|"3. Validate Schema ID"| SR["Schema Registry"]
    Debezium -->|"4. Keyed Changelog Topic"| Kafka["Kafka Topic (orders.cdc, compacted)"]
    Kafka -->|"5a. Real-time Fraud/Metrics"| Stream["Spark / Flink Stream"]
    Kafka -->|"5b. Lakehouse Sync"| Iceberg["Apache Iceberg Table"]
\`\`\`

### Anatomy of a Debezium CDC Envelope

Every mutation produces a structured envelope keyed by the table's primary key:

\`\`\`json
{
  "before": { "order_id": 9042, "status": "placed", "total_cents": 8500 },
  "after":  { "order_id": 9042, "status": "shipped", "total_cents": 8500 },
  "source": { "db": "northstar", "table": "orders", "lsn": 45018824, "ts_ms": 1764680400120 },
  "op": "u",
  "ts_ms": 1764680400185
}
\`\`\`

- **\`op = "r"\`**: Initial consistent snapshot read when the connector starts for the first time.
- **\`op = "c"\`**: \`INSERT\` (\`before\` is \`null\`, \`after\` has the new row).
- **\`op = "u"\`**: \`UPDATE\` (both \`before\` and \`after\` populated; in PostgreSQL set \`REPLICA IDENTITY FULL\` on the table if you need all unchanged columns in \`before\`).
- **\`op = "d"\`**: \`DELETE\` (\`before\` has the deleted row, \`after\` is \`null\`). Immediately followed by a **tombstone record** (\`key = pk, value = null\`) so Kafka's **log compaction** knows it can eventually physically purge the key!

### The Transactional Outbox Pattern (Solving Dual Writes)

Direct CDC exposes internal database schemas to downstream consumers — if an application engineer renames a column in the OLTP database, downstream pipelines break. Worse, if a microservice tries to update PostgreSQL *and* call \`producer.send()\` directly, a crash between the two creates a **dual-write inconsistency**.

The **Transactional Outbox Pattern** solves both:
1. Within the **same PostgreSQL ACID transaction**, the service updates its domain tables AND inserts a clean, versioned domain event into an \`outbox_events\` table.
2. Debezium tails \`outbox_events\` (using its \`EventRouter\` Single Message Transform) and publishes clean domain events to Kafka — guaranteeing atomicity without exposing internal schema churn!

### Worked Walkthrough: Initial Snapshot + Streaming Hand-Off Without Duplicates or Gaps

Suppose Northstar Commerce’s \`orders\` table already holds **50 million rows** when you deploy Debezium for the first time. How does Debezium read all 50 million historical rows *and* stream live changes without missing an order committed during the 20-minute snapshot?

1. **Snapshot Phase (\`op = "r"\`):** Debezium opens a PostgreSQL repeatable-read snapshot transaction, records the exact WAL **LSN (Log Sequence Number)** at the moment the snapshot starts (e.g., \`lsn = 45,000,000\`), creates the replication slot, and streams all 50 million rows in chunks as \`op = "r"\` events.
2. **WAL Catch-Up Phase:** Once the snapshot finishes, Debezium resumes reading the replication slot starting from \`lsn = 45,000,000\`. Any orders committed *during* the 20-minute snapshot were captured in the WAL and are now emitted in exact commit order!
3. **Incremental Snapshots (Zero-Lock Re-Snapshots):** If you later add a new table (\`order_shipments\`) to a live connector, Debezium’s **signaling table** (\`debezium_signal\`) interleaves small chunked \`SELECT\` batches with live WAL events using watermark windows — avoiding long-running transactions that bloat PostgreSQL \`VACUUM\`!

#### \`REPLICA IDENTITY DEFAULT\` vs. \`FULL\` on \`UPDATE\` / \`DELETE\`

By default, PostgreSQL’s WAL only logs the **primary key** inside \`before\` for updates and deletes (\`REPLICA IDENTITY DEFAULT\`). Notice the real payload difference:
- With \`DEFAULT\`, an \`UPDATE orders SET status = 'shipped' WHERE order_id = 9042\` emits \`before: null\` (only the Kafka key has \`order_id: 9042\`) and \`after: {order_id: 9042, status: "shipped", total_cents: 8500}\`. For \`DELETE\`, \`before\` only holds \`{"order_id": 9042}\`.
- If downstream Flink/Spark jobs need the *previous* \`status\` or \`total_cents\` during an \`UPDATE\` or \`DELETE\`, run \`ALTER TABLE orders REPLICA IDENTITY FULL;\` — at the cost of roughly 2x WAL disk/network volume on update-heavy tables.

### Real-World Application: Northstar Commerce’s Checkout Outbox

When Northstar’s Checkout Service marks an order paid, **six downstream teams** care: Inventory Reservation, Loyalty Points, Fraud Scoring, Shipping Labels, Customer Email Notifications, and the Iceberg Lakehouse. Instead of coupling checkout code to six webhooks or letting analytics break whenever a backend engineer renames \`total_cents\` to \`gross_amount_cents\`, Checkout runs one atomic transaction:

\`\`\`sql
BEGIN;
  UPDATE orders SET status = 'paid', updated_at = NOW() WHERE order_id = 9042;
  INSERT INTO outbox_events (id, aggregatetype, aggregateid, type, payload)
  VALUES (
    gen_random_uuid(),
    'order',
    '9042',
    'OrderPaid.v1',
    '{"order_id": 9042, "customer_id": 4821, "amount_usd": 85.00, "currency": "USD"}'::jsonb
  );
COMMIT;
\`\`\`

Debezium’s \`EventRouter\` SMT routes \`aggregatetype = 'order'\` to Kafka topic \`outbox.event.order\`, sets the Kafka message key to \`aggregateid\` (\`9042\` for per-order ordering), and deletes or partitions away old outbox rows cleanly.`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Watch Your PostgreSQL Replication Slot Disk Usage!',
          md: 'PostgreSQL retains WAL segments on disk until the Debezium replication slot acknowledges them. If your Kafka Connect worker crashes on Friday night and nobody notices until Monday, unconsumed WAL files can fill the primary database disk and take down checkout! Always set `max_slot_wal_keep_size` in PostgreSQL and alert on replication slot lag.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m1-l2-q1',
              prompt:
                'Why does Debezium emit a second Kafka message with `value = null` (a tombstone) immediately after an `op = "d"` delete envelope?',
              options: [
                'To reset the PostgreSQL WAL LSN back to zero.',
                'To signal Kafka log compaction that all older records for that primary key can be physically removed from the compacted topic.',
                'To trigger an immediate consumer group rebalance.',
                'Because Avro cannot serialize JSON objects containing `null` fields.',
              ],
              answer: 1,
              explanation:
                'Kafka log compaction only understands record keys and `null` values as deletion markers. Without a tombstone (`value = null`), Kafka compaction would preserve the `op = "d"` event forever instead of garbage-collecting deleted keys.',
              tags: ['debezium-cdc', 'kafka-compaction'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Schema Registry & Schema Evolution Compatibility Modes

Passing raw schemaless JSON through Kafka works until an upstream team renames \`price\` to \`unit_price\` or changes \`zip_code\` from string to integer, silently crashing 14 downstream pipelines at 3 AM.

**Schema Registry** (e.g., Confluent Schema Registry, Apicurio Registry, AWS Glue Schema Registry) stores versioned Avro, Protobuf, or JSON schemas under a **subject** (typically \`<topic>-value\`). Every message carries a 5-byte prefix: **1 magic byte (\`0x00\`) + 4-byte Schema ID**, followed by compact binary Avro payload (no repeated field names!).

### Compatibility Modes — Who Upgrades First?

| Compatibility Mode | Rule (New Schema vs. Previous) | Allowed Changes | Upgrade Order |
|---|---|---|---|
| **\`BACKWARD\`** *(default)* | **New consumers** can read data written by **old producers** (v_N-1) | Delete fields; add **optional** fields *with a default value* | Upgrade **consumers first**, then producers |
| **\`FORWARD\`** | **Old consumers** can read data written by **new producers** | Add new fields (old readers ignore them); delete fields that had default values | Upgrade **producers first**, then consumers |
| **\`FULL\`** | Both backward AND forward compatible | Only add optional fields with defaults, or remove optional fields that already had defaults | Upgrade consumers & producers in **any order** |
| **\`*_TRANSITIVE\`** | Same rules checked against **ALL** prior versions (v1..v_N-1), not just the immediately preceding version | Strictest safety when topics retain multi-year history (e.g., Tiered Storage!) | Essential for long-retention replay |
| **\`NONE\`** | No compatibility checks enforced | Any breaking change allowed | Avoid in production |

> **Golden rule of Schema Evolution:** Never rename a field in place, never change a field's type from \`string\` to \`int\` in place, and always give newly added fields a default value (e.g., \`{"name": "coupon_code", "type": ["null", "string"], "default": null}\`).

### Worked Walkthrough: Wire Format & Evolution From v1 → v2 → Rejected v3

Why do production teams pick **Avro + Schema Registry** over plain JSON on high-volume topics? Every plain JSON message repeats every key name (\`"customer_id":\`, \`"order_ts":\`, \`"total_cents":\`) in every single event. With Avro + Schema Registry:
- **Wire Payload Layout:** \`[0x00 (1 magic byte)] + [Schema ID (4-byte big-endian int, e.g. 42)] + [Compact Binary Avro Bytes]\`.
- **Bandwidth Impact:** A 420-byte JSON order event shrinks to **~135 bytes** — cutting Kafka broker disk, cross-AZ replication, and Tiered Storage costs by **~65%**!

Now trace three real pull requests on \`orders-value\` configured with \`BACKWARD_TRANSITIVE\`:

\`\`\`json
// v1 (initial schema — Schema ID 1)
{
  "type": "record",
  "name": "OrderEvent",
  "fields": [
    {"name": "order_id", "type": "long"},
    {"name": "amount_usd", "type": "double"}
  ]
}
\`\`\`

- **PR #1 (v2 — ALLOWED):** Adds \`{"name": "coupon_code", "type": ["null", "string"], "default": null}\`. When a v2 Spark consumer reads a historical v1 message stamped with Schema ID 1, Avro’s schema resolution automatically substitutes \`coupon_code = null\`.
- **PR #2 (v3 — REJECTED by HTTP 409 Conflict):** Renames \`amount_usd\` to \`total_usd\` (or adds \`warehouse_id\` without a \`default\`). Even if you only intended to migrate \`amount_usd\`, Schema Registry sees a removed required field or a new un-defaulted required field and rejects the registration before a single broken byte enters Kafka!

---

## Stream-Table Duality

Stream-Table Duality (popularized by Jay Kreps and Martin Kleppmann) is one of the deepest ideas in data engineering:

- **A table is a stream paused at a point in time:** Replay every Debezium CDC event from offset \`0\` through offset \`k\`, applying \`c\`/\`u\` as upserts and \`d\`/tombstones as deletes, and you obtain the exact state of the PostgreSQL table at offset \`k\`.
- **A stream is the changelog of a table:** Every mutation to a table emits an ordered change event.

This duality explains why **Apache Iceberg**, **Delta Lake**, **Kafka compacted topics (KTables)**, and **Spark Structured Streaming** all fit together cleanly: CDC turns operational tables into streams, stream processors join/enrich them, and lakehouse sinks materialize those streams back into queryable analytical tables.

### Local Container Stack (macOS Apple Silicon & Ubuntu/Debian Linux — 8 GB RAM Budget)

Running Kafka + Postgres + Debezium Connect together fits in ~2.2 GB RAM if you cap JVM heaps:

\`\`\`yaml
# docker-compose.cdc.yml (save locally; works identically on macOS Colima/Docker & Ubuntu Linux)
services:
  postgres:
    image: postgres:17-alpine
    command: ["postgres", "-c", "wal_level=logical", "-c", "max_slot_wal_keep_size=256MB"]
    environment:
      POSTGRES_USER: de
      POSTGRES_PASSWORD: devpassword
      POSTGRES_DB: northstar
    ports: ["5432:5432"]
    deploy:
      resources: { limits: { memory: 256M } }

  kafka:
    image: apache/kafka:4.0.0
    environment:
      KAFKA_NODE_ID: 1
      KAFKA_PROCESS_ROLES: broker,controller
      KAFKA_LISTENERS: PLAINTEXT://:9092,CONTROLLER://:9093
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://kafka:9092
      KAFKA_CONTROLLER_LISTENER_NAMES: CONTROLLER
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT
      KAFKA_CONTROLLER_QUORUM_VOTERS: 1@kafka:9093
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_HEAP_OPTS: "-Xms256m -Xmx512m"
    deploy:
      resources: { limits: { memory: 768M } }

  connect:
    image: quay.io/debezium/connect:3.0.0.Final
    depends_on: [kafka, postgres]
    ports: ["8083:8083"]
    environment:
      BOOTSTRAP_SERVERS: kafka:9092
      GROUP_ID: 1
      CONFIG_STORAGE_TOPIC: connect_configs
      OFFSET_STORAGE_TOPIC: connect_offsets
      STATUS_STORAGE_TOPIC: connect_status
      HEAP_OPTS: "-Xms256m -Xmx768m"
    deploy:
      resources: { limits: { memory: 1024M } }
\`\`\`

\`\`\`bash
# Start & inspect connectors (macOS & Linux)
docker compose -f docker-compose.cdc.yml up -d
curl -s http://localhost:8083/connectors

# Teardown & reclaim disk/RAM
docker compose -f docker-compose.cdc.yml down -v
\`\`\``,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Safe Expand-Contract Migrations for Breaking Schema Changes',
          md: 'When you genuinely must change a column type (`int` → `string`) or rename a core business field without breaking `BACKWARD_TRANSITIVE` consumers, use **Expand-Contract** across two releases: (1) **Expand:** add the new optional field (`"default": null`) alongside the old field and dual-populate both in the producer; (2) migrate all downstream consumers and Iceberg models to the new field; (3) **Contract** (or cut a new versioned topic `orders.v2`) once zero readers depend on the legacy field.',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m1-l2-q2',
              prompt:
                'Northstar Commerce keeps 90 days of order events in Kafka Tiered Storage using `BACKWARD_TRANSITIVE` compatibility. A developer adds a new required field `{"name": "tax_region", "type": "string"}` with **no default value**. What does Schema Registry do?',
              options: [
                'Accepts it because adding fields is always backward compatible.',
                'Rejects it because a new consumer reading older messages lacking `tax_region` has no default value to substitute.',
                'Accepts it only if `group.protocol=consumer` is set.',
                'Automatically rewrites all 90 days of historical messages in S3 with `tax_region = ""`.',
              ],
              answer: 1,
              explanation:
                'Under `BACKWARD` (and `BACKWARD_TRANSITIVE`), a new schema must be able to deserialize older payloads. Adding a field without a default value breaks deserialization of older messages that do not contain that field, so Schema Registry rejects the registration.',
              tags: ['schema-registry', 'schema-evolution'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p8-m1-l2-ex1',
            title: 'Debezium CDC Stream-Table Materializer & Schema Compatibility Checker',
            difficulty: 'advanced',
            tags: ['debezium-cdc', 'stream-table-duality', 'schema-evolution'],
            prompt: `In this exercise you will implement both halves of a real CDC ingestion pipeline:

**Part 1 — \`materialize_cdc_table(jsonl_path: str) -> dict[int, dict]\`**
Read the Debezium CDC event stream from \`data/orders_cdc.jsonl\` (one JSON object per line). Each line has:
- \`key\`: \`{"order_id": <int>}\`
- \`value\`: either \`null\` (a Kafka tombstone) OR a Debezium envelope with \`op\` (\`"r"\`, \`"c"\`, \`"u"\`, \`"d"\`), \`after\` (dict or null), and \`source\` (\`{"lsn": <int>}\`).

Your function must handle **at-least-once duplicates and out-of-order replays**:
- Track the highest processed \`lsn\` per \`order_id\`.
- If an envelope arrives with \`source.lsn <= last_lsn\` for that \`order_id\`, ignore it (stale/duplicate delivery).
- For \`op\` in \`("r", "c", "u")\`: upsert \`table[order_id] = dict(value["after"])\` and update \`last_lsn\`.
- For \`op == "d"\`: remove \`order_id\` from \`table\` (if present) and update \`last_lsn\`.
- For tombstones (\`value is None\`): ignore safely (do not crash, and do not delete a row that was recreated at a later LSN — in this dataset tombstones simply follow \`"d"\` events).
- Return the final materialized table mapping \`order_id -> row_dict\`.

**Part 2 — \`check_schema_compatibility(old_schema: dict, new_schema: dict, mode: str) -> tuple[bool, list[str]]\`**
Each schema is an Avro-like dict: \`{"fields": [{"name": str, "type": str, "has_default": bool}, ...]}\`.
Compare \`old_schema\` and \`new_schema\` and check compatibility for \`mode\` in \`{"BACKWARD", "FORWARD", "FULL"}\`:
- **Type change**: If a field exists in both schemas with a different \`type\`, it breaks BOTH \`BACKWARD\` and \`FORWARD\`.
- **\`BACKWARD\` violation**: Adding a field in \`new_schema\` that was not in \`old_schema\` with \`has_default == False\` (new reader cannot read old records).
- **\`FORWARD\` violation**: Removing a field from \`old_schema\` that is missing in \`new_schema\` with \`has_default == False\` (old reader cannot read new records).
- **\`FULL\`**: Must satisfy BOTH \`BACKWARD\` and \`FORWARD\`.
- Return \`(len(errors) == 0, errors)\` where \`errors\` is a list of human-readable strings explaining each violation.`,
            files: {
              'data/orders_cdc.jsonl': [
                JSON.stringify({ key: { order_id: 101 }, value: { op: 'r', before: null, after: { order_id: 101, status: 'placed', total: 50.0 }, source: { lsn: 100 } } }),
                JSON.stringify({ key: { order_id: 102 }, value: { op: 'r', before: null, after: { order_id: 102, status: 'placed', total: 120.0 }, source: { lsn: 100 } } }),
                JSON.stringify({ key: { order_id: 101 }, value: { op: 'u', before: { order_id: 101, status: 'placed', total: 50.0 }, after: { order_id: 101, status: 'shipped', total: 50.0 }, source: { lsn: 140 } } }),
                JSON.stringify({ key: { order_id: 101 }, value: { op: 'u', before: null, after: { order_id: 101, status: 'paid_stale', total: 50.0 }, source: { lsn: 120 } } }),
                JSON.stringify({ key: { order_id: 103 }, value: { op: 'c', before: null, after: { order_id: 103, status: 'placed', total: 75.5 }, source: { lsn: 150 } } }),
                JSON.stringify({ key: { order_id: 102 }, value: { op: 'd', before: { order_id: 102, status: 'placed', total: 120.0 }, after: null, source: { lsn: 160 } } }),
                JSON.stringify({ key: { order_id: 102 }, value: null }),
                JSON.stringify({ key: { order_id: 103 }, value: { op: 'c', before: null, after: { order_id: 103, status: 'placed', total: 75.5 }, source: { lsn: 150 } } }),
                JSON.stringify({ key: { order_id: 103 }, value: { op: 'u', before: { order_id: 103, status: 'placed', total: 75.5 }, after: { order_id: 103, status: 'delivered', total: 75.5 }, source: { lsn: 185 } } }),
              ].join('\n'),
            },
            starter: `import json


def materialize_cdc_table(jsonl_path: str) -> dict[int, dict]:
    # TODO: apply CDC events respecting per-key source.lsn ordering
    raise NotImplementedError


def check_schema_compatibility(
    old_schema: dict, new_schema: dict, mode: str
) -> tuple[bool, list[str]]:
    # TODO: validate BACKWARD, FORWARD, or FULL compatibility
    raise NotImplementedError
`,
            hints: [
              'For `materialize_cdc_table`, maintain `table = {}` and `last_lsn = {}`. Skip lines where `record["value"] is None`, and skip envelopes where `lsn <= last_lsn.get(oid, -1)`.',
              'For `check_schema_compatibility`, index both schemas by field name: `old_fields = {f["name"]: f for f in old_schema["fields"]}` and similarly for `new_fields`.',
              'Check three categories: (1) shared names with mismatched `type` (always an error); (2) added fields (`name not in old_fields`) without `has_default` when mode is `BACKWARD` or `FULL`; (3) removed fields (`name not in new_fields`) without `has_default` when mode is `FORWARD` or `FULL`.',
            ],
            solution: `import json


def materialize_cdc_table(jsonl_path: str) -> dict[int, dict]:
    table: dict[int, dict] = {}
    last_lsn: dict[int, int] = {}

    with open(jsonl_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            record = json.loads(line)
            val = record.get("value")
            if val is None:
                continue  # tombstone for Kafka log compaction

            oid = int(record["key"]["order_id"])
            lsn = int(val["source"]["lsn"])
            if lsn <= last_lsn.get(oid, -1):
                continue  # stale or duplicate delivery

            last_lsn[oid] = lsn
            op = val["op"]
            if op in ("r", "c", "u"):
                table[oid] = dict(val["after"])
            elif op == "d":
                table.pop(oid, None)

    return table


def check_schema_compatibility(
    old_schema: dict, new_schema: dict, mode: str
) -> tuple[bool, list[str]]:
    if mode not in ("BACKWARD", "FORWARD", "FULL"):
        raise ValueError(f"Unsupported mode: {mode}")

    old_fields = {f["name"]: f for f in old_schema["fields"]}
    new_fields = {f["name"]: f for f in new_schema["fields"]}
    errors: list[str] = []

    for name, old_f in old_fields.items():
        if name in new_fields and new_fields[name]["type"] != old_f["type"]:
            errors.append(
                f"Type changed for '{name}': {old_f['type']} -> {new_fields[name]['type']}"
            )

    if mode in ("BACKWARD", "FULL"):
        for name, new_f in new_fields.items():
            if name not in old_fields and not new_f.get("has_default", False):
                errors.append(f"BACKWARD violation: added required field '{name}' without default")

    if mode in ("FORWARD", "FULL"):
        for name, old_f in old_fields.items():
            if name not in new_fields and not old_f.get("has_default", False):
                errors.append(f"FORWARD violation: removed field '{name}' that had no default")

    return (len(errors) == 0, errors)
`,
            solutionExplanation: `Tracking \`source.lsn\` per primary key makes your CDC consumer **idempotent and resilient to out-of-order replays**: order \`101\` stays \`"shipped"\` (\`lsn=140\`) instead of regressing to \`"paid_stale"\` (\`lsn=120\`), order \`102\` is cleanly deleted (\`op="d"\` + tombstone), and duplicate \`lsn=150\` for order \`103\` is ignored. Meanwhile, \`check_schema_compatibility\` encodes the exact mental model behind Confluent/Apicurio Schema Registry rules.`,
            tests: [
              {
                name: 'materializes CDC changelog accurately with LSN ordering and deletes',
                code: `tbl = materialize_cdc_table("data/orders_cdc.jsonl")
assert set(tbl.keys()) == {101, 103}, f"Expected keys {{101, 103}}, got {set(tbl.keys())}"
assert tbl[101]["status"] == "shipped", f"Stale LSN 120 must not overwrite LSN 140; got {tbl[101]}"
assert tbl[103]["status"] == "delivered" and tbl[103]["total"] == 75.5, f"Unexpected row 103: {tbl[103]}"`,
              },
              {
                name: 'validates BACKWARD, FORWARD, and FULL schema compatibility rules',
                code: `v1 = {"fields": [
    {"name": "order_id", "type": "long", "has_default": False},
    {"name": "total", "type": "double", "has_default": False},
    {"name": "legacy_note", "type": "string", "has_default": True},
]}
v2_add_opt = {"fields": v1["fields"] + [{"name": "coupon", "type": "string", "has_default": True}]}
v2_add_req = {"fields": v1["fields"] + [{"name": "tax_region", "type": "string", "has_default": False}]}
v2_drop_req = {"fields": [v1["fields"][0], v1["fields"][2]]}
v2_type_chg = {"fields": [{"name": "order_id", "type": "string", "has_default": False}, v1["fields"][1], v1["fields"][2]]}

ok, errs = check_schema_compatibility(v1, v2_add_opt, "FULL")
assert ok and not errs, f"Adding defaulted field should be FULL compatible: {errs}"

ok_b, _ = check_schema_compatibility(v1, v2_add_req, "BACKWARD")
ok_f, _ = check_schema_compatibility(v1, v2_add_req, "FORWARD")
assert not ok_b and ok_f, "Adding required field must fail BACKWARD but pass FORWARD"

ok_b2, _ = check_schema_compatibility(v1, v2_drop_req, "BACKWARD")
ok_f2, _ = check_schema_compatibility(v1, v2_drop_req, "FORWARD")
assert ok_b2 and not ok_f2, "Removing non-defaulted field must pass BACKWARD but fail FORWARD"

ok_t, errs_t = check_schema_compatibility(v1, v2_type_chg, "BACKWARD")
assert not ok_t and len(errs_t) >= 1, "Type change must fail compatibility"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Leaving `REPLICA IDENTITY DEFAULT` on PostgreSQL tables and wondering why `before` only contains the primary key on `UPDATE` events.',
        'Using `BACKWARD` instead of `BACKWARD_TRANSITIVE` on topics with multi-month retention where consumers replay events across 3+ schema versions.',
        'Forgetting `max_slot_wal_keep_size` on PostgreSQL, letting an offline Debezium connector exhaust primary OLTP disk space.',
      ],
      troubleshooting: [
        {
          problem: 'Debezium fails with `PSQLException: ERROR: logical decoding requires wal_level >= logical`.',
          fix: 'Set `wal_level = logical` in `postgresql.conf` (or RDS parameter group `rds.logical_replication = 1`) and restart PostgreSQL — changing `wal_level` requires a server restart.',
        },
        {
          problem: 'Schema Registry returns HTTP 409 Conflict (`Schema being registered is incompatible with an earlier schema`).',
          fix: 'Inspect the diff against the subject compatibility mode. Add default values for new fields, avoid in-place renames/type changes, or introduce a versioned topic (`orders.v2`) for truly breaking domain changes.',
        },
      ],
      references: [
        {
          title: 'Debezium PostgreSQL Connector Reference',
          url: 'https://debezium.io/documentation/reference/stable/connectors/postgresql.html',
          publisher: 'Debezium / Red Hat',
        },
        {
          title: 'Confluent Schema Registry — Schema Evolution and Compatibility',
          url: 'https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html',
          publisher: 'Confluent',
        },
        {
          title: 'Apache Kafka Connect Documentation',
          url: 'https://kafka.apache.org/documentation/#connect',
          publisher: 'Apache Software Foundation',
        },
      ],
    },
    {
      id: 'p8-m1-l3-advanced-spark4',
      title: 'Advanced Apache Spark 4: AQE, Skew, Unified Memory & Structured Streaming State',
      summary:
        'Optimize distributed Spark 4 batch and streaming jobs using AQE internals, key salting, unified executor memory tuning, RocksDB state stores, transformWithState, and lakehouse sinks.',
      minutes: 70,
      tier: 'local',
      objectives: [
        'Explain how Spark Adaptive Query Execution (AQE) uses runtime shuffle statistics to coalesce partitions, switch join strategies, and split skewed partitions.',
        'Mitigate severe data skew beyond AQE using null isolation and salted joins.',
        'Calculate exact Spark executor memory pools (Reserved, Execution, Storage, User, Off-Heap Overhead) to diagnose spills and OOM kills.',
        'Design scalable Spark 4 Structured Streaming pipelines using RocksDB state stores, `transformWithState`, watermarks, and ACID Delta/Iceberg sinks.',
        'Choose between Spark Structured Streaming (micro-batch and Real-time Mode) and Apache Flink using five workload properties, and record the decision in an ADR with a review trigger.',
      ],
      blocks: [
        {
          type: 'text',
          md: `## Why Default Spark Jobs Crawl or Crash at Terabyte Scale

You write a clean 20-line PySpark join between \`clickstream_events\` (2 TB) and \`customers\` (15 GB). On your 100 MB laptop test file it finishes in 4 seconds. In production on a 16-node cluster:
- 199 of 200 tasks finish in 12 seconds, while **task #147 runs for 48 minutes** and dies with \`ExecutorLostFailure (Exit code 137 — OOMKilled)\`.
- Or a 24/7 Structured Streaming job runs smoothly for 3 days, then JVM garbage-collection pauses spike to 40 seconds per micro-batch until the job collapses because unbounded session state blew out the JVM heap.

At scale, writing Spark code is 20% DataFrame syntax and 80% understanding **physical execution**: shuffles, memory pools, skew, and state management.

**When NOT to use Spark:** If your dataset fits under ~50–100 GB of Parquet and runs as a single batch job, **DuckDB** or **Polars** on one machine will often run **5x–10x faster at 1/10th the cost** with zero JVM or cluster startup overhead. Reach for Spark when data exceeds single-node memory/disk, when you need horizontal cluster parallelism, or when you operate continuous fault-tolerant distributed streams.

---

## Adaptive Query Execution (AQE) Deep Dive

Before AQE, Spark's Catalyst optimizer committed to a static physical plan *before* reading a single byte of data — relying on table statistics that were frequently missing or stale (e.g., after a selective \`WHERE country = 'DE'\` filter).

**AQE** (enabled by default: \`spark.sql.adaptive.enabled = true\`) pauses at every **shuffle stage boundary**, reads the *actual* shuffle map output byte sizes, and re-optimizes the remaining DAG on the fly:

\`\`\`mermaid
flowchart LR
    S1["Stage 1: Map & Shuffle Write"] --> Stats["Shuffle Map Statistics (Actual Bytes per Partition)"]
    Stats --> AQE{"AQE Runtime Re-Optimizer"}
    AQE -->|"Many tiny partitions"| Coal["Coalesce Shuffle Partitions (Target ~64 MB)"]
    AQE -->|"Filtered side <= Broadcast Threshold"| BHJ["Convert Sort-Merge Join -> Broadcast Hash Join"]
    AQE -->|"Partition > Factor x Median AND > Threshold"| Skew["Split Skewed Partition & Replicate Partner"]
\`\`\`

### The Three Core AQE Optimizations

1. **Dynamic Shuffle Partition Coalescing (\`coalescePartitions.enabled=true\`):** Default \`spark.sql.shuffle.partitions = 200\` creates 200 tiny tasks on small queries (or too few on huge ones). AQE merges adjacent small shuffle partitions toward \`spark.sql.adaptive.advisoryPartitionSizeInBytes\` (default \`64 MB\`), avoiding scheduler overhead and tiny output files.
2. **Dynamic Join Switching (\`autoBroadcastJoinThreshold\`):** Suppose \`customers\` is 500 MB on disk (too large for a broadcast join statically), so Catalyst plans a Sort-Merge Join. After filtering \`WHERE segment = 'enterprise'\`, the actual shuffle output is only 6 MB! AQE notices this at runtime and flips the Sort-Merge Join into a **Broadcast Hash Join**, eliminating the shuffle on the 2 TB fact side.
3. **Automatic Skew Join Optimization (\`skewJoin.enabled=true\`):** AQE flags a shuffle partition as skewed when **BOTH** conditions hold:
   - \`partition_bytes > skewedPartitionFactor * median_partition_bytes\` (default factor = \`5\`), **AND**
   - \`partition_bytes > skewedPartitionThresholdInBytes\` (default = \`256 MB\`).
   AQE splits the oversized partition into smaller sub-partitions and replicates the matching partition from the other side of the join.

> **Spark 4.x Streaming AQE note:** Spark 4.1 extended AQE (including changeable shuffle partitions) to **stateless** Structured Streaming queries. **Stateful** streaming queries still require fixed hash partitioning so every key always lands on the exact same RocksDB state store shard!

### When AQE Cannot Save You (Manual Skew Mitigation)

AQE skew join optimization applies to Sort-Merge Joins — it does **not** fix skew inside \`groupBy().agg()\` or certain outer joins, nor does it eliminate a massive \`NULL\` join key storm. When you see a straggler task in the Spark UI (Max duration \`45 min\` vs. Median \`8 s\`):
1. **Isolate \`NULL\` / sentinel keys** (\`"UNKNOWN"\`, \`-1\`): Filter them out before the join (they never match an inner join anyway!) or route them into a separate branch and \`unionByName\`.
2. **Salted Join / Two-Stage Aggregation:** Append a random salt \`0 .. N-1\` to the skewed table's key, explode the smaller dimension table by \`0 .. N-1\` (or aggregate partially by \`(key, salt)\`, then sum/merge by \`key\`).

### Worked Example: Fixing a 48-Minute Skewed PySpark Join With Salting

At Northstar Commerce, guest checkouts and unauthenticated mobile bots share \`customer_id = "GUEST"\` across **38% of all \`clickstream_events\`** (760 GB out of 2 TB). Even if AQE splits part of it, a \`LEFT JOIN\` or \`groupBy("customer_id")\` still pins one executor on hundreds of gigabytes. Here is how to eliminate the skew in 10 lines of PySpark:

\`\`\`python
from pyspark.sql import functions as F

SALT_BUCKETS = 16

# 1. Salt the huge skewed fact table (uniformly spreads "GUEST" across 16 partitions!)
salted_events = clickstream_df.withColumn(
    "salt", (F.rand() * SALT_BUCKETS).cast("int")
)

# 2. Explode the smaller dimension table 16x so every salt bucket has a matching lookup row
salted_customers = customers_df.withColumn(
    "salt", F.explode(F.array([F.lit(i) for i in range(SALT_BUCKETS)]))
)

# 3. Join on (customer_id, salt) — all 16 tasks finish in ~3 minutes instead of 48 minutes!
enriched = (
    salted_events.join(salted_customers, on=["customer_id", "salt"], how="left")
    .drop("salt")
)
\`\`\`

**When NOT to salt:** Never blindly salt *both* sides if the "dimension" side is itself 200 GB — multiplying a 200 GB table by 16 creates a **3.2 TB shuffle**! In that case, salt **only** the identified hot keys (e.g., \`customer_id == "GUEST"\` or top 20 merchant IDs) and leave normal keys unsalted.`,
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'How to Spot Skew in 10 Seconds in the Spark UI',
          md: 'Open the failing Stage in Spark UI and check the **Summary Metrics** table (Min / 25th / Median / 75th / Max). Healthy partitions show `Median = 11s, Max = 16s` and `Shuffle Read Size: Median = 62 MB, Max = 78 MB`. Classic skew screams `Median = 9s, 75th = 12s, Max = 47 min` with `Max Shuffle Read = 18.4 GB` — 199 tasks idle waiting on 1 straggler task!',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m1-l3-q1',
              prompt:
                'During a Sort-Merge Join with default AQE settings (`skewedPartitionFactor = 5`, `skewedPartitionThresholdInBytes = 256 MB`), the median shuffle partition size is 20 MB and the largest partition is 180 MB. Will AQE automatically split that largest partition?',
              options: [
                'Yes, because 180 MB > 5 × 20 MB (100 MB).',
                'No, because AQE requires the partition to exceed BOTH `factor × median` AND `skewedPartitionThresholdInBytes` (256 MB).',
                'Yes, because any partition over 64 MB is automatically split.',
                'No, because AQE only runs on Broadcast Hash Joins.',
              ],
              answer: 1,
              explanation:
                'AQE skew detection requires BOTH thresholds to be exceeded (`bytes > factor * median` AND `bytes > skewedPartitionThresholdInBytes`). Because 180 MB < 256 MB, AQE will not split it unless you lower `spark.sql.adaptive.skewJoin.skewedPartitionThresholdInBytes`.',
              tags: ['spark-aqe', 'data-skew'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Spark Unified Memory Model: Preventing OOMs and Disk Spills

Every Spark executor container is budgeted into two top-level regions: **JVM Heap (\`spark.executor.memory\`)** and **Off-Heap Overhead (\`spark.executor.memoryOverhead\`, default \`max(384 MB, 10% of executor.memory)\`)**.

Inside the JVM Heap:
- **Reserved Memory:** Hardcoded **300 MB** for Spark internal objects.
- **Usable Heap:** \`executor_memory - 300 MB\`.
- **Unified Spark Memory Pool** (\`spark.memory.fraction\`, default **60%** of usable heap):
  - **Execution Memory** (shuffles, joins, sorts, hash aggregations) and **Storage Memory** (\`.cache()\`, \`.persist()\`, broadcast variables) share this unified pool dynamically!
  - **Asymmetric borrowing rule:** Execution memory **can evict** cached blocks from Storage memory (down to \`spark.memory.storageFraction\`, default 50% of the Spark pool, i.e., 30% of usable heap) when shuffle pressure spikes. Storage memory **cannot** evict Execution memory.
  - When Execution memory runs out, Spark **spills** intermediate buffers to local disk — slowing jobs by 5x–20x before eventually throwing \`OutOfMemoryError\`.
- **User Memory** (**40%** of usable heap): User-defined data structures, Spark internal metadata, and UDF objects.
- **Off-Heap Memory Overhead:** Crucial for **PySpark Python worker processes**, Arrow buffers, and **RocksDB native C++ state stores**! If Kubernetes/YARN kills your executor with **Exit Code 137** while the JVM heap looks half empty, you ran out of \`memoryOverhead\` (not JVM heap!).

### Worked Example: Budgeting a 16 GB Kubernetes Spark Executor Pod

Suppose your Kubernetes cluster schedules **16 GB RAM** executor pods running PySpark 4 + RocksDB state stores. Setting \`spark.executor.memory = 15g\` will crash immediately with **Exit Code 137** because JVM + Python + RocksDB exceeds 16 GB! Instead, size intentionally:
- \`spark.executor.memory = 12g\` (**12,288 MB** JVM heap)
- \`spark.executor.memoryOverhead = 4g\` (**4,096 MB** off-heap for PySpark workers + RocksDB C++ block cache) → total pod memory = **16 GB**.
- Inside the 12,288 MB JVM heap:
  - **Reserved Memory:** \`300 MB\`
  - **Usable Heap:** \`12,288 - 300 = 11,988 MB\` (~11.7 GB)
  - **Unified Spark Pool (60%):** \`11,988 × 0.60 = 7,192.8 MB\` (shared between Execution shuffles and Storage caches, with \`3,596.4 MB\` minimum Storage protected from eviction)
  - **User Memory (40%):** \`11,988 × 0.40 = 4,795.2 MB\`.

---

## Spark 4 Structured Streaming: RocksDB State Stores, \`transformWithState\` & Lakehouse Sinks

Stateful streaming operations — windowed aggregations, stream-stream joins, deduplication (\`dropDuplicatesWithinWatermark\`), and sessionization — must remember keys across micro-batches.

### RocksDB State Store vs. Default HDFS-Backed State Store

| Feature | Default (\`HDFSBackedStateStoreProvider\`) | \`RocksDBStateStoreProvider\` (Production Standard) |
|---|---|---|
| **Where state lives** | Inside JVM Heap (\`ConcurrentHashMap\`) | Native off-heap C++ **RocksDB** (backed by local SSD + checkpoint object storage) |
| **Scale ceiling** | Breaks down around millions of keys (massive JVM GC pauses & OOMs) | Handles **100M+ state keys** per executor smoothly |
| **Configuration** | Default | \`spark.sql.streaming.stateStore.providerClass = org.apache.spark.sql.execution.streaming.state.RocksDBStateStoreProvider\` |
| **Spark 4.x upgrades** | Legacy | Required for \`transformWithState\`; Spark 4.1 integrates RocksDB memory with the Unified Memory Manager; the **State Data Source** (experimental, read-only since Spark 4.0) queries checkpoint state as DataFrames. **Real-time Mode** arrived in 4.1 (stateless queries) and gains stateful dropDuplicates, aggregations and JVM transformWithState in 4.3 per the official docs. |

### Spark 4 \`transformWithState\` (Arbitrary State API v2)

Spark 4.0 replaced the brittle legacy \`flatMapGroupsWithState\` with **\`transformWithState\`** (and \`transformWithStateInPandas\` for PySpark):
- **Typed State Variables:** Declare \`ValueState\`, \`ListState\`, or \`MapState\` independently per key (instead of serializing one giant monolithic state object every micro-batch).
- **Native Event-Time & Processing-Time Timers:** Trigger actions when a session expires even if no new events arrive for that key.
- **Built-in State TTL (Time-To-Live):** Automatically evict stale keys without hand-rolled cleanup loops.
- **State Schema Evolution:** Add fields to your state object without throwing away your checkpoint directory!

#### Real-World Application: 30-Minute Abandoned-Cart Detection at Northstar

Northstar Commerce triggers a recovery push notification if a shopper adds items to their cart and neither checks out nor clicks again within **30 minutes**. With \`transformWithState\` (\`StatefulProcessor\` in PySpark 4):
1. Key the clickstream by \`user_id\`.
2. Store \`cart_value\` in a typed \`ValueState\` and register an **event-time timer** for \`event_ts + 30 min\` (canceling and resetting the timer on each new cart event).
3. If \`checkout_completed\` arrives, call \`cart_state.clear()\` and cancel the timer.
4. If the user goes silent for 30 minutes, Spark invokes \`handleExpiredTimer(key, timerValues)\` automatically — emitting an \`AbandonedCartAlert\` event downstream and clearing state via **State TTL**!

### Writing Streams to Iceberg & Delta Lake Sinks

Writing a stream directly to Iceberg or Delta requires three production guardrails:
1. **Durable \`checkpointLocation\`** on S3/GCS/ADLS (never \`/tmp\`!): Stores Kafka offsets + commit log so restarts resume with **exactly-once** sink commits.
2. **Choose \`trigger(processingTime="1 minute")\` or \`trigger(availableNow=True)\` carefully:** Micro-batching every 2 seconds writes **43,200 tiny Parquet files per partition per day** — catastrophic for query performance! Tune trigger intervals to match actual business SLA (often 1–5 minutes) and schedule asynchronous Iceberg \`rewrite_data_files\` / Delta \`OPTIMIZE\`.
3. **Always pair stateful operators with \`.withWatermark("event_ts", "15 minutes")\`** so state older than \`max_event_ts - 15m\` is evicted continuously instead of growing forever until disk fills up.

### Local PySpark 4 Practice Setup (macOS Apple Silicon & Ubuntu/Debian Linux — 8 GB RAM Budget)

\`\`\`bash
# macOS (Apple Silicon / Intel) — OpenJDK 17 + uv
brew install openjdk@17 uv
export JAVA_HOME="$(/usr/libexec/java_home -v 17)"

# Ubuntu / Debian Linux — OpenJDK 17 + uv
sudo apt-get update && sudo apt-get install -y openjdk-17-jdk-headless
curl -LsSf https://astral.sh/uv/install.sh | sh

# Create lightweight isolated venv (both OSes)
uv venv .venv && source .venv/bin/activate
uv pip install "pyspark>=4.0.0"

# Launch PySpark safely on an 8 GB Ryzen 3 laptop (cap to 2 cores & 2 GB heap!)
pyspark --master "local[2]" \\
  --driver-memory 2g \\
  --conf spark.sql.shuffle.partitions=8 \\
  --conf spark.sql.adaptive.enabled=true
\`\`\`

**Hardware note:** Running \`local[2]\` with \`--driver-memory 2g\` and \`spark.sql.shuffle.partitions=8\` keeps total RAM under ~2.4 GB on an 8 GB Linux laptop while still letting you inspect the live Spark UI at \`http://localhost:4040\`.`,
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Inspecting Live Streaming Checkpoints With Spark 4 State Data Source',
          md: 'Before Spark 4, a streaming state checkpoint was an opaque binary black box. Now you can query a live or failed RocksDB checkpoint directly with `spark.read.format("statestore").option("stateVarName", "cart_state").load("s3://northstar-checkpoints/cart_sessions")` to audit stuck keys, verify TTL eviction, and debug skewed state shards in plain SQL!',
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m1-l3-q2',
              prompt:
                'A PySpark 4 Structured Streaming job running with `RocksDBStateStoreProvider` on Kubernetes is repeatedly killed with **Exit Code 137 (OOMKilled)**, even though the Spark UI shows JVM heap usage never exceeds 55%. What is the most likely root cause?',
              options: [
                'Reserved Memory (300 MB) is too small.',
                'Native off-heap memory used by Python worker processes and RocksDB exceeded `spark.executor.memoryOverhead`.',
                'AQE converted a Broadcast Hash Join into a Sort-Merge Join.',
                'Watermarking evicted state too quickly.',
              ],
              answer: 1,
              explanation:
                'Kubernetes kills the container with SIGKILL (Exit Code 137) when total RSS (JVM Heap + off-heap native memory) exceeds the pod limit. Both PySpark Python workers and RocksDB C++ block caches allocate *outside* the JVM heap, inside `spark.executor.memoryOverhead`.',
              tags: ['spark-memory', 'rocksdb-state'],
            },
          ],
        },
        {
          type: 'text',
          md: `## Flink or Spark? A Decision Framework for Streaming Engines

Teams lose weeks to this debate because they argue about brands. Argue about **five properties of your workload** instead. The facts below were checked against the Apache Spark docs (version 4.3.0 "latest") and the Apache Flink docs (2.3 stable; 1.20 is the LTS line) on 2026-12-03.

### 1. Processing model and latency

| | Spark Structured Streaming | Apache Flink |
|---|---|---|
| Default model | **Micro-batch**: the driver plans a small batch job, short-lived tasks run it, the driver commits, repeat. Per-batch scheduling sets a floor of roughly **100 ms** | **Record-at-a-time dataflow**: long-running operators; records flow through as they arrive |
| Low-latency option | **Real-time Mode** (introduced in Spark 4.1.0): one long-running task per input partition, millisecond-scale latency, same API and exactly-once processing semantics | Native; no mode switch |
| Real-time Mode limits today | Stateless queries since 4.1; **from 4.3.0** also \`dropDuplicates\`, streaming aggregations and the **JVM** \`transformWithState\`. **Not supported:** stream-stream joins, \`flatMapGroupsWithState\`, PySpark \`transformWithState\`, AQE; output mode must be \`update\`; the trigger duration is a **checkpoint interval** (minimum 5 s), not a latency target | Joins, windows, timers, CEP-style patterns all run in the same engine |

Read the Spark row carefully: Real-time Mode closes the *latency* gap for filters, enrichment against a static table and keyed aggregations. It does not close the *feature* gap for streaming joins. A fraud rule that joins two live streams, or needs per-key timers beyond what the supported operators offer, still points to Flink.

### 2. State and its backends

- **Spark:** state lives in a state store. The default keeps it on the JVM heap; \`RocksDBStateStoreProvider\` moves it off-heap to local disk and is required for \`transformWithState\`. State is checkpointed per micro-batch, and since Spark 4.0 the State Data Source lets you read a checkpoint as a DataFrame (experimental).
- **Flink:** \`HashMapStateBackend\` (on-heap, the default, fastest, bounded by cluster memory) or \`EmbeddedRocksDBStateBackend\` (serialized bytes on local disk, large state, and the only backend with **incremental checkpoints**). Flink 2.x also ships \`ForStStateBackend\` for disaggregated state on a remote file system, which the docs still mark **experimental**. Flink **savepoints** are a first-class, user-triggered way to stop a job, change it and resume from its state.
- **Decision rule:** if state is a few GB per job and you already run Spark, the difference will not drive your choice. If state is hundreds of GB per job, or you must evolve a long-lived job with savepoints, Flink's tooling is the more mature fit.

### 3. Exactly-once, honestly

Both engines give **exactly-once state consistency** inside the engine: Flink with asynchronous barrier snapshots (a Chandy-Lamport variant), Spark by checkpointing offsets plus state per batch. Neither gives exactly-once **delivery** to an arbitrary sink for free:

- Flink's docs state that end-to-end exactly-once requires sinks that are **transactional or idempotent**.
- Spark's Real-time Mode docs warn that after a failure sinks **may receive duplicate records**; use an idempotent write (\`MERGE\` keyed on \`event_id\`, or Delta/Iceberg \`foreachBatch\` with the batch id) as in the sink lessons.

So "Flink has exactly-once and Spark does not" is a myth; the design question is always *which sink, and how does it deduplicate*.

### 4. Operations and cost

| Concern | Spark | Flink |
|---|---|---|
| Who runs it | You probably already operate Spark for batch; streaming reuses the same images, security model and skills | A second runtime: its own cluster mode (session or application), HA setup, savepoint hygiene, upgrade procedure; a Kubernetes operator exists for it |
| Cost shape | Micro-batch with \`availableNow\` can **run to completion and release the cluster**, so a "streaming" pipeline with a 30-minute SLA can cost like a batch job | A streaming job is an **always-on** deployment; you pay for its parallelism around the clock |
| Staffing | Many data engineers know the DataFrame API; Flink SQL and the DataStream API are another skill to hire for | Strongest when a platform team owns streaming for several product teams |
| Typical failure | Many tiny files from a 2-second trigger; state growth without watermark | Backpressure and checkpoint timeouts under skew; state size surprises with the heap backend |

### 5. When each one wins

**Choose Spark Structured Streaming when:**
- Freshness SLA is **seconds to minutes** and the sink is a lakehouse table (Iceberg/Delta). Micro-batch is a natural fit for commits.
- The pipeline joins streams to large batch tables, or must share code with batch backfills.
- Your team knows Spark and has no streaming on-call rotation.
- Latency must be milliseconds, but the query is **stateless or a keyed aggregation/dedup** and you can run Spark 4.3+: use Real-time Mode before introducing a second engine.

**Choose Flink when:**
- Latency in the **tens of milliseconds** is a product requirement **and** the logic needs stream-stream joins, complex per-key timers or pattern detection.
- State is very large or long-lived and you need savepoints, rescaling and rich late-data handling (\`allowedLateness\`, side outputs) as everyday tools.
- Streaming is the platform's core product, with a team to own it.

**Choose neither** when a Kafka consumer, Kafka Streams app or a plain warehouse incremental model meets the SLA. Remember the capacity-math lesson: 3.3 events per second does not need a cluster.

### Worked decision: two Northstar requirements, two answers

1. **Order revenue per 5-minute window into Iceberg, freshness 3 minutes.** Spark micro-batch, \`trigger(processingTime="1 minute")\`, 10-minute watermark, \`append\` mode, nightly compaction. One engine, one skill set, tables ready for the BI layer.
2. **Fraud score within 200 ms of checkout, joining the live payment stream with the live device-fingerprint stream and an in-memory velocity counter per card.** A stream-stream join plus per-key timers is outside Real-time Mode in Spark 4.3, so the choice is Flink (or a Kafka Streams service if the volume is moderate). The ADR should record the exact reason ("needs stream-stream join at < 200 ms") so that when Spark's Real-time Mode gains joins, the team knows what to re-evaluate.

Write the decision as an ADR (see the case-studies lesson) and set a **review trigger**: re-open it when the Spark release notes announce stateful-join support in Real-time Mode or when state exceeds a size you can restore within the RTO.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p8-m1-l3-q-flink-spark-rtm',
              prompt:
                'Northstar needs a rule that alerts within 300 ms when a payment event matches a device-fingerprint event from a second live Kafka topic. The team runs Spark 4.3. What is the correct conclusion?',
              options: [
                'Use Spark micro-batch with a 100 ms trigger; Spark can always reach 300 ms',
                'Use Spark Real-time Mode, because it supports every stateful operator including stream-stream joins',
                'Real-time Mode does not support stream-stream joins, so the join requires Flink (or a different design); Real-time Mode alone cannot express this rule',
                'Use Spark Continuous Processing, which is the recommended mode for new low-latency workloads',
              ],
              answer: 2,
              explanation:
                'Spark 4.3 Real-time Mode supports stateless queries, dropDuplicates, streaming aggregations and JVM transformWithState; stream-stream joins and flatMapGroupsWithState are not supported yet. Micro-batch has a floor around 100 ms of scheduling overhead and is not designed for a hard 300 ms join SLA, and the docs tell new low-latency workloads to prefer Real-time Mode over the experimental, at-least-once Continuous Processing.',
              tags: ['flink-vs-spark', 'spark-real-time-mode'],
            },
            {
              kind: 'truefalse',
              id: 'p8-m1-l3-q-flink-exactly-once',
              prompt:
                'Because Flink checkpoints give exactly-once state consistency, a Flink job writing to an arbitrary REST API is automatically exactly-once end to end.',
              answer: false,
              explanation:
                'Flink\'s docs say end-to-end exactly-once needs sinks that are transactional or idempotent. A REST API call that is not idempotent can be repeated after recovery. Spark has the same boundary: its Real-time Mode docs warn that sinks may see duplicates after a failure.',
              tags: ['flink-vs-spark', 'exactly-once'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p8-m1-l3-ex1',
            title: 'Spark 4 Memory Budget, AQE Skew Detector & Watermarked State Eviction',
            difficulty: 'advanced',
            tags: ['spark-aqe', 'spark-memory', 'data-skew', 'structured-streaming'],
            prompt: `Implement three production diagnostic and streaming utilities in Python:

1. \`calculate_executor_memory(executor_mem_mb: int, memory_fraction: float = 0.6, storage_fraction: float = 0.5, overhead_fraction: float = 0.1) -> dict\`:
   Compute Spark's exact executor memory regions (all values rounded to 1 decimal place):
   - \`"reserved_mb"\`: \`300.0\`
   - \`"usable_heap_mb"\`: \`executor_mem_mb - 300.0\`
   - \`"spark_pool_mb"\`: \`usable_heap_mb * memory_fraction\`
   - \`"storage_protected_mb"\`: \`spark_pool_mb * storage_fraction\` (minimum storage immune from execution eviction)
   - \`"user_memory_mb"\`: \`usable_heap_mb * (1.0 - memory_fraction)\`
   - \`"overhead_mb"\`: \`max(384.0, executor_mem_mb * overhead_fraction)\`
   - \`"total_container_mb"\`: \`executor_mem_mb + overhead_mb\`

2. \`detect_aqe_skewed_partitions(partition_sizes_mb: list[float], skew_factor: float = 5.0, threshold_mb: float = 256.0) -> list[int]\`:
   Given a list of shuffle partition sizes in MB (indexed \`0 .. N-1\`), compute the **median** size (standard statistical median using \`statistics.median\`), and return the sorted list of partition indices where **BOTH** \`size > skew_factor * median\` **AND** \`size > threshold_mb\`.

3. \`process_watermarked_windows(events_path: str, window_minutes: int = 5, watermark_minutes: int = 10) -> dict\`:
   Read \`data/stream_events.json\` (list of \`{"event_ts": int_epoch_minutes, "store_id": str, "amount": float}\`) in arrival order, simulating a Spark Structured Streaming **Append-mode** tumbling window with watermarking:
   - Maintain \`max_event_ts\` seen so far (initialized to \`None\`). After each event arrives, \`max_event_ts = max(max_event_ts, ev["event_ts"])\` and \`watermark = max_event_ts - watermark_minutes\`.
   - Window start = \`(ev["event_ts"] // window_minutes) * window_minutes\`, window end = \`window_start + window_minutes\`.
   - **Late event dropping:** If \`ev["event_ts"] < watermark\` (using the watermark *before* advancing on this event, wait — specifically: check against current watermark BEFORE updating \`max_event_ts\` if \`max_event_ts is not None\`; if late, increment \`dropped_late\` and do NOT add to state or advance watermark).
   - Otherwise, add \`amount\` to in-memory state keyed by \`(window_start, window_end, store_id)\`, advance \`max_event_ts\` & \`watermark\`, and **evict & emit** any open state window whose \`window_end <= watermark\`!
   - Return \`{"emitted": list_of_dicts, "open_state_keys": int, "dropped_late": int}\`, where each item in \`emitted\` is \`{"window_start": int, "window_end": int, "store_id": str, "total_amount": round(val, 2)}\`, sorted by \`(window_start, store_id)\`.`,
            files: {
              'data/stream_events.json': JSON.stringify(
                [
                  { event_ts: 100, store_id: 'US', amount: 20.0 },
                  { event_ts: 102, store_id: 'US', amount: 30.0 },
                  { event_ts: 104, store_id: 'EU', amount: 15.0 },
                  { event_ts: 107, store_id: 'US', amount: 40.0 },
                  { event_ts: 116, store_id: 'US', amount: 50.0 },
                  { event_ts: 103, store_id: 'US', amount: 999.0 },
                  { event_ts: 121, store_id: 'EU', amount: 25.0 },
                ],
                null,
                2
              ),
            },
            starter: `import json
import statistics


def calculate_executor_memory(
    executor_mem_mb: int,
    memory_fraction: float = 0.6,
    storage_fraction: float = 0.5,
    overhead_fraction: float = 0.1,
) -> dict:
    # TODO
    raise NotImplementedError


def detect_aqe_skewed_partitions(
    partition_sizes_mb: list[float],
    skew_factor: float = 5.0,
    threshold_mb: float = 256.0,
) -> list[int]:
    # TODO
    raise NotImplementedError


def process_watermarked_windows(
    events_path: str,
    window_minutes: int = 5,
    watermark_minutes: int = 10,
) -> dict:
    # TODO
    raise NotImplementedError
`,
            hints: [
              'In `calculate_executor_memory`, subtract `300.0` FIRST to get `usable_heap_mb`, then multiply `usable_heap_mb` by `memory_fraction` and `1.0 - memory_fraction`. Remember `overhead_mb = max(384.0, executor_mem_mb * overhead_fraction)`.',
              'In `detect_aqe_skewed_partitions`, return `[]` if `partition_sizes_mb` is empty; otherwise compute `med = statistics.median(partition_sizes_mb)` and check `s > skew_factor * med and s > threshold_mb`.',
              'In `process_watermarked_windows`, check `if max_ts is not None and ts < (max_ts - watermark_minutes): dropped_late += 1; continue`. After updating state and `watermark = max_ts - watermark_minutes`, find all state keys where `win_end <= watermark`, move them to `emitted`, and delete them from `state`.',
            ],
            solution: `import json
import statistics


def calculate_executor_memory(
    executor_mem_mb: int,
    memory_fraction: float = 0.6,
    storage_fraction: float = 0.5,
    overhead_fraction: float = 0.1,
) -> dict:
    reserved = 300.0
    usable = float(executor_mem_mb) - reserved
    spark_pool = usable * memory_fraction
    storage_protected = spark_pool * storage_fraction
    user_mem = usable * (1.0 - memory_fraction)
    overhead = max(384.0, float(executor_mem_mb) * overhead_fraction)
    return {
        "reserved_mb": round(reserved, 1),
        "usable_heap_mb": round(usable, 1),
        "spark_pool_mb": round(spark_pool, 1),
        "storage_protected_mb": round(storage_protected, 1),
        "user_memory_mb": round(user_mem, 1),
        "overhead_mb": round(overhead, 1),
        "total_container_mb": round(float(executor_mem_mb) + overhead, 1),
    }


def detect_aqe_skewed_partitions(
    partition_sizes_mb: list[float],
    skew_factor: float = 5.0,
    threshold_mb: float = 256.0,
) -> list[int]:
    if not partition_sizes_mb:
        return []
    med = statistics.median(partition_sizes_mb)
    return [
        idx
        for idx, size in enumerate(partition_sizes_mb)
        if size > skew_factor * med and size > threshold_mb
    ]


def process_watermarked_windows(
    events_path: str,
    window_minutes: int = 5,
    watermark_minutes: int = 10,
) -> dict:
    with open(events_path, "r", encoding="utf-8") as f:
        events = json.load(f)

    state: dict[tuple[int, int, str], float] = {}
    emitted: list[dict] = []
    max_ts: int | None = None
    dropped_late = 0

    for ev in events:
        ts = int(ev["event_ts"])
        if max_ts is not None and ts < (max_ts - watermark_minutes):
            dropped_late += 1
            continue

        win_start = (ts // window_minutes) * window_minutes
        win_end = win_start + window_minutes
        key = (win_start, win_end, ev["store_id"])
        state[key] = state.get(key, 0.0) + float(ev["amount"])

        max_ts = ts if max_ts is None else max(max_ts, ts)
        watermark = max_ts - watermark_minutes

        to_evict = [k for k in state if k[1] <= watermark]
        for k in to_evict:
            val = state.pop(k)
            emitted.append(
                {
                    "window_start": k[0],
                    "window_end": k[1],
                    "store_id": k[2],
                    "total_amount": round(val, 2),
                }
            )

    emitted.sort(key=lambda r: (r["window_start"], r["store_id"]))
    return {
        "emitted": emitted,
        "open_state_keys": len(state),
        "dropped_late": dropped_late,
    }
`,
            solutionExplanation: `Look at how the watermark controls bounded state in \`process_watermarked_windows\`:
- When \`event_ts = 116\` arrives, the watermark jumps to \`106\`. Both \`[100, 105)\` windows (\`EU\` and \`US\`) have \`window_end = 105 <= 106\`, so they finalize, emit downstream, and are **evicted from state**.
- Immediately afterward, the late event \`event_ts = 103\` ($999) arrives — because \`103 < 106\`, it is cleanly dropped instead of reviving evicted state.
- When \`event_ts = 121\` arrives, the watermark reaches \`111\`, emitting window \`[105, 110)\` for \`US\` ($40.0) and leaving only 2 recent open windows in state (\`[115, 120)\` and \`[120, 125)\`).`,
            tests: [
              {
                name: 'calculates Spark Unified Memory pools accurately',
                code: `m = calculate_executor_memory(8192)
assert m["reserved_mb"] == 300.0
assert m["usable_heap_mb"] == 7892.0
assert m["spark_pool_mb"] == 4735.2
assert m["storage_protected_mb"] == 2367.6
assert m["user_memory_mb"] == 3156.8
assert m["overhead_mb"] == 819.2
assert m["total_container_mb"] == 9011.2
small = calculate_executor_memory(2048)
assert small["overhead_mb"] == 384.0, "Minimum overhead is 384 MB"`,
              },
              {
                name: 'detects AQE skewed partitions using BOTH factor and threshold rules',
                code: `sizes = [20.0, 22.0, 25.0, 180.0, 520.0, 21.0, 300.0]
# median = 25.0 -> 5*median = 125.0; only 520.0 and 300.0 exceed BOTH 125.0 and 256.0 (180.0 does not!)
assert detect_aqe_skewed_partitions(sizes) == [4, 6], f"Unexpected skewed indices: {detect_aqe_skewed_partitions(sizes)}"
assert detect_aqe_skewed_partitions([]) == []`,
              },
              {
                name: 'emits finalized watermarked windows, evicts state, and drops late records',
                code: `res = process_watermarked_windows("data/stream_events.json", 5, 10)
assert res["dropped_late"] == 1, f"Expected 1 dropped late event, got {res['dropped_late']}"
assert res["open_state_keys"] == 2, f"Expected 2 open state keys, got {res['open_state_keys']}"
expected = [
    {"window_start": 100, "window_end": 105, "store_id": "EU", "total_amount": 15.0},
    {"window_start": 100, "window_end": 105, "store_id": "US", "total_amount": 50.0},
    {"window_start": 105, "window_end": 110, "store_id": "US", "total_amount": 40.0},
]
assert res["emitted"] == expected, f"Expected {expected}, got {res['emitted']}"`,
              },
            ],
          },
        },
      ],
      commonMistakes: [
        'Setting `spark.executor.memory` to 100% of the Kubernetes pod memory limit, leaving zero room for `memoryOverhead` (PySpark workers + RocksDB) and triggering Exit Code 137 OOMKills.',
        'Running stateful Structured Streaming aggregations without `.withWatermark(...)`, causing unbounded state growth until the job crashes days later.',
        'Streaming to Iceberg/Delta with a 1-second trigger and no compaction schedule, generating tens of thousands of tiny Parquet files per day.',
        'Caching every intermediate DataFrame with `.cache()` blindly — filling Storage memory and triggering unnecessary serialization or GC overhead.',
      ],
      troubleshooting: [
        {
          problem: 'Spark UI shows `Spill (Memory)` and `Spill (Disk)` in the gigabytes on a shuffle stage.',
          fix: 'Either increase shuffle partitions (or lower `advisoryPartitionSizeInBytes`), check for a skewed join/group key, or allocate more `spark.executor.memory` / reduce cores per executor so each task gets a larger slice of Execution memory.',
        },
        {
          problem: 'Structured Streaming micro-batch latency climbs steadily every hour.',
          fix: 'Inspect `stateOperators.numRowsTotal` in the streaming query progress JSON. Switch to `RocksDBStateStoreProvider`, verify `.withWatermark()` is present and event timestamps are advancing, and ensure the watermark delay is not overly large.',
        },
      ],
      references: [
        {
          title: 'Apache Spark 4.0 — SQL Performance Tuning & Adaptive Query Execution',
          url: 'https://spark.apache.org/docs/latest/sql-performance-tuning.html#adaptive-query-execution',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Spark 4.0 — Structured Streaming Programming Guide (State Stores & transformWithState)',
          url: 'https://spark.apache.org/docs/latest/structured-streaming-programming-guide.html',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Spark — Memory Management Overview',
          url: 'https://spark.apache.org/docs/latest/tuning.html#memory-management-overview',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Spark — Structured Streaming Real-time Mode',
          url: 'https://spark.apache.org/docs/latest/streaming/real-time-mode.html',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Flink — State Backends',
          url: 'https://nightlies.apache.org/flink/flink-docs-stable/docs/ops/state/state_backends/',
          publisher: 'Apache Software Foundation',
        },
        {
          title: 'Apache Flink — Fault Tolerance via State Snapshots (exactly-once end to end)',
          url: 'https://nightlies.apache.org/flink/flink-docs-stable/docs/learn-flink/fault_tolerance/',
          publisher: 'Apache Software Foundation',
        },
      ],
    },
  ],
  quiz: [
    {
      kind: 'mcq',
      id: 'p8-m1-q1',
      prompt: 'Which consensus mechanism manages cluster metadata exclusively in Apache Kafka 4.0?',
      options: [
        'Apache ZooKeeper in embedded mode',
        'KRaft (Kafka Raft metadata mode)',
        'etcd via Kubernetes API server',
        'Consul distributed locks',
      ],
      answer: 1,
      explanation:
        'Apache Kafka 4.0 completely removed Apache ZooKeeper. All cluster metadata is managed natively via KRaft consensus controllers.',
      tags: ['kafka-kraft'],
    },
    {
      kind: 'mcq',
      id: 'p8-m1-q2',
      prompt: 'When a Kafka producer sends records with `key = null`, how does the default Sticky Partitioner behave?',
      options: [
        'Hashes the payload bytes with Murmur2.',
        'Round-robins every individual message to a different partition.',
        'Sticks to one partition until a batch fills or `linger.ms` expires, then rotates to improve batching and compression.',
        'Always routes null-key messages to partition 0.',
      ],
      answer: 2,
      explanation:
        'The Sticky Partitioner accumulates null-key records into a single partition batch until full or `linger.ms` elapses before switching partitions, drastically improving batch compression and reducing request latency compared to per-record round-robin.',
      tags: ['kafka-partitioning'],
    },
    {
      kind: 'truefalse',
      id: 'p8-m1-q3',
      prompt:
        'Increasing the partition count of an existing keyed Kafka topic automatically re-distributes historical messages so per-key ordering is preserved.',
      answer: false,
      explanation:
        'False. Kafka never moves historical messages across partitions. After expansion, new records for existing keys hash to different partitions, breaking per-key ordering across the old/new boundary.',
      tags: ['kafka-partitioning', 'ordering'],
    },
    {
      kind: 'mcq',
      id: 'p8-m1-q4',
      prompt: 'How does Kafka 4.0 KIP-848 improve over the legacy `CooperativeStickyAssignor`?',
      options: [
        'It allows two consumers in the same consumer group to read the same partition simultaneously.',
        'It moves assignment calculation from a client leader to the broker Group Coordinator and reconciles members incrementally via heartbeats without global sync barriers.',
        'It eliminates the `__consumer_offsets` topic completely.',
        'It disables consumer heartbeats to save network bandwidth.',
      ],
      answer: 1,
      explanation:
        'KIP-848 shifts partition assignment to the broker-side Group Coordinator and avoids stop-the-world global sync rounds, making rebalances faster and more resilient in large consumer groups.',
      tags: ['kafka-rebalancing', 'kip-848'],
    },
    {
      kind: 'mcq',
      id: 'p8-m1-q5',
      prompt: 'Which combination achieves effective exactly-once delivery from Kafka into an external PostgreSQL analytics table?',
      options: [
        'Enable `transactional.id` on the Kafka consumer and leave `enable.auto.commit=true`.',
        'Set `acks=0` and use `isolation.level=read_uncommitted`.',
        'Use at-least-once consumption (commit offsets manually after DB commit) paired with an idempotent sink (`INSERT ... ON CONFLICT DO UPDATE/NOTHING` on a deterministic key).',
        'Disable retries on the Kafka producer.',
      ],
      answer: 2,
      explanation:
        'Kafka transactions only span Kafka brokers. For external databases like PostgreSQL, combine manual post-commit offset tracking (at-least-once) with an idempotent database write (`ON CONFLICT`) so replayed messages produce identical state.',
      tags: ['eos', 'idempotency'],
    },
    {
      kind: 'fill',
      id: 'p8-m1-q6',
      prompt:
        'To enable Debezium log-based CDC on PostgreSQL using the native `pgoutput` logical decoding plugin, `wal_level` must be configured to `___`.',
      answers: [['logical']],
      explanation:
        'PostgreSQL requires `wal_level = logical` to include the row-level logical metadata needed by logical decoding plugins like `pgoutput`.',
      tags: ['debezium-cdc'],
    },
    {
      kind: 'mcq',
      id: 'p8-m1-q7',
      prompt: 'Which pattern solves the microservice dual-write problem (updating PostgreSQL AND publishing to Kafka atomically) without exposing internal OLTP tables?',
      options: [
        'Transactional Outbox pattern tailed by Debezium CDC',
        'Polling `WHERE updated_at > NOW()` every 10 seconds',
        'Setting `acks=1` on the producer',
        'Running `VACUUM FULL` after every insert',
      ],
      answer: 0,
      explanation:
        'The Transactional Outbox writes the domain event into an outbox table inside the exact same PostgreSQL transaction as the state change; Debezium reliably streams the committed outbox rows to Kafka.',
      tags: ['debezium-cdc', 'outbox-pattern'],
    },
    {
      kind: 'mcq',
      id: 'p8-m1-q8',
      prompt: 'Under Schema Registry `FULL` compatibility, which schema evolution is permitted?',
      options: [
        'Renaming `amount` to `gross_amount`.',
        'Changing `customer_id` from `int` to `string`.',
        'Adding an optional field `coupon_code` with a default value of `null`.',
        'Adding a required field `currency` without a default value.',
      ],
      answer: 2,
      explanation:
        '`FULL` compatibility requires both backward and forward compatibility. Adding an optional field with a default value allows new readers to read old data (using the default) and old readers to ignore the new field.',
      tags: ['schema-evolution', 'schema-registry'],
    },
    {
      kind: 'mcq',
      id: 'p8-m1-q9',
      prompt: 'What is the primary economic benefit of Kafka Tiered Storage (KIP-405)?',
      options: [
        'It removes the need for partition keys.',
        'It offloads closed historical log segments once to cheap object storage (S3/GCS), decoupling long retention from expensive 3x-replicated broker SSDs and speeding up broker recovery.',
        'It compresses Avro messages into Parquet automatically inside the producer.',
        'It replaces KRaft controllers with S3 buckets.',
      ],
      answer: 1,
      explanation:
        'Tiered Storage keeps hot recent segments on broker local disks while storing older segments once in durable object storage, dramatically cutting storage costs and broker recovery times.',
      tags: ['kafka-tiered-storage'],
    },
    {
      kind: 'truefalse',
      id: 'p8-m1-q10',
      prompt:
        'In Spark Unified Memory Management, Storage memory can evict active Execution memory buffers if a user calls `.cache()` on a large DataFrame during a shuffle.',
      answer: false,
      explanation:
        'False. Borrowing is asymmetric: Execution memory can evict Storage memory (down to the protected storage fraction), but Storage memory can NEVER evict Execution memory.',
      tags: ['spark-memory'],
    },
    {
      kind: 'mcq',
      id: 'p8-m1-q11',
      prompt: 'Which Spark 4.0 Structured Streaming API replaces `flatMapGroupsWithState` with typed Value/List/Map state variables, native timers, TTL, and state schema evolution?',
      options: [
        '`mapPartitionsWithIndex`',
        '`transformWithState`',
        '`repartitionByRange`',
        '`foreachBatchLegacy`',
      ],
      answer: 1,
      explanation:
        'Apache Spark 4.0 introduced `transformWithState` (and `transformWithStateInPandas`), backed by the RocksDB state store provider, delivering typed state objects, timers, TTL eviction, and schema evolution.',
      tags: ['structured-streaming', 'spark4'],
    },
    {
      kind: 'fill',
      id: 'p8-m1-q12',
      prompt:
        'In Spark Structured Streaming, calling `.with___("event_time", "15 minutes")` bounds state store memory by defining how late an event may arrive before older windows are finalized and evicted.',
      answers: [['Watermark', 'watermark']],
      explanation:
        '`.withWatermark(eventTimeCol, delayThreshold)` tracks the maximum observed event time minus the delay threshold, allowing Spark to finalize windows, emit Append-mode results, and drop expired state.',
      tags: ['structured-streaming', 'watermarking'],
    },
    {
      kind: 'mcq',
      id: 'p8-m1-q13',
      prompt:
        'A team runs Spark 4.3 and needs 50 ms alerts from a keyed aggregation over one Kafka topic, plus a second use case that must join two live streams under 200 ms. Which plan is the most defensible?',
      options: [
        'Spark Real-time Mode for the keyed aggregation; evaluate Flink (or a different design) for the stream-stream join, because Real-time Mode does not support it yet',
        'Flink for both, because Spark can never go below one second',
        'Spark micro-batch with a 10 ms trigger for both',
        'Spark Continuous Processing for both because it supports stateful joins',
      ],
      answer: 0,
      explanation:
        'Real-time Mode (Spark 4.3) covers stateless queries, deduplication, streaming aggregations and JVM transformWithState at millisecond latency. Stream-stream joins are unsupported, so that use case needs another engine. Micro-batch has a roughly 100 ms floor, and Continuous Processing is experimental, stateless and at-least-once.',
      tags: ['flink-vs-spark', 'spark-real-time-mode'],
    },
  ],
  assignment: {
    title: 'Module 1 Lab: Dual-Sink Streaming Router with Dead Letter Queue (DLQ)',
    md: `Northstar Commerce's real-time order processor consumes raw JSON messages from Kafka and routes them across three destinations:
- **Fast Path** (valid high-priority or recent orders) → low-latency operational store.
- **Cold Path** (all valid orders) → lakehouse micro-batch buffer.
- **Dead Letter Queue (\`orders_dlq\`)** → malformed payloads, missing required fields, negative amounts, or unsupported schema versions — **never** crashing the consumer thread!

Implement \`route_streaming_batch(raw_path: str, supported_schema_versions: set[int]) -> dict\` to validate, deduplicate by \`event_id\`, and route a simulated Kafka batch cleanly.`,
    exercise: {
      kind: 'python',
      id: 'p8-m1-assign-ex1',
      title: 'Dual-Sink & Dead Letter Queue (DLQ) Stream Router',
      difficulty: 'advanced',
      tags: ['stream-processing', 'dlq', 'idempotency'],
      prompt: `Read newline-delimited raw Kafka payloads from \`data/raw_kafka_batch.txt\` (note: some lines may be invalid JSON!).
Implement \`route_streaming_batch(raw_path: str, supported_schema_versions: set[int]) -> dict\`:

Validation rules for each line:
1. Must parse as a JSON object (\`dict\`); otherwise route to \`dlq\` with \`reason = "invalid_json"\`.
2. Must contain \`event_id\` (non-empty str), \`schema_version\` (int in \`supported_schema_versions\`), \`amount\` (number > 0), and \`priority\` (\`"high"\` or \`"standard"\`):
   - If \`schema_version\` is missing or not in \`supported_schema_versions\` → \`dlq\` with \`reason = "unsupported_schema"\`.
   - Else if \`event_id\` is missing/empty, \`amount\` is missing/not numeric/<= 0, or \`priority\` not in \`{"high", "standard"}\` → \`dlq\` with \`reason = "invalid_payload"\`.
3. Deduplicate valid events by \`event_id\` (first valid occurrence wins; count skipped duplicates in \`"duplicates_skipped"\`).
4. Route every unique valid event to \`"cold_path"\` (list of \`event_id\`s in arrival order), AND if \`priority == "high"\` OR \`amount >= 500\`, ALSO route its \`event_id\` to \`"fast_path"\`.
5. Return:
   - \`"fast_path"\`: list[str] of \`event_id\`s
   - \`"cold_path"\`: list[str] of \`event_id\`s
   - \`"dlq"\`: list[dict] of \`{"line_no": int, "reason": str}\` (1-indexed line numbers)
   - \`"duplicates_skipped"\`: int`,
      files: {
        'data/raw_kafka_batch.txt': [
          '{"event_id": "e1", "schema_version": 2, "amount": 120.0, "priority": "standard"}',
          '{"event_id": "e2", "schema_version": 2, "amount": 750.0, "priority": "standard"}',
          '{broken json payload',
          '{"event_id": "e3", "schema_version": 99, "amount": 45.0, "priority": "high"}',
          '{"event_id": "e4", "schema_version": 2, "amount": -10.0, "priority": "high"}',
          '{"event_id": "e2", "schema_version": 2, "amount": 750.0, "priority": "standard"}',
          '{"event_id": "e5", "schema_version": 1, "amount": 35.0, "priority": "high"}',
        ].join('\n'),
      },
      starter: `import json


def route_streaming_batch(
    raw_path: str, supported_schema_versions: set[int]
) -> dict:
    # TODO: parse, validate, deduplicate, and route to fast_path / cold_path / dlq
    raise NotImplementedError
`,
      hints: [
        'Use `enumerate(f, start=1)` so `line_no` is 1-indexed. Wrap `json.loads(line)` in `try ... except json.JSONDecodeError`.',
        'Check `isinstance(obj, dict)` after JSON parsing, then check `schema_version` (remember `isinstance(True, int)` is True in Python, so guard `not isinstance(v, bool)` if needed).',
        'Track `seen_ids = set()` for valid records. Remember a valid record with `priority == "high"` OR `amount >= 500` goes to BOTH `cold_path` and `fast_path`.',
      ],
      solution: `import json


def route_streaming_batch(
    raw_path: str, supported_schema_versions: set[int]
) -> dict:
    fast_path: list[str] = []
    cold_path: list[str] = []
    dlq: list[dict] = []
    seen_ids: set[str] = set()
    duplicates_skipped = 0

    with open(raw_path, "r", encoding="utf-8") as f:
        for line_no, raw in enumerate(f, start=1):
            raw = raw.strip()
            if not raw:
                continue
            try:
                obj = json.loads(raw)
            except json.JSONDecodeError:
                dlq.append({"line_no": line_no, "reason": "invalid_json"})
                continue

            if not isinstance(obj, dict):
                dlq.append({"line_no": line_no, "reason": "invalid_json"})
                continue

            sv = obj.get("schema_version")
            if isinstance(sv, bool) or not isinstance(sv, int) or sv not in supported_schema_versions:
                dlq.append({"line_no": line_no, "reason": "unsupported_schema"})
                continue

            eid = obj.get("event_id")
            amt = obj.get("amount")
            prio = obj.get("priority")
            valid_amt = isinstance(amt, (int, float)) and not isinstance(amt, bool) and amt > 0
            if not isinstance(eid, str) or not eid or not valid_amt or prio not in ("high", "standard"):
                dlq.append({"line_no": line_no, "reason": "invalid_payload"})
                continue

            if eid in seen_ids:
                duplicates_skipped += 1
                continue
            seen_ids.add(eid)

            cold_path.append(eid)
            if prio == "high" or amt >= 500:
                fast_path.append(eid)

    return {
        "fast_path": fast_path,
        "cold_path": cold_path,
        "dlq": dlq,
        "duplicates_skipped": duplicates_skipped,
    }
`,
      solutionExplanation: `A production stream router never lets a single poisoned message stall partition progress. Malformed JSON (line 3), unknown schema version 99 (line 4), and negative amount (line 5) are isolated to the DLQ with structured failure reasons; duplicate \`e2\` (line 6) is skipped idempotently; all unique valid records feed the Cold Path lakehouse while high-value (\`e2\`) and high-priority (\`e5\`) orders also trigger the Fast Path alert store.`,
      tests: [
        {
          name: 'routes valid events to cold_path and fast_path while deduplicating',
          code: `res = route_streaming_batch("data/raw_kafka_batch.txt", {1, 2})
assert res["cold_path"] == ["e1", "e2", "e5"], f"Unexpected cold_path: {res['cold_path']}"
assert res["fast_path"] == ["e2", "e5"], f"Unexpected fast_path: {res['fast_path']}"
assert res["duplicates_skipped"] == 1, f"Expected 1 duplicate skipped, got {res['duplicates_skipped']}"`,
        },
        {
          name: 'isolates poisoned messages to DLQ with exact line numbers and reasons',
          code: `res = route_streaming_batch("data/raw_kafka_batch.txt", {1, 2})
expected_dlq = [
    {"line_no": 3, "reason": "invalid_json"},
    {"line_no": 4, "reason": "unsupported_schema"},
    {"line_no": 5, "reason": "invalid_payload"},
]
assert res["dlq"] == expected_dlq, f"Expected DLQ {expected_dlq}, got {res['dlq']}"`,
        },
      ],
    },
  },
};
