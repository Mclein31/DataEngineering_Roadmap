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
| Catalyst / `explain("formatted")` / Tungsten | thin (one mention) | **Fixed (third pass)**: worked walkthrough on real Spark 4.3.0 output in p5-spark-dataframes-sql-parquet (below) |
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

## Third pass (2026-12-03): Catalyst / Tungsten walkthrough, Phase 5 hours, Spark versions

### 1. Catalyst / Tungsten walkthrough in `p5-spark-dataframes-sql-parquet` (1,296 -> 4,290 words, 55 -> 90 minutes)

**Where the output comes from.** Real runs, nothing hand-written: the official `apache/spark:4.3.0-python3` image (`latest`, `4.3.0` and `4.3.0-python3` share one digest, `sha256:3dedc5c8665a`; arm64, Java 21.0.13) on Docker 29.9.2, `spark-submit` with `local[2]`, `spark.sql.shuffle.partitions=8`, UI off. Spark docs "latest" and the downloads page both showed **4.3.0** on 2026-12-03. The script and raw output lived in the session scratch directory, not in the repo. The lesson's data generator was re-run separately and reproduces the same counts (60,000 orders, 19,436 rows since 2026-11-01, 9,761 delivered) and the same plan tree.

**What the lesson now teaches (all quoted from those runs):**
- `explain(mode="extended")`: Parsed and Optimized logical plans (attribute ids, column pruning, inferred `isnotnull`).
- `explain("formatted")` before the run: scan node details (`ReadSchema` 3 of 7 columns, `PartitionFilters` 29 of 90 date folders, `PushedFilters`), `Filter`, `Project`, `BroadcastExchange` + `BroadcastHashJoin`, partial/final `HashAggregate`, `Exchange hashpartitioning(country, 8)`, `AdaptiveSparkPlan isFinalPlan=false`.
- After `collect()` on the same DataFrame: Final Plan vs Initial Plan, `*` / `[codegen id : n]` whole-stage codegen units, `ShuffleQueryStage` statistics, `AQEShuffleRead coalesced`, `BroadcastQueryStage`.
- AQE changing a join at runtime: static threshold `-1` plus adaptive threshold 10 MB: Initial Plan `SortMergeJoin`, Final Plan `BroadcastHashJoin` with `AQEShuffleRead local`.
- Three before/after plans: broadcasting off (SortMergeJoin, 3 `Exchange` nodes), `F.broadcast` hint (tree identical to the default plan, checked programmatically), Python UDF filter (`BatchEvalPython`, `PushedFilters` loses `EqualTo(status,delivered)`, `PartitionFilters` unchanged).
- An 8-row plan-review checklist, 5 inline questions (`p5-q-plan-inferred-isnotnull`, `p5-q-plan-pushdown-meaning`, `p5-q-plan-aqe-final`, `p5-q-plan-udf-blocks-pushdown`, `p5-q-plan-exchange-count`), one Mermaid diagram (the AQE loop), 3 common mistakes, 2 troubleshooting cases and 3 references.
- Graded exercise `p5-ex-explain-plan-reader`: the learner parses three of the real plans (stored as virtual files in the exercise) and extracts join strategy, shuffle count, Python-UDF presence, and per-scan columns, partition filters and pushed filters (a comma inside `EqualTo(status,delivered)` defeats `split(",")`). Starter fails, solution passes.

The previous version of the lesson contained a hand-written "annotated" plan in a shorthand that real Spark does not print (`Scan parquet orders [order_id, status]`, `partial_sum(...)`, `<--` comments, no `Project` nodes, no `PartitionFilters`). It was replaced by the real output, not kept.

**Honest limits.** The plan alone does not show how many Parquet row groups were skipped or how long a node took; the lesson says so and points to the Spark UI SQL tab. The `sizeInBytes=32.0 MiB` shown on a `BroadcastQueryStage` is not the table's size (the same 2,000 rows measure 62.5 KiB in a shuffle statistic); the lesson tells the learner to read `rowCount` instead. The pre-run plan has no codegen markers; they appear only in the final plan. The Docker image ships Python 3.10.12 although the Spark 4.3 docs state Python 3.11+ for PySpark: the job ran fine, and the lesson only states the documented requirement.

### 2. Phase 5 `estimatedHours`: 40 -> 55 (nothing had been recalculated since the lessons grew)

