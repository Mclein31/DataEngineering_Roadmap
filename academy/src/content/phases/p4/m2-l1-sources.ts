import type { Lesson } from '../../types';
import { md } from './md';

const page1 = md`
{"data": [
  {"id": 1, "customer_id": 17, "total": "45.99",  "status": "paid",     "updated_at": "2026-11-30T09:00:00Z"},
  {"id": 2, "customer_id": 23, "total": "120.00", "status": "paid",     "updated_at": "2026-11-30T09:02:00Z"},
  {"id": 3, "customer_id": 42, "total": "8.50",   "status": "refunded", "updated_at": "2026-11-30T09:05:00Z"},
  {"id": 4, "customer_id": 8,  "total": "64.20",  "status": "paid",     "updated_at": "2026-11-30T09:11:00Z"}
], "next_cursor": "c2"}
`;
const page2 = md`
{"data": [
  {"id": 5, "customer_id": 17, "total": "12.00",  "status": "paid",     "updated_at": "2026-11-30T09:15:00Z"},
  {"id": 6, "customer_id": 99, "total": "300.00", "status": "pending",  "updated_at": "2026-11-30T09:20:00Z"},
  {"id": 7, "customer_id": 23, "total": "19.99",  "status": "paid",     "updated_at": "2026-11-30T09:31:00Z"},
  {"id": 8, "customer_id": 42, "total": "5.00",   "status": "paid",     "updated_at": "2026-11-30T09:40:00Z"}
], "next_cursor": "c3"}
`;
const page3 = md`
{"data": [
  {"id": 9,  "customer_id": 8,  "total": "77.70", "status": "paid", "updated_at": "2026-11-30T09:52:00Z"},
  {"id": 10, "customer_id": 17, "total": "15.00", "status": "paid", "updated_at": "2026-11-30T09:58:00Z"}
], "next_cursor": null}
`;

const apiStarterCommon = md`
import json
import time


class RateLimitError(Exception):
    """Raised by the API client when the server answers HTTP 429 Too Many Requests."""


class FakeOrdersApi:
    """Simulates GET /v1/orders?cursor=... by reading the JSON pages in api/.

    fail_times maps a cursor to how many 429 responses to return before succeeding.
    """
    PAGES = {None: "api/orders_page_1.json", "c2": "api/orders_page_2.json", "c3": "api/orders_page_3.json"}

    def __init__(self, fail_times=None):
        self.fail_times = dict(fail_times or {})
        self.calls = []

    def get_orders(self, cursor=None):
        self.calls.append(cursor)
        if self.fail_times.get(cursor, 0) > 0:
            self.fail_times[cursor] -= 1
            raise RateLimitError(f"429 Too Many Requests (cursor={cursor})")
        with open(self.PAGES[cursor]) as f:
            return json.load(f)
`;

