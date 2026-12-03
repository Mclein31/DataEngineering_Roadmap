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
| Event time, watermarks, tumbling/sliding/session windows | covered (1,045 words) | p5-event-time-windows-watermarks; **Fixed in second pass**: 2,575 words, worked timeline, Spark/Flink/Kafka Streams comparison, second graded exercise |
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
| Flink vs Spark Structured Streaming / RTM | thin | RTM fact corrected; **Fixed (2026-12-03, second pass)**: five-property decision section in `p8-m1-l3` (below) |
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

## Second pass (2026-12-03): follow-ups closed

### 1. `p5-event-time-windows-watermarks`: 1,045 -> 2,575 words (text + callouts), 60 -> 85 minutes
- Rewrote the watermark section (removed a muddled "Wait: ..." aside). It now states four rules (open while `end > watermark`, monotonic, data-driven, fixed per trigger in Spark) and the one-directional Spark guarantee (docs: data inside the delay is kept; older data "may or may not" be aggregated).
- New **worked timeline** (six triggers, 5-minute windows, 10-minute delay) as a table plus a Mermaid `timeline` diagram. The same numbers are replayed by the new exercise.
- New section on Spark Structured Streaming: `withWatermark` + `window` / `session_window` code, an output-mode table (append / update / complete), the four conditions for state cleanup, the multiple-watermark `min`/`max` policy and `dropDuplicatesWithinWatermark`.
- New comparison table: Spark vs Flink (`forBoundedOutOfOrderness`, `allowedLateness`, `sideOutputLateData`, `withIdleness`) vs Kafka Streams (grace period, stream time, `suppress(untilWindowCloses)`), plus the late-data policies and poison-timestamp guard (now comparing against the Kafka record timestamp).
- New inline questions (5): `p5-q-wm-complete-mode`, `p5-q-wm-order-fill`, `p5-q-wm-one-direction`, `p5-q-wm-grace-terms`, `p5-q-wm-idle-source`.
- New graded exercise `p5-ex-microbatch-watermark-output-modes` (pure-Python micro-batch simulator, append vs update, watermark carried between triggers, 4 tests). Starter fails, solution passes.
- Added 4 common mistakes, 2 troubleshooting cases and 5 references. Facts checked 2026-12-03 against Spark docs "latest" (4.3.0), Flink docs "stable" (2.3), Kafka 4.2 Javadoc.

### 2. Flink vs Spark decision section (`p8-m1-l3-advanced-spark4`, 1,938 -> 2,982 words, 50 -> 70 minutes)
New section "Flink or Spark? A Decision Framework": processing model and latency, state backends, exactly-once (honestly: sink-dependent in both), operations and cost, when each wins, Spark Real-time Mode vs Flink, and a two-requirement worked decision with an ADR review trigger. Facts verified:
- Spark RTM introduced in 4.1.0 (stateless); 4.3.0 adds `dropDuplicates`, aggregations and JVM `transformWithState`; stream-stream joins, `flatMapGroupsWithState`, PySpark `transformWithState` and AQE unsupported; output mode must be `update`; trigger duration is a checkpoint interval with a 5 s minimum; sinks may see duplicates after failure. Micro-batch latency about 100 ms. Continuous Processing is experimental and at-least-once.
- Flink 2.3 is stable (1.20 LTS). Default `HashMapStateBackend`; `EmbeddedRocksDBStateBackend` is the only backend with incremental checkpoints; `ForStStateBackend` is experimental. Checkpoints are asynchronous barrier snapshots; end-to-end exactly-once needs transactional or idempotent sinks.
- New inline questions `p8-m1-l3-q-flink-spark-rtm`, `p8-m1-l3-q-flink-exactly-once`; module quiz `p8-m1-q13`; exam `p8-exam-q27`. 3 new references.

### 3. Quiz and exam coverage of the three new Phase 8 lessons
| Lesson | Module quiz (new ids) | Exam (new ids) |
|---|---|---|
| `p8-m3-l4-catalog-federation-sharing` | `p8-m3-q13`, `p8-m3-q14`, `p8-m3-q15` | `p8-exam-q21`, `p8-exam-q22` |
| `p8-m4-l4-ml-genai-data-pipelines` | `p8-m4-q13`, `p8-m4-q14`, `p8-m4-q15` | `p8-exam-q23`, `p8-exam-q24` |
| `p8-m4-l5-case-studies-adrs` | `p8-m4-q16`, `p8-m4-q17`, `p8-m4-q18` | `p8-exam-q25`, `p8-exam-q26` |

The exam would have reached 27 questions, so the two weakest were replaced: `p8-exam-q14` (obvious "revoke the base table" true/false) and `p8-exam-q18` (one-word "idempotent" fill). Result: **25 questions + 3 exercises**, within the 15-25 / 2-4 rule. Module quizzes grew from 12/12/12/12 to 13/12/15/18.

### 4. Phase 8 `estimatedHours`: 36 -> 40 (blueprint figure of 60 not copied)
Sums taken from the content on 2026-12-03:

| Component | Basis | Minutes |
|---|---|---|
| Lessons | 15 lessons, `minutes` fields: M1 45+45+70, M2 50+45+45, M3 45+50+45+55, M4 45+50+50+60+60 | 760 |
| Graded exercises inside lessons | 17 x 20 min (advanced, first attempt plus hints and a retry) | 340 |
| Module quizzes | 58 questions x 2 min (including reading the explanations) | 116 |
| Module assignments | 4 x 60 min (written part + graded lab) | 240 |
| Phase exam | 75 min exam + 45 min reviewing misses | 120 |
| **Subtotal** | | **1,576 min = 26.3 h** |
| Required project `lakehouse` (container tier) | 9 tasks about 1.2 h each plus Docker image pulls and debugging on the 8 GB laptop | 14 h |
| **Total** | 26.3 + 14 = 40.3 | **40 h** |

It is an estimate for a learner doing the work once, not a speed-run. The blueprint's 60 h assumed extra reading outside the app (Iceberg/Delta specs); that is optional and not counted.

## Link check (second pass)
All 8 new URLs returned HTTP 200 on 2026-12-03 (Spark streaming guide + Real-time Mode, Flink watermarks / windows / state backends / fault tolerance, Kafka Streams `TimeWindows` and `Suppressed` Javadoc).

## Validation (second pass)
`npx vite-node scripts/validate-content.ts --phase 5`: 26/26 ok (was 25; new exercise). `--phase 8`: 24/24 ok. `npx vitest run src/content/content.test.ts`: 29 passed. `tsc -p tsconfig.app.json --noEmit`: no errors in P5/P8 files. The Mermaid `timeline` block was not rendered in a browser in this pass (the browser tool was unavailable); `timeline` is a supported diagram in the pinned Mermaid 11.4.1 and the source avoids colons and special characters inside labels.

## Open items

- Catalyst/Tungsten `explain("formatted")` walkthrough is still a single mention (P5 m2).
- A few other P5 lessons remain under 1,500 words of prose (see `lessonwords.ts 5 1500`); `p5-event-time-windows-watermarks` is no longer one of them.
- P5 `estimatedHours` was not recalculated for this pass (the watermark lesson grew by 25 minutes).
- Render the new Mermaid `timeline` diagram in the running app once to confirm it displays as intended.
