import type { Lesson } from '../../types';

export const m4L4MlGenaiData: Lesson = {
  id: 'p8-m4-l4-ml-genai-data-pipelines',
  title: 'Data Pipelines for ML & GenAI: Point-in-Time Features and RAG',
  summary:
    'Build the data side of machine learning: leak-free point-in-time feature joins, feature stores, and the chunk-embed-index pipeline behind retrieval-augmented generation with incremental refresh and deletion propagation.',
  minutes: 60,
  tier: 'browser',
  objectives: [
    'Explain training/serving skew and data leakage, and why a naive join leaks future information into training data.',
    'Implement a point-in-time (as-of) join and verify it against a leakage test.',
    'Describe what a feature store provides (offline and online stores, a consistent definition) and when a table in the warehouse is enough.',
    'Design a RAG ingestion pipeline: chunking, embedding, indexing, metadata, incremental re-embedding by content hash, and delete propagation.',
  ],
  blocks: [
    {
      type: 'text',
      md: `## Why data engineers own the hardest part of ML

Model code is usually a few dozen lines; the failures in production ML are overwhelmingly **data** failures. Two of them are worth a whole lesson because they silently produce a model that looks excellent offline and fails in production.

### Failure 1: data leakage through time

Northstar wants to predict *"will this customer place another order in the next 30 days?"* The training set has one row per customer per snapshot date, labelled with what happened afterwards, and features such as \`orders_last_30d\` and \`support_tickets_open\`.

The tempting query joins each label row to the customer's **latest** feature row. That latest row was computed *after* the label's snapshot, so it includes behaviour from the future (the very orders you are trying to predict). The model learns "customers with orders in the next 30 days have many orders in the last 30 days" and scores a brilliant 0.97 AUC offline. In production, where the future is not yet known, performance collapses to 0.65. This is **leakage**.

The fix is the **point-in-time (as-of) join**: for each label with timestamp \`t\`, use the most recent feature value whose timestamp is **less than or equal to \`t\`** (and often *strictly before* a feature-availability delay, because a batch feature computed at midnight is not available until 02:00).

\`\`\`mermaid
sequenceDiagram
  participant F as Feature timeline (customer 7)
  participant L as Label event
  Note over F: t=100 orders_30d=2
  Note over F: t=200 orders_30d=5
  Note over F: t=300 orders_30d=9
  L->>F: label at t=250
  F-->>L: use t=200 value (5), NOT the latest (9)
\`\`\`

### Failure 2: training/serving skew

The training pipeline computes \`orders_last_30d\` in SQL over the warehouse; the online service re-implements it in Java over a cache that counts cancelled orders differently. Same name, different definition, so the model sees inputs in production that it never saw in training. The cure is **one definition, two materialisations**, which is the central idea of a **feature store**.`,
    },
    {
      type: 'text',
      md: `## Feature stores: what they are and when you need one

A **feature store** (Feast, Tecton, Databricks Feature Store, Vertex AI Feature Store, SageMaker Feature Store) provides:

- **A registry of feature definitions** (name, entity key such as \`customer_id\`, source, transformation, owner). One definition is the contract.
- **An offline store** (a lakehouse table or warehouse) used for **training**. Retrieval is a point-in-time join (in Feast, \`get_historical_features\`).
- **An online store** (Redis, DynamoDB, Bigtable) with the *latest* value per key for millisecond serving (\`get_online_features\`). A **materialisation job** copies from offline to online on a schedule.
- **Monitoring and lineage**: which models use this feature, how fresh is it.

You do **not** need one on day one. A well-named, tested table (\`features.customer_daily\` with a \`feature_date\` column) plus an as-of join in SQL or Python covers a lot of batch-scoring use cases. Adopt a feature store when *several* models share features, when you need low-latency online serving, or when training/serving skew has actually bitten you. Teams that install one prematurely mostly gain a new system to operate.

### Point-in-time join in SQL

\`\`\`sql
SELECT l.customer_id, l.event_ts, l.label, f.orders_30d
FROM labels l
LEFT JOIN LATERAL (
  SELECT orders_30d FROM features f
  WHERE f.customer_id = l.customer_id AND f.feature_ts <= l.event_ts
  ORDER BY f.feature_ts DESC LIMIT 1
) f ON true;
\`\`\`

Engines also provide \`ASOF JOIN\` (DuckDB, ClickHouse, Snowflake). In pandas, \`merge_asof\` does the same with \`direction="backward"\`. All three express the same rule: *latest value at or before the label time*.

### Other rules for leak-free datasets

1. **Split by time, not at random.** Train on January-October, validate on November. A random split lets the model see the same customer's future in training.
2. **Compute labels and features from the same event log with explicit cut-offs**, and record the cut-off in the dataset metadata.
3. **Version datasets.** With Iceberg or Delta, record the snapshot id used for training so a model can be reproduced exactly (time travel from the Iceberg lesson).`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p8-m4-l4-q1',
          prompt: 'A churn model scores 0.97 AUC offline but 0.65 in production. Training joined each label to the customer\'s latest feature row. What is the most likely cause?',
          options: ['The model is too small', 'Data leakage: features computed after the label time leaked future information', 'Parquet compression', 'Too many partitions'],
          answer: 1,
          explanation: 'Using the latest feature row for a historical label includes behaviour from after the label timestamp. A point-in-time join takes the latest value at or before the label time.',
          tags: ['ml-data', 'data-leakage'],
        },
        {
          kind: 'mcq',
          id: 'p8-m4-l4-q2',
          prompt: 'Which statement about a feature store is correct?',
          options: [
            'It replaces the need for any data warehouse',
            'It provides one feature definition materialised into an offline store for training and an online store for low-latency serving',
            'It automatically prevents all bias in a model',
            'It is required for every ML project',
          ],
          answer: 1,
          explanation: 'The core value is one definition and two materialisations, which prevents training/serving skew. Small projects can start with a tested feature table.',
          tags: ['ml-data', 'feature-store'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p8-m4-l4-ex1',
        title: 'Build a leak-free point-in-time feature join',
        difficulty: 'advanced',
        tags: ['ml-data', 'point-in-time-join', 'data-leakage'],
        prompt: `\`data/labels.json\` holds label rows \`{"customer_id", "event_ts", "label"}\` and \`data/features.json\` holds feature rows \`{"customer_id", "feature_ts", "orders_30d"}\`. Timestamps are integers (epoch seconds).

Implement \`point_in_time_join(labels, features, availability_delay=0) -> list[dict]\`, taking the two lists (already loaded). For each label, find the feature row for the **same customer** with the **largest \`feature_ts\` such that \`feature_ts + availability_delay <= event_ts\`**. Return one dict per label, in the **input order of the labels**, with keys \`customer_id\`, \`event_ts\`, \`label\`, \`orders_30d\` (use \`None\` when no feature row qualifies).

Also implement \`leaky_join(labels, features)\` that (incorrectly) joins the **latest** feature row per customer, and \`count_leaks(labels, features)\` returning how many labels get a *different* \`orders_30d\` from the leaky join than from the correct point-in-time join.`,
        files: {
          'data/labels.json': JSON.stringify(
            [
              { customer_id: 7, event_ts: 250, label: 1 },
              { customer_id: 7, event_ts: 50, label: 0 },
              { customer_id: 8, event_ts: 500, label: 0 },
              { customer_id: 9, event_ts: 300, label: 1 },
            ],
            null,
            2,
          ),
          'data/features.json': JSON.stringify(
            [
              { customer_id: 7, feature_ts: 100, orders_30d: 2 },
              { customer_id: 7, feature_ts: 200, orders_30d: 5 },
              { customer_id: 7, feature_ts: 300, orders_30d: 9 },
              { customer_id: 8, feature_ts: 500, orders_30d: 1 },
              { customer_id: 8, feature_ts: 600, orders_30d: 4 },
            ],
            null,
            2,
          ),
        },
        starter: `import json


def point_in_time_join(labels, features, availability_delay=0):
    # TODO: for each label, pick the newest feature with feature_ts + delay <= event_ts
    raise NotImplementedError


def leaky_join(labels, features):
    # TODO: join each label to the LATEST feature row of the customer (this is the bug)
    raise NotImplementedError


def count_leaks(labels, features):
    raise NotImplementedError
`,
        hints: [
          'Group features by customer_id into lists sorted by feature_ts. For each label scan that customer\'s list (or use bisect on the sorted timestamps).',
          'The qualifying condition is feature_ts + availability_delay <= event_ts. The newest qualifying row is the last one in the sorted list that satisfies it; if none does, use None.',
          'leaky_join takes features[-1] of the sorted list regardless of time. count_leaks compares the two result lists element by element.',
        ],
        solution: `import json
from bisect import bisect_right


def _index(features):
    by_customer = {}
    for f in features:
        by_customer.setdefault(f["customer_id"], []).append(f)
    for rows in by_customer.values():
        rows.sort(key=lambda r: r["feature_ts"])
    return by_customer


def point_in_time_join(labels, features, availability_delay=0):
    idx = _index(features)
    out = []
    for lab in labels:
        rows = idx.get(lab["customer_id"], [])
        stamps = [r["feature_ts"] + availability_delay for r in rows]
        pos = bisect_right(stamps, lab["event_ts"]) - 1
        value = rows[pos]["orders_30d"] if pos >= 0 else None
        out.append({"customer_id": lab["customer_id"], "event_ts": lab["event_ts"], "label": lab["label"], "orders_30d": value})
    return out


def leaky_join(labels, features):
    idx = _index(features)
    out = []
    for lab in labels:
        rows = idx.get(lab["customer_id"], [])
        value = rows[-1]["orders_30d"] if rows else None
        out.append({"customer_id": lab["customer_id"], "event_ts": lab["event_ts"], "label": lab["label"], "orders_30d": value})
    return out


def count_leaks(labels, features):
    good = point_in_time_join(labels, features)
    bad = leaky_join(labels, features)
    return sum(1 for g, b in zip(good, bad) if g["orders_30d"] != b["orders_30d"])
`,
        solutionExplanation: `Sorting each customer's features and using \`bisect_right\` finds the newest value at or before the label time in O(log n). For customer 7 at \`t=250\` the correct feature is the one from \`t=200\` (5 orders), whereas the leaky join returns the \`t=300\` value (9), which was computed *after* the label was observed. Customer 9 has no feature history, so the honest answer is \`None\` (the model must handle missing features), not a made-up default. Three of the four labels differ between the correct and leaky joins, which shows how pervasive the bug is when features update frequently. The \`availability_delay\` parameter models real pipelines where a daily feature computed at midnight is only usable hours later.`,
        tests: [
          {
            name: 'point-in-time join uses newest value at or before event time',
            code: `import json
labels = json.load(open("data/labels.json"))
features = json.load(open("data/features.json"))
res = point_in_time_join(labels, features)
assert [r["orders_30d"] for r in res] == [5, None, 1, None], f"got {[r['orders_30d'] for r in res]}"
assert [r["customer_id"] for r in res] == [7, 7, 8, 9], "labels must keep input order"`,
          },
          {
            name: 'availability delay shifts the cut-off',
            code: `import json
labels = json.load(open("data/labels.json"))
features = json.load(open("data/features.json"))
res = point_in_time_join(labels, features, availability_delay=60)
assert res[0]["orders_30d"] == 2, f"t=200+60=260 > 250 so the t=100 row must be used, got {res[0]['orders_30d']}"`,
          },
          {
            name: 'leak counter detects the bug',
            code: `import json
labels = json.load(open("data/labels.json"))
features = json.load(open("data/features.json"))
assert count_leaks(labels, features) == 3, f"got {count_leaks(labels, features)}"
assert leaky_join(labels, features)[0]["orders_30d"] == 9`,
          },
        ],
      },
    },
    {
      type: 'text',
      md: `## GenAI data pipelines: retrieval-augmented generation (RAG)

A large language model knows nothing about Northstar's return policy or yesterday's shipping delays. **Retrieval-augmented generation** fixes that at query time: the application retrieves relevant passages from *your* documents and puts them in the prompt. The retrieval quality, and therefore the answer quality, is determined by a data pipeline that is **ordinary data engineering**:

\`\`\`mermaid
flowchart LR
  S["Sources: wiki, PDFs, tickets, product docs"] --> E["Extract + clean text"]
  E --> C["Chunk (300-800 tokens, overlap)"]
  C --> H{"content hash changed?"}
  H -->|yes| B["Embed (batch)"]
  H -->|no| K["Keep existing vectors"]
  B --> V[("Vector index + metadata: doc_id, version, ACL, source_url")]
  K --> V
  D["Source deletion / ACL change"] --> X["Delete vectors by doc_id"] --> V
  Q["User question"] --> R["Embed query + top-k search + metadata filter"] --> V
  R --> P["Prompt + cited passages"] --> LLM
\`\`\`

### The stages and their data-engineering questions

1. **Extraction and cleaning.** PDFs, HTML and wikis contain headers, navigation and tables. Garbage in means garbage retrieved. Keep source URL and version for citations.
2. **Chunking.** Embedding a whole 40-page manual blurs meaning; embedding single sentences loses context. Typical chunks are a few hundred tokens with 10-20% overlap, split on structure (headings, paragraphs) where possible. Test chunk size on real questions: it is a tuned parameter, not a constant.
3. **Embedding.** A model turns each chunk into a vector. Store the **model name and version** with every vector: vectors from different models are *not comparable*, and upgrading the model means re-embedding everything.
4. **Indexing with metadata.** Vector stores (pgvector, OpenSearch, Pinecone, BigQuery vector search, Databricks Vector Search) do approximate nearest-neighbour search. Always store \`doc_id\`, \`version\`, \`source_url\` and **access-control metadata**, so retrieval can filter *before* the model sees text a user is not allowed to read. The governance lessons of this module apply fully: **a RAG index is a copy of your data and inherits its classification**.
5. **Freshness and incremental refresh.** Re-embedding is the expensive step (cost and rate limits). Compute a **content hash** per chunk; embed only chunks whose hash is new, and delete vectors whose chunk no longer exists. A full rebuild nightly is wasteful; an incremental diff is cheap and also makes **deletions** explicit.
6. **Deletion and right-to-erasure.** If a source document is deleted or a customer requests erasure, the chunks and vectors derived from it must go too. Treat the index like any downstream table in your lineage graph.
7. **Evaluation.** Keep a small set of real questions with the expected source passages and measure *retrieval hit rate* (is the right chunk in the top-k?) separately from answer quality. Most RAG problems are retrieval problems.

### Industry reality

Teams that do this well run RAG ingestion as a normal scheduled/streaming pipeline with tests, lineage and cost alerts (embedding cost per 1M tokens), and they treat prompt/response logging as data requiring the same retention and PII rules as any other dataset. Teams that do it badly have a notebook that embeds a folder once and nobody can say which documents are in the index.`,
    },
    {
      type: 'callout',
      tone: 'warning',
      title: 'A vector index leaks permissions if you let it',
      md: 'If a chunk from an HR-only document sits in the same index as public docs and retrieval ignores ACL metadata, the model will happily quote it to anyone. Filter on access metadata in the **query**, and re-sync ACL changes into the index like any other data change.',
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p8-m4-l4-q3',
          prompt: 'You switch the embedding model for your RAG index from model A to model B. What must you do?',
          options: ['Nothing, vectors are interchangeable', 'Re-embed all chunks (and queries) with model B, because vectors from different models are not comparable', 'Only re-embed new documents', 'Delete the metadata'],
          answer: 1,
          explanation: 'Different models produce different vector spaces. Mixing them in one index makes similarity scores meaningless. Store the model version with each vector and plan a full re-embed on upgrade.',
          tags: ['rag', 'embeddings'],
        },
        {
          kind: 'truefalse',
          id: 'p8-m4-l4-q4',
          prompt: 'When a source document is deleted for GDPR reasons, its vectors in the RAG index can safely stay because vectors are not readable by humans.',
          answer: false,
          explanation: 'Vectors and the stored chunk text are derived personal data. They must be deleted (by doc_id) and the deletion must be verifiable, like any downstream copy.',
          tags: ['rag', 'gdpr'],
        },
      ],
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p8-m4-l4-ex2',
        title: 'Incremental re-embedding plan with delete propagation',
        difficulty: 'intermediate',
        tags: ['rag', 'incremental-processing', 'content-hash'],
        prompt: `You maintain a RAG index. \`index\` is a dict mapping \`chunk_id\` to the stored SHA-256 \`content_hash\` of the chunk text that was embedded. After today's crawl you have \`current\`, a dict mapping \`chunk_id\` to the new chunk **text**.

Implement \`plan_reindex(index: dict, current: dict) -> dict\` returning:
- \`"to_embed"\`: sorted list of chunk ids that are new, or whose text hash differs from the stored hash
- \`"to_delete"\`: sorted list of chunk ids present in the index but missing from \`current\`
- \`"unchanged"\`: count of chunk ids whose hash is identical
- \`"estimated_tokens"\`: integer, \`ceil(total characters of the chunks in to_embed / 4)\` (rough token estimate)

Use \`hashlib.sha256(text.encode("utf-8")).hexdigest()\`.`,
        starter: `import hashlib
import math


def plan_reindex(index: dict, current: dict) -> dict:
    # TODO: hash current texts, compare to the stored hashes, find deletions
    raise NotImplementedError
`,
        hints: [
          'Build new_hashes = {cid: sha256(text)} for every current chunk. A chunk needs embedding if cid not in index or index[cid] != new_hashes[cid].',
          'Deletions are index keys that are not in current. Unchanged = the chunks whose hashes match.',
          'Tokens: sum(len(current[c]) for c in to_embed), divide by 4 and use math.ceil.',
        ],
        solution: `import hashlib
import math


def plan_reindex(index: dict, current: dict) -> dict:
    new_hashes = {cid: hashlib.sha256(text.encode("utf-8")).hexdigest() for cid, text in current.items()}
    to_embed = sorted(cid for cid, h in new_hashes.items() if index.get(cid) != h)
    to_delete = sorted(cid for cid in index if cid not in current)
    unchanged = sum(1 for cid, h in new_hashes.items() if index.get(cid) == h)
    chars = sum(len(current[cid]) for cid in to_embed)
    return {
        "to_embed": to_embed,
        "to_delete": to_delete,
        "unchanged": unchanged,
        "estimated_tokens": math.ceil(chars / 4),
    }
`,
        solutionExplanation: `Comparing content hashes turns a nightly full rebuild into a small diff: only new or edited chunks pay the embedding cost, unchanged chunks keep their vectors, and chunks that vanished from the source are **explicitly deleted**, which is what makes erasure and document retirement work. Hashing the *text* (not a modified-time) also avoids re-embedding a file that was merely re-saved. In a real pipeline the same plan would also include the embedding model version in the hash input, so a model upgrade invalidates every chunk.`,
        tests: [
          {
            name: 'detects new, changed and removed chunks',
            code: `import hashlib
h = lambda t: hashlib.sha256(t.encode("utf-8")).hexdigest()
index = {"a": h("alpha"), "b": h("beta old"), "c": h("gamma")}
current = {"a": "alpha", "b": "beta new text", "d": "delta chunk"}
r = plan_reindex(index, current)
assert r["to_embed"] == ["b", "d"], f"got {r['to_embed']}"
assert r["to_delete"] == ["c"], f"got {r['to_delete']}"
assert r["unchanged"] == 1`,
          },
          {
            name: 'token estimate rounds up',
            code: `import hashlib
current = {"x": "a" * 9, "y": "b" * 4}
r = plan_reindex({}, current)
assert r["estimated_tokens"] == 4, f"13 chars / 4 = 3.25 -> 4, got {r['estimated_tokens']}"
assert r["unchanged"] == 0`,
          },
        ],
      },
    },
  ],
  commonMistakes: [
    'Joining labels to the latest feature row instead of the value as of the label time (data leakage).',
    'Random train/test splits on time-dependent data, which leak the future into training.',
    'Defining the same feature twice (SQL for training, application code for serving), causing training/serving skew.',
    'Embedding documents once from a notebook with no hash tracking, no deletion path and no record of the embedding model version.',
    'Indexing restricted documents together with public ones and ignoring ACL metadata at query time.',
  ],
  troubleshooting: [
    {
      problem: 'The model performs far worse in production than in offline evaluation.',
      fix: 'Check for leakage first: recompute offline features strictly as of each label time, split by time, and compare feature distributions between training data and a sample of production requests (skew).',
    },
    {
      problem: 'RAG answers cite outdated policies even though the wiki was updated.',
      fix: 'Inspect the ingestion pipeline: is the content hash computed on the new text, did the job run, were old chunk ids deleted, and does the retriever filter by latest version? Compare chunk versions in the index against the source.',
    },
  ],
  references: [
    { title: 'Feast: point-in-time correct joins (historical features)', url: 'https://docs.feast.dev/getting-started/concepts/point-in-time-joins', publisher: 'Feast' },
    { title: 'pandas.merge_asof', url: 'https://pandas.pydata.org/docs/reference/api/pandas.merge_asof.html', publisher: 'pandas' },
    { title: 'pgvector: open-source vector similarity search for PostgreSQL', url: 'https://github.com/pgvector/pgvector', publisher: 'pgvector' },
    { title: 'DuckDB ASOF joins', url: 'https://duckdb.org/docs/stable/sql/query_syntax/from.html#as-of-joins', publisher: 'DuckDB' },
  ],
};
