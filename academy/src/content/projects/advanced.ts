import type { Project } from '../types';

const advancedProjects: Project[] = [
  /* ====================================================================== */
  /* 1. kafka-realtime (Phase 5)                                            */
  /* ====================================================================== */
  {
    id: 'kafka-realtime',
    title: 'Real-Time Fleet Telemetry Pipeline (Kafka 4.x KRaft → PostgreSQL)',
    level: 'advanced',
    phase: 5,
    tier: 'container',
    datasets: ['logistics'],
    problem: `Adapted and deepened from the roadmap's **Real-Time Fleet Streaming Ingestion (PRJ-03)**: **FleetPulse Logistics** operates 1,500 commercial delivery vans emitting GPS coordinates, speed (\`speed_kph\`), engine coolant temperature, and harsh-braking events continuously throughout each shift.

Right now, telemetry is dumped to overnight CSV exports and loaded into PostgreSQL at 03:00 UTC:
- Dispatchers discover speeding incidents (\`> 110 km/h\`) and overheating engines (\`> 105 °C\`) 12–18 hours too late to intervene
- Cellular dropouts cause vans to buffer events offline and flush them **out of order** minutes later — naive processing-time windows corrupt averages
- Network retries cause the producer to redeliver duplicate \`event_id\` payloads; without deduplication and idempotent sink keys, alert counts double-count
- Occasional corrupted firmware payloads (missing \`vehicle_id\`, negative speed, malformed JSON) crash naive consumers and stall partition consumption indefinitely

Your job is to build a **containerized, zero-ZooKeeper Apache Kafka 4.x (KRaft mode) real-time pipeline**: a partitioned telemetry producer with idempotency and deterministic fault injection, a stateful streaming consumer computing **5-minute event-time tumbling windows with watermarking and deduplication**, dead-letter queue (DLQ) routing for poison pills, **idempotent PostgreSQL upserts** for live dashboards, and a documented **at-least-once + idempotent sink vs. Kafka transactional exactly-once** trade-off analysis.`,
    objectives: [
      'Run Apache Kafka 4.x locally in pure KRaft consensus mode (zero ZooKeeper) with explicit topic partitioning and retention tuned for modest RAM',
      'Configure an idempotent Kafka producer (`enable.idempotence=true`, `acks=all`) partitioning deterministically by `vehicle_id` so per-vehicle events preserve partition ordering',
      'Implement event-time tumbling windows with per-partition watermarks and bounded allowed lateness to handle out-of-order cellular telemetry without unbounded state growth',
      'Quarantine malformed poison-pill messages to a dedicated Dead-Letter Queue (`fleet_telemetry_dlq`) with structured error metadata instead of crashing the consumer loop',
      'Guarantee end-to-end idempotent writes into PostgreSQL using deterministic composite primary keys `(vehicle_id, window_start)` and manual offset commits *after* database commit',
      'Measure consumer lag, throughput, and crash-recovery behavior under simulated broker/consumer restarts',
    ],
    requirements: [
      'Run Apache Kafka 4.x (`apache/kafka:4.4.0`, pure KRaft single-broker controller+broker) and `postgres:17-alpine` via `docker-compose.yml` with explicit `mem_limit` caps (combined <= 1.25 GB RAM) and healthchecks',
      'Provision two topics automatically via Makefile/init command: `fleet_telemetry` (6 partitions, RF=1 locally) and `fleet_telemetry_dlq` (3 partitions)',
      'Build a Python producer (`src/fleet_stream/producer.py`) keying every message by `vehicle_id`, supporting configurable rate (`--rate 50` default for 8 GB laptops, `--rate 200` on 16 GB Mac) and deterministic injection of 5% out-of-order events, 5% duplicate `event_id` retries, and 2% malformed poison pills',
      'Build a stateful consumer (`src/fleet_stream/consumer.py`) with `enable.auto.commit=false` that validates payloads, routes invalid records to `fleet_telemetry_dlq`, deduplicates by `event_id`, tracks event-time watermarks (`max_event_ts - allowed_lateness`), drops overly late events with logged counters, and aggregates 5-minute tumbling windows per `vehicle_id`',
      'Persist windowed metrics to PostgreSQL table `telemetry_window_metrics(vehicle_id, window_start, window_end, event_count, avg_speed_kph, max_speed_kph, max_coolant_c, alert_triggered, updated_at)` using `INSERT ... ON CONFLICT (vehicle_id, window_start) DO UPDATE`',
      'Persist threshold breaches (`max_speed_kph > 110.0` or `max_coolant_c > 105.0`) to `fleet_alerts` keyed by `(vehicle_id, window_start, alert_type)` so consumer replay never duplicates alerts',
      'Commit Kafka consumer offsets *only after* the PostgreSQL transaction commits (at-least-once delivery + idempotent sink = effectively-once database state)',
      'Provide a cold-path JSONL/Parquet archive sink and document exactly-once (EOS) semantics, consumer-group rebalancing, and failure recovery in `README.md`',
    ],
    architecture: `flowchart LR
    Prod["Telemetry Producer\nPython + confluent-kafka\nKeyed by vehicle_id\nacks=all, idempotence=true"] --> Topic["Kafka 4.x KRaft\nfleet_telemetry\n6 partitions, zero ZooKeeper"]
    Topic --> Cons["Stateful Stream Consumer\nSchema Check + Dedup\n5-min Event-Time Windows\nWatermark + Allowed Lateness"]
    Cons -->|Invalid JSON / Bad Range| DLQ["Kafka DLQ Topic\nfleet_telemetry_dlq\nError Reason + Raw Payload"]
    Cons -->|Idempotent Upsert\nPK: vehicle_id, window_start| PG[("PostgreSQL 17\ntelemetry_window_metrics\nfleet_alerts")]
    Cons -->|Cold Path Archive| Arch["Local JSONL / Parquet\ndata/archive/dt=YYYY-MM-DD/"]
    Cons -.->|Manual Offset Commit\nAFTER PG Commit| Topic`,
    technologies: [
      'Apache Kafka 4.x (KRaft)',
      'Python 3.12+',
      'confluent-kafka',
      'PostgreSQL 17',
      'psycopg v3',
      'Docker Compose',
      'uv',
      'pytest',
    ],
    starterFiles: {
      'README.md': `# FleetPulse Logistics — Real-Time Kafka 4.x KRaft Telemetry Pipeline

Real-time vehicle telemetry streaming pipeline using **Apache Kafka 4.x (pure KRaft, zero ZooKeeper)**, event-time 5-minute tumbling windows with watermarking, Dead-Letter Queue (DLQ) isolation, and idempotent PostgreSQL upserts.

## Setup

### macOS (Apple Silicon / Intel) & Linux
\`\`\`bash
# 1. Start Kafka 4.x KRaft (768m cap) + PostgreSQL 17 (384m cap)
docker compose up -d
docker compose ps

# 2. Create Python environment with uv
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"

# 3. Create topics and initialize PostgreSQL tables
make init

# 4. In terminal 1: start the stateful consumer
make consume

# 5. In terminal 2: stream synthetic telemetry (use --rate 30 on 8 GB Linux)
make produce
\`\`\`

### Lightweight Profile (8 GB Ryzen 3 Linux)
- \`docker-compose.yml\` sets \`KAFKA_HEAP_OPTS="-Xmx384m -Xms256m"\` and caps total containers at ~1.15 GB RAM.
- Run \`make produce RATE=25 DURATION=60\` and inspect consumer lag with \`make lag\`.
- Run \`make down\` when finished to reclaim memory immediately.

## Learner TODOs
- [ ] Explain why keying messages by \`vehicle_id\` guarantees per-vehicle partition ordering without creating a single-partition bottleneck
- [ ] Document the difference between Kafka transactional EOS (\`isolation.level=read_committed\`) for Kafka→Kafka pipelines vs. at-least-once + idempotent \`ON CONFLICT\` sink for Kafka→PostgreSQL pipelines
- [ ] Record your measured consumer lag, DLQ count, late-event drop count, and crash-replay verification results
`,
      'docker-compose.yml': `services:
  kafka:
    image: apache/kafka:4.4.0
    container_name: fleetpulse-kafka-kraft
    mem_limit: 768m
    ports:
      - "9092:9092"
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
      KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: 0
      KAFKA_NUM_PARTITIONS: 6
      KAFKA_LOG_RETENTION_HOURS: 24
      KAFKA_HEAP_OPTS: "-Xmx384m -Xms256m"
    healthcheck:
      test: ["CMD-SHELL", "/opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list >/dev/null 2>&1"]
      interval: 10s
      timeout: 5s
      retries: 10

  postgres:
    image: postgres:17-alpine
    container_name: fleetpulse-postgres
    mem_limit: 384m
    environment:
      POSTGRES_USER: fleet
      POSTGRES_PASSWORD: fleet_dev_password
      POSTGRES_DB: fleet_telemetry
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U fleet -d fleet_telemetry"]
      interval: 5s
      timeout: 5s
      retries: 5
    volumes:
      - fleet_pg_data:/var/lib/postgresql/data

volumes:
  fleet_pg_data:
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "fleet-stream"
version = "0.1.0"
description = "Kafka 4.x KRaft real-time fleet telemetry pipeline with event-time windowing and idempotent Postgres sink"
requires-python = ">=3.12"
dependencies = [
  "confluent-kafka>=2.6",
  "psycopg[binary]>=3.2",
]

[project.optional-dependencies]
dev = [
  "pytest>=8.0",
  "ruff>=0.6",
]

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
`,
      Makefile: `BOOTSTRAP ?= localhost:9092
DATABASE_URL ?= postgresql://fleet:fleet_dev_password@localhost:5432/fleet_telemetry
RATE ?= 50
DURATION ?= 60

.PHONY: up down init topics migrate produce consume lag test lint

up:
	docker compose up -d

down:
	docker compose down -v

topics:
	docker exec fleetpulse-kafka-kraft /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --if-not-exists --topic fleet_telemetry --partitions 6 --replication-factor 1
	docker exec fleetpulse-kafka-kraft /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --if-not-exists --topic fleet_telemetry_dlq --partitions 3 --replication-factor 1

migrate:
	docker exec -i fleetpulse-postgres psql -U fleet -d fleet_telemetry -v ON_ERROR_STOP=1 < sql/01_init.sql

init: topics migrate

produce:
	KAFKA_BOOTSTRAP="$(BOOTSTRAP)" .venv/bin/python -m fleet_stream.producer --rate $(RATE) --duration $(DURATION)

consume:
	KAFKA_BOOTSTRAP="$(BOOTSTRAP)" DATABASE_URL="$(DATABASE_URL)" .venv/bin/python -m fleet_stream.consumer

lag:
	docker exec fleetpulse-kafka-kraft /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group fleet-window-aggregator

test:
	.venv/bin/pytest -v

lint:
	.venv/bin/ruff check src tests
`,
      'sql/01_init.sql': `-- FleetPulse Real-Time Telemetry Serving Schema
CREATE TABLE IF NOT EXISTS telemetry_window_metrics (
    vehicle_id       text NOT NULL,
    window_start     timestamptz NOT NULL,
    window_end       timestamptz NOT NULL,
    event_count      integer NOT NULL CHECK (event_count > 0),
    avg_speed_kph    numeric(6,2) NOT NULL,
    max_speed_kph    numeric(6,2) NOT NULL,
    max_coolant_c    numeric(5,2) NOT NULL,
    alert_triggered  boolean NOT NULL DEFAULT false,
    updated_at       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (vehicle_id, window_start)
);

CREATE INDEX IF NOT EXISTS idx_window_metrics_window_start
    ON telemetry_window_metrics (window_start DESC);

CREATE TABLE IF NOT EXISTS fleet_alerts (
    vehicle_id       text NOT NULL,
    window_start     timestamptz NOT NULL,
    alert_type       text NOT NULL CHECK (alert_type IN ('SPEEDING', 'OVERHEAT')),
    observed_value   numeric(6,2) NOT NULL,
    threshold_value  numeric(6,2) NOT NULL,
    recorded_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (vehicle_id, window_start, alert_type)
);

CREATE TABLE IF NOT EXISTS processed_event_ids (
    event_id         text PRIMARY KEY,
    event_ts         timestamptz NOT NULL,
    processed_at     timestamptz NOT NULL DEFAULT now()
);
`,
      'src/fleet_stream/__init__.py': `"""Real-time Kafka 4.x KRaft fleet telemetry pipeline."""
`,
      'src/fleet_stream/producer.py': `"""Deterministic synthetic fleet telemetry producer with fault injection."""
from __future__ import annotations

import argparse
import json
import os
import random
import time
from datetime import datetime, timedelta, timezone

from confluent_kafka import Producer


def build_producer(bootstrap_servers: str) -> Producer:
    """Configure an idempotent Kafka producer."""
    return Producer(
        {
            "bootstrap.servers": bootstrap_servers,
            "enable.idempotence": True,
            "acks": "all",
            "retries": 5,
            "linger.ms": 20,
            "compression.type": "lz4",
        }
    )


def generate_event(seq: int, rng: random.Random, now: datetime) -> tuple[str | None, str]:
    """Return (partition_key, json_payload). Injects 2% poison pills and 5% out-of-order events."""
    vehicle_id = f"VAN-{rng.randint(1, 24):03d}"
    roll = rng.random()
    if roll < 0.02:
        # Malformed poison pill for DLQ testing
        return vehicle_id, '{"event_id": "bad-' + str(seq) + '", "speed_kph": -42.0}'

    lag_seconds = rng.randint(20, 420) if roll < 0.07 else rng.randint(0, 3)
    event_ts = now - timedelta(seconds=lag_seconds)
    payload = {
        "event_id": f"evt-{seq:08d}",
        "vehicle_id": vehicle_id,
        "event_ts": event_ts.isoformat(),
        "speed_kph": round(rng.uniform(35.0, 125.0), 2),
        "coolant_c": round(rng.uniform(78.0, 112.0), 2),
        "lat": round(52.3 + rng.uniform(-0.15, 0.15), 5),
        "lon": round(4.9 + rng.uniform(-0.15, 0.15), 5),
    }
    return vehicle_id, json.dumps(payload)


def main() -> int:
    parser = argparse.ArgumentParser(description="Stream fleet telemetry into Kafka 4.x KRaft")
    parser.add_argument("--rate", type=int, default=50, help="Events per second")
    parser.add_argument("--duration", type=int, default=60, help="Run duration in seconds")
    parser.add_argument("--topic", default="fleet_telemetry")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    bootstrap = os.environ.get("KAFKA_BOOTSTRAP", "localhost:9092")
    producer = build_producer(bootstrap)
    rng = random.Random(args.seed)
    recent: list[tuple[str | None, str]] = []

    end_at = time.monotonic() + args.duration
    seq = 0
    while time.monotonic() < end_at:
        tick_start = time.monotonic()
        now = datetime.now(timezone.utc)
        for _ in range(args.rate):
            seq += 1
            # 5% duplicate redelivery simulation
            if recent and rng.random() < 0.05:
                key, value = rng.choice(recent)
            else:
                key, value = generate_event(seq, rng, now)
                recent.append((key, value))
                if len(recent) > 100:
                    recent.pop(0)
            producer.produce(args.topic, key=key, value=value.encode("utf-8"))
        producer.poll(0)
        sleep_s = max(0.0, 1.0 - (time.monotonic() - tick_start))
        time.sleep(sleep_s)

    producer.flush(10.0)
    print(f"Produced {seq} events to {args.topic}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`,
      'src/fleet_stream/consumer.py': `"""Stateful Kafka consumer with event-time tumbling windows, watermarks, DLQ, and PG upsert."""
from __future__ import annotations

from datetime import datetime, timezone


def floor_window_start(event_ts: datetime, window_seconds: int = 300) -> datetime:
    """Floor a UTC datetime to the start of its tumbling window."""
    epoch = int(event_ts.astimezone(timezone.utc).timestamp())
    floored = epoch - (epoch % window_seconds)
    return datetime.fromtimestamp(floored, tz=timezone.utc)


def validate_event(raw_payload: str) -> tuple[dict | None, str | None]:
    """Parse and validate a telemetry JSON string. Return (record, None) or (None, error_reason)."""
    # TODO: parse JSON safely, verify required keys (event_id, vehicle_id, event_ts, speed_kph, coolant_c),
    # validate 0 <= speed_kph <= 240 and -40 <= coolant_c <= 160, and parse ISO-8601 event_ts
    raise NotImplementedError("Implement validate_event")


def run_consumer() -> None:
    """Consume fleet_telemetry, route poison pills to DLQ, aggregate windows, upsert PG, then commit offsets."""
    # TODO:
    # 1. Create confluent_kafka.Consumer with enable.auto.commit=False and auto.offset.reset='earliest'
    # 2. Poll batches, validate each payload, produce invalid payloads to fleet_telemetry_dlq
    # 3. Deduplicate by event_id, advance event-time watermark, drop late events older than watermark
    # 4. Aggregate 5-minute tumbling windows per (vehicle_id, window_start)
    # 5. Upsert telemetry_window_metrics & fleet_alerts inside one psycopg transaction, archive raw JSONL,
    #    and call consumer.commit(asynchronous=False) ONLY after PostgreSQL commits
    raise NotImplementedError("Implement run_consumer")


if __name__ == "__main__":
    run_consumer()
`,
      'tests/test_windowing.py': `"""Starter unit tests for event-time windowing and payload validation."""
from datetime import datetime, timezone

from fleet_stream.consumer import floor_window_start, validate_event


def test_floor_window_start_five_minute_bucket() -> None:
    ts = datetime(2026, 11, 10, 14, 17, 42, tzinfo=timezone.utc)
    assert floor_window_start(ts, 300) == datetime(2026, 11, 10, 14, 15, 0, tzinfo=timezone.utc)


def test_validate_event_rejects_negative_speed() -> None:
    rec, err = validate_event('{"event_id":"e1","vehicle_id":"VAN-001","event_ts":"2026-11-10T14:15:00Z","speed_kph":-5,"coolant_c":90}')
    assert rec is None
    assert err is not None
    # TODO: add tests for watermark advancement, late-event dropping, duplicate suppression, and alert triggers
`,
    },
    tasks: [
      {
        title: 'Boot Kafka 4.x in pure KRaft mode and PostgreSQL 17',
        md: `Run \`make up && make init\`. Confirm both containers show \`healthy\` via \`docker compose ps\` and verify zero ZooKeeper containers exist. Describe the \`fleet_telemetry\` topic to confirm 6 partitions are assigned to broker node 1.`,
      },
      {
        title: 'Implement strict payload validation and Dead-Letter Queue (DLQ) routing',
        md: `Complete \`validate_event()\` in \`src/fleet_stream/consumer.py\` to check JSON syntax, required fields (\`event_id\`, \`vehicle_id\`, \`event_ts\`, \`speed_kph\`, \`coolant_c\`), ISO-8601 UTC timestamp parsing, and physical bounds (\`0 <= speed_kph <= 240\`, \`-40 <= coolant_c <= 160\`).

Route any invalid payload to \`fleet_telemetry_dlq\` wrapped in an envelope \`{"error_reason": ..., "source_partition": ..., "source_offset": ..., "raw_payload": ...}\` so bad firmware packets never stall the partition.`,
      },
      {
        title: 'Verify partition ordering and idempotent producer configuration',
        md: `Run \`make produce RATE=30 DURATION=20\` and inspect how \`vehicle_id\` keys distribute deterministically across the 6 partitions. Confirm why \`enable.idempotence=True\` + \`acks="all"\` prevents broker-side duplicates on transient producer retries.`,
      },
      {
        title: 'Implement event-time tumbling windows with watermarking and allowed lateness',
        md: `Floor each accepted event's \`event_ts\` into 5-minute buckets \`[window_start, window_start + 5m)\`. Track the high-water event timestamp (\`max_event_ts\`) per partition and compute \`watermark = max_event_ts - timedelta(seconds=allowed_lateness_seconds)\`.

- Events with \`event_ts >= watermark\` (even if slightly out-of-order!) update their window aggregate.
- Events with \`event_ts < watermark\` are rejected as late data, incremented in a \`late_dropped\` metric, and logged.`,
      },
      {
        title: 'Add event_id deduplication and bounded state eviction',
        md: `Track seen \`event_id\` values so the producer's 5% duplicate redeliveries do not inflate \`event_count\` or skew \`avg_speed_kph\`. Evict closed windows whose \`window_end <= watermark\` from in-memory state after flushing to PostgreSQL so RAM stays flat over multi-hour runs.`,
      },
      {
        title: 'Write idempotent PostgreSQL upserts and manual post-commit offset tracking',
        md: `Upsert each updated window into \`telemetry_window_metrics\` using \`ON CONFLICT (vehicle_id, window_start) DO UPDATE\` and insert threshold violations (\`max_speed_kph > 110\` or \`max_coolant_c > 105\`) into \`fleet_alerts\` with \`ON CONFLICT (vehicle_id, window_start, alert_type) DO UPDATE SET observed_value = GREATEST(...)\`.

Call \`consumer.commit(asynchronous=False)\` **strictly after** \`conn.commit()\` succeeds. Never enable \`enable.auto.commit=True\`.`,
      },
      {
        title: 'Add the cold-path archive sink and monitor consumer lag',
        md: `Append validated raw events to date-partitioned JSONL (or Parquet via PyArrow) under \`data/archive/dt=YYYY-MM-DD/events.jsonl\`. While streaming, run \`make lag\` in a second terminal to confirm \`LAG\` stays near zero across all 6 partitions.`,
      },
      {
        title: 'Run a crash-and-replay recovery drill',
        md: `Kill the consumer mid-batch (\`kill -9\`) right before an offset commit, restart \`make consume\`, and query PostgreSQL to prove:
- Zero messages were lost
- \`fleet_alerts\` has zero duplicate rows
- \`telemetry_window_metrics\` matches the deduplicated ground truth`,
      },
      {
        title: 'Pass the in-browser streaming window & watermark autograde',
        md: `Complete the browser Python autograde below to verify your exact event-time tumbling window, watermark lateness, deduplication, and DLQ state-machine logic, then finish your local \`pytest\` suite and architectural README notes.`,
      },
    ],
    testing: [
      'Unit tests for 5-minute tumbling window bucketing, boundary timestamps (`:00`, `:04:59`, `:05:00`), and schema validation bounds',
      'Out-of-order test proving an event within `allowed_lateness` updates its historical window while an event strictly older than the watermark is dropped',
      'Deduplication test verifying identical `event_id` redeliveries do not double-count `event_count` or distort `avg_speed_kph`',
      'DLQ isolation test confirming malformed JSON and out-of-range telemetry route to `fleet_telemetry_dlq` without interrupting healthy messages',
      'Crash-replay integration test confirming restarting the consumer from an earlier offset leaves identical PostgreSQL row counts and aggregates',
      'In-browser Python autograde passes 100% of checks',
    ],
    expectedOutputs: [
      'Running Kafka 4.x KRaft + PostgreSQL 17 Docker Compose stack under 1.25 GB combined RAM with zero ZooKeeper',
      'Populated `telemetry_window_metrics` and `fleet_alerts` tables in PostgreSQL plus `fleet_telemetry_dlq` poison-pill audit trail',
      'Date-partitioned cold-path archive files under `data/archive/`',
      'Consumer lag report (`make lag`) and crash-recovery verification notes in `README.md`',
      'Passing `pytest -v` and `ruff check` runs',
    ],
    rubric: [
      { criterion: 'Kafka 4.x KRaft (zero ZooKeeper) and PostgreSQL 17 compose stack boots cleanly within 1.25 GB RAM cap', points: 15 },
      { criterion: 'Idempotent producer keys by vehicle_id and injects realistic out-of-order, duplicate, and poison-pill traffic', points: 15 },
      { criterion: 'Event-time tumbling windows, watermark advancement, and allowed-lateness late-event drops behave accurately', points: 20 },
      { criterion: 'Poison-pill validation routes bad records to fleet_telemetry_dlq without stalling partition progress', points: 15 },
      { criterion: 'Idempotent PostgreSQL upserts + manual post-commit Kafka offset commits survive crash-and-replay cleanly', points: 20 },
      { criterion: 'Automated pytest suite, lag verification, and EOS vs. at-least-once README analysis are complete', points: 15 },
    ],
    stretch: [
      'Add a Kafka Streams / PySpark Structured Streaming consumer alongside your Python consumer and compare watermark state-store memory usage',
      'Integrate Apicurio Registry or Confluent Schema Registry with Avro/JSON Schema `BACKWARD` compatibility enforcement',
      'Implement a transactional Kafka→Kafka enrichment stage (`transactional.id`, `isolation.level=read_committed`) and contrast it with the Postgres idempotent sink',
      'Add a lightweight Grafana or SQL CLI live monitor refreshing top speeding vehicles and partition lag every 5 seconds',
    ],
    hardware: 'Configured specifically for modest hardware: Apache Kafka 4.x KRaft is pinned to `KAFKA_HEAP_OPTS="-Xmx384m -Xms256m"` (`mem_limit: 768m`) and PostgreSQL to `384m` (~1.15 GB combined). On the 8 GB Ryzen 3 3250U Linux laptop, stream at `--rate 25` to `--rate 50` and avoid launching optional Kafka UI/Grafana containers; on the 16 GB MacBook Air M5, `--rate 200+` runs effortlessly.',
    autograde: {
      kind: 'python',
      id: 'prj-kafka-realtime-check',
      title: 'Event-Time Tumbling Window, Watermark & DLQ Stream Processor',
      difficulty: 'advanced',
      tags: ['kafka', 'streaming', 'watermarks', 'windowing', 'dlq', 'deduplication'],
      xp: 250,
      files: {
        'data/telemetry_stream.jsonl': `{"event_id":"e01","vehicle_id":"VAN-01","event_ts":"2026-11-10T10:01:00Z","speed_kph":80.0,"coolant_c":88.0}
{"event_id":"e02","vehicle_id":"VAN-01","event_ts":"2026-11-10T10:03:00Z","speed_kph":120.0,"coolant_c":92.0}
{"event_id":"e02","vehicle_id":"VAN-01","event_ts":"2026-11-10T10:03:00Z","speed_kph":120.0,"coolant_c":92.0}
{"event_id":"e03","vehicle_id":"VAN-02","event_ts":"2026-11-10T10:04:00Z","speed_kph":95.0,"coolant_c":108.0}
{bad json line
{"event_id":"e04","vehicle_id":"VAN-02","event_ts":"2026-11-10T10:04:30Z","speed_kph":-15.0,"coolant_c":90.0}
{"event_id":"e05","vehicle_id":"VAN-01","event_ts":"2026-11-10T10:06:00Z","speed_kph":90.0,"coolant_c":86.0}
{"event_id":"e06","vehicle_id":"VAN-02","event_ts":"2026-11-10T10:05:10Z","speed_kph":75.0,"coolant_c":85.0}
{"event_id":"e07","vehicle_id":"VAN-01","event_ts":"2026-11-10T10:02:00Z","speed_kph":100.0,"coolant_c":89.0}
{"event_id":"e08","vehicle_id":"VAN-02","event_ts":"2026-11-10T10:08:00Z","speed_kph":85.0,"coolant_c":87.0}
`,
      },
      prompt: `Implement \`process_telemetry_stream(jsonl_path, window_seconds=300, allowed_lateness_seconds=60)\` in Python (stdlib only) to mirror your Kafka 4.x stateful stream processor.

Read raw JSON lines in stream order from \`jsonl_path\` and apply these exact streaming rules in order for each non-empty line:
1. **Validation & DLQ:** Parse JSON and require keys \`event_id\` (non-empty str), \`vehicle_id\` (non-empty str), \`event_ts\` (valid ISO-8601 UTC timestamp), \`speed_kph\` (number in \`[0, 240]\`), and \`coolant_c\` (number in \`[-40, 160]\`). Any invalid line is appended to \`dlq\` as \`{"raw": line, "reason": "<non-empty reason>"}\` and skipped.
2. **Deduplication:** Track seen \`event_id\`s (across valid accepted/late events). If \`event_id\` was already seen, increment \`duplicates_skipped\` and skip it.
3. **Event-Time Watermark & Lateness:** Maintain \`max_event_ts\` as the maximum valid \`event_ts\` seen so far.
   - Compute current \`watermark = max_event_ts - timedelta(seconds=allowed_lateness_seconds)\` (when \`max_event_ts\` exists).
   - If \`event_ts < watermark\`, append the \`event_id\` to \`late_dropped\` and do **not** include it in window aggregates.
   - Otherwise, update \`max_event_ts = max(max_event_ts, event_ts)\` and include the event in its tumbling window \`[window_start, window_start + window_seconds)\` where \`window_start\` is \`event_ts\` floored to a multiple of \`window_seconds\` (formatted as ISO-8601 with trailing \`"Z"\`, e.g. \`"2026-11-10T10:00:00Z"\`).
4. **Window Aggregation & Alerts:** For each \`(vehicle_id, window_start)\`, compute:
   - \`vehicle_id\`, \`window_start\`, \`window_end\` (ISO-8601 with \`"Z"\`)
   - \`event_count\` (int)
   - \`avg_speed_kph\` (float rounded to 2 decimals)
   - \`max_speed_kph\` (float rounded to 2 decimals)
   - \`max_coolant_c\` (float rounded to 2 decimals)
   - \`alert_triggered\` (bool: \`True\` if \`max_speed_kph > 110.0\` or \`max_coolant_c > 105.0\`)

Return a dict:
\`{"windows": [...sorted by (window_start, vehicle_id)...], "dlq": [...], "late_dropped": [...], "duplicates_skipped": int}\`.`,
      starter: `import json
from datetime import datetime, timedelta, timezone


def process_telemetry_stream(
    jsonl_path: str,
    window_seconds: int = 300,
    allowed_lateness_seconds: int = 60,
) -> dict:
    # TODO: implement validation + DLQ, event_id deduplication,
    # event-time watermark + late dropping, and tumbling window aggregation
    return {
        "windows": [],
        "dlq": [],
        "late_dropped": [],
        "duplicates_skipped": 0,
    }
`,
      hints: [
        'Parse ISO-8601 `"Z"` timestamps safely with `datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone(timezone.utc)` and format back with `.strftime("%Y-%m-%dT%H:%M:%SZ")`.',
        'Check lateness against the *current* `watermark = max_event_ts - timedelta(seconds=allowed_lateness_seconds)` *before* updating `max_event_ts`. For `e06` (`10:05:10Z`) arriving right after `e05` (`10:06:00Z`), watermark is `10:05:00Z`, so `e06` is accepted (within 60s lateness!), whereas `e07` (`10:02:00Z`) is strictly older than `10:05:00Z` and dropped.',
        'Floor an epoch timestamp to `window_seconds` via `epoch = int(ts.timestamp()); ws = epoch - (epoch % window_seconds)`. Group by `(vehicle_id, window_start_iso)` and sort final window dicts by `(w["window_start"], w["vehicle_id"])`.',
      ],
      solution: `import json
from datetime import datetime, timedelta, timezone


def _fmt_utc(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_and_validate(raw: str) -> tuple[dict | None, str | None]:
    try:
        obj = json.loads(raw)
    except json.JSONDecodeError as exc:
        return None, f"invalid_json: {exc.msg}"
    if not isinstance(obj, dict):
        return None, "payload_not_object"

    event_id = obj.get("event_id")
    vehicle_id = obj.get("vehicle_id")
    ts_raw = obj.get("event_ts")
    speed = obj.get("speed_kph")
    coolant = obj.get("coolant_c")

    if not isinstance(event_id, str) or not event_id.strip():
        return None, "missing_event_id"
    if not isinstance(vehicle_id, str) or not vehicle_id.strip():
        return None, "missing_vehicle_id"
    if not isinstance(ts_raw, str):
        return None, "missing_event_ts"
    try:
        event_ts = datetime.fromisoformat(ts_raw.replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError:
        return None, "invalid_event_ts"

    if isinstance(speed, bool) or not isinstance(speed, (int, float)) or not (0.0 <= float(speed) <= 240.0):
        return None, "speed_out_of_range"
    if isinstance(coolant, bool) or not isinstance(coolant, (int, float)) or not (-40.0 <= float(coolant) <= 160.0):
        return None, "coolant_out_of_range"

    return {
        "event_id": event_id.strip(),
        "vehicle_id": vehicle_id.strip(),
        "event_ts": event_ts,
        "speed_kph": float(speed),
        "coolant_c": float(coolant),
    }, None


def process_telemetry_stream(
    jsonl_path: str,
    window_seconds: int = 300,
    allowed_lateness_seconds: int = 60,
) -> dict:
    dlq: list[dict] = []
    late_dropped: list[str] = []
    duplicates_skipped = 0
    seen_ids: set[str] = set()
    max_event_ts: datetime | None = None
    buckets: dict[tuple[str, str], dict] = {}

    with open(jsonl_path, encoding="utf-8") as fh:
        for raw_line in fh:
            line = raw_line.strip()
            if not line:
                continue
            rec, err = _parse_and_validate(line)
            if err is not None or rec is None:
                dlq.append({"raw": line, "reason": err or "invalid"})
                continue

            eid = rec["event_id"]
            if eid in seen_ids:
                duplicates_skipped += 1
                continue
            seen_ids.add(eid)

            ts = rec["event_ts"]
            if max_event_ts is not None:
                watermark = max_event_ts - timedelta(seconds=allowed_lateness_seconds)
                if ts < watermark:
                    late_dropped.append(eid)
                    continue
                if ts > max_event_ts:
                    max_event_ts = ts
            else:
                max_event_ts = ts

            epoch = int(ts.timestamp())
            ws_epoch = epoch - (epoch % window_seconds)
            ws_dt = datetime.fromtimestamp(ws_epoch, tz=timezone.utc)
            we_dt = ws_dt + timedelta(seconds=window_seconds)
            ws_iso = _fmt_utc(ws_dt)
            key = (rec["vehicle_id"], ws_iso)

            if key not in buckets:
                buckets[key] = {
                    "vehicle_id": rec["vehicle_id"],
                    "window_start": ws_iso,
                    "window_end": _fmt_utc(we_dt),
                    "event_count": 0,
                    "speed_sum": 0.0,
                    "max_speed_kph": rec["speed_kph"],
                    "max_coolant_c": rec["coolant_c"],
                }
            b = buckets[key]
            b["event_count"] += 1
            b["speed_sum"] += rec["speed_kph"]
            b["max_speed_kph"] = max(b["max_speed_kph"], rec["speed_kph"])
            b["max_coolant_c"] = max(b["max_coolant_c"], rec["coolant_c"])

    windows = []
    for b in buckets.values():
        max_spd = round(b["max_speed_kph"], 2)
        max_cool = round(b["max_coolant_c"], 2)
        windows.append(
            {
                "vehicle_id": b["vehicle_id"],
                "window_start": b["window_start"],
                "window_end": b["window_end"],
                "event_count": b["event_count"],
                "avg_speed_kph": round(b["speed_sum"] / b["event_count"], 2),
                "max_speed_kph": max_spd,
                "max_coolant_c": max_cool,
                "alert_triggered": max_spd > 110.0 or max_cool > 105.0,
            }
        )
    windows.sort(key=lambda w: (w["window_start"], w["vehicle_id"]))

    return {
        "windows": windows,
        "dlq": dlq,
        "late_dropped": late_dropped,
        "duplicates_skipped": duplicates_skipped,
    }
`,
      solutionExplanation: `Validating payloads first isolates malformed JSON (\`{bad json line\`) and out-of-range sensor values (\`e04\` with negative speed) into \`dlq\` without corrupting watermark state. Tracking \`seen_ids\` prevents redelivered \`e02\` from inflating \`VAN-01\`'s window count or average speed. Comparing each event against \`watermark = max_event_ts - allowed_lateness\` accepts slightly delayed out-of-order event \`e06\` (\`10:05:10Z\` vs \`10:05:00Z\` watermark) while cleanly dropping stale event \`e07\` (\`10:02:00Z\`).`,
      tests: [
        {
          name: 'Malformed JSON and out-of-range speed poison pills are routed to DLQ',
          weight: 2,
          code: `res = process_telemetry_stream("data/telemetry_stream.jsonl", 300, 60)
assert len(res["dlq"]) == 2, f"Expected 2 DLQ items, got {res['dlq']}"
assert all(isinstance(d.get("reason"), str) and d["reason"].strip() for d in res["dlq"])`,
        },
        {
          name: 'Duplicate event_id redeliveries are skipped exactly once',
          weight: 2,
          code: `res = process_telemetry_stream("data/telemetry_stream.jsonl", 300, 60)
assert res["duplicates_skipped"] == 1, f"Expected 1 duplicate skipped, got {res['duplicates_skipped']}"`,
        },
        {
          name: 'Watermark accepts out-of-order e06 within lateness and drops overly late e07',
          weight: 3,
          code: `res = process_telemetry_stream("data/telemetry_stream.jsonl", 300, 60)
assert res["late_dropped"] == ["e07"], f"Expected late_dropped=['e07'], got {res['late_dropped']}"`,
        },
        {
          name: 'Tumbling 5-minute window aggregates and alert flags match expected ground truth',
          weight: 3,
          code: `res = process_telemetry_stream("data/telemetry_stream.jsonl", 300, 60)
wins = res["windows"]
expected = [
    {"vehicle_id": "VAN-01", "window_start": "2026-11-10T10:00:00Z", "window_end": "2026-11-10T10:05:00Z", "event_count": 2, "avg_speed_kph": 100.0, "max_speed_kph": 120.0, "max_coolant_c": 92.0, "alert_triggered": True},
    {"vehicle_id": "VAN-02", "window_start": "2026-11-10T10:00:00Z", "window_end": "2026-11-10T10:05:00Z", "event_count": 1, "avg_speed_kph": 95.0, "max_speed_kph": 95.0, "max_coolant_c": 108.0, "alert_triggered": True},
    {"vehicle_id": "VAN-01", "window_start": "2026-11-10T10:05:00Z", "window_end": "2026-11-10T10:10:00Z", "event_count": 1, "avg_speed_kph": 90.0, "max_speed_kph": 90.0, "max_coolant_c": 86.0, "alert_triggered": False},
    {"vehicle_id": "VAN-02", "window_start": "2026-11-10T10:05:00Z", "window_end": "2026-11-10T10:10:00Z", "event_count": 2, "avg_speed_kph": 80.0, "max_speed_kph": 85.0, "max_coolant_c": 87.0, "alert_triggered": False},
]
assert wins == expected, f"Window mismatch:\\ngot:      {wins}\\nexpected: {expected}"`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 2. pyspark-large-scale (Phase 5)                                       */
  /* ====================================================================== */
  {
    id: 'pyspark-large-scale',
    title: 'Large-Scale PySpark Processing: Skew Mitigation, AQE & Parquet Layout',
    level: 'advanced',
    phase: 5,
    tier: 'local',
    datasets: ['ecommerce'],
    problem: `**OmniMart Marketplace** processes nightly order-attribution logs joining tens of millions of clickstream events against merchant order facts and merchant metadata. A naive PySpark job worked in staging with 10,000 uniform rows, but fails in production for three classic distributed-compute reasons:

1. **Severe Key Skew:** A single mega-aggregator (\`merchant_id = "MERCH-HOT-001"\`) accounts for **40% of all rows**, causing 199 of 200 Spark shuffle tasks to finish in 2 seconds while 1 straggler task spills gigabytes to disk and triggers executor OOM errors
2. **Unnecessary Sort-Merge Shuffles:** Joining a 2 MB \`dim_merchants\` lookup table without a broadcast hint shuffles the entire multi-GB fact table unnecessarily across partitions
3. **The Small-File Problem:** Default \`spark.sql.shuffle.partitions = 200\` combined with \`partitionBy("event_date", "region")\` explodes output into thousands of 150 KB Parquet files, crippling downstream DuckDB/Athena metadata scans

Your job is to engineer a **reproducible PySpark batch processing benchmark** with a deterministic synthetic multi-GB data generator (**\`--scale full\` ~2–3 GB on 16 GB machines** and **\`--scale lite\` ~150–250 MB for 8 GB Ryzen 3 laptops**), reproduce the naive baseline failure/straggler profile, then fix it systematically using **Broadcast Hash Joins, Adaptive Query Execution (AQE) skew handling, explicit Salted Joins, and target-sized Parquet output partitioning (64–128 MB/file)** backed by \`explain("formatted")\` plan proofs.`,
    objectives: [
      'Generate a realistic, deterministic multi-GB skewed Parquet dataset with a scaled-down `--scale lite` profile for 8 GB RAM laptops',
      'Read Spark `explain("formatted")` physical plans and Spark UI stage metrics (shuffle read/write bytes, spill-to-disk, task duration P50 vs P99)',
      'Eliminate unnecessary fact-table shuffles using `broadcast()` for small dimension joins while verifying `BroadcastHashJoin` in the physical plan',
      'Mitigate severe key skew on large fact-to-fact joins using both AQE (`spark.sql.adaptive.skewJoin.enabled`) and explicit targeted key salting',
      'Eliminate the small-file problem by calculating target Parquet partition counts (`repartition` / `maxRecordsPerFile`) and choosing optimal Zstd/Snappy compression',
      'Benchmark naive vs. tuned execution times, shuffle spill, and output file-size distributions quantitatively',
    ],
    requirements: [
      'Provide a deterministic Parquet generator (`src/spark_scale/generate_data.py`) producing `raw_clicks`, `raw_orders` (40% skewed onto `MERCH-HOT-001`, 15% on `MERCH-HOT-002`, 45% across 5,000 normal merchants), and `dim_merchants` with `--scale lite` (~2M rows, ~180 MB) and `--scale full` (~25M rows, ~2.4 GB)',
      'Implement a **baseline naive job** (`--mode naive`) with AQE disabled and default `shuffle.partitions=200` to capture straggler task skew and small-file explosion metrics',
      'Implement a **tuned job** (`--mode tuned`) enabling AQE (`spark.sql.adaptive.enabled=true`, `coalescePartitions.enabled=true`, `skewJoin.enabled=true`), explicit `broadcast(dim_merchants)`, and targeted key salting (`0..N-1` salt buckets only for detected skewed keys)',
      'Verify mathematical equivalence between `--mode naive` and `--mode tuned` outputs (identical row count, identical total net revenue, identical per-merchant aggregates)',
      'Tune Parquet output layout (`partitionBy("event_date")` + bounded file count via `repartition("event_date", ...)` or `maxRecordsPerFile`) so average Parquet file size sits in the 32–128 MB target range (or proportionally sized in `--scale lite`) with zero sub-1 MB micro-files per active partition',
      'Save `explain("formatted")` physical plans for both naive and tuned jobs under `artifacts/` and report wall-clock time, shuffle bytes, file count, and median file size in `README.md`',
      'Run cleanly under `local[2]` with `--driver-memory 2g` on an 8 GB Linux laptop in `--scale lite` mode',
    ],
    architecture: `flowchart TD
    Gen["Synthetic Skew Generator\n--scale lite (180 MB / 8GB RAM)\n--scale full (2.4 GB / 16GB RAM)\n40% Skew on MERCH-HOT-001"] --> Raw["Raw Partitioned Parquet\nraw_clicks + raw_orders + dim_merchants"]
    Raw --> Naive["Baseline Naive Job\nAQE Off + SortMergeJoin\n200 Shuffle Partitions\n(Straggler + Small Files)"]
    Raw --> Tuned["Tuned PySpark Job\n1. BroadcastHashJoin (dim_merchants)\n2. Targeted Key Salting + AQE SkewJoin\n3. Coalesced Target-Sized Writes"]
    Tuned --> Curated["Curated Parquet Lake\npartitionBy(event_date)\nZstd/Snappy 64-128 MB Files"]
    Naive & Tuned --> Audit["Equivalence & Plan Audit\nexplain('formatted') + File-Size Stats\nExact Revenue Reconciliation"]`,
    technologies: [
      'Apache Spark 3.5 / 4.x',
      'PySpark',
      'Apache Parquet (Snappy / Zstd)',
      'Python 3.12+',
      'Java 17 (Temurin)',
      'uv',
      'pytest',
    ],
    starterFiles: {
      'README.md': `# OmniMart — Large-Scale PySpark Processing & Skew Optimization

Benchmarking and fixing classic distributed Spark bottlenecks (key skew, unneeded sort-merge shuffles, and Parquet small-file explosion) on a deterministic synthetic multi-GB dataset — with a built-in \`--scale lite\` mode for 8 GB laptops.

## Setup

### macOS (Apple Silicon)
\`\`\`bash
brew install --cask temurin@17
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"
\`\`\`

### Linux (8 GB Ryzen 3 3250U — Lite Mode Recommended)
\`\`\`bash
sudo apt-get update && sudo apt-get install -y openjdk-17-jdk-headless
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"

# Generate ~180 MB skewed dataset and run with strict 2 GB heap cap
make generate-lite
make run-naive SCALE=lite MASTER="local[2]" DRIVER_MEM=2g
make run-tuned SCALE=lite MASTER="local[2]" DRIVER_MEM=2g
\`\`\`

### Full Multi-GB Mode (16 GB MacBook Air M5)
\`\`\`bash
make generate-full
make run-naive SCALE=full MASTER="local[4]" DRIVER_MEM=6g
make run-tuned SCALE=full MASTER="local[4]" DRIVER_MEM=6g
\`\`\`

## Learner TODOs
- [ ] Paste a table comparing Naive vs. Tuned wall-clock time, output file count, median Parquet file size, and Spark UI P99/P50 task skew ratio
- [ ] Explain why salting ONLY detected skewed keys outperforms blind global salting of every key
- [ ] Document the exact physical operators observed in \`artifacts/plan_naive.txt\` vs. \`artifacts/plan_tuned.txt\`
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "spark-scale"
version = "0.1.0"
description = "PySpark large-scale skew mitigation, AQE tuning, and Parquet layout benchmark"
requires-python = ">=3.12"
dependencies = [
  "pyspark>=3.5.3",
  "pyarrow>=17.0",
]

[project.optional-dependencies]
dev = [
  "pytest>=8.0",
  "ruff>=0.6",
]

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
`,
      Makefile: `SCALE ?= lite
MASTER ?= local[2]
DRIVER_MEM ?= 2g

.PHONY: generate-lite generate-full run-naive run-tuned test lint clean-data

generate-lite:
	.venv/bin/python -m spark_scale.generate_data --scale lite --out data/raw

generate-full:
	.venv/bin/python -m spark_scale.generate_data --scale full --out data/raw

run-naive:
	.venv/bin/python -m spark_scale.job --mode naive --input data/raw --output data/out_naive --master "$(MASTER)" --driver-memory "$(DRIVER_MEM)"

run-tuned:
	.venv/bin/python -m spark_scale.job --mode tuned --input data/raw --output data/out_tuned --master "$(MASTER)" --driver-memory "$(DRIVER_MEM)"

test:
	.venv/bin/pytest -v

lint:
	.venv/bin/ruff check src tests

clean-data:
	rm -rf data/ artifacts/
`,
      'src/spark_scale/__init__.py': `"""Large-scale PySpark skew and Parquet optimization package."""
`,
      'src/spark_scale/generate_data.py': `"""Deterministic skewed Parquet dataset generator (lite ~180 MB, full ~2.4 GB)."""
from __future__ import annotations

import argparse
from pathlib import Path

from pyspark.sql import SparkSession, functions as F

SCALES = {
    "lite": {"orders": 1_500_000, "clicks": 3_000_000, "merchants": 2_000, "driver_mem": "2g"},
    "full": {"orders": 20_000_000, "clicks": 40_000_000, "merchants": 10_000, "driver_mem": "6g"},
}


def generate(scale: str, out_dir: str) -> None:
    cfg = SCALES[scale]
    spark = (
        SparkSession.builder.appName(f"omnimart-gen-{scale}")
        .master("local[2]" if scale == "lite" else "local[4]")
        .config("spark.driver.memory", cfg["driver_mem"])
        .config("spark.sql.parquet.compression.codec", "snappy")
        .getOrCreate()
    )
    try:
        base = Path(out_dir)
        base.mkdir(parents=True, exist_ok=True)

        # Small dimension table (~500 KB - 2 MB)
        merchants = (
            spark.range(0, cfg["merchants"])
            .select(
                F.when(F.col("id") == 0, F.lit("MERCH-HOT-001"))
                .when(F.col("id") == 1, F.lit("MERCH-HOT-002"))
                .otherwise(F.concat(F.lit("MERCH-"), F.lpad(F.col("id").cast("string"), 5, "0")))
                .alias("merchant_id"),
                F.element_at(F.array(F.lit("NA"), F.lit("EU"), F.lit("APAC")), ((F.col("id") % 3) + 1).cast("int")).alias("region"),
                F.element_at(F.array(F.lit("enterprise"), F.lit("midmarket"), F.lit("smb")), ((F.col("id") % 3) + 1).cast("int")).alias("tier"),
            )
        )
        merchants.coalesce(1).write.mode("overwrite").parquet(str(base / "dim_merchants"))

        # Skewed orders fact: 40% MERCH-HOT-001, 15% MERCH-HOT-002, 45% uniform tail
        r_ord = F.rand(seed=42)
        orders = (
            spark.range(0, cfg["orders"], numPartitions=8)
            .withColumn("_r", r_ord)
            .select(
                F.col("id").alias("order_id"),
                F.when(F.col("_r") < 0.40, F.lit("MERCH-HOT-001"))
                .when(F.col("_r") < 0.55, F.lit("MERCH-HOT-002"))
                .otherwise(
                    F.concat(
                        F.lit("MERCH-"),
                        F.lpad(((F.col("id") % (cfg["merchants"] - 2)) + 2).cast("string"), 5, "0"),
                    )
                )
                .alias("merchant_id"),
                F.date_add(F.lit("2026-10-01"), (F.col("id") % 30).cast("int")).alias("event_date"),
                F.round(F.lit(15.0) + (F.col("id") % 400) * F.lit(0.75), 2).alias("net_amount"),
            )
        )
        orders.write.mode("overwrite").parquet(str(base / "raw_orders"))

        # Skewed clicks fact keyed by merchant_id + event_date
        r_clk = F.rand(seed=99)
        clicks = (
            spark.range(0, cfg["clicks"], numPartitions=12)
            .withColumn("_r", r_clk)
            .select(
                F.col("id").alias("click_id"),
                F.when(F.col("_r") < 0.40, F.lit("MERCH-HOT-001"))
                .when(F.col("_r") < 0.55, F.lit("MERCH-HOT-002"))
                .otherwise(
                    F.concat(
                        F.lit("MERCH-"),
                        F.lpad(((F.col("id") % (cfg["merchants"] - 2)) + 2).cast("string"), 5, "0"),
                    )
                )
                .alias("merchant_id"),
                F.date_add(F.lit("2026-10-01"), (F.col("id") % 30).cast("int")).alias("event_date"),
                F.element_at(F.array(F.lit("web"), F.lit("ios"), F.lit("android")), ((F.col("id") % 3) + 1).cast("int")).alias("platform"),
            )
        )
        clicks.write.mode("overwrite").parquet(str(base / "raw_clicks"))
        print(f"Generated {scale} skewed dataset under {base}")
    finally:
        spark.stop()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--scale", choices=["lite", "full"], default="lite")
    parser.add_argument("--out", default="data/raw")
    args = parser.parse_args()
    generate(args.scale, args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`,
      'src/spark_scale/partition_math.py': `"""Pure-Python helpers for skew detection and Parquet partition sizing."""
from __future__ import annotations

import math


def plan_output_partitions(
    total_bytes: int,
    target_mb: int = 128,
    min_partitions: int = 1,
    max_partitions: int = 2000,
) -> int:
    """Compute target Parquet file count clamped to [min_partitions, max_partitions]."""
    # TODO: compute ceil(total_bytes / (target_mb * 1024 * 1024)) and clamp to bounds
    raise NotImplementedError("Implement plan_output_partitions")
`,
      'src/spark_scale/job.py': `"""PySpark benchmark job comparing naive vs. skew-optimized & partition-tuned execution."""
from __future__ import annotations

import argparse
import time
from pathlib import Path

from pyspark.sql import DataFrame, SparkSession, functions as F


def build_spark(mode: str, master: str, driver_memory: str) -> SparkSession:
    builder = (
        SparkSession.builder.appName(f"omnimart-{mode}")
        .master(master)
        .config("spark.driver.memory", driver_memory)
    )
    if mode == "naive":
        builder = (
            builder.config("spark.sql.adaptive.enabled", "false")
            .config("spark.sql.autoBroadcastJoinThreshold", "-1")
            .config("spark.sql.shuffle.partitions", "200")
        )
    else:
        # TODO: configure AQE (enabled, coalescePartitions, skewJoin), sensible shuffle partitions,
        # and zstd/snappy Parquet compression
        builder = builder.config("spark.sql.adaptive.enabled", "true")
    return builder.getOrCreate()


def run_naive(orders: DataFrame, clicks: DataFrame, merchants: DataFrame, output_dir: str) -> DataFrame:
    """Baseline unoptimized pipeline demonstrating skew & small-file explosion."""
    click_summary = clicks.groupBy("merchant_id", "event_date").agg(F.count("*").alias("click_count"))
    joined = (
        orders.join(click_summary, on=["merchant_id", "event_date"], how="inner")
        .join(merchants, on="merchant_id", how="inner")
    )
    joined.write.mode("overwrite").partitionBy("event_date", "region").parquet(output_dir)
    return joined


def run_tuned(orders: DataFrame, clicks: DataFrame, merchants: DataFrame, output_dir: str) -> DataFrame:
    """Optimized pipeline with broadcast join, targeted salting for skewed keys, and right-sized Parquet output."""
    # TODO:
    # 1. Pre-aggregate clicks by (merchant_id, event_date) — note: consider two-stage salted agg for skewed keys!
    # 2. Salt skewed merchant_ids on orders and replicate matching click_summary rows across salt buckets 0..N-1
    # 3. Broadcast dim_merchants via F.broadcast(merchants)
    # 4. Repartition cleanly by event_date with target file sizing and write compressed Parquet
    raise NotImplementedError("Implement run_tuned")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["naive", "tuned"], required=True)
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--master", default="local[2]")
    parser.add_argument("--driver-memory", default="2g")
    args = parser.parse_args()

    spark = build_spark(args.mode, args.master, args.driver_memory)
    try:
        base = Path(args.input)
        orders = spark.read.parquet(str(base / "raw_orders"))
        clicks = spark.read.parquet(str(base / "raw_clicks"))
        merchants = spark.read.parquet(str(base / "dim_merchants"))

        t0 = time.perf_counter()
        df = run_naive(orders, clicks, merchants, args.output) if args.mode == "naive" else run_tuned(orders, clicks, merchants, args.output)
        elapsed = time.perf_counter() - t0

        Path("artifacts").mkdir(exist_ok=True)
        plan_text = df._jdf.queryExecution().explainString(spark._jvm.org.apache.spark.sql.execution.ExplainMode.fromString("formatted"))
        Path(f"artifacts/plan_{args.mode}.txt").write_text(plan_text, encoding="utf-8")
        print(f"[{args.mode}] finished in {elapsed:.2f}s")
    finally:
        spark.stop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`,
      'tests/test_spark_pipeline.py': `"""Starter tests for partition sizing and Spark output equivalence."""
from spark_scale.partition_math import plan_output_partitions


def test_plan_output_partitions_rounds_up_to_target_mb() -> None:
    # 300 MB at 128 MB target -> 3 partitions
    assert plan_output_partitions(300 * 1024 * 1024, target_mb=128) == 3
    # TODO: add Spark local[1] equivalence test comparing naive vs. tuned outputs on a 1,000-row skewed fixture
`,
    },
    tasks: [
      {
        title: 'Generate the deterministic skewed synthetic dataset',
        md: `Run \`make generate-lite\` (180 MB, ideal for 8 GB RAM) or \`make generate-full\` (2.4 GB on 16 GB Mac). Inspect the skew distribution by running a quick PySpark \`groupBy("merchant_id").count().orderBy(F.desc("count")).show(5)\` to confirm \`MERCH-HOT-001\` holds ~40% of rows.`,
      },
      {
        title: 'Run the baseline naive job and capture bottleneck evidence',
        md: `Execute \`make run-naive\`. Record wall-clock runtime, inspect \`artifacts/plan_naive.txt\` (notice \`SortMergeJoin\` on both joins and zero broadcast), and measure the output file count and size histogram under \`data/out_naive\`:

\`\`\`bash
find data/out_naive -name '*.parquet' | wc -l
find data/out_naive -name '*.parquet' -exec ls -lh {} + | head -n 20
\`\`\``,
      },
      {
        title: 'Configure Adaptive Query Execution (AQE) and shuffle partitions',
        md: `In \`build_spark("tuned", ...)\`, enable \`spark.sql.adaptive.enabled=true\`, \`spark.sql.adaptive.coalescePartitions.enabled=true\`, \`spark.sql.adaptive.skewJoin.enabled=true\`, \`spark.sql.adaptive.advisoryPartitionSizeInBytes=64m\`, and \`spark.sql.parquet.compression.codec=zstd\` (or \`snappy\`). Lower \`spark.sql.shuffle.partitions\` appropriately for your machine (\`16\`–\`32\` in lite mode, \`64\`–\`128\` in full mode).`,
      },
      {
        title: 'Apply BroadcastHashJoin for small dimension enrichment',
        md: `Wrap \`dim_merchants\` in \`F.broadcast(merchants)\` inside \`run_tuned\`. Re-inspect \`artifacts/plan_tuned.txt\` to verify \`BroadcastHashJoin\` replaced the expensive shuffle on \`merchants\`.`,
      },
      {
        title: 'Implement targeted key salting for skewed fact-to-fact joins',
        md: `Detect hot keys whose row count exceeds \`3x\` the mean key count (or pass \`skewed_keys = ["MERCH-HOT-001", "MERCH-HOT-002"]\`).
- On the large left side (\`orders\`), attach \`salt = floor(rand() * N)\` **only** for skewed keys (leaving non-skewed keys at \`salt = 0\`).
- On the right side (\`click_summary\`), explode \`salt = array(0, 1, ..., N-1)\` **only** for skewed keys (keeping \`salt = 0\` for normal keys).
- Join on \`["merchant_id", "event_date", "salt"]\` and drop \`salt\`. Notice how this distributes the 40% hot key evenly across \`N\` tasks without bloating the 5,000 normal keys!`,
      },
      {
        title: 'Fix two-stage salted aggregation on raw_clicks',
        md: `Before joining, \`clicks.groupBy("merchant_id", "event_date").count()\` also hits skew on \`MERCH-HOT-001\`. Apply partial salt aggregation (\`groupBy(merchant_id, event_date, salt).count()\`) followed by final \`groupBy(merchant_id, event_date).sum("partial_cnt")\` and verify the speedup.`,
      },
      {
        title: 'Eliminate small Parquet files with partition sizing math',
        md: `Complete \`plan_output_partitions()\` in \`src/spark_scale/partition_math.py\`. Stop over-partitioning by low-cardinality \`region\` alongside \`event_date\` — partition solely by \`event_date\` and use \`repartition(target_files_per_day, "event_date")\` (or \`.option("maxRecordsPerFile", ...)\`) so every output Parquet file hits a healthy target size with zero tiny fragments.`,
      },
      {
        title: 'Verify exact numerical equivalence and publish benchmark results',
        md: `Write a verification check comparing \`data/out_naive\` vs. \`data/out_tuned\`: identical total row count, identical \`SUM(net_amount)\`, and identical per-\`merchant_id\` totals. Record the before/after wall-clock time, file count, and median file size table in \`README.md\`.`,
      },
      {
        title: 'Complete the in-browser skew-join & partition-math autograde',
        md: `Pass the browser Python autograde below to prove your targeted skew-detection, deterministic salting, partition load-balancing, and Parquet sizing algorithms work with exact mathematical parity.`,
      },
    ],
    testing: [
      'Unit tests for `plan_output_partitions` edge cases (zero bytes, clamping to `min_partitions` / `max_partitions`, exact multiples of `target_mb`)',
      'Equivalence test running both `run_naive` and `run_tuned` on a small skewed local Spark fixture and asserting identical sorted output rows and total revenue',
      'Physical-plan assertion parsing `explain("formatted")` to verify `BroadcastHashJoin` is present in tuned mode',
      'Parquet layout test checking output directory has zero empty files and file count stays below configured ceiling',
      'In-browser Python autograde passes 100% of checks',
    ],
    expectedOutputs: [
      'Reproducible skewed synthetic dataset generator supporting `--scale lite` and `--scale full`',
      'Side-by-side `artifacts/plan_naive.txt` and `artifacts/plan_tuned.txt` physical plans',
      'Right-sized date-partitioned Parquet output under `data/out_tuned`',
      'Benchmark comparison table in `README.md` (runtime, file count, median file size, equivalence check)',
      'Passing `pytest -v` and `ruff check` runs',
    ],
    rubric: [
      { criterion: 'Deterministic skewed generator runs cleanly in both --scale lite (8 GB safe) and --scale full modes', points: 15 },
      { criterion: 'Naive baseline reproduces skew and small-file issues with captured formatted physical plan', points: 15 },
      { criterion: 'BroadcastHashJoin and AQE configurations are verified in artifacts/plan_tuned.txt', points: 15 },
      { criterion: 'Targeted salted join balances skewed keys across buckets without bloating non-skewed keys', points: 25 },
      { criterion: 'Parquet output layout eliminates micro-files and achieves exact numerical equivalence with naive output', points: 15 },
      { criterion: 'Automated pytest suite, benchmark table, and README trade-off write-up are complete', points: 15 },
    ],
    stretch: [
      'Benchmark Parquet compression codecs (`snappy` vs `zstd` level 3 vs `gzip`) measuring write speed, disk footprint, and DuckDB read throughput',
      'Enable Spark Event Logging (`spark.eventLog.enabled=true`) and inspect stage spill-to-disk metrics in the Spark History Server',
      'Replace the manual salted join with Spark AQE automatic skew splitting only, and compare when AQE handles skew automatically vs. when manual salting still wins (e.g., pre-join skewed aggregations)',
      'Sort within partitions (`sortWithinPartitions("merchant_id")`) before Parquet write and measure Parquet min/max row-group pruning speedup in DuckDB',
    ],
    hardware: 'Designed explicitly for both machines: on the **8 GB Ryzen 3 3250U Linux laptop**, use `--scale lite` (~180 MB Parquet), `--master "local[2]"`, and `--driver-memory 2g` (keeps JVM RSS under ~2.8 GB with zero swap thrashing). On the **16 GB MacBook Air M5**, run `--scale full` (~2.4 GB) with `--master "local[4]"` and `--driver-memory 6g` to experience genuine multi-GB shuffle spills and dramatic AQE/salting speedups.',
    autograde: {
      kind: 'python',
      id: 'prj-pyspark-large-scale-check',
      title: 'Targeted Salted Skew Join & Parquet Output Partition Planner',
      difficulty: 'advanced',
      tags: ['pyspark', 'skew', 'salting', 'parquet', 'partitioning', 'distributed-compute'],
      xp: 250,
      prompt: `Implement three pure-Python functions modeling Spark's skew-mitigation and Parquet layout engine:

1. \`detect_skewed_keys(fact_rows, key_col, skew_ratio=3.0) -> set[str]\`
   - Count occurrences of each \`row[key_col]\` across \`fact_rows\`.
   - If \`fact_rows\` is empty, return \`set()\`.
   - Compute \`mean_count = len(fact_rows) / len(counts)\`.
   - Return the set of keys where \`count >= skew_ratio * mean_count\`.

2. \`salted_inner_join(fact_rows, dim_rows, key_col, skewed_keys, salt_buckets=4) -> dict\`
   - Mirrors a **targeted salted shuffle join** in Spark:
     - For each fact row (at 0-based index \`idx\`): if \`row[key_col] in skewed_keys\`, assign \`salt = idx % salt_buckets\`; otherwise assign \`salt = 0\` (do **not** salt normal keys!).
     - For each dim row: if \`row[key_col] in skewed_keys\`, replicate it across every \`salt in range(salt_buckets)\`; otherwise keep a single copy with \`salt = 0\`.
     - Partition both sides by shuffle key \`(key_value, salt)\`.
     - Measure \`max_fact_partition_rows\` (the largest number of fact rows landing in any single \`(key_value, salt)\` shuffle bucket) and \`dim_replicated_rows\` (total dim rows emitted after selective replication).
     - Perform an inner join within each \`(key_value, salt)\` partition, merging \`{**fact_row, **dim_row}\` (without leaking any internal salt key into the output dicts!).
   - Return \`{"rows": joined_rows, "max_fact_partition_rows": int, "dim_replicated_rows": int}\`.

3. \`plan_output_partitions(total_bytes, target_mb=128, min_partitions=1, max_partitions=2000) -> int\`
   - Compute \`math.ceil(total_bytes / (target_mb * 1024 * 1024))\` (treating \`total_bytes <= 0\` as \`min_partitions\`), clamped strictly to \`[min_partitions, max_partitions]\`.`,
      starter: `import math
from collections import Counter, defaultdict


def detect_skewed_keys(
    fact_rows: list[dict],
    key_col: str,
    skew_ratio: float = 3.0,
) -> set[str]:
    # TODO: identify keys with count >= skew_ratio * mean_count
    return set()


def salted_inner_join(
    fact_rows: list[dict],
    dim_rows: list[dict],
    key_col: str,
    skewed_keys: set[str],
    salt_buckets: int = 4,
) -> dict:
    # TODO: selectively salt skewed_keys on fact_rows, replicate dim_rows only for skewed_keys,
    # execute partition-local inner join, and report shuffle skew metrics
    return {
        "rows": [],
        "max_fact_partition_rows": 0,
        "dim_replicated_rows": 0,
    }


def plan_output_partitions(
    total_bytes: int,
    target_mb: int = 128,
    min_partitions: int = 1,
    max_partitions: int = 2000,
) -> int:
    # TODO: compute target Parquet output partitions clamped to [min_partitions, max_partitions]
    return 0
`,
      hints: [
        'In `detect_skewed_keys`, use `counts = Counter(r[key_col] for r in fact_rows)`, compute `threshold = skew_ratio * (len(fact_rows) / len(counts))`, and return `{k for k, c in counts.items() if c >= threshold}`.',
        'In `salted_inner_join`, group `fact_parts[(k, salt)].append(row)` using `salt = (idx % salt_buckets) if k in skewed_keys else 0`, and group `dim_parts[(k, s)].append(row)` over `range(salt_buckets)` when `k in skewed_keys` else `[0]`.',
        'For `max_fact_partition_rows`, take `max((len(v) for v in fact_parts.values()), default=0)`. For `plan_output_partitions`, clamp with `max(min_partitions, min(max_partitions, needed))`.',
      ],
      solution: `import math
from collections import Counter, defaultdict


def detect_skewed_keys(
    fact_rows: list[dict],
    key_col: str,
    skew_ratio: float = 3.0,
) -> set[str]:
    if not fact_rows:
        return set()
    counts = Counter(row[key_col] for row in fact_rows)
    mean_count = len(fact_rows) / len(counts)
    threshold = skew_ratio * mean_count
    return {k for k, c in counts.items() if c >= threshold}


def salted_inner_join(
    fact_rows: list[dict],
    dim_rows: list[dict],
    key_col: str,
    skewed_keys: set[str],
    salt_buckets: int = 4,
) -> dict:
    if salt_buckets < 1:
        raise ValueError("salt_buckets must be >= 1")

    fact_parts: dict[tuple, list[dict]] = defaultdict(list)
    for idx, row in enumerate(fact_rows):
        k = row[key_col]
        salt = (idx % salt_buckets) if k in skewed_keys else 0
        fact_parts[(k, salt)].append(row)

    dim_parts: dict[tuple, list[dict]] = defaultdict(list)
    dim_replicated_rows = 0
    for row in dim_rows:
        k = row[key_col]
        salts = range(salt_buckets) if k in skewed_keys else (0,)
        for s in salts:
            dim_parts[(k, s)].append(row)
            dim_replicated_rows += 1

    joined: list[dict] = []
    for part_key, f_list in fact_parts.items():
        d_list = dim_parts.get(part_key)
        if not d_list:
            continue
        for f_row in f_list:
            for d_row in d_list:
                joined.append({**f_row, **d_row})

    max_fact_partition_rows = max((len(v) for v in fact_parts.values()), default=0)
    return {
        "rows": joined,
        "max_fact_partition_rows": max_fact_partition_rows,
        "dim_replicated_rows": dim_replicated_rows,
    }


def plan_output_partitions(
    total_bytes: int,
    target_mb: int = 128,
    min_partitions: int = 1,
    max_partitions: int = 2000,
) -> int:
    if total_bytes <= 0:
        return min_partitions
    target_bytes = target_mb * 1024 * 1024
    needed = math.ceil(total_bytes / target_bytes)
    return max(min_partitions, min(max_partitions, needed))
`,
      solutionExplanation: `Selective key salting attacks skew with surgical precision: only \`MERCH-HOT-001\` (80 rows) gets split evenly into \`salt_buckets = 8\` shuffle partitions of 10 rows each (an 8x drop in max task load!), while normal keys stay at \`salt = 0\` so the right-side table only replicates rows belonging to hot keys instead of multiplying the entire dataset by 8x. \`plan_output_partitions\` prevents both undersized micro-files and oversized spilling partitions.`,
      tests: [
        {
          name: 'detect_skewed_keys isolates hot keys above skew_ratio * mean_count',
          weight: 2,
          code: `facts = [{"merchant_id": "HOT-1", "amt": 10}] * 80 + [
    {"merchant_id": f"M-{i:02d}", "amt": 5} for i in range(20)
]
hot = detect_skewed_keys(facts, "merchant_id", skew_ratio=3.0)
assert hot == {"HOT-1"}, f"Expected {{'HOT-1'}}, got {hot}"
assert detect_skewed_keys([], "merchant_id") == set()`,
        },
        {
          name: 'salted_inner_join produces mathematically identical rows to an unsalted inner join',
          weight: 3,
          code: `facts = [{"order_id": i, "merchant_id": "HOT-1", "amt": i} for i in range(80)] + [
    {"order_id": 100 + i, "merchant_id": f"M-{i:02d}", "amt": 5} for i in range(20)
]
dims = [{"merchant_id": "HOT-1", "region": "NA"}] + [
    {"merchant_id": f"M-{i:02d}", "region": "EU"} for i in range(18)
]
res = salted_inner_join(facts, dims, "merchant_id", {"HOT-1"}, salt_buckets=8)
assert len(res["rows"]) == 98, f"Expected 98 inner-joined rows (2 unmatched M-18/M-19), got {len(res['rows'])}"
assert sum(r["amt"] for r in res["rows"]) == sum(range(80)) + 18 * 5
assert all("salt" not in r for r in res["rows"]), "Internal salt key must not leak into output rows"`,
        },
        {
          name: 'salted_inner_join cuts max shuffle partition load by 8x and replicates only skewed dim rows',
          weight: 3,
          code: `facts = [{"order_id": i, "merchant_id": "HOT-1", "amt": 1} for i in range(80)] + [
    {"order_id": 100 + i, "merchant_id": f"M-{i:02d}", "amt": 1} for i in range(20)
]
dims = [{"merchant_id": "HOT-1", "region": "NA"}] + [
    {"merchant_id": f"M-{i:02d}", "region": "EU"} for i in range(20)
]
res = salted_inner_join(facts, dims, "merchant_id", {"HOT-1"}, salt_buckets=8)
assert res["max_fact_partition_rows"] == 10, f"Expected 80/8=10 max rows per bucket, got {res['max_fact_partition_rows']}"
assert res["dim_replicated_rows"] == 28, f"Expected 1*8 + 20*1 = 28 replicated dim rows, got {res['dim_replicated_rows']}"`,
        },
        {
          name: 'plan_output_partitions calculates ceiling and respects min/max bounds',
          weight: 2,
          code: `MB = 1024 * 1024
assert plan_output_partitions(0, target_mb=128, min_partitions=2) == 2
assert plan_output_partitions(128 * MB, target_mb=128) == 1
assert plan_output_partitions(128 * MB + 1, target_mb=128) == 2
assert plan_output_partitions(1024 * 1024 * MB, target_mb=128, max_partitions=500) == 500`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 3. cloud-warehouse (Phase 6)                                           */
  /* ====================================================================== */
  {
    id: 'cloud-warehouse',
    title: 'Cost-Governed Cloud Data Warehouse (BigQuery Sandbox / Redshift Star Schema)',
    level: 'advanced',
    phase: 6,
    tier: 'cloud',
    datasets: ['ecommerce'],
    problem: `**Veridian Retail** migrated three years of order, product, customer, and payment history into a cloud data warehouse. Within six weeks, their monthly query bill tripled and executive dashboards slowed to 35+ seconds:

- Analysts run \`SELECT *\` against unpartitioned raw order tables, scanning 100% of historical bytes on every dashboard refresh
- Joins between raw line items and split-payment tables silently double-count revenue
- There are no partition-filter requirements, no \`maximum_bytes_billed\` FinOps caps, and no separation between raw staging datasets and curated BI marts
- Nobody knows how much a query will cost *before* clicking Run

Your job is to design and deploy a **cost-governed dimensional Star Schema** (\`dim_date\`, \`dim_customer\`, \`dim_product\`, \`fct_order_lines\`, and pre-aggregated executive mart views) starting **100% free with zero credit card on Google BigQuery Sandbox** (10 GB active storage + 1 TB/month queries) — with an optional AWS Redshift Serverless Free Trial track — proving dramatic scan-byte reductions via **daily partitioning, multi-column clustering, \`require_partition_filter = true\`, and automated dry-run cost guardrails**.`,
    objectives: [
      'Provision a zero-credit-card Google BigQuery Sandbox warehouse (and optionally compare against AWS Redshift Serverless DISTKEY/SORTKEY architecture)',
      'Model a Kimball Star Schema (`dim_date`, `dim_customer`, `dim_product`, `fct_order_lines`) with explicit grain guarantees and NULL-safe dimension defaults',
      'Reduce scanned bytes by >85% using `PARTITION BY order_date`, `CLUSTER BY country, category, customer_id`, and `OPTIONS(require_partition_filter = true)`',
      'Implement automated FinOps cost controls: dry-run byte estimation, `maximum_bytes_billed` ceilings, partition expiration policies, and query-cost audit reports',
      'Prove zero-fan-out financial reconciliation between raw staging tables and dimensional fact tables',
      'Document complete billing alerts and zero-orphan teardown procedures for cloud hygiene',
    ],
    requirements: [
      'Follow the **Zero-Cost First** workflow: deploy and benchmark everything in **BigQuery Sandbox** (no billing account or credit card required; 10 GB storage, 1 TB/month query quota)',
      'Load synthetic or exported `ecommerce` CSV/Parquet files into a `raw_veridian` dataset, then build curated tables in `mart_veridian` via idempotent SQL DDL/DML scripts',
      'Create an unpartitioned baseline table `fct_order_lines_unpartitioned` alongside a partitioned + clustered table `fct_order_lines` (`PARTITION BY order_date`, `CLUSTER BY country, category, customer_id`, `require_partition_filter = true`)',
      'Build a Python FinOps CLI (`scripts/cost_guard.py`) that executes BigQuery `--dry_run` (or parses byte estimates), converts bytes to USD at `$6.25 / TiB` On-Demand pricing, and rejects queries exceeding a configurable threshold before execution',
      'Run and record 4 side-by-side dry-run benchmarks comparing `bytes_processed` on `fct_order_lines_unpartitioned` vs. `fct_order_lines` (single-month filter, single-country + category slice, `SELECT *` vs. column projection, and full-year rollup)',
      'Create a pre-aggregated daily/monthly mart view (`mart_monthly_category_revenue`) and verify exact cent-for-cent net revenue reconciliation against raw `order_items`',
      'If exploring the optional AWS Redshift Serverless Free Trial track, configure an **AWS Budgets $5 alert FIRST**, set `max_capacity` / base RPU minimum with idle auto-pause, and execute full teardown (`aws redshift-serverless delete-workgroup` + `delete-namespace`) immediately after benchmarking',
    ],
    architecture: `flowchart TD
    Src["E-Commerce Source Exports\nParquet / CSV\ncustomers, products, orders, items"] --> Raw["Raw Staging Dataset\nraw_veridian\nAppend-Only Landing"]
    Raw --> Mod["Idempotent SQL Transforms\nClean NULL Categories\nExact Net Line Math\nZero Payment Fan-Out"]
    Mod --> Dim["Dimensions\ndim_date, dim_customer\ndim_product"]
    Mod --> Fact["Partitioned + Clustered Fact\nfct_order_lines\nPARTITION BY order_date\nCLUSTER BY country, category\nrequire_partition_filter = true"]
    Dim & Fact --> Mart["BI Gold Marts\nmart_monthly_category_revenue"]
    Guard["FinOps Cost Guard CLI\n--dry_run Byte Check\nmaximum_bytes_billed Cap"] -.->|Blocks Expensive Queries| Fact
    Guard -.->|Blocks Expensive Queries| Mart`,
    technologies: [
      'Google BigQuery Sandbox (Zero Credit Card)',
      'BigQuery SQL & bq CLI',
      'AWS Redshift Serverless (Optional Track)',
      'PostgreSQL (Browser PGlite Autograde)',
      'Python 3.12+',
      'FinOps & Query Cost Governance',
    ],
    starterFiles: {
      'README.md': `# Veridian Retail — Cost-Governed Cloud Data Warehouse

Zero-cost-first dimensional Star Schema built on **Google BigQuery Sandbox (no credit card required)** with partitioning, clustering, mandatory partition filters, and automated dry-run FinOps cost guardrails.

## Zero-Cost Setup (BigQuery Sandbox — Recommended First)

1. Visit https://console.cloud.google.com/bigquery and sign in with a Google account.
2. Create a new project (e.g., \`veridian-wh-sandbox\`) **without** attaching a billing account — BigQuery Sandbox activates automatically (10 GB storage + 1 TB/month queries free; tables auto-expire after 60 days).

### macOS (Apple Silicon / Intel) & Linux CLI Setup
\`\`\`bash
# Install Google Cloud CLI (includes bq)
# macOS: brew install --cask google-cloud-sdk
# Linux: https://cloud.google.com/sdk/docs/install

gcloud auth login
gcloud config set project YOUR_SANDBOX_PROJECT_ID

# Create Python venv for FinOps cost guard + tests
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"

# Create datasets and deploy warehouse tables
make bq-init PROJECT_ID=YOUR_SANDBOX_PROJECT_ID
\`\`\`

## Optional Track: AWS Redshift Serverless Free Trial (Strict Budget Guardrails)
> **Cost Safety Rule:** Before provisioning ANY paid-tier or trial AWS resource:
> 1. Create an **AWS Budgets** Zero-Spend / **$5/month** email alert in Billing Console.
> 2. Confirm your account qualifies for the Redshift Serverless Free Trial ($300 credit) and set base capacity to the minimum RPU with a daily usage limit.
> 3. Run \`sql/redshift/01_star_schema_dist_sort.sql\`, capture \`EXPLAIN\` & \`SVL_QUERY_SUMMARY\` metrics, then **immediately delete the workgroup and namespace** so zero compute charges accrue.

## Teardown (Zero Orphaned Resources)
\`\`\`bash
# BigQuery Sandbox teardown
bq rm -r -f -d YOUR_SANDBOX_PROJECT_ID:raw_veridian
bq rm -r -f -d YOUR_SANDBOX_PROJECT_ID:mart_veridian
\`\`\`

## Learner TODOs
- [ ] Record your 4 dry-run \`totalBytesProcessed\` benchmarks (unpartitioned vs. partitioned+clustered vs. column projection)
- [ ] Explain why \`CLUSTER BY country, category, customer_id\` order matters (highest-filter-frequency columns first!)
- [ ] Compare BigQuery On-Demand (\`$6.25 / TiB\`) vs. BigQuery Editions (slot-based) and explain when each wins
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "cloud-warehouse-finops"
version = "0.1.0"
description = "Cloud warehouse Star Schema and dry-run FinOps cost guard"
requires-python = ">=3.12"
dependencies = []

[project.optional-dependencies]
dev = [
  "pytest>=8.0",
  "ruff>=0.6",
]

[tool.pytest.ini_options]
testpaths = ["tests"]
`,
      Makefile: `PROJECT_ID ?= veridian-wh-sandbox
LOCATION ?= US

.PHONY: bq-init bq-benchmark bq-teardown test lint

bq-init:
	bq --location=$(LOCATION) mk --dataset --if_not_exists $(PROJECT_ID):raw_veridian
	bq --location=$(LOCATION) mk --dataset --if_not_exists $(PROJECT_ID):mart_veridian
	bq query --use_legacy_sql=false --project_id=$(PROJECT_ID) < sql/bigquery/01_raw_tables.sql
	bq query --use_legacy_sql=false --project_id=$(PROJECT_ID) < sql/bigquery/02_star_schema.sql

bq-benchmark:
	.venv/bin/python scripts/cost_guard.py --sql-file sql/bigquery/03_cost_benchmarks.sql --max-mb 250

bq-teardown:
	bq rm -r -f -d $(PROJECT_ID):raw_veridian
	bq rm -r -f -d $(PROJECT_ID):mart_veridian

test:
	.venv/bin/pytest -v

lint:
	.venv/bin/ruff check scripts tests
`,
      'sql/bigquery/01_raw_tables.sql': `-- Raw landing tables in BigQuery Sandbox (populate from generated CSV/Parquet or BigQuery public/demo seeds)
CREATE TABLE IF NOT EXISTS raw_veridian.customers (
  customer_id INT64 NOT NULL,
  first_name  STRING,
  last_name   STRING,
  email       STRING,
  country     STRING NOT NULL,
  city        STRING,
  signup_date DATE NOT NULL,
  segment     STRING NOT NULL
);

CREATE TABLE IF NOT EXISTS raw_veridian.products (
  product_id INT64 NOT NULL,
  sku        STRING NOT NULL,
  name       STRING NOT NULL,
  category   STRING,
  unit_price NUMERIC NOT NULL,
  active     BOOL NOT NULL
);

CREATE TABLE IF NOT EXISTS raw_veridian.orders (
  order_id    INT64 NOT NULL,
  customer_id INT64 NOT NULL,
  order_ts    TIMESTAMP NOT NULL,
  status      STRING NOT NULL,
  channel     STRING NOT NULL
);

CREATE TABLE IF NOT EXISTS raw_veridian.order_items (
  order_id   INT64 NOT NULL,
  line_no    INT64 NOT NULL,
  product_id INT64 NOT NULL,
  quantity   INT64 NOT NULL,
  unit_price NUMERIC NOT NULL,
  discount   NUMERIC NOT NULL
);
`,
      'sql/bigquery/02_star_schema.sql': `-- Dimensional Star Schema with daily partitioning, clustering, and FinOps guardrails

-- 1. Product dimension (map NULL category -> 'Uncategorized')
CREATE OR REPLACE TABLE mart_veridian.dim_product AS
SELECT
  product_id,
  sku,
  name AS product_name,
  COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized') AS category,
  unit_price,
  active
FROM raw_veridian.products;

-- 2. Baseline UNPARTITIONED fact table (for scan-byte cost comparison)
CREATE OR REPLACE TABLE mart_veridian.fct_order_lines_unpartitioned AS
SELECT
  oi.order_id,
  oi.line_no,
  DATE(o.order_ts, 'UTC') AS order_date,
  o.customer_id,
  oi.product_id,
  c.country,
  COALESCE(NULLIF(TRIM(p.category), ''), 'Uncategorized') AS category,
  o.status AS order_status,
  oi.quantity,
  oi.unit_price,
  oi.discount,
  ROUND(oi.quantity * oi.unit_price * (1 - oi.discount), 2) AS net_line_amount
FROM raw_veridian.order_items oi
JOIN raw_veridian.orders o ON o.order_id = oi.order_id
JOIN raw_veridian.customers c ON c.customer_id = o.customer_id
JOIN raw_veridian.products p ON p.product_id = oi.product_id;

-- 3. TODO: Replace this stub with the PARTITIONED + CLUSTERED fact table:
--    PARTITION BY order_date
--    CLUSTER BY country, category, customer_id
--    OPTIONS(require_partition_filter = true, partition_expiration_days = 1095)
-- CREATE OR REPLACE TABLE mart_veridian.fct_order_lines ...
`,
      'sql/bigquery/03_cost_benchmarks.sql': `-- Benchmark queries: run with bq query --dry_run --use_legacy_sql=false to compare bytes scanned
-- Query A (Bad): SELECT * on unpartitioned table
-- Query B (Good): Partition-pruned + clustered + column-projected query on mart_veridian.fct_order_lines
SELECT
  country,
  category,
  COUNT(DISTINCT order_id) AS order_count,
  ROUND(SUM(net_line_amount), 2) AS net_revenue
FROM mart_veridian.fct_order_lines
WHERE order_date BETWEEN DATE '2025-01-01' AND DATE '2025-12-31'
  AND order_status IN ('placed', 'shipped', 'delivered')
  AND country = 'Germany'
GROUP BY country, category
ORDER BY net_revenue DESC;
`,
      'sql/redshift/01_star_schema_dist_sort.sql': `-- Optional AWS Redshift Serverless comparison DDL (DISTSTYLE / DISTKEY / COMPOUND SORTKEY)
-- Run ONLY after configuring an AWS Budgets $5 alert and confirming Free Trial credits!
CREATE TABLE IF NOT EXISTS mart_veridian.dim_product (
  product_id   INTEGER PRIMARY KEY,
  sku          VARCHAR(32) NOT NULL,
  product_name VARCHAR(128) NOT NULL,
  category     VARCHAR(64) NOT NULL,
  unit_price   DECIMAL(10,2) NOT NULL,
  active       BOOLEAN NOT NULL
)
DISTSTYLE ALL
SORTKEY (product_id);

-- TODO: Create mart_veridian.fct_order_lines with DISTSTYLE KEY DISTKEY(customer_id)
-- and COMPOUND SORTKEY(order_date, country, category)
`,
      'scripts/cost_guard.py': `"""FinOps BigQuery dry-run cost estimator & query ceiling guardrail."""
from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

TIB_BYTES = 1024 ** 4
ON_DEMAND_USD_PER_TIB = 6.25
MIN_BILLABLE_BYTES = 10 * 1024 * 1024  # BigQuery 10 MB minimum per table scan


def estimate_query_cost_usd(bytes_processed: int, usd_per_tib: float = ON_DEMAND_USD_PER_TIB) -> float:
    """Compute BigQuery On-Demand query cost enforcing the 10 MB minimum scan rule."""
    # TODO: handle 0 bytes (cached query = $0.00), enforce MIN_BILLABLE_BYTES for >0 bytes,
    # and return round(billable / TIB_BYTES * usd_per_tib, 6)
    raise NotImplementedError("Implement estimate_query_cost_usd")


def check_budget(bytes_processed: int, max_mb: float) -> tuple[bool, str]:
    """Return (allowed, human_message) comparing bytes_processed against max_mb ceiling."""
    # TODO: compare bytes_processed <= max_mb * 1024 * 1024 and format MB + USD cost
    raise NotImplementedError("Implement check_budget")


def dry_run_bq(sql_text: str) -> int:
    """Invoke bq CLI --dry_run --format=json and return totalBytesProcessed."""
    proc = subprocess.run(
        ["bq", "query", "--use_legacy_sql=false", "--dry_run", "--format=json"],
        input=sql_text,
        text=True,
        capture_output=True,
        check=True,
    )
    payload = json.loads(proc.stdout)
    return int(payload["statistics"]["totalBytesProcessed"])


def main() -> int:
    parser = argparse.ArgumentParser(description="Check BigQuery query cost before execution")
    parser.add_argument("--sql-file", required=True)
    parser.add_argument("--max-mb", type=float, default=250.0)
    args = parser.parse_args()

    sql_text = Path(args.sql_file).read_text(encoding="utf-8")
    total_bytes = dry_run_bq(sql_text)
    ok, msg = check_budget(total_bytes, args.max_mb)
    print(msg)
    return 0 if ok else 2


if __name__ == "__main__":
    raise SystemExit(main())
`,
      'tests/test_cost_guard.py': `"""Unit tests for BigQuery FinOps cost estimation and ceilings."""
from scripts.cost_guard import check_budget, estimate_query_cost_usd


def test_cached_zero_byte_query_costs_zero() -> None:
    assert estimate_query_cost_usd(0) == 0.0


def test_small_query_billed_at_10mb_minimum() -> None:
    cost = estimate_query_cost_usd(500_000)  # 500 KB -> billed as 10 MiB
    assert cost == round((10 * 1024 * 1024 / (1024 ** 4)) * 6.25, 6)
    # TODO: add tests for 1 TiB ($6.25), check_budget pass/reject thresholds, and negative-byte validation
`,
    },
    tasks: [
      {
        title: 'Activate BigQuery Sandbox with zero credit card and verify bq CLI',
        md: `Open BigQuery Console without adding a billing account, create your sandbox project, authenticate \`gcloud auth login\`, and confirm \`bq ls\` runs cleanly from your terminal. Never link a personal credit card until you have set up billing budgets.`,
      },
      {
        title: 'Seed raw_veridian staging tables from e-commerce Parquet/CSV data',
        md: `Generate or export the four \`ecommerce\` tables (\`customers\`, \`products\`, \`orders\`, \`order_items\`) as Parquet or CSV and load them into \`raw_veridian\` using \`bq load --source_format=PARQUET\` (or \`CSV\`). Verify row counts match source files.`,
      },
      {
        title: 'Build conformed dimensions (dim_date, dim_customer, dim_product)',
        md: `Create \`mart_veridian.dim_date\` covering 2024–2026 via \`GENERATE_DATE_ARRAY('2024-01-01', '2026-12-31')\`, normalize \`dim_customer\` emails (\`LOWER(TRIM(email))\`), and map \`NULL\` product categories (like Gift Card 50) to \`'Uncategorized'\` in \`dim_product\`.`,
      },
      {
        title: 'Build unpartitioned vs. partitioned + clustered fct_order_lines tables',
        md: `Deploy both \`fct_order_lines_unpartitioned\` and \`fct_order_lines\` with:

\`\`\`sql
PARTITION BY order_date
CLUSTER BY country, category, customer_id
OPTIONS (
  require_partition_filter = true,
  partition_expiration_days = 1095
)
\`\`\`

Verify that querying \`fct_order_lines\` *without* a \`WHERE order_date ...\` filter is rejected immediately by BigQuery with a partition-filter error.`,
      },
      {
        title: 'Implement the Python FinOps dry-run cost guard CLI',
        md: `Complete \`estimate_query_cost_usd()\` and \`check_budget()\` in \`scripts/cost_guard.py\`, enforcing BigQuery's 10 MiB minimum billable scan rule and \`$6.25 / TiB\` On-Demand pricing. Pass \`--maximum_bytes_billed=104857600\` (100 MB) on interactive \`bq query\` commands as a server-side safety net.`,
      },
      {
        title: 'Run dry-run cost benchmarks and record scan-byte savings',
        md: `Compare \`bq query --dry_run\` bytes processed across 4 query shapes:
1. \`SELECT *\` on unpartitioned table (worst case)
2. Column-projected query on unpartitioned table
3. Date-filtered query on partitioned + clustered table
4. Date + \`country\` + \`category\` filtered query on partitioned + clustered table

Document exact byte counts and percentage savings in \`README.md\`.`,
      },
      {
        title: 'Build pre-aggregated BI marts and verify zero-fan-out reconciliation',
        md: `Create \`mart_veridian.mart_monthly_category_revenue\` and run a reconciliation check confirming \`SUM(net_line_amount)\` across \`fct_order_lines\` equals \`SUM(ROUND(quantity * unit_price * (1 - discount), 2))\` on \`raw_veridian.order_items\` to the exact cent (\`diff = 0.00\`).`,
      },
      {
        title: 'Verify teardown hygiene (and optional Redshift Serverless comparison)',
        md: `Run \`make bq-teardown\` once you have captured your screenshots and metrics (or verify Sandbox 60-day auto-expiration). If you also ran the optional AWS Redshift Serverless Free Trial track, confirm both workgroup and namespace are deleted in AWS Console so zero idle charges remain.`,
      },
      {
        title: 'Pass the in-browser PostgreSQL star-schema & partition-pruning autograde',
        md: `Complete the live PGlite SQL autograde below directly over the Academy's \`ecommerce\` dataset to verify your dimensional modeling, composite partition/cluster indexing, NULL-category handling, and 2025 revenue aggregation.`,
      },
    ],
    testing: [
      'Unit tests for `scripts/cost_guard.py` verifying 0-byte cache cost, 10 MiB minimum billing floor, `$6.25 / TiB` math, and budget rejection exit codes',
      'Negative test confirming a query without an `order_date` predicate fails against `require_partition_filter = true`',
      'Dry-run comparison proving partitioned + clustered + column-projected scan bytes are strictly lower than unpartitioned `SELECT *`',
      'Financial reconciliation query proving `SUM(net_line_amount)` in `fct_order_lines` matches raw `order_items` with zero fan-out',
      'In-browser PGlite SQL autograde passes 100% of checks on the `ecommerce` dataset',
    ],
    expectedOutputs: [
      'BigQuery Sandbox datasets (`raw_veridian`, `mart_veridian`) with `dim_date`, `dim_customer`, `dim_product`, and partitioned/clustered `fct_order_lines`',
      'Working `scripts/cost_guard.py` CLI and passing `pytest` suite',
      '4-query dry-run byte & USD cost comparison table in `README.md`',
      'Verified cent-exact revenue reconciliation query output',
      'Completed teardown confirmation with zero active paid cloud resources',
    ],
    rubric: [
      { criterion: 'Zero-cost BigQuery Sandbox deployment executes cleanly with no credit card and clean teardown script', points: 15 },
      { criterion: 'Star schema dimensions and fct_order_lines enforce exact grain and NULL-safe category normalization', points: 20 },
      { criterion: 'Partitioning (order_date), clustering (country, category, customer_id), and require_partition_filter are configured properly', points: 20 },
      { criterion: 'FinOps dry-run cost_guard.py accurately enforces 10 MiB minimum billing and byte ceilings', points: 15 },
      { criterion: 'Quantitative dry-run scan benchmarks and exact revenue reconciliation are documented in README.md', points: 15 },
      { criterion: 'In-browser SQL autograde and local pytest checks pass 100%', points: 15 },
    ],
    stretch: [
      'Create a BigQuery Materialized View over `fct_order_lines` grouped by `(order_date, country, category)` and inspect smart-tuning query rewrites in the execution graph',
      'Export the Star Schema to Parquet and benchmark BigQuery Sandbox scan latency vs. local DuckDB over the exact same files',
      'Model BigQuery Storage Billing trade-offs (Logical Bytes vs. Physical Compressed Bytes) using `INFORMATION_SCHEMA.TABLE_STORAGE`',
      'Add an `INFORMATION_SCHEMA.JOBS_BY_PROJECT` cost-attribution view ranking the top 5 most expensive queries by user and label',
    ],
    hardware: 'Near-zero local resource footprint! All warehouse compute runs in **Google BigQuery Sandbox** in the cloud at $0, while the `bq` CLI and Python FinOps scripts consume under 150 MB RAM — runs identically on the 8 GB Ryzen 3 3250U Linux laptop and the 16 GB MacBook Air M5 with zero Docker required.',
    autograde: {
      kind: 'sql',
      id: 'prj-cloud-warehouse-check',
      title: 'Warehouse Star Schema, Partition/Cluster Indexing & 2025 Revenue Mart',
      difficulty: 'advanced',
      tags: ['cloud-warehouse', 'star-schema', 'partitioning', 'clustering', 'finops', 'ecommerce'],
      xp: 250,
      datasets: ['ecommerce'],
      prompt: `Build the core **Veridian Retail** analytical star schema in PostgreSQL directly over the seeded \`ecommerce\` dataset (\`customers\`, \`products\`, \`orders\`, \`order_items\`):

1. Create table \`wh_dim_product\` with columns \`(product_id, sku, product_name, category, unit_price, active)\` from \`products\`, mapping \`NULL\` or blank \`category\` to \`'Uncategorized'\`.
2. Create table \`wh_fct_order_lines\` at \`(order_id, line_no)\` grain containing every row of \`order_items\` joined to \`orders\`, \`customers\`, and \`wh_dim_product\`, with columns:
   - \`order_id\`, \`line_no\`
   - \`order_date\` — \`(o.order_ts AT TIME ZONE 'UTC')::date\`
   - \`customer_id\`, \`product_id\`, \`country\`, \`category\`, \`order_status\` (from \`o.status\`)
   - \`quantity\`, \`unit_price\`, \`discount\`
   - \`net_line_amount\` — \`ROUND(oi.quantity * oi.unit_price * (1 - oi.discount), 2)::numeric(12,2)\`
3. Create a composite B-tree index \`idx_wh_fct_order_lines_part_cluster\` on \`wh_fct_order_lines (order_date, country, category)\` mirroring BigQuery's partition-date + cluster-column physical pruning layout.
4. Finish with a **partition-pruned 2025** query over \`wh_fct_order_lines\` restricted to \`order_date >= DATE '2025-01-01' AND order_date < DATE '2026-01-01'\` and \`order_status IN ('placed', 'shipped', 'delivered')\`, grouped by \`(country, category)\`, returning:
   \`country, category, COUNT(DISTINCT order_id) AS order_count, COUNT(*) AS line_count, ROUND(SUM(net_line_amount), 2) AS net_revenue\`
   ordered by \`country ASC, category ASC\`.`,
      starter: `-- 1. Build wh_dim_product (map NULL/blank category -> 'Uncategorized')
-- CREATE TABLE wh_dim_product AS ...;

-- 2. Build wh_fct_order_lines at (order_id, line_no) grain
-- CREATE TABLE wh_fct_order_lines AS ...;

-- 3. Create composite index idx_wh_fct_order_lines_part_cluster on (order_date, country, category)
-- CREATE INDEX idx_wh_fct_order_lines_part_cluster ON ...;

-- 4. Partition-pruned 2025 revenue summary by (country, category)
SELECT 'TODO'::text AS country, 'TODO'::text AS category, 0::bigint AS order_count, 0::bigint AS line_count, 0.00::numeric AS net_revenue;
`,
      hints: [
        'Use `COALESCE(NULLIF(TRIM(category), \'\'), \'Uncategorized\')` in `wh_dim_product` so `Gift Card 50` (which has a NULL category) is never lost in GROUP BY rollups.',
        'In `wh_fct_order_lines`, compute `order_date` strictly in UTC via `(o.order_ts AT TIME ZONE \'UTC\')::date` and compute `net_line_amount` as `ROUND(oi.quantity * oi.unit_price * (1 - oi.discount), 2)::numeric(12,2)`.',
        'Do NOT join `payments` into `wh_fct_order_lines` — joining payments at line-item grain causes revenue fan-out on split-payment orders! Index with `CREATE INDEX idx_wh_fct_order_lines_part_cluster ON wh_fct_order_lines (order_date, country, category);`.',
      ],
      solution: `CREATE TABLE wh_dim_product AS
SELECT
  product_id,
  sku,
  name AS product_name,
  COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized') AS category,
  unit_price,
  active
FROM products;

CREATE TABLE wh_fct_order_lines AS
SELECT
  oi.order_id,
  oi.line_no,
  (o.order_ts AT TIME ZONE 'UTC')::date AS order_date,
  o.customer_id,
  oi.product_id,
  c.country,
  p.category,
  o.status AS order_status,
  oi.quantity,
  oi.unit_price,
  oi.discount,
  ROUND(oi.quantity * oi.unit_price * (1 - oi.discount), 2)::numeric(12,2) AS net_line_amount
FROM order_items oi
JOIN orders o ON o.order_id = oi.order_id
JOIN customers c ON c.customer_id = o.customer_id
JOIN wh_dim_product p ON p.product_id = oi.product_id;

CREATE INDEX idx_wh_fct_order_lines_part_cluster
  ON wh_fct_order_lines (order_date, country, category);

SELECT
  country,
  category,
  COUNT(DISTINCT order_id) AS order_count,
  COUNT(*) AS line_count,
  ROUND(SUM(net_line_amount), 2) AS net_revenue
FROM wh_fct_order_lines
WHERE order_date >= DATE '2025-01-01'
  AND order_date < DATE '2026-01-01'
  AND order_status IN ('placed', 'shipped', 'delivered')
GROUP BY country, category
ORDER BY country ASC, category ASC;
`,
      solutionExplanation: `Normalizing NULL product categories into \`'Uncategorized'\` inside \`wh_dim_product\` guarantees every product (including gift cards) rolls up cleanly. Keeping \`wh_fct_order_lines\` strictly at \`(order_id, line_no)\` grain — without joining multi-row \`payments\` — eliminates fan-out and reconciles cent-for-cent with raw \`order_items\`. Indexing \`(order_date, country, category)\` mirrors BigQuery's partition-date + clustering pruning key order, while using a half-open range \`order_date >= '2025-01-01' AND order_date < '2026-01-01'\` keeps the predicate sargable and partition-prunable.`,
      checks: [
        {
          type: 'assert',
          name: 'wh_dim_product contains all products with zero NULL categories',
          weight: 2,
          query: `SELECT (SELECT count(*) FROM wh_dim_product) = (SELECT count(*) FROM products)
             AND NOT EXISTS (SELECT 1 FROM wh_dim_product WHERE category IS NULL OR trim(category) = '')
             AND EXISTS (SELECT 1 FROM wh_dim_product WHERE sku = 'GC-0050' AND category = 'Uncategorized')`,
        },
        {
          type: 'assert',
          name: 'wh_fct_order_lines preserves exact (order_id, line_no) grain and cent-exact net revenue',
          weight: 3,
          query: `SELECT (SELECT count(*) FROM wh_fct_order_lines) = (SELECT count(*) FROM order_items)
             AND (SELECT SUM(net_line_amount) FROM wh_fct_order_lines)
               = (SELECT SUM(ROUND(quantity * unit_price * (1 - discount), 2)) FROM order_items)`,
        },
        {
          type: 'assert',
          name: 'Composite partition/cluster index idx_wh_fct_order_lines_part_cluster exists on (order_date, country, category)',
          weight: 2,
          query: `SELECT EXISTS (
            SELECT 1 FROM pg_indexes
            WHERE tablename = 'wh_fct_order_lines'
              AND indexname = 'idx_wh_fct_order_lines_part_cluster'
              AND indexdef ILIKE '%(order_date, country, category)%'
          )`,
        },
        {
          type: 'resultMatches',
          name: 'Partition-pruned 2025 country & category revenue summary matches expected result',
          ordered: true,
          weight: 3,
          expected: `SELECT
            c.country,
            COALESCE(NULLIF(TRIM(p.category), ''), 'Uncategorized') AS category,
            COUNT(DISTINCT oi.order_id) AS order_count,
            COUNT(*) AS line_count,
            ROUND(SUM(ROUND(oi.quantity * oi.unit_price * (1 - oi.discount), 2)), 2) AS net_revenue
          FROM order_items oi
          JOIN orders o ON o.order_id = oi.order_id
          JOIN customers c ON c.customer_id = o.customer_id
          JOIN products p ON p.product_id = oi.product_id
          WHERE (o.order_ts AT TIME ZONE 'UTC')::date >= DATE '2025-01-01'
            AND (o.order_ts AT TIME ZONE 'UTC')::date < DATE '2026-01-01'
            AND o.status IN ('placed', 'shipped', 'delivered')
          GROUP BY c.country, COALESCE(NULLIF(TRIM(p.category), ''), 'Uncategorized')
          ORDER BY c.country ASC, category ASC`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 4. aws-e2e-pipeline (Phase 6)                                          */
  /* ====================================================================== */
  {
    id: 'aws-e2e-pipeline',
    title: 'AWS Serverless Data Pipeline & Terraform IaC (LocalStack-First → AWS)',
    level: 'advanced',
    phase: 6,
    tier: 'cloud',
    datasets: ['banking'],
    problem: `Adapted and deepened from the roadmap's **Production Cloud Platform Terraform (PRJ-04)**: **Meridian FinTech** lands daily merchant settlement JSON batches into Amazon S3, transforms them into partitioned Parquet, catalogs schemas in AWS Glue, and serves compliance analysts via Amazon Athena.

Their prototype was clicked together manually in the AWS Console:
- IAM roles carry wildcard \`"Action": "s3:*"\` and \`"Resource": "*"\` — violating least-privilege security audits
- S3 buckets lack encryption defaults, Public Access Blocks, versioning, and lifecycle transition rules, causing orphaned temp files to bloat storage bills
- Deploying to staging vs. prod is error-prone because nothing is expressed as Infrastructure as Code (IaC)
- Developers hesitate to iterate locally because running AWS Glue/Athena trials risks surprise invoices

Your job is to engineer a **modular Terraform-provisioned AWS Serverless Data Pipeline** (\`S3 Raw → Python/Glue ETL → S3 Curated Hive-Partitioned Parquet → Glue Data Catalog → Athena / DuckDB SQL\`) built and tested **100% locally at $0 first on LocalStack**, with a clean optional AWS Free Tier deployment path gated by **mandatory $5 AWS Budgets alerts, least-privilege IAM policies, and one-command \`terraform destroy\` teardown**.`,
    objectives: [
      'Provision S3 raw/curated/athena-results buckets, lifecycle rules, Glue Catalog database/tables, and least-privilege IAM roles declaratively with modular Terraform',
      'Develop and validate the entire AWS pipeline at $0 locally using LocalStack (`localstack/localstack`) + `boto3` endpoint override + DuckDB S3/Parquet query parity',
      'Enforce strict least-privilege IAM policies with zero wildcard actions (`s3:*`, `*`) or wildcard resources (`*`) and S3 Public Access Blocks enabled on every bucket',
      'Transform raw JSON merchant settlements into deduplicated, validated, Snappy Parquet partitioned by `year=YYYY/month=MM/day=DD/` with quarantine routing for bad records',
      'Understand Amazon Athena scan-cost mechanics (10 MB minimum query scan, columnar Parquet pruning, partition projection) and FinOps budget alarms',
      'Prove clean teardown (`terraform destroy`) with zero orphaned cloud resources',
    ],
    requirements: [
      'Run **LocalStack** (`localstack/localstack:2026.11` with a free Hobby `LOCALSTACK_AUTH_TOKEN`; check the Glue service page of docs.localstack.cloud for what your plan emulates, `SERVICES=s3,iam,glue,sts,sqs,cloudwatch`, `mem_limit: 1024m`) via `docker-compose.yml` so the entire workflow executes at **$0** locally before touching real AWS',
      'Organize Terraform cleanly into reusable modules: `infra/modules/s3_lake`, `infra/modules/iam`, `infra/modules/glue_catalog`, and `infra/modules/budget` (used when `target_env = "aws"`)',
      'Enforce S3 security baselines on every bucket: `aws_s3_bucket_public_access_block` (all 4 flags `true`), SSE-S3 / KMS encryption, versioning on raw/curated buckets, and lifecycle expiration on temp/Athena results (7 days) plus Glacier Instant Retrieval transition on raw archives (90 days)',
      'Write least-privilege IAM policies scoped strictly to specific bucket ARNs (`arn:aws:s3:::<bucket>/*`) and explicit S3 actions (`s3:GetObject`, `s3:PutObject`, `s3:ListBucket`) — zero `s3:*` or `Resource: "*"` wildcards',
      'Build an idempotent Python ETL script (`src/etl/settlements_job.py`) using `boto3` + `pyarrow` that reads JSON from `s3://<raw-bucket>/settlements/`, validates schema & positive amounts, deduplicates by `txn_id`, writes invalid records to `s3://<raw-bucket>/quarantine/`, and writes Snappy Parquet to `s3://<curated-bucket>/settlements/year=YYYY/month=MM/day=DD/`',
      'Query the curated Parquet files from LocalStack S3 using DuckDB `httpfs` (local Athena parity) and provide exact Athena DDL with Partition Projection (`sql/athena_ddl.sql`) for real AWS mode',
      'Include an explicit **AWS Cost Guardrail & Teardown Protocol** (`infra/modules/budget/main.tf` with $5 budget alert at 50%/80%/100%, plus `make tf-destroy` verification)',
    ],
    architecture: `flowchart TD
    TF["Modular Terraform IaC\nmodules/s3_lake + modules/iam\nmodules/glue_catalog + modules/budget"] -->|tflocal apply $0| LS["LocalStack / AWS Environment"]
    subgraph LS["LocalStack ($0 Local) or Optional AWS Free Tier"]
        Raw["S3 Raw Bucket\nSSE + Public Access Block\nsettlements/dt=YYYY-MM-DD/*.json"] --> ETL["Python / Glue ETL Job\nLeast-Privilege IAM Role\nValidate + Dedup + Partition"]
        ETL -->|Bad Rows| Quar["S3 Quarantine Prefix\nquarantine/errors.jsonl"]
        ETL -->|Snappy Parquet| Cur["S3 Curated Bucket\nyear=YYYY/month=MM/day=DD/"]
        Cur --> Glue["AWS Glue Data Catalog\nPartition Projection DDL"]
        Glue --> Query["Amazon Athena (AWS)\nor DuckDB httpfs (LocalStack)"]
        Budget["AWS Budgets Alert\n$5 Monthly Cap (AWS Mode)"] -.->|Guards Spend| Query
    end`,
    technologies: [
      'Terraform >= 1.8',
      'LocalStack (Zero-Cost Local AWS)',
      'Amazon S3 & IAM',
      'AWS Glue Data Catalog & Amazon Athena',
      'AWS Budgets',
      'Python 3.12+ (boto3, PyArrow, DuckDB)',
      'Docker Compose',
      'pytest',
    ],
    starterFiles: {
      'README.md': `# Meridian FinTech — AWS Serverless Data Pipeline (LocalStack-First + Terraform)

Modular Terraform-provisioned S3 → ETL → Glue Catalog → Athena lakehouse pipeline. **Build and test 100% locally at $0 with LocalStack first**, then optionally deploy to AWS Free Tier with mandatory $5 Budgets guardrails and one-command teardown.

## Zero-Cost Local Setup (LocalStack — Start Here!)

### macOS (Apple Silicon / Intel)
\`\`\`bash
brew install terraform awscli
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"

# Start LocalStack (capped at 1024m RAM; needs the free Hobby token from app.localstack.cloud)
export LOCALSTACK_AUTH_TOKEN=...   # your token, never commit it
docker compose up -d
make tf-local-apply
make run-etl
make query-local
\`\`\`

### Linux (8 GB Ryzen 3 3250U)
\`\`\`bash
# Install Terraform & AWS CLI v2 per official HashiCorp/AWS docs
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"

docker compose up -d
make tf-local-apply
make run-etl
make query-local
# Reclaim ~1 GB RAM immediately when done:
make down
\`\`\`

## Optional Real AWS Free Tier Path (Mandatory Cost Controls)
> **Never skip Step 1:**
> 1. Enable **IAM User Billing Access** and deploy \`infra/modules/budget\` (\`$5/month\` cap with email alerts at 50%, 80%, 100%) **first**.
> 2. Use an IAM role / SSO session with short-lived credentials — NEVER commit access keys or use the root account.
> 3. Run \`terraform plan -var="target_env=aws" -var="alert_email=you@example.com"\` and verify zero NAT Gateways, zero always-on EC2/RDS/Redshift nodes, and zero Glue Crawlers on schedules.
> 4. Run \`terraform destroy -var="target_env=aws"\` as soon as you finish your Athena verification queries and confirm the S3 buckets and Glue database are gone!

## Learner TODOs
- [ ] Run \`terraform fmt -check -recursive infra/\` and \`terraform validate\` and confirm zero errors
- [ ] Explain why Athena's **10 MB minimum query scan** makes 500 tiny 20 KB JSON files dramatically more expensive than 1 consolidated 20 MB Parquet file
- [ ] Document your least-privilege IAM policy JSON and prove \`tests/test_iam_and_etl.py\` rejects wildcard permissions
`,
      'docker-compose.yml': `services:
  localstack:
    image: localstack/localstack:2026.11   # since March 2026 LocalStack needs a free Hobby auth token
    container_name: meridian-localstack
    mem_limit: 1024m
    ports:
      - "4566:4566"
    environment:
      LOCALSTACK_AUTH_TOKEN: \${LOCALSTACK_AUTH_TOKEN:?export your free Hobby token from app.localstack.cloud}
      SERVICES: s3,iam,glue,sts,sqs,cloudwatch
      DEBUG: 0
      AWS_DEFAULT_REGION: us-east-1
      PERSISTENCE: 0
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:4566/_localstack/health"]
      interval: 10s
      timeout: 5s
      retries: 10
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "aws-e2e-pipeline"
version = "0.1.0"
description = "LocalStack-first AWS serverless data pipeline with Terraform IaC and least-privilege IAM"
requires-python = ">=3.12"
dependencies = [
  "boto3>=1.35",
  "pyarrow>=17.0",
  "duckdb>=1.1",
]

[project.optional-dependencies]
dev = [
  "pytest>=8.0",
  "ruff>=0.6",
]

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
`,
      Makefile: `AWS_ENDPOINT_URL ?= http://localhost:4566
AWS_REGION ?= us-east-1

.PHONY: up down tf-fmt tf-local-apply tf-local-destroy run-etl query-local test lint

up:
	docker compose up -d

down:
	docker compose down -v

tf-fmt:
	terraform fmt -check -recursive infra/

tf-local-apply:
	cd infra && terraform init && terraform apply -auto-approve -var="use_localstack=true"

tf-local-destroy:
	cd infra && terraform destroy -auto-approve -var="use_localstack=true"

run-etl:
	AWS_ENDPOINT_URL="$(AWS_ENDPOINT_URL)" AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION="$(AWS_REGION)" .venv/bin/python -m etl.settlements_job

query-local:
	AWS_ENDPOINT_URL="$(AWS_ENDPOINT_URL)" .venv/bin/python -m etl.query_duckdb

test:
	.venv/bin/pytest -v

lint:
	.venv/bin/ruff check src tests
`,
      'infra/variables.tf': `variable "project_prefix" {
  type        = string
  default     = "meridian-lake"
  description = "Globally unique prefix for S3 buckets and Glue resources"
}

variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "use_localstack" {
  type        = bool
  default     = true
  description = "Target LocalStack on http://localhost:4566 ($0) when true; real AWS when false"
}

variable "alert_email" {
  type        = string
  default     = ""
  description = "Required email for $5 AWS Budgets alert when use_localstack = false"
}
`,
      'infra/main.tf': `terraform {
  required_version = ">= 1.8.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.70"
    }
  }
}

provider "aws" {
  region                      = var.aws_region
  access_key                  = var.use_localstack ? "test" : null
  secret_key                  = var.use_localstack ? "test" : null
  skip_credentials_validation = var.use_localstack
  skip_metadata_api_check     = var.use_localstack
  skip_requesting_account_id  = var.use_localstack
  s3_use_path_style           = var.use_localstack

  dynamic "endpoints" {
    for_each = var.use_localstack ? [1] : []
    content {
      s3         = "http://localhost:4566"
      iam        = "http://localhost:4566"
      glue       = "http://localhost:4566"
      sts        = "http://localhost:4566"
      sqs        = "http://localhost:4566"
      cloudwatch = "http://localhost:4566"
    }
  }
}

module "s3_lake" {
  source         = "./modules/s3_lake"
  project_prefix = var.project_prefix
}

module "iam" {
  source             = "./modules/iam"
  project_prefix     = var.project_prefix
  raw_bucket_arn     = module.s3_lake.raw_bucket_arn
  curated_bucket_arn = module.s3_lake.curated_bucket_arn
}

# TODO: Add module "glue_catalog" (aws_glue_catalog_database + aws_glue_catalog_table)
# TODO: Add module "budget" (count = var.use_localstack ? 0 : 1) enforcing $5/month cap
`,
      'infra/modules/s3_lake/main.tf': `variable "project_prefix" { type = string }

resource "aws_s3_bucket" "raw" {
  bucket        = "\${var.project_prefix}-raw"
  force_destroy = true
}

resource "aws_s3_bucket" "curated" {
  bucket        = "\${var.project_prefix}-curated"
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "raw" {
  bucket                  = aws_s3_bucket.raw.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_public_access_block" "curated" {
  bucket                  = aws_s3_bucket.curated.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# TODO: Add aws_s3_bucket_versioning, aws_s3_bucket_server_side_encryption_configuration,
# and aws_s3_bucket_lifecycle_configuration (expire temp/athena results after 7 days)

output "raw_bucket_name" { value = aws_s3_bucket.raw.bucket }
output "raw_bucket_arn" { value = aws_s3_bucket.raw.arn }
output "curated_bucket_name" { value = aws_s3_bucket.curated.bucket }
output "curated_bucket_arn" { value = aws_s3_bucket.curated.arn }
`,
      'infra/modules/iam/main.tf': `variable "project_prefix" { type = string }
variable "raw_bucket_arn" { type = string }
variable "curated_bucket_arn" { type = string }

# TODO: Define least-privilege aws_iam_role and aws_iam_policy for the ETL job:
# - Read-only s3:GetObject / s3:ListBucket on var.raw_bucket_arn
# - Read/write s3:GetObject / s3:PutObject / s3:DeleteObject / s3:ListBucket on var.curated_bucket_arn
# - ZERO wildcard "s3:*" or Resource = "*"
`,
      'src/etl/__init__.py': `"""Meridian FinTech S3 -> Parquet -> Catalog ETL package."""
`,
      'src/etl/settlements_job.py': `"""Idempotent S3 raw JSON -> Hive-partitioned Snappy Parquet ETL job (LocalStack & AWS)."""
from __future__ import annotations

import os
import boto3


def get_s3_client():
    """Build a boto3 S3 client honoring AWS_ENDPOINT_URL for LocalStack parity."""
    return boto3.client(
        "s3",
        endpoint_url=os.environ.get("AWS_ENDPOINT_URL"),
        region_name=os.environ.get("AWS_DEFAULT_REGION", "us-east-1"),
    )


def run_etl(raw_bucket: str, curated_bucket: str) -> dict:
    """Read raw JSON settlements, validate, deduplicate by txn_id, quarantine bad rows, write partitioned Parquet."""
    # TODO:
    # 1. Seed or read JSONL batches under s3://{raw_bucket}/settlements/
    # 2. Validate required fields (txn_id, merchant_id, settled_at, amount_usd > 0, currency)
    # 3. Deduplicate valid records by txn_id and route invalid records to quarantine/
    # 4. Write Snappy Parquet per UTC date partition: settlements/year=YYYY/month=MM/day=DD/part-0000.parquet
    raise NotImplementedError("Implement run_etl")


if __name__ == "__main__":
    raw_b = os.environ.get("RAW_BUCKET", "meridian-lake-raw")
    cur_b = os.environ.get("CURATED_BUCKET", "meridian-lake-curated")
    print(run_etl(raw_b, cur_b))
`,
      'sql/athena_ddl.sql': `-- Amazon Athena External Table with Partition Projection (zero MSCK REPAIR TABLE overhead!)
CREATE EXTERNAL TABLE IF NOT EXISTS meridian_curated.settlements (
  txn_id       STRING,
  merchant_id  STRING,
  settled_at   TIMESTAMP,
  amount_usd   DECIMAL(12,2),
  currency     STRING
)
PARTITIONED BY (
  year  STRING,
  month STRING,
  day   STRING
)
STORED AS PARQUET
LOCATION 's3://meridian-lake-curated/settlements/'
TBLPROPERTIES (
  'parquet.compression' = 'SNAPPY',
  'projection.enabled' = 'true',
  'projection.year.type' = 'integer',
  'projection.year.range' = '2024,2030',
  'projection.month.type' = 'integer',
  'projection.month.range' = '1,12',
  'projection.month.digits' = '2',
  'projection.day.type' = 'integer',
  'projection.day.range' = '1,31',
  'projection.day.digits' = '2',
  'storage.location.template' = 's3://meridian-lake-curated/settlements/year=\${year}/month=\${month}/day=\${day}/'
);
`,
      'tests/test_iam_and_etl.py': `"""Starter tests for IAM policy hygiene and S3 ETL partitioning."""
import json
from pathlib import Path


def test_terraform_files_exist() -> None:
    assert Path("infra/main.tf").exists()
    assert Path("infra/modules/s3_lake/main.tf").exists()
    # TODO: add unit tests auditing rendered IAM JSON for zero wildcards and testing ETL dedup/quarantine
`,
    },
    tasks: [
      {
        title: 'Launch LocalStack and inspect Terraform modules',
        md: `Run \`make up\` and confirm LocalStack health at \`http://localhost:4566/_localstack/health\`. Inspect \`infra/main.tf\` and confirm \`use_localstack = true\` routes S3, IAM, Glue, and STS strictly to \`localhost:4566\` with zero real AWS credentials required.`,
      },
      {
        title: 'Harden the S3 Lake Terraform module (encryption, versioning, lifecycle)',
        md: `Extend \`infra/modules/s3_lake/main.tf\` with:
- \`aws_s3_bucket_versioning\` (\`Enabled\`) on raw and curated buckets
- \`aws_s3_bucket_server_side_encryption_configuration\` (\`AES256\` or KMS)
- \`aws_s3_bucket_lifecycle_configuration\` expiring temporary/Athena query results after 7 days and transitioning raw objects older than 90 days to \`GLACIER_IR\`.`,
      },
      {
        title: 'Author least-privilege IAM roles and Glue Catalog Terraform modules',
        md: `Complete \`infra/modules/iam/main.tf\` granting the ETL role **only** \`s3:ListBucket\` + \`s3:GetObject\` on \`raw_bucket_arn\` and \`s3:PutObject\` / \`s3:GetObject\` / \`s3:DeleteObject\` on \`curated_bucket_arn\` (plus \`quarantine/*\` put access on raw). Never use \`"s3:*"\` or \`"Resource": "*"\`.

Add \`infra/modules/glue_catalog/main.tf\` provisioning \`aws_glue_catalog_database\` and \`aws_glue_catalog_table\` for \`settlements\`.`,
      },
      {
        title: 'Add the AWS Budgets $5 guardrail module for optional real-AWS runs',
        md: `Create \`infra/modules/budget/main.tf\` using \`aws_budgets_budget\` (\`limit_amount = "5"\`, \`time_unit = "MONTHLY"\`, email notifications at 50%, 80%, and 100% actual/forecasted spend), conditionally enabled when \`var.use_localstack == false\`.`,
      },
      {
        title: 'Provision LocalStack infrastructure with Terraform',
        md: `Run \`make tf-fmt && make tf-local-apply\`. Verify buckets and Glue database exist inside LocalStack via:

\`\`\`bash
aws --endpoint-url=http://localhost:4566 s3 ls
aws --endpoint-url=http://localhost:4566 glue get-databases
\`\`\``,
      },
      {
        title: 'Implement the idempotent S3 raw → Hive-partitioned Parquet ETL job',
        md: `Complete \`src/etl/settlements_job.py\` to seed/read raw JSON settlement records (including duplicates and invalid negative amounts), deduplicate by \`txn_id\`, quarantine bad rows to \`s3://<raw>/quarantine/\`, and write Snappy Parquet to \`s3://<curated>/settlements/year=YYYY/month=MM/day=DD/part-0000.parquet\`. Running \`make run-etl\` twice must produce identical Parquet partitions with zero duplicates.`,
      },
      {
        title: 'Query curated S3 Parquet via DuckDB httpfs (Athena local parity)',
        md: `Add \`src/etl/query_duckdb.py\` configuring DuckDB's \`httpfs\` secret against \`http://localhost:4566\` (\`url_style='path'\`, \`use_ssl=false\`) and querying \`read_parquet('s3://meridian-lake-curated/settlements/*/*/*/*.parquet', hive_partitioning=true)\` to verify partition pruning and exact settlement totals.`,
      },
      {
        title: 'Verify clean teardown and (optionally) dry-run AWS deployment',
        md: `Run \`make tf-local-destroy\` and confirm zero buckets remain in LocalStack. If testing on a real AWS account, verify your **$5 AWS Budgets alert** is active first, run \`terraform apply -var="use_localstack=false"\`, execute one Athena Partition Projection query, and immediately run \`terraform destroy\` afterward.`,
      },
      {
        title: 'Pass the in-browser IAM auditor, S3 partitioner & Athena FinOps autograde',
        md: `Complete the browser Python autograde below to verify your automated IAM least-privilege policy auditing, S3 Hive partition write planning, and Amazon Athena 10 MB minimum-scan cost estimator.`,
      },
    ],
    testing: [
      '`terraform fmt -check -recursive infra/` and `terraform validate` pass with zero warnings',
      'Unit test asserting IAM policy auditor flags `"s3:*"`, `"*"`, `s3:DeleteBucket`, and cross-bucket ARN leaks while approving least-privilege policies',
      'Idempotency test executing `run_etl` twice against LocalStack S3 and confirming identical row counts and zero duplicate `txn_id`s',
      'Quarantine test verifying negative amounts and missing fields route to `quarantine/` without crashing valid partitions',
      'Teardown test proving `terraform destroy` leaves zero buckets or IAM roles behind',
      'In-browser Python autograde passes 100% of checks',
    ],
    expectedOutputs: [
      'Modular Terraform codebase (`s3_lake`, `iam`, `glue_catalog`, `budget`) passing `fmt` and `validate`',
      'LocalStack S3 curated Hive-partitioned Snappy Parquet lake + quarantine audit file',
      'DuckDB `httpfs` analytical query output matching Athena Partition Projection DDL',
      'Passing `pytest -v` and `ruff check` runs',
      'Documented least-privilege IAM review and AWS cost-control / teardown checklist in `README.md`',
    ],
    rubric: [
      { criterion: 'LocalStack Docker Compose + Terraform apply/destroy lifecycle works cleanly at $0', points: 15 },
      { criterion: 'Terraform is cleanly modularized (s3_lake, iam, glue_catalog, budget) and passes fmt + validate', points: 20 },
      { criterion: 'S3 security baselines (public access block, encryption, versioning, lifecycle) and least-privilege IAM have zero wildcards', points: 20 },
      { criterion: 'Idempotent S3 ETL validates, deduplicates, quarantines bad records, and writes Hive-partitioned Snappy Parquet', points: 20 },
      { criterion: 'DuckDB S3 query parity + Athena Partition Projection DDL and $5 AWS Budgets teardown guide are verified', points: 10 },
      { criterion: 'Automated pytest suite and in-browser Python autograde pass 100%', points: 15 },
    ],
    stretch: [
      'Wire LocalStack S3 Event Notifications (`s3:ObjectCreated:*`) to an SQS queue so the ETL worker consumes new files event-driven instead of polling full prefixes',
      'Add a Terraform remote-state backend configuration template (S3 + native S3 state locking) and document environment separation (`dev` vs `prod` workspaces)',
      'Run `tflint` and `checkov` (or `trivy config infra/`) inside a GitHub Actions workflow to fail PRs on any misconfigured S3 bucket or IAM wildcard',
      'Benchmark Athena Partition Projection vs. Glue Crawler costs and startup latency for 1,000 daily partitions',
    ],
    hardware: 'LocalStack is scoped to `SERVICES=s3,iam,glue,sts,sqs,cloudwatch` with `mem_limit: 1024m` and `PERSISTENCE=0`, keeping RAM usage ~700–950 MB — comfortable on the 8 GB Ryzen 3 3250U Linux laptop as long as Kafka/Spark containers are stopped. Runs effortlessly on the 16 GB MacBook Air M5.',
    autograde: {
      kind: 'python',
      id: 'prj-aws-e2e-pipeline-check',
      title: 'AWS IAM Least-Privilege Auditor, S3 Partition Planner & Athena FinOps Estimator',
      difficulty: 'advanced',
      tags: ['aws', 'iam', 's3', 'athena', 'finops', 'security', 'terraform'],
      xp: 250,
      prompt: `Implement three pure-Python functions backing your AWS serverless pipeline's security, storage, and FinOps guardrails:

1. \`audit_iam_policy(policy_doc: dict, allowed_bucket_prefix: str) -> dict\`
   - Inspect every statement in \`policy_doc.get("Statement", [])\` where \`Effect == "Allow"\` (normalize \`Action\` and \`Resource\` so either a single string or a list of strings works).
   - Flag a violation string in \`violations\` for each issue found:
     - Wildcard action: \`"*"\` or any action ending with \`":*"\` (e.g., \`"s3:*"\`, \`"iam:*"\`) -> append \`"wildcard_action:<action>"\`
     - Dangerous action: \`"s3:DeleteBucket"\` or \`"iam:PassRole"\` -> append \`"dangerous_action:<action>"\`
     - Wildcard resource: \`"*"\` or \`"arn:aws:s3:::*"\` -> append \`"wildcard_resource:<resource>"\`
     - Out-of-scope bucket resource: any \`arn:aws:s3:::<bucket>...\` where the bucket name does **not** start with \`allowed_bucket_prefix\` -> append \`"unauthorized_bucket:<resource>"\`
   - Deduplicate violations while preserving deterministic sorted order and return \`{"compliant": len(violations) == 0, "violations": sorted(set(violations))}\`.

2. \`plan_s3_curated_writes(records: list[dict], bucket: str, prefix: str = "settlements") -> dict\`
   - Process incoming settlement dicts \`{"txn_id", "merchant_id", "settled_at", "amount_usd"}\`:
     - Invalid if \`txn_id\` or \`merchant_id\` is missing/blank, \`settled_at\` is not a valid ISO-8601 UTC timestamp, or \`amount_usd\` is not a positive number (\`> 0\`, excluding \`bool\`). Append invalid records to \`quarantined\`.
     - Deduplicate valid records by \`txn_id\` keeping the **first** valid occurrence (count skipped duplicates in \`duplicates_skipped\`).
     - Extract UTC date \`YYYY\`, \`MM\`, \`DD\` from \`settled_at\` and group valid records under S3 key:
       \`f"s3://{bucket}/{prefix}/year={yyyy}/month={mm}/day={dd}/part-0000.parquet"\`.
   - Return \`{"partitions": {s3_uri: {"record_count": int, "total_amount_usd": float_rounded_2}}, "quarantined_count": int, "duplicates_skipped": int}\`.

3. \`estimate_athena_scan_cost(bytes_scanned: int, price_per_tb_usd: float = 5.0) -> float\`
   - Enforce Amazon Athena's billing rule: \`0\` bytes returns \`0.0\`; any \`bytes_scanned > 0\` is rounded up to at least **10 MiB** (\`10 * 1024 * 1024\` bytes), divided by \`1024 ** 4\` (1 TiB), multiplied by \`price_per_tb_usd\`, and rounded to 6 decimal places.`,
      starter: `from datetime import datetime, timezone


def audit_iam_policy(policy_doc: dict, allowed_bucket_prefix: str) -> dict:
    # TODO: inspect Allow statements for wildcard actions, dangerous actions,
    # wildcard resources, and unauthorized S3 bucket prefixes
    return {"compliant": False, "violations": []}


def plan_s3_curated_writes(
    records: list[dict],
    bucket: str,
    prefix: str = "settlements",
) -> dict:
    # TODO: validate, deduplicate by txn_id, group by UTC Hive partition S3 URI
    return {"partitions": {}, "quarantined_count": 0, "duplicates_skipped": 0}


def estimate_athena_scan_cost(bytes_scanned: int, price_per_tb_usd: float = 5.0) -> float:
    # TODO: enforce 10 MiB minimum scan for >0 bytes and return USD rounded to 6 decimals
    return 0.0
`,
      hints: [
        'Normalize `Action` and `Resource` with `items = [v] if isinstance(v, str) else list(v or [])`. Extract bucket name from `arn:aws:s3:::<bucket>[/...]` via `res.removeprefix("arn:aws:s3:::").split("/")[0]`.',
        'In `plan_s3_curated_writes`, check `isinstance(amt, bool) or not isinstance(amt, (int, float)) or amt <= 0` because in Python `isinstance(True, int)` is `True`!',
        'In `estimate_athena_scan_cost`, if `bytes_scanned <= 0` return `0.0`; else `billable = max(bytes_scanned, 10 * 1024 * 1024)` and `return round((billable / (1024 ** 4)) * price_per_tb_usd, 6)`.',
      ],
      solution: `from datetime import datetime, timezone

DANGEROUS_ACTIONS = {"s3:DeleteBucket", "iam:PassRole"}


def _as_list(val) -> list[str]:
    if val is None:
        return []
    if isinstance(val, str):
        return [val]
    return [str(v) for v in val]


def audit_iam_policy(policy_doc: dict, allowed_bucket_prefix: str) -> dict:
    violations: set[str] = set()
    for stmt in policy_doc.get("Statement", []):
        if stmt.get("Effect") != "Allow":
            continue
        for action in _as_list(stmt.get("Action")):
            if action == "*" or action.endswith(":*"):
                violations.add(f"wildcard_action:{action}")
            if action in DANGEROUS_ACTIONS:
                violations.add(f"dangerous_action:{action}")
        for res in _as_list(stmt.get("Resource")):
            if res == "*" or res == "arn:aws:s3:::*":
                violations.add(f"wildcard_resource:{res}")
            elif res.startswith("arn:aws:s3:::"):
                bucket_name = res[len("arn:aws:s3:::"):].split("/", 1)[0]
                if not bucket_name.startswith(allowed_bucket_prefix):
                    violations.add(f"unauthorized_bucket:{res}")
    ordered = sorted(violations)
    return {"compliant": len(ordered) == 0, "violations": ordered}


def plan_s3_curated_writes(
    records: list[dict],
    bucket: str,
    prefix: str = "settlements",
) -> dict:
    seen_txns: set[str] = set()
    quarantined_count = 0
    duplicates_skipped = 0
    partitions: dict[str, dict] = {}
    clean_prefix = prefix.strip("/")

    for rec in records:
        txn_id = rec.get("txn_id")
        merchant_id = rec.get("merchant_id")
        settled_raw = rec.get("settled_at")
        amount = rec.get("amount_usd")

        if (
            not isinstance(txn_id, str)
            or not txn_id.strip()
            or not isinstance(merchant_id, str)
            or not merchant_id.strip()
            or not isinstance(settled_raw, str)
            or isinstance(amount, bool)
            or not isinstance(amount, (int, float))
            or float(amount) <= 0.0
        ):
            quarantined_count += 1
            continue

        try:
            dt = datetime.fromisoformat(settled_raw.replace("Z", "+00:00")).astimezone(timezone.utc)
        except ValueError:
            quarantined_count += 1
            continue

        tid = txn_id.strip()
        if tid in seen_txns:
            duplicates_skipped += 1
            continue
        seen_txns.add(tid)

        uri = (
            f"s3://{bucket}/{clean_prefix}/"
            f"year={dt.year:04d}/month={dt.month:02d}/day={dt.day:02d}/part-0000.parquet"
        )
        if uri not in partitions:
            partitions[uri] = {"record_count": 0, "total_amount_usd": 0.0}
        partitions[uri]["record_count"] += 1
        partitions[uri]["total_amount_usd"] = round(partitions[uri]["total_amount_usd"] + float(amount), 2)

    return {
        "partitions": partitions,
        "quarantined_count": quarantined_count,
        "duplicates_skipped": duplicates_skipped,
    }


def estimate_athena_scan_cost(bytes_scanned: int, price_per_tb_usd: float = 5.0) -> float:
    if bytes_scanned <= 0:
        return 0.0
    min_billable = 10 * 1024 * 1024
    billable = max(bytes_scanned, min_billable)
    return round((billable / (1024 ** 4)) * price_per_tb_usd, 6)
`,
      solutionExplanation: `Enforcing least-privilege IAM programmatically catches wildcard actions (\`s3:*\`), destructive permissions (\`s3:DeleteBucket\`), and cross-bucket ARN leaks *before* \`terraform apply\`. Partitioning curated Parquet deterministically in UTC (\`year=YYYY/month=MM/day=DD/\`) aligns directly with Athena Partition Projection, and enforcing the 10 MiB minimum scan floor exposes why hundreds of small files multiply Athena costs.`,
      tests: [
        {
          name: 'audit_iam_policy approves a strictly scoped least-privilege S3 policy',
          weight: 2,
          code: `good_policy = {
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Action": ["s3:GetObject", "s3:ListBucket"],
            "Resource": ["arn:aws:s3:::meridian-lake-raw", "arn:aws:s3:::meridian-lake-raw/*"],
        },
        {
            "Effect": "Allow",
            "Action": ["s3:PutObject", "s3:GetObject"],
            "Resource": "arn:aws:s3:::meridian-lake-curated/*",
        },
    ],
}
res = audit_iam_policy(good_policy, "meridian-lake-")
assert res == {"compliant": True, "violations": []}, f"Expected compliant policy, got {res}"`,
        },
        {
          name: 'audit_iam_policy catches wildcards, dangerous actions, and unauthorized buckets',
          weight: 3,
          code: `bad_policy = {
    "Version": "2012-10-17",
    "Statement": [
        {"Effect": "Allow", "Action": ["s3:*", "s3:DeleteBucket"], "Resource": "*"},
        {"Effect": "Allow", "Action": "s3:GetObject", "Resource": "arn:aws:s3:::finance-payroll-prod/secrets.csv"},
    ],
}
res = audit_iam_policy(bad_policy, "meridian-lake-")
assert res["compliant"] is False
expected = sorted([
    "wildcard_action:s3:*",
    "dangerous_action:s3:DeleteBucket",
    "wildcard_resource:*",
    "unauthorized_bucket:arn:aws:s3:::finance-payroll-prod/secrets.csv",
])
assert res["violations"] == expected, f"Got {res['violations']}, expected {expected}"`,
        },
        {
          name: 'plan_s3_curated_writes validates, deduplicates, quarantines, and builds UTC Hive partition URIs',
          weight: 3,
          code: `recs = [
    {"txn_id": "t1", "merchant_id": "m1", "settled_at": "2026-11-10T23:30:00-02:00", "amount_usd": 100.25},
    {"txn_id": "t1", "merchant_id": "m1", "settled_at": "2026-11-10T23:30:00-02:00", "amount_usd": 100.25},
    {"txn_id": "t2", "merchant_id": "m2", "settled_at": "2026-11-11T05:00:00Z", "amount_usd": 49.75},
    {"txn_id": "t3", "merchant_id": "m2", "settled_at": "2026-11-11T06:00:00Z", "amount_usd": -10.0},
    {"txn_id": "", "merchant_id": "m3", "settled_at": "2026-11-11T06:00:00Z", "amount_usd": 20.0},
]
plan = plan_s3_curated_writes(recs, "meridian-lake-curated", "settlements")
assert plan["quarantined_count"] == 2
assert plan["duplicates_skipped"] == 1
key = "s3://meridian-lake-curated/settlements/year=2026/month=11/day=11/part-0000.parquet"
assert plan["partitions"] == {key: {"record_count": 2, "total_amount_usd": 150.0}}, f"Got {plan}"`,
        },
        {
          name: 'estimate_athena_scan_cost applies 10 MiB minimum scan rule and TiB pricing',
          weight: 2,
          code: `assert estimate_athena_scan_cost(0) == 0.0
assert estimate_athena_scan_cost(1024) == round((10 * 1024 * 1024 / (1024 ** 4)) * 5.0, 6)
assert estimate_athena_scan_cost(1024 ** 4) == 5.0
assert estimate_athena_scan_cost(512 * (1024 ** 3), price_per_tb_usd=5.0) == 2.5`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 5. gcp-analytics-pipeline (Phase 6)                                    */
  /* ====================================================================== */
  {
    id: 'gcp-analytics-pipeline',
    title: 'Google Cloud Event Analytics Pipeline (Pub/Sub → Beam/Dataflow → GCS → BigQuery)',
    level: 'advanced',
    phase: 6,
    tier: 'cloud',
    datasets: ['analytics'],
    problem: `**PulseCart Commerce** captures web and mobile behavioral clickstream events (\`page_view\`, \`add_to_cart\`, \`checkout\`, \`purchase\`) across acquisition channels (\`organic\`, \`paid_search\`, \`social\`, \`referral\`). Product managers need reliable daily conversion-funnel metrics in **BigQuery**, but raw client telemetry is messy:

- Mobile SDK retries double-fire identical events (\`user_id\`, \`event_name\`, \`session_id\`, \`event_ts\`), inflating funnel counts
- Device clock skew stamps some events *before* the user's \`signup_ts\`, poisoning cohort attribution
- Malformed JSON events from legacy app versions break rigid ingestion jobs when not routed to a dead-letter side output
- Loading unpartitioned raw JSON directly into BigQuery causes slow, expensive funnel scans

Your job is to design a **Google Cloud Analytics Pipeline** (\`Pub/Sub → Apache Beam / Dataflow → Cloud Storage Archive + BigQuery Partitioned/Clustered Tables → Gold Funnel Mart\`) that runs **100% free first** using **Apache Beam \`DirectRunner\` locally + BigQuery Sandbox (zero credit card)**, and ships production-ready parameterized \`gcloud\` provisioning + teardown scripts for optional GCP Free Tier / $300 Trial Dataflow execution guarded by a **$5 Cloud Billing Budget alert**.`,
    objectives: [
      'Model Google Cloud’s streaming/batch analytics stack: Pub/Sub ingestion + DLQ topic, Apache Beam (portable across DirectRunner & DataflowRunner), GCS cold archive, and BigQuery serving',
      'Implement Apache Beam `DoFn` validation with `TaggedOutput` dead-letter routing so bad clickstream payloads archive cleanly to GCS without failing the pipeline',
      'Design BigQuery event tables partitioned by `DATE(event_ts)` and clustered by `(event_name, country, user_id)` with `require_partition_filter = true`',
      'Clean real behavioral data-quality traps in SQL: double-fired duplicate events, pre-signup clock-skew anomalies, and NULL session IDs on server-side purchase events',
      'Build an executive multi-stage conversion funnel (`page_view → add_to_cart → checkout → purchase`) by acquisition channel',
      'Practice zero-surprise GCP FinOps: BigQuery Sandbox first, Cloud Billing Budget $5 alert before trial Dataflow jobs, and complete teardown scripts',
    ],
    requirements: [
      'Execute the **Zero-Cost Path First**: run the Apache Beam pipeline locally on `DirectRunner` (~250 MB RAM, zero Docker, zero GCP billing) producing clean Parquet/NDJSON + dead-letter files, then load clean output into **BigQuery Sandbox** (zero credit card)',
      'Implement an Apache Beam `DoFn` (`src/beam_pipeline/events_pipeline.py`) that parses JSON events, validates allowed `event_name` enums and timestamps, strips PII fields before analytics landing, and emits invalid records via `beam.pvalue.TaggedOutput("dlq", ...)`',
      'Archive 100% of raw events (or DLQ payloads) with a GCS 30-day lifecycle deletion policy (`infra/gcs_lifecycle.json`) and document Pub/Sub dead-letter topic + max delivery attempts (`--max-delivery-attempts=5`)',
      'Deploy BigQuery DDL (`sql/bigquery/01_events_schema.sql`) creating `analytics_silver.events` partitioned by `DATE(event_ts)` and clustered by `(event_name, country, user_id)` with `require_partition_filter = true`',
      'Write BigQuery SQL (`sql/bigquery/02_funnel_retention.sql`) that deduplicates double-fired events, excludes pre-signup events (`event_ts < signup_ts`), preserves valid server-side purchase events where `session_id IS NULL`, and computes per-channel funnel counts + conversion percentages',
      'Provide parameterized `infra/gcp_setup.sh` and `infra/gcp_teardown.sh` scripts plus a documented **$5 Cloud Billing Budget alert** checklist for optional GCP Free Trial Dataflow runs',
    ],
    architecture: `flowchart LR
    Apps["Web & Mobile SDKs\nBehavioral Clickstream"] --> PS["Cloud Pub/Sub\nTopic: pulsecart-events\nDLQ after 5 retries"]
    PS --> Beam["Apache Beam Pipeline\nDirectRunner ($0 Local)\nor DataflowRunner (GCP)\nValidate + Strip PII + SideOutput"]
    Beam -->|Valid Events| BQRaw["BigQuery Partitioned Table\nanalytics_silver.events\nPARTITION BY DATE(event_ts)\nCLUSTER BY event_name, country, user_id"]
    Beam -->|TaggedOutput DLQ\n+ Raw Cold Archive| GCS["Cloud Storage (GCS)\n30-day Lifecycle Policy\ngcs://pulsecart-archive/"]
    BQRaw --> Gold["BigQuery Gold Funnel Mart\nDedup + Pre-Signup Filter\nChannel Conversion SQL"]`,
    technologies: [
      'Google Cloud BigQuery Sandbox',
      'Apache Beam (DirectRunner / DataflowRunner)',
      'Cloud Pub/Sub & Cloud Storage (GCS)',
      'gcloud & bq CLI',
      'Python 3.12+',
      'SQL Funnel & Retention Analytics',
      'pytest',
    ],
    starterFiles: {
      'README.md': `# PulseCart Commerce — Google Cloud Analytics Pipeline

Event-driven GCP analytics pipeline (\`Pub/Sub → Apache Beam / Dataflow → GCS + BigQuery\`) designed **zero-cost first** using local Apache Beam \`DirectRunner\` + **BigQuery Sandbox (no credit card required)**.

## Zero-Cost Path (Start Here — $0, Zero Credit Card)

### macOS (Apple Silicon / Intel) & Linux
\`\`\`bash
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"

# 1. Run Apache Beam pipeline locally on DirectRunner (~250 MB RAM)
make run-beam-local

# 2. Load cleaned NDJSON output into BigQuery Sandbox (free, no billing account!)
bq --location=US mk --dataset --if_not_exists YOUR_SANDBOX_PROJECT:analytics_silver
bq load --source_format=NEWLINE_DELIMITED_JSON \\
  YOUR_SANDBOX_PROJECT:analytics_silver.events \\
  data/out/valid_events-*.jsonl

# 3. Run BigQuery funnel SQL
bq query --use_legacy_sql=false < sql/bigquery/02_funnel_retention.sql
\`\`\`

## Optional GCP Free Trial / Dataflow Path (Strict Cost Controls)
> **Mandatory FinOps Checklist BEFORE enabling a billing account:**
> 1. In GCP Console → Billing → Budgets & Alerts, create a **$5/month budget** alerting at 50%, 80%, and 100%.
> 2. Never leave a streaming Dataflow job running overnight — batch-test with \`--max_num_workers=1 --worker_machine_type=e2-medium\` and cancel/drain immediately after verifying metrics.
> 3. Run \`bash infra/gcp_teardown.sh YOUR_PROJECT_ID\` immediately afterward to delete Pub/Sub topics/subscriptions, GCS buckets, and BigQuery datasets!

## Learner TODOs
- [ ] Explain why Apache Beam separates pipeline logic from execution runner (\`DirectRunner\` vs. \`DataflowRunner\`)
- [ ] Explain how Pub/Sub \`dead-letter-topic\` + Beam \`TaggedOutput\` work together to prevent poison-pill loops
- [ ] Document how your SQL handles server-side \`purchase\` events that arrive with \`session_id IS NULL\`
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "gcp-analytics-pipeline"
version = "0.1.0"
description = "Apache Beam (DirectRunner/Dataflow) to GCS and BigQuery funnel analytics pipeline"
requires-python = ">=3.12"
dependencies = [
  "apache-beam>=2.60",
]

[project.optional-dependencies]
dev = [
  "pytest>=8.0",
  "ruff>=0.6",
]

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
`,
      Makefile: `.PHONY: run-beam-local test lint

run-beam-local:
	.venv/bin/python -m beam_pipeline.events_pipeline --input data/sample_events.jsonl --output-dir data/out --runner DirectRunner

test:
	.venv/bin/pytest -v

lint:
	.venv/bin/ruff check src tests
`,
      'data/sample_events.jsonl': `{"event_id":"ev-01","user_id":101,"event_ts":"2026-11-01T10:00:00Z","event_name":"page_view","session_id":"s-1","country":"US","amount":null}
{"event_id":"ev-02","user_id":101,"event_ts":"2026-11-01T10:02:00Z","event_name":"add_to_cart","session_id":"s-1","country":"US","amount":49.99}
{"event_id":"ev-03","user_id":101,"event_ts":"2026-11-01T10:05:00Z","event_name":"purchase","session_id":null,"country":"US","amount":49.99}
{"event_id":"ev-bad","user_id":102,"event_ts":"not-a-timestamp","event_name":"unknown_evt","session_id":"s-2","country":"DE"}
`,
      'src/beam_pipeline/__init__.py': `"""PulseCart Apache Beam clickstream validation & routing pipeline."""
`,
      'src/beam_pipeline/events_pipeline.py': `"""Portable Apache Beam pipeline: DirectRunner locally, DataflowRunner on GCP."""
from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone

import apache_beam as beam
from apache_beam.options.pipeline_options import PipelineOptions

ALLOWED_EVENTS = {"page_view", "add_to_cart", "checkout", "purchase", "signup", "login"}


class ParseAndValidateEvent(beam.DoFn):
    """Validate raw JSON clickstream lines and route bad records to the 'dlq' side output."""

    DLQ_TAG = "dlq"

    def process(self, line: str):
        # TODO:
        # 1. Parse JSON safely; on decode error emit beam.pvalue.TaggedOutput(self.DLQ_TAG, ...)
        # 2. Validate event_id, user_id (int), event_name in ALLOWED_EVENTS, valid ISO-8601 event_ts
        # 3. Strip any unexpected PII keys (e.g., raw ip_address / email) before yielding clean JSON string
        raise NotImplementedError("Implement ParseAndValidateEvent.process")


def run(input_path: str, output_dir: str, runner: str = "DirectRunner") -> None:
    opts = PipelineOptions([f"--runner={runner}"])
    with beam.Pipeline(options=opts) as p:
        parsed = (
            p
            | "ReadRaw" >> beam.io.ReadFromText(input_path)
            | "Validate" >> beam.ParDo(ParseAndValidateEvent()).with_outputs(
                ParseAndValidateEvent.DLQ_TAG, main="valid"
            )
        )
        parsed.valid | "WriteValid" >> beam.io.WriteToText(
            f"{output_dir}/valid_events", file_name_suffix=".jsonl", shard_name_template="-SS-of-NN"
        )
        parsed.dlq | "WriteDLQ" >> beam.io.WriteToText(
            f"{output_dir}/dlq_events", file_name_suffix=".jsonl", shard_name_template="-SS-of-NN"
        )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--runner", default="DirectRunner")
    args = parser.parse_args()
    run(args.input, args.output_dir, args.runner)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`,
      'sql/bigquery/01_events_schema.sql': `-- BigQuery Silver events table: daily partitioned, clustered, partition-filter enforced
CREATE TABLE IF NOT EXISTS analytics_silver.events (
  event_id    STRING NOT NULL,
  user_id     INT64 NOT NULL,
  event_ts    TIMESTAMP NOT NULL,
  event_name  STRING NOT NULL,
  session_id  STRING,
  country     STRING NOT NULL
)
PARTITION BY DATE(event_ts)
CLUSTER BY event_name, country, user_id
OPTIONS (
  require_partition_filter = true,
  partition_expiration_days = 365
);
`,
      'sql/bigquery/02_funnel_retention.sql': `-- TODO: Deduplicate double-fired events, filter out events stamped before user signup_ts,
-- and compute per-acquisition_channel conversion funnel (page_view -> add_to_cart -> checkout -> purchase)
SELECT 'TODO' AS acquisition_channel;
`,
      'infra/gcs_lifecycle.json': `{
  "lifecycle": {
    "rule": [
      {
        "action": { "type": "Delete" },
        "condition": { "age": 30, "matchesPrefix": ["dlq/", "temp/"] }
      }
    ]
  }
}
`,
      'infra/gcp_setup.sh': `#!/usr/bin/env bash
set -euo pipefail
PROJECT_ID="\${1:?Usage: bash infra/gcp_setup.sh <GCP_PROJECT_ID>}"
REGION="us-central1"
BUCKET="gs://\${PROJECT_ID}-pulsecart-archive"

echo 'Ensure your $5 Cloud Billing Budget alert is active before running paid GCP services!'
gcloud config set project "\${PROJECT_ID}"
gcloud storage buckets create "\${BUCKET}" --location="\${REGION}" --uniform-bucket-level-access
gcloud storage buckets update "\${BUCKET}" --lifecycle-file=infra/gcs_lifecycle.json
gcloud pubsub topics create pulsecart-events-dlq
gcloud pubsub topics create pulsecart-events
gcloud pubsub subscriptions create pulsecart-events-sub \\
  --topic=pulsecart-events \\
  --dead-letter-topic=pulsecart-events-dlq \\
  --max-delivery-attempts=5
bq --location=US mk --dataset --if_not_exists "\${PROJECT_ID}:analytics_silver"
bq --location=US mk --dataset --if_not_exists "\${PROJECT_ID}:analytics_gold"
`,
      'infra/gcp_teardown.sh': `#!/usr/bin/env bash
set -euo pipefail
PROJECT_ID="\${1:?Usage: bash infra/gcp_teardown.sh <GCP_PROJECT_ID>}"
BUCKET="gs://\${PROJECT_ID}-pulsecart-archive"

gcloud pubsub subscriptions delete pulsecart-events-sub --project="\${PROJECT_ID}" --quiet || true
gcloud pubsub topics delete pulsecart-events --project="\${PROJECT_ID}" --quiet || true
gcloud pubsub topics delete pulsecart-events-dlq --project="\${PROJECT_ID}" --quiet || true
gcloud storage rm -r "\${BUCKET}" || true
bq rm -r -f -d "\${PROJECT_ID}:analytics_silver" || true
bq rm -r -f -d "\${PROJECT_ID}:analytics_gold" || true
echo "Teardown complete for \${PROJECT_ID}."
`,
      'tests/test_beam_dofns.py': `"""Starter unit tests for Apache Beam validation DoFn."""
import apache_beam as beam
from apache_beam.testing.test_pipeline import TestPipeline
from apache_beam.testing.util import assert_that, equal_to

from beam_pipeline.events_pipeline import ParseAndValidateEvent


def test_invalid_event_routes_to_dlq() -> None:
    with TestPipeline() as p:
        out = (
            p
            | beam.Create(['{"event_id":"bad","user_id":1,"event_ts":"oops","event_name":"bogus"}'])
            | beam.ParDo(ParseAndValidateEvent()).with_outputs(ParseAndValidateEvent.DLQ_TAG, main="valid")
        )
        assert_that(out.valid, equal_to([]), label="CheckNoValid")
        # TODO: add assertions for valid events, PII stripping, and DLQ error reason payload
`,
    },
    tasks: [
      {
        title: 'Implement Apache Beam ParseAndValidateEvent DoFn with DLQ side output',
        md: `Complete \`ParseAndValidateEvent.process()\` in \`src/beam_pipeline/events_pipeline.py\` so valid JSON events (with allowed \`event_name\`, valid integer \`user_id\`, valid ISO-8601 \`event_ts\`) have any PII keys (\`email\`, \`ip_address\`) stripped and yield to the main output, while malformed records yield \`beam.pvalue.TaggedOutput("dlq", json.dumps({"raw": line, "reason": ...}))\`.`,
      },
      {
        title: 'Run and verify the Beam pipeline locally on DirectRunner ($0)',
        md: `Run \`make run-beam-local\` and inspect both \`data/out/valid_events-*.jsonl\` and \`data/out/dlq_events-*.jsonl\`. Confirm the invalid line from \`data/sample_events.jsonl\` landed cleanly in DLQ without aborting valid events.`,
      },
      {
        title: 'Write Apache Beam TestPipeline unit tests',
        md: `Expand \`tests/test_beam_dofns.py\` using \`apache_beam.testing.test_pipeline.TestPipeline\` to verify:
- Valid events pass through with PII fields removed
- Invalid JSON, invalid timestamps, and unknown \`event_name\` enums route to \`dlq\`
- Server-side \`purchase\` events with \`session_id = null\` are accepted cleanly (not wrongly dropped!).`,
      },
      {
        title: 'Deploy partitioned & clustered BigQuery Sandbox tables (zero credit card)',
        md: `Create \`analytics_silver.events\` in BigQuery Sandbox using \`sql/bigquery/01_events_schema.sql\`, confirming \`PARTITION BY DATE(event_ts)\`, \`CLUSTER BY event_name, country, user_id\`, and \`require_partition_filter = true\`. Load your local Beam output with \`bq load\`.`,
      },
      {
        title: 'Author the deduplicated, anomaly-filtered BigQuery funnel SQL',
        md: `Write \`sql/bigquery/02_funnel_retention.sql\` handling three classic analytics traps:
1. Deduplicate double-fired events sharing \`(user_id, event_name, COALESCE(session_id, '__server__'), event_ts)\` (note why \`COALESCE\` matters — in SQL \`NULL != NULL\` unless handled!).
2. Exclude anomalous pre-signup events where \`event_ts < u.signup_ts\`.
3. Aggregate distinct users per \`acquisition_channel\` across \`page_view\`, \`add_to_cart\`, \`checkout\`, and \`purchase\` stages plus overall conversion rate.`,
      },
      {
        title: 'Review Pub/Sub DLQ and GCS lifecycle provisioning scripts',
        md: `Inspect \`infra/gcp_setup.sh\`, \`infra/gcs_lifecycle.json\`, and \`infra/gcp_teardown.sh\`. Understand why Pub/Sub requires both a dead-letter topic AND IAM permission for the Pub/Sub service agent to publish to it, and why GCS lifecycle rules keep dead-letter/temp buckets from accumulating indefinite storage charges.`,
      },
      {
        title: 'Optional: run a bounded Dataflow batch job and execute full teardown',
        md: `Only if using a GCP account with an active **$5 Cloud Billing Budget alert**: execute \`infra/gcp_setup.sh\`, run a short batch Beam job with \`--runner=DataflowRunner --max_num_workers=1\`, inspect the Dataflow DAG graph, then immediately run \`bash infra/gcp_teardown.sh <PROJECT_ID>\` and verify zero active resources remain.`,
      },
      {
        title: 'Pass the in-browser PostgreSQL funnel deduplication & anomaly-filter autograde',
        md: `Complete the PGlite SQL autograde below to prove your exact deduplication (including \`NULL\` \`session_id\` handling), pre-signup anomaly filtering, and channel conversion-funnel calculations.`,
      },
    ],
    testing: [
      'Apache Beam `TestPipeline` unit tests verifying valid routing, PII stripping, NULL-session purchase acceptance, and DLQ side outputs',
      'End-to-end local `DirectRunner` execution verifying clean output and DLQ files under `data/out/`',
      'BigQuery Sandbox dry-run check proving `require_partition_filter = true` blocks full-table scans',
      'SQL correctness tests confirming double-fired events and pre-signup timestamps are excluded from funnel counts',
      'In-browser PGlite SQL autograde passes 100% of checks',
    ],
    expectedOutputs: [
      'Working portable Apache Beam pipeline (`DirectRunner` verified locally; `DataflowRunner`-ready)',
      'Partitioned & clustered BigQuery Sandbox schema (`analytics_silver.events`) and Gold funnel SQL',
      'GCS lifecycle policy JSON and idempotent `gcp_setup.sh` / `gcp_teardown.sh` scripts',
      'Passing `pytest -v` and `ruff check` runs',
      'Updated `README.md` with Pub/Sub DLQ design, Beam runner comparison, and cost/teardown verification',
    ],
    rubric: [
      { criterion: 'Apache Beam DoFn validates schemas, strips PII, and routes invalid records via TaggedOutput DLQ', points: 25 },
      { criterion: 'Pipeline runs cleanly at $0 on local DirectRunner with passing TestPipeline unit tests', points: 15 },
      { criterion: 'BigQuery Sandbox schema enforces DATE(event_ts) partitioning, clustering, and require_partition_filter', points: 15 },
      { criterion: 'Funnel SQL accurately deduplicates (including NULL session_id), filters pre-signup anomalies, and computes channel conversion', points: 20 },
      { criterion: 'GCS lifecycle rules, Pub/Sub DLQ design, $5 Billing Budget guardrail, and teardown script are complete', points: 10 },
      { criterion: 'In-browser SQL autograde passes 100% and README architectural answers are thorough', points: 15 },
    ],
    stretch: [
      'Add a 30-minute inactivity **Session Window** (`beam.WindowInto(window.Sessions(30 * 60))`) in Apache Beam to group raw clicks into session metrics',
      'Package the Beam pipeline as a **Dataflow Flex Template** (`Dockerfile` + `metadata.json`) so CI can deploy without local Python dependency drift',
      'Extend `02_funnel_retention.sql` with a 7-day and 30-day **Cohort Retention** matrix by signup week and acquisition channel',
      'Compare BigQuery Storage Write API streaming inserts vs. GCS micro-batch load jobs on cost and latency for 10M events/day',
    ],
    hardware: 'Extremely lightweight locally! Apache Beam `DirectRunner` on sample/medium datasets uses ~250–400 MB RAM in Python with zero Docker containers required, and BigQuery Sandbox runs 100% in Google’s cloud at $0 — ideal on the 8 GB Ryzen 3 3250U Linux laptop as well as the 16 GB MacBook Air M5.',
    autograde: {
      kind: 'sql',
      id: 'prj-gcp-analytics-pipeline-check',
      title: 'Deduplicated Clickstream Silver Layer & Channel Conversion Funnel Mart',
      difficulty: 'advanced',
      tags: ['gcp', 'bigquery', 'analytics', 'funnel', 'deduplication', 'data-quality'],
      xp: 250,
      datasets: [],
      setup: `
CREATE TABLE raw_users (
  user_id             integer PRIMARY KEY,
  signup_ts           timestamptz NOT NULL,
  country             text NOT NULL,
  acquisition_channel text NOT NULL
);

INSERT INTO raw_users VALUES
  (1, '2026-11-01T08:00:00Z', 'US', 'organic'),
  (2, '2026-11-01T09:00:00Z', 'US', 'organic'),
  (3, '2026-11-01T10:00:00Z', 'DE', 'organic'),
  (4, '2026-11-02T08:00:00Z', 'US', 'paid_search'),
  (5, '2026-11-02T09:00:00Z', 'GB', 'paid_search'),
  (6, '2026-11-03T10:00:00Z', 'DE', 'social');

CREATE TABLE raw_events (
  event_id    text NOT NULL,
  user_id     integer NOT NULL REFERENCES raw_users (user_id),
  event_ts    timestamptz NOT NULL,
  event_name  text NOT NULL,
  session_id  text
);

-- Includes realistic traps:
-- 1) Double-fired duplicate (e1a / e1b: identical user_id, event_name, session_id, event_ts)
-- 2) Pre-signup clock-skew anomaly (e_early: user 2 event at 08:30Z < signup 09:00Z -> MUST exclude!)
-- 3) Server-side purchase with NULL session_id (e_srv1 / e_srv2 double-fired -> deduplicate to 1 valid purchase!)
-- 4) User 6 signed up via 'social' and had ZERO valid events -> channel must still appear with 0% conversion!
INSERT INTO raw_events VALUES
  ('e1a',    1, '2026-11-01T08:10:00Z', 'page_view',   's-101'),
  ('e1b',    1, '2026-11-01T08:10:00Z', 'page_view',   's-101'),
  ('e2',     1, '2026-11-01T08:12:00Z', 'add_to_cart', 's-101'),
  ('e3',     1, '2026-11-01T08:15:00Z', 'checkout',    's-101'),
  ('e_srv1', 1, '2026-11-01T08:16:00Z', 'purchase',    NULL),
  ('e_srv2', 1, '2026-11-01T08:16:00Z', 'purchase',    NULL),
  ('e_early',2, '2026-11-01T08:30:00Z', 'purchase',    's-200'),
  ('e4',     2, '2026-11-01T09:05:00Z', 'page_view',   's-201'),
  ('e5',     2, '2026-11-01T09:08:00Z', 'add_to_cart', 's-201'),
  ('e6',     3, '2026-11-01T10:05:00Z', 'page_view',   's-301'),
  ('e7',     4, '2026-11-02T08:10:00Z', 'page_view',   's-401'),
  ('e8',     4, '2026-11-02T08:15:00Z', 'add_to_cart', 's-401'),
  ('e9',     4, '2026-11-02T08:20:00Z', 'checkout',    's-401'),
  ('e10',    4, '2026-11-02T08:25:00Z', 'purchase',    's-401'),
  ('e11',    5, '2026-11-02T09:10:00Z', 'page_view',   's-501'),
  ('e12',    5, '2026-11-02T09:12:00Z', 'add_to_cart', 's-501'),
  ('e13',    5, '2026-11-02T09:15:00Z', 'checkout',    's-501');
`,
      prompt: `Raw clickstream data from Apache Beam / Pub/Sub has landed in \`raw_users\` and \`raw_events\`. Build the **Silver cleaned events table** and **Gold acquisition-channel funnel mart** in PostgreSQL (mirroring your BigQuery SQL layer):

1. Create table \`silver_events\` with columns \`(event_id, user_id, event_date, event_ts, event_name, session_id)\` where:
   - Any event stamped strictly **before** the user's \`raw_users.signup_ts\` (\`event_ts < signup_ts\`) is **excluded** (clock-skew anomaly).
   - Double-fired duplicates sharing \`(user_id, event_name, COALESCE(session_id, '__server__'), event_ts)\` are deduplicated keeping the **lowest \`event_id\`** (so server-side \`purchase\` events with \`session_id IS NULL\` are both preserved AND deduplicated cleanly!).
   - \`event_date\` is \`(event_ts AT TIME ZONE 'UTC')::date\`.
2. Create table \`gold_channel_funnel\` aggregating **every** \`acquisition_channel\` from \`raw_users\` (even channels with zero events!) with columns:
   - \`acquisition_channel\`
   - \`total_users\` — distinct users signed up in that channel
   - \`viewed_users\` — distinct users with a clean \`page_view\`
   - \`cart_users\` — distinct users with a clean \`add_to_cart\`
   - \`checkout_users\` — distinct users with a clean \`checkout\`
   - \`purchased_users\` — distinct users with a clean \`purchase\`
   - \`purchase_conversion_pct\` — \`ROUND(100.0 * purchased_users / NULLIF(total_users, 0), 2)\`
3. Finish with \`SELECT * FROM gold_channel_funnel ORDER BY acquisition_channel;\`.`,
      starter: `-- 1. Create deduplicated & pre-signup-filtered silver_events
-- CREATE TABLE silver_events AS ...;

-- 2. Create gold_channel_funnel across all acquisition channels
-- CREATE TABLE gold_channel_funnel AS ...;

-- 3. Return final funnel mart
SELECT 'TODO'::text AS acquisition_channel;
`,
      hints: [
        'Join `raw_events e` to `raw_users u` with `WHERE e.event_ts >= u.signup_ts`, then use `ROW_NUMBER() OVER (PARTITION BY e.user_id, e.event_name, COALESCE(e.session_id, \'__server__\'), e.event_ts ORDER BY e.event_id ASC) AS rn` and filter `WHERE rn = 1`.',
        'In `gold_channel_funnel`, start `FROM raw_users u LEFT JOIN silver_events s ON s.user_id = u.user_id` so the `social` channel (user 6, zero events) is preserved!',
        'Count distinct stage users cleanly with `COUNT(DISTINCT s.user_id) FILTER (WHERE s.event_name = \'purchase\')` (or `COUNT(DISTINCT CASE WHEN ... THEN s.user_id END)`).',
      ],
      solution: `CREATE TABLE silver_events AS
WITH valid_ranked AS (
  SELECT
    e.event_id,
    e.user_id,
    (e.event_ts AT TIME ZONE 'UTC')::date AS event_date,
    e.event_ts,
    e.event_name,
    e.session_id,
    ROW_NUMBER() OVER (
      PARTITION BY e.user_id, e.event_name, COALESCE(e.session_id, '__server__'), e.event_ts
      ORDER BY e.event_id ASC
    ) AS rn
  FROM raw_events e
  JOIN raw_users u ON u.user_id = e.user_id
  WHERE e.event_ts >= u.signup_ts
)
SELECT event_id, user_id, event_date, event_ts, event_name, session_id
FROM valid_ranked
WHERE rn = 1;

CREATE TABLE gold_channel_funnel AS
SELECT
  u.acquisition_channel,
  COUNT(DISTINCT u.user_id) AS total_users,
  COUNT(DISTINCT s.user_id) FILTER (WHERE s.event_name = 'page_view') AS viewed_users,
  COUNT(DISTINCT s.user_id) FILTER (WHERE s.event_name = 'add_to_cart') AS cart_users,
  COUNT(DISTINCT s.user_id) FILTER (WHERE s.event_name = 'checkout') AS checkout_users,
  COUNT(DISTINCT s.user_id) FILTER (WHERE s.event_name = 'purchase') AS purchased_users,
  ROUND(
    100.0 * COUNT(DISTINCT s.user_id) FILTER (WHERE s.event_name = 'purchase')
      / NULLIF(COUNT(DISTINCT u.user_id), 0),
    2
  ) AS purchase_conversion_pct
FROM raw_users u
LEFT JOIN silver_events s ON s.user_id = u.user_id
GROUP BY u.acquisition_channel;

SELECT
  acquisition_channel,
  total_users,
  viewed_users,
  cart_users,
  checkout_users,
  purchased_users,
  purchase_conversion_pct
FROM gold_channel_funnel
ORDER BY acquisition_channel;
`,
      solutionExplanation: `Filtering \`e.event_ts >= u.signup_ts\` removes the pre-signup anomaly \`e_early\` for user 2 so \`organic\` conversion isn't artificially inflated from 33.33% to 66.67%. Partitioning \`ROW_NUMBER()\` with \`COALESCE(e.session_id, '__server__')\` deduplicates both normal SDK double-fires (\`e1a\`/\`e1b\`) and server-side \`NULL\`-session duplicates (\`e_srv1\`/\`e_srv2\`). Starting \`gold_channel_funnel\` with \`raw_users LEFT JOIN silver_events\` guarantees zero-activity channels like \`social\` still appear in executive reporting.`,
      checks: [
        {
          type: 'assert',
          name: 'silver_events removes pre-signup anomaly (e_early) and both duplicate pairs (14 clean rows)',
          weight: 3,
          query: `SELECT count(*) = 14
             AND NOT EXISTS (SELECT 1 FROM silver_events WHERE event_id IN ('e_early', 'e1b', 'e_srv2'))
             AND EXISTS (SELECT 1 FROM silver_events WHERE event_id = 'e_srv1' AND session_id IS NULL)
             FROM silver_events`,
        },
        {
          type: 'assert',
          name: 'gold_channel_funnel preserves zero-event acquisition channels (social)',
          weight: 2,
          query: `SELECT EXISTS (
            SELECT 1 FROM gold_channel_funnel
            WHERE acquisition_channel = 'social'
              AND total_users = 1
              AND viewed_users = 0
              AND purchased_users = 0
              AND purchase_conversion_pct = 0.00
          )`,
        },
        {
          type: 'resultMatches',
          name: 'Final gold_channel_funnel metrics match exact expected conversion rates',
          ordered: true,
          weight: 5,
          expected: `SELECT acquisition_channel, total_users, viewed_users, cart_users, checkout_users, purchased_users, purchase_conversion_pct
          FROM (VALUES
            ('organic'::text,     3::bigint, 3::bigint, 2::bigint, 1::bigint, 1::bigint, 33.33::numeric),
            ('paid_search'::text, 2::bigint, 2::bigint, 2::bigint, 2::bigint, 1::bigint, 50.00::numeric),
            ('social'::text,      1::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint,  0.00::numeric)
          ) AS t(acquisition_channel, total_users, viewed_users, cart_users, checkout_users, purchased_users, purchase_conversion_pct)
          ORDER BY acquisition_channel`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 6. lakehouse (Phase 8)                                                 */
  /* ====================================================================== */
  {
    id: 'lakehouse',
    title: 'Modern Apache Iceberg Lakehouse (RustFS + REST Catalog + DuckDB / PyIceberg / Spark)',
    level: 'advanced',
    phase: 8,
    tier: 'container',
    datasets: ['banking'],
    problem: `Adapted and deepened from the roadmap's **Scalable Financial Ledger Lakehouse (PRJ-02)**: **HarborLedger Financial** stores financial ledger transactions as loose Parquet files in S3-compatible object storage. As volume and compliance pressure grew, raw data-lake files broke down across five operational dimensions:

- **No ACID Isolation:** Concurrent dashboard queries read half-written batches mid-job and report phantom balance discrepancies
- **Painful Schema Changes:** Renaming \`amount\` to \`amount_eur\` or adding \`risk_score\` breaks historical Parquet readers unless terabytes of files are rewritten
- **Locked Partition Layouts:** Migrating from \`months(txn_ts)\` to \`days(txn_ts)\` as daily volume grows 10x forces a complete table backfill on Hive-style lakes
- **Small-File Decay:** Frequent micro-batches create thousands of 100 KB Parquet files, slowing queries by 10x
- **Audit & GDPR Gaps:** Financial auditors require exact historical "as-of snapshot" reconstructions, while GDPR Article 17 requires provable physical erasure of deleted customer records (including expiring old snapshots!)

Your job is to engineer a **local-first Apache Iceberg v2 Lakehouse** backed by **RustFS** object storage and an **Apache Polaris** Iceberg REST Catalog — running fast and lean on **PyIceberg + DuckDB** (about 330 MB used, under 900 MB of container caps, ideal for 8 GB laptops) with an optional **PySpark** multi-engine interop track — proving **ACID snapshots, time travel & rollback, in-place schema & partition evolution, bin-pack compaction, snapshot expiration, and GDPR erasure**.`,
    objectives: [
      'Deploy an S3-compatible RustFS object store and an Apache Polaris Iceberg REST Catalog cleanly via Docker Compose (plus a zero-Docker SQLite catalog fallback), and explain why Polaris needs two S3 endpoints (`endpoint` for your laptop, `endpointInternal` for the container network)',
      'Inspect Apache Iceberg’s 5-layer metadata tree (`catalog → metadata.json → manifest list → manifest files → Parquet data files`) directly on object storage',
      'Implement Medallion Iceberg tables (Bronze append-only → Silver idempotent upsert/merge → Gold daily balances) queried interchangeably by PyIceberg, DuckDB, and optionally PySpark',
      'Execute zero-rewrite **in-place Schema Evolution** (add column, rename via Iceberg field IDs, widen `int → long`) and **Hidden Partition Evolution** (`months(txn_ts) → days(txn_ts)`)',
      'Perform **Time-Travel** audit queries (`snapshot_id` / `AS OF TIMESTAMP`) and instant metadata rollback after a simulated bad write',
      'Implement table maintenance (**small-file bin-pack compaction**, **snapshot expiration**, and **GDPR Article 17 physical erasure** verifying zero residual PII in active or retained snapshots)',
    ],
    requirements: [
      'Run **RustFS** (`rustfs/rustfs:1.0.7`, capped at `384m`) + bucket bootstrap (`amazon/aws-cli`) + **Apache Polaris** as the Iceberg REST Catalog (`apache/polaris:1.9.1`, container capped at `512m`, JVM heap `-Xmx256m`) + a one-shot `polaris-init` container (`alpine/curl:8.23.0`) that creates the `warehouse` catalog and grants the `root` principal data access, all via `docker-compose.yml` (about 330 MB used and 896 MB of caps; optional Spark runs outside Compose on 16 GB machines)',
      'Provide a catalog factory (`src/lakehouse/catalog.py`) supporting both `LAKEHOUSE_MODE=rest` (RustFS + REST Catalog) and `LAKEHOUSE_MODE=sqlite` (zero-Docker local filesystem fallback for 8 GB RAM laptops)',
      'Create Iceberg namespace `ledger` with `bronze_transactions` (append-only, hidden-partitioned by `months(txn_ts)`), `silver_transactions` (deduplicated & conformed with ACID upserts/overwrites), and `gold_daily_balances` (daily account balance rollup)',
      'Demonstrate **Schema Evolution**: append Batch 1 → add nullable column `risk_flag` and rename `memo` to `txn_memo` using Iceberg schema update APIs → append Batch 2 → prove Batch 1 rows still read cleanly with `risk_flag = NULL` and zero historical file rewrites',
      'Demonstrate **Partition Evolution**: evolve `bronze_transactions` partition spec in place from `months(txn_ts)` to `days(txn_ts)` → append Batch 3 → prove queries spanning old monthly files and new daily files prune partitions seamlessly',
      'Demonstrate **Time Travel & Rollback**: record snapshot IDs (`S1`, `S2`, `S3`), inject a deliberate corrupted Batch 4 (`S4`), query `S3` via time travel to prove historical balances are intact, and roll back the current snapshot pointer to `S3`',
      'Demonstrate **Maintenance & GDPR Erasure**: compact 10+ small micro-batch files into consolidated files, delete a specific test customer (`account_id = "ACC-GDPR-99"`), expire pre-erasure snapshots, and verify zero retained snapshots or active files contain the erased account',
    ],
    architecture: `flowchart TD
    Cat["Iceberg REST Catalog\n(Apache Polaris or SQLite)\nAtomic Snapshot Pointer Swap"] <--> Meta["Iceberg Metadata Tree on RustFS\nmetadata.json -> Manifest Lists\n-> Manifests (Min/Max Stats) -> Parquet"]
    Ingest["Python / PyIceberg Writer\nACID Append + Overwrite/Merge\nSchema & Partition Evolution"] --> Cat
    Ingest --> Meta
    Meta --> Bronze["ledger.bronze_transactions\nHidden Partition: months -> days"]
    Bronze --> Silver["ledger.silver_transactions\nDeduplicated + GDPR Erasure"]
    Silver --> Gold["ledger.gold_daily_balances\nDaily Account Balance Mart"]
    Maint["Table Maintenance Job\nBin-Pack Compaction\nExpire Snapshots + Orphan Cleanup"] --> Cat
    Gold & Bronze --> Engines["Multi-Engine Readers\nDuckDB (Fast Local SQL)\nPyIceberg + Optional PySpark"]`,
    technologies: [
      'Apache Iceberg (v2 Table Format)',
      'PyIceberg',
      'RustFS (S3-Compatible Object Storage)',
      'Apache Polaris (Iceberg REST Catalog)',
      'DuckDB (iceberg extension)',
      'PyArrow & Apache Parquet',
      'Apache Spark (Optional Multi-Engine Track)',
      'Docker Compose',
      'pytest',
    ],
    starterFiles: {
      'README.md': `# HarborLedger Financial — Modern Apache Iceberg Lakehouse

Local-first **Apache Iceberg v2 Lakehouse** on **RustFS + Apache Polaris (Iceberg REST Catalog)** with **PyIceberg + DuckDB** (Python-only client fast path; Polaris itself is a JVM service capped at 512 MB) and optional PySpark interop — demonstrating ACID snapshots, hidden partition evolution, schema evolution, time travel, compaction, and GDPR erasure.

## Setup

### macOS (Apple Silicon / Intel) & Linux (Standard RustFS + Polaris Mode: ~330 MB used, 896 MB caps)
\`\`\`bash
# 1. Start RustFS (384m cap) + Apache Polaris (512m cap); make up returns once the catalog exists
make up
docker compose ps -a

# 2. Create Python venv with uv
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"

# 3. Run the full Medallion + Evolution + Time-Travel + Compaction lifecycle
make run-lakehouse
make query-duckdb
\`\`\`

### Ultra-Lightweight Fallback (8 GB Linux — Zero Docker!)
\`\`\`bash
# Uses local SQLite Iceberg catalog + ./warehouse/ filesystem (~120 MB RAM total!)
LAKEHOUSE_MODE=sqlite make run-lakehouse
\`\`\`

### RustFS Console & Inspection
- RustFS Console: \`http://localhost:9001/rustfs/console/\` (user: \`rustfsadmin\`, pass: \`rustfsadmin\`)
- Inspect \`s3://warehouse/ledger/bronze_transactions/metadata/\` to view real \`*.metadata.json\`, \`snap-*.avro\` manifest lists, and Parquet data files!

### Polaris Catalog Facts (verified 2026-12-03 against RustFS 1.0.7)
- Iceberg REST endpoint: \`http://localhost:8181/api/catalog\`, catalog \`warehouse\`, OAuth2 client \`root\` / \`s3cr3t\` with scope \`PRINCIPAL_ROLE:ALL\` (practice credentials only).
- Polaris keeps its catalog **in memory** (Apache labels this backend "test only"): \`docker compose restart polaris\` forgets the catalog and every table while the files stay in RustFS (\`make up\` recreates the empty catalog). \`make down\` also drops the RustFS volume, so \`make down && make up\` is the clean reset; production Polaris uses PostgreSQL.
- Polaris vends each table's S3 endpoint, region, path-style flag and short-lived credentials, so PyIceberg needs no \`s3.*\` keys. The catalog is created with two endpoints: \`endpoint\` = \`http://localhost:9000\` (what your laptop and the vended config use) and \`endpointInternal\` = \`http://rustfs:9000\` (what Polaris uses inside Compose).
- DuckDB (2.0.1) reads the same tables:
\`\`\`sql
INSTALL httpfs; LOAD httpfs; INSTALL iceberg; LOAD iceberg;
CREATE SECRET polaris (TYPE iceberg, CLIENT_ID 'root', CLIENT_SECRET 's3cr3t',
  OAUTH2_SERVER_URI 'http://localhost:8181/api/catalog/v1/oauth/tokens', OAUTH2_SCOPE 'PRINCIPAL_ROLE:ALL');
ATTACH 'warehouse' AS lake (TYPE iceberg, SECRET polaris, ENDPOINT 'http://localhost:8181/api/catalog');
SELECT count(*) FROM lake.ledger.bronze_transactions;
\`\`\`

## Learner TODOs
- [ ] Inspect two consecutive \`*.metadata.json\` files in RustFS and explain how Iceberg achieves atomic snapshot isolation without renaming directories
- [ ] Explain why renaming a column in Iceberg does NOT rewrite Parquet data files (hint: Iceberg field IDs vs. column names)
- [ ] Explain why GDPR Article 17 erasure in Iceberg requires **both** deleting/rewriting rows AND expiring historical snapshots before the erasure timestamp
- [ ] Explain why the Polaris catalog needs two S3 endpoints (\`endpoint\` vs \`endpointInternal\`) and what would break in PyIceberg if only \`http://rustfs:9000\` were configured
`,
      'docker-compose.yml': `services:
  rustfs:
    image: rustfs/rustfs:1.0.7        # pinned; amd64 + arm64 verified on Docker Hub, 2026-12-03
    container_name: harbor-rustfs
    mem_limit: 384m
    environment:
      RUSTFS_VOLUMES: /data
      RUSTFS_ADDRESS: 0.0.0.0:9000
      RUSTFS_CONSOLE_ENABLE: "true"
      RUSTFS_CONSOLE_ADDRESS: 0.0.0.0:9001
      RUSTFS_ACCESS_KEY: rustfsadmin   # practice credentials only
      RUSTFS_SECRET_KEY: rustfsadmin
    ports:
      - "127.0.0.1:9000:9000"          # S3 API
      - "127.0.0.1:9001:9001"          # console: http://localhost:9001/rustfs/console/
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://127.0.0.1:9000/health/ready"]
      interval: 5s
      timeout: 5s
      retries: 10
      start_period: 10s
    volumes:
      - harbor_rustfs_data:/data       # named volume: the image runs as uid 10001 and owns it

  rustfs-init:
    image: amazon/aws-cli:2.43.2       # pinned; amd64 + arm64
    container_name: harbor-rustfs-init
    depends_on:
      rustfs:
        condition: service_healthy
    environment:
      AWS_ACCESS_KEY_ID: rustfsadmin
      AWS_SECRET_ACCESS_KEY: rustfsadmin
      AWS_DEFAULT_REGION: us-east-1
    entrypoint: >
      /bin/sh -c "
      aws --endpoint-url http://rustfs:9000 s3api head-bucket --bucket warehouse 2>/dev/null ||
      aws --endpoint-url http://rustfs:9000 s3 mb s3://warehouse
      "

  polaris:
    image: apache/polaris:1.9.1          # pinned; Apache Polaris, amd64 + arm64
    container_name: harbor-polaris
    mem_limit: 512m
    depends_on:
      rustfs-init:
        condition: service_completed_successfully
    ports:
      - "127.0.0.1:8181:8181"            # Iceberg REST: http://localhost:8181/api/catalog
    environment:
      JAVA_OPTS_APPEND: "-Xmx256m"       # JVM heap cap for 8 GB laptops
      AWS_REGION: us-east-1              # Polaris's own S3 client
      AWS_ACCESS_KEY_ID: rustfsadmin     # Polaris's own RustFS credentials (practice only)
      AWS_SECRET_ACCESS_KEY: rustfsadmin
      POLARIS_BOOTSTRAP_CREDENTIALS: POLARIS,root,s3cr3t   # realm,client-id,client-secret
      polaris.realm-context.realms: POLARIS
      quarkus.otel.sdk.disabled: "true"
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://localhost:8182/q/health"]
      interval: 5s
      timeout: 5s
      retries: 20
      start_period: 10s

  polaris-init:
    image: alpine/curl:8.23.0            # pinned; amd64 + arm64
    container_name: harbor-polaris-init
    depends_on:
      polaris:
        condition: service_healthy
    entrypoint: ["/bin/sh", "-c"]
    command:
      - |
        set -eu
        TOKEN=$$(curl -fsS -X POST http://polaris:8181/api/catalog/v1/oauth/tokens \\
          -d grant_type=client_credentials -d client_id=root -d client_secret=s3cr3t \\
          -d scope=PRINCIPAL_ROLE:ALL | sed -n 's/.*"access_token":"\\([^"]*\\)".*/\\1/p')
        # endpoint = what clients on your laptop use; endpointInternal = what Polaris uses inside Compose
        CODE=$$(curl -s -o /dev/null -w '%{http_code}' -X POST http://polaris:8181/api/management/v1/catalogs \\
          -H "Authorization: Bearer $$TOKEN" -H 'Content-Type: application/json' \\
          -d '{"catalog":{"name":"warehouse","type":"INTERNAL","properties":{"default-base-location":"s3://warehouse"},"storageConfigInfo":{"storageType":"S3","allowedLocations":["s3://warehouse"],"endpoint":"http://localhost:9000","endpointInternal":"http://rustfs:9000","pathStyleAccess":true,"region":"us-east-1"}}}')
        [ "$$CODE" = 201 ] || [ "$$CODE" = 409 ] || { echo "create catalog failed: HTTP $$CODE"; exit 1; }
        # root may create the catalog but cannot write tables until its role holds a data privilege
        curl -fsS -X PUT http://polaris:8181/api/management/v1/catalogs/warehouse/catalog-roles/catalog_admin/grants \\
          -H "Authorization: Bearer $$TOKEN" -H 'Content-Type: application/json' \\
          -d '{"type":"catalog","privilege":"CATALOG_MANAGE_CONTENT"}'
        echo "catalog 'warehouse' ready"

volumes:
  harbor_rustfs_data:
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "harbor-lakehouse"
version = "0.1.0"
description = "Apache Iceberg v2 Lakehouse on RustFS with PyIceberg and DuckDB"
requires-python = ">=3.12"
dependencies = [
  "pyiceberg[s3fs,pyarrow,sql-sqlite]>=0.11",
  "pyarrow>=17.0",
  "duckdb>=2.0",
]

[project.optional-dependencies]
dev = [
  "pytest>=8.0",
  "ruff>=0.6",
]

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
`,
      Makefile: `LAKEHOUSE_MODE ?= rest

.PHONY: up down run-lakehouse query-duckdb test lint

up:
	docker compose up -d
	@# polaris-init is idempotent: it recreates the in-memory catalog if Polaris was restarted
	docker start -a harbor-polaris-init

down:
	docker compose down -v

run-lakehouse:
	LAKEHOUSE_MODE="$(LAKEHOUSE_MODE)" .venv/bin/python -m lakehouse.pipeline

query-duckdb:
	LAKEHOUSE_MODE="$(LAKEHOUSE_MODE)" .venv/bin/python -m lakehouse.query_duckdb

test:
	.venv/bin/pytest -v

lint:
	.venv/bin/ruff check src tests
`,
      'src/lakehouse/__init__.py': `"""HarborLedger Apache Iceberg Lakehouse package."""
`,
      'src/lakehouse/catalog.py': `"""Iceberg catalog loader supporting Polaris on RustFS (Docker) or a zero-Docker SQLite fallback."""
from __future__ import annotations

import os
from pathlib import Path

from pyiceberg.catalog import Catalog, load_catalog


def get_catalog() -> Catalog:
    mode = os.environ.get("LAKEHOUSE_MODE", "rest").lower()
    if mode == "sqlite":
        wh = Path("warehouse").resolve()
        wh.mkdir(parents=True, exist_ok=True)
        return load_catalog(
            "harbor_local",
            **{
                "type": "sql",
                "uri": f"sqlite:///{wh}/iceberg_catalog.db",
                "warehouse": f"file://{wh}",
            },
        )
    # Polaris vends the S3 endpoint, region, path-style flag and short-lived credentials for each table,
    # so the client needs no s3.* settings. The catalog name "warehouse" is created by polaris-init.
    return load_catalog(
        "harbor_rest",
        **{
            "type": "rest",
            "uri": os.environ.get("ICEBERG_REST_URI", "http://localhost:8181/api/catalog"),
            "warehouse": "warehouse",
            "credential": os.environ.get("POLARIS_CREDENTIAL", "root:s3cr3t"),
            "scope": "PRINCIPAL_ROLE:ALL",
            "header.X-Iceberg-Access-Delegation": "vended-credentials",
        },
    )
`,
      'src/lakehouse/pipeline.py': `"""Iceberg Medallion pipeline demonstrating ACID, evolution, time travel, compaction, and GDPR."""
from __future__ import annotations

from lakehouse.catalog import get_catalog


def run_lifecycle() -> dict:
    catalog = get_catalog()
    catalog.create_namespace_if_not_exists("ledger")
    # TODO:
    # 1. Create ledger.bronze_transactions with Iceberg Schema & PartitionSpec(months(txn_ts))
    # 2. Append Batch 1 (PyArrow table) -> record snapshot S1
    # 3. Evolve schema in place (add risk_flag, rename memo -> txn_memo) -> append Batch 2 -> record S2
    # 4. Evolve partition spec in place (months -> days on txn_ts) -> append Batch 3 -> record S3
    # 5. Demonstrate time-travel read at S1 vs S3, rollback after a bad Batch 4, and GDPR deletion of ACC-GDPR-99
    # 6. Materialize ledger.silver_transactions and ledger.gold_daily_balances
    raise NotImplementedError("Implement run_lifecycle")


if __name__ == "__main__":
    print(run_lifecycle())
`,
      'src/lakehouse/maintenance.py': `"""Iceberg maintenance helpers: small-file compaction planning and snapshot expiration."""
from __future__ import annotations


def audit_table_files(table) -> dict:
    """Return active file count, total bytes, and small-file count (< 32 MB) for an Iceberg table."""
    # TODO: inspect table.inspect.files() via PyArrow and return file layout health metrics
    raise NotImplementedError("Implement audit_table_files")
`,
      'tests/test_lakehouse.py': `"""Starter tests for Iceberg Lakehouse using zero-Docker temporary SQLite catalog."""
import os
from pathlib import Path


def test_sqlite_catalog_initializes(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("LAKEHOUSE_MODE", "sqlite")
    monkeypatch.chdir(tmp_path)
    from lakehouse.catalog import get_catalog

    cat = get_catalog()
    cat.create_namespace_if_not_exists("ledger")
    assert ("ledger",) in cat.list_namespaces()
    # TODO: add integration tests for schema evolution, partition evolution, time travel, and GDPR erasure
`,
    },
    tasks: [
      {
        title: 'Launch RustFS + Apache Polaris (or zero-Docker SQLite mode)',
        md: `Run \`make up\` and confirm RustFS (\`http://localhost:9001/rustfs/console/\`) and the Polaris REST catalog respond cleanly: \`docker compose ps -a\` shows \`harbor-polaris\` healthy and \`harbor-polaris-init\` exited with code 0, and \`curl -s -X POST http://localhost:8181/api/catalog/v1/oauth/tokens -d grant_type=client_credentials -d client_id=root -d client_secret=s3cr3t -d scope=PRINCIPAL_ROLE:ALL\` returns an \`access_token\`. On an 8 GB Linux machine with low free RAM, verify \`LAKEHOUSE_MODE=sqlite make test\` works with zero containers.`,
      },
      {
        title: 'Create ledger.bronze_transactions with hidden monthly partitioning',
        md: `Define an explicit PyIceberg \`Schema\` with \`NestedField\` IDs (\`txn_id\`, \`account_id\`, \`txn_ts\`, \`txn_type\`, \`amount_eur\`, \`memo\`) and \`PartitionSpec\` using \`MonthTransform()\` on \`txn_ts\`. Append Batch 1 (including test customer \`ACC-GDPR-99\`) and record snapshot \`S1\`.`,
      },
      {
        title: 'Execute zero-rewrite in-place Schema Evolution',
        md: `Use \`with tbl.update_schema() as update:\` to add nullable column \`risk_flag\` (\`StringType\`) and rename \`memo\` → \`txn_memo\`. Append Batch 2 (recording \`S2\`), scan the full table, and confirm Batch 1 rows return \`risk_flag = None\` and preserve their \`txn_memo\` values via Iceberg field IDs without rewriting Batch 1's Parquet files.`,
      },
      {
        title: 'Execute zero-backfill Partition Evolution (months → days)',
        md: `Use \`with tbl.update_spec() as update:\` to add \`DayTransform()\` on \`txn_ts\` and remove the old monthly partition field. Append Batch 3 (\`S3\`), inspect \`tbl.inspect.partitions()\`, and verify old monthly partitions and new daily partitions coexist cleanly in a single table.`,
      },
      {
        title: 'Build Silver deduplicated table & Gold daily balances mart',
        md: `Transform \`ledger.bronze_transactions\` into \`ledger.silver_transactions\` (deduplicated by \`txn_id\`, cleaned types) and \`ledger.gold_daily_balances\` (aggregated by \`account_id, txn_date\`), writing both as Iceberg tables so downstream engines get snapshot isolation.`,
      },
      {
        title: 'Run Time-Travel audit queries and bad-write Rollback',
        md: `Append a deliberately corrupted Batch 4 (\`S4\` with bogus \`999999.00\` amounts). Run a time-travel scan against \`snapshot_id = S3\` to prove historical balances are unaffected, then restore the table cleanly (e.g., via snapshot rollback / overwrite from \`S3\`) and confirm current queries match \`S3\`.`,
      },
      {
        title: 'Query Iceberg tables from DuckDB (multi-engine interop)',
        md: `Implement \`src/lakehouse/query_duckdb.py\` loading DuckDB's \`iceberg\` + \`httpfs\` extensions to query \`ledger.gold_daily_balances\` directly from RustFS metadata (zero data copying!) and verify counts match PyIceberg.`,
      },
      {
        title: 'Compact small files, expire snapshots, and prove GDPR Article 17 erasure',
        md: `Append 10 small 1-row batches to simulate streaming micro-batch fragmentation, inspect file counts via \`tbl.inspect.files()\`, run compaction to consolidate small files, execute GDPR deletion for \`account_id = 'ACC-GDPR-99'\`, expire pre-erasure snapshots, and verify \`ACC-GDPR-99\` cannot be queried from current *or* retained historical snapshots.`,
      },
      {
        title: 'Pass the in-browser Iceberg Snapshot, Pruning, Compaction & Expiration autograde',
        md: `Complete the Python autograde below to prove you understand Iceberg's exact immutable metadata tree, time-travel snapshot resolution, partition file pruning, bin-pack compaction planning, and safe garbage collection.`,
      },
    ],
    testing: [
      'Integration test in isolated SQLite catalog verifying Bronze creation, Batch 1 append, and snapshot history growth',
      'Schema evolution test confirming column rename + addition reads historical rows cleanly without rewriting old data files',
      'Partition evolution test confirming queries across pre-evolution (`months`) and post-evolution (`days`) partitions return exact combined counts',
      'Time-travel & rollback test confirming historical snapshot queries return exact pre-corruption balances',
      'GDPR erasure test verifying `ACC-GDPR-99` is absent after row deletion and snapshot expiration',
      'In-browser Python autograde passes 100% of checks',
    ],
    expectedOutputs: [
      'Running RustFS + Apache Polaris Docker Compose stack (plus zero-Docker SQLite mode)',
      'Bronze, Silver, and Gold Apache Iceberg tables inspected in RustFS (`metadata.json`, manifests, Parquet)',
      'DuckDB cross-engine SQL query output matching PyIceberg totals',
      'Passing `pytest -v` and `ruff check` runs',
      'Completed `README.md` with metadata-tree walkthrough, field-ID explanation, and GDPR snapshot-expiration rationale',
    ],
    rubric: [
      { criterion: 'RustFS + Apache Polaris stack (and SQLite fallback) boots cleanly within its 896 MB of container caps', points: 15 },
      { criterion: 'Bronze, Silver, and Gold Iceberg tables implement ACID writes and multi-engine DuckDB read parity', points: 20 },
      { criterion: 'In-place Schema Evolution (add + rename) and Partition Evolution (months -> days) verified with zero historical rewrite', points: 20 },
      { criterion: 'Time-travel audit queries and bad-write snapshot rollback behave accurately', points: 15 },
      { criterion: 'Small-file compaction, snapshot expiration, and GDPR Article 17 erasure are implemented and tested', points: 15 },
      { criterion: 'In-browser Python Iceberg metadata engine autograde and local pytest suite pass 100%', points: 15 },
    ],
    stretch: [
      'Add an optional PySpark job writing to the exact same Polaris catalog and query its snapshots from DuckDB to prove true open-table multi-engine interoperability. Verified combination (2026-12-03): PySpark 4.1.x on Java 21 with `org.apache.iceberg:iceberg-spark-runtime-4.1_2.13:1.12.0` and `org.apache.iceberg:iceberg-aws-bundle:1.12.0`, catalog `type=rest`, `uri=http://localhost:8181/api/catalog`, `warehouse=warehouse`, `credential=root:s3cr3t`, `scope=PRINCIPAL_ROLE:ALL`, `header.X-Iceberg-Access-Delegation=vended-credentials` and `token-refresh-enabled=false` (Iceberg 1.12.0 publishes no Spark 4.2 or 4.3 runtime yet)',
      'Demonstrate Iceberg **Write-Audit-Publish (WAP)** branching: write to a staged branch `audit_branch`, run quality assertions, and fast-forward `main` only on 100% pass',
      'Compare Apache Iceberg v2 **Copy-on-Write (CoW)** vs. **Merge-on-Read (MoR)** positional delete files (and v3 Deletion Vectors) on update latency vs. read amplification',
      'Implement an orphan-file detector comparing every `.parquet` path in RustFS against all file paths referenced by active manifest files',
    ],
    hardware: 'Tuned specifically for lightweight machines: RustFS (`384m` cap) + Apache Polaris (`512m` cap, about 300 MB in use) + Python PyIceberg/DuckDB stay under **900 MB RAM** of caps — fast and responsive on the 8 GB Ryzen 3 3250U Linux laptop. For even lighter usage, `LAKEHOUSE_MODE=sqlite` runs with **zero Docker containers (~120 MB RAM)**. On the 16 GB MacBook Air M5, you can also enable the optional PySpark engine for full multi-engine testing.',
    autograde: {
      kind: 'python',
      id: 'prj-lakehouse-check',
      title: 'Apache Iceberg Immutable Snapshot, Pruning, Compaction & Expiration Engine',
      difficulty: 'advanced',
      tags: ['iceberg', 'lakehouse', 'time-travel', 'compaction', 'snapshots', 'metadata'],
      xp: 280,
      prompt: `Implement four pure-Python functions that model **Apache Iceberg's immutable metadata tree** (\`table_meta\`), time-travel partition pruning, small-file bin-pack compaction planning, and safe snapshot garbage collection:

A \`table_meta\` dict has the shape:
\`\`\`python
{
    "current_snapshot_id": int | None,
    "next_snapshot_id": int,        # starts at 1, increments by 1 per snapshot
    "snapshots": {
        snap_id: {
            "snapshot_id": int,
            "parent_snapshot_id": int | None,
            "timestamp_ms": int,
            "operation": str,       # "append" | "overwrite" | "delete" | "replace"
            "files": [
                {"path": str, "partition_date": "YYYY-MM-DD", "record_count": int, "size_bytes": int},
                ...
            ],
        }
    }
}
\`\`\`

Implement:
1. \`append_snapshot(table_meta, new_files, deleted_paths=None, timestamp_ms=0, operation="append") -> int\`
   - Create a brand-new **immutable** snapshot carrying forward all active files from \`current_snapshot_id\` whose \`path\` is **not** in \`deleted_paths\` (default empty), plus shallow copies of \`new_files\`. (Never mutate prior snapshots' \`files\` lists!)
   - Assign \`snap_id = table_meta["next_snapshot_id"]\`, increment \`next_snapshot_id\`, store the snapshot under \`table_meta["snapshots"][snap_id]\`, set \`table_meta["current_snapshot_id"] = snap_id\`, and return \`snap_id\`.

2. \`query_as_of(table_meta, snapshot_id=None, min_date=None, max_date=None) -> dict\`
   - Resolve \`sid = table_meta["current_snapshot_id"] if snapshot_id is None else snapshot_id\`. Raise \`KeyError\` if \`sid\` is \`None\` or not in \`table_meta["snapshots"]\`.
   - Partition-prune the snapshot's files: a file is scanned iff \`(min_date is None or f["partition_date"] >= min_date) and (max_date is None or f["partition_date"] <= max_date)\`.
   - Return \`{"snapshot_id": sid, "files": sorted_scanned_paths, "files_scanned": int, "files_pruned": int, "total_records": int}\`.

3. \`plan_compaction(table_meta, target_file_bytes=134_217_728, min_files_to_compact=2) -> list[dict]\`
   - Inspect the \`current_snapshot_id\` snapshot's files.
   - Group **small files** (strictly \`size_bytes < target_file_bytes // 2\`) by \`partition_date\`.
   - For every \`partition_date\` having \`len(small_files) >= min_files_to_compact\`, emit:
     \`{"partition_date": pdate, "input_files": sorted_paths, "total_bytes": sum_bytes, "target_output_files": max(1, math.ceil(sum_bytes / target_file_bytes))}\`.
   - Return the list sorted by \`partition_date\` ascending.

4. \`expire_snapshots(table_meta, retain_last=2, older_than_ms=0) -> dict\`
   - Identify snapshots eligible for expiration: \`timestamp_ms < older_than_ms\`.
   - **Safety rules:** NEVER expire \`current_snapshot_id\` and NEVER expire the \`retain_last\` most recent snapshots (ordered by \`(timestamp_ms, snapshot_id)\` descending).
   - Remove expired snapshots from \`table_meta["snapshots"]\`.
   - Compute \`removable_files\`: sorted list of file \`path\`s that appeared in the expired snapshots and are **NOT referenced by ANY remaining retained snapshot** (guaranteeing zero broken concurrent readers!).
   - Return \`{"expired_snapshot_ids": sorted_expired_ids, "removable_files": removable_files}\`.`,
      starter: `import math
from collections import defaultdict


def append_snapshot(
    table_meta: dict,
    new_files: list[dict],
    deleted_paths: set[str] | list[str] | None = None,
    timestamp_ms: int = 0,
    operation: str = "append",
) -> int:
    # TODO: create immutable snapshot carrying forward non-deleted active files + new_files
    return 0


def query_as_of(
    table_meta: dict,
    snapshot_id: int | None = None,
    min_date: str | None = None,
    max_date: str | None = None,
) -> dict:
    # TODO: resolve snapshot (raising KeyError if unknown/expired) and apply partition_date pruning
    return {"snapshot_id": 0, "files": [], "files_scanned": 0, "files_pruned": 0, "total_records": 0}


def plan_compaction(
    table_meta: dict,
    target_file_bytes: int = 134_217_728,
    min_files_to_compact: int = 2,
) -> list[dict]:
    # TODO: identify partitions with >= min_files_to_compact small files (< target_file_bytes // 2)
    return []


def expire_snapshots(
    table_meta: dict,
    retain_last: int = 2,
    older_than_ms: int = 0,
) -> dict:
    # TODO: expire old snapshots while protecting current + retain_last newest,
    # and return ONLY files unreferenced by any retained snapshot
    return {"expired_snapshot_ids": [], "removable_files": []}
`,
      hints: [
        'In `append_snapshot`, copy each carried-forward file dict (`dict(f)`) into a fresh list so prior snapshots remain completely untouched when future snapshots delete or replace files.',
        'In `expire_snapshots`, compute `protected = set()` containing `current_snapshot_id` plus the top `retain_last` snapshots sorted by `(s["timestamp_ms"], s["snapshot_id"])` descending. Only snapshots with `sid not in protected and s["timestamp_ms"] < older_than_ms` are expired.',
        'For safe garbage collection: collect `expired_paths` from expired snapshots and `retained_paths` from all remaining snapshots in `table_meta["snapshots"]`. `removable_files = sorted(expired_paths - retained_paths)`.',
      ],
      solution: `import math
from collections import defaultdict


def append_snapshot(
    table_meta: dict,
    new_files: list[dict],
    deleted_paths: set[str] | list[str] | None = None,
    timestamp_ms: int = 0,
    operation: str = "append",
) -> int:
    parent_id = table_meta.get("current_snapshot_id")
    del_set = set(deleted_paths or [])
    prev_files = table_meta["snapshots"][parent_id]["files"] if parent_id is not None else []
    active_files = [dict(f) for f in prev_files if f["path"] not in del_set]
    active_files.extend(dict(f) for f in new_files)

    snap_id = table_meta["next_snapshot_id"]
    table_meta["next_snapshot_id"] = snap_id + 1
    table_meta["snapshots"][snap_id] = {
        "snapshot_id": snap_id,
        "parent_snapshot_id": parent_id,
        "timestamp_ms": timestamp_ms,
        "operation": operation,
        "files": active_files,
    }
    table_meta["current_snapshot_id"] = snap_id
    return snap_id


def query_as_of(
    table_meta: dict,
    snapshot_id: int | None = None,
    min_date: str | None = None,
    max_date: str | None = None,
) -> dict:
    sid = table_meta.get("current_snapshot_id") if snapshot_id is None else snapshot_id
    if sid is None or sid not in table_meta["snapshots"]:
        raise KeyError(f"Unknown or expired snapshot_id: {sid}")

    snap = table_meta["snapshots"][sid]
    scanned: list[dict] = []
    pruned = 0
    for f in snap["files"]:
        pdate = f["partition_date"]
        if (min_date is not None and pdate < min_date) or (max_date is not None and pdate > max_date):
            pruned += 1
        else:
            scanned.append(f)

    return {
        "snapshot_id": sid,
        "files": sorted(f["path"] for f in scanned),
        "files_scanned": len(scanned),
        "files_pruned": pruned,
        "total_records": sum(f["record_count"] for f in scanned),
    }


def plan_compaction(
    table_meta: dict,
    target_file_bytes: int = 134_217_728,
    min_files_to_compact: int = 2,
) -> list[dict]:
    cur_id = table_meta.get("current_snapshot_id")
    if cur_id is None or cur_id not in table_meta["snapshots"]:
        return []

    small_cutoff = target_file_bytes // 2
    by_part: dict[str, list[dict]] = defaultdict(list)
    for f in table_meta["snapshots"][cur_id]["files"]:
        if f["size_bytes"] < small_cutoff:
            by_part[f["partition_date"]].append(f)

    plans: list[dict] = []
    for pdate in sorted(by_part):
        group = by_part[pdate]
        if len(group) < min_files_to_compact:
            continue
        total_bytes = sum(f["size_bytes"] for f in group)
        plans.append(
            {
                "partition_date": pdate,
                "input_files": sorted(f["path"] for f in group),
                "total_bytes": total_bytes,
                "target_output_files": max(1, math.ceil(total_bytes / target_file_bytes)),
            }
        )
    return plans


def expire_snapshots(
    table_meta: dict,
    retain_last: int = 2,
    older_than_ms: int = 0,
) -> dict:
    snaps = table_meta["snapshots"]
    ordered_desc = sorted(snaps.values(), key=lambda s: (s["timestamp_ms"], s["snapshot_id"]), reverse=True)
    protected: set[int] = {s["snapshot_id"] for s in ordered_desc[: max(0, retain_last)]}
    if table_meta.get("current_snapshot_id") is not None:
        protected.add(table_meta["current_snapshot_id"])

    expired_ids = sorted(
        sid
        for sid, s in snaps.items()
        if sid not in protected and s["timestamp_ms"] < older_than_ms
    )

    expired_paths: set[str] = set()
    for sid in expired_ids:
        for f in snaps[sid]["files"]:
            expired_paths.add(f["path"])
        del snaps[sid]

    retained_paths: set[str] = set()
    for s in snaps.values():
        for f in s["files"]:
            retained_paths.add(f["path"])

    return {
        "expired_snapshot_ids": expired_ids,
        "removable_files": sorted(expired_paths - retained_paths),
    }
`,
      solutionExplanation: `Every Iceberg write creates a new immutable snapshot pointing to surviving data files plus newly written files, leaving old snapshots untouched for exact time travel. \`query_as_of\` skips entire Parquet files using partition metadata before reading a single row. \`plan_compaction\` targets only fragmented partitions with multiple small files, and \`expire_snapshots\` deletes *only* physical files unreferenced by any retained snapshot — explaining both how Iceberg protects active readers and why GDPR erasure must expire pre-delete snapshots before physical files become removable.`,
      tests: [
        {
          name: 'append_snapshot maintains immutable snapshots and supports time travel + partition pruning',
          weight: 3,
          code: `meta = {"current_snapshot_id": None, "next_snapshot_id": 1, "snapshots": {}}
s1 = append_snapshot(meta, [
    {"path": "p1/f1.parquet", "partition_date": "2026-11-01", "record_count": 100, "size_bytes": 10_000_000},
    {"path": "p2/f2.parquet", "partition_date": "2026-11-02", "record_count": 200, "size_bytes": 10_000_000},
], timestamp_ms=1000)
s2 = append_snapshot(meta, [
    {"path": "p1/f3.parquet", "partition_date": "2026-11-01", "record_count": 50, "size_bytes": 5_000_000},
], deleted_paths={"p2/f2.parquet"}, timestamp_ms=2000, operation="overwrite")

q1 = query_as_of(meta, snapshot_id=s1)
assert q1["files"] == ["p1/f1.parquet", "p2/f2.parquet"] and q1["total_records"] == 300
q2_pruned = query_as_of(meta, snapshot_id=s2, min_date="2026-11-01", max_date="2026-11-01")
assert q2_pruned == {"snapshot_id": s2, "files": ["p1/f1.parquet", "p1/f3.parquet"], "files_scanned": 2, "files_pruned": 0, "total_records": 150}
q1_pruned = query_as_of(meta, snapshot_id=s1, min_date="2026-11-02", max_date="2026-11-02")
assert q1_pruned["files_scanned"] == 1 and q1_pruned["files_pruned"] == 1 and q1_pruned["files"] == ["p2/f2.parquet"]`,
        },
        {
          name: 'plan_compaction selects only fragmented partitions and ignores already-healthy large files',
          weight: 3,
          code: `MB = 1024 * 1024
meta = {"current_snapshot_id": None, "next_snapshot_id": 1, "snapshots": {}}
append_snapshot(meta, [
    {"path": "d1/a.parquet", "partition_date": "2026-11-01", "record_count": 10, "size_bytes": 20 * MB},
    {"path": "d1/b.parquet", "partition_date": "2026-11-01", "record_count": 10, "size_bytes": 30 * MB},
    {"path": "d1/c.parquet", "partition_date": "2026-11-01", "record_count": 500, "size_bytes": 100 * MB},
    {"path": "d2/only1.parquet", "partition_date": "2026-11-02", "record_count": 10, "size_bytes": 5 * MB},
    {"path": "d3/x.parquet", "partition_date": "2026-11-03", "record_count": 50, "size_bytes": 60 * MB},
    {"path": "d3/y.parquet", "partition_date": "2026-11-03", "record_count": 50, "size_bytes": 60 * MB},
    {"path": "d3/z.parquet", "partition_date": "2026-11-03", "record_count": 50, "size_bytes": 40 * MB},
], timestamp_ms=1000)
plans = plan_compaction(meta, target_file_bytes=128 * MB, min_files_to_compact=2)
assert plans == [
    {"partition_date": "2026-11-01", "input_files": ["d1/a.parquet", "d1/b.parquet"], "total_bytes": 50 * MB, "target_output_files": 1},
    {"partition_date": "2026-11-03", "input_files": ["d3/x.parquet", "d3/y.parquet", "d3/z.parquet"], "total_bytes": 160 * MB, "target_output_files": 2},
], f"Unexpected compaction plans: {plans}"`,
        },
        {
          name: 'expire_snapshots retains newest snapshots and removes ONLY unreferenced physical files',
          weight: 4,
          code: `meta = {"current_snapshot_id": None, "next_snapshot_id": 1, "snapshots": {}}
s1 = append_snapshot(meta, [
    {"path": "shared.parquet", "partition_date": "2026-11-01", "record_count": 10, "size_bytes": 1000},
    {"path": "gdpr_old.parquet", "partition_date": "2026-11-01", "record_count": 10, "size_bytes": 1000},
], timestamp_ms=1000)
s2 = append_snapshot(meta, [
    {"path": "gdpr_clean.parquet", "partition_date": "2026-11-01", "record_count": 9, "size_bytes": 900},
], deleted_paths={"gdpr_old.parquet"}, timestamp_ms=2000, operation="delete")
s3 = append_snapshot(meta, [
    {"path": "latest.parquet", "partition_date": "2026-11-02", "record_count": 20, "size_bytes": 2000},
], timestamp_ms=3000)

res = expire_snapshots(meta, retain_last=2, older_than_ms=2500)
assert res == {"expired_snapshot_ids": [s1], "removable_files": ["gdpr_old.parquet"]}, f"Got {res}"
assert s1 not in meta["snapshots"] and s2 in meta["snapshots"] and s3 in meta["snapshots"]
try:
    query_as_of(meta, snapshot_id=s1)
    assert False, "Expired snapshot_id must raise KeyError"
except KeyError:
    pass`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 7. production-platform (Phase 9 — Flagship Portfolio Centerpiece)      */
  /* ====================================================================== */
  {
    id: 'production-platform',
    title: 'Production Data Engineering Platform Capstone (End-to-End Portfolio Flagship)',
    level: 'advanced',
    phase: 9,
    tier: 'container',
    datasets: ['ecommerce', 'analytics'],
    problem: `Adapted and deepened from the roadmap's **Converged Enterprise Lakehouse (PRJ-05)** and aligned with **Phase 9's GitHub Portfolio & 5-Minute Interview Defense Blueprint**: **Northstar Commerce** needs a single, unified, production-grade data platform that serves both executive finance reporting and real-time product analytics — without fragile cron scripts, silent schema drift, leaked PII, or tribal knowledge.

Hiring managers reviewing senior/mid-level Data Engineering portfolios look for **one flagship repository** proving you can integrate every layer of a modern data platform cleanly rather than isolated toy scripts.

Your job is to architect, build, test, and document your **flagship \`production-platform\` capstone** uniting:
1. **Dual Ingestion & Data Contracts:** Batch transactional orders + streaming clickstream events validated against declarative YAML contracts with Write-Audit-Publish (WAP) quarantine routing
2. **Event-Driven Orchestration:** Apache Airflow 3.x TaskFlow + \`@asset\` data dependencies (with a lightweight local orchestrator runner for 8 GB laptops)
3. **Governed Medallion Transformations (dbt-core):** Bronze immutable raw → Silver deduplicated & **SHA-256 PII-hashed** → Gold dimensional star schema + masked analyst views
4. **Data Quality & Observability:** Automated contract & dbt tests, quantitative **SLIs/SLOs** (freshness lag, null rate, invalid-row ceiling) persisted to \`platform_slo_audit\`, and **OpenLineage / Marquez** lineage integration
5. **Infrastructure as Code & CI/CD:** Modular Terraform targeting **LocalStack ($0)** first (optional AWS Free Tier with **$5 Budgets alert** & teardown) + **GitHub Actions CI** running \`ruff\`, \`pytest\`, \`dbt parse\`, and \`terraform validate\` on every PR
6. **Production Documentation:** Recruiter-ready 8-section README, Architecture Decision Records (ADRs), 3 AM Incident Runbook, and a crisp **5-minute technical interview defense script**.`,
    objectives: [
      'Synthesize ingestion, orchestration, dbt dimensional modeling, data quality, PII governance, observability/lineage, Terraform IaC, and GitHub Actions CI into one cohesive, reproducible repository',
      'Enforce declarative YAML Data Contracts at ingestion boundaries with Write-Audit-Publish (WAP) circuit breaking and structured quarantine tables',
      'Orchestrate dependent pipelines cleanly with Apache Airflow 3.x `@asset` event-driven scheduling (and maintain a zero-overhead CLI runner for 8 GB Linux laptops)',
      'Protect sensitive customer PII via deterministic SHA-256 hashing in Silver/Gold layers and expose least-privilege analyst views with zero raw PII leakage',
      'Measure and persist quantitative Data SLIs/SLOs (`freshness_minutes`, `invalid_rate`, `valid_row_count`, `slo_status`) alongside OpenLineage column/job lineage metadata',
      'Automate code quality, contract tests, dbt parse/test, and Terraform validation in GitHub Actions CI, and defend architectural trade-offs via ADRs and a 5-minute interview walkthrough',
    ],
    requirements: [
      'Provide a modular `docker-compose.yml` with explicit **Compose profiles**: default `core` profile (`postgres:17-alpine` 384m + `rustfs` 384m <= 800 MB RAM for 8 GB laptops); optional `--profile streaming` (`apache/kafka:4.4.0` 512m); optional `--profile observability` (Marquez / Airflow 3 for 16 GB Mac)',
      'Define declarative data contracts (`contracts/orders_contract.yaml`, `contracts/clicks_contract.yaml`) specifying owner email, schema, PII columns, and quantitative SLO thresholds (`max_freshness_minutes`, `max_invalid_rate`, `min_row_count`)',
      'Build an idempotent ingestion + WAP validator (`src/platform/ingest.py`) that lands raw records into Bronze, quarantines contract violations into `quarantine_*` tables, and blocks Gold promotion if `CRITICAL` SLOs fail',
      'Build a **dbt-core** project (`dbt_project/`) modeling Silver deduplicated + SHA-256 PII-hashed tables, Gold daily KPI marts (`gold_daily_platform_kpis`), and a PII-masked analyst view (`vw_analyst_orders`) with schema tests (`unique`, `not_null`, `accepted_values`, `relationships`)',
      'Author an **Apache Airflow 3.x** asset-centric DAG (`dags/northstar_platform_assets.py`) using `@asset` dependencies (`raw_orders` + `raw_clicks` → `silver_curated` → `gold_marts` → `slo_audit`) plus a zero-Airflow `make run-pipeline` CLI runner executing the exact same DAG functions locally on 8 GB machines',
      'Emit OpenLineage JSON events (to Marquez when running or to `artifacts/lineage_events.jsonl` in lightweight mode) and populate `platform_slo_audit` on every run with `PASS` / `BREACH` status',
      'Include modular Terraform IaC (`infra/main.tf` targeting LocalStack $0 first, with optional AWS $5 Budgets guardrail & `terraform destroy`) and a real GitHub Actions CI pipeline (`.github/workflows/ci.yml`) running `ruff`, `pytest`, `dbt parse`, `terraform fmt -check`, and `terraform validate`',
      'Complete an 8-section recruiter-ready `README.md`, at least 2 Architecture Decision Records (`docs/ADR-001-*.md`, `docs/ADR-002-*.md`), a 3 AM Incident Runbook (`docs/RUNBOOK.md`), and a written 5-minute architectural defense script',
    ],
    architecture: `flowchart TD
    subgraph Ingest["1. Dual Ingestion & Contracts"]
        Batch["Batch Orders\nCSV / Postgres CDC"] --> Gate["Contract & WAP Validator\ncontracts/*.yaml\nQuarantine Bad Rows"]
        Stream["Clickstream Events\nKafka 4.x KRaft / Local Queue"] --> Gate
    end

    subgraph Storage["2. Medallion Lakehouse (Postgres + RustFS / Iceberg)"]
        Gate -->|Valid| Bronze["Bronze Raw Tables\nImmutable Append-Only"]
        Gate -->|Violations| Quar["Quarantine Tables\nError Reason + Audit"]
        Bronze --> Silver["Silver Layer (dbt-core)\nDedup + SHA-256 PII Hash\nZero Raw Emails"]
        Silver --> Gold["Gold Marts + Masked Views\ngold_daily_platform_kpis\nvw_analyst_orders"]
    end

    subgraph Control["3. Orchestration, Quality, Lineage & IaC"]
        Orch["Airflow 3 @asset DAG\n(or Lightweight CLI Runner)"] -.->|Schedules| Gate
        Orch -.->|Triggers| Silver
        SLO["SLO Telemetry & OpenLineage\nplatform_slo_audit + Marquez"] <--> Gold
        CI["GitHub Actions CI + Terraform IaC\nruff + pytest + dbt + LocalStack/AWS"] -.->|Deploys & Gates| Storage
    end`,
    technologies: [
      'Python 3.12+ & uv',
      'PostgreSQL 17 & RustFS',
      'dbt-core',
      'Apache Airflow 3.x (@asset)',
      'Apache Kafka 4.x KRaft (Optional Profile)',
      'OpenLineage / Marquez',
      'Terraform (LocalStack-First + AWS Budget Guard)',
      'GitHub Actions CI/CD',
      'Docker Compose Profiles',
      'pytest & ruff',
    ],
    starterFiles: {
      'README.md': `# Northstar Commerce — Production Data Engineering Platform

[![CI](https://github.com/YOUR_USERNAME/production-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/YOUR_USERNAME/production-platform/actions/workflows/ci.yml)

End-to-end, local-first & cloud-ready Data Engineering platform unifying batch order ingestion, clickstream analytics, Airflow 3 \`@asset\` orchestration, dbt Medallion transformations, SHA-256 PII governance, quantitative SLO telemetry, OpenLineage tracking, Terraform IaC, and GitHub Actions CI.

## 1. Architecture
> TODO: Embed your verified Mermaid diagram and link \`docs/ADR-001-lakehouse-convergence.md\`.

## 2. Quickstart (macOS Apple Silicon & Linux)

### Core Lightweight Mode (8 GB Ryzen 3 Linux & Fast Local Dev — <= 800 MB RAM)
\`\`\`bash
# Starts ONLY Postgres 17 (384m) + RustFS (384m)
docker compose up -d
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"

# Run full ingestion -> WAP contracts -> dbt Silver/Gold -> SLO audit -> OpenLineage JSONL
make run-pipeline
make test
\`\`\`

### Full Platform Mode (16 GB MacBook Air M5 — Adds Kafka KRaft + Observability Profiles)
\`\`\`bash
docker compose --profile streaming --profile observability up -d
make run-pipeline
\`\`\`

## 3. Cloud IaC & Cost Safety (LocalStack $0 First → Optional AWS)
- Run \`make tf-validate\` in CI and locally against LocalStack at **$0**.
- Before any real AWS deployment, deploy the **$5 AWS Budgets alert**, verify least-privilege IAM, and run \`terraform destroy\` immediately after validation.

## 4. Measured Benchmarks & SLO Results
> TODO: Fill in your measured end-to-end runtime, row counts, quarantine counts, CI duration, and \`platform_slo_audit\` output.

## 5. 5-Minute Interview Architectural Defense Script
> TODO: Outline your 5-minute walkthrough: (1) Business problem & SLOs, (2) Medallion + PII governance, (3) Failure handling (WAP + idempotent retries + 3 AM runbook), (4) Scale/cost trade-offs, (5) What you'd evolve at 100x scale.
`,
      'docker-compose.yml': `services:
  postgres:
    image: postgres:17-alpine
    container_name: northstar-postgres
    mem_limit: 384m
    environment:
      POSTGRES_USER: northstar
      POSTGRES_PASSWORD: northstar_dev_password
      POSTGRES_DB: northstar_platform
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U northstar -d northstar_platform"]
      interval: 5s
      timeout: 5s
      retries: 5
    volumes:
      - northstar_pg:/var/lib/postgresql/data

  rustfs:
    image: rustfs/rustfs:1.0.7        # pinned; amd64 + arm64 verified on Docker Hub, 2026-12-03
    container_name: northstar-rustfs
    mem_limit: 384m
    environment:
      RUSTFS_VOLUMES: /data
      RUSTFS_ADDRESS: 0.0.0.0:9000
      RUSTFS_CONSOLE_ENABLE: "true"
      RUSTFS_CONSOLE_ADDRESS: 0.0.0.0:9001
      RUSTFS_ACCESS_KEY: rustfsadmin   # practice credentials only
      RUSTFS_SECRET_KEY: rustfsadmin
    ports:
      - "127.0.0.1:9000:9000"          # S3 API
      - "127.0.0.1:9001:9001"          # console: http://localhost:9001/rustfs/console/
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://127.0.0.1:9000/health/ready"]
      interval: 5s
      timeout: 5s
      retries: 10
      start_period: 10s
    volumes:
      - northstar_rustfs:/data

  kafka:
    image: apache/kafka:4.4.0
    container_name: northstar-kafka
    profiles: ["streaming"]
    mem_limit: 512m
    ports:
      - "9092:9092"
    environment:
      KAFKA_NODE_ID: 1
      KAFKA_PROCESS_ROLES: broker,controller
      KAFKA_LISTENERS: PLAINTEXT://:9092,CONTROLLER://:9093
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://localhost:9092
      KAFKA_CONTROLLER_LISTENER_NAMES: CONTROLLER
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT
      KAFKA_CONTROLLER_QUORUM_VOTERS: 1@localhost:9093
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_HEAP_OPTS: "-Xmx320m -Xms192m"

volumes:
  northstar_pg:
  northstar_rustfs:
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "northstar-platform"
version = "0.1.0"
description = "Production Data Engineering Platform Capstone"
requires-python = ">=3.12"
dependencies = [
  "psycopg[binary]>=3.2",
  "pyyaml>=6.0",
  "dbt-postgres>=1.8",
]

[project.optional-dependencies]
dev = [
  "pytest>=8.0",
  "ruff>=0.6",
]

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
`,
      Makefile: `DATABASE_URL ?= postgresql://northstar:northstar_dev_password@localhost:5432/northstar_platform

.PHONY: up-core up-full down run-pipeline dbt-run tf-validate test lint ci

up-core:
	docker compose up -d

up-full:
	docker compose --profile streaming up -d

down:
	docker compose --profile streaming down -v

run-pipeline:
	DATABASE_URL="$(DATABASE_URL)" .venv/bin/python -m platform_app.runner

dbt-run:
	cd dbt_project && ../.venv/bin/dbt build --profiles-dir .

tf-validate:
	terraform fmt -check -recursive infra/
	cd infra && terraform init -backend=false && terraform validate

test:
	.venv/bin/pytest -v

lint:
	.venv/bin/ruff check src dags tests

ci: lint test tf-validate
`,
      'contracts/orders_contract.yaml': `dataset: northstar.raw_orders
version: "1.0.0"
owner: data-platform@northstar.example
slo:
  max_freshness_minutes: 60
  max_invalid_rate: 0.10
  min_row_count: 1
pii_columns:
  - customer_email
pii_policy:
  silver_transform: sha256_lower_trim
  expose_raw_in_gold: false
schema:
  - name: order_id
    type: string
    required: true
    unique_in_silver: true
  - name: customer_email
    type: string
    required: true
    pii: true
  - name: country
    type: string
    required: true
  - name: status
    type: string
    allowed: [placed, shipped, delivered, cancelled, returned]
  - name: amount_usd
    type: numeric
    min_exclusive: 0
  - name: updated_at
    type: timestamptz
    required: true
`,
      'dbt_project/dbt_project.yml': `name: northstar_marts
version: "1.0.0"
config-version: 2
profile: northstar_postgres

model-paths: ["models"]
test-paths: ["tests"]

models:
  northstar_marts:
    silver:
      +materialized: table
    gold:
      +materialized: table
`,
      'dbt_project/models/gold/gold_daily_platform_kpis.sql': `-- TODO: Build Gold daily platform KPI mart combining deduplicated & PII-hashed silver_orders
-- with deduplicated silver_clicks by metric_date:
-- (metric_date, valid_orders, unique_buyers, gross_revenue_usd, unique_clickers, buyer_click_conversion_pct)
SELECT current_date AS metric_date, 0 AS valid_orders
`,
      'dags/northstar_platform_assets.py': `"""Apache Airflow 3.x @asset data-driven orchestration definition."""
from __future__ import annotations

# NOTE: Imports gracefully degrade when running in lightweight non-Airflow CLI mode on 8 GB laptops.
try:
    from airflow.sdk import asset
except ImportError:  # pragma: no cover - lightweight local CLI fallback
    def asset(*args, **kwargs):  # type: ignore[misc]
        def _decorator(fn):
            return fn
        return _decorator


@asset(schedule="@hourly", uri="postgres://northstar/bronze/raw_orders")
def bronze_orders_asset() -> dict:
    """Ingest raw orders, validate YAML contract, and route violations to quarantine_orders."""
    # TODO: call platform_app.ingest.ingest_orders()
    raise NotImplementedError("Wire ingest_orders")


@asset(schedule=[bronze_orders_asset], uri="postgres://northstar/gold/daily_platform_kpis")
def gold_platform_marts_asset() -> dict:
    """Run dbt Silver/Gold models, verify masked analyst view, emit OpenLineage, and log SLO audit."""
    # TODO: run dbt build + platform_app.observability.record_slo_audit() + emit OpenLineage event
    raise NotImplementedError("Wire dbt build and SLO observability")
`,
      'src/platform_app/__init__.py': `"""Northstar Commerce production data platform runtime."""
`,
      'src/platform_app/runner.py': `"""Lightweight CLI orchestrator executing the platform DAG steps without requiring Airflow RAM."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path


def emit_openlineage_event(job_name: str, inputs: list[str], outputs: list[str], state: str = "COMPLETE") -> Path:
    """Append a standards-compliant OpenLineage RunEvent JSON record to artifacts/lineage_events.jsonl."""
    Path("artifacts").mkdir(exist_ok=True)
    event = {
        "eventType": state,
        "eventTime": datetime.now(timezone.utc).isoformat(),
        "job": {"namespace": "northstar.platform", "name": job_name},
        "inputs": [{"namespace": "postgres://northstar", "name": i} for i in inputs],
        "outputs": [{"namespace": "postgres://northstar", "name": o} for o in outputs],
    }
    out_file = Path("artifacts/lineage_events.jsonl")
    with open(out_file, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(event) + "\\n")
    return out_file


def main() -> int:
    # TODO: Orchestrate ingest -> contract WAP gate -> dbt Silver/Gold -> SLO audit -> OpenLineage emission
    raise NotImplementedError("Implement lightweight end-to-end platform runner")


if __name__ == "__main__":
    raise SystemExit(main())
`,
      'infra/main.tf': `terraform {
  required_version = ">= 1.8.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.70"
    }
  }
}

variable "use_localstack" {
  type    = bool
  default = true
}

variable "project_prefix" {
  type    = string
  default = "northstar-platform"
}

provider "aws" {
  region                      = "us-east-1"
  access_key                  = var.use_localstack ? "test" : null
  secret_key                  = var.use_localstack ? "test" : null
  skip_credentials_validation = var.use_localstack
  skip_metadata_api_check     = var.use_localstack
  skip_requesting_account_id  = var.use_localstack
  s3_use_path_style           = var.use_localstack
}

resource "aws_s3_bucket" "lakehouse" {
  bucket        = "\${var.project_prefix}-lakehouse"
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "lakehouse" {
  bucket                  = aws_s3_bucket.lakehouse.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# TODO: Add least-privilege IAM role, S3 encryption/versioning/lifecycle, and $5 AWS Budgets module for AWS mode
`,
      '.github/workflows/ci.yml': `name: Platform CI

on:
  push:
    branches: [main]
  pull_request:

jobs:
  quality-gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-python@v7
        with:
          python-version: "3.12"
      - name: Install dependencies
        run: pip install -e ".[dev]"
      - name: Lint with ruff
        run: ruff check src dags tests
      - name: Run unit & contract tests
        run: pytest -v
      - uses: hashicorp/setup-terraform@v4
        with:
          terraform_version: "1.17.3"
      - name: Validate Terraform IaC
        run: |
          terraform fmt -check -recursive infra/
          cd infra && terraform init -backend=false && terraform validate
`,
      'docs/ADR-001-lakehouse-convergence.md': `# ADR-001: Converged Lakehouse & Profiled Local-First Architecture

- **Status:** Accepted
- **Date:** 2026-11-15

## Context
TODO: Explain why Northstar Commerce converged batch orders and clickstream analytics onto a single Medallion data model with declarative contracts and Compose profiles rather than maintaining disconnected Lambda pipelines.

## Decision
TODO: Document your storage, orchestration (@asset), PII hashing (SHA-256), and FinOps decisions.

## Consequences & Trade-Offs
TODO: List concrete operational trade-offs and what changes at 100x scale.
`,
      'docs/RUNBOOK.md': `# Northstar Commerce — 3 AM Incident Runbook

## Playbook 1: SLO Freshness Breach (\`freshness_minutes > 60\`)
- TODO: Triage steps (check upstream watermark, Airflow/runner logs, backfill command)

## Playbook 2: Invalid Row Spike (\`invalid_rate > 0.10\` — WAP Circuit Breaker Tripped)
- TODO: Inspect \`quarantine_orders\`, notify contract owner, fix/replay idempotently

## Playbook 3: Duplicate Rows or Late-Arriving Order Updates
- TODO: Prove safe bounded backfill procedure without duplicating Gold revenue
`,
      'tests/test_platform_contracts.py': `"""Starter tests verifying data contracts and OpenLineage emission."""
from pathlib import Path
import yaml


def test_orders_contract_has_slo_and_pii_policy() -> None:
    contract = yaml.safe_load(Path("contracts/orders_contract.yaml").read_text(encoding="utf-8"))
    assert contract["owner"]
    assert contract["slo"]["max_freshness_minutes"] > 0
    assert contract["pii_policy"]["expose_raw_in_gold"] is False
    # TODO: add end-to-end tests for quarantine routing, SHA-256 PII masking, SLO breach detection, and idempotency
`,
    },
    tasks: [
      {
        title: 'Start the core Compose stack and validate YAML data contracts',
        md: `Run \`make up-core\` (Postgres + RustFS under 800 MB RAM) and verify \`make test\` passes the starter contract test. Add \`contracts/clicks_contract.yaml\` mirroring \`contracts/orders_contract.yaml\` with explicit owner, schema, PII policy, and freshness/quality SLO thresholds.`,
      },
      {
        title: 'Implement idempotent dual ingestion with Write-Audit-Publish quarantine',
        md: `Build \`src/platform_app/ingest.py\` to ingest batch orders and clickstream records into Bronze landing tables, enforce the YAML contracts, route violating rows (negative/zero amounts, missing emails, invalid statuses) into \`quarantine_orders\` with structured rejection reasons, and halt Gold promotion when \`invalid_rate > max_invalid_rate\`.`,
      },
      {
        title: 'Build dbt Silver models with deduplication and deterministic SHA-256 PII hashing',
        md: `Create dbt Silver models (\`silver_orders\`, \`silver_clicks\`) that deduplicate by primary key keeping the latest \`updated_at\` and hash every customer email deterministically via \`encode(sha256(convert_to(lower(trim(customer_email)), 'UTF8')), 'hex')\`. Raw email addresses must **never** appear in Silver or Gold tables.`,
      },
      {
        title: 'Build Gold KPI marts and least-privilege masked analyst views',
        md: `Complete \`dbt_project/models/gold/gold_daily_platform_kpis.sql\` joining \`silver_orders\` and deduplicated \`silver_clicks\` on the SHA-256 customer hash to compute daily \`valid_orders\`, \`unique_buyers\`, \`gross_revenue_usd\`, \`unique_clickers\`, and \`buyer_click_conversion_pct\`. Expose \`vw_analyst_orders\` containing zero raw PII columns and cover every model with dbt \`unique\`, \`not_null\`, and \`accepted_values\` tests.`,
      },
      {
        title: 'Wire Airflow 3 @asset orchestration + lightweight local CLI runner',
        md: `Complete \`dags/northstar_platform_assets.py\` defining event-driven \`@asset\` lineage dependencies, and wire \`src/platform_app/runner.py\` so \`make run-pipeline\` executes the exact same Python functions sequentially with zero Airflow webserver overhead on 8 GB laptops.`,
      },
      {
        title: 'Implement quantitative SLO telemetry and OpenLineage event emission',
        md: `Persist every pipeline run's SLIs into \`platform_slo_audit\` (\`pipeline_name\`, \`run_ts\`, \`valid_row_count\`, \`quarantined_row_count\`, \`invalid_rate\`, \`freshness_minutes\`, \`slo_status\`) evaluating \`PASS\` vs. \`BREACH\` against \`contracts/orders_contract.yaml\`. Emit OpenLineage \`START\` / \`COMPLETE\` / \`FAIL\` events to Marquez (optional profile) or \`artifacts/lineage_events.jsonl\`.`,
      },
      {
        title: 'Harden Terraform IaC and verify GitHub Actions CI green badge',
        md: `Complete \`infra/main.tf\` with S3 encryption/versioning/lifecycle, least-privilege IAM, and a conditional **$5 AWS Budgets** module. Push to GitHub (or run \`make ci\` locally) and confirm \`.github/workflows/ci.yml\` passes \`ruff\`, \`pytest\`, \`dbt parse\`, \`terraform fmt -check\`, and \`terraform validate\` cleanly.`,
      },
      {
        title: 'Write ADRs, 3 AM Incident Runbook, and 5-Minute Interview Defense Script',
        md: `Complete \`docs/ADR-001-lakehouse-convergence.md\`, add \`docs/ADR-002-pii-governance-and-slos.md\`, flesh out all three playbooks in \`docs/RUNBOOK.md\`, and polish your 8-section \`README.md\` with measured local benchmarks and a rehearsed 5-minute architectural defense walkthrough.`,
      },
      {
        title: 'Pass the in-browser End-to-End Governance, PII Masking & SLO Gate autograde',
        md: `Complete the live PGlite SQL autograde below proving your quarantine routing, deterministic SHA-256 PII hashing, cross-stream Gold KPI join, PII-free analyst view, and quantitative SLO \`PASS\`/\`BREACH\` audit table all work end-to-end.`,
      },
    ],
    testing: [
      'Contract & WAP tests verifying violating batches quarantine bad rows and trigger circuit-breaker alerts when `invalid_rate` breaches SLA',
      'PII governance test asserting raw email strings (`@`) never appear in `silver_orders`, `gold_daily_platform_kpis`, or `vw_analyst_orders`',
      'Idempotency test running `make run-pipeline` twice and asserting identical Gold KPIs and zero duplicate `order_id`s',
      'dbt test suite (`unique`, `not_null`, `accepted_values`) + `dbt parse` passing with zero warnings',
      'Terraform `fmt -check` + `validate` and GitHub Actions CI workflow green on clean checkout',
      'In-browser PGlite SQL autograde passes 100% of checks',
    ],
    expectedOutputs: [
      'Portfolio-ready public GitHub repository with green CI badge and one-command local startup (`make up-core && make run-pipeline`)',
      'Declarative YAML data contracts (`orders_contract.yaml`, `clicks_contract.yaml`) enforced at ingestion',
      'Tested dbt Medallion project (`silver_*`, `gold_daily_platform_kpis`, `vw_analyst_orders`) with deterministic SHA-256 PII masking',
      'Populated `platform_slo_audit` telemetry table and OpenLineage event log (`artifacts/lineage_events.jsonl` or Marquez UI)',
      'Modular Terraform IaC passing `fmt` and `validate` (LocalStack-first + AWS $5 budget guardrail)',
      'Completed 8-section `README.md`, 2 ADRs, 3 AM Incident Runbook, and 5-minute interview defense script',
    ],
    rubric: [
      { criterion: 'Modular Docker Compose profiles boot cleanly (<= 800 MB core profile on 8 GB laptop) with idempotent one-command runner', points: 10 },
      { criterion: 'Declarative YAML data contracts enforce schema/range checks, quarantine violations, and trip WAP circuit breakers', points: 15 },
      { criterion: 'dbt Medallion models deduplicate cleanly, hash PII via SHA-256, and expose PII-free vw_analyst_orders + Gold KPIs', points: 20 },
      { criterion: 'Airflow 3 @asset DAG + quantitative platform_slo_audit + OpenLineage lineage emission work end-to-end', points: 15 },
      { criterion: 'Terraform IaC (LocalStack-first + $5 AWS budget guardrail) and GitHub Actions CI (ruff, pytest, dbt, tf validate) pass cleanly', points: 15 },
      { criterion: 'Portfolio README, 2 ADRs, 3 AM Incident Runbook, and 5-minute interview defense script are thorough and quantified', points: 10 },
      { criterion: 'In-browser PostgreSQL capstone autograde and local test suite pass 100%', points: 15 },
    ],
    stretch: [
      'Run the full `--profile streaming --profile observability` stack on a 16 GB machine with live Kafka 4.x KRaft clickstream ingestion and live Marquez column-level lineage graphs',
      'Add PostgreSQL Row-Level Security (RLS) policies on `vw_analyst_orders` so regional analysts (`role_eu`, `role_us`) can only see orders from their assigned countries',
      'Add a GitHub Actions release/deploy workflow running `terraform plan` on PRs and posting the formatted cost/diff summary as a PR comment',
      'Record a tight 5-minute Loom/YouTube architectural walkthrough demoing live CI, lineage, failure recovery, and scale trade-offs and link it at the top of `README.md`',
    ],
    hardware: 'Architected with **Docker Compose Profiles** so hardware never blocks you: on the **8 GB Ryzen 3 3250U Linux laptop**, run the default `core` profile (`postgres:17-alpine` 384m + `rustfs` 384m = **768 MB total**) paired with the lightweight Python runner (`make run-pipeline`) and JSONL OpenLineage emission — zero Airflow/Kafka/Marquez RAM bloat. On the **16 GB MacBook Air M5**, enable `--profile streaming` and optionally add Marquez/Airflow 3 containers for the full enterprise experience.',
    autograde: {
      kind: 'sql',
      id: 'prj-production-platform-check',
      title: 'Converged Platform Medallion Pipeline, SHA-256 PII Masking & SLO Audit Gate',
      difficulty: 'advanced',
      tags: ['capstone', 'medallion', 'pii-hashing', 'data-quality', 'slo', 'governance'],
      xp: 300,
      datasets: [],
      setup: `
CREATE TABLE raw_orders (
  batch_row_id   integer PRIMARY KEY,
  order_id       text NOT NULL,
  customer_email text,
  country        text NOT NULL,
  status         text NOT NULL,
  amount_usd     numeric(10,2) NOT NULL,
  updated_at     timestamptz NOT NULL
);

-- Includes:
-- 1) Duplicate order update for ord-1 (10:00Z placed -> 10:20Z delivered, mixed-case email with spaces)
-- 2) Valid order ord-2 (10:15Z)
-- 3) Valid order ord-3 on next day (2026-11-11 09:30Z)
-- 4) Invalid negative amount ord-bad-1 -> MUST quarantine!
-- 5) Invalid NULL customer_email ord-bad-2 -> MUST quarantine!
INSERT INTO raw_orders VALUES
  (1, 'ord-1',     '  Alice@Northstar.IO ', 'US', 'placed',     80.00, '2026-11-10T10:00:00Z'),
  (2, 'ord-1',     'alice@northstar.io',    'US', 'delivered',  80.00, '2026-11-10T10:20:00Z'),
  (3, 'ord-2',     'Bob@Northstar.IO',      'DE', 'shipped',   120.00, '2026-11-10T10:15:00Z'),
  (4, 'ord-3',     'ALICE@northstar.io',    'US', 'delivered',  50.00, '2026-11-11T09:30:00Z'),
  (5, 'ord-bad-1', 'eve@northstar.io',      'US', 'placed',    -25.00, '2026-11-10T10:05:00Z'),
  (6, 'ord-bad-2', NULL,                    'GB', 'placed',     40.00, '2026-11-10T10:10:00Z');

CREATE TABLE raw_clicks (
  click_id       text PRIMARY KEY,
  customer_email text NOT NULL,
  clicked_at     timestamptz NOT NULL,
  page           text NOT NULL
);

-- Day 2026-11-10: alice (2 clicks), bob (1 click), carol (1 click), dave (1 click) -> 4 unique clickers, 2 buyers -> 50.00%
-- Day 2026-11-11: alice (1 click), carol (1 click) -> 2 unique clickers, 1 buyer -> 50.00%
INSERT INTO raw_clicks VALUES
  ('c1', 'ALICE@northstar.io ', '2026-11-10T09:50:00Z', '/product/1'),
  ('c2', 'alice@northstar.io',  '2026-11-10T09:55:00Z', '/checkout'),
  ('c3', 'bob@northstar.io',    '2026-11-10T10:05:00Z', '/product/2'),
  ('c4', 'carol@northstar.io',  '2026-11-10T11:00:00Z', '/home'),
  ('c5', 'dave@northstar.io',   '2026-11-10T12:00:00Z', '/home'),
  ('c6', 'alice@northstar.io',  '2026-11-11T09:15:00Z', '/checkout'),
  ('c7', 'carol@northstar.io',  '2026-11-11T09:40:00Z', '/product/3');

CREATE TABLE slo_contracts (
  pipeline_name         text PRIMARY KEY,
  evaluated_at          timestamptz NOT NULL,
  max_freshness_minutes integer NOT NULL,
  max_invalid_rate      numeric(5,4) NOT NULL,
  min_valid_rows        integer NOT NULL
);

INSERT INTO slo_contracts VALUES
  ('northstar_orders', '2026-11-11T10:00:00Z', 60, 0.2500, 3);
`,
      prompt: `Implement the converged **Northstar Commerce** platform SQL pipeline end-to-end over \`raw_orders\`, \`raw_clicks\`, and \`slo_contracts\`:

1. **Quarantine Table (\`quarantine_orders\`):** Create table \`quarantine_orders(batch_row_id, order_id, rejection_reason)\` containing every row from \`raw_orders\` where \`customer_email IS NULL OR trim(customer_email) = '' OR amount_usd <= 0\`, with a non-empty \`rejection_reason\`.
2. **Silver Deduplicated & PII-Hashed Orders (\`silver_orders\`):** Create table \`silver_orders(order_id, order_date, customer_email_hash, country, status, amount_usd, updated_at)\` from valid rows of \`raw_orders\`:
   - Deduplicate by \`order_id\` keeping the row with the latest \`updated_at\` (tie-break highest \`batch_row_id\`).
   - Hash PII deterministically using PostgreSQL's built-in SHA-256: \`encode(sha256(convert_to(lower(trim(customer_email)), 'UTF8')), 'hex') AS customer_email_hash\`. Do **not** include raw \`customer_email\`!
   - Compute \`order_date = (updated_at AT TIME ZONE 'UTC')::date\`.
3. **Least-Privilege Analyst View (\`vw_analyst_orders\`):** Create view \`vw_analyst_orders\` exposing \`(order_id, order_date, customer_email_hash, country, status, amount_usd)\` from \`silver_orders\`.
4. **Gold Converged Daily KPI Mart (\`gold_daily_platform_kpis\`):** Hash \`raw_clicks.customer_email\` using the exact same \`encode(sha256(convert_to(lower(trim(customer_email)), 'UTF8')), 'hex')\` formula and aggregate per UTC \`metric_date\` across both streams:
   - \`metric_date\`, \`valid_orders\`, \`unique_buyers\`, \`gross_revenue_usd\`, \`unique_clickers\`, and \`buyer_click_conversion_pct = ROUND(100.0 * unique_buyers / NULLIF(unique_clickers, 0), 2)\`.
5. **SLO Telemetry Table (\`platform_slo_audit\`):** Create table \`platform_slo_audit\` containing one audit row for \`'northstar_orders'\` joined to \`slo_contracts\` with:
   - \`pipeline_name\`, \`valid_row_count\` (rows in \`silver_orders\`), \`quarantined_row_count\` (rows in \`quarantine_orders\`), \`invalid_rate = ROUND(quarantined_row_count::numeric / NULLIF((SELECT count(*) FROM raw_orders), 0), 4)\`,
   - \`freshness_minutes = ROUND(EXTRACT(EPOCH FROM (c.evaluated_at - MAX(s.updated_at))) / 60.0, 2)\`,
   - \`slo_status\` — \`'PASS'\` if \`freshness_minutes <= c.max_freshness_minutes AND invalid_rate <= c.max_invalid_rate AND valid_row_count >= c.min_valid_rows\`, else \`'BREACH'\` (note: here 2/6 = \`0.3333 > 0.2500\`, so your gate MUST detect \`'BREACH'\`!).
6. Finish with \`SELECT metric_date, valid_orders, unique_buyers, gross_revenue_usd, unique_clickers, buyer_click_conversion_pct FROM gold_daily_platform_kpis ORDER BY metric_date;\`.`,
      starter: `-- 1. Quarantine invalid raw_orders (NULL/blank email or amount_usd <= 0)
-- CREATE TABLE quarantine_orders AS ...;

-- 2. Build deduplicated, SHA-256 PII-hashed silver_orders (NO raw customer_email column!)
-- CREATE TABLE silver_orders AS ...;

-- 3. Create PII-free analyst view vw_analyst_orders
-- CREATE VIEW vw_analyst_orders AS ...;

-- 4. Build converged gold_daily_platform_kpis joining silver_orders & hashed clicks by metric_date
-- CREATE TABLE gold_daily_platform_kpis AS ...;

-- 5. Build platform_slo_audit evaluating freshness_minutes, invalid_rate, and PASS/BREACH
-- CREATE TABLE platform_slo_audit AS ...;

-- 6. Return final Gold daily KPI mart
SELECT DATE '2026-11-10' AS metric_date, 0::bigint AS valid_orders, 0::bigint AS unique_buyers, 0.00::numeric AS gross_revenue_usd, 0::bigint AS unique_clickers, 0.00::numeric AS buyer_click_conversion_pct;
`,
      hints: [
        'Use `encode(sha256(convert_to(lower(trim(customer_email)), \'UTF8\')), \'hex\')` on both orders and clicks so `\'  Alice@Northstar.IO \'` and `\'ALICE@northstar.io\'` hash to the exact same 64-char hex surrogate without exposing raw PII.',
        'Aggregate `silver_orders` by `order_date` in one CTE and hashed `raw_clicks` by `(clicked_at AT TIME ZONE \'UTC\')::date` in a second CTE, then `FULL OUTER JOIN` on `metric_date` so you never create a many-to-many join fan-out!',
        'In `platform_slo_audit`, compute `invalid_rate` against total `raw_orders` rows (`2 / 6 = 0.3333`) and compare against `slo_contracts.max_invalid_rate` (`0.2500`) — because `0.3333 > 0.2500`, `slo_status` evaluates to `\'BREACH\'` even though `freshness_minutes` (30.00) is within the 60-minute limit!',
      ],
      solution: `CREATE TABLE quarantine_orders AS
SELECT
  batch_row_id,
  order_id,
  CASE
    WHEN customer_email IS NULL OR trim(customer_email) = '' THEN 'missing_customer_email'
    WHEN amount_usd <= 0 THEN 'non_positive_amount'
    ELSE 'contract_violation'
  END AS rejection_reason
FROM raw_orders
WHERE customer_email IS NULL
   OR trim(customer_email) = ''
   OR amount_usd <= 0;

CREATE TABLE silver_orders AS
WITH ranked AS (
  SELECT
    order_id,
    (updated_at AT TIME ZONE 'UTC')::date AS order_date,
    encode(sha256(convert_to(lower(trim(customer_email)), 'UTF8')), 'hex') AS customer_email_hash,
    country,
    status,
    amount_usd,
    updated_at,
    ROW_NUMBER() OVER (
      PARTITION BY order_id
      ORDER BY updated_at DESC, batch_row_id DESC
    ) AS rn
  FROM raw_orders
  WHERE customer_email IS NOT NULL
    AND trim(customer_email) <> ''
    AND amount_usd > 0
)
SELECT order_id, order_date, customer_email_hash, country, status, amount_usd, updated_at
FROM ranked
WHERE rn = 1;

CREATE VIEW vw_analyst_orders AS
SELECT
  order_id,
  order_date,
  customer_email_hash,
  country,
  status,
  amount_usd
FROM silver_orders;

CREATE TABLE gold_daily_platform_kpis AS
WITH daily_orders AS (
  SELECT
    order_date AS metric_date,
    COUNT(*) AS valid_orders,
    COUNT(DISTINCT customer_email_hash) AS unique_buyers,
    ROUND(SUM(amount_usd), 2) AS gross_revenue_usd
  FROM silver_orders
  GROUP BY order_date
),
daily_clicks AS (
  SELECT
    (clicked_at AT TIME ZONE 'UTC')::date AS metric_date,
    COUNT(DISTINCT encode(sha256(convert_to(lower(trim(customer_email)), 'UTF8')), 'hex')) AS unique_clickers
  FROM raw_clicks
  GROUP BY (clicked_at AT TIME ZONE 'UTC')::date
)
SELECT
  COALESCE(o.metric_date, c.metric_date) AS metric_date,
  COALESCE(o.valid_orders, 0) AS valid_orders,
  COALESCE(o.unique_buyers, 0) AS unique_buyers,
  COALESCE(o.gross_revenue_usd, 0.00)::numeric(12,2) AS gross_revenue_usd,
  COALESCE(c.unique_clickers, 0) AS unique_clickers,
  ROUND(100.0 * COALESCE(o.unique_buyers, 0) / NULLIF(COALESCE(c.unique_clickers, 0), 0), 2) AS buyer_click_conversion_pct
FROM daily_orders o
FULL OUTER JOIN daily_clicks c ON c.metric_date = o.metric_date;

CREATE TABLE platform_slo_audit AS
WITH metrics AS (
  SELECT
    c.pipeline_name,
    (SELECT count(*) FROM silver_orders) AS valid_row_count,
    (SELECT count(*) FROM quarantine_orders) AS quarantined_row_count,
    ROUND(
      (SELECT count(*) FROM quarantine_orders)::numeric
        / NULLIF((SELECT count(*) FROM raw_orders), 0),
      4
    ) AS invalid_rate,
    ROUND(
      EXTRACT(EPOCH FROM (c.evaluated_at - (SELECT MAX(updated_at) FROM silver_orders))) / 60.0,
      2
    ) AS freshness_minutes,
    c.max_freshness_minutes,
    c.max_invalid_rate,
    c.min_valid_rows
  FROM slo_contracts c
  WHERE c.pipeline_name = 'northstar_orders'
)
SELECT
  pipeline_name,
  valid_row_count,
  quarantined_row_count,
  invalid_rate,
  freshness_minutes,
  CASE
    WHEN freshness_minutes <= max_freshness_minutes
     AND invalid_rate <= max_invalid_rate
     AND valid_row_count >= min_valid_rows
    THEN 'PASS'
    ELSE 'BREACH'
  END AS slo_status
FROM metrics;

SELECT
  metric_date,
  valid_orders,
  unique_buyers,
  gross_revenue_usd,
  unique_clickers,
  buyer_click_conversion_pct
FROM gold_daily_platform_kpis
ORDER BY metric_date;
`,
      solutionExplanation: `This capstone SQL unites every platform pillar: bad rows (\`ord-bad-1\`, \`ord-bad-2\`) isolate cleanly in \`quarantine_orders\`; \`silver_orders\` deduplicates \`ord-1\` to its latest \`delivered\` version and replaces raw PII emails with deterministic SHA-256 hashes (allowing cross-stream joins against \`raw_clicks\` without exposing raw PII anywhere in Silver, Gold, or \`vw_analyst_orders\`); pre-aggregating daily orders and daily clicks separately before joining avoids fan-out; and \`platform_slo_audit\` automatically trips \`'BREACH'\` because the 33.33% invalid rate exceeds the contract's 25% ceiling.`,
      checks: [
        {
          type: 'assert',
          name: 'quarantine_orders isolates both invalid rows (ord-bad-1 and ord-bad-2) with reasons',
          weight: 2,
          query: `SELECT count(*) = 2
             AND EXISTS (SELECT 1 FROM quarantine_orders WHERE order_id = 'ord-bad-1' AND length(trim(rejection_reason)) > 0)
             AND EXISTS (SELECT 1 FROM quarantine_orders WHERE order_id = 'ord-bad-2' AND length(trim(rejection_reason)) > 0)
             FROM quarantine_orders`,
        },
        {
          type: 'assert',
          name: 'silver_orders deduplicates ord-1 to delivered, hashes emails via SHA-256, and contains zero raw PII columns',
          weight: 3,
          query: `SELECT (SELECT count(*) FROM silver_orders) = 3
             AND EXISTS (
               SELECT 1 FROM silver_orders
               WHERE order_id = 'ord-1'
                 AND status = 'delivered'
                 AND customer_email_hash = encode(sha256(convert_to('alice@northstar.io', 'UTF8')), 'hex')
             )
             AND NOT EXISTS (
               SELECT 1 FROM information_schema.columns
               WHERE table_name IN ('silver_orders', 'vw_analyst_orders')
                 AND column_name = 'customer_email'
             )`,
        },
        {
          type: 'assert',
          name: 'platform_slo_audit computes 30.00 min freshness, 0.3333 invalid_rate, and detects BREACH status',
          weight: 2,
          query: `SELECT EXISTS (
            SELECT 1 FROM platform_slo_audit
            WHERE pipeline_name = 'northstar_orders'
              AND valid_row_count = 3
              AND quarantined_row_count = 2
              AND invalid_rate = 0.3333
              AND freshness_minutes = 30.00
              AND slo_status = 'BREACH'
          )`,
        },
        {
          type: 'resultMatches',
          name: 'Converged gold_daily_platform_kpis matches exact daily revenue and click-to-buy conversion',
          ordered: true,
          weight: 3,
          expected: `SELECT metric_date, valid_orders, unique_buyers, gross_revenue_usd, unique_clickers, buyer_click_conversion_pct
          FROM (VALUES
            (DATE '2026-11-10', 2::bigint, 2::bigint, 200.00::numeric(12,2), 4::bigint, 50.00::numeric),
            (DATE '2026-11-11', 1::bigint, 1::bigint,  50.00::numeric(12,2), 2::bigint, 50.00::numeric)
          ) AS t(metric_date, valid_orders, unique_buyers, gross_revenue_usd, unique_clickers, buyer_click_conversion_pct)
          ORDER BY metric_date`,
        },
      ],
    },
  },
];

export default advancedProjects;
