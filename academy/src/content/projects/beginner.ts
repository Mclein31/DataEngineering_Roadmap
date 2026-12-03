import type { Project } from '../types';

/**
 * Shared PL/pgSQL helper for DDL constraint grading in PGlite:
 * executes a statement inside a subtransaction and returns true iff
 * PostgreSQL rejects it with a data-integrity constraint violation.
 */
const REJECTS_HELPER_SQL = `
CREATE FUNCTION prj_rejects(stmt text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'statement was accepted';
EXCEPTION
  WHEN check_violation OR not_null_violation OR unique_violation OR foreign_key_violation THEN
    RETURN true;
  WHEN raise_exception THEN
    RETURN false;
END $$;
`;

const beginnerProjects: Project[] = [
  /* ====================================================================== */
  /* 1. csv-cleaner (Phase 2)                                               */
  /* ====================================================================== */
  {
    id: 'csv-cleaner',
    title: 'Production CSV Data Cleaner & Quarantine Pipeline',
    level: 'beginner',
    phase: 2,
    tier: 'local',
    problem: `**Kestrel Goods** receives nightly order-export CSV files from regional fulfillment partners before loading them into the analytics warehouse. Because each partner exports from a different ERP, the raw CSVs routinely contain:

- UTF-8 Byte Order Marks (\`\\ufeff\`) that silently break header names like \`order_id\`
- Extra leading/trailing whitespace and mixed casing in emails, country codes, and order statuses
- Formatted currency strings (\`"$1,250.50"\`, \`"€88.5"\`) alongside non-numeric garbage (\`"abc"\`) and negative amounts
- Multiple date formats (\`YYYY-MM-DD\`, \`DD/MM/YYYY\`, \`YYYY/MM/DD\`) and unparseable date strings
- Duplicate \`order_id\` rows from partner retry exports and rows missing required customer emails

Today, a single bad row aborts the nightly warehouse load or silently inserts corrupted figures into finance dashboards. Your job is to build a **reproducible, memory-safe Python CLI tool** that streams raw CSV files, normalizes valid rows into a canonical CSV, routes every invalid or duplicate row to a quarantine CSV with a machine-readable \`rejection_reason\`, and emits a JSON run-summary report.`,
    objectives: [
      'Read messy CSV files safely using Python standard-library streaming I/O with UTF-8 BOM handling (`utf-8-sig`) and quoted-field support',
      'Normalize heterogeneous strings, ISO-2 country codes, currency values (using `Decimal`, never binary floats), and multi-format dates into canonical ISO-8601 output',
      'Implement deterministic deduplication and a dead-letter quarantine pattern so bad rows never crash the batch or disappear silently',
      'Expose a composable CLI with explicit exit codes, atomic file writes, and structured JSON run statistics',
      'Verify every transformation and edge case with an automated `pytest` suite and `ruff` linting',
    ],
    requirements: [
      'Process CSV inputs row-by-row with streaming iterators so memory usage stays O(unique keys) rather than loading entire files into RAM',
      'Strip UTF-8 BOMs and surrounding whitespace from both headers and field values',
      'Parse currency strings stripping `$`, `€`, `£`, and thousands commas using `decimal.Decimal`; reject non-numeric or `<= 0` amounts',
      'Parse dates accepting `%Y-%m-%d`, `%d/%m/%Y`, and `%Y/%m/%d`, emitting strict `YYYY-MM-DD` ISO-8601 strings; reject invalid calendar dates',
      'Normalize `customer_email` (trimmed, lowercased, non-empty with `@` and a dot in the domain), `country` (2-letter uppercase ASCII), and `status` (lowercased member of `{placed, shipped, delivered, cancelled, returned}`)',
      'Deduplicate valid rows by `order_id`, keeping the first valid occurrence and routing subsequent duplicates to the quarantine file with reason `duplicate_order_id`',
      'Write clean rows, quarantined rows (preserving original columns plus `rejection_reason`), and a JSON run report (`total_rows`, `clean_rows`, `quarantined_rows`, `duplicates`, `reason_counts`) atomically via temp-file rename',
      'Re-running the CLI on the same input must be idempotent: identical clean output, quarantine file, and summary metrics every time',
    ],
    architecture: `flowchart LR
    RAW["Raw Partner CSV<br/>(BOM, mixed dates, dupes)"] --> STREAM["Streaming Reader<br/>csv.DictReader (utf-8-sig)"]
    STREAM --> NORM["Field Normalizer<br/>Decimal, ISO date, case/trim"]
    NORM --> VAL{"Valid & First<br/>order_id?"}
    VAL -->|Yes| CLEAN["Atomic Writer<br/>out/clean_orders.csv"]
    VAL -->|No / Duplicate| QUAR["Quarantine Writer<br/>out/quarantine.csv<br/>(+ rejection_reason)"]
    CLEAN --> REP["Run Summary Report<br/>out/report.json"]
    QUAR --> REP`,
    technologies: ['Python 3.12+', 'csv / decimal / datetime / pathlib', 'argparse', 'uv', 'pytest', 'ruff'],
    starterFiles: {
      'README.md': `# Kestrel Goods — CSV Data Cleaner

A streaming, idempotent Python CLI that validates and normalizes messy partner order CSVs, quarantines invalid/duplicate rows with explicit reasons, and outputs a JSON run report.

## Setup

### macOS (Apple Silicon / Intel)
\`\`\`bash
brew install uv
uv venv .venv
source .venv/bin/activate
uv pip install -e ".[dev]"
\`\`\`

### Linux (Ubuntu / Debian / Fedora)
\`\`\`bash
curl -LsSf https://astral.sh/uv/install.sh | sh
uv venv .venv
source .venv/bin/activate
uv pip install -e ".[dev]"
\`\`\`

## Quickstart
\`\`\`bash
make test
make run
\`\`\`

## Project Layout
- \`data/raw_orders.csv\` — sample messy partner export
- \`src/csv_cleaner/cleaner.py\` — core normalization, validation, deduplication, and quarantine logic
- \`src/csv_cleaner/cli.py\` — command-line interface
- \`tests/test_cleaner.py\` — automated pytest test suite

## Learner TODOs
- [ ] Document the exact input/output schema contract and rejection reason codes below
- [ ] Record benchmark timing and peak memory on a 100k-row synthetic CSV
- [ ] Explain why \`Decimal\` is used instead of \`float\` for currency parsing
- [ ] Add sample run report output and failure-handling notes
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "csv-cleaner"
version = "0.1.0"
description = "Streaming CSV data cleaner and quarantine pipeline for Kestrel Goods"
requires-python = ">=3.12"
dependencies = []

[project.optional-dependencies]
dev = [
  "pytest>=8.0",
  "ruff>=0.6",
]

[project.scripts]
csv-cleaner = "csv_cleaner.cli:main"

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
`,
      Makefile: `.PHONY: setup run test lint clean

setup:
\tuv venv .venv && uv pip install --python .venv/bin/python -e ".[dev]"

run:
\t.venv/bin/python -m csv_cleaner.cli \\
\t\t--input data/raw_orders.csv \\
\t\t--output out/clean_orders.csv \\
\t\t--quarantine out/quarantine.csv \\
\t\t--report out/report.json

test:
\t.venv/bin/pytest -v

lint:
\t.venv/bin/ruff check src tests

clean:
\trm -rf out .pytest_cache
`,
      'data/raw_orders.csv': `\ufefforder_id,customer_email,country,order_date,amount,status
1001, Ana@Example.com ,de,2026-11-01,19.90,shipped
1002,bo@example.com, FR ,02/11/2026,"$1,250.50",DELIVERED
1003,,es,2026-11-02,5.00,placed
1001, Ana@Example.com ,de,2026-11-01,19.90,shipped
1004,chloe@example.com,DE,2026-11-02,abc,placed
1005,dan@example.com,it,2026/11/03,42.00,Cancelled
1006,eve@example.com,de,2026-11-03,-3.00,returned
1007,frank@example.com,nl,not-a-date,15.00,placed
1008,grace@example.com,GB,2026-11-04,€88.5,pending
1009,heidi@example.com,gb,04/11/2026,€88.5,Shipped
1010,invalid-email,us,2026-11-05,12.00,placed
1011,ivan@example.com,USA,2026-11-05,64.25,delivered
`,
      'src/csv_cleaner/__init__.py': `"""Kestrel Goods CSV cleaner package."""
`,
      'src/csv_cleaner/cleaner.py': `"""Core streaming CSV validation, normalization, and quarantine engine."""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal
from pathlib import Path

ALLOWED_STATUSES = frozenset({"placed", "shipped", "delivered", "cancelled", "returned"})
CLEAN_COLUMNS = ("order_id", "customer_email", "country", "order_date", "amount", "status")
DATE_FORMATS = ("%Y-%m-%d", "%d/%m/%Y", "%Y/%m/%d")


@dataclass
class CleaningStats:
    total_rows: int = 0
    clean_rows: int = 0
    quarantined_rows: int = 0
    duplicates: int = 0
    reason_counts: dict[str, int] = field(default_factory=dict)

    def to_dict(self) -> dict[str, object]:
        return {
            "total_rows": self.total_rows,
            "clean_rows": self.clean_rows,
            "quarantined_rows": self.quarantined_rows,
            "duplicates": self.duplicates,
            "reason_counts": dict(self.reason_counts),
        }


def normalize_amount(raw: str) -> Decimal:
    """Parse a currency string (e.g. '$1,250.50') into a positive Decimal quantized to 2dp."""
    # TODO: strip whitespace, currency symbols ($, €, £), and commas; raise ValueError if <= 0 or invalid
    raise NotImplementedError("Implement normalize_amount")


def normalize_date(raw: str) -> str:
    """Parse supported date formats and return canonical YYYY-MM-DD."""
    # TODO: try DATE_FORMATS with datetime.strptime and return YYYY-MM-DD; raise ValueError if none match
    raise NotImplementedError("Implement normalize_date")


def normalize_email(raw: str) -> str:
    """Trim, lowercase, and validate a basic email address."""
    # TODO: verify non-empty, single '@', non-empty local part, and '.' in domain part
    raise NotImplementedError("Implement normalize_email")


def clean_csv_file(
    input_path: Path,
    output_path: Path,
    quarantine_path: Path,
    dry_run: bool = False,
) -> CleaningStats:
    """Stream raw CSV rows into normalized clean and quarantine CSV outputs atomically."""
    # TODO: open input with encoding='utf-8-sig', validate/normalize each row,
    # deduplicate by order_id, write via temporary files + os.replace unless dry_run=True
    raise NotImplementedError("Implement clean_csv_file")
`,
      'src/csv_cleaner/cli.py': `"""Command-line entrypoint for csv-cleaner."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from csv_cleaner.cleaner import clean_csv_file


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Clean messy partner order CSVs with quarantine routing.")
    parser.add_argument("--input", type=Path, required=True, help="Path to raw CSV input")
    parser.add_argument("--output", type=Path, required=True, help="Path to write normalized clean CSV")
    parser.add_argument("--quarantine", type=Path, required=True, help="Path to write rejected rows CSV")
    parser.add_argument("--report", type=Path, default=None, help="Optional path for JSON summary report")
    parser.add_argument("--dry-run", action="store_true", help="Validate without writing output files")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if not args.input.exists():
        print(f"ERROR: input file not found: {args.input}", file=sys.stderr)
        return 2
    stats = clean_csv_file(args.input, args.output, args.quarantine, dry_run=args.dry_run)
    payload = json.dumps(stats.to_dict(), indent=2)
    if args.report and not args.dry_run:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(payload + "\\n", encoding="utf-8")
    print(payload)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`,
      'tests/test_cleaner.py': `"""Starter pytest suite for csv_cleaner."""
from decimal import Decimal
from pathlib import Path

import pytest

from csv_cleaner.cleaner import clean_csv_file, normalize_amount, normalize_date


def test_normalize_amount_strips_currency_and_commas() -> None:
    assert normalize_amount(' "$1,250.50" '.strip('" ')) == Decimal("1250.50")
    assert normalize_amount("€88.5") == Decimal("88.50")


def test_normalize_amount_rejects_non_positive() -> None:
    with pytest.raises(ValueError):
        normalize_amount("-3.00")


def test_normalize_date_handles_multiple_formats() -> None:
    assert normalize_date("02/11/2026") == "2026-11-02"
    assert normalize_date("2026/11/03") == "2026-11-03"


def test_end_to_end_clean_and_quarantine(tmp_path: Path) -> None:
    raw = tmp_path / "raw.csv"
    raw.write_text(
        "\\ufefforder_id,customer_email,country,order_date,amount,status\\n"
        '1001, Ana@Example.com ,de,2026-11-01,"$1,250.50",SHIPPED\\n'
        "1001, Ana@Example.com ,de,2026-11-01,19.90,shipped\\n"
        "1002,,fr,2026-11-02,10.00,placed\\n",
        encoding="utf-8",
    )
    clean = tmp_path / "clean.csv"
    quarantine = tmp_path / "quarantine.csv"
    stats = clean_csv_file(raw, clean, quarantine)
    assert stats.total_rows == 3
    assert stats.clean_rows == 1
    assert stats.quarantined_rows == 2
    assert stats.duplicates == 1
    # TODO: add assertions verifying exact clean CSV rows, quarantine reasons, and double-run idempotency
`,
    },
    tasks: [
      {
        title: 'Set up the Python workspace & audit raw anomalies',
        md: `Create an isolated virtual environment using \`uv\` (works identically on Apple Silicon macOS and x86_64 Linux) and inspect \`data/raw_orders.csv\`.

\`\`\`bash
# macOS / Linux
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"
pytest -v
\`\`\`

List every distinct data-quality defect present in \`data/raw_orders.csv\` before writing code. Notice that \`pytest\` currently fails with \`NotImplementedError\` — that is your red baseline.`,
      },
      {
        title: 'Implement UTF-8 BOM-safe streaming CSV reading',
        md: `Open the source CSV with \`encoding="utf-8-sig"\` and \`newline=""\` inside a \`with\` context manager using \`csv.DictReader\`.

- Strip whitespace from header names (\`reader.fieldnames\`) immediately after opening so a header like \`" country "\` never triggers a \`KeyError\`.
- Validate that all six required columns (\`order_id\`, \`customer_email\`, \`country\`, \`order_date\`, \`amount\`, \`status\`) exist before iterating; raise a clear \`ValueError\` if the header is missing required fields.
- Skip completely blank lines rather than emitting bogus empty quarantine rows.`,
      },
      {
        title: 'Normalize email, country code, and status enum fields',
        md: `Implement strict, single-purpose helper functions in \`src/csv_cleaner/cleaner.py\`:

- **\`order_id\`**: strip whitespace and require a non-empty string.
- **\`customer_email\`**: trim, lowercase, require exactly one \`@\`, a non-empty local part, and a domain containing at least one \`.\` with no spaces.
- **\`country\`**: trim, uppercase, and enforce exact length 2 ASCII letters (reject \`"USA"\` or \`""\`).
- **\`status\`**: trim, lowercase, and assert membership in \`ALLOWED_STATUSES\`.`,
      },
      {
        title: 'Parse currency with Decimal and normalize dates to ISO-8601',
        md: `Never parse money with \`float()\` — IEEE-754 binary floats introduce rounding drift (\`0.1 + 0.2 != 0.3\`).

- In \`normalize_amount\`, strip whitespace, leading currency symbols (\`$\`, \`€\`, \`£\`), and thousands commas (\`,\`), then parse with \`Decimal(cleaned)\`. Reject \`NaN\`, \`Infinity\`, \`<= 0\`, or \`InvalidOperation\`, and quantize to \`Decimal("0.01")\`.
- In \`normalize_date\`, try each pattern in \`DATE_FORMATS\` (\`%Y-%m-%d\`, \`%d/%m/%Y\`, \`%Y/%m/%d\`) using \`datetime.strptime\` and return \`dt.strftime("%Y-%m-%d")\`.`,
      },
      {
        title: 'Implement deterministic deduplication by order_id',
        md: `Maintain a \`seen_order_ids: set[str]\` during the streaming pass.

- Validate the row's fields first so a corrupted first row does not poison the \`seen_order_ids\` set and block a subsequent valid record for the same \`order_id\` (or document your chosen policy explicitly if you deduplicate before validation, and match the unit test contract).
- When a valid \`order_id\` is already in \`seen_order_ids\`, increment \`stats.duplicates\` and route the row to quarantine with reason \`duplicate_order_id\`.`,
      },
      {
        title: 'Write quarantine rows with explicit rejection reasons',
        md: `Every rejected row must be written to \`quarantine_path\` preserving the original raw field values plus a final \`rejection_reason\` column (e.g. \`missing_or_invalid_email\`, \`invalid_amount\`, \`non_positive_amount\`, \`invalid_date\`, \`invalid_country\`, \`invalid_status\`, \`duplicate_order_id\`).

Increment \`stats.reason_counts[reason]\` for each quarantined row so operators can immediately see which partner defect spiked overnight.`,
      },
      {
        title: 'Add atomic output writes, dry-run mode, and CLI reporting',
        md: `Never write directly to \`output_path\` — if the process crashes halfway through, downstream jobs will ingest a truncated CSV.

- Create parent directories with \`output_path.parent.mkdir(parents=True, exist_ok=True)\`.
- Write to a sibling temporary file (e.g. \`output_path.with_suffix(".csv.tmp")\`), close and flush it, then atomically swap it into place with \`os.replace(tmp_path, output_path)\`.
- Support \`--dry-run\` so operators can audit a suspicious partner file without touching existing outputs.
- Verify \`make run\` generates \`out/clean_orders.csv\`, \`out/quarantine.csv\`, and \`out/report.json\`.`,
      },
      {
        title: 'Expand tests, lint with ruff, and verify idempotency',
        md: `Expand \`tests/test_cleaner.py\` with parametrized cases covering:
- UTF-8 BOM + quoted commas inside amounts
- Every invalid field type and its expected \`rejection_reason\`
- Duplicate detection and \`dry_run=True\` (asserting output files are not created)
- Running \`clean_csv_file\` twice in a row and asserting byte-for-byte identical outputs

Run \`make test && make lint\` and verify zero failures or lint warnings. Complete the learner TODOs in \`README.md\`.`,
      },
    ],
    testing: [
      'Unit tests for `normalize_amount`, `normalize_date`, and `normalize_email` using `@pytest.mark.parametrize` covering valid and boundary inputs',
      'Integration test verifying UTF-8 BOM handling, quoted currency values with commas, and multi-format dates',
      'Quarantine verification test asserting every dropped row appears in `quarantine.csv` with a specific `rejection_reason` and `clean_rows + quarantined_rows == total_rows`',
      'Idempotency test running the cleaner twice on the same input and asserting byte-identical outputs and metrics',
      'CLI test checking exit code `0` on valid run, non-zero exit code on missing input file, and `--dry-run` creating zero output files',
      'Static check with `ruff check src tests` passing with zero warnings',
    ],
    expectedOutputs: [
      '`out/clean_orders.csv` containing normalized, deduplicated, canonical rows (`YYYY-MM-DD` dates, 2-decimal amounts, lowercase emails/statuses, uppercase ISO-2 countries)',
      '`out/quarantine.csv` containing every rejected and duplicate row plus a populated `rejection_reason` column',
      '`out/report.json` summarizing `total_rows`, `clean_rows`, `quarantined_rows`, `duplicates`, and `reason_counts`',
      'Passing `pytest -v` test suite with >= 8 test cases covering happy paths and edge cases',
      'Updated `README.md` documenting schema contract, rejection codes, and 100k-row streaming benchmark',
    ],
    rubric: [
      { criterion: 'Streaming I/O and UTF-8 BOM + quoted CSV handling work cleanly without loading full file into memory', points: 20 },
      { criterion: 'Exact Decimal currency parsing and multi-format ISO-8601 date normalization handle all edge cases', points: 15 },
      { criterion: 'Email, country ISO-2, and status enum validation reject malformed inputs accurately', points: 15 },
      { criterion: 'Deterministic deduplication routes duplicate order_ids to quarantine without losing data', points: 15 },
      { criterion: 'Atomic file replacement, dry-run mode, and structured JSON run summary work via CLI', points: 15 },
      { criterion: 'Automated pytest suite and ruff lint pass with meaningful edge-case coverage', points: 10 },
      { criterion: 'Documentation in README clearly states schema contract, setup steps, and Decimal trade-off', points: 10 },
    ],
    stretch: [
      'Add a synthetic data generator script producing 250,000 messy rows (~25 MB) and measure peak RSS memory with `tracemalloc` to prove constant streaming memory',
      'Support gzip-compressed inputs (`.csv.gz`) transparently via `gzip.open` when the input filename ends in `.gz`',
      'Add a `--schema-config` JSON flag so partner-specific allowed statuses and date formats are configurable without editing Python code',
      'Write a GitHub Actions workflow running `pytest` and `ruff check` automatically on every push',
    ],
    hardware: 'Pure Python standard library — uses < 50 MB RAM on both the MacBook Air M5 (16 GB) and the 8 GB Ryzen 3 3250U Linux laptop. Avoid Pandas here: `csv.DictReader` + generators keep memory flat even on multi-hundred-MB CSVs.',
    autograde: {
      kind: 'python',
      id: 'prj-csv-cleaner-check',
      title: 'Core CSV Cleaner & Quarantine Engine',
      difficulty: 'beginner',
      tags: ['python-csv', 'data-cleaning', 'decimal', 'quarantine', 'idempotency'],
      xp: 120,
      files: {
        'data/raw_orders.csv':
          '\ufefforder_id,customer_email,country,order_date,amount,status\n' +
          '1001, Ana@Example.com ,de,2026-11-01,19.90,shipped\n' +
          '1002,bo@example.com, FR ,02/11/2026,"$1,250.50",DELIVERED\n' +
          '1003,,es,2026-11-02,5.00,placed\n' +
          '1001, Ana@Example.com ,de,2026-11-01,19.90,shipped\n' +
          '1004,chloe@example.com,DE,2026-11-02,abc,placed\n' +
          '1005,dan@example.com,it,2026/11/03,42.00,Cancelled\n' +
          '1006,eve@example.com,de,2026-11-03,-3.00,returned\n' +
          '1007,frank@example.com,nl,not-a-date,15.00,placed\n' +
          '1008,grace@example.com,GB,2026-11-04,€88.5,pending\n' +
          '1009,heidi@example.com,gb,04/11/2026,€88.5,Shipped\n',
      },
      prompt: `Implement \`clean_orders(input_path: str, clean_path: str, quarantine_path: str) -> dict\` to clean \`data/raw_orders.csv\` using only the Python standard library.

**Rules:**
1. Open \`input_path\` with \`encoding="utf-8-sig"\` to strip any UTF-8 BOM.
2. Output columns for \`clean_path\`: \`order_id,customer_email,country,order_date,amount,status\`.
3. Normalize each field:
   - \`order_id\`: trimmed non-empty string.
   - \`customer_email\`: trimmed, lowercased; must contain exactly one \`@\` with non-empty local part and a \`.\` in the domain.
   - \`country\`: trimmed, uppercased; must be 2 ASCII letters.
   - \`order_date\`: accept \`%Y-%m-%d\`, \`%d/%m/%Y\`, and \`%Y/%m/%d\`; output \`YYYY-MM-DD\`.
   - \`amount\`: strip \`$\`, \`€\`, \`£\`, and commas; parse with \`Decimal\`; must be \`> 0\`; format to 2 decimal places (e.g. \`1250.50\`).
   - \`status\`: trimmed, lowercased; must be in \`{"placed", "shipped", "delivered", "cancelled", "returned"}\`.
4. Deduplicate valid rows by \`order_id\`: keep the first valid occurrence and route duplicates to \`quarantine_path\` with \`rejection_reason\` set to \`"duplicate_order_id"\`.
5. Route any invalid row to \`quarantine_path\` with original columns plus \`rejection_reason\` (a non-empty string).
6. Return a summary dict: \`{"total_rows": int, "clean_rows": int, "quarantined_rows": int, "duplicates": int}\`.`,
      starter: `import csv
from datetime import datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path

ALLOWED_STATUSES = {"placed", "shipped", "delivered", "cancelled", "returned"}
CLEAN_COLS = ["order_id", "customer_email", "country", "order_date", "amount", "status"]


def clean_orders(input_path: str, clean_path: str, quarantine_path: str) -> dict:
    # TODO: stream input_path (utf-8-sig), normalize & validate each row,
    # deduplicate order_id, write clean_path & quarantine_path, and return stats dict.
    return {
        "total_rows": 0,
        "clean_rows": 0,
        "quarantined_rows": 0,
        "duplicates": 0,
    }
`,
      hints: [
        'Use `open(input_path, encoding="utf-8-sig", newline="")` with `csv.DictReader` so the BOM before `order_id` is stripped automatically.',
        'Parse amounts by stripping `" $€£,"` (or `.replace("$", "").replace("€", "").replace("£", "").replace(",", "")`) and calling `Decimal(val)`. Check `amt > 0` and format with `f"{amt.quantize(Decimal(\'0.01\')):.2f}"`.',
        'Try `("%Y-%m-%d", "%d/%m/%Y", "%Y/%m/%d")` in a loop with `datetime.strptime(raw.strip(), fmt)`; if none succeed, quarantine the row.',
        'Ensure parent directories for `clean_path` and `quarantine_path` exist via `Path(path).parent.mkdir(parents=True, exist_ok=True)` before writing.',
      ],
      solution: `import csv
from datetime import datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path

ALLOWED_STATUSES = {"placed", "shipped", "delivered", "cancelled", "returned"}
CLEAN_COLS = ["order_id", "customer_email", "country", "order_date", "amount", "status"]
DATE_FORMATS = ("%Y-%m-%d", "%d/%m/%Y", "%Y/%m/%d")


def _parse_date(raw: str) -> str | None:
    text = raw.strip()
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _parse_amount(raw: str) -> str | None:
    cleaned = raw.strip().replace("$", "").replace("€", "").replace("£", "").replace(",", "")
    if not cleaned:
        return None
    try:
        value = Decimal(cleaned)
    except InvalidOperation:
        return None
    if not value.is_finite() or value <= 0:
        return None
    return f"{value.quantize(Decimal('0.01')):.2f}"


def _valid_email(raw: str) -> str | None:
    email = raw.strip().lower()
    if " " in email or email.count("@") != 1:
        return None
    local, domain = email.split("@", 1)
    if not local or "." not in domain or domain.startswith(".") or domain.endswith("."):
        return None
    return email


def clean_orders(input_path: str, clean_path: str, quarantine_path: str) -> dict:
    clean_p = Path(clean_path)
    quar_p = Path(quarantine_path)
    clean_p.parent.mkdir(parents=True, exist_ok=True)
    quar_p.parent.mkdir(parents=True, exist_ok=True)

    seen_ids: set[str] = set()
    clean_rows: list[dict[str, str]] = []
    quarantined_rows: list[dict[str, str]] = []
    total_rows = 0
    duplicates = 0

    with open(input_path, encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            if not any((v or "").strip() for v in row.values()):
                continue
            total_rows += 1
            raw = {k.strip(): (v or "") for k, v in row.items() if k is not None}

            order_id = raw.get("order_id", "").strip()
            email = _valid_email(raw.get("customer_email", ""))
            country = raw.get("country", "").strip().upper()
            order_date = _parse_date(raw.get("order_date", ""))
            amount = _parse_amount(raw.get("amount", ""))
            status = raw.get("status", "").strip().lower()

            reason = None
            if not order_id:
                reason = "missing_order_id"
            elif email is None:
                reason = "invalid_email"
            elif len(country) != 2 or not country.isascii() or not country.isalpha():
                reason = "invalid_country"
            elif order_date is None:
                reason = "invalid_date"
            elif amount is None:
                reason = "invalid_amount"
            elif status not in ALLOWED_STATUSES:
                reason = "invalid_status"
            elif order_id in seen_ids:
                reason = "duplicate_order_id"
                duplicates += 1

            if reason is not None:
                qrow = {c: raw.get(c, "") for c in CLEAN_COLS}
                qrow["rejection_reason"] = reason
                quarantined_rows.append(qrow)
            else:
                seen_ids.add(order_id)
                clean_rows.append({
                    "order_id": order_id,
                    "customer_email": email,
                    "country": country,
                    "order_date": order_date,
                    "amount": amount,
                    "status": status,
                })

    with open(clean_p, "w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=CLEAN_COLS)
        writer.writeheader()
        writer.writerows(clean_rows)

    with open(quar_p, "w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=CLEAN_COLS + ["rejection_reason"])
        writer.writeheader()
        writer.writerows(quarantined_rows)

    return {
        "total_rows": total_rows,
        "clean_rows": len(clean_rows),
        "quarantined_rows": len(quarantined_rows),
        "duplicates": duplicates,
    }
`,
      solutionExplanation: `Opening the CSV with \`utf-8-sig\` eliminates the silent UTF-8 BOM trap before \`order_id\`. Each field is validated in a dedicated helper using \`Decimal\` (avoiding binary float drift) and explicit \`strptime\` format parsing. Valid rows are deduplicated via a \`seen_ids\` set while every rejected or duplicate record is preserved in \`quarantine_path\` with an explicit \`rejection_reason\`, ensuring full auditability and idempotency on re-runs.`,
      tests: [
        {
          name: 'Returns accurate summary statistics',
          weight: 2,
          code: `stats = clean_orders("data/raw_orders.csv", "out/clean.csv", "out/quarantine.csv")
assert stats["total_rows"] == 10, f"Expected 10 total_rows, got {stats.get('total_rows')}"
assert stats["clean_rows"] == 4, f"Expected 4 clean_rows, got {stats.get('clean_rows')}"
assert stats["quarantined_rows"] == 6, f"Expected 6 quarantined_rows, got {stats.get('quarantined_rows')}"
assert stats["duplicates"] == 1, f"Expected 1 duplicate, got {stats.get('duplicates')}"`,
        },
        {
          name: 'Writes canonical normalized rows to clean CSV',
          weight: 3,
          code: `import csv
with open("out/clean.csv", encoding="utf-8", newline="") as fh:
    rows = list(csv.DictReader(fh))
assert len(rows) == 4, f"Expected 4 clean rows, got {len(rows)}"
by_id = {r["order_id"]: r for r in rows}
assert set(by_id) == {"1001", "1002", "1005", "1009"}, f"Unexpected clean order_ids: {set(by_id)}"
assert by_id["1001"] == {"order_id": "1001", "customer_email": "ana@example.com", "country": "DE", "order_date": "2026-11-01", "amount": "19.90", "status": "shipped"}
assert by_id["1002"] == {"order_id": "1002", "customer_email": "bo@example.com", "country": "FR", "order_date": "2026-11-02", "amount": "1250.50", "status": "delivered"}
assert by_id["1005"] == {"order_id": "1005", "customer_email": "dan@example.com", "country": "IT", "order_date": "2026-11-03", "amount": "42.00", "status": "cancelled"}
assert by_id["1009"] == {"order_id": "1009", "customer_email": "heidi@example.com", "country": "GB", "order_date": "2026-11-04", "amount": "88.50", "status": "shipped"}`,
        },
        {
          name: 'Routes duplicate and invalid rows to quarantine with reasons',
          weight: 3,
          code: `import csv
with open("out/quarantine.csv", encoding="utf-8", newline="") as fh:
    reader = csv.DictReader(fh)
    assert "rejection_reason" in (reader.fieldnames or []), "quarantine CSV must include rejection_reason column"
    qrows = list(reader)
assert len(qrows) == 6, f"Expected 6 quarantined rows, got {len(qrows)}"
assert all(r["rejection_reason"].strip() for r in qrows), "Every quarantined row needs a non-empty rejection_reason"
dup_rows = [r for r in qrows if r["order_id"].strip() == "1001"]
assert len(dup_rows) == 1 and "duplicate" in dup_rows[0]["rejection_reason"].lower(), f"Expected duplicate 1001 in quarantine, got {dup_rows}"
q_ids = {r["order_id"].strip() for r in qrows}
assert {"1001", "1003", "1004", "1006", "1007", "1008"} <= q_ids, f"Missing expected quarantined IDs: {q_ids}"`,
        },
        {
          name: 'Idempotent when run twice on the same paths',
          weight: 2,
          code: `from pathlib import Path
first_clean = Path("out/clean.csv").read_text(encoding="utf-8")
first_quar = Path("out/quarantine.csv").read_text(encoding="utf-8")
stats2 = clean_orders("data/raw_orders.csv", "out/clean.csv", "out/quarantine.csv")
assert Path("out/clean.csv").read_text(encoding="utf-8") == first_clean, "Second run altered clean CSV"
assert Path("out/quarantine.csv").read_text(encoding="utf-8") == first_quar, "Second run altered quarantine CSV"
assert stats2["clean_rows"] == 4 and stats2["quarantined_rows"] == 6`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 2. inventory-db (Phase 3)                                              */
  /* ====================================================================== */
  {
    id: 'inventory-db',
    title: 'Normalized PostgreSQL Warehouse Inventory Database',
    level: 'beginner',
    phase: 3,
    tier: 'browser',
    datasets: ['inventory'],
    problem: `**Northstar Fulfillment** operates five regional warehouses and tracks stock across dozens of suppliers in shared spreadsheets. Every month, operations discovers negative stock balances, duplicate warehouse codes, items pointing to defunct suppliers, and stockouts that nobody noticed until after customer orders failed.

Your job is to design and implement a **normalized 3NF PostgreSQL inventory database** that enforces business invariants inside the database engine itself — primary keys, foreign keys, \`UNIQUE\` natural keys, \`NOT NULL\`, and \`CHECK\` constraints — paired with an append-only \`stock_movements\` ledger, targeted indexes, and operational SQL queries for reorder alerts, supplier exposure, and ledger-vs-snapshot reconciliation.`,
    objectives: [
      'Translate warehouse inventory requirements into a normalized 3NF relational schema with explicit table grains',
      'Enforce data integrity natively in PostgreSQL using primary keys, composite keys, foreign keys, `UNIQUE`, `NOT NULL`, and `CHECK` constraints',
      'Model both current-state snapshots (`stock_levels`) and an immutable event ledger (`stock_movements`) cleanly',
      'Create targeted B-Tree indexes for foreign keys and time-range movement lookups and verify plans with `EXPLAIN`',
      'Write production operational queries and views for reorder alerts, stockout valuation, and snapshot-to-ledger reconciliation',
    ],
    requirements: [
      'Create five core tables: `warehouses`, `suppliers`, `items`, `stock_levels`, and `stock_movements`',
      'Enforce natural uniqueness on `warehouses.code` and `items.sku`, positive `suppliers.lead_time_days > 0`, `items.reorder_point >= 0`, `items.unit_cost > 0`, non-negative `stock_levels.on_hand >= 0`, and non-zero `stock_movements.quantity <> 0`',
      'Constrain `stock_movements.movement_type` to the controlled vocabulary `(\'receipt\', \'shipment\', \'adjustment\', \'transfer\')`',
      'Use composite primary key `(warehouse_id, item_id)` on `stock_levels` so every warehouse-item pair has at most one current-stock row',
      'Add foreign-key constraints across `items -> suppliers`, `stock_levels -> warehouses/items`, and `stock_movements -> warehouses/items`',
      'Create a reusable SQL view `v_reorder_alerts` listing every warehouse/item pair where `on_hand < reorder_point` along with supplier name, lead time, and exact `shortage = reorder_point - on_hand`',
      'Write a ledger reconciliation query comparing `stock_levels.on_hand` against `SUM(stock_movements.quantity)` per `(warehouse_id, item_id)` to expose drift',
      'Include a repeatable constraint-verification test script proving PostgreSQL rejects every invalid insert class',
    ],
    architecture: `erDiagram
    SUPPLIERS ||--o{ ITEMS : supplies
    WAREHOUSES ||--o{ STOCK_LEVELS : holds
    ITEMS ||--o{ STOCK_LEVELS : tracked_in
    WAREHOUSES ||--o{ STOCK_MOVEMENTS : logs
    ITEMS ||--o{ STOCK_MOVEMENTS : moved_in

    SUPPLIERS {
        int supplier_id PK
        text name
        text country
        int lead_time_days
    }
    WAREHOUSES {
        int warehouse_id PK
        text code UK
        text city
    }
    ITEMS {
        int item_id PK
        text sku UK
        text name
        text category
        int supplier_id FK
        int reorder_point
        numeric unit_cost
    }
    STOCK_LEVELS {
        int warehouse_id PK,FK
        int item_id PK,FK
        int on_hand
        timestamptz updated_at
    }
    STOCK_MOVEMENTS {
        int movement_id PK
        int warehouse_id FK
        int item_id FK
        timestamptz moved_at
        text movement_type
        int quantity
    }`,
    technologies: ['PostgreSQL 16+ (PGlite / psql)', 'SQL DDL & Constraints', 'Views', 'B-Tree Indexes', 'EXPLAIN ANALYZE'],
    starterFiles: {
      'README.md': `# Northstar Fulfillment — PostgreSQL Inventory Database

A normalized 3NF PostgreSQL inventory schema with strict constraints, an append-only stock movement ledger, reorder alert views, and automated constraint verification.

## Running in the Browser (Zero Install)
Complete and grade the schema & reorder view directly in the Academy's built-in PostgreSQL (PGlite) workbench below, and also practice reconciliation queries against the Academy's pre-seeded \`inventory\` dataset.

## Running Locally (Optional)

### macOS (Apple Silicon / Intel)
\`\`\`bash
brew install postgresql@16
brew services start postgresql@16
createdb inventory_dev
make all
\`\`\`

### Linux (Ubuntu / Debian)
\`\`\`bash
sudo apt-get update && sudo apt-get install -y postgresql postgresql-client
sudo -u postgres createdb inventory_dev
make all DB_URL="postgresql://postgres@localhost/inventory_dev"
\`\`\`

### Docker Alternative (Both OSes, 256 MB cap)
\`\`\`bash
docker run -d --name inventory-pg --memory 256m \\
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=inventory_dev \\
  -p 5432:5432 postgres:17-alpine
\`\`\`

## Learner TODOs
- [ ] Document the table grain and normalization rationale (why 3NF prevents update anomalies)
- [ ] Paste \`EXPLAIN (ANALYZE, BUFFERS)\` output before and after adding your \`stock_movements\` index
- [ ] Explain why \`stock_levels\` and \`stock_movements\` coexist and how drift is detected
`,
      Makefile: `DB_URL ?= postgresql://localhost/inventory_dev

.PHONY: all schema seed queries verify reset

all: schema seed verify queries

schema:
\tpsql "$(DB_URL)" -v ON_ERROR_STOP=1 -f sql/01_schema.sql

seed:
\tpsql "$(DB_URL)" -v ON_ERROR_STOP=1 -f sql/02_seed.sql

verify:
\tpsql "$(DB_URL)" -v ON_ERROR_STOP=1 -f sql/04_verify_constraints.sql

queries:
\tpsql "$(DB_URL)" -v ON_ERROR_STOP=1 -f sql/03_queries.sql

reset:
\tpsql "$(DB_URL)" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
`,
      'sql/01_schema.sql': `-- Northstar Fulfillment Inventory Schema (PostgreSQL 16+)

CREATE TABLE warehouses (
  warehouse_id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  code         text NOT NULL UNIQUE,
  city         text NOT NULL
);

-- TODO: CREATE TABLE suppliers (supplier_id, name, country, lead_time_days > 0)

-- TODO: CREATE TABLE items (item_id, sku UNIQUE, name, category, supplier_id FK, reorder_point >= 0, unit_cost > 0)

-- TODO: CREATE TABLE stock_levels (warehouse_id FK, item_id FK, on_hand >= 0, updated_at, PRIMARY KEY (warehouse_id, item_id))

-- TODO: CREATE TABLE stock_movements (movement_id, warehouse_id FK, item_id FK, moved_at, movement_type IN (...), quantity <> 0)

-- TODO: Add targeted B-Tree indexes for foreign keys and (warehouse_id, item_id, moved_at DESC)

-- TODO: CREATE VIEW v_reorder_alerts AS ...
`,
      'sql/02_seed.sql': `-- Deterministic seed data for local testing
INSERT INTO warehouses (warehouse_id, code, city) VALUES
  (1, 'WH-BER', 'Berlin'),
  (2, 'WH-AMS', 'Amsterdam'),
  (3, 'WH-MAD', 'Madrid');

-- TODO: Seed >= 3 suppliers, >= 6 items, >= 8 stock_levels (including at least 2 below reorder_point),
-- and >= 10 stock_movements (including at least 1 deliberate drift case to verify reconciliation).
`,
      'sql/03_queries.sql': `-- Operational & Analytical Inventory Queries

-- 1. Low-stock reorder report (ordered by highest shortage, then longest supplier lead time)
-- TODO: query v_reorder_alerts

-- 2. Warehouse inventory valuation (total units & total EUR value = SUM(on_hand * unit_cost))
-- TODO: write aggregation query

-- 3. Snapshot vs. movement-ledger reconciliation (find any (warehouse_id, item_id) where on_hand <> SUM(quantity))
-- TODO: write FULL OUTER JOIN / CTE reconciliation query

-- 4. Dead stock detector: items with on_hand > 0 and ZERO shipments in the last 90 days
-- TODO: write anti-join query using NOT EXISTS

-- 5. Supplier concentration risk: count of low-stock SKUs and total reorder cost per supplier
-- TODO: write grouped query
`,
      'sql/04_verify_constraints.sql': `-- Constraint negative-testing script (each invalid insert must fail and roll back cleanly)
BEGIN;

-- Example pattern using SAVEPOINT:
SAVEPOINT test_dup_warehouse;
-- TODO: attempt duplicate warehouse code, negative on_hand, invalid movement_type, zero quantity, orphan supplier FK

ROLLBACK;
`,
    },
    tasks: [
      {
        title: 'Declare table grains and draw the entity relationships',
        md: `Before writing DDL, document the exact **grain** (what one row represents) of all five tables:
- \`warehouses\`: 1 row per physical warehouse hub
- \`suppliers\`: 1 row per external vendor
- \`items\`: 1 row per distinct SKU in the product catalog
- \`stock_levels\`: 1 row per \`(warehouse_id, item_id)\` pair holding current on-hand balance
- \`stock_movements\`: 1 row per immutable stock event (positive for receipts/positive adjustments, negative for shipments/outbound transfers)`,
      },
      {
        title: 'Create core reference tables (warehouses, suppliers, items)',
        md: `Write \`CREATE TABLE\` statements in \`sql/01_schema.sql\` with tight data types and constraints:
- Prefer \`text\` over arbitrary \`varchar(255)\` in PostgreSQL and \`numeric(10,2)\` (never \`real\`/\`double precision\`) for \`unit_cost\`.
- Add \`UNIQUE\` on \`warehouses.code\` and \`items.sku\`.
- Add \`CHECK (lead_time_days > 0)\`, \`CHECK (reorder_point >= 0)\`, and \`CHECK (unit_cost > 0)\`.`,
      },
      {
        title: 'Create stock_levels and the append-only stock_movements ledger',
        md: `Build the two operational tables:
- \`stock_levels\` uses a composite \`PRIMARY KEY (warehouse_id, item_id)\` and \`CHECK (on_hand >= 0)\`.
- \`stock_movements\` uses an identity primary key, \`moved_at timestamptz NOT NULL DEFAULT now()\`, \`CHECK (movement_type IN ('receipt', 'shipment', 'adjustment', 'transfer'))\`, and \`CHECK (quantity <> 0)\`.`,
      },
      {
        title: 'Add indexes for foreign keys and ledger range scans',
        md: `PostgreSQL automatically indexes primary keys and \`UNIQUE\` constraints, **not** foreign key columns.

Add targeted B-Tree indexes:
- \`CREATE INDEX idx_items_supplier ON items (supplier_id);\`
- \`CREATE INDEX idx_movements_wh_item_time ON stock_movements (warehouse_id, item_id, moved_at DESC);\`

Explain in your \`README.md\` why column order in the composite index matters (leftmost-prefix rule).`,
      },
      {
        title: 'Seed deterministic valid data with realistic edge cases',
        md: `Populate \`sql/02_seed.sql\` with at least 3 warehouses, 3 suppliers, 6 items, 8 stock-level rows, and 10 stock movements:
- Ensure at least 2 warehouse/item pairs sit below \`reorder_point\` so \`v_reorder_alerts\` produces results.
- Include at least 1 item with \`on_hand = 0\` (stockout) and 1 warehouse/item pair whose \`on_hand\` intentionally disagrees with \`SUM(stock_movements.quantity)\` so you can verify your reconciliation query catches drift.`,
      },
      {
        title: 'Prove every constraint rejects invalid data',
        md: `Test all six integrity failure modes against your schema:
1. Duplicate \`warehouses.code\` or \`items.sku\`
2. \`suppliers.lead_time_days <= 0\`
3. Orphan \`items.supplier_id\` not present in \`suppliers\`
4. Negative \`stock_levels.on_hand\`
5. Unknown \`stock_movements.movement_type\` (e.g. \`'lost'\`)
6. Zero \`stock_movements.quantity = 0\`

Complete the in-browser autograde exercise below to validate your DDL and constraints automatically in real PostgreSQL.`,
      },
      {
        title: 'Create the v_reorder_alerts view and operational queries',
        md: `Create \`v_reorder_alerts\` returning \`(warehouse_code, sku, item_name, supplier_name, on_hand, reorder_point, shortage)\` for rows where \`on_hand < reorder_point\`.

Then implement the remaining four queries in \`sql/03_queries.sql\`:
- Total stock valuation by warehouse (\`SUM(on_hand * unit_cost)\`)
- Movement-ledger reconciliation exposing discrepancies (also try this against the Academy's seeded \`inventory\` dataset!)
- Dead-stock anti-join (\`NOT EXISTS\` shipments in the last 90 days)
- Supplier stockout exposure ranked by reorder cost`,
      },
      {
        title: 'Inspect query plans with EXPLAIN (ANALYZE, BUFFERS)',
        md: `Run \`EXPLAIN (ANALYZE, BUFFERS)\` on your movement-history and reorder queries. Verify how PostgreSQL uses indexes versus sequential scans on small vs. larger tables, and record your findings in \`README.md\`.`,
      },
    ],
    testing: [
      'All five tables deploy cleanly on an empty PostgreSQL database with `ON_ERROR_STOP=1`',
      'Negative constraint tests confirm PostgreSQL rejects duplicate natural keys, invalid foreign keys, negative `on_hand`, non-positive `lead_time_days`/`unit_cost`, invalid `movement_type`, and zero movement `quantity`',
      'View `v_reorder_alerts` returns only pairs where `on_hand < reorder_point` with exact `shortage = reorder_point - on_hand`',
      'Ledger reconciliation query catches every planted mismatch between `stock_levels.on_hand` and `SUM(stock_movements.quantity)`',
      'Dead-stock anti-join handles NULLs cleanly (using `NOT EXISTS` rather than `NOT IN`)',
      'In-browser autograde exercise passes 100% of constraint and query checks',
    ],
    expectedOutputs: [
      'Runnable `sql/01_schema.sql` creating all 5 tables, constraints, indexes, and `v_reorder_alerts`',
      'Deterministic `sql/02_seed.sql` populating valid data and edge cases',
      'Five verified analytical/operational queries in `sql/03_queries.sql`',
      'Constraint verification script `sql/04_verify_constraints.sql` proving every rule is enforced',
      'Updated `README.md` with grain table, normalization notes, and `EXPLAIN` commentary',
    ],
    rubric: [
      { criterion: 'Normalized 3NF schema cleanly separates warehouses, suppliers, items, stock_levels, and stock_movements', points: 20 },
      { criterion: 'Primary keys, composite key, foreign keys, UNIQUE, NOT NULL, and CHECK constraints enforce all business rules', points: 20 },
      { criterion: 'Targeted indexes match foreign key and movement-ledger access patterns', points: 15 },
      { criterion: 'v_reorder_alerts view and operational queries produce exact, fan-out-free results', points: 15 },
      { criterion: 'Ledger reconciliation query accurately exposes snapshot vs. movement drift', points: 10 },
      { criterion: 'Negative constraint tests verify every invalid write class is rejected', points: 10 },
      { criterion: 'README clearly explains table grains, normalization choices, and EXPLAIN output', points: 10 },
    ],
    stretch: [
      'Write a PostgreSQL PL/pgSQL trigger on `stock_movements` that automatically updates `stock_levels.on_hand` atomically and rolls back if a shipment would drive stock negative',
      'Run your reconciliation and supplier-exposure queries against the Academy `inventory` dataset (~1,800 movements) to identify the deliberately planted negative stock row, orphan item, and ledger mismatches',
      'Partition `stock_movements` by monthly `RANGE (moved_at)` and confirm partition pruning via `EXPLAIN`',
      'Add a `purchase_orders` and `purchase_order_lines` extension to track in-transit replenishment stock separately from on-hand stock',
    ],
    hardware: 'Runs 100% in the browser via PGlite (~150–200 MB RAM in tab) on both MacBook Air M5 and the 8 GB Ryzen 3 3250U Linux laptop. Optional local PostgreSQL 17 uses ~150 MB native RAM (or `postgres:17-alpine` capped at `256m`).',
    autograde: {
      kind: 'sql',
      id: 'prj-inventory-db-check',
      title: 'Inventory Schema, Constraints & Reorder Alert View',
      difficulty: 'beginner',
      tags: ['sql-ddl', 'sql-constraints', 'normalization', 'views', 'inventory'],
      xp: 140,
      datasets: [],
      setup: REJECTS_HELPER_SQL,
      prompt: `Build the core **Northstar Fulfillment** PostgreSQL schema from scratch in a blank database, seed sample data, and expose a low-stock alert view.

Create these five tables with constraints:
1. \`warehouses(warehouse_id int PRIMARY KEY, code text NOT NULL UNIQUE, city text NOT NULL)\`
2. \`suppliers(supplier_id int PRIMARY KEY, name text NOT NULL, country text NOT NULL, lead_time_days int NOT NULL CHECK (lead_time_days > 0))\`
3. \`items(item_id int PRIMARY KEY, sku text NOT NULL UNIQUE, name text NOT NULL, category text NOT NULL, supplier_id int NOT NULL REFERENCES suppliers(supplier_id), reorder_point int NOT NULL CHECK (reorder_point >= 0), unit_cost numeric(10,2) NOT NULL CHECK (unit_cost > 0))\`
4. \`stock_levels(warehouse_id int NOT NULL REFERENCES warehouses(warehouse_id), item_id int NOT NULL REFERENCES items(item_id), on_hand int NOT NULL CHECK (on_hand >= 0), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (warehouse_id, item_id))\`
5. \`stock_movements(movement_id int GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, warehouse_id int NOT NULL REFERENCES warehouses(warehouse_id), item_id int NOT NULL REFERENCES items(item_id), moved_at timestamptz NOT NULL DEFAULT now(), movement_type text NOT NULL CHECK (movement_type IN ('receipt','shipment','adjustment','transfer')), quantity int NOT NULL CHECK (quantity <> 0))\`

Then:
- Insert at least **2 warehouses**, **2 suppliers**, **3 items**, **3 stock_levels** (with at least 1 pair where \`on_hand < reorder_point\` and at least 1 pair where \`on_hand >= reorder_point\`), and **3 stock_movements**.
- Create a view \`v_reorder_alerts\` returning columns \`(warehouse_code, sku, item_name, supplier_name, on_hand, reorder_point, shortage)\` where \`on_hand < reorder_point\` and \`shortage = reorder_point - on_hand\`.
- Finish with \`SELECT * FROM v_reorder_alerts ORDER BY shortage DESC, sku;\`.`,
      starter: `-- Create warehouses, suppliers, items, stock_levels, stock_movements
CREATE TABLE warehouses (
  warehouse_id int PRIMARY KEY,
  code         text NOT NULL UNIQUE,
  city         text NOT NULL
);

-- TODO: add suppliers, items, stock_levels, stock_movements

-- TODO: seed sample rows

-- TODO: CREATE VIEW v_reorder_alerts AS ...

SELECT * FROM warehouses;
`,
      hints: [
        'Define tables in parent-to-child dependency order: `warehouses` and `suppliers` first, then `items`, then `stock_levels` and `stock_movements`.',
        'Use `PRIMARY KEY (warehouse_id, item_id)` at the bottom of `stock_levels`, and `CHECK (movement_type IN (\'receipt\', \'shipment\', \'adjustment\', \'transfer\'))` on `stock_movements`.',
        'In `v_reorder_alerts`, join `stock_levels` -> `warehouses`, `items`, and `suppliers`, filter with `WHERE sl.on_hand < i.reorder_point`, and compute `i.reorder_point - sl.on_hand AS shortage`.',
        'Ensure at least one `stock_levels` row has `on_hand < reorder_point` and at least one has `on_hand >= reorder_point` so the view filter is genuinely exercised.',
      ],
      solution: `CREATE TABLE warehouses (
  warehouse_id int PRIMARY KEY,
  code         text NOT NULL UNIQUE,
  city         text NOT NULL
);

CREATE TABLE suppliers (
  supplier_id    int PRIMARY KEY,
  name           text NOT NULL,
  country        text NOT NULL,
  lead_time_days int NOT NULL CHECK (lead_time_days > 0)
);

CREATE TABLE items (
  item_id       int PRIMARY KEY,
  sku           text NOT NULL UNIQUE,
  name          text NOT NULL,
  category      text NOT NULL,
  supplier_id   int NOT NULL REFERENCES suppliers (supplier_id),
  reorder_point int NOT NULL CHECK (reorder_point >= 0),
  unit_cost     numeric(10,2) NOT NULL CHECK (unit_cost > 0)
);

CREATE TABLE stock_levels (
  warehouse_id int NOT NULL REFERENCES warehouses (warehouse_id),
  item_id      int NOT NULL REFERENCES items (item_id),
  on_hand      int NOT NULL CHECK (on_hand >= 0),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (warehouse_id, item_id)
);

CREATE TABLE stock_movements (
  movement_id   int GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  warehouse_id  int NOT NULL REFERENCES warehouses (warehouse_id),
  item_id       int NOT NULL REFERENCES items (item_id),
  moved_at      timestamptz NOT NULL DEFAULT now(),
  movement_type text NOT NULL CHECK (movement_type IN ('receipt', 'shipment', 'adjustment', 'transfer')),
  quantity      int NOT NULL CHECK (quantity <> 0)
);

CREATE INDEX idx_items_supplier ON items (supplier_id);
CREATE INDEX idx_movements_wh_item_time ON stock_movements (warehouse_id, item_id, moved_at DESC);

INSERT INTO warehouses (warehouse_id, code, city) VALUES
  (1, 'WH-BER', 'Berlin'),
  (2, 'WH-AMS', 'Amsterdam');

INSERT INTO suppliers (supplier_id, name, country, lead_time_days) VALUES
  (1, 'Nordic Components', 'SE', 5),
  (2, 'Alpen Tech GmbH', 'DE', 3);

INSERT INTO items (item_id, sku, name, category, supplier_id, reorder_point, unit_cost) VALUES
  (1, 'SKU-101', 'Thermal Label Roll', 'Packaging', 1, 50, 12.50),
  (2, 'SKU-102', 'Barcode Scanner USB', 'Hardware', 2, 10, 89.00),
  (3, 'SKU-103', 'Corrugated Box M', 'Packaging', 1, 200, 1.45);

INSERT INTO stock_levels (warehouse_id, item_id, on_hand) VALUES
  (1, 1, 20),
  (1, 2, 15),
  (2, 3, 120);

INSERT INTO stock_movements (warehouse_id, item_id, movement_type, quantity) VALUES
  (1, 1, 'receipt', 40),
  (1, 1, 'shipment', -20),
  (2, 3, 'receipt', 120);

CREATE VIEW v_reorder_alerts AS
SELECT
  w.code AS warehouse_code,
  i.sku,
  i.name AS item_name,
  s.name AS supplier_name,
  sl.on_hand,
  i.reorder_point,
  i.reorder_point - sl.on_hand AS shortage
FROM stock_levels sl
JOIN warehouses w ON w.warehouse_id = sl.warehouse_id
JOIN items i ON i.item_id = sl.item_id
JOIN suppliers s ON s.supplier_id = i.supplier_id
WHERE sl.on_hand < i.reorder_point;

SELECT * FROM v_reorder_alerts ORDER BY shortage DESC, sku;
`,
      solutionExplanation: `The schema places every entity at its natural 3NF grain so supplier names and item costs live in one place, preventing update anomalies. Natural keys (\`code\`, \`sku\`), foreign keys, a composite primary key on \`stock_levels\`, and domain \`CHECK\` constraints make invalid states unrepresentable. \`v_reorder_alerts\` encapsulates the multi-table join and shortage calculation for downstream dashboards and buyers.`,
      checks: [
        {
          type: 'assert',
          name: 'All 5 tables exist and meet minimum seed row counts',
          weight: 2,
          query: `SELECT (SELECT count(*) FROM warehouses) >= 2
             AND (SELECT count(*) FROM suppliers) >= 2
             AND (SELECT count(*) FROM items) >= 3
             AND (SELECT count(*) FROM stock_levels) >= 3
             AND (SELECT count(*) FROM stock_movements) >= 3`,
        },
        {
          type: 'assert',
          name: 'Duplicate warehouse code is rejected by UNIQUE constraint',
          weight: 1,
          query: `SELECT prj_rejects(format(
            'INSERT INTO warehouses (warehouse_id, code, city) VALUES (%s, %L, ''Test'')',
            (SELECT max(warehouse_id) + 100 FROM warehouses),
            (SELECT code FROM warehouses LIMIT 1)
          ))`,
        },
        {
          type: 'assert',
          name: 'Non-positive supplier lead_time_days is rejected',
          weight: 1,
          query: `SELECT prj_rejects(format(
            'INSERT INTO suppliers (supplier_id, name, country, lead_time_days) VALUES (%s, ''Bad'', ''DE'', 0)',
            (SELECT max(supplier_id) + 100 FROM suppliers)
          ))`,
        },
        {
          type: 'assert',
          name: 'Orphan item supplier_id and non-positive unit_cost are rejected',
          weight: 2,
          query: `SELECT prj_rejects(format(
            'INSERT INTO items (item_id, sku, name, category, supplier_id, reorder_point, unit_cost) VALUES (%s, ''ZZ-ORPHAN'', ''X'', ''Y'', %s, 5, 10.00)',
            (SELECT max(item_id) + 100 FROM items),
            (SELECT max(supplier_id) + 9999 FROM suppliers)
          )) AND prj_rejects(format(
            'INSERT INTO items (item_id, sku, name, category, supplier_id, reorder_point, unit_cost) VALUES (%s, ''ZZ-FREE'', ''X'', ''Y'', %s, 5, 0)',
            (SELECT max(item_id) + 101 FROM items),
            (SELECT min(supplier_id) FROM suppliers)
          ))`,
        },
        {
          type: 'assert',
          name: 'Negative stock_levels.on_hand is rejected',
          weight: 1,
          query: `SELECT prj_rejects(format(
            'UPDATE stock_levels SET on_hand = -1 WHERE warehouse_id = %s AND item_id = %s',
            (SELECT warehouse_id FROM stock_levels LIMIT 1),
            (SELECT item_id FROM stock_levels LIMIT 1)
          ))`,
        },
        {
          type: 'assert',
          name: 'Invalid movement_type and zero movement quantity are rejected',
          weight: 2,
          query: `SELECT prj_rejects(format(
            'INSERT INTO stock_movements (warehouse_id, item_id, movement_type, quantity) VALUES (%s, %s, ''lost'', 5)',
            (SELECT min(warehouse_id) FROM warehouses),
            (SELECT min(item_id) FROM items)
          )) AND prj_rejects(format(
            'INSERT INTO stock_movements (warehouse_id, item_id, movement_type, quantity) VALUES (%s, %s, ''receipt'', 0)',
            (SELECT min(warehouse_id) FROM warehouses),
            (SELECT min(item_id) FROM items)
          ))`,
        },
        {
          type: 'assert',
          name: 'v_reorder_alerts returns exact low-stock rows with positive shortage',
          weight: 3,
          query: `SELECT (SELECT count(*) FROM v_reorder_alerts) >= 1
             AND (SELECT count(*) FROM v_reorder_alerts) = (
               SELECT count(*) FROM stock_levels sl JOIN items i ON i.item_id = sl.item_id WHERE sl.on_hand < i.reorder_point
             )
             AND NOT EXISTS (
               SELECT 1 FROM v_reorder_alerts WHERE shortage <> reorder_point - on_hand OR shortage <= 0
             )
             AND EXISTS (
               SELECT 1 FROM stock_levels sl JOIN items i ON i.item_id = sl.item_id WHERE sl.on_hand >= i.reorder_point
             )`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 3. json-processing (Phase 2)                                           */
  /* ====================================================================== */
  {
    id: 'json-processing',
    title: 'Nested JSON Flattening, Validation & Dead-Letter Processor',
    level: 'beginner',
    phase: 2,
    tier: 'local',
    problem: `**Kestrel Goods** captures storefront checkout events as line-delimited JSON (\`.ndjson\`) webhook dumps. Each webhook is deeply nested — containing a \`customer\` object with an optional \`address.city\`, mixed ISO-8601 timestamps with timezone offsets (\`Z\` and \`+02:00\`), an optional \`discount_pct\`, and a variable-length \`items[]\` array of line items.

Downstream BI tools and SQL warehouses cannot cleanly query unvalidated nested JSON blobs, and malformed webhook lines (truncated JSON, missing \`order_id\`, empty \`items: []\`, or negative item prices) currently abort ad-hoc scripts mid-file. Your job is to build a **streaming JSON/NDJSON flattener and validator** that splits valid payloads into two normalized 1NF tabular datasets (\`orders.csv\` and \`order_items.csv\`) while routing every broken line to a \`dead_letter.ndjson\` quarantine file with its 1-based line number and failure reason.`,
    objectives: [
      'Stream NDJSON files line-by-line in O(1) memory while catching `json.JSONDecodeError` per record without aborting the batch',
      'Validate nested object shapes, optional keys, numeric bounds, and non-empty arrays cleanly with typed schemas',
      'Normalize timezone-aware ISO-8601 timestamps from arbitrary offsets into canonical UTC (`YYYY-MM-DDTHH:MM:SSZ`)',
      'Explode nested parent-child arrays into normalized 1NF relational tables (`orders` + `order_items`) with exact `Decimal` line and order totals',
      'Preserve malformed inputs in a structured dead-letter queue for engineering triage and replay',
    ],
    requirements: [
      'Stream input NDJSON line-by-line, ignoring empty/whitespace-only lines while preserving accurate 1-based source line numbers',
      'Capture malformed JSON syntax lines in `dead_letter.ndjson` without raising an unhandled exception',
      'Require `order_id` (non-empty string), `created_at` (valid timezone-aware ISO-8601 timestamp), `customer.id`, `customer.address.country`, and a non-empty `items` list',
      'Handle missing optional nested keys gracefully (`customer.address.city` defaults to `None`/empty string; missing `discount_pct` defaults to `0`)',
      'Validate every line item has a non-empty `sku`, integer `qty > 0`, and numeric `unit_price > 0`; if ANY line item in an order is invalid, quarantine the entire order so partial orders are never emitted',
      'Convert `created_at` to UTC formatted strictly as `YYYY-MM-DDTHH:MM:SSZ`',
      'Compute `line_total = qty * unit_price` and `order_total = sum(line_totals) * (1 - discount_pct / 100)` using `Decimal` quantized to 2 decimal places',
      'Emit flat `orders.csv` (1 row per valid order), `order_items.csv` (1 row per line item with 1-based `line_no`), and `dead_letter.ndjson` (`line_number`, `reason`, `raw`)',
    ],
    architecture: `flowchart LR
    ND["Storefront Webhooks<br/>data/webhooks.ndjson"] --> PARSE["Line-by-Line Parser<br/>JSONDecodeError trap"]
    PARSE -->|Malformed JSON| DLQ["Dead-Letter Queue<br/>out/dead_letter.ndjson"]
    PARSE -->|Parsed Dict| VAL["Schema & Timezone Validator<br/>UTC + Decimal math"]
    VAL -->|Schema / Item Violation| DLQ
    VAL -->|Valid Order| ORD["Parent Table<br/>out/orders.csv<br/>(1 row / order)"]
    VAL -->|Exploded items| ITM["Child Table<br/>out/order_items.csv<br/>(1 row / line_no)"]`,
    technologies: ['Python 3.12+', 'json / datetime / decimal', 'Pydantic v2 or dataclasses', 'uv', 'pytest', 'ruff'],
    starterFiles: {
      'README.md': `# Kestrel Goods — Nested JSON Flattener & Validator

Streams nested checkout webhook NDJSON files into normalized 1NF \`orders.csv\` and \`order_items.csv\` tables while isolating malformed records into \`dead_letter.ndjson\`.

## Setup

### macOS (Apple Silicon / Intel)
\`\`\`bash
brew install uv
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"
\`\`\`

### Linux
\`\`\`bash
curl -LsSf https://astral.sh/uv/install.sh | sh
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"
\`\`\`

## Quickstart
\`\`\`bash
make test
make run
\`\`\`

## Learner TODOs
- [ ] Document the nested webhook input schema and the flat 1NF output table schemas
- [ ] Explain why failing orders are quarantined atomically (no partial \`order_items\` written)
- [ ] Document how timezone-naive vs. timezone-aware timestamps are handled
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "json-processor"
version = "0.1.0"
description = "Nested JSON/NDJSON flattener and dead-letter validator"
requires-python = ">=3.12"
dependencies = [
  "pydantic>=2.7",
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
      Makefile: `.PHONY: setup run test lint clean

setup:
\tuv venv .venv && uv pip install --python .venv/bin/python -e ".[dev]"

run:
\t.venv/bin/python -m json_processor.flattener data/webhooks.ndjson out/

test:
\t.venv/bin/pytest -v

lint:
\t.venv/bin/ruff check src tests

clean:
\trm -rf out .pytest_cache
`,
      'data/webhooks.ndjson': `{"order_id":"o-101","created_at":"2026-11-01T09:15:00Z","customer":{"id":"c-1","address":{"country":"DE","city":"Berlin"}},"discount_pct":10,"items":[{"sku":"MUG-01","qty":2,"unit_price":9.5},{"sku":"TEE-02","qty":1,"unit_price":18.0}]}
{"order_id":"o-102","created_at":"2026-11-01T13:40:00+02:00","customer":{"id":"c-2","address":{"country":"FR"}},"items":[{"sku":"CAP-03","qty":3,"unit_price":12.0}]}
{"order_id":"o-103", broken json here
{"created_at":"2026-11-02T08:00:00Z","customer":{"id":"c-3","address":{"country":"ES","city":"Madrid"}},"items":[{"sku":"MUG-01","qty":1,"unit_price":9.5}]}
{"order_id":"o-104","created_at":"2026-11-02T08:05:00Z","customer":{"id":"c-1","address":{"country":"DE","city":"Berlin"}},"items":[]}
{"order_id":"o-105","created_at":"2026-11-02T09:00:00Z","customer":{"id":"c-4","address":{"country":"IT","city":"Milan"}},"items":[{"sku":"BAG-09","qty":1,"unit_price":-5.0}]}
{"order_id":"o-106","created_at":"2026-11-02T10:30:00-05:00","customer":{"id":"c-5","address":{"country":"US","city":"Austin"}},"discount_pct":0,"items":[{"sku":"PEN-04","qty":4,"unit_price":2.25}]}
`,
      'src/json_processor/__init__.py': `"""Nested webhook JSON flattener package."""
`,
      'src/json_processor/models.py': `"""Typed schemas for incoming nested webhooks (Pydantic v2)."""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel, Field


class Address(BaseModel):
    country: str = Field(min_length=2, max_length=2)
    city: Optional[str] = None


class Customer(BaseModel):
    id: str = Field(min_length=1)
    address: Address


class LineItem(BaseModel):
    sku: str = Field(min_length=1)
    qty: int = Field(gt=0)
    unit_price: Decimal = Field(gt=0)


class OrderWebhook(BaseModel):
    order_id: str = Field(min_length=1)
    created_at: datetime
    customer: Customer
    discount_pct: Decimal = Field(default=Decimal("0"), ge=0, le=100)
    items: list[LineItem] = Field(min_length=1)
    # TODO: add a field_validator ensuring created_at is timezone-aware (tzinfo is not None)
`,
      'src/json_processor/flattener.py': `"""Stream nested NDJSON webhooks into flat 1NF tables + dead-letter queue."""
from __future__ import annotations

import sys
from pathlib import Path


def to_utc_iso(raw_ts: str) -> str:
    """Parse a timezone-aware ISO-8601 string and format as YYYY-MM-DDTHH:MM:SSZ."""
    # TODO: parse ISO-8601 (handling trailing 'Z'), reject naive datetimes, convert to timezone.utc
    raise NotImplementedError("Implement to_utc_iso")


def process_ndjson(input_path: Path, output_dir: Path) -> dict[str, int]:
    """Flatten input_path into output_dir/{orders.csv, order_items.csv, dead_letter.ndjson}."""
    # TODO: stream line-by-line with enumerate(fh, start=1), validate, flatten, write atomically
    raise NotImplementedError("Implement process_ndjson")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("Usage: python -m json_processor.flattener <input.ndjson> <output_dir>", file=sys.stderr)
        raise SystemExit(2)
    summary = process_ndjson(Path(sys.argv[1]), Path(sys.argv[2]))
    print(summary)
`,
      'tests/test_flattener.py': `"""Starter tests for nested JSON flattening."""
from pathlib import Path

from json_processor.flattener import process_ndjson, to_utc_iso


def test_to_utc_iso_converts_offsets() -> None:
    assert to_utc_iso("2026-11-01T13:40:00+02:00") == "2026-11-01T11:40:00Z"
    assert to_utc_iso("2026-11-02T10:30:00-05:00") == "2026-11-02T15:30:00Z"


def test_process_ndjson_splits_valid_and_dead_letters(tmp_path: Path) -> None:
    src = Path("data/webhooks.ndjson")
    out = tmp_path / "out"
    summary = process_ndjson(src, out)
    assert summary["orders"] == 3
    assert summary["order_items"] == 4
    assert summary["dead_letters"] == 4
    # TODO: assert exact CSV headers, missing optional city handling, and dead_letter line_numbers
`,
    },
    tasks: [
      {
        title: 'Initialize the environment & inspect nested webhook traps',
        md: `Set up \`uv\` and install dependencies (\`pydantic\`, \`pytest\`, \`ruff\`). Read every line of \`data/webhooks.ndjson\` and classify which lines should succeed and which four lines must be quarantined (corrupted JSON, missing \`order_id\`, empty \`items\`, negative \`unit_price\`).`,
      },
      {
        title: 'Implement strict UTC timezone normalization',
        md: `In \`to_utc_iso\`, parse ISO-8601 strings via \`datetime.fromisoformat\`.

- Reject timezone-naive timestamps (\`dt.tzinfo is None\`) rather than silently guessing local server time — naive timestamps cause 1-to-12 hour daily revenue bucket shifts between developer laptops and UTC servers.
- Convert with \`.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")\`.`,
      },
      {
        title: 'Complete the Pydantic v2 (or stdlib) nested validator',
        md: `Finish \`src/json_processor/models.py\` with a timezone-awareness validator on \`created_at\`, uppercase normalization on \`customer.address.country\`, and strict bounds (\`qty > 0\`, \`unit_price > 0\`, \`0 <= discount_pct <= 100\`, \`len(items) >= 1\`).

Verify that missing optional \`customer.address.city\` maps cleanly to \`None\` rather than raising \`KeyError\`.`,
      },
      {
        title: 'Implement atomic order-level validation before exploding items',
        md: `Validate the **entire** order and **every** item inside \`items[]\` before emitting rows to either \`orders\` or \`order_items\`.

Why? If item #1 is written to \`order_items.csv\` and item #2 has \`unit_price: -5.0\`, you would corrupt referential integrity by leaving orphan line items without a parent order.`,
      },
      {
        title: 'Flatten parent-child records to 1NF with exact Decimal totals',
        md: `For every valid order:
- Assign 1-based \`line_no\` (\`1, 2, ...\`) for each item in \`items\`.
- Compute \`line_total = (Decimal(qty) * unit_price).quantize(Decimal("0.01"))\`.
- Compute \`subtotal = sum(line_totals)\` and \`order_total = (subtotal * (Decimal("100") - discount_pct) / Decimal("100")).quantize(Decimal("0.01"))\`.
- Emit one parent dict for \`orders.csv\` and \`len(items)\` child dicts for \`order_items.csv\`.`,
      },
      {
        title: 'Write structured dead-letter records preserving source line numbers',
        md: `For every failed line (whether \`JSONDecodeError\` or schema/domain error), append a JSON object to \`dead_letter.ndjson\`:

\`\`\`json
{"line_number": 3, "reason": "invalid_json: ...", "raw": "{...}"}
\`\`\`

Keeping the exact 1-based \`line_number\` and raw payload lets an engineer replay fixed records without re-scanning the entire source dump.`,
      },
      {
        title: 'Write CSV/NDJSON outputs atomically and add CLI summary',
        md: `Write \`orders.csv\`, \`order_items.csv\`, and \`dead_letter.ndjson\` via temporary files + \`os.replace\` so partial crashes never leave corrupt outputs. Print a concise JSON count summary to \`stdout\`.`,
      },
      {
        title: 'Test edge cases, timezone offsets, and dead-letter replayability',
        md: `Expand \`tests/test_flattener.py\` to assert:
- Timezone conversion across \`Z\`, positive offsets (\`+02:00\`), negative offsets (\`-05:00\`), and rejection of naive timestamps
- Partial-item failure guarantees zero orphan rows in \`order_items.csv\`
- Every line in \`dead_letter.ndjson\` is itself valid JSON containing \`line_number\`, \`reason\`, and \`raw\`

Run \`make test && make lint\` and fill in the learner TODOs in \`README.md\`.`,
      },
    ],
    testing: [
      'Parametrized tests for UTC timestamp normalization (Z, +HH:MM, -HH:MM, naive rejection)',
      'Test confirming missing optional nested keys (`customer.address.city`, `discount_pct`) succeed cleanly',
      'Atomic quarantine test verifying an order with one valid item and one negative-price item emits ZERO rows to `order_items.csv`',
      'Financial accuracy test verifying `Decimal` discount math matches exact cents (no float drift)',
      'Dead-letter format test verifying every line in `dead_letter.ndjson` parses as valid JSON with accurate 1-based `line_number`',
      '`ruff check src tests` passes cleanly',
    ],
    expectedOutputs: [
      '`out/orders.csv` — 1NF parent table with UTC timestamps, normalized country, nullable city, `item_count`, and 2-decimal `order_total`',
      '`out/order_items.csv` — 1NF child table keyed by `(order_id, line_no)` with `sku`, `qty`, `unit_price`, and `line_total`',
      '`out/dead_letter.ndjson` — structured JSON quarantine file with `line_number`, `reason`, and `raw` payload',
      'Passing `pytest -v` test suite and clean `ruff` report',
      'Completed `README.md` with schema contract and atomicity explanation',
    ],
    rubric: [
      { criterion: 'Streaming NDJSON parser handles malformed JSON lines without aborting the batch', points: 15 },
      { criterion: 'Nested schema validation enforces required fields, positive item bounds, and optional field defaults', points: 20 },
      { criterion: 'Timezone normalization accurately converts offset timestamps to UTC and rejects naive timestamps', points: 15 },
      { criterion: 'Parent-child flattening produces clean 1NF orders and order_items with exact Decimal math and zero orphans', points: 15 },
      { criterion: 'Dead-letter queue preserves 1-based line numbers, clear reasons, and raw payloads', points: 15 },
      { criterion: 'Automated pytest suite and ruff linting verify all valid and malformed cases', points: 10 },
      { criterion: 'README documents input/output contracts, atomicity guarantee, and setup for macOS & Linux', points: 10 },
    ],
    stretch: [
      'Support writing outputs directly to Apache Parquet using DuckDB or PyArrow in addition to CSV, and compare file sizes on 50,000 synthetic webhooks',
      'Handle nested `promotions[]` arrays (many-to-many) by emitting a third bridge table `order_promotions.csv`',
      'Add a `--replay-dlq` CLI subcommand that re-processes a patched `dead_letter.ndjson` file after an upstream bug fix',
      'Emit schema-drift telemetry when previously unseen top-level keys appear in incoming webhooks',
    ],
    hardware: 'Line-by-line streaming NDJSON uses < 60 MB RAM on both the MacBook Air M5 (16 GB) and the 8 GB Ryzen 3 3250U Linux laptop. Pydantic v2 Rust core validates tens of thousands of records per second with minimal CPU overhead.',
    autograde: {
      kind: 'python',
      id: 'prj-json-processing-check',
      title: 'Nested NDJSON Flattener & Dead-Letter Validator',
      difficulty: 'beginner',
      tags: ['python-json', 'ndjson', 'flattening', 'timezones', 'dead-letter'],
      xp: 140,
      files: {
        'data/webhooks.ndjson': [
          '{"order_id":"o-101","created_at":"2026-11-01T09:15:00Z","customer":{"id":"c-1","address":{"country":"de","city":"Berlin"}},"discount_pct":10,"items":[{"sku":"MUG-01","qty":2,"unit_price":9.5},{"sku":"TEE-02","qty":1,"unit_price":18.0}]}',
          '{"order_id":"o-102","created_at":"2026-11-01T13:40:00+02:00","customer":{"id":"c-2","address":{"country":"FR"}},"items":[{"sku":"CAP-03","qty":3,"unit_price":12.0}]}',
          '{"order_id":"o-103", not valid json',
          '{"created_at":"2026-11-02T08:00:00Z","customer":{"id":"c-3","address":{"country":"ES","city":"Madrid"}},"items":[{"sku":"MUG-01","qty":1,"unit_price":9.5}]}',
          '{"order_id":"o-104","created_at":"2026-11-02T08:05:00Z","customer":{"id":"c-1","address":{"country":"DE","city":"Berlin"}},"items":[]}',
          '{"order_id":"o-105","created_at":"2026-11-02T09:00:00Z","customer":{"id":"c-4","address":{"country":"IT","city":"Milan"}},"items":[{"sku":"BAG-09","qty":1,"unit_price":10.0},{"sku":"BAD-01","qty":1,"unit_price":-5.0}]}',
          '{"order_id":"o-106","created_at":"2026-11-02T10:30:00-05:00","customer":{"id":"c-5","address":{"country":"us","city":"Austin"}},"discount_pct":0,"items":[{"sku":"PEN-04","qty":4,"unit_price":2.25}]}',
        ].join('\n') + '\n',
      },
      prompt: `Implement \`process_webhooks(input_path: str) -> tuple[list[dict], list[dict], list[dict]]\` using only the Python standard library to parse and flatten \`data/webhooks.ndjson\`.

Return \`(orders, order_items, dead_letters)\` following these rules:
1. Read \`input_path\` line-by-line tracking 1-based \`line_number\`.
2. Any line with invalid JSON, missing/empty \`order_id\`, missing/naive/invalid \`created_at\`, missing \`customer.id\` or 2-letter \`customer.address.country\`, empty/missing \`items\`, or any item with \`qty <= 0\`, \`unit_price <= 0\`, or empty \`sku\` must be quarantined as a whole (emit **zero** rows for that order in \`orders\` or \`order_items\`).
3. Each valid entry in \`orders\` has keys:
   \`order_id\`, \`created_at_utc\` (\`YYYY-MM-DDTHH:MM:SSZ\`), \`customer_id\`, \`country\` (uppercase), \`city\` (\`None\` if absent), \`item_count\` (int), \`order_total\` (2-decimal string after applying optional \`discount_pct\`, default \`0\`).
4. Each valid entry in \`order_items\` has keys:
   \`order_id\`, \`line_no\` (1-based int), \`sku\`, \`qty\` (int), \`unit_price\` (2-decimal string), \`line_total\` (2-decimal string).
5. Each entry in \`dead_letters\` has keys:
   \`line_number\` (1-based int), \`reason\` (non-empty str), \`raw\` (original stripped line).`,
      starter: `import json
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation


def process_webhooks(input_path: str) -> tuple[list[dict], list[dict], list[dict]]:
    # TODO: stream NDJSON lines, validate nested schema & UTC timestamps,
    # flatten valid orders & line items, and quarantine invalid lines.
    return [], [], []
`,
      hints: [
        'Wrap `json.loads(raw)` in `try / except json.JSONDecodeError` and append to `dead_letters` on failure.',
        'Parse `created_at` with `datetime.fromisoformat(ts.replace("Z", "+00:00"))`, check `dt.tzinfo is not None`, then format `dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")`.',
        'Build a temporary `pending_items` list while validating all items of an order; only extend `orders` and `order_items` after every item passes.',
        'Convert prices with `Decimal(str(val))` (not `Decimal(val)` on a float!) and quantize totals with `Decimal("0.01")`.',
      ],
      solution: `import json
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation

TWO_DP = Decimal("0.01")


def _to_utc(raw_ts: object) -> str | None:
    if not isinstance(raw_ts, str) or not raw_ts.strip():
        return None
    try:
        dt = datetime.fromisoformat(raw_ts.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        return None
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _to_decimal(val: object) -> Decimal | None:
    if isinstance(val, bool) or val is None:
        return None
    try:
        d = Decimal(str(val))
    except InvalidOperation:
        return None
    return d if d.is_finite() else None


def process_webhooks(input_path: str) -> tuple[list[dict], list[dict], list[dict]]:
    orders: list[dict] = []
    order_items: list[dict] = []
    dead_letters: list[dict] = []

    with open(input_path, encoding="utf-8") as fh:
        for line_no, raw_line in enumerate(fh, start=1):
            raw = raw_line.strip()
            if not raw:
                continue
            try:
                rec = json.loads(raw)
            except json.JSONDecodeError as exc:
                dead_letters.append({"line_number": line_no, "reason": f"invalid_json: {exc.msg}", "raw": raw})
                continue

            if not isinstance(rec, dict):
                dead_letters.append({"line_number": line_no, "reason": "payload_not_object", "raw": raw})
                continue

            order_id = rec.get("order_id")
            if not isinstance(order_id, str) or not order_id.strip():
                dead_letters.append({"line_number": line_no, "reason": "missing_order_id", "raw": raw})
                continue
            order_id = order_id.strip()

            created_utc = _to_utc(rec.get("created_at"))
            if created_utc is None:
                dead_letters.append({"line_number": line_no, "reason": "invalid_timestamp", "raw": raw})
                continue

            customer = rec.get("customer")
            address = customer.get("address") if isinstance(customer, dict) else None
            customer_id = customer.get("id") if isinstance(customer, dict) else None
            country = address.get("country") if isinstance(address, dict) else None
            city = address.get("city") if isinstance(address, dict) else None

            if not isinstance(customer_id, str) or not customer_id.strip():
                dead_letters.append({"line_number": line_no, "reason": "missing_customer_id", "raw": raw})
                continue
            if not isinstance(country, str) or len(country.strip()) != 2 or not country.strip().isalpha():
                dead_letters.append({"line_number": line_no, "reason": "invalid_country", "raw": raw})
                continue

            discount_pct = _to_decimal(rec.get("discount_pct", 0))
            if discount_pct is None or discount_pct < 0 or discount_pct > 100:
                dead_letters.append({"line_number": line_no, "reason": "invalid_discount", "raw": raw})
                continue

            items = rec.get("items")
            if not isinstance(items, list) or len(items) == 0:
                dead_letters.append({"line_number": line_no, "reason": "empty_items", "raw": raw})
                continue

            pending_items: list[dict] = []
            subtotal = Decimal("0")
            item_error: str | None = None
            for idx, item in enumerate(items, start=1):
                if not isinstance(item, dict):
                    item_error = "item_not_object"
                    break
                sku = item.get("sku")
                qty = item.get("qty")
                price = _to_decimal(item.get("unit_price"))
                if not isinstance(sku, str) or not sku.strip():
                    item_error = "missing_sku"
                    break
                if isinstance(qty, bool) or not isinstance(qty, int) or qty <= 0:
                    item_error = "invalid_qty"
                    break
                if price is None or price <= 0:
                    item_error = "invalid_unit_price"
                    break
                line_total = (Decimal(qty) * price).quantize(TWO_DP)
                subtotal += line_total
                pending_items.append({
                    "order_id": order_id,
                    "line_no": idx,
                    "sku": sku.strip(),
                    "qty": qty,
                    "unit_price": f"{price.quantize(TWO_DP):.2f}",
                    "line_total": f"{line_total:.2f}",
                })

            if item_error is not None:
                dead_letters.append({"line_number": line_no, "reason": item_error, "raw": raw})
                continue

            order_total = (subtotal * (Decimal("100") - discount_pct) / Decimal("100")).quantize(TWO_DP)
            orders.append({
                "order_id": order_id,
                "created_at_utc": created_utc,
                "customer_id": customer_id.strip(),
                "country": country.strip().upper(),
                "city": city.strip() if isinstance(city, str) and city.strip() else None,
                "item_count": len(pending_items),
                "order_total": f"{order_total:.2f}",
            })
            order_items.extend(pending_items)

    return orders, order_items, dead_letters
`,
      solutionExplanation: `Each NDJSON line is parsed independently so syntax corruption on line 3 cannot abort lines 4–7. Timezone offsets (\`+02:00\`, \`-05:00\`) are normalized to UTC while naive timestamps are rejected. Validating all \`items\` into a temporary \`pending_items\` buffer before appending guarantees order-level atomicity: order \`o-105\` has a negative second item, so even its valid first item is excluded from \`order_items\`.`,
      tests: [
        {
          name: 'Produces exact counts for orders, line items, and dead letters',
          weight: 2,
          code: `orders, items, dlq = process_webhooks("data/webhooks.ndjson")
assert len(orders) == 3, f"Expected 3 valid orders, got {len(orders)}"
assert len(items) == 4, f"Expected 4 valid line items, got {len(items)}"
assert len(dlq) == 4, f"Expected 4 dead-letter records, got {len(dlq)}"`,
        },
        {
          name: 'Normalizes UTC timestamps, country casing, optional city, and Decimal totals',
          weight: 3,
          code: `orders, items, dlq = process_webhooks("data/webhooks.ndjson")
by_id = {o["order_id"]: o for o in orders}
assert by_id["o-101"] == {
    "order_id": "o-101",
    "created_at_utc": "2026-11-01T09:15:00Z",
    "customer_id": "c-1",
    "country": "DE",
    "city": "Berlin",
    "item_count": 2,
    "order_total": "33.30",
}, f"Unexpected o-101: {by_id.get('o-101')}"
assert by_id["o-102"] == {
    "order_id": "o-102",
    "created_at_utc": "2026-11-01T11:40:00Z",
    "customer_id": "c-2",
    "country": "FR",
    "city": None,
    "item_count": 1,
    "order_total": "36.00",
}, f"Unexpected o-102: {by_id.get('o-102')}"
assert by_id["o-106"]["created_at_utc"] == "2026-11-02T15:30:00Z"
assert by_id["o-106"]["country"] == "US"
assert by_id["o-106"]["order_total"] == "9.00"`,
        },
        {
          name: 'Explodes line items with 1-based line_no and excludes partially invalid orders',
          weight: 3,
          code: `orders, items, dlq = process_webhooks("data/webhooks.ndjson")
assert all(i["order_id"] != "o-105" for i in items), "o-105 had an invalid item and must emit zero orphan line items"
o101_items = [i for i in items if i["order_id"] == "o-101"]
assert o101_items == [
    {"order_id": "o-101", "line_no": 1, "sku": "MUG-01", "qty": 2, "unit_price": "9.50", "line_total": "19.00"},
    {"order_id": "o-101", "line_no": 2, "sku": "TEE-02", "qty": 1, "unit_price": "18.00", "line_total": "18.00"},
], f"Unexpected o-101 line items: {o101_items}"`,
        },
        {
          name: 'Records accurate 1-based line numbers and reasons in dead_letters',
          weight: 2,
          code: `orders, items, dlq = process_webhooks("data/webhooks.ndjson")
line_nums = [d["line_number"] for d in dlq]
assert line_nums == [3, 4, 5, 6], f"Expected dead-letter line numbers [3, 4, 5, 6], got {line_nums}"
assert all(isinstance(d["reason"], str) and d["reason"].strip() for d in dlq), "Every dead letter needs a reason"
assert all(isinstance(d["raw"], str) and len(d["raw"]) > 0 for d in dlq), "Every dead letter must preserve raw text"`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 4. api-extraction (Phase 2)                                            */
  /* ====================================================================== */
  {
    id: 'api-extraction',
    title: 'Resilient Paginated REST API Extractor',
    level: 'beginner',
    phase: 2,
    tier: 'local',
    problem: `**Kestrel Goods** pulls daily parcel-tracking events from an external carrier REST API. In production, external APIs never behave like clean one-page tutorials:

- Responses are split across **cursor-paginated** pages (\`next_cursor\`)
- Rate limiters return HTTP **\`429 Too Many Requests\`** with a \`Retry-After\` header
- Upstream gateways intermittently return **\`502\` / \`503\` / \`504\`** transient outages
- Live updates during pagination cause the same \`event_id\` to appear on two consecutive pages with a newer \`updated_at\` timestamp

Your job is to build a **resilient, testable Python API extractor** that runs deterministically offline against provided mock API responses (simulating \`429\`, \`503\`, \`404\`, and cross-page duplicates) AND includes an optional \`--mode live\` flag to extract real data locally from a free, zero-auth public API (**Open-Meteo**).`,
    objectives: [
      'Decouple HTTP transport from extraction logic via dependency injection so API extractors are 100% unit-testable offline',
      'Classify HTTP status codes accurately: retry transient errors (`429`, `5xx`) while failing fast on permanent client errors (`400`, `401`, `403`, `404`)',
      'Implement exponential backoff with `Retry-After` header precedence and bounded `max_retries`',
      'Traverse cursor-paginated APIs safely with infinite-loop cycle guards and cross-page deduplication keeping the latest `updated_at`',
      'Write extracted records to NDJSON along with an extraction manifest (pages fetched, retries performed, deduplicated count)',
    ],
    requirements: [
      'Accept an injectable client object implementing `.get(url, params=..., timeout=...)` and an injectable `sleep_fn` so tests run in milliseconds without network calls or real sleeps',
      'Honor `Retry-After` numeric header on HTTP `429` responses; otherwise compute exponential backoff `base_delay * (2 ** attempt)` for transient `429`/`500`/`502`/`503`/`504` responses',
      'Fail fast with zero retries on permanent `4xx` errors (`400`, `401`, `403`, `404`) by raising a descriptive exception',
      'Raise an exception if `max_retries` is exhausted on persistent transient failures',
      'Guard cursor pagination against accidental duplicate cursor loops (`seen_cursors` set) and stop cleanly when `next_cursor` is `None` or empty',
      'Deduplicate records across pages by `event_id`, retaining the version with the lexicographically/chronologically latest `updated_at` UTC timestamp',
      'Support `--mode mock` (default, reads local `fixtures/` pages with simulated faults) and optional `--mode live` locally calling the free, zero-auth Open-Meteo API over HTTPS with explicit timeouts',
      'Persist clean deduplicated records to `out/events.ndjson` and write a JSON run manifest to `out/manifest.json`',
    ],
    architecture: `flowchart TD
    CLI["CLI Entrypoint<br/>(--mode mock | --mode live)"] --> CLIENT{"Injected HTTP Client<br/>MockCarrierClient / httpx"}
    CLIENT --> RETRY["Retry Wrapper<br/>429 Retry-After / 5xx Backoff<br/>Fail-fast on 4xx"]
    RETRY --> PAGE["Cursor Paginator<br/>next_cursor + cycle guard"]
    PAGE -->|More pages| RETRY
    PAGE -->|Done| DEDUP["Cross-Page Deduplicator<br/>Keep latest updated_at per event_id"]
    DEDUP --> OUT["NDJSON Output<br/>out/events.ndjson"]
    DEDUP --> MAN["Run Manifest<br/>out/manifest.json"]`,
    technologies: ['Python 3.12+', 'httpx', 'json / pathlib', 'uv', 'pytest', 'ruff'],
    starterFiles: {
      'README.md': `# Kestrel Goods — Resilient REST API Extractor

Cursor-paginated REST API extractor with \`429 Retry-After\` handling, exponential backoff, fail-fast \`4xx\` detection, and cross-page deduplication. Runs offline against local mock fixtures by default and supports an optional live public API run locally.

## Setup

### macOS (Apple Silicon / Intel)
\`\`\`bash
brew install uv
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"
\`\`\`

### Linux
\`\`\`bash
curl -LsSf https://astral.sh/uv/install.sh | sh
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"
\`\`\`

## Quickstart
\`\`\`bash
# Offline deterministic mock mode (default — zero network needed)
make run-mock

# Optional local real public API run (Open-Meteo, free, no API key required)
make run-live

# Unit tests
make test
\`\`\`

## Learner TODOs
- [ ] Explain why \`400\`/\`404\` must NOT be retried while \`429\`/\`503\` should be retried with backoff
- [ ] Explain why cursor pagination can return duplicate rows across pages and how your deduplicator resolves conflicts
- [ ] Document the manifest fields emitted after an extraction run
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "api-extractor"
version = "0.1.0"
description = "Resilient paginated REST API extractor with mock and optional live modes"
requires-python = ">=3.12"
dependencies = [
  "httpx>=0.27",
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
      Makefile: `.PHONY: setup run-mock run-live test lint clean

setup:
\tuv venv .venv && uv pip install --python .venv/bin/python -e ".[dev]"

run-mock:
\t.venv/bin/python -m api_extractor.cli --mode mock --output out/events.ndjson

run-live:
\t.venv/bin/python -m api_extractor.cli --mode live --output out/weather_live.ndjson

test:
\t.venv/bin/pytest -v

lint:
\t.venv/bin/ruff check src tests

clean:
\trm -rf out .pytest_cache
`,
      'fixtures/page_start.json': `{
  "data": [
    {"event_id": "evt-001", "shipment_id": "SHP-10", "status": "picked_up", "updated_at": "2026-11-01T08:00:00Z"},
    {"event_id": "evt-002", "shipment_id": "SHP-11", "status": "in_transit", "updated_at": "2026-11-01T08:15:00Z"}
  ],
  "next_cursor": "c2"
}
`,
      'fixtures/page_c2.json': `{
  "data": [
    {"event_id": "evt-002", "shipment_id": "SHP-11", "status": "delivered", "updated_at": "2026-11-01T09:05:00Z"},
    {"event_id": "evt-003", "shipment_id": "SHP-12", "status": "in_transit", "updated_at": "2026-11-01T09:20:00Z"}
  ],
  "next_cursor": "c3"
}
`,
      'fixtures/page_c3.json': `{
  "data": [
    {"event_id": "evt-004", "shipment_id": "SHP-13", "status": "delivered", "updated_at": "2026-11-01T10:00:00Z"}
  ],
  "next_cursor": null
}
`,
      'src/api_extractor/__init__.py': `"""Resilient API extractor package."""
`,
      'src/api_extractor/mock_client.py': `"""Deterministic offline mock HTTP client simulating 429, 503, and cursor pagination."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class MockResponse:
    status_code: int
    _payload: dict[str, Any]
    headers: dict[str, str] = field(default_factory=dict)

    def json(self) -> dict[str, Any]:
        return self._payload


class MockCarrierClient:
    """Serves JSON pages from fixtures/ while injecting deterministic transient faults."""

    def __init__(self, fixtures_dir: Path, inject_faults: bool = True) -> None:
        self.fixtures_dir = fixtures_dir
        self.inject_faults = inject_faults
        self.calls: list[dict[str, Any]] = []
        self._attempts: dict[str, int] = {}

    def get(self, url: str, params: dict[str, Any] | None = None, timeout: float = 10.0) -> MockResponse:
        params = dict(params or {})
        cursor = str(params.get("cursor") or "start")
        self.calls.append({"url": url, "params": params, "timeout": timeout})
        self._attempts[cursor] = self._attempts.get(cursor, 0) + 1

        if self.inject_faults and cursor == "start" and self._attempts[cursor] == 1:
            return MockResponse(429, {"error": "rate_limited"}, headers={"Retry-After": "2"})
        if self.inject_faults and cursor == "c2" and self._attempts[cursor] == 1:
            return MockResponse(503, {"error": "upstream_maintenance"})

        page_path = self.fixtures_dir / f"page_{cursor}.json"
        if not page_path.exists():
            return MockResponse(404, {"error": f"cursor not found: {cursor}"})
        return MockResponse(200, json.loads(page_path.read_text(encoding="utf-8")))
`,
      'src/api_extractor/extractor.py': `"""Core retry, pagination, and cross-page deduplication logic."""
from __future__ import annotations

import time
from typing import Any, Callable

RETRYABLE_STATUS_CODES = frozenset({429, 500, 502, 503, 504})


def fetch_page(
    client: Any,
    url: str,
    cursor: str | None = None,
    *,
    max_retries: int = 3,
    base_delay: float = 1.0,
    timeout: float = 10.0,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> dict[str, Any]:
    """Fetch a single cursor page with Retry-After support and exponential backoff."""
    # TODO: call client.get(url, params=..., timeout=timeout); retry RETRYABLE_STATUS_CODES up to max_retries,
    # fail fast on non-retryable 4xx, and raise RuntimeError if retries are exhausted.
    raise NotImplementedError("Implement fetch_page")


def extract_all_events(
    client: Any,
    url: str,
    *,
    max_retries: int = 3,
    base_delay: float = 1.0,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> list[dict[str, Any]]:
    """Walk all cursor pages and deduplicate events by event_id keeping latest updated_at."""
    # TODO: follow next_cursor with cycle guard, deduplicate by event_id keeping latest updated_at
    raise NotImplementedError("Implement extract_all_events")
`,
      'src/api_extractor/cli.py': `"""CLI supporting offline --mode mock and optional local --mode live (Open-Meteo)."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from api_extractor.extractor import extract_all_events
from api_extractor.mock_client import MockCarrierClient


def run_live_open_meteo(output_path: Path) -> int:
    """Optional real public API call (free, no key required) for local terminal practice."""
    import httpx

    url = "https://api.open-meteo.com/v1/forecast"
    params = {"latitude": 52.52, "longitude": 13.41, "hourly": "temperature_2m", "forecast_days": 1}
    with httpx.Client(timeout=10.0) as client:
        resp = client.get(url, params=params)
        resp.raise_for_status()
        payload = resp.json()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    hours = payload.get("hourly", {})
    rows = [
        {"time": t, "temperature_2m": temp}
        for t, temp in zip(hours.get("time", []), hours.get("temperature_2m", []))
    ]
    output_path.write_text("\\n".join(json.dumps(r) for r in rows) + "\\n", encoding="utf-8")
    print(f"Wrote {len(rows)} live hourly weather records to {output_path}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract paginated events from mock or live API.")
    parser.add_argument("--mode", choices=["mock", "live"], default="mock")
    parser.add_argument("--output", type=Path, default=Path("out/events.ndjson"))
    args = parser.parse_args()

    if args.mode == "live":
        return run_live_open_meteo(args.output)

    client = MockCarrierClient(Path("fixtures"), inject_faults=True)
    events = extract_all_events(client, "https://api.kestrel.example/v1/events", sleep_fn=lambda _: None)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text("\\n".join(json.dumps(e) for e in events) + "\\n", encoding="utf-8")
    print(f"Extracted {len(events)} deduplicated events across {len(client.calls)} HTTP calls")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`,
      'tests/test_extractor.py': `"""Starter tests for paginated API extractor."""
from pathlib import Path

from api_extractor.extractor import extract_all_events
from api_extractor.mock_client import MockCarrierClient


def test_extract_all_events_retries_and_deduplicates() -> None:
    sleeps: list[float] = []
    client = MockCarrierClient(Path("fixtures"), inject_faults=True)
    events = extract_all_events(
        client,
        "https://api.kestrel.example/v1/events",
        max_retries=3,
        base_delay=1.0,
        sleep_fn=sleeps.append,
    )
    assert len(events) == 4
    assert sleeps == [2.0, 1.0]
    by_id = {e["event_id"]: e for e in events}
    assert by_id["evt-002"]["status"] == "delivered"
    # TODO: add tests for fail-fast 404, exhausted retries on persistent 503, and cursor cycle guard
`,
    },
    tasks: [
      {
        title: 'Set up the extractor environment & inspect mock fixtures',
        md: `Create your \`uv\` virtual environment and install \`httpx\`, \`pytest\`, and \`ruff\`. Inspect \`fixtures/page_start.json\`, \`page_c2.json\`, and \`page_c3.json\`: notice that \`evt-002\` appears on both \`page_start\` (\`in_transit\`) and \`page_c2\` (\`delivered\` with a later \`updated_at\`).`,
      },
      {
        title: 'Study the injectable MockCarrierClient contract',
        md: `Read \`src/api_extractor/mock_client.py\`. Because \`extract_all_events\` accepts any object with a \`.get(url, params=..., timeout=...)\` method and an injectable \`sleep_fn\`, you can test rate limits, server outages, and backoff math deterministically in under 50 ms with zero network flakiness.`,
      },
      {
        title: 'Implement HTTP status classification (retryable vs. fatal)',
        md: `In \`fetch_page\`, check \`resp.status_code\`:
- \`200\`: return \`resp.json()\` immediately.
- \`429, 500, 502, 503, 504\`: transient — eligible for retry up to \`max_retries\`.
- Any other \`4xx\` (e.g. \`400\`, \`401\`, \`403\`, \`404\`): permanent client error — raise \`RuntimeError\` immediately with **zero** retries and **zero** sleeps.`,
      },
      {
        title: 'Implement Retry-After precedence & exponential backoff',
        md: `When retrying attempt \`attempt\` (0-indexed: \`0, 1, ..., max_retries - 1\`):
- Check \`resp.headers.get("Retry-After")\` (case-insensitive header lookup is even better!). If present and parseable as a positive float, wait \`float(retry_after)\`.
- Otherwise wait \`base_delay * (2 ** attempt)\`.
- Call \`sleep_fn(delay)\` before the next request, and raise \`RuntimeError\` if all \`max_retries\` retries fail.`,
      },
      {
        title: 'Implement cursor pagination with a cycle guard',
        md: `In \`extract_all_events\`:
- Start with \`cursor = None\` (do not send \`cursor\` query param on the first request, or omit when \`None\`).
- Track \`seen_cursors: set[str]\`; if the API ever returns a \`next_cursor\` you already visited, raise \`RuntimeError("Cursor cycle detected")\` instead of looping forever.
- Stop cleanly when \`next_cursor\` is \`None\` or \`""\`.`,
      },
      {
        title: 'Deduplicate overlapping cross-page records deterministically',
        md: `Store records in \`by_id: dict[str, dict]\` keyed by \`event_id\`.
- If \`event_id\` is already present, replace it **only** when \`record["updated_at"] >= existing["updated_at"]\` (comparing ISO-8601 UTC strings or parsed datetimes).
- Return the deduplicated records sorted deterministically by \`event_id\`.`,
      },
      {
        title: 'Write NDJSON output + extraction manifest & try optional live mode',
        md: `Extend \`cli.py\` to also emit \`out/manifest.json\` recording \`pages_fetched\`, \`http_calls\`, \`raw_records\`, \`unique_records\`, and \`duplicates_resolved\`.

Run \`make run-mock\` first. Optionally, when online on your Mac or Linux laptop, run \`make run-live\` to verify real HTTPS extraction against Open-Meteo (free, no credentials required).`,
      },
      {
        title: 'Complete unit tests for all failure modes & lint',
        md: `Add unit tests in \`tests/test_extractor.py\` for:
- \`429\` honoring \`Retry-After\` header
- \`503\` exponential backoff sequence (\`1.0, 2.0, 4.0\`) and raising when exhausted
- Permanent \`404\` failing fast with \`len(client.calls) == 1\` and \`sleeps == []\`
- Cursor cycle detection raising \`RuntimeError\`
- Stale duplicate on a later page NOT overwriting a newer \`updated_at\`

Run \`make test && make lint\` and complete \`README.md\`.`,
      },
    ],
    testing: [
      'Test verifying `429` honors `Retry-After` header value via injected `sleep_fn`',
      'Test verifying `503` retries with exponential backoff `base_delay * (2 ** attempt)` and raises when `max_retries` is exhausted',
      'Test verifying permanent `404`/`400` fails fast on the first attempt with zero sleeps',
      'Test verifying cursor cycle detection prevents infinite pagination loops',
      'Test verifying cross-page deduplication keeps the newer `updated_at` even if a stale duplicate appears later',
      'All tests run completely offline in < 1 second with `ruff check` passing',
    ],
    expectedOutputs: [
      '`out/events.ndjson` containing 4 deduplicated carrier tracking events with `evt-002` at `delivered`',
      '`out/manifest.json` summarizing HTTP attempts, pages traversed, and duplicates resolved',
      'Optional `out/weather_live.ndjson` when testing `--mode live` against Open-Meteo locally',
      'Comprehensive offline `pytest` suite covering retry, backoff, fail-fast, cycle guard, and deduplication',
      'Updated `README.md` documenting retry policy and pagination conflict resolution',
    ],
    rubric: [
      { criterion: 'HTTP transport is cleanly injected and testable without live network calls', points: 20 },
      { criterion: 'Retry logic honors 429 Retry-After, applies exponential backoff on 5xx, and fails fast on 4xx', points: 20 },
      { criterion: 'Cursor pagination traverses all pages cleanly and guards against cursor cycles', points: 15 },
      { criterion: 'Cross-page deduplication keeps the latest updated_at timestamp deterministically', points: 15 },
      { criterion: 'CLI writes clean NDJSON output, manifest metrics, and supports mock + optional live modes', points: 10 },
      { criterion: 'Automated pytest suite covers every transient and permanent failure path', points: 10 },
      { criterion: 'README documents retry trade-offs, pagination hazards, and cross-OS setup', points: 10 },
    ],
    stretch: [
      'Add full jitter (`random.uniform(0, delay)`) to exponential backoff (with injectable RNG for deterministic testing) to prevent thundering-herd storms',
      'Persist the last processed `next_cursor` to a checkpoint JSON file so a crashed 500-page extraction resumes mid-stream',
      'Add rate-limit budgeting (token bucket limiting to N requests/second) across concurrent pages',
      'Validate every extracted event payload against a Pydantic v2 model before writing to NDJSON',
    ],
    hardware: 'Uses < 60 MB RAM on both the MacBook Air M5 (16 GB) and 8 GB Ryzen 3 3250U Linux laptop. Default `--mode mock` requires zero network access and runs offline anywhere.',
    autograde: {
      kind: 'python',
      id: 'prj-api-extraction-check',
      title: 'Paginated API Extractor with Backoff, Retry-After & Dedup',
      difficulty: 'beginner',
      tags: ['python-apis', 'pagination', 'retries', 'backoff', 'deduplication'],
      xp: 150,
      files: {
        'api/page_start.json': JSON.stringify({
          data: [
            { event_id: 'evt-001', shipment_id: 'SHP-10', status: 'picked_up', updated_at: '2026-11-01T08:00:00Z' },
            { event_id: 'evt-002', shipment_id: 'SHP-11', status: 'in_transit', updated_at: '2026-11-01T08:15:00Z' },
          ],
          next_cursor: 'c2',
        }),
        'api/page_c2.json': JSON.stringify({
          data: [
            { event_id: 'evt-002', shipment_id: 'SHP-11', status: 'delivered', updated_at: '2026-11-01T09:05:00Z' },
            { event_id: 'evt-003', shipment_id: 'SHP-12', status: 'in_transit', updated_at: '2026-11-01T09:20:00Z' },
          ],
          next_cursor: 'c3',
        }),
        'api/page_c3.json': JSON.stringify({
          data: [
            { event_id: 'evt-004', shipment_id: 'SHP-13', status: 'delivered', updated_at: '2026-11-01T10:00:00Z' },
            { event_id: 'evt-001', shipment_id: 'SHP-10', status: 'label_created', updated_at: '2026-11-01T07:30:00Z' },
          ],
          next_cursor: null,
        }),
      },
      prompt: `Implement \`fetch_page\` and \`extract_all_events\` against the provided offline \`MockCarrierClient\` (which serves \`api/page_*.json\` and simulates \`429\` and \`503\` faults — remember browser exercises block real network calls).

**Requirements:**
1. \`fetch_page(client, url, cursor=None, max_retries=3, base_delay=1.0, sleep_fn=lambda _: None) -> dict\`:
   - Call \`client.get(url, params={"cursor": cursor} if cursor else {})\`.
   - On \`200\`, return \`resp.json()\`.
   - On retryable status codes \`{429, 500, 502, 503, 504}\`, retry up to \`max_retries\` times. For each retry, sleep \`float(Retry-After)\` if present on a \`429\` response, otherwise \`base_delay * (2 ** attempt)\` (with 0-based \`attempt\`). Raise \`RuntimeError\` if still failing after \`max_retries\` retries.
   - On any other status code (e.g. \`400\`, \`404\`), fail fast immediately raising \`RuntimeError\` without retrying or sleeping.
2. \`extract_all_events(client, url="https://api.kestrel.example/v1/events", max_retries=3, base_delay=1.0, sleep_fn=lambda _: None) -> list[dict]\`:
   - Follow \`next_cursor\` until \`None\` (guard against repeated cursors by raising \`RuntimeError\`).
   - Deduplicate by \`event_id\`, keeping the record with the latest \`updated_at\` timestamp (note \`page_c3\` includes a *stale* older copy of \`evt-001\`!).
   - Return the deduplicated records sorted by \`event_id\`.`,
      starter: `import json
from pathlib import Path


class FakeResponse:
    def __init__(self, status_code: int, payload: dict, headers: dict | None = None):
        self.status_code = status_code
        self._payload = payload
        self.headers = headers or {}

    def json(self) -> dict:
        return self._payload


class MockCarrierClient:
    """Provided offline client: injects 429 on start and 503 on c2."""

    def __init__(self, api_dir: str = "api", inject_faults: bool = True):
        self.api_dir = Path(api_dir)
        self.inject_faults = inject_faults
        self.calls: list[dict] = []
        self._attempts: dict[str, int] = {}

    def get(self, url: str, params: dict | None = None, timeout: float = 10.0) -> FakeResponse:
        params = dict(params or {})
        cursor = params.get("cursor") or "start"
        self.calls.append({"url": url, "params": params})
        self._attempts[cursor] = self._attempts.get(cursor, 0) + 1
        if self.inject_faults and cursor == "start" and self._attempts[cursor] == 1:
            return FakeResponse(429, {"error": "rate_limited"}, headers={"Retry-After": "2"})
        if self.inject_faults and cursor == "c2" and self._attempts[cursor] == 1:
            return FakeResponse(503, {"error": "unavailable"})
        p = self.api_dir / f"page_{cursor}.json"
        if not p.exists():
            return FakeResponse(404, {"error": "not_found"})
        return FakeResponse(200, json.loads(p.read_text(encoding="utf-8")))


RETRYABLE = {429, 500, 502, 503, 504}


def fetch_page(client, url, cursor=None, max_retries=3, base_delay=1.0, sleep_fn=lambda _: None) -> dict:
    # TODO: implement retries, Retry-After precedence, exponential backoff, and fail-fast 4xx
    raise NotImplementedError


def extract_all_events(
    client,
    url="https://api.kestrel.example/v1/events",
    max_retries=3,
    base_delay=1.0,
    sleep_fn=lambda _: None,
) -> list[dict]:
    # TODO: paginate using fetch_page, guard cursor cycles, deduplicate keeping latest updated_at
    return []
`,
      hints: [
        'Loop `for attempt in range(max_retries + 1):` so `max_retries=3` makes up to 1 initial attempt + 3 retries = 4 total calls.',
        'Look up `Retry-After` case-insensitively: `{k.lower(): v for k, v in resp.headers.items()}.get("retry-after")`.',
        'Only call `sleep_fn(delay)` when `attempt < max_retries`; on the final failed attempt, raise `RuntimeError` immediately without an extra unnecessary sleep.',
        'When deduplicating, compare `rec["updated_at"] > by_id[eid]["updated_at"]` (or `>=`) so a stale older copy of `evt-001` on `page_c3` does not overwrite the newer `08:00:00Z` record from `page_start`.',
      ],
      solution: `import json
from pathlib import Path


class FakeResponse:
    def __init__(self, status_code: int, payload: dict, headers: dict | None = None):
        self.status_code = status_code
        self._payload = payload
        self.headers = headers or {}

    def json(self) -> dict:
        return self._payload


class MockCarrierClient:
    """Provided offline client: injects 429 on start and 503 on c2."""

    def __init__(self, api_dir: str = "api", inject_faults: bool = True):
        self.api_dir = Path(api_dir)
        self.inject_faults = inject_faults
        self.calls: list[dict] = []
        self._attempts: dict[str, int] = {}

    def get(self, url: str, params: dict | None = None, timeout: float = 10.0) -> FakeResponse:
        params = dict(params or {})
        cursor = params.get("cursor") or "start"
        self.calls.append({"url": url, "params": params})
        self._attempts[cursor] = self._attempts.get(cursor, 0) + 1
        if self.inject_faults and cursor == "start" and self._attempts[cursor] == 1:
            return FakeResponse(429, {"error": "rate_limited"}, headers={"Retry-After": "2"})
        if self.inject_faults and cursor == "c2" and self._attempts[cursor] == 1:
            return FakeResponse(503, {"error": "unavailable"})
        p = self.api_dir / f"page_{cursor}.json"
        if not p.exists():
            return FakeResponse(404, {"error": "not_found"})
        return FakeResponse(200, json.loads(p.read_text(encoding="utf-8")))


RETRYABLE = {429, 500, 502, 503, 504}


def fetch_page(client, url, cursor=None, max_retries=3, base_delay=1.0, sleep_fn=lambda _: None) -> dict:
    params = {"cursor": cursor} if cursor is not None else {}
    for attempt in range(max_retries + 1):
        resp = client.get(url, params=params)
        if resp.status_code == 200:
            return resp.json()
        if resp.status_code not in RETRYABLE:
            raise RuntimeError(f"Non-retryable HTTP {resp.status_code} for cursor={cursor!r}")
        if attempt == max_retries:
            raise RuntimeError(f"Exhausted {max_retries} retries on HTTP {resp.status_code}")
        headers_lower = {k.lower(): v for k, v in (resp.headers or {}).items()}
        retry_after = headers_lower.get("retry-after")
        if resp.status_code == 429 and retry_after is not None:
            delay = float(retry_after)
        else:
            delay = base_delay * (2 ** attempt)
        sleep_fn(delay)
    raise RuntimeError("Unreachable")


def extract_all_events(
    client,
    url="https://api.kestrel.example/v1/events",
    max_retries=3,
    base_delay=1.0,
    sleep_fn=lambda _: None,
) -> list[dict]:
    cursor = None
    seen_cursors: set[str] = set()
    by_id: dict[str, dict] = {}

    while True:
        payload = fetch_page(
            client,
            url,
            cursor=cursor,
            max_retries=max_retries,
            base_delay=base_delay,
            sleep_fn=sleep_fn,
        )
        for rec in payload.get("data", []):
            eid = rec["event_id"]
            if eid not in by_id or rec["updated_at"] >= by_id[eid]["updated_at"]:
                by_id[eid] = rec
        next_cursor = payload.get("next_cursor")
        if not next_cursor:
            break
        if next_cursor in seen_cursors:
            raise RuntimeError(f"Cursor cycle detected: {next_cursor!r}")
        seen_cursors.add(next_cursor)
        cursor = next_cursor

    return [by_id[k] for k in sorted(by_id)]
`,
      solutionExplanation: `\`fetch_page\` distinguishes transient HTTP faults (\`429\`/\`5xx\`) from permanent client bugs (\`4xx\`), honoring \`Retry-After\` on rate-limit responses and backing off exponentially otherwise. \`extract_all_events\` walks cursors with a \`seen_cursors\` cycle guard and resolves cross-page duplicates by comparing \`updated_at\`, ensuring neither newer updates (\`evt-002\`) nor stale late duplicates (\`evt-001\`) corrupt the final dataset.`,
      tests: [
        {
          name: 'Traverses all pages, recovers from 429 & 503, and honors Retry-After + backoff',
          weight: 3,
          code: `sleeps = []
client = MockCarrierClient("api", inject_faults=True)
events = extract_all_events(client, max_retries=3, base_delay=1.5, sleep_fn=sleeps.append)
assert len(events) == 4, f"Expected 4 deduplicated events, got {len(events)}"
assert sleeps == [2.0, 1.5], f"Expected sleeps [2.0, 1.5] (Retry-After=2 then base_delay=1.5), got {sleeps}"
assert len(client.calls) == 5, f"Expected 5 HTTP calls (3 pages + 2 retries), got {len(client.calls)}"`,
        },
        {
          name: 'Deduplicates cross-page records keeping the latest updated_at (ignoring stale copies)',
          weight: 3,
          code: `client = MockCarrierClient("api", inject_faults=False)
events = extract_all_events(client)
by_id = {e["event_id"]: e for e in events}
assert [e["event_id"] for e in events] == ["evt-001", "evt-002", "evt-003", "evt-004"], "Return events sorted by event_id"
assert by_id["evt-002"]["status"] == "delivered", f"evt-002 should keep newer delivered status, got {by_id['evt-002']}"
assert by_id["evt-001"]["status"] == "picked_up", f"evt-001 must not regress to stale label_created copy, got {by_id['evt-001']}"`,
        },
        {
          name: 'Fails fast on permanent 404 with zero retries and zero sleeps',
          weight: 2,
          code: `sleeps = []
client = MockCarrierClient("api", inject_faults=False)
raised = False
try:
    fetch_page(client, "https://api.kestrel.example/v1/events", cursor="does_not_exist", max_retries=3, sleep_fn=sleeps.append)
except RuntimeError:
    raised = True
assert raised, "Expected RuntimeError on 404"
assert len(client.calls) == 1, f"404 must fail fast on first call, made {len(client.calls)} calls"
assert sleeps == [], f"404 must not sleep, slept {sleeps}"`,
        },
        {
          name: 'Applies exponential backoff and raises when max_retries is exhausted',
          weight: 2,
          code: `class Always503:
    def __init__(self):
        self.count = 0
    def get(self, url, params=None, timeout=10.0):
        self.count += 1
        return FakeResponse(503, {"error": "down"})

sleeps = []
c = Always503()
raised = False
try:
    fetch_page(c, "https://api.kestrel.example/v1/events", max_retries=3, base_delay=0.5, sleep_fn=sleeps.append)
except RuntimeError:
    raised = True
assert raised, "Expected RuntimeError after exhausting retries"
assert c.count == 4, f"Expected 1 initial + 3 retries = 4 calls, got {c.count}"
assert sleeps == [0.5, 1.0, 2.0], f"Expected exponential delays [0.5, 1.0, 2.0], got {sleeps}"`,
        },
        {
          name: 'Guards against infinite cursor cycles',
          weight: 2,
          code: `class LoopingApi:
    def get(self, url, params=None, timeout=10.0):
        return FakeResponse(200, {"data": [], "next_cursor": "loop"})

raised = False
try:
    extract_all_events(LoopingApi())
except RuntimeError:
    raised = True
assert raised, "Expected RuntimeError when next_cursor repeats in a cycle"`,
        },
      ],
    },
  },

  /* ====================================================================== */
  /* 5. simple-etl (Phase 4)                                                */
  /* ====================================================================== */
  {
    id: 'simple-etl',
    title: 'Multi-Source CSV & JSON to PostgreSQL ETL Pipeline',
    level: 'beginner',
    phase: 4,
    tier: 'local',
    problem: `**Kestrel Goods** receives two nightly drops from separate retail systems:
1. \`data/products.csv\` — supplier catalog updates with mixed-case SKUs, whitespace, and currency-formatted unit prices (\`"$19.99"\`).
2. \`data/sales.json\` — point-of-sale checkout records containing duplicate \`sale_id\` updates, a negative quantity return bug, and an orphan SKU not yet in the product catalog.

Analysts currently merge these files manually in spreadsheets every morning. Your job is to build a **reproducible, transactional CSV/JSON → Transform → PostgreSQL ETL pipeline** that lands raw records into staging tables, cleans and joins them, quarantines referential/domain violations into \`etl_quarantine\`, and upserts clean products and sales into \`dim_products\` and \`fct_sales\` idempotently using PostgreSQL \`INSERT ... ON CONFLICT DO UPDATE\`.`,
    objectives: [
      'Ingest heterogeneous file formats (CSV + JSON) into typed PostgreSQL tables cleanly',
      'Separate raw landing/staging from cleaned target tables (`dim_products`, `fct_sales`) and a database-backed `etl_quarantine` table',
      'Compute exact monetary `net_amount` values and enforce referential integrity between sales and the product catalog',
      'Guarantee pipeline idempotency using PostgreSQL `INSERT ... ON CONFLICT DO UPDATE` inside a single atomic transaction',
      'Verify double-run idempotency and rollback behavior with automated `pytest` and SQL invariant checks',
    ],
    requirements: [
      'Provision PostgreSQL 17 locally (either via the provided 512 MB-capped `docker-compose.yml` or native Homebrew/`apt` PostgreSQL)',
      'Create schema tables: `dim_products(sku PK, name, category, unit_price)`, `fct_sales(sale_id PK, sku FK, quantity, unit_price, discount, net_amount, sold_at, updated_at)`, and `etl_quarantine(quarantine_id PK, source_name, record_key, reason, raw_payload jsonb, quarantined_at)`',
      'Clean product SKUs (trimmed, uppercase), strip `$` and commas from `unit_price`, and upsert into `dim_products`',
      'Validate every JSON sale: require `quantity > 0`, `0 <= discount <= 1`, valid timestamp, and `sku` present in `dim_products`; route any failing sale to `etl_quarantine` without aborting valid rows',
      'Deduplicate valid sales by `sale_id` keeping the latest `updated_at` timestamp before loading',
      'Compute `net_amount = ROUND(quantity * unit_price * (1 - discount), 2)` using `dim_products.unit_price` (authoritative catalog price) and upsert into `fct_sales` inside one transaction',
      'Re-running the entire pipeline twice against the same files must produce identical row counts and identical `SUM(net_amount)` in `fct_sales` (zero duplicate rows)',
      'Log structured run counts (`products_upserted`, `sales_upserted`, `quarantined`) and exit with non-zero code on database connectivity errors',
    ],
    architecture: `flowchart LR
    CSV["data/products.csv<br/>(Catalog Updates)"] --> EXT["Python Extractor<br/>Normalize + Stage"]
    JSON["data/sales.json<br/>(POS Transactions)"] --> EXT
    EXT --> STG["PostgreSQL Staging<br/>stg_products_csv<br/>stg_sales_json (JSONB)"]
    STG --> XFORM["SQL / Python Transform<br/>Dedup + SKU Join + Bounds"]
    XFORM -->|Valid| PROD["dim_products<br/>(ON CONFLICT DO UPDATE)"]
    XFORM -->|Valid + FK Match| FACT["fct_sales<br/>(ON CONFLICT DO UPDATE)"]
    XFORM -->|Orphan SKU or invalid qty| QUAR["etl_quarantine<br/>(raw JSONB + reason)"]`,
    technologies: ['Python 3.12+', 'PostgreSQL 17', 'psycopg v3', 'SQL (ON CONFLICT, JSONB)', 'Docker Compose (optional)', 'uv', 'pytest'],
    starterFiles: {
      'README.md': `# Kestrel Goods — CSV & JSON to PostgreSQL ETL

A transactional, idempotent ETL pipeline loading \`products.csv\` and \`sales.json\` into PostgreSQL (\`dim_products\`, \`fct_sales\`, \`etl_quarantine\`).

## Setup

### Option A: Lightweight Docker Postgres (macOS Apple Silicon & Linux, 512 MB cap)
\`\`\`bash
docker compose up -d
\`\`\`

### Option B: Native PostgreSQL (Zero Docker overhead — ideal for 8 GB Linux)
- **macOS:** \`brew install postgresql@16 && brew services start postgresql@16 && createdb kestrel_etl\`
- **Linux:** \`sudo apt-get install -y postgresql && sudo -u postgres createdb kestrel_etl\`

### Python Environment (macOS & Linux)
\`\`\`bash
uv venv .venv && source .venv/bin/activate
uv pip install -e ".[dev]"
export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/kestrel_etl"
make init-db
make run-etl
make test
\`\`\`

## Learner TODOs
- [ ] Document how your transaction boundary ensures partial failures never leave half-loaded batches
- [ ] Explain why \`INSERT ... ON CONFLICT DO UPDATE\` makes re-runs idempotent
- [ ] Paste the revenue-by-SKU query output before and after running the pipeline twice
`,
      'docker-compose.yml': `services:
  postgres:
    image: postgres:17-alpine
    container_name: kestrel-simple-etl-pg
    mem_limit: 512m
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: kestrel_etl
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d kestrel_etl"]
      interval: 5s
      timeout: 5s
      retries: 5
    volumes:
      - pg_simple_etl_data:/var/lib/postgresql/data

volumes:
  pg_simple_etl_data:
`,
      'pyproject.toml': `[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "simple-etl"
version = "0.1.0"
description = "CSV and JSON to PostgreSQL idempotent ETL pipeline"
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
      Makefile: `DATABASE_URL ?= postgresql://postgres:postgres@localhost:5432/kestrel_etl

.PHONY: db-up db-down init-db run-etl test lint

db-up:
\tdocker compose up -d

db-down:
\tdocker compose down -v

init-db:
\tpsql "$(DATABASE_URL)" -v ON_ERROR_STOP=1 -f sql/schema.sql

run-etl:
\tDATABASE_URL="$(DATABASE_URL)" .venv/bin/python -m simple_etl.pipeline data/products.csv data/sales.json

test:
\tDATABASE_URL="$(DATABASE_URL)" .venv/bin/pytest -v

lint:
\t.venv/bin/ruff check src tests
`,
      'sql/schema.sql': `CREATE TABLE IF NOT EXISTS dim_products (
  sku        text PRIMARY KEY,
  name       text NOT NULL,
  category   text NOT NULL,
  unit_price numeric(10,2) NOT NULL CHECK (unit_price > 0)
);

CREATE TABLE IF NOT EXISTS fct_sales (
  sale_id    text PRIMARY KEY,
  sku        text NOT NULL REFERENCES dim_products (sku),
  quantity   integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(10,2) NOT NULL CHECK (unit_price > 0),
  discount   numeric(4,2) NOT NULL DEFAULT 0 CHECK (discount >= 0 AND discount <= 1),
  net_amount numeric(12,2) NOT NULL CHECK (net_amount >= 0),
  sold_at    timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS etl_quarantine (
  quarantine_id  integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  source_name    text NOT NULL,
  record_key     text,
  reason         text NOT NULL,
  raw_payload    jsonb NOT NULL,
  quarantined_at timestamptz NOT NULL DEFAULT now()
);
-- TODO: add a UNIQUE constraint or dedup rule on etl_quarantine so re-runs don't duplicate quarantine rows!
`,
      'data/products.csv': `sku,name,category,unit_price
 mug-01 ,Ceramic Mug,Home & Kitchen,$12.50
TEE-02,Cotton T-Shirt,Apparel,"25.00"
cap-03,Canvas Cap,Apparel,$18.00
`,
      'data/sales.json': `[
  {"sale_id": "s-101", "sku": "mug-01", "quantity": 2, "discount": 0.10, "sold_at": "2026-11-01T10:00:00Z", "updated_at": "2026-11-01T10:00:00Z"},
  {"sale_id": "s-101", "sku": "mug-01", "quantity": 3, "discount": 0.10, "sold_at": "2026-11-01T10:00:00Z", "updated_at": "2026-11-01T10:30:00Z"},
  {"sale_id": "s-102", "sku": "TEE-02", "quantity": 1, "discount": 0.00, "sold_at": "2026-11-01T11:15:00Z", "updated_at": "2026-11-01T11:15:00Z"},
  {"sale_id": "s-103", "sku": "CAP-03", "quantity": -2, "discount": 0.00, "sold_at": "2026-11-01T12:00:00Z", "updated_at": "2026-11-01T12:00:00Z"},
  {"sale_id": "s-104", "sku": "UNKNOWN-99", "quantity": 1, "discount": 0.00, "sold_at": "2026-11-01T12:30:00Z", "updated_at": "2026-11-01T12:30:00Z"}
]
`,
      'src/simple_etl/__init__.py': `"""CSV/JSON to PostgreSQL simple ETL package."""
`,
      'src/simple_etl/pipeline.py': `"""Extract CSV + JSON, validate & transform, and upsert atomically into PostgreSQL."""
from __future__ import annotations

import os
import sys
from decimal import Decimal
from pathlib import Path


def clean_products(csv_path: Path) -> list[dict]:
    """Read products.csv, normalize SKUs to trimmed uppercase, and parse unit_price as Decimal."""
    # TODO: read CSV with utf-8-sig, clean SKU & unit_price, return normalized dicts
    raise NotImplementedError("Implement clean_products")


def transform_sales(json_path: Path, valid_skus: dict[str, Decimal]) -> tuple[list[dict], list[dict]]:
    """Validate sales.json, deduplicate by sale_id (latest updated_at), compute net_amount, and split quarantine."""
    # TODO: check quantity > 0, discount in [0, 1], sku in valid_skus; route failures to quarantine
    raise NotImplementedError("Implement transform_sales")


def run_etl(products_path: Path, sales_path: Path, database_url: str) -> dict[str, int]:
    """Execute full Extract -> Transform -> Load inside a single PostgreSQL transaction."""
    # TODO: connect with psycopg.connect(database_url), upsert dim_products, fct_sales, and etl_quarantine
    raise NotImplementedError("Implement run_etl")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("Usage: python -m simple_etl.pipeline <products.csv> <sales.json>", file=sys.stderr)
        raise SystemExit(2)
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        print("ERROR: DATABASE_URL environment variable is required", file=sys.stderr)
        raise SystemExit(2)
    print(run_etl(Path(sys.argv[1]), Path(sys.argv[2]), db_url))
`,
      'tests/test_pipeline.py': `"""Starter tests for simple_etl."""
from decimal import Decimal
from pathlib import Path

from simple_etl.pipeline import clean_products, transform_sales


def test_clean_products_normalizes_sku_and_price() -> None:
    rows = clean_products(Path("data/products.csv"))
    by_sku = {r["sku"]: r for r in rows}
    assert by_sku["MUG-01"]["unit_price"] == Decimal("12.50")


def test_transform_sales_deduplicates_and_quarantines() -> None:
    catalog = {"MUG-01": Decimal("12.50"), "TEE-02": Decimal("25.00"), "CAP-03": Decimal("18.00")}
    valid, quarantined = transform_sales(Path("data/sales.json"), catalog)
    assert len(valid) == 2
    assert len(quarantined) == 2
    by_id = {r["sale_id"]: r for r in valid}
    assert by_id["s-101"]["quantity"] == 3
    assert by_id["s-101"]["net_amount"] == Decimal("33.75")
    # TODO: add PostgreSQL integration test running run_etl twice to verify idempotency
`,
    },
    tasks: [
      {
        title: 'Start PostgreSQL locally and apply the target schema',
        md: `Boot PostgreSQL via \`make db-up\` (Docker, 512 MB cap) or native PostgreSQL, then run \`make init-db\`. Verify \`dim_products\`, \`fct_sales\`, and \`etl_quarantine\` exist using \`psql "$DATABASE_URL" -c "\\dt"\`.`,
      },
      {
        title: 'Harden etl_quarantine for idempotent re-runs',
        md: `Notice the TODO in \`sql/schema.sql\`: if you simply \`INSERT\` into \`etl_quarantine\` on every pipeline run, running the ETL twice doubles the quarantine rows! Add a \`UNIQUE (source_name, record_key, reason)\` constraint so quarantine writes can also use \`ON CONFLICT DO NOTHING\`.`,
      },
      {
        title: 'Implement clean_products for CSV catalog extraction',
        md: `Read \`data/products.csv\` with \`utf-8-sig\`, trim and uppercase \`sku\`, trim \`name\` and \`category\`, and parse \`unit_price\` into \`Decimal\` stripping \`$\` and commas.`,
      },
      {
        title: 'Implement transform_sales with deduplication and quarantine routing',
        md: `Parse \`data/sales.json\`:
- Normalize \`sku\` to trimmed uppercase.
- Validate \`quantity > 0\`, \`0 <= discount <= 1\`, valid ISO timestamps, and \`sku in valid_skus\`.
- Quarantine failing rows with clear reasons (\`non_positive_quantity\`, \`unknown_sku\`, etc.) and raw JSON payload.
- Deduplicate valid sales by \`sale_id\`, keeping the record with the latest \`updated_at\` (\`s-101\` updates quantity from \`2\` to \`3\`!).
- Compute \`net_amount = (Decimal(quantity) * catalog_price * (Decimal("1") - discount)).quantize(Decimal("0.01"))\`.`,
      },
      {
        title: 'Load PostgreSQL atomically with INSERT ... ON CONFLICT DO UPDATE',
        md: `Inside a single \`with psycopg.connect(database_url) as conn:\` transaction:
1. Upsert \`dim_products\` using parameterized queries (never f-strings!).
2. Upsert \`fct_sales\` using \`ON CONFLICT (sale_id) DO UPDATE SET ... WHERE EXCLUDED.updated_at >= fct_sales.updated_at\`.
3. Insert quarantined records using \`ON CONFLICT DO NOTHING\`.

If any step raises an error, the context manager rolls back the entire batch cleanly.`,
      },
      {
        title: 'Complete the in-browser PostgreSQL staging-to-target autograde',
        md: `Complete the SQL autograde exercise below to practice executing the exact staging-table transform, JSONB parsing, quarantine routing, and \`ON CONFLICT\` upsert directly inside PostgreSQL (PGlite).`,
      },
      {
        title: 'Prove end-to-end idempotency across repeated runs',
        md: `Run \`make run-etl\` **twice** in a row, then query \`fct_sales\` and \`etl_quarantine\`:
- \`fct_sales\` must contain exactly 2 rows (\`s-101\` = \`33.75\`, \`s-102\` = \`25.00\`).
- \`etl_quarantine\` must contain exactly 2 rows (\`s-103\`, \`s-104\`) — never 4!`,
      },
      {
        title: 'Write unit + database integration tests and finalize docs',
        md: `Finish \`tests/test_pipeline.py\` including a double-run idempotency test against PostgreSQL and a rollback test when an invalid DB write occurs. Run \`make test && make lint\` and complete the \`README.md\` TODOs.`,
      },
    ],
    testing: [
      'Unit tests verifying CSV SKU/price cleaning, JSON deduplication (keeping latest `updated_at`), and `Decimal` net_amount math',
      'Quarantine tests verifying negative quantities and unknown SKUs route cleanly to `etl_quarantine` without blocking valid rows',
      'Database idempotency test running `run_etl` twice and asserting unchanged row counts and `SUM(net_amount)` in `fct_sales` and `etl_quarantine`',
      'SQL injection safety check confirming 100% parameterized queries (`%s` placeholders in `psycopg`)',
      'Transaction rollback check verifying a simulated mid-batch failure commits zero partial rows',
      'In-browser PGlite SQL autograde passes 100% of checks',
    ],
    expectedOutputs: [
      'Populated PostgreSQL tables `dim_products` (3 rows), `fct_sales` (2 deduplicated rows totaling `58.75`), and `etl_quarantine` (2 rows)',
      'Idempotent CLI pipeline printing structured run counts',
      'Verified `docker-compose.yml` capped at `512m` with working `pg_isready` healthcheck',
      'Passing `pytest -v` and `ruff` checks',
      'Completed `README.md` with transaction & idempotency rationale',
    ],
    rubric: [
      { criterion: 'PostgreSQL target and quarantine schema enforce PK, FK, CHECK, and idempotency constraints', points: 15 },
      { criterion: 'CSV and JSON extractors normalize SKUs, prices, and timestamps cleanly using Decimal', points: 20 },
      { criterion: 'Validation isolates orphan SKUs and invalid quantities into etl_quarantine without aborting valid rows', points: 15 },
      { criterion: 'Transactional ON CONFLICT upserts guarantee idempotent re-runs and safe updates on newer updated_at', points: 20 },
      { criterion: 'All database queries use parameterized placeholders and structured error handling', points: 10 },
      { criterion: 'Automated unit and PostgreSQL idempotency tests pass alongside ruff lint', points: 10 },
      { criterion: 'README documents setup on macOS/Linux, transaction boundaries, and verification outputs', points: 10 },
    ],
    stretch: [
      'Add a `etl_runs` audit table recording `run_id`, `started_at`, `finished_at`, `status`, and row counters for every execution',
      'Switch bulk loading to PostgreSQL `COPY` into a `TEMP TABLE` followed by a single set-based `INSERT ... SELECT ... ON CONFLICT` statement for 10× higher throughput',
      'Add a `--dry-run` mode that executes the full load inside a transaction and finishes with `ROLLBACK` after reporting what would have changed',
      'Support loading multiple daily JSON files matching a glob pattern (`data/sales_*.json`) in deterministic chronological order',
    ],
    hardware: 'Single `postgres:17-alpine` container (`mem_limit: 512m`) plus Python (~60 MB) uses < 600 MB total RAM — runs effortlessly on both the MacBook Air M5 and 8 GB Ryzen 3 3250U Linux laptop. Native Linux PostgreSQL drops memory even further (~150 MB).',
    autograde: {
      kind: 'sql',
      id: 'prj-simple-etl-check',
      title: 'PostgreSQL Staging-to-Target Idempotent ETL Load',
      difficulty: 'beginner',
      tags: ['sql-etl', 'jsonb', 'on-conflict', 'idempotency', 'quarantine'],
      xp: 150,
      datasets: [],
      setup: `
CREATE TABLE stg_products_csv (
  raw_sku   text,
  raw_name  text,
  raw_cat   text,
  raw_price text
);
INSERT INTO stg_products_csv VALUES
  (' mug-01 ', 'Ceramic Mug', 'Home & Kitchen', '$12.50'),
  ('TEE-02',   'Cotton T-Shirt', 'Apparel', '25.00'),
  ('cap-03',   'Canvas Cap', 'Apparel', '$18.00');

CREATE TABLE stg_sales_json (
  row_no  int PRIMARY KEY,
  payload jsonb NOT NULL
);
INSERT INTO stg_sales_json VALUES
  (1, '{"sale_id":"s-101","sku":"mug-01","quantity":2,"discount":0.10,"sold_at":"2026-11-01T10:00:00Z","updated_at":"2026-11-01T10:00:00Z"}'::jsonb),
  (2, '{"sale_id":"s-101","sku":"mug-01","quantity":3,"discount":0.10,"sold_at":"2026-11-01T10:00:00Z","updated_at":"2026-11-01T10:30:00Z"}'::jsonb),
  (3, '{"sale_id":"s-102","sku":"TEE-02","quantity":1,"discount":0.00,"sold_at":"2026-11-01T11:15:00Z","updated_at":"2026-11-01T11:15:00Z"}'::jsonb),
  (4, '{"sale_id":"s-103","sku":"CAP-03","quantity":-2,"discount":0.00,"sold_at":"2026-11-01T12:00:00Z","updated_at":"2026-11-01T12:00:00Z"}'::jsonb),
  (5, '{"sale_id":"s-104","sku":"UNKNOWN-99","quantity":1,"discount":0.00,"sold_at":"2026-11-01T12:30:00Z","updated_at":"2026-11-01T12:30:00Z"}'::jsonb);

CREATE TABLE dim_products (
  sku        text PRIMARY KEY,
  name       text NOT NULL,
  category   text NOT NULL,
  unit_price numeric(10,2) NOT NULL CHECK (unit_price > 0)
);

CREATE TABLE fct_sales (
  sale_id    text PRIMARY KEY,
  sku        text NOT NULL REFERENCES dim_products (sku),
  quantity   integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(10,2) NOT NULL CHECK (unit_price > 0),
  discount   numeric(4,2) NOT NULL CHECK (discount >= 0 AND discount <= 1),
  net_amount numeric(12,2) NOT NULL CHECK (net_amount >= 0),
  sold_at    timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE etl_quarantine (
  record_key  text PRIMARY KEY,
  reason      text NOT NULL,
  raw_payload jsonb NOT NULL
);
`,
      prompt: `Two raw staging tables are already landed in PostgreSQL:
- \`stg_products_csv(raw_sku, raw_name, raw_cat, raw_price)\` — raw text simulating landed CSV rows (with whitespace, lowercase SKUs, and \`$\` symbols)
- \`stg_sales_json(row_no, payload jsonb)\` — raw JSONB sales (including an updated duplicate \`s-101\`, negative quantity \`s-103\`, and unknown SKU \`s-104\`)

Target tables \`dim_products\`, \`fct_sales\`, and \`etl_quarantine\` already exist and are empty. Write SQL statements to:
1. Clean and upsert \`stg_products_csv\` into \`dim_products\` (\`UPPER(TRIM(raw_sku))\`, strip \`$\` and \`,\` from \`raw_price\` as \`numeric(10,2)\`, using \`ON CONFLICT (sku) DO UPDATE\`).
2. Route invalid rows from \`stg_sales_json\` (where \`quantity <= 0\` or normalized \`sku\` is missing from \`dim_products\`) into \`etl_quarantine(record_key, reason, raw_payload)\` with \`ON CONFLICT (record_key) DO NOTHING\`.
3. Deduplicate valid rows from \`stg_sales_json\` by \`sale_id\` keeping the **latest \`updated_at\`**, join \`dim_products\` for \`unit_price\`, compute \`net_amount = ROUND(quantity * unit_price * (1 - discount), 2)\`, and upsert into \`fct_sales\` with \`ON CONFLICT (sale_id) DO UPDATE\`.
4. Finish with \`SELECT sku, SUM(net_amount) AS total_revenue FROM fct_sales GROUP BY sku ORDER BY sku;\`.`,
      starter: `-- 1. Upsert cleaned products into dim_products
-- INSERT INTO dim_products ...

-- 2. Quarantine invalid sales (quantity <= 0 or unknown SKU)
-- INSERT INTO etl_quarantine ...

-- 3. Deduplicate valid sales (latest updated_at) and upsert into fct_sales
-- INSERT INTO fct_sales ...

-- 4. Revenue summary by SKU
SELECT sku, SUM(net_amount) AS total_revenue
FROM fct_sales
GROUP BY sku
ORDER BY sku;
`,
      hints: [
        'Clean `raw_price` with `REPLACE(REPLACE(TRIM(raw_price), \'$\', \'\'), \',\', \'\')::numeric(10,2)` and SKU with `UPPER(TRIM(raw_sku))`.',
        'Extract JSONB fields with `payload->>\'sale_id\'`, `(payload->>\'quantity\')::int`, `(payload->>\'discount\')::numeric(4,2)`, `(payload->>\'updated_at\')::timestamptz`.',
        'Use `DISTINCT ON (sale_id) ... ORDER BY sale_id, updated_at DESC` (or `ROW_NUMBER() OVER (PARTITION BY sale_id ORDER BY updated_at DESC) = 1`) to keep only the latest version of `s-101`.',
        'Join `dim_products p ON p.sku = UPPER(TRIM(payload->>\'sku\'))` with a `LEFT JOIN` to detect unknown SKUs (`p.sku IS NULL`) for quarantine.',
      ],
      solution: `INSERT INTO dim_products (sku, name, category, unit_price)
SELECT
  UPPER(TRIM(raw_sku)) AS sku,
  TRIM(raw_name) AS name,
  TRIM(raw_cat) AS category,
  REPLACE(REPLACE(TRIM(raw_price), '$', ''), ',', '')::numeric(10,2) AS unit_price
FROM stg_products_csv
ON CONFLICT (sku) DO UPDATE
SET name = EXCLUDED.name,
    category = EXCLUDED.category,
    unit_price = EXCLUDED.unit_price;

WITH parsed AS (
  SELECT
    payload->>'sale_id' AS sale_id,
    UPPER(TRIM(payload->>'sku')) AS sku,
    (payload->>'quantity')::integer AS quantity,
    (payload->>'discount')::numeric(4,2) AS discount,
    (payload->>'sold_at')::timestamptz AS sold_at,
    (payload->>'updated_at')::timestamptz AS updated_at,
    payload
  FROM stg_sales_json
)
INSERT INTO etl_quarantine (record_key, reason, raw_payload)
SELECT
  s.sale_id,
  CASE
    WHEN s.quantity <= 0 THEN 'non_positive_quantity'
    WHEN p.sku IS NULL THEN 'unknown_sku'
    ELSE 'invalid_sale'
  END AS reason,
  s.payload
FROM parsed s
LEFT JOIN dim_products p ON p.sku = s.sku
WHERE s.quantity <= 0 OR p.sku IS NULL
ON CONFLICT (record_key) DO NOTHING;

WITH parsed AS (
  SELECT
    payload->>'sale_id' AS sale_id,
    UPPER(TRIM(payload->>'sku')) AS sku,
    (payload->>'quantity')::integer AS quantity,
    (payload->>'discount')::numeric(4,2) AS discount,
    (payload->>'sold_at')::timestamptz AS sold_at,
    (payload->>'updated_at')::timestamptz AS updated_at
  FROM stg_sales_json
),
deduped AS (
  SELECT DISTINCT ON (s.sale_id)
    s.sale_id,
    s.sku,
    s.quantity,
    p.unit_price,
    s.discount,
    ROUND(s.quantity * p.unit_price * (1 - s.discount), 2) AS net_amount,
    s.sold_at,
    s.updated_at
  FROM parsed s
  JOIN dim_products p ON p.sku = s.sku
  WHERE s.quantity > 0
  ORDER BY s.sale_id, s.updated_at DESC
)
INSERT INTO fct_sales (sale_id, sku, quantity, unit_price, discount, net_amount, sold_at, updated_at)
SELECT sale_id, sku, quantity, unit_price, discount, net_amount, sold_at, updated_at
FROM deduped
ON CONFLICT (sale_id) DO UPDATE
SET sku = EXCLUDED.sku,
    quantity = EXCLUDED.quantity,
    unit_price = EXCLUDED.unit_price,
    discount = EXCLUDED.discount,
    net_amount = EXCLUDED.net_amount,
    sold_at = EXCLUDED.sold_at,
    updated_at = EXCLUDED.updated_at
WHERE EXCLUDED.updated_at >= fct_sales.updated_at;

SELECT sku, SUM(net_amount) AS total_revenue
FROM fct_sales
GROUP BY sku
ORDER BY sku;
`,
      solutionExplanation: `Loading raw CSV text and JSONB payloads into staging tables lets PostgreSQL perform set-based normalization, referential-integrity quarantine routing, \`DISTINCT ON\` deduplication (resolving \`s-101\` to its \`10:30:00Z\` quantity of 3), and idempotent \`ON CONFLICT DO UPDATE\` upserts cleanly inside one transaction.`,
      checks: [
        {
          type: 'assert',
          name: 'dim_products has 3 cleaned, uppercase SKUs with numeric prices',
          weight: 2,
          query: `SELECT count(*) = 3
             AND EXISTS (SELECT 1 FROM dim_products WHERE sku = 'MUG-01' AND unit_price = 12.50)
             AND EXISTS (SELECT 1 FROM dim_products WHERE sku = 'TEE-02' AND unit_price = 25.00)
             AND EXISTS (SELECT 1 FROM dim_products WHERE sku = 'CAP-03' AND unit_price = 18.00)
             FROM dim_products`,
        },
        {
          type: 'assert',
          name: 'etl_quarantine captures both negative quantity (s-103) and unknown SKU (s-104)',
          weight: 2,
          query: `SELECT count(*) = 2
             AND EXISTS (SELECT 1 FROM etl_quarantine WHERE record_key = 's-103')
             AND EXISTS (SELECT 1 FROM etl_quarantine WHERE record_key = 's-104')
             FROM etl_quarantine`,
        },
        {
          type: 'assert',
          name: 'fct_sales deduplicates s-101 to latest updated_at (quantity=3, net_amount=33.75)',
          weight: 3,
          query: `SELECT count(*) = 2
             AND EXISTS (SELECT 1 FROM fct_sales WHERE sale_id = 's-101' AND quantity = 3 AND net_amount = 33.75)
             AND EXISTS (SELECT 1 FROM fct_sales WHERE sale_id = 's-102' AND quantity = 1 AND net_amount = 25.00)
             FROM fct_sales`,
        },
        {
          type: 'resultMatches',
          name: 'Final revenue-by-SKU summary matches expected totals',
          ordered: true,
          weight: 3,
          expected: `SELECT sku, total_revenue FROM (VALUES ('MUG-01'::text, 33.75::numeric), ('TEE-02'::text, 25.00::numeric)) AS t(sku, total_revenue) ORDER BY sku`,
        },
      ],
    },
  },
];

export default beginnerProjects;