Sums taken from the content on 2026-12-03 (`minutes` fields, exercise and question counts, same method as Phase 8):

| Component | Basis | Minutes |
|---|---|---|
| Lessons | 15 lessons, `minutes` fields: M1 150 (3 lessons), M2 265 (4), M3 225 (4), M4 250 (4) | 890 |
| Graded exercises inside lessons | 20 x 20 min (first attempt plus hints and a retry) | 400 |
| Module quizzes | 47 questions (11 + 12 + 12 + 12) x 2 min, including reading the explanations | 94 |
| Module assignments | 4 x 60 min (written part + graded exercise) | 240 |
| Phase exam | 75 min exam (20 questions + 3 exercises) + 45 min reviewing misses | 120 |
| **Subtotal** | | **1,744 min = 29.1 h** |
| Required project `kafka-realtime` (container tier) | 9 tasks about 1.2 h each = 10.8 h, plus Docker image pulls and debugging on the 8 GB laptop 3.2 h | 14 h |
| Required project `pyspark-large-scale` (local tier) | 9 tasks about 1.2 h each = 10.8 h, plus JDK and PySpark install and Spark UI debugging 1.2 h | 12 h |
| **Total** | 29.1 + 14 + 12 = 55.1 | **55 h** |

Why it went up: the old 40 h predates the longer lessons (the watermark lesson alone grew by 25 minutes, the new walkthrough adds 35), the added exercises and the second required project. Phase 8 counts one required project (14 h) and lands at 40 h; Phase 5 has two. An estimate for a learner doing the work once, not a speed-run; optional stretch goals and outside reading are not counted. The `Lessons` row uses the `minutes` fields, which are also what the app shows per lesson.

### 3. Spark version statements in Phase 5

Current release checked on spark.apache.org/downloads.html and the docs "latest" page: **Spark 4.3.0**. Docs 4.3 state: Java 17/21/25 (Java 25 before 25.0.3 deprecated as of 4.2.0), Scala 2.13, Python 3.11+. Changes in `p5-big-data.ts` and `p5/*`:
- Phase tagline and description, module summary, objectives, quiz, fill and exam wording: "Spark 4.0" -> "Spark 4.x (4.3 is current)" where the statement is about the 4.x line; statements that are *historically* about 4.0 (Java 8/11 dropped, State Data Source and `transformWithState` introduced in 4.0, Kafka 4.0) were left because they are true as written.
- Java callout: no longer says "Spark 4.0 requires Java 17 or 21"; now lists 17/21/25 and the Python 3.11+ requirement. Mistake list updated.
- Spark Connect client package: `pyspark-connect` -> `pyspark-client` (the package the 4.3 Spark Connect docs install; both exist on PyPI at 4.3.0).
- Docker examples: `apache/spark:latest` -> `apache/spark:4.3.0-python3` (the digest the walkthrough used); the lesson notes the image is about 2 GB.
- Structured-streaming `--packages org.apache.spark:spark-sql-kafka-0-10_2.13:4.0.0` -> `:4.3.0` (artifact exists on Maven Central, HTTP 200).

### 4. Link check (third pass)
`curl -sIL -m 15` on the three new references: `.../api/python/reference/pyspark.sql/api/pyspark.sql.DataFrame.explain.html`, `.../sql-performance-tuning.html`, `.../sql-ref-syntax-qry-explain.html` (all under spark.apache.org/docs/latest): 200. Maven Central POM for `spark-sql-kafka-0-10_2.13` 4.3.0: 200.

### 5. Validation (third pass)
`npx vite-node scripts/validate-content.ts --phase 5`: 27/27 ok (was 26; new exercise). `--id p5-ex-explain-plan-reader`: ok. `npx vitest run src/content/content.test.ts`: 29 passed. `tsc -p tsconfig.app.json --noEmit`: no errors.

## Open items

- A few other P5 lessons remain under 1,500 words of prose (see `lessonwords.ts 5 1500`).
- Render the new Mermaid `timeline` diagram (watermarks lesson) and the new AQE `flowchart` (walkthrough) in the running app once to confirm they display as intended.
- The Spark plan text is version-specific. When the stale-fact re-check bumps Spark (next review, by 2027-06-01), re-run the walkthrough on the new release and replace the quoted plans; the plan fixtures of `p5-ex-explain-plan-reader` are also real 4.3.0 output and the exercise tests assert on them.
