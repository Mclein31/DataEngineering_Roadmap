import type { Project } from '../types';

const intermediateProjects: Project[] = [
  /* ====================================================================== */
  /* 1. api-to-postgres (Phase 4)                                           */
  /* ====================================================================== */
  {
    id: 'api-to-postgres',
    title: 'Incremental API-to-PostgreSQL Ingestion Service',
    level: 'intermediate',
    phase: 4,
    tier: 'container',
    problem: `**Kestrel Goods** pulls order updates hourly from an external order-management REST API into PostgreSQL. A naive full-table reload worked at 500 orders, but now:

- Re-downloading every historical order every hour hits API rate limits (\`429\`) and wastes bandwidth
- Truncating and reloading breaks downstream analysts mid-query and loses raw audit history
- Late-arriving updates (an order modified 2 minutes before the previous run committed) get silently missed if you query strictly \`updated_since = last_run_ts\` without a lookback overlap window
- Re-running a failed batch without monotonic timestamp guards lets stale out-of-order records overwrite newer order statuses

Your job is to build a **containerized, automated incremental API-to-PostgreSQL ingestion service** backed by a persistent \`pipeline_watermarks\` table, a configurable lookback overlap window, an append-only \`raw_api_orders\` JSONB landing table, atomic \`INSERT ... ON CONFLICT DO UPDATE\` upserts guarded by \`EXCLUDED.updated_at >= curated_orders.updated_at\`, and safe \`--since\` / \`--until\` backfill support.`,
    objectives: [
      'Implement watermark-driven incremental API ingestion with a lookback overlap buffer to capture late-arriving changes',
      'Separate immutable raw JSONB landing (`raw_api_orders`) from deduplicated, typed serving tables (`curated_orders`)',
      'Guarantee monotonic idempotent upserts in PostgreSQL so retries, overlap windows, and stale duplicates never regress newer state',
      'Commit data upserts and watermark advancement inside a single atomic database transaction so crashes never skip or double-advance watermarks',
      'Support safe historical backfills (`--since` / `--until`) without corrupting the production high-watermark',
    ],
    requirements: [
      'Run PostgreSQL 16 and a lightweight local mock REST API server together via `docker-compose.yml` with explicit `mem_limit` caps (combined <= 1 GB) and healthchecks',
      'Persist high-watermarks per pipeline in `pipeline_watermarks(pipeline_name PK, high_watermark timestamptz, updated_at timestamptz)` and audit every run in `ingestion_runs`',
      'Compute each incremental query start as `high_watermark - lookback_minutes` (default 15 minutes) to tolerate clock skew and late API indexing',
      'Paginate through `updated_since` cursor pages with retry/backoff (`429 Retry-After` and `5xx`) and land raw payloads into `raw_api_orders` with `payload_hash` deduplication',
      'Deduplicate records within a batch by `(order_id)` keeping the highest `updated_at`, then upsert into `curated_orders` with `WHERE EXCLUDED.updated_at >= curated_orders.updated_at`',
      'Advance `pipeline_watermarks.high_watermark` using `GREATEST(high_watermark, batch_max_updated_at)` inside the **same transaction** as the `curated_orders` upsert',
      'Support `--since` and `--until` CLI flags for bounded backfills that upsert rows without regressing `pipeline_watermarks`',
      'Verify crash-recovery and double-run idempotency with automated `pytest` tests',
    ],
    architecture: `flowchart LR
    API["Mock Order API<br/>(Docker Python HTTP<br/>updated_since + cursor)"] --> EXT["Incremental Ingestor<br/>Watermark - Lookback<br/>429/5xx Backoff"]
    WM[("pipeline_watermarks<br/>(high_watermark)")] -.->|Read cursor| EXT
    EXT --> RAW[("raw_api_orders<br/>Append-Only JSONB")]
    RAW --> TX["Single PG Transaction<br/>Dedup + ON CONFLICT<br/>WHERE EXCLUDED.updated_at >= current"]
    TX --> CUR[("curated_orders<br/>Typed Serving Table")]
    TX --> WM
    TX --> RUN[("ingestion_runs<br/>Audit & Metrics")]`,
    technologies: ['Python 3.12+', 'PostgreSQL 16', 'Docker Compose', 'httpx', 'psycopg v3', 'JSONB & ON CONFLICT', 'uv', 'pytest'],
    starterFiles: {
      'README.md': `# Kestrel Goods — Incremental API-to-PostgreSQL Ingestion

Automated incremental REST API ingestor with persistent PostgreSQL watermarks, lookback overlap windows, append-only JSONB landing, monotonic \`ON CONFLICT\` upserts, and safe backfills.

## Setup

### macOS (Apple Silicon / Intel) & Linux
\`\`\`bash
# 1. Start PostgreSQL + local mock Order API (combined mem_limit: 768 MB)
docker compose up -d --build

# 2. Create Python venv with uv
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"

# 3. Initialize schema and run two incremental syncs
export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/kestrel_ingest"
export API_BASE_URL="http://localhost:8085"
make migrate
make sync
make sync
\`\`\`

### Lightweight Fallback (8 GB Linux without Docker for Python)
Only \`postgres:16-alpine\` (512 MB) and \`mock_api\` (128 MB) need containers — or run \`python mock_api/server.py\` and native PostgreSQL directly with zero Docker overhead (~200 MB total RAM).

## Learner TODOs
- [ ] Explain why a 15-minute lookback window is needed even when the API sorts by \`updated_at\`
- [ ] Explain what breaks if watermark advancement runs in a separate transaction from the \`curated_orders\` upsert
- [ ] Document how your \`--since\` / \`--until\` backfill mode avoids regressing \`pipeline_watermarks\`
`,
      'docker-compose.yml': `services:
  postgres:
    image: postgres:16-alpine
    container_name: kestrel-api2pg-db
    mem_limit: 512m
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: kestrel_ingest
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d kestrel_ingest"]
      interval: 5s
      timeout: 5s
      retries: 5
    volumes:
      - pg_api2pg_data:/var/lib/postgresql/data

  mock-api:
    image: python:3.12-slim
    container_name: kestrel-api2pg-mock
    mem_limit: 256m
    working_dir: /app
    volumes:
      - ./mock_api:/app:ro
    command: ["python", "server.py"]
    ports:
      - "8085:8085"
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8085/health')"]
      interval: 5s
      timeout: 3s
      retries: 5

volumes:
  pg_api2pg_data:
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "api-to-postgres"
version = "0.1.0"
description = "Incremental API-to-PostgreSQL ingestion service with watermarks and idempotency"
requires-python = ">=3.12"
dependencies = [
  "httpx>=0.27",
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
      Makefile: `DATABASE_URL ?= postgresql://postgres:postgres@localhost:5432/kestrel_ingest
API_BASE_URL ?= http://localhost:8085

.PHONY: up down migrate sync backfill test lint

up:
\tdocker compose up -d

down:
\tdocker compose down -v

migrate:
\tpsql "$(DATABASE_URL)" -v ON_ERROR_STOP=1 -f sql/01_init.sql

sync:
\tDATABASE_URL="$(DATABASE_URL)" API_BASE_URL="$(API_BASE_URL)" .venv/bin/python -m ingestor.sync

backfill:
\tDATABASE_URL="$(DATABASE_URL)" API_BASE_URL="$(API_BASE_URL)" .venv/bin/python -m ingestor.sync --since 2026-11-01T00:00:00Z --until 2026-11-02T00:00:00Z

test:
\t.venv/bin/pytest -v

lint:
\t.venv/bin/ruff check src tests mock_api
`,
      'sql/01_init.sql': `CREATE TABLE IF NOT EXISTS pipeline_watermarks (
  pipeline_name  text PRIMARY KEY,
  high_watermark timestamptz NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS raw_api_orders (
  raw_id       bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  order_id     text NOT NULL,
  payload_hash text NOT NULL,
  payload      jsonb NOT NULL,
  fetched_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, payload_hash)
);

CREATE TABLE IF NOT EXISTS curated_orders (
  order_id     text PRIMARY KEY,
  customer_id  text NOT NULL,
  status       text NOT NULL CHECK (status IN ('placed', 'shipped', 'delivered', 'cancelled', 'returned')),
  total_amount numeric(10,2) NOT NULL CHECK (total_amount >= 0),
  updated_at   timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS ingestion_runs (
  run_id           bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  pipeline_name    text NOT NULL,
  window_start     timestamptz NOT NULL,
  window_end       timestamptz,
  records_fetched  integer NOT NULL DEFAULT 0,
  records_upserted integer NOT NULL DEFAULT 0,
  status           text NOT NULL CHECK (status IN ('running', 'succeeded', 'failed')),
  started_at       timestamptz NOT NULL DEFAULT now(),
  finished_at      timestamptz
);
`,
      'mock_api/server.py': `"""Zero-dependency local mock Order API supporting updated_since and cursor pagination."""
from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

ORDERS = [
    {"order_id": "ord-101", "customer_id": "c-01", "status": "delivered", "total_amount": "45.00", "updated_at": "2026-11-01T10:00:00Z"},
    {"order_id": "ord-102", "customer_id": "c-02", "status": "shipped",   "total_amount": "89.50", "updated_at": "2026-11-01T11:50:00Z"},
    {"order_id": "ord-103", "customer_id": "c-03", "status": "shipped",   "total_amount": "120.00", "updated_at": "2026-11-01T12:05:00Z"},
    {"order_id": "ord-104", "customer_id": "c-04", "status": "placed",    "total_amount": "32.25", "updated_at": "2026-11-01T12:15:00Z"},
    {"order_id": "ord-105", "customer_id": "c-05", "status": "delivered", "total_amount": "210.00", "updated_at": "2026-11-01T12:30:00Z"},
]
PAGE_SIZE = 2


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            self._send(200, {"status": "ok"})
            return
        if parsed.path != "/v1/orders":
            self._send(404, {"error": "not_found"})
            return
        qs = parse_qs(parsed.query)
        since = qs.get("updated_since", [""])[0]
        until = qs.get("updated_until", ["9999-12-31T23:59:59Z"])[0]
        offset = int(qs.get("cursor", ["0"])[0])
        filtered = [o for o in ORDERS if since <= o["updated_at"] <= until]
        page = filtered[offset : offset + PAGE_SIZE]
        next_cursor = str(offset + PAGE_SIZE) if offset + PAGE_SIZE < len(filtered) else None
        self._send(200, {"data": page, "next_cursor": next_cursor})

    def _send(self, code: int, body: dict) -> None:
        raw = json.dumps(body).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, format: str, *args: object) -> None:
        return


if __name__ == "__main__":
    HTTPServer(("0.0.0.0", 8085), Handler).serve_forever()
`,
      'src/ingestor/__init__.py': `"""Incremental API-to-PostgreSQL ingestor."""
`,
      'src/ingestor/sync.py': `"""Incremental watermark sync and bounded backfill entrypoint."""
from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone


def compute_fetch_since(watermark: datetime | None, lookback_minutes: int = 15) -> datetime:
    """Return watermark minus lookback overlap, or epoch start if no watermark exists yet."""
    if watermark is None:
        return datetime(1970, 1, 1, tzinfo=timezone.utc)
    return watermark - timedelta(minutes=lookback_minutes)


def deduplicate_batch(records: list[dict]) -> list[dict]:
    """Keep only the record with the latest updated_at for each order_id within a batch."""
    # TODO: deduplicate records by order_id comparing updated_at timestamps
    raise NotImplementedError("Implement deduplicate_batch")


def run_sync(database_url: str, api_base_url: str, since: str | None = None, until: str | None = None) -> dict:
    """Fetch incremental pages, land raw JSONB, upsert curated_orders, and advance watermark atomically."""
    # TODO:
    # 1. Read high_watermark from pipeline_watermarks (unless explicit --since backfill)
    # 2. Fetch paginated /v1/orders with retry/backoff
    # 3. Within ONE psycopg transaction: insert raw_api_orders (ON CONFLICT DO NOTHING),
    #    upsert curated_orders (WHERE EXCLUDED.updated_at >= curated_orders.updated_at),
    #    advance pipeline_watermarks with GREATEST(...) when not in backfill mode, and log ingestion_runs
    raise NotImplementedError("Implement run_sync")


def main() -> int:
    parser = argparse.ArgumentParser(description="Incremental API-to-PostgreSQL order sync")
    parser.add_argument("--since", default=None, help="Optional ISO-8601 backfill start")
    parser.add_argument("--until", default=None, help="Optional ISO-8601 backfill end")
    args = parser.parse_args()
    import os
    result = run_sync(os.environ["DATABASE_URL"], os.environ["API_BASE_URL"], args.since, args.until)
    print(result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`,
      'tests/test_sync.py': `"""Starter tests for incremental watermark ingestion."""
from datetime import datetime, timezone

from ingestor.sync import compute_fetch_since, deduplicate_batch


def test_compute_fetch_since_applies_lookback() -> None:
    wm = datetime(2026, 11, 1, 12, 0, 0, tzinfo=timezone.utc)
    assert compute_fetch_since(wm, lookback_minutes=15) == datetime(2026, 11, 1, 11, 45, 0, tzinfo=timezone.utc)


def test_deduplicate_batch_keeps_latest_updated_at() -> None:
    rows = [
        {"order_id": "ord-1", "status": "placed", "updated_at": "2026-11-01T12:00:00Z"},
        {"order_id": "ord-1", "status": "shipped", "updated_at": "2026-11-01T12:10:00Z"},
        {"order_id": "ord-1", "status": "placed", "updated_at": "2026-11-01T11:55:00Z"},
    ]
    deduped = deduplicate_batch(rows)
    assert len(deduped) == 1
    assert deduped[0]["status"] == "shipped"
    # TODO: add DB integration tests for atomic watermark advancement, stale update rejection, and backfill safety
`,
    },
    tasks: [
      {
        title: 'Launch PostgreSQL + Mock Order API and initialize tables',
        md: `Run \`make up && make migrate\`. Confirm both containers report \`healthy\` via \`docker compose ps\` and inspect \`http://localhost:8085/v1/orders?updated_since=2026-11-01T11:45:00Z\` with \`curl\`.`,
      },
      {
        title: 'Implement watermark lookup with lookback overlap math',
        md: `Query \`pipeline_watermarks\` for \`pipeline_name = 'orders_api'\`. When a watermark exists, subtract \`lookback_minutes\` (default 15) before passing \`updated_since\` to the API. When no row exists yet (first-ever run), start from epoch \`1970-01-01T00:00:00Z\`.`,
      },
      {
        title: 'Build the cursor-paginated HTTP fetcher with retry/backoff',
        md: `Implement a clean HTTP client module using \`httpx.Client(timeout=10.0)\` that traverses \`next_cursor\`, retries \`429\`/\`5xx\` with exponential backoff, and fails fast on \`4xx\`.`,
      },
      {
        title: 'Land immutable raw JSONB payloads with SHA-256 deduplication',
        md: `Compute a canonical SHA-256 hash of each JSON record (\`json.dumps(rec, sort_keys=True)\`) and insert into \`raw_api_orders (order_id, payload_hash, payload)\` using \`ON CONFLICT (order_id, payload_hash) DO NOTHING\`.

Because the overlap window re-fetches recent records on every run, the \`UNIQUE (order_id, payload_hash)\` constraint keeps \`raw_api_orders\` bloat-free while still recording every genuine mutation!`,
      },
      {
        title: 'Deduplicate within-batch duplicates before upserting curated_orders',
        md: `PostgreSQL throws \`ON CONFLICT DO UPDATE command cannot affect row a second time\` if a single multi-row \`INSERT\` contains the same \`order_id\` twice. Deduplicate the batch first (in Python or via SQL \`DISTINCT ON (order_id) ... ORDER BY order_id, updated_at DESC\`).`,
      },
      {
        title: 'Guard curated_orders with monotonic updated_at upserts',
        md: `Write your upsert with a conditional \`WHERE\` clause on the conflict update:

\`\`\`sql
INSERT INTO curated_orders (order_id, customer_id, status, total_amount, updated_at)
VALUES (%s, %s, %s, %s, %s)
ON CONFLICT (order_id) DO UPDATE
SET customer_id  = EXCLUDED.customer_id,
    status       = EXCLUDED.status,
    total_amount = EXCLUDED.total_amount,
    updated_at   = EXCLUDED.updated_at
WHERE EXCLUDED.updated_at >= curated_orders.updated_at;
\`\`\`

That single \`WHERE\` clause stops a stale replay from ever rolling back a newer \`delivered\` status to \`placed\`.`,
      },
      {
        title: 'Advance pipeline_watermarks atomically inside the same transaction',
        md: `Inside the exact same \`with conn.transaction():\` block as the \`curated_orders\` upsert, upsert \`pipeline_watermarks\` setting \`high_watermark = GREATEST(pipeline_watermarks.high_watermark, EXCLUDED.high_watermark)\`.

If the upsert fails mid-batch, the watermark rolls back automatically so the next scheduled run retries the exact same window cleanly.`,
      },
      {
        title: 'Implement non-regressing --since / --until backfill mode',
        md: `When \`--since\` is supplied on the CLI, fetch the bounded window \`[since, until]\`, land raw payloads, and upsert \`curated_orders\`, while leaving \`pipeline_watermarks\` untouched (or only advancing via \`GREATEST\` — never moving backward!). Record the run in \`ingestion_runs\`.`,
      },
      {
        title: 'Complete the in-browser PostgreSQL autograde & pytest integration tests',
        md: `Verify your transactional upsert + watermark logic in the browser autograde below, then write local \`pytest\` tests proving:
- Re-running \`make sync\` twice leaves identical rows and watermark
- A stale duplicate never overwrites a newer row
- A historical \`make backfill\` never moves \`high_watermark\` backward`,
      },
    ],
    testing: [
      'Unit tests for lookback watermark calculation (first run vs. existing watermark) and cross-page batch deduplication',
      'Idempotency test executing two consecutive incremental syncs and verifying identical row counts and watermark timestamp',
      'Stale-update protection test confirming an older `updated_at` payload never overwrites a newer `curated_orders` row',
      'Atomic rollback test verifying a simulated error during `curated_orders` upsert leaves `pipeline_watermarks` unchanged',
      'Backfill safety test confirming `--since` / `--until` loads historical rows without regressing `high_watermark`',
      'In-browser PGlite SQL autograde passes 100% of checks',
    ],
    expectedOutputs: [
      'Running Docker Compose stack (`postgres:16-alpine` + `mock-api`) under 800 MB combined RAM',
      'Populated `raw_api_orders`, `curated_orders`, `pipeline_watermarks`, and `ingestion_runs` tables in PostgreSQL',
      'Idempotent CLI supporting default incremental sync and bounded `--since`/`--until` backfills',
      'Passing `pytest -v` and `ruff` checks',
      'Updated `README.md` explaining lookback buffers, atomic watermark commits, and backfill safety',
    ],
    rubric: [
      { criterion: 'Docker Compose boots Postgres and mock API cleanly with healthchecks and <= 1 GB total mem_limit', points: 10 },
      { criterion: 'Watermark tracking with lookback overlap fetches incremental changes cleanly on first and subsequent runs', points: 15 },
      { criterion: 'Raw JSONB landing table deduplicates identical payloads by SHA-256 hash while preserving mutation history', points: 15 },
      { criterion: 'Batch deduplication and monotonic ON CONFLICT WHERE guard prevent duplicate-key errors and stale overwrites', points: 20 },
      { criterion: 'Curated upsert and watermark advancement execute atomically in a single PostgreSQL transaction', points: 15 },
      { criterion: 'Backfill mode (--since/--until) runs safely without regressing production watermarks', points: 10 },
      { criterion: 'Automated pytest suite, ruff lint, and README architectural notes are complete and verified', points: 15 },
    ],
    stretch: [
      'Add fault injection to `mock_api/server.py` (configurable `429 Retry-After` and `503` failures on every 3rd call) and verify end-to-end recovery',
      'Implement soft-delete propagation (`status = "deleted"` or `deleted_at`) from API tombstones into `curated_orders`',
      'Schedule the sync job via a lightweight cron / systemd timer or integrate it as an Airflow 3 TaskFlow task in Project `airflow-etl`',
      'Add Prometheus-style metrics or structured JSON logging (`duration_ms`, `pages_fetched`, `lag_seconds`) per run',
    ],
    hardware: 'Docker Compose caps Postgres at `512m` and the mock API at `256m` (768 MB total) — runs comfortably on both MacBook Air M5 (16 GB) and the 8 GB Ryzen 3 3250U Linux laptop. Native Postgres + local `python mock_api/server.py` drops memory below 250 MB.',
    autograde: {
      kind: 'sql',
      id: 'prj-api-to-postgres-check',
      title: 'Atomic Incremental Upsert & Watermark Advancement',
      difficulty: 'intermediate',
      tags: ['sql-incremental', 'watermarks', 'on-conflict', 'jsonb', 'idempotency'],
      xp: 180,
      datasets: [],
      setup: `
CREATE TABLE pipeline_watermarks (
  pipeline_name  text PRIMARY KEY,
  high_watermark timestamptz NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now()
);
INSERT INTO pipeline_watermarks (pipeline_name, high_watermark)
VALUES ('orders_api', '2026-11-01T12:00:00Z');

CREATE TABLE curated_orders (
  order_id     text PRIMARY KEY,
  customer_id  text NOT NULL,
  status       text NOT NULL,
  total_amount numeric(10,2) NOT NULL,
  updated_at   timestamptz NOT NULL
);
INSERT INTO curated_orders VALUES
  ('ord-101', 'c-01', 'delivered', 45.00, '2026-11-01T10:00:00Z'),
  ('ord-102', 'c-02', 'shipped',   89.50, '2026-11-01T11:50:00Z'),
  ('ord-103', 'c-03', 'placed',   120.00, '2026-11-01T12:00:00Z');

CREATE TABLE raw_api_batch (
  row_no  int PRIMARY KEY,
  payload jsonb NOT NULL
);
-- Simulated 15-minute overlap batch containing:
-- 1) stale older copy of ord-102 (11:40Z < existing 11:50Z) -> MUST NOT overwrite!
-- 2) newer status update for ord-103 (12:05Z, placed -> shipped) -> MUST overwrite!
-- 3) duplicate across cursor boundary for ord-104 (12:15Z placed vs 12:20Z shipped) -> keep latest!
-- 4) brand-new ord-105 (12:30Z)
INSERT INTO raw_api_batch VALUES
  (1, '{"order_id":"ord-102","customer_id":"c-02","status":"placed","total_amount":"89.50","updated_at":"2026-11-01T11:40:00Z"}'::jsonb),
  (2, '{"order_id":"ord-103","customer_id":"c-03","status":"shipped","total_amount":"120.00","updated_at":"2026-11-01T12:05:00Z"}'::jsonb),
  (3, '{"order_id":"ord-104","customer_id":"c-04","status":"placed","total_amount":"32.25","updated_at":"2026-11-01T12:15:00Z"}'::jsonb),
  (4, '{"order_id":"ord-104","customer_id":"c-04","status":"shipped","total_amount":"32.25","updated_at":"2026-11-01T12:20:00Z"}'::jsonb),
  (5, '{"order_id":"ord-105","customer_id":"c-05","status":"delivered","total_amount":"210.00","updated_at":"2026-11-01T12:30:00Z"}'::jsonb);
`,
      prompt: `The incremental API batch has landed in \`raw_api_batch(row_no, payload jsonb)\` alongside existing \`curated_orders\` and \`pipeline_watermarks\` (currently at \`2026-11-01T12:00:00Z\` for \`'orders_api'\`).

Write transactional SQL that:
1. Parses and deduplicates \`raw_api_batch\` by \`order_id\` keeping only the **latest \`updated_at\`** per order (resolving the duplicate \`ord-104\` in the batch).
2. Upserts the deduplicated rows into \`curated_orders\` using \`ON CONFLICT (order_id) DO UPDATE\` with the monotonic guard \`WHERE EXCLUDED.updated_at >= curated_orders.updated_at\` so the stale \`11:40:00Z\` payload for \`ord-102\` **cannot** regress its \`11:50:00Z\` \`shipped\` status.
3. Advances \`pipeline_watermarks.high_watermark\` for \`'orders_api'\` to \`GREATEST(high_watermark, (SELECT MAX((payload->>'updated_at')::timestamptz) FROM raw_api_batch))\`.
4. Finishes with \`SELECT order_id, status, total_amount, updated_at FROM curated_orders ORDER BY order_id;\`.`,
      starter: `-- 1. Deduplicate raw_api_batch and upsert monotonically into curated_orders
-- WITH parsed AS (...), deduped AS (...)
-- INSERT INTO curated_orders ... ON CONFLICT (order_id) DO UPDATE ... WHERE ...;

-- 2. Advance pipeline_watermarks for 'orders_api' using GREATEST(...)
-- UPDATE pipeline_watermarks ...;

-- 3. Return final curated_orders state
SELECT order_id, status, total_amount, updated_at
FROM curated_orders
ORDER BY order_id;
`,
      hints: [
        'Use `DISTINCT ON (order_id) ... ORDER BY order_id, updated_at DESC` on the parsed JSONB CTE so `ord-104` only appears once before hitting `ON CONFLICT`.',
        'Add `WHERE EXCLUDED.updated_at >= curated_orders.updated_at` at the end of the `ON CONFLICT (order_id) DO UPDATE SET ...` clause to block stale overwrites.',
        'Update `pipeline_watermarks` with `SET high_watermark = GREATEST(high_watermark, (SELECT MAX((payload->>\'updated_at\')::timestamptz) FROM raw_api_batch)), updated_at = now() WHERE pipeline_name = \'orders_api\'`.',
      ],
      solution: `BEGIN;

WITH parsed AS (
  SELECT
    payload->>'order_id' AS order_id,
    payload->>'customer_id' AS customer_id,
    payload->>'status' AS status,
    (payload->>'total_amount')::numeric(10,2) AS total_amount,
    (payload->>'updated_at')::timestamptz AS updated_at
  FROM raw_api_batch
),
deduped AS (
  SELECT DISTINCT ON (order_id)
    order_id, customer_id, status, total_amount, updated_at
  FROM parsed
  ORDER BY order_id, updated_at DESC
)
INSERT INTO curated_orders (order_id, customer_id, status, total_amount, updated_at)
SELECT order_id, customer_id, status, total_amount, updated_at
FROM deduped
ON CONFLICT (order_id) DO UPDATE
SET customer_id  = EXCLUDED.customer_id,
    status       = EXCLUDED.status,
    total_amount = EXCLUDED.total_amount,
    updated_at   = EXCLUDED.updated_at
WHERE EXCLUDED.updated_at >= curated_orders.updated_at;

UPDATE pipeline_watermarks
SET high_watermark = GREATEST(
      high_watermark,
      COALESCE((SELECT MAX((payload->>'updated_at')::timestamptz) FROM raw_api_batch), high_watermark)
    ),
    updated_at = now()
WHERE pipeline_name = 'orders_api';

COMMIT;

SELECT order_id, status, total_amount, updated_at
FROM curated_orders
ORDER BY order_id;
`,
      solutionExplanation: `Wrapping both the deduplicated \`INSERT ... ON CONFLICT DO UPDATE\` and the \`pipeline_watermarks\` update inside \`BEGIN ... COMMIT\` makes incremental progress atomic. \`DISTINCT ON (order_id) ORDER BY order_id, updated_at DESC\` resolves cross-page duplicates within the batch, while \`WHERE EXCLUDED.updated_at >= curated_orders.updated_at\` blocks out-of-order stale updates (\`ord-102\`) from regressing newer records.`,
      checks: [
        {
          type: 'assert',
          name: 'Stale payload did NOT overwrite newer ord-102 status',
          weight: 2,
          query: `SELECT status = 'shipped' AND updated_at = '2026-11-01T11:50:00Z'::timestamptz FROM curated_orders WHERE order_id = 'ord-102'`,
        },
        {
          type: 'assert',
          name: 'Updated ord-103 and deduplicated ord-104 reflect their latest versions',
          weight: 2,
          query: `SELECT EXISTS (SELECT 1 FROM curated_orders WHERE order_id = 'ord-103' AND status = 'shipped' AND updated_at = '2026-11-01T12:05:00Z'::timestamptz)
             AND EXISTS (SELECT 1 FROM curated_orders WHERE order_id = 'ord-104' AND status = 'shipped' AND updated_at = '2026-11-01T12:20:00Z'::timestamptz)`,
        },
        {
          type: 'assert',
          name: 'Historical untouched ord-101 preserved and new ord-105 inserted (5 total rows)',
          weight: 2,
          query: `SELECT count(*) = 5
             AND EXISTS (SELECT 1 FROM curated_orders WHERE order_id = 'ord-101' AND status = 'delivered')
             AND EXISTS (SELECT 1 FROM curated_orders WHERE order_id = 'ord-105' AND total_amount = 210.00)
             FROM curated_orders`,
        },
        {
          type: 'assert',
          name: 'pipeline_watermarks advanced monotonically to 2026-11-01T12:30:00Z',
          weight: 2,
          query: `SELECT high_watermark = '2026-11-01T12:30:00Z'::timestamptz FROM pipeline_watermarks WHERE pipeline_name = 'orders_api'`,
        },
        {
          type: 'resultMatches',
          name: 'Final curated_orders result matches expected state',
          ordered: true,
          weight: 2,
          expected: `SELECT order_id, status, total_amount, updated_at FROM (VALUES
            ('ord-101'::text, 'delivered'::text,  45.00::numeric(10,2), '2026-11-01T10:00:00Z'::timestamptz),
            ('ord-102'::text, 'shipped'::text,    89.50::numeric(10,2), '2026-11-01T11:50:00Z'::timestamptz),
            ('ord-103'::text, 'shipped'::text,   120.00::numeric(10,2), '2026-11-01T12:05:00Z'::timestamptz),
            ('ord-104'::text, 'shipped'::text,    32.25::numeric(10,2), '2026-11-01T12:20:00Z'::timestamptz),
            ('ord-105'::text, 'delivered'::text, 210.00::numeric(10,2), '2026-11-01T12:30:00Z'::timestamptz)
          ) AS t(order_id, status, total_amount, updated_at) ORDER BY order_id`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 2. ecommerce-analytics-db (Phase 3)                                    */
  /* ====================================================================== */
  {
    id: 'ecommerce-analytics-db',
    title: 'E-Commerce Star Schema, SCD Type 2 & Analytics Warehouse',
    level: 'intermediate',
    phase: 3,
    tier: 'browser',
    datasets: ['ecommerce'],
    problem: `**ShopFlow** (the Academy's \`ecommerce\` dataset: ~200 customers, 61 products, ~1,200 orders, ~3,000 line items, and payments) has outgrown querying raw OLTP tables directly:

- Joining \`order_items\` directly to \`payments\` causes **revenue fan-out** on split-payment orders (orders paid with a gift card + card double-count every line item!)
- Customer attributes like \`segment\` overwrite in place in OLTP, making historical cohort and VIP-migration analysis impossible
- Raw tables contain realistic data-quality traps: \`NULL\` emails, duplicate customer emails differing only in case/whitespace, a \`NULL\` product category (\`Gift Card 50\`), missing payments on delivered orders, and 1-cent underpayments

Your job is to design and build a **Kimball Star Schema** (\`dim_date\`, \`dim_product\`, \`dim_customer_scd2\`, \`fct_order_lines\`, \`fct_orders\`) directly on the \`ecommerce\` PostgreSQL dataset, implement an **SCD Type 2** merge procedure preserving customer segment history, and deliver executive analytical queries with verified zero-fan-out reconciliation.`,
    objectives: [
      'Audit raw OLTP e-commerce data-quality defects (fan-out traps, duplicate emails, NULL categories, split payments, underpayments) before modeling',
      'Design a Kimball Star Schema with explicit table grains separating line-item facts (`fct_order_lines`) from order-level payment reconciliation (`fct_orders`)',
      'Implement Slowly Changing Dimension Type 2 (`dim_customer_scd2`) with surrogate keys, contiguous `[valid_from, valid_to]` intervals, and no-op suppression when attributes are unchanged',
      'Write production analytical SQL using CTEs and window functions (MoM revenue growth, monthly signup cohort retention, repeat-purchase lag, category share)',
      'Verify warehouse correctness with automated SQL reconciliation and `EXPLAIN (ANALYZE, BUFFERS)` index tuning',
    ],
    requirements: [
      'Build `dim_date` covering every order and signup date with calendar attributes (`date_key`, `year`, `quarter`, `month`, `is_weekend`)',
      'Build `dim_product` mapping `NULL` category to `\'Uncategorized\'` while preserving `product_id`, `sku`, `name`, `unit_price`, and `active`',
      'Build `dim_customer_scd2` with surrogate key `customer_sk`, natural key `customer_id`, cleaned email (`LOWER(TRIM(email))`), `country`, `segment`, `valid_from`, `valid_to` (`9999-12-31` for current), and `is_current`',
      'Implement an SCD Type 2 update step that closes old rows (`valid_to = effective_date - 1`, `is_current = false`) and opens new versions ONLY when tracked attributes (`segment`) genuinely changed',
      'Build `fct_order_lines` at `(order_id, line_no)` grain with exact `net_amount = ROUND(quantity * unit_price * (1 - discount), 2)` matching `order_items` row-for-row with zero fan-out',
      'Build `fct_orders` at `(order_id)` grain reconciling aggregated line totals against aggregated `payments` (separate CTEs before joining!) to expose underpayments and missing payments',
      'Deliver five analytical queries: monthly net revenue + MoM % growth (`LAG`), cohort retention table, category revenue ranking (`DENSE_RANK`), payment reconciliation audit, and customer repeat-purchase interval',
      'Include SQL quality assertions confirming exactly one `is_current = true` row per customer, zero overlapping SCD2 date ranges, and exact total revenue reconciliation against source `order_items`',
    ],
    architecture: `flowchart LR
    subgraph OLTP["Source OLTP (ecommerce dataset)"]
        C["customers"]
        P["products"]
        O["orders"]
        OI["order_items"]
        PAY["payments"]
    end

    subgraph DIMS["Conformed Dimensions"]
        DD["dim_date"]
        DP["dim_product<br/>(NULL -> Uncategorized)"]
        DC["dim_customer_scd2<br/>(customer_sk, valid_from/to, is_current)"]
    end

    subgraph FACTS["Star Schema Facts"]
        FOL["fct_order_lines<br/>Grain: (order_id, line_no)"]
        FO["fct_orders<br/>Grain: (order_id)<br/>Pre-agg items + payments"]
    end

    C --> DC
    P --> DP
    O --> DD
    O --> FOL
    OI --> FOL
    O --> FO
    OI --> FO
    PAY --> FO
    DC --> FOL
    DP --> FOL
    DD --> FOL`,
    technologies: ['PostgreSQL 16+ (PGlite / psql)', 'Kimball Star Schema', 'SCD Type 2', 'Window Functions & CTEs', 'EXPLAIN ANALYZE'],
    starterFiles: {
      'README.md': `# ShopFlow — E-Commerce Analytics Star Schema & SCD2 Warehouse

Kimball dimensional warehouse built on the Academy's \`ecommerce\` PostgreSQL dataset with SCD Type 2 customer history, zero-fan-out fact tables, and executive analytical SQL.

## Running in the Browser (Zero Install)
All SQL runs natively inside the Academy's in-browser PostgreSQL (PGlite) engine seeded with the \`ecommerce\` dataset. Complete the autograde below and run the full query suite in the SQL workbench.

## Optional Local PostgreSQL Setup
- **macOS:** \`brew install postgresql@16 && brew services start postgresql@16 && createdb shopflow_dw\`
- **Linux:** \`sudo apt-get install -y postgresql && sudo -u postgres createdb shopflow_dw\`

## Bus Matrix & Grain Declarations (Learner TODOs)
- [ ] Fill in the grain for each fact and dimension table
- [ ] Document the exact revenue discrepancy caused by naive \`order_items JOIN payments\` fan-out
- [ ] Explain why \`dim_customer_scd2\` uses a surrogate key \`customer_sk\` rather than \`customer_id\` as its primary key
- [ ] Record the delivered orders with missing payments or 1-cent underpayments caught by your audit query
`,
      'sql/01_dimensions.sql': `-- 1. dim_date (calendar dimension covering all order and signup dates)
-- TODO: generate_series from min date to max date with year, quarter, month, day_of_week, is_weekend

-- 2. dim_product (coalesce NULL category to 'Uncategorized')
-- TODO: CREATE TABLE dim_product AS ...

-- 3. dim_customer_scd2 (surrogate key, cleaned email, valid_from, valid_to, is_current)
CREATE TABLE dim_customer_scd2 (
  customer_sk integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id integer NOT NULL,
  full_name   text NOT NULL,
  email_clean text,
  country     text NOT NULL,
  segment     text NOT NULL,
  valid_from  date NOT NULL,
  valid_to    date NOT NULL,
  is_current  boolean NOT NULL,
  CHECK (valid_from <= valid_to)
);
-- TODO: seed initial current rows from customers with valid_from = signup_date, valid_to = DATE '9999-12-31', is_current = true
`,
      'sql/02_facts.sql': `-- 1. fct_order_lines at grain (order_id, line_no)
-- TODO: CREATE TABLE fct_order_lines with net_amount = ROUND(quantity * unit_price * (1 - discount), 2)

-- 2. fct_orders at grain (order_id) reconciling order_items vs payments WITHOUT fan-out
-- TODO: aggregate order_items and payments in separate CTEs before joining to orders!
`,
      'sql/03_scd2_merge.sql': `-- Slowly Changing Dimension Type 2 Merge Pattern
-- Given stg_customer_updates(customer_id, new_segment, effective_date):
-- Step 1: Close current dim_customer_scd2 rows ONLY where segment IS DISTINCT FROM new_segment
--         (set valid_to = effective_date - 1, is_current = false)
-- Step 2: Insert new current rows (valid_from = effective_date, valid_to = DATE '9999-12-31', is_current = true)
--         for the closed/changed customers ONLY (no-op if segment did not change!).
-- TODO: implement Step 1 and Step 2 inside a single transaction
`,
      'sql/04_analytics_queries.sql': `-- Executive Analytical Queries over the Star Schema

-- 1. Monthly net revenue (placed/shipped/delivered) + Month-over-Month % growth using LAG()
-- TODO

-- 2. Category net revenue, distinct order count, % share of total, and DENSE_RANK()
-- TODO

-- 3. Monthly customer signup cohort retention (month 0, 1, 2, 3 active buyers)
-- TODO

-- 4. Payment reconciliation audit: delivered orders where ABS(net_amount - paid_amount) > 0.005
-- TODO

-- 5. Repeat-purchase cadence: median & average days between consecutive orders per customer
-- TODO
`,
      'sql/05_quality_checks.sql': `-- Warehouse Quality & Reconciliation Assertions (all must return 0 offending rows)

-- Check 1: Every customer has exactly ONE is_current = true row in dim_customer_scd2
SELECT customer_id, count(*) AS current_rows
FROM dim_customer_scd2
WHERE is_current = true
GROUP BY customer_id
HAVING count(*) <> 1;

-- Check 2: No overlapping SCD2 validity intervals for the same customer_id
-- TODO: self-join or LAG(valid_to) OVER (PARTITION BY customer_id ORDER BY valid_from) check

-- Check 3: Zero revenue fan-out: SUM(fct_order_lines.net_amount) == SUM(order_items net_amount)
-- TODO
`,
    },
    tasks: [
      {
        title: 'Audit the raw ecommerce dataset for data-quality traps',
        md: `Run exploratory queries against \`customers\`, \`products\`, \`orders\`, \`order_items\`, and \`payments\` to quantify:
- Customers with \`NULL\` emails vs. duplicate \`LOWER(TRIM(email))\`
- Products with \`category IS NULL\` (\`Gift Card 50\`)
- Orders with > 1 payment row (split payments and refunds — prove how joining \`order_items\` directly to \`payments\` inflates revenue!)`,
      },
      {
        title: 'Declare table grains and complete the Kimball Bus Matrix',
        md: `Document in \`README.md\` why you need **two** fact tables:
- \`fct_order_lines\` at grain \`(order_id, line_no)\` for product/category revenue
- \`fct_orders\` at grain \`(order_id)\` for order-to-payment reconciliation

Never put order-level \`paid_amount\` on every row of \`fct_order_lines\` — summing it would multiply payment totals by line count!`,
      },
      {
        title: 'Build dim_date and dim_product',
        md: `Populate \`dim_date\` via PostgreSQL \`generate_series\` covering the full date span of \`customers.signup_date\` and \`orders.order_ts\`. Build \`dim_product\` mapping \`COALESCE(category, 'Uncategorized')\` so gift-card revenue never silently drops out of \`GROUP BY category\` reports.`,
      },
      {
        title: 'Build dim_customer_scd2 with surrogate keys and initial load',
        md: `Create \`dim_customer_scd2\` with \`customer_sk\` identity PK, cleaned \`email_clean = LOWER(TRIM(email))\`, \`valid_from = signup_date\`, \`valid_to = DATE '9999-12-31'\`, and \`is_current = true\`. Add a partial unique index \`CREATE UNIQUE INDEX uq_dim_customer_current ON dim_customer_scd2 (customer_id) WHERE is_current;\` so PostgreSQL physically forbids two simultaneous active versions!`,
      },
      {
        title: 'Implement the SCD Type 2 merge procedure with no-op suppression',
        md: `Write a transactional 2-step SCD2 merge reading from \`stg_customer_updates(customer_id, new_segment, effective_date)\`:
1. \`UPDATE dim_customer_scd2\` closing current rows whose \`segment IS DISTINCT FROM new_segment\` (\`valid_to = effective_date - 1\`, \`is_current = false\`).
2. \`INSERT INTO dim_customer_scd2\` opening the new current version (\`valid_from = effective_date\`, \`valid_to = DATE '9999-12-31'\`, \`is_current = true\`) **only** for customers that actually changed (never insert a duplicate version when \`new_segment = segment\`!).`,
      },
      {
        title: 'Build fct_order_lines and zero-fan-out fct_orders',
        md: `Create \`fct_order_lines\` joined to \`orders\` with \`order_date = (o.order_ts AT TIME ZONE 'UTC')::date\` and \`net_amount = ROUND(oi.quantity * oi.unit_price * (1 - oi.discount), 2)\`.

Create \`fct_orders\` by aggregating \`order_items\` in one CTE and \`payments\` in a second CTE, then joining both onto \`orders\` by \`order_id\`.`,
      },
      {
        title: 'Write executive analytical queries (MoM growth, cohorts, payment audit)',
        md: `Implement all five queries in \`sql/04_analytics_queries.sql\`:
- Monthly net revenue + MoM growth using \`LAG(net_revenue) OVER (ORDER BY order_month)\`
- Category revenue share & \`DENSE_RANK()\`
- Monthly signup cohort retention matrix
- Delivered orders with \`ABS(net_amount - paid_amount) > 0.005\` (catches missing payments and 1-cent underpayments)
- Repeat-purchase interval using \`LAG(order_ts) OVER (PARTITION BY customer_id ORDER BY order_ts)\``,
      },
      {
        title: 'Run automated SQL quality assertions & complete the autograde',
        md: `Execute \`sql/05_quality_checks.sql\` verifying zero fan-out, zero overlapping SCD2 date ranges, and exact single-current-row guarantees. Complete the in-browser autograde exercise below.`,
      },
      {
        title: 'Profile analytical queries with EXPLAIN (ANALYZE, BUFFERS)',
        md: `Add composite indexes on \`fct_order_lines (status, order_date)\` and \`dim_customer_scd2 (customer_id, valid_from, valid_to)\`. Compare \`EXPLAIN (ANALYZE, BUFFERS)\` plans before and after indexing and summarize your observations in \`README.md\`.`,
      },
    ],
    testing: [
      'Every customer in `customers` has exactly one `is_current = true` row in `dim_customer_scd2` (enforced by partial unique index)',
      'SCD2 merge creates a second contiguous version (`prev.valid_to + 1 = next.valid_from`) for changed customers and ZERO new rows for unchanged customers',
      '`fct_order_lines` row count and `SUM(net_amount)` equal raw `order_items` 100% (proving zero fan-out)',
      '`fct_orders` row count equals raw `orders` 100% and surfaces both missing-payment delivered orders and 1-cent underpayments',
      'Category revenue totals include `Uncategorized` gift cards so sum across categories equals total valid order revenue',
      'In-browser PGlite autograde passes 100% of SCD2, fact-grain, and analytical checks',
    ],
    expectedOutputs: [
      'Complete Star Schema DDL & load scripts (`01_dimensions.sql`, `02_facts.sql`, `03_scd2_merge.sql`)',
      'Five verified executive SQL analytical queries (`04_analytics_queries.sql`)',
      'Zero-defect reconciliation and SCD2 invariant test suite (`05_quality_checks.sql`)',
      'Updated `README.md` with Bus Matrix, grain definitions, and fan-out/SCD2 design notes',
    ],
    rubric: [
      { criterion: 'Star schema cleanly separates dim_date, dim_product, dim_customer_scd2, fct_order_lines, and fct_orders by grain', points: 20 },
      { criterion: 'SCD Type 2 implementation preserves contiguous non-overlapping history and suppresses no-op updates', points: 25 },
      { criterion: 'Fact tables eliminate split-payment fan-out and reconcile 100% with source order_items and payments', points: 20 },
      { criterion: 'Analytical SQL accurately computes MoM growth, category ranking, cohort retention, and payment audits', points: 15 },
      { criterion: 'Automated SQL quality assertions and partial unique index enforce dimensional invariants', points: 10 },
      { criterion: 'README clearly documents Bus Matrix, data-quality findings, and EXPLAIN plan analysis', points: 10 },
    ],
    stretch: [
      'Implement a point-in-time historical join linking `fct_order_lines` to the exact `dim_customer_scd2.customer_sk` active on `order_date` (`order_date BETWEEN valid_from AND valid_to`) so historical VIP vs. Standard revenue is temporally accurate',
      'Build an accumulating-snapshot fact table `fct_order_fulfillment` tracking timestamps from `placed -> paid -> delivered/returned`',
      'Rewrite the SCD Type 2 merge using PostgreSQL 15+ `MERGE INTO` syntax and compare clarity and locking semantics against the 2-step `UPDATE + INSERT` pattern',
      'Export the star schema into DuckDB Parquet files and benchmark analytical query speed against PostgreSQL',
    ],
    hardware: 'Runs 100% in the browser on real PostgreSQL (PGlite, ~180–250 MB tab RAM) with zero local installation — ideal on both MacBook Air M5 and the 8 GB Ryzen 3 3250U Linux laptop.',
    autograde: {
      kind: 'sql',
      id: 'prj-ecommerce-analytics-db-check',
      title: 'Star Schema, SCD Type 2 Merge & Category Revenue Mart',
      difficulty: 'intermediate',
      tags: ['star-schema', 'scd2', 'dimensional-modeling', 'analytics-sql', 'ecommerce'],
      xp: 200,
      datasets: ['ecommerce'],
      setup: `
CREATE TABLE stg_customer_updates (
  customer_id    integer PRIMARY KEY,
  new_segment    text NOT NULL,
  effective_date date NOT NULL
);
-- Dynamically pick 2 customers with genuinely CHANGED segments and 1 customer with an UNCHANGED segment,
-- using an effective_date guaranteed to be strictly after every customer's signup_date.
INSERT INTO stg_customer_updates (customer_id, new_segment, effective_date)
SELECT
  c.customer_id,
  CASE WHEN c.segment = 'vip' THEN 'enterprise' ELSE 'vip' END AS new_segment,
  (SELECT MAX(signup_date) + 30 FROM customers) AS effective_date
FROM (SELECT customer_id, segment FROM customers ORDER BY customer_id LIMIT 2) c
UNION ALL
SELECT
  u.customer_id,
  u.segment AS new_segment,
  (SELECT MAX(signup_date) + 30 FROM customers) AS effective_date
FROM (SELECT customer_id, segment FROM customers ORDER BY customer_id OFFSET 2 LIMIT 1) u;
`,
      prompt: `Using the pre-seeded \`ecommerce\` dataset and the staged batch \`stg_customer_updates(customer_id, new_segment, effective_date)\` (2 changed customers + 1 unchanged customer), build the core star schema and apply an SCD Type 2 merge:

1. Create \`dim_customer_scd2\` with columns:
   \`customer_sk integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY\`, \`customer_id integer NOT NULL\`, \`full_name text NOT NULL\`, \`email_clean text\`, \`country text NOT NULL\`, \`segment text NOT NULL\`, \`valid_from date NOT NULL\`, \`valid_to date NOT NULL\`, \`is_current boolean NOT NULL\`.
   - Seed all rows from \`customers\` with \`full_name = first_name || ' ' || last_name\`, \`email_clean = LOWER(TRIM(email))\`, \`valid_from = signup_date\`, \`valid_to = DATE '9999-12-31'\`, \`is_current = true\`.
2. Apply an **SCD Type 2 merge** from \`stg_customer_updates\`:
   - Close existing current rows **only** where \`segment IS DISTINCT FROM new_segment\` (\`valid_to = effective_date - 1\`, \`is_current = false\`).
   - Insert new current rows (\`valid_from = effective_date\`, \`valid_to = DATE '9999-12-31'\`, \`is_current = true\`) for those changed customers **only** (do NOT create a duplicate row for the unchanged customer!).
3. Create \`fct_order_lines\` at grain \`(order_id, line_no)\` with columns:
   \`order_id\`, \`line_no\`, \`customer_id\`, \`product_id\`, \`order_date\` (\`(order_ts AT TIME ZONE 'UTC')::date\`), \`status\`, \`quantity\`, \`unit_price\`, \`discount\`, \`net_amount\` (\`ROUND(quantity * unit_price * (1 - discount), 2)\`).
4. Finish with a query returning \`(category, order_count, total_net_revenue)\` over \`fct_order_lines\` joined to \`products\` for \`status IN ('placed', 'shipped', 'delivered')\`, mapping \`NULL\` category to \`'Uncategorized'\`, where \`order_count = COUNT(DISTINCT order_id)\` and \`total_net_revenue = SUM(net_amount)\`, ordered by \`total_net_revenue DESC, category ASC\`.`,
      starter: `-- 1. Create and initially load dim_customer_scd2 from customers
CREATE TABLE dim_customer_scd2 (
  customer_sk integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id integer NOT NULL,
  full_name   text NOT NULL,
  email_clean text,
  country     text NOT NULL,
  segment     text NOT NULL,
  valid_from  date NOT NULL,
  valid_to    date NOT NULL,
  is_current  boolean NOT NULL
);

-- TODO: initial load + SCD Type 2 close & insert from stg_customer_updates

-- TODO: create and load fct_order_lines

-- Final category revenue query
SELECT 'TODO'::text AS category, 0::bigint AS order_count, 0.00::numeric AS total_net_revenue;
`,
      hints: [
        'In PostgreSQL you can capture the changed rows atomically in one statement using a data-modifying CTE (`WITH closed AS (UPDATE dim_customer_scd2 ... RETURNING ...) INSERT INTO dim_customer_scd2 ... SELECT ... FROM closed JOIN stg_customer_updates ...`), or run the `UPDATE` followed by an `INSERT ... WHERE NOT EXISTS (SELECT 1 FROM dim_customer_scd2 d WHERE d.customer_id = u.customer_id AND d.is_current = true)`.',
        'Remember `effective_date - 1` works directly on PostgreSQL `date` values (subtracting integer days).',
        'In `fct_order_lines`, join `order_items oi` to `orders o ON o.order_id = oi.order_id` — do NOT join `payments`, which would cause split-payment fan-out.',
        'Use `COALESCE(p.category, \'Uncategorized\')` and `COUNT(DISTINCT f.order_id)` in the final aggregation.',
      ],
      solution: `CREATE TABLE dim_customer_scd2 (
  customer_sk integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id integer NOT NULL,
  full_name   text NOT NULL,
  email_clean text,
  country     text NOT NULL,
  segment     text NOT NULL,
  valid_from  date NOT NULL,
  valid_to    date NOT NULL,
  is_current  boolean NOT NULL,
  CHECK (valid_from <= valid_to)
);

CREATE UNIQUE INDEX uq_dim_customer_scd2_current
  ON dim_customer_scd2 (customer_id)
  WHERE is_current;

INSERT INTO dim_customer_scd2 (
  customer_id, full_name, email_clean, country, segment, valid_from, valid_to, is_current
)
SELECT
  customer_id,
  first_name || ' ' || last_name AS full_name,
  LOWER(TRIM(email)) AS email_clean,
  country,
  segment,
  signup_date AS valid_from,
  DATE '9999-12-31' AS valid_to,
  true AS is_current
FROM customers;

WITH closed AS (
  UPDATE dim_customer_scd2 d
  SET valid_to   = u.effective_date - 1,
      is_current = false
  FROM stg_customer_updates u
  WHERE d.customer_id = u.customer_id
    AND d.is_current = true
    AND d.segment IS DISTINCT FROM u.new_segment
  RETURNING d.customer_id, d.full_name, d.email_clean, d.country, u.new_segment, u.effective_date
)
INSERT INTO dim_customer_scd2 (
  customer_id, full_name, email_clean, country, segment, valid_from, valid_to, is_current
)
SELECT
  customer_id,
  full_name,
  email_clean,
  country,
  new_segment AS segment,
  effective_date AS valid_from,
  DATE '9999-12-31' AS valid_to,
  true AS is_current
FROM closed;

CREATE TABLE fct_order_lines AS
SELECT
  oi.order_id,
  oi.line_no,
  o.customer_id,
  oi.product_id,
  (o.order_ts AT TIME ZONE 'UTC')::date AS order_date,
  o.status,
  oi.quantity,
  oi.unit_price,
  oi.discount,
  ROUND(oi.quantity * oi.unit_price * (1 - oi.discount), 2) AS net_amount
FROM order_items oi
JOIN orders o ON o.order_id = oi.order_id;

SELECT
  COALESCE(p.category, 'Uncategorized') AS category,
  COUNT(DISTINCT f.order_id) AS order_count,
  SUM(f.net_amount) AS total_net_revenue
FROM fct_order_lines f
JOIN products p ON p.product_id = f.product_id
WHERE f.status IN ('placed', 'shipped', 'delivered')
GROUP BY COALESCE(p.category, 'Uncategorized')
ORDER BY total_net_revenue DESC, category ASC;
`,
      solutionExplanation: `Using a PostgreSQL writable CTE (\`WITH closed AS (UPDATE ... RETURNING ...) INSERT ...\`) executes the SCD Type 2 close-and-insert atomically in a single statement, touching only rows whose \`segment IS DISTINCT FROM u.new_segment\`. The partial unique index \`WHERE is_current\` enforces at most one active version per customer, while \`fct_order_lines\` keeps grain strictly at \`(order_id, line_no)\` to prevent payment fan-out.`,
      checks: [
        {
          type: 'assert',
          name: 'Every customer has exactly one is_current = true row in dim_customer_scd2',
          weight: 2,
          query: `SELECT (SELECT count(*) FROM dim_customer_scd2 WHERE is_current = true) = (SELECT count(*) FROM customers)
             AND NOT EXISTS (
               SELECT customer_id FROM dim_customer_scd2 WHERE is_current = true GROUP BY customer_id HAVING count(*) <> 1
             )`,
        },
        {
          type: 'assert',
          name: 'SCD2 merge created exactly 2 new versions for changed customers and 0 for the unchanged customer',
          weight: 3,
          query: `SELECT (SELECT count(*) FROM dim_customer_scd2) = (SELECT count(*) FROM customers) + 2
             AND (
               SELECT count(*) FROM dim_customer_scd2 d
               JOIN stg_customer_updates u ON u.customer_id = d.customer_id
               WHERE d.is_current = true AND d.segment = u.new_segment
             ) = 3
             AND (
               SELECT count(*) FROM dim_customer_scd2 d
               JOIN stg_customer_updates u ON u.customer_id = d.customer_id
               WHERE d.is_current = false AND d.valid_to = u.effective_date - 1
             ) = 2`,
        },
        {
          type: 'assert',
          name: 'All SCD2 validity intervals are contiguous and non-overlapping',
          weight: 2,
          query: `WITH ordered AS (
            SELECT customer_id, valid_from, valid_to,
                   LAG(valid_to) OVER (PARTITION BY customer_id ORDER BY valid_from) AS prev_to
            FROM dim_customer_scd2
          )
          SELECT NOT EXISTS (
            SELECT 1 FROM ordered WHERE valid_from > valid_to OR (prev_to IS NOT NULL AND prev_to + 1 <> valid_from)
          )`,
        },
        {
          type: 'assert',
          name: 'fct_order_lines matches order_items row count and total net_amount with zero fan-out',
          weight: 2,
          query: `SELECT (SELECT count(*) FROM fct_order_lines) = (SELECT count(*) FROM order_items)
             AND (SELECT SUM(net_amount) FROM fct_order_lines) = (SELECT SUM(ROUND(quantity * unit_price * (1 - discount), 2)) FROM order_items)`,
        },
        {
          type: 'resultMatches',
          name: 'Category net revenue summary matches expected totals including Uncategorized',
          ordered: true,
          weight: 3,
          expected: `SELECT
            COALESCE(p.category, 'Uncategorized') AS category,
            COUNT(DISTINCT o.order_id) AS order_count,
            SUM(ROUND(oi.quantity * oi.unit_price * (1 - oi.discount), 2)) AS total_net_revenue
          FROM order_items oi
          JOIN orders o ON o.order_id = oi.order_id
          JOIN products p ON p.product_id = oi.product_id
          WHERE o.status IN ('placed', 'shipped', 'delivered')
          GROUP BY COALESCE(p.category, 'Uncategorized')
          ORDER BY total_net_revenue DESC, category ASC`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 3. transformation-pipeline (Phase 4)                                   */
  /* ====================================================================== */
  {
    id: 'transformation-pipeline',
    title: 'Layered Bronze / Silver / Gold ELT Transformation Pipeline',
    level: 'intermediate',
    phase: 4,
    tier: 'local',
    datasets: ['ecommerce'],
    problem: `Adapted and deepened from the roadmap's **Local Modern ELT Pipeline (PRJ-01)**: **Kestrel Goods** currently transforms raw landing tables with sprawling ad-hoc SQL queries directly inside BI tools. Whenever an upstream column changes, an email arrives in uppercase with trailing whitespace, or a duplicate customer signs up, five dashboards show five different revenue numbers.

Your job is to architect and build a **layered Medallion (Bronze → Silver → Gold) ELT pipeline** using **DuckDB + dbt-core** (zero cloud spend, < 500 MB RAM locally) — keeping raw Bronze immutable, standardizing and deduplicating in Silver, building business-grain Gold analytical marts with incremental materialization, and enforcing automated schema and singular revenue-reconciliation tests.`,
    objectives: [
      'Structure modular SQL transformations across strict Medallion layers: Bronze (immutable raw), Silver (cleaned, typed, deduplicated), and Gold (business-grain marts)',
      'Configure `dbt-core` with `dbt-duckdb` capped for 8 GB laptops (`memory_limit: 2GB`, `threads: 2`) and zero hardcoded table references (`source()` / `ref()`)',
      'Standardize messy entities (lowercased/trimmed emails, `INITCAP` cities, deterministic email deduplication preserving NULL-email records, payment-mismatch detection)',
      'Implement an incremental Silver model with a configurable lookback window and verify full-refresh vs. incremental parity',
      'Enforce data quality via generic schema tests (`unique`, `not_null`, `relationships`, `accepted_values`) and a singular revenue reconciliation test',
    ],
    requirements: [
      'Configure a working `dbt-duckdb` project (`dbt_project.yml`, `profiles.yml`) with `memory_limit: 2GB`, `threads: 2`, and `temp_directory` for out-of-core safety',
      'Bronze layer (`models/bronze/`): declare `sources.yml` and 1-to-1 views (`brz_customers`, `brz_orders`, `brz_order_items`, `brz_payments`) with zero business filtering',
      'Silver layer (`models/silver/`): build `slv_customers` (deduplicating non-null `LOWER(TRIM(email))` keeping earliest `signup_date` then lowest `customer_id`, normalizing `city` via `INITCAP(TRIM(city))`, retaining NULL-email rows) and `slv_orders` (1 row per `order_id`, pre-aggregated `net_amount` & `paid_amount`, `is_payment_mismatch` flag)',
      'Configure at least one Silver model (`slv_orders`) with `materialized="incremental"`, `unique_key="order_id"`, and a 3-day `is_incremental()` lookback filter',
      'Gold layer (`models/gold/`): build `gld_monthly_revenue` at grain `(order_month, country)` (`order_count`, `net_revenue`, `avg_order_value`) and `gld_customer_ltv` at grain `(customer_id)`',
      'Add schema tests (`unique`, `not_null`, `accepted_values`, `relationships`) across Silver and Gold `schema.yml` files',
      'Add a singular SQL test `tests/assert_revenue_reconciles.sql` asserting total Gold `net_revenue` matches Silver valid order revenue within `$0.01`',
      'Verify `dbt build` passes 100% of models and tests cleanly on both `--full-refresh` and incremental runs, and generate dbt lineage docs (`dbt docs generate`)',
    ],
    architecture: `flowchart LR
    subgraph SRC["Raw Landing (DuckDB / Postgres)"]
        RAW["raw.customers, raw.orders<br/>raw.order_items, raw.payments"]
    end

    subgraph BRZ["Bronze Layer (Views - Immutable)"]
        B1["brz_customers<br/>brz_orders<br/>brz_order_items<br/>brz_payments"]
    end

    subgraph SLV["Silver Layer (Tables / Incremental)"]
        S1["slv_customers<br/>Dedup emails + INITCAP city"]
        S2["slv_orders (Incremental)<br/>Pre-agg net vs paid + mismatch flag"]
    end

    subgraph GLD["Gold Layer (Business Marts)"]
        G1["gld_monthly_revenue<br/>Grain: (order_month, country)"]
        G2["gld_customer_ltv<br/>Grain: (customer_id)"]
    end

    subgraph QA["Automated dbt Tests"]
        T1["Schema Tests (unique/not_null/FK)<br/>Singular Revenue Reconciliation"]
    end

    RAW --> B1
    B1 --> S1
    B1 --> S2
    S1 --> G2
    S2 --> G1
    S2 --> G2
    G1 --> T1
    G2 --> T1`,
    technologies: ['DuckDB', 'dbt-core & dbt-duckdb', 'SQL (CTEs, Window Functions, Medallion)', 'PostgreSQL (PGlite browser autograde)', 'Python 3.12+ / uv', 'sqlfluff'],
    starterFiles: {
      'README.md': `# Kestrel Goods — Medallion Bronze / Silver / Gold ELT Pipeline

Local Modern ELT transformation pipeline powered by **DuckDB** and **dbt-core** with zero cloud spend, strict Medallion separation, incremental builds, and automated quality tests.

## Setup

### macOS (Apple Silicon / Intel)
\`\`\`bash
brew install uv
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"
make seed-raw
make build
\`\`\`

### Linux (8 GB Ryzen 3 Safe)
\`\`\`bash
curl -LsSf https://astral.sh/uv/install.sh | sh
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"
make seed-raw
make build
\`\`\`

## Quickstart
\`\`\`bash
make build          # runs dbt models + schema & singular tests
make build-full     # forces --full-refresh to prove incremental parity
make docs           # generates lineage graph JSON
\`\`\`

## Learner TODOs
- [ ] Document the exact responsibility boundary of Bronze vs. Silver vs. Gold
- [ ] Explain why \`slv_orders\` uses a 3-day lookback window in \`is_incremental()\`
- [ ] Paste the exact row count of \`is_payment_mismatch = true\` orders discovered in Silver
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "transformation-pipeline"
version = "0.1.0"
description = "Medallion Bronze/Silver/Gold ELT pipeline with dbt-core and DuckDB"
requires-python = ">=3.12"
dependencies = [
  "dbt-core>=1.8",
  "dbt-duckdb>=1.8",
  "duckdb>=1.1",
]

[project.optional-dependencies]
dev = [
  "pytest>=8.0",
  "sqlfluff>=3.0",
]
`,
      Makefile: `.PHONY: seed-raw build build-full test docs lint clean

seed-raw:
\t.venv/bin/python scripts/seed_duckdb.py

build:
\t.venv/bin/dbt build --profiles-dir .

build-full:
\t.venv/bin/dbt build --full-refresh --profiles-dir .

test:
\t.venv/bin/dbt test --profiles-dir .

docs:
\t.venv/bin/dbt docs generate --profiles-dir .

lint:
\t.venv/bin/sqlfluff lint models tests --dialect duckdb

clean:
\trm -rf target dbt_packages logs warehouse.duckdb warehouse.duckdb.wal
`,
      'dbt_project.yml': `name: kestrel_elt
version: "1.0.0"
profile: kestrel_duckdb

model-paths: ["models"]
test-paths: ["tests"]

models:
  kestrel_elt:
    bronze:
      +materialized: view
      +schema: bronze
    silver:
      +materialized: table
      +schema: silver
    gold:
      +materialized: table
      +schema: gold
`,
      'profiles.yml': `kestrel_duckdb:
  target: dev
  outputs:
    dev:
      type: duckdb
      path: warehouse.duckdb
      threads: 2
      settings:
        memory_limit: "2GB"
        temp_directory: "/tmp/duckdb_kestrel_tmp"
`,
      'scripts/seed_duckdb.py': `"""Seed deterministic raw e-commerce tables into local warehouse.duckdb (zero cloud/Docker)."""
from pathlib import Path
import duckdb

DB_PATH = Path("warehouse.duckdb")

con = duckdb.connect(str(DB_PATH))
con.execute("CREATE SCHEMA IF NOT EXISTS raw;")
con.execute("""
CREATE OR REPLACE TABLE raw.customers AS
SELECT * FROM (VALUES
  (1, 'Ada',  'Lovelace', ' Ada@Example.com ', 'DE', 'berlin',    DATE '2025-01-10', 'vip'),
  (2, 'Ada',  'Lovelace', 'ada@example.com',   'DE', 'Berlin',    DATE '2025-02-01', 'standard'),
  (3, 'Grace','Hopper',   NULL,                'FR', 'paris',     DATE '2025-01-15', 'standard'),
  (4, 'Alan', 'Turing',   'alan@example.com',  'GB', ' london ',  DATE '2025-03-05', 'vip')
) AS t(customer_id, first_name, last_name, email, country, city, signup_date, segment);

CREATE OR REPLACE TABLE raw.orders AS
SELECT * FROM (VALUES
  (101, 1, TIMESTAMPTZ '2026-01-10 09:00:00+00', 'delivered', 'web'),
  (102, 3, TIMESTAMPTZ '2026-01-15 14:30:00+00', 'delivered', 'mobile'),
  (103, 4, TIMESTAMPTZ '2026-02-02 11:00:00+00', 'cancelled', 'web'),
  (104, 4, TIMESTAMPTZ '2026-02-12 16:45:00+00', 'shipped',   'web')
) AS t(order_id, customer_id, order_ts, status, channel);

CREATE OR REPLACE TABLE raw.order_items AS
SELECT * FROM (VALUES
  (101, 1, 10, 2, 25.00::DECIMAL(10,2), 0.10::DECIMAL(4,2)),
  (102, 1, 11, 1, 60.00::DECIMAL(10,2), 0.00::DECIMAL(4,2)),
  (103, 1, 10, 1, 25.00::DECIMAL(10,2), 0.00::DECIMAL(4,2)),
  (104, 1, 12, 3, 20.00::DECIMAL(10,2), 0.00::DECIMAL(4,2))
) AS t(order_id, line_no, product_id, quantity, unit_price, discount);

CREATE OR REPLACE TABLE raw.payments AS
SELECT * FROM (VALUES
  (1, 101, TIMESTAMPTZ '2026-01-10 09:01:00+00', 'gift_card', 20.00::DECIMAL(10,2)),
  (2, 101, TIMESTAMPTZ '2026-01-10 09:01:10+00', 'card',      25.00::DECIMAL(10,2)),
  (3, 102, TIMESTAMPTZ '2026-01-15 14:31:00+00', 'card',      59.99::DECIMAL(10,2)),
  (4, 104, TIMESTAMPTZ '2026-02-12 16:46:00+00', 'card',      60.00::DECIMAL(10,2))
) AS t(payment_id, order_id, paid_ts, method, amount);
""")
print(f"Seeded raw tables in {DB_PATH}")
`,
      'models/bronze/sources.yml': `version: 2

sources:
  - name: raw_ecommerce
    schema: raw
    tables:
      - name: customers
      - name: orders
      - name: order_items
      - name: payments
`,
      'models/bronze/brz_orders.sql': `SELECT
  order_id,
  customer_id,
  order_ts,
  status,
  channel
FROM {{ source('raw_ecommerce', 'orders') }}
`,
      'models/silver/slv_orders.sql': `{{ config(materialized='incremental', unique_key='order_id') }}

-- TODO:
-- 1. Pre-aggregate brz_order_items (net_amount) and brz_payments (paid_amount) in separate CTEs
-- 2. Join onto brz_orders (1 row per order_id, zero fan-out)
-- 3. Add is_payment_mismatch boolean (status = 'delivered' AND ABS(net_amount - paid_amount) > 0.005)
-- 4. When is_incremental(), filter to order_ts >= (SELECT MAX(order_ts) - INTERVAL 3 DAY FROM {{ this }})
SELECT * FROM {{ ref('brz_orders') }}
`,
      'models/silver/schema.yml': `version: 2

models:
  - name: slv_orders
    description: "Cleaned order-level fact grain with payment reconciliation flag"
    columns:
      - name: order_id
        tests: [unique, not_null]
      - name: status
        tests:
          - not_null
          - accepted_values:
              values: ['placed', 'shipped', 'delivered', 'cancelled', 'returned']
  # TODO: add slv_customers model + tests
`,
      'models/gold/gld_monthly_revenue.sql': `-- TODO: aggregate slv_orders joined to brz_customers at grain (order_month, country)
-- Filter status IN ('placed', 'shipped', 'delivered')
-- Output: order_month, country, order_count, net_revenue, avg_order_value
SELECT 1 AS todo
`,
      'models/gold/schema.yml': `version: 2

models:
  - name: gld_monthly_revenue
    description: "Executive monthly revenue mart at grain (order_month, country)"
    # TODO: add column descriptions and not_null / non-negative tests
`,
      'tests/assert_revenue_reconciles.sql': `-- Singular dbt test: MUST return 0 rows to pass!
-- Fail if total Gold net_revenue disagrees with Silver valid order revenue by > 0.01
WITH gld AS (
  SELECT COALESCE(SUM(net_revenue), 0) AS total_rev FROM {{ ref('gld_monthly_revenue') }}
),
slv AS (
  SELECT COALESCE(SUM(net_amount), 0) AS total_rev
  FROM {{ ref('slv_orders') }}
  WHERE status IN ('placed', 'shipped', 'delivered')
)
SELECT gld.total_rev AS gold_rev, slv.total_rev AS silver_rev
FROM gld, slv
WHERE ABS(gld.total_rev - slv.total_rev) > 0.01
`,
    },
    tasks: [
      {
        title: 'Initialize the uv + dbt-duckdb workspace & seed raw tables',
        md: `Create the virtual environment, install \`dbt-core\`, \`dbt-duckdb\`, and \`duckdb\`, and run \`make seed-raw\`. Notice \`profiles.yml\` explicitly pins \`memory_limit: "2GB"\`, \`threads: 2\`, and \`temp_directory\` so out-of-core spills stay safe on an 8 GB Linux laptop.`,
      },
      {
        title: 'Complete the Bronze layer as immutable 1-to-1 views',
        md: `Add \`brz_customers.sql\`, \`brz_order_items.sql\`, and \`brz_payments.sql\` referencing \`{{ source('raw_ecommerce', ...) }}\`. Keep Bronze strictly 1-to-1 with raw tables: no business filters, no silent drops, only safe column aliasing or source metadata.`,
      },
      {
        title: 'Build slv_customers with email deduplication & city normalization',
        md: `Create \`models/silver/slv_customers.sql\`:
- Compute \`email_clean = LOWER(TRIM(email))\` and \`city_clean = INITCAP(TRIM(city))\` (in DuckDB/Postgres).
- Deduplicate rows that share a non-null \`email_clean\` using \`ROW_NUMBER() OVER (PARTITION BY LOWER(TRIM(email)) ORDER BY signup_date ASC, customer_id ASC) = 1\`.
- **Critical edge case:** Do NOT collapse multiple customers whose \`email IS NULL\` into a single partition! Keep every NULL-email customer intact.`,
      },
      {
        title: 'Build slv_orders preventing payment fan-out & flagging mismatches',
        md: `Complete \`models/silver/slv_orders.sql\`:
- Aggregate \`brz_order_items\` per \`order_id\` for \`net_amount = ROUND(SUM(quantity * unit_price * (1 - discount)), 2)\`.
- Aggregate \`brz_payments\` per \`order_id\` for \`paid_amount = COALESCE(SUM(amount), 0)\`.
- Left-join both onto \`brz_orders\` and compute \`is_payment_mismatch = (status = 'delivered' AND ABS(net_amount - paid_amount) > 0.005)\`.`,
      },
      {
        title: 'Make slv_orders incremental with a 3-day lookback window',
        md: `Wrap the source order filter in \`{% if is_incremental() %}\` filtering \`order_ts >= (SELECT MAX(order_ts) - INTERVAL '3 days' FROM {{ this }})\`. Because payments or status changes can arrive days after \`order_ts\`, the 3-day lookback catches late mutations while \`unique_key='order_id'\` prevents duplicates.`,
      },
      {
        title: 'Build Gold marts: gld_monthly_revenue and gld_customer_ltv',
        md: `Implement:
- \`gld_monthly_revenue\` at grain \`(order_month, country)\` for \`status IN ('placed', 'shipped', 'delivered')\` computing \`order_count\`, \`net_revenue\`, and \`avg_order_value = ROUND(net_revenue / order_count, 2)\`.
- \`gld_customer_ltv\` at grain \`(customer_id)\` joining \`slv_customers\` with lifetime order count, first/last order date, and lifetime net revenue.`,
      },
      {
        title: 'Add comprehensive schema tests and singular reconciliation tests',
        md: `Expand \`models/silver/schema.yml\` and \`models/gold/schema.yml\` with \`unique\`, \`not_null\`, \`accepted_values\`, and \`relationships\` tests. Verify \`tests/assert_revenue_reconciles.sql\` passes with 0 failing rows.`,
      },
      {
        title: 'Prove incremental vs. full-refresh parity and generate lineage docs',
        md: `Run \`make build-full\` followed by \`make build\` and verify both produce identical row counts and revenue sums. Run \`make docs\` to compile the lineage DAG and \`make lint\` to check SQL style with \`sqlfluff\`.`,
      },
      {
        title: 'Complete the in-browser PostgreSQL Medallion autograde',
        md: `Validate the exact Bronze → Silver → Gold SQL logic against the full ~1,200-order \`ecommerce\` dataset directly in the browser PGlite workbench below.`,
      },
    ],
    testing: [
      '`dbt build --full-refresh` and incremental `dbt build` both exit `0` with 100% passing models and tests',
      '`slv_customers` contains zero duplicate non-null `email_clean` values while preserving every `email IS NULL` customer',
      '`slv_orders` row count equals raw `orders` 100% (proving zero split-payment fan-out) and flags delivered payment mismatches',
      'Singular test `assert_revenue_reconciles.sql` returns 0 rows (Gold sum equals Silver valid sum)',
      '`sqlfluff lint` reports zero style/syntax errors on SQL models',
      'In-browser PGlite Medallion autograde passes 100% of checks on the full `ecommerce` dataset',
    ],
    expectedOutputs: [
      'Complete `dbt-duckdb` Medallion project (`models/bronze/`, `models/silver/`, `models/gold/`, `tests/`)',
      'Populated `warehouse.duckdb` with schemas `raw`, `bronze`, `silver`, and `gold`',
      'Compiled dbt lineage metadata (`target/manifest.json`, `target/catalog.json`)',
      '100% passing `dbt build` output across generic and singular tests',
      'Updated `README.md` explaining layer contracts, lookback windows, and reconciliation metrics',
    ],
    rubric: [
      { criterion: 'Medallion layer separation keeps Bronze immutable, Silver standardized/deduplicated, and Gold aggregated at declared grain', points: 25 },
      { criterion: 'slv_customers deduplicates emails accurately without collapsing NULL-email rows and normalizes cities', points: 15 },
      { criterion: 'slv_orders avoids payment fan-out, flags delivered payment mismatches, and supports incremental lookback safely', points: 20 },
      { criterion: 'Gold marts compute exact monthly revenue, AOV, and customer LTV matching Silver totals', points: 15 },
      { criterion: 'Generic schema tests and singular revenue reconciliation test pass 100% under dbt build', points: 15 },
      { criterion: 'DuckDB hardware limits, sqlfluff hygiene, and README documentation are complete', points: 10 },
    ],
    stretch: [
      'Add a `dbt snapshot` implementing SCD Type 2 tracking over `raw.customers` and wire it into `gld_customer_ltv`',
      'Write a reusable Jinja macro `macros/cents_to_dollars.sql` or `macros/net_line_amount.sql` to eliminate duplicated discount math',
      'Swap `profiles.yml` to a second target `pg_dev` using `dbt-postgres` so the exact same models build on both DuckDB and PostgreSQL',
      'Configure a GitHub Actions workflow running `seed_duckdb.py` + `dbt build` on every pull request',
    ],
    hardware: 'DuckDB + `dbt-duckdb` runs natively with zero Docker overhead in **150–400 MB RAM** on both the MacBook Air M5 (16 GB) and 8 GB Ryzen 3 3250U Linux laptop (`memory_limit: "2GB"`, `threads: 2` explicitly configured in `profiles.yml`).',
    autograde: {
      kind: 'sql',
      id: 'prj-transformation-pipeline-check',
      title: 'Medallion Bronze / Silver / Gold SQL Pipeline on E-Commerce',
      difficulty: 'intermediate',
      tags: ['medallion', 'elt', 'deduplication', 'reconciliation', 'ecommerce'],
      xp: 200,
      datasets: ['ecommerce'],
      prompt: `Implement a 3-layer **Bronze → Silver → Gold** transformation pipeline in PostgreSQL directly over the seeded \`ecommerce\` dataset:

1. **Bronze — \`brz_orders\`** (view or table): immutable 1-to-1 copy of \`orders\` (\`order_id, customer_id, order_ts, status, channel\`).
2. **Silver — \`slv_customers\`** (table or view): columns \`(customer_id, email_clean, city_clean, country, segment)\` where:
   - \`email_clean = LOWER(TRIM(email))\` and \`city_clean = INITCAP(TRIM(city))\`
   - Rows with duplicate non-null \`email_clean\` are deduplicated keeping the **earliest \`signup_date\`** (tie-break: lowest \`customer_id\`).
   - All customers with \`email IS NULL\` **must be preserved** (never collapsed into a single group!).
3. **Silver — \`slv_orders\`** (table or view): exactly 1 row per \`order_id\` with columns:
   - \`order_id\`, \`customer_id\`, \`order_date\` (\`(order_ts AT TIME ZONE 'UTC')::date\`), \`status\`, \`net_amount\` (\`ROUND(SUM(quantity * unit_price * (1 - discount)), 2)\` from \`order_items\`), \`paid_amount\` (\`COALESCE(SUM(amount), 0)::numeric(10,2)\` from \`payments\`), and \`is_payment_mismatch\` (boolean: \`status = 'delivered' AND ABS(net_amount - paid_amount) > 0.005\`).
4. **Gold — \`gld_monthly_revenue\`** (table or view): grain \`(order_month, country)\` over \`slv_orders\` joined to \`customers\` (on \`customer_id\`) filtered to \`status IN ('placed', 'shipped', 'delivered')\`, returning:
   - \`order_month\` (\`date_trunc('month', order_date)::date\`), \`country\`, \`order_count\` (\`COUNT(*)\`), \`net_revenue\` (\`SUM(net_amount)\`), \`avg_order_value\` (\`ROUND(SUM(net_amount) / COUNT(*), 2)\`).
5. Finish with \`SELECT order_month, country, order_count, net_revenue, avg_order_value FROM gld_monthly_revenue ORDER BY order_month, country;\`.`,
      starter: `-- 1. Bronze: immutable 1-to-1 view of orders
CREATE VIEW brz_orders AS
SELECT order_id, customer_id, order_ts, status, channel
FROM orders;

-- 2. Silver: slv_customers (deduplicate non-null emails, keep NULL emails, INITCAP city)
-- TODO

-- 3. Silver: slv_orders (1 row per order_id, pre-agg items & payments, is_payment_mismatch)
-- TODO

-- 4. Gold: gld_monthly_revenue at grain (order_month, country)
-- TODO

SELECT DATE '2024-01-01' AS order_month, 'TODO'::text AS country, 0::bigint AS order_count, 0.00::numeric AS net_revenue, 0.00::numeric AS avg_order_value;
`,
      hints: [
        'For `slv_customers`, deduplicate ONLY non-null emails by partitioning on `CASE WHEN email IS NULL THEN \'__null_\' || customer_id::text ELSE LOWER(TRIM(email)) END` with `ORDER BY signup_date ASC, customer_id ASC` and filtering `rn = 1`.',
        'For `slv_orders`, compute `item_totals` (`GROUP BY order_id`) and `pay_totals` (`GROUP BY order_id`) in two separate CTEs before joining onto `brz_orders` — that guarantees zero fan-out on split-payment orders.',
        'Use `COALESCE(p.paid_amount, 0)::numeric(10,2)` so orders with missing payment rows still evaluate `ABS(net_amount - 0) > 0.005` as `true` instead of `NULL`!',
        'Join `slv_orders` to `customers` (on `customer_id`) for `gld_monthly_revenue` so valid orders placed under duplicate customer records keep their country.',
      ],
      solution: `CREATE VIEW brz_orders AS
SELECT order_id, customer_id, order_ts, status, channel
FROM orders;

CREATE TABLE slv_customers AS
WITH ranked AS (
  SELECT
    customer_id,
    LOWER(TRIM(email)) AS email_clean,
    INITCAP(TRIM(city)) AS city_clean,
    country,
    segment,
    ROW_NUMBER() OVER (
      PARTITION BY CASE WHEN email IS NULL THEN '__null_' || customer_id::text ELSE LOWER(TRIM(email)) END
      ORDER BY signup_date ASC, customer_id ASC
    ) AS rn
  FROM customers
)
SELECT customer_id, email_clean, city_clean, country, segment
FROM ranked
WHERE rn = 1;

CREATE TABLE slv_orders AS
WITH item_totals AS (
  SELECT
    order_id,
    ROUND(SUM(quantity * unit_price * (1 - discount)), 2) AS net_amount
  FROM order_items
  GROUP BY order_id
),
pay_totals AS (
  SELECT
    order_id,
    COALESCE(SUM(amount), 0)::numeric(10,2) AS paid_amount
  FROM payments
  GROUP BY order_id
)
SELECT
  o.order_id,
  o.customer_id,
  (o.order_ts AT TIME ZONE 'UTC')::date AS order_date,
  o.status,
  COALESCE(i.net_amount, 0)::numeric(12,2) AS net_amount,
  COALESCE(p.paid_amount, 0)::numeric(12,2) AS paid_amount,
  (o.status = 'delivered' AND ABS(COALESCE(i.net_amount, 0) - COALESCE(p.paid_amount, 0)) > 0.005) AS is_payment_mismatch
FROM brz_orders o
LEFT JOIN item_totals i ON i.order_id = o.order_id
LEFT JOIN pay_totals p ON p.order_id = o.order_id;

CREATE TABLE gld_monthly_revenue AS
SELECT
  date_trunc('month', s.order_date)::date AS order_month,
  c.country,
  COUNT(*) AS order_count,
  SUM(s.net_amount) AS net_revenue,
  ROUND(SUM(s.net_amount) / COUNT(*), 2) AS avg_order_value
FROM slv_orders s
JOIN customers c ON c.customer_id = s.customer_id
WHERE s.status IN ('placed', 'shipped', 'delivered')
GROUP BY date_trunc('month', s.order_date)::date, c.country;

SELECT order_month, country, order_count, net_revenue, avg_order_value
FROM gld_monthly_revenue
ORDER BY order_month, country;
`,
      solutionExplanation: `The three Medallion layers cleanly separate concerns: \`brz_orders\` stays immutable, \`slv_customers\` deduplicates case/whitespace email duplicates without discarding NULL-email customers, \`slv_orders\` pre-aggregates items and payments independently to avoid fan-out while surfacing delivered payment anomalies, and \`gld_monthly_revenue\` delivers clean monthly KPIs at \`(order_month, country)\` grain.`,
      checks: [
        {
          type: 'assert',
          name: 'brz_orders preserves 100% of raw orders rows',
          weight: 1,
          query: `SELECT (SELECT count(*) FROM brz_orders) = (SELECT count(*) FROM orders)`,
        },
        {
          type: 'assert',
          name: 'slv_customers deduplicates non-null emails, normalizes cities, and preserves NULL-email customers',
          weight: 3,
          query: `SELECT NOT EXISTS (
            SELECT email_clean FROM slv_customers WHERE email_clean IS NOT NULL GROUP BY email_clean HAVING count(*) > 1
          )
          AND (SELECT count(*) FROM slv_customers WHERE email_clean IS NULL) = (SELECT count(*) FROM customers WHERE email IS NULL)
          AND (SELECT count(DISTINCT email_clean) FROM slv_customers WHERE email_clean IS NOT NULL) = (SELECT count(DISTINCT LOWER(TRIM(email))) FROM customers WHERE email IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM slv_customers WHERE city_clean <> INITCAP(TRIM(city_clean)))`,
        },
        {
          type: 'assert',
          name: 'slv_orders maintains 1-row-per-order grain and accurately flags delivered payment mismatches',
          weight: 3,
          query: `WITH expected_mismatches AS (
            SELECT o.order_id
            FROM orders o
            LEFT JOIN (SELECT order_id, ROUND(SUM(quantity * unit_price * (1 - discount)), 2) AS net_amt FROM order_items GROUP BY order_id) i ON i.order_id = o.order_id
            LEFT JOIN (SELECT order_id, COALESCE(SUM(amount), 0)::numeric(10,2) AS paid_amt FROM payments GROUP BY order_id) p ON p.order_id = o.order_id
            WHERE o.status = 'delivered' AND ABS(COALESCE(i.net_amt, 0) - COALESCE(p.paid_amt, 0)) > 0.005
          )
          SELECT (SELECT count(*) FROM slv_orders) = (SELECT count(*) FROM orders)
             AND (SELECT count(*) FROM slv_orders WHERE is_payment_mismatch IS NULL) = 0
             AND (SELECT count(*) FROM slv_orders WHERE is_payment_mismatch = true) = (SELECT count(*) FROM expected_mismatches)
             AND (SELECT count(*) FROM expected_mismatches) > 0`,
        },
        {
          type: 'resultMatches',
          name: 'gld_monthly_revenue matches expected monthly country KPIs',
          ordered: true,
          weight: 3,
          expected: `WITH item_totals AS (
            SELECT order_id, ROUND(SUM(quantity * unit_price * (1 - discount)), 2) AS net_amount
            FROM order_items GROUP BY order_id
          )
          SELECT
            date_trunc('month', (o.order_ts AT TIME ZONE 'UTC')::date)::date AS order_month,
            c.country,
            COUNT(*) AS order_count,
            SUM(COALESCE(i.net_amount, 0)::numeric(12,2)) AS net_revenue,
            ROUND(SUM(COALESCE(i.net_amount, 0)::numeric(12,2)) / COUNT(*), 2) AS avg_order_value
          FROM orders o
          JOIN customers c ON c.customer_id = o.customer_id
          LEFT JOIN item_totals i ON i.order_id = o.order_id
          WHERE o.status IN ('placed', 'shipped', 'delivered')
          GROUP BY date_trunc('month', (o.order_ts AT TIME ZONE 'UTC')::date)::date, c.country
          ORDER BY order_month, country`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 4. airflow-etl (Phase 7)                                               */
  /* ====================================================================== */
  {
    id: 'airflow-etl',
    title: 'Airflow 3 Asset-Orchestrated ETL with Retries, Backfills & Tests',
    level: 'intermediate',
    phase: 7,
    tier: 'container',
    problem: `**Kestrel Goods** currently runs nightly ingestion and transformation scripts from bare cron entries. When upstream ingestion runs late by 20 minutes, the transformation cron fires anyway on stale data; when a historical day needs re-processing, engineers manually edit hardcoded date strings and accidentally duplicate rows; and broken DAG imports aren't caught until production.

Your job is to build a modern **Apache Airflow 3.x** orchestrated pipeline using the **TaskFlow API (\`@dag\`, \`@task\`)** and **Asset-centric scheduling (\`Asset\` / \`outlets\` / asset-triggered consumer DAG)** — never legacy cron guesswork or deprecated \`execution_date\`. You will decouple pure-Python partition-idempotent ETL logic from DAG glue, configure exponential-backoff retries, execute safe multi-day backfills via Airflow 3 CLI, and gate DAG quality with an automated \`pytest\` integrity suite.`,
    objectives: [
      'Run Apache Airflow 3.x safely within a 2.5 GB RAM budget using `LocalExecutor` / `standalone` (zero bloated Celery/Redis stacks)',
      'Author TaskFlow API (`@dag`, `@task`) pipelines that pass lightweight URIs/partition keys through XCom rather than raw DataFrames',
      'Decouple producer and consumer pipelines using Airflow 3 `Asset` URIs so downstream transforms trigger automatically upon upstream data arrival',
      'Engineer partition-idempotent ETL tasks parameterized by `logical_date` / `data_interval_start` so multi-day backfills never duplicate rows',
      'Test both pure-Python ETL partition logic and Airflow `DagBag` structural integrity (zero import errors, retry policies, no dynamic `datetime.now()` start dates) in `pytest`',
    ],
    requirements: [
      'Provide a memory-capped `docker-compose.yml` running Airflow 3 (`LocalExecutor`/`standalone`, `mem_limit: 2g`, `AIRFLOW__CORE__PARALLELISM=4`) + PostgreSQL 17 (`mem_limit: 512m`) with healthchecks',
      'Separate pure-Python ETL business logic (`src/etl_core/tasks.py`) from Airflow DAG definitions (`dags/`) so core transforms test in < 1 second without Airflow running',
      'Producer DAG (`dags/kestrel_ingest_dag.py`): scheduled daily (`@daily`, `catchup=False`), extracts/validates the `logical_date` partition, writes to Bronze/staging idempotently, and declares `outlets=[BRONZE_ORDERS_ASSET]`',
      'Consumer DAG (`dags/kestrel_transform_dag.py`): scheduled strictly on `schedule=[BRONZE_ORDERS_ASSET]` (data-aware Asset scheduling, zero arbitrary cron offsets!), builds the Silver/Gold partition idempotently',
      'Configure explicit resilience settings on every task: `retries=3`, `retry_delay=timedelta(seconds=30)`, `retry_exponential_backoff=True`, `execution_timeout=timedelta(minutes=10)`, and a failure callback logging structured context',
      'Parameterize every load by `partition_date` (derived from Airflow 3 `logical_date` — NEVER deprecated `execution_date` or `datetime.now()`) using delete-partition-then-insert or upsert for idempotency',
      'Demonstrate a 4-day backfill using Airflow 3 CLI (`airflow backfill create --dag-id kestrel_ingest_orders --from-date ... --to-date ...`) and prove re-running the same range leaves row counts unchanged',
      'Provide a `pytest` suite covering both pure-Python task idempotency/retries AND `DagBag` validation (zero import errors, expected task dependencies, valid retry defaults)',
    ],
    architecture: `flowchart LR
    subgraph DAG1["DAG 1: kestrel_ingest_orders (@daily / Backfill)"]
        T1["@task extract_partition<br/>(logical_date, retries=3<br/>exponential backoff)"]
        T2["@task load_bronze_partition<br/>(Idempotent Partition Replace<br/>outlets=[Asset])"]
    end

    ASSET(["Airflow 3 Asset<br/>warehouse://bronze/orders"])

    subgraph DAG2["DAG 2: kestrel_transform_orders (schedule=[Asset])"]
        T3["@task build_silver_partition<br/>(Dedup + Validate)"]
        T4["@task quality_gate<br/>(Row count + zero dupes)"]
    end

    PG[("PostgreSQL 17<br/>Metadata + Warehouse")]

    T1 -->|Pass partition URI via XCom| T2
    T2 -->|Emits Asset Event| ASSET
    ASSET -.->|Data-Aware Trigger| T3
    T3 --> T4
    T2 --> PG
    T4 --> PG`,
    technologies: ['Apache Airflow 3.x (TaskFlow & Assets)', 'Python 3.12+', 'PostgreSQL 17', 'Docker Compose', 'uv', 'pytest', 'ruff'],
    starterFiles: {
      'README.md': `# Kestrel Goods — Airflow 3 Asset-Orchestrated ETL

Airflow 3.x TaskFlow + Asset-driven ETL pipeline with exponential retries, partition-idempotent backfills, and automated \`pytest\` DAG integrity & task-logic tests.

## Setup

### Option A: Memory-Capped Docker Compose (macOS Apple Silicon & Linux, <= 2.5 GB RAM)
\`\`\`bash
# Linux only: run the containers as your own user so ./dags, ./src and ./data stay writable
echo "AIRFLOW_UID=$(id -u)" > .env
docker compose up -d
# Airflow 3.4 UI at http://localhost:8080, user "admin"; the generated password is printed in the logs:
docker compose logs airflow | grep "Password for user"
\`\`\`

### Option B: Lightweight Native \`uv\` Install (Recommended for 8 GB Ryzen 3 Linux)
Running Airflow 3 natively inside a \`uv\` venv avoids Docker daemon overhead (~1.0–1.4 GB RAM instead of ~2.2 GB):
\`\`\`bash
uv venv .venv --python 3.12 && source .venv/bin/activate
# Install Airflow with the official constraints file for your exact Airflow + Python versions
AIRFLOW_VERSION=3.4.0
PYTHON_VERSION="$(python -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')"
uv pip install "apache-airflow==\${AIRFLOW_VERSION}" \\
  --constraint "https://raw.githubusercontent.com/apache/airflow/constraints-\${AIRFLOW_VERSION}/constraints-\${PYTHON_VERSION}.txt"
uv pip install -e ".[dev]"
export AIRFLOW_HOME="$(pwd)/.airflow"
export AIRFLOW__CORE__DAGS_FOLDER="$(pwd)/dags"
export AIRFLOW__CORE__LOAD_EXAMPLES=False
export AIRFLOW__CORE__PARALLELISM=4
airflow standalone
\`\`\`

## Running Tests & Backfills
\`\`\`bash
make test
# Inside the Airflow container (docker compose exec airflow ...) or the native venv.
# New Dags start paused, so unpause first:
airflow dags unpause kestrel_ingest_orders
airflow backfill create \\
  --dag-id kestrel_ingest_orders \\
  --from-date 2026-11-01 \\
  --to-date 2026-11-04
\`\`\`

## Learner TODOs
- [ ] Explain why Airflow 3 \`Asset\` scheduling beats scheduling DAG 2 at \`02:30\` after DAG 1 at \`02:00\`
- [ ] Explain why tasks must use \`logical_date\` instead of \`datetime.now()\` for backfills
- [ ] Explain why XCom should only carry partition paths/URIs rather than full datasets
`,
      'docker-compose.yml': `services:
  postgres:
    image: postgres:17-alpine
    container_name: kestrel-airflow-pg
    mem_limit: 512m
    environment:
      POSTGRES_USER: airflow
      POSTGRES_PASSWORD: airflow_dev_password
      POSTGRES_DB: airflow
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U airflow -d airflow"]
      interval: 5s
      timeout: 5s
      retries: 5
    volumes:
      - pg_airflow_data:/var/lib/postgresql/data

  airflow:
    image: apache/airflow:3.4.0-python3.12
    container_name: kestrel-airflow-standalone
    mem_limit: 2g
    user: "\${AIRFLOW_UID:-50000}:0"
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      AIRFLOW__CORE__EXECUTOR: LocalExecutor
      AIRFLOW__CORE__LOAD_EXAMPLES: "False"
      AIRFLOW__CORE__PARALLELISM: "4"
      AIRFLOW__CORE__MAX_ACTIVE_RUNS_PER_DAG: "2"
      AIRFLOW__DATABASE__SQL_ALCHEMY_CONN: postgresql+psycopg2://airflow:airflow_dev_password@postgres:5432/airflow
      PYTHONPATH: /opt/airflow/src
    ports:
      - "8080:8080"
    volumes:
      - ./dags:/opt/airflow/dags
      - ./src:/opt/airflow/src
      - ./data:/opt/airflow/data
    command: ["standalone"]
    healthcheck:
      test: ["CMD", "curl", "--fail", "http://localhost:8080/api/v2/monitor/health"]
      interval: 15s
      timeout: 5s
      retries: 10
      start_period: 60s

volumes:
  pg_airflow_data:
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "airflow-etl"
version = "0.1.0"
description = "Airflow 3 Asset-orchestrated ETL with retries, backfills, and unit tests"
requires-python = ">=3.12"
dependencies = [
  "psycopg[binary]>=3.2",
]

[project.optional-dependencies]
airflow = [
  "apache-airflow==3.4.0",   # install with the 3.4.0 constraints file (see README)
]
dev = [
  "pytest>=8.0",
  "ruff>=0.6",
]

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
`,
      Makefile: `.PHONY: up down test lint

up:
\tdocker compose up -d

down:
\tdocker compose down -v

test:
\t.venv/bin/pytest -v

lint:
\t.venv/bin/ruff check src dags tests
`,
      'data/events.ndjson': `{"event_id":"e-1","order_id":"o-101","amount":"25.00","event_ts":"2026-11-01T08:10:00Z"}
{"event_id":"e-2","order_id":"o-102","amount":"40.00","event_ts":"2026-11-02T09:00:00Z"}
{"event_id":"e-2","order_id":"o-102","amount":"45.00","event_ts":"2026-11-02T09:15:00Z"}
{"event_id":"e-3","order_id":"o-103","amount":"19.50","event_ts":"2026-11-03T14:20:00Z"}
{"event_id":"e-4","order_id":"o-104","amount":"99.00","event_ts":"2026-11-04T22:05:00Z"}
`,
      'src/etl_core/__init__.py': `"""Pure-Python ETL partition logic decoupled from Airflow runtime."""
`,
      'src/etl_core/tasks.py': `"""Idempotent partition processing and backfill date utilities."""
from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
from typing import Any


def plan_backfill_dates(start_date: str, end_date: str) -> list[str]:
    """Return inclusive YYYY-MM-DD partition dates from start_date to end_date."""
    start = date.fromisoformat(start_date)
    end = date.fromisoformat(end_date)
    if start > end:
        raise ValueError(f"start_date {start_date} is after end_date {end_date}")
    days = (end - start).days + 1
    return [(start + timedelta(days=i)).isoformat() for i in range(days)]


def extract_partition(events_path: Path, partition_date: str, out_dir: Path) -> str:
    """Filter NDJSON events matching UTC partition_date and write idempotently to out_dir/<date>.ndjson."""
    # TODO: filter events where event_ts[:10] == partition_date, deduplicate by event_id keeping latest event_ts,
    # write atomically to out_dir / f"orders_{partition_date}.ndjson", and return the output file path string.
    raise NotImplementedError("Implement extract_partition")


def load_partition_idempotent(partition_file: Path, partition_date: str, target_store: dict[str, Any]) -> dict[str, Any]:
    """Replace target_store[partition_date] cleanly so re-runs and backfills never duplicate rows."""
    # TODO: replace the target partition cleanly and return partition metrics
    raise NotImplementedError("Implement load_partition_idempotent")
`,
      'dags/kestrel_ingest_dag.py': `"""Airflow 3 Producer DAG: TaskFlow API emitting an Asset on partition completion."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path

from airflow.sdk import Asset, dag, task

BRONZE_ORDERS_ASSET = Asset("warehouse://bronze/orders")

DEFAULT_ARGS = {
    "owner": "data-eng",
    "retries": 3,
    "retry_delay": timedelta(seconds=30),
    "retry_exponential_backoff": True,
    "execution_timeout": timedelta(minutes=10),
}


@dag(
    dag_id="kestrel_ingest_orders",
    schedule="@daily",
    start_date=datetime(2026, 11, 1, tzinfo=timezone.utc),
    catchup=False,
    default_args=DEFAULT_ARGS,
    tags=["kestrel", "bronze", "etl"],
)
def kestrel_ingest_orders():
    @task
    def extract(logical_date=None) -> str:
        """Extract one daily partition using logical_date (never datetime.now())."""
        # TODO: call etl_core.tasks.extract_partition and return ONLY the partition file URI (lightweight XCom)
        partition_date = logical_date.strftime("%Y-%m-%d")
        return str(Path("/opt/airflow/data/out") / f"orders_{partition_date}.ndjson")

    @task(outlets=[BRONZE_ORDERS_ASSET])
    def load_bronze(partition_uri: str, logical_date=None) -> dict:
        """Load partition idempotently and emit BRONZE_ORDERS_ASSET update."""
        # TODO: perform DELETE WHERE partition_date = ... + INSERT inside one PostgreSQL transaction
        return {"partition_uri": partition_uri, "partition_date": logical_date.strftime("%Y-%m-%d")}

    uri = extract()
    load_bronze(uri)


kestrel_ingest_orders()
`,
      'dags/kestrel_transform_dag.py': `"""Airflow 3 Consumer DAG: triggered automatically by BRONZE_ORDERS_ASSET updates."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from airflow.sdk import Asset, dag, task

BRONZE_ORDERS_ASSET = Asset("warehouse://bronze/orders")

# TODO: implement @dag(dag_id="kestrel_transform_orders", schedule=[BRONZE_ORDERS_ASSET], ...)
# with retries configured, a Silver transformation task, and a post-load data quality gate task.
`,
      'tests/test_dag_integrity.py': `"""Pure-Python task tests + Airflow DagBag integrity checks."""
import pytest

from etl_core.tasks import plan_backfill_dates


def test_plan_backfill_dates_inclusive() -> None:
    assert plan_backfill_dates("2026-11-01", "2026-11-03") == [
        "2026-11-01",
        "2026-11-02",
        "2026-11-03",
    ]


def test_plan_backfill_dates_rejects_inverted_range() -> None:
    with pytest.raises(ValueError):
        plan_backfill_dates("2026-11-05", "2026-11-01")


def test_dagbag_has_zero_import_errors() -> None:
    airflow_models = pytest.importorskip("airflow.models")
    bag = airflow_models.DagBag(dag_folder="dags", include_examples=False)
    assert bag.import_errors == {}, f"DAG import errors: {bag.import_errors}"
    assert "kestrel_ingest_orders" in bag.dags
    # TODO: assert kestrel_transform_orders is registered, uses retries >= 2, and has no cycle
`,
    },
    tasks: [
      {
        title: 'Choose your Airflow 3 runtime (Docker vs. native uv) within 8 GB RAM',
        md: `On a 16 GB MacBook Air M5, \`make up\` starts Airflow 3 \`LocalExecutor\` (2 GB cap) + Postgres (512 MB cap) smoothly. On an 8 GB Ryzen 3 Linux laptop, either close heavy browser tabs before \`make up\` OR use Option B (native \`uv\` \`airflow standalone\`) to save ~800 MB of container overhead.`,
      },
      {
        title: 'Build pure-Python partition extraction & idempotent loading first',
        md: `Complete \`src/etl_core/tasks.py\` completely independent of Airflow. Ensure \`extract_partition\` reads only rows whose UTC date matches \`partition_date\`, deduplicates by \`event_id\` keeping the latest \`event_ts\`, and writes atomically.`,
      },
      {
        title: 'Complete the TaskFlow Producer DAG with Airflow 3 Asset outlets',
        md: `Finish \`dags/kestrel_ingest_dag.py\`:
- Read \`logical_date\` from Airflow's TaskFlow context (never \`execution_date\` or \`datetime.now()\`).
- Return only the partition file path / URI string via XCom (never return raw row lists or DataFrames through XCom, which bloats the metadata DB).
- Emit \`outlets=[BRONZE_ORDERS_ASSET]\` on the final load task.`,
      },
      {
        title: 'Author the Asset-triggered Consumer DAG (kestrel_transform_orders)',
        md: `Complete \`dags/kestrel_transform_dag.py\` with \`schedule=[BRONZE_ORDERS_ASSET]\`. Add two chained TaskFlow tasks: \`build_silver\` (cleaning/dedup) → \`verify_quality\` (asserting non-zero rows and zero duplicate \`event_id\`s, raising on violation).`,
      },
      {
        title: 'Configure exponential-backoff retries, timeouts, and failure callbacks',
        md: `Set \`retries=3\`, \`retry_delay=timedelta(seconds=30)\`, \`retry_exponential_backoff=True\`, \`execution_timeout=timedelta(minutes=10)\`, and an \`on_failure_callback\` logging \`dag_id\`, \`task_id\`, \`logical_date\`, and exception message in structured JSON.`,
      },
      {
        title: 'Enforce partition idempotency inside PostgreSQL',
        md: `Inside \`load_bronze\`, open one PostgreSQL transaction that executes \`DELETE FROM bronze_orders WHERE partition_date = %s\` followed by inserting the partition rows (or \`ON CONFLICT (event_id) DO UPDATE\`). Prove that re-running \`2026-11-02\` twice yields identical row counts.`,
      },
      {
        title: 'Execute a 4-day backfill using Airflow 3 CLI',
        md: `Run (new Dags start paused, so unpause first; in Docker prefix each command with \`docker compose exec airflow\`):
\`\`\`bash
airflow dags unpause kestrel_ingest_orders
airflow backfill create \\
  --dag-id kestrel_ingest_orders \\
  --from-date 2026-11-01 \\
  --to-date 2026-11-04
\`\`\`
Verify all 4 daily runs succeed, \`kestrel_transform_orders\` triggers automatically via the Asset event, and re-running the backfill produces zero duplicate rows.`,
      },
      {
        title: 'Write DagBag integrity tests and task-logic unit tests',
        md: `Expand \`tests/test_dag_integrity.py\` to verify:
- Zero \`DagBag.import_errors\`
- Both \`kestrel_ingest_orders\` and \`kestrel_transform_orders\` load cleanly
- Every task has \`retries >= 2\` and a static \`start_date\` (not \`datetime.now()\`)
- Pure-Python \`extract_partition\` and \`load_partition_idempotent\` pass in < 1 second even when Airflow is not installed`,
      },
      {
        title: 'Complete the in-browser Airflow core autograde & operational runbook',
        md: `Verify your backfill planner, exponential retry wrapper, and partition-idempotent ETL core in the Pyodide autograde exercise below, then complete the architectural TODOs in \`README.md\`.`,
      },
    ],
    testing: [
      '`pytest tests/test_dag_integrity.py` verifies pure-Python partition extraction, deduplication, retry backoff, and backfill date planning in < 1 s',
      '`DagBag` test asserts zero import errors, valid task dependencies, static `start_date`, and `retries >= 2` across all DAGs',
      'Asset scheduling test confirms completing `kestrel_ingest_orders` automatically queues `kestrel_transform_orders`',
      'Backfill idempotency check running `2026-11-01..2026-11-04` twice produces identical database row counts and sums',
      '`ruff check src dags tests` passes cleanly',
      'In-browser Pyodide autograde passes 100% of backfill, retry, and partition-idempotency tests',
    ],
    expectedOutputs: [
      'Two working Airflow 3 DAGs (`dags/kestrel_ingest_dag.py` and `dags/kestrel_transform_dag.py`) connected via `Asset("warehouse://bronze/orders")`',
      'Decoupled pure-Python ETL core (`src/etl_core/tasks.py`) testable without Airflow',
      'Memory-capped `docker-compose.yml` (<= 2.5 GB combined) with Postgres + Airflow 3 `LocalExecutor`',
      'Passing `pytest` suite (pure logic + `DagBag` integrity) and clean backfill execution logs',
      'Updated `README.md` with Asset vs. cron rationale, XCom hygiene rules, and backfill runbook',
    ],
    rubric: [
      { criterion: 'Airflow 3 TaskFlow DAGs use @dag/@task, logical_date (no legacy execution_date), and lightweight XCom URIs', points: 20 },
      { criterion: 'Asset-centric scheduling cleanly decouples producer ingestion from consumer transformation', points: 20 },
      { criterion: 'Retries with exponential backoff, timeouts, and failure callbacks are properly configured', points: 15 },
      { criterion: 'Partition loading is strictly idempotent under repeated runs and multi-day Airflow 3 backfills', points: 20 },
      { criterion: 'Pure-Python ETL logic is cleanly decoupled and verified alongside DagBag integrity tests in pytest', points: 15 },
      { criterion: 'Docker Compose obeys 8 GB RAM limits and README documents macOS/Linux setup and design trade-offs', points: 10 },
    ],
    stretch: [
      'Use Dynamic Task Mapping (`.expand()`) to process multiple regional source files in parallel for a single logical date',
      'Add a Deferrable Sensor (`FileSensor(deferrable=True)`) waiting for an upstream manifest file without blocking a worker slot',
      'Emit OpenLineage events from Airflow 3 to a local Marquez instance (run as a separate Compose `--profile lineage` on 16 GB machines)',
      'Add a GitHub Actions CI job running `pytest` + `ruff` + `DagBag` validation on every commit',
    ],
    hardware: 'Airflow 3 `LocalExecutor` + Postgres fits within **2.5 GB RAM** (`mem_limit: 2g` + `512m`, `PARALLELISM=4`). On the **8 GB Ryzen 3 3250U Linux laptop**, run Airflow standalone (close heavy browser tabs first) or use the native `uv` venv option (~1.2 GB RAM) — never run Celery + Redis + Flower or pair Airflow with Spark/Kafka simultaneously.',
    autograde: {
      kind: 'python',
      id: 'prj-airflow-etl-check',
      title: 'Airflow 3 Task Core: Backfill Planner, Exponential Retry & Partition Idempotency',
      difficulty: 'intermediate',
      tags: ['airflow-3', 'backfills', 'retries', 'idempotency', 'assets'],
      xp: 190,
      files: {
        'data/events.ndjson': [
          '{"event_id":"e-1","order_id":"o-101","amount":"25.00","event_ts":"2026-11-01T08:10:00Z"}',
          '{"event_id":"e-2","order_id":"o-102","amount":"40.00","event_ts":"2026-11-02T09:00:00Z"}',
          '{"event_id":"e-2","order_id":"o-102","amount":"45.00","event_ts":"2026-11-02T09:15:00Z"}',
          '{"event_id":"e-3","order_id":"o-103","amount":"19.50","event_ts":"2026-11-03T14:20:00Z"}',
          '{"event_id":"e-4","order_id":"o-104","amount":"99.00","event_ts":"2026-11-04T22:05:00Z"}',
          '{"event_id":"e-5","order_id":"o-105","amount":"12.00","event_ts":"2026-11-02T11:30:00Z"}',
        ].join('\n') + '\n',
      },
      prompt: `Implement the three decoupled pure-Python functions that power the **Airflow 3** pipeline (mirroring how production data teams unit-test task logic independently of the Airflow scheduler):

1. \`plan_backfill_dates(start_date: str, end_date: str) -> list[str]\`:
   - Parse ISO dates (\`YYYY-MM-DD\`) and return the inclusive list of daily date strings.
   - Raise \`ValueError\` if \`start_date > end_date\`.
2. \`run_with_retry(fn, max_retries: int = 3, base_delay: float = 1.0, sleep_fn=lambda _: None)\`:
   - Call \`fn()\` and return its result on success.
   - Retry **only** on \`ConnectionError\` or \`TimeoutError\` up to \`max_retries\` times, calling \`sleep_fn(base_delay * (2 ** attempt))\` before each retry (0-based \`attempt\`).
   - Fail fast (zero retries, zero sleeps) on any other exception (such as \`ValueError\`), and re-raise the original exception if retries are exhausted.
3. \`run_partition_etl(events_path: str, partition_date: str, state: dict) -> dict\`:
   - Read \`events_path\` (NDJSON) and keep only events whose UTC date (\`event_ts[:10]\`) equals \`partition_date\`.
   - Deduplicate by \`event_id\` keeping the record with the latest \`event_ts\`, sorted by \`event_id\`.
   - Store the deduplicated list idempotently under \`state.setdefault("partitions", {})[partition_date]\` (replacing only that partition without affecting other dates!).
   - Append the Airflow 3 Asset URI \`f"warehouse://silver/orders/{partition_date}"\` to \`state.setdefault("assets_updated", [])\`.
   - Return \`{"partition_date": partition_date, "row_count": len(rows), "asset": f"warehouse://silver/orders/{partition_date}"}\`.`,
      starter: `import json
from datetime import date, timedelta


def plan_backfill_dates(start_date: str, end_date: str) -> list[str]:
    # TODO: return inclusive YYYY-MM-DD strings; raise ValueError if start_date > end_date
    return []


def run_with_retry(fn, max_retries: int = 3, base_delay: float = 1.0, sleep_fn=lambda _: None):
    # TODO: retry ConnectionError/TimeoutError with exponential backoff; fail fast on other exceptions
    return fn()


def run_partition_etl(events_path: str, partition_date: str, state: dict) -> dict:
    # TODO: filter by partition_date, dedup by event_id (latest event_ts), replace state['partitions'][partition_date],
    # record asset URI in state['assets_updated'], and return summary dict
    return {"partition_date": partition_date, "row_count": 0, "asset": ""}
`,
      hints: [
        'In `plan_backfill_dates`, use `date.fromisoformat(...)` and check `if start > end: raise ValueError(...)`.',
        'In `run_with_retry`, catch `except (ConnectionError, TimeoutError):` inside `for attempt in range(max_retries + 1):`; if `attempt == max_retries: raise`, else `sleep_fn(base_delay * (2 ** attempt))`. Let all other exceptions propagate untouched.',
        'In `run_partition_etl`, build `by_id: dict[str, dict] = {}` for rows matching `rec["event_ts"][:10] == partition_date`, keeping `rec["event_ts"] >= by_id[eid]["event_ts"]`, then assign `state.setdefault("partitions", {})[partition_date] = [by_id[k] for k in sorted(by_id)]`.',
      ],
      solution: `import json
from datetime import date, timedelta


def plan_backfill_dates(start_date: str, end_date: str) -> list[str]:
    start = date.fromisoformat(start_date)
    end = date.fromisoformat(end_date)
    if start > end:
        raise ValueError(f"start_date {start_date} must be <= end_date {end_date}")
    total_days = (end - start).days + 1
    return [(start + timedelta(days=offset)).isoformat() for offset in range(total_days)]


def run_with_retry(fn, max_retries: int = 3, base_delay: float = 1.0, sleep_fn=lambda _: None):
    for attempt in range(max_retries + 1):
        try:
            return fn()
        except (ConnectionError, TimeoutError):
            if attempt == max_retries:
                raise
            sleep_fn(base_delay * (2 ** attempt))
    raise RuntimeError("Unreachable")


def run_partition_etl(events_path: str, partition_date: str, state: dict) -> dict:
    by_id: dict[str, dict] = {}
    with open(events_path, encoding="utf-8") as fh:
        for line in fh:
            raw = line.strip()
            if not raw:
                continue
            rec = json.loads(raw)
            if rec["event_ts"][:10] != partition_date:
                continue
            eid = rec["event_id"]
            if eid not in by_id or rec["event_ts"] >= by_id[eid]["event_ts"]:
                by_id[eid] = rec

    rows = [by_id[k] for k in sorted(by_id)]
    state.setdefault("partitions", {})[partition_date] = rows
    asset_uri = f"warehouse://silver/orders/{partition_date}"
    state.setdefault("assets_updated", []).append(asset_uri)
    return {
        "partition_date": partition_date,
        "row_count": len(rows),
        "asset": asset_uri,
    }
`,
      solutionExplanation: `Decoupling date-window calculation, transient retry backoff, and partition-replace loading from Airflow operators lets you unit-test idempotency and backfill semantics in milliseconds. Replacing \`state["partitions"][partition_date]\` mirrors transactional partition overwrites in SQL warehouses and Iceberg tables while emitting clean Airflow 3 Asset URIs.`,
      tests: [
        {
          name: 'plan_backfill_dates returns inclusive range and rejects inverted dates',
          weight: 2,
          code: `assert plan_backfill_dates("2026-11-01", "2026-11-04") == ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"]
assert plan_backfill_dates("2026-11-02", "2026-11-02") == ["2026-11-02"]
raised = False
try:
    plan_backfill_dates("2026-11-05", "2026-11-01")
except ValueError:
    raised = True
assert raised, "Inverted date range must raise ValueError"`,
        },
        {
          name: 'run_with_retry backs off exponentially on transient errors and recovers',
          weight: 2,
          code: `calls = [0]
sleeps = []
def flaky():
    calls[0] += 1
    if calls[0] < 3:
        raise TimeoutError("transient")
    return "ok"

assert run_with_retry(flaky, max_retries=3, base_delay=0.5, sleep_fn=sleeps.append) == "ok"
assert calls[0] == 3 and sleeps == [0.5, 1.0], f"Expected 3 calls and sleeps [0.5, 1.0], got calls={calls[0]}, sleeps={sleeps}"`,
        },
        {
          name: 'run_with_retry fails fast on ValueError and raises when retries are exhausted',
          weight: 2,
          code: `sleeps = []
calls = [0]
def bad_data():
    calls[0] += 1
    raise ValueError("schema error")

raised_val = False
try:
    run_with_retry(bad_data, max_retries=3, sleep_fn=sleeps.append)
except ValueError:
    raised_val = True
assert raised_val and calls[0] == 1 and sleeps == [], "ValueError must fail fast without retrying"

sleeps2 = []
def always_down():
    raise ConnectionError("refused")

raised_conn = False
try:
    run_with_retry(always_down, max_retries=2, base_delay=1.0, sleep_fn=sleeps2.append)
except ConnectionError:
    raised_conn = True
assert raised_conn and sleeps2 == [1.0, 2.0], f"Expected exhaustion after [1.0, 2.0], got {sleeps2}"`,
        },
        {
          name: 'run_partition_etl filters, deduplicates latest event_ts, and emits Asset URI',
          weight: 2,
          code: `state = {}
res = run_partition_etl("data/events.ndjson", "2026-11-02", state)
assert res == {"partition_date": "2026-11-02", "row_count": 2, "asset": "warehouse://silver/orders/2026-11-02"}, f"Unexpected result: {res}"
part = state["partitions"]["2026-11-02"]
assert [r["event_id"] for r in part] == ["e-2", "e-5"]
assert part[0]["amount"] == "45.00", f"Expected latest e-2 amount 45.00, got {part[0]}"
assert state["assets_updated"] == ["warehouse://silver/orders/2026-11-02"]`,
        },
        {
          name: 'Multi-day backfill and re-running an existing partition are strictly idempotent',
          weight: 2,
          code: `state = {}
for d in plan_backfill_dates("2026-11-01", "2026-11-04"):
    run_partition_etl("data/events.ndjson", d, state)
assert {d: len(rows) for d, rows in state["partitions"].items()} == {
    "2026-11-01": 1,
    "2026-11-02": 2,
    "2026-11-03": 1,
    "2026-11-04": 1,
}
# Re-run 2026-11-02: must replace cleanly without doubling rows or altering other partitions
run_partition_etl("data/events.ndjson", "2026-11-02", state)
assert len(state["partitions"]["2026-11-02"]) == 2
assert len(state["partitions"]["2026-11-01"]) == 1
assert len(state["partitions"]["2026-11-04"]) == 1`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 5. dockerized-processing (Phase 7)                                     */
  /* ====================================================================== */
  {
    id: 'dockerized-processing',
    title: 'Dockerized Data Processing Environment with Compose & Healthchecks',
    level: 'intermediate',
    phase: 7,
    tier: 'container',
    problem: `**Northstar Logistics** has a Python parcel-shipment batch processor that runs on one engineer's MacBook Air (ARM64) but fails on a teammate's Linux laptop (x86_64) due to mismatched Python/C-library versions, hardcoded local file paths, leaked credentials in code, and startup race conditions where the worker crashes because PostgreSQL has not finished accepting connections yet.

Your job is to **containerize the entire processing environment** using production DevOps hygiene: a slim **multi-stage non-root \`Dockerfile\`**, a multi-arch **\`docker-compose.yml\`** coordinating PostgreSQL 16 + the Python processing worker with explicit \`pg_isready\` healthchecks (\`depends_on: condition: service_healthy\`), Compose \`--profile\` separation, persistent named volumes, 12-factor environment configuration (\`.env.example\`), and strict \`mem_limit\` caps so cold-start reproduction works identically in one command on both Apple Silicon and an 8 GB Ryzen 3 Linux laptop.`,
    objectives: [
      'Build a slim, layer-cached, multi-stage `Dockerfile` running as a non-root user with a lean `.dockerignore`',
      'Orchestrate PostgreSQL 16 and the Python worker with Docker Compose bridge networking, named volumes, and `condition: service_healthy` startup ordering',
      'Enforce 12-factor configuration via environment variables (zero hardcoded paths or secrets) with fail-fast startup validation',
      'Implement memory-bounded chunked CSV streaming and atomic output writing (`tmp` -> `os.replace`) inside the containerized worker',
      'Isolate database, batch-processing, and test services cleanly with Compose `--profile` and explicit `mem_limit` caps <= 1.2 GB total',
    ],
    requirements: [
      'Author a `.dockerignore` excluding `.git`, `.venv`, `__pycache__`, `.env`, and `out/` to keep build contexts tiny and secret-free',
      'Author a multi-stage `Dockerfile` based on multi-arch `python:3.12-slim` (works natively on both `linux/arm64` and `linux/amd64`), installing dependencies before copying `src/` for Docker layer caching, and switching to a non-root `appuser` (`USER appuser`)',
      'Author `docker-compose.yml` (Compose v2 syntax, no deprecated `version:` key) defining `postgres` (`postgres:16-alpine`, `mem_limit: 512m`, `pg_isready` healthcheck, named volume `pg_data`) and `processor` (`mem_limit: 512m`, `depends_on: postgres: condition: service_healthy`, `profiles: ["run"]`)',
      'Provide `.env.example` documenting all configuration variables (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `INPUT_PATH`, `OUTPUT_PATH`, `CHUNK_SIZE`, `MAX_WEIGHT_KG`) with zero real secrets committed',
      'Implement `src/worker/main.py` with strict fail-fast env-var validation (`load_config`), generator-based chunked CSV reading (`iter_chunks`), invalid-row rejection (`weight_kg <= 0` or `> MAX_WEIGHT_KG`), per-depot SLA metrics (`delivered_count`, `late_count`, `total_weight_kg`), PostgreSQL upsert, and atomic JSON summary output',
      'Add a `--healthcheck` CLI flag verifying config + DB connectivity so container readiness can be probed cleanly',
      'Prove single-command cold-start reproduction: `docker compose down -v && docker compose --profile run up --build --abort-on-container-exit` exits with code `0` cleanly on the first try',
      'Verify container runtime footprint (`docker stats --no-stream`) and non-root execution (`docker compose --profile run run --rm processor id`)',
    ],
    architecture: `flowchart TB
    subgraph HOST["Host Machine (macOS ARM64 / Linux x86_64)"]
        ENV[".env (12-Factor Config)"]
        DATA["./data/shipments.csv<br/>(Read-Only Bind Mount)"]
        OUT["./out/depot_summary.json<br/>(Atomic Output)"]
    end

    subgraph NET["Docker Compose Bridge Network (logistics_net)"]
        PG[("postgres:16-alpine<br/>mem_limit: 512m<br/>Healthcheck: pg_isready<br/>Volume: pg_data")]
        WRK["processor (Multi-Stage Non-Root)<br/>mem_limit: 512m<br/>profile: run<br/>Stream Chunks -> Validate -> Upsert"]
    end

    ENV --> WRK
    DATA --> WRK
    PG -->|condition: service_healthy| WRK
    WRK -->|Parameterized Upsert| PG
    WRK -->|tmp + os.replace| OUT`,
    technologies: ['Docker & Multi-Stage Dockerfiles', 'Docker Compose v2 (Healthchecks & Profiles)', 'PostgreSQL 16', 'Python 3.12+', 'psycopg v3', 'pytest'],
    starterFiles: {
      'README.md': `# Northstar Logistics — Dockerized Data Processing Environment

Multi-stage non-root Python batch processor orchestrated with PostgreSQL 16 via Docker Compose, healthcheck-gated startup, 12-factor config, and strict memory caps.

## Setup

### macOS (Apple Silicon — OrbStack, Colima, or Docker Desktop)
\`\`\`bash
cp .env.example .env
# Allocate 4-6 GB to your Linux VM in OrbStack/Colima/Docker Desktop
make run
\`\`\`

### Linux (Native Docker Engine — Zero VM Overhead, 8 GB Ryzen 3 Friendly)
\`\`\`bash
cp .env.example .env
# Combined container mem_limit is only 1.0 GB (512m Postgres + 512m worker)
make run
\`\`\`

## Verification Commands
\`\`\`bash
make verify-nonroot   # confirms uid != 0 inside container
make stats            # inspects live container memory footprint
make test             # runs unit tests
make down             # tears down containers and volumes cleanly
\`\`\`

## Learner TODOs
- [ ] Explain why installing dependencies before \`COPY src/\` accelerates rebuilds via Docker layer caching
- [ ] Explain why \`depends_on: condition: service_healthy\` is needed instead of plain \`depends_on: [postgres]\`
- [ ] Record the final image size (\`docker images\`) and peak memory from \`docker stats --no-stream\`
`,
      '.dockerignore': `.git
.venv
__pycache__
*.pyc
.pytest_cache
.env
out/
`,
      '.env.example': `POSTGRES_HOST=postgres
POSTGRES_PORT=5432
POSTGRES_DB=logistics
POSTGRES_USER=logistics_user
POSTGRES_PASSWORD=local_dev_only_change_me
INPUT_PATH=/app/data/shipments.csv
OUTPUT_PATH=/app/out/depot_summary.json
CHUNK_SIZE=4
MAX_WEIGHT_KG=500.0
`,
      Dockerfile: `# Stage 1: build virtual environment with cached dependencies
FROM python:3.12-slim AS builder

WORKDIR /build
COPY pyproject.toml ./
# TODO: create /opt/venv and install project dependencies (without copying src/ yet for layer caching!)

# Stage 2: minimal non-root runtime image
FROM python:3.12-slim AS runtime

ENV PATH="/opt/venv/bin:$PATH" \\
    PYTHONDONTWRITEBYTECODE=1 \\
    PYTHONUNBUFFERED=1

WORKDIR /app
# TODO: copy /opt/venv from builder, create non-root user (appuser), copy src/ & sql/, chown /app, switch to USER appuser

ENTRYPOINT ["python", "-m", "worker.main"]
`,
      'docker-compose.yml': `services:
  postgres:
    image: postgres:16-alpine
    container_name: northstar-pg
    mem_limit: 512m
    environment:
      POSTGRES_DB: \${POSTGRES_DB:-logistics}
      POSTGRES_USER: \${POSTGRES_USER:-logistics_user}
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:-local_dev_only_change_me}
    volumes:
      - pg_data:/var/lib/postgresql/data
      - ./sql/init.sql:/docker-entrypoint-initdb.d/01_init.sql:ro
    networks:
      - logistics_net
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \${POSTGRES_USER:-logistics_user} -d \${POSTGRES_DB:-logistics}"]
      interval: 5s
      timeout: 5s
      retries: 5

  processor:
    build:
      context: .
      dockerfile: Dockerfile
    container_name: northstar-processor
    mem_limit: 512m
    profiles: ["run"]
    env_file:
      - .env
    depends_on:
      postgres:
        condition: service_healthy
    volumes:
      - ./data:/app/data:ro
      - ./out:/app/out
    networks:
      - logistics_net

networks:
  logistics_net:
    driver: bridge

volumes:
  pg_data:
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "dockerized-processing"
version = "0.1.0"
description = "Containerized chunked shipment processing worker"
requires-python = ">=3.12"
dependencies = [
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
      Makefile: `.PHONY: up run down stats verify-nonroot test lint

up:
\tdocker compose up -d postgres

run:
\tdocker compose --profile run up --build --abort-on-container-exit --exit-code-from processor

down:
\tdocker compose --profile run down -v

stats:
\tdocker stats --no-stream

verify-nonroot:
\tdocker compose --profile run run --rm --entrypoint id processor

test:
\t.venv/bin/pytest -v

lint:
\t.venv/bin/ruff check src tests
`,
      'sql/init.sql': `CREATE TABLE IF NOT EXISTS depot_daily_summary (
  depot           text PRIMARY KEY,
  total_shipments integer NOT NULL CHECK (total_shipments >= 0),
  delivered_count integer NOT NULL CHECK (delivered_count >= 0),
  late_count      integer NOT NULL CHECK (late_count >= 0),
  total_weight_kg numeric(12,2) NOT NULL CHECK (total_weight_kg >= 0),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
`,
      'data/shipments.csv': `shipment_id,depot,weight_kg,promised_ts,delivered_ts,status
SHP-01,BER,12.5,2026-11-01T12:00:00Z,2026-11-01T11:30:00Z,delivered
SHP-02,BER,24.0,2026-11-01T14:00:00Z,2026-11-01T15:15:00Z,delivered
SHP-03,BER,-5.0,2026-11-01T16:00:00Z,2026-11-01T15:00:00Z,delivered
SHP-04,AMS,8.25,2026-11-01T10:00:00Z,2026-11-01T09:45:00Z,delivered
SHP-05,AMS,15.0,2026-11-01T18:00:00Z,,in_transit
SHP-06,AMS,650.0,2026-11-01T19:00:00Z,,in_transit
SHP-07,MAD,30.0,2026-11-01T12:00:00Z,2026-11-01T13:00:00Z,delivered
SHP-08,MAD,10.5,2026-11-01T17:00:00Z,2026-11-01T16:50:00Z,delivered
`,
      'src/worker/__init__.py': `"""Containerized shipment processor package."""
`,
      'src/worker/main.py': `"""12-factor chunked CSV shipment processor with atomic output & healthcheck flag."""
from __future__ import annotations

import argparse
import os
from typing import Iterator


def load_config(env: dict[str, str]) -> dict:
    """Validate required env vars (INPUT_PATH, OUTPUT_PATH) and parse numeric defaults."""
    # TODO: require INPUT_PATH and OUTPUT_PATH; parse CHUNK_SIZE (default 4, int >= 1)
    # and MAX_WEIGHT_KG (default 500.0, float > 0); raise ValueError on invalid config
    raise NotImplementedError("Implement load_config")


def iter_chunks(path: str, chunk_size: int) -> Iterator[list[dict[str, str]]]:
    """Yield lists of up to chunk_size CSV row dicts lazily."""
    # TODO: stream CSV with csv.DictReader and yield batches of length <= chunk_size
    raise NotImplementedError("Implement iter_chunks")


def process_shipments(env: dict[str, str]) -> dict:
    """Stream shipments in chunks, compute per-depot SLA metrics, and write JSON atomically."""
    # TODO: aggregate valid rows (0 < weight_kg <= MAX_WEIGHT_KG), count skipped rows,
    # write JSON via sibling .tmp file + os.replace, and return report dict
    raise NotImplementedError("Implement process_shipments")


def main() -> int:
    parser = argparse.ArgumentParser(description="Northstar Logistics containerized shipment worker")
    parser.add_argument("--healthcheck", action="store_true", help="Verify config and DB reachability")
    args = parser.parse_args()
    cfg = load_config(dict(os.environ))
    if args.healthcheck:
        print({"status": "healthy", "chunk_size": cfg["chunk_size"]})
        return 0
    report = process_shipments(dict(os.environ))
    print(report)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`,
      'tests/test_worker.py': `"""Starter unit tests for containerized shipment processor."""
import inspect
from pathlib import Path

from worker.main import iter_chunks, load_config, process_shipments


def test_load_config_validates_defaults() -> None:
    cfg = load_config({"INPUT_PATH": "data/shipments.csv", "OUTPUT_PATH": "out/summary.json"})
    assert cfg["chunk_size"] == 4
    assert cfg["max_weight_kg"] == 500.0


def test_iter_chunks_is_a_generator() -> None:
    gen = iter_chunks("data/shipments.csv", chunk_size=3)
    assert inspect.isgenerator(gen)
    batches = list(gen)
    assert [len(b) for b in batches] == [3, 3, 2]
    # TODO: test invalid config rejection, late delivery counting, invalid weights skipped, and atomic output
`,
    },
    tasks: [
      {
        title: 'Set up .env from .env.example & audit .dockerignore hygiene',
        md: `Copy \`.env.example\` to \`.env\` (and verify \`.env\` is excluded from Git and \`.dockerignore\`). Confirm zero secrets or host-specific paths exist in \`Dockerfile\`, \`docker-compose.yml\`, or Python source.`,
      },
      {
        title: 'Complete the multi-stage, layer-cached, non-root Dockerfile',
        md: `In Stage 1 (\`builder\`), create \`/opt/venv\`, upgrade pip, and install dependencies from \`pyproject.toml\` before copying application code.

In Stage 2 (\`runtime\`), copy \`/opt/venv\` from \`builder\`, create a dedicated non-root user (\`useradd --create-home --shell /usr/sbin/nologin appuser\`), copy \`src/\`, set directory ownership, and add \`USER appuser\`. Verify \`make verify-nonroot\` prints \`uid=1000(appuser)\` rather than \`uid=0(root)\`.`,
      },
      {
        title: 'Implement 12-factor config parsing with fail-fast validation',
        md: `Complete \`load_config(env)\`:
- Require non-empty \`INPUT_PATH\` and \`OUTPUT_PATH\` (raise \`ValueError\` naming the missing variable).
- Parse \`CHUNK_SIZE\` (default \`4\`, must be integer \`>= 1\`) and \`MAX_WEIGHT_KG\` (default \`500.0\`, must be float \`> 0\`).`,
      },
      {
        title: 'Implement generator-based chunked CSV streaming',
        md: `Write \`iter_chunks(path, chunk_size)\` as a true Python generator (\`yield batch\`) using \`csv.DictReader\`. Never call \`list(reader)\` — streaming fixed-size chunks bounds memory tightly even inside a 512 MB container.`,
      },
      {
        title: 'Aggregate per-depot SLA metrics & write JSON atomically',
        md: `In \`process_shipments(env)\`:
- Skip and count rows with invalid/non-positive weight or \`weight_kg > max_weight_kg\`.
- For each valid row, increment depot \`total_shipments\`, add \`weight_kg\` (rounded to 2 decimals), increment \`delivered_count\` when \`status == "delivered"\` and \`delivered_ts\` is non-empty, and increment \`late_count\` when \`delivered_ts > promised_ts\`.
- Write the JSON report to \`OUTPUT_PATH.tmp\` and atomically promote with \`os.replace\` so no partial file or leftover \`.tmp\` ever remains.`,
      },
      {
        title: 'Wire PostgreSQL upsert and --healthcheck DB probe',
        md: `Extend \`src/worker/main.py\` so when \`POSTGRES_HOST\` is configured, the worker upserts each depot summary row into \`depot_daily_summary\` inside a transaction using \`INSERT ... ON CONFLICT (depot) DO UPDATE\`. Make \`--healthcheck\` also run \`SELECT 1\` against PostgreSQL and exit \`0\` only when healthy.`,
      },
      {
        title: 'Verify Compose healthcheck ordering & single-command cold start',
        md: `Run a full cold start from scratch:
\`\`\`bash
make down
make run
\`\`\`
Watch the logs: \`northstar-pg\` boots, runs \`sql/init.sql\`, passes \`pg_isready\`, and ONLY THEN does \`northstar-processor\` start, process \`data/shipments.csv\`, write \`out/depot_summary.json\`, upsert Postgres, and exit \`0\`.`,
      },
      {
        title: 'Inspect container memory, image size, and cross-arch portability',
        md: `Check \`docker images\` (target < 220 MB for the slim runtime stage) and \`make stats\` while the stack runs. Confirm both \`postgres:16-alpine\` and \`python:3.12-slim\` pull native multi-arch manifests (\`arm64\` on Apple Silicon, \`amd64\` on Linux Ryzen 3) without slow QEMU emulation.`,
      },
      {
        title: 'Complete the in-browser worker autograde, pytest suite & README',
        md: `Run the Pyodide autograde below to verify \`load_config\`, \`iter_chunks\`, SLA aggregation, and atomic file replacement, finish \`tests/test_worker.py\`, and complete the learner TODOs in \`README.md\`.`,
      },
    ],
    testing: [
      'Unit tests confirming `load_config` applies defaults and raises `ValueError` on missing/invalid env vars',
      'Generator test confirming `iter_chunks` returns a lazy generator yielding exact chunk sizes',
      'SLA aggregation test verifying negative/overweight rows are skipped and counted while `delivered_count`, `late_count`, and `total_weight_kg` match exact expectations',
      'Atomic write test verifying `OUTPUT_PATH` contains valid JSON and zero leftover `.tmp` files remain',
      'Cold-start Docker Compose test (`make down && make run`) exiting `0` with populated `depot_daily_summary` table in Postgres',
      'Security check confirming `make verify-nonroot` executes as non-root `appuser` and `.env` is absent from image layers',
    ],
    expectedOutputs: [
      'Multi-stage non-root `Dockerfile` and minimal `.dockerignore`',
      'Multi-arch `docker-compose.yml` with `mem_limit` caps, `pg_isready` healthcheck, `condition: service_healthy`, named volume, and `--profile run`',
      '12-factor `.env.example` and passing `--healthcheck` CLI probe',
      'Populated `out/depot_summary.json` and PostgreSQL `depot_daily_summary` table after single-command `make run`',
      'Updated `README.md` recording image size, container RAM stats, and layer-caching rationale',
    ],
    rubric: [
      { criterion: 'Multi-stage Dockerfile caches dependencies cleanly, uses .dockerignore, and runs as a non-root user', points: 20 },
      { criterion: 'Docker Compose enforces service_healthy startup ordering, bridge networking, named volume, profiles, and mem_limit caps', points: 20 },
      { criterion: '12-factor environment configuration validates required variables fail-fast with zero committed secrets', points: 15 },
      { criterion: 'Worker streams CSV lazily in bounded chunks, filters bad rows, computes accurate SLA metrics, and writes atomically', points: 20 },
      { criterion: 'Cold-start reproduction populates PostgreSQL idempotently and passes --healthcheck', points: 15 },
      { criterion: 'Unit tests, ruff linting, and README hardware/image metrics are complete', points: 10 },
    ],
    stretch: [
      'Add a Compose `--profile test` service that runs `pytest` against an ephemeral PostgreSQL instance automatically inside Docker',
      'Add a second worker container or lightweight `Makefile` target verifying image vulnerability scanning with `trivy image` (free local CLI)',
      'Handle graceful shutdown signals (`SIGTERM` / `SIGINT`) so stopping the container mid-batch finishes the current chunk and rolls back cleanly',
      'Add a JSON structured logger emitting timestamp, container hostname, chunk number, and elapsed milliseconds per batch',
    ],
    hardware: 'Combined Compose memory caps are strictly **1.0 GB** (`512m` Postgres + `512m` slim Python worker) using native multi-arch images (`arm64` on MacBook Air M5, `amd64` on 8 GB Ryzen 3 3250U Linux — zero Rosetta/QEMU overhead).',
    autograde: {
      kind: 'python',
      id: 'prj-dockerized-processing-check',
      title: '12-Factor Config, Chunked Stream Processor & Atomic Writer',
      difficulty: 'intermediate',
      tags: ['docker-worker', '12-factor', 'generators', 'atomic-writes', 'sla-metrics'],
      xp: 180,
      files: {
        'data/shipments.csv': [
          'shipment_id,depot,weight_kg,promised_ts,delivered_ts,status',
          'SHP-01,BER,12.5,2026-11-01T12:00:00Z,2026-11-01T11:30:00Z,delivered',
          'SHP-02,BER,24.0,2026-11-01T14:00:00Z,2026-11-01T15:15:00Z,delivered',
          'SHP-03,BER,-5.0,2026-11-01T16:00:00Z,2026-11-01T15:00:00Z,delivered',
          'SHP-04,AMS,8.25,2026-11-01T10:00:00Z,2026-11-01T09:45:00Z,delivered',
          'SHP-05,AMS,15.0,2026-11-01T18:00:00Z,,in_transit',
          'SHP-06,AMS,650.0,2026-11-01T19:00:00Z,,in_transit',
          'SHP-07,MAD,30.0,2026-11-01T12:00:00Z,2026-11-01T13:00:00Z,delivered',
          'SHP-08,MAD,10.5,2026-11-01T17:00:00Z,2026-11-01T16:50:00Z,delivered',
        ].join('\n') + '\n',
      },
      prompt: `Implement the three core functions of the containerized shipment processor using only the Python standard library:

1. \`load_config(env: dict[str, str]) -> dict\`:
   - Require non-empty \`INPUT_PATH\` and \`OUTPUT_PATH\` (raise \`ValueError\` if missing or blank).
   - Parse optional \`CHUNK_SIZE\` (default \`4\`, must be integer \`>= 1\`) and \`MAX_WEIGHT_KG\` (default \`500.0\`, must be float \`> 0\`); raise \`ValueError\` if invalid.
   - Return \`{"input_path": str, "output_path": str, "chunk_size": int, "max_weight_kg": float}\`.
2. \`iter_chunks(path: str, chunk_size: int)\`:
   - Must be a **generator function** (\`yield\`) streaming CSV rows with \`csv.DictReader\` in lists of at most \`chunk_size\` dicts.
   - Raise \`ValueError\` if \`chunk_size < 1\`.
3. \`process_shipments(env: dict[str, str]) -> dict\`:
   - Load config with \`load_config(env)\` and stream \`input_path\` via \`iter_chunks\`.
   - Skip and count invalid rows where \`weight_kg\` is non-numeric, \`<= 0\`, or \`> max_weight_kg\`.
   - Aggregate valid rows per \`depot\` into:
     \`{"total_shipments": int, "delivered_count": int, "late_count": int, "total_weight_kg": float}\` (rounded to 2 decimals; a row is \`delivered\` when \`status == "delivered"\` and \`delivered_ts\` is non-empty, and \`late\` when delivered and \`delivered_ts > promised_ts\`).
   - Build report \`{"chunks_processed": int, "skipped_rows": int, "depots": {depot: metrics}}\`.
   - Write report JSON atomically to \`output_path\` (write to a \`.tmp\` sibling file, then \`os.replace\`, leaving **zero** \`.tmp\` files behind) and return the report dict.`,
      starter: `import csv
import json
import os
from pathlib import Path


def load_config(env: dict[str, str]) -> dict:
    # TODO: validate INPUT_PATH, OUTPUT_PATH, CHUNK_SIZE, MAX_WEIGHT_KG
    raise NotImplementedError


def iter_chunks(path: str, chunk_size: int):
    # TODO: implement as a generator yielding lists of <= chunk_size CSV row dicts
    if False:
        yield []


def process_shipments(env: dict[str, str]) -> dict:
    # TODO: stream chunks, compute per-depot metrics, write output atomically, return report
    return {"chunks_processed": 0, "skipped_rows": 0, "depots": {}}
`,
      hints: [
        'In `load_config`, strip strings before checking truthiness, parse `int(env.get("CHUNK_SIZE", "4"))` and `float(env.get("MAX_WEIGHT_KG", "500.0"))`, and validate `chunk_size >= 1` and `max_weight_kg > 0`.',
        'In `iter_chunks`, accumulate rows into `batch = []`; whenever `len(batch) == chunk_size`, `yield batch` and reset `batch = []`; after the loop `if batch: yield batch`.',
        'For atomic writes: `out = Path(cfg["output_path"]); out.parent.mkdir(parents=True, exist_ok=True); tmp = out.with_name(out.name + ".tmp"); tmp.write_text(json.dumps(report, indent=2), encoding="utf-8"); os.replace(tmp, out)`.',
      ],
      solution: `import csv
import json
import os
from pathlib import Path


def load_config(env: dict[str, str]) -> dict:
    input_path = (env.get("INPUT_PATH") or "").strip()
    output_path = (env.get("OUTPUT_PATH") or "").strip()
    if not input_path:
        raise ValueError("Missing required env var: INPUT_PATH")
    if not output_path:
        raise ValueError("Missing required env var: OUTPUT_PATH")
    try:
        chunk_size = int(env.get("CHUNK_SIZE", "4"))
    except ValueError as exc:
        raise ValueError("CHUNK_SIZE must be an integer") from exc
    if chunk_size < 1:
        raise ValueError("CHUNK_SIZE must be >= 1")
    try:
        max_weight_kg = float(env.get("MAX_WEIGHT_KG", "500.0"))
    except ValueError as exc:
        raise ValueError("MAX_WEIGHT_KG must be a float") from exc
    if max_weight_kg <= 0:
        raise ValueError("MAX_WEIGHT_KG must be > 0")
    return {
        "input_path": input_path,
        "output_path": output_path,
        "chunk_size": chunk_size,
        "max_weight_kg": max_weight_kg,
    }


def iter_chunks(path: str, chunk_size: int):
    if chunk_size < 1:
        raise ValueError("chunk_size must be >= 1")
    batch: list[dict[str, str]] = []
    with open(path, encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            batch.append(row)
            if len(batch) == chunk_size:
                yield batch
                batch = []
    if batch:
        yield batch


def process_shipments(env: dict[str, str]) -> dict:
    cfg = load_config(env)
    depots: dict[str, dict] = {}
    chunks_processed = 0
    skipped_rows = 0

    for chunk in iter_chunks(cfg["input_path"], cfg["chunk_size"]):
        chunks_processed += 1
        for row in chunk:
            try:
                weight = float((row.get("weight_kg") or "").strip())
            except ValueError:
                skipped_rows += 1
                continue
            if weight <= 0 or weight > cfg["max_weight_kg"]:
                skipped_rows += 1
                continue

            depot = row["depot"].strip().upper()
            stats = depots.setdefault(
                depot,
                {"total_shipments": 0, "delivered_count": 0, "late_count": 0, "total_weight_kg": 0.0},
            )
            stats["total_shipments"] += 1
            stats["total_weight_kg"] = round(stats["total_weight_kg"] + weight, 2)

            status = (row.get("status") or "").strip().lower()
            delivered_ts = (row.get("delivered_ts") or "").strip()
            promised_ts = (row.get("promised_ts") or "").strip()
            if status == "delivered" and delivered_ts:
                stats["delivered_count"] += 1
                if promised_ts and delivered_ts > promised_ts:
                    stats["late_count"] += 1

    report = {
        "chunks_processed": chunks_processed,
        "skipped_rows": skipped_rows,
        "depots": {k: depots[k] for k in sorted(depots)},
    }

    out_path = Path(cfg["output_path"])
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_name(out_path.name + ".tmp")
    tmp_path.write_text(json.dumps(report, indent=2) + "\\n", encoding="utf-8")
    os.replace(tmp_path, out_path)
    return report
`,
      solutionExplanation: `Strict environment validation fails fast at container boot before touching files or databases. Streaming rows through \`iter_chunks\` bounds RAM usage regardless of file size, while writing to a sibling \`.tmp\` file and calling \`os.replace\` guarantees downstream readers never observe a half-written JSON artifact.`,
      tests: [
        {
          name: 'load_config applies defaults and rejects missing or invalid env vars',
          weight: 2,
          code: `cfg = load_config({"INPUT_PATH": "data/shipments.csv", "OUTPUT_PATH": "out/summary.json"})
assert cfg == {"input_path": "data/shipments.csv", "output_path": "out/summary.json", "chunk_size": 4, "max_weight_kg": 500.0}
for bad in [
    {"OUTPUT_PATH": "out/s.json"},
    {"INPUT_PATH": "data/shipments.csv"},
    {"INPUT_PATH": "a", "OUTPUT_PATH": "b", "CHUNK_SIZE": "0"},
    {"INPUT_PATH": "a", "OUTPUT_PATH": "b", "MAX_WEIGHT_KG": "-10"},
]:
    ok = False
    try:
        load_config(bad)
    except ValueError:
        ok = True
    assert ok, f"Expected ValueError for bad config: {bad}"`,
        },
        {
          name: 'iter_chunks returns a true generator yielding accurate chunk sizes',
          weight: 2,
          code: `import inspect
g = iter_chunks("data/shipments.csv", 3)
assert inspect.isgenerator(g), "iter_chunks must be a generator function using yield"
sizes = [len(c) for c in g]
assert sizes == [3, 3, 2], f"Expected chunk sizes [3, 3, 2], got {sizes}"`,
        },
        {
          name: 'process_shipments skips bad weights and computes exact per-depot SLA metrics',
          weight: 3,
          code: `report = process_shipments({
    "INPUT_PATH": "data/shipments.csv",
    "OUTPUT_PATH": "out/depot_summary.json",
    "CHUNK_SIZE": "3",
    "MAX_WEIGHT_KG": "500.0",
})
assert report["chunks_processed"] == 3, f"Expected 3 chunks, got {report['chunks_processed']}"
assert report["skipped_rows"] == 2, f"Expected 2 skipped rows (SHP-03 negative, SHP-06 > 500kg), got {report['skipped_rows']}"
assert report["depots"]["BER"] == {"total_shipments": 2, "delivered_count": 2, "late_count": 1, "total_weight_kg": 36.5}
assert report["depots"]["AMS"] == {"total_shipments": 2, "delivered_count": 1, "late_count": 0, "total_weight_kg": 23.25}
assert report["depots"]["MAD"] == {"total_shipments": 2, "delivered_count": 2, "late_count": 1, "total_weight_kg": 40.5}`,
        },
        {
          name: 'Writes valid JSON output atomically with zero leftover .tmp files',
          weight: 3,
          code: `import json
from pathlib import Path
out = Path("out/depot_summary.json")
assert out.exists(), "Expected out/depot_summary.json to be written"
parsed = json.loads(out.read_text(encoding="utf-8"))
assert parsed["skipped_rows"] == 2 and set(parsed["depots"]) == {"AMS", "BER", "MAD"}
tmp_leftovers = list(out.parent.glob("*.tmp"))
assert tmp_leftovers == [], f"Leftover temp files found after atomic replace: {tmp_leftovers}"`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 6. data-quality-pipeline (Phase 7)                                     */
  /* ====================================================================== */
  {
    id: 'data-quality-pipeline',
    title: 'Data Contracts, Quality Gates & Write-Audit-Publish Alert Pipeline',
    level: 'intermediate',
    phase: 7,
    tier: 'local',
    datasets: ['ecommerce'],
    problem: `Last quarter, **Kestrel Goods** experienced a silent analytics outage: an upstream checkout deployment renamed a price column, introduced 20% missing customer emails, and allowed negative order amounts. Because the ingestion script only caught Python exceptions — not semantic data violations — corrupted data published cleanly into Gold dashboards for 48 hours before finance noticed.

Your job is to build a **Data Quality & Contracts Pipeline** implementing the **Write-Audit-Publish (WAP)** pattern:
- Formal declarative **Data Contracts** (\`contracts/orders_contract.json\`) specifying schema, types, enumerations, numeric bounds, uniqueness, SLAs, ownership, and PII classification
- Automated **row-level and dataset-level quality gates** (plus declarative **Soda Core / SodaCL** checks over DuckDB)
- **Dead-letter quarantine** for violating rows
- **Severity-tiered alerting** (\`WARN\` logs and publishes; \`CRITICAL\` **halts publishing** via a WAP circuit breaker and emits a structured incident alert routed to the contract owner)`,
    objectives: [
      'Author formal machine-readable Data Contracts covering schema, semantic bounds, null-rate SLAs, ownership, and PII classification',
      'Implement schema-drift detection, row-level contract validation, and dataset-level SLA assertions in Python and declarative SodaCL',
      'Enforce the Write-Audit-Publish (WAP) circuit breaker so failing `CRITICAL` batches NEVER overwrite or pollute published Gold tables/files',
      'Route violating rows into a quarantine artifact with explicit rule names without hiding dataset-level threshold breaches',
      'Emit structured, severity-tiered JSON alerts (`WARN` vs. `CRITICAL`) naming contract owner, version, failing rule, and blast radius',
    ],
    requirements: [
      'Define `contracts/orders_contract.json` specifying `contract_version`, `dataset`, `owner`, `classification`, `min_rows`, column rules (`type`, `required`, `unique`, `allowed`, `min`, `max`), and `sla` thresholds (`max_null_rate` with `severity` `WARN` or `CRITICAL`)',
      'Detect schema drift first: if any required column declared in the contract is missing from the incoming dataset header, emit a `CRITICAL` `schema_drift` check failure and halt immediately',
      'Validate every row against column contracts (required non-empty, numeric parsing + `min`/`max` bounds, `allowed` enum membership, `unique` key duplicates) and write failing rows to `quarantine_path` with a `violations` column',
      'Evaluate dataset-level rules: `min_rows` (`CRITICAL`) and per-column null-rate checks (`null_count / total_rows > max_null_rate` using the contract rule\'s declared severity `WARN` or `CRITICAL`)',
      'Enforce the Write-Audit-Publish (WAP) circuit breaker: publish valid rows to `publish_path` ONLY when zero `CRITICAL` checks failed; if any `CRITICAL` check fails, do NOT create or overwrite `publish_path`',
      'Include a declarative `soda/checks.yml` file with SodaCL checks (`row_count`, `missing_count`, `duplicate_count`, `invalid_count`, `schema`) runnable against DuckDB',
      'Emit structured JSON alerts (`dataset`, `owner`, `contract_version`, `severity`, `check_name`, `message`) to an alert log/sink and print an audit report with exit code `0` (`PASS`/`WARN`) or `1` (`FAIL`)',
      'Test healthy batches (`PASS`), warning-only batches (`WARN` + published), critical quality-breach batches (`FAIL` + blocked publish), and schema-drift batches (`FAIL` + blocked publish) in `pytest`',
    ],
    architecture: `flowchart TD
    IN["Incoming Batch CSV<br/>(orders_valid / orders_broken)"] --> WRITE["1. WRITE Stage<br/>Load to Isolated Staging"]
    CTR["Data Contract JSON<br/>+ SodaCL checks.yml"] --> AUDIT

    WRITE --> AUDIT["2. AUDIT Stage<br/>Schema Drift + Row Rules<br/>+ Dataset SLAs (min_rows, null_rate)"]
    AUDIT -->|Row Violations| QUAR["Dead-Letter Quarantine<br/>out/quarantine.csv"]
    AUDIT --> GATE{"Any CRITICAL<br/>Failure?"}

    GATE -->|No: PASS or WARN| PUB["3. PUBLISH Stage<br/>Promote to out/published_orders.csv<br/>(Atomic Promote)"]
    GATE -->|Yes: FAIL| BLOCK["Circuit Breaker TRIPPED<br/>Block Publish (Gold Untouched)"]

    GATE -->|WARN| ALW["WARN Alert<br/>Structured JSON Log"]
    BLOCK --> ALC["CRITICAL Incident Alert<br/>Route to Contract Owner"]`,
    technologies: ['Python 3.12+', 'Data Contracts (JSON/YAML)', 'Write-Audit-Publish (WAP)', 'Soda Core (SodaCL)', 'DuckDB', 'uv', 'pytest'],
    starterFiles: {
      'README.md': `# Kestrel Goods — Data Quality & Write-Audit-Publish Pipeline

Contract-driven data quality gate combining declarative JSON Data Contracts, Write-Audit-Publish (WAP) circuit breaking, dead-letter quarantine, SodaCL checks over DuckDB, and severity-tiered alerting.

## Setup

### macOS (Apple Silicon / Intel) & Linux
\`\`\`bash
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"

# Audit a healthy batch (PASS -> publishes cleanly)
make audit-good

# Audit a poisoned batch (FAIL -> blocks publish & emits CRITICAL alert)
make audit-bad

# Run automated pytest suite
make test
\`\`\`

### Optional Soda Core CLI Check
\`\`\`bash
uv pip install soda-core-duckdb
soda scan -d kestrel_duckdb -c soda/configuration.yml soda/checks.yml
\`\`\`

## Learner TODOs
- [ ] Explain the 5 pillars of Data Observability (Freshness, Volume, Schema, Distribution, Lineage) and which checks cover each
- [ ] Explain why Write-Audit-Publish prevents silent dashboard corruption compared to auditing *after* publishing
- [ ] Document your alert routing policy (\`WARN\` vs. \`CRITICAL\`) and incident triage steps
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "data-quality-pipeline"
version = "0.1.0"
description = "Contract-driven data quality and Write-Audit-Publish pipeline"
requires-python = ">=3.12"
dependencies = [
  "duckdb>=1.1",
  "pyyaml>=6.0",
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
      Makefile: `.PHONY: audit-good audit-bad test lint clean

audit-good:
\t.venv/bin/python -m dq_pipeline.validator \\
\t\t--contract contracts/orders_contract.json \\
\t\t--input data/orders_valid.csv \\
\t\t--publish out/published_orders.csv \\
\t\t--quarantine out/quarantine_good.csv

audit-bad:
\t.venv/bin/python -m dq_pipeline.validator \\
\t\t--contract contracts/orders_contract.json \\
\t\t--input data/orders_broken.csv \\
\t\t--publish out/published_broken.csv \\
\t\t--quarantine out/quarantine_broken.csv

test:
\t.venv/bin/pytest -v

lint:
\t.venv/bin/ruff check src tests

clean:
\trm -rf out .pytest_cache
`,
      'contracts/orders_contract.json': `{
  "contract_version": "1.0.0",
  "dataset": "orders",
  "owner": "checkout-eng@kestrel.example",
  "classification": "confidential",
  "min_rows": 3,
  "max_invalid_row_rate": 0.10,
  "columns": {
    "order_id": {"type": "string", "required": true, "unique": true},
    "customer_email": {"type": "string", "required": false, "max_null_rate": 0.25, "null_severity": "WARN"},
    "status": {"type": "string", "required": true, "allowed": ["placed", "shipped", "delivered", "cancelled", "returned"]},
    "amount": {"type": "float", "required": true, "min": 0.01, "max": 50000.0}
  }
}
`,
      'soda/checks.yml': `# Declarative SodaCL checks for Kestrel Goods staging orders (DuckDB / Postgres)
checks for stg_orders:
  - row_count >= 3
  - missing_count(order_id) = 0
  - duplicate_count(order_id) = 0
  - invalid_count(status) = 0:
      valid values: [placed, shipped, delivered, cancelled, returned]
  - min(amount) > 0
  - max(amount) <= 50000
  - schema:
      fail:
        when required column missing: [order_id, customer_email, status, amount]
`,
      'data/orders_valid.csv': `order_id,customer_email,status,amount
o-1,ana@example.com,shipped,42.50
o-2,bo@example.com,delivered,120.00
o-3,chloe@example.com,placed,19.99
o-4,dan@example.com,delivered,85.00
`,
      'data/orders_broken.csv': `order_id,customer_email,status,amount
o-1,ana@example.com,shipped,42.50
o-1,ana@example.com,shipped,42.50
o-2,,invalid_state,120.00
o-3,,-15.00,-15.00
o-4,,placed,10.00
`,
      'src/dq_pipeline/__init__.py': `"""Data quality and WAP pipeline package."""
`,
      'src/dq_pipeline/alerts.py': `"""Severity-tiered structured alert builder and local JSONL sink."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path


def build_alert(contract: dict, check_name: str, severity: str, message: str) -> dict:
    return {
        "timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "dataset": contract["dataset"],
        "contract_version": contract["contract_version"],
        "owner": contract["owner"],
        "severity": severity,
        "check_name": check_name,
        "message": message,
    }


def write_alerts(alerts: list[dict], sink_path: Path) -> None:
    if not alerts:
        return
    sink_path.parent.mkdir(parents=True, exist_ok=True)
    with open(sink_path, "a", encoding="utf-8") as fh:
        for alert in alerts:
            fh.write(json.dumps(alert) + "\\n")
`,
      'src/dq_pipeline/validator.py': `"""Write-Audit-Publish (WAP) contract validator and CLI."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def run_wap_gate(
    contract_path: str,
    csv_path: str,
    publish_path: str,
    quarantine_path: str,
) -> dict:
    """Audit csv_path against contract_path, quarantine bad rows, and publish ONLY if zero CRITICAL failures."""
    # TODO:
    # 1. Load contract JSON and check required columns in CSV header (schema_drift -> CRITICAL)
    # 2. Validate row-level rules (required, unique, float min/max, allowed enum) and write quarantine CSV
    # 3. Evaluate dataset-level checks: min_rows (CRITICAL), max_invalid_row_rate (CRITICAL), per-column max_null_rate (WARN or CRITICAL)
    # 4. Promote valid rows to publish_path ONLY when status != 'FAIL'
    raise NotImplementedError("Implement run_wap_gate")


def main() -> int:
    parser = argparse.ArgumentParser(description="Run Write-Audit-Publish Data Quality Gate")
    parser.add_argument("--contract", required=True)
    parser.add_argument("--input", required=True)
    parser.add_argument("--publish", required=True)
    parser.add_argument("--quarantine", required=True)
    args = parser.parse_args()
    report = run_wap_gate(args.contract, args.input, args.publish, args.quarantine)
    print(json.dumps(report, indent=2))
    return 0 if report["published"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
`,
      'tests/test_dq_pipeline.py': `"""Starter pytest suite for WAP data quality gate."""
from pathlib import Path

from dq_pipeline.validator import run_wap_gate


def test_healthy_batch_passes_and_publishes(tmp_path: Path) -> None:
    pub = tmp_path / "published.csv"
    quar = tmp_path / "quarantine.csv"
    report = run_wap_gate("contracts/orders_contract.json", "data/orders_valid.csv", str(pub), str(quar))
    assert report["status"] == "PASS"
    assert report["published"] is True
    assert pub.exists()


def test_broken_batch_fails_and_blocks_publish(tmp_path: Path) -> None:
    pub = tmp_path / "published.csv"
    quar = tmp_path / "quarantine.csv"
    report = run_wap_gate("contracts/orders_contract.json", "data/orders_broken.csv", str(pub), str(quar))
    assert report["status"] == "FAIL"
    assert report["published"] is False
    assert not pub.exists()
    # TODO: add tests for schema_drift (missing column), WARN-only batch publishing, and alert owner metadata
`,
    },
    tasks: [
      {
        title: 'Set up workspace & inspect the formal Data Contract specification',
        md: `Create your \`uv\` environment and inspect \`contracts/orders_contract.json\` and \`soda/checks.yml\`. Note the three pillars of a real Data Contract: **Schema** (columns/types/bounds/uniqueness), **SLA** (\`min_rows\`, \`max_invalid_row_rate\`, \`max_null_rate\`), and **Governance** (\`owner\`, \`classification\`, \`contract_version\`).`,
      },
      {
        title: 'Implement schema-drift detection as the first hard gate',
        md: `Open the incoming CSV and compare its header (\`reader.fieldnames\`) against \`contract["columns"].keys()\`. If any declared column is missing, immediately record a \`CRITICAL\` check named \`schema_drift\`, emit an incident alert referencing \`contract["owner"]\`, and return \`status: "FAIL", published: False\` without creating \`publish_path\`.`,
      },
      {
        title: 'Implement row-level contract validation & quarantine writing',
        md: `Iterate through rows checking each column specification in \`contract["columns"]\`:
- \`required\`: reject blank/missing values
- \`unique\`: track seen values and reject duplicates
- \`allowed\`: reject values outside the enum list
- \`type == "float"\`: parse as float and enforce optional \`min\` / \`max\` bounds

Record all violations for a failing row (joined with \`"; "\`) in the \`violations\` column of \`quarantine_path\`.`,
      },
      {
        title: 'Implement dataset-level volume, invalid-rate & null-rate SLA checks',
        md: `After scanning the batch, evaluate dataset-level thresholds:
- **\`min_rows\`** (\`CRITICAL\`): fail if \`total_rows < contract["min_rows"]\`.
- **\`max_invalid_row_rate\`** (\`CRITICAL\`): fail if \`total_rows > 0 and (quarantined_rows / total_rows) > contract["max_invalid_row_rate"]\`.
- **Per-column \`max_null_rate\`**: for each column defining \`max_null_rate\`, check if \`null_count / total_rows > max_null_rate\`; when breached, record a failing check at the column's declared \`null_severity\` (\`"WARN"\` or \`"CRITICAL"\`).`,
      },
      {
        title: 'Wire the Write-Audit-Publish (WAP) circuit breaker',
        md: `Compute overall status:
- If ANY check failed with \`severity == "CRITICAL"\` -> \`status = "FAIL"\`, \`published = False\`. **Do NOT write or overwrite \`publish_path\`!**
- Else if ANY check failed with \`severity == "WARN"\` -> \`status = "WARN"\`, \`published = True\` (write valid rows atomically to \`publish_path\`).
- Else -> \`status = "PASS"\`, \`published = True\`.`,
      },
      {
        title: 'Emit severity-tiered structured JSON alerts',
        md: `For every failing check (\`WARN\` or \`CRITICAL\`), emit an alert dict containing \`dataset\`, \`contract_version\`, \`owner\`, \`severity\`, \`check_name\`, and \`message\`. Append alerts to \`out/alerts.jsonl\` via \`alerts.py\` so downstream Slack/PagerDuty webhooks (or local monitors) can route incidents cleanly.`,
      },
      {
        title: 'Run declarative Soda Core (SodaCL) checks over DuckDB',
        md: `Load \`data/orders_valid.csv\` and \`data/orders_broken.csv\` into a local DuckDB table \`stg_orders\` and validate \`soda/checks.yml\` using \`soda-core-duckdb\` (or SQL assertions mirroring SodaCL). Confirm Soda returns exit code \`0\` on valid data and non-zero on broken data.`,
      },
      {
        title: 'Build a complete pytest suite for PASS, WARN, FAIL & Schema Drift',
        md: `Test all four behavioral outcomes in \`tests/test_dq_pipeline.py\`:
1. Healthy batch -> \`PASS\`, \`published=True\`, \`publish_path\` created
2. Non-critical \`WARN\` batch (e.g., optional \`customer_email\` null rate above 25%) -> \`WARN\`, \`published=True\`, alert emitted
3. Broken batch (duplicates + negative amounts + invalid status exceeding \`max_invalid_row_rate\`) -> \`FAIL\`, \`published=False\`, \`publish_path\` NOT created, bad rows written to quarantine
4. Schema-drift batch (missing \`amount\` column) -> \`FAIL\`, \`published=False\`, \`schema_drift\` \`CRITICAL\` alert emitted`,
      },
      {
        title: 'Complete the in-browser WAP gate autograde & document observability',
        md: `Complete the Pyodide autograde exercise below to verify your contract engine across good, warning, broken, and schema-drift batches, then finish \`README.md\`.`,
      },
    ],
    testing: [
      'Healthy batch test verifying `status == "PASS"`, `published is True`, and exact row parity in `publish_path`',
      'Warning-only batch test verifying `status == "WARN"`, `published is True`, and a `WARN` alert routed to contract `owner`',
      'Critical quality-failure test verifying `status == "FAIL"`, `published is False`, `publish_path` does NOT exist (circuit breaker tripped), and bad rows appear in `quarantine_path` with explicit violation reasons',
      'Schema-drift test verifying a missing required column triggers a `CRITICAL` `schema_drift` alert and blocks publish immediately',
      'CLI exit-code test asserting exit `0` on `PASS`/`WARN` and exit `1` on `FAIL`',
      'In-browser Pyodide autograde passes 100% of WAP contract checks',
    ],
    expectedOutputs: [
      'Formal JSON Data Contract (`contracts/orders_contract.json`) and SodaCL check suite (`soda/checks.yml`)',
      'Working Write-Audit-Publish gate (`src/dq_pipeline/validator.py`) with quarantine and atomic publish promotion',
      'Structured JSONL alert log (`out/alerts.jsonl`) populated with severity-tiered incidents and owner metadata',
      'Passing `pytest -v` and `ruff` checks across all 4 batch scenarios',
      'Updated `README.md` mapping checks to the 5 Pillars of Data Observability',
    ],
    rubric: [
      { criterion: 'Declarative Data Contract cleanly models schema, bounds, uniqueness, SLAs, ownership, and PII classification', points: 15 },
      { criterion: 'Schema-drift detector catches missing contract columns immediately as CRITICAL failures', points: 15 },
      { criterion: 'Row-level validation accurately isolates violating rows into quarantine with descriptive violation labels', points: 20 },
      { criterion: 'Dataset-level volume, invalid-rate, and null-rate SLA checks distinguish WARN from CRITICAL accurately', points: 15 },
      { criterion: 'Write-Audit-Publish circuit breaker publishes PASS/WARN batches atomically and strictly blocks FAIL batches', points: 20 },
      { criterion: 'SodaCL checks, structured owner-routed alerts, pytest suite, and README documentation are complete', points: 15 },
    ],
    stretch: [
      'Add a statistical distribution drift check comparing today\'s mean/p95 `amount` against a 7-day rolling baseline (flagging > 3 standard deviations as `WARN`)',
      'Add a freshness SLA check (`max_age_hours`) comparing the newest `order_ts` in the batch against current UTC time',
      'Wire `run_wap_gate` into your `airflow-etl` DAG as a dedicated `@task` gate before emitting the Gold Asset',
      'Integrate OpenLineage JSON event emission recording `DataQualityAssertionsDatasetFacet` for every audit run',
    ],
    hardware: 'Pure Python + DuckDB runs in **< 150 MB RAM** with zero Docker or cloud overhead on both the MacBook Air M5 (16 GB) and 8 GB Ryzen 3 3250U Linux laptop.',
    autograde: {
      kind: 'python',
      id: 'prj-data-quality-pipeline-check',
      title: 'Write-Audit-Publish (WAP) Data Contract Gate & Alert Engine',
      difficulty: 'intermediate',
      tags: ['data-quality', 'data-contracts', 'wap', 'quarantine', 'alerting'],
      xp: 200,
      files: {
        'contracts/orders_contract.json': JSON.stringify(
          {
            contract_version: '1.0.0',
            dataset: 'orders',
            owner: 'checkout-eng@kestrel.example',
            min_rows: 3,
            max_invalid_row_rate: 0.1,
            columns: {
              order_id: { type: 'string', required: true, unique: true },
              customer_email: { type: 'string', required: false, max_null_rate: 0.25, null_severity: 'WARN' },
              status: { type: 'string', required: true, allowed: ['placed', 'shipped', 'delivered', 'cancelled', 'returned'] },
              amount: { type: 'float', required: true, min: 0.01, max: 50000.0 },
            },
          },
          null,
          2,
        ),
        'data/batch_good.csv':
          'order_id,customer_email,status,amount\n' +
          'o-1,ana@example.com,shipped,42.50\n' +
          'o-2,bo@example.com,delivered,120.00\n' +
          'o-3,chloe@example.com,placed,19.99\n' +
          'o-4,dan@example.com,delivered,85.00\n',
        'data/batch_warn.csv':
          'order_id,customer_email,status,amount\n' +
          'o-1,,shipped,42.50\n' +
          'o-2,,delivered,120.00\n' +
          'o-3,chloe@example.com,placed,19.99\n' +
          'o-4,dan@example.com,delivered,85.00\n',
        'data/batch_bad.csv':
          'order_id,customer_email,status,amount\n' +
          'o-1,ana@example.com,shipped,42.50\n' +
          'o-1,ana@example.com,shipped,42.50\n' +
          'o-2,bo@example.com,unknown_status,120.00\n' +
          'o-3,chloe@example.com,placed,-15.00\n' +
          'o-4,dan@example.com,delivered,10.00\n',
        'data/batch_drift.csv':
          'order_id,customer_email,status\n' +
          'o-1,ana@example.com,shipped\n' +
          'o-2,bo@example.com,delivered\n' +
          'o-3,chloe@example.com,placed\n',
      },
      prompt: `Implement \`run_wap_gate(contract_path: str, csv_path: str, publish_path: str, quarantine_path: str) -> dict\` using only the Python standard library to enforce \`contracts/orders_contract.json\` with Write-Audit-Publish (WAP) circuit breaking.

**Rules:**
1. **Schema Drift (\`CRITICAL\`):** Check that every column key in \`contract["columns"]\` exists in the CSV header. If any is missing, record a failing check \`{"name": "schema_drift", "severity": "CRITICAL", "passed": False, "message": ...}\`, emit a \`CRITICAL\` alert, do **NOT** create \`publish_path\`, and return immediately with \`status: "FAIL", published: False\`.
2. **Row-Level Validation:** For each CSV row, validate every column spec:
   - \`required: True\` -> value (trimmed) must be non-empty.
   - \`unique: True\` -> trimmed value must not have been seen in an earlier row.
   - \`allowed\` -> trimmed value must be in the allowed list.
   - \`type == "float"\` -> must parse as \`float\` and satisfy \`min\` / \`max\` bounds if configured.
   - Rows with >= 1 violation go to \`quarantine_path\` (original columns + \`violations\` column joining rule names); clean rows are kept for publishing.
3. **Dataset-Level Checks:**
   - \`min_rows\` (\`CRITICAL\`): fail if \`total_rows < contract["min_rows"]\`.
   - \`max_invalid_row_rate\` (\`CRITICAL\`): fail if \`total_rows > 0 and (quarantined_rows / total_rows) > contract["max_invalid_row_rate"]\`.
   - For any column defining \`max_null_rate\`: check \`null_count / total_rows > max_null_rate\` (counting blank/empty strings as null) using the column's \`null_severity\` (default \`"WARN"\`).
4. **WAP Circuit Breaker & Return Value:**
   - \`status\` is \`"FAIL"\` if any check failed with \`severity == "CRITICAL"\`, \`"WARN"\` if only \`"WARN"\` checks failed, else \`"PASS"\`.
   - Write valid rows to \`publish_path\` **ONLY** when \`status != "FAIL"\` (\`published = status != "FAIL"\`). Never create \`publish_path\` on \`"FAIL"\`!
   - For every failed check, add an alert dict \`{"dataset": ..., "owner": ..., "contract_version": ..., "severity": ..., "check_name": ..., "message": ...}\`.
   - Return \`{"status": str, "published": bool, "total_rows": int, "valid_rows": int, "quarantined_rows": int, "checks": list[dict], "alerts": list[dict]}\`.`,
      starter: `import csv
import json
from pathlib import Path


def run_wap_gate(contract_path: str, csv_path: str, publish_path: str, quarantine_path: str) -> dict:
    # TODO: load contract, detect schema drift, validate rows, evaluate dataset SLAs,
    # write quarantine CSV, publish valid rows ONLY if status != 'FAIL', and return audit report.
    return {
        "status": "FAIL",
        "published": False,
        "total_rows": 0,
        "valid_rows": 0,
        "quarantined_rows": 0,
        "checks": [],
        "alerts": [],
    }
`,
      hints: [
        'Track `null_counts[col]` across all rows (treating `(row.get(col) or "").strip() == ""` as null) so `max_null_rate` checks run cleanly even for optional columns like `customer_email`.',
        'Ensure parent folders exist (`Path(quarantine_path).parent.mkdir(parents=True, exist_ok=True)`) before writing quarantine, and only create/write `publish_path` inside `if published:`.',
        'Check `if any(not c["passed"] and c["severity"] == "CRITICAL" for c in checks): status = "FAIL"` first, then `elif any(not c["passed"] and c["severity"] == "WARN" for c in checks): status = "WARN"`, else `"PASS"`.',
      ],
      solution: `import csv
import json
from pathlib import Path


def _make_alert(contract: dict, check: dict) -> dict:
    return {
        "dataset": contract["dataset"],
        "owner": contract["owner"],
        "contract_version": contract["contract_version"],
        "severity": check["severity"],
        "check_name": check["name"],
        "message": check["message"],
    }


def run_wap_gate(contract_path: str, csv_path: str, publish_path: str, quarantine_path: str) -> dict:
    contract = json.loads(Path(contract_path).read_text(encoding="utf-8"))
    col_specs: dict[str, dict] = contract["columns"]
    expected_cols = list(col_specs.keys())

    with open(csv_path, encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        header = [c.strip() for c in (reader.fieldnames or [])]
        missing_cols = [c for c in expected_cols if c not in header]
        if missing_cols:
            check = {
                "name": "schema_drift",
                "severity": "CRITICAL",
                "passed": False,
                "message": f"Missing required columns: {', '.join(missing_cols)}",
            }
            return {
                "status": "FAIL",
                "published": False,
                "total_rows": 0,
                "valid_rows": 0,
                "quarantined_rows": 0,
                "checks": [check],
                "alerts": [_make_alert(contract, check)],
            }
        raw_rows = list(reader)

    seen_unique: dict[str, set[str]] = {c: set() for c, s in col_specs.items() if s.get("unique")}
    null_counts: dict[str, int] = {c: 0 for c in expected_cols}
    valid_rows: list[dict[str, str]] = []
    quarantined_rows: list[dict[str, str]] = []

    for row in raw_rows:
        violations: list[str] = []
        for col, spec in col_specs.items():
            val = (row.get(col) or "").strip()
            if val == "":
                null_counts[col] += 1
                if spec.get("required"):
                    violations.append(f"{col}:required")
                continue

            if spec.get("unique"):
                if val in seen_unique[col]:
                    violations.append(f"{col}:duplicate")
                else:
                    seen_unique[col].add(val)

            if "allowed" in spec and val not in spec["allowed"]:
                violations.append(f"{col}:invalid_enum")

            if spec.get("type") == "float":
                try:
                    num = float(val)
                except ValueError:
                    violations.append(f"{col}:invalid_float")
                else:
                    if "min" in spec and num < spec["min"]:
                        violations.append(f"{col}:below_min")
                    if "max" in spec and num > spec["max"]:
                        violations.append(f"{col}:above_max")

        if violations:
            qrow = {c: (row.get(c) or "") for c in header}
            qrow["violations"] = "; ".join(violations)
            quarantined_rows.append(qrow)
        else:
            valid_rows.append({c: (row.get(c) or "").strip() for c in header})

    total_rows = len(raw_rows)
    checks: list[dict] = [
        {
            "name": "schema_drift",
            "severity": "CRITICAL",
            "passed": True,
            "message": "All contract columns present",
        }
    ]

    min_rows = contract.get("min_rows", 0)
    min_ok = total_rows >= min_rows
    checks.append({
        "name": "min_rows",
        "severity": "CRITICAL",
        "passed": min_ok,
        "message": f"total_rows={total_rows} (min_rows={min_rows})",
    })

    max_inv = contract.get("max_invalid_row_rate", 1.0)
    inv_rate = (len(quarantined_rows) / total_rows) if total_rows > 0 else 0.0
    inv_ok = inv_rate <= max_inv
    checks.append({
        "name": "max_invalid_row_rate",
        "severity": "CRITICAL",
        "passed": inv_ok,
        "message": f"invalid_rate={inv_rate:.3f} (max={max_inv:.3f})",
    })

    for col, spec in col_specs.items():
        if "max_null_rate" in spec:
            null_rate = (null_counts[col] / total_rows) if total_rows > 0 else 0.0
            ok = null_rate <= spec["max_null_rate"]
            checks.append({
                "name": f"null_rate:{col}",
                "severity": spec.get("null_severity", "WARN"),
                "passed": ok,
                "message": f"{col} null_rate={null_rate:.3f} (max={spec['max_null_rate']:.3f})",
            })

    has_critical = any(not c["passed"] and c["severity"] == "CRITICAL" for c in checks)
    has_warn = any(not c["passed"] and c["severity"] == "WARN" for c in checks)
    status = "FAIL" if has_critical else ("WARN" if has_warn else "PASS")
    published = status != "FAIL"
    alerts = [_make_alert(contract, c) for c in checks if not c["passed"]]

    quar_p = Path(quarantine_path)
    quar_p.parent.mkdir(parents=True, exist_ok=True)
    with open(quar_p, "w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=header + ["violations"])
        writer.writeheader()
        writer.writerows(quarantined_rows)

    if published:
        pub_p = Path(publish_path)
        pub_p.parent.mkdir(parents=True, exist_ok=True)
        with open(pub_p, "w", encoding="utf-8", newline="") as fh:
            writer = csv.DictWriter(fh, fieldnames=header)
            writer.writeheader()
            writer.writerows(valid_rows)

    return {
        "status": status,
        "published": published,
        "total_rows": total_rows,
        "valid_rows": len(valid_rows),
        "quarantined_rows": len(quarantined_rows),
        "checks": checks,
        "alerts": alerts,
    }
`,
      solutionExplanation: `Evaluating schema drift first stops missing-column batches before row processing wastes compute. Separating row-level quarantine from dataset-level \`CRITICAL\` vs. \`WARN\` SLAs lets non-critical degradation publish with visibility while tripping the Write-Audit-Publish circuit breaker whenever \`CRITICAL\` guarantees break — protecting downstream dashboards from silent corruption.`,
      tests: [
        {
          name: 'Healthy batch passes all checks and publishes cleanly',
          weight: 2,
          code: `from pathlib import Path
res = run_wap_gate("contracts/orders_contract.json", "data/batch_good.csv", "out/pub_good.csv", "out/quar_good.csv")
assert res["status"] == "PASS", f"Expected PASS, got {res['status']}"
assert res["published"] is True
assert res["total_rows"] == 4 and res["valid_rows"] == 4 and res["quarantined_rows"] == 0
assert res["alerts"] == [], f"Expected zero alerts on healthy batch, got {res['alerts']}"
assert Path("out/pub_good.csv").exists(), "Healthy batch must write publish_path"`,
        },
        {
          name: 'Warning-only null-rate breach returns WARN, emits owner-routed alert, and still publishes',
          weight: 2,
          code: `from pathlib import Path
res = run_wap_gate("contracts/orders_contract.json", "data/batch_warn.csv", "out/pub_warn.csv", "out/quar_warn.csv")
assert res["status"] == "WARN", f"Expected WARN (50% null email > 25% WARN threshold), got {res['status']}"
assert res["published"] is True, "WARN-only batch must still publish"
assert Path("out/pub_warn.csv").exists()
assert len(res["alerts"]) == 1 and res["alerts"][0]["severity"] == "WARN"
assert res["alerts"][0]["owner"] == "checkout-eng@kestrel.example"`,
        },
        {
          name: 'Broken batch quarantines violating rows, trips WAP circuit breaker, and blocks publish',
          weight: 3,
          code: `import csv
from pathlib import Path
res = run_wap_gate("contracts/orders_contract.json", "data/batch_bad.csv", "out/pub_bad.csv", "out/quar_bad.csv")
assert res["status"] == "FAIL", f"Expected FAIL, got {res['status']}"
assert res["published"] is False, "CRITICAL failure must block publishing"
assert not Path("out/pub_bad.csv").exists(), "WAP circuit breaker must NOT create publish_path on FAIL"
assert res["quarantined_rows"] == 3 and res["valid_rows"] == 2, f"Expected 3 quarantined & 2 valid, got {res}"
with open("out/quar_bad.csv", encoding="utf-8", newline="") as fh:
    qrows = list(csv.DictReader(fh))
assert len(qrows) == 3 and all(r["violations"].strip() for r in qrows)
assert any(a["severity"] == "CRITICAL" and a["owner"] == "checkout-eng@kestrel.example" for a in res["alerts"])`,
        },
        {
          name: 'Schema-drift batch fails fast with CRITICAL schema_drift alert and blocks publish',
          weight: 3,
          code: `from pathlib import Path
res = run_wap_gate("contracts/orders_contract.json", "data/batch_drift.csv", "out/pub_drift.csv", "out/quar_drift.csv")
assert res["status"] == "FAIL" and res["published"] is False
assert not Path("out/pub_drift.csv").exists(), "Schema drift must block publish"
assert any(a["severity"] == "CRITICAL" and "schema" in a["check_name"].lower() for a in res["alerts"]), f"Expected schema_drift alert, got {res['alerts']}"
assert all(a["owner"] == "checkout-eng@kestrel.example" for a in res["alerts"])`,
        },
      ],
    },
  },
];

export default intermediateProjects;
