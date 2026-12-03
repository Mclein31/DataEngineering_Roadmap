# Audit: Phase 5 (Big Data) and Phase 8 (Advanced) vs. CURRICULUM.md blueprint

Date: 2026-12-03. Method: blueprint topics from CURRICULUM.md (Phase 5 / Phase 8 sections) compared with the lessons in `src/content/phases/p5/*` and `p8/*`; every URL requested with curl; Spark/Kafka/Iceberg/Delta claims checked against the official docs.

Legend: **covered** / **thin** (mentioned, little depth) / **missing** (before this audit). "Fixed" = changed in this pass.

## Phase 5

| Blueprint topic | Status before | Where / action |
|---|---|---|
| Driver/executors/jobs/stages/tasks, lazy eval, lineage | covered | p5-spark-architecture-setup |
| Spark 4 runtime: JDK 17/21, ANSI default, Spark Connect, VARIANT | covered (VARIANT thin) | architecture + dataframes lessons |
| DataFrame API, Spark SQL, windows | covered | p5-spark-dataframes-sql-parquet |
| Explicit schemas, corrupt-record modes, partitioned Parquet | covered | same |
| Local `local[2]` memory-capped Spark; DuckDB stand-in | covered | architecture lesson |
| Catalyst / `explain("formatted")` / Tungsten | thin (one mention) | not extended (open item) |
| Narrow vs wide, shuffle sizing, repartition vs coalesce | covered | shuffles lesson |
| Joins (broadcast, SMJ), AQE, skew, spill/OOM, memory | covered | shuffles + aqe lessons |
| Python UDF vs Arrow/Pandas UDF | covered | dataframes lesson (broken link fixed) |
| Kafka log, partitions, retention vs compaction, KRaft-only | covered | p5-kafka-commit-log-architecture |
| Producer keys, batching, acks, idempotence | covered | delivery semantics lesson |
| Consumer groups, offsets, lag | covered | producers/consumers lesson |
| **KIP-848 new consumer rebalance protocol** | **missing in P5** (only P8) | **Fixed**: new section + 2 questions |
| **Kafka transactions / read_committed / what EOS covers** | thin | **Fixed**: new section + 2 questions |
| Schema Registry compatibility, Avro | covered | schema-registry lesson |
| **CDC operations (snapshot `r`, tombstones, slots, outbox)** | thin | **Fixed**: new section + 2 questions |
| Single-node KRaft / Redpanda on 8 GB | covered | commit-log lesson |
| Structured Streaming model, triggers, availableNow | covered | p5-spark-structured-streaming |
| **Spark 4.x: transformWithState, State Data Source, Real-time Mode** | **thin** | **Fixed**: new section, versions checked (below) |
| Event time, watermarks, tumbling/sliding/session windows | covered | p5-event-time-windows-watermarks |
| Checkpointing, state stores, delivery semantics | covered | stateful lesson |
| **Checkpoint anatomy / safe vs unsafe query changes** | thin | **Fixed**: new section + 2 questions |
| CDC pipeline Postgres to Kafka to sink | covered | schema-registry-cdc + exercises |
| Architecture choice (batch vs stream), sizing, small files | thin | **Fixed**: worked decision walkthrough |
| MapReduce model (vault source) | covered but shortest lesson (903 words) | **Fixed**: worked example, Amdahl, industry context |

## Phase 8

