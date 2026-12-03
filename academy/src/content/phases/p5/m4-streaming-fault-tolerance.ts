import type { Module } from '../../types';
import { md } from './md';

const APACHE = 'Apache Software Foundation';
const PG = 'PostgreSQL Global Development Group';

export const m4StreamingFaultTolerance: Module = {
  id: 'p5-m4-streaming-fault-tolerance',
  title: 'Streaming Architectures, Fault Tolerance & Scale Patterns',
  summary:
    'Handle time, late data, and state in unbounded streams: event time vs processing time, tumbling/sliding/session windows, watermarks, checkpointing, Spark Structured Streaming, backpressure, and production lakehouse convergence patterns.',
  objectives: [
    'Distinguish event time, ingestion time, and processing time, and explain why analytics must aggregate by event time',
    'Design tumbling, sliding, and session windows — in both streaming processors and SQL — and bound memory with watermarks',
    'Explain how stateful streaming engines recover cleanly after crashes using checkpoints, WAL offsets, and RocksDB state stores',
    'Build Spark Structured Streaming pipelines with the right output mode (append, update, complete) and trigger (including availableNow)',
    'Combine replayable sources, checkpointed engines, idempotent sinks, and backpressure limits for reliable end-to-end streaming',
    'Compare Lambda, Kappa, and Lakehouse Convergence architectures and apply large-scale backfill and optimization patterns',
  ],
  lessons: [
    /* ------------------------------------------------------------------ */
    {
      id: 'p5-event-time-windows-watermarks',
      title: 'Event time, windows, and watermarks',
      summary:
        'Why real-world streams arrive out of order, how tumbling, sliding, and session windows slice unbounded time, and how watermarks handle late data without blowing up memory.',
      minutes: 85,
      tier: 'browser',
      objectives: [
        'Differentiate event time, ingestion time, and processing time using concrete failure scenarios',
        'Choose among tumbling, sliding (hopping), and session windows for streaming analytics',
        'Calculate watermark progression (max_event_time - delay_threshold) trigger by trigger and predict when windows close or drop late events',
        'Write a Spark Structured Streaming windowed aggregation with `withWatermark` and choose between append, update and complete output modes',
        'Map the same ideas onto Flink (`forBoundedOutOfOrderness`, `allowedLateness`, side outputs, idleness) and Kafka Streams (grace period, `suppress`)',
        'Implement session windows in PostgreSQL / Spark SQL using LAG() and cumulative window sums',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Why time is the hardest problem in streaming

In batch processing, you wait until midnight, assume all of Tuesday's rows have arrived, and run \`GROUP BY order_date\`. In a **stream**, data never ends — and worse, **events do not arrive in the order they happened**.

Imagine a Kestrel Goods shopper on a commuter train at **10:02:15**:
1. They tap **Place Order** inside the mobile app — the phone stamps **Event Time = \`10:02:15\`**.
2. The train enters a tunnel for 11 minutes. The phone buffers the event locally.
3. At **10:13:20**, signal returns and Kafka receives the event — **Ingestion Time = \`10:13:20\`**.
4. At **10:13:22**, Spark Structured Streaming reads the message — **Processing Time = \`10:13:22\`**.

Every streaming event therefore has up to three clocks:
- **Event Time:** When the fact actually occurred at the source (inside the payload). **Always use Event Time** for business metrics, revenue, funnels, and reproducible replays!
- **Ingestion Time:** When the event entered Kafka (\`CreateTime\` vs \`LogAppendTime\`). Useful as a fallback if untrusted client clocks cannot be trusted.
- **Processing Time:** The wall clock on the worker machine executing the code. Fast and simple, **non-deterministic** — if your pipeline restarts and replays yesterday's Kafka topic at 2:00 PM, processing-time windows shove an entire day of orders into a single 2:00 PM bucket!

## Three fundamental time windows

Because you cannot sum an *unbounded* stream forever, stream processors slice Event Time into **windows**:

| Window type | Definition | Parameters | Kestrel Goods example |
|---|---|---|---|
| **Tumbling** | Fixed-size, **non-overlapping**, contiguous buckets | \`window_size\` (e.g., 5 min) | Total revenue per 5-minute interval: \`[10:00, 10:05)\`, \`[10:05, 10:10)\` |
| **Sliding (Hopping)** | Fixed-size, **overlapping** buckets advancing by a smaller slide | \`window_size\` (10 min), \`slide\` (5 min) | Rolling 10-minute checkout error rate refreshed every 5 minutes (each event belongs to \`size / slide = 2\` windows!) |
| **Session** | **Dynamic-size**, per-key buckets separated by an inactivity gap | \`gap_duration\` (e.g., 30 min) | User browsing sessions: events stay in one session until the user is quiet for > 30 minutes |

Notice the half-open convention used across Spark, Flink, and SQL: **\`[start, end)\`** — inclusive of \`start\`, exclusive of \`end\`. An event at exactly \`10:05:00\` belongs to \`[10:05, 10:10)\`, never double-counted in \`[10:00, 10:05)\`.`,
        },
        {
          type: 'text',
          md: md`## Watermarks: bounding memory while tolerating late data

Event-time windowing creates a dilemma: when can the engine declare window \`[10:00, 10:05)\` **finished**, emit its final result, and **delete its state**?

- Close it the instant an event stamped \`10:05:01\` arrives, and every mobile event that shows up 10 seconds late is lost.
- Keep every window open forever "in case a train emerges from a tunnel 3 days later", and state grows until the executors run out of memory.

A **watermark** is the engine's moving claim: *"I believe events older than W will no longer arrive."*

\`\`\`text
watermark = max_event_time_seen_so_far - delay_threshold
\`\`\`

Four rules govern every engine in this lesson (the details differ slightly, see the comparison table below):

1. **A window is open while \`window_end > watermark\`.** Once \`watermark >= window_end\` it is closed: the final result can be emitted and its state is evicted.
2. **The watermark never moves backwards.** A late event does not lower \`max_event_time_seen\`, so one tunnel-delayed order cannot reopen the past.
3. **The watermark is driven by data, not by the wall clock.** If no new events arrive, the watermark stalls and windows stay open. A quiet topic therefore freezes output; this surprises people on night shifts and on idle Kafka partitions.
4. **In Spark Structured Streaming the watermark is fixed per trigger.** The engine takes the largest event time seen up to the end of trigger *n*, subtracts the delay, and uses that value for all of trigger *n+1*. Events inside one trigger are judged against the *previous* watermark, never against each other. Flink and Kafka Streams advance continuously, record by record or on a short timer.

Spark's own guarantee is **one-directional**: data less than the delay behind the newest event is guaranteed to be aggregated; data later than that is *not guaranteed to be dropped*. It may or may not be counted, and the later it is, the less likely. The exercises below model the strict behaviour (a late record whose window is already closed is dropped), which is the safe assumption when you design a pipeline.

### Choosing the delay: a trade-off, not a default

- **Short delay (1 minute):** low latency, tiny state, but genuinely late mobile events are dropped.
- **Long delay (2 hours):** captures almost everything, but holds 2 hours of open windows in RocksDB and, in \`append\` mode, nothing appears downstream until 2 hours after the window ends.
- **A practical way to pick it:** measure the lateness distribution (\`ingest_time - event_time\`) per source from a day of real data. Pick the p99 or p99.9 lateness for the dashboard, and let a nightly batch job fix the long tail (see the strategies at the end of this section).`,
        },
        {
          type: 'text',
          md: md`## A worked timeline: six triggers, one dropped order

Kestrel Goods sums order revenue in **5-minute tumbling windows** with a **10-minute watermark delay**. Times below are minutes after 10:00 (so \`t+7\` is 10:07). Each row is one micro-batch (trigger). The watermark used in a trigger is the one computed at the end of the previous trigger.

| Trigger | Watermark used | Events (event time, amount) | What the engine does | Max event time after | Watermark for next trigger |
|---|---|---|---|---|---|
| 1 | none yet | (t+1, 10), (t+3, 20), (t+7, 5) | Opens \`[0,5)\` = 30 and \`[5,10)\` = 5 | t+7 | t-3 |
| 2 | t-3 | (t+12, 8), (t+4, 6) *late by 8 min* | \`t+4\` still belongs to open \`[0,5)\` so it is added (36); opens \`[10,15)\` = 8 | t+12 | t+2 |
| 3 | t+2 | (t+6, 4), (t+1, 100) *late by 11 min*, (t+18, 3) | \`[0,5)\` ends at 5, which is above 2, so it is still open: 136. Opens \`[15,20)\` = 3 | t+18 | **t+8** |
| 4 | t+8 | (t+3, 50), (t+9, 2), (t+14, 7) | \`[0,5)\` ends at 5, which is at or below 8, so it is **closed**: its final value **136** is emitted and its state is evicted. \`t+3\` hits a closed window and is **dropped** (the 50 is lost) | t+18 | t+8 |
| 5 | t+8 | (t+30, 1) | Opens \`[30,35)\` | t+30 | t+20 |
| 6 | t+20 | *no new events* | Spark still runs a trigger because the watermark moved. \`[5,10)\` = 11, \`[10,15)\` = 15 and \`[15,20)\` = 3 are all at or below 20, so they close and are emitted | t+30 | t+20 |

Three lessons hide in this table:

- **The same lateness, two outcomes.** Event \`t+1\` arrived 11 minutes late in trigger 3 and was counted (watermark was still t+2). Event \`t+3\` arrived in trigger 4, one trigger later, and was dropped (watermark had jumped to t+8). What decides the outcome is the watermark at the moment of arrival, not how late the event looks.
- **One far-future event closes the past.** Event \`t+18\` in trigger 3 moved the watermark 6 minutes ahead and doomed the stragglers in trigger 4. This is exactly how a bad client clock destroys a stream (see the clamping advice below).
- **In \`append\` mode the user sees windows late.** Window \`[0,5)\` finished at t+5 but its row only appeared in trigger 4, because the watermark first had to pass it. That gap (the delay plus the trigger interval) is the price of a final result.

\`\`\`mermaid
timeline
    title Watermark progress across six triggers where t+N means N minutes after 10.00
    section Trigger 1
      Watermark used none : events t+1 t+3 t+7 : next watermark t-3
    section Trigger 2
      Watermark used t-3 : late event t+4 accepted : next watermark t+2
    section Trigger 3
      Watermark used t+2 : late event t+1 accepted : event t+18 moves max time : next watermark t+8
    section Trigger 4
      Watermark used t+8 : window 0 to 5 closes and emits 136 : late event t+3 dropped
    section Trigger 5
      Watermark used t+8 : event t+30 opens a window : next watermark t+20
    section Trigger 6
      Watermark used t+20 : no new events : three windows close and emit
\`\`\``,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-event-vs-processing-time',
              prompt:
                'Kestrel Goods’ streaming job crashed for 3 hours and just restarted to replay the backlog from Kafka. Its revenue dashboard suddenly shows a huge impossible spike in the current 5-minute bucket and zeros for the previous 3 hours. What mistake did the pipeline make?',
              options: [
                'It used Apache Avro instead of JSON',
                'It grouped windows by Processing Time instead of Event Time',
                'It had too many Kafka partitions',
                'It enabled AQE',
              ],
              answer: 1,
              explanation:
                'Processing Time uses the worker’s current wall clock, so replaying 3 hours of historical Kafka events collapses all of them into the current 5-minute wall-clock window. Event Time reproduces the exact historical timeline.',
              tags: ['streaming-event-time', 'streaming-windows'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-watermark-purpose',
              prompt:
                'What is the primary engineering reason streaming engines require a **watermark** on event-time aggregations?',
              options: [
                'To encrypt Kafka partitions',
                'To know when old windows can safely be finalized and evicted so state memory stays bounded',
                'To convert JSON strings into integers',
                'To disable consumer group rebalancing',
              ],
              answer: 1,
              explanation:
                'Without a watermark, the engine could never safely discard state for old event-time windows, causing unbounded memory growth and eventual OOM crashes.',
              tags: ['streaming-watermarks', 'streaming-state'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## Watermarks in Spark Structured Streaming: code, output modes and state cleanup

The whole mechanism is two calls: declare the lateness on the event-time column, then aggregate over a window of that same column.

\`\`\`python
from pyspark.sql import functions as F

revenue = (
    orders                                             # streaming DataFrame with event_ts, amount
    .withWatermark("event_ts", "10 minutes")           # 1. how late can data be?
    .groupBy(F.window("event_ts", "5 minutes"))        # 2. tumbling; add a 3rd argument for sliding
    .agg(F.sum("amount").alias("revenue"))
)

# Sliding: F.window("event_ts", "10 minutes", "5 minutes")
# Session: F.session_window("event_ts", "30 minutes")   (a window per key, gap-based)

(revenue.writeStream
    .outputMode("append")                               # one final row per window
    .option("checkpointLocation", "s3a://kestrel-checkpoints/revenue_5m")
    .format("delta")
    .start("s3a://kestrel-lake/silver/revenue_5m"))
\`\`\`

### The output mode decides when you see a row and whether state is ever cleaned

| Mode | What is written each trigger | Latency for a window's row | State cleanup | Typical sink |
|---|---|---|---|---|
| \`append\` | Only windows that are **finalized** (watermark passed their end), once | Window end + delay + trigger interval | Yes, evicted when emitted | Files, Delta/Iceberg append, Kafka |
| \`update\` | Only rows whose value **changed** in this trigger (a window can be written many times) | One trigger | Yes, evicted once the watermark passes | Upsert-capable: \`foreachBatch\` + \`MERGE\`, key-value stores |
| \`complete\` | The **entire** result table every trigger | One trigger | **Never**: complete mode must keep every window, so the watermark cannot free anything | Small bounded result sets only (for example revenue per country) |

\`update\` mode is how you power a live dashboard that wants a number now and a correction later; \`append\` is how you feed a downstream table that must contain one correct row per window.

### Four conditions for the watermark to actually free state

Spark's guide lists them; breaking any one silently turns your job into a memory leak:

1. The output mode is \`append\` or \`update\` (never \`complete\`).
2. The aggregation groups by the event-time column or by a window on it.
3. \`withWatermark\` is called on **the same column** used in the aggregation (\`df.withWatermark("time", "1 min").groupBy("time2")\` does not clean state in append mode).
4. \`withWatermark\` is called **before** the aggregation (\`df.groupBy("time").count().withWatermark("time", "1 min")\` is invalid for append). On a non-streaming DataFrame it is a no-op, so a batch backfill of the same code is unaffected.

### More than one stream: the global watermark

A stream-stream join or union tracks one maximum event time **per input** and, by default, uses the **minimum** of the resulting watermarks, so no data is dropped just because one stream is behind. The price is that **one idle input holds back the output of the whole query**. \`spark.sql.streaming.multipleWatermarkPolicy=max\` flips that: results arrive sooner but the slower stream's data is dropped aggressively. Use it only when you can accept that loss.

### Deduplication has a watermark too

\`dropDuplicatesWithinWatermark("event_id")\` keeps seen ids only for as long as the watermark delay, so the dedup state is bounded by time. Plain \`dropDuplicates\` without a watermark remembers every id forever.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-wm-complete-mode',
              prompt:
                'A job has `.withWatermark("event_ts", "10 minutes")` and groups by `window("event_ts", "5 minutes")`, but it is written with `outputMode("complete")`. After two weeks the executors run out of memory. Why did the watermark not protect it?',
              options: [
                'Watermarks only work with Kafka sources',
                'Complete mode writes the whole result table every trigger, so Spark must keep every window and cannot evict state',
                'The delay of 10 minutes is shorter than the window size',
                'Complete mode is the only mode that supports session windows',
              ],
              answer: 1,
              explanation:
                'State cleanup needs `append` or `update`. In `complete` mode the result table must contain every window ever seen, so the watermark has nothing it is allowed to drop. Switch to `update` (or `append`) and the state stays bounded.',
              tags: ['streaming-watermarks', 'streaming-output-modes', 'streaming-state'],
            },
            {
              kind: 'fill',
              id: 'p5-q-wm-order-fill',
              prompt:
                'For the watermark to clean aggregation state, `withWatermark` must be called ___ the `groupBy` aggregation, on the same column that the window uses.',
              answers: [['before', 'prior to', 'ahead of']],
              explanation:
                'Spark reads the watermark declaration while planning the stateful aggregation. Calling `withWatermark` after the aggregation (`groupBy(...).count().withWatermark(...)`) is invalid in append mode, and a watermark on a different column than the window column does not free state.',
              tags: ['streaming-watermarks', 'spark-structured-streaming'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-wm-one-direction',
              prompt:
                'With `withWatermark("event_ts", "2 hours")`, Spark guarantees that every event delayed by more than 2 hours is dropped.',
              answer: false,
              explanation:
                'The guarantee runs in one direction only: data less than 2 hours behind is guaranteed to be aggregated. Data later than that may or may not be counted; the later it is, the less likely. Never design a correctness rule that depends on late data being dropped.',
              tags: ['streaming-watermarks', 'streaming-late-data'],
            },
          ],
        },
        {
          type: 'text',
          md: md`## The same ideas in Kafka Streams and Flink terms

You will meet these vocabulary differences the first time you move a job between engines. The concepts are identical: a clock that advances with the data, a rule for how long a window stays open, and a rule for what happens to a record that arrives after that.

| Idea | Spark Structured Streaming | Apache Flink | Kafka Streams |
|---|---|---|---|
| Declare how out of order data can be | \`withWatermark(col, delay)\` | \`WatermarkStrategy.forBoundedOutOfOrderness(Duration)\` on the source | Not a separate step; it is the window's **grace period** |
| What advances | Watermark = max event time of the previous trigger minus delay | A \`Watermark\` record flows through the graph; generated periodically by the strategy and combined as the **minimum** over parallel inputs. The built-in generator emits \`max timestamp - delay - 1 ms\` | **Stream time** (largest record timestamp the task has seen); lateness of a record is \`stream_time - record_timestamp\` |
| How long a window stays open after its end | Until watermark passes the window end | Until the watermark passes the window end, plus \`allowedLateness\` (default 0) | \`TimeWindows.ofSizeAndGrace(size, grace)\`; \`ofSizeWithNoGrace\` means any out-of-order record after the window end is dropped |
| A late record after the window is final | Dropped (guarantee is one-directional) | Dropped, **or** routed with \`sideOutputLateData(tag)\` to a late stream; within \`allowedLateness\` it is added and the window **fires again** | Dropped (and counted in the \`dropped-records\` metrics) |
| Emitting only final results | \`append\` mode | Default trigger fires once when the watermark passes the end; late firings are extra emissions | By default **every update** is emitted; add \`suppress(Suppressed.untilWindowCloses(...))\` to buffer until end + grace |
| Idle input problem | Min policy holds back the global watermark | Per-partition watermark is the min over partitions; \`withIdleness(Duration)\` marks a silent partition idle | Stream time advances only with records the task actually reads |

Two practical consequences:

- **Flink gives you more late-data tools.** \`allowedLateness\` lets a closed-looking window keep accepting data and re-emit corrected results, and side outputs make the dropped records a first-class stream you can write to a \`late_events\` topic. In Spark you build that yourself (for example a \`transformWithState\` processor or an upstream split on \`event_ts < watermark_estimate\`).
- **Kafka Streams is "update mode by default".** If a downstream consumer expects one row per window, forgetting \`suppress\` produces a stream of intermediate values that look like duplicates.

### Handling late data: pick one policy on purpose

1. **Drop and measure.** Accept the loss but count it (\`late_events_dropped_total\`). If it stays under about 0.1% for an operational dashboard, the simplicity is worth it.
2. **Side output or late-data table.** Keep the ultra-late records somewhere inspectable (Flink side output, a separate Kafka topic, or a Delta table) so finance can reconcile them.
3. **Hybrid streaming plus lakehouse reconciliation.** Serve live dashboards from the watermarked stream, land the raw events in Iceberg/Delta, and recompute exact audited totals in a nightly batch that includes events which arrived 12 hours late.

### Guard against poison timestamps

Because \`watermark = max_event_time - delay\`, one phone whose clock says **2035-01-01** pushes the maximum nine years ahead, and the engine then treats every real 2026 event as hopelessly late until you reset the checkpoint. Quarantine or clamp timestamps before the watermark sees them:

\`\`\`python
# Reject timestamps more than 5 minutes ahead of when the broker received them
clean_events = raw_events.filter(
    F.col("event_ts") <= F.col("kafka_ingest_ts") + F.expr("INTERVAL 5 MINUTES")
)
\`\`\`

Compare against the Kafka record timestamp (\`timestamp\` column of the Kafka source) rather than \`current_timestamp()\`, so that replaying yesterday's topic does not make all of yesterday look "in the past".`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-wm-grace-terms',
              prompt:
                'A Kafka Streams team wants the equivalent of "a 10-minute watermark delay, one final row per 5-minute window". Which configuration matches that behaviour?',
              options: [
                '`TimeWindows.ofSizeWithNoGrace(5 minutes)` with no other operator',
                '`TimeWindows.ofSizeAndGrace(5 minutes, 10 minutes)` followed by `suppress(Suppressed.untilWindowCloses(...))`',
                '`SessionWindows.ofInactivityGapWithNoGrace(10 minutes)`',
                'A 10-minute `retention.ms` on the input topic',
              ],
              answer: 1,
              explanation:
                'The grace period is Kafka Streams\' lateness allowance (the analogue of the watermark delay). Without `suppress`, Kafka Streams emits every intermediate update, so you only get one final row per window by buffering until window end plus grace. `ofSizeWithNoGrace` drops every out-of-order record after the window ends, and topic retention has nothing to do with event-time lateness.',
              tags: ['streaming-watermarks', 'kafka-streams'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-wm-idle-source',
              prompt:
                'A Flink job reads a 12-partition Kafka topic, but 2 partitions get no events overnight. The windowed results for the other 10 partitions stop appearing even though their data keeps flowing. What is the cause and the fix?',
              options: [
                'The checkpoint interval is too long; shorten it',
                'The job watermark is the minimum across partitions, so the two silent partitions hold it back; mark idle inputs with `WatermarkStrategy.withIdleness(...)`',
                'Kafka compaction removed the old events; raise `retention.ms`',
                'Flink cannot read more than 10 partitions per source',
              ],
              answer: 1,
              explanation:
                'A source with no events produces no watermark progress, and downstream operators take the minimum over their inputs. Declaring the silent partitions idle after a timeout lets the watermark follow the active ones. Spark has the same shape of problem with a stalled stream under its default minimum policy.',
              tags: ['streaming-watermarks', 'apache-flink', 'streaming-idle-sources'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-streaming-windows-watermarks',
            title: 'Simulate tumbling, sliding, and watermarked event-time windows',
            difficulty: 'intermediate',
            tags: ['streaming-event-time', 'streaming-windows', 'streaming-watermarks'],
            prompt: md`Implement the core event-time windowing and watermark mechanics in Python (using integer seconds as timestamps):

1. \`tumbling_window(ts, window_sec)\`:
   - Return \`(start, end)\` where \`start = (ts // window_sec) * window_sec\` and \`end = start + window_sec\`.

2. \`sliding_windows(ts, window_sec, slide_sec)\`:
   - Return all half-open windows \`(start, start + window_sec)\` aligned to multiples of \`slide_sec\` (with \`start >= 0\`) that contain \`ts\` (\`start <= ts < start + window_sec\`), sorted by \`start ASC\`.
   - Example: \`sliding_windows(7, window_sec=10, slide_sec=5)\` → \`[(0, 10), (5, 15)]\`.

3. \`process_watermarked_tumbling(events, window_sec, delay_sec)\`:
   - \`events\` is a list of \`(event_ts, amount)\` tuples arriving in stream order (possibly out of order!).
   - Track \`max_ts\` (initialized to \`None\`), \`watermark\` (initialized to \`None\`), an open-windows dict \`open_sums[(start, end)] = total\`, a list \`emitted = []\`, and an integer \`dropped = 0\`.
   - For each \`(ts, amount)\`:
     1. Compute \`w = tumbling_window(ts, window_sec)\`.
     2. **Late check:** If \`watermark is not None\` and \`w[1] <= watermark\`, this event's window is already closed — increment \`dropped += 1\` and skip adding it!
     3. Otherwise, add \`amount\` to \`open_sums[w]\`.
     4. **Advance watermark:** Update \`max_ts = ts if max_ts is None else max(max_ts, ts)\` and \`watermark = max_ts - delay_sec\`.
     5. **Close expired windows:** Find all open windows \`win\` with \`win[1] <= watermark\` (in ascending \`win[0]\` order), pop each from \`open_sums\`, and append \`(win[0], win[1], open_sums_val)\` to \`emitted\`.
   - Return \`{"emitted": emitted, "open": dict(open_sums), "dropped": dropped, "watermark": watermark}\`.`,
            starter: md`def tumbling_window(ts, window_sec):
    return (0, window_sec)


def sliding_windows(ts, window_sec, slide_sec):
    return []


def process_watermarked_tumbling(events, window_sec, delay_sec):
    return {"emitted": [], "open": {}, "dropped": 0, "watermark": None}


stream = [(10, 5), (25, 10), (12, 7), (45, 20), (14, 99)]
print(process_watermarked_tumbling(stream, window_sec=20, delay_sec=15))
`,
            solution: md`def tumbling_window(ts, window_sec):
    start = (ts // window_sec) * window_sec
    return (start, start + window_sec)


def sliding_windows(ts, window_sec, slide_sec):
    last_start = (ts // slide_sec) * slide_sec
    first_start = max(0, ((ts - window_sec) // slide_sec + 1) * slide_sec)
    windows = []
    s = first_start
    while s <= last_start:
        if s <= ts < s + window_sec:
            windows.append((s, s + window_sec))
        s += slide_sec
    return windows


def process_watermarked_tumbling(events, window_sec, delay_sec):
    max_ts = None
    watermark = None
    open_sums = {}
    emitted = []
    dropped = 0

    for ts, amount in events:
        win = tumbling_window(ts, window_sec)
        if watermark is not None and win[1] <= watermark:
            dropped += 1
            continue

        open_sums[win] = open_sums.get(win, 0) + amount

        max_ts = ts if max_ts is None else max(max_ts, ts)
        watermark = max_ts - delay_sec

        to_close = sorted(w for w in open_sums if w[1] <= watermark)
        for w in to_close:
            emitted.append((w[0], w[1], open_sums.pop(w)))

    return {
        "emitted": emitted,
        "open": dict(open_sums),
        "dropped": dropped,
        "watermark": watermark,
    }


stream = [(10, 5), (25, 10), (12, 7), (45, 20), (14, 99)]
print(process_watermarked_tumbling(stream, window_sec=20, delay_sec=15))
`,
            hints: [
              'For `tumbling_window`, integer floor division `(ts // window_sec) * window_sec` snaps any timestamp down to its half-open bucket start.',
              'For `sliding_windows`, the latest window containing `ts` starts at `last_start = (ts // slide_sec) * slide_sec`. Walk backwards (or compute `first_start`) in steps of `slide_sec` while `s >= 0` and `ts < s + window_sec`.',
              'In `process_watermarked_tumbling`, check `watermark is not None and win[1] <= watermark` BEFORE adding `amount` — if closed, increment `dropped` and `continue`.',
              'After updating `max_ts` and `watermark = max_ts - delay_sec`, collect all keys `w` in `open_sums` with `w[1] <= watermark` sorted by `w[0]`, pop them into `emitted`.',
            ],
            solutionExplanation: md`Trace the sample stream \`[(10, 5), (25, 10), (12, 7), (45, 20), (14, 99)]\` with \`window_sec=20, delay_sec=15\`:
1. \`(10, 5)\` → window \`[0, 20) = 5\`, \`max=10\`, \`W = -5\`.
2. \`(25, 10)\` → window \`[20, 40) = 10\`, \`max=25\`, \`W = 10\`. \`[0, 20)\` stays open (\`20 > 10\`)!
3. \`(12, 7)\` (late!) → \`[0, 20)\` is still open, so it is **accepted** → \`[0, 20) = 12\`. \`max\` stays 25, \`W\` stays 10.
4. \`(45, 20)\` → \`[40, 60) = 20\`, \`max=45\`, \`W = 30\`. Now \`[0, 20)\` has \`end 20 <= 30\`, so \`(0, 20, 12)\` is **emitted and evicted** from memory!
5. \`(14, 99)\` (super-late!) → \`[0, 20)\` already closed (\`20 <= 30\`), so it is **dropped** (\`dropped = 1\`).`,
            tests: [
              {
                name: 'tumbling_window assigns half-open [start, end) buckets accurately',
                code: md`assert tumbling_window(0, 60) == (0, 60)
assert tumbling_window(59, 60) == (0, 60)
assert tumbling_window(60, 60) == (60, 120)
assert tumbling_window(125, 30) == (120, 150)`,
              },
              {
                name: 'sliding_windows finds all overlapping windows containing ts',
                code: md`assert sliding_windows(7, 10, 5) == [(0, 10), (5, 15)]
assert sliding_windows(2, 10, 5) == [(0, 10)]
assert sliding_windows(15, 10, 5) == [(10, 20), (15, 25)]
assert sliding_windows(10, 15, 5) == [(0, 15), (5, 20), (10, 25)]`,
              },
              {
                name: 'process_watermarked_tumbling accepts mildly late events, emits closed windows, and drops super-late events',
                code: md`stream = [(10, 5), (25, 10), (12, 7), (45, 20), (14, 99)]
res = process_watermarked_tumbling(stream, window_sec=20, delay_sec=15)
assert res["emitted"] == [(0, 20, 12)], f"Expected [(0, 20, 12)], got {res['emitted']}"
assert res["open"] == {(20, 40): 10, (40, 60): 20}, f"Unexpected open windows: {res['open']}"
assert res["dropped"] == 1, f"Expected 1 dropped event, got {res['dropped']}"
assert res["watermark"] == 30`,
              },
              {
                name: 'watermark monotonically advances and closes multiple windows in chronological order',
                code: md`stream = [(5, 1), (15, 2), (25, 3), (100, 4)]
res = process_watermarked_tumbling(stream, window_sec=10, delay_sec=20)
assert res["emitted"] == [(0, 10, 1), (10, 20, 2), (20, 30, 3)], f"Got {res['emitted']}"
assert res["open"] == {(100, 110): 4} and res["dropped"] == 0`,
              },
            ],
          },
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-microbatch-watermark-output-modes',
            title: 'Replay the worked timeline: micro-batch watermarks and output modes',
            difficulty: 'advanced',
            tags: ['streaming-watermarks', 'streaming-output-modes', 'spark-structured-streaming'],
            prompt: md`The previous exercise advanced the watermark after every record. Spark does it **once per trigger**. Build a small simulator of that model and replay the worked timeline from this lesson.

Implement \`run_microbatches(batches, window, delay, mode)\`:

- \`batches\` is a list of triggers; each trigger is a list of \`(event_time, amount)\` tuples. Times are integers (minutes after 10:00).
- \`window\` is the tumbling window size and \`delay\` the watermark delay. A window is the half-open pair \`(start, start + window)\` with \`start = (t // window) * window\`.
- \`mode\` is \`"append"\` or \`"update"\`; any other value must raise \`ValueError\`.

For every trigger, in order:

1. \`used\` is the watermark carried over from the previous trigger (\`None\` before the first event has ever been seen).
2. Each event whose window end is \`<= used\` is **late**: count it in \`dropped\` and skip it. Every other event adds its amount to that window's running total.
3. **Output** for this trigger:
   - \`append\`: every open window whose end is \`<= used\`, as \`(start, end, total)\`, sorted by \`start\`.
   - \`update\`: every window that **received at least one event in this trigger**, as \`(start, end, total)\` with its running total, sorted by \`start\`.
4. Evict (delete) every window whose end is \`<= used\` from state, in both modes.
5. After the trigger, update the largest event time seen across **all accepted and dropped events so far** and set the watermark for the next trigger to \`max_time - delay\`. An empty trigger changes nothing.

Return \`{"batches": [{"watermark": used, "output": [...], "dropped": n}, ...], "state": {(start, end): total}}\`, where \`state\` holds the windows still open at the end.`,
            starter: md`def run_microbatches(batches, window, delay, mode):
    # TODO: carry the watermark from trigger to trigger, drop late events,
    # produce append / update output, evict closed windows
    return {"batches": [], "state": {}}


timeline = [
    [(1, 10), (3, 20), (7, 5)],
    [(12, 8), (4, 6)],
    [(6, 4), (1, 100), (18, 3)],
    [(3, 50), (9, 2), (14, 7)],
    [(30, 1)],
    [],
]
print(run_microbatches(timeline, window=5, delay=10, mode="append"))
`,
            solution: md`def run_microbatches(batches, window, delay, mode):
    if mode not in ("append", "update"):
        raise ValueError("mode must be 'append' or 'update'")

    open_sums = {}
    max_time = None
    watermark = None
    results = []

    for batch in batches:
        used = watermark
        dropped = 0
        touched = set()

        for t, amount in batch:
            start = (t // window) * window
            win = (start, start + window)
            if used is not None and win[1] <= used:
                dropped += 1
                continue
            open_sums[win] = open_sums.get(win, 0) + amount
            touched.add(win)

        closed = sorted(w for w in open_sums if used is not None and w[1] <= used)
        if mode == "append":
            output = [(w[0], w[1], open_sums[w]) for w in closed]
        else:
            output = [(w[0], w[1], open_sums[w]) for w in sorted(touched)]

        for w in closed:
            del open_sums[w]

        for t, _ in batch:
            max_time = t if max_time is None else max(max_time, t)
        if max_time is not None:
            watermark = max_time - delay

        results.append({"watermark": used, "output": output, "dropped": dropped})

    return {"batches": results, "state": dict(open_sums)}
`,
            hints: [
              'Keep three pieces of state outside the loop: `open_sums` (window -> total), `max_time` and `watermark`. Both start as empty / `None`.',
              'At the top of each trigger copy `used = watermark`. Use `used` (not the freshly updated watermark) for every lateness check and eviction inside that trigger; the new watermark is computed only after the trigger.',
              'Late check: `used is not None and win[1] <= used`. Collect `touched` windows while you add accepted events; append-mode output is the sorted windows with `end <= used`, update-mode output is the sorted `touched` windows.',
              'Remember to delete the closed windows from `open_sums` in both modes, and only recompute `watermark = max_time - delay` when `max_time` is not `None`, so an empty trigger leaves the watermark untouched.',
            ],
            solutionExplanation: md`Replaying the lesson table with \`window=5, delay=10\`:

| Trigger | Watermark used | append output | update output | dropped |
|---|---|---|---|---|
| 1 | None | \`[]\` | \`[(0,5,30),(5,10,5)]\` | 0 |
| 2 | -3 | \`[]\` | \`[(0,5,36),(10,15,8)]\` | 0 |
| 3 | 2 | \`[]\` | \`[(0,5,136),(5,10,9),(15,20,3)]\` | 0 |
| 4 | 8 | \`[(0,5,136)]\` | \`[(5,10,11),(10,15,15)]\` | **1** |
| 5 | 8 | \`[]\` | \`[(30,35,1)]\` | 0 |
| 6 | 20 | \`[(5,10,11),(10,15,15),(15,20,3)]\` | \`[]\` | 0 |

Notice what the two modes teach. \`update\` shows window \`(0,5)\` three times with changing totals (30, 36, 136) and never shows it "finished", while \`append\` stays silent until trigger 4 and then writes the single correct value 136. The 50 that arrived in trigger 4 is dropped because the watermark computed from the \`t+18\` event in trigger 3 (18 - 10 = 8) had already passed the window end. Trigger 6 has no events at all and still produces output, because the watermark moved from 8 to 20 at the end of trigger 5.`,
            tests: [
              {
                name: 'append mode emits each window once, only after the watermark passes it',
                code: md`timeline = [
    [(1, 10), (3, 20), (7, 5)],
    [(12, 8), (4, 6)],
    [(6, 4), (1, 100), (18, 3)],
    [(3, 50), (9, 2), (14, 7)],
    [(30, 1)],
    [],
]
res = run_microbatches(timeline, window=5, delay=10, mode="append")
outs = [b["output"] for b in res["batches"]]
assert outs == [[], [], [], [(0, 5, 136)], [], [(5, 10, 11), (10, 15, 15), (15, 20, 3)]], f"append output was {outs}"
assert res["state"] == {(30, 35): 1}, f"state was {res['state']}"`,
              },
              {
                name: 'update mode emits changed windows every trigger and still evicts closed windows',
                code: md`timeline = [
    [(1, 10), (3, 20), (7, 5)],
    [(12, 8), (4, 6)],
    [(6, 4), (1, 100), (18, 3)],
    [(3, 50), (9, 2), (14, 7)],
    [(30, 1)],
    [],
]
res = run_microbatches(timeline, window=5, delay=10, mode="update")
outs = [b["output"] for b in res["batches"]]
assert outs == [
    [(0, 5, 30), (5, 10, 5)],
    [(0, 5, 36), (10, 15, 8)],
    [(0, 5, 136), (5, 10, 9), (15, 20, 3)],
    [(5, 10, 11), (10, 15, 15)],
    [(30, 35, 1)],
    [],
], f"update output was {outs}"
assert res["state"] == {(30, 35): 1}`,
              },
              {
                name: 'the watermark used in a trigger comes from the previous trigger and late events are dropped against it',
                code: md`timeline = [
    [(1, 10), (3, 20), (7, 5)],
    [(12, 8), (4, 6)],
    [(6, 4), (1, 100), (18, 3)],
    [(3, 50), (9, 2), (14, 7)],
    [(30, 1)],
    [],
]
res = run_microbatches(timeline, window=5, delay=10, mode="append")
assert [b["watermark"] for b in res["batches"]] == [None, -3, 2, 8, 8, 20], [b["watermark"] for b in res["batches"]]
assert [b["dropped"] for b in res["batches"]] == [0, 0, 0, 1, 0, 0]`,
              },
              {
                name: 'an empty trigger keeps the watermark, a first empty trigger leaves it None, and a bad mode raises ValueError',
                code: md`res = run_microbatches([[], [(20, 1)], [], []], window=10, delay=5, mode="append")
assert [b["watermark"] for b in res["batches"]] == [None, None, 15, 15], [b["watermark"] for b in res["batches"]]
assert res["batches"][2]["output"] == [] and res["state"] == {(20, 30): 1}
try:
    run_microbatches([], window=5, delay=1, mode="complete")
except ValueError:
    pass
else:
    raise AssertionError("mode 'complete' must raise ValueError")`,
              },
            ],
          },
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-sliding-window-count',
              prompt:
                'A sliding window has `window_size = 15 minutes` and `slide = 5 minutes`. Ignoring boundary startup at time 0, how many sliding windows does each event belong to?',
              options: ['1', '3', '5', '15'],
              answer: 1,
              explanation:
                'With a 15-minute window advancing every 5 minutes, `15 / 5 = 3` overlapping windows cover every event.',
              tags: ['streaming-windows'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-session-window-gap',
              prompt:
                'Unlike tumbling and sliding windows, session windows do not have a fixed wall-clock duration; a session stays open until no new event arrives for that key within the configured inactivity gap.',
              answer: true,
              explanation:
                'True. Session windows adapt dynamically per key (e.g., per `user_id`) and close once the gap since the previous event exceeds the threshold (commonly 30 minutes for clickstreams).',
              tags: ['streaming-windows'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p5-ex-sql-session-windows',
            title: 'Session windows in SQL (30-minute inactivity gap)',
            difficulty: 'advanced',
            tags: ['streaming-windows', 'sql-window-functions', 'spark-sql'],
            datasets: [],
            setup: md`CREATE TABLE clickstream_events (
  event_id   integer PRIMARY KEY,
  user_id    text NOT NULL,
  event_ts   timestamptz NOT NULL,
  event_type text NOT NULL
);

INSERT INTO clickstream_events (event_id, user_id, event_ts, event_type) VALUES
  -- u1: Session 1 (10:00 -> 10:25, 3 events), then 45m gap -> Session 2 (11:10 -> 11:20, 2 events)
  (1, 'u1', '2026-06-01T10:00:00Z', 'page_view'),
  (2, 'u1', '2026-06-01T10:15:00Z', 'add_to_cart'),
  (3, 'u1', '2026-06-01T10:25:00Z', 'checkout'),
  (4, 'u1', '2026-06-01T11:10:00Z', 'page_view'),
  (5, 'u1', '2026-06-01T11:20:00Z', 'purchase'),
  -- u2: Exactly 30m gap (12:00 -> 12:30) stays SAME session; 31m gap (12:30 -> 13:01) starts Session 2!
  (6, 'u2', '2026-06-01T12:00:00Z', 'page_view'),
  (7, 'u2', '2026-06-01T12:30:00Z', 'page_view'),
  (8, 'u2', '2026-06-01T13:01:00Z', 'purchase');`,
            prompt: md`Sessionizing clickstreams with a **30-minute inactivity gap** is one of the most famous SQL and Spark SQL interview problems!

Using \`clickstream_events(event_id, user_id, event_ts, event_type)\`:
1. For each \`user_id\` ordered by \`event_ts ASC, event_id ASC\`, a **new session starts** if:
   - it is the user's very first event (\`LAG(event_ts) IS NULL\`), **OR**
   - the gap since the user's previous event is **strictly greater than 30 minutes** (\`event_ts - LAG(event_ts) > INTERVAL '30 minutes'\`). Note: an exact 30-minute gap stays in the same session!
2. Assign each user's sessions sequential 1-based integers \`session_num\` (\`1, 2, ...\`) via a cumulative \`SUM(is_new_session) OVER (PARTITION BY user_id ORDER BY event_ts, event_id)\`.
3. Aggregate per \`(user_id, session_num)\` to return:
   - \`user_id\`
   - \`session_num\`
   - \`session_start\` (\`MIN(event_ts)\`)
   - \`session_end\` (\`MAX(event_ts)\`)
   - \`event_count\` (\`COUNT(*)\`)
4. Order by \`user_id ASC, session_num ASC\`.`,
            starter: md`-- Build 30-minute inactivity session windows over clickstream_events.
-- Columns: user_id, session_num, session_start, session_end, event_count
SELECT 1 AS placeholder;
`,
            solution: md`WITH with_gaps AS (
  SELECT
    event_id,
    user_id,
    event_ts,
    CASE
      WHEN LAG(event_ts) OVER (PARTITION BY user_id ORDER BY event_ts, event_id) IS NULL
        OR event_ts - LAG(event_ts) OVER (PARTITION BY user_id ORDER BY event_ts, event_id) > INTERVAL '30 minutes'
      THEN 1
      ELSE 0
    END AS is_new_session
  FROM clickstream_events
),
sessionized AS (
  SELECT
    user_id,
    event_ts,
    SUM(is_new_session) OVER (
      PARTITION BY user_id
      ORDER BY event_ts, event_id
    ) AS session_num
  FROM with_gaps
)
SELECT
  user_id,
  session_num,
  MIN(event_ts) AS session_start,
  MAX(event_ts) AS session_end,
  COUNT(*) AS event_count
FROM sessionized
GROUP BY user_id, session_num
ORDER BY user_id ASC, session_num ASC;
`,
            hints: [
              'Step 1 (CTE `with_gaps`): compute `LAG(event_ts) OVER (PARTITION BY user_id ORDER BY event_ts, event_id)` and flag `is_new_session = 1` when `prev_ts IS NULL` or `event_ts - prev_ts > INTERVAL \'30 minutes\'`, else `0`.',
              'Step 2 (CTE `sessionized`): run `SUM(is_new_session) OVER (PARTITION BY user_id ORDER BY event_ts, event_id) AS session_num`. Because the first event has `is_new_session = 1`, sessions start cleanly at 1!',
              'Step 3 (outer query): `GROUP BY user_id, session_num` to compute `MIN(event_ts)`, `MAX(event_ts)`, and `COUNT(*)`, ordered by `user_id ASC, session_num ASC`.',
            ],
            solutionExplanation: md`This 2-CTE **\`LAG\` + cumulative \`SUM\`** pattern works identically in PostgreSQL, Spark SQL, BigQuery, Snowflake, and DuckDB — and mirrors what Flink's or Spark's \`session_window("event_ts", "30 minutes")\` does incrementally on live streams! Notice how user \`u2\` tests the exact boundary condition: \`12:00 → 12:30\` (exactly 30 min) stays in Session 1, while \`12:30 → 13:01\` (31 min) opens Session 2.`,
            checks: [
              {
                type: 'resultMatches',
                name: 'Session windows match expected boundaries and event counts',
                ordered: true,
                expected: md`SELECT * FROM (VALUES
  ('u1', 1::bigint, '2026-06-01T10:00:00Z'::timestamptz, '2026-06-01T10:25:00Z'::timestamptz, 3::bigint),
  ('u1', 2::bigint, '2026-06-01T11:10:00Z'::timestamptz, '2026-06-01T11:20:00Z'::timestamptz, 2::bigint),
  ('u2', 1::bigint, '2026-06-01T12:00:00Z'::timestamptz, '2026-06-01T12:30:00Z'::timestamptz, 2::bigint),
  ('u2', 2::bigint, '2026-06-01T13:01:00Z'::timestamptz, '2026-06-01T13:01:00Z'::timestamptz, 1::bigint)
) AS t(user_id, session_num, session_start, session_end, event_count)
ORDER BY user_id, session_num;`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

At Kestrel Goods, the clickstream streaming job runs a 30-minute session window with a 15-minute watermark to publish live funnel conversion metrics, while the lakehouse keeps the raw event-time log so finance can run exact batch SQL sessionization whenever mobile clients sync hours later.`,
        },
      ],
      commonMistakes: [
        'Aggregating streaming business metrics by Processing Time, making historical replays corrupt dashboards',
        'Enabling event-time windowed aggregations without a watermark, causing state memory to grow unboundedly until OOM',
        'Double-counting boundary timestamps (treating windows as `[start, end]` inclusive on both ends instead of half-open `[start, end)`)',
        'Setting a watermark delay of 24 hours on an `append`-mode aggregation and wondering why zero rows appear for a whole day',
        'Using `complete` output mode with a watermark and expecting state to be cleaned (it never is)',
        'Calling `withWatermark` after the aggregation, or on a different column from the window column, so Spark keeps all state',
        'Forgetting `suppress(untilWindowCloses)` in Kafka Streams and publishing every intermediate window update as if it were final',
        'Treating a watermark as a guarantee that later data is dropped; Spark only guarantees that data inside the delay is kept',
      ],
      troubleshooting: [
        {
          problem: 'A watermarked streaming query produces zero output even though events are flowing in.',
          fix: 'Check two things: (1) Are timestamps advancing past `window_end + delay_threshold`? (2) Are your timestamps in **milliseconds** vs **seconds** or shifted by timezone (UTC vs local)? One bad future timestamp (e.g., year 2099!) can jump the watermark forward and silently drop every real event forever — always validate/clamp event timestamps at ingestion!',
        },
        {
          problem: 'Windowed results stop appearing in the morning even though events flow; the Spark UI shows the watermark frozen.',
          fix: 'The watermark only advances with data. Check each input of a join (`min` policy lets one idle stream hold everything back), each Kafka partition (Flink: add `withIdleness`), and look at `eventTime.watermark` in `lastProgress`. If one stream is legitimately sparse, accept `max` policy only if you can lose its late data.',
        },
        {
          problem: 'State size in `stateOperators.numRowsTotal` keeps growing although a watermark is set.',
          fix: 'Verify the four cleanup conditions: append/update mode, aggregation on the event-time column, `withWatermark` on that same column, and `withWatermark` before the aggregation. Complete mode never cleans state.',
        },
        {
          problem: 'Sessionization SQL assigns `session_num = 0` instead of `1` on the first event.',
          fix: 'Ensure the `CASE` condition emits `1` when `LAG(event_ts) IS NULL` (first event per user).',
        },
      ],
      references: [
        { title: 'Apache Spark — Structured Streaming Window Operations & Watermarking', url: 'https://spark.apache.org/docs/latest/structured-streaming-programming-guide.html#window-operations-on-event-time', publisher: APACHE },
        { title: 'Apache Spark — Structured Streaming: Handling Late Data and Watermarking', url: 'https://spark.apache.org/docs/latest/streaming/apis-on-dataframes-and-datasets.html', publisher: APACHE },
        { title: 'Apache Flink — Generating Watermarks (bounded out-of-orderness, idle sources)', url: 'https://nightlies.apache.org/flink/flink-docs-stable/docs/dev/datastream/event-time/generating_watermarks/', publisher: APACHE },
        { title: 'Apache Flink — Windows (allowed lateness, side output for late data)', url: 'https://nightlies.apache.org/flink/flink-docs-stable/docs/dev/datastream/operators/windows/', publisher: APACHE },
        { title: 'Apache Kafka Streams — TimeWindows (grace period)', url: 'https://kafka.apache.org/42/javadoc/org/apache/kafka/streams/kstream/TimeWindows.html', publisher: APACHE },
        { title: 'Apache Kafka Streams — Suppressed (untilWindowCloses)', url: 'https://kafka.apache.org/42/javadoc/org/apache/kafka/streams/kstream/Suppressed.html', publisher: APACHE },
        { title: 'PostgreSQL — Window Functions (LAG & Cumulative SUM)', url: 'https://www.postgresql.org/docs/current/functions-window.html', publisher: PG },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p5-stateful-streaming-checkpointing',
      title: 'Stateful processing, checkpointing, and backpressure',
      summary:
        'How streaming engines store millions of keys reliably across crashes using RocksDB state stores and checkpoint write-ahead logs, achieve end-to-end exactly-once semantics, and survive traffic spikes with backpressure.',
      minutes: 55,
      tier: 'local',
      objectives: [
        'Distinguish stateless vs stateful streaming operators and explain how RocksDB prevents JVM GC pauses on large state',
        'Trace the three checkpoint artifacts (offsets WAL, state snapshots, commits log) during crash recovery',
        'State the three architectural requirements for true end-to-end exactly-once streaming',
        'Apply backpressure controls (maxOffsetsPerTrigger, Kafka buffering) so sudden traffic spikes do not OOM executors',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Stateless vs Stateful stream processing

Not every streaming job carries memory of the past:
- **Stateless pipelines** (JSON parsing, schema validation, PII masking, filtering, enriching against a small static lookup) process each record independently. If a worker dies, another worker picks up the Kafka offset and continues — zero memory lost.
- **Stateful pipelines** remember past events across batches: **windowed aggregations** (\`sum\` per 5-minute window), **stream deduplication** (\`dropDuplicatesWithinWatermark(["event_id"])\`), **stream-stream joins** (joining \`orders\` with \`payments\` arriving within 15 minutes), and **sessionization**.

Where does that state live?
- **JVM Heap HashMap (legacy default in Spark):** Fast for small state (< few hundred thousand keys), but once state reaches tens of millions of keys, **JVM Garbage Collection pauses** freeze executors for 30+ seconds and crash with OOM!
- **RocksDB State Store (production standard in Spark 3.2+ and 4.x, and in Apache Flink):** Stores state in native off-heap C++ memory + local NVMe SSD, flushing incremental **delta snapshots** asynchronously to durable object storage (S3 / GCS / local disk). Supports tens of millions of keys with predictable millisecond latency!

## Checkpointing: how streaming survives crashes deterministically

When a Spark Structured Streaming job crashes at 03:14 AM halfway through Batch #412, how does it restart without losing events OR double-counting Batch #412 into its running totals?

Through a durable **Checkpoint Directory** (\`.option("checkpointLocation", "s3://kestrel-checkpoints/orders_agg/")\`) containing three synchronized logs:

1. **\`offsets/\` (Write-Ahead Log — written BEFORE processing):** Before executing Batch 412, the Driver writes the exact Kafka offset range \`{partition 0: [1000..1500), partition 1: [800..1300)}\` to \`offsets/412\`.
2. **\`state/\` (Versioned state snapshots):** Executors load state version \`411\`, process offsets \`412\`, and write versioned state checkpoint \`412\` to durable storage.
3. **\`commits/\` (Completion marker — written AFTER sink succeeds):** Only after the sink commits Batch 412 does the Driver write \`commits/412\`.

**On restart after a crash:**
- If \`offsets/412\` exists **without** \`commits/412\`, the engine knows Batch 412 did **not** finish cleanly! It loads **state version \`411\`** (discarding any partial \`412\` state), re-reads the **exact** offset range recorded in \`offsets/412\`, recomputes Batch 412 deterministically, writes to the idempotent sink, and writes \`commits/412\`.

\`\`\`mermaid
flowchart LR
  S["1. Record exact Kafka offsets<br/>into offsets/412 (WAL)"] --> E["2. Load state/411 &<br/>process Batch 412"]
  E --> ST["3. Persist state/412<br/>(RocksDB delta snapshot)"]
  ST --> SK["4. Write Batch 412 to<br/>Idempotent / ACID Sink"]
  SK --> CM["5. Write commits/412<br/>(Batch complete!)"]
  SK -. "CRASH before step 5:<br/>Restart reloads state/411<br/>& replays offsets/412" .-> E
\`\`\``,
        },
        {
          type: 'text',
          md: md`## End-to-end Exactly-Once: the three required links

A streaming framework alone **cannot** give you end-to-end exactly-once! All **three** links in the chain must cooperate:

1. **Replayable source:** Can re-serve the exact same offset range on recovery (Kafka, Kinesis, S3/cloud files). *A raw TCP socket is NOT replayable!*
2. **Deterministic, checkpointed processor:** Records input offsets and versioned state atomically (Spark Structured Streaming with \`checkpointLocation\`, Flink with Chandy-Lamport checkpoints).
3. **Idempotent or transactional sink:** Absorbs replayed batches cleanly — e.g., **Apache Iceberg / Delta Lake** (tracks \`(appId, batchId)\` in its transaction log to ignore duplicate batch commits!), **Parquet file sink** (uses its \`_spark_metadata\` commit log), or **PostgreSQL \`INSERT ... ON CONFLICT\`** upserts (which you wrote in Module 3!).

## Backpressure: surviving a 10× Black Friday surge

What happens when Kestrel Goods sends a push notification and incoming Kafka traffic spikes from 5,000 events/sec to 50,000 events/sec — exceeding what your 4-node streaming job can process?

Without **backpressure** (rate limiting), Spark tries to swallow all 50,000 events/sec in a single gigantic micro-batch → Shuffle Spill → Executor OOM → crash loop → even bigger backlog on restart (a **death spiral**)!

Three defensive layers stop death spirals:
1. **Use Kafka as a durable shock absorber:** Disk retention holds hours/days of burst traffic safely while consumers chew through it at steady maximum speed.
2. **Cap every micro-batch explicitly:** Set **\`maxOffsetsPerTrigger\`** (for Kafka, e.g., \`50000\`) or **\`maxFilesPerTrigger\`** (for S3/file drops, e.g., \`100\`). Each micro-batch stays inside your executor RAM envelope — latency temporarily rises (lag grows) while stability stays 100%, and lag drains cleanly once the spike passes!
3. **Alert on lag + drain rate:** Autoscale workers (up to Kafka partition count!) if \`produce_rate > consume_rate\` persists.

### Stream-stream joins & stateful deduplication (bounding state on BOTH sides!)

Two real-world stateful operators surprise beginners because their state grows silently without explicit bounds:

1. **Streaming deduplication (\`dropDuplicatesWithinWatermark\`):**
   Calling plain \`stream_df.dropDuplicates(["event_id"])\` without a watermark tells Spark to remember **every \`event_id\` since the beginning of time**! Always attach a watermark so old IDs expire automatically:
   \`\`\`python
   deduped = (
       raw_orders
       .withWatermark("event_ts", "2 hours")
       .dropDuplicatesWithinWatermark(["event_id"])
   )
   \`\`\`
2. **Stream-stream joins (e.g., \`orders\` joined to \`payments\`):**
   To match an order against a payment arriving minutes later without buffering both streams forever, Spark requires **watermarks on BOTH streams** plus a **time-range join condition** bounding how long unmatched rows stay in state:
   \`\`\`python
   orders_wm = orders_stream.withWatermark("order_ts", "15 minutes")
   payments_wm = payments_stream.withWatermark("paid_ts", "15 minutes")

   matched = orders_wm.join(
       payments_wm,
       F.expr("""
           order_id = pay_order_id AND
           paid_ts >= order_ts AND
           paid_ts <= order_ts + INTERVAL 30 MINUTES
       """),
       how="inner",
   )
   \`\`\`
   Once the payment watermark passes \`order_ts + 30 minutes\`, Spark safely evicts the order from RocksDB state!

### Configuring RocksDB state store cleanly

\`\`\`python
spark.conf.set(
    "spark.sql.streaming.stateStore.providerClass",
    "org.apache.spark.sql.execution.streaming.state.RocksDBStateStoreProvider",
)
spark.conf.set("spark.sql.streaming.stateStore.rocksdb.changelogCheckpointing.enabled", "true")
\`\`\`
Enabling **changelog checkpointing** uploads only incremental key deltas per micro-batch instead of rewriting full RocksDB SST snapshots to S3 every 30 seconds — cutting checkpoint latency and S3 PUT costs dramatically!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-checkpoint-recovery',
              prompt:
                'A Spark Structured Streaming job crashes AFTER writing partial results for Batch 412, but BEFORE `commits/412` is written. What happens when the job restarts?',
              options: [
                'It skips Batch 412 and starts at Batch 413 to avoid duplicates',
                'It restores state version 411, re-reads the exact offset range saved in `offsets/412`, recomputes Batch 412, writes to the idempotent sink, and writes `commits/412`',
                'It deletes the checkpoint directory and starts from offset 0',
                'It crashes permanently until an engineer edits `commits/412` by hand',
              ],
              answer: 1,
              explanation:
                'Because `offsets/412` exists without `commits/412`, Spark restores the last committed state (411) and deterministically replays the exact offset range of Batch 412.',
              tags: ['streaming-checkpointing', 'streaming-exactly-once'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-backpressure-option',
              prompt:
                'Which Spark Structured Streaming Kafka source option caps how many messages a single micro-batch pulls, protecting executors from OOM during sudden traffic spikes or backlog replays?',
              options: [
                '`spark.speculation`',
                '`maxOffsetsPerTrigger`',
                '`enable.auto.commit`',
                '`autoBroadcastJoinThreshold`',
              ],
              answer: 1,
              explanation:
                '`maxOffsetsPerTrigger` bounds the maximum number of Kafka records processed per micro-batch, providing clean backpressure during spikes and catch-up replays.',
              tags: ['streaming-backpressure', 'spark-streaming'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'mistake',
          title: 'Never delete a production checkpoint casually (and never share one across two queries!)',
          md: md`1. **One query = one checkpoint directory.** Pointing two streaming queries at the same \`checkpointLocation\` corrupts both immediately.
2. **Changing stateful query logic** (like changing aggregation keys or window duration) is often incompatible with an existing checkpoint's serialized state schema — deploy a versioned checkpoint path (e.g., \`.../v2/\`) and plan a clean cutover/backfill rather than silently deleting \`v1\` while live traffic flows.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-eos-three-links',
              prompt:
                'A pipeline reads from a raw TCP socket (non-replayable), processes with Spark checkpoints, and writes to an idempotent Iceberg table. Does it achieve end-to-end exactly-once?',
              options: [
                'Yes — Iceberg alone guarantees exactly-once',
                'Yes — Spark checkpoints replay the TCP socket',
                'No — a raw TCP socket is not a replayable source, so data in flight during a crash is permanently lost',
                'Only if `maxOffsetsPerTrigger` is set',
              ],
              answer: 2,
              explanation:
                'End-to-end exactly-once requires ALL THREE links: replayable source (e.g., Kafka/S3) + checkpointed deterministic processor + idempotent/transactional sink.',
              tags: ['streaming-exactly-once'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-rocksdb-state',
              prompt:
                'Switching Spark’s streaming state store from the default in-heap HashMap to RocksDB helps prevent long JVM garbage collection pauses when maintaining millions of active state keys.',
              answer: true,
              explanation:
                'True. RocksDB manages state in off-heap native memory and local disk with incremental snapshots, avoiding huge JVM heap GC pauses.',
              tags: ['streaming-state', 'spark-streaming'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-stream-checkpoint-recovery',
            title: 'Micro-batch checkpointing, backpressure, and crash recovery',
            difficulty: 'advanced',
            tags: ['streaming-checkpointing', 'streaming-backpressure', 'streaming-exactly-once'],
            prompt: md`Simulate a rate-limited, checkpointed stateful streaming engine (like Spark Structured Streaming)!

You are given a Kafka-like source \`log\`: a list of \`(key, amount)\` tuples where the list index is the offset (\`0, 1, 2, ...\`).
A \`checkpoint\` dict persists durable metadata across restarts:
\`\`\`python
checkpoint = {
    "offsets": {},   # batch_id -> (start_offset, end_offset) WAL
    "state": {},     # batch_id -> dict snapshot of cumulative {key: total}
    "commits": set(),# set of committed batch_ids
}
\`\`\`
A \`sink\` dict represents an **idempotent sink** keyed by \`batch_id\`: \`sink[batch_id] = dict_snapshot_of_batch_totals\`.

Implement \`run_stream(log, max_offsets_per_trigger, checkpoint, sink, crash_before_commit_batch=None)\`:
1. **Determine starting \`batch_id\`:**
   - If \`checkpoint["commits"]\` is empty, \`last_committed = -1\`, \`current_state = {}\`, \`next_offset = 0\`.
   - Else \`last_committed = max(checkpoint["commits"])\`, \`current_state = dict(checkpoint["state"][last_committed])\`, \`next_offset = checkpoint["offsets"][last_committed][1]\`.
   - Set \`batch_id = last_committed + 1\`.
2. **Loop while work remains** (either an uncommitted WAL entry exists at \`batch_id in checkpoint["offsets"]\` OR \`next_offset < len(log)\`):
   - **Step A (WAL):** If \`batch_id\` is already in \`checkpoint["offsets"]\` (recovering an uncommitted crashed batch!), reuse its exact \`(start, end) = checkpoint["offsets"][batch_id]\`. Otherwise slice at most \`max_offsets_per_trigger\` records: \`start = next_offset\`, \`end = min(len(log), start + max_offsets_per_trigger)\`, and save \`checkpoint["offsets"][batch_id] = (start, end)\`.
   - **Step B (Compute & State Snapshot):** Copy \`new_state = dict(current_state)\`, apply every \`(k, amt)\` in \`log[start:end]\` (\`new_state[k] = new_state.get(k, 0) + amt\`), and save \`checkpoint["state"][batch_id] = dict(new_state)\`.
   - **Step C (Idempotent Sink):** Write \`sink[batch_id] = dict(new_state)\`.
   - **Step D (Simulated crash):** If \`crash_before_commit_batch is not None and batch_id == crash_before_commit_batch\`, **stop immediately** and return \`{"batches_committed": len(checkpoint["commits"]), "state": dict(current_state), "crashed": True}\` (notice \`commits\` does NOT include \`batch_id\`, and \`current_state\` stays at last committed!).
   - **Step E (Commit):** Add \`batch_id\` to \`checkpoint["commits"]\`, advance \`current_state = new_state\`, \`next_offset = end\`, \`batch_id += 1\`.
3. Return \`{"batches_committed": len(checkpoint["commits"]), "state": dict(current_state), "crashed": False}\`.`,
            starter: md`def run_stream(log, max_offsets_per_trigger, checkpoint, sink, crash_before_commit_batch=None):
    """Rate-limited stateful micro-batch processor with WAL checkpoints and crash recovery."""
    return {"batches_committed": 0, "state": {}, "crashed": False}


log = [("DE", 10), ("FR", 20), ("DE", 15), ("FR", 5), ("ES", 30)]
ckpt = {"offsets": {}, "state": {}, "commits": set()}
sink = {}
r1 = run_stream(log, max_offsets_per_trigger=2, checkpoint=ckpt, sink=sink, crash_before_commit_batch=1)
print("Run 1 (crash at batch 1):", r1)
r2 = run_stream(log, max_offsets_per_trigger=2, checkpoint=ckpt, sink=sink)
print("Run 2 (recovery):", r2)
`,
            solution: md`def run_stream(log, max_offsets_per_trigger, checkpoint, sink, crash_before_commit_batch=None):
    """Rate-limited stateful micro-batch processor with WAL checkpoints and crash recovery."""
    if checkpoint["commits"]:
        last_committed = max(checkpoint["commits"])
        current_state = dict(checkpoint["state"][last_committed])
        next_offset = checkpoint["offsets"][last_committed][1]
    else:
        last_committed = -1
        current_state = {}
        next_offset = 0

    batch_id = last_committed + 1

    while batch_id in checkpoint["offsets"] or next_offset < len(log):
        if batch_id in checkpoint["offsets"]:
            start, end = checkpoint["offsets"][batch_id]
        else:
            start = next_offset
            end = min(len(log), start + max_offsets_per_trigger)
            checkpoint["offsets"][batch_id] = (start, end)

        new_state = dict(current_state)
        for k, amt in log[start:end]:
            new_state[k] = new_state.get(k, 0) + amt

        checkpoint["state"][batch_id] = dict(new_state)
        sink[batch_id] = dict(new_state)

        if crash_before_commit_batch is not None and batch_id == crash_before_commit_batch:
            return {
                "batches_committed": len(checkpoint["commits"]),
                "state": dict(current_state),
                "crashed": True,
            }

        checkpoint["commits"].add(batch_id)
        current_state = new_state
        next_offset = end
        batch_id += 1

    return {
        "batches_committed": len(checkpoint["commits"]),
        "state": dict(current_state),
        "crashed": False,
    }


log = [("DE", 10), ("FR", 20), ("DE", 15), ("FR", 5), ("ES", 30)]
ckpt = {"offsets": {}, "state": {}, "commits": set()}
sink = {}
r1 = run_stream(log, max_offsets_per_trigger=2, checkpoint=ckpt, sink=sink, crash_before_commit_batch=1)
print("Run 1 (crash at batch 1):", r1)
r2 = run_stream(log, max_offsets_per_trigger=2, checkpoint=ckpt, sink=sink)
print("Run 2 (recovery):", r2)
`,
            hints: [
              'Always restore `current_state` from `checkpoint["state"][last_committed]` (NOT from an uncommitted batch!), making a fresh `dict(...)` copy so you never mutate old snapshots.',
              'If `batch_id in checkpoint["offsets"]`, reuse that exact `(start, end)` range — even if `max_offsets_per_trigger` changed between runs, real Spark replays the WAL range verbatim!',
              'Otherwise take `start = next_offset` and `end = min(len(log), start + max_offsets_per_trigger)` and record it in `checkpoint["offsets"][batch_id]`.',
              'Write `checkpoint["state"][batch_id]` and `sink[batch_id]` BEFORE checking `crash_before_commit_batch`. Only add to `checkpoint["commits"]` if no crash occurred.',
            ],
            solutionExplanation: md`Look at why this recovery mechanism is bulletproof:

1. **Backpressure:** With 5 records and \`max_offsets_per_trigger=2\`, the engine processes 3 small batches: \`[0:2)\`, \`[2:4)\`, \`[4:5)\`.
2. **Crash before commit:** Batch 0 commits cleanly (\`{"DE": 10, "FR": 20}\`). Batch 1 records \`offsets[1] = (2, 4)\` and writes \`sink[1]\`, then crashes before adding \`1\` to \`commits\`.
3. **Exact recovery:** On restart, the engine loads \`state[0]\` (\`{"DE": 10, "FR": 20}\`), sees uncommitted \`offsets[1] = (2, 4)\`, replays offsets \`2..4\` cleanly (so \`DE\` becomes \`25\`, NOT \`40\`!), idempotently overwrites \`sink[1]\`, commits Batch 1, and finishes Batch 2 (\`{"DE": 25, "FR": 25, "ES": 30}\`).`,
            tests: [
              {
                name: 'Normal run respects max_offsets_per_trigger and commits every batch',
                code: md`log = [("DE", 10), ("FR", 20), ("DE", 15), ("FR", 5), ("ES", 30)]
ckpt = {"offsets": {}, "state": {}, "commits": set()}
sink = {}
res = run_stream(log, 2, ckpt, sink)
assert res == {"batches_committed": 3, "state": {"DE": 25, "FR": 25, "ES": 30}, "crashed": False}, f"Got {res}"
assert ckpt["offsets"] == {0: (0, 2), 1: (2, 4), 2: (4, 5)}
assert ckpt["commits"] == {0, 1, 2}`,
              },
              {
                name: 'Crash before commit recovers without double-counting state or sink rows',
                code: md`log = [("DE", 10), ("FR", 20), ("DE", 15), ("FR", 5), ("ES", 30)]
ckpt = {"offsets": {}, "state": {}, "commits": set()}
sink = {}
r1 = run_stream(log, 2, ckpt, sink, crash_before_commit_batch=1)
assert r1["crashed"] is True and r1["batches_committed"] == 1
assert r1["state"] == {"DE": 10, "FR": 20}, f"Last committed state should be batch 0: {r1}"
assert 1 in ckpt["offsets"] and 1 not in ckpt["commits"]

# Restart — even if max_offsets_per_trigger changes, uncommitted batch 1 replays its WAL range!
r2 = run_stream(log, 10, ckpt, sink)
assert r2 == {"batches_committed": 3, "state": {"DE": 25, "FR": 25, "ES": 30}, "crashed": False}, f"Got {r2}"
assert ckpt["offsets"][1] == (2, 4), "Uncommitted batch must replay its recorded WAL range"
assert sink[2] == {"DE": 25, "FR": 25, "ES": 30}`,
              },
              {
                name: 'Crash on very first batch (batch 0) recovers cleanly from empty state',
                code: md`log = [("A", 7), ("A", 3)]
ckpt = {"offsets": {}, "state": {}, "commits": set()}
sink = {}
r1 = run_stream(log, 1, ckpt, sink, crash_before_commit_batch=0)
assert r1 == {"batches_committed": 0, "state": {}, "crashed": True}
r2 = run_stream(log, 1, ckpt, sink)
assert r2 == {"batches_committed": 2, "state": {"A": 10}, "crashed": False}`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

Every production Spark Structured Streaming or Flink job stores checkpoints in durable, versioned object storage (S3 / GCS / ADLS), enables RocksDB state storage for large joins/aggregations, and sets \`maxOffsetsPerTrigger\` before ever going live. That way, when an upstream producer replays 10 million messages at 2 AM, the pipeline calmly processes 50,000 messages per micro-batch until lag hits zero — without waking the on-call engineer.`,
        },
        // p5-extra-marker-p5-stateful-streaming-checkpointing
        {
          type: 'text',
          md: md`## Anatomy of a checkpoint and the rules for changing a running query

A checkpoint directory is not a black box, and knowing its parts turns scary incidents into routine ones. For a Kafka → Spark → Delta job, the directory under \`checkpointLocation\` contains:

| Path | Contents | What breaks if it is lost |
|---|---|---|
| \`offsets/\` | the *planned* end offsets for each micro-batch, written **before** processing (the write-ahead log) | Spark cannot know which input range to replay |
| \`commits/\` | one marker per batch that has *finished* and been written to the sink | Spark cannot tell completed from in-flight batches |
| \`state/<operator>/<partition>/\` | versioned state store files (RocksDB snapshots + changelogs) | aggregations, joins and dedup restart from empty |
| \`metadata\` | the query id | the query is treated as new |

Recovery logic is therefore simple: on restart Spark finds the latest batch N in \`offsets/\`; if \`commits/N\` exists it plans N+1, otherwise it **re-runs batch N with the same offsets**. Because the same input range is reprocessed and the sink commit is idempotent (keyed by batch id, e.g. Delta's transaction log), the output is not duplicated. That is the whole "exactly-once with replayable source + idempotent sink" contract.

### What you may and may not change between restarts

The official guide has a section on *Recovery Semantics after Changes in a Streaming Query*. In practice:

- **Safe:** changing the trigger interval, adding/removing a \`filter\` or a \`select\` that does not change the stateful operators, changing \`maxOffsetsPerTrigger\`, upgrading Spark patch versions.
- **Unsafe:** changing the **grouping keys or aggregation expressions** of a stateful query, changing the number of \`spark.sql.shuffle.partitions\` (state is partitioned by it and cannot be re-split), changing the output mode, changing the sink type, or changing the join type. Spark either fails at start with a state-schema mismatch or, worse, silently reads incompatible state.
- **Two queries must never share one checkpoint directory.** Each writes its own \`offsets/\` entries; they corrupt each other within minutes.

When you must make an unsafe change, the standard playbook is a **migration, not an edit**: start the new query with a **new checkpoint path** and a starting offset equal to the old query's last committed offsets (or a backfill from the lakehouse, since the sink holds the truth), run both until outputs agree, then retire the old one. Teams that skip this step end up deleting a checkpoint "to fix the error", which resets state *and* offsets and reprocesses from \`startingOffsets\` (often \`earliest\`, i.e. weeks of duplicate data).

### Sizing and cleaning state

State grows with \`distinct keys x retained time\`. Estimate before you ship: 20 million active sessions x 200 bytes per key = 4 GB, and RocksDB overhead typically doubles that on disk. Use \`withWatermark\` plus a bounded \`dropDuplicatesWithinWatermark\`/window so Spark can delete old keys, and watch \`numRowsTotal\` and \`stateOperators[].memoryUsedBytes\` in \`query.lastProgress\`. A steadily rising \`numRowsTotal\` is the signature of a missing watermark. With \`transformWithState\` you get per-key **TTL** for the same purpose.

### Operational checklist

1. Checkpoint on **durable object storage** (S3/GCS/ADLS), never local \`/tmp\` on an executor.
2. Enable \`changelogCheckpointing\` for RocksDB so commits upload deltas, not full snapshots.
3. Alert on *batch duration > trigger interval* (the query is falling behind) and on \`inputRowsPerSecond\` vs \`processedRowsPerSecond\`.
4. Version your checkpoint paths (\`.../orders_v3/\`) so a deliberate state reset is an explicit decision in code review.`,
        },
        {
          type: 'quiz',
          questions: [
            {"kind": "mcq", "id": "p5-ck-q-extra1", "prompt": "On restart, Spark finds batch 57 in `offsets/` but no `commits/57`. What does it do?", "options": ["Skips batch 57", "Re-runs batch 57 with the same planned offsets; the idempotent sink prevents duplicates", "Deletes the checkpoint", "Re-reads the topic from earliest"], "answer": 1, "explanation": "offsets/ is the write-ahead log: the range was planned but not confirmed complete, so it is replayed deterministically.", "tags": ["checkpointing", "exactly-once"]},
            {"kind": "mcq", "id": "p5-ck-q-extra2", "prompt": "You must change the grouping key of a running stateful aggregation. What is the safest approach?", "options": ["Edit the code and restart on the same checkpoint", "Delete only the state/ folder", "Deploy the new query on a new checkpoint path, validate against the old output, then retire the old query", "Increase shuffle.partitions"], "answer": 2, "explanation": "State is keyed by the old grouping expressions; incompatible changes require a fresh checkpoint and a planned backfill/overlap.", "tags": ["checkpointing", "state-store"]}
          ],
        },
      ],
      commonMistakes: [
        'Storing Spark checkpoints in `/tmp` — local container restarts wipe `/tmp`, destroying offset history and state',
        'Omitting `maxOffsetsPerTrigger` on Kafka streams, causing OOM death spirals after downtime or traffic spikes',
        'Assuming checkpointing alone gives exactly-once when writing to a non-idempotent sink (like plain `INSERT` without `ON CONFLICT`)',
        'Leaving default JVM HashMap state store enabled on multi-million-key stream-stream joins',
      ],
      troubleshooting: [
        {
          problem: 'Executors hit long GC pauses and eventually fail with OOM after a streaming job has been running smoothly for 3 days.',
          fix: 'Unbounded state growth! Check whether you forgot `.withWatermark(...)` on an aggregation/deduplication/stream-stream join, and enable RocksDB state store (`spark.sql.streaming.stateStore.providerClass = org.apache.spark.sql.execution.streaming.state.RocksDBStateStoreProvider`).',
        },
        {
          problem: 'After a code deploy, Spark refuses to restart from the old checkpoint with `Stateful operator schema mismatch`.',
          fix: 'You modified stateful aggregation keys or window structure incompatibly. Deploy to a new versioned `checkpointLocation` (e.g. `.../v2`) starting from the appropriate Kafka timestamp/offset.',
        },
      ],
      references: [
        { title: 'Apache Spark — Structured Streaming Checkpointing & Recovery', url: 'https://spark.apache.org/docs/latest/structured-streaming-programming-guide.html#recovering-from-failures-with-checkpointing', publisher: APACHE },
        { title: 'Apache Spark — RocksDB State Store Configuration', url: 'https://spark.apache.org/docs/latest/structured-streaming-programming-guide.html#rocksdb-state-store-implementation', publisher: APACHE },
        { title: 'Apache Spark — Structured Streaming + Kafka Integration Guide', url: 'https://spark.apache.org/docs/latest/structured-streaming-kafka-integration.html', publisher: APACHE },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p5-spark-structured-streaming',
      title: 'Spark Structured Streaming in practice',
      summary:
        'Unify batch and streaming with Spark’s unbounded-table model: readStream/writeStream, output modes (append, update, complete), triggers including cost-saving availableNow, and an 8 GB-safe local streaming recipe.',
      minutes: 55,
      tier: 'local',
      objectives: [
        'Explain Spark Structured Streaming’s "stream as an unbounded table" abstraction',
        'Select the valid output mode (append, update, complete) for stateless and watermarked/unwatermarked stateful queries',
        'Choose among default, processingTime, and availableNow triggers to balance latency against cloud compute cost',
        'Run a real PySpark Structured Streaming job locally on macOS or an 8 GB Linux laptop using zero-dependency file or rate sources',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## The unbounded-table abstraction

Spark Structured Streaming's killer idea is radical simplicity: **treat a live stream as an ever-growing input table**, and run the **exact same PySpark DataFrame / Catalyst code** you already learned in Module 2!

Every trigger interval, newly arrived events append to the unbounded Input Table, Spark runs your DataFrame query incrementally, updates the **Result Table**, and writes changed rows to your Sink according to the chosen **Output Mode**.

\`\`\`mermaid
flowchart LR
  I["Unbounded Input Stream<br/>(Kafka / File Drops / Rate)"] -- "New micro-batch rows" --> Q["Incremental Catalyst Query<br/>(withWatermark + window + agg)"]
  Q --> R["Result Table<br/>(State Store)"]
  R -- "Append / Update / Complete" --> S["Sink<br/>(Parquet / Iceberg / Kafka / Console)"]
\`\`\`

## Output modes: Append vs Update vs Complete

Choosing the wrong output mode is the #1 runtime error beginners hit in Structured Streaming:

| Output Mode | What gets written to the Sink each micro-batch? | Supported queries | When to use |
|---|---|---|---|
| **\`append\`** | **Only final, immutable new rows** that will never change again | Stateless transforms; **watermarked** aggregations (emits a window *only* once \`window_end <= watermark\`) | **Required** for append-only file/Parquet sinks! Rejects aggregations *without* a watermark! |
| **\`update\`** | **Only rows created or updated** since the previous micro-batch | Stateless transforms; any aggregation (with or without watermark) | Upsert sinks (PostgreSQL via \`foreachBatch\`, Kafka, Iceberg/Delta \`MERGE\`) wanting low-latency partial updates |
| **\`complete\`** | **The ENTIRE Result Table** rewritten every single micro-batch | Aggregations only (cannot use on plain stateless streams) | Small summary dashboards (< few thousand rows); **never** use on unbounded high-cardinality keys! |

## Triggers: balancing latency against cloud spend

A **Trigger** controls *when* Spark executes the next micro-batch:
- **Default (unspecified):** Starts the next micro-batch the millisecond the previous one finishes.
- **\`processingTime="30 seconds"\`:** Runs a micro-batch every 30 seconds — smooth, predictable cadence; avoids creating tiny Parquet files every 500 ms.
- **\`availableNow=True\` (the FinOps superpower!):** Processes **all** currently available new data in rate-limited micro-batches (honoring \`maxOffsetsPerTrigger\` / \`maxFilesPerTrigger\`), updates the checkpoint, and **shuts the cluster down automatically!**

> **Why senior teams love \`trigger(availableNow=True)\`:** If analysts only need fresh tables every 15 minutes (or hourly), running an Airflow/cron-scheduled Spark job with \`availableNow=True\` gives you **full incremental streaming state, watermarks, and checkpoint bookmarks** while paying for compute only 5 minutes per hour instead of 24/7 — cutting Spark bills by **80–90%**!`,
        },
        {
          type: 'text',
          md: md`## Local PySpark Structured Streaming recipe (macOS & 8 GB Linux — zero Kafka required!)

You can run real Spark Structured Streaming on your 8 GB laptop in 10 seconds using a local JSON drop folder (\`data/stream_in/\`) — no Docker or Kafka broker needed — or pair it with Redpanda (\`--memory 256M\`) using \`--packages org.apache.spark:spark-sql-kafka-0-10_2.13:4.3.0\`.

\`\`\`python
from pyspark.sql import SparkSession, functions as F
from pyspark.sql.types import StructType, StructField, StringType, DoubleType, TimestampType

spark = (
    SparkSession.builder
    .appName("kestrel-local-streaming")
    .master("local[2]")
    .config("spark.driver.memory", "1g")
    .config("spark.sql.shuffle.partitions", "4")  # critical on 8 GB laptop!
    .getOrCreate()
)

schema = StructType([
    StructField("order_id", StringType(), False),
    StructField("country", StringType(), False),
    StructField("amount", DoubleType(), False),
    StructField("event_ts", TimestampType(), False),
])

raw_stream = (
    spark.readStream
    .schema(schema)
    .option("maxFilesPerTrigger", 2)  # backpressure cap!
    .json("data/stream_in/")
)

windowed = (
    raw_stream
    .withWatermark("event_ts", "10 minutes")
    .groupBy(F.window("event_ts", "5 minutes"), "country")
    .agg(F.sum("amount").alias("revenue"), F.count("*").alias("orders"))
)

query = (
    windowed.writeStream
    .outputMode("append")                      # emits finalized windows to Parquet!
    .format("parquet")
    .option("path", "data/stream_out/")
    .option("checkpointLocation", "data/checkpoints/orders_5m/")
    .trigger(availableNow=True)                # or processingTime="10 seconds"
    .start()
)
query.awaitTermination()
spark.stop()
\`\`\`

Drop two tiny JSON-lines files into \`data/stream_in/\`, run the script, then drop a third file and re-run — Spark reads **only** the new file thanks to \`data/checkpoints/orders_5m/\`! Cleanup: \`rm -rf data/stream_in data/stream_out data/checkpoints\`.

### Reading directly from Kafka/Redpanda + Dual-Sink \`foreachBatch\`

When connecting Structured Streaming to your local Redpanda or Kafka KRaft broker (\`localhost:9092\`), Kafka hands Spark binary \`key\` and \`value\` columns that you decode via \`F.from_json\` (or \`from_avro\`), and \`foreachBatch\` lets you persist each micro-batch atomically to multiple downstream stores:

\`\`\`python
kafka_raw = (
    spark.readStream
    .format("kafka")
    .option("kafka.bootstrap.servers", "localhost:9092")
    .option("subscribe", "orders")
    .option("startingOffsets", "earliest")
    .option("maxOffsetsPerTrigger", 10000)       # backpressure cap!
    .load()
)

parsed = (
    kafka_raw
    .select(F.from_json(F.col("value").cast("string"), schema).alias("d"))
    .select("d.*")
)

def write_dual_sink(batch_df, batch_id):
    if batch_df.isEmpty():
        return
    batch_df.persist()                           # cache ONCE because we write twice!
    try:
        # Cold Path: append Parquet/Iceberg partitioned by date
        batch_df.withColumn("order_date", F.to_date("event_ts")).write.mode("append").partitionBy("order_date").parquet("data/lakehouse/orders/")
        # Fast Path: idempotent upsert into operational store (using batch_id / event_id)
        print(f"Batch {batch_id}: wrote {batch_df.count()} rows to cold + fast paths")
    finally:
        batch_df.unpersist()                     # ALWAYS release storage RAM!

query = (
    parsed.writeStream
    .foreachBatch(write_dual_sink)
    .option("checkpointLocation", "data/checkpoints/orders_dual/")
    .trigger(processingTime="15 seconds")
    .start()
)
\`\`\`

Notice the \`batch_df.persist()\` inside \`try ... finally: batch_df.unpersist()\` — one of the best real-world examples of when Spark caching *genuinely* pays off, because \`batch_df\` feeds two independent sinks and a count!

### Micro-batch vs Continuous Processing vs Apache Flink

Spark Structured Streaming defaults to **micro-batch execution** (~100 ms to multi-second latency) because micro-batches inherit Catalyst, Tungsten, AQE, and easy lakehouse file commits. If your use case genuinely requires **single-digit millisecond per-event latency** with complex state machines (e.g., real-time fraud rules or algorithmic trading), teams reach for **Apache Flink** (true event-at-a-time processing with asynchronous Chandy-Lamport checkpoints). For 90% of analytics, ETL, and lakehouse streaming, Spark Structured Streaming hits the sweet spot.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-structured-append-watermark',
              prompt:
                'You write a Spark Structured Streaming windowed aggregation (`groupBy(window("event_ts", "5 minutes")).count()`) with `.outputMode("append")` and NO `.withWatermark(...)`. What happens when you call `.start()`?',
              options: [
                'Spark runs normally and emits partial counts immediately',
                'Spark throws an `AnalysisException` — `append` mode on a streaming aggregation REQUIRES a watermark so Spark knows when a window is final and immutable',
                'Spark silently switches to `complete` mode',
                'Spark drops all incoming rows',
              ],
              answer: 1,
              explanation:
                'In `append` mode, a row written to the sink can never be updated later. Without a watermark, an aggregation window could always receive late data and change, so Spark refuses to start.',
              tags: ['spark-streaming', 'streaming-watermarks'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-trigger-availablenow',
              prompt:
                'Kestrel Goods’ marketing dashboard only refreshes every 30 minutes, yet the team wants incremental Kafka offset tracking and watermark state without paying for a 24/7 cluster. Which trigger fits best?',
              options: [
                'Default micro-batch trigger (continuous 24/7)',
                '`trigger(processingTime="1 second")`',
                '`trigger(availableNow=True)` scheduled every 30 minutes by an orchestrator',
                'Disabling checkpointing',
              ],
              answer: 2,
              explanation:
                '`availableNow=True` processes all newly arrived data in rate-limited micro-batches, commits checkpoints/state, and terminates cleanly so compute scales to $0 between runs.',
              tags: ['spark-streaming', 'streaming-backpressure'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'Writing to PostgreSQL or multiple sinks with `foreachBatch`',
          md: md`Spark Structured Streaming does not have a built-in JDBC upsert sink, and writing to two sinks directly runs the query twice! Use **\`writeStream.foreachBatch(write_fn)\`** — Spark hands your Python function a normal static DataFrame \`batch_df\` and a deterministic \`batch_id\`, letting you cache \`batch_df\` once, write to both a Fast Path (PostgreSQL \`ON CONFLICT\`) and Cold Path (Iceberg/Parquet), and unpersist!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-output-mode-update',
              prompt:
                'You want low-latency rolling 5-minute revenue totals pushed to an upsertable PostgreSQL dashboard every 10 seconds — even BEFORE the 10-minute watermark closes each window. Which output mode should you choose?',
              options: ['`append`', '`update`', '`overwrite`', '`truncate`'],
              answer: 1,
              explanation:
                '`update` mode emits every window whose aggregate changed in the current micro-batch immediately, while still using the watermark to evict expired state memory afterwards.',
              tags: ['spark-streaming'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-foreachbatch-idempotent',
              prompt:
                'Inside `foreachBatch(batch_df, batch_id)`, Spark provides `batch_id` so you can make writes to external databases idempotent when a failed micro-batch is replayed.',
              answer: true,
              explanation:
                'True. `foreachBatch` delivers at-least-once semantics; keying deduplication or sink metadata by `(query_id, batch_id)` (or business `event_id`) makes replays harmless.',
              tags: ['spark-streaming', 'streaming-exactly-once'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'python',
            id: 'p5-ex-structured-streaming-modes',
            title: 'Simulate Spark Structured Streaming output modes',
            difficulty: 'advanced',
            tags: ['spark-streaming', 'streaming-watermarks', 'streaming-windows'],
            prompt: md`Implement \`simulate_output_mode(batches, window_sec, watermark_delay, mode)\` to mirror how Spark Structured Streaming emits aggregated tumbling-window rows across micro-batches under \`"append"\`, \`"update"\`, and \`"complete"\` modes!

Inputs:
- \`batches\`: list of micro-batches; each micro-batch is a list of \`(event_ts, amount)\` tuples.
- \`window_sec\`: positive int tumbling window size in seconds.
- \`watermark_delay\`: non-negative int delay in seconds, OR \`None\` (meaning NO watermark configured).
- \`mode\`: \`"append"\`, \`"update"\`, or \`"complete"\`.

Rules:
1. Validate \`mode\`: if not in \`{"append", "update", "complete"}\`, raise \`ValueError\`.
2. **Real Spark rule:** If \`mode == "append"\` and \`watermark_delay is None\`, raise \`ValueError("Append output mode not supported without watermark on aggregations")\`.
3. Maintain persistent state \`totals = {}\` mapping \`(win_start, win_end) -> sum\`, plus \`max_ts = None\` and \`watermark = None\`.
4. For each micro-batch:
   - Track \`touched = set()\` of windows whose total changed in this micro-batch.
   - For each \`(ts, amt)\` in the micro-batch:
     - Compute \`win = ((ts // window_sec) * window_sec, (ts // window_sec) * window_sec + window_sec)\`.
     - If \`watermark is not None\` and \`win[1] <= watermark\`: drop the too-late event (do not update \`totals\`).
     - Else update \`totals[win] = totals.get(win, 0) + amt\`, add \`win\` to \`touched\`, and update \`max_ts = ts if max_ts is None else max(max_ts, ts)\`.
   - After ingesting all events in the micro-batch, if \`watermark_delay is not None\` and \`max_ts is not None\`, advance \`watermark = max_ts - watermark_delay\`.
   - Compute this micro-batch's emitted rows (sorted ascending by \`win_start\`, each item \`(win_start, win_end, total)\`):
     - **\`"complete"\`:** Emit **all** windows currently in \`totals\` (note: in \`complete\` mode Spark retains the full result table and does NOT evict windows!).
     - **\`"update"\`:** Emit only windows in \`touched\` that are still in \`totals\`; THEN evict any window with \`watermark is not None and win[1] <= watermark\` from \`totals\`.
     - **\`"append"\`:** Emit only windows with \`win[1] <= watermark\`, AND evict them from \`totals\`.
   - Append this micro-batch's emitted list to \`outputs\`.
5. Return \`outputs\` (one list per input micro-batch).`,
            starter: md`def simulate_output_mode(batches, window_sec, watermark_delay, mode):
    """Simulate Spark Structured Streaming append, update, and complete output modes."""
    return []


batches = [
    [(10, 5), (25, 10)],
    [(12, 7), (45, 20)],
]
for m in ("append", "update", "complete"):
    print(m, "->", simulate_output_mode(batches, window_sec=20, watermark_delay=15, mode=m))
`,
            solution: md`def simulate_output_mode(batches, window_sec, watermark_delay, mode):
    """Simulate Spark Structured Streaming append, update, and complete output modes."""
    if mode not in {"append", "update", "complete"}:
        raise ValueError(f"Unknown output mode: {mode}")
    if mode == "append" and watermark_delay is None:
        raise ValueError("Append output mode not supported without watermark on aggregations")

    totals = {}
    max_ts = None
    watermark = None
    outputs = []

    for batch in batches:
        touched = set()
        for ts, amt in batch:
            start = (ts // window_sec) * window_sec
            win = (start, start + window_sec)
            if watermark is not None and win[1] <= watermark:
                continue
            totals[win] = totals.get(win, 0) + amt
            touched.add(win)
            max_ts = ts if max_ts is None else max(max_ts, ts)

        if watermark_delay is not None and max_ts is not None:
            watermark = max_ts - watermark_delay

        if mode == "complete":
            emitted = [(w[0], w[1], totals[w]) for w in sorted(totals)]
        elif mode == "update":
            emitted = [(w[0], w[1], totals[w]) for w in sorted(touched) if w in totals]
            if watermark is not None:
                for w in [k for k in totals if k[1] <= watermark]:
                    del totals[w]
        else:  # append
            closed = sorted(w for w in totals if watermark is not None and w[1] <= watermark)
            emitted = [(w[0], w[1], totals.pop(w)) for w in closed]

        outputs.append(emitted)

    return outputs


batches = [
    [(10, 5), (25, 10)],
    [(12, 7), (45, 20)],
]
for m in ("append", "update", "complete"):
    print(m, "->", simulate_output_mode(batches, window_sec=20, watermark_delay=15, mode=m))
`,
            hints: [
              'Validate `mode` first, and explicitly raise `ValueError` if `mode == "append" and watermark_delay is None`.',
              'Inside each micro-batch, drop late events against the watermark from the PREVIOUS micro-batch (matching Spark’s micro-batch watermark semantics!), then advance `watermark = max_ts - watermark_delay` at the end of the micro-batch.',
              'For `complete`, return all sorted entries in `totals` without evicting. For `update`, emit only `touched` windows, then delete expired windows (`win[1] <= watermark`).',
              'For `append`, pop and emit only expired windows (`win[1] <= watermark`).',
            ],
            solutionExplanation: md`Compare the output of all three modes on the exact same two micro-batches (\`window=20, delay=15\`):

- **\`append\`:** Batch 0 emits \`[]\` (nothing finalized yet! \`W = 10\`); Batch 1 advances \`W = 30\` and emits \`[(0, 20, 12)]\` — finalized and immutable!
- **\`update\`:** Batch 0 immediately emits \`[(0, 20, 5), (20, 40, 10)]\`; Batch 1 emits only the changed windows \`[(0, 20, 12), (40, 60, 20)]\` (notice \`[20, 40)\` is NOT re-emitted because it didn't change!), then evicts \`[0, 20)\` from state.
- **\`complete\`:** Batch 0 emits 2 rows; Batch 1 re-emits ALL 3 rows \`[(0, 20, 12), (20, 40, 10), (40, 60, 20)]\`.`,
            tests: [
              {
                name: 'append without watermark raises ValueError just like Spark',
                code: md`raised = False
try:
    simulate_output_mode([[(10, 5)]], 20, None, "append")
except ValueError:
    raised = True
assert raised, "Append mode on aggregation without watermark must raise ValueError"`,
              },
              {
                name: 'append, update, and complete produce distinct expected micro-batch outputs',
                code: md`batches = [[(10, 5), (25, 10)], [(12, 7), (45, 20)]]
assert simulate_output_mode(batches, 20, 15, "append") == [[], [(0, 20, 12)]]
assert simulate_output_mode(batches, 20, 15, "update") == [
    [(0, 20, 5), (20, 40, 10)],
    [(0, 20, 12), (40, 60, 20)],
]
assert simulate_output_mode(batches, 20, 15, "complete") == [
    [(0, 20, 5), (20, 40, 10)],
    [(0, 20, 12), (20, 40, 10), (40, 60, 20)],
]`,
              },
              {
                name: 'late event arriving after watermark closes a window is dropped in update/append',
                code: md`batches = [[(45, 20)], [(10, 99), (50, 5)]]
assert simulate_output_mode(batches, 20, 15, "update") == [
    [(40, 60, 20)],
    [(40, 60, 25)],
]
assert simulate_output_mode(batches, 20, 15, "append") == [[], []]`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

At Kestrel Goods, the data platform runs two flavors of Structured Streaming from the **exact same PySpark repository**:
- A 24/7 \`processingTime="30 seconds"\` job in \`update\` mode feeding live operational dashboards via \`foreachBatch\` into PostgreSQL/ClickHouse.
- A scheduled \`availableNow=True\` job in \`append\` mode landing raw & windowed Kafka topics into Apache Iceberg Parquet tables every 15 minutes at 15% of the compute cost.`,
        },
        // p5-extra-marker-p5-spark-structured-streaming
        {
          type: 'text',
          md: md`## What changed in Spark 4.x streaming (and what is still experimental)

Older tutorials describe Structured Streaming as it was in Spark 2.x/3.x. Four things are worth knowing about the current line (the official docs at the time of writing track Spark 4.3):

1. **\`transformWithState\` replaces \`flatMapGroupsWithState\`.** Since Spark 4.0 the docs recommend the new \`transformWithState\` operator for arbitrary stateful logic. You write a *stateful processor* with typed **state variables** (value, list and map state), per-key **timers** (processing-time or event-time) and per-variable **TTL**. That removes much of the hand-written "when do I evict this?" code that caused unbounded state in legacy jobs. It requires the RocksDB state store provider.
2. **The State Data Source (experimental).** Spark 4.0 added a batch data source that reads the *state store files inside a checkpoint* as a DataFrame (\`spark.read.format("statestore").load(checkpoint_path)\`). In 4.0 it is read-only and still labelled experimental, so its options and output may change. It turns "why is my state 40 GB?" from guesswork into a \`GROUP BY\` query over the actual keys.
3. **Real-time Mode (RTM) arrived in Spark 4.1.** Micro-batch execution plans and launches tasks for every batch, which sets a latency floor around 100 ms. RTM instead launches **long-running tasks, one per input partition**, and pushes records through the operator pipeline continuously, targeting millisecond-level latency for use cases such as fraud scoring and live personalisation. You enable it with a *real-time trigger* on the write; the query itself does not change. Crucially, the duration you pass to that trigger is a **checkpoint interval**, not a latency target. In 4.1 RTM supported stateless queries (projections, filters, unions, stream-static joins); the current docs list stateful \`dropDuplicates\`, streaming aggregations and the JVM \`transformWithState\` as available starting in **Spark 4.3**, while stream-stream joins and \`flatMapGroupsWithState\` are not yet supported. Always check the Supported Queries section of the docs for your exact version before promising a latency SLA.
4. **\`availableNow\` is the batch-flavoured streaming trigger.** \`trigger(availableNow=True)\` processes everything currently available in one or more rate-limited micro-batches and then stops, with checkpoint-based exactly-once semantics. It is the right default for "run every hour from Airflow" pipelines: you keep the incremental-state guarantees of streaming without paying for an always-on cluster. The older \`trigger(once=True)\` is deprecated.

### Choosing a trigger: a decision table

| Requirement | Trigger | Why |
|---|---|---|
| Hourly/daily incremental load, cost matters | \`availableNow=True\` scheduled by Airflow | cluster exists only while work exists |
| Dashboards fresh within ~1 minute | \`processingTime="30 seconds"\` micro-batch | amortises planning overhead |
| End-to-end latency in the tens of milliseconds | Real-time Mode (Spark 4.1+, check supported operators) | no per-batch scheduling |
| Sub-second event-at-a-time, complex event processing, very large state | consider Apache Flink | designed for it (see Phase 8) |

### Industry practice

Most data teams run **micro-batch with \`availableNow\`** for the lakehouse (bronze → silver) and keep a very small number of true low-latency jobs. The costly mistake is choosing the lowest latency "just in case": every halving of latency raises cost, operational surface and on-call load. Write the freshness requirement in the ticket (*"orders visible in the dashboard within 5 minutes, 99% of the time"*) and let that number pick the trigger.`,
        },
        {
          type: 'quiz',
          questions: [
            {"kind": "mcq", "id": "p5-ss-q-extra1", "prompt": "Which Structured Streaming trigger is best for an hourly incremental load scheduled by Airflow that must stop when caught up?", "options": ["trigger(processingTime=\"1 second\")", "trigger(availableNow=True)", "Real-time Mode", "No trigger; call collect() in a loop"], "answer": 1, "explanation": "availableNow processes all currently available data (in rate-limited batches), commits to the checkpoint and stops, so compute is only paid for while there is work.", "tags": ["structured-streaming", "triggers"]},
            {"kind": "mcq", "id": "p5-ss-q-extra2", "prompt": "In Spark Real-time Mode, what does the duration passed to the trigger represent?", "options": ["The maximum end-to-end latency per record", "Primarily a checkpoint interval; records are processed continuously without waiting for it", "The watermark delay", "The Kafka poll timeout"], "answer": 1, "explanation": "RTM uses long-running tasks so records flow through without batch boundaries; the trigger duration controls how often progress is checkpointed (and when batch-scoped effects such as watermark advancement happen).", "tags": ["structured-streaming", "real-time-mode"]}
          ],
        },
      ],
      commonMistakes: [
        'Trying to write a Parquet file sink in `update` or `complete` mode — file sinks require `append` mode (use Iceberg/Delta `MERGE` inside `foreachBatch` for upserts)',
        'Running a 24/7 streaming cluster when hourly `trigger(availableNow=True)` meets the business SLA at 10% of the cost',
        'Forgetting to lower `spark.sql.shuffle.partitions` on local streaming jobs, causing every 10-second micro-batch to launch 200 empty tasks',
        'Expecting `append` mode to emit a window before the watermark has actually crossed `window_end`',
      ],
      troubleshooting: [
        {
          problem: 'Spark throws `AnalysisException: Append output mode not supported when there are streaming aggregations on streaming DataFrames/DataSets without watermark`.',
          fix: 'Either add `.withWatermark("event_ts", "10 minutes")` before `.groupBy(F.window(...))`, or switch to `.outputMode("update")` if your sink supports upserts.',
        },
        {
          problem: 'A streaming job writing to Parquet creates thousands of 10 KB files per hour.',
          fix: 'Increase your trigger interval (`processingTime="5 minutes"` or `availableNow=True`), coalesce partitions before writing, or run periodic Iceberg/Delta compaction.',
        },
      ],
      references: [
        { title: 'Apache Spark — Structured Streaming Programming Guide', url: 'https://spark.apache.org/docs/latest/structured-streaming-programming-guide.html', publisher: APACHE },
        { title: 'Apache Spark — Structured Streaming Triggers (AvailableNow)', url: 'https://spark.apache.org/docs/latest/structured-streaming-programming-guide.html#triggers', publisher: APACHE },
      ],
    },

    /* ------------------------------------------------------------------ */
    {
      id: 'p5-large-scale-architectures-optimization',
      title: 'Streaming architectures and large-scale optimization patterns',
      summary:
        'Connect everything you learned in Phase 5 into production architectures: Lambda vs Kappa vs Lakehouse Convergence, Dual-Sink and DLQ topologies, deterministic idempotent backfills, and an end-to-end scale optimization checklist.',
      minutes: 55,
      tier: 'browser',
      objectives: [
        'Compare Lambda Architecture, Kappa Architecture, and Modern Lakehouse Convergence on complexity, latency, and maintainability',
        'Design Dual-Sink (Fast Path + Cold Path) and Dead Letter Queue streaming topologies',
        'Build deterministic, idempotent historical backfill queries using half-open date bounds and atomic partition replacement',
        'Apply a systematic large-scale optimization checklist across storage layout, Spark shuffles/joins, and streaming backpressure',
      ],
      blocks: [
        {
          type: 'text',
          md: md`## Lambda vs Kappa vs Lakehouse Convergence

Once a company adopts both Kafka and Spark, a classic architecture question arises: **how do real-time streaming pipelines and historical batch reprocessing fit together?** Over the past 15 years, industry architecture evolved through three stages:

### 1. Lambda Architecture (legacy — mostly abandoned)
Runs **two separate pipelines** over the same data: a **Speed Layer** (streaming engine computing approximate real-time metrics) and a **Batch Layer** (nightly Hadoop/Spark recomputing ground truth), merged at query time by a **Serving Layer**.
- **Fatal flaw:** You maintain **two completely different codebases** in two engines for the exact same business logic! Metrics inevitably drift between the speed and batch views, and every business rule change has to be written and debugged twice.

### 2. Kappa Architecture (stream-first)
Deletes the batch codebase entirely: **one streaming pipeline** handles both real-time traffic and historical backfills. Need to recompute the last 6 months after changing a formula? Spin up a second instance of the streaming job reading from Kafka offset 0 (with long or tiered storage retention), let it catch up, and swap the downstream view.
- **Limitation:** Kafka is a sequential log, not an analytical columnar store — ad-hoc SQL joins across 5 years of 100 tables are still painful directly over Kafka logs.

### 3. Modern Lakehouse Convergence (2026 standard)
Unifies batch and streaming on **one open columnar storage layer** (Apache Iceberg or Delta Lake on S3/GCS/ADLS) and **one SQL/PySpark codebase**:
- **Streaming ingestion** (Kafka → Spark Structured Streaming with \`processingTime\` or \`availableNow\`) continuously appends ACID micro-batches into Bronze/Silver Iceberg tables.
- **Batch & incremental transforms** (Spark SQL / dbt) read the *exact same* tables for heavy multi-year joins, ML feature generation, and deterministic partition backfills — zero dual codebases!

| Paradigm | Codebases | Storage layers | Latency | Operational complexity |
|---|---|---|---|---|
| **Lambda** | 2 (Batch + Stream) | 2 (Batch lake + Speed DB) | Sub-second | **Very High** (logic drift) |
| **Kappa** | 1 (Stream only) | 1 (Retained/tiered Kafka log) | Sub-second | Medium |
| **Lakehouse Convergence** | 1 (Unified SQL / PySpark) | 1 (ACID Iceberg / Delta on S3) | Seconds to minutes | **Low–Medium** |

## Production streaming topology: Dual-Sink + Dead Letter Queue

When Kestrel Goods truly needs **< 5 second** dashboard freshness *and* **5-year historical analytics**, engineers pair Lakehouse Convergence with two proven patterns:

- **Dual-Sink (Fast Path + Cold Path):** The stream processor fans out once to a **Fast Path** (ClickHouse / TimescaleDB / Redis for live sub-second alerting) and a **Cold Path** (partitioned Iceberg/Parquet on S3 for cheap long-term analytics and ML).
- **Dead Letter Queue (DLQ):** Corrupted or schema-violating events route to \`orders_dlq\` with error metadata instead of crashing the stream, so healthy traffic flows uninterrupted while engineers inspect and replay fixed records later.

\`\`\`mermaid
flowchart LR
  K["Kafka 4.x KRaft<br/>(orders topic, 32 parts)"] --> SS["Spark Structured Streaming<br/>(Watermarks + RocksDB + Checkpoints)"]
  SS -- "Malformed records" --> DLQ["Dead Letter Queue<br/>(orders_dlq topic)"]
  SS -- "Fast Path (<5s)" --> FP["Operational Store<br/>(PostgreSQL / ClickHouse)"]
  SS -- "Cold Path (ACID)" --> CP["Lakehouse (S3 + Iceberg)<br/>Partitioned by day(event_ts)"]
  CP --> BI["Batch Backfills & BI<br/>(Spark SQL / DuckDB / dbt)"]
\`\`\``,
        },
        {
          type: 'text',
          md: md`## Idempotent backfills & the large-scale optimization checklist

Even the best streaming pipeline eventually needs a **backfill** (a bug fix in revenue logic, a new column, or late partner files arriving 3 days behind). A production backfill must be **deterministic and idempotent** (\`f(f(x)) = f(x)\`):

1. **Parameterize by explicit logical date bounds, NEVER \`NOW()\`:** Pass \`--start-date 2025-06-01 --end-date 2025-07-01\` and filter with half-open bounds:
   \`\`\`sql
   WHERE order_ts >= TIMESTAMPTZ '2025-06-01 00:00:00+00'
     AND order_ts <  TIMESTAMPTZ '2025-07-01 00:00:00+00'
   \`\`\`
   Why half-open \`[start, end)\` instead of \`DATE(order_ts) = ...\` or \`BETWEEN\`?
   - No function wraps \`order_ts\`, so **partition pruning and B-tree/Parquet min-max pushdown stay enabled**!
   - Midnight \`00:00:00\` rows never get double-counted across adjacent months!
2. **Atomic partition replacement:** Write each logical date into a staging location and atomically swap the partition (\`INSERT OVERWRITE\` / dynamic partition overwrite / Iceberg \`REPLACE WHERE\`) instead of running \`DELETE\` followed by \`INSERT\` (which leaves readers seeing an empty table if the job crashes in between!).

### Phase 5 end-to-end optimization checklist (keep this for interviews & production)

1. **Question the cluster first:** Does DuckDB/Polars on Parquet finish within SLA?
2. **Storage layout:** Parquet/Iceberg, coarse date partitioning, compact tiny files to **128–256 MB** targets, prune columns and predicates early.
3. **Shuffles & joins:** Broadcast small dims (\`< 10–50 MB\`), keep AQE enabled, tune \`shuffle.partitions\` to match data size, isolate \`NULL\`s and salt hot keys.
4. **Compute efficiency:** Native Spark SQL / DataFrame expressions first → Arrow \`@pandas_udf\` second → never row-by-row \`@udf\` in hot loops; cache *only* multi-use DataFrames and \`unpersist()\` after.
5. **Streaming reliability:** Kafka KRaft + \`acks=all\` + \`min.insync.replicas=2\` + Schema Registry (\`BACKWARD\`/\`FULL\`) + Event-Time watermarks + RocksDB + \`maxOffsetsPerTrigger\` + DLQ + idempotent sinks.

### Worked backfill architecture: parameterizing a PySpark pipeline

Never hardcode \`datetime.now()\` inside a batch or backfill script! Accept explicit half-open UTC boundaries from your orchestrator (Airflow \`data_interval_start\` / \`data_interval_end\`):

\`\`\`python
import argparse
from pyspark.sql import SparkSession, functions as F

parser = argparse.ArgumentParser()
parser.add_argument("--start-utc", required=True)  # e.g. 2025-06-01T00:00:00Z
parser.add_argument("--end-utc", required=True)    # e.g. 2025-07-01T00:00:00Z
args = parser.parse_args()

daily_orders = (
    spark.read.parquet("s3://kestrel-raw/orders/")
    .filter((F.col("order_ts") >= F.lit(args.start_utc)) & (F.col("order_ts") < F.lit(args.end_utc)))
    .withColumn("order_date", F.to_date("order_ts"))
)

(
    daily_orders.repartition("order_date")
    .write.mode("overwrite")
    .option("partitionOverwriteMode", "dynamic")  # atomically replaces ONLY dates in this run!
    .partitionBy("order_date")
    .parquet("s3://kestrel-curated/orders/")
)
\`\`\`

Running this exact job twice for June 2025 replaces only June's date partitions atomically, leaves May and July completely untouched, and produces the exact same output every time (\`f(f(x)) = f(x)\`)!`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-lambda-flaw',
              prompt:
                'What was the primary reason most modern data teams moved away from the classic Lambda Architecture toward Lakehouse Convergence or Kappa?',
              options: [
                'Lambda did not allow SQL queries',
                'Maintaining two separate codebases (Batch + Speed layers) for identical business logic caused persistent metric drift and doubled engineering effort',
                'Lambda required Kafka 4.x KRaft',
                'Lambda prohibited Parquet files',
              ],
              answer: 1,
              explanation:
                'Dual codebases inevitably diverge over time, creating confusing discrepancies between real-time and historical numbers and doubling maintenance cost.',
              tags: ['streaming-architectures'],
            },
            {
              kind: 'mcq',
              id: 'p5-q-backfill-predicate',
              prompt:
                'Which `WHERE` filter on a timestamp-partitioned/indexed `orders` table both preserves partition pruning AND prevents midnight boundary rows from ever being double-counted across monthly backfills?',
              options: [
                '`WHERE TO_CHAR(order_ts, \'YYYY-MM\') = \'2025-06\'`',
                '`WHERE order_ts BETWEEN \'2025-06-01\' AND \'2025-07-01\'`',
                '`WHERE order_ts >= TIMESTAMPTZ \'2025-06-01T00:00:00Z\' AND order_ts < TIMESTAMPTZ \'2025-07-01T00:00:00Z\'`',
                '`WHERE order_ts >= NOW() - INTERVAL \'30 days\'`',
              ],
              answer: 2,
              explanation:
                'Half-open explicit bounds keep `order_ts` unwrapped (enabling pruning), are 100% deterministic across re-runs (unlike `NOW()`), and avoid double-counting `2025-07-01T00:00:00Z` (which `BETWEEN` includes in both June and July).',
              tags: ['pipeline-idempotency', 'spark-parquet'],
            },
          ],
        },
        {
          type: 'callout',
          tone: 'tip',
          title: 'How late data shows up in real e-commerce datasets',
          md: md`Even in Kestrel Goods' own \`ecommerce\` database, notice how \`bank_transfer\` payments arrive **20 to 110 hours** after \`order_ts\`, whereas \`card\` payments settle within **1 to 10 minutes**! Measuring the actual P95/max event-arrival delay in SQL first is how data engineers pick realistic watermark durations instead of guessing.`,
        },
        {
          type: 'quiz',
          questions: [
            {
              kind: 'mcq',
              id: 'p5-q-dual-sink-purpose',
              prompt:
                'In a Dual-Sink streaming topology, why do teams write to both a Fast Path (e.g. ClickHouse/Redis) and a Cold Path (e.g. S3 + Apache Iceberg)?',
              options: [
                'Because Kafka forbids single consumers',
                'Fast Path serves low-latency live dashboards/alerts, while Cold Path provides cheap, durable columnar storage for multi-year analytics, audits, and ML training',
                'Because S3 cannot store Parquet files',
                'To avoid using Schema Registry',
              ],
              answer: 1,
              explanation:
                'No single storage engine is simultaneously cheapest for 5-year petabyte scans and fastest for millisecond real-time operational reads; Dual-Sink matches each workload to its ideal store from one stream.',
              tags: ['streaming-architectures'],
            },
            {
              kind: 'truefalse',
              id: 'p5-q-small-files-compaction',
              prompt:
                'Streaming jobs that commit micro-batches to S3 Parquet every 30 seconds gradually accumulate thousands of tiny files, degrading downstream Spark query speed until a periodic compaction job rewrites them into ~128–256 MB files.',
              answer: true,
              explanation:
                'True. Frequent micro-batch commits cause the small-files problem; periodic compaction (`OPTIMIZE` / Iceberg `rewrite_data_files`) restores optimal scan performance.',
              tags: ['spark-parquet', 'streaming-architectures'],
            },
          ],
        },
        {
          type: 'exercise',
          exercise: {
            kind: 'sql',
            id: 'p5-ex-sql-backfill-window',
            title: 'Deterministic backfill & payment arrival-lag audit (SQL)',
            difficulty: 'intermediate',
            tags: ['pipeline-idempotency', 'streaming-event-time', 'spark-sql'],
            datasets: ['ecommerce'],
            prompt: md`Kestrel Goods wants to design a stream-stream join between \`orders\` (event time: \`order_ts\`) and \`payments\` (arrival time: \`paid_ts\`). Before choosing a watermark window, run a **deterministic monthly backfill query** over **June 2025** (\`[2025-06-01T00:00:00Z, 2025-07-01T00:00:00Z)\`) to measure payment settlement lag by payment \`method\`!

Write a PostgreSQL / Spark SQL-style query joining \`orders o\` and \`payments p ON p.order_id = o.order_id\`:
1. Filter using deterministic, partition-prunable **half-open UTC bounds**:
   \`o.order_ts >= TIMESTAMPTZ '2025-06-01 00:00:00+00' AND o.order_ts < TIMESTAMPTZ '2025-07-01 00:00:00+00'\`
   and include only positive payments (\`p.amount > 0\`, excluding negative refunds!).
2. Compute lag in hours per payment: \`EXTRACT(EPOCH FROM (p.paid_ts - o.order_ts)) / 3600.0\`.
3. Group by \`p.method\` to return:
   - \`method\`
   - \`payment_count\` (\`COUNT(*)\`)
   - \`total_paid\` (\`ROUND(SUM(p.amount), 2)\`)
   - \`avg_lag_hours\` (\`ROUND(AVG(EXTRACT(EPOCH FROM (p.paid_ts - o.order_ts)) / 3600.0)::numeric, 2)\`)
   - \`max_lag_hours\` (\`ROUND(MAX(EXTRACT(EPOCH FROM (p.paid_ts - o.order_ts)) / 3600.0)::numeric, 2)\`)
4. Order by \`avg_lag_hours DESC, method ASC\`.`,
            starter: md`-- Deterministic June 2025 backfill auditing payment arrival lag by payment method.
-- Columns: method, payment_count, total_paid, avg_lag_hours, max_lag_hours
SELECT 1 AS placeholder;
`,
            solution: md`SELECT
  p.method,
  COUNT(*) AS payment_count,
  ROUND(SUM(p.amount), 2) AS total_paid,
  ROUND(AVG(EXTRACT(EPOCH FROM (p.paid_ts - o.order_ts)) / 3600.0)::numeric, 2) AS avg_lag_hours,
  ROUND(MAX(EXTRACT(EPOCH FROM (p.paid_ts - o.order_ts)) / 3600.0)::numeric, 2) AS max_lag_hours
FROM orders o
JOIN payments p ON p.order_id = o.order_id
WHERE o.order_ts >= TIMESTAMPTZ '2025-06-01 00:00:00+00'
  AND o.order_ts < TIMESTAMPTZ '2025-07-01 00:00:00+00'
  AND p.amount > 0
GROUP BY p.method
ORDER BY avg_lag_hours DESC, method ASC;
`,
            hints: [
              'Join `orders o` and `payments p` on `p.order_id = o.order_id`.',
              'Use half-open UTC bounds `o.order_ts >= TIMESTAMPTZ \'2025-06-01 00:00:00+00\' AND o.order_ts < TIMESTAMPTZ \'2025-07-01 00:00:00+00\'` and `p.amount > 0` to exclude negative refund rows.',
              'Convert interval lag to hours with `EXTRACT(EPOCH FROM (p.paid_ts - o.order_ts)) / 3600.0`, cast to `::numeric` before `ROUND(..., 2)` so PostgreSQL accepts the 2-argument `ROUND`.',
              'Group by `p.method` and order by `avg_lag_hours DESC, method ASC`.',
            ],
            solutionExplanation: md`Look at the engineering insight this deterministic backfill exposes immediately on Kestrel Goods' real data:
- **\`card\` and \`paypal\`** settle in under **~0.1 hours (~5–10 minutes)** — trivial to join inside a 15-minute streaming watermark!
- **\`bank_transfer\`** averages **~100 hours** (peaks past 109 hours!), and split **\`gift_card\`** payments also show multi-day lag (averaging ~32 hours) — proving that a naive 15-minute streaming watermark would silently drop almost every bank transfer and delayed split payment! Armed with measured lag distributions, Kestrel keeps fast-path card telemetry in streaming and reconciles multi-day settlements via Lakehouse \`MERGE INTO\`.`,
            checks: [
              {
                type: 'resultMatches',
                name: 'June 2025 payment arrival-lag metrics by method match expected',
                ordered: true,
                expected: md`SELECT
  p.method,
  COUNT(*) AS payment_count,
  ROUND(SUM(p.amount), 2) AS total_paid,
  ROUND(AVG(EXTRACT(EPOCH FROM (p.paid_ts - o.order_ts)) / 3600.0)::numeric, 2) AS avg_lag_hours,
  ROUND(MAX(EXTRACT(EPOCH FROM (p.paid_ts - o.order_ts)) / 3600.0)::numeric, 2) AS max_lag_hours
FROM orders o
JOIN payments p ON p.order_id = o.order_id
WHERE o.order_ts >= TIMESTAMPTZ '2025-06-01 00:00:00+00'
  AND o.order_ts < TIMESTAMPTZ '2025-07-01 00:00:00+00'
  AND p.amount > 0
GROUP BY p.method
ORDER BY avg_lag_hours DESC, method ASC;`,
              },
            ],
          },
        },
        {
          type: 'text',
          md: md`## How data teams use this at work

Putting all four modules of Phase 5 together gives you the complete mental model of a senior big-data engineer: start with capacity math before provisioning a cluster, write clean Catalyst/AQE-friendly Spark SQL and PySpark, stream reliably through KRaft Kafka with Schema Registry and idempotent sinks, and design event-time watermarks, checkpoints, and lakehouse backfills backed by measured latency distributions.`,
        },
        // p5-extra-marker-p5-large-scale-architectures-optimization
        {
          type: 'text',
          md: md`## Decision walkthrough: picking an architecture for Kestrel Goods

Patterns only become useful when you can apply them to numbers. Kestrel's product team asks for three things; we choose an architecture for each rather than one for everything.

**Requirement A: finance needs yesterday's revenue, correct to the cent, by 07:00.** Volume is 12 million order-line events/day (about 2 GB compressed). This is a *batch* problem. A nightly Spark or dbt job over the lakehouse is simplest, cheapest and easiest to backfill. Using streaming here would add state, checkpoints and an on-call burden for no business gain.

**Requirement B: the fraud team needs a risk flag within 2 seconds of checkout.** Peak 4,000 orders/s. Here latency dominates: events go to Kafka, a stateful consumer (Flink, Kafka Streams or Spark Real-time Mode with a stateless/aggregation query) scores them, and results land in a low-latency store. Correctness is secondary to speed, so late corrections are acceptable; the lakehouse recomputes the authoritative numbers later.

**Requirement C: the operations dashboard should be fresh within 5 minutes.** 5-minute freshness sits comfortably in micro-batch territory. A single Structured Streaming job on \`processingTime="1 minute"\` writing to Delta/Iceberg gives both the dashboard and the historical table with *one code path*.

### Lambda vs Kappa in one table

| | Lambda | Kappa |
|---|---|---|
| Paths | separate batch + speed layers, merged at query time | one streaming path, reprocess by replaying the log |
| Strength | batch layer is simple and authoritative | one codebase, one set of semantics |
| Weakness | two implementations that drift apart (the number differs between dashboard and finance report) | replay of months of data is slow and needs long retention or tiered storage |
| Today | mostly replaced by **lakehouse streaming**: one engine, one table, \`availableNow\` for backfills | works when the log (Kafka tiered storage) or table history is the source of truth |

The modern default is **"Kappa on a lakehouse"**: stream into Iceberg/Delta, and let the same job process history with \`availableNow\` or a batch run of the same SQL. You keep one transformation codebase and still get cheap, authoritative reprocessing.

### Sizing the Kafka and Spark layers (worked numbers)

- Events: 4,000/s peak x 1.5 KB = 6 MB/s ingest; with replication factor 3, the cluster writes 18 MB/s, trivial for one broker's disk but you still want **at least 6 partitions** so a 6-task consumer group can keep up with a 2x burst.
- Consumer capacity: one Spark task processes about 5,000 simple events/s/core, so 4 cores cover peak with headroom; scoring with an ML model at 500 events/s/core needs 8+ cores.
- Backlog drain: after a 30-minute outage the backlog is 4,000 x 1,800 = 7.2 M events. With 2x headroom (an extra 4,000/s of drain capacity) it clears in 7.2M / 4,000 = 30 minutes. If you provisioned *no* headroom, the backlog never drains: this is why lag alerts and autoscaling rules matter.

### File sizing for the sink

Streaming into object storage creates one file per partition per micro-batch. A 1-minute trigger with 200 output partitions makes 288,000 files per day, most of them under 1 MB, which wrecks query planning. Fixes: fewer output partitions (\`coalesce\` before the write or \`repartition\` by the table partition), a longer trigger for the lakehouse path, and **scheduled compaction** (Iceberg \`rewrite_data_files\`, Delta \`OPTIMIZE\`) targeting 128-512 MB files.`,
        },
        {
          type: 'quiz',
          questions: [
            {"kind": "mcq", "id": "p5-arch-q-extra1", "prompt": "Finance needs yesterday revenue exact to the cent by 07:00 from 2 GB/day of events. Which design is most appropriate?", "options": ["A Flink job with exactly-once state and sub-second latency", "A scheduled nightly batch job over the lakehouse", "A Kafka Streams topology", "Real-time Mode"], "answer": 1, "explanation": "There is no latency requirement; batch is simpler, cheaper and easily backfilled. Choose the least complex architecture that meets the freshness number.", "tags": ["architecture", "batch-vs-streaming"]},
            {"kind": "mcq", "id": "p5-arch-q-extra2", "prompt": "A streaming job uses a 1-minute trigger and 200 output partitions. What problem will appear in the lakehouse table within days?", "options": ["Too few files", "Hundreds of thousands of tiny files that slow planning and queries", "Duplicate rows", "Watermark drift"], "answer": 1, "explanation": "Every micro-batch writes at least one file per output partition; without compaction and fewer partitions the table fragments.", "tags": ["small-files", "compaction"]}
          ],
        },
      ],
      commonMistakes: [
        'Using `NOW()` inside backfill pipelines, making historical re-runs non-deterministic',
        'Choosing a 10-minute watermark without first measuring P95/P99 real-world arrival lag across all event sources',
        'Building a two-codebase Lambda Architecture when Lakehouse Convergence handles both streaming and batch cleanly',
        'Doing `DELETE` then `INSERT` instead of atomic partition overwrite or ACID `MERGE`, leaving partial views during crashes',
      ],
      troubleshooting: [
        {
          problem: 'A monthly backfill double-counted orders placed at exactly `00:00:00 UTC` on the 1st of the month.',
          fix: 'Replace `BETWEEN start AND end` (inclusive on both ends!) with half-open bounds `ts >= start AND ts < next_month_start`.',
        },
        {
          problem: 'Downstream queries over our streaming Parquet table slowed down 10× over two months.',
          fix: 'Micro-batch commits accumulated tens of thousands of tiny files. Schedule a daily compaction job to rewrite each day’s partition into 128–256 MB files.',
        },
      ],
      references: [
        { title: 'Apache Iceberg — Maintenance & File Compaction', url: 'https://iceberg.apache.org/docs/latest/maintenance/', publisher: APACHE },
        { title: 'Apache Spark — Structured Streaming + Iceberg/Delta Sinks', url: 'https://spark.apache.org/docs/latest/structured-streaming-programming-guide.html#output-sinks', publisher: APACHE },
        { title: 'Apache Kafka — Documentation & Use Cases', url: 'https://kafka.apache.org/documentation/#uses', publisher: APACHE },
      ],
    },
  ],

  /* ------------------------------------------------------------------ */
  quiz: [
    {
      kind: 'mcq',
      id: 'p5-m4-quiz-1',
      prompt: 'Which timestamp should you use to group streaming e-commerce orders into 5-minute revenue windows so historical replays match live numbers?',
      options: ['Processing Time', 'Event Time', 'Broker restart time', 'JVM garbage collection time'],
      answer: 1,
      explanation:
        'Event Time reflects when the order actually occurred and produces deterministic windows even during late arrivals or historical Kafka replays.',
      tags: ['streaming-event-time'],
    },
    {
      kind: 'mcq',
      id: 'p5-m4-quiz-2',
      prompt: 'Which window type groups a user’s clicks together until they have been inactive for 30 minutes?',
      options: ['Tumbling window', 'Sliding window', 'Session window', 'Fixed batch window'],
      answer: 2,
      explanation:
        'Session windows have dynamic durations per key separated by an inactivity gap.',
      tags: ['streaming-windows'],
    },
    {
      kind: 'fill',
      id: 'p5-m4-quiz-3',
      prompt: 'A streaming job tracks `max_event_time_seen = 14:25:00` with a 10-minute delay threshold. Its current watermark is ___ (HH:MM:SS).',
      answers: [['14:15:00', '14:15']],
      explanation: 'watermark = max_event_time - delay_threshold = 14:25:00 - 10 min = 14:15:00.',
      tags: ['streaming-watermarks'],
    },
    {
      kind: 'truefalse',
      id: 'p5-m4-quiz-4',
      prompt: 'A single corrupted event stamped with a year-2099 timestamp can jump an event-time watermark far into the future and cause a streaming job to silently drop valid current events.',
      answer: true,
      explanation:
        'True! Because `watermark = max_event_time - delay`, one bogus far-future timestamp poisons `max_event_time`. Production pipelines clamp or quarantine future-dated timestamps before watermarking.',
      tags: ['streaming-watermarks'],
    },
    {
      kind: 'mcq',
      id: 'p5-m4-quiz-5',
      prompt: 'In Spark Structured Streaming, what is stored in the checkpoint directory’s `offsets/` folder?',
      options: [
        'Compiled Parquet data files',
        'A Write-Ahead Log of the exact input offset range selected for each micro-batch before execution begins',
        'Avro schemas from Schema Registry',
        'Only failed DLQ payloads',
      ],
      answer: 1,
      explanation:
        'Recording exact offset ranges in `offsets/` before running a batch lets Spark deterministically replay an unfinished batch if a crash happens before `commits/` is written.',
      tags: ['streaming-checkpointing'],
    },
    {
      kind: 'mcq',
      id: 'p5-m4-quiz-6',
      prompt: 'Which state store backend is recommended in Spark Structured Streaming when managing tens of millions of active keys without JVM garbage-collection stalls?',
      options: ['In-memory Python dict on the Driver', 'RocksDB State Store', 'CSV files on `/tmp`', 'Plain HashMap in JVM heap'],
      answer: 1,
      explanation:
        'RocksDB stores state off-heap and on local SSD with incremental checkpoint snapshots, eliminating massive JVM GC pauses.',
      tags: ['streaming-state'],
    },
    {
      kind: 'mcq',
      id: 'p5-m4-quiz-7',
      prompt: 'Which Spark Structured Streaming output mode emits ONLY finalized, immutable rows and requires a watermark on aggregations?',
      options: ['`append`', '`update`', '`complete`', '`overwrite`'],
      answer: 0,
      explanation:
        '`append` mode writes each row once (never updating it later), so aggregations require a watermark to determine when windows are final.',
      tags: ['spark-streaming', 'streaming-watermarks'],
    },
    {
      kind: 'mcq',
      id: 'p5-m4-quiz-8',
      prompt: 'When does `trigger(availableNow=True)` save 80%+ in cloud compute cost compared to an always-on streaming cluster?',
      options: [
        'When sub-second latency is required 24/7',
        'When the business SLA tolerates periodic refreshes (e.g., every 15–60 minutes) and you want incremental checkpointed ingestion that shuts down to $0 between runs',
        'When reading from a raw TCP socket',
        'Never — it runs continuously forever',
      ],
      answer: 1,
      explanation:
        '`availableNow=True` processes all queued data in rate-limited micro-batches using your streaming checkpoint and exits cleanly so compute scales to zero.',
      tags: ['spark-streaming'],
    },
    {
      kind: 'mcq',
      id: 'p5-m4-quiz-9',
      prompt: 'What are the three links required for true end-to-end exactly-once streaming?',
      options: [
        'CSV files + Python UDF + `acks=0`',
        'Replayable source + deterministic checkpointed processor + idempotent or transactional sink',
        'Lambda Architecture + ZooKeeper + `coalesce(1)`',
        'Processing Time + `auto.commit=True` + `complete` mode',
      ],
      answer: 1,
      explanation:
        'Without a replayable source crashes lose input; without checkpoints state is lost; without an idempotent/transactional sink replays create duplicates.',
      tags: ['streaming-exactly-once'],
    },
    {
      kind: 'mcq',
      id: 'p5-m4-quiz-10',
      prompt: 'How does `maxOffsetsPerTrigger` protect a streaming Spark cluster during a 10× traffic spike?',
      options: [
        'It deletes excess Kafka messages',
        'It caps how many Kafka messages each micro-batch pulls, trading temporary consumer lag for memory stability instead of crashing with OOM',
        'It doubles the number of Kafka partitions automatically',
        'It disables watermarking',
      ],
      answer: 1,
      explanation:
        'Bounding records per micro-batch applies controlled backpressure so Kafka buffers the surge safely on disk while Spark drains it steadily.',
      tags: ['streaming-backpressure'],
    },
    {
      kind: 'truefalse',
      id: 'p5-m4-quiz-11',
      prompt: 'Modern Lakehouse Convergence replaces Lambda Architecture’s separate Batch and Speed codebases by running unified SQL/PySpark jobs over one ACID open table format (such as Apache Iceberg or Delta Lake).',
      answer: true,
      explanation:
        'True. One storage format and one transformation engine eliminate dual-codebase drift while supporting both near-real-time ingestion and large historical backfills.',
      tags: ['streaming-architectures'],
    },
    {
      kind: 'fill',
      id: 'p5-m4-quiz-12',
      prompt: 'Routing malformed or schema-violating streaming records to a separate topic (such as `orders_dlq`) so healthy messages keep flowing is the ___ Letter Queue pattern.',
      answers: [['dead', 'dead-letter', 'dead letter']],
      explanation:
        'A Dead Letter Queue (DLQ) isolates poison pills for inspection and replay without halting the main consumer group.',
      tags: ['streaming-dlq', 'streaming-architectures'],
    },
  ],

  assignment: {
    title: 'Clickstream capacity, backpressure drain, and file-sizing lab',
    md: md`Kestrel Goods' product team plans a new real-time clickstream platform targeting **100,000 events/sec** at **500 bytes/event**, flowing through Kafka 4.x KRaft into Spark Structured Streaming and S3 Parquet/Iceberg (based on the Clickstream Analytics architecture).

**Your task**

1. Implement the streaming capacity & backpressure calculator below to answer:
   - What is the raw ingest throughput in **MB/s** and **TB/day** (using decimal units: \`1 MB = 10^6 bytes\`, \`1 TB = 10^12 bytes\`)?
   - How many Kafka partitions are needed if each partition sustains \`5 MB/s\` (with a minimum headroom multiplier of \`2×\`)?
   - If the Spark consumer suffers a **30-minute outage** while events keep arriving at \`100,000/s\`, and on recovery the cluster processes \`160,000 events/s\`, how many minutes does it take to drain the backlog back to zero lag? What if the cluster only processes \`90,000 events/s\`?
   - When compacting 1 day of data compressed at \`5×\` into target \`256 MB\` Parquet files, how many output files should the compaction job write?
2. In your notes, write a concise 4-sentence capacity defense recommending partition count, \`maxOffsetsPerTrigger\`, and compaction frequency.

The graded exercise verifies your capacity and backpressure math functions.`,
    exercise: {
      kind: 'python',
      id: 'p5-ex-streaming-backpressure-sizing',
      title: 'Clickstream throughput, Kafka partitions, and backlog drain calculator',
      difficulty: 'intermediate',
      tags: ['streaming-backpressure', 'kafka-partitions', 'distributed-capacity-math'],
      prompt: md`Implement four capacity-planning functions (using decimal units: \`1 MB = 1e6 bytes\`, \`1 TB = 1e12 bytes\`):

1. \`stream_volume(events_per_sec, bytes_per_event)\` → return \`{"mb_per_sec": float, "tb_per_day": float}\` (each rounded to 4 decimals).
2. \`min_kafka_partitions(mb_per_sec, per_partition_mb_s=5.0, headroom_factor=2.0)\` → smallest integer \`>= 1\` equal to \`ceil((mb_per_sec / per_partition_mb_s) * headroom_factor)\`.
3. \`backlog_drain_minutes(outage_minutes, produce_rate, consume_rate)\`:
   - During \`outage_minutes\`, \`backlog = outage_minutes * 60 * produce_rate\` events accumulate.
   - Once recovery begins, net drain rate is \`consume_rate - produce_rate\` events/sec (because new events keep arriving while draining!).
   - If \`consume_rate <= produce_rate\`, the consumer can **never** catch up — return \`None\`.
   - Otherwise return \`round(backlog / ((consume_rate - produce_rate) * 60), 2)\` minutes.
4. \`compacted_file_count(raw_tb, compression_ratio, target_file_mb=256.0)\` → smallest integer \`>= 1\` Parquet files needed to hold \`raw_tb / compression_ratio\` TB (note: \`1 TB = 1_000_000 MB\`).`,
      starter: md`import math


def stream_volume(events_per_sec, bytes_per_event):
    return {"mb_per_sec": 0.0, "tb_per_day": 0.0}


def min_kafka_partitions(mb_per_sec, per_partition_mb_s=5.0, headroom_factor=2.0):
    return 1


def backlog_drain_minutes(outage_minutes, produce_rate, consume_rate):
    return None


def compacted_file_count(raw_tb, compression_ratio, target_file_mb=256.0):
    return 1


vol = stream_volume(100_000, 500)
print("Volume:", vol)
print("Kafka partitions:", min_kafka_partitions(vol["mb_per_sec"]))
print("Drain after 30m outage:", backlog_drain_minutes(30, 100_000, 160_000), "min")
print("Daily Parquet files:", compacted_file_count(vol["tb_per_day"], 5.0, 256.0))
`,
      solution: md`import math


def stream_volume(events_per_sec, bytes_per_event):
    bytes_per_sec = events_per_sec * bytes_per_event
    mb_per_sec = round(bytes_per_sec / 1e6, 4)
    tb_per_day = round((bytes_per_sec * 86_400) / 1e12, 4)
    return {"mb_per_sec": mb_per_sec, "tb_per_day": tb_per_day}


def min_kafka_partitions(mb_per_sec, per_partition_mb_s=5.0, headroom_factor=2.0):
    return max(1, math.ceil((mb_per_sec / per_partition_mb_s) * headroom_factor))


def backlog_drain_minutes(outage_minutes, produce_rate, consume_rate):
    if consume_rate <= produce_rate:
        return None
    backlog = outage_minutes * 60 * produce_rate
    net_drain_per_min = (consume_rate - produce_rate) * 60
    return round(backlog / net_drain_per_min, 2)


def compacted_file_count(raw_tb, compression_ratio, target_file_mb=256.0):
    compressed_mb = (raw_tb * 1_000_000) / compression_ratio
    return max(1, math.ceil(compressed_mb / target_file_mb))


vol = stream_volume(100_000, 500)
print("Volume:", vol)
print("Kafka partitions:", min_kafka_partitions(vol["mb_per_sec"]))
print("Drain after 30m outage:", backlog_drain_minutes(30, 100_000, 160_000), "min")
print("Daily Parquet files:", compacted_file_count(vol["tb_per_day"], 5.0, 256.0))
`,
      hints: [
        'For `stream_volume`, `bytes_per_sec = events_per_sec * bytes_per_event`; divide by `1e6` for MB/s, multiply by `86_400` and divide by `1e12` for TB/day.',
        'For `min_kafka_partitions`, wrap `math.ceil((mb_per_sec / per_partition_mb_s) * headroom_factor)` in `max(1, ...)`.',
        'For `backlog_drain_minutes`, check `consume_rate <= produce_rate` first and return `None`. Notice the `60` cancels out cleanly: `outage_minutes * produce_rate / (consume_rate - produce_rate)`!',
        'For `compacted_file_count`, convert `raw_tb` to compressed MB via `(raw_tb * 1_000_000) / compression_ratio`, divide by `target_file_mb`, and `max(1, math.ceil(...))`.',
      ],
      solutionExplanation: md`Look at the crisp numbers for Kestrel Goods' 100k events/sec clickstream:
- **Throughput:** \`50 MB/s\` = **\`4.32 TB/day\`** (~1.58 PB/year raw!).
- **Kafka partitions:** At 5 MB/s per partition with 2× growth headroom → **20 partitions** (teams often round to 24 or 32 for clean consumer group divisibility).
- **Backlog drain:** A 30-minute outage builds 180M queued events. At 160k/s consume vs 100k/s live arrival (60k/s net drain), recovery takes **50 minutes**! If consume rate is ≤ 100k/s, lag grows forever (\`None\`) until you scale out.
- **Compaction:** 4.32 TB compressed 5× = 864,000 MB → **3,375 Parquet files/day** at 256 MB each (instead of 200,000 tiny uncompacted streaming files!).`,
      tests: [
        {
          name: 'stream_volume computes MB/s and TB/day accurately',
          code: md`v = stream_volume(100_000, 500)
assert v == {"mb_per_sec": 50.0, "tb_per_day": 4.32}, f"Got {v}"
v2 = stream_volume(10_000, 250)
assert v2 == {"mb_per_sec": 2.5, "tb_per_day": 0.216}, f"Got {v2}"`,
        },
        {
          name: 'min_kafka_partitions applies headroom and rounds up with floor 1',
          code: md`assert min_kafka_partitions(50.0, 5.0, 2.0) == 20
assert min_kafka_partitions(11.0, 5.0, 2.0) == 5
assert min_kafka_partitions(0.1, 5.0, 1.0) == 1`,
        },
        {
          name: 'backlog_drain_minutes accounts for live arrivals and returns None when under-provisioned',
          code: md`assert backlog_drain_minutes(30, 100_000, 160_000) == 50.0
assert backlog_drain_minutes(15, 10_000, 20_000) == 15.0
assert backlog_drain_minutes(30, 100_000, 100_000) is None
assert backlog_drain_minutes(30, 100_000, 90_000) is None`,
        },
        {
          name: 'compacted_file_count calculates target Parquet file count',
          code: md`assert compacted_file_count(4.32, 5.0, 256.0) == 3375
assert compacted_file_count(0.0001, 5.0, 256.0) == 1
assert compacted_file_count(1.0, 4.0, 250.0) == 1000`,
        },
      ],
    },
  },
};