const lesson: Lesson = {
  id: 'p4-sources-and-ingestion-patterns',
  title: 'Sources and ingestion patterns: batch, micro-batch and streaming',
  summary:
    'The four kinds of source systems, push vs pull, how to choose between batch, micro-batch and streaming, and how to extract every page from a rate-limited API.',
  minutes: 75,
  objectives: [
    'Describe how data is extracted from databases, APIs, files and event streams, and the main risk of each',
    'Explain push vs pull ingestion',
    'Choose between batch, micro-batch and streaming from latency requirements, cost and complexity — including when NOT to stream',
    'Explain offset, page-number and cursor pagination and why cursor pagination is preferred',
    'Write a Python extractor that follows cursors and retries HTTP 429 responses with exponential backoff',
  ],
  blocks: [
    {
      type: 'text',
      md: md`
## Why ingestion deserves its own lesson

Ingestion is the stage that touches systems you do not control. When a pipeline breaks, the cause is very often here: an API changed its pagination, a database credential expired, a partner sent a file with a new column, a stream fell behind. Worse, many ingestion bugs are **silent** — the job "succeeds" but loads only the first page of results, or skips rows updated during the extract.

A good ingestion design answers four questions for every source:

1. **What kind of source is it?** (database, API, file, event stream)
2. **Who initiates the transfer?** (push or pull)
3. **How fresh must the data be?** (batch, micro-batch or streaming)
4. **How much do we move each time?** (full or incremental — next lesson)

This lesson covers the first three.
`,
    },
    {
      type: 'text',
      md: md`
## The four kinds of sources

### 1. Operational databases (OLTP)
PineCart's orders live in PostgreSQL. You can extract them in three ways, from simplest to most robust:

- **Query the tables** (\`SELECT ... WHERE updated_at > :last_run\`). Simple, but every heavy query competes with the app for resources. Never run big extracts against the primary database at peak time.
- **Query a read replica** — a copy that receives the primary's changes and serves read-only traffic. Same SQL, no impact on checkout. The usual first step.
- **Read the change log** (*log-based change data capture*, covered next lesson). Databases write every change to a log before applying it (PostgreSQL's **WAL**, *write-ahead log*; MySQL's binlog). Tools such as Debezium read that log and emit every insert, update and delete as an event — the lowest impact and the only way to see deletes reliably.

### 2. APIs
SaaS tools (payments, CRM, ads) expose **REST APIs**: you send an HTTP request, you get JSON back. APIs bring their own rules:

- **Authentication** — API keys or OAuth tokens that expire and must be stored as secrets, never in code.
- **Pagination** — results come in pages; you must follow them all.
- **Rate limits** — the server allows N requests per minute and answers **HTTP 429 Too Many Requests** beyond that, often with a \`Retry-After\` header saying how long to wait.
- **Transient errors** — HTTP 500/502/503 and timeouts happen; retry them. Client errors (400, 401, 404) usually mean your request is wrong; retrying will not help.

### 3. Files
Partners and older systems send **files**: CSV exports dropped on SFTP, JSON dumps in an S3 bucket, Excel sheets by email (sadly). Risks: schema changes without warning, partial uploads (a file read while it is still being written), duplicates (the same file sent twice), encodings and delimiters. Good practice: process a file only after a "done" marker or when its size is stable, and record which files you already loaded.

### 4. Event streams
Websites, apps and devices emit **events** — small records describing something that happened ("user 17 added MUG-01 to cart at 09:01:10"). Events are published to a log such as **Apache Kafka**, Amazon Kinesis or Google Pub/Sub, where consumers read them in order. Risks: duplicates (at-least-once delivery), out-of-order and late events, and schemas that drift as developers add fields.

| Source | Typical extraction | Main risk |
|---|---|---|
| OLTP database | Replica query or log-based CDC | Load on production; missing deletes |
| REST API | Paginated HTTP requests | Partial pages, rate limits, auth expiry |
| Files | Pick up from object storage / SFTP | Partial or duplicate files, schema drift |
| Event stream | Consume from Kafka/Kinesis/Pub/Sub | Duplicates, late or out-of-order events |

## Push vs pull

- **Pull**: your pipeline asks the source for data (query a database, call an API, list a bucket). You control timing and retries.
- **Push**: the source sends data to you (webhooks calling your endpoint, an app publishing to Kafka, a partner uploading files). The source controls timing; you must be available and must store what arrives before processing it.

Many real pipelines combine both: an app **pushes** events to Kafka; a consumer **pulls** from Kafka.
`,
    },
    {
      type: 'text',
      md: md`
## Batch, micro-batch and streaming

**Latency** is the delay between something happening in a source and the data being usable downstream. Three processing styles trade latency for cost and complexity:

| Style | How it works | Typical latency | Example |
|---|---|---|---|
| **Batch** | Process a bounded chunk on a schedule (hourly, daily) | Minutes to a day | Nightly load of yesterday's orders for finance reporting |
| **Micro-batch** | Process small batches very frequently (every few seconds/minutes) | Seconds to minutes | Spark Structured Streaming's default trigger; near-real-time dashboards |
| **Streaming** | Process each event as it arrives, continuously | Milliseconds to seconds | Fraud check on a card payment before it is approved |

\`\`\`mermaid
flowchart TB
  subgraph B["Batch: bounded chunks on a schedule"]
    direction LR
    b1["00:00-23:59 orders"] --> bj["Job at 01:00"] --> bt[("Warehouse")]
  end
  subgraph M["Micro-batch: tiny batches, often"]
    direction LR
    m1["events from last 30 s"] --> mj["Job every 30 s"] --> mt[("Table")]
  end
  subgraph S["Streaming: one event at a time"]
    direction LR
    s1["event"] --> sj["Always-on consumer"] --> st[("Alert / table")]
  end
\`\`\`

### When NOT to stream
Streaming is exciting, so teams adopt it too early. Ask: **what decision changes if the data is 1 second old instead of 1 hour old?** If the honest answer is "none" — as for most finance, marketing and management reporting — batch is cheaper and simpler: you can rerun a failed day, test with fixed inputs, and avoid always-on infrastructure. Stream when the value of data decays in seconds: fraud detection, live inventory, operational alerting, real-time personalisation.

A practical rule: **start with batch, shorten the schedule if needed, and move to streaming only for the use cases that truly need it.** Many "real-time" requirements turn out to be "every 15 minutes", which a micro-batch or frequent batch handles well.
`,
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-latency-choice',
          prompt: 'Finance needs yesterday\'s complete order totals by 08:00 each morning. Which processing style fits best?',
          options: ['Streaming with Kafka and a stateful consumer', 'Daily batch', 'Micro-batch every 5 seconds', 'Manual CSV export by an analyst'],
          answer: 1,
          explanation:
            'A daily deadline is easily met by a **daily batch**, which is simpler to test, rerun and pay for. Streaming and micro-batch add always-on cost and complexity for no business benefit; manual exports are not a pipeline.',
          tags: ['batch-vs-streaming'],
        },
        {
          kind: 'mcq',
          id: 'p4-q-push-pull',
          prompt: 'The payment provider calls a PineCart HTTPS endpoint every time a payment succeeds (a webhook). From PineCart\'s point of view this ingestion is:',
          options: ['Pull', 'Push', 'Batch', 'Change data capture'],
          answer: 1,
          explanation:
            'The source initiates the transfer, so it is **push**. Your endpoint must be available and should persist each payload before processing it. (It is also event-driven, not batch.)',
          tags: ['ingestion-patterns'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## Extracting from a paginated API, step by step

APIs never return a million rows in one response. They return **pages**, and there are three common styles:

| Style | Request | Problem |
|---|---|---|
| **Page number** | \`?page=3&per_page=100\` | If rows are inserted while you paginate, items shift between pages: you skip or duplicate some. |
| **Offset/limit** | \`?offset=200&limit=100\` | Same shifting problem; large offsets are also slow for the server. |
| **Cursor** | \`?cursor=c3\` (opaque token from the previous response) | Stable: the cursor marks a position, so concurrent inserts do not shift results. Preferred by most modern APIs. |

The algorithm for cursor pagination:

1. Request the first page with no cursor.
2. Save the page's records.
3. Read \`next_cursor\` from the response. If it is empty, stop; otherwise request the next page with it.

### Retries and exponential backoff

When the server answers **429** (or a transient 5xx), the right move is to **wait and retry** — but not immediately, and not forever. **Exponential backoff** doubles the wait after each failed attempt (1 s, 2 s, 4 s, …) so a struggling server gets breathing room; a **maximum number of retries** makes the job fail loudly instead of hanging. Production code also adds *jitter* (a small random extra wait) so many clients do not retry in lockstep, and honours the \`Retry-After\` header when present.

Here is the shape of a real extractor using only the standard library (it needs network access, so it is shown, not run):

\`\`\`python
import json, time, urllib.request, urllib.error

def get_page(cursor=None):
    url = "https://api.example.com/v1/orders" + (f"?cursor={cursor}" if cursor else "")
    req = urllib.request.Request(url, headers={"Authorization": "Bearer <token from a secret store>"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)

def extract_all(max_retries=5):
    records, cursor = [], None
    while True:
        for attempt in range(max_retries + 1):
            try:
                page = get_page(cursor)
                break
            except urllib.error.HTTPError as e:
                if e.code not in (429, 500, 502, 503) or attempt == max_retries:
                    raise                      # not retryable, or out of retries
                time.sleep(2 ** attempt)       # 1, 2, 4, 8 ... seconds
        records.extend(page["data"])
        cursor = page.get("next_cursor")
        if not cursor:
            return records
\`\`\`

In the exercise you implement the same logic against a **simulated** API (the browser sandbox has no network), with two improvements that make it testable: the API client and the \`sleep\` function are passed in as parameters.
`,
    },
    {
      type: 'callout',
      tone: 'mistake',
      title: 'The "first page only" bug',
      md: md`
The most common API-ingestion bug is forgetting pagination: the job loads the first 100 records, exits successfully, and nobody notices until a report is mysteriously low. Always assert something about completeness — compare the number of records with a \`total_count\` field if the API offers one, or monitor the daily row count.
`,
    },
    {
      type: 'exercise',
      exercise: {
        kind: 'python',
        id: 'p4-ex-paginated-api',
        title: 'Extract every page from a rate-limited API',
        difficulty: 'intermediate',
        tags: ['ingestion-api', 'pagination', 'retries', 'python-exceptions'],
        files: {
          'api/orders_page_1.json': page1,
          'api/orders_page_2.json': page2,
          'api/orders_page_3.json': page3,
        },
        prompt: md`
\`FakeOrdersApi\` simulates PineCart's payment provider: \`get_orders(cursor)\` returns a page \`{"data": [...], "next_cursor": ...}\` read from the files in \`api/\` (3 pages, 10 orders), and it can be told to raise \`RateLimitError\` (an HTTP 429) a few times before a page succeeds. **Do not modify the two classes.**

Implement \`extract_all(api, max_retries=3, sleep=time.sleep)\`:

1. Start with \`cursor = None\` and follow \`next_cursor\` until it is \`None\`, collecting every record (in order).
2. If \`api.get_orders\` raises \`RateLimitError\`, call \`sleep(wait)\` and retry the **same** cursor. Waits grow exponentially: \`1\`, \`2\`, \`4\`, … seconds (reset for each new page).
3. Allow at most \`max_retries\` retries per page; if the page still fails, let the \`RateLimitError\` propagate (fail loudly).
4. Return the list of records.

The tests pass a fake \`sleep\` that just records the waits, so nothing actually sleeps.
`,
        starter: md`
${''}`.concat(apiStarterCommon, md`


def extract_all(api, max_retries=3, sleep=time.sleep):
    records = []
    cursor = None
    # Loop over pages:
    #   - call api.get_orders(cursor), retrying RateLimitError with sleep(1), sleep(2), sleep(4)...
    #   - extend records with page["data"]
    #   - move to page["next_cursor"]; stop when it is None
    return records
`),
        hints: [
          'Use two loops: an outer `while True` over pages and an inner loop over attempts for the current page.',
          'Inside the attempt loop: `try: page = api.get_orders(cursor); break` and `except RateLimitError:` — if `attempt == max_retries: raise`, else `sleep(2 ** attempt)`.',
          'With `for attempt in range(max_retries + 1)` you make 1 initial call + `max_retries` retries, and the waits are `2**0, 2**1, ...` = 1, 2, 4.',
          'After a successful call: `records.extend(page["data"])`, `cursor = page["next_cursor"]`, and `if cursor is None: return records`.',
        ],
        solution: md`
${''}`.concat(apiStarterCommon, md`


def extract_all(api, max_retries=3, sleep=time.sleep):
    records = []
    cursor = None
    while True:
        for attempt in range(max_retries + 1):
            try:
                page = api.get_orders(cursor)
                break
            except RateLimitError:
                if attempt == max_retries:
                    raise
                sleep(2 ** attempt)
        records.extend(page["data"])
        cursor = page["next_cursor"]
        if cursor is None:
            return records
`),
        solutionExplanation: md`
The extractor separates **two loops with two jobs**: the outer loop walks pages by cursor; the inner loop retries one page. Keeping the retry counter inside the page loop means a slow page 2 does not "use up" retries for page 3.

\`for attempt in range(max_retries + 1)\` gives one initial try plus \`max_retries\` retries. On the last failed attempt we \`raise\` — a pipeline that silently returns partial data is worse than one that fails, because the failure is visible and can be retried by the orchestrator.

Passing \`sleep\` (and the \`api\` client) as parameters is **dependency injection**: production code uses \`time.sleep\` and a real HTTP client, tests use fakes. You will see this pattern in every well-tested pipeline.

Real extractors add three things you can try next: honour the \`Retry-After\` header, add random jitter to the wait, and write each raw page to storage as it arrives so a crash on page 900 does not lose pages 1–899.
`,
        tests: [
          {
            name: 'collects all 10 orders across 3 pages, in order',
            code: md`
api = FakeOrdersApi()
out = extract_all(api, sleep=lambda s: None)
assert isinstance(out, list), "extract_all must return a list of records"
assert len(out) == 10, f"expected 10 records from 3 pages, got {len(out)} — are you following next_cursor?"
assert [r["id"] for r in out] == list(range(1, 11)), "records should keep the API order"
assert api.calls == [None, "c2", "c3"], f"expected one call per page, got calls {api.calls}"
`,
          },
          {
            name: 'retries a 429 with exponential backoff (1, 2)',
            code: md`
waits = []
api = FakeOrdersApi(fail_times={"c2": 2})
out = extract_all(api, sleep=waits.append)
assert len(out) == 10, "after retrying, all 10 records should be extracted"
assert waits == [1, 2], f"expected waits [1, 2] for two 429s, got {waits}"
assert api.calls == [None, "c2", "c2", "c2", "c3"], f"the same cursor must be retried, got {api.calls}"
`,
          },
          {
            name: 'retry budget resets for each page',
            code: md`
waits = []
api = FakeOrdersApi(fail_times={"c2": 3, "c3": 3})
out = extract_all(api, max_retries=3, sleep=waits.append)
assert len(out) == 10, "3 failures per page is within a budget of 3 retries per page"
assert waits == [1, 2, 4, 1, 2, 4], f"waits should restart at 1 for each page, got {waits}"
`,
          },
          {
            name: 'gives up after max_retries and raises RateLimitError',
            code: md`
api = FakeOrdersApi(fail_times={"c3": 10})
try:
    extract_all(api, max_retries=3, sleep=lambda s: None)
except RateLimitError:
    pass
else:
    raise AssertionError("extract_all should re-raise RateLimitError when a page keeps failing")
assert api.calls.count("c3") == 4, f"expected 1 try + 3 retries for c3, got {api.calls.count('c3')}"
`,
          },
        ],
      },
    },
    {
      type: 'quiz',
      questions: [
        {
          kind: 'mcq',
          id: 'p4-q-pagination-cursor',
          prompt: 'New orders are created constantly while your job pages through `/orders?offset=...`. What is the risk, and what helps?',
          options: [
            'No risk: offsets are always stable',
            'Rows shift between pages so some are skipped or duplicated; cursor pagination avoids this',
            'The API will return 429; increasing the page size fixes it',
            'The JSON becomes invalid; switch to XML',
          ],
          answer: 1,
          explanation:
            'With offset or page-number pagination, inserts and deletes shift every later row, so a record can move across a page boundary and be skipped or seen twice. A **cursor** marks a stable position. (Deduplicating by id downstream is still a good safety net.)',
          tags: ['pagination', 'ingestion-api'],
        },
        {
          kind: 'truefalse',
          id: 'p4-q-retry-400',
          prompt: 'An HTTP 400 Bad Request should be retried with exponential backoff, just like a 429.',
          answer: false,
          explanation:
            'A **400** means the request itself is wrong; sending it again will fail again. Retry transient conditions (429, 500, 502, 503, timeouts); fail fast on client errors and fix the request.',
          tags: ['retries', 'ingestion-api'],
        },
      ],
    },
    {
      type: 'text',
      md: md`
## How this looks at work

- **Buy before you build.** For common SaaS sources (Stripe, Salesforce, Google Ads), teams often use managed connectors — Fivetran, Airbyte (open source), or cloud services such as AWS AppFlow — which already handle pagination, rate limits, schema changes and incremental state. Custom Python extractors are for internal APIs and sources nobody supports.
- **Land raw first.** Extractors usually write each raw response (JSON) to object storage, partitioned by load date, *before* any parsing. If parsing logic has a bug, you re-parse; you do not re-call an API that may have rate limits or no history.
- **Databases go through replicas or CDC.** Direct queries on the production primary are reserved for tiny tables and off-peak hours.
- **Streams have consumers with offsets.** A Kafka consumer records which messages it has processed (its *offset*); after a crash it resumes from there — the streaming equivalent of a cursor.
- **Everything is monitored.** Row counts per run, extraction duration, number of retries and HTTP error codes are tracked, so "the API started rate limiting us" shows up on a chart before it becomes a missing-data incident.
`,
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Store credentials as secrets, not code',
      md: md`
API keys and database passwords belong in a secret manager (AWS Secrets Manager, GCP Secret Manager, Azure Key Vault, or your orchestrator's connections/variables) or environment variables — never in the repository. Leaked keys in Git history are one of the most common security incidents in data teams.
`,
    },
  ],
  commonMistakes: [
    'Running heavy extraction queries against the production primary database instead of a replica or CDC.',
    'Loading only the first page of an API response.',
    'Retrying forever (the job hangs) or not at all (one 429 fails the whole run).',
    'Retrying non-transient errors such as 400/401/404 instead of failing fast.',
    'Choosing streaming because it sounds modern when the business needs daily numbers.',
    'Processing files that are still being uploaded; wait for a completion marker or a stable size.',
    'Hard-coding API keys in pipeline code.',
  ],
  troubleshooting: [
    {
      problem: "UnboundLocalError: local variable 'page' referenced before assignment",
      fix: 'Your retry loop ended without a successful call and without raising. Make sure the last failed attempt re-raises (`if attempt == max_retries: raise`).',
    },
    {
      problem: 'The test reports waits like [1, 2, 4, 8, ...] continuing across pages.',
      fix: 'Reset the attempt counter for every page: create the retry loop inside the page loop.',
    },
    {
      problem: 'KeyError: None or FileNotFoundError when calling get_orders.',
      fix: 'Pass the cursor value exactly as returned (`page["next_cursor"]`), starting with `None` for the first page, and keep the provided classes unchanged.',
    },
  ],
  references: [
    { title: 'urllib.request — Extensible library for opening URLs', url: 'https://docs.python.org/3/library/urllib.request.html', publisher: 'Python Software Foundation' },
    { title: 'json — JSON encoder and decoder', url: 'https://docs.python.org/3/library/json.html', publisher: 'Python Software Foundation' },
    { title: '429 Too Many Requests', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Status/429', publisher: 'MDN Web Docs' },
    { title: 'RFC 9110: HTTP Semantics', url: 'https://www.rfc-editor.org/rfc/rfc9110', publisher: 'IETF' },
    { title: 'Apache Kafka documentation — Introduction', url: 'https://kafka.apache.org/documentation/#introduction', publisher: 'Apache Software Foundation' },
    { title: 'Hot Standby (read replicas)', url: 'https://www.postgresql.org/docs/current/hot-standby.html', publisher: 'PostgreSQL Global Development Group' },
  ],
};

export default lesson;