| Blueprint topic | Status before | Where / action |
|---|---|---|
| Iceberg metadata tree, snapshots, time travel | covered | p8-m2-l1 |
| CoW vs MoR, v2 deletes, v3 deletion vectors, Variant | covered | p8-m2-l1 |
| REST catalog, hidden partitioning, partition evolution | covered | p8-m2-l1, l3 |
| Delta `_delta_log`, Liquid Clustering, UniForm | covered | p8-m2-l2 |
| Compaction, snapshot expiry, orphan files, WAP | covered | p8-m2-l1/l3 + module lab |
| Lambda vs Kappa vs lakehouse streaming | covered (thin) | p8-m4-l1; extended in P5 walkthrough |
| Stateful processing, stream joins, TTL | covered | p8-m1-l3 |
| Backpressure, DLQ, replay | covered | p8-m1 lab |
| Flink vs Spark Structured Streaming / RTM | thin | RTM fact corrected; Flink comparison remains short (open item) |
| RBAC/ABAC/tag-based access | covered | p8-m3-l2 |
| RLS + dynamic masking in PGlite | covered | p8-m3-l2 (real SQL exercises) |
| GDPR erasure, crypto-shredding, audit | covered | p8-m3-l3 |
| **Catalog federation and zero-copy sharing (Delta Sharing, Analytics Hub, OneLake shortcuts, REST federation)** | **missing** | **Fixed**: new lesson `p8-m3-l4` + exercise |
| FinOps unit costs and guardrails | covered | p8-m4-l3 |
| Capacity math, SLOs, error budgets | covered | p8-m4-l1 |
| Failure modes, idempotency, backfill, DR | covered | p8-m4-l2 |
| **ML/GenAI pipelines: PIT feature joins, feature stores, RAG** | **missing** | **Fixed**: new lesson `p8-m4-l4`, 2 exercises |
| **System design case studies (CDC to lakehouse, clickstream, multi-tenant) and ADRs** | **missing** | **Fixed**: new lesson `p8-m4-l5` + ADR-linter exercise |

## Link check

- 89 distinct URLs extracted from the two phases; each requested with `curl -sIL -m 15` and a GET retry.
- 77 returned 200. 8 are `localhost`/`minio` example addresses inside code (not links).
- **2 dead (404), fixed:**
  - `https://spark.apache.org/docs/latest/api/python/user_guide/sql/arrow_pandas.html` -> `.../api/python/tutorial/sql/arrow_pandas.html` (200).
  - `https://iceberg.apache.org/concepts/catalog/` -> `https://iceberg.apache.org/rest-catalog-spec/` (200).
- New references added in the new lessons were each fetched (all 200).
- Not verifiable: none outstanding.

## Fact cross-check (official docs, 2026-12)

- Spark docs "latest" is **4.3.0**. Real-time Mode was introduced in **Spark 4.1.0** (stateless queries); stateful `dropDuplicates`, streaming aggregations and JVM `transformWithState` in RTM start in **4.3.0**; stream-stream joins and `flatMapGroupsWithState` are unsupported in RTM. The trigger duration is a checkpoint interval, not a latency target. (https://spark.apache.org/docs/latest/streaming/real-time-mode.html)
- State Data Source: introduced in Spark 4.0, read-only, **experimental**. P8 text said "Spark 4.1 ... State Data Source Reader": **corrected**.
- `transformWithState` recommended since 4.0 over `flatMapGroupsWithState` (Structured Streaming guide).
- Kafka 4.0: ZooKeeper removed, KIP-848 GA (P8 was already right; P5 now covers it).
- Delta UniForm: Iceberg UniForm needs the `IcebergCompatV2` write feature; docs still list UniForm for Iceberg and Hudi (P8 content consistent).
- Iceberg v3 / deletion vectors: spec page checked reachable; content unchanged.

## Changes made

New lessons (3): `p8-m3-l4-catalog-federation-sharing`, `p8-m4-l4-ml-genai-data-pipelines`, `p8-m4-l5-case-studies-adrs` (4 new python exercises, 12 inline questions).
Deepened existing P5 lessons (7): mapreduce, kafka-delivery-semantics, spark-structured-streaming, kafka-schema-registry-cdc, stateful-streaming-checkpointing, large-scale-architectures, kafka-producers-consumers-lag (each +500-700 words, 2 inline questions).

## Validation

`npx vite-node scripts/validate-content.ts --phase 5`: 25/25 exercises ok. `--phase 8`: 24/24 ok (starter fails, solution passes). `npx vitest run src/content/content.test.ts`: 29 passed. `tsc -p tsconfig.app.json --noEmit`: no errors in P5/P8 files.

## Open items

- Catalyst/Tungsten `explain("formatted")` walkthrough is still a single mention (P5 m2).
- `p5-event-time-windows-watermarks` (~1,050 words of prose) and a few other P5 lessons remain under the 1,500-word target; P8 new lessons are 1,200-1,500 words of text (plus code).
- Flink vs Spark/RTM comparison in P8 is still a short section.
- P8 `estimatedHours` is 36 vs the blueprint's 60; with three added lessons it is likely low (not changed).
- Module end-of-module quizzes and the phase exams were not extended for the new lessons.
